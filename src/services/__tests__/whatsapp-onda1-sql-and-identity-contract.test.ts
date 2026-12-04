import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildCanonicalPhoneVariants,
  canonicalizeWhatsAppPhoneDigits,
  canonicalizeWhatsAppPhoneE164,
  computeWhatsAppThreadCanonicalKey,
} from "@/lib/whatsapp-canonical-phone";

const ROOT_DIR = process.cwd();
const MIGRATION_PATH = path.join(
  ROOT_DIR,
  "supabase/migrations/20270717000000_whatsapp_chat_ai_onda1_foundation.sql",
);
const HARDENING_MIGRATION_PATH = path.join(
  ROOT_DIR,
  "supabase/migrations/20270718000000_anti_duplication_hardening_master.sql",
);

function readMigrationSql(): string {
  return fs.readFileSync(MIGRATION_PATH, "utf8");
}

function readHardeningMigrationSql(): string {
  return fs.readFileSync(HARDENING_MIGRATION_PATH, "utf8");
}

function extractSqlSection(sql: string, startMarker: string, endMarker?: string): string {
  const startIdx = sql.indexOf(startMarker);
  expect(startIdx, `Missing section marker: ${startMarker}`).toBeGreaterThanOrEqual(0);
  if (!endMarker) return sql.slice(startIdx);
  const endIdx = sql.indexOf(endMarker, startIdx + startMarker.length);
  expect(endIdx, `Missing end marker: ${endMarker}`).toBeGreaterThan(startIdx);
  return sql.slice(startIdx, endIdx);
}

