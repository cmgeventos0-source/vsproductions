-- ============================================================================
-- Aislamiento multitenant: endurecimiento de RLS (Fase 9)
-- Objetivo: cada empresa (tenant) solo accede a SU datos, usuarios y configuración.
-- ============================================================================

-- 0) audit_logs necesita tenant_id para filtrar por empresa
alter table public.audit_logs
  add column if not exists tenant_id uuid references public.tenants(id) on delete set null;

create index if not exists idx_audit_logs_tenant_id on public.audit_logs(tenant_id);

-- ----------------------------------------------------------------------------
-- 1) feature_flags / usage_logs: un admin normal solo ve/modifica su tenant
-- ----------------------------------------------------------------------------
drop policy if exists "super_admin manage feature_flags" on public.feature_flags;
create policy "feature_flags tenant scoped" on public.feature_flags
  for all
  using (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  )
  with check (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  );

drop policy if exists "super_admin manage usage_logs" on public.usage_logs;
create policy "usage_logs tenant scoped" on public.usage_logs
  for all
  using (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  )
  with check (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  );

-- ----------------------------------------------------------------------------
-- 2) invoices: un admin normal solo ve/crea facturas de su tenant
-- ----------------------------------------------------------------------------
drop policy if exists "super_admin manage invoices" on public.invoices;
create policy "invoices tenant scoped" on public.invoices
  for all
  using (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  )
  with check (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  );

-- ----------------------------------------------------------------------------
-- 3) payment_methods: solo Super Admin gestiona; públicos solo lectura de activos
-- ----------------------------------------------------------------------------
drop policy if exists "payment_methods_select" on public.payment_methods;
drop policy if exists "payment_methods_insert" on public.payment_methods;
drop policy if exists "payment_methods_update" on public.payment_methods;
drop policy if exists "payment_methods_delete" on public.payment_methods;
drop policy if exists "super_admin manage payment_methods" on public.payment_methods;

create policy "payment_methods public read" on public.payment_methods
  for select using (true);

create policy "payment_methods super admin manage" on public.payment_methods
  for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 4) payment_verifications: solo admin/super admin (nunca usuarios públicos)
-- ----------------------------------------------------------------------------
drop policy if exists "payment_verifications_select" on public.payment_verifications;
drop policy if exists "payment_verifications_insert" on public.payment_verifications;
drop policy if exists "payment_verifications_update" on public.payment_verifications;

create policy "payment_verifications admin read" on public.payment_verifications
  for select using (public.is_super_admin() or public.is_admin());

create policy "payment_verifications admin write" on public.payment_verifications
  for insert with check (public.is_super_admin() or public.is_admin());

create policy "payment_verifications admin update" on public.payment_verifications
  for update using (public.is_super_admin() or public.is_admin())
  with check (public.is_super_admin() or public.is_admin());

-- ----------------------------------------------------------------------------
-- 5) audit_logs: solo Super Admin (o admin de ese tenant si el log lo tiene)
-- ----------------------------------------------------------------------------
drop policy if exists "audit_select_admin" on public.audit_logs;
drop policy if exists "audit_insert_system" on public.audit_logs;

create policy "audit_logs super admin read" on public.audit_logs
  for select using (public.is_super_admin());

create policy "audit_logs system insert" on public.audit_logs
  for insert with check (true);

-- ----------------------------------------------------------------------------
-- 6) shopping_carts / recent_searches: corregir fuga por session_id IS NOT NULL
-- ----------------------------------------------------------------------------
drop policy if exists "cart_user_access" on public.shopping_carts;

create policy "cart_user_select" on public.shopping_carts
  for select using (auth.uid() = user_id);

create policy "cart_user_insert" on public.shopping_carts
  for insert with check (auth.uid() = user_id);

create policy "cart_user_update" on public.shopping_carts
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "cart_user_delete" on public.shopping_carts
  for delete using (auth.uid() = user_id);

drop policy if exists "recent_searches_user_access" on public.recent_searches;

