import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { assertStoreAccess, STAFF_ROLES, type ServerIdentity } from "@/lib/identity-core";

const readSrc = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");

describe("Forensic E2E P0 Security, BFF Contract & Multi-Vertical Isolation", () => {
  it("EARS-SEC-01: tourism.functions.ts enforces requireStaff + assertStoreAccess/store_id scope on rooming, commissions and reaccommodations", () => {
    const src = readSrc("src/services/tourism.functions.ts");
    const protectedFns = [
      "export const saveTourRoomingAllocation",
      "export const listOperatorCommissions",
      "export const createOperatorCommission",
      "export const updateOperatorCommissionStatus",
      "export const listFlightReaccommodations",
      "export const createFlightReaccommodation",
      "export const markFlightReaccommodationNotified",
    ];
    for (const marker of protectedFns) {
      const idx = src.indexOf(marker);
      expect(idx, `${marker} must exist`).toBeGreaterThan(-1);
      const slice = src.slice(idx, idx + 1500);
      expect(slice, `${marker} must call requireStaff()`).toContain("await requireStaff()");
      expect(
        slice.includes("assertStoreAccess(identity, STAFF_ROLES,") || slice.includes('.eq("store_id", identity.store_id)'),
        `${marker} must enforce tenant isolation`,
      ).toBe(true);
    }
  });

  it("EARS-SEC-01 (Comportamental): assertStoreAccess bloqueia cross-tenant e anônimo e autoriza staff/master", () => {
    const storeA = "11111111-1111-4111-8111-111111111111";
    const storeB = "22222222-2222-4222-8222-222222222222";
    const staffA: ServerIdentity = {
      id: "user-a",
      role: "owner",
      store_id: storeA,
      memberships: [{ store_id: storeA, role: "owner" }],
    };
    const anon: ServerIdentity = { id: null, role: "customer", store_id: null, memberships: [] };
    const master: ServerIdentity = {
      id: "master-1",
      role: "owner",
      store_id: storeA,
      isPlatformAdmin: true,
      memberships: [{ store_id: storeA, role: "owner" }],
    };

    expect(() => assertStoreAccess(staffA, STAFF_ROLES, storeA)).not.toThrow();
    expect(() => assertStoreAccess(staffA, STAFF_ROLES, storeB)).toThrow(/Unauthorized/i);
    expect(() => assertStoreAccess(anon, STAFF_ROLES, storeA)).toThrow(/Unauthorized/i);
    expect(() => assertStoreAccess(master, STAFF_ROLES, storeB)).not.toThrow();
  });

  it("EARS-SEC-01: fiscal-nfe.functions.ts emitOrderNFeAutomated rejects unauthenticated bypass and enforces assertStoreAccess", () => {
    const src = readSrc("src/services/fiscal-nfe.functions.ts");
    const idx = src.indexOf("export const emitOrderNFeAutomated");
    expect(idx).toBeGreaterThan(-1);
    const slice = src.slice(idx, idx + 800);
    expect(slice).toContain("await requireStaff()");
    expect(slice).toContain("assertStoreAccess(identity, STAFF_ROLES, targetStoreId)");
    expect(slice).not.toContain("getServerIdentity().catch(");
  });

  it("EARS-SEC-01: commercial-invoices.functions.ts and reservations.functions.ts enforce assertStoreAccess", () => {
    const invSrc = readSrc("src/services/commercial-invoices.functions.ts");
    for (const fn of [
      "export const getNextInvoiceSequence",
      "export const getStoreCommercialPaymentConfig",
      "export const createCommercialInvoice",
    ]) {
      const idx = invSrc.indexOf(fn);
      expect(idx).toBeGreaterThan(-1);
      expect(invSrc.slice(idx, idx + 700)).toContain("assertStoreAccess(identity, STAFF_ROLES, storeId)");
    }

    const resSrc = readSrc("src/services/reservations.functions.ts");
    const resIdx = resSrc.indexOf("export const saveStoreFloorPlan =");
    expect(resIdx).toBeGreaterThan(-1);
    const resSlice = resSrc.slice(resIdx, resIdx + 500);
    expect(resSlice).toContain("await requireStaff()");
    expect(resSlice).toContain("assertStoreAccess(identity, STAFF_ROLES, targetStoreId)");
  });

  it("EARS-BFF-01: travel-lifecycle.functions.ts uses canonical agency_contract_cancellation_policies instead of ghost table", () => {
    const src = readSrc("src/services/travel-lifecycle.functions.ts");
    expect(src).not.toContain("travel_agency_sales_configs");
    expect(src).toContain("agency_contract_cancellation_policies");
  });

  it("EARS-ARCH-01: contract template modules have zero circular import", () => {
    const adv = readSrc("src/lib/data/advanced-contract-templates.ts");
    const exc = readSrc("src/lib/data/excelencia-tour-49-clauses-template.ts");
    expect(adv).toContain("./contract-template-types");
    expect(exc).toContain("./contract-template-types");
    expect(exc).not.toContain("./advanced-contract-templates");
  });

  it("EARS-NICHE-01: workspace.clientes.index.tsx adapts KPI copy for non-tourism niches and workspace-navigation keeps tourism-strategy", () => {
    const clientsSrc = readSrc("src/routes/workspace.clientes.index.tsx");
    expect(clientsSrc).toContain('isTourism ? "Passageiros individuais" : "Clientes individuais"');
    expect(clientsSrc).toContain("Base ativa para atendimentos e pedidos");

    const navSrc = readSrc("src/lib/workspace-navigation.ts");
    expect(navSrc).toContain('g.id !== "tourism-strategy"');
  });

  it("EARS-NICHE-02 (Onda 2): workspace.clientes.$id, workspace.agenda.index and workspace.automacoes isolate tourism copy from WowBook/other verticals", () => {
    const clientDetailSrc = readSrc("src/routes/workspace.clientes.$id.tsx");
    expect(clientDetailSrc).toContain("useNicheTranslation");
    expect(clientDetailSrc).toContain("{isTourism && (");

    const agendaSrc = readSrc("src/routes/workspace.agenda.index.tsx");
    expect(agendaSrc).toContain("useNicheTranslation");
    expect(agendaSrc).toContain("Ficha Técnica & Fórmulas");
    expect(agendaSrc).toContain('nicheId === "tourism" ? "Voucher" : "Comprovante"');

    const autoSrc = readSrc("src/routes/workspace.automacoes.tsx");
    expect(autoSrc).not.toContain("condição especial para sua viagem a {destino}");
    expect(autoSrc).not.toContain("avalie de 0 a 10 sua viagem para {destino}");
    expect(autoSrc).not.toContain("parcela referente a {destino}");
  });

  it("EARS-HARDEN-03 (Onda 3): system-onboarding Zod, waitlist tenant guard, explicit error propagation and task/atendimento copy", () => {
    const onbSrc = readSrc("src/services/system-onboarding.functions.ts");
    expect(onbSrc).toContain('import { z } from "zod"');
    expect(onbSrc).toContain("z.object({ id: z.string().uuid() })");

    const waitSrc = readSrc("src/services/waitlist.functions.ts");
    const waitIdx = waitSrc.indexOf("export const listStoreProductWaitlist");
    expect(waitIdx).toBeGreaterThan(-1);
    const waitSlice = waitSrc.slice(waitIdx, waitIdx + 700);
    expect(waitSlice).toContain("await requireStaff()");
    expect(waitSlice).toContain("assertStoreAccess(identity, STAFF_ROLES, targetStoreId)");

    const turIdxSrc = readSrc("src/routes/workspace.turismo.index.tsx");
    expect(turIdxSrc).not.toContain("convertProposalToTrip({ data: { proposalId: linkedProposal.id } }).catch(() => null)");

    const taskTypesSrc = readSrc("src/components/tasks/task-types.ts");
    expect(taskTypesSrc).toContain('customer: "Cliente"');
    expect(taskTypesSrc).not.toContain("Cliente / Passageiro");

    const horariosSrc = readSrc("src/routes/workspace.atendimento.horarios.tsx");
    expect(horariosSrc).not.toContain("Embarques");
  });

  it("EARS-RESTORE-04 (Onda 4): REG-15 customer addresses CRUD wired in workspace.clientes.$id and saveSevenSinHookToStore uses strict Zod", () => {
    const clientDetailSrc = readSrc("src/routes/workspace.clientes.$id.tsx");
    expect(clientDetailSrc).toContain("upsertCustomerAddress");
    expect(clientDetailSrc).toContain("deleteCustomerAddress");

    const simlabSrc = readSrc("src/services/seven-sins-simlab.functions.ts");
    const idx = simlabSrc.indexOf("export const saveSevenSinHookToStore");
    expect(idx).toBeGreaterThan(-1);
    expect(simlabSrc.slice(idx, idx + 400)).toContain("z.object({");
  });
});
