-- Agregar tenant_id a payment_methods para configurar medios de pago por empresa desde Super Admin
alter table public.payment_methods
  add column if not exists tenant_id uuid references public.tenants(id) on delete cascade;

-- Asignar medios de pago existentes al tenant por defecto
update public.payment_methods
set tenant_id = (select id from public.tenants where slug = 'default')
where tenant_id is null;

-- Política RLS para payment_methods: solo super_admin gestiona, público lee activos
drop policy if exists "super_admin manage payment_methods" on public.payment_methods;
create policy "super_admin manage payment_methods" on public.payment_methods
  for all
  using (public.is_super_admin())
  with check (public.is_super_admin());
