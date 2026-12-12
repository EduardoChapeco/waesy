-- ==============================================================================
-- MIGRAÇÃO: HELPDESK ESPECIALISTA (SLA DUAL, WAITING_CUSTOMER, MACROS, CANAIS,
-- MULTI-ANEXOS, PORTAL CSAT & BLINDAGEM RLS ANTI-VAZAMENTO DE NOTA INTERNA)
-- 100% Idempotente e Retrocompatível (IF NOT EXISTS)
-- ==============================================================================

-- 1. Expansão de operator_support_tickets
ALTER TABLE public.operator_support_tickets
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'web_portal',
  ADD COLUMN IF NOT EXISTS assigned_to_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS first_response_sla_due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS first_responded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reason_label TEXT,
  ADD COLUMN IF NOT EXISTS customer_email TEXT,
  ADD COLUMN IF NOT EXISTS customer_phone TEXT,
  ADD COLUMN IF NOT EXISTS thread_id UUID,
  ADD COLUMN IF NOT EXISTS linked_proposal_id UUID,
  ADD COLUMN IF NOT EXISTS custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Permitir status 'waiting_customer' mantendo compatibilidade com status existentes
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.operator_support_tickets'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.operator_support_tickets DROP CONSTRAINT IF EXISTS %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.operator_support_tickets
  ADD CONSTRAINT operator_support_tickets_status_check
  CHECK (status IN ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed'));

CREATE INDEX IF NOT EXISTS idx_operator_support_tickets_store_status
  ON public.operator_support_tickets (store_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_operator_support_tickets_assignee
  ON public.operator_support_tickets (store_id, assigned_to_profile_id)
  WHERE assigned_to_profile_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_operator_support_tickets_channel
  ON public.operator_support_tickets (store_id, channel);

CREATE INDEX IF NOT EXISTS idx_operator_support_tickets_sla_due
  ON public.operator_support_tickets (store_id, sla_due_at)
  WHERE status NOT IN ('resolved', 'closed');

-- 2. Expansão de operator_support_messages (multi-anexos + nome do autor + flag is_internal garantida)
ALTER TABLE public.operator_support_messages
  ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS author_name TEXT;

CREATE INDEX IF NOT EXISTS idx_operator_support_messages_ticket_internal
  ON public.operator_support_messages (ticket_id, is_internal, created_at ASC);

-- 3. Paridade em support_tickets e store_support_tickets (protocolo, canal, SLA, CSAT, tarefa)
ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS ticket_code TEXT,
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'web_portal',
  ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS first_response_sla_due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS first_responded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sla_paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sla_paused_total_seconds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS csat_score SMALLINT CHECK (csat_score BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS csat_comment TEXT,
  ADD COLUMN IF NOT EXISTS csat_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS linked_task_id UUID REFERENCES public.workspace_tasks(id) ON DELETE SET NULL;

ALTER TABLE public.store_support_tickets
  ADD COLUMN IF NOT EXISTS ticket_code TEXT,
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'official_app',
  ADD COLUMN IF NOT EXISTS csat_score SMALLINT CHECK (csat_score BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS csat_comment TEXT,
  ADD COLUMN IF NOT EXISTS csat_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS linked_task_id UUID REFERENCES public.workspace_tasks(id) ON DELETE SET NULL;

-- 4. Tabela de Macros / Respostas Prontas por loja
CREATE TABLE IF NOT EXISTS public.support_macros (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  shortcut TEXT,
  category TEXT NOT NULL DEFAULT 'all',
  body TEXT NOT NULL,
  created_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_macros_store
  ON public.support_macros (store_id, updated_at DESC);

ALTER TABLE public.support_macros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_macros FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "support_macros_store_members_all" ON public.support_macros;
CREATE POLICY "support_macros_store_members_all"
  ON public.support_macros
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = support_macros.store_id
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
      WHERE wm.store_id = support_macros.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  );

-- 5. Blindagem RLS Multi-Tenant Estrita (FORCE RLS + WITH CHECK + Zero Vazamento de Nota Interna)
ALTER TABLE public.operator_support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_support_tickets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.operator_support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_support_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_messages FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Store members manage support tickets" ON public.operator_support_tickets;
CREATE POLICY "operator_support_tickets_staff_all"
  ON public.operator_support_tickets
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = operator_support_tickets.store_id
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
      WHERE wm.store_id = operator_support_tickets.store_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  );

DROP POLICY IF EXISTS "Store members manage support messages" ON public.operator_support_messages;
CREATE POLICY "operator_support_messages_staff_all"
  ON public.operator_support_messages
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.operator_support_tickets t
      JOIN public.workspace_members wm ON wm.store_id = t.store_id
      WHERE t.id = operator_support_messages.ticket_id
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
      SELECT 1 FROM public.operator_support_tickets t
      JOIN public.workspace_members wm ON wm.store_id = t.store_id
      WHERE t.id = operator_support_messages.ticket_id
        AND wm.profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('platform_admin', 'superadmin', 'master')
    )
  );

-- Política explícita de leitura pública de mensagens de cliente (NUNCA expõe is_internal = true)
DROP POLICY IF EXISTS "operator_support_messages_customer_public_only" ON public.operator_support_messages;
CREATE POLICY "operator_support_messages_customer_public_only"
  ON public.operator_support_messages
  FOR SELECT
  TO authenticated
  USING (
    is_internal = false
    AND EXISTS (
      SELECT 1 FROM public.operator_support_tickets t
      WHERE t.id = operator_support_messages.ticket_id
        AND t.customer_id = (SELECT auth.uid())
    )
  );

-- Reforçar política de ticket_messages garantindo is_internal_note = false para clientes
DROP POLICY IF EXISTS "Customers can view ticket messages" ON public.ticket_messages;
CREATE POLICY "Customers can view ticket messages"
  ON public.ticket_messages
  FOR SELECT
  TO authenticated
  USING (
    COALESCE(is_internal_note, false) = false
    AND EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = ticket_messages.ticket_id
        AND t.customer_id = (SELECT auth.uid())
    )
  );

-- 6. Bucket de Storage dedicado a anexos de suporte isolado por store_id (20 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'support-attachments',
  'support-attachments',
  true,
  20971520,
  ARRAY[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
    'application/pdf',
    'text/plain', 'text/csv', 'text/markdown',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/aac',
    'video/mp4', 'video/webm', 'video/quicktime'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "support_attachments_store_insert" ON storage.objects;
CREATE POLICY "support_attachments_store_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'support-attachments'
    AND (storage.foldername(name))[1] = 'stores'
    AND (
      (storage.foldername(name))[2] IN (
        SELECT store_id::text FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
      )
      OR (storage.foldername(name))[2] = (SELECT auth.uid())::text
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = (SELECT auth.uid())
          AND p.role IN ('platform_admin', 'superadmin', 'master')
      )
    )
  );

DROP POLICY IF EXISTS "support_attachments_store_delete" ON storage.objects;
CREATE POLICY "support_attachments_store_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'support-attachments'
    AND (storage.foldername(name))[1] = 'stores'
    AND (
      (storage.foldername(name))[2] IN (
        SELECT store_id::text FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = (SELECT auth.uid())
          AND p.role IN ('platform_admin', 'superadmin', 'master')
      )
    )
  );
