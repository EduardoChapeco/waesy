import React, { useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Compass, Plus, Globe, Instagram, RefreshCw, Shield, Target, Layers, ArrowUpRight, CheckCircle2, ExternalLink, ChevronRight, TrendingUp, Sliders, DollarSign, AlertCircle, Palette, Eye, FileText, MapPin } from "lucide-react";
import { listCompetitors, createCompetitor, captureAndAnalyzeCompetitor, getStoreBrandDna, updateStoreBrandDna } from "@/services/market-radar.functions";
import { getStoreSettings } from "@/services/store.functions";
import { getUserSession } from "@/services/auth.functions";
import {
  checkSessionVerticalAccess,
  type VerticalAccessCheckResult,
} from "@/lib/architecture/vertical-entitlement";
import { Button } from "@/components/ui/button";
import { MarketCompetitorDTO, CompetitorSnapshotDTO, BrandDnaProfileDTO } from "@/types/squads-and-onboarding";

export const Route = createFileRoute("/workspace/inteligencia/radar")({
  head: () => ({ meta: [{ title: "Radar de Mercado e Brand DNA | Waesy" }] }),
  loader: async () => {
    try {
      const [session, store] = await Promise.all([
        getUserSession().catch(() => null),
        getStoreSettings().catch(() => null),
      ]);
      const effectiveUserId = session?.id || session?.user?.id || null;
      const activeStoreId = session?.store_id || session?.memberships?.[0]?.store_id || (store as any)?.id || null;
      const verticalAccess = checkSessionVerticalAccess(session, {
        pathname: "/workspace/inteligencia/radar",
      });
      if (effectiveUserId && activeStoreId && !verticalAccess.allowed) {
        return { store: null, verticalAccessDenied: verticalAccess };
      }
      return { store, verticalAccessDenied: null };
    } catch (err) {
      console.error("[loader:workspace.inteligencia.radar] Unhandled loader error:", err);
      return { store: null, verticalAccessDenied: null };
    }
  },
  component: MarketRadarPage,
});

