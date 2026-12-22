import React, { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Heart,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Send,
  Share2,
  Smartphone,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  EditorialFormatSpec,
  EditorialMediaItem,
  PrintCutShape,
  PrintSubstrateId,
} from "@/lib/editorial/editorial-domain";
import { EditorialPrintSurface } from "./editorial-print-surface";
import { cn } from "@/lib/utils";

export type MockupZoomMode = "fit" | 0.5 | 0.75 | 1;

interface EditorialMockupStageProps {
  spec: EditorialFormatSpec;
  zoomMode: MockupZoomMode;
  showGuides: boolean;
  storeName: string;
  storeLogoUrl?: string | null;
  title: string;
  caption: string;
  firstComment?: string;
  hashtags?: string[];
  mediaItems: EditorialMediaItem[];
  slideIdx: number;
  onSlideChange: (nextIdx: number) => void;
  utmUrl?: string;
  scheduledLabel?: string;
  substrateId: PrintSubstrateId;
  cutShape?: PrintCutShape;
  exportRef?: React.RefObject<HTMLDivElement | null>;
  exportId?: string;
}

const CHROME_OVERHEAD: Record<string, { w: number; h: number }> = {
  ig_feed_4_5: { w: 40, h: 310 },
  ig_feed_1_1: { w: 40, h: 310 },
  ig_story_9_16: { w: 28, h: 28 },
  ig_reels_9_16: { w: 28, h: 28 },
  wa_status_9_16: { w: 28, h: 28 },
  wa_card_16_9: { w: 56, h: 250 },
  app_card_16_9: { w: 40, h: 240 },
  app_card_4_5: { w: 40, h: 240 },
  google_post_4_3: { w: 48, h: 240 },
  email_600: { w: 48, h: 290 },
  print_a4: { w: 64, h: 72 },
  print_a5: { w: 56, h: 64 },
  print_flyer_10x15: { w: 56, h: 64 },
  sticker_round: { w: 72, h: 80 },
  sticker_square: { w: 72, h: 80 },
};

