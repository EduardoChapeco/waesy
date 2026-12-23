-- ============================================================================
-- MIGRATION: 20271223050000_omnichannel_catalogs_pricing_sellers_payments_v3.sql
-- SPEC: docs/specs/SPEC-20261223-OMNICHANNEL-CATALOG-PORTFOLIOS-PRICING-ENGINE.md
-- OBJETIVO:
--   1. Separar Repositorio Mestre Universal (products) de Cardapios/Portfolios/Catalogos (store_catalogs)
--   2. Modo Simples (single) vs Multi-Catalogo (multi) por loja + vinculacao no App Proprio (store_pwa_configs)
--   3. Unificar product_modifier_groups/product_modifiers em option_groups/option_values (ZERO perda de features)
--   4. Combos multi-slot configuraveis e Kits (product_combo_slots, product_combo_slot_items)
--   5. Vinculos de Tabelas de Preco (price_table_bindings) e faixas por volume (price_table_tiers)
--   6. Forca de Vendas nivel Mercos (seller_commercial_profiles, store_catalog_sellers, seller_flex_ledger)
--   7. Regras de Pagamento e Entrada/Sinal por item/catalogo/canal + order_payment_tranches (ZERO sobrescrita)
--   8. RPC atomico Zero-Trust e idempotente process_omnichannel_checkout_v3
--   9. RLS Deny-by-Default em todas as novas tabelas e backfill seguro do Catalogo Padrao
-- ============================================================================

BEGIN;

-- ── 1. MODO DE GOVERNANCA DE CATALOGO NA LOJA E APP PROPRIO ──────────────────

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS catalog_governance_mode TEXT NOT NULL DEFAULT 'single';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stores_catalog_governance_mode_check'
  ) THEN
    ALTER TABLE public.stores
      ADD CONSTRAINT stores_catalog_governance_mode_check
      CHECK (catalog_governance_mode IN ('single', 'multi'));
  END IF;
END $$;

-- Extensoes em products (item mestre universal: produto, servico, combo, kit, bem/ativo)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS item_kind TEXT NOT NULL DEFAULT 'product',
  ADD COLUMN IF NOT EXISTS booking_service_id UUID REFERENCES public.booking_services(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS allowed_channel_keys TEXT[],
  ADD COLUMN IF NOT EXISTS payment_policy_override JSONB;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_item_kind_check'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_item_kind_check
      CHECK (item_kind IN ('product', 'service', 'combo', 'kit', 'asset'));
  END IF;
END $$;

-- Extensoes em categories (trava de canal para grupo inteiro ex: so PDV/garcom/vendedor + curso de salao)
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS allowed_channel_keys TEXT[],
  ADD COLUMN IF NOT EXISTS course_stage TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'categories_course_stage_check'
  ) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_course_stage_check
      CHECK (course_stage IS NULL OR course_stage IN ('starter', 'main', 'dessert', 'beverage', 'general'));
  END IF;
END $$;

-- ── 2. CARDAPIOS, PORTFOLIOS E CATALOGOS INDEPENDENTES (`store_catalogs`) ────

