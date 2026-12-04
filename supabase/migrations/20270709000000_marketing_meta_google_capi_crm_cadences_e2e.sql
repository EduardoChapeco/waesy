-- ============================================================================
-- Migration: Marketing End-to-End (Meta Graph/CAPI v22+, Google Ads v19,
--            Google Data Manager v1, Outbox Resiliente, Atribuicao de Pedidos,
--            Kanban Comercial B2B e Motor de Cadencias / Nutricao / Follow-ups)
-- Spec: docs/specs/SPEC-20261129-MARKETING-META-GOOGLE-CRM-E2E.md
-- ============================================================================

-- 1. Outbox Transacional de Conversoes Server-Side (Meta CAPI + Google Data Manager + GA4 MP)
CREATE TABLE IF NOT EXISTS public.marketing_conversion_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES public.leads_crm(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  event_id text NOT NULL,
  event_name text NOT NULL,
  action_source text NOT NULL DEFAULT 'system_generated'
    CHECK (action_source IN ('website', 'system_generated', 'business_messaging', 'app', 'physical_store', 'other')),
  target_channel text NOT NULL
    CHECK (target_channel IN ('meta_capi', 'google_data_manager', 'ga4_mp')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'delivered', 'failed', 'dead_letter')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  response_data jsonb,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, target_channel, event_id)
);

CREATE INDEX IF NOT EXISTS idx_marketing_conversion_outbox_due
  ON public.marketing_conversion_outbox (status, next_attempt_at)
  WHERE status IN ('pending', 'failed');

CREATE INDEX IF NOT EXISTS idx_marketing_conversion_outbox_store_created
  ON public.marketing_conversion_outbox (store_id, created_at DESC);

