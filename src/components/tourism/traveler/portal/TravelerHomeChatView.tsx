import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  CreditCard,
  FileText,
  Hotel,
  LifeBuoy,
  Lock,
  Map as MapIcon,
  Mic,
  MicOff,
  MoreHorizontal,
  Plane,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { TravelGenuiArtifactRenderer } from "@/components/chat/visual-blocks/TravelGenuiBlocks";
import type { CopilotMessageItem } from "@/components/tourism/traveler/portal/TravelerCommunityAndCopilotTabs";
import type {
  NormalizedPortalFlight,
  NormalizedPortalHotel,
  PortalTabKey,
  TripCountdownInfo,
  TripTravelScope,
} from "@/lib/tourism/traveler-portal-normalization";
import { parseDateOnlyParts } from "@/lib/datetime";

interface TravelerHomeChatViewProps {
  trip: any;
  destination: string;
  agencyName: string;
  agencyLogoUrl: string | null;
  coverUrl: string | null;
  reservationCode: string;
  statusBadge: { label: string; tone: "success" | "info" | "warning" | "neutral" };
  travelStartBr: string;
  travelEndBr: string;
  nightsCount: number | null;
  passengersCount: number;
  travelScope: TripTravelScope;
  countdown: TripCountdownInfo;
  flights: NormalizedPortalFlight[];
  primaryHotel: NormalizedPortalHotel | null;
  pendingTasksCount: number;
  pendingProceduresCount: number;
  releasedVouchersCount: number;
  pendingVouchersCount: number;
  primaryVoucherHref: string | null;
  meetingsCount: number;
  unreadSupportCount: number;
  copilotMessages: CopilotMessageItem[];
  copilotInput: string;
  isAskingCopilot: boolean;
  onCopilotInputChange: (val: string) => void;
  onAskCopilot: (question?: string, inputMode?: "text" | "audio" | "shortcut") => void;
  onNavigateTab: (tab: PortalTabKey) => void;
  onOpenSupportModal: () => void;
  onDownloadCalendar: () => void;
  showFinancial: boolean;
  showItinerary: boolean;
  showSupport: boolean;
  showMemories: boolean;
  showVouchers: boolean;
  showPreBoarding: boolean;
}

const QUICK_AI_CHIPS = [
  "Qual minha franquia de bagagem?",
  "Quais documentos preciso para embarcar?",
  "Regras de cancelamento e ANAC 400",
  "Monte um roteiro visual com mapa",
  "Resumo dos meus voos e hotel",
];

function useLiveTripTimer(startValue: string | null | undefined, endValue: string | null | undefined) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  return useMemo(() => {
    const startParts = parseDateOnlyParts(startValue);
    if (!startParts) return null;
    const startTarget = new Date(startParts.year, startParts.month - 1, startParts.day, 0, 0, 0).getTime();
    const diffMs = startTarget - nowMs;

    if (diffMs > 0) {
      const totalMinutes = Math.floor(diffMs / 60_000);
      const days = Math.floor(totalMinutes / (60 * 24));
      const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
      const minutes = totalMinutes % 60;
      return { mode: "upcoming" as const, days, hours, minutes };
    }

    const endParts = parseDateOnlyParts(endValue);
    if (endParts) {
      const endTarget = new Date(endParts.year, endParts.month - 1, endParts.day, 23, 59, 59).getTime();
      if (nowMs <= endTarget) {
        const dayIndex = Math.max(1, Math.floor((nowMs - startTarget) / 86_400_000) + 1);
        const totalDays = Math.max(dayIndex, Math.floor((endTarget - startTarget) / 86_400_000) + 1);
        return { mode: "ongoing" as const, dayIndex, totalDays };
      }
      return { mode: "completed" as const };
    }

    return { mode: "today" as const };
  }, [startValue, endValue, nowMs]);
}

