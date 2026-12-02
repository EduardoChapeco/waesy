-- ======================================================================
-- Migration: 20270703000000_whatsapp_templates_manychat_meta_and_campaigns.sql
-- Construtor de Templates ManyChat/Meta Oficial (store_quick_answers),
-- Gatilhos de Flow Builder (workflow_trigger_type) e Funil Real de Campanhas
-- (replied / converted em whatsapp_campaign_recipients).
-- 100% retrocompatível e idempotente (IF NOT EXISTS).
-- ======================================================================

-- 1. Extensão do enum workflow_trigger_type (se existir como enum)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'workflow_trigger_type') THEN
    ALTER TYPE public.workflow_trigger_type ADD VALUE IF NOT EXISTS 'new_lead';
    ALTER TYPE public.workflow_trigger_type ADD VALUE IF NOT EXISTS 'crm_stage_change';
    ALTER TYPE public.workflow_trigger_type ADD VALUE IF NOT EXISTS 'post_purchase';
    ALTER TYPE public.workflow_trigger_type ADD VALUE IF NOT EXISTS 'pre_boarding_d2';
    ALTER TYPE public.workflow_trigger_type ADD VALUE IF NOT EXISTS 'ticket_event';
    ALTER TYPE public.workflow_trigger_type ADD VALUE IF NOT EXISTS 'rfv_inactive';
  END IF;
END $$;

-- 2. Extensão estrutural de public.store_quick_answers para Templates ManyChat + Meta HSM
ALTER TABLE public.store_quick_answers
  ADD COLUMN IF NOT EXISTS header_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS header_value TEXT,
  ADD COLUMN IF NOT EXISTS footer_text TEXT,
  ADD COLUMN IF NOT EXISTS buttons_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sample_values_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS meta_sync_status TEXT NOT NULL DEFAULT 'local',
  ADD COLUMN IF NOT EXISTS meta_template_id TEXT,
  ADD COLUMN IF NOT EXISTS meta_template_name TEXT,
  ADD COLUMN IF NOT EXISTS meta_language TEXT NOT NULL DEFAULT 'pt_BR',
  ADD COLUMN IF NOT EXISTS meta_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS niche_id TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_store_quick_answers_header_type'
      AND conrelid = 'public.store_quick_answers'::regclass
  ) THEN
    ALTER TABLE public.store_quick_answers
      ADD CONSTRAINT chk_store_quick_answers_header_type
      CHECK (header_type IN ('none', 'text', 'image', 'video', 'document'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_store_quick_answers_meta_sync_status'
      AND conrelid = 'public.store_quick_answers'::regclass
  ) THEN
    ALTER TABLE public.store_quick_answers
      ADD CONSTRAINT chk_store_quick_answers_meta_sync_status
      CHECK (meta_sync_status IN ('local', 'draft', 'pending', 'approved', 'rejected'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_store_quick_answers_meta_sync
  ON public.store_quick_answers (store_id, meta_sync_status)
  WHERE meta_sync_status <> 'local';

-- Garante RLS por store_id usando workspace_members + (SELECT auth.uid())
ALTER TABLE public.store_quick_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_quick_answers FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS store_quick_answers_tenant_isolation ON public.store_quick_answers;
CREATE POLICY store_quick_answers_tenant_isolation ON public.store_quick_answers
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = store_quick_answers.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = store_quick_answers.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR public.is_platform_admin()
  );

-- 3. Extensão de public.whatsapp_campaign_recipients para rastreio real de Respondidos & Conversões
ALTER TABLE public.whatsapp_campaign_recipients
  ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS converted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS conversion_value_cents INTEGER;

DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  SELECT c.conname INTO constraint_name
  FROM pg_constraint c
  WHERE c.conrelid = 'public.whatsapp_campaign_recipients'::regclass
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%skipped_no_consent%'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.whatsapp_campaign_recipients DROP CONSTRAINT %I', constraint_name);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_whatsapp_campaign_recipients_status_v2'
      AND conrelid = 'public.whatsapp_campaign_recipients'::regclass
  ) THEN
    ALTER TABLE public.whatsapp_campaign_recipients
      ADD CONSTRAINT chk_whatsapp_campaign_recipients_status_v2
      CHECK (
        status IN (
          'eligible',
          'skipped_no_consent',
          'queued',
          'accepted',
          'sent',
          'delivered',
          'read',
          'replied',
          'converted',
          'failed',
          'cancelled'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_whatsapp_campaign_recipients_identity
  ON public.whatsapp_campaign_recipients (store_id, identity_id, updated_at DESC);

NOTIFY pgrst, 'reload schema';
