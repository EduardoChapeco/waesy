-- ==============================================================================
-- MIGRATION: TOURISM GROUPS BUS 2D, SEAT LOCKS (15MIN), PAID SEATS, RBAC & MONTHLY CLOSING
-- Spec: docs/specs/SPEC-TOURISM-GROUPS-BUS2D-ECOSYSTEM.md
-- ==============================================================================

-- 1. Evolução de tourism_experiences e travel_group_tours: modal de transporte, política de assentos, snapshot 2D e competência mensal
ALTER TABLE public.tourism_experiences
  ADD COLUMN IF NOT EXISTS transport_mode TEXT NOT NULL DEFAULT 'bus'
    CHECK (transport_mode IN ('bus', 'cruise', 'flight', 'mixed')),
  ADD COLUMN IF NOT EXISTS seat_selection_mode TEXT NOT NULL DEFAULT 'free'
    CHECK (seat_selection_mode IN ('free', 'paid', 'paid_by_category', 'disabled')),
  ADD COLUMN IF NOT EXISTS default_seat_fee_cents BIGINT NOT NULL DEFAULT 0 CHECK (default_seat_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS seat_category_fees JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS require_payment_to_select_seat BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS seat_hold_minutes INTEGER NOT NULL DEFAULT 15 CHECK (seat_hold_minutes BETWEEN 5 AND 60),
  ADD COLUMN IF NOT EXISTS vehicle_layout_id UUID REFERENCES public.vehicle_layouts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vehicle_layout_snapshot JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS competence_month TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS monthly_closed_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS monthly_closed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cruise_details JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS flight_details JSONB DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_tourism_experiences_competence_month
  ON public.tourism_experiences(store_id, competence_month);

ALTER TABLE public.travel_group_tours
  ADD COLUMN IF NOT EXISTS transport_mode TEXT NOT NULL DEFAULT 'bus'
    CHECK (transport_mode IN ('bus', 'cruise', 'flight', 'mixed')),
  ADD COLUMN IF NOT EXISTS seat_selection_mode TEXT NOT NULL DEFAULT 'free'
    CHECK (seat_selection_mode IN ('free', 'paid', 'paid_by_category', 'disabled')),
  ADD COLUMN IF NOT EXISTS default_seat_fee_cents BIGINT NOT NULL DEFAULT 0 CHECK (default_seat_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS seat_category_fees JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS require_payment_to_select_seat BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS seat_hold_minutes INTEGER NOT NULL DEFAULT 15 CHECK (seat_hold_minutes BETWEEN 5 AND 60),
  ADD COLUMN IF NOT EXISTS vehicle_layout_id UUID REFERENCES public.vehicle_layouts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vehicle_layout_snapshot JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS competence_month TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS monthly_closed_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS monthly_closed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cruise_details JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS flight_details JSONB DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_travel_group_tours_competence_month
  ON public.travel_group_tours(store_id, competence_month);

-- 2. Tabela canônica de reservas de assento com Lock Atômico (15 min), isolamento de vendedor e voucher
CREATE TABLE IF NOT EXISTS public.group_tour_seat_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  tour_id UUID NOT NULL REFERENCES public.tourism_experiences(id) ON DELETE CASCADE,
  seat_number INTEGER NOT NULL CHECK (seat_number > 0),
  seat_label TEXT NOT NULL,
  deck INTEGER NOT NULL DEFAULT 1 CHECK (deck IN (1, 2)),
  seat_category TEXT DEFAULT 'executivo',
  seat_fee_cents BIGINT NOT NULL DEFAULT 0 CHECK (seat_fee_cents >= 0),
  package_price_cents BIGINT NOT NULL DEFAULT 0 CHECK (package_price_cents >= 0),
  total_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (total_amount_cents >= 0),
  amount_paid_cents BIGINT NOT NULL DEFAULT 0 CHECK (amount_paid_cents >= 0),
  status TEXT NOT NULL DEFAULT 'held'
    CHECK (status IN ('held', 'confirmed', 'boarded', 'cancelled', 'expired')),
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'deposit_paid', 'paid', 'exempt')),
  payment_method TEXT DEFAULT 'pix',
  booking_source TEXT NOT NULL DEFAULT 'online_checkout'
    CHECK (booking_source IN ('online_checkout', 'manual_seller', 'magic_link')),
  hold_expires_at TIMESTAMPTZ DEFAULT NULL,
  hold_session_token TEXT DEFAULT NULL,
  seller_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  passenger_name TEXT NOT NULL DEFAULT '',
  passenger_document TEXT DEFAULT NULL,
  passenger_phone TEXT DEFAULT NULL,
  passenger_email TEXT DEFAULT NULL,
  boarding_point TEXT DEFAULT NULL,
  room_preference TEXT DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  voucher_code TEXT UNIQUE DEFAULT NULL,
  voucher_issued_at TIMESTAMPTZ DEFAULT NULL,
  tour_cash_entry_id UUID DEFAULT NULL,
  central_cash_entry_id UUID DEFAULT NULL,
  trip_id UUID DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índice único parcial: impede conflito / dupla reserva da mesma poltrona ativa
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_tour_active_seat
  ON public.group_tour_seat_reservations (tour_id, seat_number)
  WHERE status IN ('held', 'confirmed', 'boarded');

