-- ============================================================================
-- Migration: 20271226090000_comandas_numbering_fiscal_print_settings.sql
-- Spec: docs/specs/SPEC-20261226-COMANDAS-NUMERACAO-FISCAL-PRINT-E2E.md
-- Governança: AGENTS.md B.4, B.8, B.31 & Supabase Postgres Best Practices
-- Aditiva, idempotente e segura. NÃO remove colunas nem dados existentes.
-- ============================================================================

-- 1. Evolução completa de public.pos_settings (Numeração, Fiscal, Impressão e Governança)
ALTER TABLE public.pos_settings
  ADD COLUMN IF NOT EXISTS comanda_numbering_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS comanda_numbering_mode TEXT NOT NULL DEFAULT 'sequential',
  ADD COLUMN IF NOT EXISTS comanda_number_min INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS comanda_number_max INTEGER NOT NULL DEFAULT 999,
  ADD COLUMN IF NOT EXISTS comanda_number_prefix TEXT NOT NULL DEFAULT '#',
  ADD COLUMN IF NOT EXISTS comanda_number_padding INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS comanda_next_seq INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS auto_open_comanda_on_checkin BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allow_manual_walkin_comanda BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS require_open_cash_register BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fiscal_emission_mode TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS fiscal_default_doc_type TEXT NOT NULL DEFAULT 'receipt_non_fiscal',
  ADD COLUMN IF NOT EXISTS fiscal_auto_emit_services_nfse BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fiscal_auto_emit_products_nfce BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fiscal_lc116_default TEXT NOT NULL DEFAULT '06.01',
  ADD COLUMN IF NOT EXISTS fiscal_cnae_default TEXT NOT NULL DEFAULT '9602-5/01',
  ADD COLUMN IF NOT EXISTS fiscal_prompt_cpf_on_checkout BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS print_paper_width TEXT NOT NULL DEFAULT '80mm',
  ADD COLUMN IF NOT EXISTS print_auto_on_checkout BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS print_auto_conference_on_open BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS print_professional_copy BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS print_default_copies INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS print_show_store_cnpj BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS print_show_return_reminder BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS print_footer_message TEXT;

DO $$
BEGIN
  ALTER TABLE public.pos_settings
    ADD CONSTRAINT chk_pos_settings_comanda_mode
    CHECK (comanda_numbering_mode IN ('sequential', 'random', 'manual'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.pos_settings
    ADD CONSTRAINT chk_pos_settings_comanda_range
    CHECK (comanda_number_min >= 1 AND comanda_number_max >= comanda_number_min AND comanda_number_padding BETWEEN 1 AND 5);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.pos_settings
    ADD CONSTRAINT chk_pos_settings_fiscal_mode
    CHECK (fiscal_emission_mode IN ('disabled', 'manual', 'auto_on_checkout'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.pos_settings
    ADD CONSTRAINT chk_pos_settings_fiscal_doc_type
    CHECK (fiscal_default_doc_type IN ('none', 'receipt_non_fiscal', 'nfce', 'nfse', 'nfe'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.pos_settings
    ADD CONSTRAINT chk_pos_settings_print_width
    CHECK (print_paper_width IN ('80mm', '58mm', 'a4'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.pos_settings
    ADD CONSTRAINT chk_pos_settings_print_copies
    CHECK (print_default_copies BETWEEN 1 AND 3);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Coluna comanda_number em public.booking_appointments
ALTER TABLE public.booking_appointments
  ADD COLUMN IF NOT EXISTS comanda_number TEXT;

CREATE INDEX IF NOT EXISTS idx_booking_appointments_store_comanda_number
  ON public.booking_appointments (store_id, comanda_number)
  WHERE comanda_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_store_open_comanda
  ON public.orders (store_id, table_identifier)
  WHERE table_identifier IS NOT NULL AND status NOT IN ('paid', 'cancelled', 'refunded');

-- 3. RPC atômica para reservar o próximo número sequencial de comanda sem colisão concorrente
CREATE OR REPLACE FUNCTION public.next_comanda_number(p_store_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_min INTEGER := 1;
  v_max INTEGER := 999;
  v_seq INTEGER := 1;
  v_allocated INTEGER;
BEGIN
  INSERT INTO public.pos_settings (store_id)
  VALUES (p_store_id)
  ON CONFLICT (store_id) DO NOTHING;

  SELECT
    GREATEST(1, COALESCE(comanda_number_min, 1)),
    GREATEST(GREATEST(1, COALESCE(comanda_number_min, 1)), COALESCE(comanda_number_max, 999)),
    GREATEST(1, COALESCE(comanda_next_seq, 1))
  INTO v_min, v_max, v_seq
  FROM public.pos_settings
  WHERE store_id = p_store_id
  FOR UPDATE;

  IF v_seq < v_min OR v_seq > v_max THEN
    v_allocated := v_min;
  ELSE
    v_allocated := v_seq;
  END IF;

  UPDATE public.pos_settings
  SET
    comanda_next_seq = CASE WHEN v_allocated >= v_max THEN v_min ELSE v_allocated + 1 END,
    updated_at = NOW()
  WHERE store_id = p_store_id;

  RETURN v_allocated;
END;
$$;

REVOKE ALL ON FUNCTION public.next_comanda_number(UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.next_comanda_number(UUID) TO authenticated, service_role;

-- 4. Hardening RLS sem vazamento em public.pos_settings
ALTER TABLE public.pos_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_settings FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pos_settings_read_staff" ON public.pos_settings;
CREATE POLICY "pos_settings_read_staff" ON public.pos_settings
  FOR SELECT TO authenticated
  USING (
    public.has_workspace_role(
      store_id,
      ARRAY['owner', 'admin', 'manager', 'professional', 'cashier', 'seller', 'finance']
    )
  );

DROP POLICY IF EXISTS "pos_settings_write_owner" ON public.pos_settings;
CREATE POLICY "pos_settings_write_owner" ON public.pos_settings
  FOR ALL TO authenticated
  USING (
    public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager'])
  )
  WITH CHECK (
    public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager'])
  );

-- 5. Hardening RLS em public.fiscal_events_queue (corrige wm.user_id -> has_workspace_role)
ALTER TABLE public.fiscal_events_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_events_queue FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Store members can view fiscal events" ON public.fiscal_events_queue;
CREATE POLICY "Store members can view fiscal events"
  ON public.fiscal_events_queue FOR SELECT TO authenticated
  USING (
    public.has_workspace_role(
      store_id,
      ARRAY['owner', 'admin', 'manager', 'finance', 'accounting', 'cashier', 'seller']
    )
  );

DROP POLICY IF EXISTS "Store members and system can insert fiscal events" ON public.fiscal_events_queue;
CREATE POLICY "Store members and system can insert fiscal events"
  ON public.fiscal_events_queue FOR INSERT TO authenticated
  WITH CHECK (
    public.has_workspace_role(
      store_id,
      ARRAY['owner', 'admin', 'manager', 'finance', 'cashier', 'seller', 'professional']
    )
  );

DROP POLICY IF EXISTS "Store members can update fiscal events" ON public.fiscal_events_queue;
CREATE POLICY "Store members can update fiscal events"
  ON public.fiscal_events_queue FOR UPDATE TO authenticated
  USING (
    public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'finance'])
  )
  WITH CHECK (
    public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'finance'])
  );

REVOKE ALL ON public.fiscal_events_queue FROM anon;
REVOKE DELETE ON public.fiscal_events_queue FROM anon, authenticated;
