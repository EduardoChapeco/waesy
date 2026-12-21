-- ==============================================================================
-- MIGRATION: 20270912000000_travel_genui_canonical_places_and_itineraries.sql
-- DESCRIÇÃO:
--   1. Camada global unificada canonical_places (bridge não-destrutivo com
--      destinations, global_hotels, destination_curated_pins e directory_listings)
--   2. Estratégia geoespacial D2: Haversine + índice B-tree (latitude, longitude)
--      + pg_trgm + pgvector(1536) opcional (sem depender de PostGIS)
--   3. Proveniência (canonical_place_sources) e avaliações nativas
--      (canonical_place_reviews) com recálculo automático de rating comunitário
--   4. Templates de roteiro canônico (0 tokens) + roteiro vivo do viajante
--      (user_itineraries / user_itinerary_days / user_itinerary_items)
--   5. Cache de layouts GenUI (ui_artifacts_cache)
--   6. Endurecimento de RLS (P0) em destination_intelligence, travel_alerts e
--      destination_reviews (remove USING (store_id IS NOT NULL))
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS vector;

-- ------------------------------------------------------------------------------
-- 1. ENTIDADES CANÔNICAS GLOBAIS (Single Source of Truth para POIs / Roteiros)
--    Não duplica destinations, global_hotels nem directory_listings:
--    armazena FKs opcionais de link para as páginas canônicas já existentes.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.canonical_places (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_place_id UUID REFERENCES public.canonical_places(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN (
    'country', 'state', 'city', 'neighborhood', 'beach', 'park',
    'hotel', 'restaurant', 'bar_cafe', 'museum_culture', 'attraction',
    'tour_experience', 'hidden_gem', 'transport_hub'
  )),
  canonical_slug TEXT NOT NULL,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  aliases TEXT[] NOT NULL DEFAULT '{}'::text[],

  -- Bridge não-destrutivo com tabelas canônicas já existentes no Waesy
  destination_id UUID REFERENCES public.destinations(id) ON DELETE SET NULL,
  global_hotel_id UUID REFERENCES public.global_hotels(id) ON DELETE SET NULL,
  directory_listing_id UUID REFERENCES public.directory_listings(id) ON DELETE SET NULL,

  -- Identificadores externos para Lookup Exato (Camada 0 = 0 tokens)
  google_place_id TEXT,
  external_ids JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- Coordenadas geográficas (D2: Haversine + B-tree sem depender de PostGIS)
  latitude DOUBLE PRECISION CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude DOUBLE PRECISION CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  address_formatted TEXT,
  neighborhood TEXT,
  city_name TEXT,
  state_code TEXT,
  country_code CHAR(2) NOT NULL DEFAULT 'BR',

  -- Embedding semântico opcional (1536d L2 compatível com ai-embedding-client.ts)
  name_embedding vector(1536),

  -- Identidade Visual (hidratada sem gastar tokens de saída da LLM)
  visual_assets JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- Metadados Factuais Estruturados
  factual_data JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- Síntese Editorial & Inteligência Local
  editorial_data JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- Métricas Agregadas (Externas + Comunidade Nativa)
  external_rating NUMERIC(2,1) CHECK (external_rating IS NULL OR (external_rating BETWEEN 0 AND 5)),
  external_review_count INTEGER NOT NULL DEFAULT 0 CHECK (external_review_count >= 0),
  community_rating NUMERIC(2,1) CHECK (community_rating IS NULL OR (community_rating BETWEEN 0 AND 5)),
  community_review_count INTEGER NOT NULL DEFAULT 0 CHECK (community_review_count >= 0),
  times_added_count INTEGER NOT NULL DEFAULT 0 CHECK (times_added_count >= 0),
  is_verified BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('candidate', 'active', 'needs_review', 'temporarily_closed', 'retired', 'merged')),
  redirect_to_place_id UUID REFERENCES public.canonical_places(id) ON DELETE SET NULL,

  -- Controle de Frescor (TTL Inteligente)
  editorial_updated_at TIMESTAMPTZ,
  factual_updated_at TIMESTAMPTZ,
  volatile_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_places_google_place_id
  ON public.canonical_places (google_place_id)
  WHERE google_place_id IS NOT NULL AND length(btrim(google_place_id)) > 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_places_slug_parent
  ON public.canonical_places (canonical_slug, COALESCE(parent_place_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX IF NOT EXISTS idx_canonical_places_coords
  ON public.canonical_places (latitude, longitude)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_canonical_places_type_city
  ON public.canonical_places (entity_type, lower(COALESCE(city_name, '')))
  WHERE status IN ('active', 'candidate');

CREATE INDEX IF NOT EXISTS idx_canonical_places_name_trgm
  ON public.canonical_places USING GIN (normalized_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_canonical_places_aliases_gin
  ON public.canonical_places USING GIN (aliases);

CREATE INDEX IF NOT EXISTS idx_canonical_places_dest_ref
  ON public.canonical_places (destination_id)
  WHERE destination_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_canonical_places_hotel_ref
  ON public.canonical_places (global_hotel_id)
  WHERE global_hotel_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_canonical_places_dir_ref
  ON public.canonical_places (directory_listing_id)
  WHERE directory_listing_id IS NOT NULL;

-- Links opcionais nas tabelas existentes (100% não-destrutivo)
ALTER TABLE public.destinations
  ADD COLUMN IF NOT EXISTS canonical_place_id UUID REFERENCES public.canonical_places(id) ON DELETE SET NULL;

ALTER TABLE public.global_hotels
  ADD COLUMN IF NOT EXISTS canonical_place_id UUID REFERENCES public.canonical_places(id) ON DELETE SET NULL;

ALTER TABLE public.destination_curated_pins
  ADD COLUMN IF NOT EXISTS canonical_place_id UUID REFERENCES public.canonical_places(id) ON DELETE SET NULL;

ALTER TABLE public.directory_listings
  ADD COLUMN IF NOT EXISTS canonical_place_id UUID REFERENCES public.canonical_places(id) ON DELETE SET NULL;

ALTER TABLE public.canonical_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canonical_places FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS canonical_places_public_read ON public.canonical_places;
CREATE POLICY canonical_places_public_read
  ON public.canonical_places
  FOR SELECT
  USING (status IN ('active', 'temporarily_closed') AND is_verified = true);

DROP POLICY IF EXISTS canonical_places_authenticated_read ON public.canonical_places;
CREATE POLICY canonical_places_authenticated_read
  ON public.canonical_places
  FOR SELECT
  TO authenticated
  USING (status <> 'retired');

DROP POLICY IF EXISTS canonical_places_staff_write ON public.canonical_places;
DROP POLICY IF EXISTS canonical_places_staff_insert_candidate ON public.canonical_places;
DROP POLICY IF EXISTS canonical_places_master_write ON public.canonical_places;

-- Staff de agências pode apenas propor candidatos não verificados (fila de curadoria global)
CREATE POLICY canonical_places_staff_insert_candidate
  ON public.canonical_places
  FOR INSERT
  TO authenticated
  WITH CHECK (
    status = 'candidate'
    AND is_verified = false
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'staff')
    )
  );

-- Apenas Admin Master / Platform Admin / service_role alteram, verificam ou excluem registros globais
CREATE POLICY canonical_places_master_write
  ON public.canonical_places
  FOR ALL
  TO authenticated
  USING (
    auth.jwt()->>'role' = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  )
  WITH CHECK (
    auth.jwt()->>'role' = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  );

-- ------------------------------------------------------------------------------
-- 2. PROVENIÊNCIA DE FONTES & POLÍTICA DE DIREITOS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.canonical_place_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id UUID NOT NULL REFERENCES public.canonical_places(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN (
    'google_places', 'tripadvisor', 'booking', 'official_site',
    'reddit', 'blog_editorial', 'community', 'osm', 'internal_catalog'
  )),
  source_domain TEXT NOT NULL,
  source_url TEXT,
  rights_policy_ref TEXT NOT NULL DEFAULT 'default_reference_only',
  extracted_facts JSONB NOT NULL DEFAULT '{}'::jsonb,
  confidence_score NUMERIC(3,2) NOT NULL DEFAULT 0.80 CHECK (confidence_score BETWEEN 0 AND 1),
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_canonical_place_sources_place_id
  ON public.canonical_place_sources (place_id, fetched_at DESC);

ALTER TABLE public.canonical_place_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canonical_place_sources FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS canonical_place_sources_public_read ON public.canonical_place_sources;
CREATE POLICY canonical_place_sources_public_read
  ON public.canonical_place_sources
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.canonical_places cp
      WHERE cp.id = canonical_place_sources.place_id
        AND cp.is_verified = true
        AND cp.status IN ('active', 'temporarily_closed')
    )
  );