CREATE TABLE IF NOT EXISTS public.store_catalogs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  catalog_type TEXT NOT NULL DEFAULT 'catalog' CHECK (
    catalog_type IN (
      'menu',
      'catalog',
      'portfolio',
      'b2b_book',
      'pos_internal',
      'campaign',
      'app_exclusive',
      'site_exclusive'
    )
  ),
  description TEXT,
  cover_image_url TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  default_price_table_id UUID REFERENCES public.price_tables(id) ON DELETE SET NULL,
  allowed_channel_keys TEXT[] NOT NULL DEFAULT ARRAY['online_store', 'app_pwa', 'marketplace_waesy', 'pdv', 'garcom', 'seller', 'proposal_crm', 'whatsapp']::TEXT[],
  location_ids UUID[],
  schedule_rules JSONB NOT NULL DEFAULT '{}'::JSONB,
  payment_policy_override JSONB,
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  sort_order INTEGER NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_store_catalogs_store_slug UNIQUE (store_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_store_catalogs_store_status
  ON public.store_catalogs(store_id, status, sort_order);

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_catalogs_one_default
  ON public.store_catalogs(store_id)
  WHERE is_default = TRUE;

ALTER TABLE public.store_pwa_configs
  ADD COLUMN IF NOT EXISTS default_catalog_id UUID REFERENCES public.store_catalogs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS allowed_catalog_ids UUID[];

CREATE TABLE IF NOT EXISTS public.store_catalog_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_id UUID NOT NULL REFERENCES public.store_catalogs(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  template_mode TEXT NOT NULL DEFAULT 'default' CHECK (template_mode IN ('default', 'pizza', 'combo', 'grid', 'list')),
  course_stage TEXT CHECK (course_stage IS NULL OR course_stage IN ('starter', 'main', 'dessert', 'beverage', 'general')),
  allowed_channel_keys TEXT[],
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_store_catalog_categories UNIQUE (catalog_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_store_catalog_categories_catalog
  ON public.store_catalog_categories(catalog_id, is_active, sort_order);

CREATE TABLE IF NOT EXISTS public.store_catalog_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_id UUID NOT NULL REFERENCES public.store_catalogs(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  catalog_category_id UUID REFERENCES public.store_catalog_categories(id) ON DELETE SET NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  price_override_cents INTEGER CHECK (price_override_cents IS NULL OR price_override_cents >= 0),
  compare_at_override_cents INTEGER CHECK (compare_at_override_cents IS NULL OR compare_at_override_cents >= 0),
  promo_quota_qty INTEGER CHECK (promo_quota_qty IS NULL OR promo_quota_qty >= 0),
  promo_sold_qty INTEGER NOT NULL DEFAULT 0 CHECK (promo_sold_qty >= 0),
  allowed_channel_keys TEXT[],
  schedule_rules JSONB NOT NULL DEFAULT '{}'::JSONB,
  payment_policy_override JSONB,
  sort_order INTEGER NOT NULL DEFAULT 0,
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_store_catalog_items UNIQUE (catalog_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_store_catalog_items_catalog_avail
  ON public.store_catalog_items(catalog_id, is_available, sort_order);
CREATE INDEX IF NOT EXISTS idx_store_catalog_items_product
  ON public.store_catalog_items(product_id);

-- ── 3. UNIFICACAO CANONICA DE MODIFICADORES (ZERO PERDA DE FEATURES) ────────

ALTER TABLE public.option_groups
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public.products(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS group_kind TEXT NOT NULL DEFAULT 'addon',
  ADD COLUMN IF NOT EXISTS free_selections_limit INTEGER NOT NULL DEFAULT 0 CHECK (free_selections_limit >= 0),
  ADD COLUMN IF NOT EXISTS pricing_strategy TEXT NOT NULL DEFAULT 'sum',
  ADD COLUMN IF NOT EXISTS course_stage TEXT,
  ADD COLUMN IF NOT EXISTS allowed_channel_keys TEXT[],
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS legacy_modifier_group_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'option_groups_group_kind_check'
  ) THEN
    ALTER TABLE public.option_groups
      ADD CONSTRAINT option_groups_group_kind_check
      CHECK (group_kind IN ('addon', 'optional', 'customization', 'combo_slot', 'course_stage', 'variation_helper'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'option_groups_pricing_strategy_check'
  ) THEN
    ALTER TABLE public.option_groups
      ADD CONSTRAINT option_groups_pricing_strategy_check
      CHECK (pricing_strategy IN ('sum', 'highest', 'average'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'option_groups_course_stage_check'
  ) THEN
    ALTER TABLE public.option_groups
      ADD CONSTRAINT option_groups_course_stage_check
      CHECK (course_stage IS NULL OR course_stage IN ('starter', 'main', 'dessert', 'beverage', 'general'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_option_groups_legacy_modifier_group
  ON public.option_groups(legacy_modifier_group_id)
  WHERE legacy_modifier_group_id IS NOT NULL;

ALTER TABLE public.option_values
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS max_quantity_per_item INTEGER NOT NULL DEFAULT 1 CHECK (max_quantity_per_item >= 1),
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS external_code TEXT,
  ADD COLUMN IF NOT EXISTS legacy_modifier_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_option_values_legacy_modifier
  ON public.option_values(legacy_modifier_id)
  WHERE legacy_modifier_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.option_value_price_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  option_value_id UUID NOT NULL REFERENCES public.option_values(id) ON DELETE CASCADE,
  catalog_id UUID REFERENCES public.store_catalogs(id) ON DELETE CASCADE,
  price_table_id UUID REFERENCES public.price_tables(id) ON DELETE CASCADE,
  channel_key TEXT,
  price_modifier_cents INTEGER NOT NULL CHECK (price_modifier_cents >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_option_value_price_overrides_lookup
  ON public.option_value_price_overrides(option_value_id, catalog_id, price_table_id, channel_key);

-- Backfill idempotente de product_modifier_groups -> option_groups e product_modifiers -> option_values
DO $$
BEGIN
  IF to_regclass('public.product_modifier_groups') IS NOT NULL THEN
    INSERT INTO public.option_groups (
      store_id,
      internal_name,
      display_name,
      description,
      product_id,
      selection_type,
      min_selections,
      max_selections,
      is_required,
      group_kind,
      sort_order,
      is_active,
      legacy_modifier_group_id,
      created_at,
      updated_at
    )
    SELECT
      pmg.store_id,
      pmg.title,
      pmg.title,
      pmg.description,
      pmg.product_id,
      CASE WHEN COALESCE(pmg.max_selections, 1) > 1 THEN 'multiple' ELSE 'single' END,
      GREATEST(0, COALESCE(pmg.min_selections, 0)),
      GREATEST(1, COALESCE(pmg.max_selections, 1)),
      COALESCE(pmg.is_required, FALSE),
      'addon',
      COALESCE(pmg.sort_order, 0),
      TRUE,
      pmg.id,
      COALESCE(pmg.created_at, NOW()),
      COALESCE(pmg.updated_at, NOW())
    FROM public.product_modifier_groups pmg
    WHERE pmg.store_id IS NOT NULL
    ON CONFLICT (legacy_modifier_group_id) WHERE legacy_modifier_group_id IS NOT NULL
    DO UPDATE SET
      display_name = EXCLUDED.display_name,
      description = EXCLUDED.description,
      min_selections = EXCLUDED.min_selections,
      max_selections = EXCLUDED.max_selections,
      is_required = EXCLUDED.is_required,
      sort_order = EXCLUDED.sort_order,
      updated_at = NOW();

    -- Vincula cada produto ao grupo unificado em product_option_groups
    INSERT INTO public.product_option_groups (product_id, option_group_id, sort_order)
    SELECT
      pmg.product_id,
      og.id,
      COALESCE(pmg.sort_order, 0)
    FROM public.product_modifier_groups pmg
    JOIN public.option_groups og ON og.legacy_modifier_group_id = pmg.id
    WHERE pmg.product_id IS NOT NULL
    ON CONFLICT (product_id, option_group_id) DO NOTHING;

    IF to_regclass('public.product_modifiers') IS NOT NULL THEN
      INSERT INTO public.option_values (
        group_id,
        label,
        price_modifier_cents,
        is_default,
        is_active,
        sort_order,
        legacy_modifier_id,
        created_at,
        updated_at
      )
      SELECT
        og.id,
        pm.title,
        GREATEST(0, COALESCE(pm.price_delta_cents, 0))::INTEGER,
        COALESCE(pm.is_default, FALSE),
        COALESCE(pm.is_available, TRUE),
        COALESCE(pm.sort_order, 0),
        pm.id,
        COALESCE(pm.created_at, NOW()),
        COALESCE(pm.updated_at, NOW())
      FROM public.product_modifiers pm
      JOIN public.option_groups og ON og.legacy_modifier_group_id = pm.group_id
      ON CONFLICT (legacy_modifier_id) WHERE legacy_modifier_id IS NOT NULL
      DO UPDATE SET
        label = EXCLUDED.label,
        price_modifier_cents = EXCLUDED.price_modifier_cents,
        is_default = EXCLUDED.is_default,
        is_active = EXCLUDED.is_active,
        sort_order = EXCLUDED.sort_order,
        updated_at = NOW();
    END IF;
  END IF;
END $$;

-- ── 4. COMBOS MULTI-SLOT CONFIGURAVEIS & KITS FECHADOS (BOM) ─────────────────

CREATE TABLE IF NOT EXISTS public.product_combo_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  parent_product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  course_stage TEXT CHECK (course_stage IS NULL OR course_stage IN ('starter', 'main', 'dessert', 'beverage', 'general')),
  min_selections INTEGER NOT NULL DEFAULT 1 CHECK (min_selections >= 0),
  max_selections INTEGER NOT NULL DEFAULT 1 CHECK (max_selections >= 1),
  free_selections_limit INTEGER NOT NULL DEFAULT 0 CHECK (free_selections_limit >= 0),
  pricing_strategy TEXT NOT NULL DEFAULT 'delta' CHECK (pricing_strategy IN ('delta', 'sum', 'included')),
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_combo_slots_parent
  ON public.product_combo_slots(parent_product_id, sort_order);

CREATE TABLE IF NOT EXISTS public.product_combo_slot_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  slot_id UUID NOT NULL REFERENCES public.product_combo_slots(id) ON DELETE CASCADE,
  component_product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  component_variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  label_override TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  price_delta_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_delta_cents >= 0),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_combo_slot_items_slot
  ON public.product_combo_slot_items(slot_id, is_active, sort_order);

-- ── 5. VINCULOS DE TABELAS DE PRECO & ESCALONAMENTO POR VOLUME (BLING/MERCOS)

CREATE TABLE IF NOT EXISTS public.price_table_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  price_table_id UUID NOT NULL REFERENCES public.price_tables(id) ON DELETE CASCADE,
  binding_scope TEXT NOT NULL CHECK (binding_scope IN ('channel', 'catalog', 'seller', 'customer_segment', 'payment_method')),
  scope_key TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_price_table_bindings UNIQUE (store_id, price_table_id, binding_scope, scope_key)
);

CREATE INDEX IF NOT EXISTS idx_price_table_bindings_lookup
  ON public.price_table_bindings(store_id, binding_scope, scope_key, is_active, priority);

CREATE TABLE IF NOT EXISTS public.price_table_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  price_table_id UUID NOT NULL REFERENCES public.price_tables(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE CASCADE,
  min_quantity INTEGER NOT NULL DEFAULT 1 CHECK (min_quantity >= 1),
  tier_price_cents INTEGER NOT NULL CHECK (tier_price_cents >= 0),
  discount_bps INTEGER NOT NULL DEFAULT 0 CHECK (discount_bps >= 0 AND discount_bps <= 9000),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_price_table_tiers_lookup
  ON public.price_table_tiers(price_table_id, product_id, min_quantity);

-- ── 6. FORCA DE VENDAS NIVEL MERCOS (VENDEDORES, ALCADA & SALDO FLEX) ────────

CREATE TABLE IF NOT EXISTS public.seller_commercial_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.workspace_members(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  seller_code TEXT,
  allowed_catalog_ids UUID[],
  allowed_price_table_ids UUID[],
  default_price_table_id UUID REFERENCES public.price_tables(id) ON DELETE SET NULL,
  allowed_channel_keys TEXT[] NOT NULL DEFAULT ARRAY['seller', 'proposal_crm', 'whatsapp', 'pdv']::TEXT[],
  allowed_payment_methods TEXT[],
  min_order_cents_by_method JSONB NOT NULL DEFAULT '{}'::JSONB,
  max_discount_bps INTEGER NOT NULL DEFAULT 0 CHECK (max_discount_bps >= 0 AND max_discount_bps <= 5000),
  max_markup_bps INTEGER NOT NULL DEFAULT 0 CHECK (max_markup_bps >= 0 AND max_markup_bps <= 5000),
  allow_price_override BOOLEAN NOT NULL DEFAULT FALSE,
  allow_installment_override BOOLEAN NOT NULL DEFAULT FALSE,
  require_manager_approval_above_limit BOOLEAN NOT NULL DEFAULT TRUE,
  flex_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  flex_balance_cents BIGINT NOT NULL DEFAULT 0,
  flex_max_negative_cents BIGINT NOT NULL DEFAULT 0 CHECK (flex_max_negative_cents >= 0),
  can_sell_internal_groups BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_seller_commercial_profiles_member UNIQUE (store_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_seller_commercial_profiles_store_profile
  ON public.seller_commercial_profiles(store_id, profile_id, is_active);

CREATE TABLE IF NOT EXISTS public.store_catalog_sellers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  catalog_id UUID NOT NULL REFERENCES public.store_catalogs(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.workspace_members(id) ON DELETE CASCADE,
  price_table_id UUID REFERENCES public.price_tables(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_store_catalog_sellers UNIQUE (catalog_id, member_id)
);

CREATE TABLE IF NOT EXISTS public.seller_flex_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  seller_profile_id UUID NOT NULL REFERENCES public.seller_commercial_profiles(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('credit_above_table', 'debit_discount', 'manager_adjustment', 'reversal')),
  amount_cents BIGINT NOT NULL,
  balance_after_cents BIGINT NOT NULL,
  reason TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_seller_flex_ledger_idempotency
  ON public.seller_flex_ledger(store_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_seller_flex_ledger_profile
  ON public.seller_flex_ledger(seller_profile_id, created_at DESC);

-- ── 7. SNAPSHOT ANALITICO DRE E TRANCHES DE PAGAMENTO POR ITEM (DECISAO 2) ───

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS catalog_id UUID REFERENCES public.store_catalogs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS channel_key TEXT,
  ADD COLUMN IF NOT EXISTS seller_member_id UUID REFERENCES public.workspace_members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS price_table_id UUID REFERENCES public.price_tables(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS downpayment_required_cents INTEGER NOT NULL DEFAULT 0 CHECK (downpayment_required_cents >= 0),
  ADD COLUMN IF NOT EXISTS downpayment_paid_cents INTEGER NOT NULL DEFAULT 0 CHECK (downpayment_paid_cents >= 0),
  ADD COLUMN IF NOT EXISTS balance_due_cents INTEGER NOT NULL DEFAULT 0 CHECK (balance_due_cents >= 0),
  ADD COLUMN IF NOT EXISTS commercial_resolution_snapshot JSONB;

CREATE INDEX IF NOT EXISTS idx_orders_store_catalog_channel
  ON public.orders(store_id, catalog_id, channel_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_store_seller
  ON public.orders(store_id, seller_member_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.order_payment_tranches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  tranche_key TEXT NOT NULL,
  tranche_type TEXT NOT NULL CHECK (tranche_type IN ('downpayment', 'full', 'balance', 'installment_plan')),
  label TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  paid_cents INTEGER NOT NULL DEFAULT 0 CHECK (paid_cents >= 0),
  allowed_payment_methods TEXT[] NOT NULL DEFAULT ARRAY['pix', 'credit_card']::TEXT[],
  selected_payment_method TEXT,
  installments INTEGER NOT NULL DEFAULT 1 CHECK (installments >= 1 AND installments <= 36),
  max_installments INTEGER NOT NULL DEFAULT 1 CHECK (max_installments >= 1 AND max_installments <= 36),
  interest_free_installments INTEGER NOT NULL DEFAULT 1 CHECK (interest_free_installments >= 0 AND interest_free_installments <= 36),
  monthly_interest_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (monthly_interest_rate_bps >= 0),
  due_date TIMESTAMPTZ,
  item_breakdown JSONB NOT NULL DEFAULT '[]'::JSONB,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'partially_paid', 'cancelled', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_order_payment_tranches_key UNIQUE (order_id, tranche_key)
);

CREATE INDEX IF NOT EXISTS idx_order_payment_tranches_order
  ON public.order_payment_tranches(order_id, status);

-- ── 8. RLS DENY-BY-DEFAULT EM TODAS AS NOVAS TABELAS ─────────────────────────

ALTER TABLE public.store_catalogs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_catalog_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.option_value_price_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_combo_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_combo_slot_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_table_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_table_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_commercial_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_catalog_sellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_flex_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_payment_tranches ENABLE ROW LEVEL SECURITY;

-- store_catalogs
DROP POLICY IF EXISTS "store_catalogs_public_active_read" ON public.store_catalogs;
CREATE POLICY "store_catalogs_public_active_read" ON public.store_catalogs
  FOR SELECT USING (
    (status = 'active' AND catalog_type NOT IN ('pos_internal', 'b2b_book'))
    OR public.is_store_staff(store_id)
  );

DROP POLICY IF EXISTS "store_catalogs_staff_manage" ON public.store_catalogs;
CREATE POLICY "store_catalogs_staff_manage" ON public.store_catalogs
  FOR ALL TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

-- store_catalog_categories
DROP POLICY IF EXISTS "store_catalog_categories_public_read" ON public.store_catalog_categories;
CREATE POLICY "store_catalog_categories_public_read" ON public.store_catalog_categories
  FOR SELECT USING (
    (
      is_active = TRUE
      AND EXISTS (
        SELECT 1 FROM public.store_catalogs c
        WHERE c.id = store_catalog_categories.catalog_id
          AND c.status = 'active'
          AND c.catalog_type NOT IN ('pos_internal', 'b2b_book')
      )
    )
    OR public.is_store_staff(store_id)
  );

DROP POLICY IF EXISTS "store_catalog_categories_staff_manage" ON public.store_catalog_categories;
CREATE POLICY "store_catalog_categories_staff_manage" ON public.store_catalog_categories
  FOR ALL TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

-- store_catalog_items
DROP POLICY IF EXISTS "store_catalog_items_public_read" ON public.store_catalog_items;
CREATE POLICY "store_catalog_items_public_read" ON public.store_catalog_items
  FOR SELECT USING (
    (
      is_available = TRUE
      AND EXISTS (
        SELECT 1 FROM public.store_catalogs c
        WHERE c.id = store_catalog_items.catalog_id
          AND c.status = 'active'
          AND c.catalog_type NOT IN ('pos_internal', 'b2b_book')
      )
    )
    OR public.is_store_staff(store_id)
  );

DROP POLICY IF EXISTS "store_catalog_items_staff_manage" ON public.store_catalog_items;
CREATE POLICY "store_catalog_items_staff_manage" ON public.store_catalog_items
  FOR ALL TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

-- option_value_price_overrides
DROP POLICY IF EXISTS "option_value_price_overrides_staff_manage" ON public.option_value_price_overrides;
CREATE POLICY "option_value_price_overrides_staff_manage" ON public.option_value_price_overrides
  FOR ALL TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

-- product_combo_slots & items
DROP POLICY IF EXISTS "product_combo_slots_public_read" ON public.product_combo_slots;
CREATE POLICY "product_combo_slots_public_read" ON public.product_combo_slots
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_combo_slots.parent_product_id
        AND (p.status = 'published' OR public.is_store_staff(product_combo_slots.store_id))
    )
  );

DROP POLICY IF EXISTS "product_combo_slots_staff_manage" ON public.product_combo_slots;
CREATE POLICY "product_combo_slots_staff_manage" ON public.product_combo_slots
  FOR ALL TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

DROP POLICY IF EXISTS "product_combo_slot_items_public_read" ON public.product_combo_slot_items;
CREATE POLICY "product_combo_slot_items_public_read" ON public.product_combo_slot_items
  FOR SELECT USING (is_active = TRUE OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "product_combo_slot_items_staff_manage" ON public.product_combo_slot_items;
CREATE POLICY "product_combo_slot_items_staff_manage" ON public.product_combo_slot_items
  FOR ALL TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

-- price_table_bindings & tiers (staff only — zero leak of B2B pricing rules)
DROP POLICY IF EXISTS "price_table_bindings_staff_manage" ON public.price_table_bindings;
CREATE POLICY "price_table_bindings_staff_manage" ON public.price_table_bindings
  FOR ALL TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

DROP POLICY IF EXISTS "price_table_tiers_staff_manage" ON public.price_table_tiers;
CREATE POLICY "price_table_tiers_staff_manage" ON public.price_table_tiers
  FOR ALL TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

-- seller_commercial_profiles, store_catalog_sellers, seller_flex_ledger (staff / self read)
DROP POLICY IF EXISTS "seller_commercial_profiles_select" ON public.seller_commercial_profiles;
CREATE POLICY "seller_commercial_profiles_select" ON public.seller_commercial_profiles
  FOR SELECT TO authenticated
  USING (profile_id = auth.uid() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS "seller_commercial_profiles_staff_write" ON public.seller_commercial_profiles;
CREATE POLICY "seller_commercial_profiles_staff_write" ON public.seller_commercial_profiles
  FOR ALL TO authenticated
  USING (public.is_agency_store_manager(store_id))
  WITH CHECK (public.is_agency_store_manager(store_id));

DROP POLICY IF EXISTS "store_catalog_sellers_select" ON public.store_catalog_sellers;
CREATE POLICY "store_catalog_sellers_select" ON public.store_catalog_sellers
  FOR SELECT TO authenticated
  USING (public.is_store_staff(store_id));

DROP POLICY IF EXISTS "store_catalog_sellers_manager_write" ON public.store_catalog_sellers;
CREATE POLICY "store_catalog_sellers_manager_write" ON public.store_catalog_sellers
  FOR ALL TO authenticated
  USING (public.is_agency_store_manager(store_id))
  WITH CHECK (public.is_agency_store_manager(store_id));

DROP POLICY IF EXISTS "seller_flex_ledger_select" ON public.seller_flex_ledger;
CREATE POLICY "seller_flex_ledger_select" ON public.seller_flex_ledger
  FOR SELECT TO authenticated
  USING (
    public.is_agency_store_manager(store_id)
    OR EXISTS (
      SELECT 1 FROM public.seller_commercial_profiles scp
      WHERE scp.id = seller_flex_ledger.seller_profile_id
        AND scp.profile_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "seller_flex_ledger_manager_insert" ON public.seller_flex_ledger;
CREATE POLICY "seller_flex_ledger_manager_insert" ON public.seller_flex_ledger
  FOR INSERT TO authenticated
  WITH CHECK (public.is_agency_store_manager(store_id));

-- order_payment_tranches (customer sees own order; staff sees store orders)
DROP POLICY IF EXISTS "order_payment_tranches_select" ON public.order_payment_tranches;
CREATE POLICY "order_payment_tranches_select" ON public.order_payment_tranches
  FOR SELECT TO authenticated
  USING (
    public.is_store_staff(store_id)
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_payment_tranches.order_id
        AND o.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "order_payment_tranches_staff_write" ON public.order_payment_tranches;
CREATE POLICY "order_payment_tranches_staff_write" ON public.order_payment_tranches
  FOR ALL TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

-- ── 9. BACKFILL AUTOMATICO DO CATALOGO PADRAO PARA TODAS AS LOJAS ────────────

INSERT INTO public.store_catalogs (store_id, name, slug, catalog_type, description, is_default, status, sort_order)
SELECT
  s.id,
  'Catálogo Padrão',
  'padrao',
  'catalog',
  'Catálogo principal sincronizado automaticamente no modo simples.',
  TRUE,
  'active',
  0
FROM public.stores s
WHERE NOT EXISTS (
  SELECT 1 FROM public.store_catalogs c WHERE c.store_id = s.id AND c.is_default = TRUE
)
ON CONFLICT (store_id, slug) DO NOTHING;

INSERT INTO public.store_catalog_categories (catalog_id, store_id, category_id, sort_order, is_active)
SELECT
  sc.id,
  cat.store_id,
  cat.id,
  COALESCE(cat.sort_order, 0),
  TRUE
FROM public.categories cat
JOIN public.store_catalogs sc ON sc.store_id = cat.store_id AND sc.is_default = TRUE
ON CONFLICT (catalog_id, category_id) DO NOTHING;

INSERT INTO public.store_catalog_items (catalog_id, store_id, product_id, is_available, sort_order)
SELECT
  sc.id,
  p.store_id,
  p.id,
  (p.status = 'published'),
  0
FROM public.products p
JOIN public.store_catalogs sc ON sc.store_id = p.store_id AND sc.is_default = TRUE
ON CONFLICT (catalog_id, product_id) DO NOTHING;

-- ── 10. RPC ATOMICO ZERO-TRUST & IDEMPOTENTE (`process_omnichannel_checkout_v3`)

CREATE OR REPLACE FUNCTION public.process_omnichannel_checkout_v3(
  p_store_id UUID,
  p_idempotency_key TEXT,
  p_catalog_id UUID,
  p_channel_key TEXT,
  p_seller_member_id UUID,
  p_price_table_id UUID,
  p_customer_id UUID,
  p_customer_snapshot JSONB,
  p_shipping_method TEXT,
  p_shipping_address JSONB,
  p_shipping_cents INTEGER,
  p_subtotal_cents INTEGER,
  p_discount_cents INTEGER,
  p_total_cents INTEGER,
  p_downpayment_required_cents INTEGER,
  p_balance_due_cents INTEGER,
  p_items_snapshot JSONB,
  p_payment_tranches JSONB,
  p_commercial_snapshot JSONB,
  p_stock_deductions JSONB DEFAULT '[]'::JSONB,
  p_flex_delta_cents BIGINT DEFAULT 0,
  p_seller_profile_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_order RECORD;
  v_order_id UUID;
  v_order_public_token TEXT;
  v_order_number TEXT;
  v_deduction JSONB;
  v_tranche JSONB;
  v_variant_id UUID;
  v_supply_id UUID;
  v_qty NUMERIC;
  v_stock_on_hand INTEGER;
  v_allow_backorder BOOLEAN;
  v_new_flex_balance BIGINT;
  v_flex_max_negative BIGINT;
BEGIN
  IF p_store_id IS NULL OR p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'store_id e idempotency_key sao obrigatorios.';
  END IF;

  -- Lock transacional por (store_id, idempotency_key)
  PERFORM pg_advisory_xact_lock(hashtext(p_store_id::TEXT || ':' || trim(p_idempotency_key)));

  -- Checagem idempotente
  SELECT id, public_token, order_number, total_cents, downpayment_required_cents, balance_due_cents
  INTO v_existing_order
  FROM public.orders
  WHERE store_id = p_store_id
    AND (commercial_resolution_snapshot->>'idempotency_key') = trim(p_idempotency_key)
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'success',
      'orderId', v_existing_order.id,
      'orderToken', v_existing_order.public_token,
      'orderNumber', v_existing_order.order_number,
      'totalCents', v_existing_order.total_cents,
      'downpaymentRequiredCents', v_existing_order.downpayment_required_cents,
      'balanceDueCents', v_existing_order.balance_due_cents,
      'is_idempotent_replay', TRUE
    );
  END IF;

  -- Baixa atomica de estoque (variantes fisicas e kits/combos)
  FOR v_deduction IN SELECT * FROM jsonb_array_elements(COALESCE(p_stock_deductions, '[]'::JSONB))
  LOOP
    v_variant_id := NULLIF(v_deduction->>'variant_id', '')::UUID;
    v_supply_id := NULLIF(v_deduction->>'supply_id', '')::UUID;
    v_qty := GREATEST(0, COALESCE((v_deduction->>'qty')::NUMERIC, 0));

    IF v_variant_id IS NOT NULL AND v_qty > 0 THEN
      SELECT stock_on_hand, allow_backorder
      INTO v_stock_on_hand, v_allow_backorder
      FROM public.product_variants
      WHERE id = v_variant_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Variante nao encontrada para baixa de estoque: %', v_variant_id;
      END IF;

      IF COALESCE(v_stock_on_hand, 0) < v_qty AND NOT COALESCE(v_allow_backorder, FALSE) THEN
        RAISE EXCEPTION 'Estoque insuficiente para a variante % (disponivel: %, solicitado: %).',
          v_variant_id, COALESCE(v_stock_on_hand, 0), v_qty;
      END IF;

      UPDATE public.product_variants
      SET stock_on_hand = GREATEST(0, COALESCE(stock_on_hand, 0) - v_qty::INTEGER),
          updated_at = NOW()
      WHERE id = v_variant_id;
    END IF;

    IF v_supply_id IS NOT NULL AND v_qty > 0 THEN
      UPDATE public.supplies
      SET current_stock = GREATEST(0, COALESCE(current_stock, 0) - v_qty),
          updated_at = NOW()
      WHERE id = v_supply_id AND store_id = p_store_id;
    END IF;
  END LOOP;

  -- Criacao do pedido com snapshot analitico completo
  INSERT INTO public.orders (
    store_id,
    customer_id,
    status,
    items_snapshot,
    subtotal_cents,
    shipping_cents,
    discount_cents,
    total_cents,
    shipping_method,
    shipping_address,
    customer_snapshot,
    origin_channel,
    channel_key,
    catalog_id,
    seller_member_id,
    price_table_id,
    downpayment_required_cents,
    downpayment_paid_cents,
    balance_due_cents,
    commercial_resolution_snapshot
  ) VALUES (
    p_store_id,
    p_customer_id,
    'awaiting_payment',
    COALESCE(p_items_snapshot, '[]'::JSONB),
    GREATEST(0, COALESCE(p_subtotal_cents, 0)),
    GREATEST(0, COALESCE(p_shipping_cents, 0)),
    GREATEST(0, COALESCE(p_discount_cents, 0)),
    GREATEST(0, COALESCE(p_total_cents, 0)),
    COALESCE(p_shipping_method, 'pickup'),
    p_shipping_address,
    COALESCE(p_customer_snapshot, '{}'::JSONB),
    COALESCE(p_channel_key, 'online_store'),
    COALESCE(p_channel_key, 'online_store'),
    p_catalog_id,
    p_seller_member_id,
    p_price_table_id,
    GREATEST(0, COALESCE(p_downpayment_required_cents, 0)),
    0,
    GREATEST(0, COALESCE(p_balance_due_cents, 0)),
    COALESCE(p_commercial_snapshot, '{}'::JSONB) || jsonb_build_object('idempotency_key', trim(p_idempotency_key))
  )
  RETURNING id, public_token, order_number
  INTO v_order_id, v_order_public_token, v_order_number;

  -- Persistencia das tranches de pagamento por regra individual (ZERO sobrescrita!)
  FOR v_tranche IN SELECT * FROM jsonb_array_elements(COALESCE(p_payment_tranches, '[]'::JSONB))
  LOOP
    INSERT INTO public.order_payment_tranches (
      store_id,
      order_id,
      tranche_key,
      tranche_type,
      label,
      amount_cents,
      allowed_payment_methods,
      selected_payment_method,
      installments,
      max_installments,
      interest_free_installments,
      monthly_interest_rate_bps,
      due_date,
      item_breakdown,
      status
    ) VALUES (
      p_store_id,
      v_order_id,
      COALESCE(v_tranche->>'tranche_key', gen_random_uuid()::TEXT),
      COALESCE(v_tranche->>'tranche_type', 'full'),
      COALESCE(v_tranche->>'label', 'Pagamento'),
      GREATEST(0, COALESCE((v_tranche->>'amount_cents')::INTEGER, 0)),
      COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(v_tranche->'allowed_payment_methods')),
        ARRAY['pix', 'credit_card']::TEXT[]
      ),
      NULLIF(v_tranche->>'selected_payment_method', ''),
      GREATEST(1, LEAST(36, COALESCE((v_tranche->>'installments')::INTEGER, 1))),
      GREATEST(1, LEAST(36, COALESCE((v_tranche->>'max_installments')::INTEGER, 1))),
      GREATEST(0, LEAST(36, COALESCE((v_tranche->>'interest_free_installments')::INTEGER, 1))),
      GREATEST(0, COALESCE((v_tranche->>'monthly_interest_rate_bps')::INTEGER, 0)),
      NULLIF(v_tranche->>'due_date', '')::TIMESTAMPTZ,
      COALESCE(v_tranche->'item_breakdown', '[]'::JSONB),
      'pending'
    );
  END LOOP;

  -- Atualizacao atomica do Saldo Flex do Vendedor (Mercos)
  IF p_seller_profile_id IS NOT NULL AND COALESCE(p_flex_delta_cents, 0) <> 0 THEN
    SELECT flex_balance_cents, flex_max_negative_cents
    INTO v_new_flex_balance, v_flex_max_negative
    FROM public.seller_commercial_profiles
    WHERE id = p_seller_profile_id AND store_id = p_store_id
    FOR UPDATE;

    IF FOUND THEN
      v_new_flex_balance := v_new_flex_balance + p_flex_delta_cents;
      IF v_new_flex_balance < (0 - COALESCE(v_flex_max_negative, 0)) THEN
        RAISE EXCEPTION 'Saldo Flex insuficiente para conceder este desconto (saldo projetado: %).', v_new_flex_balance;
      END IF;

      UPDATE public.seller_commercial_profiles
      SET flex_balance_cents = v_new_flex_balance,
          updated_at = NOW()
      WHERE id = p_seller_profile_id;

      INSERT INTO public.seller_flex_ledger (
        store_id,
        seller_profile_id,
        order_id,
        entry_type,
        amount_cents,
        balance_after_cents,
        reason,
        idempotency_key
      ) VALUES (
        p_store_id,
        p_seller_profile_id,
        v_order_id,
        CASE WHEN p_flex_delta_cents > 0 THEN 'credit_above_table' ELSE 'debit_discount' END,
        p_flex_delta_cents,
        v_new_flex_balance,
        CASE WHEN p_flex_delta_cents > 0 THEN 'Venda acima da tabela (credito flex)' ELSE 'Desconto concedido no pedido (debito flex)' END,
        'order:' || trim(p_idempotency_key)
      )
      ON CONFLICT (store_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'status', 'success',
    'orderId', v_order_id,
    'orderToken', v_order_public_token,
    'orderNumber', v_order_number,
    'totalCents', GREATEST(0, COALESCE(p_total_cents, 0)),
    'downpaymentRequiredCents', GREATEST(0, COALESCE(p_downpayment_required_cents, 0)),
    'balanceDueCents', GREATEST(0, COALESCE(p_balance_due_cents, 0)),
    'is_idempotent_replay', FALSE
  );
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
