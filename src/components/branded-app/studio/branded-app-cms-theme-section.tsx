import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ImageUpload } from "@/components/ui/image-upload";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/state/states";
import { getThemeSettings, updateThemeSettings } from "@/services/cms.functions";
import { APP_SURFACE_STYLE_OPTIONS, isDarkHexColor } from "@/lib/branded-app-studio-themes";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";
import {
  AppThemeConfigSchema,
  type AppSurfaceStyle,
  type AppThemeConfig,
} from "@/features/branded-app/model/app-document.schema";
import { resolveAppThemeTokens } from "@/features/branded-app/theme/theme-engine";
import { DESIGN_PACKS } from "@/features/branded-app/theme/design-packs";
import { GlobalButtonsThemeEditor } from "@/features/branded-app/editor/inspector/ServiceTileAndButtonInspector";

const HEADING_FONT_OPTIONS = [
  { value: "Inter, sans-serif", label: "Inter" },
  { value: "Inter, system-ui, sans-serif", label: "Inter (Sistema)" },
  { value: "Plus Jakarta Sans, sans-serif", label: "Plus Jakarta Sans" },
  { value: "Plus Jakarta Sans, Inter, sans-serif", label: "Plus Jakarta Sans (Moderno)" },
  { value: "Outfit, sans-serif", label: "Outfit" },
  { value: "Outfit, Inter, sans-serif", label: "Outfit (Geométrico)" },
  { value: "Montserrat, sans-serif", label: "Montserrat" },
  { value: "Montserrat, Inter, sans-serif", label: "Montserrat (Impacto)" },
  { value: "Playfair Display, serif", label: "Playfair Display" },
  { value: "Playfair Display, Georgia, serif", label: "Playfair Display (Editorial)" },
  { value: "Space Grotesk, sans-serif", label: "Space Grotesk" },
  { value: "Space Grotesk, Inter, sans-serif", label: "Space Grotesk (Técnico)" },
  { value: "DM Sans, sans-serif", label: "DM Sans" },
  { value: "DM Sans, Inter, sans-serif", label: "DM Sans (Orgânico)" },
  { value: "Georgia, serif", label: "Georgia" },
];

const BODY_FONT_OPTIONS = [
  { value: "Inter, sans-serif", label: "Inter" },
  { value: "Inter, system-ui, sans-serif", label: "Inter (Sistema)" },
  { value: "Plus Jakarta Sans, sans-serif", label: "Plus Jakarta Sans" },
  { value: "Plus Jakarta Sans, Inter, sans-serif", label: "Plus Jakarta Sans (Editorial)" },
  { value: "DM Sans, sans-serif", label: "DM Sans" },
  { value: "DM Sans, Inter, sans-serif", label: "DM Sans (Orgânico)" },
  { value: "Lora, serif", label: "Lora" },
  { value: "JetBrains Mono, monospace", label: "JetBrains Mono" },
];

const BORDER_RADIUS_OPTIONS = [
  { value: "0rem", label: "Reto / Técnico (0px)" },
  { value: "0.375rem", label: "Sutil (6px)" },
  { value: "0.5rem", label: "Padrão (8px)" },
  { value: "0.75rem", label: "Elegante (12px)" },
  { value: "1rem", label: "Moderno (16px)" },
  { value: "1.5rem", label: "Cantos Suaves (24px)" },
];

export interface BrandedAppCmsThemeSectionProps {
  storeId: string;
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  headingFont: string;
  bodyFont: string;
  borderRadius: string;
  surfaceStyle: AppSurfaceStyle;
  globalButtons?: AppThemeConfig["buttons"];
  logoUrl: string | null;
  faviconUrl: string;
  onHeadingFontChange: (val: string) => void;
  onBodyFontChange: (val: string) => void;
  onBorderRadiusChange: (val: string) => void;
  onSurfaceStyleChange: (val: AppSurfaceStyle) => void;
  onGlobalButtonsChange?: (buttons: AppThemeConfig["buttons"]) => void;
  onFaviconUrlChange: (val: string) => void;
  onImportFromCmsTheme: (payload: {
    primaryColor: string;
    backgroundColor: string;
    textColor: string;
    headingFont: string;
    bodyFont: string;
    borderRadius: string;
    faviconUrl: string;
  }) => void;
}

