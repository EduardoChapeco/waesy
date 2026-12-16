-- Migration: 20270818000000_tourism_bus2d_crm_docs_ocr_hold_hardening.sql
-- Hardening P0/P1: colunas CRM/Documentos/OCR/WhatsApp em group_tour_seat_reservations,
-- correção da RPC hold_group_tour_seats_atomic (p_hold_minutes, deck, paid_by_category, blocked)
-- e criação da RPC release_group_tour_seat_hold.

ALTER TABLE public.group_tour_seat_reservations
  ADD COLUMN IF NOT EXISTS lead_id UUID REFERENCES public.leads_crm(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.customers_crm(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS passenger_birth_date DATE DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS document_type TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS document_expiry DATE DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS document_status TEXT NOT NULL DEFAULT 'missing',
  ADD COLUMN IF NOT EXISTS ocr_metadata JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS chat_thread_id UUID DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS payment_id UUID DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS boarding_point_id UUID REFERENCES public.group_tour_boardings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS boarded_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS dietary_restrictions TEXT DEFAULT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_group_tour_seat_res_doc_status'
  ) THEN
    ALTER TABLE public.group_tour_seat_reservations
      ADD CONSTRAINT chk_group_tour_seat_res_doc_status
      CHECK (document_status IN ('missing', 'valid', 'warning_6m', 'expired'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_group_tour_seat_res_lead
  ON public.group_tour_seat_reservations (store_id, lead_id)
  WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_group_tour_seat_res_doc_status
  ON public.group_tour_seat_reservations (tour_id, document_status);

CREATE INDEX IF NOT EXISTS idx_group_tour_seat_res_boarding_pt
  ON public.group_tour_seat_reservations (tour_id, boarding_point_id)
  WHERE boarding_point_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- RPC corrigida: hold_group_tour_seats_atomic
-- Respeita p_hold_minutes (5..60), resolve deck/category/fee_cents do snapshot 2D,
-- suporta paid_by_category e rejeita poltronas bloqueadas no layout.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.hold_group_tour_seats_atomic(
  p_tour_id UUID,
  p_seat_numbers INTEGER[],
  p_hold_session_token TEXT,
  p_customer_profile_id UUID DEFAULT NULL,
  p_seller_profile_id UUID DEFAULT NULL,
  p_hold_minutes INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tour RECORD;
  v_seat INTEGER;
  v_minutes INTEGER;
  v_expires_at TIMESTAMPTZ;
  v_conflict_seats INTEGER[] := '{}';
  v_blocked_seats INTEGER[] := '{}';
  v_held_ids UUID[] := '{}';
  v_cell JSONB;
  v_deck INTEGER;
  v_category TEXT;
  v_fee_cents BIGINT;
  v_pkg_cents BIGINT;
  v_inserted_id UUID;
BEGIN
  IF p_seat_numbers IS NULL OR array_length(p_seat_numbers, 1) IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NO_SEATS_SELECTED');
  END IF;

  IF array_length(p_seat_numbers, 1) > 10 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'MAX_10_SEATS_PER_HOLD');
  END IF;

  SELECT
    id, store_id, price_cents,
    COALESCE(seat_selection_mode, 'free') AS seat_selection_mode,
    COALESCE(default_seat_fee_cents, 0) AS default_seat_fee_cents,
    COALESCE(seat_category_fees, '{}'::jsonb) AS seat_category_fees,
    COALESCE(seat_hold_minutes, 15) AS seat_hold_minutes,
    vehicle_layout_snapshot
  INTO v_tour
  FROM public.tourism_experiences
  WHERE id = p_tour_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TOUR_NOT_FOUND');
  END IF;

  -- Expira holds vencidos antes de checar disponibilidade
  UPDATE public.group_tour_seat_reservations
  SET status = 'expired', updated_at = now()
  WHERE tour_id = p_tour_id
    AND status = 'held'
    AND hold_expires_at <= now();

  -- Libera poltronas que esta mesma sessão desmarcou
  UPDATE public.group_tour_seat_reservations
  SET status = 'cancelled', hold_expires_at = NULL, updated_at = now()
  WHERE tour_id = p_tour_id
    AND hold_session_token = p_hold_session_token
    AND status = 'held'
    AND NOT (seat_number = ANY(p_seat_numbers));

  -- Verifica conflitos ativos de terceiros
  SELECT COALESCE(array_agg(seat_number ORDER BY seat_number), '{}')
  INTO v_conflict_seats
  FROM public.group_tour_seat_reservations
  WHERE tour_id = p_tour_id
    AND seat_number = ANY(p_seat_numbers)
    AND (
      status IN ('confirmed', 'boarded')
      OR (status = 'held' AND COALESCE(hold_session_token, '') <> p_hold_session_token)
    );

  IF array_length(v_conflict_seats, 1) IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'SEAT_CONFLICT',
      'conflict_seats', to_jsonb(v_conflict_seats)
    );
  END IF;

  -- Verifica poltronas bloqueadas no snapshot 2D
  IF v_tour.vehicle_layout_snapshot IS NOT NULL
     AND jsonb_typeof(v_tour.vehicle_layout_snapshot->'seat_map') = 'array' THEN
    FOREACH v_seat IN ARRAY p_seat_numbers LOOP
      SELECT elem INTO v_cell
      FROM jsonb_array_elements(v_tour.vehicle_layout_snapshot->'seat_map') AS elem
      WHERE elem->>'type' = 'seat'
        AND NULLIF(regexp_replace(COALESCE(elem->>'label', ''), '\D+', '', 'g'), '')::INTEGER = v_seat
      LIMIT 1;

      IF v_cell IS NOT NULL AND COALESCE(v_cell->>'status', 'available') = 'blocked' THEN
        v_blocked_seats := array_append(v_blocked_seats, v_seat);
      END IF;
    END LOOP;

    IF array_length(v_blocked_seats, 1) IS NOT NULL THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', 'SEAT_BLOCKED',
        'conflict_seats', to_jsonb(v_blocked_seats)
      );
    END IF;
  END IF;

  v_minutes := GREATEST(5, LEAST(60, COALESCE(p_hold_minutes, v_tour.seat_hold_minutes, 15)));
  v_expires_at := now() + make_interval(mins => v_minutes);
  v_pkg_cents := GREATEST(0, COALESCE(v_tour.price_cents, 0));

  FOREACH v_seat IN ARRAY p_seat_numbers LOOP
    v_cell := NULL;
    v_deck := 1;
    v_category := 'executivo';
    v_fee_cents := 0;

    IF v_tour.vehicle_layout_snapshot IS NOT NULL
       AND jsonb_typeof(v_tour.vehicle_layout_snapshot->'seat_map') = 'array' THEN
      SELECT elem INTO v_cell
      FROM jsonb_array_elements(v_tour.vehicle_layout_snapshot->'seat_map') AS elem
      WHERE elem->>'type' = 'seat'
        AND NULLIF(regexp_replace(COALESCE(elem->>'label', ''), '\D+', '', 'g'), '')::INTEGER = v_seat
      LIMIT 1;
    END IF;

    IF v_cell IS NOT NULL THEN
      v_deck := CASE WHEN COALESCE((v_cell->>'deck')::INTEGER, 1) = 2 THEN 2 ELSE 1 END;
      v_category := COALESCE(NULLIF(v_cell->>'category', ''), 'executivo');
    END IF;

    IF v_tour.seat_selection_mode IN ('paid', 'paid_by_category') THEN
      IF v_cell IS NOT NULL AND COALESCE((v_cell->>'fee_cents')::BIGINT, 0) > 0 THEN
        v_fee_cents := (v_cell->>'fee_cents')::BIGINT;
      ELSIF v_tour.seat_selection_mode = 'paid_by_category'
            AND v_tour.seat_category_fees ? v_category THEN
        v_fee_cents := GREATEST(0, COALESCE((v_tour.seat_category_fees->>v_category)::BIGINT, 0));
      ELSE
        v_fee_cents := GREATEST(0, v_tour.default_seat_fee_cents);
      END IF;
    END IF;

    -- Atualiza hold existente da mesma sessão ou insere novo
    UPDATE public.group_tour_seat_reservations
    SET
      deck = v_deck,
      seat_category = v_category,
      seat_fee_cents = v_fee_cents,
      package_price_cents = v_pkg_cents,
      total_amount_cents = v_pkg_cents + v_fee_cents,
      hold_expires_at = v_expires_at,
      customer_profile_id = COALESCE(p_customer_profile_id, customer_profile_id),
      seller_profile_id = COALESCE(p_seller_profile_id, seller_profile_id),
      updated_at = now()
    WHERE tour_id = p_tour_id
      AND seat_number = v_seat
      AND status = 'held'
      AND hold_session_token = p_hold_session_token
    RETURNING id INTO v_inserted_id;

    IF v_inserted_id IS NULL THEN
      INSERT INTO public.group_tour_seat_reservations (
        store_id, tour_id, seat_number, seat_label, deck, seat_category,
        seat_fee_cents, package_price_cents, total_amount_cents, amount_paid_cents,
        status, payment_status, booking_source,
        hold_expires_at, hold_session_token,
        customer_profile_id, seller_profile_id
      )
      VALUES (
        v_tour.store_id, p_tour_id, v_seat, 'P-' || lpad(v_seat::TEXT, 2, '0'),
        v_deck, v_category, v_fee_cents, v_pkg_cents, v_pkg_cents + v_fee_cents, 0,
        'held', 'pending', 'online_checkout',
        v_expires_at, p_hold_session_token,
        p_customer_profile_id, p_seller_profile_id
      )
      RETURNING id INTO v_inserted_id;
    END IF;

    v_held_ids := array_append(v_held_ids, v_inserted_id);
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'held_ids', to_jsonb(v_held_ids),
    'hold_expires_at', v_expires_at,
    'hold_minutes', v_minutes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.hold_group_tour_seats_atomic(UUID, INTEGER[], TEXT, UUID, UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_group_tour_seats_atomic(UUID, INTEGER[], TEXT, UUID, UUID, INTEGER) TO service_role;

-- ---------------------------------------------------------------------------
-- Nova RPC: release_group_tour_seat_hold
-- Libera imediatamente poltronas em hold ao cancelar/fechar o checkout.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_group_tour_seat_hold(
  p_tour_id UUID,
  p_hold_session_token TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_released INTEGER := 0;
BEGIN
  IF p_tour_id IS NULL OR p_hold_session_token IS NULL OR length(trim(p_hold_session_token)) < 8 THEN
    RETURN 0;
  END IF;

  UPDATE public.group_tour_seat_reservations
  SET status = 'cancelled', hold_expires_at = NULL, updated_at = now()
  WHERE tour_id = p_tour_id
    AND hold_session_token = p_hold_session_token
    AND status = 'held';

  GET DIAGNOSTICS v_released = ROW_COUNT;
  RETURN v_released;
END;
$$;

REVOKE ALL ON FUNCTION public.release_group_tour_seat_hold(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_group_tour_seat_hold(UUID, TEXT) TO service_role;