DROP POLICY IF EXISTS canonical_place_sources_staff_write ON public.canonical_place_sources;
CREATE POLICY canonical_place_sources_staff_write
  ON public.canonical_place_sources
  FOR ALL
  TO authenticated
  USING (
    auth.jwt()->>'role' = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  )
  WITH CHECK (
    auth.jwt()->>'role' = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  );

-- ------------------------------------------------------------------------------
-- 3. AVALIAÇÕES NATIVAS DOS USUÁRIOS DO SISTEMA
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.canonical_place_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id UUID NOT NULL REFERENCES public.canonical_places(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT,
  comment TEXT,
  visited_at DATE,
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'flagged', 'hidden')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (place_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_canonical_place_reviews_place_id
  ON public.canonical_place_reviews (place_id, created_at DESC)
  WHERE status = 'published';

ALTER TABLE public.canonical_place_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canonical_place_reviews FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS canonical_place_reviews_public_read ON public.canonical_place_reviews;
CREATE POLICY canonical_place_reviews_public_read
  ON public.canonical_place_reviews
  FOR SELECT
  USING (status = 'published');

DROP POLICY IF EXISTS canonical_place_reviews_owner_write ON public.canonical_place_reviews;
CREATE POLICY canonical_place_reviews_owner_write
  ON public.canonical_place_reviews
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Trigger de recálculo automático de community_rating / community_review_count
CREATE OR REPLACE FUNCTION public.recalculate_canonical_place_rating()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_place_id UUID := COALESCE(NEW.place_id, OLD.place_id);
BEGIN
  UPDATE public.canonical_places cp
     SET community_rating = sub.avg_rating,
         community_review_count = sub.cnt,
         updated_at = now()
    FROM (
      SELECT
        CASE WHEN COUNT(*) > 0 THEN ROUND(AVG(r.rating)::numeric, 1) ELSE NULL END AS avg_rating,
        COUNT(*)::integer AS cnt
      FROM public.canonical_place_reviews r
      WHERE r.place_id = v_place_id AND r.status = 'published'
    ) sub
   WHERE cp.id = v_place_id;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_recalc_canonical_place_rating ON public.canonical_place_reviews;
CREATE TRIGGER trg_recalc_canonical_place_rating
  AFTER INSERT OR UPDATE OR DELETE ON public.canonical_place_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.recalculate_canonical_place_rating();

-- ------------------------------------------------------------------------------
-- 4. ROTEIRO BASE CANÔNICO POR DESTINO (Experiência Padrão = 0 Tokens)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.canonical_itinerary_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  destination_place_id UUID NOT NULL REFERENCES public.canonical_places(id) ON DELETE CASCADE,
  profile_type TEXT NOT NULL DEFAULT 'traditional_balanced' CHECK (profile_type IN (
    'traditional_balanced', 'cultural_conceptual', 'family', 'luxury', 'budget', 'nature_beach'
  )),
  title TEXT NOT NULL,
  subtitle TEXT,
  suggested_days SMALLINT CHECK (suggested_days IS NULL OR suggested_days BETWEEN 1 AND 30),
  circuits JSONB NOT NULL DEFAULT '[]'::jsonb,
  artifact_layout JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT true,
  refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (destination_place_id, profile_type)
);

