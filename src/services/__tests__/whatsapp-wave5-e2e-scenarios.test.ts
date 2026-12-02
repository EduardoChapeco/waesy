import { describe, expect, it } from "vitest";
import {
  AiIntentClassificationSchema,
  detectSensitiveTriggerDeterministic,
  evaluateAiConfidenceAndHandoffGate,
  executeGlobalOptOutCascade,
  recordAiDecisionTrace,
  resolveAndRenderSmartTemplate,
} from "@/services/whatsapp-enterprise-ai-engine.server";

function makeWave5Db() {
  const tables: Record<string, any[]> = {
    chat_threads: [
      { id: "th-1", store_id: "store-1", status: "open" },
    ],
    customers_crm: [
      { id: "cust-1", store_id: "store-1", opt_out: false, whatsapp_opt_out: false },
    ],
    whatsapp_contact_identities: [
      { id: "ident-1", store_id: "store-1", opt_out: false },
    ],
    whatsapp_scheduled_messages: [
      { id: "sched-1", store_id: "store-1", thread_id: "th-1", status: "scheduled" },
    ],
    whatsapp_outbox: [
      { id: "ob-1", store_id: "store-1", thread_id: "th-1", status: "pending" },
      { id: "ob-2", store_id: "store-1", thread_id: "th-1", status: "accepted" },
    ],
    crm_cadence_enrollments: [
      { id: "cad-1", store_id: "store-1", customer_id: "cust-1", status: "active" },
    ],
    ai_conversation_sessions: [
      { id: "sess-1", store_id: "store-1", thread_id: "th-1", fsm_state: "discovery", handoff_mode: "ai_auto" },
    ],
    ai_decision_traces: [],
  };

  const makeBuilder = (table: string) => {
    const filters: Array<[string, string, any]> = [];
    let action: "select" | "insert" | "update" = "select";
    let payload: any = null;

    const match = (row: any) => {
      for (const [op, col, val] of filters) {
        if (op === "eq" && row[col] !== val) return false;
        if (op === "in" && (!Array.isArray(val) || !val.includes(row[col]))) return false;
      }
      return true;
    };

    const exec = async () => {
      const rows = tables[table] || [];
      if (action === "insert") {
        const row = { id: `${table}-${rows.length + 1}`, ...payload };
        rows.push(row);
        return { data: row, error: null };
      }
      if (action === "update") {
        const updated: any[] = [];
        for (const r of rows) {
          if (match(r)) {
            Object.assign(r, payload);
            updated.push(r);
          }
        }
        return { data: updated, error: null };
      }
      return { data: rows.filter(match), error: null };
    };

    const api: any = {
      select: () => api,
      insert: (p: any) => {
        action = "insert";
        payload = p;
        return api;
      },
      update: (p: any) => {
        action = "update";
        payload = p;
        return api;
      },
      eq: (c: string, v: any) => {
        filters.push(["eq", c, v]);
        return api;
      },
      in: (c: string, v: any[]) => {
        filters.push(["in", c, v]);
        return api;
      },
      then: (res: any, rej: any) => exec().then(res, rej),
    };
    return api;
  };

  return {
    tables,
    from: (table: string) => makeBuilder(table),
  } as any;
}

