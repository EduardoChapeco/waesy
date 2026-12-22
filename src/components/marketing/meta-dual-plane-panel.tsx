import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  KeyRound,
  Link2,
  Play,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PasswordField } from "@/components/ui/password-field";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_STORE_COMMERCIAL_POLICY,
  type StoreCommercialPolicy,
} from "@/lib/commercial/commercial-policies";
import {
  getCommercialGovernanceConfigFn,
  saveCommercialPoliciesFn,
} from "@/services/commercial-policies.functions";
import { formatMoney } from "@/lib/money";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import {
  getMetaDualPlaneDashboardFn,
  runMetaRemoteConnectorActionFn,
  saveMetaSystemUserTokenFn,
  scheduleDualPlaneMonitoringFn,
  syncMetaDualPlaneNowFn,
  syncRetentionCustomAudienceFn,
  type MetaDualPlaneDashboardDTO,
  type RetentionAudienceType,
} from "@/services/meta-dual-plane.functions";
import { startExternalMcpOAuthFlow, syncExternalMcpServerTools } from "@/services/mcp-connectors.functions";

export interface MetaDualPlanePanelProps {
  mode?: "ads" | "telemetry" | "groups";
  storeId?: string;
}

const WINDOW_OPTIONS = [
  { days: 30, label: "30 dias" },
  { days: 90, label: "90 dias" },
  { days: 365, label: "12 meses" },
] as const;

const AUDIENCE_SEGMENTS: Array<{
  type: RetentionAudienceType;
  label: string;
  scope: string;
}> = [
  {
    type: "churn_d1_exclusion",
    label: "Exclusão Saída 24h",
    scope: "Saíram em até 24h sem comprar",
  },
  {
    type: "retained_d14_seed",
    label: "Retidos 14+ Dias",
    scope: "Ativos há pelo menos 14 dias",
  },
  {
    type: "buyers_high_ltv_seed",
    label: "Melhores Compradores",
    scope: "Clientes com receita confirmada",
  },
  {
    type: "group_active_members",
    label: "Membros Ativos",
    scope: "Participantes ativos em grupos",
  },
];

