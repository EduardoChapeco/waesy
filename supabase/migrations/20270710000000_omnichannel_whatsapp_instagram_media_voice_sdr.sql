-- ============================================================================
-- MIGRATION: 20270710000000_omnichannel_whatsapp_instagram_media_voice_sdr.sql
-- DESCRIPTION: Evolucao E2E de Identidade Omnichannel (WhatsApp + Instagram),
--   Avatares Permanentes, Guardas de Nome, Cursores de Backfill de Historico e
--   Chave Canonica Deduplicada para Instagram Direct.
-- ============================================================================

BEGIN;

-- 1. Expansao idempotente de whatsapp_contact_identities para Omnichannel & Avatares Permanentes
ALTER TABLE public.whatsapp_contact_identities
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS avatar_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS name_locked_by_staff BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.whatsapp_contact_identities
  DROP CONSTRAINT IF EXISTS whatsapp_contact_identities_channel_check;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.whatsapp_contact_identities'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%channel%=%whatsapp%'
  LOOP
    EXECUTE format('ALTER TABLE public.whatsapp_contact_identities DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.whatsapp_contact_identities
  ADD CONSTRAINT whatsapp_contact_identities_channel_check
  CHECK (channel IN ('whatsapp', 'instagram', 'messenger'));

CREATE INDEX IF NOT EXISTS idx_whatsapp_contact_identities_channel_username
  ON public.whatsapp_contact_identities (store_id, channel, lower(username))
  WHERE username IS NOT NULL;

-- 2. Expansao idempotente de whatsapp_channel_instances para suportar instagram_graph_api na mesma Outbox
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.whatsapp_channel_instances'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) ILIKE '%provider IN%'
        OR pg_get_constraintdef(oid) ILIKE '%provider <>%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.whatsapp_channel_instances DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.whatsapp_channel_instances
  DROP CONSTRAINT IF EXISTS whatsapp_channel_instances_provider_check,
  DROP CONSTRAINT IF EXISTS whatsapp_channel_instances_official_mode_check;

ALTER TABLE public.whatsapp_channel_instances
  ADD CONSTRAINT whatsapp_channel_instances_provider_check
  CHECK (provider IN ('meta_cloud_api', 'evolution_api', 'wasender_api', 'render_bridge', 'custom_webhook', 'instagram_graph_api'));

ALTER TABLE public.whatsapp_channel_instances
  ADD CONSTRAINT whatsapp_channel_instances_official_mode_check
  CHECK (connection_mode = 'official' OR provider NOT IN ('meta_cloud_api', 'instagram_graph_api'));

-- 3. Cursores progressivos de backfill em whatsapp_history_sync_jobs
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'whatsapp_history_sync_jobs'
  ) THEN
    ALTER TABLE public.whatsapp_history_sync_jobs
      ADD COLUMN IF NOT EXISTS cursor_offset INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS has_more BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS imported_messages INTEGER NOT NULL DEFAULT 0;
  END IF;
END $$;

-- 4. Extensao da chave canonica de chat_threads para deduplicar tambem Instagram Direct (ig)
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
  v_ig_scoped text;
BEGIN
  IF p_store IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_type IN ('channel', 'ai_assistant', 'copilot', 'project') THEN
    RETURN NULL;
  END IF;

  IF p_context = 'instagram' THEN
    v_ig_scoped := lower(coalesce(
      nullif(btrim(p_meta->>'instagram_scoped_id'), ''),
      nullif(btrim(p_entity), ''),
      ''
    ));
    IF v_ig_scoped <> '' THEN
      RETURN p_store::text || '|ig|' || v_ig_scoped;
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

-- 5. Garantia de buckets avatars (publico) e chat-media-private (privado)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('avatars', 'avatars', true)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO storage.buckets (id, name, public)
    VALUES ('chat-media-private', 'chat-media-private', false)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
