import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { FINANCIAL_TX_TYPES } from "@/services/finance.functions";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Comandas Onda 1 — Integridade Financeira, DRE, Kardex, Ledger e RLS", () => {
  const bookingSrc = readRepoFile("src/services/booking.functions.ts");
  const orderSrc = readRepoFile("src/services/order.functions.ts");
  const financeSrc = readRepoFile("src/services/finance.functions.ts");
  const migrationSrc = readRepoFile(
    "supabase/migrations/20271226080000_comandas_onda1_rls_and_audit_logs.sql",
  );

  it("COM-P0-01: booking.functions.ts usa exclusivamente tipo canônico reconhecido pelo DRE", () => {
    // Nunca mais insere type: "income" ou colunas fantasmas (due_date/paid_at/status) em financial_transactions
    expect(bookingSrc).not.toMatch(/\.from\("financial_transactions"\)\.insert\(\{[^}]*type:\s*"income"/s);
    expect(bookingSrc).not.toMatch(/\.from\("financial_transactions"\)\.insert\(\{[^}]*due_date:/s);
    expect(bookingSrc).not.toMatch(/\.from\("financial_transactions"\)\.insert\(\{[^}]*paid_at:/s);

    // Usa revenue_pos_sale (presente em FINANCIAL_TX_TYPES e somado em _getFinancialSummary)
    expect(FINANCIAL_TX_TYPES).toContain("revenue_pos_sale");
    expect(financeSrc).toContain('row.type === "revenue_pos_sale"');

    const matches = bookingSrc.match(/type:\s*"revenue_pos_sale"/g) || [];
    expect(matches.length).toBeGreaterThanOrEqual(2); // updateAppointmentStatus + reconcilePastAppointments
    expect(bookingSrc).toContain("reference_date: nowIso.slice(0, 10)");
    expect(bookingSrc).toContain("Falha ao lançar receita da comanda no DRE.");
  });

  it("COM-P0-02: checkout de salão propaga ledger SHA-256, CRM LTV e comanda_audit_logs", () => {
    expect(bookingSrc).toContain('transactionType: "booking_payment"');
    expect(bookingSrc).toContain('referenceEntityType: "booking_appointment"');
    expect(bookingSrc).toContain("idempotencyKey: `booking_checkout:${appt.id}`");
    expect(bookingSrc).toContain('.from("customers_crm")');
    expect(bookingSrc).toContain('.from("comanda_audit_logs").insert(auditEntries)');
    expect(bookingSrc).toContain('action: "checkout"');
    expect(bookingSrc).toContain('action: "discount"');
  });

  it("COM-P0-03: baixa de produto homecare gera movimento Kardex em stock_movements", () => {
    expect(bookingSrc).toContain('.from("stock_movements").insert({');
    expect(bookingSrc).toContain('movement_type: "sale"');
    expect(bookingSrc).toContain('reference_type: "booking_appointment"');
    expect(bookingSrc).toContain('channel_source: "appointments"');
    expect(bookingSrc).toContain("qty: -qtyOut");
  });

  it("COM-P0-04 / COM-P1-08 / COM-P2-03: RBAC granular, roles de caixa e guarda de estado", () => {
    expect(bookingSrc).toContain('assertWorkspaceModulePermission(identity, "comandas", "finalize")');
    expect(bookingSrc).toContain('assertWorkspaceModulePermission(identity, "comandas", "apply_discount")');
    expect(bookingSrc).toContain('"cashier"');
    expect(bookingSrc).toContain('"caixa"');
    expect(bookingSrc).toContain('"atendente"');
    expect(bookingSrc).toContain(
      'status === "completed" && (appt.status === "cancelled" || appt.status === "no_show")',
    );
    expect(bookingSrc).toContain("const storeId = await resolveTenantStoreId();");

    // Garante que listAppointments, updateAppointmentStatus e reconcilePastAppointments mantêm resolveTenantStoreId
    const storeIdCount = (bookingSrc.match(/const storeId = await resolveTenantStoreId\(\);/g) || []).length;
    expect(storeIdCount).toBeGreaterThanOrEqual(22);
  });

  it("COM-P1-01: closePdvComanda possui guard de replay e idempotency_key determinística sem Date.now()", () => {
    expect(orderSrc).not.toContain("comanda_pay_${orderId}_${Date.now()}");
    expect(orderSrc).toContain("const deterministicPayKey = `comanda_pay_${orderId}`;");
    expect(orderSrc).toContain('if ((order as any).status === "paid")');
    expect(orderSrc).toContain("return { success: true, replayed: true };");
    expect(orderSrc).toContain('assertWorkspaceModulePermission(identity, "comandas", "finalize")');
    expect(orderSrc).toContain('"cashier"');
  });

  it("COM-P0-05: migration endurece RLS de booking_appointments e cria comanda_audit_logs append-only", () => {
    const executableSql = migrationSrc
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    expect(executableSql).toContain("ALTER TABLE public.booking_appointments FORCE ROW LEVEL SECURITY;");
    expect(executableSql).not.toContain("WITH CHECK (true)");
    expect(executableSql).toContain("public.has_workspace_role(");
    expect(executableSql).toContain("CREATE TABLE IF NOT EXISTS public.comanda_audit_logs");
    expect(executableSql).toContain("ALTER TABLE public.comanda_audit_logs FORCE ROW LEVEL SECURITY;");
    expect(executableSql).toContain("REVOKE UPDATE, DELETE ON public.comanda_audit_logs FROM anon, authenticated;");
    expect(executableSql).toContain("REVOKE ALL ON public.comanda_audit_logs FROM anon;");
  });
});
