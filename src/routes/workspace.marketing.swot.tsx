import React, { useState, useEffect } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
  Plus,
  Trash2,
  Zap,
  Save,
  CheckCircle2,
  Copy,
  Pencil,
  Check,
  X,
  SlidersHorizontal,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state/states";
import { CompanyAiContextBar } from "@/components/marketing/company-ai-context-bar";
import { getStoreSettings } from "@/services/store.functions";
import {
  getStoreBrandDna,
  updateStoreBrandDna,
} from "@/services/market-radar.functions";
import { getCompanyAiContextSummary } from "@/services/company-ai-context.functions";
import type { CompanyAiContextSummaryDTO } from "@/lib/ai/niche-strategic-scopes";
import { generateAiSwotAnalysis } from "@/services/canvas-bmc.functions";

export const Route = createFileRoute("/workspace/marketing/swot")({
  head: () => ({ meta: [{ title: "Matriz SWOT | Waesy" }] }),
  loader: async () => {
    try {
      const store = await getStoreSettings();
      if (!store?.id) {
        return {
          store: null,
          initialDna: null,
          contextSummary: null as CompanyAiContextSummaryDTO | null,
          loadError: null as string | null,
        };
      }
      const [dna, contextSummary] = await Promise.all([
        getStoreBrandDna({ data: { storeId: store.id } }),
        getCompanyAiContextSummary({ data: { storeId: store.id } }).catch(() => null),
      ]);
      return { store, initialDna: dna, contextSummary, loadError: null as string | null };
    } catch (err: any) {
      return {
        store: null,
        initialDna: null,
        contextSummary: null as CompanyAiContextSummaryDTO | null,
        loadError: err?.message || "Não foi possível carregar a Matriz SWOT.",
      };
    }
  },
  component: SwotMatrixPage,
});

interface SwotData {
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
}

const DEFAULT_SWOT: SwotData = {
  strengths: [],
  weaknesses: [],
  opportunities: [],
  threats: [],
};

type QuadrantKey = keyof SwotData;

interface QuadrantMeta {
  key: QuadrantKey;
  title: string;
  badge: string;
  subtitle: string;
  factorType: "Interno (Controlável)" | "Externo (Mercado)";
  colorClass: string;
  borderClass: string;
  icon: React.ComponentType<{ className?: string }>;
}

const QUADRANTS: Record<QuadrantKey, QuadrantMeta> = {
  strengths: {
    key: "strengths",
    title: "Forças",
    badge: "Strengths",
    subtitle: "Diferenciais competitivos, competências centrais e vantagens internas.",
    factorType: "Interno (Controlável)",
    colorClass: "text-emerald-500 bg-emerald-500/10",
    borderClass: "border-emerald-500/30 hover:border-emerald-500/60",
    icon: ShieldCheck,
  },
  weaknesses: {
    key: "weaknesses",
    title: "Fraquezas",
    badge: "Weaknesses",
    subtitle: "Limitações operacionais, gargalos internos e vulnerabilidades.",
    factorType: "Interno (Controlável)",
    colorClass: "text-warning-strong bg-warning/10",
    borderClass: "border-warning/30 hover:border-warning/60",
    icon: AlertTriangle,
  },
  opportunities: {
    key: "opportunities",
    title: "Oportunidades",
    badge: "Opportunities",
    subtitle: "Tendências de consumo, brechas de mercado e expansão regional.",
    factorType: "Externo (Mercado)",
    colorClass: "text-sky-500 bg-sky-500/10",
    borderClass: "border-sky-500/30 hover:border-sky-500/60",
    icon: TrendingUp,
  },
  threats: {
    key: "threats",
    title: "Ameaças",
    badge: "Threats",
    subtitle: "Concorrência predatória, pressão inflacionária e riscos macroeconômicos.",
    factorType: "Externo (Mercado)",
    colorClass: "text-rose-500 bg-rose-500/10",
    borderClass: "border-rose-500/30 hover:border-rose-500/60",
    icon: ShieldAlert,
  },
};

