import { beforeEach, describe, expect, it, vi } from "vitest";
import { getWhatsAppNicheCatalog, isStoreMobilityContext } from "@/lib/niches/niche-ssot";
import {
  buildHybridTemplateFromQuickAnswer,
  buildMetaTemplateSubmissionPayload,
  extractTemplateVariables,
  formatMetaSyncStatusLabel,
  interpolateDynamicTemplateText,
  mapMetaGraphStatusToLocal,
  renderHybridTemplateForProvider,
} from "@/lib/whatsapp-hybrid-templates";
import {
  computeCampaignStaggerSchedule,
  filterCampaignAudienceIdentities,
} from "@/services/whatsapp-automation.functions";
import {
  conditionMatches,
  dispatchWhatsAppInboundFlows,
  parseSmartDelayMs,
} from "@/services/whatsapp-automation-runtime.server";
import { DEFAULT_COMPANY_SCHEDULE } from "@/lib/atendimento/auto-routing-schedule";

const mockDbRef: { current: any } = { current: null };

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => mockDbRef.current,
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
  };
}

describe("WhatsApp Automations — ManyChat Templates, Hybrid Routing, Flow Conditions & Campaign Guardrails", () => {
  beforeEach(() => {
    mockDbRef.current = null;
  });

  it("carrega presets dinâmicos por nicho (tourism) sem 'Waesy' no rodapé e substitui variáveis em cabeçalho, corpo, rodapé e URL", () => {
    const catalog = getWhatsAppNicheCatalog("tourism", "Excelência Tour");
    expect(catalog.tabLabel).toBe("Blocos do Segmento");
    expect(catalog.defaultFooter).toBe("Excelência Tour");
    expect(catalog.defaultFooter.toLowerCase()).not.toContain("waesy");

    const shortcuts = catalog.templates.map((t) => t.shortcut);
    expect(shortcuts).toEqual(
      expect.arrayContaining([
        "boas_vindas_viagem",
        "sondagem_orcamento",
        "proposta_pronta_png",
        "cotacao_enviada",
        "lembrete_embarque_d2",
        "pos_viagem_avaliacao",
        "reativacao_ferias",
      ]),
    );
    expect(catalog.variables).toEqual(
      expect.arrayContaining(["{{destino}}", "{{data_embarque}}", "{{link_proposta}}"]),
    );

    const cotacao = catalog.templates.find((t) => t.shortcut === "cotacao_enviada")!;
    const vars = extractTemplateVariables(cotacao.header, cotacao.body, catalog.defaultFooter, ...cotacao.buttons.map((b) => b.value));
    expect(vars).toEqual(expect.arrayContaining(["nome_cliente", "destino", "data_embarque", "link_proposta"]));

    const rendered = interpolateDynamicTemplateText(cotacao.body, {
      nome_cliente: "Maria Silva",
      destino: "Cancún",
      data_embarque: "15/07/2026",
      link_proposta: "https://excelenciatour.com/p/2048",
    });
    expect(rendered).toContain("Maria Silva");
    expect(rendered).toContain("Cancún");
    expect(rendered).toContain("15/07/2026");
    expect(rendered).toContain("https://excelenciatour.com/p/2048");
    expect(rendered).not.toContain("{{");
  });

  it("aplica nichamento estrito em 100% dos blocos e templates (Turismo >= 6 blocos, zero Mobilidade/Varejo; Gastronomia, Beleza, Oficina e Mobilidade isolados)", () => {
    const tourism = getWhatsAppNicheCatalog("tourism", "Excelência Tour");
    expect(tourism.blocks.length).toBeGreaterThanOrEqual(6);
    const tourismText = JSON.stringify(tourism).toLowerCase();
    expect(tourismText).not.toContain("mobilidade");
    expect(tourismText).not.toContain("corrida");
    expect(tourismText).not.toContain("frete");
    expect(tourismText).not.toContain("cardápio");
    expect(tourismText).not.toContain("pedido confirmado na loja");
    expect(tourismText).not.toContain("rastrear entrega");
    expect(tourism.blocks.map((b) => b.actionKey)).toEqual(
      expect.arrayContaining([
        "tourism_triage_4as",
        "corporate_travel_quote",
        "send_proposal_png",
        "tourism_pre_boarding_voucher",
        "tourism_post_trip_nps",
        "tourism_rfv_reactivation",
      ]),
    );

    const gastro = getWhatsAppNicheCatalog("gastronomy", "Pizzaria Bella");
    expect(gastro.tabLabel).toBe("Blocos do Segmento");
    expect(gastro.defaultFooter).toBe("Pizzaria Bella");
    expect(gastro.blocks.map((b) => b.actionKey)).toEqual(
      expect.arrayContaining(["catalog_reservation_sdr", "kds_status_notify", "delivery_status_notify", "loyalty_reactivation_sdr"]),
    );
    expect(JSON.stringify(gastro).toLowerCase()).not.toContain("embarque");
    expect(JSON.stringify(gastro).toLowerCase()).not.toContain("mobilidade");

    const beauty = getWhatsAppNicheCatalog("beauty_salon", "Studio Glow");
    expect(beauty.defaultFooter).toBe("Studio Glow");
    expect(beauty.blocks.map((b) => b.actionKey)).toEqual(
      expect.arrayContaining(["booking_schedule_sdr", "booking_noshow_reminder", "booking_waitlist_fill", "booking_return_cycle"]),
    );
    expect(JSON.stringify(beauty).toLowerCase()).not.toContain("embarque");
    expect(JSON.stringify(beauty).toLowerCase()).not.toContain("cardápio");
    expect(JSON.stringify(beauty).toLowerCase()).not.toContain("mobilidade");

    const auto = getWhatsAppNicheCatalog("automotive", "Auto Center Sul");
    expect(auto.blocks.map((b) => b.actionKey)).toEqual(
      expect.arrayContaining(["automotive_checkin_os", "automotive_quote_approval", "automotive_ready_pickup"]),
    );
    expect(JSON.stringify(auto).toLowerCase()).not.toContain("embarque");

    // Mobilidade aparece SOMENTE em contexto explícito de mobilidade/frete
    expect(isStoreMobilityContext({ niche: "tourism", name: "Excelência Tour" })).toBe(false);
    expect(isStoreMobilityContext({ segment: "mobilidade", name: "MotoLink Express" })).toBe(true);
    const mobility = getWhatsAppNicheCatalog("services", "MotoLink Express", { isMobilityContext: true });
    expect(mobility.blocks.some((b) => b.actionKey === "mobility_quote_dispatch")).toBe(true);
  });

  it("gera payload oficial Meta HSM (HEADER + BODY + FOOTER + BUTTONS) e roteia hibridamente Meta vs Evolution/WaSender", () => {
    const templateDef = buildHybridTemplateFromQuickAnswer(
      {
        shortcut: "cotacao_enviada",
        title: "Sua Proposta para {{destino}}",
        message: "Olá {{nome_cliente}}, sua proposta para {{destino}} está pronta em {{link_proposta}}.",
        category: "orcamento",
        header_type: "image",
        header_value: "https://cdn.excelenciatour.com/cancun.jpg",
        footer_text: "Excelência Tour",
        buttons_json: [
          { type: "url", label: "Ver Proposta", value: "https://excelenciatour.com/p/{{codigo}}" },
          { type: "pix_copy", label: "Copiar Pix", value: "pix@excelenciatour.com" },
          { type: "quick_reply", label: "Aprovar Roteiro" },
        ],
      },
      "Excelência Tour",
    );

    const metaSubmission = buildMetaTemplateSubmissionPayload({
      template: templateDef,
      sampleValues: {
        nome_cliente: "Maria Silva",
        destino: "Cancún",
        link_proposta: "https://excelenciatour.com/p/2048",
        codigo: "2048",
      },
      storeName: "Excelência Tour",
    });

    expect(metaSubmission.name).toBe("cotacao_enviada");
    expect(metaSubmission.category).toBe("MARKETING");
    const headerComp = metaSubmission.components.find((c) => c.type === "HEADER") as any;
    const bodyComp = metaSubmission.components.find((c) => c.type === "BODY") as any;
    const footerComp = metaSubmission.components.find((c) => c.type === "FOOTER") as any;
    const buttonsComp = metaSubmission.components.find((c) => c.type === "BUTTONS") as any;
    expect(headerComp?.format).toBe("IMAGE");
    expect(bodyComp?.text).toContain("{{1}}");
    expect(bodyComp?.example?.body_text?.[0]).toEqual([
      "Maria Silva",
      "Cancún",
      "https://excelenciatour.com/p/2048",
    ]);
    expect(footerComp?.text).toBe("Excelência Tour");
    expect(buttonsComp?.buttons).toHaveLength(3);
    expect(buttonsComp.buttons.map((b: any) => b.type)).toEqual(["URL", "COPY_CODE", "QUICK_REPLY"]);

    const metaRendered = renderHybridTemplateForProvider({
      template: templateDef,
      provider: "meta_cloud_api",
      variables: {
        nome_cliente: "Maria Silva",
        destino: "Cancún",
        link_proposta: "https://excelenciatour.com/p/2048",
        codigo: "2048",
      },
    });
    expect(metaRendered.mode).toBe("meta_template");
    if (metaRendered.mode === "meta_template") {
      expect(metaRendered.template.components.some((c) => c.type === "header")).toBe(true);
      expect(metaRendered.template.components.some((c) => c.type === "body")).toBe(true);
    }

    const evoRendered = renderHybridTemplateForProvider({
      template: templateDef,
      provider: "evolution_api",
      variables: {
        nome_cliente: "Maria Silva",
        destino: "Cancún",
        link_proposta: "https://excelenciatour.com/p/2048",
        codigo: "2048",
      },
    });
    expect(evoRendered.mode).toBe("media");
    if (evoRendered.mode === "media") {
      expect(evoRendered.mediaType).toBe("image");
      expect(evoRendered.mediaUrl).toBe("https://cdn.excelenciatour.com/cancun.jpg");
      expect(evoRendered.renderedText).toContain("Maria Silva");
      expect(evoRendered.renderedText).toContain("pix@excelenciatour.com");
      expect(evoRendered.renderedText).toContain("Excelência Tour");
      expect(evoRendered.renderedText.toLowerCase()).not.toContain("waesy");
    }

    expect(formatMetaSyncStatusLabel(mapMetaGraphStatusToLocal("APPROVED"))).toBe("Aprovado");
    expect(formatMetaSyncStatusLabel(mapMetaGraphStatusToLocal("PENDING"))).toBe("Em Análise");
    expect(formatMetaSyncStatusLabel(mapMetaGraphStatusToLocal("REJECTED"))).toBe("Rejeitado");
  });

  it("avalia corretamente todas as condições de fluxo (expediente, atendente online, estágio RFV, tag e delay)", () => {
    expect(conditionMatches({ config: { action: "within_schedule", text: "dentro" } }, { isWithinSchedule: true })).toBe(true);
    expect(conditionMatches({ config: { action: "within_schedule", text: "dentro" } }, { isWithinSchedule: false })).toBe(false);
    expect(conditionMatches({ config: { action: "within_schedule", text: "fora" } }, { isWithinSchedule: false })).toBe(true);

    expect(conditionMatches({ config: { action: "agent_online", text: "sim" } }, { hasOnlineAgent: true })).toBe(true);
    expect(conditionMatches({ config: { action: "agent_online", text: "nao" } }, { hasOnlineAgent: false })).toBe(true);
    expect(conditionMatches({ config: { action: "agent_online", text: "sim" } }, { hasOnlineAgent: false })).toBe(false);

    expect(conditionMatches({ config: { action: "rfv_stage", text: "Ex-Cliente" } }, { rfvStage: "ex_cliente" })).toBe(true);
    expect(conditionMatches({ config: { action: "rfv_stage", text: "VIP" } }, { rfvStage: "lead" })).toBe(false);

    expect(conditionMatches({ config: { action: "customer_tag", text: "europa, vip" } }, { tags: ["VIP", "cancun"] })).toBe(true);
    expect(conditionMatches({ config: { action: "customer_tag", text: "europa" } }, { tags: ["nacional"] })).toBe(false);

    expect(parseSmartDelayMs("15m")).toBe(15 * 60_000);
    expect(parseSmartDelayMs("2h")).toBe(2 * 3_600_000);
    expect(parseSmartDelayMs("1d")).toBe(86_400_000);
  });

  it("filtra audiência de campanha com opt-out estrito (leads + clientes), segmentação RFV/Tag/Origem/Última Compra e zero envio quando segmento é vazio", () => {
    const now = new Date("2026-11-23T14:00:00Z");
    const identities = [
      { id: "id_1", phone_e164: "+554999990001", display_name: "Maria", consent_status: "opted_in" },
      { id: "id_2", phone_e164: "+554999990002", display_name: "João OptOut", consent_status: "opted_in" },
      { id: "id_3", phone_e164: "+554999990003", display_name: "Ana Sem Consent", consent_status: "unknown" },
      { id: "id_4", phone_e164: "+554999990004", display_name: "Carlos Antigo", consent_status: "opted_in" },
    ];
    const crmRecords = [
      {
        phone: "554999990001",
        rfv_segment: "recorrente",
        tags: ["vip", "europa"],
        source: "omnipage",
        last_purchase_at: "2026-11-01T12:00:00Z",
        whatsapp_opt_out: false,
      },
      {
        phone: "554999990002",
        rfv_segment: "recorrente",
        tags: ["vip"],
        source: "omnipage",
        last_purchase_at: "2026-11-10T12:00:00Z",
        whatsapp_opt_out: true,
      },
      {
        phone: "554999990004",
        rfv_segment: "ex_cliente",
        tags: ["nacional"],
        source: "meta_ads",
        last_purchase_at: "2025-01-10T12:00:00Z",
        whatsapp_opt_out: false,
      },
    ];

    const matched = filterCampaignAudienceIdentities({
      identities,
      crmRecords,
      optOutPhones: [],
      audienceFilter: { rfv_segment: "recorrente", tag: "vip", source: "omnipage", last_purchase_days: 30 },
      now,
    });
    expect(matched.map((m) => m.id)).toEqual(["id_1"]);

    // Invariante anti-spam: segmento sem correspondência NUNCA dispara para toda a base
    const zeroMatched = filterCampaignAudienceIdentities({
      identities,
      crmRecords,
      optOutPhones: [],
      audienceFilter: { rfv_segment: "vip", tag: "cruzeiro_antartida" },
      now,
    });
    expect(zeroMatched).toHaveLength(0);

    // Cadência anti-ban + adiamento automático fora do expediente (domingo 23:00 BRT -> segunda 08:00 BRT)
    const sundayNight = new Date("2026-11-23T02:00:00Z"); // Domingo 23:00 America/Sao_Paulo
    const s0 = computeCampaignStaggerSchedule({
      queueIndex: 0,
      ratePerMin: 10,
      respectBusinessHours: true,
      companySchedule: DEFAULT_COMPANY_SCHEDULE,
      now: sundayNight,
    });
    const s1 = computeCampaignStaggerSchedule({
      queueIndex: 1,
      ratePerMin: 10,
      respectBusinessHours: true,
      companySchedule: DEFAULT_COMPANY_SCHEDULE,
      now: sundayNight,
    });
    expect(s0.deferredToBusinessHours).toBe(true);
    expect(new Date(s1.nextAttemptAt).getTime() - new Date(s0.nextAttemptAt).getTime()).toBe(6000);
  });

  it("intercepta resposta 'SAIR' no inbound revogando consentimento, marcando opt-out no CRM e cancelando outbox pendente sem disparar fluxos", async () => {
    const db = createInMemoryDb({
      stores: [{ id: "store-1", name: "Excelência Tour", settings: {} }],
      chat_threads: [{ id: "th-1", store_id: "store-1", metadata: {} }],
      whatsapp_contact_identities: [
        { id: "ident-1", store_id: "store-1", phone_e164: "+554999990001", consent_status: "opted_in" },
      ],
      leads_crm: [{ id: "lead-1", store_id: "store-1", phone: "554999990001", whatsapp_opt_out: false, status: "contacted" }],
      customers_crm: [{ id: "cust-1", store_id: "store-1", phone: "554999990001", whatsapp_opt_out: false }],
      whatsapp_campaign_recipients: [
        { id: "rec-1", store_id: "store-1", campaign_id: "camp-1", identity_id: "ident-1", status: "queued" },
      ],
      whatsapp_outbox: [
        { id: "ob-1", store_id: "store-1", recipient_phone: "+554999990001", status: "pending", payload: { campaign_id: "camp-1" } },
      ],
      store_workflows: [
        {
          id: "wf-1",
          store_id: "store-1",
          channel: "whatsapp",
          status: "active",
          trigger_type: "whatsapp_inbound",
          nodes: [
            { id: "t1", type: "trigger", title: "Inbound", config: { event: "whatsapp_inbound" } },
            { id: "a1", type: "action", title: "Enviar", config: { action: "send_text", text: "Promoção!" } },
          ],
          edges: [],
        },
      ],
      whatsapp_flow_runs: [],
      whatsapp_scheduled_messages: [],
    });
    mockDbRef.current = db;

    const runs = await dispatchWhatsAppInboundFlows({
      storeId: "store-1",
      instanceId: "inst-1",
      provider: "evolution_api",
      threadId: "th-1",
      identityId: "ident-1",
      phone: "+554999990001",
      text: "SAIR",
      payload: {},
    });

    expect(runs).toHaveLength(0);
    expect(db.tables.whatsapp_contact_identities[0].consent_status).toBe("opted_out");
    expect(db.tables.leads_crm[0].whatsapp_opt_out).toBe(true);
    expect(db.tables.customers_crm[0].whatsapp_opt_out).toBe(true);
    expect(db.tables.whatsapp_campaign_recipients[0].status).toBe("cancelled");
    expect(db.tables.whatsapp_outbox[0].status).toBe("dead_letter");
    expect(db.tables.whatsapp_outbox[0].last_error_code).toBe("OPT_OUT_SUPPRESSED");
  });
});
