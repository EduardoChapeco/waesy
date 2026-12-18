import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Hotel,
  Image as ImageIcon,
  LifeBuoy,
  MapPin,
  MessageCircle,
  PhoneCall,
  Plane,
  ShieldCheck,
  Upload,
  ScanLine,
  Send,
} from "lucide-react";
import { readFileAsDataUrl } from "@/lib/media-utils";
import { uploadTravelerTripAttachment } from "@/services/storage.functions";
import { extractIdentityDocumentOcr } from "@/services/multimodal-ocr.functions";
import {
  submitTravelerProcedureAttachmentFn,
  toggleTravelerBoardingChecklistItemFn,
  sendTripSupportMessageFn,
} from "@/services/travel-lifecycle.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";
import { formatMoney } from "@/lib/money";
import { calculateTripCancellationPenalties } from "@/lib/travel/cancellation-penalty-calculator";
import {
  buildRegulatoryPropagationPayload,
  detectTripRegulatoryRequirements,
} from "@/lib/travel/destination-regulatory-intelligence";
import { updateChangeCaseWorkflow } from "@/services/travel-reaccommodation.functions";
import {
  updateTravelerPortalOperationalItemFn,
  addTripGroupMemoryMedia,
} from "@/services/travel-lifecycle.functions";
import {
  SectionPolicyInfoButton,
  TripPoliciesAndPenaltyModal,
  PenaltyMiniTimer,
  type SectionPolicyPayload,
} from "./trip-policies-and-penalty-modal";
import { TripPaymentReceiptCard } from "./trip-payment-receipt-card";

