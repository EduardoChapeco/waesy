-- Migration: 20270702000000_enterprise_multilevel_routing_schedules_and_sync.sql
-- Purpose: Enterprise 3-level business hours (Company -> Department/Queue -> Attendant),
--          persistent round-robin pointer, separate ticket concurrency cap, attendant shifts,
--          support ticket department routing, and automatic routing/overflow audit trail.
-- Strict retrocompatibility: IF NOT EXISTS everywhere; targets public.workspace_members (never store_members view).

BEGIN;

-- 1. Extend public.chat_departments (Level 2: Queue/Sector Schedule, Fallback & Round-Robin Pointer)
ALTER TABLE public.chat_departments
  ADD COLUMN IF NOT EXISTS inherit_company_schedule BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS schedule_shifts JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS idle_overflow_minutes INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS ai_off_hours_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS fallback_sector_slug TEXT,
  ADD COLUMN IF NOT EXISTS last_assigned_agent_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS schedule_timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo';

-- Ensure routing_mode CHECK accepts both 'least_busy' (legacy) and 'least_load' (canonical)
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  SELECT c.conname INTO v_conname
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'chat_departments'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%routing_mode%';

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.chat_departments DROP CONSTRAINT %I', v_conname);
  END IF;

  ALTER TABLE public.chat_departments
    ADD CONSTRAINT chat_departments_routing_mode_check
    CHECK (routing_mode IN ('ai_sdr_first', 'round_robin', 'least_busy', 'least_load', 'manual_queue'));
END
$$;

CREATE INDEX IF NOT EXISTS idx_chat_departments_store_active_routing
  ON public.chat_departments (store_id, is_active, slug);

-- 2. Extend public.workspace_members (Level 3: Attendant Shifts & Ticket Concurrency Cap)
ALTER TABLE public.workspace_members
  ADD COLUMN IF NOT EXISTS max_concurrent_tickets INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS attendance_schedule JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS attendance_presence_updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'workspace_members_max_concurrent_tickets_check'
  ) THEN
    ALTER TABLE public.workspace_members
      ADD CONSTRAINT workspace_members_max_concurrent_tickets_check
      CHECK (max_concurrent_tickets BETWEEN 1 AND 200);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_workspace_members_store_routing
  ON public.workspace_members (store_id, is_attendance_agent, attendance_presence)
  WHERE is_active = true;

-- 3. Extend public.operator_support_tickets (Sector/Queue routing + Idle overflow tracking)
ALTER TABLE public.operator_support_tickets
  ADD COLUMN IF NOT EXISTS department_slug TEXT,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_operator_support_tickets_routing
  ON public.operator_support_tickets (store_id, status, assigned_to_profile_id, department_slug);

CREATE INDEX IF NOT EXISTS idx_operator_support_tickets_thread
  ON public.operator_support_tickets (store_id, thread_id)
  WHERE thread_id IS NOT NULL;

-- 4. Routing & Overflow Audit Log (chat_threads + support_tickets)
CREATE TABLE IF NOT EXISTS public.chat_thread_routing_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('chat_thread', 'support_ticket')),
  entity_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'auto_assigned',
      'idle_overflow',
      'offline_overflow',
      'after_hours_ai',
      'after_hours_task',
      'fallback_sector',
      'manual_transfer',
      'sla_escalation'
    )
  ),
  department_slug TEXT,
  from_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_thread_routing_events_store_entity
  ON public.chat_thread_routing_events (store_id, entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_thread_routing_events_store_created
  ON public.chat_thread_routing_events (store_id, created_at DESC);

ALTER TABLE public.chat_thread_routing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_thread_routing_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_thread_routing_events_staff_select ON public.chat_thread_routing_events;
CREATE POLICY chat_thread_routing_events_staff_select
  ON public.chat_thread_routing_events
  FOR SELECT
  TO authenticated
  USING (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.workspace_members wm
      WHERE wm.store_id = chat_thread_routing_events.store_id
        AND wm.profile_id = (SELECT auth.uid())
        AND wm.is_active = true
    )
  );

DROP POLICY IF EXISTS chat_thread_routing_events_staff_insert ON public.chat_thread_routing_events;
CREATE POLICY chat_thread_routing_events_staff_insert
  ON public.chat_thread_routing_events
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.workspace_members wm
      WHERE wm.store_id = chat_thread_routing_events.store_id
        AND wm.profile_id = (SELECT auth.uid())
        AND wm.is_active = true
    )
  );

DROP POLICY IF EXISTS chat_thread_routing_events_service_all ON public.chat_thread_routing_events;
CREATE POLICY chat_thread_routing_events_service_all
  ON public.chat_thread_routing_events
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

COMMIT;

NOTIFY pgrst, 'reload schema';
