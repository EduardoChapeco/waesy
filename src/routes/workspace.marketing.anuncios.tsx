import { createFileRoute, Link, Outlet, useChildMatches, useRouter } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { confirmActionToast } from "@/lib/ui/confirm-action";
import { Megaphone, Plus, Trash2, TrendingUp, Eye, DollarSign, Play, Pause, MapPin, Percent, Zap, ExternalLink, MessageCircle, ShoppingBag, Target, Image as ImageIcon, Loader2, Sliders, Globe, Share2, Copy, Check, Table, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyField } from "@/components/ui/currency-field";
import { MediaUploader } from "@/components/ui/media-uploader";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listAdCampaigns, toggleAdCampaignStatus, deleteAdCampaign, createAdCampaign, getStoreAdTargets, getStoreAdChannelsSettings, saveStoreAdChannelsSettings, generateUtmTrackingLink, getStoreMarketingTierStatus, upgradeStoreToWaesyMax, connectExternalAdAccountOAuth, dispatchExternalMetaOrGoogleCampaign, generateAiAdCreativeFromCatalog, getMarketingRoiClosedLoopMetrics, getExternalAdsOAuthUrl, discoverAccessibleAdAccountsFn, syncExternalAdCampaignMetricsFn, diagnoseAdAccountsHealthMcpFn, importDiscoveredMetaPixelsToSourcesFn, type AdCampaign, type StoreAdChannelsDTO } from "@/services/ads.functions";
import { calculateStoreLtvAndAdSpend } from "@/services/crm.functions";
import { Lock, ShieldCheck, ArrowUpRight, Layers, RefreshCw, Activity } from "lucide-react";
import { boostAdCampaignAtomic } from "@/services/deep-core.functions";
import { WorkspaceCanonicalToolbar, type WorkspaceToolbarTab } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet, type MetricCardItem } from "@/components/workspace/workspace-dashboard-sheet";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import { CampaignDynamicBlock } from "@/components/marketing/campaign-dynamic-block";
import { SimLabQuickTestSheet } from "@/components/simlab/SimLabQuickTestSheet";
import { executeMcpTool } from "@/services/mcp-server.functions";
import { orchestrateCampaignIntent } from "@/services/mcp-orchestrator.functions";
import type { DynamicRenderableBlock } from "@/types/ad-tech-mcp";
import { Mic, MicOff, Send, Wand2 } from "lucide-react";
import { TravelPromoFlyerModal } from "@/components/tourism/promotional-flyer/travel-promo-flyer-modal";
import { MetaDualPlanePanel } from "@/components/marketing/meta-dual-plane-panel";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";

export const Route = createFileRoute("/workspace/marketing/anuncios")({
  head: () => ({ meta: [{ title: "Campanhas | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const [campaigns, storeTargets, channelsSettings, tierStatus, roiMetrics, ltvMetrics] = await Promise.all([
        listAdCampaigns(),
        getStoreAdTargets(),
        getStoreAdChannelsSettings(),
        getStoreMarketingTierStatus(),
        getMarketingRoiClosedLoopMetrics(),
        calculateStoreLtvAndAdSpend().catch(() => null),
      ]);
      return { campaigns, storeTargets, channelsSettings, tierStatus, roiMetrics, ltvMetrics };
    } catch (error) {
      console.error("[loader:/workspace/marketing/anuncios]", error);
      throw error;
    }
  },
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      error={error}
      reset={reset}
      icon={Megaphone}
      title="Falha ao Carregar Campanhas"
      description="Não foi possível sincronizar o módulo de anúncios no momento."
      actionLabel="Recarregar Página"
      showErrorDetails
    />
  ),
  component: AnunciosRouteSwitch,
});

function AnunciosRouteSwitch() {
  const childMatches = useChildMatches();
  if (childMatches.length > 0) {
    return <Outlet />;
  }
  return <AnunciosWorkspacePage />;
}

const FORMAT_LABELS: Record<string, string> = {
  post_patrocinado: "Post no Feed",
  banner_destaque: "Banner",
  story_patrocinado: "Stories",
  stories_sponsor: "Stories Imersivos",
  busca_topo: "Topo da Busca",
};

const QUICK_FORMATS = [
  { id: "post_patrocinado", title: "Feed (1:1)", aspect: 1 },
  { id: "banner_destaque", title: "Banner (21:9)", aspect: 21 / 9 },
  { id: "story_patrocinado", title: "Story (9:16)", aspect: 9 / 16 },
] as const;

