import { describe, it, expect, beforeEach, vi } from "vitest";
import { execFileSync } from "node:child_process";
import {
  createE2EServerFnShim,
  createSupabasePostgrestStub,
  getWorkerBundleStats,
  readRepoFile,
  repoFileExists,
} from "../helpers/e2e-harness";

let activeSupabaseStub = createSupabasePostgrestStub();

vi.mock("@tanstack/react-start", () => ({
  createServerFn: createE2EServerFnShim,
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => activeSupabaseStub,
  getAnonServerClient: () => activeSupabaseStub,
  SupabaseUnconfiguredError: class extends Error {},
}));

describe("Tier 1 — F1: Worker Bundle Reduction (<24.5 MB)", () => {
  it("dist/_worker.js/index.js exists and stays within 24.5 MB raw and 9.5 MB gzip ceiling", () => {
    const stats = getWorkerBundleStats("dist/_worker.js/index.js");
    expect(stats.exists).toBe(true);
    expect(stats.rawMb).toBeLessThanOrEqual(24.5);
    expect(stats.gzipMb).toBeLessThanOrEqual(9.5);
  });

  it("vite.config.ts defines Cloudflare Pages Nitro preset and SSR browser/recharts shims", () => {
    const viteConfig = readRepoFile("vite.config.ts");
    expect(viteConfig).toContain('preset: "cloudflare-pages"');
    expect(viteConfig).toContain("SSR_CLIENT_ONLY_COMPONENTS");
    expect(viteConfig).toContain("src/lib/server-browser-only-shim.ts");
    expect(viteConfig).toContain("src/lib/server-recharts-shim.ts");
    expect(viteConfig).toContain("src/lib/server-client-noop-shim.ts");
    expect(repoFileExists("src/lib/server-browser-only-shim.ts")).toBe(true);
    expect(repoFileExists("src/lib/server-recharts-shim.ts")).toBe(true);
    expect(repoFileExists("src/lib/server-client-noop-shim.ts")).toBe(true);
  });

  it("SSR_CLIENT_ONLY_COMPONENTS in vite.config.ts never shims .server.ts or .functions.ts modules", () => {
    const viteConfig = readRepoFile("vite.config.ts");
    const match = viteConfig.match(/const SSR_CLIENT_ONLY_COMPONENTS[\s\S]*?\];/);
    expect(match).not.toBeNull();
    const block = match![0];
    expect(block).not.toMatch(/\.server(\.ts|['"])/);
    expect(block).not.toMatch(/\.functions(\.ts|['"])/);
    const subpathMatches = [...block.matchAll(/subpath:\s*["']([^"']+)["']/g)].map((m) => m[1]);
    expect(subpathMatches.length).toBeGreaterThanOrEqual(10);
  });

  it("preflight-release.mjs and route-budget-guard.mjs enforce 24.5 MB raw / 9.5 MB gzip bundle limits", () => {
    const preflight = readRepoFile("scripts/preflight-release.mjs");
    const routeGuard = readRepoFile("scripts/route-budget-guard.mjs");
    expect(preflight).toContain("WORKER_MAX_UNCOMPRESSED_MB = 24.5");
    expect(preflight).toContain("WORKER_MAX_GZIPPED_MB = 9.5");
    expect(routeGuard).toContain("workerBundle");
  });

  it("check-client-server-leak.mjs verifies zero server AsyncLocalStorage leaks in dist/assets when built", () => {
    expect(repoFileExists("scripts/wrap-worker.js")).toBe(true);
    expect(repoFileExists("scripts/check-client-server-leak.mjs")).toBe(true);
    expect(repoFileExists("dist/assets")).toBe(true);
    const output = execFileSync(process.execPath, ["scripts/check-client-server-leak.mjs"], {
      encoding: "utf8",
    });
    expect(output).toContain("[client-leak] OK");
  }, 90_000);
});

describe("Tier 1 — F2: Typecheck Perf & Baseline Test Stabilization", () => {
  beforeEach(() => {
    activeSupabaseStub = createSupabasePostgrestStub();
  });

  it("getPublicBrandedAppBySlugFn returns runtime bundle for valid store slug and strips private store fields", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    activeSupabaseStub = createSupabasePostgrestStub({
      tables: {
        stores: {
          data: {
            id: storeId,
            name: "Agência Horizonte",
            slug: "agencia-horizonte",
            description: "Agência de viagens completa",
            phone: "49999999999",
            email: "contato@agencia.com.br",
            city: "São Miguel do Oeste",
            state: "SC",
            primary_niche_id: "turismo",
            ai_knowledge_base: "INTERNAL_SECRET_PROMPT",
            settings: { webhook_secret: "sk_live_secret" },
          },
          error: null,
        },
        hot_offers: {
          data: [
            {
              id: "offer-1",
              store_id: storeId,
              is_published_in_app: true,
              story_media_url: "https://cdn.example.com/offer.jpg",
              badge_kind: "flash",
              price_cents: 19900,
            },
          ],
          error: null,
        },
      },
    });

    const { getPublicBrandedAppBySlugFn } = await import("@/services/branded-app.functions");
    const bundle = await getPublicBrandedAppBySlugFn({ data: { slug: "agencia-horizonte" } });
    expect(bundle).not.toBeNull();
    expect(bundle?.store.slug).toBe("agencia-horizonte");
    expect(bundle?.store.ai_knowledge_base).toBeNull();
    expect(bundle?.store.settings).toEqual({});
    expect(Array.isArray(bundle?.stories)).toBe(true);
    expect(bundle?.stories.some((s: any) => String(s.link_url).includes("agencia-horizonte"))).toBe(true);
  });

  it("getPublicBrandedAppBySlugFn enforces Zod validator (rejects empty slug) and returns null when store is missing", async () => {
    const { getPublicBrandedAppBySlugFn } = await import("@/services/branded-app.functions");
    await expect(getPublicBrandedAppBySlugFn({ data: { slug: "" } })).rejects.toThrow();

    activeSupabaseStub = createSupabasePostgrestStub({
      tables: { stores: { data: null, error: null } },
    });
    const missing = await getPublicBrandedAppBySlugFn({ data: { slug: "nao-existe" } });
    expect(missing).toBeNull();
  });

  it("resolveBrandedAppTemplateForNiche maps all 5 primary verticals to canonical templates", async () => {
    const { resolveBrandedAppTemplateForNiche } = await import("@/services/branded-app.functions");
    expect(resolveBrandedAppTemplateForNiche("turismo")).toBe("tourism_cvc");
    expect(resolveBrandedAppTemplateForNiche("gastronomia")).toBe("delivery_ifood");
    expect(resolveBrandedAppTemplateForNiche("eventos")).toBe("events_sympla");
    expect(resolveBrandedAppTemplateForNiche("servicos")).toBe("services_agenda");
    expect(resolveBrandedAppTemplateForNiche("comercio")).toBe("ecommerce_retail");
    expect(resolveBrandedAppTemplateForNiche(null)).toBe("standard_catalog");
  });

  it("buildDefaultSectionsForTemplate builds valid active section configs for tourism_cvc and delivery_ifood", async () => {
    const { buildDefaultSectionsForTemplate } = await import("@/services/branded-app.functions");
    const tourismSections = buildDefaultSectionsForTemplate("store-1", "tourism_cvc", {
      enablePackages: true,
      enableFlights: true,
      enableHotels: true,
    });
    const foodSections = buildDefaultSectionsForTemplate("store-2", "delivery_ifood", {
      enableDelivery: true,
    });
    expect(tourismSections.length).toBeGreaterThan(0);
    expect(foodSections.length).toBeGreaterThan(0);
    expect(tourismSections.every((s) => typeof s.section_type === "string" && typeof s.title === "string")).toBe(true);
  });

  it("package.json exposes typecheck, test, build scripts and route-inventory test covers src/routes", () => {
    const pkg = JSON.parse(readRepoFile("package.json"));
    expect(pkg.scripts.typecheck).toContain("tsc --noEmit");
    expect(pkg.scripts.test).toBe("vitest run");
    expect(pkg.scripts.build).toContain("vite.js build");
    expect(repoFileExists("tests/e2e/routes/route-inventory.test.ts")).toBe(true);
  });
});

describe("Tier 1 — F3: R4 Pending Changes Validation & Bugfix", () => {
  it("migration 20270710 defines omnichannel WhatsApp/Instagram avatar, channel check, and private media buckets", () => {
    const sqlPath = "supabase/migrations/20270710000000_omnichannel_whatsapp_instagram_media_voice_sdr.sql";
    expect(repoFileExists(sqlPath)).toBe(true);
    const sql = readRepoFile(sqlPath);
    expect(sql).toContain("avatar_url");
    expect(sql).toContain("instagram");
    expect(sql).toContain("compute_chat_thread_canonical_key");
    expect(sql).toContain("chat-media-private");
  });

  it("migration 20270712 defines vitality columns, trigger, and operations metrics RPC", () => {
    const sqlPath = "supabase/migrations/20270712000000_conversation_vitality_engine_and_copilot_mcp_indexes.sql";
    expect(repoFileExists(sqlPath)).toBe(true);
    const sql = readRepoFile(sqlPath);
    expect(sql).toContain("vitality_state");
    expect(sql).toContain("vitality_ai_summary");
    expect(sql).toContain("sync_chat_thread_vitality_on_message");
    expect(sql).toContain("get_whatsapp_operations_metrics");
  });

  it("diagnoseConversationVitalityWithAi classifies forgotten customer threads deterministically when useAi=false", async () => {
    const staleDate = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();
    const stub = createSupabasePostgrestStub({
      tables: {
        chat_threads: {
          data: [
            {
              id: "thread-1",
              store_id: "store-1",
              status: "open",
              thread_type: "customer",
              context_type: "whatsapp",
              entity_id: null,
              department: "vendas",
              guest_name: "Maria Silva",
              primary_phone_e164: "+5549999999999",
              lead_id: null,
              last_message_text: "Oi, quanto custa o pacote para Gramado?",
              last_message_at: staleDate,
              last_customer_message_at: staleDate,
              last_staff_reply_at: null,
              last_message_is_staff: false,
              metadata: {},
              updated_at: staleDate,
            },
          ],
          error: null,
        },
        chat_messages: {
          data: [
            {
              thread_id: "thread-1",
              is_staff_reply: false,
              is_internal: false,
              message: "Oi, quanto custa o pacote para Gramado?",
              message_type: "text",
              created_at: staleDate,
              payload: {},
            },
          ],
          error: null,
        },
      },
    });

    const { diagnoseConversationVitalityWithAi } = await import("@/services/conversation-vitality-ai.server");
    const result = await diagnoseConversationVitalityWithAi(stub as any, {
      storeId: "store-1",
      useAi: false,
      persistToThreads: false,
    });

    expect(result.analyzedCount).toBe(1);
    expect(result.usedAiCount).toBe(0);
    expect(result.items[0].threadId).toBe("thread-1");
    expect(result.items[0].aiDiagnosis.analysisSource).toBe("deterministic_rules");
    expect(result.items[0].aiDiagnosis.whoStopped).toBe("team_forgot");
  });

  it("diagnoseConversationVitalityWithAi persists vitality_state and metadata when columns exist", async () => {
    const staleDate = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const stub = createSupabasePostgrestStub({
      tables: {
        chat_threads: ({ operation }) => {
          if (operation === "select") {
            return {
              data: [
                {
                  id: "thread-persist-1",
                  store_id: "store-1",
                  status: "open",
                  thread_type: "customer",
                  context_type: "whatsapp",
                  entity_id: null,
                  department: "geral",
                  guest_name: "João",
                  primary_phone_e164: "+5549988887777",
                  lead_id: null,
                  last_message_text: "Aguardando orçamento",
                  last_message_at: staleDate,
                  last_customer_message_at: staleDate,
                  last_staff_reply_at: null,
                  last_message_is_staff: false,
                  metadata: {},
                  updated_at: staleDate,
                },
              ],
              error: null,
            };
          }
          return { data: null, error: null };
        },
        chat_messages: { data: [], error: null },
      },
    });

    const { diagnoseConversationVitalityWithAi } = await import("@/services/conversation-vitality-ai.server");
    const res = await diagnoseConversationVitalityWithAi(stub as any, {
      storeId: "store-1",
      useAi: false,
      persistToThreads: true,
    });

    expect(res.analyzedCount).toBe(1);
    const updates = stub.mutations.filter((m) => m.table === "chat_threads" && m.operation === "update");
    expect(updates).toHaveLength(1);
    expect((updates[0].payload as any).vitality_state).toBeDefined();
    expect((updates[0].payload as any).vitality_ai_summary).toBeDefined();
  });

  it("diagnoseConversationVitalityWithAi falls back to metadata-only update on PGRST204 missing column error", async () => {
    const staleDate = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const stub = createSupabasePostgrestStub({
      tables: {
        chat_threads: ({ operation, payload }) => {
          if (operation === "select") {
            return {
              data: [
                {
                  id: "thread-pgrst-1",
                  store_id: "store-1",
                  status: "open",
                  thread_type: "customer",
                  context_type: "whatsapp",
                  entity_id: null,
                  department: "geral",
                  guest_name: "Ana",
                  primary_phone_e164: "+5549977776666",
                  lead_id: null,
                  last_message_text: "Ainda disponível?",
                  last_message_at: staleDate,
                  last_customer_message_at: staleDate,
                  last_staff_reply_at: null,
                  last_message_is_staff: false,
                  metadata: { existing: true },
                  updated_at: staleDate,
                },
              ],
              error: null,
            };
          }
          const body = payload as Record<string, unknown>;
          if ("vitality_state" in body) {
            return {
              data: null,
              error: {
                code: "PGRST204",
                message: "Could not find the 'vitality_state' column of 'chat_threads' in the schema cache",
              },
            };
          }
          return { data: null, error: null };
        },
        chat_messages: { data: [], error: null },
      },
    });

    const { diagnoseConversationVitalityWithAi } = await import("@/services/conversation-vitality-ai.server");
    const res = await diagnoseConversationVitalityWithAi(stub as any, {
      storeId: "store-1",
      useAi: false,
      persistToThreads: true,
    });

    expect(res.analyzedCount).toBe(1);
    const updates = stub.mutations.filter((m) => m.table === "chat_threads" && m.operation === "update");
    expect(updates.length).toBe(2);
    expect("vitality_state" in (updates[0].payload as any)).toBe(true);
    expect("vitality_state" in (updates[1].payload as any)).toBe(false);
    expect((updates[1].payload as any).metadata?.vitality_ai).toBeDefined();
  });

  it("AtendimentoChatWorkspace exposes exported component and integrates vitality audit and reactions", () => {
    const src = readRepoFile("src/components/atendimento/AtendimentoChatWorkspace.tsx");
    expect(src).toContain("export type AtendimentoChatWorkspaceProps");
    expect(src).toContain("export function AtendimentoChatWorkspace");
    expect(src).toContain("runConversationVitalityAiAudit");
    expect(src).toContain("reactToChatMessageFn");
    expect(src).toContain("computeThreadSlaStatus");
  });
});
