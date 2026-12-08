-- Migration: 20270724000000_financial_accounts_and_trip_payment_splits_e2e.sql
-- Descrição: Contas financeiras pré-configuradas da agência (store_financial_accounts),
-- rateio de pagamentos por pagador/casal/pax (travel_trip_payment_splits) e colunas
-- de conciliação contábil Agência x Operadora.

-- 1. Catálogo de Contas Financeiras / Caixas / Bancos / Meios Pré-Configurados por Loja
CREATE TABLE IF NOT EXISTS public.store_financial_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'bank_account'
    CHECK (account_type IN (
      'cash_drawer',
      'bank_account',
      'pix_account',
      'card_machine',
      'operator_direct',
      'operator_billed'
    )),
  custody_holder TEXT NOT NULL DEFAULT 'agency'
    CHECK (custody_holder IN ('agency', 'operator')),
  settlement_channel TEXT NOT NULL DEFAULT 'pix'
    CHECK (settlement_channel IN (
      'dinheiro',
      'pix',
      'cartao_credito',
      'cartao_debito',
      'transferencia',
      'boleto',
      'faturado'
    )),
  bank_name TEXT,
  agency_number TEXT,
  account_number TEXT,
  pix_key TEXT,
  linked_cash_register_required BOOLEAN NOT NULL DEFAULT FALSE,
  allow_manual_entry BOOLEAN NOT NULL DEFAULT TRUE,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_financial_accounts_store_active
  ON public.store_financial_accounts (store_id, is_active, account_type);

ALTER TABLE public.store_financial_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_financial_accounts_staff_select" ON public.store_financial_accounts;
CREATE POLICY "store_financial_accounts_staff_select"
  ON public.store_financial_accounts FOR SELECT TO authenticated
  USING (is_store_staff(store_id));

DROP POLICY IF EXISTS "store_financial_accounts_finance_write" ON public.store_financial_accounts;
CREATE POLICY "store_financial_accounts_finance_write"
  ON public.store_financial_accounts FOR ALL TO authenticated
  USING (is_store_staff(store_id))
  WITH CHECK (is_store_staff(store_id));

-- 2. Rateio de Pagamentos por Pagador / Casal / Pax em Viagens
CREATE TABLE IF NOT EXISTS public.travel_trip_payment_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL REFERENCES public.tourism_trips(id) ON DELETE CASCADE,
  financial_account_id UUID REFERENCES public.store_financial_accounts(id) ON DELETE SET NULL,
  payer_name TEXT NOT NULL,
  payer_document TEXT,
  pax_group_label TEXT,
  passenger_names JSONB NOT NULL DEFAULT '[]'::jsonb,
  payment_method TEXT NOT NULL DEFAULT 'pix'
    CHECK (payment_method IN (
      'dinheiro',
      'pix',
      'cartao_credito',
      'cartao_debito',
      'transferencia',
      'boleto_agencia',
      'boleto_operadora',
      'faturado',
      'credito_operadora',
      'outro'
    )),
  custody_holder TEXT NOT NULL DEFAULT 'agency'
    CHECK (custody_holder IN ('agency', 'operator')),
  amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  installments_count INTEGER NOT NULL DEFAULT 1 CHECK (installments_count >= 1 AND installments_count <= 48),
  due_date DATE,
  paid_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'billed', 'overdue', 'cancelled')),
  boleto_barcode TEXT,
  receipt_reference TEXT,
  cash_register_id UUID REFERENCES public.cash_registers(id) ON DELETE SET NULL,
  cash_register_entry_id UUID,
  financial_transaction_id UUID,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_travel_trip_payment_splits_trip
  ON public.travel_trip_payment_splits (store_id, trip_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_travel_trip_payment_splits_account
  ON public.travel_trip_payment_splits (store_id, financial_account_id);

ALTER TABLE public.travel_trip_payment_splits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "travel_trip_payment_splits_staff_all" ON public.travel_trip_payment_splits;
CREATE POLICY "travel_trip_payment_splits_staff_all"
  ON public.travel_trip_payment_splits FOR ALL TO authenticated
  USING (is_store_staff(store_id))
  WITH CHECK (is_store_staff(store_id));

-- 3. Vínculo de Conta Financeira nas tabelas de Caixa, DRE e Contas a Pagar
ALTER TABLE public.cash_register_entries
  ADD COLUMN IF NOT EXISTS financial_account_id UUID REFERENCES public.store_financial_accounts(id) ON DELETE SET NULL;

ALTER TABLE public.financial_transactions
  ADD COLUMN IF NOT EXISTS financial_account_id UUID REFERENCES public.store_financial_accounts(id) ON DELETE SET NULL;

ALTER TABLE public.financial_obligations
  ADD COLUMN IF NOT EXISTS financial_account_id UUID REFERENCES public.store_financial_accounts(id) ON DELETE SET NULL;

-- 4. Colunas de Conciliação Agência x Operadora na Ficha Financeira Soberana
ALTER TABLE public.travel_sale_financial_sheets
  ADD COLUMN IF NOT EXISTS collected_by_agency_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS collected_by_operator_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS billed_to_agency_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS operator_payable_cents BIGINT NOT NULL DEFAULT 0;
