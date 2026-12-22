-- Dedicated external MCP grants and attempt ledger. No browser write access;
-- server administers grants after verifying owner consent and membership.
BEGIN;
CREATE TABLE IF NOT EXISTS public.store_mcp_oauth_grants (
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id text NOT NULL CHECK (length(client_id) BETWEEN 1 AND 512),
  access_level text NOT NULL CHECK (access_level IN ('read','operations','full')),
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (store_id, profile_id, client_id)
);
ALTER TABLE public.store_mcp_oauth_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_mcp_oauth_grants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_mcp_oauth_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_mcp_oauth_grants TO service_role;

CREATE TABLE IF NOT EXISTS public.store_mcp_oauth_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_id text NOT NULL,
  tool text NOT NULL,
  idempotency_key uuid,
  status text NOT NULL DEFAULT 'started' CHECK (status IN ('started','succeeded','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (store_id, profile_id, client_id, idempotency_key)
);
ALTER TABLE public.store_mcp_oauth_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_mcp_oauth_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_mcp_oauth_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.store_mcp_oauth_attempts TO service_role;
COMMIT;
NOTIFY pgrst, 'reload schema';
