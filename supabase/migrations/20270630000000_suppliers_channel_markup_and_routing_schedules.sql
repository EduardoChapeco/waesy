-- Migration: 20270630000000_suppliers_channel_markup_and_routing_schedules.sql
-- Propósito: Governança comercial de Markup por Canal (App / Agência / Corporativo + Net/Gross) em travel_suppliers
--            e suporte persistente de expediente multi-nível em chat_departments + leads_crm.rooms_distribution.
-- Totalmente retrocompatível (IF NOT EXISTS / defaults seguros).

-- 1. travel_suppliers: Markup por Canal & Modo de Cálculo (Net vs Gross)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'travel_suppliers') THEN
    ALTER TABLE public.travel_suppliers
      ADD COLUMN IF NOT EXISTS app_markup_percent NUMERIC(6,2) NOT NULL DEFAULT 12.00,
      ADD COLUMN IF NOT EXISTS agency_markup_percent NUMERIC(6,2) NOT NULL DEFAULT 14.00,
      ADD COLUMN IF NOT EXISTS corporate_markup_percent NUMERIC(6,2) NOT NULL DEFAULT 8.00,
      ADD COLUMN IF NOT EXISTS fare_pricing_mode TEXT NOT NULL DEFAULT 'net'
        CHECK (fare_pricing_mode IN ('net', 'gross'));
  END IF;
END $$;

-- 2. chat_departments: Expediente próprio ou herdado + transbordo por ociosidade
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'chat_departments') THEN
    ALTER TABLE public.chat_departments
      ADD COLUMN IF NOT EXISTS inherit_company_schedule BOOLEAN NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS schedule_shifts JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS idle_overflow_minutes INTEGER NOT NULL DEFAULT 5,
      ADD COLUMN IF NOT EXISTS ai_off_hours_enabled BOOLEAN NOT NULL DEFAULT true;
  END IF;
END $$;

-- 3. leads_crm: Distribuição estruturada de quartos (rooms_distribution) espelhando Cotador OTA -> Kanban -> IA
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'leads_crm') THEN
    ALTER TABLE public.leads_crm
      ADD COLUMN IF NOT EXISTS rooms_distribution JSONB DEFAULT '[]'::jsonb;
  END IF;
END $$;

-- 4. store_quick_answers: Cabeçalho de mídia, rodapé e botões tipados para Templates ManyChat/Meta
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'store_quick_answers') THEN
    ALTER TABLE public.store_quick_answers
      ADD COLUMN IF NOT EXISTS header_type TEXT NOT NULL DEFAULT 'none',
      ADD COLUMN IF NOT EXISTS header_value TEXT,
      ADD COLUMN IF NOT EXISTS footer_text TEXT,
      ADD COLUMN IF NOT EXISTS buttons_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS meta_sync_status TEXT NOT NULL DEFAULT 'local',
      ADD COLUMN IF NOT EXISTS niche_id TEXT;
  END IF;
END $$;
