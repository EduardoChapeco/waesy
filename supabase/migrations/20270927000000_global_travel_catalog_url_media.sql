-- Migration aditiva local (NÃO aplicada remotamente sem autorização explícita).
-- Estende global_hotels (já existente em 20261008090000_global_hotels_deduplication.sql)
-- e cria global_travel_services para deduplicação de passeios, ingressos, transfers e serviços.
-- Regra de armazenamento: apenas URLs externas HTTPS (zero binários baixados no Storage).

ALTER TABLE public.global_hotels
  ADD COLUMN IF NOT EXISTS giata_code BIGINT,
  ADD COLUMN IF NOT EXISTS external_refs JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS property_type TEXT,
  ADD COLUMN IF NOT EXISTS descriptions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS facilities_raw JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS rating_score NUMERIC(3,2),
  ADD COLUMN IF NOT EXISTS rating_count INTEGER,
  ADD COLUMN IF NOT EXISTS rating_source TEXT,
  ADD COLUMN IF NOT EXISTS source_provider TEXT,
  ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_global_hotels_giata_code_unique
  ON public.global_hotels (giata_code)
  WHERE giata_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_global_hotels_external_refs_gin
  ON public.global_hotels USING gin (external_refs);

CREATE TABLE IF NOT EXISTS public.global_travel_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_kind TEXT NOT NULL CHECK (service_kind IN (
    'ticket',
    'tour',
    'transfer',
    'experience',
    'insurance',
    'chip',
    'service_package',
    'service_other'
  )),
  name TEXT NOT NULL,
  canonical_slug TEXT NOT NULL UNIQUE,
  normalized_name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  state TEXT,
  country TEXT NOT NULL DEFAULT 'Brasil',
  description TEXT,
  external_refs JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_provider TEXT,
  verified_by_master BOOLEAN NOT NULL DEFAULT false,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_global_travel_services_norm_trgm
  ON public.global_travel_services USING gin (normalized_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_global_travel_services_kind_city
  ON public.global_travel_services (service_kind, country, city);
CREATE INDEX IF NOT EXISTS idx_global_travel_services_external_refs_gin
  ON public.global_travel_services USING gin (external_refs);

ALTER TABLE public.global_travel_services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS global_travel_services_public_read ON public.global_travel_services;
CREATE POLICY global_travel_services_public_read ON public.global_travel_services
  FOR SELECT USING (verified_by_master = true);

DROP POLICY IF EXISTS global_travel_services_master_write ON public.global_travel_services;
CREATE POLICY global_travel_services_master_write ON public.global_travel_services
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('master', 'platform_admin', 'superadmin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('master', 'platform_admin', 'superadmin')));

-- Tabela de auditoria de execuções de mineração/sincronização (sem PII, sem credenciais).
CREATE TABLE IF NOT EXISTS public.global_catalog_sync_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  destination_label TEXT,
  dry_run BOOLEAN NOT NULL DEFAULT true,
  items_scanned INTEGER NOT NULL DEFAULT 0,
  items_created INTEGER NOT NULL DEFAULT 0,
  items_merged INTEGER NOT NULL DEFAULT 0,
  items_skipped INTEGER NOT NULL DEFAULT 0,
  media_urls_indexed INTEGER NOT NULL DEFAULT 0,
  errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

ALTER TABLE public.global_catalog_sync_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS global_catalog_sync_runs_master_only ON public.global_catalog_sync_runs;
CREATE POLICY global_catalog_sync_runs_master_only ON public.global_catalog_sync_runs
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('master', 'platform_admin', 'superadmin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('master', 'platform_admin', 'superadmin')));

COMMENT ON COLUMN public.global_hotels.image_urls IS 'Somente URLs HTTPS externas deduplicadas (sem download de binários para Storage).';
COMMENT ON TABLE public.global_travel_services IS 'Catálogo global deduplicado de ingressos, passeios, transfers, seguros e experiências.';
COMMENT ON TABLE public.global_catalog_sync_runs IS 'Auditoria de sincronizações/minerações do catálogo global.';
