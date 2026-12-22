import { useMemo } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Plane,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TravelerBoardingAndPackingTab } from "@/components/tourism/traveler/portal/TravelerBoardingAndPackingTab";
import { formatMoney } from "@/lib/money";
import {
  formatPortalDateBr,
  type NormalizedPortalFlight,
  type TripTravelScope,
} from "@/lib/tourism/traveler-portal-normalization";
import { resolveAirlineCheckinInfo } from "@/lib/tourism/voucher-airline-checkin";

interface TravelerStagesAndAgendaTabProps {
  trip: any;
  agencyName: string;
  emergencyPhone24h: string;
  destination: string;
  reservationCode: string;
  travelStartBr: string;
  travelEndBr: string;
  travelScope: TripTravelScope;
  passengers: any[];
  flights: NormalizedPortalFlight[];
  hotelName: string | null;
  hotelAddress: string | null;
  mealPlan: string | null;
  voucherUrl: string | null;
  officialDocuments: any[];
  boardingStage: string | null | undefined;
  boardingChecklist: any[];
  visas: any[];
  procedures: any[];
  boletos: any[];
  uploadingProcId: string | null;
  hideVisas: boolean;
  onToggleChecklistItem: (item: any) => Promise<void>;
  onUploadProcedureFile: (procedureId: string, file: File) => Promise<void>;
  onDownloadCalendar: () => void;
}

interface AgendaEventItem {
  id: string;
  dateSort: string;
  dateLabel: string;
  title: string;
  subtitle: string;
  category: "reuniao" | "voo" | "documento" | "financeiro" | "etapa";
  href?: string | null;
  ctaLabel?: string;
  rawDateIso?: string;
}

