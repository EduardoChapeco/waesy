import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Printer,
  QrCode,
  Share2,
  Store,
} from "lucide-react";
import { WhatsappLogo } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import {
  QR_STYLE_PRESETS,
  downloadQrCodeAsPng,
  downloadQrCodeAsSvg,
  generateStyledQrCodeSvg,
  type QrDotStyle,
  type QrEyeStyle,
} from "@/lib/qr-code";
import { cn } from "@/lib/utils";

type QrDestinationKind = "app" | "storefront" | "whatsapp" | "custom";

interface StoreShareQrModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  store: {
    id: string;
    name: string;
    slug?: string | null;
    logo_url?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
    instagram?: string | null;
    segment?: string | null;
    type?: string | null;
    category?: string | null;
    is_app_enabled?: boolean | null;
    settings?: any;
  } | null;
}

const DOT_STYLE_OPTIONS: Array<{ id: QrDotStyle; label: string }> = [
  { id: "square", label: "Quadrado" },
  { id: "rounded", label: "Suave" },
  { id: "dots", label: "Pontos" },
  { id: "diamond", label: "Losango" },
];

const EYE_STYLE_OPTIONS: Array<{ id: QrEyeStyle; label: string }> = [
  { id: "square", label: "Reto" },
  { id: "rounded", label: "Curvo" },
  { id: "circle", label: "Circular" },
];

