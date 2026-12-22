import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Globe, KeyRound, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordField } from "@/components/ui/password-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  getMarketingOutboxAndCadenceStats,
  getStoreMarketingVaultSummary,
  runMarketingCadenceTickFn,
  saveStoreMarketingVaultCredentials,
  testMarketingProviderConnection,
} from "@/services/marketing-vault.functions";

interface MarketingByokVaultPanelProps {
  storeId?: string;
  onSaved?: () => void;
}

export function MarketingByokVaultPanel({ storeId, onSaved }: MarketingByokVaultPanelProps) {
  const queryClient = useQueryClient();

  const { data: vault, isLoading, isError, refetch } = useQuery({
    queryKey: ["store-marketing-vault", storeId || "active"],
    queryFn: () => getStoreMarketingVaultSummary(storeId ? { data: { storeId } } : undefined),
    staleTime: 30_000,
  });

  const { data: health } = useQuery({
    queryKey: ["store-marketing-health", storeId || "active"],
    queryFn: () => getMarketingOutboxAndCadenceStats(storeId ? { data: { storeId } } : undefined),
    staleTime: 30_000,
  });

  // Meta fields
  const [metaAppId, setMetaAppId] = useState("");
  const [metaAppSecret, setMetaAppSecret] = useState("");
  const [metaVerifyToken, setMetaVerifyToken] = useState("");
  const [metaSystemUserToken, setMetaSystemUserToken] = useState("");
  const [metaAdAccountId, setMetaAdAccountId] = useState("");
  const [metaPageId, setMetaPageId] = useState("");
  const [metaPageAccessToken, setMetaPageAccessToken] = useState("");
  const [metaPixelId, setMetaPixelId] = useState("");
  const [metaCapiAccessToken, setMetaCapiAccessToken] = useState("");
  const [metaTestEventCode, setMetaTestEventCode] = useState("");
  const [autoSubscribeWebhook, setAutoSubscribeWebhook] = useState(true);

  // Google fields
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleClientSecret, setGoogleClientSecret] = useState("");
  const [googleDeveloperToken, setGoogleDeveloperToken] = useState("");
  const [googleLoginCustomerId, setGoogleLoginCustomerId] = useState("");
  const [googleCustomerId, setGoogleCustomerId] = useState("");
  const [googleConversionId, setGoogleConversionId] = useState("");
  const [googleConversionLabel, setGoogleConversionLabel] = useState("");
  const [googleConversionActionId, setGoogleConversionActionId] = useState("");
  const [ga4MeasurementId, setGa4MeasurementId] = useState("");
  const [ga4ApiSecret, setGa4ApiSecret] = useState("");
  const [gtmId, setGtmId] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [isRunningTick, setIsRunningTick] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  useEffect(() => {
    if (!vault) return;
    setMetaAppId(vault.meta.appId || "");
    setMetaAdAccountId(vault.meta.adAccountId || "");
    setMetaPageId(vault.meta.pageId || "");
    setMetaPixelId(vault.meta.pixelId || "");
    setGoogleClientId(vault.google.clientId || "");
    setGoogleLoginCustomerId(vault.google.loginCustomerId || "");
    setGoogleCustomerId(vault.google.customerId || "");
    setGoogleConversionId(vault.google.conversionId || "");
    setGoogleConversionLabel(vault.google.conversionLabel || "");
    setGoogleConversionActionId(vault.google.conversionActionId || "");
    setGa4MeasurementId(vault.google.ga4MeasurementId || "");
    setGtmId(vault.google.gtmId || "");
  }, [vault]);

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhooks/meta-ads`
      : "https://waesy.com.br/api/webhooks/meta-ads";

  const handleCopyWebhook = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      toast.success("URL de Webhook copiada.");
      setTimeout(() => setCopiedWebhook(false), 2000);
    }
  };

  const handleSaveVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await saveStoreMarketingVaultCredentials({
        data: {
          storeId: vault?.storeId || storeId,
          metaAppId: metaAppId.trim() || null,
          metaAppSecret: metaAppSecret.trim() || undefined,
          metaWebhookVerifyToken: metaVerifyToken.trim() || undefined,
          metaSystemUserToken: metaSystemUserToken.trim() || undefined,
          metaAdAccountId: metaAdAccountId.trim() || null,
          metaPageId: metaPageId.trim() || null,
          metaPageAccessToken: metaPageAccessToken.trim() || undefined,
          metaPixelId: metaPixelId.trim() || null,
          metaCapiToken: metaCapiAccessToken.trim() || undefined,
          metaTestEventCode: metaTestEventCode.trim() || undefined,
          autoSubscribeMetaWebhook: autoSubscribeWebhook,
          googleClientId: googleClientId.trim() || null,
          googleClientSecret: googleClientSecret.trim() || undefined,
          googleDeveloperToken: googleDeveloperToken.trim() || undefined,
          googleLoginCustomerId: googleLoginCustomerId.trim() || null,
          googleCustomerId: googleCustomerId.trim() || null,
          googleConversionId: googleConversionId.trim() || null,
          googleConversionLabel: googleConversionLabel.trim() || null,
          googleConversionActionId: googleConversionActionId.trim() || null,
          ga4MeasurementId: ga4MeasurementId.trim() || null,
          ga4ApiSecret: ga4ApiSecret.trim() || undefined,
          gtmId: gtmId.trim() || null,
        },
      });
      setMetaAppSecret("");
      setMetaVerifyToken("");
      setMetaSystemUserToken("");
      setMetaPageAccessToken("");
      setMetaCapiAccessToken("");
      setGoogleClientSecret("");
      setGoogleDeveloperToken("");
      setGa4ApiSecret("");
      if (res.webhookSubscription?.subscribed) {
        toast.success("Credenciais salvas e Webhook Meta Lead Ads inscrito!");
      } else {
        toast.success("Cofre de credenciais Meta e Google atualizado!");
      }
      await queryClient.invalidateQueries({ queryKey: ["store-marketing-vault"] });
      onSaved?.();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao salvar cofre de marketing.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestProvider = async (
    provider: "meta_graph" | "meta_leadgen_webhook" | "google_ads_api" | "google_data_manager",
  ) => {
    setTestingProvider(provider);
    try {
      const res = await testMarketingProviderConnection({
        data: {
          storeId: vault?.storeId || storeId,
          provider,
        },
      });
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
      await queryClient.invalidateQueries({ queryKey: ["store-marketing-vault"] });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao validar conexão.");
    } finally {
      setTestingProvider(null);
    }
  };

  const handleRunQueueTick = async () => {
    setIsRunningTick(true);
    try {
      const res = await runMarketingCadenceTickFn(storeId ? { data: { storeId } } : undefined);
      toast.success(
        `Fila processada: ${res.cadenceStepsQueued} passo(s) de cadência, ${res.followUpAlertsSent} alerta(s) de follow-up e ${res.outboxDelivered}/${res.outboxRetried} retentativa(s) entregues.`,
      );
      await queryClient.invalidateQueries({ queryKey: ["store-marketing-health"] });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao processar fila de marketing.");
    } finally {
      setIsRunningTick(false);
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-lg border border-border bg-card p-5 space-y-4">
        <div className="h-5 w-48 rounded bg-muted animate-pulse motion-reduce:animate-none" />
        <div className="h-24 w-full rounded bg-muted animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-lg border border-border bg-card p-5 flex items-center justify-between gap-4">
        <span className="text-xs text-muted-foreground">Não foi possível carregar o cofre de chaves de marketing.</span>
        <Button
          type="button"
          variant="outline"
          onClick={() => refetch()}
          className="h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2"
        >
          Recarregar
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSaveVault} autoComplete="off" className="rounded-lg border border-border bg-card p-5 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-lg bg-muted flex items-center justify-center text-foreground shrink-0">
            <KeyRound className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-foreground">Cofre Avançado Meta e Google</h2>
              <Badge variant="outline" className="text-xs font-mono">
                AES-256-GCM
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Chaves de integração para Meta Ads e Google Ads.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="text-xs">
            Meta: {vault?.meta.effectiveSource === "store_byok" ? "Chave Própria" : vault?.meta.effectiveSource === "platform_master" ? "Rede Global" : "Pendente"}
          </Badge>
          <Badge variant="outline" className="text-xs">
            Google: {vault?.google.effectiveSource === "store_byok" ? "Chave Própria" : vault?.google.effectiveSource === "platform_master" ? "Rede Global" : "Pendente"}
          </Badge>
        </div>
      </div>

      {/* Telemetria Operacional Outbox + Cadências */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1">
          <div>
            <span className="text-xs text-muted-foreground block">Conversões Entregues</span>
            <span className="text-lg font-bold font-mono text-foreground">{health?.outbox.delivered ?? 0}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Fila de Retentativa</span>
            <span className="text-lg font-bold font-mono text-foreground">{health?.outbox.pendingOrRetrying ?? 0}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Cadências Ativas</span>
            <span className="text-lg font-bold font-mono text-foreground">{health?.cadences.active ?? 0}</span>
          </div>
          <div>
            <span className="text-xs text-muted-foreground block">Follow-ups Vencidos</span>
            <span className="text-lg font-bold font-mono text-foreground">{health?.dueFollowUpsCount ?? 0}</span>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={isRunningTick}
          onClick={handleRunQueueTick}
          className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
        >
          <RefreshCw className={`size-4 ${isRunningTick ? "animate-spin motion-reduce:animate-none" : ""}`} />
          <span>Processar Envios Pendentes</span>
        </Button>
      </div>

      {/* Seção 1: Meta Graph API v22.0, CAPI & Lead Ads Webhooks */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-foreground">Meta Marketing API v22.0 e Lead Ads</h3>
            <p className="text-xs text-muted-foreground">
              App Secret, System User Token, Página para formulários nativos e Conversion Leads CRM.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={testingProvider !== null}
              onClick={() => handleTestProvider("meta_graph")}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
            >
              {testingProvider === "meta_graph" ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <ShieldCheck className="size-4" />}
              <span>Testar Meta Graph</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={testingProvider !== null}
              onClick={() => handleTestProvider("meta_leadgen_webhook")}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
            >
              {testingProvider === "meta_leadgen_webhook" ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Globe className="size-4" />}
              <span>Inscrever Webhook Lead Ads</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="flex-1">
            <Label className="text-xs font-semibold text-muted-foreground">Callback URL Oficial (Meta Webhooks leadgen)</Label>
            <Input readOnly value={webhookUrl} className="mt-1 h-11 rounded-lg text-xs font-mono bg-muted" />
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={handleCopyWebhook}
            className="sm:mt-6 h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
          >
            {copiedWebhook ? <Check className="size-4" /> : <Copy className="size-4" />}
            <span>Copiar URL</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Meta App ID</Label>
            <Input
              name="waesy_meta_app_id"
              autoComplete="off"
              value={metaAppId}
              onChange={(e) => setMetaAppId(e.target.value)}
              placeholder="Ex: 1092837465"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Meta App Secret (HMAC X-Hub-Signature)</Label>
            <PasswordField
              name="waesy_meta_app_secret"
              autoComplete="new-password"
              value={metaAppSecret}
              onChange={(e) => setMetaAppSecret(e.target.value)}
              placeholder={vault?.meta.appSecretConfigured ? vault.meta.appSecretMasked || "Salvo no cofre" : "App Secret"}
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Webhook Verify Token</Label>
            <PasswordField
              name="waesy_meta_webhook_verify_token"
              autoComplete="new-password"
              value={metaVerifyToken}
              onChange={(e) => setMetaVerifyToken(e.target.value)}
              placeholder={vault?.meta.webhookVerifyTokenConfigured ? "Verify Token salvo" : "Token de verificação"}
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">System User Access Token (Graph API)</Label>
            <PasswordField
              name="waesy_meta_system_user_token"
              autoComplete="new-password"
              value={metaSystemUserToken}
              onChange={(e) => setMetaSystemUserToken(e.target.value)}
              placeholder={vault?.meta.systemUserTokenConfigured ? vault.meta.systemUserTokenMasked || "Salvo no cofre" : "EAAB..."}
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Ad Account ID</Label>
            <Input
              name="waesy_meta_ad_account_id"
              autoComplete="off"
              data-lpignore="true"
              value={metaAdAccountId}
              onChange={(e) => setMetaAdAccountId(e.target.value)}
              placeholder="act_1234567890"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Facebook Page ID (Lead Ads)</Label>
            <Input
              name="waesy_meta_page_id"
              autoComplete="off"
              value={metaPageId}
              onChange={(e) => setMetaPageId(e.target.value)}
              placeholder="Ex: 102938475610"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Page Access Token (subscribed_apps)</Label>
            <PasswordField
              name="waesy_meta_page_access_token"
              autoComplete="new-password"
              value={metaPageAccessToken}
              onChange={(e) => setMetaPageAccessToken(e.target.value)}
              placeholder={vault?.meta.pageAccessTokenConfigured ? "Page Token salvo" : "EAAB... (Opcional se System User)"}
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Meta Pixel / Dataset ID</Label>
            <Input
              name="waesy_meta_pixel_id"
              autoComplete="off"
              value={metaPixelId}
              onChange={(e) => setMetaPixelId(e.target.value)}
              placeholder="Ex: 123456789012345"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">CAPI Access Token</Label>
            <PasswordField
              name="waesy_meta_capi_access_token"
              autoComplete="new-password"
              value={metaCapiAccessToken}
              onChange={(e) => setMetaCapiAccessToken(e.target.value)}
              placeholder={vault?.meta.capiTokenConfigured ? "Token CAPI salvo no cofre" : "EAAB..."}
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex items-center gap-3">
            <Switch checked={autoSubscribeWebhook} onCheckedChange={setAutoSubscribeWebhook} />
            <span className="text-xs text-muted-foreground">
              Inscrever página automaticamente no evento leadgen ao salvar credenciais
            </span>
          </div>
          <div className="w-full sm:w-64">
            <Input
              name="waesy_meta_test_event_code"
              autoComplete="off"
              value={metaTestEventCode}
              onChange={(e) => setMetaTestEventCode(e.target.value)}
              placeholder={vault?.meta.testEventCodeConfigured ? "Test Event Code ativo" : "Test Event Code (ex: TEST1234)"}
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>
        </div>
      </div>

      {/* Seção 2: Google Ads API v19 & Google Data Manager API v1 */}
      <div className="space-y-4 pt-5 border-t border-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-foreground">Google Ads API v19 e Data Manager v1</h3>
            <p className="text-xs text-muted-foreground">
              Developer Token, MCC Login Customer ID, Enhanced Conversions for Leads e GA4 Protocol.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={testingProvider !== null}
              onClick={() => handleTestProvider("google_ads_api")}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
            >
              {testingProvider === "google_ads_api" ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <ShieldCheck className="size-4" />}
              <span>Testar Google Ads v19</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={testingProvider !== null}
              onClick={() => handleTestProvider("google_data_manager")}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2"
            >
              {testingProvider === "google_data_manager" ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Globe className="size-4" />}
              <span>Validar Data Manager v1</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Google OAuth Client ID</Label>
            <Input
              name="waesy_google_oauth_client_id"
              autoComplete="off"
              value={googleClientId}
              onChange={(e) => setGoogleClientId(e.target.value)}
              placeholder="...apps.googleusercontent.com"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Google OAuth Client Secret</Label>
            <PasswordField
              name="waesy_google_oauth_client_secret"
              autoComplete="new-password"
              value={googleClientSecret}
              onChange={(e) => setGoogleClientSecret(e.target.value)}
              placeholder={vault?.google.clientSecretConfigured ? "Client Secret salvo" : "GOCSPX-..."}
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Google Ads Developer Token</Label>
            <PasswordField
              name="waesy_google_ads_developer_token"
              autoComplete="new-password"
              value={googleDeveloperToken}
              onChange={(e) => setGoogleDeveloperToken(e.target.value)}
              placeholder={vault?.google.developerTokenConfigured ? vault.google.developerTokenMasked || "Salvo no cofre" : "Developer Token"}
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">MCC Login Customer ID (Agência)</Label>
            <Input
              name="waesy_google_login_customer_id"
              autoComplete="off"
              value={googleLoginCustomerId}
              onChange={(e) => setGoogleLoginCustomerId(e.target.value)}
              placeholder="Ex: 123-456-7890"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Google Ads Customer ID (Operacional)</Label>
            <Input
              name="waesy_google_customer_id"
              autoComplete="off"
              value={googleCustomerId}
              onChange={(e) => setGoogleCustomerId(e.target.value)}
              placeholder="Ex: 987-654-3210"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Conversion Action ID (Data Manager Offline)</Label>
            <Input
              name="waesy_google_conversion_action_id"
              autoComplete="off"
              value={googleConversionActionId}
              onChange={(e) => setGoogleConversionActionId(e.target.value)}
              placeholder="Ex: 678901234"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Google Tag Conversion ID (AW-...)</Label>
            <Input
              name="waesy_google_conversion_id"
              autoComplete="off"
              value={googleConversionId}
              onChange={(e) => setGoogleConversionId(e.target.value)}
              placeholder="Ex: AW-123456789"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Conversion Label (gtag send_to)</Label>
            <Input
              name="waesy_google_conversion_label"
              autoComplete="off"
              value={googleConversionLabel}
              onChange={(e) => setGoogleConversionLabel(e.target.value)}
              placeholder="Ex: AbCdEfGhIjKlMnOpQr"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">GA4 Measurement ID + GTM ID</Label>
            <div className="grid grid-cols-2 gap-2">
              <Input
                name="waesy_ga4_measurement_id"
                autoComplete="off"
                value={ga4MeasurementId}
                onChange={(e) => setGa4MeasurementId(e.target.value)}
                placeholder="G-XXXXXXX"
                className="h-11 rounded-lg text-xs font-mono"
              />
              <Input
                name="waesy_gtm_id"
                autoComplete="off"
                value={gtmId}
                onChange={(e) => setGtmId(e.target.value)}
                placeholder="GTM-XXXXX"
                className="h-11 rounded-lg text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-1 sm:col-span-2 lg:col-span-3">
            <Label className="text-xs font-semibold">GA4 Measurement Protocol API Secret</Label>
            <PasswordField
              name="waesy_ga4_api_secret"
              autoComplete="new-password"
              value={ga4ApiSecret}
              onChange={(e) => setGa4ApiSecret(e.target.value)}
              placeholder={vault?.google.ga4ApiSecretConfigured ? "GA4 API Secret salvo no cofre" : "API Secret do fluxo de dados GA4"}
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end pt-4 border-t border-border">
        <Button
          type="submit"
          disabled={isSaving}
          className="h-11 min-h-11 px-6 rounded-lg text-xs font-bold bg-primary text-primary-foreground cursor-pointer focus-visible:ring-2"
        >
          {isSaving ? "Criptografando e Salvando..." : "Salvar Cofre Meta e Google"}
        </Button>
      </div>
    </form>
  );
}
