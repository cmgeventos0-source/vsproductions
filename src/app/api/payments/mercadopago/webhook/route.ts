/**
 * Webhook de Mercado Pago para procesar pagos confirmados
 * Docs: https://www.mercadopago.com.ar/developers/en/reference/webhooks
 */

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { notificationService } from '@/lib/services/notificationService';
import { verifyWebhookSignature } from '@/domains/payments/providers/mp.provider';

export async function POST(request: NextRequest) {
  const supabase = createAdminClient();
  try {
    const rawBody = await request.text();
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      headers[key] = value;
    });

    // 1️⃣ Verificar autenticidad del webhook de Mercado Pago (por empresa si viene ?tenant=<slug>)
    const tenantSlug = request.nextUrl.searchParams.get('tenant')?.trim() || null;
    const isValid = await verifyWebhookSignature(rawBody, headers, tenantSlug);
    if (!isValid) {
      console.error('❌ Webhook MP signature inválida');
      return NextResponse.json(
        { error: 'Firma inválida' },
        { status: 401 }
      );
    }

    const event = JSON.parse(rawBody || '{}');
    console.log('📥 Webhook MP recibido:', event.type, event.data?.id);

    // 2️⃣ Solo procesar eventos de pago
    // Tipos: payment.created, payment.updated, merchant_order.created, merchant_order.updated
    if (!event.type?.startsWith('payment.')) {
      return NextResponse.json({ ok: true });
    }

    const paymentId = event.data?.id?.toString();
    if (!paymentId) {
      return NextResponse.json({ ok: true });
    }

    // 3️⃣ Consultar el pago completo en MP para obtener detalles
    const { getTransaction } = await import('@/domains/payments/providers/mp.provider');
    const payment = await getTransaction(paymentId, tenantSlug);

    // 4️⃣ Buscar la orden por external_reference (nuestro payment_ref o order.id)
    const reference = payment.reference;
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select(`
        id, user_id, total, status, customer_name, email, customer_phone,
        order_items(id, zone_id, seat_id, quantity)
      `)
      .or(`payment_ref.eq.${reference},id.eq.${reference}`)
      .single();

    if (orderError || !order) {
      console.error('❌ Orden no encontrada:', reference);
      // No retornamos 404 para que MP no reintente indefinidamente
      return NextResponse.json({ ok: true });
    }

    const orderData = order as any;

    // 5️⃣ Procesar según estado del pago
    if (payment.status !== 'APPROVED') {
      console.log(`⚠️ Pago ${paymentId} con estado: ${payment.status}`);

      if (payment.status === 'DECLINED' || payment.status === 'ERROR') {
        await handlePaymentFailed(orderData.id, payment.status);
      }

      return NextResponse.json({ ok: true });
    }

    // 6️⃣ Validar que el monto coincida (con tolerancia de 1 centavo)
    if (Math.abs(orderData.total - payment.amountInCents / 100) > 0.01) {
      console.error('❌ Monto no coincide:', {
        esperado: orderData.total,
        recibido: payment.amountInCents / 100
      });
      return NextResponse.json(
        { error: 'Monto no coincide' },
        { status: 400 }
      );
    }

    // 7️⃣ Actualizar orden en BD
    const { error: updateError } = await supabase
      .from('orders')
      .update({
        status: 'paid',
        payment_status: 'paid',
        transaction_id: paymentId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderData.id);

    if (updateError) {
      console.error('❌ Error actualizando orden:', updateError);
      return NextResponse.json(
        { error: 'Error actualizando orden' },
        { status: 500 }
      );
    }

    // 8️⃣ Actualizar stock: zones sold_count y seats
    const items = orderData.order_items || [];
    for (const item of items) {
      if (item.zone_id) {
        const { data: zone } = await supabase
          .from("zones")
          .select("sold_count")
          .eq("id", item.zone_id)
          .single();
        if (zone) {
          await supabase
            .from("zones")
            .update({ sold_count: (zone.sold_count || 0) + item.quantity })
            .eq("id", item.zone_id);
        }
      }
      if (item.seat_id) {
        await supabase
          .from("seats")
          .update({ status: "sold", hold_expires_at: null })
          .eq("id", item.seat_id);
      }
    }

    // 9️⃣ Generar tickets
    const { generateTicketsForOrderInternal } = await import('@/lib/tickets-server');
    await generateTicketsForOrderInternal(orderData.id);

    // 🔟 Marcar carrito como completado
    if (orderData.shopping_cart?.id) {
      await supabase
        .from('shopping_carts')
        .update({
          abandoned_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderData.shopping_cart.id);
    }

    // 1️⃣1️⃣ Crear entrada en audit log
    await supabase.from('audit_logs').insert({
      user_id: orderData.user_id,
      action: 'payment_confirmed',
      resource_type: 'order',
      resource_id: orderData.id,
      details: { transaction_id: paymentId, amount: payment.amountInCents / 100, provider: 'mercadopago' },
      ip_address: request.headers.get('x-forwarded-for') || 'unknown',
      timestamp: new Date().toISOString(),
    });

    // 1️⃣2️⃣ Extraer datos para notificación
    const cartItems = orderData.shopping_cart?.items || [];
    const firstItem = cartItems[0] || {};

    const notificationContext = {
      orderId: orderData.id,
      transactionId: paymentId,
      customerName: orderData.customer_name || orderData.email?.split('@')[0] || 'Cliente',
      email: orderData.email,
      phone: orderData.customer_phone,
      amount: payment.amountInCents / 100,
      eventName: firstItem.eventName || 'Tu evento',
      eventDate: firstItem.functionDateTime || new Date().toISOString(),
      zone: firstItem.zoneName || 'General',
      quantity: cartItems.reduce((sum: number, item: any) => sum + item.quantity, 0),
    };

    // 1️⃣3️⃣ ENVIAR NOTIFICACIONES (email + WhatsApp)
    console.log('📤 Enviando notificaciones...');

    const results = await notificationService.sendMultiple({
      to: orderData.email!,
      type: 'payment_confirmed',
      context: notificationContext,
    });

    console.log('✅ Email enviado:', results.email?.success);
    console.log('✅ WhatsApp enviado:', results.whatsapp?.success);

    // 1️⃣4️⃣ Registrar intentos de notificación en BD
    await supabase.from('notification_logs').insert({
      order_id: orderData.id,
      type: 'payment_confirmed',
      email_sent: results.email?.success,
      email_error: results.email?.error,
      whatsapp_sent: results.whatsapp?.success,
      whatsapp_error: results.whatsapp?.error,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({
      ok: true,
      order_id: orderData.id,
      notifications: results,
    });
  } catch (error) {
    console.error('❌ Error procesando webhook MP:', error);
    return NextResponse.json(
      { error: 'Error procesando webhook' },
      { status: 500 }
    );
  }
}

/**
 * Maneja pagos rechazados / fallidos
 */
async function handlePaymentFailed(orderId: string, status: string) {
  const supabase = createAdminClient();
  try {
    const { data: order } = await supabase
      .from('orders')
      .select('id, user_id, customer_name, email, customer_phone')
      .eq('id', orderId)
      .single();

    if (!order) return;

    const orderData = order as any;

    // Enviar notificación de pago fallido
    await notificationService.sendMultiple({
      to: orderData.email!,
      type: 'payment_failed',
      context: {
        orderId: orderData.id,
        customerName: orderData.customer_name || 'Usuario',
        phone: orderData.customer_phone,
        reason: status === 'DECLINED' ? 'Transacción rechazada por el banco' : 'Error procesando pago',
      },
    });

    // Actualizar estado de la orden
    await supabase
      .from('orders')
      .update({
        status: 'failed',
        payment_status: 'failed',
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderData.id);
  } catch (error) {
    console.error('Error manejando pago fallido:', error);
  }
}
