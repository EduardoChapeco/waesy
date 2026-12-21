import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { processWhatsAppTravelConciergeMessage } from "@/services/whatsapp-concierge-bridge.server";

const PANEL_FILE = path.resolve(
  process.cwd(),
  "src/components/admin/GlobalCatalogMinerPanel.tsx",
);
const HOTELS_ROUTE_FILE = path.resolve(
  process.cwd(),
  "src/routes/admin-master.hoteis.tsx",
);

describe("WhatsApp Concierge Bridge (Waesy-only) e GlobalCatalogMinerPanel", () => {
  it("pedido de reserva cria rascunho no Waesy, aciona handoff e nunca chama InfoTravel", async () => {
    const handoffToHuman = vi.fn(async () => ({ ok: true }));
    const createWaesyLeadOrProposalDraft = vi.fn(async () => ({
      draftId: "draft-123",
      proposalToken: "prop_tok_123",
    }));

    const out = await processWhatsAppTravelConciergeMessage(
      { handoffToHuman, createWaesyLeadOrProposalDraft },
      {
        storeId: "store-1",
        threadId: "thread-1",
        phone: "+5549999999999",
        message: "Quero reservar esse pacote para Maceió",
      },
    );

    expect(out.externalInfotravelCallMade).toBe(false);
    expect(out.waesyDraftId).toBe("draft-123");
    expect(out.handoffTriggered).toBe(true);
    expect(createWaesyLeadOrProposalDraft).toHaveBeenCalledTimes(1);
    expect(handoffToHuman).toHaveBeenCalledWith(
      expect.objectContaining({
        targetDepartment: "turismo_vendas",
        executiveSummary: expect.objectContaining({
          externalBookingAllowed: false,
          createInfotravelQuoteAllowed: false,
          waesyDraftId: "draft-123",
        }),
      }),
    );
  });

  it("pedido explícito de humano transfere sem criar rascunho", async () => {
    const handoffToHuman = vi.fn(async () => ({ ok: true }));
    const createWaesyLeadOrProposalDraft = vi.fn(async () => ({ draftId: "never" }));

    const out = await processWhatsAppTravelConciergeMessage(
      { handoffToHuman, createWaesyLeadOrProposalDraft },
      {
        storeId: "store-1",
        threadId: "thread-2",
        phone: "+5549999999999",
        message: "Quero falar com um atendente humano",
      },
    );

    expect(out.handoffTriggered).toBe(true);
    expect(out.waesyDraftId).toBeNull();
    expect(createWaesyLeadOrProposalDraft).not.toHaveBeenCalled();
    expect(handoffToHuman).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "customer_requested_human" }),
    );
  });

  it("GlobalCatalogMinerPanel respeita dry-run padrão, estados completos e tokens sem hex/!important", () => {
    const panel = fs.readFileSync(PANEL_FILE, "utf8");
    const route = fs.readFileSync(HOTELS_ROUTE_FILE, "utf8");

    expect(route).toContain("GlobalCatalogMinerPanel");
    expect(panel).toContain("Simular (Dry-Run)");
    expect(panel).toContain("handleExecute(true)");
    expect(panel).toContain("disabled={isRunning || !lastSummary}");
    expect(panel).toContain("isLoadingRuns");
    expect(panel).toContain("runsError");
    expect(panel).toContain("Nenhuma sincronização gravada ainda.");
    expect(panel).toContain("Binários Baixados");
    expect(panel).toContain("h-11 min-h-11");
    expect(panel).not.toContain("!important");
    expect(panel).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });
});
