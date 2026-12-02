#!/usr/bin/env node
/**
 * env-vault.mjs — Encapsulamento Zero-Trust da Topologia Multi-Supabase & Cloudflare Pages.
 *
 * Modos:
 *  1. `manifest`: Gera/atualiza `docs/ops/multi-supabase-env-manifest.json` (versionável no GitHub)
 *     com 100% do inventário de variáveis, refs/URLs dos 3 Supabases (`PRIMARY`, `OFFLOAD`, `ARCHIVE`),
 *     chaves públicas verificadas (`role === "anon"` no JWT) e metadados de bootstrap — ZERO segredos privados.
 *  2. `seal`: Encapsula `.env.secrets`, `.env`, `.env.local`, `.env.production` e `wrangler.toml` em
 *     um envelope criptografado AES-256-GCM + scrypt (`.env.vault.enc`, gitignored) protegido por
 *     `$env:WAESY_VAULT_PASSPHRASE` para transporte seguro entre máquinas.
 *  3. `unseal`: Desencapsula `.env.vault.enc` usando `$env:WAESY_VAULT_PASSPHRASE`, restaurando
 *     todos os arquivos `.env*` e `wrangler.toml` localmente.
 *
 * Uso:
 *   node scripts/ops/env-vault.mjs manifest
 *   $env:WAESY_VAULT_PASSPHRASE="..."; node scripts/ops/env-vault.mjs seal [--out=.env.vault.enc]
 *   $env:WAESY_VAULT_PASSPHRASE="..."; node scripts/ops/env-vault.mjs unseal [--in=.env.vault.enc]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const cmd = (process.argv[2] || "manifest").trim().toLowerCase();
const cwd = process.cwd();

function parseEnvFile(filePath) {
  const map = {};
  if (!fs.existsSync(filePath)) return map;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const m = trimmed.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    map[m[1].trim()] = v;
  }
  return map;
}

/** Garante mecanicamente que apenas chaves JWT públicas (`role === "anon"`) entrem no manifesto versionado. */
function verifyPublicAnonJwt(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (payload && payload.role === "anon" && payload.iss === "supabase") {
      return token;
    }
  } catch {
    return null;
  }
  return null;
}

if (cmd === "manifest") {
  const secrets = parseEnvFile(path.join(cwd, ".env.secrets"));
  const primaryRef = secrets.SUPABASE_PRIMARY_REF || secrets.SUPABASE_PROJECT_REF || "wlxapubsesiwtxzbuygt";
  const offloadRef = secrets.SUPABASE_OFFLOAD_REF || "vnmqummmgvgyazglnoav";
  const archiveRef = secrets.SUPABASE_ARCHIVE_REF || "jfuebqmltksyznovhlwa";

  const migrationsDir = path.join(cwd, "supabase/migrations");
  const totalMigrations = fs.existsSync(migrationsDir)
    ? fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).length
    : 0;

  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    project: "usewaesy",
    siteUrl: secrets.VITE_SITE_URL || "https://waesy.com.br",
    pagesUrl: "https://usewaesy.pages.dev",
    topology: {
      mode: secrets.SUPABASE_TOPOLOGY_MODE || "auto",
      routeMining: secrets.SUPABASE_ROUTE_MINING || "0",
      archiveEnabled: secrets.SUPABASE_ARCHIVE_ENABLED || "0",
      totalLocalMigrations: totalMigrations,
    },
    supabaseNodes: {
      PRIMARY: {
        ref: primaryRef,
        url: `https://${primaryRef}.supabase.co`,
        role: "Auth, Multi-Tenant Core, CRM, Turismo, Catálogo, Atendimento/WhatsApp, Contratos, Financeiro, Storage",
        anonKeyPublic: verifyPublicAnonJwt(secrets.SUPABASE_PRIMARY_ANON_KEY || secrets.SUPABASE_ANON_KEY),
        requiredSecretKeys: [
          "SUPABASE_PRIMARY_SERVICE_ROLE_KEY",
          "SUPABASE_PRIMARY_ACCESS_TOKEN",
          "SUPABASE_PRIMARY_DB_PASSWORD",
        ],
      },
      OFFLOAD: {
        ref: offloadRef,
        url: `https://${offloadRef}.supabase.co`,
        role: "Append-only Offload (24 tabelas de logs, telemetria, auditoria e filas auxiliares; 0 joins cross-node)",
        anonKeyPublic: verifyPublicAnonJwt(secrets.SUPABASE_OFFLOAD_ANON_KEY),
        requiredSecretKeys: [
          "SUPABASE_OFFLOAD_SERVICE_ROLE_KEY",
          "SUPABASE_OFFLOAD_ACCESS_TOKEN",
          "SUPABASE_OFFLOAD_DB_PASSWORD",
        ],
      },
      ARCHIVE: {
        ref: archiveRef,
        url: `https://${archiveRef}.supabase.co`,
        role: "Apoio/Arquivo histórico opcional (fora do caminho crítico quando SUPABASE_ARCHIVE_ENABLED=0)",
        anonKeyPublic: verifyPublicAnonJwt(secrets.SUPABASE_ARCHIVE_ANON_KEY),
        requiredSecretKeys: [
          "SUPABASE_ARCHIVE_SERVICE_ROLE_KEY",
          "SUPABASE_ARCHIVE_ACCESS_TOKEN",
          "SUPABASE_ARCHIVE_DB_PASSWORD",
        ],
      },
    },
    cloudflarePagesSecretsInventory: [
      "DATABASE_URL",
      "DB_PASSWORD",
      "EVOLUTION_API_KEY",
      "EVOLUTION_API_URL",
      "JWT_SECRET",
      "PROJECT_REF",
      "SUPABASE_ACCESS_TOKEN",
      "SUPABASE_ANON_KEY",
      "SUPABASE_DB_PASSWORD",
      "SUPABASE_DB_URL",
      "SUPABASE_OFFLOAD_SERVICE_ROLE_KEY",
      "SUPABASE_OFFLOAD_URL",
      "SUPABASE_PROJECT_REF",
      "SUPABASE_ROUTE_MINING",
      "SUPABASE_SERVICE_ROLE_KEY",
      "SUPABASE_TOPOLOGY_MODE",
      "SUPABASE_URL",
      "VAULT_MASTER_KEY",
      "VITE_SITE_URL",
      "VITE_SUPABASE_ANON_KEY",
      "VITE_SUPABASE_PUBLISHABLE_KEY",
      "VITE_SUPABASE_URL",
    ],
    recoveryCommands: {
      fromSupabasePats: "node scripts/ops/sync-topology-secrets.mjs --set-primary-runtime",
      fromEncryptedLocalVault: "node scripts/ops/env-vault.mjs unseal --in=.env.vault.enc",
      pushCloudflareSecrets: "node scripts/ops/push-cloudflare-secrets.mjs --project=usewaesy",
      deployAllSupabases: "node scripts/ops/deploy-all-supabases.mjs",
    },
  };

  const outPath = path.join(cwd, "docs/ops/multi-supabase-env-manifest.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`Manifesto Multi-Supabase Zero-Trust gerado em: ${outPath}`);
  process.exit(0);
}

