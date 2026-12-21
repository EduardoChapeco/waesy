-- ============================================================================
-- MIGRATION: 20270826000000_workspace_projects_enterprise_hub.sql
-- PURPOSE:
--   1. Extend public.workspace_projects with project_type, visibility,
--      budget_cents, and chat_channel_id.
--   2. Create public.workspace_project_members (RBAC per project).
--   3. Create public.workspace_project_budget_entries (investment, expense,
--      revenue in integer cents).
--   4. Create public.workspace_project_messages (internal project chat with
--      linked_task_id for message-to-task/ticket conversion).
--   5. Strict multi-tenant RLS (deny-by-default).
-- ============================================================================

BEGIN;

ALTER TABLE public.workspace_projects
  ADD COLUMN IF NOT EXISTS project_type TEXT NOT NULL DEFAULT 'internal'
    CHECK (project_type IN ('internal', 'kanban', 'scrum', 'tickets', 'campaign', 'client_delivery')),
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'store'
    CHECK (visibility IN ('store', 'private')),
  ADD COLUMN IF NOT EXISTS budget_cents BIGINT NOT NULL DEFAULT 0 CHECK (budget_cents >= 0),
  ADD COLUMN IF NOT EXISTS chat_channel_id UUID;

CREATE TABLE IF NOT EXISTS public.workspace_project_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.workspace_projects(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'manager', 'member', 'viewer')),
  allocation_pct INTEGER NOT NULL DEFAULT 100 CHECK (allocation_pct >= 0 AND allocation_pct <= 100),
  added_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_project_members_store_project
  ON public.workspace_project_members (store_id, project_id);

ALTER TABLE public.workspace_project_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Store staff manage project members" ON public.workspace_project_members;
CREATE POLICY "Store staff manage project members"
  ON public.workspace_project_members
  FOR ALL TO authenticated
  USING (
    store_id IN (SELECT wm.store_id FROM public.workspace_members wm WHERE wm.profile_id = auth.uid())
    OR public.is_platform_admin()
  )
  WITH CHECK (
    store_id IN (
      SELECT wm.store_id
      FROM public.workspace_members wm
      WHERE wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager')
    )
    OR public.is_platform_admin()
  );

CREATE TABLE IF NOT EXISTS public.workspace_project_budget_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.workspace_projects(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('investment', 'expense', 'revenue')),
  category TEXT NOT NULL DEFAULT 'geral',
  description TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  reference_date DATE NOT NULL DEFAULT CURRENT_DATE,
  financial_transaction_id UUID,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_project_budget_store_project
  ON public.workspace_project_budget_entries (store_id, project_id, reference_date DESC);

ALTER TABLE public.workspace_project_budget_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Store finance manage project budget" ON public.workspace_project_budget_entries;
CREATE POLICY "Store finance manage project budget"
  ON public.workspace_project_budget_entries
  FOR ALL TO authenticated
  USING (
    store_id IN (SELECT wm.store_id FROM public.workspace_members wm WHERE wm.profile_id = auth.uid())
    OR public.is_platform_admin()
  )
  WITH CHECK (
    store_id IN (
      SELECT wm.store_id
      FROM public.workspace_members wm
      WHERE wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'finance')
    )
    OR public.is_platform_admin()
  );

CREATE TABLE IF NOT EXISTS public.workspace_project_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.workspace_projects(id) ON DELETE CASCADE,
  author_profile_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  linked_task_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_project_messages_store_project
  ON public.workspace_project_messages (store_id, project_id, created_at DESC);

ALTER TABLE public.workspace_project_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Store staff access project messages" ON public.workspace_project_messages;
CREATE POLICY "Store staff access project messages"
  ON public.workspace_project_messages
  FOR ALL TO authenticated
  USING (
    store_id IN (SELECT wm.store_id FROM public.workspace_members wm WHERE wm.profile_id = auth.uid())
    OR public.is_platform_admin()
  )
  WITH CHECK (
    author_profile_id = auth.uid()
    AND (
      store_id IN (SELECT wm.store_id FROM public.workspace_members wm WHERE wm.profile_id = auth.uid())
      OR public.is_platform_admin()
    )
  );

COMMIT;
