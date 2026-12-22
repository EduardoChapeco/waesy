import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Link } from "@tanstack/react-router";
import {
  Copy,
  Check,
  ChalkboardTeacher,
  Code as CodeIcon,
  Info,
  Warning,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { normalizeInternalReturnPath } from "@/lib/return-path";
import {
  INTERNAL_ROUTE_MARKDOWN_REGEX,
  validateInternalRoute,
} from "@/lib/ai/route-validator";
import { ArtifactChart } from "@/components/chat/artifacts/ArtifactChart";
import {
  InlineInteractiveMapBlock,
  VisualBentoGridBlock,
  PlaceSpotlightBlock,
  InlineKpiDashboardBlock,
  ComparisonMatrixBlock,
  MediaGalleryBlock,
  TravelGenuiArtifactRenderer,
} from "@/components/chat/visual-blocks";

const ALLOWED_VISUAL_FENCE_TYPES = new Set([
  "interactive_map",
  "visual_bento_grid",
  "place_spotlight",
  "kpi_dashboard",
  "inline_chart",
  "comparison_matrix",
  "media_gallery",
  "travel_genui_artifact",
  "table",
  "summary_card",
]);

export function parseSafeVisualFenceBlock(
  rawJson: string,
): { type: string; data: Record<string, any> } | null {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const type = String((parsed as any).type || "").trim();
    if (!ALLOWED_VISUAL_FENCE_TYPES.has(type)) return null;
    const data = (parsed as any).data;
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    // Validação estrutural mínima por tipo de bloco visual (anti-bloco quebrado)
    if (type === "kpi_dashboard" && !Array.isArray((data as any).kpis) && !(data as any).title) return null;
    if (type === "interactive_map" && !Array.isArray((data as any).places) && !Array.isArray((data as any).markers)) return null;
    if (type === "table" && !Array.isArray((data as any).columns) && !Array.isArray((data as any).headers)) return null;
    if (type === "comparison_matrix" && !Array.isArray((data as any).rows) && !Array.isArray((data as any).items)) return null;
    if (type === "media_gallery" && !Array.isArray((data as any).items) && !Array.isArray((data as any).images)) return null;
    return { type, data };
  } catch {
    return null;
  }
}

export function isValidWaesyInternalRoute(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.includes("..") || /[\s<>"'`\\]/.test(trimmed)) {
    return null;
  }
  const safePath = normalizeInternalReturnPath(trimmed, "");
  if (!safePath) return null;
  return validateInternalRoute(safePath);
}

interface CopilotMessageRendererProps {
  content: string;
  isUser?: boolean;
  className?: string;
  openInternalLinksInNewTab?: boolean;
}

/**
 * Pre-processa texto para suportar recursos visuais solicitados sem injetar HTML cru
 * que seria escapado pelo ReactMarkdown sem rehypeRaw.
 */
function preprocessMarkdown(text: string): string {
  if (!text) return "";

  let processed = text;

  // Normaliza ==destaque== para negrito semântico e ~texto~/++texto++ para itálico legível
  processed = processed.replace(/==([^=\n]+)==/g, "**$1**");
  processed = processed.replace(/(?<!\w)\+\+([^\+\n]+)\+\+(?!\w)/g, "*$1*");
  processed = processed.replace(/(?<!\w)~([^~\n]+)~(?!~)(?!\w)/g, "*$1*");

  // Linkifica rotas internas Waesy fora de blocos de código ou links markdown existentes
  const segments = processed.split(/(```[\s\S]*?```|`[^`\n]+`|\[[^\]]+\]\([^)]+\))/g);
  processed = segments
    .map((segment, idx) => {
      if (idx % 2 === 1) return segment;
      return segment.replace(
        INTERNAL_ROUTE_MARKDOWN_REGEX,
        (full, lead, routePath) => {
          const valid = isValidWaesyInternalRoute(routePath);
          return valid ? `${lead}[${valid}](${valid})` : full;
        },
      );
    })
    .join("");

  return processed;
}

type MarkdownSegment =
  | { kind: "markdown"; content: string }
  | { kind: "table"; headers: string[]; rows: string[][] };

function splitMarkdownWithTables(raw: string): MarkdownSegment[] {
  const lines = raw.split(/\r?\n/);
  const segments: MarkdownSegment[] = [];
  let mdBuffer: string[] = [];
  let i = 0;

  const flushMd = () => {
    const joined = mdBuffer.join("\n").trim();
    if (joined) segments.push({ kind: "markdown", content: joined });
    mdBuffer = [];
  };

  const parsePipeRow = (line: string): string[] =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());

  const isSeparatorRow = (line: string): boolean =>
    /^\|?[\s:-]+(?:\|[\s:-]+)+\|?$/.test(line.trim());

  let insideFence = false;
  while (i < lines.length) {
    const cur = lines[i];
    if (cur.trim().startsWith("```")) {
      insideFence = !insideFence;
      mdBuffer.push(cur);
      i++;
      continue;
    }
    if (
      !insideFence &&
      cur.includes("|") &&
      i + 1 < lines.length &&
      isSeparatorRow(lines[i + 1])
    ) {
      const headers = parsePipeRow(cur);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(parsePipeRow(lines[i]));
        i++;
      }
      if (headers.length > 0 && rows.length > 0) {
        flushMd();
        segments.push({ kind: "table", headers, rows });
        continue;
      }
    }
    mdBuffer.push(cur);
    i++;
  }
  flushMd();
  return segments;
}

