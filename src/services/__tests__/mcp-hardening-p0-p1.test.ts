import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: { from: vi.fn(), rpc: vi.fn() },
}));

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => mockDb,
  getAnonServerClient: () => mockDb,
}));

import {
  computePkceS256Challenge,
  exchangeMcpOAuthCodeForTokens,
  extractActiveStoreAddons,
  isAllowedMcpRedirectUri,
  resolveMcpOAuthAccessToken,
  sha256Hex,
} from "@/services/mcp-oauth-provider.server";
import { getAdminMcpToolByName } from "@/registries/mcp-admin-tool-registry";
import { getFilteredMcpResourcesForCaller } from "@/services/mcp-server.functions";

describe("MCP P0/P1 Hardening Regression Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("isAllowedMcpRedirectUri permite HTTPS e loopback HTTP, bloqueia HTTP externo e javascript:", () => {
    expect(isAllowedMcpRedirectUri("https://claude.ai/oauth/callback")).toBe(true);
    expect(isAllowedMcpRedirectUri("http://127.0.0.1:8787/callback")).toBe(true);
    expect(isAllowedMcpRedirectUri("http://localhost:3000/callback")).toBe(true);
    expect(isAllowedMcpRedirectUri("http://evil.example.com/steal")).toBe(false);
    expect(isAllowedMcpRedirectUri("javascript:alert(1)")).toBe(false);
    expect(isAllowedMcpRedirectUri("data:text/html,x")).toBe(false);
  });

  it("extractActiveStoreAddons suporta TEXT[] e jsonb object ({ module: true })", () => {
    expect(extractActiveStoreAddons(["module_ads_booster", "module_tourism_studio"])).toEqual([
      "module_ads_booster",
      "module_tourism_studio",
    ]);
    expect(
      extractActiveStoreAddons({
        module_ads_booster: true,
        module_financial_erp: false,
        module_tourism_studio: true,
      }),
    ).toEqual(["module_ads_booster", "module_tourism_studio"]);
    expect(extractActiveStoreAddons(null)).toEqual([]);
  });

  it("exchangeMcpOAuthCodeForTokens bloqueia replay concorrente quando update atômico retorna null", async () => {
    const verifier = "pkce_verifier_0123456789abcdefghijklmnopqrstuvwxyz";
    const challenge = computePkceS256Challenge(verifier);
    const rawCode = "wmcp_code_replay_test";

    mockDb.from.mockImplementation((table: string) => {
      if (table === "mcp_oauth_codes") {
        const q: any = {
          select: () => q,
          eq: () => q,
          is: () => q,
          update: () => ({
            eq: () => ({
              is: () => ({
                select: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
          }),
          maybeSingle: async () => ({
            data: {
              code_hash: sha256Hex(rawCode),
              client_id: "wmcp_cli_1",
              user_id: "11111111-1111-4111-8111-111111111111",
              store_id: "22222222-2222-4222-8222-222222222222",
              audience: "waesy-mcp-tenant",
              scopes: ["catalog:read"],
              redirect_uri: "https://client.example.com/cb",
              code_challenge: challenge,
              consumed_at: null,
              expires_at: new Date(Date.now() + 60_000).toISOString(),
            },
            error: null,
          }),
        };
        return q;
      }
      throw new Error(`Unexpected table ${table}`);
    });

    await expect(
      exchangeMcpOAuthCodeForTokens({
        clientId: "wmcp_cli_1",
        code: rawCode,
        redirectUri: "https://client.example.com/cb",
        codeVerifier: verifier,
      }),
    ).rejects.toThrow("invalid_grant");
  });

  it("resolveMcpOAuthAccessToken rejeita token quando cliente OAuth foi desativado", async () => {
    mockDb.from.mockImplementation((table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        is: () => q,
        update: () => q,
        then: (res: any) => res({ data: null, error: null }),
        maybeSingle: async () => {
          if (table === "mcp_oauth_tokens") {
            return {
              data: {
                id: "tok-1",
                client_id: "wmcp_cli_disabled",
                user_id: "user-1",
                store_id: "store-1",
                audience: "waesy-mcp-tenant",
                scopes: ["catalog:read"],
                expires_at: new Date(Date.now() + 60_000).toISOString(),
                revoked_at: null,
              },
            };
          }
          if (table === "mcp_oauth_clients") {
            return { data: { is_active: false, audience: "waesy-mcp-tenant" } };
          }
          return { data: null };
        },
      };
      return q;
    });

    const resolved = await resolveMcpOAuthAccessToken("wmcp_oat_abc", "waesy-mcp-tenant");
    expect(resolved).toBeNull();
  });

  it("tools destrutivas do Admin MCP exigem confirmDestructiveAction=true", async () => {
    const ctx = { actorId: "admin-1", actorRole: "platform_admin", authVia: "oauth_admin" as const };
    const globalTool = getAdminMcpToolByName("admin_mcp_update_global_controls")!;
    const resGlobal = await globalTool.handler(
      { externalOauthEnabled: false, writeToolsEnabled: false, adminMcpEnabled: true, globallyBlockedTools: [], confirmDestructiveAction: false },
      ctx,
    );
    expect(resGlobal.requiresHumanApproval).toBe(true);
    expect(resGlobal.status).toBe("awaiting_confirmation");

    const planTool = getAdminMcpToolByName("admin_update_store_plan_tier")!;
    const resPlan = await planTool.handler(
      { storeId: "11111111-1111-4111-8111-111111111111", planTier: "enterprise", confirmDestructiveAction: false },
      ctx,
    );
    expect(resPlan.requiresHumanApproval).toBe(true);

    const revokeTool = getAdminMcpToolByName("admin_mcp_revoke_oauth_session")!;
    const resRevoke = await revokeTool.handler(
      { tokenId: "11111111-1111-4111-8111-111111111111", confirmDestructiveAction: false },
      ctx,
    );
    expect(resRevoke.requiresHumanApproval).toBe(true);
    expect(mockDb.from).not.toHaveBeenCalled();
  });

  it("admin_list_stores_health escapa wildcards % e _ em ilike", async () => {
    let capturedPattern = "";
    mockDb.from.mockImplementation(() => {
      const q: any = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: () => q,
        ilike: (_col: string, pattern: string) => {
          capturedPattern = pattern;
          return q;
        },
        then: (resolve: any) => resolve({ data: [] }),
      };
      return q;
    });

    const tool = getAdminMcpToolByName("admin_list_stores_health")!;
    await tool.handler({ search: "100%_loja", limit: 10 }, { actorId: "a", actorRole: "platform_admin", authVia: "cookie_session" });
    expect(capturedPattern).toBe("%100\\%\\_loja%");
  });

  it("getFilteredMcpResourcesForCaller filtra recursos privados por escopo do token OAuth", async () => {
    mockDb.from.mockImplementation((table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        is: () => q,
        update: () => q,
        then: (res: any) => res({ data: null, error: null }),
        maybeSingle: async () => {
          if (table === "mcp_oauth_tokens") {
            return {
              data: {
                id: "tok-1",
                client_id: "wmcp_cli_1",
                user_id: "user-1",
                store_id: "store-1",
                audience: "waesy-mcp-tenant",
                scopes: ["catalog:read"],
                expires_at: new Date(Date.now() + 60_000).toISOString(),
                revoked_at: null,
              },
            };
          }
          if (table === "mcp_oauth_clients") {
            return { data: { is_active: true, audience: "waesy-mcp-tenant" } };
          }
          if (table === "profiles") {
            return { data: { id: "user-1", role: "owner", store_id: "store-1" } };
          }
          if (table === "workspace_members") {
            return { data: { store_id: "store-1", role: "owner" } };
          }
          return { data: null };
        },
      };
      return q;
    });

    const resources = await getFilteredMcpResourcesForCaller("wmcp_oat_scoped");
    const uris = resources.map((r) => r.uri);
    expect(uris).toContain("public://directory/cities");
    expect(uris).toContain("store://store-1/catalog");
    expect(uris.some((u) => u.includes("/financial-summary"))).toBe(false);
    expect(uris.some((u) => u.includes("/leads"))).toBe(false);
    expect(uris.some((u) => u.includes("/sponsors"))).toBe(false);
  });

  it("mcp-tenant-expansion-tools e mcp.json mantêm colunas e protocolo válidos", () => {
    const expSrc = fs.readFileSync(path.resolve("src/registries/mcp-tenant-expansion-tools.ts"), "utf-8");
    expect(expSrc).toContain("crm_status, utm_source");
    expect(expSrc).not.toContain("active, contract_status");
    expect(expSrc).toContain("affiliate_user_id, order_id, total_commission_cents");
    expect(expSrc).not.toContain("affiliate_id, order_id, commission_cents");

    const discovery = JSON.parse(fs.readFileSync(path.resolve("public/.well-known/mcp.json"), "utf-8"));
    expect(discovery.protocolVersion).toBe("2025-03-26");
    expect(discovery.oauthMetadata).toBe("/api/oauth/mcp/metadata");

    const govSrc = fs.readFileSync(path.resolve("src/services/mcp-governance.functions.ts"), "utf-8");
    expect(govSrc).toContain("redirect_uri não autorizado para este cliente OAuth.");
    expect(govSrc).toContain("Limite de clientes OAuth conectados atingido");
  });
});
