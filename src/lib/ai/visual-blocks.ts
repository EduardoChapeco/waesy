/**
 * Motor puro de hidratacao de blocos visuais generativos (Generative UI) para todas as IAs Waesy.
 * Modulo isomorfo: zero imports de DOM, React ou cliente Supabase.
 */

export interface VisualBlockAction {
  id: string;
  label: string;
  action_type:
    | "navigate"
    | "open_checkout"
    | "add_to_cart"
    | "book_date"
    | "confirm_proposal"
    | "execute_vertical_ai"
    | "submit_form"
    | "cast_vote"
    | "rsvp_event"
    | "apply_job"
    | "reconcile_entry"
    | "call_ride"
    | "open_place"
    | "request_travel_quote"
    | "submit_legal_demand"
    | "publish_ad"
    | "open_artifact";
  payload: Record<string, any>;
}

export interface InteractiveMapPlaceItem {
  id: string;
  name: string;
  category?: string;
  description?: string;
  address?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  lat?: number | null;
  lng?: number | null;
  phone?: string | null;
  whatsapp?: string | null;
  image_url?: string | null;
  verified?: boolean;
  distance_km?: number | null;
  is_open?: boolean | null;
  rating?: number | null;
  slug?: string | null;
  store_id?: string | null;
  href?: string | null;
  action?: VisualBlockAction;
}

export interface InteractiveMapBlockData {
  title: string;
  subtitle?: string;
  city?: string;
  state?: string;
  userLat?: number;
  userLng?: number;
  places: InteractiveMapPlaceItem[];
}

export interface VisualBentoCardItem {
  id: string;
  kind?: string;
  title: string;
  subtitle?: string;
  description?: string;
  category?: string;
  image_url?: string | null;
  price_cents?: number | null;
  location?: string | null;
  verified?: boolean;
  whatsapp?: string | null;
  lat?: number | null;
  lng?: number | null;
  source_table?: string;
  href?: string | null;
  action?: VisualBlockAction;
}

export interface VisualBentoGridBlockData {
  title: string;
  subtitle?: string;
  source?: string;
  query?: string;
  featuredLayout?: boolean;
  items: VisualBentoCardItem[];
}

export interface PlaceSpotlightBlockData {
  id?: string;
  name: string;
  category?: string;
  description?: string;
  address?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  lat?: number | null;
  lng?: number | null;
  phone?: string | null;
  whatsapp?: string | null;
  image_url?: string | null;
  logo_url?: string | null;
  verified?: boolean;
  working_hours?: string;
  href?: string | null;
  rating?: number | null;
  is_open?: boolean | null;
  slug?: string | null;
  store_id?: string | null;
}

export interface KpiDashboardBlockData {
  title: string;
  subtitle?: string;
  kpis: Array<{
    id: string;
    label: string;
    value: string | number;
    changePercent?: number;
    periodLabel?: string;
    trend?: "up" | "down" | "neutral";
  }>;
  breakdowns?: Array<{
    label: string;
    value: number;
    percentage: number;
  }>;
  alerts?: string[];
  recentActivities?: Array<{
    id: string;
    description: string;
    timestamp: string;
    status: string;
    amount?: string;
  }>;
}

export interface InlineChartBlockData {
  title: string;
  subtitle?: string;
  chartType?: "bar" | "line" | "area" | "pie";
  data: Array<{ name: string; value: number; [key: string]: any }>;
  xKey?: string;
  yKey?: string;
}

export interface ComparisonMatrixItem {
  id: string;
  title: string;
  subtitle?: string;
  image_url?: string | null;
  price_cents?: number | null;
  attributes?: Array<{ label: string; value: string }>;
  highlights?: string[];
  href?: string | null;
  action?: VisualBlockAction;
}

export interface ComparisonMatrixBlockData {
  title: string;
  subtitle?: string;
  items: ComparisonMatrixItem[];
}

export interface VisualMediaGalleryItem {
  id?: string;
  url: string;
  alt?: string;
  caption?: string;
}

export interface VisualMediaGalleryBlockData {
  title?: string;
  subtitle?: string;
  items: VisualMediaGalleryItem[];
}

export interface VisualStructuredBlock {
  type:
    | "interactive_map"
    | "visual_bento_grid"
    | "place_spotlight"
    | "kpi_dashboard"
    | "inline_chart"
    | "comparison_matrix"
    | "media_gallery"
    | "table"
    | "summary_card";
  data: Record<string, any>;
}

