-- 20270915000000_ai_os_crons_and_approvals_unification.sql
-- Onda 1 (Fases 1.4 & 1.5):
-- 1) Amplia constraint de action_type em public.copilot_action_approvals para suportar
--    aprovações HITL de todas as ferramentas EXTERNAL_WRITE / FINANCIAL / DESTRUCTIVE
--    (incluindo E-mail Corporativo nativo, Deploy, Conectores e Omni-Builder).
-- 2) Atualiza public.dispatch_copilot_cron para incluir /api/cron/email-automations.
-- 3) Agenda jobs pg_cron idempotentes lendo o token de vault.decrypted_secrets (sem segredos hardcoded).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'copilot_action_approvals'
      AND constraint_name = 'copilot_action_approvals_action_type_check'
  ) THEN
    ALTER TABLE public.copilot_action_approvals
      DROP CONSTRAINT copilot_action_approvals_action_type_check;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'copilot_action_approvals'
  ) THEN
    ALTER TABLE public.copilot_action_approvals
      ADD CONSTRAINT copilot_action_approvals_action_type_check
      CHECK (
        length(trim(action_type)) >= 3
        AND length(trim(action_type)) <= 120
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.dispatch_copilot_cron(
  p_endpoint TEXT,
  p_app_url TEXT DEFAULT 'https://usewaesy.pages.dev',
  p_cron_token TEXT DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net
AS $$
DECLARE
  v_request_id BIGINT;
  v_clean_path TEXT;
  v_effective_token TEXT;
BEGIN
  IF p_endpoint NOT IN (
    '/api/cron/ai-tasks',
    '/api/cron/ai-jobs',
    '/api/cron/ai-scheduled-tasks',
    '/api/cron/email-automations'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Endpoint cron não permitido.');
  END IF;

  v_effective_token := NULLIF(trim(COALESCE(p_cron_token, '')), '');
  IF v_effective_token IS NULL THEN
    BEGIN
      EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = ''waesy_cron_secret'' LIMIT 1'
      INTO v_effective_token;
    EXCEPTION WHEN OTHERS THEN
      v_effective_token := NULL;
    END;
  END IF;

  IF v_effective_token IS NULL OR length(trim(v_effective_token)) < 8 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Token cron ausente (configure p_cron_token ou vault secret waesy_cron_secret).');
  END IF;

  v_clean_path := rtrim(p_app_url, '/') || p_endpoint;

  SELECT net.http_post(
    url := v_clean_path,
    body := jsonb_build_object('source', 'supabase_pg_cron', 'triggeredAt', now()),
    params := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_effective_token
    ),
    timeout_milliseconds := 25000
  ) INTO v_request_id;

  RETURN jsonb_build_object('success', true, 'requestId', v_request_id, 'endpoint', p_endpoint);
END;
$$;

REVOKE ALL ON FUNCTION public.dispatch_copilot_cron(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dispatch_copilot_cron(TEXT, TEXT, TEXT) TO service_role;

-- Agenda jobs pg_cron de forma idempotente somente se a extensão pg_cron estiver instalada
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname IN (
      'waesy_copilot_ai_tasks',
      'waesy_copilot_ai_jobs',
      'waesy_copilot_scheduled_tasks',
      'waesy_corporate_email_automations'
    );

    PERFORM cron.schedule(
      'waesy_copilot_ai_tasks',
      '*/2 * * * *',
      $cmd$SELECT public.dispatch_copilot_cron('/api/cron/ai-tasks');$cmd$
    );

    PERFORM cron.schedule(
      'waesy_copilot_ai_jobs',
      '*/2 * * * *',
      $cmd$SELECT public.dispatch_copilot_cron('/api/cron/ai-jobs');$cmd$
    );

    PERFORM cron.schedule(
      'waesy_copilot_scheduled_tasks',
      '*/5 * * * *',
      $cmd$SELECT public.dispatch_copilot_cron('/api/cron/ai-scheduled-tasks');$cmd$
    );

    PERFORM cron.schedule(
      'waesy_corporate_email_automations',
      '*/5 * * * *',
      $cmd$SELECT public.dispatch_copilot_cron('/api/cron/email-automations');$cmd$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron indisponível neste ambiente; agendamento adiado: %', SQLERRM;
END $$;
