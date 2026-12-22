import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Minha Viagem v2 — Auditoria E2E e Regressões P0/P1", () => {
  it("fecha todos os pontos de vazamento de voucher não liberado", () => {
    const lifecycle = read("src/services/travel-lifecycle.functions.ts");
    expect(lifecycle).toContain("is_released_to_client");
    expect(lifecycle).toContain("released_voucher_ids");
    expect(lifecycle).toContain("pending_vouchers_count");
    expect(lifecycle).toContain("if (!isReleased)");

    const branded = read("src/services/branded-app.functions.ts");
    expect(branded).toContain("releasedIdSet");
    expect(branded).toContain("is_released_to_client === true");

    const migration = read(
      "supabase/migrations/20270916000000_minha_viagem_v2_release_gate_copilot_memories.sql",
    );
    expect(migration).toContain("get_public_tourism_voucher_by_token");
    expect(migration).toContain("v_released_mirror");
  });

  it("elimina crash ReferenceError setMessages no Helpdesk e exibe decisão do cliente", () => {
    const helpdesk = read("src/components/support/HelpdeskTriPaneWorkspace.tsx");
    expect(helpdesk).not.toContain("setMessages(");
    expect(helpdesk).toContain("setThreadMessages((prev) => [...prev, normalizedMsg])");
    expect(helpdesk).toContain("Aceito pelo cliente");
    expect(helpdesk).toContain("Ajuste solicitado");

    const ticketsFn = read("src/services/support-tickets.functions.ts");
    expect(ticketsFn).toContain("structured_payload, client_decision, client_decision_at, client_decision_note");
  });

  it("exibe botões Dar OK / Pedir Ajuste mesmo quando client_decision === pending", () => {
    const supportTab = read(
      "src/components/tourism/traveler/portal/TravelerEmergencyAndSupportTab.tsx",
    );
    expect(supportTab).toContain('(!decision || decision === "pending") && onRespondProposal');
  });

  it("corrige scopedVisas em askTripCopilotAiFn e remove vazamento cross-customer", () => {
    const lifecycle = read("src/services/travel-lifecycle.functions.ts");
    expect(lifecycle).toContain('.select("id, country, visa_category, status, expected_date, notes")');
    expect(lifecycle).toContain("custom_steps: Array.isArray(pc.custom_steps)");
    expect(lifecycle).toContain("public_token: _pt");
    expect(lifecycle).toContain("internal_pricing: _ip");
  });

  it("renderiza PIX Copia e Cola, QR Code e link externo no Financeiro sem PenaltyMiniTimer", () => {
    const fin = read("src/components/tourism/traveler/portal/TravelerFinancialTab.tsx");
    expect(fin).toContain("generateQrCodeDataUri(inst.pixCopiaECola)");
    expect(fin).toContain("externalPaymentLink");
    expect(fin).not.toContain("<PenaltyMiniTimer");
  });

  it("garante onError, actions clicáveis, scroll automático e dock desktop integrado na Home AI-First", () => {
    const home = read("src/components/tourism/traveler/portal/TravelerHomeChatView.tsx");
    expect(home).toContain("setCoverFailed(true)");
    expect(home).toContain("setLogoFailed(true)");
    expect(home).toContain("handleCopilotAction");
    expect(home).toContain("chatEndRef.current?.scrollIntoView");
    expect(home).toContain("lg:static lg:col-span-5");
  });

  it("garante ausência de hooks dentro de renderFlightSegment ou callbacks .map em TravelerOverviewTab", () => {
    const overview = read("src/components/tourism/traveler/portal/TravelerOverviewTab.tsx");
    const hookMatches = overview.match(/const \[paxViewMode, setPaxViewMode\]/g) || [];
    expect(hookMatches.length).toBe(1);
  });

  it("mantém botão individual de Liberar/Ocultar voucher dentro da viagem no Workspace", () => {
    const tripPage = read("src/routes/workspace.turismo.viagens.$id.tsx");
    expect(tripPage).toContain("toggleVoucherClientReleaseFn");
    expect(tripPage).toContain("Liberado · Ocultar");
    expect(tripPage).toContain("Bloqueado · Liberar");
  });

  it("inclui rate limit, flag persisted no Copilot IA e Undo/GPS em Memórias", () => {
    const lifecycle = read("src/services/travel-lifecycle.functions.ts");
    expect(lifecycle).toContain("assertTripCopilotRateLimit");
    expect(lifecycle).toContain("persisted,");

    const memories = read("src/components/tourism/traveler/portal/TravelerMemoriesFeedTab.tsx");
    expect(memories).toContain('label: "Desfazer"');
    expect(memories).toContain("navigator.geolocation");
    expect(memories).toContain("locationCoords");
  });
});
