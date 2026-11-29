-- ==============================================================================
-- MIGRAÇÃO: MOTOR DE PIPE ESTILO PIPEFY & DOSSIÊ COMPLETO DE TAREFAS MULTI-NICHO
-- Normativa: AGENTS.md B.1-B.36, SPEC-20261123-TASKS-PIPEFY-DOSSIER-AND-PIPE-ENGINE
-- 100% Retrocompatível (IF NOT EXISTS) | RLS Multi-Tenant Estrito por store_id
-- ==============================================================================

-- 1. Expansão retrocompatível de public.workspace_tasks
ALTER TABLE public.workspace_tasks
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS assignee_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS phase_entered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS crm_lead_id UUID REFERENCES public.leads_crm(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.customers_crm(id) ON DELETE SET NULL;

-- Atualizar CHECK de context_type para suportar todos os contextos multi-nicho do BFF
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.workspace_tasks'::regclass
      AND conname = 'workspace_tasks_context_type_check'
  ) THEN
    ALTER TABLE public.workspace_tasks DROP CONSTRAINT workspace_tasks_context_type_check;
  END IF;

  ALTER TABLE public.workspace_tasks
    ADD CONSTRAINT workspace_tasks_context_type_check
    CHECK (
      context_type IN (
        'general',
        'order',
        'lead',
        'group_tour',
        'table',
        'customer',
        'inventory',
        'lawsuit',
        'contract',
        'service',
        'vehicle',
        'real_estate'
      )
    );
END $$;

-- Retrocompatibilidade: popular assignee_ids com assigned_to_profile_id existente quando vazio
UPDATE public.workspace_tasks
SET assignee_ids = ARRAY[assigned_to_profile_id]
WHERE assigned_to_profile_id IS NOT NULL
  AND COALESCE(array_length(assignee_ids, 1), 0) = 0;

-- Índices de performance (query-missing-indexes / partial & composite)
CREATE INDEX IF NOT EXISTS idx_workspace_tasks_store_column
  ON public.workspace_tasks (store_id, kanban_column_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_store_expires
  ON public.workspace_tasks (store_id, expires_at)
  WHERE expires_at IS NOT NULL AND status <> 'archived';

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_assignee_ids_gin
  ON public.workspace_tasks USING GIN (assignee_ids);

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_crm_lead
  ON public.workspace_tasks (store_id, crm_lead_id)
  WHERE crm_lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_customer
  ON public.workspace_tasks (store_id, customer_id)
  WHERE customer_id IS NOT NULL;

-- 2. Expansão retrocompatível de public.workspace_task_comments (Comentários, Menções, Mídia & Timeline)
ALTER TABLE public.workspace_task_comments
  ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT 'comment',
  ADD COLUMN IF NOT EXISTS mentions UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_workspace_task_comments_task_created
  ON public.workspace_task_comments (task_id, created_at DESC);

-- 3. Tabela normalizada de anexos de mídia das tarefas (isolada por store_id)
CREATE TABLE IF NOT EXISTS public.workspace_task_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES public.workspace_tasks(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  file_size_bytes BIGINT NOT NULL DEFAULT 0,
  media_kind TEXT NOT NULL DEFAULT 'document' CHECK (media_kind IN ('image', 'pdf', 'document', 'audio', 'video')),
  storage_bucket TEXT NOT NULL DEFAULT 'task-attachments',
  storage_path TEXT,
  public_url TEXT NOT NULL,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_task_attachments_store_task
  ON public.workspace_task_attachments (store_id, task_id, created_at DESC);

ALTER TABLE public.workspace_task_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_task_attachments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_members_manage_task_attachments" ON public.workspace_task_attachments;
CREATE POLICY "store_members_manage_task_attachments"
  ON public.workspace_task_attachments
  FOR ALL
  TO authenticated
  USING (
    store_id IN (
      SELECT store_id FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
    )
  )
  WITH CHECK (
    store_id IN (
      SELECT store_id FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
    )
  );

-- 4. Expansão de public.kanban_stage_configs (Motor de Pipe: WIP, Regras Obrigatórias e Automações)
ALTER TABLE public.kanban_stage_configs
  ADD COLUMN IF NOT EXISTS wip_limit INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS phase_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS automations JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 5. Reforço de RLS (WITH CHECK + FORCE ROW LEVEL SECURITY) nas tabelas de tarefas existentes
ALTER TABLE public.workspace_tasks FORCE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_task_checklists FORCE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_task_comments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Workspace members manage store tasks" ON public.workspace_tasks;
CREATE POLICY "Workspace members manage store tasks"
  ON public.workspace_tasks
  FOR ALL
  TO authenticated
  USING (
    store_id IN (
      SELECT store_id FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
    )
  )
  WITH CHECK (
    store_id IN (
      SELECT store_id FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
    )
  );

DROP POLICY IF EXISTS "Workspace members manage task checklists" ON public.workspace_task_checklists;
CREATE POLICY "Workspace members manage task checklists"
  ON public.workspace_task_checklists
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_tasks t
      WHERE t.id = workspace_task_checklists.task_id
        AND (
          t.store_id IN (
            SELECT store_id FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_tasks t
      WHERE t.id = workspace_task_checklists.task_id
        AND (
          t.store_id IN (
            SELECT store_id FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
          )
        )
    )
  );

DROP POLICY IF EXISTS "Workspace members manage task comments" ON public.workspace_task_comments;
CREATE POLICY "Workspace members manage task comments"
  ON public.workspace_task_comments
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_tasks t
      WHERE t.id = workspace_task_comments.task_id
        AND (
          t.store_id IN (
            SELECT store_id FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_tasks t
      WHERE t.id = workspace_task_comments.task_id
        AND (
          t.store_id IN (
            SELECT store_id FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
          )
          OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
          )
        )
    )
  );

-- 6. Bucket de Storage isolado por store_id para anexos das tarefas (task-attachments)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'task-attachments',
  'task-attachments',
  true,
  20971520,
  ARRAY[
    'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/svg+xml',
    'application/pdf',
    'text/plain', 'text/csv', 'text/markdown',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/opus', 'audio/wav', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/x-m4a',
    'video/mp4', 'video/webm', 'video/quicktime'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "task_attachments_store_read" ON storage.objects;
CREATE POLICY "task_attachments_store_read"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'task-attachments'
    AND (
      (storage.foldername(name))[1] = 'stores'
      AND (storage.foldername(name))[2] IN (
        SELECT store_id::text FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
      )
    )
  );

DROP POLICY IF EXISTS "task_attachments_store_write" ON storage.objects;
CREATE POLICY "task_attachments_store_write"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'task-attachments'
    AND (
      (storage.foldername(name))[1] = 'stores'
      AND (storage.foldername(name))[2] IN (
        SELECT store_id::text FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
      )
    )
  );

DROP POLICY IF EXISTS "task_attachments_store_delete" ON storage.objects;
CREATE POLICY "task_attachments_store_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'task-attachments'
    AND (
      (storage.foldername(name))[1] = 'stores'
      AND (storage.foldername(name))[2] IN (
        SELECT store_id::text FROM public.workspace_members WHERE profile_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = (SELECT auth.uid()) AND role IN ('platform_admin', 'master', 'superadmin')
      )
    )
  );