function downloadSingleAgendaEventIcs(ev: AgendaEventItem) {
  const d = ev.rawDateIso ? new Date(ev.rawDateIso) : new Date(ev.dateSort);
  if (Number.isNaN(d.getTime())) return;
  const end = new Date(d.getTime() + 45 * 60 * 1000);
  const fmt = (x: Date) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Waesy Turismo//Agenda//PT",
    "BEGIN:VEVENT",
    `DTSTART:${fmt(d)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${ev.title}`,
    `DESCRIPTION:${(ev.subtitle || "").replace(/\n/g, "\\n")}`,
    `LOCATION:${ev.href || "Online"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `evento-${ev.id}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export function TravelerStagesAndAgendaTab(props: TravelerStagesAndAgendaTabProps) {
  const {
    trip,
    flights,
    procedures,
    boletos,
    onDownloadCalendar,
  } = props;

  const customSteps = useMemo<Array<{ id: string; title: string; due_date?: string; status?: string; notes?: string }>>(() => {
    const raw = trip?.portal_content?.custom_steps;
    return Array.isArray(raw) ? raw : [];
  }, [trip?.portal_content?.custom_steps]);

  const meetings = useMemo<any[]>(() => {
    const raw = trip?.portal_content?.trip_meetings;
    return Array.isArray(raw) ? raw : [];
  }, [trip?.portal_content?.trip_meetings]);

  const agendaEvents = useMemo<AgendaEventItem[]>(() => {
    const items: AgendaEventItem[] = [];

    for (const m of meetings) {
      if (!m?.scheduled_at) continue;
      items.push({
        id: `meet-${m.id || m.scheduled_at}`,
        dateSort: String(m.scheduled_at),
        dateLabel: new Date(m.scheduled_at).toLocaleString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        }),
        title: m.title || "Reunião Pré-Embarque",
        subtitle: [m.consultant_name, m.agenda].filter(Boolean).join(" · ") || "Alinhamento com a agência",
        category: "reuniao",
        href: m.meeting_url_or_address && /^https?:\/\//i.test(m.meeting_url_or_address) ? m.meeting_url_or_address : null,
        ctaLabel: "Abrir Sala",
        rawDateIso: String(m.scheduled_at),
      });
    }

    for (const s of customSteps) {
      if (!s?.due_date) continue;
      items.push({
        id: `step-${s.id}`,
        dateSort: String(s.due_date),
        dateLabel: formatPortalDateBr(s.due_date),
        title: s.title,
        subtitle: s.notes || "Etapa da viagem",
        category: "etapa",
      });
    }

    for (const p of procedures) {
      if (p.enabled === false || !p.deadline) continue;
      items.push({
        id: `proc-${p.id}`,
        dateSort: String(p.deadline),
        dateLabel: formatPortalDateBr(p.deadline),
        title: p.title,
        subtitle: p.status === "concluido" ? "Concluído" : "Prazo documental",
        category: "documento",
      });
    }

    for (const b of boletos) {
      if (!b?.dueDate && !b?.due_date) continue;
      if (b.status === "reconciled") continue;
      const d = String(b.dueDate || b.due_date);
      items.push({
        id: `bol-${b.id}`,
        dateSort: d,
        dateLabel: formatPortalDateBr(d),
        title: `Parcela ${b.installmentNumber || b.installment_number} · ${formatMoney(Number(b.amountCents ?? b.amount_cents ?? 0))}`,
        subtitle: "Vencimento financeiro",
        category: "financeiro",
      });
    }

    for (const f of flights) {
      if (!f.departureDate) continue;
      const checkinUrl = resolveAirlineCheckinInfo(f.airline || "")?.checkinUrl || null;
      items.push({
        id: `flt-${f.id}`,
        dateSort: String(f.departureDate),
        dateLabel: [f.departureDateBr, f.departureTime].filter(Boolean).join(" · "),
        title: `${f.directionLabel}: ${f.originCode} → ${f.destinationCode}`,
        subtitle: [f.airline, f.flightNumber, f.pnr ? `LOC ${f.pnr}` : null].filter(Boolean).join(" · "),
        category: "voo",
        href: checkinUrl,
        ctaLabel: "Check-in Cia",
      });
    }

    return items.sort((a, b) => a.dateSort.localeCompare(b.dateSort));
  }, [meetings, customSteps, procedures, boletos, flights]);

  const categoryIcon = (cat: AgendaEventItem["category"]) => {
    switch (cat) {
      case "reuniao":
        return Users;
      case "voo":
        return Plane;
      case "documento":
        return ShieldCheck;
      case "financeiro":
        return CreditCard;
      default:
        return Clock;
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. ETAPAS PERSONALIZADAS PELA AGÊNCIA */}
      {customSteps.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/60">
            <h2 className="text-base font-bold text-foreground">Etapas da Viagem</h2>
            <Badge variant="secondary" className="tabular-nums text-xs">
              {customSteps.filter((s) => s.status === "done").length} / {customSteps.length}
            </Badge>
          </div>

          <ol className="space-y-3">
            {customSteps.map((step, idx) => {
              const isDone = step.status === "done";
              return (
                <li
                  key={step.id || idx}
                  className="p-4 rounded-xl bg-muted/40 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <CheckCircle2
                      className={`size-4 shrink-0 mt-1 ${isDone ? "text-emerald-500" : "text-muted-foreground/50"}`}
                    />
                    <div className="space-y-1 min-w-0">
                      <p className={`text-sm font-bold ${isDone ? "text-muted-foreground line-through" : "text-foreground"}`}>
                        {step.title}
                      </p>
                      {step.notes && (
                        <p className="text-muted-foreground break-words">{step.notes}</p>
                      )}
                    </div>
                  </div>
                  {step.due_date && (
                    <Badge variant="outline" className="text-2xs font-mono shrink-0">
                      {formatPortalDateBr(step.due_date)}
                    </Badge>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* 2. AGENDA & CALENDÁRIO UNIFICADO */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Calendar className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">Agenda & Prazos</h2>
              <p className="text-xs text-muted-foreground">
                Reuniões pré-embarque, check-in 48h, documentos e vencimentos.
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={onDownloadCalendar}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
          >
            <Calendar className="size-4 text-primary" />
            <span>Exportar .ics</span>
          </Button>
        </div>

        {agendaEvents.length === 0 ? (
          <div className="p-6 rounded-xl bg-muted/30 text-center text-xs text-muted-foreground">
            Nenhum evento agendado pela agência até o momento.
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {agendaEvents.map((ev) => {
              const Icon = categoryIcon(ev.category);
              return (
                <div
                  key={ev.id}
                  className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="size-9 rounded-xl bg-muted flex items-center justify-center shrink-0">
                      <Icon className="size-4 text-primary" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-bold text-foreground break-words">{ev.title}</p>
                      <p className="text-muted-foreground break-words">{ev.subtitle}</p>
                      <p className="text-2xs font-mono text-primary font-semibold tabular-nums">
                        {ev.dateLabel}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {ev.category === "reuniao" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => downloadSingleAgendaEventIcs(ev)}
                        className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1 cursor-pointer"
                      >
                        <Calendar className="size-3.5 text-primary" />
                        <span>.ics</span>
                      </Button>
                    )}
                    {ev.href && (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 shrink-0"
                      >
                        <a href={ev.href} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="size-3.5" />
                          <span>{ev.ctaLabel || "Abrir"}</span>
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. EMBARQUE EM TEMPO REAL, DOCUMENTOS/OCR, VISTOS & MALA INTELIGENTE */}
      <TravelerBoardingAndPackingTab
        trip={props.trip}
        agencyName={props.agencyName}
        emergencyPhone24h={props.emergencyPhone24h}
        destination={props.destination}
        reservationCode={props.reservationCode}
        travelStartBr={props.travelStartBr}
        travelEndBr={props.travelEndBr}
        travelScope={props.travelScope}
        passengers={props.passengers}
        flights={props.flights}
        hotelName={props.hotelName}
        hotelAddress={props.hotelAddress}
        mealPlan={props.mealPlan}
        voucherUrl={props.voucherUrl}
        officialDocuments={props.officialDocuments}
        boardingStage={props.boardingStage}
        boardingChecklist={props.boardingChecklist}
        visas={props.visas}
        procedures={props.procedures}
        uploadingProcId={props.uploadingProcId}
        hideVisas={props.hideVisas}
        onToggleChecklistItem={props.onToggleChecklistItem}
        onUploadProcedureFile={props.onUploadProcedureFile}
      />
    </div>
  );
}
