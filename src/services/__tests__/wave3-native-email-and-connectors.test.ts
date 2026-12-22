import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { MCP_TOOL_REGISTRY } from "@/registries/mcp-tool-registry";
import { AI_SKILLS_REGISTRY } from "@/registries/ai-skills-registry";

describe("Wave 3 Regressions — Native Corporate Email MCP Tools (8) & Strict Connector Auth", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("3.2: All 8 native Corporate Email MCP tools are registered in MCP_TOOL_REGISTRY and linked in AI_SKILLS_REGISTRY", () => {
    const emailTools = [
      "email_list_threads",
      "email_read_thread",
      "email_triage_inbox_ai",
      "email_draft_reply_ai",
      "email_send_corporate",
      "email_create_lead_or_ticket",
      "email_forward_to_whatsapp",
      "email_get_mailbox_health",
    ];
    for (const name of emailTools) {
      expect(MCP_TOOL_REGISTRY[name], `Missing MCP tool ${name}`).toBeDefined();
      expect(MCP_TOOL_REGISTRY[name].tier).toBe("store_staff");
      expect(MCP_TOOL_REGISTRY[name].module).toBe("corporate_email");
    }
    expect(AI_SKILLS_REGISTRY.outbound_communication_dispatcher.defaultTools).toContain("email_send_corporate");
    expect(AI_SKILLS_REGISTRY.outbound_communication_dispatcher.defaultTools).toContain("email_list_threads");
  });

  it("3.2 (HITL Gate): email_send_corporate pauses for human approval when approvedExecution is false/omitted", async () => {
    const approvalUpserts: any[] = [];
    const mockSupabase = {
      from: (table: string) => {
        if (table === "stores") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: {
                      id: "00000000-0000-0000-0000-000000000001",
                      name: "Agência Waesy",
                      slug: "agencia-waesy",
                      settings: {
                        corporate_email_accounts: [{ address: "contato@agenciawaesy.com.br", displayName: "Agência Waesy" }],
                      },
                    },
                    error: null,
                  }),
              }),
            }),
          };
        }
        if (table === "corporate_email_aliases") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  limit: () => Promise.resolve({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        if (table === "copilot_action_approvals") {
          return {
            upsert: (row: any) => {
              approvalUpserts.push(row);
              return {
                select: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: { id: "apr-email-1", status: "pending", expires_at: "2026-12-22T00:00:00Z" },
                      error: null,
                    }),
                }),
              };
            },
          };
        }
        return { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }) };
      },
    };

    const res = await MCP_TOOL_REGISTRY.email_send_corporate.handler(
      {
        supabase: mockSupabase as any,
        storeId: "00000000-0000-0000-0000-000000000001",
        identity: { id: "user-1", role: "admin" },
      },
      {
        toEmails: ["cliente@exemplo.com"],
        subject: "Proposta Comercial",
        bodyText: "Segue proposta solicitada.",
        approvedExecution: false,
      },
    );

    expect(res.status).toBe("awaiting_approval");
    expect(res.requiresHumanApproval).toBe(true);
    expect(res.approvalId).toBe("apr-email-1");
    expect(approvalUpserts.length).toBe(1);
    expect(approvalUpserts[0].action_type).toBe("email_send_corporate");
    expect(approvalUpserts[0].action_tier).toBe("EXTERNAL_WRITE");
  });

  it("3.1 & 3.5: ai-connectors-vault probes credentials before saving connected status and removes WAESY_EMAIL_PROBE_URL", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/ai-connectors-vault.functions.ts"),
      "utf8",
    );
    expect(src).not.toContain("WAESY_EMAIL_PROBE_URL");
    expect(src).toContain("probeConnectorCredentials");
    expect(src).toContain("Waesy Corporate Mail nativo vinculado");

    const uiSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/chat/copilot-connectors-center.tsx"),
      "utf8",
    );
    expect(uiSrc).toContain('"google"');
    expect(uiSrc).toContain('"microsoft"');
  });
});
