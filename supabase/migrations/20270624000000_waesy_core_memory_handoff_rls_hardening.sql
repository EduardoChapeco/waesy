-- ============================================================================
-- WAESY CORE: 3-Layer Memory, Handoff Executive Summary, RLS & Index Hardening
-- Retrocompativel com todas as verticais (IF NOT EXISTS + defaults seguros)
-- ============================================================================

-- 1. Hardening RLS em customers_crm e limpeza de policies legadas em leads_crm
ALTER TABLE IF EXISTS public.customers_crm ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.customers_crm FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "customers_crm_staff_all" ON public.customers_crm;
CREATE POLICY "customers_crm_staff_all" ON public.customers_crm
  FOR ALL TO authenticated
  USING (
    public.has_workspace_role(
      store_id,
      ARRAY['owner', 'admin', 'manager', 'seller', 'support']
    )
  )
  WITH CHECK (
    public.has_workspace_role(
      store_id,
      ARRAY['owner', 'admin', 'manager', 'seller', 'support']
    )
  );

DROP POLICY IF EXISTS "leads_crm_store_isolation_select" ON public.leads_crm;
DROP POLICY IF EXISTS "leads_crm_store_isolation_all" ON public.leads_crm;

-- 2. Memoria em 3 Camadas em leads_crm e customers_crm (Core Multinicho)
ALTER TABLE IF EXISTS public.leads_crm
  ADD COLUMN IF NOT EXISTS structured_dossier jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS rolling_summary text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS rolling_summary_updated_at timestamptz;

ALTER TABLE IF EXISTS public.customers_crm
  ADD COLUMN IF NOT EXISTS structured_dossier jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS rolling_summary text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS rolling_summary_updated_at timestamptz;

-- 3. Extensao segura de copilot_semantic_memory para RAG por store_id / lead_id / thread_id
ALTER TABLE IF EXISTS public.copilot_semantic_memory
  ADD COLUMN IF NOT EXISTS store_id uuid REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS lead_id uuid REFERENCES public.leads_crm(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS thread_id uuid REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS memory_domain text NOT NULL DEFAULT 'general';

CREATE INDEX IF NOT EXISTS idx_copilot_semantic_memory_store_domain
  ON public.copilot_semantic_memory (store_id, memory_domain, created_at DESC)
  WHERE store_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_copilot_semantic_memory_lead_id
  ON public.copilot_semantic_memory (lead_id, created_at DESC)
  WHERE lead_id IS NOT NULL;

-- 4. Resumo Executivo de Handoff em chat_threads
ALTER TABLE IF EXISTS public.chat_threads
  ADD COLUMN IF NOT EXISTS handoff_executive_summary jsonb DEFAULT NULL;

-- 5. Persistencia de delay_hours em travel_flight_change_cases (ANAC 400)
ALTER TABLE IF EXISTS public.travel_flight_change_cases
  ADD COLUMN IF NOT EXISTS delay_hours numeric(6,2);
