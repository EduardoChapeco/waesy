import React, { useEffect, useState } from "react";
import { Clock, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  computeRealCountdownState,
  resolveCountdownStylePreset,
  type ComputedCountdownState,
  type CountdownStylePreset,
} from "@/lib/tourism/proposal-payment-calc";
import type { ProposalWebCountdownConfig } from "@/lib/tourism/proposal-normalization";
import { cn } from "@/lib/utils";

interface ProposalCountdownWidgetProps {
  config?: ProposalWebCountdownConfig | null;
  validUntil?: string | null;
  onCtaClick?: () => void;
  compactPreview?: boolean;
  isStudioPreview?: boolean;
}

function renderTimerDigits(
  state: ComputedCountdownState,
  format: ProposalWebCountdownConfig["display_format"] | undefined,
  preset: CountdownStylePreset & { containerClass: string; timerClass: string },
) {
  const pad = (n: number) => String(Math.max(0, n)).padStart(2, "0");
  if (format === "scoreboard_cards") {
    const cells = [
      ...(state.days > 0 ? [{ v: String(state.days), u: "D" }] : []),
      { v: pad(state.hours), u: "H" },
      { v: pad(state.minutes), u: "M" },
      { v: pad(state.seconds), u: "S" },
    ];
    return (
      <div className="inline-flex items-center gap-2">
        {cells.map((cell) => (
          <div
            key={cell.u}
            className={cn("min-w-9 px-2 py-1 rounded-lg text-center leading-tight", preset.timerClass)}
          >
            <span className="block font-mono tabular-nums text-xs sm:text-sm font-extrabold">
              {cell.v}
            </span>
            <span className="block text-2xs font-bold opacity-80">{cell.u}</span>
          </div>
        ))}
      </div>
    );
  }
  const timeString = `${state.days > 0 ? `${state.days}d ` : ""}${pad(state.hours)}:${pad(state.minutes)}:${pad(state.seconds)}`;
  return (
    <span
      className={cn(
        "font-mono tabular-nums font-extrabold",
        preset.timerClass,
        format === "compact_pill"
          ? "text-xs px-3 py-1 rounded-full"
          : "text-sm sm:text-base px-3 py-1 rounded-lg",
      )}
    >
      {timeString}
    </span>
  );
}