/**
 * Componente de Lousa Interativa (Quadro Negro / Whiteboard Digital)
 * Permite que a IA desenhe tabelas de raciocínio, esquemas e tópicos em formato de lousa
 */
function BlackboardBlock({ code, title }: { code: string; title?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-3 rounded-2xl border border-border bg-surface-card text-foreground overflow-hidden font-sans">
      <div className="flex items-center justify-between px-4 py-2 bg-surface-subtle border-b border-border text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <div className="size-6 rounded-lg bg-surface-raised text-foreground flex items-center justify-center border border-border">
            <ChalkboardTeacher className="size-3.5" weight="bold" />
          </div>
          <span className="font-semibold text-2xs tracking-wide uppercase text-muted-foreground">
            {title || "Quadro de Raciocínio"}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-2 px-3 min-h-11 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          title="Copiar conteúdo"
        >
          {copied ? (
            <>
              <Check className="size-3.5 text-success" />
              <span className="text-success">Copiado</span>
            </>
          ) : (
            <>
              <Copy className="size-3.5" />
              <span>Copiar</span>
            </>
          )}
        </button>
      </div>

      <div className="p-4 overflow-x-auto scroll-area-carousel text-xs sm:text-sm font-mono leading-relaxed space-y-2 text-foreground">
        <pre className="whitespace-pre-wrap font-mono text-xs sm:text-sm text-foreground">
          {code}
        </pre>
      </div>
    </div>
  );
}

/**
 * Bloco de Código Estilizado com Botão de Cópia
 */
function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-3 rounded-2xl border border-border bg-surface-card overflow-hidden text-xs font-mono">
      <div className="flex items-center justify-between px-4 py-1 bg-surface-subtle border-b border-border text-2xs text-muted-foreground">
        <div className="flex items-center gap-2 font-semibold uppercase tracking-wider">
          <CodeIcon className="size-3.5 text-muted-foreground" />
          <span>{language || "código"}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-2 px-2 min-h-11 text-muted-foreground hover:text-foreground transition-colors rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
          <span>{copied ? "Copiado" : "Copiar"}</span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto scroll-area-carousel leading-relaxed text-foreground font-mono text-2xs sm:text-xs">
        {code}
      </pre>
    </div>
  );
}

