-- P0-4 Remediation: Lock down public.store_mcp_api_keys against direct PostgREST INSERT/UPDATE.
-- Matches public.mcp_oauth_tokens (20270926000000): all reads/writes strictly via BFF service_role.
BEGIN;

DROP POLICY IF EXISTS store_mcp_api_keys_staff_all ON public.store_mcp_api_keys;
DROP POLICY IF EXISTS store_mcp_api_keys_deny_direct ON public.store_mcp_api_keys;

ALTER TABLE public.store_mcp_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_mcp_api_keys FORCE ROW LEVEL SECURITY;

CREATE POLICY store_mcp_api_keys_deny_direct ON public.store_mcp_api_keys
  FOR ALL
  TO PUBLIC
  USING (false)
  WITH CHECK (false);

REVOKE ALL ON public.store_mcp_api_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_mcp_api_keys TO service_role;

COMMIT;
NOTIFY pgrst, 'reload schema';
