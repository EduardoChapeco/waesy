import { useState, useRef, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Download,
  Copy,
  Share2,
  Star,
  Smartphone,
  Square,
  Monitor,
  Check,
  Layers,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  TemplateDnaGalleryPanel,
  type TemplateDnaVariantItem,
} from "@/components/studio/TemplateDnaGalleryPanel";
import { TemplateDnaRenderer } from "@/components/studio/TemplateDnaRenderer";

export type SocialCardFormat = "stories" | "feed" | "threads";
export type SocialCardNiche = "product" | "travel" | "classified" | "news";

export interface SocialCardData {
  title: string;
  subtitle?: string;
  priceFormatted?: string;
  badge?: string;
  imageUrl?: string;
  storeName?: string;
  niche?: SocialCardNiche;
}

interface SocialCardGeneratorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: SocialCardData;
  brandLogoUrl?: string | null;
  onSelectTemplateDnaVariant?: (variant: TemplateDnaVariantItem) => void;
}

const FORMAT_CONFIGS = {
  stories: {
    label: "Stories Vertical (9:16)",
    ratioLabel: "9:16",
    width: 1080,
    height: 1920,
    icon: Smartphone,
  },
  feed: {
    label: "Feed Quadrado (1:1)",
    ratioLabel: "1:1",
    width: 1080,
    height: 1080,
    icon: Square,
  },
  threads: {
    label: "Microblog e Notícias (16:9)",
    ratioLabel: "16:9",
    width: 1200,
    height: 675,
    icon: Monitor,
  },
};

