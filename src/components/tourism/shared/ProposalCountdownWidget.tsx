import React, { useEffect, useState } from "react";
import { Clock, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { computeRealCountdownState } from "@/lib/tourism/proposal-payment-calc";
import type { ProposalWebCountdownConfig } from "@/lib/tourism/proposal-normalization";
import { cn } from "@/lib/utils";

interface ProposalCountdownWidgetProps {
  config?: ProposalWebCountdownConfig | null;
  validUntil?: string | null;
  onCtaClick?: () => void;
  compactPreview?: boolean;
}

export function ProposalCountdownWidget({
  config,
  validUntil,
  onCtaClick,
  compactPreview = false,
}: ProposalCountdownWidgetProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dismissedCorner, setDismissedCorner] = useState(false);
  const [modalOpen, setModalOpen] = useState(() =>
    Boolean(config?.enabled && config?.placement === "modal_popup" && config?.auto_open_modal && !compactPreview),
  );

  useEffect(() => {
    if (!config?.enabled) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [config?.enabled]);

  if (!config?.enabled) return null;

  const placement = config.placement || "inside_price_card";
  if (placement === "inside_price_card") return null;

  const state = computeRealCountdownState(config, validUntil, nowMs);
  if (!state.isActive || state.isExpired) return null;

  const pad = (n: number) => String(Math.max(0, n)).padStart(2, "0");
  const timeString = `${state.days > 0 ? `${state.days}d ` : ""}${pad(state.hours)}:${pad(state.minutes)}:${pad(state.seconds)}`;
  const customStyle: React.CSSProperties = {
    ...(config.bg_color ? { backgroundColor: config.bg_color } : {}),
    ...(config.text_color ? { color: config.text_color } : {}),
  };
  const titleText = config.label || "Condição especial por tempo limitado";
  const ctaText = config.cta_label || "Garantir Condição";

  if (placement === "inline_badge") {
    return (
      <div
        style={customStyle}
        className={cn(
          "inline-flex flex-wrap items-center gap-2 px-3 py-1 rounded-full text-xs font-bold border border-border",
          !config.bg_color && "bg-warning/15 text-warning-strong border-warning/30",
        )}
      >
        <Clock className="size-3.5 shrink-0" />
        <span>{titleText}</span>
        <span className="font-mono tabular-nums px-2 py-1 rounded-full bg-background/80 text-foreground">
          {timeString}
        </span>
      </div>
    );
  }

  if (placement === "top_header_bar") {
    return (
      <div
        style={customStyle}
        className={cn(
          "w-full rounded-2xl border border-border overflow-hidden",
          !config.bg_color && "bg-primary text-primary-foreground",
        )}
      >
        <div className="p-3 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {config.image_url ? (
              <img
                src={config.image_url}
                alt={titleText}
                className="size-10 rounded-lg object-cover shrink-0 border border-current/20"
              />
            ) : (
              <div className="size-9 rounded-lg bg-background/15 flex items-center justify-center shrink-0">
                <Clock className="size-4" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold leading-tight break-words">{titleText}</p>
              {config.subtitle && (
                <p className="text-xs opacity-90 leading-snug break-words">{config.subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="font-mono tabular-nums text-sm sm:text-base font-extrabold px-3 py-1 rounded-lg bg-background/20">
              {timeString}
            </span>
            {onCtaClick && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onCtaClick}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 font-bold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                {ctaText}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (placement === "floating_corner") {
    if (dismissedCorner) return null;
    const isRight = config.corner_position === "bottom_right";
    return (
      <aside
        style={customStyle}
        className={cn(
          "fixed bottom-20 lg:bottom-6 z-30 max-w-xs w-72 rounded-2xl border border-border overflow-hidden",
          isRight ? "right-4 sm:right-6" : "left-4 sm:left-6",
          !config.bg_color && "bg-card text-foreground",
          compactPreview && "static w-full max-w-sm",
        )}
      >
        {config.image_url && (
          <div className="w-full aspect-video overflow-hidden bg-muted">
            <img src={config.image_url} alt={titleText} className="size-full object-cover" />
          </div>
        )}
        <div className="p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Clock className="size-3.5 shrink-0" />
              <span className="break-words">{titleText}</span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedCorner(true)}
              aria-label="Fechar aviso de prazo"
              className="size-11 rounded-md flex items-center justify-center opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3.5" />
            </button>
          </div>
          {config.subtitle && (
            <p className="text-xs opacity-85 leading-snug break-words">{config.subtitle}</p>
          )}
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="font-mono tabular-nums text-base font-extrabold">{timeString}</span>
            {onCtaClick && (
              <Button
                type="button"
                size="sm"
                onClick={onCtaClick}
                className="h-11 min-h-11 px-3 text-xs font-bold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                {ctaText}
              </Button>
            )}
          </div>
        </div>
      </aside>
    );
  }

  // placement === "modal_popup"
  return (
    <>
      <div className="flex items-center justify-start">
        <Button
          type="button"
          variant="outline"
          onClick={() => setModalOpen(true)}
          style={customStyle}
          className="h-11 min-h-11 px-4 rounded-xl gap-2 font-bold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          <SlidersHorizontal className="size-4 shrink-0" />
          <span>{titleText}</span>
          <span className="font-mono tabular-nums px-2 py-1 rounded bg-background/20 text-xs">
            {timeString}
          </span>
        </Button>
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent
          style={customStyle}
          className="sm:max-w-md p-0 overflow-hidden border border-border bg-card text-foreground"
        >
          {config.image_url && (
            <div className="w-full aspect-video overflow-hidden bg-muted">
              <img src={config.image_url} alt={titleText} className="size-full object-cover" />
            </div>
          )}
          <div className="p-6 space-y-4">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold flex items-center gap-2 break-words">
                <Clock className="size-5 shrink-0" />
                <span>{titleText}</span>
              </DialogTitle>
            </DialogHeader>
            {config.subtitle && (
              <p className="text-sm opacity-90 leading-relaxed whitespace-pre-line break-words">
                {config.subtitle}
              </p>
            )}
            <div className="p-4 rounded-xl bg-background/15 border border-current/15 text-center space-y-1">
              <span className="text-xs uppercase font-bold tracking-wider opacity-80 block">
                Expira em
              </span>
              <span className="font-mono tabular-nums text-2xl sm:text-3xl font-extrabold block">
                {timeString}
              </span>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
                className="h-11 min-h-11 px-4 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                Continuar vendo
              </Button>
              {onCtaClick && (
                <Button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    onCtaClick();
                  }}
                  className="h-11 min-h-11 px-5 font-bold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {ctaText}
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
