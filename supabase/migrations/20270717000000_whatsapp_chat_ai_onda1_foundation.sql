-- ============================================================================
-- MIGRATION: 20270717000000_whatsapp_chat_ai_onda1_foundation.sql
-- SPEC: docs/specs/SPEC-WHATSAPP-CHAT-AI-REFACTOR.md (Onda 1 - F02..F06)
-- DESCRIPTION:
--   1. Canonical phone normalization (E.164 + BR 9th digit + @lid/@g.us guards)
--   2. chat_messages hardening (ingested_seq, store_id guard, occurred_at,
--      crypto_aad_thread_id, media_hydration_status, idempotency_key)
--   3. Identity Graph SSOT (customers_crm.canonical_phone_e164 pre-dedup + unique,
--      contact_channel_aliases, chat_thread_identities, chat_threads AI/Meta24h)
--   4. Enterprise AI/RAG schema (ai_conversation_sessions,
--      ai_message_debounce_buffers, whatsapp_smart_templates, ai_decision_traces,
--      store_knowledge_documents, store_knowledge_chunks, search_store_knowledge_hybrid)
--   5. Upgraded merge_duplicate_chat_threads (Crypto AAD + 4-way dedup + relink)
--   6. Canonical RPC upsert_canonical_chat_thread (sorted advisory locks)
--   7. Legacy backfill, outbox quarantine & write-deprecation triggers
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. CANONICAL PHONE NORMALIZATION (Aligned with whatsapp-canonical-phone.ts)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.canonicalize_phone_e164(p_raw TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_trimmed TEXT;
  v_has_intl BOOLEAN;
  v_head TEXT;
  v_digits TEXT;
BEGIN
  v_trimmed := lower(btrim(COALESCE(p_raw, '')));
  IF v_trimmed = '' THEN
    RETURN NULL;
  END IF;

  IF v_trimmed LIKE '%@lid'
     OR v_trimmed LIKE '%@g.us'
     OR v_trimmed LIKE '%@broadcast%'
  THEN
    RETURN NULL;
  END IF;

  v_has_intl := (position('@' IN v_trimmed) > 0)
    OR left(v_trimmed, 1) = '+'
    OR left(v_trimmed, 2) = '00';

  v_head := CASE
    WHEN position('@' IN v_trimmed) > 0 THEN split_part(v_trimmed, '@', 1)
    ELSE v_trimmed
  END;
  v_head := split_part(v_head, ':', 1);
  v_digits := regexp_replace(v_head, '\D', '', 'g');

  IF v_digits = '' THEN
    RETURN NULL;
  END IF;

  IF left(v_digits, 2) = '00' AND length(v_digits) > 11 THEN
    v_digits := substr(v_digits, 3);
  ELSIF NOT v_has_intl AND left(v_digits, 1) = '0' AND length(v_digits) IN (11, 12) THEN
    v_digits := substr(v_digits, 2);
  END IF;

  IF NOT v_has_intl AND length(v_digits) IN (10, 11) AND left(v_digits, 2) <> '55' THEN
    v_digits := '55' || v_digits;
  END IF;

  IF length(v_digits) = 12 AND left(v_digits, 2) = '55' AND substr(v_digits, 5, 1) ~ '[6-9]' THEN
    v_digits := left(v_digits, 4) || '9' || substr(v_digits, 5);
  END IF;

  IF length(v_digits) < 10 OR length(v_digits) > 15 THEN
    RETURN NULL;
  END IF;

  RETURN '+' || v_digits;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_synthetic_contact_label(p_val TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    NULLIF(btrim(COALESCE(p_val, '')), '') IS NULL
    OR btrim(p_val) ~ '^\+?[\d\s\-().]+$'
    OR lower(btrim(p_val)) ~ '@(lid|g\.us|s\.whatsapp\.net|c\.us|broadcast|whatsapp\.waesy)$'
    OR lower(btrim(p_val)) ~ '^(contato|contato\s+whatsapp|contato\s+meta|grupo\s+whatsapp|whatsapp|cliente|lead|visitante|atendimento)(\s|$|#)';
$$;

-- ----------------------------------------------------------------------------
-- 2. CHAT_MESSAGES HARDENING: ingested_seq, store_id, occurred_at, AAD, media, idempotency
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.chat_messages_ingested_seq_seq;

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS ingested_seq BIGINT,
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS occurred_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS crypto_aad_thread_id UUID,
  ADD COLUMN IF NOT EXISTS media_hydration_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS media_retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS media_next_retry_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS media_last_error TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- Backfill deterministic chronological ingested_seq for existing rows
WITH ordered_msgs AS (
  SELECT id, nextval('public.chat_messages_ingested_seq_seq') AS seq_val
  FROM (
    SELECT id
    FROM public.chat_messages
    WHERE ingested_seq IS NULL
    ORDER BY created_at ASC, id ASC
  ) s
)
UPDATE public.chat_messages m
SET ingested_seq = o.seq_val
FROM ordered_msgs o
WHERE m.id = o.id;

ALTER TABLE public.chat_messages
  ALTER COLUMN ingested_seq SET DEFAULT nextval('public.chat_messages_ingested_seq_seq'),
  ALTER COLUMN ingested_seq SET NOT NULL;
ALTER SEQUENCE public.chat_messages_ingested_seq_seq OWNED BY public.chat_messages.ingested_seq;

-- Backfill occurred_at from created_at before applying DEFAULT now() + NOT NULL
UPDATE public.chat_messages
SET occurred_at = COALESCE(created_at, now())
WHERE occurred_at IS NULL;

ALTER TABLE public.chat_messages
  ALTER COLUMN occurred_at SET DEFAULT now(),
  ALTER COLUMN occurred_at SET NOT NULL;

-- Backfill crypto_aad_thread_id for existing v2 encrypted messages
UPDATE public.chat_messages
SET crypto_aad_thread_id = COALESCE(crypto_aad_thread_id, thread_id)
WHERE crypto_aad_thread_id IS NULL
  AND message LIKE 'waesy-msg:v2:%';

-- Backfill store_id safely from chat_threads or valid payload->>'store_id'
UPDATE public.chat_messages m
SET store_id = t.store_id
FROM public.chat_threads t
WHERE m.thread_id = t.id
  AND m.store_id IS NULL
  AND t.store_id IS NOT NULL;

UPDATE public.chat_messages m
SET store_id = (m.payload->>'store_id')::uuid
FROM public.stores s
WHERE m.store_id IS NULL
  AND (m.payload->>'store_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND s.id = (m.payload->>'store_id')::uuid;

-- Normalize delivery_status & media_hydration_status before CHECK constraints
UPDATE public.chat_messages
SET delivery_status = 'sent'
WHERE delivery_status IS NULL
   OR delivery_status NOT IN ('queued', 'sending', 'accepted', 'sent', 'delivered', 'read', 'failed');

UPDATE public.chat_messages
SET media_hydration_status = 'none'
WHERE media_hydration_status IS NULL
   OR media_hydration_status NOT IN ('none', 'pending_retry', 'hydrated', 'failed_permanent');

ALTER TABLE public.chat_messages
  DROP CONSTRAINT IF EXISTS chk_chat_messages_media_hydration_status,
  DROP CONSTRAINT IF EXISTS chk_chat_messages_delivery_status,
  DROP CONSTRAINT IF EXISTS chk_chat_messages_channel_requires_store_id;

ALTER TABLE public.chat_messages
  ADD CONSTRAINT chk_chat_messages_media_hydration_status
    CHECK (media_hydration_status IN ('none', 'pending_retry', 'hydrated', 'failed_permanent')),
  ADD CONSTRAINT chk_chat_messages_delivery_status
    CHECK (delivery_status IN ('queued', 'sending', 'accepted', 'sent', 'delivered', 'read', 'failed')),
  ADD CONSTRAINT chk_chat_messages_channel_requires_store_id
    CHECK (store_id IS NOT NULL OR channel IS NULL);

CREATE OR REPLACE FUNCTION public.trg_chat_messages_populate_store_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_thread RECORD;
BEGIN
  IF NEW.thread_id IS NOT NULL THEN
    SELECT store_id, context_type, thread_type
      INTO v_thread
    FROM public.chat_threads
    WHERE id = NEW.thread_id;

    IF NEW.store_id IS NULL AND v_thread.store_id IS NOT NULL THEN
      NEW.store_id := v_thread.store_id;
    END IF;

    IF NEW.store_id IS NULL AND (
      NEW.channel IS NOT NULL
      OR COALESCE(v_thread.context_type, '') IN ('whatsapp', 'instagram', 'mercadolivre', 'email')
      OR COALESCE(v_thread.thread_type, '') IN ('store', 'group', 'channel', 'support')
    ) THEN
      RAISE EXCEPTION 'chat_messages.store_id cannot be NULL for tenant/channel thread %', NEW.thread_id
        USING ERRCODE = '23502';
    END IF;
  END IF;

  IF NEW.occurred_at IS NULL THEN
    NEW.occurred_at := COALESCE(NEW.created_at, now());
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.message LIKE 'waesy-msg:v2:%' THEN
      NEW.crypto_aad_thread_id := COALESCE(NEW.crypto_aad_thread_id, NEW.thread_id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.crypto_aad_thread_id IS NOT NULL AND NEW.crypto_aad_thread_id IS NULL THEN
      NEW.crypto_aad_thread_id := OLD.crypto_aad_thread_id;
    END IF;
    IF (OLD.message LIKE 'waesy-msg:v2:%' OR NEW.message LIKE 'waesy-msg:v2:%')
       AND NEW.thread_id IS DISTINCT FROM OLD.thread_id THEN
      NEW.crypto_aad_thread_id := COALESCE(NEW.crypto_aad_thread_id, OLD.crypto_aad_thread_id, OLD.thread_id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_messages_populate_store_id ON public.chat_messages;
CREATE TRIGGER trg_chat_messages_populate_store_id
  BEFORE INSERT OR UPDATE OF thread_id, store_id, message, crypto_aad_thread_id
  ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_chat_messages_populate_store_id();

CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_ingested_seq
  ON public.chat_messages (thread_id, ingested_seq ASC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_store_ingested_seq
  ON public.chat_messages (store_id, ingested_seq DESC)
  WHERE store_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_messages_store_idempotency_key
  ON public.chat_messages (store_id, idempotency_key)
  WHERE store_id IS NOT NULL AND idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_media_pending_retry
  ON public.chat_messages (media_hydration_status, media_next_retry_at ASC)
  WHERE media_hydration_status = 'pending_retry';

-- Protect chat_conversation_keys from ON DELETE CASCADE when chat_threads are deleted
DO $$
DECLARE
  v_con RECORD;
BEGIN
  IF to_regclass('public.chat_conversation_keys') IS NOT NULL THEN
    FOR v_con IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
      WHERE c.conrelid = 'public.chat_conversation_keys'::regclass
        AND c.contype = 'f'
        AND c.confrelid = 'public.chat_threads'::regclass
        AND a.attname = 'thread_id'
    LOOP
      EXECUTE format('ALTER TABLE public.chat_conversation_keys DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END LOOP;

    ALTER TABLE public.chat_conversation_keys
      ADD CONSTRAINT chat_conversation_keys_thread_id_fkey
      FOREIGN KEY (thread_id) REFERENCES public.chat_threads(id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.trg_chat_threads_prevent_aad_orphan_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.chat_messages m
    WHERE m.crypto_aad_thread_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Cannot delete chat_thread % while chat_messages.crypto_aad_thread_id references its encryption context; archive thread instead', OLD.id
      USING ERRCODE = '23503';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_threads_prevent_aad_orphan_delete ON public.chat_threads;
CREATE TRIGGER trg_chat_threads_prevent_aad_orphan_delete
  BEFORE DELETE
  ON public.chat_threads
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_chat_threads_prevent_aad_orphan_delete();

-- ----------------------------------------------------------------------------
-- 3. IDENTITY GRAPH: customers_crm, contact_channel_aliases, chat_thread_identities
-- ----------------------------------------------------------------------------
ALTER TABLE public.customers_crm
  ADD COLUMN IF NOT EXISTS canonical_phone_e164 TEXT,
  ADD COLUMN IF NOT EXISTS name_locked_by_staff BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS opt_out BOOLEAN NOT NULL DEFAULT false;

UPDATE public.customers_crm
SET
  canonical_phone_e164 = COALESCE(canonical_phone_e164, public.canonicalize_phone_e164(phone)),
  opt_out = opt_out OR COALESCE(whatsapp_opt_out, false)
WHERE (phone IS NOT NULL AND canonical_phone_e164 IS NULL AND public.canonicalize_phone_e164(phone) IS NOT NULL)
   OR (COALESCE(whatsapp_opt_out, false) = true AND opt_out = false);

CREATE OR REPLACE FUNCTION public.trg_customers_crm_sync_canonical_phone()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NULLIF(btrim(NEW.canonical_phone_e164), '') IS NOT NULL THEN
      NEW.canonical_phone_e164 := COALESCE(
        public.canonicalize_phone_e164(NEW.canonical_phone_e164),
        public.canonicalize_phone_e164(NEW.phone)
      );
    ELSE
      NEW.canonical_phone_e164 := public.canonicalize_phone_e164(NEW.phone);
    END IF;
  ELSE
    IF NEW.canonical_phone_e164 IS DISTINCT FROM OLD.canonical_phone_e164
       AND NULLIF(btrim(NEW.canonical_phone_e164), '') IS NOT NULL THEN
      NEW.canonical_phone_e164 := public.canonicalize_phone_e164(NEW.canonical_phone_e164);
    ELSIF NEW.phone IS DISTINCT FROM OLD.phone
       AND NEW.canonical_phone_e164 IS NOT DISTINCT FROM OLD.canonical_phone_e164 THEN
      NEW.canonical_phone_e164 := public.canonicalize_phone_e164(NEW.phone);
    ELSE
      NEW.canonical_phone_e164 := public.canonicalize_phone_e164(
        COALESCE(NULLIF(btrim(NEW.canonical_phone_e164), ''), NEW.phone)
      );
    END IF;
  END IF;

  IF NEW.whatsapp_opt_out = true THEN
    NEW.opt_out := true;
  ELSIF NEW.opt_out = true THEN
    NEW.whatsapp_opt_out := true;
    NEW.whatsapp_opt_out_at := COALESCE(NEW.whatsapp_opt_out_at, now());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customers_crm_sync_canonical_phone ON public.customers_crm;
CREATE TRIGGER trg_customers_crm_sync_canonical_phone
  BEFORE INSERT OR UPDATE OF phone, canonical_phone_e164, opt_out, whatsapp_opt_out
  ON public.customers_crm
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_customers_crm_sync_canonical_phone();

-- Safe pre-deduplication & FK rebinding BEFORE creating uq_customers_crm_store_canonical_phone
DO $$
DECLARE
  v_grp RECORD;
  v_orphan RECORD;
  v_fk_tables TEXT[] := ARRAY[
    'leads_crm:customer_id',
    'travel_contracts:customer_id',
    'contracts:customer_id',
    'travel_quotes:customer_id',
    'travel_proposals:customer_id',
    'customer_documents:customer_id',
    'travel_commercial_contacts:linked_customer_id',
    'commercial_invoices:customer_id',
    'store_app_client_tokens:crm_customer_id',
    'customer_referral_credits:advocate_customer_id',
    'customer_referral_credits:referred_customer_id',
    'referral_credit_ledger:customer_id',
    'review_booster_submissions:customer_id',
    'workspace_tasks:customer_id',
    'crm_cadence_enrollments:customer_id',
    'chat_contact_deletion_requests:customer_id',
    'chat_threads:crm_customer_id',
    'whatsapp_contact_identities:crm_customer_id'
  ];
  v_pair TEXT;
  v_tbl TEXT;
  v_col TEXT;
BEGIN
  FOR v_grp IN
    WITH ranked AS (
      SELECT
        id,
        store_id,
        canonical_phone_e164,
        first_value(id) OVER (
          PARTITION BY store_id, canonical_phone_e164
          ORDER BY (profile_id IS NOT NULL) DESC, name_locked_by_staff DESC, (document IS NOT NULL) DESC, created_at ASC, id ASC
        ) AS keeper_id,
        row_number() OVER (
          PARTITION BY store_id, canonical_phone_e164
          ORDER BY (profile_id IS NOT NULL) DESC, name_locked_by_staff DESC, (document IS NOT NULL) DESC, created_at ASC, id ASC
        ) AS rn
      FROM public.customers_crm
      WHERE canonical_phone_e164 IS NOT NULL
        AND deleted_at IS NULL
    )
    SELECT id AS orphan_id, keeper_id, store_id
    FROM ranked
    WHERE rn > 1
  LOOP
    FOREACH v_pair IN ARRAY v_fk_tables LOOP
      v_tbl := split_part(v_pair, ':', 1);
      v_col := split_part(v_pair, ':', 2);
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = v_col
      ) THEN
        EXECUTE format(
          'UPDATE public.%I SET %I = $1 WHERE %I = $2 AND store_id = $3',
          v_tbl, v_col, v_col
        ) USING v_grp.keeper_id, v_grp.orphan_id, v_grp.store_id;
      END IF;
    END LOOP;

    SELECT * INTO v_orphan FROM public.customers_crm WHERE id = v_grp.orphan_id;

    UPDATE public.customers_crm k
    SET
      full_name = COALESCE(NULLIF(btrim(k.full_name), ''), v_orphan.full_name),
      name = COALESCE(NULLIF(btrim(k.name), ''), v_orphan.name),
      email = COALESCE(NULLIF(btrim(k.email), ''), v_orphan.email),
      document = COALESCE(NULLIF(btrim(k.document), ''), v_orphan.document),
      avatar_url = COALESCE(NULLIF(btrim(k.avatar_url), ''), v_orphan.avatar_url),
      profile_id = COALESCE(k.profile_id, v_orphan.profile_id),
      lifetime_lead_count = COALESCE(k.lifetime_lead_count, 0) + COALESCE(v_orphan.lifetime_lead_count, 0),
      total_spent_cents = COALESCE(k.total_spent_cents, 0) + COALESCE(v_orphan.total_spent_cents, 0),
      whatsapp_opt_out = COALESCE(k.whatsapp_opt_out, false) OR COALESCE(v_orphan.whatsapp_opt_out, false),
      opt_out = COALESCE(k.opt_out, false) OR COALESCE(v_orphan.opt_out, false),
      updated_at = now()
    WHERE k.id = v_grp.keeper_id;

    UPDATE public.customers_crm
    SET
      deleted_at = now(),
      status = 'merged',
      custom_fields = COALESCE(custom_fields, '{}'::jsonb) || jsonb_build_object('merged_into_customer_id', v_grp.keeper_id),
      updated_at = now()
    WHERE id = v_grp.orphan_id;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_crm_store_canonical_phone
  ON public.customers_crm (store_id, canonical_phone_e164)
  WHERE canonical_phone_e164 IS NOT NULL AND deleted_at IS NULL;

-- Aliases table (SSOT channel aliases mapped to customers_crm)
CREATE TABLE IF NOT EXISTS public.contact_channel_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  crm_customer_id UUID NOT NULL REFERENCES public.customers_crm(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  alias_type TEXT NOT NULL CHECK (alias_type IN ('phone_e164', 'whatsapp_lid', 'whatsapp_jid', 'instagram_scoped_id')),
  alias_value TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, channel, alias_type, alias_value)
);

CREATE INDEX IF NOT EXISTS idx_contact_channel_aliases_customer
  ON public.contact_channel_aliases (store_id, crm_customer_id);
CREATE INDEX IF NOT EXISTS idx_contact_channel_aliases_lookup
  ON public.contact_channel_aliases (store_id, alias_type, alias_value);

ALTER TABLE public.contact_channel_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_channel_aliases FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contact_channel_aliases_deny_client_write ON public.contact_channel_aliases;
DROP POLICY IF EXISTS contact_channel_aliases_staff_select ON public.contact_channel_aliases;
CREATE POLICY contact_channel_aliases_staff_select ON public.contact_channel_aliases
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS contact_channel_aliases_deny_insert ON public.contact_channel_aliases;
CREATE POLICY contact_channel_aliases_deny_insert ON public.contact_channel_aliases
  FOR INSERT TO anon, authenticated WITH CHECK (false);

DROP POLICY IF EXISTS contact_channel_aliases_deny_update ON public.contact_channel_aliases;
CREATE POLICY contact_channel_aliases_deny_update ON public.contact_channel_aliases
  FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS contact_channel_aliases_deny_delete ON public.contact_channel_aliases;
CREATE POLICY contact_channel_aliases_deny_delete ON public.contact_channel_aliases
  FOR DELETE TO anon, authenticated USING (false);

-- Thread identities table
CREATE TABLE IF NOT EXISTS public.chat_thread_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  thread_id UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  identity_key TEXT NOT NULL,
  alias_type TEXT NOT NULL CHECK (alias_type IN ('phone_e164', 'whatsapp_lid', 'whatsapp_jid', 'whatsapp_group', 'instagram_scoped_id', 'external_chat_id')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, channel, identity_key)
);

CREATE INDEX IF NOT EXISTS idx_chat_thread_identities_thread
  ON public.chat_thread_identities (thread_id);
CREATE INDEX IF NOT EXISTS idx_chat_thread_identities_lookup
  ON public.chat_thread_identities (store_id, identity_key);

ALTER TABLE public.chat_thread_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_thread_identities FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_thread_identities_staff_select ON public.chat_thread_identities;
CREATE POLICY chat_thread_identities_staff_select ON public.chat_thread_identities
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS chat_thread_identities_deny_insert ON public.chat_thread_identities;
CREATE POLICY chat_thread_identities_deny_insert ON public.chat_thread_identities
  FOR INSERT TO anon, authenticated WITH CHECK (false);

DROP POLICY IF EXISTS chat_thread_identities_deny_update ON public.chat_thread_identities;
CREATE POLICY chat_thread_identities_deny_update ON public.chat_thread_identities
  FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS chat_thread_identities_deny_delete ON public.chat_thread_identities;
CREATE POLICY chat_thread_identities_deny_delete ON public.chat_thread_identities
  FOR DELETE TO anon, authenticated USING (false);

-- whatsapp_contact_identities link to customers_crm
ALTER TABLE public.whatsapp_contact_identities
  ADD COLUMN IF NOT EXISTS crm_customer_id UUID REFERENCES public.customers_crm(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_whatsapp_contact_identities_crm_customer
  ON public.whatsapp_contact_identities (store_id, crm_customer_id)
  WHERE crm_customer_id IS NOT NULL;

-- chat_threads AI / Meta 24h / opt-out columns
ALTER TABLE public.chat_threads
  ADD COLUMN IF NOT EXISTS meta_window_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS handoff_mode TEXT NOT NULL DEFAULT 'ai_auto',
  ADD COLUMN IF NOT EXISTS ai_paused_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS opt_out BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS opt_out_at TIMESTAMPTZ;

UPDATE public.chat_threads
SET handoff_mode = 'ai_auto'
WHERE handoff_mode IS NULL
   OR handoff_mode NOT IN ('ai_auto', 'ai_triage', 'human_queue', 'human_active', 'paused', 'opt_out');

ALTER TABLE public.chat_threads
  DROP CONSTRAINT IF EXISTS chk_chat_threads_handoff_mode;
ALTER TABLE public.chat_threads
  ADD CONSTRAINT chk_chat_threads_handoff_mode
  CHECK (handoff_mode IN ('ai_auto', 'ai_triage', 'human_queue', 'human_active', 'paused', 'opt_out'));

-- Upgrade compute_chat_thread_canonical_key (supports WhatsApp DM/Group/@lid + Instagram DM)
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
  v_ig text;
  v_digits text;
  v_group text;
  v_group_digits text;
BEGIN
  IF p_store IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_type IN ('channel', 'ai_assistant', 'copilot', 'project', 'direct_p2p') THEN
    RETURN NULL;
  END IF;

  IF lower(coalesce(p_context, '')) = 'instagram' THEN
    v_ig := lower(coalesce(
      nullif(btrim(p_meta->>'instagram_scoped_id'), ''),
      nullif(btrim(p_entity), ''),
      ''
    ));
    IF v_ig <> '' THEN
      RETURN p_store::text || '|ig|' || v_ig;
    END IF;
    RETURN NULL;
  END IF;

  IF lower(coalesce(p_context, '')) <> 'whatsapp' THEN
    IF NULLIF(btrim(p_context), '') IS NOT NULL AND NULLIF(btrim(p_entity), '') IS NOT NULL THEN
      RETURN p_store::text || '|' || lower(btrim(p_context)) || '|' || lower(btrim(p_entity));
    END IF;
    RETURN NULL;
  END IF;

  v_jid := lower(coalesce(
    nullif(btrim(p_meta->>'group_jid'), ''),
    nullif(btrim(p_meta->>'whatsapp_jid'), ''),
    nullif(btrim(p_meta->>'remote_jid'), ''),
    nullif(btrim(p_entity), ''),
    ''
  ));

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

-- Ensure archived / merged threads always preserve canonical_key = NULL
CREATE OR REPLACE FUNCTION public.trg_chat_threads_canonical_key()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_key TEXT;
BEGIN
  IF NEW.status = 'archived' OR COALESCE(NEW.metadata, '{}'::jsonb) ? 'merged_into' THEN
    NEW.canonical_key := NULL;
    RETURN NEW;
  END IF;

  v_key := public.compute_chat_thread_canonical_key(
    NEW.store_id, NEW.context_type, NEW.thread_type, NEW.entity_id, NEW.primary_phone_e164,
    COALESCE(NEW.metadata, '{}'::jsonb)
  );

  IF v_key IS NULL AND NEW.context_type NOT IN ('whatsapp', 'instagram') THEN
    v_key := NULLIF(btrim(NEW.canonical_key), '');
  END IF;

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
  BEFORE INSERT OR UPDATE OF entity_id, primary_phone_e164, metadata, thread_type, context_type, status
  ON public.chat_threads
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_chat_threads_canonical_key();

CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_threads_canonical_key
  ON public.chat_threads (canonical_key)
  WHERE canonical_key IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. ENTERPRISE AI / RAG SCHEMA & RLS (Created before merge RPC re-linking)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_conversation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  thread_id UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  crm_customer_id UUID REFERENCES public.customers_crm(id) ON DELETE SET NULL,
  fsm_state TEXT NOT NULL DEFAULT 'triage'
    CHECK (fsm_state IN (
      'triage', 'discovery', 'rag_answering', 'proposal_or_cart',
      'objection_handling', 'closing_or_booking', 'human_handoff',
      'followup_cadence', 'opt_out_closed'
    )),
  handoff_mode TEXT NOT NULL DEFAULT 'ai_auto'
    CHECK (handoff_mode IN ('ai_auto', 'ai_triage', 'human_queue', 'human_active', 'paused', 'opt_out')),
  slots_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  rolling_summary TEXT,
  confidence_score NUMERIC(4,3),
  human_paused_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  human_paused_at TIMESTAMPTZ,
  ai_resume_after TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, thread_id)
);

CREATE INDEX IF NOT EXISTS idx_ai_conv_sessions_store_fsm
  ON public.ai_conversation_sessions (store_id, fsm_state, updated_at DESC);

ALTER TABLE public.ai_conversation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversation_sessions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_conversation_sessions_staff_all ON public.ai_conversation_sessions;
CREATE POLICY ai_conversation_sessions_staff_all ON public.ai_conversation_sessions
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

CREATE TABLE IF NOT EXISTS public.ai_message_debounce_buffers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  thread_id UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  events_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  consolidated_text TEXT,
  multimodal_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  flush_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'buffering'
    CHECK (status IN ('buffering', 'processing', 'flushed', 'cancelled')),
  lock_token TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_debounce_active_thread
  ON public.ai_message_debounce_buffers (store_id, thread_id)
  WHERE status IN ('buffering', 'processing');

CREATE INDEX IF NOT EXISTS idx_ai_debounce_flush_due
  ON public.ai_message_debounce_buffers (status, flush_at ASC)
  WHERE status = 'buffering';

ALTER TABLE public.ai_message_debounce_buffers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_message_debounce_buffers FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_message_debounce_buffers_staff_select ON public.ai_message_debounce_buffers;
CREATE POLICY ai_message_debounce_buffers_staff_select ON public.ai_message_debounce_buffers
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS ai_message_debounce_buffers_deny_insert ON public.ai_message_debounce_buffers;
CREATE POLICY ai_message_debounce_buffers_deny_insert ON public.ai_message_debounce_buffers
  FOR INSERT TO anon, authenticated WITH CHECK (false);

DROP POLICY IF EXISTS ai_message_debounce_buffers_deny_update ON public.ai_message_debounce_buffers;
CREATE POLICY ai_message_debounce_buffers_deny_update ON public.ai_message_debounce_buffers
  FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS ai_message_debounce_buffers_deny_delete ON public.ai_message_debounce_buffers;
CREATE POLICY ai_message_debounce_buffers_deny_delete ON public.ai_message_debounce_buffers
  FOR DELETE TO anon, authenticated USING (false);

CREATE TABLE IF NOT EXISTS public.whatsapp_smart_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  fsm_stage TEXT,
  body_template TEXT NOT NULL,
  variables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  fallback_values_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  meta_template_name TEXT,
  meta_language TEXT DEFAULT 'pt_BR',
  meta_status TEXT NOT NULL DEFAULT 'local'
    CHECK (meta_status IN ('local', 'draft', 'pending', 'approved', 'rejected')),
  meta_components_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_adaptable BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_smart_templates_store_active
  ON public.whatsapp_smart_templates (store_id, is_active, meta_status);

ALTER TABLE public.whatsapp_smart_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_smart_templates FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_smart_templates_staff_all ON public.whatsapp_smart_templates;
CREATE POLICY whatsapp_smart_templates_staff_all ON public.whatsapp_smart_templates
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

CREATE TABLE IF NOT EXISTS public.ai_decision_traces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  thread_id UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.ai_conversation_sessions(id) ON DELETE SET NULL,
  turn_id TEXT NOT NULL,
  fsm_state_before TEXT NOT NULL,
  fsm_state_after TEXT NOT NULL,
  intent TEXT,
  slots_json JSONB,
  confidence NUMERIC(4,3),
  rag_doc_ids UUID[],
  tools_called_json JSONB,
  template_slug TEXT,
  handoff_triggered BOOLEAN NOT NULL DEFAULT false,
  handoff_reason TEXT,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  latency_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_decision_traces_store_thread
  ON public.ai_decision_traces (store_id, thread_id, created_at DESC);

ALTER TABLE public.ai_decision_traces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_decision_traces FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_decision_traces_staff_select ON public.ai_decision_traces;
CREATE POLICY ai_decision_traces_staff_select ON public.ai_decision_traces
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id));

DROP POLICY IF EXISTS ai_decision_traces_deny_insert ON public.ai_decision_traces;
CREATE POLICY ai_decision_traces_deny_insert ON public.ai_decision_traces
  FOR INSERT TO anon, authenticated WITH CHECK (false);

DROP POLICY IF EXISTS ai_decision_traces_deny_update ON public.ai_decision_traces;
CREATE POLICY ai_decision_traces_deny_update ON public.ai_decision_traces
  FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS ai_decision_traces_deny_delete ON public.ai_decision_traces;
CREATE POLICY ai_decision_traces_deny_delete ON public.ai_decision_traces
  FOR DELETE TO anon, authenticated USING (false);

CREATE TABLE IF NOT EXISTS public.store_knowledge_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'manual'
    CHECK (source_type IN ('manual', 'faq', 'policy', 'catalog', 'tourism', 'pdf', 'url')),
  source_ref TEXT,
  status TEXT NOT NULL DEFAULT 'ready'
    CHECK (status IN ('pending', 'indexing', 'ready', 'failed', 'archived')),
  version INTEGER NOT NULL DEFAULT 1,
  content_hash TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_knowledge_docs_store_status
  ON public.store_knowledge_documents (store_id, status, updated_at DESC);

ALTER TABLE public.store_knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_knowledge_documents FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS store_knowledge_documents_staff_all ON public.store_knowledge_documents;
CREATE POLICY store_knowledge_documents_staff_all ON public.store_knowledge_documents
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (public.is_platform_admin() OR public.is_store_staff(store_id));

CREATE TABLE IF NOT EXISTS public.store_knowledge_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES public.store_knowledge_documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  fts TSVECTOR GENERATED ALWAYS AS (to_tsvector('portuguese', content)) STORED,
  embedding vector(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_knowledge_chunks_store_doc
  ON public.store_knowledge_chunks (store_id, document_id, chunk_index);
CREATE INDEX IF NOT EXISTS idx_store_knowledge_chunks_fts
  ON public.store_knowledge_chunks USING gin (fts);
CREATE INDEX IF NOT EXISTS idx_store_knowledge_chunks_embedding_hnsw
  ON public.store_knowledge_chunks USING hnsw (embedding vector_cosine_ops)
  WHERE embedding IS NOT NULL;

ALTER TABLE public.store_knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_knowledge_chunks FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS store_knowledge_chunks_staff_all ON public.store_knowledge_chunks;
CREATE POLICY store_knowledge_chunks_staff_all ON public.store_knowledge_chunks
  FOR ALL TO authenticated
  USING (public.is_platform_admin() OR public.is_store_staff(store_id))
  WITH CHECK (
    (public.is_platform_admin() OR public.is_store_staff(store_id))
    AND EXISTS (
      SELECT 1
      FROM public.store_knowledge_documents d
      WHERE d.id = document_id
        AND d.store_id = store_knowledge_chunks.store_id
    )
  );

CREATE OR REPLACE FUNCTION public.search_store_knowledge_hybrid(
  p_store_id UUID,
  p_query TEXT,
  p_query_embedding vector(1536) DEFAULT NULL,
  p_match_count INTEGER DEFAULT 6,
  p_rrf_k INTEGER DEFAULT 60
)
RETURNS TABLE (
  chunk_id UUID,
  document_id UUID,
  document_title TEXT,
  source_type TEXT,
  chunk_index INTEGER,
  content TEXT,
  metadata_json JSONB,
  vector_similarity FLOAT,
  lexical_rank FLOAT,
  rrf_score FLOAT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  WITH lexical AS (
    SELECT
      c.id,
      ts_rank_cd(c.fts, websearch_to_tsquery('portuguese', COALESCE(p_query, '')))::float AS lex_score,
      row_number() OVER (ORDER BY ts_rank_cd(c.fts, websearch_to_tsquery('portuguese', COALESCE(p_query, ''))) DESC) AS lex_rn
    FROM public.store_knowledge_chunks c
    JOIN public.store_knowledge_documents d ON d.id = c.document_id
    WHERE c.store_id = p_store_id
      AND d.store_id = p_store_id
      AND d.status = 'ready'
      AND NULLIF(btrim(COALESCE(p_query, '')), '') IS NOT NULL
      AND c.fts @@ websearch_to_tsquery('portuguese', COALESCE(p_query, ''))
    LIMIT 30
  ),
  semantic AS (
    SELECT
      c.id,
      (1 - (c.embedding <=> p_query_embedding))::float AS vec_sim,
      row_number() OVER (ORDER BY c.embedding <=> p_query_embedding ASC) AS vec_rn
    FROM public.store_knowledge_chunks c
    JOIN public.store_knowledge_documents d ON d.id = c.document_id
    WHERE c.store_id = p_store_id
      AND d.store_id = p_store_id
      AND d.status = 'ready'
      AND p_query_embedding IS NOT NULL
      AND c.embedding IS NOT NULL
    LIMIT 30
  ),
  combined AS (
    SELECT
      COALESCE(l.id, s.id) AS id,
      COALESCE(s.vec_sim, 0)::float AS vector_similarity,
      COALESCE(l.lex_score, 0)::float AS lexical_rank,
      (
        COALESCE(1.0 / (GREATEST(COALESCE(p_rrf_k, 60), 1) + l.lex_rn), 0.0)
        + COALESCE(1.0 / (GREATEST(COALESCE(p_rrf_k, 60), 1) + s.vec_rn), 0.0)
      )::float AS rrf_score
    FROM lexical l
    FULL OUTER JOIN semantic s ON s.id = l.id
  )
  SELECT
    c.id AS chunk_id,
    c.document_id,
    d.title AS document_title,
    d.source_type,
    c.chunk_index,
    c.content,
    c.metadata_json,
    cb.vector_similarity,
    cb.lexical_rank,
    cb.rrf_score
  FROM combined cb
  JOIN public.store_knowledge_chunks c ON c.id = cb.id
  JOIN public.store_knowledge_documents d ON d.id = c.document_id
  WHERE c.store_id = p_store_id
  ORDER BY cb.rrf_score DESC, cb.vector_similarity DESC
  LIMIT LEAST(GREATEST(COALESCE(p_match_count, 6), 1), 25);
$$;

REVOKE ALL ON FUNCTION public.search_store_knowledge_hybrid(UUID, TEXT, vector, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_store_knowledge_hybrid(UUID, TEXT, vector, INTEGER, INTEGER) TO service_role;

-- Allow 'cancelled' in crm_cadence_enrollments alongside 'stopped_by_opt_out' for Onda 4 opt-out cascade
DO $$
DECLARE
  v_con RECORD;
BEGIN
  IF to_regclass('public.crm_cadence_enrollments') IS NOT NULL THEN
    FOR v_con IN
      SELECT c.conname
      FROM pg_constraint c
      WHERE c.conrelid = 'public.crm_cadence_enrollments'::regclass
        AND c.contype = 'c'
        AND pg_get_constraintdef(c.oid) ILIKE '%stopped_by_opt_out%'
    LOOP
      EXECUTE format('ALTER TABLE public.crm_cadence_enrollments DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END LOOP;

    ALTER TABLE public.crm_cadence_enrollments
      ADD CONSTRAINT chk_crm_cadence_enrollments_status_v2
      CHECK (status IN ('active', 'paused', 'completed', 'stopped_by_reply', 'stopped_by_conversion', 'stopped_by_opt_out', 'cancelled', 'failed'));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. UPGRADE merge_duplicate_chat_threads (Crypto AAD + Re-link + Name Lock)
-- ----------------------------------------------------------------------------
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
BEGIN
  IF p_keeper_id IS NULL OR p_orphan_id IS NULL OR p_keeper_id = p_orphan_id THEN
    RETURN p_keeper_id;
  END IF;

  -- Deterministic lock ordering prevents deadlocks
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

  -- 1. Preserve AAD of waesy-msg:v2: messages on orphan BEFORE updating thread_id
  UPDATE public.chat_messages
  SET crypto_aad_thread_id = COALESCE(crypto_aad_thread_id, thread_id)
  WHERE thread_id = p_orphan_id
    AND message LIKE 'waesy-msg:v2:%';

  -- 2. Remove duplicate orphan messages across all 4 unique constraints (avoid 23505)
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
        o.store_id IS NOT NULL AND o.idempotency_key IS NOT NULL
        AND o.store_id = k.store_id AND o.idempotency_key = k.idempotency_key
      )
    );

  -- 3. Move remaining messages to keeper (crypto_aad_thread_id & orphan chat_conversation_keys preserved)
  UPDATE public.chat_messages
  SET thread_id = p_keeper_id,
      store_id = COALESCE(store_id, v_keeper.store_id)
  WHERE thread_id = p_orphan_id;

  -- 4. Re-link operational & AI/Identity tables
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

  -- 5. Preserve staff-locked / non-numeric contact names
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

  -- 6. Archive orphan first releasing canonical_key
  UPDATE public.chat_threads
  SET status = 'archived',
      canonical_key = NULL,
      metadata = COALESCE(v_orphan.metadata, '{}'::jsonb)
        || jsonb_build_object('merged_into', p_keeper_id, 'merged_at', now()),
      updated_at = now()
  WHERE id = p_orphan_id;

  -- 7. Recalculate latest public preview (never write ciphertext to last_message_text; never mutate chat_messages)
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
             WHEN lower(COALESCE(v_orphan.metadata->>'whatsapp_jid', '')) LIKE '%@lid'
               THEN jsonb_build_object('whatsapp_lid', lower(v_orphan.metadata->>'whatsapp_jid'))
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

-- ----------------------------------------------------------------------------
-- 6. CANONICAL THREAD & IDENTITY RPC: upsert_canonical_chat_thread
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_canonical_chat_thread(
  p_store_id UUID,
  p_channel TEXT DEFAULT 'whatsapp',
  p_external_chat_id TEXT DEFAULT NULL,
  p_phone_raw TEXT DEFAULT NULL,
  p_lid TEXT DEFAULT NULL,
  p_contact_name TEXT DEFAULT NULL,
  p_avatar_url TEXT DEFAULT NULL,
  p_is_group BOOLEAN DEFAULT false,
  p_group_subject TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_channel TEXT := lower(COALESCE(NULLIF(btrim(p_channel), ''), 'whatsapp'));
  v_meta JSONB := COALESCE(p_metadata, '{}'::jsonb);
  v_ext TEXT := NULLIF(btrim(COALESCE(p_external_chat_id, '')), '');
  v_lid TEXT;
  v_group_jid TEXT;
  v_e164 TEXT;
  v_digits TEXT := '';
  v_canonical_key TEXT;
  v_lock_a BIGINT;
  v_lock_b BIGINT;
  v_customer_id UUID;
  v_lid_customer_id UUID;
  v_lid_cust public.customers_crm%ROWTYPE;
  v_thread_id UUID;
  v_lid_thread_id UUID;
  v_created BOOLEAN := false;
  v_safe_name TEXT;
  v_is_real_name BOOLEAN := false;
  v_inst_id UUID;
  v_fk_tables TEXT[] := ARRAY[
    'leads_crm:customer_id',
    'travel_contracts:customer_id',
    'contracts:customer_id',
    'travel_quotes:customer_id',
    'travel_proposals:customer_id',
    'customer_documents:customer_id',
    'travel_commercial_contacts:linked_customer_id',
    'commercial_invoices:customer_id',
    'store_app_client_tokens:crm_customer_id',
    'customer_referral_credits:advocate_customer_id',
    'customer_referral_credits:referred_customer_id',
    'referral_credit_ledger:customer_id',
    'review_booster_submissions:customer_id',
    'workspace_tasks:customer_id',
    'crm_cadence_enrollments:customer_id',
    'chat_contact_deletion_requests:customer_id',
    'chat_threads:crm_customer_id',
    'whatsapp_contact_identities:crm_customer_id'
  ];
  v_pair TEXT;
  v_tbl TEXT;
  v_col TEXT;
BEGIN
  IF p_store_id IS NULL THEN
    RAISE EXCEPTION 'p_store_id is required for upsert_canonical_chat_thread' USING ERRCODE = '23502';
  END IF;

  -- Extract @lid only for WhatsApp channel
  IF v_channel = 'whatsapp' THEN
    v_lid := lower(COALESCE(
      CASE WHEN lower(COALESCE(p_lid, '')) LIKE '%@lid' THEN btrim(p_lid) END,
      CASE WHEN lower(COALESCE(v_ext, '')) LIKE '%@lid' THEN v_ext END,
      CASE WHEN lower(COALESCE(v_meta->>'whatsapp_lid', '')) LIKE '%@lid' THEN btrim(v_meta->>'whatsapp_lid') END,
      CASE WHEN lower(COALESCE(v_meta->>'whatsapp_jid', '')) LIKE '%@lid' THEN btrim(v_meta->>'whatsapp_jid') END
    ));

    -- Group detection (WhatsApp only)
    IF p_is_group = true
       OR lower(COALESCE(v_ext, '')) LIKE '%@g.us'
       OR lower(COALESCE(v_meta->>'group_jid', '')) LIKE '%@g.us'
       OR lower(COALESCE(v_meta->>'whatsapp_jid', '')) LIKE '%@g.us'
       OR regexp_replace(COALESCE(v_ext, ''), '\D', '', 'g') ~ '^120363[0-9]{10,}$'
    THEN
      v_group_jid := lower(COALESCE(
        CASE WHEN lower(COALESCE(v_meta->>'group_jid', '')) LIKE '%@g.us' THEN btrim(v_meta->>'group_jid') END,
        CASE WHEN lower(COALESCE(v_meta->>'whatsapp_jid', '')) LIKE '%@g.us' THEN btrim(v_meta->>'whatsapp_jid') END,
        CASE WHEN lower(COALESCE(v_ext, '')) LIKE '%@g.us' THEN v_ext END,
        CASE WHEN regexp_replace(COALESCE(v_ext, ''), '\D', '', 'g') ~ '^120363[0-9]{10,}$'
          THEN regexp_replace(v_ext, '\D', '', 'g') || '@g.us' END
      ));
    END IF;
  END IF;

  IF v_group_jid IS NOT NULL THEN
    v_canonical_key := p_store_id::text || '|group|' || v_group_jid;
  ELSIF v_channel = 'instagram' THEN
    v_canonical_key := p_store_id::text || '|ig|' || lower(COALESCE(NULLIF(btrim(v_meta->>'instagram_scoped_id'), ''), v_ext, 'unknown'));
    IF NULLIF(btrim(p_phone_raw), '') IS NOT NULL THEN
      v_e164 := public.canonicalize_phone_e164(p_phone_raw);
      v_digits := regexp_replace(COALESCE(v_e164, ''), '\D', '', 'g');
    END IF;
  ELSIF v_channel = 'whatsapp' THEN
    v_e164 := public.canonicalize_phone_e164(
      COALESCE(NULLIF(btrim(p_phone_raw), ''), CASE WHEN v_lid IS NULL THEN v_ext ELSE NULL END)
    );
    v_digits := regexp_replace(COALESCE(v_e164, ''), '\D', '', 'g');
    IF v_digits <> '' THEN
      v_canonical_key := p_store_id::text || '|dm|' || v_digits;
    ELSIF v_lid IS NOT NULL THEN
      v_canonical_key := p_store_id::text || '|lid|' || v_lid;
    ELSIF v_ext IS NOT NULL THEN
      v_canonical_key := p_store_id::text || '|' || v_channel || '|' || lower(v_ext);
    ELSE
      RAISE EXCEPTION 'At least one channel identifier (phone, lid, or external_chat_id) is required' USING ERRCODE = '22023';
    END IF;
  ELSE
    -- Non-WhatsApp / non-Instagram channels: never coerce p_external_chat_id into E.164 or |dm|
    IF NULLIF(btrim(p_phone_raw), '') IS NOT NULL THEN
      v_e164 := public.canonicalize_phone_e164(p_phone_raw);
      v_digits := regexp_replace(COALESCE(v_e164, ''), '\D', '', 'g');
    END IF;
    IF v_ext IS NOT NULL THEN
      v_canonical_key := p_store_id::text || '|' || v_channel || '|' || lower(btrim(v_ext));
    ELSIF v_digits <> '' THEN
      v_canonical_key := p_store_id::text || '|' || v_channel || '|' || v_digits;
    ELSE
      RAISE EXCEPTION 'At least one channel identifier (phone or external_chat_id) is required' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Sorted advisory locks prevent concurrent @lid vs E.164 races & deadlocks
  v_lock_a := hashtextextended(p_store_id::text || ':' || v_canonical_key, 0);
  IF v_lid IS NOT NULL AND v_digits <> '' THEN
    v_lock_b := hashtextextended(p_store_id::text || ':' || p_store_id::text || '|lid|' || v_lid, 0);
    PERFORM pg_advisory_xact_lock(LEAST(v_lock_a, v_lock_b));
    IF v_lock_a <> v_lock_b THEN
      PERFORM pg_advisory_xact_lock(GREATEST(v_lock_a, v_lock_b));
    END IF;
  ELSE
    PERFORM pg_advisory_xact_lock(v_lock_a);
  END IF;

  v_safe_name := NULLIF(btrim(COALESCE(p_group_subject, p_contact_name, '')), '');
  v_is_real_name := NOT public.is_synthetic_contact_label(v_safe_name);

  IF (v_meta->>'channel_instance_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_inst_id := (v_meta->>'channel_instance_id')::uuid;
  END IF;

  -- 1. Resolve or upsert customers_crm SSOT for non-group contacts
  IF v_group_jid IS NULL THEN
    IF v_e164 IS NOT NULL THEN
      SELECT id INTO v_customer_id
      FROM public.customers_crm
      WHERE store_id = p_store_id AND canonical_phone_e164 = v_e164 AND deleted_at IS NULL
      LIMIT 1;
    END IF;

    IF v_lid IS NOT NULL THEN
      SELECT a.crm_customer_id INTO v_lid_customer_id
      FROM public.contact_channel_aliases a
      JOIN public.customers_crm c ON c.id = a.crm_customer_id
      WHERE a.store_id = p_store_id
        AND a.channel = v_channel
        AND a.alias_type = 'whatsapp_lid'
        AND a.alias_value = v_lid
        AND c.deleted_at IS NULL
      LIMIT 1;
    END IF;

    IF v_customer_id IS NOT NULL AND v_lid_customer_id IS NOT NULL AND v_customer_id <> v_lid_customer_id THEN
      -- Consolidate @lid-only customer into canonical E.164 customer
      SELECT * INTO v_lid_cust
      FROM public.customers_crm
      WHERE id = v_lid_customer_id;

      UPDATE public.customers_crm k
      SET
        opt_out = COALESCE(k.opt_out, false) OR COALESCE(v_lid_cust.opt_out, false) OR COALESCE(k.whatsapp_opt_out, false) OR COALESCE(v_lid_cust.whatsapp_opt_out, false),
        whatsapp_opt_out = COALESCE(k.whatsapp_opt_out, false) OR COALESCE(v_lid_cust.whatsapp_opt_out, false) OR COALESCE(k.opt_out, false) OR COALESCE(v_lid_cust.opt_out, false),
        whatsapp_opt_out_at = COALESCE(k.whatsapp_opt_out_at, v_lid_cust.whatsapp_opt_out_at),
        name_locked_by_staff = COALESCE(k.name_locked_by_staff, false) OR COALESCE(v_lid_cust.name_locked_by_staff, false),
        full_name = CASE
          WHEN COALESCE(k.name_locked_by_staff, false) AND NULLIF(btrim(k.full_name), '') IS NOT NULL THEN k.full_name
          WHEN COALESCE(v_lid_cust.name_locked_by_staff, false) AND NULLIF(btrim(v_lid_cust.full_name), '') IS NOT NULL THEN v_lid_cust.full_name
          WHEN NOT public.is_synthetic_contact_label(k.full_name) THEN k.full_name
          WHEN NOT public.is_synthetic_contact_label(v_lid_cust.full_name) THEN v_lid_cust.full_name
          ELSE COALESCE(NULLIF(btrim(k.full_name), ''), v_lid_cust.full_name)
        END,
        name = CASE
          WHEN COALESCE(k.name_locked_by_staff, false) AND NULLIF(btrim(k.name), '') IS NOT NULL THEN k.name
          WHEN COALESCE(v_lid_cust.name_locked_by_staff, false) AND NULLIF(btrim(v_lid_cust.name), '') IS NOT NULL THEN v_lid_cust.name
          WHEN NOT public.is_synthetic_contact_label(k.name) THEN k.name
          WHEN NOT public.is_synthetic_contact_label(v_lid_cust.name) THEN v_lid_cust.name
          ELSE COALESCE(NULLIF(btrim(k.name), ''), v_lid_cust.name)
        END,
        email = COALESCE(NULLIF(btrim(k.email), ''), NULLIF(btrim(v_lid_cust.email), '')),
        document = COALESCE(NULLIF(btrim(k.document), ''), NULLIF(btrim(v_lid_cust.document), '')),
        avatar_url = COALESCE(NULLIF(btrim(k.avatar_url), ''), NULLIF(btrim(v_lid_cust.avatar_url), '')),
        profile_id = COALESCE(k.profile_id, v_lid_cust.profile_id),
        lifetime_lead_count = COALESCE(k.lifetime_lead_count, 0) + COALESCE(v_lid_cust.lifetime_lead_count, 0),
        total_spent_cents = COALESCE(k.total_spent_cents, 0) + COALESCE(v_lid_cust.total_spent_cents, 0),
        updated_at = now()
      WHERE k.id = v_customer_id;

      UPDATE public.contact_channel_aliases
      SET crm_customer_id = v_customer_id
      WHERE store_id = p_store_id
        AND crm_customer_id = v_lid_customer_id
        AND NOT EXISTS (
          SELECT 1 FROM public.contact_channel_aliases x
          WHERE x.store_id = p_store_id
            AND x.channel = contact_channel_aliases.channel
            AND x.alias_type = contact_channel_aliases.alias_type
            AND x.alias_value = contact_channel_aliases.alias_value
            AND x.crm_customer_id = v_customer_id
        );
      DELETE FROM public.contact_channel_aliases
      WHERE store_id = p_store_id AND crm_customer_id = v_lid_customer_id;

      FOREACH v_pair IN ARRAY v_fk_tables LOOP
        v_tbl := split_part(v_pair, ':', 1);
        v_col := split_part(v_pair, ':', 2);
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = v_tbl AND column_name = v_col
        ) THEN
          EXECUTE format(
            'UPDATE public.%I SET %I = $1 WHERE %I = $2 AND store_id = $3',
            v_tbl, v_col, v_col
          ) USING v_customer_id, v_lid_customer_id, p_store_id;
        END IF;
      END LOOP;

      UPDATE public.customers_crm
      SET deleted_at = now(),
          status = 'merged',
          custom_fields = COALESCE(custom_fields, '{}'::jsonb) || jsonb_build_object('merged_into_customer_id', v_customer_id),
          updated_at = now()
      WHERE id = v_lid_customer_id;
    ELSIF v_customer_id IS NULL AND v_lid_customer_id IS NOT NULL THEN
      v_customer_id := v_lid_customer_id;
      IF v_e164 IS NOT NULL THEN
        UPDATE public.customers_crm
        SET phone = COALESCE(NULLIF(btrim(phone), ''), v_e164),
            canonical_phone_e164 = v_e164,
            updated_at = now()
        WHERE id = v_customer_id AND canonical_phone_e164 IS NULL;
      END IF;
    ELSIF v_customer_id IS NULL AND v_ext IS NOT NULL THEN
      SELECT a.crm_customer_id INTO v_customer_id
      FROM public.contact_channel_aliases a
      JOIN public.customers_crm c ON c.id = a.crm_customer_id
      WHERE a.store_id = p_store_id
        AND a.channel = v_channel
        AND a.alias_value = lower(v_ext)
        AND c.deleted_at IS NULL
      LIMIT 1;
    END IF;

    IF v_customer_id IS NULL THEN
      IF v_e164 IS NOT NULL THEN
        INSERT INTO public.customers_crm (
          store_id, kind, full_name, name, phone, canonical_phone_e164, avatar_url, channel
        ) VALUES (
          p_store_id, 'individual',
          COALESCE(v_safe_name, v_e164),
          COALESCE(v_safe_name, v_e164),
          v_e164, v_e164, NULLIF(btrim(p_avatar_url), ''), v_channel
        )
        ON CONFLICT (store_id, canonical_phone_e164)
        WHERE canonical_phone_e164 IS NOT NULL AND deleted_at IS NULL
        DO UPDATE SET
          avatar_url = COALESCE(NULLIF(btrim(customers_crm.avatar_url), ''), EXCLUDED.avatar_url),
          updated_at = now()
        RETURNING id INTO v_customer_id;
      ELSE
        INSERT INTO public.customers_crm (
          store_id, kind, full_name, name, avatar_url, channel
        ) VALUES (
          p_store_id, 'individual',
          COALESCE(v_safe_name, v_lid, v_ext, 'Contato'),
          COALESCE(v_safe_name, v_lid, v_ext, 'Contato'),
          NULLIF(btrim(p_avatar_url), ''), v_channel
        )
        RETURNING id INTO v_customer_id;
      END IF;
    ELSE
      UPDATE public.customers_crm
      SET full_name = CASE
            WHEN NOT name_locked_by_staff AND v_is_real_name
              AND public.is_synthetic_contact_label(full_name)
              THEN v_safe_name ELSE full_name END,
          name = CASE
            WHEN NOT name_locked_by_staff AND v_is_real_name
              AND public.is_synthetic_contact_label(name)
              THEN v_safe_name ELSE name END,
          avatar_url = COALESCE(NULLIF(btrim(avatar_url), ''), NULLIF(btrim(p_avatar_url), '')),
          updated_at = now()
      WHERE id = v_customer_id;
    END IF;

    -- Upsert contact_channel_aliases
    IF v_e164 IS NOT NULL THEN
      INSERT INTO public.contact_channel_aliases (store_id, crm_customer_id, channel, alias_type, alias_value, is_primary, verified_at)
      VALUES (p_store_id, v_customer_id, v_channel, 'phone_e164', v_e164, true, now())
      ON CONFLICT (store_id, channel, alias_type, alias_value)
      DO UPDATE SET crm_customer_id = EXCLUDED.crm_customer_id, is_primary = true, verified_at = now(), updated_at = now();
    END IF;

    IF v_lid IS NOT NULL THEN
      INSERT INTO public.contact_channel_aliases (store_id, crm_customer_id, channel, alias_type, alias_value, is_primary)
      VALUES (p_store_id, v_customer_id, v_channel, 'whatsapp_lid', v_lid, (v_e164 IS NULL))
      ON CONFLICT (store_id, channel, alias_type, alias_value)
      DO UPDATE SET crm_customer_id = EXCLUDED.crm_customer_id, updated_at = now();
    END IF;

    IF v_channel = 'instagram' AND v_ext IS NOT NULL THEN
      INSERT INTO public.contact_channel_aliases (store_id, crm_customer_id, channel, alias_type, alias_value, is_primary)
      VALUES (p_store_id, v_customer_id, 'instagram', 'instagram_scoped_id', lower(v_ext), true)
      ON CONFLICT (store_id, channel, alias_type, alias_value)
      DO UPDATE SET crm_customer_id = EXCLUDED.crm_customer_id, updated_at = now();
    END IF;
  END IF;

  -- 2. Resolve or merge existing chat_threads via canonical_key & chat_thread_identities
  SELECT id INTO v_thread_id
  FROM public.chat_threads
  WHERE store_id = p_store_id
    AND status <> 'archived'
    AND NOT (COALESCE(metadata, '{}'::jsonb) ? 'merged_into')
    AND (
      canonical_key = v_canonical_key
      OR (v_e164 IS NOT NULL AND v_group_jid IS NULL AND context_type = v_channel AND public.canonicalize_phone_e164(primary_phone_e164) = v_e164)
    )
  ORDER BY (canonical_key = v_canonical_key) DESC, created_at ASC
  LIMIT 1;

  IF v_lid IS NOT NULL THEN
    SELECT id INTO v_lid_thread_id
    FROM public.chat_threads
    WHERE store_id = p_store_id
      AND status <> 'archived'
      AND NOT (COALESCE(metadata, '{}'::jsonb) ? 'merged_into')
      AND (
        canonical_key = p_store_id::text || '|lid|' || v_lid
        OR id IN (
          SELECT ti.thread_id
          FROM public.chat_thread_identities ti
          WHERE ti.store_id = p_store_id AND ti.channel = v_channel AND ti.identity_key = v_lid
        )
      )
    LIMIT 1;
  END IF;

  IF v_thread_id IS NOT NULL AND v_lid_thread_id IS NOT NULL AND v_thread_id <> v_lid_thread_id THEN
    PERFORM public.merge_duplicate_chat_threads(v_thread_id, v_lid_thread_id);
  ELSIF v_thread_id IS NULL AND v_lid_thread_id IS NOT NULL THEN
    v_thread_id := v_lid_thread_id;
  ELSIF v_thread_id IS NULL AND v_ext IS NOT NULL THEN
    SELECT ti.thread_id INTO v_thread_id
    FROM public.chat_thread_identities ti
    JOIN public.chat_threads ct ON ct.id = ti.thread_id
    WHERE ti.store_id = p_store_id
      AND ti.channel = v_channel
      AND ti.identity_key = lower(v_ext)
      AND ct.status <> 'archived'
    LIMIT 1;
  END IF;

  IF v_thread_id IS NULL THEN
    INSERT INTO public.chat_threads (
      store_id,
      crm_customer_id,
      channel_instance_id,
      guest_name,
      guest_email,
      guest_phone,
      group_subject,
      primary_phone_e164,
      status,
      subject,
      context_type,
      thread_type,
      entity_id,
      department,
      priority,
      canonical_key,
      metadata
    ) VALUES (
      p_store_id,
      v_customer_id,
      v_inst_id,
      COALESCE(v_safe_name, v_e164, v_group_jid, v_lid, v_ext, 'Contato'),
      CASE WHEN v_channel = 'whatsapp' AND v_digits <> '' THEN v_digits || '@whatsapp.waesy' ELSE NULL END,
      v_e164,
      CASE WHEN v_group_jid IS NOT NULL THEN v_safe_name ELSE NULL END,
      v_e164,
      'open',
      COALESCE(v_safe_name, v_e164, v_group_jid, v_lid, 'Atendimento'),
      v_channel,
      CASE WHEN v_group_jid IS NOT NULL THEN 'group' ELSE 'store' END,
      COALESCE(v_group_jid, v_e164, v_lid, v_ext),
      'geral',
      'normal',
      v_canonical_key,
      v_meta || jsonb_build_object(
        'crm_customer_id', v_customer_id,
        'whatsapp_lid', v_lid,
        'group_jid', v_group_jid,
        'is_group', (v_group_jid IS NOT NULL)
      )
    )
    ON CONFLICT (canonical_key) WHERE canonical_key IS NOT NULL
    DO UPDATE SET
      crm_customer_id = COALESCE(chat_threads.crm_customer_id, EXCLUDED.crm_customer_id),
      primary_phone_e164 = COALESCE(chat_threads.primary_phone_e164, EXCLUDED.primary_phone_e164),
      updated_at = now()
    RETURNING id, (xmax = 0) INTO v_thread_id, v_created;
  ELSE
    UPDATE public.chat_threads
    SET crm_customer_id = COALESCE(crm_customer_id, v_customer_id),
        channel_instance_id = COALESCE(channel_instance_id, v_inst_id),
        primary_phone_e164 = COALESCE(primary_phone_e164, v_e164),
        entity_id = COALESCE(v_group_jid, v_e164, entity_id),
        canonical_key = v_canonical_key,
        guest_name = CASE
          WHEN v_is_real_name
            AND public.is_synthetic_contact_label(guest_name)
            AND NOT EXISTS (SELECT 1 FROM public.customers_crm c WHERE c.id = v_customer_id AND c.name_locked_by_staff = true)
            THEN v_safe_name ELSE guest_name END,
        metadata = COALESCE(metadata, '{}'::jsonb) || v_meta
          || CASE WHEN v_customer_id IS NOT NULL THEN jsonb_build_object('crm_customer_id', v_customer_id) ELSE '{}'::jsonb END
          || CASE WHEN v_lid IS NOT NULL THEN jsonb_build_object('whatsapp_lid', v_lid) ELSE '{}'::jsonb END,
        updated_at = now()
    WHERE id = v_thread_id;
  END IF;

  -- 3. Upsert chat_thread_identities keys
  INSERT INTO public.chat_thread_identities (store_id, thread_id, channel, identity_key, alias_type)
  VALUES (
    p_store_id, v_thread_id, v_channel, v_canonical_key,
    CASE
      WHEN v_group_jid IS NOT NULL THEN 'whatsapp_group'
      WHEN v_e164 IS NOT NULL THEN 'phone_e164'
      WHEN v_lid IS NOT NULL THEN 'whatsapp_lid'
      ELSE 'external_chat_id'
    END
  )
  ON CONFLICT (store_id, channel, identity_key) DO UPDATE SET thread_id = EXCLUDED.thread_id;

  IF v_e164 IS NOT NULL THEN
    INSERT INTO public.chat_thread_identities (store_id, thread_id, channel, identity_key, alias_type)
    VALUES (p_store_id, v_thread_id, v_channel, v_e164, 'phone_e164')
    ON CONFLICT (store_id, channel, identity_key) DO UPDATE SET thread_id = EXCLUDED.thread_id;
  END IF;

  IF v_lid IS NOT NULL THEN
    INSERT INTO public.chat_thread_identities (store_id, thread_id, channel, identity_key, alias_type)
    VALUES (p_store_id, v_thread_id, v_channel, v_lid, 'whatsapp_lid')
    ON CONFLICT (store_id, channel, identity_key) DO UPDATE SET thread_id = EXCLUDED.thread_id;
  END IF;

  IF v_ext IS NOT NULL THEN
    INSERT INTO public.chat_thread_identities (store_id, thread_id, channel, identity_key, alias_type)
    VALUES (
      p_store_id, v_thread_id, v_channel, lower(v_ext),
      CASE WHEN v_group_jid IS NOT NULL THEN 'whatsapp_group' ELSE 'external_chat_id' END
    )
    ON CONFLICT (store_id, channel, identity_key) DO UPDATE SET thread_id = EXCLUDED.thread_id;
  END IF;

  -- 4. Link whatsapp_contact_identities & leads_crm
  IF v_customer_id IS NOT NULL THEN
    UPDATE public.whatsapp_contact_identities
    SET crm_customer_id = v_customer_id
    WHERE store_id = p_store_id
      AND crm_customer_id IS NULL
      AND (
        (v_e164 IS NOT NULL AND public.canonicalize_phone_e164(phone_e164) = v_e164)
        OR (v_lid IS NOT NULL AND lower(COALESCE(external_user_id, '')) = v_lid)
      );

    IF v_digits <> '' THEN
      UPDATE public.leads_crm
      SET customer_id = v_customer_id
      WHERE store_id = p_store_id
        AND customer_id IS NULL
        AND canonical_phone_key = v_digits;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'thread_id', v_thread_id,
    'crm_customer_id', v_customer_id,
    'canonical_key', v_canonical_key,
    'created', v_created
  );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_canonical_chat_thread(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_canonical_chat_thread(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, JSONB) TO service_role;

-- ----------------------------------------------------------------------------
-- 7. LEGACY BACKFILL + QUARANTINE + WRITE-DEPRECATION TRIGGERS (F05)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.legacy_whatsapp_outbox_queue_quarantine (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  legacy_queue_id UUID NOT NULL UNIQUE,
  recipient_phone TEXT NOT NULL,
  message_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL,
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  legacy_created_at TIMESTAMPTZ,
  quarantine_reason TEXT NOT NULL DEFAULT 'unresolvable_store_id',
  quarantined_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.legacy_whatsapp_outbox_queue_quarantine ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_whatsapp_outbox_queue_quarantine FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS legacy_outbox_quarantine_deny_client ON public.legacy_whatsapp_outbox_queue_quarantine;
CREATE POLICY legacy_outbox_quarantine_deny_client ON public.legacy_whatsapp_outbox_queue_quarantine
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- 7.1 Backfill whatsapp_outbox_queue -> whatsapp_outbox (with store_id resolution & quarantine)
DO $$
DECLARE
  v_q RECORD;
  v_store_id UUID;
  v_thread_id UUID;
  v_mapped_status TEXT;
  v_e164 TEXT;
BEGIN
  IF to_regclass('public.whatsapp_outbox_queue') IS NULL THEN
    RETURN;
  END IF;

  FOR v_q IN SELECT * FROM public.whatsapp_outbox_queue LOOP
    v_store_id := NULL;
    v_thread_id := NULL;

    IF (v_q.payload->>'thread_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT id, store_id INTO v_thread_id, v_store_id
      FROM public.chat_threads
      WHERE id = (v_q.payload->>'thread_id')::uuid
      LIMIT 1;
    END IF;

    IF v_store_id IS NULL AND (v_q.payload->>'store_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT id INTO v_store_id
      FROM public.stores
      WHERE id = (v_q.payload->>'store_id')::uuid
      LIMIT 1;
    END IF;

    IF v_store_id IS NULL THEN
      v_e164 := public.canonicalize_phone_e164(v_q.recipient_phone);
      IF v_e164 IS NOT NULL THEN
        SELECT CASE WHEN count(DISTINCT store_id) = 1 THEN min(store_id::text)::uuid ELSE NULL END
        INTO v_store_id
        FROM public.chat_threads
        WHERE primary_phone_e164 = v_e164 AND store_id IS NOT NULL;
      END IF;
    END IF;

    IF v_store_id IS NULL THEN
      INSERT INTO public.legacy_whatsapp_outbox_queue_quarantine (
        legacy_queue_id, recipient_phone, message_type, payload, status, error_message, sent_at, legacy_created_at
      ) VALUES (
        v_q.id, v_q.recipient_phone, v_q.message_type, v_q.payload, v_q.status, v_q.error_message, v_q.sent_at, v_q.created_at
      )
      ON CONFLICT (legacy_queue_id) DO NOTHING;
    ELSE
      v_mapped_status := CASE lower(COALESCE(v_q.status, 'queued'))
        WHEN 'queued' THEN 'pending'
        WHEN 'pending' THEN 'pending'
        WHEN 'processing' THEN 'processing'
        WHEN 'accepted' THEN 'accepted'
        WHEN 'sent' THEN 'sent'
        WHEN 'failed' THEN 'failed'
        WHEN 'error' THEN 'failed'
        WHEN 'dead_letter' THEN 'dead_letter'
        WHEN 'cancelled' THEN 'cancelled'
        ELSE 'pending'
      END;

      INSERT INTO public.whatsapp_outbox (
        store_id, thread_id, provider, idempotency_key, recipient_phone, message_type,
        payload, status, last_error_message, created_at, updated_at
      ) VALUES (
        v_store_id, v_thread_id,
        COALESCE(NULLIF(btrim(v_q.payload->>'provider'), ''), 'whatsapp_cloud_api'),
        COALESCE(NULLIF(btrim(v_q.payload->>'idempotency_key'), ''), 'legacy-outbox-queue:' || v_q.id::text),
        v_q.recipient_phone, v_q.message_type, v_q.payload, v_mapped_status,
        v_q.error_message, COALESCE(v_q.created_at, now()), COALESCE(v_q.sent_at, v_q.created_at, now())
      )
      ON CONFLICT (store_id, idempotency_key) DO NOTHING;
    END IF;
  END LOOP;
END $$;

-- 7.2 Backfill whatsapp_leads & crm_leads -> customers_crm + leads_crm (respecting uq_leads_crm_active_store_phone)
DO $$
DECLARE
  v_rec RECORD;
  v_e164 TEXT;
  v_customer_id UUID;
  v_mapped_status TEXT;
BEGIN
  IF to_regclass('public.whatsapp_leads') IS NOT NULL THEN
    FOR v_rec IN SELECT * FROM public.whatsapp_leads LOOP
      v_e164 := public.canonicalize_phone_e164(v_rec.phone);
      v_customer_id := NULL;
      IF v_e164 IS NOT NULL THEN
        INSERT INTO public.customers_crm (store_id, kind, full_name, name, phone, canonical_phone_e164, channel, notes)
        VALUES (v_rec.store_id, 'individual', v_rec.name, v_rec.name, v_e164, v_e164, 'whatsapp', v_rec.notes)
        ON CONFLICT (store_id, canonical_phone_e164) WHERE canonical_phone_e164 IS NOT NULL AND deleted_at IS NULL
        DO UPDATE SET updated_at = customers_crm.updated_at
        RETURNING id INTO v_customer_id;
      END IF;

      v_mapped_status := CASE v_rec.status WHEN 'claimed' THEN 'contacted' WHEN 'closed' THEN 'closed' ELSE 'new' END;
      IF NOT EXISTS (
        SELECT 1 FROM public.leads_crm
        WHERE store_id = v_rec.store_id
          AND (
            (custom_fields->>'legacy_whatsapp_lead_id') = v_rec.id::text
            OR (
              v_e164 IS NOT NULL
              AND canonical_phone_key = regexp_replace(v_e164, '\D', '', 'g')
              AND status NOT IN ('won', 'converted', 'closed', 'lost', 'archived', 'ignored', 'disqualified')
            )
          )
      ) THEN
        INSERT INTO public.leads_crm (
          store_id, customer_id, full_name, phone, status, source, notes, assigned_to, custom_fields, created_at, updated_at
        ) VALUES (
          v_rec.store_id, v_customer_id, v_rec.name, COALESCE(v_e164, v_rec.phone),
          v_mapped_status, COALESCE(NULLIF(v_rec.channel, ''), 'whatsapp'), v_rec.notes, v_rec.assigned_to,
          jsonb_build_object('legacy_whatsapp_lead_id', v_rec.id::text), v_rec.created_at, v_rec.updated_at
        )
        ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  IF to_regclass('public.crm_leads') IS NOT NULL THEN
    FOR v_rec IN SELECT * FROM public.crm_leads LOOP
      v_e164 := public.canonicalize_phone_e164(v_rec.phone);
      v_customer_id := NULL;
      IF v_e164 IS NOT NULL THEN
        INSERT INTO public.customers_crm (store_id, kind, full_name, name, email, phone, canonical_phone_e164, channel, notes)
        VALUES (v_rec.store_id, 'individual', v_rec.name, v_rec.name, v_rec.email, v_e164, v_e164, COALESCE(v_rec.source, 'omni_builder'), v_rec.notes)
        ON CONFLICT (store_id, canonical_phone_e164) WHERE canonical_phone_e164 IS NOT NULL AND deleted_at IS NULL
        DO UPDATE SET updated_at = customers_crm.updated_at
        RETURNING id INTO v_customer_id;
      END IF;

      v_mapped_status := COALESCE(NULLIF(regexp_replace(lower(trim(v_rec.status)), '[^a-z0-9_-]+', '_', 'g'), ''), 'new');
      IF NOT EXISTS (
        SELECT 1 FROM public.leads_crm
        WHERE store_id = v_rec.store_id
          AND (
            (custom_fields->>'legacy_crm_lead_id') = v_rec.id::text
            OR (
              v_e164 IS NOT NULL
              AND canonical_phone_key = regexp_replace(v_e164, '\D', '', 'g')
              AND status NOT IN ('won', 'converted', 'closed', 'lost', 'archived', 'ignored', 'disqualified')
            )
          )
      ) THEN
        INSERT INTO public.leads_crm (
          store_id, customer_id, full_name, email, phone, status, source, notes, custom_fields, created_at, updated_at
        ) VALUES (
          v_rec.store_id, v_customer_id, v_rec.name, v_rec.email, COALESCE(v_e164, v_rec.phone),
          v_mapped_status, COALESCE(v_rec.source, 'omni_builder'), v_rec.notes,
          COALESCE(v_rec.metadata, '{}'::jsonb) || jsonb_build_object('legacy_crm_lead_id', v_rec.id::text),
          v_rec.created_at, v_rec.updated_at
        )
        ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;
END $$;

-- 7.3 Legacy Write-Deprecation Triggers (SELECT remains readable; whatsapp_webhook_inbox stays writable until Onda 2)
CREATE OR REPLACE FUNCTION public.trg_block_legacy_table_writes()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'LEGACY_TABLE_WRITE_DEPRECATED: use canonical table instead of public.%', TG_TABLE_NAME
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS trg_block_whatsapp_leads_writes ON public.whatsapp_leads;
CREATE TRIGGER trg_block_whatsapp_leads_writes
  BEFORE INSERT OR UPDATE ON public.whatsapp_leads
  FOR EACH ROW EXECUTE FUNCTION public.trg_block_legacy_table_writes();

DROP TRIGGER IF EXISTS trg_block_crm_leads_writes ON public.crm_leads;
CREATE TRIGGER trg_block_crm_leads_writes
  BEFORE INSERT OR UPDATE ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.trg_block_legacy_table_writes();

DROP TRIGGER IF EXISTS trg_block_whatsapp_outbox_queue_writes ON public.whatsapp_outbox_queue;
CREATE TRIGGER trg_block_whatsapp_outbox_queue_writes
  BEFORE INSERT OR UPDATE ON public.whatsapp_outbox_queue
  FOR EACH ROW EXECUTE FUNCTION public.trg_block_legacy_table_writes();

NOTIFY pgrst, 'reload schema';

COMMIT;
