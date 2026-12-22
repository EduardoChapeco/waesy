/**
 * ServiceTileAndButtonInspector.tsx — Inspetor P0 de Botões, ServiceTiles (CVC/Uber) e Botões Globais (Wix).
 * - Upload individual por item via ImageUpload (store-assets, sem SVG, AssetRef por ID).
 * - Controles reais sem opções mortas: apresentação, fit, aspectRatio, tamanho, orientação,
 *   ponto focal X/Y, rótulo, subtítulo, selo, acessibilidade, ação e override local com reset.
 */

import React, { useState } from "react";
import { RotateCcw, Trash2, ArrowUp, ArrowDown, Copy, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ImageUpload } from "@/components/ui/image-upload";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";
import type {
  AppAction,
  AppAssetMeta,
  AppButtonShape,
  AppButtonStyleConfig,
  AppThemeConfig,
  ButtonElementProps,
  NodeStyleOverrides,
  ScreenDefinition,
  ServiceTileProps,
  VisualNode,
} from "../../model/app-document.schema";
import { createStableNodeId } from "../../model/app-document.commands";
import type { EditorStore } from "../state/editor-store";

const PRESENTATION_OPTIONS: Array<{ value: ServiceTileProps["presentation"]; label: string }> = [
  { value: "image_text", label: "Imagem + Texto" },
  { value: "icon_text", label: "Ícone + Texto" },
  { value: "image_only", label: "Só Imagem" },
  { value: "thumbnail_card", label: "Card Foto" },
  { value: "background_overlay", label: "Fundo + Texto" },
  { value: "text_only", label: "Só Texto" },
];

const ORIENTATION_OPTIONS: Array<{ value: ServiceTileProps["orientation"]; label: string }> = [
  { value: "top", label: "Acima" },
  { value: "bottom", label: "Abaixo" },
  { value: "left", label: "Esquerda" },
  { value: "right", label: "Direita" },
];

const SURFACE_OPTIONS: Array<{ value: ServiceTileProps["surfaceStyle"]; label: string }> = [
  { value: "squircle", label: "Squircle" },
  { value: "soft_pill", label: "Circular" },
  { value: "outlined", label: "Borda" },
  { value: "filled", label: "Destaque" },
  { value: "flat", label: "Plano" },
];

const ASPECT_OPTIONS: Array<{ value: ServiceTileProps["aspectRatio"]; label: string }> = [
  { value: "1/1", label: "1:1" },
  { value: "4/3", label: "4:3" },
  { value: "16/9", label: "16:9" },
  { value: "3/4", label: "3:4" },
];

const ICON_CHOICES = [
  { value: "Plane", label: "Avião" },
  { value: "Bed", label: "Hotel" },
  { value: "Ship", label: "Cruzeiro" },
  { value: "Compass", label: "Roteiro" },
  { value: "Car", label: "Carro" },
  { value: "Ticket", label: "Ingresso" },
  { value: "ShoppingBag", label: "Loja" },
  { value: "Calendar", label: "Agenda" },
  { value: "MapPin", label: "Local" },
  { value: "Chat", label: "Atendimento" },
  { value: "Sparkles", label: "Destaque" },
];

export interface ServiceTileInspectorProps {
  store: EditorStore;
  node: Extract<VisualNode, { type: "service_tile" }>;
  parentNodeId?: string | null;
  screenId: string;
  screens: ScreenDefinition[];
  assets: Record<string, AppAssetMeta>;
}

