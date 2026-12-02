import * as React from "react";
import { ChevronDown, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface HiddenRawIntentDisclosureProps {
  rawText?: string | null;
  collapsedLabel?: string;
  expandedLabel?: string;
  onClear?: () => void;
  className?: string;
}

/**
 * Exibe de forma colapsada (oculta por padrão) o texto original importado
 * dentro de dossiês, modais ou painéis CRM, mantendo a superfície principal limpa.
 */
export function HiddenRawIntentDisclosure({
  rawText,
  collapsedLabel = "Texto original importado (oculto)",
  expandedLabel = "Ocultar texto original importado",
  onClear,
  className,
}: HiddenRawIntentDisclosureProps) {
  const [expanded, setExpanded] = React.useState(false);
  const content = String(rawText || "").trim();

  React.useEffect(() => {
    setExpanded(false);
  }, [content]);

  if (!content) return null;

  return (
    <div className={cn("rounded-xl border border-border/70 bg-muted/20", className)}>
      <div className="flex items-center justify-between gap-2 px-3 py-1">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex min-h-11 flex-1 items-center justify-between gap-2 rounded-lg px-1 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            <FileText className="size-4 text-primary shrink-0" />
            <span className="truncate">{expanded ? expandedLabel : collapsedLabel}</span>
          </span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 transition-transform",
              expanded && "rotate-180",
            )}
          />
        </button>

        {onClear && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setExpanded(false);
              onClear();
            }}
            className="h-11 min-h-11 px-2 text-2xs text-muted-foreground hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring shrink-0"
          >
            Remover
          </Button>
        )}
      </div>

      {expanded && (
        <div className="border-t border-border/60 px-4 py-3">
          <div className="max-h-44 overflow-y-auto rounded-lg border border-border/50 bg-background p-3 text-xs text-muted-foreground whitespace-pre-wrap break-words">
            {content}
          </div>
        </div>
      )}
    </div>
  );
}
