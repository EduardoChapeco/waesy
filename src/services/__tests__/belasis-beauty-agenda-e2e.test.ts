import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  calculateAppointmentCheckoutTotals,
  isMissingSchemaObjectError,
  isSlotBlockedByResourceBlock,
  parseHmToMinutes,
  resolveAppointmentCommissionBeneficiary,
  sanitizeClinicalAttachmentUrl,
  splitIntervalByBreak,
} from "@/lib/booking/belasis-booking-rules";

describe("Belasis / Beleza / Agenda E2E — Regras Puras & Invariantes", () => {
  it("parseHmToMinutes valida horários válidos e rejeita inválidos", () => {
    expect(parseHmToMinutes("08:30")).toBe(510);
    expect(parseHmToMinutes("12:00:00")).toBe(720);
    expect(parseHmToMinutes("25:00")).toBeNull();
    expect(parseHmToMinutes(null)).toBeNull();
  });

  it("splitIntervalByBreak divide corretamente a grade semanal removendo o intervalo de almoço", () => {
    const windows = splitIntervalByBreak({
      from: "08:00",
      to: "18:00",
      break_start: "12:00",
      break_end: "13:30",
    });
    expect(windows).toEqual([
      { fromMinutes: 480, toMinutes: 720 },
      { fromMinutes: 810, toMinutes: 1080 },
    ]);

    const noBreak = splitIntervalByBreak({ from: "09:00", to: "17:00" });
    expect(noBreak).toEqual([{ fromMinutes: 540, toMinutes: 1020 }]);
  });

  it("isSlotBlockedByResourceBlock bloqueia apenas o profissional afetado ou bloqueios globais da loja", () => {
    const blocks = [
      {
        resource_id: "pro-1",
        starts_at: "2026-12-22T12:00:00.000Z",
        ends_at: "2026-12-22T13:00:00.000Z",
      },
      {
        resource_id: null, // feriado / fechamento da loja inteira
        starts_at: "2026-12-22T17:00:00.000Z",
        ends_at: "2026-12-22T19:00:00.000Z",
      },
    ];

    const lunchSlotStart = new Date("2026-12-22T12:30:00.000Z");
    const lunchSlotEnd = new Date("2026-12-22T13:30:00.000Z");

    // Pro-1 está bloqueado no almoço; Pro-2 NÃO está
    expect(isSlotBlockedByResourceBlock(lunchSlotStart, lunchSlotEnd, blocks, "pro-1")).toBe(true);
    expect(isSlotBlockedByResourceBlock(lunchSlotStart, lunchSlotEnd, blocks, "pro-2")).toBe(false);

    // Bloqueio global (resource_id === null) bloqueia qualquer profissional
    const holidayStart = new Date("2026-12-22T17:30:00.000Z");
    const holidayEnd = new Date("2026-12-22T18:30:00.000Z");
    expect(isSlotBlockedByResourceBlock(holidayStart, holidayEnd, blocks, "pro-2")).toBe(true);

    // Janela imediatamente antes do bloqueio (11:00–12:00) permanece livre
    expect(
      isSlotBlockedByResourceBlock(
        new Date("2026-12-22T11:00:00.000Z"),
        new Date("2026-12-22T12:00:00.000Z"),
        blocks,
        "pro-1",
      ),
    ).toBe(false);
  });

  it("resolveAppointmentCommissionBeneficiary prioriza profissional vinculado ao invés da recepcionista", () => {
    expect(
      resolveAppointmentCommissionBeneficiary({
        explicitProfessionalEmployeeId: null,
        resourceEmployeeId: "profissional-real-uuid",
        completedBy: "recepcionista-uuid",
        actorId: "recepcionista-uuid",
      }),
    ).toBe("profissional-real-uuid");

    expect(
      resolveAppointmentCommissionBeneficiary({
        explicitProfessionalEmployeeId: "override-profissional-uuid",
        resourceEmployeeId: "profissional-real-uuid",
        completedBy: "recepcionista-uuid",
        actorId: "recepcionista-uuid",
      }),
    ).toBe("override-profissional-uuid");
  });

  it("calculateAppointmentCheckoutTotals calcula comanda com homecare, desconto e gorjeta corretamente", () => {
    const res = calculateAppointmentCheckoutTotals({
      baseServiceCents: 12000, // R$ 120,00 corte + escova
      hasActivePass: false,
      extraItems: [
        {
          id: "1",
          item_type: "product",
          reference_id: "prod-1",
          title: "Máscara Homecare",
          quantity: 1,
          unit_price_cents: 8000, // R$ 80,00
        },
        {
          id: "2",
          item_type: "service",
          reference_id: "svc-2",
          title: "Hidratação Express",
          quantity: 1,
          unit_price_cents: 5000, // R$ 50,00
        },
      ],
      discountCents: 2000, // -R$ 20,00
      tipCents: 1000,      // +R$ 10,00
    });

    expect(res.subtotalCents).toBe(25000);
    expect(res.netChargeCents).toBe(24000); // 250 - 20 + 10
    expect(res.commissionBaseCents).toBe(17000); // 120 + 50 (serviços)
  });

  it("calculateAppointmentCheckoutTotals preserva comissão do profissional em atendimento coberto por Passe/Pacote", () => {
    const res = calculateAppointmentCheckoutTotals({
      baseServiceCents: 15000,
      hasActivePass: true,
      passUnitPriceCents: 11000, // valor unitário de cada sessão no pacote
      extraItems: [
        {
          id: "1",
          item_type: "product",
          reference_id: "prod-1",
          title: "Óleo Reparador",
          quantity: 1,
          unit_price_cents: 4500,
        },
      ],
      discountCents: 0,
      tipCents: 0,
    });

    // Cliente paga apenas o produto homecare (serviço coberto pelo passe)
    expect(res.netChargeCents).toBe(4500);
    // Profissional recebe base de comissão sobre a sessão executada do pacote!
    expect(res.commissionBaseCents).toBe(11000);
  });

  it("calculateAppointmentCheckoutTotals nunca permite desconto maior que o subtotal", () => {
    const res = calculateAppointmentCheckoutTotals({
      baseServiceCents: 5000,
      hasActivePass: false,
      discountCents: 99999,
      tipCents: 0,
    });
    expect(res.discountCents).toBe(5000);
    expect(res.netChargeCents).toBe(0);
  });

  it("sanitizeClinicalAttachmentUrl aceita fotos seguras e bloqueia URLs XSS (prova negativa)", () => {
    expect(sanitizeClinicalAttachmentUrl("https://cdn.waesy.com.br/antes.webp")).toBe(
      "https://cdn.waesy.com.br/antes.webp",
    );
    expect(sanitizeClinicalAttachmentUrl("data:image/jpeg;base64,/9j/4AAQ")).toBe(
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    expect(sanitizeClinicalAttachmentUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeClinicalAttachmentUrl("data:text/html;base64,PHNjcmlwdD4=")).toBeNull();
    expect(sanitizeClinicalAttachmentUrl("   ")).toBeNull();
  });

  it("isMissingSchemaObjectError reconhece códigos Postgres/PostgREST e não mascara erro de permissão RLS", () => {
    expect(isMissingSchemaObjectError({ code: "42703", message: "column employee_id does not exist" })).toBe(true);
    expect(isMissingSchemaObjectError({ code: "PGRST205", message: "Could not find the table" })).toBe(true);
    expect(isMissingSchemaObjectError({ code: "42501", message: "permission denied for table booking_resources" })).toBe(
      false,
    );
  });

  it("contratos multi-tenant usam resolveTenantStoreId e comandas preservam Gastronomia + bifurcam Beleza/Serviços", () => {
    const contractsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/contracts.functions.ts"),
      "utf8",
    );
    expect(contractsSrc).toContain("resolveTenantStoreId");

    const comandasSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.pdv.comandas.tsx"),
      "utf8",
    );
    expect(comandasSrc).toContain("SalonComandasBoard");
    expect(comandasSrc).toContain("PdvComandasPage");
    expect(comandasSrc).toContain("isServicesLikeNiche(store)");
  });

  it("elos E2E conectados: Salão Parceiro, Radar de Retornos, Vitrine Pública rica, Fechamento em Lote e Toolbar de Pacotes", () => {
    const recursosSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.agenda.recursos.tsx"),
      "utf8",
    );
    expect(recursosSrc).toContain("PartnerLawAgreementDialog");
    expect(recursosSrc).toContain("Salão Parceiro");

    const comissoesSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.financeiro.comissoes.tsx"),
      "utf8",
    );
    expect(comissoesSrc).toContain("PartnerLawAgreementDialog");

    const agendaSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.agenda.index.tsx"),
      "utf8",
    );
    expect(agendaSrc).toContain('id: "returns"');
    expect(agendaSrc).toContain("onOpenCheckout={(appt) => setCheckoutAppt(appt)}");

    const pacotesSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/routes/workspace.pacotes.index.tsx"),
      "utf8",
    );
    expect(pacotesSrc).toContain("WorkspaceCanonicalToolbar");
    expect(pacotesSrc).not.toContain("PageHeader");

    const bookingFnSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/booking.functions.ts"),
      "utf8",
    );
    expect(bookingFnSrc).toContain("online_booking_enabled");
    expect(bookingFnSrc).toContain("reconciled_batch: true");
  });
});
