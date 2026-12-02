import React, { useState, useEffect, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Palette, Save, Wand2, RefreshCw, CheckCircle2, Plus, Trash2, Eye, Type, Layers, Image as ImageIcon, Sliders, Globe } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/ui/image-upload";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { generateBrandKitWithAI } from "@/services/studio.functions";
import { getStoreSettings } from "@/services/store.functions";
import { extractBrandDnaFromUrl, getStoreBrandKit, saveStoreBrandKit } from "@/services/brand-kit.functions";

export const Route = createFileRoute("/workspace/marketing/brand-kit")({
  head: () => ({
    meta: [{ title: "Brand Kit | Workspace Waesy" }],
  }),
  loader: async () => {
    try {
      const [store, brandKit] = await Promise.all([
        getStoreSettings().catch(() => null),
        getStoreBrandKit().catch(() => null),
      ]);
      return { store, brandKit };
    } catch (err) {
      console.error("[loader:workspace.marketing.brand-kit] Unhandled loader error:", err);
      return { store: null, brandKit: null };
    }
  },
  component: BrandKitPage,
});

// ── Tipos locais ─────────────────────────────────────────────────────────────
interface CustomColor {
  name: string;
  hex: string;
}

interface BrandKitForm {
  // Paleta de Cores
  color_primary: string;
  color_secondary: string;
  color_accent: string;
  color_bg_dark: string;
  color_bg_light: string;
  color_text_dark: string;
  color_text_light: string;
  color_success: string;
  color_warning: string;
  color_danger: string;
  custom_colors: CustomColor[];
  // Tipografia
  font_heading: string;
  font_body: string;
  font_mono: string;
  font_display: string;
  // Logos & Capa
  logo_url: string;
  logo_dark_url: string;
  logo_icon_url: string;
  logo_light_url: string;
  cover_url: string;
  // Estética
  border_radius_scale: "none" | "small" | "medium" | "large" | "pill";
  shadow_style: "none" | "subtle" | "medium" | "strong";
  animation_style: "none" | "smooth" | "snappy" | "playful";
  icon_set: "lucide" | "phosphor" | "heroicons";
}

const EMPTY_FORM: BrandKitForm = {
  color_primary: "",
  color_secondary: "",
  color_accent: "",
  color_bg_dark: "",
  color_bg_light: "",
  color_text_dark: "",
  color_text_light: "",
  color_success: "",
  color_warning: "",
  color_danger: "",
  custom_colors: [],
  font_heading: "",
  font_body: "",
  font_mono: "",
  font_display: "",
  logo_url: "",
  logo_dark_url: "",
  logo_icon_url: "",
  logo_light_url: "",
  cover_url: "",
  border_radius_scale: "medium",
  shadow_style: "subtle",
  animation_style: "smooth",
  icon_set: "lucide",
};

const FONTS_SANS = ["Inter", "Roboto", "Outfit", "DM Sans", "Montserrat", "Poppins", "Nunito"];
const FONTS_SERIF = ["Playfair Display", "Merriweather", "Lora", "PT Serif", "Georgia"];
const FONTS_MONO = ["JetBrains Mono", "Fira Code", "Roboto Mono", "Space Mono"];
const FONTS_DISPLAY = ["Bebas Neue", "Oswald", "Syne", "Clash Display", "Anton"];
const ALL_FONTS = [...FONTS_SANS, ...FONTS_SERIF, ...FONTS_MONO, ...FONTS_DISPLAY].sort();

// ── Serialização DB ↔ Form ────────────────────────────────────────────────────
function dbToForm(bk: Record<string, any>, store?: any): BrandKitForm {
  const colors = bk.colors || {};
  const fonts = bk.typography || bk.fonts || {};
  const logos = bk.logos || {};
  const voice = bk.voice || {};

  return {
    ...EMPTY_FORM,
    color_primary: colors.primary || EMPTY_FORM.color_primary,
    color_secondary: colors.secondary || EMPTY_FORM.color_secondary,
    color_accent: colors.accent || EMPTY_FORM.color_accent,
    color_bg_dark: colors.background || EMPTY_FORM.color_bg_dark,
    color_bg_light: colors.bg_light || EMPTY_FORM.color_bg_light,
    color_text_dark: colors.text || EMPTY_FORM.color_text_dark,
    color_text_light: colors.text_light || EMPTY_FORM.color_text_light,
    color_success: colors.success || EMPTY_FORM.color_success,
    color_warning: colors.warning || EMPTY_FORM.color_warning,
    color_danger: colors.danger || EMPTY_FORM.color_danger,
    custom_colors: Array.isArray(colors.palette)
      ? colors.palette.map((hex: string, i: number) => ({ name: `Custom ${i + 1}`, hex }))
      : [],
    font_heading: fonts.heading || EMPTY_FORM.font_heading,
    font_body: fonts.body || EMPTY_FORM.font_body,
    font_mono: fonts.mono || EMPTY_FORM.font_mono,
    font_display: fonts.display || EMPTY_FORM.font_display,
    logo_url: logos.main_url || (store as any)?.logo_url || (store as any)?.settings?.logo_url || "",
    logo_dark_url: logos.dark_url || "",
    logo_icon_url: logos.icon_url || (store as any)?.settings?.favicon_url || "",
    logo_light_url: logos.light_url || "",
    cover_url: logos.cover_url || (store as any)?.settings?.places_cover_url || "",
    border_radius_scale: voice.border_radius_scale || bk.visual_style?.border_radius || EMPTY_FORM.border_radius_scale,
    shadow_style: voice.shadow_style || bk.visual_style?.shadow || EMPTY_FORM.shadow_style,
    animation_style: voice.animation_style || EMPTY_FORM.animation_style,
    icon_set: voice.icon_set || bk.visual_style?.icon_set || EMPTY_FORM.icon_set,
  };
}

