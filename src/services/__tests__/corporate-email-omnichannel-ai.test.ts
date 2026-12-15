import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  buildTrackedEmailSubject,
  extractCorrelationTokensFromText,
  generateEmailTraceHash,
  renderEmailTemplateVariables,
  stripCorrelationTokensFromSubject,
} from "@/lib/email/email-correlation";

const mockExecuteUnifiedAiCall = vi.fn();

vi.mock("@/services/api-orchestrator.functions", () => ({
  executeUnifiedAiCall: (...args: any[]) => mockExecuteUnifiedAiCall(...args),
}));

import {
  ingestInboundCorporateEmail,
  runEmailAutomationsForStore,
} from "@/services/corporate-email.functions";

function createInMemorySupabaseMock(seed: {
  threads?: any[];
  tickets?: any[];
  customers?: any[];
  members?: any[];
  rules?: any[];
  bookings?: any[];
  stores?: any[];
}) {
  const inserted: Record<string, any[]> = {
    corporate_email_threads: [],
    corporate_email_messages: [],
    operator_support_messages: [],
    notifications: [],
    corporate_email_automation_logs: [],
  };
  const updated: Record<string, any[]> = {
    corporate_email_threads: [],
    corporate_email_automation_rules: [],
  };

  function makeQuery(table: string) {
    let rows: any[] = [];
    if (table === "corporate_email_threads") rows = seed.threads || [];
    else if (table === "operator_support_tickets") rows = seed.tickets || [];
    else if (table === "leads_crm" || table === "customers" || table === "customers_crm") rows = seed.customers || [];
    else if (table === "workspace_members") rows = seed.members || [];
    else if (table === "corporate_email_automation_rules") rows = seed.rules || [];
    else if (table === "travel_bookings") rows = seed.bookings || [];
    else if (table === "stores") rows = seed.stores || [];

    const filters: Array<(r: any) => boolean> = [];

    const builder: any = {
      select: () => builder,
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      ilike: (col: string, val: any) => {
        filters.push((r) => String(r[col] || "").toLowerCase() === String(val || "").toLowerCase());
        return builder;
      },
      in: (col: string, vals: any[]) => {
        const set = new Set(vals);
        filters.push((r) => set.has(r[col]));
        return builder;
      },
      not: (col: string, _op: string, val: any) => {
        filters.push((r) => r[col] !== val && r[col] !== undefined);
        return builder;
      },
      gte: () => builder,
      lte: () => builder,
      limit: () => builder,
      order: () => builder,
      maybeSingle: async () => {
        const match = rows.find((r) => filters.every((fn) => fn(r))) || null;
        return { data: match, error: null };
      },
      single: async () => {
        const match = rows.find((r) => filters.every((fn) => fn(r))) || null;
        return { data: match, error: null };
      },
      then: (resolve: any) => {
        const matched = rows.filter((r) => filters.every((fn) => fn(r)));
        return Promise.resolve({ data: matched, error: null }).then(resolve);
      },
      insert: (payload: any) => {
        const arr = Array.isArray(payload) ? payload : [payload];
        const withIds = arr.map((item, idx) => ({
          id: item.id || `${table}-${Date.now()}-${idx}`,
          ...item,
        }));
        if (!inserted[table]) inserted[table] = [];
        inserted[table].push(...withIds);
        return {
          select: () => ({
            single: async () => ({ data: withIds[0], error: null }),
          }),
          then: (resolve: any) => Promise.resolve({ data: withIds, error: null }).then(resolve),
        };
      },
      update: (patch: any) => {
        if (!updated[table]) updated[table] = [];
        updated[table].push(patch);
        return {
          eq: () => ({
            eq: () => Promise.resolve({ data: null, error: null }),
            then: (resolve: any) => Promise.resolve({ data: null, error: null }).then(resolve),
          }),
        };
      },
    };
    return builder;
  }

  return {
    db: { from: (table: string) => makeQuery(table) } as any,
    inserted,
    updated,
  };
}

