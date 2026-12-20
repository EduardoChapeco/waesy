import React, { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  Bot,
  Clock,
  Compass,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Globe,
  HelpCircle,
  ImagePlus,
  LayoutTemplate,
  Loader2,
  MapPin,
  MessageCircle,
  MousePointerClick,
  Palette,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Type,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { ImageUpload } from "@/components/ui/image-upload";
import { Label } from "@/components/ui/label";
import { MediaGalleryField } from "@/components/ui/media-gallery-field";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  buildDefaultWebPageConfig,
  buildWebPageUpsertPayload,
  resolveHeroSlotAspectPreset,
  type ProposalMediaItem,
  type ProposalWebPageBlock,
  type ProposalWebPageBlockType,
  type ProposalWebPageDTO,
} from "@/lib/tourism/proposal-normalization";
import {
  BRAND_COLOR_PRESETS,
  getContrastRatio,
  isValidHexColor,
} from "@/lib/tourism/proposal-theme-palettes";
import {
  COUNTDOWN_DISPLAY_FORMATS,
  COUNTDOWN_STYLE_PRESETS,
} from "@/lib/tourism/proposal-payment-calc";
import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  extractProposalKnowledgePdfText,
  getAgencyPromoBanners,
  getAgencyWebPageDefault,
  saveAgencyPromoBanners,
  saveAgencyWebPageDefault,
  type TravelProposalDTO,
  upsertProposalWebPage,
} from "@/services/travel-proposal.functions";
import { cn } from "@/lib/utils";

const COUNTDOWN_TIME_SLOTS = [
  ...Array.from({ length: 48 }, (_, i) => {
    const hh = String(Math.floor(i / 2)).padStart(2, "0");
    const mm = i % 2 === 0 ? "00" : "30";
    return `${hh}:${mm}`;
  }),
  "23:59",
];

function extractLocalDateTimeParts(iso?: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "23:59" };
  const base = new Date(iso);
  if (Number.isNaN(base.getTime())) return { date: "", time: "23:59" };
  const yyyy = base.getFullYear();
  const mm = String(base.getMonth() + 1).padStart(2, "0");
  const dd = String(base.getDate()).padStart(2, "0");
  const hh = String(base.getHours()).padStart(2, "0");
  const min = String(base.getMinutes()).padStart(2, "0");
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
}

