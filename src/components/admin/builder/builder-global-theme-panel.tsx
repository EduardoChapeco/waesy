import * as React from "react";
import { Palette, Type, Square, Layers, RotateCcw, Brush, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ColorPicker } from "@/components/admin/builder/ColorPicker";
import { MediaUploader } from "@/components/admin/builder/MediaUploader";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface GlobalThemeConfig {
  primaryColor: string;
  backgroundMode?: "solid" | "gradient" | "image" | "media";
  backgroundColor: string;
  backgroundGradient?: string;
  backgroundImageUrl?: string;
  backgroundVideoUrl?: string;
  backgroundFixed?: boolean;
  backgroundOverlayTone?: "dark" | "light";
  backgroundOverlayOpacity?: number;
  backgroundBlur?: "none" | "sm" | "md" | "lg";
  textColor: string;
  headingFont: string;
  bodyFont: string;
  borderRadius: string; // 'sm' | 'md' | 'xl' | '2xl' | 'full'
  surfaceStyle: string; // 'clean' | 'flat' | 'zine'
  customThemeEnabled?: boolean;
}

export interface BuilderGlobalThemePanelProps {
  theme: GlobalThemeConfig;
  onChangeTheme: (patch: Partial<GlobalThemeConfig>) => void;
  onApplyBrandKit?: () => Promise<void> | void;
  isApplyingBrandKit?: boolean;
  onClose: () => void;
}

const GLOBAL_GRADIENT_PRESETS = [
  {
    id: "soft_primary",
    label: "Suave da Marca",
    value:
      "linear-gradient(135deg, color-mix(in srgb, var(--primary) 12%, var(--background)) 0%, var(--background) 100%)",
  },
  {
    id: "editorial_horizon",
    label: "Horizonte Editorial",
    value:
      "linear-gradient(180deg, var(--background) 0%, color-mix(in srgb, var(--primary) 10%, var(--background)) 100%)",
  },
  {
    id: "vibrant_glow",
    label: "Brilho Vibrante",
    value:
      "linear-gradient(135deg, color-mix(in srgb, var(--primary) 24%, var(--background)) 0%, color-mix(in srgb, var(--primary) 6%, var(--background)) 100%)",
  },
  {
    id: "deep_night",
    label: "Contraste Profundo",
    value:
      "linear-gradient(160deg, color-mix(in srgb, var(--foreground) 92%, var(--primary)) 0%, var(--foreground) 100%)",
  },
];

const PALETTE_PRESETS = [
  // design-lint-ignore DL-01 reason:"Valores são dados do contrato de paleta, não CSS inline" expiry:"2027-12-31"
  { name: "Black & White (Apple/Stripe)", primary: "#09090b", bg: "#ffffff", text: "#09090b" },
  // design-lint-ignore DL-01 reason:"Valores são dados do contrato de paleta, não CSS inline" expiry:"2027-12-31"
  { name: "Ocean Blue (Turismo & Praia)", primary: "#0284c7", bg: "#ffffff", text: "#0f172a" },
  // design-lint-ignore DL-01 reason:"Valores são dados do contrato de paleta, não CSS inline" expiry:"2027-12-31"
  { name: "Emerald Forest (Ecoturismo)", primary: "#059669", bg: "#ffffff", text: "#064e3b" },
  // design-lint-ignore DL-01 reason:"Valores são dados do contrato de paleta, não CSS inline" expiry:"2027-12-31"
  { name: "Sunset Gold (Gastronomia & Luxo)", primary: "#d97706", bg: "#ffffff", text: "#451a03" },
  // design-lint-ignore DL-01 reason:"Valores são dados do contrato de paleta, não CSS inline" expiry:"2027-12-31"
  { name: "Dark Modern (Cyber / Tech)", primary: "#38bdf8", bg: "#09090b", text: "#f8fafc" },
];

