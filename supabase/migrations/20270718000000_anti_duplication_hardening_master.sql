-- Migration: 20270718000000_anti_duplication_hardening_master.sql
-- Hardening transacional anti-duplicação (customers_crm, chat_threads, chat_messages, media_assets, orders, financial_transactions, commercial_invoices)

BEGIN;

-- 1. Coluna sha256 em media_assets para deduplicação de mídia por conteúdo
ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS sha256 TEXT;

CREATE INDEX IF NOT EXISTS idx_media_assets_store_sha256
  ON public.media_assets (store_id, sha256)
  WHERE sha256 IS NOT NULL;

-- 2. Idempotency keys opcionais com índice único parcial por loja em tabelas transacionais
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_store_idempotency_key
  ON public.orders (store_id, idempotency_key)
  WHERE store_id IS NOT NULL AND idempotency_key IS NOT NULL;

ALTER TABLE public.financial_transactions
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_transactions_store_idempotency_key
  ON public.financial_transactions (store_id, idempotency_key)
  WHERE store_id IS NOT NULL AND idempotency_key IS NOT NULL;

ALTER TABLE public.commercial_invoices
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_commercial_invoices_store_idempotency_key
  ON public.commercial_invoices (store_id, idempotency_key)
  WHERE store_id IS NOT NULL AND idempotency_key IS NOT NULL;

-- 3. Upgrade deduplicate_and_link_lead_to_customer:
--    - Filtra deleted_at IS NULL em customers_crm
--    - Trata unique_violation (23505) em concorrência sobre uq_customers_crm_store_canonical_phone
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
  v_lead_canonical_e164 TEXT;
  v_lead_digits TEXT;
  v_suffix8 TEXT;
  v_is_real_email BOOLEAN;
  v_avatar TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (public.is_platform_admin() OR public.is_store_staff(p_store_id)) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT * INTO v_lead
  FROM public.leads_crm
  WHERE id = p_lead_id AND store_id = p_store_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead nao encontrado ou nao pertence a este tenant.';
  END IF;

  v_lead_canonical_e164 := public.canonicalize_phone_e164(v_lead.phone);
  v_lead_digits := COALESCE(v_lead.phone_normalized_digits, public.normalize_crm_phone_digits(v_lead.phone));
  v_suffix8 := CASE WHEN v_lead_digits IS NOT NULL AND length(v_lead_digits) >= 8 THEN right(v_lead_digits, 8) ELSE NULL END;

  v_is_real_email :=
    v_lead.email IS NOT NULL
    AND btrim(v_lead.email) <> ''
    AND lower(v_lead.email) NOT LIKE '%@whatsapp.waesy'
    AND lower(v_lead.email) NOT LIKE '%@sem-email.waesy.local';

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
    WHERE store_id = p_store_id AND deleted_at IS NULL AND document = v_doc
    LIMIT 1;
  END IF;

  IF v_customer_id IS NULL AND v_lead.phone IS NOT NULL AND btrim(v_lead.phone) <> '' THEN
    SELECT id INTO v_customer_id
    FROM public.customers_crm
    WHERE store_id = p_store_id
      AND deleted_at IS NULL
      AND (
        (v_lead_canonical_e164 IS NOT NULL AND canonical_phone_e164 = v_lead_canonical_e164)
        OR phone = v_lead.phone
        OR (v_lead_digits IS NOT NULL AND public.normalize_crm_phone_digits(phone) = v_lead_digits)
        OR (v_suffix8 IS NOT NULL AND right(COALESCE(public.normalize_crm_phone_digits(phone), ''), 8) = v_suffix8)
      )
    ORDER BY (v_lead_canonical_e164 IS NOT NULL AND canonical_phone_e164 = v_lead_canonical_e164) DESC, created_at ASC
    LIMIT 1;
  END IF;

  IF v_customer_id IS NULL AND v_is_real_email THEN
    SELECT id INTO v_customer_id
    FROM public.customers_crm
    WHERE store_id = p_store_id AND deleted_at IS NULL AND lower(email) = lower(v_lead.email)
    LIMIT 1;
  END IF;

  IF v_customer_id IS NULL THEN
    BEGIN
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
    EXCEPTION WHEN unique_violation THEN
      SELECT id INTO v_customer_id
      FROM public.customers_crm
      WHERE store_id = p_store_id
        AND deleted_at IS NULL
        AND (
          (v_lead_canonical_e164 IS NOT NULL AND canonical_phone_e164 = v_lead_canonical_e164)
          OR (v_lead.phone IS NOT NULL AND phone = v_lead.phone)
          OR (v_lead_digits IS NOT NULL AND public.normalize_crm_phone_digits(phone) = v_lead_digits)
          OR (v_suffix8 IS NOT NULL AND right(COALESCE(public.normalize_crm_phone_digits(phone), ''), 8) = v_suffix8)
        )
      ORDER BY (v_lead_canonical_e164 IS NOT NULL AND canonical_phone_e164 = v_lead_canonical_e164) DESC, created_at DESC
      LIMIT 1;
    END;
  END IF;

  IF v_customer_id IS NOT NULL THEN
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

    UPDATE public.leads_crm
    SET customer_id = v_customer_id,
        updated_at = now()
    WHERE id = p_lead_id AND store_id = p_store_id AND customer_id IS NULL;

    SELECT p.id INTO v_profile_id
    FROM public.profiles p
    WHERE (v_is_real_email AND lower(p.email) = lower(v_lead.email))
       OR (v_lead_digits IS NOT NULL AND public.normalize_crm_phone_digits(p.phone) = v_lead_digits)
    LIMIT 1;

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
  END IF;

  RETURN v_customer_id;
