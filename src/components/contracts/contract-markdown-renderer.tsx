import React from "react";
import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";
import { sanitizeRichDocumentHtml } from "@/lib/sanitize";

export interface ContractMarkdownRendererProps {
  content: string;
  className?: string;
}

type MarkdownBlock =
  | { type: "markdown"; content: string }
  | {
      type: "table";
      headers: string[];
      alignments: Array<"left" | "center" | "right">;
      rows: string[][];
    };

function isTableRowLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length >= 2;
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!isTableRowLine(trimmed)) return false;
  const cells = splitTableCells(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function parseAlignment(sepCell: string): "left" | "center" | "right" {
  const t = sepCell.trim();
  if (t.startsWith(":") && t.endsWith(":")) return "center";
  if (t.endsWith(":")) return "right";
  return "left";
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.slice(1, -1);
  return inner.split("|").map((cell) => cell.trim());
}

export function splitMarkdownAndTables(content: string): MarkdownBlock[] {
  if (!content) return [];
  const lines = content.split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let mdBuffer: string[] = [];

  const flushMarkdown = () => {
    const text = mdBuffer.join("\n").trim();
    if (text) {
      blocks.push({ type: "markdown", content: text });
    }
    mdBuffer = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const nextLine = lines[i + 1] ?? "";

    if (isTableRowLine(line) && isTableSeparatorLine(nextLine)) {
      flushMarkdown();
      const headers = splitTableCells(line);
      const alignments = splitTableCells(nextLine).map(parseAlignment);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isTableRowLine(lines[i] ?? "")) {
        const parsedRow = splitTableCells(lines[i] ?? "");
        const paddedRow = headers.map((_, colIdx) => parsedRow[colIdx] ?? "");
        rows.push(paddedRow);
        i++;
      }
      blocks.push({ type: "table", headers, alignments, rows });
      continue;
    }

    mdBuffer.push(line);
    i++;
  }

  flushMarkdown();
  return blocks;
}

const ALIGN_CLASS: Record<"left" | "center" | "right", string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

function computeProportionalColumnWidths(headers: string[], rows: string[][]): number[] {
  const colCount = Math.max(1, headers.length);
  const weights = headers.map((h, colIdx) => {
    const hLen = h.trim().length;
    const maxCellLen = rows.reduce((max, row) => Math.max(max, (row[colIdx] || "").trim().length), 0);
    const effective = Math.max(hLen, Math.min(maxCellLen, 48));
    if (effective <= 4) return 8;
    if (effective <= 10) return 14;
    return Math.min(44, Math.max(16, effective));
  });
  const total = weights.reduce((acc, w) => acc + w, 0) || colCount;
  return weights.map((w) => Math.round((w / total) * 1000) / 10);
}

export function ContractMarkdownRenderer({ content, className }: ContractMarkdownRendererProps) {
  const isRichHtml = React.useMemo(
    () =>
      /<(p|h1|h2|h3|h4|h5|h6|ul|ol|li|table|thead|tbody|tr|td|th|blockquote|div|hr|pre|strong|em|span|br|img|a)\b/i.test(
        (content || "").trim(),
      ),
    [content],
  );

  const blocks = React.useMemo(() => (isRichHtml ? [] : splitMarkdownAndTables(content || "")), [content, isRichHtml]);

  if (isRichHtml) {
    const safeHtml = sanitizeRichDocumentHtml(content || "");
    if (!safeHtml.trim()) return null;
    return (
      <div
        className={cn("waesy-doc-editor prose prose-sm dark:prose-invert max-w-none space-y-3", className)}
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    );
  }

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className={cn("space-y-4", className)}>
      {blocks.map((block, idx) => {
        if (block.type === "table") {
          const colWidths = computeProportionalColumnWidths(block.headers, block.rows);
          return (
            <div
              key={`tbl-${idx}`}
              className="my-3 w-full rounded-lg border border-border bg-background overflow-hidden"
            >
              <table className="w-full table-fixed border-collapse text-xs">
                <colgroup>
                  {colWidths.map((w, cIdx) => (
                    <col key={`col-${cIdx}`} style={{ width: `${w}%` }} />
                  ))}
                </colgroup>
                <thead>
                  <tr className="bg-muted/60 border-b border-border">
                    {block.headers.map((header, hIdx) => (
                      <th
                        key={`th-${hIdx}`}
                        className={cn(
                          "px-3 py-2 font-bold text-foreground align-top break-words [overflow-wrap:anywhere]",
                          ALIGN_CLASS[block.alignments[hIdx] || "left"],
                        )}
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {block.rows.map((row, rIdx) => (
                    <tr key={`tr-${rIdx}`} className="hover:bg-muted/30 transition-colors">
                      {row.map((cell, cIdx) => (
                        <td
                          key={`td-${rIdx}-${cIdx}`}
                          className={cn(
                            "px-3 py-2 text-foreground/90 align-top break-words [overflow-wrap:anywhere]",
                            ALIGN_CLASS[block.alignments[cIdx] || "left"],
                          )}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return (
          <div key={`md-${idx}`} className="prose prose-sm dark:prose-invert max-w-none">
            <ReactMarkdown>{block.content}</ReactMarkdown>
          </div>
        );
      })}
    </div>
  );
}