export function CopilotMessageRenderer({
  content,
  isUser = false,
  className,
  openInternalLinksInNewTab = false,
}: CopilotMessageRendererProps) {
  if (isUser) {
    return (
      <div className={cn("text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words", className)}>
        {content}
      </div>
    );
  }

  const sanitizedContent = preprocessMarkdown(content);
  const segments = splitMarkdownWithTables(sanitizedContent);

  const markdownComponents = {
    // Parágrafo com entrelinha ergonômica
    p: ({ children }: { children?: React.ReactNode }) => (
      <p className="my-2 leading-relaxed text-foreground/95 break-words">
        {children}
      </p>
    ),
    strong: ({ children }: { children?: React.ReactNode }) => (
      <strong className="font-bold text-foreground">{children}</strong>
    ),
    em: ({ children }: { children?: React.ReactNode }) => (
      <em className="italic text-foreground/90 font-medium">{children}</em>
    ),
    h1: ({ children }: { children?: React.ReactNode }) => (
      <h1 className="text-base sm:text-lg font-extrabold text-foreground mt-3 mb-2 tracking-tight border-b border-border/40 pb-1">
        {children}
      </h1>
    ),
    h2: ({ children }: { children?: React.ReactNode }) => (
      <h2 className="text-sm sm:text-base font-bold text-foreground mt-3 mb-1 tracking-tight">
        {children}
      </h2>
    ),
    h3: ({ children }: { children?: React.ReactNode }) => (
      <h3 className="text-xs sm:text-sm font-bold text-primary mt-2 mb-1">
        {children}
      </h3>
    ),
    ul: ({ children }: { children?: React.ReactNode }) => (
      <ul className="my-2 ml-4 list-disc space-y-1 text-foreground/90 marker:text-primary">
        {children}
      </ul>
    ),
    ol: ({ children }: { children?: React.ReactNode }) => (
      <ol className="my-2 ml-4 list-decimal space-y-1 text-foreground/90 marker:text-primary font-medium">
        {children}
      </ol>
    ),
    li: ({ children }: { children?: React.ReactNode }) => (
      <li className="leading-relaxed pl-1 text-foreground/90">{children}</li>
    ),
    blockquote: ({ children }: { children?: React.ReactNode }) => (
      <blockquote className="my-2 pl-4 py-2 border-l-2 border-primary bg-primary/5 rounded-r-lg text-foreground/90 italic text-xs leading-relaxed">
        {children}
      </blockquote>
    ),
    a: ({ href, children }: { href?: string; children?: React.ReactNode }) => {
      const internalRoute = isValidWaesyInternalRoute(href);
      if (internalRoute) {
        return (
          <Link
            to={internalRoute as any}
            target={openInternalLinksInNewTab ? "_blank" : undefined}
            rel={openInternalLinksInNewTab ? "noopener noreferrer" : undefined}
            className="text-primary font-medium underline underline-offset-2 hover:text-primary/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded inline-flex items-center min-h-11 sm:min-h-0"
          >
            {children}
          </Link>
        );
      }
      const isHttp = href?.startsWith("https://") || href?.startsWith("http://");
      return (
        <a
          href={isHttp ? href : "#"}
          target={isHttp ? "_blank" : undefined}
          rel={isHttp ? "noopener noreferrer" : undefined}
          className="text-primary font-medium underline underline-offset-2 hover:text-primary/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded inline-flex items-center min-h-11 sm:min-h-0"
        >
          {children}
        </a>
      );
    },
    code: ({ className: codeClassName, children }: { className?: string; children?: React.ReactNode }) => {
      const match = /language-([\w-]+)/.exec(codeClassName || "");
      const language = match ? match[1].toLowerCase() : "";
      const rawText = String(children).replace(/\n$/, "");

      if (language === "waesy-visual" || language === "visual") {
        const visualBlock = parseSafeVisualFenceBlock(rawText);
        if (visualBlock) {
          switch (visualBlock.type) {
            case "interactive_map":
              return <InlineInteractiveMapBlock data={visualBlock.data as any} />;
            case "visual_bento_grid":
              return <VisualBentoGridBlock data={visualBlock.data as any} />;
            case "place_spotlight":
              return <PlaceSpotlightBlock data={visualBlock.data as any} />;
            case "kpi_dashboard":
              return <InlineKpiDashboardBlock data={visualBlock.data as any} />;
            case "inline_chart":
              return (
                <ArtifactChart
                  title={String(visualBlock.data.title || "Grafico")}
                  subtitle={visualBlock.data.subtitle ? String(visualBlock.data.subtitle) : undefined}
                  chartType={visualBlock.data.chartType || "bar"}
                  data={Array.isArray(visualBlock.data.data) ? visualBlock.data.data : []}
                  xKey={visualBlock.data.xKey}
                  yKey={visualBlock.data.yKey}
                />
              );
            case "comparison_matrix":
              return <ComparisonMatrixBlock data={visualBlock.data as any} />;
            case "media_gallery":
              return <MediaGalleryBlock data={visualBlock.data as any} />;
            case "travel_genui_artifact":
              if (!Array.isArray((visualBlock.data as any)?.blocks)) break;
              return <TravelGenuiArtifactRenderer artifact={visualBlock.data as any} />;
            default:
              break;
          }
        }
      }
      if (language === "lousa" || language === "quadro" || language === "chalkboard" || language === "board") {
        return <BlackboardBlock code={rawText} title="Quadro de Raciocínio & Ideias" />;
      }
      if (codeClassName && match) {
        return <CodeBlock code={rawText} language={language} />;
      }
      const inlineRoute = isValidWaesyInternalRoute(rawText.trim());
      if (inlineRoute) {
        return (
          <Link
            to={inlineRoute as any}
            target={openInternalLinksInNewTab ? "_blank" : undefined}
            rel={openInternalLinksInNewTab ? "noopener noreferrer" : undefined}
            className="px-2 py-1 rounded-md bg-primary/10 font-mono text-2xs sm:text-xs text-primary font-semibold hover:bg-primary/15 transition-colors underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring inline-flex items-center min-h-11 sm:min-h-0"
          >
            {rawText.trim()}
          </Link>
        );
      }
      return (
        <code className="px-2 py-1 rounded bg-muted font-mono text-2xs sm:text-xs text-primary font-semibold border border-border/40">
          {children}
        </code>
      );
    },
  };

  return (
    <div
      className={cn(
        "copilot-rich-renderer text-xs sm:text-sm leading-relaxed text-foreground break-words space-y-2",
        className,
      )}
    >
      {segments.map((seg, idx) =>
        seg.kind === "table" ? (
          <div key={`tbl-${idx}`} className="my-3 overflow-x-auto scroll-area-carousel rounded-lg border border-border/60 bg-card">
            <table className="w-full border-collapse text-xs">
              <thead className="border-b border-border bg-muted/40 text-foreground font-semibold">
                <tr>
                  {seg.headers.map((h, hi) => (
                    <th key={hi} className="p-3 text-left font-semibold text-foreground whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 text-foreground">
                {seg.rows.map((row, ri) => (
                  <tr key={ri} className="hover:bg-muted/20 transition-colors">
                    {seg.headers.map((_, ci) => (
                      <td key={ci} className="p-3 text-left text-muted-foreground whitespace-nowrap">
                        {row[ci] ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ReactMarkdown key={`md-${idx}`} components={markdownComponents}>
            {seg.content}
          </ReactMarkdown>
        ),
      )}
    </div>
  );
}
