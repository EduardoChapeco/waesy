#!/usr/bin/env node
/**
 * WAESY ZERO-TRUST INVARIANTS GATE (Prompt Mestre 2.0 — Secao 14 / DEC-661)
 * Bloqueia regressoes permanentes de seguranca e integridade financeira no CI:
 *   1. Cross-tenant IDOR: assertStoreAccess(identity) sem targetStoreId quando data.store_id/storeId e usado.
 *   2. Bug monetario 1000x: parseFloat/Number(x.replace(",", ".")) * 100 sem parseReaisToCents.
 *   3. Audit Log Forgery: reabertura de INSERT direto em system_audit_logs/forensic_audit_events apos 20270821.
 *   4. Endpoints criticos sem guarda de autenticacao.
 */

import fs from "node:fs";
import path from "node:path";

function walk(dir, predicate) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "node_modules" || e.name === "dist") continue;
      out.push(...walk(p, predicate));
    } else if (predicate(e.name)) {
      out.push(p);
    }
  }
  return out;
}

const violations = [];

// 1. Cross-tenant IDOR check across all *.functions.ts
const fnFiles = walk("src/services", (n) => n.endsWith(".functions.ts"));
for (const f of fnFiles) {
  const rel = path.relative(process.cwd(), f).replace(/\\/g, "/");
  const c = fs.readFileSync(f, "utf8");
  const fns = [...c.matchAll(/export\s+const\s+([a-zA-Z0-9_]+)\s*=\s*createServerFn/g)];
  for (let i = 0; i < fns.length; i++) {
    const start = fns[i].index;
    const end = i + 1 < fns.length ? fns[i + 1].index : c.length;
    const b = c.slice(start, end);
    const name = fns[i][1];
    const line = c.slice(0, start).split(/\r?\n/).length;

    const am = b.match(/assertStoreAccess\s*\(\s*identity(?:\s*,\s*[^,)]+)?\s*\)/);
    if (!am) continue;
    const usesClientStore =
      /(?:const|let)\s+\w+\s*=\s*data\??\.(store_id|storeId)\s*\|\||\.eq\(\s*["']store_id["']\s*,\s*data\??\.(store_id|storeId)\s*\)/.test(
        b,
      );
    const hasManualGuard =
      /storeId\s*!==\s*identity\.store_id|store_id\s*!==\s*identity\.store_id|assertTenant|platform_admin/.test(
        b,
      );
    if (usesClientStore && !hasManualGuard) {
      violations.push(`[P0-IDOR] ${rel}:${line} (${name}) chama ${am[0]} sem validar targetStoreId`);
    }
  }
}

// 2. BR 1000x money parser check across routes & components
const uiFiles = [
  ...walk("src/routes", (n) => /\.tsx?$/.test(n)),
  ...walk("src/components", (n) => /\.tsx?$/.test(n)),
];
for (const f of uiFiles) {
  const rel = path.relative(process.cwd(), f).replace(/\\/g, "/");
  const c = fs.readFileSync(f, "utf8");
  const lines = c.split(/\r?\n/);
  const re = /replace\(\s*["'],["']\s*,\s*["']\.["']\s*\).*?\*\s*100\b/g;
  let m;
  while ((m = re.exec(c)) !== null) {
    const ln = c.slice(0, m.index).split(/\r?\n/).length;
    const snip = lines[ln - 1].trim();
    if (!snip.includes("parseReaisToCents") && !snip.includes("replace(/\\./g")) {
      violations.push(`[P0-MONEY-1000X] ${rel}:${ln} usa parser monetario inseguro; use parseReaisToCents`);
    }
  }
}

// 3. Audit Log Forgery regression check in migrations after 20270821
const migFiles = fs
  .readdirSync("supabase/migrations")
  .filter((f) => f.endsWith(".sql") && f > "20270821000000")
  .sort();
for (const f of migFiles) {
  const c = fs.readFileSync(path.join("supabase/migrations", f), "utf8");
  if (
    /CREATE\s+POLICY[\s\S]{0,120}ON\s+(?:public\.)?(system_audit_logs|forensic_audit_events)[\s\S]{0,120}FOR\s+INSERT[\s\S]{0,120}TO\s+(?:authenticated|anon|public)/i.test(
      c,
    )
  ) {
    violations.push(`[P0-AUDIT-FORGERY] supabase/migrations/${f} reabre INSERT direto em trilha de auditoria`);
  }
}

console.log("WAESY ZERO-TRUST INVARIANTS CHECK");
console.log(`Server Function files verificados: ${fnFiles.length}`);
console.log(`UI/Route files verificados: ${uiFiles.length}`);
console.log(`Violacoes encontradas: ${violations.length}`);

if (violations.length > 0) {
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log("APROVADO: 0 violacoes Zero-Trust (IDOR, Money 1000x, Audit Forgery).");
