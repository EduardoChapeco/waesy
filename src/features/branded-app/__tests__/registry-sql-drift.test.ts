import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  BRANDED_APP_LAYOUT_MODE_LIST,
  BRANDED_APP_SECTION_TYPE_LIST,
  BRANDED_APP_SOURCE_TYPE_LIST,
} from "@/lib/branded-app-sections-registry";
import { CANONICAL_SECTION_CONTRACTS } from "../model/registry-contracts";

function findLatestConstraintValues(constraintName: string, columnName: string) {
  const migrationsDir = path.join(process.cwd(), "supabase/migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  let latest: { file: string; values: string[] } | null = null;
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    const idx = sql.lastIndexOf(`ADD CONSTRAINT ${constraintName}`);
    if (idx === -1) continue;
    const tail = sql.slice(idx);
    const m = tail.match(
      new RegExp(`CHECK\\s*\\(\\s*${columnName}\\s+IN\\s*\\(([\\s\\S]*?)\\)\\s*\\)`, "i"),
    );
    if (!m) continue;
    const stripped = m[1].replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    const values = [...stripped.matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]);
    latest = { file, values };
  }
  return latest;
}

describe("Onda 0 — Anti-drift TS x SQL CHECK (Branded App Registry)", () => {
  it("não possui duplicatas em BRANDED_APP_SECTION_TYPE_LIST, SOURCE_TYPE_LIST e LAYOUT_MODE_LIST", () => {
    expect(new Set(BRANDED_APP_SECTION_TYPE_LIST).size).toBe(BRANDED_APP_SECTION_TYPE_LIST.length);
    expect(new Set(BRANDED_APP_SOURCE_TYPE_LIST).size).toBe(BRANDED_APP_SOURCE_TYPE_LIST.length);
    expect(new Set(BRANDED_APP_LAYOUT_MODE_LIST).size).toBe(BRANDED_APP_LAYOUT_MODE_LIST.length);
  });

  it("sincroniza 100% de BRANDED_APP_SECTION_TYPE_LIST com a última constraint SQL", () => {
    const latest = findLatestConstraintValues("store_page_sections_section_type_check", "section_type");
    expect(latest).not.toBeNull();
    const sqlSet = new Set(latest!.values);
    const tsSet = new Set<string>(BRANDED_APP_SECTION_TYPE_LIST);
    const missingInSql = [...tsSet].filter((x) => !sqlSet.has(x));
    const extraInSql = [...sqlSet].filter((x) => !tsSet.has(x));
    expect(missingInSql).toEqual([]);
    expect(extraInSql).toEqual([]);
  });

  it("sincroniza 100% de BRANDED_APP_SOURCE_TYPE_LIST com a última constraint SQL", () => {
    const latest = findLatestConstraintValues("store_page_sections_source_type_check", "source_type");
    expect(latest).not.toBeNull();
    const sqlSet = new Set(latest!.values);
    const tsSet = new Set<string>(BRANDED_APP_SOURCE_TYPE_LIST);
    expect([...tsSet].filter((x) => !sqlSet.has(x))).toEqual([]);
    expect([...sqlSet].filter((x) => !tsSet.has(x))).toEqual([]);
  });

  it("sincroniza 100% de BRANDED_APP_LAYOUT_MODE_LIST com a última constraint SQL", () => {
    const latest = findLatestConstraintValues("store_page_sections_layout_mode_check", "layout_mode");
    expect(latest).not.toBeNull();
    const sqlSet = new Set(latest!.values);
    const tsSet = new Set<string>(BRANDED_APP_LAYOUT_MODE_LIST);
    expect([...tsSet].filter((x) => !sqlSet.has(x))).toEqual([]);
    expect([...sqlSet].filter((x) => !tsSet.has(x))).toEqual([]);
  });

  it("cobre os 11 tipos previamente em drift e garante contrato canônico para todos os tipos", () => {
    const recovered11 = [
      "landing_split_highlight_stack",
      "landing_wave_dual_cards",
      "landing_process_timeline",
      "landing_platform_tabs",
      "landing_intro_carousel",
      "landing_checklist_illustration",
      "landing_conversion_banner",
      "media_gallery_carousel",
      "mixed_media_spotlight",
      "editorial_slider",
      "video_story_reel",
    ];
    const latest = findLatestConstraintValues("store_page_sections_section_type_check", "section_type");
    const sqlSet = new Set(latest!.values);
    for (const t of recovered11) {
      expect(sqlSet.has(t)).toBe(true);
    }
    for (const t of BRANDED_APP_SECTION_TYPE_LIST) {
      expect(CANONICAL_SECTION_CONTRACTS[t]).toBeDefined();
      expect(CANONICAL_SECTION_CONTRACTS[t].type).toBe(t);
    }
  });
});
