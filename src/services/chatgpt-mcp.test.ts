import { beforeEach, describe, it, expect, vi } from "vitest";
import { z } from "zod";

const state = vi.hoisted(() => ({
  env: {} as Record<string, string>,
  claims: {} as Record<string, unknown>,
  user: "",
  member: { role: "owner" } as any,
  grant: { access_level: "full" } as any,
  store: {
    plan_tier: "enterprise",
    subscription_tier: "enterprise",
    subscription_status: "active",
  } as any,
  attempt: { id: "attempt" } as any,
  handler: vi.fn(async () => ({ ok: true })),
  db: vi.fn(),
  authError: false,
  auditError: false,
  scopedClient: { marker: "RLS-client" },
}));
vi.mock("@/lib/env", () => ({ getEnvVar: (key: string) => state.env[key] }));
vi.mock("@/lib/supabase", () => ({
  getAnonServerClient: () => ({
    auth: {
      getClaims: async () => ({
        data: { claims: state.claims },
        error: state.authError ? new Error("invalid") : null,
      }),
      getUser: async () => ({ data: { user: { id: state.user } }, error: null }),
    },
  }),
  getServerClient: () => ({
    from: (name: string) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        gt: () => chain,
        update: () => chain,
        insert: () => chain,
        maybeSingle: async () => ({
          data:
            name === "workspace_members"
              ? state.member
              : name === "store_mcp_oauth_grants"
                ? state.grant
                : state.store,
          error: null,
        }),
        single: async () => ({
          data: state.attempt,
          error: state.auditError ? new Error("duplicate") : null,
        }),
        then: (resolve: any) => resolve({ data: [], error: null }),
      };
      state.db(name);
      return chain;
    },
  }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => state.scopedClient }));
vi.mock("@/lib/rate-limiter", () => ({ enforceRateLimit: () => {} }));
vi.mock("@/lib/architecture/module-plan-governance", () => ({
  resolveStoreWorkspaceCapabilities: () => ({
    capabilities: ["tourism_ops", "crm_customers", "financial_ledger", "agenda_services"],
  }),
}));
vi.mock("@/registries/mcp-tool-registry", () => ({
  getMcpToolByName: () => ({
    tier: "store_staff",
    description: "Test",
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string" },
        action: { type: "string" },
        title: { type: "string" },
      },
      required: ["storeId"],
    },
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      action: z.string().optional(),
      title: z.string().optional(),
    }),
    handler: state.handler,
  }),
}));
import { handleChatGptMcp, validChatGptClaims, chatGptMcpMetadata } from "./chatgpt-mcp.server";
const resource = "https://waesy.example/api/mcp/v1/chatgpt";
const issuer = "https://auth.example/auth/v1";
const storeId = "a1111111-1111-4111-8111-111111111111";
const tokenUser = "b1111111-1111-4111-8111-111111111111";
const key = "c1111111-1111-4111-8111-111111111111";
const call = (method: string, params: object = {}, token = true, id: unknown = 1) =>
  handleChatGptMcp(
    new Request(resource, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer signed-test" } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", ...(id === null ? {} : { id }), method, params }),
    }),
  );
const tool = (name: string, args: object = {}, token = true) =>
  call("tools/call", { name, arguments: { storeId, ...args } }, token);

beforeEach(() => {
  state.env = {
    WAESY_CHATGPT_MCP_ENABLED: "1",
    WAESY_CHATGPT_MCP_SECURITY_READY: "1",
    WAESY_CHATGPT_MCP_RESOURCE: resource,
    WAESY_CHATGPT_MCP_CLIENT_ID: "client",
    VITE_SUPABASE_URL: "https://auth.example",
    VITE_SUPABASE_ANON_KEY: "anon-key",
  };
  state.claims = {
    iss: issuer,
    aud: resource,
    client_id: "client",
    role: "authenticated",
    sub: tokenUser,
    exp: Math.floor(Date.now() / 1000) + 60,
  };
  state.user = tokenUser;
  state.member = { role: "owner" };
  state.grant = { access_level: "full" };
  state.store = {
    plan_tier: "enterprise",
    subscription_tier: "enterprise",
    subscription_status: "active",
  };
  state.authError = false;
  state.auditError = false;
  state.handler.mockClear();
  state.db.mockClear();
});

