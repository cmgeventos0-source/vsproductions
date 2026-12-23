-- 1. Crear tabla de clientes (tenants)
create table if not exists public.tenants (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text unique not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

alter table public.tenants enable row level security;

-- 2. Insertar tenant por defecto para migrar los datos actuales
insert into public.tenants (name, slug) 
values ('Cliente Principal', 'default') 
on conflict (slug) do nothing;

-- 3. Añadir tenant_id a tablas principales
alter table public.events add column if not exists tenant_id uuid references public.tenants(id);
alter table public.profiles add column if not exists tenant_id uuid references public.tenants(id);

-- 4. Asignar todos los datos actuales al tenant por defecto
update public.events set tenant_id = (select id from public.tenants where slug = 'default') where tenant_id is null;
update public.profiles set tenant_id = (select id from public.tenants where slug = 'default') where tenant_id is null;

-- 5. Hacer mandatorio el tenant_id (una vez migrados los datos)
alter table public.events alter column tenant_id set not null;
alter table public.profiles alter column tenant_id set not null;

-- 6. Actualizar políticas RLS para todas las tablas
-- Función auxiliar para obtener el tenant_id del usuario actual
create or replace function public.get_user_tenant_id()
returns uuid language sql stable security invoker as $$
  select tenant_id from public.profiles where id = auth.uid();
$$;

-- Política para eventos (ya actualizada)
drop policy if exists "admin manage events" on public.events;
create policy "admin manage events" on public.events
  for all using (public.is_admin() and tenant_id = public.get_user_tenant_id())
  with check (public.is_admin() and tenant_id = public.get_user_tenant_id());

-- Política para órdenes (aislamiento por tenant)
-- Necesitamos añadir tenant_id a la tabla orders primero
alter table public.orders add column if not exists tenant_id uuid references public.tenants(id);
update public.orders set tenant_id = (select id from public.tenants where slug = 'default') where tenant_id is null;
alter table public.orders alter column tenant_id set not null;

drop policy if exists "admin manage orders" on public.orders;
create policy "admin manage orders" on public.orders
  for all using (public.is_admin() and tenant_id = public.get_user_tenant_id())
  with check (public.is_admin() and tenant_id = public.get_user_tenant_id());

-- Política para tickets (aislamiento por tenant)
-- Necesitamos añadir tenant_id a la tabla tickets
alter table public.tickets add column if not exists tenant_id uuid references public.tenants(id);
update public.tickets set tenant_id = (select id from public.tenants where slug = 'default') where tenant_id is null;
alter table public.tickets alter column tenant_id set not null;

drop policy if exists "admin manage tickets" on public.tickets;
create policy "admin manage tickets" on public.tickets
  for all using (public.is_admin() and tenant_id = public.get_user_tenant_id())
  with check (public.is_admin() and tenant_id = public.get_user_tenant_id());

