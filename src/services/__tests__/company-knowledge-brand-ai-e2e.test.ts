import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import path from "path";

const STORE_A = "550e8400-e29b-41d4-a716-446655440010";
const STORE_B = "550e8400-e29b-41d4-a716-446655440020";
const USER_ID = "550e8400-e29b-41d4-a716-446655440099";

const mockState = vi.hoisted(() => ({
  identity: {
    id: "550e8400-e29b-41d4-a716-446655440099" as string | null,
    role: "owner",
    isPlatformAdmin: false,
    store_id: "550e8400-e29b-41d4-a716-446655440010" as string | null,
    storeId: "550e8400-e29b-41d4-a716-446655440010" as string | null,
    tenant_id: "550e8400-e29b-41d4-a716-446655440010" as string | null,
    memberships: [{ store_id: "550e8400-e29b-41d4-a716-446655440010", role: "owner" }],
  } as any,
  tables: {} as Record<string, any>,
  writes: [] as Array<{ table: string; op: string; payload: any; filters: any[] }>,
  rpcCalls: [] as Array<{ fn: string; args: any }>,
  rpcResponse: null as any,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (schema: any) => ({
      handler: (fn: any) => async (args: any = {}) => {
        const parsed =
          typeof schema === "function"
            ? schema(args?.data)
            : typeof schema?.parse === "function"
              ? schema.parse(args?.data)
              : args?.data;
        return fn({ data: parsed });
      },
    }),
    handler: (fn: any) => async (args: any = {}) => fn(args || {}),
  }),
}));

vi.mock("@/lib/server-access", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server-access")>("@/lib/server-access");
  return {
    ...actual,
    getServerIdentity: async () => mockState.identity,
  };
});

vi.mock("@/services/identity.functions", () => ({
  getIdentity: async () => mockState.identity,
}));

vi.mock("@/services/ai-embedding-client", () => ({
  EMBEDDING_DIMENSIONS: 1536,
  generateRealEmbedding: vi.fn(async () => null),
  generateBatchEmbeddings: vi.fn(async ({ texts }: { texts: string[] }) => ({
    embeddings: texts.map(() => null),
    provider: "none",
    model: "none",
  })),
}));

vi.mock("@/services/api-orchestrator.functions", () => ({
  executeUnifiedAiCall: vi.fn(async () => ({
    content: JSON.stringify({
      replyText: "Embarcamos em São Miguel do Oeste com horário às 07h.",
      fsmState: "rag_answering",
      intent: "boarding_info",
      confidence: 0.92,
      handoffTriggered: false,
    }),
    parsedJson: {
      replyText: "Embarcamos em São Miguel do Oeste com horário às 07h.",
      fsmState: "rag_answering",
      intent: "boarding_info",
      confidence: 0.92,
      handoffTriggered: false,
    },
  })),
}));

vi.mock("@/services/ibge-market-intelligence.functions", () => ({
  getIbgeMarketIntelligence: vi.fn(async () => null),
}));

