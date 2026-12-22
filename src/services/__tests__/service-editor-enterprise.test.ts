import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { upsertBookingServiceSchema } from "@/services/booking.functions";

describe("Service Editor Enterprise — Product Parity, Contracts, Warranty, Addons & Home Service", () => {
  const sheetSrc = readFileSync(
    resolve(process.cwd(), "src/components/workspace/agenda/service-editor-sheet.tsx"),
    "utf-8",
  );
  const routeSrc = readFileSync(
    resolve(process.cwd(), "src/routes/workspace.agenda.servicos.index.tsx"),
    "utf-8",
  );
  const migSrc = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20270929000000_booking_services_enterprise_editor.sql"),
    "utf-8",
  );

  it("upsertBookingServiceSchema valida todos os novos campos enterprise", () => {
    const parsed = upsertBookingServiceSchema.safeParse({
      title: "Instalação Ar Condicionado Split",
      duration_minutes: 180,
      price_cents: 45000,
      compare_at_cents: 55000,
      requires_deposit: true,
      deposit_percent: 30,
      modality: "at_home",
      gallery_urls: ["https://cdn.exemplo.com/s1.jpg"],
      video_url: "https://cdn.exemplo.com/demo.mp4",
      travel_fee_cents: 5000,
      travel_fee_per_km_cents: 250,
      travel_radius_km: 30,
      home_service_notes: "Ponto 220V próximo",
      warranty_enabled: true,
      warranty_days: 90,
      warranty_terms: "Garantia de mão de obra",
      insurance_included: true,
      insurance_details: "RC até R$ 50.000",
      contract_template_id: "a0000000-0000-0000-0000-000000000001",
      requires_contract_signature: true,
      consent_required: true,
      addons: [{ id: "a1", title: "Suporte reforçado", price_cents: 8000, duration_minutes: 20, is_required: false }],
      linked_product_ids: ["b0000000-0000-0000-0000-000000000002"],
      is_composite: true,
      pre_service_checklist: ["Verificar elétrica"],
      post_service_checklist: ["Testar drenagem"],
      return_cycle_days: 180,
      publish_to_storefront: true,
      publish_to_marketplace: true,
      publish_to_app: true,
      seo_title: "Instalação Split Profissional",
      seo_description: "Garantia de 90 dias e seguro incluso.",
      tags: ["split", "instalacao"],
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.warranty_days).toBe(90);
      expect(parsed.data.travel_radius_km).toBe(30);
      expect(parsed.data.addons).toHaveLength(1);
      expect(parsed.data.is_composite).toBe(true);
    }
  });

  it("editor renderiza as 7 abas completas e zero violações P0 de design lint", () => {
    expect(sheetSrc).toContain("Cadastro & Mídia");
    expect(sheetSrc).toContain("Preço & Domicílio");
    expect(sheetSrc).toContain("Composto (");
    expect(sheetSrc).toContain("Adicionais (");
    expect(sheetSrc).toContain("Contrato & Garantia");
    expect(sheetSrc).toContain("Canais & SEO");
    expect(sheetSrc).toContain("Produto do Catálogo");
    expect(sheetSrc).toContain("contractTemplates");
    expect(sheetSrc).not.toMatch(/!important/);
    expect(sheetSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(sheetSrc).not.toContain("text-2xs");
  });

  it("rota conecta listWorkspaceProductsForCombo e listContractTemplates", () => {
    expect(routeSrc).toContain("listWorkspaceProductsForCombo");
    expect(routeSrc).toContain("listContractTemplates");
    expect(routeSrc).toContain("storeProducts={storeProducts");
    expect(routeSrc).toContain("contractTemplates={contractTemplates");
  });

  it("migration é aditiva e recarrega schema PostgREST", () => {
    expect(migSrc).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(migSrc).toContain("ADD COLUMN IF NOT EXISTS warranty_enabled");
    expect(migSrc).toContain("ADD COLUMN IF NOT EXISTS contract_template_id");
    expect(migSrc).toContain("ADD COLUMN IF NOT EXISTS travel_fee_cents");
    expect(migSrc).toContain("NOTIFY pgrst, 'reload schema'");
  });
});
