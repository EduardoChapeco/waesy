import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), "utf8");

describe("App Studio — Inspetor de Cabeçalho conectado ponta a ponta em todas as 6 variantes", () => {
  const headerSrc = read("src/features/branded-app/runtime/chrome/AppChromeHeader.tsx");
  const shellSrc = read("src/components/branded-app/branded-app-shell.tsx");
  const inspectorSrc = read("src/components/branded-app/studio/branded-app-chrome-inspector.tsx");

  it("respeita greetingText, headlineText, primaryCtaAction e showSearchTrigger em cover_profile e demais variantes", () => {
    // primaryCtaAction deve ser passado pelo shell e ter fallback no header
    expect(shellSrc).toContain("primaryCtaAction:");
    expect(headerSrc).toContain('chrome.primaryCtaAction || { type: "open_sheet", sheetId: "search" }');

    // showGreeting deve ativar quando greetingText está preenchido em qualquer variante
    expect(shellSrc).toContain("Boolean((appConfig.settings?.chromeOverrides?.greetingText");
    const greetingMatches = headerSrc.match(/chrome\.showGreeting && greetingText/g) || [];
    expect(greetingMatches.length).toBeGreaterThanOrEqual(3);

    // headlineText precisa sobrescrever storeName em todas as variantes principais
    const headlineMatches = headerSrc.match(/chrome\.headlineText \|\| storeName/g) || [];
    expect(headlineMatches.length).toBeGreaterThanOrEqual(5);

    // showSearchTrigger precisa funcionar em todos os cabeçalhos (barra ou ícone utilitário)
    expect(headerSrc).toContain("includeSearchIcon && chrome.showSearchTrigger");
    const searchIconUses = headerSrc.match(/renderUtilityActions\((?:true|false), true\)/g) || [];
    expect(searchIconUses.length).toBe(3);
  });

  it("expõe taglineText no inspetor direito e fallback real em onOpenSearch sem aba catalog", () => {
    expect(inspectorSrc).toContain("Subtítulo / Bio Curta");
    expect(inspectorSrc).toContain("chromeOverrides?.taglineText");
    expect(shellSrc).toContain('input[type="search"], input[placeholder*="Buscar"]');
    expect(shellSrc).toContain("setQuoteModalOpen(true)");
  });
});
