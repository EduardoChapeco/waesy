import {
  CheckCircle2,
  LifeBuoy,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildUnifiedEmergencyGroups } from "@/lib/tourism/voucher-emergency-defaults";

interface TravelerEmergencyAndSupportTabProps {
  trip: any;
  agency: { name?: string | null; phone?: string | null };
  emergencyPhone24h: string;
  cancellationRulesText: string;
  requiredDocuments: string[];
  supportTickets: any[];
  incidents: any[];
  chatSubject: string;
  chatMessage: string;
  isSendingChat: boolean;
  replyDrafts: Record<string, string>;
  replyingTicketId: string | null;
  onChatSubjectChange: (value: string) => void;
  onChatMessageChange: (value: string) => void;
  onSendSupportMessage: () => Promise<void>;
  onRefreshTickets: () => Promise<void>;
  onReplyDraftChange: (ticketId: string, value: string) => void;
  onReplyTicket: (ticketId: string) => Promise<void>;
  onRespondProposal?: (ticketId: string, messageId: string, decision: "accepted" | "declined") => Promise<void>;
  onOpenEmergencyModal: () => void;
}

export function TravelerEmergencyAndSupportTab({
  trip,
  agency,
  emergencyPhone24h,
  cancellationRulesText,
  requiredDocuments,
  supportTickets,
  incidents,
  chatSubject,
  chatMessage,
  isSendingChat,
  replyDrafts,
  replyingTicketId,
  onChatSubjectChange,
  onChatMessageChange,
  onSendSupportMessage,
  onRefreshTickets,
  onReplyDraftChange,
  onReplyTicket,
  onRespondProposal,
  onOpenEmergencyModal,
}: TravelerEmergencyAndSupportTabProps) {
  const voucherMain = Array.isArray(trip?.tourism_vouchers)
    ? trip.tourism_vouchers[0]
    : null;

  const emergencyGroups = buildUnifiedEmergencyGroups({
    agencyName: agency?.name || "Agência Responsável",
    agencyPhone: emergencyPhone24h || agency?.phone || null,
    insuranceProvider: voucherMain?.insurance?.provider || null,
    insurancePhone: voucherMain?.insurance?.emergency_phone || null,
    voucherEmergencyContacts: Array.isArray(voucherMain?.emergency_contacts)
      ? voucherMain.emergency_contacts
      : [],
    studioLocalContacts: Array.isArray(voucherMain?.studio_config?.local_emergency_contacts)
      ? voucherMain.studio_config.local_emergency_contacts
      : [],
    portalLocalContacts: Array.isArray(trip?.portal_content?.local_contacts)
      ? trip.portal_content.local_contacts
      : [],
  });

  const totalCalls = supportTickets.length + (Array.isArray(incidents) ? incidents.length : 0);

  return (
    <div className="space-y-6">
      {/* 1. CONTATOS DE PLANTÃO & EMERGÊNCIA LOCAL */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-border/60">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <PhoneCall className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Nossos Contatos & Plantão 24h
              </h2>
              <p className="text-xs text-muted-foreground">
                Atendimento direto da agência e assistência de viagem
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            {emergencyGroups.agencyContacts.map((c, cIdx) => {
              const digits = String(c.phone || "").replace(/\D/g, "");
              return (
                <div
                  key={cIdx}
                  className="p-4 rounded-xl bg-muted/40 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                      {c.category || "Plantão"}
                    </span>
                    <span className="text-sm font-bold text-foreground block break-words">
                      {c.name}
                    </span>
                    <span className="font-mono text-primary font-semibold block">
                      {c.phone}
                    </span>
                  </div>
                  {digits && (
                    <Button
                      asChild
                      size="sm"
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold shrink-0"
                    >
                      <a
                        href={c.whatsapp ? `https://wa.me/55${digits}` : `tel:${digits}`}
                        target={c.whatsapp ? "_blank" : undefined}
                        rel={c.whatsapp ? "noopener noreferrer" : undefined}
                      >
                        {c.whatsapp ? "WhatsApp" : "Ligar"}
                      </a>
                    </Button>
                  )}
                </div>
              );
            })}

            <p className="text-muted-foreground leading-relaxed break-words pt-1">
              {cancellationRulesText}
            </p>

            <Button
              type="button"
              onClick={onOpenEmergencyModal}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 w-full cursor-pointer"
            >
              <LifeBuoy className="size-4" />
              <span>Abrir Chamado de Emergência</span>
            </Button>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-border/60">
            <div className="size-10 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
              <ShieldAlert className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Números Locais de Emergência
              </h2>
              <p className="text-xs text-muted-foreground">
                Serviços públicos e apoio local com discagem em um toque
              </p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            {emergencyGroups.localContacts.map((c, lIdx) => {
              const digits = String(c.phone || "").replace(/\D/g, "");
              return (
                <div
                  key={lIdx}
                  className="p-4 rounded-xl bg-muted/40 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <span className="text-2xs font-bold uppercase text-destructive block">
                      {c.category || "Emergência Local"}
                    </span>
                    <span className="text-sm font-bold text-foreground block break-words">
                      {c.name}
                    </span>
                    {c.description && (
                      <span className="text-muted-foreground block break-words">
                        {c.description}
                      </span>
                    )}
                    <span className="font-mono font-bold text-foreground block">
                      {c.phone}
                    </span>
                  </div>
                  {digits && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold border-destructive/30 text-destructive hover:bg-destructive/10 shrink-0"
                    >
                      <a href={c.whatsapp ? `https://wa.me/55${digits}` : `tel:${digits}`}>
                        {c.whatsapp ? "WhatsApp" : "Ligar"}
                      </a>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* 2. CHECKLIST OFICIAL DE EMBARQUE */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <ShieldCheck className="size-4 text-primary shrink-0" />
          <h3 className="text-sm font-bold text-foreground">
            Checklist Oficial de Embarque
          </h3>
        </div>
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-foreground/90">
          {requiredDocuments.map((docItem, idx) => (
            <li key={idx} className="p-4 rounded-xl bg-muted/40 flex items-center gap-3">
              <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
              <span className="break-words">{docItem}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* 3. TICKETS & CHAT DIRETO COM A EQUIPE */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <MessageSquare className="size-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">
                Tickets & Chat com a Equipe
              </h3>
              <p className="text-xs text-muted-foreground">
                Envie dúvidas ou solicitações diretamente para o atendimento da agência.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void onRefreshTickets()}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
            >
              <RefreshCw className="size-3.5" />
              <span>Atualizar</span>
            </Button>
            <Badge variant="secondary" className="text-xs font-mono">
              {totalCalls} chamado(s)
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            value={chatSubject}
            onChange={(e) => onChatSubjectChange(e.target.value)}
            placeholder="Assunto (Ex: Assento, Visto, Transfer)"
            className="h-11 text-xs rounded-xl"
          />
          <Input
            value={chatMessage}
            onChange={(e) => onChatMessageChange(e.target.value)}
            placeholder="Escreva sua mensagem para a equipe..."
            className="h-11 text-xs rounded-xl sm:col-span-2"
          />
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            disabled={isSendingChat}
            onClick={() => void onSendSupportMessage()}
            className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold gap-2 cursor-pointer"
          >
            <Send className="size-3.5" />
            <span>{isSendingChat ? "Enviando..." : "Enviar para Equipe"}</span>
          </Button>
        </div>

        {(supportTickets.length > 0 || (Array.isArray(incidents) && incidents.length > 0)) && (
          <div className="space-y-3 pt-3 border-t border-border/60">
            {supportTickets.map((tk: any) => (
              <div key={tk.id} className="p-4 rounded-xl bg-muted/40 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-2xs text-primary font-bold">
                        {tk.ticket_code}
                      </span>
                      <span className="font-bold text-sm text-foreground break-words">
                        {tk.subject}
                      </span>
                    </div>
                    {tk.description && (
                      <p className="text-muted-foreground break-words">{tk.description}</p>
                    )}
                  </div>
                  <Badge variant="outline" className="text-2xs shrink-0">
                    {tk.status || "open"}
                  </Badge>
                </div>

                {Array.isArray(tk.messages) && tk.messages.length > 0 && (
                  <div className="space-y-2 pl-3 border-l-2 border-border">
                    {tk.messages.map((m: any) => {
                      const proposal = m.structured_payload && typeof m.structured_payload === "object" ? m.structured_payload : null;
                      const decision = m.client_decision || null;
                      return (
                        <div key={m.id} className="p-3 rounded-lg bg-background space-y-2">
                          <p className="text-foreground break-words whitespace-pre-line">{m.content}</p>
                              {proposal && (
                                <div className="p-3 rounded-xl bg-muted/50 space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-foreground">
                                      {proposal.title || "Proposta / Simulação da Agência"}
                                    </span>
                                    {decision && (
                                      <Badge variant={decision === "accepted" ? "default" : "outline"} className="text-2xs">
                                        {decision === "accepted" ? "Aceito por você" : decision === "declined" ? "Ajuste solicitado" : "Aguardando OK"}
                                      </Badge>
                                    )}
                                  </div>
                                  {proposal.summary && (
                                    <p className="text-xs text-muted-foreground whitespace-pre-line">{proposal.summary}</p>
                                  )}
                                  {proposal.amount_label && (
                                    <p className="text-sm font-bold font-mono text-primary">{proposal.amount_label}</p>
                                  )}
                                  {(!decision || decision === "pending") && onRespondProposal && (
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => void onRespondProposal(tk.id, m.id, "accepted")}
                                    className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold cursor-pointer"
                                  >
                                    Dar OK e Aceitar
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => void onRespondProposal(tk.id, m.id, "declined")}
                                    className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer"
                                  >
                                    Pedir Ajuste
                                  </Button>
                                </div>
                              )}
                            </div>
                          )}
                          <span className="text-2xs text-muted-foreground font-mono block">
                            {m.created_at ? new Date(m.created_at).toLocaleString("pt-BR") : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Input
                    value={replyDrafts[tk.id] || ""}
                    onChange={(e) => onReplyDraftChange(tk.id, e.target.value)}
                    placeholder="Responder neste chamado..."
                    className="h-11 text-xs rounded-xl flex-1 bg-background"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={replyingTicketId === tk.id}
                    onClick={() => void onReplyTicket(tk.id)}
                    className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    {replyingTicketId === tk.id ? "Enviando..." : "Responder"}
                  </Button>
                </div>
              </div>
            ))}

            {(incidents || []).map((inc: any) => (
              <div
                key={inc.id}
                className="p-4 rounded-xl bg-muted/40 flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <span className="font-bold text-foreground block">
                    {inc.incident_type || "Atendimento"}
                  </span>
                  <p className="text-muted-foreground break-words">{inc.description}</p>
                </div>
                <Badge variant="outline" className="text-2xs shrink-0">
                  {inc.status || "open"}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