function formToPayload(f: BrandKitForm) {
  return {
    colors: {
      primary: f.color_primary,
      secondary: f.color_secondary,
      accent: f.color_accent,
      background: f.color_bg_dark,
      bg_light: f.color_bg_light,
      text: f.color_text_dark,
      text_light: f.color_text_light,
      success: f.color_success,
      warning: f.color_warning,
      danger: f.color_danger,
      palette: f.custom_colors.map((c) => c.hex),
    },
    typography: {
      heading: f.font_heading,
      body: f.font_body,
      mono: f.font_mono,
      display: f.font_display,
    },
    logos: {
      main_url: f.logo_url || null,
      dark_url: f.logo_dark_url || null,
      icon_url: f.logo_icon_url || null,
      light_url: f.logo_light_url || null,
      cover_url: f.cover_url || null,
    },
    archetype: "O Criador",
    archetype_justification: "Configurado pelo workspace e revisado pelo operador.",
    voice: {
      tone_of_voice: "Confiante, claro e direto",
      tone_rules: [],
      do_words: [],
      dont_words: [],
    },
    content_pillars: [],
    visual_style: {
      border_radius: f.border_radius_scale === "pill" ? "full" : f.border_radius_scale,
      shadow: f.shadow_style === "strong" ? "medium" : f.shadow_style,
      icon_set: f.icon_set === "heroicons" ? "lucide" : f.icon_set,
    },
  };
}

