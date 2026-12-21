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

export type CardCoverMode = "none" | "header" | "full";
export type CardCoverKind = "color" | "image";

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
    obj.mode === "full" ? "full" : obj.mode === "header" ? "header" : "none";
  if (mode === "none") return null;
  const cleanImage =
    typeof obj.imageUrl === "string" && obj.imageUrl.trim() ? obj.imageUrl.trim() : null;
  const kind: CardCoverKind = obj.kind === "image" && cleanImage ? "image" : "color";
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
  if (kind === "color" && colorToken === "none" && !iconToken && !iconImageUrl) return null;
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
    showColorWithImage: Boolean(obj.showColorWithImage ?? (cleanImage && colorToken !== "none")),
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
