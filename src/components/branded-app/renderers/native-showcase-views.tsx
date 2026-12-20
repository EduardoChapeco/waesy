/**
 * native-showcase-views.tsx — Renderizadores Nativos Distintos de Vitrines, Mosaicos,
 * Tabelas de Preços, Equipe, Depoimentos, Antes/Depois, Shop the Look, Tabela de Medidas e Galeria.
 * Zero acoplamento com OmniEditor / OmniPageRenderer. Zero hex hardcoded.
 */

import React, { useState } from "react";
import {
  ArrowRight,
  ArrowsHorizontal,
  Check,
  CheckCircle,
  Compass,
  Quotes,
  Ruler,
  ShieldCheck,
  Star,
  Tag,
  UserCircle,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  AppServiceDock,
  ServiceTileView,
} from "@/features/branded-app/runtime/primitives/AppPrimitives";
import type {
  BrandedAppCustomCard,
  BrandedAppRuntimeBundleDTO,
  BrandedAppSectionDTO,
  BrandedAppSectionStyleConfig,
} from "@/types/branded-app";

export interface NativeShowcaseViewProps {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  surfaceBox: string;
  aspectCls: string;
  mediaUrl: string;
  cards: BrandedAppCustomCard[];
  showHeader: boolean;
  onTriggerDefault: () => void;
  onOpenQuote?: (destination?: string, prefill?: any) => void;
  onBookService?: (service: any) => void;
}

