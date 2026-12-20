/**
 * Template 10: Fatura & Orçamento Executivo (Limpo, Tabular, Foco em Tarifas e Políticas)
 */
import type React from "react";
import { type Proposal } from "@/services/proposals";
import { formatCurrency, formatDate } from "@/lib/formatters";
import { buildBaseViewModel } from "@/lib/tourism/adapters";
import { resolveProposalCanvasTheme } from "@/lib/tourism/proposal-theme-palettes";
import {
  ProposalAgencyLogo,
  ProposalMultiNicheSpecsBlock,
  ProposalPoliciesCanvasBlock,
  ProposalPricingBreakdownBlock,
} from "./blocks/UI";
import { FileText, PhoneCall } from "lucide-react";

interface TemplateProps {
  proposal: Proposal;
  agency: any;
}

export default function TemplateMinimalInvoice({ proposal: p, agency }: TemplateProps) {
  const vm = buildBaseViewModel(p, agency);
  const raw = p as unknown as Record<string, any>;
  const theme = resolveProposalCanvasTheme(
    { ...raw, template: raw.template || "minimal-invoice" },
    vm.agency,
  );
  const nc = theme.nicheCopy;

  return (
    <div style={theme.cssVars as React.CSSProperties} className="flex flex-col w-full p-canvas-root p-body-font pb-12">
      <div className="px-6 sm:px-10 py-8 space-y-6">
        {/* CABEÇALHO EXECUTIVO DE ORÇAMENTO / FATURA */}
        <div className="flex flex-wrap flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b p-border-main break-inside-avoid">
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <ProposalAgencyLogo agency={vm.agency} theme={theme} variant="hero" />
            <div className="min-w-0 flex-1">
              <span className="text-xs font-bold uppercase tracking-widest p-text-muted block">
                Orçamento & Fatura #{p.number}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold p-heading-font break-words">
                {p.title || "Demonstrativo de Serviços"}
              </h1>
            </div>
          </div>
          <div className="p-surface-brand rounded-xl px-5 py-3 text-right shrink-0">
            <span className="text-xs uppercase font-bold opacity-80 block">Total Geral</span>
            <span className="text-2xl font-extrabold font-mono tabular-nums whitespace-nowrap">{formatCurrency(vm.totals.total, p.currency)}</span>
          </div>
        </div>

        {/* DADOS DO CLIENTE E PERÍODO */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-b p-border-subtle text-xs break-inside-avoid">
          <div className="min-w-0">
            <span className="p-text-muted uppercase font-bold block">Cliente</span>
            <span className="font-bold text-sm break-words block">{vm.client.name || "Cliente"}</span>
          </div>
          <div className="min-w-0">
            <span className="p-text-muted uppercase font-bold block">{nc.destinationLabel}</span>
            <span className="font-bold text-sm break-words block">{p.destination || "A definir"}</span>
          </div>
          <div className="min-w-0">
            <span className="p-text-muted uppercase font-bold block">Período</span>
            <span className="font-bold text-sm break-words block">
              {formatDate((p.travel_start || p.start_date) || undefined) || "A definir"}{" "}
              {(p.travel_end || p.end_date) ? `→ ${formatDate((p.travel_end || p.end_date) || undefined)}` : ""}
            </span>
          </div>
          <div className="min-w-0">
            <span className="p-text-muted uppercase font-bold block">Passageiros</span>
            <span className="font-bold text-sm whitespace-nowrap">{vm.totalPax || 1} pax</span>
          </div>
        </div>

        <ProposalMultiNicheSpecsBlock theme={theme} />

        {/* TABELA RESUMIDA DE ITENS INCLUSOS (HOSPEDAGEM, VOOS, TRASLADOS, PASSEIOS) */}
        <section className="min-w-0">
          <div className="pb-3 border-b p-border-main flex items-center gap-2 font-bold text-sm break-inside-avoid">
            <FileText className="size-4 p-text-accent shrink-0" />
            <span>Detalhamento dos Serviços Cotados</span>
          </div>
          <div className="divide-y p-border-subtle border-b p-border-subtle text-xs">
            {(p.hotels || []).map((h: any, i: number) => (
              <div key={`h-${i}`} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 break-inside-avoid">
                <div className="min-w-0 flex-1">
                  <span className="font-bold block break-words">Hospedagem: {h.name || h.hotel_name}</span>
                  <span className="p-text-muted break-words">{h.roomType || "Apartamento"} · {h.board || h.board_basis || h.meal_plan || "Café da Manhã"}</span>
                </div>
                <span className="font-mono font-semibold tabular-nums whitespace-nowrap shrink-0">
                  {formatDate(h.checkIn || h.checkin_date || h.checkin) || ""} — {formatDate(h.checkOut || h.checkout_date || h.checkout) || ""}
                </span>
              </div>
            ))}
            {(p.flights || []).map((f: any, i: number) => (
              <div key={`f-${i}`} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 break-inside-avoid">
                <div className="min-w-0 flex-1">
                  <span className="font-bold block break-words">Aéreo: {f.origin} → {f.destination}</span>
                  <span className="p-text-muted break-words">{f.airline || f.airline_name || "Companhia Aérea"} {f.flightNumber || f.flight_number || ""}</span>
                </div>
                <span className="font-mono font-semibold tabular-nums whitespace-nowrap shrink-0">{f.departureTime || f.departure_time || ""}</span>
              </div>
            ))}
            {(p.transfers || []).map((t: any, i: number) => (
              <div key={`tr-${i}`} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 break-inside-avoid">
                <span className="font-bold min-w-0 flex-1 break-words">Traslado: {t.title || t.description || t.type || "Transfer"}</span>
                <span className="p-text-muted whitespace-nowrap shrink-0">{t.vehicle || "Privativo/Regular"}</span>
              </div>
            ))}
            {(p.tours || []).map((t: any, i: number) => (
              <div key={`to-${i}`} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 break-inside-avoid">
                <span className="font-bold min-w-0 flex-1 break-words">Passeio: {t.title || t.name || t.description}</span>
                <span className="p-text-muted whitespace-nowrap shrink-0">{t.included === false ? "Opcional" : "Incluso"}</span>
              </div>
            ))}
          </div>
        </section>

        <ProposalPricingBreakdownBlock
          totals={vm.totals}
          theme={theme}
          formatCurrency={formatCurrency}
          currency={p.currency}
          raw={raw}
        />

        <ProposalPoliciesCanvasBlock policies={raw.policies_config} />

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
