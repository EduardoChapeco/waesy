import { useState } from "react";
import { Check, Copy, ExternalLink, Globe, Lock, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetaDualPlanePanel } from "@/components/marketing/meta-dual-plane-panel";

export interface AdsChannelsPanelProps {
  channelsSettings: any;
  isMetaConnected: boolean;
  isGoogleConnected: boolean;
  isMaxUnlocked: boolean;
  isStartingOAuthRedirect: boolean;
  isSyncing: boolean;
  onFastOAuthLogin: (platform: "meta_ads" | "google_ads") => void;
  onOpenManualSheet: (platform: "meta_ads" | "google_ads") => void;
  onDiscoverAccounts: (platform: "meta_ads" | "google_ads") => void;
  onSync: () => void;
  onOpenUpsell: () => void;
}

export function AdsChannelsPanel({
  channelsSettings,
  isMetaConnected,
  isGoogleConnected,
  isMaxUnlocked,
  isStartingOAuthRedirect,
  isSyncing,
  onFastOAuthLogin,
  onOpenManualSheet,
  onDiscoverAccounts,
  onSync,
  onOpenUpsell,
}: AdsChannelsPanelProps) {
  const [copiedFeed, setCopiedFeed] = useState<"meta" | "google" | null>(null);

  const copyFeed = (key: "meta" | "google", url?: string) => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedFeed(key);
    toast.success("URL do feed copiada.");
    setTimeout(() => setCopiedFeed(null), 2000);
  };

  return (
    <div className="space-y-4">
      {!isMaxUnlocked && (
        <div className="rounded-lg border border-border/60 bg-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Lock className="size-4 text-muted-foreground" />
              <h3 className="text-sm font-bold text-foreground">Tráfego Externo (Waesy Max)</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Ative o plano Max para conectar Meta Ads e Google Ads via OAuth 2.0 e receber 50% de desconto em destaques.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={onOpenUpsell}
            className="h-11 min-h-11 rounded-lg text-xs font-bold px-5 shrink-0 focus-visible:ring-2"
          >
            Desbloquear Max
          </Button>
        </div>
      )}

      {/* Meta Ads & Google Ads side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Meta Ads Card */}
        <div className="rounded-lg border border-border/60 bg-card p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-foreground">Meta Ads e Instagram</h3>
                <Badge variant={isMetaConnected ? "default" : "secondary"} className="text-xs">
                  {isMetaConnected ? "Conectado" : "Desconectado"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {isMetaConnected
                  ? `Conta vinculada: ${channelsSettings?.meta_ads?.ad_account_id || "ativa"}`
                  : "Importe contas, pixels e métricas de campanhas via OAuth 2.0 ou token manual."}
              </p>
            </div>
            <Globe className="size-5 text-muted-foreground shrink-0" />
          </div>

          <div className="flex flex-wrap gap-2">
            {isMetaConnected ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isSyncing}
                  onClick={onSync}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
                >
                  <RefreshCw className={`size-4 ${isSyncing ? "animate-spin motion-reduce:animate-none" : ""}`} />
                  <span>Sincronizar</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenManualSheet("meta_ads");
                    onDiscoverAccounts("meta_ads");
                  }}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2"
                >
                  Trocar Conta / Pixel
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={isStartingOAuthRedirect}
                  onClick={() => (isMaxUnlocked ? onFastOAuthLogin("meta_ads") : onOpenUpsell())}
                  className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
                >
                  <ExternalLink className="size-4" />
                  <span>Conectar Meta Ads</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => (isMaxUnlocked ? onOpenManualSheet("meta_ads") : onOpenUpsell())}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2"
                >
                  Token Manual
                </Button>
              </>
            )}
          </div>

          {channelsSettings?.meta_ads?.catalog_feed_url && (
            <div className="p-3 rounded-lg bg-muted/30 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Feed Meta Catalog (CSV)</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => copyFeed("meta", channelsSettings.meta_ads.catalog_feed_url)}
                  className="h-11 min-h-11 rounded-lg text-xs gap-1 focus-visible:ring-2"
                >
                  {copiedFeed === "meta" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  <span>{copiedFeed === "meta" ? "Copiado" : "Copiar"}</span>
                </Button>
              </div>
              <p className="font-mono text-xs text-muted-foreground break-all">
                {channelsSettings.meta_ads.catalog_feed_url}
              </p>
            </div>
          )}
        </div>

        {/* Google Ads Card */}
        <div className="rounded-lg border border-border/60 bg-card p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-foreground">Google Ads e Merchant</h3>
                <Badge variant={isGoogleConnected ? "default" : "secondary"} className="text-xs">
                  {isGoogleConnected ? "Conectado" : "Desconectado"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {isGoogleConnected
                  ? `Customer ID: ${channelsSettings?.google_ads?.customer_id || "ativo"}`
                  : "Sincronize campanhas, custo real e feed XML do Google Merchant Center."}
              </p>
            </div>
            <Globe className="size-5 text-muted-foreground shrink-0" />
          </div>

          <div className="flex flex-wrap gap-2">
            {isGoogleConnected ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isSyncing}
                  onClick={onSync}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
                >
                  <RefreshCw className={`size-4 ${isSyncing ? "animate-spin motion-reduce:animate-none" : ""}`} />
                  <span>Sincronizar</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenManualSheet("google_ads");
                    onDiscoverAccounts("google_ads");
                  }}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2"
                >
                  Trocar Conta
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={isStartingOAuthRedirect}
                  onClick={() => (isMaxUnlocked ? onFastOAuthLogin("google_ads") : onOpenUpsell())}
                  className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
                >
                  <ExternalLink className="size-4" />
                  <span>Conectar Google Ads</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => (isMaxUnlocked ? onOpenManualSheet("google_ads") : onOpenUpsell())}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2"
                >
                  Token Manual
                </Button>
              </>
            )}
          </div>

          {channelsSettings?.google_ads?.merchant_feed_url && (
            <div className="p-3 rounded-lg bg-muted/30 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Feed Merchant (XML)</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => copyFeed("google", channelsSettings.google_ads.merchant_feed_url)}
                  className="h-11 min-h-11 rounded-lg text-xs gap-1 focus-visible:ring-2"
                >
                  {copiedFeed === "google" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  <span>{copiedFeed === "google" ? "Copiado" : "Copiar"}</span>
                </Button>
              </div>
              <p className="font-mono text-xs text-muted-foreground break-all">
                {channelsSettings.google_ads.merchant_feed_url}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Dual-Plane Group Funnel & Retention */}
      <MetaDualPlanePanel mode="ads" />
    </div>
  );
}