// ── Subcomponentes ────────────────────────────────────────────────────────────
function ColorSwatch({
  label,
  value,
  onChange,
  description,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  description?: string;
}) {
  const isFilled = Boolean(value && /^#[0-9a-fA-F]{3,8}$/.test(value));
  return (
    <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border/70 bg-card/60 hover:bg-card hover:border-border transition-colors">
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative flex-shrink-0">
          <div
            className={cn(
              "size-10 rounded-lg border border-border/80 shadow-2xs transition-transform hover:scale-105 cursor-pointer ring-1 ring-inset ring-black/10 dark:ring-white/10 flex items-center justify-center",
              !isFilled && "border-dashed border-muted-foreground/40 bg-muted/20"
            )}
            // design-lint-ignore DL-05 reason:"Preview dinâmico de amostras de cores do Brand Kit" expiry:"2027-12-31"
            style={{ backgroundColor: isFilled ? value : undefined }}
          >
            {!isFilled && (
              <span className="text-3xs font-mono text-muted-foreground/60 select-none">--</span>
            )}
          </div>
          <input
            type="color"
            // design-lint-ignore DL-01 reason:"Cor preta fallback para seletor nativo de cor" expiry:"2027-12-31"
            value={isFilled ? value : "#000000"}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer size-full rounded-lg"
            title={`Alterar cor: ${label}`}
          />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-foreground leading-snug">{label}</p>
          {description && <p className="text-xs text-muted-foreground truncate">{description}</p>}
        </div>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-24 text-xs font-mono text-center uppercase border-border/70 bg-background/50 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
          placeholder="#HEX"
          maxLength={7}
        />
        {!isFilled && (
          <span className="text-3xs text-muted-foreground whitespace-nowrap hidden sm:inline">
            Vazio
          </span>
        )}
      </div>
    </div>
  );
}

function SectionCard({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: any;
  children: React.ReactNode;
}) {
  return (
    <div className="p-5 rounded-lg border border-border/80 bg-card shadow-2xs space-y-4">
      <div className="flex items-center gap-2 pb-3 border-b border-border/60">
        <Icon className="size-4 text-primary" />
        <h2 className="text-sm font-bold text-foreground tracking-tight">{title}</h2>
      </div>
      {children}
    </div>
  );
}

// ── Página Principal ──────────────────────────────────────────────────────────
export function BrandKitPage() {
  const { brandKit: initialBrandKit, store } = ((Route.useLoaderData?.() as any) || {});
  const [form, setForm] = useState<BrandKitForm>(EMPTY_FORM);
  const [brandEvidence, setBrandEvidence] = useState<{
    analysis_status?: string;
    source_url?: string | null;
    ai_provider?: string | null;
    ai_model?: string | null;
    edited_by_human?: boolean;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<"cores" | "tipografia" | "logos" | "estetica" | "preview">("cores");
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [previewNotice, setPreviewNotice] = useState("");

  useEffect(() => {
    if (initialBrandKit || store) {
      setForm(dbToForm((initialBrandKit as Record<string, any>) || {}, store));
    }
  }, [initialBrandKit, store]);

  useEffect(() => {
    setBrandEvidence(initialBrandKit?.analysis_status ? initialBrandKit : null);
  }, [initialBrandKit]);

  const update = (patch: Partial<BrandKitForm>) => setForm((f) => ({ ...f, ...patch }));

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const payload = formToPayload(form);
      await saveStoreBrandKit({ data: payload });
      setBrandEvidence((previous) => ({ ...(previous || {}), analysis_status: "human_edited", edited_by_human: true }));
      setLastSaved(new Date());
      toast.success("Brand Kit salvo com sucesso!", {
        description: "Campos visuais salvos. Isso não representa validação de mercado ou de desempenho.",
      });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar o Brand Kit.");
    } finally {
      setIsSaving(false);
    }
  };

  const [extractUrl, setExtractUrl] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [showExtractInput, setShowExtractInput] = useState(false);

  const handleExtractFromUrl = async () => {
    if (!extractUrl.trim()) return;
    setIsExtracting(true);
    toast.info("Analisando identidade visual do site...", {
      description: "Capturando sinais disponíveis; inferências de IA serão marcadas como rascunho.",
    });
    try {
      const extracted = await extractBrandDnaFromUrl({
        data: {
          url: extractUrl.trim(),
          storeId: store?.id,
        },
      });
      if (extracted) {
        setBrandEvidence({
          analysis_status: extracted.analysis_status,
          source_url: extracted.source_url || extractUrl.trim(),
          ai_provider: extracted.ai_provider,
          ai_model: extracted.ai_model,
          edited_by_human: extracted.edited_by_human,
        });
        update({
          color_primary: extracted.colors.primary || form.color_primary,
          color_secondary: extracted.colors.secondary || form.color_secondary,
          color_accent: extracted.colors.accent || form.color_accent,
          color_bg_dark: extracted.colors.background || form.color_bg_dark,
          color_text_dark: extracted.colors.text || form.color_text_dark,
          font_heading: extracted.typography.heading || form.font_heading,
          font_body: extracted.typography.body || form.font_body,
          logo_url: extracted.logos?.main_url || form.logo_url,
        });
        toast.success("DNA visual extraído com sucesso!", {
          description: `Arquétipo inferido: ${extracted.archetype}`,
        });
        setShowExtractInput(false);
      } else {
        throw new Error("A extração não retornou um Brand Kit; nenhum valor foi aplicado.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha ao extrair identidade da URL.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleAIMagic = async () => {
    setIsGenerating(true);
    toast.info("Diretor de Arte IA operando...", {
      description: "Sintetizando paleta e tipografia a partir do DNA da marca.",
    });
    try {
      const result = await generateBrandKitWithAI({ data: {} });
      if (result?.colors) {
        setBrandEvidence({
          analysis_status: "ai_generated_draft",
          ai_provider: typeof result.provider === "string" ? result.provider : null,
          ai_model: typeof result.model === "string" ? result.model : null,
          edited_by_human: false,
        });
        update({
          color_primary: result.colors.primary || form.color_primary,
          color_secondary: result.colors.secondary || form.color_secondary,
          color_accent: result.colors.accent || form.color_accent,
          color_bg_dark: result.colors.bg_dark || form.color_bg_dark,
          color_bg_light: result.colors.bg_light || form.color_bg_light,
          font_heading: result.fonts?.heading || form.font_heading,
          font_body: result.fonts?.body || form.font_body,
          font_display: result.fonts?.accent || form.font_display,
        });
        toast.success("DNA Visual gerado com sucesso!", {
          description: "Rascunho de IA: revise e salve; não é evidência de mercado.",
        });
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha ao gerar o Brand Kit com IA.");
    } finally {
      setIsGenerating(false);
    }
  };

  // Preview CSS dinâmico
  const previewCSS = useMemo(
    () => `
    .bk-heading { font-family: '${form.font_heading}', sans-serif; color: ${form.color_primary}; }
    .bk-display { font-family: '${form.font_display}', serif; color: ${form.color_text_dark}; }
    .bk-body { font-family: '${form.font_body}', sans-serif; color: ${form.color_text_dark}; }
    .bk-mono { font-family: '${form.font_mono}', monospace; }
    .bk-bg { background-color: ${form.color_bg_dark}; color: ${form.color_text_light}; }
    .bk-card {
      background-color: ${form.color_bg_light};
      border: 1px solid var(--border);
      border-radius: ${
        form.border_radius_scale === "small"
          ? "4px"
          : form.border_radius_scale === "medium"
          ? "12px"
          : form.border_radius_scale === "large"
          ? "24px"
          : form.border_radius_scale === "pill"
          ? "999px"
          : "0"
      };
    }
    .bk-btn-primary {
      background: ${form.color_primary};
      color: white;
      border-radius: ${
        form.border_radius_scale === "small"
          ? "4px"
          : form.border_radius_scale === "medium"
          ? "8px"
          : form.border_radius_scale === "large"
          ? "16px"
          : form.border_radius_scale === "pill"
          ? "999px"
          : "0"
      };
    }
    .bk-btn-accent {
      background: ${form.color_accent};
      color: ${form.color_text_dark};
      border-radius: ${
        form.border_radius_scale === "small"
          ? "4px"
          : form.border_radius_scale === "medium"
          ? "8px"
          : form.border_radius_scale === "large"
          ? "16px"
          : form.border_radius_scale === "pill"
          ? "999px"
          : "0"
      };
    }
  `,
    [form]
  );

  const TABS = [
    { id: "cores", label: "Cores", icon: Palette },
    { id: "tipografia", label: "Tipografia", icon: Type },
    { id: "logos", label: "Logos", icon: ImageIcon },
    { id: "estetica", label: "Estética", icon: Sliders },
    { id: "preview", label: "Preview", icon: Eye },
  ] as const;

  return (
    <div className="w-full min-h-full bg-background text-foreground pb-24">
      <style>{previewCSS}</style>

      {/* ── HEADER EXECUTIVO ── */}
      <div className="border-b border-border/40 bg-card sticky top-0 z-20 rounded-xl">
        <div className="w-full px-4 sm:px-6 py-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                {lastSaved && (
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                    Salvo {lastSaved.toLocaleTimeString("pt-BR")}
                  </span>
                )}
              </div>
              <h1 className="text-xl font-bold tracking-tight mt-1 text-foreground">
                Brand Kit
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                Identidade visual, paleta cromática e tipografia unificada da marca.
              </p>
              {brandEvidence?.analysis_status === "ai_generated_draft" && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="outline" className="border-warning/40 text-warning-strong ">
                    Rascunho de IA · não validado por resultados reais
                  </Badge>
                  {(brandEvidence.ai_provider || brandEvidence.ai_model) && (
                    <span className="text-muted-foreground">
                      IA: {[brandEvidence.ai_provider, brandEvidence.ai_model].filter(Boolean).join(" / ")}
                    </span>
                  )}
                  {brandEvidence.source_url && (
                    <a href={brandEvidence.source_url} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
                      Fonte analisada
                    </a>
                  )}
                </div>
              )}
              {brandEvidence?.analysis_status === "legacy_unverified" && (
                <p className="mt-2 text-xs text-warning-strong ">
                  Perfil legado sem proveniência verificável. Revise antes de tratar como dado observado.
                </p>
              )}
              {brandEvidence?.analysis_status === "human_edited" && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                    Editado e salvo por pessoa
                  </Badge>
                  <span className="text-muted-foreground">Edição humana não equivale a validação de mercado.</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowExtractInput((v) => !v)}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-medium gap-2"
              >
                <Globe className="size-4" />
                Extrair de URL
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleAIMagic}
                disabled={isGenerating}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-medium gap-2"
              >
                {isGenerating ? (
                  <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Wand2 className="size-4" />
                )}
                {isGenerating ? "Gerando..." : "Gerar com IA"}
              </Button>
              <Button
                size="sm"
                onClick={handleSave}
                disabled={isSaving}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-medium gap-2"
              >
                {isSaving ? (
                  <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Save className="size-4" />
                )}
                {isSaving ? "Salvando..." : "Salvar Alterações"}
              </Button>
            </div>
          </div>

          {showExtractInput && (
            <div className="flex items-center gap-2 p-3 bg-muted/40 border border-border/40 rounded-lg mt-3 animate-in fade-in duration-150">
              <Input
                placeholder="https://exemplo.com.br (website ou landing page da marca)"
                value={extractUrl}
                onChange={(e) => setExtractUrl(e.target.value)}
                className="h-11 min-h-11 text-xs flex-1 bg-background"
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleExtractFromUrl();
                }}
              />
              <Button
                size="sm"
                onClick={handleExtractFromUrl}
                disabled={isExtracting || !extractUrl.trim()}
                className="h-11 min-h-11 px-4 text-xs gap-2"
              >
                {isExtracting ? (
                  <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Globe className="size-4" />
                )}
                {isExtracting ? "Extraindo..." : "Extrair"}
              </Button>
            </div>
          )}

          {/* Abas */}
          <div className="flex items-center gap-1 mt-4 border-t border-border/20 pt-3 scroll-area-carousel">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id as any)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === id
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── CONTEÚDO POR ABA ── */}
      <div className="w-full px-0 sm:px-4 md:px-0 py-6 sm:py-8 space-y-6 animate-in fade-in duration-200">
        {/* ABA: CORES */}
        {activeTab === "cores" && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <SectionCard title="Cores Primárias da Marca" icon={Palette}>
              <div className="space-y-3">
                <ColorSwatch
                  label="Cor Primária"
                  value={form.color_primary}
                  onChange={(v) => update({ color_primary: v })}
                  description="Principal ação, botões e destaques"
                />
                <ColorSwatch
                  label="Cor Secundária"
                  value={form.color_secondary}
                  onChange={(v) => update({ color_secondary: v })}
                  description="Apoio à primária, gradientes e badges"
                />
                <ColorSwatch
                  label="Cor de Acento"
                  value={form.color_accent}
                  onChange={(v) => update({ color_accent: v })}
                  description="Promoções, CTAs secundários e selos"
                />
              </div>
            </SectionCard>

            <SectionCard title="Superfícies & Contraste Neutro" icon={Layers}>
              <div className="space-y-3">
                <ColorSwatch
                  label="Fundo Escuro (Dark Canvas)"
                  value={form.color_bg_dark}
                  onChange={(v) => update({ color_bg_dark: v })}
                  description="Superfície base para interfaces em modo escuro"
                />
                <ColorSwatch
                  label="Fundo Claro (Light Canvas)"
                  value={form.color_bg_light}
                  onChange={(v) => update({ color_bg_light: v })}
                  description="Superfície base para interfaces em modo claro"
                />
                <ColorSwatch
                  label="Texto Primário"
                  value={form.color_text_dark}
                  onChange={(v) => update({ color_text_dark: v })}
                  description="Cor principal para títulos e leitura de alta densidade"
                />
                <ColorSwatch
                  label="Texto Secundário / Inverso"
                  value={form.color_text_light}
                  onChange={(v) => update({ color_text_light: v })}
                  description="Contraste de leitura sobre superfícies escuras"
                />
              </div>
            </SectionCard>

            <SectionCard title="Cores de Status" icon={CheckCircle2}>
              <div className="space-y-3">
                <ColorSwatch
                  label="Sucesso"
                  value={form.color_success}
                  onChange={(v) => update({ color_success: v })}
                />
                <ColorSwatch
                  label="Alerta"
                  value={form.color_warning}
                  onChange={(v) => update({ color_warning: v })}
                />
                <ColorSwatch
                  label="Erro / Destrutivo"
                  value={form.color_danger}
                  onChange={(v) => update({ color_danger: v })}
                />
              </div>
            </SectionCard>

            <SectionCard title="Paleta Personalizada" icon={Palette}>
              <div className="space-y-3">
                {form.custom_colors.map((cc, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <ColorSwatch
                      label={cc.name}
                      value={cc.hex}
                      onChange={(v) => {
                        const next = [...form.custom_colors];
                        next[idx] = { ...cc, hex: v };
                        update({ custom_colors: next });
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        update({ custom_colors: form.custom_colors.filter((_, i) => i !== idx) });
                      }}
                      className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    update({
                      custom_colors: [
                        ...form.custom_colors,
                        // design-lint-ignore DL-01 reason:"Cor padrão inicial para nova cor customizada" expiry:"2027-12-31"
                        { name: `Custom ${form.custom_colors.length + 1}`, hex: "#8B5CF6" },
                      ],
                    })
                  }
                  className="w-full h-11 min-h-11 border border-dashed border-border/60 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:border-border flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-4" />
                  Adicionar Cor à Paleta
                </button>
              </div>
            </SectionCard>
          </div>
        )}

        {/* ABA: TIPOGRAFIA */}
        {activeTab === "tipografia" && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {(
              [
                {
                  key: "font_heading",
                  label: "Fonte de Títulos (Heading)",
                  desc: "Usada em H1, H2 e títulos de seção",
                  preview: "Título Principal da Marca",
                  options: FONTS_SANS,
                  sizeClass: "text-3xl font-bold",
                },
                {
                  key: "font_body",
                  label: "Fonte de Corpo (Body)",
                  desc: "Parágrafos, descrições e textos longos",
                  preview:
                    "Este é um parágrafo de exemplo com o texto corrido da sua marca, mostrando como o conteúdo editorial aparece na prática.",
                  options: FONTS_SANS,
                  sizeClass: "text-sm leading-relaxed",
                },
                {
                  key: "font_display",
                  label: "Fonte de Destaque (Display)",
                  desc: "Banners, capas e material gráfico impactante",
                  preview: "DESTAQUE VISUAL",
                  options: FONTS_DISPLAY,
                  sizeClass: "text-4xl font-black tracking-wider uppercase",
                },
                {
                  key: "font_mono",
                  label: "Fonte Monospace (Código)",
                  desc: "Campos de código, preços e elementos técnicos",
                  preview: "R$ 249,90 — SKU-00142",
                  options: FONTS_MONO,
                  sizeClass: "text-lg font-medium",
                },
              ] as const
            ).map(({ key, label, desc, preview, options, sizeClass }) => (
              <div
                key={key}
                className="bg-card border border-border/50 rounded-lg overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-border/30">
                  <Label className="text-sm font-semibold">{label}</Label>
                  <p className="text-xs text-muted-foreground mt-1">{desc}</p>
                </div>
                <div className="p-5 space-y-4">
                  <Select
                    value={(form as any)[key]}
                    onValueChange={(v) => update({ [key]: v } as any)}
                  >
                    <SelectTrigger className="h-10 rounded-lg border-border/50 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ALL_FONTS.map((f) => (
                        <SelectItem key={f} value={f} style={{ fontFamily: f }}>
                          {f}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {/* Preview ao vivo */}
                  <div className="p-4 bg-background/50 rounded-lg border border-border/30 min-h-20 flex items-center">
                    <p
                      className={`${sizeClass} text-foreground`}
                      style={{ fontFamily: `'${(form as any)[key]}', sans-serif` }}
                    >
                      {preview}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ABA: LOGOS & CAPA */}
        {activeTab === "logos" && (
          <div className="space-y-6">
            {/* Capa do Card da Empresa no Places (Guia & Diretório Local) */}
            <div className="bg-card border border-border/50 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-border/30 flex items-center justify-between">
                <div>
                  <Label className="text-sm font-semibold">Capa Oficial da Empresa (Cards, Feeds e Vitrines)</Label>
                  <p className="text-xs text-muted-foreground mt-1">
                    Imagem oficial de capa da sua empresa utilizada nos cards de destaque, feeds do guia comercial, buscas e vitrines. Os perfis públicos seguem o padrão limpo sem capa (Apple HIG / Instagram / Threads).
                  </p>
                </div>
                <Badge variant="outline" className="text-xs font-mono">
                  16:9 ou 21:9
                </Badge>
              </div>
              <div className="p-5">
                <ImageUpload
                  value={form.cover_url || ""}
                  onChange={(url) => update({ cover_url: url })}
                  onRemove={() => update({ cover_url: "" })}
                  bucket="store-assets"
                  aspectPreset="cover"
                  helperText="Upload da capa oficial da sua empresa para os cards de feeds, buscas e vitrines."
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {(
                [
                  {
                    key: "logo_url",
                    label: "Logo Principal",
                    desc: "Para fundos claros e uso geral",
                  },
                  {
                    key: "logo_dark_url",
                    label: "Logo Dark",
                    desc: "Versão para fundos escuros",
                  },
                  {
                    key: "logo_icon_url",
                    label: "Ícone / Símbolo",
                    desc: "Versão simplificada, favicon e avatar",
                  },
                  {
                    key: "logo_light_url",
                    label: "Logo Light",
                    desc: "Variação clara para overlays e banners",
                  },
                ] as const
              ).map(({ key, label, desc }) => (
                <div
                  key={key}
                  className="bg-card border border-border/50 rounded-lg overflow-hidden"
                >
                  <div className="px-5 py-4 border-b border-border/30">
                    <Label className="text-sm font-semibold">{label}</Label>
                    <p className="text-xs text-muted-foreground mt-1">{desc}</p>
                  </div>
                  <div className="p-5">
                    <ImageUpload
                      value={(form as any)[key] || ""}
                      onChange={(url) => update({ [key]: url } as any)}
                      onRemove={() => update({ [key]: "" } as any)}
                      bucket="store-assets"
                      aspectPreset="square"
                      helperText={`Upload de ${label}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ABA: ESTÉTICA */}
        {activeTab === "estetica" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <SectionCard title="Arredondamento (Border Radius)" icon={Sliders}>
              <div className="space-y-2">
                {(
                  [
                    { value: "none", label: "Sem Arredondamento", preview: "0px" },
                    { value: "small", label: "Pequeno", preview: "4px" },
                    { value: "medium", label: "Médio", preview: "12px" },
                    { value: "large", label: "Grande", preview: "24px" },
                    { value: "pill", label: "Pílula", preview: "999px" },
                  ] as const
                ).map(({ value, label, preview }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update({ border_radius_scale: value })}
                    className={`w-full flex items-center justify-between p-3 rounded-lg border transition-colors text-sm ${
                      form.border_radius_scale === value
                        ? "border-primary/50 bg-primary/5 text-foreground"
                        : "border-border/40 hover:bg-muted/40 text-muted-foreground"
                    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                  >
                    <span className="font-medium">{label}</span>
                    <span className="font-mono text-xs">{preview}</span>
                  </button>
                ))}
              </div>
            </SectionCard>

            <SectionCard title="Sombras (Shadow Style)" icon={Layers}>
              <div className="space-y-2">
                {(
                  [
                    { value: "none", label: "Sem Sombra" },
                    { value: "subtle", label: "Sutil — Cards leves" },
                    { value: "medium", label: "Médio — Elementos flutuantes" },
                    { value: "strong", label: "Forte — Modais e CTAs" },
                  ] as const
                ).map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update({ shadow_style: value })}
                    className={`w-full text-left p-3 rounded-lg border transition-colors text-sm ${
                      form.shadow_style === value
                        ? "border-primary/50 bg-primary/5 text-foreground"
                        : "border-border/40 hover:bg-muted/40 text-muted-foreground"
                    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </SectionCard>

            <SectionCard title="Animações" icon={Sliders}>
              <div className="space-y-2">
                {(
                  [
                    { value: "none", label: "Sem Animação" },
                    { value: "smooth", label: "Fluida — Transições suaves" },
                    { value: "snappy", label: "Ágil — Rápida e precisa" },
                    { value: "playful", label: "Dinâmica — Bounce e spring" },
                  ] as const
                ).map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update({ animation_style: value })}
                    className={`w-full text-left p-3 rounded-lg border transition-colors text-sm ${
                      form.animation_style === value
                        ? "border-primary/50 bg-primary/5 text-foreground"
                        : "border-border/40 hover:bg-muted/40 text-muted-foreground"
                    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </SectionCard>

            <SectionCard title="Conjunto de Ícones" icon={Layers}>
              <div className="space-y-2">
                {(
                  [
                    { value: "lucide", label: "Lucide", desc: "Limpo, moderno, open-source" },
                    { value: "phosphor", label: "Phosphor", desc: "Rico, múltiplos pesos" },
                    { value: "heroicons", label: "Heroicons", desc: "Padrão Tailwind / Stripe" },
                  ] as const
                ).map(({ value, label, desc }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update({ icon_set: value })}
                    className={`w-full flex items-center justify-between p-3 rounded-lg border transition-colors ${
                      form.icon_set === value
                        ? "border-primary/50 bg-primary/5"
                        : "border-border/40 hover:bg-muted/40"
                    } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                  >
                    <span className="text-sm font-medium text-foreground">{label}</span>
                    <span className="text-xs text-muted-foreground">{desc}</span>
                  </button>
                ))}
              </div>
            </SectionCard>
          </div>
        )}

        {/* ABA: PREVIEW */}
        {activeTab === "preview" && (
          <div className="space-y-6">
            <div className="bg-card border border-border/50 rounded-lg p-6">
              <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                <Eye className="w-4 h-4 text-primary" />
                Preview do Design System
              </h3>

              {/* Preview ao vivo com os tokens da marca */}
              <div className="bk-bg rounded-lg overflow-hidden min-h-96">
                <div className="p-8">
                  {/* Header */}
                  <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-3">
                      {form.logo_url ? (
                        <img src={form.logo_url} alt="Logo" className="h-8 w-auto object-contain" />
                      ) : (
                        <div
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-foreground text-sm font-bold"
                          // design-lint-ignore DL-05 reason:"Preview dinâmico de amostras de cores do Brand Kit" expiry:"2027-12-31"
                          style={{ backgroundColor: form.color_primary }}
                        >
                          J
                        </div>
                      )}
                      <span
                        className="bk-heading text-lg font-bold"
                        style={{
                          fontFamily: `'${form.font_heading}', sans-serif`,
                          color: form.color_text_light,
                        }}
                      >
                        Sua Marca
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewNotice("Prévia visual atualizada.")}
                        className="bk-btn-primary px-4 py-2 text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        style={{
                          backgroundColor: form.color_primary,
                          color: "white",
                          borderRadius:
                            form.border_radius_scale === "small"
                              ? "4px"
                              : form.border_radius_scale === "medium"
                              ? "8px"
                              : form.border_radius_scale === "large"
                              ? "16px"
                              : form.border_radius_scale === "pill"
                              ? "999px"
                              : "0",
                        }}
                      >
                        CTA Principal
                      </button>
                    </div>
                    <span className="sr-only" aria-live="polite">
                      {previewNotice}
                    </span>
                  </div>

                  {/* Título destaque */}
                  <h1
                    className="text-4xl font-black mb-3"
                    style={{
                      fontFamily: `'${form.font_display}', serif`,
                      color: form.color_text_light,
                    }}
                  >
                    DNA VISUAL DA MARCA
                  </h1>
                  <p
                    className="text-sm mb-6 opacity-70 max-w-lg"
                    style={{
                      fontFamily: `'${form.font_body}', sans-serif`,
                      color: form.color_text_light,
                    }}
                  >
                    Este é o preview do seu sistema de design. Todos os tokens, cores e fontes
                    estão aplicados em tempo real para que você veja o resultado final antes de
                    salvar.
                  </p>

                  {/* Paleta */}
                  <div className="flex flex-wrap gap-2 mb-6">
                    {[
                      form.color_primary,
                      form.color_secondary,
                      form.color_accent,
                      form.color_success,
                      form.color_warning,
                      form.color_danger,
                      ...form.custom_colors.map((c) => c.hex),
                    ].map((color, i) => (
                      <div
                        key={i}
                        className="w-8 h-8 rounded-full border-2 border-border"
                        // design-lint-ignore DL-05 reason:"Preview dinâmico de amostras de cores do Brand Kit" expiry:"2027-12-31"
                        style={{ backgroundColor: color }}
                        title={color}
                      />
                    ))}
                  </div>

                  {/* Cards de exemplo */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {["Produto", "Serviço", "Evento"].map((item, i) => (
                      <div
                        key={i}
                        className="p-4"
                        // design-lint-ignore DL-05 reason:"Preview dinâmico de estilos e tokens do Brand Kit" expiry:"2027-12-31"
                        style={{
                          backgroundColor: form.color_bg_light,
                          borderRadius:
                            form.border_radius_scale === "small"
                              ? "4px"
                              : form.border_radius_scale === "medium"
                              ? "12px"
                              : form.border_radius_scale === "large"
                              ? "24px"
                              : form.border_radius_scale === "pill"
                              ? "32px"
                              : "0",
                          boxShadow:
                            form.shadow_style === "none"
                              ? "none"
                              : "var(--elevation-1)",
                        }}
                      >
                        <p
                          className="font-bold text-sm"
                          style={{
                            fontFamily: `'${form.font_heading}', sans-serif`,
                            color: form.color_text_dark,
                          }}
                        >
                          {item} Exemplo
                        </p>
                        <p
                          className="text-xs mt-1 opacity-70"
                          style={{
                            fontFamily: `'${form.font_body}', sans-serif`,
                            color: form.color_text_dark,
                          }}
                        >
                          Descrição curta do item
                        </p>
                        <div
                          className="mt-3 text-xs font-semibold px-2 py-1 inline-block"
                          style={{
                            backgroundColor: form.color_accent,
                            color: form.color_text_dark,
                            borderRadius:
                              form.border_radius_scale === "pill" ? "999px" : "4px",
                          }}
                        >
                          Ver Detalhes
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Sumário dos tokens */}
            <div className="bg-card border border-border/50 rounded-lg p-6">
              <h3 className="text-sm font-semibold text-foreground mb-4">
                Sumário de Tokens Ativos
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs font-mono">
                {[
                  { label: "--color-primary", value: form.color_primary },
                  { label: "--color-secondary", value: form.color_secondary },
                  { label: "--color-accent", value: form.color_accent },
                  { label: "--font-heading", value: form.font_heading },
                  { label: "--font-body", value: form.font_body },
                  { label: "--font-display", value: form.font_display },
                  { label: "--radius", value: form.border_radius_scale },
                  { label: "--shadow", value: form.shadow_style },
                ].map(({ label, value }) => (
                  <div key={label} className="p-3 bg-muted/30 rounded-lg">
                    <p className="text-muted-foreground text-xs truncate">{label}</p>
                    <p className="text-foreground font-semibold truncate mt-1">{value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
