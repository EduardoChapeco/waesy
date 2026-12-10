-- SPEC-VIABILITY-SPATIAL-INTELLIGENCE (Revisão V4)
-- Cria o Lakehouse/Cache persistente de inteligência territorial gratuita e POIs reais,
-- além das colunas de contexto operacional, economia unitária, fluxo de bairro e inovação.

CREATE TABLE IF NOT EXISTS public.viability_geo_cache (
  cache_key TEXT PRIMARY KEY,
  source_provider TEXT NOT NULL,
  city TEXT,
  state TEXT,
  niche_slug TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  radius_km DOUBLE PRECISION,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  completeness_score INTEGER NOT NULL DEFAULT 0,
  hit_count INTEGER NOT NULL DEFAULT 1,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_viability_geo_cache_provider_city
  ON public.viability_geo_cache (source_provider, city, state);

CREATE INDEX IF NOT EXISTS idx_viability_geo_cache_expires
  ON public.viability_geo_cache (expires_at);

ALTER TABLE public.viability_geo_cache ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.viability_geo_cache FROM anon, public;

DROP POLICY IF EXISTS viability_geo_cache_auth_select ON public.viability_geo_cache;
CREATE POLICY viability_geo_cache_auth_select
  ON public.viability_geo_cache
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS viability_geo_cache_auth_insert ON public.viability_geo_cache;
CREATE POLICY viability_geo_cache_auth_insert
  ON public.viability_geo_cache
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS viability_geo_cache_auth_update ON public.viability_geo_cache;
CREATE POLICY viability_geo_cache_auth_update
  ON public.viability_geo_cache
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

-- Catálogo Persistente de POIs e Concorrentes Descobertos (acumula inteligência entre estudos)
CREATE TABLE IF NOT EXISTS public.viability_poi_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poi_fingerprint TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('competitor', 'anchor', 'partner')),
  category TEXT,
  niche_slug TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  neighborhood TEXT,
  address TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  osm_id TEXT,
  cnpj TEXT,
  cnae TEXT,
  website TEXT,
  phone TEXT,
  whatsapp TEXT,
  instagram TEXT,
  opening_hours TEXT,
  brand TEXT,
  source_provider TEXT NOT NULL,
  source_url TEXT,
  source_label TEXT,
  raw_tags JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_viability_poi_catalog_city_niche
  ON public.viability_poi_catalog (city, state, niche_slug, kind);

CREATE INDEX IF NOT EXISTS idx_viability_poi_catalog_coords
  ON public.viability_poi_catalog (latitude, longitude);

CREATE INDEX IF NOT EXISTS idx_viability_poi_catalog_expires
  ON public.viability_poi_catalog (expires_at);

ALTER TABLE public.viability_poi_catalog ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.viability_poi_catalog FROM anon, public;

DROP POLICY IF EXISTS viability_poi_catalog_auth_select ON public.viability_poi_catalog;
CREATE POLICY viability_poi_catalog_auth_select
  ON public.viability_poi_catalog
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS viability_poi_catalog_auth_insert ON public.viability_poi_catalog;
CREATE POLICY viability_poi_catalog_auth_insert
  ON public.viability_poi_catalog
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS viability_poi_catalog_auth_update ON public.viability_poi_catalog;
CREATE POLICY viability_poi_catalog_auth_update
  ON public.viability_poi_catalog
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

-- Colunas V4 em market_viability_studies e store_viability_studies
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'market_viability_studies'
  ) THEN
    ALTER TABLE public.market_viability_studies
      ADD COLUMN IF NOT EXISTS operating_model TEXT,
      ADD COLUMN IF NOT EXISTS service_facilities JSONB DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS financial_viability JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS neighborhood_flow JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS innovation_experience JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS data_completeness JSONB DEFAULT '{}'::jsonb;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'store_viability_studies'
  ) THEN
    ALTER TABLE public.store_viability_studies
      ADD COLUMN IF NOT EXISTS operating_model TEXT,
      ADD COLUMN IF NOT EXISTS service_facilities JSONB DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS financial_viability JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS neighborhood_flow JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS innovation_experience JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS data_completeness JSONB DEFAULT '{}'::jsonb;
  END IF;
END $$;