CREATE INDEX IF NOT EXISTS idx_group_tour_seat_res_tour_status
  ON public.group_tour_seat_reservations (tour_id, status);

CREATE INDEX IF NOT EXISTS idx_group_tour_seat_res_seller
  ON public.group_tour_seat_reservations (store_id, seller_profile_id);

CREATE INDEX IF NOT EXISTS idx_group_tour_seat_res_customer
  ON public.group_tour_seat_reservations (customer_profile_id);

CREATE INDEX IF NOT EXISTS idx_group_tour_seat_res_hold_exp
  ON public.group_tour_seat_reservations (hold_expires_at)
  WHERE status = 'held';

ALTER TABLE public.group_tour_seat_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_tour_seat_reservations FORCE ROW LEVEL SECURITY;

-- RLS: Gestores/Owner/Admin/Financeiro veem todas as reservas da loja; Vendedor vê apenas as suas; Cliente vê apenas as suas
DROP POLICY IF EXISTS "group_tour_seat_res_select_scoped" ON public.group_tour_seat_reservations;
CREATE POLICY "group_tour_seat_res_select_scoped"
  ON public.group_tour_seat_reservations
  FOR SELECT
  TO authenticated
  USING (
    customer_profile_id = auth.uid()
    OR seller_profile_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = group_tour_seat_reservations.store_id
        AND wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'finance', 'superadmin', 'platform_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'superadmin', 'platform_admin')
    )
  );

-- Escrita direta bloqueada via PostgREST: toda reserva/alteração passa obrigatoriamente pelo BFF/RPC validado (service_role)
DROP POLICY IF EXISTS "group_tour_seat_res_manage_staff" ON public.group_tour_seat_reservations;
REVOKE INSERT, UPDATE, DELETE ON public.group_tour_seat_reservations FROM anon, authenticated;

-- 3. Tabela de Fechamento Mensal por Viagem (somente Gestor/Financeiro)
CREATE TABLE IF NOT EXISTS public.group_tour_monthly_closings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  tour_id UUID NOT NULL REFERENCES public.tourism_experiences(id) ON DELETE CASCADE,
  competence_month TEXT NOT NULL CHECK (competence_month ~ '^\d{4}-\d{2}$'),
  gross_package_revenue_cents BIGINT NOT NULL DEFAULT 0,
  seat_fees_revenue_cents BIGINT NOT NULL DEFAULT 0,
  total_received_cents BIGINT NOT NULL DEFAULT 0,
  total_pending_cents BIGINT NOT NULL DEFAULT 0,
  total_operational_costs_cents BIGINT NOT NULL DEFAULT 0,
  total_cash_outflows_cents BIGINT NOT NULL DEFAULT 0,
  net_profit_cents BIGINT NOT NULL DEFAULT 0,
  confirmed_seats_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'reopened')),
  closed_by_profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, tour_id, competence_month)
);

ALTER TABLE public.group_tour_monthly_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_tour_monthly_closings FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "group_tour_monthly_closings_manager_only" ON public.group_tour_monthly_closings;
CREATE POLICY "group_tour_monthly_closings_manager_only"
  ON public.group_tour_monthly_closings
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = group_tour_monthly_closings.store_id
        AND wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'finance', 'superadmin', 'platform_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'superadmin', 'platform_admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.store_id = group_tour_monthly_closings.store_id
        AND wm.profile_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'manager', 'finance', 'superadmin', 'platform_admin')
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'superadmin', 'platform_admin')
    )
  );

-- 4. RPC: Liberar holds expirados de uma excursão
CREATE OR REPLACE FUNCTION public.release_expired_group_tour_seat_holds(p_tour_id UUID DEFAULT NULL)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_released INTEGER;
BEGIN
  UPDATE public.group_tour_seat_reservations
  SET status = 'expired',
      updated_at = now()
  WHERE status = 'held'
    AND hold_expires_at IS NOT NULL
    AND hold_expires_at <= now()
    AND (p_tour_id IS NULL OR tour_id = p_tour_id);

  GET DIAGNOSTICS v_released = ROW_COUNT;
  RETURN v_released;
END;
$$;

