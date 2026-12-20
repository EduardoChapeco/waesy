-- ============================================================================
-- MIGRATION: 20270824000000_commissions_e2e_ssot_idempotency_and_rls_hardening.sql
-- SPEC: docs/specs/SPEC-20261218-COMMISSIONS-E2E-REMEDIATION.md
-- ESCOPO:
-- 1. Evolucao nao-destrutiva de `public.commissions` (source_type, source_id,
--    idempotency_key, reversed_commission_id, reversal_reason, metadata, status)
-- 2. Escopo multi-tenant de taxa em `public.workspace_members` (`store_commission_rate`)
-- 3. Idempotencia em `public.affiliate_commission_ledger` (order_id + affiliate_user_id)
-- 4. Correcao atomica e hardening Zero-Trust da RPC `public.cancel_order()`
-- 5. Lockdown Zero-Trust de RPCs SECURITY DEFINER de comissoes e RLS cross-tenant
--    (`travel_commission_rules`, `event_ticket_affiliates`, `service_package_commissions`)
-- ============================================================================

-- ── 1. Evolucao nao-destrutiva de public.commissions ────────────────────────

ALTER TABLE public.commissions
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'order',
  ADD COLUMN IF NOT EXISTS source_id UUID,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS reversed_commission_id UUID REFERENCES public.commissions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reversal_reason TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.commissions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.commissions DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  ALTER TABLE public.commissions
    ADD CONSTRAINT commissions_status_check
    CHECK (status IN ('pending', 'available', 'paid', 'reversed', 'cancelled'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.commissions
    ADD CONSTRAINT commissions_source_type_check
    CHECK (source_type IN (
      'order',
      'pdv',
      'booking',
      'service_order',
      'service_package',
      'commercial_invoice',
      'event_ticket',
      'deal',
      'manual_adjustment',
      'reversal'
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_commissions_store_idempotency
  ON public.commissions (store_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_commissions_store_source
  ON public.commissions (store_id, source_type, source_id);

CREATE INDEX IF NOT EXISTS idx_commissions_order_id
  ON public.commissions (order_id)
  WHERE order_id IS NOT NULL;

-- ── 2. Taxa de comissao escopada por tenant em workspace_members ────────────

ALTER TABLE public.workspace_members
  ADD COLUMN IF NOT EXISTS store_commission_rate NUMERIC(5,2)
    CHECK (store_commission_rate IS NULL OR (store_commission_rate >= 0 AND store_commission_rate <= 100));

-- ── 3. Idempotencia estrita em affiliate_commission_ledger ──────────────────

CREATE UNIQUE INDEX IF NOT EXISTS uq_affiliate_commission_ledger_order_affiliate
  ON public.affiliate_commission_ledger (store_id, order_id, affiliate_user_id)
  WHERE order_id IS NOT NULL;

-- ── 4. Correcao atomica da RPC public.cancel_order (FIX SEV-0 COM-01) ───────

CREATE OR REPLACE FUNCTION public.cancel_order(
  p_order_id UUID,
  p_reason TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order RECORD;
  v_item RECORD;
  v_commission RECORD;
  v_aff RECORD;
  v_actor_id UUID;
BEGIN
  v_actor_id := auth.uid();

  -- 1. Obter o pedido com LOCK
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado.';
  END IF;

  IF v_order.status IN ('cancelled', 'returned', 'refunded') THEN
    RETURN jsonb_build_object(
      'status', 'success',
      'replayed', true,
      'message', 'Pedido já estava cancelado/estornado anteriormente.'
    );
  END IF;

  -- 2. Atualizar status do pedido
  UPDATE public.orders
  SET
    status = 'cancelled',
    cancelled_at = now(),
    customer_snapshot = jsonb_set(
      COALESCE(customer_snapshot, '{}'::jsonb),
      '{cancellation_reason}',
      to_jsonb(COALESCE(p_reason, 'Cancelado'))
    ),
    updated_at = now()
  WHERE id = p_order_id;

  -- 3. Estornar comissoes de equipe usando colunas canonicas reais (idempotente)
  FOR v_commission IN (
    SELECT *
    FROM public.commissions
    WHERE order_id = p_order_id
      AND source_type <> 'reversal'
    FOR UPDATE
  ) LOOP
    IF v_commission.status IN ('pending', 'available') THEN
      UPDATE public.commissions
      SET
        status = 'reversed',
        reversal_reason = COALESCE(p_reason, 'Pedido cancelado'),
        updated_at = now()
      WHERE id = v_commission.id;
    ELSIF v_commission.status = 'paid' AND v_commission.commission_amount_cents > 0 THEN
      INSERT INTO public.commissions (
        store_id,
        order_id,
        employee_id,
        commission_base_cents,
        commission_rate_percent,
        commission_amount_cents,
        status,
        source_type,
        source_id,
        reversed_commission_id,
        reversal_reason,
        idempotency_key
      ) VALUES (
        v_commission.store_id,
        p_order_id,
        v_commission.employee_id,
        v_commission.commission_base_cents,
        v_commission.commission_rate_percent,
        -ABS(v_commission.commission_amount_cents),
        'pending',
        'reversal',
        p_order_id,
        v_commission.id,
        COALESCE(p_reason, 'Estorno por cancelamento de pedido'),
        'reversal:' || v_commission.id::text
      )
      ON CONFLICT (store_id, idempotency_key) WHERE idempotency_key IS NOT NULL
      DO NOTHING;
    END IF;
  END LOOP;

  -- 4. Estornar comissoes de afiliados vinculadas ao pedido (clawback atomico)
  FOR v_aff IN (
    SELECT *
    FROM public.affiliate_commission_ledger
    WHERE order_id = p_order_id
      AND status IN ('tracked_pending', 'awaiting_escrow', 'available')
    FOR UPDATE
  ) LOOP
    UPDATE public.affiliate_commission_ledger
    SET
      status = 'cancelled_refunded',
      cancellation_reason = COALESCE(p_reason, 'Pedido cancelado'),
      cancelled_at = now(),
      updated_at = now()
    WHERE id = v_aff.id;

    IF v_aff.invoice_id IS NOT NULL THEN
      UPDATE public.merchant_affiliate_invoices
      SET
        total_cancelled_commission_cents = COALESCE(total_cancelled_commission_cents, 0) + COALESCE(v_aff.total_commission_cents, 0),
        total_valid_commission_cents = GREATEST(0, COALESCE(total_valid_commission_cents, 0) - COALESCE(v_aff.total_commission_cents, 0)),
        updated_at = now()
      WHERE id = v_aff.invoice_id;
    END IF;
  END LOOP;

  -- 5. Estornar estoque via stock_movements
  FOR v_item IN (
    SELECT variant_id, qty
    FROM public.order_items
    WHERE order_id = p_order_id
      AND variant_id IS NOT NULL
  ) LOOP
    INSERT INTO public.stock_movements (
      variant_id, store_id, movement_type, qty, reference_type, reference_id, note, actor_id
    ) VALUES (
      v_item.variant_id, v_order.store_id, 'return', v_item.qty,
      'order', p_order_id, 'Cancelamento do Pedido. Motivo: ' || COALESCE(p_reason, 'Cancelado'), v_actor_id
    );

    UPDATE public.product_variants
    SET stock_on_hand = stock_on_hand + v_item.qty
    WHERE id = v_item.variant_id;
  END LOOP;

  RETURN jsonb_build_object(
    'status', 'success',
    'replayed', false,
    'message', 'Pedido cancelado, estoque retornado e comissões revertidas.'
  );
END;
$$;

-- ── 5. Hardening Zero-Trust de RPCs SECURITY DEFINER (Somente service_role) ─

REVOKE ALL ON FUNCTION public.cancel_order(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order(UUID, TEXT) TO service_role;

DO $$
BEGIN
  REVOKE ALL ON FUNCTION public.calculate_travel_sale_commissions(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.calculate_travel_sale_commissions(UUID, UUID, UUID, TEXT) TO service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END $$;

DO $$
BEGIN
  REVOKE ALL ON FUNCTION public.settle_travel_commission(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.settle_travel_commission(UUID, TEXT, TEXT) TO service_role;
EXCEPTION WHEN undefined_function THEN NULL;
END $$;

-- ── 6. Lockdown RLS Multi-Tenant (FIX SEV-0 COM-02 / COM-03) ───────────────

-- 6a. travel_commission_rules: apenas platform_admin pode escrever regras globais (store_id IS NULL)
DO $$
BEGIN
  DROP POLICY IF EXISTS travel_commission_rules_staff ON public.travel_commission_rules;

  CREATE POLICY travel_commission_rules_select ON public.travel_commission_rules
    FOR SELECT TO authenticated
    USING (
      (store_id IS NULL AND (SELECT auth.uid()) IS NOT NULL)
      OR public.is_agency_store_member(store_id)
    );

  CREATE POLICY travel_commission_rules_write ON public.travel_commission_rules
    FOR ALL TO authenticated
    USING (
      (store_id IS NULL AND public.is_platform_admin())
      OR (store_id IS NOT NULL AND public.is_agency_store_manager(store_id))
    )
    WITH CHECK (
      (store_id IS NULL AND public.is_platform_admin())
      OR (store_id IS NOT NULL AND public.is_agency_store_manager(store_id))
    );
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

-- 6b. event_ticket_affiliates: escopo estrito pelo store_id do evento pai
DO $$
BEGIN
  ALTER TABLE public.event_ticket_affiliates ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "event_ticket_affiliates_access" ON public.event_ticket_affiliates;

  CREATE POLICY "event_ticket_affiliates_select_tenant" ON public.event_ticket_affiliates
    FOR SELECT TO authenticated
    USING (
      promoter_profile_id = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.events e
        WHERE e.id = event_ticket_affiliates.event_id
          AND public.is_agency_store_member(e.store_id)
      )
    );

  CREATE POLICY "event_ticket_affiliates_write_manager" ON public.event_ticket_affiliates
    FOR ALL TO authenticated
    USING (
      EXISTS (
        SELECT 1 FROM public.events e
        WHERE e.id = event_ticket_affiliates.event_id
          AND public.is_agency_store_manager(e.store_id)
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM public.events e
        WHERE e.id = event_ticket_affiliates.event_id
          AND public.is_agency_store_manager(e.store_id)
      )
    );
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

-- 6c. service_package_commissions: escopo estrito pelo store_id do pacote pai
DO $$
BEGIN
  ALTER TABLE public.service_package_commissions ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "service_package_commissions_access" ON public.service_package_commissions;

  CREATE POLICY "service_package_commissions_select_tenant" ON public.service_package_commissions
    FOR SELECT TO authenticated
    USING (
      professional_id = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.service_packages sp
        WHERE sp.id = service_package_commissions.package_id
          AND public.is_agency_store_member(sp.store_id)
      )
    );

  CREATE POLICY "service_package_commissions_write_manager" ON public.service_package_commissions
    FOR ALL TO authenticated
    USING (
      EXISTS (
        SELECT 1 FROM public.service_packages sp
        WHERE sp.id = service_package_commissions.package_id
          AND public.is_agency_store_manager(sp.store_id)
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM public.service_packages sp
        WHERE sp.id = service_package_commissions.package_id
          AND public.is_agency_store_manager(sp.store_id)
      )
    );
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

-- 6d. affiliate_commission_ledger: leitura pelo afiliado/staff; mutacoes apenas via service_role
DO $$
BEGIN
  REVOKE INSERT, UPDATE, DELETE ON public.affiliate_commission_ledger FROM anon, authenticated;
EXCEPTION WHEN undefined_table THEN NULL;
END $$;
