/**
 * store-personas-matrix.tsx — Matriz de Personas & Estágio de Compra Real (CRM)
 *
 * Unifica telemetria comportamental, pedidos, leads e estágio RFV para exibir
 * o perfil real do comprador, estágio de compra, propensão e diagnóstico tático via IA.
 */

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Brain,
  Search,
  Tag,
  Eye,
  Activity,
  ChevronRight,
  RefreshCw,
  Sparkles,
  MessageCircle,
  Copy,
  Check,
  ExternalLink,
  Target,
} from "lucide-react";
import {
  listStorePersonasOverview,
  syncStorePersonasFn,
  analyzePersonaWithAiFn,
  type StorePersonaOverviewItem,
} from "@/services/ai-persona.functions";
import { BUYING_STAGE_META, type BuyingStage } from "@/lib/crm/persona-intelligence-engine";
import { formatMoney } from "@/lib/money";
import { trackAndOpenWhatsApp } from "@/lib/whatsapp";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { toast } from "sonner";

export type IntentKey = "ready_to_buy" | "warm" | "bargain_hunter" | "curious" | "vip";

const INTENT_MAP: Record<IntentKey, { label: string; color: string; desc: string }> = {
  ready_to_buy: {
    label: "Pronto para Comprar",
    color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
    desc: "Carrinho, cotação, WhatsApp ou proposta ativa",
  },
  warm: {
    label: "Interesse Ativo",
    color: "bg-warning/10 text-warning-strong border-warning/20",
    desc: "Múltiplas visualizações ou lead em atendimento",
  },
  bargain_hunter: {
    label: "Buscador de Desconto",
    color: "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/20",
    desc: "Pesquisou promoções, desapegos ou cupons",
  },
  curious: {
    label: "Explorador",
    color: "bg-muted text-muted-foreground border-border/60",
    desc: "Navegação exploratória superficial",
  },
  vip: {
    label: "Perfil Premium",
    color: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20",
    desc: "Ticket alto, recorrência ou promotor da marca",
  },
};

const BUYING_STAGE_STYLE: Record<BuyingStage, string> = {
  discovery: "bg-muted text-muted-foreground border-border/60",
  consideration: "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20",
  decision: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
  post_purchase: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/20",
  retention_vip: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20",
  churn_risk: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
};

export function getIntentInfo(intent?: string | null) {
  if (intent && intent in INTENT_MAP) {
    return INTENT_MAP[intent as IntentKey];
  }
  return INTENT_MAP.curious;
}

