#!/usr/bin/env node
/**
 * deploy-all-supabases.mjs — Deploy unificado e idempotente para a Federação Multi-Supabase
 * (PRIMARY + OFFLOAD + ARCHIVE).
 *
 * Para cada nó configurado em `.env.secrets`:
 *  1. Verifica saúde do cluster e espaço livre em `/data` (>= 16 MB para segmento WAL).
 *  2. Aplica todas as migrações pendentes de `supabase/migrations/` via Supabase Management API
 *     com múltiplas passadas (para dependências históricas fora de ordem), registrando cada versão
 *     em `supabase_migrations.schema_migrations` e executando `NOTIFY pgrst, 'reload schema';`.
 *  3. Nos nós de apoio (`OFFLOAD` e `ARCHIVE`), reaplica hardening federado (remove `pg_cron`,
 *     dropa FKs cross-node das tabelas roteadas e revoga permissões `anon`/`authenticated`).
 *  4. Faz deploy da Edge Function `infotravel-connector` via `--use-api` (a menos que `--skip-functions`).
 *
 * Uso:
 *   node scripts/ops/deploy-all-supabases.mjs [--nodes=PRIMARY,OFFLOAD,ARCHIVE] [--skip-functions] [--dry]
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const skipFunctions = args.includes("--skip-functions");
const nodesArg = args.find((a) => a.startsWith("--nodes="));
const requestedRoles = nodesArg
  ? new Set(nodesArg.split("=")[1].split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))
  : new Set(["PRIMARY", "OFFLOAD", "ARCHIVE"]);

const secretsPath = path.join(process.cwd(), ".env.secrets");
const secrets = {};
if (fs.existsSync(secretsPath)) {
  for (const line of fs.readFileSync(secretsPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const m = trimmed.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    secrets[m[1].trim()] = v;
  }
}

const ALL_NODES = [
  {
    role: "PRIMARY",
    ref: secrets.SUPABASE_PRIMARY_REF || secrets.SUPABASE_PROJECT_REF || secrets.PROJECT_REF || "wlxapubsesiwtxzbuygt",
    token: secrets.SUPABASE_PRIMARY_ACCESS_TOKEN || secrets.SUPABASE_ACCESS_TOKEN || process.env.SUPABASE_ACCESS_TOKEN || "",
  },
  {
    role: "OFFLOAD",
    ref: secrets.SUPABASE_OFFLOAD_REF || "vnmqummmgvgyazglnoav",
    token: secrets.SUPABASE_OFFLOAD_ACCESS_TOKEN || process.env.SUPABASE_OFFLOAD_ACCESS_TOKEN || "",
  },
  {
    role: "ARCHIVE",
    ref: secrets.SUPABASE_ARCHIVE_REF || "jfuebqmltksyznovhlwa",
    token: secrets.SUPABASE_ARCHIVE_ACCESS_TOKEN || process.env.SUPABASE_ARCHIVE_ACCESS_TOKEN || "",
  },
].filter((n) => requestedRoles.has(n.role));

const federationSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/supabase-federation.ts"), "utf8");
function readConstList(name) {
  const m = federationSrc.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const;`));
  return m ? [...m[1].matchAll(/"([a-z0-9_]+)"/g)].map((x) => x[1]) : [];
}
const OFFLOAD_TABLES = readConstList("OFFLOAD_TABLES_LIST");

const migrationsDir = path.join(process.cwd(), "supabase/migrations");
const localFiles = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort((a, b) => a.localeCompare(b));

async function runMgmtQuery(node, query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${node.ref}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${node.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${typeof json === "string" ? json.slice(0, 280) : JSON.stringify(json).slice(0, 280)}`);
  }
  return json;
}

async function hardenSupportNodeViaMgmt(node) {
  const ownedSqlArray = OFFLOAD_TABLES.map((t) => `'${t}'`).join(", ");
  await runMgmtQuery(
    node,
    `
    DO $$
    DECLARE
      r record;
      owned_tables text[] := ARRAY[${ownedSqlArray}];
    BEGIN
      IF to_regclass('cron.job') IS NOT NULL THEN
        FOR r IN SELECT jobid FROM cron.job LOOP
          PERFORM cron.unschedule(r.jobid);
        END LOOP;
      END IF;

      FOR r IN
        SELECT con.conname, src.relname AS src_table
        FROM pg_constraint con
        JOIN pg_class src ON src.oid = con.conrelid
        JOIN pg_namespace sn ON sn.oid = src.relnamespace
        JOIN pg_class dst ON dst.oid = con.confrelid
        JOIN pg_namespace dn ON dn.oid = dst.relnamespace
        WHERE con.contype = 'f'
          AND sn.nspname = 'public'
          AND dn.nspname IN ('public', 'auth')
          AND src.relname = ANY(owned_tables)
          AND NOT (dst.relname = ANY(owned_tables))
      LOOP
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r.src_table, r.conname);
      END LOOP;
    END $$;

    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
    `,
  );
}

const summary = [];
let hasFailure = false;

for (const node of ALL_NODES) {
  console.log(`\n======================================================================`);
  console.log(`[MULTI-SUPABASE] ${node.role} (${node.ref})`);
  console.log(`======================================================================`);

  if (!node.token) {
    console.error(`[${node.role}] Token ausente em .env.secrets`);
    summary.push({ role: node.role, ref: node.ref, status: "MISSING_TOKEN", applied: 0, failed: 0, functions: "skip" });
    hasFailure = true;
    continue;
  }

  // 1. Disk check
  let diskAvailMb = "n/a";
  try {
    const rDisk = await fetch(`https://api.supabase.com/v1/projects/${node.ref}/config/disk/util`, {
      headers: { Authorization: `Bearer ${node.token}` },
    });
    if (rDisk.ok) {
      const disk = await rDisk.json();
      if (disk?.metrics?.fs_avail_bytes != null) {
        diskAvailMb = (disk.metrics.fs_avail_bytes / 1048576).toFixed(1);
      }
    }
  } catch {}
  console.log(`[${node.role}] Disco /data livre: ${diskAvailMb} MB`);
  if (diskAvailMb !== "n/a" && Number(diskAvailMb) < 16) {
    console.error(`[${node.role}] BLOQUEADO: espaco em disco < 16 MB (${diskAvailMb} MB)`);
    summary.push({ role: node.role, ref: node.ref, status: "DISK_LOW", diskAvailMb, applied: 0, failed: 1, functions: "skip" });
    hasFailure = true;
    continue;
  }

  // 2. Fetch applied migrations
  const appliedRows = await runMgmtQuery(
    node,
    `SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;`,
  );
  const appliedSet = new Set(appliedRows.map((r) => String(r.version)));
  let pending = localFiles.filter((f) => !appliedSet.has(f.split("_")[0]));
  console.log(`[${node.role}] Migrações: local=${localFiles.length} | aplicadas=${appliedSet.size} | pendentes=${pending.length}`);

  let appliedNow = 0;
  const lastErrors = new Map();

  if (!dry && pending.length > 0) {
    for (let pass = 1; pass <= 3 && pending.length > 0; pass++) {
      const nextPending = [];
      let progress = 0;
      for (const file of pending) {
        const ver = file.split("_")[0];
        const name = file.replace(/^\d+_/, "").replace(/\.sql$/, "").replace(/'/g, "''");
        let content = fs.readFileSync(path.join(migrationsDir, file), "utf8");
        if (content.charCodeAt(0) === 0xfeff) content = content.slice(1);
        try {
          console.log(`  [pass ${pass}] Aplicando ${file}...`);
          await runMgmtQuery(node, content);
          await runMgmtQuery(
            node,
            `INSERT INTO supabase_migrations.schema_migrations (version, name, statements) VALUES ('${ver}', '${name}', ARRAY[]::text[]) ON CONFLICT (version) DO NOTHING;`,
          );
          appliedNow++;
          progress++;
          lastErrors.delete(file);
        } catch (err) {
          console.warn(`  [pass ${pass}] Falha em ${file}: ${err.message.slice(0, 180)}`);
          lastErrors.set(file, err.message.slice(0, 220));
          nextPending.push(file);
        }
      }
      pending = nextPending;
      if (progress === 0) break;
    }

    // Reload PostgREST schema cache
    await runMgmtQuery(node, `NOTIFY pgrst, 'reload schema';`);
    console.log(`[${node.role}] PostgREST schema cache recarregado.`);
  }

  // 3. Reapply federated support-node hardening on OFFLOAD/ARCHIVE
  if (!dry && (node.role === "OFFLOAD" || node.role === "ARCHIVE")) {
    try {
      await hardenSupportNodeViaMgmt(node);
      console.log(`[${node.role}] Hardening federado (crons=0, FKs cross-node, revoke anon/auth) reaplicado.`);
    } catch (hardErr) {
      console.warn(`[${node.role}] Aviso no hardening federado: ${hardErr.message.slice(0, 180)}`);
    }
  }

  // 4. Deploy Edge Function infotravel-connector via --use-api
  let fnStatus = "skipped";
  if (!dry && !skipFunctions) {
    const fnDir = path.join(process.cwd(), "supabase/functions/infotravel-connector");
    if (fs.existsSync(fnDir)) {
      console.log(`[${node.role}] Publicando Edge Function infotravel-connector (--use-api)...`);
      const res = spawnSync(
        "cmd",
        ["/c", "npx", "supabase", "functions", "deploy", "infotravel-connector", "--project-ref", node.ref, "--use-api", "--yes"],
        {
          env: { ...process.env, SUPABASE_ACCESS_TOKEN: node.token },
          encoding: "utf8",
          stdio: "pipe",
        },
      );
      if (res.status === 0) {
        fnStatus = "deployed";
        console.log(`[${node.role}] Edge Function infotravel-connector publicada com sucesso.`);
      } else {
        fnStatus = "error";
        hasFailure = true;
        console.error(`[${node.role}] Erro ao publicar Edge Function:`, (res.stderr || res.stdout || "").slice(0, 300));
      }
    }
  }

  // 5. Final DB health stats
  const [stats] = await runMgmtQuery(
    node,
    `SELECT
      (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public') AS table_count,
      (SELECT count(*)::int FROM supabase_migrations.schema_migrations) AS migration_count;`,
  );

  if (pending.length > 0) {
    hasFailure = true;
    console.error(`[${node.role}] Migrações pendentes após 3 passes:`);
    for (const f of pending) {
      console.error(`  - ${f}: ${lastErrors.get(f)}`);
    }
  }

  summary.push({
    role: node.role,
    ref: node.ref,
    diskAvailMb,
    appliedNow,
    totalMigrations: stats?.migration_count ?? 0,
    remaining: pending.length,
    tables: stats?.table_count ?? 0,
    functions: fnStatus,
    status: pending.length === 0 && fnStatus !== "error" ? "OK" : "PARTIAL",
  });
}

console.log("\n=== RESUMO MULTI-SUPABASE DEPLOY ===");
console.table(summary);

if (hasFailure) {
  process.exit(1);
}
