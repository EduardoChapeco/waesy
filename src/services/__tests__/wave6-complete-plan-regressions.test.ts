import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MCP_TOOL_REGISTRY } from "@/registries/mcp-tool-registry";
import { AI_TOOLS_RISK_REGISTRY } from "@/registries/ai-tools-risk-registry";
import { getFiscalCalendarAlertsLogic } from "../vertical-ai-modules.functions";

describe("Wave 6 Final Regressions — Complete Plan Closure", () => {
  it("1.3 & 4.2: Dead legacy files ai-pool.ts and ai-builder-generator.ts are deleted", () => {
    expect(fs.existsSync(path.resolve(process.cwd(), "src/services/ai-pool.ts"))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), "src/services/ai-builder-generator.ts"))).toBe(false);
  });

  it("2.1 & 2.2: copilot-react-orchestrator has dedicated video & biolink_cluster handlers and marks degradedFallback explicitly", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/copilot-react-orchestrator.ts"),
      "utf8",
    );
    expect(src).toContain('canonicalType === "video" || canonicalType === "motion_video"');
    expect(src).toContain('canonicalType === "biolink_cluster"');
    expect(src).toContain("docDegradedFallback");
    expect(src).not.toContain("Estrutura pronta para personalização com dados reais no Universal Document Studio.");
    expect(src).not.toContain("Protótipo interativo compilado pelo Waesy Copilot.");
  });

  it("2.8: Global HITL gate in mcp-server.functions.ts covers EXTERNAL_WRITE, FINANCIAL, and IRREVERSIBLE tools", () => {
    const mcpSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/mcp-server.functions.ts"),
      "utf8",
    );
    expect(mcpSrc).toContain("AI_TOOLS_RISK_REGISTRY");
    expect(mcpSrc).toContain("awaiting_approval");
    expect(AI_TOOLS_RISK_REGISTRY.email_send_corporate.riskTier).toBe("EXTERNAL_WRITE");
    expect(AI_TOOLS_RISK_REGISTRY.connector_vercel_deploy.riskTier).toBe("EXTERNAL_WRITE");
    expect(AI_TOOLS_RISK_REGISTRY.transact_unified_listing.riskTier).toBe("FINANCIAL");
    expect(AI_TOOLS_RISK_REGISTRY.connector_github_ops.requiresExplicitConfirmation).toBe(true);
    expect(AI_TOOLS_RISK_REGISTRY.connector_slack_post.requiresExplicitConfirmation).toBe(true);
    expect(AI_TOOLS_RISK_REGISTRY.connector_notion_ops.requiresExplicitConfirmation).toBe(true);
  });

  it("3.6: Real OAuth-gated Google Calendar, Google Drive, and Microsoft OneDrive MCP tools are registered", () => {
    for (const tool of [
      "connector_google_calendar_ops",
      "connector_google_drive_search",
      "connector_microsoft_drive_search",
    ]) {
      expect(MCP_TOOL_REGISTRY[tool], `Missing ${tool}`).toBeDefined();
      expect(MCP_TOOL_REGISTRY[tool].tier).toBe("store_staff");
    }
  });

  it("3.4 & 6.1: Artifact panel bridges directly to Corporate Email and CopilotDossierPanel renders recentEmails", () => {
    const artifactPanel = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/chat/copilot-artifact-panel.tsx"),
      "utf8",
    );
    expect(artifactPanel).toContain("/workspace/atendimento/email");
    expect(artifactPanel).toContain("Enviar por E-mail");

    const dossierPanel = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/atendimento/copilot-dossier-panel.tsx"),
      "utf8",
    );
    expect(dossierPanel).toContain("recentEmails");
    expect(dossierPanel).toContain("E-mails Corporativos");
  });

  it("5.3: getFiscalCalendarAlertsLogic evaluates real Brazilian federal obligations for MEI, Simples Nacional, and Lucro Presumido", async () => {
    const mei = await getFiscalCalendarAlertsLogic({
      referenceMonth: 5,
      referenceYear: 2026,
      companyRegime: "mei",
    });
    expect(mei.data.assessmentStatus).toBe("evaluated");
    expect(mei.data.obligations.some((o) => o.obligationName.includes("DAS-MEI"))).toBe(true);
    expect(mei.data.obligations.some((o) => o.obligationName.includes("DASN-SIMEI"))).toBe(true);

    const simples = await getFiscalCalendarAlertsLogic({
      referenceMonth: 3,
      referenceYear: 2026,
      companyRegime: "simples_nacional",
    });
    expect(simples.data.assessmentStatus).toBe("evaluated");
    expect(simples.data.obligations.some((o) => o.obligationName.includes("PGDAS-D"))).toBe(true);
    expect(simples.data.obligations.some((o) => o.obligationName.includes("DEFIS"))).toBe(true);

    const presumido = await getFiscalCalendarAlertsLogic({
      referenceMonth: 4,
      referenceYear: 2026,
      companyRegime: "lucro_presumido",
    });
    expect(presumido.data.assessmentStatus).toBe("evaluated");
    expect(presumido.data.obligations.some((o) => o.obligationName.includes("EFD-Contribuições"))).toBe(true);
    expect(presumido.data.obligations.some((o) => o.obligationName.includes("IRPJ / CSLL"))).toBe(true);
  });

  it("4.2b: ai-builder-composition marks degradedFallback explicitly when LLM fails", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/ai-builder-composition.functions.ts"),
      "utf8",
    );
    expect(src).toContain("degradedFallback: true");
  });
});
