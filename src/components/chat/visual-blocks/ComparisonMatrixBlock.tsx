import React from "react";
import { Scale, CheckCircle2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  sanitizeVisualInternalHref,
  sanitizeVisualMediaUrl,
  type ComparisonMatrixBlockData,
  type VisualBlockAction,
} from "@/lib/ai/visual-blocks";

export interface ComparisonMatrixBlockProps {
  data: ComparisonMatrixBlockData;
  onAction?: (action: VisualBlockAction) => void;
  className?: string;
}

export function ComparisonMatrixBlock({
  data,
  onAction,
  className,
}: ComparisonMatrixBlockProps) {
  const items = Array.isArray(data?.items) ? data.items : [];
  if (items.length === 0) return null;

  return (
    <div className={cn("w-full space-y-3", className)}>
      <div className="flex items-center gap-2">
        <Scale className="size-4 text-primary shrink-0" />
        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {data.title || "Comparativo de Opcoes"}
        </h4>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {items.slice(0, 4).map((item, idx) => {
          const safeImg = sanitizeVisualMediaUrl(item.image_url);
          const safeHref = sanitizeVisualInternalHref(item.href || item.action?.payload?.href);

          return (
            <div
              key={item.id || idx}
              className="rounded-xl border border-border bg-card p-3 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                {safeImg && (
                  <div className="w-full aspect-video rounded-lg overflow-hidden bg-muted border border-border/50">
                    <img
                      src={safeImg}
                      alt={item.title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        (e.currentTarget as HTMLElement).style.display = "none";
                      }}
                    />
                  </div>
                )}

                <div>
                  <h5 className="text-xs font-bold text-foreground line-clamp-2">{item.title}</h5>
                  {item.subtitle && (
                    <p className="text-xs text-muted-foreground line-clamp-1">{item.subtitle}</p>
                  )}
                </div>

                {typeof item.price_cents === "number" && item.price_cents > 0 && (
                  <p className="text-sm font-mono font-bold text-primary">
                    {formatMoney(item.price_cents)}
                  </p>
                )}

                {Array.isArray(item.attributes) && item.attributes.length > 0 && (
                  <dl className="divide-y divide-border/40 text-xs">
                    {item.attributes.map((attr, aIdx) => (
                      <div key={aIdx} className="py-1 flex items-center justify-between gap-2">
                        <dt className="text-muted-foreground">{attr.label}</dt>
                        <dd className="font-semibold text-foreground text-right">{attr.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}

                {Array.isArray(item.highlights) && item.highlights.length > 0 && (
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {item.highlights.map((hl, hIdx) => (
                      <li key={hIdx} className="flex items-start gap-2">
                        <CheckCircle2 className="size-3 text-primary shrink-0 mt-1" />
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {(item.action || safeHref) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (item.action) {
                      onAction?.(item.action);
                    } else if (safeHref) {
                      onAction?.({
                        id: `cmp-open-${item.id}`,
                        label: "Selecionar",
                        action_type: "navigate",
                        payload: { href: safeHref },
                      });
                    }
                  }}
                  className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{item.action?.label || "Ver detalhes"}</span>
                  <ArrowRight className="size-4" />
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
