-- Chronos Long-Term Semantic Customer Memory + Corporate Travel ESG/CO2 Metrics
-- Strictly additive: Zero-Trust multi-tenant isolation + security_invoker ESG view.
BEGIN;

CREATE TABLE IF NOT EXISTS public.customer_semantic_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers_crm(id) ON DELETE CASCADE,
  memory_type text NOT NULL CHECK (
    memory_type IN ('preference', 'restriction', 'budget_sensitivity', 'past_incident', 'route_preference', 'loyalty_note')
  ),
  fact_text text NOT NULL CHECK (length(trim(fact_text)) BETWEEN 3 AND 1000),
  confidence numeric(4,3) NOT NULL DEFAULT 0.850 CHECK (confidence BETWEEN 0 AND 1),
  source_ref text,
  is_public_safe boolean NOT NULL DEFAULT false,
  embedding_json jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_semantic_memories_store_customer
  ON public.customer_semantic_memories (store_id, customer_id, memory_type, updated_at DESC);

ALTER TABLE public.customer_semantic_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_semantic_memories FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_semantic_memories FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_semantic_memories TO service_role;

-- ESG / Carbon footprint & cost-center columns on tourism_trips (additive)
ALTER TABLE public.tourism_trips
  ADD COLUMN IF NOT EXISTS co2_emission_kg numeric(10,2) DEFAULT 0 CHECK (co2_emission_kg >= 0),
  ADD COLUMN IF NOT EXISTS distance_km numeric(10,1) DEFAULT 0 CHECK (distance_km >= 0),
  ADD COLUMN IF NOT EXISTS cost_center_code text;

CREATE OR REPLACE VIEW public.view_corporate_esg_monthly
WITH (security_invoker = true) AS
SELECT
  t.store_id,
  date_trunc('month', t.created_at) AS month_bucket,
  COALESCE(NULLIF(trim(t.cost_center_code), ''), 'UNASSIGNED') AS cost_center_code,
  count(*) AS trips_count,
  COALESCE(sum(t.distance_km), 0)::numeric(12,1) AS total_distance_km,
  COALESCE(sum(t.co2_emission_kg), 0)::numeric(12,2) AS total_co2_kg,
  ROUND(COALESCE(sum(t.co2_emission_kg), 0) / 21.0, 1) AS equivalent_trees_per_year
FROM public.tourism_trips t
GROUP BY t.store_id, date_trunc('month', t.created_at), COALESCE(NULLIF(trim(t.cost_center_code), ''), 'UNASSIGNED');

REVOKE ALL ON public.view_corporate_esg_monthly FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.view_corporate_esg_monthly TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
