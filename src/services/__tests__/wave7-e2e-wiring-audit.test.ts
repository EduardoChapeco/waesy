import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relPath: string) => readFileSync(resolve(ROOT, relPath), "utf8");

describe("Wave 7 — Red Team E2E Wiring Audit", () => {
  it("rethrows INSUFFICIENT_TOKENS / 402 from the Copilot gateway instead of silently falling back", () => {
    const src = read("src/services/ai-conversations.functions.ts");
    const catchIdx = src.indexOf("} catch (gwErr");
    expect(catchIdx).toBeGreaterThan(-1);
    const snippet = src.slice(catchIdx, catchIdx + 550);
    expect(snippet).toContain("INSUFFICIENT_TOKENS");
    expect(snippet).toContain("402");
    expect(snippet).toContain("throw gwErr");
  });

  it("executes approved MCP HITL actions (email, connectors, deploy) via executeMcpToolCall with approvedExecution: true", () => {
    const src = read("src/services/ai-conversations.functions.ts");
    expect(src).toContain("approvedExecution: true");
    expect(src).toContain("getMcpToolByName(targetTool)");
    expect(src).toContain("executeMcpToolCall({");
    expect(src).toContain("toolName: (approval as { tool_name?: string | null }).tool_name || undefined");
    expect(src).toContain(
      'select("id, action_type, tool_name, action_tier, target_ref, payload, status, requested_at, expires_at, store_id, user_id")',
    );
  });

  it("persists a pending copilot_action_approvals row for email_forward_to_whatsapp before execution", () => {
    const src = read("src/services/mcp-tools-email.server.ts");
    const fnIdx = src.indexOf("export async function handleEmailForwardToWhatsApp");
    expect(fnIdx).toBeGreaterThan(-1);
    const fnBody = src.slice(fnIdx, fnIdx + 2400);
    expect(fnBody).toContain('action_type: "email_forward_to_whatsapp"');
    expect(fnBody).toContain('.from("copilot_action_approvals")');
    expect(fnBody).toContain("approvalId: approvalRow?.id || null");
  });

  it("renders friendly Portuguese labels and payload summaries for email and connector approvals", () => {
    const src = read("src/components/chat/copilot-approval-panel.tsx");
    for (const key of [
      "email_send_corporate",
      "email_forward_to_whatsapp",
      "connector_github_ops",
      "connector_vercel_deploy",
      "connector_slack_post",
      "connector_notion_ops",
      "transact_unified_listing",
    ]) {
      expect(src).toContain(key);
    }
    expect(src).toContain("getActionLabel(approval.action_type, approval.tool_name)");
    expect(src).toContain('toEmails: "Destinatários"');
  });

  it("wires bidirectional Copilot <-> Corporate Email compose & thread navigation", () => {
    const routeSrc = read("src/routes/workspace.atendimento.email.tsx");
    expect(routeSrc).toContain("compose?: boolean");
    expect(routeSrc).toContain("initialCompose={search.compose}");
    expect(routeSrc).toContain("initialComposeSubject={search.subject}");
    expect(routeSrc).toContain("initialComposeBody={search.body}");

    const wsSrc = read("src/components/email/CorporateEmailWorkspace.tsx");
    expect(wsSrc).toContain("initialCompose={initialCompose}");

    const inboxSrc = read("src/components/email/CorporateEmailInboxPane.tsx");
    expect(inboxSrc).toContain("if (initialComposeSubject) setComposeSubject(initialComposeSubject)");
    expect(inboxSrc).toContain("if (initialComposeBody) setComposeBody(initialComposeBody)");
    expect(inboxSrc).toContain("Abrir no Copilot");
    expect(inboxSrc).toContain("/workspace/copilot?prompt=");
  });

  it("surfaces degradedFallback warnings honestly in CopilotArtifactPanel and creative_post orchestrator", () => {
    const panelSrc = read("src/components/chat/copilot-artifact-panel.tsx");
    expect(panelSrc).toContain("Boolean(data?.degradedFallback)");
    expect(panelSrc).toContain("Rascunho degradado");
    expect(panelSrc).toContain('role="alert"');

    const orchSrc = read("src/services/copilot-react-orchestrator.ts");
    expect(orchSrc).toContain("creativeError = err?.message");
    expect(orchSrc).toContain("degradedFallback: true, llmError: creativeError");
  });

  it("loads live customer corporate email threads for CopilotDossierPanel and allows zero-friction native email connector setup", () => {
    const chatSrc = read("src/components/atendimento/AtendimentoChatWorkspace.tsx");
    expect(chatSrc).toContain('from "@/services/corporate-email.functions"');
    expect(chatSrc).toContain("listCustomerEmailThreads({");
    expect(chatSrc).toContain("recentEmails={customerEmailHistory || []}");

    const connSrc = read("src/components/chat/copilot-connectors-center.tsx");
    expect(connSrc).toContain('const isNativeEmail = selectedConnector.provider === "email"');
    expect(connSrc).toContain("/workspace/atendimento/email?tab=settings");
    expect(connSrc).toContain('required={selectedConnector.provider !== "email"}');
  });
});
