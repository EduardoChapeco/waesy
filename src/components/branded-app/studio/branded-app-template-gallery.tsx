import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Layers, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import { BRANDED_APP_NATIVE_TEMPLATES } from "@/lib/branded-app-templates-library";
import { getBrandedAppSectionMeta } from "@/lib/branded-app-sections-registry";
import { listReusableVitrineTemplatesFn } from "@/services/branded-app.functions";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";
import type { BrandedAppReusableVitrineTemplateDTO } from "@/types/branded-app";

export type TemplateApplyMode = "replace_tab" | "append_tab";

interface SegmentFilterOption {
  id: string;
  label: string;
  matcher: (tpl: BrandedAppReusableVitrineTemplateDTO) => boolean;
}

const SEGMENT_FILTERS: SegmentFilterOption[] = [
  { id: "all", label: "Todos", matcher: () => true },
  {
    id: "tourism",
    label: "Turismo",
    matcher: (t) => t.niche === "tourism" || /turis|viag|ota/i.test(`${t.title} ${t.tags.join(" ")}`),
  },
  {
    id: "food",
    label: "Delivery",
    matcher: (t) => t.niche === "food" || /delivery|ifood|gastro|restaur/i.test(`${t.title} ${t.tags.join(" ")}`),
  },
  {
    id: "services",
    label: "Serviços",
    matcher: (t) => t.niche === "services" || /clinic|salao|estetica|servic/i.test(`${t.title} ${t.tags.join(" ")}`),
  },
  {
    id: "commerce",
    label: "Varejo & Vitrine",
    matcher: (t) => t.niche === "commerce" || /vitrine|varejo|moda|mercado/i.test(`${t.title} ${t.tags.join(" ")}`),
  },
  {
    id: "real_estate",
    label: "Imóveis & Autos",
    matcher: (t) => t.niche === "real_estate" || /imove|classif|veic/i.test(`${t.title} ${t.tags.join(" ")}`),
  },
  {
    id: "creator",
    label: "Editorial & Creator",
    matcher: (t) => t.niche === "creator" || /creator|editorial|revista|biolink/i.test(`${t.title} ${t.tags.join(" ")}`),
  },
];

export interface BrandedAppTemplateGalleryProps {
  storeId?: string;
  activeTemplateId?: string | null;
  onApplyTemplate: (
    template: BrandedAppReusableVitrineTemplateDTO,
    mode: TemplateApplyMode,
  ) => void;
}

