-- ============================================================================
-- MIGRATION: 20270730000000_w03_intake_tables_and_moderation_rls_hardening.sql
-- SCOPE: Waesy W03 Public Intake Tables, Event RSVPs & Moderation RLS Hardening
-- GOALS:
--   SEC-008: Close direct PostgREST anonymous WITH CHECK (true) INSERT bypasses
--            on travel_quotes, directory_inquiries, job_applications,
--            store_reputation_claims, moderation_reports & forensic_audit_events
--            (all public storefront submissions flow through BFF service_role).
--   SEC-009: Fix cross-tenant privilege escalation on moderation_reports where
--            any tenant's workspace_members(owner/admin) could read all platform
--            moderation reports; restrict global moderation access to platform_admin.
--   SEC-010: Scope event_rsvps SELECT/INSERT to authenticated owner/staff/platform_admin
--            instead of global USING (true) / anonymous session_fingerprint forgery.
-- ============================================================================

BEGIN;

-- ── 1. travel_quotes: Block anonymous direct INSERT bypassing BFF validation ──
DO $$
BEGIN
  IF to_regclass('public.travel_quotes') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Qualquer visitante pode enviar uma cotação de viagem" ON public.travel_quotes;
    DROP POLICY IF EXISTS "travel_quotes_authenticated_insert" ON public.travel_quotes;

    CREATE POLICY "travel_quotes_authenticated_insert"
      ON public.travel_quotes
      FOR INSERT
      TO authenticated
      WITH CHECK ((SELECT auth.uid()) IS NOT NULL);
  END IF;
END $$;

-- ── 2. directory_inquiries: Require authenticated owner for direct PostgREST INSERT ──
DO $$
BEGIN
  IF to_regclass('public.directory_inquiries') IS NOT NULL THEN
    DROP POLICY IF EXISTS "inquiries_public_insert" ON public.directory_inquiries;
    DROP POLICY IF EXISTS "inquiries_authenticated_insert" ON public.directory_inquiries;

    CREATE POLICY "inquiries_authenticated_insert"
      ON public.directory_inquiries
      FOR INSERT
      TO authenticated
      WITH CHECK (
        (SELECT auth.uid()) IS NOT NULL
        AND (profile_id IS NULL OR profile_id = (SELECT auth.uid()))
      );
  END IF;
END $$;

-- ── 3. job_applications: Enforce candidate_profile_id = auth.uid() on direct INSERT ──
DO $$
BEGIN
  IF to_regclass('public.job_applications') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Candidatos podem submeter candidaturas" ON public.job_applications;
    DROP POLICY IF EXISTS "job_applications_candidate_insert" ON public.job_applications;

    CREATE POLICY "job_applications_candidate_insert"
      ON public.job_applications
      FOR INSERT
      TO authenticated
      WITH CHECK (
        (SELECT auth.uid()) IS NOT NULL
        AND candidate_profile_id = (SELECT auth.uid())
      );
  END IF;
END $$;

-- ── 4. store_reputation_claims: Require authenticated session on direct INSERT ──
DO $$
BEGIN
  IF to_regclass('public.store_reputation_claims') IS NOT NULL THEN
    DROP POLICY IF EXISTS "public_create_reputation_claim" ON public.store_reputation_claims;
    DROP POLICY IF EXISTS "reputation_claims_authenticated_insert" ON public.store_reputation_claims;

    CREATE POLICY "reputation_claims_authenticated_insert"
      ON public.store_reputation_claims
      FOR INSERT
      TO authenticated
      WITH CHECK ((SELECT auth.uid()) IS NOT NULL);
  END IF;
END $$;

-- ── 5. moderation_reports: Close cross-tenant admin escalation & anon INSERT flood ──
DO $$
BEGIN
  IF to_regclass('public.moderation_reports') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Allow public insert of moderation reports" ON public.moderation_reports;
    DROP POLICY IF EXISTS "Admins can view and manage moderation reports" ON public.moderation_reports;
    DROP POLICY IF EXISTS "moderation_reports_authenticated_insert" ON public.moderation_reports;
    DROP POLICY IF EXISTS "moderation_reports_platform_admin_all" ON public.moderation_reports;

    CREATE POLICY "moderation_reports_authenticated_insert"
      ON public.moderation_reports
      FOR INSERT
      TO authenticated
      WITH CHECK (
        (SELECT auth.uid()) IS NOT NULL
        AND (reporter_profile_id IS NULL OR reporter_profile_id = (SELECT auth.uid()))
      );

    CREATE POLICY "moderation_reports_platform_admin_all"
      ON public.moderation_reports
      FOR ALL
      TO authenticated
      USING (public.is_platform_admin())
      WITH CHECK (public.is_platform_admin());
  END IF;
END $$;

-- ── 6. event_rsvps: Remove USING (true) & unauthenticated fingerprint stuffing ──
DO $$
BEGIN
  IF to_regclass('public.event_rsvps') IS NOT NULL THEN
    DROP POLICY IF EXISTS "event_rsvps_public_read" ON public.event_rsvps;
    DROP POLICY IF EXISTS "event_rsvps_insert_all" ON public.event_rsvps;
    DROP POLICY IF EXISTS "event_rsvps_owner_or_staff_select" ON public.event_rsvps;
    DROP POLICY IF EXISTS "event_rsvps_authenticated_insert" ON public.event_rsvps;

    CREATE POLICY "event_rsvps_owner_or_staff_select"
      ON public.event_rsvps
      FOR SELECT
      TO authenticated
      USING (
        public.is_platform_admin()
        OR (user_id IS NOT NULL AND user_id = (SELECT auth.uid()))
        OR EXISTS (
          SELECT 1 FROM public.events e
          WHERE e.id = event_rsvps.event_id
            AND e.store_id IS NOT NULL
            AND public.is_store_staff(e.store_id)
        )
      );

    CREATE POLICY "event_rsvps_authenticated_insert"
      ON public.event_rsvps
      FOR INSERT
      TO authenticated
      WITH CHECK (
        public.is_platform_admin()
        OR (user_id IS NOT NULL AND user_id = (SELECT auth.uid()))
      );
  END IF;
END $$;

-- ── 7. forensic_audit_events: Restrict direct INSERT away from anon WITH CHECK (true) ──
DO $$
BEGIN
  IF to_regclass('public.forensic_audit_events') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Anyone can insert forensic audit events" ON public.forensic_audit_events;
    DROP POLICY IF EXISTS "forensic_audit_events_authenticated_insert" ON public.forensic_audit_events;

    CREATE POLICY "forensic_audit_events_authenticated_insert"
      ON public.forensic_audit_events
      FOR INSERT
      TO authenticated
      WITH CHECK ((SELECT auth.uid()) IS NOT NULL);
  END IF;
END $$;

COMMIT;
