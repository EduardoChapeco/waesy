-- Migration: 20270804000000_onboarding_locations_rooms_condo_and_staff_magic_links.sql
-- Propósito:
--   1. Suporte a múltiplos endereços e filiais por loja (store_locations).
--   2. Modelo Condomínio / Salão-Parceiro (stores.operational_model, store_rooms, condo_partner_rules).
--   3. Magic Links criptográficos escopados para equipe e profissionais parceiros (staff_magic_links).
--   4. ENABLE + FORCE ROW LEVEL SECURITY e isolamento estrito multi-tenant em todas as novas tabelas.

BEGIN;

-- 1. Coluna operational_model em stores (idempotente)
DO $$
BEGIN
  IF to_regclass('public.stores') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'stores' AND column_name = 'operational_model'
    ) THEN
      ALTER TABLE public.stores
        ADD COLUMN operational_model TEXT NOT NULL DEFAULT 'single'
        CHECK (operational_model IN ('single', 'condo_salon_partner'));
    END IF;
  END IF;
END $$;

-- 2. Múltiplos endereços e filiais da empresa
CREATE TABLE IF NOT EXISTS public.store_locations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id          UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  label             TEXT NOT NULL DEFAULT 'Matriz',
  is_primary        BOOLEAN NOT NULL DEFAULT false,
  zipcode           TEXT,
  street            TEXT,
  number            TEXT,
  complement        TEXT,
  neighborhood      TEXT,
  city              TEXT NOT NULL,
  state             TEXT NOT NULL DEFAULT 'SC',
  latitude          DOUBLE PRECISION,
  longitude         DOUBLE PRECISION,
  reference_point   TEXT,
  working_hours     JSONB DEFAULT '{}'::jsonb,
  accepts_pickup    BOOLEAN NOT NULL DEFAULT true,
  accepts_delivery  BOOLEAN NOT NULL DEFAULT true,
  is_active         BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_locations_store_id ON public.store_locations(store_id);

-- 3. Salas / Estações (Condomínio, Salão-Parceiro, Clínicas, Coworking)
CREATE TABLE IF NOT EXISTS public.store_rooms (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id          UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  location_id       UUID REFERENCES public.store_locations(id) ON DELETE SET NULL,
  name              TEXT NOT NULL,
  code              TEXT,
  capacity          INTEGER NOT NULL DEFAULT 1 CHECK (capacity >= 1),
  split_mode        TEXT NOT NULL DEFAULT 'percentage'
                    CHECK (split_mode IN ('percentage', 'fixed_monthly', 'fixed_per_service')),
  split_partner_pct NUMERIC(5,2) NOT NULL DEFAULT 70.00 CHECK (split_partner_pct >= 0 AND split_partner_pct <= 100),
  fixed_fee_cents   INTEGER NOT NULL DEFAULT 0 CHECK (fixed_fee_cents >= 0),
  is_active         BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_rooms_store_id ON public.store_rooms(store_id);

-- 4. Regras de Condomínio / Lei do Salão-Parceiro
CREATE TABLE IF NOT EXISTS public.condo_partner_rules (
  store_id              UUID PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  operational_model     TEXT NOT NULL DEFAULT 'single'
                        CHECK (operational_model IN ('single', 'condo_salon_partner')),
  host_base_fee_cents   INTEGER NOT NULL DEFAULT 0 CHECK (host_base_fee_cents >= 0),
  per_partner_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (per_partner_fee_cents >= 0),
  default_split_mode    TEXT NOT NULL DEFAULT 'percentage'
                        CHECK (default_split_mode IN ('percentage', 'fixed_monthly', 'fixed_per_service')),
  default_partner_pct   NUMERIC(5,2) NOT NULL DEFAULT 70.00 CHECK (default_partner_pct >= 0 AND default_partner_pct <= 100),
  default_host_pct      NUMERIC(5,2) NOT NULL DEFAULT 30.00 CHECK (default_host_pct >= 0 AND default_host_pct <= 100),
  auto_split_pix        BOOLEAN NOT NULL DEFAULT true,
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Magic Links Criptográficos Escopados para Equipe / Parceiros
CREATE TABLE IF NOT EXISTS public.staff_magic_links (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id          UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  employee_id       UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  room_id           UUID REFERENCES public.store_rooms(id) ON DELETE SET NULL,
  email             TEXT NOT NULL,
  phone             TEXT,
  full_name         TEXT NOT NULL,
  role              TEXT NOT NULL DEFAULT 'seller',
  token_hash        TEXT NOT NULL UNIQUE,
  expires_at        TIMESTAMPTZ NOT NULL,
  max_uses          INTEGER NOT NULL DEFAULT 1 CHECK (max_uses >= 1),
  use_count         INTEGER NOT NULL DEFAULT 0 CHECK (use_count >= 0),
  used_at           TIMESTAMPTZ,
  revoked_at        TIMESTAMPTZ,
  created_by        UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_magic_links_store_id ON public.staff_magic_links(store_id);
CREATE INDEX IF NOT EXISTS idx_staff_magic_links_token_hash ON public.staff_magic_links(token_hash);

-- 6. Zero-Trust RLS (ENABLE + FORCE) e Revogação de Anon onde sensível
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'public.store_locations',
    'public.store_rooms',
    'public.condo_partner_rules',
    'public.staff_magic_links'
  ]
  LOOP
    IF to_regclass(tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;

REVOKE ALL ON TABLE public.staff_magic_links FROM anon;

-- Políticas multi-tenant para store_locations
DROP POLICY IF EXISTS "store_locations_public_active_read" ON public.store_locations;
CREATE POLICY "store_locations_public_active_read"
  ON public.store_locations
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "store_locations_tenant_manage" ON public.store_locations;
CREATE POLICY "store_locations_tenant_manage"
  ON public.store_locations
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = store_locations.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = store_locations.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
    )
  );

-- Políticas multi-tenant para store_rooms
DROP POLICY IF EXISTS "store_rooms_tenant_manage" ON public.store_rooms;
CREATE POLICY "store_rooms_tenant_manage"
  ON public.store_rooms
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = store_rooms.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = store_rooms.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
    )
  );

-- Políticas multi-tenant para condo_partner_rules
DROP POLICY IF EXISTS "condo_partner_rules_tenant_manage" ON public.condo_partner_rules;
CREATE POLICY "condo_partner_rules_tenant_manage"
  ON public.condo_partner_rules
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = condo_partner_rules.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = condo_partner_rules.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
    )
  );

-- Políticas multi-tenant para staff_magic_links (somente gestores da loja)
DROP POLICY IF EXISTS "staff_magic_links_tenant_manage" ON public.staff_magic_links;
CREATE POLICY "staff_magic_links_tenant_manage"
  ON public.staff_magic_links
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = staff_magic_links.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
        AND wm.role IN ('owner', 'admin', 'manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = staff_magic_links.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
        AND wm.role IN ('owner', 'admin', 'manager')
    )
  );

COMMIT;
