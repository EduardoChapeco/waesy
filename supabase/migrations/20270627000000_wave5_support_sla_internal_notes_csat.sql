-- Wave 5: Suporte Avançado — SLA Pausável, Notas Internas, Vínculo Bilateral Ticket <-> Tarefa e CSAT
-- Idempotente e retrocompatível

ALTER TABLE public.operator_support_tickets
  ADD COLUMN IF NOT EXISTS sla_paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sla_paused_total_seconds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS csat_score SMALLINT CHECK (csat_score BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS csat_comment TEXT,
  ADD COLUMN IF NOT EXISTS csat_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS linked_task_id UUID REFERENCES public.workspace_tasks(id) ON DELETE SET NULL;

ALTER TABLE public.operator_support_messages
  ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_operator_support_tickets_linked_task
  ON public.operator_support_tickets(linked_task_id)
  WHERE linked_task_id IS NOT NULL;
