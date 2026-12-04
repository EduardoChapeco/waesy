-- ============================================================================
-- MIGRATION: 20270707000100_chat_threads_group_and_dm_dedupe_hardening.sql
-- DESCRIPTION: Endurecimento definitivo anti-duplicação de conversas/grupos WhatsApp:
--   1) Corrige compute_chat_thread_canonical_key com nullif(btrim(...), '') e
--      normalização de grupos legados (dígitos 120363... -> <digits>@g.us) e
--      remoção de sufixo :device em JIDs DM.
--   2) Consolida atomicamente TODAS as threads duplicadas (grupos e DMs) movendo
--      mensagens sem colisão 23505 via merge_duplicate_chat_threads.
--   3) Garante índice único uq_chat_threads_canonical_key e trigger atualizados.
-- ============================================================================

BEGIN;

ALTER TABLE public.chat_threads ADD COLUMN IF NOT EXISTS canonical_key text;
ALTER TABLE public.chat_messages ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT false;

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
  v_lid text;
  v_digits text;
  v_group text;
  v_group_digits text;
BEGIN
  IF p_store IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_type IN ('channel', 'ai_assistant', 'copilot', 'project') THEN
    RETURN NULL;
  END IF;

  v_jid := lower(coalesce(
    nullif(btrim(p_meta->>'group_jid'), ''),
    nullif(btrim(p_meta->>'whatsapp_jid'), ''),
    nullif(btrim(p_meta->>'remote_jid'), ''),
    nullif(btrim(p_entity), ''),
    ''
  ));

  -- Grupos WhatsApp: aceita @g.us OU dígitos canônicos 120363... (mesmo que context_type/thread_type legados divirjam)
  IF p_type = 'group'
     OR v_jid LIKE '%@g.us'
     OR lower(coalesce(p_meta->>'is_group', '')) = 'true'
     OR regexp_replace(v_jid, '\D', '', 'g') ~ '^120363[0-9]{10,}$'
  THEN
    v_group := lower(coalesce(
      CASE WHEN lower(coalesce(p_meta->>'group_jid', '')) LIKE '%@g.us' THEN btrim(p_meta->>'group_jid') END,
      CASE WHEN lower(coalesce(p_meta->>'whatsapp_jid', '')) LIKE '%@g.us' THEN btrim(p_meta->>'whatsapp_jid') END,
      CASE WHEN lower(coalesce(p_meta->>'remote_jid', '')) LIKE '%@g.us' THEN btrim(p_meta->>'remote_jid') END,
      CASE WHEN lower(coalesce(p_entity, '')) LIKE '%@g.us' THEN btrim(p_entity) END,
      ''
    ));
    IF v_group LIKE '%@g.us' THEN
      RETURN p_store::text || '|group|' || v_group;
    END IF;
    v_group_digits := regexp_replace(v_jid, '\D', '', 'g');
    IF v_group_digits ~ '^120363[0-9]{10,}$' THEN
      RETURN p_store::text || '|group|' || v_group_digits || '@g.us';
    END IF;
    RETURN NULL;
  END IF;

  IF p_context IS DISTINCT FROM 'whatsapp' THEN
    RETURN NULL;
  END IF;

  -- DMs WhatsApp: remove sufixo de device Baileys (:14) antes de extrair dígitos
  v_digits := regexp_replace(
    split_part(
      coalesce(
        nullif(btrim(p_phone), ''),
        CASE WHEN v_jid LIKE '%@lid' THEN '' ELSE split_part(v_jid, '@', 1) END,
        ''
      ),
      ':',
      1
    ),
    '\D',
    '',
    'g'
  );

  -- Normalização celular BR: 10/11 dígitos locais ganham DDI 55; 12 dígitos móveis ganham 9º dígito
  IF length(v_digits) IN (10, 11) AND left(v_digits, 2) <> '55' THEN
    v_digits := '55' || v_digits;
  END IF;
  IF length(v_digits) = 12 AND left(v_digits, 2) = '55' AND substr(v_digits, 5, 1) ~ '[6-9]' THEN
    v_digits := left(v_digits, 4) || '9' || substr(v_digits, 5);
  END IF;

  IF length(v_digits) BETWEEN 10 AND 15 THEN
    RETURN p_store::text || '|dm|' || v_digits;
  END IF;

  v_lid := lower(coalesce(
    CASE WHEN v_jid LIKE '%@lid' THEN v_jid END,
    CASE WHEN lower(coalesce(p_meta->>'whatsapp_lid', '')) LIKE '%@lid' THEN btrim(p_meta->>'whatsapp_lid') END,
    CASE WHEN lower(coalesce(p_entity, '')) LIKE '%@lid' THEN btrim(p_entity) END,
    ''
  ));
  IF v_lid LIKE '%@lid' THEN
    RETURN p_store::text || '|lid|' || v_lid;
  END IF;

  RETURN NULL;
