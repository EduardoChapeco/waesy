-- ==============================================================================
-- MIGRACAO: GESTAO DE PROJETOS, SUPER CARDS KANBAN (CAPA, COR, LABELS, LOCALIZACAO,
-- CHECKLISTS MULTIPLOS, WATCHERS) E INBOX CONTEXTUALIZADO (EMAIL IA + FORMULARIOS)
-- Spec: docs/specs/SPEC-20261221-KANBAN-PROJECTS-SUPERCARDS-AND-INBOX.md
-- 100% Retrocompativel (IF NOT EXISTS) | RLS Multi-Tenant Estrito por store_id
-- ==============================================================================

-- 1. Tabela multi-tenant de Projetos do Workspace (estilo Taskapp + Trello Boards)
CREATE TABLE IF NOT EXISTS public.workspace_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  color_token TEXT NOT NULL DEFAULT 'primary',
  icon TEXT NOT NULL DEFAULT 'folder',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'archived')),
  cover_image_url TEXT,
  start_date TIMESTAMPTZ,
  due_date TIMESTAMPTZ,
  owner_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  member_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  customer_id UUID REFERENCES public.customers_crm(id) ON DELETE SET NULL,
  crm_lead_id UUID REFERENCES public.leads_crm(id) ON DELETE SET NULL,
  linked_travel_project_id UUID,
  linked_copilot_project_id UUID,
  linked_studio_project_id UUID,
  sort_order INTEGER NOT NULL DEFAULT 0,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_projects_store_status
  ON public.workspace_projects (store_id, status, sort_order, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspace_projects_member_ids_gin
  ON public.workspace_projects USING GIN (member_ids);

ALTER TABLE public.workspace_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_projects FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_members_manage_workspace_projects" ON public.workspace_projects;
CREATE POLICY "store_members_manage_workspace_projects"
  ON public.workspace_projects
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

-- 2. Catalogo de Etiquetas (Labels) com Cor Semantica por Loja
CREATE TABLE IF NOT EXISTS public.workspace_task_labels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color_token TEXT NOT NULL DEFAULT 'primary',
  pattern TEXT NOT NULL DEFAULT 'none',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, name)
);

CREATE INDEX IF NOT EXISTS idx_workspace_task_labels_store
  ON public.workspace_task_labels (store_id, sort_order, name);

ALTER TABLE public.workspace_task_labels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_task_labels FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_members_manage_workspace_task_labels" ON public.workspace_task_labels;
CREATE POLICY "store_members_manage_workspace_task_labels"
  ON public.workspace_task_labels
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

-- 3. Expansao retrocompativel de public.workspace_tasks
ALTER TABLE public.workspace_tasks
  ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.workspace_projects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS start_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS watcher_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS label_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS card_cover JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS location JSONB,
  ADD COLUMN IF NOT EXISTS is_template BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS inbox_status TEXT NOT NULL DEFAULT 'board' CHECK (inbox_status IN ('inbox', 'board', 'dismissed')),
  ADD COLUMN IF NOT EXISTS source_channel TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS source_email_thread_id UUID,
  ADD COLUMN IF NOT EXISTS source_form_submission_id UUID;

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_store_project
  ON public.workspace_tasks (store_id, project_id, sort_order)
  WHERE project_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_store_inbox
  ON public.workspace_tasks (store_id, inbox_status, created_at DESC)
  WHERE inbox_status = 'inbox';

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_label_ids_gin
  ON public.workspace_tasks USING GIN (label_ids);

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_watcher_ids_gin
  ON public.workspace_tasks USING GIN (watcher_ids);

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_templates
  ON public.workspace_tasks (store_id, is_template, created_at DESC)
  WHERE is_template = true AND status <> 'archived';

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_tasks_unique_email_thread
  ON public.workspace_tasks (store_id, source_email_thread_id)
  WHERE source_email_thread_id IS NOT NULL AND status <> 'archived';

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_tasks_unique_form_submission
  ON public.workspace_tasks (store_id, source_form_submission_id)
  WHERE source_form_submission_id IS NOT NULL AND status <> 'archived';

