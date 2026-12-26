import { describe, expect, it } from "vitest";
import { computePkceS256Challenge, verifyPkceS256 } from "@/services/mcp-oauth-provider.server";
import {
  ADMIN_MCP_TOOL_REGISTRY,
  getAdminMcpToolByName,
} from "@/registries/mcp-admin-tool-registry";
import { getAllMcpTools, getMcpToolByName } from "@/registries/mcp-tool-registry";
import { AI_TOOLS_RISK_REGISTRY } from "@/registries/ai-tools-risk-registry";
import { evaluateMcpToolPolicy, matchMcpScope, resolveEffectiveStoreMcpPolicy } from "@/lib/mcp/mcp-policy-engine";

describe("MCP OAuth 2.1, Plan Governance & Admin Isolation — Suíte Adversarial", () => {
  it("valida PKCE S256 corretamente e rejeita verifier adulterado", () => {
    const verifier = "waesy_pkce_verifier_super_secret_0123456789abcdef";
    const challenge = computePkceS256Challenge(verifier);
    expect(verifyPkceS256(verifier, challenge)).toBe(true);
    expect(verifyPkceS256("verifier_invalido", challenge)).toBe(false);
    expect(verifyPkceS256("", challenge)).toBe(false);
  });

  it("isola fisicamente o registry do Admin Master fora do registry de Tenant", () => {
    const tenantTools = new Set(getAllMcpTools().map((t) => t.name));
    expect(ADMIN_MCP_TOOL_REGISTRY.length).toBeGreaterThanOrEqual(10);

    for (const adminTool of ADMIN_MCP_TOOL_REGISTRY) {
      expect(tenantTools.has(adminTool.name)).toBe(false);
      expect(adminTool.requiredScope.startsWith("admin:")).toBe(true);
    }

    expect(getAdminMcpToolByName("admin_mcp_update_plan_policy")).toBeDefined();
    expect(getMcpToolByName("admin_mcp_update_plan_policy")).toBeUndefined();
  });

  it("expõe as novas tools tenant (editorial_studio, forms, sponsors, affiliates, tasks, branded_app)", () => {
    const expected = [
      "editorial_list_posts",
      "editorial_get_format_specs",
      "editorial_create_draft_post",
      "forms_list_forms",
      "forms_list_submissions",
      "sponsors_list_campaigns",
      "affiliates_list_overview",
      "tasks_list_workspace_cards",
      "tasks_create_workspace_card",
      "branded_app_get_status",
    ];
    for (const name of expected) {
      const entry = getMcpToolByName(name);
      expect(entry, `Tool ${name} ausente no MCP_TOOL_REGISTRY`).toBeDefined();
      expect(entry?.tier).toBe("store_staff");
    }
  });

  it("bloqueia loja bloqueada por override do Admin Master mesmo no plano enterprise", () => {
    const policy = resolveEffectiveStoreMcpPolicy({
      planTier: "enterprise",
      storeOverride: {
        storeId: "store-blocked",
        isMcpBlocked: true,
        extraAllowedModules: [],
        blockedModules: [],
        blockedTools: [],
      },
    });
    const decision = evaluateMcpToolPolicy({
      toolName: "editorial_list_posts",
      toolModule: "editorial_studio",
      toolTier: "store_staff",
      requiredScope: "editorial:read",
      isReadOnly: true,
      callerKind: "oauth_tenant",
      callerAudience: "waesy-mcp-tenant",
      callerScopes: ["editorial:read"],
      effectiveStorePolicy: policy,
      expectedAudience: "waesy-mcp-tenant",
    });
    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe("STORE_BLOCKED");
  });

  it("bloqueia escrita em plano basic mesmo com escopo editorial:write", () => {
    const policy = resolveEffectiveStoreMcpPolicy({ planTier: "basic" });
    const decision = evaluateMcpToolPolicy({
      toolName: "editorial_create_draft_post",
      toolModule: "editorial_studio",
      toolTier: "store_staff",
      requiredScope: "editorial:write",
      isReadOnly: false,
      callerKind: "oauth_tenant",
      callerAudience: "waesy-mcp-tenant",
      callerScopes: ["editorial:write"],
      effectiveStorePolicy: policy,
      expectedAudience: "waesy-mcp-tenant",
    });
    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe("PLAN_WRITE_DENIED");
  });

  it("normaliza escopos canônicos (store: prefix e aliases email/finance/pos) e expõe engines puras de turismo", async () => {
    expect(matchMcpScope(["catalog:read"], "store:catalog:read")).toBe(true);
    expect(matchMcpScope(["corporate_email:read"], "store:email:read")).toBe(true);
    expect(matchMcpScope(["financial:read"], "store:finance:read")).toBe(true);
    expect(matchMcpScope(["financial:write"], "store:pos:write")).toBe(true);
    expect(matchMcpScope(["catalog:read"], "store:catalog:write")).toBe(false);

    const emailTool = getMcpToolByName("email_list_corporate_inbox");
    expect(emailTool?.module).toBe("corporate_email");

    const scorerTool = getMcpToolByName("tourism_rank_flights");
    expect(scorerTool?.tier).toBe("public");
    expect(scorerTool?.idempotent).toBe(true);

    const esgTool = getMcpToolByName("tourism_calculate_flight_carbon");
    expect(esgTool?.tier).toBe("public");
    expect(esgTool?.idempotent).toBe(true);
    const esgRes = await esgTool!.handler({} as any, {
      originIata: "GRU",
      destinationIata: "LIS",
      cabinClass: "economy",
      passengersCount: 1,
      roundTrip: true,
    });
    expect(esgRes.totalDistanceKm).toBeGreaterThan(14000);
    expect(esgRes.totalCo2Kg).toBeGreaterThan(1000);
  });

  it("classifica 100% das tools do MCP_TOOL_REGISTRY em AI_TOOLS_RISK_REGISTRY (zero tools sem risco definido)", () => {
    const allTools = getAllMcpTools();
    const unclassified = allTools
      .filter((t) => !AI_TOOLS_RISK_REGISTRY[t.name])
      .map((t) => t.name);
    expect(unclassified).toEqual([]);
    expect(AI_TOOLS_RISK_REGISTRY.tourism_convert_proposal_to_trip.riskTier).toBe("FINANCIAL");
    expect(AI_TOOLS_RISK_REGISTRY.ads_sync_retention_custom_audience.riskTier).toBe("EXTERNAL_WRITE");
    expect(AI_TOOLS_RISK_REGISTRY.connector_google_calendar_ops.riskTier).toBe("EXTERNAL_WRITE");
  });
});