describe("Onda 4 & 5 — Enterprise Bot/SDR/IA, Smart Templates, Meta 24h HSM & Opt-Out Cascade", () => {
  it("Cenário 3A: Confidence & sensitivity gate triggers automatic human_handoff on low confidence, missing RAG, or PIX discount request", () => {
    const pixTrigger = detectSensitiveTriggerDeterministic("quero fechar com desconto à vista no PIX, chama um atendente");
    expect(pixTrigger).toBe("unauthorized_discount");

    const parsed = AiIntentClassificationSchema.parse({
      intent: "negotiate_discount",
      confidence: 0.88,
      needs_rag: false,
      sensitive_trigger: pixTrigger,
      next_fsm_state: "objection_handling",
    });

    const gate1 = evaluateAiConfidenceAndHandoffGate({
      classification: parsed,
      text: "quero fechar com desconto à vista no PIX",
      ragHitsCount: 1,
      toolsExecutedCount: 1,
    });
    expect(gate1.shouldHandoff).toBe(true);
    expect(gate1.reason).toContain("unauthorized_discount");

    const gate2 = evaluateAiConfidenceAndHandoffGate({
      classification: AiIntentClassificationSchema.parse({
        intent: "policy_question",
        confidence: 0.85,
        needs_rag: true,
        sensitive_trigger: "none",
        next_fsm_state: "rag_answering",
      }),
      text: "qual a política de bagagem?",
      ragHitsCount: 0,
      toolsExecutedCount: 0,
    });
    expect(gate2.shouldHandoff).toBe(true);
    expect(gate2.reason).toContain("anti-alucinação");

    const gate3 = evaluateAiConfidenceAndHandoffGate({
      classification: AiIntentClassificationSchema.parse({
        intent: "quote_request",
        confidence: 0.91,
        needs_rag: true,
        sensitive_trigger: "none",
        next_fsm_state: "proposal_or_cart",
      }),
      text: "pacote Natal Luz novembro",
      ragHitsCount: 2,
      toolsExecutedCount: 1,
    });
    expect(gate3.shouldHandoff).toBe(false);
  });

  it("Cenário 3B & 4A: Smart Template Engine renders live variables without {{...}} literals and enforces Meta 24h HSM server-side gate", () => {
    const template = {
      slug: "turis_opcoes_pacote",
      body_template: "Oi {{nome_cliente}}! Temos opções para {{destino}} a partir de {{valor_minimo}}.",
      fallback_values_json: { nome_cliente: "viajante", valor_minimo: "consulte" },
      meta_template_name: "followup_proposta_24h",
      meta_language: "pt_BR",
      meta_status: "approved",
    };

    // Evolution API (freeform allowed) with missing valor_minimo uses safe fallback and zero literal {{...}}
    const evoRendered = resolveAndRenderSmartTemplate({
      provider: "evolution_api",
      template,
      variables: { nome_cliente: "Ana", destino: "Gramado / Natal Luz" },
    });
    expect(evoRendered.allowed).toBe(true);
    expect(evoRendered.mode).toBe("freeform");
    expect(evoRendered.renderedText).toBe("Oi Ana! Temos opções para Gramado / Natal Luz a partir de consulte.");
    expect(evoRendered.renderedText).not.toMatch(/\{\{[^}]+\}\}/);

    // Meta Cloud API with expired 24h window blocks unapproved freeform template
    const expiredMetaBlocked = resolveAndRenderSmartTemplate({
      provider: "whatsapp_meta_cloud",
      metaWindowExpiresAt: new Date(Date.now() - 4 * 3600_000).toISOString(),
      template: { ...template, meta_status: "local", meta_template_name: null },
      variables: { nome_cliente: "Ana", destino: "Gramado" },
    });
    expect(expiredMetaBlocked.allowed).toBe(false);
    expect(expiredMetaBlocked.mode).toBe("blocked_meta_window");

    // Meta Cloud API with expired 24h window allows approved HSM template
    const expiredMetaHsm = resolveAndRenderSmartTemplate({
      provider: "whatsapp_meta_cloud",
      metaWindowExpiresAt: new Date(Date.now() - 4 * 3600_000).toISOString(),
      template,
      variables: { nome_cliente: "Ana", destino: "Gramado" },
    });
    expect(expiredMetaHsm.allowed).toBe(true);
    expect(expiredMetaHsm.mode).toBe("meta_hsm");
    expect(expiredMetaHsm.metaTemplatePayload?.name).toBe("followup_proposta_24h");
  });

  it("Cenário 4B: Global opt-out cascade cancels scheduled messages, pending outbox, active cadences, and closes AI session", async () => {
    const db = makeWave5Db();

    await executeGlobalOptOutCascade({
      db,
      storeId: "store-1",
      threadId: "th-1",
      crmCustomerId: "cust-1",
      identityId: "ident-1",
    });

    await recordAiDecisionTrace({
      db,
      storeId: "store-1",
      threadId: "th-1",
      sessionId: "sess-1",
      turnId: "turn-optout-1",
      fsmStateBefore: "discovery",
      fsmStateAfter: "opt_out_closed",
      intent: "opt_out",
      confidence: 0.99,
      handoffTriggered: false,
    });

    expect(db.tables.chat_threads[0].status).toBe("archived");
    expect(db.tables.customers_crm[0].opt_out).toBe(true);
    expect(db.tables.customers_crm[0].whatsapp_opt_out).toBe(true);
    expect(db.tables.whatsapp_contact_identities[0].opt_out).toBe(true);
    expect(db.tables.ai_conversation_sessions[0].fsm_state).toBe("opt_out_closed");
    expect(db.tables.whatsapp_scheduled_messages[0].status).toBe("cancelled");
    expect(db.tables.whatsapp_outbox[0].status).toBe("cancelled");
    expect(db.tables.whatsapp_outbox[1].status).toBe("accepted"); // already accepted stays intact
    expect(db.tables.crm_cadence_enrollments[0].status).toBe("cancelled");
    expect(db.tables.ai_decision_traces).toHaveLength(1);
    expect(db.tables.ai_decision_traces[0].fsm_state_after).toBe("opt_out_closed");
  });
});
