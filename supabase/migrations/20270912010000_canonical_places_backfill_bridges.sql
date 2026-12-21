-- ==============================================================================
-- MIGRATION: 20270912010000_canonical_places_backfill_bridges.sql
-- DESCRIÇÃO: Backfill idempotente dos bridges entre tabelas globais existentes
--            (destinations, global_hotels, destination_curated_pins) e
--            public.canonical_places — ZERO duplicação, preserva todos os IDs.
-- ==============================================================================

-- 1. Destinations -> canonical_places (entity_type = 'city')
INSERT INTO public.canonical_places (
  entity_type, canonical_slug, name, normalized_name,
  destination_id, latitude, longitude, city_name, state_code, country_code,
  visual_assets, editorial_data, is_verified, status, editorial_updated_at
)
SELECT
  'city',
  COALESCE(NULLIF(btrim(d.slug), ''), lower(regexp_replace(d.name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || left(d.id::text, 6)),
  d.name,
  lower(btrim(d.name)),
  d.id,
  d.latitude::double precision,
  d.longitude::double precision,
  COALESCE(NULLIF(btrim(d.city), ''), d.name),
  NULLIF(btrim(d.state), ''),
  'BR',
  jsonb_strip_nulls(jsonb_build_object('cover_image_url', NULLIF(btrim(d.cover_image_url), ''))),
  jsonb_strip_nulls(jsonb_build_object('short_summary', LEFT(COALESCE(d.description, ''), 220))),
  true,
  'active',
  d.updated_at
FROM public.destinations d
WHERE d.canonical_place_id IS NULL
  AND d.is_active = true
ON CONFLICT DO NOTHING;

UPDATE public.destinations d
   SET canonical_place_id = cp.id
  FROM public.canonical_places cp
 WHERE cp.destination_id = d.id
   AND d.canonical_place_id IS NULL;

-- 2. Global Hotels -> canonical_places (entity_type = 'hotel')
INSERT INTO public.canonical_places (
  entity_type, canonical_slug, name, normalized_name,
  global_hotel_id, google_place_id, latitude, longitude,
  address_formatted, city_name, state_code, country_code,
  visual_assets, factual_data, editorial_data,
  is_verified, status, factual_updated_at
)
SELECT
  'hotel',
  gh.canonical_slug,
  gh.name,
  gh.normalized_name,
  gh.id,
  NULLIF(btrim(gh.google_place_id), ''),
  gh.latitude::double precision,
  gh.longitude::double precision,
  gh.address,
  gh.city,
  gh.state,
  'BR',
  jsonb_strip_nulls(jsonb_build_object('cover_image_url', NULLIF(btrim(gh.cover_photo_url), ''))),
  jsonb_strip_nulls(jsonb_build_object('star_rating', gh.stars, 'amenities', COALESCE(gh.amenities, '[]'::jsonb))),
  jsonb_strip_nulls(jsonb_build_object('short_summary', LEFT(COALESCE(gh.description, ''), 220))),
  gh.verified_by_master,
  CASE WHEN gh.verified_by_master THEN 'active' ELSE 'candidate' END,
  gh.updated_at
FROM public.global_hotels gh
WHERE gh.canonical_place_id IS NULL
ON CONFLICT DO NOTHING;

UPDATE public.global_hotels gh
   SET canonical_place_id = cp.id
  FROM public.canonical_places cp
 WHERE cp.global_hotel_id = gh.id
   AND gh.canonical_place_id IS NULL;

-- 3. Destination Curated Pins -> canonical_places (vincula sem apagar overrides da agência)
INSERT INTO public.canonical_places (
  entity_type, canonical_slug, name, normalized_name,
  latitude, longitude, address_formatted, city_name, state_code, country_code,
  visual_assets, editorial_data, is_verified, status, factual_updated_at
)
SELECT
  CASE
    WHEN p.pin_type IN ('beach', 'hotel', 'restaurant') THEN p.pin_type
    WHEN p.pin_type IN ('boarding', 'port', 'airport') THEN 'transport_hub'
    ELSE 'attraction'
  END,
  lower(regexp_replace(p.title, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || left(p.id::text, 6),
  p.title,
  lower(btrim(p.title)),
  p.latitude,
  p.longitude,
  p.address,
  p.city,
  p.state,
  'BR',
  jsonb_strip_nulls(jsonb_build_object('cover_image_url', NULLIF(btrim(p.cover_image_url), ''))),
  jsonb_strip_nulls(jsonb_build_object('short_summary', LEFT(COALESCE(p.description, p.subtitle, ''), 220))),
  false,
  'candidate',
  p.updated_at
FROM public.destination_curated_pins p
WHERE p.canonical_place_id IS NULL
  AND p.is_active = true
ON CONFLICT DO NOTHING;

UPDATE public.destination_curated_pins p
   SET canonical_place_id = cp.id
  FROM public.canonical_places cp
 WHERE cp.normalized_name = lower(btrim(p.title))
   AND lower(COALESCE(cp.city_name, '')) = lower(btrim(p.city))
   AND p.canonical_place_id IS NULL;
