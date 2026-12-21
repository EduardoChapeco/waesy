import { z } from "zod";

export const AD_CAMPAIGN_FORMATS = [
  "post_patrocinado",
  "banner_destaque",
  "story_patrocinado",
  "busca_topo",
  "stories_sponsor",
] as const;

export const AD_CAMPAIGN_STATUSES = [
  "active",
  "paused",
  "completed",
  "draft",
] as const;

export const AdCampaignCsvRowSchema = z.object({
  external_campaign_id: z.string().trim().max(120).optional().nullable(),
  title: z.string().trim().min(2, "Título mínimo de 2 caracteres").max(160),
  headline: z.string().trim().max(240).optional().nullable(),
  format: z.enum(AD_CAMPAIGN_FORMATS).default("post_patrocinado"),
  status: z.enum(AD_CAMPAIGN_STATUSES).default("paused"),
  target_location: z.string().trim().max(160).optional().nullable(),
  target_radius_km: z.number().min(1).max(100).optional().nullable(),
  daily_budget_cents: z.number().int().min(0).optional().nullable(),
  total_budget_cents: z.number().int().min(500, "Orçamento total mínimo R$ 5,00"),
  spent_cents: z.number().int().min(0).optional().nullable(),
  impressions_count: z.number().int().min(0).optional().nullable(),
  clicks_count: z.number().int().min(0).optional().nullable(),
  destination_url: z.string().trim().max(2000).optional().nullable(),
});

export type AdCampaignCsvRow = z.infer<typeof AdCampaignCsvRowSchema>;

/**
 * Neutralizes spreadsheet formula injection (CSV Injection / CWE-1236)
 * by prefixing cells that begin with =, +, -, @, tab, or CR.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  const needsPrefix = /^[=+\-@\t\r]/.test(raw);
  const safe = needsPrefix ? `'${raw}` : raw;
  if (/[",\n\r;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(",");
  const bodyLines = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(","));
  return [headerLine, ...bodyLines].join("\n");
}

/**
 * Parses RFC-4180-compatible CSV text (supporting quoted fields, escaped quotes,
 * and both comma and semicolon delimiters).
 */
export function parseCsvText(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const normalized = csvText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = splitCsvLines(normalized);
  if (lines.length === 0) return { headers: [], rows: [] };

  const delimiter = detectDelimiter(lines[0]);
  const headers = parseCsvLine(lines[0], delimiter).map((h) => h.trim().toLowerCase());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const values = parseCsvLine(line, delimiter);
    const record: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      const key = headers[j];
      if (!key) continue;
      record[key] = (values[j] ?? "").trim();
    }
    rows.push(record);
  }

  return { headers, rows };
}

function detectDelimiter(headerLine: string): "," | ";" {
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === ",") commas++;
    else if (!inQuotes && ch === ";") semis++;
  }
  return semis > commas ? ";" : ",";
}

