/**
 * Template 10: Fatura & Orçamento Executivo (Limpo, Tabular, Foco em Tarifas e Políticas)
 */
import type React from "react";
import { type Proposal } from "@/services/proposals";
import { formatCurrency, formatDate } from "@/lib/formatters";
import { buildBaseViewModel } from "@/lib/adapters";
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/15 break-inside-avoid">
          <div className="flex items-center gap-4">
            <ProposalAgencyLogo agency={vm.agency} theme={theme} variant="hero" />
            <div>
              <span className="text-xs font-bold uppercase tracking-widest p-text-muted block">
                Orçamento & Fatura #{p.number}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold p-heading-font break-words">
                {p.title || "Demonstrativo de Serviços"}
              </h1>
            </div>
          </div>
          <div className="p-surface-brand rounded-xl px-5 py-3 text-right">
            <span className="text-xs uppercase font-bold opacity-80 block">Total Geral</span>
            <span className="text-2xl font-extrabold font-mono">{formatCurrency(vm.totals.total, p.currency)}</span>
          </div>
        </div>

        {/* DADOS DO CLIENTE E PERÍODO */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-surface-card rounded-xl p-4 text-xs break-inside-avoid">
          <div>
            <span className="p-text-muted uppercase font-bold block">Cliente</span>
            <span className="font-bold text-sm">{vm.client.name || "Cliente"}</span>
          </div>
          <div>
            <span className="p-text-muted uppercase font-bold block">{nc.destinationLabel}</span>
            <span className="font-bold text-sm">{p.destination || "A definir"}</span>
          </div>
          <div>
            <span className="p-text-muted uppercase font-bold block">Período</span>
            <span className="font-bold text-sm">
              {formatDate((p.travel_start || p.start_date) || undefined) || "A definir"}{" "}
              {(p.travel_end || p.end_date) ? `→ ${formatDate((p.travel_end || p.end_date) || undefined)}` : ""}
            </span>
          </div>
          <div>
            <span className="p-text-muted uppercase font-bold block">Passageiros</span>
            <span className="font-bold text-sm">{vm.totalPax || 1} pax</span>
          </div>
        </div>

        <ProposalMultiNicheSpecsBlock theme={theme} />

        {/* TABELA RESUMIDA DE ITENS INCLUSOS (HOSPEDAGEM, VOOS, TRASLADOS, PASSEIOS) */}
        <div className="p-surface-card rounded-xl overflow-hidden break-inside-avoid">
          <div className="px-4 py-3 border-b border-black/10 flex items-center gap-2 font-bold text-sm">
            <FileText className="size-4 p-text-accent" />
            <span>Detalhamento dos Serviços Cotados</span>
          </div>
          <div className="divide-y divide-black/10 text-xs">
            {(p.hotels || []).map((h: any, i: number) => (
              <div key={`h-${i}`} className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <span className="font-bold block">Hospedagem: {h.name || h.hotel_name}</span>
                  <span className="p-text-muted">{h.roomType || "Apartamento"} · {h.board || h.board_basis || h.meal_plan || "Café da Manhã"}</span>
                </div>
                <span className="font-mono font-semibold shrink-0">
                  {formatDate(h.checkIn || h.checkin_date || h.checkin) || ""} — {formatDate(h.checkOut || h.checkout_date || h.checkout) || ""}
                </span>
              </div>
            ))}
            {(p.flights || []).map((f: any, i: number) => (
              <div key={`f-${i}`} className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <span className="font-bold block">Aéreo: {f.origin} → {f.destination}</span>
                  <span className="p-text-muted">{f.airline || f.airline_name || "Companhia Aérea"} {f.flightNumber || f.flight_number || ""}</span>
                </div>
                <span className="font-mono font-semibold shrink-0">{f.departureTime || f.departure_time || ""}</span>
              </div>
            ))}
            {(p.transfers || []).map((t: any, i: number) => (
              <div key={`tr-${i}`} className="px-4 py-3 flex items-center justify-between gap-4">
                <span className="font-bold">Traslado: {t.title || t.description || t.type || "Transfer"}</span>
                <span className="p-text-muted">{t.vehicle || "Privativo/Regular"}</span>
              </div>
            ))}
            {(p.tours || []).map((t: any, i: number) => (
              <div key={`to-${i}`} className="px-4 py-3 flex items-center justify-between gap-4">
                <span className="font-bold">Passeio: {t.title || t.name || t.description}</span>
                <span className="p-text-muted">{t.included === false ? "Opcional" : "Incluso"}</span>
              </div>
            ))}
          </div>
        </div>

        <ProposalPricingBreakdownBlock
          totals={vm.totals}
          theme={theme}
          formatCurrency={formatCurrency}
          currency={p.currency}
        />

        <ProposalPoliciesCanvasBlock policies={raw.policies_config} />

        {theme.isSectionVisible("footer") && (
          <div className="flex items-center justify-between pt-4 border-t border-black/10 text-xs p-text-muted">
            <span>{vm.agency.name}</span>
            {vm.agency.phone && <span className="flex items-center gap-1"><PhoneCall className="size-3.5" />{vm.agency.phone}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
