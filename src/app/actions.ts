"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAuth, requireAdmin, requireSuperAdmin } from "@/lib/auth-guards";
import { redirect } from "next/navigation";
import { generateSecureTicketCode } from "@/lib/ticket-utils";
import { getZonePricing, getZoneMinorPrice, getZonePackagePromo } from "@/lib/pricing";
import { EmailService } from "@/lib/services/emailService";
import { getMercadoPagoConfig, saveMercadoPagoConfig, validateMercadoPagoConfig, MercadoPagoConfig } from "@/config/mercadopago.config";
import { cookies } from "next/headers";

// ============================================================================
// AISLAMIENTO MULTITENANT: helpers de autorización
// ============================================================================

/**
 * Verifica que el usuario actual puede operar sobre el tenant indicado.
 * Super Admin siempre puede; cualquier otro rol solo sobre su propio tenant.
 */
async function assertTenantAccess(tenantId: string | null | undefined): Promise<boolean> {
  const user = await requireAuth();
  if (user.role === "super_admin") return true;
  if (!tenantId || !user.tenant_id) return false;
  return user.tenant_id === tenantId;
}

/**
 * Verifica que el usuario actual puede gestionar al usuario indicado
 * (mismo tenant, o Super Admin).
 */
async function getOrderTenantId(orderId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("orders").select("tenant_id").eq("id", orderId).maybeSingle();
  return data?.tenant_id ?? null;
}

async function getEventTenantId(eventId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("events").select("tenant_id").eq("id", eventId).maybeSingle();
  return data?.tenant_id ?? null;
}

async function getInvoiceTenantId(invoiceId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("invoices").select("tenant_id").eq("id", invoiceId).maybeSingle();
  return data?.tenant_id ?? null;
}

async function getPaymentMethodTenantId(methodId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("payment_methods").select("tenant_id").eq("id", methodId).maybeSingle();
  return data?.tenant_id ?? null;
}

async function getTicketTenantId(ticketId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin.from("support_tickets").select("tenant_id").eq("id", ticketId).maybeSingle();
  return data?.tenant_id ?? null;
}

async function getFunctionTenantId(functionId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data: fn } = await admin.from("event_functions").select("event_id").eq("id", functionId).maybeSingle();
  if (!fn?.event_id) return null;
  return getEventTenantId(fn.event_id);
}

async function getZoneTenantId(zoneId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data: z } = await admin.from("zones").select("function_id").eq("id", zoneId).maybeSingle();
  if (!z?.function_id) return null;
  return getFunctionTenantId(z.function_id);
}

async function assertUserAccess(userId: string): Promise<boolean> {
  const user = await requireAuth();
  if (user.role === "super_admin") return true;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();

  if (!profile || !user.tenant_id || profile.tenant_id !== user.tenant_id) return false;
  return true;
}

