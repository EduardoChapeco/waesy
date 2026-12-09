-- Security Audit Remediation (D1, D2, D3, D4) — Idempotent
-- 1. D1: Hardening storage.objects INSERT policy & allowed_mime_types on sensitive buckets
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    UPDATE storage.buckets
    SET allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml', 'application/pdf']
    WHERE id IN (
      'payment-proofs', 'rma-proofs', 'legal-documents', 'receipts',
      'order-receipts', 'identity-vault', 'Fiscal_Certificates'
    )
    AND allowed_mime_types IS NULL;
  END IF;

  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "media_authenticated_insert_civil_and_tenant" ON storage.objects;

    -- Buckets públicos de mídia e catálogo: exige prefixo com auth.uid() ou vínculo de staff na loja
    CREATE POLICY "media_authenticated_insert_public_buckets"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        (SELECT auth.uid()) IS NOT NULL
        AND bucket_id IN (
          'store-assets', 'product-media', 'classifieds-media', 'feed-media',
          'avatars', 'user-avatars', 'banners', 'brand-assets',
          'cms-media', 'curated-media', 'copilot-uploads', 'public-assets',
          'marketplace-media', 'tourism-media', 'event-media', 'resume-assets'
        )
        AND (
          (storage.foldername(name))[1] = (SELECT auth.uid())::text
          OR EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.user_id = (SELECT auth.uid())
              AND wm.store_id::text = (storage.foldername(name))[1]
          )
        )
      );

    -- Buckets privados/sensíveis: exige que o primeiro segmento do caminho seja auth.uid() ou store_id do membro
    CREATE POLICY "media_authenticated_insert_sensitive_buckets"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        (SELECT auth.uid()) IS NOT NULL
        AND bucket_id IN (
          'Fiscal_Certificates', 'legal-documents', 'receipts', 'order-receipts',
          'payment-proofs', 'rma-proofs', 'identity-vault'
        )
        AND (
          (storage.foldername(name))[1] = (SELECT auth.uid())::text
          OR EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.user_id = (SELECT auth.uid())
              AND wm.store_id::text = (storage.foldername(name))[1]
          )
        )
      );
  END IF;
END $$;

-- 2. D2: Restringir leitura direta de employer_reviews a authenticated (autor/admin); leitura pública via v_public_employer_reviews
DO $$
BEGIN
  IF to_regclass('public.employer_reviews') IS NOT NULL THEN
    DROP POLICY IF EXISTS "employer_reviews_authenticated_read_own_or_published" ON public.employer_reviews;
    CREATE POLICY "employer_reviews_authenticated_read_own_or_admin"
      ON public.employer_reviews
      FOR SELECT
      TO authenticated
      USING (
        (SELECT auth.uid()) = user_id
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND p.role IN ('platform_admin', 'master')
        )
      );
  END IF;
END $$;

-- 3. D3: Revogar EXECUTE público/anon/authenticated das RPCs SECURITY DEFINER de consentimento de leads (acesso via BFF service_role)
DO $$
BEGIN
  IF to_regprocedure('public.get_public_lead_consent_bundle(uuid)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.get_public_lead_consent_bundle(uuid) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.get_public_lead_consent_bundle(uuid) TO service_role;
  END IF;
  IF to_regprocedure('public.record_public_lead_consent(uuid, uuid, jsonb)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.record_public_lead_consent(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.record_public_lead_consent(uuid, uuid, jsonb) TO service_role;
  END IF;
END $$;

-- 4. D4: Revogar EXECUTE de authenticated/anon/PUBLIC na função de purge de snapshots
DO $$
BEGIN
  IF to_regprocedure('public.purge_expired_travel_snapshots_and_telemetry()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.purge_expired_travel_snapshots_and_telemetry() FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.purge_expired_travel_snapshots_and_telemetry() TO service_role;
  END IF;
END $$;
