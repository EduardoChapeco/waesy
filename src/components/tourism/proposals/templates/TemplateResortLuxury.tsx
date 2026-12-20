/**
 * Template 9: Resort & Experiências (Hero Imersivo Full-Bleed + Mosaico Preenchido)
 */
import type React from "react";
import { type Proposal } from "@/services/proposals";
import { formatCurrency, formatDate } from "@/lib/formatters";
import { buildBaseViewModel } from "@/lib/tourism/adapters";
import { resolveProposalCanvasTheme } from "@/lib/tourism/proposal-theme-palettes";
import {
  ProposalAdaptiveImage,
  ProposalAgencyLogo,
  ProposalCruiseBlock,
  ProposalDestinationGallerySection,
  ProposalFlightMapBlock,
  ProposalHotelMediaGallery,
  ProposalItineraryMediaGrid,
  ProposalPoliciesCanvasBlock,
  ProposalPricingBreakdownBlock,
  ProposalTransferListBlock,
} from "./blocks/UI";
import { Hotel, Plane, Compass, Car, Check, PhoneCall } from "lucide-react";

interface TemplateProps {
  proposal: Proposal;
  agency: any;
}

export default function TemplateResortLuxury({ proposal: p, agency }: TemplateProps) {
  const vm = buildBaseViewModel(p, agency);
  const raw = p as unknown as Record<string, any>;
  const theme = resolveProposalCanvasTheme(
    { ...raw, template: raw.template || "resort-luxury" },
    vm.agency,
  );
  const nc = theme.nicheCopy;
  const destinationGallery: string[] = Array.isArray(raw.destination_gallery)
    ? raw.destination_gallery.filter(Boolean)
    : [];

  return (
    <div style={theme.cssVars as React.CSSProperties} className="flex flex-col w-full p-canvas-root p-body-font pb-12">
      {/* HERO FULL-BLEED RESORT */}
      <div className="relative p-surface-brand px-6 sm:px-10 py-10 space-y-6 break-inside-avoid">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ProposalAgencyLogo agency={vm.agency} theme={theme} variant="hero" />
          <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-widest border border-current/25 shrink-0 whitespace-nowrap">
            Coleção Resort · #{p.number}
          </span>
        </div>
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight p-heading-font break-words">
            {p.title || "Experiência Exclusiva"}
          </h1>
          {p.destination && (
            <p className="text-sm uppercase tracking-widest font-semibold opacity-85">{p.destination}</p>
          )}
        </div>
        {p.cover_image_url && (
          <div className="rounded-2xl overflow-hidden aspect-video max-h-96">
            <ProposalAdaptiveImage
              src={p.cover_image_url}
              alt={p.title || "Resort"}
              objectPosition={theme.coverCrop.objectPosition}
              scale={theme.coverCrop.scale}
              fit={theme.coverCrop.fit}
              className="w-full h-full"
            />
          </div>
        )}
      </div>

      <div className="px-6 sm:px-10 py-8 space-y-8">
        <ProposalDestinationGallerySection images={destinationGallery} theme={theme} />

        {theme.isSectionVisible("hotels") && (p.hotels?.length || 0) > 0 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Hotel className="size-5 p-text-accent" />
              <h2 className="text-2xl font-bold p-heading-font">{nc.hotelsTitle}</h2>
            </div>
            {p.hotels.map((h: any, idx: number) => (
              <div key={idx} className="p-surface-card border p-border-main rounded-2xl p-6 space-y-4 break-inside-avoid">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xl font-bold p-heading-font break-words">{h.name || h.hotel_name}</h3>
                    <p className="text-xs p-text-muted">
                      {formatDate(h.checkIn || h.checkin_date || h.checkin) || "A definir"} → {formatDate(h.checkOut || h.checkout_date || h.checkout) || "A definir"}
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold p-surface-brand shrink-0 whitespace-nowrap">{h.board || h.board_basis || h.meal_plan || "All Inclusive"}</span>
                </div>
                {Array.isArray(h.images) && h.images.length > 0 && (
                  <ProposalHotelMediaGallery images={h.images} title={h.name || h.hotel_name || "Resort"} />
                )}
              </div>
            ))}
          </div>
        )}

        {theme.isSectionVisible("flights") && (p.flights?.length || 0) > 0 && (
          <div className="space-y-3 break-inside-avoid">
            <div className="flex items-center gap-2"><Plane className="size-5 p-text-accent" /><h2 className="text-xl font-bold p-heading-font">{nc.flightsTitle}</h2></div>
            <ProposalFlightMapBlock flights={p.flights} theme={theme} />
          </div>
        )}

        <ProposalCruiseBlock cruises={raw.cruises} theme={theme} />

        {theme.isSectionVisible("transfers") && (p.transfers?.length || 0) > 0 && (
          <div className="space-y-3 break-inside-avoid">
            <div className="flex items-center gap-2"><Car className="size-5 p-text-accent" /><h2 className="text-xl font-bold p-heading-font">{nc.transfersTitle}</h2></div>
            <ProposalTransferListBlock transfers={p.transfers} formatDateFn={formatDate} theme={theme} />
          </div>
        )}

        {theme.isSectionVisible("tours") && (p.tours?.length || 0) > 0 && (
          <div className="space-y-3 break-inside-avoid">
            <div className="flex items-center gap-2"><Compass className="size-5 p-text-accent" /><h2 className="text-xl font-bold p-heading-font">{nc.toursTitle}</h2></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 grid-flow-dense">
              {p.tours.map((t: any, idx: number) => (
                <div key={idx} className={`p-surface-card rounded-xl p-4 ${p.tours.length % 2 === 1 && idx === 0 ? "md:col-span-2" : ""}`}>
                  <h3 className="text-sm font-bold">{t.title || t.name || t.description}</h3>
                  {t.description && t.title && <p className="text-xs p-text-muted mt-1">{t.description}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {theme.isSectionVisible("itinerary") && (p.itinerary?.length || 0) > 0 && (
          <div className="space-y-3">
            <h2 className="text-xl font-bold p-heading-font">{nc.itineraryTitle}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {p.itinerary.map((d: any, idx: number) => (
                <div key={idx} className="p-surface-card rounded-2xl p-4 space-y-2 break-inside-avoid">
                  <span className="text-xs font-bold uppercase p-text-accent">{d.day || `${nc.itineraryStepPrefix} ${idx + 1}`}</span>
                  <h3 className="text-sm font-bold">{d.title}</h3>
                  {d.description && <p className="text-xs p-text-muted whitespace-pre-line">{d.description}</p>}
                  <ProposalItineraryMediaGrid images={d.images} title={d.title} />
                </div>
              ))}
            </div>
          </div>
        )}

        {theme.isSectionVisible("includes") && (p.includes?.length || 0) > 0 && (
          <div className="p-surface-card rounded-2xl p-5 space-y-2 break-inside-avoid">
            <h3 className="text-base font-bold flex items-center gap-2"><Check className="size-4 p-text-accent" />{nc.includesTitle}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {p.includes.map((i: string, k: number) => <div key={k}>• {i}</div>)}
            </div>
          </div>
        )}

        <ProposalPoliciesCanvasBlock policies={raw.policies_config} />

        {theme.isSectionVisible("financial") && (
          <section className="space-y-4 break-inside-avoid min-w-0">
            <div className="p-surface-brand rounded-2xl p-6 min-w-0">
              <span className="text-xs uppercase font-bold opacity-80 block">{nc.financialTitle}</span>
              <span className="text-3xl font-extrabold font-mono tabular-nums whitespace-nowrap">{formatCurrency(vm.totals.total, p.currency)}</span>
            </div>
            <ProposalPricingBreakdownBlock
              totals={vm.totals}
              theme={theme}
              formatCurrency={formatCurrency}
              currency={p.currency}
              raw={raw}
            />
          </section>
        )}

        {theme.isSectionVisible("footer") && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t p-border-subtle text-xs p-text-muted">
            <span className="min-w-0 break-words">{vm.agency.name}</span>
            {vm.agency.phone && <span className="flex items-center gap-1 shrink-0 whitespace-nowrap"><PhoneCall className="size-3.5 shrink-0" />{vm.agency.phone}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