describe("Waesy ChatGPT MCP entry point", () => {
  it("fails closed before explicit feature activation", async () => {
    state.env.WAESY_CHATGPT_MCP_ENABLED = "0";
    expect((await call("initialize")).status).toBe(503);
  });
  it("provides protocol handshake, OAuth resource metadata and 202 notification", async () => {
    expect((await (await call("initialize", {}, false)).json()).result.protocolVersion).toBe(
      "2025-03-26",
    );
    expect((await call("notifications/initialized", {}, false, null)).status).toBe(202);
    expect((await chatGptMcpMetadata().json()).resource).toBe(resource);
    const resp = await tool("tasks_list", {}, false);
    expect(resp.status).toBe(401);
    expect(resp.headers.get("www-authenticate")).toContain("resource_metadata=");
    expect(state.handler).not.toHaveBeenCalled();
  });
  it("refuses wrong issuer, audience, client, expiry, service role or user mismatch", async () => {
    const config = { issuer, resource, clientId: "client" };
    for (const bad of [
      { iss: "https://evil.example" },
      { aud: "authenticated" },
      { client_id: "different" },
      { exp: 1 },
      { role: "service_role" },
      { aud: [resource, "other"] },
    ]) {
      expect(validChatGptClaims({ ...state.claims, ...bad }, config)).toBe(false);
    }
    state.user = storeId;
    expect((await tool("tasks_list")).status).toBe(401);
    expect(state.handler).not.toHaveBeenCalled();
  });
  it("blocks revoked or cross-tenant memberships and grants", async () => {
    state.member = null;
    expect((await (await tool("tasks_list")).json()).result.isError).toBe(true);
    state.member = { role: "owner" };
    state.grant = null;
    expect((await (await tool("tasks_list")).json()).result.isError).toBe(true);
    expect(state.handler).not.toHaveBeenCalled();
  });
  it("blocks write on read plan even with a full grant; rejects hidden action", async () => {
    state.store = { plan_tier: "basic", subscription_tier: "basic", subscription_status: "active" };
    expect(
      (await (await tool("tasks_create", { title: "new", idempotencyKey: key })).json()).result
        .isError,
    ).toBe(true);
    expect(
      (await (await tool("tasks_list", { action: "create", title: "new" })).json()).result.isError,
    ).toBe(true);
    expect(state.handler).not.toHaveBeenCalled();
    const good = await (await tool("tasks_list")).json();
    expect(good.result.structuredContent.ok).toBe(true);
    expect(state.handler.mock.calls[0][0].supabase).toEqual(state.scopedClient);
    expect(state.handler.mock.calls[0][1].action).toBe("list");
  });
  it("requires idempotency and durable attempt; prevents replay", async () => {
    expect((await (await tool("tasks_create", { title: "new" })).json()).result.isError).toBe(true);
    state.auditError = true;
    expect(
      (await (await tool("tasks_create", { title: "new", idempotencyKey: key })).json()).result
        .isError,
    ).toBe(true);
    expect(state.handler).not.toHaveBeenCalled();
    state.auditError = false;
    expect(
      (await (await tool("tasks_create", { title: "new", idempotencyKey: key })).json()).result
        .structuredContent.ok,
    ).toBe(true);
  });
  it("lists only allowed tools with read/write annotations", async () => {
    const { result } = await (await call("tools/list", {}, false)).json();
    expect(result.tools.find((t: any) => t.name === "tasks_list").annotations.readOnlyHint).toBe(
      true,
    );
    expect(
      result.tools.find((t: any) => t.name === "tasks_create").annotations.destructiveHint,
    ).toBe(true);
    expect(result.tools.some((t: any) => t.name === "connector_github_ops")).toBe(false);
  });
});
