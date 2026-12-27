-- ============================================================================
-- MIGRATION: 20271227100000_home_service_in_loco_and_os_travel_fees.sql
-- Arquitetura unificada de Atendimento a Domicílio / In-Loco para todos os nichos:
-- - booking_resources: habilitação por profissional, taxa/raio override e horário próprio vs loja
-- - booking_services: allowed_modalities (permite presencial + domicílio simultaneamente)
-- - booking_appointments: endereço do atendimento, distância e taxa de deslocamento
-- - service_orders (OS): modalidade, endereço in-loco, distância, taxa e link para agendamento
-- 100% aditiva e idempotente (IF NOT EXISTS). Não aplicada automaticamente em produção.
-- ============================================================================

ALTER TABLE public.booking_resources
  ADD COLUMN IF NOT EXISTS offers_home_service BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS home_service_use_store_hours BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS home_service_hours JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS home_service_base_fee_cents INTEGER CHECK (home_service_base_fee_cents IS NULL OR home_service_base_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS home_service_per_km_cents INTEGER CHECK (home_service_per_km_cents IS NULL OR home_service_per_km_cents >= 0),
  ADD COLUMN IF NOT EXISTS home_service_radius_km NUMERIC(8,2) CHECK (home_service_radius_km IS NULL OR home_service_radius_km >= 0),
  ADD COLUMN IF NOT EXISTS home_service_zones JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.booking_services
  ADD COLUMN IF NOT EXISTS allowed_modalities JSONB NOT NULL DEFAULT '["in_store"]'::jsonb CHECK (jsonb_typeof(allowed_modalities) = 'array');

ALTER TABLE public.booking_appointments
  ADD COLUMN IF NOT EXISTS service_address JSONB,
  ADD COLUMN IF NOT EXISTS distance_km NUMERIC(8,2) CHECK (distance_km IS NULL OR distance_km >= 0),
  ADD COLUMN IF NOT EXISTS travel_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (travel_fee_cents >= 0);

ALTER TABLE public.service_orders
  ADD COLUMN IF NOT EXISTS modality TEXT NOT NULL DEFAULT 'in_store' CHECK (modality IN ('in_store', 'at_home', 'online')),
  ADD COLUMN IF NOT EXISTS service_address JSONB,
  ADD COLUMN IF NOT EXISTS distance_km NUMERIC(8,2) CHECK (distance_km IS NULL OR distance_km >= 0),
  ADD COLUMN IF NOT EXISTS travel_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (travel_fee_cents >= 0),
  ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES public.booking_appointments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_booking_resources_home_service
  ON public.booking_resources (store_id, offers_home_service)
  WHERE offers_home_service = true;

CREATE INDEX IF NOT EXISTS idx_service_orders_modality
  ON public.service_orders (store_id, modality);

CREATE INDEX IF NOT EXISTS idx_service_orders_appointment_id
  ON public.service_orders (appointment_id)
  WHERE appointment_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';
