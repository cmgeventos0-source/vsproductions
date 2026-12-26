-- Fase 6: Dunning (Cobros Vencidos y Suspensión Automática)

-- Función auxiliar para limpiar políticas de una tabla
CREATE OR REPLACE FUNCTION public._drop_all_policies_on(tbl regclass) RETURNS void AS $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = tbl::text AND schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %s', pol.policyname, tbl);
  END LOOP;
END;
$$ LANGUAGE plpgsql;

-- Asegurar que exista tenant_invoices
create table if not exists public.tenant_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  amount numeric not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'overdue', 'cancelled')),
  due_date timestamptz,
  paid_at timestamptz,
  description text not null,
  created_at timestamptz not null default now()
);

alter table public.tenant_invoices enable row level security;

DO $$
BEGIN
  PERFORM public._drop_all_policies_on('public.tenant_invoices');
END $$;

create policy "tenant_invoices tenant scoped" on public.tenant_invoices
  for all
  using (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  )
  with check (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  );

create index if not exists idx_tenant_invoices_tenant_status on public.tenant_invoices(tenant_id, status);
create index if not exists idx_tenant_invoices_due_date on public.tenant_invoices(due_date);

-- Columnas de control en tenants
alter table public.tenants
  add column if not exists dunning_status text not null default 'none' check (dunning_status in ('none', 'grace_period', 'suspended')),
  add column if not exists grace_period_until timestamptz,
  add column if not exists suspended_reason text;

-- Historial de notificaciones y acciones de cobro (dunning)
create table if not exists public.dunning_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  invoice_id uuid references public.tenant_invoices(id) on delete set null,
  action text not null check (action in ('invoice_overdue', 'grace_period_started', 'reminder_sent', 'tenant_suspended', 'tenant_reactivated')),
  details text,
  created_at timestamptz not null default now()
);

alter table public.dunning_logs enable row level security;

DO $$
BEGIN
  PERFORM public._drop_all_policies_on('public.dunning_logs');
END $$;

create policy "dunning_logs tenant scoped" on public.dunning_logs
  for all
  using (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  )
  with check (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  );

create index if not exists idx_dunning_logs_tenant_id on public.dunning_logs(tenant_id);
create index if not exists idx_dunning_logs_created_at on public.dunning_logs(created_at desc);

-- Limpiar función auxiliar
DROP FUNCTION IF EXISTS public._drop_all_policies_on(regclass);
