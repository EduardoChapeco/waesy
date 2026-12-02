import React, { useMemo, useState } from "react";
import { Eye, ImageOff, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sanitizeEmailHtml } from "@/lib/email/email-html-sanitizer";

interface EmailHtmlFrameProps {
  html?: string | null;
  fallbackText: string;
  trackersBlocked?: number;
  isQuarantined?: boolean;
}

export function EmailHtmlFrame({
  html,
  fallbackText,
  trackersBlocked = 0,
  isQuarantined = false,
}: EmailHtmlFrameProps) {
  const [allowRemoteImages, setAllowRemoteImages] = useState(false);

  const sanitized = useMemo(() => {
    if (!html || !html.trim()) return null;
    return sanitizeEmailHtml(html, {
      blockRemoteImages: isQuarantined || !allowRemoteImages,
    });
  }, [html, allowRemoteImages, isQuarantined]);

  if (!sanitized || !sanitized.sanitizedHtml) {
    return (
      <div className="text-sm text-foreground whitespace-pre-wrap break-words leading-relaxed pt-1">
        {fallbackText}
      </div>
    );
  }

  const totalTrackers = Math.max(trackersBlocked, sanitized.trackersBlocked);
  const srcDoc = [
    "<!doctype html>",
    '<html lang="pt-BR">',
    "<head>",
    '<meta charset="utf-8" />',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src https: http: data:; font-src data:;" />',
    "<style>",
    "html,body{margin:0;padding:16px;background:#ffffff;color:#111827;font-family:Inter,system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;word-break:break-word;}",
    "img{max-width:100%;height:auto;border-radius:6px;}",
    "img[data-email-img-blocked]{display:inline-block;min-width:24px;min-height:24px;border:1px dashed #cbd5e1;background:#f8fafc;}",
    "table{max-width:100%;border-collapse:collapse;}",
    "a{color:#2563eb;text-decoration:underline;}",
    "a[data-deceptive-link]{color:#dc2626;font-weight:600;background:#fef2f2;padding:0 4px;border-radius:4px;}",
    "blockquote{margin:8px 0;padding-left:12px;border-left:2px solid #e2e8f0;color:#475569;}",
    "</style>",
    "</head>",
    `<body>${sanitized.sanitizedHtml}</body>`,
    "</html>",
  ].join("");

  return (
    <div className="space-y-2 pt-1">
      {(sanitized.remoteImagesCount > 0 || totalTrackers > 0 || sanitized.deceptiveLinks.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-3 flex-wrap">
            {totalTrackers > 0 && (
              <span className="inline-flex items-center gap-1 text-foreground font-medium">
                <ShieldCheck className="size-3.5 text-primary shrink-0" />
                {totalTrackers} rastreador(es) bloqueado(s)
              </span>
            )}
            {sanitized.deceptiveLinks.length > 0 && (
              <span className="inline-flex items-center gap-1 text-destructive font-semibold">
                {sanitized.deceptiveLinks.length} link(s) suspeito(s)
              </span>
            )}
            {sanitized.remoteImagesCount > 0 && !allowRemoteImages && (
              <span className="inline-flex items-center gap-1">
                <ImageOff className="size-3.5 shrink-0" />
                Imagens externas ocultas ({sanitized.remoteImagesCount})
              </span>
            )}
          </div>
          {sanitized.remoteImagesCount > 0 && !allowRemoteImages && !isQuarantined && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAllowRemoteImages(true)}
              className="h-11 min-h-11 px-2 text-xs gap-1"
            >
              <Eye className="size-3.5" />
              <span>Carregar imagens</span>
            </Button>
          )}
        </div>
      )}

      <iframe
        title="Conteúdo HTML do e-mail"
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        srcDoc={srcDoc}
        className="w-full min-h-96 rounded-lg border border-border/60 bg-background"
      />
    </div>
  );
}
