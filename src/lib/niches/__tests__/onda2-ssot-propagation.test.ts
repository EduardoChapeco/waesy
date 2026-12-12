import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { listCanonicalSegmentOptions, UNIFIED_NICHE_SPECS } from "@/lib/niches/niche-ssot";
import { NICHE_SEMANTICS_REGISTRY, getNicheSemantics } from "@/lib/niches/niche-semantics";
import { ProductSpecsTab } from "@/components/admin/catalog/product-editor/product-specs-tab";
import { resolveNicheFeaturePills } from "@/components/commerce/universal-niche-card";
import { NicheSpecificationsDisplay } from "@/components/common/niche-specifications-display";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...rest }: any) => React.createElement("a", { href: to, ...rest }, children),
}));

describe("Onda 2 — Propagação SSOT Multi-Nicho & Isolamento de Campos", () => {
  it("listCanonicalSegmentOptions expõe todos os 21 nichos canônicos (20 vendáveis + generic)", () => {
    const opts = listCanonicalSegmentOptions();
    const ids = opts.map((o) => o.id);
    expect(ids.length).toBe(Object.keys(UNIFIED_NICHE_SPECS).length);
    for (const ssotId of Object.keys(UNIFIED_NICHE_SPECS)) {
      expect(ids).toContain(ssotId);
      expect(NICHE_SEMANTICS_REGISTRY[ssotId]).toBeDefined();
    }
    expect(getNicheSemantics("generic").nicheId).toBe("generic");
  });

  it("ProductSpecsTab usa IDs canônicos SSOT e NÃO vaza ficha física de vestuário para automotive, law_firm, dental ou market_perishables", () => {
    const autoHtml = renderToStaticMarkup(
      React.createElement(ProductSpecsTab, {
        attributes: {},
        onChange: () => {},
        nicheId: "automotive",
      }),
    );
    expect(autoHtml).toContain("Quilometragem");
    expect(autoHtml).not.toContain("Modelagem / Formato");

    const legalHtml = renderToStaticMarkup(
      React.createElement(ProductSpecsTab, {
        attributes: {},
        onChange: () => {},
        nicheId: "law_firm",
      }),
    );
    expect(legalHtml).toContain("Serviço");
    expect(legalHtml).not.toContain("Modelagem / Formato");

    const dentalHtml = renderToStaticMarkup(
      React.createElement(ProductSpecsTab, {
        attributes: {},
        onChange: () => {},
        nicheId: "dental",
      }),
    );
    expect(dentalHtml).toContain("Serviço");
    expect(dentalHtml).not.toContain("Modelagem / Formato");

    const marketHtml = renderToStaticMarkup(
      React.createElement(ProductSpecsTab, {
        attributes: {},
        onChange: () => {},
        nicheId: "market_perishables",
      }),
    );
    expect(marketHtml).toContain("Temperatura de Conservação");
    expect(marketHtml).not.toContain("Modelagem / Formato");
  });

  it("resolveNicheFeaturePills mapeia IDs canônicos SSOT (automotive, tourism, gastronomy, dental) sem cair em varejo", () => {
    const autoPills = resolveNicheFeaturePills({ attributes: { mileage_km: 12000 } }, "automotive");
    expect(autoPills[0].label).toBe("Quilometragem");

    const gastroPills = resolveNicheFeaturePills({ attributes: { prep_time: "25" } }, "gastronomy");
    expect(gastroPills[0].label).toBe("Preparo");

    const dentalPills = resolveNicheFeaturePills({ attributes: {} }, "dental");
    expect(dentalPills[0].label).toBe("Atendimento");
  });

  it("NicheSpecificationsDisplay evita colisão de substring ('barbearia' não vira bar/gastronomia e não exibe km/quartos)", () => {
    const barberHtml = renderToStaticMarkup(
      React.createElement(NicheSpecificationsDisplay, {
        nicheId: "barbearia",
        attributes: {
          brand: "Barber Club",
          mileage: 50000,
          bedrooms: 3,
          condition: "new",
        },
      }),
    );
    expect(barberHtml).toContain("Barber Club");
    expect(barberHtml).not.toContain("Quilometragem");
    expect(barberHtml).not.toContain("Quartos");
  });
});
