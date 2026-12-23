/**
 * card-appearance.ts — Fonte Unica de Tokens de Capa, Cor, Etiquetas (Labels) e Projetos
 * 100% Tokens Semanticos (DESIGN.md) | Zero Hex Literais | Contraste WCAG 2.2 AA
 */

export type CardColorToken =
  | "none"
  | "primary"
  | "info"
  | "success"
  | "warning"
  | "destructive"
  | "accent"
  | "muted";

export type CardCoverMode = "none" | "header" | "full" | "stripe";
export type CardCoverKind = "color" | "image";
export type CardAnimationPreset = "none" | "shimmer" | "pulse" | "gradient_flow" | "glow";
export type CardCoverHeight = "compact" | "default" | "tall";
export type CardCoverObjectPosition = "top" | "center" | "bottom";
export type CardGradientPreset =
  | "none"
  | "ocean"
  | "sunset"
  | "forest"
  | "aurora"
  | "graphite"
  | "royal";

/** Proporção canônica única para recorte e exibição de capa em cards Kanban e cabeçalhos de dossiê */
export const KANBAN_COVER_ASPECT = 21 / 9;

export interface CardStickerReaction {
  token: string;
  label?: string;
  count: number;
  iconUrl?: string | null;
}

export interface TaskCardCover {
  mode: CardCoverMode;
  kind: CardCoverKind;
  colorToken?: CardColorToken;
  /** Cor hexadecimal personalizada escolhida pelo usuário ou conta-gotas (EyeDropper) */
  customColorHex?: string | null;
  /** Preset de gradiente semântico opcional */
  gradientPreset?: CardGradientPreset;
  /** Efeito de animação sutil (desativado automaticamente em prefers-reduced-motion) */
  animationPreset?: CardAnimationPreset;
  /** Altura da capa de imagem no card */
  coverHeight?: CardCoverHeight;
  /** Ponto focal vertical da imagem */
  objectPosition?: CardCoverObjectPosition;
  /** Quando true junto com imageUrl, mantém cor (faixa ou tint) simultaneamente à capa de imagem */
  showColorWithImage?: boolean;
  imageUrl?: string | null;
  attachmentId?: string | null;
  aspectRatio?: number;
  iconToken?: string | null;
  iconLabel?: string | null;
  iconImageUrl?: string | null;
  reactions?: CardStickerReaction[];
}

export const CARD_GRADIENT_PRESETS: Array<{
  id: CardGradientPreset;
  label: string;
  cssValue: string;
}> = [
  { id: "none", label: "Sólido", cssValue: "" },
  {
    id: "ocean",
    label: "Oceano",
    cssValue: "linear-gradient(135deg, var(--color-info, var(--primary)) 0%, var(--primary) 100%)",
  },
  {
    id: "sunset",
    label: "Pôr do Sol",
    cssValue: "linear-gradient(135deg, var(--warning) 0%, var(--destructive) 100%)",
  },
  {
    id: "forest",
    label: "Floresta",
    cssValue: "linear-gradient(135deg, var(--success) 0%, var(--info, var(--primary)) 100%)",
  },
  {
    id: "aurora",
    label: "Aurora",
    cssValue: "linear-gradient(135deg, var(--primary) 0%, var(--success) 55%, var(--warning) 100%)",
  },
  {
    id: "graphite",
    label: "Grafite",
    cssValue: "linear-gradient(135deg, var(--foreground) 0%, var(--muted-foreground) 100%)",
  },
  {
    id: "royal",
    label: "Real",
    cssValue: "linear-gradient(135deg, var(--accent-foreground) 0%, var(--primary) 100%)",
  },
];

export const CARD_ANIMATION_PRESETS: Array<{
  id: CardAnimationPreset;
  label: string;
  className: string;
}> = [
  { id: "none", label: "Estático", className: "" },
  { id: "shimmer", label: "Brilho", className: "waesy-card-anim-shimmer" },
  { id: "pulse", label: "Pulso", className: "waesy-card-anim-pulse" },
  { id: "gradient_flow", label: "Fluxo", className: "waesy-card-anim-gradient-flow" },
  { id: "glow", label: "Aura", className: "waesy-card-anim-glow" },
];

