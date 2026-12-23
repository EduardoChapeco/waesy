import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CARD_ANIMATION_PRESETS,
  CARD_COLOR_PRESETS,
  CARD_GRADIENT_PRESETS,
  getContrastInkForHex,
  getCoverSurfaceStyle,
  normalizeHexColor,
  normalizeTaskCardCover,
  resolveCardAnimationClass,
  resolveCardGradientCss,
} from "@/lib/tasks/card-appearance";
import {
  collectCardAssigneeIds,
  evaluateCardEditPermission,
  resolveStageAutoAssignees,
  shouldHideCardInStage,
} from "@/lib/tasks/pipe-engine";
import {
  detectProposalSentInMessages,
  shouldAdvanceStageOnProposalSent,
} from "@/lib/ai/proposal-detection";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

describe("Capas Avançadas, Multi-Responsáveis, Governança por Etapa e IA Ao Vivo", () => {
  it("normaliza cores hex customizadas, gradientes, animações, altura e foco sem quebrar presets semânticos", () => {
    expect(normalizeHexColor("#abc")).toBe("#AABBCC");
    expect(normalizeHexColor("#1d4ed8")).toBe("#1D4ED8");
    expect(normalizeHexColor("invalid")).toBeNull();
    expect(getContrastInkForHex("#FFFFFF")).toBe("dark");
    expect(getContrastInkForHex("#0A0A0A")).toBe("light");

    // Todos os presets semânticos continuam 100% livres de hex literal
    for (const preset of Object.values(CARD_COLOR_PRESETS)) {
      expect(Object.values(preset).join(" ")).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }

    const customCover = normalizeTaskCardCover({
      mode: "stripe",
      kind: "color",
      colorToken: "none",
      customColorHex: "#10b981",
      gradientPreset: "aurora",
      animationPreset: "shimmer",
      coverHeight: "tall",
      objectPosition: "top",
    });

    expect(customCover).toMatchObject({
      mode: "stripe",
      kind: "color",
      customColorHex: "#10B981",
      gradientPreset: "aurora",
      animationPreset: "shimmer",
      coverHeight: "tall",
      objectPosition: "top",
    });

    expect(resolveCardGradientCss("aurora")).toContain("linear-gradient");
    expect(resolveCardGradientCss("none")).toBeNull();
    expect(resolveCardAnimationClass("shimmer")).toBe("waesy-card-anim-shimmer");
    expect(resolveCardAnimationClass("none")).toBe("");

    const barStyle = getCoverSurfaceStyle(customCover, "bar");
    expect(barStyle?.["--dyn-bg"]).toContain("linear-gradient");
    const stripeStyle = getCoverSurfaceStyle(customCover, "stripe");
    expect(stripeStyle?.["--dyn-bdr"]).toBe("#10B981");

    expect(CARD_GRADIENT_PRESETS.length).toBeGreaterThanOrEqual(5);
    expect(CARD_ANIMATION_PRESETS.length).toBeGreaterThanOrEqual(4);
  });

  it("coleta múltiplos responsáveis e aplica handoff automático ao entrar em etapa", () => {
    const ids = collectCardAssigneeIds({
      assigned_to_profile_id: "u1",
      assignee_ids: ["u1", "u2"],
      custom_fields: { assignee_ids: ["u2", "u3"] },
    });
    expect(ids).toEqual(["u1", "u2", "u3"]);

    expect(
      resolveStageAutoAssignees({
        currentAssigneeIds: ["u1"],
        automations: { auto_assign_profile_ids: ["u2", "u3"], auto_assign_mode: "replace" },
      }),
    ).toEqual(["u2", "u3"]);

    expect(
      resolveStageAutoAssignees({
        currentAssigneeIds: ["u1"],
        automations: { auto_assign_profile_ids: ["u2"], auto_assign_mode: "append" },
      }),
    ).toEqual(["u1", "u2"]);

    expect(
      resolveStageAutoAssignees({
        currentAssigneeIds: ["u1"],
        automations: { auto_assign_profile_ids: ["u2"], auto_assign_mode: "keep" },
      }),
    ).toEqual(["u1"]);
  });

  it("bloqueia edição em etapas restritas (positivos, negativos e bypass de admin)", () => {
    const stageLocked = {
      title: "Revisão Jurídica",
      phase_rules: {
        lock_editing_to_assignees: true,
        is_review_stage: true,
        review_approver_profile_ids: ["approver-1"],
      },
    };
    const card = { assignee_ids: ["owner-task-1"] };

    expect(
      evaluateCardEditPermission({
        card,
        stage: stageLocked,
        actorId: "random-user",
        actorRole: "seller",
      }),
    ).toMatchObject({ canEdit: false, isLocked: true });

    expect(
      evaluateCardEditPermission({
        card,
        stage: stageLocked,
        actorId: "owner-task-1",
        actorRole: "seller",
      }),
    ).toMatchObject({ canEdit: true, isLocked: true });

    expect(
      evaluateCardEditPermission({
        card,
        stage: stageLocked,
        actorId: "approver-1",
        actorRole: "seller",
      }),
    ).toMatchObject({ canEdit: true, isLocked: true });

    expect(
      evaluateCardEditPermission({
        card,
        stage: stageLocked,
        actorId: "master-1",
        actorRole: "platform_admin",
        isPlatformAdmin: true,
      }),
    ).toMatchObject({ canEdit: true, isLocked: true });
  });

  it("oculta cards automaticamente por regra imediata, por dias decorridos ou para não-responsáveis", () => {
    const now = Date.parse("2026-12-23T12:00:00Z");

    expect(
      shouldHideCardInStage({
        card: { is_auto_hidden: false },
        stage: { phase_rules: { auto_hide_on_enter: true } },
        nowMs: now,
      }),
    ).toBe(true);

    expect(
      shouldHideCardInStage({
        card: { phase_entered_at: "2026-12-10T12:00:00Z" },
        stage: { phase_rules: { auto_hide_after_days: 7 } },
        nowMs: now,
      }),
    ).toBe(true);

    expect(
      shouldHideCardInStage({
        card: { phase_entered_at: "2026-12-21T12:00:00Z" },
        stage: { phase_rules: { auto_hide_after_days: 7 } },
        nowMs: now,
      }),
    ).toBe(false);

    expect(
      shouldHideCardInStage({
        card: { assignee_ids: ["u1"] },
        stage: { phase_rules: { hide_from_non_assignees: true } },
        actorId: "u2",
      }),
    ).toBe(true);

    expect(
      shouldHideCardInStage({
        card: { assignee_ids: ["u1"] },
        stage: { phase_rules: { hide_from_non_assignees: true } },
        actorId: "u1",
      }),
    ).toBe(false);
  });

  it("detecta envio de proposta ao vivo em mensagens da equipe (link, PDF, texto com preço e status CRM)", () => {
    expect(
      detectProposalSentInMessages({
        messages: [
          {
            is_staff_reply: true,
            message: "Segue o link da sua viagem: https://turis.waesy.com.br/proposta/abc123",
            created_at: "2026-12-23T10:00:00Z",
          },
        ],
      }),
    ).toMatchObject({ detected: true, confidence: "high", signal: "link" });

    expect(
      detectProposalSentInMessages({
        messages: [
          {
            is_staff_reply: true,
            message_type: "document",
            message: "",
            payload: { fileName: "Proposta_Cancun_2027.pdf" },
            created_at: "2026-12-23T11:00:00Z",
          },
        ],
      }),
    ).toMatchObject({ detected: true, confidence: "high", signal: "document" });

    expect(
      detectProposalSentInMessages({
        messages: [
          {
            is_staff_reply: true,
            message: "Segue a proposta personalizada no valor total de R$ 4.890,00 no Pix.",
            created_at: "2026-12-23T11:30:00Z",
          },
        ],
      }),
    ).toMatchObject({ detected: true, confidence: "high", signal: "explicit_text_with_price" });

    expect(
      detectProposalSentInMessages({
        messages: [
          {
            is_staff_reply: false,
            message: "Pode me mandar a proposta?",
          },
        ],
      }),
    ).toMatchObject({ detected: false, confidence: "none", signal: "none" });
  });

  it("garante integração estrutural em CSS, picker, cropper, BFFs e orquestrador de IA", () => {
    const css = readRepoFile("src/styles.css");
    expect(css).toContain(".waesy-card-anim-shimmer");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");

    const picker = readRepoFile("src/components/tasks/task-card-cover-picker.tsx");
    expect(picker).toContain("EyeDropper");
    expect(picker).toContain("handleUploadCustomIcon");
    expect(picker).toContain("CARD_GRADIENT_PRESETS");
    expect(picker).toContain("CARD_ANIMATION_PRESETS");

    const cropper = readRepoFile("src/components/ui/image-cropper-dialog.tsx");
    expect(cropper).toContain("handleResetFraming");
    expect(cropper).toContain("resolvedSrc");

    const modal = readRepoFile("src/components/workspace/kanban/kanban-column-customizer-modal.tsx");
    expect(modal).toContain("lock_editing_to_assignees");
    expect(modal).toContain("auto_assign_profile_ids");
    expect(modal).toContain("auto_hide_after_days");

    const tasksBff = readRepoFile("src/services/tasks.functions.ts");
    expect(tasksBff).toContain("assertTaskStageEditAllowed");
    expect(tasksBff).toContain("resolveStageAutoAssignees");

    const crmBff = readRepoFile("src/services/crm.functions.ts");
    expect(crmBff).toContain("evaluateCardEditPermission");
    expect(crmBff).toContain("assignee_ids");

    const aiOrch = readRepoFile("src/services/whatsapp-ai-orchestrator.server.ts");
    expect(aiOrch).toContain("detectProposalSentInMessages");
    expect(aiOrch).toContain("shouldAdvanceStageOnProposalSent");
    expect(aiOrch).toContain("activeStageContext");

    // Anti-regressão de estágio e gancho outbound
    expect(shouldAdvanceStageOnProposalSent("new")).toBe(true);
    expect(shouldAdvanceStageOnProposalSent("qualificacao")).toBe(true);
    expect(shouldAdvanceStageOnProposalSent("won")).toBe(false);
    expect(shouldAdvanceStageOnProposalSent("lost")).toBe(false);
    expect(shouldAdvanceStageOnProposalSent("negociacao")).toBe(false);
    expect(shouldAdvanceStageOnProposalSent("proposta_enviada")).toBe(false);

    const chatBff = readRepoFile("src/services/chat.functions.ts");
    expect(chatBff).toContain("syncLeadProposalSentOutbound");

    const waMsgBff = readRepoFile("src/services/whatsapp-messaging.functions.ts");
    expect(waMsgBff).toContain("syncLeadProposalSentOutbound");

    // Guardas zero-trust em todas as mutações críticas de tarefas
    const lockCount = (tasksBff.match(/assertTaskStageEditAllowed/g) || []).length;
    expect(lockCount).toBeGreaterThanOrEqual(11);

    // Visibilidade real e UI de bloqueio/multi-responsável
    expect(readRepoFile("src/routes/workspace.tarefas.tsx")).toContain("shouldHideCardInStage");
    expect(readRepoFile("src/components/tasks/task-detail-sheet.tsx")).toContain("evaluateCardEditPermission");
    expect(readRepoFile("src/components/tourism/crm/LeadCard.tsx")).toContain("multiAssignedMembers");
    expect(readRepoFile("src/components/tasks/task-card-cover-picker.tsx")).toContain("getContrastInkForHex");
    expect(readRepoFile("src/components/workspace/kanban/niche-kanban-board.tsx")).toContain("resolveCardCoverPresentation");
    expect(readRepoFile("src/routes/workspace.comercial.tsx")).toContain("isStageLocked");
    expect(readRepoFile("src/routes/workspace.turismo.index.tsx")).toContain("isStageLocked");
  });
});
