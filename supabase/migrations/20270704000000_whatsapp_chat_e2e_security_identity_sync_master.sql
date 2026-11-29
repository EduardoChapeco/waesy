-- ============================================================================
-- MIGRATION: 20270704000000_whatsapp_chat_e2e_security_identity_sync_master.sql
-- DESCRIPTION: Remediacao Estrutural E2E do Ecossistema WhatsApp/Chat:
--   1) Desambiguacao FK crm_customer_id (customers_crm) vs customer_id (profiles)
--   2) Isolamento store_id em chat_messages para Realtime nativo e dedup multi-tenant
--   3) Chave canonica com suporte a @lid + RPC atomica merge_duplicate_chat_threads
--   4) Correcao da RPC deduplicate_and_link_lead_to_customer sem violacao de FK
--   5) Indice parcial correto para whatsapp_scheduled_messages (status = 'scheduled')
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. VINCULO CANONICO chat_threads.crm_customer_id -> customers_crm(id)
-- ----------------------------------------------------------------------------
ALTER TABLE public.chat_threads
  ADD COLUMN IF NOT EXISTS crm_customer_id UUID REFERENCES public.customers_crm(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_chat_threads_store_crm_customer
  ON public.chat_threads (store_id, crm_customer_id)
  WHERE crm_customer_id IS NOT NULL;

-- Backfill seguro a partir de metadata->>'crm_customer_id' e leads_crm.customer_id
UPDATE public.chat_threads t
SET crm_customer_id = c.id
FROM public.customers_crm c
WHERE t.crm_customer_id IS NULL
  AND t.store_id = c.store_id
  AND (t.metadata->>'crm_customer_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND c.id = (t.metadata->>'crm_customer_id')::uuid;

UPDATE public.chat_threads t
SET crm_customer_id = l.customer_id
FROM public.leads_crm l
WHERE t.crm_customer_id IS NULL
  AND t.lead_id = l.id
  AND t.store_id = l.store_id
  AND l.customer_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. ISOLAMENTO MULTI-TENANT NATIVO EM chat_messages (store_id + Realtime RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE;

UPDATE public.chat_messages m
SET store_id = t.store_id
FROM public.chat_threads t
WHERE m.thread_id = t.id
  AND m.store_id IS NULL
  AND t.store_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_store_created_at
  ON public.chat_messages (store_id, created_at DESC)
  WHERE store_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.trg_chat_messages_populate_store_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.store_id IS NULL AND NEW.thread_id IS NOT NULL THEN
    SELECT t.store_id INTO NEW.store_id
    FROM public.chat_threads t
    WHERE t.id = NEW.thread_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_messages_populate_store_id ON public.chat_messages;
CREATE TRIGGER trg_chat_messages_populate_store_id
  BEFORE INSERT OR UPDATE OF thread_id
  ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_chat_messages_populate_store_id();

-- Substitui indice global cross-tenant de provider_message_id por indice isolado por thread/tenant
DROP INDEX IF EXISTS public.chat_messages_provider_message_uq;
CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_messages_thread_provider_message
  ON public.chat_messages (thread_id, provider_name, provider_message_id)
  WHERE provider_name IS NOT NULL AND provider_message_id IS NOT NULL;

-- Politica SELECT otimizada para Realtime com filtro store_id
DROP POLICY IF EXISTS "chat_messages_wave2_select" ON public.chat_messages;
CREATE POLICY "chat_messages_wave2_select"
  ON public.chat_messages
  FOR SELECT
  TO authenticated
  USING (
    sender_id = (SELECT auth.uid())
    OR (store_id IS NOT NULL AND public.is_store_staff(store_id))
    OR public.is_platform_admin()
    OR public.can_access_chat_thread(thread_id)
  );

-- ----------------------------------------------------------------------------
-- 3. CHAVE CANONICA UNIVERSAL (@lid + 9o DIGITO BR) & MERGE ATOMICO SEM 23505
-- ----------------------------------------------------------------------------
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
BEGIN
  IF p_store IS NULL OR p_context IS DISTINCT FROM 'whatsapp' THEN
    RETURN NULL;
  END IF;
  IF p_type IN ('channel', 'ai_assistant', 'copilot', 'project') THEN
    RETURN NULL;
  END IF;

  v_jid := lower(btrim(coalesce(p_meta->>'whatsapp_jid', p_entity, '')));

  IF p_type = 'group' OR v_jid LIKE '%@g.us' OR coalesce(p_meta->>'is_group', '') = 'true' THEN
    v_group := lower(btrim(coalesce(p_meta->>'group_jid', p_meta->>'whatsapp_jid', p_entity, '')));
    IF v_group LIKE '%@g.us' THEN
      RETURN p_store::text || '|group|' || v_group;
    END IF;
    RETURN NULL;
  END IF;

  -- Se houver telefone valido (mesmo que o JID seja @lid), canoniza para DM por telefone
  v_digits := regexp_replace(
    coalesce(
      nullif(btrim(p_phone), ''),
      CASE WHEN v_jid LIKE '%@lid' THEN '' ELSE split_part(v_jid, '@', 1) END,
      ''
    ),
    '\D',
    '',
    'g'
  );

  -- Normalizacao celular BR: 10/11 digitos locais ganham DDI 55; 12 digitos moveis ganham 9o digito
  IF length(v_digits) IN (10, 11) AND left(v_digits, 2) <> '55' THEN
    v_digits := '55' || v_digits;
  END IF;
  IF length(v_digits) = 12 AND left(v_digits, 2) = '55' AND substr(v_digits, 5, 1) ~ '[6-9]' THEN
    v_digits := left(v_digits, 4) || '9' || substr(v_digits, 5);
  END IF;

  IF length(v_digits) BETWEEN 10 AND 15 THEN
    RETURN p_store::text || '|dm|' || v_digits;
  END IF;

  -- Identidade @lid sem telefone resolvido recebe chave canonica deterministica (impede multiplos @lid iguais)
  v_lid := lower(btrim(coalesce(
    CASE WHEN v_jid LIKE '%@lid' THEN v_jid ELSE NULL END,
    CASE WHEN lower(coalesce(p_meta->>'whatsapp_lid', '')) LIKE '%@lid' THEN p_meta->>'whatsapp_lid' ELSE NULL END,
    CASE WHEN lower(coalesce(p_entity, '')) LIKE '%@lid' THEN p_entity ELSE NULL END,
    ''
  )));
  IF v_lid LIKE '%@lid' THEN
    RETURN p_store::text || '|lid|' || v_lid;
  END IF;

  RETURN NULL;
END;
$$;

-- RPC Atomica para mesclar thread duplicada (ex: @lid -> +55...) sem colisao 23505 em chat_messages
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

  -- 1. Remove mensagens duplicadas da thread orfa que ja existem na keeper (evita 23505)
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

  -- 2. Move todas as mensagens remanescentes para a thread keeper
  UPDATE public.chat_messages
  SET thread_id = p_keeper_id,
      store_id = v_keeper.store_id
  WHERE thread_id = p_orphan_id;

  -- 3. Move agendamentos e outbox pendentes
  UPDATE public.whatsapp_outbox
  SET thread_id = p_keeper_id
  WHERE thread_id = p_orphan_id AND store_id = v_keeper.store_id;

  UPDATE public.whatsapp_scheduled_messages
  SET thread_id = p_keeper_id
  WHERE thread_id = p_orphan_id AND store_id = v_keeper.store_id;

  -- 4. Consolida tags, notas internas e vinculos de CRM/identidade
  SELECT COALESCE(array_agg(DISTINCT tag), ARRAY[]::text[])
  INTO v_merged_tags
  FROM unnest(COALESCE(v_keeper.tags, ARRAY[]::text[]) || COALESCE(v_orphan.tags, ARRAY[]::text[])) AS tag
  WHERE tag IS NOT NULL AND btrim(tag) <> '';

  v_merged_notes := CASE
    WHEN nullif(btrim(v_keeper.internal_notes), '') IS NOT NULL
     AND nullif(btrim(v_orphan.internal_notes), '') IS NOT NULL
     AND btrim(v_keeper.internal_notes) <> btrim(v_orphan.internal_notes)
      THEN v_keeper.internal_notes || E'\n---\n' || v_orphan.internal_notes
    ELSE COALESCE(nullif(btrim(v_keeper.internal_notes), ''), nullif(btrim(v_orphan.internal_notes), ''))
  END;

  -- 5. Arquiva primeiro a orfa limpando canonical_key para liberar a chave canonica
  UPDATE public.chat_threads
  SET status = 'archived',
      canonical_key = NULL,
      metadata = COALESCE(v_orphan.metadata, '{}'::jsonb)
        || jsonb_build_object('merged_into', p_keeper_id, 'merged_at', now()),
      updated_at = now()
  WHERE id = p_orphan_id;

  -- 6. Recalcula ultima mensagem real da keeper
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
      tags = v_merged_tags,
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

  RETURN p_keeper_id;
END;
$$;

REVOKE ALL ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. CORRECAO DA RPC deduplicate_and_link_lead_to_customer (ZERO FK CRASH)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.deduplicate_and_link_lead_to_customer(
  p_lead_id uuid,
  p_store_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_lead RECORD;
  v_customer_id UUID;
  v_profile_id UUID;
  v_existing_lead_count INTEGER;
  v_doc TEXT;
  v_lead_digits TEXT;
  v_suffix8 TEXT;
  v_is_real_email BOOLEAN;
  v_avatar TEXT;
BEGIN
  SELECT * INTO v_lead
  FROM public.leads_crm
  WHERE id = p_lead_id AND store_id = p_store_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead nao encontrado ou nao pertence a este tenant.';
  END IF;

  v_lead_digits := COALESCE(v_lead.phone_normalized_digits, public.normalize_crm_phone_digits(v_lead.phone));
  v_suffix8 := CASE WHEN v_lead_digits IS NOT NULL AND length(v_lead_digits) >= 8 THEN right(v_lead_digits, 8) ELSE NULL END;

  v_is_real_email :=
    v_lead.email IS NOT NULL
    AND btrim(v_lead.email) <> ''
    AND lower(v_lead.email) NOT LIKE '%@whatsapp.waesy'
    AND lower(v_lead.email) NOT LIKE '%@sem-email.waesy.local';

  -- Se ja houver customer_id em leads_crm, sincroniza crm_customer_id em chat_threads com seguranca
  IF v_lead.customer_id IS NOT NULL THEN
    SELECT p.id INTO v_profile_id
    FROM public.profiles p
    WHERE (v_is_real_email AND lower(p.email) = lower(v_lead.email))
       OR (v_lead_digits IS NOT NULL AND public.normalize_crm_phone_digits(p.phone) = v_lead_digits)
    LIMIT 1;

    UPDATE public.chat_threads
    SET crm_customer_id = v_lead.customer_id,
        customer_id = COALESCE(customer_id, v_profile_id),
        lead_id = COALESCE(lead_id, p_lead_id),
        metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('crm_customer_id', v_lead.customer_id)
    WHERE store_id = p_store_id
      AND (
        lead_id = p_lead_id
        OR (v_lead.phone IS NOT NULL AND btrim(v_lead.phone) <> '' AND primary_phone_e164 = v_lead.phone)
        OR (v_lead_digits IS NOT NULL AND public.normalize_crm_phone_digits(primary_phone_e164) = v_lead_digits)
        OR (v_suffix8 IS NOT NULL AND right(COALESCE(public.normalize_crm_phone_digits(primary_phone_e164), ''), 8) = v_suffix8)
      );

    RETURN v_lead.customer_id;
  END IF;

  v_doc := COALESCE(
    NULLIF(btrim(v_lead.document), ''),
    NULLIF(btrim(v_lead.custom_fields ->> 'cpf'), ''),
    NULLIF(btrim(v_lead.custom_fields ->> 'document'), '')
  );

  v_avatar := COALESCE(
    NULLIF(btrim(v_lead.custom_fields ->> 'avatar_url'), ''),
    NULLIF(btrim(v_lead.custom_fields ->> 'photo_url'), '')
  );

  IF v_doc IS NOT NULL THEN
    SELECT id INTO v_customer_id
    FROM public.customers_crm
    WHERE store_id = p_store_id AND document = v_doc
    LIMIT 1;
  END IF;

  IF v_customer_id IS NULL AND v_lead.phone IS NOT NULL AND btrim(v_lead.phone) <> '' THEN
    SELECT id INTO v_customer_id
    FROM public.customers_crm
    WHERE store_id = p_store_id
      AND (
        phone = v_lead.phone
        OR (v_lead_digits IS NOT NULL AND public.normalize_crm_phone_digits(phone) = v_lead_digits)
        OR (v_suffix8 IS NOT NULL AND right(COALESCE(public.normalize_crm_phone_digits(phone), ''), 8) = v_suffix8)
      )
    LIMIT 1;
  END IF;

  IF v_customer_id IS NULL AND v_is_real_email THEN
    SELECT id INTO v_customer_id
    FROM public.customers_crm
    WHERE store_id = p_store_id AND lower(email) = lower(v_lead.email)
    LIMIT 1;
  END IF;

  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers_crm (
      store_id, kind, full_name, name, email, phone, document, avatar_url,
      channel, tags, notes, lifetime_lead_count, last_commercial_touch_at, lgpd_accepted, custom_fields
    ) VALUES (
      p_store_id, 'individual',
      COALESCE(v_lead.full_name, v_lead.title, 'Cliente'),
      COALESCE(v_lead.full_name, v_lead.title, 'Cliente'),
      CASE WHEN v_is_real_email THEN v_lead.email ELSE NULL END,
      v_lead.phone, v_doc, v_avatar,
      COALESCE(v_lead.source, 'kanban'),
      COALESCE(v_lead.tags, ARRAY[]::text[]),
      v_lead.notes, 1,
      COALESCE(v_lead.created_at, now()),
      COALESCE(v_lead.lgpd_accepted, true),
      COALESCE(v_lead.custom_fields, '{}'::jsonb)
    )
    RETURNING id INTO v_customer_id;
  ELSE
    SELECT COUNT(*) INTO v_existing_lead_count
    FROM public.leads_crm
    WHERE store_id = p_store_id AND customer_id = v_customer_id;

    UPDATE public.customers_crm
    SET full_name = COALESCE(NULLIF(btrim(full_name), ''), v_lead.full_name),
        name = COALESCE(NULLIF(btrim(name), ''), v_lead.full_name),
        phone = COALESCE(NULLIF(btrim(phone), ''), v_lead.phone),
        email = COALESCE(NULLIF(btrim(email), ''), CASE WHEN v_is_real_email THEN v_lead.email ELSE NULL END),
        document = COALESCE(NULLIF(btrim(document), ''), v_doc),
        avatar_url = COALESCE(NULLIF(btrim(avatar_url), ''), v_avatar),
        lifetime_lead_count = GREATEST(lifetime_lead_count, v_existing_lead_count + 1),
        last_commercial_touch_at = now(),
        updated_at = now()
    WHERE id = v_customer_id;
  END IF;

  UPDATE public.leads_crm
  SET customer_id = v_customer_id, updated_at = now()
  WHERE id = p_lead_id AND store_id = p_store_id;

  SELECT p.id INTO v_profile_id
  FROM public.profiles p
  WHERE (v_is_real_email AND lower(p.email) = lower(v_lead.email))
     OR (v_lead_digits IS NOT NULL AND public.normalize_crm_phone_digits(p.phone) = v_lead_digits)
  LIMIT 1;

  -- Atualiza crm_customer_id (customers_crm) e customer_id (somente se existir profile civil)
  UPDATE public.chat_threads
  SET crm_customer_id = v_customer_id,
      customer_id = COALESCE(customer_id, v_profile_id),
      lead_id = COALESCE(lead_id, p_lead_id),
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('crm_customer_id', v_customer_id)
  WHERE store_id = p_store_id
    AND (
      lead_id = p_lead_id
      OR (v_lead.phone IS NOT NULL AND btrim(v_lead.phone) <> '' AND primary_phone_e164 = v_lead.phone)
      OR (v_lead_digits IS NOT NULL AND public.normalize_crm_phone_digits(primary_phone_e164) = v_lead_digits)
      OR (v_suffix8 IS NOT NULL AND right(COALESCE(public.normalize_crm_phone_digits(primary_phone_e164), ''), 8) = v_suffix8)
    );

  RETURN v_customer_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. INDICE PARCIAL ALINHADO PARA whatsapp_scheduled_messages & REALTIME
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_whatsapp_scheduled_messages_due_scheduled
  ON public.whatsapp_scheduled_messages (scheduled_for ASC)
  WHERE status = 'scheduled';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'chat_quick_replies') THEN
    EXECUTE 'ALTER TABLE public.chat_quick_replies REPLICA IDENTITY FULL';
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_quick_replies'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_quick_replies';
    END IF;
  END IF;
END;
$$;

COMMIT;
