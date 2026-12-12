import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 20000 });
import type { UnifiedNicheId } from "@/lib/niches/niche-ssot";
import { buildSdrKnownFacts, listMissingSdrFields } from "@/lib/atendimento/sdr-known-facts";
import { evaluateSondagemChecklist, listSkillsForNiche } from "@/lib/ai/niche-agent-engine";
import {
  computeCampaignStaggerSchedule,
  filterCampaignAudienceIdentities,
} from "@/services/whatsapp-automation.functions";
import {
  dispatchWhatsAppInboundFlows,
  evaluateControlledAiInboundRuntime,
} from "@/services/whatsapp-automation-runtime.server";
import { buildNichePersonaDirectives } from "@/services/omnichannel-ai-copilot.server";
import { orchestrateWhatsAppAiReply } from "@/services/whatsapp-ai-orchestrator.server";
import {
  buildExecutiveHandoffSummary,
  normalizeDossier,
  updateLeadStructuredDossierWithAi,
} from "@/services/whatsapp-memory-layers.server";
import { toolHandleAnacFlightDisruption } from "@/services/whatsapp-corporate-travel-tools.server";
import { buildAdaptiveSpinQuestionsForNiche } from "@/services/ai-sdr.functions";

const mockDbRef: { current: any } = { current: null };
const capturedAiCalls: Array<Record<string, any>> = [];
const mockAiResponseQueue: Array<Record<string, any>> = [];

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => mockDbRef.current,
}));

vi.mock("@/services/api-orchestrator.functions", () => ({
  executeUnifiedAiCall: vi.fn(async (callArgs: Record<string, any>) => {
    capturedAiCalls.push(callArgs);
    if (mockAiResponseQueue.length > 0) {
      return mockAiResponseQueue.shift()!;
    }
    if (callArgs.feature === "whatsapp_dossier_extractor") {
      return {
        content: JSON.stringify({
          demanda_principal: "2 pizzas grandes calabresa",
          itens_ou_servico: ["Pizza Calabresa"],
          modalidade_atendimento: "entrega",
          forma_pagamento: "PIX",
        }),
        provider: "groq",
      };
    }
    return {
      content: JSON.stringify({
        suggestedReply: "Perfeito! Anotei seu pedido para entrega via Pix. Confirma o endereço?",
        buyerIntent: "hot",
        sdrScore: 91,
        detectedObjections: [],
        recommendedNextStep: "Confirmar endereço e fechar pedido",
        catalogMatchTitle: "Pizza Calabresa Artesanal",
      }),
      provider: "openai",
    };
  }),
  getAllActiveKeysForProvider: vi.fn(async () => [{ rawKey: "sk-test-openai-key" }]),
  getNextActiveKey: vi.fn(async () => ({ rawKey: "sk-test-openai-key" })),
}));

