-- Módulo de Facturación y Suscripciones (Fase 2)
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  amount numeric(12,2) not null default 0,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  due_date timestamptz,
  paid_at timestamptz,
  description text not null,
  created_at timestamptz not null default now()
);

alter table public.invoices enable row level security;

-- Política RLS: Super admin gestiona todo, tenant admin ve sus facturas
drop policy if exists "super_admin manage invoices" on public.invoices;
create policy "super_admin manage invoices" on public.invoices
  for all
  using (public.is_super_admin() or public.is_admin())
  with check (public.is_super_admin() or public.is_admin());

-- Registrar en auditoría
create trigger audit_invoices
after insert or update or delete on public.invoices
for each row execute function public.log_changes();
