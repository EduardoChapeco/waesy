#!/usr/bin/env node
/**
 * check-branded-app-registry-drift.mjs
 * Gate anti-drift TS x SQL para o Branded App Builder (Onda 0C).
 * Verifica igualdade exata de conjuntos (sem duplicatas) entre:
 *  - src/lib/branded-app-sections-registry.ts
 *  - ultima migration em supabase/migrations/ que define cada CHECK constraint
 *    (store_page_sections_section_type_check, store_page_sections_source_type_check,
 *     store_page_sections_layout_mode_check)
 *  - src/features/branded-app/model/registry-contracts.ts
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const regPath = path.join(root, "src/lib/branded-app-sections-registry.ts");
const contractsPath = path.join(root, "src/features/branded-app/model/registry-contracts.ts");
const migrationsDir = path.join(root, "supabase/migrations");

function extractTsConstArray(source, name) {
  const m = source.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const;`));
  if (!m) throw new Error(`Nao encontrou array exportado "${name}" em ${regPath}`);
  const stripped = m[1].replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  return [...stripped.matchAll(/["']([a-z0-9_]+)["']/g)].map((x) => x[1]);
}

function findDuplicates(list) {
  const seen = new Set();
  const dupes = new Set();
  for (const item of list) {
    if (seen.has(item)) dupes.add(item);
    seen.add(item);
  }
  return [...dupes];
}

function findLatestConstraintValues(constraintName, columnName) {
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  let latest = null;
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    const idx = sql.lastIndexOf(`ADD CONSTRAINT ${constraintName}`);
    if (idx === -1) continue;
    const tail = sql.slice(idx);
    const m = tail.match(new RegExp(`CHECK\\s*\\(\\s*${columnName}\\s+IN\\s*\\(([\\s\\S]*?)\\)\\s*\\)`, "i"));
    if (!m) continue;
    const stripped = m[1].replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    const values = [...stripped.matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]);
    latest = { file, values };
  }
  return latest;
}

const regSrc = fs.readFileSync(regPath, "utf8");
const contractsSrc = fs.readFileSync(contractsPath, "utf8");

const checks = [
  {
    label: "section_type",
    tsName: "BRANDED_APP_SECTION_TYPE_LIST",
    constraint: "store_page_sections_section_type_check",
    column: "section_type",
  },
  {
    label: "source_type",
    tsName: "BRANDED_APP_SOURCE_TYPE_LIST",
    constraint: "store_page_sections_source_type_check",
    column: "source_type",
  },
  {
    label: "layout_mode",
    tsName: "BRANDED_APP_LAYOUT_MODE_LIST",
    constraint: "store_page_sections_layout_mode_check",
    column: "layout_mode",
  },
];

let failed = false;

for (const c of checks) {
  const tsValues = extractTsConstArray(regSrc, c.tsName);
  const tsDupes = findDuplicates(tsValues);
  const sqlLatest = findLatestConstraintValues(c.constraint, c.column);

  if (tsDupes.length > 0) {
    console.error(`[DRIFT] Duplicatas em ${c.tsName}: ${tsDupes.join(", ")}`);
    failed = true;
  }
  if (!sqlLatest) {
    console.error(`[DRIFT] Constraint ${c.constraint} nao encontrada em migrations.`);
    failed = true;
    continue;
  }
  const sqlDupes = findDuplicates(sqlLatest.values);
  if (sqlDupes.length > 0) {
    console.error(`[DRIFT] Duplicatas em ${c.constraint} (${sqlLatest.file}): ${sqlDupes.join(", ")}`);
    failed = true;
  }

  const tsSet = new Set(tsValues);
  const sqlSet = new Set(sqlLatest.values);
  const missingInSql = [...tsSet].filter((v) => !sqlSet.has(v)).sort();
  const extraInSql = [...sqlSet].filter((v) => !tsSet.has(v)).sort();

  if (missingInSql.length > 0 || extraInSql.length > 0) {
    failed = true;
    console.error(`[DRIFT] ${c.label}: TS=${tsSet.size} vs SQL=${sqlSet.size} (${sqlLatest.file})`);
    if (missingInSql.length) console.error(`  Ausentes no SQL: ${missingInSql.join(", ")}`);
    if (extraInSql.length) console.error(`  Excedentes no SQL: ${extraInSql.join(", ")}`);
  } else {
    console.log(`[OK] ${c.label}: TS=${tsSet.size} === SQL=${sqlSet.size} (${sqlLatest.file})`);
  }
}

// Cobertura 100% em DEFAULT_CONTRACTS de registry-contracts.ts
const sectionTypes = extractTsConstArray(regSrc, "BRANDED_APP_SECTION_TYPE_LIST");
const missingContracts = sectionTypes.filter(
  (t) => !new RegExp(`^\\s*${t}\\s*:`, "m").test(contractsSrc)
);
if (missingContracts.length > 0) {
  failed = true;
  console.error(`[DRIFT] registry-contracts.ts sem entrada para: ${missingContracts.join(", ")}`);
} else {
  console.log(`[OK] registry-contracts.ts cobre ${sectionTypes.length}/${sectionTypes.length} section_types`);
}

// Cobertura real dos renderizadores publicos (garante que os 18 tipos estendidos estao despachados)
const extPath = path.join(root, "src/components/branded-app/native-extended-sections.tsx");
const rendererPath = path.join(root, "src/components/branded-app/app-sections-renderer.tsx");
if (!fs.existsSync(extPath)) {
  failed = true;
  console.error("[DRIFT] native-extended-sections.tsx ausente.");
} else {
  const extSrc = fs.readFileSync(extPath, "utf8");
  const rendererSrc = fs.readFileSync(rendererPath, "utf8");
  const extTypes = extractTsConstArray(extSrc, "EXTENDED_NATIVE_SECTION_TYPES");
  const missingSwitch = extTypes.filter((t) => !extSrc.includes(`case "${t}":`));
  if (missingSwitch.length > 0) {
    failed = true;
    console.error(`[DRIFT] native-extended-sections.tsx sem switch case para: ${missingSwitch.join(", ")}`);
  } else if (!rendererSrc.includes("renderExtendedNativeSection(")) {
    failed = true;
    console.error("[DRIFT] app-sections-renderer.tsx nao invoca renderExtendedNativeSection().");
  } else {
    console.log(`[OK] native-extended-sections.tsx cobre ${extTypes.length}/${extTypes.length} tipos estendidos e esta conectado ao AppSectionsRenderer`);
  }
}

if (failed) {
  process.exit(1);
}