function splitCsvLines(text: string): string[] {
  const lines: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === "\n" && !inQuotes) {
      lines.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

function parseCsvLine(line: string, delimiter: "," | ";"): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function parseOptionalReaisToCents(raw: string | undefined): number | null {
  if (!raw) return null;
  let cleaned = raw.replace(/[R$\s]/g, "");
  if (cleaned.includes(",") && cleaned.includes(".")) {
    // Format like 1.250,50 (BR) or 1,250.50 (US)
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (cleaned.includes(",")) {
    cleaned = cleaned.replace(",", ".");
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

function parseOptionalInt(raw: string | undefined): number | null {
  if (!raw) return null;
  const num = Number(raw.replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

export interface ParsedCampaignCsvPreview {
  valid: Array<{ rowNumber: number; data: AdCampaignCsvRow; dedupeKey: string }>;
  errors: Array<{ rowNumber: number; message: string }>;
  duplicateInFileCount: number;
}

export function buildCampaignDedupeKey(row: Pick<AdCampaignCsvRow, "external_campaign_id" | "title" | "format">): string {
  const ext = (row.external_campaign_id || "").trim().toLowerCase();
  if (ext) return `ext:${ext}`;
  const slug = row.title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return `local:${slug}:${row.format}`;
}

export function parseCampaignsCsvPreview(csvText: string): ParsedCampaignCsvPreview {
  const { rows } = parseCsvText(csvText);
  const valid: ParsedCampaignCsvPreview["valid"] = [];
  const errors: ParsedCampaignCsvPreview["errors"] = [];
  const seenKeys = new Set<string>();
  let duplicateInFileCount = 0;

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const totalBudgetCents =
      parseOptionalInt(raw.total_budget_cents || raw.orcamento_total_centavos) ??
      parseOptionalReaisToCents(raw.total_budget_reais || raw.orcamento_total) ??
      null;
    const dailyBudgetCents =
      parseOptionalInt(raw.daily_budget_cents || raw.orcamento_diario_centavos) ??
      parseOptionalReaisToCents(raw.daily_budget_reais || raw.orcamento_diario) ??
      null;
    const spentCents =
      parseOptionalInt(raw.spent_cents || raw.gasto_centavos) ??
      parseOptionalReaisToCents(raw.spent_reais || raw.gasto_real) ??
      null;

    const rawFormat = (raw.format || raw.formato || "post_patrocinado").toLowerCase();
    const rawStatus = (raw.status || "paused").toLowerCase();
    const mappedStatus =
      rawStatus === "ativo" || rawStatus === "veiculando"
        ? "active"
        : rawStatus === "pausado" || rawStatus === "pausada"
          ? "paused"
          : rawStatus === "rascunho"
            ? "draft"
            : rawStatus === "finalizado" || rawStatus === "concluido"
              ? "completed"
              : rawStatus;

    const candidate = {
      external_campaign_id: raw.external_campaign_id || raw.id_externo || null,
      title: raw.title || raw.titulo || raw.campanha || "",
      headline: raw.headline || raw.chamada || null,
      format: (AD_CAMPAIGN_FORMATS as readonly string[]).includes(rawFormat) ? rawFormat : "post_patrocinado",
      status: (AD_CAMPAIGN_STATUSES as readonly string[]).includes(mappedStatus) ? mappedStatus : "paused",
      target_location: raw.target_location || raw.localidade || null,
      target_radius_km: parseOptionalInt(raw.target_radius_km || raw.raio_km),
      daily_budget_cents: dailyBudgetCents,
      total_budget_cents: totalBudgetCents ?? 0,
      spent_cents: spentCents,
      impressions_count: parseOptionalInt(raw.impressions_count || raw.impressoes),
      clicks_count: parseOptionalInt(raw.clicks_count || raw.cliques),
      destination_url: raw.destination_url || raw.url_destino || null,
    };

    const parsed = AdCampaignCsvRowSchema.safeParse(candidate);
    if (!parsed.success) {
      errors.push({
        rowNumber,
        message: parsed.error.issues.map((i) => i.message).join("; "),
      });
      return;
    }

    const dedupeKey = buildCampaignDedupeKey(parsed.data);
    if (seenKeys.has(dedupeKey)) {
      duplicateInFileCount++;
      return;
    }
    seenKeys.add(dedupeKey);
    valid.push({ rowNumber, data: parsed.data, dedupeKey });
  });

  return { valid, errors, duplicateInFileCount };
}

export function formatCampaignsToCsv(
  campaigns: Array<{
    id: string;
    external_campaign_id?: string | null;
    platform?: string | null;
    title: string;
    headline?: string;
    format: string;
    status: string;
    target_location: string | null;
    target_radius_km: number | null;
    daily_budget_cents: number | null;
    total_budget_cents: number;
    spent_cents: number | null;
    impressions_count: number;
    clicks_count: number;
    leads_count?: number;
    revenue_cents?: number;
    destination_url?: string | null;
    created_at: string;
  }>,
): string {
  const headers = [
    "id",
    "external_campaign_id",
    "platform",
    "title",
    "headline",
    "format",
    "status",
    "target_location",
    "target_radius_km",
    "daily_budget_cents",
    "total_budget_cents",
    "spent_cents",
    "impressions_count",
    "clicks_count",
    "leads_count",
    "revenue_cents",
    "destination_url",
    "created_at",
  ];

  const rows = campaigns.map((c) => [
    c.id,
    c.external_campaign_id ?? "",
    c.platform ?? "waesy_local",
    c.title,
    c.headline ?? "",
    c.format,
    c.status,
    c.target_location ?? "",
    c.target_radius_km ?? "",
    c.daily_budget_cents ?? "",
    c.total_budget_cents,
    c.spent_cents ?? "",
    c.impressions_count,
    c.clicks_count,
    c.leads_count ?? 0,
    c.revenue_cents ?? 0,
    c.destination_url ?? "",
    c.created_at,
  ]);

  return buildCsvDocument(headers, rows);
}

export function formatUtmLinksToCsv(
  links: Array<{
    id: string;
    label: string;
    targetPath: string;
    source: string;
    medium: string;
    campaign: string;
    content?: string | null;
    trackingUrl: string;
    createdAt: string;
  }>,
): string {
  const headers = [
    "id",
    "label",
    "target_path",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "tracking_url",
    "created_at",
  ];
  const rows = links.map((l) => [
    l.id,
    l.label,
    l.targetPath,
    l.source,
    l.medium,
    l.campaign,
    l.content ?? "",
    l.trackingUrl,
    l.createdAt,
  ]);
  return buildCsvDocument(headers, rows);
}

export function triggerTextDownload(filename: string, content: string, mimeType = "text/csv;charset=utf-8"): void {
  const blob = new Blob([mimeType.startsWith("text/csv") ? `\uFEFF${content}` : content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
