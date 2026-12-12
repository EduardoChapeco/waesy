-- ==============================================================================
-- MIGRATION: 20270708000000_hotel_canonical_pipeline_rooms_sources.sql
-- DESCRIÇÃO: Pipeline Canônico de Hotéis, Quartos Normalizados, Fontes Multi-Origem,
--            Deduplicação por CNPJ/PlaceID/Alias/pg_trgm e Seções Customizáveis
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Enriquecimento estrutural de global_hotels (fonte única canônica)
ALTER TABLE public.global_hotels
  ADD COLUMN IF NOT EXISTS cnpj TEXT,
  ADD COLUMN IF NOT EXISTS razao_social TEXT,
  ADD COLUMN IF NOT EXISTS google_place_id TEXT,
  ADD COLUMN IF NOT EXISTS instagram_handle TEXT,
  ADD COLUMN IF NOT EXISTS official_website TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS why_choose JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS operating_hours JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS policies JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS structure JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS custom_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS cover_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS is_locked_by_editor BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_enriched_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_global_hotels_cnpj_unique
  ON public.global_hotels (cnpj)
  WHERE cnpj IS NOT NULL AND length(trim(cnpj)) = 14;

CREATE UNIQUE INDEX IF NOT EXISTS idx_global_hotels_place_id_unique
  ON public.global_hotels (google_place_id)
  WHERE google_place_id IS NOT NULL AND length(trim(google_place_id)) > 0;

-- 2. Extensão em hotels_bank (tenant/agência) para seções customizáveis, CNPJ e lock de edição
ALTER TABLE public.hotels_bank
  ADD COLUMN IF NOT EXISTS cnpj TEXT,
  ADD COLUMN IF NOT EXISTS instagram_handle TEXT,
  ADD COLUMN IF NOT EXISTS custom_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS operating_hours JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS why_choose JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_locked_by_editor BOOLEAN NOT NULL DEFAULT false;

-- 3. Tabela normalizada de quartos por hotel canônico (zero duplicidade)
CREATE TABLE IF NOT EXISTS public.hotel_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  global_hotel_id UUID NOT NULL REFERENCES public.global_hotels(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  canonical_slug TEXT NOT NULL,
  description TEXT,
  size_m2 INTEGER CHECK (size_m2 IS NULL OR size_m2 > 0),
  bedding TEXT,
  capacity_adults INTEGER NOT NULL DEFAULT 2 CHECK (capacity_adults >= 1),
  capacity_children INTEGER NOT NULL DEFAULT 0 CHECK (capacity_children >= 0),
  max_guests INTEGER NOT NULL DEFAULT 2 CHECK (max_guests >= 1),
  amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  cover_photo_url TEXT,
  daily_rate_reference_cents INTEGER NOT NULL DEFAULT 0 CHECK (daily_rate_reference_cents >= 0),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'scraped', 'operator')),
  is_locked_by_editor BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (global_hotel_id, normalized_name)
);

CREATE INDEX IF NOT EXISTS idx_hotel_rooms_global_hotel_id
  ON public.hotel_rooms (global_hotel_id);
CREATE INDEX IF NOT EXISTS idx_hotel_rooms_normalized_trgm
  ON public.hotel_rooms USING gin (normalized_name gin_trgm_ops);

ALTER TABLE public.hotel_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hotel_rooms_public_read ON public.hotel_rooms;
CREATE POLICY hotel_rooms_public_read ON public.hotel_rooms
  FOR SELECT USING (
    is_active = true AND EXISTS (
      SELECT 1 FROM public.global_hotels gh
      WHERE gh.id = hotel_rooms.global_hotel_id AND gh.verified_by_master = true
    )
  );

DROP POLICY IF EXISTS hotel_rooms_staff_read ON public.hotel_rooms;
CREATE POLICY hotel_rooms_staff_read ON public.hotel_rooms
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS hotel_rooms_master_write ON public.hotel_rooms;
CREATE POLICY hotel_rooms_master_write ON public.hotel_rooms
  FOR ALL TO authenticated
  USING (
    auth.jwt()->>'role' = 'service_role' OR
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  )
  WITH CHECK (
    auth.jwt()->>'role' = 'service_role' OR
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  );