function downloadSingleMeetingIcs(meeting: {
  title: string;
  scheduled_at: string;
  agenda?: string | null;
  meeting_url_or_address?: string | null;
}) {
  const start = new Date(meeting.scheduled_at);
  if (Number.isNaN(start.getTime())) return;
  const end = new Date(start.getTime() + 45 * 60 * 1000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Waesy Turismo//Pre-Boarding//PT",
    "BEGIN:VEVENT",
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${meeting.title}`,
    `DESCRIPTION:${(meeting.agenda || "Alinhamento de pré-embarque").replace(/\n/g, "\\n")}`,
    `LOCATION:${meeting.meeting_url_or_address || "Online"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "reuniao-pre-embarque.ics";
  a.click();
  URL.revokeObjectURL(url);
}

/* ── 1. SUBSISTEMA 6: REACOMODAÇÃO DE VOOS COM OPÇÕES 1..N & REEMBOLSO COM PENAS ── */
export function FlightReaccommodationComparator({
  flightChanges,
  originalFlights,
  totalPackageCents,
  departureDate,
  issuedAt,
  agencyPenaltyPct = 30,
  onUpdated,
}: {
  flightChanges: any[];
  originalFlights?: any[];
  totalPackageCents: number;
  departureDate?: string | null;
  issuedAt?: string | null;
  agencyPenaltyPct?: number;
  onUpdated?: () => void;
}) {
  const [refundPreviewCase, setRefundPreviewCase] = useState<any | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const openCases = useMemo(
    () =>
      (flightChanges || []).filter((c: any) => {
        const st = c.workflow_status || c.status;
        return st === "pending_analysis" || st === "alternatives_sent" || st === "pending_customer";
      }),
    [flightChanges],
  );

  if (openCases.length === 0) return null;

  const handleSelectOption = async (caseId: string, altId?: string) => {
    setIsSubmitting(true);
    try {
      await updateChangeCaseWorkflow({
        data: {
          id: caseId,
          workflow_status: "client_accepted",
          selected_alternative_id: altId || null,
          internal_notes: altId
            ? `Cliente escolheu e aceitou a alternativa ${altId}`
            : "Cliente aceitou o voo proposto",
        },
      });
      toast.success("Opção de voo aceita com sucesso! A agência seguirá com a reemissão.");
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao confirmar opção de voo.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmRefundRequest = async (changeCase: any, isCompulsoryFull: boolean, summaryNote: string) => {
    setIsSubmitting(true);
    try {
      await updateChangeCaseWorkflow({
        data: {
          id: changeCase.id,
          workflow_status: "refund_requested",
          refund_mode: isCompulsoryFull ? "anac_compulsory_full" : "voluntary_with_penalties",
          internal_notes: summaryNote,
        },
      });
      toast.success("Solicitação formal de reembolso registrada e encaminhada ao suporte!");
      setRefundPreviewCase(null);
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao solicitar reembolso.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {openCases.map((changeCase: any) => {
        const alternatives = Array.isArray(changeCase.alternatives) ? changeCase.alternatives : [];
        const isAnacFullRefund = Boolean(
          changeCase.anac_rights_summary?.reaccommodation_options?.full_refund_eligible ||
            changeCase.change_reason === "flight_cancelled" ||
            changeCase.change_reason === "delay_over_4h" ||
            changeCase.change_reason === "schedule_change",
        );

        const voluntaryCalc =
          totalPackageCents > 0
            ? calculateTripCancellationPenalties({
                totalPackageCents,
                issuedAt: issuedAt || new Date().toISOString(),
                requestedAt: new Date().toISOString(),
                departureDate:
                  departureDate && /^\d{4}-\d{2}-\d{2}/.test(departureDate)
                    ? departureDate.slice(0, 10)
                    : new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10),
                agencyServiceFeePct: agencyPenaltyPct,
              })
            : null;

        return (
          <div
            key={changeCase.id}
            className="p-5 rounded-xl border border-warning/40 bg-warning/10 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-warning-strong font-bold text-sm">
                <AlertTriangle className="size-5 shrink-0" />
                <span>Alteração de Malha Aérea — Escolha sua Opção</span>
              </div>
              <Badge variant="outline" className="text-xs font-mono">
                {isAnacFullRefund ? "Protegido Resolução ANAC 400" : "Análise Tarifária"}
              </Badge>
            </div>

            {originalFlights && originalFlights.length > 0 && (
              <div className="p-3 rounded-lg bg-card border border-border/70 text-xs space-y-1">
                <span className="font-bold text-muted-foreground uppercase block">Voo Original Registrado</span>
                {originalFlights.map((fl: any, i: number) => (
                  <p key={i} className="font-mono text-foreground">
                    {fl.airline || fl.airline_name} {fl.flight_number || fl.flightNumber} ·{" "}
                    {fl.origin || fl.originIata} {fl.departure_time || fl.departureTime} →{" "}
                    {fl.destination || fl.destinationIata} {fl.arrival_time || fl.arrivalTime}
                  </p>
                ))}
              </div>
            )}

            {alternatives.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {alternatives.map((alt: any, idx: number) => (
                  <div
                    key={alt.id || idx}
                    className="p-4 rounded-lg bg-card border border-border flex flex-col justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-foreground">Opção #{idx + 1}</span>
                        <Badge variant="secondary" className="font-mono text-2xs">
                          {Number(alt.cost_difference || 0) === 0
                            ? "Sem custo adicional"
                            : `+ ${formatMoney(Math.round(Number(alt.cost_difference) * 100))}`}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground whitespace-pre-line">
                        {alt.difference_summary || "Novo horário sugerido pela equipe de suporte."}
                      </p>
                    </div>
                    <Button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleSelectOption(changeCase.id, alt.id)}
                      className="h-11 min-h-11 w-full rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Escolher e Aceitar Opção #{idx + 1}
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleSelectOption(changeCase.id)}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Aceitar Novo Voo Proposto
              </Button>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
              <span className="text-xs text-muted-foreground">
                Nenhuma opção atende? Consulte as condições de reembolso:
              </span>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setRefundPreviewCase({
                    changeCase,
                    isAnacFullRefund,
                    voluntaryCalc,
                  })
                }
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Solicitar Reembolso da Viagem
              </Button>
            </div>
          </div>
        );
      })}

      <Dialog open={Boolean(refundPreviewCase)} onOpenChange={(o) => !o && setRefundPreviewCase(null)}>
        <DialogContent className="max-w-lg rounded-xl p-6 space-y-4">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Prévia de Reembolso e Penalidades Aplicáveis
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Cálculo transparente conforme Resolução ANAC 400 e contrato de intermediação turística.
            </DialogDescription>
          </DialogHeader>
          {refundPreviewCase && (
            <div className="space-y-4 text-xs">
              {refundPreviewCase.isAnacFullRefund ? (
                <div className="p-4 rounded-lg bg-primary/5 border border-primary/20 space-y-1">
                  <span className="font-bold text-primary block">
                    Elegível a Isenção Compulsória ANAC 400 (Alteração da Cia Aérea)
                  </span>
                  <p className="text-muted-foreground">
                    Por tratar-se de alteração involuntária promovida pela companhia aérea, o bilhete aéreo possui direito a reembolso integral sem multa da cia aérea.
                  </p>
                  {totalPackageCents > 0 && (
                    <p className="font-mono font-bold text-foreground pt-1">
                      Valor de Referência da Viagem: {formatMoney(totalPackageCents)}
                    </p>
                  )}
                </div>
              ) : (
                refundPreviewCase.voluntaryCalc && (
                  <div className="p-4 rounded-lg bg-muted/30 border border-border space-y-2">
                    <div className="flex justify-between">
                      <span>Multa Agência ({agencyPenaltyPct}% serviço prestado)</span>
                      <span className="font-mono font-bold">
                        - {formatMoney(refundPreviewCase.voluntaryCalc.agencyRetainedServiceCents)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Retenções Fornecedores / Operadora</span>
                      <span className="font-mono font-bold">
                        -{" "}
                        {formatMoney(
                          refundPreviewCase.voluntaryCalc.totalPenaltiesAndRetentionsCents -
                            refundPreviewCase.voluntaryCalc.agencyRetainedServiceCents,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-border font-bold text-primary">
                      <span>Saldo Estimado Reembolsável</span>
                      <span className="font-mono">
                        {formatMoney(refundPreviewCase.voluntaryCalc.refundableToCustomerCents)}
                      </span>
                    </div>
                  </div>
                )
              )}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRefundPreviewCase(null)}
                  className="h-11 min-h-11 px-4 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Voltar
                </Button>
                <Button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() =>
                    handleConfirmRefundRequest(
                      refundPreviewCase.changeCase,
                      refundPreviewCase.isAnacFullRefund,
                      refundPreviewCase.isAnacFullRefund
                        ? "Solicitação de reembolso por alteração compulsória ANAC 400"
                        : "Solicitação de reembolso voluntário ciente das retenções contratuais",
                    )
                  }
                  className="h-11 min-h-11 px-4 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Confirmar Pedido de Reembolso
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ── 2. SUBSISTEMA 7: CHECKLIST VISUAL DO DIA DO EMBARQUE (48H / 24H) ── */
export function DepartureDayVisualChecklistBanner({
  departureDate,
  voucherUrl,
  officialDocuments,
  travelScope = "national",
}: {
  departureDate?: string | null;
  voucherUrl?: string | null;
  officialDocuments?: any[];
  travelScope?: "national" | "international";
}) {
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const hoursUntil = useMemo(() => {
    if (!departureDate) return null;
    const ms = new Date(departureDate).getTime() - Date.now();
    if (Number.isNaN(ms)) return null;
    return Math.round(ms / (1000 * 60 * 60));
  }, [departureDate]);

  const isImminent = hoursUntil !== null && hoursUntil >= -12 && hoursUntil <= 72;
  const isInternational = travelScope === "international";

  const items = isInternational
    ? [
        { id: "doc_foto", label: "Passaporte original válido (mínimo 6 meses após retorno)" },
        { id: "bilhete_aereo", label: "Check-in online e Localizador Aéreo conferidos" },
        { id: "voucher_hotel", label: "Voucher de hospedagem e passagem de volta salvos offline" },
        { id: "seguro_visto", label: "Visto / ETA, vacinas exigidas e apólice de Seguro Viagem" },
      ]
    : [
        { id: "doc_foto", label: "Documento oficial com foto (RG ou CNH válida)" },
        { id: "bilhete_aereo", label: "Check-in online e Localizador Aéreo conferidos" },
        { id: "voucher_hotel", label: "Voucher de hospedagem e receptivo salvos no celular" },
        { id: "bagagem_mao", label: "Documentos, remédios e powerbank na bagagem de mão" },
      ];

  return (
    <div
      className={`p-5 sm:p-6 rounded-2xl border space-y-4 ${
        isImminent ? "border-primary bg-primary/5" : "border-border bg-card"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="size-5 shrink-0" />
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">
              Checklist do Dia do Embarque
            </h3>
            <p className="text-xs text-muted-foreground">
              {isImminent
                ? `Embarque próximo (${Math.max(0, hoursUntil || 0)}h). Confira os itens essenciais abaixo.`
                : isInternational
                  ? "Conferência rápida de documentos internacionais e comprovantes."
                  : "Conferência rápida de documentos nacionais e vouchers."}
            </p>
          </div>
        </div>
        {voucherUrl && (
          <Button
            asChild
            size="sm"
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <a href={voucherUrl} target="_blank" rel="noopener noreferrer">
              <FileText className="size-4" />
              <span>Abrir Voucher Oficial</span>
            </a>
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            onClick={() => setCheckedIds((prev) => ({ ...prev, [it.id]: !prev[it.id] }))}
            className="min-h-11 p-3 rounded-xl bg-muted/40 hover:bg-muted/70 flex items-center gap-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CheckCircle2
              className={`size-4 shrink-0 ${checkedIds[it.id] ? "text-primary" : "text-muted-foreground/40"}`}
            />
            <span className={checkedIds[it.id] ? "line-through text-muted-foreground" : "text-foreground font-medium"}>
              {it.label}
            </span>
          </button>
        ))}
      </div>

      {Array.isArray(officialDocuments) && officialDocuments.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {officialDocuments.slice(0, 4).map((doc: any) =>
            doc.original_pdf_url ? (
              <Button
                key={doc.id}
                asChild
                variant="outline"
                size="sm"
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <a href={doc.original_pdf_url} target="_blank" rel="noopener noreferrer">
                  <Download className="size-3.5" />
                  <span>{doc.title}</span>
                </a>
              </Button>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

/* ── 3. SUBSISTEMA 7: PROCEDIMENTOS OBRIGATÓRIOS, REUNIÕES & TAXAS EXTRAS ── */
export function TravelerOperationalPreBoardingSection({
  tripId,
  portalContent,
  destination,
  flights,
  departureDate,
  paxCount = 2,
  stayDays = 7,
  hideProcedures = false,
}: {
  tripId: string;
  portalContent?: Record<string, any> | null;
  destination?: string | null;
  flights?: any[] | null;
  departureDate?: string | null;
  paxCount?: number;
  stayDays?: number;
  hideProcedures?: boolean;
}) {
  const [localPortal, setLocalPortal] = useState<Record<string, any>>(portalContent || {});
  const autoPayload = useMemo(() => {
    if (!destination && (!Array.isArray(flights) || flights.length === 0)) {
      return { extraFees: [], requiredProcedures: [] };
    }
    const report = detectTripRegulatoryRequirements({
      destination,
      flights,
      stayDays,
      paxCount,
      departureDate,
    });
    return buildRegulatoryPropagationPayload(report, {
      paxCount,
      stayDays,
      departureDate,
    });
  }, [destination, flights, stayDays, paxCount, departureDate]);

  const savedExtraFees = Array.isArray(localPortal.extra_fees) ? localPortal.extra_fees : [];
  const savedExtraIds = new Set(savedExtraFees.map((f: any) => f?.id).filter(Boolean));
  const extraFees = [
    ...savedExtraFees,
    ...autoPayload.extraFees.filter((f) => !savedExtraIds.has(f.id)),
  ];

  const savedProcedures = Array.isArray(localPortal.required_procedures) ? localPortal.required_procedures : [];
  const savedProcIds = new Set(savedProcedures.map((p: any) => p?.id).filter(Boolean));
  const procedures = [
    ...savedProcedures,
    ...autoPayload.requiredProcedures.filter((p) => !savedProcIds.has(p.id)),
  ];

  const visibleProcedures = hideProcedures ? [] : procedures;
  const meetings = Array.isArray(localPortal.trip_meetings) ? localPortal.trip_meetings : [];

  if (extraFees.length === 0 && visibleProcedures.length === 0 && meetings.length === 0) {
    return null;
  }

  const handleConfirmMeeting = async (itemId: string) => {
    try {
      await updateTravelerPortalOperationalItemFn({
        data: { tripId, action: "confirm_meeting", itemId },
      });
      setLocalPortal((prev) => ({
        ...prev,
        trip_meetings: (prev.trip_meetings || []).map((m: any) =>
          m.id === itemId ? { ...m, confirmed: true } : m,
        ),
      }));
      toast.success("Presença confirmada na reunião de pré-embarque!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao confirmar presença.");
    }
  };

  const handleMarkProcedureDone = async (itemId: string) => {
    try {
      await updateTravelerPortalOperationalItemFn({
        data: { tripId, action: "submit_procedure_proof", itemId },
      });
      setLocalPortal((prev) => ({
        ...prev,
        required_procedures: (prev.required_procedures || []).map((p: any) =>
          p.id === itemId ? { ...p, status: "em_analise" } : p,
        ),
      }));
      toast.success("Procedimento enviado para validação da agência!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar procedimento.");
    }
  };

  const handleMarkExtraFeePaid = async (itemId: string) => {
    try {
      await updateTravelerPortalOperationalItemFn({
        data: { tripId, action: "submit_extra_fee_proof", itemId },
      });
      setLocalPortal((prev) => ({
        ...prev,
        extra_fees: (prev.extra_fees || []).map((f: any) =>
          f.id === itemId ? { ...f, status: "paid" } : f,
        ),
      }));
      toast.success("Pagamento da taxa registrado!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registrar pagamento da taxa.");
    }
  };

  return (
    <div className="space-y-4">
      {visibleProcedures.length > 0 && (
        <div className="p-5 rounded-2xl border border-border bg-card space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <ClipboardCheck className="size-4 text-primary" />
            <span>Procedimentos Obrigatórios Antes do Embarque</span>
          </div>
          <div className="space-y-2 text-xs">
            {visibleProcedures.map((proc: any, idx: number) => (
              <div
                key={proc.id || idx}
                className="p-4 rounded-xl bg-muted/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-foreground">{proc.title}</span>
                    <Badge variant={proc.status === "concluido" ? "default" : "secondary"}>
                      {proc.status === "concluido"
                        ? "Concluído"
                        : proc.status === "em_analise"
                          ? "Em análise"
                          : "Pendente"}
                    </Badge>
                    {proc.deadline && (
                      <span className="font-mono text-muted-foreground">Prazo: {proc.deadline}</span>
                    )}
                  </div>
                  {proc.instructions && <p className="text-muted-foreground">{proc.instructions}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {proc.official_url && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 px-3 text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <a href={proc.official_url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="size-3.5" />
                        <span>Site Oficial</span>
                      </a>
                    </Button>
                  )}
                  {proc.status === "pendente" && proc.id && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleMarkProcedureDone(proc.id)}
                      className="h-11 min-h-11 px-3 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Marcar Realizado
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {meetings.length > 0 && (
        <div className="p-5 rounded-xl border border-border bg-card space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Calendar className="size-4 text-primary" />
            <span>Reuniões de Pré-Embarque Agendadas</span>
          </div>
          <div className="space-y-2 text-xs">
            {meetings.map((m: any, idx: number) => (
              <div
                key={m.id || idx}
                className="p-3 rounded-lg border border-border/70 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <span className="font-bold text-foreground block">{m.title}</span>
                  <span className="text-muted-foreground font-mono block">
                    Data/Hora: {new Date(m.scheduled_at).toLocaleString("pt-BR")}
                  </span>
                  {m.meeting_url_or_address && (
                    <span className="text-muted-foreground block">{m.meeting_url_or_address}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => downloadSingleMeetingIcs(m)}
                    className="h-11 min-h-11 px-3 text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Calendar className="size-3.5" />
                    <span>Baixar .ICS</span>
                  </Button>
                  {!m.confirmed && m.id ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleConfirmMeeting(m.id)}
                      className="h-11 min-h-11 px-3 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Confirmar Presença
                    </Button>
                  ) : (
                    <Badge variant="default">Presença Confirmada</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {extraFees.length > 0 && (
        <div className="p-5 rounded-xl border border-border bg-card space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <CreditCard className="size-4 text-primary" />
            <span>Taxas, Tarifas e Impostos Extras</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {extraFees.map((fee: any, idx: number) => (
              <div
                key={fee.id || idx}
                className="p-3 rounded-lg border border-border/70 bg-muted/20 flex items-start justify-between gap-2"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-foreground">{fee.title}</span>
                    {fee.airport_iata && (
                      <Badge variant="outline" className="text-2xs">
                        Escala {fee.airport_iata}
                      </Badge>
                    )}
                  </div>
                  <span className="text-muted-foreground block">
                    {fee.payer === "agency" ? "Incluso / Agência" : "Pago diretamente no local / online"}
                    {fee.due_date ? ` · Prazo: ${fee.due_date}` : ""}
                  </span>
                  {fee.official_url && (
                    <a
                      href={fee.official_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline font-medium min-h-11 py-1"
                    >
                      <span>Portal Oficial</span>
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
                <div className="text-right space-y-1 shrink-0">
                  <span className="font-mono font-bold text-foreground block">
                    {Number(fee.amount_cents || 0) > 0
                      ? formatMoney(fee.amount_cents)
                      : fee.approximate_text || "Variável"}
                  </span>
                  <Badge variant={fee.status === "paid" ? "default" : "secondary"} className="text-2xs">
                    {fee.status === "paid" ? "Pago" : "Pendente"}
                  </Badge>
                  {fee.status !== "paid" && fee.id && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleMarkExtraFeePaid(fee.id)}
                      className="h-11 min-h-11 px-3 text-xs font-semibold block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Já Paguei
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── 4. SUBSISTEMA 8: CURADORIA DA AGÊNCIA, MAPA DE RESTAURANTES & CONTATOS LOCAIS ── */
export function TravelerAgencyCurationAndMapSection({
  destination,
  portalContent,
  agencyWhatsapp,
}: {
  destination: string;
  portalContent?: Record<string, any> | null;
  agencyWhatsapp?: string | null;
}) {
  const [selectedPlaceCategory, setSelectedPlaceCategory] = useState<string>("Todos");
  const curatedTours = Array.isArray(portalContent?.curated_tours) ? portalContent.curated_tours : [];
  const curatedPlaces = Array.isArray(portalContent?.curated_places) ? portalContent.curated_places : [];
  const localContacts = Array.isArray(portalContent?.local_contacts) ? portalContent.local_contacts : [];

  if (curatedTours.length === 0 && curatedPlaces.length === 0 && localContacts.length === 0) {
    return null;
  }

  const categories = ["Todos", ...Array.from(new Set(curatedPlaces.map((p: any) => String(p.category || "Restaurante"))))];
  const filteredPlaces =
    selectedPlaceCategory === "Todos"
      ? curatedPlaces
      : curatedPlaces.filter((p: any) => p.category === selectedPlaceCategory);

  const openWa = (phoneRaw?: string | null, msg?: string) => {
    const digits = String(phoneRaw || agencyWhatsapp || "").replace(/\D/g, "");
    if (!digits) {
      toast.info("Entre em contato pelos canais oficiais da agência.");
      return;
    }
    const norm = digits.startsWith("55") ? digits : `55${digits}`;
    window.open(
      `https://wa.me/${norm}${msg ? `?text=${encodeURIComponent(msg)}` : ""}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const mapQuery = encodeURIComponent(
    filteredPlaces[0]?.name ? `${filteredPlaces[0].name}, ${destination}` : destination,
  );

  return (
    <div className="space-y-6">
      {curatedTours.length > 0 && (
        <div className="p-5 rounded-xl border border-border bg-card space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Compass className="size-4 text-primary" />
            <span>Passeios Indicados pela Agência</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {curatedTours.map((ct: any, idx: number) => (
              <div key={ct.id || idx} className="p-4 rounded-lg border border-border/70 bg-muted/20 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <span className="font-bold text-foreground text-sm block">{ct.title}</span>
                  <div className="flex flex-wrap gap-2">
                    {ct.price_range && <Badge variant="secondary">{ct.price_range}</Badge>}
                    {ct.best_time && <Badge variant="outline">{ct.best_time}</Badge>}
                  </div>
                  {ct.description && <p className="text-muted-foreground pt-1">{ct.description}</p>}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openWa(agencyWhatsapp, `Olá! Tenho interesse em reservar o passeio indicado "${ct.title}" em ${destination}.`)}
                  className="h-11 min-h-11 w-full text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MessageCircle className="size-4" />
                  <span>Solicitar Reserva</span>
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {curatedPlaces.length > 0 && (
        <div className="p-5 rounded-xl border border-border bg-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <MapPin className="size-4 text-primary" />
              <span>Mapa Curado — Restaurantes e Experiências</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {categories.map((cat) => (
                <Button
                  key={cat}
                  type="button"
                  variant={selectedPlaceCategory === cat ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => setSelectedPlaceCategory(cat)}
                  className="h-11 min-h-11 px-3 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {cat}
                </Button>
              ))}
            </div>
          </div>

          <div className="rounded-xl overflow-hidden border border-border h-56 w-full bg-muted">
            <iframe
              title={`Mapa Curado ${destination}`}
              src={`https://maps.google.com/maps?q=${mapQuery}&t=&z=13&ie=UTF8&iwloc=&output=embed`}
              className="w-full h-full border-0"
              loading="lazy"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {filteredPlaces.map((cp: any, idx: number) => (
              <div key={cp.id || idx} className="p-3 rounded-lg border border-border/70 bg-muted/20 flex items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-foreground">{cp.name}</span>
                    <Badge variant="outline" className="text-2xs">{cp.category}</Badge>
                  </div>
                  {cp.agency_tip && <p className="text-muted-foreground">{cp.agency_tip}</p>}
                </div>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="h-11 min-h-11 px-3 text-xs font-semibold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <a
                    href={
                      cp.maps_url ||
                      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${cp.name} ${destination}`)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Abrir Mapa
                  </a>
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {localContacts.length > 0 && (
        <div className="p-5 rounded-xl border border-border bg-card space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <PhoneCall className="size-4 text-primary" />
            <span>Guias, Receptivo e Contatos de Emergência</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {localContacts.map((lc: any, idx: number) => (
              <div key={lc.id || idx} className="p-3 rounded-lg border border-border/70 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <Badge variant="secondary" className="text-2xs">{lc.role}</Badge>
                  <span className="font-bold text-foreground block">{lc.name}</span>
                  <span className="font-mono text-muted-foreground block">{lc.phone || lc.whatsapp}</span>
                </div>
                <div className="flex items-center gap-2">
                  {lc.phone && (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 px-3 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <a href={`tel:${lc.phone.replace(/\s+/g, "")}`}>Ligar</a>
                    </Button>
                  )}
                  {(lc.whatsapp || lc.phone) && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openWa(lc.whatsapp || lc.phone)}
                      className="h-11 min-h-11 px-3 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      WhatsApp
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── 5. SUBSISTEMA 8: BIBLIOTECA "MINHAS MEMÓRIAS" ── */
export function TravelerMemoriesLibrary({
  tripId,
  initialItems,
}: {
  tripId: string;
  initialItems: Array<{
    id: string;
    url: string;
    mediaType: "image" | "video";
    caption?: string | null;
    uploadedAt?: string;
  }>;
}) {
  const [items, setItems] = useState(initialItems);
  const [caption, setCaption] = useState("");
  const [filterText, setFilterText] = useState("");
  const [isUploading, setIsUploading] = useState(false);

  const visibleItems = useMemo(() => {
    if (!filterText.trim()) return items;
    const q = filterText.trim().toLowerCase();
    return items.filter((it) => String(it.caption || "").toLowerCase().includes(q));
  }, [items, filterText]);

  const handleUpload = async (file?: File) => {
    if (!file) return;
    setIsUploading(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const base64 = dataUrl.split(",")[1] || "";
      const up = await uploadTravelerTripAttachment({
        data: {
          kind: "group_memory",
          tripId,
          fileName: file.name,
          fileType: file.type || "image/jpeg",
          base64Data: base64,
        },
      });
      if (up?.url) {
        const isVideo = file.type.startsWith("video/");
        await addTripGroupMemoryMedia({
          data: {
            tripId,
            url: up.url,
            mediaType: isVideo ? "video" : "image",
            caption: caption.trim() || file.name,
          },
        });
        setItems((prev) => [
          {
            id: `mem_${Date.now()}`,
            url: up.url,
            mediaType: isVideo ? "video" : "image",
            caption: caption.trim() || null,
            uploadedAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        setCaption("");
        toast.success("Memória salva no álbum da viagem!");
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar a mídia.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="p-5 rounded-xl border border-border bg-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <ImageIcon className="size-4 text-primary" />
            <span>Biblioteca Minhas Memórias ({items.length})</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Guarde fotos e vídeos por dia ou destino e baixe suas lembranças em alta resolução.
          </p>
        </div>
        <Input
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filtrar por dia ou legenda..."
          className="h-11 w-full sm:w-56 text-xs"
        />
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <Input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Legenda opcional (Ex: Dia 2 · Praia dos Carneiros)"
          className="h-11 text-xs flex-1"
        />
        <label className="h-11 min-h-11 px-4 rounded-lg bg-primary text-primary-foreground text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-ring">
          <Upload className="size-4" />
          <span>{isUploading ? "Enviando..." : "Adicionar Foto / Vídeo"}</span>
          <input
            type="file"
            accept="image/*,video/*"
            disabled={isUploading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              void handleUpload(f);
            }}
            className="sr-only"
          />
        </label>
      </div>

      {visibleItems.length === 0 ? (
        <div className="p-6 rounded-lg border border-dashed border-border text-center text-xs text-muted-foreground">
          Nenhuma foto ou vídeo adicionado ainda nesta viagem.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {visibleItems.map((it) => (
            <figure key={it.id} className="rounded-lg border border-border overflow-hidden bg-muted/20 flex flex-col">
              {it.mediaType === "video" ? (
                <video src={it.url} controls className="w-full aspect-square object-cover bg-muted" />
              ) : (
                <img src={it.url} alt={it.caption || "Memória da viagem"} className="w-full aspect-square object-cover" loading="lazy" />
              )}
              <figcaption className="p-2 flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-foreground">{it.caption || "Registro"}</span>
                <a
                  href={it.url}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary font-semibold shrink-0"
                >
                  Baixar
                </a>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── 6. SUBSISTEMA 13: PARIDADE TOTAL 7 ABAS NO APP PERSONALIZADO DA AGÊNCIA ── */
type PwaTripTab =
  | "resumo"
  | "vouchers"
  | "vistos"
  | "documentos"
  | "pre_embarque"
  | "roteiro_mapa"
  | "financeiro"
  | "memorias"
  | "ajuda";

export function AppTravelerFullTripDialog({
  trip,
  storeName,
  storeWhatsapp,
  open,
  onOpenChange,
  onOpenSupport,
}: {
  trip: any | null;
  storeName: string;
  storeWhatsapp?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenSupport?: (title: string) => void;
}) {
  const [tab, setTab] = useState<PwaTripTab>("resumo");
  const [activePolicy, setActivePolicy] = useState<SectionPolicyPayload | null>(null);
  const [appChecklist, setAppChecklist] = useState<any[]>(() =>
    Array.isArray(trip?.boarding_checklist) ? trip.boarding_checklist : [],
  );
  const [appProcedures, setAppProcedures] = useState<any[]>(() =>
    Array.isArray(trip?.portal_content?.required_procedures) ? trip.portal_content.required_procedures : [],
  );
  const [uploadingProcId, setUploadingProcId] = useState<string | null>(null);
  const [quickSubject, setQuickSubject] = useState("");
  const [quickMessage, setQuickMessage] = useState("");
  const [isSendingQuickMsg, setIsSendingQuickMsg] = useState(false);

  if (!trip) return null;

  const portalContent = trip.portal_content && typeof trip.portal_content === "object" ? trip.portal_content : {};
  const visibility = (portalContent as any).visibility && typeof (portalContent as any).visibility === "object"
    ? (portalContent as any).visibility
    : {};
  const flights = Array.isArray(trip.flights) ? trip.flights : [];
  const hotels = Array.isArray(trip.hotels) ? trip.hotels : [];
  const transfers = Array.isArray(trip.transfers) ? trip.transfers : [];
  const tours = Array.isArray(trip.tours) ? trip.tours : [];
  const docs = Array.isArray(trip.official_documents) ? trip.official_documents : [];
  const flightChanges = Array.isArray(trip.flight_changes) ? trip.flight_changes : [];
  const memories = Array.isArray(portalContent.group_album)
    ? portalContent.group_album.map((m: any, idx: number) => ({
        id: String(m.id || `m-${idx}`),
        url: String(m.url || ""),
        mediaType: (m.mediaType === "video" || m.type === "video" ? "video" : "image") as "image" | "video",
        caption: m.caption || null,
      }))
    : [];

  const tabs: Array<{ id: PwaTripTab; label: string }> = [
    { id: "resumo", label: "Resumo e Políticas" },
    ...(!visibility.hide_vouchers ? [{ id: "vouchers" as const, label: "Voucher Rápido" }] : []),
    ...(!visibility.hide_visas ? [{ id: "vistos" as const, label: "Vistos & Embarque" }] : []),
    { id: "documentos", label: "Documentos" },
    ...(!visibility.hide_pre_boarding ? [{ id: "pre_embarque" as const, label: "Pré-Embarque" }] : []),
    ...(!visibility.hide_itinerary ? [{ id: "roteiro_mapa" as const, label: "Roteiro e Mapa" }] : []),
    ...(!visibility.hide_financial ? [{ id: "financeiro" as const, label: "Financeiro e Recibo" }] : []),
    ...(!visibility.hide_group_album ? [{ id: "memorias" as const, label: "Minhas Memórias" }] : []),
    ...(!visibility.hide_support ? [{ id: "ajuda" as const, label: "Tickets & Ajuda 24h" }] : []),
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl w-full max-h-screen overflow-y-auto rounded-2xl p-5 space-y-4">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-base font-bold text-foreground">
              {trip.title || trip.destination || "Minha Viagem"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {[trip.destination, trip.locator_code ? `Reserva ${trip.locator_code}` : null, storeName]
                .filter(Boolean)
                .join(" · ")}
            </DialogDescription>
          </DialogHeader>

          {trip.cover_image_url && (
            <div className="w-full h-32 sm:h-40 rounded-xl overflow-hidden bg-muted">
              <img src={trip.cover_image_url} alt={trip.title || "Capa da Viagem"} className="size-full object-cover" />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-border">
            {tabs.map((t) => (
              <Button
                key={t.id}
                type="button"
                variant={tab === t.id ? "secondary" : "outline"}
                size="sm"
                onClick={() => setTab(t.id)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t.label}
              </Button>
            ))}
          </div>

          <FlightReaccommodationComparator
            flightChanges={flightChanges}
            originalFlights={flights}
            totalPackageCents={trip.total_cents || 0}
            departureDate={trip.departure_date}
            agencyPenaltyPct={trip.tariff_rules?.agency_penalty_pct ?? 30}
          />

          {tab === "vouchers" && (
            <div className="space-y-3 text-xs">
              {Array.isArray(trip.vouchers) && trip.vouchers.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {trip.vouchers.map((v: any, idx: number) => {
                    const code = v.voucher_code || trip.locator_code || trip.id;
                    const vHref = v.public_token ? `/voucher/${v.public_token}` : trip.voucher_url;
                    return (
                      <div key={v.id || idx} className="p-4 rounded-xl border border-border bg-card space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-foreground truncate">{v.title || `Voucher #${code}`}</span>
                          <Badge variant="outline" className="text-2xs">{v.status || "Emitido"}</Badge>
                        </div>
                        <p className="font-mono text-muted-foreground">Código: <strong className="text-foreground">{code}</strong></p>
                        {vHref && (
                          <Button asChild size="sm" className="h-11 min-h-11 w-full rounded-lg text-xs font-bold">
                            <a href={vHref} target="_blank" rel="noopener noreferrer">
                              Abrir Voucher Digital
                            </a>
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : trip.voucher_url ? (
                <Button asChild className="h-11 min-h-11 w-full rounded-lg text-xs font-bold">
                  <a href={trip.voucher_url} target="_blank" rel="noopener noreferrer">
                    Abrir Voucher Digital Consolidado
                  </a>
                </Button>
              ) : (
                <p className="text-muted-foreground p-4 rounded-xl border border-dashed border-border text-center">
                  Voucher em processamento pela agência.
                </p>
              )}
              {trip.portal_url && (
                <Button asChild variant="outline" className="h-11 min-h-11 w-full rounded-lg text-xs font-bold">
                  <a href={trip.portal_url} target="_blank" rel="noopener noreferrer">
                    Abrir Portal Completo Minha Viagem
                  </a>
                </Button>
              )}
            </div>
          )}

          {tab === "vistos" && (
            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl border border-border bg-card space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">Status em Embarques</span>
                  <Badge variant="secondary">{trip.boarding_card?.stage || "Reserva Confirmada"}</Badge>
                </div>
                {appChecklist.length > 0 && (
                  <ul className="space-y-2 pt-2">
                    {appChecklist.map((chk: any) => (
                      <li key={chk.id}>
                        <button
                          type="button"
                          onClick={async () => {
                            const nextVal = !chk.is_completed;
                            setAppChecklist((prev) =>
                              prev.map((item) => (item.id === chk.id ? { ...item, is_completed: nextVal } : item)),
                            );
                            try {
                              await toggleTravelerBoardingChecklistItemFn({
                                data: {
                                  tripId: trip.id,
                                  itemId: chk.id,
                                  isCompleted: nextVal,
                                  portalToken: trip.portal_token || null,
                                },
                              });
                              toast.success(nextVal ? "Checklist atualizado!" : "Item reaberto.");
                            } catch (err: any) {
                              setAppChecklist((prev) =>
                                prev.map((item) => (item.id === chk.id ? { ...item, is_completed: !nextVal } : item)),
                              );
                              toast.error(err?.message || "Erro ao atualizar checklist.");
                            }
                          }}
                          className="w-full min-h-11 flex items-center justify-between gap-2 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className={chk.is_completed ? "line-through text-muted-foreground" : "text-foreground font-medium"}>
                            {chk.label}
                          </span>
                          <Badge variant={chk.is_completed ? "secondary" : "outline"} className="text-2xs shrink-0">
                            {chk.is_completed ? "Concluído" : "Pendente"}
                          </Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {Array.isArray(trip.visas) && trip.visas.length > 0 && (
                <div className="p-4 rounded-xl border border-border bg-card space-y-2">
                  <span className="font-bold text-foreground block">Vistos Consulares ({trip.visas.length})</span>
                  {trip.visas.map((v: any) => (
                    <div key={v.id} className="p-3 rounded-lg bg-muted/30 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-foreground block">{v.country} · {v.visa_category}</span>
                        <span className="text-muted-foreground">{v.client_name}</span>
                      </div>
                      <Badge variant="outline">
                        {v.status === "aprovado" || v.status === "entregue" ? "Visto Emitido" : v.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              {appProcedures.filter((p: any) => p.enabled !== false).length > 0 && (
                <div className="p-4 rounded-xl border border-border bg-card space-y-3">
                  <span className="font-bold text-foreground block">Requisitos & Documentos (Anexo + OCR)</span>
                  {appProcedures
                    .filter((p: any) => p.enabled !== false)
                    .map((proc: any) => (
                      <div key={proc.id} className="p-3 rounded-lg bg-muted/30 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground truncate">{proc.title}</span>
                          <Badge variant="outline" className="shrink-0">
                            {proc.status === "visto_emitido"
                              ? "Visto Emitido"
                              : proc.status === "concluido"
                                ? "Concluído"
                                : proc.status === "em_analise"
                                  ? "Em Análise"
                                  : "Pendente"}
                          </Badge>
                        </div>
                        {proc.instructions && (
                          <p className="text-muted-foreground">{proc.instructions}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="h-11 min-h-11 px-3 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                            <ScanLine className="size-4" />
                            <span>{uploadingProcId === proc.id ? "Analisando..." : "Enviar Anexo + OCR"}</span>
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                setUploadingProcId(proc.id);
                                try {
                                  const dataUrl = await readFileAsDataUrl(file);
                                  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] || "" : dataUrl;
                                  const [uploaded, ocrRes] = await Promise.all([
                                    uploadTravelerTripAttachment({
                                      data: {
                                        tripId: trip.id,
                                        kind: "document",
                                        fileName: file.name,
                                        fileType: file.type || "application/pdf",
                                        base64Data: dataUrl,
                                        portalToken: trip.portal_token || null,
                                      },
                                    }),
                                    extractIdentityDocumentOcr({
                                      data: {
                                        base64,
                                        mimeType: file.type || "image/jpeg",
                                        fileName: file.name,
                                        tripId: trip.id,
                                        portalToken: trip.portal_token || null,
                                      },
                                    }).catch(() => null),
                                  ]);
                                  const res = await submitTravelerProcedureAttachmentFn({
                                    data: {
                                      tripId: trip.id,
                                      procedureId: proc.id,
                                      proofUrl: uploaded.url,
                                      ocrData: ocrRes || undefined,
                                      portalToken: trip.portal_token || null,
                                    },
                                  });
                                  setAppProcedures(res.procedures || []);
                                  toast.success("Documento enviado e validado via OCR!");
                                } catch (err: any) {
                                  toast.error(err?.message || "Erro ao enviar documento.");
                                } finally {
                                  setUploadingProcId(null);
                                }
                              }}
                            />
                          </label>
                          {proc.proof_url && (
                            <Button asChild variant="outline" size="sm" className="h-11 min-h-11 px-3 rounded-lg text-xs">
                              <a href={proc.proof_url} target="_blank" rel="noopener noreferrer">
                                Ver Anexo
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {tab === "resumo" && (
            <div className="space-y-4 text-xs">
              <DepartureDayVisualChecklistBanner
                departureDate={trip.departure_date}
                voucherUrl={trip.voucher_url}
                officialDocuments={docs}
              />

              {flights.length > 0 && (
                <div className="p-4 rounded-xl border border-border bg-card space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground flex items-center gap-2">
                      <Plane className="size-4 text-primary" /> Voos Confirmados ({flights.length})
                    </span>
                    <SectionPolicyInfoButton
                      label="Tarifas Aéreas"
                      onClick={() =>
                        setActivePolicy({
                          category: "flight",
                          title: "Regras Tarifárias Aéreas",
                          summaryText: trip.tariff_rules?.air_policies || trip.tariff_rules?.cancellation_penalty,
                          baggageRules: trip.tariff_rules?.baggage_rules || null,
                          penaltyTiers: trip.tariff_rules?.penalty_tiers || null,
                          totalPackageCents: trip.total_cents || 0,
                          departureDate: trip.departure_date,
                        })
                      }
                    />
                  </div>
                  {flights.map((fl: any, i: number) => (
                    <div key={i} className="p-2 rounded-lg bg-muted/20 font-mono">
                      {fl.airline} {fl.flight_number} · {fl.origin} {fl.departure_time} → {fl.destination} {fl.arrival_time}
                    </div>
                  ))}
                </div>
              )}

              {hotels.length > 0 && (
                <div className="p-4 rounded-xl border border-border bg-card space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground flex items-center gap-2">
                      <Hotel className="size-4 text-primary" /> Hospedagem ({hotels.length})
                    </span>
                    <SectionPolicyInfoButton
                      label="Políticas do Hotel"
                      onClick={() =>
                        setActivePolicy({
                          category: "hotel",
                          title: "Políticas de Hospedagem",
                          summaryText:
                            hotels[0]?.cancellation_policy ||
                            trip.tariff_rules?.hotel_policies ||
                            trip.tariff_rules?.cancellation_penalty,
                          fullText: hotels[0]?.description || hotels[0]?.general_policies || null,
                          penaltyTiers: trip.tariff_rules?.penalty_tiers || null,
                          totalPackageCents: trip.total_cents || 0,
                          departureDate: trip.departure_date,
                        })
                      }
                    />
                  </div>
                  {hotels.map((h: any, i: number) => (
                    <div key={i} className="p-2 rounded-lg bg-muted/20">
                      <span className="font-bold block">{h.name || h.hotel_name}</span>
                      <span className="text-muted-foreground">{h.room_type} · {h.meal_plan}</span>
                    </div>
                  ))}
                </div>
              )}

              {(transfers.length > 0 || tours.length > 0) && (
                <div className="p-4 rounded-xl border border-border bg-card space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground">
                      Traslados ({transfers.length}) e Passeios ({tours.length})
                    </span>
                    <SectionPolicyInfoButton
                      label="Regras e Inclusos"
                      onClick={() =>
                        setActivePolicy({
                          category: "tour",
                          title: "Políticas de Traslados e Passeios",
                          summaryText: trip.tariff_rules?.transfer_tour_policies || trip.tariff_rules?.cancellation_penalty,
                          fullText: tours.map((t: any) => `${t.title}\n${t.description || ""}`).join("\n\n") || null,
                          penaltyTiers: trip.tariff_rules?.penalty_tiers || null,
                          totalPackageCents: trip.total_cents || 0,
                          departureDate: trip.departure_date,
                        })
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "documentos" && (
            <div className="space-y-3 text-xs">
              {trip.voucher_url && (
                <Button asChild className="h-11 min-h-11 w-full rounded-lg text-xs font-bold">
                  <a href={trip.voucher_url} target="_blank" rel="noopener noreferrer">
                    Abrir Voucher Digital Consolidado
                  </a>
                </Button>
              )}
              {docs.length === 0 ? (
                <p className="text-muted-foreground text-center py-6">
                  Nenhum PDF adicional anexado até o momento.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {docs.map((d: any) => (
                    <div key={d.id} className="p-3 rounded-lg border border-border bg-card flex items-center justify-between gap-2">
                      <div>
                        <span className="text-muted-foreground uppercase block">{d.doc_category}</span>
                        <span className="font-bold text-foreground">{d.title}</span>
                      </div>
                      {d.original_pdf_url && (
                        <Button asChild variant="outline" size="sm" className="h-11 min-h-11 px-3 text-xs">
                          <a href={d.original_pdf_url} target="_blank" rel="noopener noreferrer">
                            Abrir
                          </a>
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "pre_embarque" && (
            <div className="space-y-4">
              <DepartureDayVisualChecklistBanner
                departureDate={trip.departure_date}
                voucherUrl={trip.voucher_url}
                officialDocuments={docs}
              />
              <TravelerOperationalPreBoardingSection
                tripId={trip.id}
                portalContent={portalContent}
                destination={trip.destination || trip.title || null}
                flights={flights}
                departureDate={trip.departure_date || null}
              />
            </div>
          )}

          {tab === "roteiro_mapa" && (
            <TravelerAgencyCurationAndMapSection
              destination={trip.destination || storeName}
              portalContent={portalContent}
              agencyWhatsapp={storeWhatsapp}
            />
          )}

          {tab === "financeiro" && (
            <div className="space-y-4">
              <TripPaymentReceiptCard
                financialDetails={trip.financial_details}
                operatorName={trip.operator_name || storeName}
                totalTripCents={trip.total_cents || 0}
              />
              <PenaltyMiniTimer
                tiers={trip.tariff_rules?.penalty_tiers}
                agencyPenaltyPct={trip.tariff_rules?.agency_penalty_pct ?? 30}
                totalPackageCents={trip.total_cents || 0}
                onSimulateCancel={() =>
                  setActivePolicy({
                    category: "general",
                    title: "Simulador de Cancelamento e Multas",
                    summaryText: trip.tariff_rules?.cancellation_penalty,
                    penaltyTiers: trip.tariff_rules?.penalty_tiers || null,
                    totalPackageCents: trip.total_cents || 0,
                    departureDate: trip.departure_date,
                    agencyPenaltyPct: trip.tariff_rules?.agency_penalty_pct ?? 30,
                  })
                }
              />
            </div>
          )}

          {tab === "memorias" && (
            <TravelerMemoriesLibrary tripId={trip.id} initialItems={memories} />
          )}

          {tab === "ajuda" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-border bg-card space-y-3 text-xs">
                <span className="font-bold text-foreground block">Falar com a Equipe (Abrir Ticket)</span>
                <Input
                  value={quickSubject}
                  onChange={(e) => setQuickSubject(e.target.value)}
                  placeholder="Assunto (Ex: Visto, Embarque, Alteração)"
                  className="h-11 text-xs rounded-lg"
                />
                <Input
                  value={quickMessage}
                  onChange={(e) => setQuickMessage(e.target.value)}
                  placeholder="Digite sua dúvida ou solicitação..."
                  className="h-11 text-xs rounded-lg"
                />
                <Button
                  type="button"
                  disabled={isSendingQuickMsg}
                  onClick={async () => {
                    if (!quickSubject.trim() || !quickMessage.trim()) {
                      toast.info("Preencha assunto e mensagem.");
                      return;
                    }
                    setIsSendingQuickMsg(true);
                    try {
                      await sendTripSupportMessageFn({
                        data: {
                          tripId: trip.id,
                          subject: quickSubject.trim(),
                          message: quickMessage.trim(),
                          portalToken: trip.portal_token || null,
                        },
                      });
                      setQuickSubject("");
                      setQuickMessage("");
                      toast.success("Ticket enviado para a equipe da agência!");
                    } catch (err: any) {
                      toast.error(err?.message || "Erro ao enviar ticket.");
                    } finally {
                      setIsSendingQuickMsg(false);
                    }
                  }}
                  className="h-11 min-h-11 w-full rounded-lg text-xs font-bold gap-2 cursor-pointer"
                >
                  <Send className="size-4" />
                  <span>{isSendingQuickMsg ? "Enviando..." : "Enviar Mensagem para Equipe"}</span>
                </Button>
              </div>
              <TravelerAgencyCurationAndMapSection
                destination={trip.destination || storeName}
                portalContent={{ local_contacts: portalContent.local_contacts || [] }}
                agencyWhatsapp={storeWhatsapp}
              />
              {onOpenSupport && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenSupport(`Suporte 24h: ${trip.title || "Viagem"}`);
                  }}
                  className="h-11 min-h-11 w-full rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <LifeBuoy className="size-4" />
                  <span>Ver Todos os Tickets no Portal</span>
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <TripPoliciesAndPenaltyModal
        open={Boolean(activePolicy)}
        onOpenChange={(o) => !o && setActivePolicy(null)}
        policy={activePolicy}
      />
    </>
  );
}
