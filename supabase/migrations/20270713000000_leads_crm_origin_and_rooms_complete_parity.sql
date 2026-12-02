-- ============================================================================
-- MIGRATION: Leads CRM Origin, Rooms & Hidden Raw Intent Complete Parity
-- Spec: SPEC-20261130-TRAVEL-INTENT-IMPORT-HYGIENE
-- Invariante: 100% ADITIVA, IDEMPOTENTE, ZERO-LOSS
-- ============================================================================

ALTER TABLE public.leads_crm
  ADD COLUMN IF NOT EXISTS origin_city TEXT,
  ADD COLUMN IF NOT EXISTS origin_iata TEXT,
  ADD COLUMN IF NOT EXISTS rooms_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS destination_of_interest TEXT,
  ADD COLUMN IF NOT EXISTS raw_intent_markdown TEXT;

-- Backfill seguro de origin_city <-> departure_city e destination_of_interest <-> destination
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'leads_crm' AND column_name = 'departure_city'
  ) THEN
    UPDATE public.leads_crm
       SET origin_city = COALESCE(origin_city, departure_city),
           departure_city = COALESCE(departure_city, origin_city)
     WHERE (origin_city IS NULL AND departure_city IS NOT NULL)
        OR (departure_city IS NULL AND origin_city IS NOT NULL);
  END IF;

  UPDATE public.leads_crm
     SET destination_of_interest = destination
   WHERE destination_of_interest IS NULL
     AND destination IS NOT NULL
     AND length(trim(destination)) > 0
     AND length(trim(destination)) <= 120;
END
$$;

NOTIFY pgrst, 'reload schema';
