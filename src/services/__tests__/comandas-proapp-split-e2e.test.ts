import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  computeComandaCommissionAllocations,
  validateComandaPaymentSplits,
} from "@/lib/booking/belasis-booking-rules";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Comandas Onda 4 — App Profissional, Split Multi-Pagamento e Rateio de Comissão", () => {
  it("validateComandaPaymentSplits aceita soma exata e troco apenas em dinheiro", () => {
    expect(
      validateComandaPaymentSplits({
        totalCents: 20000,
        payments: [
          { method: "pix", amount_cents: 12000 },
          { method: "credit_card", amount_cents: 8000 },
        ],
      }),
    ).toMatchObject({ isValid: true, totalPaidCents: 20000, changeCents: 0 });

    // Falta saldo
    expect(
      validateComandaPaymentSplits({
        totalCents: 20000,
        payments: [{ method: "pix", amount_cents: 15000 }],
      }),
    ).toMatchObject({ isValid: false, remainingCents: 5000 });

    // Excedente em PIX é rejeitado
    expect(
      validateComandaPaymentSplits({
        totalCents: 20000,
        payments: [{ method: "pix", amount_cents: 21000 }],
      }).isValid,
    ).toBe(false);

    // Excedente em dinheiro gera troco válido
    expect(
      validateComandaPaymentSplits({
        totalCents: 20000,
        payments: [
          { method: "pix", amount_cents: 10000 },
          { method: "cash", amount_cents: 15000 },
        ],
      }),
    ).toMatchObject({ isValid: true, changeCents: 5000 });
  });

  it("computeComandaCommissionAllocations divide principal/assistente e atribui extras", () => {
    const allocs = computeComandaCommissionAllocations({
      primaryEmployeeId: "ana-uuid",
      primaryServiceTitle: "Mechas + Corte",
      baseSessionCommissionCents: 30000,
      assistantEmployeeId: "bia-uuid",
      assistantSharePct: 20,
      extraItems: [
        {
          id: "svc-1",
          item_type: "service",
          title: "Sobrancelha",
          quantity: 1,
          unit_price_cents: 5000,
          employee_id: "carol-uuid",
        },
        {
          id: "prod-1",
          item_type: "product",
          title: "Shampoo Homecare",
          quantity: 2,
          unit_price_cents: 6000,
          employee_id: "recep-uuid",
        },
      ],
    });

    expect(allocs).toHaveLength(4);
    expect(allocs[0]).toMatchObject({ employeeId: "ana-uuid", role: "primary", grossBaseCents: 24000 });
    expect(allocs[1]).toMatchObject({ employeeId: "bia-uuid", role: "assistant", grossBaseCents: 6000 });
    expect(allocs[2]).toMatchObject({ employeeId: "carol-uuid", role: "extra_service", grossBaseCents: 5000 });
    expect(allocs[3]).toMatchObject({ employeeId: "recep-uuid", role: "product_seller", grossBaseCents: 12000 });
  });

  it("BFF, Checkout Modal e App do Profissional estão integrados ponta a ponta", () => {
    const bookingSrc = readRepoFile("src/services/booking.functions.ts");
    const checkoutSrc = readRepoFile("src/components/booking/appointment-checkout-modal.tsx");
    const proAppSrc = readRepoFile("src/routes/_store.profissional.tsx");
    const boardSrc = readRepoFile("src/components/booking/salon-comandas-board.tsx");

    expect(bookingSrc).toContain("validateComandaPaymentSplits");
    expect(bookingSrc).toContain("pos_multi_payments");
    expect(bookingSrc).toContain("computeComandaCommissionAllocations");
    expect(checkoutSrc).toContain("Dividir Pagamento");
    expect(checkoutSrc).toContain("assistantEmployeeId");
    expect(checkoutSrc).toContain("selectedExtraEmployeeId");
    expect(proAppSrc).toContain("openStandaloneComanda");
    expect(proAppSrc).toContain("saveAppointmentExtraItems");
    expect(proAppSrc).toContain("printThermalReceipt");
    // Profissional NÃO fecha caixa nem aplica desconto no app móvel
    expect(proAppSrc).not.toContain("ManagerOverrideDialog");
    expect(proAppSrc).not.toContain("discount_cents");
    expect(boardSrc).toContain('"/profissional"');
  });
});