export function StorePersonasMatrix() {
  const queryClient = useQueryClient();
  const [selectedIntent, setSelectedIntent] = useState<
    "all" | "curious" | "warm" | "ready_to_buy" | "bargain_hunter" | "vip"
  >("all");
  const [selectedStage, setSelectedStage] = useState<"all" | BuyingStage>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [activePersona, setActivePersona] = useState<StorePersonaOverviewItem | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["store-personas-overview", selectedIntent, selectedStage, searchTerm],
    queryFn: () =>
      listStorePersonasOverview({
        data: {
          intent: selectedIntent,
          buyingStage: selectedStage,
          search: searchTerm,
          limit: 50,
        },
      }),
  });

  const syncMutation = useMutation({
    mutationFn: () => syncStorePersonasFn(),
    onSuccess: (res) => {
      toast.success(`Base sincronizada: ${res.syncedCustomers} clientes recalculados.`);
      void queryClient.invalidateQueries({ queryKey: ["store-personas-overview"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao sincronizar base de personas.");
    },
  });

  const aiAnalyzeMutation = useMutation({
    mutationFn: (persona: StorePersonaOverviewItem) =>
      analyzePersonaWithAiFn({
        data: {
          personaId: persona.id,
          displayName: persona.displayName,
          customerId: persona.customerId,
          leadId: persona.leadId,
          userId: persona.userId,
          sessionId: persona.sessionId,
          buyingStage: persona.buying_stage,
          buyingStageLabel: persona.buying_stage_label,
          intent: persona.intent_classification,
          propensityScore: persona.propensity_score,
          rfvStage: persona.rfv_stage,
          avgTicketCents: persona.avg_ticket_cents,
          totalSpentCents: persona.total_spent_cents,
          totalPurchases: persona.total_purchases,
          topNiches: persona.top_niches,
          recentQueries: persona.recent_queries,
          unmetQueries: persona.unmet_queries,
          signalsUsed: persona.signals_used,
        },
      }),
    onSuccess: (res, variables) => {
      toast.success(`Diagnóstico IA gerado (${res.provider || "IA"}).`);
      setActivePersona((prev) =>
        prev && prev.id === variables.id
          ? {
              ...prev,
              ai_synthesis: res.synthesis,
              token_dense_context: { ...prev.token_dense_context, ai_synthesis: res.synthesis },
            }
          : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ["store-personas-overview"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Falha ao gerar diagnóstico de IA.");
    },
  });

  const personas = (data?.personas || []) as StorePersonaOverviewItem[];
  const topSearches = data?.topSearches || [];
  const intentCounts = data?.intentDistribution || {
    ready_to_buy: 0,
    warm: 0,
    curious: 0,
    bargain_hunter: 0,
    vip: 0,
  };
  const stageCounts = data?.buyingStageDistribution || {
    discovery: 0,
    consideration: 0,
    decision: 0,
    post_purchase: 0,
    retention_vip: 0,
    churn_risk: 0,
  };
  const summaryStats = data?.summaryStats;

  const handleCopyScript = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedScript(true);
      toast.success("Script copiado.");
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      toast.error("Não foi possível copiar.");
    }
  };

  return (
    <div className="space-y-6">
      {/* ── 0. Barra de Controle, Busca e Sincronização Real ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar cliente, lead ou termo..."
            className="pl-9 h-11 min-h-11 rounded-lg"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {summaryStats && (
            <Badge variant="outline" className="h-11 px-3 font-mono text-xs gap-2">
              <Target className="size-3.5 text-primary" />
              <span>Propensão Média: {summaryStats.avgPropensity}/100</span>
            </Badge>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            className="h-11 min-h-11 px-4 rounded-lg gap-2 cursor-pointer"
          >
            <RefreshCw className={`size-4 ${syncMutation.isPending ? "animate-spin motion-reduce:animate-none" : ""}`} />
            <span>{syncMutation.isPending ? "Sincronizando..." : "Recalcular Base"}</span>
          </Button>
        </div>
      </div>

      {/* ── 1. Painel de Distribuição de Intenção (Bento Row) ── */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {(Object.keys(INTENT_MAP) as IntentKey[]).map((intentKey) => {
          const cfg = INTENT_MAP[intentKey];
          const count = intentCounts[intentKey] || 0;
          const isSelected = selectedIntent === intentKey;

          return (
            <button
              key={intentKey}
              type="button"
              onClick={() => setSelectedIntent(isSelected ? "all" : intentKey)}
              className={`p-3 rounded-lg border text-left transition-colors duration-200 cursor-pointer min-h-11 ${
                isSelected
                  ? "border-primary bg-primary/5"
                  : "border-border/60 bg-card hover:bg-muted/40"
              } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground truncate">
                  {cfg.label}
                </span>
                <span className="text-base sm:text-lg font-black font-mono text-foreground">
                  {count}
                </span>
              </div>
              <p className="text-2xs text-muted-foreground line-clamp-1 mt-1">
                {cfg.desc}
              </p>
            </button>
          );
        })}
      </div>

      {/* ── 1B. Filtro por Estágio de Compra Real ── */}
      <div className="flex items-center gap-2 flex-wrap pb-1">
        <button
          type="button"
          onClick={() => setSelectedStage("all")}
          className={`px-3 h-11 min-h-11 rounded-lg border text-xs font-semibold shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            selectedStage === "all"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border/60 bg-card text-muted-foreground hover:bg-muted/40"
          }`}
        >
          Todos Estágios ({data?.totalCount ?? 0})
        </button>
        {(Object.keys(BUYING_STAGE_META) as BuyingStage[]).map((stageKey) => {
          const meta = BUYING_STAGE_META[stageKey];
          const isSelected = selectedStage === stageKey;
          const count = stageCounts[stageKey] || 0;
          return (
            <button
              key={stageKey}
              type="button"
              onClick={() => setSelectedStage(isSelected ? "all" : stageKey)}
              className={`px-3 h-11 min-h-11 rounded-lg border text-xs font-semibold shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isSelected
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border/60 bg-card text-muted-foreground hover:bg-muted/40"
              }`}
            >
              {meta.label} ({count})
            </button>
          );
        })}
      </div>

      {/* ── 2. Grade de Buscas Recentes & Demandas Não Atendidas (Zero Results) ── */}
      {topSearches.length > 0 && (
        <Card className="p-4 sm:p-5 rounded-lg bg-card border border-border/60">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Search className="size-4 text-primary" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-mono">
                Tendências de Busca
              </h2>
            </div>
            <span className="text-2xs text-muted-foreground font-mono">
              {topSearches.length} termos rastreados
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {topSearches.map((item: any, idx: number) => (
              <div
                key={idx}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium ${
                  item.zeroResults
                    ? "bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400"
                    : "bg-muted/50 border-border/50 text-foreground"
                }`}
                title={item.zeroResults ? "Busca com 0 resultados na loja (demanda não atendida)" : `${item.count} buscas`}
              >
                <span>{item.query}</span>
                <Badge
                  variant="outline"
                  className="text-3xs font-mono px-1 py-0 h-4 border-border/40"
                >
                  {item.count}x
                </Badge>
                {item.zeroResults && (
                  <span className="text-3xs font-bold text-red-500 uppercase tracking-tighter">
                    Sem Estoque
                  </span>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── 3. Lista Bifurcada de Personas Rastradas ── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Brain className="size-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">
              Personas & Estágio de Compra
            </h2>
          </div>
          <span className="text-xs font-mono text-muted-foreground">
            {personas.length} exibidas
          </span>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            Compilando sinais de compra e personas reais...
          </div>
        ) : isError ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-xs text-destructive">
              Não foi possível carregar as personas no momento.
            </p>
            <Button type="button" variant="outline" onClick={() => void refetch()} className="h-11 min-h-11">
              Tentar Novamente
            </Button>
          </div>
        ) : personas.length === 0 ? (
          <div className="p-8 rounded-lg border border-dashed border-border/60 text-center space-y-2">
            <Brain className="size-8 text-muted-foreground/40 mx-auto" />
            <p className="text-xs font-semibold text-foreground">Nenhuma persona encontrada</p>
            <p className="text-2xs text-muted-foreground">
              Ajuste os filtros ou clique em Recalcular Base para consolidar clientes e leads.
            </p>
          </div>
        ) : (
          <>
            {/* ── Mobile View: Lista Edge-to-Edge (<640px) ── */}
            <div className="block sm:hidden border-y border-border/40 divide-y divide-border/40 bg-card">
              {personas.map((p) => {
                const stageStyle = BUYING_STAGE_STYLE[p.buying_stage] || BUYING_STAGE_STYLE.discovery;
                const topNiche = p.top_niches[0] ? p.top_niches[0].split(":")[0] : null;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActivePersona(p)}
                    className="w-full flex items-center justify-between p-4 text-left active:bg-muted/40 transition-colors cursor-pointer min-h-14 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 font-mono font-bold text-xs">
                        {p.propensity_score}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-foreground truncate">
                            {p.displayName}
                          </p>
                          <span className={`text-2xs font-mono px-2 py-1 rounded-md border ${stageStyle}`}>
                            {p.buying_stage_label}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate mt-1">
                          {p.total_purchases > 0
                            ? `${p.total_purchases} compras • ${formatMoney(p.total_spent_cents)}`
                            : topNiche
                              ? `Interesse: ${topNiche}`
                              : p.next_best_action}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground/60 shrink-0" />
                  </button>
                );
              })}
            </div>

            {/* ── Desktop View: Grid (>=640px) ── */}
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {personas.map((p) => {
                const intentInfo = getIntentInfo(p.intent_classification);
                const stageStyle = BUYING_STAGE_STYLE[p.buying_stage] || BUYING_STAGE_STYLE.discovery;

                return (
                  <Card
                    key={p.id}
                    className="p-4 rounded-lg border border-border/60 bg-card hover:border-border transition-colors duration-200 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-mono font-bold text-xs shrink-0"
                            title="Score de Propensão (0-100)"
                          >
                            {p.propensity_score}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">
                              {p.displayName}
                            </p>
                            <p className="text-2xs text-muted-foreground font-mono truncate">
                              {p.sourceType === "customer"
                                ? "Cliente CRM"
                                : p.sourceType === "lead"
                                  ? "Lead Funil"
                                  : "Visitante"} • RFV: {p.rfv_stage}
                            </p>
                          </div>
                        </div>
                        <Badge variant="outline" className={`text-2xs font-mono shrink-0 ${stageStyle}`}>
                          {p.buying_stage_label}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline" className={`text-2xs font-mono ${intentInfo.color}`}>
                          {intentInfo.label}
                        </Badge>
                        {p.ai_synthesis && (
                          <Badge variant="outline" className="text-2xs font-mono bg-primary/5 text-primary border-primary/20 gap-1">
                            <Sparkles className="size-3" />
                            <span>IA Pronta</span>
                          </Badge>
                        )}
                      </div>

                      <div className="space-y-2">
                        {p.top_niches.length > 0 && (
                          <div className="flex items-center gap-2 text-2xs text-muted-foreground">
                            <Tag className="size-3 text-primary shrink-0" />
                            <span className="truncate">
                              {p.top_niches.map((n) => n.split(":")[0]).join(", ")}
                            </span>
                          </div>
                        )}
                        {p.recent_queries.length > 0 && (
                          <div className="flex items-center gap-2 text-2xs text-muted-foreground">
                            <Search className="size-3 text-muted-foreground shrink-0" />
                            <span className="truncate italic">
                              "{p.recent_queries.slice(0, 2).join('", "')}"
                            </span>
                          </div>
                        )}
                        <p className="text-2xs text-muted-foreground line-clamp-2">
                          {p.next_best_action}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-border/40 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-2xs text-muted-foreground">
                          {p.total_purchases > 0 ? `${p.total_purchases} compras` : "Ticket Estimado"}
                        </span>
                        <p className="text-xs font-mono font-bold text-foreground">
                          {p.avg_ticket_cents > 0 ? formatMoney(p.avg_ticket_cents) : "Sob consulta"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActivePersona(p)}
                        className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2"
                      >
                        <Eye className="size-3.5" />
                        <span>Inspecionar</span>
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ── 4. Sheet de Inspeção Profunda + Diagnóstico IA Real ── */}
      <Sheet open={Boolean(activePersona)} onOpenChange={(open) => !open && setActivePersona(null)}>
        <SheetContent
          side="bottom"
          className="h-5/6 sm:h-auto sm:max-h-160 sm:max-w-2xl mx-auto rounded-t-lg sm:rounded-lg p-0 overflow-hidden flex flex-col"
        >
          {activePersona && (
            <div className="flex flex-col h-full overflow-hidden">
              <SheetHeader className="p-4 sm:p-6 border-b border-border/40 shrink-0 text-left">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                      <Brain className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <SheetTitle className="text-base font-bold text-foreground truncate">
                        {activePersona.displayName}
                      </SheetTitle>
                      <p className="text-2xs font-mono text-muted-foreground truncate">
                        {activePersona.persona_code} • Propensão {activePersona.propensity_score}/100
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={`text-2xs font-mono shrink-0 ${BUYING_STAGE_STYLE[activePersona.buying_stage]}`}
                  >
                    {activePersona.buying_stage_label}
                  </Badge>
                </div>
                <SheetDescription className="text-xs text-muted-foreground mt-1">
                  {activePersona.next_best_action}
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                {/* Ações Rápidas Reais */}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="default"
                    onClick={() => aiAnalyzeMutation.mutate(activePersona)}
                    disabled={aiAnalyzeMutation.isPending}
                    className="h-11 min-h-11 px-4 rounded-lg gap-2 cursor-pointer"
                  >
                    <Sparkles className="size-4" />
                    <span>
                      {aiAnalyzeMutation.isPending
                        ? "Analisando com IA..."
                        : activePersona.ai_synthesis
                          ? "Atualizar Diagnóstico IA"
                          : "Gerar Diagnóstico IA"}
                    </span>
                  </Button>

                  {activePersona.phone && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        const script =
                          activePersona.ai_synthesis?.whatsapp_opener_script ||
                          `Olá ${activePersona.displayName}, tudo bem?`;
                        trackAndOpenWhatsApp(activePersona.phone!.replace(/\D/g, ""), script);
                      }}
                      className="h-11 min-h-11 px-4 rounded-lg gap-2 cursor-pointer"
                    >
                      <MessageCircle className="size-4" />
                      <span>Abrir WhatsApp</span>
                    </Button>
                  )}

                  {activePersona.customerId && (
                    <Button asChild variant="outline" className="h-11 min-h-11 px-4 rounded-lg gap-2">
                      <Link to="/workspace/clientes/$id" params={{ id: activePersona.customerId }}>
                        <ExternalLink className="size-4" />
                        <span>Ver Dossiê CRM</span>
                      </Link>
                    </Button>
                  )}
                </div>

                {/* Diagnóstico IA Real */}
                {activePersona.ai_synthesis && (
                  <div className="p-4 rounded-lg bg-primary/5 border border-primary/20 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="size-4 text-primary" />
                        <h3 className="text-xs font-bold uppercase tracking-wider text-primary font-mono">
                          Diagnóstico Tático IA
                        </h3>
                      </div>
                      <span className="text-3xs font-mono text-muted-foreground">
                        {new Date(activePersona.ai_synthesis.generated_at).toLocaleDateString("pt-BR")}
                      </span>
                    </div>

                    <p className="text-xs text-foreground leading-relaxed">
                      {activePersona.ai_synthesis.executive_summary}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <strong className="text-foreground">Por que este estágio:</strong>{" "}
                      {activePersona.ai_synthesis.buying_stage_reasoning}
                    </p>

                    {activePersona.ai_synthesis.objections_predicted.length > 0 && (
                      <div>
                        <span className="text-2xs font-bold uppercase font-mono text-muted-foreground">
                          Objeções Previstas
                        </span>
                        <ul className="mt-1 space-y-1 text-xs text-foreground list-disc list-inside">
                          {activePersona.ai_synthesis.objections_predicted.map((obj, idx) => (
                            <li key={idx}>{obj}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="p-3 rounded-lg bg-card border border-border/60 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-2xs font-bold uppercase font-mono text-muted-foreground">
                          Script WhatsApp Recomendado
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleCopyScript(activePersona.ai_synthesis!.whatsapp_opener_script)}
                          className="h-11 min-h-11 px-2 gap-1 text-xs cursor-pointer"
                        >
                          {copiedScript ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          <span>{copiedScript ? "Copiado" : "Copiar"}</span>
                        </Button>
                      </div>
                      <p className="text-xs text-foreground italic">
                        "{activePersona.ai_synthesis.whatsapp_opener_script}"
                      </p>
                    </div>
                  </div>
                )}

                {/* Resumo Financeiro & RFV */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                    <span className="text-2xs text-muted-foreground">Ticket Médio</span>
                    <p className="text-sm font-mono font-bold text-foreground mt-1">
                      {activePersona.avg_ticket_cents > 0 ? formatMoney(activePersona.avg_ticket_cents) : "—"}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                    <span className="text-2xs text-muted-foreground">Total Gasto</span>
                    <p className="text-sm font-mono font-bold text-foreground mt-1">
                      {activePersona.total_spent_cents > 0 ? formatMoney(activePersona.total_spent_cents) : "—"}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                    <span className="text-2xs text-muted-foreground">Compras</span>
                    <p className="text-sm font-mono font-bold text-foreground mt-1">
                      {activePersona.total_purchases}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/40">
                    <span className="text-2xs text-muted-foreground">RFV ({activePersona.rfv_score}/100)</span>
                    <p className="text-sm font-mono font-bold text-foreground capitalize mt-1">
                      {activePersona.rfv_stage}
                    </p>
                  </div>
                </div>

                {/* Sinais Reais Auditáveis */}
                {activePersona.signals_used.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-mono mb-2">
                      Sinais Reais Observados
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {activePersona.signals_used.map((sig, i) => (
                        <Badge key={i} variant="outline" className="text-2xs font-mono">
                          {sig}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Termos de Busca Recentes */}
                {activePersona.recent_queries.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-mono mb-2">
                      Histórico de Pesquisas
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {activePersona.recent_queries.map((q, i) => (
                        <span key={i} className="px-3 py-1 rounded-lg bg-muted text-xs font-medium">
                          {q}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Afinidades por Categoria */}
                {activePersona.top_niches.length > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-mono mb-2">
                      Afinidades de Nicho
                    </h3>
                    <div className="space-y-2">
                      {activePersona.top_niches.map((n, i) => {
                        const [niche, score] = n.split(":");
                        return (
                          <div key={i} className="flex items-center justify-between text-xs py-2 px-3 rounded-lg bg-muted/40">
                            <span className="font-semibold capitalize text-foreground">{niche}</span>
                            <span className="font-mono text-muted-foreground">score {score || "1.00"}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Contexto Token-Denso Compilado */}
                {activePersona.token_dense_context && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-mono mb-2">
                      Prompt Injection Context (SDR)
                    </h3>
                    <pre className="p-3 rounded-lg bg-zinc-950 text-zinc-100 text-2xs font-mono flex-wrap whitespace-pre-wrap leading-relaxed border border-zinc-800">
                      {JSON.stringify(activePersona.token_dense_context, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
