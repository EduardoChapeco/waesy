-- ==============================================================================
-- Migration: Combos, Kits Híbridos (Serviços + Produtos), Mídia Rica,
-- Personalização e Assinatura Mensal em service_packages
-- ==============================================================================

-- 1. Tornar service_id opcional (combos híbridos ou kits multi-serviço/produto)
ALTER TABLE public.service_packages
  ALTER COLUMN service_id DROP NOT NULL;

-- 2. Expandir service_packages com mídia, slug, tipo, preço original, pagamento e personalização
ALTER TABLE public.service_packages
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS package_type TEXT NOT NULL DEFAULT 'credits'
    CHECK (package_type IN ('credits', 'combo', 'subscription')),
  ADD COLUMN IF NOT EXISTS cover_image_url TEXT,
  ADD COLUMN IF NOT EXISTS gallery_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS video_url TEXT,
  ADD COLUMN IF NOT EXISTS original_price_cents INTEGER CHECK (original_price_cents IS NULL OR original_price_cents >= 0),
  ADD COLUMN IF NOT EXISTS badge_label TEXT,
  ADD COLUMN IF NOT EXISTS allow_subscription BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS subscription_billing_cycle TEXT NOT NULL DEFAULT 'monthly'
    CHECK (subscription_billing_cycle IN ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
  ADD COLUMN IF NOT EXISTS allowed_payment_methods JSONB NOT NULL DEFAULT '["pix","credit_card"]'::jsonb,
  ADD COLUMN IF NOT EXISTS customization_groups JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS niche_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS highlights JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_service_packages_store_slug
  ON public.service_packages(store_id, slug)
  WHERE slug IS NOT NULL;

-- 3. Tabela de Itens Compostos do Pacote / Combo / Kit (Serviços e/ou Produtos lado a lado)
CREATE TABLE IF NOT EXISTS public.service_package_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES public.service_packages(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('service', 'product', 'custom')),
  service_id UUID REFERENCES public.booking_services(id) ON DELETE SET NULL,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  custom_title TEXT,
  custom_description TEXT,
  custom_image_url TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  original_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (original_price_cents >= 0),
  combo_price_cents INTEGER NOT NULL DEFAULT 0 CHECK (combo_price_cents >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_package_items_package ON public.service_package_items(package_id);
CREATE INDEX IF NOT EXISTS idx_service_package_items_store ON public.service_package_items(store_id);

-- 4. RLS para service_package_items (Deny-by-Default)
ALTER TABLE public.service_package_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read items of active service packages" ON public.service_package_items;
CREATE POLICY "Public read items of active service packages"
  ON public.service_package_items FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.service_packages sp
      WHERE sp.id = service_package_items.package_id
      AND sp.is_active = TRUE
    )
  );

DROP POLICY IF EXISTS "Store staff manage service package items" ON public.service_package_items;
CREATE POLICY "Store staff manage service package items"
  ON public.service_package_items FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = service_package_items.store_id
      AND wm.profile_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = service_package_items.store_id
      AND wm.profile_id = auth.uid()
    )
  );

-- 5. Garantir RLS de leitura/gestão de assinaturas do próprio cliente em service_package_recurrences
DROP POLICY IF EXISTS "Customers view own package recurrences" ON public.service_package_recurrences;
CREATE POLICY "Customers view own package recurrences"
  ON public.service_package_recurrences FOR SELECT
  TO authenticated
  USING (customer_id = auth.uid());

DROP POLICY IF EXISTS "Customers update own package recurrences" ON public.service_package_recurrences;
CREATE POLICY "Customers update own package recurrences"
  ON public.service_package_recurrences FOR UPDATE
  TO authenticated
  USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid());

-- 6. Snapshot de personalizações selecionadas no passe do cliente
ALTER TABLE public.customer_service_passes
  ADD COLUMN IF NOT EXISTS selected_customizations JSONB NOT NULL DEFAULT '[]'::jsonb;
