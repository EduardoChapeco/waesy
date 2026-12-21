import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Check, Globe, Radio, Share2, ShieldCheck, Sliders, Star, Copy, ExternalLink } from "lucide-react";
import { WhatsappLogo, GoogleLogo, TiktokLogo, MetaLogo } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  getStorePixelConfig,
  saveStorePixelConfig,
  testStorePixelPipeline,
  getStoreAttributionOverview,
  listMarketingSourcesAndPixels,
  type StorePixelConfigDTO,
} from "@/services/pixels.functions";
import { MarketingSourcesMultiPixelPanel } from "@/components/marketing/MarketingSourcesMultiPixelPanel";
import { getStoreMarketingTierStatus, upgradeStoreToWaesyMax } from "@/services/ads.functions";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { sanitizeCustomerEmail } from "@/lib/contact-sanitize";

export const Route = createFileRoute("/workspace/marketing/pixels")({
  head: () => ({
    meta: [{ title: "Pixels | Workspace Waesy" }],
  }),
  loader: async () => {
    try {
      const [config, attributionOverview, marketingSources] = await Promise.all([
        getStorePixelConfig(),
        getStoreAttributionOverview({ data: { days: 30 } }).catch(() => null),
        listMarketingSourcesAndPixels().catch(() => ({ sources: [], migrationReady: false })),
      ]);
      return { config, attributionOverview, marketingSources };
    } catch (err: any) {
      console.error("[loader:workspace.marketing.pixels] error:", err);
      return { config: null, attributionOverview: null, marketingSources: { sources: [], migrationReady: false } };
    }
  },
  component: WorkspaceMarketingPixelsPage,
});

