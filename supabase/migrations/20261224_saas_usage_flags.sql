-- Módulo de Uso y Feature Flags (Fase 3)
create table if not exists public.feature_flags (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  feature_name text not null,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, feature_name)
);

create table if not exists public.usage_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  feature_name text not null,
  usage_count integer not null default 1,
  created_at timestamptz not null default now()
);

alter table public.feature_flags enable row level security;
alter table public.usage_logs enable row level security;

-- Política RLS: Super admin gestiona todo, tenant admin ve sus flags
drop policy if exists "super_admin manage feature_flags" on public.feature_flags;
create policy "super_admin manage feature_flags" on public.feature_flags
  for all
  using (public.is_super_admin() or public.is_admin())
  with check (public.is_super_admin() or public.is_admin());

drop policy if exists "super_admin manage usage_logs" on public.usage_logs;
create policy "super_admin manage usage_logs" on public.usage_logs
  for all
  using (public.is_super_admin() or public.is_admin())
  with check (public.is_super_admin() or public.is_admin());

-- Registrar en auditoría
create trigger audit_feature_flags
after insert or update or delete on public.feature_flags
for each row execute function public.log_changes();

create trigger audit_usage_logs
after insert or update or delete on public.usage_logs
for each row execute function public.log_changes();