ALTER TABLE public.canonical_itinerary_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canonical_itinerary_templates FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS canonical_itinerary_templates_public_read ON public.canonical_itinerary_templates;
CREATE POLICY canonical_itinerary_templates_public_read
  ON public.canonical_itinerary_templates
  FOR SELECT
  USING (is_active = true);

DROP POLICY IF EXISTS canonical_itinerary_templates_staff_write ON public.canonical_itinerary_templates;
DROP POLICY IF EXISTS canonical_itinerary_templates_master_write ON public.canonical_itinerary_templates;
CREATE POLICY canonical_itinerary_templates_master_write
  ON public.canonical_itinerary_templates
  FOR ALL
  TO authenticated
  USING (
    auth.jwt()->>'role' = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  )
  WITH CHECK (
    auth.jwt()->>'role' = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  );

-- ------------------------------------------------------------------------------
-- 5. ROTEIRO VIVO DO VIAJANTE (Instância Privada e Editável Dia a Dia)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_itineraries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  tourism_trip_id UUID REFERENCES public.tourism_trips(id) ON DELETE CASCADE,
  destination_place_id UUID NOT NULL REFERENCES public.canonical_places(id),
  base_template_id UUID REFERENCES public.canonical_itinerary_templates(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  start_date DATE,
  end_date DATE,
  base_hotel_place_id UUID REFERENCES public.canonical_places(id) ON DELETE SET NULL,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  custom_artifact_layout JSONB,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_itineraries_user
  ON public.user_itineraries (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_itineraries_trip
  ON public.user_itineraries (tourism_trip_id)
  WHERE tourism_trip_id IS NOT NULL;

ALTER TABLE public.user_itineraries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_itineraries FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_itineraries_owner_or_staff ON public.user_itineraries;
CREATE POLICY user_itineraries_owner_or_staff
  ON public.user_itineraries
  FOR ALL
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (
      tenant_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.workspace_members wm
        WHERE wm.store_id = user_itineraries.tenant_id
          AND wm.profile_id = auth.uid()
          AND wm.role IN ('owner', 'admin', 'manager', 'staff')
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (
      tenant_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.workspace_members wm
        WHERE wm.store_id = user_itineraries.tenant_id
          AND wm.profile_id = auth.uid()
          AND wm.role IN ('owner', 'admin', 'manager', 'staff')
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  );

CREATE TABLE IF NOT EXISTS public.user_itinerary_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  itinerary_id UUID NOT NULL REFERENCES public.user_itineraries(id) ON DELETE CASCADE,
  day_number SMALLINT NOT NULL CHECK (day_number BETWEEN 1 AND 60),
  date_value DATE,
  title TEXT,
  circuit_theme TEXT,
  notes TEXT,
  UNIQUE (itinerary_id, day_number)
);

ALTER TABLE public.user_itinerary_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_itinerary_days FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_itinerary_days_access ON public.user_itinerary_days;
CREATE POLICY user_itinerary_days_access
  ON public.user_itinerary_days
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_itineraries ui
      WHERE ui.id = user_itinerary_days.itinerary_id
        AND (
          ui.user_id = auth.uid()
          OR (ui.tenant_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = ui.tenant_id AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          ))
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_itineraries ui
      WHERE ui.id = user_itinerary_days.itinerary_id
        AND (
          ui.user_id = auth.uid()
          OR (ui.tenant_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = ui.tenant_id AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          ))
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
    )
  );

