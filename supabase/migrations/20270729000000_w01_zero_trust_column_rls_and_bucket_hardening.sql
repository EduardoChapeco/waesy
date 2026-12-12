-- ============================================================================
-- MIGRATION: 20270729000000_w01_zero_trust_column_rls_and_bucket_hardening.sql
-- SCOPE: Waesy W01 Security, RLS, PII Column & Storage Bucket Hardening (Idempotent)
-- GOALS:
--   SEC-001: Remove image/svg+xml from public buckets (home-categories, store-assets)
--   SEC-002: Block unbounded public INSERT WITH CHECK (true) on mobility_requests
--   SEC-003: Scope carona_segment_bookings SELECT to participants & ride driver
--   SEC-004: Revoke table-wide qual=true SELECT on delivery_runs & classified_delivery_dispatches
--   SEC-005: Revoke sensitive PII column SELECT grants from anon on profiles & stores,
--            drop permissive profiles_select_canonical & restrict travel_rooming_allocations / trip_seat_reservations
--   SEC-006: Scope lawsuit_movements, jus_demands & reputation_complaints public exposure
--   SEC-007: Enforce explicit safe MIME whitelists on 10 public media buckets
-- ============================================================================

BEGIN;

-- ── 1. Storage Buckets: SVG removal + public media MIME allowlists (SEC-001, SEC-007) ──
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    -- Remove image/svg+xml from public icon/store asset buckets to neutralize Stored XSS
    UPDATE storage.buckets
    SET
      public = true,
      allowed_mime_types = ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
    WHERE id IN ('home-categories', 'store-assets');

    -- Lock MIME allowlists on 10 public image/avatar/banner buckets
    UPDATE storage.buckets
    SET
      public = true,
      allowed_mime_types = ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
    WHERE id IN ('avatars', 'banners', 'brand-assets');

    -- Lock MIME allowlists on 7 public multi-media storefront/community buckets
    UPDATE storage.buckets
    SET
      public = true,
      allowed_mime_types = ARRAY[
        'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
        'video/mp4', 'video/webm', 'video/quicktime'
      ]
    WHERE id IN (
      'classifieds', 'cms-media', 'destination-media',
      'post-media', 'product-media', 'public_media', 'social'
    );
  END IF;
END $$;

-- ── 2. mobility_requests: Block anonymous direct INSERT bypassing debt barrier (SEC-002) ──
DO $$
BEGIN
  IF to_regclass('public.mobility_requests') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Customers can create requests" ON public.mobility_requests;
    DROP POLICY IF EXISTS "mobility_requests_authenticated_customer_insert" ON public.mobility_requests;

    CREATE POLICY "mobility_requests_authenticated_customer_insert"
      ON public.mobility_requests
      FOR INSERT
      TO authenticated
      WITH CHECK (
        (SELECT auth.uid()) IS NOT NULL
        AND customer_id = (SELECT auth.uid())
      );
  END IF;
END $$;

-- ── 3. carona_segment_bookings: Restrict SELECT to participant or ride driver (SEC-003) ──
DO $$
BEGIN
  IF to_regclass('public.carona_segment_bookings') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Participants view segment bookings" ON public.carona_segment_bookings;
    DROP POLICY IF EXISTS "carona_segment_bookings_participant_select" ON public.carona_segment_bookings;

    CREATE POLICY "carona_segment_bookings_participant_select"
      ON public.carona_segment_bookings
      FOR SELECT
      TO authenticated
      USING (
        public.is_platform_admin()
        OR passenger_id = (SELECT auth.uid())
        OR ride_id IN (
          SELECT cr.id FROM public.carona_rides cr
          WHERE cr.driver_id = (SELECT auth.uid())
        )
      );
  END IF;
END $$;