function sanitizeDestinationUrl(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export function StoreShareQrModal({
  open,
  onOpenChange,
  store,
}: StoreShareQrModalProps) {
  const [copied, setCopied] = useState(false);
  const [destination, setDestination] = useState<QrDestinationKind>("app");
  const [customUrl, setCustomUrl] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState<string>("cobalt");
  const [dotStyle, setDotStyle] = useState<QrDotStyle>("rounded");
  const [eyeStyle, setEyeStyle] = useState<QrEyeStyle>("rounded");
  const [fgColor, setFgColor] = useState<string>(QR_STYLE_PRESETS[1].fgColor);
  const [fgColorEnd, setFgColorEnd] = useState<string | null>(QR_STYLE_PRESETS[1].fgColorEnd);
  const [useGradient, setUseGradient] = useState(true);
  const [showCenterLogo, setShowCenterLogo] = useState(true);
  const [showHandle, setShowHandle] = useState(true);
  const [customCallout, setCustomCallout] = useState("");
  const [isExportingPng, setIsExportingPng] = useState(false);

  const semantics = useMemo(() => (store ? getNicheSemantics(store) : null), [store]);

  useEffect(() => {
    if (!store || !semantics) return;
    setDestination(store.is_app_enabled !== false ? "app" : "storefront");
    setCustomCallout(semantics.qrCardCallout ?? "");
  }, [store?.id, store?.is_app_enabled, semantics?.qrCardCallout]);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://turis.waesy.com.br";

  const appUrl = useMemo(() => {
    if (!store) return "";
    if (store.slug) return `${origin}/app/${store.slug}`;
    return `${origin}/perfil-da-loja?storeId=${store.id}`;
  }, [origin, store]);

  const storefrontUrl = useMemo(() => {
    if (!store) return "";
    if (store.slug) return `${origin}/@${store.slug}`;
    return `${origin}/perfil-da-loja?storeId=${store.id}`;
  }, [origin, store]);

  const whatsappUrl = useMemo(() => {
    if (!store) return "";
    const digits = String(store.whatsapp || store.phone || "").replace(/\D/g, "");
    if (digits.length < 10) return "";
    const normalized = digits.startsWith("55") ? digits : `55${digits}`;
    return `https://wa.me/${normalized}`;
  }, [store]);

  const targetUrl = useMemo(() => {
    if (destination === "storefront") return storefrontUrl;
    if (destination === "whatsapp" && whatsappUrl) return whatsappUrl;
    if (destination === "custom") return sanitizeDestinationUrl(customUrl) || appUrl;
    return appUrl;
  }, [appUrl, customUrl, destination, storefrontUrl, whatsappUrl]);

  const customUrlInvalid =
    destination === "custom" && customUrl.trim().length > 0 && !sanitizeDestinationUrl(customUrl);

  const qrSvg = useMemo(() => {
    if (!targetUrl || !store) return "";
    return generateStyledQrCodeSvg(targetUrl, {
      border: 2,
      size: 512,
      dotStyle,
      eyeStyle,
      fgColor,
      fgColorEnd: useGradient ? fgColorEnd : null,
      showCenterLogo,
      logoUrl: store.logo_url || null,
      logoLabel: store.name,
    });
  }, [dotStyle, eyeStyle, fgColor, fgColorEnd, showCenterLogo, store, targetUrl, useGradient]);

  const qrPreviewDataUri = useMemo(
    () => (qrSvg ? `data:image/svg+xml;utf8,${encodeURIComponent(qrSvg)}` : ""),
    [qrSvg],
  );

  if (!store || !semantics) return null;

  const activeCallout = customCallout.trim() || semantics.qrCardCallout;
  const handleLabel = store.slug ? `@${store.slug}` : "";
  const defaultShareText = semantics.shareMessageTemplate
    ? semantics.shareMessageTemplate(store.name, targetUrl)
    : `Olá! Conheça ${store.name}:\n${targetUrl}`;

  const handleSelectPreset = (presetId: string) => {
    const preset = QR_STYLE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setFgColor(preset.fgColor);
    setFgColorEnd(preset.fgColorEnd);
    setUseGradient(Boolean(preset.fgColorEnd));
    setDotStyle(preset.dotStyle);
    setEyeStyle(preset.eyeStyle);
  };

  const handleCopyLink = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(targetUrl);
        setCopied(true);
        toast.success("Link copiado com sucesso!");
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const handleShareNative = async () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: store.name,
          text: defaultShareText,
          url: targetUrl,
        });
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          void handleCopyLink();
        }
      }
    } else {
      void handleCopyLink();
    }
  };

  const handleShareWhatsApp = () => {
    window.open(
      `https://api.whatsapp.com/send?text=${encodeURIComponent(defaultShareText)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const handleDownloadSvg = () => {
    const ok = downloadQrCodeAsSvg(
      qrSvg,
      `qrcode-${store.slug || semantics.qrDownloadFilename || "loja"}.svg`,
    );
    if (ok) toast.success("QR Code vetorial (SVG) baixado.");
    else toast.error("Não foi possível exportar o SVG.");
  };

  const handleDownloadPng = async () => {
    setIsExportingPng(true);
    try {
      const highResSvg = generateStyledQrCodeSvg(targetUrl, {
        border: 2,
        size: 1024,
        dotStyle,
        eyeStyle,
        fgColor,
        fgColorEnd: useGradient ? fgColorEnd : null,
        showCenterLogo,
        logoUrl: store.logo_url || null,
        logoLabel: store.name,
      });
      const ok = await downloadQrCodeAsPng(
        highResSvg,
        `qrcode-${store.slug || semantics.qrDownloadFilename || "loja"}.png`,
        { size: 1024 },
      );
      if (ok) toast.success("PNG em alta resolução (1024px) baixado.");
      else toast.error("Não foi possível exportar o PNG.");
    } finally {
      setIsExportingPng(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-overlay-max p-0 overflow-y-auto scrollbar-waesy rounded-2xl border-border/70">
        <DialogHeader className="p-5 sm:p-6 pb-3 text-left space-y-1 border-b border-border/60">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs font-medium border-primary/30 text-primary">
              {semantics.name}
            </Badge>
          </div>
          <DialogTitle className="text-lg font-bold tracking-tight text-foreground flex items-center gap-2">
            <QrCode className="size-5 text-primary" />
            <span>{semantics.shareTitle}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {semantics.shareSubtitle}
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Coluna Esquerda: Preview Print-Ready + Link + Ações */}
          <div className="md:col-span-6 space-y-4 min-w-0">
            <div className="p-5 rounded-2xl bg-muted/30 flex flex-col items-center text-center space-y-3 print:bg-background print:border-none">
              <div className="size-12 rounded-full bg-card border border-border flex items-center justify-center text-primary overflow-hidden">
                {store.logo_url ? (
                  <img
                    src={store.logo_url}
                    alt={store.name}
                    className="size-full object-cover"
                  />
                ) : (
                  <Store className="size-5" />
                )}
              </div>

              <div className="space-y-1 max-w-full">
                <h3 className="text-base font-bold text-foreground truncate">{store.name}</h3>
                {showHandle && handleLabel && (
                  <p className="text-xs font-mono font-semibold text-primary truncate">
                    {handleLabel}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">{activeCallout}</p>
              </div>

              <div className="p-3 rounded-2xl bg-background border border-border">
                {qrPreviewDataUri ? (
                  <img
                    src={qrPreviewDataUri}
                    alt={`QR Code personalizado de ${store.name}`}
                    className="size-52 sm:size-56 object-contain block"
                  />
                ) : (
                  <div className="size-52 sm:size-56 flex items-center justify-center text-xs text-muted-foreground">
                    Informe um link válido
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2 print:hidden">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="qr-direct-link" className="text-xs font-semibold text-foreground">
                  {semantics.directLinkLabel}
                </Label>
                <a
                  href={targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Abrir</span>
                  <ExternalLink className="size-3" />
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  id="qr-direct-link"
                  readOnly
                  value={targetUrl}
                  className="h-11 min-h-11 text-xs font-mono bg-muted/40 rounded-xl min-w-0"
                />
                <Button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  variant="outline"
                  className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold shrink-0 gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {copied ? <Check className="size-4 text-success-strong" /> : <Copy className="size-4" />}
                  <span>{copied ? "Copiado" : "Copiar"}</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 print:hidden">
              <Button
                type="button"
                onClick={handleShareWhatsApp}
                variant="outline"
                className="h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <WhatsappLogo className="size-4 text-success-strong" weight="bold" />
                <span>WhatsApp</span>
              </Button>
              <Button
                type="button"
                onClick={() => void handleShareNative()}
                variant="outline"
                className="h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Share2 className="size-4" />
                <span>Compartilhar</span>
              </Button>
            </div>
          </div>

          {/* Coluna Direita: Personalização (Estilo Instagram) */}
          <div className="md:col-span-6 space-y-5 min-w-0 print:hidden">
            {/* Destino */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-foreground">Destino do QR Code</Label>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: "app", label: "App Oficial", enabled: true },
                    { id: "storefront", label: "Vitrine", enabled: true },
                    { id: "whatsapp", label: "WhatsApp", enabled: Boolean(whatsappUrl) },
                    { id: "custom", label: "Outro Link", enabled: true },
                  ] as const
                )
                  .filter((opt) => opt.enabled)
                  .map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDestination(opt.id)}
                      aria-pressed={destination === opt.id}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        destination === opt.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
              </div>
              {destination === "custom" && (
                <div className="space-y-1 pt-1">
                  <Input
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://instagram.com/seuperfil"
                    aria-label="URL personalizada do QR Code"
                    className="h-11 min-h-11 rounded-xl text-xs font-mono"
                  />
                  {customUrlInvalid && (
                    <p className="text-xs text-destructive">
                      Use um endereço completo começando com https://
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Paletas de Cor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-foreground">Cor e Estilo</Label>
                <div className="flex items-center gap-2">
                  <Label htmlFor="qr-gradient-toggle" className="text-xs text-muted-foreground cursor-pointer">
                    Gradiente
                  </Label>
                  <Switch
                    id="qr-gradient-toggle"
                    checked={useGradient}
                    onCheckedChange={(checked) => {
                      setUseGradient(checked);
                      if (checked && !fgColorEnd) {
                        setFgColorEnd(QR_STYLE_PRESETS[1].fgColorEnd);
                      }
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {QR_STYLE_PRESETS.map((preset) => {
                  const active = selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      aria-label={`Aplicar estilo ${preset.label}`}
                      aria-pressed={active}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary/10 text-foreground font-semibold"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span
                        className="size-4 rounded-full shrink-0 border border-border/60"
                        style={{
                          background: preset.fgColorEnd
                            ? `linear-gradient(135deg, ${preset.fgColor}, ${preset.fgColorEnd})`
                            : preset.fgColor,
                        }}
                        aria-hidden="true"
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <span>Principal</span>
                  <input
                    type="color"
                    value={fgColor}
                    onChange={(e) => {
                      setSelectedPresetId("custom");
                      setFgColor(e.target.value);
                    }}
                    aria-label="Cor principal do QR Code"
                    className="size-9 rounded-lg border border-border bg-background cursor-pointer p-1"
                  />
                </label>
                {useGradient && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                    <span>Secundária</span>
                    <input
                      type="color"
                      value={fgColorEnd || fgColor}
                      onChange={(e) => {
                        setSelectedPresetId("custom");
                        setFgColorEnd(e.target.value);
                      }}
                      aria-label="Cor secundária do gradiente"
                      className="size-9 rounded-lg border border-border bg-background cursor-pointer p-1"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Formato dos Módulos */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-foreground">Formato dos Pontos</Label>
              <div className="grid grid-cols-4 gap-2"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
                {DOT_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDotStyle(opt.id)}
                    aria-pressed={dotStyle === opt.id}
                    className={cn(
                      "h-11 min-h-11 px-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      dotStyle === opt.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Formato dos Cantos */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-foreground">Formato dos Cantos</Label>
              <div className="grid grid-cols-3 gap-2"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
                {EYE_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEyeStyle(opt.id)}
                    aria-pressed={eyeStyle === opt.id}
                    className={cn(
                      "h-11 min-h-11 px-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      eyeStyle === opt.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Identificação & Logo */}
            <div className="space-y-3 pt-1 border-t border-border/60">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="qr-logo-toggle" className="text-xs font-semibold text-foreground cursor-pointer">
                  Logo no centro (alta leitura)
                </Label>
                <Switch
                  id="qr-logo-toggle"
                  checked={showCenterLogo}
                  onCheckedChange={setShowCenterLogo}
                />
              </div>
              {handleLabel && (
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="qr-handle-toggle" className="text-xs font-semibold text-foreground cursor-pointer">
                    Exibir {handleLabel}
                  </Label>
                  <Switch
                    id="qr-handle-toggle"
                    checked={showHandle}
                    onCheckedChange={setShowHandle}
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label htmlFor="qr-callout-input" className="text-xs font-semibold text-foreground">
                  Legenda do cartão
                </Label>
                <Input
                  id="qr-callout-input"
                  value={customCallout}
                  onChange={(e) => setCustomCallout(e.target.value)}
                  maxLength={72}
                  placeholder={semantics.qrCardCallout}
                  className="h-11 min-h-11 rounded-xl text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="p-4 sm:px-6 border-t border-border/70 bg-muted/10 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Button
            type="button"
            variant="ghost"
            onClick={handlePrint}
            className="h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Printer className="size-4" />
            <span>Imprimir</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleDownloadSvg}
              disabled={!qrSvg}
              className="h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FileCode2 className="size-4" />
              <span>Baixar SVG</span>
            </Button>

            <Button
              type="button"
              variant="default"
              onClick={() => void handleDownloadPng()}
              disabled={!qrSvg || isExportingPng}
              className="h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Download className="size-4" />
              <span>{isExportingPng ? "Gerando..." : "Baixar PNG"}</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
