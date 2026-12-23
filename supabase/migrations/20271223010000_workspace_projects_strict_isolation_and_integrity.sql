-- ============================================================================
-- MIGRATION: 20271223010000_workspace_projects_strict_isolation_and_integrity.sql
-- SPEC: docs/specs/SPEC-20261223-PROJECTS-TASKS-STRICT-ISOLATION.md
-- OBJETIVO:
--   1. FK + índice em workspace_project_messages.linked_task_id -> workspace_tasks(id)
--   2. Índice parcial para tarefas avulsas (project_id IS NULL)
--   3. Trigger de consistência multi-tenant (project_id.store_id = child.store_id)
--   4. FORCE ROW LEVEL SECURITY + REVOKE anon + GRANTS explícitos + (SELECT auth.uid())
--   5. Backfill idempotente entre workspace_projects.member_ids / owner_profile_id
--      e public.workspace_project_members
-- ============================================================================

BEGIN;

-- 1. FK e índice em workspace_project_messages.linked_task_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'workspace_project_messages'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'workspace_tasks'
  ) THEN
    -- Higieniza referências órfãs antes da FK
    UPDATE public.workspace_project_messages m
    SET linked_task_id = NULL
    WHERE m.linked_task_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.workspace_tasks t WHERE t.id = m.linked_task_id
      );

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'workspace_project_messages_linked_task_id_fkey'
    ) THEN
      ALTER TABLE public.workspace_project_messages
        ADD CONSTRAINT workspace_project_messages_linked_task_id_fkey
        FOREIGN KEY (linked_task_id) REFERENCES public.workspace_tasks(id) ON DELETE SET NULL;
    END IF;

    CREATE INDEX IF NOT EXISTS idx_workspace_project_messages_linked_task
      ON public.workspace_project_messages (linked_task_id)
      WHERE linked_task_id IS NOT NULL;
  END IF;
END $$;

-- 2. Índice parcial para listagem rápida de tarefas avulsas (sem projeto)
CREATE INDEX IF NOT EXISTS idx_workspace_tasks_standalone
  ON public.workspace_tasks (store_id, status, due_date)
  WHERE project_id IS NULL;

-- 3. Trigger de consistência multi-tenant entre store_id e project_id
CREATE OR REPLACE FUNCTION public.enforce_workspace_project_child_store_match()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_project_store_id UUID;
BEGIN
  SELECT wp.store_id INTO v_project_store_id
  FROM public.workspace_projects wp
  WHERE wp.id = NEW.project_id;

  IF v_project_store_id IS NULL THEN
    RAISE EXCEPTION 'Projeto (%) não encontrado.', NEW.project_id;
  END IF;

  IF v_project_store_id IS DISTINCT FROM NEW.store_id THEN
    RAISE EXCEPTION 'Violação multi-tenant: project_id (%) pertence a outro store_id.', NEW.project_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_project_members_store_match ON public.workspace_project_members;
CREATE TRIGGER trg_project_members_store_match
  BEFORE INSERT OR UPDATE ON public.workspace_project_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_workspace_project_child_store_match();

DROP TRIGGER IF EXISTS trg_project_budget_store_match ON public.workspace_project_budget_entries;
CREATE TRIGGER trg_project_budget_store_match
  BEFORE INSERT OR UPDATE ON public.workspace_project_budget_entries
  FOR EACH ROW EXECUTE FUNCTION public.enforce_workspace_project_child_store_match();

DROP TRIGGER IF EXISTS trg_project_messages_store_match ON public.workspace_project_messages;
CREATE TRIGGER trg_project_messages_store_match
  BEFORE INSERT OR UPDATE ON public.workspace_project_messages
  FOR EACH ROW EXECUTE FUNCTION public.enforce_workspace_project_child_store_match();

-- 4. RLS FORCE + REVOKE anon + policies com (SELECT auth.uid())
ALTER TABLE public.workspace_project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_project_members FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Store staff manage project members" ON public.workspace_project_members;
CREATE POLICY "Store staff manage project members"
  ON public.workspace_project_members
  FOR ALL TO authenticated
  USING (
    store_id IN (SELECT wm.store_id FROM public.workspace_members wm WHERE wm.profile_id = (SELECT auth.uid()))
    OR public.is_platform_admin()
  )
  WITH CHECK (
    store_id IN (
      SELECT wm.store_id
      FROM public.workspace_members wm
      WHERE wm.profile_id = (SELECT auth.uid())
        AND wm.role IN ('owner', 'admin', 'manager')
    )
    OR public.is_platform_admin()
  );

ALTER TABLE public.workspace_project_budget_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_project_budget_entries FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Store finance manage project budget" ON public.workspace_project_budget_entries;
CREATE POLICY "Store finance manage project budget"
  ON public.workspace_project_budget_entries
  FOR ALL TO authenticated
  USING (
    store_id IN (SELECT wm.store_id FROM public.workspace_members wm WHERE wm.profile_id = (SELECT auth.uid()))
    OR public.is_platform_admin()
  )
  WITH CHECK (
    store_id IN (
      SELECT wm.store_id
      FROM public.workspace_members wm
      WHERE wm.profile_id = (SELECT auth.uid())
        AND wm.role IN ('owner', 'admin', 'manager', 'finance')
    )
    OR public.is_platform_admin()
  );

ALTER TABLE public.workspace_project_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_project_messages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Store staff access project messages" ON public.workspace_project_messages;
CREATE POLICY "Store staff access project messages"
  ON public.workspace_project_messages
  FOR ALL TO authenticated
  USING (
    store_id IN (SELECT wm.store_id FROM public.workspace_members wm WHERE wm.profile_id = (SELECT auth.uid()))
    OR public.is_platform_admin()
  )
  WITH CHECK (
    author_profile_id = (SELECT auth.uid())
    AND (
      store_id IN (SELECT wm.store_id FROM public.workspace_members wm WHERE wm.profile_id = (SELECT auth.uid()))
      OR public.is_platform_admin()
    )
  );

REVOKE ALL ON public.workspace_project_members, public.workspace_project_budget_entries, public.workspace_project_messages FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_project_members, public.workspace_project_budget_entries, public.workspace_project_messages TO authenticated, service_role;

-- 5. Backfill idempotente: sincroniza owner_profile_id e member_ids -> workspace_project_members
INSERT INTO public.workspace_project_members (store_id, project_id, profile_id, role, allocation_pct)
SELECT wp.store_id, wp.id, wp.owner_profile_id, 'owner', 100
FROM public.workspace_projects wp
WHERE wp.owner_profile_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = wp.owner_profile_id)
ON CONFLICT (project_id, profile_id) DO NOTHING;

INSERT INTO public.workspace_project_members (store_id, project_id, profile_id, role, allocation_pct)
SELECT wp.store_id, wp.id, mid.profile_id,
       CASE WHEN mid.profile_id = wp.owner_profile_id THEN 'owner' ELSE 'member' END,
       100
FROM public.workspace_projects wp,
     LATERAL unnest(COALESCE(wp.member_ids, '{}'::uuid[])) AS mid(profile_id)
WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = mid.profile_id)
ON CONFLICT (project_id, profile_id) DO NOTHING;

COMMIT;

NOTIFY pgrst, 'reload schema';
