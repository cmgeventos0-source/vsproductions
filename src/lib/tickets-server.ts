import { createAdminClient } from "@/lib/supabase/admin";
import { generateSecureTicketCode } from "@/lib/ticket-utils";

/**
 * Emite las boletas para una orden pagada.
 * Uso EXCLUSIVO en servidor (webhooks verificados, Server Actions ya autorizadas
 * y retorno de pasarela confirmado). Es idempotente: no duplica boletas si ya existen.
 */
export async function generateTicketsForOrderInternal(orderId: string) {
  const supabase = createAdminClient();

  const { count: existingCount } = await supabase
    .from("tickets")
    .select("id", { count: "exact", head: true })
    .eq("order_id", orderId);

  if (existingCount && existingCount > 0) {
    return { created: 0, skipped: true };
  }

  const { data: items } = await supabase
    .from("order_items")
    .select("*")
    .eq("order_id", orderId);

  if (!items || items.length === 0) {
    return { created: 0, skipped: false };
  }

  const { data: order } = await supabase
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .single();

  let created = 0;

  for (const item of items) {
    let countToCreate = item.quantity || 1;
    if (item.zone_id) {
      const { data: z } = await supabase
        .from("zones")
        .select("sale_type, capacity")
        .eq("id", item.zone_id)
        .maybeSingle();
      if (z && z.sale_type === "full_zone" && z.capacity && z.capacity > 0) {
        countToCreate = (item.quantity || 1) * z.capacity;
      }
    }

    const isMinor = (item as any).item_type === "minor";
    const holderName = isMinor
      ? order?.customer_name
        ? `${order.customer_name} (Menor a cargo)`
        : "Menor de Edad"
      : order?.customer_name || "Asistente";

    for (let i = 0; i < countToCreate; i++) {
      const code = generateSecureTicketCode();
      const ticketPayload: any = {
        order_id: orderId,
        ...(order?.tenant_id ? { tenant_id: order.tenant_id } : {}),
        function_id: item.function_id,
        zone_id: item.zone_id,
        seat_id: item.seat_id,
        holder_name: holderName,
        ticket_type: isMinor ? "minor" : "adult",
        code,
        qr_data: code,
        status: "active",
      };

      let { error: ticketError } = await supabase
        .from("tickets")
        .insert(ticketPayload);

      if (
        ticketError &&
        (ticketError.message?.includes("ticket_type") ||
          ticketError.message?.includes("tenant_id") ||
          ticketError.code === "PGRST204")
      ) {
        if (ticketError.message?.includes("ticket_type")) {
          delete ticketPayload.ticket_type;
        }
        if (ticketError.message?.includes("tenant_id")) {
          delete ticketPayload.tenant_id;
        }
        const retry = await supabase.from("tickets").insert(ticketPayload);
        ticketError = retry.error;
      }

      if (ticketError) {
        console.error(
          "[generateTicketsForOrderInternal] Error creating ticket:",
          ticketError
        );
      } else {
        created++;
      }
    }
  }

  return { created, skipped: false };
}
