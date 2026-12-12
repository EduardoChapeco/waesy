-- Garante 100% das colunas persistidas por travel-proposal.functions.ts em public.travel_proposals
-- (incluindo cruises, map_image_url, captured_map_url e campos comerciais/visibilidade) e recarrega o schema cache do PostgREST.

ALTER TABLE public.travel_proposals
  ADD COLUMN IF NOT EXISTS subtitle text,
  ADD COLUMN IF NOT EXISTS template_theme text DEFAULT 'editorial-flat',
  ADD COLUMN IF NOT EXISTS origin_iata text,
  ADD COLUMN IF NOT EXISTS destination_iata text,
  ADD COLUMN IF NOT EXISTS rooms_count integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS children_ages jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS airfare_per_adult_cents bigint,
  ADD COLUMN IF NOT EXISTS transfer_per_adult_cents bigint,
  ADD COLUMN IF NOT EXISTS transfers jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS cruises jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS tours jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS rooms jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS options jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS valid_until timestamptz,
  ADD COLUMN IF NOT EXISTS map_image_url text,
  ADD COLUMN IF NOT EXISTS captured_map_url text,
  ADD COLUMN IF NOT EXISTS custom_fields jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS source_listing_id uuid,
  ADD COLUMN IF NOT EXISTS source_listing_origin text,
  ADD COLUMN IF NOT EXISTS special_notes text,
  ADD COLUMN IF NOT EXISTS visibility_mode text DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS is_hidden boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS access_pin_hash text,
  ADD COLUMN IF NOT EXISTS snapshot_hash text,
  ADD COLUMN IF NOT EXISTS converted_trip_id uuid;

-- Força o PostgREST a recarregar o schema cache imediatamente após aplicar a migration.
NOTIFY pgrst, 'reload schema';
