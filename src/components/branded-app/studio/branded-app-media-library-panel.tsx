import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Image as ImageIcon, RefreshCw, Search, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import { MediaUploader } from "@/components/admin/builder/MediaUploader";
import { listMediaAssets } from "@/services/builder.functions";
import { cn } from "@/lib/utils";

export interface BrandedAppMediaLibraryPanelProps {
  storeId: string;
  hasSelectedSection?: boolean;
  onApplyAsLogo?: (url: string) => void;
  onApplyAsCover?: (url: string) => void;
  onApplyToSelectedSection?: (url: string) => void;
}

interface MediaAssetRecord {
  id: string;
  url?: string | null;
  public_url?: string | null;
  file_name?: string | null;
  filename?: string | null;
  alt_text?: string | null;
  mime_type?: string | null;
  media_type?: string | null;
  created_at?: string | null;
}

function resolveAssetUrl(asset: MediaAssetRecord): string {
  return String(asset.public_url || asset.url || "").trim();
}

function isVideoAsset(asset: MediaAssetRecord, url: string): boolean {
  const mime = String(asset.mime_type || asset.media_type || "").toLowerCase();
  if (mime.startsWith("video/") || mime === "video") return true;
  return /\.(mp4|webm|mov|ogg)(\?|$)/i.test(url);
}

export function BrandedAppMediaLibraryPanel({
  storeId,
  hasSelectedSection = false,
  onApplyAsLogo,
  onApplyAsCover,
  onApplyToSelectedSection,
}: BrandedAppMediaLibraryPanelProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "image" | "video">("all");
  const [quickUploadUrl, setQuickUploadUrl] = useState("");

  const {
    data: rawAssets,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["studio-media-assets", storeId],
    queryFn: () => listMediaAssets(),
    enabled: Boolean(storeId),
  });

  const assets = useMemo<MediaAssetRecord[]>(() => {
    const list = Array.isArray(rawAssets) ? (rawAssets as MediaAssetRecord[]) : [];
    const q = search.trim().toLowerCase();
    return list.filter((item) => {
      const url = resolveAssetUrl(item);
      if (!url) return false;
      const video = isVideoAsset(item, url);
      if (kindFilter === "image" && video) return false;
      if (kindFilter === "video" && !video) return false;
      if (!q) return true;
      const hay = `${item.file_name || ""} ${item.filename || ""} ${item.alt_text || ""} ${url}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rawAssets, search, kindFilter]);

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("URL da mídia copiada!");
    } catch {
      toast.error("Não foi possível copiar a URL.");
    }
  };

  return (
    <div data-testid="branded-app-media-library" className="space-y-5">
      <section className="space-y-3 pb-5 border-b border-border/60">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">Enviar Nova Mídia</h3>
          <Button
            type="button"
            variant="ghost"
            onClick={() => refetch()}
            aria-label="Atualizar banco de mídias"
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="size-4" />
          </Button>
        </div>

        <MediaUploader
          value={quickUploadUrl}
          onChange={(url) => {
            setQuickUploadUrl(url);
            if (url) {
              queryClient.invalidateQueries({ queryKey: ["studio-media-assets", storeId] });
            }
          }}
          bucket="store-assets"
          folder="builder"
          label="Arquivo de Imagem ou Vídeo"
        />

        {quickUploadUrl && (
          <div className="flex flex-wrap items-center gap-2">
            {onApplyAsLogo && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onApplyAsLogo(quickUploadUrl)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Usar Logo
              </Button>
            )}
            {onApplyAsCover && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onApplyAsCover(quickUploadUrl)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Usar Capa
              </Button>
            )}
            {hasSelectedSection && onApplyToSelectedSection && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onApplyToSelectedSection(quickUploadUrl)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Usar Seção
              </Button>
            )}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">Banco de Mídias</h3>
          <Badge variant="outline" className="font-mono text-xs">
            {assets.length} itens
          </Badge>
        </div>

        <div className="relative">
          <Search className="size-4 text-muted-foreground absolute left-3 top-3.5" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar arquivo ou descrição..."
            aria-label="Buscar no banco de mídias"
            className="h-11 min-h-11 pl-9 rounded-xl text-xs bg-background"
          />
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-muted/50 p-1">
          {(
            [
              { id: "all", label: "Todos" },
              { id: "image", label: "Imagens" },
              { id: "video", label: "Vídeos" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setKindFilter(item.id)}
              className={cn(
                "flex-1 h-11 min-h-11 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                kindFilter === item.id
                  ? "bg-background text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
        ) : isError ? (
          <ErrorState
            title="Erro ao carregar mídias"
            description="Não foi possível consultar o banco de mídias desta loja."
            onRetry={() => refetch()}
          />
        ) : assets.length === 0 ? (
          <EmptyState
            title="Nenhuma mídia salva"
            description="Envie imagens acima para reutilizar no logo, capa e seções."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {assets.map((asset) => {
              const url = resolveAssetUrl(asset);
              const video = isVideoAsset(asset, url);
              const label =
                asset.file_name || asset.filename || asset.alt_text || "Arquivo de mídia";
              return (
                <article
                  key={asset.id}
                  className="rounded-xl border border-border bg-background overflow-hidden flex flex-col justify-between"
                >
                  <div className="aspect-4/3 w-full bg-muted/40 overflow-hidden relative flex items-center justify-center">
                    {video ? (
                      <video
                        src={url}
                        muted
                        playsInline
                        className="size-full object-cover"
                      />
                    ) : (
                      <img
                        src={url}
                        alt={asset.alt_text || label}
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    )}
                    <span className="absolute top-2 left-2 px-2 py-1 rounded-md bg-background/90 text-foreground text-2xs font-semibold inline-flex items-center gap-1">
                      {video ? (
                        <Video className="size-3" />
                      ) : (
                        <ImageIcon className="size-3" />
                      )}
                      <span>{video ? "Vídeo" : "Imagem"}</span>
                    </span>
                  </div>

                  <div className="p-3 space-y-2">
                    <p className="text-xs font-semibold text-foreground truncate" title={label}>
                      {label}
                    </p>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleCopyUrl(url)}
                        aria-label={`Copiar URL de ${label}`}
                        className="h-11 min-h-11 px-2 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Copy className="size-3.5" />
                        <span>Copiar</span>
                      </Button>
                      {!video && onApplyAsLogo && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => onApplyAsLogo(url)}
                          className="h-11 min-h-11 px-2 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Logo
                        </Button>
                      )}
                      {!video && onApplyAsCover && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => onApplyAsCover(url)}
                          className="h-11 min-h-11 px-2 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Capa
                        </Button>
                      )}
                      {hasSelectedSection && onApplyToSelectedSection && (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => onApplyToSelectedSection(url)}
                          className="h-11 min-h-11 px-2 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Seção
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
