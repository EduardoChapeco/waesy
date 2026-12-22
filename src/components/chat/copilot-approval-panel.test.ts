import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * TESTE DE CONTRATO ESTÁTICO (não renderiza React em jsdom):
 * Garante as invariantes de UX real / fail-closed de CopilotApprovalPanel.
 */
describe("CopilotApprovalPanel — real states, expired lock, error visibility", () => {
  const source = fs.readFileSync(
    path.resolve("src/components/chat/copilot-approval-panel.tsx"),
    "utf8",
  );

  it("never swallows load errors by returning null when approvals is empty", () => {
    expect(source).not.toContain("if (!currentUserId || approvals.length === 0) return null;");
    expect(source).toContain("approvals.length === 0 && !error && !lastFeedback");
    expect(source).toContain('role="alert"');
    expect(source).toContain("Tentar novamente");
  });

  it("supports awaiting_approval and consumed statuses and disables approve when expired", () => {
    expect(source).toContain('"awaiting_approval"');
    expect(source).toContain('"consumed"');
    expect(source).toContain("disabled={reviewingId === approval.id || isExpired}");
    expect(source).toContain("isExpired ? \"Expirada\" : \"Aprovar e executar\"");
  });

  it("exposes action_tier risk badge, target_ref, and explicit feedback banner", () => {
    expect(source).toContain("TIER_LABELS");
    expect(source).toContain("approval.target_ref");
    expect(source).toContain('role="status"');
    expect(source).toContain("motion-reduce:animate-none");
  });
});
