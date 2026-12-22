import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { computeExtraServicesChargeCents } from "@/lib/tourism/proposal-normalization";
import {
  formatProposalHotelDateRange,
  resolveProposalHotelSummaryStatus,
} from "@/components/tourism/proposals/proposal-ui-helpers";

const WORKSPACE_FILE = path.resolve(
  process.cwd(),
  "src/components/tourism/unified-proposal-workspace.tsx",
);

describe("Wizard Nova Proposta — Contagem de Etapas, Hotel Vazio e Traslados", () => {
  const workspaceSource = fs.readFileSync(WORKSPACE_FILE, "utf8");

  it("não exibe rótulo fixo 'Passo a Passo (6 Etapas)' e usa contagem dinâmica das abas visíveis", () => {
    expect(workspaceSource).not.toContain("Passo a Passo (6 Etapas)");
    expect(workspaceSource).toContain("Passo a Passo ({visibleWizardTabs.length} Etapas)");
    expect(workspaceSource).toContain("{visibleWizardTabs.map((tab) => {");
  });

  it("não exibe 'Confirmada' incondicional no card de hospedagem do resumo", () => {
    const hotelCardStart = workspaceSource.indexOf("{/* Card Hotel */}");
    const hotelCardEnd = workspaceSource.indexOf("{/* Card Traslados */}", hotelCardStart);
    expect(hotelCardStart).toBeGreaterThan(-1);
    expect(hotelCardEnd).toBeGreaterThan(hotelCardStart);

    const hotelCardBlock = workspaceSource.slice(hotelCardStart, hotelCardEnd);
    expect(hotelCardBlock).not.toContain("Confirmada");
    expect(hotelCardBlock).toContain("resolveProposalHotelSummaryStatus");
    expect(hotelCardBlock).toContain("formatProposalHotelDateRange");
    expect(hotelCardBlock).toContain("Nome não informado");
  });

  it("classifica honestamente hotel vazio, hotel sem datas e hotel completo na proposta", () => {
    expect(resolveProposalHotelSummaryStatus([{ hotel_name: "" }])).toMatchObject({
      label: "Pendente",
      isIncomplete: true,
      hasNamedHotel: false,
    });
    expect(
      resolveProposalHotelSummaryStatus([{ hotel_name: "Hotel Exemplo", checkin_date: "2026-12-20" }]),
    ).toMatchObject({
      label: "Incompleta",
      isIncomplete: true,
      hasNamedHotel: true,
    });
    expect(
      resolveProposalHotelSummaryStatus([
        { hotel_name: "Hotel Exemplo", checkin_date: "2026-12-20", checkout_date: "2026-12-25" },
      ]),
    ).toMatchObject({
      label: "Na proposta",
      isIncomplete: false,
      hasNamedHotel: true,
    });
  });

  it("formata período do hotel sem sufixo solto ' a ' quando falta check-out", () => {
    expect(formatProposalHotelDateRange("2026-12-20", "2026-12-25")).toBe("20/12/2026 a 25/12/2026");
    expect(formatProposalHotelDateRange("2026-12-20", "")).toBe("Check-in 20/12/2026");
    expect(formatProposalHotelDateRange("", "2026-12-25")).toBe("Check-out 25/12/2026");
    expect(formatProposalHotelDateRange("", "")).toBeNull();
  });

  it("rotula valor e soma de traslados de forma honesta com a matemática real por item (sem alterar cálculo)", () => {
    const transferBlockStart = workspaceSource.indexOf("{/* ETAPA: TRASLADOS & RECEPTIVO */}");
    const transferBlockEnd = workspaceSource.indexOf("ETAPA: PASSEIOS", transferBlockStart);
    expect(transferBlockStart).toBeGreaterThan(-1);
    expect(transferBlockEnd).toBeGreaterThan(transferBlockStart);

    const transferBlock = workspaceSource.slice(transferBlockStart, transferBlockEnd);
    expect(transferBlock).not.toContain("Valor Individual");
    expect(transferBlock).toContain("Valor do Item (fixo)");
    expect(transferBlock).toContain("Somar ao Total (por item)");

    // Confirma matemática atual existente: R$ 100,00 com add_to_quote soma 10000 centavos (não multiplica por adultos)
    const chargedCents = computeExtraServicesChargeCents(
      [{ price_cents: 10000, add_to_quote: true }],
      [],
    );
    expect(chargedCents).toBe(10000);
    // Por adulto (2x) no dock divide o total por totalAdults
    const perAdultCents = Math.round(chargedCents / Math.max(1, 2));
    expect(perAdultCents).toBe(5000);
  });

  it("botão Próximo avança até a última etapa de WIZARD_STEP_ORDER (precificacao) e sincroniza abas OCR", () => {
    expect(workspaceSource).toContain("stepTab !== WIZARD_STEP_ORDER[WIZARD_STEP_ORDER.length - 1]");
    expect(workspaceSource).not.toContain('stepTab !== "pagamento"');
    expect(workspaceSource).toContain("detectedOcrServiceTabs");
    expect(workspaceSource).not.toContain("<span>Somar ao Total</span>");
  });
});
