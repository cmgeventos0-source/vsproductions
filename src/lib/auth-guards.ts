import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cookies, headers } from "next/headers";
import { NextRequest } from "next/server";

export interface AuthenticatedUser {
  id: string;
  email?: string;
  role?: string;
  tenant_id?: string | null;
}

/**
 * Obtiene y valida la sesión del usuario actual desde las cookies del servidor.
 * Lanza un error si el usuario no está autenticado.
 */
export async function requireAuth(): Promise<AuthenticatedUser> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error("No autenticado. Debes iniciar sesión para continuar.");
  }

  // Consultar el perfil por el user.id ya verificado por Supabase Auth
  // (evita bloqueos o recursión infinita si las políticas RLS de profiles son restrictivas)
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  const headerStore = await headers();
  const headerTenantId = headerStore.get("x-tenant-id");
  const cookieStore = await cookies();
  const impersonatedTenantId = cookieStore.get("impersonated_tenant_id")?.value;

  let effectiveTenantId = profile?.tenant_id;
  if (profile?.role === "super_admin") {
    // Prioridad: tenant resuelto desde la URL (/admin/[slug]) > cookie de impersonación > tenant propio
    effectiveTenantId = headerTenantId || impersonatedTenantId || profile?.tenant_id;
  }

  return {
    id: user.id,
    email: user.email,
    role: profile?.role ?? "customer",
    tenant_id: effectiveTenantId,
  };
}

/**
 * Valida que el usuario actual tenga rol de administrador ('admin').
 * Lanza un error si no está autenticado o no tiene permisos.
 */
export async function requireAdmin(): Promise<AuthenticatedUser> {
  const user = await requireAuth();

  if (user.role !== "admin" && user.role !== "super_admin") {
    throw new Error("Acceso denegado: Se requieren permisos de administrador.");
  }

  return user;
}

/**
 * Valida que el usuario actual tenga rol de super_admin.
 * Lanza un error si no está autenticado o no es super admin.
 */
export async function requireSuperAdmin(): Promise<AuthenticatedUser> {
  const user = await requireAuth();

  if (user.role !== "super_admin") {
    throw new Error("Acceso denegado: se requiere rol de Super Admin.");
  }

  return user;
}

/**
 * Valida que una petición HTTP a una tarea cron tenga el secret correcto en el header Authorization.
 */
export function requireCronSecret(req: { headers: { get(name: string): string | null } }): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.warn("[Cron] CRON_SECRET no está configurado en las variables de entorno.");
    return false;
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader) return false;

  const [scheme, token] = authHeader.split(" ");
  return scheme === "Bearer" && token === cronSecret;
}
