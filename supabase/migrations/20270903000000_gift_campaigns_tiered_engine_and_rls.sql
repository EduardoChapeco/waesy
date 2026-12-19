-- Migration: 20270903000000_gift_campaigns_tiered_engine_and_rls.sql
-- Motor Canônico de Brindes, Campanhas por Faixa de Valor, Estoque, Termos, Logística e Auditoria DRE
-- Zero-Trust Multi-Tenant (FORCE ROW LEVEL SECURITY + Deny-by-Default)

CREATE TABLE IF NOT EXISTS public.gift_catalog_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  product_id UUID NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  variant_label TEXT NULL,
  image_url TEXT NULL,
  unit_cost_cents BIGINT NOT NULL DEFAULT 0 CHECK (unit_cost_cents >= 0),
  stock_available INTEGER NOT NULL DEFAULT 0 CHECK (stock_available >= 0),
  stock_reserved INTEGER NOT NULL DEFAULT 0 CHECK (stock_reserved >= 0),
  min_stock_alert INTEGER NOT NULL DEFAULT 5 CHECK (min_stock_alert >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, sku)
);

CREATE TABLE IF NOT EXISTS public.gift_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  starts_at TIMESTAMPTZ NULL,
  ends_at TIMESTAMPTZ NULL,
  value_basis TEXT NOT NULL DEFAULT 'net' CHECK (value_basis IN ('net', 'gross')),
  stackable BOOLEAN NOT NULL DEFAULT false,
  budget_cap_cents BIGINT NULL CHECK (budget_cap_cents IS NULL OR budget_cap_cents >= 0),
  spent_cost_cents BIGINT NOT NULL DEFAULT 0 CHECK (spent_cost_cents >= 0),
  terms_title TEXT NOT NULL DEFAULT 'Termo de Concessão de Brinde',
  terms_markdown TEXT NOT NULL DEFAULT '',
  terms_version INTEGER NOT NULL DEFAULT 1 CHECK (terms_version >= 1),
  brand_color TEXT NULL,
  allow_pickup BOOLEAN NOT NULL DEFAULT true,
  allow_delivery BOOLEAN NOT NULL DEFAULT true,
  pickup_instructions TEXT NULL,
  created_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gift_campaign_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.gift_campaigns(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  min_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (min_amount_cents >= 0),
  max_amount_cents BIGINT NULL CHECK (max_amount_cents IS NULL OR max_amount_cents >= min_amount_cents),
  selection_mode TEXT NOT NULL DEFAULT 'auto' CHECK (selection_mode IN ('auto', 'choose_one', 'choose_n')),
  max_choices INTEGER NOT NULL DEFAULT 1 CHECK (max_choices >= 1 AND max_choices <= 20),
  allowed_product_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  allowed_categories TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  priority INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gift_campaign_tier_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tier_id UUID NOT NULL REFERENCES public.gift_campaign_tiers(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  gift_item_id UUID NOT NULL REFERENCES public.gift_catalog_items(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1 AND quantity <= 50),
  is_default BOOLEAN NOT NULL DEFAULT false,
  cost_override_cents BIGINT NULL CHECK (cost_override_cents IS NULL OR cost_override_cents >= 0),
  UNIQUE (tier_id, gift_item_id)
);

CREATE TABLE IF NOT EXISTS public.order_gift_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  campaign_id UUID NULL REFERENCES public.gift_campaigns(id) ON DELETE SET NULL,
  tier_id UUID NULL REFERENCES public.gift_campaign_tiers(id) ON DELETE SET NULL,
  gift_item_id UUID NOT NULL REFERENCES public.gift_catalog_items(id) ON DELETE RESTRICT,
  source_type TEXT NOT NULL CHECK (source_type IN ('order', 'travel_proposal', 'tourism_trip', 'purchase', 'manual')),
  source_id TEXT NOT NULL,
  source_reference TEXT NULL,
  source_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (source_amount_cents >= 0),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1 AND quantity <= 50),
  origin TEXT NOT NULL DEFAULT 'auto' CHECK (origin IN ('auto', 'manual', 'customer_choice')),
  unit_cost_snapshot_cents BIGINT NOT NULL DEFAULT 0 CHECK (unit_cost_snapshot_cents >= 0),
  shipping_cost_cents BIGINT NOT NULL DEFAULT 0 CHECK (shipping_cost_cents >= 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (
    status IN ('reserved', 'pending_choice', 'pending_address', 'scheduled', 'delivered', 'picked_up', 'cancelled')
  ),
  claim_token TEXT NOT NULL UNIQUE,
  customer_name TEXT NULL,
  customer_phone TEXT NULL,
  customer_email TEXT NULL,
  reason TEXT NULL,
  terms_version INTEGER NULL,
  terms_accepted_at TIMESTAMPTZ NULL,
  terms_accepted_ip TEXT NULL,
  dre_posted_at TIMESTAMPTZ NULL,
  created_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_gift_fulfillments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id UUID NOT NULL UNIQUE REFERENCES public.order_gift_allocations(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  fulfillment_mode TEXT NOT NULL CHECK (fulfillment_mode IN ('pickup', 'delivery')),
  recipient_name TEXT NULL,
  recipient_phone TEXT NULL,
  address_json JSONB NULL,
  scheduled_date TIMESTAMPTZ NULL,
  tracking_code TEXT NULL,
  delivery_proof_url TEXT NULL,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gift_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  allocation_id UUID NULL REFERENCES public.order_gift_allocations(id) ON DELETE SET NULL,
  campaign_id UUID NULL REFERENCES public.gift_campaigns(id) ON DELETE SET NULL,
  gift_item_id UUID NULL REFERENCES public.gift_catalog_items(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  actor_id UUID NULL,
  actor_role TEXT NULL,
  reason TEXT NULL,
  before_state JSONB NULL,
  after_state JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices de performance multi-tenant
CREATE INDEX IF NOT EXISTS idx_gift_catalog_items_store ON public.gift_catalog_items(store_id, is_active);
CREATE INDEX IF NOT EXISTS idx_gift_campaigns_store_active ON public.gift_campaigns(store_id, is_active, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_gift_tiers_campaign ON public.gift_campaign_tiers(campaign_id, min_amount_cents DESC);
CREATE INDEX IF NOT EXISTS idx_gift_allocations_store_source ON public.order_gift_allocations(store_id, source_type, source_id);
CREATE INDEX IF NOT EXISTS idx_gift_allocations_status ON public.order_gift_allocations(store_id, status);
CREATE INDEX IF NOT EXISTS idx_gift_audit_logs_store_created ON public.gift_audit_logs(store_id, created_at DESC);

-- RLS Deny-by-Default com isolamento estrito por loja
ALTER TABLE public.gift_catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_catalog_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.gift_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_campaigns FORCE ROW LEVEL SECURITY;
ALTER TABLE public.gift_campaign_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_campaign_tiers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.gift_campaign_tier_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_campaign_tier_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_gift_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_gift_allocations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_gift_fulfillments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_gift_fulfillments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.gift_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_audit_logs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.gift_catalog_items, public.gift_campaigns, public.gift_campaign_tiers,
  public.gift_campaign_tier_items, public.order_gift_allocations, public.order_gift_fulfillments,
  public.gift_audit_logs FROM anon, PUBLIC;

DROP POLICY IF EXISTS "gift_catalog_items_staff" ON public.gift_catalog_items;
CREATE POLICY "gift_catalog_items_staff" ON public.gift_catalog_items
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "gift_campaigns_staff" ON public.gift_campaigns;
CREATE POLICY "gift_campaigns_staff" ON public.gift_campaigns
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "gift_campaign_tiers_staff" ON public.gift_campaign_tiers;
CREATE POLICY "gift_campaign_tiers_staff" ON public.gift_campaign_tiers
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "gift_campaign_tier_items_staff" ON public.gift_campaign_tier_items;
CREATE POLICY "gift_campaign_tier_items_staff" ON public.gift_campaign_tier_items
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "order_gift_allocations_staff" ON public.order_gift_allocations;
CREATE POLICY "order_gift_allocations_staff" ON public.order_gift_allocations
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "order_gift_fulfillments_staff" ON public.order_gift_fulfillments;
CREATE POLICY "order_gift_fulfillments_staff" ON public.order_gift_fulfillments
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "gift_audit_logs_staff_read" ON public.gift_audit_logs;
CREATE POLICY "gift_audit_logs_staff_read" ON public.gift_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "gift_audit_logs_staff_insert" ON public.gift_audit_logs;
CREATE POLICY "gift_audit_logs_staff_insert" ON public.gift_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));
