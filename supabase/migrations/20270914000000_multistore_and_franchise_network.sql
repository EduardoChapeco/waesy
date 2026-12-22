-- ============================================================================
-- Waesy — Migration 20270913000000: Multi-Store (Rede Própria), Multi-Vitrine
-- no App Oficial, Estoque/Equipe por Unidade, Franqueadora Zero-Trust &
-- Cancelamento Parcial Atômico de Pedidos
-- ============================================================================
-- Regras Invioláveis:
--  - 100% aditiva e idempotente (zero quebra para tenants de loja única).
--  - ENABLE + FORCE ROW LEVEL SECURITY em toda tabela nova.
--  - Isolamento estrito entre franqueados; franqueadora acessa apenas agregados
--    via RPC SECURITY DEFINER com consentimento explícito em franchise_units.
-- ============================================================================

-- ── 1. Evolução de organizations (Rede / Marca Controladora) ────────────────
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS network_mode TEXT NOT NULL DEFAULT 'single'
    CHECK (network_mode IN ('single', 'multi_store', 'franchise_network')),
  ADD COLUMN IF NOT EXISTS brand_slug TEXT,
  ADD COLUMN IF NOT EXISTS primary_store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS settings JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_brand_slug_unique
  ON public.organizations (brand_slug)
  WHERE brand_slug IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'org_manager'
    CHECK (role IN ('org_owner', 'org_admin', 'org_manager', 'org_finance', 'org_analyst')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, profile_id)
);

ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "org_members_self_read" ON public.organization_members;
CREATE POLICY "org_members_self_read"
  ON public.organization_members FOR SELECT
  TO authenticated
  USING (profile_id = auth.uid() OR public.is_platform_admin());

-- ── 2. Unificação & Enriquecimento de store_locations (Unidade / Filial) ────
ALTER TABLE public.store_locations
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS inventory_location_id UUID REFERENCES public.inventory_locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cnpj TEXT,
  ADD COLUMN IF NOT EXISTS manager_name TEXT,
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS cover_url TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS contact_phones JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS whatsapp_number TEXT,
  ADD COLUMN IF NOT EXISTS min_order_cents INTEGER NOT NULL DEFAULT 0 CHECK (min_order_cents >= 0),
  ADD COLUMN IF NOT EXISTS operational_status TEXT NOT NULL DEFAULT 'online'
    CHECK (operational_status IN ('online', 'paused', 'closed', 'inactive')),
  ADD COLUMN IF NOT EXISTS emergency_pause_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS auto_accept_orders BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_print_orders BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS prep_time_override_minutes INTEGER CHECK (prep_time_override_minutes IS NULL OR prep_time_override_minutes BETWEEN 0 AND 360),
  ADD COLUMN IF NOT EXISTS delivery_radius_km NUMERIC DEFAULT 10,
  ADD COLUMN IF NOT EXISTS expose_in_brand_app BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS app_profile_config JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_locations_store_slug_unique
  ON public.store_locations (store_id, slug)
  WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_store_locations_inventory_loc
  ON public.store_locations (inventory_location_id)
  WHERE inventory_location_id IS NOT NULL;

-- Backfill idempotente: garante 1 store_location Matriz vinculada ao inventory_location default
INSERT INTO public.store_locations (
  store_id, label, slug, is_primary, city, state, street, zipcode,
  whatsapp_number, logo_url, cover_url, inventory_location_id, is_active
)
SELECT
  s.id,
  COALESCE(NULLIF(trim(s.name), ''), 'Matriz'),
  'matriz',
  true,
  COALESCE(NULLIF(trim(s.city), ''), 'Cidade'),
  COALESCE(NULLIF(trim(s.state), ''), 'SC'),
  s.address,
  s.zip_code,
  s.phone,
  s.logo_url,
  s.banner_url,
  (SELECT il.id FROM public.inventory_locations il WHERE il.store_id = s.id ORDER BY il.is_default DESC, il.created_at ASC LIMIT 1),
  true
