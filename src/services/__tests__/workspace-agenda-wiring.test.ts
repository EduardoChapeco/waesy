import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Workspace Agenda E2E wiring & anti-fake regressions", () => {
  const routeSrc = readFileSync(
    resolve(process.cwd(), "src/routes/workspace.agenda.index.tsx"),
    "utf-8",
  );
  const bffSrc = readFileSync(
    resolve(process.cwd(), "src/services/booking.functions.ts"),
    "utf-8",
  );

  it("listAppointments seleciona snapshot completo e usa guidelines (não preparation_notes)", () => {
    const startIdx = bffSrc.indexOf("export const listAppointments =");
    const endIdx = bffSrc.indexOf("export const getBookingService =");
    const fnBody = bffSrc.slice(startIdx, endIdx);

    expect(fnBody).toContain("service_id");
    expect(fnBody).toContain("resource_id");
    expect(fnBody).toContain("pass_id");
    expect(fnBody).toContain("session_number");
    expect(fnBody).toContain("price_cents");
    expect(fnBody).toContain("booking_services(id, title, price_cents");
    expect(fnBody).toContain("guidelines");
    expect(fnBody).toContain("booking_resources(id, name, resource_type)");
    expect(fnBody).toContain("stores(id, name, slug, phone, logo_url)");
    expect(fnBody).toContain('"professional"');
    expect(fnBody).not.toContain("preparation_notes");
  });

  it("conecta Novo Agendamento, Dossiê, Reconciliação de Turno, Profissionais e ações de status", () => {
    expect(routeSrc).toContain("setIsManualModalOpen(true)");
    expect(routeSrc).toContain("Novo Agendamento");
    expect(routeSrc).toContain("setSelectedDossierAppt(appt)");
    expect(routeSrc).toContain("reconcileMutation.mutate");
    expect(routeSrc).toContain("listResources()");
    expect(routeSrc).toContain("startOfWeek(selectedDate, { weekStartsOn: 1 })");
    expect(routeSrc).toContain("invalidateAgendaCaches");
    expect(routeSrc).toContain('["pending", "confirmed", "checked_in", "in_service"].includes(appt.status)');
    expect(routeSrc).toContain("resolveApptPriceCents");
  });

  it("remove telefone fake, microtexto text-2xs, preparation_notes e violações P0 de lint", () => {
    expect(routeSrc).not.toContain("(49) 99999-9999");
    expect(routeSrc).not.toContain("preparation_notes");
    expect(routeSrc).not.toContain("text-2xs");
    expect(routeSrc).not.toMatch(/!important/);
    expect(routeSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
