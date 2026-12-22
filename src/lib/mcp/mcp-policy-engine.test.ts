import { describe, expect, it } from "vitest";
import {
  DEFAULT_MCP_GLOBAL_CONTROLS,
  evaluateMcpToolPolicy,
  resolveEffectiveStoreMcpPolicy,
} from "./mcp-policy-engine";

describe("mcp-policy-engine — isolamento multi-tenant, planos, quotas e audiência", () => {
  it("bloqueia OAuth externo e escrita no plano free, mas permite leitura interna do Copilot nos módulos básicos", () => {
    const policy = resolveEffectiveStoreMcpPolicy({ planTier: "free" });

    const externalCall = evaluateMcpToolPolicy({
      toolName: "catalog_get_product_details",
      toolModule: "catalog",
      toolTier: "store_staff",
      requiredScope: "catalog:read",
      isReadOnly: true,
      callerKind: "oauth_tenant",
      callerAudience: "waesy-mcp-tenant",
      callerScopes: ["catalog:read"],
      effectiveStorePolicy: policy,
      expectedAudience: "waesy-mcp-tenant",
    });
    expect(externalCall.allowed).toBe(false);
    expect(externalCall.code).toBe("EXTERNAL_OAUTH_DISABLED");

    const copilotRead = evaluateMcpToolPolicy({
      toolName: "catalog_get_product_details",
      toolModule: "catalog",
      toolTier: "store_staff",
      requiredScope: "catalog:read",
      isReadOnly: true,
      callerKind: "copilot",
      effectiveStorePolicy: policy,
      todayCallsUsed: 10,
    });
    expect(copilotRead.allowed).toBe(true);

    const copilotWrite = evaluateMcpToolPolicy({
      toolName: "update_product_stock",
      toolModule: "catalog",
      toolTier: "store_staff",
      requiredScope: "catalog:write",
      isReadOnly: false,
      callerKind: "copilot",
      effectiveStorePolicy: policy,
    });
    expect(copilotWrite.allowed).toBe(false);
    expect(copilotWrite.code).toBe("PLAN_WRITE_DENIED");
  });

  it("desbloqueia módulo MCP quando add-on comercial está contratado", () => {
    const policy = resolveEffectiveStoreMcpPolicy({
      planTier: "starter",
      activeAddons: ["module_tourism_studio"],
    });
    const res = evaluateMcpToolPolicy({
      toolName: "tourism_list_proposals",
      toolModule: "tourism",
      toolTier: "store_staff",
      requiredScope: "tourism:read",
      isReadOnly: true,
      callerKind: "oauth_tenant",
      callerAudience: "waesy-mcp-tenant",
      callerScopes: ["tourism:read"],
      effectiveStorePolicy: policy,
      expectedAudience: "waesy-mcp-tenant",
    });
    expect(res.allowed).toBe(true);
  });

  it("rejeita token de tenant no servidor admin e bloqueia não-admin em tools admin_only", () => {
    const res = evaluateMcpToolPolicy({
      toolName: "admin_list_stores_health",
      toolModule: "admin_master",
      toolTier: "admin_only",
      requiredScope: "admin:read",
      callerKind: "oauth_tenant",
      callerAudience: "waesy-mcp-tenant",
      callerIsPlatformAdmin: true,
      expectedAudience: "waesy-mcp-admin",
    });
    expect(res.allowed).toBe(false);
    expect(res.httpStatus).toBe(403);
    expect(res.code).toBe("AUDIENCE_MISMATCH");

    const nonAdmin = evaluateMcpToolPolicy({
      toolName: "admin_list_stores_health",
      toolModule: "admin_master",
      toolTier: "admin_only",
      requiredScope: "admin:read",
      callerKind: "oauth_admin",
      callerAudience: "waesy-mcp-admin",
      callerIsPlatformAdmin: false,
      expectedAudience: "waesy-mcp-admin",
    });
    expect(nonAdmin.allowed).toBe(false);
    expect(nonAdmin.code).toBe("ADMIN_REQUIRED");
  });

  it("respeita cota diária, override do Admin Master e kill-switch global", () => {
    const policy = resolveEffectiveStoreMcpPolicy({
      planTier: "starter",
      storeOverride: {
        storeId: "store-1",
        isMcpBlocked: false,
        dailyCallsLimit: 20,
        extraAllowedModules: ["sponsors"],
        blockedModules: [],
        blockedTools: ["orders_update_order_status"],
      },
      globalControls: {
        ...DEFAULT_MCP_GLOBAL_CONTROLS,
        writeToolsEnabled: true,
      },
    });

    const quotaExceeded = evaluateMcpToolPolicy({
      toolName: "sponsors_list_campaigns",
      toolModule: "sponsors",
      toolTier: "store_staff",
      requiredScope: "sponsors:read",
      isReadOnly: true,
      callerKind: "oauth_tenant",
      callerAudience: "waesy-mcp-tenant",
      callerScopes: ["sponsors:read"],
      effectiveStorePolicy: policy,
      todayCallsUsed: 20,
    });
    expect(quotaExceeded.allowed).toBe(false);
    expect(quotaExceeded.httpStatus).toBe(429);
    expect(quotaExceeded.code).toBe("DAILY_QUOTA_EXCEEDED");

    const blockedTool = evaluateMcpToolPolicy({
      toolName: "orders_update_order_status",
      toolModule: "orders",
      toolTier: "store_staff",
      requiredScope: "orders:write",
      callerKind: "oauth_tenant",
      callerAudience: "waesy-mcp-tenant",
      callerScopes: ["orders:write"],
      effectiveStorePolicy: policy,
      todayCallsUsed: 1,
    });
    expect(blockedTool.allowed).toBe(false);
    expect(blockedTool.code).toBe("TOOL_BLOCKED");
  });
});
