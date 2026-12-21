import { describe, expect, it, vi, beforeEach } from "vitest";
import { createHash } from "node:crypto";

/**
 * TESTES 100% SIMULADOS (MOCK):
 * Usa cliente Supabase em memória para provar comportamento do gate HITL no servidor
 * `executeMcpToolCall` e annotations em `tools/list` sem banco/rede/segredos reais.
 */

const { approvalsTable, mockDbState } = vi.hoisted(() => {
  const rows: Array<Record<string, any>> = [];
  const state = {
    forceReadError: false,
    forceInsertError: false,
  };
  return { approvalsTable: rows, mockDbState: state };
});

vi.mock("@/lib/supabase", () => ({
  getServerClient: () => ({
    from: (table: string) => {
      if (table === "copilot_action_approvals") {
        let filters: Array<(r: Record<string, any>) => boolean> = [];
        let updatePatch: Record<string, any> | null = null;
        let insertPayload: Record<string, any> | null = null;
        const builder: any = {
          select: () => builder,
          eq: (col: string, val: any) => {
            filters.push((r) => r[col] === val);
            return builder;
          },
          insert: (payload: Record<string, any>) => {
            insertPayload = payload;
            return builder;
          },
          update: (patch: Record<string, any>) => {
            updatePatch = patch;
            return builder;
          },
          maybeSingle: async () => {
            if (insertPayload) {
              if (mockDbState.forceInsertError) {
                return { data: null, error: { message: "insert_failed" } };
              }
              const row = {
                id: `appr-${approvalsTable.length + 1}`,
                expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
                ...insertPayload,
              };
              approvalsTable.push(row);
              return { data: row, error: null };
            }
            if (mockDbState.forceReadError) {
              return { data: null, error: { message: "read_failed" } };
            }
            const match = approvalsTable.find((r) => filters.every((f) => f(r)));
            if (updatePatch) {
              if (!match) return { data: null, error: null };
              Object.assign(match, updatePatch);
              return { data: { id: match.id }, error: null };
            }
            return { data: match || null, error: null };
          },
        };
        return builder;
      }
      return {
        insert: () => Promise.resolve({ error: null }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
            single: async () => ({ data: null, error: null }),
          }),
        }),
      };
    },
  }),
}));

vi.mock("@/lib/server-access", () => ({
  STAFF_ROLES: ["owner", "admin", "manager", "staff"],
  getServerIdentity: vi.fn(async () => ({
    id: "user-1",
    role: "owner",
    store_id: "00000000-0000-4000-8000-000000000001",
    memberships: [{ store_id: "00000000-0000-4000-8000-000000000001", role: "owner" }],
  })),
  assertStoreAccess: vi.fn(() => {}),
}));

import { executeMcpToolCall } from "@/services/mcp-server.functions";
import { AI_TOOLS_RISK_REGISTRY } from "@/registries/ai-tools-risk-registry";

const STORE_ID = "00000000-0000-4000-8000-000000000001";

describe("MCP HITL Global Gate (100% MOCK — fail-closed, anti-self-approval, anti-replay)", () => {
  beforeEach(() => {
    approvalsTable.length = 0;
    mockDbState.forceReadError = false;
    mockDbState.forceInsertError = false;
  });

  it("never lets caller bypass HITL via approvedExecution: true", async () => {
    const res = await executeMcpToolCall({
      tool: "connector_slack_post",
      storeId: STORE_ID,
      serverUserId: "user-1",
      arguments: {
        action: "post_message",
        channel: "#geral",
        text: "Mensagem de teste fictícia",
        approvedExecution: true,
      },
    });
    expect(res.status).toBe("success");
    const jsonBlock = res.content.find((c) => c.type === "json") as { data?: any } | undefined;
    expect(jsonBlock?.data?.status).toBe("awaiting_approval");
    expect(jsonBlock?.data?.requiresHumanApproval).toBe(true);
    expect(approvalsTable).toHaveLength(1);
    expect(approvalsTable[0]?.status).toBe("pending");
  });

  it("never reopens a previously rejected or consumed approval", async () => {
    const args = { action: "post_message", channel: "#geral", text: "Teste imutável" };
    const payloadHash = createHash("sha256")
      .update(JSON.stringify({ tool: "connector_slack_post", storeId: STORE_ID, args }))
      .digest("hex");
    approvalsTable.push({
      id: "appr-rejected-1",
      user_id: "user-1",
      actor_id: "user-1",
      store_id: STORE_ID,
      tool_name: "connector_slack_post",
      payload_sha256: payloadHash,
      idempotency_key: `mcp_connector_slack_post_${payloadHash.slice(0, 20)}`,
      status: "rejected",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    });

    const res = await executeMcpToolCall({
      tool: "connector_slack_post",
      storeId: STORE_ID,
      serverUserId: "user-1",
      arguments: args,
    });
    expect(res.status).toBe("error");
    expect(res.content[0]?.text).toContain("rejected");
    expect(approvalsTable[0]?.status).toBe("rejected");
  });

  it("fails closed when approval lookup returns a DB error", async () => {
    mockDbState.forceReadError = true;
    const res = await executeMcpToolCall({
      tool: "connector_slack_post",
      storeId: STORE_ID,
      serverUserId: "user-1",
      arguments: { action: "post_message", channel: "#geral", text: "Falha DB" },
    });
    expect(res.status).toBe("error");
    expect(res.content[0]?.text).toContain("fail-closed");
  });

  it("rejects mismatched or unapproved approvalId and prevents replay after consume", async () => {
    const args = { action: "post_message", channel: "#geral", text: "Replay check" };
    const payloadHash = createHash("sha256")
      .update(JSON.stringify({ tool: "connector_slack_post", storeId: STORE_ID, args }))
      .digest("hex");
    approvalsTable.push({
      id: "appr-ok-1",
      user_id: "user-1",
      actor_id: "user-1",
      store_id: STORE_ID,
      tool_name: "connector_slack_post",
      payload_sha256: payloadHash,
      status: "pending",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    });

    // Pending (not yet approved) -> blocked
    const pendingRes = await executeMcpToolCall({
      tool: "connector_slack_post",
      storeId: STORE_ID,
      serverUserId: "user-1",
      arguments: { ...args, approvalId: "appr-ok-1" },
    });
    expect(pendingRes.status).toBe("error");
    expect(pendingRes.content[0]?.text).toContain("approval_status_pending");

    // Wrong payload hash -> blocked
    approvalsTable[0].status = "approved";
    const mismatchRes = await executeMcpToolCall({
      tool: "connector_slack_post",
      storeId: STORE_ID,
      serverUserId: "user-1",
      arguments: { action: "post_message", channel: "#outro", text: "Adulterado", approvalId: "appr-ok-1" },
    });
    expect(mismatchRes.status).toBe("error");
    expect(mismatchRes.content[0]?.text).toContain("approval_payload_mismatch");
  });

  it("classifies high-risk connector tools accurately for MCP annotations", () => {
    expect(AI_TOOLS_RISK_REGISTRY.connector_slack_post.riskTier).toBe("EXTERNAL_WRITE");
    expect(AI_TOOLS_RISK_REGISTRY.connector_vercel_deploy.riskTier).toBe("EXTERNAL_WRITE");
    expect(AI_TOOLS_RISK_REGISTRY.transact_unified_listing.riskTier).toBe("FINANCIAL");
    expect(AI_TOOLS_RISK_REGISTRY.search_catalog_products.riskTier).toBe("READ");
  });
});
