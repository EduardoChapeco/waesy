-- ============================================================================
-- Migration: 20270712000000_conversation_vitality_engine_and_copilot_mcp_indexes.sql
-- Spec: SPEC-20261130-CONVERSATION-VITALITY-AND-UNIVERSAL-COPILOT-MCP (DEC-600)
-- Objetivos:
--   1. Colunas de vitalidade/direção em chat_threads (last_message_is_staff,
--      vitality_state, vitality_ai_summary).
--   2. Trigger determinístico trg_chat_messages_sync_thread_vitality mantendo
--      last_message_at, last_message_is_staff, last_customer_message_at (apenas DMs),
--      last_staff_reply_at e first_response_at em 100% dos escritores.
--   3. Backfill idempotente limpando last_customer_message_at de grupos/canais
--      e reconciliando timestamps reais a partir de chat_messages.
--   4. Atualização de get_whatsapp_operations_metrics
--      para excluir grupos, canais, threads de IA e duplicatas mescladas.
--   5. Índices compostos para consultas analíticas do Hub MCP Interno do Copilot.
-- ============================================================================

-- 0. Pré-requisito idempotente (também criado em 20270707000100)
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT false;

-- 1. Colunas em public.chat_threads (idempotente)
ALTER TABLE public.chat_threads
  ADD COLUMN IF NOT EXISTS last_message_is_staff BOOLEAN,
  ADD COLUMN IF NOT EXISTS vitality_state TEXT,
  ADD COLUMN IF NOT EXISTS vitality_ai_summary JSONB;

-- 2. Trigger de sincronização atômica de direção e timestamps em public.chat_messages
CREATE OR REPLACE FUNCTION public.sync_chat_thread_vitality_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_internal BOOLEAN := false;
  v_is_group_or_channel BOOLEAN := false;
  v_thread_type TEXT;
  v_entity_id TEXT;
  v_metadata JSONB;
  v_msg_ts TIMESTAMPTZ := COALESCE(NEW.created_at, now());
BEGIN
  IF NEW.thread_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Ignora notas internas / whispers da equipe
  v_is_internal :=
    COALESCE(NEW.is_internal, false)
    OR LOWER(COALESCE(NEW.payload->>'is_internal', 'false')) = 'true'
    OR LOWER(COALESCE(NEW.payload->>'is_whisper', 'false')) = 'true';

  IF v_is_internal THEN
    RETURN NEW;
  END IF;

  SELECT thread_type, entity_id, metadata
    INTO v_thread_type, v_entity_id, v_metadata
  FROM public.chat_threads
  WHERE id = NEW.thread_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_is_group_or_channel :=
    COALESCE(v_thread_type, '') IN ('group', 'channel', 'ai_assistant', 'copilot', 'project')
    OR LOWER(COALESCE(v_metadata->>'is_group', 'false')) = 'true'
    OR LOWER(COALESCE(v_metadata->>'is_channel', 'false')) = 'true'
    OR COALESCE(v_entity_id, '') LIKE '%@g.us'
    OR COALESCE(v_entity_id, '') LIKE '%@newsletter';

  IF COALESCE(NEW.is_staff_reply, false) = true THEN
    UPDATE public.chat_threads
    SET
      last_message_at = GREATEST(COALESCE(last_message_at, v_msg_ts), v_msg_ts),
      last_message_is_staff = CASE
        WHEN last_message_at IS NULL OR v_msg_ts >= last_message_at THEN true
        ELSE last_message_is_staff
      END,
      last_staff_reply_at = GREATEST(COALESCE(last_staff_reply_at, v_msg_ts), v_msg_ts),
      first_response_at = COALESCE(first_response_at, v_msg_ts),
      updated_at = GREATEST(COALESCE(updated_at, v_msg_ts), v_msg_ts)
    WHERE id = NEW.thread_id;
  ELSE
    UPDATE public.chat_threads
    SET
      last_message_at = GREATEST(COALESCE(last_message_at, v_msg_ts), v_msg_ts),
      last_message_is_staff = CASE
        WHEN last_message_at IS NULL OR v_msg_ts >= last_message_at THEN false
        ELSE last_message_is_staff
      END,
      last_customer_message_at = CASE
        WHEN v_is_group_or_channel THEN NULL
        ELSE GREATEST(COALESCE(last_customer_message_at, v_msg_ts), v_msg_ts)
      END,
      updated_at = GREATEST(COALESCE(updated_at, v_msg_ts), v_msg_ts)
    WHERE id = NEW.thread_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_messages_sync_thread_vitality ON public.chat_messages;