export default function WorkspaceMarketingPixelsPage() {
  const router = useRouter();
  const { config, tierStatus: initialTierStatus, attributionOverview, marketingSources } = Route.useLoaderData() as any;
  const [tierStatus, setTierStatus] = useState<any>(initialTierStatus || { planTier: "free", isMaxUnlocked: false });
  const [maxUpsellOpen, setMaxUpsellOpen] = useState(false);
  const [isUpgradingMax, setIsUpgradingMax] = useState(false);

  const [metaPixelId, setMetaPixelId] = useState(config?.meta_pixel_id || "");
  const [testEventCode, setTestEventCode] = useState("");
  const [metaDomainVerification, setMetaDomainVerification] = useState(config?.meta_domain_verification || "");
  const [googleAdsId, setGoogleAdsId] = useState(config?.google_ads_id || "");
  const [googleAdsConversionLabel, setGoogleAdsConversionLabel] = useState(config?.google_ads_conversion_label || "");
  const [googleAnalyticsId, setGoogleAnalyticsId] = useState(config?.google_analytics_id || "");
  const [googleSiteVerification, setGoogleSiteVerification] = useState(config?.google_site_verification || "");
  const [gtmId, setGtmId] = useState(config?.gtm_id || "");
  const [tiktokPixelId, setTiktokPixelId] = useState(config?.tiktok_pixel_id || "");

  const [trackPageView, setTrackPageView] = useState(config?.track_page_view ?? true);
  const [trackViewContent, setTrackViewContent] = useState(config?.track_view_content ?? true);
  const [trackAddToCart, setTrackAddToCart] = useState(config?.track_add_to_cart ?? true);
  const [trackInitiateCheckout, setTrackInitiateCheckout] = useState(config?.track_initiate_checkout ?? true);
  const [trackLead, setTrackLead] = useState(config?.track_lead ?? true);
  const [trackWhatsappClick, setTrackWhatsappClick] = useState(config?.track_whatsapp_click ?? true);

  const [isSaving, setIsSaving] = useState(false);
  const [isTestingCapi, setIsTestingCapi] = useState(false);
  const [isTestingGoogle, setIsTestingGoogle] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await saveStorePixelConfig({
        data: {
          storeId: config?.store_id,
          meta_pixel_id: metaPixelId.trim() || null,
          meta_test_event_code: testEventCode.trim() || null,
          meta_domain_verification: metaDomainVerification.trim() || null,
          google_ads_id: googleAdsId.trim() || null,
          google_ads_conversion_label: googleAdsConversionLabel.trim() || null,
          google_analytics_id: googleAnalyticsId.trim() || null,
          google_site_verification: googleSiteVerification.trim() || null,
          gtm_id: gtmId.trim() || null,
          tiktok_pixel_id: tiktokPixelId.trim() || null,
          track_page_view: trackPageView,
          track_view_content: trackViewContent,
          track_add_to_cart: trackAddToCart,
          track_initiate_checkout: trackInitiateCheckout,
          track_lead: trackLead,
          track_whatsapp_click: trackWhatsappClick,
        },
      });
      toast.success("Configuração de pixels e metatags salva com sucesso!");
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar pixels.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestCapi = async () => {
    if (!config?.store_id) {
      toast.error("Identificador de loja não encontrado.");
      return;
    }
    const hasTokenConfigured = Boolean(config?.meta_capi_configured);
    if (metaPixelId.trim().length === 0 || hasTokenConfigured === false) {
      toast.error("Salve o ID do Pixel aqui e configure o Token CAPI em Configurações → Integrações antes de testar.");
      return;
    }

    setIsTestingCapi(true);
    try {
      const res = await testStorePixelPipeline({
        data: {
          storeId: config.store_id,
          channel: "meta_capi",
          testEventCode: testEventCode.trim() || undefined,
        },
      });

      if (res.meta?.sent) {
        toast.success("Evento de teste enviado com sucesso para a Meta Conversions API!");
      } else {
        const reason = res.meta?.reason || "Falha no disparo CAPI";
        toast.error(`Falha no envio de teste para a Meta: ${reason}`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao testar envio de eventos.");
    } finally {
      setIsTestingCapi(false);
    }
  };

  const handleTestGoogle = async () => {
    if (!config?.store_id) {
      toast.error("Identificador de loja não encontrado.");
      return;
    }
    const hasGaConfig = Boolean(googleAnalyticsId.trim() || googleAdsId.trim());
    const hasSecret = Boolean(config?.ga4_api_secret_configured);
    if (hasGaConfig === false || hasSecret === false) {
      toast.error("Salve o ID do GA4/Google Ads aqui e configure o API Secret em Configurações → Integrações antes de testar.");
      return;
    }

    setIsTestingGoogle(true);
    try {
      const res = await testStorePixelPipeline({
        data: {
          storeId: config.store_id,
          channel: "google_ads",
        },
      });

      if (res.google?.sent) {
        toast.success("Ping server-side enviado com sucesso para GA4 / Google Ads!");
      } else {
        const reason = res.google?.reason || "Falha no envio server-side";
        toast.error(`Falha no teste Google / GA4: ${reason}`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao testar envio Google / GA4.");
    } finally {
      setIsTestingGoogle(false);
    }
  };

  return (
    <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      {/* ── Top Bar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
        <div className="flex items-center gap-3">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="size-9 p-0 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
          >
            <Link to="/workspace/marketing/telemetria">
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-xl font-bold text-foreground tracking-tight">
              Pixels e Metatags
            </h1>
            <p className="text-xs text-muted-foreground">
              Meta Ads, Google Ads, Google Analytics 4, Tag Manager, TikTok e verificação de domínio conectados ao CRM.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="rounded-lg text-xs font-semibold gap-2 cursor-pointer min-h-11 sm:min-h-0"
          >
            <Link to="/workspace/marketing/studio">
              <Star className="size-3.5 text-warning-strong" />
              <span>Social Studio</span>
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTestGoogle}
            disabled={isTestingGoogle}
            className="rounded-lg text-xs font-semibold gap-2 cursor-pointer min-h-11 sm:min-h-0"
          >
            <Radio className={cn("size-3.5", isTestingGoogle && "animate-pulse motion-reduce:animate-none text-primary")} />
            <span>{isTestingGoogle ? "Testando Google..." : "Testar Google / GA4"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTestCapi}
            disabled={isTestingCapi}
            className="rounded-lg text-xs font-semibold gap-2 cursor-pointer min-h-11 sm:min-h-0"
          >
            <Radio className={cn("size-3.5", isTestingCapi && "animate-pulse motion-reduce:animate-none text-primary")} />
            <span>{isTestingCapi ? "Testando CAPI..." : "Testar CAPI"}</span>
          </Button>
        </div>
      </div>

      <MarketingSourcesMultiPixelPanel
        storeId={config?.store_id}
        initialSources={marketingSources?.sources || []}
        onRefresh={() => router.invalidate()}
      />

      <div className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="size-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-foreground">Credenciais & Cofre de Integrações</h2>
            <p className="text-xs text-muted-foreground">
              Tokens Meta Graph/CAPI, Google Ads API, webhooks e chaves privadas são gerenciados exclusivamente no Hub de Integrações.
            </p>
          </div>
        </div>
        <Button asChild variant="outline" className="h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0">
          <Link to="/workspace/configuracoes/integracoes" search={{ tab: "growth_pixels" }}>
            <span>Gerenciar em Integrações</span>
            <ExternalLink className="size-3.5" />
          </Link>
        </Button>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* ── Bloco 1: Meta Ads (Facebook & Instagram) ── */}
        <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/40">
            <div className="flex items-center gap-3">
              <div className="size-8 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center">
                <MetaLogo size={20} weight="bold" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground">Meta Ads (Facebook e Instagram)</h2>
                <p className="text-xs text-muted-foreground">
                  Pixel do navegador, envio de eventos pelo servidor (API de Conversões) e verificação de domínio.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {config?.meta_capi_configured && (
                <Badge variant="outline" className="text-xs font-mono text-primary border-primary/30">
                  Chave protegida no cofre
                </Badge>
              )}
              {metaPixelId && (
                <Badge variant="outline" className="text-xs font-mono text-emerald-600 border-emerald-500/30">
                  Ativo
                </Badge>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold">ID do Meta Pixel</Label>
              <Input
                value={metaPixelId}
                onChange={(e) => setMetaPixelId(e.target.value)}
                placeholder="Ex: 123456789012345"
                className="h-9 rounded-lg text-xs font-mono"
              />
              <span className="text-xs text-muted-foreground block">
                Localizado no Gerenciador de Eventos da Meta.
              </span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold">Token da API de Conversões (Meta)</Label>
              <div className="h-11 rounded-lg border border-border/70 bg-muted/30 px-3 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground truncate">
                  {config?.meta_capi_configured ? "Configurado no Cofre" : "Pendente no Cofre"}
                </span>
                <Link
                  to="/workspace/configuracoes/integracoes"
                  search={{ tab: "growth_pixels" }}
                  className="text-xs font-semibold text-primary hover:underline shrink-0"
                >
                  Configurar
                </Link>
              </div>
              <span className="text-xs text-muted-foreground block">
                Armazenado criptografado no Hub de Integrações para envio server-side.
              </span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold">Código de Teste do Gerenciador de Eventos (Opcional)</Label>
              <Input
                value={testEventCode}
                onChange={(e) => setTestEventCode(e.target.value)}
                placeholder={config?.meta_test_event_code_configured ? "Código salvo (digite novo para substituir)" : "Ex: TEST12345"}
                className="h-9 rounded-lg text-xs font-mono"
              />
              <span className="text-xs text-muted-foreground block">
                Valida disparos na aba &quot;Testar Eventos&quot; da Meta sem misturar produção.
              </span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold">Meta-Tag Verificação de Domínio (facebook-domain-verification)</Label>
              <Input
                value={metaDomainVerification}
                onChange={(e) => setMetaDomainVerification(e.target.value)}
                placeholder="Ex: abcd1234efgh5678ijkl9012"
                className="h-9 rounded-lg text-xs font-mono"
              />
              <span className="text-xs text-muted-foreground block">
                Injeta &lt;meta name=&quot;facebook-domain-verification&quot;&gt; automaticamente na vitrine SSR.
              </span>
            </div>
          </div>

          {/* ── Diagnóstico de Event Match Quality (EMQ Score) ── */}
          <div className="pt-4 border-t border-border/40 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-foreground">Event Match Quality (EMQ Scoring)</span>
                <Badge variant="outline" className="text-xs font-mono text-emerald-600 border-emerald-500/30">
                  Paridade Server + Client
                </Badge>
              </div>
              <span className="text-xs text-muted-foreground">
                Email/Telefone SHA-256, fbp/fbc, ctwa_clid e estágios qualificados do CRM
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-3 rounded-lg bg-muted/30 border border-border/40 flex items-center justify-between">
                <span className="text-muted-foreground">E-mail (protegido)</span>
                <span className="text-emerald-600 font-bold">Ativo</span>
              </div>
              <div className="p-3 rounded-lg bg-muted/30 border border-border/40 flex items-center justify-between">
                <span className="text-muted-foreground">Telefone (E.164)</span>
                <span className="text-emerald-600 font-bold">Ativo</span>
              </div>
              <div className="p-3 rounded-lg bg-muted/30 border border-border/40 flex items-center justify-between">
                <span className="text-muted-foreground">Click IDs (gclid/fbclid)</span>
                <span className="text-emerald-600 font-bold">Ativo</span>
              </div>
              <div className="p-3 rounded-lg bg-muted/30 border border-border/40 flex items-center justify-between">
                <span className="text-muted-foreground">Cookies _fbp / _fbc</span>
                <span className="text-emerald-600 font-bold">Coletado</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Bloco 2: Google Ads, GA4, Tag Manager & Site Verification ── */}
        <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/40">
            <div className="flex items-center gap-3">
              <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <GoogleLogo size={20} weight="bold" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground">Google Ads, GA4 e Tag Manager</h2>
                <p className="text-xs text-muted-foreground">
                  Global site tag unificada (gtag.js), labels de conversão, GTM, MP API e verificação Search Console.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {config?.ga4_api_secret_configured && (
                <Badge variant="outline" className="text-xs font-mono text-primary border-primary/30">
                  API Secret protegida
                </Badge>
              )}
              {(googleAdsId || googleAnalyticsId || gtmId) && (
                <Badge variant="outline" className="text-xs font-mono text-emerald-600 border-emerald-500/30">
                  Ativo
                </Badge>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold">ID de Conversão do Google Ads</Label>
              <Input
                value={googleAdsId}
                onChange={(e) => setGoogleAdsId(e.target.value)}
                placeholder="Ex: AW-1234567890"
                className="h-9 rounded-lg text-xs font-mono"
              />
              <span className="text-xs text-muted-foreground block">
                Encontrado em Google Ads → Ferramentas → Conversões.
              </span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold">Label da Ação de Conversão (Google Ads)</Label>
              <Input
                value={googleAdsConversionLabel}
                onChange={(e) => setGoogleAdsConversionLabel(e.target.value)}
                placeholder="Ex: AbCdEfGhIjKlMnOpQr"
                className="h-9 rounded-lg text-xs font-mono"
              />
              <span className="text-xs text-muted-foreground block">
                Forma send_to AW-ID/LABEL em leads, cotações e compras.
              </span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold">ID de Medição do Google Analytics 4</Label>
              <Input
                value={googleAnalyticsId}
                onChange={(e) => setGoogleAnalyticsId(e.target.value)}
                placeholder="Ex: G-XXXXXXXXXX"
                className="h-9 rounded-lg text-xs font-mono"
              />
              <span className="text-xs text-muted-foreground block">
                Encontrado em GA4 → Administração → Fluxos de dados.
              </span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold">Google Tag Manager ID (Opcional)</Label>
              <Input
                value={gtmId}
                onChange={(e) => setGtmId(e.target.value)}
                placeholder="Ex: GTM-XXXXXXX"
                className="h-9 rounded-lg text-xs font-mono"
              />
              <span className="text-xs text-muted-foreground block">
                Carrega o contêiner GTM diretamente na vitrine pública.
              </span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold">API Secret do GA4 (Measurement Protocol)</Label>
              <div className="h-11 rounded-lg border border-border/70 bg-muted/30 px-3 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground truncate">
                  {config?.ga4_api_secret_configured ? "Configurado no Cofre" : "Pendente no Cofre"}
                </span>
                <Link
                  to="/workspace/configuracoes/integracoes"
                  search={{ tab: "growth_pixels" }}
                  className="text-xs font-semibold text-primary hover:underline shrink-0"
                >
                  Configurar
                </Link>
              </div>
              <span className="text-xs text-muted-foreground block">
                Gerenciado no Hub de Integrações. Dispara generate_lead pelo servidor.
              </span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold">Meta-Tag Google Site Verification</Label>
              <Input
                value={googleSiteVerification}
                onChange={(e) => setGoogleSiteVerification(e.target.value)}
                placeholder="Token do google-site-verification"
                className="h-9 rounded-lg text-xs font-mono"
              />
              <span className="text-xs text-muted-foreground block">
                Injeta &lt;meta name=&quot;google-site-verification&quot;&gt; no SSR para Google Ads e Search Console.
              </span>
            </div>
          </div>
        </div>

        {/* ── Bloco 3: TikTok Ads ── */}
        <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-border/40">
            <div className="flex items-center gap-3">
              <div className="size-8 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center">
                <TiktokLogo size={20} weight="bold" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground">TikTok Ads</h2>
                <p className="text-xs text-muted-foreground">
                  Pixel para campanhas de vídeo e tráfego no TikTok.
                </p>
              </div>
            </div>
            {tiktokPixelId && (
              <Badge variant="outline" className="text-xs font-mono text-emerald-600 border-emerald-500/30">
                Ativo
              </Badge>
            )}
          </div>

          <div className="space-y-2 max-w-md">
            <Label className="text-xs font-bold">ID do TikTok Pixel</Label>
            <Input
              value={tiktokPixelId}
              onChange={(e) => setTiktokPixelId(e.target.value)}
              placeholder="Ex: CXXXXXXXXXXXXXX"
              className="h-9 rounded-lg text-xs font-mono"
            />
          </div>
        </div>

        {/* ── Bloco: Feeds de Catálogo para Anúncios Dinâmicos (DPA & Google Shopping) ── */}
        <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-border/40">
            <div className="flex items-center gap-3">
              <div className="size-8 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center">
                <Share2 className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground">Feeds de Catálogo para Anúncios Dinâmicos</h2>
                <p className="text-xs text-muted-foreground">
                  URLs padronizadas para sincronização contínua com Google Shopping e Catálogo Meta/Instagram.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-lg bg-muted/20 border border-border/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground flex items-center gap-2">
                  <GoogleLogo size={16} weight="bold" className="text-warning-strong" />
                  Google Merchant Center (Feed RSS XML)
                </span>
                <Badge variant="outline" className="text-xs uppercase font-mono">XML 2.0</Badge>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={typeof window !== "undefined" && config?.store_id ? `${window.location.origin}/api/feed/xml?store=${config.store_id}` : ""}
                  className="h-8 rounded-lg text-xs font-mono bg-background text-muted-foreground"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 rounded-lg text-xs shrink-0 cursor-pointer min-h-11 sm:min-h-0"
                  onClick={() => {
                    if (config?.store_id) {
                      const url = `${window.location.origin}/api/feed/xml?store=${config.store_id}`;
                      navigator.clipboard.writeText(url);
                      toast.success("Link do Feed XML copiado!");
                    }
                  }}
                >
                  <Copy className="size-3.5 mr-1" />
                  Copiar
                </Button>
                {config?.store_id && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 rounded-lg text-xs shrink-0 cursor-pointer min-h-11 sm:min-h-0"
                    onClick={() => window.open(`/api/feed/xml?store=${config.store_id}`, "_blank")}
                  >
                    <ExternalLink className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-muted/20 border border-border/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground flex items-center gap-2">
                  <MetaLogo size={16} weight="bold" className="text-blue-600" />
                  Meta Commerce Manager (Catálogo DPA CSV)
                </span>
                <Badge variant="outline" className="text-xs uppercase font-mono">CSV UTF-8</Badge>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={typeof window !== "undefined" && config?.store_id ? `${window.location.origin}/api/feed/meta.csv?store=${config.store_id}` : ""}
                  className="h-8 rounded-lg text-xs font-mono bg-background text-muted-foreground"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 rounded-lg text-xs shrink-0 cursor-pointer min-h-11 sm:min-h-0"
                  onClick={() => {
                    if (config?.store_id) {
                      const url = `${window.location.origin}/api/feed/meta.csv?store=${config.store_id}`;
                      navigator.clipboard.writeText(url);
                      toast.success("Link do Catálogo CSV copiado!");
                    }
                  }}
                >
                  <Copy className="size-3.5 mr-1" />
                  Copiar
                </Button>
                {config?.store_id && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 rounded-lg text-xs shrink-0 cursor-pointer min-h-11 sm:min-h-0"
                    onClick={() => window.open(`/api/feed/meta.csv?store=${config.store_id}`, "_blank")}
                  >
                    <ExternalLink className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── Bloco 4: Automação e Eventos Disparados ── */}
        <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-4 shadow-xs">
          <div className="pb-3 border-b border-border/40">
            <h2 className="text-sm font-bold text-foreground">Eventos Rastreados Automaticamente</h2>
            <p className="text-xs text-muted-foreground">
              Selecione quais interações devem disparar conversões para as redes de anúncio.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/40 cursor-pointer hover:bg-muted/40 transition-colors">
              <input
                type="checkbox"
                checked={trackPageView}
                onChange={(e) => setTrackPageView(e.target.checked)}
                className="size-4 rounded-md accent-primary mt-1"
              />
              <div className="space-y-1">
                <span className="font-bold text-foreground block">PageView</span>
                <span className="text-muted-foreground">Dispara ao carregar qualquer página da vitrine.</span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/40 cursor-pointer hover:bg-muted/40 transition-colors">
              <input
                type="checkbox"
                checked={trackViewContent}
                onChange={(e) => setTrackViewContent(e.target.checked)}
                className="size-4 rounded-md accent-primary mt-1"
              />
              <div className="space-y-1">
                <span className="font-bold text-foreground block">ViewContent</span>
                <span className="text-muted-foreground">Dispara ao visualizar detalhes de um produto ou serviço.</span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/40 cursor-pointer hover:bg-muted/40 transition-colors">
              <input
                type="checkbox"
                checked={trackWhatsappClick}
                onChange={(e) => setTrackWhatsappClick(e.target.checked)}
                className="size-4 rounded-md accent-primary mt-1"
              />
              <div className="space-y-1">
                <span className="font-bold text-foreground block">Contact (WhatsApp)</span>
                <span className="text-muted-foreground">Dispara quando o visitante clica no botão oficial de WhatsApp.</span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/40 cursor-pointer hover:bg-muted/40 transition-colors">
              <input
                type="checkbox"
                checked={trackLead}
                onChange={(e) => setTrackLead(e.target.checked)}
                className="size-4 rounded-md accent-primary mt-1"
              />
              <div className="space-y-1">
                <span className="font-bold text-foreground block">Lead (Orçamentos)</span>
                <span className="text-muted-foreground">Dispara ao submeter solicitação de orçamento ou contato.</span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/40 cursor-pointer hover:bg-muted/40 transition-colors">
              <input
                type="checkbox"
                checked={trackAddToCart}
                onChange={(e) => setTrackAddToCart(e.target.checked)}
                className="size-4 rounded-md accent-primary mt-1"
              />
              <div className="space-y-1">
                <span className="font-bold text-foreground block">AddToCart</span>
                <span className="text-muted-foreground">Dispara ao adicionar item à sacola de compras.</span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/40 cursor-pointer hover:bg-muted/40 transition-colors">
              <input
                type="checkbox"
                checked={trackInitiateCheckout}
                onChange={(e) => setTrackInitiateCheckout(e.target.checked)}
                className="size-4 rounded-md accent-primary mt-1"
              />
              <div className="space-y-1">
                <span className="font-bold text-foreground block">InitiateCheckout e Purchase</span>
                <span className="text-muted-foreground">Dispara ao abrir o checkout e concluir o pedido.</span>
              </div>
            </label>
          </div>
        </div>

        {/* ── Bloco 4: Feeds de Catálogo Dinâmico & WebMCP (Meta DPA, Google Shopping & IAs) ── */}
        <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-border/40">
            <div className="flex items-center gap-3">
              <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <Globe className="size-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground">Feeds de Catálogo e IA</h2>
                <p className="text-xs text-muted-foreground">
                  URLs padronizadas para sincronização automática com Meta Commerce Manager, Google Merchant Center e agentes de IA.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-xs font-mono text-primary border-primary/30">
              Open Standard
            </Badge>
          </div>

          <div className="space-y-4">
            {/* Meta Catalog Feed (CSV) */}
            <div className="space-y-2">
              <Label className="text-xs font-bold flex items-center justify-between">
                <span>Feed Meta Commerce / Instagram Store (CSV DPA)</span>
                <span className="text-xs font-normal text-muted-foreground">Formato Oficial Meta Catalog</span>
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={
                    typeof window !== "undefined" && config?.store_id
                      ? `${window.location.origin}/api/feed/meta.csv?store=${config.store_id}`
                      : "/api/feed/meta.csv"
                  }
                  className="h-9 rounded-lg text-xs font-mono bg-muted/30 select-all"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 rounded-lg text-xs shrink-0 cursor-pointer min-h-11 sm:min-h-0"
                  onClick={() => {
                    const feedUrl = `${window.location.origin}/api/feed/meta.csv?store=${config?.store_id}`;
                    navigator.clipboard.writeText(feedUrl);
                    toast.success("URL do Feed Meta copiada!");
                  }}
                >
                  <Copy className="size-3.5 mr-2" /> Copiar
                </Button>
              </div>
            </div>

            {/* Google Merchant Center (XML RSS 2.0) */}
            <div className="space-y-2">
              <Label className="text-xs font-bold flex items-center justify-between">
                <span>Feed Google Shopping / Merchant Center (XML RSS 2.0)</span>
                <span className="text-xs font-normal text-muted-foreground">Formato Google Product Feed</span>
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={
                    typeof window !== "undefined" && config?.store_id
                      ? `${window.location.origin}/api/feed/xml?store=${config.store_id}`
                      : "/api/feed/xml"
                  }
                  className="h-9 rounded-lg text-xs font-mono bg-muted/30 select-all"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 rounded-lg text-xs shrink-0 cursor-pointer min-h-11 sm:min-h-0"
                  onClick={() => {
                    const feedUrl = `${window.location.origin}/api/feed/xml?store=${config?.store_id}`;
                    navigator.clipboard.writeText(feedUrl);
                    toast.success("URL do Feed Google copiada!");
                  }}
                >
                  <Copy className="size-3.5 mr-2" /> Copiar
                </Button>
              </div>
            </div>

            {/* WebMCP Manifest */}
            <div className="space-y-2">
              <Label className="text-xs font-bold flex items-center justify-between">
                <span>Arquivo de Integração para Buscadores de IA</span>
                <span className="text-xs font-normal text-muted-foreground">Indexação Gemini, Claude e Perplexity</span>
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={
                    typeof window !== "undefined"
                      ? `${window.location.origin}/api/webmcp.json`
                      : "/api/webmcp.json"
                  }
                  className="h-9 rounded-lg text-xs font-mono bg-muted/30 select-all"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 rounded-lg text-xs shrink-0 cursor-pointer min-h-11 sm:min-h-0"
                  onClick={() => {
                    const mcpUrl = `${window.location.origin}/api/webmcp.json`;
                    navigator.clipboard.writeText(mcpUrl);
                    toast.success("Endereço de integração para IA copiado!");
                  }}
                >
                  <Copy className="size-3.5 mr-2" /> Copiar
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* ── Bloco 5: Closed-Loop CRM ── */}
        <div className="p-5 sm:p-6 rounded-lg bg-card border border-border space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <div className="flex items-center gap-3">
              <div className="size-8 rounded-lg bg-muted text-success flex items-center justify-center">
                <ShieldCheck className="size-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground">Conversões do CRM</h2>
                <p className="text-xs text-muted-foreground">
                  Eventos de qualificação enviados automaticamente para Meta e Google Ads.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-xs font-mono text-success border-border">
              Janela de 28 Dias
            </Badge>
          </div>

          <div className="overflow-x-auto scroll-area rounded-lg border border-border/40">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 text-muted-foreground font-semibold border-b border-border/40">
                <tr>
                  <th className="py-3 px-3">Estágio do Funil CRM</th>
                  <th className="py-3 px-3">Evento Enviado (Meta)</th>
                  <th className="py-3 px-3">Evento Google Ads / GA4</th>
                  <th className="py-3 px-3">Parâmetros Enviados</th>
                  <th className="py-3 px-3 text-right">Status do Disparo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                <tr className="hover:bg-muted/20">
                  <td className="py-3 px-3 font-semibold text-foreground">Novo Lead (WhatsApp / Form)</td>
                  <td className="py-3 px-3 font-mono text-primary">Lead</td>
                  <td className="py-3 px-3 font-mono">generate_lead</td>
                  <td className="py-3 px-3 text-muted-foreground">Nome, Telefone, E-mail (criptografados) e IP</td>
                  <td className="py-3 px-3 text-right">
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                      <Check className="size-3" /> Automático
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-muted/20">
                  <td className="py-3 px-3 font-semibold text-foreground">Lead Qualificado (CRM)</td>
                  <td className="py-3 px-3 font-mono text-primary">Lead (source: crm)</td>
                  <td className="py-3 px-3 font-mono">generate_lead (qualificado)</td>
                  <td className="py-3 px-3 text-muted-foreground">Valor Estimado, Tags, Destino, _fbp, _fbc</td>
                  <td className="py-3 px-3 text-right">
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                      <Check className="size-3" /> Ao Mover Card
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-muted/20">
                  <td className="py-3 px-3 font-semibold text-foreground">Proposta Apresentada</td>
                  <td className="py-3 px-3 font-mono text-primary">ViewContent / Schedule</td>
                  <td className="py-3 px-3 font-mono">view_item</td>
                  <td className="py-3 px-3 text-muted-foreground">ID do Orçamento, Cotação (BRL)</td>
                  <td className="py-3 px-3 text-right">
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                      <Check className="size-3" /> Ao Enviar Proposta
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-muted/20">
                  <td className="py-3 px-3 font-semibold text-foreground">Venda Concluída / Ganho</td>
                  <td className="py-3 px-3 font-mono text-emerald-600 font-bold">Purchase</td>
                  <td className="py-3 px-3 font-mono text-emerald-600 font-bold">purchase</td>
                  <td className="py-3 px-3 text-muted-foreground">Receita Real (BRL), Transação, Dados do Cliente</td>
                  <td className="py-3 px-3 text-right">
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                      <Check className="size-3" /> Fechamento Ganho
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="p-3 rounded-lg bg-muted/20 border border-border/40 space-y-1">
              <span className="text-xs font-bold text-foreground">Qualidade de Correspondência (EMQ)</span>
              <p className="text-xs text-muted-foreground">
                Dados pessoais são criptografados com segurança no servidor, garantindo alta qualidade de correspondência no Gerenciador de Eventos.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-muted/20 border border-border/40 space-y-1">
              <span className="text-xs font-bold text-foreground">Deduplicação de Contatos</span>
              <p className="text-xs text-muted-foreground">
                Reinterações de clientes unificam histórico, notas e tags sem criar leads duplicados no CRM.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-muted/20 border border-border/40 space-y-1">
              <span className="text-xs font-bold text-foreground">Janela de Atribuição de 28 Dias</span>
              <p className="text-xs text-muted-foreground">
                Eventos enviados respeitam a janela de otimização dos formulários e anúncios de WhatsApp.
              </p>
            </div>
          </div>
        </div>

        {/* ── Ações Inferiores Fixas ── */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button
            asChild
            variant="outline"
            className="rounded-lg text-xs h-10 px-4 cursor-pointer min-h-11 sm:min-h-0"
          >
            <Link to="/workspace/marketing/telemetria">Voltar</Link>
          </Button>

          <Button
            type="submit"
            disabled={isSaving}
            className="rounded-lg text-xs h-10 px-6 font-bold bg-primary text-primary-foreground cursor-pointer min-h-11 sm:min-h-0"
          >
            {isSaving ? "Salvando..." : "Salvar Configurações"}
          </Button>
        </div>
      </form>

      {/* ── Bloco Extra: Telemetria Conectada (Anúncios ↔ WhatsApp ↔ CRM) ── */}
      {attributionOverview && (
        <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-border/40">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Atribuição Conectada (Últimos 30 dias)
              </h2>
              <p className="text-xs text-muted-foreground">
                Rastreamento unificado de anúncios, cliques no WhatsApp, formulários e eventos enviados.
              </p>
            </div>
            <Badge variant="outline" className="text-xs font-mono">
              {attributionOverview.summary?.totalTouchpoints || 0} toques
            </Badge>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
              <span className="text-xs text-muted-foreground block">Anúncios WhatsApp</span>
              <span className="text-lg font-bold font-mono text-foreground">
                {attributionOverview.summary?.metaAdsCount || 0}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
              <span className="text-xs text-muted-foreground block">Google Ads</span>
              <span className="text-lg font-bold font-mono text-foreground">
                {attributionOverview.summary?.googleAdsCount || 0}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
              <span className="text-xs text-muted-foreground block">Cliques WhatsApp</span>
              <span className="text-lg font-bold font-mono text-foreground">
                {attributionOverview.summary?.whatsappClicksCount || 0}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-muted/20 border border-border/40">
              <span className="text-xs text-muted-foreground block">Eventos Enviados</span>
              <span className="text-lg font-bold font-mono text-emerald-600">
                {attributionOverview.summary?.capiSuccessCount || 0}
              </span>
            </div>
          </div>

          {Array.isArray(attributionOverview.touchpoints) && attributionOverview.touchpoints.length > 0 ? (
            <div className="divide-y divide-border/50 rounded-lg border border-border/60 bg-background">
              {attributionOverview.touchpoints.slice(0, 12).map((tp: any) => (
                <div
                  key={tp.id}
                  className="p-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-center text-xs hover:bg-muted/20"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-foreground block truncate">
                      {tp.utm_campaign || tp.ad_headline || tp.ad_platform || tp.utm_source || "Direto"}
                    </span>
                    <span className="text-2xs text-muted-foreground font-mono truncate block">
                      {tp.ad_id ? `Anúncio #${tp.ad_id}` : tp.utm_medium || "-"}
                    </span>
                  </div>
                  <div className="min-w-0 font-mono text-foreground truncate">
                    {tp.phone_e164 || sanitizeCustomerEmail(tp.email) || (tp.lead_code ? `#${tp.lead_code}` : "-")}
                  </div>
                  <div className="min-w-0 text-muted-foreground truncate">
                    {tp.entity_title || tp.captured_via}
                  </div>
                  <div className="sm:text-right font-mono text-muted-foreground">
                    {new Date(tp.created_at).toLocaleDateString("pt-BR")}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Nenhum evento de atribuição registrado nos últimos 30 dias.
            </p>
          )}

          {Array.isArray(attributionOverview.telemetryLogs) && attributionOverview.telemetryLogs.length > 0 && (
            <div className="space-y-2 pt-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                Eventos Recentes Enviados por Pixel
              </span>
              <div className="divide-y divide-border/50 rounded-lg border border-border/60 bg-background">
                {attributionOverview.telemetryLogs.slice(0, 8).map((log: any) => (
                  <div key={log.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Badge variant="outline" className="text-2xs font-mono">
                        {log.event_name}
                      </Badge>
                      <span className="font-mono text-muted-foreground">
                        {log.external_pixel_id ? `Pixel #${log.external_pixel_id}` : log.channel}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-2xs font-mono",
                          log.status === "delivered"
                            ? "text-emerald-600 border-emerald-500/30"
                            : "text-destructive border-destructive/30",
                        )}
                      >
                        {log.status}
                      </Badge>
                      <span className="font-mono text-2xs text-muted-foreground">
                        {log.dispatched_at ? new Date(log.dispatched_at).toLocaleDateString("pt-BR") : "-"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