CREATE TABLE IF NOT EXISTS public.user_itinerary_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  itinerary_id UUID NOT NULL REFERENCES public.user_itineraries(id) ON DELETE CASCADE,
  day_id UUID REFERENCES public.user_itinerary_days(id) ON DELETE SET NULL,
  place_id UUID NOT NULL REFERENCES public.canonical_places(id),
  time_slot TEXT NOT NULL DEFAULT 'anytime' CHECK (time_slot IN (
    'morning', 'lunch', 'afternoon', 'sunset', 'dinner', 'night', 'anytime'
  )),
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden', 'completed')),
  origin TEXT NOT NULL DEFAULT 'canonical_template' CHECK (origin IN (
    'canonical_template', 'user_added', 'ai_suggested'
  )),
  locked BOOLEAN NOT NULL DEFAULT false,
  custom_duration_minutes INTEGER CHECK (custom_duration_minutes IS NULL OR custom_duration_minutes BETWEEN 5 AND 1440),
  user_notes TEXT,
  travel_from_previous JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_items_itinerary_status
  ON public.user_itinerary_items (itinerary_id, status, sort_order);

ALTER TABLE public.user_itinerary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_itinerary_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_itinerary_items_access ON public.user_itinerary_items;
CREATE POLICY user_itinerary_items_access
  ON public.user_itinerary_items
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_itineraries ui
      WHERE ui.id = user_itinerary_items.itinerary_id
        AND (
          ui.user_id = auth.uid()
          OR (ui.tenant_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = ui.tenant_id AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          ))
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_itineraries ui
      WHERE ui.id = user_itinerary_items.itinerary_id
        AND (
          ui.user_id = auth.uid()
          OR (ui.tenant_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = ui.tenant_id AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          ))
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
    )
  );

