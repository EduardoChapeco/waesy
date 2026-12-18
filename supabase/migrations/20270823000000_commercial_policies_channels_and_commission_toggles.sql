-- ============================================================================
-- MIGRATION: 20270823000000_commercial_policies_channels_and_commission_toggles.sql
-- SPEC: docs/specs/SPEC-20261218-COMMERCIAL-POLICIES-GOALS-COMMISSIONS-SYNC.md
-- ESCOPO:
-- 1. Tabela `store_commercial_policies` (Master Switches de Comissoes, Metas e Sync APIs)
-- 2. Tabela `store_commercial_channels` (Catalogo 100% editavel de canais por tenant)
-- 3. Extensoes nao-destrutivas em `agency_goal_targets`, `agency_agent_commission_profiles`,
--    `travel_suppliers`, `agency_operator_rules`, `travel_sale_financial_sheets` e `workspace_members`
-- 4. RLS multi-tenant estrito em todas as novas tabelas
-- ============================================================================

-- ── 1. Politica Comercial Global por Loja/Agencia ────────────────────────────

CREATE TABLE IF NOT EXISTS public.store_commercial_policies (
  store_id UUID PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  commissions_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  agency_commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  seller_commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  over_commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  tiered_goals_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  goals_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  goals_channels_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  goals_team_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_agency_commission_pct NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (default_agency_commission_pct >= 0 AND default_agency_commission_pct <= 100),
  default_seller_commission_pct NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (default_seller_commission_pct >= 0 AND default_seller_commission_pct <= 100),
  default_over_commission_pct NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (default_over_commission_pct >= 0 AND default_over_commission_pct <= 100),
  conflict_resolution_mode TEXT NOT NULL DEFAULT 'preserve_manual'
    CHECK (conflict_resolution_mode IN ('preserve_manual', 'api_wins', 'manual_only')),
  sync_policies JSONB NOT NULL DEFAULT '{
    "meta_ads": {"enabled": true, "mode": "hybrid"},
    "google_ads": {"enabled": true, "mode": "hybrid"},
    "crm_leads": {"enabled": true, "mode": "hybrid"},
    "operator_sync_sheets": {"enabled": true, "mode": "hybrid"},
    "operator_sync_commissions": {"enabled": true, "mode": "hybrid"},
    "marketplace_orders": {"enabled": false, "mode": "api_auto"}
  }'::jsonb,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.store_commercial_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_commercial_policies_select" ON public.store_commercial_policies;
CREATE POLICY "store_commercial_policies_select"
  ON public.store_commercial_policies FOR SELECT TO authenticated
  USING (public.is_agency_store_member(store_id));

DROP POLICY IF EXISTS "store_commercial_policies_write_manager" ON public.store_commercial_policies;
CREATE POLICY "store_commercial_policies_write_manager"
  ON public.store_commercial_policies FOR ALL TO authenticated
  USING (public.is_agency_store_manager(store_id))
  WITH CHECK (public.is_agency_store_manager(store_id));

-- ── 2. Catalogo Editavel de Canais Comerciais por Tenant ─────────────────────

CREATE TABLE IF NOT EXISTS public.store_commercial_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  channel_key TEXT NOT NULL,
  label TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  include_in_global_goal BOOLEAN NOT NULL DEFAULT TRUE,
  data_source_mode TEXT NOT NULL DEFAULT 'hybrid'
    CHECK (data_source_mode IN ('manual', 'api_auto', 'hybrid')),
  sync_provider TEXT NOT NULL DEFAULT 'none'
    CHECK (sync_provider IN ('none', 'meta_ads', 'google_ads', 'crm_leads', 'whatsapp', 'operator_sync', 'orders', 'marketplace')),
  is_sync_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  track_revenue BOOLEAN NOT NULL DEFAULT TRUE,
  track_orders BOOLEAN NOT NULL DEFAULT TRUE,
  track_leads BOOLEAN NOT NULL DEFAULT FALSE,
  track_conversion BOOLEAN NOT NULL DEFAULT FALSE,
  track_ad_spend BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INT NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, channel_key)
);

CREATE INDEX IF NOT EXISTS idx_store_commercial_channels_store_order
  ON public.store_commercial_channels (store_id, is_archived, is_active, display_order);

ALTER TABLE public.store_commercial_channels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_commercial_channels_select" ON public.store_commercial_channels;
CREATE POLICY "store_commercial_channels_select"
  ON public.store_commercial_channels FOR SELECT TO authenticated
  USING (public.is_agency_store_member(store_id));

DROP POLICY IF EXISTS "store_commercial_channels_write_manager" ON public.store_commercial_channels;
CREATE POLICY "store_commercial_channels_write_manager"
  ON public.store_commercial_channels FOR ALL TO authenticated
  USING (public.is_agency_store_manager(store_id))
  WITH CHECK (public.is_agency_store_manager(store_id));

-- ── 3. Extensoes Nao-Destrutivas em Metas (`agency_goal_targets`) ────────────

ALTER TABLE public.agency_goal_targets
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS data_source_mode TEXT NOT NULL DEFAULT 'hybrid',
  ADD COLUMN IF NOT EXISTS is_sync_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS manual_realized_cents BIGINT,
  ADD COLUMN IF NOT EXISTS manual_orders_count INT,
  ADD COLUMN IF NOT EXISTS manual_leads_count INT,
  ADD COLUMN IF NOT EXISTS manual_ad_spend_cents BIGINT,
  ADD COLUMN IF NOT EXISTS locked_fields TEXT[] NOT NULL DEFAULT '{}';

-- ── 4. Extensoes em Perfis de Comissao por Consultor ─────────────────────────

ALTER TABLE public.agency_agent_commission_profiles
  ADD COLUMN IF NOT EXISTS is_commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS base_commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS over_commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS tiers_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS bonus_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS include_in_team_goals BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS inherit_agency_defaults BOOLEAN NOT NULL DEFAULT FALSE;

-- ── 5. Extensoes em Operadoras / Fornecedores ────────────────────────────────

ALTER TABLE public.travel_suppliers
  ADD COLUMN IF NOT EXISTS commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS over_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS auto_sync_financials_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS auto_sync_commissions_enabled BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF to_regclass('public.agency_operator_rules') IS NOT NULL THEN
    ALTER TABLE public.agency_operator_rules
      ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS over_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS auto_sync_financials_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS auto_sync_commissions_enabled BOOLEAN NOT NULL DEFAULT TRUE;
  END IF;
END $$;

-- ── 6. Extensoes em Fichas Financeiras de Venda (`travel_sale_financial_sheets`)

ALTER TABLE public.travel_sale_financial_sheets
  ADD COLUMN IF NOT EXISTS commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS over_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS seller_commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS manual_locked_fields TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS sync_source TEXT,
  ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_synced_snapshot JSONB;

-- ── 7. Toggle de Comissao em Membros / Equipe Genérica (`workspace_members`) ─

DO $$
BEGIN
  IF to_regclass('public.workspace_members') IS NOT NULL THEN
    ALTER TABLE public.workspace_members
      ADD COLUMN IF NOT EXISTS commission_enabled BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS include_in_goals BOOLEAN NOT NULL DEFAULT TRUE;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
