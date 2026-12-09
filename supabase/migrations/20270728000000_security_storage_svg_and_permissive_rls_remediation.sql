-- Micro-Onda 1.3: Storage SVG Removal, Private Bucket Hardening & Permissive RLS Remediation (Idempotent)

BEGIN;

-- 1. Remover 'image/svg+xml' de buckets sensíveis (previne SVG XSS armazenado) e tornar privados buckets restritos
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    UPDATE storage.buckets
    SET
      public = false,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
    WHERE id IN (
      'payment-proofs', 'rma-proofs', 'legal-documents', 'receipts',
      'order-receipts', 'identity-vault', 'Fiscal_Certificates', 'viability-reports'
    );

    UPDATE storage.buckets
    SET
      public = false,
      allowed_mime_types = ARRAY[
        'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'application/pdf', 'text/plain', 'text/csv',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/zip'
      ]
    WHERE id IN ('copilot-uploads', 'task-attachments', 'support-attachments');
  END IF;
END $$;

-- 2. Substituir políticas abertas de storage.objects em viability-reports por isolamento estrito por usuário/loja
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "viability_reports_public_read" ON storage.objects;
    DROP POLICY IF EXISTS "viability_reports_auth_insert" ON storage.objects;
    DROP POLICY IF EXISTS "viability_reports_auth_update" ON storage.objects;
    DROP POLICY IF EXISTS "viability_reports_auth_delete" ON storage.objects;

    CREATE POLICY "viability_reports_tenant_select"
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'viability-reports'
        AND (
          (storage.foldername(name))[1] = (SELECT auth.uid())::text
          OR EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE (wm.user_id = (SELECT auth.uid()) OR wm.profile_id = (SELECT auth.uid()))
              AND wm.store_id::text = (storage.foldername(name))[1]
          )
        )
      );

    CREATE POLICY "viability_reports_tenant_insert"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'viability-reports'
        AND (
          (storage.foldername(name))[1] = (SELECT auth.uid())::text
          OR EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE (wm.user_id = (SELECT auth.uid()) OR wm.profile_id = (SELECT auth.uid()))
              AND wm.store_id::text = (storage.foldername(name))[1]
          )
        )
      );

    CREATE POLICY "viability_reports_tenant_update"
      ON storage.objects
      FOR UPDATE
      TO authenticated
      USING (
        bucket_id = 'viability-reports'
        AND (
          (storage.foldername(name))[1] = (SELECT auth.uid())::text
          OR EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE (wm.user_id = (SELECT auth.uid()) OR wm.profile_id = (SELECT auth.uid()))
              AND wm.store_id::text = (storage.foldername(name))[1]
          )
        )
      );

    CREATE POLICY "viability_reports_tenant_delete"
      ON storage.objects
      FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'viability-reports'
        AND (
          (storage.foldername(name))[1] = (SELECT auth.uid())::text
          OR EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE (wm.user_id = (SELECT auth.uid()) OR wm.profile_id = (SELECT auth.uid()))
              AND wm.store_id::text = (storage.foldername(name))[1]
          )
        )
      );
  END IF;
END $$;

-- 3. Endurecer delivery_proofs (remove INSERT WITH CHECK (TRUE) irrestrito; gravação via BFF service_role ou staff)
DO $$
BEGIN
  IF to_regclass('public.delivery_proofs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "magic_link_insert_proof" ON public.delivery_proofs;

    DROP POLICY IF EXISTS "staff_insert_delivery_proofs" ON public.delivery_proofs;
    CREATE POLICY "staff_insert_delivery_proofs"
      ON public.delivery_proofs
      FOR INSERT
      TO authenticated
      WITH CHECK (
        magic_link_id IN (
          SELECT dml.id FROM public.delivery_magic_links dml
          WHERE dml.store_id IN (
            SELECT wm.store_id FROM public.workspace_members wm
            WHERE (wm.profile_id = (SELECT auth.uid()) OR wm.user_id = (SELECT auth.uid()))
              AND wm.role IN ('owner', 'admin', 'manager', 'seller')
          )
        )
      );
  END IF;
END $$;

-- 4. Endurecer customer_loyalty_cards & store_table_reservations (remover SELECT USING (true) / INSERT WITH CHECK (true) anônimo direto; acesso via BFF service_role ou staff)
DO $$
BEGIN
  IF to_regclass('public.customer_loyalty_cards') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Public create or view loyalty cards by token" ON public.customer_loyalty_cards;
    DROP POLICY IF EXISTS "Public insert loyalty card" ON public.customer_loyalty_cards;
  END IF;

  IF to_regclass('public.store_table_reservations') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Public insert table reservations" ON public.store_table_reservations;
  END IF;
END $$;

COMMIT;
