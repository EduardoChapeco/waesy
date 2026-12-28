import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, Layers, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TemplateDnaRenderer,
  type TemplateDnaLayer,
  type TemplateDnaVariantData,
} from "@/components/studio/TemplateDnaRenderer";
import {
  listStudioTemplateDnaFamilies,
  listStudioTemplateDnaVariants,
} from "@/services/studio-template-dna.functions";
import { cn } from "@/lib/utils";

export type TemplateDnaAspectRatio =
  | "1:1"
  | "4:5"
  | "9:16"
  | "16:9"
  | "a4_portrait"
  | "a4_landscape";

export interface TemplateDnaFamilyItem {
  id: string;
  family_key: string;
  name: string;
  description?: string | null;
  niche_tags?: string[] | null;
  visible_posts_count?: number | null;
  sort_order?: number | null;
}

export interface TemplateDnaVariantItem extends TemplateDnaVariantData {
  family_id?: string | null;
  store_id?: string | null;
  variant_key?: string | null;
  primary_text_structure?: string | null;
  tags?: string[] | null;
  preview_url?: string | null;
  is_public?: boolean | null;
}

export interface TemplateDnaGalleryPanelProps {
  onSelectVariant: (variant: TemplateDnaVariantItem) => void;
  selectedVariantId?: string | null;
  brandLogoUrl?: string | null;
  brandName?: string;
  previewValues?: Record<string, string | undefined>;
  nicheTag?: string;
  className?: string;
}

const ASPECT_RATIO_OPTIONS: Array<{ value: TemplateDnaAspectRatio; label: string }> = [
  { value: "1:1", label: "1:1" },
  { value: "4:5", label: "4:5" },
  { value: "9:16", label: "9:16" },
  { value: "16:9", label: "16:9" },
  { value: "a4_portrait", label: "A4 Retrato" },
  { value: "a4_landscape", label: "A4 Paisagem" },
];

const ASPECT_PREVIEW_CLASS: Record<TemplateDnaAspectRatio, string> = {
  "1:1": "aspect-square",
  "4:5": "aspect-4/5",
  "9:16": "aspect-9/16",
  "16:9": "aspect-video",
  a4_portrait: "aspect-3/4",
  a4_landscape: "aspect-4/3",
};

function normalizeVariant(raw: Record<string, unknown>): TemplateDnaVariantItem {
  const ratio = String(raw.aspect_ratio ?? "1:1");
  const safeRatio: TemplateDnaAspectRatio = ASPECT_RATIO_OPTIONS.some((o) => o.value === ratio)
    ? (ratio as TemplateDnaAspectRatio)
    : "1:1";

  const layers = Array.isArray(raw.layers_json)
    ? (raw.layers_json as TemplateDnaLayer[])
    : [];

  const copyRaw = raw.default_copy_json;
  const defaultCopy: Record<string, string> = {};
  if (copyRaw && typeof copyRaw === "object" && !Array.isArray(copyRaw)) {
    for (const [k, v] of Object.entries(copyRaw as Record<string, unknown>)) {
      if (typeof v === "string") defaultCopy[k] = v;
    }
  }

  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? "Template DNA"),
    aspect_ratio: safeRatio,
    layers_json: layers,
    default_copy_json: defaultCopy,
    family_id: typeof raw.family_id === "string" ? raw.family_id : null,
    store_id: typeof raw.store_id === "string" ? raw.store_id : null,
    variant_key: typeof raw.variant_key === "string" ? raw.variant_key : null,
    primary_text_structure:
      typeof raw.primary_text_structure === "string" ? raw.primary_text_structure : null,
    tags: Array.isArray(raw.tags) ? (raw.tags as string[]) : null,
    preview_url: typeof raw.preview_url === "string" ? raw.preview_url : null,
    is_public: typeof raw.is_public === "boolean" ? raw.is_public : null,
  };
}

