-- Migration: 20270803000000_branded_app_zero_trust_rls_and_storage_tenant_isolation.sql
-- Propósito:
--   1. Aplicar ENABLE + FORCE ROW LEVEL SECURITY em todas as tabelas do App Próprio.
--   2. Garantir isolamento multi-tenant estrito em store_app_client_tokens, store_pwa_configs,
--      store_page_sections, store_promotional_flyers, lead_forms e store_support_tickets.
--   3. Endurecer políticas RLS do bucket 'store-assets' com isolamento de tenant e proibição de SVG.

BEGIN;

-- 1. FORCE ROW LEVEL SECURITY nas tabelas do ecossistema App Próprio (idempotente)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'public.store_pwa_configs',
    'public.store_page_sections',
    'public.store_app_client_tokens',
    'public.store_promotional_flyers',
    'public.lead_forms',
    'public.store_support_tickets'
  ]
  LOOP
    IF to_regclass(tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;

-- 2. Política estrita de gerenciamento multi-tenant em store_page_sections
DROP POLICY IF EXISTS "store_page_sections_tenant_manage" ON public.store_page_sections;
CREATE POLICY "store_page_sections_tenant_manage"
  ON public.store_page_sections
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workspace_members wm
      WHERE wm.store_id = store_page_sections.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
    )
    OR EXISTS (
      SELECT 1
      FROM public.stores s
      WHERE s.id = store_page_sections.store_id
        AND s.claimed_by = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workspace_members wm
      WHERE wm.store_id = store_page_sections.store_id
        AND wm.user_id = auth.uid()
        AND wm.is_active = true
    )
    OR EXISTS (
      SELECT 1
      FROM public.stores s
      WHERE s.id = store_page_sections.store_id
        AND s.claimed_by = auth.uid()
    )
  );

-- 3. Política estrita de leitura pública apenas de seções ativas
DROP POLICY IF EXISTS "store_page_sections_public_active_read" ON public.store_page_sections;
CREATE POLICY "store_page_sections_public_active_read"
  ON public.store_page_sections
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

-- 4. Hardening do bucket 'store-assets': bloquear image/svg+xml e restringir mutações por tenant
UPDATE storage.buckets
SET
  public = true,
  file_size_limit = GREATEST(COALESCE(file_size_limit, 0), 20971520),
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
    'video/mp4',
    'video/webm'
  ]
WHERE id = 'store-assets';

DROP POLICY IF EXISTS "store_assets_tenant_delete_strict" ON storage.objects;
CREATE POLICY "store_assets_tenant_delete_strict"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'store-assets'
    AND (
      owner = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid()
          AND wm.is_active = true
          AND (storage.foldername(name))[1] = wm.store_id::text
      )
      OR EXISTS (
        SELECT 1
        FROM public.stores s
        WHERE s.claimed_by = auth.uid()
          AND (storage.foldername(name))[1] = s.id::text
      )
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
