import React from "react";
import {
  Clock,
  User,
  CheckCircle2,
  Lock,
  ShieldCheck,
  ChevronRight,
  Bell,
  Share2,
  EyeOff,
} from "lucide-react";
import { type KanbanCardVariant } from "@/services/kanban-config.functions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { KanbanCardIconBadge } from "@/components/tasks/task-card-cover-picker";
import {
  resolveCardCoverPresentation,
  type TaskCardCover,
} from "@/lib/tasks/card-appearance";

export interface UniversalKanbanCardProps {
  id: string;
  variant?: KanbanCardVariant;
  title: string;
  subtitle?: string;
  description?: string;
  valueCents?: number;
  priority?: "low" | "medium" | "high" | "urgent";
  slaMinutes?: number;
  elapsedMinutes?: number;
  assigneeName?: string;
  assigneeAvatar?: string;
  assignees?: Array<{ id: string; name: string; avatarUrl?: string | null }>;
  isStageLocked?: boolean;
  isReviewStage?: boolean;
  checklistTotal?: number;
  checklistDone?: number;
  tags?: string[];
  followUpAt?: string | null;
  source?: string | null;
  cardCover?: TaskCardCover | null;
  metadata?: Record<string, any>;
  onSelect?: () => void;
  onAdvance?: () => void;
  onIgnore?: () => void;
  advanceLabel?: string;
  className?: string;
}

