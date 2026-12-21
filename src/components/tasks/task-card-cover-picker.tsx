import React, { useRef, useState } from "react";
import { Check, Image as ImageIcon, Loader2, Palette, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { uploadStoreMedia } from "@/services/storage.functions";
import {
  CARD_COLOR_PRESETS,
  SELECTABLE_CARD_COLORS,
  type CardColorToken,
  type CardCoverMode,
  type TaskCardCover,
} from "@/lib/tasks/card-appearance";
import type { TaskAttachmentItem } from "./task-types";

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
  const fileRef = useRef<HTMLInputElement>(null);

  const activeMode: CardCoverMode = value?.mode || "none";
  const activeKind = value?.kind || "color";
  const activeColor: CardColorToken = value?.colorToken || "primary";
  const activeImageUrl = value?.imageUrl || null;

  const imageAttachments = attachments.filter(
    (a) => a.mediaKind === "image" || /\.(png|jpe?g|webp|gif|avif)$/i.test(a.url || a.name),
  );

  const handleSelectColor = (token: CardColorToken) => {
    const nextMode: CardCoverMode = activeMode === "none" ? "header" : activeMode;
    onChange({
      mode: nextMode,
      kind: "color",
      colorToken: token,
      imageUrl: null,
      attachmentId: null,
    });
  };

  const handleSelectMode = (mode: CardCoverMode) => {
    if (mode === "none") {
      onChange(null);
      return;
    }
    if (activeKind === "image" && activeImageUrl) {
      onChange({
        mode: "header",
        kind: "image",
        imageUrl: activeImageUrl,
        attachmentId: value?.attachmentId || null,
        colorToken: activeColor,
      });
      return;
    }
    onChange({
      mode,
      kind: "color",
      colorToken: activeColor === "none" ? "primary" : activeColor,
      imageUrl: null,
    });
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
    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Falha ao ler arquivo."));
        reader.readAsDataURL(file);
      });
      const res = await uploadStoreMedia({
        data: {
          fileName: file.name,
          fileType: file.type,
          base64Data,
          bucket: "store-assets",
          storeId,
        },
      });
      if (!res?.url) throw new Error("URL de imagem não retornada.");
      onChange({
        mode: "header",
        kind: "image",
        imageUrl: res.url,
        colorToken: activeColor,
      });
      toast.success("Capa aplicada ao card");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar imagem de capa");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="space-y-4">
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
            const selected = activeMode !== "none" && activeKind === "color" && activeColor === token;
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

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || uploading}
          onClick={() => fileRef.current?.click()}
          className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-medium gap-2 cursor-pointer"
        >
          {uploading ? (
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
          ) : (
            <Upload className="size-3.5" />
          )}
          <span>{uploading ? "Enviando imagem..." : "Enviar imagem de capa"}</span>
        </Button>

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
          <span>Remover capa e cor</span>
        </Button>
      )}
    </div>
  );
}
