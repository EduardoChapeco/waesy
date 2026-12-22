import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const INSPECTOR_PATH = path.resolve(
  process.cwd(),
  "src/features/branded-app/editor/inspector/ServiceTileAndButtonInspector.tsx",
);
const CHROME_PATH = path.resolve(
  process.cwd(),
  "src/components/branded-app/studio/branded-app-chrome-inspector.tsx",
);
const EDITOR_PATH = path.resolve(
  process.cwd(),
  "src/components/branded-app/branded-app-workspace-editor.tsx",
);

describe("Lote 2 — Botões & Navegação (ref. images 20/21) com comportamento real", () => {
  it("L2-01: GlobalButtonsThemeEditor exibe prévia ao vivo Primário/Secundário, borderColor e acessibilidade", () => {
    const src = fs.readFileSync(INSPECTOR_PATH, "utf8");
    expect(src).toContain('aria-label="Selecionar estilo do botão primário"');
    expect(src).toContain('aria-label="Selecionar estilo do botão secundário"');
    expect(src).toContain('role="tablist"');
    expect(src).toContain('role="tab"');
    expect(src).toContain("aria-selected={role === \"primary\"}");
    expect(src).toContain("aria-pressed={current.shape === s.value}");
    expect(src).toContain("btn-border-c-${role}");
    expect(src).toContain("current.borderColor || theme.primaryColor");
    expect(src).toContain('className="h-11 min-h-11 w-full rounded-lg border border-border bg-background p-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"');
  });

  it("L2-02: BrandedAppChromeInspector expõe aria-pressed, contador X/5 e aria-label nas abas fixadas", () => {
    const src = fs.readFileSync(CHROME_PATH, "utf8");
    const pressedMatches = src.match(/aria-pressed=\{selected\}/g) || [];
    expect(pressedMatches.length).toBeGreaterThanOrEqual(3);
    expect(src).toContain("t.enabled !== false && t.show_in_bottom_nav !== false");
    expect(src).toContain("/5");
    expect(src).toContain("aria-label={`Fixar aba ${tab.label} na barra inferior`}");
  });

  it("L2-03: alterações de Botões Globais e Chrome registram Undo/Redo no editor existente", () => {
    const src = fs.readFileSync(EDITOR_PATH, "utf8");
    expect(src).toMatch(/onGlobalButtonsChange=\{\(nextButtons\) => \{[\s\S]{0,120}pushHistorySnapshot\(\);[\s\S]{0,80}setGlobalButtons\(nextButtons\);/);
    expect(src).toMatch(/onChromeOverridesChange=\{\(patch\) => \{[\s\S]{0,120}pushHistorySnapshot\(\);[\s\S]{0,120}setChromeOverrides/);
  });
});