export function ServiceTileInspector({
  store,
  node,
  parentNodeId,
  screenId,
  screens,
  assets,
}: ServiceTileInspectorProps) {
  const { props } = node;
  const currentAsset = props.imageAssetId ? assets[props.imageAssetId] : null;
  const currentImageUrl = currentAsset?.url || props.imageUrl || "";
  const focalX = props.focalPoint?.x ?? 50;
  const focalY = props.focalPoint?.y ?? 50;
  const hasLocalStyle = Boolean(node.style && Object.keys(node.style).length > 0);

  const patchProps = (patch: Partial<ServiceTileProps>, coalesceKey?: string) => {
    store.dispatch(
      { type: "set_node_props", nodeId: node.id, patch },
      coalesceKey ? { coalesceKey: `${node.id}:${coalesceKey}` } : undefined,
    );
  };

  const patchStyle = (patch: Partial<NodeStyleOverrides>) => {
    store.dispatch({ type: "set_node_style", nodeId: node.id, patch });
  };

  const handleImageUploaded = (url: string) => {
    const clean = url.trim();
    if (!clean) {
      patchProps({ imageAssetId: null, imageUrl: null });
      return;
    }
    const assetId = createStableNodeId("asset_tile");
    store.dispatch({
      type: "register_asset",
      asset: {
        id: assetId,
        url: clean,
        mimeType: clean.endsWith(".png") ? "image/png" : clean.endsWith(".jpg") || clean.endsWith(".jpeg") ? "image/jpeg" : "image/webp",
        alt: props.label || "Serviço",
        isDecorative: false,
      },
    });
    patchProps({
      imageAssetId: assetId,
      imageUrl: clean,
      presentation:
        props.presentation === "icon_text" || props.presentation === "text_only"
          ? "image_text"
          : props.presentation,
    });
  };

  const handleActionKindChange = (kind: string) => {
    let nextAction: AppAction = { type: "none" };
    if (kind === "navigate_screen") {
      nextAction = { type: "navigate_screen", screenId: screens[0]?.id || "home" };
    } else if (kind === "open_sheet") {
      nextAction = { type: "open_sheet", sheetId: "quoter" };
    } else if (kind === "whatsapp") {
      nextAction = { type: "whatsapp", phone: "" };
    } else if (kind === "external_url") {
      nextAction = { type: "external_url", url: "https://", openInNewTab: true };
    }
    patchProps({ action: nextAction });
  };

  return (
    <div data-testid="service-tile-inspector" className="space-y-5 p-4 text-foreground">
      {/* Cabeçalho do Elemento */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/60">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold truncate">{props.label || "Item de Serviço"}</h3>
            <Badge variant={hasLocalStyle ? "secondary" : "outline"} className="text-xs">
              {hasLocalStyle ? "Local" : "Herdado"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">Tile com mídia e ação individual</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            variant="ghost"
            aria-label="Duplicar item"
            onClick={() =>
              store.dispatch({
                type: "duplicate_node",
                screenId,
                nodeId: node.id,
                parentNodeId,
                idPrefix: "tile",
              })
            }
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Copy className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            aria-label="Excluir item"
            onClick={() =>
              store.dispatch({
                type: "remove_node",
                screenId,
                nodeId: node.id,
                parentNodeId,
              })
            }
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-destructive hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      {/* 1. Conteúdo */}
      <section className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Conteúdo</p>
        <div className="space-y-2">
          <Label htmlFor={`tile-label-${node.id}`} className="text-xs font-semibold">
            Rótulo
          </Label>
          <Input
            id={`tile-label-${node.id}`}
            value={props.label}
            onChange={(e) => patchProps({ label: e.target.value }, "label")}
            placeholder="Ex: Pacotes, Hotéis, Cruzeiros"
            className="h-9 rounded-lg text-xs"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`tile-subtitle-${node.id}`} className="text-xs font-semibold">
            Subtítulo (opcional)
          </Label>
          <Input
            id={`tile-subtitle-${node.id}`}
            value={props.subtitle || ""}
            onChange={(e) => patchProps({ subtitle: e.target.value || undefined }, "subtitle")}
            placeholder="Descrição curta"
            className="h-9 rounded-lg text-xs"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`tile-badge-${node.id}`} className="text-xs font-semibold">
            Selo / Destaque (opcional)
          </Label>
          <Input
            id={`tile-badge-${node.id}`}
            value={props.badgeText || ""}
            onChange={(e) => patchProps({ badgeText: e.target.value || undefined }, "badge")}
            placeholder="Ex: Novo, Promo"
            className="h-9 rounded-lg text-xs"
          />
        </div>
      </section>

      {/* 2. Mídia / Ilustração Individual (P0 CVC) */}
      <section className="space-y-3 pt-3 border-t border-border/60">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Mídia & Apresentação
        </p>

        <div className="grid grid-cols-2 gap-2">
          {PRESENTATION_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => patchProps({ presentation: opt.value })}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                props.presentation === opt.value
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {props.presentation !== "text_only" && props.presentation !== "icon_text" && (
          <div className="space-y-2">
            <Label className="text-xs font-semibold">Imagem ou Ilustração Própria (PNG/WebP/JPG)</Label>
            <ImageUpload
              value={currentImageUrl}
              onChange={handleImageUploaded}
              onRemove={() => patchProps({ imageAssetId: null, imageUrl: null })}
              bucket="store-assets"
              aspectPreset={props.aspectRatio === "4/3" ? "classified" : props.aspectRatio === "16/9" ? "widescreen" : "square"}
              accept="image/png, image/jpeg, image/webp, image/avif"
              label="Enviar imagem deste item"
            />
          </div>
        )}

        {props.presentation === "icon_text" && (
          <div className="space-y-2">
            <Label className="text-xs font-semibold">Ícone da Biblioteca</Label>
            <Select
              value={props.iconName || "Sparkles"}
              onValueChange={(v) => patchProps({ iconName: v })}
            >
              <SelectTrigger className="h-9 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ICON_CHOICES.map((ic) => (
                  <SelectItem key={ic.value} value={ic.value}>
                    {ic.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Enquadramento</Label>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
              {(["contain", "cover"] as const).map((fit) => (
                <button
                  key={fit}
                  type="button"
                  onClick={() => patchProps({ imageFit: fit })}
                  className={cn(
                    "h-11 min-h-11 rounded-md text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    props.imageFit === fit ? "bg-background text-foreground" : "text-muted-foreground",
                  )}
                >
                  {fit === "contain" ? "Inteira" : "Cobrir"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Proporção</Label>
            <Select
              value={props.aspectRatio}
              onValueChange={(v) => patchProps({ aspectRatio: v as ServiceTileProps["aspectRatio"] })}
            >
              <SelectTrigger className="h-9 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ASPECT_OPTIONS.map((a) => (
                  <SelectItem key={a.value} value={a.value}>
                    {a.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Ponto Focal */}
        {Boolean(currentImageUrl) && (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <Label htmlFor={`focal-x-${node.id}`} className="text-xs text-muted-foreground">
                Foco X: {focalX}%
              </Label>
              <input
                id={`focal-x-${node.id}`}
                type="range"
                min={0}
                max={100}
                value={focalX}
                onChange={(e) =>
                  patchProps({ focalPoint: { x: Number(e.target.value), y: focalY } }, "focal")
                }
                className="w-full accent-primary cursor-pointer"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`focal-y-${node.id}`} className="text-xs text-muted-foreground">
                Foco Y: {focalY}%
              </Label>
              <input
                id={`focal-y-${node.id}`}
                type="range"
                min={0}
                max={100}
                value={focalY}
                onChange={(e) =>
                  patchProps({ focalPoint: { x: focalX, y: Number(e.target.value) } }, "focal")
                }
                className="w-full accent-primary cursor-pointer"
              />
            </div>
          </div>
        )}
      </section>

      {/* 3. Layout & Superfície */}
      <section className="space-y-3 pt-3 border-t border-border/60">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Layout & Aparência
          </p>
          {hasLocalStyle && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => store.dispatch({ type: "reset_node_style", nodeId: node.id })}
              className="h-11 min-h-11 px-2 rounded-md text-xs gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="size-3.5" />
              <span>Resetar</span>
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Orientação</Label>
            <Select
              value={props.orientation}
              onValueChange={(v) => patchProps({ orientation: v as ServiceTileProps["orientation"] })}
            >
              <SelectTrigger className="h-9 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORIENTATION_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Superfície</Label>
            <Select
              value={props.surfaceStyle}
              onValueChange={(v) => patchProps({ surfaceStyle: v as ServiceTileProps["surfaceStyle"] })}
            >
              <SelectTrigger className="h-9 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SURFACE_OPTIONS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor={`tile-bg-${node.id}`} className="text-xs font-semibold">
              Fundo local
            </Label>
            <input
              id={`tile-bg-${node.id}`}
              type="color"
              value={node.style?.backgroundColor || TOKEN_HEX.neutral50}
              onChange={(e) => patchStyle({ backgroundColor: e.target.value })}
              className="h-11 min-h-11 w-full rounded-lg border border-border bg-background p-1 cursor-pointer"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`tile-fg-${node.id}`} className="text-xs font-semibold">
              Cor do texto
            </Label>
            <input
              id={`tile-fg-${node.id}`}
              type="color"
              value={node.style?.textColor || TOKEN_HEX.neutral900}
              onChange={(e) => patchStyle({ textColor: e.target.value })}
              className="h-11 min-h-11 w-full rounded-lg border border-border bg-background p-1 cursor-pointer"
            />
          </div>
        </div>
      </section>

      {/* 4. Ação / Destino & Acessibilidade */}
      <section className="space-y-3 pt-3 border-t border-border/60">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Ação & Acessibilidade
        </p>

        <div className="space-y-2">
          <Label className="text-xs font-semibold">Ao tocar</Label>
          <Select value={props.action.type} onValueChange={handleActionKindChange}>
            <SelectTrigger className="h-9 rounded-lg text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="navigate_screen">Abrir tela do app</SelectItem>
              <SelectItem value="open_sheet">Abrir fluxo / cotador</SelectItem>
              <SelectItem value="whatsapp">Abrir WhatsApp</SelectItem>
              <SelectItem value="external_url">Link externo HTTPS</SelectItem>
              <SelectItem value="none">Sem ação</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {props.action.type === "navigate_screen" && (
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Tela de destino</Label>
            <Select
              value={props.action.screenId}
              onValueChange={(screenId) =>
                patchProps({ action: { type: "navigate_screen", screenId } })
              }
            >
              <SelectTrigger className="h-9 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {screens.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {props.action.type === "open_sheet" && (
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Fluxo</Label>
            <Select
              value={props.action.sheetId}
              onValueChange={(sheetId) =>
                patchProps({
                  action: {
                    type: "open_sheet",
                    sheetId: sheetId as Extract<AppAction, { type: "open_sheet" }>["sheetId"],
                  },
                })
              }
            >
              <SelectTrigger className="h-9 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="quoter">Cotador OTA / Viagens</SelectItem>
                <SelectItem value="booking">Agendamento de Serviço</SelectItem>
                <SelectItem value="chat">Atendimento / Chat Direto</SelectItem>
                <SelectItem value="search">Busca Rápida</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {props.presentation === "image_only" && (
          <div className="space-y-1">
            <Label htmlFor={`tile-a11y-${node.id}`} className="text-xs font-semibold">
              Nome acessível (obrigatório p/ leitor de tela)
            </Label>
            <Input
              id={`tile-a11y-${node.id}`}
              value={props.accessibleName || ""}
              onChange={(e) => patchProps({ accessibleName: e.target.value }, "a11y")}
              placeholder="Ex: Abrir Pacotes de Viagem"
              className="h-9 rounded-lg text-xs"
            />
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * Wix-style Global Button Theme Designer (Referência images (20).jpg):
 * Primary / Secondary tabs, Shape (Square/Rounded/Pill/Underline), Background, Text, Uppercase, Border.
 */
export function GlobalButtonsThemeEditor({
  theme,
  onChange,
}: {
  theme: AppThemeConfig;
  onChange: (patch: Partial<AppThemeConfig>) => void;
}) {
  const [role, setRole] = useState<"primary" | "secondary">("primary");
  const current: AppButtonStyleConfig = theme.buttons[role];

  const updateCurrent = (patch: Partial<AppButtonStyleConfig>) => {
    onChange({
      buttons: {
        ...theme.buttons,
        [role]: { ...current, ...patch },
      },
    });
  };

  const shapes: Array<{ value: AppButtonShape; label: string }> = [
    { value: "square", label: "Reto" },
    { value: "rounded", label: "Suave" },
    { value: "pill", label: "Pílula" },
    { value: "underline", label: "Linha" },
  ];

  const getPreviewStyle = (cfg: AppButtonStyleConfig, isPrimary: boolean): React.CSSProperties => {
    const isUnderline = cfg.shape === "underline";
    const radius =
      cfg.shape === "square"
        ? "0px"
        : cfg.shape === "pill"
          ? "9999px"
          : cfg.shape === "underline"
            ? "0px"
            : "10px";
    return {
      backgroundColor: isUnderline ? "transparent" : cfg.backgroundColor || (isPrimary ? theme.primaryColor : "transparent"),
      color: cfg.textColor || (isPrimary ? TOKEN_HEX.white : theme.primaryColor),
      borderRadius: radius,
      borderWidth: isUnderline ? "0px" : `${cfg.borderWidthPx ?? (isPrimary ? 0 : 1)}px`,
      borderBottomWidth: isUnderline ? `${Math.max(2, cfg.borderWidthPx || 2)}px` : undefined,
      borderStyle: "solid",
      borderColor: cfg.borderColor || theme.primaryColor,
      textTransform: cfg.uppercase ? "uppercase" : "none",
    };
  };

  return (
    <div data-testid="global-buttons-theme-editor" className="space-y-4">
      {/* Prévia ao vivo dos dois botões (ref. images 20) */}
      <div className="grid grid-cols-2 gap-2 p-3 rounded-xl border border-border/70 bg-muted/30">
        <button
          type="button"
          onClick={() => setRole("primary")}
          aria-label="Selecionar estilo do botão primário"
          aria-pressed={role === "primary"}
          /* design-lint-ignore DL-05 reason:"Live preview of user-configured primary button style" expiry:"2030-01-01" */
          style={getPreviewStyle(theme.buttons.primary, true)}
          className={cn(
            "h-11 px-3 text-xs font-bold truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            role === "primary" && "ring-2 ring-primary/40 ring-offset-1 ring-offset-background",
          )}
        >
          Primário
        </button>
        <button
          type="button"
          onClick={() => setRole("secondary")}
          aria-label="Selecionar estilo do botão secundário"
          aria-pressed={role === "secondary"}
          /* design-lint-ignore DL-05 reason:"Live preview of user-configured secondary button style" expiry:"2030-01-01" */
          style={getPreviewStyle(theme.buttons.secondary, false)}
          className={cn(
            "h-11 px-3 text-xs font-bold truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            role === "secondary" && "ring-2 ring-primary/40 ring-offset-1 ring-offset-background",
          )}
        >
          Secundário
        </button>
      </div>

      <div role="tablist" aria-label="Tipo de botão" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        <button
          type="button"
          role="tab"
          aria-selected={role === "primary"}
          onClick={() => setRole("primary")}
          className={cn(
            "h-11 min-h-11 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            role === "primary" ? "bg-background text-foreground" : "text-muted-foreground",
          )}
        >
          Primário
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={role === "secondary"}
          onClick={() => setRole("secondary")}
          className={cn(
            "h-11 min-h-11 rounded-lg text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            role === "secondary" ? "bg-background text-foreground" : "text-muted-foreground",
          )}
        >
          Secundário
        </button>
      </div>

      {/* Formato */}
      <div className="space-y-2">
        <Label className="text-xs font-semibold">Formato do botão</Label>
        <div className="grid grid-cols-2 gap-2">
          {shapes.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={current.shape === s.value}
              onClick={() => updateCurrent({ shape: s.value })}
              className={cn(
                "h-11 min-h-11 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                current.shape === s.value
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Cores */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor={`btn-bg-${role}`} className="text-xs font-semibold">
            Fundo
          </Label>
          <input
            id={`btn-bg-${role}`}
            type="color"
            value={current.backgroundColor || theme.primaryColor}
            onChange={(e) => updateCurrent({ backgroundColor: e.target.value })}
            className="h-11 min-h-11 w-full rounded-lg border border-border bg-background p-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`btn-fg-${role}`} className="text-xs font-semibold">
            Texto
          </Label>
          <input
            id={`btn-fg-${role}`}
            type="color"
            value={current.textColor || TOKEN_HEX.white}
            onChange={(e) => updateCurrent({ textColor: e.target.value })}
            className="h-11 min-h-11 w-full rounded-lg border border-border bg-background p-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>

      {/* Caixa alta + Borda */}
      <div className="flex items-center justify-between gap-2 py-1">
        <Label htmlFor={`btn-upper-${role}`} className="text-xs font-semibold">
          Texto em caixa alta
        </Label>
        <Switch
          id={`btn-upper-${role}`}
          checked={current.uppercase}
          onCheckedChange={(checked) => updateCurrent({ uppercase: checked })}
        />
      </div>

      <div className="space-y-2">
        <div className="space-y-1">
          <Label htmlFor={`btn-border-w-${role}`} className="text-xs font-semibold">
            Espessura da borda: {current.borderWidthPx}px
          </Label>
          <input
            id={`btn-border-w-${role}`}
            type="range"
            min={0}
            max={4}
            value={current.borderWidthPx}
            onChange={(e) => updateCurrent({ borderWidthPx: Number(e.target.value) })}
            className="w-full accent-primary cursor-pointer"
          />
        </div>
        {current.borderWidthPx > 0 && (
          <div className="space-y-1">
            <Label htmlFor={`btn-border-c-${role}`} className="text-xs font-semibold">
              Cor da borda
            </Label>
            <input
              id={`btn-border-c-${role}`}
              type="color"
              value={current.borderColor || theme.primaryColor}
              onChange={(e) => updateCurrent({ borderColor: e.target.value })}
              className="h-11 min-h-11 w-full rounded-lg border border-border bg-background p-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Gerenciador da coleção de ServiceTiles dentro de uma seção Dock/Grid:
 * permite adicionar, selecionar, reordenar, duplicar e excluir cada item individualmente.
 */
export function ServiceDockCollectionEditor({
  store,
  sectionNode,
  screenId,
  allNodes,
  selectedNodeId,
}: {
  store: EditorStore;
  sectionNode: Extract<VisualNode, { type: "section" }>;
  screenId: string;
  allNodes: Record<string, VisualNode>;
  selectedNodeId: string | null;
}) {
  const childIds = sectionNode.childIds || [];
  const tileNodes = childIds
    .map((id) => allNodes[id])
    .filter((n): n is Extract<VisualNode, { type: "service_tile" }> => Boolean(n && n.type === "service_tile"));

  const handleAddTile = () => {
    const newId = createStableNodeId("tile");
    store.dispatch({
      type: "insert_node",
      screenId,
      parentNodeId: sectionNode.id,
      node: {
        id: newId,
        type: "service_tile",
        name: `Serviço ${tileNodes.length + 1}`,
        locked: false,
        props: {
          label: `Serviço ${tileNodes.length + 1}`,
          presentation: "image_text",
          iconName: "Sparkles",
          imageFit: "contain",
          imageSize: "md",
          aspectRatio: "1/1",
          orientation: "top",
          surfaceStyle: "squircle",
          disabled: false,
          action: { type: "none" },
        },
      },
    });
    store.selectTarget({ kind: "node", nodeId: newId, parentNodeId: sectionNode.id });
  };

  return (
    <div data-testid="service-dock-collection-editor" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Itens do Dock ({tileNodes.length})
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={handleAddTile}
          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-3.5" />
          <span>Adicionar item</span>
        </Button>
      </div>

      <div className="space-y-2">
        {tileNodes.map((tile, idx) => (
          <div
            key={tile.id}
            className={cn(
              "flex items-center justify-between gap-2 p-2 rounded-xl border transition-colors",
              selectedNodeId === tile.id ? "border-primary bg-primary/5" : "border-border bg-background",
            )}
          >
            <button
              type="button"
              onClick={() =>
                store.selectTarget({ kind: "node", nodeId: tile.id, parentNodeId: sectionNode.id })
              }
              className="flex-1 min-w-0 text-left h-11 min-h-11 px-2 rounded-lg text-xs font-semibold truncate cursor-pointer hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {tile.props.label}
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                variant="ghost"
                disabled={idx === 0}
                aria-label={`Mover ${tile.props.label} para cima`}
                onClick={() =>
                  store.dispatch({
                    type: "move_node",
                    screenId,
                    nodeId: tile.id,
                    fromParentId: sectionNode.id,
                    toParentId: sectionNode.id,
                    toIndex: idx - 1,
                  })
                }
                className="size-11 min-h-11 min-w-11 p-0 rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowUp className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={idx === tileNodes.length - 1}
                aria-label={`Mover ${tile.props.label} para baixo`}
                onClick={() =>
                  store.dispatch({
                    type: "move_node",
                    screenId,
                    nodeId: tile.id,
                    fromParentId: sectionNode.id,
                    toParentId: sectionNode.id,
                    toIndex: idx + 1,
                  })
                }
                className="size-11 min-h-11 min-w-11 p-0 rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowDown className="size-3.5" />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
