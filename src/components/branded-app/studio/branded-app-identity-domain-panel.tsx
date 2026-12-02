import { Globe, ShieldCheck, Users, MapPin } from "@phosphor-icons/react";
import { ImageUpload, type AppIconBundleUrls } from "@/components/ui/image-upload";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HostingDomainConnectContent } from "@/components/builder/HostingDomainConnectModal";
import { TOKEN_HEX } from "@/lib/design-tokens";
import type { AppEntryAnimation, PublishedOmniDocumentDTO } from "@/types/branded-app";

export interface BrandedAppIdentityDomainPanelProps {
  storeId: string;
  storeSlug: string;
  storeName: string;
  appName: string;
  onAppNameChange: (val: string) => void;
  shortName: string;
  onShortNameChange: (val: string) => void;
  description: string;
  onDescriptionChange: (val: string) => void;
  themeColor: string;
  onThemeColorChange: (val: string) => void;
  backgroundColor: string;
  onBackgroundColorChange: (val: string) => void;
  logoSquareUrl: string | null;
  onLogoSquareUrlChange: (val: string | null) => void;
  coverUrl: string | null;
  onCoverUrlChange: (val: string | null) => void;
  onIconBundleUploaded: (urls: AppIconBundleUrls) => void;
  entryAnimation: AppEntryAnimation;
  onEntryAnimationChange: (val: AppEntryAnimation) => void;
  displayMode: "standalone" | "fullscreen" | "minimal-ui" | "browser";
  onDisplayModeChange: (val: "standalone" | "fullscreen" | "minimal-ui" | "browser") => void;
  customDomain: string;
  onCustomDomainChange: (val: string) => void;
  customDomainStatus: string;
  onCustomDomainStatusChange: (val: string) => void;
  omniPageId: string | null;
  onOmniPageIdChange: (val: string | null) => void;
  omniDocuments: PublishedOmniDocumentDTO[];
  allowCustomerSelfSignup: boolean;
  onAllowCustomerSelfSignupChange: (val: boolean) => void;
  cityTargetingEnabled: boolean;
  onCityTargetingEnabledChange: (val: boolean) => void;
}

