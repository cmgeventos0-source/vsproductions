import { NextResponse } from 'next/server';
import { getAppConfig } from '@/app/actions';
import { createAdminClient } from '@/lib/supabase/admin';
import { createTransaction } from '@/domains/payments/service';

export async function POST(request: Request) {
  try {
    const { orderId } = await request.json();
    if (!orderId) {
      return NextResponse.json({ error: 'Falta orderId' }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, total, payment_ref, payment_method, customer_name, email, customer_phone')
      .eq('id', orderId)
      .single();

    if (orderErr || !order) {
      return NextResponse.json({ error: 'Orden no encontrada' }, { status: 404 });
    }

    const totalInCents = Math.round(order.total * 100);
    const reference = order.payment_ref || order.id;
    const requestOrigin = request.headers.get('origin') || new URL(request.url).origin;

    // Usar el servicio unificado para crear la transacción con Mercado Pago
    const result = await createTransaction({
      amountInCents: totalInCents,
      email: order.email,
      reference: reference,
      currency: 'COP',
      provider: 'mercadopago',
      returnUrl: requestOrigin,
      customerData: {
        full_name: order.customer_name,
        phone_number: order.customer_phone,
      },
    });

    if (!result.id) {
      throw new Error('No se pudo crear la preferencia de Mercado Pago');
    }

    // La URL ya viene en result.url desde el proveedor
    const paymentUrl = result.url || (await import('@/domains/payments/providers/mp.provider')).getPaymentUrl(result.id);

    return NextResponse.json({ url: paymentUrl, reference: result.id });
  } catch (error: any) {
    console.error('Error en pago Mercado Pago:', error);
    return NextResponse.json({ error: error.message || 'Error interno del servidor' }, { status: 500 });
  }
}