-- 4. Expansao retrocompativel de public.workspace_task_checklists (Multiplos Checklists Nomeados)
ALTER TABLE public.workspace_task_checklists
  ADD COLUMN IF NOT EXISTS group_name TEXT NOT NULL DEFAULT 'Checklist';

CREATE INDEX IF NOT EXISTS idx_workspace_task_checklists_task_group
  ON public.workspace_task_checklists (task_id, group_name, sort_order);

-- 5. Vinculo opcional em corporate_email_threads para rastrear tarefa criada a partir do e-mail
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'corporate_email_threads'
  ) THEN
    ALTER TABLE public.corporate_email_threads
      ADD COLUMN IF NOT EXISTS task_id UUID REFERENCES public.workspace_tasks(id) ON DELETE SET NULL;

    CREATE INDEX IF NOT EXISTS idx_corporate_email_threads_store_task
      ON public.corporate_email_threads (store_id, task_id)
      WHERE task_id IS NOT NULL;
  END IF;
END $$;

-- 6. Tabela multi-tenant de dispensas do Inbox Contextualizado (sem apagar e-mail nem lead original)
CREATE TABLE IF NOT EXISTS public.workspace_inbox_dismissals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('email', 'form', 'draft')),
  source_id UUID NOT NULL,
  dismissed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, kind, source_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_inbox_dismissals_store
  ON public.workspace_inbox_dismissals (store_id, kind, created_at DESC);

ALTER TABLE public.workspace_inbox_dismissals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_inbox_dismissals FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_members_manage_workspace_inbox_dismissals" ON public.workspace_inbox_dismissals;
CREATE POLICY "store_members_manage_workspace_inbox_dismissals"
  ON public.workspace_inbox_dismissals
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

-- 7. Roteamento nativo de formularios de captura (CRM Lead, Inbox de Tarefas ou Ambos)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'lead_forms'
  ) THEN
    ALTER TABLE public.lead_forms
      ADD COLUMN IF NOT EXISTS routing_target TEXT NOT NULL DEFAULT 'crm_lead';

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.lead_forms'::regclass
        AND conname = 'lead_forms_routing_target_check'
    ) THEN
      ALTER TABLE public.lead_forms
        ADD CONSTRAINT lead_forms_routing_target_check
        CHECK (routing_target IN ('crm_lead', 'task_inbox', 'both'));
    END IF;
  END IF;
END $$;

-- 8. Triggers automaticos de updated_at em workspace_projects e workspace_task_labels
CREATE OR REPLACE FUNCTION public.waesy_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_workspace_projects_touch_updated_at ON public.workspace_projects;
CREATE TRIGGER trg_workspace_projects_touch_updated_at
  BEFORE UPDATE ON public.workspace_projects
  FOR EACH ROW EXECUTE FUNCTION public.waesy_touch_updated_at();

DROP TRIGGER IF EXISTS trg_workspace_task_labels_touch_updated_at ON public.workspace_task_labels;
CREATE TRIGGER trg_workspace_task_labels_touch_updated_at
  BEFORE UPDATE ON public.workspace_task_labels
  FOR EACH ROW EXECUTE FUNCTION public.waesy_touch_updated_at();