FROM public.stores s
WHERE NOT EXISTS (
  SELECT 1 FROM public.store_locations sl WHERE sl.store_id = s.id
)
ON CONFLICT DO NOTHING;

-- Vincula store_locations existentes que ainda não possuem inventory_location_id
UPDATE public.store_locations sl
SET inventory_location_id = (
  SELECT il.id
  FROM public.inventory_locations il
  WHERE il.store_id = sl.store_id
  ORDER BY il.is_default DESC, il.created_at ASC
  LIMIT 1
)
WHERE sl.inventory_location_id IS NULL;

-- Preenche slug determinístico para store_locations existentes sem slug
UPDATE public.store_locations
SET slug = COALESCE(
  NULLIF(regexp_replace(lower(trim(label)), '[^a-z0-9]+', '-', 'g'), ''),
  'unidade'
) || '-' || substr(id::text, 1, 6)
WHERE slug IS NULL;

-- ── 3. Escopo de Unidade em Equipe, Pedidos, Caixa e Verticais (NULL-safe) ──
ALTER TABLE public.workspace_members
  ADD COLUMN IF NOT EXISTS allowed_location_ids UUID[];

-- Alinha roles canônicas em workspace_members (sem remover nenhum papel existente)
DO $$
DECLARE
  v_constraint TEXT;
BEGIN
  SELECT conname INTO v_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.workspace_members'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%role%';
  IF v_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.workspace_members DROP CONSTRAINT %I', v_constraint);
  END IF;
  ALTER TABLE public.workspace_members
    ADD CONSTRAINT workspace_members_role_check
    CHECK (role IN (
      'owner','admin','manager','seller','cashier','finance','accounting',
      'rh','operations','kitchen','cook','waiter','content','stock','support','driver','customer'
    ));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES public.store_locations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_store_location_created
  ON public.orders (store_id, location_id, created_at DESC);

