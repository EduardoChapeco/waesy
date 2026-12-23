import fs from "node:fs";
import path from "node:path";

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === "dist" || e.name === ".git") continue;
      walk(p, exts, out);
    } else if (exts.some((ext) => p.endsWith(ext))) {
      out.push(p);
    }
  }
  return out;
}

// 1. Coleta todas as funções/RPCs declaradas nas migrations SQL
const migFiles = walk("supabase/migrations", [".sql"]).sort();
const definedRpcs = new Set();
for (const f of migFiles) {
  const sql = fs.readFileSync(f, "utf8");
  for (const m of sql.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?([a-zA-Z0-9_]+)\s*\(/gi)) {
    definedRpcs.add(m[1].toLowerCase());
  }
}

// 2. Coleta todas as chamadas .rpc("...") no código de produção
const srcFiles = [
  ...walk("src/services", [".ts", ".tsx"]),
  ...walk("src/lib", [".ts", ".tsx"]),
  ...walk("src/routes", [".ts", ".tsx"]),
  ...walk("src/components", [".ts", ".tsx"]),
];
const calledRpcs = new Map();
for (const f of srcFiles) {
  if (f.includes(".test.") || f.includes("__tests__")) continue;
  const code = fs.readFileSync(f, "utf8");
  for (const m of code.matchAll(/\.rpc\(\s*['"]([a-zA-Z0-9_]+)['"]/g)) {
    const name = m[1].toLowerCase();
    if (!calledRpcs.has(name)) calledRpcs.set(name, new Set());
    calledRpcs.get(name).add(f.replace(/\\/g, "/"));
  }
}

const missingRpcs = [];
for (const [name, files] of calledRpcs.entries()) {
  if (!definedRpcs.has(name)) {
    missingRpcs.push({ name, files: Array.from(files).slice(0, 3) });
  }
}

console.log("WAESY RPC & MIGRATION PARITY CHECK");
console.log(`Migrations SQL: ${migFiles.length}`);
console.log(`Funcoes SQL declaradas: ${definedRpcs.size}`);
console.log(`RPCs chamadas em src/: ${calledRpcs.size}`);
console.log(`RPCs SEM declaracao SQL local: ${missingRpcs.length}`);
for (const r of missingRpcs) {
  console.log(`  [MISSING_RPC] ${r.name} -> ${r.files.join(", ")}`);
}

if (missingRpcs.length > 0) {
  process.exitCode = 1;
}
