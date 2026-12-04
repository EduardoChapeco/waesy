import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";

const HEADING_FONT_OPTIONS = [
  { value: "Inter, sans-serif", label: "Inter" },
  { value: "Plus Jakarta Sans, sans-serif", label: "Plus Jakarta Sans" },
  { value: "Outfit, sans-serif", label: "Outfit" },
  { value: "Montserrat, sans-serif", label: "Montserrat" },
  { value: "Playfair Display, serif", label: "Playfair Display" },
  { value: "Space Grotesk, sans-serif", label: "Space Grotesk" },
  { value: "DM Sans, sans-serif", label: "DM Sans" },
  { value: "Georgia, serif", label: "Georgia" },
];

const BODY_FONT_OPTIONS = [
  { value: "Inter, sans-serif", label: "Inter" },
  { value: "Plus Jakarta Sans, sans-serif", label: "Plus Jakarta Sans" },
  { value: "DM Sans, sans-serif", label: "DM Sans" },
  { value: "Lora, serif", label: "Lora" },
  { value: "JetBrains Mono, monospace", label: "JetBrains Mono" },
];

const BORDER_RADIUS_OPTIONS = [
  { value: "0.375rem", label: "Sutil (6px)" },
  { value: "0.5rem", label: "Padrão (8px)" },
  { value: "0.75rem", label: "Elegante (12px)" },
  { value: "1rem", label: "Moderno (16px)" },
  { value: "1.5rem", label: "Squircle (24px)" },
];

export interface BrandedAppCmsThemeSectionProps {
  storeId: string;
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  headingFont: string;
  bodyFont: string;
  borderRadius: string;
  surfaceStyle: "clean" | "flat" | "elevated";
  logoUrl: string | null;
  faviconUrl: string;
  onHeadingFontChange: (val: string) => void;
  onBodyFontChange: (val: string) => void;
  onBorderRadiusChange: (val: string) => void;
  onSurfaceStyleChange: (val: "clean" | "flat" | "elevated") => void;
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
  logoUrl,
  faviconUrl,
  onHeadingFontChange,
  onBodyFontChange,
  onBorderRadiusChange,
  onSurfaceStyleChange,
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

      <div className="space-y-1">
        <Label className="text-xs font-semibold">Superfície</Label>
        <div className="flex items-center gap-1 rounded-xl bg-muted/50 p-1">
          {(
            [
              { id: "clean", label: "Clean" },
              { id: "flat", label: "Plana" },
              { id: "elevated", label: "Elevada" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onSurfaceStyleChange(mode.id)}
              className={cn(
                "flex-1 h-11 min-h-11 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                surfaceStyle === mode.id
                  ? "bg-background text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="studio-cms-favicon" className="text-xs font-semibold">
          Favicon (URL)
        </Label>
        <Input
          id="studio-cms-favicon"
          value={faviconUrl}
          onChange={(e) => onFaviconUrlChange(e.target.value)}
          placeholder="https://.../favicon.png"
          className="h-11 min-h-11 rounded-xl text-xs bg-background"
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
