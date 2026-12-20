#!/usr/bin/env node
/**
 * WAESY BFF COLUMN CONTRACT CHECK
 * Valida que colunas usadas em .from("table")...eq/neq/gt/gte/lt/lte/is/in/ilike("col", ...)
 * em src/services/ existem na definição SQL (CREATE TABLE / ALTER TABLE ADD COLUMN) das migrations.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");
const SERVICES_DIR = path.join(ROOT, "src", "services");

function buildSqlSchema() {
  const tables = new Map();
  const views = new Set();
  const ensure = (t) => {
    const k = t.toLowerCase();
    if (!tables.has(k)) tables.set(k, new Set());
    return tables.get(k);
  };

  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, f), "utf8");

    // Views (skip strict column check on views since their columns come from SELECT)
    const viewRe = /CREATE\s+(?:OR\s+REPLACE\s+)?(?:MATERIALIZED\s+)?VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([a-zA-Z0-9_]+)"?/gi;
    let vm;
    while ((vm = viewRe.exec(sql)) !== null) views.add(vm[1].toLowerCase());

    // CREATE TABLE
    const ctRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([a-zA-Z0-9_]+)"?\s*\(([\s\S]*?)\);/gi;
    let m;
    while ((m = ctRe.exec(sql)) !== null) {
      const tbl = ensure(m[1]);
      for (const rawLine of m[2].split("\n")) {
        const line = rawLine.trim();
        if (!line || line.startsWith("--") || /^(CONSTRAINT|PRIMARY|FOREIGN|UNIQUE|CHECK|EXCLUDE)\b/i.test(line)) continue;
        const cm = line.match(/^"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+[a-zA-Z]/);
        if (cm) tbl.add(cm[1].toLowerCase());
      }
    }

    // ALTER TABLE ... ADD [COLUMN] ...
    const altRe = /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:public\.)?"?([a-zA-Z0-9_]+)"?([\s\S]*?);/gi;
    while ((m = altRe.exec(sql)) !== null) {
      const tbl = ensure(m[1]);
      const addRe = /ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+[a-zA-Z]/gi;
      let am;
      while ((am = addRe.exec(m[2])) !== null) {
        const col = am[1].toLowerCase();
        if (!["constraint", "primary", "foreign", "unique", "check"].includes(col)) {
          tbl.add(col);
        }
      }
      // RENAME COLUMN old TO new
      const renRe = /RENAME\s+COLUMN\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+TO\s+"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
      let rm;
      while ((rm = renRe.exec(m[2])) !== null) {
        tbl.add(rm[2].toLowerCase());
      }
    }
  }
  return { tables, views };
}

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "__tests__") out.push(...walk(full));
    } else if ((e.name.endsWith(".ts") || e.name.endsWith(".tsx")) && !e.name.includes(".test.")) {
      out.push(full);
    }
  }
  return out;
}

const { tables, views } = buildSqlSchema();
const serviceFiles = walk(SERVICES_DIR);
const violations = [];

for (const file of serviceFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const content = fs.readFileSync(file, "utf8");
  const fromRe = /\.from\(\s*["'`]([a-zA-Z0-9_]+)["'`]\s*\)([\s\S]{0,380})/g;
  let m;
  while ((m = fromRe.exec(content)) !== null) {
    const tbl = m[1].toLowerCase();
    if (views.has(tbl)) continue;
    const cols = tables.get(tbl);
    if (!cols || cols.size < 2) continue;

    let snippet = m[2];
    const nextFrom = snippet.indexOf(".from(");
    if (nextFrom >= 0) snippet = snippet.slice(0, nextFrom);
    const nextStmt = snippet.indexOf(";");
    if (nextStmt >= 0) snippet = snippet.slice(0, nextStmt);

    const filterRe = /\.(?:eq|neq|gt|gte|lt|lte|is|in|ilike)\(\s*["'`]([a-zA-Z0-9_]+)["'`]/g;
    let fm;
    while ((fm = filterRe.exec(snippet)) !== null) {
      const col = fm[1].toLowerCase();
      if (!cols.has(col)) {
        const line = content.slice(0, m.index + fm.index).split("\n").length;
        violations.push({ file: rel, line, table: tbl, column: col, knownCols: [...cols].sort() });
      }
    }
  }
}

console.log(`WAESY BFF COLUMN CONTRACT CHECK`);
console.log(`Tabelas SQL indexadas: ${tables.size} | Views ignoradas: ${views.size} | Arquivos BFF: ${serviceFiles.length}`);
console.log(`Colunas divergentes encontradas: ${violations.length}`);

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(violations, null, 2));
} else {
  for (const v of violations) {
    console.log(`  [FAIL] ${v.file}:${v.line} -> ${v.table}.${v.column}`);
  }
}

if (violations.length > 0 && !process.argv.includes("--warn")) {
  process.exit(1);
}