function makeChain(table: string) {
  let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  let opPayload: any = null;
  let isHeadCount = false;
  const filters: Array<{ op: string; col: string; val: any }> = [];

  const resolveRows = () => {
    const key = `${table}:${op}`;
    const raw = mockState.tables[key] ?? mockState.tables[table];
    if (typeof raw === "function") {
      return raw(filters, op, opPayload, isHeadCount);
    }
    if (Array.isArray(raw)) {
      let filtered = [...raw];
      for (const f of filters) {
        if (f.op === "eq") {
          filtered = filtered.filter((r) => r?.[f.col] === f.val);
        } else if (f.op === "neq") {
          filtered = filtered.filter((r) => r?.[f.col] !== f.val);
        } else if (f.op === "in" && Array.isArray(f.val)) {
          filtered = filtered.filter((r) => f.val.includes(r?.[f.col]));
        }
      }
      if (isHeadCount) {
        return { count: filtered.length, data: null, error: null };
      }
      return { data: filtered, error: null };
    }
    return raw ?? { data: op === "select" ? [] : null, error: null };
  };

  const chain: any = {
    select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
      if (opts?.head) isHeadCount = true;
      return chain;
    },
    insert: (payload: any) => {
      op = "insert";
      opPayload = payload;
      mockState.writes.push({ table, op, payload, filters: [...filters] });
      return chain;
    },
    update: (payload: any) => {
      op = "update";
      opPayload = payload;
      mockState.writes.push({ table, op, payload, filters: [...filters] });
      return chain;
    },
    upsert: (payload: any) => {
      op = "upsert";
      opPayload = payload;
      mockState.writes.push({ table, op, payload, filters: [...filters] });
      return chain;
    },
    delete: () => {
      op = "delete";
      mockState.writes.push({ table, op, payload: null, filters: [...filters] });
      return chain;
    },
    eq: (col: string, val: any) => {
      filters.push({ op: "eq", col, val });
      return chain;
    },
    neq: (col: string, val: any) => {
      filters.push({ op: "neq", col, val });
      return chain;
    },
    in: (col: string, val: any) => {
      filters.push({ op: "in", col, val });
      return chain;
    },
    ilike: (col: string, val: any) => {
      filters.push({ op: "ilike", col, val });
      return chain;
    },
    gte: (col: string, val: any) => {
      filters.push({ op: "gte", col, val });
      return chain;
    },
    is: (col: string, val: any) => {
      filters.push({ op: "is", col, val });
      return chain;
    },
    or: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => {
      const res = resolveRows();
      if (Array.isArray(res.data)) {
        return { data: res.data[0] ?? null, error: res.error ?? null };
      }
      return res;
    },
    single: async () => {
      const res = resolveRows();
      if (Array.isArray(res.data)) {
        return { data: res.data[0] ?? null, error: res.error ?? null };
      }
      return res;
    },
    then: (resolve: any) => resolve(resolveRows()),
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => makeChain(table),
    rpc: async (fn: string, args: any) => {
      mockState.rpcCalls.push({ fn, args });
      if (typeof mockState.rpcResponse === "function") {
        return mockState.rpcResponse(fn, args);
      }
      return mockState.rpcResponse ?? { data: [], error: null };
    },
  }),
}));

import { encryptSecret } from "@/lib/crypto-vault.server";
import { getStoreAiQuotaStatus } from "@/services/ai-quotas-and-byok.functions";
import { getActiveSecretForProvider } from "@/services/secret-vault.functions";
import { saveStoreBrandKit } from "@/services/brand-kit.functions";
import { buildCompanyAiContext } from "@/services/company-ai-context.server";
import {
  buildOperationalStoreAiBrief,
  chunkKnowledgeText,
  searchStoreKnowledgeHybridServer,
} from "@/services/store-knowledge.server";
import {
  syncNativeStoreKnowledgeFn,
  upsertStoreKnowledgeDocumentFn,
} from "@/services/store-knowledge.functions";
import { getServerClient } from "@/lib/supabase";

