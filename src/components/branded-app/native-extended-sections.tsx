/**
 * native-extended-sections.tsx — Renderizadores reais para as 18 seções estendidas (Ondas 2, 7–14).
 * Zero fallbacks sintéticos, zero cores literais, contraste WCAG AA e alvos de toque >= 44px.
 */

import React, { useMemo, useState } from "react";
import {
  CalendarDots,
  Check,
  Copy,
  CreditCard,
  MapPin,
  Play,
  QrCode,
  ShoppingCart,
  Sparkle,
  Tag,
  Timer,
  Users,
  ArrowRight,
  PaperPlaneTilt,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/state/states";
import { HorizontalRail } from "@/components/commerce/horizontal-rail";
import { formatMoney } from "@/lib/money";
import { sanitizeBrandedAppHref } from "@/lib/branded-app-links";
import { computePriceBenchmark } from "@/features/branded-app/model/discovery-pricing.schema";
import { filterPublicCmsItems } from "@/features/branded-app/model/cms-dataset.schema";
import { computeInstallmentOptionsFromQuote } from "@/features/branded-app/model/quick-commerce.schema";
import { cn } from "@/lib/utils";
import type {
  BrandedAppRuntimeBundleDTO,
  BrandedAppSectionDTO,
} from "@/types/branded-app";

export const EXTENDED_NATIVE_SECTION_TYPES = [
  "cms_collection_view",
  "tinted_channel_rail",
  "price_benchmark_meter",
  "offer_ribbon_countdown",
  "schedule_capacity_list",
  "calendar_dots_view",
  "membership_pricing_cards",
  "programs_challenges_grid",
  "on_demand_video_library",
  "quick_shopping_list",
  "installment_radio_list",
  "map_split_results",
  "qr_pin_pass_card",
  "two_line_color_buttons",
  "invite_code_qr_row",
  "coupon_hero_copy",
  "web_to_app_sms_qr",
  "ai_prompt_bar_footer",
] as const;

export type ExtendedNativeSectionType = (typeof EXTENDED_NATIVE_SECTION_TYPES)[number];

export interface ExtendedNativeSectionContext {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  isPreview?: boolean;
  onInspectProduct?: (product: any) => void;
  onInspectClassifiedItem?: (item: any) => void;
  onInspectTourismItem?: (item: any) => void;
  onInspectService?: (service: any) => void;
  onOpenBooking?: (service?: any) => void;
  onOpenQuote?: () => void;
  onQuickAddProduct?: (product: any) => void;
  onOpenAiCopilot?: (prompt?: string) => void;
  onNavigateTab?: (tabId: string) => void;
}

function getString(v: unknown, fallback = ""): string {
  return typeof v === "string" && v.trim() ? v.trim() : fallback;
}

function copyText(text: string, successLabel: string) {
  if (!text) return;
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => toast.success(successLabel))
      .catch(() => toast.error("Não foi possível copiar."));
    return;
  }
  toast.info(text);
}

