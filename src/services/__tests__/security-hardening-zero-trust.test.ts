import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  evaluateCardEditPermission,
  stripReservedCustomFieldKeys,
} from "@/lib/tasks/pipe-engine";
import { normalizeHexColor } from "@/lib/tasks/card-appearance";
import { shouldAdvanceStageOnProposalSent } from "@/lib/ai/proposal-detection";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

describe("Zero-Trust Security Hardening — Provas Positivas e Negativas", () => {
  it("bloqueia mass assignment de chaves reservadas em custom_fields e preserva chaves legítimas", () => {
    const cleaned = stripReservedCustomFieldKeys({
      cliente_preferencia: "Janela",
      is_auto_hidden: false,
      hidden_at: null,
      proposal_status: "sent",
      proposal_sent_at: "2026-12-23T00:00:00Z",
      billing_policy: { autoBlockOnTrialExpired: false },
      billing_override: true,
      debt_block_reason: "bypass",
      subscription_status: "active",
      trial_ends_at: "2099-01-01T00:00:00Z",
      master_license: true,
      all_modules_enabled: true,
    });

    expect(cleaned).toEqual({ cliente_preferencia: "Janela" });
    expect(stripReservedCustomFieldKeys(null)).toEqual({});
    expect(stripReservedCustomFieldKeys([] as any)).toEqual({});
  });

  it("bloqueia tentativas de CSS injection no customColorHex", () => {
    expect(normalizeHexColor("#10b981")).toBe("#10B981");
    expect(normalizeHexColor("#fff;background:url(javascript:alert(1))")).toBeNull();
    expect(normalizeHexColor("expression(alert(1))")).toBeNull();
    expect(normalizeHexColor("#12345678")).toBeNull();
  });

  it("impede regressão de estágios comerciais avançados/ganhos/perdidos", () => {
    expect(shouldAdvanceStageOnProposalSent("new")).toBe(true);
    expect(shouldAdvanceStageOnProposalSent("triagem")).toBe(true);
    expect(shouldAdvanceStageOnProposalSent("won")).toBe(false);
    expect(shouldAdvanceStageOnProposalSent("lost")).toBe(false);
    expect(shouldAdvanceStageOnProposalSent("fechado")).toBe(false);
    expect(shouldAdvanceStageOnProposalSent("negociacao")).toBe(false);
  });

  it("bloqueia não-responsável em etapa restrita e libera responsável, aprovador e admin master", () => {
    const stage = {
      title: "Aprovação Financeira",
      phase_rules: {
        lock_editing_to_assignees: true,
        is_review_stage: true,
        review_approver_profile_ids: ["fin-approver"],
      },
    };
    const card = { assignee_ids: ["owner-1"] };

    expect(
      evaluateCardEditPermission({ card, stage, actorId: "outsider", actorRole: "seller" }).canEdit,
    ).toBe(false);
    expect(
      evaluateCardEditPermission({ card, stage, actorId: "owner-1", actorRole: "seller" }).canEdit,
    ).toBe(true);
    expect(
      evaluateCardEditPermission({ card, stage, actorId: "fin-approver", actorRole: "seller" }).canEdit,
    ).toBe(true);
    expect(
      evaluateCardEditPermission({
        card,
        stage,
        actorId: "admin-1",
        actorRole: "platform_admin",
        isPlatformAdmin: true,
      }).canEdit,
    ).toBe(true);
  });

  it("garante defesas estruturais: timingSafeEqual no cron, anti-SVG XSS, anti-CSV formula e REVOKE anon em funções SECURITY DEFINER", () => {
    const workerAuth = readRepoFile("src/lib/ai/worker-auth.ts");
    expect(workerAuth).toContain("timingSafeEqual");
    expect(workerAuth).toContain("if (!expected) return false");

    const cronRoute = readRepoFile("src/routes/api.cron.billing-lifecycle.ts");
    expect(cronRoute).toContain("hasValidWorkerToken");

    const picker = readRepoFile("src/components/tasks/task-card-cover-picker.tsx");
    expect(picker).not.toContain('accept="image/png,image/webp,image/jpeg,image/svg+xml"');
    expect(picker).toContain('file.type === "image/svg+xml"');

    const tarefas = readRepoFile("src/routes/workspace.tarefas.tsx");
    expect(tarefas).toContain("/^[=+\\-@\\t\\r]/");

    const tasksBff = readRepoFile("src/services/tasks.functions.ts");
    expect(tasksBff).toContain("stripReservedCustomFieldKeys");

    const crmBff = readRepoFile("src/services/crm.functions.ts");
    expect(crmBff).toContain("stripReservedCustomFieldKeys");

    const hardeningSql = readRepoFile(
      "supabase/migrations/20271223030000_security_hardening_reserved_keys_and_rls.sql",
    );
    expect(hardeningSql).toContain("REVOKE ALL ON FUNCTION public.sync_leads_crm_assignees() FROM PUBLIC, anon");
    expect(hardeningSql).toContain("NOTIFY pgrst, 'reload schema'");
  });
});
