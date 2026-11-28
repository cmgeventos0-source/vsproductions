"use server";

import { createAdminClient } from "@/lib/supabase/admin";

export type AdmissionScanResult = {
  status: "valid" | "already_redeemed" | "invalid";
  message: string;
  ticketDetails?: {
    code: string;
    holder: string;
    buyerDocument?: string;
    zone: string;
    zoneColor?: string;
    seat: string;
    event: string;
    functionName?: string;
    ticketType?: string;
    redeemedAt?: string | null;
  };
};

export type AdmissionFunction = {
  id: string;
  name: string;
  starts_at: string;
  event_id: string;
  events: {
    id: string;
    name: string;
    image_url?: string;
  }[];
};

export async function redeemTicketPublicAction(
  rawTicketCode: string,
  expectedFunctionId?: string
): Promise<AdmissionScanResult> {
  const supabase = createAdminClient();

  if (!rawTicketCode) {
    return { status: "invalid", message: "❌ Código vacío o ilegible" };
  }

  let ticketCode = rawTicketCode.trim();
  const tbMatch = ticketCode.match(/TB-[A-Z0-9]+(-[A-Z0-9]+)?/i);
  if (tbMatch) {
    ticketCode = tbMatch[0].toUpperCase();
  } else {
    ticketCode = ticketCode.toUpperCase();
  }

  const { data: ticket, error: fetchError } = await supabase
    .from("tickets")
    .select(
      "id, order_id, function_id, zone_id, seat_id, holder_name, code, qr_data, status, issued_at, redeemed_at, ticket_type"
    )
    .or(`code.eq.${ticketCode},qr_data.eq.${ticketCode}`)
    .maybeSingle();

  if (fetchError || !ticket) {
    return {
      status: "invalid",
      message: `❌ Código no encontrado (${ticketCode})`,
    };
  }

  let zone: { id: string; name: string; color: string } | null = null;
  let seat: { id: string; row_name: string; number: string } | null = null;
  let eventFunction: {
    id: string;
    name: string;
    starts_at: string;
    event_id: string;
  } | null = null;
  let event: { id: string; name: string; image_url?: string } | null = null;
  let order: {
    id: string;
    customer_name?: string | null;
    customer_id_number?: string | null;
    email?: string | null;
  } | null = null;

  if (ticket.zone_id) {
    const { data: zoneData } = await supabase
      .from("zones")
      .select("id, name, color")
      .eq("id", ticket.zone_id)
      .maybeSingle();
    zone = zoneData;
  }

  if (ticket.seat_id) {
    const { data: seatData } = await supabase
      .from("seats")
      .select("id, row_name, number")
      .eq("id", ticket.seat_id)
      .maybeSingle();
    seat = seatData;
  }

  if (ticket.function_id) {
    const { data: fnData } = await supabase
      .from("event_functions")
      .select("id, name, starts_at, event_id")
      .eq("id", ticket.function_id)
      .maybeSingle();
    eventFunction = fnData;
    if (eventFunction?.event_id) {
      const { data: evData } = await supabase
        .from("events")
        .select("id, name, image_url")
        .eq("id", eventFunction.event_id)
        .maybeSingle();
      event = evData;
    }
  }

  if (ticket.order_id) {
    const { data: orderData } = await supabase
      .from("orders")
      .select("id, customer_name, customer_id_number, email")
      .eq("id", ticket.order_id)
      .maybeSingle();
    order = orderData;
  }

  const baseDetails = {
    code: ticket.code,
    holder: ticket.holder_name || order?.customer_name || "Asistente",
    buyerDocument: order?.customer_id_number || "No registrado",
    zone: zone?.name || "General",
    zoneColor: zone?.color || "#7c3aed",
    seat: seat
      ? `Fila ${seat.row_name} - Silla ${seat.number}`
      : "General / Sin Silla",
    event: event?.name || "Evento",
    functionName: eventFunction?.name || "",
    ticketType:
      (ticket as any)?.ticket_type || "adult",
    redeemedAt: ticket.redeemed_at,
  };

  if (ticket.status === "redeemed") {
    const redeemedTime = ticket.redeemed_at
      ? new Date(ticket.redeemed_at).toLocaleTimeString("es-CO", {
          timeZone: "America/Bogota",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        })
      : "previamente";
    const redeemedDate = ticket.redeemed_at
      ? new Date(ticket.redeemed_at).toLocaleDateString("es-CO", {
          timeZone: "America/Bogota",
        })
      : "";
    return {
      status: "already_redeemed",
      message: `⚠️ BOLETA YA INGRESADA (Canjeada a las ${redeemedTime} del ${redeemedDate})`,
      ticketDetails: baseDetails,
    };
  }

  if (ticket.status !== "active") {
    return {
      status: "invalid",
      message: `❌ Boleta NO está activa (Estado actual: ${ticket.status.toUpperCase()})`,
      ticketDetails: baseDetails,
    };
  }

  if (expectedFunctionId && ticket.function_id && ticket.function_id !== expectedFunctionId) {
    return {
      status: "invalid",
      message: `🚫 BOLETA DE OTRO EVENTO O FECHA: Pertenece a "${event?.name || "Evento"}" (${eventFunction?.name || "Otra función"}), no al evento actual en puerta`,
      ticketDetails: baseDetails,
    };
  }

  const nowIso = new Date().toISOString();
  const { data: updatedTicket, error: updateError } = await supabase
    .from("tickets")
    .update({ status: "redeemed", redeemed_at: nowIso })
    .eq("id", ticket.id)
    .eq("status", "active")
    .select("id, redeemed_at")
    .maybeSingle();

  if (!updatedTicket || updateError) {
    return {
      status: "already_redeemed",
      message: "⚠️ DUPLICADO DETECTADO: Esta boleta acaba de ingresar en otro punto de control.",
      ticketDetails: baseDetails,
    };
  }

  return {
    status: "valid",
    message:
      (ticket as any)?.ticket_type === "minor"
        ? "✅ ¡ENTRADA MENOR VÁLIDA (VERIFICAR ACOMPAÑANTE ADULTO)!"
        : "✅ ¡ENTRADA VÁLIDA - INGRESO AUTORIZADO!",
    ticketDetails: {
      ...baseDetails,
      redeemedAt: nowIso,
    },
  };
}