export function BrandedAppIdentityDomainPanel({
  storeId,
  storeSlug,
  storeName,
  appName,
  onAppNameChange,
  shortName,
  onShortNameChange,
  description,
  onDescriptionChange,
  themeColor,
  onThemeColorChange,
  backgroundColor,
  onBackgroundColorChange,
  logoSquareUrl,
  onLogoSquareUrlChange,
  coverUrl,
  onCoverUrlChange,
  onIconBundleUploaded,
  entryAnimation,
  onEntryAnimationChange,
  displayMode,
  onDisplayModeChange,
  customDomain,
  onCustomDomainChange,
  customDomainStatus,
  onCustomDomainStatusChange,
  omniPageId,
  onOmniPageIdChange,
  omniDocuments,
  allowCustomerSelfSignup,
  onAllowCustomerSelfSignupChange,
  cityTargetingEnabled,
  onCityTargetingEnabledChange,
}: BrandedAppIdentityDomainPanelProps) {
  const safeThemeHex = themeColor?.startsWith("#") ? themeColor : TOKEN_HEX.neutral900;
  const safeBgHex = backgroundColor?.startsWith("#") ? backgroundColor : TOKEN_HEX.white;

  return (
    <div className="space-y-6">
      <div className="space-y-6">
        <section className="space-y-4">
          <h2 className="text-sm font-bold text-foreground">
            Logotipo &amp; Capa do App
          </h2>
          <ImageUpload
            value={logoSquareUrl || ""}
            onChange={(url) => onLogoSquareUrlChange(url)}
            bucket="store-assets"
            aspectPreset="square"
            appLogoMode
            initialLogoBgColor={safeBgHex}
            onAppIconBundleUploaded={onIconBundleUploaded}
            label="Recortar Logo do App"
            helperText="Gera ícone 1:1, 192px, 512px e Maskable"
          />

          <div className="space-y-2 pt-2">
            <Label className="text-xs font-semibold">Capa Principal (21:9)</Label>
            <ImageUpload
              value={coverUrl || ""}
              onChange={(url) => onCoverUrlChange(url)}
              bucket="store-assets"
              aspectPreset="banner"
              label="Enviar Capa do Topo"
            />
          </div>
        </section>

        <section className="space-y-4 pt-6 border-t border-border/60">
          <h2 className="text-sm font-bold text-foreground">
            Identidade &amp; Comportamento
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Nome do App</Label>
              <Input
                value={appName}
                onChange={(e) => onAppNameChange(e.target.value)}
                className="h-11 min-h-11 rounded-xl text-xs bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Nome Curto (Tela Inicial)</Label>
              <Input
                value={shortName}
                onChange={(e) => onShortNameChange(e.target.value)}
                maxLength={24}
                className="h-11 min-h-11 rounded-xl text-xs bg-background"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Descrição Curta</Label>
            <Input
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              placeholder="Ex: Catálogo oficial, pedidos e atendimento direto."
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Cor da Marca</Label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={safeThemeHex}
                  onChange={(e) => onThemeColorChange(e.target.value)}
                  aria-label="Cor da Marca"
                  className="size-11 rounded-xl border border-border cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <Input
                  value={themeColor}
                  onChange={(e) => onThemeColorChange(e.target.value)}
                  className="h-11 min-h-11 rounded-xl text-xs font-mono bg-background"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Fundo da Abertura</Label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={safeBgHex}
                  onChange={(e) => onBackgroundColorChange(e.target.value)}
                  aria-label="Cor de Fundo da Abertura"
                  className="size-11 rounded-xl border border-border cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <Input
                  value={backgroundColor}
                  onChange={(e) => onBackgroundColorChange(e.target.value)}
                  className="h-11 min-h-11 rounded-xl text-xs font-mono bg-background"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Animação de Entrada</Label>
              <Select
                value={entryAnimation}
                onValueChange={(v) => onEntryAnimationChange(v as AppEntryAnimation)}
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pulse">Pulso Suave</SelectItem>
                  <SelectItem value="bounce">Salto Dinâmico</SelectItem>
                  <SelectItem value="fade">Fade Minimalista</SelectItem>
                  <SelectItem value="slide_up">Deslizar para Cima</SelectItem>
                  <SelectItem value="none">Desativada</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Modo de Exibição</Label>
              <Select
                value={displayMode}
                onValueChange={(v) => onDisplayModeChange(v as any)}
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standalone">App Nativo (Standalone)</SelectItem>
                  <SelectItem value="fullscreen">Tela Cheia</SelectItem>
                  <SelectItem value="minimal-ui">Minimal UI</SelectItem>
                  <SelectItem value="browser">Navegador Padrão</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Página Inicial (Omni Builder)</Label>
            <Select
              value={omniPageId || "__none__"}
              onValueChange={(val) => onOmniPageIdChange(val === "__none__" ? null : val)}
            >
              <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                <SelectValue placeholder="Usar apenas seções modulares" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Usar apenas seções modulares padrão</SelectItem>
                {omniDocuments.map((doc) => (
                  <SelectItem key={doc.id} value={doc.id}>
                    {doc.title} ({doc.slug || "página"})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Toggles planos com divisores (Zero Card dentro de Card — DL-31) */}
          <div className="divide-y divide-border/60 border-t border-border/60 pt-2">
            <div className="flex items-center justify-between gap-2 py-3">
              <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                <Users className="size-4 text-primary" weight="bold" />
                <span>Autocadastro de Clientes</span>
              </span>
              <Switch
                checked={allowCustomerSelfSignup}
                onCheckedChange={onAllowCustomerSelfSignupChange}
              />
            </div>

            <div className="flex items-center justify-between gap-2 py-3">
              <span className="text-xs font-semibold text-foreground flex items-center gap-2">
                <MapPin className="size-4 text-primary" weight="bold" />
                <span>Segmentação por Cidade</span>
              </span>
              <Switch
                checked={cityTargetingEnabled}
                onCheckedChange={onCityTargetingEnabledChange}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Domínio Próprio (Sem Card envolvendo HostingDomainConnectContent — DL-31) */}
      <section className="space-y-4 pt-6 border-t border-border/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Globe className="size-4 text-primary" weight="bold" />
            <span>Domínio Próprio</span>
          </h3>
          {customDomain && (
            <Badge variant={customDomainStatus === "active" ? "secondary" : "outline"} className="gap-2 text-xs">
              <ShieldCheck className="size-3.5" weight="bold" />
              <span>
                {customDomainStatus === "active"
                  ? "Ativo com HTTPS"
                  : customDomainStatus === "verifying"
                  ? "Emitindo SSL"
                  : customDomainStatus === "error"
                  ? "Erro de Validação"
                  : "Aguardando DNS"}
              </span>
            </Badge>
          )}
        </div>

        <HostingDomainConnectContent
          storeSlug={storeSlug}
          storeName={storeName}
          storeId={storeId}
          currentCustomDomain={customDomain}
          currentCustomDomainStatus={customDomainStatus}
          onDomainStateChange={(domain, status) => {
            onCustomDomainChange(domain || "");
            onCustomDomainStatusChange(status || "");
          }}
        />
      </section>
    </div>
  );
}
