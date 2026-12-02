import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readRepoFile, repoFileExists, renderUiToMarkup } from "../helpers/e2e-harness";

describe("Tier 1 — F4: UI Primitives SSOT Consolidation", () => {
  it("renders canonical src/components/ui primitives (Button, Badge, StatusBadge, Input, Card, SquircleCard, Field) with 44px touch targets and focus-visible rings", async () => {
    const { Button } = await import("@/components/ui/button");
    const { Badge, StatusBadge } = await import("@/components/ui/badge");
    const { Input } = await import("@/components/ui/input");
    const { Card, CardHeader, CardTitle, CardContent } = await import("@/components/ui/card");
    const { SquircleCard } = await import("@/components/ui/squircle-card");
    const { Field } = await import("@/components/ui/field");

    const btnHtml = renderUiToMarkup(Button, { children: "Salvar", variant: "default" });
    expect(btnHtml).toContain("Salvar");
    expect(btnHtml).toContain("min-h-11");
    expect(btnHtml).toContain("focus-visible:ring-2");

    const badgeHtml = renderUiToMarkup(Badge, { children: "Ativo", variant: "success" });
    expect(badgeHtml).toContain("Ativo");

    const statusHtml = renderUiToMarkup(StatusBadge, { status: "confirmed" });
    expect(statusHtml).toContain("confirmed");

    const inputHtml = renderUiToMarkup(Input, { placeholder: "Buscar", hasError: true });
    expect(inputHtml).toContain("h-11");
    expect(inputHtml).toContain('aria-invalid="true"');

    const cardHtml = renderToStaticMarkup(
      React.createElement(
        Card,
        null,
        React.createElement(CardHeader, null, React.createElement(CardTitle, null, "Título")),
        React.createElement(CardContent, null, "Corpo"),
      ),
    );
    expect(cardHtml).toContain("Título");
    expect(cardHtml).toContain("Corpo");

    const squircleHtml = renderUiToMarkup(SquircleCard, { interactive: true, children: "Squircle" });
    expect(squircleHtml).toContain("squircle");

    const fieldHtml = renderUiToMarkup(Field, {
      label: "Nome",
      htmlFor: "nome-input",
      required: true,
      error: "Obrigatório",
      children: React.createElement(Input, { id: "nome-input" }),
    });
    expect(fieldHtml).toContain("Nome");
    expect(fieldHtml).toContain("Obrigatório");
  });

  it("exports all canonical composite UI primitives from src/components/ui/canonical/index.ts", async () => {
    const canonical = await import("@/components/ui/canonical");
    expect(canonical).toBeDefined();
    expect(Object.keys(canonical).length).toBeGreaterThan(5);
  }, 90_000);

  it("src/components/ui/index.ts exists as the unified UI Primitives SSOT barrel", async () => {
    expect(repoFileExists("src/components/ui/index.ts")).toBe(true);
    const ssot = await import("@/components/ui");
    expect(ssot.Button).toBeDefined();
    expect(ssot.Badge).toBeDefined();
    expect(ssot.StatusBadge).toBeDefined();
    expect(ssot.Input).toBeDefined();
    expect(ssot.Tabs).toBeDefined();
    expect(ssot.Card).toBeDefined();
    expect(ssot.SquircleCard).toBeDefined();
    expect(ssot.Field).toBeDefined();
  });

  it("src/design-system/primitives maintains backwards-compatible exports with 44px touch targets", async () => {
    const primitives = await import("@/design-system/primitives");
    expect(primitives.Button).toBeDefined();
    expect(primitives.IconButton).toBeDefined();
    expect(primitives.Badge).toBeDefined();
    expect(primitives.StatusBadge).toBeDefined();
    expect(primitives.Input).toBeDefined();
    expect(primitives.Textarea).toBeDefined();
    expect(primitives.Chip).toBeDefined();
    expect(primitives.Card).toBeDefined();
    expect(primitives.EntityCard).toBeDefined();
    expect(primitives.OfferCard).toBeDefined();
    expect(primitives.SquircleCard).toBeDefined();
    expect(primitives.AntiTruncateText).toBeDefined();

    const smallBtnHtml = renderUiToMarkup(primitives.Button, { size: "sm", children: "Ação" });
    expect(smallBtnHtml).toMatch(/min-h-11|h-11/);

    const chipHtml = renderUiToMarkup(primitives.Chip, { isSelected: true, children: "Turismo" });
    expect(chipHtml).toContain("Turismo");
    expect(chipHtml).toMatch(/min-h-11|h-11/);
  });

  it("HomeMobileNativeApp.tsx and _store.categoria.$slug.tsx consume canonical UI SSOT instead of legacy design-system/primitives", () => {
    const homeMobile = readRepoFile("src/components/home/HomeMobileNativeApp.tsx");
    const categoryRoute = readRepoFile("src/routes/_store.categoria.$slug.tsx");
    expect(homeMobile).not.toContain("@/design-system/primitives");
    expect(categoryRoute).not.toContain("@/design-system/primitives");
  });
});

