-- ============================================================================
-- Migration: 20270625000000_fix_profile_escalation_trigger_columns.sql
-- Purpose: Remove non-existent organization_id and store_id field references
--          from public.trg_prevent_profile_escalation() on public.profiles
-- ============================================================================

CREATE OR REPLACE FUNCTION public.trg_prevent_profile_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IN ('authenticated', 'anon') THEN
    NEW.role = OLD.role;
    NEW.is_consent_lgpd = OLD.is_consent_lgpd;
  END IF;

  RETURN NEW;
END;
$function$;
