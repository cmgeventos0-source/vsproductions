import { NextResponse } from 'next/server';
import { getAppConfig } from '@/app/actions';
import { createAdminClient } from '@/lib/supabase/admin';
import { generateIntegritySignature } from '@/lib/wompi';

export async function POST(request: Request) {
  try {
    const { cartId, orderId } = await request.json();
    if (!cartId && !orderId) {
      return NextResponse.json({ error: 'Falta cartId o orderId' }, { status: 400 });
    }

    const supabase = createAdminClient();
    let totalInCents = 0;
    let reference = '';
    let orderTenantId: string | null = null;
    let resolvedOrderId: string | null = orderId || null;

    if (orderId) {
      const { data: order, error: orderErr } = await supabase
        .from('orders')
        .select('id, total, payment_ref, tenant_id')
        .eq('id', orderId)
        .single();

      if (orderErr || !order) {
        return NextResponse.json({ error: 'Orden no encontrada' }, { status: 404 });
      }

      totalInCents = Math.round(order.total * 100);
      reference = order.payment_ref || order.id;
      orderTenantId = order.tenant_id || null;
      resolvedOrderId = order.id;
    } else {
      const { data: cart, error: cartError } = await supabase
        .from('shopping_carts')
        .select(`
          id,
          items:shopping_cart_items(
            quantity,
            zone:zones(price)
          )
        `)
        .eq('id', cartId)
        .single();

      if (cartError || !cart) {
        return NextResponse.json({ error: 'Carrito no encontrado' }, { status: 404 });
      }

      const total = cart.items.reduce((sum: number, item: any) => {
        return sum + (item.quantity * item.zone.price);
      }, 0);

      totalInCents = Math.round(total * 100);
      reference = `REF-CART-${cartId.substring(0, 8)}-${Date.now()}`;
    }

    // 1. Buscar credenciales Wompi de la empresa en payment_methods.verification_config
    let tenantPublicKey = '';
    let tenantIntegritySecret = '';
    if (orderTenantId) {
      const { data: tenantMethods } = await supabase
        .from('payment_methods')
        .select('id, verification_config, enabled')
        .eq('tenant_id', orderTenantId)
        .eq('enabled', true);

      const wompiMethod = (tenantMethods || []).find((m: any) => {
        const type = m?.verification_config?.type || '';
        return type === 'wompi' || String(m.id).includes('wompi');
      });

      tenantPublicKey = wompiMethod?.verification_config?.publicKey?.trim() || '';
      tenantIntegritySecret = wompiMethod?.verification_config?.integritySecret?.trim() || '';
    }

    // 2. Fallback a config global (wompi_config) o variables de entorno
    const config = await getAppConfig('wompi_config');
    const envPublicKey = process.env.WOMPI_PUBLIC_KEY || process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY;
    const isValidEnvKey = (k?: string) => !!k && !k.includes('your_') && !k.includes('___');
    const finalPublicKey =
      tenantPublicKey || config?.publicKey || (isValidEnvKey(envPublicKey) ? envPublicKey : '');
    const finalIntegritySecret =
      tenantIntegritySecret ||
      config?.integritySecret ||
      (isValidEnvKey(process.env.WOMPI_INTEGRITY_SECRET) ? process.env.WOMPI_INTEGRITY_SECRET : '');

    if (!finalPublicKey) {
      return NextResponse.json({ error: 'Configuración de llave pública Wompi no encontrada para esta empresa' }, { status: 500 });
    }
    if (!finalIntegritySecret) {
      return NextResponse.json({ error: 'Configuración de llave de integridad Wompi no encontrada para esta empresa' }, { status: 500 });
    }

    const signature = await generateIntegritySignature(
      reference,
      totalInCents,
      'COP',
      finalIntegritySecret
    );

    const origin = request.headers.get('origin') || process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
    const redirectUrl = resolvedOrderId
      ? `${origin}/pago/${resolvedOrderId}?ref=${encodeURIComponent(reference)}`
      : `${origin}/payment-status?ref=${encodeURIComponent(reference)}`;

    const checkoutUrl = new URL('https://checkout.wompi.co/p/');
    checkoutUrl.searchParams.set('public-key', finalPublicKey);
    checkoutUrl.searchParams.set('currency', 'COP');
    checkoutUrl.searchParams.set('amount-in-cents', totalInCents.toString());
    checkoutUrl.searchParams.set('reference', reference);
    checkoutUrl.searchParams.set('signature:integrity', signature);
    checkoutUrl.searchParams.set('redirect-url', redirectUrl);

    return NextResponse.json({ url: checkoutUrl.toString(), reference });
  } catch (error: any) {
    console.error('Error en pago Wompi:', error);
    return NextResponse.json({ error: error.message || 'Error interno del servidor' }, { status: 500 });
  }
}