END;
$$;

-- 1) Arquiva imediatamente qualquer linha que já contenha metadata.merged_into mas ainda esteja aberta/com chave
UPDATE public.chat_threads
SET status = 'archived',
    canonical_key = NULL,
    updated_at = now()
WHERE coalesce(metadata, '{}'::jsonb) ? 'merged_into'
  AND (status IS DISTINCT FROM 'archived' OR canonical_key IS NOT NULL);

-- 1.5) Garante merge_duplicate_chat_threads polimorfica para chat_threads.tags (text[] OU jsonb legado)
CREATE OR REPLACE FUNCTION public.merge_duplicate_chat_threads(
  p_keeper_id uuid,
  p_orphan_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_keeper public.chat_threads%ROWTYPE;
  v_orphan public.chat_threads%ROWTYPE;
  v_merged_tags text[];
  v_tags_type text;
  v_merged_notes text;
  v_last_at timestamptz;
  v_last_text text;
BEGIN
  IF p_keeper_id IS NULL OR p_orphan_id IS NULL OR p_keeper_id = p_orphan_id THEN
    RETURN p_keeper_id;
  END IF;

  SELECT * INTO v_keeper FROM public.chat_threads WHERE id = p_keeper_id FOR UPDATE;
  SELECT * INTO v_orphan FROM public.chat_threads WHERE id = p_orphan_id FOR UPDATE;

  IF NOT FOUND OR v_keeper.id IS NULL OR v_orphan.id IS NULL THEN
    RETURN p_keeper_id;
  END IF;

  IF v_keeper.store_id IS DISTINCT FROM v_orphan.store_id THEN
    RAISE EXCEPTION 'Cross-tenant thread merge blocked';
  END IF;

  DELETE FROM public.chat_messages o
  USING public.chat_messages k
  WHERE o.thread_id = p_orphan_id
    AND k.thread_id = p_keeper_id
    AND (
      (o.external_message_id IS NOT NULL AND o.external_message_id = k.external_message_id)
      OR (
        o.provider_name IS NOT NULL
        AND o.provider_message_id IS NOT NULL
        AND o.provider_name = k.provider_name
        AND o.provider_message_id = k.provider_message_id
      )
    );

  UPDATE public.chat_messages
  SET thread_id = p_keeper_id,
      store_id = v_keeper.store_id
  WHERE thread_id = p_orphan_id;

  UPDATE public.whatsapp_outbox
  SET thread_id = p_keeper_id
  WHERE thread_id = p_orphan_id AND store_id = v_keeper.store_id;

  UPDATE public.whatsapp_scheduled_messages
  SET thread_id = p_keeper_id
  WHERE thread_id = p_orphan_id AND store_id = v_keeper.store_id;

  SELECT COALESCE(array_agg(DISTINCT elem), ARRAY[]::text[])
  INTO v_merged_tags
  FROM (
    SELECT jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(to_jsonb(v_keeper.tags)) = 'array' THEN to_jsonb(v_keeper.tags) ELSE '[]'::jsonb END
    ) AS elem
    UNION
    SELECT jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(to_jsonb(v_orphan.tags)) = 'array' THEN to_jsonb(v_orphan.tags) ELSE '[]'::jsonb END
    ) AS elem
  ) s
  WHERE elem IS NOT NULL AND btrim(elem) <> '';

  v_merged_notes := CASE
    WHEN nullif(btrim(v_keeper.internal_notes), '') IS NOT NULL
     AND nullif(btrim(v_orphan.internal_notes), '') IS NOT NULL
     AND btrim(v_keeper.internal_notes) <> btrim(v_orphan.internal_notes)
      THEN v_keeper.internal_notes || E'\n---\n' || v_orphan.internal_notes
    ELSE COALESCE(nullif(btrim(v_keeper.internal_notes), ''), nullif(btrim(v_orphan.internal_notes), ''))
  END;

  UPDATE public.chat_threads
  SET status = 'archived',
      canonical_key = NULL,
      metadata = COALESCE(v_orphan.metadata, '{}'::jsonb)
        || jsonb_build_object('merged_into', p_keeper_id, 'merged_at', now()),
      updated_at = now()
  WHERE id = p_orphan_id;

  SELECT m.created_at, left(m.message, 280)
  INTO v_last_at, v_last_text
  FROM public.chat_messages m
  WHERE m.thread_id = p_keeper_id
    AND COALESCE(m.is_internal, false) = false
  ORDER BY m.created_at DESC
  LIMIT 1;

  UPDATE public.chat_threads
  SET customer_id = COALESCE(v_keeper.customer_id, v_orphan.customer_id),
      crm_customer_id = COALESCE(v_keeper.crm_customer_id, v_orphan.crm_customer_id),
      lead_id = COALESCE(v_keeper.lead_id, v_orphan.lead_id),
      channel_identity_id = COALESCE(v_keeper.channel_identity_id, v_orphan.channel_identity_id),
      channel_instance_id = COALESCE(v_keeper.channel_instance_id, v_orphan.channel_instance_id),
      primary_phone_e164 = COALESCE(nullif(btrim(v_keeper.primary_phone_e164), ''), nullif(btrim(v_orphan.primary_phone_e164), '')),
      guest_name = COALESCE(nullif(btrim(v_keeper.guest_name), ''), nullif(btrim(v_orphan.guest_name), '')),
      guest_email = COALESCE(nullif(btrim(v_keeper.guest_email), ''), nullif(btrim(v_orphan.guest_email), '')),
      internal_notes = v_merged_notes,
      last_message_at = GREATEST(COALESCE(v_keeper.last_message_at, v_orphan.last_message_at), v_last_at),
      last_message_text = COALESCE(v_last_text, v_keeper.last_message_text, v_orphan.last_message_text),
      metadata = COALESCE(v_orphan.metadata, '{}'::jsonb) || COALESCE(v_keeper.metadata, '{}'::jsonb)
        || CASE
             WHEN lower(COALESCE(v_orphan.metadata->>'whatsapp_jid', '')) LIKE '%@lid'
               THEN jsonb_build_object('whatsapp_lid', lower(v_orphan.metadata->>'whatsapp_jid'))
             ELSE '{}'::jsonb
           END
  WHERE id = p_keeper_id;

  SELECT data_type INTO v_tags_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'chat_threads' AND column_name = 'tags';

  IF v_tags_type = 'jsonb' THEN
    EXECUTE 'UPDATE public.chat_threads SET tags = to_jsonb($1) WHERE id = $2'
    USING v_merged_tags, p_keeper_id;
  ELSIF v_tags_type = 'ARRAY' THEN
    EXECUTE 'UPDATE public.chat_threads SET tags = $1 WHERE id = $2'
    USING v_merged_tags, p_keeper_id;
  END IF;

  RETURN p_keeper_id;
