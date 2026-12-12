import React, { useState, useEffect } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  Target,
  Zap,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  Users,
  Layers,
  Wrench,
  HeartHandshake,
  Truck,
  Building2,
  DollarSign,
  Receipt,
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
import { getCompanyAiContextSummary } from "@/services/company-ai-context.functions";
import type { CompanyAiContextSummaryDTO } from "@/lib/ai/niche-strategic-scopes";
import {
  getStoreBmc,
  saveStoreBmc,
  generateAiBmcFromStore,
  type StoreBmcDTO,
  type BmcBlockItem,
} from "@/services/canvas-bmc.functions";

export const Route = createFileRoute("/workspace/marketing/canvas-bmc")({
  head: () => ({ meta: [{ title: "Business Model Canvas | Waesy" }] }),
  loader: async () => {
    try {
      const store = await getStoreSettings();
      if (!store?.id) {
        return {
          store: null,
          initialBmc: null,
          contextSummary: null as CompanyAiContextSummaryDTO | null,
          loadError: null as string | null,
        };
      }
      const [bmcData, contextSummary] = await Promise.all([
        getStoreBmc({ data: { storeId: store.id } }),
        getCompanyAiContextSummary({ data: { storeId: store.id } }).catch(() => null),
      ]);
      return {
        store,
        initialBmc: bmcData?.bmc || null,
        contextSummary,
        loadError: null as string | null,
      };
    } catch (err: any) {
      console.error("[loader:workspace.marketing.canvas-bmc] Falha ao carregar dados:", err);
      return {
        store: null,
        initialBmc: null,
        contextSummary: null as CompanyAiContextSummaryDTO | null,
        loadError: err?.message || "Não foi possível carregar o Business Model Canvas.",
      };
    }
  },
  component: BusinessModelCanvasPage,
});

const DEFAULT_BMC: StoreBmcDTO = {
  key_partners: [],
  key_activities: [],
  key_resources: [],
  value_propositions: [],
  customer_relationships: [],
  channels: [],
  customer_segments: [],
  cost_structure: [],
  revenue_streams: [],
  confidence: null,
  edited_by_human: false,
};

type BmcKey = keyof Omit<StoreBmcDTO, "generated_by_job_id" | "ai_model" | "confidence" | "edited_by_human">;

interface BlockMeta {
  key: BmcKey;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const BLOCKS_META: Record<BmcKey, BlockMeta> = {
  key_partners: {
    key: "key_partners",
    title: "Parcerias-Chave",
    subtitle: "Quem ajuda a viabilizar o negócio",
    icon: Building2,
  },
  key_activities: {
    key: "key_activities",
    title: "Atividades-Chave",
    subtitle: "Ações essenciais de entrega",
    icon: Wrench,
  },
  key_resources: {
    key: "key_resources",
    title: "Recursos-Chave",
    subtitle: "Ativos vitais (físicos, tech, equipe)",
    icon: Layers,
  },
  value_propositions: {
    key: "value_propositions",
    title: "Propostas de Valor",
    subtitle: "Problemas reais que solucionamos",
    icon: Target,
  },
  customer_relationships: {
    key: "customer_relationships",
    title: "Relacionamento",
    subtitle: "Como interagimos e retemos clientes",
    icon: HeartHandshake,
  },
  channels: {
    key: "channels",
    title: "Canais",
    subtitle: "Pontos de contato e entrega",
    icon: Truck,
  },
  customer_segments: {
    key: "customer_segments",
    title: "Segmentos de Clientes",
    subtitle: "Para quem estamos criando valor",
    icon: Users,
  },
  cost_structure: {
    key: "cost_structure",
    title: "Estrutura de Custos",
    subtitle: "Principais despesas operacionais",
    icon: Receipt,
  },
  revenue_streams: {
    key: "revenue_streams",
    title: "Fontes de Receita",
    subtitle: "Como o negócio monetiza",
    icon: DollarSign,
  },
};

export function BusinessModelCanvasPage() {
  const router = useRouter();
  const { store, initialBmc, contextSummary: initialContextSummary, loadError } =
    (Route.useLoaderData() as any) || {};
  const storeId = store?.id || "";

  const [bmc, setBmc] = useState<StoreBmcDTO>(initialBmc || DEFAULT_BMC);
  const [contextSummary, setContextSummary] = useState<CompanyAiContextSummaryDTO | null>(
    initialContextSummary || null
  );
  const [isRefreshingContext, setIsRefreshingContext] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationMode, setGenerationMode] = useState<"complement" | "replace">(() => {
    const cur = initialBmc || DEFAULT_BMC;
    const hasAny = (Object.keys(BLOCKS_META) as BmcKey[]).some((k) => (cur[k] || []).length > 0);
    return hasAny ? "complement" : "replace";
  });
  const [showFocusInput, setShowFocusInput] = useState(false);
  const [focusInstruction, setFocusInstruction] = useState("");
  const [editingItem, setEditingItem] = useState<{
    block: BmcKey;
    itemId: string;
    value: string;
  } | null>(null);
  const [newItemText, setNewItemText] = useState<Record<string, string>>({});
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  useEffect(() => {
    if (initialBmc) {
      setBmc(initialBmc);
    }
  }, [initialBmc]);

