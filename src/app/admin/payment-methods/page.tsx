import Link from "next/link";
import { requireAdmin } from "@/lib/auth-guards";

export const dynamic = "force-dynamic";

export default async function AdminPaymentMethodsPage() {
  let isSuperAdmin = false;
  try {
    const user = await requireAdmin();
    isSuperAdmin = user.role === "super_admin";
  } catch {
    // El middleware protege la ruta
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <div className="card p-8 text-center space-y-5 border border-purple-500/20 bg-surface/95 rounded-3xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-500/15 text-2xl">
          🏦
        </div>
        <h1 className="text-2xl font-black text-white">
          Configuración centralizada en Super Admin
        </h1>
        <p className="text-sm text-muted leading-relaxed">
          Los métodos de pago de cada empresa (Nequi, Daviplata, Bancolombia, Wompi,
          Mercado Pago) se configuran de forma independiente desde{" "}
          <strong className="text-white">Super Admin → Empresas → Medios de Pago</strong>{" "}
          para evitar cruces entre clientes.
        </p>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          {isSuperAdmin && (
            <Link href="/super-admin" className="btn-primary px-6 py-2.5 text-sm font-bold">
              Ir a Super Admin →
            </Link>
          )}
          <Link href="/admin" className="btn-outline px-6 py-2.5 text-sm font-bold">
            Volver al Panel Admin
          </Link>
        </div>
      </div>
    </div>
  );
}