function CmsCollectionViewSection({ section, bundle, isPreview }: ExtendedNativeSectionContext) {
  const cfg = (section.config || {}) as Record<string, any>;
  const collections = Array.isArray(bundle.cmsCollections) ? bundle.cmsCollections : [];
  const targetSlug = getString(cfg.collectionSlug || section.source_id);
  // V06/Q25: Vínculo explícito obrigatório — nunca faz fallback implícito para collections[0].
  const selected = targetSlug
    ? collections.find((c: any) => c.slug === targetSlug || c.id === targetSlug) || null
    : null;

  const publicItems = useMemo(() => {
    if (!selected || !Array.isArray(selected.items)) return [];
    const filtered = filterPublicCmsItems(selected.items, Date.now(), section.city_filter);
    return filtered.slice(0, section.items_limit || 12);
  }, [selected, section.city_filter, section.items_limit]);

  if (!selected || publicItems.length === 0) {
    if (!isPreview) return null;
    return (
      <section aria-label={section.title || "Coleção CMS"} className="space-y-3">
        {section.title && <h2 className="text-lg font-extrabold text-foreground">{section.title}</h2>}
        <EmptyState
          title={!targetSlug ? "Coleção CMS não vinculada" : "Sem itens publicados"}
          description={
            !targetSlug
              ? "Selecione uma coleção CMS explícita no inspetor para exibir itens reais."
              : "Publique itens na coleção CMS vinculada para exibir aqui."
          }
        />
      </section>
    );
  }

  const viewMode = getString(cfg.viewMode, "cards_grid");

  const extractFields = (item: any) => {
    const dataObj = (item.data || {}) as Record<string, any>;
    const title = getString(item.title || dataObj.title || dataObj.titulo || dataObj.name || dataObj.nome, "Item");
    const summary = getString(
      dataObj.description || dataObj.descricao || dataObj.subtitle || dataObj.subtitulo || dataObj.summary,
    );
    const imageUrl = getString(
      dataObj.image_url || dataObj.cover_url || dataObj.image || dataObj.imagem || dataObj.foto,
    );
    const rawPriceCents =
      typeof dataObj.price_cents === "number"
        ? dataObj.price_cents
        : typeof dataObj.preco_centavos === "number"
          ? dataObj.preco_centavos
          : typeof dataObj.price === "number"
            ? Math.round(dataObj.price * 100)
            : typeof dataObj.preco === "number"
              ? Math.round(dataObj.preco * 100)
              : null;
    const dateLabel = getString(dataObj.date || dataObj.data || dataObj.start_date || item.created_at);
    const stageLabel = getString(dataObj.stage || dataObj.etapa || dataObj.category || dataObj.categoria || "Geral");
    return { title, summary, imageUrl, priceVal: rawPriceCents, dateLabel, stageLabel, dataObj };
  };

  const renderCard = (item: any) => {
    const { title, summary, imageUrl, priceVal } = extractFields(item);
    return (
      <article
        key={item.id}
        className={cn(
          "rounded-xl border border-border bg-card overflow-hidden flex",
          viewMode === "carousel" ? "w-64 shrink-0 flex-col" : "flex-col sm:flex-row",
        )}
      >
        {imageUrl && (
          <div
            className={cn(
              "aspect-4/3 shrink-0 bg-muted overflow-hidden",
              viewMode === "carousel" ? "w-full" : "sm:w-36",
            )}
          >
            <img
              src={imageUrl}
              alt={title}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          </div>
        )}
        <div className="p-4 flex-1 min-w-0 flex flex-col justify-between gap-2">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-foreground line-clamp-2">{title}</h3>
            {summary && (
              <p className="text-xs text-muted-foreground line-clamp-2">{summary}</p>
            )}
          </div>
          {priceVal !== null && priceVal > 0 && (
            <p className="text-sm font-extrabold text-primary">{formatMoney(priceVal)}</p>
          )}
        </div>
      </article>
    );
  };

  const kanbanGroups = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const item of publicItems) {
      const { stageLabel } = extractFields(item);
      const list = map.get(stageLabel) || [];
      list.push(item);
      map.set(stageLabel, list);
    }
    return Array.from(map.entries());
  }, [publicItems]);

  return (
    <section aria-label={section.title || selected.name} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1 min-w-0">
          {getString(cfg.badge) && (
            <Badge variant="secondary" className="text-2xs">
              {getString(cfg.badge)}
            </Badge>
          )}
          <h2 className="text-lg font-extrabold text-foreground tracking-tight">
            {section.title || selected.name}
          </h2>
          {getString(cfg.subtitle) && (
            <p className="text-xs text-muted-foreground">{getString(cfg.subtitle)}</p>
          )}
        </div>
        <Badge variant="outline" className="text-2xs shrink-0">
          {publicItems.length} itens
        </Badge>
      </div>
      {viewMode === "carousel" ? (
        <HorizontalRail title={section.title || selected.name}>{publicItems.map(renderCard)}</HorizontalRail>
      ) : viewMode === "table" ? (
        <div className="rounded-xl border border-border bg-card overflow-x-auto"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40">
              <tr>
                <th className="px-4 py-3 font-bold text-foreground">Item</th>
                <th className="px-4 py-3 font-bold text-foreground">Detalhes</th>
                <th className="px-4 py-3 font-bold text-foreground text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {publicItems.map((item: any) => {
                const { title, summary, priceVal } = extractFields(item);
                return (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-semibold text-foreground">{title}</td>
                    <td className="px-4 py-3 text-muted-foreground">{summary || "—"}</td>
                    <td className="px-4 py-3 text-right font-bold text-primary">
                      {priceVal !== null && priceVal > 0 ? formatMoney(priceVal) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : viewMode === "timeline" || viewMode === "calendar" ? (
        <ol className="space-y-3 border-l-2 border-border pl-4">
          {publicItems.map((item: any) => {
            const { title, summary, dateLabel, priceVal } = extractFields(item);
            return (
              <li key={item.id} className="rounded-xl border border-border bg-card p-4 space-y-1">
                {dateLabel && (
                  <p className="text-2xs font-bold uppercase text-primary">{dateLabel.slice(0, 10)}</p>
                )}
                <h3 className="text-sm font-bold text-foreground">{title}</h3>
                {summary && <p className="text-xs text-muted-foreground">{summary}</p>}
                {priceVal !== null && priceVal > 0 && (
                  <p className="text-xs font-extrabold text-primary">{formatMoney(priceVal)}</p>
                )}
              </li>
            );
          })}
        </ol>
      ) : viewMode === "kanban" ? (
        <div className="flex gap-3 overflow-x-auto pb-2"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          {kanbanGroups.map(([stage, groupItems]) => (
            <div key={stage} className="w-72 shrink-0 rounded-xl border border-border bg-muted/30 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-foreground truncate">{stage}</span>
                <Badge variant="outline" className="text-2xs">{groupItems.length}</Badge>
              </div>
              <div className="space-y-2">
                {groupItems.map((item: any) => {
                  const { title, summary } = extractFields(item);
                  return (
                    <article key={item.id} className="rounded-lg border border-border bg-card p-3 space-y-1">
                      <h3 className="text-xs font-bold text-foreground">{title}</h3>
                      {summary && <p className="text-2xs text-muted-foreground line-clamp-2">{summary}</p>}
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div
          className={cn(
            "grid gap-3",
            viewMode === "list" ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2",
          )}
        >
          {publicItems.map(renderCard)}
        </div>
      )}
    </section>
  );
}

function TintedChannelRailSection({ section, bundle, onInspectClassifiedItem }: ExtendedNativeSectionContext) {
  const items = (bundle.classifieds || []).slice(0, section.items_limit || 10);
  if (items.length === 0) return null;

  return (
    <section
      aria-label={section.title || "Achados do Canal"}
      className="rounded-2xl bg-muted/60 border border-border/60 p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">
          {section.title || "Seleção em Destaque"}
        </h2>
        <Badge variant="secondary" className="text-2xs">
          {items.length} ativos
        </Badge>
      </div>
      <HorizontalRail title={section.title || "Seleção em Destaque"}>
        {items.map((item: any) => {
          const img = Array.isArray(item.images) ? item.images[0] : item.image_url || null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onInspectClassifiedItem?.(item)}
              className="w-56 shrink-0 rounded-xl bg-card border border-border overflow-hidden text-left flex flex-col min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {img && (
                <div className="aspect-4/3 w-full bg-muted overflow-hidden">
                  <img src={img} alt={item.title} className="h-full w-full object-cover" loading="lazy" />
                </div>
              )}
              <div className="p-3 space-y-1">
                <p className="text-xs font-bold text-foreground line-clamp-2">{item.title}</p>
                {typeof item.price_cents === "number" && item.price_cents > 0 && (
                  <p className="text-sm font-extrabold text-primary">{formatMoney(item.price_cents)}</p>
                )}
              </div>
            </button>
          );
        })}
      </HorizontalRail>
    </section>
  );
}

function PriceBenchmarkMeterSection({ section, bundle, isPreview }: ExtendedNativeSectionContext) {
  const cfg = (section.config || {}) as Record<string, any>;
  const targetPriceCents =
    typeof cfg.priceCents === "number" && cfg.priceCents > 0
      ? cfg.priceCents
      : typeof bundle.classifieds?.[0]?.price_cents === "number"
        ? bundle.classifieds[0].price_cents
        : null;

  const comparablePrices = (bundle.classifieds || [])
    .map((c: any) => Number(c.price_cents))
    .filter((v: number) => Number.isFinite(v) && v > 0);

  const benchmark = useMemo(() => {
    if (!targetPriceCents) return null;
    return computePriceBenchmark({
      subjectPriceCents: targetPriceCents,
      comparablePricesCents: comparablePrices,
      currency: "BRL",
      criteria: section.title || "categoria",
      asOfIso: new Date().toISOString(),
    });
  }, [targetPriceCents, comparablePrices, section.title]);

  if (!benchmark) {
    if (!isPreview) return null;
    return (
      <section aria-label={section.title || "Comparativo de Preço"} className="space-y-2">
        <h2 className="text-base font-extrabold text-foreground">
          {section.title || "Comparativo de Preço"}
        </h2>
        <EmptyState
          title="Amostra insuficiente"
          description="São necessárias pelo menos 10 ofertas comparáveis reais para exibir a faixa."
        />
      </section>
    );
  }

  return (
    <section
      aria-label={section.title || "Comparativo de Preço"}
      className="rounded-xl border border-border bg-card p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold text-foreground">
          {section.title || "Referência de Preço da Categoria"}
        </h2>
        <Badge variant="outline" className="text-2xs">
          Amostra: {benchmark.sampleCount}
        </Badge>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-muted/50 p-2">
          <span className="text-2xs text-muted-foreground block">Item</span>
          <span className="text-xs font-bold text-foreground">{formatMoney(benchmark.subjectPriceCents)}</span>
        </div>
        <div className="rounded-lg bg-primary/10 p-2">
          <span className="text-2xs text-primary block">Média</span>
          <span className="text-xs font-extrabold text-primary">{formatMoney(benchmark.referenceAverageCents)}</span>
        </div>
        <div className="rounded-lg bg-muted/50 p-2">
          <span className="text-2xs text-muted-foreground block">Variação</span>
          <span className="text-xs font-bold text-foreground">
            {benchmark.deltaPercent > 0 ? `+${benchmark.deltaPercent.toFixed(1)}%` : `${benchmark.deltaPercent.toFixed(1)}%`}
          </span>
        </div>
      </div>
    </section>
  );
}

function OfferRibbonCountdownSection({ section, bundle }: ExtendedNativeSectionContext) {
  const offers = (bundle.hotOffers || []).slice(0, section.items_limit || 6);
  if (offers.length === 0) return null;

  return (
    <section aria-label={section.title || "Ofertas com Validade"} className="space-y-3">
      <div className="flex items-center gap-2">
        <Timer className="size-4 text-primary" />
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">
          {section.title || "Ofertas por Tempo Limitado"}
        </h2>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {offers.map((offer: any) => {
          const validUntil = offer.ends_at || offer.expires_at;
          const formattedDate = validUntil
            ? new Date(validUntil).toLocaleDateString("pt-BR")
            : null;
          return (
            <div
              key={offer.id}
              className="rounded-xl border border-border bg-card p-4 flex items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <Badge variant="secondary" className="text-2xs">
                  {offer.badge_label || "Oferta Ativa"}
                </Badge>
                <p className="text-sm font-bold text-foreground truncate">
                  {offer.title || offer.headline || "Oferta especial"}
                </p>
                {formattedDate && (
                  <p className="text-2xs text-muted-foreground">Válida até {formattedDate}</p>
                )}
              </div>
              {typeof offer.price_cents === "number" && offer.price_cents > 0 && (
                <span className="text-sm font-extrabold text-primary shrink-0">
                  {formatMoney(offer.price_cents)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ScheduleCapacityListSection({ section, bundle, onOpenBooking }: ExtendedNativeSectionContext) {
  const resources = (bundle.bookingResources || []).slice(0, section.items_limit || 8);
  const services = (bundle.services || []).slice(0, section.items_limit || 8);
  if (resources.length === 0 && services.length === 0) return null;

  return (
    <section aria-label={section.title || "Agenda e Capacidade"} className="space-y-3">
      <h2 className="text-lg font-extrabold text-foreground tracking-tight">
        {section.title || "Agenda & Horários"}
      </h2>
      <div className="space-y-2">
        {(resources.length > 0 ? resources : services).map((item: any) => (
          <div
            key={item.id}
            className="rounded-xl border border-border bg-card p-4 flex items-center justify-between gap-3"
          >
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-bold text-foreground truncate">{item.name || item.title}</p>
              <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
                {typeof item.capacity === "number" && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="size-3" /> Capacidade: {item.capacity}
                  </span>
                )}
                {typeof item.duration_minutes === "number" && (
                  <span>{item.duration_minutes} min</span>
                )}
              </div>
            </div>
            <Button
              type="button"
              onClick={() => onOpenBooking?.(item)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Reservar
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}

function CalendarDotsViewSection({ section, bundle, onOpenBooking }: ExtendedNativeSectionContext) {
  const events = (bundle.events || []).slice(0, 12);
  if (events.length === 0) return null;

  return (
    <section aria-label={section.title || "Calendário"} className="space-y-3">
      <div className="flex items-center gap-2">
        <CalendarDots className="size-4 text-primary" />
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">
          {section.title || "Próximas Datas"}
        </h2>
      </div>
      <HorizontalRail title={section.title || "Próximas Datas"}>
        {events.map((ev: any) => {
          const dt = ev.event_date ? new Date(ev.event_date) : null;
          const dayLabel = dt && Number.isFinite(dt.getTime())
            ? dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })
            : "Data";
          return (
            <button
              key={ev.id}
              type="button"
              onClick={() => onOpenBooking?.(ev)}
              className="shrink-0 min-w-28 rounded-xl border border-border bg-card p-3 text-left space-y-1 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="inline-flex items-center gap-2 text-2xs font-bold text-primary">
                <span className="size-2 rounded-full bg-primary" />
                {dayLabel}
              </span>
              <p className="text-xs font-semibold text-foreground line-clamp-2">{ev.title}</p>
            </button>
          );
        })}
      </HorizontalRail>
    </section>
  );
}

function MembershipPricingCardsSection({ section, bundle, onOpenBooking }: ExtendedNativeSectionContext) {
  const cfg = (section.config || {}) as Record<string, any>;
  const customCards = Array.isArray(cfg.cards) ? cfg.cards : [];
  const plans =
    customCards.length > 0
      ? customCards.map((c: any, idx: number) => ({
          id: c.id || `plan-${idx}`,
          name: c.title || "Plano",
          description: c.subtitle || "",
          price_cents: typeof c.price_cents === "number" ? c.price_cents : null,
          priceLabel: c.priceLabel || null,
        }))
      : Array.isArray(bundle.subscriptionPlans) && bundle.subscriptionPlans.length > 0
        ? bundle.subscriptionPlans
        : bundle.services || [];
  if (plans.length === 0) return null;

  return (
    <section aria-label={section.title || "Planos"} className="space-y-3">
      <h2 className="text-lg font-extrabold text-foreground tracking-tight">
        {section.title || "Planos e Assinaturas"}
      </h2>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {plans.slice(0, section.items_limit || 6).map((plan: any) => {
          const price = typeof plan.price_cents === "number" ? plan.price_cents : null;
          return (
            <div key={plan.id} className="rounded-xl border border-border bg-card p-5 space-y-3">
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-foreground">{plan.name || plan.title}</h3>
                {plan.description && (
                  <p className="text-xs text-muted-foreground line-clamp-3">{plan.description}</p>
                )}
              </div>
              <p className="text-xl font-black text-foreground">
                {price !== null && price > 0
                  ? formatMoney(price)
                  : plan.priceLabel
                    ? String(plan.priceLabel)
                    : "Sob consulta"}
              </p>
              <Button
                type="button"
                onClick={() => onOpenBooking?.(plan)}
                className="w-full h-11 min-h-11 rounded-xl text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {getString(cfg.ctaLabel, "Conhecer Plano")}
              </Button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ProgramsChallengesGridSection({ section, bundle, isPreview, onOpenQuote }: ExtendedNativeSectionContext) {
  const cfg = (section.config || {}) as Record<string, any>;
  const targetSlug = getString(cfg.collectionSlug || section.source_id);
  const cmsCollections = Array.isArray(bundle.cmsCollections) ? bundle.cmsCollections : [];
  const matchedCollections = targetSlug
    ? cmsCollections.filter((c: any) => c.slug === targetSlug || c.id === targetSlug)
    : [];
  const items = matchedCollections.flatMap((c: any) =>
    Array.isArray(c.items) ? filterPublicCmsItems(c.items, Date.now(), section.city_filter) : [],
  );
  if (items.length === 0) {
    if (!isPreview) return null;
    return (
      <section aria-label={section.title || "Programas e Desafios"} className="space-y-3">
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">
          {section.title || "Programas & Desafios"}
        </h2>
        <EmptyState
          title={!targetSlug ? "Vincule uma coleção CMS de programas" : "Sem programas publicados"}
          description="Associe uma coleção CMS explícita no inspetor com itens publicados."
        />
      </section>
    );
  }

  return (
    <section aria-label={section.title || "Programas e Desafios"} className="space-y-3">
      <h2 className="text-lg font-extrabold text-foreground tracking-tight">
        {section.title || "Programas & Desafios"}
      </h2>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {items.slice(0, section.items_limit || 6).map((item: any) => (
          <article key={item.id} className="rounded-xl border border-border bg-card p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
              {item.data?.duration && (
                <Badge variant="outline" className="text-2xs">
                  {String(item.data.duration)}
                </Badge>
              )}
              {(item.data?.description || item.data?.descricao) && (
                <p className="text-xs text-muted-foreground line-clamp-2">
                  {String(item.data.description || item.data.descricao)}
                </p>
              )}
            </div>
            {onOpenQuote && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenQuote()}
                className="h-11 min-h-11 w-full rounded-xl text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Participar
              </Button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function OnDemandVideoLibrarySection({ section, bundle, isPreview }: ExtendedNativeSectionContext) {
  const cfg = (section.config || {}) as Record<string, any>;
  const targetSlug = getString(cfg.collectionSlug || section.source_id);
  const cmsCollections = Array.isArray(bundle.cmsCollections) ? bundle.cmsCollections : [];
  const matchedCollections = targetSlug
    ? cmsCollections.filter((c: any) => c.slug === targetSlug || c.id === targetSlug)
    : [];
  const videos = matchedCollections
    .flatMap((c: any) => (Array.isArray(c.items) ? filterPublicCmsItems(c.items, Date.now(), section.city_filter) : []))
    .filter((it: any) => typeof it?.data?.video_url === "string" && it.data.video_url.trim());
  if (videos.length === 0) {
    if (!isPreview) return null;
    return (
      <section aria-label={section.title || "Biblioteca de Vídeos"} className="space-y-3">
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">
          {section.title || "Vídeos Sob Demanda"}
        </h2>
        <EmptyState
          title={!targetSlug ? "Vincule uma coleção CMS de vídeos" : "Sem vídeos publicados"}
          description="Associe uma coleção CMS explícita contendo itens com campo video_url."
        />
      </section>
    );
  }

  return (
    <section aria-label={section.title || "Biblioteca de Vídeos"} className="space-y-3">
      <h2 className="text-lg font-extrabold text-foreground tracking-tight">
        {section.title || "Vídeos Sob Demanda"}
      </h2>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {videos.slice(0, section.items_limit || 6).map((video: any) => (
          <article key={video.id} className="rounded-xl border border-border bg-card overflow-hidden">
            <video
              controls
              preload="metadata"
              poster={video.data?.poster_url || undefined}
              className="w-full aspect-video bg-muted"
              src={video.data.video_url}
            />
            <div className="p-3 flex items-center gap-2">
              <Play className="size-4 text-primary shrink-0" />
              <p className="text-xs font-bold text-foreground truncate">{video.title}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function QuickShoppingListSection({ section, bundle, onQuickAddProduct }: ExtendedNativeSectionContext) {
  const products = (bundle.products || []).slice(0, section.items_limit || 8);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  if (products.length === 0) return null;

  const toggle = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <section aria-label={section.title || "Lista Rápida"} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">
          {section.title || "Lista Rápida de Compras"}
        </h2>
        <Badge variant="outline" className="text-2xs">
          {checkedIds.length}/{products.length}
        </Badge>
      </div>
      <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden">
        {products.map((p: any) => {
          const checked = checkedIds.includes(p.id);
          return (
            <div key={p.id} className="flex items-center gap-3 p-3 min-h-11">
              <button
                type="button"
                onClick={() => toggle(p.id)}
                aria-label={checked ? `Desmarcar ${p.title}` : `Marcar ${p.title}`}
                className="size-11 min-h-11 min-w-11 flex items-center justify-center shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    "size-6 rounded-md border flex items-center justify-center",
                    checked ? "bg-primary border-primary text-primary-foreground" : "border-input bg-background",
                  )}
                >
                  {checked && <Check className="size-4" />}
                </span>
              </button>
              <div className="flex-1 min-w-0">
                <p className={cn("text-xs font-semibold truncate", checked && "line-through text-muted-foreground")}>
                  {p.title}
                </p>
                {typeof p.priceCents === "number" && (
                  <p className="text-2xs font-bold text-primary">{formatMoney(p.priceCents)}</p>
                )}
              </div>
              {onQuickAddProduct && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onQuickAddProduct(p)}
                  className="h-11 min-h-11 px-3 rounded-lg text-2xs font-bold gap-1 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ShoppingCart className="size-4" />
                  <span>Adicionar</span>
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function InstallmentRadioListSection({ section, bundle }: ExtendedNativeSectionContext) {
  const cfg = (section.config || {}) as Record<string, any>;
  const baseCents =
    typeof cfg.totalCents === "number" && cfg.totalCents > 0
      ? cfg.totalCents
      : typeof bundle.products?.[0]?.priceCents === "number"
        ? bundle.products[0].priceCents
        : 0;
  const maxInstallments = Math.min(12, Math.max(1, Number(cfg.maxInstallments || 6)));
  const [selectedCount, setSelectedCount] = useState(1);

  if (baseCents <= 0) return null;

  const options = computeInstallmentOptionsFromQuote({
    quoteId: section.id,
    totalCents: baseCents,
    maxInstallments,
    feeBearer: "merchant",
  });

  return (
    <section aria-label={section.title || "Parcelamento"} className="space-y-3">
      <div className="flex items-center gap-2">
        <CreditCard className="size-4 text-primary" />
        <h2 className="text-base font-extrabold text-foreground">
          {section.title || "Simulação de Parcelamento"}
        </h2>
      </div>
      <div className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden">
        {options.map((opt) => (
          <label
            key={opt.installments}
            className="flex items-center justify-between gap-3 px-4 py-3 min-h-11 cursor-pointer"
          >
            <span className="flex items-center gap-3 text-xs font-medium text-foreground">
              <input
                type="radio"
                name={`inst-${section.id}`}
                checked={selectedCount === opt.installments}
                onChange={() => setSelectedCount(opt.installments)}
                className="size-4 accent-primary"
              />
              <span>
                {opt.installments}x de {formatMoney(opt.installmentValueCents)}
              </span>
            </span>
            <Badge variant="outline" className="text-2xs">
              {opt.hasInterest ? `${opt.interestRatePercent}% a.m.` : "Sem juros"}
            </Badge>
          </label>
        ))}
      </div>
    </section>
  );
}

function MapSplitResultsSection({ section, bundle, onInspectTourismItem, onInspectClassifiedItem }: ExtendedNativeSectionContext) {
  const results =
    bundle.tourismItems && bundle.tourismItems.length > 0
      ? bundle.tourismItems
      : bundle.classifieds || [];
  if (results.length === 0) return null;

  const hasCoords = typeof bundle.store.latitude === "number" && typeof bundle.store.longitude === "number";
  const mapsHref = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${bundle.store.latitude},${bundle.store.longitude}`
    : bundle.store.address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(bundle.store.address)}`
      : null;

  return (
    <section aria-label={section.title || "Mapa e Resultados"} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">
          {section.title || "Mapa & Opções"}
        </h2>
        {mapsHref && (
          <Button asChild variant="outline" className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2">
            <a href={mapsHref} target="_blank" rel="noopener noreferrer">
              <MapPin className="size-4" />
              <span>Abrir Mapa</span>
            </a>
          </Button>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {results.slice(0, section.items_limit || 6).map((item: any) => (
          <button
            key={item.id}
            type="button"
            onClick={() =>
              bundle.tourismItems && bundle.tourismItems.length > 0
                ? onInspectTourismItem?.(item)
                : onInspectClassifiedItem?.(item)
            }
            className="rounded-xl border border-border bg-card p-4 text-left space-y-1 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <p className="text-sm font-bold text-foreground truncate">{item.title}</p>
            <p className="text-2xs text-muted-foreground truncate">
              {item.destination || item.location || item.city || bundle.store.city || ""}
            </p>
            {typeof item.price_cents === "number" && item.price_cents > 0 && (
              <p className="text-xs font-extrabold text-primary">{formatMoney(item.price_cents)}</p>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

function QrPinPassCardSection({ section, bundle, onNavigateTab }: ExtendedNativeSectionContext) {
  const cfg = (section.config || {}) as Record<string, any>;
  const code = getString(cfg.passCode);
  const portalTab = (bundle.appConfig?.navigation_tabs || []).find(
    (t: any) => t.kind === "client_portal" && t.enabled !== false,
  );
  return (
    <section aria-label={section.title || "Credencial Digital"} className="rounded-xl border border-border bg-card p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <QrCode className="size-5 text-primary" />
          <h2 className="text-sm font-extrabold text-foreground">
            {section.title || "Carteirinha & Passe Digital"}
          </h2>
        </div>
        <Badge variant="secondary" className="text-2xs">
          Acesso Autenticado
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        {code
          ? `Código ativo vinculado à sua conta: ${code}`
          : "Abra a sua área do cliente para visualizar o passe autenticado e histórico de acessos."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {code && (
          <Button
            type="button"
            variant="outline"
            onClick={() => copyText(code, "Código da credencial copiado.")}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Copy className="size-4" />
            <span>Copiar Código</span>
          </Button>
        )}
        {onNavigateTab && (
          <Button
            type="button"
            onClick={() => onNavigateTab(portalTab?.id || "minha_area")}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Abrir Minha Área
          </Button>
        )}
      </div>
    </section>
  );
}

function TwoLineColorButtonsSection({ section }: ExtendedNativeSectionContext) {
  const cfg = (section.config || {}) as Record<string, any>;
  const items = Array.isArray(cfg.items) && cfg.items.length > 0
    ? cfg.items
    : Array.isArray(cfg.cards)
      ? cfg.cards
      : [];
  const validItems = items
    .map((item: any, idx: number) => {
      const rawUrl = typeof item?.href === "string" ? item.href : typeof item?.linkUrl === "string" ? item.linkUrl : "";
      const safeHref = rawUrl && rawUrl.trim() !== "#" ? sanitizeBrandedAppHref(rawUrl) : null;
      return { item, idx, safeHref };
    })
    .filter((entry: any) => Boolean(entry.safeHref));

  if (validItems.length === 0) return null;

  return (
    <section aria-label={section.title || "Atalhos"} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {validItems.map(({ item, idx, safeHref }: any) => (
        <a
          key={item.id || idx}
          href={safeHref}
          className="rounded-xl border border-border bg-card p-4 min-h-11 flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground truncate">{item.title || "Atalho"}</p>
            {item.subtitle && (
              <p className="text-2xs text-muted-foreground truncate">{item.subtitle}</p>
            )}
          </div>
          <ArrowRight className="size-4 text-primary shrink-0" />
        </a>
      ))}
    </section>
  );
}

function InviteCodeQrRowSection({ section, bundle }: ExtendedNativeSectionContext) {
  const cfg = (section.config || {}) as Record<string, any>;
  const code = getString(cfg.inviteCode || bundle.store.slug.toUpperCase());
  const appUrl = `/app/${bundle.store.slug}`;

  return (
    <section aria-label={section.title || "Convite"} className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
      <div className="space-y-1 min-w-0">
        <p className="text-xs font-bold text-foreground">{section.title || "Compartilhe este App"}</p>
        <p className="text-xs font-mono text-muted-foreground truncate">{code}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Button
          type="button"
          variant="outline"
          onClick={() => copyText(code, "Código copiado.")}
          className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Copy className="size-4" />
          <span>Copiar Código</span>
        </Button>
        <Button
          type="button"
          onClick={() =>
            copyText(
              typeof window !== "undefined" ? `${window.location.origin}${appUrl}` : appUrl,
              "Link do app copiado.",
            )
          }
          className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Copiar Link
        </Button>
      </div>
    </section>
  );
}

function CouponHeroCopySection({ section, bundle }: ExtendedNativeSectionContext) {
  const coupon = (bundle.coupons || [])[0];
  if (!coupon) return null;

  return (
    <section aria-label={section.title || "Cupom"} className="rounded-xl border border-border bg-card p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2">
          <Tag className="size-4 text-primary" />
          <Badge variant="secondary" className="text-2xs">
            Cupom Ativo
          </Badge>
        </div>
        <h2 className="text-base font-extrabold text-foreground">
          {section.title || `Use o cupom ${coupon.code}`}
        </h2>
        <p className="text-xs text-muted-foreground">
          {coupon.discount_type === "percentage"
            ? `${coupon.discount_value}% de desconto`
            : `${formatMoney(coupon.discount_value * 100)} de desconto`}
        </p>
      </div>
      <Button
        type="button"
        onClick={() => copyText(coupon.code, `Cupom ${coupon.code} copiado.`)}
        className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Copy className="size-4" />
        <span>Copiar {coupon.code}</span>
      </Button>
    </section>
  );
}

function WebToAppSmsQrSection({ section, bundle }: ExtendedNativeSectionContext) {
  const appPath = `/app/${bundle.store.slug}`;
  return (
    <section aria-label={section.title || "Instalar App"} className="rounded-xl border border-border bg-card p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div className="space-y-1">
        <h2 className="text-base font-extrabold text-foreground">
          {section.title || `Tenha o ${bundle.appConfig.app_name} no celular`}
        </h2>
        <p className="text-xs text-muted-foreground">
          Abra o link direto no navegador do celular e toque em Adicionar à Tela Inicial.
        </p>
      </div>
      <Button
        type="button"
        onClick={() =>
          copyText(
            typeof window !== "undefined" ? `${window.location.origin}${appPath}` : appPath,
            "Link de instalação copiado.",
          )
        }
        className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Copiar Link do App
      </Button>
    </section>
  );
}

function AiPromptBarFooterSection({ section, onOpenAiCopilot }: ExtendedNativeSectionContext) {
  const [prompt, setPrompt] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    onOpenAiCopilot?.(prompt.trim());
    setPrompt("");
  };

  return (
    <section aria-label={section.title || "Assistente"} className="rounded-xl border border-border bg-card p-4 space-y-2">
      <div className="flex items-center gap-2 text-xs font-bold text-foreground">
        <Sparkle className="size-4 text-primary" />
        <span>{section.title || "Pergunte ao Assistente"}</span>
      </div>
      <form onSubmit={submit} className="flex items-center gap-2">
        <Input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Como podemos ajudar?"
          className="h-11 min-h-11 flex-1 text-xs"
        />
        <Button
          type="submit"
          size="icon"
          aria-label="Enviar pergunta"
          className="size-11 min-h-11 min-w-11 shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PaperPlaneTilt className="size-4" />
        </Button>
      </form>
    </section>
  );
}

export function renderExtendedNativeSection(ctx: ExtendedNativeSectionContext): React.ReactNode | undefined {
  switch (ctx.section.section_type) {
    case "cms_collection_view":
      return <CmsCollectionViewSection key={ctx.section.id} {...ctx} />;
    case "tinted_channel_rail":
      return <TintedChannelRailSection key={ctx.section.id} {...ctx} />;
    case "price_benchmark_meter":
      return <PriceBenchmarkMeterSection key={ctx.section.id} {...ctx} />;
    case "offer_ribbon_countdown":
      return <OfferRibbonCountdownSection key={ctx.section.id} {...ctx} />;
    case "schedule_capacity_list":
      return <ScheduleCapacityListSection key={ctx.section.id} {...ctx} />;
    case "calendar_dots_view":
      return <CalendarDotsViewSection key={ctx.section.id} {...ctx} />;
    case "membership_pricing_cards":
      return <MembershipPricingCardsSection key={ctx.section.id} {...ctx} />;
    case "programs_challenges_grid":
      return <ProgramsChallengesGridSection key={ctx.section.id} {...ctx} />;
    case "on_demand_video_library":
      return <OnDemandVideoLibrarySection key={ctx.section.id} {...ctx} />;
    case "quick_shopping_list":
      return <QuickShoppingListSection key={ctx.section.id} {...ctx} />;
    case "installment_radio_list":
      return <InstallmentRadioListSection key={ctx.section.id} {...ctx} />;
    case "map_split_results":
      return <MapSplitResultsSection key={ctx.section.id} {...ctx} />;
    case "qr_pin_pass_card":
      return <QrPinPassCardSection key={ctx.section.id} {...ctx} />;
    case "two_line_color_buttons":
      return <TwoLineColorButtonsSection key={ctx.section.id} {...ctx} />;
    case "invite_code_qr_row":
      return <InviteCodeQrRowSection key={ctx.section.id} {...ctx} />;
    case "coupon_hero_copy":
      return <CouponHeroCopySection key={ctx.section.id} {...ctx} />;
    case "web_to_app_sms_qr":
      return <WebToAppSmsQrSection key={ctx.section.id} {...ctx} />;
    case "ai_prompt_bar_footer":
      return <AiPromptBarFooterSection key={ctx.section.id} {...ctx} />;
    default:
      return undefined;
  }
}