function createInMemoryDb(seed: Record<string, any[]>) {
  const tables: Record<string, any[]> = {};
  for (const [k, v] of Object.entries(seed)) {
    tables[k] = v.map((r) => ({ ...r }));
  }

  function buildChain(tableName: string) {
    if (!tables[tableName]) tables[tableName] = [];
    const filters: Array<(row: any) => boolean> = [];
    let pendingInsert: any[] | null = null;
    let pendingUpdate: Record<string, any> | null = null;
    let limitN: number | null = null;

    const applyFilters = () => {
      let rows = tables[tableName].filter((r) => filters.every((f) => f(r)));
      if (limitN !== null) rows = rows.slice(0, limitN);
      return rows;
    };

    const exec = () => {
      if (pendingInsert) {
        const inserted = pendingInsert.map((item, idx) => {
          const row = { id: item.id || `${tableName}_${tables[tableName].length + idx + 1}`, ...item };
          tables[tableName].push(row);
          return row;
        });
        pendingInsert = null;
        return { data: inserted, error: null };
      }
      if (pendingUpdate) {
        const matched = applyFilters();
        for (const r of matched) Object.assign(r, pendingUpdate);
        pendingUpdate = null;
        return { data: matched, error: null };
      }
      return { data: applyFilters(), error: null };
    };

    const chain: any = {
      select: () => chain,
      insert: (payload: any) => {
        pendingInsert = Array.isArray(payload) ? payload : [payload];
        return chain;
      },
      upsert: (payload: any) => {
        pendingInsert = Array.isArray(payload) ? payload : [payload];
        return chain;
      },
      update: (patch: Record<string, any>) => {
        pendingUpdate = patch;
        return chain;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r[col] !== val);
        return chain;
      },
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r[col]));
        return chain;
      },
      ilike: (col: string, pattern: string) => {
        const needle = pattern.replace(/%/g, "").toLowerCase();
        filters.push((r) => String(r[col] || "").toLowerCase().includes(needle));
        return chain;
      },
      or: () => chain,
      not: (col: string, op: string, val: any) => {
        if (op === "is" && val === null) filters.push((r) => r[col] !== null && r[col] !== undefined);
        return chain;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return chain;
      },
      order: () => chain,
      limit: (n: number) => {
        limitN = n;
        return chain;
      },
      maybeSingle: async () => {
        const res = exec();
        return { data: Array.isArray(res.data) ? res.data[0] ?? null : res.data, error: null };
      },
      single: async () => {
        const res = exec();
        return { data: Array.isArray(res.data) ? res.data[0] ?? null : res.data, error: null };
      },
      then: (resolve: any, reject: any) => Promise.resolve(exec()).then(resolve, reject),
    };
    return chain;
  }

  return {
    tables,
    from: (t: string) => buildChain(t),
    storage: {
      from: () => ({
        upload: async () => ({ data: { path: "store-1/tts/audio.ogg" }, error: null }),
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: `https://storage.waesy.local/signed/${path}` },
          error: null,
        }),
      }),
    },
  };
}