describe("Corporate Email Omnichannel, Hash Correlation & AI Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("gera e extrai hashes determinísticos (#EML-XXXX, #TK-XXXX, [TRD:], [PNR:])", () => {
    const hash = generateEmailTraceHash("store-1-cliente");
    expect(hash).toMatch(/^#EML-[A-Z0-9]{4}$/);

    const tracked = buildTrackedEmailSubject({
      subject: "Reacomodação de voo",
      emailHash: hash,
      ticketCode: "#TK-2026-0042",
      chatThreadId: "12345678-aaaa-bbbb-cccc-1234567890ab",
      pnrLocator: "ab12cd",
    });

    expect(tracked).toContain(hash);
    expect(tracked).toContain("#TK-2026-0042");
    expect(tracked).toContain("[TRD:12345678]");
    expect(tracked).toContain("[PNR:AB12CD]");

    const extracted = extractCorrelationTokensFromText(tracked);
    expect(extracted.emailHash).toBe(hash);
    expect(extracted.ticketCode).toBe("#TK-2026-0042");
    expect(extracted.chatThreadShortId).toBe("12345678");
    expect(extracted.pnrLocator).toBe("AB12CD");

    expect(stripCorrelationTokensFromSubject(tracked)).toBe("Reacomodação de voo");
  });

  it("renderiza variáveis de automação para viagens e aniversários", () => {
    const rendered = renderEmailTemplateVariables(
      "Olá {{nome}}, sua viagem para {{destino}} é em {{data_viagem}}.",
      { nome: "Maria", destino: "Gramado", data_viagem: "2026-12-10" },
    );
    expect(rendered).toBe("Olá Maria, sua viagem para Gramado é em 2026-12-10.");
  });

  it("ingestInboundCorporateEmail correlaciona ticket, classifica como urgente via IA e notifica equipe", async () => {
    mockExecuteUnifiedAiCall.mockResolvedValue({
      success: true,
      text: JSON.stringify({
        category: "urgent",
        urgency: "critical",
        summary: "Voo cancelado pela cia aérea, passageiro precisa de reacomodação imediata.",
        suggestedReply: "Olá, já estamos verificando a reacomodação prioritária.",
        detectedPnr: "XYZ999",
        confidence: 0.96,
      }),
    });

    const { db, inserted } = createInMemorySupabaseMock({
      tickets: [
        {
          id: "tkt-1",
          store_id: "store-1",
          ticket_code: "#TK-2026-0042",
          thread_id: "wa-thread-1",
        },
      ],
      customers: [
        {
          id: "cust-1",
          store_id: "store-1",
          full_name: "João Silva",
          email: "atendimento@operadora.com.br",
        },
      ],
      members: [{ store_id: "store-1", profile_id: "staff-1" }],
    });

    const res = await ingestInboundCorporateEmail({
      db,
      storeId: "store-1",
      fromEmail: "atendimento@operadora.com.br",
      toEmails: ["suporte@agencia.com.br"],
      subject: "URGENTE: Cancelamento voo [#TK-2026-0042] [PNR:XYZ999]",
      bodyText: "O voo foi cancelado e precisa de reacomodação hoje.",
      runAiTriage: true,
    });

    expect(res.matchedTicketId).toBe("tkt-1");
    expect(res.aiResult?.category).toBe("urgent");
    expect(res.aiResult?.urgency).toBe("critical");
    expect(inserted.corporate_email_threads).toHaveLength(1);
    expect(inserted.corporate_email_messages).toHaveLength(1);
    expect(inserted.operator_support_messages).toHaveLength(1);
    expect(inserted.notifications).toHaveLength(1);
    expect(inserted.notifications[0].type).toBe("email_urgent");
  });

  it("runEmailAutomationsForStore dispara automações de aniversário e viagem próxima", async () => {
    const todayMmDd = new Date().toISOString().slice(5, 10);
    const { db, inserted } = createInMemorySupabaseMock({
      stores: [{ id: "store-1", name: "Agência Teste", slug: "agencia", settings: {} }],
      rules: [
        {
          id: "rule-bday",
          store_id: "store-1",
          trigger_type: "customer_birthday",
          channel: "email",
          subject_template: "Feliz Aniversário, {{nome}}!",
          body_template: "Parabéns {{nome}}!",
          is_active: true,
          total_sent: 0,
        },
        {
          id: "rule-d7",
          store_id: "store-1",
          trigger_type: "travel_approaching_d7",
          channel: "email",
          subject_template: "Sua viagem para {{destino}} está chegando!",
          body_template: "Olá {{nome}}, embarque em {{data_viagem}}.",
          is_active: true,
          total_sent: 0,
        },
      ],
      customers: [
        {
          id: "cust-bday",
          store_id: "store-1",
          full_name: "Ana Costa",
          email: "ana@cliente.com",
          birth_date: `1992-${todayMmDd}`,
        },
      ],
      bookings: [
        {
          id: "bk-1",
          store_id: "store-1",
          customer_id: "cust-bday",
          passenger_name: "Ana Costa",
          customer_email: "ana@cliente.com",
          destination: "Maceió",
          travel_date: new Date(Date.now() + 6 * 86400000).toISOString(),
        },
      ],
    });

    const outcome = await runEmailAutomationsForStore({ db, storeId: "store-1" });
    expect(outcome.processedRules).toBe(2);
    expect(outcome.sentCount).toBe(2);
    expect(inserted.corporate_email_automation_logs).toHaveLength(2);
    expect(inserted.corporate_email_automation_logs[0].subject).toContain("Ana Costa");
    expect(inserted.corporate_email_automation_logs[1].subject).toContain("Maceió");
  });
});
