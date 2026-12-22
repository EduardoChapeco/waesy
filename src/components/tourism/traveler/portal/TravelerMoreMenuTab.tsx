import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  FileSignature,
  FileText,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  PenaltyMiniTimer,
  TripPoliciesWorkspaceTab,
} from "@/components/turismo/trip-policies-and-penalty-modal";
import { requestTripChangeOrCancelTicketFn } from "@/services/travel-lifecycle.functions";
import type { PortalTabKey } from "@/lib/tourism/traveler-portal-normalization";

type MoreSubView =
  | "menu"
  | "contratos"
  | "regras"
  | "simular_remarcacao"
  | "simular_cancelamento"
  | "solicitar_cancelamento";

interface TravelerMoreMenuTabProps {
  trip: any;
  destination: string;
  contract: any | null;
  totalTripCents: number;
  portalToken?: string;
  releasedVouchersCount: number;
  pendingVouchersCount: number;
  showContracts: boolean;
  showReaccommodation: boolean;
  showCancelRequest: boolean;
  onNavigateTab: (tab: PortalTabKey) => void;
  onTicketCreated?: (ticket: any) => void;
}

export function TravelerMoreMenuTab({
  trip,
  destination,
  contract,
  totalTripCents,
  portalToken,
  releasedVouchersCount,
  pendingVouchersCount,
  showContracts,
  showReaccommodation,
  showCancelRequest,
  onNavigateTab,
  onTicketCreated,
}: TravelerMoreMenuTabProps) {
  const [subView, setSubView] = useState<MoreSubView>("menu");
  const [reason, setReason] = useState("");
  const [preferredDates, setPreferredDates] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const contractHref = contract?.public_token ? `/contrato/${contract.public_token}` : null;
  const isContractSigned = contract?.status === "signed" || contract?.status === "completed";

  const handleSubmitTypedRequest = async (
    requestType: "cancellation_request" | "cancellation_simulation" | "reaccommodation_simulation",
  ) => {
    if (reason.trim().length < 5) {
      toast.info("Descreva brevemente sua solicitação.");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await requestTripChangeOrCancelTicketFn({
        data: {
          tripId: trip.id,
          requestType,
          reason: reason.trim(),
          preferredDates: preferredDates.trim() || null,
          portalToken: portalToken || null,
        },
      });
      if (res?.ticket) {
        onTicketCreated?.(res.ticket);
      }
      setReason("");
      setPreferredDates("");
      setSubView("menu");
      toast.success("Solicitação registrada. A agência responderá em Suporte.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registrar solicitação.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (subView !== "menu") {
    return (
      <div className="space-y-5">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setSubView("menu")}
          className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
        >
          <ArrowLeft className="size-4" />
          <span>Voltar</span>
        </Button>

        {subView === "contratos" && (
          <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-foreground">
                  Contratos & Assinaturas
                </h2>
                <p className="text-xs text-muted-foreground">
                  Instrumento oficial de intermediação turística desta viagem.
                </p>
              </div>
              {contract && (
                <Badge variant={isContractSigned ? "secondary" : "outline"}>
                  {isContractSigned ? "Assinado" : "Pendente"}
                </Badge>
              )}
            </div>

            {contractHref ? (
              <div className="p-4 rounded-xl bg-muted/40 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-bold text-foreground break-words">
                    {contract.contract_title || `Contrato · ${destination}`}
                  </p>
                  {contract.signed_at && (
                    <p className="text-xs text-muted-foreground font-mono">
                      Assinado em {new Date(contract.signed_at).toLocaleDateString("pt-BR")}
                    </p>
                  )}
                </div>
                <Button asChild className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2">
                  <a href={contractHref} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="size-4" />
                    <span>Abrir Contrato</span>
                  </a>
                </Button>
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-muted/30 text-center text-xs text-muted-foreground">
                Nenhum contrato digital vinculado até o momento.
              </div>
            )}
          </section>
        )}

        {subView === "regras" && (
          <TripPoliciesWorkspaceTab
            tariffRules={trip.tariff_rules}
            totalPackageCents={totalTripCents}
            departureDate={trip.travel_start_date}
            issuedAt={trip.created_at}
            hotelCostCents={
              Array.isArray(trip.hotels)
                ? trip.hotels.reduce((acc: number, h: any) => acc + (Number(h?.price_cents) || 0), 0)
                : 0
            }
            transferCostCents={
              Array.isArray(trip.transfers)
                ? trip.transfers.reduce((acc: number, t: any) => acc + (Number(t?.price_cents) || 0), 0)
                : 0
            }
          />
        )}

        {subView === "simular_remarcacao" && (
          <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-foreground">
                Simulação de Remarcação
              </h2>
              <p className="text-xs text-muted-foreground">
                Informe as novas datas desejadas. A agência calculará diferenças tarifárias e enviará opções no seu Suporte para você aprovar com um clique.
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="remarcacao-dates">Datas desejadas</Label>
                <input
                  id="remarcacao-dates"
                  value={preferredDates}
                  onChange={(e) => setPreferredDates(e.target.value)}
                  placeholder="Ex: 10/08 a 17/08"
                  className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="remarcacao-reason">Observações</Label>
                <textarea
                  id="remarcacao-reason"
                  rows={4}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explique o motivo ou preferência de horário/voo..."
                  className="w-full rounded-xl border border-border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleSubmitTypedRequest("reaccommodation_simulation")}
                className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold cursor-pointer"
              >
                {isSubmitting ? "Enviando..." : "Solicitar Simulação"}
              </Button>
            </div>
          </section>
        )}

        {subView === "simular_cancelamento" && (
          <div className="space-y-5">
            <PenaltyMiniTimer
              tiers={trip?.tariff_rules?.penalty_tiers}
              agencyPenaltyPct={trip?.tariff_rules?.agency_penalty_pct ?? 30}
              totalPackageCents={totalTripCents}
            />
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-foreground">
                  Pedir Cálculo Oficial à Agência
                </h2>
                <p className="text-xs text-muted-foreground">
                  Esta simulação não cancela sua viagem. O consultor enviará o valor oficial atualizado no seu ticket para sua análise.
                </p>
              </div>
              <Label htmlFor="sim-cancel-reason" className="text-xs font-semibold">
                Escopo da simulação
              </Label>
              <textarea
                id="sim-cancel-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Descreva se deseja simular cancelamento total ou parcial..."
                className="w-full rounded-xl border border-border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleSubmitTypedRequest("cancellation_simulation")}
                  className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isSubmitting ? "Enviando..." : "Pedir Simulação Oficial"}
                </Button>
              </div>
            </section>
          </div>
        )}

        {subView === "solicitar_cancelamento" && (
          <section className="rounded-2xl border border-destructive/30 bg-card p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="size-5 text-destructive shrink-0 mt-1" />
              <div className="space-y-1">
                <h2 className="text-base font-bold text-foreground">
                  Solicitar Cancelamento da Viagem
                </h2>
                <p className="text-xs text-muted-foreground">
                  O cancelamento só é efetivado após retorno da agência com as multas oficiais e sua confirmação expressa no ticket.
                </p>
              </div>
            </div>

            <PenaltyMiniTimer
              tiers={trip?.tariff_rules?.penalty_tiers}
              agencyPenaltyPct={trip?.tariff_rules?.agency_penalty_pct ?? 30}
              totalPackageCents={totalTripCents}
            />

            <div className="space-y-1">
              <Label htmlFor="req-cancel-reason" className="text-xs font-semibold">
                Motivo do cancelamento
              </Label>
              <textarea
                id="req-cancel-reason"
                rows={4}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Informe o motivo do cancelamento e quais passageiros serão afetados..."
                className="w-full rounded-xl border border-border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSubView("menu")}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Voltar
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={isSubmitting}
                onClick={() => void handleSubmitTypedRequest("cancellation_request")}
                className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold cursor-pointer"
              >
                {isSubmitting ? "Registrando..." : "Abrir Pedido de Cancelamento"}
              </Button>
            </div>
          </section>
        )}
      </div>
    );
  }

  const menuRows: Array<{
    id: string;
    title: string;
    subtitle: string;
    icon: typeof FileText;
    destructive?: boolean;
    onClick: () => void;
  }> = [
    ...(showContracts
      ? [
          {
            id: "contratos",
            title: "Contratos & Assinaturas",
            subtitle: contract
              ? isContractSigned
                ? "Assinado e disponível"
                : "Pendente de assinatura"
              : "Visualizar contrato vinculado",
            icon: FileSignature,
            onClick: () => setSubView("contratos"),
          },
        ]
      : []),
    {
      id: "documentos",
      title: "Documentos dos Viajantes",
      subtitle: "Passaportes, vistos, OCR e checklist",
      icon: ShieldCheck,
      onClick: () => onNavigateTab("etapas"),
    },
    {
      id: "vouchers",
      title: "Vouchers Liberados",
      subtitle:
        releasedVouchersCount > 0
          ? `${releasedVouchersCount} liberado(s) para embarque`
          : pendingVouchersCount > 0
            ? `${pendingVouchersCount} em conferência pela agência`
            : "Aguardando liberação do agente",
      icon: Ticket,
      onClick: () => onNavigateTab("vouchers"),
    },
    {
      id: "regras",
      title: "Regras, Tarifas & ANAC 400",
      subtitle: "Condições do pacote, aéreo e bagagem",
      icon: ShieldAlert,
      onClick: () => setSubView("regras"),
    },
    ...(showReaccommodation
      ? [
          {
            id: "simular_remarcacao",
            title: "Simulação de Remarcação",
            subtitle: "Cotar novas datas ou alteração de voo",
            icon: RefreshCw,
            onClick: () => setSubView("simular_remarcacao"),
          },
        ]
      : []),
    ...(showCancelRequest
      ? [
          {
            id: "simular_cancelamento",
            title: "Simulação de Cancelamento",
            subtitle: "Consultar prazos e multas sem cancelar",
            icon: FileText,
            onClick: () => setSubView("simular_cancelamento"),
          },
          {
            id: "solicitar_cancelamento",
            title: "Solicitar Cancelamento",
            subtitle: "Abrir solicitação formal para a agência",
            icon: AlertTriangle,
            destructive: true,
            onClick: () => setSubView("solicitar_cancelamento"),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <div className="px-1">
        <h2 className="text-base font-bold text-foreground">Documentos & Regras</h2>
        <p className="text-xs text-muted-foreground">
          Contratos, normas tarifárias e solicitações especiais desta viagem.
        </p>
      </div>

      {/* Menu List Minimalista estilo WhatsApp Settings */}
      <div className="rounded-2xl border border-border bg-card divide-y divide-border/70 overflow-hidden">
        {menuRows.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.id}
              type="button"
              onClick={row.onClick}
              className="w-full min-h-16 px-4 py-3 flex items-center gap-3 hover:bg-muted/50 transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
            >
              <div
                className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${
                  row.destructive
                    ? "bg-destructive/10 text-destructive"
                    : "bg-muted text-foreground"
                }`}
              >
                <Icon className="size-5" />
              </div>

              <div className="flex-1 min-w-0">
                <p
                  className={`text-sm font-semibold truncate ${
                    row.destructive ? "text-destructive" : "text-foreground"
                  }`}
                >
                  {row.title}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {row.subtitle}
                </p>
              </div>

              <ChevronRight className="size-4 text-muted-foreground shrink-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
