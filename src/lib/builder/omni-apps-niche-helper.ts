import { resolveUnifiedNicheId, type UnifiedNicheId } from "@/lib/niches/niche-ssot";
import type { OmniAppBlueprint, OmniAppId } from "@/types/omni-apps";
import type { OmniPageDocument } from "@/types/omni-builder";
import type { BuilderPageItem } from "@/components/admin/builder/builder-pages-panel";

export interface ProvisionedAppPagePayload {
  id: string;
  slug: string;
  title: string;
  isHome?: boolean;
  snapshot?: OmniPageDocument;
}

/**
 * Extrai o nicho real da loja com prioridade sobre `storeData` (niche/segment/settings)
 * antes de cair no `document.niche` genérico.
 */
export function resolveStoreEffectiveNiche(
  storeData?: Record<string, any> | null,
  documentNiche?: string | null,
): UnifiedNicheId {
  const candidates = [
    storeData?.niche,
    storeData?.segment,
    storeData?.category,
    storeData?.settings?.niche,
    storeData?.settings?.segment,
    storeData?.settings?.business_niche,
    documentNiche && documentNiche !== "general" ? documentNiche : null,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return resolveUnifiedNicheId(candidate);
    }
  }
  return resolveUnifiedNicheId(documentNiche || "retail");
}

const NICHE_TO_RECOMMENDED_APPS: Record<UnifiedNicheId, OmniAppId[]> = {
  tourism: ["tourism", "appointments", "events"],
  gastronomy: ["delivery", "biolink"],
  market_perishables: ["supermarket", "ecommerce"],
  pharmacy: ["ecommerce", "supermarket"],
  retail: ["ecommerce", "supermarket", "biolink"],
  events: ["events", "biolink"],
  beauty_salon: ["appointments", "biolink"],
  barbershop: ["appointments", "biolink"],
  aesthetics_clinic: ["appointments", "biolink"],
  healthcare: ["appointments", "biolink"],
  dental: ["appointments", "biolink"],
  psychology: ["appointments", "biolink"],
  vet_petshop: ["appointments", "ecommerce"],
  automotive: ["appointments", "ecommerce"],
  services: ["appointments", "biolink"],
  law_firm: ["appointments", "news"],
  accounting: ["appointments", "news"],
  real_estate: ["ecommerce", "biolink"],
  education: ["news", "events", "appointments"],
  organizations: ["news", "events", "biolink"],
  generic: ["ecommerce", "biolink"],
};

export function resolveRecommendedOmniAppIds(
  storeNicheOrData?: string | Record<string, any> | null,
): OmniAppId[] {
  const nicheId =
    typeof storeNicheOrData === "string"
      ? resolveUnifiedNicheId(storeNicheOrData)
      : resolveStoreEffectiveNiche(storeNicheOrData || null, null);
  return NICHE_TO_RECOMMENDED_APPS[nicheId] || NICHE_TO_RECOMMENDED_APPS.generic;
}

export function isOmniAppRecommendedForStore(
  appId: OmniAppId,
  storeNicheOrData?: string | Record<string, any> | null,
): boolean {
  if (!storeNicheOrData) return false;
  if (typeof storeNicheOrData === "string" && storeNicheOrData.trim().toLowerCase() === "general") {
    return false;
  }
  const recommended = resolveRecommendedOmniAppIds(storeNicheOrData);
  return recommended[0] === appId;
}

/**
 * Ordena blueprints priorizando primeiro o módulo primário recomendado para o nicho da loja,
 * seguido pelos secundários compatíveis.
 */
export function sortOmniAppBlueprintsForNiche(
  blueprints: OmniAppBlueprint[],
  storeNicheOrData?: string | Record<string, any> | null,
): OmniAppBlueprint[] {
  if (!storeNicheOrData) return blueprints;
  const recommended = resolveRecommendedOmniAppIds(storeNicheOrData);
  return [...blueprints].sort((a, b) => {
    const idxA = recommended.indexOf(a.id);
    const idxB = recommended.indexOf(b.id);
    const scoreA = idxA === -1 ? 99 : idxA;
    const scoreB = idxB === -1 ? 99 : idxB;
    return scoreA - scoreB;
  });
}

/**
 * Determina com precisão se um Omni App já foi instalado na loja,
 * verificando `installed_app_id` ou o slug exclusivo da página principal (`isHome`),
 * evitando falsos positivos em slugs compartilhados (`pedidos`, `produto`, `carrinho`).
 */
