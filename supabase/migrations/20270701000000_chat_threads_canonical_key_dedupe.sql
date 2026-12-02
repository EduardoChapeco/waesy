-- Chave canonica de conversa WhatsApp: impede duplicacao por sync/webhook concorrentes.
-- NAO apaga threads: duplicatas viram status 'archived' (somem de "Todas") com metadata.merged_into.

ALTER TABLE public.chat_threads ADD COLUMN IF NOT EXISTS canonical_key text;

CREATE OR REPLACE FUNCTION public.compute_chat_thread_canonical_key(
  p_store uuid,
  p_context text,
  p_type text,
  p_entity text,
  p_phone text,
  p_meta jsonb
) RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_jid text;
  v_digits text;
  v_group text;
BEGIN
  IF p_store IS NULL OR p_context IS DISTINCT FROM 'whatsapp' THEN
    RETURN NULL;
  END IF;
  IF p_type IN ('channel', 'ai_assistant', 'copilot', 'project') THEN
    RETURN NULL;
  END IF;

  v_jid := lower(coalesce(p_meta->>'whatsapp_jid', p_entity, ''));

  IF p_type = 'group' OR v_jid LIKE '%@g.us' OR coalesce(p_meta->>'is_group', '') = 'true' THEN
    v_group := lower(coalesce(p_meta->>'group_jid', p_meta->>'whatsapp_jid', p_entity, ''));
    IF v_group LIKE '%@g.us' THEN
      RETURN p_store::text || '|group|' || v_group;
    END IF;
    RETURN NULL;
  END IF;

  -- Identidade oculta (LID) sem telefone resolvido: sem chave ate o telefone ser conhecido.
  IF v_jid LIKE '%@lid' AND p_phone IS NULL THEN
    RETURN NULL;
  END IF;

  v_digits := regexp_replace(coalesce(p_phone, split_part(v_jid, '@', 1), ''), '\D', '', 'g');
  -- Celular BR antigo (sem o 9): 55 + DDD + 8 digitos iniciados em 6-9
  IF length(v_digits) = 12 AND left(v_digits, 2) = '55' AND substr(v_digits, 5, 1) ~ '[6-9]' THEN
    v_digits := left(v_digits, 4) || '9' || substr(v_digits, 5);
  END IF;
  IF length(v_digits) BETWEEN 10 AND 13 THEN
    RETURN p_store::text || '|dm|' || v_digits;
  END IF;
  RETURN NULL;
END;
$$;

-- 1) Backfill da chave
UPDATE public.chat_threads t
SET canonical_key = public.compute_chat_thread_canonical_key(
  t.store_id, t.context_type, t.thread_type, t.entity_id, t.primary_phone_e164, coalesce(t.metadata, '{}'::jsonb)
)
WHERE t.canonical_key IS NULL AND t.context_type = 'whatsapp';

-- 2) Merge: mantem a thread mais antiga; deduplica external_message_id (inclusive entre multiplas orfas); move mensagens; fecha e marca as duplicatas
WITH ranked AS (
  SELECT id, canonical_key,
         first_value(id) OVER (PARTITION BY canonical_key ORDER BY created_at ASC, id ASC) AS keeper_id,
         row_number() OVER (PARTITION BY canonical_key ORDER BY created_at ASC, id ASC) AS rn
  FROM public.chat_threads
  WHERE canonical_key IS NOT NULL
), dups AS (
  SELECT id, keeper_id FROM ranked WHERE rn > 1
), orphan_dups_ranked AS (
  SELECT m.id,
         row_number() OVER (
           PARTITION BY d.keeper_id, m.external_message_id
           ORDER BY m.created_at ASC, m.id ASC
         ) AS msg_rn,
         EXISTS (
           SELECT 1 FROM public.chat_messages k
           WHERE k.thread_id = d.keeper_id
             AND k.external_message_id = m.external_message_id
         ) AS exists_in_keeper
  FROM public.chat_messages m
  JOIN dups d ON m.thread_id = d.id
  WHERE m.external_message_id IS NOT NULL
)
DELETE FROM public.chat_messages
WHERE id IN (
  SELECT id FROM orphan_dups_ranked WHERE exists_in_keeper OR msg_rn > 1
);

WITH ranked AS (
  SELECT id, canonical_key,
         first_value(id) OVER (PARTITION BY canonical_key ORDER BY created_at ASC, id ASC) AS keeper_id,
         row_number() OVER (PARTITION BY canonical_key ORDER BY created_at ASC, id ASC) AS rn
  FROM public.chat_threads
  WHERE canonical_key IS NOT NULL
), dups AS (
  SELECT id, keeper_id FROM ranked WHERE rn > 1
), moved AS (
  UPDATE public.chat_messages m
  SET thread_id = d.keeper_id
  FROM dups d
  WHERE m.thread_id = d.id
  RETURNING m.id
)
UPDATE public.chat_threads t
SET status = 'archived',
    canonical_key = NULL,
    metadata = coalesce(t.metadata, '{}'::jsonb)
      || jsonb_build_object('merged_into', d.keeper_id, 'merged_at', now()),
    updated_at = now()
FROM dups d
WHERE t.id = d.id;

-- 3) Atualiza resumo da thread mantida (ultima mensagem)
UPDATE public.chat_threads t
SET last_message_at = s.last_at,
    last_message_text = coalesce(s.last_text, t.last_message_text)
FROM (
  SELECT DISTINCT ON (thread_id) thread_id, created_at AS last_at, left(message, 280) AS last_text
  FROM public.chat_messages
  WHERE thread_id IN (
    SELECT (metadata->>'merged_into')::uuid FROM public.chat_threads WHERE metadata ? 'merged_into'
  )
  ORDER BY thread_id, created_at DESC
) s
WHERE t.id = s.thread_id AND (t.last_message_at IS NULL OR s.last_at > t.last_message_at);

-- 4) Unicidade
CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_threads_canonical_key
  ON public.chat_threads (canonical_key)
  WHERE canonical_key IS NOT NULL;

-- 5) Trigger: INSERT duplicado falha (23505) e o chamador reutiliza a existente;
--    UPDATE que colidiria mantem a chave anterior (nunca quebra o sync).
CREATE OR REPLACE FUNCTION public.trg_chat_threads_canonical_key()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_key text;
BEGIN
  IF coalesce(NEW.metadata, '{}'::jsonb) ? 'merged_into' THEN
    NEW.canonical_key := NULL;
    RETURN NEW;
  END IF;
  v_key := public.compute_chat_thread_canonical_key(
    NEW.store_id, NEW.context_type, NEW.thread_type, NEW.entity_id, NEW.primary_phone_e164,
    coalesce(NEW.metadata, '{}'::jsonb)
  );
  IF TG_OP = 'UPDATE' AND v_key IS NOT NULL AND v_key IS DISTINCT FROM OLD.canonical_key THEN
    IF EXISTS (SELECT 1 FROM public.chat_threads x WHERE x.canonical_key = v_key AND x.id <> NEW.id) THEN
      v_key := OLD.canonical_key;
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND v_key IS NULL THEN
    v_key := OLD.canonical_key;
  END IF;
  NEW.canonical_key := v_key;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_threads_canonical_key ON public.chat_threads;
CREATE TRIGGER trg_chat_threads_canonical_key
  BEFORE INSERT OR UPDATE OF entity_id, primary_phone_e164, metadata, thread_type, context_type
  ON public.chat_threads
  FOR EACH ROW EXECUTE FUNCTION public.trg_chat_threads_canonical_key();