export function EditorialMockupStage({
  spec,
  zoomMode,
  showGuides,
  storeName,
  storeLogoUrl,
  title,
  caption,
  firstComment,
  hashtags = [],
  mediaItems,
  slideIdx,
  onSlideChange,
  utmUrl,
  scheduledLabel,
  substrateId,
  cutShape,
  exportRef,
  exportId,
}: EditorialMockupStageProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [hostSize, setHostSize] = useState<{ width: number; height: number }>({
    width: 620,
    height: 640,
  });

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setHostSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const activeMedia = mediaItems[slideIdx] || null;
  const handleSlug =
    storeName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "") || "empresa";
  const hashtagLine =
    hashtags.length > 0 ? hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ") : "";

  const overhead = CHROME_OVERHEAD[spec.id] ?? { w: 48, h: 200 };
  const bleedExtra = spec.category === "print" ? (spec.bleedPx ?? 24) * 2 : 0;
  const logicalOuterW = spec.widthPx + bleedExtra + overhead.w;
  const logicalOuterH = spec.heightPx + bleedExtra + overhead.h;

  const usableW = Math.max(240, hostSize.width - 32);
  const usableH = Math.max(280, hostSize.height - 32);

  const fitScale = Math.min(usableW / logicalOuterW, usableH / logicalOuterH, 1);
  const scale = zoomMode === "fit" ? Math.max(0.18, fitScale) : zoomMode;

  const scaledW = Math.round(logicalOuterW * scale);
  const scaledH = Math.round(logicalOuterH * scale);

  const renderAvatar = (sizePx = 72) =>
    storeLogoUrl && !logoError ? (
      <img
        src={storeLogoUrl}
        alt={storeName}
        onError={() => setLogoError(true)}
        style={{ width: sizePx, height: sizePx }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
        className="rounded-full object-cover border border-border shrink-0"
      />
    ) : (
      <div
        style={{ width: sizePx, height: sizePx, fontSize: Math.round(sizePx * 0.42) }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
        className="rounded-full bg-primary/15 text-primary flex items-center justify-center font-bold shrink-0"
      >
        {storeName.charAt(0).toUpperCase()}
      </div>
    );

  /**
   * Renderiza a arte na dimensão lógica REAL (widthPx × heightPx).
   * Nunca comprime nem distorce: apenas aplica `object-cover` ou layout tipográfico honesto.
   */
  const renderExactArtSurface = (attachExportRef = true) => {
    const isLightPrint = spec.category === "print" && substrateId !== "kraft";
    return (
      <div
        id={attachExportRef ? exportId : undefined}
        ref={attachExportRef ? exportRef : undefined}
        data-export-surface={attachExportRef ? "true" : undefined}
        style={{ width: spec.widthPx, height: spec.heightPx }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
        className={cn(
          "relative overflow-hidden shrink-0",
          isLightPrint ? "bg-card text-foreground" : "bg-neutral-950 text-neutral-50",
        )}
      >
        {activeMedia ? (
          activeMedia.kind === "video" ? (
            <video
              src={activeMedia.url}
              controls
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <img
              src={activeMedia.url}
              alt={activeMedia.alt || title || "Arte da publicação"}
              className="w-full h-full object-cover"
            />
          )
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-16 text-center gap-6 bg-muted/30 text-foreground">
            <span className="text-4xl font-bold leading-tight break-words max-w-2xl">
              {title || "Sem mídia anexada"}
            </span>
            {caption && (
              <p className="text-2xl text-muted-foreground leading-relaxed line-clamp-5 max-w-2xl whitespace-pre-line break-words">
                {caption}
              </p>
            )}
            <span className="text-lg font-mono text-muted-foreground">
              {spec.widthPx}×{spec.heightPx} px
            </span>
          </div>
        )}

        {/* Badge discreto de vídeo */}
        {activeMedia?.kind === "video" && (
          <Badge
            variant="secondary"
            className="absolute top-8 left-8 text-xl px-4 py-2 gap-2"
          >
            <Video className="size-6" />
            <span>Vídeo</span>
          </Badge>
        )}

        {/* Safe zones digitais (nunca entram no arquivo exportado) */}
        {showGuides && spec.category !== "print" && (
          <div
            className="pointer-events-none absolute border-2 border-dashed border-info/80 bg-info/5"
            style={{
              top: `${spec.safeTopPct ?? 5}%`,
              bottom: `${spec.safeBottomPct ?? 5}%`,
              left: `${spec.safeSidePct ?? 5}%`,
              right: `${spec.safeSidePct ?? 5}%`,
            }}
            aria-hidden="true"
          >
            <span className="absolute top-2 left-2 rounded bg-info px-3 py-1 text-lg font-mono font-semibold text-info-foreground">
              Área Segura · {spec.ratioLabel}
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderCarouselControls = () => {
    if (mediaItems.length <= 1) return null;
    return (
      <div className="flex items-center justify-center gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onSlideChange(Math.max(0, slideIdx - 1))}
          disabled={slideIdx === 0}
          className="h-11 min-w-11 px-3 rounded-lg"
          aria-label="Slide anterior"
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="text-xs font-mono font-semibold tabular-nums text-foreground px-2">
          {slideIdx + 1} / {mediaItems.length}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onSlideChange(Math.min(mediaItems.length - 1, slideIdx + 1))}
          disabled={slideIdx >= mediaItems.length - 1}
          className="h-11 min-w-11 px-3 rounded-lg"
          aria-label="Próximo slide"
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
    );
  };

  const renderMockupContent = () => {
    // ── MODO IMPRESSÃO & ADESIVO ──
    if (spec.category === "print") {
      return (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <EditorialPrintSurface
            spec={spec}
            substrateId={substrateId}
            cutShape={cutShape}
            showGuides={showGuides}
            exportRef={exportRef}
            exportId={exportId}
          >
            {renderExactArtSurface(false)}
          </EditorialPrintSurface>
        </div>
      );
    }

    // ── INSTAGRAM STORIES (9:16 FULL BLEED COM CHROME REAL) ──
    if (spec.id === "ig_story_9_16") {
      return (
        <div className="rounded-3xl border-4 border-foreground/80 bg-neutral-950 p-2 overflow-hidden">
          <div className="relative rounded-2xl overflow-hidden">
            {renderExactArtSurface(true)}

            {/* Barra de progresso e topo do Story */}
            <div className="pointer-events-none absolute top-0 inset-x-0 p-6 flex flex-col gap-5 bg-neutral-950/35">
              <div className="flex items-center gap-2">
                {Array.from({ length: Math.max(1, mediaItems.length) }).map((_, i) => (
                  <div
                    key={i}
                    className="h-1.5 flex-1 rounded-full bg-white/30 overflow-hidden" /* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */
                  >
                    <div
                      className={cn(
                        "h-full bg-white", /* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */
                        i < slideIdx ? "w-full" : i === slideIdx ? "w-2/3" : "w-0",
                      )}
                    />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between text-white"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
                <div className="flex items-center gap-4">
                  {renderAvatar(76)}
                  <div>
                    <p className="text-2xl font-bold leading-tight">{handleSlug}</p>
                    <p className="text-xl text-white/80"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
                      {scheduledLabel ? "Agendado" : "Agora"}
                    </p>
                  </div>
                </div>
                <MoreHorizontal className="size-10 text-white" /> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
              </div>
            </div>

            {/* Rodapé do Story */}
            <div className="pointer-events-none absolute bottom-0 inset-x-0 p-8 flex items-center gap-5 bg-neutral-950/40">
              <div className="flex-1 h-20 rounded-full border-2 border-white/70 px-8 flex items-center text-white/85 text-2xl"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
                Enviar mensagem...
              </div>
              <Heart className="size-12 text-white" /> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
              <Send className="size-12 text-white" /> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
            </div>
          </div>
        </div>
      );
    }

    // ── INSTAGRAM REELS (9:16 COM RAIL DE AÇÕES LATERAL) ──
    if (spec.id === "ig_reels_9_16") {
      return (
        <div className="rounded-3xl border-4 border-foreground/80 bg-neutral-950 p-2 overflow-hidden">
          <div className="relative rounded-2xl overflow-hidden">
            {renderExactArtSurface(true)}

            {/* Rail direito de engajamento */}
            <div className="pointer-events-none absolute right-6 bottom-36 flex flex-col items-center gap-8 text-white"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
              <div className="flex flex-col items-center gap-2">
                <Heart className="size-14" />
                <span className="text-xl font-semibold">Reels</span>
              </div>
              <MessageCircle className="size-14" />
              <Send className="size-14" />
              <Bookmark className="size-14" />
              <MoreHorizontal className="size-12" />
            </div>

            {/* Rodapé do Reels */}
            <div className="pointer-events-none absolute bottom-0 inset-x-0 p-8 pr-28 space-y-4 bg-neutral-950/45 text-white"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
              <div className="flex items-center gap-4">
                {renderAvatar(72)}
                <span className="text-2xl font-bold">{handleSlug}</span>
                <span className="text-xl border border-white/80 rounded-lg px-4 py-1">
                  Seguir
                </span>
              </div>
              <p className="text-2xl line-clamp-2 break-words">
                {caption || title || "Legenda do Reels"}
              </p>
              <div className="flex items-center gap-3 text-xl text-white/90"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
                <Music2 className="size-6" />
                <span>Áudio original · {storeName}</span>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // ── WHATSAPP STATUS (9:16) ──
    if (spec.id === "wa_status_9_16") {
      return (
        <div className="rounded-3xl border-4 border-foreground/80 bg-neutral-950 p-2 overflow-hidden">
          <div className="relative rounded-2xl overflow-hidden">
            {renderExactArtSurface(true)}
            <div className="pointer-events-none absolute top-0 inset-x-0 p-6 flex flex-col gap-4 bg-neutral-950/45 text-white"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
              <div className="flex items-center gap-2">
                {Array.from({ length: Math.max(1, mediaItems.length) }).map((_, i) => (
                  <div key={i} className="h-1.5 flex-1 rounded-full bg-white/30 overflow-hidden"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
                    <div className={cn("h-full bg-white", i <= slideIdx ? "w-full" : "w-0")} /> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-4">
                {renderAvatar(76)}
                <div>
                  <p className="text-2xl font-bold">{storeName}</p>
                  <p className="text-xl text-white/80">Status · {scheduledLabel || "Hoje"}</p> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
                </div>
              </div>
            </div>
            <div className="pointer-events-none absolute bottom-0 inset-x-0 p-8 flex flex-col items-center gap-3 bg-neutral-950/45 text-white"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
              {caption && (
                <p className="text-2xl text-center line-clamp-2 max-w-2xl break-words">
                  {caption}
                </p>
              )}
              <span className="text-xl font-semibold uppercase tracking-wide text-white/90"> {/* design-lint-ignore DL-18 reason:"Sobreposicao de texto e barra branca em preview de midia social sobre fundo escuro" expiry:"2027-12-31" */}
                Responder
              </span>
            </div>
          </div>
        </div>
      );
    }

    // ── INSTAGRAM FEED (4:5 ou 1:1) ──
    if (spec.category === "instagram") {
      return (
        <div
          style={{ width: spec.widthPx + 32 }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          className="rounded-2xl border border-border bg-card overflow-hidden"
        >
          <div className="flex items-center justify-between px-8 py-6 border-b border-border/60">
            <div className="flex items-center gap-4 min-w-0">
              {renderAvatar(76)}
              <div className="min-w-0">
                <p className="text-2xl font-bold text-foreground truncate">{handleSlug}</p>
                <p className="text-xl text-muted-foreground">
                  {mediaItems.length > 1 ? `Carrossel · ${spec.ratioLabel}` : `Feed · ${spec.ratioLabel}`}
                </p>
              </div>
            </div>
            <MoreHorizontal className="size-10 text-muted-foreground" />
          </div>

          <div className="p-4 flex justify-center bg-muted/20">{renderExactArtSurface(true)}</div>

          <div className="px-8 py-6 space-y-4">
            <div className="flex items-center justify-between text-foreground">
              <div className="flex items-center gap-7">
                <Heart className="size-11" />
                <MessageCircle className="size-11" />
                <Send className="size-11" />
              </div>
              {mediaItems.length > 1 && (
                <div className="flex items-center gap-2">
                  {mediaItems.map((m, idx) => (
                    <span
                      key={m.id}
                      className={cn(
                        "size-3 rounded-full",
                        idx === slideIdx ? "bg-primary" : "bg-muted-foreground/30",
                      )}
                    />
                  ))}
                </div>
              )}
              <Bookmark className="size-11" />
            </div>

            <div className="space-y-2 text-2xl leading-snug">
              <p className="text-foreground whitespace-pre-line break-words line-clamp-3">
                <span className="font-bold mr-3">{handleSlug}</span>
                {caption || title || "Escreva a legenda para visualizar aqui."}
              </p>
              {hashtagLine && <p className="text-primary break-words truncate">{hashtagLine}</p>}
              {firstComment && (
                <p className="text-xl text-muted-foreground truncate">
                  <span className="font-semibold text-foreground mr-2">1º comentário:</span>
                  {firstComment}
                </p>
              )}
            </div>
          </div>
        </div>
      );
    }

    // ── WHATSAPP CAMPANHA (16:9) ──
    if (spec.id === "wa_card_16_9") {
      return (
        <div
          style={{ width: spec.widthPx + 48 }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          className="rounded-2xl border border-border bg-muted/40 overflow-hidden"
        >
          <div className="flex items-center justify-between px-8 py-5 bg-card border-b border-border/60">
            <div className="flex items-center gap-4 min-w-0">
              {renderAvatar(72)}
              <div className="min-w-0">
                <p className="text-2xl font-bold text-foreground truncate">{storeName}</p>
                <p className="text-xl text-muted-foreground">Campanha WhatsApp · 16:9</p>
              </div>
            </div>
          </div>
          <div className="p-6">
            <div className="rounded-2xl bg-card border border-border p-4 space-y-4">
              {renderExactArtSurface(true)}
              {title && (
                <p className="text-2xl font-bold text-foreground break-words">*{title}*</p>
              )}
              <p className="text-2xl text-foreground whitespace-pre-line break-words line-clamp-3">
                {caption || "Texto da campanha WhatsApp aparecerá aqui."}
              </p>
              {utmUrl && (
                <p className="text-xl text-info flex items-center gap-2 truncate">
                  <ExternalLink className="size-6 shrink-0" />
                  <span className="truncate">{utmUrl}</span>
                </p>
              )}
              <div className="flex items-center justify-end gap-2 text-xl text-muted-foreground">
                <span className="tabular-nums">{scheduledLabel?.slice(-5) || "18:00"}</span>
                <CheckCheck className="size-7 text-info" />
              </div>
            </div>
          </div>
        </div>
      );
    }

    // ── APP OFICIAL & VITRINE ──
    if (spec.category === "app") {
      return (
        <div
          style={{ width: spec.widthPx + 32 }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          className="rounded-2xl border border-border bg-card overflow-hidden"
        >
          <div className="flex items-center justify-between px-8 py-5 border-b border-border/60">
            <div className="flex items-center gap-3 min-w-0">
              <Smartphone className="size-9 text-primary shrink-0" />
              <span className="text-2xl font-bold text-foreground truncate">{storeName}</span>
            </div>
            <span className="text-xl font-mono text-muted-foreground">
              App · {spec.ratioLabel}
            </span>
          </div>
          <div className="p-4 space-y-5">
            {renderExactArtSurface(true)}
            <div className="px-4 space-y-2">
              <h4 className="text-3xl font-bold text-foreground break-words">
                {title || "Destaque na Vitrine"}
              </h4>
              {caption && (
                <p className="text-2xl text-muted-foreground line-clamp-2 break-words">
                  {caption}
                </p>
              )}
            </div>
            <div className="mx-4 mb-4 rounded-xl bg-primary text-primary-foreground h-20 flex items-center justify-center text-2xl font-bold">
              Ver Oferta
            </div>
          </div>
        </div>
      );
    }

    // ── GOOGLE PERFIL DA EMPRESA (4:3) ──
    if (spec.category === "google") {
      return (
        <div
          style={{ width: spec.widthPx + 40 }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
          className="rounded-2xl border border-border bg-card overflow-hidden p-5 space-y-5"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Globe className="size-9 text-primary" />
              <span className="text-2xl font-bold text-foreground">{storeName}</span>
            </div>
            <span className="text-xl font-mono text-muted-foreground">Google · 4:3</span>
          </div>
          {renderExactArtSurface(true)}
          <div className="space-y-2 px-2">
            <p className="text-3xl font-bold text-foreground break-words">
              {title || "Atualização no Google"}
            </p>
            <p className="text-2xl text-muted-foreground line-clamp-2 break-words">
              {caption || "Texto da atualização local no perfil da empresa."}
            </p>
            <div className="pt-2 text-2xl font-bold text-primary flex items-center gap-2">
              <span>Saiba mais</span>
              <Share2 className="size-6" />
            </div>
          </div>
        </div>
      );
    }

    // ── E-MAIL MARKETING (600px lógico / 1200×600 header) ──
    return (
      <div
        style={{ width: spec.widthPx + 40 }} /* design-lint-ignore DL-05 reason:"Dimensao geometrica dinamica em pixels de palco ou marcas de sangria de impressao" expiry:"2027-12-31" */
        className="rounded-2xl border border-border bg-card overflow-hidden"
      >
        <div className="px-8 py-6 border-b border-border/60 bg-muted/30 space-y-2">
          <div className="flex items-center gap-3 text-xl text-muted-foreground">
            <Mail className="size-7" />
            <span>De: {storeName}</span>
          </div>
          <p className="text-2xl font-bold text-foreground break-words">
            Assunto: {title || "Campanha da semana"}
          </p>
        </div>
        <div className="p-5 space-y-5">
          {renderExactArtSurface(true)}
          <p className="text-2xl text-foreground line-clamp-3 break-words px-3">
            {caption || "Corpo do e-mail promocional."}
          </p>
          <div className="mx-3 mb-3 rounded-xl bg-primary text-primary-foreground h-20 flex items-center justify-center text-2xl font-bold">
            Acessar Oferta
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Palco central com ResizeObserver — escala exatamente a dimensão real sem compressão */}
      <div
        ref={hostRef}
        className="relative flex-1 min-h-80 w-full overflow-auto rounded-xl border border-border/70 bg-muted/30 flex items-center justify-center p-4"
      >
        <div
          style={{
            width: scaledW,
            height: scaledH,
            position: "relative",
          }}
          className="shrink-0"
        >
          <div
            style={{
              width: logicalOuterW,
              height: logicalOuterH,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            {renderMockupContent()}
          </div>
        </div>

      </div>

      {/* Controles de carrossel (quando há múltiplas mídias) */}
      {renderCarouselControls()}

      {/* Rodapé de telemetria dimensional */}
      <div className="flex items-center justify-between pt-2 text-2xs font-mono text-muted-foreground">
        <span>
          Frame real: {spec.widthPx}×{spec.heightPx} px ({spec.ratioLabel})
        </span>
        <span>Zoom: {Math.round(scale * 100)}%</span>
      </div>
    </div>
  );
}