-- ── 4. delivery_runs & classified_delivery_dispatches: Lock token-based dumps (SEC-004) ──
DO $$
BEGIN
  IF to_regclass('public.delivery_runs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "delivery_runs_public_read_by_token" ON public.delivery_runs;
    DROP POLICY IF EXISTS "delivery_runs_staff_or_courier_select" ON public.delivery_runs;

    CREATE POLICY "delivery_runs_staff_or_courier_select"
      ON public.delivery_runs
      FOR SELECT
      TO authenticated
      USING (
        public.is_platform_admin()
        OR courier_id = (SELECT auth.uid())
        OR public.is_store_staff(store_id)
      );
  END IF;

  IF to_regclass('public.classified_delivery_dispatches') IS NOT NULL THEN
    DROP POLICY IF EXISTS "classified_dispatches_select_token" ON public.classified_delivery_dispatches;
    DROP POLICY IF EXISTS "classified_dispatches_staff_or_courier_select" ON public.classified_delivery_dispatches;

    CREATE POLICY "classified_dispatches_staff_or_courier_select"
      ON public.classified_delivery_dispatches
      FOR SELECT
      TO authenticated
      USING (
        public.is_platform_admin()
        OR courier_id = (SELECT auth.uid())
        OR public.is_store_staff(store_id)
      );
  END IF;
END $$;

-- ── 5. travel_rooming_allocations & trip_seat_reservations: Eliminate guest PII dump (SEC-005) ──
DO $$
BEGIN
  IF to_regclass('public.travel_rooming_allocations') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Public view travel_rooming_allocations" ON public.travel_rooming_allocations;
  END IF;

  IF to_regclass('public.trip_seat_reservations') IS NOT NULL THEN
    DROP POLICY IF EXISTS "trip_seat_reservations_public_read" ON public.trip_seat_reservations;
    DROP POLICY IF EXISTS "trip_seat_reservations_staff_select" ON public.trip_seat_reservations;

    CREATE POLICY "trip_seat_reservations_staff_select"
      ON public.trip_seat_reservations
      FOR SELECT
      TO authenticated
      USING (
        public.is_platform_admin()
        OR EXISTS (
          SELECT 1 FROM public.tourism_experiences te
          WHERE te.id = trip_seat_reservations.experience_id
            AND public.is_store_staff(te.store_id)
        )
      );
  END IF;
END $$;

-- ── 6. jus_demands, lawsuit_movements & reputation_complaints: Scope direct table exposure (SEC-006) ──
DO $$
BEGIN
  IF to_regclass('public.jus_demands') IS NOT NULL THEN
    DROP POLICY IF EXISTS "jus_demands_public_read" ON public.jus_demands;
    DROP POLICY IF EXISTS "jus_demands_owner_or_admin_select" ON public.jus_demands;

    CREATE POLICY "jus_demands_owner_or_admin_select"
      ON public.jus_demands
      FOR SELECT
      TO authenticated
      USING (
        profile_id = (SELECT auth.uid())
        OR public.is_platform_admin()
      );
  END IF;

  IF to_regclass('public.lawsuit_movements') IS NOT NULL THEN
    DROP POLICY IF EXISTS "lawsuit_movements_public_read" ON public.lawsuit_movements;
    DROP POLICY IF EXISTS "lawsuit_movements_scoped_select" ON public.lawsuit_movements;

    CREATE POLICY "lawsuit_movements_scoped_select"
      ON public.lawsuit_movements
      FOR SELECT
      TO authenticated
      USING (
        public.is_platform_admin()
        OR EXISTS (
          SELECT 1 FROM public.mined_lawsuits ml
          WHERE ml.id = lawsuit_movements.lawsuit_id
            AND ml.linked_profile_id = (SELECT auth.uid())
        )
      );
  END IF;

  IF to_regclass('public.reputation_complaints') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Consumidores podem registrar reclamacoes" ON public.reputation_complaints;
    DROP POLICY IF EXISTS "reputation_complaints_auth_insert" ON public.reputation_complaints;

    CREATE POLICY "reputation_complaints_auth_insert"
      ON public.reputation_complaints
      FOR INSERT
      TO authenticated
      WITH CHECK ((SELECT auth.uid()) IS NOT NULL);

    -- Revoke sensitive consumer contact/document columns from anon PostgREST direct SELECT
    REVOKE SELECT ON public.reputation_complaints FROM anon;
    GRANT SELECT (
      id, store_id, protocol_number, consumer_name, title, description,
      evidence_urls, status, consumer_score, would_buy_again, created_at, updated_at
    ) ON public.reputation_complaints TO anon;
  END IF;
END $$;

-- ── 7. profiles & stores: Close unauthenticated PII & secret column grants (SEC-005) ──
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    -- Drop world-readable profiles policy so authenticated users only see their own row (or platform_admin)
    DROP POLICY IF EXISTS "profiles_select_canonical" ON public.profiles;

    -- Restrict anon column privileges explicitly to non-PII public profile projection
    REVOKE SELECT ON public.profiles FROM anon;
    GRANT SELECT (
      id, full_name, username, active_creator_handle, avatar_url, cover_url,
      bio, biolinks, badges, city, state, website, instagram, social_links,
      is_verified, is_anonymous, privacy_mode, profile_mode, profile_type,
      featured_banner_url, featured_banner_link, occupation, approval_status, created_at, updated_at
    ) ON public.profiles TO anon;
  END IF;

  IF to_regclass('public.stores') IS NOT NULL THEN
    -- Preserve storefront queries via getAnonServerClient while strictly blocking hash/KB/IP columns
    REVOKE SELECT ON public.stores FROM anon, authenticated;
    GRANT SELECT (
      id, name, slug, description, address, city, state, zip_code,
      logo_url, banner_url, avatar_url, phone, email, cnpj, settings,
      business_hours, social_links, primary_niche_id, only_catalog_mode,
      is_active, is_ghost, is_hidden_from_directory, is_platform_root,
      is_press_consortium, marketplace_commission_enabled, organization_id,
      payment_instructions, pix_key, plan_tier, subscription_plan,
      seo_title, seo_description, seo_keywords, access_type,
      claim_status, claimed_at, claimed_by, gmb_location_id, gmb_place_id,
      google_rating, google_review_count, enabled_modules, source_listing_id,
      ai_sales_agent_enabled, context_profile_id, press_accreditation_status,
      press_approved_at, created_at, updated_at
    ) ON public.stores TO anon, authenticated;
  END IF;
END $$;

COMMIT;
