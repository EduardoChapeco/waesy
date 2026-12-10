-- Migration: 20270802000000_viability_rls_and_schema_parity.sql
-- Fecha isolamento por pasta no bucket viability-reports, libera INSERT por staff
-- em market_viability_studies e sincroniza colunas top-level entre
-- market_viability_studies e store_viability_studies.

BEGIN;

-- 1. market_viability_studies: INSERT multi-tenant (autor ou membro do workspace)
DROP POLICY IF EXISTS "Users can insert own viability studies" ON public.market_viability_studies;
CREATE POLICY "Users can insert own viability studies"
  ON public.market_viability_studies
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    OR store_id IN (
      SELECT wm.store_id FROM public.workspace_members wm
      WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
    )
  );

-- 2. Sincronizar colunas top-level faltantes em market_viability_studies
ALTER TABLE IF EXISTS public.market_viability_studies
  ADD COLUMN IF NOT EXISTS sexy_canvas JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS porter_five_forces JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS tactical_recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS ibge_population INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ibge_per_capita_income_brl NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ibge_density_hab_km2 NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ibge_vehicle_fleet INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ibge_schooling_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS advisor_history JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 3. Garantir colunas v4 e advisor_history em store_viability_studies
ALTER TABLE IF EXISTS public.store_viability_studies
  ADD COLUMN IF NOT EXISTS operating_model TEXT,
  ADD COLUMN IF NOT EXISTS service_facilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS financial_viability JSONB,
  ADD COLUMN IF NOT EXISTS neighborhood_flow JSONB,
  ADD COLUMN IF NOT EXISTS innovation_experience JSONB,
  ADD COLUMN IF NOT EXISTS data_completeness JSONB,
  ADD COLUMN IF NOT EXISTS advisor_history JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 4. Isolamento estrito por pasta de tenant/usuário no bucket viability-reports
DROP POLICY IF EXISTS "viability_reports_auth_insert" ON storage.objects;
CREATE POLICY "viability_reports_auth_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'viability-reports'
    AND (
      (storage.foldername(name))[1] = ('user-' || auth.uid()::text)
      OR (storage.foldername(name))[1] IN (
        SELECT wm.store_id::text FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "viability_reports_auth_update" ON storage.objects;
CREATE POLICY "viability_reports_auth_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'viability-reports'
    AND (
      (storage.foldername(name))[1] = ('user-' || auth.uid()::text)
      OR (storage.foldername(name))[1] IN (
        SELECT wm.store_id::text FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    bucket_id = 'viability-reports'
    AND (
      (storage.foldername(name))[1] = ('user-' || auth.uid()::text)
      OR (storage.foldername(name))[1] IN (
        SELECT wm.store_id::text FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "viability_reports_auth_delete" ON storage.objects;
CREATE POLICY "viability_reports_auth_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'viability-reports'
    AND (
      (storage.foldername(name))[1] = ('user-' || auth.uid()::text)
      OR (storage.foldername(name))[1] IN (
        SELECT wm.store_id::text FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
      )
    )
  );

COMMIT;