export function UniversalKanbanCard({
  variant = "standard",
  title,
  subtitle,
  description,
  valueCents,
  priority,
  slaMinutes,
  elapsedMinutes,
  assigneeName,
  assignees = [],
  isStageLocked = false,
  isReviewStage = false,
  checklistTotal,
  checklistDone,
  tags = [],
  followUpAt,
  source,
  cardCover,
  metadata = {},
  onSelect,
  onAdvance,
  onIgnore,
  advanceLabel,
  className,
}: UniversalKanbanCardProps) {
  const isOverdue = slaMinutes && elapsedMinutes && elapsedMinutes > slaMinutes;
  const isWarningSla =
    slaMinutes && elapsedMinutes && elapsedMinutes > slaMinutes * 0.75 && !isOverdue;

  const reminderMeta = React.useMemo(() => {
    const raw = followUpAt || metadata.follow_up_at;
    if (!raw) return null;
    const due = new Date(raw);
    const now = new Date();
    const isPastDue = due < now;
    const isToday =
      due.getFullYear() === now.getFullYear() &&
      due.getMonth() === now.getMonth() &&
      due.getDate() === now.getDate();
    return {
      isOverdue: isPastDue,
      isToday,
      label: isToday
        ? due.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
        : due.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
    };
  }, [followUpAt, metadata.follow_up_at]);

  const effectiveSource = source || metadata.source || metadata.channel;
  const cp = React.useMemo(
    () => resolveCardCoverPresentation(cardCover || metadata.card_cover),
    [cardCover, metadata.card_cover],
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

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect?.();
        }
      }}
      style={
        isFullColorCover && coverFullStyle
          ? (coverFullStyle as React.CSSProperties)
          : isStripeCover && coverStripeStyle
            ? (coverStripeStyle as React.CSSProperties)
            : undefined
      }
      className={cn(
        "rounded-2xl text-left transition-colors cursor-pointer select-none overflow-hidden min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring border",
        isStripeCover && "border-l-4",
        isStripeCover && (coverStripeStyle ? "waesy-dyn-stripe-left" : coverPreset?.fullBorderClass),
        isFullColorCover
          ? coverFullStyle
            ? "waesy-dyn-bg border-border/70"
            : coverPreset
              ? cn(coverPreset.fullCardClass, coverPreset.fullBorderClass)
              : "bg-card border-border/60"
          : "bg-card border-border/60 hover:border-border",
        isFullColorCover && resolvedCover?.kind !== "image" && coverAnimClass,
        className
      )}
    >
      {resolvedCover && resolvedCover.kind === "image" && resolvedCover.imageUrl && (
        <div
          className={cn(
            "relative w-full bg-muted overflow-hidden border-b border-border/40",
            cp.heightClass,
          )}
        >
          <img
            src={resolvedCover.imageUrl}
            alt={title}
            loading="lazy"
            className={cn(
              "w-full h-full object-cover",
              cp.objectPositionClass,
            )}
          />
          {(hasCustomBar || (resolvedCover.colorToken && resolvedCover.colorToken !== "none" && coverPreset)) && (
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
        resolvedCover.mode === "header" &&
        resolvedCover.kind === "color" &&
        (hasCustomBar || (resolvedCover.colorToken !== "none" && coverPreset)) && (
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
      {/* ── 1. CABEÇALHO DO CARD ── */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          {subtitle && (
            <span className="text-3xs uppercase font-mono font-bold tracking-wider text-muted-foreground block line-clamp-2 text-anti-truncate">
              {subtitle}
            </span>
          )}
          <h4 className="text-xs font-bold text-foreground leading-snug line-clamp-2">
            {title}
          </h4>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onIgnore && (
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              title="Ignorar no Funil Comercial (Não é Lead)"
              aria-label="Ignorar no Funil Comercial"
              onClick={(e) => {
                e.stopPropagation();
                onIgnore();
              }}
              className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 rounded-lg text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <EyeOff className="size-4" />
            </Button>
          )}
        {/* Badges de Destaque conforme a Variante */}
        {variant === "kds" && elapsedMinutes !== undefined && (
          <Badge
            variant="secondary"
            className={cn(
              "font-mono text-3xs font-bold shrink-0 gap-1 border",
              isOverdue
                ? "bg-destructive/15 text-destructive border-destructive/30"
                : isWarningSla
                ? "bg-warning/15 text-warning-strong border-warning/30"
                : "bg-success/15 text-success border-success/30"
            )}
          >
            <Clock className="size-3" />
            <span>{elapsedMinutes}m</span>
          </Badge>
        )}

        {priority && variant !== "kds" && (
          <Badge
            variant="secondary"
            className={cn(
              "text-3xs font-semibold shrink-0 uppercase tracking-wide border",
              priority === "urgent" && "bg-destructive/15 text-destructive border-destructive/30",
              priority === "high" && "bg-warning/15 text-warning-strong border-warning/30",
              priority === "medium" && "bg-muted text-muted-foreground border-border",
              priority === "low" && "bg-muted text-muted-foreground border-border"
            )}
          >
            {priority === "urgent"
              ? "Urgente"
              : priority === "high"
              ? "Alta"
              : priority === "medium"
              ? "Média"
              : "Baixa"}
          </Badge>
        )}
        </div>
      </div>

      {/* ── 2. CONTEÚDO ESPECÍFICO POR VARIANTE ── */}
      {/* KDS Cozinha: Comanda, Mesa e Itens */}
      {variant === "kds" && metadata.items && Array.isArray(metadata.items) && (
        <div className="rounded-xl bg-muted p-3 space-y-1 text-2xs font-mono">
          {metadata.items.map((item: any, idx: number) => (
            <div key={idx} className="flex items-start justify-between gap-2 text-foreground">
              <span className="line-clamp-2 text-anti-truncate">
                <strong className="text-primary">{item.quantity || 1}x</strong> {item.name}
              </span>
              {item.notes && (
                <span className="text-3xs text-muted-foreground line-clamp-2 text-anti-truncate max-w-24">
                  {item.notes}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Ordem de Serviço (Oficina): Placa, Veículo e Mecânico */}
      {variant === "service_order" && (metadata.vehicle || metadata.plate) && (
        <div className="rounded-xl bg-muted p-3 space-y-1 text-2xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-foreground">{metadata.vehicle}</span>
            {metadata.plate && (
              <span className="font-mono text-3xs font-bold uppercase px-2 py-1 rounded-md bg-card">
                {metadata.plate}
              </span>
            )}
          </div>
          {metadata.diagnostic && (
            <p className="text-muted-foreground text-3xs line-clamp-2 text-anti-truncate">
              {metadata.diagnostic}
            </p>
          )}
        </div>
      )}

      {/* RH Recrutamento: Vaga e Pontuação de Match */}
      {variant === "hr_talent" && (
        <div className="flex items-center justify-between text-2xs">
          <span className="text-muted-foreground line-clamp-2 text-anti-truncate">{metadata.role || "Candidato"}</span>
          {metadata.matchScore !== undefined && (
            <span className="font-mono font-bold text-primary text-3xs">
              {metadata.matchScore}% match
            </span>
          )}
        </div>
      )}

      {/* RH Onboarding: Documentos e ASO */}
      {variant === "hr_onboarding" && metadata.docsStatus && (
        <div className="rounded-xl bg-muted p-3 text-3xs text-muted-foreground space-y-1">
          <div className="flex items-center justify-between">
            <span>Documentação Admissional</span>
            <span className="font-mono font-bold text-foreground">{metadata.docsStatus}</span>
          </div>
        </div>
      )}

      {/* Compras: Fornecedor e Pedido */}
      {variant === "purchasing" && metadata.supplier && (
        <div className="flex items-center justify-between text-2xs text-muted-foreground">
          <span className="line-clamp-2 text-anti-truncate">Fornecedor: <strong className="text-foreground">{metadata.supplier}</strong></span>
          {metadata.poNumber && <span className="font-mono text-3xs">OC #{metadata.poNumber}</span>}
        </div>
      )}

      {/* Descrição curta se fornecida */}
      {description && variant === "standard" && (
        <p className="text-2xs text-muted-foreground line-clamp-2 leading-relaxed">
          {description}
        </p>
      )}

      {/* Tags Avançadas do Card */}
      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 pt-1">
          {tags.slice(0, 3).map((tag: string) => (
            <span
              key={tag}
              className="text-3xs font-semibold px-2 py-1 rounded-md bg-muted/60 border border-border/70 text-muted-foreground truncate max-w-28"
            >
              {tag}
            </span>
          ))}
          {tags.length > 3 && (
            <span className="text-3xs font-bold px-2 py-1 rounded-md bg-muted text-muted-foreground">
              +{tags.length - 3}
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

      {/* Canal de Origem do Lead */}
      {effectiveSource && (
        <div className="pt-1">
          <span className="text-3xs font-mono font-semibold px-2 py-1 rounded-md bg-muted/50 border border-border/60 text-muted-foreground inline-flex items-center gap-1">
            <Share2 className="size-3 shrink-0 text-primary" />
            <span className="capitalize">{effectiveSource}</span>
          </span>
        </div>
      )}

      {/* ── 3. METADADOS INFERIORES: VALOR, CHECKLIST E RESPONSÁVEL ── */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40 text-2xs text-muted-foreground">
        <div className="flex items-center gap-3">
          {valueCents !== undefined && valueCents > 0 && (
            <span className="font-bold font-mono text-foreground">
              {formatMoney(valueCents)}
            </span>
          )}

          {checklistTotal !== undefined && checklistTotal > 0 && (
            <div className="flex items-center gap-1 font-mono text-3xs">
              <CheckCircle2 className="size-3 text-primary" />
              <span>
                {checklistDone || 0}/{checklistTotal}
              </span>
            </div>
          )}
        </div>

        {(isStageLocked || isReviewStage) && (
          <div className="flex flex-wrap items-center gap-1 pt-1">
            {isStageLocked && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-warning/15 text-warning-strong border border-warning/30 text-3xs font-semibold">
                <Lock className="size-3 shrink-0" />
                <span>Edição restrita</span>
              </span>
            )}
            {isReviewStage && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-primary/10 text-primary border border-primary/25 text-3xs font-semibold">
                <ShieldCheck className="size-3 shrink-0" />
                <span>Revisão</span>
              </span>
            )}
          </div>
        )}

        {assignees.length > 0 ? (
          <div className="flex items-center -space-x-1 shrink-0" title={assignees.map((a) => a.name).join(", ")}>
            {assignees.slice(0, 3).map((person) => (
              <span
                key={person.id}
                className="size-6 rounded-full border border-background bg-muted text-foreground text-3xs font-bold inline-flex items-center justify-center overflow-hidden"
              >
                {person.avatarUrl ? (
                  <img src={person.avatarUrl} alt={person.name} className="size-full object-cover" />
                ) : (
                  person.name.slice(0, 1).toUpperCase()
                )}
              </span>
            ))}
            {assignees.length > 3 && (
              <span className="size-6 rounded-full border border-background bg-muted text-muted-foreground text-3xs font-mono font-semibold inline-flex items-center justify-center">
                +{assignees.length - 3}
              </span>
            )}
          </div>
        ) : assigneeName ? (
          <div className="flex items-center gap-1 text-3xs font-medium text-foreground truncate max-w-28">
            <User className="size-3 text-muted-foreground shrink-0" />
            <span className="truncate">{assigneeName}</span>
          </div>
        ) : null}
      </div>

      {/* ── 4. BOTÃO RÁPIDO DE AVANÇO SE FORNECIDO ── */}
      {onAdvance && (
        <Button
          type="button"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            onAdvance();
          }}
          className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 border-border/60 hover:bg-muted cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>{advanceLabel || "Avançar Etapa"}</span>
          <ChevronRight className="size-3.5" />
        </Button>
      )}
      </div>
    </div>
  );
}
