-- Módulo de Comunicación (Fase 7): Anuncios globales y Tickets

-- Anuncios globales (in-app banners) mostrados dentro de la app de los clientes
create table if not exists public.global_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  type text not null default 'info' check (type in ('info', 'warning', 'success', 'error')),
  target_tenant_id uuid references public.tenants(id) on delete cascade, -- null = todos los tenants
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.global_announcements enable row level security;

drop policy if exists "super_admin manage announcements" on public.global_announcements;
create policy "super_admin manage announcements" on public.global_announcements
  for all
  using (public.is_super_admin() or public.is_admin())
  with check (public.is_super_admin() or public.is_admin());

drop policy if exists "tenants read active announcements" on public.global_announcements;
create policy "tenants read active announcements" on public.global_announcements
  for select
  using (
    (public.is_super_admin() or public.is_admin())
    or (
      is_active
      and (starts_at <= now())
      and (ends_at is null or ends_at > now())
      and (target_tenant_id is null or target_tenant_id = public.get_user_tenant_id())
    )
  );

-- Centro de tickets / feedback
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid references auth.users(id),
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  category text not null default 'general' check (category in ('bug', 'feature', 'billing', 'general', 'technical')),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.support_tickets enable row level security;

drop policy if exists "super_admin manage tickets" on public.support_tickets;
create policy "super_admin manage tickets" on public.support_tickets
  for all
  using (public.is_super_admin() or public.is_admin())
  with check (public.is_super_admin() or public.is_admin());

drop policy if exists "tenants manage own tickets" on public.support_tickets;
create policy "tenants manage own tickets" on public.support_tickets
  for all
  using (
    public.get_user_tenant_id() = tenant_id
    or public.is_super_admin()
    or public.is_admin()
  )
  with check (
    public.get_user_tenant_id() = tenant_id
    or public.is_super_admin()
    or public.is_admin()
  );

-- Auditoría para tickets y anuncios
create trigger audit_support_tickets
after insert or update or delete on public.support_tickets
for each row execute function public.log_changes();

create trigger audit_global_announcements
after insert or update or delete on public.global_announcements
for each row execute function public.log_changes();