-- 4. Tabela de rastreabilidade de fontes externas (Site Oficial, Zarpo, Booking, TripAdvisor, Google, Instagram)
CREATE TABLE IF NOT EXISTS public.hotel_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  global_hotel_id UUID NOT NULL REFERENCES public.global_hotels(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (
    source_type IN ('official_site', 'zarpo', 'booking', 'tripadvisor', 'google_places', 'instagram', 'brasilapi_cnpj', 'operator')
  ),
  source_url TEXT NOT NULL,
  external_id TEXT,
  raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'synced' CHECK (sync_status IN ('pending', 'synced', 'failed', 'blocked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (global_hotel_id, source_type, source_url)
);

CREATE INDEX IF NOT EXISTS idx_hotel_sources_hotel_id ON public.hotel_sources (global_hotel_id);

ALTER TABLE public.hotel_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hotel_sources_staff_read ON public.hotel_sources;
CREATE POLICY hotel_sources_staff_read ON public.hotel_sources
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS hotel_sources_master_write ON public.hotel_sources;
CREATE POLICY hotel_sources_master_write ON public.hotel_sources
  FOR ALL TO authenticated
  USING (
    auth.jwt()->>'role' = 'service_role' OR
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  )
  WITH CHECK (
    auth.jwt()->>'role' = 'service_role' OR
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  );

-- 5. Deduplicação de reviews externas em hotel_reviews
ALTER TABLE public.hotel_reviews
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'internal',
  ADD COLUMN IF NOT EXISTS external_review_id TEXT,
  ADD COLUMN IF NOT EXISTS author_name TEXT,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_hotel_reviews_external_dedup
  ON public.hotel_reviews (global_hotel_id, source, external_review_id)
  WHERE external_review_id IS NOT NULL;

-- 6. RPC Canônica de Resolução Anti-Duplicação de Hotéis
CREATE OR REPLACE FUNCTION public.resolve_canonical_hotel(
  p_name TEXT,
  p_city TEXT DEFAULT NULL,
  p_cnpj TEXT DEFAULT NULL,
  p_place_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  global_hotel_id UUID,
  canonical_slug TEXT,
  hotel_name TEXT,
  match_reason TEXT,
  similarity_score REAL
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm TEXT;
  v_cnpj TEXT;
BEGIN
  v_norm := lower(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')));
  v_cnpj := regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g');

  -- 1) Match exato por Google Place ID
  IF p_place_id IS NOT NULL AND length(trim(p_place_id)) > 0 THEN
    RETURN QUERY
    SELECT gh.id, gh.canonical_slug, gh.name, 'google_place_id'::TEXT, 1.0::REAL
    FROM public.global_hotels gh
    WHERE gh.google_place_id = trim(p_place_id)
    LIMIT 1;
    IF FOUND THEN RETURN; END IF;
  END IF;

  -- 2) Match exato por CNPJ (14 dígitos)
  IF length(v_cnpj) = 14 THEN
    RETURN QUERY
    SELECT gh.id, gh.canonical_slug, gh.name, 'cnpj'::TEXT, 1.0::REAL
    FROM public.global_hotels gh
    WHERE gh.cnpj = v_cnpj
    LIMIT 1;
    IF FOUND THEN RETURN; END IF;
  END IF;

  -- 3) Match exato em hotel_aliases ou normalized_name
  IF length(v_norm) >= 3 THEN
    RETURN QUERY
    SELECT gh.id, gh.canonical_slug, gh.name, 'exact_alias'::TEXT, 1.0::REAL
    FROM public.hotel_aliases ha
    JOIN public.global_hotels gh ON gh.id = ha.global_hotel_id
    WHERE ha.normalized_alias = v_norm
    LIMIT 1;
    IF FOUND THEN RETURN; END IF;

    RETURN QUERY
    SELECT gh.id, gh.canonical_slug, gh.name, 'exact_name'::TEXT, 1.0::REAL
    FROM public.global_hotels gh
    WHERE gh.normalized_name = v_norm
    LIMIT 1;
    IF FOUND THEN RETURN; END IF;

    -- 4) Match fuzzy por pg_trgm + filtro opcional de cidade
    RETURN QUERY
    SELECT gh.id, gh.canonical_slug, gh.name, 'trgm_fuzzy'::TEXT, similarity(gh.normalized_name, v_norm)
    FROM public.global_hotels gh
    WHERE similarity(gh.normalized_name, v_norm) >= 0.45
      AND (
        p_city IS NULL
        OR length(trim(p_city)) = 0
        OR lower(gh.city) = lower(trim(p_city))
        OR gh.city ILIKE '%' || trim(p_city) || '%'
      )
    ORDER BY similarity(gh.normalized_name, v_norm) DESC
    LIMIT 1;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_canonical_hotel(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_canonical_hotel(TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
