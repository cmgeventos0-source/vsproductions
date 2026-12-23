-- Agregar rol 'super_admin' a la constraint de profiles
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('customer', 'admin', 'organizer', 'super_admin'));

-- Función auxiliar para verificar super_admin
create or replace function public.is_super_admin()
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin');
$$;