-- ------------------------------------------------------------------------------
-- 6. CACHE DE ARTIFACTS VISUAIS (Leve: somente IDs canônicos + AST de blocos)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ui_artifacts_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cache_key TEXT UNIQUE NOT NULL,
  artifact_type TEXT NOT NULL CHECK (artifact_type IN (
    'destination_guide', 'canonical_place_page', 'custom_itinerary_view',
    'hotel_comparison', 'sdr_rich_response', 'copilot_visual_response'
  )),
  layout_ast JSONB NOT NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ui_artifacts_cache_expires
  ON public.ui_artifacts_cache (expires_at)
  WHERE expires_at IS NOT NULL;

ALTER TABLE public.ui_artifacts_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ui_artifacts_cache FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ui_artifacts_cache_read ON public.ui_artifacts_cache;
CREATE POLICY ui_artifacts_cache_read
  ON public.ui_artifacts_cache
  FOR SELECT
  USING (artifact_type IN ('destination_guide', 'canonical_place_page'));

DROP POLICY IF EXISTS ui_artifacts_cache_service_write ON public.ui_artifacts_cache;
CREATE POLICY ui_artifacts_cache_service_write
  ON public.ui_artifacts_cache
  FOR ALL
  TO authenticated
  USING (
    auth.jwt()->>'role' = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  )
  WITH CHECK (
    auth.jwt()->>'role' = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
    )
  );

