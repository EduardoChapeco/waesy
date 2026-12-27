import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Comandas Numeração, Vínculo Automático, Fiscal & Impressão E2E", () => {
  const migrationSrc = readRepoFile(
    "supabase/migrations/20271226090000_comandas_numbering_fiscal_print_settings.sql",
  );
  const pdvFnSrc = readRepoFile("src/services/pdv.functions.ts");
  const bookingSrc = readRepoFile("src/services/booking.functions.ts");
  const settingsUiSrc = readRepoFile("src/components/pos/pdv-settings-and-tables-sheet.tsx");
  const boardSrc = readRepoFile("src/components/booking/salon-comandas-board.tsx");
  const checkoutSrc = readRepoFile("src/components/booking/appointment-checkout-modal.tsx");

  it("migration persiste todas as configs em pos_settings, cria RPC next_comanda_number e endurece RLS", () => {
    const executableSql = migrationSrc
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    expect(executableSql).toContain("comanda_numbering_mode");
    expect(executableSql).toContain("comanda_number_min");
    expect(executableSql).toContain("comanda_number_max");
    expect(executableSql).toContain("fiscal_emission_mode");
    expect(executableSql).toContain("print_paper_width");
    expect(executableSql).toContain("CREATE OR REPLACE FUNCTION public.next_comanda_number");
    expect(executableSql).toContain("FOR UPDATE");
    expect(executableSql).toContain("ALTER TABLE public.pos_settings FORCE ROW LEVEL SECURITY;");
    expect(executableSql).toContain("ALTER TABLE public.fiscal_events_queue FORCE ROW LEVEL SECURITY;");
    expect(executableSql).not.toContain("wm.user_id");
    expect(executableSql).toContain("REVOKE DELETE ON public.fiscal_events_queue FROM anon, authenticated;");
  });

  it("pdv.functions.ts lê e salva todas as configurações de numeração, fiscal e impressão", () => {
    expect(pdvFnSrc).toContain("normalizePosComandaSettings");
    expect(pdvFnSrc).toContain("comandaNumberingMode");
    expect(pdvFnSrc).toContain("fiscalEmissionMode");
    expect(pdvFnSrc).toContain("printPaperWidth");
    expect(pdvFnSrc).toContain("requireOpenCashRegister");
    expect(pdvFnSrc).toContain("allowManualWalkinComanda");
  });

  it("booking.functions.ts cria comanda_order_id automático, abertura avulsa e fila fiscal", () => {
    expect(bookingSrc).toContain("async function ensureAppointmentComandaOrder(");
    expect(bookingSrc).toContain("async function allocateComandaNumberLabel(");
    expect(bookingSrc).toContain("async function enqueueFiscalDocumentsForComanda(");
    expect(bookingSrc).toContain("export const openStandaloneComanda = createServerFn");
    expect(bookingSrc).toContain("export const enqueueComandaFiscalEmission = createServerFn");
    expect(bookingSrc).toContain("comandaSettings.auto_open_comanda_on_checkin");
    expect(bookingSrc).toContain("comandaSettings.require_open_cash_register");
    expect(bookingSrc).toContain('resolveFiscalEmissionPlan(');
  });

  it("UI expõe as 4 abas em PdvSettingsSheet, abertura manual/fiscal no board e CPF/auto-print no checkout", () => {
    expect(settingsUiSrc).toContain('value="governance"');
    expect(settingsUiSrc).toContain('value="numbering"');
    expect(settingsUiSrc).toContain('value="fiscal"');
    expect(settingsUiSrc).toContain('value="print"');
    expect(boardSrc).toContain("openStandaloneComanda");
    expect(boardSrc).toContain("enqueueComandaFiscalEmission");
    expect(boardSrc).toContain("PdvSettingsSheet");
    expect(boardSrc).toContain("appt.comanda_number");
    expect(checkoutSrc).toContain("comanda-customer-doc");
    expect(checkoutSrc).toContain("print_auto_on_checkout");
    expect(checkoutSrc).toContain("fiscal_emission_mode");
  });
});