const VAULT_FILES = [".env.secrets", ".env", ".env.local", ".env.production", "wrangler.toml"];

if (cmd === "seal") {
  const pass = process.env.WAESY_VAULT_PASSPHRASE || "";
  if (pass.length < 12) {
    console.error("Defina WAESY_VAULT_PASSPHRASE com no minimo 12 caracteres para selar o cofre.");
    process.exit(1);
  }
  const outArg = process.argv.find((a) => a.startsWith("--out="));
  const outPath = path.resolve(cwd, outArg ? outArg.split("=")[1] : ".env.vault.enc");

  const filesPayload = {};
  for (const rel of VAULT_FILES) {
    const abs = path.join(cwd, rel);
    if (fs.existsSync(abs)) {
      filesPayload[rel] = fs.readFileSync(abs, "utf8");
    }
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(pass, salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = JSON.stringify({ version: 1, sealedAt: new Date().toISOString(), files: filesPayload });
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope = {
    format: "waesy-env-vault-v1",
    kdf: "scrypt-N16384-r8-p1",
    cipher: "aes-256-gcm",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
    fileList: Object.keys(filesPayload),
  };
  fs.writeFileSync(outPath, `${JSON.stringify(envelope, null, 2)}\n`, { mode: 0o600 });
  console.log(`Cofre criptografado gerado (${Object.keys(filesPayload).length} arquivos): ${outPath}`);
  process.exit(0);
}

if (cmd === "unseal") {
  const pass = process.env.WAESY_VAULT_PASSPHRASE || "";
  if (pass.length < 12) {
    console.error("Defina WAESY_VAULT_PASSPHRASE para abrir o cofre.");
    process.exit(1);
  }
  const inArg = process.argv.find((a) => a.startsWith("--in="));
  const inPath = path.resolve(cwd, inArg ? inArg.split("=")[1] : ".env.vault.enc");
  if (!fs.existsSync(inPath)) {
    console.error(`Arquivo de cofre nao encontrado: ${inPath}`);
    process.exit(1);
  }
  const envData = JSON.parse(fs.readFileSync(inPath, "utf8"));
  const salt = Buffer.from(envData.salt, "base64");
  const iv = Buffer.from(envData.iv, "base64");
  const tag = Buffer.from(envData.tag, "base64");
  const ciphertext = Buffer.from(envData.ciphertext, "base64");
  const key = crypto.scryptSync(pass, salt, 32, { N: 16384, r: 8, p: 1 });
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  const parsed = JSON.parse(decrypted);
  const restored = [];
  for (const [rel, content] of Object.entries(parsed.files || {})) {
    if (!VAULT_FILES.includes(rel)) continue;
    fs.writeFileSync(path.join(cwd, rel), String(content), { mode: 0o600 });
    restored.push(rel);
  }
  console.log(`Cofre desencapsulado com sucesso (${restored.length} arquivos): ${restored.join(", ")}`);
  process.exit(0);
}

console.error(`Comando invalido: ${cmd}. Use manifest | seal | unseal.`);
process.exit(1);
