"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guards";

const RESERVED_SLUGS = new Set([
  "boletas",
  "categorias",
  "eventos",
  "funciones",
  "payment-methods",
  "recintos",
  "usuarios",
]);

async function resolveTenantId(
  actor: { role?: string; tenant_id?: string | null },
  tenantSlug?: string | null
): Promise<string | null> {
  const admin = createAdminClient();
  if (actor.role === "super_admin" && tenantSlug && !RESERVED_SLUGS.has(tenantSlug)) {
    const { data } = await admin
      .from("tenants")
      .select("id")
      .eq("slug", tenantSlug)
      .maybeSingle();
    if (data?.id) return data.id;
  }
  return actor.tenant_id || null;
}

async function assertEventOwner(
  actor: { role?: string; tenant_id?: string | null },
  eventId: string
): Promise<{ ok: boolean; event?: any; error?: string }> {
  const admin = createAdminClient();
  const { data: ev, error } = await admin
    .from("events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle();

  if (error || !ev) {
    return { ok: false, error: error?.message || "Evento no encontrado" };
  }
  if (actor.role !== "super_admin" && ev.tenant_id !== actor.tenant_id) {
    return { ok: false, error: "Acceso denegado: este evento pertenece a otra empresa" };
  }
  return { ok: true, event: ev };
}

export async function getAdminCatalogsAction() {
  try {
    await requireAdmin();
    const admin = createAdminClient();
    const [catRes, venRes] = await Promise.all([
      admin.from("categories").select("*").order("sort_order"),
      admin.from("venues").select("*").order("name"),
    ]);
    return {
      success: true,
      categories: catRes.data || [],
      venues: venRes.data || [],
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Error cargando catálogos",
      categories: [],
      venues: [],
    };
  }
}

export async function getCurrentAdminProfileAction() {
  try {
    const actor = await requireAdmin();
    return {
      success: true,
      profile: {
        id: actor.id,
        email: actor.email || "",
        role: actor.role || "admin",
        tenant_id: actor.tenant_id || null,
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "No autorizado", profile: null };
  }
}

export async function getAdminTenantsListAction() {
  try {
    const actor = await requireAdmin();
    if (actor.role !== "super_admin") {
      return { success: true, tenants: [] };
    }
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("tenants")
      .select("id, name, slug")
      .order("name");
    if (error) return { success: false, error: error.message, tenants: [] };
    return { success: true, tenants: data || [] };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando empresas", tenants: [] };
  }
}

export async function getEventEditorDataAction(eventId: string) {
  try {
    const actor = await requireAdmin();
    const check = await assertEventOwner(actor, eventId);
    if (!check.ok || !check.event) {
      return { success: false, error: check.error || "Evento no encontrado" };
    }

    const admin = createAdminClient();
    const [catRes, venRes, fnRes] = await Promise.all([
      admin.from("categories").select("*").order("sort_order"),
      admin.from("venues").select("*").order("name"),
      admin
        .from("event_functions")
        .select("*, zones(*)")
        .eq("event_id", eventId)
        .order("starts_at", { ascending: true }),
    ]);

    return {
      success: true,
      event: check.event,
      categories: catRes.data || [],
      venues: venRes.data || [],
      functions: fnRes.data || [],
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando evento" };
  }
}

export async function updateEventAction(
  eventId: string,
  payload: {
    name: string;
    slug: string;
    category_id?: string | null;
    venue_id?: string | null;
    description?: string | null;
    image_url?: string | null;
    sale_mode?: string;
    allows_minors?: boolean;
    max_minors_per_adult?: number;
  }
) {
  try {
    const actor = await requireAdmin();
    const check = await assertEventOwner(actor, eventId);
    if (!check.ok) return { success: false, error: check.error };

    const admin = createAdminClient();
    const updatePayload: any = {
      name: payload.name,
      slug: payload.slug,
      category_id: payload.category_id || null,
      venue_id: payload.venue_id || null,
      description: payload.description || null,
      image_url: payload.image_url || null,
      sale_mode: payload.sale_mode || "general",
      allows_minors: payload.allows_minors ?? false,
      max_minors_per_adult: payload.max_minors_per_adult || 2,
    };

    let { error } = await admin.from("events").update(updatePayload).eq("id", eventId);
    if (error && (error.message.includes("allows_minors") || error.code === "PGRST204")) {
      delete updatePayload.allows_minors;
      delete updatePayload.max_minors_per_adult;
      const fallback = await admin.from("events").update(updatePayload).eq("id", eventId);
      error = fallback.error;
    }

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error guardando evento" };
  }
}

export async function createFunctionAction(
  eventId: string,
  payload: {
    name?: string | null;
    starts_at: string | null;
    doors_open_at?: string | null;
    sales_start_at?: string | null;
    sales_end_at?: string | null;
  }
) {
  try {
    const actor = await requireAdmin();
    const check = await assertEventOwner(actor, eventId);
    if (!check.ok) return { success: false, error: check.error };

    const admin = createAdminClient();
    const { error } = await admin.from("event_functions").insert({
      event_id: eventId,
      name: payload.name || null,
      starts_at: payload.starts_at,
      doors_open_at: payload.doors_open_at || null,
      sales_start_at: payload.sales_start_at || null,
      sales_end_at: payload.sales_end_at || null,
      is_active: true,
    });

    if (error) return { success: false, error: error.message };

    const { data: refreshed } = await admin
      .from("event_functions")
      .select("*, zones(*)")
      .eq("event_id", eventId)
      .order("starts_at", { ascending: true });

    return { success: true, functions: refreshed || [] };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error creando función" };
  }
}

export async function updateFunctionAction(
  functionId: string,
  payload: {
    name?: string | null;
    starts_at: string | null;
    doors_open_at?: string | null;
    sales_start_at?: string | null;
    sales_end_at?: string | null;
  }
) {
  try {
    const actor = await requireAdmin();
    const admin = createAdminClient();
    const { data: fn } = await admin
      .from("event_functions")
      .select("id, event_id")
      .eq("id", functionId)
      .maybeSingle();

    if (!fn) return { success: false, error: "Función no encontrada" };
    const check = await assertEventOwner(actor, fn.event_id);
    if (!check.ok) return { success: false, error: check.error };

    const { error } = await admin
      .from("event_functions")
      .update({
        name: payload.name || null,
        starts_at: payload.starts_at,
        doors_open_at: payload.doors_open_at || null,
        sales_start_at: payload.sales_start_at || null,
        sales_end_at: payload.sales_end_at || null,
      })
      .eq("id", functionId);

    if (error) return { success: false, error: error.message };

    const { data: refreshed } = await admin
      .from("event_functions")
      .select("*, zones(*)")
      .eq("event_id", fn.event_id)
      .order("starts_at", { ascending: true });

    return { success: true, functions: refreshed || [] };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error actualizando función" };
  }
}

export async function deleteFunctionAction(functionId: string) {
  try {
    const actor = await requireAdmin();
    const admin = createAdminClient();
    const { data: fn } = await admin
      .from("event_functions")
      .select("id, event_id")
      .eq("id", functionId)
      .maybeSingle();

    if (!fn) return { success: false, error: "Función no encontrada" };
    const check = await assertEventOwner(actor, fn.event_id);
    if (!check.ok) return { success: false, error: check.error };

    const { error } = await admin.from("event_functions").delete().eq("id", functionId);
    if (error) return { success: false, error: error.message };

    const { data: refreshed } = await admin
      .from("event_functions")
      .select("*, zones(*)")
      .eq("event_id", fn.event_id)
      .order("starts_at", { ascending: true });

    return { success: true, functions: refreshed || [] };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error eliminando función" };
  }
}

export async function getMapEditorDataAction(functionId: string) {
  try {
    const actor = await requireAdmin();
    const admin = createAdminClient();

    const { data: fnData, error: fnErr } = await admin
      .from("event_functions")
      .select("id, event_id, name, starts_at, doors_open_at, sales_start_at, sales_end_at, is_active")
      .eq("id", functionId)
      .maybeSingle();

    if (fnErr || !fnData) {
      return { success: false, error: fnErr?.message || "Función no encontrada" };
    }

    if (fnData.event_id) {
      const check = await assertEventOwner(actor, fnData.event_id);
      if (!check.ok) return { success: false, error: check.error };
    }

    const [evRes, zonesRes] = await Promise.all([
      fnData.event_id
        ? admin.from("events").select("id, name, slug").eq("id", fnData.event_id).maybeSingle()
        : Promise.resolve({ data: null }),
      admin.from("zones").select("*").eq("function_id", functionId).order("sort_order"),
    ]);

    return {
      success: true,
      fn: { ...fnData, event: evRes.data || null, zones: [] },
      zones: zonesRes.data || [],
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando mapa" };
  }
}

export async function getAdminBoletasEventsAction(tenantSlug?: string | null) {
  try {
    const actor = await requireAdmin();
    const resolvedTenantId = await resolveTenantId(actor, tenantSlug);
    const admin = createAdminClient();

    let query = admin
      .from("events")
      .select("id, slug, name, description, image_url, sale_mode, status, created_at, category_id, venue_id, tenant_id")
      .order("created_at", { ascending: false });

    if (resolvedTenantId) {
      query = query.eq("tenant_id", resolvedTenantId);
    }

    const { data, error } = await query;
    if (error) return { success: false, error: error.message, events: [] };
    return { success: true, events: data || [] };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando eventos", events: [] };
  }
}

export async function getAdminBoletasByEventAction(eventId: string) {
  try {
    const actor = await requireAdmin();
    const check = await assertEventOwner(actor, eventId);
    if (!check.ok) return { success: false, error: check.error, orders: [] };

    const admin = createAdminClient();
    const { data: functions } = await admin
      .from("event_functions")
      .select("id")
      .eq("event_id", eventId);

    const functionIds = (functions || []).map((f: any) => f.id);
    if (functionIds.length === 0) {
      return { success: true, orders: [] };
    }

    const { data: orderItems } = await admin
      .from("order_items")
      .select("order_id")
      .in("function_id", functionIds);

    const orderIds = Array.from(new Set((orderItems || []).map((i: any) => i.order_id).filter(Boolean)));
    if (orderIds.length === 0) {
      return { success: true, orders: [] };
    }

    const { data: orderRows } = await admin
      .from("orders")
      .select("*")
      .in("id", orderIds)
      .order("created_at", { ascending: false })
      .limit(100);

    if (!orderRows || orderRows.length === 0) {
      return { success: true, orders: [] };
    }

    const { data: tickets } = await admin
      .from("tickets")
      .select("*")
      .in("order_id", orderRows.map((o: any) => o.id));

    const ticketsList = tickets || [];
    if (ticketsList.length > 0) {
      const zoneIds = Array.from(new Set(ticketsList.map((t: any) => t.zone_id).filter(Boolean)));
      const seatIds = Array.from(new Set(ticketsList.map((t: any) => t.seat_id).filter(Boolean)));
      const fnIds = Array.from(new Set(ticketsList.map((t: any) => t.function_id).filter(Boolean)));

      const [zoneRes, seatRes, funcRes] = await Promise.all([
        zoneIds.length ? admin.from("zones").select("id, name, color").in("id", zoneIds) : Promise.resolve({ data: [] }),
        seatIds.length ? admin.from("seats").select("id, row_name, number").in("id", seatIds) : Promise.resolve({ data: [] }),
        fnIds.length ? admin.from("event_functions").select("id, name, starts_at, event_id").in("id", fnIds) : Promise.resolve({ data: [] }),
      ]);

      const eventIds = Array.from(new Set((funcRes.data || []).map((f: any) => f.event_id).filter(Boolean)));
      const { data: events } = eventIds.length
        ? await admin.from("events").select("id, name").in("id", eventIds)
        : { data: [] };

      const zoneMap = new Map((zoneRes.data || []).map((z: any) => [z.id, z]));
      const seatMap = new Map((seatRes.data || []).map((s: any) => [s.id, s]));
      const funcMap = new Map((funcRes.data || []).map((f: any) => [f.id, f]));
      const eventMap = new Map((events || []).map((e: any) => [e.id, e]));

      for (const ticket of ticketsList) {
        (ticket as any).zone = zoneMap.get(ticket.zone_id) || null;
        (ticket as any).seat = seatMap.get(ticket.seat_id) || null;
        const fn = funcMap.get(ticket.function_id) || null;
        (ticket as any).function = fn
          ? { ...fn, event: fn.event_id ? eventMap.get(fn.event_id) || null : null }
          : null;
      }
    }

    const ticketsByOrder = new Map<string, any[]>();
    for (const t of ticketsList) {
      const list = ticketsByOrder.get(t.order_id) || [];
      list.push(t);
      ticketsByOrder.set(t.order_id, list);
    }

    const orders = orderRows.map((o: any) => ({
      ...o,
      tickets: ticketsByOrder.get(o.id) || [],
    }));

    return { success: true, orders };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error cargando boletas", orders: [] };
  }
}

export async function getPaymentAnalyticsAction(
  dateRange: "week" | "month" | "year",
  tenantSlug?: string | null
) {
  try {
    const actor = await requireAdmin();
    const resolvedTenantId = await resolveTenantId(actor, tenantSlug);
    const admin = createAdminClient();

    const now = new Date();
    const startDate = new Date();
    if (dateRange === "week") {
      startDate.setDate(now.getDate() - 7);
    } else if (dateRange === "month") {
      startDate.setMonth(now.getMonth() - 1);
    } else if (dateRange === "year") {
      startDate.setFullYear(now.getFullYear() - 1);
    }

    let query = admin
      .from("orders")
      .select("id, total, status, payment_method, created_at")
      .gte("created_at", startDate.toISOString())
      .lte("created_at", now.toISOString())
      .order("created_at", { ascending: false });

    if (resolvedTenantId) {
      query = query.eq("tenant_id", resolvedTenantId);
    }

    const { data: orders, error } = await query;
    if (error || !orders) {
      return { success: false, error: error?.message || "Error cargando estadísticas", stats: null };
    }

    const stats = {
      totalRevenue: 0,
      totalOrders: orders.length,
      pendingOrders: 0,
      verifiedOrders: 0,
      failedOrders: 0,
      byMethod: {} as Record<string, { count: number; amount: number }>,
      dailyRevenue: [] as Array<{ date: string; amount: number; orders: number }>,
    };

    const dailyMap = new Map<string, { amount: number; orders: number }>();

    for (const order of orders) {
      if (order.status === "paid") {
        stats.verifiedOrders++;
        stats.totalRevenue += Number(order.total || 0);
      } else if (order.status === "pending") {
        stats.pendingOrders++;
      } else if (order.status === "failed" || order.status === "rejected" || order.status === "cancelled") {
        stats.failedOrders++;
      }

      const method = order.payment_method || "unknown";
      if (!stats.byMethod[method]) {
        stats.byMethod[method] = { count: 0, amount: 0 };
      }
      stats.byMethod[method].count++;
      if (order.status === "paid") {
        stats.byMethod[method].amount += Number(order.total || 0);
      }

      const date = new Date(order.created_at).toLocaleDateString("es-CO", {
        timeZone: "America/Bogota",
      });
      if (!dailyMap.has(date)) {
        dailyMap.set(date, { amount: 0, orders: 0 });
      }
      const day = dailyMap.get(date)!;
      day.orders++;
      if (order.status === "paid") {
        day.amount += Number(order.total || 0);
      }
    }

    stats.dailyRevenue = Array.from(dailyMap.entries()).map(([date, data]) => ({
      date,
      ...data,
    }));

    return { success: true, stats };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Error cargando analytics",
      stats: null,
    };
  }
}
