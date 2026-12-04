import React, { Suspense, useMemo, useState } from "react";
import { Check, Eye, Layers, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import {
  STUDIO_TEMPLATE_CATALOG,
  type StudioTemplateDefinition,
} from "@/lib/builder/studio-catalog";
import {
  resolveTemplateTheme,
  type NicheTemplateDefinition,
} from "@/lib/builder/omni-templates";
import {
  getSiteBlockByIdStrict,
  resolveCanonicalBlockId,
} from "@/components/builder/registry";
import { isBrandedAppSafeOmniBlock } from "@/lib/branded-app-links";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";

const LiveTemplatePreviewModal = React.lazy(() =>
  import("@/components/builder/LiveTemplatePreviewModal").then((m) => ({
    default: m.LiveTemplatePreviewModal,
  })),
);

export type TemplateApplyMode = "replace_tab" | "append_tab";

interface SegmentFilterOption {
  id: string;
  label: string;
  matcher: (tpl: StudioTemplateDefinition) => boolean;
}

const SEGMENT_FILTERS: SegmentFilterOption[] = [
  { id: "all", label: "Todos", matcher: () => true },
  {
    id: "tourism",
    label: "Turismo",
    matcher: (t) => /turis|viag|tourism/i.test(`${t.niche} ${t.id} ${t.tags.join(" ")}`),
  },
  {
    id: "food",
    label: "Delivery",
    matcher: (t) => /gastro|food|ifood|dark|restaur|delivery/i.test(`${t.niche} ${t.id} ${t.tags.join(" ")}`),
  },
  {
    id: "services",
    label: "Salões & Clínicas",
    matcher: (t) => /belez|salao|belasis|clinic|servic|wellness/i.test(`${t.niche} ${t.id} ${t.tags.join(" ")}`),
  },
  {
    id: "commerce",
    label: "Varejo & Vitrine",
    matcher: (t) => /vitrine|super|mercad|varejo|commerce|b2b/i.test(`${t.niche} ${t.id} ${t.tags.join(" ")}`),
  },
  {
    id: "real_estate",
    label: "Imóveis & Classif.",
    matcher: (t) => /imove|real_estate|classif/i.test(`${t.niche} ${t.id} ${t.tags.join(" ")}`),
  },
  {
    id: "creator",
    label: "Creator & Editorial",
    matcher: (t) => /creator|biolink|editorial|news|legal|jurid/i.test(`${t.niche} ${t.id} ${t.tags.join(" ")}`),
  },
];

export interface BrandedAppTemplateGalleryProps {
  activeTemplateId?: string | null;
  onApplyStudioTemplate: (
    template: StudioTemplateDefinition,
    mode: TemplateApplyMode,
  ) => void;
}

function toPreviewNicheTemplate(tpl: StudioTemplateDefinition): NicheTemplateDefinition {
  return {
    id: tpl.id,
    name: tpl.name,
    niche: tpl.niche,
    description: tpl.description,
    badge: tpl.badge,
    theme: resolveTemplateTheme(tpl.id, tpl.niche),
    blocks: tpl.blocks,
  };
}

export function BrandedAppTemplateGallery({
  activeTemplateId,
  onApplyStudioTemplate,
}: BrandedAppTemplateGalleryProps) {
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState("all");
  const [applyMode, setApplyMode] = useState<TemplateApplyMode>("append_tab");
  const [previewTarget, setPreviewTarget] = useState<NicheTemplateDefinition | null>(null);

  const enrichedTemplates = useMemo(() => {
    return STUDIO_TEMPLATE_CATALOG.map((tpl) => {
      const safeBlocks = tpl.blocks.filter((b) => {
        const canonical = resolveCanonicalBlockId(b.type);
        return (
          isBrandedAppSafeOmniBlock(canonical, (b.config || {}) as Record<string, any>) &&
          Boolean(getSiteBlockByIdStrict(canonical))
        );
      });
      const blockLabels = safeBlocks
        .slice(0, 4)
        .map((b) => getSiteBlockByIdStrict(resolveCanonicalBlockId(b.type))?.name || b.type);
      const resolvedTheme = resolveTemplateTheme(tpl.id, tpl.niche);
      return {
        tpl,
        safeCount: safeBlocks.length,
        blockLabels,
        primaryHex: resolvedTheme?.primaryColor || TOKEN_HEX.neutral900,
        bgHex: resolvedTheme?.backgroundColor || TOKEN_HEX.white,
        textHex: resolvedTheme?.textColor || TOKEN_HEX.neutral900,
      };
    }).filter((entry) => entry.safeCount > 0);
  }, []);

  const filtered = useMemo(() => {
    const segMatcher =
      SEGMENT_FILTERS.find((s) => s.id === segment)?.matcher || SEGMENT_FILTERS[0].matcher;
    const q = search.trim().toLowerCase();
    return enrichedTemplates.filter(({ tpl, blockLabels }) => {
      if (!segMatcher(tpl)) return false;
      if (!q) return true;
      const hay = `${tpl.name} ${tpl.niche} ${tpl.badge} ${tpl.description} ${tpl.tags.join(" ")} ${blockLabels.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [enrichedTemplates, segment, search]);

  return (
    <section
      data-testid="branded-app-template-gallery"
      className="space-y-4 pb-5 border-b border-border/60"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">
            Catálogo Studio ({enrichedTemplates.length})
          </h2>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-muted/60 p-1">
          <button
            type="button"
            onClick={() => setApplyMode("append_tab")}
            className={cn(
              "h-11 min-h-11 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              applyMode === "append_tab"
                ? "bg-background text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Adicionar
          </button>
          <button
            type="button"
            onClick={() => setApplyMode("replace_tab")}
            className={cn(
              "h-11 min-h-11 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              applyMode === "replace_tab"
                ? "bg-background text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Substituir Aba
          </button>
        </div>
      </div>

      <div className="relative">
        <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar modelo (Turismo, Delivery, Salão, Imóveis...)"
          aria-label="Buscar modelo completo do Studio"
          className="h-11 min-h-11 pl-9 rounded-xl text-xs bg-background"
        />
      </div>

      <div className="flex items-center gap-1 flex-wrap">
        {SEGMENT_FILTERS.map((opt) => {
          const active = segment === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSegment(opt.id)}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Nenhum modelo encontrado"
          description="Ajuste o filtro ou a busca para visualizar os templates do catálogo."
        />
      ) : (
        <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
          {filtered.map(({ tpl, safeCount, blockLabels, primaryHex, bgHex, textHex }) => {
            const isSelected = activeTemplateId === tpl.id;
            return (
              <article
                key={tpl.id}
                data-studio-template-id={tpl.id}
                className={cn(
                  "rounded-xl border p-3 space-y-3 bg-background transition-colors",
                  isSelected ? "border-primary ring-1 ring-primary/30" : "border-border",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-xs font-bold text-foreground break-words">
                        {tpl.name}
                      </h3>
                      <Badge variant="outline" className="text-2xs">
                        {tpl.badge}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {tpl.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 pt-1" aria-hidden="true">
                    <span
                      style={{ "--dyn-bg": primaryHex } as React.CSSProperties}
                      className="size-4 rounded border border-border waesy-dyn-bg"
                    />
                    <span
                      style={{ "--dyn-bg": bgHex } as React.CSSProperties}
                      className="size-4 rounded border border-border waesy-dyn-bg"
                    />
                    <span
                      style={{ "--dyn-bg": textHex } as React.CSSProperties}
                      className="size-4 rounded border border-border waesy-dyn-bg"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1 flex-wrap text-2xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-semibold text-foreground pr-1">
                    <Layers className="size-3 text-primary" />
                    <span>{safeCount} blocos:</span>
                  </span>
                  {blockLabels.map((lbl, idx) => (
                    <Badge key={`${tpl.id}-blk-${idx}`} variant="secondary" className="text-2xs">
                      {lbl}
                    </Badge>
                  ))}
                  {safeCount > blockLabels.length && (
                    <span className="text-2xs font-mono">+{safeCount - blockLabels.length}</span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPreviewTarget(toPreviewNicheTemplate(tpl))}
                    className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Eye className="size-4" />
                    <span>Prévia Real</span>
                  </Button>
                  <Button
                    type="button"
                    variant={isSelected ? "secondary" : "outline"}
                    onClick={() => onApplyStudioTemplate(tpl, applyMode)}
                    className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Check className="size-4" />
                    <span>Usar Modelo</span>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {previewTarget && (
        <Suspense fallback={null}>
          <LiveTemplatePreviewModal
            template={previewTarget}
            isOpen={Boolean(previewTarget)}
            onClose={() => setPreviewTarget(null)}
            onSelectTemplate={(tplId) => {
              const matched = STUDIO_TEMPLATE_CATALOG.find((t) => t.id === tplId);
              if (matched) {
                onApplyStudioTemplate(matched, applyMode);
              }
              setPreviewTarget(null);
            }}
          />
        </Suspense>
      )}
    </section>
  );
}
