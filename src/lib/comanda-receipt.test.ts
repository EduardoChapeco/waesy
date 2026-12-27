import { describe, expect, it } from "vitest";
import { buildComandaThermalReceipt, normalizeComandaPaymentMethod } from "./comanda-receipt";

describe("comanda-receipt — builder puro multi-nicho", () => {
  it("normaliza formas de pagamento de todos os nichos", () => {
    expect(normalizeComandaPaymentMethod("credit_card")).toBe("credit");
    expect(normalizeComandaPaymentMethod("debit_card")).toBe("debit");
    expect(normalizeComandaPaymentMethod("package_credit")).toBe("voucher");
    expect(normalizeComandaPaymentMethod("pix")).toBe("pix");
    expect(normalizeComandaPaymentMethod("cash")).toBe("cash");
  });

  it("gera recibo de salão com serviço, homecare, desconto, gorjeta e profissional", () => {
    const receipt = buildComandaThermalReceipt({
      kind: "salon_comanda",
      storeName: "Studio Glow",
      id: "abcd1234-5678-9000-0000-000000000000",
      customerName: "Maria Clara",
      professionalName: "Ana Paula",
      assistantName: "Beatriz",
      items: [
        { title: "Corte + Escova", qty: 1, unitPriceCents: 12000, itemType: "service" },
        { title: "Máscara Homecare", qty: 2, unitPriceCents: 4500, itemType: "product" },
      ],
      discountCents: 1000,
      tipCents: 1500,
      payments: [
        { method: "pix", amountCents: 10000 },
        { method: "credit_card", amountCents: 11500 },
      ],
    });

    expect(receipt.subtotalCents).toBe(21000);
    expect(receipt.discountCents).toBe(1000);
    expect(receipt.totalCents).toBe(21500);
    expect(receipt.amountPaidCents).toBe(21500);
    expect(receipt.items[0].title).toBe("[SERV] Corte + Escova");
    expect(receipt.items[1].title).toBe("[PROD] Máscara Homecare");
    expect(receipt.payments).toHaveLength(2);
    expect(receipt.notes).toContain("Profissional: Ana Paula");
    expect(receipt.notes).toContain("Assistente: Beatriz");
    expect(receipt.notes).toContain("gorjeta");
  });

  it("gera conferência de comanda aberta sem marcar como paga", () => {
    const conf = buildComandaThermalReceipt({
      kind: "salon_comanda",
      isConference: true,
      storeName: "Barbearia Prime",
      id: "11112222-3333-4444-5555-666666666666",
      items: [{ title: "Corte Degradê", qty: 1, unitPriceCents: 6000, itemType: "service" }],
    });

    expect(conf.amountPaidCents).toBe(0);
    expect(conf.tableOrComanda).toContain("CONFERÊNCIA");
    expect(conf.notes).toContain("NÃO QUITA A CONTA");
    expect(conf.payments[0].method).toContain("CONFERÊNCIA");
  });

  it("gera recibo de OS (oficina / assistência técnica / automotivo)", () => {
    const osReceipt = buildComandaThermalReceipt({
      kind: "service_order",
      storeName: "AutoTech Center",
      id: "99998888-7777-6666-5555-444444444444",
      customerName: "João Silva",
      professionalName: "Carlos Mecânico",
      equipmentLabel: "Honda Civic 2022",
      vehiclePlate: "abc1d23",
      items: [
        { title: "Pastilha de Freio", qty: 1, unitPriceCents: 28000, itemType: "part" },
        { title: "Mão de Obra", qty: 1, unitPriceCents: 18000, itemType: "service" },
      ],
      paymentMethod: "debit_card",
    });

    expect(osReceipt.tableOrComanda).toBe("OS #99998888 • ABC1D23");
    expect(osReceipt.totalCents).toBe(46000);
    expect(osReceipt.notes).toContain("Técnico: Carlos Mecânico");
    expect(osReceipt.notes).toContain("Equipamento/Veículo: Honda Civic 2022");
  });

  it("nunca permite desconto maior que o subtotal", () => {
    const r = buildComandaThermalReceipt({
      kind: "pos_sale",
      storeName: "Mercado Central",
      id: "2222",
      items: [{ title: "Arroz 5kg", qty: 1, unitPriceCents: 3000 }],
      discountCents: 99999,
    });
    expect(r.discountCents).toBe(3000);
    expect(r.totalCents).toBe(0);
  });
});
