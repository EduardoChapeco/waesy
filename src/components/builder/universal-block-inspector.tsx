/**
 * universal-block-inspector.tsx — Inspetor Contextual Universal Orientado a Capacidades
 * Padrão Wix Studio & Apple HIG (Paridade WYSIWYG, Zero AI-Smell, 6 Categorias Semânticas).
 */

import React, { useState } from "react";
import {
  Type,
  Layout,
  Palette,
  Database,
  Zap,
  Sliders,
  Smartphone,
  Layers,
  X,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  Table as TableIcon,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Check,
  AlignLeft,
  AlignCenter,
  AlignRight,
  MapPin,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CANONICAL_CITIES } from "@/lib/constants/cities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MarkdownInspectorField } from "@/components/builder/markdown-inspector-field";
import { MediaUploader } from "@/components/admin/builder/MediaUploader";
import { ColorPicker } from "@/components/admin/builder/ColorPicker";
import type {
  OmniBlockInstance,
  OmniBlockStyling,
  BlockCapabilities,
  BlockDataBinding,
} from "@/types/omni-builder";
import type { SiteBuilderBlockDefinition } from "./types";
import { blockSupportsDataBinding, getSiteBlockByIdStrict } from "./registry";
import { blockHasMediaControls } from "@/lib/builder/media-styling-utils";

const MEDIA_KEY_REGEX = /(image|img|logo|avatar|icon|cover|banner|photo|thumb|badge.*url|media)/i;
const LONG_TEXT_KEY_REGEX = /(description|subtitle|body|content|bio|text|summary|quote|markdown|html|notes)/i;
const SKIP_AUTO_KEYS = new Set([
  "id",
  "type",
  "sectionAnchorId",
  "headerScrollMode",
  "menuHandle",
  "dataSource",
  "desktopColumns",
  "mobileColumns",
  "photoAdjustments",
]);

function formatFieldLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const DEDICATED_INLINE_SKIP_KEYS: Record<string, Set<string>> = {
  biolink_profile_header: new Set([
    "name",
    "displayName",
    "handle",
    "bio",
    "avatarUrl",
    "avatarShape",
    "avatarObjectFit",
    "coverUrl",
    "isVerified",
    "verified",
    "socialLinks",
  ]),
  biolink_action_buttons: new Set(["links"]),
  testimonials_social_proof: new Set(["title", "subtitle", "layout", "avatarShape", "testimonials"]),
  testimonial_carousel: new Set(["title", "subtitle", "layout", "avatarShape", "testimonials"]),
  trust_badges: new Set([
    "title",
    "subtitle",
    "layout",
    "desktopColumns",
    "showVerifiedCnpj",
    "showVerifiedWaesy",
    "badges",
    "cards",
  ]),
  info_cards: new Set([
    "title",
    "subtitle",
    "layout",
    "desktopColumns",
    "showVerifiedCnpj",
    "showVerifiedWaesy",
    "badges",
    "cards",
  ]),
  reputation_badges_strip: new Set([
    "title",
    "subtitle",
    "layout",
    "desktopColumns",
    "showVerifiedCnpj",
    "showVerifiedWaesy",
    "badges",
    "cards",
  ]),
  reputation_score_header: new Set([
    "company_name",
    "reputation_score",
    "reputation_badge",
    "provenance_status",
    "resolved_percentage",
    "would_buy_again_percentage",
    "average_response_hours",
    "total_complaints",
  ]),
};

