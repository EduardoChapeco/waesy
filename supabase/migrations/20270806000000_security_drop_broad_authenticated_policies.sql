-- Security remediation: remove authenticated-only tenant bypasses and broad Storage policies.

BEGIN;

-- Sensitive ledger/audit tables have no direct tenant scope contract.
-- Authenticated clients must not read or mutate them; server-role BFF paths remain privileged.
ALTER TABLE IF EXISTS public.activation_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "alogs_select_auth" ON public.activation_logs;
ALTER TABLE IF EXISTS public.immutable_ledger_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ile_select_auth" ON public.immutable_ledger_entries;
REVOKE ALL ON TABLE public.activation_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.immutable_ledger_entries FROM anon, authenticated;

-- Tourism tenant tables: replace legacy all-authenticated policies with agency/store membership.
ALTER TABLE IF EXISTS public.corporate_rfps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "crfp_manage_staff" ON public.corporate_rfps;
CREATE POLICY "crfp_manage_staff" ON public.corporate_rfps
  FOR ALL TO authenticated
  USING (
    public.is_platform_admin()
    OR agency_id IN (
      SELECT a.id
      FROM public.agencies a
      JOIN public.store_members sm ON sm.store_id = a.store_id
      WHERE sm.profile_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.is_platform_admin()
    OR agency_id IN (
      SELECT a.id
      FROM public.agencies a
      JOIN public.store_members sm ON sm.store_id = a.store_id
      WHERE sm.profile_id = (SELECT auth.uid())
    )
  );

ALTER TABLE IF EXISTS public.boarding_rooming_list ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "brl_manage_staff" ON public.boarding_rooming_list;
CREATE POLICY "brl_manage_staff" ON public.boarding_rooming_list
  FOR ALL TO authenticated
  USING (
    public.is_platform_admin()
    OR agency_id IN (
      SELECT a.id
      FROM public.agencies a
      JOIN public.store_members sm ON sm.store_id = a.store_id
      WHERE sm.profile_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.is_platform_admin()
    OR agency_id IN (
      SELECT a.id
      FROM public.agencies a
      JOIN public.store_members sm ON sm.store_id = a.store_id
      WHERE sm.profile_id = (SELECT auth.uid())
    )
  );

ALTER TABLE IF EXISTS public.bus_seat_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "bsa_manage_staff" ON public.bus_seat_assignments;
CREATE POLICY "bsa_manage_staff" ON public.bus_seat_assignments
  FOR ALL TO authenticated
  USING (
    public.is_platform_admin()
    OR group_tour_id IN (
      SELECT gt.id
      FROM public.group_tours gt
      JOIN public.agencies a ON a.id = gt.agency_id
      JOIN public.store_members sm ON sm.store_id = a.store_id
      WHERE sm.profile_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.is_platform_admin()
    OR group_tour_id IN (
      SELECT gt.id
      FROM public.group_tours gt
      JOIN public.agencies a ON a.id = gt.agency_id
      JOIN public.store_members sm ON sm.store_id = a.store_id
      WHERE sm.profile_id = (SELECT auth.uid())
    )
  );

-- Storage: remove legacy bucket-wide insert/update/delete policies and replace them
-- with path-prefix authorization against the authenticated user's tenant membership.
DROP POLICY IF EXISTS "media_authenticated_insert" ON storage.objects;
DROP POLICY IF EXISTS "media_authenticated_update" ON storage.objects;
DROP POLICY IF EXISTS "media_authenticated_delete" ON storage.objects;

CREATE POLICY "media_authenticated_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN (
      'avatars', 'covers', 'banners', 'brand-assets', 'classifieds',
      'classified-media', 'cms-media', 'destination-media', 'post-media',
      'product-media', 'public_media', 'store-assets'
    )
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR EXISTS (
        SELECT 1
        FROM public.store_members sm
        WHERE sm.profile_id = (SELECT auth.uid())
          AND sm.store_id::text = (storage.foldername(name))[1]
      )
      OR EXISTS (
        SELECT 1
        FROM public.store_members sm
        WHERE sm.profile_id = (SELECT auth.uid())
          AND sm.store_id::text = (storage.foldername(name))[2]
      )
    )
  );

CREATE POLICY "media_authenticated_update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id IN (
      'avatars', 'covers', 'banners', 'brand-assets', 'classifieds',
      'classified-media', 'cms-media', 'destination-media', 'post-media',
      'product-media', 'public_media', 'store-assets'
    )
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR EXISTS (
        SELECT 1
        FROM public.store_members sm
        WHERE sm.profile_id = (SELECT auth.uid())
          AND sm.store_id::text IN (
            (storage.foldername(name))[1],
            (storage.foldername(name))[2]
          )
      )
    )
  )
  WITH CHECK (
    bucket_id IN (
      'avatars', 'covers', 'banners', 'brand-assets', 'classifieds',
      'classified-media', 'cms-media', 'destination-media', 'post-media',
      'product-media', 'public_media', 'store-assets'
    )
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR EXISTS (
        SELECT 1
        FROM public.store_members sm
        WHERE sm.profile_id = (SELECT auth.uid())
          AND sm.store_id::text IN (
            (storage.foldername(name))[1],
            (storage.foldername(name))[2]
          )
      )
    )
  );

CREATE POLICY "media_authenticated_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id IN (
      'avatars', 'covers', 'banners', 'brand-assets', 'classifieds',
      'classified-media', 'cms-media', 'destination-media', 'post-media',
      'product-media', 'public_media', 'store-assets'
    )
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR EXISTS (
        SELECT 1
        FROM public.store_members sm
        WHERE sm.profile_id = (SELECT auth.uid())
          AND sm.store_id::text IN (
            (storage.foldername(name))[1],
            (storage.foldername(name))[2]
          )
      )
    )
  );

COMMIT;
