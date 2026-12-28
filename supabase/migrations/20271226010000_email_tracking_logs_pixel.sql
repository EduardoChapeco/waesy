-- Email Open Tracking Pixel (1x1 transparent GIF) — Strictly Additive, Zero-Trust
-- Supports proposals, commercial invoices, contracts, tickets, CRM leads, and corporate emails.
BEGIN;

CREATE TABLE IF NOT EXISTS public.email_tracking_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (
    entity_type IN ('proposal', 'invoice', 'contract', 'ticket', 'crm_lead', 'corporate_email', 'general')
  ),
  entity_id uuid,
  recipient_email text NOT NULL,
  subject text,
  tracking_token text NOT NULL UNIQUE,
  first_opened_at timestamptz,
  last_opened_at timestamptz,
  open_count integer NOT NULL DEFAULT 0 CHECK (open_count >= 0),
  last_ip_hash text,
  last_user_agent text,
  is_proxy_prefetch_suspected boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_tracking_logs_store_entity
  ON public.email_tracking_logs (store_id, entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_tracking_logs_token
  ON public.email_tracking_logs (tracking_token);

ALTER TABLE public.email_tracking_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_tracking_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_tracking_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_tracking_logs TO service_role;

-- Atomic server-side open increment RPC (called only by /api/t/e/$token via service_role)
CREATE OR REPLACE FUNCTION public.record_email_open_pixel(
  p_tracking_token text,
  p_ip_hash text DEFAULT NULL,
  p_user_agent text DEFAULT NULL,
  p_is_proxy boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated integer;
BEGIN
  IF p_tracking_token IS NULL OR length(p_tracking_token) < 16 THEN
    RETURN false;
  END IF;

  UPDATE public.email_tracking_logs
  SET
    first_opened_at = COALESCE(first_opened_at, now()),
    last_opened_at = now(),
    open_count = open_count + 1,
    last_ip_hash = COALESCE(LEFT(p_ip_hash, 128), last_ip_hash),
    last_user_agent = COALESCE(LEFT(p_user_agent, 512), last_user_agent),
    is_proxy_prefetch_suspected = (is_proxy_prefetch_suspected OR COALESCE(p_is_proxy, false)),
    updated_at = now()
  WHERE tracking_token = p_tracking_token
    AND (last_opened_at IS NULL OR last_opened_at < now() - interval '5 seconds');

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.record_email_open_pixel(text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_email_open_pixel(text, text, text, boolean) TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
