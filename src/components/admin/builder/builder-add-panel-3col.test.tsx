import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  BuilderAddPanel3Col,
  CATEGORY_TREE,
  formatTemplateCategoryLabel,
  getOrderedCategoriesForNiche,
  resolvePriorityCategoryForNiche,
  resolveSectionWireframeKind,
} from "./builder-add-panel-3col";
import { sectionTemplates } from "@/lib/builder/section-templates";

const ROOT = process.cwd();

describe("Biblioteca de Seções (BuilderAddPanel3Col & OmniEditor)", () => {
  it("remove completamente o jargão técnico 'Catálogo 3 Colunas' da UI e expõe 'Biblioteca de Seções'", () => {
    const omniSrc = fs.readFileSync(
      path.join(ROOT, "src/components/builder/OmniEditor.tsx"),
      "utf8",
    );
    const panelSrc = fs.readFileSync(
      path.join(ROOT, "src/components/admin/builder/builder-add-panel-3col.tsx"),
      "utf8",
    );

    expect(omniSrc).not.toContain("Catálogo 3 Colunas");
    expect(panelSrc).not.toContain("Catálogo 3 Colunas");
    expect(panelSrc).not.toContain("Prévia da Seção");
    expect(omniSrc).toContain("Biblioteca de Seções");
    expect(omniSrc).toContain("storeNiche={");
  });

  it("prioriza e seleciona automaticamente a categoria do nicho ativo da empresa", () => {
    expect(resolvePriorityCategoryForNiche("tourism")).toBe("tourism");
    expect(resolvePriorityCategoryForNiche("Agência de Viagens")).toBe("tourism");
    expect(resolvePriorityCategoryForNiche("gastronomy")).toBe("gastronomy");
    expect(resolvePriorityCategoryForNiche("fashion")).toBe("fashion");
    expect(resolvePriorityCategoryForNiche("services")).toBe("services");
    expect(resolvePriorityCategoryForNiche("real_estate")).toBe("real_estate");
    expect(resolvePriorityCategoryForNiche("creator")).toBe("biolink");
    expect(resolvePriorityCategoryForNiche("commerce")).toBe("products");
    expect(resolvePriorityCategoryForNiche(null)).toBe("hero");

    const tourismOrdered = getOrderedCategoriesForNiche("tourism");
    expect(tourismOrdered[0]?.id).toBe("tourism");
    expect(tourismOrdered[0]?.label).toBe("Turismo e Viagens");

    const gastroOrdered = getOrderedCategoriesForNiche("restaurante");
    expect(gastroOrdered[0]?.id).toBe("gastronomy");

    const html = renderToStaticMarkup(
      <BuilderAddPanel3Col
        isOpen={true}
        onClose={vi.fn()}
        onSelectTemplate={vi.fn()}
        onInsertSingleBlock={vi.fn()}
        storeNiche="tourism"
      />,
    );

    expect(html).toContain("Biblioteca de Seções");
    expect(html).toContain("Turismo e Viagens");
    expect(html).toContain("Seu nicho");
    expect(html).toContain('data-wireframe-kind="tourism_quote"');
    expect(html).not.toContain("Prévia da Seção");
    expect(html).not.toContain("Catálogo 3 Colunas");
    expect(html).not.toMatch(/>commerce</);
  });

  it("garante colunas com min-w-0, truncate, alinhamento left-14 z-40 e zero subcategorias vazias", () => {
    const html = renderToStaticMarkup(
      <BuilderAddPanel3Col
        isOpen={true}
        onClose={vi.fn()}
        onSelectTemplate={vi.fn()}
        onInsertSingleBlock={vi.fn()}
        storeNiche="commerce"
      />,
    );

    expect(html).toContain("md:left-14");
    expect(html).toContain("z-40");
    expect(html).toContain("min-w-0");
    expect(html).toContain("truncate");
    expect(html).toContain("h-11");
    expect(html).toContain("focus-visible:ring-2");

    // Toda subcategoria de seção (exceto blocos individuais) deve apontar para modelos existentes
    for (const cat of CATEGORY_TREE) {
      if (cat.id === "blocos") continue;
      for (const sub of cat.subcategories) {
        const resolved = sub.templateIds.map((id) => sectionTemplates[id]).filter(Boolean);
        expect(
          resolved.length,
          `Subcategoria ${cat.id}/${sub.id} não deve ficar vazia`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it("classifica corretamente os wireframes esquemáticos e traduz categorias técnicas", () => {
    expect(resolveSectionWireframeKind("hero_carousel", "commerce")).toBe("hero");
    expect(resolveSectionWireframeKind("product_carousel", "commerce")).toBe("product_carousel");
    expect(resolveSectionWireframeKind("food_menu_streamlined", "gastronomy")).toBe("food_menu");
    expect(resolveSectionWireframeKind("bento_grid", "content")).toBe("bento_grid");
    expect(resolveSectionWireframeKind("testimonial_carousel", "social")).toBe("testimonials");
    expect(resolveSectionWireframeKind("biolink_action_buttons", "biolink")).toBe("biolink");
    expect(resolveSectionWireframeKind("tourism_quote_hero", "tourism")).toBe("tourism_quote");
    expect(formatTemplateCategoryLabel("commerce")).toBe("Vitrine");
    expect(formatTemplateCategoryLabel("tourism")).toBe("Turismo");
  });
});