function buildIsoFromLocalDateAndTime(dateStr: string, timeStr: string): string | null {
  if (!dateStr) return null;
  const safeTime = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : "23:59";
  const parsed = new Date(`${dateStr}T${safeTime}:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

const THEME_PRESET_OPTIONS: Array<{
  id: NonNullable<ProposalWebPageDTO["theme_preset"]>;
  label: string;
}> = [
  { id: "editorial", label: "Editorial" },
  { id: "modern", label: "Moderno" },
  { id: "boutique", label: "Boutique" },
  { id: "dark", label: "Noturno" },
];

const HERO_LAYOUT_OPTIONS: Array<{
  id: NonNullable<ProposalWebPageDTO["hero_layout"]>;
  label: string;
}> = [
  { id: "split", label: "Dividido" },
  { id: "gallery", label: "Galeria" },
  { id: "gallery_mosaic_3", label: "Mosaico 3 Fotos" },
  { id: "gallery_bento_4", label: "Bento Grid 4+" },
  { id: "immersive", label: "Banner Imersivo" },
  { id: "minimal", label: "Minimal" },
];

const CARD_SURFACE_STYLE_OPTIONS: Array<{
  id: NonNullable<ProposalWebPageDTO["card_surface_style"]>;
  label: string;
}> = [
  { id: "borderless", label: "Sem borda (Tonal)" },
  { id: "tinted_border", label: "Borda na cor do tema" },
  { id: "hairline", label: "Fio sutil" },
];

const BLOCK_TYPE_LABELS: Record<ProposalWebPageBlockType, string> = {
  hero: "Capa Hero",
  summary: "Resumo",
  hotels: "Hospedagens",
  flights: "Voos",
  flight_route_map: "Mapa Aéreo",
  cruises: "Cruzeiros Marítimos",
  transfers: "Traslados",
  bus_segments: "Transporte Rodoviário",
  tours: "Passeios",
  tickets: "Ingressos",
  insurances: "Seguro Viagem",
  car_rentals: "Locação de Carros",
  itinerary: "Roteiro",
  includes: "Inclusões",
  pricing: "Valores",
  conditions: "Condições",
  policies: "Políticas da Agência & Gerais",
  gallery: "Galeria",
  video: "Vídeo",
  custom_text: "Texto Livre",
  faq: "Perguntas (FAQ)",
  urgency_banner: "Faixa de Prazo",
  cta: "Chamada CTA",
  simulation_disclaimer: "Aviso de Simulação",
  related_packages: "Pacotes Relacionados",
  promo_banner: "Banner Promocional",
};

const CUSTOM_BLOCK_TYPES = new Set<ProposalWebPageBlockType>([
  "gallery",
  "video",
  "custom_text",
  "faq",
  "urgency_banner",
  "flight_route_map",
  "cta",
  "simulation_disclaimer",
  "related_packages",
  "promo_banner",
  "policies",
]);

function hydrateConfig(proposal: TravelProposalDTO): ProposalWebPageDTO {
  const base = buildDefaultWebPageConfig(proposal);
  const existing = proposal.web_page;
  const defaultWa = proposal.agent_whatsapp || proposal.agency_whatsapp || base.whatsapp_phone || "";
  if (!existing) {
    return {
      ...base,
      whatsapp_phone: defaultWa || null,
    };
  }
  const mergedPolicies = {
    ...(proposal.agency_default_policies || {}),
    ...(base.policies_config || {}),
    ...(existing.policies_config || {}),
  };
  return {
    ...base,
    ...existing,
    whatsapp_phone: existing.whatsapp_phone || defaultWa || null,
    policies_config: Object.keys(mergedPolicies).length > 0 ? mergedPolicies : existing.policies_config,
    hero_media:
      Array.isArray(existing.hero_media) && existing.hero_media.length > 0
        ? existing.hero_media
        : base.hero_media,
    blocks:
      Array.isArray(existing.blocks) && existing.blocks.length > 0
        ? [...existing.blocks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        : base.blocks,
  };
}

export interface ProposalWebPageBuilderProps {
  proposal: TravelProposalDTO;
  onChange: (patch: Partial<TravelProposalDTO>) => void;
  onSaved?: (
    webPage: ProposalWebPageDTO,
    meta?: {
      proposalStatus?: TravelProposalDTO["status"];
      validUntil?: string | null;
      snapshotHash?: string | null;
    },
  ) => void;
  onSaveOverride?: (webPage: ProposalWebPageDTO) => Promise<void>;
}

function formatWebPageSaveError(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (!raw) return "Erro ao salvar página web";
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const first = parsed[0] as { path?: Array<string | number>; message?: string; maximum?: number };
      const field = Array.isArray(first.path) ? String(first.path[first.path.length - 1] || "") : "";
      if (field === "seo_description" && first.maximum) {
        return `Descrição SEO excede o limite de ${first.maximum} caracteres. Reduza o texto e tente salvar novamente.`;
      }
      if (field && first.message) {
        return `Campo "${field}" inválido: ${first.message}`;
      }
    }
  } catch {
    // Segue para retorno textual padrão
  }
  return raw;
}

/**
 * Editor visual completo de Página Web Editorial da proposta.
 * Permite customizar tema, capa hero (múltiplas fotos e vídeos sem travar recorte),
 * ordenar/alternar visibilidade dos blocos nativos e inserir galerias, vídeos, textos e CTAs customizados.
 */
export function ProposalWebPageBuilder({
  proposal,
  onChange,
  onSaved,
  onSaveOverride,
}: ProposalWebPageBuilderProps) {
  const [config, setConfig] = useState<ProposalWebPageDTO>(() => hydrateConfig(proposal));
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingAgencyDefault, setIsSavingAgencyDefault] = useState(false);
  const [isLoadingAgencyDefault, setIsLoadingAgencyDefault] = useState(false);
  const [isSavingCentralBanner, setIsSavingCentralBanner] = useState(false);
  const [customBadgeDraft, setCustomBadgeDraft] = useState("");
  const [newSealTitle, setNewSealTitle] = useState("");
  const [newSealSubtitle, setNewSealSubtitle] = useState("");
  const [newSealImageUrl, setNewSealImageUrl] = useState("");

  useEffect(() => {
    setConfig(hydrateConfig(proposal));
  }, [proposal.id]);

  // Mantém campos compartilhados da aba Geral sincronizados em tempo real quando editados fora da aba Web
  useEffect(() => {
    setConfig((prev) => {
      const nextWa = proposal.agent_whatsapp || proposal.agency_whatsapp || "";
      const shouldPatchWa = !prev.whatsapp_phone && Boolean(nextWa);
      const nextHeadline = proposal.web_page?.headline;
      const nextSub = proposal.web_page?.subheadline;
      const nextHero = proposal.web_page?.hero_media;
      if (
        !shouldPatchWa &&
        nextHeadline === prev.headline &&
        nextSub === prev.subheadline &&
        nextHero === prev.hero_media
      ) {
        return prev;
      }
      return {
        ...prev,
        ...(nextHeadline !== undefined ? { headline: nextHeadline } : {}),
        ...(nextSub !== undefined ? { subheadline: nextSub } : {}),
        ...(Array.isArray(nextHero) && nextHero.length > 0 ? { hero_media: nextHero } : {}),
        ...(shouldPatchWa ? { whatsapp_phone: nextWa } : {}),
      };
    });
  }, [
    proposal.web_page?.headline,
    proposal.web_page?.subheadline,
    proposal.web_page?.hero_media,
    proposal.agent_whatsapp,
    proposal.agency_whatsapp,
  ]);

  const commitConfig = (next: ProposalWebPageDTO) => {
    const normalizedBlocks = [...(next.blocks || [])]
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((blk, idx) => ({ ...blk, order: idx }));
    const finalConfig: ProposalWebPageDTO = {
      ...next,
      blocks: normalizedBlocks,
    };
    setConfig(finalConfig);
    onChange({ web_page: finalConfig });
  };

  const updateHeroMedia = (nextMedia: ProposalMediaItem[]) => {
    const nextBlocks = (config.blocks || []).map((blk) =>
      blk.type === "hero" ? { ...blk, media: nextMedia } : blk,
    );
    commitConfig({
      ...config,
      hero_media: nextMedia,
      blocks: nextBlocks,
    });
  };

  const updateBlock = (blockId: string, patch: Partial<ProposalWebPageBlock>) => {
    const nextBlocks = (config.blocks || []).map((blk) =>
      blk.id === blockId ? { ...blk, ...patch } : blk,
    );
    commitConfig({ ...config, blocks: nextBlocks });
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    const list = [...(config.blocks || [])];
    if (target < 0 || target >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(target, 0, moved);
    commitConfig({
      ...config,
      blocks: list.map((blk, i) => ({ ...blk, order: i })),
    });
  };

  const addCustomBlock = (
    type:
      | "gallery"
      | "video"
      | "custom_text"
      | "policies"
      | "cta"
      | "faq"
      | "urgency_banner"
      | "flight_route_map"
      | "simulation_disclaimer"
      | "related_packages"
      | "promo_banner",
  ) => {
    const id = `blk-${type}-${Date.now()}`;
    const defaultTitles: Record<typeof type, string> = {
      gallery: "Galeria do Destino",
      video: "Vídeo de Apresentação",
      custom_text: "Informações Especiais",
      policies: "Políticas e Regras",
      faq: "Dúvidas Frequentes",
      urgency_banner: "Prazo de Condição Especial",
      flight_route_map: "Mapa da Rota Aérea",
      cta: "Reserve Sua Viagem",
      simulation_disclaimer: "Aviso Legal de Simulação",
      related_packages: "Você Também Pode Gostar",
      promo_banner: "Campanha Especial",
    };
    const nextBlock: ProposalWebPageBlock = {
      id,
      type,
      title: defaultTitles[type],
      subtitle: type === "cta" ? "Fale agora com seu consultor." : undefined,
      body: type === "custom_text" || type === "urgency_banner" ? "" : undefined,
      visible: true,
      order: (config.blocks || []).length,
      media: type === "gallery" || type === "video" ? [] : undefined,
      faqItems: type === "faq" ? [{ question: "", answer: "" }] : undefined,
      ctaLabel: type === "cta" ? config.cta_label || "Aprovar Proposta" : undefined,
    };
    commitConfig({
      ...config,
      blocks: [...(config.blocks || []), nextBlock],
    });
  };

  const removeCustomBlock = (blockId: string) => {
    commitConfig({
      ...config,
      blocks: (config.blocks || [])
        .filter((b) => b.id !== blockId)
        .map((b, idx) => ({ ...b, order: idx })),
    });
  };

  const handleResetDefault = () => {
    const fresh = buildDefaultWebPageConfig(proposal);
    commitConfig(fresh);
    toast.success("Estrutura padrão restaurada");
  };

  const handleSaveAgencyDefault = async () => {
    setIsSavingAgencyDefault(true);
    try {
      await saveAgencyWebPageDefault({
        data: {
          theme_preset: config.theme_preset,
          card_surface_style: config.card_surface_style,
          accent_color: config.accent_color || null,
          hero_layout: config.hero_layout,
          cta_label: config.cta_label || "Aprovar Proposta",
          countdown_config: config.countdown_config || null,
          availability_config: config.availability_config || null,
          payment_display_config: config.payment_display_config || null,
          trust_badges_config: config.trust_badges_config || null,
          show_flight_route_map: config.show_flight_route_map !== false,
          sticky_card_enabled: config.sticky_card_enabled !== false,
          ai_advisor_enabled: config.ai_advisor_enabled !== false,
          ai_advisor_prompt: config.ai_advisor_prompt || null,
          whatsapp_button_enabled: config.whatsapp_button_enabled !== false,
          whatsapp_phone: config.whatsapp_phone || null,
          show_simulation_disclaimer: config.show_simulation_disclaimer !== false,
          simulation_disclaimer_text: config.simulation_disclaimer_text || null,
          promo_banner_url: config.promo_banner_url || null,
          promo_banner_link: config.promo_banner_link || null,
          promo_banner_layout: config.promo_banner_layout || "card_split",
          promo_banner_title: config.promo_banner_title || null,
          promo_banner_subtitle: config.promo_banner_subtitle || null,
          promo_banner_cta_label: config.promo_banner_cta_label || null,
          promo_banner_badge: config.promo_banner_badge || null,
          show_agency_promo_banners: config.show_agency_promo_banners !== false,
          policies_config: config.policies_config || null,
        },
      });
      toast.success("Estilo padrão da agência salvo! Novas propostas já usarão este padrão.");
    } catch (err) {
      toast.error(formatWebPageSaveError(err));
    } finally {
      setIsSavingAgencyDefault(false);
    }
  };

  const handleApplyAgencyDefault = async () => {
    setIsLoadingAgencyDefault(true);
    try {
      const res = await getAgencyWebPageDefault();
      if (!res?.defaultStyle) {
        toast.info("Nenhum estilo padrão salvo pela agência ainda.");
        return;
      }
      commitConfig({
        ...config,
        ...res.defaultStyle,
        policies_config: res.defaultStyle.policies_config || config.policies_config,
      });
      toast.success("Padrão da agência aplicado nesta proposta!");
    } catch (err) {
      toast.error(formatWebPageSaveError(err));
    } finally {
      setIsLoadingAgencyDefault(false);
    }
  };

  const handlePersist = async () => {
    if (onSaveOverride) {
      setIsSaving(true);
      try {
        await onSaveOverride(config);
        onChange({ web_page: config });
        onSaved?.(config);
        toast.success("Página web salva!");
      } catch (err) {
        toast.error(formatWebPageSaveError(err));
      } finally {
        setIsSaving(false);
      }
      return;
    }
    if (!proposal.id) {
      toast.info("Salve a proposta primeiro para persistir a página web.");
      return;
    }

    const shouldPublishProposal = config.is_published !== false;
    setIsSaving(true);
    try {
      const res = await upsertProposalWebPage({
        data: buildWebPageUpsertPayload(proposal.id, config, shouldPublishProposal),
      });
      if (res?.webPage) {
        setConfig(res.webPage);
        if (onSaved) {
          onSaved(res.webPage, {
            proposalStatus: res.proposalStatus,
            validUntil: res.validUntil,
            snapshotHash: res.snapshotHash,
          });
        } else {
          onChange({
            web_page: res.webPage,
            ...(res.proposalStatus ? { status: res.proposalStatus } : {}),
            ...(res.validUntil !== undefined ? { valid_until: res.validUntil } : {}),
            ...(res.snapshotHash !== undefined ? { snapshot_hash: res.snapshotHash } : {}),
          });
        }
      }
      toast.success(
        shouldPublishProposal && res?.proposalStatus === "sent"
          ? "Página web salva e publicada para o cliente!"
          : "Página web salva!",
      );
    } catch (err) {
      toast.error(formatWebPageSaveError(err));
    } finally {
      setIsSaving(false);
    }
  };

  const hasMultipleOptions = Array.isArray(proposal.options) && proposal.options.length > 1;
  const publicPageHref = proposal.public_token ? `/proposta/${proposal.public_token}` : null;

  return (
    <div className="space-y-4">
      {/* Cabeçalho e Ação Primária de Gravação */}
      <div className="p-3 rounded-xl border border-border bg-muted/30 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
              <Globe className="size-4 text-primary shrink-0" />
              <span>Página Web Editorial</span>
            </h4>
            <p className="text-xs text-muted-foreground">
              Blocos visuais, vídeos e galerias interativas
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Label htmlFor="web-page-published-switch" className="text-xs font-medium cursor-pointer">
              Publicada
            </Label>
            <Switch
              id="web-page-published-switch"
              checked={config.is_published !== false}
              onCheckedChange={(checked) =>
                commitConfig({ ...config, is_published: checked })
              }
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            disabled={isSaving}
            onClick={handlePersist}
            className="flex-1 h-11 min-h-11 gap-2 font-bold text-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isSaving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Save className="size-4" />}
            <span>
              {isSaving
                ? "Salvando..."
                : config.is_published !== false
                  ? "Salvar e Publicar"
                  : "Salvar Rascunho"}
            </span>
          </Button>
          {publicPageHref && (
            <Button
              asChild
              type="button"
              variant="outline"
              className="h-11 min-h-11 px-3 gap-2 text-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <a href={publicPageHref} target="_blank" rel="noreferrer">
                <ExternalLink className="size-4" />
                <span>Abrir</span>
              </a>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={handleResetDefault}
            aria-label="Restaurar blocos padrão"
            className="h-11 min-h-11 px-3 gap-2 text-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RotateCcw className="size-4" />
            <span>Restaurar</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            disabled={isSavingAgencyDefault}
            onClick={handleSaveAgencyDefault}
            className="h-11 min-h-11 px-3 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isSavingAgencyDefault ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <BookmarkCheck className="size-4 text-primary" />
            )}
            <span>Salvar como Padrão da Agência</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isLoadingAgencyDefault}
            onClick={handleApplyAgencyDefault}
            className="h-11 min-h-11 px-3 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isLoadingAgencyDefault ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Download className="size-4" />
            )}
            <span>Aplicar Padrão da Agência</span>
          </Button>
        </div>
      </div>

      {/* Tema, Cor de Destaque WCAG e Layout da Capa */}
      <div className="p-3 rounded-xl border border-border bg-card space-y-3">
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
            <Palette className="size-4 text-primary" />
            <span>Estilo Visual</span>
          </Label>
          <div className="grid grid-cols-2 gap-2">
            {THEME_PRESET_OPTIONS.map((preset) => {
              const active = (config.theme_preset || "editorial") === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  variant={active ? "default" : "outline"}
                  onClick={() => commitConfig({ ...config, theme_preset: preset.id })}
                  className="h-11 min-h-11 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {preset.label}
                </Button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-border">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="web-accent-color" className="text-xs font-semibold text-foreground">
              Cor de Destaque (WCAG AA)
            </Label>
            {config.accent_color && isValidHexColor(config.accent_color) && (
              <span className="text-xs font-mono text-muted-foreground">
                Contraste{" "}
                {getContrastRatio(
                  config.accent_color,
                  config.theme_preset === "dark" ? TOKEN_HEX.neutral950 : TOKEN_HEX.white,
                ).toFixed(1)}
                :1
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {BRAND_COLOR_PRESETS.slice(0, 6).map((preset) => {
              const isSelected =
                (config.accent_color || "").toUpperCase() === preset.value.toUpperCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-label={`Selecionar cor ${preset.label}`}
                  onClick={() => commitConfig({ ...config, accent_color: preset.value })}
                  className={cn(
                    "size-11 rounded-full border p-1 cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected ? "border-foreground ring-2 ring-primary" : "border-border",
                  )}
                  title={preset.label}
                >
                  <svg viewBox="0 0 24 24" className="size-full rounded-full" aria-hidden="true">
                    <circle cx="12" cy="12" r="12" fill={preset.value} />
                  </svg>
                </button>
              );
            })}
            <Input
              id="web-accent-color"
              type="color"
              value={isValidHexColor(config.accent_color) ? config.accent_color : BRAND_COLOR_PRESETS[0].value}
              onChange={(e) => commitConfig({ ...config, accent_color: e.target.value })}
              className="h-11 w-14 p-1 cursor-pointer"
              aria-label="Cor personalizada da página web"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-border">
          <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
            <LayoutTemplate className="size-4 text-primary" />
            <span>Disposição da Capa</span>
          </Label>
          <div className="grid grid-cols-2 gap-2">
            {HERO_LAYOUT_OPTIONS.map((lay) => {
              const active = (config.hero_layout || "split") === lay.id;
              return (
                <Button
                  key={lay.id}
                  type="button"
                  variant={active ? "default" : "outline"}
                  onClick={() => commitConfig({ ...config, hero_layout: lay.id })}
                  className="h-11 min-h-11 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {lay.label}
                </Button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-border">
          <Label className="text-xs font-semibold text-foreground">
            Superfície e Bordas dos Cards
          </Label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {CARD_SURFACE_STYLE_OPTIONS.map((opt) => {
              const currentSurface =
                config.card_surface_style ||
                (config.theme_preset === "dark" ? "tinted_border" : "borderless");
              const active = currentSurface === opt.id;
              return (
                <Button
                  key={opt.id}
                  type="button"
                  variant={active ? "default" : "outline"}
                  onClick={() => commitConfig({ ...config, card_surface_style: opt.id })}
                  className="h-11 min-h-11 px-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {opt.label}
                </Button>
              );
            })}
          </div>
        </div>

        {hasMultipleOptions && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
            <div>
              <Label htmlFor="web-show-option-tabs" className="text-xs font-semibold cursor-pointer">
                Abas de Opções no Topo
              </Label>
              <p className="text-xs text-muted-foreground">
                Alternar entre os pacotes vinculados
              </p>
            </div>
            <Switch
              id="web-show-option-tabs"
              checked={Boolean(config.show_option_tabs)}
              onCheckedChange={(checked) =>
                commitConfig({ ...config, show_option_tabs: checked })
              }
            />
          </div>
        )}
      </div>

      {/* Textos de Destaque e CTA */}
      <div className="p-3 rounded-xl border border-border bg-card space-y-3">
        <div className="space-y-1">
          <Label htmlFor="web-headline" className="text-xs font-semibold">
            Título Principal da Página
          </Label>
          <Input
            id="web-headline"
            value={config.headline || ""}
            onChange={(e) => commitConfig({ ...config, headline: e.target.value })}
            placeholder={proposal.title || "Ex: Roteiro Exclusivo para Jericoacoara"}
            className="h-11 text-xs"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="web-subheadline" className="text-xs font-semibold">
            Subtítulo / Chamada
          </Label>
          <Textarea
            id="web-subheadline"
            rows={2}
            value={config.subheadline || ""}
            onChange={(e) => commitConfig({ ...config, subheadline: e.target.value })}
            placeholder="Resumo convidativo da viagem"
            className="text-xs"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="web-cta-label" className="text-xs font-semibold">
            Texto do Botão Principal
          </Label>
          <Input
            id="web-cta-label"
            value={config.cta_label || ""}
            onChange={(e) => commitConfig({ ...config, cta_label: e.target.value })}
            placeholder="Aprovar Proposta"
            className="h-11 text-xs"
          />
        </div>
      </div>

      {/* Galeria Hero com Fotos + Vídeos */}
      <div className="p-3 rounded-xl border border-border bg-card space-y-2">
        <MediaGalleryField
          label="Mídias da Capa Hero"
          items={config.hero_media || []}
          onChange={updateHeroMedia}
          allowVideos={true}
          defaultAspectPreset="16:9"
          slotAspectResolver={(idx) => resolveHeroSlotAspectPreset(config.hero_layout, idx)}
          maxItems={20}
        />
      </div>

      {/* Controles Comerciais: Mapa Aéreo, Prazo Regressivo, Vagas, Pagamento & Selos */}
      <div className="p-3 rounded-xl border border-border bg-card space-y-4">
        <Label className="text-xs font-bold uppercase tracking-wider text-foreground block">
          Conversão, Condições & Garantia
        </Label>

        {/* Mapa Aereo */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <Label htmlFor="web-flight-map-switch" className="text-xs font-semibold cursor-pointer flex items-center gap-2">
              <MapPin className="size-4 text-primary" />
              <span>Mapa Interativo de Rota Aérea</span>
            </Label>
            <p className="text-xs text-muted-foreground">Exibe conexões e trajetos geodésicos</p>
          </div>
          <Switch
            id="web-flight-map-switch"
            checked={config.show_flight_route_map !== false}
            onCheckedChange={(checked) => commitConfig({ ...config, show_flight_route_map: checked })}
          />
        </div>

        {/* Cronometro regressivo real */}
        <div className="space-y-2 pt-2 border-t border-border">
          <div className="flex items-center justify-between gap-2">
            <div>
              <Label htmlFor="web-countdown-switch" className="text-xs font-semibold cursor-pointer flex items-center gap-2">
                <Clock className="size-4 text-primary" />
                <span>Cronômetro de Validade Real</span>
              </Label>
              <p className="text-xs text-muted-foreground">Baseado na validade da proposta ou data limite</p>
            </div>
            <Switch
              id="web-countdown-switch"
              checked={Boolean(config.countdown_config?.enabled)}
              onCheckedChange={(checked) =>
                commitConfig({
                  ...config,
                  countdown_config: {
                    mode: "proposal_valid_until",
                    ...(config.countdown_config || {}),
                    enabled: checked,
                  },
                })
              }
            />
          </div>
          {config.countdown_config?.enabled && (
            <div className="grid grid-cols-1 gap-2">
              <select
                aria-label="Modo do cronômetro"
                value={config.countdown_config.mode || "proposal_valid_until"}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    countdown_config: {
                      ...config.countdown_config!,
                      mode: e.target.value === "custom" ? "custom" : "proposal_valid_until",
                    },
                  })
                }
                className="h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground"
              >
                <option value="proposal_valid_until">Usar validade oficial da proposta</option>
                <option value="custom">Definir data limite customizada</option>
              </select>
              {config.countdown_config.mode === "custom" && (() => {
                const { date: localDate, time: localTime } = extractLocalDateTimeParts(
                  config.countdown_config.custom_ends_at,
                );
                const timeOptions =
                  localTime && !COUNTDOWN_TIME_SLOTS.includes(localTime)
                    ? [localTime, ...COUNTDOWN_TIME_SLOTS]
                    : COUNTDOWN_TIME_SLOTS;
                const applyRelativePreset = (targetDate: Date) => {
                  commitConfig({
                    ...config,
                    countdown_config: {
                      ...config.countdown_config!,
                      custom_ends_at: targetDate.toISOString(),
                    },
                  });
                };
                return (
                  <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label htmlFor="countdown-custom-date" className="text-2xs text-muted-foreground">
                          Data Limite
                        </Label>
                        <Input
                          id="countdown-custom-date"
                          type="date"
                          value={localDate}
                          onChange={(e) => {
                            const nextIso = buildIsoFromLocalDateAndTime(e.target.value, localTime);
                            commitConfig({
                              ...config,
                              countdown_config: {
                                ...config.countdown_config!,
                                custom_ends_at: nextIso,
                              },
                            });
                          }}
                          className="h-11 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="countdown-custom-time" className="text-2xs text-muted-foreground">
                          Horário Limite
                        </Label>
                        <select
                          id="countdown-custom-time"
                          aria-label="Horário limite do cronômetro"
                          value={localTime}
                          onChange={(e) => {
                            const baseDate =
                              localDate || extractLocalDateTimeParts(new Date().toISOString()).date;
                            const nextIso = buildIsoFromLocalDateAndTime(baseDate, e.target.value);
                            commitConfig({
                              ...config,
                              countdown_config: {
                                ...config.countdown_config!,
                                custom_ends_at: nextIso,
                              },
                            });
                          }}
                          className="w-full h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {timeOptions.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className="text-2xs text-muted-foreground block">Atalhos rápidos</span>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { label: "+2h", fn: () => new Date(Date.now() + 2 * 3600 * 1000) },
                          { label: "+6h", fn: () => new Date(Date.now() + 6 * 3600 * 1000) },
                          {
                            label: "Hoje 23:59",
                            fn: () => {
                              const d = new Date();
                              d.setHours(23, 59, 0, 0);
                              return d;
                            },
                          },
                          { label: "+24h", fn: () => new Date(Date.now() + 24 * 3600 * 1000) },
                          { label: "+48h", fn: () => new Date(Date.now() + 48 * 3600 * 1000) },
                          { label: "+7 dias", fn: () => new Date(Date.now() + 7 * 24 * 3600 * 1000) },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => applyRelativePreset(preset.fn())}
                            className="h-11 min-h-11 px-3 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:bg-muted/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="countdown-style-preset" className="text-2xs font-semibold text-muted-foreground">
                    Estilo Visual ({COUNTDOWN_STYLE_PRESETS.length} opções)
                  </Label>
                  <select
                    id="countdown-style-preset"
                    aria-label="Estilo visual do cronômetro"
                    value={config.countdown_config.style_preset || "amber_urgency"}
                    onChange={(e) =>
                      commitConfig({
                        ...config,
                        countdown_config: {
                          ...config.countdown_config!,
                          style_preset: e.target.value,
                          bg_color: null,
                          text_color: null,
                        },
                      })
                    }
                    className="w-full h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {(
                      [
                        "Urgência & Conversão",
                        "Luxo & Editorial",
                        "Minimalista & Vidro",
                        "Escuro & Placar",
                      ] as const
                    ).map((grp) => (
                      <optgroup key={grp} label={grp}>
                        {COUNTDOWN_STYLE_PRESETS.filter((p) => p.group === grp).map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="countdown-display-format" className="text-2xs font-semibold text-muted-foreground">
                    Formato / Layout
                  </Label>
                  <select
                    id="countdown-display-format"
                    aria-label="Formato de exibição do cronômetro"
                    value={config.countdown_config.display_format || "standard"}
                    onChange={(e) =>
                      commitConfig({
                        ...config,
                        countdown_config: {
                          ...config.countdown_config!,
                          display_format: e.target.value as NonNullable<
                            ProposalWebPageDTO["countdown_config"]
                          >["display_format"],
                        },
                      })
                    }
                    className="w-full h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {COUNTDOWN_DISPLAY_FORMATS.map((fmt) => (
                      <option key={fmt.id} value={fmt.id}>
                        {fmt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <Input
                value={config.countdown_config.label || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    countdown_config: { ...config.countdown_config!, label: e.target.value },
                  })
                }
                placeholder="Título do timer/popup (Ex: Tarifa válida por)"
                className="h-11 text-xs"
              />
              <Input
                value={config.countdown_config.subtitle || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    countdown_config: { ...config.countdown_config!, subtitle: e.target.value },
                  })
                }
                placeholder="Subtítulo ou mensagem adicional (opcional)"
                className="h-11 text-xs"
              />
              <div className="space-y-1">
                <Label className="text-2xs font-semibold text-muted-foreground">Posição / Formato do Timer</Label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: "inside_price_card", label: "Card de Preço" },
                    { id: "top_header_bar", label: "Barra no Topo" },
                    { id: "floating_corner", label: "Canto Fixo" },
                    { id: "modal_popup", label: "Popup / Modal" },
                    { id: "inline_badge", label: "Badge / Selo" },
                  ].map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() =>
                        commitConfig({
                          ...config,
                          countdown_config: {
                            ...config.countdown_config!,
                            placement: pos.id as any,
                          },
                        })
                      }
                      className={cn(
                        "px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        (config.countdown_config?.placement || "inside_price_card") === pos.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-card text-foreground",
                      )}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>
              {config.countdown_config.placement === "floating_corner" && (
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "bottom_left", label: "Canto Inferior Esquerdo" },
                    { id: "bottom_right", label: "Canto Inferior Direito" },
                  ].map((cPos) => (
                    <button
                      key={cPos.id}
                      type="button"
                      onClick={() =>
                        commitConfig({
                          ...config,
                          countdown_config: {
                            ...config.countdown_config!,
                            corner_position: cPos.id as "bottom_left" | "bottom_right",
                          },
                        })
                      }
                      className={cn(
                        "px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        (config.countdown_config?.corner_position || "bottom_left") === cPos.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-card text-foreground",
                      )}
                    >
                      {cPos.label}
                    </button>
                  ))}
                </div>
              )}
              {config.countdown_config.placement === "modal_popup" && (
                <label className="flex items-center gap-2 text-xs cursor-pointer min-h-11">
                  <input
                    type="checkbox"
                    checked={Boolean(config.countdown_config.auto_open_modal)}
                    onChange={(e) =>
                      commitConfig({
                        ...config,
                        countdown_config: {
                          ...config.countdown_config!,
                          auto_open_modal: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>Abrir Popup automaticamente ao acessar a proposta</span>
                </label>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-2xs text-muted-foreground">Cor de Fundo</Label>
                  <Input
                    value={config.countdown_config.bg_color || ""}
                    onChange={(e) =>
                      commitConfig({
                        ...config,
                        countdown_config: { ...config.countdown_config!, bg_color: e.target.value },
                      })
                    }
                    placeholder="Ex: var(--primary)"
                    className="h-11 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-2xs text-muted-foreground">Cor do Texto</Label>
                  <Input
                    value={config.countdown_config.text_color || ""}
                    onChange={(e) =>
                      commitConfig({
                        ...config,
                        countdown_config: { ...config.countdown_config!, text_color: e.target.value },
                      })
                    }
                    placeholder="Ex: var(--primary-foreground)"
                    className="h-11 text-xs font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  value={config.countdown_config.image_url || ""}
                  onChange={(e) =>
                    commitConfig({
                      ...config,
                      countdown_config: { ...config.countdown_config!, image_url: e.target.value },
                    })
                  }
                  placeholder="URL de imagem do banner/popup (opcional)"
                  className="h-11 text-xs"
                />
                <Input
                  value={config.countdown_config.cta_label || ""}
                  onChange={(e) =>
                    commitConfig({
                      ...config,
                      countdown_config: { ...config.countdown_config!, cta_label: e.target.value },
                    })
                  }
                  placeholder="Texto do botão CTA (Ex: Garantir Vaga)"
                  className="h-11 text-xs"
                />
              </div>
            </div>
          )}
        </div>

        {/* Vagas Restantes Reais */}
        <div className="space-y-2 pt-2 border-t border-border">
          <div className="flex items-center justify-between gap-2">
            <div>
              <Label htmlFor="web-spots-switch" className="text-xs font-semibold cursor-pointer flex items-center gap-2">
                <Users className="size-4 text-primary" />
                <span>Selo de Vagas Disponíveis</span>
              </Label>
              <p className="text-xs text-muted-foreground">Exibe quantidade real informada</p>
            </div>
            <Switch
              id="web-spots-switch"
              checked={Boolean(config.availability_config?.enabled)}
              onCheckedChange={(checked) =>
                commitConfig({
                  ...config,
                  availability_config: {
                    spots_remaining: 4,
                    ...(config.availability_config || {}),
                    enabled: checked,
                  },
                })
              }
            />
          </div>
          {config.availability_config?.enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                type="number"
                min={1}
                max={9999}
                value={config.availability_config.spots_remaining ?? ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    availability_config: {
                      ...config.availability_config!,
                      spots_remaining: Math.min(9999, Math.max(0, Math.round(Number(e.target.value) || 0))),
                    },
                  })
                }
                placeholder="Qtd vagas (ex: 4)"
                className="h-11 text-xs"
              />
              <Input
                value={config.availability_config.label || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    availability_config: { ...config.availability_config!, label: e.target.value },
                  })
                }
                placeholder="Texto opcional do selo"
                className="h-11 text-xs"
              />
            </div>
          )}
        </div>

        {/* Pagamentos & Simulador */}
        <div className="space-y-2 pt-2 border-t border-border">
          <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
            <CreditCard className="size-4 text-primary" />
            <span>Formas de Pagamento & Parcelamento</span>
          </Label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-2 text-xs cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={config.payment_display_config?.show_pix !== false}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    payment_display_config: {
                      ...(config.payment_display_config || {}),
                      show_pix: e.target.checked,
                    },
                  })
                }
              />
              <span>Exibir PIX</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={config.payment_display_config?.show_card !== false}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    payment_display_config: {
                      ...(config.payment_display_config || {}),
                      show_card: e.target.checked,
                    },
                  })
                }
              />
              <span>Exibir Cartão</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={Boolean(config.payment_display_config?.show_boleto)}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    payment_display_config: {
                      ...(config.payment_display_config || {}),
                      show_boleto: e.target.checked,
                    },
                  })
                }
              />
              <span>Exibir Boleto</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={Boolean(config.payment_display_config?.show_financing)}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    payment_display_config: {
                      ...(config.payment_display_config || {}),
                      show_financing: e.target.checked,
                    },
                  })
                }
              />
              <span>Financiamento</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Input
              type="number"
              min={0}
              max={100}
              value={config.payment_display_config?.pix_discount_percent ?? ""}
              onChange={(e) =>
                commitConfig({
                  ...config,
                  payment_display_config: {
                    ...(config.payment_display_config || {}),
                    pix_discount_percent: e.target.value
                      ? Math.min(100, Math.max(0, Number(e.target.value)))
                      : null,
                  },
                })
              }
              placeholder="% Desc. PIX (ex: 5)"
              className="h-11 text-xs"
            />
            <Input
              type="number"
              min={1}
              max={36}
              value={config.payment_display_config?.max_installments ?? ""}
              onChange={(e) =>
                commitConfig({
                  ...config,
                  payment_display_config: {
                    ...(config.payment_display_config || {}),
                    max_installments: e.target.value
                      ? Math.min(36, Math.max(1, Math.round(Number(e.target.value))))
                      : null,
                  },
                })
              }
              placeholder="Máx. parcelas cartão (ex: 10)"
              className="h-11 text-xs"
            />
          </div>

          {Boolean(config.payment_display_config?.show_boleto) && (
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="number"
                min={1}
                max={36}
                value={config.payment_display_config?.boleto_max_installments ?? ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    payment_display_config: {
                      ...(config.payment_display_config || {}),
                      boleto_max_installments: e.target.value
                        ? Math.min(36, Math.max(1, Math.round(Number(e.target.value))))
                        : null,
                    },
                  })
                }
                placeholder="Máx. parcelas boleto (ex: 10)"
                className="h-11 text-xs"
              />
              <Input
                type="number"
                min={1}
                max={90}
                value={config.payment_display_config?.boleto_due_days ?? ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    payment_display_config: {
                      ...(config.payment_display_config || {}),
                      boleto_due_days: e.target.value
                        ? Math.min(90, Math.max(1, Math.round(Number(e.target.value))))
                        : null,
                    },
                  })
                }
                placeholder="Venc. boleto (dias, opc.)"
                className="h-11 text-xs"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-2 text-xs cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={config.payment_display_config?.interest_free !== false}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    payment_display_config: {
                      ...(config.payment_display_config || {}),
                      interest_free: e.target.checked,
                    },
                  })
                }
              />
              <span>Sem juros</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={config.payment_display_config?.show_installment_simulator !== false}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    payment_display_config: {
                      ...(config.payment_display_config || {}),
                      show_installment_simulator: e.target.checked,
                    },
                  })
                }
              />
              <span>Simulador ativo</span>
            </label>
          </div>

          {/* Layout & Grid do Sticker de Precificação */}
          <div className="space-y-2 pt-2 border-t border-border/50">
            <Label className="text-2xs font-semibold text-muted-foreground block">
              Layout e Grid do Card de Preço (Sticker)
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="sticker-card-layout" className="text-2xs text-muted-foreground">
                  Estrutura do Card
                </Label>
                <select
                  id="sticker-card-layout"
                  aria-label="Estrutura do card de preço"
                  value={config.payment_display_config?.pricing_card_layout || "standard"}
                  onChange={(e) =>
                    commitConfig({
                      ...config,
                      payment_display_config: {
                        ...(config.payment_display_config || {}),
                        pricing_card_layout: e.target.value as
                          | "standard"
                          | "compact"
                          | "conversion_top_cta",
                      },
                    })
                  }
                  className="w-full h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="standard">Padrão Editorial</option>
                  <option value="conversion_top_cta">CTA no Topo (Estilo Marketplace)</option>
                  <option value="compact">Compacto</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sticker-methods-layout" className="text-2xs text-muted-foreground">
                  Grid Meios Aceitos
                </Label>
                <select
                  id="sticker-methods-layout"
                  aria-label="Grid dos meios aceitos"
                  value={config.payment_display_config?.payment_methods_layout || "auto_tetris"}
                  onChange={(e) =>
                    commitConfig({
                      ...config,
                      payment_display_config: {
                        ...(config.payment_display_config || {}),
                        payment_methods_layout: e.target.value as
                          | "auto_tetris"
                          | "stack"
                          | "grid_2",
                      },
                    })
                  }
                  className="w-full h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="auto_tetris">Inteligente (TetrisGrid)</option>
                  <option value="stack">Lista Vertical (1 coluna)</option>
                  <option value="grid_2">2 Colunas Fixas</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sticker-summary-layout" className="text-2xs text-muted-foreground">
                  Grid do Resumo
                </Label>
                <select
                  id="sticker-summary-layout"
                  aria-label="Grid do resumo de itens"
                  value={config.payment_display_config?.summary_grid_layout || "auto_tetris"}
                  onChange={(e) =>
                    commitConfig({
                      ...config,
                      payment_display_config: {
                        ...(config.payment_display_config || {}),
                        summary_grid_layout: e.target.value as
                          | "auto_tetris"
                          | "grid_2"
                          | "inline_pills",
                      },
                    })
                  }
                  className="w-full h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="auto_tetris">Inteligente (TetrisGrid)</option>
                  <option value="grid_2">2 Colunas Fixas</option>
                  <option value="inline_pills">Chips em Linha</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Engine Completa de Selos de Garantia & Reputação */}
        <div className="space-y-3 pt-2 border-t border-border">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <span>Selos e Garantias</span>
            </Label>
            <select
              aria-label="Layout dos selos de confiança"
              value={config.trust_badges_config?.badge_layout || "detailed_list"}
              onChange={(e) =>
                commitConfig({
                  ...config,
                  trust_badges_config: {
                    ...(config.trust_badges_config || {}),
                    badge_layout: e.target.value as
                      | "detailed_list"
                      | "grid_2"
                      | "pills"
                      | "cards",
                  },
                })
              }
              className="h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="detailed_list">Lista Detalhada (Estilo Marketplace)</option>
              <option value="cards">Cards com Descrição</option>
              <option value="grid_2">Grade 2 Colunas</option>
              <option value="pills">Pílulas Compactas</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
            {[
              { key: "agency_verified" as const, label: "Agência Verificada" },
              { key: "cadastur_badge" as const, label: "Registro Cadastur Ativo" },
              { key: "guaranteed_booking" as const, label: "Compra e Reserva Garantida" },
              { key: "digital_contract" as const, label: "Contrato Digital Oficial" },
              { key: "support_24h" as const, label: "Suporte 24h na Viagem" },
              { key: "free_rebooking" as const, label: "Assistência em Remarcações" },
              { key: "secure_payment" as const, label: "Pagamento Auditado" },
              { key: "baggage_protection" as const, label: "Orientação de Bagagem" },
              { key: "price_lock" as const, label: "Tarifa Travada na Emissão" },
              { key: "verified_suppliers" as const, label: "Fornecedores Homologados" },
            ].map((tb) => (
              <label key={tb.key} className="flex items-center gap-2 text-xs cursor-pointer min-h-11">
                <input
                  type="checkbox"
                  checked={Boolean(config.trust_badges_config?.[tb.key])}
                  onChange={(e) =>
                    commitConfig({
                      ...config,
                      trust_badges_config: {
                        ...(config.trust_badges_config || {}),
                        [tb.key]: e.target.checked,
                      },
                    })
                  }
                />
                <span>{tb.label}</span>
              </label>
            ))}
          </div>

          {/* Selos Textuais Customizados */}
          <div className="space-y-2 pt-2 border-t border-border/50">
            <Label className="text-2xs font-semibold text-muted-foreground block">
              Selos Personalizados em Texto
            </Label>
            <div className="flex gap-2">
              <Input
                value={customBadgeDraft}
                onChange={(e) => setCustomBadgeDraft(e.target.value)}
                placeholder="Ex: Parcelamento sem comprometer limite"
                className="h-11 text-xs flex-1"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const clean = customBadgeDraft.trim();
                  if (!clean) return;
                  const current = Array.isArray(config.trust_badges_config?.custom_items)
                    ? config.trust_badges_config.custom_items
                    : [];
                  commitConfig({
                    ...config,
                    trust_badges_config: {
                      ...(config.trust_badges_config || {}),
                      custom_items: [...current, clean].slice(0, 12),
                    },
                  });
                  setCustomBadgeDraft("");
                }}
                className="h-11 min-h-11 px-3 gap-1 text-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Adicionar</span>
              </Button>
            </div>
            {Array.isArray(config.trust_badges_config?.custom_items) &&
              config.trust_badges_config.custom_items.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {config.trust_badges_config.custom_items.map((item, idx) => (
                    <span
                      key={`${item}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-full bg-muted pl-3 pr-1 min-h-11 text-xs text-foreground"
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        aria-label={`Remover selo ${item}`}
                        onClick={() => {
                          const next = (config.trust_badges_config?.custom_items || []).filter(
                            (_, i) => i !== idx,
                          );
                          commitConfig({
                            ...config,
                            trust_badges_config: {
                              ...(config.trust_badges_config || {}),
                              custom_items: next,
                            },
                          });
                        }}
                        className="size-11 inline-flex items-center justify-center rounded-full hover:bg-background cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
          </div>

          {/* Upload de Selos Visuais Reais (Cadastur, ABAV, IATA, Prêmios) */}
          <div className="space-y-2 pt-2 border-t border-border/50">
            <Label className="text-2xs font-semibold text-muted-foreground block">
              Selos Visuais Oficiais (Upload de Imagem / PNG / Logo)
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                value={newSealTitle}
                onChange={(e) => setNewSealTitle(e.target.value)}
                placeholder="Título do selo (Ex: Cadastur)"
                className="h-11 text-xs"
              />
              <Input
                value={newSealSubtitle}
                onChange={(e) => setNewSealSubtitle(e.target.value)}
                placeholder="Subtítulo opcional (Ex: Certificado)"
                className="h-11 text-xs"
              />
            </div>
            <ImageUpload
              value={newSealImageUrl}
              onChange={(url) => setNewSealImageUrl(url)}
              bucket="cms-media"
              aspectPreset="free"
              label="Imagem do Selo"
            />
            <Button
              type="button"
              variant="outline"
              disabled={!newSealImageUrl.trim()}
              onClick={() => {
                if (!newSealImageUrl.trim()) return;
                const currentSeals = Array.isArray(config.trust_badges_config?.custom_seal_images)
                  ? config.trust_badges_config.custom_seal_images
                  : [];
                commitConfig({
                  ...config,
                  trust_badges_config: {
                    ...(config.trust_badges_config || {}),
                    custom_seal_images: [
                      ...currentSeals,
                      {
                        id: `seal-${Date.now()}`,
                        title: newSealTitle.trim() || "Selo Oficial",
                        subtitle: newSealSubtitle.trim() || null,
                        image_url: newSealImageUrl.trim(),
                      },
                    ].slice(0, 12),
                  },
                });
                setNewSealTitle("");
                setNewSealSubtitle("");
                setNewSealImageUrl("");
              }}
              className="w-full h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" />
              <span>Vincular Selo Visual à Proposta</span>
            </Button>

            {Array.isArray(config.trust_badges_config?.custom_seal_images) &&
              config.trust_badges_config.custom_seal_images.length > 0 && (
                <div className="space-y-2">
                  {config.trust_badges_config.custom_seal_images.map((seal) => (
                    <div
                      key={seal.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={seal.image_url}
                          alt={seal.title}
                          className="h-8 w-12 object-contain shrink-0 rounded bg-background"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">{seal.title}</p>
                          {seal.subtitle && (
                            <p className="text-2xs text-muted-foreground truncate">{seal.subtitle}</p>
                          )}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remover selo visual ${seal.title}`}
                        onClick={() => {
                          const nextSeals = (
                            config.trust_badges_config?.custom_seal_images || []
                          ).filter((s) => s.id !== seal.id);
                          commitConfig({
                            ...config,
                            trust_badges_config: {
                              ...(config.trust_badges_config || {}),
                              custom_seal_images: nextSeals,
                            },
                          });
                        }}
                        className="h-11 min-h-11 px-2 text-destructive cursor-pointer"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
          </div>

          {/* Card de Reputação da Agência (Estilo Mercado Livre) */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/50 min-h-11">
            <div>
              <Label htmlFor="agency-reputation-switch" className="text-xs font-semibold cursor-pointer">
                Card Oficial de Reputação da Agência
              </Label>
              <p className="text-2xs text-muted-foreground">
                Exibe logo, selo verificado e 3 destaques no rodapé do card de preço
              </p>
            </div>
            <Switch
              id="agency-reputation-switch"
              checked={Boolean(config.trust_badges_config?.show_agency_reputation_card)}
              onCheckedChange={(checked) =>
                commitConfig({
                  ...config,
                  trust_badges_config: {
                    ...(config.trust_badges_config || {}),
                    show_agency_reputation_card: checked,
                  },
                })
              }
            />
          </div>
          {config.trust_badges_config?.show_agency_reputation_card && (
            <Input
              value={(config.trust_badges_config.agency_reputation_highlights || []).join(", ")}
              onChange={(e) =>
                commitConfig({
                  ...config,
                  trust_badges_config: {
                    ...(config.trust_badges_config || {}),
                    agency_reputation_highlights: e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .slice(0, 3),
                  },
                })
              }
              placeholder="3 destaques separados por vírgula (Ex: Atendimento Humano, Emissão Auditada, Suporte 24h)"
              className="h-11 text-xs"
            />
          )}
        </div>

        {/* Experiência de Reserva & Interações */}
        <div className="space-y-3 pt-3 border-t border-border">
          <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
            <LayoutTemplate className="size-4 text-primary" />
            <span>Experiência de Reserva & Interações</span>
          </Label>

          <div className="flex items-center justify-between gap-2 min-h-11">
            <div>
              <Label htmlFor="sticky-card-switch" className="text-xs font-semibold cursor-pointer">
                Card de Reserva Acompanha Scroll (Sticky Sidebar)
              </Label>
              <p className="text-xs text-muted-foreground">Fixa o painel de preço e CTA no desktop conforme o usuário rola a proposta</p>
            </div>
            <Switch
              id="sticky-card-switch"
              checked={config.sticky_card_enabled !== false}
              onCheckedChange={(checked) => commitConfig({ ...config, sticky_card_enabled: checked })}
            />
          </div>

          <div className="flex items-center justify-between gap-2 min-h-11 pt-2 border-t border-border/50">
            <div>
              <Label htmlFor="ai-advisor-switch" className="text-xs font-semibold cursor-pointer flex items-center gap-2">
                <Bot className="size-4 text-primary" />
                <span>Consultor IA Integrado (Drawer estilo Direct)</span>
              </Label>
              <p className="text-xs text-muted-foreground">Permite ao cliente tirar dúvidas da viagem em tempo real com base no roteiro</p>
            </div>
            <Switch
              id="ai-advisor-switch"
              checked={config.ai_advisor_enabled !== false}
              onCheckedChange={(checked) => commitConfig({ ...config, ai_advisor_enabled: checked })}
            />
          </div>

          {config.ai_advisor_enabled !== false && (
            <div className="space-y-3 pl-6">
              <div className="space-y-1">
                <Label htmlFor="ai-advisor-prompt" className="text-xs text-muted-foreground">Instruções / Prompt Personalizado do Consultor IA (Opcional)</Label>
                <Textarea
                  id="ai-advisor-prompt"
                  rows={2}
                  value={config.ai_advisor_prompt || ""}
                  onChange={(e) => commitConfig({ ...config, ai_advisor_prompt: e.target.value })}
                  placeholder="Ex: Enfatize que o hotel inclui café da manhã e que os transfers são privativos..."
                  className="text-xs"
                />
              </div>

              {/* Base Documental (PDFs de Tarifas, Políticas e Infos) para a IA */}
              <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-semibold text-foreground">
                    Base Documental da IA (PDFs de Tarifas, Políticas & Infos)
                  </Label>
                  <label className="inline-flex items-center gap-2 px-3 h-11 min-h-11 rounded-lg border border-border bg-card text-xs font-semibold cursor-pointer hover:bg-muted/60">
                    <Plus className="size-3.5" />
                    <span>Anexar PDF / TXT</span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.txt,application/pdf,text/plain"
                      className="hidden"
                      onChange={async (e) => {
                        const selected = Array.from(e.target.files || []).slice(0, 12);
                        e.target.value = "";
                        if (selected.length === 0) return;
                        toast.info(
                          selected.length > 1
                            ? `Extraindo informações de ${selected.length} documentos...`
                            : `Extraindo informações de ${selected[0].name}...`,
                        );
                        const extractedDocs: Array<{
                          id: string;
                          name: string;
                          category: "tarifas" | "politicas" | "roteiro" | "geral";
                          extracted_text: string;
                          uploaded_at: string;
                        }> = [];
                        let failedCount = 0;
                        let lastErrorMsg = "";
                        for (let i = 0; i < selected.length; i++) {
                          const file = selected[i];
                          try {
                            const b64 = await new Promise<string>((resolve, reject) => {
                              const reader = new FileReader();
                              reader.onload = () => resolve(String(reader.result || ""));
                              reader.onerror = () => reject(new Error(`Falha ao ler ${file.name}`));
                              reader.readAsDataURL(file);
                            });
                            const res = await extractProposalKnowledgePdfText({
                              data: {
                                fileName: file.name,
                                fileBase64: b64,
                                category: /tarifa|preco|valor/i.test(file.name)
                                  ? "tarifas"
                                  : /politica|regra|cancel/i.test(file.name)
                                    ? "politicas"
                                    : "geral",
                              },
                            });
                            extractedDocs.push({
                              id: `doc-${Date.now()}-${i}`,
                              name: res.fileName,
                              category: res.category as "tarifas" | "politicas" | "roteiro" | "geral",
                              extracted_text: res.extractedText,
                              uploaded_at: new Date().toISOString(),
                            });
                          } catch (err: any) {
                            failedCount += 1;
                            lastErrorMsg = err?.message || `Erro ao ler ${file.name}.`;
                          }
                        }
                        if (extractedDocs.length > 0) {
                          commitConfig({
                            ...config,
                            advisor_knowledge_docs: [
                              ...(config.advisor_knowledge_docs || []),
                              ...extractedDocs,
                            ],
                          });
                          toast.success(
                            extractedDocs.length === 1
                              ? `${extractedDocs[0].name} adicionado à base da IA!`
                              : `${extractedDocs.length} documentos adicionados à base da IA!`,
                          );
                        }
                        if (failedCount > 0) {
                          toast.error(
                            failedCount === 1
                              ? lastErrorMsg
                              : `${failedCount} documento(s) falharam na leitura: ${lastErrorMsg}`,
                          );
                        }
                      }}
                    />
                  </label>
                </div>

                {(config.advisor_knowledge_docs || []).length > 0 && (
                  <div className="space-y-2">
                    {(config.advisor_knowledge_docs || []).map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border bg-card text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-foreground truncate">{doc.name}</p>
                          <p className="text-2xs text-muted-foreground">
                            Categoria: {doc.category} · {doc.extracted_text.length} caracteres indexados
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            commitConfig({
                              ...config,
                              advisor_knowledge_docs: (config.advisor_knowledge_docs || []).filter(
                                (d) => d.id !== doc.id,
                              ),
                            })
                          }
                          className="size-11 text-destructive shrink-0"
                          aria-label={`Remover ${doc.name}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Políticas da Agência & Políticas Gerais */}
          <div className="space-y-2 pt-3 border-t border-border/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary" />
                <span>Políticas da Agência & Regras Gerais (Página + IA + PDF)</span>
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Exibição inicial das políticas na página web"
                  value={config.policies_config?.default_collapsed === false ? "expanded" : "collapsed"}
                  onChange={(e) => {
                    commitConfig({
                      ...config,
                      policies_config: {
                        ...(config.policies_config || {}),
                        default_collapsed: e.target.value !== "expanded",
                      },
                    });
                  }}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="collapsed">Iniciar colapsado</option>
                  <option value="expanded">Iniciar expandido</option>
                </select>
                {proposal.agency_default_policies && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      commitConfig({
                        ...config,
                        policies_config: {
                          ...(config.policies_config || {}),
                          ...proposal.agency_default_policies,
                        },
                      });
                      toast.success("Políticas padrão da agência importadas!");
                    }}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Puxar Políticas da Agência
                  </Button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Textarea
                rows={2}
                value={config.policies_config?.agency_policies || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    policies_config: { ...(config.policies_config || {}), agency_policies: e.target.value },
                  })
                }
                placeholder="Políticas da Agência (atendimento, emissão, suporte 24h)"
                className="text-xs"
              />
              <Textarea
                rows={2}
                value={config.policies_config?.general_policies || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    policies_config: { ...(config.policies_config || {}), general_policies: e.target.value },
                  })
                }
                placeholder="Políticas Gerais (check-in/out, no-show, taxas locais)"
                className="text-xs"
              />
              <Textarea
                rows={2}
                value={config.policies_config?.cancellation_rules || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    policies_config: { ...(config.policies_config || {}), cancellation_rules: e.target.value },
                  })
                }
                placeholder="Regras de Cancelamento e Remarcação"
                className="text-xs"
              />
              <Textarea
                rows={2}
                value={config.policies_config?.baggage_rules || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    policies_config: { ...(config.policies_config || {}), baggage_rules: e.target.value },
                  })
                }
                placeholder="Regras de Bagagem (mão / despachada)"
                className="text-xs"
              />
              <Textarea
                rows={2}
                value={config.policies_config?.hotel_policies || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    policies_config: { ...(config.policies_config || {}), hotel_policies: e.target.value },
                  })
                }
                placeholder="Políticas do Hotel (tarifa não reembolsável, horários, crianças)"
                className="text-xs"
              />
              <Textarea
                rows={2}
                value={config.policies_config?.air_policies || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    policies_config: { ...(config.policies_config || {}), air_policies: e.target.value },
                  })
                }
                placeholder="Regras Tarifárias Aéreas (24h ANAC, multas, remarcação)"
                className="text-xs"
              />
              <Textarea
                rows={2}
                value={config.policies_config?.transfer_tour_policies || ""}
                onChange={(e) =>
                  commitConfig({
                    ...config,
                    policies_config: { ...(config.policies_config || {}), transfer_tour_policies: e.target.value },
                  })
                }
                placeholder="Políticas de Transfers & Passeios (inclusos, prazos, bagagem)"
                className="text-xs sm:col-span-2"
              />
            </div>

            <div className="pt-2 border-t border-border/50 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-foreground">
                  Multa Contratual da Agência (%) & Timers de Penalidade
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={config.policies_config?.agency_penalty_pct ?? 30}
                    onChange={(e) =>
                      commitConfig({
                        ...config,
                        policies_config: {
                          ...(config.policies_config || {}),
                          agency_penalty_pct: Number(e.target.value || 0),
                        },
                      })
                    }
                    className="h-11 w-20 text-xs font-mono"
                    aria-label="Percentual de multa da agência"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      commitConfig({
                        ...config,
                        policies_config: {
                          ...(config.policies_config || {}),
                          penalty_tiers: [
                            ...(config.policies_config?.penalty_tiers || []),
                            {
                              label: "Novo prazo de multa",
                              scope: "package",
                              penalty_type: "fixed",
                              penalty_cents: 0,
                            },
                          ],
                        },
                      })
                    }
                    className="h-11 min-h-11 px-3 text-xs font-semibold gap-1"
                  >
                    <Plus className="size-3.5" />
                    <span>+ Faixa de Multa</span>
                  </Button>
                </div>
              </div>

              {(config.policies_config?.penalty_tiers || []).map((tier, tIdx) => (
                <div key={tIdx} className="p-2 rounded-lg border border-border bg-muted/20 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <Input
                    value={tier.label}
                    onChange={(e) => {
                      const next = [...(config.policies_config?.penalty_tiers || [])];
                      next[tIdx] = { ...tier, label: e.target.value };
                      commitConfig({
                        ...config,
                        policies_config: { ...(config.policies_config || {}), penalty_tiers: next },
                      });
                    }}
                    placeholder="Ex: Após 17/01/2027"
                    className="h-11 text-xs sm:col-span-2"
                  />
                  <select
                    value={tier.penalty_type}
                    onChange={(e) => {
                      const next = [...(config.policies_config?.penalty_tiers || [])];
                      next[tIdx] = { ...tier, penalty_type: e.target.value as any };
                      commitConfig({
                        ...config,
                        policies_config: { ...(config.policies_config || {}), penalty_tiers: next },
                      });
                    }}
                    className="h-11 px-2 rounded-md border border-input bg-background text-xs"
                  >
                    <option value="free">Gratuito</option>
                    <option value="fixed">Valor Fixo (R$)</option>
                    <option value="percent">Percentual (%)</option>
                    <option value="full">Integral (100%)</option>
                  </select>
                  {tier.penalty_type === "fixed" ? (
                    <CurrencyField
                      entryMode="free"
                      value={tier.penalty_cents || 0}
                      onChange={(val) => {
                        const next = [...(config.policies_config?.penalty_tiers || [])];
                        next[tIdx] = { ...tier, penalty_cents: Math.max(0, val ?? 0) };
                        commitConfig({
                          ...config,
                          policies_config: { ...(config.policies_config || {}), penalty_tiers: next },
                        });
                      }}
                      placeholder="0,00"
                      className="h-11 text-xs font-mono"
                    />
                  ) : (
                    <NumericField
                      min={0}
                      max={100}
                      step={0.5}
                      allowDecimal
                      precision={2}
                      fallbackValue={0}
                      suffix="%"
                      value={tier.penalty_type === "percent" ? (tier.penalty_pct || 0) : 0}
                      disabled={tier.penalty_type === "free" || tier.penalty_type === "full"}
                      onChange={(val) => {
                        const next = [...(config.policies_config?.penalty_tiers || [])];
                        next[tIdx] = { ...tier, penalty_pct: val };
                        commitConfig({
                          ...config,
                          policies_config: { ...(config.policies_config || {}), penalty_tiers: next },
                        });
                      }}
                      placeholder="Valor"
                      className="h-11 text-xs font-mono"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 min-h-11 pt-2 border-t border-border/50">
            <div>
              <Label htmlFor="wa-button-switch" className="text-xs font-semibold cursor-pointer flex items-center gap-2">
                <MessageCircle className="size-4 text-emerald-600" />
                <span>Botão Direto de WhatsApp</span>
              </Label>
              <p className="text-xs text-muted-foreground">Exibe atalho para falar com a equipe de vendas</p>
            </div>
            <Switch
              id="wa-button-switch"
              checked={config.whatsapp_button_enabled !== false}
              onCheckedChange={(checked) => commitConfig({ ...config, whatsapp_button_enabled: checked })}
            />
          </div>

          {config.whatsapp_button_enabled !== false && (
            <div className="space-y-2 pl-6">
              <Label htmlFor="wa-phone-input" className="text-xs text-muted-foreground">Número de WhatsApp (Puxado do Agente/Agência se vazio)</Label>
              <Input
                id="wa-phone-input"
                value={config.whatsapp_phone || ""}
                onChange={(e) => commitConfig({ ...config, whatsapp_phone: e.target.value })}
                placeholder={
                  proposal.agent_whatsapp || proposal.agency_whatsapp || "Ex: 5549999123456"
                }
                className="h-11 text-xs"
              />
              {(proposal.agent_whatsapp || proposal.agency_whatsapp) && (
                <p className="text-2xs text-muted-foreground">
                  Padrão automático: {proposal.agent_whatsapp || proposal.agency_whatsapp}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Checkout & Gateway de Pagamento Online */}
        <div className="space-y-3 pt-3 border-t border-border">
          <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
            <CreditCard className="size-4 text-primary" />
            <span>Checkout & Gateway de Pagamento Online</span>
          </Label>

          <div className="flex items-center justify-between gap-2 min-h-11">
            <div>
              <Label htmlFor="gateway-online-switch" className="text-xs font-semibold cursor-pointer">
                Habilitar Pagamento Online via Gateway
              </Label>
              <p className="text-xs text-muted-foreground">Disponibiliza opção de pagamento online e link direto na finalização do aceite</p>
            </div>
            <Switch
              id="gateway-online-switch"
              checked={Boolean(config.allow_online_gateway_payment)}
              onCheckedChange={(checked) => commitConfig({ ...config, allow_online_gateway_payment: checked })}
            />
          </div>

          {config.allow_online_gateway_payment && (
            <div className="space-y-2 pl-6">
              <Label htmlFor="gateway-url-input" className="text-xs text-muted-foreground">Link / URL do Gateway de Pagamento</Label>
              <Input
                id="gateway-url-input"
                type="url"
                value={config.payment_gateway_url || ""}
                onChange={(e) => commitConfig({ ...config, payment_gateway_url: e.target.value })}
                placeholder="https://pagamento.suaagencia.com.br/checkout/..."
                className="h-11 text-xs"
              />
            </div>
          )}
        </div>

        {/* Avisos Legais, Simulação & Campanhas */}
        <div className="space-y-3 pt-3 border-t border-border">
          <Label className="text-xs font-semibold text-foreground flex items-center gap-2">
            <ShieldAlert className="size-4 text-primary" />
            <span>Avisos Legais & Conversão Final</span>
          </Label>

          <div className="flex items-center justify-between gap-2 min-h-11">
            <div>
              <Label htmlFor="simulation-disclaimer-switch" className="text-xs font-semibold cursor-pointer">
                Aviso Legal de Simulação Orçamentária
              </Label>
              <p className="text-xs text-muted-foreground">Exibe aviso de que valores e tarifas dependem de confirmação no momento da emissão</p>
            </div>
            <Switch
              id="simulation-disclaimer-switch"
              checked={config.show_simulation_disclaimer !== false}
              onCheckedChange={(checked) => commitConfig({ ...config, show_simulation_disclaimer: checked })}
            />
          </div>

          {config.show_simulation_disclaimer !== false && (
            <div className="space-y-2 pl-6">
              <Label htmlFor="simulation-disclaimer-text" className="text-xs text-muted-foreground">Texto do Termo de Simulação (Opcional)</Label>
              <Textarea
                id="simulation-disclaimer-text"
                rows={2}
                value={config.simulation_disclaimer_text || ""}
                onChange={(e) => commitConfig({ ...config, simulation_disclaimer_text: e.target.value })}
                placeholder="Esta proposta constitui uma cotação e simulação preliminar. Valores e disponibilidades estão sujeitos a confirmação..."
                className="text-xs"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 min-h-11 pt-2 border-t border-border/50">
            <div>
              <Label htmlFor="related-packages-switch" className="text-xs font-semibold cursor-pointer flex items-center gap-2">
                <Compass className="size-4 text-primary" />
                <span>Carrossel de Pacotes Relacionados</span>
              </Label>
              <p className="text-xs text-muted-foreground">Apresenta sugestões adicionais de viagens ao final da proposta</p>
            </div>
            <Switch
              id="related-packages-switch"
              checked={config.show_related_packages !== false}
              onCheckedChange={(checked) => commitConfig({ ...config, show_related_packages: checked })}
            />
          </div>

          {config.show_related_packages !== false && (
            <div className="space-y-2 pl-6">
              <Label htmlFor="related-packages-title" className="text-xs text-muted-foreground">Título da Seção de Pacotes</Label>
              <Input
                id="related-packages-title"
                value={config.related_packages_title || ""}
                onChange={(e) => commitConfig({ ...config, related_packages_title: e.target.value })}
                placeholder="Você Também Pode Gostar"
                className="h-11 text-xs"
              />
            </div>
          )}

          <div className="space-y-3 pt-2 border-t border-border/50">
            <div className="flex items-center justify-between gap-2 min-h-11">
              <div>
                <Label htmlFor="agency-ads-switch" className="text-xs font-semibold cursor-pointer flex items-center gap-2">
                  <ImagePlus className="size-4 text-primary" />
                  <span>Banners Promocionais & Ads da Agência</span>
                </Label>
                <p className="text-2xs text-muted-foreground">
                  Exibe campanhas centralizadas da agência e banner específico desta proposta
                </p>
              </div>
              <Switch
                id="agency-ads-switch"
                checked={config.show_agency_promo_banners !== false}
                onCheckedChange={(checked) =>
                  commitConfig({ ...config, show_agency_promo_banners: checked })
                }
              />
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label="Estilo do banner promocional"
                  value={config.promo_banner_layout || "card_split"}
                  onChange={(e) =>
                    commitConfig({
                      ...config,
                      promo_banner_layout: e.target.value as ProposalWebPageDTO["promo_banner_layout"],
                    })
                  }
                  className="h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="card_split">Card Dividido (Imagem + Texto + CTA)</option>
                  <option value="full_banner">Banner Cheio (Imagem Pura)</option>
                  <option value="minimal_strip">Faixa Compacta Horizontal</option>
                  <option value="carousel_grid">Grade 2 Colunas (Vários Ads)</option>
                </select>
                <Input
                  value={config.promo_banner_badge || ""}
                  onChange={(e) => commitConfig({ ...config, promo_banner_badge: e.target.value })}
                  placeholder="Selo (Ex: Campanha, Oferta)"
                  className="h-11 text-xs"
                />
              </div>

              <ImageUpload
                value={config.promo_banner_url || ""}
                onChange={(url) => {
                  const hasPromoBlock = (config.blocks || []).some((b) => b.type === "promo_banner");
                  const nextBlocks = hasPromoBlock
                    ? config.blocks
                    : [
                        ...(config.blocks || []),
                        {
                          id: "blk-promo-banner",
                          type: "promo_banner" as const,
                          title: "Destaques e Campanhas da Agência",
                          visible: true,
                          order: (config.blocks || []).length,
                        },
                      ];
                  commitConfig({ ...config, promo_banner_url: url, blocks: nextBlocks });
                }}
                onRemove={() => commitConfig({ ...config, promo_banner_url: "" })}
                bucket="cms-media"
                aspectPreset="banner"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  value={config.promo_banner_title || ""}
                  onChange={(e) => commitConfig({ ...config, promo_banner_title: e.target.value })}
                  placeholder="Título do banner/ad (opcional)"
                  className="h-11 text-xs"
                />
                <Input
                  value={config.promo_banner_cta_label || ""}
                  onChange={(e) => commitConfig({ ...config, promo_banner_cta_label: e.target.value })}
                  placeholder="Texto do botão (Ex: Saiba Mais)"
                  className="h-11 text-xs"
                />
              </div>

              <Input
                value={config.promo_banner_subtitle || ""}
                onChange={(e) => commitConfig({ ...config, promo_banner_subtitle: e.target.value })}
                placeholder="Descrição curta do banner/campanha (opcional)"
                className="h-11 text-xs"
              />

              <Input
                type="url"
                value={config.promo_banner_link || ""}
                onChange={(e) => commitConfig({ ...config, promo_banner_link: e.target.value })}
                placeholder="Link de destino do banner (https://...)"
                className="h-11 text-xs"
              />

              {config.promo_banner_url && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSavingCentralBanner}
                  onClick={async () => {
                    if (!config.promo_banner_url) return;
                    setIsSavingCentralBanner(true);
                    try {
                      const existingRes = await getAgencyPromoBanners();
                      const nextList = [
                        ...(existingRes?.banners || []),
                        {
                          id: `ad-${Date.now()}`,
                          title: config.promo_banner_title?.trim() || "Campanha da Agência",
                          subtitle: config.promo_banner_subtitle?.trim() || null,
                          image_url: config.promo_banner_url,
                          link_url: config.promo_banner_link?.trim() || null,
                          cta_label: config.promo_banner_cta_label?.trim() || "Ver Oferta",
                          badge_text: config.promo_banner_badge?.trim() || "Destaque",
                          placement: "footer_banner" as const,
                          layout_style: config.promo_banner_layout || "card_split",
                          active: true,
                        },
                      ].slice(0, 16);
                      await saveAgencyPromoBanners({ data: { banners: nextList } });
                      toast.success("Banner salvo nos Ads Centralizados da Agência!");
                    } catch (err) {
                      toast.error(formatWebPageSaveError(err));
                    } finally {
                      setIsSavingCentralBanner(false);
                    }
                  }}
                  className="w-full h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {isSavingCentralBanner ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <BookmarkCheck className="size-4 text-primary" />
                  )}
                  <span>Salvar este Banner nos Ads Centralizados da Agência</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Lista Ordenável de Blocos da Página */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs font-bold uppercase tracking-wider text-foreground">
            Seções e Blocos ({(config.blocks || []).length})
          </Label>
        </div>

        <div className="space-y-2">
          {(config.blocks || []).map((block, index) => {
            const isCustom = CUSTOM_BLOCK_TYPES.has(block.type);
            const hasMediaSupport = block.type === "gallery" || block.type === "video";
            return (
              <div
                key={block.id}
                className={cn(
                  "p-3 rounded-xl border border-border bg-card space-y-3",
                  block.visible === false && "opacity-60",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge variant="outline" className="text-xs shrink-0">
                      {BLOCK_TYPE_LABELS[block.type] || block.type}
                    </Badge>
                    <span className="text-xs font-semibold text-foreground truncate">
                      {block.title || BLOCK_TYPE_LABELS[block.type]}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={index === 0}
                      onClick={() => moveBlock(index, -1)}
                      aria-label="Subir bloco"
                      className="h-11 w-11 min-h-11 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={index === (config.blocks || []).length - 1}
                      onClick={() => moveBlock(index, 1)}
                      aria-label="Descer bloco"
                      className="h-11 w-11 min-h-11 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => updateBlock(block.id, { visible: !block.visible })}
                      aria-label={block.visible ? "Ocultar seção" : "Exibir seção"}
                      className="h-11 w-11 min-h-11 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {block.visible ? (
                        <Eye className="size-4 text-primary" />
                      ) : (
                        <EyeOff className="size-4 text-muted-foreground" />
                      )}
                    </Button>
                    {isCustom && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeCustomBlock(block.id)}
                        aria-label="Remover bloco"
                        className="h-11 w-11 min-h-11 text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>

                {block.visible && (
                  <div className="space-y-2 pt-1 border-t border-border/60">
                    <Input
                      value={block.title || ""}
                      onChange={(e) => updateBlock(block.id, { title: e.target.value })}
                      placeholder="Título da seção"
                      className="h-11 text-xs font-semibold"
                    />

                    {(isCustom || block.type === "summary") && (
                      <Input
                        value={block.subtitle || ""}
                        onChange={(e) => updateBlock(block.id, { subtitle: e.target.value })}
                        placeholder="Subtítulo opcional"
                        className="h-11 text-xs"
                      />
                    )}

                    {(block.type === "hotels" || block.type === "tours" || block.type === "gallery") && (
                      <div className="space-y-1">
                        <Label className="text-2xs font-semibold text-muted-foreground">
                          Disposição / Layout da Seção
                        </Label>
                        <div className="flex flex-wrap gap-2">
                          {[
                            { id: "grid", label: "Grade Preenchida" },
                            { id: "carousel", label: "Carrossel" },
                            ...(block.type === "hotels"
                              ? [
                                  { id: "split_media_left", label: "Mídia Esquerda / Info Direita" },
                                  { id: "split_media_right", label: "Info Esquerda / Mídia Direita" },
                                  { id: "media_bottom", label: "Info Cima / Mídia Embaixo" },
                                ]
                              : []),
                            { id: "list", label: "Modo Lista" },
                          ].map((lay) => (
                            <button
                              key={lay.id}
                              type="button"
                              onClick={() => updateBlock(block.id, { layout: lay.id as any })}
                              className={cn(
                                "px-3 py-2 rounded-lg border text-2xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                (block.layout || "grid") === lay.id
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-border bg-card text-foreground",
                              )}
                            >
                              {lay.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {(block.type === "custom_text" || block.type === "urgency_banner") && (
                      <Textarea
                        rows={3}
                        value={block.body || ""}
                        onChange={(e) => updateBlock(block.id, { body: e.target.value })}
                        placeholder={
                          block.type === "urgency_banner"
                            ? "Mensagem da faixa de urgência ou condição"
                            : "Conteúdo detalhado ou diferenciais do roteiro"
                        }
                        className="text-xs"
                      />
                    )}

                    {block.type === "faq" && (
                      <div className="space-y-2">
                        {(block.faqItems || []).map((faqItem, faqIdx) => (
                          <div key={faqIdx} className="p-2 rounded-lg border border-border bg-muted/20 space-y-2">
                            <Input
                              value={faqItem.question}
                              onChange={(e) => {
                                const nextFaq = [...(block.faqItems || [])];
                                nextFaq[faqIdx] = { ...faqItem, question: e.target.value };
                                updateBlock(block.id, { faqItems: nextFaq });
                              }}
                              placeholder={`Pergunta #${faqIdx + 1}`}
                              className="h-11 text-xs font-semibold"
                            />
                            <Textarea
                              rows={2}
                              value={faqItem.answer}
                              onChange={(e) => {
                                const nextFaq = [...(block.faqItems || [])];
                                nextFaq[faqIdx] = { ...faqItem, answer: e.target.value };
                                updateBlock(block.id, { faqItems: nextFaq });
                              }}
                              placeholder="Resposta clara para o cliente"
                              className="text-xs"
                            />
                          </div>
                        ))}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              updateBlock(block.id, {
                                faqItems: [...(block.faqItems || []), { question: "", answer: "" }],
                              })
                            }
                            className="h-11 min-h-11 text-xs font-semibold gap-2 w-full"
                          >
                            <Plus className="size-4" />
                            <span>Adicionar Pergunta FAQ</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              updateBlock(block.id, {
                                faqItems: [
                                  ...(block.faqItems || []),
                                  {
                                    question: "O que acontece se eu precisar cancelar ou desistir da viagem após a emissão?",
                                    answer:
                                      "Após a emissão, incide multa contratual de 30% da agência referente à prestação de serviços de assessoria e intermediação, somada às multas aplicadas pelos fornecedores (tarifas aéreas não reembolsáveis ou com taxa de remarcação, e regras/prazos de cancelamento do hotel e receptivo).",
                                  },
                                ],
                              })
                            }
                            className="h-11 min-h-11 text-xs font-semibold gap-2 w-full"
                          >
                            <ShieldCheck className="size-4 text-primary" />
                            <span>Inserir FAQ Cancelamento (30%)</span>
                          </Button>
                        </div>
                      </div>
                    )}

                    {block.type === "cta" && (
                      <Input
                        value={block.ctaLabel || ""}
                        onChange={(e) => updateBlock(block.id, { ctaLabel: e.target.value })}
                        placeholder="Texto do botão de ação"
                        className="h-11 text-xs"
                      />
                    )}

                    {hasMediaSupport && (
                      <MediaGalleryField
                        label={block.type === "video" ? "Vídeos da Seção" : "Fotos e Vídeos"}
                        items={block.media || []}
                        onChange={(nextMedia) => updateBlock(block.id, { media: nextMedia })}
                        allowVideos={true}
                        defaultAspectPreset={block.type === "video" ? "16:9" : "4:3"}
                        maxItems={24}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Inserção de Novos Blocos Editoriais */}
      <div className="p-3 rounded-xl border border-dashed border-border bg-muted/20 space-y-2">
        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Adicionar Bloco Customizado
        </Label>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("gallery")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ImagePlus className="size-4" />
            <span>+ Galeria</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("video")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Film className="size-4" />
            <span>+ Vídeo</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("custom_text")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Type className="size-4" />
            <span>+ Texto</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("policies")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ShieldCheck className="size-4" />
            <span>+ Políticas</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("cta")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MousePointerClick className="size-4" />
            <span>+ Ação</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("faq")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <HelpCircle className="size-4" />
            <span>+ FAQ</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("urgency_banner")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Clock className="size-4" />
            <span>+ Urgência</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("simulation_disclaimer")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ShieldAlert className="size-4" />
            <span>+ Simulação</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("related_packages")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Compass className="size-4" />
            <span>+ Pacotes</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addCustomBlock("promo_banner")}
            className="h-11 min-h-11 gap-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ImagePlus className="size-4" />
            <span>+ Banner</span>
          </Button>
        </div>
      </div>

      {/* SEO e Link */}
      <div className="p-3 rounded-xl border border-border bg-card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Metadados SEO
          </Label>
          <span className="text-xs font-mono text-muted-foreground">
            {(config.seo_description || "").length}/2000
          </span>
        </div>
        <Input
          value={config.seo_title || ""}
          maxLength={500}
          onChange={(e) => commitConfig({ ...config, seo_title: e.target.value })}
          placeholder="Título de compartilhamento"
          className="h-11 text-xs"
        />
        <Textarea
          rows={2}
          maxLength={2000}
          value={config.seo_description || ""}
          onChange={(e) => commitConfig({ ...config, seo_description: e.target.value })}
          placeholder="Descrição breve para WhatsApp e redes sociais"
          className="text-xs"
        />
      </div>
    </div>
  );
}
