import React, { useRef, useState } from "react";
import {
  Paperclip,
  UploadCloud,
  FileText,
  FileSpreadsheet,
  Film,
  Music,
  Image as ImageIcon,
  Download,
  ExternalLink,
  Trash2,
  Link2,
  Copy,
  Check,
  Plus,
  Loader2,
  Palette,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { uploadStoreMedia } from "@/services/storage.functions";
import {
  TASK_FILE_ACCEPT_ATTR,
  classifyTaskMediaKind,
  formatFileSizeLabel,
  validateTaskAttachmentFile,
  validateTaskExternalUrl,
  type TaskAttachmentItem,
  type TaskLinkItem,
} from "@/lib/tasks/pipe-engine";

interface UploadProgressItem {
  id: string;
  name: string;
  percent: number;
}

export interface TaskMediaAttachmentsPanelProps {
  storeId: string;
  attachments: TaskAttachmentItem[];
  onChange: (next: TaskAttachmentItem[]) => Promise<void> | void;
  onSetAsCover?: (attachment: TaskAttachmentItem) => void;
  currentCoverUrl?: string | null;
  disabled?: boolean;
  compact?: boolean;
  bucket?: "task-attachments" | "support-attachments";
}

export function TaskMediaAttachmentsPanel({
  storeId,
  attachments,
  onChange,
  onSetAsCover,
  currentCoverUrl = null,
  disabled = false,
  compact = false,
  bucket = "task-attachments",
}: TaskMediaAttachmentsPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingItems, setUploadingItems] = useState<UploadProgressItem[]>([]);

  const readFileAsDataUrl = (file: File, onProgress: (pct: number) => void) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.min(60, Math.round((ev.loaded / ev.total) * 60)));
        }
      };
      reader.onerror = () => reject(new Error(`Falha ao ler ${file.name}.`));
      reader.onload = () => resolve(String(reader.result || ""));
      reader.readAsDataURL(file);
    });

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (files.length === 0 || disabled) return;

    const uploaded: TaskAttachmentItem[] = [];

    for (const file of files) {
      const check = validateTaskAttachmentFile({
        name: file.name,
        type: file.type,
        size: file.size,
      });
      if (!check.valid) {
        toast.error(`${file.name}: ${check.error}`);
        continue;
      }

      const tempId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setUploadingItems((prev) => [...prev, { id: tempId, name: file.name, percent: 15 }]);

      try {
        const base64Data = await readFileAsDataUrl(file, (pct) => {
          setUploadingItems((prev) =>
            prev.map((item) => (item.id === tempId ? { ...item, percent: pct } : item)),
          );
        });

        setUploadingItems((prev) =>
          prev.map((item) => (item.id === tempId ? { ...item, percent: 75 } : item)),
        );

        const res = await uploadStoreMedia({
          data: {
            fileName: file.name,
            fileType: check.normalizedMime,
            base64Data,
            bucket,
            storeId: storeId || undefined,
          },
        });

        if (!res?.url) {
          throw new Error("URL do arquivo não retornada pelo Storage.");
        }

        setUploadingItems((prev) =>
          prev.map((item) => (item.id === tempId ? { ...item, percent: 100 } : item)),
        );

        uploaded.push({
          id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name.slice(0, 140),
          url: res.url,
          mimeType: check.normalizedMime,
          sizeBytes: file.size,
          mediaKind: check.mediaKind,
          storageBucket: res.bucket || bucket,
          storagePath: res.path,
          addedAt: new Date().toISOString(),
        });
      } catch (err: any) {
        toast.error(`${file.name}: ${err?.message || "Falha no upload."}`);
      } finally {
        setUploadingItems((prev) => prev.filter((item) => item.id !== tempId));
      }
    }

    if (inputRef.current) inputRef.current.value = "";

    if (uploaded.length > 0) {
      await onChange([...attachments, ...uploaded]);
    }
  };

  const handleRemoveWithUndo = async (att: TaskAttachmentItem) => {
    const previous = [...attachments];
    const next = attachments.filter((item) => item.id !== att.id);
    await onChange(next);
    toast("Anexo removido", {
      description: att.name,
      action: {
        label: "Desfazer",
        onClick: () => {
          void onChange(previous);
        },
      },
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Paperclip className="size-4 text-primary shrink-0" />
          <span className="text-xs font-semibold text-foreground">Mídias e Anexos</span>
          {attachments.length > 0 && (
            <span className="text-xs font-mono text-muted-foreground tabular-nums">
              ({attachments.length})
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || uploadingItems.length > 0}
          onClick={() => inputRef.current?.click()}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UploadCloud className="size-3.5" />
          <span>Enviar arquivos</span>
        </Button>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={TASK_FILE_ACCEPT_ATTR}
        disabled={disabled}
        onChange={(e) => {
          if (e.target.files) void handleUploadFiles(e.target.files);
        }}
        className="hidden"
      />

      {/* Área de Arrastar e Soltar (Zero Containeritis — contorno tracejado leve) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          if (!disabled && e.dataTransfer.files?.length) {
            void handleUploadFiles(e.dataTransfer.files);
          }
        }}
        className={cn(
          "rounded-xl border border-dashed transition-colors cursor-pointer flex flex-col items-center justify-center text-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compact ? "px-3 py-3" : "px-4 py-4",
          isDragging
            ? "border-primary bg-primary/5 text-primary"
            : "border-border/80 bg-muted/20 text-muted-foreground hover:border-foreground/40",
          disabled && "opacity-50 pointer-events-none",
        )}
      >
        <UploadCloud className="size-4 text-muted-foreground" />
        <span className="text-xs font-medium text-foreground">
          Arraste arquivos ou clique para enviar
        </span>
        <span className="text-2xs text-muted-foreground">
          Imagens, PDF, DOCX, XLSX, CSV, áudio ou vídeo (até 20 MB)
        </span>
      </div>

      {/* Progresso de Upload por Arquivo */}
      {uploadingItems.length > 0 && (
        <div className="space-y-2">
          {uploadingItems.map((up) => (
            <div key={up.id} className="space-y-1 px-3 py-2 rounded-lg bg-muted/30">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 min-w-0 truncate text-foreground font-medium">
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none text-primary shrink-0" />
                  <span className="truncate">{up.name}</span>
                </span>
                <span className="font-mono text-2xs text-muted-foreground tabular-nums shrink-0">
                  {up.percent}%
                </span>
              </div>
              <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-colors duration-200 rounded-full"
                  style={{ width: `${up.percent}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lista de Mídias & Previews Inline */}
      {attachments.length > 0 && (
        <div className="space-y-2">
          {attachments.map((att) => {
            const kind = att.mediaKind || classifyTaskMediaKind(att.mimeType, att.name || att.url);
            const sizeText = formatFileSizeLabel(att.sizeBytes);
            const isSpreadsheet = /\.(xlsx?|csv)$/i.test(att.name);

            return (
              <div
                key={att.id}
                className="rounded-xl border border-border/60 bg-background overflow-hidden"
              >
                {/* Preview Inline para Imagem, Vídeo ou Áudio */}
                {kind === "image" && (
                  <div className="aspect-video max-h-48 w-full bg-muted overflow-hidden border-b border-border/50">
                    <img
                      src={att.url}
                      alt={att.name}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </div>
                )}

                {kind === "video" && (
                  <div className="bg-muted border-b border-border/50">
                    <video
                      src={att.url}
                      controls
                      preload="metadata"
                      className="w-full max-h-56"
                    />
                  </div>
                )}

                {kind === "audio" && (
                  <div className="px-3 pt-3 pb-2 border-b border-border/50 bg-muted/20">
                    <audio src={att.url} controls preload="metadata" className="w-full h-10" />
                  </div>
                )}

                {/* Linha de Metadados + Ações */}
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {kind === "image" ? (
                      <ImageIcon className="size-4 text-primary shrink-0" />
                    ) : kind === "video" ? (
                      <Film className="size-4 text-primary shrink-0" />
                    ) : kind === "audio" ? (
                      <Music className="size-4 text-primary shrink-0" />
                    ) : isSpreadsheet ? (
                      <FileSpreadsheet className="size-4 text-success shrink-0" />
                    ) : (
                      <FileText className="size-4 text-muted-foreground shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-foreground truncate">{att.name}</p>
                      <p className="text-2xs text-muted-foreground font-mono truncate">
                        {kind.toUpperCase()}
                        {sizeText ? ` · ${sizeText}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {kind === "image" && onSetAsCover && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onSetAsCover(att)}
                        title={currentCoverUrl === att.url ? "Capa ativa do card" : "Definir como capa do card"}
                        aria-label={currentCoverUrl === att.url ? "Capa ativa" : `Definir ${att.name} como capa`}
                        className={cn(
                          "h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg inline-flex items-center gap-1 text-2xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          currentCoverUrl === att.url
                            ? "bg-primary/15 text-primary"
                            : "text-muted-foreground hover:text-foreground hover:bg-muted",
                        )}
                      >
                        <Palette className="size-3.5 shrink-0" />
                        <span className="hidden sm:inline">
                          {currentCoverUrl === att.url ? "Capa" : "Usar capa"}
                        </span>
                      </button>
                    )}
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={att.name}
                      aria-label={`Baixar ${att.name}`}
                      className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Download className="size-3.5" />
                    </a>
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Abrir ${att.name} em nova aba`}
                      className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ExternalLink className="size-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => void handleRemoveWithUndo(att)}
                      aria-label={`Remover anexo ${att.name}`}
                      className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface TaskReferenceLinksPanelProps {
  links: TaskLinkItem[];
  onChange: (next: TaskLinkItem[]) => Promise<void> | void;
  disabled?: boolean;
}

function LinkDomainFavicon({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  const monogram = (domain || "L").slice(0, 2);

  if (!domain || failed) {
    return (
      <span className="size-7 rounded-lg bg-muted text-foreground font-mono text-2xs font-bold uppercase flex items-center justify-center shrink-0">
        {monogram}
      </span>
    );
  }

  return (
    <span className="size-7 rounded-lg bg-muted flex items-center justify-center shrink-0 overflow-hidden">
      <img
        src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`}
        alt={domain}
        loading="lazy"
        onError={() => setFailed(true)}
        className="size-4 object-contain"
      />
    </span>
  );
}

export function TaskReferenceLinksPanel({
  links,
  onChange,
  disabled = false,
}: TaskReferenceLinksPanelProps) {
  const [labelInput, setLabelInput] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleAdd = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const check = validateTaskExternalUrl(urlInput);
    if (!check.valid) {
      toast.error(check.error);
      return;
    }
    const item: TaskLinkItem = {
      id: `lnk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: labelInput.trim() || check.domain,
      url: check.url,
      domain: check.domain,
      addedAt: new Date().toISOString(),
    };
    await onChange([...links, item]);
    setLabelInput("");
    setUrlInput("");
  };

  const handleCopy = (lnk: TaskLinkItem) => {
    navigator.clipboard.writeText(lnk.url);
    setCopiedId(lnk.id);
    toast.success("Link copiado");
    setTimeout(() => setCopiedId((curr) => (curr === lnk.id ? null : curr)), 1800);
  };

  const handleRemoveWithUndo = async (lnk: TaskLinkItem) => {
    const previous = [...links];
    await onChange(links.filter((item) => item.id !== lnk.id));
    toast("Link removido", {
      description: lnk.label,
      action: {
        label: "Desfazer",
        onClick: () => {
          void onChange(previous);
        },
      },
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Link2 className="size-4 text-primary shrink-0" />
        <span className="text-xs font-semibold text-foreground">Links de Referência</span>
        {links.length > 0 && (
          <span className="text-xs font-mono text-muted-foreground tabular-nums">
            ({links.length})
          </span>
        )}
      </div>

      {links.length > 0 && (
        <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
          {links.map((lnk) => {
            const domain =
              lnk.domain ||
              (() => {
                try {
                  return new URL(lnk.url).hostname.replace(/^www\./i, "");
                } catch {
                  return "";
                }
              })();
            return (
              <div
                key={lnk.id}
                className="flex items-center justify-between gap-2 px-3 py-2"
              >
                <a
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 min-w-0 flex-1 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                >
                  <LinkDomainFavicon domain={domain} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-foreground group-hover:text-primary truncate">
                      {lnk.label}
                    </p>
                    <p className="text-2xs text-muted-foreground font-mono truncate">
                      {domain || lnk.url}
                    </p>
                  </div>
                </a>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(lnk)}
                    aria-label={`Copiar link ${lnk.label}`}
                    className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {copiedId === lnk.id ? (
                      <Check className="size-3.5 text-success" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                  </button>
                  <a
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Abrir ${lnk.label}`}
                    className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ExternalLink className="size-3.5" />
                  </a>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void handleRemoveWithUndo(lnk)}
                    aria-label={`Remover link ${lnk.label}`}
                    className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <Input
          value={labelInput}
          onChange={(e) => setLabelInput(e.target.value)}
          placeholder="Título (opcional)"
          disabled={disabled}
          className="sm:col-span-4 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
        />
        <Input
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void handleAdd();
            }
          }}
          placeholder="https://..."
          disabled={disabled}
          className="sm:col-span-6 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || !urlInput.trim()}
          onClick={() => void handleAdd()}
          aria-label="Adicionar link de referência"
          className="sm:col-span-2 h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-3.5" />
          <span className="sm:hidden">Adicionar</span>
        </Button>
      </div>
    </div>
  );
}