/**
 * Valida se lat/lng representam coordenadas geograficas reais e finitas (exclui 0,0 e NaN).
 */
export function hasValidCoordinates(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

/**
 * Aceita somente URLs de midia https://, http:// ou rotas relativas seguras com uma barra inicial.
 */
export function sanitizeVisualMediaUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (/^(javascript|vbscript|data|file):/i.test(trimmed)) return null;
  if (trimmed.startsWith("//")) return null;
  if (trimmed.startsWith("/")) {
    if (trimmed.includes("..") || /[\s<>"'`\\]/.test(trimmed)) return null;
    return trimmed;
  }
  if (/^https?:\/\/[^\s<>"'`]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Aceita somente rotas internas canônicas com uma barra inicial e sem path traversal.
 */
export function sanitizeVisualInternalHref(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (trimmed.includes("..") || /[\s<>"'`\\]/.test(trimmed)) return null;
  return trimmed;
}

function cleanPhoneOrWhatsapp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  return raw.trim();
}

function normalizeImageList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const entry of raw) {
    const candidate =
      typeof entry === "string"
        ? entry
        : entry && typeof entry === "object"
          ? (entry as Record<string, unknown>).url
          : null;
    const clean = sanitizeVisualMediaUrl(candidate);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      valid.push(clean);
    }
  }
  return valid;
}

/**
 * Converte cards reais retornados por `searchPlatformForCopilot` em grid editorial visual
 * e adiciona `interactive_map` automaticamente quando houver ao menos 1 coordenada real valida.
 */
export function buildVisualBlocksFromPlatformCards(
  cards: Array<Record<string, any>>,
  options?: {
    title?: string;
    query?: string;
    city?: string;
    state?: string;
    userLat?: number;
    userLng?: number;
  },
): VisualStructuredBlock[] {
  if (!Array.isArray(cards) || cards.length === 0) return [];

  const sanitizedItems: VisualBentoCardItem[] = [];
  const mapPlaces: InteractiveMapPlaceItem[] = [];

  for (const raw of cards.slice(0, 12)) {
    const id = String(raw?.id || raw?.source_id || "").trim();
    const title = String(raw?.title || raw?.name || raw?.business_name || "").trim();
    if (!id || !title) continue;

    const imageUrl = sanitizeVisualMediaUrl(raw.image_url || raw.imageUrl || raw.banner_url || raw.avatar_url);
    const rawHref =
      raw.action?.payload?.href ||
      raw.href ||
      (raw.slug && raw.kind === "store" ? `/loja/${encodeURIComponent(String(raw.slug))}` : null);
    const href = sanitizeVisualInternalHref(rawHref);
    const lat = typeof raw.lat === "number" ? raw.lat : typeof raw.latitude === "number" ? raw.latitude : null;
    const lng = typeof raw.lng === "number" ? raw.lng : typeof raw.longitude === "number" ? raw.longitude : null;
    const hasCoords = hasValidCoordinates(lat, lng);
    const whatsapp = cleanPhoneOrWhatsapp(raw.whatsapp || raw.contact_whatsapp);
    const phone = cleanPhoneOrWhatsapp(raw.phone || raw.contact_phone);

    const action: VisualBlockAction | undefined = raw.action?.action_type
      ? {
          id: String(raw.action.id || `act-${id}`),
          label: String(raw.action.label || "Ver detalhes"),
          action_type: raw.action.action_type,
          payload: {
            ...(raw.action.payload || {}),
            ...(href ? { href } : {}),
          },
        }
      : href
        ? {
            id: `open-${id}`,
            label: raw.kind === "store" ? "Ver Loja" : "Ver Detalhes",
            action_type: "navigate",
            payload: { href },
          }
        : undefined;

    sanitizedItems.push({
      id,
      kind: raw.kind ? String(raw.kind) : undefined,
      title,
      subtitle: raw.subtitle ? String(raw.subtitle) : raw.category ? String(raw.category) : undefined,
      description: raw.description ? String(raw.description) : undefined,
      category: raw.category ? String(raw.category) : undefined,
      image_url: imageUrl,
      price_cents: typeof raw.price_cents === "number" && Number.isFinite(raw.price_cents) ? raw.price_cents : null,
      location: raw.location ? String(raw.location) : raw.address ? String(raw.address) : null,
      verified: Boolean(raw.verified || raw.is_verified),
      whatsapp,
      lat: hasCoords ? Number(lat) : null,
      lng: hasCoords ? Number(lng) : null,
      source_table: raw.source_table ? String(raw.source_table) : undefined,
      href,
      action,
    });

    if (hasCoords) {
      mapPlaces.push({
        id,
        name: title,
        category: String(raw.category || raw.subtitle || raw.kind || "Local"),
        description: raw.description ? String(raw.description) : undefined,
        address: String(raw.address || raw.location || options?.city || "Local verificado"),
        neighborhood: raw.neighborhood ? String(raw.neighborhood) : undefined,
        city: raw.city ? String(raw.city) : options?.city,
        state: raw.state ? String(raw.state) : options?.state,
        lat: Number(lat),
        lng: Number(lng),
        phone,
        whatsapp,
        image_url: imageUrl,
        verified: Boolean(raw.verified || raw.is_verified),
        distance_km: typeof raw.distance_km === "number" && Number.isFinite(raw.distance_km) ? raw.distance_km : null,
        is_open: typeof raw.is_open === "boolean" ? raw.is_open : null,
        rating: typeof raw.rating === "number" && Number.isFinite(raw.rating) ? raw.rating : null,
        slug: raw.slug ? String(raw.slug) : null,
        store_id: raw.action?.payload?.store_id ? String(raw.action.payload.store_id) : null,
        href,
        action,
      });
    }
  }

  if (sanitizedItems.length === 0) return [];

  const blocks: VisualStructuredBlock[] = [];

  blocks.push({
    type: "visual_bento_grid",
    data: {
      title: options?.title || "Resultados no Waesy",
      query: options?.query,
      source: "platform",
      featuredLayout: sanitizedItems.length >= 3 && Boolean(sanitizedItems[0]?.image_url),
      items: sanitizedItems,
    } satisfies VisualBentoGridBlockData,
  });

  if (mapPlaces.length > 0) {
    blocks.push({
      type: "interactive_map",
      data: {
        title: options?.city ? `Mapa em ${options.city}` : "Locais no Mapa",
        city: options?.city,
        state: options?.state,
        userLat: hasValidCoordinates(options?.userLat, options?.userLng) ? options?.userLat : undefined,
        userLng: hasValidCoordinates(options?.userLat, options?.userLng) ? options?.userLng : undefined,
        places: mapPlaces,
      } satisfies InteractiveMapBlockData,
    });
  }

  return blocks;
}

/**
 * Converte lista de estabelecimentos reais em `place_spotlight` (unico) ou `interactive_map`.
 */
export function buildVisualBlocksFromPlaces(
  places: Array<Record<string, any>>,
  options?: {
    title?: string;
    city?: string;
    state?: string;
    userLat?: number;
    userLng?: number;
  },
): VisualStructuredBlock[] {
  if (!Array.isArray(places) || places.length === 0) return [];

  const sanitized: InteractiveMapPlaceItem[] = [];
  for (const raw of places.slice(0, 12)) {
    const id = String(raw?.id || raw?.store_id || "").trim();
    const name = String(raw?.name || raw?.business_name || "").trim();
    if (!id || !name) continue;

    const lat = typeof raw.lat === "number" ? raw.lat : typeof raw.latitude === "number" ? raw.latitude : null;
    const lng = typeof raw.lng === "number" ? raw.lng : typeof raw.longitude === "number" ? raw.longitude : null;
    const hasCoords = hasValidCoordinates(lat, lng);
    const href = sanitizeVisualInternalHref(
      raw.href || (raw.slug ? `/loja/${encodeURIComponent(String(raw.slug))}` : `/places/${encodeURIComponent(id)}`),
    );

    sanitized.push({
      id,
      name,
      category: raw.category ? String(raw.category) : "Empresa Local",
      description: raw.description ? String(raw.description) : undefined,
      address: raw.address ? String(raw.address) : undefined,
      neighborhood: raw.neighborhood ? String(raw.neighborhood) : undefined,
      city: raw.city ? String(raw.city) : options?.city,
      state: raw.state ? String(raw.state) : options?.state,
      lat: hasCoords ? Number(lat) : null,
      lng: hasCoords ? Number(lng) : null,
      phone: cleanPhoneOrWhatsapp(raw.phone || raw.contact_phone),
      whatsapp: cleanPhoneOrWhatsapp(raw.whatsapp || raw.contact_whatsapp),
      image_url: sanitizeVisualMediaUrl(raw.image_url || raw.imageUrl || raw.banner_url || raw.cover_url || raw.avatar_url),
      verified: Boolean(raw.verified || raw.is_verified),
      distance_km: typeof raw.distance_km === "number" && Number.isFinite(raw.distance_km) ? raw.distance_km : null,
      is_open: typeof raw.is_open === "boolean" ? raw.is_open : null,
      rating: typeof raw.rating === "number" && Number.isFinite(raw.rating) ? raw.rating : null,
      slug: raw.slug ? String(raw.slug) : null,
      store_id: raw.store_id ? String(raw.store_id) : null,
      href,
      action: href
        ? {
            id: `open-place-${id}`,
            label: "Ver Perfil",
            action_type: "open_place",
            payload: { placeId: id, slug: raw.slug, storeId: raw.store_id, href },
          }
        : undefined,
    });
  }

  if (sanitized.length === 0) return [];

  if (sanitized.length === 1) {
    const p = sanitized[0];
    return [
      {
        type: "place_spotlight",
        data: {
          id: p.id,
          name: p.name,
          category: p.category,
          description: p.description,
          address: p.address,
          neighborhood: p.neighborhood,
          city: p.city,
          state: p.state,
          lat: p.lat,
          lng: p.lng,
          phone: p.phone,
          whatsapp: p.whatsapp,
          image_url: p.image_url,
          verified: p.verified,
          href: p.href,
          is_open: p.is_open,
          rating: p.rating,
          slug: p.slug,
          store_id: p.store_id,
        } satisfies PlaceSpotlightBlockData,
      },
    ];
  }

  return [
    {
      type: "interactive_map",
      data: {
        title: options?.title || "Estabelecimentos no Mapa",
        city: options?.city,
        state: options?.state,
        userLat: hasValidCoordinates(options?.userLat, options?.userLng) ? options?.userLat : undefined,
        userLng: hasValidCoordinates(options?.userLat, options?.userLng) ? options?.userLng : undefined,
        places: sanitized,
      } satisfies InteractiveMapBlockData,
    },
  ];
}

/**
 * Converte resultados estruturados reais de ferramentas MCP em blocos visuais inline.
 */
export function buildVisualBlocksFromMcpTool(
  toolName: string,
  jsonContent: Record<string, any> | null | undefined,
): VisualStructuredBlock[] {
  if (!jsonContent || typeof jsonContent !== "object") return [];
  const tool = String(toolName || "").toLowerCase();

  // 1. Tabelas estruturadas
  if (
    tool === "copilot_build_data_table" &&
    Array.isArray(jsonContent.headers) &&
    Array.isArray(jsonContent.rows)
  ) {
    return [
      {
        type: "table",
        data: {
          title: String(jsonContent.title || "Tabela de Dados"),
          headers: jsonContent.headers,
          rows: jsonContent.rows,
        },
      },
    ];
  }

  // 2. Ferramentas geograficas / locais
  if (
    /place|geo|nearby|directory|map/.test(tool) &&
    Array.isArray(jsonContent.places || jsonContent.results || jsonContent.items)
  ) {
    const rawPlaces = (jsonContent.places || jsonContent.results || jsonContent.items) as Array<Record<string, any>>;
    return buildVisualBlocksFromPlaces(rawPlaces, {
      title: String(jsonContent.title || "Estabelecimentos no Mapa"),
      city: typeof jsonContent.city === "string" ? jsonContent.city : undefined,
      state: typeof jsonContent.state === "string" ? jsonContent.state : undefined,
    });
  }

  // 3. Ferramentas de busca em catalogo / viagens / eventos / classificados / noticias
  if (
    /search_|catalog|products|tourism|events|classifieds|news/.test(tool) &&
    Array.isArray(jsonContent.results || jsonContent.items || jsonContent.products)
  ) {
    const rawItems = (jsonContent.results || jsonContent.items || jsonContent.products) as Array<Record<string, any>>;
    const normalizedCards = rawItems.map((it, idx) => ({
      id: String(it.id || `mcp-item-${idx}`),
      kind: it.kind || (tool.includes("tourism") ? "travel" : tool.includes("event") ? "event" : "product"),
      title: String(it.title || it.name || it.business_name || "Item"),
      subtitle: it.subtitle || it.category || undefined,
      description: it.description || it.summary || undefined,
      category: it.category || undefined,
      image_url: it.thumbnailUrl || it.image_url || it.imageUrl || it.cover_url || null,
      price_cents:
        typeof it.price_cents === "number"
          ? it.price_cents
          : typeof it.priceBrl === "number"
            ? Math.round(it.priceBrl * 100)
            : null,
      location: it.location || it.destination || it.address || it.city || null,
      lat: it.lat ?? it.latitude ?? null,
      lng: it.lng ?? it.longitude ?? null,
      whatsapp: it.whatsapp || it.contact_whatsapp || null,
      verified: Boolean(it.verified || it.is_verified),
      href: it.href || (it.slug ? `/produto/${encodeURIComponent(String(it.slug))}` : null),
    }));
    return buildVisualBlocksFromPlatformCards(normalizedCards, {
      title: String(jsonContent.title || "Resultados da Plataforma"),
      city: typeof jsonContent.city === "string" ? jsonContent.city : undefined,
    });
  }

  // 4. Ferramentas de metricas executivas, financeiro ou vitalidade
  if (/(executive_pulse|financial_summary|sales_analytics|attendance_vitality|analytics)/.test(tool)) {
    const kpis: KpiDashboardBlockData["kpis"] = [];
    if (Array.isArray(jsonContent.kpis)) {
      for (const k of jsonContent.kpis.slice(0, 8)) {
        if (k?.label && k?.value !== undefined) {
          kpis.push({
            id: String(k.id || k.label),
            label: String(k.label),
            value: k.value,
            changePercent: typeof k.changePercent === "number" ? k.changePercent : undefined,
            periodLabel: k.periodLabel ? String(k.periodLabel) : undefined,
            trend: k.trend === "up" || k.trend === "down" ? k.trend : "neutral",
          });
        }
      }
    } else {
      const fmtBrl = (cents: number) =>
        new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
      if (typeof jsonContent.totalRevenueCents === "number") {
        kpis.push({ id: "rev", label: "Receita", value: fmtBrl(jsonContent.totalRevenueCents), trend: "neutral" });
      }
      if (typeof jsonContent.ordersCount === "number") {
        kpis.push({ id: "ord", label: "Pedidos", value: jsonContent.ordersCount, trend: "neutral" });
      }
      if (typeof jsonContent.unreadThreads === "number" || typeof jsonContent.waitingCount === "number") {
        kpis.push({
          id: "threads",
          label: "Aguardando Resposta",
          value: Number(jsonContent.unreadThreads ?? jsonContent.waitingCount ?? 0),
          trend: "neutral",
        });
      }
      if (typeof jsonContent.activeLeads === "number") {
        kpis.push({ id: "leads", label: "Leads Ativos", value: jsonContent.activeLeads, trend: "neutral" });
      }
    }

    const breakdowns = Array.isArray(jsonContent.breakdowns)
      ? jsonContent.breakdowns
          .filter((b: any) => b?.label && typeof b?.value === "number")
          .map((b: any) => ({
            label: String(b.label),
            value: Number(b.value),
            percentage: Number(b.percentage || 0),
          }))
      : [];

    const alerts = Array.isArray(jsonContent.alerts)
      ? jsonContent.alerts.map((a: unknown) => String(a)).filter(Boolean)
      : [];

    const blocks: VisualStructuredBlock[] = [];
    if (kpis.length > 0 || breakdowns.length > 0) {
      blocks.push({
        type: "kpi_dashboard",
        data: {
          title: String(jsonContent.title || "Painel Operacional"),
          subtitle: jsonContent.subtitle ? String(jsonContent.subtitle) : undefined,
          kpis,
          breakdowns,
          alerts,
        } satisfies KpiDashboardBlockData,
      });
    }

    const chartPoints = Array.isArray(jsonContent.series || jsonContent.chartData)
      ? (jsonContent.series || jsonContent.chartData)
      : breakdowns.length >= 2
        ? breakdowns.map((b) => ({ name: b.label, value: b.value }))
        : [];
    if (chartPoints.length >= 2) {
      blocks.push({
        type: "inline_chart",
        data: {
          title: String(jsonContent.chartTitle || jsonContent.title || "Distribuicao"),
          chartType: jsonContent.chartType === "line" || jsonContent.chartType === "area" || jsonContent.chartType === "pie"
            ? jsonContent.chartType
            : "bar",
          data: chartPoints.map((pt: any) => ({
            name: String(pt.name || pt.label || ""),
            value: Number(pt.value || 0),
          })),
        } satisfies InlineChartBlockData,
      });
    }
    return blocks;
  }

  return [];
}

export interface BuildSdrVisualContextInput {
  userQuestion: string;
  item?: {
    id?: string;
    title?: string;
    description?: string;
    priceCents?: number | null;
    slug?: string | null;
    images?: unknown[];
    address?: string | null;
    city?: string | null;
    state?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
  store?: {
    id?: string | null;
    name?: string | null;
    slug?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    lat?: number | null;
    lng?: number | null;
    phone?: string | null;
    whatsapp?: string | null;
    logoUrl?: string | null;
    coverUrl?: string | null;
    paymentInstructions?: string | null;
  } | null;
  complementaryProducts?: Array<{
    id?: string;
    title: string;
    price_cents?: number | null;
    slug?: string | null;
    category?: string | null;
    description?: string | null;
    images?: unknown[];
  }>;
  policies?: string[];
  workingHoursSummary?: string | null;
}

/**
 * Gera blocos visuais inline 100% ancorados nos dados reais da loja/item durante atendimento SDR.
 * Retorna `undefined` caso a pergunta nao demande superficie visual ou faltem dados reais.
 */
export function buildVisualBlocksForSdrContext(
  input: BuildSdrVisualContextInput,
): { blocks: VisualStructuredBlock[] } | undefined {
  const q = String(input.userQuestion || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!q.trim()) return undefined;

  const blocks: VisualStructuredBlock[] = [];
  const store = input.store;
  const item = input.item;
  const complementary = Array.isArray(input.complementaryProducts) ? input.complementaryProducts : [];

  // 1. Localizacao, endereco, retirada, horario, contato ou mapa
  if (
    /\b(onde|endereco|local|localizacao|fica|mapa|retirada|retirar|horario|funcionamento|atendimento|whatsapp|telefone|contato)\b/.test(q)
  ) {
    const resolvedLat = hasValidCoordinates(item?.lat, item?.lng)
      ? item?.lat
      : hasValidCoordinates(store?.lat, store?.lng)
        ? store?.lat
        : null;
    const resolvedLng = hasValidCoordinates(item?.lat, item?.lng)
      ? item?.lng
      : hasValidCoordinates(store?.lat, store?.lng)
        ? store?.lng
        : null;
    const address = item?.address || store?.address || undefined;
    const city = item?.city || store?.city || undefined;
    const state = item?.state || store?.state || undefined;
    const whatsapp = cleanPhoneOrWhatsapp(store?.whatsapp);
    const phone = cleanPhoneOrWhatsapp(store?.phone);

    if (address || city || hasValidCoordinates(resolvedLat, resolvedLng) || input.workingHoursSummary || whatsapp || phone) {
      const storeHref = store?.slug ? sanitizeVisualInternalHref(`/loja/${encodeURIComponent(store.slug)}`) : null;
      blocks.push({
        type: "place_spotlight",
        data: {
          id: store?.id || item?.id || undefined,
          name: store?.name || item?.title || "Atendimento Oficial",
          address,
          city,
          state,
          lat: resolvedLat,
          lng: resolvedLng,
          phone,
          whatsapp,
          image_url: sanitizeVisualMediaUrl(store?.coverUrl || store?.logoUrl),
          logo_url: sanitizeVisualMediaUrl(store?.logoUrl),
          working_hours: input.workingHoursSummary || undefined,
          href: storeHref,
          verified: true,
          slug: store?.slug || null,
          store_id: store?.id || null,
        } satisfies PlaceSpotlightBlockData,
      });
    }
  }

  // 2. Fotos / galeria de imagens reais
  if (/\b(foto|fotos|imagem|imagens|galeria|mostrar|mostre|visual)\b/.test(q)) {
    const validImages = normalizeImageList(item?.images || []);
    if (validImages.length >= 2) {
      blocks.push({
        type: "media_gallery",
        data: {
          title: item?.title ? `Fotos de ${item.title}` : "Galeria Real",
          items: validImages.slice(0, 8).map((url, idx) => ({
            id: `img-${idx}`,
            url,
            alt: `${item?.title || "Item"} (${idx + 1})`,
          })),
        } satisfies VisualMediaGalleryBlockData,
      });
    }
  }

  // 3. Comparacao ou outras opcoes do catalogo real
  if (
    complementary.length > 0 &&
    /\b(compar[a-z]*|diferenca|opcoes|outros|catalogo|cardapio|pacotes|modelos|recomend[a-z]*|sugest[a-z]*)\b/.test(q)
  ) {
    const isCompare = /\b(compar[a-z]*|diferenca|melhor|vs)\b/.test(q);
    if (isCompare && item?.title && complementary.length >= 1) {
      const compareItems: ComparisonMatrixItem[] = [
        {
          id: item.id || "current-item",
          title: item.title,
          subtitle: "Item em visualizacao",
          image_url: normalizeImageList(item.images || [])[0] || null,
          price_cents: typeof item.priceCents === "number" ? item.priceCents : null,
          highlights: item.description ? [item.description.slice(0, 120)] : undefined,
        },
        ...complementary.slice(0, 3).map((p, idx) => {
          const href = p.slug ? sanitizeVisualInternalHref(`/produto/${encodeURIComponent(p.slug)}`) : null;
          return {
            id: p.id || `comp-${idx}`,
            title: p.title,
            subtitle: p.category || "Opcao da loja",
            image_url: normalizeImageList(p.images || [])[0] || null,
            price_cents: typeof p.price_cents === "number" ? p.price_cents : null,
            highlights: p.description ? [p.description.slice(0, 120)] : undefined,
            href,
            action: href
              ? {
                  id: `cmp-open-${p.id || idx}`,
                  label: "Ver Opcao",
                  action_type: "navigate" as const,
                  payload: { href },
                }
              : undefined,
          };
        }),
      ];
      blocks.push({
        type: "comparison_matrix",
        data: {
          title: "Comparativo Real de Opcoes",
          items: compareItems,
        } satisfies ComparisonMatrixBlockData,
      });
    } else {
      const bentoItems: VisualBentoCardItem[] = complementary.slice(0, 6).map((p, idx) => {
        const href = p.slug ? sanitizeVisualInternalHref(`/produto/${encodeURIComponent(p.slug)}`) : null;
        return {
          id: p.id || `bento-${idx}`,
          kind: "product",
          title: p.title,
          subtitle: p.category || undefined,
          description: p.description ? p.description.slice(0, 140) : undefined,
          image_url: normalizeImageList(p.images || [])[0] || null,
          price_cents: typeof p.price_cents === "number" ? p.price_cents : null,
          verified: true,
          href,
          action: href
            ? {
                id: `bento-open-${p.id || idx}`,
                label: "Ver Produto",
                action_type: "navigate" as const,
                payload: { href, product_id: p.id, store_id: store?.id },
              }
            : undefined,
        };
      });
      blocks.push({
        type: "visual_bento_grid",
        data: {
          title: store?.name ? `Opcoes em ${store.name}` : "Catalogo da Loja",
          items: bentoItems,
        } satisfies VisualBentoGridBlockData,
      });
    }
  }

  // 4. Condicoes de pagamento / Pix / parcelamento / politicas oficiais
  if (/\b(pix|parcel[a-z]*|cartao|pagamento|pagar|cancelamento|garantia|troca|devolucao|politica)\b/.test(q)) {
    const keyPoints: string[] = [];
    if (store?.paymentInstructions?.trim()) {
      keyPoints.push(store.paymentInstructions.trim());
    }
    for (const pol of input.policies || []) {
      if (pol?.trim()) keyPoints.push(pol.trim());
    }
    if (keyPoints.length > 0) {
      blocks.push({
        type: "summary_card",
        data: {
          title: "Condicoes e Politicas Oficiais",
          summary: store?.name ? `Informacoes verificadas de ${store.name}` : undefined,
          key_points: keyPoints.slice(0, 5),
        },
      });
    }
  }

  return blocks.length > 0 ? { blocks } : undefined;
}
