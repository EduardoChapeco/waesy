import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { parseReaisToCents, formatMoney } from "@/lib/money";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { Package, CheckCircle2, Camera, Layers, Barcode, Table, Plus, Trash2, ArrowRight, ShieldCheck, Search, ExternalLink, Loader2, Cpu, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/ui/currency-field";
import { Badge } from "@/components/ui/badge";
import { searchMasterCatalog, importMasterCatalogProduct, importProductsTraditional, approveOnboardingProducts, getOnboardingSession } from "@/services/multimodal-onboarding.functions";
import { getStoreSettings } from "@/services/store.functions";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { notifyOnboardingProgressUpdated } from "@/lib/onboarding-sync";
import type { GlobalMasterCatalogItemDTO } from "@/types/squads-and-onboarding";

export const Route = createFileRoute("/workspace/onboarding/revisao")({
  head: () => ({
    meta: [
      {
        title: "Revisão de Onboarding Multimodal e Master Catalog | Waesy",
      },
    ],
  }),
  loader: async () => {
    try {
      const store = await getStoreSettings().catch(() => null);
      return { store };
    } catch {
      return { store: null };
    }
  },
  component: OnboardingReviewPage,
});

interface ExtractedItem {
  id: string;
  name: string;
  category: string;
  description: string;
  price_cents: number;
  compare_at_cents: number | null;
  dietary_tags: string[];
}

export function OnboardingReviewPage() {
  const navigate = useNavigate();
  const { store = null } = ((Route.useLoaderData?.() as any) || {});
  const nicheSpec = getUnifiedNicheSpec(store);
  const nicheSemantics = getNicheSemantics(store);
  const isTourism = nicheSpec.id === "tourism";
  const isGastronomy = nicheSpec.id === "gastronomy";
  const [activeTab, setActiveTab] = useState<"multimodal" | "master_catalog" | "traditional" | "dashboard">("multimodal");

  // Estado Multimodal (dados reais obtidos da sessão de visão)
  const [items, setItems] = useState<ExtractedItem[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<string | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(false);

  const [isApproving, setIsApproving] = useState(false);

  // Estado Master Catalog (Bipagem & Busca)
  const [searchQuery, setSearchQuery] = useState("");
  const [barcodeQuery, setBarcodeQuery] = useState("");
  const [catalogItems, setCatalogItems] = useState<GlobalMasterCatalogItemDTO[]>([]);
  const [isSearchingCatalog, setIsSearchingCatalog] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);

  // Estado Tradicional Manual
  const [manualName, setManualName] = useState("");
  const [manualCategory, setManualCategory] = useState("Geral");
  const [manualPrice, setManualPrice] = useState("");
  const [manualDescription, setManualDescription] = useState("");
  const [isSavingManual, setIsSavingManual] = useState(false);

  useEffect(() => {
    const querySessionId = new URLSearchParams(window.location.search).get("session_id");
    if (querySessionId && querySessionId !== sessionId) {
      setSessionId(querySessionId);
      void loadOnboardingSession(querySessionId);
    }
    if (activeTab === "master_catalog") {
      loadMasterCatalogItems();
    }
  }, [activeTab]);

  async function loadOnboardingSession(id: string) {
    setIsLoadingSession(true);
    try {
      const session = await getOnboardingSession({ data: { session_id: id } });
      setSessionStatus(session.status);
      const extracted = Array.isArray(session.extracted_products) ? session.extracted_products : [];
      setItems(extracted.map((item: any, index: number) => ({
        id: String(item.temp_id || item.id || `extracted-${index}`),
        name: String(item.name || ""),
        category: String(item.category || "Geral"),
        description: String(item.description || ""),
        price_cents: Number.isFinite(Number(item.price_cents)) ? Number(item.price_cents) : 0,
        compare_at_cents: item.compare_at_cents == null ? null : Number(item.compare_at_cents),
        dietary_tags: Array.isArray(item.dietary_tags) ? item.dietary_tags : [],
      })));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível carregar a sessão de onboarding.");
    } finally {
      setIsLoadingSession(false);
    }
  }

  async function loadMasterCatalogItems(query = "", barcode = "") {
    setIsSearchingCatalog(true);
    try {
      const results = await searchMasterCatalog({
        data: {
          query: query || undefined,
          barcode: barcode || undefined,
          limit: 24,
        },
      });
      setCatalogItems(results as GlobalMasterCatalogItemDTO[]);
    } catch {
      toast.error("Erro ao consultar Catálogo Mestre.");
    } finally {
      setIsSearchingCatalog(false);
    }
  }

  const handleUpdateItem = (id: string, field: keyof ExtractedItem, value: any) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, [field]: value } : it))
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
    toast.success("Item removido da lista.");
  };

  const handleApproveAll = async () => {
    if (items.length === 0) {
      toast.error("Nenhum produto para aprovar.");
      return;
    }
    setIsApproving(true);
    try {
      await approveOnboardingProducts({
        data: {
          session_id: sessionId || undefined,
          approved_products: items.map((it) => ({
            name: it.name,
            category: it.category,
            description: it.description,
            price_cents: it.price_cents,
            compare_at_cents: it.compare_at_cents,
            dietary_tags: it.dietary_tags,
          })),
        },
      });

      toast.success(`${items.length} item(ns) aprovado(s) e cadastrado(s) com sucesso!`);
      void notifyOnboardingProgressUpdated(store?.id);
      navigate({ to: "/workspace/catalogo/produtos/novo" as any });
    } catch {
      toast.error("Erro ao aprovar produtos.");
    } finally {
      setIsApproving(false);
    }
  };

  const handleImportSku = async (sku: GlobalMasterCatalogItemDTO) => {
    setImportingId(sku.id);
    try {
      await importMasterCatalogProduct({
        data: {
          catalog_id: sku.id,
        },
      });
      toast.success(`"${sku.name}" adicionado em 1 clique!`);
      void notifyOnboardingProgressUpdated(store?.id);
    } catch (e: any) {
      toast.error(e?.message || "Erro ao importar produto.");
    } finally {
      setImportingId(null);
    }
  };

  const handleAddManualProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || !manualPrice) {
      toast.error("Nome e preço são obrigatórios.");
      return;
    }
    setIsSavingManual(true);
    try {
      const priceCents = parseReaisToCents(manualPrice) ?? NaN;
      await importProductsTraditional({
        data: {
          products: [
            {
              title: manualName.trim(),
              category: manualCategory,
              description: manualDescription,
              price_cents: priceCents,
            },
          ],
        },
      });
      toast.success(`${nicheSemantics.itemSingular} cadastrado manualmente com sucesso!`);
      void notifyOnboardingProgressUpdated(store?.id);
      setManualName("");
      setManualPrice("");
      setManualDescription("");
    } catch {
      toast.error("Erro no cadastro manual.");
    } finally {
      setIsSavingManual(false);
    }
  };

  const dashboardMetrics = useMemo(() => {
    const totalExtracted = items.length;
    const avgPriceCents = totalExtracted > 0
      ? Math.round(items.reduce((acc, it) => acc + (Number(it.price_cents) || 0), 0) / totalExtracted)
      : 0;
    const categoriesCount = new Set(items.map((it) => it.category).filter(Boolean)).size;
    return {
      totalExtracted,
      avgPriceCents,
      categoriesCount,
      catalogCount: catalogItems.length,
    };
  }, [items, catalogItems]);

  return (
    <div className="flex-1 flex flex-col w-full min-h-full bg-background text-foreground pb-20 px-0 sm:px-4 space-y-6">
      <WorkspaceCanonicalToolbar
        title={isTourism ? "Revisão de Tarifários e Roteiros" : "Revisão e Cadastro de Catálogo"}
        tabs={[
          { id: "multimodal", label: "Revisão por Foto", icon: Camera, count: items.length },
          { id: "master_catalog", label: "Master Catalog", icon: Barcode, count: catalogItems.length || undefined },
          { id: "traditional", label: "Cadastro Manual", icon: Table },
          { id: "dashboard", label: "Dashboard", icon: BarChart3 },
        ]}
        activeTab={activeTab}
        onTabChange={(val) => setActiveTab(val as any)}
        searchValue={activeTab === "master_catalog" ? searchQuery : undefined}
        onSearchChange={
          activeTab === "master_catalog"
            ? (val) => {
                setSearchQuery(val);
                loadMasterCatalogItems(val, barcodeQuery);
              }
            : undefined
        }
        searchPlaceholder="Buscar no Master Catalog..."
        primaryAction={
          activeTab === "multimodal" && items.length > 0
            ? {
                label: isApproving ? "Aprovando..." : `Aprovar Todos (${items.length})`,
                icon: CheckCircle2,
                onClick: handleApproveAll,
                disabled: isApproving,
                loading: isApproving,
              }
            : undefined
        }
      />

      {/* Conteúdo Principal */}
      <div className="flex-1 w-full space-y-6 animate-in fade-in duration-200">
        {activeTab === "dashboard" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Itens Extraídos</span>
                <p className="text-2xl font-mono font-bold text-foreground">{dashboardMetrics.totalExtracted}</p>
                <p className="text-xs text-muted-foreground">{dashboardMetrics.categoriesCount} categorias identificadas</p>
              </div>
              <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Preço Médio Extraído</span>
                <p className="text-2xl font-mono font-bold text-primary">{formatMoney(dashboardMetrics.avgPriceCents)}</p>
                <p className="text-xs text-muted-foreground">Média dos itens em revisão</p>
              </div>
              <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Master Catalog</span>
                <p className="text-2xl font-mono font-bold text-foreground">{dashboardMetrics.catalogCount}</p>
                <p className="text-xs text-muted-foreground">SKUs carregados para importação</p>
              </div>
              <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Status da Sessão</span>
                <p className="text-2xl font-mono font-bold text-foreground">{sessionStatus || "Aguardando"}</p>
                <p className="text-xs text-muted-foreground">{sessionId ? `Sessão #${sessionId.slice(0, 8)}` : "Sem sessão vinculada"}</p>
              </div>
            </div>
          </div>
        )}
        {/* ABA 1: REVISÃO MULTIMODAL HUMAN-IN-THE-LOOP */}
        {activeTab === "multimodal" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Coluna Esquerda: Imagem Original do Cardápio */}
            <section className="lg:col-span-5 space-y-4">
              <div className="rounded-lg bg-card border border-border/80 overflow-hidden shadow-xs">
                <div className="p-4 border-b border-border/40 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Camera className="size-4 text-muted-foreground" />
                    <span className="text-xs font-semibold text-foreground">
                      {isTourism
                        ? "Tarifário ou Orçamento (OCR)"
                        : isGastronomy
                          ? "Cardápio Capturado (OCR Visual)"
                          : "Documento Capturado (OCR)"}
                    </span>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    Gemini 2.5 Flash
                  </Badge>
                </div>
                <div className="relative aspect-video bg-muted/30 flex flex-col items-center justify-center p-6 text-center border border-border/40 rounded-lg overflow-hidden">
                  <Camera className="size-12 text-muted-foreground/40 mb-3" />
                  <p className="text-xs font-bold text-foreground">Documento Processado via OCR</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {isLoadingSession ? "Carregando sessão persistida…" : sessionStatus ? `Status: ${sessionStatus}` : "Nenhuma sessão vinculada"}
                  </p>
                  <div className="absolute inset-x-0 bottom-0 bg-background/90 border-t border-border/40 p-4">
                    <p className="text-xs text-foreground font-medium">Fonte persistida da sessão</p>
                    <p className="text-xs text-muted-foreground">Apenas dados retornados pelo processamento são exibidos.</p>
                  </div>
                </div>
              </div>

              {/* Card Resumo do Niche Detector */}
              <div className="rounded-lg bg-card border border-border/80 p-4 space-y-3 shadow-xs">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <ShieldCheck className="size-4 text-emerald-600" />
                  <span>Diagnóstico do The Visual Parser</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {sessionStatus ? "O diagnóstico será exibido quando existir na sessão persistida." : "Abra esta tela com uma sessão de onboarding para carregar o diagnóstico real."}
                </p>
              </div>
            </section>

            {/* Coluna Direita: Tabela de Itens Extraídos Lado a Lado */}
            <section className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Itens Extraídos (Human-in-the-Loop)</h2>
                  <p className="text-xs text-muted-foreground">Edite os campos diretamente antes de publicar na loja</p>
                </div>
                <Button
                  onClick={handleApproveAll}
                  disabled={isApproving || items.length === 0}
                  className="h-11 rounded-lg px-5 font-semibold text-xs bg-foreground text-background hover:opacity-90 transition-opacity gap-2"
                >
                  {isApproving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <CheckCircle2 className="size-4" />}
                  <span>Aprovar Todos ({items.length})</span>
                </Button>
              </div>

              <div className="space-y-3">
                {items.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border/80 p-8 text-center space-y-2 bg-card">
                    <Package className="size-8 mx-auto text-muted-foreground/60" />
                    <p className="text-xs font-semibold text-foreground">Nenhum item pendente de revisão</p>
                    <p className="text-xs text-muted-foreground">Envie fotos na etapa multimodal ou utilize o catálogo mestre ao lado para adicionar produtos.</p>
                  </div>
                ) : (
                  items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-lg bg-card border border-border/80 p-4 space-y-3 shadow-xs transition-colors hover:border-foreground/30"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-muted-foreground">#{idx + 1}</span>
                        <Badge variant="secondary" className="text-xs">
                          {item.category}
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="iconSm"
                          aria-label={`Remover item ${idx + 1}`}
                          onClick={() => handleRemoveItem(item.id)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2 space-y-1">
                          <label className="text-xs font-medium text-muted-foreground">
                            {isTourism
                              ? "Nome do Pacote ou Roteiro"
                              : isGastronomy
                                ? "Nome do Prato"
                                : "Nome do Item"}
                          </label>
                          <Input
                            value={item.name}
                            onChange={(e) => handleUpdateItem(item.id, "name", e.target.value)}
                            className="h-9 rounded-lg text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground">Preço (R$)</label>
                          <CurrencyField
                            compact
                            value={item.price_cents}
                            onChange={(cents) => handleUpdateItem(item.id, "price_cents", cents ?? 0)}
                            className="h-9 rounded-lg text-xs"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground">
                          {isTourism
                            ? "Descrição e Itens Inclusos"
                            : isGastronomy
                              ? "Descrição e Ingredientes"
                              : "Descrição"}
                        </label>
                        <Input
                          value={item.description}
                          onChange={(e) => handleUpdateItem(item.id, "description", e.target.value)}
                          className="h-9 rounded-lg text-xs text-muted-foreground"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {/* ABA 2: MASTER CATALOG GLOBAL (500 SKUs COM EAN E FOTOS) */}
        {activeTab === "master_catalog" && (
          <div className="space-y-6">
            <div className="rounded-lg bg-card border border-border/80 p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <Barcode className="size-4" />
                    <span>Catálogo Mestre Centralizado (SKU Hub)</span>
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Mais de 500 produtos populares com fotos WebP, EAN-13 oficial e tributação NCM/CEST pronta
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Buscar por nome ou marca..."
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        loadMasterCatalogItems(e.target.value, barcodeQuery);
                      }}
                      className="h-10 pl-9 rounded-lg text-xs"
                    />
                  </div>
                  <div className="relative w-40">
                    <Barcode className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Bipar EAN..."
                      value={barcodeQuery}
                      onChange={(e) => {
                        setBarcodeQuery(e.target.value);
                        loadMasterCatalogItems(searchQuery, e.target.value);
                      }}
                      className="h-10 pl-9 rounded-lg text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Grid de SKUs Populares */}
            {isSearchingCatalog ? (
              <div className="py-20 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="size-6 animate-spin motion-reduce:animate-none" />
                <span className="text-xs">Consultando catálogo global...</span>
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="py-20 text-center text-muted-foreground space-y-2">
                <p className="text-sm font-medium">Nenhum produto localizado para os filtros informados.</p>
                <p className="text-xs">Tente buscar por "Coca-Cola", "Heineken", "Nestlé" ou "Doritos".</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {catalogItems.map((sku) => (
                  <div
                    key={sku.id}
                    className="rounded-lg bg-card border border-border/80 p-4 flex flex-col justify-between space-y-3 shadow-xs hover:border-foreground/40 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="aspect-square rounded-lg bg-muted/20 overflow-hidden flex items-center justify-center p-2">
                        {sku.image_urls?.[0] ? (
                          <img
                            src={sku.image_urls[0]}
                            alt={sku.name}
                            className="size-full object-cover rounded-lg"
                          />
                        ) : (
                          <div className="size-full flex items-center justify-center bg-muted/40 rounded-lg text-muted-foreground">
                            <Package className="size-6 text-muted-foreground/60" />
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <Badge variant="outline" className="text-xs px-2 py-0">
                          {sku.category}
                        </Badge>
                        <span className="text-xs font-mono text-muted-foreground">{sku.barcode_ean}</span>
                      </div>
                      <h3 className="text-xs font-semibold text-foreground line-clamp-2">{sku.name}</h3>
                      <p className="text-xs text-muted-foreground">Marca: {sku.brand_name} · NCM: {sku.ncm_code}</p>
                    </div>

                    <div className="pt-2 border-t border-border/40 flex items-center justify-between">
                      <span className="text-sm font-bold text-foreground">
                        R$ {((sku.suggested_price_cents || 0) / 100).toFixed(2).replace(".", ",")}
                      </span>
                      <Button
                        size="sm"
                        disabled={importingId === sku.id}
                        onClick={() => handleImportSku(sku)}
                        className="h-11 min-h-11 rounded-lg text-xs font-medium px-4 bg-foreground text-background hover:opacity-90 gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        {importingId === sku.id ? (
                          <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <Plus className="size-3" />
                        )}
                        <span>Adicionar</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ABA 3: MODO TRADICIONAL MANUAL (IA 100% OPCIONAL) */}
        {activeTab === "traditional" && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="rounded-lg bg-card border border-border/80 p-6 space-y-5 shadow-xs">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Table className="size-4 text-muted-foreground" />
                  <span>Cadastro Manual Passo a Passo (Sem IA)</span>
                </h2>
                <p className="text-xs text-muted-foreground">
                  Garantia de autonomia: preencha os dados no formulário tradicional ou importe por planilha CSV.
                </p>
              </div>

              <form onSubmit={handleAddManualProduct} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground">
                    {isTourism ? "Nome do Pacote ou Roteiro *" : `Nome do ${nicheSemantics.itemSingular} *`}
                  </label>
                  <Input
                    placeholder={isTourism ? "Ex: Pacote Gramado 4 Noites" : "Ex: Suco Natural de Laranja 500ml"}
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className="h-11 rounded-lg text-xs"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground">Categoria</label>
                    <Input
                      placeholder={isTourism ? "Ex: Pacotes Nacionais" : "Ex: Bebidas"}
                      value={manualCategory}
                      onChange={(e) => setManualCategory(e.target.value)}
                      className="h-11 rounded-lg text-xs"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground">Preço de Venda (R$) *</label>
                    <Input
                      placeholder={isTourism ? "Ex: 2490,00" : "Ex: 12,50"}
                      value={manualPrice}
                      onChange={(e) => setManualPrice(e.target.value)}
                      className="h-11 rounded-lg text-xs font-semibold"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground">
                    {isTourism ? "Descrição e Itens Inclusos" : "Descrição do Produto"}
                  </label>
                  <Input
                    placeholder={
                      isTourism
                        ? "Ex: Aéreo ida e volta, 4 diárias com café e transfer."
                        : "Ex: Suco 100% fruta espremido na hora sem adição de açúcar."
                    }
                    value={manualDescription}
                    onChange={(e) => setManualDescription(e.target.value)}
                    className="h-11 rounded-lg text-xs"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={isSavingManual}
                  className="w-full h-11 rounded-lg font-semibold text-xs bg-foreground text-background hover:opacity-90 gap-2"
                >
                  {isSavingManual ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
                  <span>
                    {isTourism ? "Cadastrar Pacote Manualmente" : `Cadastrar ${nicheSemantics.itemSingular} Manualmente`}
                  </span>
                </Button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