export async function getAdmissionEventsPublicAction(): Promise<{
  success: boolean;
  functions: AdmissionFunction[];
  error?: string;
}> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("event_functions")
    .select(
      "id, name, starts_at, event_id, events(id, name, image_url)"
    )
    .order("starts_at", { ascending: false });

  if (error) {
    return { success: false, error: error.message, functions: [] };
  }

  return { success: true, functions: (data || []) as AdmissionFunction[] };
}

export async function getAdmissionStatsPublicAction(functionId?: string): Promise<{
  success: boolean;
  stats?: {
    total: number;
    redeemed: number;
    active: number;
    other: number;
    percentage: number;
  };
  zonesStats?: Array<{
    id: string;
    name: string;
    color: string;
    total: number;
    redeemed: number;
    pending: number;
  }>;
  recentAdmissions?: any[];
  error?: string;
}> {
  const supabase = createAdminClient();

  let query = supabase
    .from("tickets")
    .select("id, function_id, zone_id, status, holder_name, code, redeemed_at, ticket_type");

  if (functionId) {
    query = query.eq("function_id", functionId);
  }

  const { data: tickets, error } = await query;
  if (error) {
    return { success: false, error: error.message };
  }

  const list = tickets || [];
  const total = list.length;
  const redeemed = list.filter((t) => t.status === "redeemed").length;
  const active = list.filter((t) => t.status === "active").length;
  const other = total - redeemed - active;

  let zonesStats: Array<{
    id: string;
    name: string;
    color: string;
    total: number;
    redeemed: number;
    pending: number;
  }> = [];

  if (functionId) {
    const { data: zones } = await supabase
      .from("zones")
      .select("id, name, color")
      .eq("function_id", functionId);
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

  const recentAdmissions = list
    .filter((t) => t.status === "redeemed" && t.redeemed_at)
    .sort(
      (a, b) =>
        new Date(b.redeemed_at!).getTime() - new Date(a.redeemed_at!).getTime()
    )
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

export async function searchTicketsForAdmissionPublicAction(
  queryStr: string,
  functionId?: string
): Promise<{ success: boolean; tickets: any[]; error?: string }> {
  const supabase = createAdminClient();
  const cleanQuery = queryStr.trim();
  if (!cleanQuery) return { success: true, tickets: [] };

  let ticketQuery = supabase
    .from("tickets")
    .select(
      "id, order_id, function_id, zone_id, seat_id, holder_name, code, status, redeemed_at, ticket_type, zones(name, color), seats(row_name, number)"
    )
    .or(`code.ilike.%${cleanQuery}%,holder_name.ilike.%${cleanQuery}%`);

  if (functionId) {
    ticketQuery = ticketQuery.eq("function_id", functionId);
  }
  const { data: ticketsByCodeOrHolder } = await ticketQuery.limit(25);

  let ordersQuery = supabase
    .from("orders")
    .select("id, customer_name, customer_id_number, email")
    .or(`customer_id_number.ilike.%${cleanQuery}%,customer_name.ilike.%${cleanQuery}%`)
    .limit(10);

  const { data: matchingOrders } = await ordersQuery;
  let ticketsFromOrders: any[] = [];

  if (matchingOrders && matchingOrders.length > 0) {
    const orderIds = matchingOrders.map((o) => o.id);
    let orderTicketsQuery = supabase
      .from("tickets")
      .select(
        "id, order_id, function_id, zone_id, seat_id, holder_name, code, status, redeemed_at, ticket_type, zones(name, color), seats(row_name, number)"
      )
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