describe("SPEC-20261208: Unificação Empresa, Brand Kit & Voz, RAG e Segurança BYOK", () => {
  beforeEach(() => {
    process.env.VAULT_MASTER_KEY = "waesy-test-vault-master-key-32bytes-minimum";
    mockState.identity = {
      id: USER_ID,
      role: "owner",
      isPlatformAdmin: false,
      store_id: STORE_A,
      storeId: STORE_A,
      tenant_id: STORE_A,
      memberships: [{ store_id: STORE_A, role: "owner" }],
    };
    mockState.tables = {};
    mockState.writes = [];
    mockState.rpcCalls = [];
    mockState.rpcResponse = null;
  });

  it("1. P0 Multi-Tenant BYOK: getStoreAiQuotaStatus NUNCA vaza chave secret_vault de outra loja", async () => {
    mockState.tables["stores"] = [{ id: STORE_A, plan_tier: "FREE_MVP" }];
    mockState.tables["user_ai_usage_limits"] = [];
    mockState.tables["secret_vault"] = [
      { id: "sec-b", store_id: STORE_B, provider: "gemini", is_active: true },
    ];
    mockState.tables["tenant_ai_providers"] = [];

    const quotaA = await getStoreAiQuotaStatus({ data: { storeId: STORE_A } });
    expect(quotaA.hasByokConfigured).toBe(false);
    expect(quotaA.byokProvider).toBeNull();

    // Quando a própria STORE_A possui chave ativa, retorna true
    mockState.tables["secret_vault"].push({
      id: "sec-a",
      store_id: STORE_A,
      provider: "openai",
      is_active: true,
    });
    const quotaAWithOwnKey = await getStoreAiQuotaStatus({ data: { storeId: STORE_A } });
    expect(quotaAWithOwnKey.hasByokConfigured).toBe(true);
    expect(quotaAWithOwnKey.byokProvider).toBe("openai");
  });

  it("2. getActiveSecretForProvider descriptografa AES-256-GCM ao fazer fallback em tenant_ai_providers", async () => {
    const plainSecret = "sk-test-openai-secret-998877";
    const encrypted = encryptSecret(plainSecret);

    mockState.tables["secret_vault"] = [];
    mockState.tables["tenant_ai_providers"] = [
      { store_id: STORE_A, provider: "openai", is_active: true, api_key: encrypted },
    ];

    const resolved = await getActiveSecretForProvider("openai", undefined, STORE_A);
    expect(resolved).toBe(plainSecret);
  });

  it("3. saveStoreBrandKit preserva arquétipo/voz/pilares existentes e sincroniza brand_kits, ai_brand_voice_settings e stores", async () => {
    mockState.tables["brand_dna_profiles:select"] = {
      data: {
        archetype: "O Explorador",
        archetype_justification: "Foco em roteiros regionais.",
        tone_of_voice: "Acolhedor e consultivo",
        tone_rules: ["Confirmar datas antes de cotar"],
        do_words: ["embarque", "roteiro"],
        forbidden_words: ["baratinho"],
        content_pillars: ["Destinos de Inverno"],
      },
      error: null,
    };
    mockState.tables["stores:select"] = {
      data: { name: "Excelência Tour" },
      error: null,
    };

    const res = await saveStoreBrandKit({
      data: {
        storeId: STORE_A,
        archetype: "",
        colors: {
          primary: "#0055FF",
          secondary: "#112233",
          accent: "#FFAA00",
          background: "#0B0B0F",
          text: "#111111",
          palette: [],
        },
        typography: { heading: "Inter", body: "Inter", mono: "JetBrains Mono" },
        logos: {
          main_url: "https://cdn.waesy.test/logo.png",
          cover_url: "https://cdn.waesy.test/cover.png",
        },
        voice: {
          tone_of_voice: "",
          tone_rules: [],
          do_words: [],
          dont_words: [],
          persona_name: "Consultor Excelência",
          formality: "consultative",
          verbosity: "concise",
          approved_examples: ["Olá! Posso consultar as opções de embarque para você."],
        },
        content_pillars: [],
        visual_style: { border_radius: "medium", shadow: "subtle", icon_set: "lucide" },
      },
    });

    expect(res.success).toBe(true);

    const dnaWrite = mockState.writes.find((w) => w.table === "brand_dna_profiles" && w.op === "upsert");
    expect(dnaWrite?.payload.archetype).toBe("O Explorador");
    expect(dnaWrite?.payload.tone_of_voice).toBe("Acolhedor e consultivo");
    expect(dnaWrite?.payload.forbidden_words).toEqual(["baratinho"]);
    expect(dnaWrite?.payload.content_pillars).toEqual(["Destinos de Inverno"]);

    const storesWrite = mockState.writes.find((w) => w.table === "stores" && w.op === "update");
    expect(storesWrite?.payload.cover_url).toBe("https://cdn.waesy.test/cover.png");
    expect(storesWrite?.payload.banner_url).toBe("https://cdn.waesy.test/cover.png");

    const brandKitsWrite = mockState.writes.find((w) => w.table === "brand_kits" && w.op === "upsert");
    expect(brandKitsWrite?.payload.archetype).toBe("O Explorador");
    expect(brandKitsWrite?.payload.colors.primary).toBe("#0055FF");

    const voiceWrite = mockState.writes.find(
      (w) => w.table === "ai_brand_voice_settings" && w.op === "upsert",
    );
    expect(voiceWrite?.payload.persona_name).toBe("Consultor Excelência");
    expect(voiceWrite?.payload.forbidden_terms).toEqual(["baratinho"]);
  });

  it("4. buildCompanyAiContext nunca gera rotas 404 em missingGaps", async () => {
    mockState.tables["stores"] = [{ id: STORE_A, name: "Agência Teste", niche: "tourism", settings: {} }];

    const ctx = await buildCompanyAiContext({ storeId: STORE_A });
    const routes = ctx.missingGaps.map((g) => g.actionRoute);

    expect(routes).not.toContain("/workspace/configuracoes/empresa");
    expect(routes).not.toContain("/workspace/turismo/experiencias");
    expect(routes).not.toContain("/workspace/produtos");
    expect(routes).toContain("/workspace/configuracoes");
    expect(routes).toContain("/workspace/turismo/viagens");
    expect(routes).toContain("/workspace/configuracoes?tab=conhecimento");
  });

  it("5. Pipeline RAG (store-knowledge): fragmenta texto, indexa sem embedding, isola por store_id e rejeita acesso não autorizado", async () => {
    const longText = Array.from({ length: 12 }, (_, i) => `Parágrafo ${i + 1}: Embarque às 07h na rodoviária.`).join("\n\n");
    const chunks = chunkKnowledgeText(longText, 240, 40);
    expect(chunks.length).toBeGreaterThan(1);

    // Anônimo falha fechado
    mockState.identity = null;
    await expect(
      upsertStoreKnowledgeDocumentFn({
        data: {
          storeId: STORE_A,
          title: "Manual de Embarque",
          source_type: "policy",
          content: "Embarques saem às 07h em ponto com documento oficial.",
        },
      }),
    ).rejects.toThrow();

    // Autenticado da Store A indexa com sucesso mesmo sem provedor de embedding
    mockState.identity = {
      id: USER_ID,
      role: "owner",
      isPlatformAdmin: false,
      store_id: STORE_A,
      memberships: [{ store_id: STORE_A, role: "owner" }],
    };

    mockState.tables["store_knowledge_documents:insert"] = {
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        store_id: STORE_A,
        title: "Manual de Embarque",
        source_type: "policy",
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    };
    mockState.tables["store_knowledge_chunks:insert"] = { data: [], error: null };
    mockState.tables["store_knowledge_documents:update"] = {
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        store_id: STORE_A,
        title: "Manual de Embarque",
        source_type: "policy",
        status: "ready",
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    };

    const doc = await upsertStoreKnowledgeDocumentFn({
      data: {
        storeId: STORE_A,
        title: "Manual de Embarque",
        source_type: "policy",
        content: "Embarques saem às 07h em ponto com documento oficial.",
      },
    });

    expect(doc.status).toBe("ready");
    expect(doc.chunk_count).toBeGreaterThan(0);

    // Fallback lexical de searchStoreKnowledgeHybridServer filtra estritamente por store_id
    mockState.tables["store_knowledge_chunks"] = [
      {
        id: "chunk-a",
        store_id: STORE_A,
        document_id: "doc-a",
        chunk_index: 0,
        content: "Embarque em São Miguel do Oeste às 07h.",
      },
      {
        id: "chunk-b",
        store_id: STORE_B,
        document_id: "doc-b",
        chunk_index: 0,
        content: "Embarque secreto da loja B às 22h.",
      },
    ];
    mockState.tables["store_knowledge_documents"] = [
      { id: "doc-a", store_id: STORE_A, title: "Manual A", source_type: "policy", status: "ready" },
      { id: "doc-b", store_id: STORE_B, title: "Manual B", source_type: "policy", status: "ready" },
    ];

    const hits = await searchStoreKnowledgeHybridServer(getServerClient(), {
      storeId: STORE_A,
      queryText: "horário de embarque",
      matchCount: 5,
    });
    expect(hits.length).toBe(1);
    expect(hits[0].document_title).toBe("Manual A");
    expect(hits[0].content).not.toContain("loja B");
  });

  it("6. buildOperationalStoreAiBrief compila identidade, voz, políticas, diretrizes e trechos RAG", async () => {
    mockState.tables["stores"] = [
      {
        id: STORE_A,
        name: "Excelência Tour",
        city: "São Miguel do Oeste",
        state: "SC",
        ai_knowledge_base: "Parcelamento em até 12x no cartão ou 5% no Pix.",
        payment_instructions: "Pix CNPJ confirmado na hora.",
        settings: {
          working_hours: { mon: { open: "08:00", close: "18:00" } },
          policies: { cancellation_policy: "Cancelamento gratuito em até 7 dias." },
        },
      },
    ];
    mockState.tables["brand_dna_profiles"] = [
      {
        store_id: STORE_A,
        archetype: "O Explorador",
        tone_of_voice: "Seguro e acolhedor",
        forbidden_words: ["promessa falsa"],
      },
    ];
    mockState.tables["ai_brand_voice_settings"] = [
      {
        store_id: STORE_A,
        persona_name: "Ana Consultora",
        formality: "consultative",
        verbosity: "concise",
        forbidden_terms: ["baratinho"],
      },
    ];
    mockState.tables["store_knowledge_chunks"] = [
      {
        id: "c1",
        store_id: STORE_A,
        document_id: "d1",
        chunk_index: 0,
        content: "Saída confirmada na Praça Walnir Bottaro.",
      },
    ];
    mockState.tables["store_knowledge_documents"] = [
      { id: "d1", store_id: STORE_A, title: "Pontos de Embarque", source_type: "tourism", status: "ready" },
    ];

    const brief = await buildOperationalStoreAiBrief({
      db: getServerClient(),
      storeId: STORE_A,
      queryText: "onde é o embarque",
      includeRag: true,
    });

    expect(brief.formattedPromptBlock).toContain("Excelência Tour");
    expect(brief.formattedPromptBlock).toContain("Ana Consultora");
    expect(brief.formattedPromptBlock).toContain("Cancelamento gratuito em até 7 dias");
    expect(brief.formattedPromptBlock).toContain("Parcelamento em até 12x");
    expect(brief.formattedPromptBlock).toContain("Praça Walnir Bottaro");
    expect(brief.forbiddenTerms).toContain("baratinho");
  });

  it("7. Agentes UI e Configurações: sem window.confirm, sem DNA perdido na tela de APIs e Estúdio conectado sem DL-31", () => {
    const agentsPage = fs.readFileSync(
      path.resolve("src/routes/workspace.configuracoes.inteligencia-artificial.tsx"),
      "utf8",
    );
    expect(agentsPage).not.toContain("window.confirm");
    expect(agentsPage).not.toContain("DNA e Base de Conhecimento da Loja");
    expect(agentsPage).toContain("getAiAgentStudioBundleFn");
    expect(agentsPage).toContain("runAiAgentSandboxSimulationFn");
    expect(agentsPage).toContain("onRunSandboxSimulation={handleSimulate}");

    const configPage = fs.readFileSync(
      path.resolve("src/routes/workspace.configuracoes.index.tsx"),
      "utf8",
    );
    expect(configPage).toContain('value="marca"');
    expect(configPage).toContain('value="conhecimento"');
    expect(configPage).toContain("BrandKitManagerPanel");
    expect(configPage).toContain("CompanyKnowledgeBasePanel");
  });

  it("8. syncNativeStoreKnowledgeFn sincroniza políticas e catálogo usando source_ref idempotente", async () => {
    mockState.tables["stores"] = [
      {
        id: STORE_A,
        name: "Excelência Tour",
        address: "Rua Central, 100",
        city: "São Miguel do Oeste",
        state: "SC",
        payment_instructions: "Pix ou 12x",
        settings: { policies: { cancellation_policy: "Aviso prévio de 48h." } },
      },
    ];
    mockState.tables["tourism_experiences"] = [
      { store_id: STORE_A, status: "active", title: "Gramado Natal Luz", destination: "Gramado", price_cents: 189000, available_seats: 12 },
    ];
    mockState.tables["store_knowledge_documents:select"] = { data: null, error: null };
    mockState.tables["store_knowledge_documents:insert"] = {
      data: {
        id: "22222222-2222-4222-8222-222222222222",
        store_id: STORE_A,
        title: "Sincronizado",
        source_type: "policy",
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    };
    mockState.tables["store_knowledge_chunks:insert"] = { data: [], error: null };
    mockState.tables["store_knowledge_documents:update"] = {
      data: {
        id: "22222222-2222-4222-8222-222222222222",
        store_id: STORE_A,
        title: "Sincronizado",
        source_type: "policy",
        status: "ready",
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      error: null,
    };

    const synced = await syncNativeStoreKnowledgeFn({ data: { storeId: STORE_A } });
    expect(synced.syncedCount).toBe(2);
    const refs = mockState.writes
      .filter((w) => w.table === "store_knowledge_documents" && w.op === "insert")
      .map((w) => w.payload.source_ref);
    expect(refs).toContain("native:policies");
    expect(refs).toContain("native:catalog");
  });
});