END;
$$;

REVOKE ALL ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) TO service_role;

-- 2) Mescla todas as duplicatas ativas (grupos @g.us e DMs) que compartilham a mesma chave canônica computada
DO $$
DECLARE
  v_rec RECORD;
BEGIN
  FOR v_rec IN
    WITH computed AS (
      SELECT
        id,
        store_id,
        created_at,
        public.compute_chat_thread_canonical_key(
          store_id, context_type, thread_type, entity_id, primary_phone_e164, coalesce(metadata, '{}'::jsonb)
        ) AS target_key
      FROM public.chat_threads
      WHERE NOT (coalesce(metadata, '{}'::jsonb) ? 'merged_into')
        AND status IS DISTINCT FROM 'archived'
    ),
    ranked AS (
      SELECT
        id,
        target_key,
        first_value(id) OVER (PARTITION BY target_key ORDER BY created_at ASC, id ASC) AS keeper_id,
        row_number() OVER (PARTITION BY target_key ORDER BY created_at ASC, id ASC) AS rn
      FROM computed
      WHERE target_key IS NOT NULL
    )
    SELECT keeper_id, id AS orphan_id
    FROM ranked
    WHERE rn > 1
  LOOP
    PERFORM public.merge_duplicate_chat_threads(v_rec.keeper_id, v_rec.orphan_id);
  END LOOP;
END
$$;

-- 3) Atualiza canonical_key nas threads sobreviventes (pulando linhas arquivadas/mescladas)
UPDATE public.chat_threads t
SET canonical_key = public.compute_chat_thread_canonical_key(
      t.store_id, t.context_type, t.thread_type, t.entity_id, t.primary_phone_e164, coalesce(t.metadata, '{}'::jsonb)
    )
WHERE NOT (coalesce(t.metadata, '{}'::jsonb) ? 'merged_into')
  AND t.status IS DISTINCT FROM 'archived'
  AND t.canonical_key IS DISTINCT FROM public.compute_chat_thread_canonical_key(
      t.store_id, t.context_type, t.thread_type, t.entity_id, t.primary_phone_e164, coalesce(t.metadata, '{}'::jsonb)
    );

-- 4) Garante índice único parcial e trigger
CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_threads_canonical_key
  ON public.chat_threads (canonical_key)
  WHERE canonical_key IS NOT NULL;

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

COMMIT;

NOTIFY pgrst, 'reload schema';
