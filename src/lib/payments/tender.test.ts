import { describe, expect, it } from "vitest";
import {
  normalizePaymentMethod,
  splitInstallments,
  summarizeTenders,
  toCashRegisterMethod,
  toTourCashMethod,
  validateTenders,
  type PaymentTender,
} from "./tender";

describe("normalizePaymentMethod", () => {
  it("mapeia vocabulários legados para o canônico", () => {
    expect(normalizePaymentMethod("credit_card")).toBe("credit");
    expect(normalizePaymentMethod("cartao_debito")).toBe("debit");
    expect(normalizePaymentMethod("dinheiro")).toBe("cash");
    expect(normalizePaymentMethod("faturado")).toBe("operator_billed");
    expect(normalizePaymentMethod("credito_operadora")).toBe("voucher_credit");
    expect(normalizePaymentMethod("boleto_operadora")).toBe("boleto");
  });
  it("retorna other para desconhecido, vazio ou nulo", () => {
    expect(normalizePaymentMethod("xyz")).toBe("other");
    expect(normalizePaymentMethod("")).toBe("other");
    expect(normalizePaymentMethod(null)).toBe("other");
    expect(normalizePaymentMethod("  PIX ")).toBe("pix");
  });
});

describe("conversores de saída", () => {
  it("crédito e débito não viram other no caixa PDV", () => {
    expect(toCashRegisterMethod("credit")).toBe("credit");
    expect(toCashRegisterMethod("debit")).toBe("debit");
    expect(toCashRegisterMethod("carne")).toBe("other");
  });
  it("cartões não viram other no caixa da viagem", () => {
    expect(toTourCashMethod("credit")).toBe("corporate_card");
    expect(toTourCashMethod("pix")).toBe("pix");
    expect(toTourCashMethod("boleto")).toBe("other");
  });
});

const pix = (cents: number, status: PaymentTender["status"] = "paid"): PaymentTender => ({
  method: "pix",
  amount_cents: cents,
  status,
});

describe("validateTenders", () => {
  it("aceita pagamento parcial e informa o saldo", () => {
    const r = validateTenders([pix(30000), { method: "credit", amount_cents: 20000, status: "paid", installments: 3 }], 100000);
    expect(r.ok).toBe(true);
    expect(r.remainingCents).toBe(50000);
  });
  it("rejeita soma maior que o total", () => {
    const r = validateTenders([pix(60000), pix(50000)], 100000);
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/maior que o total/);
  });
  it("rejeita valores não inteiros, zero e parcelas inválidas", () => {
    expect(validateTenders([pix(10.5)], 100000).ok).toBe(false);
    expect(validateTenders([pix(0)], 100000).ok).toBe(false);
    expect(validateTenders([{ method: "credit", amount_cents: 1000, status: "paid", installments: 49 }], 100000).ok).toBe(false);
  });
  it("ignora formas canceladas", () => {
    const r = validateTenders([pix(90000, "cancelled"), pix(100000)], 100000);
    expect(r.ok).toBe(true);
    expect(r.remainingCents).toBe(0);
  });
  it("rejeita total inválido", () => {
    expect(validateTenders([], -1).ok).toBe(false);
  });
});

describe("summarizeTenders", () => {
  it("separa recebido, a receber, faturado e não alocado", () => {
    const s = summarizeTenders(
      [
        pix(10000),
        pix(20000, "pending"),
        { method: "operator_billed", amount_cents: 30000, status: "pending" },
        pix(5000, "cancelled"),
      ],
      100000,
    );
    expect(s).toEqual({ paidCents: 10000, pendingCents: 20000, billedCents: 30000, unallocatedCents: 40000 });
  });
});

describe("splitInstallments", () => {
  it("soma exatamente o total com resto na primeira parcela", () => {
    const parts = splitInstallments(100000, 3, "2027-01-31");
    expect(parts.map((p) => p.amount_cents)).toEqual([33334, 33333, 33333]);
    expect(parts.reduce((a, p) => a + p.amount_cents, 0)).toBe(100000);
  });
  it("ajusta fim de mês em fevereiro", () => {
    const parts = splitInstallments(3000, 2, "2027-01-31");
    expect(parts[1].due_date).toBe("2027-02-28");
  });
  it("retorna vazio para entradas inválidas", () => {
    expect(splitInstallments(0, 3, "2027-01-10")).toEqual([]);
    expect(splitInstallments(1000, 0, "2027-01-10")).toEqual([]);
    expect(splitInstallments(1000, 3, "10/01/2027")).toEqual([]);
  });
});