const FONT_PRESETS = [
  { id: "Inter, sans-serif", label: "Inter (Moderna e Limpa)" },
  { id: "'Plus Jakarta Sans', sans-serif", label: "Plus Jakarta Sans (Fintech/SaaS)" },
  { id: "Outfit, sans-serif", label: "Outfit (Geométrica e Elegante)" },
  { id: "Montserrat, sans-serif", label: "Montserrat (Impacto e Títulos)" },
  { id: "'Playfair Display', Georgia, serif", label: "Playfair Display (Editorial)" },
  { id: "'Space Grotesk', sans-serif", label: "Space Grotesk (Tecnológica)" },
];

const RADIUS_OPTIONS = [
  { id: "sm", label: "Sutil (8px)" },
  { id: "xl", label: "Elegante (12px)" },
  { id: "2xl", label: "Moderno (16px)" },
  { id: "full", label: "Pill / Curvo" },
];

export function BuilderGlobalThemePanel({
  theme,
  onChangeTheme,
  onApplyBrandKit,
  isApplyingBrandKit = false,
}: BuilderGlobalThemePanelProps) {
  const activeBgMode =
    theme.backgroundMode === "media"
      ? "image"
      : theme.backgroundMode ||
        (theme.backgroundImageUrl || theme.backgroundVideoUrl
          ? "image"
          : theme.backgroundGradient
            ? "gradient"
            : "solid");

  return (
    <aside className="w-80 bg-card border-r border-border/80 flex flex-col flex-none overflow-hidden select-none z-20 shadow-2xs animate-in slide-in-from-left duration-200 motion-reduce:animate-none">
      {/* Header */}
      <div className="p-4 border-b border-border/80 flex items-center justify-between bg-muted/20">
        <div className="flex items-center gap-2">
          <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <Palette className="size-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-foreground">Tema e Estilo Global</h3>
            <p className="text-xs text-muted-foreground">Identidade visual de todo o site</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onChangeTheme({
              // design-lint-ignore DL-01 reason:"Valores restauram o contrato de tema padrão" expiry:"2027-12-31"
              primaryColor: "#09090b",
              backgroundMode: "solid",
              // design-lint-ignore DL-01 reason:"Valores restauram o contrato de tema padrão" expiry:"2027-12-31"
              backgroundColor: "#ffffff",
              backgroundGradient: undefined,
              backgroundImageUrl: undefined,
              backgroundVideoUrl: undefined,
              backgroundFixed: false,
              backgroundOverlayTone: undefined,
              backgroundOverlayOpacity: undefined,
              backgroundBlur: undefined,
              // design-lint-ignore DL-01 reason:"Valores restauram o contrato de tema padrão" expiry:"2027-12-31"
              textColor: "#09090b",
              headingFont: "Inter, sans-serif",
              bodyFont: "Inter, sans-serif",
              borderRadius: "xl",
              surfaceStyle: "clean",
              customThemeEnabled: false,
            });
            toast.info("Tema restaurado para o padrão limpo.");
          }}
          className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          title="Restaurar padrão"
          aria-label="Restaurar tema padrão"
        >
          <RotateCcw className="size-4" />
        </button>
      </div>

      <ScrollArea className="flex-1 p-4 space-y-5 text-xs">
        {/* 1-Clique Brand Kit Oficial */}
        {onApplyBrandKit && (
          <div className="space-y-2 pb-4 border-b border-border/60">
            <Button
              type="button"
              onClick={() => void onApplyBrandKit()}
              disabled={isApplyingBrandKit}
              className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Brush className="size-4" />
              <span>{isApplyingBrandKit ? "Aplicando Identidade Visual..." : "Aplicar Identidade Visual"}</span>
            </Button>
          </div>
        )}

        {/* Background Global da Página */}
        <div className="space-y-3">
          <Label className="text-xs font-bold flex items-center gap-2 text-foreground">
            <ImageIcon className="size-4 text-primary" />
            <span>Fundo Global da Página</span>
          </Label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                { id: "solid", label: "Sólido" },
                { id: "gradient", label: "Gradiente" },
                { id: "image", label: "Mídia" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  if (mode.id === "solid") {
                    onChangeTheme({
                      backgroundMode: "solid",
                      backgroundGradient: undefined,
                      backgroundImageUrl: undefined,
                      backgroundVideoUrl: undefined,
                    });
                  } else if (mode.id === "gradient") {
                    onChangeTheme({
                      backgroundMode: "gradient",
                      backgroundGradient:
                        theme.backgroundGradient || GLOBAL_GRADIENT_PRESETS[0].value,
                      backgroundImageUrl: undefined,
                      backgroundVideoUrl: undefined,
                    });
                  } else {
                    onChangeTheme({
                      backgroundMode: "media",
                      backgroundGradient: undefined,
                      backgroundOverlayOpacity: theme.backgroundOverlayOpacity ?? 30,
                      backgroundOverlayTone: theme.backgroundOverlayTone || "dark",
                    });
                  }
                }}
                className={cn(
                  "h-11 min-h-11 px-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activeBgMode === mode.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/70 text-muted-foreground hover:bg-muted",
                )}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {activeBgMode === "solid" && (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Cor de Fundo da Página</Label>
              <ColorPicker
                value={theme.backgroundColor}
                onChange={(c) => onChangeTheme({ backgroundColor: c, backgroundMode: "solid" })}
              />
            </div>
          )}

          {activeBgMode === "gradient" && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                {GLOBAL_GRADIENT_PRESETS.map((preset) => {
                  const isCurrent = theme.backgroundGradient === preset.value;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onChangeTheme({
                          backgroundMode: "gradient",
                          backgroundGradient: preset.value,
                        })
                      }
                      className={cn(
                        "h-11 min-h-11 px-2 rounded-lg border text-xs font-semibold text-left truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isCurrent
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border/70 text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <Input
                value={theme.backgroundGradient || ""}
                onChange={(e) =>
                  onChangeTheme({
                    backgroundMode: "gradient",
                    backgroundGradient: e.target.value || undefined,
                  })
                }
                placeholder="linear-gradient(135deg, ...)"
                className="h-11 min-h-11 text-xs font-mono"
              />
            </div>
          )}

          {activeBgMode === "image" && (
            <div className="space-y-3">
              <MediaUploader
                label="Imagem de Fundo Global"
                value={theme.backgroundImageUrl || ""}
                onChange={(url) =>
                  onChangeTheme({
                    backgroundMode: url || theme.backgroundVideoUrl ? "media" : "solid",
                    backgroundImageUrl: url || undefined,
                  })
                }
              />
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Vídeo de Fundo Global (MP4 / WebM)</Label>
                <Input
                  value={theme.backgroundVideoUrl || ""}
                  onChange={(e) =>
                    onChangeTheme({
                      backgroundMode: e.target.value.trim() || theme.backgroundImageUrl ? "media" : "solid",
                      backgroundVideoUrl: e.target.value.trim() || undefined,
                    })
                  }
                  placeholder="https://.../video-fundo.mp4"
                  className="h-11 min-h-11 text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs text-foreground">Imagem Fixa ao Rolar</Label>
                <button
                  type="button"
                  onClick={() => onChangeTheme({ backgroundFixed: !theme.backgroundFixed })}
                  className={cn(
                    "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    theme.backgroundFixed
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-muted",
                  )}
                >
                  {theme.backgroundFixed ? "Fixa" : "Rola junto"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    Overlay ({theme.backgroundOverlayOpacity ?? 0}%)
                  </Label>
                  <NumericField
                    min={0}
                    max={90}
                    fallbackValue={0}
                    suffix="%"
                    value={theme.backgroundOverlayOpacity ?? 0}
                    onChange={(val) =>
                      onChangeTheme({
                        backgroundOverlayOpacity: val,
                      })
                    }
                    aria-label="Opacidade do Overlay (%)"
                    className="h-11 min-h-11 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Tom do Overlay</Label>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: "dark", label: "Escuro" },
                        { id: "light", label: "Claro" },
                      ] as const
                    ).map((tone) => (
                      <button
                        key={tone.id}
                        type="button"
                        onClick={() => onChangeTheme({ backgroundOverlayTone: tone.id })}
                        className={cn(
                          "h-11 min-h-11 rounded-lg border text-2xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          (theme.backgroundOverlayTone || "dark") === tone.id
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {tone.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Desfoque (Blur Global)</Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: "none", label: "0" },
                      { id: "sm", label: "SM" },
                      { id: "md", label: "MD" },
                      { id: "lg", label: "LG" },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onChangeTheme({ backgroundBlur: b.id })}
                      className={cn(
                        "h-11 min-h-11 rounded-lg border text-2xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        (theme.backgroundBlur || "none") === b.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <hr className="border-border/60 my-4" />

        {/* Presets Rápidos de Paleta */}
        <div className="space-y-2">
          <Label className="text-xs font-bold flex items-center gap-2 text-foreground">
            <Layers className="size-3.5 text-warning-strong" />
            Paletas Consagradas da Indústria
          </Label>

          <div className="space-y-2">
            {PALETTE_PRESETS.map((preset) => {
              const isSelected =
                theme.primaryColor === preset.primary && theme.backgroundColor === preset.bg;

              return (
                <button
                  type="button"
                  key={preset.name}
                  onClick={() => {
                    onChangeTheme({
                      primaryColor: preset.primary,
                      backgroundColor: preset.bg,
                      textColor: preset.text,
                    });
                    toast.success(`Paleta "${preset.name}" aplicada!`);
                  }}
                  className={cn(
                    "w-full min-h-11 min-w-11 p-3 rounded-lg border flex items-center justify-between text-left cursor-pointer transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    isSelected
                      ? "bg-primary/5 border-primary shadow-2xs font-bold"
                      : "bg-muted/20 border-border/70 hover:border-border hover:bg-muted/40",
                  )}
                >
                  <span className="text-xs text-foreground truncate mr-2">{preset.name}</span>

                  <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                    <svg className="size-4 rounded-full border border-border/50 shadow-2xs" viewBox="0 0 16 16">
                      <circle cx="8" cy="8" r="7" fill={preset.primary} />
                    </svg>
                    <svg className="size-4 rounded-full border border-border/50 shadow-2xs" viewBox="0 0 16 16">
                      <circle cx="8" cy="8" r="7" fill={preset.bg} />
                    </svg>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <hr className="border-border/60 my-4" />

        {/* Customização de Cores */}
        <div className="space-y-3">
          <Label className="text-xs font-bold text-foreground block">Cores Personalizadas</Label>

          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Cor de Destaque Primária</Label>
            <ColorPicker
              value={theme.primaryColor}
              onChange={(c) => onChangeTheme({ primaryColor: c })}
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Cor dos Textos Principais</Label>
            <ColorPicker
              value={theme.textColor}
              onChange={(c) => onChangeTheme({ textColor: c })}
            />
          </div>
        </div>

        <hr className="border-border/60 my-4" />

        {/* Tipografia */}
        <div className="space-y-3">
          <Label className="text-xs font-bold text-foreground flex items-center gap-2">
            <Type className="size-3.5 text-primary" />
            Tipografia e Fontes
          </Label>

          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Família de Títulos</Label>
            <select
              aria-label="Família de Títulos"
              value={theme.headingFont}
              onChange={(e) => onChangeTheme({ headingFont: e.target.value })}
              className="w-full h-11 min-h-11 rounded-lg bg-background border border-border px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {FONT_PRESETS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Família de Textos (Corpo)</Label>
            <select
              aria-label="Família de Textos"
              value={theme.bodyFont}
              onChange={(e) => onChangeTheme({ bodyFont: e.target.value })}
              className="w-full h-11 min-h-11 rounded-lg bg-background border border-border px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {FONT_PRESETS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <hr className="border-border/60 my-4" />

        {/* Geometria e Bordas */}
        <div className="space-y-3">
          <Label className="text-xs font-bold text-foreground flex items-center gap-2">
            <Square className="size-3.5 text-primary" />
            Cantos e Geometria
          </Label>

          <div className="grid grid-cols-2 gap-2">
            {RADIUS_OPTIONS.map((opt) => {
              const isSelected = theme.borderRadius === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme({ borderRadius: opt.id })}
                  className={cn(
                    "min-h-11 min-w-11 py-2 px-3 rounded-lg border text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    isSelected
                      ? "bg-primary text-primary-foreground font-bold shadow-2xs border-primary"
                      : "bg-muted/20 border-border/70 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </ScrollArea>
    </aside>
  );
}