create policy "recent_searches_user_select" on public.recent_searches
  for select using (auth.uid() = user_id);

create policy "recent_searches_user_insert" on public.recent_searches
  for insert with check (auth.uid() = user_id);

create policy "recent_searches_user_update" on public.recent_searches
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "recent_searches_user_delete" on public.recent_searches
  for delete using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 7) notification_logs: política rota (referencia auth.users.role) -> corregir
-- ----------------------------------------------------------------------------
drop policy if exists "notification_logs_admin_read" on public.notification_logs;

create policy "notification_logs admin read" on public.notification_logs
  for select using (public.is_super_admin() or public.is_admin());

-- ----------------------------------------------------------------------------
-- 8) support_tickets / global_announcements / dunning_logs: aislamiento por tenant
-- ----------------------------------------------------------------------------
drop policy if exists "tenants manage own tickets" on public.support_tickets;
create policy "support_tickets tenant scoped" on public.support_tickets
  for all
  using (
    public.is_super_admin()
    or public.get_user_tenant_id() = tenant_id
  )
  with check (
    public.is_super_admin()
    or public.get_user_tenant_id() = tenant_id
  );

drop policy if exists "tenants read active announcements" on public.global_announcements;
create policy "global_announcements read active" on public.global_announcements
  for select using (
    public.is_super_admin()
    or public.is_admin()
    or (
      is_active
      and starts_at <= now()
      and (ends_at is null or ends_at > now())
      and (target_tenant_id is null or target_tenant_id = public.get_user_tenant_id())
    )
  );

drop policy if exists "super_admin manage announcements" on public.global_announcements;
create policy "global_announcements super admin manage" on public.global_announcements
  for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "super_admin manage dunning_logs" on public.dunning_logs;
create policy "dunning_logs tenant scoped" on public.dunning_logs
  for all
  using (
    public.is_super_admin()
    or public.get_user_tenant_id() = tenant_id
  )
  with check (
    public.is_super_admin()
    or public.get_user_tenant_id() = tenant_id
  );

-- ----------------------------------------------------------------------------
-- 9) profiles: cada usuario solo lee su propio perfil (los admins leen los de su tenant)
-- ----------------------------------------------------------------------------
drop policy if exists "profiles_self_read" on public.profiles;
create policy "profiles self read" on public.profiles
  for select using (auth.uid() = id);

create policy "profiles tenant admin read" on public.profiles
  for select using (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  );

drop policy if exists "profiles_self_update" on public.profiles;
create policy "profiles self update" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- 10) orders / tickets / events: asegurar aislamiento por tenant para admins
-- ----------------------------------------------------------------------------
drop policy if exists "admin manage orders" on public.orders;
create policy "orders admin tenant scoped" on public.orders
  for all
  using (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  )
  with check (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  );

drop policy if exists "admin manage tickets" on public.tickets;
create policy "tickets admin tenant scoped" on public.tickets
  for all
  using (
    public.is_super_admin()
    or (public.is_admin() and exists (
      select 1 from public.orders o
      where o.id = tickets.order_id
      and o.tenant_id = public.get_user_tenant_id()
    ))
  )
  with check (
    public.is_super_admin()
    or (public.is_admin() and exists (
      select 1 from public.orders o
      where o.id = tickets.order_id
      and o.tenant_id = public.get_user_tenant_id()
    ))
  );

drop policy if exists "admin manage events" on public.events;
create policy "events admin tenant scoped" on public.events
  for all
  using (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  )
  with check (
    public.is_super_admin()
    or (public.is_admin() and tenant_id = public.get_user_tenant_id())
  );

-- ----------------------------------------------------------------------------
-- 11) tenants: cada usuario solo lee su empresa (super admin ve todas)
-- ----------------------------------------------------------------------------
drop policy if exists "tenants_read" on public.tenants;

create policy "tenants read scoped" on public.tenants
  for select using (
    public.is_super_admin()
    or id = public.get_user_tenant_id()
  );
