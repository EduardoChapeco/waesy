import fs from "node:fs";
import path from "node:path";

const ledgerPath = path.resolve("docs/audits/FORENSIC-180-MICROPHASES-LEDGER-B1.md");
const content = fs.readFileSync(ledgerPath, "utf8");

const ALLOWED_STATUSES = [
  "VALIDADO EM B1",
  "PARCIAL",
  "AUSENTE",
  "QUEBRADO",
  "INTEGRADO NÃO VALIDADO",
  "NÃO EXECUTADO",
  "EVIDÊNCIA INVÁLIDA/DESATUALIZADA",
  "BLOQUEADO EXTERNO",
  "NÃO APLICÁVEL COMPROVADO",
];

const expectedIds = [
  ...Array.from({ length: 120 }, (_, i) => `MF${String(i + 1).padStart(3, "0")}`),
  ...Array.from({ length: 60 }, (_, i) => `CF${String(i + 1).padStart(3, "0")}`),
];

const rows = [];
const seen = new Set();
const duplicates = [];

for (const line of content.split(/\r?\n/)) {
  const m = line.match(/^\|\s*((?:MF|CF)\d{3})\s*\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|/);
  if (!m) continue;
  const [, id, onda, requisito, statusRaw, evidencia, gap] = m;
  const status = statusRaw.trim().replace(/`/g, "");
  if (seen.has(id)) duplicates.push(id);
  seen.add(id);
  rows.push({
    id,
    onda: onda.trim(),
    requisito: requisito.trim(),
    status,
    evidencia: evidencia.trim(),
    gap: gap.trim(),
  });
}

const missing = expectedIds.filter((id) => !seen.has(id));
const unexpected = [...seen].filter((id) => !expectedIds.includes(id));
const invalidStatus = rows.filter((r) => !ALLOWED_STATUSES.includes(r.status));
const missingEvidence = rows.filter(
  (r) => r.status === "VALIDADO EM B1" && (!r.evidencia || r.evidencia === "-"),
);

const counts = Object.fromEntries(ALLOWED_STATUSES.map((s) => [s, { mf: 0, cf: 0, total: 0 }]));
for (const r of rows) {
  if (!counts[r.status]) continue;
  if (r.id.startsWith("MF")) counts[r.id ? r.status : r.status].mf += 1;
  else counts[r.status].cf += 1;
  counts[r.status].total += 1;
}

const mfSum = Object.values(counts).reduce((a, b) => a + b.mf, 0);
const cfSum = Object.values(counts).reduce((a, b) => a + b.cf, 0);
const totalSum = mfSum + cfSum;

console.log("=== WAESY 180-MICROPHASE LEDGER VALIDATOR ===");
console.log(`Rows parsed: ${rows.length} | Unique IDs: ${seen.size} | MF: ${mfSum} | CF: ${cfSum}`);
console.log(`Duplicates: ${duplicates.length} | Missing: ${missing.length} | Unexpected: ${unexpected.length}`);
console.log(`Invalid status: ${invalidStatus.length} | Validated w/o evidence: ${missingEvidence.length}`);
console.log("\nQuadro A (Counts):");
for (const s of ALLOWED_STATUSES) {
  const c = counts[s];
  console.log(`  ${s}: MF=${c.mf} | CF=${c.cf} | Total=${c.total}`);
}
console.log(`  TOTAL: MF=${mfSum} | CF=${cfSum} | Total=${totalSum}`);

if (
  missing.length > 0 ||
  duplicates.length > 0 ||
  unexpected.length > 0 ||
  invalidStatus.length > 0 ||
  missingEvidence.length > 0 ||
  mfSum !== 120 ||
  cfSum !== 60 ||
  totalSum !== 180
) {
  console.error("\nFAIL: Ledger consistency check failed.");
  if (missing.length) console.error("Missing:", missing);
  if (duplicates.length) console.error("Duplicates:", duplicates);
  if (unexpected.length) console.error("Unexpected:", unexpected);
  if (invalidStatus.length) console.error("Invalid status:", invalidStatus);
  if (missingEvidence.length) console.error("Missing evidence:", missingEvidence);
  process.exit(1);
}

console.log("\nPASS: 180/180 unique IDs, mutually exclusive valid statuses, exact totals.");
