-- ==============================================================================
-- MIGRAÇÃO: SUÍTE OMNICHANNEL DE E-MAIL CORPORATIVO, IA, TICKETS & AUTOMAÇÕES
-- Data: 2026-11-29
-- Spec: SPEC-20261129-CORPORATE-EMAIL-OMNICHANNEL-AI-SUITE
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.corporate_email_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  mailbox_id TEXT,
  mailbox_address TEXT,
  trace_hash TEXT NOT NULL,
  subject TEXT NOT NULL,
  snippet TEXT,
  from_email TEXT NOT NULL,
  from_name TEXT,
  to_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  cc_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  folder TEXT NOT NULL DEFAULT 'inbox'
    CHECK (folder IN ('inbox', 'sent', 'drafts', 'archive', 'spam', 'trash')),
  ai_category TEXT NOT NULL DEFAULT 'general'
    CHECK (ai_category IN ('urgent', 'support', 'commercial', 'financial', 'ads', 'spam', 'general')),
  ai_urgency TEXT NOT NULL DEFAULT 'normal'
    CHECK (ai_urgency IN ('low', 'normal', 'high', 'critical')),
  ai_summary TEXT,
  ai_suggested_reply TEXT,
  ai_confidence NUMERIC(4,2),
  ai_classified_at TIMESTAMPTZ,
  is_read BOOLEAN NOT NULL DEFAULT false,
  is_starred BOOLEAN NOT NULL DEFAULT false,
  is_urgent_notified BOOLEAN NOT NULL DEFAULT false,
  customer_id UUID REFERENCES public.leads_crm(id) ON DELETE SET NULL,
  ticket_id UUID REFERENCES public.operator_support_tickets(id) ON DELETE SET NULL,
  ticket_code TEXT,
  chat_thread_id UUID REFERENCES public.chat_threads(id) ON DELETE SET NULL,
  pnr_locator TEXT,
  operator_name TEXT,
  labels JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_corp_email_threads_store_folder
  ON public.corporate_email_threads (store_id, folder, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_corp_email_threads_store_category
  ON public.corporate_email_threads (store_id, ai_category, ai_urgency, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_corp_email_threads_trace_hash
  ON public.corporate_email_threads (store_id, trace_hash);
CREATE INDEX IF NOT EXISTS idx_corp_email_threads_customer
  ON public.corporate_email_threads (store_id, customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_corp_email_threads_ticket
  ON public.corporate_email_threads (store_id, ticket_id) WHERE ticket_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_corp_email_threads_chat
  ON public.corporate_email_threads (store_id, chat_thread_id) WHERE chat_thread_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.corporate_email_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.corporate_email_threads(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound', 'internal_note')),
  from_email TEXT NOT NULL,
  from_name TEXT,
  to_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  cc_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  body_html TEXT,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  external_message_id TEXT,
  in_reply_to TEXT,
  delivery_provider TEXT NOT NULL DEFAULT 'resend_smtp',
  delivery_status TEXT NOT NULL DEFAULT 'sent',
  delivery_error TEXT,
  sent_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_corp_email_messages_thread
  ON public.corporate_email_messages (thread_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_corp_email_messages_external_id
  ON public.corporate_email_messages (external_message_id) WHERE external_message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.corporate_email_automation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  rule_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  trigger_type TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'whatsapp', 'omnichannel')),
  mailbox_address TEXT,
  subject_template TEXT NOT NULL,
  body_template TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  send_hour INTEGER NOT NULL DEFAULT 9 CHECK (send_hour >= 0 AND send_hour <= 23),
  last_run_at TIMESTAMPTZ,
  total_sent INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, rule_key)
);

CREATE INDEX IF NOT EXISTS idx_corp_email_auto_rules_store
  ON public.corporate_email_automation_rules (store_id, is_active);

CREATE TABLE IF NOT EXISTS public.corporate_email_automation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  rule_id UUID REFERENCES public.corporate_email_automation_rules(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.leads_crm(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  status TEXT NOT NULL DEFAULT 'sent',
  error_message TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_corp_email_auto_logs_store
  ON public.corporate_email_automation_logs (store_id, created_at DESC);

-- RLS Deny-by-Default
ALTER TABLE public.corporate_email_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_threads FORCE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_automation_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_automation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_email_automation_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "corporate_email_threads_staff_all" ON public.corporate_email_threads;
CREATE POLICY "corporate_email_threads_staff_all"
  ON public.corporate_email_threads
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = corporate_email_threads.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = corporate_email_threads.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  );

DROP POLICY IF EXISTS "corporate_email_messages_staff_all" ON public.corporate_email_messages;
CREATE POLICY "corporate_email_messages_staff_all"
  ON public.corporate_email_messages
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = corporate_email_messages.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = corporate_email_messages.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  );

DROP POLICY IF EXISTS "corporate_email_automation_rules_staff_all" ON public.corporate_email_automation_rules;
CREATE POLICY "corporate_email_automation_rules_staff_all"
  ON public.corporate_email_automation_rules
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = corporate_email_automation_rules.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = corporate_email_automation_rules.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  );

DROP POLICY IF EXISTS "corporate_email_automation_logs_staff_all" ON public.corporate_email_automation_logs;
CREATE POLICY "corporate_email_automation_logs_staff_all"
  ON public.corporate_email_automation_logs
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = corporate_email_automation_logs.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = corporate_email_automation_logs.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  );

NOTIFY pgrst, 'reload schema';
