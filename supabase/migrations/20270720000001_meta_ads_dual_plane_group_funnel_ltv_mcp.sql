-- ============================================================================
-- Migration: 20270720000000_meta_ads_dual_plane_group_funnel_ltv_mcp.sql
-- Description:
--   1) Evolui public.whatsapp_group_members com status ativo/saiu/removido,
--      joined_at, left_at, rejoin_count, vinculo CRM e atribuicao de midia.
--   2) Cria public.whatsapp_group_membership_events (ledger append-only de
--      entradas, saidas, tenure e CAPI idempotente).
--   3) Cria public.group_click_sessions (ponte de atribuicao /g/:slug -> grupo).
--   4) Cria public.store_ad_daily_metrics (serie diaria Meta Ads time_increment=1).
--   5) Evolui public.ai_mcp_servers para suportar auth_type = 'oauth2_pkce'
--      e refresh tokens cifrados (Meta Ads MCP oficial https://mcp.facebook.com/ads).
--   6) Cria public.meta_audience_sync_logs (auditoria de publicos de retencao/churn).
-- ============================================================================

-- 1. Evolucao de public.whatsapp_group_members
ALTER TABLE public.whatsapp_group_members
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'left', 'removed')),
  ADD COLUMN IF NOT EXISTS joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS left_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejoin_count INT NOT NULL DEFAULT 0 CHECK (rejoin_count >= 0),
  ADD COLUMN IF NOT EXISTS lead_id UUID REFERENCES public.leads_crm(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.customers_crm(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attributed_campaign_id TEXT,
  ADD COLUMN IF NOT EXISTS attributed_adset_id TEXT,
  ADD COLUMN IF NOT EXISTS attributed_ad_id TEXT,
  ADD COLUMN IF NOT EXISTS attribution_confidence TEXT NOT NULL DEFAULT 'unattributed'
    CHECK (attribution_confidence IN (
      'deterministic_phone',
      'deterministic_leadgen',
      'window_probabilistic',
      'organic',
      'unattributed'
    )),
  ADD COLUMN IF NOT EXISTS first_purchase_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS lifetime_revenue_cents BIGINT NOT NULL DEFAULT 0;

UPDATE public.whatsapp_group_members
SET joined_at = COALESCE(created_at, now())
WHERE joined_at > created_at;

CREATE INDEX IF NOT EXISTS idx_wa_group_members_store_status_joined
  ON public.whatsapp_group_members (store_id, status, joined_at DESC);

CREATE INDEX IF NOT EXISTS idx_wa_group_members_store_campaign
  ON public.whatsapp_group_members (store_id, attributed_campaign_id, joined_at DESC)
  WHERE attributed_campaign_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_group_members_lead_customer
  ON public.whatsapp_group_members (store_id, lead_id, customer_id)
  WHERE lead_id IS NOT NULL OR customer_id IS NOT NULL;

-- 2. Ledger append-only de entradas e saidas em grupos WhatsApp
CREATE TABLE IF NOT EXISTS public.whatsapp_group_membership_events (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id                 UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  group_id                 UUID REFERENCES public.whatsapp_groups_directory(id) ON DELETE CASCADE,
  group_jid                TEXT NOT NULL,
  group_subject            TEXT,
  group_campaign_id        UUID REFERENCES public.whatsapp_group_campaigns(id) ON DELETE SET NULL,
  instance_id              UUID REFERENCES public.whatsapp_channel_instances(id) ON DELETE SET NULL,
  provider                 TEXT NOT NULL DEFAULT 'evolution_api',
  participant_jid          TEXT NOT NULL,
  phone_e164               TEXT,
  phone_digits             TEXT,
  event_type               TEXT NOT NULL CHECK (event_type IN ('joined', 'left', 'removed', 'rejoined', 'promoted', 'demoted')),
  event_key                TEXT NOT NULL,
  lead_id                  UUID REFERENCES public.leads_crm(id) ON DELETE SET NULL,
  customer_id              UUID REFERENCES public.customers_crm(id) ON DELETE SET NULL,
  attributed_campaign_id   TEXT,
  attributed_adset_id      TEXT,
  attributed_ad_id         TEXT,
  attribution_confidence   TEXT NOT NULL DEFAULT 'unattributed'
    CHECK (attribution_confidence IN (
      'deterministic_phone',
      'deterministic_leadgen',
      'window_probabilistic',
      'organic',
      'unattributed'
    )),
  tenure_seconds           BIGINT CHECK (tenure_seconds IS NULL OR tenure_seconds >= 0),
  purchased_before_leave   BOOLEAN NOT NULL DEFAULT false,
  revenue_cents_at_event   BIGINT NOT NULL DEFAULT 0,
  capi_dispatched          BOOLEAN NOT NULL DEFAULT false,
  capi_event_id            TEXT,
  metadata                 JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, event_key)
);

CREATE INDEX IF NOT EXISTS idx_wa_grp_events_store_type_occurred
  ON public.whatsapp_group_membership_events (store_id, event_type, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_wa_grp_events_store_campaign_occurred
  ON public.whatsapp_group_membership_events (store_id, attributed_campaign_id, occurred_at DESC)
  WHERE attributed_campaign_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_grp_events_store_group_occurred
  ON public.whatsapp_group_membership_events (store_id, group_id, occurred_at DESC)
  WHERE group_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_wa_grp_events_store_phone
  ON public.whatsapp_group_membership_events (store_id, phone_digits, occurred_at DESC)
  WHERE phone_digits IS NOT NULL;

ALTER TABLE public.whatsapp_group_membership_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_group_membership_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wa_grp_events_staff_select" ON public.whatsapp_group_membership_events;
CREATE POLICY "wa_grp_events_staff_select"
  ON public.whatsapp_group_membership_events
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "wa_grp_events_service" ON public.whatsapp_group_membership_events;
CREATE POLICY "wa_grp_events_service"
  ON public.whatsapp_group_membership_events
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- 3. Sessoes de clique e pre-captura de atribuicao em /g/:slug
CREATE TABLE IF NOT EXISTS public.group_click_sessions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id            UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  group_campaign_id   UUID NOT NULL REFERENCES public.whatsapp_group_campaigns(id) ON DELETE CASCADE,
  group_id            UUID REFERENCES public.whatsapp_groups_directory(id) ON DELETE SET NULL,
  slug                TEXT NOT NULL,
  phone_e164          TEXT,
  phone_digits        TEXT,
  full_name           TEXT,
  lead_id             UUID REFERENCES public.leads_crm(id) ON DELETE SET NULL,
  fbp                 TEXT,
  fbc                 TEXT,
  fbclid              TEXT,
  ctwa_clid           TEXT,
  utm_source          TEXT,
  utm_medium          TEXT,
  utm_campaign        TEXT,
  utm_content         TEXT,
  utm_term            TEXT,
  campaign_id         TEXT,
  adset_id            TEXT,
  ad_id               TEXT,
  source_pixel_id     UUID,
  device_id           TEXT,
  client_ip           TEXT,
  client_user_agent   TEXT,
  landing_url         TEXT,
  consumed_at         TIMESTAMPTZ,
  consumed_by_phone   TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_click_sessions_open_group
  ON public.group_click_sessions (store_id, group_id, created_at DESC)
  WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_group_click_sessions_phone
  ON public.group_click_sessions (store_id, phone_digits, created_at DESC)
  WHERE phone_digits IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_group_click_sessions_campaign
  ON public.group_click_sessions (store_id, group_campaign_id, created_at DESC);

ALTER TABLE public.group_click_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_click_sessions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "group_click_sessions_staff_select" ON public.group_click_sessions;
CREATE POLICY "group_click_sessions_staff_select"
  ON public.group_click_sessions
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "group_click_sessions_service" ON public.group_click_sessions;
CREATE POLICY "group_click_sessions_service"
  ON public.group_click_sessions
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- 4. Serie diaria de metricas de anuncios (time_increment=1) para coortes de LTV/CAC
CREATE TABLE IF NOT EXISTS public.store_ad_daily_metrics (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id             UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  metric_date          DATE NOT NULL,
  channel              TEXT NOT NULL DEFAULT 'meta_ads',
  external_account_id  TEXT,
  external_campaign_id TEXT NOT NULL,
  campaign_name        TEXT,
  external_adset_id    TEXT NOT NULL DEFAULT '',
  adset_name           TEXT,
  external_ad_id       TEXT NOT NULL DEFAULT '',
  ad_name              TEXT,
  spend_cents          BIGINT NOT NULL DEFAULT 0 CHECK (spend_cents >= 0),
  impressions          BIGINT NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  clicks               BIGINT NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  reach                BIGINT NOT NULL DEFAULT 0 CHECK (reach >= 0),
  leads_count          INT NOT NULL DEFAULT 0 CHECK (leads_count >= 0),
  group_joins_count    INT NOT NULL DEFAULT 0 CHECK (group_joins_count >= 0),
  group_leaves_count   INT NOT NULL DEFAULT 0 CHECK (group_leaves_count >= 0),
  purchases_count      INT NOT NULL DEFAULT 0 CHECK (purchases_count >= 0),
  revenue_cents        BIGINT NOT NULL DEFAULT 0 CHECK (revenue_cents >= 0),
  frequency            NUMERIC(8, 3),
  ctr                  NUMERIC(8, 4),
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
  synced_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, channel, metric_date, external_campaign_id, external_adset_id, external_ad_id)
);

CREATE INDEX IF NOT EXISTS idx_store_ad_daily_metrics_store_date
  ON public.store_ad_daily_metrics (store_id, metric_date DESC);

CREATE INDEX IF NOT EXISTS idx_store_ad_daily_metrics_store_campaign_date
  ON public.store_ad_daily_metrics (store_id, external_campaign_id, metric_date DESC);

ALTER TABLE public.store_ad_daily_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_ad_daily_metrics FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_ad_daily_metrics_staff_select" ON public.store_ad_daily_metrics;
CREATE POLICY "store_ad_daily_metrics_staff_select"
  ON public.store_ad_daily_metrics
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "store_ad_daily_metrics_service" ON public.store_ad_daily_metrics;
CREATE POLICY "store_ad_daily_metrics_service"
  ON public.store_ad_daily_metrics
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- 5. Evolucao de public.ai_mcp_servers para OAuth 2.1 + PKCE (Meta Ads MCP Oficial)
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  FOR v_constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'ai_mcp_servers'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%auth_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.ai_mcp_servers DROP CONSTRAINT IF EXISTS %I', v_constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.ai_mcp_servers
  ADD CONSTRAINT ai_mcp_servers_auth_type_check
    CHECK (auth_type IN ('none', 'bearer', 'api_key_header', 'basic', 'oauth2_pkce'));

ALTER TABLE public.ai_mcp_servers
  ADD COLUMN IF NOT EXISTS oauth_client_id TEXT,
  ADD COLUMN IF NOT EXISTS oauth_authorization_endpoint TEXT,
  ADD COLUMN IF NOT EXISTS oauth_token_endpoint TEXT,
  ADD COLUMN IF NOT EXISTS oauth_scopes TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS encrypted_refresh_token TEXT,
  ADD COLUMN IF NOT EXISTS token_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS oauth_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 6. Logs de sincronizacao de Publicos Personalizados (Retencao, Exclusao Churn e Alto LTV)
CREATE TABLE IF NOT EXISTS public.meta_audience_sync_logs (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id             UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  audience_type        TEXT NOT NULL CHECK (audience_type IN (
    'churn_d1_exclusion',
    'retained_d14_seed',
    'buyers_high_ltv_seed',
    'group_active_members'
  )),
  external_audience_id TEXT,
  audience_name        TEXT NOT NULL,
  records_hashed       INT NOT NULL DEFAULT 0 CHECK (records_hashed >= 0),
  status               TEXT NOT NULL DEFAULT 'synced' CHECK (status IN ('pending', 'synced', 'dry_run', 'failed')),
  error_message        TEXT,
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
  synced_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_audience_sync_logs_store_synced
  ON public.meta_audience_sync_logs (store_id, synced_at DESC);

ALTER TABLE public.meta_audience_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meta_audience_sync_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "meta_audience_sync_logs_staff_select" ON public.meta_audience_sync_logs;
CREATE POLICY "meta_audience_sync_logs_staff_select"
  ON public.meta_audience_sync_logs
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "meta_audience_sync_logs_service" ON public.meta_audience_sync_logs;
CREATE POLICY "meta_audience_sync_logs_service"
  ON public.meta_audience_sync_logs
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

NOTIFY pgrst, 'reload schema';
