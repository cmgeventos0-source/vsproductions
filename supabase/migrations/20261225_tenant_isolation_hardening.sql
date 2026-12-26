-- ============================================================================
-- Aislamiento multitenant: endurecimiento de RLS (Fase 9)
-- Objetivo: cada empresa (tenant) solo accede a SU datos, usuarios y configuración.
-- Idempotente: verifica existencia de cada tabla antes de operar.
-- ============================================================================

-- 0) audit_logs necesita tenant_id para filtrar por empresa
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='audit_logs') THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='audit_logs' AND column_name='tenant_id'
    ) THEN
      ALTER TABLE public.audit_logs
        ADD COLUMN tenant_id UUID REFERENCES public.tenants(id) ON DELETE SET NULL;
    END IF;
    ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='audit_logs') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='idx_audit_logs_tenant_id'
    ) THEN
      CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_id ON public.audit_logs(tenant_id);
    END IF;
  END IF;
END $$;

-- 1) feature_flags / usage_logs: un admin normal solo ve/modifica su tenant
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='feature_flags') THEN
    ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "super_admin manage feature_flags" ON public.feature_flags;
    CREATE POLICY "feature_flags tenant scoped" ON public.feature_flags
      FOR ALL
      USING (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      )
      WITH CHECK (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      );
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='usage_logs') THEN
    ALTER TABLE public.usage_logs ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "super_admin manage usage_logs" ON public.usage_logs;
    CREATE POLICY "usage_logs tenant scoped" ON public.usage_logs
      FOR ALL
      USING (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      )
      WITH CHECK (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      );
  END IF;
END $$;

-- 2) invoices: un admin normal solo ve/crea facturas de su tenant
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='invoices') THEN
    ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "super_admin manage invoices" ON public.invoices;
    CREATE POLICY "invoices tenant scoped" ON public.invoices
      FOR ALL
      USING (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      )
      WITH CHECK (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      );
  END IF;
END $$;

-- 3) payment_methods: solo Super Admin gestiona; públicos solo lectura de activos
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='payment_methods') THEN
    ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "payment_methods_select" ON public.payment_methods;
    DROP POLICY IF EXISTS "payment_methods_insert" ON public.payment_methods;
    DROP POLICY IF EXISTS "payment_methods_update" ON public.payment_methods;
    DROP POLICY IF EXISTS "payment_methods_delete" ON public.payment_methods;
    DROP POLICY IF EXISTS "super_admin manage payment_methods" ON public.payment_methods;

    CREATE POLICY "payment_methods public read" ON public.payment_methods
      FOR SELECT USING (public.is_super_admin());

    CREATE POLICY "payment_methods super admin manage" ON public.payment_methods
      FOR ALL
      USING (public.is_super_admin())
      WITH CHECK (public.is_super_admin());
  END IF;
END $$;

-- 4) payment_verifications: solo admin/super admin
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='payment_verifications') THEN
    ALTER TABLE public.payment_verifications ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "payment_verifications_select" ON public.payment_verifications;
    DROP POLICY IF EXISTS "payment_verifications_insert" ON public.payment_verifications;
    DROP POLICY IF EXISTS "payment_verifications_update" ON public.payment_verifications;

    CREATE POLICY "payment_verifications admin read" ON public.payment_verifications
      FOR SELECT USING (public.is_super_admin() OR public.is_admin());

    CREATE POLICY "payment_verifications admin write" ON public.payment_verifications
      FOR INSERT WITH CHECK (public.is_super_admin() OR public.is_admin());

    CREATE POLICY "payment_verifications admin update" ON public.payment_verifications
      FOR UPDATE USING (public.is_super_admin() OR public.is_admin())
      WITH CHECK (public.is_super_admin() OR public.is_admin());
  END IF;
END $$;

-- 5) audit_logs: solo Super Admin (o admin de ese tenant si el log lo tiene)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='audit_logs') THEN
    DROP POLICY IF EXISTS "audit_select_admin" ON public.audit_logs;
    DROP POLICY IF EXISTS "audit_insert_system" ON public.audit_logs;

    CREATE POLICY "audit_logs super admin read" ON public.audit_logs
      FOR SELECT USING (public.is_super_admin());

    CREATE POLICY "audit_logs system insert" ON public.audit_logs
      FOR INSERT WITH CHECK (public.is_super_admin());
  END IF;
END $$;

-- 6) shopping_carts / recent_searches: corregir fuga por session_id IS NOT NULL
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='shopping_carts') THEN
    ALTER TABLE public.shopping_carts ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "cart_user_access" ON public.shopping_carts;

    CREATE POLICY "cart_user_select" ON public.shopping_carts
      FOR SELECT USING (auth.uid() = user_id);

    CREATE POLICY "cart_user_insert" ON public.shopping_carts
      FOR INSERT WITH CHECK (auth.uid() = user_id);

    CREATE POLICY "cart_user_update" ON public.shopping_carts
      FOR UPDATE USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);

    CREATE POLICY "cart_user_delete" ON public.shopping_carts
      FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='recent_searches') THEN
    ALTER TABLE public.recent_searches ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "recent_searches_user_access" ON public.recent_searches;

    CREATE POLICY "recent_searches_user_select" ON public.recent_searches
      FOR SELECT USING (auth.uid() = user_id);

    CREATE POLICY "recent_searches_user_insert" ON public.recent_searches
      FOR INSERT WITH CHECK (auth.uid() = user_id);

    CREATE POLICY "recent_searches_user_update" ON public.recent_searches
      FOR UPDATE USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);

    CREATE POLICY "recent_searches_user_delete" ON public.recent_searches
      FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