  useEffect(() => {
    setContextSummary(initialContextSummary || null);
  }, [initialContextSummary]);

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState
          title="Erro ao carregar Modelo BMC"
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

  // ── AÇÕES DE MANIPULAÇÃO ──────────────────────────────────────────────────
  function handleAddItem(key: BmcKey) {
    const text = (newItemText[key] || "").trim();
    if (!text) return;

    const newItem: BmcBlockItem = {
      id: `${key}-${Date.now()}`,
      text,
      confidence: null,
    };

    setBmc((prev) => ({
      ...prev,
      [key]: [...(prev[key] || []), newItem],
      edited_by_human: true,
    }));

    setNewItemText((prev) => ({ ...prev, [key]: "" }));
  }

  function handleRemoveItem(key: BmcKey, itemId: string) {
    setBmc((prev) => ({
      ...prev,
      [key]: (prev[key] || []).filter((item) => item.id !== itemId),
      edited_by_human: true,
    }));
    if (editingItem?.block === key && editingItem.itemId === itemId) {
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
    setBmc((prev) => ({
      ...prev,
      [editingItem.block]: (prev[editingItem.block] || []).map((item) =>
        item.id === editingItem.itemId ? { ...item, text: trimmed } : item
      ),
      edited_by_human: true,
    }));
    setEditingItem(null);
  }

  // ── SALVAR BMC NO BANCO DE DADOS ──────────────────────────────────────────
  async function handleSave() {
    if (!storeId) {
      toast.error("Loja não autenticada.");
      return;
    }

    setIsSaving(true);
    try {
      await saveStoreBmc({
        data: {
          storeId,
          bmc,
        },
      });
      setLastSaved(new Date());
      toast.success("Business Model Canvas salvo com sucesso!");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao salvar Canvas.");
    } finally {
      setIsSaving(false);
    }
  }

  // ── GERAR COM INTELIGÊNCIA ARTIFICIAL ─────────────────────────────────────
  async function handleGenerateAI() {
    if (!storeId) {
      toast.error("Loja não autenticada.");
      return;
    }

    setIsGenerating(true);
    toast.info("Gerando rascunho de BMC com IA...", {
      description: contextSummary
        ? `Escopo ${contextSummary.nicheLabel} em ${contextSummary.locationLabel} com ${contextSummary.offeringsCount} oferta(s).`
        : "A IA usa os dados cadastrados; hipóteses precisam de revisão humana.",
    });

    try {
      const generated = await generateAiBmcFromStore({
        data: {
          storeId,
          mode: generationMode,
          focusInstruction: focusInstruction.trim() || undefined,
        },
      });
      setBmc(generated);
      setLastSaved(new Date());
      toast.success("Rascunho do BMC gerado. Revise os itens antes de usar como decisão.");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao gerar BMC com IA. Verifique as credenciais no cofre.");
    } finally {
      setIsGenerating(false);
    }
  }

  // ── RENDERIZADOR DE BLOCO INDIVIDUAL ──────────────────────────────────────
  function renderBlock(key: BmcKey, extraClass = "") {
    const meta = BLOCKS_META[key];
    const items = bmc[key] || [];
    const Icon = meta.icon;

    return (
      <div
        className={`flex flex-col rounded-xl border border-border/70 bg-card p-4 transition-colors hover:border-border ${extraClass}`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-border/40 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                {meta.title}
              </h3>
              <p className="text-xs text-muted-foreground">{meta.subtitle}</p>
            </div>
          </div>
          <Badge variant="secondary" className="text-xs font-mono tabular-nums shrink-0">
            {items.length}
          </Badge>
        </div>

        {/* Lista de Itens (sem card dentro de card) */}
        <div className="flex-1 py-2 overflow-y-auto max-h-80 divide-y divide-border/40">
          {isGenerating ? (
            <div className="space-y-3 py-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-4/5" />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-6 text-center text-muted-foreground">
              <p className="text-xs">Nenhum item adicionado.</p>
              <p className="text-xs mt-1">Use a IA ou digite abaixo.</p>
            </div>
          ) : (
            items.map((item) => {
              const isEditing = editingItem?.block === key && editingItem.itemId === item.id;
              return (
                <div
                  key={item.id}
                  className="group py-3 px-1 text-xs transition-colors hover:bg-muted/30 rounded-md"
                >
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <Input
                        value={editingItem.value}
                        onChange={(e) =>
                          setEditingItem({
                            block: key,
                            itemId: item.id,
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
                      <div className="flex items-start justify-between gap-2">
                        <span className="leading-relaxed text-foreground font-medium flex-1 break-words">
                          {item.text}
                        </span>
                        <div className="flex items-center gap-1 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingItem({
                                block: key,
                                itemId: item.id,
                                value: item.text,
                              })
                            }
                            className="inline-flex items-center justify-center min-h-11 min-w-11 rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            title="Editar item"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(key, item.id)}
                            className="inline-flex items-center justify-center min-h-11 min-w-11 rounded text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            title="Remover item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      {item.evidence && (
                        <p className="mt-2 text-xs text-muted-foreground italic break-words">
                          Fonte: {item.evidence}
                        </p>
                      )}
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
              handleAddItem(key);
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={newItemText[key] || ""}
              onChange={(e) =>
                setNewItemText((prev) => ({ ...prev, [key]: e.target.value }))
              }
              placeholder="Adicionar item..."
              className="h-11 sm:h-8 text-xs border-border/40 bg-background"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={!newItemText[key]?.trim()}
              className="h-11 w-11 sm:h-8 sm:w-8 p-0 shrink-0"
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
      {/* ── BARRA SUPERIOR SILENCIOSA ── */}
      <div className="sticky top-0 z-20 border-b border-border/40 bg-card">
        <div className="w-full px-4 sm:px-6 py-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                Modelo de Negócio
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                {lastSaved && (
                  <span className="text-xs text-muted-foreground flex items-center gap-1 tabular-nums">
                    <CheckCircle2 className="size-3.5 text-emerald-700 dark:text-emerald-400" />
                    Salvo {lastSaved.toLocaleTimeString("pt-BR")}
                  </span>
                )}
                {!bmc.edited_by_human && Object.keys(BLOCKS_META).some((key) => ((bmc as any)[key] || []).length > 0) && (
                  <Badge variant="destructive" className="text-xs">
                    Rascunho não validado
                  </Badge>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div
                role="group"
                aria-label="Modo de geração do BMC"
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
                variant="outline"
                size="sm"
                onClick={handleGenerateAI}
                disabled={isGenerating}
                className="h-11 px-4 rounded-lg text-xs font-medium gap-2"
              >
                <Zap className={`w-3.5 h-3.5 ${isGenerating ? "animate-spin motion-reduce:animate-none" : ""}`} />
                {isGenerating ? "Analisando Empresa..." : "Preencher com IA"}
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={handleSave}
                disabled={isSaving}
                className="h-11 px-4 rounded-lg text-xs font-medium gap-2"
              >
                <Save className={`w-3.5 h-3.5 ${isSaving ? "animate-spin motion-reduce:animate-none" : ""}`} />
                {isSaving ? "Salvando..." : "Salvar Canvas"}
              </Button>
            </div>
          </div>

          {showFocusInput && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-border/40">
              <Input
                value={focusInstruction}
                onChange={(e) => setFocusInstruction(e.target.value)}
                placeholder="Ex: Priorizar canal B2B corporativo ou recorrência mensal..."
                className="h-11 sm:h-9 text-xs bg-background flex-1"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleGenerateAI}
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
              to="/workspace/marketing/swot"
              className="inline-flex items-center gap-1 hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              Matriz SWOT
              <ArrowUpRight className="size-3" />
            </Link>
            <Link
              to="/workspace/inteligencia/radar"
              className="inline-flex items-center gap-1 hover:text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              Radar de Concorrentes
              <ArrowUpRight className="size-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* ── GRID CANÔNICO DE OSTERWALDER (5 COLUNAS SUPERIORES + 2 COLUNAS DE CUSTO/RECEITA) ── */}
      <div className="w-full px-4 sm:px-6 py-6 space-y-5">
        <CompanyAiContextBar
          summary={contextSummary}
          isLoading={isRefreshingContext}
          onRefresh={handleRefreshContext}
        />

        {/* PARTE SUPERIOR: 5 COLUNAS */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {/* COLUNA 1: Parcerias-Chave (Altura dupla) */}
          <div className="md:col-span-1 flex flex-col">
            {renderBlock("key_partners", "h-full min-h-96")}
          </div>

          {/* COLUNA 2: Atividades-Chave (superior) + Recursos-Chave (inferior) */}
          <div className="md:col-span-1 flex flex-col gap-4">
            {renderBlock("key_activities", "flex-1 min-h-56")}
            {renderBlock("key_resources", "flex-1 min-h-56")}
          </div>

          {/* COLUNA 3: Propostas de Valor (Centro - Altura dupla) */}
          <div className="md:col-span-1 flex flex-col">
            {renderBlock("value_propositions", "h-full min-h-96 border-primary/40 bg-card")}
          </div>

          {/* COLUNA 4: Relacionamento (superior) + Canais (inferior) */}
          <div className="md:col-span-1 flex flex-col gap-4">
            {renderBlock("customer_relationships", "flex-1 min-h-56")}
            {renderBlock("channels", "flex-1 min-h-56")}
          </div>

          {/* COLUNA 5: Segmentos de Clientes (Altura dupla) */}
          <div className="md:col-span-1 flex flex-col">
            {renderBlock("customer_segments", "h-full min-h-96")}
          </div>
        </div>

        {/* PARTE INFERIOR: ESTRUTURA DE CUSTOS & FONTES DE RECEITA (2 COLUNAS) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {renderBlock("cost_structure", "min-h-56")}
          {renderBlock("revenue_streams", "min-h-56")}
        </div>
      </div>
    </div>
  );
}