export function ProposalCountdownWidget({
  config,
  validUntil,
  onCtaClick,
  compactPreview = false,
  isStudioPreview = false,
}: ProposalCountdownWidgetProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dismissedCorner, setDismissedCorner] = useState(false);
  const [modalOpen, setModalOpen] = useState(() =>
    Boolean(config?.enabled && config?.placement === "modal_popup" && config?.auto_open_modal && !compactPreview && !isStudioPreview),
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

  const preset = resolveCountdownStylePreset(config.style_preset, config.bg_color, config.text_color);
  const displayFormat = config.display_format || "standard";
  const hasCustomColors = Boolean(config.bg_color || config.text_color);
  const customStyle: React.CSSProperties | undefined = hasCustomColors
    ? {
        ...(config.bg_color ? { backgroundColor: config.bg_color } : {}),
        ...(config.text_color ? { color: config.text_color } : {}),
      }
    : undefined;
  const titleText = config.label || "Condição especial por tempo limitado";
  const ctaText = config.cta_label || "Garantir Condição";

  if (placement === "inline_badge") {
    return (
      <div
        style={customStyle}
        className={cn(
          "inline-flex flex-wrap items-center gap-2 px-3 py-1 text-xs font-bold border",
          !config.bg_color && preset.containerClass,
          displayFormat === "scoreboard_cards" ? "rounded-2xl" : "rounded-full",
        )}
      >
        <Clock className="size-3.5 shrink-0" />
        <span>{titleText}</span>
        {renderTimerDigits(state, displayFormat, preset)}
      </div>
    );
  }

  if (placement === "top_header_bar") {
    return (
      <div
        style={customStyle}
        className={cn(
          "w-full border overflow-hidden",
          !config.bg_color && preset.containerClass,
          displayFormat === "compact_pill" ? "rounded-full" : "rounded-2xl",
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
              <div
                className={cn("size-9 rounded-lg flex items-center justify-center shrink-0", preset.timerClass)}
              >
                <Clock className="size-4" />
              </div>
            )}
            <div className="min-w-0">
              {displayFormat === "banner_split" && (
                <span
                  className={cn(
                    "inline-block text-2xs font-bold uppercase tracking-wider px-2 py-1 rounded-full mb-1",
                    preset.timerClass,
                  )}
                >
                  {preset.badgeText}
                </span>
              )}
              <p className="text-xs sm:text-sm font-bold leading-tight break-words">{titleText}</p>
              {config.subtitle && (
                <p className="text-xs opacity-90 leading-snug break-words">{config.subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {renderTimerDigits(state, displayFormat, preset)}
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
    if (dismissedCorner && !isStudioPreview) return null;
    const isRight = config.corner_position === "bottom_right";
    const isInlineScoped = compactPreview || isStudioPreview;
    return (
      <aside
        style={customStyle}
        className={cn(
          "z-30 rounded-2xl border overflow-hidden",
          !config.bg_color && preset.containerClass,
          isInlineScoped
            ? cn("w-full max-w-sm", isRight ? "ml-auto" : "mr-auto")
            : cn(
                "fixed bottom-20 lg:bottom-6 max-w-xs w-72",
                isRight ? "right-4 sm:right-6" : "left-4 sm:left-6",
              ),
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
            {!isStudioPreview && (
              <button
                type="button"
                onClick={() => setDismissedCorner(true)}
                aria-label="Fechar aviso de prazo"
                className="size-11 rounded-md flex items-center justify-center opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          {config.subtitle && (
            <p className="text-xs opacity-85 leading-snug break-words">{config.subtitle}</p>
          )}
          <div className="flex items-center justify-between gap-2 pt-1">
            {renderTimerDigits(state, displayFormat, preset)}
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
  const inlinePreviewModalCard = isStudioPreview ? (
    <div
      style={customStyle}
      className={cn(
        "w-full max-w-md rounded-2xl border overflow-hidden",
        !config.bg_color && preset.containerClass,
      )}
    >
      {config.image_url && (
        <div className="w-full aspect-video overflow-hidden bg-muted">
          <img src={config.image_url} alt={titleText} className="size-full object-cover" />
        </div>
      )}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold flex items-center gap-2 break-words">
            <Clock className="size-4 shrink-0" />
            <span>{titleText}</span>
          </p>
          <span
            className={cn("text-2xs font-bold px-2 py-1 rounded-full shrink-0", preset.timerClass)}
          >
            Preview Popup
          </span>
        </div>
        {config.subtitle && (
          <p className="text-xs opacity-90 leading-relaxed whitespace-pre-line break-words">
            {config.subtitle}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {renderTimerDigits(state, displayFormat, preset)}
          <span
            className={cn("px-3 py-2 rounded-lg text-xs font-bold", preset.timerClass)}
          >
            {ctaText}
          </span>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <div className="flex flex-wrap items-start gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => setModalOpen(true)}
          style={customStyle}
          className={cn(
            "h-11 min-h-11 px-4 rounded-xl gap-2 font-bold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring",
            !config.bg_color && preset.containerClass,
          )}
        >
          <SlidersHorizontal className="size-4 shrink-0" />
          <span>{titleText}</span>
          {renderTimerDigits(state, displayFormat === "scoreboard_cards" ? "compact_pill" : displayFormat, preset)}
        </Button>
        {inlinePreviewModalCard}
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent
          style={customStyle}
          className={cn("sm:max-w-md p-0 overflow-hidden border", !config.bg_color && preset.containerClass)}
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
            <div
              className={cn("p-4 rounded-xl text-center space-y-2", preset.timerClass)}
            >
              <span className="text-xs uppercase font-bold tracking-wider opacity-80 block">
                Expira em
              </span>
              <div className="flex justify-center">
                {renderTimerDigits(state, displayFormat, preset)}
              </div>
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
