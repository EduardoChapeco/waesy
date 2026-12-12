import React, { useState, useEffect } from "react";
import {
  Globe,
  Terminal,
  Layers,
  FileText,
  CheckCircle2,
  Loader2,
  MapPin,
  Instagram,
  AlertCircle,
  ArrowRight,
  ExternalLink,
  Camera,
  Phone,
  Mail,
  Palette,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Monitor,
  Package,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type {
  MagicOnboardingResult,
  OnboardingEvidenceScreenshot,
  OnboardingLiveLog,
} from "@/services/magic-onboarding.functions";

export interface AiLiveExtractionDisplayProps {
  url: string;
  isProcessing: boolean;
  progressPercent?: number;
  logs?: OnboardingLiveLog[];
  screenshots?: OnboardingEvidenceScreenshot[];
  activeSquad?: string;
  completedSquads?: string[];
  liveViewerUrl?: string | null;
  currentBrowsingUrl?: string | null;
  errorMessage?: string | null;
  result?: MagicOnboardingResult | null;
  isApplied?: boolean;
  onApplyResult: (result: MagicOnboardingResult) => void;
  onCancel?: () => void;
  className?: string;
}

const SQUADS = [
  { id: "crawl", label: "Site Oficial", desc: "Varredura & Print", icon: Globe },
  { id: "instagram", label: "Instagram", desc: "Perfil & Print", icon: Instagram },
  { id: "google", label: "Google Meu Negócio", desc: "Maps & Print", icon: MapPin },
  { id: "design", label: "Squad Design", desc: "Logo & Cores", icon: Layers },
  { id: "copy", label: "Squad Copy & Bio", desc: "Voz & Catálogo", icon: FileText },
];

export function AiLiveExtractionDisplay({
  url,
  isProcessing,
  progressPercent = 0,
  logs = [],
  screenshots = [],
  activeSquad = "crawl",
  completedSquads = [],
  liveViewerUrl = null,
  currentBrowsingUrl = null,
  errorMessage = null,
  result,
  isApplied = false,
  onApplyResult,
  onCancel,
  className,
}: AiLiveExtractionDisplayProps) {
  const [showLogs, setShowLogs] = useState(false);
  const [logoLoadError, setLogoLoadError] = useState(false);

  const effectiveLogs = result?.logs?.length ? result.logs : logs;
  const effectiveScreenshots = result?.screenshots?.length ? result.screenshots : screenshots;
  const effectiveLiveViewerUrl = liveViewerUrl || result?.live_viewer_url || null;
  const effectiveProgress = result ? 100 : errorMessage ? Math.max(progressPercent, 0) : Math.max(0, Math.min(100, progressPercent));
  const isInstagramTarget = /instagram\.com/i.test(currentBrowsingUrl || url || "");
  const paletteColors = [
    result?.theme_colors?.primary,
    result?.theme_colors?.secondary,
    result?.theme_colors?.accent,
  ].filter((c): c is string => Boolean(c && /^#[0-9a-fA-F]{3,8}$/.test(c)));

  const stageLabel = errorMessage
    ? "Falha na extração"
    : result
    ? "Identidade e catálogo extraídos"
    : activeSquad === "instagram" || (activeSquad === "crawl" && isInstagramTarget)
    ? "Acessando perfil do Instagram..."
    : activeSquad === "google"
    ? "Verificando presença no Google..."
    : activeSquad === "design"
    ? "Extraindo identidade visual..."
    : activeSquad === "copy" || activeSquad === "judge"
    ? "Estruturando DNA e ofertas..."
    : "Lendo site oficial...";

  return (
    <div className={cn("w-full pt-3 border-t border-border/40 space-y-5 font-sans", className)}>
      {/* ── Barra de Progresso Silenciosa + Toggle Discreto de Atividade ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {isProcessing ? (
              <Loader2 className="size-4 text-primary animate-spin motion-reduce:animate-none shrink-0" />
            ) : errorMessage ? (
              <AlertCircle className="size-4 text-destructive shrink-0" />
            ) : (
              <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="text-sm font-medium text-foreground truncate">{stageLabel}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-mono text-muted-foreground">
              {errorMessage ? "Erro" : `${effectiveProgress}%`}
            </span>
            <button
              type="button"
              onClick={() => setShowLogs((v) => !v)}
              className="min-h-11 sm:min-h-8 px-2 text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
            >
              <span>{showLogs ? "Ocultar atividade" : "Ver atividade"}</span>
              {showLogs ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </button>
          </div>
        </div>

        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
          <div
            className={cn(
              "h-full transition-colors duration-300 motion-reduce:transition-none rounded-full",
              errorMessage ? "bg-destructive" : "bg-primary"
            )}
            style={{ width: `${errorMessage ? 100 : effectiveProgress}%` }}
          />
        </div>
      </div>

      {/* ── Erro Real (sem mascarar) ── */}
      {errorMessage && (
        <div role="alert" className="rounded-xl bg-destructive/10 border border-destructive/30 p-4 flex items-start gap-3 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0 mt-1" />
          <div className="space-y-1 min-w-0">
            <p className="font-medium">Não foi possível concluir a extração</p>
            <p className="text-xs break-words">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* ── Console Discreto de Atividade (Opcional) ── */}
      {showLogs && (
        <div className="rounded-xl bg-neutral-950 text-neutral-200 p-4 font-mono text-xs space-y-2 max-h-40 overflow-y-auto">
          {effectiveLogs.length === 0 && isProcessing && (
            <div className="flex items-center gap-2 text-neutral-400">
              <Loader2 className="size-3 animate-spin motion-reduce:animate-none shrink-0" />
              <span>Conectando a {url}...</span>
            </div>
          )}
          {effectiveLogs.map((log) => (
            <div key={log.id} className="flex items-start gap-2 leading-relaxed">
              <span className="text-neutral-500 text-2xs shrink-0">[{log.time}]</span>
              <span
                className={cn(
                  "font-bold shrink-0",
                  log.status === "error"
                    ? "text-destructive"
                    : log.status === "success"
                    ? "text-emerald-400"
                    : log.status === "warning"
                    ? "text-warning"
                    : "text-primary"
                )}
              >
                &gt;
              </span>
              <span className="text-neutral-300 break-words">{log.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* ── Navegador ao Vivo da IA ── */}
      {isProcessing && effectiveLiveViewerUrl && (
        <div className="rounded-xl border border-border/60 bg-background overflow-hidden">
          <div className="bg-muted/40 px-3 py-2 border-b border-border/50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Monitor className="size-3.5 text-primary shrink-0" />
              <span className="text-xs font-medium text-foreground shrink-0">Navegador ao Vivo</span>
              <span className="text-2xs font-mono text-muted-foreground truncate">
                {currentBrowsingUrl || url}
              </span>
            </div>
            <a
              href={effectiveLiveViewerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              <span>Expandir</span>
              <ExternalLink className="size-3" />
            </a>
          </div>
          <div className="aspect-video w-full bg-neutral-950 relative">
            <iframe
              src={effectiveLiveViewerUrl}
              title="Navegador ao vivo da IA"
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-same-origin"
            />
          </div>
        </div>
      )}

      {/* ── Galeria Real de Prints Capturados (apenas fontes realmente acionadas) ── */}
      {(() => {
        const activeSlots: Array<{ key: "site" | "instagram" | "google_business"; title: string; icon: typeof Globe }> = [];
        if (!isInstagramTarget || effectiveScreenshots.some((s) => s.source === "site")) {
          activeSlots.push({ key: "site", title: "Site Oficial", icon: Globe });
        }
        if (
          isInstagramTarget ||
          activeSquad === "instagram" ||
          completedSquads.includes("instagram") ||
          effectiveScreenshots.some((s) => s.source === "instagram")
        ) {
          activeSlots.push({ key: "instagram", title: "Instagram", icon: Instagram });
        }
        if (
          activeSquad === "google" ||
          completedSquads.includes("google") ||
          effectiveScreenshots.some((s) => s.source === "google_business")
        ) {
          activeSlots.push({ key: "google_business", title: "Google Meu Negócio", icon: MapPin });
        }

        const visibleSlots = isProcessing
          ? activeSlots
          : activeSlots.filter((slot) => effectiveScreenshots.some((s) => s.source === slot.key));

        if (visibleSlots.length === 0) return null;

        const gridCols =
          visibleSlots.length === 1
            ? "grid-cols-1 max-w-sm"
            : visibleSlots.length === 2
              ? "grid-cols-1 sm:grid-cols-2"
              : "grid-cols-1 sm:grid-cols-3";

        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Evidências capturadas ({effectiveScreenshots.length}/{visibleSlots.length})
              </span>
            </div>
            <div className={cn("grid gap-3", gridCols)}>
              {visibleSlots.map((slot) => {
                const shot = effectiveScreenshots.find((s) => s.source === slot.key);
                if (shot) {
                  return (
                    <a
                      key={slot.key}
                      href={shot.screenshotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group rounded-xl border border-border/50 bg-background overflow-hidden hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="aspect-video w-full bg-muted overflow-hidden">
                        <img
                          src={shot.screenshotUrl}
                          alt={`Print ${shot.label}`}
                          className="w-full h-full object-cover object-top"
                          loading="lazy"
                        />
                      </div>
                      <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-foreground truncate">{slot.title}</span>
                        <ExternalLink className="size-3.5 text-muted-foreground group-hover:text-primary shrink-0" />
                      </div>
                    </a>
                  );
                }

                return (
                  <div
                    key={slot.key}
                    className="rounded-xl border border-dashed border-border/60 bg-muted/10 overflow-hidden"
                  >
                    <div className="aspect-video w-full flex flex-col items-center justify-center gap-2 text-muted-foreground p-3">
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-primary" />
                      <span className="text-xs text-center">Capturando...</span>
                    </div>
                    <div className="px-3 py-2 border-t border-border/40 text-xs font-medium text-muted-foreground truncate">
                      {slot.title}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* ── Identidade & DNA Editorial (Superfície Única, Zero Micro-Cards) ── */}
      {result && (
        <div className="pt-4 border-t border-border/40 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="size-16 rounded-xl border border-border/60 bg-background p-2 flex items-center justify-center shrink-0 overflow-hidden">
              {result.logo_url && !logoLoadError ? (
                <img
                  src={result.logo_url}
                  alt={`Logo ${result.company_name}`}
                  className="max-w-full max-h-full object-contain"
                  onError={() => setLogoLoadError(true)}
                />
              ) : (
                <span className="text-base font-semibold text-primary">
                  {(result.company_name || "W").slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base font-semibold text-foreground truncate">{result.company_name}</h4>
                {paletteColors.length > 0 && (
                  <div className="flex items-center gap-2">
                    {paletteColors.map((color, idx) => (
                      <svg
                        key={`${color}-${idx}`}
                        viewBox="0 0 16 16"
                        className="size-4 rounded-full border border-border/70 shrink-0"
                        role="img"
                        aria-label={color}
                      >
                        <title>{color}</title>
                        <circle cx="8" cy="8" r="8" fill={color} />
                      </svg>
                    ))}
                  </div>
                )}
              </div>

              {(result.brand_dna?.archetype || result.brand_dna?.tone_of_voice) && (
                <p className="text-sm text-muted-foreground">
                  {[result.brand_dna.archetype, result.brand_dna.tone_of_voice]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
              )}

              {result.tagline && (
                <p className="text-sm text-foreground">{result.tagline}</p>
              )}
            </div>
          </div>

          {(result.bio || result.brand_dna?.positioning_statement) && (
            <div className="space-y-2 pt-3 border-t border-border/30">
              {result.bio && (
                <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                  {result.bio}
                </p>
              )}
              {result.brand_dna?.positioning_statement && (
                <p className="text-sm text-foreground leading-relaxed">
                  {result.brand_dna.positioning_statement}
                </p>
              )}
            </div>
          )}

          {Array.isArray(result.captured_posts) && result.captured_posts.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-border/30">
              <span className="text-xs font-medium text-muted-foreground block">
                Mídias e posts capturados
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                {result.captured_posts.slice(0, 6).map((post, idx) => (
                  <a
                    key={`${post.imageUrl}-${idx}`}
                    href={post.imageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="aspect-square rounded-lg border border-border/50 bg-muted overflow-hidden block hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <img
                      src={post.imageUrl}
                      alt={post.title || `Mídia ${idx + 1}`}
                      className="size-full object-cover"
                      loading="lazy"
                    />
                  </a>
                ))}
              </div>
            </div>
          )}

          {Array.isArray(result.suggested_products) && result.suggested_products.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-border/30">
              <span className="text-xs font-medium text-muted-foreground block">
                Ofertas identificadas ({result.suggested_products.length})
              </span>
              <div className="divide-y divide-border/30">
                {result.suggested_products.slice(0, 6).map((prod, i) => (
                  <div key={`${prod.name}-${i}`} className="py-2 flex items-center justify-between gap-3 text-sm">
                    <span className="text-foreground truncate">{prod.name}</span>
                    <span className="font-mono text-xs font-medium text-primary shrink-0">
                      {prod.price_cents > 0
                        ? (prod.price_cents / 100).toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })
                        : "Sob consulta"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            {onCancel && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onCancel}
                className="h-11 sm:h-9 px-3 rounded-lg text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Recolher
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => onApplyResult(result)}
              className="h-11 sm:h-9 px-5 rounded-lg font-semibold text-xs bg-primary text-primary-foreground hover:bg-primary/90 active:scale-95 transition-transform motion-reduce:transition-none cursor-pointer gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span>{isApplied ? "Reaplicar" : "Aplicar Identidade"}</span>
              <ArrowRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