-- 9. Pontes opcionais nao-destrutivas com travel_projects, copilot_projects e studio_projects
DO $$
BEGIN
  ALTER TABLE public.workspace_projects
    ADD COLUMN IF NOT EXISTS linked_travel_project_id UUID,
    ADD COLUMN IF NOT EXISTS linked_copilot_project_id UUID,
    ADD COLUMN IF NOT EXISTS linked_studio_project_id UUID;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'travel_projects')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workspace_projects_linked_travel_project_fkey') THEN
    ALTER TABLE public.workspace_projects
      ADD CONSTRAINT workspace_projects_linked_travel_project_fkey
      FOREIGN KEY (linked_travel_project_id) REFERENCES public.travel_projects(id) ON DELETE SET NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'copilot_projects')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workspace_projects_linked_copilot_project_fkey') THEN
    ALTER TABLE public.workspace_projects
      ADD CONSTRAINT workspace_projects_linked_copilot_project_fkey
      FOREIGN KEY (linked_copilot_project_id) REFERENCES public.copilot_projects(id) ON DELETE SET NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'studio_projects')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workspace_projects_linked_studio_project_fkey') THEN
    ALTER TABLE public.workspace_projects
      ADD CONSTRAINT workspace_projects_linked_studio_project_fkey
      FOREIGN KEY (linked_studio_project_id) REFERENCES public.studio_projects(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 10. Backfill SQL idempotente (Anti-Perda de Dados antes de desativacao de fallbacks)
DO $$
BEGIN
  -- 10.1 Backfill de projetos salvos em stores.settings.workspace_projects_fallback
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'stores') THEN
    INSERT INTO public.workspace_projects (
      id, store_id, name, description, color_token, icon, status, start_date, due_date, member_ids, created_at, updated_at
    )
    SELECT
      CASE WHEN (p->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           THEN (p->>'id')::uuid ELSE gen_random_uuid() END,
      s.id,
      COALESCE(NULLIF(TRIM(p->>'name'), ''), 'Projeto Migrado'),
      NULLIF(p->>'description', ''),
      COALESCE(NULLIF(p->>'color_token', ''), 'primary'),
      COALESCE(NULLIF(p->>'icon', ''), 'folder'),
      CASE WHEN (p->>'status') IN ('active', 'paused', 'completed', 'archived') THEN (p->>'status') ELSE 'active' END,
      CASE WHEN (p->>'start_date') IS NOT NULL AND (p->>'start_date') <> '' THEN (p->>'start_date')::timestamptz ELSE NULL END,
      CASE WHEN (p->>'due_date') IS NOT NULL AND (p->>'due_date') <> '' THEN (p->>'due_date')::timestamptz ELSE NULL END,
      COALESCE(
        ARRAY(
          SELECT elem::uuid
          FROM jsonb_array_elements_text(COALESCE(p->'member_ids', '[]'::jsonb)) AS elem
          WHERE elem ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        ),
        '{}'::uuid[]
      ),
      COALESCE(NULLIF(p->>'created_at', '')::timestamptz, now()),
      COALESCE(NULLIF(p->>'updated_at', '')::timestamptz, now())
    FROM public.stores s,
         LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(s.settings->'workspace_projects_fallback') = 'array'
                THEN s.settings->'workspace_projects_fallback' ELSE '[]'::jsonb END
         ) AS p
    ON CONFLICT (id) DO NOTHING;

    -- 10.2 Backfill de etiquetas salvas em stores.settings.workspace_task_labels_fallback
    INSERT INTO public.workspace_task_labels (store_id, name, color_token, pattern, sort_order)
    SELECT
      s.id,
      TRIM(l->>'name'),
      COALESCE(NULLIF(l->>'color_token', ''), 'primary'),
      COALESCE(NULLIF(l->>'pattern', ''), 'none'),
      COALESCE((l->>'sort_order')::int, 0)
    FROM public.stores s,
         LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(s.settings->'workspace_task_labels_fallback') = 'array'
                THEN s.settings->'workspace_task_labels_fallback' ELSE '[]'::jsonb END
         ) AS l
    WHERE NULLIF(TRIM(l->>'name'), '') IS NOT NULL
    ON CONFLICT (store_id, name) DO NOTHING;
  END IF;

  -- 10.3 Backfill de metadados gravados em workspace_tasks.custom_fields para colunas nativas
  UPDATE public.workspace_tasks t
  SET
    project_id = COALESCE(
      t.project_id,
      CASE WHEN (t.custom_fields->>'project_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                AND EXISTS (SELECT 1 FROM public.workspace_projects wp WHERE wp.id = (t.custom_fields->>'project_id')::uuid)
           THEN (t.custom_fields->>'project_id')::uuid ELSE NULL END
    ),
    start_date = COALESCE(
      t.start_date,
      CASE WHEN (t.custom_fields->>'start_date') IS NOT NULL AND (t.custom_fields->>'start_date') <> ''
           THEN (t.custom_fields->>'start_date')::timestamptz ELSE NULL END
    ),
    card_cover = CASE
      WHEN (t.card_cover IS NULL OR t.card_cover = '{}'::jsonb)
           AND jsonb_typeof(t.custom_fields->'card_cover') = 'object'
      THEN t.custom_fields->'card_cover'
      ELSE t.card_cover
    END,
    location = COALESCE(
      t.location,
      CASE WHEN jsonb_typeof(t.custom_fields->'location') = 'object'
           THEN t.custom_fields->'location' ELSE NULL END
    ),
    is_template = t.is_template OR COALESCE((t.custom_fields->>'is_template')::boolean, false),
    inbox_status = CASE
      WHEN t.inbox_status = 'board' AND (t.custom_fields->>'inbox_status') IN ('inbox', 'board', 'dismissed')
      THEN (t.custom_fields->>'inbox_status')
      ELSE t.inbox_status
    END,
    source_channel = CASE
      WHEN t.source_channel = 'manual' AND NULLIF(t.custom_fields->>'source_channel', '') IS NOT NULL
      THEN (t.custom_fields->>'source_channel')
      ELSE t.source_channel
    END,
    source_email_thread_id = COALESCE(
      t.source_email_thread_id,
      CASE WHEN (t.custom_fields->>'source_email_thread_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           THEN (t.custom_fields->>'source_email_thread_id')::uuid ELSE NULL END
    ),
    source_form_submission_id = COALESCE(
      t.source_form_submission_id,
      CASE WHEN (t.custom_fields->>'source_form_submission_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           THEN (t.custom_fields->>'source_form_submission_id')::uuid ELSE NULL END
    ),
    watcher_ids = CASE
      WHEN cardinality(t.watcher_ids) = 0 AND jsonb_typeof(t.custom_fields->'watcher_ids') = 'array'
      THEN COALESCE(
        ARRAY(
          SELECT elem::uuid
          FROM jsonb_array_elements_text(t.custom_fields->'watcher_ids') AS elem
          WHERE elem ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        ),
        '{}'::uuid[]
      )
      ELSE t.watcher_ids
    END,
    label_ids = CASE
      WHEN cardinality(t.label_ids) = 0 AND jsonb_typeof(t.custom_fields->'label_ids') = 'array'
      THEN COALESCE(
        ARRAY(
          SELECT elem::uuid
          FROM jsonb_array_elements_text(t.custom_fields->'label_ids') AS elem
          WHERE elem ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        ),
        '{}'::uuid[]
      )
      ELSE t.label_ids
    END
  WHERE t.custom_fields IS NOT NULL AND t.custom_fields <> '{}'::jsonb;

  -- 10.4 Backfill de prefixos legados "[Grupo]:: Titulo" em workspace_task_checklists para group_name nativo
  UPDATE public.workspace_task_checklists
  SET
    group_name = TRIM((regexp_match(title, '^\[([^\]]+)\]::\s*(.+)$'))[1]),
    title = TRIM((regexp_match(title, '^\[([^\]]+)\]::\s*(.+)$'))[2])
  WHERE title ~ '^\[([^\]]+)\]::\s*(.+)$';
END $$;

-- 11. Grants Zero-Trust (Deny anon, Allow authenticated/service_role sob RLS FORCE) + Reload PostgREST
REVOKE ALL ON public.workspace_projects, public.workspace_task_labels, public.workspace_inbox_dismissals FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_projects, public.workspace_task_labels, public.workspace_inbox_dismissals TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';