export function MarketRadarPage() {
  const { store, verticalAccessDenied } = ((Route.useLoaderData?.() as {
    store?: any;
    verticalAccessDenied?: VerticalAccessCheckResult | null;
  }) || {});

  if (verticalAccessDenied) {
    return (
      <div className="min-h-96 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 sm:p-8 text-center space-y-4">
          <h2 className="text-lg font-bold text-foreground">
            Plano não ativo em {verticalAccessDenied.targetLabel}
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {verticalAccessDenied.reason}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
            <Button asChild className="w-full sm:w-auto h-11 min-h-11 px-5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace/configuracoes/planos">Ativar Waesy Pro</Link>
            </Button>
            <Button asChild variant="outline" className="w-full sm:w-auto h-11 min-h-11 px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace">Ir para meu Painel</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <MarketRadarAuthorizedView store={store} />;
}

function MarketRadarAuthorizedView({ store }: { store?: any }) {
  const storeId = store?.id || "";

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [competitors, setCompetitors] = useState<
    Array<MarketCompetitorDTO & { latest_snapshot?: CompetitorSnapshotDTO | null }>
  >([]);
  const [brandDna, setBrandDna] = useState<BrandDnaProfileDTO | null>(null);

  const [activeTab, setActiveTab] = useState<"radar" | "brand_dna" | "swot">("radar");
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedCompetitor, setSelectedCompetitor] = useState<
    (MarketCompetitorDTO & { latest_snapshot?: CompetitorSnapshotDTO | null }) | null
  >(null);

  // Formulário de novo concorrente
  const [newName, setNewName] = useState("");
  const [newWebsite, setNewWebsite] = useState("");
  const [newInstagram, setNewInstagram] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // ── CARREGAMENTO INICIAL DOS DADOS REAIS ─────────────────────────────────
  async function loadData() {
    if (!storeId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [comps, dna] = await Promise.all([
        listCompetitors({ data: { storeId } }),
        getStoreBrandDna({ data: { storeId } }),
      ]);
      setCompetitors(comps || []);
      setBrandDna(dna || null);
      if (comps && comps.length > 0 && !selectedCompetitor) {
        setSelectedCompetitor(comps[0]);
      }
    } catch (err: any) {
      console.error("Erro ao carregar inteligência de mercado:", err);
      setFeedback({
        type: "error",
        message: "Não foi possível carregar os dados reais do radar.",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [storeId]);

  // ── CRIAR NOVO CONCORRENTE ───────────────────────────────────────────────
  async function handleCreateCompetitor(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;

    setActionLoading("creating");
    try {
      const created = await createCompetitor({
        data: {
          storeId,
          name: newName.trim(),
          website_url: newWebsite.trim() || undefined,
          instagram_handle: newInstagram.trim() || undefined,
          notes: newNotes.trim() || undefined,
        },
      });

      await captureAndAnalyzeCompetitor({
        data: {
          competitorId: created.id,
          storeId,
        },
      });

      setFeedback({
        type: "success",
        message: `Concorrente "${created.name}" cadastrado e analisado com sucesso!`,
      });
      setShowAddModal(false);
      setNewName("");
      setNewWebsite("");
      setNewInstagram("");
      setNewNotes("");
      await loadData();
    } catch (err: any) {
      console.error("Erro ao criar concorrente:", err);
      setFeedback({
        type: "error",
        message: "Erro ao cadastrar concorrente. Tente novamente.",
      });
    } finally {
      setActionLoading(null);
    }
  }

  // ── RECAPTURAR E REANALISAR SNAPSHOT ─────────────────────────────────────
  async function handleRefreshSnapshot(competitorId: string) {
    setActionLoading(`analyzing-${competitorId}`);
    try {
      await captureAndAnalyzeCompetitor({
        data: {
          competitorId,
          storeId,
        },
      });
      setFeedback({
        type: "success",
        message: "Análise forense e extração de DNA atualizadas com sucesso!",
      });
      await loadData();
    } catch (err: any) {
      console.error("Erro ao atualizar análise:", err);
      setFeedback({
        type: "error",
        message: "Falha na análise do concorrente.",
      });
    } finally {
      setActionLoading(null);
    }
  }

  return (
    <div className="w-full min-h-full bg-background text-foreground pb-24">
      {/* ── HEADER EXECUTIVO COM SELO SILENCIOSO APPLE HIG ── */}
      <div className="border-b border-border/40 bg-card sticky top-0 z-20 rounded-xl">
        <div className="w-full px-4 sm:px-6 py-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                  Inteligência Competitiva
                </span>
                <span className="text-xs text-muted-foreground font-mono">
                  {competitors.length} concorrentes ativos
                </span>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight mt-1 text-foreground">
                Radar de Concorrentes e Brand DNA
              </h1>
              <p className="text-sm text-muted-foreground mt-1">
                Monitoramento de mercado, arquétipos e posicionamento estratégico.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                to={"/workspace/viabilidade" as any}
                className="h-11 px-4 inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold border border-primary/30 bg-primary/10 text-primary hover:bg-primary/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <MapPin className="w-4 h-4" />
                <span>Abrir Mapa Geomarketing & Cortex 360</span>
              </Link>

              <button
                type="button"
                onClick={() => loadData()}
                disabled={loading}
                className="h-11 px-4 inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium border border-border/60 bg-background hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`} />
                Atualizar
              </button>

              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="h-11 px-5 inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium bg-primary text-primary-foreground hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Plus className="w-4 h-4" />
                Adicionar Concorrente
              </button>
            </div>
          </div>

          {/* Abas Silenciosas */}
          <div className="flex flex-nowrap overflow-x-auto no-scrollbar tab-list items-center gap-6 mt-6 border-t border-border/20 pt-4">
            <button
              type="button"
              onClick={() => setActiveTab("radar")}
              className={`h-11 px-2 text-sm font-medium border-b-2 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                activeTab === "radar"
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Radar e Concorrentes
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("brand_dna")}
              className={`h-11 px-2 text-sm font-medium border-b-2 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                activeTab === "brand_dna"
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              DNA da Sua Marca (Arquétipos e Tom)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("swot")}
              className={`h-11 px-2 text-sm font-medium border-b-2 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                activeTab === "swot"
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              Matriz SWOT e Ganchos de Ataque
            </button>
          </div>
        </div>
      </div>

      {/* ── ALERTA DE FEEDBACK ── */}
      {feedback && (
        <div className="w-full px-0 sm:px-0 mt-4">
          <div
            className={`p-4 rounded-lg flex items-center justify-between border ${
              feedback.type === "success"
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                : "bg-destructive/10 text-destructive border-destructive/20"
            }`}
          >
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
              <p className="text-sm font-medium">{feedback.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="h-11 px-3 rounded-lg text-xs underline opacity-80 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* ── CONTEÚDO PRINCIPAL ── */}
      <div className="w-full px-0 sm:px-0 mt-6">
        {loading ? (
          <div className="h-96 flex flex-col items-center justify-center text-muted-foreground">
            <RefreshCw className="w-8 h-8 animate-spin motion-reduce:animate-none mb-3 text-primary" />
            <p className="text-sm font-medium">Carregando inteligência competitiva e DNA de marca...</p>
          </div>
        ) : (
          <>
            {/* ── ABA 1: RADAR DE CONCORRENTES ── */}
            {activeTab === "radar" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* Coluna Esquerda: Lista de Concorrentes */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                      Concorrentes Monitorados ({competitors.length})
                    </h2>
                  </div>

                  {competitors.length === 0 ? (
                    <div className="p-8 border border-dashed border-border/60 rounded-lg text-center bg-card">
                      <Compass className="w-8 h-8 mx-auto text-muted-foreground mb-2 opacity-60" />
                      <p className="text-sm font-medium text-foreground">Nenhum concorrente cadastrado</p>
                      <p className="text-xs text-muted-foreground mt-1 mb-4">
                        Adicione o site ou Instagram dos seus principais concorrentes para extrair dados.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowAddModal(true)}
                        className="h-11 px-4 inline-flex items-center gap-2 rounded-lg text-xs font-medium bg-primary text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Cadastrar Primeiro Concorrente
                      </button>
                    </div>
                  ) : (
                    competitors.map((comp) => {
                      const isSelected = selectedCompetitor?.id === comp.id;
                      const snap = comp.latest_snapshot;
                      const dna = snap?.extracted_dna;

                      return (
                        <div
                          key={comp.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedCompetitor(comp)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") setSelectedCompetitor(comp);
                          }}
                          className={`p-4 rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            isSelected
                              ? "bg-card border-primary/50 shadow-xs ring-1 ring-primary/20"
                              : "bg-card border-border/50 hover:bg-card hover:border-border"
                          }`}
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <h3 className="text-base font-semibold text-foreground tracking-tight">
                                {comp.name}
                              </h3>
                              <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                                {comp.website_url && (
                                  <span className="flex items-center gap-1 hover:text-foreground">
                                    <Globe className="w-3 h-3" />
                                    {new URL(comp.website_url).hostname}
                                  </span>
                                )}
                                {comp.instagram_handle && (
                                  <span className="flex items-center gap-1 hover:text-foreground">
                                    <Instagram className="w-3 h-3" />
                                    @{comp.instagram_handle}
                                  </span>
                                )}
                              </div>
                            </div>

                            <span
                              className={`text-xs font-medium px-2 py-1 rounded-md uppercase tracking-wider ${
                                snap?.pricing_signals?.tier === "luxury"
                                  ? "bg-warning/10 text-warning-strong border border-warning/20"
                                  : snap?.pricing_signals?.tier === "premium"
                                  ? "bg-purple-500/10 text-purple-500 border border-purple-500/20"
                                  : "bg-blue-500/10 text-blue-500 border border-blue-500/20"
                              }`}
                            >
                              {snap?.pricing_signals?.tier || "Em análise"}
                            </span>
                          </div>

                          {dna && (
                            <div className="mt-3 pt-3 border-t border-border/30 flex items-center justify-between text-xs">
                              <span className="text-muted-foreground font-medium">
                                Arquétipo hipotético: <strong className="text-foreground">{dna.brand_archetype || "Não inferido"}</strong>
                              </span>
                              <div className="flex items-center gap-2">
                                {dna.color_palette.slice(0, 4).map((c, idx) => (
                                  <span
                                    key={idx}
                                    className="px-2 py-1 rounded bg-muted text-foreground font-mono text-xs border border-border/40"
                                    title={c}
                                  >
                                    {c}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Coluna Direita: Análise Forense & Detalhes do Concorrente Selecionado */}
                <div className="lg:col-span-7">
                  {selectedCompetitor ? (
                    <div className="bg-card border border-border/50 rounded-lg p-6 shadow-xs space-y-6">
                      <div className="flex items-start justify-between border-b border-border/30 pb-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <h2 className="text-xl font-bold tracking-tight text-foreground">
                              {selectedCompetitor.name}
                            </h2>
                            <span className="text-xs px-2 py-1 rounded-md bg-muted text-muted-foreground">
                              ID: {selectedCompetitor.id.slice(0, 8)}...
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            Última captura da fonte:{" "}
                            {selectedCompetitor.latest_snapshot?.captured_at
                              ? new Date(selectedCompetitor.latest_snapshot.captured_at).toLocaleString("pt-BR")
                              : "Pendente"}
                          </p>
                          {selectedCompetitor.latest_snapshot?.analysis_status === "ai_generated_draft" && (
                            <p className="mt-2 text-xs text-warning-strong ">
                              Rascunho de IA · baseado em uma captura pública · requer revisão · não comprova desempenho do concorrente.
                            </p>
                          )}
                          {selectedCompetitor.latest_snapshot?.analysis_status === "legacy_unverified" && (
                            <p className="mt-2 text-xs text-warning-strong ">
                              Snapshot legado sem proveniência verificável; trate como não validado.
                            </p>
                          )}
                          {selectedCompetitor.latest_snapshot?.source_url && (
                            <a className="mt-2 inline-flex items-center h-11 text-xs text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" href={selectedCompetitor.latest_snapshot.source_url} target="_blank" rel="noreferrer">
                              Abrir fonte capturada
                            </a>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRefreshSnapshot(selectedCompetitor.id)}
                          disabled={actionLoading === `analyzing-${selectedCompetitor.id}`}
                          className="h-11 px-4 inline-flex items-center gap-2 rounded-lg text-xs font-medium border border-border/60 hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              actionLoading === `analyzing-${selectedCompetitor.id}` ? "animate-spin motion-reduce:animate-none" : ""
                            }`}
                          />
                          Reanalisar Agora
                        </button>
                      </div>

                      {/* Dados observados e rascunho analítico do snapshot */}
                      {selectedCompetitor.latest_snapshot ? (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="p-4 rounded-lg bg-muted/20 border border-border/40">
                              <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider block">
                                Posicionamento de Preço
                              </span>
                              <span className="text-base font-bold text-foreground capitalize mt-1 block">
                                {selectedCompetitor.latest_snapshot.pricing_signals.tier || "Não observado"}
                              </span>
                              <span className="text-xs text-muted-foreground mt-1 block">
                                {selectedCompetitor.latest_snapshot.pricing_signals.average_ticket_estimate == null
                                  ? "Ticket médio não observado"
                                  : `Preço médio calculado de itens visíveis: R$ ${selectedCompetitor.latest_snapshot.pricing_signals.average_ticket_estimate.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`}
                              </span>
                            </div>

                            <div className="p-4 rounded-lg bg-muted/20 border border-border/40">
                              <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider block">
                                Intensidade Promocional
                              </span>
                              <span className="text-base font-bold text-foreground capitalize mt-1 block">
                                {selectedCompetitor.latest_snapshot.pricing_signals.promotional_intensity || "Não observado"}
                              </span>
                              <span className="text-xs text-muted-foreground mt-1 block">
                                {selectedCompetitor.latest_snapshot.pricing_signals.promotional_intensity
                                  ? "Interpretação qualitativa da página, não medida de vendas"
                                  : "Sinais promocionais não observados"}
                              </span>
                            </div>

                            <div className="p-4 rounded-lg bg-muted/20 border border-border/40">
                              <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider block">
                                Arquétipo Dominante
                              </span>
                              <span className="text-base font-bold text-foreground mt-1 block">
                                {selectedCompetitor.latest_snapshot.extracted_dna.brand_archetype || "Não inferido"}
                              </span>
                              <span className="text-xs text-muted-foreground mt-1 block">
                                Hipótese de comunicação; não é perfil de clientes observado
                              </span>
                            </div>
                          </div>

                          <div className="space-y-3">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Hipótese de diferenciação para revisar
                            </h3>
                            <div className="p-4 rounded-lg bg-primary/5 border border-primary/15 text-sm text-foreground leading-relaxed">
                              {selectedCompetitor.latest_snapshot.extracted_dna.differentiation_gap || "Não gerada: evidência insuficiente."}
                            </div>
                          </div>

                          <div className="space-y-3">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Sinais que a IA interpretou como possíveis fragilidades (hipóteses)
                            </h3>
                            <div className="space-y-2">
                              {selectedCompetitor.latest_snapshot.extracted_dna.weaknesses.map((w, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-start gap-3 text-xs text-muted-foreground p-3 rounded-lg bg-card border border-border/30"
                                >
                                  <AlertCircle className="w-4 h-4 text-warning-strong shrink-0 mt-1" />
                                  <span>{w}</span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-3">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Rascunhos de mensagens inspirados na captura (não são campanhas validadas)
                            </h3>
                            <div className="space-y-2">
                              {selectedCompetitor.latest_snapshot.marketing_hooks.map((h, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between p-3 rounded-lg bg-muted/10 border border-border/40 text-xs"
                                >
                                  <span className="font-medium text-foreground">&ldquo;{h}&rdquo;</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(h);
                                      setFeedback({ type: "success", message: "Gancho copiado para a área de transferência!" });
                                    }}
                                    className="h-11 px-3 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                  >
                                    Copiar
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="text-center py-12">
                          <p className="text-sm text-muted-foreground mb-4">
                            Nenhum snapshot ou análise capturada para este concorrente ainda.
                          </p>
                          <button
                            type="button"
                            onClick={() => handleRefreshSnapshot(selectedCompetitor.id)}
                            className="h-11 px-5 inline-flex items-center gap-2 rounded-lg text-sm font-medium bg-primary text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <RefreshCw className="w-4 h-4" />
                            Iniciar Análise Forense
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="bg-card border border-border/40 rounded-lg p-12 text-center text-muted-foreground">
                      <p className="text-sm">Selecione um concorrente ao lado para ver a análise completa.</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── ABA 2: BRAND DNA DA SUA MARCA ── */}
            {activeTab === "brand_dna" && brandDna && (
              <div className="w-full space-y-8">
                <div className="bg-card border border-border/50 rounded-lg p-6 shadow-xs space-y-6">
                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-foreground">
                      Identidade Canônica da Sua Loja
                    </h2>
                    <p className="text-xs text-muted-foreground mt-1">
                      Diretrizes semióticas, arquétipo de Jung e escala estética utilizadas por todos os squads de IA.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-border/30">
                    <div className="space-y-4">
                      <div>
                        <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block mb-2">
                          Arquétipo Primário de Jung
                        </label>
                        <div className="p-4 rounded-lg bg-muted/20 border border-border/40">
                          <span className="text-lg font-bold text-foreground block">
                            {brandDna.archetype}
                          </span>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                            {brandDna.archetype_justification}
                          </p>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block mb-2">
                          Tom de Voz Oficial
                        </label>
                        <div className="p-4 rounded-lg bg-muted/20 border border-border/40 text-sm font-medium text-foreground">
                          {brandDna.tone_of_voice}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block mb-2">
                          Paleta Cromática Oficial (Apple HIG)
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 p-4 rounded-lg bg-muted/20 border border-border/40">
                          {Object.entries(brandDna.color_palette).map(([key, val]) => (
                            <div key={key} className="text-center p-2 rounded-lg border border-border/30 bg-card">
                              <span className="text-xs uppercase font-semibold text-muted-foreground block">
                                {key}
                              </span>
                              <span className="text-xs font-mono text-foreground block mt-1">
                                {val}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block mb-2">
                          Palavras Proibidas (Filtro Antijargão)
                        </label>
                        <div className="flex flex-wrap gap-2 p-4 rounded-lg bg-muted/20 border border-border/40">
                          {brandDna.forbidden_words.map((w, idx) => (
                            <span
                              key={idx}
                              className="px-3 py-1 rounded-md text-xs font-medium bg-destructive/10 text-destructive border border-destructive/20"
                            >
                              {w}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── ABA 3: MATRIZ SWOT & GANCHOS DOS 7 PECADOS ── */}
            {activeTab === "swot" && brandDna && (
              <div className="w-full space-y-8">
                <div className="bg-card border border-border/50 rounded-lg p-6 shadow-xs space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold tracking-tight text-foreground">
                        Matriz SWOT Estratégica
                      </h2>
                      <p className="text-xs text-muted-foreground mt-1">
                        Diagnóstico competitivo cruzado com os dados cadastrados da empresa, região e concorrentes monitorados.
                      </p>
                    </div>
                    <Button asChild variant="outline" className="h-11 min-h-11 px-4 text-xs font-medium gap-2 shrink-0">
                      <Link to="/workspace/marketing/swot">
                        Editar e Gerar com IA
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-lg bg-emerald-500/5 border border-emerald-500/20 space-y-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">
                        Forças (Strengths)
                      </span>
                      <ul className="space-y-2 text-xs text-foreground">
                        {brandDna.swot_analysis.strengths.map((s, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-emerald-500 font-bold">•</span>
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-lg bg-warning/5 border border-warning/20 space-y-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-warning-strong  block">
                        Fraquezas (Weaknesses)
                      </span>
                      <ul className="space-y-2 text-xs text-foreground">
                        {brandDna.swot_analysis.weaknesses.map((w, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-warning-strong font-bold">•</span>
                            <span>{w}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-lg bg-blue-500/5 border border-blue-500/20 space-y-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 block">
                        Oportunidades (Opportunities)
                      </span>
                      <ul className="space-y-2 text-xs text-foreground">
                        {brandDna.swot_analysis.opportunities.map((o, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-blue-500 font-bold">•</span>
                            <span>{o}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 rounded-lg bg-destructive/5 border border-destructive/20 space-y-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-destructive block">
                        Ameaças (Threats)
                      </span>
                      <ul className="space-y-2 text-xs text-foreground">
                        {brandDna.swot_analysis.threats.map((t, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-destructive font-bold">•</span>
                            <span>{t}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="bg-card border border-border/50 rounded-lg p-6 shadow-xs space-y-6">
                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-foreground">
                      Ganchos Psicológicos (Os 7 Pecados Capitais)
                    </h2>
                    <p className="text-xs text-muted-foreground mt-1">
                      Gatilhos subconscientes de alta conversão pré-configurados para a sua marca.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {Object.entries(brandDna.seven_sins_triggers).map(([sin, copy]) => (
                      <div
                        key={sin}
                        className="p-4 rounded-lg bg-muted/20 border border-border/40 space-y-2"
                      >
                        <span className="text-xs font-bold uppercase tracking-wider text-primary block">
                          {sin}
                        </span>
                        <p className="text-xs text-foreground leading-relaxed">&ldquo;{copy}&rdquo;</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ── MODAL DE ADICIONAR CONCORRENTE ── */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-overlay flex items-end sm:items-center justify-center p-0 sm:p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setShowAddModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-card border-t sm:border border-border rounded-t-lg sm:rounded-lg p-5 sm:p-6 max-w-md w-full max-h-screen overflow-y-auto no-scrollbar space-y-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div>
              <h3 className="text-lg font-bold text-foreground tracking-tight">
                Cadastrar Novo Concorrente
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                O robô executará uma análise forense instantânea de DNA, preços e posicionamento.
              </p>
            </div>

            <form onSubmit={handleCreateCompetitor} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Nome do Concorrente *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Burger King Centro, Padaria Real"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full h-11 px-4 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Website URL
                </label>
                <input
                  type="url"
                  placeholder="https://exemplo.com.br"
                  value={newWebsite}
                  onChange={(e) => setNewWebsite(e.target.value)}
                  className="w-full h-11 px-4 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Instagram Handle
                </label>
                <input
                  type="text"
                  placeholder="@nomedamarca"
                  value={newInstagram}
                  onChange={(e) => setNewInstagram(e.target.value)}
                  className="w-full h-11 px-4 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground block mb-1">
                  Observações Estratégicas
                </label>
                <textarea
                  rows={2}
                  placeholder="Ex: Ponto forte em delivery nos fins de semana..."
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="w-full p-3 rounded-lg border border-border/60 bg-background text-sm text-foreground focus:ring-1 focus:ring-primary outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/30">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="h-11 px-4 rounded-lg text-sm font-medium border border-border/60 hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={actionLoading === "creating"}
                  className="h-11 px-5 inline-flex items-center gap-2 rounded-lg text-sm font-medium bg-primary text-primary-foreground hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {actionLoading === "creating" ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                      Analisando...
                    </>
                  ) : (
                    "Cadastrar & Analisar"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
