import React, { useMemo } from 'react';
import { MessageSquare, Clock, MapPin, Calendar, Users, CheckCircle2, ChevronRight, ChevronLeft, UserCheck, MoreVertical, Edit3, FileText, Plane, Trash2, AlertTriangle, Paperclip, ShieldCheck, Bell, Tag, EyeOff, PawPrint, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { formatMoney } from '@/lib/money';
import { formatDateOnlyBr, formatCompactDateTime } from '@/lib/datetime';
import { computeLeadVitality } from '@/lib/conversation-vitality';
import { cn } from '@/lib/utils';
import {
  sanitizeKanbanLeadDestination,
  sanitizeKanbanLeadTitle,
  sanitizeKanbanPeriodLabel,
} from '@/lib/travel/lead-display-sanitizer';
import { formatTravelPetsSummary, normalizeTravelPetsList } from '@/lib/tourism/pets';
import { KanbanCardIconBadge } from '@/components/tasks/task-card-cover-picker';
import {
  resolveCardCoverPresentation,
} from '@/lib/tasks/card-appearance';

export interface LeadCardProps {
  lead: any;
  currentStageId?: string;
  isStageLocked?: boolean;
  isReviewStage?: boolean;
  stages?: Array<{ id: string; title: string }>;
  team?: Array<{ profile_id?: string; id?: string; name?: string; full_name?: string }>;
  onOpenDetails?: (lead: any) => void;
  onGenerateProposal?: (lead: any) => void;
  onCalculateCommission?: (lead: any) => void;
  onOpenFlightGrid?: (lead: any) => void;
  onStageChange?: (leadId: string, newStage: string) => void;
  onPromote?: (leadId: string) => void;
  onIgnoreLead?: (lead: any, scope?: "ignored" | "internal_team" | "supplier") => void;
  onDelete?: (leadId: string) => void;
  prevStageId?: string | null;
  nextStageId?: string | null;
}

const INTEREST_TYPE_LABELS: Record<string, string> = {
  package_flight: 'Pacote Aéreo',
  hotel: 'Hospedagem',
  package_ground: 'Terrestre',
  flights: 'Passagens',
  cruise: 'Cruzeiro',
  visa: 'Visto & Doc',
  corporate: 'Corporativo',
  other: 'Personalizado',
};

export function LeadCard({
  lead,
  currentStageId,
  stages = [],
  team = [],
  onOpenDetails,
  onGenerateProposal,
  onCalculateCommission,
  onOpenFlightGrid,
  onStageChange,
  onPromote,
  onIgnoreLead,
  onDelete,
  prevStageId,
  nextStageId,
}: LeadCardProps) {
  const displayFullName = useMemo(
    () => sanitizeKanbanLeadTitle(lead?.full_name, lead?.phone),
    [lead?.full_name, lead?.phone],
  );

  const displayDestination = useMemo(
    () => sanitizeKanbanLeadDestination(lead?.destination, lead?.destination_tags || lead?.custom_fields?.destination_tags),
    [lead?.destination, lead?.destination_tags, lead?.custom_fields?.destination_tags],
  );

  const initials = useMemo(() => {
    if (!displayFullName) return 'L';
    return displayFullName
      .split(' ')
      .map((n: string) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }, [displayFullName]);

  // Tempo de permanência na etapa calculado com base em updated_at ou created_at
  const stageTimer = useMemo(() => {
    const refDate = lead.updated_at || lead.created_at;
    if (!refDate) return 'há 1h';
    const diffMs = Math.max(0, Date.now() - new Date(refDate).getTime());
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    if (diffHours < 1) return 'agora';
    if (diffHours < 24) return `há ${diffHours}h`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d`;
  }, [lead.updated_at, lead.created_at]);

  // Vitalidade real do lead (separa "Cliente aguardando nossa equipe" vs "Lead esfriando / sem retorno" e ignora etapas fechadas)
  const staleness = useMemo(() => {
    const v = computeLeadVitality({
      status: lead.status,
      pipeline_stage: lead.pipeline_stage,
      staleness_status: lead.staleness_status,
      last_contacted_at: lead.last_contacted_at,
      follow_up_at: lead.follow_up_at,
      created_at: lead.created_at,
      updated_at: lead.updated_at,
      custom_fields: lead.custom_fields,
    });
    return {
      days: v.daysInactive,
      isStale: v.isStale,
      isCold: v.isCold,
      label: v.label,
      tone: v.tone,
    };
  }, [lead.status, lead.pipeline_stage, lead.staleness_status, lead.last_contacted_at, lead.follow_up_at, lead.created_at, lead.updated_at, lead.custom_fields]);

  // Pax & room formatting (preserving exact per-room distribution & child ages)
  const paxBreakdown = useMemo(() => {
    const rooms =
      Array.isArray(lead.room_occupancies) && lead.room_occupancies.length > 0
        ? lead.room_occupancies
        : Array.isArray(lead.custom_fields?.rooms_distribution) &&
            lead.custom_fields.rooms_distribution.length > 0
          ? lead.custom_fields.rooms_distribution
          : Array.isArray(lead.custom_fields?.room_occupancies) &&
              lead.custom_fields.room_occupancies.length > 0
            ? lead.custom_fields.room_occupancies
            : [];
    const adults =
      rooms.length > 0
        ? rooms.reduce((s: number, r: any) => s + Math.max(1, Number(r?.adults ?? r?.adultsCount ?? 1)), 0)
        : Number(lead.pax_adults || 1);
    const roomChildAges: number[] = rooms.flatMap((r: any) =>
      Array.isArray(r?.childrenAges) ? r.childrenAges.map(Number) : [],
    );
    const childAges: number[] =
      roomChildAges.length > 0
        ? roomChildAges
        : Array.isArray(lead.children_ages) && lead.children_ages.length > 0
          ? lead.children_ages.map(Number)
          : Array.isArray(lead.pax_ages) && lead.pax_ages.length > 0
            ? lead.pax_ages.map(Number)
            : [];
    const children = Math.max(Number(lead.pax_children || 0), childAges.length);
    const infants = Number(lead.pax_infants || 0);
    const total = adults + children + (childAges.length === 0 ? infants : 0);
    const isGroup = total >= 10 || Boolean(lead.custom_fields?.is_group_excursion);
    const parts: string[] = [];
    if (rooms.length > 0) parts.push(`${rooms.length} ${rooms.length === 1 ? "qto" : "qtos"}`);
    if (adults > 0) parts.push(`${adults} adt`);
    if (children > 0) {
      parts.push(childAges.length > 0 ? `${children} cri (${childAges.join(", ")}a)` : `${children} cri`);
    }
    if (infants > 0 && childAges.length === 0) parts.push(`${infants} inf`);
    if (isGroup) parts.push("Grupo");
    return {
      total: parts.length > 0 ? parts.join(" · ") : `${total} Pax`,
      detail: parts.join(", "),
      isGroup,
    };
  }, [lead.pax_adults, lead.pax_children, lead.pax_infants, lead.children_ages, lead.pax_ages, lead.room_occupancies, lead.custom_fields]);

  // Travel dates formatting (civil date-only, sem shift -1 dia em UTC-3)
  const travelPeriod = useMemo(() => {
    const cleanPeriod = sanitizeKanbanPeriodLabel(lead.interest_period);
    if (cleanPeriod) return cleanPeriod;
    if (!lead.travel_start) return null;
    const start = formatDateOnlyBr(lead.travel_start, { shortMonth: true });
    if (!lead.travel_end) return start;
    const end = formatDateOnlyBr(lead.travel_end, { shortMonth: true });
    return `${start} a ${end}`;
  }, [lead.interest_period, lead.travel_start, lead.travel_end]);

  // Checklist completion
  const checklistStats = useMemo(() => {
    const items = Array.isArray(lead.checklist) ? lead.checklist : [];
    const total = items.length;
    const done = items.filter((i: any) => i.done).length;
    return { total, done };
  }, [lead.checklist]);

  // Contadores de comentários/notas e anexos/passageiros
  const counters = useMemo(() => {
    const notesCount = lead.notes || lead.message ? 1 : 0;
    const activitiesCount = Array.isArray(lead.activities) ? lead.activities.length : 0;
    const paxDocsCount = Array.isArray(lead.pax_list) ? lead.pax_list.length : 0;
    const attachmentsCount = Array.isArray(lead.attachments) ? lead.attachments.length : paxDocsCount;
    return {
      comments: notesCount + activitiesCount,
      attachments: attachmentsCount,
    };
  }, [lead.notes, lead.message, lead.activities, lead.pax_list, lead.attachments]);

  const categoryLabel = useMemo(() => {
    if (lead.interest_type && INTEREST_TYPE_LABELS[lead.interest_type]) {
      return INTEREST_TYPE_LABELS[lead.interest_type];
    }
    if (Array.isArray(lead.tags) && lead.tags.length > 0) {
      return String(lead.tags[0]).split(':')[0];
    }
    return 'Roteiro';
  }, [lead.interest_type, lead.tags]);

  const isLgpdActive = useMemo(() => {
    if (lead.lgpd_accepted === false) return false;
    return Boolean(
      lead.lgpd_accepted ||
      lead.is_consent_lgpd ||
      lead.custom_fields?.lgpd_accepted ||
      lead.source === 'whatsapp' ||
      lead.source === 'site' ||
      lead.phone
    );
  }, [lead]);

  const cleanPhone = (lead.phone || '').replace(/\D/g, '');
  const whatsappUrl = cleanPhone
    ? `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(
        `Olá ${displayFullName}, tudo bem? Sou da equipe comercial da agência de viagens. Gostaria de dar andamento à sua viagem ${
          displayDestination && displayDestination !== 'Destino a definir' ? `para ${displayDestination}` : ''
        }.`
      )}`
    : null;

  const assignedMember = team.find((m) => (m.profile_id || m.id) === lead.assigned_to);
  const assignedInitials = useMemo(() => {
    const name = assignedMember?.full_name || assignedMember?.name || '';
    if (!name) return initials;
    return name
      .split(' ')
      .map((n: string) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }, [assignedMember, initials]);

  const temperatureMeta = useMemo(() => {
    const rawTemp = String(lead.temperature || lead.custom_fields?.temperature || '').toLowerCase();
    if (rawTemp === 'hot' || rawTemp === 'quente' || ((lead.estimated_value_cents || 0) >= 1200000 && !staleness.isCold)) {
      return {
        label: 'Quente',
        dotColor: 'bg-destructive',
      };
    }
    if (rawTemp === 'cold' || rawTemp === 'frio' || staleness.isCold) {
      return {
        label: 'Frio',
        dotColor: 'bg-info',
      };
    }
    return {
      label: 'Morno',
      dotColor: 'bg-warning',
    };
  }, [lead.temperature, lead.custom_fields, lead.estimated_value_cents, staleness.isCold]);

  const leadTags = useMemo(() => {
    const raw = Array.isArray(lead.tags)
      ? lead.tags
      : Array.isArray(lead.custom_fields?.tags)
        ? lead.custom_fields.tags
        : [];
    return raw.filter((t: any) => typeof t === "string" && t.trim().length > 0);
  }, [lead.tags, lead.custom_fields?.tags]);

  const reminderMeta = useMemo(() => {
    const dueStr = lead.follow_up_at || lead.custom_fields?.next_followup_at;
    if (!dueStr) return null;
    const dueTime = new Date(dueStr).getTime();
    if (isNaN(dueTime)) return null;
    const isOverdue = dueTime < Date.now();
    const isToday = new Date(dueStr).toDateString() === new Date().toDateString();
    return {
      dueStr,
      isOverdue,
      isToday,
      label: formatCompactDateTime(dueStr),
    };
  }, [lead.follow_up_at, lead.custom_fields?.next_followup_at]);

  const isBonitoOrNoronha = useMemo(() => {
    const d = String(lead.destination || "").toLowerCase();
    if (d.includes("bonito")) return "Bonito (Voucher Único)";
    if (d.includes("noronha")) return "Noronha (Taxa TPA)";
    return null;
  }, [lead.destination]);

  const leadSearchProfile = useMemo(() => {
    const cf = lead.custom_fields && typeof lead.custom_fields === "object" ? lead.custom_fields : {};
    const originCity = String(
      lead.origin_city || cf.origin_city || cf.departure_city || cf.cidade_origem || "",
    ).trim();
    const budgetCents = Number(lead.budget_max_cents || cf.budget_max_cents || 0);
    const budgetText = String(lead.budget_text || cf.budget || cf.orcamento || "").trim();
    const hotelPref = String(
      lead.hotel_category || cf.hotel_category || cf.hotel_preference || cf.categoria_hotel || "",
    ).trim();
    const boardBasis = String(
      lead.board_basis || cf.board_basis || cf.regime_alimentacao || "",
    ).trim();
    const occasion = String(
      lead.travel_reason || cf.occasion || cf.travel_reason || cf.motivo_viagem || "",
    ).trim();
    const rawNeed = String(
      cf.need_summary || cf.search_summary || lead.message || lead.notes || "",
    )
      .replace(/\s+/g, " ")
      .trim();
    const sourceLabel = String(lead.source || cf.channel || "").trim();
    return {
      originCity: originCity || null,
      budgetDisplay: budgetCents > 0 ? `Até ${formatMoney(budgetCents)}` : budgetText || null,
      hotelPref: hotelPref || null,
      boardBasis: boardBasis || null,
      occasion: occasion || null,
      needSummary: rawNeed || null,
      sourceLabel: sourceLabel || null,
    };
  }, [lead]);

  const cp = useMemo(
    () => resolveCardCoverPresentation(lead.card_cover || lead.custom_fields?.card_cover),
    [lead.card_cover, lead.custom_fields?.card_cover],
  );
  const {
    cover: resolvedCover,
    preset: coverPreset,
    animClass: coverAnimClass,
    barStyle: coverBarStyle,
    fullStyle: coverFullStyle,
    stripeStyle: coverStripeStyle,
    hasCustomBar,
    isFullColor: isFullColorCover,
    isStripe: isStripeCover,
  } = cp;

  const assigneeIdsList = useMemo(() => {
    const rawIds: string[] = [];
    if (Array.isArray(lead.assignee_ids)) rawIds.push(...lead.assignee_ids);
    if (Array.isArray(lead.custom_fields?.assignee_ids)) rawIds.push(...lead.custom_fields.assignee_ids);
    if (lead.assigned_to) rawIds.push(lead.assigned_to);
    return Array.from(new Set(rawIds.filter(Boolean)));
  }, [lead.assignee_ids, lead.custom_fields?.assignee_ids, lead.assigned_to]);

  const multiAssignedMembers = useMemo(() => {
    if (assigneeIdsList.length === 0) return [];
    return assigneeIdsList
      .map((id) => team.find((m) => (m.profile_id || m.id) === id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));
  }, [assigneeIdsList, team]);

  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/waesy-kanban-id', String(lead.id));
        e.dataTransfer.setData('text/plain', String(lead.id));
        e.dataTransfer.effectAllowed = 'move';
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenDetails?.(lead);
        }
      }}
      onClick={() => onOpenDetails?.(lead)}
      style={
        isFullColorCover && coverFullStyle
          ? (coverFullStyle as React.CSSProperties)
          : isStripeCover && coverStripeStyle
            ? (coverStripeStyle as React.CSSProperties)
            : undefined
      }
      className={cn(
        "rounded-2xl border transition-colors duration-150 text-xs group cursor-grab active:cursor-grabbing relative select-none overflow-hidden min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isStripeCover && "border-l-4",
        isStripeCover && (coverStripeStyle ? "waesy-dyn-stripe-left" : coverPreset?.fullBorderClass),
        isFullColorCover
          ? coverFullStyle
            ? "waesy-dyn-bg border-border/70"
            : coverPreset
              ? cn(coverPreset.fullCardClass, coverPreset.fullBorderClass)
              : "bg-card border-border/60"
          : "bg-card border-border/60 hover:border-border",
        isFullColorCover && resolvedCover?.kind !== 'image' && coverAnimClass,
      )}
    >
      {resolvedCover && resolvedCover.kind === 'image' && resolvedCover.imageUrl && (
        <div
          className={cn(
            "relative w-full bg-muted overflow-hidden border-b border-border/40",
            cp.heightClass,
          )}
        >
          <img
            src={resolvedCover.imageUrl}
            alt={displayFullName}
            loading="lazy"
            className={cn(
              "w-full h-full object-cover",
              cp.objectPositionClass,
            )}
          />
          {(hasCustomBar || (resolvedCover.colorToken && resolvedCover.colorToken !== 'none' && coverPreset)) && (
            <div
              style={coverBarStyle as React.CSSProperties | undefined}
              className={cn(
                "absolute inset-x-0 bottom-0 h-1.5",
                hasCustomBar ? "waesy-dyn-bg" : coverPreset?.headerBarClass,
                coverAnimClass,
              )}
            />
          )}
          {(resolvedCover.iconToken || resolvedCover.iconImageUrl) && (
            <div className="absolute left-2.5 bottom-2.5">
              <KanbanCardIconBadge
                iconToken={resolvedCover.iconToken}
                iconImageUrl={resolvedCover.iconImageUrl}
                label={resolvedCover.iconLabel}
              />
            </div>
          )}
        </div>
      )}
      {resolvedCover &&
        resolvedCover.mode === 'header' &&
        resolvedCover.kind === 'color' &&
        (hasCustomBar || (resolvedCover.colorToken !== 'none' && coverPreset)) && (
          <div
            style={coverBarStyle as React.CSSProperties | undefined}
            className={cn(
              "h-2 w-full",
              hasCustomBar ? "waesy-dyn-bg" : coverPreset?.headerBarClass,
              coverAnimClass,
            )}
          />
        )}
      <div className="p-4 space-y-3">
      {/* Topo do Card: Nome em Destaque + WhatsApp 1-Clique + Menu Contextual */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="font-bold text-sm text-foreground tracking-tight leading-snug break-words line-clamp-2 group-hover:text-primary transition-colors">
            {displayFullName}
          </h4>
          {lead.phone && (
            <p className="text-2xs text-muted-foreground font-mono tabular-nums mt-1">
              {lead.phone}
            </p>
          )}
        </div>

        {/* Ações Rápidas de Topo */}
        <div /* design-lint-ignore DL-15 reason:"Conteiner nao interativo; onClick apenas isola propagacao de evento" expiry:"2027-12-31" */ className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              /* design-lint-ignore DL-14 reason:"Gatilho compacto em card denso de Kanban; card inteiro ja possui area tatil ampla" expiry:"2027-12-31" */
              className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 rounded-lg border border-transparent hover:border-border/70 flex items-center justify-center text-muted-foreground hover:text-success hover:bg-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title="Iniciar conversa no WhatsApp"
            >
              <MessageSquare className="size-3.5" />
            </a>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="iconSm"
                /* design-lint-ignore DL-14 reason:"Menu contextual secundario dentro de card denso de Kanban" expiry:"2027-12-31" */
                className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 rounded-lg border border-transparent hover:border-border/70 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MoreVertical className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="text-xs w-52 p-2 rounded-xl">
              <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */ onClick={() => onOpenDetails?.(lead)} className="cursor-pointer font-medium">
                <Edit3 className="size-3.5 mr-2" />
                Abrir Perfil do Cliente
              </DropdownMenuItem>
              {onGenerateProposal && (
                <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */ onClick={() => onGenerateProposal(lead)} className="cursor-pointer font-medium text-primary">
                  <FileText className="size-3.5 mr-2" />
                  Gerar Proposta Visual
                </DropdownMenuItem>
              )}
              {onOpenFlightGrid && (
                <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */ onClick={() => onOpenFlightGrid(lead)} className="cursor-pointer font-medium text-sky-500">
                  <Plane className="size-3.5 mr-2" />
                  Malha Aérea e Voos
                </DropdownMenuItem>
              )}

              {stages.length > 0 && onStageChange && (
                <>
                  <DropdownMenuSeparator />
                  <div className="px-2 py-1 text-2xs font-bold text-muted-foreground uppercase font-mono">
                    Mover para Estágio:
                  </div>
                  {stages
                    .filter((s) => s.id !== currentStageId)
                    .map((s) => (
                      <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                        key={s.id}
                        onClick={() => onStageChange(lead.id, s.id)}
                        className="cursor-pointer text-2xs"
                      >
                        → {s.title}
                      </DropdownMenuItem>
                    ))}
                </>
              )}

              {onPromote && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                    onClick={() => onPromote(lead.id)}
                    className="text-emerald-600 font-bold cursor-pointer"
                  >
                    <UserCheck className="size-3.5 mr-2" />
                    Converter em Cliente
                  </DropdownMenuItem>
                </>
              )}

              {onIgnoreLead && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                    onClick={() => onIgnoreLead(lead, "ignored")}
                    className="text-muted-foreground hover:text-foreground font-medium cursor-pointer"
                  >
                    <EyeOff className="size-4 mr-2" />
                    Ignorar no Funil (Não é Lead)
                  </DropdownMenuItem>
                  <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                    onClick={() => onIgnoreLead(lead, "internal_team")}
                    className="text-muted-foreground hover:text-foreground font-medium cursor-pointer"
                  >
                    <Users className="size-4 mr-2" />
                    Marcar como Equipe / Interno
                  </DropdownMenuItem>
                </>
              )}

              {onDelete && (
                <DropdownMenuItem /* design-lint-ignore DL-15 reason:"Primitivo Radix com foco por teclado nativo e indicador visual focus:bg-accent no componente base" expiry:"2027-12-31" */
                  onClick={() => onDelete(lead.id)}
                  className="text-rose-600 font-medium cursor-pointer"
                >
                  <Trash2 className="size-3.5 mr-2" />
                  Excluir Lead
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Corpo Estruturado: Roteiro, Datas, Preferências de Busca e Valores Financeiros */}
      <div className="space-y-2">
        <div className="space-y-1 text-xs">
          <div className="flex items-start gap-2 text-foreground font-semibold">
            <MapPin className="size-3.5 text-primary shrink-0 mt-1" />
            <span className="line-clamp-2 text-anti-truncate">
              {leadSearchProfile.originCity ? `${leadSearchProfile.originCity} → ${displayDestination}` : displayDestination}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-2xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Users className="size-3 text-muted-foreground shrink-0" />
              <span>{paxBreakdown.total}</span>
            </span>
            {travelPeriod && (
              <span className="inline-flex items-center gap-1 min-w-0">
                <Calendar className="size-3 text-muted-foreground shrink-0" />
                <span className="line-clamp-1">{travelPeriod}</span>
              </span>
            )}
            {(() => {
              const cardPets = normalizeTravelPetsList(lead.custom_fields?.pets);
              if (cardPets.length === 0) return null;
              const assigneeIdsList = useMemo(() => {
    const rawIds: string[] = [];
    if (Array.isArray(lead.assignee_ids)) rawIds.push(...lead.assignee_ids);
    if (Array.isArray(lead.custom_fields?.assignee_ids)) rawIds.push(...lead.custom_fields.assignee_ids);
    if (lead.assigned_to) rawIds.push(lead.assigned_to);
    return Array.from(new Set(rawIds.filter(Boolean)));
  }, [lead.assignee_ids, lead.custom_fields?.assignee_ids, lead.assigned_to]);

  const multiAssignedMembers = useMemo(() => {
    if (assigneeIdsList.length === 0) return [];
    return assigneeIdsList
      .map((id) => team.find((m) => (m.profile_id || m.id) === id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));
  }, [assigneeIdsList, team]);

  return (
                <span className="inline-flex items-center gap-1 text-primary font-medium shrink-0">
                  <PawPrint className="size-3 shrink-0" />
                  <span>{formatTravelPetsSummary(cardPets)}</span>
                </span>
              );
            })()}
          </div>
        </div>

        {(leadSearchProfile.budgetDisplay ||
          leadSearchProfile.hotelPref ||
          leadSearchProfile.boardBasis ||
          leadSearchProfile.occasion ||
          leadSearchProfile.needSummary) && (
          <div className="px-3 py-2 rounded-lg bg-muted/40 space-y-2 text-2xs">
            <div className="flex flex-wrap items-center gap-2">
              {leadSearchProfile.budgetDisplay && (
                <span className="font-semibold text-foreground bg-background px-2 py-1 rounded">
                  {leadSearchProfile.budgetDisplay}
                </span>
              )}
              {leadSearchProfile.hotelPref && (
                <span className="text-muted-foreground bg-background px-2 py-1 rounded">
                  {leadSearchProfile.hotelPref}
                </span>
              )}
              {leadSearchProfile.boardBasis && (
                <span className="text-muted-foreground bg-background px-2 py-1 rounded">
                  {leadSearchProfile.boardBasis}
                </span>
              )}
              {leadSearchProfile.occasion && (
                <span className="text-primary font-medium bg-primary/10 px-2 py-1 rounded">
                  {leadSearchProfile.occasion}
                </span>
              )}
            </div>
            {leadSearchProfile.needSummary && (
              <p className="text-muted-foreground leading-snug line-clamp-2 break-words">
                {leadSearchProfile.needSummary}
              </p>
            )}
          </div>
        )}

        {/* Faixa Financeira: Valor Estimado da Venda em Tabular-Nums */}
        {lead.estimated_value_cents > 0 && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="font-mono tabular-nums font-bold text-sm text-foreground">
              {formatMoney(lead.estimated_value_cents)}
            </span>
          </div>
        )}

        {/* Tags Avançadas no Card do Kanban */}
        {leadTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pt-1">
            {leadTags.slice(0, 3).map((tag: string) => (
              <span
                key={tag}
                className="text-3xs font-semibold px-2 py-1 rounded-md bg-muted/60 border border-border/70 text-muted-foreground truncate max-w-28"
              >
                {tag}
              </span>
            ))}
            {leadTags.length > 3 && (
              <span className="text-3xs font-bold px-2 py-1 rounded-md bg-muted text-muted-foreground">
                +{leadTags.length - 3}
              </span>
            )}
          </div>
        )}

        {/* Avisos de Lembrete / Alarme de Follow-up */}
        {reminderMeta && (
          <div
            className={cn(
              "text-3xs font-mono font-bold px-2 py-1 rounded-md inline-flex items-center gap-2",
              reminderMeta.isOverdue
                ? "bg-destructive/10 text-destructive border border-destructive/30"
                : reminderMeta.isToday
                  ? "bg-warning/15 text-warning-strong border border-warning/30"
                  : "bg-muted text-muted-foreground border border-border/60",
            )}
          >
            <Bell className="size-3 shrink-0" />
            <span className="truncate">
              {reminderMeta.isOverdue ? "Atrasado: " : reminderMeta.isToday ? "Hoje: " : "Alarme: "}
              {reminderMeta.label}
            </span>
          </div>
        )}

        {/* Alerta de Destino Inteligente (Bonito, Noronha) */}
        {isBonitoOrNoronha && (
          <div className="pt-1">
            <span className="text-3xs font-bold px-2 py-1 rounded-md bg-warning/10 text-warning-strong border border-warning/30 inline-flex items-center gap-1">
              <MapPin className="size-3 shrink-0" />
              <span>{isBonitoOrNoronha}</span>
            </span>
          </div>
        )}
      </div>

      {/* Alerta de Vitalidade / Inatividade (nunca exibe em estágios finalizados) */}
      {staleness.label && (
        <div
          className={cn(
            'text-2xs font-medium inline-flex items-center gap-2',
            staleness.tone === 'danger'
              ? 'text-destructive'
              : 'text-warning-strong'
          )}
        >
          <AlertTriangle className="size-3 shrink-0" />
          <span>{staleness.label}</span>
        </div>
      )}
      {Boolean(lead.custom_fields?.proposal_status || lead.status === 'proposal' || lead.status === 'qualifying') && (
        <div className="flex items-center gap-2 flex-wrap">
          {lead.custom_fields?.proposal_status === 'sent' || lead.custom_fields?.accepted_proposal_id ? (
            <Badge variant="default" className="text-3xs px-2 py-1">Proposta Enviada</Badge>
          ) : lead.custom_fields?.proposal_status === 'draft' ? (
            <Badge variant="secondary" className="text-3xs px-2 py-1">Proposta em Rascunho</Badge>
          ) : (
            <Badge variant="outline" className="text-3xs px-2 py-1 border-warning/40 text-warning-strong">Sem Proposta</Badge>
          )}
        </div>
      )}

      {/* Rodapé Operacional: Status + Categoria + SLA + Avanço de Etapa */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border text-2xs">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="inline-flex items-center gap-2 text-2xs text-muted-foreground font-medium">
            <span className={cn('size-2 rounded-full shrink-0', temperatureMeta.dotColor)} />
            <span>{temperatureMeta.label}</span>
          </span>
          <span className="text-2xs text-muted-foreground">·</span>
          <span className="text-2xs text-muted-foreground line-clamp-2 text-anti-truncate font-medium">
            {categoryLabel}
          </span>
          <span className="text-2xs text-muted-foreground">·</span>
          <span className="inline-flex items-center gap-1 text-muted-foreground font-mono tabular-nums text-2xs">
            <Clock className="size-3 shrink-0" />
            <span>{stageTimer}</span>
          </span>
        </div>

        {/* Pilha de Múltiplos Responsáveis + Selos de Etapa + Botões de Avanço Rápido */}
        <div /* design-lint-ignore DL-15 reason:"Conteiner nao interativo; onClick apenas isola propagacao de evento" expiry:"2027-12-31" */ className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
          {isStageLocked && (
            <span title="Edição restrita nesta etapa" className="inline-flex items-center justify-center size-6 rounded-md bg-warning/15 text-warning-strong border border-warning/30">
              <Lock className="size-3" />
            </span>
          )}
          {isReviewStage && (
            <span title="Etapa de revisão" className="inline-flex items-center justify-center size-6 rounded-md bg-primary/10 text-primary border border-primary/25">
              <ShieldCheck className="size-3" />
            </span>
          )}
          {multiAssignedMembers.length > 1 ? (
            <div className="flex items-center -space-x-1" title={multiAssignedMembers.map((m) => m.full_name || m.name).join(", ")}>
              {multiAssignedMembers.slice(0, 3).map((m) => {
                const name = m.full_name || m.name || "E";
                return (
                  <Avatar key={m.profile_id || m.id} className="size-7 rounded-lg border border-background">
                    <AvatarFallback className="text-3xs font-bold rounded-lg bg-muted text-foreground">
                      {initials(name)}
                    </AvatarFallback>
                  </Avatar>
                );
              })}
              {multiAssignedMembers.length > 3 && (
                <span className="size-7 rounded-lg border border-background bg-muted text-muted-foreground text-3xs font-mono font-bold inline-flex items-center justify-center">
                  +{multiAssignedMembers.length - 3}
                </span>
              )}
            </div>
          ) : (
            <Avatar className="size-7 rounded-lg border border-border/60" title={assignedMember?.full_name || assignedMember?.name || lead.full_name}>
              <AvatarFallback className="text-3xs font-bold rounded-lg bg-muted text-foreground">
                {assignedInitials}
              </AvatarFallback>
            </Avatar>
          )}

          {prevStageId && (
            <Button
              variant="outline"
              size="iconSm"
              onClick={() => onStageChange?.(lead.id, prevStageId)}
              className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 rounded-lg border-border/60 text-muted-foreground hover:text-foreground cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              title="Voltar etapa"
            >
              <ChevronLeft className="size-3.5" />
            </Button>
          )}
          {nextStageId && (
            <Button
              variant="outline"
              size="iconSm"
              onClick={() => onStageChange?.(lead.id, nextStageId)}
              className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 rounded-lg border-primary/25 text-primary hover:bg-primary/10 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              title="Avançar etapa"
            >
              <ChevronRight className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}