-- ------------------------------------------------------------------------------
-- 7. FUNÇÃO PURA HAVERSINE (KM) & RPCs DE RESOLUÇÃO / BUSCA HÍBRIDA (D2)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.haversine_distance_km(
  lat1 DOUBLE PRECISION,
  lng1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lng2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN lat1 IS NULL OR lng1 IS NULL OR lat2 IS NULL OR lng2 IS NULL THEN NULL
    ELSE 6371.0 * 2.0 * ASIN(
      SQRT(
        LEAST(1.0,
          POWER(SIN(RADIANS(lat2 - lat1) / 2.0), 2)
          + COS(RADIANS(lat1)) * COS(RADIANS(lat2)) * POWER(SIN(RADIANS(lng2 - lng1) / 2.0), 2)
        )
      )
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_canonical_place(
  p_name TEXT,
  p_entity_type TEXT DEFAULT NULL,
  p_city_name TEXT DEFAULT NULL,
  p_parent_place_id UUID DEFAULT NULL,
  p_slug TEXT DEFAULT NULL,
  p_google_place_id TEXT DEFAULT NULL,
  p_latitude DOUBLE PRECISION DEFAULT NULL,
  p_longitude DOUBLE PRECISION DEFAULT NULL,
  p_radius_meters DOUBLE PRECISION DEFAULT 150.0,
  p_embedding vector(1536) DEFAULT NULL
)
RETURNS TABLE (
  place_id UUID,
  canonical_slug TEXT,
  name TEXT,
  entity_type TEXT,
  match_reason TEXT,
  similarity_score REAL,
  distance_meters DOUBLE PRECISION
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_norm TEXT := lower(btrim(regexp_replace(COALESCE(p_name, ''), '\s+', ' ', 'g')));
  v_slug TEXT := lower(btrim(COALESCE(p_slug, '')));
BEGIN
  -- Camada 0a: match exato por google_place_id
  IF p_google_place_id IS NOT NULL AND length(btrim(p_google_place_id)) > 0 THEN
    RETURN QUERY
    SELECT cp.id, cp.canonical_slug, cp.name, cp.entity_type, 'google_place_id'::TEXT, 1.0::REAL,
           CASE WHEN p_latitude IS NOT NULL AND cp.latitude IS NOT NULL
                THEN public.haversine_distance_km(p_latitude, p_longitude, cp.latitude, cp.longitude) * 1000.0
                ELSE NULL END
      FROM public.canonical_places cp
     WHERE cp.google_place_id = btrim(p_google_place_id)
       AND cp.status <> 'retired'
     LIMIT 1;
    IF FOUND THEN RETURN; END IF;
  END IF;

  -- Camada 0b: match exato por canonical_slug + parent_place_id
  IF length(v_slug) > 0 THEN
    RETURN QUERY
    SELECT cp.id, cp.canonical_slug, cp.name, cp.entity_type, 'canonical_slug'::TEXT, 1.0::REAL,
           CASE WHEN p_latitude IS NOT NULL AND cp.latitude IS NOT NULL
                THEN public.haversine_distance_km(p_latitude, p_longitude, cp.latitude, cp.longitude) * 1000.0
                ELSE NULL END
      FROM public.canonical_places cp
     WHERE cp.canonical_slug = v_slug
       AND (p_parent_place_id IS NULL OR cp.parent_place_id = p_parent_place_id)
       AND cp.status <> 'retired'
     LIMIT 1;
    IF FOUND THEN RETURN; END IF;
  END IF;

  -- Camada 1a: match exato por nome normalizado ou alias (dentro da cidade/tipo)
  IF length(v_norm) >= 2 THEN
    RETURN QUERY
    SELECT cp.id, cp.canonical_slug, cp.name, cp.entity_type,
           CASE WHEN cp.normalized_name = v_norm THEN 'exact_name' ELSE 'exact_alias' END::TEXT,
           1.0::REAL,
           CASE WHEN p_latitude IS NOT NULL AND cp.latitude IS NOT NULL
                THEN public.haversine_distance_km(p_latitude, p_longitude, cp.latitude, cp.longitude) * 1000.0
                ELSE NULL END
      FROM public.canonical_places cp
     WHERE cp.status <> 'retired'
       AND (p_entity_type IS NULL OR cp.entity_type = p_entity_type)
       AND (
         p_city_name IS NULL OR length(btrim(p_city_name)) = 0
         OR lower(COALESCE(cp.city_name, '')) = lower(btrim(p_city_name))
       )
       AND (
         cp.normalized_name = v_norm
         OR EXISTS (
           SELECT 1 FROM unnest(cp.aliases) a
           WHERE lower(btrim(a)) = v_norm
         )
       )
     LIMIT 1;
    IF FOUND THEN RETURN; END IF;
  END IF;

  -- Camada 1b: match híbrido Haversine <= p_radius_meters + mesmo tipo + similaridade trigram
  IF p_latitude IS NOT NULL AND p_longitude IS NOT NULL THEN
    RETURN QUERY
    SELECT cp.id, cp.canonical_slug, cp.name, cp.entity_type, 'geo_trgm'::TEXT,
           GREATEST(similarity(cp.normalized_name, v_norm), 0.5)::REAL,
           public.haversine_distance_km(p_latitude, p_longitude, cp.latitude, cp.longitude) * 1000.0 AS dist_m
      FROM public.canonical_places cp
     WHERE cp.status <> 'retired'
       AND cp.latitude IS NOT NULL AND cp.longitude IS NOT NULL
       AND (p_entity_type IS NULL OR cp.entity_type = p_entity_type)
       AND cp.latitude BETWEEN (p_latitude - 0.02) AND (p_latitude + 0.02)
       AND cp.longitude BETWEEN (p_longitude - 0.02) AND (p_longitude + 0.02)
       AND public.haversine_distance_km(p_latitude, p_longitude, cp.latitude, cp.longitude) * 1000.0 <= p_radius_meters
       AND (length(v_norm) < 2 OR similarity(cp.normalized_name, v_norm) >= 0.45)
     ORDER BY dist_m ASC
     LIMIT 1;
    IF FOUND THEN RETURN; END IF;
  END IF;

  -- Camada 1c: match semântico por embedding (>= 0.88) quando fornecido
  IF p_embedding IS NOT NULL THEN
    RETURN QUERY
    SELECT cp.id, cp.canonical_slug, cp.name, cp.entity_type, 'embedding_cosine'::TEXT,
           (1.0 - (cp.name_embedding <=> p_embedding))::REAL AS sim,
           CASE WHEN p_latitude IS NOT NULL AND cp.latitude IS NOT NULL
                THEN public.haversine_distance_km(p_latitude, p_longitude, cp.latitude, cp.longitude) * 1000.0
                ELSE NULL END
      FROM public.canonical_places cp
     WHERE cp.status <> 'retired'
       AND cp.name_embedding IS NOT NULL
       AND (p_entity_type IS NULL OR cp.entity_type = p_entity_type)
       AND (1.0 - (cp.name_embedding <=> p_embedding)) >= 0.88
     ORDER BY cp.name_embedding <=> p_embedding ASC
     LIMIT 1;
    IF FOUND THEN RETURN; END IF;
  END IF;

  -- Camada 1d: fallback trigram puro (alta confiança >= 0.72) na mesma cidade
  IF length(v_norm) >= 3 THEN
    RETURN QUERY
    SELECT cp.id, cp.canonical_slug, cp.name, cp.entity_type, 'trgm_high'::TEXT,
           similarity(cp.normalized_name, v_norm),
           CASE WHEN p_latitude IS NOT NULL AND cp.latitude IS NOT NULL
                THEN public.haversine_distance_km(p_latitude, p_longitude, cp.latitude, cp.longitude) * 1000.0
                ELSE NULL END
      FROM public.canonical_places cp
     WHERE cp.status <> 'retired'
       AND (p_entity_type IS NULL OR cp.entity_type = p_entity_type)
       AND (
         p_city_name IS NULL OR length(btrim(p_city_name)) = 0
         OR lower(COALESCE(cp.city_name, '')) = lower(btrim(p_city_name))
       )
       AND similarity(cp.normalized_name, v_norm) >= 0.72
     ORDER BY similarity(cp.normalized_name, v_norm) DESC
     LIMIT 1;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_canonical_place(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, vector) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_canonical_place(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, vector) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 8. ENDURECIMENTO DE RLS (P0 encontrado na Auditoria G0)
--    Corrige USING (store_id IS NOT NULL) em destination_intelligence,
--    travel_alerts e destination_reviews.
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'destination_intelligence') THEN
    EXECUTE 'ALTER TABLE public.destination_intelligence FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "store_access_dest_intelligence" ON public.destination_intelligence';
    EXECUTE $p$
      CREATE POLICY "dest_intelligence_tenant_access"
        ON public.destination_intelligence
        FOR ALL
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = destination_intelligence.store_id
              AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = destination_intelligence.store_id
              AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
    $p$;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'travel_alerts') THEN
    EXECUTE 'ALTER TABLE public.travel_alerts FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "store_access_travel_alerts" ON public.travel_alerts';
    EXECUTE $p$
      CREATE POLICY "travel_alerts_public_active_read"
        ON public.travel_alerts
        FOR SELECT
        USING (is_active = true)
    $p$;
    EXECUTE $p$
      CREATE POLICY "travel_alerts_tenant_write"
        ON public.travel_alerts
        FOR ALL
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = travel_alerts.store_id
              AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = travel_alerts.store_id
              AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
    $p$;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'destination_reviews') THEN
    EXECUTE 'ALTER TABLE public.destination_reviews FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "store_access_dest_reviews" ON public.destination_reviews';
    EXECUTE $p$
      CREATE POLICY "dest_reviews_public_read"
        ON public.destination_reviews
        FOR SELECT
        USING (true)
    $p$;
    EXECUTE $p$
      CREATE POLICY "dest_reviews_tenant_write"
        ON public.destination_reviews
        FOR ALL
        TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = destination_reviews.store_id
              AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
        WITH CHECK (
          EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.store_id = destination_reviews.store_id
              AND wm.profile_id = auth.uid()
              AND wm.role IN ('owner', 'admin', 'manager', 'staff')
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('master', 'admin', 'platform_admin', 'superadmin')
          )
        )
    $p$;
  END IF;
END $$;