export function SwotMatrixPage() {
  const router = useRouter();
  const { store, initialDna, contextSummary: initialContextSummary, loadError } =
    (Route.useLoaderData() as any) || {};
  const storeId = store?.id || "";

  const [swot, setSwot] = useState<SwotData>(
    initialDna?.swot_analysis || DEFAULT_SWOT
  );
  const [contextSummary, setContextSummary] = useState<CompanyAiContextSummaryDTO | null>(
    initialContextSummary || null
  );
  const [isRefreshingContext, setIsRefreshingContext] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [generatingScope, setGeneratingScope] = useState<QuadrantKey | "all" | null>(null);
  const [generationMode, setGenerationMode] = useState<"complement" | "replace">(() => {
    const cur = initialDna?.swot_analysis || DEFAULT_SWOT;
    const total =
      (cur.strengths?.length || 0) +
      (cur.weaknesses?.length || 0) +
      (cur.opportunities?.length || 0) +
      (cur.threats?.length || 0);
    return total > 0 ? "complement" : "replace";
  });
  const [showFocusInput, setShowFocusInput] = useState(false);
  const [focusInstruction, setFocusInstruction] = useState("");
  const [editingItem, setEditingItem] = useState<{
    quadrant: QuadrantKey;
    index: number;
    value: string;
  } | null>(null);
  const [newItemText, setNewItemText] = useState<Record<QuadrantKey, string>>({
    strengths: "",
    weaknesses: "",
    opportunities: "",
    threats: "",
  });
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [analysisStatus, setAnalysisStatus] = useState<string>(initialDna?.analysis_status || "not_created");

  useEffect(() => {
    setSwot(initialDna?.swot_analysis || DEFAULT_SWOT);
    setAnalysisStatus(initialDna?.analysis_status || "not_created");
  }, [initialDna]);

  useEffect(() => {
    setContextSummary(initialContextSummary || null);
  }, [initialContextSummary]);

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState
          title="Erro ao carregar Matriz SWOT"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  async function handleRefreshContext() {
    if (!storeId) return;
    setIsRefreshingContext(true);
    try {
      const fresh = await getCompanyAiContextSummary({ data: { storeId } });
      setContextSummary(fresh);
      toast.success("Fontes da empresa atualizadas.");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao atualizar contexto da empresa.");
    } finally {
      setIsRefreshingContext(false);
    }
  }

  // ── MANIPULAÇÃO LOCAL DOS QUADRANTES ──────────────────────────────────────
  function handleAddItem(key: QuadrantKey) {
    const text = (newItemText[key] || "").trim();
    if (!text) return;

    setSwot((prev) => ({
      ...prev,
      [key]: [...(prev[key] || []), text],
    }));

    setNewItemText((prev) => ({ ...prev, [key]: "" }));
  }

  function handleRemoveItem(key: QuadrantKey, index: number) {
    setSwot((prev) => ({
      ...prev,
      [key]: (prev[key] || []).filter((_, i) => i !== index),
    }));
    if (editingItem?.quadrant === key && editingItem.index === index) {
      setEditingItem(null);
    }
  }

  function handleSaveInlineEdit() {
    if (!editingItem) return;
    const trimmed = editingItem.value.trim();
    if (!trimmed) {
      setEditingItem(null);
      return;
    }
    setSwot((prev) => ({
      ...prev,
      [editingItem.quadrant]: (prev[editingItem.quadrant] || []).map((item, i) =>
        i === editingItem.index ? trimmed : item
      ),
    }));
    setEditingItem(null);
  }

  function handleCopySwotMarkdown() {
    const lines = [
      `# Matriz SWOT - ${contextSummary?.companyName || store?.name || "Empresa"}`,
      contextSummary ? `Nicho: ${contextSummary.nicheLabel} | Região: ${contextSummary.locationLabel}` : "",
      "",
      "## Forças (Strengths)",
      ...(swot.strengths.length ? swot.strengths.map((s) => `- ${s}`) : ["- Nenhum ponto registrado"]),
      "",
      "## Fraquezas (Weaknesses)",
      ...(swot.weaknesses.length ? swot.weaknesses.map((s) => `- ${s}`) : ["- Nenhum ponto registrado"]),
      "",
      "## Oportunidades (Opportunities)",
      ...(swot.opportunities.length ? swot.opportunities.map((s) => `- ${s}`) : ["- Nenhum ponto registrado"]),
      "",
      "## Ameaças (Threats)",
      ...(swot.threats.length ? swot.threats.map((s) => `- ${s}`) : ["- Nenhum ponto registrado"]),
    ].filter((l) => l !== undefined);
    navigator.clipboard.writeText(lines.join("\n"));
    toast.success("Matriz SWOT copiada em Markdown.");
  }

  // ── SALVAR SWOT NO BANCO DE DADOS ──────────────────────────────────────────
  async function handleSave() {
    if (!storeId) {
      toast.error("Loja não autenticada.");
      return;
    }

    setIsSaving(true);
    try {
      await updateStoreBrandDna({
        data: {
          storeId,
          swot_analysis: swot,
        },
      });
      setAnalysisStatus("human_edited");
      setLastSaved(new Date());
      toast.success("Matriz SWOT salva por edição humana", {
        description: "Salvar uma matriz não comprova validade de mercado nem desempenho.",
      });
    } catch (err: any) {
      toast.error(err?.message || "Falha ao salvar Matriz SWOT.");
    } finally {
      setIsSaving(false);
    }
  }

  // ── GERAR COM INTELIGÊNCIA ARTIFICIAL COGNITIVA ───────────────────────────
  async function handleGenerateAI(targetQuadrant: QuadrantKey | "all" = "all") {
    if (!storeId) {
      toast.error("Loja não autenticada.");
      return;
    }

    setGeneratingScope(targetQuadrant);
    const labelScope =
      targetQuadrant === "all" ? "toda a matriz" : QUADRANTS[targetQuadrant].title;
    toast.info(`Consultor Estratégico IA analisando ${labelScope}...`, {
      description: contextSummary
        ? `Escopo ${contextSummary.nicheLabel} em ${contextSummary.locationLabel} com ${contextSummary.offeringsCount} oferta(s) e ${contextSummary.monitoredCompetitorsCount + contextSummary.regionalCompetitorsCount} concorrente(s).`
        : "Cruzando dados cadastrados da empresa, região e concorrentes.",
    });

    try {
      const newSwot = await generateAiSwotAnalysis({
        data: {
          storeId,
          mode: generationMode,
          targetQuadrant,
          focusInstruction: focusInstruction.trim() || undefined,
        },
      });

      setSwot({
        strengths: newSwot.strengths,
        weaknesses: newSwot.weaknesses,
        opportunities: newSwot.opportunities,
        threats: newSwot.threats,
      });
      setAnalysisStatus("ai_generated_draft");
      setLastSaved(new Date());
      toast.success("Rascunho SWOT gerado com contexto da empresa", {
        description: "Revise fatos e hipóteses antes de usar em decisões; não é previsão de desempenho.",
      });
    } catch (err: any) {
      toast.error(err?.message || "Falha ao gerar SWOT com IA.");
    } finally {
      setGeneratingScope(null);
    }
  }

  const isGenerating = generatingScope !== null;

  // ── RENDERIZADOR DO QUADRANTE ─────────────────────────────────────────────
  function renderQuadrant(quadrantKey: QuadrantKey) {
    const meta = QUADRANTS[quadrantKey];
    const items = swot[quadrantKey] || [];
    const Icon = meta.icon;
    const isQuadrantLoading =
      generatingScope === "all" || generatingScope === quadrantKey;

    return (
      <div
        className={`flex flex-col rounded-xl border bg-card p-4 sm:p-5 transition-colors ${meta.borderClass}`}
      >
        {/* Cabeçalho do Quadrante */}
        <div className="flex items-start justify-between gap-3 border-b border-border/40 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.colorClass}`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold tracking-tight text-foreground">
                  {meta.title}
                </h3>
                <Badge variant="outline" className="text-xs uppercase font-mono">
                  {meta.badge}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">{meta.factorType}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isGenerating}
              onClick={() => handleGenerateAI(quadrantKey)}
              className="min-h-11 h-11 px-3 text-xs gap-1"
              title={`Gerar ${meta.title} com IA`}
            >
              <Zap
                className={`h-3.5 w-3.5 ${
                  isQuadrantLoading ? "animate-spin motion-reduce:animate-none" : ""
                }`}
              />
              <span className="hidden sm:inline">IA</span>
            </Button>
            <Badge variant="secondary" className="text-xs font-mono tabular-nums">
              {items.length}
            </Badge>
          </div>
        </div>

        <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
          {meta.subtitle}
        </p>

        {/* Lista de Itens (linhas limpas sem card dentro de card) */}
        <div className="flex-1 py-3 overflow-y-auto max-h-96 divide-y divide-border/40">
          {isQuadrantLoading ? (
            <div className="space-y-3 py-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-3/4" />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground">
              <p className="text-xs">Nenhum ponto registrado.</p>
              <p className="text-xs mt-1">
                Use o botão IA acima ou adicione manualmente abaixo.
              </p>
            </div>
          ) : (
            items.map((item, idx) => {
              const isHypothesis = /^hip[oó]tese\s*:/i.test(item.trim());
              const isEditing =
                editingItem?.quadrant === quadrantKey && editingItem.index === idx;

              return (
                <div
                  key={idx}
                  className="group flex items-start justify-between gap-2 py-3 px-1 text-xs transition-colors hover:bg-muted/30 rounded-md"
                >
                  {isEditing ? (
                    <div className="flex items-center gap-2 flex-1">
                      <Input
                        value={editingItem.value}
                        onChange={(e) =>
                          setEditingItem({
                            quadrant: quadrantKey,
                            index: idx,
                            value: e.target.value,
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleSaveInlineEdit();
                          } else if (e.key === "Escape") {
                            setEditingItem(null);
                          }
                        }}
                        autoFocus
                        className="h-11 text-xs bg-background"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={handleSaveInlineEdit}
                        className="min-h-11 min-w-11 h-11 w-11 p-0"
                        title="Confirmar edição"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingItem(null)}
                        className="min-h-11 min-w-11 h-11 w-11 p-0"
                        title="Cancelar edição"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <span className="font-mono text-xs text-muted-foreground mt-1 tabular-nums shrink-0">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="flex-1 min-w-0 space-y-1">
                          <span className="leading-relaxed text-foreground font-medium break-words block">
                            {item}
                          </span>
                          {isHypothesis && (
                            <Badge variant="outline" className="text-2xs font-normal text-warning-strong">
                              Hipótese para revisão
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingItem({
                              quadrant: quadrantKey,
                              index: idx,
                              value: item,
                            })
                          }
                          className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          title="Editar ponto"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(quadrantKey, idx)}
                          className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          title="Remover ponto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Campo de Inserção Rápida */}
        <div className="border-t border-border/40 pt-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddItem(quadrantKey);
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={newItemText[quadrantKey] || ""}
              onChange={(e) =>
                setNewItemText((prev) => ({ ...prev, [quadrantKey]: e.target.value }))
              }
              placeholder={`Adicionar em ${meta.title}...`}
              className="h-11 sm:h-9 text-xs border-border/40 bg-background"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={!newItemText[quadrantKey]?.trim()}
              className="h-11 w-11 sm:h-9 sm:w-9 p-0 shrink-0"
              title="Adicionar"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-full bg-background text-foreground pb-24">
      {/* ── BARRA SUPERIOR ── */}
      <div className="sticky top-0 z-20 border-b border-border/40 bg-card">
        <div className="w-full px-4 sm:px-6 py-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                  Planejamento Estratégico
                </span>
                {lastSaved && (
                  <span className="text-xs text-muted-foreground flex items-center gap-1 tabular-nums">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    Salvo {lastSaved.toLocaleTimeString("pt-BR")}
                  </span>
                )}
              </div>
              <h1 className="text-xl font-semibold tracking-tight mt-1 text-foreground">
                Matriz SWOT Estratégica
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                Rascunho qualitativo ancorado nos dados cadastrados da empresa, região, catálogo e concorrentes.
              </p>
              {analysisStatus === "ai_generated_draft" && (
                <p className="mt-2 text-xs text-warning-strong">
                  Rascunho de IA · requer revisão humana · não validado por resultados reais.
                </p>
              )}
              {analysisStatus === "legacy_unverified" && (
                <p className="mt-2 text-xs text-warning-strong">
                  Dados legados sem proveniência verificável; revise antes de usar.
                </p>
              )}
              {analysisStatus === "not_created" && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Ainda não há análise salva. Os campos vazios não significam ausência de forças ou riscos.
                </p>
              )}
              {analysisStatus === "human_edited" && (
                <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">
                  Matriz editada e salva por pessoa; isso não comprova validação de mercado.
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Seletor de Modo: Complementar vs Substituir */}
              <div
                role="group"
                aria-label="Modo de geração da IA"
                className="inline-flex items-center rounded-lg border border-border/60 bg-background p-1"
              >
                <button
                  type="button"
                  onClick={() => setGenerationMode("complement")}
                  className={`min-h-11 h-11 px-3 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    generationMode === "complement"
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Complementar
                </button>
                <button
                  type="button"
                  onClick={() => setGenerationMode("replace")}
                  className={`min-h-11 h-11 px-3 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    generationMode === "replace"
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Substituir
                </button>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowFocusInput((v) => !v)}
                className="h-11 px-3 rounded-lg text-xs font-medium gap-2"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Direcionar foco
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleCopySwotMarkdown}
                className="h-11 px-3 rounded-lg text-xs font-medium gap-2"
              >
                <Copy className="w-3.5 h-3.5" />
                Copiar
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleGenerateAI("all")}
                disabled={isGenerating}
                className="h-11 px-4 rounded-lg text-xs font-medium gap-2"
              >
                <Zap className={`w-3.5 h-3.5 ${isGenerating ? "animate-spin motion-reduce:animate-none" : ""}`} />
                {isGenerating ? "Analisando Empresa..." : "Gerar com IA"}
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={handleSave}
                disabled={isSaving}
                className="h-11 px-4 rounded-lg text-xs font-medium gap-2"
              >
                <Save className={`w-3.5 h-3.5 ${isSaving ? "animate-spin motion-reduce:animate-none" : ""}`} />
                {isSaving ? "Salvando..." : "Salvar Matriz"}
              </Button>
            </div>
          </div>

          {/* Foco opcional e atalhos de módulo */}
          {showFocusInput && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-border/40">
              <Input
                value={focusInstruction}
                onChange={(e) => setFocusInstruction(e.target.value)}
                placeholder="Ex: Focar em excursões rodoviárias regionais ou campanhas de baixa temporada..."
                className="h-11 sm:h-9 text-xs bg-background flex-1"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handleGenerateAI("all")}
                disabled={isGenerating}
                className="h-11 sm:h-9 px-4 text-xs shrink-0"
              >
                Aplicar e Gerar
              </Button>
            </div>
          )}

          <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground">
            <span>Ecossistema conectado:</span>
            <Link
              to="/workspace/marketing/canvas-bmc"
              className="inline-flex items-center gap-1 hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              Modelo BMC
              <ArrowUpRight className="size-3" />
            </Link>
            <Link
              to="/workspace/inteligencia/radar"
              className="inline-flex items-center gap-1 hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              Radar de Concorrentes
              <ArrowUpRight className="size-3" />
            </Link>
            <Link
              to="/workspace/marketing/briefing"
              className="inline-flex items-center gap-1 hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              Briefing IA
              <ArrowUpRight className="size-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* ── CONTEXTO EMPRESARIAL & REGIONAL PARA IA ── */}
      <div className="w-full px-4 sm:px-6 pt-6 space-y-6">
        <CompanyAiContextBar
          summary={contextSummary}
          isLoading={isRefreshingContext}
          onRefresh={handleRefreshContext}
        />

        {/* ── GRID 2X2 DE QUADRANTES ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {renderQuadrant("strengths")}
          {renderQuadrant("weaknesses")}
          {renderQuadrant("opportunities")}
          {renderQuadrant("threats")}
        </div>
      </div>
    </div>
  );
}
