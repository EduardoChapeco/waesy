-- ==============================================================================
-- MIGRATION: GROUP TOUR MULTI-TENDERS, CLOSING AUDIT & COST OBLIGATIONS
-- Spec: docs/specs/SPEC-20261216-EXCURSOES-PAGAMENTO-MULTIFORMA.md
-- ==============================================================================

-- 1. Tabela de formas de pagamento múltiplas por reserva de poltrona (Onda 2)
CREATE TABLE IF NOT EXISTS public.group_tour_reservation_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  tour_id UUID NOT NULL REFERENCES public.tourism_experiences(id) ON DELETE CASCADE,
  reservation_id UUID NOT NULL REFERENCES public.group_tour_seat_reservations(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (
    method IN (
      'cash',
      'pix',
      'debit',
      'credit',
      'transfer',
      'boleto',
      'carne',
      'voucher_credit',
      'operator_billed',
      'other'
    )
  ),
  status TEXT NOT NULL DEFAULT 'paid' CHECK (
    status IN ('paid', 'pending', 'billed', 'cancelled', 'refunded')
  ),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  installments INTEGER NOT NULL DEFAULT 1 CHECK (installments BETWEEN 1 AND 48),
  due_date DATE DEFAULT NULL,
  financial_account_id UUID REFERENCES public.store_financial_accounts(id) ON DELETE SET NULL,
  payer_name TEXT DEFAULT NULL,
  payer_document TEXT DEFAULT NULL,
  external_ref TEXT DEFAULT NULL,
  tour_cash_entry_id UUID DEFAULT NULL,
  central_cash_entry_id UUID DEFAULT NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_tour_res_payments_res
  ON public.group_tour_reservation_payments (reservation_id);

CREATE INDEX IF NOT EXISTS idx_group_tour_res_payments_tour_status
  ON public.group_tour_reservation_payments (store_id, tour_id, status);

ALTER TABLE public.group_tour_reservation_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_tour_reservation_payments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "group_tour_res_payments_select_scoped" ON public.group_tour_reservation_payments;
CREATE POLICY "group_tour_res_payments_select_scoped"
  ON public.group_tour_reservation_payments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.group_tour_seat_reservations r
      WHERE r.id = group_tour_reservation_payments.reservation_id
        AND (r.customer_profile_id = auth.uid() OR r.seller_profile_id = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = group_tour_reservation_payments.store_id
        AND wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'finance', 'superadmin', 'platform_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'superadmin', 'platform_admin')
    )
  );

REVOKE INSERT, UPDATE, DELETE ON public.group_tour_reservation_payments FROM anon, authenticated;

-- 2. Trilha de auditoria para reabertura/reconsolidação de fechamento mensal (Onda 6)
ALTER TABLE public.group_tour_monthly_closings
  ADD COLUMN IF NOT EXISTS reopen_reason TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS reopened_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS reopened_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reopen_count INTEGER NOT NULL DEFAULT 0;

-- 3. Vínculo de custos da excursão com Contas a Pagar (financial_obligations) (Onda 6)
ALTER TABLE public.group_tour_costs
  ADD COLUMN IF NOT EXISTS financial_obligation_id UUID REFERENCES public.financial_obligations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS due_date DATE DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS supplier_name TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_group_tour_costs_obligation
  ON public.group_tour_costs (financial_obligation_id)
  WHERE financial_obligation_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';