export function TravelerHomeChatView({
  trip,
  destination,
  agencyName,
  agencyLogoUrl,
  coverUrl,
  reservationCode,
  statusBadge,
  travelStartBr,
  travelEndBr,
  nightsCount,
  passengersCount,
  travelScope,
  countdown,
  flights,
  primaryHotel,
  pendingTasksCount,
  pendingProceduresCount,
  releasedVouchersCount,
  pendingVouchersCount,
  primaryVoucherHref,
  meetingsCount,
  unreadSupportCount,
  copilotMessages,
  copilotInput,
  isAskingCopilot,
  onCopilotInputChange,
  onAskCopilot,
  onNavigateTab,
  onOpenSupportModal,
  onDownloadCalendar,
  showFinancial,
  showItinerary,
  showSupport,
  showMemories,
  showVouchers,
  showPreBoarding,
}: TravelerHomeChatViewProps) {
  const liveTimer = useLiveTripTimer(trip?.travel_start_date, trip?.travel_end_date);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [shortcutsMenuOpen, setShortcutsMenuOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const recognitionRef = useRef<any>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [copilotMessages.length, isAskingCopilot]);

  const handleCopilotAction = (actionKey: string) => {
    setOverlayOpen(false);
    if (actionKey === "view_flights" || actionKey === "open_hotel_map") return onNavigateTab("infos");
    if (actionKey === "download_voucher") return onNavigateTab("vouchers");
    if (actionKey === "download_contract") return onNavigateTab("mais");
    if (actionKey === "view_itinerary") return onNavigateTab("roteiro");
    if (actionKey === "open_checkin") return onNavigateTab("etapas");
    if (actionKey === "contact_agency" || actionKey === "call_emergency") return onNavigateTab("emergencia");
    onNavigateTab("infos");
  };

  const lastAssistantMessage = useMemo(() => {
    for (let i = copilotMessages.length - 1; i >= 0; i--) {
      if (copilotMessages[i].role === "assistant") return copilotMessages[i];
    }
    return null;
  }, [copilotMessages]);

  const handleSubmitAsk = (q?: string, mode: "text" | "audio" | "shortcut" = "text") => {
    const clean = (q ?? copilotInput).trim();
    if (!clean || isAskingCopilot) return;
    setShortcutsMenuOpen(false);
    setOverlayOpen(true);
    onAskCopilot(q, mode);
  };

  const handleToggleVoice = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // noop
      }
      setIsListening(false);
      return;
    }

    const SpeechRecognitionCtor =
      typeof window !== "undefined"
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRecognitionCtor) {
      toast.info("Reconhecimento de voz não disponível neste navegador. Digite sua pergunta.");
      inputRef.current?.focus();
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = "pt-BR";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => setIsListening(true);
      recognition.onend = () => setIsListening(false);
      recognition.onerror = () => {
        setIsListening(false);
        toast.error("Não foi possível captar áudio. Tente novamente.");
      };
      recognition.onresult = (event: any) => {
        const transcript = String(event?.results?.[0]?.[0]?.transcript || "").trim();
        if (transcript) {
          onCopilotInputChange(transcript);
          handleSubmitAsk(transcript, "audio");
        }
      };
      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      toast.error("Não foi possível iniciar o microfone.");
    }
  };

  const upcomingCards = useMemo(() => {
    const cards: Array<{
      id: string;
      eyebrow: string;
      title: string;
      subtitle: string;
      meta: string;
      icon: typeof Plane;
      tab: PortalTabKey;
    }> = [];

    if (flights[0]) {
      const f = flights[0];
      cards.push({
        id: "next-flight",
        eyebrow: f.directionLabel || "Voo",
        title: `${f.originCode} → ${f.destinationCode}`,
        subtitle: `${f.airline} ${f.flightNumber}`.trim() || "Trecho confirmado",
        meta: [f.departureDateBr, f.departureTime].filter(Boolean).join(" · ") || "Horário no bilhete",
        icon: Plane,
        tab: "infos",
      });
    }
    if (primaryHotel) {
      cards.push({
        id: "primary-hotel",
        eyebrow: "Hospedagem",
        title: primaryHotel.name,
        subtitle: primaryHotel.mealPlan || primaryHotel.roomType || "Check-in confirmado",
        meta: `${primaryHotel.checkInBr} → ${primaryHotel.checkOutBr}`,
        icon: Hotel,
        tab: "infos",
      });
    }
    if (meetingsCount > 0) {
      cards.push({
        id: "meetings",
        eyebrow: "Agenda",
        title: `${meetingsCount} reunião(ões) agendada(s)`,
        subtitle: "Alinhamento e prazos da viagem",
        meta: "Ver agenda",
        icon: Calendar,
        tab: "etapas",
      });
    }
    if (pendingProceduresCount > 0) {
      cards.push({
        id: "pending-docs",
        eyebrow: "Ação pendente",
        title: `${pendingProceduresCount} documento(s) para enviar`,
        subtitle: "Documentação dos viajantes",
        meta: "Enviar agora",
        icon: ShieldCheck,
        tab: "etapas",
      });
    }
    return cards;
  }, [flights, primaryHotel, meetingsCount, pendingProceduresCount]);

  const noorShortcuts = useMemo(() => {
    const items: Array<{
      id: string;
      label: string;
      icon: typeof Compass;
      badge?: number;
      locked?: boolean;
      onClick: () => void;
    }> = [
      { id: "infos", label: "Infos", icon: FileText, onClick: () => onNavigateTab("infos") },
    ];
    if (showPreBoarding) {
      items.push({
        id: "etapas",
        label: "Etapas",
        icon: Calendar,
        badge: pendingTasksCount > 0 ? pendingTasksCount : undefined,
        onClick: () => onNavigateTab("etapas"),
      });
    }
    if (showItinerary) {
      items.push({
        id: "roteiro",
        label: "Roteiro",
        icon: MapIcon,
        onClick: () => onNavigateTab("roteiro"),
      });
    }
    if (showMemories) {
      items.push({
        id: "memorias",
        label: "Memórias",
        icon: Camera,
        onClick: () => onNavigateTab("memorias"),
      });
    }
    if (showVouchers) {
      items.push({
        id: "vouchers",
        label: "Voucher",
        icon: releasedVouchersCount > 0 ? Ticket : Lock,
        badge: releasedVouchersCount > 0 ? releasedVouchersCount : undefined,
        locked: releasedVouchersCount === 0 && pendingVouchersCount > 0,
        onClick: () => onNavigateTab("vouchers"),
      });
    }
    if (showFinancial) {
      items.push({
        id: "financeiro",
        label: "Financeiro",
        icon: CreditCard,
        onClick: () => onNavigateTab("financeiro"),
      });
    }
    if (showSupport) {
      items.push({
        id: "suporte",
        label: "Suporte",
        icon: LifeBuoy,
        badge: unreadSupportCount > 0 ? unreadSupportCount : undefined,
        onClick: () => onNavigateTab("emergencia"),
      });
    }
    items.push({
      id: "mais",
      label: "Mais",
      icon: MoreHorizontal,
      onClick: () => onNavigateTab("mais"),
    });
    return items;
  }, [
    showPreBoarding,
    showItinerary,
    showMemories,
    showVouchers,
    showFinancial,
    showSupport,
    pendingTasksCount,
    releasedVouchersCount,
    pendingVouchersCount,
    unreadSupportCount,
    onNavigateTab,
  ]);

  const statusToneClass =
    statusBadge.tone === "success"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
      : statusBadge.tone === "warning"
        ? "bg-warning/15 text-warning-strong border-warning/30"
        : "bg-muted text-foreground border-border";

  const countdownTheme: "classic" | "minimal" | "highlight" =
    trip?.portal_content?.countdown_theme === "minimal" ||
    trip?.portal_content?.countdown_theme === "highlight"
      ? trip.portal_content.countdown_theme
      : "classic";
  const countdownBoxClass =
    countdownTheme === "highlight"
      ? "grid grid-cols-3 gap-2 p-3 rounded-xl bg-primary/10 text-primary" /* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */
      : countdownTheme === "minimal"
        ? "grid grid-cols-3 gap-2 py-2 border-y border-border/60" /* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */
        : "grid grid-cols-3 gap-2 p-3 rounded-xl bg-muted/40"; /* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */

  const liveStatusBoxClass =
    countdownTheme === "highlight"
      ? "p-3 rounded-xl bg-primary/10 text-primary flex items-center justify-between gap-2 text-xs font-semibold"
      : countdownTheme === "minimal"
        ? "py-2 border-y border-border/60 text-foreground flex items-center justify-between gap-2 text-xs font-semibold"
        : "p-3 rounded-xl bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2 text-xs font-semibold";
  const liveMutedBoxClass =
    countdownTheme === "highlight"
      ? "p-3 rounded-xl bg-primary/10 text-primary flex items-center gap-2 text-xs font-semibold"
      : countdownTheme === "minimal"
        ? "py-2 border-y border-border/60 flex items-center gap-2 text-xs font-semibold text-foreground"
        : "p-3 rounded-xl bg-muted/40 flex items-center gap-2 text-xs font-semibold text-foreground";

  return (
    <div className="w-full pb-36 lg:pb-8 pb-safe lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
      <div className="space-y-5 lg:col-span-7">
      {/* 1. CAPA IMERSIVA + CRONÔMETRO REGRESSIVO */}
      <section className="rounded-2xl overflow-hidden bg-card border border-border">
        <div className="relative w-full aspect-video max-h-72 bg-muted overflow-hidden">
          {coverUrl && !coverFailed ? (
            <img
              src={coverUrl}
              alt={destination}
              className="size-full object-cover"
              loading="eager"
              onError={() => setCoverFailed(true)}
            />
          ) : (
            <div className="size-full flex items-center justify-center bg-muted text-muted-foreground">
              <Compass className="size-10 opacity-40" />
            </div>
          )}

          {/* Barra superior sobre a capa */}
          <div className="absolute inset-x-0 top-0 p-3 flex items-center justify-between gap-2 bg-overlay/40">
            <Button
              asChild
              variant="secondary"
              size="sm"
              className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
            >
              <Link to="/conta/viagens">
                <ArrowLeft className="size-4 shrink-0" />
                <span>Viagens</span>
              </Link>
            </Button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(reservationCode);
                  toast.success("Código copiado.");
                }}
                className="h-11 min-h-11 px-3 rounded-xl bg-background/90 text-foreground text-xs font-mono font-semibold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span>#{reservationCode}</span>
                <Copy className="size-3.5 text-muted-foreground" />
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {agencyLogoUrl && !logoFailed ? (
                <img
                  src={agencyLogoUrl}
                  alt={agencyName}
                  className="h-8 w-auto max-w-28 object-contain rounded-md shrink-0"
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Compass className="size-4" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground truncate">
                  {agencyName} · {travelScope === "international" ? "Internacional" : "Nacional"}
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground break-words">
                  {destination}
                </h1>
              </div>
            </div>

            <span className={`h-8 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1 shrink-0 ${statusToneClass}`}>
              <CheckCircle2 className="size-3.5 shrink-0" />
              <span>{statusBadge.label}</span>
            </span>
          </div>

          <p className="text-xs sm:text-sm text-muted-foreground tabular-nums">
            {travelStartBr}
            {travelEndBr && travelEndBr !== "A definir" ? ` → ${travelEndBr}` : ""}
            {nightsCount ? ` · ${nightsCount} noite(s)` : ""}
            {` · ${passengersCount} viajante(s)`}
          </p>

          {/* CRONÔMETRO DINÂMICO PERSONALIZADO */}
          {liveTimer?.mode === "upcoming" && (
            <div className={countdownBoxClass}>
              <div className="text-center space-y-1">
                <p className="text-2xl font-bold text-foreground tabular-nums leading-none">
                  {String(liveTimer.days).padStart(2, "0")}
                </p>
                <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Dias
                </p>
              </div>
              <div className="text-center space-y-1 border-x border-border/60">
                <p className="text-2xl font-bold text-foreground tabular-nums leading-none">
                  {String(liveTimer.hours).padStart(2, "0")}
                </p>
                <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Horas
                </p>
              </div>
              <div className="text-center space-y-1">
                <p className="text-2xl font-bold text-foreground tabular-nums leading-none">
                  {String(liveTimer.minutes).padStart(2, "0")}
                </p>
                <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Minutos
                </p>
              </div>
            </div>
          )}

          {liveTimer?.mode === "ongoing" && (
            <div className={liveStatusBoxClass}>
              <span className="inline-flex items-center gap-2">
                <Clock className="size-4 shrink-0" />
                <span>Viagem em andamento</span>
              </span>
              <Badge variant="secondary" className="tabular-nums">
                Dia {liveTimer.dayIndex} de {liveTimer.totalDays}
              </Badge>
            </div>
          )}

          {(!liveTimer || liveTimer.mode === "today" || liveTimer.mode === "completed") && (
            <div className={liveMutedBoxClass}>
              <Clock className="size-4 text-primary shrink-0" />
              <span>{countdown.label}</span>
            </div>
          )}

          {/* Ações rápidas principais */}
          <div className="flex flex-wrap items-center gap-2">
            {primaryVoucherHref ? (
              <Button asChild className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 cursor-pointer">
                <a href={primaryVoucherHref} target="_blank" rel="noopener noreferrer">
                  <Ticket className="size-4 shrink-0" />
                  <span>Abrir Voucher</span>
                </a>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => onNavigateTab("vouchers")}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
              >
                <Lock className="size-4 text-muted-foreground shrink-0" />
                <span>
                  {pendingVouchersCount > 0 ? "Voucher em conferência" : "Vouchers"}
                </span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={onDownloadCalendar}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
            >
              <Calendar className="size-4 text-primary shrink-0" />
              <span>Agenda (.ics)</span>
            </Button>

            {showSupport && (
              <Button
                type="button"
                variant="outline"
                onClick={onOpenSupportModal}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
              >
                <LifeBuoy className="size-4 text-warning-strong shrink-0" />
                <span>Plantão 24h</span>
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* 2. DOCK ESTILO NOOR (ATALHOS GRANDES DA VIAGEM) */}
      <section aria-label="Atalhos da viagem" className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Acesso Rápido
          </h2>
          {pendingTasksCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab("etapas")}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer h-11 min-h-11 px-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {pendingTasksCount} pendência(s)
            </button>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto snap-x no-scrollbar py-1"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          {noorShortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="snap-start shrink-0 w-24 min-h-20 p-3 rounded-2xl bg-card border border-border hover:bg-muted/60 active:scale-95 transition-colors flex flex-col items-center justify-center gap-2 relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {typeof item.badge === "number" && item.badge > 0 && (
                  <span className="absolute top-2 right-2 px-2 py-1 rounded-full bg-primary text-primary-foreground text-2xs font-bold tabular-nums">
                    {item.badge}
                  </span>
                )}
                <div className={`size-9 rounded-xl flex items-center justify-center ${item.locked ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>
                  <Icon className="size-5" />
                </div>
                <span className="text-xs font-semibold text-foreground whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. CARROSSEL "A SEGUIR" (VOLL STYLE) */}
      {upcomingCards.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground px-1">
            A seguir
          </h2>
          <div className="flex gap-3 overflow-x-auto snap-x no-scrollbar py-1"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
            {upcomingCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onNavigateTab(card.tab)}
                  className="snap-start shrink-0 w-64 p-4 rounded-2xl bg-card border border-border hover:bg-muted/40 text-left space-y-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <Icon className="size-3.5 text-primary shrink-0" />
                      <span>{card.eyebrow}</span>
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground shrink-0" />
                  </div>
                  <p className="text-sm font-bold text-foreground truncate">{card.title}</p>
                  <p className="text-xs text-muted-foreground truncate">{card.subtitle}</p>
                  <p className="text-xs font-mono font-semibold text-primary tabular-nums">{card.meta}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}
      </div>

      {/* 4. LINHA DO TEMPO & HISTÓRICO DO CONCIERGE IA (ANCORADO NA VIAGEM) */}
      <section className="space-y-3 mt-5 lg:mt-0 lg:col-span-5 lg:sticky lg:top-4">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary shrink-0" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Concierge da Viagem
            </h2>
          </div>
          <span className="text-2xs text-muted-foreground">
            Respostas exclusivas desta reserva
          </span>
        </div>

        {/* Chips rápidos */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar py-1"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          {QUICK_AI_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={isAskingCopilot}
              onClick={() => handleSubmitAsk(chip, "shortcut")}
              className="h-11 min-h-11 px-4 rounded-full bg-card border border-border hover:bg-muted text-xs font-semibold text-foreground whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Histórico contínuo da conversa dentro da Home */}
        <div className="space-y-3">
          {copilotMessages.map((msg, idx) => (
            <div
              key={idx}
              className={`p-4 rounded-2xl text-xs space-y-2 ${
                msg.role === "user"
                  ? "bg-primary text-primary-foreground ml-auto max-w-md"
                  : "bg-card border border-border text-foreground max-w-3xl"
              }`}
            >
              <div className="whitespace-pre-line leading-relaxed break-words">
                {msg.content}
              </div>
              {msg.artifact && Array.isArray(msg.artifact.blocks) && msg.artifact.blocks.length > 0 && (
                <div className="pt-2">
                  <TravelGenuiArtifactRenderer artifact={msg.artifact} />
                </div>
              )}
              {Array.isArray(msg.actions) && msg.actions.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {msg.actions.map((act, aIdx) => (
                    <button
                      key={`${act.actionKey}-${aIdx}`}
                      type="button"
                      onClick={() => handleCopilotAction(act.actionKey)}
                      className="h-11 min-h-11 px-3 rounded-xl bg-muted hover:bg-muted/80 text-xs font-semibold text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              )}
              {Array.isArray(msg.citations) && msg.citations.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {msg.citations.map((c, cIdx) => (
                    <Badge key={cIdx} variant="secondary" className="text-2xs">
                      {c}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          ))}
          {isAskingCopilot && (
            <div className="p-4 rounded-2xl bg-card border border-border text-xs text-muted-foreground animate-pulse motion-reduce:animate-none">
              Consultando os documentos reais da sua viagem...
            </div>
          )}
          <div ref={chatEndRef} />
        </div>
      </section>

      {/* 5. DOCK INFERIOR DE CHAT IA (ESTILO CHATGPT / CLAUDE / VOLL) */}
      <div className="fixed inset-x-0 bottom-0 z-30 lg:static lg:col-span-5 lg:col-start-8 lg:z-auto bg-background/95 backdrop-blur border-t lg:border lg:rounded-2xl border-border px-3 pt-2 pb-3 lg:p-2 pb-safe">
        <div className="max-w-3xl mx-auto space-y-2">
          {shortcutsMenuOpen && (
            <div className="p-2 rounded-2xl bg-card border border-border flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setShortcutsMenuOpen(false);
                  onNavigateTab("etapas");
                }}
                className="h-11 min-h-11 px-3 rounded-xl bg-muted/60 hover:bg-muted text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ShieldCheck className="size-4 text-primary" />
                <span>Documentação</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShortcutsMenuOpen(false);
                  onNavigateTab("roteiro");
                }}
                className="h-11 min-h-11 px-3 rounded-xl bg-muted/60 hover:bg-muted text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <MapIcon className="size-4 text-primary" />
                <span>Mapa & Roteiro</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShortcutsMenuOpen(false);
                  onNavigateTab("memorias");
                }}
                className="h-11 min-h-11 px-3 rounded-xl bg-muted/60 hover:bg-muted text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Camera className="size-4 text-primary" />
                <span>Postar Memória</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShortcutsMenuOpen(false);
                  onNavigateTab("mais");
                }}
                className="h-11 min-h-11 px-3 rounded-xl bg-muted/60 hover:bg-muted text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Users className="size-4 text-primary" />
                <span>Contratos & Regras</span>
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitAsk(undefined, "text");
            }}
            className="flex items-center gap-2 bg-card border border-border rounded-2xl p-1"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setShortcutsMenuOpen((prev) => !prev)}
              aria-label="Abrir atalhos rápidos"
              className="size-11 min-h-11 min-w-11 rounded-xl shrink-0 cursor-pointer"
            >
              {shortcutsMenuOpen ? <X className="size-5" /> : <Plus className="size-5" />}
            </Button>

            <input
              ref={inputRef}
              value={copilotInput}
              onChange={(e) => onCopilotInputChange(e.target.value)}
              placeholder={`Pergunte sobre ${destination}...`}
              aria-label="Perguntar ao concierge da viagem"
              className="flex-1 min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none h-11 px-1"
            />

            <Button
              type="button"
              variant={isListening ? "destructive" : "ghost"}
              size="icon"
              onClick={handleToggleVoice}
              aria-label={isListening ? "Parar gravação de voz" : "Perguntar por voz"}
              className="size-11 min-h-11 min-w-11 rounded-xl shrink-0 cursor-pointer"
            >
              {isListening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
            </Button>

            <Button
              type="submit"
              size="icon"
              disabled={isAskingCopilot || !copilotInput.trim()}
              aria-label="Enviar pergunta"
              className="size-11 min-h-11 min-w-11 rounded-xl shrink-0 cursor-pointer"
            >
              <Send className="size-4" />
            </Button>
          </form>
        </div>
      </div>

      {/* 6. OVERLAY VISUAL DA RESPOSTA DO CHAT (Z-50 SOBRE A TELA) */}
      {overlayOpen && (
        <div
          className="fixed inset-0 z-50 bg-overlay flex items-end sm:items-center justify-center p-0 sm:p-4 pt-safe-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Resposta do Concierge"
        >
          <div className="bg-card text-foreground w-full sm:max-w-2xl max-h-dvh rounded-t-3xl sm:rounded-3xl border border-border flex flex-col overflow-hidden pb-safe">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="size-4 text-primary shrink-0" />
                <h3 className="text-sm font-bold truncate">Concierge · {destination}</h3>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setOverlayOpen(false)}
                aria-label="Fechar resposta"
                className="size-11 min-h-11 min-w-11 rounded-xl cursor-pointer"
              >
                <X className="size-5" />
              </Button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {isAskingCopilot ? (
                <div className="p-4 rounded-2xl bg-muted/40 text-xs text-muted-foreground">
                  Consultando os documentos reais da sua viagem...
                </div>
              ) : lastAssistantMessage ? (
                <div className="space-y-3 text-sm">
                  <div className="whitespace-pre-line leading-relaxed break-words">
                    {lastAssistantMessage.content}
                  </div>
                  {lastAssistantMessage.artifact &&
                    Array.isArray(lastAssistantMessage.artifact.blocks) &&
                    lastAssistantMessage.artifact.blocks.length > 0 && (
                      <TravelGenuiArtifactRenderer artifact={lastAssistantMessage.artifact} />
                    )}
                  {Array.isArray(lastAssistantMessage.citations) &&
                    lastAssistantMessage.citations.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-border/60">
                        {lastAssistantMessage.citations.map((c, idx) => (
                          <Badge key={idx} variant="secondary" className="text-2xs">
                            {c}
                          </Badge>
                        ))}
                      </div>
                    )}
                </div>
              ) : null}
            </div>

            <div className="p-4 border-t border-border flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOverlayOpen(false)}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Ver histórico completo
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
