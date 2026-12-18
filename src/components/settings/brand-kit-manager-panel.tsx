import React, { useState, useEffect, useMemo } from "react";
import {
  Palette,
  Save,
  Wand2,
  RefreshCw,
  CheckCircle2,
  Plus,
  Trash2,
  Eye,
  Type,
  Layers,
  Image as ImageIcon,
  Sliders,
  Globe,
  MessageSquareQuote,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/ui/image-upload";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { generateBrandKitWithAI } from "@/services/studio.functions";
import {
  extractBrandDnaFromUrl,
  saveStoreBrandKit,
} from "@/services/brand-kit.functions";

interface CustomColor {
  name: string;
  hex: string;
}

export interface BrandKitForm {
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
  // Voz, Arquétipo & Posicionamento
  archetype: string;
  archetype_justification: string;
  persona_name: string;
  formality: "casual" | "consultative" | "formal" | "technical";
  verbosity: "concise" | "balanced" | "detailed";
  tone_of_voice: string;
  tone_rules_text: string;
  do_words_text: string;
  dont_words_text: string;
  approved_examples_text: string;
  content_pillars_text: string;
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
  archetype: "",
  archetype_justification: "",
  persona_name: "Consultor Oficial",
  formality: "consultative",
  verbosity: "concise",
  tone_of_voice: "",
  tone_rules_text: "",
  do_words_text: "",
  dont_words_text: "",
  approved_examples_text: "",
  content_pillars_text: "",
};

const JUNG_ARCHETYPES = [
  "O Criador",
  "O Herói",
  "O Rebelde",
  "O Mago",
  "O Sábio",
  "O Amante",
  "O Cuidador",
  "O Explorador",
  "O Governante",
  "O Cara Comum",
  "O Inocente",
  "O Bobo da Corte",
] as const;

const FONTS_SANS = ["Inter", "Roboto", "Outfit", "DM Sans", "Montserrat", "Poppins", "Nunito"];
const FONTS_SERIF = ["Playfair Display", "Merriweather", "Lora", "PT Serif", "Georgia"];
const FONTS_MONO = ["JetBrains Mono", "Fira Code", "Roboto Mono", "Space Mono"];
const FONTS_DISPLAY = ["Bebas Neue", "Oswald", "Syne", "Clash Display", "Anton"];
const ALL_FONTS = [...FONTS_SANS, ...FONTS_SERIF, ...FONTS_MONO, ...FONTS_DISPLAY].sort();

function parseCsvList(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseLinesList(raw: string): string[] {
  return raw
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function dbToForm(bk: Record<string, any>, store?: any): BrandKitForm {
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
    cover_url:
      logos.cover_url ||
      (store as any)?.banner_url ||
      (store as any)?.settings?.places_cover_url ||
      "",
    border_radius_scale:
      voice.border_radius_scale || bk.visual_style?.border_radius || EMPTY_FORM.border_radius_scale,
    shadow_style: voice.shadow_style || bk.visual_style?.shadow || EMPTY_FORM.shadow_style,
    animation_style: voice.animation_style || EMPTY_FORM.animation_style,
    icon_set: voice.icon_set || bk.visual_style?.icon_set || EMPTY_FORM.icon_set,
    archetype: bk.archetype || "",
    archetype_justification: bk.archetype_justification || "",
    persona_name: voice.persona_name || "Consultor Oficial",
    formality: voice.formality || "consultative",
    verbosity: voice.verbosity || "concise",
    tone_of_voice: voice.tone_of_voice || "",
    tone_rules_text: Array.isArray(voice.tone_rules) ? voice.tone_rules.join("\n") : "",
    do_words_text: Array.isArray(voice.do_words) ? voice.do_words.join(", ") : "",
    dont_words_text: Array.isArray(voice.dont_words) ? voice.dont_words.join(", ") : "",
    approved_examples_text: Array.isArray(voice.approved_examples)
      ? voice.approved_examples.join("\n")
      : "",
    content_pillars_text: Array.isArray(bk.content_pillars) ? bk.content_pillars.join("\n") : "",
  };
}

export function formToPayload(f: BrandKitForm, storeId?: string) {
  return {
    ...(storeId ? { storeId } : {}),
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
    archetype: f.archetype.trim(),
    archetype_justification: f.archetype_justification.trim(),
    voice: {
      tone_of_voice: f.tone_of_voice.trim(),
      tone_rules: parseLinesList(f.tone_rules_text),
      do_words: parseCsvList(f.do_words_text),
      dont_words: parseCsvList(f.dont_words_text),
      persona_name: f.persona_name.trim() || "Consultor Oficial",
      formality: f.formality,
      verbosity: f.verbosity,
      approved_examples: parseLinesList(f.approved_examples_text),
    },
    content_pillars: parseLinesList(f.content_pillars_text),
    visual_style: {
      border_radius: (f.border_radius_scale === "pill" ? "full" : f.border_radius_scale) as
        | "none"
        | "small"
        | "medium"
        | "large"
        | "full",
      shadow: (f.shadow_style === "strong" ? "medium" : f.shadow_style) as
        | "none"
        | "subtle"
        | "medium",
      icon_set: (f.icon_set === "heroicons" ? "lucide" : f.icon_set) as "lucide" | "phosphor",
    },
  };
}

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
    <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border/70 bg-background/50 hover:bg-card hover:border-border transition-colors">
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative flex-shrink-0">
          <div
            className={cn(
              "size-11 rounded-lg border border-border/80 shadow-2xs transition-transform hover:scale-105 cursor-pointer ring-1 ring-inset ring-black/10 dark:ring-white/10 flex items-center justify-center",
              !isFilled && "border-dashed border-muted-foreground/40 bg-muted/20",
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
            aria-label={`Selecionar cor ${label}`}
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
          className="h-11 min-h-11 sm:h-9 sm:min-h-9 w-24 text-xs font-mono text-center uppercase border-border/70 bg-background rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
          placeholder="#HEX"
          maxLength={7}
          aria-label={`Hexadecimal ${label}`}
        />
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
    <div className="p-5 rounded-xl border border-border/80 bg-card shadow-2xs space-y-4">
      <div className="flex items-center gap-2 pb-3 border-b border-border/60">
        <Icon className="size-4 text-primary" />
        <h2 className="text-sm font-bold text-foreground tracking-tight">{title}</h2>
      </div>
      {children}
    </div>
  );
}

export interface BrandKitManagerPanelProps {
  store: any;
  initialBrandKit: any;
  embedded?: boolean;
  coverSectionTitle?: string;
}

export function BrandKitManagerPanel({
  store,
  initialBrandKit,
  embedded = false,
  coverSectionTitle = "Capa Oficial da Empresa (Cards, Feeds e Vitrines)",
}: BrandKitManagerPanelProps) {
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
  const [activeTab, setActiveTab] = useState<
    "cores" | "tipografia" | "logos" | "voz" | "estetica" | "preview"
  >("cores");
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [previewNotice, setPreviewNotice] = useState("");
  const [extractUrl, setExtractUrl] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [showExtractInput, setShowExtractInput] = useState(false);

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
      const payload = formToPayload(form, store?.id);
      await saveStoreBrandKit({ data: payload });
      setBrandEvidence((previous) => ({
        ...(previous || {}),
        analysis_status: "human_edited",
        edited_by_human: true,
      }));
      setLastSaved(new Date());
      toast.success("Identidade Visual e Tom de Voz salvos!", {
        description: "Identidade visual, tom de voz e regras sincronizados com todos os agentes.",
      });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar a identidade visual.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleExtractFromUrl = async () => {
    if (!extractUrl.trim()) return;
    setIsExtracting(true);
    toast.info("Analisando identidade visual e voz do site...");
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
          archetype: extracted.archetype || form.archetype,
          archetype_justification: extracted.archetype_justification || form.archetype_justification,
          tone_of_voice: extracted.voice?.tone_of_voice || form.tone_of_voice,
          tone_rules_text: Array.isArray(extracted.voice?.tone_rules)
            ? extracted.voice.tone_rules.join("\n")
            : form.tone_rules_text,
          do_words_text: Array.isArray(extracted.voice?.do_words)
            ? extracted.voice.do_words.join(", ")
            : form.do_words_text,
          dont_words_text: Array.isArray(extracted.voice?.dont_words)
            ? extracted.voice.dont_words.join(", ")
            : form.dont_words_text,
          content_pillars_text: Array.isArray(extracted.content_pillars)
            ? extracted.content_pillars.join("\n")
            : form.content_pillars_text,
        });
        toast.success("DNA visual e voz extraídos com sucesso!", {
          description: `Personalidade sugerida: ${extracted.archetype}`,
        });
        setShowExtractInput(false);
      } else {
        throw new Error("A extração não retornou uma Identidade Visual válida.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha ao extrair identidade da URL.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleAIMagic = async () => {
    setIsGenerating(true);
    toast.info("Gerando paleta e tipografia com base no DNA da empresa...");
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
          color_bg_dark: result.colors.bg_dark || result.colors.background || form.color_bg_dark,
          color_bg_light: result.colors.bg_light || result.colors.surface || form.color_bg_light,
          font_heading:
            result.fonts?.heading || result.typography?.heading_font || form.font_heading,
          font_body: result.fonts?.body || result.typography?.body_font || form.font_body,
          font_display: result.fonts?.accent || form.font_display,
        });
        toast.success("Rascunho visual gerado! Revise e salve para aplicar.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha ao gerar a identidade visual com IA.");
    } finally {
      setIsGenerating(false);
    }
  };

  const previewCSS = useMemo(
    () => `
    .bk-heading { font-family: '${form.font_heading}', sans-serif; color: ${form.color_primary}; }
    .bk-display { font-family: '${form.font_display}', serif; color: ${form.color_text_dark}; }
    .bk-body { font-family: '${form.font_body}', sans-serif; color: ${form.color_text_dark}; }
    .bk-mono { font-family: '${form.font_mono}', monospace; }
    .bk-bg { background-color: ${form.color_bg_dark}; color: ${form.color_text_light}; }
    .bk-btn-primary { background: ${form.color_primary}; }
  `,
    [form],
  );

  const TABS = [
    { id: "cores", label: "Cores", icon: Palette },
    { id: "tipografia", label: "Tipografia", icon: Type },
    { id: "logos", label: "Logos & Capa", icon: ImageIcon },
    { id: "voz", label: "Voz & Posicionamento", icon: MessageSquareQuote },
    { id: "estetica", label: "Estética", icon: Sliders },
    { id: "preview", label: "Preview", icon: Eye },
  ] as const;

  return (
    <div className={cn("w-full text-foreground", embedded ? "space-y-6 pb-8" : "min-h-full bg-background pb-24")}>
      <style>{previewCSS}</style>

      {/* Cabeçalho do Brand Kit */}
      <div className={cn("border border-border/60 bg-card rounded-xl", !embedded && "sticky top-0 z-20")}>
        <div className="w-full px-4 sm:px-6 py-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                  Identidade Visual e Voz da Marca
                </h2>
                {lastSaved && (
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <CheckCircle2 className="size-3.5 text-emerald-500" />
                    Salvo {lastSaved.toLocaleTimeString("pt-BR")}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Paleta de cores, tipografia, logotipos oficiais, personalidade e tom de voz compartilhados com a IA.
              </p>
              {brandEvidence?.analysis_status === "ai_generated_draft" && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="outline" className="border-warning/40 text-warning-strong">
                    Rascunho de IA · revise antes de publicar
                  </Badge>
                  {brandEvidence.source_url && (
                    <a
                      href={brandEvidence.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary underline underline-offset-2"
                    >
                      Fonte analisada
                    </a>
                  )}
                </div>
              )}
              {brandEvidence?.analysis_status === "human_edited" && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="outline" className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                    Editado e sincronizado
                  </Badge>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowExtractInput((v) => !v)}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-medium gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Globe className="size-4" />
                Extrair de URL
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAIMagic}
                disabled={isGenerating}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-medium gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isGenerating ? (
                  <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Wand2 className="size-4" />
                )}
                {isGenerating ? "Gerando..." : "Gerar com IA"}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSave}
                disabled={isSaving}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isSaving ? (
                  <RefreshCw className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Save className="size-4" />
                )}
                {isSaving ? "Salvando..." : "Salvar Identidade Visual"}
              </Button>
            </div>
          </div>

          {showExtractInput && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 bg-muted/40 border border-border/40 rounded-lg mt-3">
              <Input
                placeholder="https://exemplo.com.br (site da marca)"
                value={extractUrl}
                onChange={(e) => setExtractUrl(e.target.value)}
                className="h-11 min-h-11 text-xs flex-1 bg-background"
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleExtractFromUrl();
                }}
              />
              <Button
                type="button"
                size="sm"
                onClick={handleExtractFromUrl}
                disabled={isExtracting || !extractUrl.trim()}
                className="h-11 min-h-11 px-4 text-xs gap-2 cursor-pointer"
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

          {/* Abas internas */}
          <div className="flex flex-wrap items-center gap-1 mt-4 border-t border-border/30 pt-3">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={cn(
                  "flex items-center gap-2 px-3 min-h-11 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activeTab === id
                    ? "bg-primary/10 text-primary font-semibold"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/40",
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Conteúdo por Aba */}
      <div className={cn("w-full space-y-6", !embedded && "py-6")}>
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
                  description="Apoio à primária e badges"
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
                  description="Superfície base para modo escuro"
                />
                <ColorSwatch
                  label="Fundo Claro (Light Canvas)"
                  value={form.color_bg_light}
                  onChange={(v) => update({ color_bg_light: v })}
                  description="Superfície base para modo claro"
                />
                <ColorSwatch
                  label="Texto Primário"
                  value={form.color_text_dark}
                  onChange={(v) => update({ color_text_dark: v })}
                  description="Títulos e leitura de alta densidade"
                />
                <ColorSwatch
                  label="Texto Inverso"
                  value={form.color_text_light}
                  onChange={(v) => update({ color_text_light: v })}
                  description="Leitura sobre superfícies escuras"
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
                    <div className="flex-1 min-w-0">
                      <ColorSwatch
                        label={cc.name}
                        value={cc.hex}
                        onChange={(v) => {
                          const next = [...form.custom_colors];
                          next[idx] = { ...cc, hex: v };
                          update({ custom_colors: next });
                        }}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover cor ${cc.name}`}
                      onClick={() =>
                        update({ custom_colors: form.custom_colors.filter((_, i) => i !== idx) })
                      }
                      className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </Button>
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
                  className="w-full h-11 min-h-11 border border-dashed border-border/60 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:border-border flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-4" />
                  Adicionar Cor à Paleta
                </button>
              </div>
            </SectionCard>
          </div>
        )}

        {activeTab === "tipografia" && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {(
              [
                {
                  key: "font_heading",
                  label: "Fonte de Títulos (Heading)",
                  desc: "Usada em H1, H2 e títulos de seção",
                  preview: "Título Principal da Marca",
                  sizeClass: "text-2xl font-bold",
                },
                {
                  key: "font_body",
                  label: "Fonte de Corpo (Body)",
                  desc: "Parágrafos, descrições e textos longos",
                  preview:
                    "Este é um parágrafo de exemplo com o texto corrido da sua marca.",
                  sizeClass: "text-sm leading-relaxed",
                },
                {
                  key: "font_display",
                  label: "Fonte de Destaque (Display)",
                  desc: "Banners, capas e material gráfico impactante",
                  preview: "DESTAQUE VISUAL",
                  sizeClass: "text-3xl font-black tracking-wider uppercase",
                },
                {
                  key: "font_mono",
                  label: "Fonte Monospace (Código)",
                  desc: "Códigos, preços e elementos técnicos",
                  preview: "R$ 249,90 — SKU-00142",
                  sizeClass: "text-base font-medium",
                },
              ] as const
            ).map(({ key, label, desc, preview, sizeClass }) => (
              <div
                key={key}
                className="bg-card border border-border/60 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-border/40">
                  <Label className="text-sm font-semibold">{label}</Label>
                  <p className="text-xs text-muted-foreground mt-1">{desc}</p>
                </div>
                <div className="p-5 space-y-4">
                  <Select
                    value={(form as any)[key]}
                    onValueChange={(v) => update({ [key]: v } as any)}
                  >
                    <SelectTrigger className="h-11 min-h-11 rounded-lg border-border/60 text-sm">
                      <SelectValue placeholder="Selecione uma fonte" />
                    </SelectTrigger>
                    <SelectContent>
                      {ALL_FONTS.map((f) => (
                        <SelectItem key={f} value={f} style={{ fontFamily: f }}>
                          {f}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <div className="p-4 bg-background/60 rounded-lg border border-border/40 min-h-20 flex items-center">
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

        {activeTab === "logos" && (
          <div className="space-y-6">
            <div className="bg-card border border-border/60 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border/40 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Label className="text-sm font-semibold">{coverSectionTitle}</Label>
                  <p className="text-xs text-muted-foreground mt-1">
                    Imagem oficial de capa utilizada nos cards de destaque, feeds do guia comercial, buscas e vitrines.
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
                  helperText="Upload da capa oficial da sua empresa para cards, feeds e vitrines."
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
                  className="bg-card border border-border/60 rounded-xl overflow-hidden"
                >
                  <div className="px-5 py-4 border-b border-border/40">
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

        {activeTab === "voz" && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <SectionCard title="Personalidade e Estilo de Atendimento" icon={MessageSquareQuote}>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Personalidade da Marca</Label>
                  <Select
                    value={form.archetype || undefined}
                    onValueChange={(v) => update({ archetype: v })}
                  >
                    <SelectTrigger className="h-11 min-h-11 rounded-lg text-xs">
                      <SelectValue placeholder="Selecione a personalidade..." />
                    </SelectTrigger>
                    <SelectContent>
                      {JUNG_ARCHETYPES.map((arch) => (
                        <SelectItem key={arch} value={arch}>
                          {arch}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Justificativa do Posicionamento</Label>
                  <Textarea
                    value={form.archetype_justification}
                    onChange={(e) => update({ archetype_justification: e.target.value })}
                    rows={2}
                    placeholder="Ex: A marca combina curadoria segura com atendimento acolhedor."
                    className="text-xs rounded-lg resize-none"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Nome da Persona do Atendente IA</Label>
                  <Input
                    value={form.persona_name}
                    onChange={(e) => update({ persona_name: e.target.value })}
                    placeholder="Ex: Consultor Oficial"
                    className="h-11 min-h-11 rounded-lg text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Formalidade</Label>
                    <Select
                      value={form.formality}
                      onValueChange={(v) =>
                        update({ formality: v as BrandKitForm["formality"] })
                      }
                    >
                      <SelectTrigger className="h-11 min-h-11 rounded-lg text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="casual">Descontraído</SelectItem>
                        <SelectItem value="consultative">Consultivo</SelectItem>
                        <SelectItem value="formal">Formal</SelectItem>
                        <SelectItem value="technical">Técnico</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Extensão das Respostas</Label>
                    <Select
                      value={form.verbosity}
                      onValueChange={(v) =>
                        update({ verbosity: v as BrandKitForm["verbosity"] })
                      }
                    >
                      <SelectTrigger className="h-11 min-h-11 rounded-lg text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="concise">Concisa (2 a 4 frases)</SelectItem>
                        <SelectItem value="balanced">Equilibrada</SelectItem>
                        <SelectItem value="detailed">Detalhada</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </SectionCard>

            <SectionCard title="Tom de Voz, Vocabulário & Pilares" icon={Layers}>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Resumo do Tom de Voz</Label>
                  <Input
                    value={form.tone_of_voice}
                    onChange={(e) => update({ tone_of_voice: e.target.value })}
                    placeholder="Ex: Claro, consultivo, seguro e humano"
                    className="h-11 min-h-11 rounded-lg text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">
                    Palavras Recomendadas (separadas por vírgula)
                  </Label>
                  <Input
                    value={form.do_words_text}
                    onChange={(e) => update({ do_words_text: e.target.value })}
                    placeholder="Ex: atendimento dedicado, conforto, reserva confirmada"
                    className="h-11 min-h-11 rounded-lg text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">
                    Termos Proibidos (separados por vírgula)
                  </Label>
                  <Input
                    value={form.dont_words_text}
                    onChange={(e) => update({ dont_words_text: e.target.value })}
                    placeholder="Ex: barato demais, show de bola, desconto garantido"
                    className="h-11 min-h-11 rounded-lg text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">
                    Regras de Comunicação (1 por linha)
                  </Label>
                  <Textarea
                    value={form.tone_rules_text}
                    onChange={(e) => update({ tone_rules_text: e.target.value })}
                    rows={3}
                    placeholder="Sempre confirmar datas e número de passageiros antes de cotar."
                    className="text-xs rounded-lg resize-none"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">
                    Exemplos de Respostas Aprovadas (1 por linha)
                  </Label>
                  <Textarea
                    value={form.approved_examples_text}
                    onChange={(e) => update({ approved_examples_text: e.target.value })}
                    rows={3}
                    placeholder="Olá! Posso verificar as opções disponíveis para suas datas."
                    className="text-xs rounded-lg resize-none"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">
                    Pilares de Conteúdo (1 por linha)
                  </Label>
                  <Textarea
                    value={form.content_pillars_text}
                    onChange={(e) => update({ content_pillars_text: e.target.value })}
                    rows={2}
                    placeholder="Curadoria de destinos&#10;Transparência em políticas"
                    className="text-xs rounded-lg resize-none"
                  />
                </div>
              </div>
            </SectionCard>
          </div>
        )}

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
                    className={cn(
                      "w-full min-h-11 flex items-center justify-between p-3 rounded-lg border transition-colors text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      form.border_radius_scale === value
                        ? "border-primary/50 bg-primary/5 text-foreground"
                        : "border-border/40 hover:bg-muted/40 text-muted-foreground",
                    )}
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
                    className={cn(
                      "w-full min-h-11 text-left p-3 rounded-lg border transition-colors text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      form.shadow_style === value
                        ? "border-primary/50 bg-primary/5 text-foreground"
                        : "border-border/40 hover:bg-muted/40 text-muted-foreground",
                    )}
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
                    className={cn(
                      "w-full min-h-11 text-left p-3 rounded-lg border transition-colors text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      form.animation_style === value
                        ? "border-primary/50 bg-primary/5 text-foreground"
                        : "border-border/40 hover:bg-muted/40 text-muted-foreground",
                    )}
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
                    { value: "lucide", label: "Lucide", desc: "Limpo, moderno" },
                    { value: "phosphor", label: "Phosphor", desc: "Rico, múltiplos pesos" },
                    { value: "heroicons", label: "Heroicons", desc: "Padrão utilitário" },
                  ] as const
                ).map(({ value, label, desc }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update({ icon_set: value })}
                    className={cn(
                      "w-full min-h-11 flex items-center justify-between p-3 rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      form.icon_set === value
                        ? "border-primary/50 bg-primary/5"
                        : "border-border/40 hover:bg-muted/40",
                    )}
                  >
                    <span className="text-sm font-medium text-foreground">{label}</span>
                    <span className="text-xs text-muted-foreground">{desc}</span>
                  </button>
                ))}
              </div>
            </SectionCard>
          </div>
        )}

        {activeTab === "preview" && (
          <div className="space-y-6">
            <div className="bg-card border border-border/60 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                <Eye className="size-4 text-primary" />
                Preview do Design System
              </h3>

              <div className="bk-bg rounded-lg overflow-hidden min-h-80 p-8 space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {form.logo_url ? (
                      <img src={form.logo_url} alt="Logo" className="h-8 w-auto object-contain" />
                    ) : (
                      <div
                        className="size-8 rounded-lg flex items-center justify-center text-sm font-bold bg-primary text-primary-foreground"
                        // design-lint-ignore DL-05 reason:"Preview dinâmico de amostras de cores do Brand Kit" expiry:"2027-12-31"
                        style={{ backgroundColor: form.color_primary || undefined }}
                      >
                        {(store?.name || "M").slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <span
                      className="bk-heading text-lg font-bold"
                      style={{
                        fontFamily: `'${form.font_heading}', sans-serif`,
                        color: form.color_text_light || undefined,
                      }}
                    >
                      {store?.name || "Sua Marca"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewNotice("Prévia visual atualizada.")}
                    className="bk-btn-primary min-h-11 px-4 rounded-lg text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    // design-lint-ignore DL-05 reason:"Preview dinâmico de botão primário do Brand Kit" expiry:"2027-12-31"
                    style={{
                      backgroundColor: form.color_primary || undefined,
                    }}
                  >
                    CTA Principal
                  </button>
                  <span className="sr-only" aria-live="polite">
                    {previewNotice}
                  </span>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-mono opacity-80">
                    Arquétipo: {form.archetype || "Não definido"} · Tom: {form.tone_of_voice || "Não definido"}
                  </p>
                  <p
                    className="text-sm opacity-80 max-w-lg"
                    style={{
                      fontFamily: `'${form.font_body}', sans-serif`,
                      color: form.color_text_light || undefined,
                    }}
                  >
                    Prévia em tempo real das cores, tipografia e identidade verbal da empresa.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    form.color_primary,
                    form.color_secondary,
                    form.color_accent,
                    form.color_success,
                    form.color_warning,
                    form.color_danger,
                    ...form.custom_colors.map((c) => c.hex),
                  ]
                    .filter(Boolean)
                    .map((color, i) => (
                      <div
                        key={i}
                        className="size-8 rounded-full border-2 border-border"
                        // design-lint-ignore DL-05 reason:"Preview dinâmico de amostras de cores do Brand Kit" expiry:"2027-12-31"
                        style={{ backgroundColor: color }}
                        title={color}
                      />
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
