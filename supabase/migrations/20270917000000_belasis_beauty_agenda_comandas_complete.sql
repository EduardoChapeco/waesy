-- ============================================================================
-- Waesy Commerce — Migration: Belasis / Beleza / Agenda / Comandas E2E
-- Spec: docs/specs/SPEC-20261222-BELASIS-BEAUTY-AGENDA-E2E.md
-- Aditiva, idempotente e segura (nao quebra nenhum modulo existente).
-- ============================================================================

-- 1. Enriquecer `booking_resources` (Profissionais de Salao / Clinica / Barbearia)
ALTER TABLE public.booking_resources
  ADD COLUMN IF NOT EXISTS employee_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS specialty TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS color_hex TEXT,
  ADD COLUMN IF NOT EXISTS default_commission_rate NUMERIC(5,2) CHECK (default_commission_rate IS NULL OR (default_commission_rate >= 0 AND default_commission_rate <= 100)),
  ADD COLUMN IF NOT EXISTS online_booking_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS bio TEXT;

CREATE INDEX IF NOT EXISTS idx_booking_resources_employee_id
  ON public.booking_resources (store_id, employee_id)
  WHERE employee_id IS NOT NULL;

-- 2. Intervalo de almoco / pausa diaria na grade semanal de profissionais
ALTER TABLE public.booking_resource_availabilities
  ADD COLUMN IF NOT EXISTS break_start TIME,
  ADD COLUMN IF NOT EXISTS break_end TIME;

-- 3. Bloqueios pontuais de agenda (almoco avulso, folga, ferias, manutencao)
CREATE TABLE IF NOT EXISTS public.booking_resource_blocks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  resource_id UUID REFERENCES public.booking_resources(id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  block_type TEXT NOT NULL DEFAULT 'break' CHECK (block_type IN ('break', 'day_off', 'vacation', 'maintenance', 'meeting', 'other')),
  reason TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT booking_resource_blocks_time_order CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_booking_resource_blocks_store_window
  ON public.booking_resource_blocks (store_id, starts_at, ends_at);

CREATE INDEX IF NOT EXISTS idx_booking_resource_blocks_resource
  ON public.booking_resource_blocks (resource_id, starts_at, ends_at)
  WHERE resource_id IS NOT NULL;

ALTER TABLE public.booking_resource_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_resource_blocks FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Store staff can manage booking resource blocks" ON public.booking_resource_blocks;
CREATE POLICY "Store staff can manage booking resource blocks"
  ON public.booking_resource_blocks FOR ALL TO authenticated
  USING (
    public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'professional'])
  )
  WITH CHECK (
    public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'professional'])
  );

DROP POLICY IF EXISTS "Public can read active booking resource blocks for slot calc" ON public.booking_resource_blocks;
CREATE POLICY "Public can read active booking resource blocks for slot calc"
  ON public.booking_resource_blocks FOR SELECT TO anon, authenticated
  USING (ends_at >= NOW() - INTERVAL '1 day');

-- 4. Fila de Espera Inteligente de Agendamentos (Belasis Waitlist)
CREATE TABLE IF NOT EXISTS public.booking_waitlist (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.booking_services(id) ON DELETE SET NULL,
  resource_id UUID REFERENCES public.booking_resources(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  guest_name TEXT NOT NULL,
  guest_phone TEXT,
  preferred_date DATE NOT NULL,
  preferred_period TEXT NOT NULL DEFAULT 'any' CHECK (preferred_period IN ('any', 'morning', 'afternoon', 'evening')),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'notified', 'booked', 'cancelled', 'expired')),
  notes TEXT,
  notified_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_waitlist_store_date
  ON public.booking_waitlist (store_id, preferred_date, status);

ALTER TABLE public.booking_waitlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_waitlist FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Store staff can manage booking waitlist" ON public.booking_waitlist;
CREATE POLICY "Store staff can manage booking waitlist"
  ON public.booking_waitlist FOR ALL TO authenticated
  USING (
    public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'professional'])
  )
  WITH CHECK (
    public.has_workspace_role(store_id, ARRAY['owner', 'admin', 'manager', 'professional'])
  );

-- 5. Campos de Comanda / Checkout / Encaixe em `booking_appointments`
ALTER TABLE public.booking_appointments
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  ADD COLUMN IF NOT EXISTS tip_cents INTEGER NOT NULL DEFAULT 0 CHECK (tip_cents >= 0),
  ADD COLUMN IF NOT EXISTS final_total_cents INTEGER CHECK (final_total_cents IS NULL OR final_total_cents >= 0),
  ADD COLUMN IF NOT EXISTS is_walk_in BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_overbooking_fit BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS comanda_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS extra_items JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_booking_appointments_comanda_order
  ON public.booking_appointments (comanda_order_id)
  WHERE comanda_order_id IS NOT NULL;

-- 6. Prontuario / Anamnese: permitir walk-in (customer_id nullable), ficha estruturada e termo assinado
ALTER TABLE public.crm_clinical_records
  ALTER COLUMN customer_id DROP NOT NULL;

ALTER TABLE public.crm_clinical_records
  ADD COLUMN IF NOT EXISTS guest_name TEXT,
  ADD COLUMN IF NOT EXISTS guest_phone TEXT,
  ADD COLUMN IF NOT EXISTS structured_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS consent_signed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consent_signer_name TEXT;

CREATE INDEX IF NOT EXISTS idx_crm_clinical_records_appointment
  ON public.crm_clinical_records (store_id, appointment_id)
  WHERE appointment_id IS NOT NULL;
