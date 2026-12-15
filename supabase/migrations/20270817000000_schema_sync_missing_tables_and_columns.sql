-- ==============================================================================
-- MIGRATION ADITIVA: Sincronizacao de tabelas e colunas referenciadas pelo BFF
-- Cobre: store_team_members, corporate_travel_requests, seller_id, web_config,
--        tourism_experiences.summary/cover_url, store_support_tickets.customer_profile_id
-- ==============================================================================

-- 1. Equipe da loja (roteamento de atendimento)
CREATE TABLE IF NOT EXISTS public.store_team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'seller',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_store_team_members_store_active
  ON public.store_team_members(store_id, is_active);

ALTER TABLE public.store_team_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_team_members_staff_read" ON public.store_team_members;
CREATE POLICY "store_team_members_staff_read"
  ON public.store_team_members
  FOR SELECT
  TO authenticated
  USING (
    public.is_platform_admin()
    OR public.is_store_staff(store_id)
    OR profile_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS "store_team_members_staff_manage" ON public.store_team_members;
CREATE POLICY "store_team_members_staff_manage"
  ON public.store_team_members
  FOR ALL
  TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

-- 2. Solicitacoes de viagem corporativa
CREATE TABLE IF NOT EXISTS public.corporate_travel_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  requester_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_corporate_travel_requests_store
  ON public.corporate_travel_requests(store_id, status);

ALTER TABLE public.corporate_travel_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "corporate_travel_requests_access" ON public.corporate_travel_requests;
CREATE POLICY "corporate_travel_requests_access"
  ON public.corporate_travel_requests
  FOR ALL
  TO authenticated
  USING (
    public.is_platform_admin()
    OR public.is_store_staff(store_id)
    OR requester_profile_id = (SELECT auth.uid())
  )
  WITH CHECK (
    public.is_platform_admin()
    OR public.is_store_staff(store_id)
    OR requester_profile_id = (SELECT auth.uid())
  );

-- 3. Colunas aditivas em tabelas existentes
ALTER TABLE IF EXISTS public.store_support_tickets
  ADD COLUMN IF NOT EXISTS customer_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE IF EXISTS public.tourism_trips
  ADD COLUMN IF NOT EXISTS seller_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE IF EXISTS public.travel_proposals
  ADD COLUMN IF NOT EXISTS seller_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS web_config JSONB DEFAULT '{}'::jsonb;

ALTER TABLE IF EXISTS public.tourism_experiences
  ADD COLUMN IF NOT EXISTS summary TEXT,
  ADD COLUMN IF NOT EXISTS cover_url TEXT;