-- 5. RPC Atômica: Bloquear (Hold) poltronas por 15 minutos sem conflitos concorrentes
CREATE OR REPLACE FUNCTION public.hold_group_tour_seats_atomic(
  p_tour_id UUID,
  p_seat_numbers INTEGER[],
  p_hold_session_token TEXT,
  p_customer_profile_id UUID DEFAULT NULL,
  p_seller_profile_id UUID DEFAULT NULL,
  p_hold_minutes INTEGER DEFAULT 15
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tour RECORD;
  v_seat_num INTEGER;
  v_expires_at TIMESTAMPTZ;
  v_conflict_seats INTEGER[] := '{}';
  v_held_ids UUID[] := '{}';
  v_id UUID;
  v_minutes INTEGER;
BEGIN
  IF p_seat_numbers IS NULL OR array_length(p_seat_numbers, 1) IS NULL OR array_length(p_seat_numbers, 1) > 10 THEN
    RAISE EXCEPTION 'INVALID_SEAT_BATCH_SIZE';
  END IF;

  -- Lock da linha da excursão para serializar reservas concorrentes
  SELECT id, store_id, price_cents, seat_selection_mode, default_seat_fee_cents, seat_hold_minutes
  INTO v_tour
  FROM public.tourism_experiences
  WHERE id = p_tour_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOUR_NOT_FOUND';
  END IF;

  -- 1. Expirar holds vencidos antes de validar conflitos
  PERFORM public.release_expired_group_tour_seat_holds(p_tour_id);

  -- 2. Liberar holds anteriores desta mesma sessão que não estão mais na seleção
  UPDATE public.group_tour_seat_reservations
  SET status = 'cancelled', updated_at = now()
  WHERE tour_id = p_tour_id
    AND status = 'held'
    AND hold_session_token = p_hold_session_token
    AND NOT (seat_number = ANY(p_seat_numbers));

  -- 3. Verificar se algum assento pedido já está ocupado ou em hold por outra sessão
  SELECT array_agg(seat_number)
  INTO v_conflict_seats
  FROM public.group_tour_seat_reservations
  WHERE tour_id = p_tour_id
    AND seat_number = ANY(p_seat_numbers)
    AND status IN ('held', 'confirmed', 'boarded')
    AND COALESCE(hold_session_token, '') <> p_hold_session_token;

  IF v_conflict_seats IS NOT NULL AND array_length(v_conflict_seats, 1) > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SEAT_CONFLICT',
      'conflict_seats', to_jsonb(v_conflict_seats)
    );
  END IF;

  v_minutes := GREATEST(5, LEAST(30, COALESCE(v_tour.seat_hold_minutes, 15)));
  v_expires_at := now() + make_interval(mins => v_minutes);

  -- 4. Inserir ou renovar hold para cada assento solicitado
  FOREACH v_seat_num IN ARRAY p_seat_numbers LOOP
    UPDATE public.group_tour_seat_reservations
    SET hold_expires_at = v_expires_at,
        updated_at = now()
    WHERE tour_id = p_tour_id
      AND seat_number = v_seat_num
      AND status = 'held'
      AND hold_session_token = p_hold_session_token
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      INSERT INTO public.group_tour_seat_reservations (
        store_id,
        tour_id,
        seat_number,
        seat_label,
        seat_fee_cents,
        package_price_cents,
        total_amount_cents,
        status,
        payment_status,
        hold_expires_at,
        hold_session_token,
        customer_profile_id,
        seller_profile_id
      ) VALUES (
        v_tour.store_id,
        p_tour_id,
        v_seat_num,
        'P-' || LPAD(v_seat_num::TEXT, 2, '0'),
        CASE WHEN v_tour.seat_selection_mode = 'paid' THEN COALESCE(v_tour.default_seat_fee_cents, 0) ELSE 0 END,
        COALESCE(v_tour.price_cents, 0),
        COALESCE(v_tour.price_cents, 0) + CASE WHEN v_tour.seat_selection_mode = 'paid' THEN COALESCE(v_tour.default_seat_fee_cents, 0) ELSE 0 END,
        'held',
        'pending',
        v_expires_at,
        p_hold_session_token,
        p_customer_profile_id,
        p_seller_profile_id
      )
      RETURNING id INTO v_id;
    END IF;

    v_held_ids := array_append(v_held_ids, v_id);
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'held_ids', to_jsonb(v_held_ids),
    'hold_expires_at', v_expires_at,
    'hold_minutes', v_minutes
  );
END;
$$;

-- Hardening Zero-Trust: revogar execução direta das RPCs SECURITY DEFINER de anon/authenticated
REVOKE ALL ON FUNCTION public.release_expired_group_tour_seat_holds(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_group_tour_seat_holds(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.hold_group_tour_seats_atomic(UUID, INTEGER[], TEXT, UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_group_tour_seats_atomic(UUID, INTEGER[], TEXT, UUID, UUID, INTEGER) TO service_role;
