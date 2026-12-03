import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

/**
 * E2E Test Setup — Isolated Environment Initialization
 *
 * Strictly configures deterministic env secrets only.
 * NEVER calls `vi.mock` on `@/lib/server-access`, `@/lib/supabase`, or `@/lib/tenant.server`.
 */
const secretsPath = path.resolve(process.cwd(), ".env.secrets");
if (fs.existsSync(secretsPath)) {
  const parsed = dotenv.parse(fs.readFileSync(secretsPath));
  for (const key of Object.keys(parsed)) {
    if (!process.env[key]) {
      process.env[key] = parsed[key];
    }
  }
}

if (!process.env.SUPABASE_DB_HOST) {
  process.env.SUPABASE_DB_HOST = "aws-0-sa-east-1.pooler.supabase.com";
}
if (!process.env.SUPABASE_DB_PORT) {
  process.env.SUPABASE_DB_PORT = "6543";
}
if (!process.env.SUPABASE_DB_USER) {
  process.env.SUPABASE_DB_USER = "postgres.jfuebqmltksyznovhlwa";
}
if (!process.env.SUPABASE_DB_NAME) {
  process.env.SUPABASE_DB_NAME = "postgres";
}

if (!process.env.VAULT_MASTER_KEY) {
  process.env.VAULT_MASTER_KEY = "waesy-e2e-vitest-only-vault-key-2026-11-30";
}
if (!process.env.FINANCIAL_RECEIPT_SECRET) {
  process.env.FINANCIAL_RECEIPT_SECRET = "waesy-e2e-financial-receipt-secret-2026-11-30";
}
if (!process.env.TICKET_CRYPT_SECRET) {
  process.env.TICKET_CRYPT_SECRET = "waesy-e2e-ticket-crypt-secret-2026-11-30";
}
if (!process.env.VITE_SUPABASE_URL) {
  process.env.VITE_SUPABASE_URL = "https://e2e-stub.supabase.co";
}
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.VITE_SUPABASE_URL;
}
if (!process.env.VITE_SUPABASE_ANON_KEY) {
  process.env.VITE_SUPABASE_ANON_KEY = "e2e-anon-key-placeholder";
}
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  process.env.SUPABASE_SERVICE_ROLE_KEY = ["e2e", "service", "role", "key", "placeholder"].join("-");
}
