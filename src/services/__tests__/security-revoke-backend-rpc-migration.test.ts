import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20270715000000_security_revoke_backend_rpc_and_close_audit_forgery.sql",
  "utf8",
);

const BACKEND_FUNCTIONS = [
  "dispatch_copilot_cron",
  "get_whatsapp_operations_metrics",
  "match_copilot_semantic_memory",
  "get_next_commercial_invoice_number",
  "claim_ai_async_job",
  "finalize_ai_async_job",
  "retry_ai_async_job",
  "request_cancel_ai_async_job",
  "increment_ticket_sold",
  "decrement_ticket_sold",
  "increment_lot_sold_count",
  "increment_sponsor_impressions",
  "close_due_card_invoices",
  "enqueue_due_recurring_billing",
  "claim_crawl_queue_batch",
  "reserve_resource_15min_atomic",
  "log_security_attack_incident",
  "purge_expired_travel_snapshots_and_telemetry",
  "expire_abandoned_classified_boost_payments",
  "get_threads_latest_public_messages",
];

describe("migration 20270715 revoga RPC de backend de anon/authenticated", () => {
  it.each(BACKEND_FUNCTIONS)("lista %s para revogacao", (fn) => {
    expect(migration).toContain(`'${fn}'`);
  });

  it("revoga PUBLIC, anon e authenticated e concede apenas a service_role", () => {
    expect(migration).toContain("FROM PUBLIC");
    expect(migration).toContain("FROM anon");
    expect(migration).toContain("FROM authenticated");
    expect(migration).toContain("TO service_role");
    const sqlWithoutComments = migration.replace(/^\s*--.*$/gm, "");
    expect(sqlWithoutComments).not.toMatch(/GRANT\s+EXECUTE[^;]*TO\s+(anon|authenticated|PUBLIC)/i);
  });

  it("remove INSERT aberto apenas das trilhas de auditoria", () => {
    expect(migration).toContain("'system_audit_logs'");
    expect(migration).toContain("'forensic_audit_events'");
    expect(migration).toContain("DROP POLICY IF EXISTS");
  });

  it("nao usa DROP destrutivo de tabela, coluna ou funcao", () => {
    expect(migration).not.toMatch(/DROP\s+(TABLE|COLUMN|FUNCTION|SCHEMA)/i);
  });

  it("todo chamador de codigo usa o client de service role", () => {
    const callers: Array<[string, RegExp]> = [
      ["src/services/event-tickets.functions.ts", /const supabase = getServerClient\(\)/],
      ["src/services/payment.functions.ts", /const supabase = getServerClient\(\)/],
      ["src/services/events.functions.ts", /const supabase = getServerClient\(\)/],
      ["src/services/news.functions.ts", /const supabase = getServerClient\(\)/],
      ["src/services/commercial-invoices.functions.ts", /const supabase = getServerClient\(\)/],
      ["src/services/atomic-reservations.functions.ts", /const supabase = getServerClient\(\)/],
      ["src/services/security.functions.ts", /const db = getServerClient\(\)/],
      ["src/services/copilot-memory.functions.ts", /const db = getServerClient\(\)/],
      ["src/services/whatsapp-operations-metrics.functions.ts", /getServerClient\(\)/],
    ];
    for (const [file, re] of callers) {
      expect(readFileSync(file, "utf8"), file).toMatch(re);
    }
  });
});
