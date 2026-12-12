-- Migration: 20270726000000_viability_rls_and_storage_policies.sql
-- Completa políticas RLS de atualização/exclusão em market_viability_studies,
-- exclusão em store_viability_studies e políticas RLS em storage.objects para viability-reports.

BEGIN;

-- 1. market_viability_studies: permitir SELECT/INSERT/UPDATE/DELETE por dono ou staff da loja
DROP POLICY IF EXISTS "Users can update own viability studies" ON public.market_viability_studies;
CREATE POLICY "Users can update own viability studies"
  ON public.market_viability_studies
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = user_id
    OR store_id IN (
      SELECT wm.store_id FROM public.workspace_members wm
      WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    OR store_id IN (
      SELECT wm.store_id FROM public.workspace_members wm
      WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own viability studies" ON public.market_viability_studies;
CREATE POLICY "Users can delete own viability studies"
  ON public.market_viability_studies
  FOR DELETE
  TO authenticated
  USING (
    auth.uid() = user_id
    OR store_id IN (
      SELECT wm.store_id FROM public.workspace_members wm
      WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
    )
  );

-- 2. store_viability_studies: permitir DELETE por dono ou staff da loja
DROP POLICY IF EXISTS "store_viability_studies_delete_own" ON public.store_viability_studies;
CREATE POLICY "store_viability_studies_delete_own"
  ON public.store_viability_studies
  FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR store_id IN (
      SELECT wm.store_id FROM public.workspace_members wm
      WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
    )
  );

-- 3. Storage bucket viability-reports: políticas completas para authenticated (Invariante B.32)
INSERT INTO storage.buckets (id, name, public)
VALUES ('viability-reports', 'viability-reports', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "viability_reports_public_read" ON storage.objects;
CREATE POLICY "viability_reports_public_read"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'viability-reports'
    AND (
      (storage.foldername(name))[1] = 'user-' || auth.uid()::text
      OR (storage.foldername(name))[1] IN (
        SELECT s.id::text FROM public.stores s WHERE s.owner_id = auth.uid()
      )
      OR (storage.foldername(name))[1] IN (
        SELECT wm.store_id::text FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "viability_reports_auth_insert" ON storage.objects;
CREATE POLICY "viability_reports_auth_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'viability-reports'
    AND (
      (storage.foldername(name))[1] = 'user-' || auth.uid()::text
      OR (storage.foldername(name))[1] IN (
        SELECT s.id::text FROM public.stores s WHERE s.owner_id = auth.uid()
      )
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
      (storage.foldername(name))[1] = 'user-' || auth.uid()::text
      OR (storage.foldername(name))[1] IN (
        SELECT s.id::text FROM public.stores s WHERE s.owner_id = auth.uid()
      )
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
      (storage.foldername(name))[1] = 'user-' || auth.uid()::text
      OR (storage.foldername(name))[1] IN (
        SELECT s.id::text FROM public.stores s WHERE s.owner_id = auth.uid()
      )
      OR (storage.foldername(name))[1] IN (
        SELECT wm.store_id::text FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid() OR wm.profile_id = auth.uid()
      )
    )
  );

COMMIT;