ALTER TABLE public.marketing_conversion_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_conversion_outbox FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "marketing_conversion_outbox_staff_select" ON public.marketing_conversion_outbox;
CREATE POLICY "marketing_conversion_outbox_staff_select"
  ON public.marketing_conversion_outbox
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "marketing_conversion_outbox_service_all" ON public.marketing_conversion_outbox;
CREATE POLICY "marketing_conversion_outbox_service_all"
  ON public.marketing_conversion_outbox
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- 2. Motor de Cadencias, Nutricao Automatica e Follow-ups Multi-Etapa
CREATE TABLE IF NOT EXISTS public.crm_cadence_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  workflow_id uuid REFERENCES public.store_workflows(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES public.leads_crm(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers_crm(id) ON DELETE SET NULL,
  abandoned_cart_id uuid REFERENCES public.abandoned_carts_log(id) ON DELETE SET NULL,
  trigger_type text NOT NULL,
  current_step_index integer NOT NULL DEFAULT 0,
  total_steps integer NOT NULL DEFAULT 1,
  recipient_phone text,
  recipient_email text,
  recipient_name text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'completed', 'stopped_by_reply', 'stopped_by_conversion', 'stopped_by_opt_out', 'failed')),
  next_step_at timestamptz NOT NULL DEFAULT now(),
  last_step_at timestamptz,
  stopped_reason text,
  context_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_cadence_enrollments_due
  ON public.crm_cadence_enrollments (status, next_step_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_crm_cadence_enrollments_store_lead
  ON public.crm_cadence_enrollments (store_id, lead_id, status);

ALTER TABLE public.crm_cadence_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_cadence_enrollments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "crm_cadence_enrollments_staff_all" ON public.crm_cadence_enrollments;
CREATE POLICY "crm_cadence_enrollments_staff_all"
  ON public.crm_cadence_enrollments
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "crm_cadence_enrollments_service_all" ON public.crm_cadence_enrollments;
CREATE POLICY "crm_cadence_enrollments_service_all"
  ON public.crm_cadence_enrollments
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- 3. Atribuicao Completa em Pedidos (orders) para ROAS Fechado e Purchase CAPI / Google Data Manager
ALTER TABLE IF EXISTS public.orders
  ADD COLUMN IF NOT EXISTS attributed_campaign_id uuid,
  ADD COLUMN IF NOT EXISTS external_campaign_id text,
  ADD COLUMN IF NOT EXISTS external_ad_id text,
  ADD COLUMN IF NOT EXISTS external_adset_id text,
  ADD COLUMN IF NOT EXISTS source_pixel_id uuid,
  ADD COLUMN IF NOT EXISTS utm_source text,
  ADD COLUMN IF NOT EXISTS utm_medium text,
  ADD COLUMN IF NOT EXISTS utm_campaign text,
  ADD COLUMN IF NOT EXISTS utm_content text,
  ADD COLUMN IF NOT EXISTS utm_term text,
  ADD COLUMN IF NOT EXISTS fbclid text,
  ADD COLUMN IF NOT EXISTS fbp text,
  ADD COLUMN IF NOT EXISTS fbc text,
  ADD COLUMN IF NOT EXISTS gclid text,
  ADD COLUMN IF NOT EXISTS gbraid text,
  ADD COLUMN IF NOT EXISTS wbraid text,
  ADD COLUMN IF NOT EXISTS ttclid text,
  ADD COLUMN IF NOT EXISTS ctwa_clid text,
  ADD COLUMN IF NOT EXISTS client_ip_address text,
  ADD COLUMN IF NOT EXISTS client_user_agent text,
  ADD COLUMN IF NOT EXISTS attribution_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_orders_store_attributed_campaign
  ON public.orders (store_id, attributed_campaign_id, created_at DESC)
  WHERE attributed_campaign_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_store_external_campaign
  ON public.orders (store_id, external_campaign_id, created_at DESC)
  WHERE external_campaign_id IS NOT NULL;

-- 4. Enriquecimento de store_pixel_configs e store_ad_accounts (Google Data Manager, MCC, Consent Mode & Meta Page Webhook)
ALTER TABLE IF EXISTS public.store_pixel_configs
  ADD COLUMN IF NOT EXISTS google_ads_conversion_action_id text,
  ADD COLUMN IF NOT EXISTS google_login_customer_id text,
  ADD COLUMN IF NOT EXISTS consent_mode_default text NOT NULL DEFAULT 'granted',
  ADD COLUMN IF NOT EXISTS enhanced_conversions_enabled boolean NOT NULL DEFAULT true;

ALTER TABLE IF EXISTS public.store_ad_accounts
  ADD COLUMN IF NOT EXISTS login_customer_id text,
  ADD COLUMN IF NOT EXISTS page_id text,
  ADD COLUMN IF NOT EXISTS page_access_token_encrypted text,
  ADD COLUMN IF NOT EXISTS webhook_subscribed_at timestamptz,
  ADD COLUMN IF NOT EXISTS conversion_action_id text;

-- 5. Enriquecimento de abandoned_carts_log para Recuperacao Multicanal e Atribuicao
ALTER TABLE IF EXISTS public.abandoned_carts_log
  ADD COLUMN IF NOT EXISTS guest_name text,
  ADD COLUMN IF NOT EXISTS recovery_url text,
  ADD COLUMN IF NOT EXISTS utm_source text,
  ADD COLUMN IF NOT EXISTS utm_campaign text,
  ADD COLUMN IF NOT EXISTS fbclid text,
  ADD COLUMN IF NOT EXISTS gclid text,
  ADD COLUMN IF NOT EXISTS attribution_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS reminder_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_reminded_at timestamptz,
  ADD COLUMN IF NOT EXISTS recovered_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_abandoned_carts_store_status_updated
  ON public.abandoned_carts_log (store_id, status, updated_at DESC);

-- 6. Mapeamento de Evento de Conversao e Cadencia Automatica por Coluna de Kanban
ALTER TABLE IF EXISTS public.kanban_stage_configs
  ADD COLUMN IF NOT EXISTS conversion_event_name text,
  ADD COLUMN IF NOT EXISTS auto_cadence_workflow_id uuid;

-- 7. Kanban Comercial B2B de Onboarding e Pre-Cadastro (launch_leads)
ALTER TABLE IF EXISTS public.launch_leads
  ADD COLUMN IF NOT EXISTS pipeline_stage text NOT NULL DEFAULT 'lead_captured',
  ADD COLUMN IF NOT EXISTS store_id uuid REFERENCES public.stores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS niche text,
  ADD COLUMN IF NOT EXISTS plan_tier text DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS onboarding_progress integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_mrr_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS utm_source text,
  ADD COLUMN IF NOT EXISTS utm_medium text,
  ADD COLUMN IF NOT EXISTS utm_campaign text,
  ADD COLUMN IF NOT EXISTS fbclid text,
  ADD COLUMN IF NOT EXISTS fbp text,
  ADD COLUMN IF NOT EXISTS fbc text,
  ADD COLUMN IF NOT EXISTS gclid text,
  ADD COLUMN IF NOT EXISTS gbraid text,
  ADD COLUMN IF NOT EXISTS wbraid text,
  ADD COLUMN IF NOT EXISTS follow_up_at timestamptz,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS attribution_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_launch_leads_pipeline_stage
  ON public.launch_leads (pipeline_stage, created_at DESC);

DROP POLICY IF EXISTS "launch_leads_platform_admin_all" ON public.launch_leads;
CREATE POLICY "launch_leads_platform_admin_all"
  ON public.launch_leads
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- 8. Colunas de Alerta de Follow-up em leads_crm (evita alertas duplicados)
ALTER TABLE IF EXISTS public.leads_crm
  ADD COLUMN IF NOT EXISTS follow_up_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_cadence_touch_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_leads_crm_due_followup
  ON public.leads_crm (store_id, follow_up_at)
  WHERE follow_up_at IS NOT NULL;
