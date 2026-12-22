import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeStoreSupportFaqs,
  buildDeterministicKbReplySuggestion,
  computeSupportDashboardMetrics,
} from "@/lib/support/helpdesk-engine";

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("Support E2E Refactor (Waves 1-5)", () => {
  it("normalizes store FAQs and prioritizes matching FAQ over template in KB reply suggestions", () => {
    const faqs = normalizeStoreSupportFaqs([
      {
        id: "f1",
        question: "Qual o prazo de reembolso?",
        answer: "O reembolso via Pix é concluído em até 2 dias úteis após aprovação.",
        category: "Financeiro",
        active: true,
      },
      {
        id: "f2",
        question: "Pergunta vazia",
        answer: "",
      },
      {
        id: "f3",
        question: "Como funciona troca inativa?",
        answer: "Não deve aparecer.",
        active: false,
      },
    ]);

    expect(faqs).toHaveLength(2);
    expect(faqs.filter((f) => f.active)).toHaveLength(1);
    const suggestion = buildDeterministicKbReplySuggestion({
      subject: "Solicitação de reembolso",
      lastCustomerMessage: "Quando cai o prazo do reembolso?",
      customerName: "Ana",
      protocolCode: "#TK-2026-0010",
      storeName: "Loja Teste",
      knowledgeBase: null,
      faqs,
    });

    expect(suggestion.source).toBe("knowledge_base");
    expect(suggestion.matchedSnippets).toHaveLength(1);
    expect(suggestion.suggestedReply).toContain("2 dias úteis");
    expect(suggestion.suggestedReply).toContain("#TK-2026-0010");
  });

  it("computes honest support dashboard metrics with zero fake values on empty input", () => {
    const empty = computeSupportDashboardMetrics([], Date.parse("2026-12-22T12:00:00Z"));
    expect(empty.total).toBe(0);
    expect(empty.activeCount).toBe(0);
    expect(empty.slaCompliancePct).toBeNull();
    expect(empty.avgFirstResponseMinutes).toBeNull();
    expect(empty.avgResolutionHours).toBeNull();
    expect(empty.avgCsat).toBeNull();
    expect(empty.byStatus).toEqual([]);
  });

  it("computes SLA compliance, FRT, resolution hours, CSAT, and breakdowns accurately", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    const metrics = computeSupportDashboardMetrics(
      [
        {
          status: "resolved",
          channel: "whatsapp",
          category: "refund",
          priority: "high",
          created_at: "2026-12-22T08:00:00Z",
          first_responded_at: "2026-12-22T08:30:00Z",
          resolved_at: "2026-12-22T10:00:00Z",
          sla_due_at: "2026-12-22T12:00:00Z",
          csat_score: 5,
        },
        {
          status: "open",
          channel: "official_app",
          category: "other",
          priority: "urgent",
          created_at: "2026-12-22T09:00:00Z",
          sla_due_at: "2026-12-22T11:00:00Z",
          csat_score: null,
        },
      ],
      now,
    );

    expect(metrics.total).toBe(2);
    expect(metrics.openCount).toBe(1);
    expect(metrics.resolvedCount).toBe(1);
    expect(metrics.activeCount).toBe(1);
    expect(metrics.criticalSlaCount).toBe(1);
    expect(metrics.slaCompliancePct).toBe(50);
    expect(metrics.avgFirstResponseMinutes).toBe(30);
    expect(metrics.avgResolutionHours).toBe(2);
    expect(metrics.avgCsat).toBe(5);
    expect(metrics.ratedCount).toBe(1);
    expect(metrics.byChannel.map((c) => c.key).sort()).toEqual(["official_app", "whatsapp"]);
  });

  it("routes WhatsApp automation, contact forms, and Builder support blocks through insertCanonicalSupportTicket", () => {
    expect(read("src/services/support-tickets.functions.ts")).toContain(
      "export async function insertCanonicalSupportTicket",
    );
    expect(read("src/services/whatsapp-automation-runtime.server.ts")).toContain(
      "insertCanonicalSupportTicket",
    );
    expect(read("src/services/contact.functions.ts")).toContain("insertCanonicalSupportTicket");
    expect(read("src/services/builder.functions.ts")).toContain("insertCanonicalSupportTicket");
    expect(read("src/components/branded-app/renderers/native-interactive-views.tsx")).toContain(
      "createdTicket",
    );
    expect(read("src/components/builder/blocks/ContactFormDirect.tsx")).toContain("createdTicket");
  });

  it("enforces tenant-scoped reviews cache, recovery ticket action, submodule nav, and clean typography", () => {
    const avaliacoes = read("src/routes/workspace.avaliacoes.tsx");
    expect(avaliacoes).toContain('["store-reviews-list", scopedStoreId || "none"]');
    expect(avaliacoes).toContain("SupportSubmoduleNavigation");
    expect(avaliacoes).toContain("recoveryTicketMutation");
    expect(avaliacoes).toContain("Abrir Chamado");

    const suporte = read("src/routes/workspace.suporte.tsx");
    expect(suporte).toContain("SupportSubmoduleNavigation");
    expect(suporte).toContain("SupportKpiStrip");
    expect(suporte).toContain("SupportDashboardPanel");
    expect(suporte).toContain("SupportInboundFormsPanel");
    expect(suporte).toContain("SupportRmaPanel");
    expect(suporte).toContain("SupportKnowledgePanel");
    expect(suporte).toContain("SlidersHorizontal");
    expect(suporte).not.toMatch(/text-2xs|text-3xs/);

    const qualidade = read("src/routes/workspace.qualidade.tsx");
    expect(qualidade).toContain("SupportSubmoduleNavigation");
  });
});