export function isOmniAppInstalled(
  blueprint: OmniAppBlueprint,
  installedAppKeys: readonly string[] = [],
  existingPageSlugs: readonly string[] = [],
): boolean {
  const normalizedKeys = new Set(
    installedAppKeys
      .map((k) => String(k || "").trim().toLowerCase())
      .filter(Boolean),
  );
  if (normalizedKeys.has(blueprint.id.toLowerCase())) {
    return true;
  }

  const homePage = blueprint.pages.find((p) => p.isHome) || blueprint.pages[0];
  if (!homePage?.slug) return false;
  const homeSlug = homePage.slug.trim().toLowerCase().replace(/^\//, "");

  const normalizedSlugs = new Set(
    existingPageSlugs
      .map((s) => String(s || "").trim().toLowerCase().replace(/^\//, ""))
      .filter(Boolean),
  );
  return normalizedSlugs.has(homeSlug);
}

const NICHE_TO_WIX_BLOCK_CATEGORIES: Record<UnifiedNicheId, string[]> = {
  tourism: ["tourism", "hero", "vitrine_app"],
  gastronomy: ["gastronomy", "vitrine_app", "commerce"],
  market_perishables: ["vitrine_app", "commerce", "hero"],
  pharmacy: ["commerce", "vitrine_app", "hero"],
  retail: ["commerce", "vitrine_app", "hero"],
  events: ["vitrine_app", "hero", "commerce"],
  beauty_salon: ["services", "gallery", "hero"],
  barbershop: ["services", "gallery", "hero"],
  aesthetics_clinic: ["services", "gallery", "hero"],
  healthcare: ["services", "faq", "hero"],
  dental: ["services", "faq", "hero"],
  psychology: ["services", "faq", "hero"],
  vet_petshop: ["services", "commerce", "hero"],
  automotive: ["services", "commerce", "hero"],
  services: ["services", "hero", "faq"],
  law_firm: ["services", "faq", "hero"],
  accounting: ["services", "faq", "hero"],
  real_estate: ["gallery", "hero", "services"],
  education: ["news_editorial", "hero", "faq"],
  organizations: ["news_editorial", "hero", "faq"],
  generic: ["hero", "commerce", "vitrine_app"],
};

export function resolvePriorityWixBlockCategories(
  storeNicheOrData?: string | Record<string, any> | null,
): string[] {
  const nicheId =
    typeof storeNicheOrData === "string"
      ? resolveUnifiedNicheId(storeNicheOrData)
      : resolveStoreEffectiveNiche(storeNicheOrData || null, null);
  return NICHE_TO_WIX_BLOCK_CATEGORIES[nicheId] || NICHE_TO_WIX_BLOCK_CATEGORIES.generic;
}

/**
 * Ordena blocos do painel esquerdo priorizando primeiro os blocos cujo domínio/categoria
 * corresponde ao nicho real da loja (`niche-ssot.ts`).
 */
export function sortBlocksForStoreNiche<T extends { id: string; category?: string }>(
  blocks: readonly T[],
  blockToCategory: Record<string, string>,
  storeNicheOrData?: string | Record<string, any> | null,
): T[] {
  if (!storeNicheOrData) return [...blocks];
  const priorityCategories = resolvePriorityWixBlockCategories(storeNicheOrData);
  const nicheId =
    typeof storeNicheOrData === "string"
      ? resolveUnifiedNicheId(storeNicheOrData)
      : resolveStoreEffectiveNiche(storeNicheOrData || null, null);

  const scoreBlock = (block: T): number => {
    const mappedCat = blockToCategory[block.id] || block.category || "";
    const catIdx = priorityCategories.indexOf(mappedCat);
    if (catIdx === 0) return 0;
    if (block.id.toLowerCase().includes(nicheId)) return 1;
    if (catIdx > 0) return catIdx + 1;
    return 99;
  };

  return [...blocks].sort((a, b) => scoreBlock(a) - scoreBlock(b));
}

/**
 * Mescla páginas recém-provisionadas na árvore de páginas do editor sem duplicar IDs/slugs
 * e devolve a página principal (`isHome: true` ou primeira provisionada) pronta para abertura.
 */
export function mergeInstalledAppPagesIntoTree(
  currentPages: readonly BuilderPageItem[],
  installedPages: readonly ProvisionedAppPagePayload[],
  fallbackStoreTitle = "Loja",
): {
  nextPages: BuilderPageItem[];
  primaryPage: ProvisionedAppPagePayload | null;
} {
  if (!Array.isArray(installedPages) || installedPages.length === 0) {
    return { nextPages: [...currentPages], primaryPage: null };
  }

  const primaryPage =
    installedPages.find((p) => p.isHome) ||
    installedPages.find((p) => Array.isArray(p.snapshot?.blocks) && p.snapshot.blocks.length > 0) ||
    installedPages[0];

  const byId = new Map<string, BuilderPageItem>();
  const slugToId = new Map<string, string>();
  const ordered: BuilderPageItem[] = [];

  for (const existing of currentPages) {
    const normSlug = existing.slug.toLowerCase().replace(/^\//, "");
    byId.set(existing.id, existing);
    slugToId.set(normSlug, existing.id);
    ordered.push(existing);
  }

  for (const p of installedPages) {
    const normSlug = p.slug.toLowerCase().replace(/^\//, "");
    const formattedSlug = p.slug.startsWith("/") ? p.slug : `/${p.slug}`;
    const existingId = byId.has(p.id) ? p.id : slugToId.get(normSlug);

    if (existingId) {
      const idx = ordered.findIndex((item) => item.id === existingId);
      if (idx !== -1) {
        ordered[idx] = {
          ...ordered[idx],
          id: p.id,
          title: p.title || ordered[idx].title,
          slug: formattedSlug,
        };
      }
      continue;
    }

    const newItem: BuilderPageItem = {
      id: p.id,
      title: p.title,
      slug: formattedSlug,
      is_home: Boolean(p.isHome && ordered.length === 0),
      seo_title: `${p.title} | ${fallbackStoreTitle}`,
      seo_description: `Acesse ${p.title} na loja oficial.`,
    };
    byId.set(p.id, newItem);
    slugToId.set(normSlug, p.id);
    ordered.push(newItem);
  }

  return { nextPages: ordered, primaryPage };
}
