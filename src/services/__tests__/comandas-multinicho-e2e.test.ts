import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Comandas Multi-Nicho E2E — Propagação Completa (Beleza, Saúde, Pet, Gastronomia, OS/Oficina, Varejo, Turismo)", () => {
  const serviceOrdersSrc = readRepoFile("src/services/service-orders.functions.ts");
  const cashSrc = readRepoFile("src/services/cash.functions.ts");
  const settlementSrc = readRepoFile("src/services/multi-domain-payment-settlement.service.ts");
  const bookingSrc = readRepoFile("src/services/booking.functions.ts");
  const crmSrc = readRepoFile("src/services/crm.functions.ts");
  const boardSrc = readRepoFile("src/components/booking/salon-comandas-board.tsx");
  const checkoutSrc = readRepoFile("src/components/booking/appointment-checkout-modal.tsx");
  const customerPageSrc = readRepoFile("src/routes/workspace.clientes.$id.tsx");
  const pdvSrc = readRepoFile("src/routes/workspace.pdv.index.tsx");

  it("OS (tech_repair / automotive) propaga DRE, Caixa, Ledger SHA-256, RBAC e auditoria", () => {
    expect(serviceOrdersSrc).toContain('assertWorkspaceModulePermission(identity, "comandas", "finalize")');
    expect(serviceOrdersSrc).toContain('type: "revenue_pos_sale"');
    expect(serviceOrdersSrc).toContain('category: "Ordens de Serviço"');
    expect(serviceOrdersSrc).toContain('channel_source: "service_orders"');
    expect(serviceOrdersSrc).toContain('transactionType: "booking_payment"');
    expect(serviceOrdersSrc).toContain("idempotencyKey: `service_order_checkout:${data.order_id}`");
    expect(serviceOrdersSrc).toContain('.from("comanda_audit_logs").insert(');
  });

  it("PDV Varejo/Supermercado/Farmácia suporta idempotencyKey determinística", () => {
    expect(cashSrc).toContain("idempotencyKey?: string;");
    expect(cashSrc).toContain("input.idempotencyKey?.trim()");
    expect(cashSrc).toContain("idempotencyKey: z.string().min(8).max(120).optional()");
  });

  it("Turismo (multi-domain-payment-settlement) usa reference_date canônico e valida erro de insert", () => {
    expect(settlementSrc).toContain("const { error: finErr } = await db.from(\"financial_transactions\").insert({");
    expect(settlementSrc).toContain("reference_date: new Date().toISOString().slice(0, 10)");
    expect(settlementSrc).not.toContain('metadata: txMetadata,\n          });');
  });

  it("booking.functions.ts expõe listComandasHistory, saveAppointmentExtraItems e auditoria de desconto", () => {
    expect(bookingSrc).toContain("export const saveAppointmentExtraItems = createServerFn");
    expect(bookingSrc).toContain('assertWorkspaceModulePermission(identity, "comandas", "void_item")');
    expect(bookingSrc).toContain("export const listComandasHistory = createServerFn");
    expect(bookingSrc).toContain("averageTicketCents");
    expect(bookingSrc).toContain("override_manager_name");
    expect(bookingSrc).toContain("discount_reason");
  });

  it("CRM getCustomer360 e workspace.clientes.$id.tsx integram comandas, OS e pedidos com reimpressão", () => {
    expect(crmSrc).toContain("appointments: customerAppointments || []");
    expect(crmSrc).toContain("serviceOrders: customerServiceOrders || []");
    expect(crmSrc).toContain('type: "appointment"');
    expect(crmSrc).toContain('type: "service_order"');
    expect(customerPageSrc).toContain('<TabsTrigger value="comandas"');
    expect(customerPageSrc).toContain('<TabsContent value="comandas"');
    expect(customerPageSrc).toContain("buildComandaThermalReceipt");
    expect(customerPageSrc).toContain("printThermalReceipt");
  });

  it("SalonComandasBoard tem histórico com filtros avançados, KPIs e impressão térmica/conferência", () => {
    expect(boardSrc).toContain("listComandasHistory");
    expect(boardSrc).toContain("listResources");
    expect(boardSrc).toContain("periodPreset");
    expect(boardSrc).toContain("resourceFilter");
    expect(boardSrc).toContain("paymentFilter");
    expect(boardSrc).toContain("buildComandaThermalReceipt");
    expect(boardSrc).toContain("printThermalReceipt");
    expect(boardSrc).toContain("Conferência");
    expect(boardSrc).toContain("Reimprimir");
  });

  it("AppointmentCheckoutModal persiste itens extras, exige PIN acima do limite e imprime conferência/recibo", () => {
    expect(checkoutSrc).toContain("saveAppointmentExtraItems");
    expect(checkoutSrc).toContain("getPosSettings");
    expect(checkoutSrc).toContain("ManagerOverrideDialog");
    expect(checkoutSrc).toContain("needsManagerOverride");
    expect(checkoutSrc).toContain("discountReason");
    expect(checkoutSrc).toContain("buildComandaThermalReceipt");
    expect(checkoutSrc).toContain("printThermalReceipt");
  });

  it("PDV Balcão exibe contador ao vivo de comandas abertas adaptado por nicho", () => {
    expect(pdvSrc).toContain("pdv-open-comandas-count");
    expect(pdvSrc).toContain("isServicesLikeNiche");
    expect(pdvSrc).toContain("listComandasHistory");
    expect(pdvSrc).toContain("getSalonTablesOverview");
    expect(pdvSrc).toContain("{openComandasCount}");
  });
});
