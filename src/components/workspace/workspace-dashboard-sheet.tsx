import React, { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { BarChart3, TrendingUp, Calendar, ArrowUpRight, CheckCircle2, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ContextualMetricsModule } from "@/services/contextual-metrics.functions";
import { ContextualMetricsDashboard } from "@/components/workspace/metrics/ContextualMetricsDashboard";

function inferContextualModuleFromTitle(title: string): ContextualMetricsModule | null {
  const t = String(title || "").toLowerCase();
  if (t.includes("projeto")) return "projetos";
  if (t.includes("tarefa")) return "tarefas";
  if (t.includes("pedido") || t.includes("entregador") || t.includes("logíst")) return "pedidos";
  if (t.includes("cliente") || t.includes("viajante") || t.includes("contato")) return "clientes";
  if (t.includes("suporte") || t.includes("chamado") || t.includes("ticket") || t.includes("atendimento")) return "suporte";
  if (
    t.includes("turismo") ||
    t.includes("viage") ||
    t.includes("aéreo") ||
    t.includes("aereo") ||
    t.includes("hotel") ||
    t.includes("hotéi") ||
    t.includes("destino") ||
    t.includes("voucher") ||
    t.includes("frota") ||
    t.includes("grupo") ||
    t.includes("radar")
  ) {
    return "turismo";
  }
  if (t.includes("financ") || t.includes("conta") || t.includes("dre") || t.includes("caixa")) return "financeiro";
  if (t.includes("agenda") || t.includes("reserva")) return "agenda";
  if (t.includes("estoque") || t.includes("catálogo") || t.includes("produto")) return "estoque";
  if (t.includes("comercial") || t.includes("orçamento") || t.includes("cotaç") || t.includes("crm") || t.includes("contrato") || t.includes("lead")) return "comercial";
  return null;
}

export interface MetricCardItem {
  id?: string;
  label?: string;
  title?: string;
  value: string | number;
  subtext?: string;
  description?: string;
  trend?: {
    value: string;
    isPositive?: boolean;
    direction?: "up" | "down" | "neutral" | string;
  };
  icon?: React.ElementType;
  variant?: "default" | "primary" | "success" | "warning" | "danger" | "info";
  color?: string;
}

export interface WorkspaceDashboardSheetProps {
  open?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  title?: string;
  subtitle?: string;
  description?: string;
  metrics?: MetricCardItem[];
  items?: MetricCardItem[];
  breakdown?: any;
  contextualModule?: ContextualMetricsModule;
  projectId?: string | null;
  children?: React.ReactNode;
}

export function WorkspaceDashboardSheet({
  open: openProp,
  isOpen,
  onOpenChange,
  onClose,
  title = "Painel de Métricas & Indicadores",
  subtitle,
  description: descProp,
  metrics: metricsProp = [],
  items,
  contextualModule,
  projectId,
  children,
}: WorkspaceDashboardSheetProps) {
  const open = openProp ?? isOpen ?? false;
  const setOpen = (val: boolean) => {
    onOpenChange?.(val);
    if (!val) onClose?.();
  };
  const description = descProp || subtitle || "Acompanhamento em tempo real de produtividade, volume e conversões.";
  const metrics = metricsProp.length > 0 ? metricsProp : (items || []);
  const [period, setPeriod] = useState<"today" | "7d" | "30d" | "all">("today");
  const resolvedModule = contextualModule || inferContextualModuleFromTitle(title);

  const getVariantStyles = (variant?: MetricCardItem["variant"]) => {
    switch (variant) {
      case "primary":
        return "border-primary/30 bg-primary/5 text-primary";
      case "success":
        return "border-emerald-500/30 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400";
      case "warning":
        return "border-warning/30 bg-warning/5 text-warning-strong ";
      case "danger":
        return "border-rose-500/30 bg-rose-500/5 text-rose-600 dark:text-rose-400";
      case "info":
        return "border-sky-500/30 bg-sky-500/5 text-sky-600 dark:text-sky-400";
      default:
        return "border-border/70 bg-card text-foreground";
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right" size="wide" className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl p-0 flex flex-col h-full bg-background border-l border-border/70 overflow-hidden overscroll-contain select-none"
      >
        {/* ── 1. Topo do Painel de Métricas ── */}
        <div className="p-5 pr-20 border-b border-border/60 bg-muted/20 shrink-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center border border-primary/20">
                <BarChart3 className="size-4" />
              </div>
              <SheetTitle className="text-sm font-bold text-foreground">
                {title}
              </SheetTitle>
            </div>

            {/* Seletor de Período Temporal */}
            <div className="flex items-center p-1 rounded-lg bg-muted/60 border border-border/50 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPeriod("today")}
                className={cn(
                  "px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer min-h-11 h-11 inline-flex items-center justify-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                  period === "today"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => setPeriod("7d")}
                className={cn(
                  "px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer min-h-11 h-11 inline-flex items-center justify-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                  period === "7d"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                7d
              </button>
              <button
                type="button"
                onClick={() => setPeriod("30d")}
                className={cn(
                  "px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer min-h-11 h-11 inline-flex items-center justify-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                  period === "30d"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                30d
              </button>
              <button
                type="button"
                onClick={() => setPeriod("all")}
                className={cn(
                  "px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer min-h-11 h-11 inline-flex items-center justify-center focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                  period === "all"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Total
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SheetDescription className="text-xs sm:text-sm text-muted-foreground">
              {description}
            </SheetDescription>
            {resolvedModule && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-xl gap-2 text-xs font-semibold shrink-0"
              >
                <Link
                  to="/workspace/metricas"
                  search={{ module: resolvedModule, projectId: projectId || undefined } as any}
                  onClick={() => setOpen(false)}
                >
                  <span>Dashboard Completo</span>
                  <ExternalLink className="size-3.5" />
                </Link>
              </Button>
            )}
          </div>
        </div>

        {/* ── 2. Conteúdo com Scroll Suave ── */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy p-5 space-y-5">
          {/* Grid de Cards de Indicadores Principais */}
          {metrics.length > 0 && (
            <div className="flex flex-col gap-3 sm:grid sm:grid-cols-2 sm:gap-4">
              {metrics.map((m) => {
                const Icon = m.icon;
                return (
                  <div
                    key={m.id || m.label || m.title}
                    className={cn(
                      "p-4 sm:p-5 rounded-lg border space-y-2 transition-colors duration-200 shadow-2xs",
                      getVariantStyles(m.variant)
                    )}
                  >
                    <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-muted-foreground">
                      <span className="truncate">{m.label || m.title}</span>
                      {Icon && <Icon className="size-4.5 shrink-0" />}
                    </div>

                    <p className="text-2xl sm:text-3xl font-bold font-mono font-tabular-nums tracking-tight">
                      {m.value}
                    </p>

                    {m.subtext && (
                      <p className="text-xs text-muted-foreground line-clamp-1">
                        {m.subtext}
                      </p>
                    )}

                    {m.trend && (
                      <div className="flex items-center gap-2 text-xs font-semibold pt-1">
                        <TrendingUp
                          className={cn(
                            "size-3.5",
                            m.trend.isPositive ? "text-emerald-500" : "text-rose-500"
                          )}
                        />
                        <span
                          className={
                            m.trend.isPositive ? "text-emerald-600" : "text-rose-600"
                          }
                        >
                          {m.trend.value}
                        </span>
                        <span className="text-muted-foreground/60 font-normal text-xs">vs. anterior</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Slot para Conteúdo Analítico Profundo (Gráficos, Quebras, Detalhes) */}
          {children}

          {/* Dashboard Contextual Completo com Série Temporal & Alertas Reais */}
          {open && resolvedModule && (
            <div className="pt-4 border-t border-border/60">
              <ContextualMetricsDashboard
                module={resolvedModule}
                projectId={projectId}
                compact
                showFullPageLink={false}
              />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