export async function startImpersonationAction(tenantId: string) {
  try {
    await requireSuperAdmin();
    const cookieStore = await cookies();
    cookieStore.set("impersonated_tenant_id", tenantId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Acceso denegado" };
  }
}

export async function stopImpersonationAction() {
  const cookieStore = await cookies();
  cookieStore.delete("impersonated_tenant_id");
  return { success: true };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function createOrder(formData: FormData) {
  const supabase = await createClient();

  const customerName = formData.get("customerName") as string;
  const email = formData.get("email") as string;
  const phone = formData.get("phone") as string;
  const idNumber = formData.get("idNumber") as string;
  const paymentMethod = formData.get("paymentMethod") as string;
  const receiptFile = formData.get("receiptFile") as File | null;
  const total = Number(formData.get("total"));
  const subtotal = Number(formData.get("subtotal"));
  const serviceFee = Number(formData.get("serviceFee"));
  const promoCode = formData.get("promoCode") as string | null;

  const functionId = formData.get("functionId") as string;
  const zoneId = formData.get("zoneId") as string;
  const seatIdsJson = formData.get("seatIds") as string;
  const seatIds: string[] = seatIdsJson ? JSON.parse(seatIdsJson) : [];
  const requestedQty = Number(formData.get("quantity")) || 1;

  if (!customerName?.trim() || !email?.trim() || !phone?.trim() || !idNumber?.trim()) {
    throw new Error("Completa todos los datos del comprador.");
  }
  if (!functionId) {
    throw new Error("Falta la función del evento.");
  }
  if (!paymentMethod) {
    throw new Error("Selecciona un método de pago.");
  }

  const { data: { user } } = await supabase.auth.getUser();

  let tenantId: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("tenant_id")
      .eq("id", user.id)
      .single();
    tenantId = profile?.tenant_id || null;
  }

  if (tenantId) {
    const canOrder = await checkFeatureAction(tenantId, "ordenes");
    if (!canOrder) {
      throw new Error("Esta empresa no tiene habilitada la función de órdenes o ha excedido su límite.");
    }
  }

  let zone = null;
  if (zoneId) {
    let { data: zData, error: zErr } = await supabase
      .from("zones")
      .select("id, price, minor_price, minor_presale_price, presale_price, presale_end_at, is_promo_active, promo_single_price, promo_package_qty, promo_package_price, promo_package_name, promo_end_at, capacity, sold_count, function_id")
      .eq("id", zoneId)
      .single();

    if (zErr && (zErr.message?.includes("promo") || zErr.message?.includes("minor_price") || zErr.code === "PGRST204")) {
      const fallback = await supabase
        .from("zones")
        .select("id, price, presale_price, presale_end_at, capacity, sold_count, function_id")
        .eq("id", zoneId)
        .single();
      zData = fallback.data ? {
        ...fallback.data,
        minor_price: null,
        minor_presale_price: null,
        is_promo_active: false,
        promo_single_price: null,
        promo_package_qty: null,
        promo_package_price: null,
        promo_package_name: null,
        promo_end_at: null,
      } : null;
    }
    zone = zData;
  }

  if (zoneId && !zone) {
    throw new Error("La zona seleccionada no existe.");
  }
  if (zone && zone.function_id !== functionId) {
    throw new Error("La zona no corresponde a esta función.");
  }

  let allowsMinors = false;
  let maxMinorsPerAdult = 2;

  const { data: eventFunction } = await supabase
    .from("event_functions")
    .select("id, event_id, event:events(id, allows_minors, max_minors_per_adult)")
    .eq("id", functionId)
    .maybeSingle();

  if (eventFunction?.event) {
    const ev = eventFunction.event as any;
    allowsMinors = Boolean(ev.allows_minors);
    maxMinorsPerAdult = ev.max_minors_per_adult || 2;
  }

  const rawAdultQty = formData.get("adultQuantity");
  const rawMinorQty = formData.get("minorQuantity");

  let adultQty = rawAdultQty !== null ? Math.max(1, Number(rawAdultQty)) : (seatIds.length > 0 ? seatIds.length : Math.max(1, requestedQty));
  let minorQty = allowsMinors && rawMinorQty !== null ? Math.max(0, Number(rawMinorQty)) : 0;

  if (allowsMinors && minorQty > 0) {
    if (adultQty < 1) {
      throw new Error("Para comprar boleta de menor es obligatorio que esté acompañado por un adulto.");
    }
    if (minorQty > adultQty * maxMinorsPerAdult) {
      throw new Error(`Máximo permitido: ${maxMinorsPerAdult} menor(es) por cada adulto.`);
    }
  }

  const quantity = seatIds.length > 0 ? seatIds.length : (adultQty + minorQty);
  const pricing = zone ? getZonePricing(zone) : { currentPrice: 0, fullPrice: 0 };
  const minorUnitPrice = zone ? getZoneMinorPrice(zone) : pricing.currentPrice;

  // Promoción de paquete y/o 1 boleta individual
  const promoInfo = zone ? getZonePackagePromo(zone) : null;
  const effectiveSinglePrice = promoInfo?.hasPromo && promoInfo.singlePromoPrice !== null
    ? promoInfo.singlePromoPrice
    : pricing.currentPrice;

  let computedAdultSubtotal = effectiveSinglePrice * adultQty;
  if (promoInfo?.hasPromo && promoInfo.packageQty >= 2 && promoInfo.packagePrice > 0) {
    const packagesCount = Math.floor(adultQty / promoInfo.packageQty);
    const remainderQty = adultQty % promoInfo.packageQty;
    computedAdultSubtotal = (packagesCount * promoInfo.packagePrice) + (remainderQty * effectiveSinglePrice);
  }

  const adultUnitPrice = effectiveSinglePrice;
  const unitPrice = effectiveSinglePrice;
  const computedSubtotal = computedAdultSubtotal + (minorUnitPrice * minorQty);
  const computedServiceFee = 0;

  if (zone && seatIds.length === 0) {
    if (zone.capacity != null && zone.sold_count + quantity > zone.capacity) {
      throw new Error(`No hay suficientes lugares disponibles en esta zona. Quedan ${zone.capacity - zone.sold_count}.`);
    }
  }

  const heldSeats: string[] = [];
  if (seatIds.length > 0) {
    const holdMinutes = 15;
    const holdExpiry = new Date(Date.now() + holdMinutes * 60000).toISOString();

    try {
      for (const seatId of seatIds) {
        const { data: seat } = await supabase
          .from("seats")
          .select("id, status")
          .eq("id", seatId)
          .single();

        if (!seat || seat.status !== "available") {
          throw new Error(`La silla ${seatId} ya no está disponible.`);
        }

        const { error: holdErr } = await supabase
          .from("seats")
          .update({ status: "held", hold_expires_at: holdExpiry })
          .eq("id", seatId)
          .eq("status", "available");

        if (holdErr) throw new Error("Error al reservar las sillas.");
        heldSeats.push(seatId);
      }
    } catch (err) {
      if (heldSeats.length > 0) {
        await supabase
          .from("seats")
          .update({ status: "available", hold_expires_at: null })
          .in("id", heldSeats);
      }
      throw err;
    }
  }

  let receiptUrl = null;
  if (receiptFile && receiptFile.size > 0) {
    const fileExt = receiptFile.name.split('.').pop();
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
    const storageClient = createAdminClient();
    const { error: uploadError } = await storageClient.storage
      .from("receipts")
      .upload(fileName, receiptFile);

    if (uploadError) throw new Error(`Error subiendo el comprobante: ${uploadError.message}`);

    const { data: { publicUrl } } = storageClient.storage
      .from("receipts")
      .getPublicUrl(fileName);
    receiptUrl = publicUrl;
  }

  let discountAmount = 0;
  if (promoCode) {
    const { data: promo } = await supabase
      .from("promo_codes")
      .select("*")
      .eq("code", promoCode.toUpperCase())
      .single();

    if (promo) {
      const now = new Date().toISOString();
      const validEvent = !promo.event_id || promo.event_id === formData.get("eventId");
      const validExpiry = !promo.expires_at || promo.expires_at > now;
      const validUses = !promo.max_uses || promo.used_count < promo.max_uses;

      if (validEvent && validExpiry && validUses) {
        discountAmount = promo.discount_type === "percent"
          ? Math.round(computedSubtotal * (promo.discount_value / 100))
          : Math.min(promo.discount_value, computedSubtotal);

        await supabase
          .from("promo_codes")
          .update({ used_count: promo.used_count + 1 })
          .eq("id", promo.id);
      }
    }
  }

  const finalSubtotal = Math.max(0, computedSubtotal - discountAmount);
  const finalTotal = finalSubtotal + computedServiceFee;

  const adminClient = createAdminClient();
  const orderId = crypto.randomUUID();
  const { error: orderError } = await adminClient.from("orders").insert({
    id: orderId,
    user_id: user?.id || null,
    email,
    customer_name: customerName,
    customer_phone: phone,
    customer_id_number: idNumber,
    status: 'pending',
    subtotal: finalSubtotal,
    service_fee: computedServiceFee,
    total: finalTotal,
    payment_method: paymentMethod,
    receipt_url: receiptUrl,
    tenant_id: tenantId || undefined
  });

  if (orderError) throw orderError;

  if (tenantId) {
    await trackUsageAction(tenantId, "ordenes", 1);
  }

  if (seatIds.length > 0) {
    const seatItems = seatIds.map(seatId => ({
      order_id: orderId,
      zone_id: zoneId,
      function_id: functionId,
      seat_id: seatId,
      quantity: 1,
      unit_price: unitPrice,
      item_type: 'adult'
    }));
    let { error: itemErr } = await adminClient.from("order_items").insert(seatItems);
    if (itemErr && (itemErr.message?.includes("item_type") || itemErr.code === "PGRST204")) {
      const retryItems = seatIds.map(seatId => ({
        order_id: orderId,
        zone_id: zoneId,
        function_id: functionId,
        seat_id: seatId,
        quantity: 1,
        unit_price: unitPrice
      }));
      await adminClient.from("order_items").insert(retryItems);
    }
  } else if (allowsMinors && minorQty > 0) {
    const adultItem = {
      order_id: orderId,
      zone_id: zoneId,
      function_id: functionId,
      quantity: adultQty,
      unit_price: adultUnitPrice,
      item_type: 'adult'
    };
    const minorItem = {
      order_id: orderId,
      zone_id: zoneId,
      function_id: functionId,
      quantity: minorQty,
      unit_price: minorUnitPrice,
      item_type: 'minor'
    };
    let { error: itemErr } = await adminClient.from("order_items").insert([adultItem, minorItem]);
    if (itemErr && (itemErr.message?.includes("item_type") || itemErr.code === "PGRST204")) {
      delete (adultItem as any).item_type;
      delete (minorItem as any).item_type;
      await adminClient.from("order_items").insert([adultItem, minorItem]);
    }
  } else {
    const generalItem = {
      order_id: orderId,
      zone_id: zoneId,
      function_id: functionId,
      quantity: quantity,
      unit_price: unitPrice,
      item_type: 'adult'
    };
    let { error: itemErr } = await adminClient.from("order_items").insert(generalItem);
    if (itemErr && (itemErr.message?.includes("item_type") || itemErr.code === "PGRST204")) {
      delete (generalItem as any).item_type;
      await adminClient.from("order_items").insert(generalItem);
    }
  }

  return { success: true, orderId };
}

export async function approveOrderAction(orderId: string) {
  if (!(await assertTenantAccess(await getOrderTenantId(orderId)))) return { success: false, error: "Acceso denegado" };
  const supabase = createAdminClient();

  const { error } = await supabase.from("orders")
    .update({ status: "paid" })
    .eq("id", orderId);

  if (error) return { success: false, error: error.message };

  // Actualizar verificaciones asociadas si existen
  await supabase
    .from("payment_verifications")
    .update({ status: "verified", verified_at: new Date().toISOString() })
    .filter("extracted_data->>orderId", "eq", orderId);

  const { data: items } = await supabase.from("order_items").select("*").eq("order_id", orderId);
  if (items) {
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
  }

  await generateTicketsForOrder(orderId);

  // Enviar correo de confirmación automáticamente
  try {
    await resendTicketsEmailAction(orderId);
  } catch (e) {
    console.warn("Could not send approval email:", e);
  }

  return { success: true };
}

export async function rejectOrderAction(orderId: string) {
  if (!(await assertTenantAccess(await getOrderTenantId(orderId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("orders")
    .update({ status: "cancelled" })
    .eq("id", orderId);
  if (error) return { success: false, error: error.message };

  const { data: items } = await supabase.from("order_items").select("seat_id").eq("order_id", orderId);
  if (items) {
    for (const item of items) {
      if (item.seat_id) {
        await supabase
          .from("seats")
          .update({ status: "available", hold_expires_at: null })
          .eq("id", item.seat_id);
      }
    }
  }

  return { success: true };
}

export async function cancelSaleAction(orderId: string) {
  if (!(await assertTenantAccess(await getOrderTenantId(orderId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = await createClient();

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .single();

  if (orderError || !order) {
    return { success: false, error: orderError?.message || "Orden no encontrada" };
  }

  if (order.status === "cancelled") {
    return { success: false, error: "La venta ya está anulada" };
  }

  const { data: items, error: itemsError } = await supabase
    .from("order_items")
    .select("zone_id, seat_id, quantity")
    .eq("order_id", orderId);

  if (itemsError) return { success: false, error: itemsError.message };

  const { error: updateOrderError } = await supabase
    .from("orders")
    .update({ status: "cancelled" })
    .eq("id", orderId);

  if (updateOrderError) return { success: false, error: updateOrderError.message };

  const { error: ticketError } = await supabase
    .from("tickets")
    .update({ status: "cancelled" })
    .eq("order_id", orderId);

  if (ticketError) return { success: false, error: ticketError.message };

  for (const item of items ?? []) {
    if (item.seat_id) {
      await supabase
        .from("seats")
        .update({ status: "available", hold_expires_at: null })
        .eq("id", item.seat_id);
    }

    if (order.status === "paid" && item.zone_id) {
      const { data: zone } = await supabase
        .from("zones")
        .select("sold_count")
        .eq("id", item.zone_id)
        .single();

      if (zone) {
        await supabase
          .from("zones")
          .update({ sold_count: Math.max(0, Number(zone.sold_count ?? 0) - Number(item.quantity ?? 0)) })
          .eq("id", item.zone_id);
      }
    }
  }

  return { success: true };
}

export async function deleteOrderAction(orderId: string) {
  if (!(await assertTenantAccess(await getOrderTenantId(orderId)))) return { success: false, error: "Acceso denegado" };
  const supabase = createAdminClient();

  const { data: order } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .single();

  if (!order) {
    return { success: false, error: "Orden no encontrada" };
  }

  const { data: items } = await supabase
    .from("order_items")
    .select("zone_id, seat_id, quantity")
    .eq("order_id", orderId);

  for (const item of items ?? []) {
    if (item.seat_id) {
      await supabase
        .from("seats")
        .update({ status: "available", hold_expires_at: null })
        .eq("id", item.seat_id);
    }

    if (order.status === "paid" && item.zone_id) {
      const { data: zone } = await supabase
        .from("zones")
        .select("sold_count")
        .eq("id", item.zone_id)
        .single();

      if (zone) {
        await supabase
          .from("zones")
          .update({ sold_count: Math.max(0, Number(zone.sold_count ?? 0) - Number(item.quantity ?? 0)) })
          .eq("id", item.zone_id);
      }
    }
  }

  await supabase.from("payment_verifications").delete().filter("extracted_data->>orderId", "eq", orderId);
  await supabase.from("tickets").delete().eq("order_id", orderId);
  await supabase.from("order_items").delete().eq("order_id", orderId);
  const { error } = await supabase.from("orders").delete().eq("id", orderId);

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true, message: "Venta eliminada por completo" };
}

export async function redeemTicketAction(rawTicketCode: string, expectedFunctionId?: string) {
  await requireAdmin();
  const user = await requireAuth();
  const supabase = await createClient();

  if (!rawTicketCode) {
    return { status: "invalid", message: "❌ Código vacío o ilegible" };
  }

  // Limpiar y extraer código (acepta URLs completas https://.../TB-XXXX o texto directo)
  let ticketCode = rawTicketCode.trim();
  const tbMatch = ticketCode.match(/TB-[A-Z0-9]+(-[A-Z0-9]+)?/i);
  if (tbMatch) {
    ticketCode = tbMatch[0].toUpperCase();
  } else {
    ticketCode = ticketCode.toUpperCase();
  }
  
  let { data: ticket, error: fetchError } = await supabase.from("tickets")
    .select("id, order_id, function_id, zone_id, seat_id, holder_name, code, qr_data, status, issued_at, redeemed_at, ticket_type")
    .or(`code.eq.${ticketCode},qr_data.eq.${ticketCode}`)
    .maybeSingle();

  if (fetchError && (fetchError.message?.includes("ticket_type") || fetchError.code === "PGRST204")) {
    const fallback = await supabase.from("tickets")
      .select("id, order_id, function_id, zone_id, seat_id, holder_name, code, qr_data, status, issued_at, redeemed_at")
      .or(`code.eq.${ticketCode},qr_data.eq.${ticketCode}`)
      .maybeSingle();
    ticket = fallback.data as any;
    fetchError = fallback.error;
  }

  if (fetchError || !ticket) {
    return { 
      status: "invalid", 
      message: `❌ Código no encontrado (${ticketCode})` 
    };
  }

  // Verificar pertenencia al tenant del admin
  if (user.role !== "super_admin") {
    const orderTenantId = await getOrderTenantId(ticket.order_id);
    if (!orderTenantId || orderTenantId !== user.tenant_id) {
      return { status: "invalid", message: "❌ No tienes permisos para esta boleta." };
    }
  }

  let zone: { id: string; name: string; color: string } | null = null;
  let seat: { id: string; row_name: string; number: string } | null = null;
  let eventFunction: { id: string; name: string; starts_at: string; event_id: string } | null = null;
  let event: { id: string; name: string; image_url?: string } | null = null;
  let order: { id: string; customer_name?: string | null; customer_id_number?: string | null; email?: string | null } | null = null;

  if (ticket.zone_id) {
    const { data: zoneData } = await supabase.from("zones").select("id, name, color").eq("id", ticket.zone_id).maybeSingle();
    zone = zoneData;
  }

  if (ticket.seat_id) {
    const { data: seatData } = await supabase.from("seats").select("id, row_name, number").eq("id", ticket.seat_id).maybeSingle();
    seat = seatData;
  }

  if (ticket.function_id) {
    const { data: fnData } = await supabase.from("event_functions").select("id, name, starts_at, event_id").eq("id", ticket.function_id).maybeSingle();
    eventFunction = fnData;
    if (eventFunction?.event_id) {
      const { data: evData } = await supabase.from("events").select("id, name, image_url").eq("id", eventFunction.event_id).maybeSingle();
      event = evData;
    }
  }

  if (ticket.order_id) {
    const { data: orderData } = await supabase.from("orders").select("id, customer_name, customer_id_number, email").eq("id", ticket.order_id).maybeSingle();
    order = orderData;
  }

  const isMinor = (ticket as any)?.ticket_type === "minor";
  const baseDetails = {
    code: ticket.code,
    holder: ticket.holder_name || order?.customer_name || "Asistente",
    buyerDocument: order?.customer_id_number || "No registrado",
    zone: zone?.name || "General",
    zoneColor: zone?.color || "#7c3aed",
    seat: seat ? `Fila ${seat.row_name} - Silla ${seat.number}` : "General / Sin Silla",
    event: event?.name || "Evento",
    functionName: eventFunction?.name || "",
    ticketType: (ticket as any)?.ticket_type || (isMinor ? "minor" : "adult"),
    redeemedAt: ticket.redeemed_at,
  };

  // 1. Verificar si ya fue canjeada previamente (Anti-duplicados)
  if (ticket.status === "redeemed") {
    const redeemedTime = ticket.redeemed_at 
      ? new Date(ticket.redeemed_at).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }) 
      : "previamente";
    const redeemedDate = ticket.redeemed_at 
      ? new Date(ticket.redeemed_at).toLocaleDateString("es-CO", { timeZone: "America/Bogota" }) 
      : "";
    return { 
      status: "already_redeemed", 
      message: `⚠️ BOLETA YA INGRESADA (Canjeada a las ${redeemedTime} del ${redeemedDate})`,
      ticketDetails: baseDetails
    };
  }

  // 2. Verificar estado de la boleta (activa, cancelada, transferida)
  if (ticket.status !== "active") {
    return { 
      status: "invalid", 
      message: `❌ Boleta NO está activa (Estado actual: ${ticket.status.toUpperCase()})`,
      ticketDetails: baseDetails
    };
  }

  // 3. Verificar que pertenezca a la función seleccionada en puerta
  if (expectedFunctionId && ticket.function_id && ticket.function_id !== expectedFunctionId) {
    return {
      status: "invalid",
      message: `🚫 BOLETA DE OTRO EVENTO O FECHA: Pertenece a "${event?.name || 'Evento'}" (${eventFunction?.name || 'Otra función'}), no al evento actual en puerta`,
      ticketDetails: baseDetails
    };
  }

  // 4. Actualización ATÓMICA para prevenir ingresos duplicados concurrentes en múltiples puertas
  const nowIso = new Date().toISOString();
  const { data: updatedTicket, error: updateError } = await supabase
    .from("tickets")
    .update({ status: "redeemed", redeemed_at: nowIso })
    .eq("id", ticket.id)
    .eq("status", "active") // Solo si sigue activa en este milisegundo exacto
    .select("id, redeemed_at")
    .maybeSingle();

  if (!updatedTicket || updateError) {
    return {
      status: "already_redeemed",
      message: "⚠️ DUPLICADO DETECTADO: Esta boleta acaba de ingresar en otro punto de control.",
      ticketDetails: baseDetails
    };
  }

  return { 
    status: "valid", 
    message: isMinor ? "✅ ¡ENTRADA MENOR VÁLIDA (VERIFICAR ACOMPAÑANTE ADULTO)!" : "✅ ¡ENTRADA VÁLIDA - INGRESO AUTORIZADO!",
    ticketDetails: {
      ...baseDetails,
      redeemedAt: nowIso
    }
  };
}

export async function getAdmissionEventsAction() {
  await requireAdmin();
  const supabase = await createClient();
  const actor = await requireAuth();
  let query = supabase
    .from("event_functions")
    .select("id, name, starts_at, event_id, events(id, name, image_url, tenant_id)")
    .order("starts_at", { ascending: false });

  if (actor.role !== "super_admin" && actor.tenant_id) {
    query = query.eq("events.tenant_id", actor.tenant_id);
  }

  const { data, error } = await query;

  if (error) return { success: false, error: error.message, functions: [] };
  return { success: true, functions: data || [] };
}

export async function getAdmissionStatsAction(functionId?: string) {
  await requireAdmin();
  const supabase = await createClient();
  const actor = await requireAuth();

  let query = supabase.from("tickets").select("id, function_id, zone_id, status, holder_name, code, redeemed_at, ticket_type, orders(tenant_id)");
  if (functionId) {
    query = query.eq("function_id", functionId);
  }

  if (actor.role !== "super_admin" && actor.tenant_id) {
    query = query.eq("orders.tenant_id", actor.tenant_id);
  }
  const { data: tickets, error } = await query;
  if (error) return { success: false, error: error.message };

  const list = tickets || [];
  const total = list.length;
  const redeemed = list.filter((t) => t.status === "redeemed").length;
  const active = list.filter((t) => t.status === "active").length;
  const other = total - redeemed - active;

  // Estadísticas por zona
  let zonesStats: Array<{ id: string; name: string; color: string; total: number; redeemed: number; pending: number }> = [];
  if (functionId) {
    const { data: zones } = await supabase.from("zones").select("id, name, color").eq("function_id", functionId);
    if (zones) {
      zonesStats = zones.map((z) => {
        const zoneTickets = list.filter((t) => t.zone_id === z.id);
        const zRedeemed = zoneTickets.filter((t) => t.status === "redeemed").length;
        return {
          id: z.id,
          name: z.name,
          color: z.color || "#7c3aed",
          total: zoneTickets.length,
          redeemed: zRedeemed,
          pending: zoneTickets.length - zRedeemed,
        };
      });
    }
  }

  // Últimos 25 ingresos en tiempo real
  const recentAdmissions = list
    .filter((t) => t.status === "redeemed" && t.redeemed_at)
    .sort((a, b) => new Date(b.redeemed_at!).getTime() - new Date(a.redeemed_at!).getTime())
    .slice(0, 25);

  return {
    success: true,
    stats: {
      total,
      redeemed,
      active,
      other,
      percentage: total > 0 ? Math.round((redeemed / total) * 100) : 0,
    },
    zonesStats,
    recentAdmissions,
  };
}

export async function searchTicketsForAdmissionAction(queryStr: string, functionId?: string) {
  await requireAdmin();
  const supabase = await createClient();
  const actor = await requireAuth();
  const cleanQuery = queryStr.trim();
  if (!cleanQuery) return { success: true, tickets: [] };

  // Buscar por código o titular
  let ticketQuery = supabase
    .from("tickets")
    .select("id, order_id, function_id, zone_id, seat_id, holder_name, code, status, redeemed_at, ticket_type, zones(name, color), seats(row_name, number), orders(tenant_id)")
    .or(`code.ilike.%${cleanQuery}%,holder_name.ilike.%${cleanQuery}%`);

  if (functionId) {
    ticketQuery = ticketQuery.eq("function_id", functionId);
  }

  if (actor.role !== "super_admin" && actor.tenant_id) {
    ticketQuery = ticketQuery.eq("orders.tenant_id", actor.tenant_id);
  }

  const { data: ticketsByCodeOrHolder } = await ticketQuery.limit(25);

  // Buscar también en órdenes por número de documento o nombre
  let ordersQuery = supabase
    .from("orders")
    .select("id, customer_name, customer_id_number, email, tenant_id")
    .or(`customer_id_number.ilike.%${cleanQuery}%,customer_name.ilike.%${cleanQuery}%`)
    .limit(10);

  if (actor.role !== "super_admin" && actor.tenant_id) {
    ordersQuery = ordersQuery.eq("tenant_id", actor.tenant_id);
  }

  const { data: matchingOrders } = await ordersQuery;
  let ticketsFromOrders: any[] = [];
  if (matchingOrders && matchingOrders.length > 0) {
    const orderIds = matchingOrders.map((o) => o.id);
    let orderTicketsQuery = supabase
      .from("tickets")
      .select("id, order_id, function_id, zone_id, seat_id, holder_name, code, status, redeemed_at, ticket_type, zones(name, color), seats(row_name, number)")
      .in("order_id", orderIds);
    if (functionId) {
      orderTicketsQuery = orderTicketsQuery.eq("function_id", functionId);
    }
    const { data: ot } = await orderTicketsQuery.limit(30);
    if (ot) ticketsFromOrders = ot;
  }

  const combined = [...(ticketsByCodeOrHolder || []), ...ticketsFromOrders];
  const unique = Array.from(new Map(combined.map((t) => [t.id, t])).values());

  return { success: true, tickets: unique };
}


export async function addToCart(data: { 
  functionId: string, 
  zoneId: string | null, 
  seatIds: string[], 
  quantity: number 
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let tenantId: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("tenant_id")
      .eq("id", user.id)
      .single();
    tenantId = profile?.tenant_id || null;
  }

  if (tenantId) {
    const canOrder = await checkFeatureAction(tenantId, "ordenes");
    if (!canOrder) {
      throw new Error("Esta empresa no tiene habilitada la función de órdenes o ha excedido su límite.");
    }
  }

  // 1. Obtener o crear carrito para el usuario
  let { data: cart } = await supabase
    .from("shopping_carts")
    .select("id")
    .eq("user_id", user?.id || "") // Simplificado para usar user_id
    .maybeSingle();

  if (!cart) {
    const { data: newCart, error: cartError } = await supabase
      .from("shopping_carts")
      .insert({ user_id: user?.id || null })
      .select("id")
      .single();
    if (cartError) throw cartError;
    cart = newCart;
  }

  // 2. Insertar items
  const items = data.seatIds.length > 0 
    ? data.seatIds.map(s => ({ 
        cart_id: cart.id, 
        function_id: data.functionId, 
        zone_id: data.zoneId, 
        seat_id: s, 
        quantity: 1 
      }))
    : [{ 
        cart_id: cart.id, 
        function_id: data.functionId, 
        zone_id: data.zoneId, 
        quantity: data.quantity 
      }];

  const { error: itemsError } = await supabase.from("shopping_cart_items").insert(items);
  if (itemsError) throw itemsError;
  return { success: true };
}

export async function saveAppConfig(key: string, value: any) {
  await requireAdmin();
  const supabase = await createClient();
  
  const { error } = await supabase
    .from("app_config")
    .upsert({ key, value });

  if (error) throw error;
  return { success: true };
}

export async function getAppConfig(key: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", key)
    .single();

  return data?.value || null;
}

export async function getMercadoPagoConfigAction() {
  await requireSuperAdmin();
  try {
    const supabase = createAdminClient();
    const { data } = await supabase
      .from('payment_methods')
      .select('verification_config')
      .eq('id', 'mercadopago')
      .maybeSingle();

    const fileOrEnvConfig = getMercadoPagoConfig();
    const dbConfig = (data?.verification_config as Partial<MercadoPagoConfig>) || {};

    const config: MercadoPagoConfig = {
      accessToken: dbConfig.accessToken || fileOrEnvConfig.accessToken || '',
      publicKey: dbConfig.publicKey || fileOrEnvConfig.publicKey || '',
      env: dbConfig.env || fileOrEnvConfig.env || 'sandbox',
      webhookSecret: dbConfig.webhookSecret || fileOrEnvConfig.webhookSecret || '',
      webhookUrl: dbConfig.webhookUrl || fileOrEnvConfig.webhookUrl || '',
    };
    return { success: true, config };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function saveMercadoPagoConfigAction(config: MercadoPagoConfig) {
  await requireSuperAdmin();
  const validation = validateMercadoPagoConfig(config);
  if (!validation.valid) {
    return { success: false, errors: validation.errors };
  }
  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from('payment_methods')
      .update({ verification_config: config })
      .eq('id', 'mercadopago');

    if (error) {
      return { success: false, errors: [error.message] };
    }

    try {
      saveMercadoPagoConfig(config);
    } catch {
      // Ignorar en entornos serverless de solo lectura como Vercel
    }

    return { success: true };
  } catch (error: any) {
    return { success: false, errors: [error.message || 'Error guardando configuración'] };
  }
}

export async function generateTicketsForOrder(orderId: string) {
  const user = await requireAuth();
  const orderTenantId = await getOrderTenantId(orderId);
  if (user.role !== "super_admin" && (!orderTenantId || orderTenantId !== user.tenant_id)) {
    return;
  }
  const supabase = createAdminClient();

  // Protección de idempotencia: evitar duplicar boletas si la función se llama varias veces (ej. webhook + redirección)
  const { count: existingCount } = await supabase
    .from("tickets")
    .select("id", { count: "exact", head: true })
    .eq("order_id", orderId);

  if (existingCount && existingCount > 0) {
    return;
  }

  const { data: items } = await supabase.from("order_items").select("*").eq("order_id", orderId);
  if (!items || items.length === 0) return;

  const { data: order } = await supabase.from("orders").select("*").eq("id", orderId).single();

  for (const item of items) {
    let countToCreate = item.quantity;
    if (item.zone_id) {
      const { data: z } = await supabase.from("zones").select("sale_type, capacity").eq("id", item.zone_id).maybeSingle();
      if (z && z.sale_type === "full_zone" && z.capacity && z.capacity > 0) {
        countToCreate = item.quantity * z.capacity;
      }
    }

    const isMinor = (item as any).item_type === "minor";
    const holderName = isMinor
      ? (order?.customer_name ? `${order.customer_name} (Menor a cargo)` : "Menor de Edad")
      : (order?.customer_name || "Asistente");

    for (let i = 0; i < countToCreate; i++) {
      const code = generateSecureTicketCode();
      const ticketPayload: any = {
        order_id: orderId,
        function_id: item.function_id,
        zone_id: item.zone_id,
        seat_id: item.seat_id,
        holder_name: holderName,
        ticket_type: isMinor ? 'minor' : 'adult',
        code,
        qr_data: code,
        status: 'active'
      };

      let { error: ticketError } = await supabase.from("tickets").insert(ticketPayload);
      if (ticketError && (ticketError.message?.includes("ticket_type") || ticketError.code === "PGRST204")) {
        delete ticketPayload.ticket_type;
        const retry = await supabase.from("tickets").insert(ticketPayload);
        ticketError = retry.error;
      }

      if (ticketError) {
        console.error("[generateTicketsForOrder] Error creating ticket:", ticketError);
      }
    }
  }
}

export async function saveZoneCoordinatesAction(zoneId: string, coords: string | null) {
  if (!(await assertTenantAccess(await getZoneTenantId(zoneId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("zones")
    .update({ map_coords: coords })
    .eq("id", zoneId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function renameZoneAction(zoneId: string, newName: string) {
  if (!(await assertTenantAccess(await getZoneTenantId(zoneId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("zones")
    .update({ name: newName })
    .eq("id", zoneId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function divideZoneAction(
  parentZoneId: string,
  divisions: { name: string; capacity: number }[]
) {
  await requireAdmin();
  const supabase = await createClient();

  const { data: parent, error: fetchErr } = await supabase
    .from("zones")
    .select("*")
    .eq("id", parentZoneId)
    .single();

  if (fetchErr || !parent) return { success: false, error: fetchErr?.message ?? "Zona no encontrada" };

  const children = divisions.map((d, i) => ({
    function_id: parent.function_id,
    parent_id: parentZoneId,
    name: d.name,
    price: parent.price,
    capacity: d.capacity,
    sold_count: 0,
    color: parent.color,
    sort_order: parent.sort_order + i + 1,
  }));

  const { data: created, error: insertErr } = await supabase
    .from("zones")
    .insert(children)
    .select();

  if (insertErr) return { success: false, error: insertErr.message };
  return { success: true, zones: created };
}

export async function addZoneAction(
  functionId: string,
  name: string,
  price: number,
  capacity: number | null,
  color: string,
  presalePrice?: number | null,
  presaleEndAt?: string | null,
  saleType?: "individual" | "full_zone",
  isLocked?: boolean,
  hasSeats?: boolean,
  minorPrice?: number | null,
  minorPresalePrice?: number | null,
  promoPackageQty?: number | null,
  promoPackagePrice?: number | null,
  promoPackageName?: string | null,
  isPromoActive?: boolean,
  promoSinglePrice?: number | null,
  promoEndAt?: string | null
) {
  if (!(await assertTenantAccess(await getFunctionTenantId(functionId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = createAdminClient();

  const { count } = await supabase
    .from("zones")
    .select("*", { count: "exact", head: true })
    .eq("function_id", functionId);

  const payload: any = {
    function_id: functionId,
    name,
    price,
    capacity,
    color,
    sort_order: (count ?? 0) + 1,
    sale_type: saleType ?? "individual",
    is_locked: isLocked ?? false,
    has_seats: hasSeats ?? true,
    is_promo_active: isPromoActive ?? false,
  };

  if (minorPrice !== undefined && minorPrice !== null) {
    payload.minor_price = minorPrice;
  }
  if (minorPresalePrice !== undefined && minorPresalePrice !== null) {
    payload.minor_presale_price = minorPresalePrice;
  }
  if (presalePrice !== undefined && presalePrice !== null) {
    payload.presale_price = presalePrice;
  }
  if (presaleEndAt) {
    payload.presale_end_at = presaleEndAt;
  }
  if (promoSinglePrice !== undefined && promoSinglePrice !== null) {
    payload.promo_single_price = promoSinglePrice;
  }
  if (promoPackageQty !== undefined && promoPackageQty !== null) {
    payload.promo_package_qty = promoPackageQty;
  }
  if (promoPackagePrice !== undefined && promoPackagePrice !== null) {
    payload.promo_package_price = promoPackagePrice;
  }
  if (promoPackageName !== undefined && promoPackageName !== null) {
    payload.promo_package_name = promoPackageName;
  }
  if (promoEndAt) {
    payload.promo_end_at = promoEndAt;
  }

  let { data, error } = await supabase
    .from("zones")
    .insert(payload)
    .select()
    .single();

  if (error && (error.message?.includes("promo") || error.message?.includes("minor_price") || error.message?.includes("minor_presale_price") || error.message?.includes("is_locked") || error.message?.includes("has_seats") || error.message?.includes("presale_price") || error.code === "PGRST204")) {
    delete payload.minor_price;
    delete payload.minor_presale_price;
    delete payload.is_locked;
    delete payload.has_seats;
    delete payload.presale_price;
    delete payload.presale_end_at;
    delete payload.sale_type;
    delete payload.is_promo_active;
    delete payload.promo_single_price;
    delete payload.promo_package_qty;
    delete payload.promo_package_price;
    delete payload.promo_package_name;
    delete payload.promo_end_at;
    const retry = await supabase.from("zones").insert(payload).select().single();
    data = retry.data;
    error = retry.error;
  }

  if (error) return { success: false, error: error.message };
  return { success: true, zone: data };
}

export async function updateZoneAction(
  zoneId: string,
  data: {
    name?: string;
    price?: number;
    minor_price?: number | null;
    minor_presale_price?: number | null;
    presale_price?: number | null;
    presale_end_at?: string | null;
    sale_type?: "individual" | "full_zone";
    capacity?: number | null;
    color?: string;
    is_locked?: boolean;
    has_seats?: boolean;
    is_promo_active?: boolean;
    promo_single_price?: number | null;
    promo_package_qty?: number | null;
    promo_package_price?: number | null;
    promo_package_name?: string | null;
    promo_end_at?: string | null;
  }
) {
  if (!(await assertTenantAccess(await getZoneTenantId(zoneId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = createAdminClient();

  const updateData: Record<string, any> = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.price !== undefined) updateData.price = data.price;
  if (data.minor_price !== undefined) updateData.minor_price = data.minor_price;
  if (data.minor_presale_price !== undefined) updateData.minor_presale_price = data.minor_presale_price;
  if (data.presale_price !== undefined) updateData.presale_price = data.presale_price;
  if (data.presale_end_at !== undefined) updateData.presale_end_at = data.presale_end_at;
  if (data.sale_type !== undefined) updateData.sale_type = data.sale_type;
  if (data.capacity !== undefined) updateData.capacity = data.capacity;
  if (data.color !== undefined) updateData.color = data.color;
  if (data.is_locked !== undefined) updateData.is_locked = data.is_locked;
  if (data.has_seats !== undefined) updateData.has_seats = data.has_seats;
  if (data.is_promo_active !== undefined) updateData.is_promo_active = data.is_promo_active;
  if (data.promo_single_price !== undefined) updateData.promo_single_price = data.promo_single_price;
  if (data.promo_package_qty !== undefined) updateData.promo_package_qty = data.promo_package_qty;
  if (data.promo_package_price !== undefined) updateData.promo_package_price = data.promo_package_price;
  if (data.promo_package_name !== undefined) updateData.promo_package_name = data.promo_package_name;
  if (data.promo_end_at !== undefined) updateData.promo_end_at = data.promo_end_at;

  let { data: updated, error } = await supabase
    .from("zones")
    .update(updateData)
    .eq("id", zoneId)
    .select()
    .single();

  if (error && (error.message?.includes("promo") || error.message?.includes("minor_price") || error.message?.includes("minor_presale_price") || error.message?.includes("is_locked") || error.message?.includes("has_seats") || error.message?.includes("presale_price") || error.code === "PGRST204")) {
    delete updateData.minor_price;
    delete updateData.minor_presale_price;
    delete updateData.is_locked;
    delete updateData.has_seats;
    delete updateData.presale_price;
    delete updateData.presale_end_at;
    delete updateData.sale_type;
    delete updateData.is_promo_active;
    delete updateData.promo_single_price;
    delete updateData.promo_package_qty;
    delete updateData.promo_package_price;
    delete updateData.promo_package_name;
    delete updateData.promo_end_at;
    const retry = await supabase.from("zones").update(updateData).eq("id", zoneId).select().single();
    updated = retry.data;
    error = retry.error;
  }

  if (error) return { success: false, error: error.message };
  return { success: true, zone: updated };
}

export async function deleteZoneAction(zoneId: string) {
  if (!(await assertTenantAccess(await getZoneTenantId(zoneId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = createAdminClient();

  // Find all zone IDs to delete (the target zone + any child subzones)
  const { data: childZones } = await supabase
    .from("zones")
    .select("id")
    .eq("parent_id", zoneId);

  const allZoneIds = [zoneId, ...(childZones ?? []).map((z) => z.id)];

  // Check if tickets exist for any of these zones
  const { count: ticketsCount } = await supabase
    .from("tickets")
    .select("*", { count: "exact", head: true })
    .in("zone_id", allZoneIds);

  if (ticketsCount && ticketsCount > 0) {
    return {
      success: false,
      error: "No se puede eliminar la zona porque ya existen boletas emitidas asociadas a ella.",
    };
  }

  // Clear shopping cart items referencing these zones
  await supabase.from("shopping_cart_items").delete().in("zone_id", allZoneIds);

  // Clear seats referencing these zones
  await supabase.from("seats").delete().in("zone_id", allZoneIds);

  // Clear order_items reference if any
  await supabase.from("order_items").update({ zone_id: null }).in("zone_id", allZoneIds);

  // Delete child zones first if any
  if (childZones && childZones.length > 0) {
    const { error: childErr } = await supabase
      .from("zones")
      .delete()
      .in("id", childZones.map((z) => z.id));
    if (childErr) return { success: false, error: childErr.message };
  }

  // Delete target zone
  const { error } = await supabase.from("zones").delete().eq("id", zoneId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}


export async function generateSeatsAction(zoneId: string, rows: number, seatsPerRow: number) {
  if (!(await assertTenantAccess(await getZoneTenantId(zoneId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = await createClient();

  const { data: zone, error: zoneErr } = await supabase
    .from("zones")
    .select("function_id")
    .eq("id", zoneId)
    .single();

  if (zoneErr || !zone) return { success: false, error: zoneErr?.message ?? "Zona no encontrada" };

  const seats = [];
  for (let i = 0; i < rows; i++) {
    const rowName = String.fromCharCode(65 + i);
    for (let j = 1; j <= seatsPerRow; j++) {
      seats.push({
        zone_id: zoneId,
        function_id: zone.function_id,
        row_name: rowName,
        number: String(j),
        status: "available",
      });
    }
  }

  const { error } = await supabase.from("seats").insert(seats);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function updateEventStatusAction(eventId: string, status: string) {
  if (!(await assertTenantAccess(await getEventTenantId(eventId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("events")
    .update({ status })
    .eq("id", eventId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteEventAction(eventId: string) {
  if (!(await assertTenantAccess(await getEventTenantId(eventId)))) return { success: false, error: "Acceso denegado" };
  const admin = createAdminClient();

  // 1) Obtener las funciones de este evento (las zonas/sillas se borran en cascade)
  const { data: functions, error: fErr } = await admin
    .from("event_functions")
    .select("id")
    .eq("event_id", eventId);
  if (fErr) return { success: false, error: fErr.message };
  const functionIds = (functions ?? []).map((f: any) => f.id);

  let zoneIds: string[] = [];
  let seatIds: string[] = [];
  if (functionIds.length) {
    const { data: zones } = await admin
      .from("zones")
      .select("id")
      .in("function_id", functionIds);
    zoneIds = (zones ?? []).map((z: any) => z.id);
    const { data: seats } = await admin
      .from("seats")
      .select("id")
      .in("function_id", functionIds);
    seatIds = (seats ?? []).map((s: any) => s.id);
  }

  // 2) Borrar filas hijas que NO tienen ON DELETE CASCADE en la BD:
  //    promo_codes.event_id, tickets.{function_id,zone_id,seat_id},
  //    order_items.{function_id,zone_id,seat_id}
  const { error: promoErr } = await admin
    .from("promo_codes")
    .delete()
    .eq("event_id", eventId);
  if (promoErr) return { success: false, error: promoErr.message };

  const childCols: Record<string, string[]> = {
    function_id: functionIds,
    zone_id: zoneIds,
    seat_id: seatIds,
  };
  for (const [col, ids] of Object.entries(childCols)) {
    if (!ids.length) continue;
    const { error: tErr } = await admin.from("tickets").delete().in(col, ids as any);
    if (tErr) return { success: false, error: tErr.message };
    const { error: oErr } = await admin
      .from("order_items")
      .delete()
      .in(col, ids as any);
    if (oErr) return { success: false, error: oErr.message };
  }

  // 3) Borrar el evento. event_functions -> zones -> seats se eliminán en cascade.
  const { error } = await admin.from("events").delete().eq("id", eventId);
  if (error) return { success: false, error: error.message };

  return { success: true };
}

export async function getUsersAction() {
  try {
    const actor = await requireAdmin();
    const admin = createAdminClient();
    const { data, error: usersErr } = await admin.auth.admin.listUsers();
    if (usersErr) return { success: false, error: usersErr.message, users: [] };
    const users = data?.users ?? [];

    const { data: profiles, error: profilesErr } = await admin.from("profiles").select("*");
    if (profilesErr) return { success: false, error: profilesErr.message, users: [] };

    const profileMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));

    // AISLAMIENTO: un admin normal solo ve usuarios de su propio tenant
    const isSuper = actor.role === "super_admin";
    const visibleIds = new Set(
      (profiles ?? [])
        .filter((p: any) => isSuper || p.tenant_id === actor.tenant_id)
        .map((p: any) => p.id)
    );

    const merged = (users ?? [])
      .filter((u: any) => profileMap.get(u.id)?.role !== "super_admin")
      .filter((u: any) => visibleIds.has(u.id))
      .map((u: any) => ({
        id: u.id,
        email: u.email,
        created_at: u.created_at,
        name: profileMap.get(u.id)?.name ?? u.user_metadata?.name ?? "",
        role: profileMap.get(u.id)?.role ?? "customer",
      }));

    return { success: true, users: merged };
  } catch (e: any) {
    return { success: false, error: e?.message ?? "Error al cargar usuarios", users: [] };
  }
}

export async function updateUserRoleAction(userId: string, role: string) {
  if (!(await assertUserAccess(userId))) return { success: false, error: "Acceso denegado: no puedes modificar usuarios de otra empresa" };
  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ role })
    .eq("id", userId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function createUserAction(data: {
  email: string;
  password: string;
  name: string;
  role?: string;
  tenant_id?: string | null;
}) {
  await requireAdmin();
  const admin = createAdminClient();
  const actor = await requireAuth();

  // Un admin normal solo puede crear usuarios de su propio tenant
  if (actor.role !== "super_admin") {
    if (!actor.tenant_id) return { success: false, error: "No tienes tenant asignado." };
    data.tenant_id = actor.tenant_id;
  }

  if (!data.tenant_id) {
    return { success: false, error: "Falta tenant_id." };
  }

  const { data: authData, error: authError } = await admin.auth.admin.createUser({
    email: data.email,
    password: data.password,
    email_confirm: true,
    user_metadata: { name: data.name },
  });

  if (authError) return { success: false, error: authError.message };

  const userId = authData.user?.id;
  if (!userId) return { success: false, error: "No se pudo crear el usuario" };

  // Upsert del perfil: si el trigger de auth ya creó el perfil (ON CONFLICT DO NOTHING),
  // actualizamos rol/tenant para no duplicar filas.
  const { error: profileError } = await admin
    .from("profiles")
    .upsert(
      {
        id: userId,
        name: data.name,
        role: data.role ?? "customer",
        tenant_id: data.tenant_id ?? null,
      },
      { onConflict: "id" }
    );

  if (profileError) {
    // Rollback: eliminar el usuario de auth si falla el perfil
    await admin.auth.admin.deleteUser(userId);
    return { success: false, error: profileError.message };
  }

  return { success: true };
}

export async function deleteUserAction(userId: string) {
  if (!(await assertUserAccess(userId))) return { success: false, error: "Acceso denegado: no puedes eliminar usuarios de otra empresa" };
  const admin = createAdminClient();

  // Desvincular ordenes del usuario antes de eliminar
  await admin.from("orders").update({ user_id: null }).eq("user_id", userId);

  // Eliminar perfil primero
  const { error: profileError } = await admin.from("profiles").delete().eq("id", userId);
  if (profileError) {
    return { success: false, error: "Error al eliminar perfil: " + profileError.message };
  }

  // Eliminar usuario de auth
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return { success: false, error: error.message };

  return { success: true };
}

export async function updateUserProfileAction(userId: string, data: {
  name?: string;
  email?: string;
  role?: string;
  tenant_id?: string | null;
}) {
  if (!(await assertUserAccess(userId))) return { success: false, error: "Acceso denegado: no puedes modificar usuarios de otra empresa" };
  const admin = createAdminClient();

  // Verificar si el email ya está en uso por otro usuario
  if (data.email !== undefined && data.email.trim() !== "") {
    const { data: allUsers, error: listError } = await admin.auth.admin.listUsers();
    if (listError) {
      // Si falla la lista, continuamos y dejamos que el updateUserById lance el error específico
    } else if (allUsers?.users?.length > 0) {
      const userWithEmail = allUsers.users.find((u) => u.email === data.email);
      if (userWithEmail && userWithEmail.id !== userId) {
        return { success: false, error: "El email ya está en uso por otro usuario" };
      }
    }
  }
  // --------------------------------------------------------------

  // Verificar si existe el perfil, si no, crearlo
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  const updates: any = {};
  if (data.name !== undefined) updates.name = data.name;
  if (data.role !== undefined) updates.role = data.role;
  if (data.tenant_id !== undefined) updates.tenant_id = data.tenant_id;

  if (existingProfile) {
    if (Object.keys(updates).length > 0) {
      const { error } = await admin.from("profiles").update(updates).eq("id", userId);
      if (error) return { success: false, error: error.message };
    }
  } else {
    // Crear perfil si no existe
    const { error: insertError } = await admin.from("profiles").insert({
      id: userId,
      name: data.name ?? "",
      role: data.role ?? "customer",
      tenant_id: data.tenant_id ?? null,
    });
    if (insertError) return { success: false, error: insertError.message };
  }

  // Actualizar email en auth si se proporciona
  if (data.email !== undefined) {
    const { error: emailError } = await admin.auth.admin.updateUserById(userId, {
      email: data.email,
    });
    if (emailError) return { success: false, error: emailError.message };
  }

  return { success: true };
}

export async function resetUserPasswordAction(userId: string, newPassword: string) {
  if (!(await assertUserAccess(userId))) return { success: false, error: "Acceso denegado: no puedes restablecer la contraseña de usuarios de otra empresa" };
  const admin = createAdminClient();

  const { error } = await admin.auth.admin.updateUserById(userId, {
    password: newPassword,
  });
  if (error) return { success: false, error: error.message };

  return { success: true };
}


export async function createCategoryAction(name: string, slug: string, icon: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const { data, error } = await admin.from("categories").insert({ name, slug, icon }).select().single();
  if (error) return { success: false, error: error.message };
  return { success: true, category: data };
}

export async function updateCategoryAction(id: string, name: string, slug: string, icon: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("categories").update({ name, slug, icon }).eq("id", id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteCategoryAction(id: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("categories").delete().eq("id", id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function createVenueAction(name: string, city: string, address: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const { data, error } = await admin.from("venues").insert({ name, city, address }).select().single();
  if (error) return { success: false, error: error.message };
  return { success: true, venue: data };
}

export async function updateVenueAction(id: string, name: string, city: string, address: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("venues").update({ name, city, address }).eq("id", id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteVenueAction(id: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("venues").delete().eq("id", id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function getAdminDashboardDataAction(tenantSlug?: string | null) {
  try {
    const actor = await requireAdmin();
    const admin = createAdminClient();

    // Resolver tenant_id de forma segura:
    // - admin normal: siempre su propio tenant_id
    // - super_admin: tenant del slug de la URL o actor.tenant_id
    let resolvedTenantId: string | null = actor.tenant_id || null;
    if (actor.role === "super_admin" && tenantSlug) {
      const { data: slugTenant } = await admin
        .from("tenants")
        .select("id")
        .eq("slug", tenantSlug)
        .maybeSingle();
      if (slugTenant?.id) {
        resolvedTenantId = slugTenant.id;
      }
    }

    // 1. Órdenes pendientes manuales (excluyendo wompi y mercadopago)
    let pendingQuery = admin
      .from("orders")
      .select("id, customer_name, customer_phone, total, payment_method, receipt_url, created_at, status, tenant_id")
      .eq("status", "pending")
      .not("payment_method", "in", '("mercadopago","wompi")')
      .order("created_at", { ascending: false });
    if (resolvedTenantId) pendingQuery = pendingQuery.eq("tenant_id", resolvedTenantId);
    const { data: orders } = await pendingQuery;

    let pendingPayments: any[] = [];
    if (orders && orders.length > 0) {
      const orderIds = orders.map((o: any) => o.id);
      const { data: orderItems } = await admin
        .from("order_items")
        .select("order_id, quantity, function_id")
        .in("order_id", orderIds);

      const functionIds = Array.from(new Set((orderItems || []).map((oi: any) => oi.function_id).filter(Boolean)));
      const { data: functions } = functionIds.length
        ? await admin.from("event_functions").select("id, name, event_id").in("id", functionIds)
        : { data: [] };

      const eventIds = Array.from(new Set((functions || []).map((f: any) => f.event_id).filter(Boolean)));
      const { data: evs } = eventIds.length
        ? await admin.from("events").select("id, name").in("id", eventIds)
        : { data: [] };

      const functionMap = new Map((functions || []).map((f: any) => [f.id, f]));
      const eventMap = new Map((evs || []).map((e: any) => [e.id, e]));

      pendingPayments = orders.map((o: any) => {
        const firstItem = (orderItems || []).find((oi: any) => oi.order_id === o.id);
        const fn = firstItem ? functionMap.get(firstItem.function_id) : null;
        const ev = fn ? eventMap.get(fn.event_id) : null;
        return {
          id: o.id,
          orderCode: o.id.substring(0, 8).toUpperCase(),
          customerName: o.customer_name || "N/A",
          customerPhone: o.customer_phone || "N/A",
          event: ev?.name || fn?.name || "Varios Eventos",
          eventId: ev?.id || fn?.event_id || null,
          amount: o.total,
          paymentMethod: o.payment_method || "N/A",
          receiptUrl: o.receipt_url || "",
          createdAt: new Date(o.created_at).toLocaleString(),
        };
      });
    }

    // 2. Eventos de la empresa con categorías, recintos, funciones y zonas
    let eventsQuery = admin
      .from("events")
      .select("id, slug, name, description, image_url, sale_mode, status, created_at, category_id, venue_id, tenant_id")
      .order("created_at", { ascending: false });
    if (resolvedTenantId) eventsQuery = eventsQuery.eq("tenant_id", resolvedTenantId);
    const { data: eventsData } = await eventsQuery;

    const events = eventsData || [];
    if (events.length > 0) {
      const categoryIds = Array.from(new Set(events.map((e: any) => e.category_id).filter(Boolean)));
      const venueIds = Array.from(new Set(events.map((e: any) => e.venue_id).filter(Boolean)));
      const eventIds = events.map((e: any) => e.id);

      const [catRes, venueRes, funcRes] = await Promise.all([
        categoryIds.length ? admin.from("categories").select("id, name, slug, icon").in("id", categoryIds) : Promise.resolve({ data: [] }),
        venueIds.length ? admin.from("venues").select("id, name, city, address").in("id", venueIds) : Promise.resolve({ data: [] }),
        admin.from("event_functions").select("id, event_id, name, starts_at, doors_open_at, sales_start_at, sales_end_at, is_active").in("event_id", eventIds),
      ]);

      const catMap = new Map((catRes.data || []).map((c: any) => [c.id, c]));
      const venueMap = new Map((venueRes.data || []).map((v: any) => [v.id, v]));
      const funcByEvent = new Map<string, any[]>();
      for (const fn of funcRes.data || []) {
        const list = funcByEvent.get(fn.event_id) || [];
        list.push(fn);
        funcByEvent.set(fn.event_id, list);
      }

      const functionIdsForZones = (funcRes.data || []).map((f: any) => f.id);
      const zoneMap = new Map<string, any[]>();
      if (functionIdsForZones.length > 0) {
        const { data: zones } = await admin.from("zones").select("*").in("function_id", functionIdsForZones);
        for (const z of zones || []) {
          const list = zoneMap.get(z.function_id) || [];
          list.push(z);
          zoneMap.set(z.function_id, list);
        }
      }

      for (const ev of events) {
        (ev as any).category = catMap.get(ev.category_id) || null;
        (ev as any).venue = venueMap.get(ev.venue_id) || null;
        const fns = funcByEvent.get(ev.id) || [];
        for (const fn of fns) {
          fn.zones = (zoneMap.get(fn.id) || []).sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
        }
        (ev as any).functions = fns;
      }
    }

    // 3. Métricas y órdenes pagadas/anuladas de la empresa
    let paidOrdersQuery = admin
      .from("orders")
      .select("id, customer_name, payment_method, total, status, created_at, tenant_id")
      .in("status", ["paid", "cancelled"])
      .order("created_at", { ascending: false });
    if (resolvedTenantId) paidOrdersQuery = paidOrdersQuery.eq("tenant_id", resolvedTenantId);
    const { data: allPaidOrders } = await paidOrdersQuery;

    const paidList = (allPaidOrders || []).filter((o: any) => o.status === "paid");
    const totalSales = paidList.reduce((acc: number, o: any) => acc + Number(o.total || 0), 0);

    let enrichedOrders: any[] = [];
    let totalTickets = 0;

    if (allPaidOrders && allPaidOrders.length > 0) {
      const orderIds = allPaidOrders.map((o: any) => o.id);
      const [itemsRes, ticketsRes] = await Promise.all([
        admin.from("order_items").select("order_id, quantity, unit_price, zone_id, function_id").in("order_id", orderIds),
        admin.from("tickets").select("id, order_id, code, status").in("order_id", orderIds),
      ]);

      totalTickets = (ticketsRes.data || []).length;

      const ticketsByOrder = new Map<string, any[]>();
      for (const t of ticketsRes.data || []) {
        const list = ticketsByOrder.get(t.order_id) || [];
        list.push(t);
        ticketsByOrder.set(t.order_id, list);
      }

      const functionIds = Array.from(new Set((itemsRes.data || []).map((oi: any) => oi.function_id).filter(Boolean)));
      const zoneIds = Array.from(new Set((itemsRes.data || []).map((oi: any) => oi.zone_id).filter(Boolean)));
      const [funcRes2, zoneRes2] = await Promise.all([
        functionIds.length ? admin.from("event_functions").select("id, name, event_id").in("id", functionIds) : Promise.resolve({ data: [] }),
        zoneIds.length ? admin.from("zones").select("id, name").in("id", zoneIds) : Promise.resolve({ data: [] }),
      ]);

      const eventIds2 = Array.from(new Set((funcRes2.data || []).map((f: any) => f.event_id).filter(Boolean)));
      const { data: events2 } = eventIds2.length
        ? await admin.from("events").select("id, name").in("id", eventIds2)
        : { data: [] };

      const funcMap = new Map((funcRes2.data || []).map((f: any) => [f.id, f]));
      const zoneMap = new Map((zoneRes2.data || []).map((z: any) => [z.id, z]));
      const eventMap = new Map((events2 || []).map((e: any) => [e.id, e]));

      enrichedOrders = allPaidOrders.map((o: any) => {
        const items = (itemsRes.data || []).filter((oi: any) => oi.order_id === o.id);
        const firstFn = items.length ? funcMap.get(items[0]?.function_id) : null;
        const firstEv = firstFn ? eventMap.get(firstFn.event_id) : null;
        const enrichedItems = items.map((oi: any) => {
          const fn = funcMap.get(oi.function_id) || null;
          const ev = fn ? eventMap.get(fn.event_id) : null;
          return {
            ...oi,
            event_functions: fn ? { ...fn, event: ev } : null,
          };
        });
        const tickets = (ticketsByOrder.get(o.id) || []).map((t: any) => {
          const fn = funcMap.get(items.find((oi: any) => oi.function_id)?.function_id) || null;
          const ev = fn ? eventMap.get(fn.event_id) : null;
          return {
            ...t,
            function: fn ? { ...fn, event: ev } : null,
            zone: zoneMap.get(items.find((oi: any) => oi.zone_id)?.zone_id) || null,
          };
        });
        return {
          ...o,
          order_items: enrichedItems,
          tickets,
          event_id: firstEv?.id || firstFn?.event_id || null,
          event_name: firstEv?.name || "Sin evento",
        };
      });
    }

    return {
      success: true,
      pendingPayments,
      events,
      allOrders: enrichedOrders,
      metrics: {
        totalSales,
        totalTickets,
        totalOrders: paidList.length,
      },
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Error cargando dashboard.",
      pendingPayments: [],
      events: [],
      allOrders: [],
      metrics: { totalSales: 0, totalTickets: 0, totalOrders: 0 },
    };
  }
}

export async function createEventAction(eventPayload: {
  slug: string;
  name: string;
  category_id?: string | null;
  venue_id?: string | null;
  description?: string | null;
  image_url?: string | null;
  sale_mode?: string;
  allows_minors?: boolean;
  max_minors_per_adult?: number;
  tenant_slug?: string | null;
}) {
  try {
    const actor = await requireAdmin();
    const admin = createAdminClient();

    if (!eventPayload.name?.trim() || !eventPayload.slug?.trim()) {
      return { success: false, error: "El nombre y el slug del evento son obligatorios." };
    }

    // Resolver tenant_id de forma segura:
    // - Para admin normal: siempre su propio tenant_id
    // - Para super_admin: actor.tenant_id (desde header/cookie) o el tenant del slug enviado
    let resolvedTenantId: string | null = actor.tenant_id || null;
    if (actor.role === "super_admin" && eventPayload.tenant_slug) {
      const { data: slugTenant } = await admin
        .from("tenants")
        .select("id")
        .eq("slug", eventPayload.tenant_slug)
        .maybeSingle();
      if (slugTenant?.id) {
        resolvedTenantId = slugTenant.id;
      }
    }

    let finalSlug = eventPayload.slug.trim();
    const { data: existingEvent } = await admin
      .from("events")
      .select("id")
      .eq("slug", finalSlug)
      .maybeSingle();

    if (existingEvent) {
      const suffix = Math.random().toString(36).substring(2, 6);
      finalSlug = `${finalSlug.slice(0, 95)}-${suffix}`;
    }

    const payload: any = {
      slug: finalSlug,
      name: eventPayload.name.trim(),
      category_id: eventPayload.category_id || null,
      venue_id: eventPayload.venue_id || null,
      description: eventPayload.description || null,
      image_url: eventPayload.image_url || null,
      sale_mode: eventPayload.sale_mode || "general",
      allows_minors: eventPayload.allows_minors ?? false,
      max_minors_per_adult: eventPayload.max_minors_per_adult || 2,
      status: "published",
      ...(resolvedTenantId ? { tenant_id: resolvedTenantId } : {}),
    };

    let { data, error } = await admin.from("events").insert(payload).select("id, slug").single();
    if (error && (error.message.includes("allows_minors") || error.code === "PGRST204")) {
      delete payload.allows_minors;
      delete payload.max_minors_per_adult;
      const fallback = await admin.from("events").insert(payload).select("id, slug").single();
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, event: data };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al crear evento." };
  }
}

export async function uploadImageAction(file: File) {
  try {
    await requireAdmin();

    if (!file || !file.type?.startsWith("image/")) {
      return { success: false, error: "El archivo debe ser una imagen válida." };
    }

    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      return { success: false, error: "La imagen no puede superar 5 MB." };
    }

    const supabase = createAdminClient();
    const fileExt = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const fileName = `events/${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error } = await supabase.storage
      .from("images")
      .upload(fileName, buffer, { contentType: file.type, upsert: false });

    if (error) return { success: false, error: error.message };

    const { data } = supabase.storage.from("images").getPublicUrl(fileName);
    return { success: true, url: data.publicUrl };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al subir la imagen." };
  }
}

export async function regenerateTicketsAction(orderId: string) {
  if (!(await assertTenantAccess(await getOrderTenantId(orderId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = await createClient();
  const { count } = await supabase
    .from("tickets")
    .select("id", { count: "exact", head: true })
    .eq("order_id", orderId);

  if (count && count > 0) {
    return { success: true, message: `Ya existen ${count} boletas para este pedido` };
  }

  await generateTicketsForOrder(orderId);
  return { success: true, message: "Boletas generadas" };
}

export async function transferTicketAction(ticketId: string, newHolderEmail: string, newHolderName?: string) {
  const user = await requireAuth();
  const supabase = await createClient();
  
  if (!newHolderEmail || !newHolderEmail.includes('@')) {
    return { success: false, error: 'Ingresa un correo electrónico válido.' };
  }

  const { data: ticket, error: fetchErr } = await supabase
    .from("tickets")
    .select("id, status, order_id")
    .eq("id", ticketId)
    .single();

  if (fetchErr || !ticket) {
    return { success: false, error: 'Boleta no encontrada.' };
  }

  if (ticket.status !== 'active') {
    return { success: false, error: 'Solo se pueden transferir boletas activas.' };
  }

  // Verificar pertenencia al tenant
  if (user.role !== 'super_admin') {
    const orderTenantId = await getOrderTenantId(ticket.order_id);
    if (!orderTenantId || orderTenantId !== user.tenant_id) {
      return { success: false, error: 'No tienes permisos para transferir esta boleta.' };
    }
  }

  // Verificar pertenencia de la orden
  const { data: order } = await supabase
    .from("orders")
    .select("user_id, email")
    .eq("id", ticket.order_id)
    .single();

  const isOwner = order && (order.user_id === user.id || order.email === user.email);
  if (!isOwner && user.role !== 'admin') {
    return { success: false, error: 'No tienes permisos para transferir esta boleta.' };
  }

  const newCode = generateSecureTicketCode();
  const displayName = newHolderName?.trim() || newHolderEmail.split('@')[0];

  const { error: updateErr } = await supabase
    .from("tickets")
    .update({
      holder_name: displayName,
      code: newCode,
      qr_data: newCode,
    })
    .eq("id", ticketId);

  if (updateErr) {
    return { success: false, error: updateErr.message };
  }

  return { success: true, newCode, holderName: displayName };
}

export async function getTicketsByDocumentAction(query: string) {
  const cleanQuery = query?.trim();
  if (!cleanQuery || cleanQuery.length < 4) {
    return { success: false, error: "Ingresa un número de cédula o correo válido." };
  }

  const user = await requireAuth();
  const admin = createAdminClient();

  const isEmail = cleanQuery.includes("@");
  let orderQuery = admin
    .from("orders")
    .select("id, customer_name, customer_id_number, email, status, created_at, total, payment_method");

  if (user.role !== "super_admin") {
    if (!user.tenant_id) return { success: true, tickets: [], orders: [] };
    orderQuery = orderQuery.eq("tenant_id", user.tenant_id);
  }

  if (isEmail) {
    orderQuery = orderQuery.ilike("email", cleanQuery);
  } else {
    orderQuery = orderQuery.eq("customer_id_number", cleanQuery);
  }

  const { data: orders, error: ordersErr } = await orderQuery;

  if (ordersErr) {
    return { success: false, error: ordersErr.message, tickets: [], orders: [] };
  }

  if (!orders || orders.length === 0) {
    return { success: true, tickets: [], orders: [], message: "No se encontraron registros de compra asociados a este documento o correo." };
  }

  const orderIds = orders.map((o) => o.id);

  const { data: tickets, error: ticketsErr } = await admin
    .from("tickets")
    .select(`
      *,
      zone:zones(*),
      seat:seats(*),
      function:event_functions(
        *,
        event:events(*)
      )
    `)
    .in("order_id", orderIds)
    .order("issued_at", { ascending: false });

  if (ticketsErr) {
    return { success: false, error: ticketsErr.message, tickets: [], orders };
  }

  return { success: true, tickets: tickets || [], orders };
}

export async function resendTicketsEmailAction(orderId: string) {
  if (!(await assertTenantAccess(await getOrderTenantId(orderId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = createAdminClient();

  const { data: order, error: orderErr } = await supabase
    .from("orders")
    .select("id, email, customer_name, total, status, created_at")
    .eq("id", orderId)
    .single();

  if (orderErr || !order) {
    return { success: false, error: "Pedido no encontrado" };
  }

  if (!order.email) {
    return { success: false, error: "El pedido no tiene correo electrónico asociado" };
  }

  const { data: tickets } = await supabase
    .from("tickets")
    .select(`
      code,
      status,
      holder_name,
      zone:zones(name),
      seat:seats(row_name, number),
      function:event_functions(
        name,
        starts_at,
        event:events(name, image_url)
      )
    `)
    .eq("order_id", orderId);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "https://vsproductions.vercel.app";

  const { renderTicketCardHtml } = await import("@/lib/ticketHtml");

  let ticketsHtml = "";
  if (tickets && tickets.length > 0) {
    const cards = await Promise.all(
      tickets.map((t: any) =>
        renderTicketCardHtml(
          {
            code: t.code,
            status: t.status,
            holder_name: t.holder_name,
            eventName: t.function?.event?.name || "Evento",
            functionName: t.function?.name,
            startsAt: t.function?.starts_at,
            imageUrl: t.function?.event?.image_url,
            zoneName: t.zone?.name || "General",
            seatLabel: t.seat ? `Fila ${t.seat.row_name} · Silla ${t.seat.number}` : "Ingreso Libre",
            orderId: order.id,
            customerName: order.customer_name,
          },
          true
        )
      )
    );
    ticketsHtml = cards.join("");
  }

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #09090f; color: #ffffff; padding: 24px; border-radius: 12px;">
      <h2 style="color: #a855f7; margin-top: 0;">¡Hola ${order.customer_name || 'Comprador'}!</h2>
      <p style="color: #cccccc;">Te reenviamos la información de tus entradas para la orden <strong>${order.id.substring(0, 8).toUpperCase()}</strong>.</p>
      
      <div style="margin: 20px 0;">
        ${ticketsHtml || "<p style='color: #888;'>Boletas disponibles digitalmente.</p>"}
      </div>

      <div style="text-align: center; margin-top: 24px;">
        <a href="${appUrl}/pago/${order.id}"
           style="display: inline-block; padding: 12px 24px; background-color: #9333ea; color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">
          🎟️ Ver y descargar mis boletas
        </a>
      </div>
      <p style="margin-top: 24px; color: #666666; font-size: 12px; text-align: center;">
        Boletería Digital - Conserve este correo para la entrada al evento.
      </p>
    </div>
  `;

  const emailRes = await EmailService.sendEmail({
    to: order.email,
    subject: `🎟️ Tus boletas para ${order.id.substring(0, 8).toUpperCase()}`,
    html,
  });

  if (!emailRes.success) {
    return { success: false, error: emailRes.error || "No se pudo enviar el correo" };
  }

  return { success: true, message: `Boletas reenviadas con éxito a ${order.email}` };
}

export async function resetEventAction(eventId: string) {
  if (!(await assertTenantAccess(await getEventTenantId(eventId)))) return { success: false, error: "Acceso denegado" };
  await requireAdmin();
  const supabase = createAdminClient();

  // 1. Obtener las funciones del evento
  const { data: functions, error: fnErr } = await supabase
    .from("event_functions")
    .select("id")
    .eq("event_id", eventId);

  if (fnErr) {
    return { success: false, error: fnErr.message };
  }

  const functionIds = (functions || []).map((f) => f.id);
  if (functionIds.length === 0) {
    return { success: true, message: "El evento no tiene funciones para resetear." };
  }

  // 2. Obtener order_ids asociados a esas funciones
  const { data: orderItems } = await supabase
    .from("order_items")
    .select("order_id")
    .in("function_id", functionIds);

  const orderIds = Array.from(new Set((orderItems || []).map((i) => i.order_id).filter(Boolean)));

  // 3. Eliminar boletas de esas funciones
  const { error: ticketsErr } = await supabase
    .from("tickets")
    .delete()
    .in("function_id", functionIds);

  if (ticketsErr) {
    return { success: false, error: "Error eliminando boletas: " + ticketsErr.message };
  }

  // 4. Eliminar items de órdenes y órdenes asociadas
  if (orderIds.length > 0) {
    await supabase.from("order_items").delete().in("order_id", orderIds);
    await supabase.from("orders").delete().in("id", orderIds);
  }

  // 5. Resetear sold_count de zonas a 0
  const { error: zonesErr } = await supabase
    .from("zones")
    .update({ sold_count: 0 })
    .in("function_id", functionIds);

  if (zonesErr) {
    return { success: false, error: "Error reseteando zonas: " + zonesErr.message };
  }

  // 6. Liberar sillas asignadas
  const { error: seatsErr } = await supabase
    .from("seats")
    .update({ status: "available", hold_expires_at: null })
    .in("function_id", functionIds);

  if (seatsErr) {
    return { success: false, error: "Error liberando sillas: " + seatsErr.message };
  }

  return {
    success: true,
    message: `Evento reseteado: ${orderIds.length} órdenes eliminadas, aforos y sillas restaurados a 0.`,
  };
}

// ============================================================================
// SUPER ADMIN / SAAS ACTIONS
// ============================================================================

export async function getSuperAdminDashboardAction() {
  try {
    await requireSuperAdmin();
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Acceso denegado" };
  }

  const admin = createAdminClient();

  // Ejecutar cada consulta de forma independiente para evitar que un fallo
  // de una tabla rompa todo el dashboard (degradación elegante).
  async function safeQuery(fn: () => Promise<{ data: any; error: any }>) {
    try {
      return await fn();
    } catch (err) {
      return { data: null, error: err instanceof Error ? err.message : "Error desconocido" };
    }
  }

  const [
    { data: tenants, error: tenantsErr },
    { data: profiles },
    { data: events },
    { data: orders },
  ] = await Promise.all([
    safeQuery(async () => await admin.from("tenants").select("*").order("created_at", { ascending: false })),
    safeQuery(async () => await admin.from("profiles").select("id, tenant_id, role")),
    safeQuery(async () => await admin.from("events").select("id, tenant_id, status")),
    safeQuery(async () => await admin.from("orders").select("id, tenant_id, status, total")),
  ]);

  const tenantsList = (tenants as any[]) || [];
  const profilesList = (profiles as any[]) || [];
  const eventsList = (events as any[]) || [];
  const ordersList = (orders as any[]) || [];

  if (tenantsErr) {
    return { success: false, error: typeof tenantsErr === "string" ? tenantsErr : tenantsErr?.message || "Error al consultar empresas" };
  }

  const tenantList = tenantsList.map((t) => {
    const tUsers = profilesList.filter((p) => p.tenant_id === t.id);
    const tEvents = eventsList.filter((e) => e.tenant_id === t.id);
    const tOrders = ordersList.filter((o) => o.tenant_id === t.id);
    const paidOrders = tOrders.filter((o) => o.status === "paid");
    const revenue = paidOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
    const commissionPct = Number(t.commission_percent ?? 5);
    const platformCommission = Math.round(revenue * (commissionPct / 100));

    return {
      ...t,
      plan: t.plan || "pro",
      subscription_status: t.subscription_status || "active",
      max_events: t.max_events ?? 10,
      max_users: t.max_users ?? 10,
      commission_percent: commissionPct,
      usersCount: tUsers.length,
      eventsCount: tEvents.length,
      ordersCount: paidOrders.length,
      revenue,
      platformCommission,
    };
  });

  const totalRevenue = tenantList.reduce((sum, t) => sum + t.revenue, 0);
  const totalCommission = tenantList.reduce((sum, t) => sum + t.platformCommission, 0);

  return {
    success: true,
    tenants: tenantList,
    stats: {
      totalTenants: tenantList.length,
      activeTenants: tenantList.filter((t) => t.is_active).length,
      totalUsers: profilesList.length,
      totalEvents: eventsList.length,
      totalRevenue,
      totalCommission,
    },
  };
}

export async function createTenantAction(data: {
  name: string;
  slug: string;
  plan?: string;
  max_events?: number;
  max_users?: number;
  commission_percent?: number;
  adminEmail?: string;
  adminPassword?: string;
  adminName?: string;
}) {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const cleanSlug = (data.slug || data.name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/(^-|-$)/g, "");

  const { data: createdTenant, error } = await admin
    .from("tenants")
    .insert([
      {
        name: data.name.trim(),
        slug: cleanSlug,
        is_active: true,
        plan: data.plan || "pro",
        subscription_status: "active",
        max_events: data.max_events ?? 10,
        max_users: data.max_users ?? 10,
        commission_percent: data.commission_percent ?? 5,
      },
    ])
    .select("id")
    .single();

  if (error || !createdTenant) {
    return { success: false, error: error?.message || "No se pudo crear la empresa" };
  }

  // Onboarding: crear usuario administrador inicial si se proporcionó
  if (data.adminEmail?.trim() && data.adminPassword?.trim()) {
    const { data: authData, error: authErr } = await admin.auth.admin.createUser({
      email: data.adminEmail.trim(),
      password: data.adminPassword.trim(),
      email_confirm: true,
      user_metadata: { name: data.adminName?.trim() || data.name.trim() },
    });

    if (authErr) {
      return {
        success: true,
        warning: "Empresa creada, pero falló crear su admin: " + authErr.message,
      };
    }

    if (authData.user?.id) {
      // Upsert: el trigger de auth puede haber creado el perfil ya
      const { error: profileError } = await admin
        .from("profiles")
        .upsert(
          {
            id: authData.user.id,
            name: data.adminName?.trim() || data.name.trim(),
            role: "admin",
            tenant_id: createdTenant.id,
          },
          { onConflict: "id" }
        );

      if (profileError) {
        return {
          success: true,
          warning: "Empresa creada, pero falló crear su admin: " + profileError.message,
        };
      }
    }
  }

  return { success: true };
}

export async function updateTenantAction(
  id: string,
  data: {
    name: string;
    slug: string;
    plan?: string;
    subscription_status?: string;
    max_events?: number;
    max_users?: number;
    commission_percent?: number;
    primary_color?: string;
    custom_domain?: string;
    support_email?: string;
    support_phone?: string;
  }
) {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const cleanSlug = data.slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/(^-|-$)/g, "");

  const payload: Record<string, unknown> = {
    name: data.name.trim(),
    slug: cleanSlug,
  };
  if (data.plan !== undefined) payload.plan = data.plan;
  if (data.subscription_status !== undefined) payload.subscription_status = data.subscription_status;
  if (data.max_events !== undefined) payload.max_events = data.max_events;
  if (data.max_users !== undefined) payload.max_users = data.max_users;
  if (data.commission_percent !== undefined) payload.commission_percent = data.commission_percent;
  if (data.primary_color !== undefined) payload.primary_color = data.primary_color;
  if (data.custom_domain !== undefined) payload.custom_domain = data.custom_domain || null;
  if (data.support_email !== undefined) payload.support_email = data.support_email || null;
  if (data.support_phone !== undefined) payload.support_phone = data.support_phone || null;

  const { error } = await admin.from("tenants").update(payload).eq("id", id);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function toggleTenantStatusAction(id: string, isActive: boolean) {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const { error } = await admin
    .from("tenants")
    .update({ is_active: !isActive })
    .eq("id", id);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteTenantAction(id: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const { error } = await admin.from("tenants").delete().eq("id", id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function getTenantDetailsAction(tenantId: string) {
  try {
    await requireSuperAdmin();
    const admin = createAdminClient();

    const [
      { data: events, error: eventsErr },
      { data: users, error: usersErr },
      { data: paymentMethods, error: pmErr },
      { data: invoices, error: invErr },
      { data: featureFlags, error: ffErr },
    ] = await Promise.all([
      admin
        .from("events")
        .select("id, name, slug, status, created_at, category_id")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false }),
      admin
        .from("profiles")
        .select("id, name, role, created_at")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false }),
      admin
        .from("payment_methods")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false }),
      admin
        .from("invoices")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false }),
      admin
        .from("feature_flags")
        .select("*")
        .eq("tenant_id", tenantId),
    ]);

    if (eventsErr) return { success: false, error: eventsErr.message };
    if (usersErr) return { success: false, error: usersErr.message };

    return {
      success: true,
      events: (events || []).map((ev: any) => ({ ...ev, is_active: ev.status === "published" })),
      users: users || [],
      paymentMethods: pmErr ? [] : paymentMethods || [],
      invoices: invErr ? [] : invoices || [],
      featureFlags: ffErr ? [] : featureFlags || [],
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando detalles de la empresa" };
  }
}

export async function toggleEventStatusFromSuperAdminAction(eventId: string, isActive: boolean) {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const { error } = await admin
    .from("events")
    .update({ status: !isActive ? "published" : "draft" })
    .eq("id", eventId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteEventFromSuperAdminAction(eventId: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const { error } = await admin.from("events").delete().eq("id", eventId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function saveTenantPaymentMethodAction(
  tenantId: string,
  data: {
    id?: string;
    name: string;
    type: string;
    account_number?: string;
    account_holder?: string;
    instructions?: string;
    is_active?: boolean;
    verification_config?: Record<string, any>;
  }
) {
  try {
    await requireSuperAdmin();
    const admin = createAdminClient();

    const isGateway = data.type === "wompi" || data.type === "mercadopago";
    const iconMap: Record<string, string> = {
      nequi: "💜",
      daviplata: "🔴",
      bancolombia: "🟡",
      wompi: "💳",
      mercadopago: "💚",
      other: "🏦",
    };

    const verificationConfig: Record<string, any> = {
      type: data.type,
      ...(data.verification_config || {}),
    };
    if (!isGateway) {
      if (data.account_number !== undefined) verificationConfig.account_number = data.account_number.trim();
      if (data.account_holder !== undefined) verificationConfig.account_owner = data.account_holder.trim();
      if (data.instructions !== undefined) verificationConfig.instructions = data.instructions.trim();
    }

    const enabled = data.is_active ?? true;

    if (data.id) {
      const { error } = await admin
        .from("payment_methods")
        .update({
          name: data.name.trim(),
          icon: iconMap[data.type] || "🏦",
          enabled,
          requires_verification: !isGateway,
          verification_config: verificationConfig,
        })
        .eq("id", data.id);
      if (error) return { success: false, error: error.message };
    } else {
      const shortTenant = tenantId.split("-")[0];
      const newId = `${shortTenant}_${data.type}_${Date.now().toString(36)}`;
      const { error } = await admin.from("payment_methods").insert([
        {
          id: newId,
          tenant_id: tenantId,
          name: data.name.trim(),
          icon: iconMap[data.type] || "🏦",
          enabled,
          requires_verification: !isGateway,
          verification_config: verificationConfig,
          display_order: 0,
        },
      ]);
      if (error) return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error guardando medio de pago" };
  }
}

export async function deleteTenantPaymentMethodAction(methodId: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const { error } = await admin.from("payment_methods").delete().eq("id", methodId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function createTenantInvoiceAction(data: {
  tenantId: string;
  amount: number;
  description: string;
  dueDate?: string;
}) {
  if (!(await assertTenantAccess(data.tenantId))) return { success: false, error: "Acceso denegado" };
  const admin = createAdminClient();

  const { error } = await admin.from("invoices").insert([
    {
      tenant_id: data.tenantId,
      amount: data.amount,
      description: data.description.trim(),
      due_date: data.dueDate || null,
      status: "pending",
    },
  ]);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function markInvoicePaidAction(invoiceId: string) {
  if (!(await assertTenantAccess(await getInvoiceTenantId(invoiceId)))) return { success: false, error: "Acceso denegado" };
  const admin = createAdminClient();

  const { error } = await admin
    .from("invoices")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", invoiceId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteInvoiceAction(invoiceId: string) {
  if (!(await assertTenantAccess(await getInvoiceTenantId(invoiceId)))) return { success: false, error: "Acceso denegado" };
  const admin = createAdminClient();

  const { error } = await admin.from("invoices").delete().eq("id", invoiceId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function trackUsageAction(tenantId: string, featureName: string, count: number = 1) {
  const admin = createAdminClient();
  await admin
    .from("usage_logs")
    .insert([{ tenant_id: tenantId, feature_name: featureName, usage_count: count }]);
  return { success: true };
}

export async function checkFeatureAction(tenantId: string, featureName: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("feature_flags")
    .select("is_enabled")
    .eq("tenant_id", tenantId)
    .eq("feature_name", featureName)
    .maybeSingle();
  return data?.is_enabled ?? false;
}

export async function setFeatureFlagAction(tenantId: string, featureName: string, isEnabled: boolean) {
  if (!(await assertTenantAccess(tenantId))) return { success: false, error: "Acceso denegado" };
  const admin = createAdminClient();
  const { error } = await admin.from("feature_flags").upsert(
    { tenant_id: tenantId, feature_name: featureName, is_enabled: isEnabled },
    { onConflict: "tenant_id, feature_name" }
  );
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function getAuditLogsAction(filters?: {
  tenant_id?: string;
  action?: string;
  user_id?: string;
  limit?: number;
  offset?: number;
}) {
  try {
    await requireSuperAdmin();
    const admin = createAdminClient();

    let query = admin
      .from("audit_logs")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false });

    if (filters?.tenant_id) {
      query = query.eq("tenant_id", filters.tenant_id);
    }
    if (filters?.action) {
      query = query.ilike("action", `%${filters.action}%`);
    }
    if (filters?.user_id) {
      query = query.eq("user_id", filters.user_id);
    }
    if (filters?.limit) {
      query = query.limit(filters.limit);
    }
    if (filters?.offset) {
      query = query.range(filters.offset, filters.offset + (filters.limit || 50) - 1);
    }

    const { data, error, count } = await query;

    if (error) return { success: false, error: error.message };
    return { success: true, data: data || [], count: count || 0 };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando auditoría" };
  }
}

export async function getUsageStatsAction(tenantId?: string) {
  try {
    await requireSuperAdmin();
    const admin = createAdminClient();

    let query = admin
      .from("usage_logs")
      .select("tenant_id, feature_name, usage_count")
      .order("tenant_id, feature_name");

    if (tenantId) {
      query = query.eq("tenant_id", tenantId);
    }

    const { data, error } = await query;

    if (error) return { success: false, error: error.message };

    // Agrupar por tenant_id y feature_name, sumando usage_count
    const stats: Record<string, Record<string, number>> = {};
    (data || []).forEach((row: any) => {
      const tid = row.tenant_id;
      const fname = row.feature_name;
      const count = row.usage_count || 0;
      if (!stats[tid]) stats[tid] = {};
      stats[tid][fname] = (stats[tid][fname] || 0) + count;
    });

    return { success: true, stats };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando estadísticas de uso" };
  }
}

export async function createAnnouncementAction(data: {
  title: string;
  message: string;
  type?: 'info' | 'warning' | 'success' | 'error';
  targetTenantId?: string | null;
  startsAt?: string;
  endsAt?: string | null;
  isActive?: boolean;
}) {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const { error } = await admin.from("global_announcements").insert([
    {
      title: data.title.trim(),
      message: data.message.trim(),
      type: data.type || 'info',
      target_tenant_id: data.targetTenantId || null,
      starts_at: data.startsAt || new Date().toISOString(),
      ends_at: data.endsAt || null,
      is_active: data.isActive ?? true,
    },
  ]);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function updateAnnouncementAction(id: string, data: {
  title?: string;
  message?: string;
  type?: 'info' | 'warning' | 'success' | 'error';
  targetTenantId?: string | null;
  startsAt?: string;
  endsAt?: string | null;
  isActive?: boolean;
}) {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const payload: any = {};
  if (data.title !== undefined) payload.title = data.title.trim();
  if (data.message !== undefined) payload.message = data.message.trim();
  if (data.type !== undefined) payload.type = data.type;
  if (data.targetTenantId !== undefined) payload.target_tenant_id = data.targetTenantId || null;
  if (data.startsAt !== undefined) payload.starts_at = data.startsAt;
  if (data.endsAt !== undefined) payload.ends_at = data.endsAt || null;
  if (data.isActive !== undefined) payload.is_active = data.isActive;

  const { error } = await admin.from("global_announcements").update(payload).eq("id", id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteAnnouncementAction(id: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();
  const { error } = await admin.from("global_announcements").delete().eq("id", id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function getAnnouncementsAction(activeOnly = false) {
  try {
    const actor = await requireAdmin();
    const admin = createAdminClient();

    let query = admin.from("global_announcements").select("*").order("created_at", { ascending: false });

    if (actor.role !== "super_admin" && actor.tenant_id) {
      query = query.or(`target_tenant_id.is.null,target_tenant_id.eq.${actor.tenant_id}`);
    }

    if (activeOnly) {
      const now = new Date().toISOString();
      query = query.eq("is_active", true).lte("starts_at", now).or("ends_at.is.null,ends_at.gt." + now);
    }

    const { data, error } = await query;
    if (error) return { success: false, error: error.message };
    return { success: true, data: data || [] };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando anuncios" };
  }
}

export async function createTicketAction(data: {
  tenantId: string;
  userId?: string | null;
  subject: string;
  message: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  category?: 'bug' | 'feature' | 'billing' | 'general' | 'technical';
}) {
  if (!(await assertTenantAccess(data.tenantId))) return { success: false, error: "Acceso denegado" };
  const admin = createAdminClient();

  const { error } = await admin.from("support_tickets").insert([
    {
      tenant_id: data.tenantId,
      user_id: data.userId || null,
      subject: data.subject.trim(),
      message: data.message.trim(),
      status: 'open',
      priority: data.priority || 'medium',
      category: data.category || 'general',
    },
  ]);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function updateTicketAction(id: string, data: {
  status?: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  category?: 'bug' | 'feature' | 'billing' | 'general' | 'technical';
}) {
  if (!(await assertTenantAccess(await getTicketTenantId(id)))) return { success: false, error: "Acceso denegado" };
  const admin = createAdminClient();

  const payload: any = {};
  if (data.status !== undefined) payload.status = data.status;
  if (data.status === 'resolved' || data.status === 'closed') payload.resolved_at = new Date().toISOString();
  if (data.priority !== undefined) payload.priority = data.priority;
  if (data.category !== undefined) payload.category = data.category;
  payload.updated_at = new Date().toISOString();

  const { error } = await admin.from("support_tickets").update(payload).eq("id", id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteTicketAction(id: string) {
  if (!(await assertTenantAccess(await getTicketTenantId(id)))) return { success: false, error: "Acceso denegado" };
  const admin = createAdminClient();

  const { error } = await admin.from("support_tickets").delete().eq("id", id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function getTicketsAction(filters?: {
  tenant_id?: string;
  status?: string;
  category?: string;
  limit?: number;
  offset?: number;
}) {
  try {
    const actor = await requireAdmin();
    const admin = createAdminClient();

    let query = admin
      .from("support_tickets")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false });

    if (actor.role !== "super_admin" && actor.tenant_id) {
      query = query.eq("tenant_id", actor.tenant_id);
    }

    if (filters?.tenant_id) query = query.eq("tenant_id", filters.tenant_id);
    if (filters?.status) query = query.eq("status", filters.status);
    if (filters?.category) query = query.eq("category", filters.category);
    if (filters?.limit) query = query.limit(filters.limit);
    if (filters?.offset) {
      query = query.range(filters.offset, filters.offset + (filters.limit || 50) - 1);
    }

    const { data, error, count } = await query;
    if (error) return { success: false, error: error.message };
    return { success: true, data: data || [], count: count || 0 };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando tickets" };
  }
}

// ============================================================================
// FASE 6: DUNNING (COBROS VENCIDOS Y SUSPENSIÓN AUTOMÁTICA)
// ============================================================================

export async function runDunningCheckCore(graceDays = 7) {
  const admin = createAdminClient();
  const now = new Date();
  const nowIso = now.toISOString();

  // 1. Buscar facturas pendientes cuya fecha de vencimiento ya pasó
  const { data: overdueInvoices, error: invErr } = await admin
    .from("tenant_invoices")
    .select("id, tenant_id, amount, description, due_date, status")
    .eq("status", "pending")
    .lt("due_date", nowIso);

  if (invErr) {
    return { success: false, error: invErr.message };
  }

  let markedOverdue = 0;
  let graceStarted = 0;
  let suspendedCount = 0;

  for (const inv of overdueInvoices || []) {
    await admin
      .from("tenant_invoices")
      .update({ status: "overdue" })
      .eq("id", inv.id);
    markedOverdue++;

    await admin.from("dunning_logs").insert({
      tenant_id: inv.tenant_id,
      invoice_id: inv.id,
      action: "invoice_overdue",
      details: `Factura vencida por $${inv.amount}: ${inv.description}`,
    });

    const { data: tenant } = await admin
      .from("tenants")
      .select("id, name, dunning_status, grace_period_until, subscription_status, is_active")
      .eq("id", inv.tenant_id)
      .single();

    if (tenant && tenant.dunning_status === "none") {
      const graceEnd = new Date(now.getTime() + graceDays * 24 * 60 * 60 * 1000).toISOString();
      await admin
        .from("tenants")
        .update({
          dunning_status: "grace_period",
          grace_period_until: graceEnd,
          subscription_status: "past_due",
        })
        .eq("id", tenant.id);

      await admin.from("dunning_logs").insert({
        tenant_id: tenant.id,
        invoice_id: inv.id,
        action: "grace_period_started",
        details: `Período de gracia de ${graceDays} días iniciado hasta ${graceEnd}`,
      });
      graceStarted++;
    }
  }

  // 2. Suspender tenants cuyo período de gracia expiró
  const { data: expiredTenants } = await admin
    .from("tenants")
    .select("id, name")
    .eq("dunning_status", "grace_period")
    .lt("grace_period_until", nowIso);

  for (const t of expiredTenants || []) {
    await admin
      .from("tenants")
      .update({
        dunning_status: "suspended",
        subscription_status: "suspended",
        is_active: false,
        suspended_reason: "Suspensión automática por factura vencida",
      })
      .eq("id", t.id);

    await admin.from("dunning_logs").insert({
      tenant_id: t.id,
      action: "tenant_suspended",
      details: `Empresa ${t.name} suspendida automáticamente tras vencer período de gracia.`,
    });
    suspendedCount++;
  }

  return {
    success: true,
    markedOverdue,
    graceStarted,
    suspendedCount,
  };
}

export async function runDunningCheckAction(graceDays = 7) {
  await requireSuperAdmin();
  return runDunningCheckCore(graceDays);
}

export async function getDunningOverviewAction() {
  try {
    await requireSuperAdmin();
    const admin = createAdminClient();

    const [
      { data: overdueInvoices, error: invErr },
      { data: atRiskTenants, error: tenErr },
      { data: logs, error: logErr },
    ] = await Promise.all([
      admin
        .from("tenant_invoices")
        .select("*, tenant:tenants(name, slug)")
        .in("status", ["pending", "overdue"])
        .order("due_date", { ascending: true }),
      admin
        .from("tenants")
        .select("id, name, slug, plan, subscription_status, dunning_status, grace_period_until, suspended_reason, is_active")
        .neq("dunning_status", "none"),
      admin
        .from("dunning_logs")
        .select("*, tenant:tenants(name)")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (invErr || tenErr || logErr) {
      return {
        success: false,
        error: invErr?.message || tenErr?.message || logErr?.message,
      };
    }

    return {
      success: true,
      overdueInvoices: overdueInvoices || [],
      atRiskTenants: atRiskTenants || [],
      logs: logs || [],
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando cobros" };
  }
}

export async function reactivateTenantAction(tenantId: string) {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const { error } = await admin
    .from("tenants")
    .update({
      dunning_status: "none",
      grace_period_until: null,
      suspended_reason: null,
      subscription_status: "active",
      is_active: true,
    })
    .eq("id", tenantId);

  if (error) return { success: false, error: error.message };

  await admin.from("dunning_logs").insert({
    tenant_id: tenantId,
    action: "tenant_reactivated",
    details: "Empresa reactivada manualmente por Super Admin.",
  });

  return { success: true };
}