CREATE TRIGGER trg_chat_messages_sync_thread_vitality
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_chat_thread_vitality_on_message();

-- 3. Backfill idempotente: limpar last_customer_message_at em grupos/canais e reconciliar direção/timestamps reais
UPDATE public.chat_threads
SET
  last_customer_message_at = NULL,
  vitality_state = 'non_commercial_exempt'
WHERE
  COALESCE(thread_type, '') IN ('group', 'channel', 'ai_assistant', 'copilot', 'project')
  OR LOWER(COALESCE(metadata->>'is_group', 'false')) = 'true'
  OR LOWER(COALESCE(metadata->>'is_channel', 'false')) = 'true'
  OR COALESCE(entity_id, '') LIKE '%@g.us'
  OR COALESCE(entity_id, '') LIKE '%@newsletter';

WITH msg_agg AS (
  SELECT
    m.thread_id,
    MAX(m.created_at) AS max_msg_at,
    MAX(m.created_at) FILTER (WHERE COALESCE(m.is_staff_reply, false) = false) AS max_customer_at,
    MAX(m.created_at) FILTER (WHERE COALESCE(m.is_staff_reply, false) = true) AS max_staff_at,
    MIN(m.created_at) FILTER (WHERE COALESCE(m.is_staff_reply, false) = true) AS min_staff_at,
    (ARRAY_AGG(COALESCE(m.is_staff_reply, false) ORDER BY m.created_at DESC, m.id DESC))[1] AS latest_is_staff
  FROM public.chat_messages m
  WHERE COALESCE(m.is_internal, false) = false
    AND LOWER(COALESCE(m.payload->>'is_internal', 'false')) <> 'true'
    AND LOWER(COALESCE(m.payload->>'is_whisper', 'false')) <> 'true'
  GROUP BY m.thread_id
)
UPDATE public.chat_threads t
SET
  last_message_is_staff = a.latest_is_staff,
  last_staff_reply_at = CASE
    WHEN a.max_staff_at IS NOT NULL THEN GREATEST(COALESCE(t.last_staff_reply_at, a.max_staff_at), a.max_staff_at)
    ELSE t.last_staff_reply_at
  END,
  first_response_at = CASE
    WHEN a.min_staff_at IS NOT NULL THEN COALESCE(t.first_response_at, a.min_staff_at)
    ELSE t.first_response_at
  END,
  last_customer_message_at = CASE
    WHEN COALESCE(t.thread_type, '') IN ('group', 'channel', 'ai_assistant', 'copilot', 'project')
      OR LOWER(COALESCE(t.metadata->>'is_group', 'false')) = 'true'
      OR LOWER(COALESCE(t.metadata->>'is_channel', 'false')) = 'true'
      OR COALESCE(t.entity_id, '') LIKE '%@g.us'
      OR COALESCE(t.entity_id, '') LIKE '%@newsletter'
    THEN NULL
    WHEN a.max_customer_at IS NOT NULL THEN GREATEST(COALESCE(t.last_customer_message_at, a.max_customer_at), a.max_customer_at)
    ELSE t.last_customer_message_at
  END
FROM msg_agg a
WHERE t.id = a.thread_id
  AND t.status <> 'archived';

