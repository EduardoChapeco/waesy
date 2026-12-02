-- ==============================================================================
-- MIGRAÇÃO: PROVEDOR COMPLETO DE E-MAIL, OUTBOX, ALIASES, TEMPLATES & AI DIGEST
-- Data: 2026-12-01
-- Spec: SPEC-20261201-CORPORATE-EMAIL-PROVIDER-E2E
-- ==============================================================================

-- 1. Evolução de Threads & Mensagens (RFC 5322, BCC, Delta, AI Digest, FTS)
ALTER TABLE public.corporate_email_threads
  ADD COLUMN IF NOT EXISTS bcc_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS ai_digest JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS alias_address TEXT;

ALTER TABLE public.corporate_email_messages
  ADD COLUMN IF NOT EXISTS bcc_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS reply_to_email TEXT,
  ADD COLUMN IF NOT EXISTS references_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS body_delta_text TEXT,
  ADD COLUMN IF NOT EXISTS ai_digest JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_corp_email_threads_fts
  ON public.corporate_email_threads
  USING gin (to_tsvector('portuguese', coalesce(subject, '') || ' ' || coalesce(ai_summary, '') || ' ' || coalesce(snippet, '')));

-- 2. Outbox Transacional (Agendamento, Retries & Campanhas)
CREATE TABLE IF NOT EXISTS public.corporate_email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  thread_id UUID REFERENCES public.corporate_email_threads(id) ON DELETE SET NULL,
  campaign_id UUID,
  from_email TEXT NOT NULL,
  from_name TEXT,
  reply_to_email TEXT,
  to_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  cc_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  bcc_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  body_html TEXT,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  headers JSONB NOT NULL DEFAULT '{}'::jsonb,
  scheduled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  external_message_id TEXT,
  sent_at TIMESTAMPTZ,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_corp_email_outbox_due
  ON public.corporate_email_outbox (status, scheduled_at)
  WHERE status = 'pending';

-- 3. Aliases Anônimos / Mascaramento
CREATE TABLE IF NOT EXISTS public.corporate_email_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  alias_address TEXT NOT NULL,
  label TEXT,
  forward_to_mailbox TEXT NOT NULL,
  is_anonymous BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, alias_address)
);

-- 4. Biblioteca de Templates (TipTap / OmniBuilder Table-Safe HTML)
CREATE TABLE IF NOT EXISTS public.corporate_email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'transactional', 'commercial', 'support', 'campaign')),
  subject_template TEXT NOT NULL,
  body_html TEXT NOT NULL,
  body_text TEXT NOT NULL,
  builder_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  variables JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Campanhas de E-mail Marketing & Comunicação
CREATE TABLE IF NOT EXISTS public.corporate_email_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  template_id UUID REFERENCES public.corporate_email_templates(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  mailbox_address TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_html TEXT NOT NULL,
  body_text TEXT NOT NULL,
  recipient_filter JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_recipients INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'sending', 'sent', 'cancelled')),
  scheduled_at TIMESTAMPTZ,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. RLS Deny-by-Default
ALTER TABLE public.corporate_email_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_outbox FORCE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_aliases FORCE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_templates FORCE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_campaigns FORCE ROW LEVEL SECURITY;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['corporate_email_outbox', 'corporate_email_aliases', 'corporate_email_templates', 'corporate_email_campaigns']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_staff_all" ON public.%I', tbl, tbl);
    EXECUTE format($p$
      CREATE POLICY "%s_staff_all" ON public.%I
      FOR ALL TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.workspace_members wm
          WHERE wm.store_id = %I.store_id AND wm.profile_id = (SELECT auth.uid())
        )
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid()) AND p.role IN ('platform_admin', 'superadmin', 'master')
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.workspace_members wm
          WHERE wm.store_id = %I.store_id AND wm.profile_id = (SELECT auth.uid())
        )
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid()) AND p.role IN ('platform_admin', 'superadmin', 'master')
        )
      )
    $p$, tbl, tbl, tbl, tbl);
  END LOOP;
END $$;

-- 7. Bucket Privado para Anexos de E-mail
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'corporate-email-attachments',
  'corporate-email-attachments',
  false,
  20971520,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'text/plain', 'text/csv', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "corp_email_attachments_auth_rw" ON storage.objects;
CREATE POLICY "corp_email_attachments_auth_rw"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (bucket_id = 'corporate-email-attachments')
  WITH CHECK (bucket_id = 'corporate-email-attachments');
