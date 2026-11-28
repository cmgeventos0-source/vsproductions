-- ============================================================
-- POLÍTICAS PÚBLICAS PARA MÓDULO DE INGRESO (SIN LOGIN)
-- Permite validar y canjear boletas desde el escáner de puerta
-- sin requerir autenticación de usuario.
-- Ejecutar en Supabase SQL Editor.
-- ============================================================

-- Permitir lectura pública de tickets (para validar código QR)
create policy "public read tickets for admission"
  on public.tickets
  for select
  using (true);

-- Permitir lectura pública de órdenes relacionadas (para obtener datos del comprador)
create policy "public read orders for admission"
  on public.orders
  for select
  using (true);

-- Permitir actualización pública de tickets SOLO para marcar como redeemed
-- (usado por el escáner de ingreso en puerta)
create policy "public redeem tickets for admission"
  on public.tickets
  for update
  using (status = 'active')
  with check (
    status = 'redeemed'
    AND redeemed_at IS NOT NULL
    AND id IS NOT NULL
  );

-- Permitir lectura pública de zones para mostrar info de localidad en el escáner
create policy "public read zones for admission"
  on public.zones
  for select
  using (true);

-- Permitir lectura pública de seats para mostrar info de silla en el escáner
create policy "public read seats for admission"
  on public.seats
  for select
  using (true);

-- Permitir lectura pública de event_functions para el selector de evento
create policy "public read event_functions for admission"
  on public.event_functions
  for select
  using (true);