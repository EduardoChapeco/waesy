-- Migration: Minha Viagem v2 — Trava Manual de Vouchers, Copilot Persistido, Memórias Privadas & Propostas em Tickets
-- Nota: todas as colunas/tabelas seguem padrão seguro (idempotente + RLS zero-trust deny-by-default).

-- 1. Trava manual de liberação de vouchers para o app do cliente (nunca libera automático)
ALTER TABLE public.tourism_vouchers
  ADD COLUMN IF NOT EXISTS is_released_to_client boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS released_to_client_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS released_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.travel_vouchers
  ADD COLUMN IF NOT EXISTS is_released_to_client boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS released_to_client_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS released_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_tourism_vouchers_trip_released
  ON public.tourism_vouchers (trip_id, is_released_to_client);

CREATE INDEX IF NOT EXISTS idx_travel_vouchers_trip_released
  ON public.travel_vouchers (trip_id, is_released_to_client);

-- 2. Histórico persistente do Chat IA (Concierge) ancorado na viagem
CREATE TABLE IF NOT EXISTS public.trip_copilot_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  trip_id uuid NOT NULL REFERENCES public.tourism_trips(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  input_mode text NOT NULL DEFAULT 'text' CHECK (input_mode IN ('text', 'audio', 'shortcut')),
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  artifact jsonb NULL,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_copilot_messages_trip_created
  ON public.trip_copilot_messages (trip_id, created_at ASC);

ALTER TABLE public.trip_copilot_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_copilot_messages FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "trip_copilot_messages_service_all" ON public.trip_copilot_messages;
CREATE POLICY "trip_copilot_messages_service_all"
  ON public.trip_copilot_messages
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 3. Feed de Memórias da Viagem (privado da reserva, com suporte a templates Threads / Carrossel / Viagem + localização)
CREATE TABLE IF NOT EXISTS public.trip_memory_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  trip_id uuid NOT NULL REFERENCES public.tourism_trips(id) ON DELETE CASCADE,
  author_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text NOT NULL,
  author_avatar_url text NULL,
  template_type text NOT NULL DEFAULT 'thread' CHECK (template_type IN ('thread', 'carousel', 'travel_editorial', 'boarding_stamp', 'immersive_story')),
  caption text NOT NULL DEFAULT '',
  media_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  location_name text NULL,
  location_lat double precision NULL,
  location_lng double precision NULL,
  visited_at timestamptz NULL,
  itinerary_day integer NULL,
  visibility text NOT NULL DEFAULT 'trip_only' CHECK (visibility IN ('trip_only', 'public_opt_in')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_memory_posts_trip_created
  ON public.trip_memory_posts (trip_id, created_at DESC);

ALTER TABLE public.trip_memory_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_memory_posts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "trip_memory_posts_service_all" ON public.trip_memory_posts;
CREATE POLICY "trip_memory_posts_service_all"
  ON public.trip_memory_posts
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 4. Payloads estruturados em mensagens de tickets (propostas, simulações, novos voos e aceite "OK" do cliente)
ALTER TABLE public.ticket_messages
  ADD COLUMN IF NOT EXISTS structured_payload jsonb NULL,
  ADD COLUMN IF NOT EXISTS client_decision text NULL CHECK (client_decision IN ('pending', 'accepted', 'declined')),
  ADD COLUMN IF NOT EXISTS client_decision_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS client_decision_note text NULL;

-- 5. Compatibilidade do contexto tourism_trip em support_tickets e acesso via magic token
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'support_tickets_context_type_check'
  ) THEN
    ALTER TABLE public.support_tickets DROP CONSTRAINT support_tickets_context_type_check;
  END IF;
  ALTER TABLE public.support_tickets
    ADD CONSTRAINT support_tickets_context_type_check
    CHECK (context_type IN ('order', 'rma', 'general', 'tourism_trip'));
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;

ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS description text NULL,
  ADD COLUMN IF NOT EXISTS requester_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.support_tickets
  ALTER COLUMN customer_id DROP NOT NULL;

ALTER TABLE public.ticket_messages
  ALTER COLUMN sender_id DROP NOT NULL;

-- 6. Trava Zero-Trust também na RPC pública get_public_tourism_voucher_by_token
CREATE OR REPLACE FUNCTION public.get_public_tourism_voucher_by_token(p_public_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
SET row_security = off
AS $$
DECLARE
  v_voucher public.tourism_vouchers%ROWTYPE;
  v_trip public.tourism_trips%ROWTYPE;
  v_store public.stores%ROWTYPE;
  v_passengers JSONB := '[]'::jsonb;
  v_released_mirror BOOLEAN := false;
BEGIN
  IF p_public_token IS NULL OR length(p_public_token) < 8 OR length(p_public_token) > 160 THEN
    RETURN NULL;
  END IF;
  SELECT v.* INTO v_voucher
    FROM public.tourism_vouchers AS v
   WHERE v.public_token = p_public_token
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT t.* INTO v_trip FROM public.tourism_trips AS t WHERE t.id = v_voucher.trip_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Trava manual obrigatória: voucher só abre via link público se liberado pelo agente
  v_released_mirror := COALESCE(
    (v_trip.portal_content -> 'released_voucher_ids') ? (v_voucher.id::text),
    false
  );
  IF NOT (COALESCE(v_voucher.is_released_to_client, false) OR v_released_mirror) THEN
    RETURN NULL;
  END IF;

  SELECT s.* INTO v_store FROM public.stores AS s WHERE s.id = v_voucher.store_id;

  SELECT COALESCE(jsonb_agg(
    CASE
      WHEN jsonb_typeof(item.value) = 'string' THEN jsonb_build_object('name', item.value #>> '{}')
      ELSE jsonb_strip_nulls(jsonb_build_object(
        'name', NULLIF(btrim(item.value ->> 'name'), ''),
        'document', NULLIF(btrim(item.value ->> 'document'), ''),
        'seat', NULLIF(btrim(item.value ->> 'seat'), '')
      ))
    END
  ), '[]'::jsonb)
    INTO v_passengers
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_voucher.passengers) = 'array' THEN v_voucher.passengers ELSE '[]'::jsonb END) AS item(value);

  RETURN jsonb_build_object(
    'voucher', jsonb_build_object(
      'id', v_voucher.id,
      'trip_id', v_voucher.trip_id,
      'public_token', v_voucher.public_token,
      'voucher_code', v_voucher.voucher_code,
      'voucher_type', v_voucher.voucher_type,
      'template', v_voucher.template,
      'destination', v_voucher.destination,
      'cover_image_url', v_voucher.cover_image_url,
      'emergency_contacts', CASE WHEN jsonb_typeof(v_voucher.emergency_contacts) = 'array' THEN v_voucher.emergency_contacts ELSE '[]'::jsonb END,
      'passengers', v_passengers,
      'flights', CASE WHEN jsonb_typeof(v_voucher.flights) = 'array' THEN v_voucher.flights ELSE '[]'::jsonb END,
      'hotels', CASE WHEN jsonb_typeof(v_voucher.hotels) = 'array' THEN v_voucher.hotels ELSE '[]'::jsonb END,
      'transfers', CASE WHEN jsonb_typeof(v_voucher.transfers) = 'array' THEN v_voucher.transfers ELSE '[]'::jsonb END,
      'tours', CASE WHEN jsonb_typeof(v_voucher.tours) = 'array' THEN v_voucher.tours ELSE '[]'::jsonb END,
      'insurance', CASE WHEN jsonb_typeof(v_voucher.insurance) = 'object' THEN v_voucher.insurance ELSE '{}'::jsonb END,
      'observations', NULL,
      'pdf_url', v_voucher.pdf_url,
      'created_at', v_voucher.created_at
    ),
    'trip', jsonb_build_object(
      'id', v_trip.id,
      'store_id', v_trip.store_id,
      'trip_number', v_trip.trip_number,
      'title', v_trip.title,
      'destination_city', v_trip.destination_city,
      'travel_start_date', v_trip.travel_start_date,
      'travel_end_date', v_trip.travel_end_date
    ),
    'store', jsonb_build_object(
      'name', COALESCE(v_store.name, ''),
      'logo_url', v_store.logo_url,
      'whatsapp_phone', COALESCE(v_store.settings ->> 'whatsapp_phone', v_store.settings ->> 'phone')
    )
  );
END;
$$;


