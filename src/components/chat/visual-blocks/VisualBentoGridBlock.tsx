import React, { useMemo, useState } from "react";
import {
  MapPin,
  CheckCircle2,
  ArrowRight,
  MessageCircle,
  LayoutGrid,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  sanitizeVisualInternalHref,
  sanitizeVisualMediaUrl,
  type VisualBentoCardItem,
  type VisualBentoGridBlockData,
  type VisualBlockAction,
} from "@/lib/ai/visual-blocks";

export interface VisualBentoGridBlockProps {
  data: VisualBentoGridBlockData;
  onAction?: (action: VisualBlockAction) => void;
  className?: string;
}

const KIND_LABELS: Record<string, string> = {
  product: "Produto",
  store: "Empresa",
  event: "Evento",
  classified: "Anuncio",
  travel: "Viagem",
  news: "Noticia",
};

function resolveWhatsappUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8) return null;
  const full = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${full}`;
}

export function VisualBentoGridBlock({
  data,
  onAction,
  className,
}: VisualBentoGridBlockProps) {
  const items = Array.isArray(data?.items) ? data.items : [];
  const [selectedKind, setSelectedKind] = useState<string>("all");

  const kinds = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      if (it.kind) set.add(it.kind);
    }
    return Array.from(set);
  }, [items]);

  const visibleItems = useMemo(() => {
    if (selectedKind === "all") return items;
    return items.filter((it) => it.kind === selectedKind);
  }, [items, selectedKind]);

  if (items.length === 0) return null;

  const showLead =
    Boolean(data.featuredLayout) &&
    visibleItems.length >= 3 &&
    Boolean(sanitizeVisualMediaUrl(visibleItems[0]?.image_url));
  const leadItem = showLead ? visibleItems[0] : null;
  const gridItems = showLead ? visibleItems.slice(1) : visibleItems;

  const renderActionRow = (item: VisualBentoCardItem) => {
    const safeHref = sanitizeVisualInternalHref(item.href || item.action?.payload?.href);
    const waUrl = resolveWhatsappUrl(item.whatsapp);

    return (
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50 mt-auto">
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
                  id: `nav-${item.id}`,
                  label: "Ver detalhes",
                  action_type: "navigate",
                  payload: { href: safeHref },
                });
              }
            }}
            className="flex-1 h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{item.action?.label || "Ver detalhes"}</span>
            <ArrowRight className="size-4" />
          </Button>
        )}

        {waUrl && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            asChild
            className="h-11 min-h-11 px-3 rounded-lg text-xs border border-border/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <a
              href={waUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title="Conversar no WhatsApp"
            >
              <MessageCircle className="size-4 text-success" />
            </a>
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className={cn("w-full space-y-3", className)}>
      {/* Cabecalho */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <LayoutGrid className="size-4 text-primary shrink-0" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground truncate">
            {data.title || "Resultados no Waesy"}
          </h4>
        </div>
        <Badge variant="secondary" className="text-2xs font-mono">
          {visibleItems.length} itens
        </Badge>
      </div>

      {/* Filtros por tipo quando ha multiplos tipos reais */}
      {kinds.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedKind("all")}
            className={cn(
              "h-11 min-h-11 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selectedKind === "all"
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            Todos ({items.length})
          </button>
          {kinds.map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => setSelectedKind(kind)}
              className={cn(
                "h-11 min-h-11 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selectedKind === kind
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {KIND_LABELS[kind] || kind}
            </button>
          ))}
        </div>
      )}

      {/* Card Editorial Destaque */}
      {leadItem && (
        <div className="rounded-xl border border-border bg-card overflow-hidden flex flex-col sm:flex-row">
          {sanitizeVisualMediaUrl(leadItem.image_url) && (
            <div className="sm:w-56 aspect-video sm:aspect-auto shrink-0 bg-muted overflow-hidden">
              <img
                src={sanitizeVisualMediaUrl(leadItem.image_url) as string}
                alt={leadItem.title}
                className="w-full h-full object-cover"
                loading="lazy"
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = "none";
                }}
              />
            </div>
          )}
          <div className="p-4 flex-1 flex flex-col justify-between gap-2 min-w-0">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {leadItem.kind && (
                  <Badge variant="outline" className="text-2xs">
                    {KIND_LABELS[leadItem.kind] || leadItem.kind}
                  </Badge>
                )}
                {leadItem.verified && (
                  <Badge variant="secondary" className="text-2xs gap-1">
                    <CheckCircle2 className="size-3 text-primary" />
                    <span>Verificado</span>
                  </Badge>
                )}
              </div>
              <h5 className="text-sm font-bold text-foreground line-clamp-2">{leadItem.title}</h5>
              {leadItem.subtitle && (
                <p className="text-xs text-muted-foreground line-clamp-1">{leadItem.subtitle}</p>
              )}
              {leadItem.description && (
                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                  {leadItem.description}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {typeof leadItem.price_cents === "number" && leadItem.price_cents > 0 && (
                  <span className="text-sm font-mono font-bold text-primary">
                    {formatMoney(leadItem.price_cents)}
                  </span>
                )}
                {leadItem.location && (
                  <span className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                    <MapPin className="size-3 shrink-0 text-primary" />
                    <span className="truncate">{leadItem.location}</span>
                  </span>
                )}
              </div>
            </div>
            {renderActionRow(leadItem)}
          </div>
        </div>
      )}

      {/* Grid Bento de no maximo 2 colunas para cartoes horizontais/densos (DL-32) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {gridItems.map((item, idx) => {
          const safeImg = sanitizeVisualMediaUrl(item.image_url);
          return (
            <div
              key={item.id || idx}
              className="rounded-xl border border-border bg-card p-3 flex flex-col justify-between gap-2 min-w-0"
            >
              <div className="space-y-2">
                {safeImg && (
                  <div className="w-full aspect-video rounded-lg overflow-hidden bg-muted border border-border/40">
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

                <div className="flex flex-wrap items-center gap-2">
                  {item.kind && (
                    <Badge variant="outline" className="text-2xs">
                      {KIND_LABELS[item.kind] || item.kind}
                    </Badge>
                  )}
                  {item.verified && (
                    <CheckCircle2 className="size-4 text-primary shrink-0" aria-label="Verificado" />
                  )}
                </div>

                <h5 className="text-xs font-bold text-foreground line-clamp-2">{item.title}</h5>

                {item.subtitle && (
                  <p className="text-xs text-muted-foreground line-clamp-1">{item.subtitle}</p>
                )}

                {item.description && (
                  <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {typeof item.price_cents === "number" && item.price_cents > 0 && (
                    <span className="text-xs font-mono font-bold text-primary">
                      {formatMoney(item.price_cents)}
                    </span>
                  )}
                  {item.location && (
                    <span className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                      <MapPin className="size-3 shrink-0 text-primary" />
                      <span className="truncate">{item.location}</span>
                    </span>
                  )}
                </div>
              </div>

              {renderActionRow(item)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
