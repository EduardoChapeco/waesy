-- Migration: 20270820000000_finance_cash_commissions_hardening.sql
-- Hardening P0 (M2-02, M2-03, M2-04):
-- 1. Adiciona paid_at e relaxa order_id opcional em public.commissions.
-- 2. Revoga EXECUTE público das RPCs SECURITY DEFINER de Caixa/PDV e corrige sinal de saídas em close_cash_register.

ALTER TABLE public.commissions
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ DEFAULT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'commissions' AND column_name = 'order_id' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE public.commissions ALTER COLUMN order_id DROP NOT NULL;
  END IF;
END $$;

-- Corrige close_cash_register para garantir sinal negativo em saídas/estornos ('out', 'refund')
-- e aplica SET search_path = public, pg_temp + REVOKE público.
CREATE OR REPLACE FUNCTION public.close_cash_register(
  p_register_id UUID,
  p_closing_balance_cents BIGINT,
  p_closed_by UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_reg RECORD;
  v_entries_sum BIGINT := 0;
  v_expected_cents BIGINT := 0;
  v_diff_cents BIGINT := 0;
BEGIN
  SELECT * INTO v_reg
  FROM public.cash_registers
  WHERE id = p_register_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CASH_REGISTER_NOT_FOUND';
  END IF;

  IF v_reg.status <> 'open' THEN
    RAISE EXCEPTION 'CASH_REGISTER_ALREADY_CLOSED';
  END IF;

  SELECT COALESCE(SUM(
    CASE
      WHEN entry_type IN ('out', 'refund') AND amount_cents > 0 THEN -amount_cents
      ELSE amount_cents
    END
  ), 0)
  INTO v_entries_sum
  FROM public.cash_register_entries
  WHERE cash_register_id = p_register_id;

  v_expected_cents := COALESCE(v_reg.opening_balance_cents, 0) + v_entries_sum;
  v_diff_cents := COALESCE(p_closing_balance_cents, 0) - v_expected_cents;

  UPDATE public.cash_registers
  SET
    status = 'closed',
    closing_balance_cents = p_closing_balance_cents,
    expected_balance_cents = v_expected_cents,
    difference_cents = v_diff_cents,
    closed_by = p_closed_by,
    closed_at = now(),
    notes = COALESCE(p_notes, notes),
    updated_at = now()
  WHERE id = p_register_id;

  RETURN jsonb_build_object(
    'id', p_register_id,
    'expected_balance_cents', v_expected_cents,
    'closing_balance_cents', p_closing_balance_cents,
    'difference_cents', v_diff_cents,
    'status', 'closed'
  );
END;
$$;

-- Revoga execução direta por PUBLIC/anon/authenticated em RPCs financeiras SECURITY DEFINER
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'record_cash_entry_atomic',
        'process_pos_sale_transaction',
        'close_cash_register'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
