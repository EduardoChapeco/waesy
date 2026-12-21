import React from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, FileCheck2, FileText, Image as ImageIcon, Mail, Receipt, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface CopilotDossierEmailItem {
  id: string;
  subject: string;
  fromEmail?: string | null;
  aiUrgency?: string | null;
  aiSummary?: string | null;
  lastMessageAt?: string | null;
}

export interface CopilotDossierPanelProps {
  dossier?: {
    demanda?: {
      origem?: string | null;
      destinos?: string[];
      data_ida?: string | null;
      data_volta?: string | null;
      adultos?: number | null;
      criancas_idades?: number[];
    };
    orcamento?: {
      faixa_texto?: string | null;
      forma_pagamento?: string | null;
    };
    limitacoes?: string[];
    oportunidades?: string[];
    comandos_detectados?: string[];
  } | null;
  sondagemChecklist?: Record<string, { completed?: boolean; snippet?: string | null }> | null;
  handoffSummary?: {
    summaryReason?: string;
    recommendedNextAction?: string;
    sondagemPct?: number;
  } | null;
  recentEmails?: CopilotDossierEmailItem[];
  onOpenProposal?: () => void;
  onOpenFlyer?: () => void;
  onOpenCharge?: () => void;
}

export function CopilotDossierPanel({
  dossier,
  sondagemChecklist,
  handoffSummary,
  recentEmails = [],
  onOpenProposal,
  onOpenFlyer,
  onOpenCharge,
}: CopilotDossierPanelProps) {
  const demanda = dossier?.demanda;
  const orcamento = dossier?.orcamento;
  const limitacoes = dossier?.limitacoes || [];
  const oportunidades = dossier?.oportunidades || [];
  const comandos = dossier?.comandos_detectados || [];

  const checklistEntries = sondagemChecklist ? Object.entries(sondagemChecklist) : [];
  const hasDossierData =
    Boolean(demanda?.origem) ||
    Boolean(demanda?.destinos?.length) ||
    Boolean(demanda?.data_ida) ||
    Boolean(orcamento?.faixa_texto) ||
    limitacoes.length > 0 ||
    oportunidades.length > 0 ||
    comandos.length > 0;

  return (
    <div className="pt-2 mt-2 border-t border-border/50 space-y-3 text-xs">
      {/* Resumo Executivo de Handoff */}
      {handoffSummary?.summaryReason && (
        <div className="py-2 px-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
          <p className="font-semibold text-foreground flex items-center gap-2">
            <ShieldAlert className="size-3.5 text-primary shrink-0" />
            <span>Resumo de Handoff</span>
          </p>
          <p className="text-muted-foreground leading-relaxed">{handoffSummary.summaryReason}</p>
          {handoffSummary.recommendedNextAction && (
            <p className="text-foreground font-medium">Próximo passo: {handoffSummary.recommendedNextAction}</p>
          )}
        </div>
      )}

      {/* Ficha Estruturada Viva */}
      {hasDossierData ? (
        <div className="space-y-2">
          <p className="font-semibold text-foreground">Ficha Estruturada</p>
          <div className="flex flex-wrap gap-2 text-muted-foreground">
            {demanda?.origem && <span>Origem: <strong className="text-foreground">{demanda.origem}</strong></span>}
            {demanda?.destinos && demanda.destinos.length > 0 && (
              <span>Destino: <strong className="text-foreground">{demanda.destinos.join(", ")}</strong></span>
            )}
            {demanda?.data_ida && (
              <span>Datas: <strong className="text-foreground">{demanda.data_ida}{demanda.data_volta ? ` - ${demanda.data_volta}` : ""}</strong></span>
            )}
            {demanda?.adultos && (
              <span>Pax: <strong className="text-foreground">{demanda.adultos} adulto(s)</strong></span>
            )}
            {orcamento?.faixa_texto && (
              <span>Orçamento: <strong className="text-foreground">{orcamento.faixa_texto}</strong></span>
            )}
          </div>

          {(limitacoes.length > 0 || oportunidades.length > 0 || comandos.length > 0) && (
            <div className="flex flex-wrap gap-2">
              {limitacoes.map((item) => (
                <span key={item} className="px-2 py-1 rounded-md bg-destructive/10 text-destructive font-medium">
                  {item}
                </span>
              ))}
              {oportunidades.map((item) => (
                <span key={item} className="px-2 py-1 rounded-md bg-primary/10 text-primary font-medium inline-flex items-center gap-1">
                  <FileCheck2 className="size-3 shrink-0" />
                  <span>{item}</span>
                </span>
              ))}
              {comandos.map((cmd) => (
                <span key={cmd} className="px-2 py-1 rounded-md bg-muted text-foreground font-mono">
                  {cmd}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground">
          Ficha estruturada vazia — aguardando dados de demanda ou mídia do cliente.
        </p>
      )}

      {/* Checklist 4 As */}
      {checklistEntries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {checklistEntries.map(([key, val]) => (
            <span
              key={key}
              className={`px-2 py-1 rounded-md border text-xs font-medium ${
                val?.completed
                  ? "border-primary/40 bg-primary/10 text-foreground"
                  : "border-border/60 bg-background text-muted-foreground"
              }`}
            >
              {key}: {val?.completed ? "OK" : "Pendente"}
            </span>
          ))}
        </div>
      )}

      {/* E-mails Corporativos Vinculados (Omnichannel Unificado) */}
      {recentEmails.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-border/50">
          <p className="font-semibold text-foreground inline-flex items-center gap-2">
            <Mail className="size-3.5 text-primary shrink-0" />
            <span>E-mails Corporativos ({recentEmails.length})</span>
          </p>
          <div className="space-y-2">
            {recentEmails.slice(0, 3).map((em) => (
              <Link
                key={em.id}
                to="/workspace/atendimento/email"
                search={{ threadId: em.id } as any}
                className="block rounded-lg border border-border/60 bg-background p-2 hover:bg-muted/40 transition-colors"
              >
                <p className="font-medium text-foreground truncate">{em.subject}</p>
                {em.aiSummary && (
                  <p className="text-muted-foreground truncate mt-1">{em.aiSummary}</p>
                )}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Menu Rápido */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {onOpenProposal ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenProposal}
            className="h-11 sm:h-9 min-h-11 sm:min-h-0 px-3 rounded-lg text-xs font-medium gap-2"
          >
            <FileText className="size-3.5 text-primary" />
            <span>Proposta</span>
          </Button>
        ) : (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-11 sm:h-9 min-h-11 sm:min-h-0 px-3 rounded-lg text-xs font-medium gap-2"
          >
            <Link
              to="/workspace/turismo/propostas/novo"
              target="_blank"
              rel="noopener noreferrer"
            >
              <FileText className="size-3.5 text-primary" />
              <span>Proposta</span>
              <ExternalLink className="size-3 text-muted-foreground" />
            </Link>
          </Button>
        )}

        {onOpenFlyer && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenFlyer}
            className="h-11 sm:h-9 min-h-11 sm:min-h-0 px-3 rounded-lg text-xs font-medium gap-2"
          >
            <ImageIcon className="size-3.5 text-primary" />
            <span>Flyer</span>
          </Button>
        )}

        {onOpenCharge && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenCharge}
            className="h-11 sm:h-9 min-h-11 sm:min-h-0 px-3 rounded-lg text-xs font-medium gap-2"
          >
            <Receipt className="size-3.5 text-primary" />
            <span>Cobrança</span>
          </Button>
        )}

        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-11 sm:h-9 min-h-11 sm:min-h-0 px-3 rounded-lg text-xs font-medium gap-2"
        >
          <Link
            to="/workspace/contratos"
            target="_blank"
            rel="noopener noreferrer"
          >
            <FileCheck2 className="size-3.5 text-primary" />
            <span>SignFlow</span>
            <ExternalLink className="size-3 text-muted-foreground" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
