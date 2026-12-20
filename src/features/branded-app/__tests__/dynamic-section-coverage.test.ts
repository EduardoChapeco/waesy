import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { DYNAMIC_SECTION_COVERAGE_29 } from "../model/dynamic-section-coverage";
import { BRANDED_APP_SECTION_TYPE_LIST } from "@/lib/branded-app-sections-registry";

describe("Onda 5 — Cobertura 29/29 de dynamic-sections sem duplicação", () => {
  it("todos os 29 arquivos existem em src/components/commerce/dynamic-sections/", () => {
    const dir = path.join(process.cwd(), "src/components/commerce/dynamic-sections");
    expect(DYNAMIC_SECTION_COVERAGE_29).toHaveLength(29);
    const seen = new Set<string>();
    for (const entry of DYNAMIC_SECTION_COVERAGE_29) {
      expect(seen.has(entry.fileBase), `Duplicata: ${entry.fileBase}`).toBe(false);
      seen.add(entry.fileBase);
      const filePath = path.join(dir, `${entry.fileBase}.tsx`);
      expect(fs.existsSync(filePath), `Arquivo ausente: ${filePath}`).toBe(true);
    }
  });

  it("todo canonicalTarget aponta para tipo válido do registry ou store_profile", () => {
    const allowed = new Set<string>([...BRANDED_APP_SECTION_TYPE_LIST, "store_profile"]);
    for (const entry of DYNAMIC_SECTION_COVERAGE_29) {
      expect(allowed.has(entry.canonicalTarget), `${entry.fileBase} -> ${entry.canonicalTarget}`).toBe(true);
    }
  });
});
