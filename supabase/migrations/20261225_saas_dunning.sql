-- Fase 6: Dunning (Cobros Vencidos y Suspensión Automática)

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

drop policy if exists "super_admin manage dunning_logs" on public.dunning_logs;
create policy "super_admin manage dunning_logs" on public.dunning_logs
  for all
  using (public.is_super_admin() or public.is_admin())
  with check (public.is_super_admin() or public.is_admin());

create index if not exists idx_dunning_logs_tenant_id on public.dunning_logs(tenant_id);
create index if not exists idx_dunning_logs_created_at on public.dunning_logs(created_at desc);
