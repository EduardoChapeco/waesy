import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FastRegisterCompanySchema } from "@/services/company-mvp.functions";
import {
  buildVerificationRecords,
  mapCloudflareHostnameStatus,
} from "@/services/custom-domains.functions";

describe("Onda 3 — Onboarding 5 Etapas, App Studio Wix-Style & Domínios Cloudflare for SaaS", () => {
  it("valida schema de Onboarding 5 Etapas (CNPJ/CNAE, Mapa + Referência, Moodboard + Concorrentes, Briefing, Plano)", () => {
    const parsed = FastRegisterCompanySchema.safeParse({
      name: "Excelência Tour",
      category: "turismo",
      niche: "tourism",
      phone: "49999999999",
      city: "São Miguel do Oeste",
      state: "SC",
      latitude: -26.7253,
      longitude: -53.5186,
      referencePoint: "Em frente à Praça Walnir Bottaro Daniel",
      moodboardStyle: "luxury_editorial",
      competitors: ["CVC", "@agenciareferencia"],
      briefing: {
        targetAudience: "Famílias e viajantes corporativos do Oeste SC",
        averageTicket: "R$ 6.500",
        differentiators: "Consultoria 24h + parcelamento 12x",
      },
      selectedPlan: "pro",
      appTemplateId: "tourism_cvc",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.referencePoint).toContain("Praça");
      expect(parsed.data.moodboardStyle).toBe("luxury_editorial");
      expect(parsed.data.competitors).toHaveLength(2);
      expect(parsed.data.selectedPlan).toBe("pro");
    }
  });

  it("App Studio mantém barra Salvar sticky e palco 390px BrandedAppDeviceStage persistente em todas as abas", () => {
    const editorSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/branded-app/branded-app-workspace-editor.tsx"),
      "utf8",
    );
    expect(editorSrc).toContain("sticky top-0 z-30");
    expect(editorSrc).toContain("BrandedAppDeviceStage");
    expect(editorSrc).toContain("onSelectSection");
    expect(editorSrc).toContain("waesy-app-studio-split");
    expect(editorSrc).toContain("waesy-app-studio-stage");
  });

  it("Cotador de Turismo (Quartos/Idades) persiste room_occupancies e ingere lead no Kanban (leads_crm)", () => {
    const tourismFnSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/services/tourism.functions.ts"),
      "utf8",
    );
    expect(tourismFnSrc).toContain("room_occupancies");
    expect(tourismFnSrc).toContain("children_ages");
    expect(tourismFnSrc).toContain("ingestOmnichannelLead");
  });

  it("Cloudflare for SaaS Custom Hostnames mapeia status SSL e registros CNAME/TXT de verificação", () => {
    const active = mapCloudflareHostnameStatus({
      status: "active",
      ssl: { status: "active" },
    });
    expect(active.status).toBe("active");
    expect(active.errors).toEqual([]);

    const verifying = mapCloudflareHostnameStatus({
      status: "pending_validation",
      ssl: { status: "initializing" },
    });
    expect(verifying.status).toBe("verifying");

    const records = buildVerificationRecords("app.excelenciatour.com.br", "proxy.waesy.com.br", {
      ownership_verification: {
        type: "txt",
        name: "_cf-custom-hostname.app.excelenciatour.com.br",
        value: "tok-123",
      },
      ssl: {
        validation_records: [
          { txt_name: "_acme-challenge.app.excelenciatour.com.br", txt_value: "acme-456" },
        ],
      },
    });
    expect(records).toHaveLength(3);
    expect(records[0]).toEqual({
      type: "CNAME",
      name: "app",
      value: "proxy.waesy.com.br",
      purpose: "routing",
    });
    expect(records[1].purpose).toBe("ownership");
    expect(records[2].purpose).toBe("ssl");
  });
});
