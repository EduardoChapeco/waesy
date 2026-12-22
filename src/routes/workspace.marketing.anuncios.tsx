import { createFileRoute, Outlet, useChildMatches, useNavigate, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { confirmActionToast } from "@/lib/ui/confirm-action";
import {
  DollarSign,
  ExternalLink,
  Eye,
  Megaphone,
  Percent,
  Plus,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { WorkspaceCanonicalToolbar, type WorkspaceToolbarTab } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet, type MetricCardItem } from "@/components/workspace/workspace-dashboard-sheet";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";
import { AdsOverviewDashboard } from "@/components/marketing/ads/AdsOverviewDashboard";
import { AdsCampaignsPanel, type UnmatchedExternalCampaign } from "@/components/marketing/ads/AdsCampaignsPanel";
import { AdsAssistantMcpPanel } from "@/components/marketing/ads/AdsAssistantMcpPanel";
import { AdsChannelsPanel } from "@/components/marketing/ads/AdsChannelsPanel";
import { AdsUtmBuilderPanel } from "@/components/marketing/ads/AdsUtmBuilderPanel";
import { AdsQuickCreateSheet } from "@/components/marketing/ads/AdsQuickCreateSheet";
import { AdsCampaignDetailSheet } from "@/components/marketing/ads/AdsCampaignDetailSheet";
import { AdsImportExportDialog } from "@/components/marketing/ads/AdsImportExportDialog";
import { formatMoney } from "@/lib/money";
import {
  connectExternalAdAccountOAuth,
  deleteAdCampaign,
  diagnoseAdAccountsHealthMcpFn,
  discoverAccessibleAdAccountsFn,
  getExternalAdsOAuthUrl,
  getMarketingRoiClosedLoopMetrics,
  getStoreAdChannelsSettings,
  getStoreAdTargets,
  getStoreMarketingTierStatus,
  importDiscoveredMetaPixelsToSourcesFn,
  importSingleExternalCampaignFn,
  listAdCampaigns,
  listSavedUtmLinks,
  syncExternalAdCampaignMetricsFn,
  toggleAdCampaignStatus,
  upgradeStoreToWaesyMax,
  type AdCampaign,
  type SavedUtmLink,
} from "@/services/ads.functions";
import { calculateStoreLtvAndAdSpend } from "@/services/crm.functions";
import { executeMcpTool } from "@/services/mcp-server.functions";
import { orchestrateCampaignIntent } from "@/services/mcp-orchestrator.functions";
import type { DynamicRenderableBlock } from "@/types/ad-tech-mcp";

export const Route = createFileRoute("/workspace/marketing/anuncios")({
  validateSearch: (search: Record<string, unknown>) => {
    const allowed = ["resultados", "campanhas", "assistente", "canais", "utm"] as const;
    const rawTab = typeof search.tab === "string" ? search.tab : "";
    const tab = (allowed as readonly string[]).includes(rawTab)
      ? (rawTab as (typeof allowed)[number])
      : undefined;
    return { tab };
  },
  head: () => ({ meta: [{ title: "Campanhas | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const [
        campaigns,
        storeTargets,
        channelsSettings,
        tierStatus,
        roiMetrics,
        ltvMetrics,
        savedUtmLinks,
      ] = await Promise.all([
        listAdCampaigns(),
        getStoreAdTargets(),
        getStoreAdChannelsSettings(),
        getStoreMarketingTierStatus(),
        getMarketingRoiClosedLoopMetrics(),
        calculateStoreLtvAndAdSpend().catch(() => null),
        listSavedUtmLinks().catch(() => [] as SavedUtmLink[]),
      ]);
      return {
        campaigns,
        storeTargets,
        channelsSettings,
        tierStatus,
        roiMetrics,
        ltvMetrics,
        savedUtmLinks,
      };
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

function AnunciosWorkspacePage() {
  const router = useRouter();
  const navigate = useNavigate({ from: "/workspace/marketing/anuncios" });
  const searchParams = Route.useSearch() as { tab?: string };
  const {
    campaigns: initialCampaigns,
    storeTargets,
    channelsSettings,
    tierStatus: initialTierStatus,
    roiMetrics,
    ltvMetrics,
    savedUtmLinks,
  } = (Route.useLoaderData?.() as any) || {};

  const [tierStatus, setTierStatus] = useState<any>(
    initialTierStatus || { planTier: "free", isMaxUnlocked: false, boostDiscountPercent: 0 },
  );
  const [campaigns, setCampaigns] = useState<AdCampaign[]>(() =>
    Array.isArray(initialCampaigns) ? initialCampaigns : [],
  );
  const [unmatchedCampaigns, setUnmatchedCampaigns] = useState<UnmatchedExternalCampaign[]>([]);
  const activeTab = searchParams?.tab || "resultados";
  const setActiveTab = (nextTab: string) => {
    navigate({
      search: (prev: any) => ({ ...prev, tab: nextTab }),
      replace: true,
    });
  };
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [importingExternalId, setImportingExternalId] = useState<string | null>(null);
  const [isSyncingLiveMetrics, setIsSyncingLiveMetrics] = useState(false);

  // Sheets & Dialogs
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [selectedCampaign, setSelectedCampaign] = useState<AdCampaign | null>(null);
  const [maxUpsellOpen, setMaxUpsellOpen] = useState(false);
  const [isUpgradingMax, setIsUpgradingMax] = useState(false);

  // OAuth / Manual Token Sheet
  const [activationSheetPlatform, setActivationSheetPlatform] = useState<"meta_ads" | "google_ads" | null>(null);
  const [oauthTokenInput, setOauthTokenInput] = useState("");
  const [metaPixelId, setMetaPixelId] = useState(channelsSettings?.meta_ads?.pixel_id || "");
  const [metaAdAccountId, setMetaAdAccountId] = useState(channelsSettings?.meta_ads?.ad_account_id || "");
  const [googleConversionId, setGoogleConversionId] = useState(channelsSettings?.google_ads?.conversion_id || "");
  const [googleCustomerId, setGoogleCustomerId] = useState(channelsSettings?.google_ads?.customer_id || "");
  const [isSavingChannels, setIsSavingChannels] = useState(false);
  const [isStartingOAuthRedirect, setIsStartingOAuthRedirect] = useState(false);
  const [isDiscoveringAccounts, setIsDiscoveringAccounts] = useState(false);
  const [discoveredAccounts, setDiscoveredAccounts] = useState<Array<{ id: string; name: string }>>([]);
  const [discoveredPixels, setDiscoveredPixels] = useState<Array<{ id: string; name: string; accountId?: string }>>([]);
  const [isImportingPixels, setIsImportingPixels] = useState(false);

  // MCP Assistant State
  const [mcpPrompt, setMcpPrompt] = useState("");
  const [isGeneratingMcp, setIsGeneratingMcp] = useState(false);
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [dynamicBlock, setDynamicBlock] = useState<DynamicRenderableBlock | null>(null);
  const [diagnosticsReport, setDiagnosticsReport] = useState<any>(null);

  const isMetaConnected = Boolean(
    channelsSettings?.meta_ads?.connected ||
      (tierStatus?.connectedOAuthAccounts || []).some((a: any) => a.platform === "meta_ads" && a.status === "connected"),
  );
  const isGoogleConnected = Boolean(
    channelsSettings?.google_ads?.connected ||
      (tierStatus?.connectedOAuthAccounts || []).some((a: any) => a.platform === "google_ads" && a.status === "connected"),
  );

  const safeCampaigns = Array.isArray(campaigns) ? campaigns : [];
  const lastSyncedAt = useMemo(() => {
    const timestamps = safeCampaigns
      .map((c) => c.last_insights_sync_at)
      .filter((t): t is string => Boolean(t))
      .sort()
      .reverse();
    return timestamps[0] || null;
  }, [safeCampaigns]);

  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return safeCampaigns.filter((c) => {
      if (!c) return false;
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (q) {
        const matchTitle = (c.title || "").toLowerCase().includes(q);
        const matchLoc = (c.target_location || "").toLowerCase().includes(q);
        const matchPlat = (c.platform || "").toLowerCase().includes(q);
        if (!matchTitle && !matchLoc && !matchPlat) return false;
      }
      return true;
    });
  }, [safeCampaigns, statusFilter, searchQuery]);

  const tabs: WorkspaceToolbarTab[] = [
    { id: "resultados", label: "Resultados" },
    { id: "campanhas", label: "Campanhas", count: safeCampaigns.length },
    { id: "assistente", label: "Assistente IA" },
    { id: "canais", label: "Canais" },
    { id: "utm", label: "Links UTM", count: Array.isArray(savedUtmLinks) ? savedUtmLinks.length : 0 },
  ];

  const totalImpressions = safeCampaigns.reduce((acc, c) => acc + (c?.impressions_count || 0), 0);
  const totalClicks = safeCampaigns.reduce((acc, c) => acc + (c?.clicks_count || 0), 0);
  const observedSpendCampaigns = safeCampaigns.filter((c) => c?.spent_cents != null);
  const totalSpent =
    observedSpendCampaigns.length > 0
      ? observedSpendCampaigns.reduce((acc, c) => acc + Number(c.spent_cents || 0), 0)
      : null;
  const avgCtr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : "0.00";

  const dashboardMetrics: MetricCardItem[] = [
    {
      id: "impressions",
      label: "Impressões Totais",
      value: totalImpressions.toLocaleString("pt-BR"),
      description: "Visualizações agregadas (eventos + sync)",
      icon: Eye,
      variant: "primary",
    },
    {
      id: "clicks",
      label: "Cliques",
      value: totalClicks.toLocaleString("pt-BR"),
      description: "Cliques registrados nas campanhas",
      icon: TrendingUp,
      variant: "success",
    },
    {
      id: "ctr",
      label: "CTR Médio",
      value: `${avgCtr}%`,
      description: "Taxa de cliques sobre impressões",
      icon: Percent,
      variant: "info",
    },
    {
      id: "spent",
      label: "Gasto Real Observado",
      value: totalSpent == null ? "Não observado" : formatMoney(totalSpent),
      description: "Soma apenas valores de fonte observada",
      icon: DollarSign,
      variant: "warning",
    },
  ];

  const refreshData = async () => {
    const fresh = await listAdCampaigns().catch(() => null);
    if (Array.isArray(fresh)) setCampaigns(fresh);
    await router.invalidate();
  };

  const handleSyncLiveMetrics = async () => {
    setIsSyncingLiveMetrics(true);
    try {
      const res = await syncExternalAdCampaignMetricsFn({ data: { datePreset: "LAST_30_DAYS" } });
      const totalSpendSynced = (res.syncedCampaigns || []).reduce(
        (acc, c) => acc + Number(c.spendCents || 0),
        0,
      );
      if (Array.isArray((res as any).unmatchedCampaigns)) {
        setUnmatchedCampaigns((res as any).unmatchedCampaigns);
      }
      toast.success(
        `Sincronização concluída: ${res.syncedCount} campanha(s) (${formatMoney(totalSpendSynced)}).`,
      );
      await refreshData();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao sincronizar métricas externas.");
    } finally {
      setIsSyncingLiveMetrics(false);
    }
  };

  const handleImportExternal = async (item: UnmatchedExternalCampaign) => {
    setImportingExternalId(item.externalCampaignId);
    try {
      const res = await importSingleExternalCampaignFn({ data: item });
      setUnmatchedCampaigns((prev) =>
        prev.filter((u) => u.externalCampaignId !== item.externalCampaignId),
      );
      toast.success(res.alreadyExists ? "Campanha já estava importada." : "Campanha importada como pausada.");
      await refreshData();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao importar campanha externa.");
    } finally {
      setImportingExternalId(null);
    }
  };

  const handleToggle = async (c: AdCampaign) => {
    const newStatus = c.status === "active" ? "paused" : "active";
    setUpdatingId(c.id);
    try {
      await toggleAdCampaignStatus({ data: { campaignId: c.id, status: newStatus } });
      setCampaigns((prev) =>
        prev.map((item) => (item.id === c.id ? { ...item, status: newStatus } : item)),
      );
      toast.success(newStatus === "active" ? "Campanha ativada." : "Campanha pausada.");
    } catch {
      toast.error("Erro ao alterar status da campanha.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = (c: AdCampaign) => {
    confirmActionToast("Deseja excluir esta campanha?", async () => {
      setUpdatingId(c.id);
      try {
        await deleteAdCampaign({ data: { campaignId: c.id } });
        setCampaigns((prev) => prev.filter((item) => item.id !== c.id));
        toast.success("Campanha excluída.");
        await router.invalidate();
      } catch (err: any) {
        toast.error(err?.message || "Erro ao excluir campanha.");
      } finally {
        setUpdatingId(null);
      }
    });
  };

  const handleFastOAuthLogin = async (platform: "meta_ads" | "google_ads") => {
    setIsStartingOAuthRedirect(true);
    try {
      const res = await getExternalAdsOAuthUrl({
        data: {
          platform,
          returnTo: "/workspace/marketing/anuncios",
          originUrl: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });
      if (res?.configured && res.authUrl) {
        window.location.href = res.authUrl;
        return;
      }
      toast.info(res?.message || "Configure o App OAuth ou insira o token manualmente.");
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
        if (platform === "google_ads" && !googleCustomerId) setGoogleCustomerId(firstAcc.id);
        if (platform === "meta_ads" && !metaAdAccountId) setMetaAdAccountId(firstAcc.id);
        if (platform === "meta_ads" && (res?.pixels || []).length > 0 && !metaPixelId) {
          setMetaPixelId(res.pixels[0].id);
        }
        toast.success(`${res.accounts.length} conta(s) encontrada(s).`);
      } else {
        toast.info((res as any)?.message || "Nenhuma conta adicional descoberta.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha ao descobrir contas.");
    } finally {
      setIsDiscoveringAccounts(false);
    }
  };

  const handleRunMcpDiagnostics = async (customQuestion?: string) => {
    setIsGeneratingMcp(true);
    try {
      const diag = await diagnoseAdAccountsHealthMcpFn({
        data: { question: customQuestion || undefined, syncLiveFirst: true },
      });
      setDiagnosticsReport(diag);
      setActiveTab("assistente");
      toast.success("Diagnóstico de contas concluído.");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao auditar contas.");
    } finally {
      setIsGeneratingMcp(false);
    }
  };

  const handleToggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.info("Reconhecimento de voz não suportado neste navegador.");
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
      toast.error("Digite ou fale um comando.");
      return;
    }
    const lower = promptToUse.toLowerCase();
    const isDiag =
      lower.includes("diagnostic") ||
      lower.includes("diagnóstico") ||
      lower.includes("queda") ||
      lower.includes("saúde") ||
      lower.includes("auditar") ||
      lower.includes("verificar contas");

    if (isDiag) {
      await handleRunMcpDiagnostics(promptToUse);
      return;
    }

    setIsGeneratingMcp(true);
    try {
      const block = await orchestrateCampaignIntent({ data: { prompt: promptToUse } });
      if (block && ((block as any).payload || (block as any).proposal || (block as any).props)) {
        setDynamicBlock(block);
        toast.success("Proposta de campanha gerada.");
      } else {
        const res = await executeMcpTool({
          data: {
            tool: "generate_ad_campaign_proposal",
            arguments: {
              naturalLanguagePrompt: promptToUse,
              storeId: storeTargets?.storeId || safeCampaigns[0]?.store_id || undefined,
            },
          },
        });
        if (res.status === "success" && res.content?.[0]?.data?.block) {
          setDynamicBlock(res.content[0].data.block);
          toast.success("Proposta de campanha gerada.");
        } else {
          toast.error("Não foi possível gerar a proposta.");
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao conectar com o assistente.");
    } finally {
      setIsGeneratingMcp(false);
    }
  };

  return (
    <NicheOperationalGuard requiredNiches={[]}>
      <div className="space-y-6 w-full">
        <WorkspaceCanonicalToolbar
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          searchPlaceholder="Buscar campanha por título, local ou canal..."
          searchValue={searchQuery}
          onSearchChange={(val) => {
            setSearchQuery(val);
            if (val.trim() && activeTab !== "campanhas") setActiveTab("campanhas");
          }}
          onOpenDashboard={() => setDashboardOpen(true)}
          dashboardButtonLabel="Resumo Rápido"
          primaryAction={{
            label: "Novo Anúncio",
            icon: Plus,
            onClick: () => setQuickCreateOpen(true),
          }}
        />

        {activeTab === "resultados" && (
          <AdsOverviewDashboard
            campaigns={safeCampaigns}
            roiMetrics={roiMetrics}
            ltvMetrics={ltvMetrics}
            tierStatus={tierStatus}
            isSyncing={isSyncingLiveMetrics}
            isDiagnosing={isGeneratingMcp}
            lastSyncedAt={lastSyncedAt}
            onSync={handleSyncLiveMetrics}
            onDiagnose={() => handleRunMcpDiagnostics()}
            onOpenUpsell={() => setMaxUpsellOpen(true)}
            onNavigateTab={setActiveTab}
            onSelectCampaign={(camp) => setSelectedCampaign(camp)}
          />
        )}

        {activeTab === "campanhas" && (
          <AdsCampaignsPanel
            campaigns={filteredCampaigns}
            unmatchedCampaigns={unmatchedCampaigns}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            updatingId={updatingId}
            isSyncing={isSyncingLiveMetrics}
            importingExternalId={importingExternalId}
            onSync={handleSyncLiveMetrics}
            onToggleStatus={handleToggle}
            onDelete={handleDelete}
            onEdit={(camp) => setSelectedCampaign(camp)}
            onOpenQuickCreate={() => setQuickCreateOpen(true)}
            onOpenImportExport={() => setImportExportOpen(true)}
            onImportExternal={handleImportExternal}
            onBulkChanged={refreshData}
          />
        )}

        {activeTab === "assistente" && (
          <AdsAssistantMcpPanel
            storeTargets={storeTargets}
            tierStatus={tierStatus}
            mcpPrompt={mcpPrompt}
            onMcpPromptChange={setMcpPrompt}
            isGeneratingMcp={isGeneratingMcp}
            isListeningVoice={isListeningVoice}
            dynamicBlock={dynamicBlock}
            diagnosticsReport={diagnosticsReport}
            onToggleVoice={handleToggleVoice}
            onGenerateMcp={handleGenerateMcp}
            onDismissBlock={() => setDynamicBlock(null)}
            onDismissDiagnostics={() => setDiagnosticsReport(null)}
            onDraftSaved={refreshData}
            onOpenUpsell={() => setMaxUpsellOpen(true)}
          />
        )}

        {activeTab === "canais" && (
          <AdsChannelsPanel
            channelsSettings={channelsSettings}
            isMetaConnected={isMetaConnected}
            isGoogleConnected={isGoogleConnected}
            isMaxUnlocked={Boolean(tierStatus?.isMaxUnlocked)}
            isStartingOAuthRedirect={isStartingOAuthRedirect}
            isSyncing={isSyncingLiveMetrics}
            onFastOAuthLogin={handleFastOAuthLogin}
            onOpenManualSheet={setActivationSheetPlatform}
            onDiscoverAccounts={handleDiscoverAccounts}
            onSync={handleSyncLiveMetrics}
            onOpenUpsell={() => setMaxUpsellOpen(true)}
          />
        )}

        {activeTab === "utm" && <AdsUtmBuilderPanel initialLinks={savedUtmLinks || []} />}

        {/* Quick Dashboard Summary Sheet */}
        <WorkspaceDashboardSheet
          open={dashboardOpen}
          onOpenChange={setDashboardOpen}
          title="Performance"
          description="Resumo consolidado de impressões, cliques, CTR e gasto real observado."
          metrics={dashboardMetrics}
        />

        {/* Quick Create Sheet (with idempotency key) */}
        <AdsQuickCreateSheet
          open={quickCreateOpen}
          onOpenChange={setQuickCreateOpen}
          onCreated={refreshData}
        />

        {/* Campaign Detail / Edit / Duplicate / Boost Sheet */}
        <AdsCampaignDetailSheet
          campaign={selectedCampaign}
          open={Boolean(selectedCampaign)}
          onOpenChange={(open) => !open && setSelectedCampaign(null)}
          onChanged={refreshData}
        />

        {/* CSV / JSON Import & Export Dialog */}
        <AdsImportExportDialog
          open={importExportOpen}
          onOpenChange={setImportExportOpen}
          campaigns={safeCampaigns}
          onImported={refreshData}
        />

        {/* Waesy Max Upsell Sheet */}
        <Sheet open={maxUpsellOpen} onOpenChange={setMaxUpsellOpen}>
          <SheetContent side="bottom" className="rounded-t-lg max-w-xl mx-auto p-6 space-y-5">
            <SheetHeader className="space-y-1 text-left">
              <Badge variant="outline" className="w-fit text-xs">Exclusivo Waesy Max</Badge>
              <SheetTitle className="text-lg font-bold">Tráfego Externo</SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                Conecte Meta Ads e Google Ads via OAuth 2.0, gere criativos do catálogo e receba 50% de desconto em destaques internos.
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
                <span className="font-medium">Conector Oficial Meta & Google Ads</span>
                <Badge variant="outline" className="text-xs">Incluído</Badge>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
                <span className="font-medium">Subsídio em Destaques na Vitrine</span>
                <Badge variant="outline" className="text-xs">50% OFF</Badge>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setMaxUpsellOpen(false)}
                className="h-11 min-h-11 rounded-lg text-xs"
              >
                Agora não
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isUpgradingMax}
                onClick={async () => {
                  setIsUpgradingMax(true);
                  try {
                    const res = await upgradeStoreToWaesyMax();
                    if (res?.success) {
                      setTierStatus((prev: any) => ({
                        ...prev,
                        planTier: "max",
                        isMaxUnlocked: true,
                        boostDiscountPercent: 50,
                      }));
                      setMaxUpsellOpen(false);
                      toast.success("Waesy Max ativado.");
                      await router.invalidate();
                    }
                  } catch (e: any) {
                    toast.error(e?.message || "Erro ao ativar Waesy Max.");
                  } finally {
                    setIsUpgradingMax(false);
                  }
                }}
                className="h-11 min-h-11 rounded-lg text-xs font-bold px-5"
              >
                {isUpgradingMax ? "Ativando..." : "Ativar Waesy Max (R$ 99/mês)"}
              </Button>
            </div>
          </SheetContent>
        </Sheet>

        {/* Manual Token / OAuth Connection Sheet */}
        <Sheet open={Boolean(activationSheetPlatform)} onOpenChange={(open) => !open && setActivationSheetPlatform(null)}>
          <SheetContent side="bottom" className="rounded-t-lg max-w-xl mx-auto p-6 space-y-5">
            <SheetHeader className="space-y-1 text-left">
              <Badge variant="outline" className="w-fit text-xs">Conexão Segura</Badge>
              <SheetTitle className="text-lg font-bold">
                {activationSheetPlatform === "google_ads" ? "Conectar Google Ads" : "Conectar Meta Ads"}
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                Conecte via OAuth ou informe credenciais manualmente (armazenadas com AES-256-GCM).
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
                <span>{activationSheetPlatform === "google_ads" ? "Entrar com Google" : "Entrar com Meta"}</span>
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
                <Label className="text-xs font-bold">Contas Encontradas</Label>
                <div className="flex flex-wrap gap-2">
                  {discoveredAccounts.map((acc) => (
                    <Button
                      key={acc.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (activationSheetPlatform === "google_ads") setGoogleCustomerId(acc.id);
                        else setMetaAdAccountId(acc.id);
                        toast.success(`Conta ${acc.id} selecionada.`);
                      }}
                      className="h-11 min-h-11 rounded-lg text-xs font-mono"
                    >
                      {acc.name} ({acc.id})
                    </Button>
                  ))}
                </div>
                {discoveredPixels.length > 0 && activationSheetPlatform === "meta_ads" && (
                  <div className="pt-2 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs font-semibold text-muted-foreground">
                        Pixels ({discoveredPixels.length})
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
                            toast.success(`${imp.importedCount} pixel(s) importado(s).`);
                          } catch (err: any) {
                            toast.error(err?.message || "Falha ao importar pixels.");
                          } finally {
                            setIsImportingPixels(false);
                          }
                        }}
                        className="h-11 min-h-11 rounded-lg text-xs font-semibold"
                      >
                        {isImportingPixels ? "Importando..." : "Importar para Multi-Pixels"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">
                  {activationSheetPlatform === "google_ads" ? "Customer ID" : "Ad Account ID"}
                </Label>
                <Input
                  value={activationSheetPlatform === "google_ads" ? googleCustomerId : metaAdAccountId}
                  onChange={(e) =>
                    activationSheetPlatform === "google_ads"
                      ? setGoogleCustomerId(e.target.value)
                      : setMetaAdAccountId(e.target.value)
                  }
                  placeholder={activationSheetPlatform === "google_ads" ? "123-456-7890" : "act_123456789"}
                  className="h-11 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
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
                  className="h-11 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">OAuth 2.0 Access Token</Label>
                <Input
                  type="password"
                  value={oauthTokenInput}
                  onChange={(e) => setOauthTokenInput(e.target.value)}
                  placeholder="Cole o token ou deixe vazio para manter o atual"
                  className="h-11 rounded-lg text-xs font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setActivationSheetPlatform(null)}
                className="h-11 min-h-11 rounded-lg text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSavingChannels}
                onClick={async () => {
                  const targetPlatform = activationSheetPlatform || "meta_ads";
                  const accId = targetPlatform === "google_ads" ? googleCustomerId : metaAdAccountId;
                  const pixId = targetPlatform === "google_ads" ? googleConversionId : metaPixelId;
                  const alreadyConnected = targetPlatform === "google_ads" ? isGoogleConnected : isMetaConnected;
                  if (!accId.trim() || (!oauthTokenInput.trim() && !alreadyConnected)) {
                    toast.error("Informe o ID da conta e o Token OAuth 2.0.");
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
                    toast.success("Credencial encriptada e integração ativada.");
                    setOauthTokenInput("");
                    setActivationSheetPlatform(null);
                    await router.invalidate();
                  } catch (err: any) {
                    toast.error(err?.message || "Erro ao ativar integração.");
                  } finally {
                    setIsSavingChannels(false);
                  }
                }}
                className="h-11 min-h-11 rounded-lg text-xs font-bold px-6"
              >
                {isSavingChannels ? "Salvando..." : "Salvar e Conectar"}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </NicheOperationalGuard>
  );
}