function AnunciosWorkspacePage() {
  const router = useRouter();
  const { campaigns: initialCampaigns, storeTargets, channelsSettings, tierStatus: initialTierStatus, roiMetrics, ltvMetrics } = ((Route.useLoaderData?.() as any) || {});
  const [tierStatus, setTierStatus] = useState<any>(initialTierStatus || { planTier: "free", isMaxUnlocked: false, boostDiscountPercent: 0 });
  const [maxUpsellOpen, setMaxUpsellOpen] = useState(false);
  const [isUpgradingMax, setIsUpgradingMax] = useState(false);
  const [oauthTokenInput, setOauthTokenInput] = useState("");
  const [activationSheetPlatform, setActivationSheetPlatform] = useState<"meta_ads" | "google_ads" | null>(null);
  const isMetaConnected = Boolean(channelsSettings?.meta_ads?.connected || (tierStatus?.connectedOAuthAccounts || []).some((a: any) => a.platform === "meta_ads" && a.status === "connected"));
  const isGoogleConnected = Boolean(channelsSettings?.google_ads?.connected || (tierStatus?.connectedOAuthAccounts || []).some((a: any) => a.platform === "google_ads" && a.status === "connected"));
  const [selectedCatalogItemId, setSelectedCatalogItemId] = useState<string>("");
  const [aiDailyBudgetCents, setAiDailyBudgetCents] = useState<number | undefined>();
  const [aiTargetLocation, setAiTargetLocation] = useState("");
  const [aiTargetRadiusKm, setAiTargetRadiusKm] = useState<number | undefined>();
  const [aiCreativePreview, setAiCreativePreview] = useState<any>(null);
  const [isGeneratingAiCreative, setIsGeneratingAiCreative] = useState(false);
  const [isPublishingExternal, setIsPublishingExternal] = useState(false);
  const [isPromoFlyerOpen, setIsPromoFlyerOpen] = useState(false);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>(() =>
    Array.isArray(initialCampaigns) ? initialCampaigns : []
  );
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");

  // Estados do Assistente MCP de Anúncios Dinâmicos & Diagnóstico Oficial Google/Meta Ads
  const [mcpPrompt, setMcpPrompt] = useState("");
  const [isGeneratingMcp, setIsGeneratingMcp] = useState(false);
  const [dynamicBlock, setDynamicBlock] = useState<DynamicRenderableBlock | null>(null);
  const [mcpDiagnosticsReport, setMcpDiagnosticsReport] = useState<any>(null);
  const [isSyncingLiveMetrics, setIsSyncingLiveMetrics] = useState(false);
  const [isDiscoveringAccounts, setIsDiscoveringAccounts] = useState(false);
  const [discoveredAccounts, setDiscoveredAccounts] = useState<Array<{ id: string; name: string; currency?: string; status?: string }>>([]);
  const [discoveredPixels, setDiscoveredPixels] = useState<Array<{ id: string; name: string; accountId?: string; accountName?: string }>>([]);
  const [isImportingPixels, setIsImportingPixels] = useState(false);
  const [isStartingOAuthRedirect, setIsStartingOAuthRedirect] = useState(false);
  const [isListeningVoice, setIsListeningVoice] = useState(false);

  const handleFastOAuthLogin = async (platform: "meta_ads" | "google_ads") => {
    setIsStartingOAuthRedirect(true);
    try {
      const res = await getExternalAdsOAuthUrl({
        data: {
          platform,
          returnTo: "/workspace/marketing/anuncios",
        },
      });
      if (res?.configured && res.authUrl) {
        window.location.href = res.authUrl;
        return;
      }
      toast.info(res?.message || "Configure o App OAuth no painel ou insira o token manualmente.");
      setActivationSheetPlatform(platform);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível iniciar o login OAuth.");
    } finally {
      setIsStartingOAuthRedirect(false);
    }
  };

  const handleDiscoverAccounts = async (platform: "meta_ads" | "google_ads") => {
    setIsDiscoveringAccounts(true);
    try {
      const res = await discoverAccessibleAdAccountsFn({ data: { platform } });
      setDiscoveredAccounts(res?.accounts || []);
      setDiscoveredPixels(res?.pixels || []);
      if ((res?.accounts || []).length > 0) {
        const firstAcc = res.accounts[0];
        if (platform === "google_ads" && !googleCustomerId) {
          setGoogleCustomerId(firstAcc.id);
        } else if (platform === "meta_ads" && !metaAdAccountId) {
          setMetaAdAccountId(firstAcc.id);
        }
        if (platform === "meta_ads" && (res?.pixels || []).length > 0 && !metaPixelId) {
          setMetaPixelId(res.pixels[0].id);
        }
        toast.success(`${res.accounts.length} conta(s) de anúncios encontrada(s)!`);
      } else {
        toast.info((res as any)?.message || "Nenhuma conta adicional descoberta.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha ao descobrir contas vinculadas.");
    } finally {
      setIsDiscoveringAccounts(false);
    }
  };

  const handleSyncLiveMetrics = async () => {
    setIsSyncingLiveMetrics(true);
    try {
      const res = await syncExternalAdCampaignMetricsFn({ data: { datePreset: "LAST_30_DAYS" } });
      const totalSpendSynced = (res.syncedCampaigns || []).reduce(
        (acc, c) => acc + Number(c.spendCents || 0),
        0,
      );
      toast.success(
        `Campanhas sincronizadas: ${res.syncedCount} atualizada(s) (${formatMoney(totalSpendSynced)} investidos).`
      );
      await router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao sincronizar métricas externas.");
    } finally {
      setIsSyncingLiveMetrics(false);
    }
  };

  const handleRunMcpDiagnostics = async (customQuestion?: string) => {
    setIsGeneratingMcp(true);
    try {
      const diag = await diagnoseAdAccountsHealthMcpFn({
        data: {
          question: customQuestion || undefined,
          syncLiveFirst: true,
        },
      });
      setMcpDiagnosticsReport(diag);
      toast.success("Diagnóstico de contas de anúncios concluído!");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao analisar contas de anúncios.");
    } finally {
      setIsGeneratingMcp(false);
    }
  };

  const handleToggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.info("Reconhecimento de voz não suportado neste navegador. Digite sua ideia!");
      return;
    }
    if (isListeningVoice) {
      setIsListeningVoice(false);
      return;
    }
    try {
      const recognition = new SpeechRec();
      recognition.lang = "pt-BR";
      recognition.continuous = false;
      recognition.interimResults = false;
      setIsListeningVoice(true);
      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setMcpPrompt(transcript);
        setIsListeningVoice(false);
        handleGenerateMcp(transcript);
      };
      recognition.onerror = () => setIsListeningVoice(false);
      recognition.onend = () => setIsListeningVoice(false);
      recognition.start();
    } catch {
      setIsListeningVoice(false);
    }
  };

  const handleGenerateMcp = async (customPrompt?: string) => {
    const promptToUse = (customPrompt || mcpPrompt).trim();
    if (!promptToUse) {
      toast.error("Digite ou fale um comando para a campanha.");
      return;
    }
    const lower = promptToUse.toLowerCase();
    const isDiagnosticIntent =
      lower.includes("diagnostic") ||
      lower.includes("diagnóstico") ||
      lower.includes("queda") ||
      lower.includes("travad") ||
      lower.includes("reprovad") ||
      lower.includes("por que") ||
      lower.includes("porque") ||
      lower.includes("saúde da conta") ||
      lower.includes("auditar");

    if (isDiagnosticIntent) {
      await handleRunMcpDiagnostics(promptToUse);
      return;
    }

    setIsGeneratingMcp(true);
    try {
      const block = await orchestrateCampaignIntent({
        data: {
          prompt: promptToUse,
        },
      });

      if (block && ((block as any).proposal || (block as any).props)) {
        setDynamicBlock(block);
        toast.success("Proposta de anúncio gerada com IA!");
      } else {
        const targetStoreId = storeTargets?.storeId || campaigns[0]?.store_id || undefined;
        const res = await executeMcpTool({
          data: {
            tool: "generate_ad_campaign_proposal",
            arguments: {
              naturalLanguagePrompt: promptToUse,
              storeId: targetStoreId,
            },
          },
        });
        if (res.status === "success" && res.content?.[0]?.data?.block) {
          setDynamicBlock(res.content[0].data.block);
          toast.success("Proposta de anúncio gerada com IA!");
        } else {
          toast.error("Não foi possível gerar a proposta de anúncio.");
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao conectar com o assistente de anúncios.");
    } finally {
      setIsGeneratingMcp(false);
    }
  };

  // Estados da Toolbar Canônica
  const [activeTab, setActiveTab] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dashboardOpen, setDashboardOpen] = useState(false);

  // Estados de Tráfego Pago Externo (Meta & Google)
  const [metaPixelId, setMetaPixelId] = useState(channelsSettings?.meta_ads?.pixel_id || "");
  const [metaAdAccountId, setMetaAdAccountId] = useState(channelsSettings?.meta_ads?.ad_account_id || "");
  const [googleConversionId, setGoogleConversionId] = useState(channelsSettings?.google_ads?.conversion_id || "");
  const [googleCustomerId, setGoogleCustomerId] = useState(channelsSettings?.google_ads?.customer_id || "");
  const [isSavingChannels, setIsSavingChannels] = useState(false);
  const [copiedFeed, setCopiedFeed] = useState<string | null>(null);

  // Estados do Gerador UTM
  const [utmPath, setUtmPath] = useState("/");
  const [utmSource, setUtmSource] = useState<"meta_ads" | "google_ads" | "whatsapp" | "influencer">("meta_ads");
  const [utmCampaign, setUtmCampaign] = useState("promocao_primavera");
  const [utmMedium, setUtmMedium] = useState<"cpc" | "stories" | "feed" | "search">("cpc");
  const [generatedUtmUrl, setGeneratedUtmUrl] = useState("");
  const [isGeneratingUtm, setIsGeneratingUtm] = useState(false);

  // Estado do Sheet Lateral de Criação Rápida (Profundidade 3)
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formHeadline, setFormHeadline] = useState("");
  const [formFormat, setFormFormat] = useState<string>("post_patrocinado");
  const [formMediaUrl, setFormMediaUrl] = useState<string>("");
  const [formLocation, setFormLocation] = useState("");
  const [formRadiusKm, setFormRadiusKm] = useState<number | undefined>();
  const [formDailyCents, setFormDailyCents] = useState<number | undefined>();
  const [formTotalCents, setFormTotalCents] = useState<number | undefined>();
  const [formObjective, setFormObjective] = useState<"whatsapp_leads" | "direct_sales" | "brand_awareness">("whatsapp_leads");

  // Métricas Consolidadas
  const safeCampaigns = Array.isArray(campaigns) ? campaigns : [];
  const totalImpressions = safeCampaigns.reduce((acc, c) => acc + (c?.impressions_count || 0), 0);
  const totalClicks = safeCampaigns.reduce((acc, c) => acc + (c?.clicks_count || 0), 0);
  const totalSpent = safeCampaigns.length > 0 && safeCampaigns.every((c) => c?.spent_cents != null)
    ? safeCampaigns.reduce((acc, c) => acc + (c.spent_cents ?? 0), 0)
    : null;
  const avgCtr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(1) : "0.0";

  const activeCount = safeCampaigns.filter((c) => c?.status === "active").length;
  const pausedCount = safeCampaigns.filter((c) => c?.status === "paused").length;

  const tabs: WorkspaceToolbarTab[] = [
    { id: "all", label: "Todas", count: safeCampaigns.length },
    { id: "active", label: "Veiculando", count: activeCount },
    { id: "paused", label: "Pausadas", count: pausedCount },
    { id: "meta_ads", label: "Meta Ads e Instagram" },
    { id: "grupos_ltv", label: "Grupos e Retenção" },
    { id: "google_ads", label: "Google Ads e Shopping" },
    { id: "utm_builder", label: "Gerador de Links UTM" },
  ];

  const filteredCampaigns = useMemo(() => {
    return safeCampaigns.filter((c) => {
      if (!c) return false;
      if (activeTab === "active" && c.status !== "active") return false;
      if (activeTab === "paused" && c.status !== "paused") return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = (c.title || "").toLowerCase().includes(q);
        const matchesLocation = (c.target_location || "").toLowerCase().includes(q);
        if (!matchesTitle && !matchesLocation) return false;
      }
      return true;
    });
  }, [safeCampaigns, activeTab, searchQuery]);

  const dashboardMetrics: MetricCardItem[] = [
    {
      id: "impressions",
      label: "Impressões Totais",
      value: totalImpressions.toLocaleString("pt-BR"),
      description: "Visualizações registradas em eventos de anúncio",
      icon: Eye,
      variant: "primary",
    },
    {
      id: "clicks",
      label: "Cliques no Anúncio",
      value: totalClicks.toLocaleString("pt-BR"),
      description: "Eventos de clique registrados para as campanhas",
      icon: TrendingUp,
      variant: "success",
    },
    {
      id: "ctr",
      label: "Taxa de Cliques",
      value: `${avgCtr}%`,
      description: "Percentual de visualizações que geraram cliques",
      icon: Percent,
      variant: "info",
    },
    {
      id: "spent",
      label: "Gasto real registrado",
      value: totalSpent == null ? "Não observado" : formatMoney(totalSpent),
      description: "Valor exibido somente quando informado por fonte de gasto observado",
      icon: DollarSign,
      variant: "warning",
    },
  ];

  const handleToggle = async (c: AdCampaign) => {
    const newStatus = c.status === "active" ? "paused" : "active";
    setUpdatingId(c.id);
    try {
      await toggleAdCampaignStatus({ data: { campaignId: c.id, status: newStatus } });
      setCampaigns((prev) =>
        prev.map((item) => (item.id === c.id ? { ...item, status: newStatus } : item)),
      );
      toast.success(newStatus === "active" ? "Campanha ativada!" : "Campanha pausada.");
    } catch {
      toast.error("Erro ao alterar status da campanha.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      toast.error("Informe o nome da campanha.");
      return;
    }
    if (!formLocation.trim() || !Number.isInteger(formRadiusKm) || !formRadiusKm ||
      !Number.isInteger(formDailyCents) || !formDailyCents ||
      !Number.isInteger(formTotalCents) || !formTotalCents) {
      toast.error("Informe a localidade, o raio, o orçamento diário e o limite total antes de publicar.");
      return;
    }
    setIsSubmitting(true);
    try {
      await createAdCampaign({
        data: {
          title: formTitle.trim(),
          headline: formHeadline.trim() || undefined,
          format: formFormat as any,
          media_url: formMediaUrl || undefined,
          target_location: formLocation.trim(),
          target_radius_km: formRadiusKm,
          daily_budget_cents: formDailyCents,
          total_budget_cents: formTotalCents,
          objective: formObjective,
          destination_type: "whatsapp",
        },
      });
      toast.success("Campanha criada e ativada com sucesso!");
      setQuickCreateOpen(false);
      setFormTitle("");
      setFormHeadline("");
      setFormLocation("");
      setFormRadiusKm(undefined);
      setFormDailyCents(undefined);
      setFormTotalCents(undefined);
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar campanha rápida.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentFormatConfig = QUICK_FORMATS.find((f) => f.id === formFormat) || QUICK_FORMATS[0];

  return (
    <NicheOperationalGuard requiredNiches={[]}>
      <div className="space-y-6 w-full">
        {/* ── TOOLBAR CANÔNICA SOBERANA Waesy ── */}
        <WorkspaceCanonicalToolbar
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={(nextTab: string) => {
            if ((nextTab === "meta_ads" || nextTab === "google_ads") && !tierStatus?.isMaxUnlocked) {
              setMaxUpsellOpen(true);
              return;
            }
            setActiveTab(nextTab);
          }}
          searchPlaceholder="Buscar anúncio por título ou região..."
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenDashboard={() => setDashboardOpen(true)}
          dashboardButtonLabel="Métricas de Alcance"
          primaryAction={{
            label: "Novo Anúncio",
            icon: Plus,
            onClick: () => setQuickCreateOpen(true),
          }}
        />

        {/* ── FASE 4: DASHBOARD DE ROI & TELEMETRIA FECHADA (V125 + V139 + V141) ── */}
        <div className="rounded-lg border border-border/60 bg-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-xs uppercase tracking-wider font-bold">
                  Métricas observadas
                </Badge>
                <Badge variant={tierStatus?.isMaxUnlocked ? "default" : "secondary"} className="text-xs">
                  Tier {String(tierStatus?.planTier || "free").toUpperCase()} {tierStatus?.boostDiscountPercent ? `(-${tierStatus.boostDiscountPercent}% no Boost)` : ""}
                </Badge>
              </div>
              <h2 className="text-base font-bold text-foreground">
                Desempenho e Retorno das Campanhas
              </h2>
              <p className="text-xs text-muted-foreground">
                {roiMetrics?.headline || "Métricas de vendas vinculadas ainda não disponíveis."} {roiMetrics?.spendLabel || "Investimento ainda não informado."}
              </p>
              {roiMetrics && (
                <p className="text-xs text-muted-foreground">
                  Critério: {roiMetrics.attributionRule} · Período: {roiMetrics.periodLabel}
                </p>
              )}
              {ltvMetrics && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                  <div className="rounded-lg bg-muted/30 px-3 py-2">
                    <span className="text-xs text-muted-foreground block">Retorno sobre Anúncios</span>
                    <strong className="text-sm font-mono text-emerald-600">{Number(ltvMetrics.roas || 0).toFixed(2)}x</strong>
                  </div>
                  <div className="rounded-lg bg-muted/30 px-3 py-2">
                    <span className="text-xs text-muted-foreground block">Valor Médio por Cliente</span>
                    <strong className="text-sm font-mono text-foreground">{formatMoney(ltvMetrics.averageLtvCents || 0)}</strong>
                  </div>
                  <div className="rounded-lg bg-muted/30 px-3 py-2">
                    <span className="text-xs text-muted-foreground block">Custo por Cliente</span>
                    <strong className="text-sm font-mono text-foreground">{formatMoney(ltvMetrics.attributedCacCents ?? ltvMetrics.cacCents ?? 0)}</strong>
                  </div>
                  <div className="rounded-lg bg-muted/30 px-3 py-2">
                    <span className="text-xs text-muted-foreground block">Recompra</span>
                    <strong className="text-sm font-mono text-foreground">{Number(ltvMetrics.repeatPurchaseRate || 0).toFixed(1)}%</strong>
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SimLabQuickTestSheet
                initialTitle={formTitle || campaigns[0]?.title || "Campanha Patrocinada Local"}
                initialDescription={formHeadline || campaigns[0]?.headline || "Oferta com condição especial para clientes da região"}
                sourceEntityType="ad_campaign"
                triggerLabel="Simular Campanha"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={isSyncingLiveMetrics}
                onClick={handleSyncLiveMetrics}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <RefreshCw className={`size-4 ${isSyncingLiveMetrics ? "animate-spin motion-reduce:animate-none" : ""}`} />
                <span>{isSyncingLiveMetrics ? "Sincronizando..." : "Sincronizar Métricas"}</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isGeneratingMcp}
                onClick={() => handleRunMcpDiagnostics()}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Activity className="size-4" />
                <span>Verificar Contas</span>
              </Button>
              {!tierStatus?.isMaxUnlocked && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setMaxUpsellOpen(true)}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
                >
                  <Lock className="size-4" />
                  Desbloquear Tráfego Externo
                </Button>
              )}
            </div>
          </div>

          {/* ── FASE 3: AI AD BUILDER (2 CLIQUES DO CATÁLOGO PARA META/GOOGLE/VITRINE) ── */}
          <div className="pt-3 border-t border-border/40 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            <div className="flex-1 space-y-1">
              <Label className="text-xs font-semibold">Criar anúncio a partir do catálogo</Label>
              <Select
                value={selectedCatalogItemId}
                onValueChange={(v) => setSelectedCatalogItemId(v)}
              >
                <SelectTrigger className="h-11 rounded-lg bg-background text-xs">
                  <SelectValue placeholder="Selecione um item do catálogo..." />
                </SelectTrigger>
                <SelectContent>
                  {(storeTargets?.offerings || storeTargets?.products || []).map((prod: any) => (
                    <SelectItem key={prod.id} value={prod.id} className="text-xs">
                      {prod.entity_label ? `[${prod.entity_label}] ` : ""}{prod.title} — {formatMoney(prod.price_cents || 0)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={isGeneratingAiCreative}
              onClick={async () => {
                if (!tierStatus?.isMaxUnlocked) {
                  setMaxUpsellOpen(true);
                  return;
                }
                const targetId = selectedCatalogItemId;
                if (!targetId) {
                  toast.error("Cadastre ao menos um item publicado no catálogo.");
                  return;
                }
                const selectedItem = (storeTargets?.offerings || storeTargets?.products || []).find(
                  (item: any) => item.id === targetId
                );
                const resolvedItemType = selectedItem?.item_type || "product";
                setIsGeneratingAiCreative(true);
                try {
                  const res = await generateAiAdCreativeFromCatalog({
                    data: {
                      itemType: resolvedItemType,
                      itemId: targetId,
                      platform: activeTab === "google_ads" ? "google_search" : "meta_instagram",
                    },
                  });
                  setAiCreativePreview(res);
                  setAiDailyBudgetCents(undefined);
                  setAiTargetLocation("");
                  setAiTargetRadiusKm(undefined);
                  toast.success("Texto do anúncio gerado com sucesso.");
                } catch (err: any) {
                  toast.error(err?.message || "Falha ao gerar criativo.");
                } finally {
                  setIsGeneratingAiCreative(false);
                }
              }}
              className="h-11 rounded-lg text-xs font-semibold px-4"
            >
              {isGeneratingAiCreative ? "Gerando..." : "Gerar Anúncio"}
            </Button>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Orçamento diário</Label>
                <CurrencyField
                  value={aiDailyBudgetCents}
                  onChange={(value) => setAiDailyBudgetCents(value)}
                  placeholder="Informe o valor"
                  className="h-11 rounded-lg text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Cidade ou região</Label>
                <Input value={aiTargetLocation} onChange={(event) => setAiTargetLocation(event.target.value)} placeholder="Informe uma localidade" className="h-11 rounded-lg text-sm" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Raio (km)</Label>
                <Input type="number" min={1} max={100} value={aiTargetRadiusKm ?? ""} onChange={(event) => setAiTargetRadiusKm(event.target.value ? Number(event.target.value) : undefined)} placeholder="Informe o raio" className="h-11 rounded-lg text-sm" />
              </div>
            </div>
            {aiCreativePreview && (
              <Button
                size="sm"
                disabled={isPublishingExternal || !Number.isInteger(aiDailyBudgetCents) || !aiDailyBudgetCents || aiDailyBudgetCents < 1000 || !aiTargetLocation.trim() || !Number.isInteger(aiTargetRadiusKm) || !aiTargetRadiusKm || aiTargetRadiusKm < 1 || aiTargetRadiusKm > 100}
                onClick={async () => {
                  setIsPublishingExternal(true);
                  try {
                    const pub = await dispatchExternalMetaOrGoogleCampaign({
                      data: {
                        platform: activeTab === "google_ads" ? "google_ads" : "meta_ads",
                        campaignTitle: aiCreativePreview.creative.headline,
                        dailyBudgetCents: aiDailyBudgetCents!,
                        durationDays: 7,
                        productId: aiCreativePreview.itemId,
                        headline: aiCreativePreview.creative.headline,
                        bodyCopy: aiCreativePreview.creative.bodyCopy,
                        callToAction: aiCreativePreview.creative.callToActionLabel,
                        imageUrl: aiCreativePreview.imageUrl || undefined,
                        destinationUrl: aiCreativePreview.destinationUrl,
                        targetLocation: aiTargetLocation.trim(),
                        targetRadiusKm: aiTargetRadiusKm!,
                      },
                    });
                    toast.success("Campanha publicada e registrada no extrato financeiro!");
                    setAiCreativePreview(null);
                    router.invalidate();
                  } catch (err: any) {
                    toast.error(err?.message || "Erro ao publicar campanha.");
                  } finally {
                    setIsPublishingExternal(false);
                  }
                }}
                className="h-11 rounded-lg text-xs font-bold px-4"
              >
                {isPublishingExternal ? "Publicando..." : "Publicar com orçamento escolhido"}
              </Button>
            )}
          </div>

          {aiCreativePreview && (
            <div className="p-4 rounded-lg bg-card border border-border/60 space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 border-b border-border/40">
                <div className="space-y-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-primary">Criativo Gerado por IA</span>
                  <p className="text-sm font-semibold text-foreground">{aiCreativePreview.creative.headline}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold px-4 flex items-center gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
                  onClick={() => setIsPromoFlyerOpen(true)}
                >
                  <Wand2 className="size-4" />
                  Abrir Estúdio Visual (Canva Mode)
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {aiCreativePreview.imageUrl ? (
                  <div className="relative aspect-square rounded-lg overflow-hidden border border-border/40 bg-muted/30 max-w-xs">
                    <img
                      src={aiCreativePreview.imageUrl}
                      alt={aiCreativePreview.creative.headline}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-2 left-2 right-2 p-2 rounded-lg bg-background/85 border border-border/40">
                      <p className="text-xs font-bold text-foreground truncate">{aiCreativePreview.creative.headline}</p>
                      {aiCreativePreview.priceFormatted && (
                        <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{aiCreativePreview.priceFormatted}</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="aspect-square rounded-lg border border-dashed border-border/60 bg-muted/10 p-4 flex flex-col items-center justify-center text-center max-w-xs">
                    <ImageIcon className="size-8 text-muted-foreground/60 mb-2" />
                    <p className="text-xs font-medium text-foreground">{aiCreativePreview.creative.headline}</p>
                    <Badge variant="outline" className="mt-2 text-xs">{aiCreativePreview.priceFormatted || "Sem Preço"}</Badge>
                  </div>
                )}

                <div className="md:col-span-2 space-y-2">
                  <span className="text-xs font-bold uppercase text-muted-foreground">Texto da Campanha</span>
                  <p className="text-xs text-foreground leading-relaxed whitespace-pre-line bg-muted/20 p-3 rounded-lg border border-border/30">
                    {aiCreativePreview.creative.bodyCopy}
                  </p>
                  <div className="flex items-center gap-2 pt-1 text-xs text-muted-foreground font-mono">
                    <span>{aiCreativePreview.canvasSpec.width}x{aiCreativePreview.canvasSpec.height}</span>
                    <span>•</span>
                    <span>{aiCreativePreview.canvasSpec.aspectRatio}</span>
                    <span>•</span>
                    <span className="text-primary font-sans font-semibold">{aiCreativePreview.creative.callToActionLabel}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── SHEET SILENCIOSO DE UPSELL WAESY MAX (FASE 2 MAX TIER GATE) ── */}
        <Sheet open={maxUpsellOpen} onOpenChange={setMaxUpsellOpen}>
          <SheetContent side="bottom" className="rounded-t-lg max-w-xl mx-auto p-6 space-y-5">
            <SheetHeader className="space-y-1 text-left">
              <Badge variant="outline" className="w-fit text-xs">Exclusivo Waesy Max</Badge>
              <SheetTitle className="text-lg font-bold">Tráfego Externo</SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                Conecte Meta Ads e Google Ads via OAuth 2.0, gere anúncios direto do seu catálogo e receba 50% de subsídio em todos os destaques internos da vitrine.
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
                <span className="font-medium">Conector Oficial Meta Ads</span>
                <Badge variant="outline" className="text-xs">Incluído</Badge>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
                <span className="font-medium">Subsídio em Destaques na Vitrine</span>
                <Badge variant="outline" className="text-xs">50% OFF</Badge>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
                <span className="font-medium">Atribuição Determinística de Receita</span>
                <Badge variant="outline" className="text-xs">Incluído</Badge>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setMaxUpsellOpen(false)} className="h-11 rounded-lg text-xs">
                Agora não
              </Button>
              <Button
                size="sm"
                disabled={isUpgradingMax}
                onClick={async () => {
                  setIsUpgradingMax(true);
                  try {
                    const res = await upgradeStoreToWaesyMax();
                    if (res?.success) {
                      setTierStatus((prev: any) => ({ ...prev, planTier: "max", isMaxUnlocked: true, boostDiscountPercent: 50 }));
                      setMaxUpsellOpen(false);
                      toast.success("Waesy Max ativado! Comportas de tráfego externo liberadas.");
                      router.invalidate();
                    }
                  } catch (e: any) {
                    toast.error(e?.message || "Erro ao ativar Waesy Max.");
                  } finally {
                    setIsUpgradingMax(false);
                  }
                }}
                className="h-11 rounded-lg text-xs font-bold px-5"
              >
                {isUpgradingMax ? "Ativando..." : "Ativar Waesy Max (R$ 99/mês)"}
              </Button>
            </div>
          </SheetContent>
        </Sheet>

        {/* ── CONDICIONAL: META ADS & INSTAGRAM (V143 TRUTH ENGINE EMPTY STATE) ── */}
        {activeTab === "meta_ads" && (
          !isMetaConnected ? (
            <div className="rounded-lg border border-border/60 bg-card p-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="size-14 rounded-lg bg-muted flex items-center justify-center text-muted-foreground grayscale">
                <Globe className="size-7" />
              </div>
              <div className="space-y-1 max-w-md">
                <h3 className="text-base font-bold text-foreground">Meta Ads não conectado</h3>
                <p className="text-xs text-muted-foreground">
                  Conecte sua conta do Facebook e Instagram Ads em 1 clique para importar contas de anúncios, pixel e gastos automaticamente.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button
                  size="sm"
                  disabled={isStartingOAuthRedirect}
                  onClick={() => handleFastOAuthLogin("meta_ads")}
                  className="h-11 min-h-11 rounded-lg text-xs font-bold px-6 focus-visible:ring-2"
                >
                  {isStartingOAuthRedirect ? "Redirecionando..." : "Login Rápido com Facebook (1-Clique)"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setActivationSheetPlatform("meta_ads")}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold px-5 focus-visible:ring-2"
                >
                  Configurar Token Manual
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-border/60 bg-card p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/40 pb-5">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-foreground">Meta Ads e Instagram</h3>
                    <Badge variant="outline" className="text-xs">Conectado</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Conta vinculada ({channelsSettings?.meta_ads?.ad_account_id || "ativa"}) com catálogo sincronizado.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isSyncingLiveMetrics}
                    onClick={handleSyncLiveMetrics}
                    className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
                  >
                    <RefreshCw className={`size-4 ${isSyncingLiveMetrics ? "animate-spin motion-reduce:animate-none" : ""}`} />
                    <span>Sincronizar Métricas</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setActivationSheetPlatform("meta_ads");
                      handleDiscoverAccounts("meta_ads");
                    }}
                    className="h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2"
                  >
                    Trocar Conta / Pixel
                  </Button>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-muted/30 border border-border/50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground flex items-center gap-2">
                    <Globe className="size-3.5 text-primary" />
                    Feed de Produtos para o Meta Catalog (CSV Oficial)
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (!channelsSettings?.meta_ads?.catalog_feed_url) return;
                      navigator.clipboard.writeText(channelsSettings.meta_ads.catalog_feed_url);
                      setCopiedFeed("meta");
                      toast.success("URL do Catálogo Meta copiada!");
                      setTimeout(() => setCopiedFeed(null), 2000);
                    }}
                    className="h-9 text-xs gap-1 min-h-11 sm:min-h-0"
                  >
                    {copiedFeed === "meta" ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                    <span>{copiedFeed === "meta" ? "Copiado" : "Copiar Feed URL"}</span>
                  </Button>
                </div>
                <div className="p-2 rounded-lg bg-background font-mono text-xs text-muted-foreground break-all border">
                  {channelsSettings?.meta_ads?.catalog_feed_url}
                </div>
              </div>
            </div>
          )
        )}

        {/* ── CONDICIONAL: FUNIL DE GRUPOS, RETENCÃO, LTV E CONECTOR META ── */}
        {activeTab === "grupos_ltv" && <MetaDualPlanePanel mode="ads" />}

        {/* ── CONDICIONAL: GOOGLE ADS & SHOPPING (V143 TRUTH ENGINE EMPTY STATE) ── */}
        {activeTab === "google_ads" && (
          !isGoogleConnected ? (
            <div className="rounded-lg border border-border/60 bg-card p-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="size-14 rounded-lg bg-muted flex items-center justify-center text-muted-foreground grayscale">
                <Globe className="size-7" />
              </div>
              <div className="space-y-1 max-w-md">
                <h3 className="text-base font-bold text-foreground">Google Ads não conectado</h3>
                <p className="text-xs text-muted-foreground">
                  Conecte sua conta do Google Ads em 1 clique para importar suas contas e acompanhar seus gastos automaticamente.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button
                  size="sm"
                  disabled={isStartingOAuthRedirect}
                  onClick={() => handleFastOAuthLogin("google_ads")}
                  className="h-11 min-h-11 rounded-lg text-xs font-bold px-6 focus-visible:ring-2"
                >
                  {isStartingOAuthRedirect ? "Redirecionando..." : "Login Rápido com Google Ads (1-Clique)"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setActivationSheetPlatform("google_ads")}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold px-5 focus-visible:ring-2"
                >
                  Configurar Token Manual
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-border/60 bg-card p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/40 pb-5">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-foreground">Google Ads e Merchant Center</h3>
                    <Badge variant="outline" className="text-xs">Conectado</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Conta vinculada ({channelsSettings?.google_ads?.customer_id || "ativa"}) com catálogo sincronizado.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isSyncingLiveMetrics}
                    onClick={handleSyncLiveMetrics}
                    className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
                  >
                    <RefreshCw className={`size-4 ${isSyncingLiveMetrics ? "animate-spin motion-reduce:animate-none" : ""}`} />
                    <span>Sincronizar Métricas</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setActivationSheetPlatform("google_ads");
                      handleDiscoverAccounts("google_ads");
                    }}
                    className="h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2"
                  >
                    Trocar Conta Google Ads
                  </Button>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-muted/30 border border-border/50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground flex items-center gap-2">
                    <Globe className="size-3.5 text-primary" />
                    Feed XML para o Google Merchant Center (RSS 2.0 Oficial)
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (!channelsSettings?.google_ads?.merchant_feed_url) return;
                      navigator.clipboard.writeText(channelsSettings.google_ads.merchant_feed_url);
                      setCopiedFeed("google");
                      toast.success("URL do Feed Google copiada!");
                      setTimeout(() => setCopiedFeed(null), 2000);
                    }}
                    className="h-9 text-xs gap-1 min-h-11 sm:min-h-0"
                  >
                    {copiedFeed === "google" ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                    <span>{copiedFeed === "google" ? "Copiado" : "Copiar Feed XML"}</span>
                  </Button>
                </div>
                <div className="p-2 rounded-lg bg-background font-mono text-xs text-muted-foreground break-all border">
                  {channelsSettings?.google_ads?.merchant_feed_url}
                </div>
              </div>
            </div>
          )
        )}

        {/* ── SHEET DE ATIVAÇÃO AUTÊNTICA DE API COM COFRE AES-256-GCM E LOGIN RÁPIDO OAUTH 2.0 (FASE 3) ── */}
        <Sheet open={Boolean(activationSheetPlatform)} onOpenChange={(open) => !open && setActivationSheetPlatform(null)}>
          <SheetContent side="bottom" className="rounded-t-lg max-w-xl mx-auto p-6 space-y-5">
            <SheetHeader className="space-y-1 text-left">
              <Badge variant="outline" className="w-fit text-xs">Conexão Segura</Badge>
              <SheetTitle className="text-lg font-bold">
                {activationSheetPlatform === "google_ads" ? "Conectar Google Ads" : "Conectar Meta Ads"}
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                Conecte suas contas de anúncio com um clique ou informe as credenciais manualmente.
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-border/40">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isStartingOAuthRedirect}
                onClick={() => activationSheetPlatform && handleFastOAuthLogin(activationSheetPlatform)}
                className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
              >
                <ExternalLink className="size-4" />
                <span>
                  {activationSheetPlatform === "google_ads"
                    ? "Entrar com Google"
                    : "Entrar com Meta / Instagram"}
                </span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isDiscoveringAccounts}
                onClick={() => activationSheetPlatform && handleDiscoverAccounts(activationSheetPlatform)}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <RefreshCw className={`size-4 ${isDiscoveringAccounts ? "animate-spin motion-reduce:animate-none" : ""}`} />
                <span>{isDiscoveringAccounts ? "Buscando..." : "Buscar Contas"}</span>
              </Button>
            </div>

            {discoveredAccounts.length > 0 && (
              <div className="space-y-2 p-3 rounded-lg bg-muted/30 border border-border/50">
                <Label className="text-xs font-bold text-foreground">
                  Contas Encontradas
                </Label>
                <div className="flex flex-wrap gap-2">
                  {discoveredAccounts.map((acc) => (
                    <Button
                      key={acc.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (activationSheetPlatform === "google_ads") {
                          setGoogleCustomerId(acc.id);
                        } else {
                          setMetaAdAccountId(acc.id);
                        }
                        toast.success(`Conta ${acc.id} selecionada!`);
                      }}
                      className="h-9 rounded-lg text-xs font-mono min-h-11 sm:min-h-0"
                    >
                      {acc.name} ({acc.id})
                    </Button>
                  ))}
                </div>
                {discoveredPixels.length > 0 && activationSheetPlatform === "meta_ads" && (
                  <div className="pt-2 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs font-semibold text-muted-foreground">
                        Pixels e Rastreamento Descobertos ({discoveredPixels.length})
                      </Label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isImportingPixels}
                        onClick={async () => {
                          setIsImportingPixels(true);
                          try {
                            const imp = await importDiscoveredMetaPixelsToSourcesFn({
                              data: {
                                pixels: discoveredPixels.map((px) => ({
                                  id: px.id,
                                  name: px.name,
                                  accountId: px.accountId || null,
                                })),
                              },
                            });
                            toast.success(`${imp.importedCount} pixel(s) importado(s) para Fontes & Multi-Pixels!`);
                          } catch (err: any) {
                            toast.error(err?.message || "Falha ao importar pixels.");
                          } finally {
                            setIsImportingPixels(false);
                          }
                        }}
                        className="h-11 sm:h-8 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        {isImportingPixels ? "Importando..." : "Importar Todos para Multi-Pixels"}
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {discoveredPixels.map((px) => (
                        <Button
                          key={`${px.accountId || "meta"}-${px.id}`}
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setMetaPixelId(px.id);
                            toast.success(`Pixel ${px.id} selecionado!`);
                          }}
                          className="h-11 sm:h-8 rounded-lg text-xs font-mono border border-border/50"
                        >
                          {px.name} ({px.id})
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">
                  {activationSheetPlatform === "google_ads" ? "Customer ID (Ex: 123-456-7890)" : "Ad Account ID (Ex: act_123456789)"}
                </Label>
                <Input
                  value={activationSheetPlatform === "google_ads" ? googleCustomerId : metaAdAccountId}
                  onChange={(e) =>
                    activationSheetPlatform === "google_ads"
                      ? setGoogleCustomerId(e.target.value)
                      : setMetaAdAccountId(e.target.value)
                  }
                  placeholder={activationSheetPlatform === "google_ads" ? "123-456-7890" : "act_123456789"}
                  className="h-11 rounded-lg bg-background text-xs font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">
                  {activationSheetPlatform === "google_ads" ? "Conversion ID (Opcional)" : "Pixel ID (Opcional)"}
                </Label>
                <Input
                  value={activationSheetPlatform === "google_ads" ? googleConversionId : metaPixelId}
                  onChange={(e) =>
                    activationSheetPlatform === "google_ads"
                      ? setGoogleConversionId(e.target.value)
                      : setMetaPixelId(e.target.value)
                  }
                  placeholder={activationSheetPlatform === "google_ads" ? "AW-123456789" : "123456789012345"}
                  className="h-11 rounded-lg bg-background text-xs font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">
                  OAuth 2.0 Access Token {(activationSheetPlatform === "google_ads" ? isGoogleConnected : isMetaConnected) ? "(Opcional se já conectado via OAuth)" : ""}
                </Label>
                <Input
                  type="password"
                  value={oauthTokenInput}
                  onChange={(e) => setOauthTokenInput(e.target.value)}
                  placeholder="Cole o token OAuth 2.0 oficial (ou deixe em branco para manter o atual)..."
                  className="h-11 rounded-lg bg-background text-xs font-mono"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setActivationSheetPlatform(null)} className="h-11 rounded-lg text-xs">
                Cancelar
              </Button>
              <Button
                size="sm"
                disabled={isSavingChannels}
                onClick={async () => {
                  const targetPlatform = activationSheetPlatform || "meta_ads";
                  const accId = targetPlatform === "google_ads" ? googleCustomerId : metaAdAccountId;
                  const pixId = targetPlatform === "google_ads" ? googleConversionId : metaPixelId;
                  const alreadyConnected = targetPlatform === "google_ads" ? isGoogleConnected : isMetaConnected;
                  if (!accId.trim() || (!oauthTokenInput.trim() && !alreadyConnected)) {
                    toast.error("Informe o ID da Conta e o Token OAuth 2.0 (ou use o Login Rápido).");
                    return;
                  }
                  setIsSavingChannels(true);
                  try {
                    await connectExternalAdAccountOAuth({
                      data: {
                        platform: targetPlatform,
                        accountId: accId.trim(),
                        accountName: targetPlatform === "google_ads" ? "Google Ads Account" : "Meta Business Account",
                        oauthAccessToken: oauthTokenInput.trim() || undefined,
                        pixelOrConversionId: pixId.trim() || undefined,
                      },
                    });
                    toast.success("Credencial encriptada (AES-256-GCM) e integração ativada!");
                    setOauthTokenInput("");
                    setActivationSheetPlatform(null);
                    router.invalidate();
                  } catch (err: any) {
                    toast.error(err?.message || "Erro ao ativar integração.");
                  } finally {
                    setIsSavingChannels(false);
                  }
                }}
                className="h-11 rounded-lg text-xs font-bold px-6"
              >
                {isSavingChannels ? "Encriptando..." : "Salvar e Conectar API"}
              </Button>
            </div>
          </SheetContent>
        </Sheet>

        {/* ── CONDICIONAL: GERADOR DE LINKS UTM ── */}
        {activeTab === "utm_builder" && (
          <div className="rounded-lg border border-border/60 bg-card p-6 space-y-6 shadow-xs">
            <div className="border-b border-border/40 pb-4">
              <h3 className="text-base font-bold text-foreground">Gerador de Links Rastreados (Parâmetros UTM)</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Construa URLs parametrizadas para anúncios no Instagram, TikTok, Google ou parcerias com influenciadores.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Página de Destino</Label>
                <Input
                  value={utmPath}
                  onChange={(e) => setUtmPath(e.target.value)}
                  placeholder="Ex: / ou /produto/vestido"
                  className="h-9 rounded-lg bg-background text-xs"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Origem do Tráfego (utm_source)</Label>
                <Select value={utmSource} onValueChange={(v) => setUtmSource(v as any)}>
                  <SelectTrigger className="h-9 rounded-lg bg-background text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="meta_ads">Meta Ads (Instagram / Facebook)</SelectItem>
                    <SelectItem value="google_ads">Google Ads</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp Direto</SelectItem>
                    <SelectItem value="influencer">Influenciador / Parceria</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Nome da Campanha (utm_campaign)</Label>
                <Input
                  value={utmCampaign}
                  onChange={(e) => setUtmCampaign(e.target.value)}
                  placeholder="Ex: verao_2026"
                  className="h-9 rounded-lg bg-background text-xs"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Mídia / Posicionamento (utm_medium)</Label>
                <Select value={utmMedium} onValueChange={(v) => setUtmMedium(v as any)}>
                  <SelectTrigger className="h-9 rounded-lg bg-background text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cpc">Anúncio Pago (Cliques)</SelectItem>
                    <SelectItem value="stories">Stories</SelectItem>
                    <SelectItem value="feed">Feed</SelectItem>
                    <SelectItem value="search">Search (Busca)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-start">
              <Button
                size="sm"
                disabled={isGeneratingUtm}
                onClick={async () => {
                  setIsGeneratingUtm(true);
                  try {
                    const res = await generateUtmTrackingLink({
                      data: {
                        targetPath: utmPath,
                        source: utmSource,
                        campaignName: utmCampaign,
                        medium: utmMedium,
                      },
                    });
                    setGeneratedUtmUrl(res.trackingUrl);
                    toast.success("Link UTM gerado!");
                  } catch (e: any) {
                    toast.error(e?.message || "Erro ao gerar link.");
                  } finally {
                    setIsGeneratingUtm(false);
                  }
                }}
                className="rounded-lg text-xs font-semibold px-4"
              >
                Gerar Link Rastreado
              </Button>
            </div>

            {generatedUtmUrl && (
              <div className="p-4 rounded-lg bg-primary/5 border border-primary/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">Link Pronto para o Anúncio</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(generatedUtmUrl);
                      toast.success("Link copiado para a área de transferência!");
                    }}
                    className="h-7 text-xs gap-1 min-h-11 sm:min-h-0"
                  >
                    <Copy className="size-3" />
                    <span>Copiar Link</span>
                  </Button>
                </div>
                <div className="p-2 rounded-lg bg-background font-mono text-xs text-foreground break-all border">
                  {generatedUtmUrl}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── LISTA DE CAMPANHAS DE ANÚNCIOS LOCAIS ── */}
        {["all", "active", "paused"].includes(activeTab) && (
        <>
        {/* ── ASSISTENTE IA & PROTOCOLO MCP AD-TECH ── */}
        <div className="rounded-lg border border-border/80 bg-card p-3 sm:p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="size-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <Wand2 className="size-3.5" />
              </div>
              <span className="text-xs font-bold text-foreground">
                Assistente de Anúncios com IA (Google e Meta)
              </span>
              <Badge variant="outline" className="text-xs h-5 px-2 font-mono text-muted-foreground border-border/60">
                Google + Meta + Voz
              </Badge>
            </div>
            {(dynamicBlock || mcpDiagnosticsReport) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDynamicBlock(null);
                  setMcpDiagnosticsReport(null);
                }}
                className="h-8 text-xs text-muted-foreground hover:text-foreground px-2 min-h-11 sm:min-h-0"
              >
                Fechar Assistente
              </Button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleGenerateMcp();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Input
                value={mcpPrompt}
                onChange={(e) => setMcpPrompt(e.target.value)}
                placeholder="Ex: Cria anúncio no Instagram de R$ 50/dia ou 'Diagnosticar queda de conversão no Google Ads'..."
                disabled={isGeneratingMcp}
                className="h-11 rounded-lg text-xs bg-muted/20 border-border/60 pr-10 focus-visible:ring-1"
              />
              <button
                type="button"
                onClick={handleToggleVoice}
                title={isListeningVoice ? "Parar de ouvir" : "Falar comando por voz"}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-2 rounded-lg transition-colors ${
                  isListeningVoice
                    ? "bg-destructive text-destructive-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                {isListeningVoice ? <MicOff className="size-4" /> : <Mic className="size-4" />}
              </button>
            </div>

            <Button
              type="submit"
              disabled={isGeneratingMcp || !mcpPrompt.trim()}
              className="h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0"
            >
              {isGeneratingMcp ? (
                <>
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  <span className="hidden sm:inline">Processando...</span>
                </>
              ) : (
                <>
                  <Send className="size-4" />
                  <span className="hidden sm:inline">Executar</span>
                </>
              )}
            </Button>
          </form>

          {/* Sugestões Rápidas de Prompt em 1 Toque */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium text-muted-foreground shrink-0 mr-1">
              Sugestões:
            </span>
            {[
              "Verificar contas Google e Meta",
              "Promoção local de R$ 50/dia",
              "Campanha relâmpago de R$ 30/dia",
              "Análise de conversão da semana",
              "Produtos mais vendidos no Instagram",
            ].map((sug) => (
              <button
                key={sug}
                type="button"
                onClick={() => {
                  setMcpPrompt(sug);
                  handleGenerateMcp(sug);
                }}
                disabled={isGeneratingMcp}
                className="text-xs whitespace-nowrap px-3 py-1 rounded-lg border border-border/60 bg-muted/10 hover:bg-muted/30 text-foreground transition-colors cursor-pointer shrink-0 focus-visible:ring-2"
              >
                {sug}
              </button>
            ))}
          </div>
        </div>

        {/* ── RELATÓRIO DE DIAGNÓSTICO DE SAÚDE DE CONTAS (SKILL OFICIAL GOOGLE & META ADS MCP) ── */}
        {mcpDiagnosticsReport && (
          <div className="rounded-lg border border-border/80 bg-card p-5 space-y-4 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="text-xs">Status da Conta</Badge>
                  <span className="text-xs font-mono text-muted-foreground">
                    Gasto: {formatMoney(mcpDiagnosticsReport.totalRealSpendCents || 0)} • Receita: {formatMoney(mcpDiagnosticsReport.attributedRevenueCents || 0)}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-foreground">
                  Desempenho Google Ads e Meta Ads
                </h3>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setMcpDiagnosticsReport(null)}
                className="h-11 min-h-11 text-xs text-muted-foreground focus-visible:ring-2"
              >
                Fechar Diagnóstico
              </Button>
            </div>

            {mcpDiagnosticsReport.aiExecutiveSummary && (
              <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 text-xs text-foreground leading-relaxed whitespace-pre-line">
                {mcpDiagnosticsReport.aiExecutiveSummary}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(mcpDiagnosticsReport.findings || []).map((f: any, idx: number) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg border border-border/60 bg-muted/20 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{f.title}</span>
                    <Badge
                      variant={f.severity === "critical" ? "destructive" : f.severity === "warning" ? "secondary" : "outline"}
                      className="text-xs uppercase"
                    >
                      {f.platform} • {f.severity}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{f.diagnosis}</p>
                  <p className="text-xs font-semibold text-foreground pt-1">
                    Ação recomendada: {f.recommendedAction}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── PRÉVIA REALISTA DO BLOCO DINÂMICO GERADO VIA MCP ── */}
        {dynamicBlock && (
          <CampaignDynamicBlock
            block={dynamicBlock}
            onApproved={async () => {
              setDynamicBlock(null);
              toast.success("Campanha integrada ao servidor e veiculada!");
              await router.invalidate();
            }}
            onDismiss={() => setDynamicBlock(null)}
          />
        )}

        
        <div className="rounded-lg border border-border/60 bg-card overflow-hidden shadow-xs">
          <div className="p-4 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/40">
            <div className="flex items-center gap-2">
              <Megaphone className="size-4 text-primary" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Campanhas Veiculadas ({filteredCampaigns.length})
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 pb-1 sm:pb-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSyncingLiveMetrics}
                onClick={handleSyncLiveMetrics}
                className="h-11 px-3 text-xs font-medium gap-2 shrink-0 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-hidden cursor-pointer"
                title="Sincronizar visualizações, cliques e gastos com Meta Ads e Google Ads"
              >
                <RefreshCw className={cn("size-3.5", isSyncingLiveMetrics && "animate-spin motion-reduce:animate-none")} />
                <span>{isSyncingLiveMetrics ? "Sincronizando..." : "Sincronizar"}</span>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-11 px-3 text-xs font-medium shrink-0">
                <Link to="/workspace/marketing/pixels">
                  Pixels e Rastreamento
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-11 px-3 text-xs font-medium shrink-0">
                <Link to="/workspace/integracoes/marketplaces">
                  Marketplaces
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="h-11 px-3 text-xs font-medium shrink-0">
                <Link to="/workspace/marketing/afiliados">
                  Afiliados
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="h-11 text-xs font-semibold text-muted-foreground hover:text-foreground shrink-0"
              >
                <Link to="/workspace/marketing/anuncios/novo">
                  <Sliders className="size-3.5 mr-1" />
                  <span>Editor Completo</span>
                </Link>
              </Button>

              <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border/40">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setViewMode("table")}
                  className={cn(
                    "h-11 px-3 text-xs font-semibold rounded-md gap-2 cursor-pointer",
                    viewMode === "table" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                  )}
                  title="Visão Tabela Ads Manager"
                >
                  <Table className="size-3.5" />
                  <span className="hidden sm:inline">Tabela</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setViewMode("cards")}
                  className={cn(
                    "h-11 px-3 text-xs font-semibold rounded-md gap-2 cursor-pointer",
                    viewMode === "cards" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                  )}
                  title="Visão Cards"
                >
                  <LayoutGrid className="size-3.5" />
                  <span className="hidden sm:inline">Cards</span>
                </Button>
              </div>
            </div>
          </div>

          {filteredCampaigns.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="inline-flex size-12 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Megaphone className="size-6" />
              </div>
              <p className="text-sm font-semibold text-foreground">Nenhuma campanha encontrada</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Lance anúncios direcionados para atrair clientes no feed comunitário, stories e nas
                buscas locais em 3 toques.
              </p>
              <Button
                size="sm"
                onClick={() => setQuickCreateOpen(true)}
                className="rounded-lg mt-2 h-11 px-5 font-bold min-h-11"
              >
                <Plus className="size-4 mr-2" />
                Criar Anúncio Rápido
              </Button>
            </div>
          ) : viewMode === "table" ? (
            <div className="overflow-x-auto scroll-area">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 text-muted-foreground font-semibold border-b border-border/40">
                  <tr>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Campanha</th>
                    <th className="py-3 px-4">Formato</th>
                    <th className="py-3 px-4 text-right">Orçamento Diário</th>
                    <th className="py-3 px-4 text-right">Gasto Real</th>
                    <th className="py-3 px-4 text-right">Impressões</th>
                    <th className="py-3 px-4 text-right">Cliques (Taxa)</th>
                    <th className="py-3 px-4 text-right">Custo / Clique</th>
                    <th className="py-3 px-4 text-right">Contatos (Custo)</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {filteredCampaigns.map((c) => {
                    const impressions = Math.max(c.impressions_count || 0, 0);
                    const clicks = Math.max(c.clicks_count || 0, 0);
                    const spent = (c.spent_cents || 0) / 100;
                    const ctr = impressions > 0 ? ((clicks / impressions) * 100).toFixed(2) : "0.00";
                    const cpc = clicks > 0 ? (spent / clicks).toFixed(2) : "0.00";
                    const leads = c.leads_count || 0;
                    const cpl = leads > 0 ? (spent / leads).toFixed(2) : "—";

                    return (
                      <tr key={c.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggle(c)}
                            disabled={updatingId === c.id}
                            className={cn(
                              "gap-2 px-3 rounded-lg text-xs font-bold uppercase tracking-wider",
                              c.status === "active"
                                ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 hover:bg-emerald-500/15"
                                : "bg-muted text-muted-foreground border-border/40"
                            )}
                            title={c.status === "active" ? "Clique para pausar" : "Clique para ativar"}
                          >
                            <span className={cn("size-2 rounded-full", c.status === "active" ? "bg-emerald-500 animate-pulse" : "bg-muted-foreground")} />
                            {c.status === "active" ? "Ativo" : "Pausado"}
                          </Button>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="font-bold text-foreground truncate">{c.title}</div>
                          {c.headline && <div className="text-muted-foreground truncate text-xs">{c.headline}</div>}
                          {c.target_location && (
                            <div className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                              <MapPin className="size-3 text-primary" />
                              <span>{c.target_location}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant="outline" className="text-xs font-mono">
                            {FORMAT_LABELS[c.format] || c.format}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right font-tabular-nums font-semibold text-foreground">
                          {c.daily_budget_cents == null ? "—" : formatMoney(c.daily_budget_cents)}
                        </td>
                        <td className="py-3 px-4 text-right font-tabular-nums text-foreground">
                          {c.spent_cents == null ? "—" : formatMoney(c.spent_cents)}
                        </td>
                        <td className="py-3 px-4 text-right font-tabular-nums text-foreground">
                          {impressions.toLocaleString("pt-BR")}
                        </td>
                        <td className="py-3 px-4 text-right font-tabular-nums">
                          <span className="font-semibold text-foreground">{clicks}</span>
                          <span className="text-muted-foreground ml-1">({ctr}%)</span>
                        </td>
                        <td className="py-3 px-4 text-right font-tabular-nums text-muted-foreground">
                          R$ {cpc}
                        </td>
                        <td className="py-3 px-4 text-right font-tabular-nums">
                          <span className="font-bold text-foreground">{leads}</span>
                          {leads > 0 && <span className="text-muted-foreground ml-1">(R$ {cpl})</span>}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={async () => {
                                setUpdatingId(c.id);
                                try {
                                  await boostAdCampaignAtomic({
                                    data: {
                                      campaignId: c.id,
                                      amountCents: 5000,
                                      priorityDelta: 50,
                                    },
                                  });
                                  toast.success("Impulsionamento (+R$ 50,00) confirmado no extrato!");
                                  router.invalidate();
                                } catch (err: any) {
                                  toast.error(err?.message || "Erro ao impulsionar.");
                                } finally {
                                  setUpdatingId(null);
                                }
                              }}
                              disabled={updatingId === c.id}
                              className="h-11 px-3 text-xs font-semibold rounded-md gap-1 cursor-pointer"
                              title="Impulsionar anúncio com prioridade alta"
                            >
                              <Zap className="size-3 text-warning-strong" />
                              <span>Impulsionar</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="size-11 p-0 rounded-md text-destructive hover:text-destructive cursor-pointer"
                              title="Excluir campanha"
                              onClick={() => {
                                confirmActionToast("Deseja realmente excluir esta campanha?", async () => {
                                  setUpdatingId(c.id);
                                  try {
                                    await deleteAdCampaign({ data: { campaignId: c.id } });
                                    toast.success("Campanha excluída com sucesso.");
                                    router.invalidate();
                                  } catch (err: any) {
                                    toast.error(err?.message || "Erro ao excluir campanha.");
                                  } finally {
                                    setUpdatingId(null);
                                  }
                                });
                              }}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {filteredCampaigns.map((c) => (
                <div
                  key={c.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-muted/20 transition-colors"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant={c.status === "active" ? "default" : "secondary"}
                        className="text-xs rounded-md font-bold px-2 py-1 uppercase tracking-wider"
                      >
                        {c.status === "active" ? "Veiculando" : "Pausada"}
                      </Badge>
                      <Badge variant="outline" className="text-xs rounded-md font-medium px-2 py-1">
                        {FORMAT_LABELS[c.format] || c.format}
                      </Badge>
                      {(c.target_location || c.target_radius_km != null) && (
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <MapPin className="size-3 text-primary" />
                          {c.target_location || "Localidade não informada"}{c.target_radius_km != null ? ` (${c.target_radius_km} km)` : ""}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-foreground truncate">{c.title}</h3>

                    <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-muted-foreground pt-1">
                      <span>
                        Orçamento diário planejado:{" "}
                        <strong className="text-foreground font-tabular-nums">
                          {c.daily_budget_cents == null ? "Não informado" : formatMoney(c.daily_budget_cents)}
                        </strong>
                      </span>
                      <span>
                        Orçamento total planejado:{" "}
                        <strong className="text-foreground font-tabular-nums">
                          {formatMoney(c.total_budget_cents)}
                        </strong>
                      </span>
                      <span>
                        Gasto real observado:{" "}
                        <strong className="text-foreground font-tabular-nums">
                          {c.spent_cents == null ? "Não observado" : formatMoney(c.spent_cents)}
                        </strong>
                      </span>
                      <span>
                        Cliques: <strong className="text-foreground font-tabular-nums">{c.clicks_count}</strong>
                      </span>
                      <span>
                        Impressões:{" "}
                        <strong className="text-primary font-bold font-tabular-nums">
                          {c.impressions_count.toLocaleString("pt-BR")}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        setUpdatingId(c.id);
                        try {
                          await boostAdCampaignAtomic({
                            data: {
                              campaignId: c.id,
                              amountCents: 5000,
                              priorityDelta: 50,
                            },
                          });
                          toast.success("Impulsionamento (+R$ 50,00) confirmado e prioridade atualizada!");
                          router.invalidate();
                        } catch (err: any) {
                          toast.error(err?.message || "Erro ao impulsionar campanha.");
                        } finally {
                          setUpdatingId(null);
                        }
                      }}
                      disabled={updatingId === c.id}
                      className="rounded-lg text-xs font-bold gap-2 h-11 px-4 min-h-11"
                    >
                      <Zap className="size-3.5" />
                      <span>Impulsionar</span>
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleToggle(c)}
                      disabled={updatingId === c.id}
                      className="rounded-lg text-xs font-bold gap-2 h-11 px-4 min-h-11"
                    >
                      {c.status === "active" ? (
                        <>
                          <Pause className="size-3.5" />
                          <span>Pausar</span>
                        </>
                      ) : (
                        <>
                          <Play className="size-3.5 text-primary" />
                          <span>Ativar</span>
                        </>
                      )}
                    </Button>

                    <Button
                      variant="ghost"
                      size="icon"
                      title="Excluir campanha"
                      onClick={() => {
                        confirmActionToast("Deseja realmente excluir esta campanha?", async () => {
                          setUpdatingId(c.id);
                          try {
                            await deleteAdCampaign({ data: { campaignId: c.id } });
                            toast.success("Campanha excluída com sucesso.");
                            router.invalidate();
                          } catch (err: any) {
                            toast.error(err?.message || "Erro ao excluir campanha.");
                          } finally {
                            setUpdatingId(null);
                          }
                        });
                      }}
                      disabled={updatingId === c.id}
                      className="rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 size-11 min-h-11"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        </>
        )}

        {/* ── DASHBOARD SHEET EXECUTIVO ── */}
        <WorkspaceDashboardSheet
          open={dashboardOpen}
          onOpenChange={setDashboardOpen}
          title="Performance"
          description="Acompanhamento em tempo real de alcance, cliques e investimento publicitário."
          metrics={dashboardMetrics}
        />

        {/* ── SHEET LATERAL DE CRIAÇÃO RÁPIDA (EDIÇÃO EM PROFUNDIDADE 3) ── */}
        <Sheet open={quickCreateOpen} onOpenChange={setQuickCreateOpen}>
          <SheetContent size="wide" className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl overflow-y-auto overscroll-contain p-6 space-y-6">
            <SheetHeader className="space-y-1 text-left">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-lg bg-primary/10 text-primary">
                  <Zap className="size-4" />
                </span>
                <SheetTitle className="text-base font-bold">Lançar Anúncio em 3 Toques</SheetTitle>
              </div>
              <SheetDescription className="text-xs text-muted-foreground">
                Configure o criativo, defina o orçamento e comece a veicular imediatamente.
              </SheetDescription>
            </SheetHeader>

            <form onSubmit={handleQuickCreate} className="space-y-5">
              {/* Formato */}
              <div className="space-y-2">
                <Label className="text-xs font-bold">Posicionamento do Anúncio</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {QUICK_FORMATS.map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setFormFormat(fmt.id)}
                      className={`p-3 rounded-lg border text-left transition-colors duration-200 ${
                        formFormat === fmt.id
                          ? "border-primary bg-primary/5 text-primary font-bold"
                          : "border-border/60 hover:bg-muted/30 text-muted-foreground"
                      } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                    >
                      <p className="text-xs">{fmt.title}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Informações Básicas */}
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Título da Campanha</Label>
                  <Input
                    placeholder="Ex: Promoção de Quarta Feira"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    required
                    className="h-11 rounded-lg text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Chamada / Headline</Label>
                  <Input
                    placeholder="Ex: Peça pelo WhatsApp com frete grátis"
                    value={formHeadline}
                    onChange={(e) => setFormHeadline(e.target.value)}
                    className="h-11 rounded-lg text-sm"
                  />
                </div>
              </div>

              {/* Criativo da Imagem */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Imagem do Criativo</Label>
                <MediaUploader
                  value={formMediaUrl ? [formMediaUrl] : []}
                  onChange={(urls) => setFormMediaUrl(urls[0] || "")}
                  maxFiles={1}
                />
              </div>

              {/* Truthful Preview Compacto */}
              <div className="p-4 rounded-lg bg-muted/40 border border-border/40 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <Eye className="size-3 text-primary" />
                    Prévia Real
                  </span>
                  <span>{currentFormatConfig.title}</span>
                </div>

                <div
                  className="w-full rounded-lg overflow-hidden bg-background border border-border/60 relative flex items-center justify-center"
                  style={{
                    aspectRatio: `${currentFormatConfig.aspect}`,
                    maxHeight: formFormat === "banner_destaque" ? "140px" : "200px",
                  }}
                >
                  {formMediaUrl ? (
                    <img
                      src={formMediaUrl}
                      alt="Prévia"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4 text-muted-foreground flex flex-col items-center gap-1">
                      <ImageIcon className="size-6 opacity-40" />
                      <span className="text-xs">Sem criativo enviado</span>
                    </div>
                  )}
                  <div className="absolute top-2 left-2">
                    <Badge className="bg-foreground/80 text-background text-xs font-bold">
                      Patrocinado
                    </Badge>
                  </div>
                </div>

                <div className="text-xs space-y-1 pt-1">
                  <p className="font-bold text-foreground truncate">
                    {formHeadline || formTitle || "Título da chamada"}
                  </p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="size-3" />
                    <span>{formLocation || "Localidade não informada"}{formRadiusKm ? ` (${formRadiusKm} km)` : ""}</span>
                  </p>
                </div>
              </div>

              {/* Localização e Raio */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Localidade</Label>
                  <Input
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    className="h-11 rounded-lg text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Raio de segmentação (km)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={formRadiusKm ?? ""}
                    onChange={(e) => setFormRadiusKm(e.target.value ? Number(e.target.value) : undefined)}
                    placeholder="Informe o raio"
                    className="h-11 rounded-lg text-sm"
                  />
                </div>
              </div>

              {/* Orçamentos */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Orçamento Diário</Label>
                  <CurrencyField
                    value={formDailyCents}
                    onChange={(val) => setFormDailyCents(val)}
                    placeholder="Informe o valor"
                    className="h-11 rounded-lg text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Orçamento total planejado</Label>
                  <CurrencyField
                    value={formTotalCents}
                    onChange={(val) => setFormTotalCents(val)}
                    placeholder="Informe o valor"
                    className="h-11 rounded-lg text-sm"
                  />
                </div>
              </div>

              {/* Botão de Ação */}
              <div className="pt-2">
                <Button
                  type="submit"
                  disabled={isSubmitting || !formTitle.trim() || !formLocation.trim() || !Number.isInteger(formRadiusKm) || !formRadiusKm || !Number.isInteger(formDailyCents) || !formDailyCents || formDailyCents < 500 || !Number.isInteger(formTotalCents) || !formTotalCents || formTotalCents < 500}
                  className="w-full h-12 rounded-lg text-sm font-bold min-h-11"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" />
                      <span>Ativando Campanha...</span>
                    </>
                  ) : (
                    <>
                      <Megaphone className="size-4 mr-2" />
                      <span>Publicar Anúncio</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </SheetContent>
        </Sheet>

        {aiCreativePreview && (
          <TravelPromoFlyerModal
            open={isPromoFlyerOpen}
            onOpenChange={setIsPromoFlyerOpen}
            initialData={{
              title: aiCreativePreview.creative?.headline || "Oferta Especial",
              destination: aiTargetLocation || "Oferta Especial",
              priceCents: typeof aiDailyBudgetCents === "number" ? aiDailyBudgetCents : null,
              backgroundImageUrl: aiCreativePreview.imageUrl || null,
              promoBadge: aiCreativePreview.creative?.callToActionLabel || "Destaque",
              storeName: storeTargets?.storeName || "Sua Marca",
              niche: storeTargets?.niche || storeTargets?.segment || "geral",
            }}
          />
        )}
      </div>
    </NicheOperationalGuard>
  );
}
