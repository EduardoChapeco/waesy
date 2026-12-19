/**
 * Template 8: Revista Split & Mídia (Split Horizontal Hotel/Mídia + Grade 100% Preenchida)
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
  ProposalMultiNicheSpecsBlock,
  ProposalPoliciesCanvasBlock,
  ProposalPricingBreakdownBlock,
  ProposalTransferListBlock,
} from "./blocks/UI";
import { Plane, Hotel, Check, X, Compass, Car, PhoneCall } from "lucide-react";

interface TemplateProps {
  proposal: Proposal;
  agency: any;
}

export default function TemplateMagazineSplit({ proposal: p, agency }: TemplateProps) {
  const vm = buildBaseViewModel(p, agency);
  const raw = p as unknown as Record<string, any>;
  const theme = resolveProposalCanvasTheme(
    { ...raw, template: raw.template || "magazine-split" },
    vm.agency,
  );
  const nc = theme.nicheCopy;
  const destinationGallery: string[] = Array.isArray(raw.destination_gallery)
    ? raw.destination_gallery.filter(Boolean)
    : [];

  return (
    <div style={theme.cssVars as React.CSSProperties} className="flex flex-col w-full p-canvas-root p-body-font pb-12">
      <div className="px-6 sm:px-10 py-8 space-y-8">
        {/* CAPA SPLIT REVISTA: TEXTO À ESQUERDA, FOTO À DIREITA */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch break-inside-avoid">
          <div className={`${p.cover_image_url ? "md:col-span-6" : "md:col-span-12"} p-surface-brand rounded-2xl p-6 sm:p-8 flex flex-col justify-between min-w-0`}>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <ProposalAgencyLogo agency={vm.agency} theme={theme} variant="hero" />
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-widest border border-current/25 shrink-0 whitespace-nowrap">
                  #{p.number}
                </span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight mb-3 p-heading-font break-words">
                {p.title || "Proposta Editorial"}
              </h1>
              {p.notes && (
                <p className="text-sm leading-relaxed whitespace-pre-line break-words opacity-90">{p.notes}</p>
              )}
            </div>
            {theme.isSectionVisible("summary") && (
              <div className="grid grid-cols-2 gap-3 pt-4 mt-6 border-t border-current/20 text-xs">
                <div className="min-w-0">
                  <span className="block uppercase font-bold opacity-75">Cliente</span>
                  <span className="text-sm font-bold block break-words">{vm.client.name || "Cliente"}</span>
                </div>
                {p.destination && (
                  <div className="min-w-0">
                    <span className="block uppercase font-bold opacity-75">{nc.destinationLabel}</span>
                    <span className="text-sm font-bold block break-words">{p.destination}</span>
                  </div>
                )}
              </div>
            )}
          </div>
          {p.cover_image_url && (
            <div className="md:col-span-6 rounded-2xl overflow-hidden min-h-64 aspect-4/3">
              <ProposalAdaptiveImage
                src={p.cover_image_url}
                alt={p.title || "Capa"}
                objectPosition={theme.coverCrop.objectPosition}
                scale={theme.coverCrop.scale}
                fit={theme.coverCrop.fit}
                className="w-full h-full"
              />
            </div>
          )}
        </div>

        <ProposalMultiNicheSpecsBlock theme={theme} />
        <ProposalDestinationGallerySection images={destinationGallery} theme={theme} />

        {/* HOSPEDAGENS EM SPLIT (MÍDIA ESQUERDA / INFOS DIREITA) */}
        {theme.isSectionVisible("hotels") && (p.hotels?.length || 0) > 0 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Hotel className="size-5 p-text-accent" />
              <h2 className="text-xl font-bold p-heading-font">{nc.hotelsTitle}</h2>
            </div>
            <div className="space-y-4">
              {p.hotels.map((h: any, idx: number) => (
                <div key={idx} className="p-surface-card border p-border-main rounded-2xl p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-start break-inside-avoid">
                  {Array.isArray(h.images) && h.images.length > 0 && (
                    <div className="md:col-span-5 min-w-0">
                      <ProposalHotelMediaGallery images={h.images} title={h.name || h.hotel_name || "Hotel"} />
                    </div>
                  )}
                  <div className={`${Array.isArray(h.images) && h.images.length > 0 ? "md:col-span-7" : "md:col-span-12"} space-y-2 min-w-0`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-lg font-bold p-heading-font break-words min-w-0">{h.name || h.hotel_name}</h3>
                      <span className="px-3 py-1 rounded-full text-xs font-bold p-surface-brand shrink-0 whitespace-nowrap">{h.board || h.board_basis || h.meal_plan || "Café da Manhã"}</span>
                    </div>
                    {(h.location || h.destination || h.city) && <p className="text-xs p-text-muted">{h.location || h.destination || h.city}</p>}
                    <p className="text-xs p-text-muted">
                      Check-in: <strong className="p-text-primary">{formatDate(h.checkIn || h.checkin_date || h.checkin) || "A definir"}</strong> · Check-out:{" "}
                      <strong className="p-text-primary">{formatDate(h.checkOut || h.checkout_date || h.checkout) || "A definir"}</strong>
                    </p>
                    {h.roomType && <p className="text-xs font-semibold">{h.roomType}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* VOOS & MAPA */}
        {theme.isSectionVisible("flights") && (p.flights?.length || 0) > 0 && (
          <div className="space-y-4 break-inside-avoid">
            <div className="flex items-center gap-2">
              <Plane className="size-5 p-text-accent" />
              <h2 className="text-xl font-bold p-heading-font">{nc.flightsTitle}</h2>
            </div>
            <ProposalFlightMapBlock flights={p.flights} theme={theme} />
          </div>
        )}

        <ProposalCruiseBlock cruises={raw.cruises} theme={theme} />

        {/* TRASLADOS & PASSEIOS */}
        {theme.isSectionVisible("transfers") && (p.transfers?.length || 0) > 0 && (
          <div className="space-y-3 break-inside-avoid">
            <div className="flex items-center gap-2">
              <Car className="size-5 p-text-accent" />
              <h2 className="text-xl font-bold p-heading-font">{nc.transfersTitle}</h2>
            </div>
            <ProposalTransferListBlock transfers={p.transfers} formatDateFn={formatDate} theme={theme} />
          </div>
        )}

        {theme.isSectionVisible("tours") && (p.tours?.length || 0) > 0 && (
          <div className="space-y-3 break-inside-avoid">
            <div className="flex items-center gap-2">
              <Compass className="size-5 p-text-accent" />
              <h2 className="text-xl font-bold p-heading-font">{nc.toursTitle}</h2>
            </div>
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

        {theme.isSectionVisible("includes") && ((p.includes?.length || 0) > 0 || (p.excludes?.length || 0) > 0) && (
          <div className={`grid gap-4 break-inside-avoid ${(p.includes?.length || 0) > 0 && (p.excludes?.length || 0) > 0 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"}`}>
            {(p.includes?.length || 0) > 0 && (
              <div className="p-surface-card border p-border-main rounded-2xl p-5 space-y-2 min-w-0">
                <h3 className="text-sm font-bold flex items-center gap-2"><Check className="size-4 p-text-accent shrink-0" />{nc.includesTitle}</h3>
                <ul className="space-y-1 text-xs">{p.includes.map((i: string, k: number) => <li key={k} className="break-words">• {i}</li>)}</ul>
              </div>
            )}
            {(p.excludes?.length || 0) > 0 && (
              <div className="p-surface-card border p-border-main rounded-2xl p-5 space-y-2 min-w-0">
                <h3 className="text-sm font-bold flex items-center gap-2"><X className="size-4 shrink-0" />{nc.excludesTitle}</h3>
                <ul className="space-y-1 text-xs p-text-muted">{p.excludes.map((i: string, k: number) => <li key={k} className="break-words">• {i}</li>)}</ul>
              </div>
            )}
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
