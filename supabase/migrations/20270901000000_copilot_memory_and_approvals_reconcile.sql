-- Reconciliação incremental e não-destrutiva do Copilot:
-- 1) Permite gravar memória semântica sem chave de embedding ativa (degradação lexical honesta).
-- 2) Reconcilia as colunas/status de public.copilot_action_approvals entre as migrations
--    20261007132000_copilot_action_approvals.sql e
--    20270806000100_tourism_pilot_unit_policies_ingestion_dedupe_and_approvals.sql.

ALTER TABLE IF EXISTS public.copilot_semantic_memory
  ALTER COLUMN embedding DROP NOT NULL;

ALTER TABLE IF EXISTS public.copilot_action_approvals
  ADD COLUMN IF NOT EXISTS actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tool_name TEXT,
  ADD COLUMN IF NOT EXISTS action_tier TEXT,
  ADD COLUMN IF NOT EXISTS target_ref TEXT,
  ADD COLUMN IF NOT EXISTS payload_sha256 TEXT,
  ADD COLUMN IF NOT EXISTS decided_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS decision_note TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'copilot_action_approvals'
      AND constraint_name = 'copilot_action_approvals_status_check'
  ) THEN
    ALTER TABLE public.copilot_action_approvals
      DROP CONSTRAINT copilot_action_approvals_status_check;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'copilot_action_approvals'
  ) THEN
    ALTER TABLE public.copilot_action_approvals
      ADD CONSTRAINT copilot_action_approvals_status_check
      CHECK (
        status IN (
          'pending',
          'awaiting_approval',
          'approved',
          'rejected',
          'expired',
          'failed',
          'consumed',
          'uncertain_outcome'
        )
      );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE table_schema = 'public'
      AND table_name = 'copilot_action_approvals'
      AND constraint_name = 'copilot_action_approvals_action_tier_check'
  ) THEN
    ALTER TABLE public.copilot_action_approvals
      DROP CONSTRAINT copilot_action_approvals_action_tier_check;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'copilot_action_approvals'
  ) THEN
    ALTER TABLE public.copilot_action_approvals
      ADD CONSTRAINT copilot_action_approvals_action_tier_check
      CHECK (
        action_tier IS NULL
        OR action_tier IN ('READ', 'DRAFT', 'WRITE', 'EXTERNAL_WRITE', 'FINANCIAL')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_copilot_action_approvals_actor_tool_status
  ON public.copilot_action_approvals(actor_id, tool_name, status, expires_at DESC);
