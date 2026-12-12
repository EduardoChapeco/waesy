-- ==============================================================================
-- MIGRATION: 20270709000000_fix_whatsapp_operations_metrics_overload.sql
-- DESCRIÇÃO: Elimina ambiguidade de sobrecarga PostgREST/Postgres em
--            public.get_whatsapp_operations_metrics(UUID) vs (UUID, INTEGER)
--            consolidando em uma única assinatura canônica (p_store_id, p_hours).
-- ==============================================================================

DROP FUNCTION IF EXISTS public.get_whatsapp_operations_metrics(UUID);
DROP FUNCTION IF EXISTS public.get_whatsapp_operations_metrics(UUID, INTEGER);

CREATE OR REPLACE FUNCTION public.get_whatsapp_operations_metrics(
  p_store_id UUID DEFAULT NULL,
  p_hours INTEGER DEFAULT 24
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_store UUID := p_store_id;
  v_window INTERVAL := make_interval(hours => GREATEST(1, LEAST(COALESCE(p_hours, 24), 720)));
  v_result JSONB;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    SELECT wm.store_id
    INTO v_store
    FROM public.workspace_members wm
    WHERE wm.profile_id = auth.uid()
      AND (p_store_id IS NULL OR wm.store_id = p_store_id)
    ORDER BY wm.store_id
    LIMIT 1;

    IF v_store IS NULL THEN
      RAISE EXCEPTION 'store access denied';
    END IF;
  END IF;

  SELECT jsonb_build_object(
    'store_id', v_store,
    'window_hours', GREATEST(1, LEAST(COALESCE(p_hours, 24), 720)),
    'queue', jsonb_build_object(
      'pending', (SELECT count(*) FROM whatsapp_outbox WHERE store_id = v_store AND status = 'pending'),
      'processing', (SELECT count(*) FROM whatsapp_outbox WHERE store_id = v_store AND status = 'processing'),
      'failed', (SELECT count(*) FROM whatsapp_outbox WHERE store_id = v_store AND status = 'failed'),
      'dead_letter', (SELECT count(*) FROM whatsapp_outbox WHERE store_id = v_store AND status = 'dead_letter'),
      'accepted_24h', (SELECT count(*) FROM whatsapp_outbox WHERE store_id = v_store AND status IN ('accepted','sent') AND updated_at >= now() - v_window),
      'oldest_pending_seconds', COALESCE((SELECT EXTRACT(epoch FROM (now() - min(created_at)))::integer FROM whatsapp_outbox WHERE store_id = v_store AND status IN ('pending','processing','failed')), 0),
      'retryable_failures_24h', (SELECT count(*) FROM whatsapp_outbox_attempts WHERE store_id = v_store AND outcome = 'retryable_failure' AND created_at >= now() - v_window),
      'p95_latency_ms_24h', COALESCE((SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) FROM whatsapp_outbox_attempts WHERE store_id = v_store AND duration_ms IS NOT NULL AND created_at >= now() - v_window), 0),
      'throughput_24h', (SELECT count(*) FROM whatsapp_outbox_attempts WHERE store_id = v_store AND outcome = 'accepted' AND created_at >= now() - v_window)
    ),
    'conversations', jsonb_build_object(
      'open', (SELECT count(*) FROM chat_threads WHERE store_id = v_store AND status = 'open'),
      'unassigned', (SELECT count(*) FROM chat_threads WHERE store_id = v_store AND status = 'open' AND assigned_to_profile_id IS NULL),
      'first_response_avg_seconds', COALESCE((SELECT avg(EXTRACT(epoch FROM (first_response_at - created_at))) FROM chat_threads WHERE store_id = v_store AND first_response_at IS NOT NULL AND created_at >= now() - v_window), 0),
      'first_response_p95_seconds', COALESCE((SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY EXTRACT(epoch FROM (first_response_at - created_at))) FROM chat_threads WHERE store_id = v_store AND first_response_at IS NOT NULL AND created_at >= now() - v_window), 0)
    ),
    'agents', COALESCE((
      SELECT jsonb_agg(x)
      FROM (
        SELECT
          assigned_to_profile_id AS profile_id,
          count(*) FILTER (WHERE status = 'open') AS open_threads,
          count(*) AS total_threads,
          avg(EXTRACT(epoch FROM (first_response_at - created_at))) FILTER (WHERE first_response_at IS NOT NULL) AS avg_first_response_seconds,
          count(*) FILTER (WHERE first_response_at IS NOT NULL) AS responded_threads
        FROM chat_threads
        WHERE store_id = v_store AND assigned_to_profile_id IS NOT NULL
        GROUP BY assigned_to_profile_id
        ORDER BY open_threads DESC
      ) x
    ), '[]'::jsonb),
    'providers', COALESCE((
      SELECT jsonb_agg(y)
      FROM (
        SELECT
          provider,
          count(*) AS attempts,
          count(*) FILTER (WHERE outcome = 'accepted') AS accepted,
          count(*) FILTER (WHERE outcome IN ('retryable_failure','permanent_failure','dead_letter')) AS failures,
          avg(duration_ms) AS avg_duration_ms,
          percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_duration_ms
        FROM whatsapp_outbox_attempts
        WHERE store_id = v_store AND created_at >= now() - v_window
        GROUP BY provider
        ORDER BY attempts DESC
      ) y
    ), '[]'::jsonb),
    'health', jsonb_build_object(
      'worker_status', COALESCE((SELECT CASE WHEN last_seen_at < now() - interval '5 minutes' THEN 'stale' ELSE status END FROM whatsapp_worker_heartbeats ORDER BY last_seen_at DESC LIMIT 1), 'unknown'),
      'worker_last_seen_at', (SELECT last_seen_at FROM whatsapp_worker_heartbeats ORDER BY last_seen_at DESC LIMIT 1),
      'worker_last_run_at', (SELECT last_run_at FROM whatsapp_worker_heartbeats ORDER BY last_run_at DESC LIMIT 1),
      'worker_count', (SELECT count(*) FROM whatsapp_worker_heartbeats WHERE last_seen_at >= now() - interval '5 minutes'),
      'generated_at', now()
    ),
    'generated_at', now()
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_whatsapp_operations_metrics(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_whatsapp_operations_metrics(UUID, INTEGER) TO authenticated, service_role;

COMMENT ON FUNCTION public.get_whatsapp_operations_metrics(UUID, INTEGER) IS 'Métricas operacionais reais tenant-scoped (assinatura única canônica sem ambiguidade de sobrecarga).';

NOTIFY pgrst, 'reload schema';
