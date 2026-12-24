-- Módulo SaaS completo: Planes, Límites, Comisiones, Suscripciones y Branding en tenants
alter table public.tenants
  add column if not exists plan text not null default 'pro' check (plan in ('free', 'pro', 'enterprise')),
  add column if not exists subscription_status text not null default 'active' check (subscription_status in ('active', 'trial', 'past_due', 'suspended')),
  add column if not exists max_events integer not null default 10,
  add column if not exists max_users integer not null default 10,
  add column if not exists commission_percent numeric(5,2) not null default 5.00,
  add column if not exists primary_color text default '#9333ea',
  add column if not exists custom_domain text,
  add column if not exists support_email text,
  add column if not exists support_phone text;