describe("Tier 1 — F5: Core/Builder/Forms Deduplication & Collisions", () => {
  it("src/lib/sanitize.ts escapeHtml escapes all five XSS-critical characters (& < > \" ')", async () => {
    const { escapeHtml, escapeXml } = await import("@/lib/sanitize");
    const raw = `<script>alert("O'Reilly" & 'co')</script>`;
    const escaped = escapeHtml(raw);
    expect(escaped).toBe("&lt;script&gt;alert(&quot;O&#39;Reilly&quot; &amp; &#39;co&#39;)&lt;/script&gt;");
    expect(escapeXml(`'test'`)).toBe("&apos;test&apos;");
  });

  it("contentSchemaToStudioHtml safely escapes HTML meta-characters including single quotes via canonical escapeHtml", async () => {
    const { contentSchemaToStudioHtml } = await import("@/lib/builder/builder-artifact-router");
    const html = contentSchemaToStudioHtml(
      {
        executiveSummary: `Resumo <img src=x onerror="alert('xss')"> & notas`,
        sections: [{ heading: `Seção 'A' & "B"`, bullets: [`Item <1> '2'`] }],
      },
      `Título 'Principal'`,
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).toContain("&#39;");
    expect(html).toContain("&quot;");
    expect(html).toContain("&amp;");
  });

  it("builder-artifact-router.ts reuses @/lib/sanitize escapeHtml instead of defining a private duplicate", () => {
    const routerSrc = readRepoFile("src/lib/builder/builder-artifact-router.ts");
    expect(routerSrc).toContain("@/lib/sanitize");
    expect(routerSrc).not.toMatch(/\bfunction\s+escapeHtml\b/);
  });

  it("builder, documents, and social-templates registries expose distinct non-colliding template APIs", async () => {
    const builderReg = await import("@/components/builder/registry");
    const builderUtils = await import("@/components/builder/utils");
    const docsReg = await import("@/components/documents/registry");
    const socialReg = await import("@/components/social-templates/registry");

    expect(Array.isArray(builderReg.SITE_BUILDER_BLOCKS)).toBe(true);
    expect(builderReg.SITE_BUILDER_BLOCKS.length).toBeGreaterThan(0);
    expect(typeof builderReg.resolveCanonicalBlockId).toBe("function");
    expect(typeof builderUtils.getSectionStyle).toBe("function");

    const docTemplates = docsReg.getAllCommercialDocumentTemplates();
    expect(Array.isArray(docTemplates)).toBe(true);
    expect(docTemplates.length).toBeGreaterThan(0);
    expect(docsReg.getCommercialTemplateById(docTemplates[0].id)).toBeDefined();

    const socialTemplates = socialReg.getAllSocialTemplates();
    expect(Array.isArray(socialTemplates)).toBe(true);
    expect(socialTemplates.length).toBeGreaterThan(0);
    expect(socialReg.getSocialTemplateById(socialTemplates[0].id)).toBeDefined();
  }, 90_000);

  it("components/ui/field.tsx re-exports canonical Field from components/forms/field cleanly", async () => {
    const uiField = await import("@/components/ui/field");
    const formsField = await import("@/components/forms/field");
    expect(uiField.Field).toBe(formsField.Field);
    const markup = renderUiToMarkup(uiField.Field, {
      label: "E-mail",
      hint: "Usado para confirmação",
      children: React.createElement("input", { type: "email" }),
    });
    expect(markup).toContain("E-mail");
    expect(markup).toContain("Usado para confirmação");
  });
});
