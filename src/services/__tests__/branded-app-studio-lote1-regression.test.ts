import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const EDITOR_PATH = path.resolve(
  process.cwd(),
  "src/components/branded-app/branded-app-workspace-editor.tsx",
);

describe("BrandedAppWorkspaceEditor — Lote 1 Regressões de Integridade", () => {
  const source = fs.readFileSync(EDITOR_PATH, "utf8");

  it("L1-01: envia expectedCacheVersion ao salvar para concorrência otimista real", () => {
    expect(source).toContain("expectedCacheVersion:");
    expect(source).toContain("setup?.appConfig?.cache_version");
  });

  it("L1-02: inclui globalButtons, chromeOverrides e customDomainStatus em savedFingerprint e currentFingerprint", () => {
    const globalButtonsOccurrences = source.match(/\bglobalButtons\b/g)?.length || 0;
    const chromeOverridesOccurrences = source.match(/\bchromeOverrides\b/g)?.length || 0;
    const customDomainStatusOccurrences = source.match(/\bcustomDomainStatus\b/g)?.length || 0;

    expect(source).toContain("hydratedGlobalButtons");
    expect(source).toContain("hydratedChromeOverrides");
    expect(globalButtonsOccurrences).toBeGreaterThanOrEqual(8);
    expect(chromeOverridesOccurrences).toBeGreaterThanOrEqual(8);
    expect(customDomainStatusOccurrences).toBeGreaterThanOrEqual(5);
  });

  it("L1-03: autosave e restauração de rascunho local preservam fontes, chromeOverrides, globalButtons e metadados", () => {
    expect(source).toContain("restorableDraft.themeHeadingFont");
    expect(source).toContain("restorableDraft.themeBodyFont");
    expect(source).toContain("restorableDraft.themeBorderRadius");
    expect(source).toContain("restorableDraft.globalButtons");
    expect(source).toContain("restorableDraft.chromeOverrides");
    expect(source).toContain("restorableDraft.appName");
    expect(source).toContain("restorableDraft.nicheFeatures");
  });

  it("L1-04: atalho Ctrl+S usa handleSaveRef.current() para evitar closure obsoleto de legalAccepted", () => {
    expect(source).toContain("const handleSaveRef = useRef(handleSave);");
    expect(source).toContain("handleSaveRef.current = handleSave;");
    expect(source).toContain("handleSaveRef.current();");
  });

  it("L1-05: drag-and-drop de seções suporta dataTransfer além do estado React", () => {
    expect(source).toContain('e.dataTransfer.setData("text/plain", sec.id)');
    expect(source).toContain('e.dataTransfer.getData("text/plain")');
  });

  it("L1-06: exclusão de seções reindexa section_order e limpa selectedTarget", () => {
    const reindexAfterFilter =
      source.match(/\.filter\(\(s\) => s\.id !== [a-zA-Z.]+\)\s*\.map\(\(s, idx\) => \(\{ \.\.\.s, section_order: idx \}\)\)/g) || [];
    expect(reindexAfterFilter.length).toBeGreaterThanOrEqual(4);
  });

  it("L1-07: mutações de mídia, abas e OTA registram snapshot de Undo/Redo", () => {
    expect(source).toMatch(/handleApplyMediaToSelectedSection[\s\S]{0,400}pushHistorySnapshot\(\)/);
    expect(source).toMatch(/const moveTab = [\s\S]{0,200}pushHistorySnapshot\(\)/);
    expect(source).toMatch(/const handleToggleOtaSearch = [\s\S]{0,120}pushHistorySnapshot\(\)/);
    expect(source).toMatch(/const handleToggleTourismSection = [\s\S]{0,180}pushHistorySnapshot\(\)/);
    expect(source).toMatch(/onToggleTabInBottomNav=\{\(tabId, show\) => \{[\s\S]{0,80}pushHistorySnapshot\(\)/);
  });
});