export const COVER_HEIGHT_CLASSES: Record<CardCoverHeight, string> = {
  compact: "h-16",
  default: "aspect-banner-hero",
  tall: "aspect-video",
};

export const COVER_OBJECT_POSITION_CLASSES: Record<CardCoverObjectPosition, string> = {
  top: "object-top",
  center: "object-center",
  bottom: "object-bottom",
};

export function normalizeHexColor(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const shortMatch = trimmed.match(/^#([0-9a-fA-F]{3})$/);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const fullMatch = trimmed.match(/^#([0-9a-fA-F]{6})$/);
  if (fullMatch) return `#${fullMatch[1].toUpperCase()}`;
  return null;
}

export function getContrastInkForHex(hex: string): "dark" | "light" {
  const clean = normalizeHexColor(hex);
  if (!clean) return "light";
  const r = parseInt(clean.slice(1, 3), 16) / 255;
  const g = parseInt(clean.slice(3, 5), 16) / 255;
  const b = parseInt(clean.slice(5, 7), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return lum > 0.52 ? "dark" : "light";
}

export function resolveCardGradientCss(preset?: CardGradientPreset | null): string | null {
  if (!preset || preset === "none") return null;
  return CARD_GRADIENT_PRESETS.find((g) => g.id === preset)?.cssValue || null;
}

export function resolveCardAnimationClass(preset?: CardAnimationPreset | null): string {
  if (!preset || preset === "none") return "";
  return CARD_ANIMATION_PRESETS.find((a) => a.id === preset)?.className || "";
}

export function getCoverSurfaceStyle(
  cover?: TaskCardCover | null,
  variant: "bar" | "full" | "stripe" = "bar",
): Record<string, string> | undefined {
  if (!cover) return undefined;
  const gradientCss = resolveCardGradientCss(cover.gradientPreset);
  const hex = normalizeHexColor(cover.customColorHex);
  if (variant === "stripe") {
    if (hex) return { "--dyn-bdr": hex };
    return undefined;
  }
  if (gradientCss) {
    if (variant === "full") {
      return {
        "--dyn-bg": `color-mix(in srgb, transparent 84%, ${hex || "var(--primary)"})`,
      };
    }
    return { "--dyn-bg": gradientCss };
  }
  if (hex) {
    return {
      "--dyn-bg": variant === "full" ? `${hex}1F` : hex,
      "--dyn-bdr": `${hex}66`,
    };
  }
  return undefined;
}

export interface CardCoverPresentation {
  cover: TaskCardCover | null;
  preset: CardColorPreset | null;
  animClass: string;
  barStyle: Record<string, string> | undefined;
  fullStyle: Record<string, string> | undefined;
  stripeStyle: Record<string, string> | undefined;
  hasCustomBar: boolean;
  isFullColor: boolean;
  isStripe: boolean;
  hasHeaderBar: boolean;
  hasImage: boolean;
  heightClass: string;
  objectPositionClass: string;
}

/**
 * SSOT pura de apresentação de capa compartilhada por todos os cards Kanban e Dossiês.
 * Elimina lógica duplicada entre TaskItemCard, UniversalKanbanCard, LeadCard, NicheKanbanBoard e TaskDetailSheet.
 */
export function resolveCardCoverPresentation(rawCover: unknown): CardCoverPresentation {
  const cover = normalizeTaskCardCover(rawCover);
  const preset = cover?.colorToken ? resolveCardColorPreset(cover.colorToken) : null;
  const animClass = resolveCardAnimationClass(cover?.animationPreset);
  const barStyle = getCoverSurfaceStyle(cover, "bar");
  const fullStyle = getCoverSurfaceStyle(cover, "full");
  const stripeStyle = getCoverSurfaceStyle(cover, "stripe");
  const hasCustomBar = Boolean(barStyle);
  const hasColorIntent = Boolean(
    cover &&
      (cover.customColorHex ||
        (cover.gradientPreset && cover.gradientPreset !== "none") ||
        (cover.colorToken && cover.colorToken !== "none" && preset)),
  );
  const isFullColor = Boolean(cover && cover.mode === "full" && hasColorIntent);
  const isStripe = Boolean(cover && cover.mode === "stripe" && hasColorIntent);
  const hasHeaderBar = Boolean(cover && cover.mode === "header" && cover.kind === "color" && hasColorIntent);
  const hasImage = Boolean(cover && cover.kind === "image" && cover.imageUrl);
  return {
    cover,
    preset,
    animClass,
    barStyle,
    fullStyle,
    stripeStyle,
    hasCustomBar,
    isFullColor,
    isStripe,
    hasHeaderBar,
    hasImage,
    heightClass: COVER_HEIGHT_CLASSES[cover?.coverHeight || "default"],
    objectPositionClass: COVER_OBJECT_POSITION_CLASSES[cover?.objectPosition || "center"],
  };
}

export const KANBAN_ICON_PRESETS: Array<{ token: string; label: string }> = [
  { token: "star", label: "Destaque" },
  { token: "flame", label: "Quente" },
  { token: "sparkles", label: "VIP" },
  { token: "rocket", label: "Lançamento" },
  { token: "target", label: "Meta" },
  { token: "shield", label: "Prioridade" },
  { token: "plane", label: "Viagem" },
  { token: "trophy", label: "Ganho" },
  { token: "heart", label: "Favorito" },
  { token: "zap", label: "Rápido" },
  { token: "flag", label: "Atenção" },
  { token: "bookmark", label: "Salvo" },
];

export interface TaskLocationData {
  label?: string | null;
  address: string;
  city?: string | null;
  state?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface WorkspaceTaskLabel {
  id: string;
  store_id?: string;
  name: string;
  color_token: CardColorToken;
  pattern?: "none" | "stripe" | "dots" | "check";
  sort_order?: number;
}

export interface CardColorPreset {
  token: CardColorToken;
  label: string;
  /** Faixa de capa no topo do card (modo header) */
  headerBarClass: string;
  /** Swatch de selecao no picker */
  swatchClass: string;
  /** Superficie suave do card inteiro (modo full) mantendo >= 4.5:1 com text-foreground */
  fullCardClass: string;
  /** Borda sutil no modo full */
  fullBorderClass: string;
  /** Pill de etiqueta (Label) com contraste WCAG AA */
  labelPillClass: string;
  /** Barra lateral de grupo de projeto / lista estilo Taskapp */
  stripeClass: string;
  /** Ponto indicador compacto */
  dotClass: string;
}

export const CARD_COLOR_PRESETS: Record<CardColorToken, CardColorPreset> = {
  none: {
    token: "none",
    label: "Sem cor",
    headerBarClass: "bg-muted",
    swatchClass: "bg-background border-border",
    fullCardClass: "bg-card",
    fullBorderClass: "border-border/60",
    labelPillClass: "bg-muted text-foreground border-border",
    stripeClass: "bg-muted-foreground",
    dotClass: "bg-muted-foreground",
  },
  primary: {
    token: "primary",
    label: "Primário",
    headerBarClass: "bg-primary",
    swatchClass: "bg-primary border-primary",
    fullCardClass: "bg-primary/10",
    fullBorderClass: "border-primary/35",
    labelPillClass: "bg-primary/15 text-primary border-primary/30",
    stripeClass: "bg-primary",
    dotClass: "bg-primary",
  },
  info: {
    token: "info",
    label: "Azul",
    headerBarClass: "bg-info",
    swatchClass: "bg-info border-info",
    fullCardClass: "bg-info/10",
    fullBorderClass: "border-info/35",
    labelPillClass: "bg-info/15 text-info border-info/30",
    stripeClass: "bg-info",
    dotClass: "bg-info",
  },
  success: {
    token: "success",
    label: "Verde",
    headerBarClass: "bg-success",
    swatchClass: "bg-success border-success",
    fullCardClass: "bg-success/10",
    fullBorderClass: "border-success/35",
    labelPillClass: "bg-success/15 text-success border-success/30",
    stripeClass: "bg-success",
    dotClass: "bg-success",
  },
  warning: {
    token: "warning",
    label: "Âmbar",
    headerBarClass: "bg-warning",
    swatchClass: "bg-warning border-warning",
    fullCardClass: "bg-warning/15",
    fullBorderClass: "border-warning/40",
    labelPillClass: "bg-warning/20 text-warning-strong border-warning/40",
    stripeClass: "bg-warning",
    dotClass: "bg-warning",
  },
  destructive: {
    token: "destructive",
    label: "Vermelho",
    headerBarClass: "bg-destructive",
    swatchClass: "bg-destructive border-destructive",
    fullCardClass: "bg-destructive/10",
    fullBorderClass: "border-destructive/35",
    labelPillClass: "bg-destructive/15 text-destructive border-destructive/30",
    stripeClass: "bg-destructive",
    dotClass: "bg-destructive",
  },
  accent: {
    token: "accent",
    label: "Destaque",
    headerBarClass: "bg-accent-foreground",
    swatchClass: "bg-accent-foreground border-accent-foreground",
    fullCardClass: "bg-accent",
    fullBorderClass: "border-border",
    labelPillClass: "bg-accent text-accent-foreground border-border",
    stripeClass: "bg-accent-foreground",
    dotClass: "bg-accent-foreground",
  },
  muted: {
    token: "muted",
    label: "Grafite",
    headerBarClass: "bg-muted-foreground",
    swatchClass: "bg-muted-foreground border-muted-foreground",
    fullCardClass: "bg-muted/70",
    fullBorderClass: "border-border",
    labelPillClass: "bg-muted text-muted-foreground border-border",
    stripeClass: "bg-muted-foreground",
    dotClass: "bg-muted-foreground",
  },
};

export const SELECTABLE_CARD_COLORS: CardColorToken[] = [
  "primary",
  "info",
  "success",
  "warning",
  "destructive",
  "accent",
  "muted",
];

export const SEED_WORKSPACE_LABELS: Array<{
  name: string;
  color_token: CardColorToken;
  pattern: "none" | "stripe" | "dots" | "check";
  sort_order: number;
}> = [
  { name: "Urgente", color_token: "destructive", pattern: "stripe", sort_order: 0 },
  { name: "Externo / Cliente", color_token: "warning", pattern: "none", sort_order: 1 },
  { name: "Design / Conteúdo", color_token: "info", pattern: "none", sort_order: 2 },
  { name: "Operação", color_token: "primary", pattern: "none", sort_order: 3 },
  { name: "Financeiro", color_token: "success", pattern: "none", sort_order: 4 },
  { name: "Interno", color_token: "muted", pattern: "none", sort_order: 5 },
];

export function resolveCardColorPreset(token?: string | null): CardColorPreset {
  if (!token) return CARD_COLOR_PRESETS.none;
  return CARD_COLOR_PRESETS[token as CardColorToken] || CARD_COLOR_PRESETS.primary;
}

export function normalizeTaskCardCover(raw: unknown): TaskCardCover | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, any>;
  const mode: CardCoverMode =
    obj.mode === "full"
      ? "full"
      : obj.mode === "stripe"
        ? "stripe"
        : obj.mode === "header"
          ? "header"
          : "none";
  if (mode === "none") return null;
  const cleanImage =
    typeof obj.imageUrl === "string" && obj.imageUrl.trim() ? obj.imageUrl.trim() : null;
  const kind: CardCoverKind = obj.kind === "image" && cleanImage ? "image" : "color";
  const customColorHex = normalizeHexColor(obj.customColorHex);
  const gradientPreset: CardGradientPreset =
    typeof obj.gradientPreset === "string" &&
    CARD_GRADIENT_PRESETS.some((g) => g.id === obj.gradientPreset)
      ? (obj.gradientPreset as CardGradientPreset)
      : "none";
  const animationPreset: CardAnimationPreset =
    typeof obj.animationPreset === "string" &&
    CARD_ANIMATION_PRESETS.some((a) => a.id === obj.animationPreset)
      ? (obj.animationPreset as CardAnimationPreset)
      : "none";
  const coverHeight: CardCoverHeight =
    obj.coverHeight === "compact" || obj.coverHeight === "tall" ? obj.coverHeight : "default";
  const objectPosition: CardCoverObjectPosition =
    obj.objectPosition === "top" || obj.objectPosition === "bottom" ? obj.objectPosition : "center";
  const colorToken: CardColorToken =
    obj.colorToken && obj.colorToken in CARD_COLOR_PRESETS
      ? (obj.colorToken as CardColorToken)
      : kind === "image"
        ? "none"
        : "primary";
  const iconToken =
    typeof obj.iconToken === "string" && obj.iconToken.trim() ? obj.iconToken.trim() : null;
  const iconImageUrl =
    typeof obj.iconImageUrl === "string" && obj.iconImageUrl.trim()
      ? obj.iconImageUrl.trim()
      : null;
  if (
    kind === "color" &&
    colorToken === "none" &&
    !customColorHex &&
    gradientPreset === "none" &&
    !iconToken &&
    !iconImageUrl
  ) {
    return null;
  }
  const reactions = Array.isArray(obj.reactions)
    ? obj.reactions
        .filter((r: any) => r && typeof r.token === "string" && r.token.trim())
        .map((r: any) => ({
          token: String(r.token).trim(),
          label: typeof r.label === "string" ? r.label : undefined,
          count: Math.max(0, Number(r.count || 0)),
          iconUrl: typeof r.iconUrl === "string" && r.iconUrl.trim() ? r.iconUrl.trim() : null,
        }))
    : undefined;
  return {
    mode,
    kind,
    colorToken,
    ...(customColorHex ? { customColorHex } : {}),
    ...(gradientPreset !== "none" ? { gradientPreset } : {}),
    ...(animationPreset !== "none" ? { animationPreset } : {}),
    ...(coverHeight !== "default" ? { coverHeight } : {}),
    ...(objectPosition !== "center" ? { objectPosition } : {}),
    showColorWithImage: Boolean(
      obj.showColorWithImage ??
        (cleanImage && (colorToken !== "none" || Boolean(customColorHex) || gradientPreset !== "none")),
    ),
    imageUrl: cleanImage,
    attachmentId: typeof obj.attachmentId === "string" ? obj.attachmentId : null,
    aspectRatio:
      typeof obj.aspectRatio === "number" && Number.isFinite(obj.aspectRatio) && obj.aspectRatio > 0
        ? obj.aspectRatio
        : KANBAN_COVER_ASPECT,
    iconToken,
    iconLabel: typeof obj.iconLabel === "string" && obj.iconLabel.trim() ? obj.iconLabel.trim() : null,
    iconImageUrl,
    ...(reactions && reactions.length > 0 ? { reactions } : {}),
  };
}

export function normalizeTaskLocation(raw: unknown): TaskLocationData | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, any>;
  const address = typeof obj.address === "string" ? obj.address.trim() : "";
  if (!address) return null;
  return {
    label: typeof obj.label === "string" && obj.label.trim() ? obj.label.trim() : null,
    address,
    city: typeof obj.city === "string" && obj.city.trim() ? obj.city.trim() : null,
    state: typeof obj.state === "string" && obj.state.trim() ? obj.state.trim() : null,
    lat: typeof obj.lat === "number" && Number.isFinite(obj.lat) ? obj.lat : null,
    lng: typeof obj.lng === "number" && Number.isFinite(obj.lng) ? obj.lng : null,
  };
}

export function parseChecklistGroupAndTitle(item: { title: string; group_name?: string | null }): {
  groupName: string;
  cleanTitle: string;
} {
  const explicitGroup = typeof item.group_name === "string" ? item.group_name.trim() : "";
  return {
    groupName: explicitGroup || "Checklist",
    cleanTitle: String(item.title || "").trim(),
  };
}

export function groupChecklistItems<
  T extends { id: string; title: string; is_completed: boolean; group_name?: string | null; sort_order?: number },
>(items: T[]): Array<{ groupName: string; items: Array<T & { displayTitle: string }>; completedCount: number; pct: number }> {
  const order: string[] = [];
  const map = new Map<string, Array<T & { displayTitle: string }>>();

  for (const item of items) {
    const { groupName, cleanTitle } = parseChecklistGroupAndTitle(item);
    if (!map.has(groupName)) {
      order.push(groupName);
      map.set(groupName, []);
    }
    map.get(groupName)!.push({ ...item, displayTitle: cleanTitle });
  }

  return order.map((groupName) => {
    const groupItems = map.get(groupName) || [];
    const completedCount = groupItems.filter((i) => i.is_completed).length;
    const pct = groupItems.length > 0 ? Math.round((completedCount / groupItems.length) * 100) : 0;
    return { groupName, items: groupItems, completedCount, pct };
  });
}

export function buildGoogleMapsSearchUrl(location: TaskLocationData): string {
  if (typeof location.lat === "number" && typeof location.lng === "number") {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location.lat},${location.lng}`)}`;
  }
  const query = [location.address, location.city, location.state].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export interface ProjectTimelineConflict {
  kind: "assignee_overlap" | "exceeds_project_due";
  taskIds: string[];
  assigneeId?: string | null;
  message: string;
}

export function detectProjectTimelineConflicts(
  tasks: Array<{
    id: string;
    title: string;
    status: string;
    start_date?: string | null;
    due_date?: string | null;
    assigned_to_profile_id?: string | null;
    assignee_ids?: string[];
  }>,
  projectDueDate?: string | null,
): ProjectTimelineConflict[] {
  const conflicts: ProjectTimelineConflict[] = [];
  const openDated = tasks
    .filter((t) => t.status !== "done" && t.status !== "archived" && Boolean(t.start_date || t.due_date))
    .map((t) => {
      const startMs = t.start_date ? new Date(t.start_date).getTime() : new Date(t.due_date!).getTime();
      const endMs = t.due_date ? new Date(t.due_date).getTime() : startMs + 24 * 60 * 60 * 1000;
      const assignees = Array.from(
        new Set([
          ...(Array.isArray(t.assignee_ids) ? t.assignee_ids : []),
          ...(t.assigned_to_profile_id ? [t.assigned_to_profile_id] : []),
        ].filter(Boolean)),
      );
      return {
        ...t,
        startMs: Math.min(startMs, endMs),
        endMs: Math.max(startMs, endMs),
        assignees,
      };
    });

  if (projectDueDate) {
    const projectEndMs = new Date(projectDueDate).getTime();
    if (Number.isFinite(projectEndMs)) {
      for (const t of openDated) {
        if (t.endMs > projectEndMs) {
          conflicts.push({
            kind: "exceeds_project_due",
            taskIds: [t.id],
            message: `"${t.title}" ultrapassa o prazo final do projeto.`,
          });
        }
      }
    }
  }

  const seenPairs = new Set<string>();
  for (let i = 0; i < openDated.length; i++) {
    for (let j = i + 1; j < openDated.length; j++) {
      const a = openDated[i];
      const b = openDated[j];
      const overlaps = a.startMs <= b.endMs && b.startMs <= a.endMs;
      if (!overlaps) continue;
      for (const memberId of a.assignees) {
        if (!b.assignees.includes(memberId)) continue;
        const pairKey = `${memberId}:${[a.id, b.id].sort().join(":")}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        conflicts.push({
          kind: "assignee_overlap",
          taskIds: [a.id, b.id],
          assigneeId: memberId,
          message: `Sobreposição de prazo entre "${a.title}" e "${b.title}" para o mesmo responsável.`,
        });
      }
    }
  }

  return conflicts;
}
