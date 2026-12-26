import { createServerClient } from "@supabase/ssr";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse, type NextRequest } from "next/server";

const protectedRoutes = [
  "/mis-boletas",
  "/favoritos",
  "/referral",
];

const ADMIN_SUBROUTES = new Set([
  "boletas",
  "categorias",
  "eventos",
  "funciones",
  "payment-methods",
  "recintos",
  "usuarios",
]);

function isProtectedRoute(pathname: string) {
  return protectedRoutes.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requiresAuthentication =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/super-admin") ||
    isProtectedRoute(pathname);

  // Nunca confiar en headers x-tenant-* enviados desde el cliente
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-tenant-id");
  requestHeaders.delete("x-tenant-slug");
  requestHeaders.delete("x-tenant-name");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  let supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });

  try {
    const supabase = createServerClient(
      supabaseUrl,
      supabaseKey,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet, headers) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            );
            supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, options)
            );
            Object.entries(headers).forEach(([name, value]) =>
              supabaseResponse.headers.set(name, value)
            );
          },
        },
      }
    );

    // Refresh and validate the session before Server Components render.
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;

    if (requiresAuthentication) {
      if (!userId) {
        const url = new URL("/login", request.url);
        url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
        return NextResponse.redirect(url);
      }
    }

    if (pathname.startsWith("/admin")) {
      const admin = createAdminClient();
      const { data: profile } = await admin
        .from("profiles")
        .select("role, tenant_id")
        .eq("id", userId)
        .maybeSingle();

      if (!profile || (profile.role !== "admin" && profile.role !== "super_admin")) {
        return NextResponse.redirect(new URL("/acceso-denegado", request.url));
      }

      const isSuperAdmin = profile.role === "super_admin";
      const isGetNavigation = request.method === "GET" || request.method === "HEAD";
      const segments = pathname.replace(/^\/admin\/?/, "").split("/").filter(Boolean);
      const firstSegment = segments[0];

      // Caso 1: /admin o /admin/<subruta> sin slug de empresa -> redirigir a /admin/<slug>/... en GET
      if (!firstSegment || ADMIN_SUBROUTES.has(firstSegment)) {
        if (isGetNavigation) {
          const impersonatedId = isSuperAdmin
            ? request.cookies.get("impersonated_tenant_id")?.value
            : undefined;
          const activeTenantId = impersonatedId || profile.tenant_id;

          if (activeTenantId) {
            const { data: tenant } = await admin
              .from("tenants")
              .select("id, slug, name")
              .eq("id", activeTenantId)
              .maybeSingle();

            if (tenant?.slug) {
              const suffix = firstSegment ? `/${segments.join("/")}` : "";
              const redirectUrl = new URL(`/admin/${tenant.slug}${suffix}${request.nextUrl.search}`, request.url);
              const redirectResp = NextResponse.redirect(redirectUrl);
              supabaseResponse.cookies.getAll().forEach((c) => redirectResp.cookies.set(c));
              return redirectResp;
            }
          }
        }
      } else {
        // Caso 2: /admin/<tenantSlug>(/<subruta>)? -> validar acceso y hacer rewrite interno con headers
        const { data: tenant } = await admin
          .from("tenants")
          .select("id, slug, name")
          .eq("slug", firstSegment)
          .maybeSingle();

        if (!tenant) {
          return NextResponse.redirect(new URL("/acceso-denegado", request.url));
        }

        if (!isSuperAdmin && profile.tenant_id !== tenant.id) {
          return NextResponse.redirect(new URL("/acceso-denegado", request.url));
        }

        const restPath = segments.slice(1).join("/");
        const targetPath = restPath ? `/admin/${restPath}` : "/admin";
        const rewriteUrl = new URL(`${targetPath}${request.nextUrl.search}`, request.url);

        requestHeaders.set("x-tenant-id", tenant.id);
        requestHeaders.set("x-tenant-slug", tenant.slug);
        requestHeaders.set("x-tenant-name", tenant.name || tenant.slug);

        const rewriteResp = NextResponse.rewrite(rewriteUrl, {
          request: { headers: requestHeaders },
        });
        supabaseResponse.cookies.getAll().forEach((c) => rewriteResp.cookies.set(c));
        return rewriteResp;
      }
    }

    if (pathname.startsWith("/super-admin")) {
      const admin = createAdminClient();
      const { data: profile } = await admin
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (!profile || profile.role !== "super_admin") {
        return NextResponse.redirect(new URL("/acceso-denegado", request.url));
      }
    }
  } catch (err) {
    console.error("[middleware] unexpected error:", err);
    // Never allow protected content through when validation is unavailable.
    if (requiresAuthentication) {
      const url = new URL("/login", request.url);
      url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
