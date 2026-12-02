-- Migration: 20270707000000_attendance_unlimited_concurrency_limits.sql
-- Purpose: Allow NULL ("Ilimitado") and limits up to 10000 on workspace_members.max_concurrent_chats
--          and workspace_members.max_concurrent_tickets, removing the legacy 200 hard cap.
-- Strict retrocompatibility: idempotent ADD COLUMN IF NOT EXISTS + dynamic CHECK drop/recreate.

BEGIN;

ALTER TABLE public.workspace_members
  ADD COLUMN IF NOT EXISTS max_concurrent_chats INTEGER DEFAULT 10,
  ADD COLUMN IF NOT EXISTS max_concurrent_tickets INTEGER DEFAULT 10;

ALTER TABLE public.workspace_members
  ALTER COLUMN max_concurrent_chats DROP NOT NULL,
  ALTER COLUMN max_concurrent_tickets DROP NOT NULL;

DO $$
DECLARE
  v_rec RECORD;
BEGIN
  FOR v_rec IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'workspace_members'
      AND c.contype = 'c'
      AND (
        pg_get_constraintdef(c.oid) ILIKE '%max_concurrent_chats%'
        OR pg_get_constraintdef(c.oid) ILIKE '%max_concurrent_tickets%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.workspace_members DROP CONSTRAINT IF EXISTS %I', v_rec.conname);
  END LOOP;

  ALTER TABLE public.workspace_members
    ADD CONSTRAINT workspace_members_max_concurrent_chats_check
    CHECK (max_concurrent_chats IS NULL OR (max_concurrent_chats >= 1 AND max_concurrent_chats <= 10000));

  ALTER TABLE public.workspace_members
    ADD CONSTRAINT workspace_members_max_concurrent_tickets_check
    CHECK (max_concurrent_tickets IS NULL OR (max_concurrent_tickets >= 1 AND max_concurrent_tickets <= 10000));
END
$$;

COMMENT ON COLUMN public.workspace_members.max_concurrent_chats IS
  'Limite de conversas simultâneas do atendente (1..10000). NULL significa capacidade ilimitada.';
COMMENT ON COLUMN public.workspace_members.max_concurrent_tickets IS
  'Limite de tickets de suporte simultâneos do atendente (1..10000). NULL significa capacidade ilimitada.';

COMMIT;

NOTIFY pgrst, 'reload schema';
