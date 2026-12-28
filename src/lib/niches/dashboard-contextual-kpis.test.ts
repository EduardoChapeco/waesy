import { describe, expect, it } from "vitest";
import { buildNicheEfficiencyKpis } from "./niche-dashboard-config";

const baseInput = {
  grossRevenueCents: 100000,
  netRevenueCents: 80000,
  completedCount: 18,
  cancelledCount: 2,
  cancellationRatePct: 10,
  averagePrepMinutes: 19,
  delayedCount: 1,
  newCustomers30d: 12,
  newLeads30d: 25,
  abandonedCartsCount: 4,
  criticalStockCount: 3,
  ordersNeedsSeparation: 5,
  activeProductsCount: 10,
  vgvActiveCents: 50000000,
  activeProposalsCount: 7,
  tourismQuotesCount: 14,
  tourismOpenProposalsCount: 6,
  tourismUpcomingGroupsCount: 2,
  tourismSalesCount: 5,
  tourismCommissionCents: 15000,
  tourismConversionRatePct: 35,
  todayAppointmentsCount: 9,
  noShowsTodayCount: 1,
  appointmentNoShowRatePct: 12,
  appointmentAttendanceRatePct: 88,
  openTablesCount: 4,
  openServiceOrdersCount: 8,
  waitingApprovalOsCount: 3,
  openServiceOrdersValueCents: 420000,
  serviceOrderCompletionRatePct: 90,
  eventTicketsSoldCount: 200,
  eventCheckinsCount: 150,
};

describe("buildNicheEfficiencyKpis", () => {
  it("calcula KPIs reais de turismo (conversão e comissão)", () => {
    const kpis = buildNicheEfficiencyKpis(
      {
        dataDomain: "tourism",
        ordersDestination: "/workspace/turismo/cotacoes",
        catalogDestination: "/workspace/turismo/propostas",
        catalogSubtitle: () => "Disponibilidade Ativa",
      },
      baseInput,
    );
    expect(kpis[0].value).toBe("35%");
    expect(kpis[1].value).toBe("15%");
    expect(kpis.some((k) => k.label.includes("Estoque"))).toBe(false);
  });

  it("calcula KPIs reais de agenda/clínica (comparecimento e falta)", () => {
    const kpis = buildNicheEfficiencyKpis(
      {
        dataDomain: "appointments",
        ordersDestination: "/workspace/agenda",
        catalogDestination: "/workspace/agenda/servicos",
        catalogSubtitle: () => "Grade Disponível",
      },
      baseInput,
    );
    expect(kpis[0].value).toBe("88%");
    expect(kpis[1].value).toBe("12%");
    expect(kpis.some((k) => k.label.includes("Carrinho"))).toBe(false);
  });

  it("calcula KPIs reais de eventos (check-in % e pendentes na portaria)", () => {
    const kpis = buildNicheEfficiencyKpis(
      {
        dataDomain: "events",
        ordersDestination: "/workspace/eventos",
        catalogDestination: "/workspace/eventos",
        catalogSubtitle: () => "Ativo",
      },
      baseInput,
    );
    expect(kpis[0].value).toBe("75%");
    expect(kpis[1].value).toBe("50");
  });

  it("calcula KPIs reais de varejo (taxa de entrega e margem líquida)", () => {
    const kpis = buildNicheEfficiencyKpis(
      {
        dataDomain: "commerce",
        ordersDestination: "/workspace/pedidos",
        catalogDestination: "/workspace/catalogo/produtos",
        catalogSubtitle: (n) => `${n} alertas`,
      },
      baseInput,
    );
    expect(kpis[0].value).toBe("90%");
    expect(kpis[1].value).toBe("80%");
  });
});