function SectionHeading({
  title,
  subtitle,
  showHeader,
}: {
  title?: string | null;
  subtitle?: string | null;
  showHeader: boolean;
}) {
  if (!showHeader || (!title && !subtitle)) return null;
  return (
    <div className="space-y-1">
      {title && (
        <h2 className="text-base sm:text-lg font-extrabold text-foreground tracking-tight">
          {title}
        </h2>
      )}
      {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

export function renderNativeShowcaseView({
  section,
  bundle,
  surfaceBox,
  aspectCls,
  mediaUrl,
  cards,
  showHeader,
  onTriggerDefault,
  onOpenQuote,
  onBookService,
}: NativeShowcaseViewProps): React.ReactNode | null {
  const type = section.section_type;
  const cfg = section.config || {};
  const style = cfg.style as BrandedAppSectionStyleConfig | undefined;

  // 1. BENTO TETRIS GRID & MOSAIC BANNERS (mosaico assimétrico real com destaque 2x)
  if (type === "bento_tetris_grid" || type === "mosaic_banners") {
    const items: BrandedAppCustomCard[] =
      cards.length > 0
        ? cards
        : [
            {
              id: `${section.id}-b1`,
              title: section.title || "Coleção Principal",
              subtitle: cfg.subtitle || "Explore nossa seleção especial",
              tag: cfg.badge || "Destaque",
              imageUrl: mediaUrl || null,
            },
            {
              id: `${section.id}-b2`,
              title: "Novidades da Semana",
              subtitle: "Atualizações recentes",
              tag: "Novo",
            },
            {
              id: `${section.id}-b3`,
              title: "Mais Procurados",
              subtitle: "Preferidos dos clientes",
              tag: "Top",
            },
          ];

    return (
      <section aria-label={section.title || "Mosaico"} data-native-widget={type} className="space-y-3">
        <SectionHeading title={section.title} subtitle={cfg.subtitle} showHeader={showHeader} />
        <div className="grid grid-cols-2 sm:grid-cols-4 grid-flow-dense gap-3">
          {items.map((item, idx) => {
            const isHeroTile = idx === 0 && items.length >= 2;
            const hasMedia = Boolean(item.imageUrl);
            return (
              <button
                key={item.id || idx}
                type="button"
                onClick={onTriggerDefault}
                data-app-surface="card"
                className={cn(
                  "group relative overflow-hidden rounded-2xl border border-border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isHeroTile ? "col-span-2 row-span-2 min-h-56" : "col-span-1 min-h-32",
                  hasMedia ? "bg-muted" : "bg-card hover:border-primary/50 p-4 flex flex-col justify-between gap-2",
                )}
              >
                {hasMedia ? (
                  <>
                    <img
                      src={item.imageUrl!}
                      alt={item.title}
                      loading="lazy"
                      className="size-full object-cover absolute inset-0"
                    />
                    <div className="relative z-10 size-full flex flex-col justify-end p-4 waesy-app-hero-scrim text-neutral-50 gap-1">
                      {item.tag && (
                        <Badge variant="default" className="w-fit text-2xs font-bold">
                          {item.tag}
                        </Badge>
                      )}
                      <h3 className={cn("font-extrabold leading-tight break-words", isHeroTile ? "text-lg" : "text-xs")}>
                        {item.title}
                      </h3>
                      {isHeroTile && item.subtitle && (
                        <p className="text-xs text-neutral-200 line-clamp-2">{item.subtitle}</p>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    {item.tag && (
                      <Badge variant="secondary" className="w-fit text-2xs font-bold">
                        {item.tag}
                      </Badge>
                    )}
                    <div className="space-y-1">
                      <h3 className={cn("font-extrabold text-foreground leading-tight break-words", isHeroTile ? "text-lg" : "text-xs sm:text-sm")}>
                        {item.title}
                      </h3>
                      {item.subtitle && (
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {item.subtitle}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // 2. SERVICE PRICING TABLE (planos / pacotes comparativos com preço e checklist real)
  if (type === "service_pricing_table") {
    const tiers: BrandedAppCustomCard[] =
      cards.length > 0
        ? cards
        : [
            {
              id: `${section.id}-p1`,
              title: "Plano Essencial",
              subtitle: "Ideal para começar com atendimento completo.",
              priceLabel: "Sob consulta",
              features: ["Atendimento personalizado", "Suporte pelo aplicativo", "Agendamento prioritário"],
            },
            {
              id: `${section.id}-p2`,
              title: "Plano Completo",
              subtitle: "Nossa opção mais escolhida com benefícios extras.",
              tag: "Mais escolhido",
              priceLabel: "Condição especial",
              highlighted: true,
              features: ["Tudo do Essencial", "Acompanhamento dedicado", "Condições exclusivas no app"],
            },
          ];

    return (
      <section aria-label={section.title || "Planos e Valores"} data-native-widget="service_pricing_table" className="space-y-3">
        <SectionHeading title={section.title} subtitle={cfg.subtitle} showHeader={showHeader} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {tiers.map((tier, idx) => {
            const isHighlighted = Boolean(tier.highlighted || idx === 1);
            const features = Array.isArray(tier.features) && tier.features.length > 0
              ? tier.features
              : tier.subtitle
                ? [tier.subtitle]
                : [];
            return (
              <div
                key={tier.id || idx}
                data-app-surface="card"
                className={cn(
                  "rounded-2xl border p-5 flex flex-col justify-between gap-4",
                  isHighlighted ? "border-primary bg-primary/5" : "border-border bg-card",
                )}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-extrabold text-foreground">{tier.title}</h3>
                    {tier.tag && (
                      <Badge variant={isHighlighted ? "default" : "secondary"} className="text-2xs font-bold">
                        {tier.tag}
                      </Badge>
                    )}
                  </div>
                  {tier.priceLabel && (
                    <p className="text-xl font-extrabold text-primary font-mono">{tier.priceLabel}</p>
                  )}
                  {tier.subtitle && (
                    <p className="text-xs text-muted-foreground leading-relaxed">{tier.subtitle}</p>
                  )}
                  {features.length > 0 && (
                    <ul className="space-y-2 pt-2 border-t border-border/60">
                      {features.map((feat, fIdx) => (
                        <li key={fIdx} className="flex items-start gap-2 text-xs text-foreground">
                          <Check className="size-4 text-primary shrink-0 mt-1" weight="bold" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <Button
                  type="button"
                  variant={isHighlighted ? "default" : "outline"}
                  onClick={() => {
                    if (bundle.services?.[0] && onBookService) {
                      onBookService(bundle.services[0]);
                    } else {
                      onTriggerDefault();
                    }
                  }}
                  className="h-11 min-h-11 w-full rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{cfg.ctaLabel || "Escolher opção"}</span>
                  <ArrowRight className="size-4" weight="bold" />
                </Button>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // 3. SPECIALIST TEAM GRID (perfis reais de equipe com avatar circular e especialidade)
  if (type === "specialist_team_grid") {
    const members: BrandedAppCustomCard[] =
      cards.length > 0
        ? cards
        : [
            {
              id: `${section.id}-m1`,
              title: bundle.store.name,
              tag: "Especialista Oficial",
              subtitle: "Atendimento qualificado e acompanhamento dedicado.",
              imageUrl: bundle.store.logo_url || null,
            },
          ];

    return (
      <section aria-label={section.title || "Equipe Especialista"} data-native-widget="specialist_team_grid" className="space-y-3">
        <SectionHeading title={section.title} subtitle={cfg.subtitle} showHeader={showHeader} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {members.map((member, idx) => (
            <div
              key={member.id || idx}
              data-app-surface="card"
              className="rounded-2xl border border-border bg-card p-4 flex items-center gap-4"
            >
              <div className="size-14 rounded-full overflow-hidden border border-border bg-muted flex items-center justify-center shrink-0">
                {member.imageUrl ? (
                  <img src={member.imageUrl} alt={member.title} loading="lazy" className="size-full object-cover" />
                ) : (
                  <UserCircle className="size-8 text-primary" weight="duotone" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="text-sm font-extrabold text-foreground truncate">{member.title}</h3>
                {member.tag && (
                  <span className="inline-block text-2xs font-bold text-primary uppercase tracking-wider">
                    {member.tag}
                  </span>
                )}
                {member.subtitle && (
                  <p className="text-xs text-muted-foreground line-clamp-2">{member.subtitle}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  // 4. TESTIMONIAL CAROUSEL (carrossel horizontal real de depoimentos)
  if (type === "testimonial_carousel") {
    const realReviews: BrandedAppCustomCard[] =
      cards.length > 0
        ? cards
        : (bundle.reviews || []).slice(0, 6).map((rev: any, idx: number) => ({
            id: String(rev.id || `rev-${idx}`),
            title: String(rev.customer_name || rev.author_name || "Cliente Verificado"),
            subtitle: String(rev.comment || rev.body || ""),
            tag: "Cliente Verificado",
            rating: typeof rev.rating === "number" ? rev.rating : null,
          }));

    if (realReviews.length === 0) return null;

    return (
      <section aria-label={section.title || "Depoimentos"} data-native-widget="testimonial_carousel" className="space-y-3">
        <SectionHeading title={section.title} subtitle={cfg.subtitle} showHeader={showHeader} />
        <div className="flex items-stretch gap-3 overflow-x-auto scroll-area-carousel no-scrollbar pb-1 snap-x">
          {realReviews.map((item, idx) => (
            <article
              key={item.id || idx}
              data-app-surface="card"
              className="min-w-72 max-w-80 snap-start shrink-0 rounded-2xl border border-border bg-card p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Quotes className="size-6 text-primary/60" weight="fill" />
                  {typeof item.rating === "number" && item.rating > 0 && (
                    <div className="flex items-center gap-1 text-warning" aria-label={`${item.rating} de 5 estrelas`}>
                      {Array.from({ length: Math.min(5, Math.round(item.rating)) }).map((_, sIdx) => (
                        <Star key={sIdx} className="size-3.5" weight="fill" />
                      ))}
                    </div>
                  )}
                </div>
                {item.subtitle && (
                  <p className="text-xs sm:text-sm text-foreground leading-relaxed whitespace-pre-line break-words">
                    “{item.subtitle}”
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 pt-3 border-t border-border/60">
                <div className="size-9 rounded-full bg-primary/10 text-primary font-extrabold text-xs flex items-center justify-center shrink-0">
                  {(item.title || "C").slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground truncate">{item.title}</p>
                  {item.tag && (
                    <p className="text-2xs text-muted-foreground truncate">{item.tag}</p>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    );
  }

  // 5. TRUST BADGES (faixa compacta de diferenciais — sem cards inflados)
  if (type === "trust_badges") {
    const badges: BrandedAppCustomCard[] =
      cards.length > 0
        ? cards
        : [
            { id: "tb-1", title: "Canal Oficial", subtitle: "Direto com a empresa" },
            { id: "tb-2", title: "Atendimento Rápido", subtitle: "Suporte pelo app" },
            { id: "tb-3", title: "Compra Segura", subtitle: "Dados protegidos" },
            { id: "tb-4", title: "Condições Exclusivas", subtitle: "Benefícios no app" },
          ];

    return (
      <section aria-label={section.title || "Diferenciais"} data-native-widget="trust_badges" className="space-y-3">
        <SectionHeading title={section.title} subtitle={cfg.subtitle} showHeader={showHeader} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {badges.map((item, idx) => (
            <div
              key={item.id || idx}
              data-app-surface="card"
              className="rounded-xl border border-border/80 bg-card p-3 flex items-start gap-3"
            >
              <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <ShieldCheck className="size-4" weight="fill" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-foreground leading-tight break-words">
                  {item.title}
                </p>
                {item.subtitle && (
                  <p className="text-2xs text-muted-foreground mt-1 line-clamp-2">
                    {item.subtitle}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  // 6. BEFORE / AFTER INTERACTIVE SLIDER (comparador interativo real)
  if (type === "before_after_slider") {
    return (
      <BeforeAfterSliderWidget
        section={section}
        cards={cards}
        mediaUrl={mediaUrl}
        showHeader={showHeader}
      />
    );
  }

  // 7. SHOP THE LOOK HOTSPOTS (imagem editorial com pins interativos clicáveis)
  if (type === "shop_the_look_hotspots") {
    return (
      <ShopTheLookWidget
        section={section}
        cards={cards}
        mediaUrl={mediaUrl}
        showHeader={showHeader}
        onTriggerDefault={onTriggerDefault}
      />
    );
  }

  // 8. SIZE GUIDE TABLE (tabela semântica real de medidas)
  if (type === "size_guide_table") {
    const rows =
      cards.length > 0
        ? cards.map((c) => ({
            id: c.id,
            size: c.title,
            col1: c.tag || "—",
            col2: c.meta || "—",
            col3: c.subtitle || "—",
          }))
        : [
            { id: "sz-p", size: "P", col1: "84–88 cm", col2: "66–70 cm", col3: "92–96 cm" },
            { id: "sz-m", size: "M", col1: "90–94 cm", col2: "72–76 cm", col3: "98–102 cm" },
            { id: "sz-g", size: "G", col1: "96–102 cm", col2: "78–84 cm", col3: "104–110 cm" },
            { id: "sz-gg", size: "GG", col1: "104–110 cm", col2: "86–92 cm", col3: "112–118 cm" },
          ];

    return (
      <section aria-label={section.title || "Guia de Medidas"} data-native-widget="size_guide_table" className="space-y-3">
        <div className="flex items-center gap-2">
          <Ruler className="size-4 text-primary shrink-0" weight="bold" />
          <SectionHeading title={section.title || "Guia de Medidas"} subtitle={cfg.subtitle} showHeader={showHeader} />
        </div>
        <div data-app-surface="card" className="rounded-2xl border border-border bg-card overflow-x-auto scroll-area-table">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                <th className="py-3 px-4 font-bold">Tamanho</th>
                <th className="py-3 px-4 font-bold">Tórax / Busto</th>
                <th className="py-3 px-4 font-bold">Cintura</th>
                <th className="py-3 px-4 font-bold">Quadril / Ref.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/20">
                  <td className="py-3 px-4 font-extrabold text-foreground">{r.size}</td>
                  <td className="py-3 px-4 font-mono text-muted-foreground">{r.col1}</td>
                  <td className="py-3 px-4 font-mono text-muted-foreground">{r.col2}</td>
                  <td className="py-3 px-4 font-mono text-muted-foreground">{r.col3}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  // 9. GALLERY GRID COM LIGHTBOX REAL
  if (type === "gallery_grid") {
    return (
      <GalleryLightboxWidget
        section={section}
        cards={cards}
        mediaUrl={mediaUrl}
        aspectCls={aspectCls}
        showHeader={showHeader}
      />
    );
  }

  // Galeria em Carrossel / Slider horizontal com legendas e lightbox
  if (type === "media_gallery_carousel") {
    const items = cards.filter((c) => Boolean(c.imageUrl));
    const display =
      items.length > 0
        ? items
        : mediaUrl
          ? [{ id: `${section.id}-mg0`, title: section.title || "Imagem", imageUrl: mediaUrl }]
          : cards;
    if (display.length === 0) return null;
    return (
      <section aria-label={section.title || "Galeria"} data-native-widget="media_gallery_carousel" className="space-y-3">
        <SectionHeading title={section.title} subtitle={cfg.subtitle} showHeader={showHeader} />
        <div className="flex gap-3 overflow-x-auto scroll-area-carousel snap-x snap-mandatory pb-2 -mx-1 px-1">
          {display.map((item, idx) => (
            <figure
              key={item.id || idx}
              className="snap-start shrink-0 w-72 sm:w-80 rounded-2xl border border-border bg-card overflow-hidden"
            >
              {item.imageUrl ? (
                <div className={cn("w-full bg-muted overflow-hidden", aspectCls || "aspect-video")}>
                  <img
                    src={item.imageUrl}
                    alt={item.title || `Slide ${idx + 1}`}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                </div>
              ) : (
                <div className={cn("w-full bg-muted/60 flex items-center justify-center text-xs text-muted-foreground", aspectCls || "aspect-video")}>
                  Adicione uma imagem
                </div>
              )}
              {(item.title || item.subtitle) && (
                <figcaption className="p-3 space-y-1">
                  {item.title && <p className="text-xs font-bold text-foreground truncate">{item.title}</p>}
                  {item.subtitle && <p className="text-2xs text-muted-foreground line-clamp-2">{item.subtitle}</p>}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      </section>
    );
  }

  // Bloco Misto (Vídeo ou Imagem + Título + Texto + Botão)
  if (type === "mixed_media_spotlight") {
    const isVideo = Boolean(mediaUrl && /\.(mp4|webm|mov)(\?|$)/i.test(mediaUrl));
    return (
      <section
        aria-label={section.title || "Destaque"}
        data-native-widget="mixed_media_spotlight"
        className={cn(
          "rounded-2xl border border-border bg-card overflow-hidden grid grid-cols-1 sm:grid-cols-2 gap-0",
          surfaceBox,
        )}
      >
        {mediaUrl ? (
          <div className="aspect-video sm:aspect-auto bg-muted overflow-hidden">
            {isVideo ? (
              <video
                src={mediaUrl}
                controls
                playsInline
                preload="metadata"
                className="size-full object-cover"
              />
            ) : (
              <img
                src={mediaUrl}
                alt={section.title || "Mídia em destaque"}
                loading="lazy"
                className="size-full object-cover"
              />
            )}
          </div>
        ) : null}
        <div className={cn("p-5 flex flex-col justify-center gap-3", !mediaUrl && "sm:col-span-2")}>
          {cfg.badge && (
            <Badge variant="secondary" className="w-fit text-2xs font-bold">
              {cfg.badge}
            </Badge>
          )}
          {section.title && (
            <h2 className="text-lg font-extrabold text-foreground tracking-tight leading-snug">
              {section.title}
            </h2>
          )}
          {cfg.subtitle && (
            <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
              {cfg.subtitle}
            </p>
          )}
          {cfg.ctaLabel && (
            <div className="pt-1">
              <Button
                type="button"
                onClick={onTriggerDefault}
                className="h-11 min-h-11 px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{cfg.ctaLabel}</span>
                <ArrowRight className="size-4" />
              </Button>
            </div>
          )}
        </div>
      </section>
    );
  }

  // Slider Editorial (Slides com mídia, selo, título, texto e CTA individual)
  if (type === "editorial_slider") {
    const slides = cards.length > 0 ? cards : [];
    if (slides.length === 0) return null;
    return (
      <section aria-label={section.title || "Slider"} data-native-widget="editorial_slider" className="space-y-3">
        <SectionHeading title={section.title} subtitle={cfg.subtitle} showHeader={showHeader} />
        <div className="flex gap-3 overflow-x-auto scroll-area-carousel snap-x snap-mandatory pb-2 -mx-1 px-1">
          {slides.map((slide, idx) => (
            <article
              key={slide.id || idx}
              className="snap-start shrink-0 w-80 sm:w-96 rounded-2xl border border-border bg-card overflow-hidden flex flex-col"
            >
              {slide.imageUrl && (
                <div className="aspect-video bg-muted overflow-hidden">
                  <img
                    src={slide.imageUrl}
                    alt={slide.title || `Slide ${idx + 1}`}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                </div>
              )}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  {slide.tag && (
                    <Badge variant="secondary" className="text-2xs font-bold">
                      {slide.tag}
                    </Badge>
                  )}
                  <h3 className="text-sm font-extrabold text-foreground leading-snug">
                    {slide.title}
                  </h3>
                  {slide.subtitle && (
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {slide.subtitle}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onTriggerDefault}
                  className="w-fit h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{cfg.ctaLabel || "Explorar"}</span>
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>
    );
  }

  // Carrossel de Vídeos Verticais (Reels / Stories nativo com <video>)
  if (type === "video_story_reel") {
    const items = cards.length > 0 ? cards : [];
    if (items.length === 0) return null;
    return (
      <section aria-label={section.title || "Vídeos"} data-native-widget="video_story_reel" className="space-y-3">
        <SectionHeading title={section.title} subtitle={cfg.subtitle} showHeader={showHeader} />
        <div className="flex gap-3 overflow-x-auto scroll-area-carousel snap-x snap-mandatory pb-2 -mx-1 px-1">
          {items.map((item, idx) => {
            const url = item.imageUrl || "";
            const isVideo = Boolean(url && /\.(mp4|webm|mov)(\?|$)/i.test(url));
            return (
              <div
                key={item.id || idx}
                className="snap-start shrink-0 w-44 rounded-2xl border border-border bg-card overflow-hidden flex flex-col"
              >
                <div className="aspect-square bg-muted overflow-hidden flex items-center justify-center">
                  {isVideo ? (
                    <video
                      src={url}
                      controls
                      playsInline
                      preload="metadata"
                      className="size-full object-cover"
                    />
                  ) : url ? (
                    <img
                      src={url}
                      alt={item.title || `Vídeo ${idx + 1}`}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : (
                    <span className="text-2xs text-muted-foreground text-center px-3">
                      Adicione uma URL de vídeo
                    </span>
                  )}
                </div>
                <div className="p-3">
                  <p className="text-xs font-bold text-foreground truncate">{item.title}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // 10A. TOURISM SERVICES GRID (P0 CVC / Uber Dock com ServiceTileView e imagem individual por item)
  if (type === "tourism_services_grid") {
    const items: Array<BrandedAppCustomCard & { icon?: string | null }> =
      cards.length > 0
        ? cards
        : [
            { id: "ts-1", title: "Pacotes", icon: "Briefcase" },
            { id: "ts-2", title: "Passagens", icon: "Plane" },
            { id: "ts-3", title: "Hotéis", icon: "Bed" },
            { id: "ts-4", title: "Cruzeiros", icon: "Ship" },
            { id: "ts-5", title: "Circuitos", icon: "Compass" },
          ];
    const dockLayout =
      section.layout_mode === "dock" || section.layout_mode === "carousel" ? "rail" : "grid";

    return (
      <section
        aria-label={section.title || "Serviços de Viagem"}
        data-native-widget="tourism_services_grid"
        className="space-y-3"
      >
        <SectionHeading title={section.title} subtitle={cfg.subtitle} showHeader={showHeader} />
        <AppServiceDock
          layout={dockLayout}
          columnsMobile={style?.columnsMobile || 2}
          columnsDesktop={style?.columnsDesktop || 5}
        >
          {items.map((item, idx) => {
            const rawFit = item.imageFit;
            const rawSurface = item.surfaceStyle;
            const rawPresentation = item.presentation;
            const rawOrientation = item.orientation;
            const rawImageSize = item.imageSize;
            const imageFit = rawFit === "cover" ? "cover" : "contain";
            const surfaceStyle =
              rawSurface === "soft_pill" ||
              rawSurface === "outlined" ||
              rawSurface === "filled" ||
              rawSurface === "flat"
                ? rawSurface
                : "squircle";
            const presentation =
              rawPresentation === "text_only" ||
              rawPresentation === "icon_text" ||
              rawPresentation === "image_text" ||
              rawPresentation === "image_only" ||
              rawPresentation === "thumbnail_card" ||
              rawPresentation === "background_overlay"
                ? rawPresentation
                : item.imageUrl
                  ? "image_text"
                  : "icon_text";
            const orientation =
              rawOrientation === "bottom" ||
              rawOrientation === "left" ||
              rawOrientation === "right"
                ? rawOrientation
                : "top";
            const imageSize =
              rawImageSize === "sm" ||
              rawImageSize === "lg" ||
              rawImageSize === "full"
                ? rawImageSize
                : "md";

            return (
              <ServiceTileView
                key={item.id || idx}
                nodeId={item.id || `${section.id}-tile-${idx}`}
                assets={{}}
                props={{
                  label: item.title,
                  subtitle: item.subtitle || undefined,
                  badgeText: item.tag || undefined,
                  presentation,
                  iconName: item.icon || "Compass",
                  imageUrl: item.imageUrl || null,
                  imageFit,
                  imageSize,
                  aspectRatio: "1/1",
                  orientation,
                  surfaceStyle,
                  disabled: false,
                  action: { type: "none" },
                }}
                onAction={() => {
                  if (item.linkUrl && /^https?:\/\//i.test(item.linkUrl)) {
                    window.open(item.linkUrl, "_blank", "noopener,noreferrer");
                  } else if (onOpenQuote) {
                    onOpenQuote(item.title);
                  } else {
                    onTriggerDefault();
                  }
                }}
              />
            );
          })}
        </AppServiceDock>
      </section>
    );
  }

  // 10B. PROPERTY FEATURES GRID (ficha técnica de atributos de imóvel com rótulo, valor e unidade)
  if (type === "property_features_grid") {
    const specs: BrandedAppCustomCard[] =
      cards.length > 0
        ? cards
        : [
            { id: `${section.id}-spec-1`, title: "Área Privativa", subtitle: "Unidade em m²", tag: "Dimensão", meta: "Consulte" },
            { id: `${section.id}-spec-2`, title: "Dormitórios", subtitle: "Suítes e quartos", tag: "Planta", meta: "Consulte" },
            { id: `${section.id}-spec-3`, title: "Vagas", subtitle: "Garagem coberta", tag: "Estrutura", meta: "Consulte" },
            { id: `${section.id}-spec-4`, title: "Localização", subtitle: bundle.store.city || "Região atendida", tag: "Bairro", meta: "Ver mapa" },
          ];

    return (
      <section
        aria-label={section.title || "Ficha Técnica do Imóvel"}
        data-native-widget="property_features_grid"
        className="space-y-3"
      >
        <SectionHeading title={section.title || "Ficha Técnica"} subtitle={cfg.subtitle} showHeader={showHeader} />
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {specs.map((spec, idx) => (
            <div
              key={spec.id || idx}
              data-node-id={spec.id || `${section.id}-spec-${idx}`}
              data-app-surface="card"
              className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <dt className="text-2xs font-bold uppercase tracking-wider text-muted-foreground truncate">
                  {spec.tag || spec.title}
                </dt>
                <CheckCircle className="size-4 text-primary shrink-0" weight="fill" />
              </div>
              <dd className="space-y-1">
                <p className="text-base font-extrabold font-mono text-foreground break-words">
                  {spec.priceLabel || spec.meta || spec.title}
                </p>
                <p className="text-xs text-muted-foreground leading-snug break-words">
                  {spec.tag ? spec.title : spec.subtitle || ""}
                </p>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }

  // 10C. HOTPAGES (vitrine editorial de páginas dedicadas com miniatura 16:9, categoria e CTA real)
  if (type === "hotpages") {
    const pages: BrandedAppCustomCard[] =
      cards.length > 0
        ? cards
        : [
            {
              id: `${section.id}-hp-1`,
              title: section.title || "Página Especial",
              subtitle: cfg.subtitle || "Explore esta coleção editorial preparada pela equipe.",
              tag: cfg.badge || "Editorial",
              imageUrl: mediaUrl || null,
            },
          ];

    return (
      <section
        aria-label={section.title || "Páginas em Destaque"}
        data-native-widget="hotpages"
        className="space-y-3"
      >
        <SectionHeading title={section.title || "Páginas Especiais"} subtitle={cfg.subtitle} showHeader={showHeader} />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {pages.map((page, idx) => (
            <article
              key={page.id || idx}
              data-node-id={page.id || `${section.id}-hp-${idx}`}
              data-app-surface="card"
              className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between"
            >
              {page.imageUrl && (
                <div className="aspect-16/9 w-full bg-muted overflow-hidden">
                  <img
                    src={page.imageUrl}
                    alt={page.title}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                </div>
              )}
              <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                <div className="space-y-1">
                  {page.tag && (
                    <Badge variant="secondary" className="text-2xs font-bold">
                      <Tag className="size-3 mr-1" weight="bold" />
                      <span>{page.tag}</span>
                    </Badge>
                  )}
                  <h3 className="text-sm font-extrabold text-foreground leading-snug break-words">
                    {page.title}
                  </h3>
                  {page.subtitle && (
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                      {page.subtitle}
                    </p>
                  )}
                </div>
                <div className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (page.linkUrl && /^https?:\/\//i.test(page.linkUrl)) {
                        window.open(page.linkUrl, "_blank", "noopener,noreferrer");
                      } else {
                        onTriggerDefault();
                      }
                    }}
                    className="h-11 min-h-11 w-full rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{cfg.ctaLabel || "Abrir página"}</span>
                    <ArrowRight className="size-4" weight="bold" />
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    );
  }

  return null;
}

function BeforeAfterSliderWidget({
  section,
  cards,
  mediaUrl,
  showHeader,
}: {
  section: BrandedAppSectionDTO;
  cards: BrandedAppCustomCard[];
  mediaUrl: string;
  showHeader: boolean;
}) {
  const [splitPct, setSplitPct] = useState(50);
  const cfg = section.config || {};
  const beforeImg = cards[0]?.imageUrl || mediaUrl || "";
  const afterImg = cards[0]?.afterImageUrl || cards[1]?.imageUrl || "";

  return (
    <section
      aria-label={section.title || "Comparativo Antes e Depois"}
      data-native-widget="before_after_slider"
      className="space-y-3"
    >
      <SectionHeading title={section.title || "Antes e Depois"} subtitle={cfg.subtitle} showHeader={showHeader} />
      <div data-app-surface="card" className="rounded-2xl border border-border bg-card overflow-hidden p-4 space-y-3">
        {beforeImg && afterImg ? (
          <div className="relative aspect-16/9 w-full rounded-xl overflow-hidden bg-muted select-none">
            <img src={afterImg} alt="Depois" className="size-full object-cover" />
            <div
              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              className="absolute inset-0 overflow-hidden"
            >
              <img src={beforeImg} alt="Antes" className="size-full object-cover" />
            </div>
            <div
              style={{ left: `${splitPct}%` }}
              aria-hidden="true"
              className="absolute inset-y-0 w-0.5 bg-background pointer-events-none"
            >
              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center border-2 border-background">
                <ArrowsHorizontal className="size-4" weight="bold" />
              </div>
            </div>
            <span className="absolute top-3 left-3 px-3 py-1 rounded-full waesy-app-hero-scrim text-neutral-50 text-2xs font-bold">
              Antes
            </span>
            <span className="absolute top-3 right-3 px-3 py-1 rounded-full waesy-app-hero-scrim text-neutral-50 text-2xs font-bold">
              Depois
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-muted/60 p-4 space-y-1 text-center">
              <Badge variant="outline" className="text-2xs">Antes</Badge>
              <p className="text-xs font-semibold text-foreground">{cards[0]?.title || "Estado Inicial"}</p>
              <p className="text-2xs text-muted-foreground">Envie a foto 1 no inspetor</p>
            </div>
            <div className="rounded-xl bg-primary/10 p-4 space-y-1 text-center">
              <Badge variant="secondary" className="text-2xs bg-primary text-primary-foreground">Depois</Badge>
              <p className="text-xs font-semibold text-foreground">{cards[1]?.title || "Resultado Final"}</p>
              <p className="text-2xs text-muted-foreground">Envie a foto 2 no inspetor</p>
            </div>
          </div>
        )}
        <div className="flex items-center gap-3">
          <span className="text-2xs font-bold text-muted-foreground shrink-0">Antes</span>
          <input
            type="range"
            min={5}
            max={95}
            value={splitPct}
            aria-label="Comparar Antes e Depois"
            onChange={(e) => setSplitPct(Number(e.target.value))}
            className="flex-1 h-11 accent-primary cursor-pointer"
          />
          <span className="text-2xs font-bold text-primary shrink-0">Depois ({splitPct}%)</span>
        </div>
      </div>
    </section>
  );
}

function ShopTheLookWidget({
  section,
  cards,
  mediaUrl,
  showHeader,
  onTriggerDefault,
}: {
  section: BrandedAppSectionDTO;
  cards: BrandedAppCustomCard[];
  mediaUrl: string;
  showHeader: boolean;
  onTriggerDefault: () => void;
}) {
  const cfg = section.config || {};
  const hotspots: BrandedAppCustomCard[] =
    cards.length > 0
      ? cards
      : [
          { id: "hs-1", title: "Peça Principal", subtitle: "Toque para ver detalhes e disponibilidade", priceLabel: "Ver item", xPercent: 35, yPercent: 40 },
          { id: "hs-2", title: "Acessório Destaque", subtitle: "Combinação sugerida da coleção", priceLabel: "Ver item", xPercent: 68, yPercent: 62 },
        ];

  const [selectedIdx, setSelectedIdx] = useState(0);
  const activeItem = hotspots[selectedIdx] || hotspots[0];

  return (
    <section aria-label={section.title || "Shop the Look"} data-native-widget="shop_the_look_hotspots" className="space-y-3">
      <SectionHeading title={section.title || "Shop the Look"} subtitle={cfg.subtitle} showHeader={showHeader} />
      <div data-app-surface="card" className="rounded-2xl border border-border bg-card overflow-hidden">
        {mediaUrl && (
          <div className="relative aspect-4/3 w-full bg-muted overflow-hidden">
            <img src={mediaUrl} alt={section.title || "Look"} className="size-full object-cover" />
            {hotspots.map((spot, idx) => {
              const x = typeof spot.xPercent === "number" ? spot.xPercent : 28 + idx * 24;
              const y = typeof spot.yPercent === "number" ? spot.yPercent : 38 + (idx % 2) * 25;
              const isSelected = idx === selectedIdx;
              return (
                <button
                  key={spot.id || idx}
                  type="button"
                  style={{ left: `${Math.min(88, Math.max(12, x))}%`, top: `${Math.min(85, Math.max(15, y))}%` }}
                  onClick={() => setSelectedIdx(idx)}
                  aria-label={`Ver item ${idx + 1}: ${spot.title}`}
                  className={cn(
                    "absolute -translate-x-1/2 -translate-y-1/2 size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center text-xs font-extrabold border-2 border-background transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected ? "bg-primary text-primary-foreground scale-110" : "bg-card text-foreground",
                  )}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        )}
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar">
            {hotspots.map((spot, idx) => (
              <button
                key={spot.id || idx}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-full border text-xs font-bold shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  idx === selectedIdx
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground",
                )}
              >
                {idx + 1}. {spot.title}
              </button>
            ))}
          </div>
          {activeItem && (
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/60">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-foreground truncate">{activeItem.title}</p>
                {activeItem.subtitle && (
                  <p className="text-xs text-muted-foreground line-clamp-2">{activeItem.subtitle}</p>
                )}
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={onTriggerDefault}
                className="h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {activeItem.priceLabel || cfg.ctaLabel || "Ver Peça"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function GalleryLightboxWidget({
  section,
  cards,
  mediaUrl,
  aspectCls,
  showHeader,
}: {
  section: BrandedAppSectionDTO;
  cards: BrandedAppCustomCard[];
  mediaUrl: string;
  aspectCls: string;
  showHeader: boolean;
}) {
  const [opened, setOpened] = useState<BrandedAppCustomCard | null>(null);
  const items = cards.filter((c) => Boolean(c.imageUrl));
  const display =
    items.length > 0
      ? items
      : mediaUrl
        ? [{ id: `${section.id}-g0`, title: section.title || "Foto", imageUrl: mediaUrl }]
        : [];

  if (display.length === 0) return null;

  return (
    <section aria-label={section.title || "Galeria"} data-native-widget="gallery_grid" className="space-y-3">
      <SectionHeading title={section.title} subtitle={section.config?.subtitle} showHeader={showHeader} />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {display.map((item, idx) => (
          <button
            key={item.id || idx}
            type="button"
            onClick={() => setOpened(item)}
            className={cn(
              "w-full rounded-xl overflow-hidden border border-border bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              aspectCls,
            )}
          >
            <img src={item.imageUrl!} alt={item.title || `Foto ${idx + 1}`} loading="lazy" className="size-full object-cover" />
          </button>
        ))}
      </div>

      <Dialog open={Boolean(opened)} onOpenChange={(o) => !o && setOpened(null)}>
        <DialogContent className="max-w-2xl rounded-2xl p-4">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">{opened?.title || section.title || "Galeria"}</DialogTitle>
          </DialogHeader>
          {opened?.imageUrl && (
            <div className="rounded-xl overflow-hidden bg-muted max-h-96 flex items-center justify-center">
              <img src={opened.imageUrl} alt={opened.title || "Imagem"} className="max-h-96 w-auto object-contain" />
            </div>
          )}
          {opened?.subtitle && <p className="text-xs text-muted-foreground">{opened.subtitle}</p>}
        </DialogContent>
      </Dialog>
    </section>
  );
}