describe("Onda 1 — Track A SQL Foundation & Identity Graph Contract", () => {
  it("keeps migration transactional, idempotent, pgvector-safe, and free of emojis", () => {
    const sql = readMigrationSql();

    expect(sql).toMatch(/\bBEGIN;/);
    expect(sql).toMatch(/\bCOMMIT;/);
    expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
    expect(sql).toContain("CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;");
    expect(sql).toContain("SET LOCAL search_path = public, extensions;");

    // Zero emojis per AGENTS.md B.8
    expect(sql).not.toMatch(/\p{Extended_Pictographic}/u);

    // Every CREATE TABLE / INDEX / SEQUENCE / TRIGGER / POLICY must be idempotent
    const createTables = sql.match(/CREATE\s+TABLE\b/gi) ?? [];
    const createTablesIfNotExists = sql.match(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/gi) ?? [];
    expect(createTablesIfNotExists.length).toBe(createTables.length);

    const createIndexes = sql.match(/CREATE\s+(?:UNIQUE\s+)?INDEX\b/gi) ?? [];
    const createIndexesIfNotExists = sql.match(/CREATE\s+(?:UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\b/gi) ?? [];
    expect(createIndexesIfNotExists.length).toBe(createIndexes.length);

    const triggerNames = [...sql.matchAll(/CREATE\s+TRIGGER\s+([a-z0-9_]+)/gi)].map((m) => m[1]);
    expect(triggerNames.length).toBeGreaterThanOrEqual(6);
    for (const trg of triggerNames) {
      expect(sql).toContain(`DROP TRIGGER IF EXISTS ${trg}`);
    }

    const policyNames = [...sql.matchAll(/CREATE\s+POLICY\s+([a-z0-9_]+)/gi)].map((m) => m[1]);
    expect(policyNames.length).toBeGreaterThanOrEqual(16);
    for (const pol of policyNames) {
      expect(sql).toContain(`DROP POLICY IF EXISTS ${pol}`);
    }
  });

  it("hardens chat_messages with deterministic chronological ingested_seq, guarded store_id, occurred_at, crypto_aad_thread_id, media retry, and idempotency_key", () => {
    const sql = readMigrationSql();
    const section = extractSqlSection(
      sql,
      "-- 2. CHAT_MESSAGES HARDENING",
      "-- 3. IDENTITY GRAPH",
    );

    expect(section).toContain("CREATE SEQUENCE IF NOT EXISTS public.chat_messages_ingested_seq_seq;");
    expect(section).toContain("ORDER BY created_at ASC, id ASC");
    expect(section).toContain("ALTER COLUMN ingested_seq SET NOT NULL");
    expect(section).toContain("ALTER SEQUENCE public.chat_messages_ingested_seq_seq OWNED BY public.chat_messages.ingested_seq;");

    // occurred_at must be backfilled from created_at BEFORE setting DEFAULT now() + NOT NULL
    const backfillIdx = section.indexOf("SET occurred_at = COALESCE(created_at, now())");
    const notNullIdx = section.indexOf("ALTER COLUMN occurred_at SET NOT NULL");
    expect(backfillIdx).toBeGreaterThan(-1);
    expect(notNullIdx).toBeGreaterThan(backfillIdx);

    expect(section).toContain("ADD COLUMN IF NOT EXISTS crypto_aad_thread_id UUID");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS media_hydration_status TEXT NOT NULL DEFAULT 'none'");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS media_retry_count INTEGER NOT NULL DEFAULT 0");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS media_next_retry_at TIMESTAMPTZ");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS media_last_error TEXT");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS idempotency_key TEXT");

    expect(section).toContain("CHECK (media_hydration_status IN ('none', 'pending_retry', 'hydrated', 'failed_permanent'))");
    expect(section).toContain("CHECK (delivery_status IN ('queued', 'sending', 'accepted', 'sent', 'delivered', 'read', 'failed'))");
    expect(section).toContain("CHECK (store_id IS NOT NULL OR channel IS NULL)");

    // Trigger enforces store_id on tenant/channel threads without breaking direct_p2p / ai_assistant
    expect(section).toContain("COALESCE(v_thread.context_type, '') IN ('whatsapp', 'instagram', 'mercadolivre', 'email')");
    expect(section).toContain("COALESCE(v_thread.thread_type, '') IN ('store', 'group', 'channel', 'support')");
    expect(section).toContain("USING ERRCODE = '23502'");

    // Crypto AAD preservation on INSERT & UPDATE
    expect(section).toContain("IF NEW.message LIKE 'waesy-msg:v2:%' THEN");
    expect(section).toContain("NEW.crypto_aad_thread_id := COALESCE(NEW.crypto_aad_thread_id, NEW.thread_id);");
    expect(section).toContain("IF OLD.crypto_aad_thread_id IS NOT NULL AND NEW.crypto_aad_thread_id IS NULL THEN");
    expect(section).toContain("NEW.crypto_aad_thread_id := COALESCE(NEW.crypto_aad_thread_id, OLD.crypto_aad_thread_id, OLD.thread_id);");

    // Partial unique & cursor indexes
    expect(section).toContain("idx_chat_messages_thread_ingested_seq");
    expect(section).toContain("idx_chat_messages_store_ingested_seq");
    expect(section).toContain("uq_chat_messages_store_idempotency_key");
    expect(section).toContain("ON public.chat_messages (store_id, idempotency_key)");
    expect(section).toContain("WHERE store_id IS NOT NULL AND idempotency_key IS NOT NULL");
    expect(section).toContain("idx_chat_messages_media_pending_retry");
  });

  it("enforces customers_crm SSOT pre-dedup + FK rebinding, contact_channel_aliases, chat_thread_identities, and chat_threads AI/Meta24h columns", () => {
    const sql = readMigrationSql();
    const section = extractSqlSection(
      sql,
      "-- 3. IDENTITY GRAPH",
      "-- 4. ENTERPRISE AI / RAG SCHEMA",
    );

    // customers_crm columns & pre-dedup before unique index
    expect(section).toContain("ADD COLUMN IF NOT EXISTS canonical_phone_e164 TEXT");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS name_locked_by_staff BOOLEAN NOT NULL DEFAULT false");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS opt_out BOOLEAN NOT NULL DEFAULT false");

    const preDedupIdx = section.indexOf("Safe pre-deduplication & FK rebinding BEFORE creating uq_customers_crm_store_canonical_phone");
    const uniquePhoneIdx = section.indexOf("CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_crm_store_canonical_phone");
    expect(preDedupIdx).toBeGreaterThan(-1);
    expect(uniquePhoneIdx).toBeGreaterThan(preDedupIdx);
    expect(section).toContain("WHERE canonical_phone_e164 IS NOT NULL AND deleted_at IS NULL");

    // Rebinds all key FK tables during customers_crm dedup
    for (const fkEntry of [
      "leads_crm:customer_id",
      "travel_contracts:customer_id",
      "contracts:customer_id",
      "travel_quotes:customer_id",
      "travel_proposals:customer_id",
      "crm_cadence_enrollments:customer_id",
      "chat_threads:crm_customer_id",
      "whatsapp_contact_identities:crm_customer_id",
    ]) {
      expect(section).toContain(fkEntry);
    }

    // contact_channel_aliases & chat_thread_identities
    expect(section).toContain("CREATE TABLE IF NOT EXISTS public.contact_channel_aliases");
    expect(section).toContain("UNIQUE (store_id, channel, alias_type, alias_value)");
    expect(section).toContain("CHECK (alias_type IN ('phone_e164', 'whatsapp_lid', 'whatsapp_jid', 'instagram_scoped_id'))");

    expect(section).toContain("CREATE TABLE IF NOT EXISTS public.chat_thread_identities");
    expect(section).toContain("UNIQUE (store_id, channel, identity_key)");

    expect(section).toContain("ALTER TABLE public.whatsapp_contact_identities");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS crm_customer_id UUID REFERENCES public.customers_crm(id)");

    // chat_threads AI/Meta24h/opt-out & archived canonical_key clearing
    expect(section).toContain("ADD COLUMN IF NOT EXISTS meta_window_expires_at TIMESTAMPTZ");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS handoff_mode TEXT NOT NULL DEFAULT 'ai_auto'");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS ai_paused_until TIMESTAMPTZ");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS opt_out BOOLEAN NOT NULL DEFAULT false");
    expect(section).toContain("ADD COLUMN IF NOT EXISTS opt_out_at TIMESTAMPTZ");
    expect(section).toContain("IF NEW.status = 'archived' OR COALESCE(NEW.metadata, '{}'::jsonb) ? 'merged_into' THEN");
    expect(section).toContain("NEW.canonical_key := NULL;");
  });

  it("creates Enterprise AI/RAG tables, hybrid RRF search RPC, and expands crm_cadence_enrollments status CHECK", () => {
    const sql = readMigrationSql();
    const section = extractSqlSection(
      sql,
      "-- 4. ENTERPRISE AI / RAG SCHEMA",
      "-- 5. UPGRADE merge_duplicate_chat_threads",
    );

    expect(section).toContain("CREATE TABLE IF NOT EXISTS public.ai_conversation_sessions");
    for (const fsmState of [
      "triage",
      "discovery",
      "rag_answering",
      "proposal_or_cart",
      "objection_handling",
      "closing_or_booking",
      "human_handoff",
      "followup_cadence",
      "opt_out_closed",
    ]) {
      expect(section).toContain(`'${fsmState}'`);
    }
    expect(section).toContain("UNIQUE (store_id, thread_id)");

    expect(section).toContain("CREATE TABLE IF NOT EXISTS public.ai_message_debounce_buffers");
    expect(section).toContain("CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_debounce_active_thread");
    expect(section).toContain("ON public.ai_message_debounce_buffers (store_id, thread_id)");
    expect(section).toContain("WHERE status IN ('buffering', 'processing')");

    expect(section).toContain("CREATE TABLE IF NOT EXISTS public.whatsapp_smart_templates");
    expect(section).toContain("UNIQUE (store_id, slug)");

    expect(section).toContain("CREATE TABLE IF NOT EXISTS public.ai_decision_traces");
    expect(section).toContain("CREATE TABLE IF NOT EXISTS public.store_knowledge_documents");
    expect(section).toContain("CREATE TABLE IF NOT EXISTS public.store_knowledge_chunks");
    expect(section).toContain("fts TSVECTOR GENERATED ALWAYS AS (to_tsvector('portuguese', content)) STORED");
    expect(section).toContain("embedding vector(1536)");
    expect(section).toContain("USING gin (fts)");
    expect(section).toContain("USING hnsw (embedding vector_cosine_ops)");

    expect(section).toContain("CREATE OR REPLACE FUNCTION public.search_store_knowledge_hybrid");
    expect(section).toContain("SECURITY DEFINER");
    expect(section).toContain("SET search_path = public, extensions, pg_temp");
    expect(section).toContain("REVOKE ALL ON FUNCTION public.search_store_knowledge_hybrid(UUID, TEXT, vector, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;");
    expect(section).toContain("GRANT EXECUTE ON FUNCTION public.search_store_knowledge_hybrid(UUID, TEXT, vector, INTEGER, INTEGER) TO service_role;");

    expect(section).toContain("chk_crm_cadence_enrollments_status_v2");
    expect(section).toContain("'stopped_by_opt_out', 'cancelled'");
  });

  it("enforces strict deny-by-default RLS (ENABLE + FORCE) and server-only write locks on all new tables", () => {
    const sql = readMigrationSql();

    const newTables = [
      "contact_channel_aliases",
      "chat_thread_identities",
      "ai_conversation_sessions",
      "ai_message_debounce_buffers",
      "whatsapp_smart_templates",
      "ai_decision_traces",
      "store_knowledge_documents",
      "store_knowledge_chunks",
      "legacy_whatsapp_outbox_queue_quarantine",
    ];

    for (const table of newTables) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
      expect(sql).toContain(`ALTER TABLE public.${table} FORCE ROW LEVEL SECURITY;`);
    }

    // Staff-facing policies must gate on is_platform_admin() OR is_store_staff(store_id)
    const staffScopedTables = newTables.filter((t) => t !== "legacy_whatsapp_outbox_queue_quarantine");
    for (const table of staffScopedTables) {
      const policyBlockMatch = sql.match(new RegExp(`ON public\\.${table}[\\s\\S]{0,260}is_store_staff\\(store_id\\)`));
      expect(policyBlockMatch, `Missing is_store_staff(store_id) guard on ${table}`).not.toBeNull();
    }

    // Server-owned tables explicitly deny client INSERT/UPDATE/DELETE
    for (const serverOwnedTable of [
      "contact_channel_aliases",
      "chat_thread_identities",
      "ai_message_debounce_buffers",
      "ai_decision_traces",
    ]) {
      expect(sql).toContain(`${serverOwnedTable}_deny_insert`);
      expect(sql).toContain(`${serverOwnedTable}_deny_update`);
      expect(sql).toContain(`${serverOwnedTable}_deny_delete`);
    }

    expect(sql).toContain("CREATE POLICY legacy_outbox_quarantine_deny_client ON public.legacy_whatsapp_outbox_queue_quarantine");
    expect(sql).toContain("FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)");
  });

  it("upgrades merge_duplicate_chat_threads with deadlock-free locking, AAD preservation, 4-way dedup, relinking, and zero message mutation", () => {
    const sql = readMigrationSql();
    const section = extractSqlSection(
      sql,
      "-- 5. UPGRADE merge_duplicate_chat_threads",
      "-- 6. CANONICAL THREAD & IDENTITY RPC",
    );

    // Deadlock-free lock order
    expect(section).toContain("v_first_id := LEAST(p_keeper_id, p_orphan_id);");
    expect(section).toContain("v_second_id := GREATEST(p_keeper_id, p_orphan_id);");

    // Preserve AAD BEFORE updating thread_id
    const preserveAadIdx = section.indexOf("SET crypto_aad_thread_id = COALESCE(crypto_aad_thread_id, thread_id)");
    const moveMsgsIdx = section.indexOf("SET thread_id = p_keeper_id,");
    expect(preserveAadIdx).toBeGreaterThan(-1);
    expect(moveMsgsIdx).toBeGreaterThan(preserveAadIdx);

    // Must NOT delete orphan chat_conversation_keys
    expect(section).not.toMatch(/DELETE\s+FROM\s+public\.chat_conversation_keys/i);

    // 4-way deduplication before moving messages
    expect(section).toContain("o.external_message_id = k.external_message_id");
    expect(section).toContain("o.provider_name = k.provider_name AND o.provider_message_id = k.provider_message_id");
    expect(section).toContain("o.client_message_id = k.client_message_id");
    expect(section).toContain("o.store_id = k.store_id AND o.idempotency_key = k.idempotency_key");

    // Re-links new Onda 1 tables
    expect(section).toContain("UPDATE public.chat_thread_identities");
    expect(section).toContain("public.ai_conversation_sessions");
    expect(section).toContain("public.ai_message_debounce_buffers");
    expect(section).toContain("UPDATE public.ai_decision_traces");
    expect(section).toContain("public.chat_thread_tag_assignments");

    // Name lock & safe preview mask without mutating chat_messages.message
    expect(section).toContain("name_locked_by_staff");
    expect(section).toContain("WHEN v_last_raw_msg LIKE 'waesy-msg:%' THEN");
    expect(section).toContain("ELSE '[Mensagem protegida]'");
    expect(section).toContain("REVOKE ALL ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) FROM PUBLIC, anon, authenticated;");
    expect(section).toContain("GRANT EXECUTE ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) TO service_role;");
  });

  it("defines upsert_canonical_chat_thread with sorted advisory locks, @lid<->E.164 merge, and SSOT linkage", () => {
    const sql = readMigrationSql();
    const section = extractSqlSection(
      sql,
      "-- 6. CANONICAL THREAD & IDENTITY RPC",
      "-- 7. LEGACY BACKFILL + QUARANTINE",
    );

    expect(section).toContain("CREATE OR REPLACE FUNCTION public.upsert_canonical_chat_thread(");
    for (const param of [
      "p_store_id UUID",
      "p_channel TEXT DEFAULT 'whatsapp'",
      "p_external_chat_id TEXT DEFAULT NULL",
      "p_phone_raw TEXT DEFAULT NULL",
      "p_lid TEXT DEFAULT NULL",
      "p_contact_name TEXT DEFAULT NULL",
      "p_avatar_url TEXT DEFAULT NULL",
      "p_is_group BOOLEAN DEFAULT false",
      "p_group_subject TEXT DEFAULT NULL",
      "p_metadata JSONB DEFAULT '{}'::jsonb",
    ]) {
      expect(section).toContain(param);
    }

    expect(section).toContain("PERFORM pg_advisory_xact_lock(LEAST(v_lock_a, v_lock_b));");
    expect(section).toContain("PERFORM pg_advisory_xact_lock(GREATEST(v_lock_a, v_lock_b));");
    expect(section).toContain("PERFORM public.merge_duplicate_chat_threads(v_thread_id, v_lid_thread_id);");
    expect(section).toContain("INSERT INTO public.contact_channel_aliases");
    expect(section).toContain("INSERT INTO public.chat_thread_identities");
    expect(section).toContain("UPDATE public.whatsapp_contact_identities");
    expect(section).toContain("UPDATE public.leads_crm");
    expect(section).toContain("'thread_id', v_thread_id");
    expect(section).toContain("'crm_customer_id', v_customer_id");
    expect(section).toContain("'canonical_key', v_canonical_key");
    expect(section).toContain("'created', v_created");

    expect(section).toContain(
      "REVOKE ALL ON FUNCTION public.upsert_canonical_chat_thread(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, JSONB) FROM PUBLIC, anon, authenticated;",
    );
    expect(section).toContain(
      "GRANT EXECUTE ON FUNCTION public.upsert_canonical_chat_thread(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, JSONB) TO service_role;",
    );
  });

  it("backfills & deprecates writes on whatsapp_leads, crm_leads, and whatsapp_outbox_queue while keeping SELECT open and leaving whatsapp_webhook_inbox unblocked in Onda 1", () => {
    const sql = readMigrationSql();
    const section = extractSqlSection(
      sql,
      "-- 7. LEGACY BACKFILL + QUARANTINE",
    );

    expect(section).toContain("CREATE TABLE IF NOT EXISTS public.legacy_whatsapp_outbox_queue_quarantine");
    expect(section).toContain("WHEN 'queued' THEN 'pending'");
    expect(section).toContain("INSERT INTO public.whatsapp_outbox");
    expect(section).toContain("ON CONFLICT (store_id, idempotency_key) DO NOTHING");
    expect(section).toContain("INSERT INTO public.leads_crm");
    expect(section).toContain("status NOT IN ('won', 'converted', 'closed', 'lost', 'archived', 'ignored', 'disqualified')");

    // Write-blocking triggers ONLY BEFORE INSERT OR UPDATE on the 3 deprecated tables
    expect(section).toContain("RAISE EXCEPTION 'LEGACY_TABLE_WRITE_DEPRECATED: use canonical table instead of public.%', TG_TABLE_NAME");
    expect(section).toContain("BEFORE INSERT OR UPDATE ON public.whatsapp_leads");
    expect(section).toContain("BEFORE INSERT OR UPDATE ON public.crm_leads");
    expect(section).toContain("BEFORE INSERT OR UPDATE ON public.whatsapp_outbox_queue");

    // Must preserve SELECT (no DELETE/SELECT block) and NEVER block whatsapp_webhook_inbox in Onda 1
    expect(section).not.toMatch(/BEFORE\s+SELECT/i);
    expect(sql).not.toMatch(/ON\s+public\.whatsapp_webhook_inbox\b/i);
  });

  it("matches canonicalizeWhatsAppPhoneE164 and computeWhatsAppThreadCanonicalKey rules with SQL canonicalize_phone_e164", () => {
    const storeId = "11111111-1111-4111-8111-111111111111";

    // BR 8-digit vs 9-digit vs +55 vs JID with :device suffix
    expect(canonicalizeWhatsAppPhoneE164("554999123456")).toBe("+5549999123456");
    expect(canonicalizeWhatsAppPhoneE164("+5549999123456")).toBe("+5549999123456");
    expect(canonicalizeWhatsAppPhoneE164("554999123456:14@s.whatsapp.net")).toBe("+5549999123456");
    expect(canonicalizeWhatsAppPhoneE164("04999123456")).toBe("+5549999123456");
    expect(canonicalizeWhatsAppPhoneE164("00554999123456")).toBe("+5549999123456");

    // @lid, @g.us, @broadcast must NOT normalize to a phone number
    expect(canonicalizeWhatsAppPhoneE164("198273645561234@lid")).toBeNull();
    expect(canonicalizeWhatsAppPhoneE164("120363044556677889@g.us")).toBeNull();
    expect(canonicalizeWhatsAppPhoneE164("status@broadcast")).toBeNull();
    expect(canonicalizeWhatsAppPhoneDigits("198273645561234@lid")).toBe("");

    // Variants include both 13-digit and legacy 12-digit forms
    const variants = buildCanonicalPhoneVariants("+5549999123456");
    expect(variants).toContain("5549999123456");
    expect(variants).toContain("+5549999123456");
    expect(variants).toContain("554999123456");
    expect(variants).toContain("+554999123456");

    // Canonical thread keys match SQL compute_chat_thread_canonical_key
    expect(
      computeWhatsAppThreadCanonicalKey({
        storeId,
        contextType: "whatsapp",
        threadType: "store",
        phone: "554999123456",
      }),
    ).toBe(`${storeId}|dm|5549999123456`);

    expect(
      computeWhatsAppThreadCanonicalKey({
        storeId,
        contextType: "whatsapp",
        threadType: "store",
        whatsappLid: "198273645561234@lid",
      }),
    ).toBe(`${storeId}|lid|198273645561234@lid`);

    expect(
      computeWhatsAppThreadCanonicalKey({
        storeId,
        contextType: "whatsapp",
        threadType: "group",
        entityId: "120363044556677889",
        isGroup: true,
      }),
    ).toBe(`${storeId}|group|120363044556677889@g.us`);
  });

  it("P0: protects chat_conversation_keys from ON DELETE CASCADE via ON DELETE RESTRICT and BEFORE DELETE AAD trigger", () => {
    const sql = readMigrationSql();
    const section = extractSqlSection(
      sql,
      "-- 2. CHAT_MESSAGES HARDENING",
      "-- 3. IDENTITY GRAPH",
    );

    expect(section).toContain("ADD CONSTRAINT chat_conversation_keys_thread_id_fkey");
    expect(section).toContain("FOREIGN KEY (thread_id) REFERENCES public.chat_threads(id) ON DELETE RESTRICT");
    expect(section).toContain("CREATE OR REPLACE FUNCTION public.trg_chat_threads_prevent_aad_orphan_delete()");
    expect(section).toContain("WHERE m.crypto_aad_thread_id = OLD.id");
    expect(section).toContain("USING ERRCODE = '23503'");
    expect(section).toContain("DROP TRIGGER IF EXISTS trg_chat_threads_prevent_aad_orphan_delete ON public.chat_threads;");
    expect(section).toContain("CREATE TRIGGER trg_chat_threads_prevent_aad_orphan_delete");
    expect(section).toContain("BEFORE DELETE");
  });

  it("P1: isolates non-WhatsApp channels in compute_chat_thread_canonical_key and upsert_canonical_chat_thread without phone coercion", () => {
    const sql = readMigrationSql();
    const identitySection = extractSqlSection(
      sql,
      "-- 3. IDENTITY GRAPH",
      "-- 4. ENTERPRISE AI / RAG SCHEMA",
    );
    const rpcSection = extractSqlSection(
      sql,
      "-- 6. CANONICAL THREAD & IDENTITY RPC",
      "-- 7. LEGACY BACKFILL + QUARANTINE",
    );

    // compute_chat_thread_canonical_key handles non-whatsapp/non-instagram before group/phone coercion
    const computeFn = extractSqlSection(
      identitySection,
      "CREATE OR REPLACE FUNCTION public.compute_chat_thread_canonical_key(",
      "CREATE OR REPLACE FUNCTION public.trg_chat_threads_canonical_key()",
    );
    const nonWaGuardIdx = computeFn.indexOf("IF lower(coalesce(p_context, '')) <> 'whatsapp' THEN");
    const groupDetectIdx = computeFn.indexOf("IF p_type = 'group'");
    expect(nonWaGuardIdx).toBeGreaterThan(-1);
    expect(groupDetectIdx).toBeGreaterThan(nonWaGuardIdx);
    expect(computeFn).toContain("RETURN p_store::text || '|' || lower(btrim(p_context)) || '|' || lower(btrim(p_entity));");

    // upsert_canonical_chat_thread only runs @lid/@g.us/canonicalize_phone_e164(v_ext) for v_channel = 'whatsapp'
    expect(rpcSection).toContain("IF v_channel = 'whatsapp' THEN");
    expect(rpcSection).toContain("ELSIF v_channel = 'whatsapp' THEN");
    expect(rpcSection).toContain("v_canonical_key := p_store_id::text || '|' || v_channel || '|' || lower(btrim(v_ext));");
    expect(rpcSection).toContain("CASE WHEN v_channel = 'whatsapp' AND v_digits <> '' THEN v_digits || '@whatsapp.waesy' ELSE NULL END");
    expect(rpcSection).toContain("RETURNING id, (xmax = 0) INTO v_thread_id, v_created;");
  });

  it("P1: resyncs customers_crm.canonical_phone_e164 on phone UPDATE, consolidates @lid customer merge fields, and upgrades synthetic labels", () => {
    const sql = readMigrationSql();

    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.is_synthetic_contact_label(p_val TEXT)");
    expect(sql).toContain("contato\\s+whatsapp");
    expect(sql).toContain("contato\\s+meta");

    const trgSection = extractSqlSection(
      sql,
      "CREATE OR REPLACE FUNCTION public.trg_customers_crm_sync_canonical_phone()",
      "DROP TRIGGER IF EXISTS trg_customers_crm_sync_canonical_phone",
    );
    expect(trgSection).toContain("NEW.canonical_phone_e164 IS DISTINCT FROM OLD.canonical_phone_e164");
    expect(trgSection).toContain("ELSIF NEW.phone IS DISTINCT FROM OLD.phone");
    expect(trgSection).toContain("AND NEW.canonical_phone_e164 IS NOT DISTINCT FROM OLD.canonical_phone_e164 THEN");
    expect(trgSection).toContain("NEW.canonical_phone_e164 := public.canonicalize_phone_e164(NEW.phone);");

    const rpcSection = extractSqlSection(
      sql,
      "-- 6. CANONICAL THREAD & IDENTITY RPC",
      "-- 7. LEGACY BACKFILL + QUARANTINE",
    );
    const lidMergeBlock = extractSqlSection(
      rpcSection,
      "-- Consolidate @lid-only customer into canonical E.164 customer",
      "UPDATE public.contact_channel_aliases",
    );
    for (const mergedField of [
      "opt_out",
      "whatsapp_opt_out",
      "whatsapp_opt_out_at",
      "name_locked_by_staff",
      "full_name",
      "name",
      "email",
      "document",
      "avatar_url",
      "profile_id",
      "lifetime_lead_count",
      "total_spent_cents",
    ]) {
      expect(lidMergeBlock).toContain(mergedField);
    }
    expect(rpcSection).toContain("public.is_synthetic_contact_label(full_name)");
    expect(rpcSection).toContain("public.is_synthetic_contact_label(guest_name)");
  });

  it("P2: hardens store_knowledge_chunks RLS WITH CHECK, search_store_knowledge_hybrid p_rrf_k clamp, and raced v_created flag", () => {
    const sql = readMigrationSql();
    const aiSection = extractSqlSection(
      sql,
      "-- 4. ENTERPRISE AI / RAG SCHEMA",
      "-- 5. UPGRADE merge_duplicate_chat_threads",
    );

    expect(aiSection).toContain("FROM public.store_knowledge_documents d");
    expect(aiSection).toContain("WHERE d.id = document_id");
    expect(aiSection).toContain("AND d.store_id = store_knowledge_chunks.store_id");
    expect(aiSection).toContain("GREATEST(COALESCE(p_rrf_k, 60), 1)");
  });

  it("P1: reconciles 20270718000000_anti_duplication_hardening_master.sql with transaction guard, tenant auth, REVOKE/GRANT, and canonical_phone_e164 recovery", () => {
    const sql = readHardeningMigrationSql();

    expect(sql).toMatch(/\bBEGIN;/);
    expect(sql).toMatch(/\bCOMMIT;/);
    expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
    expect(sql).not.toMatch(/\p{Extended_Pictographic}/u);

    const dedupFn = extractSqlSection(
      sql,
      "CREATE OR REPLACE FUNCTION public.deduplicate_and_link_lead_to_customer(",
      "-- 4. Upgrade merge_duplicate_chat_threads",
    );
    expect(dedupFn).toContain("IF COALESCE(auth.role(), '') <> 'service_role'");
    expect(dedupFn).toContain("AND NOT (public.is_platform_admin() OR public.is_store_staff(p_store_id)) THEN");
    expect(dedupFn).toContain("RAISE EXCEPTION 'Forbidden';");
    expect(dedupFn).toContain("v_lead_canonical_e164 := public.canonicalize_phone_e164(v_lead.phone);");
    expect(dedupFn).toContain("EXCEPTION WHEN unique_violation THEN");
    expect(dedupFn).toContain("canonical_phone_e164 = v_lead_canonical_e164");
    expect(dedupFn).toContain("REVOKE ALL ON FUNCTION public.deduplicate_and_link_lead_to_customer(uuid, uuid) FROM PUBLIC, anon, authenticated;");
    expect(dedupFn).toContain("GRANT EXECUTE ON FUNCTION public.deduplicate_and_link_lead_to_customer(uuid, uuid) TO authenticated, service_role;");

    const mergeFn = extractSqlSection(
      sql,
      "CREATE OR REPLACE FUNCTION public.merge_duplicate_chat_threads(",
    );
    expect(mergeFn).toContain("public.is_synthetic_contact_label(v_keeper.guest_name)");
    expect(mergeFn).toContain("public.is_synthetic_contact_label(v_orphan.guest_name)");
    expect(mergeFn).toContain("REVOKE ALL ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) FROM PUBLIC, anon, authenticated;");
    expect(mergeFn).toContain("GRANT EXECUTE ON FUNCTION public.merge_duplicate_chat_threads(uuid, uuid) TO service_role;");
  });
});
