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
 * Pre-processa texto para suportar recursos visuais solicitados:
 * - Marca-texto: ==destaque== -> <mark>destaque</mark>
 * - Sublinhado: ~sublinhado~ ou <u>sublinhado</u> ou ++sublinhado++ -> <u>sublinhado</u>
 * - Lousa / Quadro interativo: blocos :::lousa ... ::: ou ```lousa ... ```
 */
function preprocessMarkdown(text: string): string {
  if (!text) return "";

  let processed = text;

  // Normaliza marca-texto: ==palavra== -> <mark class="copilot-highlight">palavra</mark>
  processed = processed.replace(/==([^=\n]+)==/g, '<mark class="copilot-highlight">$1</mark>');

  // Normaliza sublinhado: ~palavra~ ou ++palavra++ -> <u class="copilot-underline">$1</u>
  processed = processed.replace(/(?<!\w)\+\+([^\+\n]+)\+\+(?!\w)/g, '<u class="copilot-underline">$1</u>');
  processed = processed.replace(/(?<!\w)~([^~\n]+)~(?!~)(?!\w)/g, '<u class="copilot-underline">$1</u>');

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

  return (
    <div
      className={cn(
        "copilot-rich-renderer text-xs sm:text-sm leading-relaxed text-foreground break-words space-y-2",
        className
      )}
    >
      <ReactMarkdown
        components={{
          // Parágrafo com entrelinha ergonômica
          p: ({ children }) => (
            <p className="my-2 leading-relaxed text-foreground/95 break-words">
              {children}
            </p>
          ),

          // Negrito elegante e destacado
          strong: ({ children }) => (
            <strong className="font-bold text-foreground">
              {children}
            </strong>
          ),

          // Itálico sutil
          em: ({ children }) => (
            <em className="italic text-foreground/90 font-medium">
              {children}
            </em>
          ),

          // Cabeçalhos proporcionais e limpos
          h1: ({ children }) => (
            <h1 className="text-base sm:text-lg font-extrabold text-foreground mt-3 mb-2 tracking-tight border-b border-border/40 pb-1">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-sm sm:text-base font-bold text-foreground mt-3 mb-1 tracking-tight">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-xs sm:text-sm font-bold text-primary mt-2 mb-1">
              {children}
            </h3>
          ),

          // Listas não-ordenadas e ordenadas
          ul: ({ children }) => (
            <ul className="my-2 ml-4 list-disc space-y-1 text-foreground/90 marker:text-primary">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2 ml-4 list-decimal space-y-1 text-foreground/90 marker:text-primary font-medium">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-relaxed pl-1 text-foreground/90">
              {children}
            </li>
          ),

          // Citações em estilo callout moderno
          blockquote: ({ children }) => (
            <blockquote className="my-2 pl-4 py-2 border-l-2 border-primary bg-primary/5 rounded-r-lg text-foreground/90 italic text-xs leading-relaxed">
              {children}
            </blockquote>
          ),

          // Tabelas limpas padrão editorial ChatGPT (sem caixa externa pesada)
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto scroll-area-carousel">
              <table className="w-full border-collapse text-xs sm:text-sm">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-border text-foreground font-semibold">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-border text-foreground">
              {children}
            </tbody>
          ),
          tr: ({ children }) => (
            <tr className="hover:bg-surface-hover transition-colors">
              {children}
            </tr>
          ),
          th: ({ children }) => (
            <th className="py-2 px-3 text-left font-semibold text-foreground whitespace-nowrap">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="py-2 px-3 text-left text-muted-foreground">
              {children}
            </td>
          ),

          // Links internos (SPA via Link) e externos seguros
          a: ({ href, children }) => {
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

          // Blocos de código / Lousa interativa
          code: ({ className: codeClassName, children }) => {
            const match = /language-(\w+)/.exec(codeClassName || "");
            const language = match ? match[1].toLowerCase() : "";
            const rawText = String(children).replace(/\n$/, "");

            // Se for marcado como lousa, quadro, chalkboard, board -> renderiza Lousa
            if (language === "lousa" || language === "quadro" || language === "chalkboard" || language === "board") {
              return <BlackboardBlock code={rawText} title="Quadro de Raciocínio & Ideias" />;
            }

            // Se for bloco multiline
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

            // Inline code
            return (
              <code className="px-2 py-1 rounded bg-muted font-mono text-2xs sm:text-xs text-primary font-semibold border border-border/40">
                {children}
              </code>
            );
          },
        }}
      >
        {sanitizedContent}
      </ReactMarkdown>
    </div>
  );
}
