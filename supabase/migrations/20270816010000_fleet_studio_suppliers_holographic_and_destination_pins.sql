-- ==============================================================================
-- MIGRATION: FLEET STUDIO SUPPLIERS/CUSTOMIZATION & DESTINATION CURATED PINS / PARTNERS
-- ==============================================================================

-- 1. Evolução de vehicle_layouts: vínculo com fornecedor (transportadora), personalização visual e fotos do ônibus
ALTER TABLE public.vehicle_layouts
  ADD COLUMN IF NOT EXISTS supplier_id UUID REFERENCES public.travel_suppliers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supplier_name TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS coach_theme TEXT NOT NULL DEFAULT 'modern_light'
    CHECK (coach_theme IN ('modern_light', 'executive_dark', 'panoramic_vip')),
  ADD COLUMN IF NOT EXISTS amenities_summary TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS coach_photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS description TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_vehicle_layouts_supplier
  ON public.vehicle_layouts(store_id, supplier_id);

-- 2. Tabela canônica de Pontos Turísticos, Praias, Restaurantes e Lojas Parceiras por Destino (editável pela agência)
CREATE TABLE IF NOT EXISTS public.destination_curated_pins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  destination_slug TEXT DEFAULT NULL,
  city TEXT NOT NULL,
  state TEXT DEFAULT NULL,
  country TEXT NOT NULL DEFAULT 'Brasil',
  pin_type TEXT NOT NULL DEFAULT 'attraction'
    CHECK (pin_type IN ('attraction', 'beach', 'restaurant', 'store', 'hotel', 'boarding', 'port', 'airport')),
  title TEXT NOT NULL,
  subtitle TEXT DEFAULT NULL,
  description TEXT DEFAULT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  address TEXT DEFAULT NULL,
  cover_image_url TEXT DEFAULT NULL,
  media JSONB NOT NULL DEFAULT '[]'::jsonb,
  video_url TEXT DEFAULT NULL,
  price_label TEXT DEFAULT NULL,
  suggested_day INTEGER DEFAULT NULL,
  suggested_time TEXT DEFAULT NULL,
  is_included_in_tour BOOLEAN NOT NULL DEFAULT false,
  partner_store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  partner_menu_url TEXT DEFAULT NULL,
  exclusive_discount_label TEXT DEFAULT NULL,
  exclusive_coupon_code TEXT DEFAULT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dest_curated_pins_store_city
  ON public.destination_curated_pins(store_id, city);

CREATE INDEX IF NOT EXISTS idx_dest_curated_pins_slug
  ON public.destination_curated_pins(destination_slug);

CREATE INDEX IF NOT EXISTS idx_dest_curated_pins_partner_store
  ON public.destination_curated_pins(partner_store_id);

ALTER TABLE public.destination_curated_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.destination_curated_pins FORCE ROW LEVEL SECURITY;

-- Leitura pública para viajantes visualizarem pins ativos no Minha Viagem / Guia de Destinos
DROP POLICY IF EXISTS "destination_curated_pins_public_read" ON public.destination_curated_pins;
CREATE POLICY "destination_curated_pins_public_read"
  ON public.destination_curated_pins
  FOR SELECT
  USING (is_active = true);

-- Gestores/staff autorizados do workspace gerenciam os pins de sua agência
DROP POLICY IF EXISTS "destination_curated_pins_staff_manage" ON public.destination_curated_pins;
CREATE POLICY "destination_curated_pins_staff_manage"
  ON public.destination_curated_pins
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = destination_curated_pins.store_id
        AND wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'staff', 'superadmin', 'platform_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'superadmin', 'platform_admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = destination_curated_pins.store_id
        AND wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'staff', 'superadmin', 'platform_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'superadmin', 'platform_admin')
    )
  );