-- 4. Atualizar RPC get_whatsapp_operations_metrics (excluir grupos, canais, IA e duplicatas mescladas)
CREATE OR REPLACE FUNCTION public.get_whatsapp_operations_metrics(
  p_store_id UUID,
  p_hours INT DEFAULT 24
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_since TIMESTAMPTZ := now() - make_interval(hours => GREATEST(1, LEAST(COALESCE(p_hours, 24), 720)));
  v_open_dm_threads INT := 0;
  v_waiting_team_reply INT := 0;
  v_cooling_leads INT := 0;
  v_avg_first_response_sec NUMERIC := NULL;
  v_p95_first_response_sec NUMERIC := NULL;
  v_inbound_messages INT := 0;
  v_outbound_messages INT := 0;
  v_failed_outbox INT := 0;
BEGIN
  SELECT
    COUNT(*) FILTER (WHERE status = 'open'),
    COUNT(*) FILTER (
      WHERE status = 'open'
        AND COALESCE(last_message_is_staff, false) = false
        AND last_customer_message_at IS NOT NULL
        AND (last_staff_reply_at IS NULL OR last_customer_message_at > last_staff_reply_at)
        AND last_customer_message_at >= now() - INTERVAL '30 days'
    ),
    COUNT(*) FILTER (
      WHERE status = 'open'
        AND COALESCE(last_message_is_staff, false) = true
        AND last_staff_reply_at IS NOT NULL
        AND last_staff_reply_at <= now() - INTERVAL '24 hours'
        AND last_staff_reply_at >= now() - INTERVAL '30 days'
    ),
    AVG(EXTRACT(EPOCH FROM (first_response_at - COALESCE(last_customer_message_at, created_at))))
      FILTER (WHERE first_response_at IS NOT NULL AND first_response_at >= v_since AND first_response_at >= created_at),
    PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (first_response_at - created_at)))
      FILTER (WHERE first_response_at IS NOT NULL AND first_response_at >= v_since AND first_response_at >= created_at)
  INTO
    v_open_dm_threads,
    v_waiting_team_reply,
    v_cooling_leads,
    v_avg_first_response_sec,
    v_p95_first_response_sec
  FROM public.chat_threads
  WHERE store_id = p_store_id
    AND status <> 'archived'
    AND COALESCE(thread_type, 'store') NOT IN ('group', 'channel', 'ai_assistant', 'copilot', 'project')
    AND LOWER(COALESCE(metadata->>'is_group', 'false')) <> 'true'
    AND LOWER(COALESCE(metadata->>'is_channel', 'false')) <> 'true'
    AND COALESCE(metadata->>'merged_into', '') = ''
    AND COALESCE(metadata->>'suppress_lead_capture', 'false') <> 'true'
    AND COALESCE(entity_id, '') NOT LIKE '%@g.us'
    AND COALESCE(entity_id, '') NOT LIKE '%@newsletter';

  SELECT
    COUNT(*) FILTER (WHERE COALESCE(is_staff_reply, false) = false),
    COUNT(*) FILTER (WHERE COALESCE(is_staff_reply, false) = true)
  INTO v_inbound_messages, v_outbound_messages
  FROM public.chat_messages
  WHERE store_id = p_store_id
    AND created_at >= v_since
    AND COALESCE(is_internal, false) = false;

  IF to_regclass('public.whatsapp_outbox') IS NOT NULL THEN
    SELECT COUNT(*)
    INTO v_failed_outbox
    FROM public.whatsapp_outbox
    WHERE store_id = p_store_id
      AND created_at >= v_since
      AND status = 'failed';
  END IF;

  RETURN jsonb_build_object(
    'window_hours', GREATEST(1, LEAST(COALESCE(p_hours, 24), 720)),
    'open_threads', COALESCE(v_open_dm_threads, 0),
    'waiting_team_reply', COALESCE(v_waiting_team_reply, 0),
    'cooling_leads', COALESCE(v_cooling_leads, 0),
    'first_response_avg_seconds', ROUND(COALESCE(v_avg_first_response_sec, 0), 1),
    'first_response_p95_seconds', ROUND(COALESCE(v_p95_first_response_sec, 0), 1),
    'inbound_messages', COALESCE(v_inbound_messages, 0),
    'outbound_messages', COALESCE(v_outbound_messages, 0),
    'failed_outbox', COALESCE(v_failed_outbox, 0)
  );
END;
$$;

-- 5. Índices compostos para Engine de Vitalidade e Hub MCP Interno do Copilot
CREATE INDEX IF NOT EXISTS idx_chat_threads_store_vitality_dm
  ON public.chat_threads (store_id, status, department, last_message_at DESC)
  WHERE status <> 'archived' AND COALESCE(thread_type, 'store') NOT IN ('group', 'channel', 'ai_assistant', 'copilot', 'project');

CREATE INDEX IF NOT EXISTS idx_leads_crm_store_status_updated
  ON public.leads_crm (store_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_operator_support_tickets_store_dept_status
  ON public.operator_support_tickets (store_id, status, department_slug, created_at DESC);

NOTIFY pgrst, 'reload schema';