export function SocialCardGeneratorModal({
  open,
  onOpenChange,
  data,
  brandLogoUrl,
  onSelectTemplateDnaVariant,
}: SocialCardGeneratorModalProps) {
  const [modalMode, setModalMode] = useState<"canvas" | "dna">("canvas");
  const [selectedDnaVariant, setSelectedDnaVariant] = useState<TemplateDnaVariantItem | null>(null);
  const [format, setFormat] = useState<SocialCardFormat>("stories");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  // Renderiza no Canvas sempre que o formato ou os dados mudarem
  useEffect(() => {
    if (!open || modalMode !== "canvas") return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cfg = FORMAT_CONFIGS[format];
    canvas.width = cfg.width;
    canvas.height = cfg.height;

    // Fundo elegante escuro editorial
    const gradient = ctx.createLinearGradient(0, 0, 0, cfg.height);
    // design-lint-ignore DL-01 reason:"Cores de renderizacao 2D de canvas" expiry:"2030-01-01"
    gradient.addColorStop(0, "#121214");
    // design-lint-ignore DL-01 reason:"Cores de renderizacao 2D de canvas" expiry:"2030-01-01"
    gradient.addColorStop(0.6, "#18181b");
    // design-lint-ignore DL-01 reason:"Cores de renderizacao 2D de canvas" expiry:"2030-01-01"
    gradient.addColorStop(1, "#09090b");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, cfg.width, cfg.height);

    // Borda interna sutil HIG
    // design-lint-ignore DL-01 reason:"Borda translúcida em contexto 2D de canvas" expiry:"2030-01-01"
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, cfg.width - 64, cfg.height - 64);

    const drawContent = (loadedImg?: HTMLImageElement) => {
      // 1. Imagem de Destaque
      if (loadedImg) {
        ctx.save();
        if (format === "stories") {
          const imgH = cfg.height * 0.52;
          ctx.beginPath();
          ctx.roundRect(64, 120, cfg.width - 128, imgH, 32);
          ctx.clip();
          ctx.drawImage(loadedImg, 64, 120, cfg.width - 128, imgH);
        } else if (format === "feed") {
          const imgH = cfg.height * 0.55;
          ctx.beginPath();
          ctx.roundRect(64, 100, cfg.width - 128, imgH, 24);
          ctx.clip();
          ctx.drawImage(loadedImg, 64, 100, cfg.width - 128, imgH);
        } else {
          const imgW = (cfg.width - 128) * 0.45;
          ctx.beginPath();
          ctx.roundRect(64, 64, imgW, cfg.height - 128, 20);
          ctx.clip();
          ctx.drawImage(loadedImg, 64, 64, imgW, cfg.height - 128);
        }
        ctx.restore();
      }

      // 2. Badge de Nicho / Loja
      const badgeY =
        format === "stories"
          ? cfg.height * 0.6
          : format === "feed"
          ? cfg.height * 0.7
          : 120;
      const textX = format === "threads" && loadedImg ? cfg.width * 0.5 : 64;

      // design-lint-ignore DL-01 reason:"Cor de badge em contexto 2D de canvas" expiry:"2030-01-01"
      ctx.fillStyle = "#f59e0b";
      ctx.font = "bold 28px -apple-system, BlinkMacSystemFont, 'Inter', sans-serif";
      const badgeText = data.badge || data.storeName || "Waesy Oficial";
      ctx.fillText(badgeText.toUpperCase(), textX, badgeY);

      // 3. Título Principal
      // design-lint-ignore DL-01 reason:"Cor de titulo em contexto 2D de canvas" expiry:"2030-01-01"
      ctx.fillStyle = "#ffffff";
      ctx.font = `bold ${
        format === "stories" ? 64 : format === "feed" ? 54 : 44
      }px -apple-system, BlinkMacSystemFont, 'Inter', sans-serif`;

      const titleWords = data.title.split(" ");
      let line = "";
      let currentY = badgeY + (format === "stories" ? 80 : 70);
      const maxLineWidth =
        format === "threads" && loadedImg ? cfg.width * 0.45 : cfg.width - 128;

      for (const word of titleWords) {
        const testLine = line + word + " ";
        const metrics = ctx.measureText(testLine);
        if (metrics.width > maxLineWidth && line !== "") {
          ctx.fillText(line, textX, currentY);
          line = word + " ";
          currentY += format === "stories" ? 80 : 64;
        } else {
          line = testLine;
        }
      }
      ctx.fillText(line, textX, currentY);

      // 4. Preço em Destaque
      if (data.priceFormatted) {
        currentY += 80;
        // design-lint-ignore DL-01 reason:"Cor de preco em contexto 2D de canvas" expiry:"2030-01-01"
        ctx.fillStyle = "#10b981";
        ctx.font = "bold 58px -apple-system, BlinkMacSystemFont, 'Inter', sans-serif";
        ctx.fillText(data.priceFormatted, textX, currentY);
      }

      // 5. Rodapé da Plataforma (Watermark sóbria)
      // design-lint-ignore DL-01 reason:"Cor de rodape em contexto 2D de canvas" expiry:"2030-01-01"
      ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
      ctx.font = "24px -apple-system, BlinkMacSystemFont, 'Inter', sans-serif";
      const footerY = cfg.height - 70;
      ctx.fillText(
        "Disponível na plataforma Waesy • Saiba mais no link",
        textX,
        footerY
      );
    };

    if (data.imageUrl) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = data.imageUrl;
      img.onload = () => drawContent(img);
      img.onerror = () => drawContent();
    } else {
      drawContent();
    }
  }, [open, modalMode, format, data]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `social-card-${format}-${Date.now()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    toast.success("Imagem exportada com sucesso!");
  };

  const handleCopy = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        setIsCopied(true);
        toast.success("Imagem copiada para a área de transferência!");
        setTimeout(() => setIsCopied(false), 2000);
      });
    } catch {
      handleDownload();
    }
  };

  const handleNativeShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!navigator.share) {
      handleDownload();
      return;
    }
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], "post.png", { type: "image/png" });
      try {
        await navigator.share({
          title: data.title,
          text: `${data.title} ${data.priceFormatted ? `— ${data.priceFormatted}` : ""}`,
          files: [file],
        });
      } catch {
        // Usuário cancelou
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "rounded-lg p-6 max-h-dvh overflow-y-auto",
          modalMode === "dna" ? "max-w-4xl" : "max-w-2xl",
        )}
      >
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <Star className="size-4 text-warning-strong" /> Gerador Social Studio
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Gere cards gráficos em alta resolução prontos para Stories, Feed ou Microblog.
          </DialogDescription>
        </DialogHeader>

        {/* Seletor de Modo: Canvas clássico ou Templates DNA (102+) */}
        <div
          role="tablist"
          aria-label="Modo do Social Studio"
          className="grid grid-cols-2 gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={modalMode === "canvas"}
            onClick={() => setModalMode("canvas")}
            className={cn(
              "flex h-11 min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
              modalMode === "canvas"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            <Smartphone className="size-4" aria-hidden="true" />
            <span>Cards Rápidos</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modalMode === "dna"}
            onClick={() => setModalMode("dna")}
            className={cn(
              "flex h-11 min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
              modalMode === "dna"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            <Layers className="size-4" aria-hidden="true" />
            <span>Templates DNA (102+)</span>
          </button>
        </div>

        {modalMode === "dna" ? (
          <div className="space-y-4">
            {selectedDnaVariant && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-muted/40 p-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-16 shrink-0">
                    <TemplateDnaRenderer
                      variant={selectedDnaVariant}
                      brandLogoUrl={brandLogoUrl}
                      brandName={data.storeName}
                      values={{
                        title: data.title,
                        headline: data.title,
                        subtitle: data.subtitle,
                        price: data.priceFormatted,
                        badge: data.badge,
                        image: data.imageUrl,
                        cover: data.imageUrl,
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {selectedDnaVariant.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Formato {selectedDnaVariant.aspect_ratio} selecionado
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedDnaVariant(null)}
                  className="h-11 min-h-11 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Limpar seleção
                </Button>
              </div>
            )}

            <TemplateDnaGalleryPanel
              selectedVariantId={selectedDnaVariant?.id ?? null}
              brandLogoUrl={brandLogoUrl}
              brandName={data.storeName}
              previewValues={{
                title: data.title,
                headline: data.title,
                subtitle: data.subtitle,
                price: data.priceFormatted,
                badge: data.badge,
                image: data.imageUrl,
                cover: data.imageUrl,
              }}
              onSelectVariant={(variant) => {
                setSelectedDnaVariant(variant);
                onSelectTemplateDnaVariant?.(variant);
                toast.success(`Template "${variant.name}" selecionado.`);
              }}
            />
          </div>
        ) : (
          <>
        {/* Seletor de Formato (Apple HIG) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 py-2">
          {(Object.keys(FORMAT_CONFIGS) as SocialCardFormat[]).map((f) => {
            const item = FORMAT_CONFIGS[f];
            const Icon = item.icon;
            const isSelected = format === f;

            return (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={cn(
                  "p-3 min-h-11 rounded-lg border text-center transition-colors motion-reduce:transition-none flex flex-col items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground",
                  isSelected
                    ? "border-foreground bg-foreground/5"
                    : "border-border/60 hover:border-border text-muted-foreground"
                )}
              >
                <Icon
                  className={cn(
                    "size-4",
                    isSelected ? "text-foreground" : "text-muted-foreground"
                  )}
                />
                <span className="text-xs font-semibold text-foreground">{item.label}</span>
                <Badge variant="secondary" className="text-xs px-2">
                  {item.ratioLabel}
                </Badge>
              </button>
            );
          })}
        </div>

        {/* Preview do Canvas */}
        <div className="flex items-center justify-center p-4 bg-muted/30 rounded-lg border border-border/60 min-h-80 max-h-110 overflow-hidden">
          <canvas
            ref={canvasRef}
            className={cn(
              "rounded-lg object-contain max-h-96 w-auto transition-opacity motion-reduce:transition-none border border-border/40",
              format === "stories"
                ? "aspect-9/16"
                : format === "feed"
                ? "aspect-square"
                : "aspect-16/9"
            )}
          />
        </div>

        {/* Ações Diretas */}
        <div className="flex items-center justify-between pt-3 border-t border-border/60">
          <Button
            variant="outline"
            className="h-11 min-h-11 rounded-lg text-xs font-medium cursor-pointer focus-visible:ring-2 focus-visible:ring-foreground"
            onClick={handleCopy}
          >
            {isCopied ? (
              <Check className="size-3.5 mr-1 text-emerald-500" />
            ) : (
              <Copy className="size-3.5 mr-1" />
            )}
            {isCopied ? "Copiado!" : "Copiar Imagem"}
          </Button>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="h-11 min-h-11 rounded-lg text-xs font-medium cursor-pointer focus-visible:ring-2 focus-visible:ring-foreground"
              onClick={handleNativeShare}
            >
              <Share2 className="size-3.5 mr-1" /> Compartilhar
            </Button>
            <Button
              className="h-11 min-h-11 rounded-lg text-xs font-semibold bg-foreground text-background cursor-pointer focus-visible:ring-2 focus-visible:ring-foreground"
              onClick={handleDownload}
            >
              <Download className="size-3.5 mr-1" /> Baixar PNG
            </Button>
          </div>
        </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
