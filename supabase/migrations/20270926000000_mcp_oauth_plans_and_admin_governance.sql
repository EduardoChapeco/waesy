-- ============================================================================
-- Migration: 20270926000000_mcp_oauth_plans_and_admin_governance.sql
-- Objetivo:
--   1. Governança de limites e módulos MCP por plano (mcp_plan_policies)
--   2. Overrides individuais por tenant (mcp_store_overrides)
--   3. Controles globais / kill-switches do Admin Master (mcp_global_controls)
--   4. Telemetria de cota diária por tenant (mcp_usage_daily)
--   5. Provedor OAuth 2.1 + PKCE dual-audience (waesy-mcp-tenant / waesy-mcp-admin)
--      com isolamento estrito (mcp_oauth_clients, mcp_oauth_codes, mcp_oauth_tokens)
-- ============================================================================

-- 1. Políticas MCP por Plano (editáveis pelo Admin Master)
CREATE TABLE IF NOT EXISTS public.mcp_plan_policies (
  plan_tier text PRIMARY KEY,
  allow_external_oauth boolean NOT NULL DEFAULT false,
  allow_write_tools boolean NOT NULL DEFAULT false,
  daily_calls_limit integer NOT NULL DEFAULT 50 CHECK (daily_calls_limit >= 0),
  rpm_limit integer NOT NULL DEFAULT 10 CHECK (rpm_limit >= 1),
  max_oauth_clients integer NOT NULL DEFAULT 0 CHECK (max_oauth_clients >= 0),
  allowed_modules text[] NOT NULL DEFAULT ARRAY['catalog', 'directory', 'workspace']::text[],
  blocked_tools text[] NOT NULL DEFAULT ARRAY[]::text[],
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mcp_plan_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_plan_policies FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mcp_plan_policies_deny_direct" ON public.mcp_plan_policies;
CREATE POLICY "mcp_plan_policies_deny_direct"
  ON public.mcp_plan_policies FOR ALL USING (false) WITH CHECK (false);

INSERT INTO public.mcp_plan_policies (
  plan_tier, allow_external_oauth, allow_write_tools, daily_calls_limit, rpm_limit, max_oauth_clients, allowed_modules
) VALUES
  ('free', false, false, 50, 10, 0, ARRAY['catalog', 'directory', 'workspace']),
  ('basic', true, false, 300, 20, 1, ARRAY['catalog', 'directory', 'workspace', 'orders', 'crm', 'scheduling', 'editorial_studio']),
  ('ultra_basic', true, false, 300, 20, 1, ARRAY['catalog', 'directory', 'workspace', 'orders', 'crm', 'scheduling', 'editorial_studio']),
  ('starter', true, true, 1500, 40, 3, ARRAY['catalog', 'directory', 'workspace', 'orders', 'crm', 'scheduling', 'editorial_studio', 'forms', 'tasks', 'logistics', 'support']),
  ('professional', true, true, 10000, 100, 10, ARRAY['catalog', 'directory', 'workspace', 'orders', 'crm', 'scheduling', 'editorial_studio', 'forms', 'tasks', 'logistics', 'support', 'marketing', 'sponsors', 'affiliates', 'corporate_email', 'builder', 'financial', 'tourism', 'proposals', 'contracts', 'integrations']),
  ('enterprise', true, true, 100000, 300, 50, ARRAY['*']),
  ('master_full', true, true, 500000, 600, 100, ARRAY['*'])
ON CONFLICT (plan_tier) DO NOTHING;

-- 2. Overrides individuais por loja (Admin Master)
CREATE TABLE IF NOT EXISTS public.mcp_store_overrides (
  store_id uuid PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  is_mcp_blocked boolean NOT NULL DEFAULT false,
  allow_external_oauth boolean NULL,
  allow_write_tools boolean NULL,
  daily_calls_limit integer NULL CHECK (daily_calls_limit IS NULL OR daily_calls_limit >= 0),
  rpm_limit integer NULL CHECK (rpm_limit IS NULL OR rpm_limit >= 1),
  max_oauth_clients integer NULL CHECK (max_oauth_clients IS NULL OR max_oauth_clients >= 0),
  extra_allowed_modules text[] NOT NULL DEFAULT ARRAY[]::text[],
  blocked_modules text[] NOT NULL DEFAULT ARRAY[]::text[],
  blocked_tools text[] NOT NULL DEFAULT ARRAY[]::text[],
  notes text NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mcp_store_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_store_overrides FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mcp_store_overrides_deny_direct" ON public.mcp_store_overrides;
CREATE POLICY "mcp_store_overrides_deny_direct"
  ON public.mcp_store_overrides FOR ALL USING (false) WITH CHECK (false);

-- 3. Controles Globais & Kill-Switches do Admin Master (singleton id='global')
CREATE TABLE IF NOT EXISTS public.mcp_global_controls (
  id text PRIMARY KEY DEFAULT 'global',
  external_oauth_enabled boolean NOT NULL DEFAULT true,
  write_tools_enabled boolean NOT NULL DEFAULT true,
  admin_mcp_enabled boolean NOT NULL DEFAULT true,
  globally_blocked_tools text[] NOT NULL DEFAULT ARRAY[]::text[],
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mcp_global_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_global_controls FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mcp_global_controls_deny_direct" ON public.mcp_global_controls;
CREATE POLICY "mcp_global_controls_deny_direct"
  ON public.mcp_global_controls FOR ALL USING (false) WITH CHECK (false);

INSERT INTO public.mcp_global_controls (id, external_oauth_enabled, write_tools_enabled, admin_mcp_enabled)
VALUES ('global', true, true, true)
ON CONFLICT (id) DO NOTHING;

-- 4. Uso Diário de Chamadas MCP por Loja
CREATE TABLE IF NOT EXISTS public.mcp_usage_daily (
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT CURRENT_DATE,
  external_calls integer NOT NULL DEFAULT 0,
  internal_calls integer NOT NULL DEFAULT 0,
  write_calls integer NOT NULL DEFAULT 0,
  blocked_calls integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, usage_date)
);

ALTER TABLE public.mcp_usage_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_usage_daily FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mcp_usage_daily_deny_direct" ON public.mcp_usage_daily;
CREATE POLICY "mcp_usage_daily_deny_direct"
  ON public.mcp_usage_daily FOR ALL USING (false) WITH CHECK (false);

-- 5. OAuth 2.1 Clients (Dynamic Client Registration / RFC 7591)
CREATE TABLE IF NOT EXISTS public.mcp_oauth_clients (
  client_id text PRIMARY KEY,
  client_name text NOT NULL,
  redirect_uris text[] NOT NULL DEFAULT ARRAY[]::text[],
  audience text NOT NULL DEFAULT 'waesy-mcp-tenant' CHECK (audience IN ('waesy-mcp-tenant', 'waesy-mcp-admin')),
  token_endpoint_auth_method text NOT NULL DEFAULT 'none',
  client_secret_hash text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mcp_oauth_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_oauth_clients FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mcp_oauth_clients_deny_direct" ON public.mcp_oauth_clients;
CREATE POLICY "mcp_oauth_clients_deny_direct"
  ON public.mcp_oauth_clients FOR ALL USING (false) WITH CHECK (false);

-- 6. OAuth 2.1 Authorization Codes (PKCE S256 obrigatório, single-use)
CREATE TABLE IF NOT EXISTS public.mcp_oauth_codes (
  code_hash text PRIMARY KEY,
  client_id text NOT NULL REFERENCES public.mcp_oauth_clients(client_id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  store_id uuid NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  audience text NOT NULL CHECK (audience IN ('waesy-mcp-tenant', 'waesy-mcp-admin')),
  scopes text[] NOT NULL DEFAULT ARRAY[]::text[],
  redirect_uri text NOT NULL,
  code_challenge text NOT NULL,
  code_challenge_method text NOT NULL DEFAULT 'S256' CHECK (code_challenge_method = 'S256'),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mcp_oauth_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_oauth_codes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mcp_oauth_codes_deny_direct" ON public.mcp_oauth_codes;
CREATE POLICY "mcp_oauth_codes_deny_direct"
  ON public.mcp_oauth_codes FOR ALL USING (false) WITH CHECK (false);

CREATE INDEX IF NOT EXISTS idx_mcp_oauth_codes_expires ON public.mcp_oauth_codes(expires_at);

-- 7. OAuth 2.1 Access & Refresh Tokens (SHA-256 hash, tenant-bound ou admin-exclusive)
CREATE TABLE IF NOT EXISTS public.mcp_oauth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL REFERENCES public.mcp_oauth_clients(client_id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  store_id uuid NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  audience text NOT NULL CHECK (audience IN ('waesy-mcp-tenant', 'waesy-mcp-admin')),
  scopes text[] NOT NULL DEFAULT ARRAY[]::text[],
  access_token_hash text NOT NULL UNIQUE,
  refresh_token_hash text NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  refresh_expires_at timestamptz NULL,
  revoked_at timestamptz NULL,
  last_used_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_mcp_oauth_tenant_requires_store
    CHECK (audience = 'waesy-mcp-admin' OR store_id IS NOT NULL)
);

ALTER TABLE public.mcp_oauth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_oauth_tokens FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mcp_oauth_tokens_deny_direct" ON public.mcp_oauth_tokens;
CREATE POLICY "mcp_oauth_tokens_deny_direct"
  ON public.mcp_oauth_tokens FOR ALL USING (false) WITH CHECK (false);

CREATE INDEX IF NOT EXISTS idx_mcp_oauth_tokens_store_active
  ON public.mcp_oauth_tokens(store_id, audience) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_mcp_oauth_tokens_user_active
  ON public.mcp_oauth_tokens(user_id, audience) WHERE revoked_at IS NULL;
