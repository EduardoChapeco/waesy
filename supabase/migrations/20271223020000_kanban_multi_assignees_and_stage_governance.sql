-- Migration: 20271223020000_kanban_multi_assignees_and_stage_governance.sql
-- Purpose: Multi-assignees (assignee_ids UUID[]) and card_cover JSONB across CRM/Kanban tables,
--          backfill from singular columns, GIN indexes, and PostgREST schema reload.
-- Idempotent & Zero-Breakage.

BEGIN;

-- 1. leads_crm: multi-assignees + native card_cover + auto-hide metadata
ALTER TABLE IF EXISTS public.leads_crm
  ADD COLUMN IF NOT EXISTS assignee_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS card_cover JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS stage_entered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_auto_hidden BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;

-- Backfill assignee_ids from singular assigned_to
UPDATE public.leads_crm
SET assignee_ids = ARRAY[assigned_to]
WHERE assigned_to IS NOT NULL
  AND (assignee_ids IS NULL OR cardinality(assignee_ids) = 0);

-- Backfill card_cover from custom_fields->card_cover when empty
UPDATE public.leads_crm
SET card_cover = custom_fields->'card_cover'
WHERE (card_cover IS NULL OR card_cover = '{}'::jsonb)
  AND custom_fields IS NOT NULL
  AND jsonb_typeof(custom_fields->'card_cover') = 'object';

CREATE INDEX IF NOT EXISTS idx_leads_crm_assignee_ids_gin
  ON public.leads_crm USING GIN (assignee_ids);

CREATE INDEX IF NOT EXISTS idx_leads_crm_store_hidden
  ON public.leads_crm (store_id, is_auto_hidden)
  WHERE is_auto_hidden = true;

-- 2. workspace_tasks: auto-hide & stage governance support columns
ALTER TABLE IF EXISTS public.workspace_tasks
  ADD COLUMN IF NOT EXISTS is_auto_hidden BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stage_locked_by_rule BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_store_hidden
  ON public.workspace_tasks (store_id, is_auto_hidden)
  WHERE is_auto_hidden = true;

CREATE INDEX IF NOT EXISTS idx_workspace_tasks_assignee_ids_gin
  ON public.workspace_tasks USING GIN (assignee_ids);

-- 3. travel_quotes: multi-assignees + card_cover
ALTER TABLE IF EXISTS public.travel_quotes
  ADD COLUMN IF NOT EXISTS assignee_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS card_cover JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_travel_quotes_assignee_ids_gin
  ON public.travel_quotes USING GIN (assignee_ids);

-- 4. support_tickets & store_support_tickets: multi-assignees + card_cover
ALTER TABLE IF EXISTS public.support_tickets
  ADD COLUMN IF NOT EXISTS assignee_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS card_cover JSONB NOT NULL DEFAULT '{}'::jsonb;

UPDATE public.support_tickets
SET assignee_ids = ARRAY[assigned_employee_id]
WHERE assigned_employee_id IS NOT NULL
  AND (assignee_ids IS NULL OR cardinality(assignee_ids) = 0);

ALTER TABLE IF EXISTS public.store_support_tickets
  ADD COLUMN IF NOT EXISTS assignee_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS card_cover JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 5. operator_support_tickets: multi-assignees + card_cover
ALTER TABLE IF EXISTS public.operator_support_tickets
  ADD COLUMN IF NOT EXISTS assignee_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS card_cover JSONB NOT NULL DEFAULT '{}'::jsonb;

UPDATE public.operator_support_tickets
SET assignee_ids = ARRAY[assigned_to_profile_id]
WHERE assigned_to_profile_id IS NOT NULL
  AND (assignee_ids IS NULL OR cardinality(assignee_ids) = 0);

-- 6. Helper trigger to keep leads_crm.assignee_ids and assigned_to consistent
CREATE OR REPLACE FUNCTION public.sync_leads_crm_assignees()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.assignee_ids IS NULL THEN
    NEW.assignee_ids := '{}'::uuid[];
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF cardinality(NEW.assignee_ids) = 0 AND NEW.assigned_to IS NOT NULL THEN
      NEW.assignee_ids := ARRAY[NEW.assigned_to];
    ELSIF cardinality(NEW.assignee_ids) > 0 AND NEW.assigned_to IS NULL THEN
      NEW.assigned_to := NEW.assignee_ids[1];
    END IF;
    IF NEW.stage_entered_at IS NULL THEN
      NEW.stage_entered_at := COALESCE(NEW.created_at, now());
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.assignee_ids IS DISTINCT FROM OLD.assignee_ids THEN
      IF cardinality(NEW.assignee_ids) > 0 THEN
        NEW.assigned_to := NEW.assignee_ids[1];
      ELSE
        NEW.assigned_to := NULL;
      END IF;
    ELSIF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
      IF NEW.assigned_to IS NULL THEN
        NEW.assignee_ids := '{}'::uuid[];
      ELSIF NOT (NEW.assigned_to = ANY(NEW.assignee_ids)) THEN
        NEW.assignee_ids := ARRAY[NEW.assigned_to] || NEW.assignee_ids;
      END IF;
    END IF;

    IF NEW.pipeline_stage IS DISTINCT FROM OLD.pipeline_stage
       OR NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.stage_entered_at := now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_leads_crm_assignees ON public.leads_crm;
CREATE TRIGGER trg_sync_leads_crm_assignees
  BEFORE INSERT OR UPDATE ON public.leads_crm
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_leads_crm_assignees();

NOTIFY pgrst, 'reload schema';

COMMIT;