ALTER TABLE public.cash_registers
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES public.store_locations(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF to_regclass('public.booking_appointments') IS NOT NULL THEN
    ALTER TABLE public.booking_appointments
      ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES public.store_locations(id) ON DELETE SET NULL;
  END IF;
  IF to_regclass('public.service_orders') IS NOT NULL THEN
    ALTER TABLE public.service_orders
      ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES public.store_locations(id) ON DELETE SET NULL;
  END IF;
  IF to_regclass('public.travel_quotes') IS NOT NULL THEN
    ALTER TABLE public.travel_quotes
      ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES public.store_locations(id) ON DELETE SET NULL;
  END IF;
  IF to_regclass('public.travel_sales') IS NOT NULL THEN
    ALTER TABLE public.travel_sales
      ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES public.store_locations(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ── 4. Overrides de Catálogo & Disponibilidade por Unidade ──────────────────
CREATE TABLE IF NOT EXISTS public.location_product_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES public.store_locations(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE CASCADE,
  is_available BOOLEAN NOT NULL DEFAULT true,
  paused_until TIMESTAMPTZ,
  price_override_cents INTEGER CHECK (price_override_cents IS NULL OR price_override_cents >= 0),
  prep_time_minutes INTEGER CHECK (prep_time_minutes IS NULL OR prep_time_minutes BETWEEN 0 AND 360),
  availability_schedule JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_loc_prod_override_variant
  ON public.location_product_overrides (location_id, product_id, variant_id)
  WHERE variant_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_loc_prod_override_simple
  ON public.location_product_overrides (location_id, product_id)
  WHERE variant_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_loc_prod_override_store_loc
  ON public.location_product_overrides (store_id, location_id);

ALTER TABLE public.location_product_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_product_overrides FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "loc_prod_overrides_public_read" ON public.location_product_overrides;
CREATE POLICY "loc_prod_overrides_public_read"
  ON public.location_product_overrides FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "loc_prod_overrides_staff_all" ON public.location_product_overrides;
CREATE POLICY "loc_prod_overrides_staff_all"
  ON public.location_product_overrides FOR ALL
  TO authenticated
  USING (public.is_store_staff(store_id))
  WITH CHECK (public.is_store_staff(store_id));

-- ── 5. Camada de Franqueadora (Franchise Network Zero-Trust) ────────────────
CREATE TABLE IF NOT EXISTS public.franchise_networks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  master_catalog_store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  app_slug TEXT,
  default_royalty_pct NUMERIC(5,2) NOT NULL DEFAULT 5.00 CHECK (default_royalty_pct BETWEEN 0 AND 100),
  default_marketing_fund_pct NUMERIC(5,2) NOT NULL DEFAULT 2.00 CHECK (default_marketing_fund_pct BETWEEN 0 AND 100),
  catalog_governance_mode TEXT NOT NULL DEFAULT 'price_band'
    CHECK (catalog_governance_mode IN ('locked', 'price_band', 'flexible')),
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.franchise_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network_id UUID NOT NULL REFERENCES public.franchise_networks(id) ON DELETE CASCADE,
  store_id UUID NOT NULL UNIQUE REFERENCES public.stores(id) ON DELETE CASCADE,
  unit_code TEXT NOT NULL,
  brand_label TEXT,
  territory_city TEXT,
  territory_state TEXT,
  franchisee_legal_name TEXT,
  franchisee_cnpj TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('onboarding', 'active', 'suspended', 'terminated')),
  royalty_pct_override NUMERIC(5,2) CHECK (royalty_pct_override IS NULL OR royalty_pct_override BETWEEN 0 AND 100),
  marketing_fund_pct_override NUMERIC(5,2) CHECK (marketing_fund_pct_override IS NULL OR marketing_fund_pct_override BETWEEN 0 AND 100),
  data_sharing_consent_at TIMESTAMPTZ,
  expose_in_network_app BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (network_id, unit_code)
);

CREATE TABLE IF NOT EXISTS public.franchise_network_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network_id UUID NOT NULL REFERENCES public.franchise_networks(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'regional_manager'
    CHECK (role IN ('franchisor_owner', 'franchisor_admin', 'regional_manager', 'auditor', 'support')),
  allowed_states TEXT[],
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (network_id, profile_id)
);

ALTER TABLE public.franchise_networks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_networks FORCE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_units FORCE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_network_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_network_members FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "franchise_network_members_self_read" ON public.franchise_network_members;
CREATE POLICY "franchise_network_members_self_read"
  ON public.franchise_network_members FOR SELECT
  TO authenticated
  USING (profile_id = auth.uid() OR public.is_platform_admin());

DROP POLICY IF EXISTS "franchise_networks_member_read" ON public.franchise_networks;
CREATE POLICY "franchise_networks_member_read"
  ON public.franchise_networks FOR SELECT
  TO authenticated
  USING (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM public.franchise_network_members fnm
      WHERE fnm.network_id = franchise_networks.id
        AND fnm.profile_id = auth.uid()
        AND fnm.is_active = true
    )
  );

DROP POLICY IF EXISTS "franchise_units_scoped_read" ON public.franchise_units;
CREATE POLICY "franchise_units_scoped_read"
  ON public.franchise_units FOR SELECT
  TO authenticated
  USING (
    public.is_platform_admin()
    OR public.is_store_staff(store_id)
    OR EXISTS (
      SELECT 1 FROM public.franchise_network_members fnm
      WHERE fnm.network_id = franchise_units.network_id
        AND fnm.profile_id = auth.uid()
        AND fnm.is_active = true
    )
  );

