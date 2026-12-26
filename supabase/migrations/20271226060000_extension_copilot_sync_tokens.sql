-- Waesy Copilot Chrome Extension (Sidepanel Manifest v3) Scoped Tokens & Sync Events
-- Never exposes raw Supabase refresh tokens to extension postMessage bridge.
-- Strictly additive: preserves legacy infotravel_extension, whatsapp_extension & infotravel_miner.
BEGIN;

CREATE TABLE IF NOT EXISTS public.extension_session_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  token_prefix text NOT NULL,
  scopes text[] NOT NULL DEFAULT ARRAY['match_contact', 'quick_lead', 'log_interaction', 'checkin_queue', 'flight_scorer'],
  device_label text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_extension_session_tokens_store_profile
  ON public.extension_session_tokens (store_id, profile_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.extension_sync_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (
    channel IN ('whatsapp_web', 'gmail', 'airline_checkin', 'infotravel', 'flight_scorer')
  ),
  external_ref text,
  matched_customer_id uuid REFERENCES public.customers_crm(id) ON DELETE SET NULL,
  matched_lead_id uuid REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  summary text,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_extension_sync_events_store_created
  ON public.extension_sync_events (store_id, channel, created_at DESC);

ALTER TABLE public.extension_session_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extension_session_tokens FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_session_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.extension_session_tokens TO service_role;

ALTER TABLE public.extension_sync_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extension_sync_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_sync_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.extension_sync_events TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
