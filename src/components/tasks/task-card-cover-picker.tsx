import React, { useRef, useState } from "react";
import {
  Bookmark,
  Check,
  Crop,
  Flag,
  Flame,
  Heart,
  Image as ImageIcon,
  Loader2,
  Palette,
  Plane,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Target,
  Trash2,
  Trophy,
  Upload,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { uploadStoreMedia } from "@/services/storage.functions";
import {
  CARD_COLOR_PRESETS,
  KANBAN_COVER_ASPECT,
  KANBAN_ICON_PRESETS,
  SELECTABLE_CARD_COLORS,
  type CardColorToken,
  type CardCoverMode,
  type TaskCardCover,
} from "@/lib/tasks/card-appearance";
import type { TaskAttachmentItem } from "./task-types";

const ICON_COMPONENTS: Record<string, React.ComponentType<{ className?: string }>> = {
  star: Star,
  flame: Flame,
  sparkles: Sparkles,
  rocket: Rocket,
  target: Target,
  shield: Shield,
  plane: Plane,
  trophy: Trophy,
  heart: Heart,
  zap: Zap,
  flag: Flag,
  bookmark: Bookmark,
};

export function KanbanCardIconBadge({
  iconToken,
  iconImageUrl,
  label,
  className,
}: {
  iconToken?: string | null;
  iconImageUrl?: string | null;
  label?: string | null;
  className?: string;
}) {
  if (!iconToken && !iconImageUrl) return null;
  const IconComp = iconToken ? ICON_COMPONENTS[iconToken] : null;
  return (
    <span
      title={label || undefined}
      className={cn(
        "inline-flex items-center justify-center size-6 rounded-lg bg-background/90 border border-border/60 text-primary shrink-0 transition-transform hover:scale-110 motion-reduce:hover:scale-100",
        className,
      )}
    >
      {iconImageUrl ? (
        <img src={iconImageUrl} alt={label || "Ícone"} className="size-4 object-contain" />
      ) : IconComp ? (
        <IconComp className="size-3.5" />
      ) : (
        <Sparkles className="size-3.5" />
      )}
    </span>
  );
}

interface TaskCardCoverPickerProps {
  storeId: string;
  value?: TaskCardCover | null;
  attachments?: TaskAttachmentItem[];
  onChange: (next: TaskCardCover | null) => void;
  disabled?: boolean;
}

export function TaskCardCoverPicker({
  storeId,
  value,
  attachments = [],
  onChange,
  disabled = false,
}: TaskCardCoverPickerProps) {
  const [uploading, setUploading] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [pendingCropSrc, setPendingCropSrc] = useState<string | null>(null);
  const [pendingFileName, setPendingFileName] = useState<string>("kanban-cover.png");
  const fileRef = useRef<HTMLInputElement>(null);

  const activeMode: CardCoverMode = value?.mode || "none";
  const activeKind = value?.kind || "color";
  const activeColor: CardColorToken = value?.colorToken || "primary";
  const activeImageUrl = value?.imageUrl || null;
  const activeIconToken = value?.iconToken || null;
  const activeIconImageUrl = value?.iconImageUrl || null;
  const hasImage = Boolean(activeImageUrl);

  const imageAttachments = attachments.filter(
    (a) => a.mediaKind === "image" || /\.(png|jpe?g|webp|gif|avif)$/i.test(a.url || a.name),
  );

  // Permite COR + CAPA simultaneamente (preserva imageUrl ao escolher cor)
  const handleSelectColor = (token: CardColorToken) => {
    const nextMode: CardCoverMode = activeMode === "none" ? "header" : activeMode;
    onChange({
      ...(value || {}),
      mode: nextMode,
      kind: hasImage ? "image" : "color",
      colorToken: token,
      showColorWithImage: hasImage && token !== "none",
      imageUrl: hasImage ? activeImageUrl : null,
      attachmentId: hasImage ? value?.attachmentId || null : null,
      aspectRatio: KANBAN_COVER_ASPECT,
    });
  };

  const handleSelectMode = (mode: CardCoverMode) => {
    if (mode === "none") {
      onChange(null);
      return;
    }
    onChange({
      ...(value || {}),
      mode,
      kind: hasImage ? "image" : "color",
      colorToken: activeColor === "none" && !hasImage ? "primary" : activeColor,
      showColorWithImage: hasImage && activeColor !== "none",
      imageUrl: hasImage ? activeImageUrl : null,
      attachmentId: hasImage ? value?.attachmentId || null : null,
      aspectRatio: KANBAN_COVER_ASPECT,
    });
  };

  const handleSelectIcon = (token: string, label: string) => {
    const nextToken = activeIconToken === token ? null : token;
    const nextMode: CardCoverMode = activeMode === "none" ? "header" : activeMode;
    onChange({
      ...(value || {}),
      mode: nextMode,
      kind: hasImage ? "image" : "color",
      colorToken: hasImage ? activeColor : activeColor === "none" ? "primary" : activeColor,
      showColorWithImage: hasImage && activeColor !== "none",
      imageUrl: activeImageUrl,
      aspectRatio: KANBAN_COVER_ASPECT,
      iconToken: nextToken,
      iconLabel: nextToken ? label : null,
      iconImageUrl: null,
    });
  };

  const uploadCroppedBlob = async (blob: Blob) => {
    if (!storeId) return;
    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Falha ao ler imagem recortada."));
        reader.readAsDataURL(blob);
      });
      const safeName = pendingFileName.replace(/\.[a-z0-9]+$/i, "") + "-cropped.png";
      const res = await uploadStoreMedia({
        data: {
          fileName: safeName,
          fileType: "image/png",
          base64Data,
          bucket: "store-assets",
          storeId,
        },
      });
      if (!res?.url) throw new Error("URL de imagem não retornada.");
      const nextColor: CardColorToken = activeColor === "none" ? "none" : activeColor;
      onChange({
        ...(value || {}),
        mode: activeMode === "none" ? "header" : activeMode,
        kind: "image",
        imageUrl: res.url,
        colorToken: nextColor,
        showColorWithImage: nextColor !== "none",
        aspectRatio: KANBAN_COVER_ASPECT,
      });
      setCropOpen(false);
      setPendingCropSrc(null);
      toast.success("Capa recortada e aplicada ao card");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar imagem recortada");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleUploadCover = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !storeId) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Envie uma imagem válida (JPG, PNG ou WebP).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("A imagem de capa deve ter no máximo 10 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPendingFileName(file.name || "kanban-cover.png");
      setPendingCropSrc(String(reader.result || ""));
      setCropOpen(true);
    };
    reader.onerror = () => toast.error("Falha ao ler arquivo selecionado.");
    reader.readAsDataURL(file);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="space-y-4">
      {/* Prévia Real (Proporção 21:9 idêntica ao Kanban e Dossiê) */}
      {(hasImage || activeMode !== "none") && (
        <div
          className={cn(
            "rounded-xl border overflow-hidden",
            activeMode === "full" && activeColor !== "none"
              ? cn(CARD_COLOR_PRESETS[activeColor].fullCardClass, CARD_COLOR_PRESETS[activeColor].fullBorderClass)
              : "bg-card border-border/70",
          )}
        >
          {hasImage && activeImageUrl && (
            <div className="relative w-full aspect-banner-hero bg-muted overflow-hidden">
              <img src={activeImageUrl} alt="Prévia da capa" className="w-full h-full object-cover" />
              {activeColor !== "none" && (
                <div className={cn("absolute inset-x-0 bottom-0 h-1.5", CARD_COLOR_PRESETS[activeColor].headerBarClass)} />
              )}
              {(activeIconToken || activeIconImageUrl) && (
                <div className="absolute left-2 bottom-2.5">
                  <KanbanCardIconBadge iconToken={activeIconToken} iconImageUrl={activeIconImageUrl} label={value?.iconLabel} />
                </div>
              )}
            </div>
          )}
          {!hasImage && activeMode === "header" && activeColor !== "none" && (
            <div className={cn("h-2.5 w-full", CARD_COLOR_PRESETS[activeColor].headerBarClass)} />
          )}
          <div className="px-3 py-2 flex items-center gap-2">
            {!hasImage && (activeIconToken || activeIconImageUrl) && (
              <KanbanCardIconBadge iconToken={activeIconToken} iconImageUrl={activeIconImageUrl} label={value?.iconLabel} />
            )}
            <div className="h-2 w-2/3 rounded bg-foreground/15" />
          </div>
        </div>
      )}

      {/* Estilo da Capa (Topo vs Card Colorido) */}
      <div className="space-y-2">
        <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
          Estilo de Exibição
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleSelectMode("header")}
            className={cn(
              "flex flex-col items-start gap-2 p-2 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11",
              activeMode === "header"
                ? "border-primary bg-primary/5"
                : "border-border/70 bg-background hover:bg-muted/40",
            )}
          >
            <div className="w-full h-8 rounded-md border border-border/60 bg-card overflow-hidden flex flex-col">
              <div className={cn("h-3 w-full", CARD_COLOR_PRESETS[activeColor].headerBarClass)} />
              <div className="flex-1 p-1 space-y-1">
                <div className="h-1 w-2/3 rounded bg-muted" />
              </div>
            </div>
            <span className="text-2xs font-semibold text-foreground">Faixa / Topo</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => handleSelectMode("full")}
            className={cn(
              "flex flex-col items-start gap-2 p-2 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11",
              activeMode === "full" && activeKind === "color"
                ? "border-primary bg-primary/5"
                : "border-border/70 bg-background hover:bg-muted/40",
            )}
          >
            <div
              className={cn(
                "w-full h-8 rounded-md border p-1 flex flex-col justify-end",
                CARD_COLOR_PRESETS[activeColor].fullCardClass,
                CARD_COLOR_PRESETS[activeColor].fullBorderClass,
              )}
            >
              <div className="h-1 w-2/3 rounded bg-foreground/30" />
            </div>
            <span className="text-2xs font-semibold text-foreground">Cor no Card</span>
          </button>
        </div>
      </div>

      {/* Paleta Semântica de Cores */}
      <div className="space-y-2">
        <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
          <Palette className="size-3" />
          <span>Cor do Card</span>
        </span>
        <div className="flex flex-wrap gap-2">
          {SELECTABLE_CARD_COLORS.map((token) => {
            const preset = CARD_COLOR_PRESETS[token];
            const selected = activeMode !== "none" && activeColor === token;
            return (
              <button
                key={token}
                type="button"
                disabled={disabled}
                onClick={() => handleSelectColor(token)}
                title={preset.label}
                aria-label={`Cor ${preset.label}`}
                aria-pressed={selected}
                className={cn(
                  "size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg border flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  preset.swatchClass,
                  selected && "ring-2 ring-offset-2 ring-ring",
                )}
              >
                {selected && <Check className="size-3.5 text-primary-foreground" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Capa de Imagem (Upload ou Anexo Existente) */}
      <div className="space-y-2">
        <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
          <ImageIcon className="size-3" />
          <span>Capa de Imagem</span>
        </span>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleUploadCover(e.target.files)}
          className="hidden"
        />

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || uploading}
            onClick={() => fileRef.current?.click()}
            className="flex-1 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium gap-2 cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
            ) : (
              <Upload className="size-3.5" />
            )}
            <span>{uploading ? "Enviando..." : hasImage ? "Trocar e recortar capa" : "Enviar e recortar capa"}</span>
          </Button>
          {hasImage && activeImageUrl && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || uploading}
              onClick={() => {
                setPendingFileName("kanban-cover-recrop.png");
                setPendingCropSrc(activeImageUrl);
                setCropOpen(true);
              }}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-medium gap-2 cursor-pointer shrink-0"
              title="Reajustar recorte da capa"
            >
              <Crop className="size-3.5" />
              <span>Recortar</span>
            </Button>
          )}
        </div>

        {imageAttachments.length > 0 && (
          <div className="space-y-1">
            <span className="text-3xs text-muted-foreground block">Anexos deste card</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {imageAttachments.slice(0, 6).map((att) => {
                const isSelected = activeKind === "image" && activeImageUrl === att.url;
                return (
                  <button
                    key={att.id || att.url}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onChange({
                        mode: "header",
                        kind: "image",
                        imageUrl: att.url,
                        attachmentId: att.id,
                        colorToken: activeColor,
                      })
                    }
                    className={cn(
                      "aspect-video rounded-lg overflow-hidden border bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected ? "border-primary ring-2 ring-primary/30" : "border-border/70",
                    )}
                    title={`Usar ${att.name} como capa`}
                  >
                    <img src={att.url} alt={att.name} className="size-full object-cover" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Ícone / Destaque Interativo no Card */}
      <div className="space-y-2">
        <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
          Ícone / Selo do Card
        </span>
        <div className="grid grid-cols-6 gap-2"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
          {KANBAN_ICON_PRESETS.map((preset) => {
            const IconComp = ICON_COMPONENTS[preset.token];
            const isSelected = activeIconToken === preset.token;
            return (
              <button
                key={preset.token}
                type="button"
                disabled={disabled}
                onClick={() => handleSelectIcon(preset.token, preset.label)}
                title={preset.label}
                aria-label={`Ícone ${preset.label}`}
                aria-pressed={isSelected}
                className={cn(
                  "h-11 sm:h-11 rounded-lg border flex items-center justify-center transition-transform cursor-pointer hover:scale-105 motion-reduce:hover:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/60 bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                <IconComp className="size-4" />
              </button>
            );
          })}
        </div>
      </div>

      {activeMode !== "none" && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => onChange(null)}
          className="w-full h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-2 cursor-pointer"
        >
          <Trash2 className="size-3.5" />
          <span>Remover capa, cor e ícone</span>
        </Button>
      )}

      {/* Modal Real de Recorte de Capa (21:9 exato = Kanban & Dossiê) */}
      <ImageCropperDialog
        open={cropOpen}
        onOpenChange={(next) => {
          setCropOpen(next);
          if (!next) setPendingCropSrc(null);
        }}
        imageSrc={pendingCropSrc}
        aspect={KANBAN_COVER_ASPECT}
        lockAspect
        title="Recortar Capa do Card (21:9)"
        description="O enquadramento abaixo será exibido exatamente igual no Kanban e no topo do card."
        onCropComplete={uploadCroppedBlob}
      />
    </div>
  );
}