-- ── 6. RPCs Zero-Trust da Franqueadora (Agregados Sem Vazamento de PII) ─────
CREATE OR REPLACE FUNCTION public.get_franchise_network_overview(
  p_network_id UUID,
  p_from TIMESTAMPTZ,
  p_to TIMESTAMPTZ
)
RETURNS TABLE (
  total_units BIGINT,
  active_units BIGINT,
  consented_units BIGINT,
  paused_units BIGINT,
  gross_revenue_cents BIGINT,
  orders_count BIGINT,
  cancelled_count BIGINT,
  cancelled_loss_cents BIGINT,
  estimated_royalties_cents BIGINT,
  estimated_marketing_fund_cents BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_default_royalty NUMERIC;
  v_default_mkt NUMERIC;
BEGIN
  SELECT fn.default_royalty_pct, fn.default_marketing_fund_pct
  INTO v_default_royalty, v_default_mkt
  FROM public.franchise_networks fn
  WHERE fn.id = p_network_id;

  RETURN QUERY
  WITH unit_base AS (
    SELECT
      fu.id AS unit_id,
      fu.store_id,
      fu.status,
      fu.data_sharing_consent_at,
      COALESCE(fu.royalty_pct_override, v_default_royalty, 0) AS royalty_pct,
      COALESCE(fu.marketing_fund_pct_override, v_default_mkt, 0) AS mkt_pct,
      s.settings
    FROM public.franchise_units fu
    JOIN public.stores s ON s.id = fu.store_id
    WHERE fu.network_id = p_network_id
  ),
  order_agg AS (
    SELECT
      o.store_id,
      COALESCE(SUM(CASE WHEN o.status IN ('paid','completed','delivered','shipped') THEN o.total_cents ELSE 0 END), 0)::BIGINT AS rev_cents,
      COUNT(*) FILTER (WHERE o.status NOT IN ('cancelled','payment_failed'))::BIGINT AS valid_orders,
      COUNT(*) FILTER (WHERE o.status IN ('cancelled','payment_failed'))::BIGINT AS canc_orders,
      COALESCE(SUM(CASE WHEN o.status IN ('cancelled','payment_failed') THEN o.total_cents ELSE 0 END), 0)::BIGINT AS canc_loss
    FROM public.orders o
    JOIN unit_base ub ON ub.store_id = o.store_id
    WHERE ub.status = 'active'
      AND ub.data_sharing_consent_at IS NOT NULL
      AND o.created_at >= p_from
      AND o.created_at <= p_to
    GROUP BY o.store_id
  )
  SELECT
    COUNT(ub.unit_id)::BIGINT AS total_units,
    COUNT(ub.unit_id) FILTER (WHERE ub.status = 'active')::BIGINT AS active_units,
    COUNT(ub.unit_id) FILTER (WHERE ub.status = 'active' AND ub.data_sharing_consent_at IS NOT NULL)::BIGINT AS consented_units,
    COUNT(ub.unit_id) FILTER (
      WHERE ub.status != 'active'
         OR (
           (ub.settings->>'emergency_pause_until') IS NOT NULL
           AND (ub.settings->>'emergency_pause_until')::timestamptz > now()
         )
    )::BIGINT AS paused_units,
    COALESCE(SUM(oa.rev_cents), 0)::BIGINT AS gross_revenue_cents,
    COALESCE(SUM(oa.valid_orders), 0)::BIGINT AS orders_count,
    COALESCE(SUM(oa.canc_orders), 0)::BIGINT AS cancelled_count,
    COALESCE(SUM(oa.canc_loss), 0)::BIGINT AS cancelled_loss_cents,
    COALESCE(SUM(ROUND(COALESCE(oa.rev_cents, 0) * ub.royalty_pct / 100.0)), 0)::BIGINT AS estimated_royalties_cents,
    COALESCE(SUM(ROUND(COALESCE(oa.rev_cents, 0) * ub.mkt_pct / 100.0)), 0)::BIGINT AS estimated_marketing_fund_cents
  FROM unit_base ub
  LEFT JOIN order_agg oa ON oa.store_id = ub.store_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_franchise_network_overview(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_franchise_network_overview(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;

-- ── 7. RPC Atômica: Cancelamento Parcial de Itens em Falta ──────────────────
CREATE OR REPLACE FUNCTION public.partial_cancel_order_items(
  p_order_id UUID,
  p_store_id UUID,
  p_order_item_ids UUID[],
  p_reason TEXT,
  p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_removed_cents BIGINT := 0;
  v_remaining_count INTEGER := 0;
  v_item RECORD;
  v_new_subtotal BIGINT;
  v_new_total BIGINT;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND store_id = p_store_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado para esta loja.';
  END IF;

  IF v_order.status IN ('cancelled', 'refunded', 'delivered', 'completed') THEN
    RAISE EXCEPTION 'Pedido no status % não permite cancelamento parcial.', v_order.status;
  END IF;

  FOR v_item IN
    SELECT id, variant_id, qty, total_cents, product_title
    FROM public.order_items
    WHERE order_id = p_order_id
      AND id = ANY(p_order_item_ids)
  LOOP
    v_removed_cents := v_removed_cents + COALESCE(v_item.total_cents, 0);

    -- Estorna estoque da variante se existir
    IF v_item.variant_id IS NOT NULL AND COALESCE(v_item.qty, 0) > 0 THEN
      UPDATE public.product_variants
      SET stock_on_hand = stock_on_hand + v_item.qty,
          updated_at = now()
      WHERE id = v_item.variant_id;

      IF v_order.location_id IS NOT NULL THEN
        UPDATE public.product_location_inventories pli
        SET stock_qty = pli.stock_qty + v_item.qty,
            updated_at = now()
        FROM public.store_locations sl
        WHERE sl.id = v_order.location_id
          AND pli.location_id = sl.inventory_location_id
          AND pli.variant_id = v_item.variant_id;
      END IF;
    END IF;
  END LOOP;

  DELETE FROM public.order_items
  WHERE order_id = p_order_id
    AND id = ANY(p_order_item_ids);

  SELECT COUNT(*)::INTEGER, COALESCE(SUM(total_cents), 0)::BIGINT
  INTO v_remaining_count, v_new_subtotal
  FROM public.order_items
  WHERE order_id = p_order_id;

  IF v_remaining_count = 0 THEN
    -- Se todos os itens foram removidos, cancela atomicamente
    UPDATE public.orders
    SET status = 'cancelled',
        cancelled_at = now(),
        cancellation_reason = COALESCE(p_reason, 'Todos os itens removidos por falta de estoque'),
        updated_at = now()
    WHERE id = p_order_id;

    v_new_total := 0;
  ELSE
    v_new_total := GREATEST(0, v_new_subtotal + COALESCE(v_order.shipping_cents, 0) - COALESCE(v_order.discount_cents, 0));
    UPDATE public.orders
    SET subtotal_cents = v_new_subtotal,
        total_cents = v_new_total,
        updated_at = now()
    WHERE id = p_order_id;
  END IF;

  INSERT INTO public.order_events (
    order_id, store_id, actor_id, actor_type, event_type, from_status, to_status, note, metadata
  ) VALUES (
    p_order_id,
    p_store_id,
    p_actor_id,
    'staff',
    'partial_item_cancellation',
    v_order.status::text,
    CASE WHEN v_remaining_count = 0 THEN 'cancelled' ELSE v_order.status::text END,
    COALESCE(p_reason, 'Itens em falta removidos do pedido'),
    jsonb_build_object(
      'removed_item_ids', p_order_item_ids,
      'removed_cents', v_removed_cents,
      'new_total_cents', v_new_total,
      'remaining_items_count', v_remaining_count
    )
  );

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'removed_cents', v_removed_cents,
    'new_total_cents', v_new_total,
    'remaining_items_count', v_remaining_count,
    'fully_cancelled', (v_remaining_count = 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.partial_cancel_order_items(UUID, UUID, UUID[], TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.partial_cancel_order_items(UUID, UUID, UUID[], TEXT, UUID) TO service_role;

-- ── 8. RPC Zero-Trust: Saúde Operacional por Unidade Franqueada ──────────────
CREATE OR REPLACE FUNCTION public.list_franchise_units_health(
  p_network_id UUID,
  p_from TIMESTAMPTZ DEFAULT (now() - interval '30 days'),
  p_to TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (
  unit_id UUID,
  store_id UUID,
  revenue_cents BIGINT,
  orders_count BIGINT,
  cancelled_count BIGINT,
  cancellation_rate_pct NUMERIC,
  avg_prep_minutes NUMERIC,
  stockout_products_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH consented_units AS (
    SELECT fu.id AS unit_id, fu.store_id
    FROM public.franchise_units fu
    WHERE fu.network_id = p_network_id
      AND fu.status = 'active'
      AND fu.data_sharing_consent_at IS NOT NULL
  ),
  order_stats AS (
    SELECT
      o.store_id,
      COALESCE(SUM(CASE WHEN o.status IN ('paid','completed','delivered','shipped') THEN o.total_cents ELSE 0 END), 0)::BIGINT AS rev_cents,
      COUNT(*) FILTER (WHERE o.status NOT IN ('cancelled','payment_failed'))::BIGINT AS valid_cnt,
      COUNT(*) FILTER (WHERE o.status IN ('cancelled','payment_failed'))::BIGINT AS canc_cnt,
      AVG(
        CASE
          WHEN o.ready_at IS NOT NULL AND COALESCE(o.prep_started_at, o.created_at) IS NOT NULL
          THEN GREATEST(0, EXTRACT(EPOCH FROM (o.ready_at - COALESCE(o.prep_started_at, o.created_at))) / 60.0)
          ELSE NULL
        END
      )::NUMERIC AS avg_prep_mins
    FROM public.orders o
    JOIN consented_units cu ON cu.store_id = o.store_id
    WHERE o.created_at >= p_from
      AND o.created_at <= p_to
    GROUP BY o.store_id
  ),
  rupture_stats AS (
    SELECT
      p.store_id,
      COUNT(DISTINCT p.id)::BIGINT AS out_cnt
    FROM public.products p
    JOIN consented_units cu ON cu.store_id = p.store_id
    LEFT JOIN public.product_variants pv ON pv.product_id = p.id
    WHERE p.status = 'out_of_stock'
       OR (p.status = 'published' AND p.is_physical = true AND COALESCE(pv.stock_on_hand, 0) <= 0)
    GROUP BY p.store_id
  )
  SELECT
    cu.unit_id,
    cu.store_id,
    COALESCE(os.rev_cents, 0)::BIGINT AS revenue_cents,
    COALESCE(os.valid_cnt, 0)::BIGINT AS orders_count,
    COALESCE(os.canc_cnt, 0)::BIGINT AS cancelled_count,
    CASE
      WHEN COALESCE(os.valid_cnt, 0) + COALESCE(os.canc_cnt, 0) > 0
      THEN ROUND((COALESCE(os.canc_cnt, 0)::NUMERIC * 100.0) / (COALESCE(os.valid_cnt, 0) + COALESCE(os.canc_cnt, 0)), 1)
      ELSE 0::NUMERIC
    END AS cancellation_rate_pct,
    ROUND(COALESCE(os.avg_prep_mins, 0), 1) AS avg_prep_minutes,
    COALESCE(rs.out_cnt, 0)::BIGINT AS stockout_products_count
  FROM consented_units cu
  LEFT JOIN order_stats os ON os.store_id = cu.store_id
  LEFT JOIN rupture_stats rs ON rs.store_id = cu.store_id;
END;
$$;

REVOKE ALL ON FUNCTION public.list_franchise_units_health(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_franchise_units_health(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;

-- ── 9. Backfill Idempotente: store_complement_groups -> option_groups ────────
DO $$
DECLARE
  v_grp RECORD;
  v_new_group_id UUID;
  v_opt JSONB;
  v_idx INTEGER;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'store_complement_groups'
  ) THEN
    FOR v_grp IN
      SELECT scg.*
      FROM public.store_complement_groups scg
      WHERE NOT EXISTS (
        SELECT 1 FROM public.option_groups og
        WHERE og.store_id = scg.store_id
          AND lower(og.display_name) = lower(scg.title)
      )
    LOOP
      INSERT INTO public.option_groups (
        store_id, internal_name, display_name, description, selection_type,
        min_selections, max_selections, is_required
      ) VALUES (
        v_grp.store_id,
        v_grp.title,
        v_grp.title,
        v_grp.description,
        CASE WHEN COALESCE(v_grp.max_selection, 1) > 1 THEN 'multiple' ELSE 'single' END,
        COALESCE(v_grp.min_selection, 0),
        GREATEST(1, COALESCE(v_grp.max_selection, 1)),
        COALESCE(v_grp.is_required, false)
      )
      RETURNING id INTO v_new_group_id;

      IF v_grp.options IS NOT NULL AND jsonb_typeof(v_grp.options) = 'array' THEN
        v_idx := 0;
        FOR v_opt IN SELECT value FROM jsonb_array_elements(v_grp.options)
        LOOP
          IF COALESCE(v_opt->>'name', '') <> '' THEN
            INSERT INTO public.option_values (
              group_id, label, price_modifier_cents, is_default, is_active, sort_order
            ) VALUES (
              v_new_group_id,
              v_opt->>'name',
              COALESCE((v_opt->>'price_cents')::INTEGER, 0),
              false,
              COALESCE((v_opt->>'is_active')::BOOLEAN, true),
              v_idx
            );
            v_idx := v_idx + 1;
          END IF;
        END LOOP;
      END IF;
    END LOOP;
  END IF;
END $$;

-- ── 10. Backfill Idempotente: product_modifier_groups -> option_groups ───────
DO $$
DECLARE
  v_mod RECORD;
  v_new_group_id UUID;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'product_modifier_groups'
  ) THEN
    FOR v_mod IN
      SELECT pmg.*, p.store_id
      FROM public.product_modifier_groups pmg
      JOIN public.products p ON p.id = pmg.product_id
      WHERE NOT EXISTS (
        SELECT 1
        FROM public.product_option_groups pog
        JOIN public.option_groups og ON og.id = pog.option_group_id
        WHERE pog.product_id = pmg.product_id
          AND lower(og.display_name) = lower(pmg.title)
      )
    LOOP
      INSERT INTO public.option_groups (
        store_id, internal_name, display_name, selection_type,
        min_selections, max_selections, is_required
      ) VALUES (
        v_mod.store_id,
        v_mod.title,
        v_mod.title,
        CASE WHEN COALESCE(v_mod.max_selections, 1) > 1 THEN 'multiple' ELSE 'single' END,
        COALESCE(v_mod.min_selections, 0),
        GREATEST(1, COALESCE(v_mod.max_selections, 1)),
        COALESCE(v_mod.is_required, false)
      )
      RETURNING id INTO v_new_group_id;

      IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'product_modifiers'
      ) THEN
        INSERT INTO public.option_values (
          group_id, label, price_modifier_cents, is_default, is_active, sort_order
        )
        SELECT
          v_new_group_id,
          pmo.title,
          COALESCE(pmo.price_delta_cents, 0),
          COALESCE(pmo.is_default, false),
          COALESCE(pmo.is_available, true),
          COALESCE(pmo.sort_order, 0)
        FROM public.product_modifiers pmo
        WHERE pmo.group_id = v_mod.id;
      END IF;

      INSERT INTO public.product_option_groups (product_id, option_group_id, sort_order)
      VALUES (v_mod.product_id, v_new_group_id, COALESCE(v_mod.sort_order, 0))
      ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;
END $$;
