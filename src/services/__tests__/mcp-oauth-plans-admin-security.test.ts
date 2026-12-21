import { describe, expect, it } from "vitest";
import { computePkceS256Challenge, verifyPkceS256 } from "@/services/mcp-oauth-provider.server";
import {
  ADMIN_MCP_TOOL_REGISTRY,
  getAdminMcpToolByName,
} from "@/registries/mcp-admin-tool-registry";
import { getAllMcpTools, getMcpToolByName } from "@/registries/mcp-tool-registry";
import { evaluateMcpToolPolicy, resolveEffectiveStoreMcpPolicy } from "@/lib/mcp/mcp-policy-engine";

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
});
