-- Wholesale Airline Seat Blocks, Group Pricing Models & Internal Installment Financing (T1-T9, D-70/D-65)
-- Strictly additive alongside existing travel_group_tours and group_tour_enrollments.
BEGIN;

CREATE TABLE IF NOT EXISTS public.travel_seat_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  group_tour_id uuid REFERENCES public.travel_group_tours(id) ON DELETE SET NULL,
  airline_code text NOT NULL CHECK (airline_code IN ('GOL', 'LATAM', 'AZUL', 'VOEPASS', 'OTHER')),
  flight_code text,
  origin_iata text NOT NULL CHECK (length(origin_iata) = 3),
  destination_iata text NOT NULL CHECK (length(destination_iata) = 3),
  departure_date date,
  return_date date,
  fare_class text NOT NULL DEFAULT 'Y',
  total_seats integer NOT NULL CHECK (total_seats > 0),
  sold_seats integer NOT NULL DEFAULT 0 CHECK (sold_seats >= 0 AND sold_seats <= total_seats),
  available_seats integer GENERATED ALWAYS AS (GREATEST(0, total_seats - sold_seats)) STORED,
  unit_cost_cents bigint NOT NULL DEFAULT 0 CHECK (unit_cost_cents >= 0),
  total_cost_cents bigint GENERATED ALWAYS AS (unit_cost_cents * total_seats) STORED,
  nomination_deadline date,
  payment_deadline date,
  block_pnr text,
  special_conditions text,
  proposal_file_url text,
  proposal_file_name text,
  ocr_raw_json jsonb DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'confirmed', 'on_sale', 'nominated', 'closed', 'cancelled')
  ),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_travel_seat_blocks_store_status
  ON public.travel_seat_blocks (store_id, status, departure_date);

CREATE INDEX IF NOT EXISTS idx_travel_seat_blocks_group_tour
  ON public.travel_seat_blocks (group_tour_id);

CREATE TABLE IF NOT EXISTS public.travel_group_pricing_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  group_tour_id uuid NOT NULL REFERENCES public.travel_group_tours(id) ON DELETE CASCADE,
  seat_block_id uuid REFERENCES public.travel_seat_blocks(id) ON DELETE SET NULL,
  airfare_cents bigint NOT NULL DEFAULT 0 CHECK (airfare_cents >= 0),
  boarding_tax_cents bigint NOT NULL DEFAULT 0 CHECK (boarding_tax_cents >= 0),
  hotel_per_night_cents bigint NOT NULL DEFAULT 0 CHECK (hotel_per_night_cents >= 0),
  nights integer NOT NULL DEFAULT 1 CHECK (nights >= 0),
  transfer_cents bigint NOT NULL DEFAULT 0 CHECK (transfer_cents >= 0),
  tours_cents bigint NOT NULL DEFAULT 0 CHECK (tours_cents >= 0),
  insurance_cents bigint NOT NULL DEFAULT 0 CHECK (insurance_cents >= 0),
  other_cents bigint NOT NULL DEFAULT 0 CHECK (other_cents >= 0),
  markup_bps integer NOT NULL DEFAULT 2500 CHECK (markup_bps >= 0 AND markup_bps <= 50000),
  delinquency_reserve_bps integer NOT NULL DEFAULT 1500 CHECK (delinquency_reserve_bps >= 0 AND delinquency_reserve_bps <= 10000),
  installment_admin_fee_bps integer NOT NULL DEFAULT 0 CHECK (installment_admin_fee_bps >= 0 AND installment_admin_fee_bps <= 10000),
  flexible_travel_addon_bps integer NOT NULL DEFAULT 1500 CHECK (flexible_travel_addon_bps >= 0 AND flexible_travel_addon_bps <= 10000),
  down_payment_bps integer NOT NULL DEFAULT 1500 CHECK (down_payment_bps >= 0 AND down_payment_bps <= 10000),
  max_installments integer NOT NULL DEFAULT 8 CHECK (max_installments BETWEEN 1 AND 24),
  unit_cost_cents bigint NOT NULL DEFAULT 0,
  base_price_cents bigint NOT NULL DEFAULT 0,
  final_price_cents bigint NOT NULL DEFAULT 0,
  price_with_flexible_cents bigint NOT NULL DEFAULT 0,
  down_payment_cents bigint NOT NULL DEFAULT 0,
  installment_amount_cents bigint NOT NULL DEFAULT 0,
  break_even_seats integer NOT NULL DEFAULT 1,
  clause_codes text[] NOT NULL DEFAULT ARRAY['T1','T2','T3','T4','T5','T6','T7','T8','T9'],
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, group_tour_id)
);

CREATE TABLE IF NOT EXISTS public.travel_group_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  group_tour_id uuid NOT NULL REFERENCES public.travel_group_tours(id) ON DELETE CASCADE,
  seat_reservation_id uuid REFERENCES public.group_tour_seat_reservations(id) ON DELETE SET NULL,
  enrollment_ref text,
  customer_id uuid REFERENCES public.customers_crm(id) ON DELETE SET NULL,
  contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  installment_number integer NOT NULL CHECK (installment_number >= 0),
  label text NOT NULL,
  due_date date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'paid', 'overdue', 'renegotiated', 'cancelled', 'breached_d65')
  ),
  paid_at timestamptz,
  d70_alert_sent_at timestamptz,
  d65_breach_triggered_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_travel_group_installments_store_due
  ON public.travel_group_installments (store_id, status, due_date);

CREATE INDEX IF NOT EXISTS idx_travel_group_installments_tour_seat
  ON public.travel_group_installments (group_tour_id, seat_reservation_id, installment_number);

ALTER TABLE public.travel_seat_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_seat_blocks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.travel_seat_blocks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.travel_seat_blocks TO service_role;

ALTER TABLE public.travel_group_pricing_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_group_pricing_models FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.travel_group_pricing_models FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.travel_group_pricing_models TO service_role;

ALTER TABLE public.travel_group_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_group_installments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.travel_group_installments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.travel_group_installments TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
