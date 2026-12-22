import React, { useEffect, useState } from "react";
import {
  Award,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck2,
  Headphones,
  Landmark,
  Lock,
  Luggage,
  MessageCircle,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import {
  computeRealCountdownState,
  resolveCountdownStylePreset,
  type ResolvedCommercialOffer,
} from "@/lib/tourism/proposal-payment-calc";
import { sanitizeRichTextToPlain, type ProposalWebCountdownConfig } from "@/lib/tourism/proposal-normalization";
import { cn } from "@/lib/utils";

function renderTrustBadgeIcon(iconKey?: string) {
  const cls = "size-4 text-primary shrink-0 mt-1";
  switch (iconKey) {
    case "shield_check":
      return <ShieldCheck className={cls} />;
    case "award":
      return <Award className={cls} />;
    case "file_check":
      return <FileCheck2 className={cls} />;
    case "refresh_cw":
      return <RefreshCw className={cls} />;
    case "headphones":
      return <Headphones className={cls} />;
    case "lock":
      return <Lock className={cls} />;
    case "luggage":
      return <Luggage className={cls} />;
    case "sparkles":
      return <Sparkles className={cls} />;
    case "building":
      return <Building2 className={cls} />;
    case "badge_check":
      return <BadgeCheck className={cls} />;
    default:
      return <CheckCircle2 className="size-4 text-success shrink-0 mt-1" />;
  }
}

export type CommercialPaymentPreference =
  | "pix"
  | "cartao_operadora"
  | "financiamento_bancario"
  | "faturado_agencia";

export interface ProposalCommercialPanelProps {
  offer: ResolvedCommercialOffer;
  currency?: string;
  taxesCents?: number;
  feesCents?: number;
  exchangeRate?: number | null;
  countdownConfig?: ProposalWebCountdownConfig | null;
  validUntil?: string | null;
  paxSummary: string;
  perPersonCents?: number;
  hotelsCount: number;
  flightsCount: number;
  transfersCount: number;
  toursCount: number;
  paymentTerms?: string | null;
  ctaLabel: string;
  ctaDisabled?: boolean;
  selectedPreference?: CommercialPaymentPreference | null;
  selectedInstallments?: number;
  onSelectPayment?: (preference: CommercialPaymentPreference, installments: number) => void;
  onAcceptClick?: (preference: CommercialPaymentPreference | null, installments: number) => void;
  onAskAdvisorClick?: () => void;
  whatsappHref?: string | null;
  isDarkTheme?: boolean;
  compact?: boolean;
  accentStyle?: React.CSSProperties;
  cardSurfaceClassName?: string;
  cardSurfaceStyle?: React.CSSProperties;
  agencyName?: string | null;
  agencyLogoUrl?: string | null;
  dilutedItems?: {
    flights_cents: number;
    hotels_cents: number;
    ground_cents: number;
    taxes_cents: number;
  } | null;
}

export function ProposalCommercialPanel({
  offer,
  currency = "BRL",
  taxesCents = 0,
  feesCents = 0,
  exchangeRate = null,
  countdownConfig,
  validUntil,
  paxSummary,
  perPersonCents = 0,
  hotelsCount,
  flightsCount,
  transfersCount,
  toursCount,
  paymentTerms,
  ctaLabel,
  ctaDisabled = false,
  selectedPreference,
  selectedInstallments,
  onSelectPayment,
  onAcceptClick,
  onAskAdvisorClick,
  whatsappHref,
  isDarkTheme = false,
  compact = false,
  accentStyle,
  cardSurfaceClassName,
  cardSurfaceStyle,
  agencyName,
  agencyLogoUrl,
  dilutedItems = null,
}: ProposalCommercialPanelProps) {
  const [simInstallments, setSimInstallments] = useState<number>(
    selectedInstallments || offer.maxInstallments || 1,
  );
  const [activePref, setActivePref] = useState<CommercialPaymentPreference | null>(
    selectedPreference ?? (offer.cardEnabled ? "cartao_operadora" : offer.pixEnabled ? "pix" : null),
  );
  const [liveCountdown, setLiveCountdown] = useState(offer.countdown);

  useEffect(() => {
    setLiveCountdown(offer.countdown);
    if (!countdownConfig?.enabled) return;
    const timer = setInterval(() => {
      setLiveCountdown(computeRealCountdownState(countdownConfig, validUntil, Date.now()));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdownConfig, validUntil, offer.countdown]);

  useEffect(() => {
    if (selectedInstallments && selectedInstallments >= 1) {
      setSimInstallments(selectedInstallments);
    } else if (simInstallments > offer.maxInstallments) {
      setSimInstallments(offer.maxInstallments);
    }
  }, [selectedInstallments, offer.maxInstallments]);

  const activeMethodMaxInst =
    activePref === "faturado_agencia" && offer.boletoMaxInstallments && offer.boletoMaxInstallments > 1
      ? offer.boletoMaxInstallments
      : Math.max(1, offer.maxInstallments);
  const maxInst = Math.max(1, activeMethodMaxInst);
  const boundedInst = Math.min(maxInst, Math.max(1, simInstallments));
  const activeInstallmentRow =
    activePref === "faturado_agencia"
      ? undefined
      : offer.installmentTable.find((r) => r.count === boundedInst) ||
        offer.installmentTable[offer.installmentTable.length - 1];
  const simulatedInstallmentCents =
    activePref === "faturado_agencia" && offer.boletoInstallmentCents && boundedInst === offer.boletoMaxInstallments
      ? offer.boletoInstallmentCents
      : activeInstallmentRow?.installmentCents ?? Math.round(offer.totalCents / boundedInst);
  const rawPaymentTerms = sanitizeRichTextToPlain(paymentTerms);
  // Suprime o texto legado auto-gerado redundante ("Boleto: Até Xx... | Cartão: Até Xx... | À Vista no Pix:...")
  // para exibir somente observações reais escritas livremente pelo consultor.
  const isLegacyAutoTerms = Boolean(
    rawPaymentTerms &&
      /(?:^|\|\s*)(?:Boleto|Cartão):\s*Até\s+\d+x\s+de\s+R\$/i.test(rawPaymentTerms) &&
      /\|\s*(?:Cartão|À\s*Vista\s+no\s+Pix):/i.test(rawPaymentTerms),
  );
  const cleanPaymentTerms = isLegacyAutoTerms ? "" : rawPaymentTerms;

  const summaryItems = [
    hotelsCount > 0
      ? {
          key: "hotels",
          label: "Hospedagens",
          value: `${hotelsCount} incluída(s)${
            dilutedItems && dilutedItems.hotels_cents > 0
              ? ` · ${formatMoney(dilutedItems.hotels_cents, currency)}`
              : ""
          }`,
        }
      : null,
    flightsCount > 0
      ? {
          key: "flights",
          label: "Voos",
          value: `${flightsCount} trecho(s)${
            dilutedItems && dilutedItems.flights_cents > 0
              ? ` · ${formatMoney(dilutedItems.flights_cents, currency)}`
              : ""
          }`,
        }
      : null,
    transfersCount > 0
      ? {
          key: "transfers",
          label: "Traslados",
          value: `${transfersCount} serviço(s)`,
        }
      : null,
    toursCount > 0
      ? {
          key: "tours",
          label: "Passeios",
          value: `${toursCount} atividade(s)${
            dilutedItems && dilutedItems.ground_cents > 0
              ? ` · ${formatMoney(dilutedItems.ground_cents, currency)}`
              : ""
          }`,
        }
      : null,
  ].filter((item): item is { key: string; label: string; value: string } => Boolean(item));

  const handleChoosePref = (pref: CommercialPaymentPreference, inst = boundedInst) => {
    setActivePref(pref);
    onSelectPayment?.(pref, inst);
  };

  return (
    <div
      style={{ ...cardSurfaceStyle, ...accentStyle }}
      className={cn(
        cardSurfaceClassName ||
          (isDarkTheme
            ? "rounded-2xl border bg-card text-card-foreground border-border"
            : "rounded-2xl border bg-background text-foreground border-border"),
        "p-4 sm:p-5 space-y-4 min-w-0 overflow-hidden",
      )}
    >
      {/* 1. Cabecalho do bloco + Spots reais (se habilitado) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Investimento do Pacote
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="text-xs font-semibold">
            {paxSummary}
          </Badge>
          {offer.spotsRemaining !== null && offer.spotsRemaining > 0 && (
            <Badge variant="outline" className="text-xs font-bold border-warning text-warning-strong bg-warning/15 gap-1">
              <Users className="size-3.5 shrink-0" />
              <span>{offer.spotsLabel}</span>
            </Badge>
          )}
        </div>
      </div>

      {/* 2. Cronometro regressivo real (vinculado a valid_until / prazo customizado) */}
      {liveCountdown.isActive && (!countdownConfig?.placement || countdownConfig.placement === "inside_price_card") && (() => {
        const preset = resolveCountdownStylePreset(
          countdownConfig?.style_preset,
          countdownConfig?.bg_color,
          countdownConfig?.text_color,
        );
        const fmt = countdownConfig?.display_format || "standard";
        const pad = (n: number) => String(Math.max(0, n)).padStart(2, "0");
        const customCountdownStyle: React.CSSProperties | undefined =
          countdownConfig?.bg_color || countdownConfig?.text_color
            ? {
                ...(countdownConfig?.bg_color ? { backgroundColor: countdownConfig.bg_color } : {}),
                ...(countdownConfig?.text_color ? { color: countdownConfig.text_color } : {}),
              }
            : undefined;
        return (
          <div
            style={customCountdownStyle}
            className={cn(
              "p-3 border gap-2",
              fmt === "banner_split"
                ? cn("flex flex-col justify-between rounded-xl", !compact && "sm:flex-row sm:items-center")
                : "flex flex-wrap items-center justify-between",
              !countdownConfig?.bg_color && preset.containerClass,
              fmt === "compact_pill" ? "rounded-full px-4" : "rounded-xl",
            )}
          >
            <div className="space-y-1">
              {fmt === "banner_split" && (
                <span className={cn("inline-block text-2xs font-bold uppercase px-2 py-1 rounded-full", preset.timerClass)}>
                  {preset.badgeText}
                </span>
              )}
              <span className="text-xs font-bold flex items-center gap-2">
                <Clock className="size-4 shrink-0" />
                <span>{liveCountdown.label}</span>
              </span>
            </div>
            {fmt === "scoreboard_cards" ? (
              <div className="inline-flex items-center gap-2">
                {[
                  ...(liveCountdown.days > 0 ? [{ v: String(liveCountdown.days), u: "D" }] : []),
                  { v: pad(liveCountdown.hours), u: "H" },
                  { v: pad(liveCountdown.minutes), u: "M" },
                  { v: pad(liveCountdown.seconds), u: "S" },
                ].map((c) => (
                  <div
                    key={c.u}
                    className={cn("min-w-8 px-2 py-1 rounded-lg text-center leading-tight", preset.timerClass)}
                  >
                    <span className="block text-xs font-mono font-extrabold tabular-nums">{c.v}</span>
                    <span className="block text-2xs font-bold opacity-80">{c.u}</span>
                  </div>
                ))}
              </div>
            ) : (
              <span
                className={cn("text-xs font-mono font-extrabold tabular-nums px-2 py-1 rounded-lg", preset.timerClass)}
              >
                {liveCountdown.days > 0 ? `${liveCountdown.days}d ` : ""}
                {pad(liveCountdown.hours)}h : {pad(liveCountdown.minutes)}m : {pad(liveCountdown.seconds)}s
              </span>
            )}
          </div>
        );
      })()}

      {/* 3. Preco principal & PIX destacado */}
      <div className="space-y-1 min-w-0">
        <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight leading-tight text-foreground break-words">
          {offer.totalCents > 0 ? formatMoney(offer.totalCents, currency) : "Sob consulta"}
        </p>
        {offer.pixEnabled && offer.pixDiscountPercent > 0 && offer.pixFinalCents > 0 && (
          <p className="text-xs font-bold text-success font-mono tabular-nums">
            {formatMoney(offer.pixFinalCents, currency)} no PIX ({offer.pixDiscountPercent}% de desconto)
          </p>
        )}
        {perPersonCents > 0 && (
          <p className="text-xs text-muted-foreground">
            Equivalente a {formatMoney(perPersonCents, currency)} por viajante
          </p>
        )}
        {(taxesCents > 0 || feesCents > 0 || exchangeRate) && (
          <p className="text-xs text-muted-foreground pt-1">
            {[
              taxesCents > 0 ? `Taxas de embarque inclusas: ${formatMoney(taxesCents, currency)}` : null,
              feesCents > 0 ? `Impostos inclusos: ${formatMoney(feesCents, currency)}` : null,
              exchangeRate ? `Câmbio: R$ ${Number(exchangeRate).toFixed(2).replace(".", ",")}` : null,
            ].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

      {/* CTA no Topo (Modo Conversão estilo Mercado Livre) */}
      {offer.pricingCardLayout === "conversion_top_cta" && onAcceptClick && (
        <div className="space-y-2 pt-1">
          <Button
            type="button"
            disabled={ctaDisabled}
            onClick={() => onAcceptClick(activePref, boundedInst)}
            className="w-full h-11 min-h-11 rounded-lg text-sm font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ShieldCheck className="size-4" />
            <span>{ctaLabel}</span>
          </Button>
        </div>
      )}

      {/* 4. Resumo de componentes (Respeita layout configurável no builder) */}
      {summaryItems.length > 0 && (
        offer.summaryGridLayout === "inline_pills" ? (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
            {summaryItems.map((item) => (
              <span
                key={item.key}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-muted text-xs text-foreground font-medium"
              >
                <span className="text-muted-foreground">{item.label}:</span>
                <span className="font-bold">{item.value}</span>
              </span>
            ))}
          </div>
        ) : (
          <div
            className={cn(
              "grid gap-3 text-xs pt-2 border-t border-border",
              summaryItems.length === 1 ? "grid-cols-1" : "grid-cols-2",
            )}
          >
            {summaryItems.map((item, idx) => {
              const isOddLast =
                offer.summaryGridLayout !== "grid_2" &&
                summaryItems.length > 1 &&
                summaryItems.length % 2 === 1 &&
                idx === summaryItems.length - 1;
              return (
                <div key={item.key} className={cn(isOddLast && "col-span-2")}>
                  <span className="text-muted-foreground block">{item.label}</span>
                  <span className="font-bold text-foreground">{item.value}</span>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* 5. Formas de pagamento configuradas pela agencia (TetrisGrid: último card ímpar ocupa 100%) */}
      {(() => {
        const acceptedMethods = [
          offer.pixEnabled
            ? {
                key: "pix" as const,
                pressed: activePref === "pix",
                onClick: () => handleChoosePref("pix", 1),
                icon: <QrCode className="size-3.5 shrink-0 text-success" />,
                title: "PIX",
                titleClass: "text-success",
                subtitle:
                  offer.pixDiscountPercent > 0
                    ? `${offer.pixDiscountPercent}% de desconto à vista`
                    : "À vista imediato",
              }
            : null,
          offer.cardEnabled
            ? {
                key: "card" as const,
                pressed: activePref === "cartao_operadora",
                onClick: () => handleChoosePref("cartao_operadora", boundedInst),
                icon: <CreditCard className="size-3.5 shrink-0 text-primary" />,
                title: "Cartão",
                titleClass: "text-foreground",
                subtitle: `Até ${offer.maxInstallments}x ${offer.interestFree ? "sem juros" : "no cartão"}`,
              }
            : null,
          offer.boletoEnabled
            ? {
                key: "boleto" as const,
                pressed: activePref === "faturado_agencia",
                onClick: () => {
                  const targetBoletoInst = offer.boletoMaxInstallments || 1;
                  setSimInstallments(targetBoletoInst);
                  handleChoosePref("faturado_agencia", targetBoletoInst);
                },
                icon: <Receipt className="size-3.5 shrink-0 text-primary" />,
                title: "Boleto / Faturado",
                titleClass: "text-foreground",
                subtitle:
                  offer.boletoMaxInstallments && offer.boletoMaxInstallments > 1
                    ? `Até ${offer.boletoMaxInstallments}x`
                    : offer.boletoDueDays
                      ? `Venc. ${offer.boletoDueDays}d`
                      : "Sob consulta",
              }
            : null,
          offer.financingEnabled
            ? {
                key: "financing" as const,
                pressed: activePref === "financiamento_bancario",
                onClick: () => handleChoosePref("financiamento_bancario", boundedInst),
                icon: <Landmark className="size-3.5 shrink-0 text-primary" />,
                title: "Financiamento",
                titleClass: "text-foreground",
                subtitle: offer.financingNotes || "Bancos parceiros",
              }
            : null,
        ].filter((m): m is NonNullable<typeof m> => Boolean(m));

        if (acceptedMethods.length === 0) return null;

        return (
          <div className="space-y-2 pt-2 border-t border-border">
            <span className="text-xs font-semibold text-foreground block">Meios Aceitos</span>
            <div
              className={cn(
                "grid gap-2",
                compact || offer.paymentMethodsLayout === "stack" || acceptedMethods.length === 1
                  ? "grid-cols-1"
                  : "grid-cols-1 sm:grid-cols-2",
              )}
            >
              {acceptedMethods.map((method, idx) => {
                const isOddLast =
                  !compact &&
                  offer.paymentMethodsLayout !== "grid_2" &&
                  offer.paymentMethodsLayout !== "stack" &&
                  acceptedMethods.length > 1 &&
                  acceptedMethods.length % 2 === 1 &&
                  idx === acceptedMethods.length - 1;
                return (
                  <button
                    key={method.key}
                    type="button"
                    aria-pressed={method.pressed}
                    onClick={method.onClick}
                    className={cn(
                      "min-w-0 p-3 min-h-11 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring overflow-hidden",
                      isOddLast && "sm:col-span-2 flex flex-wrap items-center justify-between gap-2",
                      method.pressed
                        ? "border-primary bg-primary/10"
                        : "border-transparent bg-muted/45 hover:bg-muted/70",
                    )}
                  >
                    <div className={cn("flex items-center gap-2 text-xs font-bold min-w-0", method.titleClass)}>
                      {method.icon}
                      <span className="truncate">{method.title}</span>
                    </div>
                    <p className={cn("text-xs text-muted-foreground break-words", isOddLast ? "mt-0 shrink-0 font-medium" : "mt-1")}>
                      {method.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* 6. Simulador interativo de parcelas (paridade com classificados) */}
      {offer.showSimulator && maxInst > 1 && (
        <div className="pt-2 border-t border-border space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">Simular Parcelas</span>
            <span className="font-bold font-mono tabular-nums text-primary">
              {boundedInst}x de {formatMoney(simulatedInstallmentCents, currency)}{" "}
              {offer.interestFree && !activeInstallmentRow?.hasInterest ? "sem juros" : ""}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={maxInst}
            step={1}
            value={boundedInst}
            aria-label="Simulador de parcelas do pacote"
            onChange={(e) => {
              const nextInst = Math.min(maxInst, Math.max(1, Number(e.target.value) || 1));
              setSimInstallments(nextInst);
              const nextPref: CommercialPaymentPreference =
                activePref === "financiamento_bancario" ? "financiamento_bancario" : "cartao_operadora";
              setActivePref(nextPref);
              onSelectPayment?.(nextPref, nextInst);
            }}
            className="w-full h-2 rounded-full accent-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex justify-between text-xs text-muted-foreground font-mono">
            <span>1x (à vista)</span>
            <span>{maxInst}x</span>
          </div>
        </div>
      )}

      {cleanPaymentTerms && (
        <div className="p-3 rounded-lg bg-muted border border-border text-xs text-foreground leading-relaxed whitespace-pre-line break-words">
          {cleanPaymentTerms}
        </div>
      )}

      {/* 7. Selos de confianca e selos visuais enviados pela agencia */}
      {(offer.trustBadges.length > 0 || offer.customSealImages.length > 0) && (
        <div className="space-y-3 pt-3 border-t border-border">
          {offer.trustBadges.length > 0 && (
            offer.badgeLayout === "pills" ? (
              <div className="flex flex-wrap gap-2">
                {offer.trustBadges.map((tb) => (
                  <span
                    key={tb.id}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-muted/60 text-xs font-medium text-foreground"
                  >
                    <CheckCircle2 className="size-3.5 text-success shrink-0" />
                    <span>{tb.label}</span>
                  </span>
                ))}
              </div>
            ) : offer.badgeLayout === "grid_2" || offer.badgeLayout === "cards" ? (
              <div
                className={cn(
                  "grid gap-2",
                  offer.trustBadges.length === 1 ? "grid-cols-1" : "grid-cols-2",
                )}
              >
                {offer.trustBadges.map((tb, idx) => {
                  const isOddLast =
                    offer.trustBadges.length > 1 &&
                    offer.trustBadges.length % 2 === 1 &&
                    idx === offer.trustBadges.length - 1;
                  return (
                    <div
                      key={tb.id}
                      className={cn(
                        "p-2 rounded-lg bg-muted/30 flex items-start gap-2 text-xs",
                        offer.badgeLayout === "cards" && "p-3 bg-muted/50",
                        isOddLast && "col-span-2",
                      )}
                    >
                      {renderTrustBadgeIcon(tb.iconKey)}
                      <div className="min-w-0">
                        <span className="font-semibold text-foreground block leading-snug">{tb.label}</span>
                        {offer.badgeLayout === "cards" && tb.description && (
                          <span className="text-2xs text-muted-foreground block leading-snug">{tb.description}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <ul className="space-y-2 text-xs text-muted-foreground">
                {offer.trustBadges.map((tb) => (
                  <li key={tb.id} className="flex items-start gap-2">
                    {renderTrustBadgeIcon(tb.iconKey)}
                    <div className="min-w-0 leading-snug">
                      <span className="text-foreground font-semibold">{tb.label}</span>
                      {tb.description && offer.pricingCardLayout !== "compact" && (
                        <span className="block text-muted-foreground">{tb.description}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )
          )}

          {offer.customSealImages.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {offer.customSealImages.map((seal) => (
                <div
                  key={seal.id}
                  className="flex items-center gap-2 rounded-lg bg-muted/30 px-2 py-1"
                  title={seal.subtitle || seal.title}
                >
                  <img
                    src={seal.image_url}
                    alt={seal.title}
                    className="h-8 w-auto max-w-20 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <span className="text-2xs font-bold text-foreground block leading-tight">{seal.title}</span>
                    {seal.subtitle && (
                      <span className="text-2xs text-muted-foreground block leading-tight">{seal.subtitle}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Card de Reputação Oficial da Agência (Estilo Mercado Livre) */}
      {offer.showAgencyReputationCard && (
        <div className="pt-3 border-t border-border space-y-3">
          <div className="flex items-center gap-3">
            {agencyLogoUrl ? (
              <img
                src={agencyLogoUrl}
                alt={agencyName || "Agência"}
                className="h-10 w-auto max-w-20 object-contain shrink-0"
              />
            ) : (
              <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Building2 className="size-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-foreground flex items-center gap-1">
                <span className="truncate">{agencyName || "Agência Oficial"}</span>
                <BadgeCheck className="size-4 text-primary shrink-0" />
              </p>
              <p className="text-2xs text-muted-foreground">Atendimento verificado Waesy Turismo</p>
            </div>
          </div>
          {offer.agencyReputationHighlights.length > 0 && (
            <div className={cn("grid grid-cols-1 gap-2 text-center bg-muted/30 rounded-xl p-2", !compact && "sm:grid-cols-3")}>
              {offer.agencyReputationHighlights.map((hl, idx) => (
                <div key={`${hl}-${idx}`} className="px-1">
                  <CheckCircle2 className="size-3.5 text-success mx-auto mb-1" />
                  <span className="text-2xs font-semibold text-foreground block leading-tight">{hl}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 8. Acoes principais */}
      <div className="space-y-2 pt-2">
        {offer.pricingCardLayout !== "conversion_top_cta" && onAcceptClick && (
          <Button
            type="button"
            disabled={ctaDisabled}
            onClick={() => onAcceptClick(activePref, boundedInst)}
            className="w-full h-11 min-h-11 rounded-lg text-sm font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ShieldCheck className="size-4" />
            <span>{ctaLabel}</span>
          </Button>
        )}

        {(onAskAdvisorClick || whatsappHref) && (
          <div
            className={cn(
              "grid gap-2",
              !compact && onAskAdvisorClick && whatsappHref ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1",
            )}
          >
            {onAskAdvisorClick && (
              <Button
                type="button"
                variant="outline"
                onClick={onAskAdvisorClick}
                className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Star className="size-4" />
                <span>Consultor IA</span>
              </Button>
            )}
            {whatsappHref && (
              <Button
                asChild
                variant="outline"
                className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="size-4" />
                  <span>WhatsApp</span>
                </a>
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
