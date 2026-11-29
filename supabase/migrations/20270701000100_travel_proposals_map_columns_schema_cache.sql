-- Colunas de mapa da proposta usadas por insert/update/render (travel-proposal.functions.ts).
-- captured_map_url nunca foi criada: causava "Could not find the 'captured_map_url' column ... schema cache".
ALTER TABLE public.travel_proposals
  ADD COLUMN IF NOT EXISTS map_image_url text,
  ADD COLUMN IF NOT EXISTS captured_map_url text;

-- Colunas que o codigo grava e que o fallback antigo tratava como opcionais: garante existencia.
ALTER TABLE public.travel_proposals
  ADD COLUMN IF NOT EXISTS origin_iata text,
  ADD COLUMN IF NOT EXISTS destination_iata text,
  ADD COLUMN IF NOT EXISTS rooms_count integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS children_ages jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS airfare_per_adult_cents bigint,
  ADD COLUMN IF NOT EXISTS transfer_per_adult_cents bigint;

-- Recarrega o cache de schema do PostgREST imediatamente.
NOTIFY pgrst, 'reload schema';