export function TemplateDnaGalleryPanel({
  onSelectVariant,
  selectedVariantId,
  brandLogoUrl,
  brandName,
  previewValues,
  nicheTag,
  className,
}: TemplateDnaGalleryPanelProps) {
  const [families, setFamilies] = useState<TemplateDnaFamilyItem[]>([]);
  const [variants, setVariants] = useState<TemplateDnaVariantItem[]>([]);
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>("all");
  const [selectedRatio, setSelectedRatio] = useState<TemplateDnaAspectRatio | "all">("all");
  const [isLoadingFamilies, setIsLoadingFamilies] = useState<boolean>(true);
  const [isLoadingVariants, setIsLoadingVariants] = useState<boolean>(true);
  const [familiesError, setFamiliesError] = useState<string | null>(null);
  const [variantsError, setVariantsError] = useState<string | null>(null);
  const familiesReqRef = useRef<number>(0);
  const variantsReqRef = useRef<number>(0);

  const loadFamilies = useCallback(async () => {
    const reqId = ++familiesReqRef.current;
    setIsLoadingFamilies(true);
    setFamiliesError(null);
    try {
      const rows = await listStudioTemplateDnaFamilies({
        data: nicheTag ? { nicheTag } : undefined,
      });
      if (reqId !== familiesReqRef.current) return;
      setFamilies((rows ?? []) as TemplateDnaFamilyItem[]);
    } catch (err) {
      if (reqId !== familiesReqRef.current) return;
      const msg = err instanceof Error ? err.message : "Erro ao carregar famílias de templates.";
      setFamiliesError(msg);
      setFamilies([]);
    } finally {
      if (reqId === familiesReqRef.current) {
        setIsLoadingFamilies(false);
      }
    }
  }, [nicheTag]);

  const loadVariants = useCallback(async () => {
    const reqId = ++variantsReqRef.current;
    setIsLoadingVariants(true);
    setVariantsError(null);
    try {
      const rows = await listStudioTemplateDnaVariants({
        data: {
          familyId: selectedFamilyId !== "all" ? selectedFamilyId : undefined,
          aspectRatio: selectedRatio !== "all" ? selectedRatio : undefined,
          limit: 120,
        },
      });
      if (reqId !== variantsReqRef.current) return;
      const normalized = (rows ?? []).map((row) =>
        normalizeVariant(row as unknown as Record<string, unknown>),
      );
      setVariants(normalized);
    } catch (err) {
      if (reqId !== variantsReqRef.current) return;
      const msg = err instanceof Error ? err.message : "Erro ao carregar variantes de templates.";
      setVariantsError(msg);
      setVariants([]);
    } finally {
      if (reqId === variantsReqRef.current) {
        setIsLoadingVariants(false);
      }
    }
  }, [selectedFamilyId, selectedRatio]);

  const errorMessage = variantsError || familiesError;

  useEffect(() => {
    void loadFamilies();
  }, [loadFamilies]);

  useEffect(() => {
    void loadVariants();
  }, [loadVariants]);

  const familyNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const fam of families) {
      map.set(fam.id, fam.name);
    }
    return map;
  }, [families]);

  const hasActiveFilters = selectedFamilyId !== "all" || selectedRatio !== "all";
  const isLoading = isLoadingFamilies || isLoadingVariants;

  const handleRetry = () => {
    void loadFamilies();
    void loadVariants();
  };

  const handleClearFilters = () => {
    setSelectedFamilyId("all");
    setSelectedRatio("all");
  };

  return (
    <div className={cn("space-y-4 w-full", className)}>
      {/* Filtros de Família e Proporção */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="w-full sm:w-64">
            <Select value={selectedFamilyId} onValueChange={setSelectedFamilyId}>
              <SelectTrigger
                aria-label="Filtrar por família de template"
                className="h-11 min-h-11 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <SelectValue placeholder="Todas as famílias" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as famílias</SelectItem>
                {families.map((family) => (
                  <SelectItem key={family.id} value={family.id}>
                    {family.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="secondary" className="text-xs px-3 py-1">
              {isLoading ? "Carregando..." : `${variants.length} template(s)`}
            </Badge>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                onClick={handleClearFilters}
                className="h-11 min-h-11 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Limpar filtros
              </Button>
            )}
          </div>
        </div>

        {/* Chips rápidos de famílias (quando carregadas) */}
        {!isLoadingFamilies && families.length > 0 && (
          <div
            role="group"
            aria-label="Famílias de templates DNA"
            className="flex flex-wrap items-center gap-2 pb-1"
          >
            <button
              type="button"
              onClick={() => setSelectedFamilyId("all")}
              aria-pressed={selectedFamilyId === "all"}
              className={cn(
                "h-11 min-h-11 shrink-0 rounded-full border px-4 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                selectedFamilyId === "all"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              Todas
            </button>
            {families.map((family) => {
              const active = selectedFamilyId === family.id;
              return (
                <button
                  key={family.id}
                  type="button"
                  onClick={() => setSelectedFamilyId(family.id)}
                  aria-pressed={active}
                  className={cn(
                    "h-11 min-h-11 shrink-0 rounded-full border px-4 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {family.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Filtro de proporção */}
        <div
          role="group"
          aria-label="Proporção do template"
          className="flex items-center gap-2 flex-wrap"
        >
          <button
            type="button"
            onClick={() => setSelectedRatio("all")}
            aria-pressed={selectedRatio === "all"}
            className={cn(
              "h-11 min-h-11 rounded-lg border px-3 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
              selectedRatio === "all"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            Todos os formatos
          </button>
          {ASPECT_RATIO_OPTIONS.map((opt) => {
            const active = selectedRatio === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectedRatio(opt.value)}
                aria-pressed={active}
                className={cn(
                  "h-11 min-h-11 rounded-lg border px-3 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Estado de Erro */}
      {errorMessage && !isLoading ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-center"
        >
          <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              Falha ao carregar galeria Template DNA
            </p>
            <p className="text-xs text-muted-foreground">{errorMessage}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={handleRetry}
            className="h-11 min-h-11 gap-2 px-4 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Tentar novamente</span>
          </Button>
        </div>
      ) : isLoading ? (
        /* Estado de Carregamento (Skeleton) */
        <div
          aria-busy="true"
          aria-label="Carregando templates DNA"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="space-y-2">
              <Skeleton
                className={cn(
                  "w-full rounded-xl",
                  selectedRatio !== "all" ? ASPECT_PREVIEW_CLASS[selectedRatio] : "aspect-square",
                )}
              />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : variants.length === 0 ? (
        /* Estado Vazio Honesto */
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border p-8 text-center">
          <Layers className="size-8 text-muted-foreground" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              Nenhum template encontrado
            </p>
            <p className="text-xs text-muted-foreground">
              Ajuste a família ou a proporção para visualizar outras variantes disponíveis.
            </p>
          </div>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              onClick={handleClearFilters}
              className="h-11 min-h-11 px-4 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Mostrar todos
            </Button>
          )}
        </div>
      ) : (
        /* Grid de Dados (sem containeritis: cada preview é a única casca com borda) */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {variants.map((variant) => {
            const isSelected = selectedVariantId === variant.id;
            const familyLabel = variant.family_id
              ? familyNameById.get(variant.family_id) ?? "Template DNA"
              : "Template DNA";

            return (
              <div key={variant.id} className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => onSelectVariant(variant)}
                  aria-pressed={isSelected}
                  aria-label={`Selecionar template ${variant.name}`}
                  className={cn(
                    "group relative w-full rounded-xl text-left transition-opacity motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                  )}
                >
                  <TemplateDnaRenderer
                    variant={variant}
                    values={previewValues}
                    brandLogoUrl={brandLogoUrl}
                    brandName={brandName}
                  />
                  {isSelected && (
                    <span className="absolute right-2 top-2 z-10 inline-flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="size-4" aria-hidden="true" />
                    </span>
                  )}
                </button>

                <div className="flex items-start justify-between gap-2 px-1">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {variant.name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {familyLabel}
                    </p>
                  </div>
                  <Badge variant="outline" className="shrink-0 text-xs">
                    {variant.aspect_ratio}
                  </Badge>
                </div>

                <Button
                  type="button"
                  variant={isSelected ? "default" : "outline"}
                  onClick={() => onSelectVariant(variant)}
                  className="h-11 min-h-11 w-full text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {isSelected ? "Template Selecionado" : "Usar Template"}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