export function BrandedAppTemplateGallery({
  storeId,
  activeTemplateId,
  onApplyTemplate,
}: BrandedAppTemplateGalleryProps) {
  const [librarySource, setLibrarySource] = useState<"native" | "vitrines">("native");
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState("all");
  const [applyMode, setApplyMode] = useState<TemplateApplyMode>("replace_tab");

  const {
    data: catalogData,
    isLoading: loadingVitrines,
    isError: vitrinesError,
    refetch: refetchVitrines,
  } = useQuery({
    queryKey: ["branded-app-reusable-vitrines", storeId || "global"],
    queryFn: () => listReusableVitrineTemplatesFn({ data: storeId ? { storeId } : {} }),
    staleTime: 60_000,
  });

  const nativeTemplates = catalogData?.nativeTemplates?.length
    ? catalogData.nativeTemplates
    : BRANDED_APP_NATIVE_TEMPLATES;
  const vitrineTemplates = catalogData?.vitrineTemplates || [];

  const activeList = librarySource === "vitrines" ? vitrineTemplates : nativeTemplates;

  const filtered = useMemo(() => {
    const segMatcher =
      SEGMENT_FILTERS.find((s) => s.id === segment)?.matcher || SEGMENT_FILTERS[0].matcher;
    const q = search.trim().toLowerCase();
    return activeList.filter((tpl) => {
      if (librarySource === "native" && !segMatcher(tpl)) return false;
      if (!q) return true;
      const secLabels = tpl.sections
        .map((s) => s.title || getBrandedAppSectionMeta(s.section_type).label)
        .join(" ");
      const hay = `${tpl.title} ${tpl.niche} ${tpl.badge} ${tpl.description || ""} ${tpl.tags.join(" ")} ${secLabels}`.toLowerCase();
      return hay.includes(q);
    });
  }, [activeList, librarySource, segment, search]);

  return (
    <section
      data-testid="branded-app-template-gallery"
      className="space-y-4 pb-5 border-b border-border/60"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">
            Templates & Vitrines ({nativeTemplates.length + vitrineTemplates.length})
          </h2>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-muted/60 p-1">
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
        </div>
      </div>

      {/* Abas da Biblioteca: Templates de App vs Vitrines do Sistema (CMS) */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1" role="tablist" aria-label="Origem dos templates">
        <button
          type="button"
          role="tab"
          aria-selected={librarySource === "native"}
          onClick={() => setLibrarySource("native")}
          className={cn(
            "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            librarySource === "native"
              ? "bg-background text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Templates de App ({nativeTemplates.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={librarySource === "vitrines"}
          onClick={() => setLibrarySource("vitrines")}
          className={cn(
            "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            librarySource === "vitrines"
              ? "bg-background text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Vitrines CMS ({vitrineTemplates.length})
        </button>
      </div>

      <div className="relative">
        <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar template ou vitrine (Turismo, Delivery, Moda...)"
          aria-label="Buscar template ou vitrine"
          className="h-11 min-h-11 pl-9 rounded-xl text-xs bg-background"
        />
      </div>

      {librarySource === "native" && (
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
      )}

      {librarySource === "vitrines" && vitrinesError ? (
        <ErrorState
          title="Erro ao carregar vitrines CMS"
          description="Não foi possível buscar as vitrines reutilizáveis agora."
          onRetry={() => refetchVitrines()}
        />
      ) : librarySource === "vitrines" && loadingVitrines ? (
        <div className="space-y-2">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            librarySource === "vitrines"
              ? "Nenhuma vitrine CMS publicada"
              : "Nenhum modelo encontrado"
          }
          description={
            librarySource === "vitrines"
              ? "Crie e publique superfícies no CMS de Vitrines para reutilizá-las aqui com 1 clique."
              : "Ajuste o filtro ou a busca para visualizar os templates do catálogo."
          }
        />
      ) : (
        <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
          {filtered.map((tpl) => {
            const isSelected = activeTemplateId === tpl.id;
            const primaryHex = tpl.theme?.primaryColor || TOKEN_HEX.accentDefault;
            const bgHex = tpl.theme?.backgroundColor || TOKEN_HEX.white;
            const textHex = tpl.theme?.textColor || TOKEN_HEX.neutral900;
            const secLabels = tpl.sections
              .slice(0, 4)
              .map((s) => s.title || getBrandedAppSectionMeta(s.section_type).label);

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
                        {tpl.title}
                      </h3>
                      <Badge variant="outline" className="text-xs">
                        {tpl.badge}
                      </Badge>
                    </div>
                    {tpl.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {tpl.description}
                      </p>
                    )}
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

                <div className="flex items-center gap-1 flex-wrap text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-semibold text-foreground pr-1">
                    <Layers className="size-3.5 text-primary" />
                    <span>{tpl.sections.length} seções:</span>
                  </span>
                  {secLabels.map((lbl, idx) => (
                    <Badge key={`${tpl.id}-sec-${idx}`} variant="secondary" className="text-xs">
                      {lbl}
                    </Badge>
                  ))}
                  {tpl.sections.length > secLabels.length && (
                    <span className="text-xs font-mono">
                      +{tpl.sections.length - secLabels.length}
                    </span>
                  )}
                </div>

                <Button
                  type="button"
                  variant={isSelected ? "secondary" : "default"}
                  onClick={() => onApplyTemplate(tpl, applyMode)}
                  className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Check className="size-4" />
                  <span>
                    {applyMode === "replace_tab"
                      ? "Aplicar Template na Aba"
                      : "Adicionar Seções na Aba"}
                  </span>
                </Button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
