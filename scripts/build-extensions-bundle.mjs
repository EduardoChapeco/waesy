#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { transformSync } from "esbuild";

const ROOT = resolve(process.cwd());
const OUT_FILE = join(ROOT, "src", "generated", "extensions-bundle.server.ts");

const EXCLUDED_NAMES = new Set([
  "node_modules",
  ".git",
  ".chrome-session",
  "output",
  "tests",
  ".tmp",
  "dist",
  ".DS_Store",
  "Thumbs.db",
]);

function collectEntries(baseDir, currentDir = "") {
  const dirPath = join(baseDir, currentDir);
  if (!existsSync(dirPath)) return [];

  const items = readdirSync(dirPath).sort((a, b) => a.localeCompare(b));
  const entries = [];

  for (const item of items) {
    if (EXCLUDED_NAMES.has(item) || item.endsWith(".log") || item.endsWith(".tmp")) {
      continue;
    }

    const fullPath = join(dirPath, item);
    const relativePath = currentDir ? `${currentDir}/${item}` : item;
    const stat = statSync(fullPath);

    if (stat.isDirectory()) {
      entries.push(...collectEntries(baseDir, relativePath));
    } else if (stat.isFile()) {
      let content = readFileSync(fullPath);
      if (item.endsWith(".js") || item.endsWith(".mjs") || item.endsWith(".css")) {
        try {
          const minified = transformSync(content.toString("utf8"), {
            loader: item.endsWith(".css") ? "css" : "js",
            minify: true,
            charset: "utf8",
            legalComments: "none",
          }).code;
          content = Buffer.from(minified, "utf8");
        } catch {
          // Mantém conteúdo original caso algum arquivo use sintaxe não suportada
        }
      } else if (item.endsWith(".html")) {
        const minHtml = content
          .toString("utf8")
          .replace(/<!--[\s\S]*?-->/g, "")
          .replace(/>\s+</g, "><")
          .trim();
        content = Buffer.from(minHtml, "utf8");
      }
      const isExecutable = item.endsWith(".bat") || item.endsWith(".sh") || item.endsWith(".mjs");
      entries.push({
        path: relativePath,
        base64: content.toString("base64"),
        isExecutable,
      });
    }
  }

  return entries;
}

const bundles = {
  infotravel_extension: collectEntries(join(ROOT, "tools", "infotravel-extension")),
  whatsapp_extension: collectEntries(join(ROOT, "tools", "whatsapp-extension")),
  infotravel_miner: collectEntries(join(ROOT, "tools", "infotravel-miner")),
  waesy_copilot_extension: collectEntries(join(ROOT, "tools", "waesy-copilot-extension")),
};

mkdirSync(join(ROOT, "src", "generated"), { recursive: true });

const compressedBundles = Object.fromEntries(
  Object.entries(bundles).map(([key, entries]) => [
    key,
    gzipSync(Buffer.from(JSON.stringify(entries), "utf8"), { level: 9 }).toString("base64"),
  ]),
);

const banner = `// ARQUIVO GERADO AUTOMATICAMENTE POR scripts/build-extensions-bundle.mjs — NÃO EDITAR MANUALMENTE
import { gunzipSync } from "node:zlib";

export type BundledExtensionPackageType =
  | "infotravel_extension"
  | "whatsapp_extension"
  | "infotravel_miner"
  | "waesy_copilot_extension";

export interface EmbeddedExtensionFileEntry {
  path: string;
  base64: string;
  isExecutable: boolean;
}

const EMBEDDED_EXTENSION_BUNDLES_GZ: Record<BundledExtensionPackageType, string> = ${JSON.stringify(compressedBundles, null, 2)};

const _decodedCache: Partial<Record<BundledExtensionPackageType, EmbeddedExtensionFileEntry[]>> = {};

export function getEmbeddedExtensionBundle(
  type: BundledExtensionPackageType,
): EmbeddedExtensionFileEntry[] {
  const cached = _decodedCache[type];
  if (cached) return cached;
  const gzB64 = EMBEDDED_EXTENSION_BUNDLES_GZ[type];
  if (!gzB64) return [];
  const parsed = JSON.parse(gunzipSync(Buffer.from(gzB64, "base64")).toString("utf8")) as EmbeddedExtensionFileEntry[];
  _decodedCache[type] = parsed;
  return parsed;
}
`;

writeFileSync(OUT_FILE, banner, "utf-8");

const counts = Object.entries(bundles)
  .map(([k, v]) => `${k}=${v.length}`)
  .join(", ");
console.log(`[build-extensions-bundle] Gerado ${OUT_FILE} (${counts})`);
