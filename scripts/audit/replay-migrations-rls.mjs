#!/usr/bin/env node
/**
 * replay-migrations-rls.mjs — Onda 1 (W1-01)
 * Replay from-zero de migrations SQL em banco Postgres descartável local/CI,
 * auditoria de funções SECURITY DEFINER sem search_path e verificação de catálogo RLS.
 *
 * FAIL-CLOSED: recusa qualquer host que não seja localhost/127.0.0.1/postgres (container efêmero).
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");
const DB_URL = process.env.EPHEMERAL_POSTGRES_URL || "";

function assertEphemeralUrl(rawUrl) {
  if (!rawUrl) {
    console.error("REPLAY_BLOCKED: defina EPHEMERAL_POSTGRES_URL apontando para um Postgres descartável local/CI.");
    process.exit(2);
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    console.error("REPLAY_BLOCKED: EPHEMERAL_POSTGRES_URL inválida.");
    process.exit(2);
  }
  const allowedHosts = new Set(["localhost", "127.0.0.1", "postgres", "host.docker.internal"]);
  if (!allowedHosts.has(parsed.hostname)) {
    console.error(`REPLAY_BLOCKED: host "${parsed.hostname}" não é descartável. Recusado por política Zero-Trust.`);
    process.exit(2);
  }
}

function runPsql(args, input = undefined) {
  return execFileSync("psql", [DB_URL, "-v", "ON_ERROR_STOP=1", ...args], {
    encoding: "utf8",
    stdio: [input !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
    ...(input !== undefined ? { input } : {}),
    env: {
      ...process.env,
      PGOPTIONS: [process.env.PGOPTIONS, "-c client_min_messages=warning"]
        .filter(Boolean)
        .join(" "),
    },
  });
}

assertEphemeralUrl(DB_URL);

const files = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();

console.log(`[replay] Iniciando replay from-zero de ${files.length} migrations em Postgres descartável...`);

// Roles mínimas do ecossistema Supabase para replay em Postgres 17 puro
runPsql([
  "-c",
  `
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN CREATE ROLE authenticator NOINHERIT LOGIN; END IF;
  END $$;
  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE SCHEMA IF NOT EXISTS storage;
  CREATE SCHEMA IF NOT EXISTS extensions;
  CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
  CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
  CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;
  DO $$ BEGIN
    EXECUTE format('ALTER DATABASE %I SET search_path TO public, extensions', current_database());
  END $$;
  CREATE OR REPLACE FUNCTION public.uuid_generate_v4() RETURNS uuid LANGUAGE sql VOLATILE AS $$ SELECT extensions.uuid_generate_v4() $$;
  CREATE OR REPLACE FUNCTION public.gen_random_uuid() RETURNS uuid LANGUAGE sql VOLATILE AS $$ SELECT extensions.gen_random_uuid() $$;
  CREATE OR REPLACE FUNCTION public.gen_random_bytes(len integer) RETURNS bytea LANGUAGE sql VOLATILE SET search_path = extensions, pg_temp AS $$ SELECT extensions.gen_random_bytes(len) $$;
  CREATE OR REPLACE FUNCTION public.digest(p_data text, p_type text) RETURNS bytea LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = extensions, pg_temp AS $$ SELECT extensions.digest(convert_to(p_data, 'UTF8'), p_type) $$;
  CREATE OR REPLACE FUNCTION public.digest(p_data bytea, p_type text) RETURNS bytea LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = extensions, pg_temp AS $$ SELECT extensions.digest(p_data, p_type) $$;
  CREATE OR REPLACE FUNCTION public.hmac(p_data text, p_key text, p_type text) RETURNS bytea LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = extensions, pg_temp AS $$ SELECT extensions.hmac(convert_to(p_data, 'UTF8'), convert_to(p_key, 'UTF8'), p_type) $$;
  CREATE OR REPLACE FUNCTION public.hmac(p_data bytea, p_key bytea, p_type text) RETURNS bytea LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = extensions, pg_temp AS $$ SELECT extensions.hmac(p_data, p_key, p_type) $$;
  CREATE OR REPLACE FUNCTION public.unaccent(p_text text) RETURNS text LANGUAGE sql STABLE STRICT SET search_path = extensions, pg_temp AS $$ SELECT extensions.unaccent(p_text) $$;
  CREATE TABLE IF NOT EXISTS auth.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text,
    encrypted_password text,
    raw_app_meta_data jsonb DEFAULT '{}'::jsonb,
    raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
    role text DEFAULT 'authenticated',
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS auth.identities (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
    identity_data jsonb DEFAULT '{}'::jsonb,
    provider text,
    provider_id text,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS auth.sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS auth.refresh_tokens (
    id bigserial PRIMARY KEY,
    token text,
    user_id text,
    session_id uuid REFERENCES auth.sessions(id) ON DELETE CASCADE,
    revoked boolean DEFAULT false,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS auth.mfa_factors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
    friendly_name text,
    factor_type text,
    status text,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS storage.buckets (
    id text PRIMARY KEY,
    name text NOT NULL,
    public boolean DEFAULT false,
    file_size_limit bigint,
    allowed_mime_types text[],
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS storage.objects (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bucket_id text REFERENCES storage.buckets(id),
    name text,
    owner uuid,
    owner_id text,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );
  CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT COALESCE(current_setting('request.jwt.claim.role', true), current_user) $$;
  CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT COALESCE(
      NULLIF(current_setting('request.jwt.claims', true), '')::jsonb,
      jsonb_strip_nulls(jsonb_build_object(
        'sub', NULLIF(current_setting('request.jwt.claim.sub', true), ''),
        'role', NULLIF(current_setting('request.jwt.claim.role', true), ''),
        'email', NULLIF(current_setting('request.jwt.claim.email', true), '')
      ))
    )
  $$;
  CREATE OR REPLACE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
      WHEN name IS NULL OR position('/' IN name) = 0 THEN ARRAY[]::text[]
      ELSE (string_to_array(ltrim(name, '/'), '/'))[1:GREATEST(0, array_length(string_to_array(ltrim(name, '/'), '/'), 1) - 1)]
    END
  $$;
  CREATE OR REPLACE FUNCTION storage.filename(name text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT (string_to_array(ltrim(name, '/'), '/'))[array_length(string_to_array(ltrim(name, '/'), '/'), 1)]
  $$;
  CREATE OR REPLACE FUNCTION storage.extension(name text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
      WHEN name IS NULL OR position('.' IN name) = 0 THEN ''
      ELSE reverse(split_part(reverse(name), '.', 1))
    END
  $$;
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
      CREATE PUBLICATION supabase_realtime;
    END IF;
  END $$;
  CREATE SCHEMA IF NOT EXISTS supabase_migrations;
  CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
    version text PRIMARY KEY,
    statements text[],
    name text
  );
  CREATE SCHEMA IF NOT EXISTS net;
  CREATE TABLE IF NOT EXISTS net._http_response (
    id bigint PRIMARY KEY,
    status_code integer,
    content_type text,
    headers jsonb,
    content text,
    timed_out boolean,
    error_msg text,
    created timestamptz DEFAULT now()
  );
  CREATE OR REPLACE FUNCTION net.http_post(
    url text,
    body jsonb DEFAULT '{}'::jsonb,
    params jsonb DEFAULT '{}'::jsonb,
    headers jsonb DEFAULT '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds integer DEFAULT 5000
  ) RETURNS bigint LANGUAGE sql VOLATILE AS $$ SELECT 1::bigint $$;
  CREATE SCHEMA IF NOT EXISTS vault;
  CREATE TABLE IF NOT EXISTS vault.decrypted_secrets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text,
    description text,
    secret text,
    decrypted_secret text,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );
  `,
]);

let applied = 0;
const failures = [];
for (const file of files) {
  try {
    const rawSql = fs
      .readFileSync(path.join(MIGRATIONS_DIR, file), "utf8")
      .replace(/^\uFEFF/, "")
      .replace(
        /^CREATE\s+EXTENSION\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(?:pg_net|pg_cron)"?[^;]*;/gim,
        "SELECT 1; -- ephemeral skip: unavailable Supabase-managed extension",
      );
    runPsql(["-f", "-"], rawSql);
    applied++;
  } catch (err) {
    const rawErr = String(err?.stderr || err?.message || err);
    const errorLines = rawErr
      .split(/\r?\n/)
      .filter((line) => /ERROR:|FATAL:|DETAIL:|HINT:|LINE \d+:|CONTEXT:/i.test(line));
    failures.push({
      file,
      error: (errorLines.length > 0 ? errorLines.join("\n") : rawErr).slice(-400),
    });
    if (process.env.REPLAY_FAIL_FAST === "1") break;
  }
}

const secdefReport = runPsql([
  "-At",
  "-c",
  `
  SELECT count(*) FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef = true
    AND (p.proconfig IS NULL OR NOT EXISTS (
      SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg LIKE 'search_path=%'
    ));
  `,
]).trim();

const rlsDisabledCount = runPsql([
  "-At",
  "-c",
  `
  SELECT count(*) FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = false;
  `,
]).trim();

const summary = {
  totalMigrations: files.length,
  appliedMigrations: applied,
  failedMigrations: failures.length,
  secdefWithoutSearchPath: Number(secdefReport || 0),
  publicTablesWithoutRls: Number(rlsDisabledCount || 0),
  sampleFailures: failures.slice(0, 10),
};

console.log(JSON.stringify(summary, null, 2));
if (failures.length > 0) {
  process.exit(1);
}