-- 7) notification_logs: política rota (referencia auth.users.role) -> corregir
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='notification_logs') THEN
    ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "notification_logs_admin_read" ON public.notification_logs;

    CREATE POLICY "notification_logs admin read" ON public.notification_logs
      FOR SELECT USING (public.is_super_admin() OR public.is_admin());
  END IF;
END $$;

-- 8) support_tickets / global_announcements / dunning_logs: aislamiento por tenant
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='support_tickets') THEN
    ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "tenants manage own tickets" ON public.support_tickets;
    CREATE POLICY "support_tickets tenant scoped" ON public.support_tickets
      FOR ALL
      USING (
        public.is_super_admin()
        OR public.get_user_tenant_id() = tenant_id
      )
      WITH CHECK (
        public.is_super_admin()
        OR public.get_user_tenant_id() = tenant_id
      );
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='global_announcements') THEN
    ALTER TABLE public.global_announcements ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "tenants read active announcements" ON public.global_announcements;
    CREATE POLICY "global_announcements read active" ON public.global_announcements
      FOR SELECT USING (
        public.is_super_admin()
        OR public.is_admin()
        OR (
          is_active
          AND starts_at <= now()
          AND (ends_at IS NULL OR ends_at > now())
          AND (target_tenant_id IS NULL OR target_tenant_id = public.get_user_tenant_id())
        )
      );

    DROP POLICY IF EXISTS "super_admin manage announcements" ON public.global_announcements;
    CREATE POLICY "global_announcements super admin manage" ON public.global_announcements
      FOR ALL
      USING (public.is_super_admin())
      WITH CHECK (public.is_super_admin());
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='dunning_logs') THEN
    ALTER TABLE public.dunning_logs ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "super_admin manage dunning_logs" ON public.dunning_logs;
    CREATE POLICY "dunning_logs tenant scoped" ON public.dunning_logs
      FOR ALL
      USING (
        public.is_super_admin()
        OR public.get_user_tenant_id() = tenant_id
      )
      WITH CHECK (
        public.is_super_admin()
        OR public.get_user_tenant_id() = tenant_id
      );
  END IF;
END $$;

-- 9) profiles: cada usuario solo lee su propio perfil (los admins leen los de su tenant)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='profiles') THEN
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "profiles_self_read" ON public.profiles;
    CREATE POLICY "profiles self read" ON public.profiles
      FOR SELECT USING (auth.uid() = id);

    CREATE POLICY "profiles tenant admin read" ON public.profiles
      FOR SELECT USING (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      );

    DROP POLICY IF EXISTS "profiles_self_update" ON public.profiles;
    CREATE POLICY "profiles self update" ON public.profiles
      FOR UPDATE USING (auth.uid() = id)
      WITH CHECK (auth.uid() = id);
  END IF;
END $$;

-- 10) orders / tickets / events: asegurar aislamiento por tenant para admins
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='orders') THEN
    ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "admin manage orders" ON public.orders;
    CREATE POLICY "orders admin tenant scoped" ON public.orders
      FOR ALL
      USING (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      )
      WITH CHECK (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      );
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='tickets') THEN
    ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "admin manage tickets" ON public.tickets;
    CREATE POLICY "tickets admin tenant scoped" ON public.tickets
      FOR ALL
      USING (
        public.is_super_admin()
        OR (public.is_admin() AND EXISTS (
          SELECT 1 FROM public.orders o
          WHERE o.id = tickets.order_id
          AND o.tenant_id = public.get_user_tenant_id()
        ))
      )
      WITH CHECK (
        public.is_super_admin()
        OR (public.is_admin() AND EXISTS (
          SELECT 1 FROM public.orders o
          WHERE o.id = tickets.order_id
          AND o.tenant_id = public.get_user_tenant_id()
        ))
      );
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='events') THEN
    ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "admin manage events" ON public.events;
    CREATE POLICY "events admin tenant scoped" ON public.events
      FOR ALL
      USING (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      )
      WITH CHECK (
        public.is_super_admin()
        OR (public.is_admin() AND tenant_id = public.get_user_tenant_id())
      );
  END IF;
END $$;

-- 11) tenants: cada usuario solo lee su empresa (super admin ve todas)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='tenants') THEN
    ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "tenants_read" ON public.tenants;

    CREATE POLICY "tenants read scoped" ON public.tenants
      FOR SELECT USING (
        public.is_super_admin()
        OR id = public.get_user_tenant_id()
      );
  END IF;
END $$;
