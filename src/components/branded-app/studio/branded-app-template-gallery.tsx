import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Eye, Layers, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  SectionThumbnailPreview,
  TemplatePhoneMiniMockup,
} from "@/components/branded-app/studio/section-thumbnail-preview";
import { BRANDED_APP_NATIVE_TEMPLATES } from "@/lib/branded-app-templates-library";
import { getBrandedAppSectionMeta } from "@/lib/branded-app-sections-registry";
import { listReusableVitrineTemplatesFn } from "@/services/branded-app.functions";
import {
  CANONICAL_STARTER_LIBRARY,
  materializeCanonicalStarter,
  type CanonicalStarterId,
} from "@/features/branded-app/templates/canonical-starters";
import { AppDocumentRenderer } from "@/features/branded-app/runtime/AppDocumentRenderer";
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
    label: "Serviços & Academia",
    matcher: (t) => t.niche === "services" || /clinic|salao|estetica|servic|academ|fitness/i.test(`${t.title} ${t.tags.join(" ")}`),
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
  storeNiche?: string | null;
  activeTemplateId?: string | null;
  onApplyTemplate: (
    template: BrandedAppReusableVitrineTemplateDTO,
    mode: TemplateApplyMode,
  ) => void;
}

function resolveSegmentIdForNiche(storeNiche?: string | null): string {
  const n = String(storeNiche || "").trim().toLowerCase();
  if (!n || n === "generic" || n === "all") return "all";
  if (n === "tourism") return "tourism";
  if (n === "gastronomy" || n === "market_perishables") return "food";
  if (["services", "beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "vet_petshop", "education", "law_firm", "accounting", "automotive"].includes(n)) {
    return "services";
  }
  if (["real_estate", "rental", "vehicles"].includes(n)) return "real_estate";
  if (["news", "creator"].includes(n)) return "creator";
  if (["retail", "pharmacy", "supermarket", "wholesale"].includes(n)) return "commerce";
  return "all";
}

export function BrandedAppTemplateGallery({
  storeId,
  storeNiche,
  activeTemplateId,
  onApplyTemplate,
}: BrandedAppTemplateGalleryProps) {
  const scopedSegmentId = useMemo(() => resolveSegmentIdForNiche(storeNiche), [storeNiche]);
  const [librarySource, setLibrarySource] = useState<"native" | "vitrines">("native");
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState(() => scopedSegmentId);
  const [applyMode, setApplyMode] = useState<TemplateApplyMode>("replace_tab");
  const [previewedTemplate, setPreviewedTemplate] =
    useState<BrandedAppReusableVitrineTemplateDTO | null>(null);
  const [previewScreenId, setPreviewScreenId] = useState<string | undefined>(undefined);

  const previewStarterDoc = useMemo(() => {
    if (!previewedTemplate?.id?.startsWith("starter_")) return null;
    const starterKey = previewedTemplate.id.replace(/^starter_/, "") as CanonicalStarterId;
    if (!(starterKey in CANONICAL_STARTER_LIBRARY)) return null;
    return materializeCanonicalStarter(starterKey, {
      appId: previewedTemplate.id,
      appName: previewedTemplate.title,
    });
  }, [previewedTemplate]);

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

  const visibleSegmentFilters = useMemo(() => {
    if (scopedSegmentId === "all") return SEGMENT_FILTERS;
    return SEGMENT_FILTERS.filter((s) => s.id === scopedSegmentId);
  }, [scopedSegmentId]);

  const filtered = useMemo(() => {
    const activeSegId = scopedSegmentId !== "all" ? scopedSegmentId : segment;
    const segMatcher =
      SEGMENT_FILTERS.find((s) => s.id === activeSegId)?.matcher || SEGMENT_FILTERS[0].matcher;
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
  }, [activeList, librarySource, segment, scopedSegmentId, search]);

  return (
    <section
      data-testid="branded-app-template-gallery"
      className="space-y-4 pb-5 border-b border-border/60"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-sm font-semibold text-foreground">
          Modelos &amp; Vitrines ({nativeTemplates.length + vitrineTemplates.length})
        </h2>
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
          placeholder="Buscar modelo (Turismo, Delivery, Moda, Clínica...)"
          aria-label="Buscar template ou vitrine"
          className="h-11 min-h-11 pl-9 rounded-xl text-xs bg-background"
        />
      </div>

      {librarySource === "native" && (
        <div className="flex items-center gap-1 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
          {visibleSegmentFilters.map((opt) => {
            const active = segment === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSegment(opt.id)}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-36 w-full rounded-xl" />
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

            return (
              <article
                key={tpl.id}
                data-studio-template-id={tpl.id}
                className={cn(
                  "rounded-2xl border p-3 space-y-3 bg-background transition-colors",
                  isSelected ? "border-primary ring-1 ring-primary/30" : "border-border",
                )}
              >
                <TemplatePhoneMiniMockup
                  primaryHex={primaryHex}
                  bgHex={bgHex}
                  textHex={textHex}
                  headerStyle={tpl.headerStyle}
                  sectionTypes={tpl.sections.map((s) => s.section_type)}
                />

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold text-foreground truncate">
                      {tpl.title}
                    </h3>
                    <Badge variant="secondary" className="text-2xs shrink-0">
                      {tpl.badge} · {tpl.sections.length}
                    </Badge>
                  </div>
                  {tpl.description && (
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {tpl.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPreviewedTemplate(tpl)}
                    className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Eye className="size-4" />
                    <span>Prévia</span>
                  </Button>
                  <Button
                    type="button"
                    variant={isSelected ? "secondary" : "default"}
                    onClick={() => onApplyTemplate(tpl, applyMode)}
                    className="flex-1 h-11 min-h-11 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Check className="size-4" />
                    <span>
                      {applyMode === "replace_tab" ? "Aplicar Modelo" : "Adicionar Seções"}
                    </span>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal de Prévia Estrutural Real do Modelo */}
      <Dialog
        open={Boolean(previewedTemplate)}
        onOpenChange={(open) => !open && setPreviewedTemplate(null)}
      >
        <DialogContent className="max-w-xl rounded-2xl p-5">
          {previewedTemplate && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex items-center gap-2 flex-wrap">
                  <DialogTitle className="text-base font-extrabold">
                    {previewedTemplate.title}
                  </DialogTitle>
                  <Badge variant="secondary" className="text-xs">
                    {previewedTemplate.badge}
                  </Badge>
                </div>
                {previewedTemplate.description && (
                  <DialogDescription className="text-xs text-muted-foreground">
                    {previewedTemplate.description}
                  </DialogDescription>
                )}
              </DialogHeader>

              {previewStarterDoc ? (
                <div className="rounded-2xl border border-border overflow-hidden max-h-96 overflow-y-auto bg-background">
                  <AppDocumentRenderer
                    document={previewStarterDoc}
                    activeScreenId={previewScreenId || previewStarterDoc.screens[0]?.id}
                    storeName={previewedTemplate.title}
                    onSelectScreen={setPreviewScreenId}
                    builderMode={false}
                  />
                </div>
              ) : (
                <TemplatePhoneMiniMockup
                  primaryHex={previewedTemplate.theme?.primaryColor || TOKEN_HEX.accentDefault}
                  bgHex={previewedTemplate.theme?.backgroundColor || TOKEN_HEX.white}
                  textHex={previewedTemplate.theme?.textColor || TOKEN_HEX.neutral900}
                  headerStyle={previewedTemplate.headerStyle}
                  sectionTypes={previewedTemplate.sections.map((s) => s.section_type)}
                />
              )}

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <Layers className="size-4 text-primary" />
                  <span>Estrutura incluída ({previewedTemplate.sections.length} seções)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                  {previewedTemplate.sections.map((sec, idx) => {
                    const meta = getBrandedAppSectionMeta(sec.section_type);
                    return (
                      <div
                        key={`${previewedTemplate.id}-p-${idx}`}
                        className="rounded-xl border border-border bg-background p-3 space-y-2"
                      >
                        <SectionThumbnailPreview type={sec.section_type} className="h-12" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">
                            {idx + 1}. {sec.title || meta.label}
                          </p>
                          <p className="text-2xs text-muted-foreground truncate">{meta.label}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPreviewedTemplate(null)}
                  className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Fechar
                </Button>
                <Button
                  type="button"
                  variant="default"
                  onClick={() => {
                    onApplyTemplate(previewedTemplate, applyMode);
                    setPreviewedTemplate(null);
                  }}
                  className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Check className="size-4" />
                  <span>Aplicar este Modelo</span>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
