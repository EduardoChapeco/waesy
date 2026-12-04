import React, { useState } from "react";
import { Download, FileText, Loader2, Lock, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getCorporateEmailAttachmentDownloadUrl } from "@/services/corporate-email.functions";

export interface EmailAttachmentMeta {
  filename: string;
  mimeType?: string;
  detectedKind?: string;
  sizeBytes?: number;
  storagePath?: string | null;
  isSafe?: boolean;
  quarantined?: boolean;
  reason?: string | null;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function EmailAttachmentsBar({
  attachments,
  storeId,
}: {
  attachments?: EmailAttachmentMeta[] | null;
  storeId?: string;
}) {
  const [downloadingPath, setDownloadingPath] = useState<string | null>(null);

  if (!Array.isArray(attachments) || attachments.length === 0) return null;

  const handleDownload = async (att: EmailAttachmentMeta) => {
    if (!att.storagePath || att.quarantined) return;
    setDownloadingPath(att.storagePath);
    try {
      const res = await getCorporateEmailAttachmentDownloadUrl({
        data: { storeId, storagePath: att.storagePath },
      });
      if (res?.signedUrl) {
        window.open(res.signedUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao baixar anexo.");
    } finally {
      setDownloadingPath(null);
    }
  };

  return (
    <div className="pt-2 border-t border-border/60 space-y-2">
      <p className="text-xs font-medium text-muted-foreground flex items-center gap-2">
        <Paperclip className="size-3.5" />
        <span>Anexos ({attachments.length})</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {attachments.map((att, idx) => (
          <div
            key={`${att.filename}-${idx}`}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs",
              att.quarantined
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : "border-border bg-muted/40 text-foreground",
            )}
            title={att.reason || att.mimeType || att.filename}
          >
            {att.quarantined ? (
              <Lock className="size-3.5 shrink-0" />
            ) : (
              <FileText className="size-3.5 text-muted-foreground shrink-0" />
            )}
            <span className="font-medium truncate max-w-44">{att.filename}</span>
            {att.sizeBytes ? (
              <span className="text-muted-foreground font-mono">{formatBytes(att.sizeBytes)}</span>
            ) : null}
            {att.quarantined && (
              <Badge variant="destructive" className="text-xs">
                Bloqueado
              </Badge>
            )}
            {!att.quarantined && att.storagePath && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleDownload(att)}
                disabled={downloadingPath === att.storagePath}
                aria-label={`Baixar ${att.filename}`}
                className="h-11 min-h-11 px-2 text-xs"
              >
                {downloadingPath === att.storagePath ? (
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Download className="size-3.5" />
                )}
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
