import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveNicheDashboardConfig } from "@/lib/niches/niche-dashboard-config";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { UNIFIED_NICHE_SPECS, type UnifiedNicheId } from "@/lib/niches/niche-ssot";

describe("Workspace Dashboard — Nomenclatura e semântica de unidades", () => {
  const allUnifiedNiches = Object.keys(UNIFIED_NICHE_SPECS) as UnifiedNicheId[];

  it("remove 'Saúde Operacional' e alinha labels ao domínio e unidade de minutos em todos os nichos", () => {
    for (const nicheId of allUnifiedNiches) {
      const semantics = getNicheSemantics({ primary_niche_id: nicheId, settings: { niche: nicheId } });
      const cfg = resolveNicheDashboardConfig(semantics, nicheId);
      const { kpiLabels } = cfg;

      expect(kpiLabels.summaryTitle).toBeTruthy();
      expect(kpiLabels.summaryTitle).not.toMatch(/sa[úu]de/i);
      expect(kpiLabels.summaryTitle.split(/\s+/).length).toBeLessThanOrEqual(6);

      expect(kpiLabels.chartTitle).toBeTruthy();
      expect(kpiLabels.chartTitle.split(/\s+/).length).toBeLessThanOrEqual(6);

      expect(kpiLabels.inProgressLabel).toBeTruthy();
      expect(kpiLabels.inProgressLabel).not.toContain("/");
      expect(kpiLabels.catalogActiveLabel).toBeTruthy();

      // slaLabel exibe perf.averagePrepMinutes em minutos — nunca pode ser taxa percentual ou contagem
      expect(kpiLabels.slaLabel).toMatch(/tempo m[ée]dio/i);
      expect(kpiLabels.slaLabel).not.toMatch(/taxa de ocupa|propostas ativas|check-in realizado/i);
    }
  });

  it("usa terminologia nativa para salão de beleza (appointments)", () => {
    const semantics = getNicheSemantics({ primary_niche_id: "beauty_salon", settings: { niche: "beauty_salon" } });
    const cfg = resolveNicheDashboardConfig(semantics, "beauty_salon");
    expect(cfg.kpiLabels.summaryTitle).toBe("Resumo da Agenda");
    expect(cfg.kpiLabels.chartTitle).toBe("Evolução de Atendimentos");
    expect(cfg.kpiLabels.slaLabel).toBe("Tempo médio de atendimento");
    expect(cfg.kpiLabels.inProgressLabel).toBe("Em atendimento");
    expect(cfg.kpiLabels.catalogActiveLabel).toBe("Serviços ativos");
  });

  it("erradica jargões e inconsistências nas telas de Visão Geral, CRM e métricas", () => {
    const workspaceIndex = fs.readFileSync(path.resolve(process.cwd(), "src/routes/workspace.index.tsx"), "utf8");
    const crmDashboard = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/workspace/crm/crm-dashboard-view.tsx"),
      "utf8",
    );
    const dashboardFns = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/dashboard.functions.ts"),
      "utf8",
    );
    const contextualMetrics = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/contextual-metrics.functions.ts"),
      "utf8",
    );

    expect(workspaceIndex).not.toContain("Saúde Operacional");
    expect(workspaceIndex).not.toContain("Faltas (No-Shows)");
    expect(workspaceIndex).not.toContain("Em andamento / fila");
    expect(workspaceIndex).not.toContain("Lucro líquido (Livro-Caixa)");
    expect(workspaceIndex).toContain("nicheConfig.kpiLabels.summaryTitle");
    expect(workspaceIndex).toContain("title={nicheConfig.kpiLabels.chartTitle}");

    expect(crmDashboard).not.toContain("Saúde do Funil Comercial");
    expect(crmDashboard).toContain("Resumo do Funil");

    expect(dashboardFns).not.toContain("Último(a)");
    expect(dashboardFns).toContain("Seg. passada");

    expect(contextualMetrics).not.toContain("Saúde do catálogo");
  });
});