END;
$$;

REVOKE ALL ON FUNCTION public.deduplicate_and_link_lead_to_customer(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deduplicate_and_link_lead_to_customer(uuid, uuid) TO authenticated, service_role;

-- 4. Upgrade merge_duplicate_chat_threads:
--    - Corrige colisão de idempotency_key quando store_id é NULL na thread órfã
--    - Preserva whatsapp_lid não-nulo de qualquer uma das threads
--    - Relinka tabelas operacionais adicionais (tickets, flow_runs, touchpoints)
CREATE OR REPLACE FUNCTION public.merge_duplicate_chat_threads(
  p_keeper_id uuid,
  p_orphan_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_first_id uuid;
  v_second_id uuid;
  v_keeper public.chat_threads%ROWTYPE;
  v_orphan public.chat_threads%ROWTYPE;
  v_keeper_name_locked boolean := false;
  v_merged_tags text[];
  v_tags_type text;
  v_merged_notes text;
  v_last_at timestamptz;
  v_last_raw_msg text;
  v_last_msg_type text;
  v_last_text text;
  v_resolved_guest_name text;
  v_orphan_buff public.ai_message_debounce_buffers%ROWTYPE;
  v_resolved_lid text;
BEGIN
  IF p_keeper_id IS NULL OR p_orphan_id IS NULL OR p_keeper_id = p_orphan_id THEN
    RETURN p_keeper_id;
  END IF;

  v_first_id := LEAST(p_keeper_id, p_orphan_id);
  v_second_id := GREATEST(p_keeper_id, p_orphan_id);
  PERFORM 1 FROM public.chat_threads WHERE id = v_first_id FOR UPDATE;
  PERFORM 1 FROM public.chat_threads WHERE id = v_second_id FOR UPDATE;

  SELECT * INTO v_keeper FROM public.chat_threads WHERE id = p_keeper_id;
  SELECT * INTO v_orphan FROM public.chat_threads WHERE id = p_orphan_id;

  IF v_keeper.id IS NULL OR v_orphan.id IS NULL THEN
    RETURN p_keeper_id;
  END IF;

  IF v_keeper.store_id IS DISTINCT FROM v_orphan.store_id THEN
    RAISE EXCEPTION 'Cross-tenant thread merge blocked';
  END IF;

  UPDATE public.chat_messages
  SET crypto_aad_thread_id = COALESCE(crypto_aad_thread_id, thread_id)
  WHERE thread_id = p_orphan_id
    AND message LIKE 'waesy-msg:v2:%';

  -- Remove duplicatas internas dentro da própria orphanId (idempotency_key repetido)
  DELETE FROM public.chat_messages a
  USING public.chat_messages b
  WHERE a.thread_id = p_orphan_id
    AND b.thread_id = p_orphan_id
    AND a.id > b.id
    AND a.idempotency_key IS NOT NULL
    AND a.idempotency_key = b.idempotency_key;

  -- Remove mensagens da órfã que colidem com keeper (incluindo store_id NULL)
  DELETE FROM public.chat_messages o
  USING public.chat_messages k
  WHERE o.thread_id = p_orphan_id
    AND k.thread_id = p_keeper_id
    AND (
      (o.external_message_id IS NOT NULL AND o.external_message_id = k.external_message_id)
      OR (
        o.provider_name IS NOT NULL AND o.provider_message_id IS NOT NULL
        AND o.provider_name = k.provider_name AND o.provider_message_id = k.provider_message_id
      )
      OR (o.client_message_id IS NOT NULL AND o.client_message_id = k.client_message_id)
      OR (
        o.idempotency_key IS NOT NULL
        AND COALESCE(o.store_id, v_orphan.store_id, v_keeper.store_id) = COALESCE(k.store_id, v_keeper.store_id)
        AND o.idempotency_key = k.idempotency_key
      )
    );

  UPDATE public.chat_messages
  SET thread_id = p_keeper_id,
      store_id = COALESCE(store_id, v_keeper.store_id)
  WHERE thread_id = p_orphan_id;

  UPDATE public.whatsapp_outbox
  SET thread_id = p_keeper_id
  WHERE thread_id = p_orphan_id AND store_id = v_keeper.store_id;

  UPDATE public.whatsapp_scheduled_messages
  SET thread_id = p_keeper_id
  WHERE thread_id = p_orphan_id AND store_id = v_keeper.store_id;

  DELETE FROM public.chat_thread_identities o
  USING public.chat_thread_identities k
  WHERE o.thread_id = p_orphan_id
    AND k.thread_id = p_keeper_id
    AND o.store_id = k.store_id
    AND o.channel = k.channel
    AND o.identity_key = k.identity_key;

  UPDATE public.chat_thread_identities
  SET thread_id = p_keeper_id
  WHERE thread_id = p_orphan_id AND store_id = v_keeper.store_id;

  IF EXISTS (
    SELECT 1 FROM public.ai_conversation_sessions
    WHERE store_id = v_keeper.store_id AND thread_id = p_keeper_id
  ) THEN
    DELETE FROM public.ai_conversation_sessions
    WHERE store_id = v_keeper.store_id AND thread_id = p_orphan_id;
  ELSE
    UPDATE public.ai_conversation_sessions
    SET thread_id = p_keeper_id, updated_at = now()
    WHERE store_id = v_keeper.store_id AND thread_id = p_orphan_id;
  END IF;

  SELECT * INTO v_orphan_buff
  FROM public.ai_message_debounce_buffers
  WHERE store_id = v_keeper.store_id AND thread_id = p_orphan_id AND status IN ('buffering', 'processing')
  LIMIT 1;

  IF v_orphan_buff.id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.ai_message_debounce_buffers
      WHERE store_id = v_keeper.store_id AND thread_id = p_keeper_id AND status IN ('buffering', 'processing')
    ) THEN
      UPDATE public.ai_message_debounce_buffers
      SET events_json = COALESCE(events_json, '[]'::jsonb) || COALESCE(v_orphan_buff.events_json, '[]'::jsonb),
          multimodal_json = COALESCE(multimodal_json, '[]'::jsonb) || COALESCE(v_orphan_buff.multimodal_json, '[]'::jsonb),
          flush_at = GREATEST(flush_at, v_orphan_buff.flush_at),
          updated_at = now()
      WHERE store_id = v_keeper.store_id AND thread_id = p_keeper_id AND status = 'buffering';

      UPDATE public.ai_message_debounce_buffers
      SET status = 'cancelled', updated_at = now()
      WHERE id = v_orphan_buff.id;
    ELSE
      UPDATE public.ai_message_debounce_buffers
      SET thread_id = p_keeper_id, updated_at = now()
      WHERE id = v_orphan_buff.id;
    END IF;
  END IF;

  UPDATE public.ai_message_debounce_buffers
  SET thread_id = p_keeper_id
  WHERE store_id = v_keeper.store_id AND thread_id = p_orphan_id AND status IN ('flushed', 'cancelled');

  UPDATE public.ai_decision_traces
  SET thread_id = p_keeper_id
  WHERE store_id = v_keeper.store_id AND thread_id = p_orphan_id;

  IF to_regclass('public.chat_thread_tag_assignments') IS NOT NULL THEN
    DELETE FROM public.chat_thread_tag_assignments o
    USING public.chat_thread_tag_assignments k
    WHERE o.thread_id = p_orphan_id AND k.thread_id = p_keeper_id AND o.tag_id = k.tag_id;

    UPDATE public.chat_thread_tag_assignments
    SET thread_id = p_keeper_id
    WHERE thread_id = p_orphan_id;
  END IF;

  IF to_regclass('public.store_support_tickets') IS NOT NULL THEN
    UPDATE public.store_support_tickets SET chat_thread_id = p_keeper_id WHERE chat_thread_id = p_orphan_id;
  END IF;
  IF to_regclass('public.whatsapp_flow_runs') IS NOT NULL THEN
    UPDATE public.whatsapp_flow_runs SET thread_id = p_keeper_id WHERE thread_id = p_orphan_id;
  END IF;
  IF to_regclass('public.ad_attribution_touchpoints') IS NOT NULL THEN
    UPDATE public.ad_attribution_touchpoints SET thread_id = p_keeper_id WHERE thread_id = p_orphan_id;
  END IF;

  IF v_keeper.crm_customer_id IS NOT NULL THEN
    SELECT COALESCE(name_locked_by_staff, false) INTO v_keeper_name_locked
    FROM public.customers_crm
    WHERE id = v_keeper.crm_customer_id;
  END IF;

  v_resolved_guest_name := CASE
    WHEN v_keeper_name_locked AND nullif(btrim(v_keeper.guest_name), '') IS NOT NULL THEN v_keeper.guest_name
    WHEN NOT public.is_synthetic_contact_label(v_keeper.guest_name)
      THEN v_keeper.guest_name
    WHEN NOT public.is_synthetic_contact_label(v_orphan.guest_name)
      THEN v_orphan.guest_name
    ELSE COALESCE(nullif(btrim(v_keeper.guest_name), ''), nullif(btrim(v_orphan.guest_name), ''))
  END;

  SELECT COALESCE(array_agg(DISTINCT elem), ARRAY[]::text[]) INTO v_merged_tags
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

  SELECT m.created_at, m.message, m.message_type
  INTO v_last_at, v_last_raw_msg, v_last_msg_type
  FROM public.chat_messages m
  WHERE m.thread_id = p_keeper_id
    AND COALESCE(m.is_internal, false) = false
  ORDER BY m.ingested_seq DESC, m.created_at DESC
  LIMIT 1;

  v_last_text := CASE
    WHEN v_last_raw_msg IS NULL THEN NULL
    WHEN v_last_raw_msg LIKE 'waesy-msg:%' THEN
      CASE v_last_msg_type
        WHEN 'image' THEN '[Imagem]'
        WHEN 'video' THEN '[Video]'
        WHEN 'audio' THEN '[Audio]'
        WHEN 'document' THEN '[Documento]'
        ELSE '[Mensagem protegida]'
      END
    ELSE left(v_last_raw_msg, 280)
  END;

  v_resolved_lid := COALESCE(
    nullif(btrim(v_keeper.metadata->>'whatsapp_lid'), ''),
    nullif(btrim(v_orphan.metadata->>'whatsapp_lid'), ''),
    CASE WHEN lower(COALESCE(v_orphan.metadata->>'whatsapp_jid', '')) LIKE '%@lid' THEN lower(v_orphan.metadata->>'whatsapp_jid') ELSE NULL END,
    CASE WHEN lower(COALESCE(v_keeper.metadata->>'whatsapp_jid', '')) LIKE '%@lid' THEN lower(v_keeper.metadata->>'whatsapp_jid') ELSE NULL END
  );

  UPDATE public.chat_threads
  SET customer_id = COALESCE(v_keeper.customer_id, v_orphan.customer_id),
      crm_customer_id = COALESCE(v_keeper.crm_customer_id, v_orphan.crm_customer_id),
      lead_id = COALESCE(v_keeper.lead_id, v_orphan.lead_id),
      channel_identity_id = COALESCE(v_keeper.channel_identity_id, v_orphan.channel_identity_id),
      channel_instance_id = COALESCE(v_keeper.channel_instance_id, v_orphan.channel_instance_id),
      primary_phone_e164 = COALESCE(nullif(btrim(v_keeper.primary_phone_e164), ''), nullif(btrim(v_orphan.primary_phone_e164), '')),
      guest_name = v_resolved_guest_name,
      guest_email = COALESCE(nullif(btrim(v_keeper.guest_email), ''), nullif(btrim(v_orphan.guest_email), '')),
      internal_notes = v_merged_notes,
      meta_window_expires_at = GREATEST(v_keeper.meta_window_expires_at, v_orphan.meta_window_expires_at),
      handoff_mode = CASE
        WHEN 'human_active' IN (v_keeper.handoff_mode, v_orphan.handoff_mode) THEN 'human_active'
        ELSE v_keeper.handoff_mode
      END,
      ai_paused_until = GREATEST(v_keeper.ai_paused_until, v_orphan.ai_paused_until),
      opt_out = COALESCE(v_keeper.opt_out, false) OR COALESCE(v_orphan.opt_out, false),
      opt_out_at = COALESCE(v_keeper.opt_out_at, v_orphan.opt_out_at),
      last_message_at = GREATEST(COALESCE(v_keeper.last_message_at, v_orphan.last_message_at), v_last_at),
      last_message_text = COALESCE(v_last_text, v_keeper.last_message_text, v_orphan.last_message_text),
      metadata = ((COALESCE(v_orphan.metadata, '{}'::jsonb) || COALESCE(v_keeper.metadata, '{}'::jsonb)) - 'merged_into' - 'merged_at')
        || CASE
             WHEN v_resolved_lid IS NOT NULL THEN jsonb_build_object('whatsapp_lid', v_resolved_lid)
             ELSE '{}'::jsonb
           END
  WHERE id = p_keeper_id;

  SELECT data_type INTO v_tags_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'chat_threads' AND column_name = 'tags';

  IF v_tags_type = 'jsonb' THEN
    EXECUTE 'UPDATE public.chat_threads SET tags = to_jsonb($1) WHERE id = $2' USING v_merged_tags, p_keeper_id;
  ELSIF v_tags_type = 'ARRAY' THEN
    EXECUTE 'UPDATE public.chat_threads SET tags = $1 WHERE id = $2' USING v_merged_tags, p_keeper_id;
  END IF;

  RETURN p_keeper_id;
END;
$$;

REVOKE ALL ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