function normalizeSixHex(raw: string, fallback: string): string {
  const clean = String(raw || "").trim();
  return /^#[0-9a-f]{6}$/i.test(clean) ? clean : fallback;
}

function toSafeOptionalUrl(raw?: string | null): string | null {
  const clean = String(raw || "").trim();
  if (!clean) return null;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return clean;
    }
    return null;
  } catch {
    return null;
  }
}

export function BrandedAppCmsThemeSection({
  storeId,
  primaryColor,
  backgroundColor,
  textColor,
  headingFont,
  bodyFont,
  borderRadius,
  surfaceStyle,
  globalButtons,
  logoUrl,
  faviconUrl,
  onHeadingFontChange,
  onBodyFontChange,
  onBorderRadiusChange,
  onSurfaceStyleChange,
  onGlobalButtonsChange,
  onFaviconUrlChange,
  onImportFromCmsTheme,
}: BrandedAppCmsThemeSectionProps) {
  const queryClient = useQueryClient();

  const {
    data: cmsTheme,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["studio-cms-theme-settings", storeId],
    queryFn: () => getThemeSettings(),
    enabled: Boolean(storeId),
  });

  const { mutate: syncCmsTheme, isPending: isSyncing } = useMutation({
    mutationFn: updateThemeSettings,
    onSuccess: () => {
      toast.success("Tema CMS sincronizado com sucesso!");
      queryClient.invalidateQueries({ queryKey: ["studio-cms-theme-settings", storeId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Erro ao sincronizar tema CMS.");
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-3 pb-5 border-b border-border/60">
        <Skeleton className="h-5 w-36 rounded" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="pb-5 border-b border-border/60">
        <ErrorState
          title="Erro ao carregar Tema CMS"
          description="Não foi possível ler as preferências globais de tema."
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  const resolvedHeading = headingFont || "Inter, sans-serif";
  const resolvedBody = bodyFont || "Inter, sans-serif";
  const resolvedRadius = borderRadius || "0.75rem";
  const normalizedBg = normalizeSixHex(backgroundColor, TOKEN_HEX.white);
  const liveThemeConfig = AppThemeConfigSchema.parse({
    presetId: "custom",
    mode: isDarkHexColor(normalizedBg) ? "dark" : "light",
    surfaceStyle,
    primaryColor: normalizeSixHex(primaryColor, TOKEN_HEX.neutral900),
    backgroundColor: normalizedBg,
    textColor: normalizeSixHex(textColor, TOKEN_HEX.neutral900),
    headingFont: resolvedHeading,
    bodyFont: resolvedBody,
    borderRadius:
      resolvedRadius === "0rem" ||
      resolvedRadius === "0.375rem" ||
      resolvedRadius === "0.75rem" ||
      resolvedRadius === "1rem" ||
      resolvedRadius === "1.5rem"
        ? resolvedRadius
        : "0.75rem",
    buttons: globalButtons,
  });
  const liveResolvedTheme = resolveAppThemeTokens(liveThemeConfig);
  const contrastAudit = liveResolvedTheme.contrastAudit;

  return (
    <section
      data-testid="branded-app-cms-theme-section"
      className="space-y-3 pb-5 border-b border-border/60"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">Tema CMS &amp; Tipografia</h3>
        {cmsTheme ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onImportFromCmsTheme({
                primaryColor: normalizeSixHex(cmsTheme.primary_color, TOKEN_HEX.neutral900),
                backgroundColor: normalizeSixHex(cmsTheme.background_color, TOKEN_HEX.white),
                textColor: normalizeSixHex(cmsTheme.text_color, TOKEN_HEX.neutral900),
                headingFont: cmsTheme.font_heading || "Inter, sans-serif",
                bodyFont: cmsTheme.font_body || "Inter, sans-serif",
                borderRadius: cmsTheme.border_radius || "0.75rem",
                faviconUrl: cmsTheme.favicon_url || "",
              });
              toast.success("Tema CMS importado para o preview.");
            }}
            className="h-11 min-h-11 px-2 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Download className="size-3.5" />
            <span>Importar CMS</span>
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">Nenhum tema salvo</span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Fonte Títulos</Label>
          <Select value={resolvedHeading} onValueChange={onHeadingFontChange}>
            <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HEADING_FONT_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-semibold">Fonte Corpo</Label>
          <Select value={resolvedBody} onValueChange={onBodyFontChange}>
            <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BODY_FONT_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1">
        <Label className="text-xs font-semibold">Raio dos Cantos</Label>
        <Select value={resolvedRadius} onValueChange={onBorderRadiusChange}>
          <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BORDER_RADIUS_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label className="text-xs font-semibold">Pacotes de Estilo (10 Design Packs WCAG AA)</Label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {DESIGN_PACKS.map((pack) => (
            <button
              key={pack.id}
              type="button"
              onClick={() => {
                onSurfaceStyleChange(pack.surfaceStyle);
                onHeadingFontChange(pack.headingFont);
                onBodyFontChange(pack.bodyFont);
                onBorderRadiusChange(pack.borderRadius);
                onImportFromCmsTheme({
                  primaryColor: pack.primaryColor,
                  backgroundColor: pack.backgroundColor,
                  textColor: pack.textColor,
                  headingFont: pack.headingFont,
                  bodyFont: pack.bodyFont,
                  borderRadius: pack.borderRadius,
                  faviconUrl,
                });
                toast.success(`Estilo "${pack.label}" aplicado.`);
              }}
              className={cn(
                "min-h-11 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                surfaceStyle === pack.surfaceStyle &&
                  primaryColor.toLowerCase() === pack.primaryColor.toLowerCase()
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border bg-background text-foreground hover:border-primary/50",
              )}
            >
              <span className="text-xs font-bold block truncate">{pack.label}</span>
              <span className="text-2xs text-muted-foreground block truncate">{pack.mode === "dark" ? "Escuro" : "Claro"} • {pack.density}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs font-semibold">Superfície (6 Estilos)</Label>
          <Badge
            variant={contrastAudit.passedAA ? "secondary" : "destructive"}
            className="text-2xs gap-1"
          >
            {contrastAudit.passedAA ? (
              <ShieldCheck className="size-3" />
            ) : (
              <ShieldAlert className="size-3" />
            )}
            <span>
              WCAG AA {contrastAudit.textOnBackgroundRatio.toFixed(1)}:1
            </span>
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {APP_SURFACE_STYLE_OPTIONS.map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onSurfaceStyleChange(mode.id)}
              className={cn(
                "h-11 min-h-11 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                surfaceStyle === mode.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {mode.label}
            </button>
          ))}
        </div>
        {!contrastAudit.passedAA && contrastAudit.issues[0] && (
          <p className="text-xs text-destructive leading-snug">
            {contrastAudit.issues[0].suggestion}
          </p>
        )}
      </div>

      {onGlobalButtonsChange && (
        <div className="space-y-2 pt-3 border-t border-border/60">
          <Label className="text-xs font-semibold">Botões Globais do App</Label>
          <GlobalButtonsThemeEditor
            theme={liveThemeConfig}
            onChange={(patch) => {
              if (patch.buttons) {
                onGlobalButtonsChange(patch.buttons);
              }
            }}
          />
        </div>
      )}

      <div className="space-y-1">
        <ImageUpload
          value={faviconUrl}
          onChange={(url) => onFaviconUrlChange(url || "")}
          bucket="store-assets"
          aspectPreset="square"
          label="Favicon do Aplicativo"
        />
      </div>

      <Button
        type="button"
        variant="outline"
        disabled={isSyncing}
        onClick={() =>
          syncCmsTheme({
            data: {
              primary_color: normalizeSixHex(primaryColor, TOKEN_HEX.neutral900),
              background_color: normalizeSixHex(backgroundColor, TOKEN_HEX.white),
              text_color: normalizeSixHex(textColor, TOKEN_HEX.neutral900),
              font_heading: resolvedHeading,
              font_body: resolvedBody,
              border_radius: resolvedRadius,
              logo_url: toSafeOptionalUrl(logoUrl),
              favicon_url: toSafeOptionalUrl(faviconUrl),
            },
          })
        }
        className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <CheckCircle2 className="size-4" />
        <span>{isSyncing ? "Sincronizando..." : "Sincronizar CMS"}</span>
      </Button>
    </section>
  );
}