function formatDurationShort(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "—";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)}h`;
  return `${(seconds / 86_400).toFixed(1)}d`;
}

function eventLabel(type: string): string {
  if (type === "joined") return "Entrada";
  if (type === "rejoined") return "Reentrada";
  if (type === "left") return "Saída";
  if (type === "removed") return "Remoção";
  if (type === "promoted") return "Admin";
  return type;
}

function confidenceLabel(conf: string): string {
  if (conf === "deterministic_leadgen") return "Lead Meta";
  if (conf === "deterministic_phone") return "Telefone";
  if (conf === "window_probabilistic") return "Janela 15m";
  if (conf === "organic") return "Orgânico";
  return "Direto";
}

function formatHealthStatusLabel(raw: string | null | undefined): string {
  const key = (raw || "").toLowerCase();
  if (key === "unconfigured" || !key) return "Não configurado";
  if (key === "healthy" || key === "ok" || key === "connected") return "Conectado";
  if (key === "degraded" || key === "warning") return "Degradado";
  if (key === "error" || key === "failed") return "Erro";
  if (key === "pending") return "Pendente";
  return raw || "Não configurado";
}

export function MetaDualPlanePanel({ mode = "ads", storeId }: MetaDualPlanePanelProps) {
  const [windowDays, setWindowDays] = useState<number>(90);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isConnectingRemote, setIsConnectingRemote] = useState(false);
  const [isTogglingSchedule, setIsTogglingSchedule] = useState(false);
  const [syncingAudience, setSyncingAudience] = useState<RetentionAudienceType | null>(null);
  const [remoteActionsOpen, setRemoteActionsOpen] = useState(false);
  const [runningToolName, setRunningToolName] = useState<string | null>(null);
  const { isCompact } = useWindowSizeClass();
  const [lastRemoteOutput, setLastRemoteOutput] = useState<{ toolName: string; summary: string } | null>(null);

  const [tokenDialogOpen, setTokenDialogOpen] = useState(false);
  const [savingToken, setSavingToken] = useState(false);
  const [storePolicy, setStorePolicy] = useState<StoreCommercialPolicy>(
    DEFAULT_STORE_COMMERCIAL_POLICY,
  );
  const [togglingMetaSync, setTogglingMetaSync] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getCommercialGovernanceConfigFn({ data: {} })
      .then((res) => {
        if (!cancelled && res?.policy) setStorePolicy(res.policy);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [storeId]);

  const isMetaSyncEnabled =
    storePolicy.conflict_resolution_mode !== "manual_only" &&
    storePolicy.sync_policies.meta_ads.enabled &&
    storePolicy.sync_policies.meta_ads.mode !== "manual";

  const handleToggleMetaApiSync = async (enabled: boolean) => {
    setTogglingMetaSync(true);
    try {
      const nextPolicy: StoreCommercialPolicy = {
        ...storePolicy,
        conflict_resolution_mode:
          enabled && storePolicy.conflict_resolution_mode === "manual_only"
            ? "preserve_manual"
            : storePolicy.conflict_resolution_mode,
        sync_policies: {
          ...storePolicy.sync_policies,
          meta_ads: {
            ...storePolicy.sync_policies.meta_ads,
            enabled,
            mode: enabled && storePolicy.sync_policies.meta_ads.mode === "manual"
              ? "hybrid"
              : storePolicy.sync_policies.meta_ads.mode,
          },
        },
      };
      const res = await saveCommercialPoliciesFn({ data: nextPolicy });
      setStorePolicy(res.policy);
      toast.success(
        enabled
          ? "Sincronização Meta Ads ativada."
          : "Sincronização Meta Ads desativada (modo manual preservado).",
      );
    } catch (err: any) {
      toast.error(err?.message || "Erro ao alterar sincronização Meta Ads.");
    } finally {
      setTogglingMetaSync(false);
    }
  };
  const [sysTokenInput, setSysTokenInput] = useState("");
  const [adAccountInput, setAdAccountInput] = useState("");
  const [pixelInput, setPixelInput] = useState("");
  const [capiTokenInput, setCapiTokenInput] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("remote_oauth_connected");
    const oauthErr = params.get("remote_oauth_error");
    const toolsCount = params.get("tools_count");
    if (connected === "1") {
      toast.success(
        toolsCount
          ? `Conector remoto conectado (${toolsCount} ações disponíveis).`
          : "Conector remoto conectado.",
      );
      params.delete("remote_oauth_connected");
      params.delete("tools_count");
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState({}, "", nextUrl);
    } else if (oauthErr) {
      toast.error(oauthErr);
      params.delete("remote_oauth_error");
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState({}, "", nextUrl);
    }
  }, []);

  const {
    data: dashboard,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<MetaDualPlaneDashboardDTO>({
    queryKey: ["meta-dual-plane-dashboard", storeId || "active", windowDays],
    queryFn: () =>
      getMetaDualPlaneDashboardFn({
        data: {
          ...(storeId ? { storeId } : {}),
          windowDays,
        },
      }),
  });

  const handleSyncNow = async () => {
    if (!isMetaSyncEnabled) {
      toast.info("Sincronização Meta Ads está desativada. Ative o interruptor Sync Meta Ads para sincronizar.");
      return;
    }
    setIsSyncing(true);
    try {
      const res = await syncMetaDualPlaneNowFn({
        data: {
          ...(storeId ? { storeId } : {}),
          windowDays,
        },
      });
      toast.success(
        `${res.syncSummary.campaignsSynced} campanhas e ${res.syncSummary.dailyRowsSynced} registros diarios atualizados.`,
      );
      await refetch();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao sincronizar dados Meta.");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConnectRemote = async () => {
    setIsConnectingRemote(true);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : undefined;
      const returnTo =
        mode === "telemetry"
          ? "/workspace/marketing/telemetria"
          : mode === "groups"
            ? "/workspace/atendimento/grupos"
            : "/workspace/marketing/anuncios";

      if (dashboard?.status.remoteConnector.connected && dashboard.status.remoteConnector.serverId) {
        await syncExternalMcpServerTools({ data: { id: dashboard.status.remoteConnector.serverId } });
        toast.success("Conector remoto sincronizado.");
        await refetch();
        return;
      }

      const res = await startExternalMcpOAuthFlow({
        data: {
          preset: "meta_ads_official",
          returnTo,
          ...(storeId ? { storeId } : {}),
          ...(origin ? { origin } : {}),
        },
      });
      if (res.configured && res.authUrl && typeof window !== "undefined") {
        window.location.href = res.authUrl;
        return;
      }
      toast.info(res.message || "Configure o aplicativo Meta nas credenciais da conta.");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao iniciar conexao remota.");
    } finally {
      setIsConnectingRemote(false);
    }
  };

  const handleSaveSystemToken = async () => {
    if (sysTokenInput.trim().length < 20 || adAccountInput.trim().length < 4) {
      toast.error("Informe o token permanente e o ID da conta.");
      return;
    }
    setSavingToken(true);
    try {
      const res = await saveMetaSystemUserTokenFn({
        data: {
          ...(storeId ? { storeId } : {}),
          systemUserToken: sysTokenInput.trim(),
          adAccountId: adAccountInput.trim(),
          pixelId: pixelInput.trim() || null,
          capiAccessToken: capiTokenInput.trim() || null,
          verifyLive: true,
        },
      });
      toast.success(`Conta ${res.adAccountId} validada e salva no cofre.`);
      setTokenDialogOpen(false);
      setSysTokenInput("");
      setCapiTokenInput("");
      await refetch();
    } catch (err: any) {
      toast.error(err?.message || "Nao foi possivel validar o token Meta.");
    } finally {
      setSavingToken(false);
    }
  };

  const handleToggleSchedule = async () => {
    setIsTogglingSchedule(true);
    try {
      const nextEnabled = !dashboard?.status.scheduledMonitoring.enabled;
      await scheduleDualPlaneMonitoringFn({
        data: {
          ...(storeId ? { storeId } : {}),
          enabled: nextEnabled,
          cronExpression: "0 8 * * *",
        },
      });
      toast.success(nextEnabled ? "Rotina diaria ativada (08:00)." : "Rotina diaria pausada.");
      await refetch();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao atualizar rotina diaria.");
    } finally {
      setIsTogglingSchedule(false);
    }
  };

  const handleSyncAudience = async (audienceType: RetentionAudienceType, dryRun: boolean) => {
    setSyncingAudience(audienceType);
    try {
      const res = await syncRetentionCustomAudienceFn({
        data: {
          ...(storeId ? { storeId } : {}),
          audienceType,
          dryRun,
        },
      });
      if (res.status === "failed") {
        toast.error(res.message);
      } else {
        toast.success(`${res.audienceName}: ${res.recordsHashed} contato(s) — ${res.message}`);
      }
      await refetch();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao atualizar publico.");
    } finally {
      setSyncingAudience(null);
    }
  };

  const handleRunRemoteAction = async (toolName: string) => {
    const serverSlug = dashboard?.status.remoteConnector.serverSlug;
    if (!serverSlug) return;
    setRunningToolName(toolName);
    try {
      const res = await runMetaRemoteConnectorActionFn({
        data: {
          ...(storeId ? { storeId } : {}),
          serverSlug,
          toolName,
          args: {},
        },
      });
      if (res.status === "error") {
        toast.error(res.summary || "Falha ao executar ação remota.");
      } else {
        setLastRemoteOutput({ toolName, summary: res.summary });
        toast.success(`Ação ${toolName} concluída.`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha ao executar ação remota.");
    } finally {
      setRunningToolName(null);
    }
  };

  if (isLoading) {
    return (
      <section className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Skeleton className="h-7 w-48" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-11 w-28" />
            <Skeleton className="h-11 w-32" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </section>
    );
  }

  if (isError || !dashboard) {
    return (
      <section className="rounded-xl border border-border/60 bg-card p-6 space-y-4">
        <div className="flex items-center gap-2 text-destructive">
          <AlertTriangle className="size-5 shrink-0" />
          <h2 className="text-base font-semibold">Falha ao carregar dados</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          {(error as Error)?.message || "Nao foi possivel consultar as metricas de grupos e receita."}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => void refetch()}
          className="h-11 min-h-11 px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Tentar Novamente
        </Button>
      </section>
    );
  }

  const { status, unitEconomics: ue, recentGroupEvents, audienceLogs } = dashboard;

  return (
    <section className="space-y-8">
      {/* Cabecalho silencioso + janela + acao primaria unica + navegacao bidirecional */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {mode === "groups" ? "Retenção e Receita" : "Funil de Grupos e Receita"}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {WINDOW_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => setWindowDays(opt.days)}
                className={cn(
                  "h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-medium transition-colors duration-200 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  windowDays === opt.days
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode !== "groups" && (
            <Button
              asChild
              variant="outline"
              className="h-11 min-h-11 px-4 text-xs font-medium gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Link to="/workspace/atendimento/grupos">
                <Users className="size-4" />
                <span>Ver Grupos</span>
              </Link>
            </Button>
          )}
          {mode !== "ads" && (
            <Button
              asChild
              variant="outline"
              className="h-11 min-h-11 px-4 text-xs font-medium gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Link to="/workspace/marketing/anuncios" search={{ tab: undefined }}>
                <ArrowUpRight className="size-4" />
                <span>Ver Campanhas</span>
              </Link>
            </Button>
          )}
          {mode !== "telemetry" && (
            <Button
              asChild
              variant="outline"
              className="h-11 min-h-11 px-4 text-xs font-medium gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Link to="/workspace/marketing/telemetria">
                <Activity className="size-4" />
                <span>Ver Métricas</span>
              </Link>
            </Button>
          )}
          <div
            className={cn(
              "flex items-center gap-2 px-3 h-11 min-h-11 rounded-lg border bg-card",
              status.directApi.connected ? "border-border/70" : "border-warning/40 bg-warning/5",
            )}
          >
            <Switch
              id="meta-panel-sync-toggle"
              disabled={togglingMetaSync || !status.directApi.connected}
              checked={status.directApi.connected && isMetaSyncEnabled}
              onCheckedChange={(checked) => void handleToggleMetaApiSync(checked)}
            />
            <Label
              htmlFor="meta-panel-sync-toggle"
              className="text-xs font-medium text-foreground cursor-pointer whitespace-nowrap"
            >
              {!status.directApi.connected
                ? "Sync API: Sem conexão"
                : `Sync API: ${isMetaSyncEnabled ? "Ativo" : "Pausado"}`}
            </Label>
          </div>
          <Button
            type="button"
            disabled={isSyncing || !isMetaSyncEnabled || !status.directApi.connected}
            title={
              !status.directApi.connected
                ? "Vincule a conta Meta em Configurações > Integrações para sincronizar"
                : undefined
            }
            onClick={handleSyncNow}
            className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <RefreshCw className={cn("size-4", isSyncing && "animate-spin motion-reduce:animate-none")} />
            <span>{isSyncing ? "Sincronizando" : "Sincronizar"}</span>
          </Button>
        </div>
      </div>

      {/* Em Métricas/Grupos: faixa compacta de status com atalho para Integrações */}
      {mode === "telemetry" && (
        <div className="rounded-xl border border-border/70 bg-card px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className={cn("size-4 shrink-0", status.directApi.connected ? "text-success" : "text-muted-foreground")} />
              <span className="font-medium text-foreground">Meta API:</span>
              <Badge
                variant="outline"
                className={cn(
                  "text-2xs",
                  status.directApi.connected
                    ? "text-success border-success/30 bg-success/10"
                    : "text-muted-foreground",
                )}
              >
                {status.directApi.hasSystemUserToken
                  ? "Token Permanente"
                  : status.directApi.connected
                    ? "Ativa"
                    : "Pendente"}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <Link2 className={cn("size-4 shrink-0", status.remoteConnector.connected ? "text-success" : "text-muted-foreground")} />
              <span className="font-medium text-foreground">Conector Remoto:</span>
              <Badge variant="outline" className="text-2xs">
                {formatHealthStatusLabel(status.remoteConnector.healthStatus)}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Clock className="size-3.5 shrink-0" />
              <span>Rotina 08:00: {status.scheduledMonitoring.enabled ? "Ativa" : "Pausada"}</span>
            </div>
          </div>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-11 sm:h-9 px-3 text-xs font-medium gap-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Link to="/workspace/configuracoes/integracoes" search={{ tab: "growth_pixels" }}>
              <KeyRound className="size-3.5" />
              <span>Gerenciar em Integrações</span>
            </Link>
          </Button>
        </div>
      )}

      {/* Plano Dual de Conexoes completo apenas em modo Ads */}
      {mode === "ads" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-primary shrink-0" />
                  <h3 className="text-sm font-semibold text-foreground">API em Tempo Real</h3>
                </div>
                <p className="text-xs text-muted-foreground font-mono">
                  {status.directApi.adAccountId ? `Conta ${status.directApi.adAccountId}` : "Conta não vinculada"}
                  {status.directApi.pixelId ? ` · Pixel ${status.directApi.pixelId}` : ""}
                </p>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "text-xs",
                  status.directApi.connected
                    ? "text-success border-success/30 bg-success/10"
                    : "text-muted-foreground",
                )}
              >
                {status.directApi.hasSystemUserToken
                  ? "Token Permanente"
                  : status.directApi.connected
                    ? "Ativa"
                    : "Pendente"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-border/50">
              <div>
                <span className="text-muted-foreground block">Conversões</span>
                <span className="font-medium text-foreground">
                  {status.directApi.hasCapiToken ? "CAPI Ativo" : "Sem Token"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Série Diária</span>
                <span className="font-mono tabular-nums font-medium text-foreground">
                  {status.directApi.dailyRowsCount}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Rotina 08:00</span>
                <span className="font-medium text-foreground">
                  {status.scheduledMonitoring.enabled ? "Ativa" : "Pausada"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAdAccountInput(status.directApi.adAccountId || "");
                  setPixelInput(status.directApi.pixelId || "");
                  setTokenDialogOpen(true);
                }}
                className="h-11 min-h-11 px-4 text-xs font-medium gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <KeyRound className="size-4" />
                <span>Configurar Token</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={isTogglingSchedule}
                onClick={handleToggleSchedule}
                className="h-11 min-h-11 px-4 text-xs font-medium gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Clock className="size-4" />
                <span>{status.scheduledMonitoring.enabled ? "Pausar Rotina" : "Ativar Rotina"}</span>
              </Button>
            </div>
          </div>

          <div className="rounded-xl bg-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Link2 className="size-4 text-primary shrink-0" />
                  <h3 className="text-sm font-semibold text-foreground">Conector Remoto</h3>
                </div>
                <p className="text-xs text-muted-foreground font-mono">
                  {status.remoteConnector.endpointUrl.replace(/^https:\/\//, "")}
                </p>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "text-xs",
                  status.remoteConnector.connected
                    ? "text-success border-success/30 bg-success/10"
                    : "text-muted-foreground",
                )}
              >
                {status.remoteConnector.connected ? "Conectado" : "Desconectado"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-border/50">
              <div>
                <span className="text-muted-foreground block">Autenticação</span>
                <span className="font-mono text-foreground">OAuth 2.1 PKCE</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Ações Ativas</span>
                <span className="font-mono tabular-nums font-medium text-foreground">
                  {status.remoteConnector.toolCount}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Estado</span>
                <span className="font-medium text-foreground">
                  {formatHealthStatusLabel(status.remoteConnector.healthStatus)}
                </span>
              </div>
            </div>

            {status.remoteConnector.lastError && (
              <p className="text-xs text-destructive">{status.remoteConnector.lastError}</p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={isConnectingRemote}
                onClick={handleConnectRemote}
                className="h-11 min-h-11 px-4 text-xs font-medium gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Link2 className="size-4" />
                <span>
                  {isConnectingRemote
                    ? "Conectando"
                    : status.remoteConnector.connected
                      ? "Atualizar Catálogo"
                      : "Conectar Remoto"}
                </span>
              </Button>
              {status.remoteConnector.connected && status.remoteConnector.toolsPreview.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setRemoteActionsOpen((prev) => !prev)}
                  className="h-11 min-h-11 px-4 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {remoteActionsOpen ? "Ocultar Ações" : "Ver Ações"}
                </Button>
              )}
            </div>

            {remoteActionsOpen && status.remoteConnector.toolsPreview.length > 0 && (
              <div className="pt-3 border-t border-border/50 space-y-2">
                <div className="divide-y divide-border/40 max-h-48 overflow-y-auto">
                  {status.remoteConnector.toolsPreview.slice(0, 8).map((tool) => (
                    <div key={tool.name} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-mono text-foreground break-words">{tool.name}</p>
                        <p className="text-muted-foreground line-clamp-1">{tool.description}</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={runningToolName === tool.name}
                        onClick={() => handleRunRemoteAction(tool.name)}
                        aria-label={`Executar ${tool.name}`}
                        className="h-11 min-h-11 px-3 text-xs shrink-0 gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Play className="size-3.5" />
                        <span>{runningToolName === tool.name ? "Rodando" : "Executar"}</span>
                      </Button>
                    </div>
                  ))}
                </div>
                {lastRemoteOutput && (
                  <pre className="rounded-lg bg-muted/40 p-3 text-xs font-mono text-foreground break-words overflow-y-auto max-h-40 whitespace-pre-wrap">
                    {`${lastRemoteOutput.toolName}\n${lastRemoteOutput.summary.slice(0, 1200)}`}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Alertas Operacionais Automaticos */}
      {ue.anomalies.length > 0 && (
        <div className="rounded-xl bg-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">Alertas Operacionais</h3>
            <Badge variant="outline" className="text-xs text-warning border-warning/30 bg-warning/10">
              {ue.anomalies.length}
            </Badge>
          </div>
          <div className="divide-y divide-border/50">
            {ue.anomalies.map((an, idx) => (
              <div key={`${an.code}-${an.campaignId || idx}`} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      className={cn(
                        "size-4 shrink-0",
                        an.severity === "critical" ? "text-destructive" : "text-warning",
                      )}
                    />
                    <span className="text-sm font-medium text-foreground">{an.title}</span>
                    {an.campaignName && (
                      <span className="text-xs text-muted-foreground font-mono">{an.campaignName}</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{an.recommendedAction}</p>
                </div>
                <span className="text-xs font-mono tabular-nums font-semibold text-foreground shrink-0">
                  {an.metricLabel}:{" "}
                  {an.code === "cpg_spike" ? formatMoney(an.currentValue) : an.currentValue}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Faixa Principal de Unit Economics (Funil de Grupos + LTV + CAC + Churn) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground">Entradas em Grupos</span>
          <p className="text-2xl font-semibold tabular-nums text-foreground">{ue.totalGroupJoins}</p>
          <span className="text-xs text-muted-foreground tabular-nums">
            Ativos: {ue.activeGroupMembers} · Saídas: {ue.totalGroupLeaves}
          </span>
        </div>

        <div className="rounded-xl bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground">Custo por Entrada</span>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {ue.cpgCents !== null ? formatMoney(ue.cpgCents) : "—"}
          </p>
          <span className="text-xs text-muted-foreground tabular-nums">
            Retido D7: {ue.costPerRetainedD7Cents !== null ? formatMoney(ue.costPerRetainedD7Cents) : "—"}
          </span>
        </div>

        <div className="rounded-xl bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground">Saídas e Permanência</span>
          <p className="text-2xl font-semibold tabular-nums text-foreground">{ue.churnRateD1}%</p>
          <span className="text-xs text-muted-foreground tabular-nums">
            7 dias: {ue.churnRateD7}% · Média: {ue.avgTenureDays}d
          </span>
        </div>

        <div className="rounded-xl bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground">Receita e Retorno</span>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {formatMoney(ue.totalRevenueCents)}
          </p>
          <span className="text-xs text-muted-foreground tabular-nums">
            Retorno: {ue.realRoas !== null ? `${ue.realRoas}x` : "—"} · Inv: {formatMoney(ue.totalSpendCents)}
          </span>
        </div>
      </div>

      {/* Faixa Secundaria: LTV por Horizonte, CAC, Payback e Conversao de Grupo */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground">Receita/Cliente (30d)</span>
          <p className="text-lg font-semibold tabular-nums text-foreground">{formatMoney(ue.ltv30dCents)}</p>
          <span className="text-2xs text-muted-foreground">Últimos 30 dias</span>
        </div>
        <div className="rounded-xl bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground">Receita/Cliente (90d)</span>
          <p className="text-lg font-semibold tabular-nums text-foreground">{formatMoney(ue.ltv90dCents)}</p>
          <span className="text-2xs text-muted-foreground">Últimos 90 dias</span>
        </div>
        <div className="rounded-xl bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground">Receita Total/Cliente</span>
          <p className="text-lg font-semibold tabular-nums text-foreground">{formatMoney(ue.ltvTotalCents)}</p>
          <span className="text-2xs text-muted-foreground">Histórico acumulado</span>
        </div>
        <div className="rounded-xl bg-card p-4 space-y-1">
          <span className="text-xs text-muted-foreground">Custo por Cliente e Retorno</span>
          <p className="text-lg font-semibold tabular-nums text-foreground">
            {ue.cacCents !== null ? formatMoney(ue.cacCents) : "—"}
          </p>
          <span className="text-xs text-muted-foreground tabular-nums">
            {ue.ltvToCacRatio !== null ? `${ue.ltvToCacRatio}x` : "—"}
            {ue.paybackDays !== null ? ` · Retorno em ${ue.paybackDays}d` : ""}
          </span>
        </div>
        <div className="rounded-xl bg-card p-4 space-y-1 col-span-2 lg:col-span-1">
          <span className="text-xs text-muted-foreground">Grupo para Venda</span>
          <p className="text-lg font-semibold tabular-nums text-foreground">{ue.groupToSaleRate}%</p>
          <span className="text-xs text-muted-foreground tabular-nums">
            {ue.groupBuyersCount} compradores
            {ue.avgDaysToPurchase !== null ? ` · ${ue.avgDaysToPurchase}d` : ""}
          </span>
        </div>
      </div>

      {/* Desempenho por Campanha (Bifurcado: tabela desktop / lista compacta mobile) */}
      <div className="rounded-xl bg-card p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Campanhas e Retenção</h3>
        {ue.breakdownByCampaign.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">
            Nenhuma campanha sincronizada nesta janela.
          </p>
        ) : !isCompact ? (
          <div className="overflow-x-auto scroll-area-table">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border/60 text-muted-foreground">
                  <th className="py-3 pr-3 font-medium">Campanha</th>
                  <th className="py-3 px-3 font-medium text-right">Investido</th>
                  <th className="py-3 px-3 font-medium text-right">Entradas</th>
                  <th className="py-3 px-3 font-medium text-right">Custo/Entrada</th>
                  <th className="py-3 px-3 font-medium text-right">Saídas (1º Dia)</th>
                  <th className="py-3 px-3 font-medium text-right">Receita</th>
                  <th className="py-3 pl-3 font-medium text-right">Retorno</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {ue.breakdownByCampaign.slice(0, 12).map((row) => (
                  <tr key={row.campaignId} className="hover:bg-muted/30 transition-colors duration-150 motion-reduce:transition-none">
                    <td className="py-3 pr-3 font-medium text-foreground">{row.campaignName}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{formatMoney(row.spendCents)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{row.groupJoinsCount}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {row.cpgCents !== null ? formatMoney(row.cpgCents) : "—"}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{row.churnRateD1}%</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">
                      {formatMoney(row.revenueCents)}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-foreground">
                      {row.roas !== null ? `${row.roas}x` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {ue.breakdownByCampaign.slice(0, 12).map((row) => (
              <div key={row.campaignId} className="py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">{row.campaignName}</span>
                  <span className="text-xs font-mono tabular-nums font-semibold">
                    {row.roas !== null ? `${row.roas}x` : "—"}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-muted-foreground font-mono tabular-nums">
                  <span>Inv: {formatMoney(row.spendCents)}</span>
                  <span>Entr: {row.groupJoinsCount}</span>
                  <span>Rec: {formatMoney(row.revenueCents)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Grupos e Vendedores (2 colunas desktop, 1 coluna mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-foreground">Desempenho por Grupo</h3>
          {ue.breakdownByGroup.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              Aguardando entradas ou saidas nos grupos conectados.
            </p>
          ) : (
            <div className="divide-y divide-border/50">
              {ue.breakdownByGroup.slice(0, 8).map((grp) => (
                <div key={grp.groupId} className="py-3 flex items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-medium text-foreground break-words">{grp.groupName}</p>
                    <p className="text-xs text-muted-foreground font-mono tabular-nums">
                      Ativos: {grp.activeMembersCount}/{grp.joinsCount} · Retencao: {grp.retentionRate}% · Media: {grp.avgTenureDays}d
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold font-mono tabular-nums text-foreground">
                      {formatMoney(grp.revenueCents)}
                    </p>
                    <p className="text-xs text-muted-foreground font-mono tabular-nums">
                      Conv: {grp.groupToSaleRate}%
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl bg-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-foreground">Vendas por Vendedor</h3>
          {ue.breakdownBySeller.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              Nenhuma venda atribuida nesta janela.
            </p>
          ) : (
            <div className="divide-y divide-border/50">
              {ue.breakdownBySeller.slice(0, 8).map((sel) => (
                <div key={sel.sellerKey} className="py-3 flex items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-medium text-foreground break-words">{sel.sellerName}</p>
                    <p className="text-xs text-muted-foreground font-mono tabular-nums">
                      {sel.salesCount} vendas · {sel.fromGroupSalesCount} via grupo · Ticket {formatMoney(sel.avgTicketCents)}
                    </p>
                  </div>
                  <p className="text-sm font-semibold font-mono tabular-nums text-foreground shrink-0">
                    {formatMoney(sel.revenueCents)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Publicos Personalizados de Retencao e Exclusao de Churn */}
      {mode !== "groups" && (
        <div className="rounded-xl bg-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-foreground">Públicos de Retenção</h3>
          <div className="divide-y divide-border/50">
            {AUDIENCE_SEGMENTS.map((seg) => {
              const lastLog = audienceLogs.find((l) => l.audienceType === seg.type);
              const busy = syncingAudience === seg.type;
              return (
                <div
                  key={seg.type}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-foreground">{seg.label}</span>
                      {lastLog && (
                        <Badge variant="outline" className="text-xs font-mono tabular-nums">
                          {lastLog.recordsHashed} contatos
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{seg.scope}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => handleSyncAudience(seg.type, true)}
                      className="h-11 min-h-11 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      Simular
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => handleSyncAudience(seg.type, false)}
                      className="h-11 min-h-11 px-4 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {busy ? "Enviando" : "Atualizar"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Eventos Recentes de Entrada/Saida + Confirmacao CAPI */}
      <div className="rounded-xl bg-card p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Eventos Recentes de Grupo</h3>
        {recentGroupEvents.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">
            Nenhum evento de entrada ou saída registrado ainda.
          </p>
        ) : (
          <div className="divide-y divide-border/50">
            {recentGroupEvents.slice(0, 12).map((ev) => (
              <div
                key={ev.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs",
                      ev.eventType === "joined" || ev.eventType === "rejoined"
                        ? "text-success border-success/30 bg-success/10"
                        : "text-destructive border-destructive/30 bg-destructive/10",
                    )}
                  >
                    {eventLabel(ev.eventType)}
                  </Badge>
                  <span className="font-medium text-foreground">{ev.groupSubject}</span>
                  <span className="font-mono text-muted-foreground">{ev.phoneMasked}</span>
                  <Badge variant="outline" className="text-xs">
                    {confidenceLabel(ev.attributionConfidence)}
                  </Badge>
                </div>
                <div className="flex items-center gap-3 text-muted-foreground font-mono tabular-nums">
                  {ev.capiDispatched && (
                    <span className="inline-flex items-center gap-1 text-success">
                      <CheckCircle2 className="size-3.5" />
                      <span>CAPI</span>
                    </span>
                  )}
                  {ev.tenureSeconds !== null && <span>{formatDurationShort(ev.tenureSeconds)}</span>}
                  <span>
                    {new Date(ev.occurredAt).toLocaleString("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal para salvar System User Token permanente no cofre */}
      <Dialog open={tokenDialogOpen} onOpenChange={setTokenDialogOpen}>
        <DialogContent className="sm:max-w-md pt-safe-modal">
          <DialogHeader>
            <DialogTitle>Token Permanente Meta</DialogTitle>
            <DialogDescription>
              Salve o System User Token do Business Manager no cofre cifrado da conta.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="meta-act-id">ID da Conta de Anúncios</Label>
              <Input
                id="meta-act-id"
                name="waesy_dialog_meta_ad_account_id"
                autoComplete="off"
                data-lpignore="true"
                placeholder="act_1234567890"
                value={adAccountInput}
                onChange={(e) => setAdAccountInput(e.target.value)}
                className="h-11 min-h-11 font-mono text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="meta-sys-token">System User Token</Label>
              <PasswordField
                id="meta-sys-token"
                name="waesy_dialog_meta_system_token"
                autoComplete="new-password"
                placeholder="EAAG..."
                value={sysTokenInput}
                onChange={(e) => setSysTokenInput(e.target.value)}
                className="h-11 min-h-11 font-mono text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="meta-pixel-id">ID do Pixel (opcional)</Label>
              <Input
                id="meta-pixel-id"
                name="waesy_dialog_meta_pixel_id"
                autoComplete="off"
                data-lpignore="true"
                placeholder="123456789012345"
                value={pixelInput}
                onChange={(e) => setPixelInput(e.target.value)}
                className="h-11 min-h-11 font-mono text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="meta-capi-token">Token CAPI (opcional)</Label>
              <PasswordField
                id="meta-capi-token"
                name="waesy_dialog_meta_capi_token"
                autoComplete="new-password"
                placeholder="Reutiliza o token acima se vazio"
                value={capiTokenInput}
                onChange={(e) => setCapiTokenInput(e.target.value)}
                className="h-11 min-h-11 font-mono text-base sm:text-sm focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTokenDialogOpen(false)}
              className="h-11 min-h-11 px-4 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={savingToken}
              onClick={handleSaveSystemToken}
              className="h-11 min-h-11 px-5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {savingToken ? "Validando" : "Salvar Token"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
