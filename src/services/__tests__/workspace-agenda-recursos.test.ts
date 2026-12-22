import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Workspace Agenda Recursos — layout, tenant safety & service linking", () => {
  const routeSrc = readFileSync(
    resolve(process.cwd(), "src/routes/workspace.agenda.recursos.tsx"),
    "utf-8",
  );
  const bffSrc = readFileSync(
    resolve(process.cwd(), "src/services/booking.functions.ts"),
    "utf-8",
  );

  it("saveResource e deleteResource verificam posse por store_id antes de remover vínculos filhos e validam horários", () => {
    const saveStart = bffSrc.indexOf("export const saveResource =");
    const saveEnd = bffSrc.indexOf("export const deleteResource =");
    const saveBody = bffSrc.slice(saveStart, saveEnd);

    expect(saveBody).toContain('throw new Error("Recurso não encontrado para esta loja.")');
    expect(saveBody).toContain('throw new Error("Horário de início deve ser anterior ao horário de término.")');
    expect(saveBody).toContain("booking_service_resources");
    expect(saveBody).toContain("service_ids");

    const delStart = saveEnd;
    const delEnd = bffSrc.indexOf("export const listAppointments =");
    const delBody = bffSrc.slice(delStart, delEnd);
    expect(delBody).toContain('throw new Error("Recurso não encontrado para esta loja.")');
    expect(delBody.indexOf("Recurso não encontrado")).toBeLessThan(
      delBody.indexOf('from("booking_resource_availabilities").delete()'),
    );
  });

  it("listResources inclui booking_service_resources para sincronização de serviços", () => {
    const start = bffSrc.indexOf("export const listResources =");
    const end = bffSrc.indexOf("export const saveResource =");
    expect(bffSrc.slice(start, end)).toContain("booking_service_resources");
  });

  it("modal usa max-h-overlay-max com footer fixo, presets Seg–Sáb/Limpar/Replicar, vínculo de serviços e cache sync", () => {
    expect(routeSrc).toContain("max-h-overlay-max");
    expect(routeSrc).toContain("Seg–Sáb");
    expect(routeSrc).toContain("Replicar");
    expect(routeSrc).toContain("Serviços Vinculados");
    expect(routeSrc).toContain("listWorkspaceBookingServices");
    expect(routeSrc).toContain('queryKey: ["admin-resources"]');
    expect(routeSrc).toContain("summarizeAvailability");
    expect(routeSrc).not.toContain("sm:opacity-0");
    expect(routeSrc).not.toContain("text-2xs");
    expect(routeSrc).not.toMatch(/!important/);
    expect(routeSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