function UniversalAutoSchemaContentFields({
  blockType,
  hasDedicatedSlot,
  config,
  defaultProps,
  onUpdateConfig,
}: {
  blockType?: string;
  hasDedicatedSlot?: boolean;
  config: Record<string, any>;
  defaultProps?: Record<string, any>;
  onUpdateConfig: (partial: Record<string, any>) => void;
}) {
  const dedicatedSkip =
    hasDedicatedSlot && blockType ? DEDICATED_INLINE_SKIP_KEYS[blockType] : undefined;
  const merged = { ...(defaultProps || {}), ...(config || {}) };
  const editableEntries = Object.entries(merged).filter(([key, val]) => {
    if (SKIP_AUTO_KEYS.has(key)) return false;
    if (dedicatedSkip?.has(key)) return false;
    if (typeof val === "function") return false;
    return true;
  });

  if (editableEntries.length === 0) {
    if (hasDedicatedSlot) return null;
    return (
      <div className="space-y-2 pt-2 border-t border-border/40">
        <Label className="text-xs font-bold text-foreground">Título da Seção</Label>
        <Input
          value={String(config.title || "")}
          onChange={(e) => onUpdateConfig({ title: e.target.value })}
          placeholder="Título personalizado da seção"
          className="h-11 min-h-11 text-xs rounded-lg"
        />
      </div>
    );
  }

  return (
    <div className="space-y-3 pt-3 border-t border-border/40">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-foreground">
          Propriedades Completas ({editableEntries.length})
        </span>
      </div>

      {editableEntries.map(([key, value]) => {
        const label = formatFieldLabel(key);

        if (typeof value === "boolean") {
          return (
            <div key={key} className="flex items-center justify-between gap-2 py-1">
              <Label className="text-xs font-medium text-foreground">{label}</Label>
              <button
                type="button"
                onClick={() => onUpdateConfig({ [key]: !value })}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  value
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                {value ? "Ativado" : "Desativado"}
              </button>
            </div>
          );
        }

        if (typeof value === "number") {
          return (
            <div key={key} className="space-y-1">
              <Label className="text-xs font-medium text-foreground">{label}</Label>
              <Input
                type="number"
                value={Number.isFinite(value) ? value : 0}
                onChange={(e) => onUpdateConfig({ [key]: Number(e.target.value) || 0 })}
                className="h-11 min-h-11 text-xs rounded-lg"
              />
            </div>
          );
        }

        if (typeof value === "string" || (value === null && MEDIA_KEY_REGEX.test(key) && !/alt$/i.test(key))) {
          if (MEDIA_KEY_REGEX.test(key) && !/alt$/i.test(key)) {
            return (
              <div key={key} className="space-y-1">
                <Label className="text-xs font-medium text-foreground">{label}</Label>
                <MediaUploader
                  value={value || ""}
                  onChange={(url: string) => onUpdateConfig({ [key]: url })}
                  label={label}
                />
              </div>
            );
          }

          if (typeof value === "string" && (LONG_TEXT_KEY_REGEX.test(key) || value.length > 85)) {
            return (
              <div key={key} className="space-y-1">
                <Label className="text-xs font-medium text-foreground">{label}</Label>
                <Textarea
                  value={value}
                  onChange={(e) => onUpdateConfig({ [key]: e.target.value })}
                  rows={3}
                  className="text-xs rounded-lg"
                />
              </div>
            );
          }

          return (
            <div key={key} className="space-y-1">
              <Label className="text-xs font-medium text-foreground">{label}</Label>
              <Input
                value={value || ""}
                onChange={(e) => onUpdateConfig({ [key]: e.target.value })}
                className="h-11 min-h-11 text-xs rounded-lg"
              />
            </div>
          );
        }

        if (Array.isArray(value)) {
          return (
            <div key={key} className="space-y-2 pt-2 border-t border-border/30">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold text-foreground">
                  {label} ({value.length})
                </Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const sample = value[0];
                    const nextItem =
                      typeof sample === "string"
                        ? "Novo item"
                        : sample && typeof sample === "object"
                          ? Object.fromEntries(
                              Object.keys(sample).map((k) => [
                                k,
                                k === "id"
                                  ? `item-${Date.now()}`
                                  : typeof sample[k] === "boolean"
                                    ? true
                                    : typeof sample[k] === "number"
                                      ? 0
                                      : "",
                              ]),
                            )
                          : { id: `item-${Date.now()}`, title: "Novo item", label: "Novo item" };
                    onUpdateConfig({ [key]: [...value, nextItem] });
                  }}
                  className="h-11 min-h-11 px-3 text-xs rounded-lg gap-1"
                >
                  <Plus className="size-3.5" />
                  <span>Adicionar</span>
                </Button>
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {value.slice(0, 20).map((entry: any, idx: number) => (
                  <div key={entry?.id || idx} className="rounded-lg border border-border/60 bg-muted/20 p-2 space-y-2">
                    <div className="flex items-center justify-between text-2xs text-muted-foreground">
                      <span>#{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            [key]: value.filter((_: any, i: number) => i !== idx),
                          })
                        }
                        className="text-destructive hover:underline cursor-pointer rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        Remover
                      </button>
                    </div>
                    {typeof entry === "string" ? (
                      <Input
                        value={entry}
                        onChange={(e) => {
                          const next = [...value];
                          next[idx] = e.target.value;
                          onUpdateConfig({ [key]: next });
                        }}
                        className="h-11 min-h-11 text-xs rounded-lg"
                      />
                    ) : entry && typeof entry === "object" ? (
                      Object.entries(entry)
                        .filter(
                          ([subK, subV]) =>
                            subK !== "id" &&
                            (typeof subV === "string" ||
                              typeof subV === "number" ||
                              (subV === null && MEDIA_KEY_REGEX.test(subK)) ||
                              (Array.isArray(subV) && subV.every((x) => typeof x === "string"))),
                        )
                        .slice(0, 6)
                        .map(([subK, subV]) =>
                          MEDIA_KEY_REGEX.test(subK) && (typeof subV === "string" || subV === null) && !/alt$/i.test(subK) ? (
                            <MediaUploader
                              key={subK}
                              value={subV || ""}
                              onChange={(url: string) => {
                                const next = [...value];
                                next[idx] = { ...entry, [subK]: url };
                                onUpdateConfig({ [key]: next });
                              }}
                              label={formatFieldLabel(subK)}
                            />
                          ) : Array.isArray(subV) ? (
                            <div key={subK} className="space-y-1">
                              <Label className="text-2xs text-muted-foreground">
                                {formatFieldLabel(subK)} (separado por vírgula)
                              </Label>
                              <Input
                                value={subV.join(", ")}
                                onChange={(e) => {
                                  const next = [...value];
                                  next[idx] = {
                                    ...entry,
                                    [subK]: e.target.value
                                      .split(",")
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                  };
                                  onUpdateConfig({ [key]: next });
                                }}
                                className="h-11 min-h-11 text-xs rounded-lg"
                              />
                            </div>
                          ) : (
                            <div key={subK} className="space-y-1">
                              <Label className="text-2xs text-muted-foreground">
                                {formatFieldLabel(subK)}
                              </Label>
                              <Input
                                value={String(subV ?? "")}
                                onChange={(e) => {
                                  const next = [...value];
                                  next[idx] = {
                                    ...entry,
                                    [subK]: typeof subV === "number" ? Number(e.target.value) || 0 : e.target.value,
                                  };
                                  onUpdateConfig({ [key]: next });
                                }}
                                className="h-11 min-h-11 text-xs rounded-lg"
                              />
                            </div>
                          ),
                        )
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}

export type UniversalInspectorTab =
  | "content"
  | "layout"
  | "design"
  | "data"
  | "interactions"
  | "responsive";

export interface UniversalBlockInspectorProps {
  selectedBlock: OmniBlockInstance;
  blockDef: SiteBuilderBlockDefinition;
  onUpdateConfig: (partialConfig: Record<string, any>) => void;
  onUpdateStyling: (partialStyling: Partial<OmniBlockStyling>) => void;
  onUpdateBinding: (binding: BlockDataBinding) => void;
  onUpdateSectionAnchorId?: (anchorId: string) => void;
  onUpdateSubstate?: (substate: string) => void;
  onToggleHidden?: (hidden: boolean) => void;
  onOpenCollectionSheet?: () => void;
  onOpenPhotoStudio?: () => void;
  onClose?: () => void;
  contentSlot?: React.ReactNode;
  products?: any[];
  categories?: any[];
  collections?: any[];
  stores?: any[];
  cmsCollections?: any[];
  navigationMenus?: any[];
  documentTheme?: {
    backgroundMode?: "solid" | "gradient" | "image" | "media";
    backgroundColor?: string;
    backgroundGradient?: string;
    backgroundImageUrl?: string;
    backgroundVideoUrl?: string;
    backgroundFixed?: boolean;
    backgroundOverlayTone?: "dark" | "light";
    backgroundOverlayOpacity?: number;
    backgroundBlur?: "none" | "sm" | "md" | "lg";
  };
  onUpdateGlobalTheme?: (partialTheme: {
    backgroundMode?: "solid" | "gradient" | "image" | "media";
    backgroundColor?: string;
    backgroundGradient?: string;
    backgroundImageUrl?: string;
    backgroundVideoUrl?: string;
    backgroundFixed?: boolean;
    backgroundOverlayTone?: "dark" | "light";
    backgroundOverlayOpacity?: number;
    backgroundBlur?: "none" | "sm" | "md" | "lg";
  }) => void;
  onApplyBrandKit?: () => Promise<void> | void;
  embedded?: boolean;
}

function getDynamicDataSourceForBlock(blockType: string): string {
  switch (blockType) {
    case "vitrine_product_shelf":
      return "store_products";
    case "vitrine_metamorphic_banner":
      return "store_banners";
    case "vitrine_classifieds_rail":
      return "store_classifieds";
    case "vitrine_social_stream":
      return "store_posts";
    case "vitrine_ecosystem_rail":
      return "live_ecosystem";
    case "vitrine_vertical_carousel":
      return "store_flyers";
    case "vitrine_buttons_dock":
      return "store_categories";
    case "testimonials_social_proof":
    case "testimonial_carousel":
    case "reputation_score_header":
      return "store_reviews";
    default:
      return "dynamic";
  }
}

export const UniversalBlockInspector: React.FC<UniversalBlockInspectorProps> = ({
  selectedBlock,
  blockDef,
  onUpdateConfig,
  onUpdateStyling,
  onUpdateBinding,
  onUpdateSectionAnchorId,
  onUpdateSubstate,
  onToggleHidden,
  onOpenCollectionSheet,
  onOpenPhotoStudio,
  onClose,
  contentSlot,
  products = [],
  categories = [],
  collections = [],
  stores = [],
  cmsCollections = [],
  navigationMenus = [],
  documentTheme,
  onUpdateGlobalTheme,
  onApplyBrandKit,
  embedded = false,
}) => {
  const [activeTab, setActiveTab] = useState<UniversalInspectorTab>("content");
  const resolvedBlockDef = blockDef || getSiteBlockByIdStrict(selectedBlock.type);
  const config = selectedBlock.config || {};
  const styling = selectedBlock.styling || {};
  const binding = selectedBlock.dataBinding || {};
  const supportsDataBinding = resolvedBlockDef
    ? blockSupportsDataBinding(resolvedBlockDef)
    : Boolean(
        selectedBlock.capabilities &&
          typeof selectedBlock.capabilities === "object" &&
          !Array.isArray(selectedBlock.capabilities) &&
          selectedBlock.capabilities.dataBinding,
      );

  React.useEffect(() => {
    if (activeTab === "data" && !supportsDataBinding) {
      setActiveTab("content");
    }
  }, [activeTab, supportsDataBinding, selectedBlock.id]);

  const collectionArrayKeys = [
    "items",
    "slides",
    "tiles",
    "cells",
    "tiers",
    "testimonials",
    "steps",
    "tabs",
    "options",
    "articles",
    "sections",
  ];
  const activeCollectionKey = collectionArrayKeys.find((k) => Array.isArray(config[k]));
  const activeCollectionCount = activeCollectionKey ? (config[activeCollectionKey] || []).length : 0;

  // Extração normalizada de capabilities
  const rawCaps = blockDef?.capabilities || selectedBlock.capabilities;
  const capabilities: BlockCapabilities = React.useMemo(() => {
    const inferredSubstates =
      selectedBlock.type === "vitrine_lateral_drawer"
        ? ["drawer_closed", "drawer_open"]
        : selectedBlock.type === "vitrine_ifood_header"
          ? ["header_default", "header_search_open"]
          : selectedBlock.type === "contact_form_direct" ||
              selectedBlock.type === "interactive_lead_quiz_flow" ||
              selectedBlock.type === "interactive_quote_calculator"
            ? ["default", "submitted"]
            : selectedBlock.type.includes("accordion")
              ? ["item_collapsed", "item_expanded"]
              : [];

    if (rawCaps && typeof rawCaps === "object" && !Array.isArray(rawCaps)) {
      return {
        text: true,
        background: true,
        media: false,
        animation: true,
        layout: true,
        responsive: true,
        dataBinding: false,
        interactions: true,
        visibility: true,
        collectionManager: Boolean(activeCollectionKey),
        substates:
          rawCaps.substates && rawCaps.substates.length > 0
            ? rawCaps.substates
            : inferredSubstates,
        ...rawCaps,
      };
    }
    const arr = Array.isArray(rawCaps) ? rawCaps : [];
    return {
      text: true,
      background: true,
      media: arr.includes("media"),
      animation: true,
      layout: true,
      responsive: true,
      dataBinding: arr.includes("cms") || arr.includes("commerce"),
      interactions: true,
      visibility: true,
      collectionManager: Boolean(activeCollectionKey),
      substates: inferredSubstates,
    };
  }, [rawCaps, activeCollectionKey, selectedBlock.type]);

  const isDynamicFeeding = Boolean(
    binding.entity ||
      (typeof config.dataSource === "string" && config.dataSource !== "manual"),
  );

  const tabs: Array<{ id: UniversalInspectorTab; label: string; icon: React.ElementType; enabled: boolean }> = [
    { id: "content", label: "Conteúdo", icon: Type, enabled: true },
    { id: "data", label: "Dados", icon: Database, enabled: supportsDataBinding },
    { id: "design", label: "Aparência", icon: Palette, enabled: Boolean(capabilities.background) },
    { id: "layout", label: "Layout", icon: Layout, enabled: Boolean(capabilities.layout) },
    { id: "interactions", label: "Comportamento", icon: Zap, enabled: true },
    { id: "responsive", label: "Avançado", icon: Smartphone, enabled: true },
  ];

  return (
    <aside
      data-inspector-embedded={embedded ? "true" : undefined}
      className={cn(
        embedded
          ? "w-full flex flex-col select-none border-t border-border/60 pt-3"
          : "w-80 sm:w-96 bg-card border-l border-border/80 flex flex-col flex-none h-full select-none shadow-overlay z-20 animate-in fade-in duration-200",
      )}
    >
      {/* ── 1. Cabeçalho do Bloco Selecionado ── */}
      <div
        className={cn(
          "flex items-center justify-between gap-3",
          embedded
            ? "pb-3 border-b border-border/60"
            : "p-4 border-b border-border/60 bg-muted/20",
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Sliders className="size-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-foreground truncate">
              {blockDef?.name || selectedBlock.type}
            </h3>
            <p className="text-2xs text-muted-foreground truncate font-mono">
              {selectedBlock.id}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="size-11 min-h-11 min-w-11 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Fechar painel de propriedades"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {/* ── 2. Abas de Categorias do Inspetor (Padrão Wix Studio) ── */}
      <nav
        aria-label="Categorias do Inspetor"
        className="waesy-tab-strip items-center p-1 bg-muted/40 border-b border-border/60 gap-1"
      >
        {tabs
          .filter((t) => t.enabled)
          .map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "shrink-0 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-2xs font-bold transition-colors whitespace-nowrap min-h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  isActive
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
      </nav>

      {/* ── 3. Corpo das Propriedades ── */}
      <div className={cn(embedded ? "pt-4 space-y-5" : "flex-1 overflow-y-auto p-4 space-y-6")}>
        {/* ── ABA 1: CONTEÚDO ── */}
        {activeTab === "content" && (
          <div className="space-y-4">
            {contentSlot ? (
              contentSlot
            ) : (
              <>
                {"title" in config || "sectionTitle" in config ? (
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground">Título da Seção</Label>
                    <Input
                      value={config.title ?? config.sectionTitle ?? ""}
                      onChange={(e) =>
                        onUpdateConfig(
                          "sectionTitle" in config
                            ? { sectionTitle: e.target.value }
                            : { title: e.target.value },
                        )
                      }
                      placeholder="Ex: Ofertas da Semana"
                      className="h-11 min-h-11 text-xs rounded-xl"
                    />
                  </div>
                ) : null}

                {"subtitle" in config || "sectionSubtitle" in config ? (
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground">Subtítulo / Descrição</Label>
                    <Textarea
                      value={config.subtitle ?? config.sectionSubtitle ?? ""}
                      onChange={(e) =>
                        onUpdateConfig(
                          "sectionSubtitle" in config
                            ? { sectionSubtitle: e.target.value }
                            : { subtitle: e.target.value },
                        )
                      }
                      placeholder="Ex: Produtos com descontos exclusivos na sua cidade"
                      className="text-xs rounded-xl min-h-20"
                    />
                  </div>
                ) : null}

                {"markdown" in config || "bodyMarkdown" in config || "content" in config || selectedBlock.type.includes("rich_text") ? (
                  <MarkdownInspectorField
                    label="Conteúdo Rico (Markdown)"
                    value={String(config.markdown ?? config.bodyMarkdown ?? config.content ?? "")}
                    onChange={(val) =>
                      onUpdateConfig(
                        "markdown" in config
                          ? { markdown: val }
                          : "bodyMarkdown" in config
                            ? { bodyMarkdown: val }
                            : { content: val },
                      )
                    }
                  />
                ) : null}

                {"badge" in config || "promoBadge" in config ? (
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground">Selo / Tag Promocional</Label>
                    <Input
                      value={config.badge ?? config.promoBadge ?? ""}
                      onChange={(e) =>
                        onUpdateConfig(
                          "promoBadge" in config
                            ? { promoBadge: e.target.value }
                            : { badge: e.target.value },
                        )
                      }
                      placeholder="Ex: Destaque ou -20% OFF"
                      className="h-11 min-h-11 text-xs rounded-xl"
                    />
                  </div>
                ) : null}

                {"ctaLabel" in config || "ctaText" in config ? (
                  <div className="space-y-3 pt-2 border-t border-border/40">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold text-foreground">Rótulo do Botão (CTA)</Label>
                      <Input
                        value={config.ctaLabel ?? config.ctaText ?? ""}
                        onChange={(e) =>
                          onUpdateConfig(
                            "ctaText" in config
                              ? { ctaText: e.target.value }
                              : { ctaLabel: e.target.value },
                          )
                        }
                        placeholder="Ex: Ver Todas as Ofertas"
                        className="h-11 min-h-11 text-xs rounded-xl"
                      />
                    </div>
                    {"targetUrl" in config || "ctaUrl" in config || "href" in config ? (
                      <div className="space-y-2">
                        <Label className="text-xs font-bold text-foreground">Destino do Link</Label>
                        <Input
                          value={config.targetUrl ?? config.ctaUrl ?? config.href ?? ""}
                          onChange={(e) =>
                            onUpdateConfig(
                              "targetUrl" in config
                                ? { targetUrl: e.target.value }
                                : "ctaUrl" in config
                                  ? { ctaUrl: e.target.value }
                                  : { href: e.target.value },
                            )
                          }
                          placeholder="Ex: /gastronomia ou https://..."
                          className="h-11 min-h-11 text-xs rounded-xl"
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {"imageUrl" in config || "coverImageUrl" in config || "backgroundImageUrl" in config ? (
                  <div className="space-y-2 pt-2 border-t border-border/40">
                    <Label className="text-xs font-bold text-foreground flex items-center justify-between">
                      <span>Imagem de Capa</span>
                      <ImageIcon className="size-3.5 text-muted-foreground" />
                    </Label>
                    <MediaUploader
                      value={
                        config.imageUrl ?? config.coverImageUrl ?? config.backgroundImageUrl ?? ""
                      }
                      onChange={(url: string) => {
                        onUpdateConfig(
                          "coverImageUrl" in config
                            ? { coverImageUrl: url }
                            : "backgroundImageUrl" in config
                              ? { backgroundImageUrl: url }
                              : { imageUrl: url },
                        );
                      }}
                    />
                  </div>
                ) : null}
              </>
            )}

            {/* Garantia de 100% de editabilidade: fallback universal para campos adicionais do bloco */}
            <UniversalAutoSchemaContentFields
              blockType={selectedBlock.type}
              hasDedicatedSlot={Boolean(contentSlot)}
              config={config}
              defaultProps={blockDef?.defaultProps}
              onUpdateConfig={onUpdateConfig}
            />

            {/* Estúdio de Imagem quando houver URL de capa */}
            {onOpenPhotoStudio &&
              Boolean(config.imageUrl || config.coverImageUrl || config.backgroundImageUrl) && (
                <div className="pt-3 border-t border-border/40">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onOpenPhotoStudio}
                    className="w-full h-11 min-h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <ImageIcon className="size-4" />
                    <span>Ajustar Imagem no Photo Studio</span>
                  </Button>
                </div>
              )}

            {/* Opção secundária para edição em lote via Planilha */}
            {activeCollectionKey && onOpenCollectionSheet && (
              <div className="pt-4 border-t border-border/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">Edição em Lote</span>
                  <Badge variant="outline" className="text-2xs font-mono">
                    {activeCollectionCount} itens
                  </Badge>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onOpenCollectionSheet}
                  className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <TableIcon className="size-4" />
                  <span>Abrir em Planilha</span>
                </Button>
              </div>
            )}
          </div>
        )}

        {/* ── ABA 2: LAYOUT ── */}
        {activeTab === "layout" && (
          <div className="space-y-4">
            {/* Variante de Layout (Grade, Carrossel, Marquee, Mosaico, Lista) */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Variante de Layout</Label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "grid", label: "Grade" },
                    { id: "carousel", label: "Carrossel" },
                    { id: "marquee", label: "Marquee" },
                    { id: "mosaic", label: "Mosaico" },
                    { id: "list", label: "Lista" },
                  ] as const
                ).map((variant) => {
                  const activeVariant = styling.layoutVariant || config.layout || "grid";
                  const isSelected = activeVariant === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => {
                        onUpdateStyling({ layoutVariant: variant.id });
                        if (
                          "layout" in config ||
                          selectedBlock.type === "testimonials_social_proof" ||
                          selectedBlock.type === "trust_badges" ||
                          selectedBlock.type === "reputation_badges_strip" ||
                          selectedBlock.type === "media_gallery_mosaic"
                        ) {
                          onUpdateConfig({ layout: variant.id });
                        }
                      }}
                      className={cn(
                        "h-11 min-h-11 rounded-xl border text-xs font-bold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        isSelected
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border/60 hover:bg-muted text-muted-foreground",
                      )}
                    >
                      {variant.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Colunas na Grade (2 a 6 colunas) */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Colunas na Grade (Desktop)</Label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {([2, 3, 4, 5, 6] as const).map((cols) => {
                  const activeCols = styling.gridColumns ?? config.desktopColumns ?? 4;
                  const isSelected = Number(activeCols) === cols;
                  return (
                    <button
                      key={cols}
                      type="button"
                      onClick={() => {
                        onUpdateStyling({ gridColumns: cols });
                        if (
                          "desktopColumns" in config ||
                          selectedBlock.type === "trust_badges" ||
                          selectedBlock.type === "reputation_badges_strip"
                        ) {
                          onUpdateConfig({ desktopColumns: cols });
                        }
                      }}
                      className={cn(
                        "h-11 min-h-11 rounded-xl border text-xs font-bold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        isSelected
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border/60 hover:bg-muted text-muted-foreground",
                      )}
                    >
                      {cols}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Espaçamento Vertical */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Espaçamento Vertical (Padding Y)</Label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(["none", "sm", "md", "lg", "xl"] as const).map((pad) => (
                  <button
                    key={pad}
                    type="button"
                    onClick={() =>
                      onUpdateStyling({
                        paddingY: pad,
                        paddingTop: undefined,
                        paddingBottom: undefined,
                      })
                    }
                    className={cn(
                      "h-11 min-h-11 rounded-xl border text-xs font-bold uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      (styling.paddingY || "md") === pad && !styling.paddingTop && !styling.paddingBottom
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/60 hover:bg-muted text-muted-foreground",
                    )}
                  >
                    {pad}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="space-y-1">
                  <Label className="text-2xs text-muted-foreground">Padding Superior</Label>
                  <select
                    aria-label="Padding Superior"
                    value={styling.paddingTop || ""}
                    onChange={(e) =>
                      onUpdateStyling({
                        paddingTop: (e.target.value || undefined) as OmniBlockStyling["paddingTop"],
                      })
                    }
                    className="w-full h-11 min-h-11 px-2 rounded-lg border border-border bg-background text-xs"
                  >
                    <option value="">Herdar ({styling.paddingY || "md"})</option>
                    <option value="none">Nenhum (0)</option>
                    <option value="sm">Pequeno (SM)</option>
                    <option value="md">Médio (MD)</option>
                    <option value="lg">Grande (LG)</option>
                    <option value="xl">Extra (XL)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-2xs text-muted-foreground">Padding Inferior</Label>
                  <select
                    aria-label="Padding Inferior"
                    value={styling.paddingBottom || ""}
                    onChange={(e) =>
                      onUpdateStyling({
                        paddingBottom: (e.target.value || undefined) as OmniBlockStyling["paddingBottom"],
                      })
                    }
                    className="w-full h-11 min-h-11 px-2 rounded-lg border border-border bg-background text-xs"
                  >
                    <option value="">Herdar ({styling.paddingY || "md"})</option>
                    <option value="none">Nenhum (0)</option>
                    <option value="sm">Pequeno (SM)</option>
                    <option value="md">Médio (MD)</option>
                    <option value="lg">Grande (LG)</option>
                    <option value="xl">Extra (XL)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Largura Máxima do Contêiner (Contida vs Largura Total) */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Largura da Seção</Label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "7xl", label: "Contida (Padrão)" },
                    { id: "full", label: "Largura Total (100%)" },
                    { id: "xl", label: "Média (XL)" },
                    { id: "md", label: "Estreita (MD)" },
                  ] as const
                ).map((mw) => (
                  <button
                    key={mw.id}
                    type="button"
                    onClick={() => onUpdateStyling({ maxWidth: mw.id })}
                    className={cn(
                      "h-11 min-h-11 px-2 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      (styling.maxWidth || "7xl") === mw.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/60 hover:bg-muted text-muted-foreground",
                    )}
                  >
                    {mw.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Colunas Desktop */}
            {"desktopColumns" in config && (
              <div className="space-y-2">
                <Label className="text-xs font-bold text-foreground">Colunas no Desktop</Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[2, 3, 4, 6].map((cols) => (
                    <button
                      key={cols}
                      type="button"
                      onClick={() => onUpdateConfig({ desktopColumns: cols })}
                      className={cn(
                        "h-11 min-h-11 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        config.desktopColumns === cols
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border/60 hover:bg-muted text-muted-foreground",
                      )}
                    >
                      {cols} col
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Colunas Mobile */}
            {"mobileColumns" in config && (
              <div className="space-y-2">
                <Label className="text-xs font-bold text-foreground">Colunas no Mobile</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[1, 2, 4].map((cols) => (
                    <button
                      key={cols}
                      type="button"
                      onClick={() => onUpdateConfig({ mobileColumns: cols })}
                      className={cn(
                        "h-11 min-h-11 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        config.mobileColumns === cols
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border/60 hover:bg-muted text-muted-foreground",
                      )}
                    >
                      {cols} col
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Raio das Bordas */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Arredondamento dos Cantos</Label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(["none", "sm", "md", "xl"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onUpdateStyling({ borderRadius: r })}
                    className={cn(
                      "h-11 min-h-11 rounded-xl border text-xs font-bold uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      (styling.borderRadius || "xl") === r
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/60 hover:bg-muted text-muted-foreground",
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {/* Borda Divisória */}
            <div className="flex items-center justify-between pt-2 border-t border-border/40">
              <Label className="text-xs font-bold text-foreground">Borda Divisória na Seção</Label>
              <button
                type="button"
                onClick={() => onUpdateStyling({ border: !styling.border })}
                className={cn(
                  "h-11 min-h-11 px-4 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  styling.border
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border/60 text-muted-foreground hover:bg-muted",
                )}
              >
                {styling.border ? "Ativada" : "Desativada"}
              </button>
            </div>

            {/* Âncora de Navegação */}
            <div className="space-y-2 pt-2 border-t border-border/40">
              <Label className="text-xs font-bold text-foreground">ID de Âncora (Scroll Direct)</Label>
              <Input
                value={selectedBlock.sectionAnchorId || ""}
                onChange={(e) => {
                  const clean = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "");
                  if (onUpdateSectionAnchorId) {
                    onUpdateSectionAnchorId(clean);
                  } else {
                    onUpdateConfig({ sectionAnchorId: clean });
                  }
                }}
                placeholder="Ex: secao-ofertas"
                className="h-11 min-h-11 text-xs rounded-xl font-mono"
              />
            </div>

            {(selectedBlock.type === "site_header" || selectedBlock.type === "news_promethee_header") && (
              <div className="space-y-2 pt-2 border-t border-border/40">
                <Label className="text-xs font-bold text-foreground">Comportamento do Header no Scroll</Label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "scrolls_with_site", label: "Rola junto" },
                    { id: "freezes", label: "Fixo (Sticky)" },
                    { id: "disappears", label: "Some ao rolar" },
                    { id: "fades_out", label: "Esmaece ao rolar" },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onUpdateConfig({ headerScrollMode: mode.id })}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        (config.headerScrollMode || "freezes") === mode.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border/60 text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(selectedBlock.type === "site_header" || selectedBlock.type === "site_footer") && (
              <div className="space-y-2 pt-2 border-t border-border/40">
                <Label className="text-xs font-bold text-foreground">Menu CMS Vinculado</Label>
                <select
                  aria-label="Menu CMS Vinculado"
                  value={config.menuHandle || (selectedBlock.type === "site_footer" ? "footer_menu" : "header_nav")}
                  onChange={(e) => onUpdateConfig({ menuHandle: e.target.value })}
                  className="w-full h-11 min-h-11 px-3 rounded-xl border border-border bg-background text-xs text-foreground font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="header_nav">Cabeçalho Principal (header_nav)</option>
                  <option value="footer_menu">Rodapé Global (footer_menu)</option>
                  <option value="main-menu">Menu Institucional (main-menu)</option>
                  {(navigationMenus || []).map((menu: any) =>
                    menu?.handle &&
                    !["header_nav", "footer_menu", "main-menu"].includes(menu.handle) ? (
                      <option key={menu.id || menu.handle} value={menu.handle}>
                        {menu.title || menu.handle} ({menu.handle})
                      </option>
                    ) : null,
                  )}
                </select>
              </div>
            )}
          </div>
        )}

        {/* ── ABA 3: APARÊNCIA & SUPERFÍCIE ── */}
        {activeTab === "design" && (
          <div className="space-y-4">
            {/* Modo de Background da Seção */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Background da Seção</Label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "transparent", label: "Transparente / Padrão" },
                    { id: "solid", label: "Cor Sólida" },
                    { id: "gradient", label: "Gradiente" },
                    { id: "media", label: "Imagem / Vídeo" },
                  ] as const
                ).map((mode) => {
                  const inferredMode =
                    styling.backgroundMode ||
                    (styling.backgroundImageUrl || styling.backgroundVideoUrl
                      ? "media"
                      : styling.backgroundGradient
                        ? "gradient"
                        : styling.backgroundColor
                          ? "solid"
                          : "transparent");
                  const isActive = inferredMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        if (mode.id === "transparent") {
                          onUpdateStyling({
                            backgroundMode: "transparent",
                            backgroundColor: undefined,
                            backgroundGradient: undefined,
                            backgroundImageUrl: undefined,
                            backgroundVideoUrl: undefined,
                          });
                        } else if (mode.id === "solid") {
                          onUpdateStyling({
                            backgroundMode: "solid",
                            backgroundGradient: undefined,
                            backgroundImageUrl: undefined,
                            backgroundVideoUrl: undefined,
                          });
                        } else if (mode.id === "gradient") {
                          onUpdateStyling({
                            backgroundMode: "gradient",
                            backgroundGradient: styling.backgroundGradient || "soft",
                            backgroundImageUrl: undefined,
                            backgroundVideoUrl: undefined,
                          });
                        } else {
                          onUpdateStyling({
                            backgroundMode: "media",
                            backgroundOverlayOpacity: styling.backgroundOverlayOpacity ?? 35,
                            backgroundOverlayTone: styling.backgroundOverlayTone || "dark",
                          });
                        }
                      }}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        isActive
                          ? "border-primary text-primary bg-primary/10"
                          : "border-border/60 text-muted-foreground hover:bg-muted",
                      )}
                    >
                      <span className="truncate">{mode.label}</span>
                      {isActive && <Check className="size-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-border/40">
              <Label className="text-xs font-bold text-foreground">Superfície Semântica da Seção</Label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "default", label: "Padrão (Tema)" },
                    { id: "card", label: "Card Elevado" },
                    { id: "muted", label: "Cinza Suave" },
                    { id: "accent", label: "Destaque Suave" },
                  ] as const
                ).map((preset) => {
                  const currentSurface = styling.surfacePreset || "default";
                  const isActive = currentSurface === preset.id && !styling.backgroundColor;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onUpdateStyling({
                          surfacePreset: preset.id,
                          backgroundColor: undefined,
                        })
                      }
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        isActive
                          ? "border-primary text-primary bg-primary/10"
                          : "border-border/60 text-muted-foreground hover:bg-muted",
                      )}
                    >
                      <span>{preset.label}</span>
                      {isActive && <Check className="size-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Paleta Independente da Seção (Desacoplada do Waesy System) */}
            <div className="space-y-3 pt-2 border-t border-border/40">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-bold text-foreground">Paleta da Seção</Label>
                {(styling.backgroundColor ||
                  styling.textColor ||
                  styling.accentColor ||
                  styling.backgroundGradient ||
                  styling.textAlign ||
                  styling.fontFamily) && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateStyling({
                        backgroundColor: undefined,
                        textColor: undefined,
                        accentColor: undefined,
                        backgroundGradient: undefined,
                        textAlign: undefined,
                        fontFamily: undefined,
                      })
                    }
                    className="h-11 min-h-11 px-3 rounded-lg text-2xs font-bold text-primary hover:bg-primary/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    Restaurar Tema
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <ColorPicker
                  label="Fundo da Seção"
                  value={
                    styling.backgroundColor && !styling.backgroundColor.startsWith("bg-")
                      ? styling.backgroundColor
                      : ""
                  }
                  onChange={(next) =>
                    onUpdateStyling({
                      backgroundColor: next.trim() || undefined,
                      surfacePreset: undefined,
                    })
                  }
                />
                <ColorPicker
                  label="Cor do Texto"
                  value={
                    styling.textColor && !styling.textColor.startsWith("text-")
                      ? styling.textColor
                      : ""
                  }
                  onChange={(next) =>
                    onUpdateStyling({ textColor: next.trim() || undefined })
                  }
                />
                <ColorPicker
                  label="Cor de Destaque & CTA"
                  value={styling.accentColor || ""}
                  onChange={(next) =>
                    onUpdateStyling({ accentColor: next.trim() || undefined })
                  }
                />
              </div>

              {/* Imagem / Vídeo de Fundo da Seção, Overlay, Blur, Borda e Opacidade */}
              <div className="space-y-3 pt-3 border-t border-border/40">
                <Label className="text-xs font-bold text-foreground">
                  Mídia de Fundo, Overlay & Blur da Seção
                </Label>
                <MediaUploader
                  label="Imagem de Fundo da Seção"
                  value={styling.backgroundImageUrl || ""}
                  onChange={(url: string) =>
                    onUpdateStyling({
                      backgroundImageUrl: url || undefined,
                      backgroundMode: url ? "media" : styling.backgroundMode,
                    })
                  }
                />
                <div className="space-y-1">
                  <Label className="text-2xs text-muted-foreground">
                    Vídeo de Fundo (URL MP4 / WebM)
                  </Label>
                  <Input
                    value={styling.backgroundVideoUrl || ""}
                    onChange={(e) =>
                      onUpdateStyling({
                        backgroundVideoUrl: e.target.value.trim() || undefined,
                        backgroundMode: e.target.value.trim() ? "media" : styling.backgroundMode,
                      })
                    }
                    placeholder="https://.../video-fundo.mp4"
                    className="h-11 min-h-11 text-xs rounded-lg"
                  />
                </div>
                {(styling.backgroundImageUrl ||
                  styling.backgroundVideoUrl ||
                  styling.backgroundMode === "media") && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-2xs text-muted-foreground">Tom do Overlay</Label>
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
                              onClick={() => onUpdateStyling({ backgroundOverlayTone: tone.id })}
                              className={cn(
                                "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                                (styling.backgroundOverlayTone || "dark") === tone.id
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-border text-muted-foreground hover:bg-muted",
                              )}
                            >
                              {tone.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-2xs text-muted-foreground">
                          Intensidade Overlay ({styling.backgroundOverlayOpacity ?? 0}%)
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          max={95}
                          value={styling.backgroundOverlayOpacity ?? 0}
                          onChange={(e) =>
                            onUpdateStyling({
                              backgroundOverlayOpacity: Math.max(
                                0,
                                Math.min(95, Number(e.target.value) || 0),
                              ),
                            })
                          }
                          className="h-11 min-h-11 text-xs rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground">Desfoque (Blur)</Label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                        {(
                          [
                            { id: "none", label: "0" },
                            { id: "sm", label: "SM" },
                            { id: "md", label: "MD" },
                            { id: "lg", label: "LG" },
                          ] as const
                        ).map((blurOpt) => (
                          <button
                            key={blurOpt.id}
                            type="button"
                            onClick={() => onUpdateStyling({ backgroundBlur: blurOpt.id })}
                            className={cn(
                              "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                              (styling.backgroundBlur || "none") === blurOpt.id
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border text-muted-foreground hover:bg-muted",
                            )}
                          >
                            {blurOpt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                {styling.backgroundImageUrl && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground">Ajuste do Fundo</Label>
                      <select
                        value={styling.backgroundSize || "cover"}
                        onChange={(e) =>
                          onUpdateStyling({
                            backgroundSize: e.target.value as "cover" | "contain" | "auto",
                          })
                        }
                        className="w-full h-11 min-h-11 px-2 rounded-lg border border-border bg-background text-xs"
                      >
                        <option value="cover">Preencher (Cover)</option>
                        <option value="contain">Conter (Contain)</option>
                        <option value="auto">Original</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground">Posição</Label>
                      <select
                        value={styling.backgroundPosition || "center"}
                        onChange={(e) =>
                          onUpdateStyling({
                            backgroundPosition: e.target.value as "center" | "top" | "bottom",
                          })
                        }
                        className="w-full h-11 min-h-11 px-2 rounded-lg border border-border bg-background text-xs"
                      >
                        <option value="center">Centro</option>
                        <option value="top">Topo</option>
                        <option value="bottom">Base</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground">
                      Opacidade ({styling.opacity ?? 100}%)
                    </Label>
                    <Input
                      type="number"
                      min={10}
                      max={100}
                      value={styling.opacity ?? 100}
                      onChange={(e) =>
                        onUpdateStyling({
                          opacity: Math.max(10, Math.min(100, Number(e.target.value) || 100)),
                        })
                      }
                      className="h-11 min-h-11 text-xs rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground">Espessura da Borda</Label>
                    <select
                      value={styling.borderWidth || "0"}
                      onChange={(e) =>
                        onUpdateStyling({
                          borderWidth: e.target.value as "0" | "1" | "2" | "4",
                        })
                      }
                      className="w-full h-11 min-h-11 px-2 rounded-lg border border-border bg-background text-xs"
                    >
                      <option value="0">Sem borda</option>
                      <option value="1">1px Fina</option>
                      <option value="2">2px Média</option>
                      <option value="4">4px Destaque</option>
                    </select>
                  </div>
                </div>

                {styling.borderWidth && styling.borderWidth !== "0" && (
                  <ColorPicker
                    label="Cor da Borda"
                    value={styling.borderColor || ""}
                    onChange={(next) =>
                      onUpdateStyling({ borderColor: next.trim() || undefined })
                    }
                  />
                )}

                {/* Controles Avançados de Imagem, Logo & Mídia */}
                {blockHasMediaControls(selectedBlock.type, config, resolvedBlockDef?.defaultProps) && (
                  <div className="space-y-3 pt-3 border-t border-border/40">
                    <Label className="text-xs font-bold text-foreground block">
                      Controles de Imagem, Logo & Mídia
                    </Label>

                    {/* 1. Formato / Recorte */}
                    <div className="space-y-2">
                      <Label className="text-2xs text-muted-foreground">Formato / Recorte</Label>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { id: "original", label: "Original" },
                            { id: "square", label: "Quadrado 1:1" },
                            { id: "squircle", label: "Cantos Suaves" },
                            { id: "circle", label: "Redondo / Círculo" },
                            { id: "landscape", label: "Paisagem 16:9" },
                          ] as const
                        ).map((shape) => (
                          <button
                            key={shape.id}
                            type="button"
                            onClick={() => onUpdateStyling({ mediaShape: shape.id })}
                            className={cn(
                              "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                              (styling.mediaShape || "original") === shape.id
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border text-muted-foreground hover:bg-muted",
                            )}
                          >
                            {shape.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 2. Enquadramento */}
                    <div className="space-y-2">
                      <Label className="text-2xs text-muted-foreground">Enquadramento</Label>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { id: "contain" as const, label: "Conter (Logo inteiro)" },
                            { id: "cover" as const, label: "Preencher (Cover)" },
                          ] as const
                        ).map((fit) => (
                          <button
                            key={fit.id}
                            type="button"
                            onClick={() => onUpdateStyling({ mediaObjectFit: fit.id })}
                            className={cn(
                              "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                              (styling.mediaObjectFit || "contain") === fit.id
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border text-muted-foreground hover:bg-muted",
                            )}
                          >
                            {fit.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 3. Tamanho / Escala & Espaçamento */}
                    <div className="space-y-2">
                      <Label className="text-2xs text-muted-foreground">Tamanho da Mídia</Label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(
                          [
                            { id: "sm", label: "Pequeno" },
                            { id: "md", label: "Médio" },
                            { id: "lg", label: "Grande" },
                          ] as const
                        ).map((sz) => (
                          <button
                            key={sz.id}
                            type="button"
                            onClick={() => onUpdateStyling({ mediaSize: sz.id })}
                            className={cn(
                              "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                              (styling.mediaSize || "md") === sz.id
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border text-muted-foreground hover:bg-muted",
                            )}
                          >
                            {sz.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-2xs text-muted-foreground">Espaçamento entre Itens</Label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(
                          [
                            { id: "sm", label: "Compacto" },
                            { id: "md", label: "Médio" },
                            { id: "lg", label: "Amplo" },
                          ] as const
                        ).map((gapOpt) => (
                          <button
                            key={gapOpt.id}
                            type="button"
                            onClick={() => onUpdateStyling({ mediaGap: gapOpt.id })}
                            className={cn(
                              "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                              (styling.mediaGap || "md") === gapOpt.id
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border text-muted-foreground hover:bg-muted",
                            )}
                          >
                            {gapOpt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 4. Borda & Fundo do Item */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateStyling({
                            itemBorder: styling.itemBorder === false ? true : false,
                          })
                        }
                        className={cn(
                          "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          styling.itemBorder !== false
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {styling.itemBorder !== false ? "Com Borda" : "Sem Borda"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateStyling({
                            itemBackgroundMode:
                              (styling.itemBackgroundMode || "filled") === "filled"
                                ? "transparent"
                                : "filled",
                          })
                        }
                        className={cn(
                          "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          (styling.itemBackgroundMode || "filled") === "transparent"
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {(styling.itemBackgroundMode || "filled") === "transparent"
                          ? "Fundo Transparente"
                          : "Fundo Preenchido"}
                      </button>
                    </div>

                    {styling.itemBorder !== false && (
                      <div className="space-y-2">
                        <div className="space-y-1">
                          <Label className="text-2xs text-muted-foreground">Espessura da Borda do Item</Label>
                          <select
                            aria-label="Espessura da Borda do Item"
                            value={styling.itemBorderWidth || "1"}
                            onChange={(e) =>
                              onUpdateStyling({
                                itemBorderWidth: e.target.value as "0" | "1" | "2" | "4",
                              })
                            }
                            className="w-full h-11 min-h-11 px-2 rounded-lg border border-border bg-background text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <option value="1">1px Fina</option>
                            <option value="2">2px Média</option>
                            <option value="4">4px Destaque</option>
                          </select>
                        </div>
                        <ColorPicker
                          label="Cor da Borda do Item"
                          value={styling.itemBorderColor || ""}
                          onChange={(next) =>
                            onUpdateStyling({ itemBorderColor: next.trim() || undefined })
                          }
                        />
                      </div>
                    )}

                    {/* 5. Opacidade da Mídia (30% - 100%) & Monocromático */}
                    <div className="grid grid-cols-2 gap-2 items-end">
                      <div className="space-y-1">
                        <Label className="text-2xs text-muted-foreground">
                          Opacidade da Mídia ({styling.mediaOpacity ?? 100}%)
                        </Label>
                        <Input
                          type="number"
                          min={30}
                          max={100}
                          value={styling.mediaOpacity ?? 100}
                          onChange={(e) =>
                            onUpdateStyling({
                              mediaOpacity: Math.max(
                                30,
                                Math.min(100, Number(e.target.value) || 100),
                              ),
                            })
                          }
                          className="h-11 min-h-11 text-xs rounded-lg"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateStyling({ mediaMonochrome: !styling.mediaMonochrome })
                        }
                        className={cn(
                          "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          styling.mediaMonochrome
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {styling.mediaMonochrome ? "Monocromático Ativo" : "Monocromático"}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Background Global da Página */}
              {onUpdateGlobalTheme && (
                <div className="space-y-3 pt-3 border-t border-border/40">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-bold text-foreground">
                      Background Global da Página
                    </Label>
                    {onApplyBrandKit && (
                      <button
                        type="button"
                        onClick={() => void onApplyBrandKit()}
                        className="h-11 min-h-11 px-3 rounded-lg text-2xs font-bold text-primary hover:bg-primary/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        Aplicar Brand Kit
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: "solid", label: "Sólido" },
                        { id: "gradient", label: "Gradiente" },
                        { id: "media", label: "Imagem / Vídeo" },
                      ] as const
                    ).map((mode) => {
                      const inferredGlobalMode =
                        documentTheme?.backgroundMode === "image" ||
                        documentTheme?.backgroundMode === "media" ||
                        documentTheme?.backgroundImageUrl ||
                        documentTheme?.backgroundVideoUrl
                          ? "media"
                          : documentTheme?.backgroundMode === "gradient" ||
                              documentTheme?.backgroundGradient
                            ? "gradient"
                            : "solid";
                      const isActiveGlobal = inferredGlobalMode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            if (mode.id === "solid") {
                              onUpdateGlobalTheme({
                                backgroundMode: "solid",
                                backgroundGradient: undefined,
                                backgroundImageUrl: undefined,
                                backgroundVideoUrl: undefined,
                              });
                            } else if (mode.id === "gradient") {
                              onUpdateGlobalTheme({
                                backgroundMode: "gradient",
                                backgroundGradient:
                                  documentTheme?.backgroundGradient ||
                                  "linear-gradient(135deg, color-mix(in srgb, var(--primary) 14%, var(--background)) 0%, var(--background) 100%)",
                                backgroundImageUrl: undefined,
                                backgroundVideoUrl: undefined,
                              });
                            } else {
                              onUpdateGlobalTheme({
                                backgroundMode: "media",
                                backgroundGradient: undefined,
                                backgroundOverlayOpacity:
                                  documentTheme?.backgroundOverlayOpacity ?? 30,
                                backgroundOverlayTone:
                                  documentTheme?.backgroundOverlayTone || "dark",
                              });
                            }
                          }}
                          className={cn(
                            "h-11 min-h-11 px-2 rounded-lg border text-2xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                            isActiveGlobal
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border text-muted-foreground hover:bg-muted",
                          )}
                        >
                          {mode.label}
                        </button>
                      );
                    })}
                  </div>
                  <ColorPicker
                    label="Cor de Fundo Global"
                    value={documentTheme?.backgroundColor || ""}
                    onChange={(next) =>
                      onUpdateGlobalTheme({
                        backgroundColor: next.trim() || undefined,
                        backgroundMode: "solid",
                      })
                    }
                  />
                  {documentTheme?.backgroundMode === "gradient" && (
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground">Gradiente Global (CSS)</Label>
                      <Input
                        value={documentTheme?.backgroundGradient || ""}
                        onChange={(e) =>
                          onUpdateGlobalTheme({
                            backgroundMode: "gradient",
                            backgroundGradient: e.target.value || undefined,
                          })
                        }
                        placeholder="linear-gradient(135deg, ...)"
                        className="h-11 min-h-11 text-xs font-mono rounded-lg"
                      />
                    </div>
                  )}
                  <MediaUploader
                    label="Imagem de Fundo Global da Página"
                    value={documentTheme?.backgroundImageUrl || ""}
                    onChange={(url: string) =>
                      onUpdateGlobalTheme({
                        backgroundImageUrl: url || undefined,
                        backgroundMode: url || documentTheme?.backgroundVideoUrl ? "media" : "solid",
                      })
                    }
                  />
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground">
                      Vídeo de Fundo Global (MP4 / WebM)
                    </Label>
                    <Input
                      value={documentTheme?.backgroundVideoUrl || ""}
                      onChange={(e) =>
                        onUpdateGlobalTheme({
                          backgroundVideoUrl: e.target.value.trim() || undefined,
                          backgroundMode:
                            e.target.value.trim() || documentTheme?.backgroundImageUrl
                              ? "media"
                              : "solid",
                        })
                      }
                      placeholder="https://.../fundo-global.mp4"
                      className="h-11 min-h-11 text-xs rounded-lg"
                    />
                  </div>
                  {(documentTheme?.backgroundImageUrl ||
                    documentTheme?.backgroundVideoUrl ||
                    documentTheme?.backgroundGradient) && (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-2xs text-muted-foreground">
                            Overlay Global ({documentTheme?.backgroundOverlayOpacity ?? 0}%)
                          </Label>
                          <Input
                            type="number"
                            min={0}
                            max={90}
                            value={documentTheme?.backgroundOverlayOpacity ?? 0}
                            onChange={(e) =>
                              onUpdateGlobalTheme({
                                backgroundOverlayOpacity: Math.max(
                                  0,
                                  Math.min(90, Number(e.target.value) || 0),
                                ),
                              })
                            }
                            className="h-11 min-h-11 text-xs rounded-lg"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-2xs text-muted-foreground">Tom do Overlay</Label>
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
                                onClick={() =>
                                  onUpdateGlobalTheme({ backgroundOverlayTone: tone.id })
                                }
                                className={cn(
                                  "h-11 min-h-11 rounded-lg border text-2xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                                  (documentTheme?.backgroundOverlayTone || "dark") === tone.id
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
                        <Label className="text-2xs text-muted-foreground">Blur Global</Label>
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
                              onClick={() => onUpdateGlobalTheme({ backgroundBlur: b.id })}
                              className={cn(
                                "h-11 min-h-11 rounded-lg border text-2xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                                (documentTheme?.backgroundBlur || "none") === b.id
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
                  {documentTheme?.backgroundImageUrl && (
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-2xs text-muted-foreground">Imagem Fixa ao Rolar</Label>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateGlobalTheme({
                            backgroundFixed: !documentTheme.backgroundFixed,
                          })
                        }
                        className={cn(
                          "h-11 min-h-11 px-3 rounded-lg border text-2xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          documentTheme.backgroundFixed
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {documentTheme.backgroundFixed ? "Fixa" : "Rola junto"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Gradiente & Atmosfera da Seção */}
            <div className="space-y-2 pt-2 border-t border-border/40">
              <Label className="text-xs font-bold text-foreground">Gradiente de Fundo</Label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: "none", label: "Sólido" },
                  { id: "soft", label: "Suave" },
                  { id: "vivid", label: "Destaque" },
                  { id: "dark_scrim", label: "Contraste" },
                ].map((grad) => {
                  const isActive = (styling.backgroundGradient || "none") === grad.id;
                  return (
                    <button
                      key={grad.id}
                      type="button"
                      onClick={() =>
                        onUpdateStyling({
                          backgroundGradient: grad.id === "none" ? undefined : grad.id,
                        })
                      }
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        isActive
                          ? "border-primary text-primary bg-primary/10"
                          : "border-border/60 text-muted-foreground hover:bg-muted",
                      )}
                    >
                      <span>{grad.label}</span>
                      {isActive && <Check className="size-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tipografia & Alinhamento Independentes da Seção */}
            <div className="space-y-3 pt-2 border-t border-border/40">
              <div className="space-y-2">
                <Label htmlFor="inspector-section-font" className="text-xs font-bold text-foreground">
                  Tipografia da Seção
                </Label>
                <select
                  id="inspector-section-font"
                  value={styling.fontFamily || "inherit"}
                  onChange={(e) =>
                    onUpdateStyling({
                      fontFamily: e.target.value === "inherit" ? undefined : e.target.value,
                    })
                  }
                  className="w-full h-11 min-h-11 rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="inherit">Herdar do Tema do Site</option>
                  <option value="Inter, sans-serif">Inter (Clean Sans)</option>
                  <option value="'Plus Jakarta Sans', sans-serif">Plus Jakarta Sans</option>
                  <option value="'Space Grotesk', sans-serif">Space Grotesk (Geométrica)</option>
                  <option value="'Playfair Display', Georgia, serif">Playfair Display (Editorial)</option>
                  <option value="'JetBrains Mono', monospace">JetBrains Mono (Técnica)</option>
                </select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-bold text-foreground">Alinhamento do Conteúdo</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: "left", label: "Esq.", Icon: AlignLeft },
                      { id: "center", label: "Centro", Icon: AlignCenter },
                      { id: "right", label: "Dir.", Icon: AlignRight },
                    ] as const
                  ).map((align) => {
                    const isActive = styling.textAlign === align.id;
                    return (
                      <button
                        key={align.id}
                        type="button"
                        onClick={() =>
                          onUpdateStyling({
                            textAlign: isActive ? undefined : align.id,
                          })
                        }
                        className={cn(
                          "h-11 min-h-11 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          isActive
                            ? "border-primary text-primary bg-primary/10"
                            : "border-border/60 text-muted-foreground hover:bg-muted",
                        )}
                      >
                        <align.Icon className="size-3.5 shrink-0" />
                        <span>{align.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Sombra & Borda da Seção */}
            <div className="space-y-2 pt-2 border-t border-border/40">
              <Label className="text-xs font-bold text-foreground">Elevação & Borda</Label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: "none", label: "Sem Sombra (Plano)" },
                  { id: "md", label: "Sombra Suave (HIG)" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onUpdateStyling({ shadow: s.id as any })}
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      (styling.shadow || "none") === s.id
                        ? "border-primary text-primary bg-primary/10"
                        : "border-border/60 text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <span>{s.label}</span>
                    {(styling.shadow || "none") === s.id && <Check className="size-3.5" />}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onUpdateStyling({ border: !styling.border })}
                className={cn(
                  "w-full h-11 min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  styling.border
                    ? "border-primary text-primary bg-primary/10"
                    : "border-border/60 text-muted-foreground hover:bg-muted",
                )}
              >
                <span>Borda Delimitadora</span>
                {styling.border && <Check className="size-3.5" />}
              </button>
            </div>
          </div>
        )}

        {/* ── ABA 4: DADOS & DATA BINDING ── */}
        {activeTab === "data" && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-muted/40 border border-border/60 space-y-1">
              <span className="text-xs font-bold text-foreground flex items-center gap-2">
                <Database className="size-3.5 text-primary" />
                <span>Origem dos Dados (Data Binding)</span>
              </span>
              <p className="text-2xs text-muted-foreground">
                Vincule este bloco a coleções reais com filtros, ordenação e escopo de tenant.
              </p>
            </div>

            {/* Chaveador Manual vs Dinâmico */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Modo de Alimentação</Label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: "manual", label: "Itens Manuais" },
                  { id: "dynamic", label: "Banco de Dados" },
                ].map((m) => {
                  const isModeActive =
                    m.id === "dynamic" ? isDynamicFeeding : !isDynamicFeeding;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (m.id === "manual") {
                          onUpdateConfig({ dataSource: "manual" });
                          onUpdateBinding({ ...binding, entity: undefined });
                        } else {
                          const ds = getDynamicDataSourceForBlock(selectedBlock.type);
                          const defaultEntity =
                            ds === "store_reviews" ? "reviews" : binding.entity || "products";
                          onUpdateConfig({ dataSource: ds });
                          onUpdateBinding({
                            ...binding,
                            entity: defaultEntity,
                            limit: binding.limit || 12,
                            sort: binding.sort || "recent",
                          });
                        }
                      }}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        isModeActive
                          ? "border-primary text-primary bg-primary/10"
                          : "border-border/60 text-muted-foreground hover:bg-muted",
                      )}
                    >
                      <span>{m.label}</span>
                      {isModeActive && <Check className="size-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Configurações de Entidade se for Dinâmico */}
            {isDynamicFeeding && (
              <div className="space-y-3 pt-2 border-t border-border/40 animate-in fade-in">
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Entidade Vinculada</Label>
                  <select
                    aria-label="Entidade Vinculada"
                    value={binding.entity || "products"}
                    onChange={(e) => {
                      const nextEntity = e.target.value as any;
                      onUpdateBinding({ ...binding, entity: nextEntity });
                      if (selectedBlock.type === "vitrine_ecosystem_rail") {
                        if (
                          nextEntity === "events" ||
                          nextEntity === "jobs" ||
                          nextEntity === "stores" ||
                          nextEntity === "hotpages"
                        ) {
                          onUpdateConfig({ moduleType: nextEntity, dataSource: "live_ecosystem" });
                        }
                      }
                    }}
                    className="w-full h-11 min-h-11 px-3 rounded-xl border border-border bg-background text-xs text-foreground font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="products">Produtos & Catálogo</option>
                    <option value="stores">Lojas & Empresas Verificadas</option>
                    <option value="classifieds">Classificados & Turismo</option>
                    <option value="news">Notícias & Artigos</option>
                    <option value="events">Agenda de Eventos</option>
                    <option value="jobs">Vagas de Emprego</option>
                    <option value="banners">Banners de Campanha</option>
                    <option value="posts">Publicações Sociais</option>
                    <option value="reviews">Avaliações Reais da Loja</option>
                    <option value="hotpages">Campanhas e Categorias</option>
                    <option value="flyers">Stories & Encartes</option>
                    <option value="cms_collection">Coleção CMS Dinâmica</option>
                  </select>
                </div>

                {(binding.entity === "cms_collection" || selectedBlock.type === "cms_collection_grid") && (
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground">Coleção CMS de Origem</Label>
                    <select
                      aria-label="Coleção CMS de Origem"
                      value={binding.cmsCollectionSlug || config.collectionSlug || ""}
                      onChange={(e) => {
                        const slug = e.target.value;
                        onUpdateBinding({ ...binding, entity: "cms_collection", cmsCollectionSlug: slug });
                        onUpdateConfig({ collectionSlug: slug });
                      }}
                      className="w-full h-11 min-h-11 px-3 rounded-xl border border-border bg-background text-xs text-foreground font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <option value="">Selecionar coleção...</option>
                      {(cmsCollections || []).map((col: any) => (
                        <option key={col.id || col.slug} value={col.slug}>
                          {col.name} ({col.slug})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground">Limite de Itens</Label>
                    <NumericField
                      min={1}
                      max={50}
                      fallbackValue={12}
                      value={binding.limit || 12}
                      onChange={(val) => {
                        onUpdateBinding({ ...binding, limit: val });
                        if ("maxItems" in config) onUpdateConfig({ maxItems: val });
                      }}
                      aria-label="Limite de Itens"
                      className="h-11 min-h-11 text-xs rounded-xl font-bold"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground">Ordenação</Label>
                    <select
                      aria-label="Critério de Ordenação"
                      value={binding.sort || "recent"}
                      onChange={(e) => onUpdateBinding({ ...binding, sort: e.target.value as any })}
                      className="w-full h-11 min-h-11 px-3 rounded-xl border border-border bg-background text-xs text-foreground font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <option value="recent">Mais Recentes</option>
                      <option value="popular">Mais Populares</option>
                      <option value="highlight">Destaques</option>
                      <option value="price_asc">Menor Preço</option>
                      <option value="price_desc">Maior Preço</option>
                      <option value="alpha">Alfabética (A-Z)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold text-foreground">Filtro de Categoria / Tag</Label>
                  <Input
                    value={binding.categoryFilter || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateBinding({ ...binding, categoryFilter: val || undefined });
                      if ("categoryFilter" in config) onUpdateConfig({ categoryFilter: val });
                    }}
                    placeholder="Ex: bebidas, pizza, destaque (vazio = todas)"
                    className="h-11 min-h-11 text-xs rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground">Filtro de Cidade</Label>
                    <Input
                      value={binding.cityFilter || ""}
                      onChange={(e) =>
                        onUpdateBinding({ ...binding, cityFilter: e.target.value || undefined })
                      }
                      placeholder="Todas as cidades"
                      className="h-11 min-h-11 text-xs rounded-xl"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-foreground">Visibilidade dos Dados</Label>
                    <select
                      aria-label="Visibilidade dos Dados"
                      value={binding.tenantScope || "current_store"}
                      onChange={(e) =>
                        onUpdateBinding({ ...binding, tenantScope: e.target.value as any })
                      }
                      className="w-full h-11 min-h-11 px-3 rounded-xl border border-border bg-background text-xs text-foreground font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <option value="current_store">Loja Atual</option>
                      <option value="platform_wide">Rede / Plataforma</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <Label className="text-xs font-bold text-foreground">Apenas Verificados</Label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBinding({ ...binding, onlyVerified: !binding.onlyVerified })
                    }
                    className={cn(
                      "h-11 min-h-11 px-4 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      binding.onlyVerified
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/60 text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {binding.onlyVerified ? "Sim (Verificados)" : "Todos"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── ABA 5: COMPORTAMENTO, ANIMAÇÃO & AGENDAMENTO (B.29) ── */}
        {activeTab === "interactions" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Animação de Entrada</Label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: "none", label: "Nenhuma" },
                  { id: "fade", label: "Fade In Suave" },
                  { id: "slide-up", label: "Slide Up" },
                  { id: "zoom-in", label: "Zoom In" },
                ].map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onUpdateStyling({ scrollAnimation: a.id as any })}
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      (styling.scrollAnimation || "none") === a.id
                        ? "border-primary text-primary bg-primary/10"
                        : "border-border/60 text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <span>{a.label}</span>
                    {(styling.scrollAnimation || "none") === a.id && <Check className="size-3.5" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Atraso da Animação (ms)</Label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[0, 100, 200, 300].map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    onClick={() => onUpdateStyling({ animationDelayMs: ms })}
                    className={cn(
                      "h-11 min-h-11 rounded-xl border text-xs font-bold font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      (styling.animationDelayMs || 0) === ms
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/60 text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {ms}ms
                  </button>
                ))}
              </div>
            </div>

            {/* Programação Temporal de Campanha (Invariante B.29) */}
            <div className="space-y-3 pt-3 border-t border-border/40">
              <Label className="text-xs font-bold text-foreground block">
                Agendamento Temporal da Seção
              </Label>
              <div className="space-y-2">
                <span className="text-2xs text-muted-foreground font-semibold block">
                  Exibir a partir de (Início)
                </span>
                <Input
                  type="datetime-local"
                  value={typeof config.startsAt === "string" ? config.startsAt.slice(0, 16) : ""}
                  onChange={(e) =>
                    onUpdateConfig({
                      startsAt: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                    })
                  }
                  className="h-11 min-h-11 text-xs rounded-xl font-mono"
                />
              </div>
              <div className="space-y-2">
                <span className="text-2xs text-muted-foreground font-semibold block">
                  Ocultar / Auto-arquivar em (Fim)
                </span>
                <Input
                  type="datetime-local"
                  value={typeof config.endsAt === "string" ? config.endsAt.slice(0, 16) : ""}
                  onChange={(e) => {
                    const iso = e.target.value ? new Date(e.target.value).toISOString() : undefined;
                    onUpdateConfig({ endsAt: iso, autoArchiveAt: iso });
                  }}
                  className="h-11 min-h-11 text-xs rounded-xl font-mono"
                />
              </div>
            </div>
          </div>
        )}

        {/* ── ABA 6: AVANÇADO, VISIBILIDADE & SUBESTADOS ── */}
        {activeTab === "responsive" && (
          <div className="space-y-4">
            {/* Visibilidade Geral do Bloco */}
            {onToggleHidden && (
              <div className="flex items-center justify-between pb-3 border-b border-border/40">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-foreground">Status na Página</Label>
                  <p className="text-2xs text-muted-foreground">
                    Oculte temporariamente sem excluir a seção.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleHidden(!selectedBlock.isHidden)}
                  className={cn(
                    "h-11 min-h-11 px-4 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    selectedBlock.isHidden
                      ? "border-destructive/40 bg-destructive/10 text-destructive"
                      : "border-primary bg-primary/10 text-primary",
                  )}
                >
                  {selectedBlock.isHidden ? (
                    <>
                      <EyeOff className="size-3.5" />
                      <span>Oculto</span>
                    </>
                  ) : (
                    <>
                      <Eye className="size-3.5" />
                      <span>Visível</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Visibilidade por Dispositivo */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Visibilidade por Dispositivo</Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { id: "all", label: "Todos" },
                  { id: "desktop_only", label: "Apenas PC" },
                  { id: "mobile_only", label: "Apenas Mobile" },
                ].map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onUpdateStyling({ deviceVisibility: v.id as any })}
                    className={cn(
                      "h-11 min-h-11 rounded-xl border text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                      (styling.deviceVisibility || "all") === v.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/60 hover:bg-muted text-muted-foreground",
                    )}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Segmentação por Cidade (Localidade Alvo CANONICAL_CITIES) */}
            <div className="space-y-2 pt-2 border-t border-border/40">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-bold text-foreground flex items-center gap-2">
                  <MapPin className="size-3.5 text-primary" aria-hidden="true" />
                  Localidade Alvo
                </Label>
                <Badge variant="outline" className="text-2xs font-mono">
                  {config.cityFilter || config.city_filter || binding.cityFilter || "Global"}
                </Badge>
              </div>
              <Select
                value={String(config.cityFilter || config.city_filter || binding.cityFilter || "all")}
                onValueChange={(val) =>
                  onUpdateConfig({
                    cityFilter: val === "all" ? undefined : val,
                    city_filter: val === "all" ? undefined : val,
                  })
                }
              >
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <SelectValue placeholder="Selecione a cidade" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  <SelectItem value="all">Todas as Cidades (Global)</SelectItem>
                  {CANONICAL_CITIES.map((c) => (
                    <SelectItem key={c.id} value={c.name} className="text-xs">
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Subestados (ex: Menu/Drawer Aberto ou Fechado) */}
            {capabilities.substates && capabilities.substates.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border/40">
                <Label className="text-xs font-bold text-foreground flex items-center justify-between">
                  <span>Subestado Visual do Componente</span>
                  <Sliders className="size-3.5 text-primary" />
                </Label>
                <p className="text-2xs text-muted-foreground">
                  Alterne entre os subestados internos do componente para inspecionar elementos ocultos.
                </p>
                <div className="space-y-2">
                  {capabilities.substates.map((sub) => {
                    const isSubActive = selectedBlock.activeSubstate === sub;
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => onUpdateSubstate?.(sub)}
                        className={cn(
                          "w-full h-11 min-h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          isSubActive
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border/60 hover:bg-muted text-muted-foreground",
                        )}
                      >
                        <span className="capitalize">{sub.replace(/_/g, " ")}</span>
                        {isSubActive && <Check className="size-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