describe("Squad C — WhatsApp AI Orchestrator, Multi-Niche 21 SSOT, Security Isolation & Automations", () => {
  beforeEach(() => {
    mockDbRef.current = null;
    capturedAiCalls.length = 0;
    mockAiResponseQueue.length = 0;
    vi.restoreAllMocks();
  });

  it("Smoking Gun #1: preserves orchestratorContext inside Copilot prompt even when chat_messages history exists, and defaults missing niche to generic (never turismo)", async () => {
    const db = createInMemoryDb({
      stores: [
        {
          id: "store-gastro",
          name: "Pizzaria Forno D'Oro",
          primary_niche_id: "gastronomy",
          slug: "forno-doro",
          settings: {},
        },
      ],
      chat_threads: [
        {
          id: "th-gastro",
          store_id: "store-gastro",
          lead_id: "lead-gastro",
          guest_name: "Lucas Ferreira",
          primary_phone_e164: "+5549991234567",
          metadata: {},
          attribution: { ad_headline: "Combo Pizza Artesanal", campaign_name: "Jantar Terça" },
        },
      ],
      chat_messages: [
        {
          id: "m-1",
          thread_id: "th-gastro",
          is_staff_reply: false,
          message: "Boa noite! Vocês estão abertos?",
          created_at: "2026-11-23T22:00:00Z",
          payload: {},
        },
        {
          id: "m-2",
          thread_id: "th-gastro",
          is_staff_reply: true,
          message: "Boa noite, Lucas! Estamos sim, até as 23h30.",
          created_at: "2026-11-23T22:01:00Z",
          payload: {},
        },
      ],
      leads_crm: [
        {
          id: "lead-gastro",
          store_id: "store-gastro",
          full_name: "Lucas Ferreira",
          status: "new",
          sondagem_checklist: {},
          structured_dossier: null,
          rolling_summary: "Cliente perguntou horário de funcionamento.",
        },
      ],
      products: [
        {
          id: "prod-1",
          store_id: "store-gastro",
          title: "Pizza Calabresa Artesanal",
          price_cents: 6990,
          status: "published",
          product_variants: [{ sku: "PZ-CAL", stock_on_hand: 15, allow_backorder: false }],
        },
      ],
      store_listings: [],
      copilot_semantic_memory: [],
    });
    mockDbRef.current = db;

    const res = await orchestrateWhatsAppAiReply({
      db: db as any,
      storeId: "store-gastro",
      threadId: "th-gastro",
      phone: "+5549991234567",
      customerName: "Lucas Ferreira",
      latestMessageText: "Quero pedir 2 pizzas calabresa para entrega hoje no Pix, quanto fica?",
      intent: "quote_request",
      threadMeta: {},
      threadAttribution: { ad_headline: "Combo Pizza Artesanal", campaign_name: "Jantar Terça" },
    });

    expect(res.copilotInsight.nicheId).toBe("gastronomy");
    expect(res.skillUsed.slug).toBe("gastro_order_closer");
    expect(res.toolsExecuted).toContain("check_inventory");
    expect(res.toolsExecuted).not.toContain("lookup_tourism_packages");

    const copilotCall = capturedAiCalls.find((c) => c.feature === "omnichannel_sdr_copilot");
    expect(copilotCall).toBeDefined();
    expect(copilotCall!.userPrompt).toContain("[CONTEXTO DO ORQUESTRADOR, SKILLS, MEMÓRIA & FERRAMENTAS]");
    expect(copilotCall!.userPrompt).toContain("Skill Ativa:");
    expect(copilotCall!.userPrompt).toContain("Combo Pizza Artesanal");
    expect(copilotCall!.userPrompt).toContain("Pizza Calabresa Artesanal");
    expect(copilotCall!.userPrompt).toContain("HISTÓRICO DA CONVERSA");
    expect(copilotCall!.userPrompt).not.toContain("cidade de saída");

    // Store without primary_niche_id or settings.niche MUST default to "generic", never "tourism"
    const genericDb = createInMemoryDb({
      stores: [{ id: "store-blank", name: "Empresa Sem Nicho", settings: {} }],
      chat_threads: [{ id: "th-blank", store_id: "store-blank", metadata: {} }],
      chat_messages: [],
      leads_crm: [],
      products: [],
      store_listings: [],
      copilot_semantic_memory: [],
    });
    mockDbRef.current = genericDb;
    const blankRes = await orchestrateWhatsAppAiReply({
      db: genericDb as any,
      storeId: "store-blank",
      threadId: "th-blank",
      phone: "+5511988887777",
      latestMessageText: "Olá, gostaria de informações sobre seus produtos",
      intent: "general_inquiry",
      threadMeta: {},
    });
    expect(blankRes.copilotInsight.nicheId).toBe("generic");
  });

  it("Smoking Gun #2, #3 & #4: accepts UI skill slugs in enabled_agents, pipes multimodal audio/vision, and enqueues TTS voice note when voice_replies_enabled=true", async () => {
    const fakeAudioBuffer = new Uint8Array(128).fill(7).buffer;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => fakeAudioBuffer,
      })),
    );

    const db = createInMemoryDb({
      stores: [
        {
          id: "store-clinic",
          name: "Clínica Vida Plena",
          primary_niche_id: "healthcare",
          settings: {
            ai_automation_config: {
              mode: "autonomous",
              // UI saves skill slugs like "agenda_concierge_clinico", whereas detectInboundIntent returns "commercial_closer" / "sdr_agent"
              enabled_agents: ["agenda_concierge_clinico"],
              burst_debounce_ms: 0,
              cooldown_seconds: 0,
              voice_replies_enabled: true,
            },
          },
        },
      ],
      chat_threads: [
        {
          id: "th-clinic",
          store_id: "store-clinic",
          guest_name: "Fernanda Costa",
          metadata: {},
          attribution: null,
        },
      ],
      chat_messages: [
        {
          id: "msg-audio-1",
          thread_id: "th-clinic",
          is_staff_reply: false,
          message_type: "audio",
          message: "[Áudio]",
          attachments: ["https://cdn.waesy.local/audio1.ogg"],
          payload: {
            transcript: "Quero agendar consulta dermatológica amanhã de manhã pela Unimed",
          },
          created_at: "2026-11-23T15:00:00Z",
        },
      ],
      booking_services: [
        {
          id: "srv-1",
          store_id: "store-clinic",
          name: "Consulta Dermatológica",
          duration_minutes: 40,
          price_cents: 35000,
          is_active: true,
        },
      ],
      appointments: [],
      leads_crm: [],
      quotes: [],
      store_listings: [],
      copilot_semantic_memory: [],
      whatsapp_outbox: [],
      whatsapp_scheduled_messages: [],
    });
    mockDbRef.current = db;

    const decision = await evaluateControlledAiInboundRuntime({
      storeId: "store-clinic",
      instanceId: "inst-clinic",
      provider: "evolution_api",
      threadId: "th-clinic",
      identityId: "ident-clinic",
      phone: "+5549998765432",
      text: "[Áudio]",
      eventId: "evt-voice-1",
      payload: {},
    });

    expect(decision.actionTaken).toBe("autonomous_outbox_queued");
    expect(decision.skillSlug).toBe("agenda_concierge_clinico");
    expect(decision.toolsExecuted).toContain("process_multimodal_attachments");
    expect(decision.toolsExecuted).toContain("lookup_booking_services");

    // Voice note queued in whatsapp_outbox instead of fragmented text
    expect(db.tables.whatsapp_outbox).toHaveLength(1);
    expect(db.tables.whatsapp_outbox[0].message_type).toBe("audio");
    expect(db.tables.whatsapp_outbox[0].payload.ptt).toBe(true);
    expect(db.tables.whatsapp_outbox[0].payload.media_url).toContain("https://storage.waesy.local/signed/");
  });

  it("P0-06 Empty-Segment Blast Guard + Opt-Out Suppression + Rate-Limit Stagger Schedule", () => {
    const identities = [
      { id: "c1", phone_e164: "+5549999911111", display_name: "Ana", consent_status: "opted_in" },
      { id: "c2", phone_e164: "+5549999922222", display_name: "Bruno", consent_status: "opted_out" },
      { id: "c3", phone_e164: "+5549999933333", display_name: "Carla", consent_status: "opted_in" },
    ];
    const crmRecords = [
      { phone: "+5549999911111", rfv_segment: "recorrente", tags: ["cliente_ativo"], whatsapp_opt_out: false },
    ];

    // Segment filter with 0 matches MUST return 0 recipients (never blast all opted_in contacts!)
    const emptySegmentResult = filterCampaignAudienceIdentities({
      identities,
      crmRecords,
      optOutPhones: [],
      audienceFilter: { tag: "black_friday_inexistente" },
    });
    expect(emptySegmentResult).toHaveLength(0);

    // Without segment filter, opted_out contact MUST still be excluded
    const allOptedIn = filterCampaignAudienceIdentities({
      identities,
      crmRecords,
      optOutPhones: [],
      audienceFilter: {},
    });
    expect(allOptedIn.map((c) => c.id)).toEqual(["c1", "c3"]);

    // Stagger schedule enforces next_attempt_at = now + idx * stepMs
    const baseNow = new Date("2026-11-23T14:00:00.000Z");
    const slot0 = computeCampaignStaggerSchedule({
      queueIndex: 0,
      ratePerMin: 12,
      respectBusinessHours: false,
      now: baseNow,
    });
    const slot2 = computeCampaignStaggerSchedule({
      queueIndex: 2,
      ratePerMin: 12,
      respectBusinessHours: false,
      now: baseNow,
    });
    expect(slot0.staggerMs).toBe(0);
    expect(slot2.staggerMs).toBe(10_000); // 60000/12 * 2 = 10s
    expect(new Date(slot2.nextAttemptAt).getTime() - baseNow.getTime()).toBe(10_000);
  });

  it("P0-04 send_proposal_png Isolation: blocks cross-customer proposal leak and only sends matching customer's proposal", async () => {
    const db = createInMemoryDb({
      stores: [{ id: "store-tur", name: "Horizonte Viagens", primary_niche_id: "tourism", settings: {} }],
      chat_threads: [
        { id: "th-intruder", store_id: "store-tur", lead_id: null, customer_id: null, metadata: {} },
        { id: "th-owner", store_id: "store-tur", lead_id: "lead-maria", customer_id: null, metadata: {} },
      ],
      leads_crm: [
        { id: "lead-maria", store_id: "store-tur", phone: "+5549999988888", status: "proposal_sent" },
      ],
      customers_crm: [],
      travel_proposals: [
        {
          id: "prop-maria",
          store_id: "store-tur",
          lead_id: "lead-maria",
          title: "Roteiro Maldivas Maria",
          destination_city: "Malé",
          total_price_cents: 2800000,
          public_token: "tok_secret_maria",
          visual_card_url: "https://cdn.waesy.local/cards/maria.png",
          client_name: "Maria",
          client_whatsapp: "+5549999988888",
        },
      ],
      store_workflows: [
        {
          id: "wf-prop",
          store_id: "store-tur",
          channel: "whatsapp",
          status: "active",
          trigger_type: "keyword_auto_reply",
          nodes: [
            { id: "t1", type: "trigger", title: "Pediu Proposta", config: { keyword: "minha proposta" } },
            { id: "a1", type: "action", title: "Enviar PNG", config: { action: "send_proposal_png" } },
          ],
          edges: [],
        },
      ],
      whatsapp_flow_runs: [],
      whatsapp_outbox: [],
      whatsapp_campaign_recipients: [],
      whatsapp_scheduled_messages: [],
    });
    mockDbRef.current = db;

    // 1. Unrelated customer (+5511977776666) triggers workflow -> MUST NOT receive Maria's proposal!
    await dispatchWhatsAppInboundFlows({
      storeId: "store-tur",
      instanceId: "inst-1",
      provider: "evolution_api",
      threadId: "th-intruder",
      identityId: "id-intruder",
      phone: "+5511977776666",
      text: "quero ver minha proposta",
      payload: { senderName: "Visitante" },
    });
    expect(db.tables.whatsapp_outbox).toHaveLength(0);

    // 2. Maria herself triggers workflow -> receives her own proposal!
    await dispatchWhatsAppInboundFlows({
      storeId: "store-tur",
      instanceId: "inst-1",
      provider: "evolution_api",
      threadId: "th-owner",
      identityId: "id-maria",
      phone: "554999988888", // 12-digit legacy format normalized via canonical helper!
      text: "quero ver minha proposta",
      payload: { senderName: "Maria" },
    });
    expect(db.tables.whatsapp_outbox).toHaveLength(1);
    expect(db.tables.whatsapp_outbox[0].payload.text).toContain("tok_secret_maria");
  });

  it("Inbound Precedence: workflow match suppresses away + autonomous AI; autonomous AI suppresses away message", async () => {
    const db = createInMemoryDb({
      stores: [
        {
          id: "store-1",
          name: "Loja Central",
          primary_niche_id: "retail",
          settings: {
            support_settings: {
              auto_reply_enabled: true,
              greeting_enabled: true,
              greeting_message: "Olá! Bem-vindo à Loja Central.",
            },
            ai_automation_config: {
              mode: "autonomous",
              burst_debounce_ms: 0,
              cooldown_seconds: 0,
            },
          },
        },
      ],
      chat_threads: [{ id: "th-1", store_id: "store-1", metadata: {} }],
      chat_messages: [],
      leads_crm: [],
      customers_crm: [],
      products: [],
      quotes: [],
      store_listings: [],
      copilot_semantic_memory: [],
      store_workflows: [
        {
          id: "wf-pix",
          store_id: "store-1",
          channel: "whatsapp",
          status: "active",
          trigger_type: "keyword_auto_reply",
          nodes: [
            { id: "t1", type: "trigger", title: "Chave Pix", config: { keyword: "chave pix" } },
            { id: "a1", type: "action", title: "Resposta Pix", config: { action: "send_text", text: "Nossa chave Pix é financeiro@lojacentral.com.br" } },
          ],
          edges: [],
        },
      ],
      whatsapp_flow_runs: [],
      whatsapp_outbox: [],
      whatsapp_campaign_recipients: [],
      whatsapp_scheduled_messages: [],
    });
    mockDbRef.current = db;

    // 1. Keyword matches store_workflow -> ONLY workflow message is queued (neither greeting nor AI reply)
    await dispatchWhatsAppInboundFlows({
      storeId: "store-1",
      instanceId: "inst-1",
      provider: "evolution_api",
      threadId: "th-1",
      identityId: "id-1",
      phone: "+5549991112222",
      text: "qual a chave pix?",
      payload: { senderName: "Pedro" },
    });
    expect(db.tables.whatsapp_outbox).toHaveLength(1);
    expect(db.tables.whatsapp_outbox[0].payload.text).toContain("financeiro@lojacentral.com.br");

    // 2. General message (no workflow match) while AI is autonomous -> ONLY AI reply is queued (greeting/away suppressed!)
    db.tables.whatsapp_outbox.length = 0;
    await dispatchWhatsAppInboundFlows({
      storeId: "store-1",
      instanceId: "inst-1",
      provider: "evolution_api",
      threadId: "th-1",
      identityId: "id-1",
      phone: "+5549991112222",
      text: "Vocês têm tênis corrida número 41?",
      payload: { senderName: "Pedro" },
    });
    expect(db.tables.whatsapp_outbox.length).toBeGreaterThanOrEqual(1);
    expect(db.tables.whatsapp_outbox.every((row: any) => !String(row.idempotency_key).startsWith("greeting:"))).toBe(true);
    expect(db.tables.whatsapp_outbox.every((row: any) => !String(row.idempotency_key).startsWith("away:"))).toBe(true);
  });

  it("21-Niche Coverage, Polymorphic Memory Dossier, Dynamic Corporate Store Name & Adaptive SPIN", async () => {
    const all21Niches: UnifiedNicheId[] = [
      "beauty_salon",
      "barbershop",
      "aesthetics_clinic",
      "healthcare",
      "dental",
      "psychology",
      "vet_petshop",
      "gastronomy",
      "market_perishables",
      "pharmacy",
      "automotive",
      "tourism",
      "retail",
      "real_estate",
      "services",
      "law_firm",
      "accounting",
      "education",
      "events",
      "organizations",
      "generic",
    ];

    for (const niche of all21Niches) {
      const persona = buildNichePersonaDirectives(niche);
      expect(persona.roleLabel.length).toBeGreaterThan(5);
      const skills = listSkillsForNiche(niche);
      expect(skills.length).toBeGreaterThanOrEqual(2);
      const checklist = evaluateSondagemChecklist({ nicheId: niche, transcriptText: "" });
      expect(checklist.totalCount).toBeGreaterThanOrEqual(2);
      const spin = buildAdaptiveSpinQuestionsForNiche(niche);
      if (niche !== "tourism") {
        expect(spin.spinExamples.toLowerCase()).not.toContain("viajar");
        const facts = buildSdrKnownFacts("Preciso de atendimento amanhã", niche);
        expect(listMissingSdrFields(facts)).not.toContain("destino");
      }
    }

    // Dossier updater reads aiRes.content (not just aiRes.text) and avoids travel missingInfo on non-tourism handoff
    const updatedDossier = await updateLeadStructuredDossierWithAi({
      storeId: "store-gastro",
      latestMessageText: "Quero pedir 2 pizzas grandes calabresa para entrega hoje pagando no Pix",
      existingDossier: normalizeDossier(null),
      nicheId: "gastronomy",
    });
    expect(updatedDossier.niche_id).toBe("gastronomy");
    expect(updatedDossier.demanda_principal).toContain("pizzas");
    expect(updatedDossier.forma_pagamento).toBe("PIX");
    expect(updatedDossier.demanda.destinos).toEqual([]);

    const handoff = buildExecutiveHandoffSummary({
      leadName: "Lucas",
      phone: "5549991234567",
      nicheId: "gastronomy",
      priority: "normal",
      targetDepartment: "atendimento",
      summaryReason: "Transferência solicitada",
      dossier: normalizeDossier({ niche_id: "gastronomy" }),
      sondagemPct: 33,
      crmProposalStatus: "none",
      quotesConsulted: [],
      recentHighlights: [],
    });
    expect(handoff.recommendedNextAction.toLowerCase()).not.toContain("destino");
    expect(handoff.recommendedNextAction.toLowerCase()).not.toContain("passageiros");

    // Corporate travel disruption resolves agency name dynamically from stores.name (zero "Excelência Tour" hardcode)
    mockDbRef.current = createInMemoryDb({
      stores: [{ id: "agency-alpha", name: "Alpha Corporate Travel" }],
    });
    const anac = await toolHandleAnacFlightDisruption({
      agencyId: "agency-alpha",
      pnr: "XYZ987",
      flightNumber: "LA3456",
      reason: "airline_delay" as any,
      delayHours: 5,
      passengerPhone: "5511999990000",
    });
    expect(anac.rightsSummary).toContain("Alpha Corporate Travel");
    expect(anac.rightsSummary).not.toContain("Excelência Tour");
  });
});
