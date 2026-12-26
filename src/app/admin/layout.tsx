import { headers } from "next/headers";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth-guards";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const headerStore = await headers();
  const tenantSlug = headerStore.get("x-tenant-slug");
  const tenantName = headerStore.get("x-tenant-name");

  let isSuperAdmin = false;
  try {
    const user = await requireAdmin();
    isSuperAdmin = user.role === "super_admin";
  } catch {
    // El middleware ya protege la ruta; mantenemos degradación limpia
  }

  return (
    <>
      {tenantSlug && (
        <div className="border-b border-purple-500/20 bg-purple-950/30 px-4 py-2 backdrop-blur-sm">
          <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-purple-100">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="text-slate-400">Empresa activa:</span>
              <strong className="font-bold text-white">{tenantName || tenantSlug}</strong>
              <code className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-purple-300">
                /admin/{tenantSlug}
              </code>
            </div>
            {isSuperAdmin && (
              <Link
                href="/super-admin"
                className="rounded-lg border border-purple-400/30 bg-purple-500/15 px-3 py-1 font-bold text-purple-200 transition-colors hover:bg-purple-500/25 hover:text-white"
              >
                ← Volver a Super Admin
              </Link>
            )}
          </div>
        </div>
      )}
      {children}
    </>
  );
}
