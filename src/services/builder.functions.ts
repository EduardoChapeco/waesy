/**
 * Builder Platform server functions Commerce
 *
 * BFF boundary for Experience Documents, Versions, and Nodes management.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAdmin } from "@/lib/server-access";
import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";
import { getOrSetMicroCache } from "@/lib/cache/micro-cache";
import { logSystemError } from "@/lib/logger";
import { getOpenStatus } from "@/lib/datetime";
import {
  ExperienceNodeSchema,
  ExperiencePageSchema,
  type ExperienceDocument,
  type ExperienceNode,
  type ExperiencePage,
  type ExperienceType,
} from "@/lib/builder/builder-types";

// ---------------------------------------------------------------------------
// Store Profile Hydration Helper
// Reads real store data from `stores` table and calculates open/closed status.
// Used by both the editor (draft) and public renderer (published).
// ---------------------------------------------------------------------------

async function hydrateStoreProfileForNode(
  db: ReturnType<typeof getServerClient>,
  store_id: string,
): Promise<Record<string, any> | null> {
  try {
    const { data: store } = await db
      .from("stores")
      .select("name, slug, description, address, city, state, phone, email, settings")
      .eq("id", store_id)
      .single();

    if (!store) return null;

    const settings = (store.settings || {}) as Record<string, any>;
    const extendedHours: any[] = settings.business_hours_extended || [];
    const holidayExceptions: any[] = settings.holiday_exceptions || [];
    const actionButtons: any[] = settings.action_buttons || [];

    const openStatus = getOpenStatus(extendedHours, holidayExceptions);

    return {
      store_hero: {
        name: store.name,
        slug: store.slug,
        description: store.description,
        logo_url: settings.logoUrl || null,
        cover_url: settings.cover_url || null,
      },
      store_contact: {
        name: store.name,
        phone: store.phone,
        whatsapp: settings.whatsappNumber || store.phone,
        email: store.email ?? null,
        address: store.address,
        city: store.city,
        state: store.state,
        latitude: settings.latitude ?? null,
        longitude: settings.longitude ?? null,
        website: settings.website ?? null,
        action_buttons: actionButtons,
      },
      store_hours: {
        is_open: openStatus.status === "open",
        status_text: openStatus.text,
        hours: extendedHours,
        holiday_exceptions: holidayExceptions,
      },
    };
  } catch {
    return null;
  }
}

async function hydrateBindings(
  nodes: ExperienceNode[],
  db: ReturnType<typeof getServerClient>,
  store_id: string,
): Promise<ExperienceNode[]> {
  const needsStoreProfile = nodes.some(
    (n) => n.data_bindings && n.data_bindings.source === "store_profile",
  );
  const storeProfileData = needsStoreProfile
    ? await hydrateStoreProfileForNode(db, store_id)
    : null;

  // --- BATCH FETCHING FOR PERFORMANCE (Eliminates N+1) ---
  const collectionSlugs = new Set<string>();
  let needsLatestProducts = false;
  let maxLatestLimit = 12;
  let needsReviews = false;
  let maxReviewsLimit = 6;
  const hotspotSlugs = new Set<string>();
  let needsEvents = false;
  let maxEventsLimit = 6;
  let needsClassifieds = false;
  let maxClassifiedsLimit = 6;
  let needsDestinations = false;
  let needsMarketingBanners = false;

  // 1. Map requirements
  nodes.forEach((node) => {
    const bindings = node.data_bindings || {};
    const bindingSource = bindings.source;

    if (bindingSource === "product_collection" && bindings.collection_slug) {
      collectionSlugs.add(bindings.collection_slug);
    } else if (bindingSource === "latest_products" || bindingSource === "dynamic_products") {
      needsLatestProducts = true;
      if (bindings.limit && bindings.limit > maxLatestLimit) {
        maxLatestLimit = bindings.limit;
      }
    } else if (bindingSource === "dynamic_reviews") {
      needsReviews = true;
      if (bindings.limit && bindings.limit > maxReviewsLimit) {
        maxReviewsLimit = bindings.limit;
      }
    } else if (bindingSource === "upcoming_events") {
      needsEvents = true;
      if (bindings.limit && bindings.limit > maxEventsLimit) {
        maxEventsLimit = bindings.limit;
      }
    } else if (bindingSource === "latest_classifieds") {
      needsClassifieds = true;
      if (bindings.limit && bindings.limit > maxClassifiedsLimit) {
        maxClassifiedsLimit = bindings.limit;
      }
    } else if (bindingSource === "marketing_banners") {
      needsMarketingBanners = true;
    } else if (
      bindingSource === "destinations_catalog" ||
      node.block_type === "tourism_destinations_carousel"
    ) {
      needsDestinations = true;
    }

    if (node.block_type === "image_hotspots" && Array.isArray(node.content?.hotspots)) {
      node.content.hotspots.forEach((h: any) => {
        if (h.product_slug) hotspotSlugs.add(h.product_slug);
      });
    }
  });

  // Helper
  const formatProduct = (p: any) => {
    const sortedMedia = p.media
      ? [...p.media].sort((a: any, b: any) => a.sort_order - b.sort_order)
      : [];
    const totalStock = Array.isArray(p.variants)
      ? p.variants.reduce((sum: number, v: any) => sum + (v.stock_on_hand ?? 0), 0)
      : 0;
    return {
      id: p.id,
      title: p.title,
      slug: p.slug,
      priceCents: p.price_cents,
      compareAtCents: p.compare_at_cents,
      coverUrl: sortedMedia[0]?.url || null,
      hoverUrl: sortedMedia[1]?.url || null,
      isOutOfStock: totalStock <= 0,
    };
  };

  // 2. Execute Batched Queries (Concurrent via Promise.all)
  const cache = {
    collections: {} as Record<string, any[]>,
    latest: [] as any[],
    reviews: [] as any[],
    hotspotsMap: new Map<string, any>(),
    events: [] as any[],
    classifieds: [] as any[],
    banners: [] as any[],
    destinations: [] as any[],
  };

  await Promise.all([
    // 2a. Collections
    (async () => {
      if (collectionSlugs.size === 0) return;
      try {
        const slugsArray = Array.from(collectionSlugs);
        const { data: cols } = await db
          .from("collections")
          .select("id, slug")
          .in("slug", slugsArray)
          .eq("store_id", store_id)
          .eq("status", "active");

        if (cols && cols.length > 0) {
          const colIds = cols.map((c) => c.id);
          const { data: junctions } = await db
            .from("product_collections")
            .select("collection_id, product_id")
            .in("collection_id", colIds);

          if (junctions && junctions.length > 0) {
            const pIds = Array.from(new Set(junctions.map((j) => j.product_id)));
            const { data: prods } = await db
              .from("products")
              .select(
                "id, title, slug, price_cents, compare_at_cents, " +
                  "media:product_media(url, alt, sort_order), " +
                  "variants:product_variants(stock_on_hand)",
              )
              .eq("status", "published")
              .eq("store_id", store_id)
              .in("id", pIds)
              .order("created_at", { ascending: false });

            if (prods) {
              const prodsById = new Map();
              (prods as any[]).forEach((p: any) => prodsById.set(p.id, formatProduct(p)));
              cols.forEach((c) => {
                const cPids = junctions
                  .filter((j) => j.collection_id === c.id)
                  .map((j) => j.product_id);
                cache.collections[c.slug] = cPids.map((pid) => prodsById.get(pid)).filter(Boolean);
              });
            }
          }
        }
      } catch (err) {
        console.error("[hydrateBindings] Collections error:", err);
      }
    })(),

    // 2b. Latest Products
    (async () => {
      if (!needsLatestProducts) return;
      try {
        const { data: latest } = await db
          .from("products")
          .select(
            "id, title, slug, price_cents, compare_at_cents, " +
              "media:product_media(url, alt, sort_order), " +
              "variants:product_variants(stock_on_hand)",
          )
          .eq("status", "published")
          .eq("store_id", store_id)
          .order("created_at", { ascending: false })
          .limit(maxLatestLimit);
        if (latest) cache.latest = latest.map(formatProduct);
      } catch (err) {
        console.error("[hydrateBindings] Latest Products error:", err);
      }
    })(),

    // 2c. Reviews
    (async () => {
      if (!needsReviews) return;
      try {
        const { data: reviews } = await db
          .from("reviews")
          .select("id, rating, comment, reviewer_name, user_id")
          .eq("status", "approved")
          .eq("store_id", store_id)
          .order("created_at", { ascending: false })
          .limit(maxReviewsLimit);
        if (reviews) {
          const userIds = Array.from(new Set(reviews.map((r: any) => r.user_id).filter(Boolean)));
          const profileMap = new Map<string, any>();
          if (userIds.length > 0) {
            const { data: profileRows } = await db
              .from("profiles")
              .select("id, full_name, avatar_url")
              .in("id", userIds);
            for (const p of profileRows || []) {
              profileMap.set(p.id, p);
            }
          }
          cache.reviews = reviews.map((r: any) => {
            const profile = (r.user_id ? profileMap.get(r.user_id) : null) || {};
            const authorName = (r.reviewer_name as string | null) || profile.full_name || "Cliente";
            return {
              author: authorName,
              role: "Cliente Verificado",
              content: r.comment || "",
              rating: r.rating,
              avatar_url: profile.avatar_url || null,
            };
          });
        }
      } catch (err) {
        console.error("[hydrateBindings] Reviews error:", err);
      }
    })(),

    // 2d. Hotspots
    (async () => {
      if (hotspotSlugs.size === 0) return;
      try {
        const { data: hProds } = await db
          .from("products")
          .select("id, title, slug, price_cents, compare_at_cents")
          .eq("store_id", store_id)
          .eq("status", "published")
          .in("slug", Array.from(hotspotSlugs));
        if (hProds) {
          hProds.forEach((p) => cache.hotspotsMap.set(p.slug, p));
        }
      } catch (err) {
        console.error("[hydrateBindings] Hotspots error:", err);
      }
    })(),

    // 2e. Events
    (async () => {
      if (!needsEvents) return;
      try {
        const { data: events } = await db
          .from("events")
          .select(
            "id, title, description, event_date, location, cover_image, ticket_lots(id, price_cents, capacity, sold_count)",
          )
          .eq("status", "published")
          .eq("store_id", store_id)
          .gte("event_date", new Date().toISOString())
          .order("event_date", { ascending: true })
          .limit(maxEventsLimit);
        if (events) {
          cache.events = events.map((e: any) => {
            const cheapestLot = (e.ticket_lots || []).reduce((min: number | null, lot: any) => {
              if (lot.capacity > lot.sold_count && (min === null || lot.price_cents < min)) {
                return lot.price_cents;
              }
              return min;
            }, null);
            return {
              id: e.id,
              title: e.title,
              description: e.description,
              event_date: e.event_date,
              location: e.location,
              cover_image: e.cover_image,
              price_cents: cheapestLot,
            };
          });
        }
      } catch (err) {
        console.error("[hydrateBindings] Events error:", err);
      }
    })(),

    // 2f. Classifieds
    (async () => {
      if (!needsClassifieds) return;
      try {
        const { data: classifieds } = await db
          .from("classifieds")
          .select(
            "id, title, content, category, price_cents, created_at, profiles!author_profile_id(full_name, avatar_url)",
          )
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .limit(maxClassifiedsLimit);
        if (classifieds) {
          cache.classifieds = classifieds.map((c: any) => ({
            id: c.id,
            title: c.title,
            content: c.content,
            category: c.category,
            price_cents: c.price_cents,
            created_at: c.created_at,
            author: (c.profiles as any)?.full_name || "Membro da Comunidade",
            avatar_url: (c.profiles as any)?.avatar_url || null,
          }));
        }
      } catch (err) {
        console.error("[hydrateBindings] Classifieds error:", err);
      }
    })(),

    // 2g. Marketing Banners
    (async () => {
      if (!needsMarketingBanners) return;
      try {
        const { data: banners } = await db
          .from("banners")
          .select(
            "title, subtitle, badge_text, media_url, media_type, target_type, target_url, cta_label",
          )
          .eq("store_id", store_id)
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .limit(10);
        if (banners && banners.length > 0) {
          cache.banners = banners.map((b: any) => ({
            title: b.title,
            subtitle: b.subtitle,
            image_url: b.media_url,
            mobile_image_url: b.media_url,
            link: b.target_url || "#",
            button_text: b.cta_label || "Ver Mais",
            alt_text: b.title,
          }));
        }
      } catch (err) {
        console.error("[hydrateBindings] Banners error:", err);
      }
    })(),

    // 2h. Destinations Catalog
    (async () => {
      if (!needsDestinations) return;
      try {
        const { data: dests } = await db
          .from("destinations")
          .select(
            "id, name, slug, city, state, iata_gateway, cover_image_url, gallery_urls, description, average_rating, highlights",
          )
          .eq("is_active", true)
          .limit(12);
        if (dests && dests.length > 0) {
          cache.destinations = dests.map((d: any) => ({
            id: d.id,
            name: d.name,
            country: d.state ? `${d.city ? d.city + " · " : ""}${d.state}` : "Brasil",
            priceFromCents: 0,
            durationDays: 5,
            imageUrl: d.cover_image_url || d.gallery_urls?.[0] || undefined,
            badge:
              d.iata_gateway ||
              (d.average_rating ? ` ${Number(d.average_rating).toFixed(1)}` : undefined),
          }));
        }
      } catch (err) {
        console.error("[hydrateBindings] Destinations error:", err);
      }
    })(),
  ]);

  // 3. Hydrate the nodes using cached data (O(N) operation without async DB calls)
  return nodes.map((node) => {
    const bindings = node.data_bindings || {};
    const bindingSource = bindings.source;
    let transient_data: any = {};

    if (bindingSource === "store_profile" && storeProfileData) {
      transient_data = storeProfileData;
    } else if (bindingSource === "marketing_banners") {
      transient_data = { banners: cache.banners };
    } else if (bindingSource === "product_collection" && bindings.collection_slug) {
      const items = cache.collections[bindings.collection_slug];
      if (items) transient_data = { products: items };
    } else if (bindingSource === "latest_products" || bindingSource === "dynamic_products") {
      const limit = (bindings.limit as number) || 12;
      transient_data = { products: cache.latest.slice(0, limit) };
    } else if (bindingSource === "dynamic_reviews") {
      const limit = (bindings.limit as number) || 6;
      transient_data = { reviews: cache.reviews.slice(0, limit) };
    } else if (bindingSource === "upcoming_events") {
      const limit = (bindings.limit as number) || 6;
      transient_data = { events: cache.events.slice(0, limit) };
    } else if (bindingSource === "latest_classifieds") {
      const limit = (bindings.limit as number) || 6;
      transient_data = { classifieds: cache.classifieds.slice(0, limit) };
    } else if (
      bindingSource === "destinations_catalog" ||
      node.block_type === "tourism_destinations_carousel"
    ) {
      if (cache.destinations && cache.destinations.length > 0) {
        transient_data = { destinations: cache.destinations };
      }
    }

    const enrichedNode = { ...node };
    if (Object.keys(transient_data).length > 0) {
      (enrichedNode as any).transient_data = transient_data;
    }

    if (
      enrichedNode.block_type === "image_hotspots" &&
      Array.isArray(enrichedNode.content?.hotspots)
    ) {
      const enrichedHotspots = enrichedNode.content.hotspots.map((h: any) => {
        if (h.product_slug && cache.hotspotsMap.has(h.product_slug)) {
          const p = cache.hotspotsMap.get(h.product_slug);
          return {
            ...h,
            title: h.title || p.title,
            price_cents: p.price_cents,
            product_id: p.id,
          };
        }
        return h;
      });
      enrichedNode.content = { ...enrichedNode.content, hotspots: enrichedHotspots };
    }

    return enrichedNode;
  });
}

// ---------------------------------------------------------------------------
// Documents CRUD
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Contexto de Loja Tolerante & Resiliente (Multi-Tenant & Global Admin)
// ---------------------------------------------------------------------------

export async function resolveStoreContext(
  identity?: {
    id: string | null;
    role?: string;
    store_id?: string | null;
    memberships?: Array<{ store_id: string; role?: string }>;
  },
  targetStoreId?: string | null,
  documentId?: string | null,
): Promise<string> {
  if (identity) {
    const isGlobalAdmin = identity.role === "platform_admin" || identity.role === "master";

    // 1. Se targetStoreId foi passado explicitamente
    if (targetStoreId) {
      if (isGlobalAdmin) return targetStoreId;
      if (identity.store_id === targetStoreId) return targetStoreId;
      if (identity.memberships?.some((m) => m.store_id === targetStoreId)) return targetStoreId;
      if (identity.store_id) return identity.store_id;
    }

    // 2. Se documentId foi fornecido, resolve do documento no banco
    if (documentId) {
      const db = getServerClient();
      const { data: doc } = await db
        .from("experience_documents")
        .select("store_id")
        .eq("id", documentId)
        .maybeSingle();

      if (doc?.store_id) {
        if (isGlobalAdmin) return doc.store_id;
        if (identity.store_id === doc.store_id) return doc.store_id;
        if (identity.memberships?.some((m) => m.store_id === doc.store_id)) return doc.store_id;
        throw new Error("Acesso negado ao documento desta loja.");
      }
    }

    // 3. Fallback para store_id ativo na identidade
    if (identity.store_id) {
      return identity.store_id;
    }

    // Administrador global também precisa declarar o tenant-alvo.
    // Nunca inferir uma loja arbitrária para uma operação de escrita/leitura.
    throw new Error("Nenhum contexto de loja válido encontrado para a operação do builder.");
  }

  const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
  const authCtx = await authorizeBuilderStoreContext({
    requestedStoreId: targetStoreId || undefined,
    documentId: documentId || undefined,
    allowPlatformRootForGlobalAdmin: true,
  });
  return authCtx.storeId;
}

export const listExperienceDocuments = createServerFn({ method: "GET" })
  .validator(z.object({ type: z.string().optional(), store_id: z.string().optional() }).optional())
  .handler(async ({ data: input }) => {
    try {
      const { getServerIdentity } = await import("@/lib/server-access");
      const identity = await getServerIdentity();
      if (!identity.id) throw new Error("Não autenticado.");

      const storeId = await resolveStoreContext(identity, input?.store_id);
      const db = getServerClient();

      let query = db
        .from("experience_documents")
        .select("*")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false });

      if (input?.type) {
        query = query.eq("document_type", input.type);
      }

      const { data, error } = await query;
      if (error) throw error;

      return data as ExperienceDocument[];
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[builder.functions] listExperienceDocuments error:", e);
      throw new Error("Erro ao listar documentos: " + (e?.message || String(e)));
    }
  });

async function hydrateOmniVitrineCollections(db: any, storeId: string | null): Promise<{
  classifieds: Array<Record<string, any>>;
  posts: Array<Record<string, any>>;
  flyers: Array<Record<string, any>>;
  events: Array<Record<string, any>>;
  jobs: Array<Record<string, any>>;
  stores: Array<Record<string, any>>;
  banners: Array<Record<string, any>>;
  hotpages: Array<Record<string, any>>;
  reviews: Array<Record<string, any>>;
  cmsCollections: Array<Record<string, any>>;
}> {
  const safeQuery = async (promise: PromiseLike<{ data?: any }>): Promise<Array<Record<string, any>>> => {
    try {
      const res = await promise;
      return Array.isArray(res?.data) ? (res.data as Array<Record<string, any>>) : [];
    } catch {
      return [];
    }
  };

  const [classifieds, posts, flyers, events, jobs, stores, banners, hotpages, rawReviews] = await Promise.all([
    storeId
      ? safeQuery(
          db
            .from("classifieds")
            .select("*")
            .eq("store_id", storeId)
            .eq("status", "active")
            .order("created_at", { ascending: false })
            .limit(24),
        )
      : Promise.resolve([]),
    storeId
      ? safeQuery(
          db
            .from("posts")
            .select("*")
            .eq("store_id", storeId)
            .order("created_at", { ascending: false })
            .limit(24),
        )
      : Promise.resolve([]),
    storeId
      ? safeQuery(
          db
            .from("store_promotional_flyers")
            .select("*")
            .eq("store_id", storeId)
            .eq("status", "active")
            .order("created_at", { ascending: false })
            .limit(16),
        )
      : Promise.resolve([]),
    storeId
      ? safeQuery(
          db
            .from("events")
            .select("*")
            .eq("store_id", storeId)
            .eq("status", "published")
            .order("event_date", { ascending: true })
            .limit(16),
        )
      : Promise.resolve([]),
    storeId
      ? safeQuery(
          db
            .from("jobs")
            .select("*")
            .eq("store_id", storeId)
            .eq("status", "active")
            .order("created_at", { ascending: false })
            .limit(16),
        )
      : Promise.resolve([]),
    safeQuery(
      db
        .from("stores")
        .select("id, name, slug, settings, city, state, logo_url, banner_url")
        .eq("is_active", true)
        .limit(16),
    ),
    safeQuery(
      db
        .from("banners")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .limit(12),
    ),
    safeQuery(
      db
        .from("hotpages")
        .select("id, slug, title, description, module, cover_image_url, badge_label, target_route, is_active")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .limit(12),
    ),
    storeId
      ? safeQuery(
          db
            .from("reviews")
            .select("id, rating, comment, reviewer_name, created_at, user_id")
            .eq("status", "approved")
            .eq("store_id", storeId)
            .order("created_at", { ascending: false })
            .limit(24),
        )
      : Promise.resolve([]),
  ]);

  const reviewUserIds = Array.from(new Set(rawReviews.map((r: any) => r.user_id).filter(Boolean)));
  const reviewProfileMap = new Map<string, any>();
  if (reviewUserIds.length > 0) {
    const profileRows = await safeQuery(
      db.from("profiles").select("id, full_name, avatar_url").in("id", reviewUserIds),
    );
    for (const p of profileRows) {
      reviewProfileMap.set(p.id, p);
    }
  }

  const reviews = rawReviews.map((r: any) => {
    const profile = (r.user_id ? reviewProfileMap.get(r.user_id) : null) || {};
    const authorName = (r.reviewer_name as string | null) || profile.full_name || "Cliente";
    return {
      id: r.id,
      name: authorName,
      author: authorName,
      role: "Cliente Verificado",
      comment: r.comment || "",
      content: r.comment || "",
      rating: Number(r.rating) || 5,
      avatarUrl: profile.avatar_url || "",
      avatar_url: profile.avatar_url || "",
      verified: true,
      created_at: r.created_at,
    };
  });

  const { loadPublicCmsCollectionsInternal } = await import("@/services/cms-collections.functions");
  const cmsCollections = storeId
    ? ((await loadPublicCmsCollectionsInternal(db, storeId)) as Array<Record<string, any>>)
    : [];

  return { classifieds, posts, flyers, events, jobs, stores, banners, hotpages, reviews, cmsCollections };
}

export const getExperienceDocument = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: input }) => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      const authCtx = await authorizeBuilderStoreContext({ documentId: input.id });
      const db = getServerClient();
      const doc = authCtx.document as Record<string, any>;
      const storeId = authCtx.storeId;

      // 2. Busca versões recentes priorizando rascunho ativo (draft) sobre publicada
      const { data: versions, error: versionsError } = await db
        .from("experience_versions")
        .select("*")
        .eq("document_id", input.id)
        .order("version_number", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(5);

      if (versionsError) throw versionsError;

      let version =
        versions?.find((v) => v.status === "draft") ||
        (versions && versions.length > 0 ? versions[0] : null);

      // Auto-cria versão rascunho inicial se inexistente
      if (!version) {
        const { data: newVer, error: createVerError } = await db
          .from("experience_versions")
          .insert({
            document_id: doc.id,
            version_number: 1,
            status: "draft",
          })
          .select()
          .single();

        if (!createVerError && newVer) {
          version = newVer;
        }
      }

      let nodes: ExperienceNode[] = [];

      // 3. Busca nós da versão ativa
      if (version) {
        const { data: nodesData, error: nodesError } = await db
          .from("experience_nodes")
          .select("*")
          .eq("version_id", version.id)
          .order("sort_order", { ascending: true });

        if (nodesError) throw nodesError;

        const rawNodes = (nodesData || []) as ExperienceNode[];
        nodes = await hydrateBindings(rawNodes, db, storeId);
      }

      const [vitrineCollections, storeRowRes] = await Promise.all([
        hydrateOmniVitrineCollections(db, storeId),
        storeId
          ? Promise.resolve(
              db
                .from("stores")
                .select("id, name, slug, description, primary_niche_id, vertical_sku, address, city, state, phone, email, cnpj, verified_badge_url, settings")
                .eq("id", storeId)
                .maybeSingle(),
            ).then(
              (r: any) => r?.data ?? null,
              () => null,
            )
          : Promise.resolve(null),
      ]);

      return {
        status: "ok" as const,
        data: {
          document: doc as ExperienceDocument,
          version,
          nodes,
          storeData: storeRowRes,
          ...vitrineCollections,
        },
      };
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[builder.functions] getExperienceDocument error:", e);
      throw new Error("Erro ao carregar documento: " + (e?.message || String(e)));
    }
  });

export const createExperienceDocument = createServerFn({ method: "POST" })
  .validator(
    z.object({
      title: z.string().min(1).max(200),
      slug: z.string().regex(/^[a-z0-9-]+$/),
      document_type: z.enum([
        "storefront",
        "biolink",
        "pwa",
        "campaign",
        "seller_showcase",
        "landing_page",
        "custom",
        "institutional",
      ]),
      template_id: z.string().optional(),
      store_id: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      const authCtx = await authorizeBuilderStoreContext({
        requestedStoreId: input.store_id,
        allowPlatformRootForGlobalAdmin: true,
      });
      const db = getServerClient();
      const storeData = { id: authCtx.storeId };

      // 1. Build initial OmniPageDocument snapshot from selected template
      const { createEmptyOmniPage } = await import("@/types/omni-builder");
      const { applyTemplateToPage } = await import("@/lib/builder/omni-templates");
      let initialOmniDoc = createEmptyOmniPage(
        input.slug,
        input.title,
        (input.document_type as any) || "general",
      );
      if (input.template_id && input.template_id !== "blank") {
        initialOmniDoc = applyTemplateToPage(initialOmniDoc, input.template_id);
      }

      // 2. Create Document with initial OmniPageDocument settings
      const { data: doc, error: docError } = await db
        .from("experience_documents")
        .insert({
          store_id: storeData.id,
          title: input.title,
          slug: input.slug,
          document_type: input.document_type,
          is_active: true,
          settings: {
            template_id: input.template_id || "blank",
            omni_page_draft: initialOmniDoc,
          },
        })
        .select()
        .single();

      if (docError) throw docError;

      // 3. Create Initial Version with document_snapshot
      const { data: version, error: versionError } = await db
        .from("experience_versions")
        .insert({
          document_id: doc.id,
          version_number: 1,
          status: "draft",
          document_snapshot: initialOmniDoc,
        })
        .select()
        .single();

      if (versionError) throw versionError;

      // 4. Inject Seed Template if provided
      if (input.template_id && input.template_id !== "blank") {
        const { randomUUID } = await import("crypto");
        let seedNodes: Partial<ExperienceNode>[] = [];

        if (input.template_id === "biolink_classic") {
          const sectionId = randomUUID();
          const containerId = randomUUID();

          seedNodes = [
            {
              id: sectionId,
              node_type: "section",
              block_type: "section",
              parent_id: null,
              sort_order: 0,
              design_tokens: { backgroundColor: "#f8fafc" },
            },
            {
              id: containerId,
              node_type: "container",
              block_type: "container",
              parent_id: sectionId,
              sort_order: 0,
              layout_rules: {
                maxWidth: "sm",
                display: "flex",
                flexDirection: "col",
                gap: "md",
                paddingX: "md",
                paddingY: "xl",
              },
            },
            {
              id: randomUUID(),
              node_type: "element",
              block_type: "rich_text",
              parent_id: containerId,
              sort_order: 0,
              content: {
                html: "<div style='text-align:center'><img src='https://github.com/shadcn.png' style='width:96px;height:96px;border-radius:50%;margin:0 auto;'/><h3>Meu Nome</h3><p>Minha biografia incrível</p></div>",
              },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "social_grid",
              parent_id: containerId,
              sort_order: 1,
              content: {
                items: [
                  { title: "Comprar Agora", link: "/", icon: "ShoppingBag" },
                  { title: "WhatsApp", link: "https://wa.me/5511999999999", icon: "Smartphone" },
                ],
              },
            },
          ];
        } else if (input.template_id === "landing_page") {
          const sectionId = randomUUID();
          const containerId = randomUUID();

          seedNodes = [
            {
              id: sectionId,
              node_type: "section",
              block_type: "section",
              parent_id: null,
              sort_order: 0,
            },
            {
              id: containerId,
              node_type: "container",
              block_type: "container",
              parent_id: sectionId,
              sort_order: 0,
              layout_rules: {
                maxWidth: "xl",
                display: "flex",
                flexDirection: "col",
                gap: "lg",
                paddingX: "md",
                paddingY: "lg",
              },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "hero_carousel",
              parent_id: containerId,
              sort_order: 0,
              content: {
                autoPlay: true,
                interval: 5,
                banners: [{ image_url: "" }],
              },
            },
            {
              id: randomUUID(),
              node_type: "element",
              block_type: "countdown_timer",
              parent_id: containerId,
              sort_order: 1,
              content: {
                target_date: new Date(Date.now() + 86400000).toISOString(),
                title: "Oferta Encerra em",
              },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "product_carousel",
              parent_id: containerId,
              sort_order: 2,
              content: { title: "Destaques da Coleção", subtitle: "As melhores ofertas pra você" },
              data_bindings: { source: "dynamic_products" },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "product_grid",
              parent_id: containerId,
              sort_order: 3,
              content: { title: "Mais Vendidos", subtitle: "Aproveite antes que acabe" },
              data_bindings: { source: "dynamic_products" },
            },
          ];
        } else if (input.template_id === "homepage_classic") {
          const sectionId = randomUUID();
          const containerId = randomUUID();

          seedNodes = [
            {
              id: sectionId,
              node_type: "section",
              block_type: "section",
              parent_id: null,
              sort_order: 0,
            },
            {
              id: containerId,
              node_type: "container",
              block_type: "container",
              parent_id: sectionId,
              sort_order: 0,
              layout_rules: {
                maxWidth: "full",
                display: "flex",
                flexDirection: "col",
                gap: "none",
                paddingX: "none",
                paddingY: "none",
              },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "hero_carousel",
              parent_id: containerId,
              sort_order: 0,
              content: {
                autoPlay: true,
                interval: 5,
                banners: [{ image_url: "" }],
              },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "product_carousel",
              parent_id: containerId,
              sort_order: 1,
              content: {
                title: "Produtos em Destaque",
                subtitle: "As últimas novidades da coleção",
              },
              data_bindings: { source: "dynamic_products" },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "bento_grid",
              parent_id: containerId,
              sort_order: 2,
              content: {
                items: [
                  {
                    title: "Verão",
                    image: "",
                    col_span: 2,
                  },
                ],
              },
            },
          ];
        } else if (input.template_id === "institutional_profile") {
          const sectionId = randomUUID();
          const containerId = randomUUID();

          seedNodes = [
            {
              id: sectionId,
              node_type: "section",
              block_type: "section",
              parent_id: null,
              sort_order: 0,
              design_tokens: { backgroundColor: "#ffffff" },
            },
            {
              id: containerId,
              node_type: "container",
              block_type: "container",
              parent_id: sectionId,
              sort_order: 0,
              layout_rules: {
                maxWidth: "xl",
                display: "flex",
                flexDirection: "col",
                gap: "xl",
                paddingX: "md",
                paddingY: "2xl",
              },
            },
            {
              id: randomUUID(),
              node_type: "element",
              block_type: "rich_text",
              parent_id: containerId,
              sort_order: 0,
              content: {
                html: "<div style='text-align:center'><h1 style='font-size:3rem;font-weight:bold;margin-bottom:1rem;'>Nossa Essência</h1><p style='color:#64748b;font-size:1.25rem;max-width:40rem;margin:0 auto;'>Conectando você ao melhor do design e conforto desde o primeiro passo.</p></div>",
              },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "timeline_history",
              parent_id: containerId,
              sort_order: 1,
              content: {
                title: "Como tudo começou",
                events: [
                  {
                    year: "2015",
                    title: "Fundação",
                    description: "Início da nossa jornada vendendo sapatos artesanais.",
                  },
                  {
                    year: "2020",
                    title: "Expansão Nacional",
                    description: "Chegamos a todos os estados do Brasil.",
                  },
                ],
              },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "split_banner",
              parent_id: containerId,
              sort_order: 2,
              content: {
                title: "Conforto Incomparável",
                description:
                  "Experimente a leveza e a flexibilidade que só os nossos produtos oferecem.",
                button_text: "Conhecer Coleção",
                button_link: "/marketplace",
                image_position: "right",
              },
            },
            {
              id: randomUUID(),
              node_type: "composition",
              block_type: "testimonial_carousel",
              parent_id: containerId,
              sort_order: 3,
              content: {
                title: "O que dizem de nós",
                subtitle: "A opinião de quem já usa Waesy.",
              },
              data_bindings: { source: "dynamic_reviews" },
            },
          ];
        }

        if (seedNodes.length > 0) {
          const nodesToInsert = seedNodes.map((n) => ({
            ...n,
            version_id: version.id,
          }));
          await db.from("experience_nodes").insert(nodesToInsert);
        }
      }

      return { status: "success" as const, data: { document: doc, version } };
    } catch (e: unknown) {
      console.error("[builder.functions] createExperienceDocument error:", e);
      throw new Error("Erro ao criar documento.");
    }
  });

export const listMediaAssets = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
    const authCtx = await authorizeBuilderStoreContext({ allowPlatformRootForGlobalAdmin: true });
    const db = getServerClient();

    const { data, error } = await db
      .from("media_assets")
      .select("*")
      .eq("store_id", authCtx.storeId)
      .order("created_at", { ascending: false });

    if (error) throw error;

    return data;
  } catch (e: unknown) {
    console.error("[builder.functions] listMediaAssets error:", e);
    throw new Error((e instanceof Error ? e.message : String(e)) || "Erro ao carregar mídias");
  }
});

export const updateExperienceDocument = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      title: z.string().min(1).max(200),
      slug: z.string().regex(/^[a-z0-9-]+$/),
      is_active: z.boolean(),
      seo_metadata: z.record(z.any()).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      const authCtx = await authorizeBuilderStoreContext({ documentId: input.id });
      const db = getServerClient();

      // Check slug collision within the same store
      const { data: existing } = await db
        .from("experience_documents")
        .select("id")
        .eq("store_id", authCtx.storeId)
        .eq("slug", input.slug)
        .neq("id", input.id)
        .eq("is_active", true)
        .maybeSingle();

      if (existing) {
        throw new Error("Este slug já está em uso por outra página ativa.");
      }

      const updatePayload: Record<string, any> = {
        title: input.title,
        slug: input.slug,
        is_active: input.is_active,
        updated_at: new Date().toISOString(),
      };
      if (input.seo_metadata) {
        updatePayload.seo_metadata = {
          ...((authCtx.document?.seo_metadata as Record<string, any>) || {}),
          ...input.seo_metadata,
        };
      }

      const { error } = await db
        .from("experience_documents")
        .update(updatePayload)
        .eq("id", input.id)
        .eq("store_id", authCtx.storeId);

      if (error) throw error;

      return { status: "success" as const };
    } catch (e: unknown) {
      console.error("[builder.functions] updateExperienceDocument error:", e);
      throw new Error(e instanceof Error ? e.message : "Erro ao atualizar configurações.");
    }
  });

const HOME_TEMPLATES: Record<string, (ids: () => string) => any[]> = {
  blank: () => [],

  classic_commerce: (uid) => {
    const s1 = uid();
    const c1 = uid();
    const s2 = uid();
    const c2 = uid();
    const s3 = uid();
    const c3 = uid();
    return [
      { id: s1, node_type: "section", block_type: "section", parent_id: null, sort_order: 0 },
      {
        id: c1,
        node_type: "container",
        block_type: "container",
        parent_id: s1,
        sort_order: 0,
        layout_rules: {
          maxWidth: "full",
          display: "flex",
          flexDirection: "col",
          gap: "none",
          paddingX: "none",
          paddingY: "none",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "hero_carousel",
        parent_id: c1,
        sort_order: 0,
        content: {
          slides: [
            { title: "Nova Coleção", subtitle: "Chegou agora", button_text: "Ver produtos" },
          ],
        },
      },

      { id: s2, node_type: "section", block_type: "section", parent_id: null, sort_order: 1 },
      {
        id: c2,
        node_type: "container",
        block_type: "container",
        parent_id: s2,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "lg",
          paddingX: "md",
          paddingY: "xl",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "product_carousel",
        parent_id: c2,
        sort_order: 0,
        content: { title: "Destaques da Semana", subtitle: "Os queridinhos" },
        data_bindings: { source: "dynamic_products" },
      },

      { id: s3, node_type: "section", block_type: "section", parent_id: null, sort_order: 2 },
      {
        id: c3,
        node_type: "container",
        block_type: "container",
        parent_id: s3,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "lg",
          paddingX: "md",
          paddingY: "xl",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "split_banner",
        parent_id: c3,
        sort_order: 0,
        content: { title: "Desconto Especial", description: "Use o cupom na primeira compra" },
      },
    ];
  },

  minimalist_fashion: (uid) => {
    const s1 = uid();
    const c1 = uid();
    const s2 = uid();
    const c2 = uid();
    return [
      { id: s1, node_type: "section", block_type: "section", parent_id: null, sort_order: 0 },
      {
        id: c1,
        node_type: "container",
        block_type: "container",
        parent_id: s1,
        sort_order: 0,
        layout_rules: {
          maxWidth: "full",
          display: "flex",
          flexDirection: "col",
          gap: "none",
          paddingX: "none",
          paddingY: "none",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "split_banner",
        parent_id: c1,
        sort_order: 0,
        content: { title: "Minimalismo em Foco", description: "O essencial que transforma" },
      },

      { id: s2, node_type: "section", block_type: "section", parent_id: null, sort_order: 1 },
      {
        id: c2,
        node_type: "container",
        block_type: "container",
        parent_id: s2,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "lg",
          paddingX: "md",
          paddingY: "2xl",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "product_grid",
        parent_id: c2,
        sort_order: 0,
        content: { title: "Coleção Essencial" },
        data_bindings: { source: "dynamic_products" },
      },
    ];
  },

  street_wear: (uid) => {
    const s1 = uid();
    const c1 = uid();
    const s2 = uid();
    const c2 = uid();
    return [
      {
        id: s1,
        node_type: "section",
        block_type: "section",
        parent_id: null,
        sort_order: 0,
        design_tokens: { backgroundColor: "#000000", textColor: "#ffffff" },
      },
      {
        id: c1,
        node_type: "container",
        block_type: "container",
        parent_id: s1,
        sort_order: 0,
        layout_rules: {
          maxWidth: "full",
          display: "flex",
          flexDirection: "col",
          gap: "none",
          paddingX: "none",
          paddingY: "none",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "hero_carousel",
        parent_id: c1,
        sort_order: 0,
        content: { slides: [{ title: "STREET DROP", subtitle: "Edição Limitada" }] },
      },

      {
        id: s2,
        node_type: "section",
        block_type: "section",
        parent_id: null,
        sort_order: 1,
        design_tokens: { backgroundColor: "#111111", textColor: "#ffffff" },
      },
      {
        id: c2,
        node_type: "container",
        block_type: "container",
        parent_id: s2,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "lg",
          paddingX: "md",
          paddingY: "xl",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "product_carousel",
        parent_id: c2,
        sort_order: 0,
        content: { title: "Lançamentos" },
        data_bindings: { source: "dynamic_products" },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "gallery_grid",
        parent_id: c2,
        sort_order: 1,
        content: { title: "No pé da galera" },
      },
    ];
  },
};

export const checkExperienceDocumentExists = createServerFn({ method: "GET" })
  .validator(
    z.object({
      slug: z.string(),
      document_type: z.enum([
        "storefront",
        "biolink",
        "pwa",
        "campaign",
        "seller_showcase",
        "product_template",
        "campaign_popup",
      ]),
    }),
  )
  .handler(async ({ data: { slug, document_type } }) => {
    try {
      await requireAdmin(); // SECURITY FIX
      const { getServerIdentity } = await import("@/lib/server-access");
      const identity = await getServerIdentity();
      const storeId = identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!storeId) throw new Error("Nenhuma loja ativa selecionada.");

      const db = getServerClient();
      const { data: doc } = await db
        .from("experience_documents")
        .select("id")
        .eq("store_id", storeId)
        .eq("slug", slug)
        .eq("document_type", document_type)
        .eq("is_active", true)
        .maybeSingle();

      return { status: "success" as const, data: { exists: !!doc, id: doc?.id } };
    } catch (e) {
      throw new Error("Erro ao verificar documento.");
    }
  });

export const getOrCreateHomeDocument = createServerFn({ method: "POST" })
  .validator(z.object({ template_id: z.string().default("blank") }).optional())
  .handler(async ({ data: input }) => {
    try {
      await requireAdmin(); // SECURITY FIX
      // 0. Get Identity
      const { getServerIdentity } = await import("@/lib/server-access");
      const identity = await getServerIdentity();
      const storeId = identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!storeId) throw new Error("Nenhuma loja ativa selecionada.");

      const db = getServerClient();

      // 1. Check if home document exists
      const { data: doc } = await db
        .from("experience_documents")
        .select("*")
        .eq("store_id", storeId)
        .eq("slug", "home")
        .eq("document_type", "storefront")
        .eq("is_active", true)
        .maybeSingle();

      if (doc) {
        return { status: "success" as const, data: { id: doc.id, isNew: false } };
      }

      // 2. If not, create it
      const { data: newDoc, error: newDocError } = await db
        .from("experience_documents")
        .insert({
          store_id: storeId,
          title: "Página Inicial",
          slug: "home",
          document_type: "storefront",
          is_active: true,
        })
        .select()
        .single();

      if (newDocError) throw newDocError;

      // 3. Create initial draft version
      const { data: version, error: versionError } = await db
        .from("experience_versions")
        .insert({
          document_id: newDoc.id,
          version_number: 1,
          status: "draft",
        })
        .select()
        .single();

      if (versionError) throw versionError;

      // 4. Inject template nodes if requested
      const templateId = input?.template_id ?? "blank";
      const { HOME_TEMPLATES_LIBRARY } = await import("@/lib/builder/home-templates-library");
      const preset = HOME_TEMPLATES_LIBRARY[templateId];
      const { randomUUID } = await import("crypto");
      const seedNodes = preset ? preset.nodesFactory(() => randomUUID()) : [];

      if (seedNodes.length > 0) {
        const nodesToInsert = seedNodes.map((n: any) => ({ ...n, version_id: version.id }));
        await db.from("experience_nodes").insert(nodesToInsert);
      }

      return { status: "success" as const, data: { id: newDoc.id, isNew: true, templateId } };
    } catch (e) {
      console.error("[builder.functions] getOrCreateHomeDocument error:", e);
      throw new Error("Erro ao criar vitrine principal.");
    }
  });

export const applyHomeTemplate = createServerFn({ method: "POST" })
  .validator(
    z.object({
      document_id: z.string().uuid(),
      template_id: z.string(),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      await requireAdmin(); // SECURITY FIX
      const { getServerIdentity } = await import("@/lib/server-access");
      const identity = await getServerIdentity();
      const storeId = identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!storeId) throw new Error("Nenhuma loja ativa selecionada.");

      const db = getServerClient();

      // 0. Verify document belongs to tenant
      const { data: doc, error: docError } = await db
        .from("experience_documents")
        .select("id")
        .eq("id", input.document_id)
        .eq("store_id", storeId)
        .single();

      if (docError || !doc) {
        throw new Error("Documento não encontrado ou sem permissão.");
      }

      const { HOME_TEMPLATES_LIBRARY } = await import("@/lib/builder/home-templates-library");
      const { randomUUID } = await import("crypto");

      const preset = HOME_TEMPLATES_LIBRARY[input.template_id];
      if (!preset) {
        throw new Error("Template de vitrine não encontrado.");
      }

      // 1. Get current Draft version or create one
      const { data: versions } = await db
        .from("experience_versions")
        .select("*")
        .eq("document_id", input.document_id)
        .order("created_at", { ascending: false })
        .limit(1);

      let version = versions && versions.length > 0 ? versions[0] : null;

      if (!version) {
        const { data: newVersion, error: vError } = await db
          .from("experience_versions")
          .insert({
            document_id: input.document_id,
            version_number: 1,
            status: "draft",
          })
          .select()
          .single();

        if (vError) throw vError;
        version = newVersion;
      }

      // 2. Delete existing nodes in draft version
      await db.from("experience_nodes").delete().eq("version_id", version.id);

      // 3. Generate template nodes and insert
      const seedNodes = preset.nodesFactory(() => randomUUID());
      if (seedNodes.length > 0) {
        const nodesToInsert = seedNodes.map((n: any) => ({
          ...n,
          version_id: version.id,
        }));
        const { error: insError } = await db.from("experience_nodes").insert(nodesToInsert);
        if (insError) throw insError;
      }

      return {
        status: "success" as const,
        data: { versionId: version.id, templateId: input.template_id },
      };
    } catch (e: unknown) {
      console.error("[builder.functions] applyHomeTemplate error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao aplicar template de vitrine.",
      );
    }
  });

// ---------------------------------------------------------------------------
// Institutional Profile — Get or create canonical "institucional" document
// ---------------------------------------------------------------------------

const INSTITUTIONAL_TEMPLATES: Record<string, (ids: () => string) => any[]> = {
  blank: () => [],

  modern_commercial: (uid) => {
    const s1 = uid();
    const c1 = uid();
    const s2 = uid();
    const c2 = uid();
    const s3 = uid();
    const c3 = uid();
    return [
      {
        id: s1,
        node_type: "section",
        block_type: "section",
        parent_id: null,
        sort_order: 0,
        design_tokens: { backgroundColor: "#ffffff" },
      },
      {
        id: c1,
        node_type: "container",
        block_type: "container",
        parent_id: s1,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "none",
          paddingX: "none",
          paddingY: "none",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "store_profile_hero",
        parent_id: c1,
        sort_order: 0,
        content: { layout: "centered", show_cover: true, show_logo: true, show_description: true },
        data_bindings: { source: "store_profile" },
      },
      { id: s2, node_type: "section", block_type: "section", parent_id: null, sort_order: 1 },
      {
        id: c2,
        node_type: "container",
        block_type: "container",
        parent_id: s2,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "lg",
          paddingX: "md",
          paddingY: "lg",
        },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_hours",
        parent_id: c2,
        sort_order: 0,
        content: { title: "Horários de Funcionamento", show_status_badge: true },
        data_bindings: { source: "store_profile" },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_contact",
        parent_id: c2,
        sort_order: 1,
        content: {
          title: "Fale Conosco",
          show_whatsapp: true,
          show_phone: true,
          show_email: true,
          show_address: true,
          show_map_link: true,
          show_action_buttons: true,
        },
        data_bindings: { source: "store_profile" },
      },
      { id: s3, node_type: "section", block_type: "section", parent_id: null, sort_order: 2 },
      {
        id: c3,
        node_type: "container",
        block_type: "container",
        parent_id: s3,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "md",
          paddingX: "md",
          paddingY: "lg",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "product_carousel",
        parent_id: c3,
        sort_order: 0,
        content: { title: "Nossos Produtos", subtitle: "Confira as novidades" },
        data_bindings: { source: "dynamic_products" },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "testimonial_carousel",
        parent_id: c3,
        sort_order: 1,
        content: { title: "Avaliações de Clientes" },
        data_bindings: { source: "dynamic_reviews" },
      },
    ];
  },

  social_link_tree: (uid) => {
    const s1 = uid();
    const c1 = uid();
    const s2 = uid();
    const c2 = uid();
    return [
      { id: s1, node_type: "section", block_type: "section", parent_id: null, sort_order: 0 },
      {
        id: c1,
        node_type: "container",
        block_type: "container",
        parent_id: s1,
        sort_order: 0,
        layout_rules: {
          maxWidth: "sm",
          display: "flex",
          flexDirection: "col",
          gap: "md",
          paddingX: "md",
          paddingY: "lg",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "store_profile_hero",
        parent_id: c1,
        sort_order: 0,
        content: {
          layout: "instagram",
          show_cover: false,
          show_logo: true,
          show_description: true,
        },
        data_bindings: { source: "store_profile" },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_contact",
        parent_id: c1,
        sort_order: 1,
        content: {
          title: "Contato",
          show_whatsapp: true,
          show_phone: false,
          show_email: false,
          show_address: false,
          show_map_link: false,
          show_action_buttons: true,
        },
        data_bindings: { source: "store_profile" },
      },
      { id: s2, node_type: "section", block_type: "section", parent_id: null, sort_order: 1 },
      {
        id: c2,
        node_type: "container",
        block_type: "container",
        parent_id: s2,
        sort_order: 0,
        layout_rules: {
          maxWidth: "full",
          display: "flex",
          flexDirection: "col",
          gap: "none",
          paddingX: "none",
          paddingY: "none",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "gallery_grid",
        parent_id: c2,
        sort_order: 0,
        content: { title: "", images: [] },
      },
    ];
  },

  local_business: (uid) => {
    const s1 = uid();
    const c1 = uid();
    const s2 = uid();
    const c2 = uid();
    return [
      { id: s1, node_type: "section", block_type: "section", parent_id: null, sort_order: 0 },
      {
        id: c1,
        node_type: "container",
        block_type: "container",
        parent_id: s1,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "none",
          paddingX: "none",
          paddingY: "none",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "store_profile_hero",
        parent_id: c1,
        sort_order: 0,
        content: { layout: "left", show_cover: true, show_logo: true, show_description: true },
        data_bindings: { source: "store_profile" },
      },
      { id: s2, node_type: "section", block_type: "section", parent_id: null, sort_order: 1 },
      {
        id: c2,
        node_type: "container",
        block_type: "container",
        parent_id: s2,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "lg",
          paddingX: "md",
          paddingY: "lg",
        },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_hours",
        parent_id: c2,
        sort_order: 0,
        content: { title: "Horários", show_status_badge: true },
        data_bindings: { source: "store_profile" },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_contact",
        parent_id: c2,
        sort_order: 1,
        content: {
          title: "Localização e Contato",
          show_whatsapp: true,
          show_phone: true,
          show_email: true,
          show_address: true,
          show_map_link: true,
          show_action_buttons: false,
        },
        data_bindings: { source: "store_profile" },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "testimonial_carousel",
        parent_id: c2,
        sort_order: 2,
        content: { title: "Avaliações" },
        data_bindings: { source: "dynamic_reviews" },
      },
    ];
  },

  whatsapp_business: (uid) => {
    const s1 = uid();
    const c1 = uid();
    const s2 = uid();
    const c2 = uid();
    return [
      {
        id: s1,
        node_type: "section",
        block_type: "section",
        parent_id: null,
        sort_order: 0,
        design_tokens: { backgroundColor: "#25d366" },
      },
      {
        id: c1,
        node_type: "container",
        block_type: "container",
        parent_id: s1,
        sort_order: 0,
        layout_rules: {
          maxWidth: "sm",
          display: "flex",
          flexDirection: "col",
          gap: "md",
          paddingX: "md",
          paddingY: "lg",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "store_profile_hero",
        parent_id: c1,
        sort_order: 0,
        content: { layout: "centered", show_cover: false, show_logo: true, show_description: true },
        data_bindings: { source: "store_profile" },
      },
      { id: s2, node_type: "section", block_type: "section", parent_id: null, sort_order: 1 },
      {
        id: c2,
        node_type: "container",
        block_type: "container",
        parent_id: s2,
        sort_order: 0,
        layout_rules: {
          maxWidth: "sm",
          display: "flex",
          flexDirection: "col",
          gap: "md",
          paddingX: "md",
          paddingY: "lg",
        },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_hours",
        parent_id: c2,
        sort_order: 0,
        content: { title: "Estamos Abertos?", show_status_badge: true },
        data_bindings: { source: "store_profile" },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_contact",
        parent_id: c2,
        sort_order: 1,
        content: {
          title: "Fale com a Gente",
          show_whatsapp: true,
          show_phone: true,
          show_email: false,
          show_address: true,
          show_map_link: true,
          show_action_buttons: true,
        },
        data_bindings: { source: "store_profile" },
      },
    ];
  },

  elegant_institutional: (uid) => {
    const s1 = uid();
    const c1 = uid();
    const s2 = uid();
    const c2 = uid();
    const s3 = uid();
    const c3 = uid();
    return [
      { id: s1, node_type: "section", block_type: "section", parent_id: null, sort_order: 0 },
      {
        id: c1,
        node_type: "container",
        block_type: "container",
        parent_id: s1,
        sort_order: 0,
        layout_rules: {
          maxWidth: "full",
          display: "flex",
          flexDirection: "col",
          gap: "none",
          paddingX: "none",
          paddingY: "none",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "store_profile_hero",
        parent_id: c1,
        sort_order: 0,
        content: { layout: "centered", show_cover: true, show_logo: true, show_description: true },
        data_bindings: { source: "store_profile" },
      },
      { id: s2, node_type: "section", block_type: "section", parent_id: null, sort_order: 1 },
      {
        id: c2,
        node_type: "container",
        block_type: "container",
        parent_id: s2,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "xl",
          paddingX: "md",
          paddingY: "2xl",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "trust_badges",
        parent_id: c2,
        sort_order: 0,
        content: { badges: [] },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "timeline_history",
        parent_id: c2,
        sort_order: 1,
        content: { title: "Nossa História", events: [] },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "testimonial_carousel",
        parent_id: c2,
        sort_order: 2,
        content: { title: "O que dizem de nós" },
        data_bindings: { source: "dynamic_reviews" },
      },
      { id: s3, node_type: "section", block_type: "section", parent_id: null, sort_order: 2 },
      {
        id: c3,
        node_type: "container",
        block_type: "container",
        parent_id: s3,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "lg",
          paddingX: "md",
          paddingY: "lg",
        },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_hours",
        parent_id: c3,
        sort_order: 0,
        content: { title: "Horários", show_status_badge: true },
        data_bindings: { source: "store_profile" },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_contact",
        parent_id: c3,
        sort_order: 1,
        content: {
          title: "Fale Conosco",
          show_whatsapp: true,
          show_phone: true,
          show_email: true,
          show_address: true,
          show_map_link: true,
          show_action_buttons: true,
        },
        data_bindings: { source: "store_profile" },
      },
    ];
  },

  catalog_contact: (uid) => {
    const s1 = uid();
    const c1 = uid();
    const s2 = uid();
    const c2 = uid();
    return [
      { id: s1, node_type: "section", block_type: "section", parent_id: null, sort_order: 0 },
      {
        id: c1,
        node_type: "container",
        block_type: "container",
        parent_id: s1,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "none",
          paddingX: "none",
          paddingY: "none",
        },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "store_profile_hero",
        parent_id: c1,
        sort_order: 0,
        content: { layout: "left", show_cover: true, show_logo: true, show_description: true },
        data_bindings: { source: "store_profile" },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "product_carousel",
        parent_id: c1,
        sort_order: 1,
        content: { title: "Nosso Catálogo", subtitle: "Veja nossas últimas peças" },
        data_bindings: { source: "dynamic_products" },
      },
      {
        id: uid(),
        node_type: "composition",
        block_type: "product_grid",
        parent_id: c1,
        sort_order: 2,
        content: { title: "Mais Vendidos" },
        data_bindings: { source: "dynamic_products" },
      },
      { id: s2, node_type: "section", block_type: "section", parent_id: null, sort_order: 1 },
      {
        id: c2,
        node_type: "container",
        block_type: "container",
        parent_id: s2,
        sort_order: 0,
        layout_rules: {
          maxWidth: "xl",
          display: "flex",
          flexDirection: "col",
          gap: "lg",
          paddingX: "md",
          paddingY: "lg",
        },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_contact",
        parent_id: c2,
        sort_order: 0,
        content: {
          title: "Contato e Compra Assistida",
          show_whatsapp: true,
          show_phone: true,
          show_email: true,
          show_address: true,
          show_map_link: true,
          show_action_buttons: true,
        },
        data_bindings: { source: "store_profile" },
      },
      {
        id: uid(),
        node_type: "element",
        block_type: "store_hours",
        parent_id: c2,
        sort_order: 1,
        content: { title: "Quando Estamos Disponíveis", show_status_badge: true },
        data_bindings: { source: "store_profile" },
      },
    ];
  },
};

export const getOrCreateInstitutionalDocument = createServerFn({ method: "POST" })
  .validator(
    z
      .object({ template_id: z.string().default("blank"), overwrite: z.boolean().optional() })
      .optional(),
  )
  .handler(async ({ data: input }) => {
    try {
      await requireAdmin(); // SECURITY FIX
      const db = getServerClient();

      // 0. Get Identity
      const { getServerIdentity } = await import("@/lib/server-access");
      const identity = await getServerIdentity();
      const storeId = identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!storeId) throw new Error("Nenhuma loja ativa selecionada.");

      if (input?.overwrite) {
        await db
          .from("experience_documents")
          .delete()
          .eq("store_id", storeId)
          .eq("slug", "institucional")
          .eq("document_type", "storefront");
      }

      // 1. Check if institutional document exists
      const { data: doc } = await db
        .from("experience_documents")
        .select("*")
        .eq("store_id", storeId)
        .eq("slug", "institucional")
        .eq("document_type", "storefront")
        .eq("is_active", true)
        .maybeSingle();

      if (doc) {
        return { status: "success" as const, data: { id: doc.id, isNew: false } };
      }

      // 2. Create document
      const { data: newDoc, error: newDocError } = await db
        .from("experience_documents")
        .insert({
          store_id: storeId,
          title: "Perfil da Loja",
          slug: "institucional",
          document_type: "storefront",
          is_active: true,
        })
        .select()
        .single();

      if (newDocError) throw newDocError;

      // 3. Create initial draft version
      const { data: version, error: versionError } = await db
        .from("experience_versions")
        .insert({ document_id: newDoc.id, version_number: 1, status: "draft" })
        .select()
        .single();

      if (versionError) throw versionError;

      // 4. Inject template nodes if requested
      const templateId = input?.template_id ?? "blank";
      const templateFn = INSTITUTIONAL_TEMPLATES[templateId] ?? INSTITUTIONAL_TEMPLATES.blank;
      const { randomUUID } = await import("crypto");
      const seedNodes = templateFn(() => randomUUID());

      if (seedNodes.length > 0) {
        const nodesToInsert = seedNodes.map((n: any) => ({ ...n, version_id: version.id }));
        await db.from("experience_nodes").insert(nodesToInsert);
      }

      return { status: "success" as const, data: { id: newDoc.id, isNew: true, templateId } };
    } catch (e) {
      console.error("[builder.functions] getOrCreateInstitutionalDocument error:", e);
      throw new Error("Erro ao inicializar perfil institucional.");
    }
  });

// ---------------------------------------------------------------------------
// Public Storefront Rendering & Data Hydration
// ---------------------------------------------------------------------------

export const getPublicExperienceDocumentBySlug = createServerFn({ method: "GET" })
  .validator(
    z.object({
      slug: z.string(),
      document_type: z.string().optional(),
      storeId: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const db = getServerClient();
      let resolvedStoreId: string | null = null;

      if (input.storeId) {
        // Se for um UUID válido
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.storeId)) {
          resolvedStoreId = input.storeId;
        } else {
          // Busca pelo slug da loja
          const { data: st } = await db
            .from("stores")
            .select("id")
            .eq("slug", input.storeId)
            .limit(1)
            .maybeSingle();
          if (st) resolvedStoreId = st.id;
        }
      }

      if (!resolvedStoreId) {
        const { resolveTenantStoreId } = await import("@/lib/tenant.server");
        resolvedStoreId = await resolveTenantStoreId();
      }

      if (!resolvedStoreId) {
        const { resolvePlatformRootStore } = await import("@/services/master.functions");
        const rootStore = await resolvePlatformRootStore(db);
        resolvedStoreId = rootStore?.id || null;
      }

      if (!resolvedStoreId) return { status: "not_found" as const };
      const storeId = resolvedStoreId;

      // 1. Get Document (tenta primeiro com o document_type solicitado, ou qualquer tipo ativo se não especificado)
      let docQuery = db
        .from("experience_documents")
        .select("*")
        .eq("store_id", storeId)
        .eq("slug", input.slug)
        .eq("is_active", true);

      if (input.document_type) {
        docQuery = docQuery.eq("document_type", input.document_type);
      }

      let { data: doc, error: docError } = await docQuery.maybeSingle();

      // Fallback 1: se não encontrou com o document_type exato na mesma loja, busca qualquer documento ativo com esse slug na loja
      if (!doc && input.document_type) {
        const { data: fallbackDoc } = await db
          .from("experience_documents")
          .select("*")
          .eq("store_id", storeId)
          .eq("slug", input.slug)
          .eq("is_active", true)
          .maybeSingle();

        if (fallbackDoc) {
          doc = fallbackDoc;
          docError = null;
        }
      }

      // Fallback 2: apenas na loja raiz canônica da plataforma (NUNCA vazar páginas de outras lojas privadas)
      if (!doc && input.slug !== "home") {
        const { findPlatformRootStoreIdReadOnly } = await import("@/lib/server-access");
        const platformRootStoreId = await findPlatformRootStoreIdReadOnly(db);
        if (platformRootStoreId && platformRootStoreId !== storeId) {
          const { data: rootSlugDoc } = await db
            .from("experience_documents")
            .select("*")
            .eq("store_id", platformRootStoreId)
            .eq("slug", input.slug)
            .eq("is_active", true)
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (rootSlugDoc) {
            doc = rootSlugDoc;
            docError = null;
          }
        }
      }

      if (docError) {
        if (docError.code === "PGRST116") return { status: "not_found" as const };
        throw docError;
      }

      if (!doc) {
        return { status: "not_found" as const };
      }

      // Affiliate Tracking Injection
      if (doc?.owner_id) {
        const { setSellerRefCookie } = await import("@/lib/session");
        setSellerRefCookie(doc.owner_id);
      }

      const effectiveDocStoreId = doc.store_id || storeId;

      // ESTRITAMENTE snapshots PUBLICADOS — rascunhos (omni_page_draft / draft versions) NUNCA vazam para rotas públicas!
      const docSettings = ((doc.settings as Record<string, any>) || {});
      const legacyPublishedOmni =
        !docSettings.omni_page_published &&
        !docSettings.omni_page_draft &&
        docSettings.omni_page?.is_published === true
          ? docSettings.omni_page
          : null;

      let omniDoc = docSettings.omni_page_published || legacyPublishedOmni || null;

      if (!omniDoc) {
        const { data: publishedVersionRow } = await db
          .from("experience_versions")
          .select("*")
          .eq("document_id", doc.id)
          .eq("status", "published")
          .order("version_number", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (
          publishedVersionRow?.document_snapshot &&
          Array.isArray((publishedVersionRow.document_snapshot as any)?.blocks) &&
          (publishedVersionRow.document_snapshot as any).blocks.length > 0
        ) {
          omniDoc = publishedVersionRow.document_snapshot;
        }
      }

      const hasNewsBlocks = Boolean(
        omniDoc?.blocks?.some?.((b: any) => typeof b?.type === "string" && b.type.startsWith("news_promethee_")),
      );
      let hydratedNewsArticles: any[] = [];
      let hydratedSponsors: any[] = [];
      if (hasNewsBlocks) {
        const [tenantNewsRes, tenantSponsorsRes] = await Promise.all([
          effectiveDocStoreId
            ? db
                .from("news_articles")
                .select(
                  "id, store_id, author_name, source_url, ai_summary, title, slug, kicker, subtitle, content_sections, cover_media_url, cover_media_type, category, tags, reading_time_minutes, status, published_at, created_at",
                )
                .eq("store_id", effectiveDocStoreId)
                .eq("status", "published")
                .order("published_at", { ascending: false })
                .limit(24)
            : Promise.resolve({ data: [] }),
          effectiveDocStoreId
            ? db
                .from("sponsors")
                .select("*")
                .eq("store_id", effectiveDocStoreId)
                .eq("active", true)
                .order("created_at", { ascending: false })
                .limit(8)
            : Promise.resolve({ data: [] }),
        ]);

        hydratedNewsArticles = tenantNewsRes.data || [];
        hydratedSponsors = tenantSponsorsRes.data || [];

        if (hydratedNewsArticles.length === 0) {
          const { data: globalNews } = await db
            .from("news_articles")
            .select(
              "id, store_id, author_name, source_url, ai_summary, title, slug, kicker, subtitle, content_sections, cover_media_url, cover_media_type, category, tags, reading_time_minutes, status, published_at, created_at",
            )
            .eq("status", "published")
            .order("published_at", { ascending: false })
            .limit(24);
          hydratedNewsArticles = globalNews || [];
        }
      }

      if (omniDoc?.blocks && Array.isArray(omniDoc.blocks) && omniDoc.blocks.length > 0) {
        const [storeRes, productsRes, categoriesRes] = await Promise.all([
          effectiveDocStoreId
            ? db
                .from("stores")
                .select("id, name, slug, logo_url, banner_url, phone, description, city, state, cnpj, verified_badge_url, settings")
                .eq("id", effectiveDocStoreId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          effectiveDocStoreId
            ? db
                .from("products")
                .select("*")
                .eq("store_id", effectiveDocStoreId)
                .eq("status", "active")
                .order("created_at", { ascending: false })
                .limit(48)
            : Promise.resolve({ data: [] }),
          effectiveDocStoreId
            ? db
                .from("categories")
                .select("id, name, slug")
                .eq("store_id", effectiveDocStoreId)
                .order("name", { ascending: true })
            : Promise.resolve({ data: [] }),
        ]);

        return {
          status: "ok" as const,
          data: {
            document: {
              ...(doc as ExperienceDocument),
              settings: {
                ...((doc.settings as Record<string, unknown>) || {}),
                omni_page: omniDoc,
                omni_page_published: omniDoc,
              },
            },
            tree: [],
            storeData: storeRes.data || null,
            products: productsRes.data || [],
            categories: categoriesRes.data || [],
            newsArticles: hydratedNewsArticles,
            sponsors: hydratedSponsors,
            ...(omniDoc.blocks.some(
              (b: any) =>
                (typeof b?.type === "string" &&
                  (b.type.startsWith("vitrine_") ||
                    b.type.startsWith("careers_") ||
                    b.type.startsWith("community_") ||
                    b.type.startsWith("stories_") ||
                    b.type.startsWith("mosaic_") ||
                    b.type === "cms_collection_grid" ||
                    b.type === "event_rail" ||
                    b.type === "site_header" ||
                    b.type === "site_footer" ||
                    b.type === "testimonials_social_proof" ||
                    b.type === "testimonial_carousel" ||
                    b.type === "reputation_score_header")) ||
                Boolean(b?.dataBinding?.entity) ||
                b?.dataBinding?.mode === "dynamic",
            )
              ? await hydrateOmniVitrineCollections(db, effectiveDocStoreId)
              : {}),
          },
        };
      }

      // 2. Get the latest PUBLISHED version
      const { data: versions, error: versionsError } = await db
        .from("experience_versions")
        .select("*")
        .eq("document_id", doc.id)
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(1);

      if (versionsError) throw versionsError;

      let version = versions && versions.length > 0 ? versions[0] : null;
      if (!version && input.slug === "home" && input.document_type === "storefront") {
        // Auto-seed published version for home document
        const { HOME_TEMPLATES_LIBRARY } = await import("@/lib/builder/home-templates-library");
        const { randomUUID } = await import("crypto");
        const defaultPreset =
          HOME_TEMPLATES_LIBRARY["minimalist_luxury"] || Object.values(HOME_TEMPLATES_LIBRARY)[0];

        const { data: newVersion, error: newVersionError } = await db
          .from("experience_versions")
          .insert({
            document_id: doc.id,
            version_number: 1,
            status: "published",
          })
          .select()
          .single();

        if (newVersionError || !newVersion)
          throw newVersionError || new Error("Falha ao criar versão publicada");
        if (newVersion && defaultPreset) {
          const seedNodes = defaultPreset.nodesFactory(() => randomUUID());
          const nodesToInsert = seedNodes.map((n: any) => ({
            ...n,
            version_id: newVersion.id,
          }));
          const { error: nodesError } = await db.from("experience_nodes").insert(nodesToInsert);
          if (nodesError) throw nodesError;
          version = newVersion;
        }
      }

      if (!version) {
        return { status: "not_found" as const };
      }

      // 3. Get Nodes
      const { data: nodesData, error: nodesError } = await db
        .from("experience_nodes")
        .select("*")
        .eq("version_id", version.id)
        .order("sort_order", { ascending: true });

      if (nodesError) throw nodesError;
      const nodes = nodesData as ExperienceNode[];

      // 4. Hydrate Data Bindings — shared helper covers store_profile, products, reviews
      if (!storeId) throw new Error("Loja não encontrada");
      const hydratedNodes = await hydrateBindings(nodes, db, storeId);

      // 5. Build Tree
      const buildTree = (flatNodes: any[], parentId: string | null = null): any[] => {
        return flatNodes
          .filter((n) => (parentId === null ? !n.parent_id : n.parent_id === parentId))
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((node) => ({
            ...node,
            children: buildTree(flatNodes, node.id),
          }));
      };

      const tree = buildTree(hydratedNodes);

      return { status: "ok" as const, data: { document: doc as ExperienceDocument, tree } };
    } catch (e) {
      // Backend não configurado não é erro fatal de página: a vitrine deve
      // renderizar o estado "em configuração" em vez de derrubar o SSR.
      if (e instanceof SupabaseUnconfiguredError) return { status: "unconfigured" as const };
      console.warn(
        "[builder.functions] getPublicExperienceDocumentBySlug handled not_found/error:",
        e instanceof Error ? e.message : e,
      );
      return { status: "not_found" as const };
    }
  });

// ---------------------------------------------------------------------------
// Nodes Editor Mutations
// ---------------------------------------------------------------------------

export const getActiveGlobalPopups = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { resolveTenantStoreId } = await import("@/lib/tenant.server");
    const storeId = await resolveTenantStoreId();
    if (!storeId) return [];

    const cacheKey = "active_popups:" + storeId;
    return await getOrSetMicroCache(
      cacheKey,
      async () => {
        const db = getServerClient();

        const { data: docs, error: docError } = await db
          .from("experience_documents")
          .select("*")
          .eq("store_id", storeId)
          .eq("document_type", "campaign_popup")
          .eq("is_active", true);

        if (docError) throw docError;
        if (!docs || docs.length === 0) return [];

        // Load published versions for all active popup documents
        const activePopups = await Promise.all(
          docs.map(async (doc) => {
            const { data: versions } = await db
              .from("experience_versions")
              .select("id")
              .eq("document_id", doc.id)
              .eq("status", "published")
              .order("created_at", { ascending: false })
              .limit(1);

            const version = versions && versions.length > 0 ? versions[0] : null;
            if (!version) return null;

            const { data: nodesData } = await db
              .from("experience_nodes")
              .select("*")
              .eq("version_id", version.id)
              .order("sort_order", { ascending: true });

            const nodes = (nodesData || []) as ExperienceNode[];

            const buildTree = (flatNodes: any[], parentId: string | null = null): any[] => {
              return flatNodes
                .filter((n) => (parentId === null ? !n.parent_id : n.parent_id === parentId))
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((node) => ({
                  ...node,
                  children: buildTree(flatNodes, node.id),
                }));
            };

            return {
              id: doc.id,
              trigger_rules: doc.trigger_rules || {},
              tree: buildTree(nodes),
            };
          }),
        );

        return activePopups.filter(Boolean);
      },
      60_000,
    );
  } catch (e) {
    throw new Error("Erro ao carregar popups globais.");
  }
});

export const saveBuilderNodes = createServerFn({ method: "POST" })
  .validator(
    z.object({
      version_id: z.string().uuid(),
      nodes: z.array(ExperienceNodeSchema),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const { getServerIdentity } = await import("@/lib/server-access");
      const identity = await getServerIdentity();
      if (!identity.id) throw new Error("Não autenticado.");

      const db = getServerClient();

      // 0. Validate ownership and get version info
      const { data: versionCheck, error: vErr } = await db
        .from("experience_versions")
        .select("id, status, document_id, version_number, experience_documents!document_id!inner(store_id)")
        .eq("id", input.version_id)
        .maybeSingle();

      if (vErr || !versionCheck) throw new Error("Acesso negado à versão do documento.");

      const docStoreId = (versionCheck as any)?.experience_documents?.store_id;
      const storeId = await resolveStoreContext(identity, docStoreId, versionCheck.document_id);

      let targetVersionId = input.version_id;
      let isForked = false;
      let targetVersion: any = versionCheck;

      if (versionCheck.status === "published") {
        // Fork: Cria nova versão rascunho
        const { data: newVersion, error: forkError } = await db
          .from("experience_versions")
          .insert({
            document_id: versionCheck.document_id,
            version_number: (versionCheck.version_number || 1) + 1,
            status: "draft",
          })
          .select()
          .single();

        if (forkError) throw forkError;
        targetVersionId = newVersion.id;
        targetVersion = newVersion;
        isForked = true;
      }

      // 2. Mapeamento de nós (com novos UUIDs se for forked para evitar colisão de PK)
      const idMap = new Map<string, string>();
      if (isForked) {
        input.nodes.forEach((node) => {
          idMap.set(node.id, crypto.randomUUID());
        });
      }

      const nodesToInsert = input.nodes.map((node: any) => {
        const newId = isForked ? idMap.get(node.id)! : node.id;
        const newParentId = node.parent_id
          ? isForked
            ? idMap.get(node.parent_id) || null
            : node.parent_id
          : null;

        return {
          id: newId,
          version_id: targetVersionId,
          parent_id: newParentId,
          page_id: node.page_id || null,
          node_type: node.node_type,
          block_type: node.block_type,
          layout_variant: node.layout_variant || null,
          content: node.content || {},
          design_tokens: node.design_tokens || {},
          layout_rules: node.layout_rules || {},
          animation_rules: node.animation_rules || {},
          responsive_overrides: node.responsive_overrides || {},
          data_bindings: node.data_bindings || {},
          action_bindings: node.action_bindings || {},
          sort_order: node.sort_order || 0,
          is_hidden: node.is_hidden || false,
        };
      });

      // 3. Sanitização e Ordenação Topológica (Pais ANTES de filhos para cumprir FK parent_id)
      const nodeMap = new Map(nodesToInsert.map((n) => [n.id, n]));
      nodesToInsert.forEach((n) => {
        if (n.parent_id && !nodeMap.has(n.parent_id)) {
          n.parent_id = null; // Evita chave estrangeira órfã
        }
      });

      const sortedNodes: typeof nodesToInsert = [];
      const visited = new Set<string>();

      const visitNode = (n: (typeof nodesToInsert)[0]) => {
        if (visited.has(n.id)) return;
        if (n.parent_id && nodeMap.has(n.parent_id)) {
          visitNode(nodeMap.get(n.parent_id)!);
        }
        visited.add(n.id);
        sortedNodes.push(n);
      };

      nodesToInsert.forEach((n) => visitNode(n));

      // 4. Persistência Transacional Atômica via RPC (com fallback resiliente)
      const { error: rpcError } = await db.rpc("save_builder_nodes_atomic", {
        p_version_id: targetVersionId,
        p_nodes: sortedNodes,
      });

      if (rpcError) {
        if (!isForked) {
          const { error: delError } = await db
            .from("experience_nodes")
            .delete()
            .eq("version_id", targetVersionId);
          if (delError) throw delError;
        }
        if (sortedNodes.length > 0) {
          const { error: insError } = await db.from("experience_nodes").insert(sortedNodes);
          if (insError) throw insError;
        }
      }

      return {
        status: "success" as const,
        version_id: targetVersionId,
        version: targetVersion,
        nodes: sortedNodes,
      };
    } catch (e: unknown) {
      console.error("[builder.functions] saveBuilderNodes error:", e);
      throw new Error(
        "Erro ao salvar o documento: " + (e instanceof Error ? e.message : String(e)),
      );
    }
  });

// ---------------------------------------------------------------------------
// Publish: save nodes AND mark version as published
// ---------------------------------------------------------------------------

export const publishBuilderVersion = createServerFn({ method: "POST" })
  .validator(
    z.object({
      version_id: z.string().uuid(),
      nodes: z.array(ExperienceNodeSchema),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const { getServerIdentity } = await import("@/lib/server-access");
      const identity = await getServerIdentity();
      if (!identity.id) throw new Error("Não autenticado.");

      const db = getServerClient();

      // 1. Validação de posse do documento
      const { data: version, error: vErr } = await db
        .from("experience_versions")
        .select("id, document_id, version_number, status, experience_documents!document_id!inner(store_id)")
        .eq("id", input.version_id)
        .maybeSingle();

      if (vErr || !version) {
        throw new Error("Acesso negado ou versão não encontrada.");
      }

      const docStoreId = (version as any)?.experience_documents?.store_id;
      const storeId = await resolveStoreContext(identity, docStoreId, version.document_id);

      // 2. Salva os nós desta versão PRIMEIRO (preserva a versão publicada anterior caso falhe)
      const nodesToInsert = input.nodes.map((node: any) => ({
        id: node.id,
        version_id: input.version_id,
        parent_id: node.parent_id || null,
        page_id: node.page_id || null,
        node_type: node.node_type,
        block_type: node.block_type,
        layout_variant: node.layout_variant || null,
        content: node.content || {},
        design_tokens: node.design_tokens || {},
        layout_rules: node.layout_rules || {},
        animation_rules: node.animation_rules || {},
        responsive_overrides: node.responsive_overrides || {},
        data_bindings: node.data_bindings || {},
        action_bindings: node.action_bindings || {},
        sort_order: node.sort_order || 0,
        is_hidden: node.is_hidden || false,
      }));

      const nodeMap = new Map(nodesToInsert.map((n) => [n.id, n]));
      nodesToInsert.forEach((n) => {
        if (n.parent_id && !nodeMap.has(n.parent_id)) {
          n.parent_id = null;
        }
      });

      const sortedNodes: typeof nodesToInsert = [];
      const visited = new Set<string>();
      const visitNode = (n: (typeof nodesToInsert)[0]) => {
        if (visited.has(n.id)) return;
        if (n.parent_id && nodeMap.has(n.parent_id)) {
          visitNode(nodeMap.get(n.parent_id)!);
        }
        visited.add(n.id);
        sortedNodes.push(n);
      };
      nodesToInsert.forEach((n) => visitNode(n));

      const { error: rpcError } = await db.rpc("save_builder_nodes_atomic", {
        p_version_id: input.version_id,
        p_nodes: sortedNodes,
      });

      if (rpcError) {
        const { error: delError } = await db.from("experience_nodes").delete().eq("version_id", input.version_id);
        if (delError) {
          throw new Error(`Falha ao preparar nós da versão para publicação: ${delError.message}`);
        }
        if (sortedNodes.length > 0) {
          const { error: insError } = await db.from("experience_nodes").insert(sortedNodes);
          if (insError) throw insError;
        }
      }

      // 3. Arquiva versões publicadas anteriores somente após os nós novos estarem confirmados
      const { error: archiveError } = await db
        .from("experience_versions")
        .update({ status: "archived" })
        .eq("document_id", version.document_id)
        .eq("status", "published")
        .neq("id", input.version_id);

      if (archiveError) {
        throw new Error(`Falha ao arquivar versão publicada anterior: ${archiveError.message}`);
      }

      // 4. Marca esta versão como published
      const { data: updatedVersion, error: pubError } = await db
        .from("experience_versions")
        .update({ status: "published" })
        .eq("id", input.version_id)
        .select()
        .single();

      if (pubError) throw pubError;

      const { logAuditAction } = await import("@/services/audit.functions");
      await logAuditAction(
        { ...identity, store_id: storeId },
        "PUBLISH_BUILDER_VERSION",
        "experience_version",
        input.version_id,
        { document_id: version.document_id, version_number: version.version_number, nodes_count: input.nodes.length },
        {
          description: `Publicou versão v${version.version_number} no Construtor de Páginas (${input.nodes.length} blocos)`,
          route: "builder.publishBuilderVersion",
        },
      ).catch(() => {});

      return {
        status: "success" as const,
        version: updatedVersion || { ...version, status: "published" },
      };
    } catch (e: unknown) {
      console.error("[builder.functions] publishBuilderVersion error:", e);
      throw new Error("Erro ao publicar versão: " + (e instanceof Error ? e.message : String(e)));
    }
  });

// ---------------------------------------------------------------------------
// Advanced Builder Data Hydration
// ---------------------------------------------------------------------------

export const getBuilderProducts = createServerFn({ method: "GET" })
  .validator(z.object({ limit: z.number().optional(), storeId: z.string().uuid().optional() }).optional())
  .handler(async ({ data: input }) => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      const authCtx = await authorizeBuilderStoreContext({
        requestedStoreId: input?.storeId,
        allowPlatformRootForGlobalAdmin: true,
      });
      const db = getServerClient();
      const { data, error } = await db
        .from("products")
        .select(
          "id, title, slug, price_cents, compare_at_cents, media:product_media(url, alt, sort_order)",
        )
        .eq("store_id", authCtx.storeId)
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(input?.limit || 8);

      if (error) throw error;

      const formatted = (data || []).map((p) => {
        const sortedMedia = p.media
          ? [...p.media].sort((a: any, b: any) => a.sort_order - b.sort_order)
          : [];
        return {
          id: p.id,
          title: p.title,
          slug: p.slug,
          priceCents: p.price_cents,
          compareAtCents: p.compare_at_cents,
          coverUrl: sortedMedia[0]?.url || null,
          hoverUrl: sortedMedia[1]?.url || null,
          isOutOfStock: false,
        };
      });

      return formatted;
    } catch (e) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[builder.functions] getBuilderProducts error:", e);
      throw new Error("Erro ao buscar produtos.");
    }
  });

export const getBuilderReviews = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
    const authCtx = await authorizeBuilderStoreContext({ allowPlatformRootForGlobalAdmin: true });
    const db = getServerClient();
    const { data, error } = await db
      .from("reviews")
      .select("id, rating, comment, user_id")
      .eq("store_id", authCtx.storeId)
      .eq("status", "approved")
      .not("comment", "is", null)
      .neq("comment", "")
      .order("created_at", { ascending: false })
      .limit(6);

    if (error) throw error;

    const userIds = Array.from(new Set((data || []).map((r) => r.user_id).filter(Boolean)));
    const profileMap = new Map<string, any>();
    if (userIds.length > 0) {
      const { data: profileRows } = await db
        .from("profiles")
        .select("id, full_name, avatar_url")
        .in("id", userIds);
      for (const p of profileRows || []) {
        profileMap.set(p.id, p);
      }
    }

    const formatted = (data || []).map((r) => {
      const profile = (r.user_id ? profileMap.get(r.user_id) : null) || {};
      return {
        author: profile.full_name || "Cliente",
        role: "Cliente Verificado",
        content: r.comment,
        rating: r.rating,
        avatar_url: profile.avatar_url || null,
      };
    });

    return formatted;
  } catch (e) {
    if (e instanceof SupabaseUnconfiguredError) throw e;
    console.error("[builder.functions] getBuilderReviews error:", e);
    throw new Error("Erro ao buscar avaliações.");
  }
});

export const getOrCreateStorefrontExperienceDocument = createServerFn({ method: "POST" })
  .validator(z.object({ template_id: z.string().optional(), store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data: input }) => {
    const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
    const authCtx = await authorizeBuilderStoreContext({
      requestedStoreId: input?.store_id,
      allowPlatformRootForGlobalAdmin: true,
    });
    const db = getServerClient();

    // Check if storefront document exists
    const { data: existing } = await db
      .from("experience_documents")
      .select("id")
      .eq("store_id", authCtx.storeId)
      .eq("slug", "home")
      .eq("document_type", "storefront")
      .maybeSingle();

    if (existing?.id) {
      return { documentId: existing.id };
    }

    // Otherwise create default storefront document
    const res = await createExperienceDocument({
      data: {
        title: "Vitrine Principal da Loja",
        slug: "home",
        document_type: "storefront",
        template_id: input?.template_id || "homepage_classic",
        store_id: authCtx.storeId,
      },
    });

    return { documentId: res.data.document.id };
  });

export const getOrCreateBiolinkExperienceDocument = createServerFn({ method: "POST" })
  .validator(z.object({ template_id: z.string().optional(), store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data: input }) => {
    const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
    const authCtx = await authorizeBuilderStoreContext({
      requestedStoreId: input?.store_id,
      allowPlatformRootForGlobalAdmin: true,
    });
    const db = getServerClient();

    // Check if biolink document exists
    const { data: existing } = await db
      .from("experience_documents")
      .select("id")
      .eq("store_id", authCtx.storeId)
      .eq("slug", "bio")
      .eq("document_type", "biolink")
      .maybeSingle();

    if (existing?.id) {
      return { documentId: existing.id };
    }

    // Otherwise create default biolink document
    const res = await createExperienceDocument({
      data: {
        title: "Link da Bio Oficial",
        slug: "bio",
        document_type: "biolink",
        template_id: input?.template_id || "biolink_classic",
        store_id: authCtx.storeId,
      },
    });

    return { documentId: res.data.document.id };
  });

export const duplicateExperienceDocument = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: input }) => {
    const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
    const authCtx = await authorizeBuilderStoreContext({ documentId: input.id });
    const db = getServerClient();

    // 1. Get original doc
    const original: any = await getExperienceDocument({ data: { id: input.id } });
    if (!original.data?.document) throw new Error("Documento original não encontrado.");

    const origDoc = original.data.document;
    const origVersion = original.data.version;
    const origNodes: any[] = original.data.nodes || [];
    const origSettings = ((origDoc.settings as Record<string, any>) || {});

    const newSlug = `${origDoc.slug}-copia-${Date.now().toString().slice(-4)}`;
    const newTitle = `${origDoc.title} (Cópia)`;
    const newDocId = crypto.randomUUID();

    const sourceOmniSnapshot =
      origVersion?.document_snapshot ||
      origSettings.omni_page_draft ||
      origSettings.omni_page_published ||
      origSettings.omni_page ||
      null;

    const copiedOmniDraft = sourceOmniSnapshot
      ? {
          ...sourceOmniSnapshot,
          id: newDocId,
          store_id: authCtx.storeId,
          slug: newSlug,
          title: newTitle,
          is_published: false,
          updated_at: new Date().toISOString(),
        }
      : undefined;

    const copiedSettings: Record<string, any> = {
      ...origSettings,
      omni_page_published: undefined,
      published_version_id: undefined,
      published_at: undefined,
      ...(copiedOmniDraft ? { omni_page_draft: copiedOmniDraft } : {}),
    };
    delete copiedSettings.omni_page_published;
    delete copiedSettings.omni_page;

    // 2. Create new document
    const { data: newDoc, error: docError } = await db
      .from("experience_documents")
      .insert({
        id: newDocId,
        store_id: authCtx.storeId,
        title: newTitle,
        slug: newSlug,
        document_type: origDoc.document_type === "storefront" ? "landing_page" : (origDoc.document_type || "campaign"),
        seo_metadata: origDoc.seo_metadata || {},
        settings: copiedSettings,
        is_active: true,
      })
      .select()
      .single();

    if (docError || !newDoc) throw new Error("Erro ao duplicar documento.");

    // 3. Create draft version preserving Omni snapshot
    const { data: newVersion, error: verError } = await db
      .from("experience_versions")
      .insert({
        document_id: newDoc.id,
        version_number: 1,
        status: "draft",
        ...(copiedOmniDraft ? { document_snapshot: copiedOmniDraft } : {}),
      })
      .select()
      .single();

    if (verError || !newVersion) throw new Error("Erro ao criar versão duplicada.");

    // 4. Duplicate nodes with new IDs
    if (origNodes.length > 0) {
      const idMap = new Map<string, string>();
      const getNewId = (oldId: string) => {
        if (!idMap.has(oldId)) idMap.set(oldId, crypto.randomUUID());
        return idMap.get(oldId)!;
      };

      const nodesToInsert = origNodes.map((node: any) => ({
        id: getNewId(node.id),
        version_id: newVersion.id,
        parent_id: node.parent_id ? getNewId(node.parent_id) : null,
        node_type: node.node_type,
        block_type: node.block_type,
        sort_order: node.sort_order,
        layout_rules: node.layout_rules,
        design_tokens: node.design_tokens,
        content: node.content,
        data_bindings: node.data_bindings,
      }));

      await db.from("experience_nodes").insert(nodesToInsert);
    }

    return { documentId: newDoc.id };
  });

// ---------------------------------------------------------------------------
// Document Management & Duplication (Microfase 76B)
// ---------------------------------------------------------------------------

export const deleteExperienceDocument = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: input }) => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      const authCtx = await authorizeBuilderStoreContext({ documentId: input.id });

      const db = getServerClient();

      // Delete document (cascade removes versions and nodes)
      const { error } = await db
        .from("experience_documents")
        .delete()
        .eq("id", input.id)
        .eq("store_id", authCtx.storeId);

      if (error) throw error;
      return { status: "success" as const };
    } catch (e: unknown) {
      console.error("[builder.functions] deleteExperienceDocument error:", e);
      throw new Error((e instanceof Error ? e.message : String(e)) || "Erro ao excluir documento.");
    }
  });

// ---------------------------------------------------------------------------
// Multi-page Support (experience_pages)
// ---------------------------------------------------------------------------

export const listExperiencePages = createServerFn({ method: "GET" })
  .validator(z.object({ document_id: z.string().uuid() }))
  .handler(async ({ data: { document_id } }): Promise<ExperiencePage[]> => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      await authorizeBuilderStoreContext({ documentId: document_id });

      const db = getServerClient();
      const { data, error } = await db
        .from("experience_pages")
        .select("*")
        .eq("document_id", document_id)
        .order("sort_order", { ascending: true });

      if (error) throw error;
      return (data || []) as ExperiencePage[];
    } catch (e: unknown) {
      console.error("[builder.functions] listExperiencePages error:", e);
      return [];
    }
  });

export const saveExperiencePage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      document_id: z.string().uuid(),
      page: ExperiencePageSchema,
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      const authCtx = await authorizeBuilderStoreContext({ documentId: input.document_id });

      const db = getServerClient();

      if (input.page.id) {
        const { data, error } = await db
          .from("experience_pages")
          .update({
            title: input.page.title,
            path: input.page.path,
            is_home: input.page.is_home,
            seo_title: input.page.seo_title ?? null,
            seo_description: input.page.seo_description ?? null,
            seo_image_url: input.page.seo_image_url ?? null,
            sort_order: input.page.sort_order,
            updated_at: new Date().toISOString(),
          })
          .eq("id", input.page.id)
          .eq("document_id", input.document_id)
          .select()
          .single();

        if (error) throw error;
        const { logAuditAction } = await import("@/services/audit.functions");
        await logAuditAction(
          { id: authCtx.actorId, role: authCtx.actorRole as any, store_id: authCtx.storeId, memberships: [] },
          "UPDATE_EXPERIENCE_PAGE",
          "experience_page",
          data.id,
          { title: input.page.title, path: input.page.path, document_id: input.document_id },
          {
            description: `Atualizou página web "${input.page.title}" (${input.page.path})`,
            route: "builder.saveExperiencePage",
          },
        ).catch(() => {});
        return { status: "success" as const, page: data as ExperiencePage };
      } else {
        const { data, error } = await db
          .from("experience_pages")
          .insert({
            document_id: input.document_id,
            title: input.page.title,
            path: input.page.path,
            is_home: input.page.is_home,
            seo_title: input.page.seo_title ?? null,
            seo_description: input.page.seo_description ?? null,
            seo_image_url: input.page.seo_image_url ?? null,
            sort_order: input.page.sort_order,
          })
          .select()
          .single();

        if (error) throw error;
        const { logAuditAction } = await import("@/services/audit.functions");
        await logAuditAction(
          { id: authCtx.actorId, role: authCtx.actorRole as any, store_id: authCtx.storeId, memberships: [] },
          "CREATE_EXPERIENCE_PAGE",
          "experience_page",
          data.id,
          { title: input.page.title, path: input.page.path, document_id: input.document_id },
          {
            description: `Criou página web "${input.page.title}" (${input.page.path})`,
            route: "builder.saveExperiencePage",
          },
        ).catch(() => {});
        return { status: "success" as const, page: data as ExperiencePage };
      }
    } catch (e: unknown) {
      console.error("[builder.functions] saveExperiencePage error:", e);
      throw new Error((e instanceof Error ? e.message : String(e)) || "Erro ao salvar página.");
    }
  });

export const deleteExperiencePage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      document_id: z.string().uuid(),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      await authorizeBuilderStoreContext({ documentId: input.document_id });

      const db = getServerClient();
      const { error } = await db
        .from("experience_pages")
        .delete()
        .eq("id", input.id)
        .eq("document_id", input.document_id);

      if (error) throw error;
      return { status: "success" as const };
    } catch (e: unknown) {
      console.error("[builder.functions] deleteExperiencePage error:", e);
      throw new Error((e instanceof Error ? e.message : String(e)) || "Erro ao excluir página.");
    }
  });

export const setActiveStorefrontDocument = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: input }) => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      const authCtx = await authorizeBuilderStoreContext({ documentId: input.id });
      const db = getServerClient();
      const targetDoc = authCtx.document as Record<string, any>;

      // 2. If it is a storefront or biolink, ensure only this one is active for that type
      if (targetDoc.document_type === "storefront" || targetDoc.document_type === "biolink") {
        await db
          .from("experience_documents")
          .update({ is_active: false })
          .eq("store_id", authCtx.storeId)
          .eq("document_type", targetDoc.document_type);
      }

      // 3. Mark the target as active
      const { error: updateError } = await db
        .from("experience_documents")
        .update({ is_active: true })
        .eq("id", input.id)
        .eq("store_id", authCtx.storeId);

      if (updateError) throw updateError;

      return { status: "success" as const };
    } catch (e: unknown) {
      console.error("[builder.functions] setActiveStorefrontDocument error:", e);
      throw new Error((e instanceof Error ? e.message : String(e)) || "Erro ao ativar documento.");
    }
  });

export const updateExperienceDocumentSettings = createServerFn({ method: "POST" })
  .validator(
    z.object({
      document_id: z.string().uuid(),
      seo_metadata: z.record(z.any()).optional(),
      custom_domain: z.string().optional().nullable(),
      settings: z.object({
        theme: z
          .object({
            primaryColor: z.string().optional(),
            backgroundColor: z.string().optional(),
            textColor: z.string().optional(),
            headingFont: z.string().optional(),
            bodyFont: z.string().optional(),
            borderRadius: z.string().optional(),
            surfaceStyle: z.string().optional(),
          })
          .optional(),
        pages: z
          .array(
            z.object({
              id: z.string(),
              title: z.string(),
              slug: z.string(),
              is_home: z.boolean().default(false),
              seo_title: z.string().optional(),
              seo_description: z.string().optional(),
            }),
          )
          .optional(),
      }),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const { authorizeBuilderStoreContext } = await import("@/lib/server-access");
      const authCtx = await authorizeBuilderStoreContext({ documentId: input.document_id });
      const db = getServerClient();

      const currentDoc = authCtx.document as Record<string, any>;
      const currentSettings = (currentDoc?.settings || {}) as Record<string, any>;
      const mergedSettings = {
        ...currentSettings,
        ...input.settings,
        theme: {
          ...(currentSettings.theme || {}),
          ...(input.settings.theme || {}),
        },
      };

      const updateFields: Record<string, any> = {
        settings: mergedSettings,
        updated_at: new Date().toISOString(),
      };
      if (input.seo_metadata) {
        updateFields.seo_metadata = {
          ...((currentDoc?.seo_metadata as Record<string, any>) || {}),
          ...input.seo_metadata,
        };
      }
      if (input.custom_domain !== undefined) {
        updateFields.custom_domain = input.custom_domain;
      }

      const { data: updatedDoc, error: updateErr } = await db
        .from("experience_documents")
        .update(updateFields)
        .eq("id", input.document_id)
        .eq("store_id", authCtx.storeId)
        .select("id, settings, seo_metadata, custom_domain")
        .single();

      if (updateErr) throw updateErr;

      return { status: "ok" as const, settings: updatedDoc.settings };
    } catch (e: unknown) {
      console.error("[builder.functions] updateExperienceDocumentSettings error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) ||
          "Erro ao salvar configurações do documento.",
      );
    }
  });

export const provisionTourismWixAppSuiteFn = createServerFn({ method: "POST" }).handler(
  async () => {
    await requireAdmin();
    const { getServerIdentity } = await import("@/lib/server-access");
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja não identificada para instalar a suíte de turismo.");

    const db = getServerClient();
    const { createEmptyOmniPage } = await import("@/types/omni-builder");
    const { TOURISM_WIX_APP_PAGES, applyTemplateToPage } = await import("@/lib/builder/omni-templates");

    const suiteDefinitions = [
      {
        templateId: "wix_tourism_home",
        title: "Turismo — Vitrine & Busca Autoatendimento",
        slug: "inicio-turismo",
        documentType: "storefront",
      },
      {
        templateId: "wix_tourism_packages",
        title: "Catálogo de Pacotes & Roteiros",
        slug: "pacotes",
        documentType: "campaign",
      },
      {
        templateId: "wix_tourism_hotels",
        title: "Hotéis, Resorts & Hospedagens",
        slug: "hoteis",
        documentType: "campaign",
      },
      {
        templateId: "wix_tourism_quote",
        title: "Solicitar Cotação Personalizada",
        slug: "cotacao",
        documentType: "campaign",
      },
      {
        templateId: "wix_tourism_portal",
        title: "Portal do Viajante — Minhas Viagens",
        slug: "minhas-viagens",
        documentType: "campaign",
      },
    ] as const;

    const provisionedPages: Array<{ id: string; slug: string; title: string; created: boolean }> = [];

    for (const def of suiteDefinitions) {
      const tplExists = TOURISM_WIX_APP_PAGES.some((t) => t.id === def.templateId);
      if (!tplExists) continue;

      let omniDoc = createEmptyOmniPage(def.slug, def.title, "tourism" as any);
      omniDoc = applyTemplateToPage(omniDoc, def.templateId);
      omniDoc.published_at = new Date().toISOString();

      const { data: existing } = await db
        .from("experience_documents")
        .select("id, settings")
        .eq("store_id", identity.store_id)
        .eq("slug", def.slug)
        .maybeSingle();

      if (existing?.id) {
        omniDoc.id = existing.id;
        const mergedSettings = {
          ...((existing.settings as Record<string, unknown>) || {}),
          template_id: def.templateId,
          omni_page_draft: omniDoc,
          omni_page: omniDoc,
          wix_app_suite: "tourism_suite_v1",
        };
        await db
          .from("experience_documents")
          .update({
            title: def.title,
            is_active: true,
            settings: mergedSettings,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);

        provisionedPages.push({
          id: existing.id,
          slug: def.slug,
          title: def.title,
          created: false,
        });
      } else {
        const { data: createdDoc, error: createErr } = await db
          .from("experience_documents")
          .insert({
            store_id: identity.store_id,
            title: def.title,
            slug: def.slug,
            document_type: def.documentType,
            is_active: true,
            settings: {
              template_id: def.templateId,
              omni_page_draft: omniDoc,
              omni_page: omniDoc,
              wix_app_suite: "tourism_suite_v1",
            },
          })
          .select("id")
          .single();

        if (createErr || !createdDoc) continue;

        omniDoc.id = createdDoc.id;

        const { data: ver } = await db
          .from("experience_versions")
          .insert({
            document_id: createdDoc.id,
            version_number: 1,
            status: "published",
            document_snapshot: omniDoc,
            published_at: new Date().toISOString(),
          })
          .select("id")
          .single();

        if (ver?.id) {
          await db
            .from("experience_documents")
            .update({ published_version_id: ver.id })
            .eq("id", createdDoc.id);
        }

        provisionedPages.push({
          id: createdDoc.id,
          slug: def.slug,
          title: def.title,
          created: true,
        });
      }
    }

    return {
      status: "ok" as const,
      pagesCount: provisionedPages.length,
      pages: provisionedPages,
    };
  },
);

export const provisionCommerceWixAppSuiteFn = createServerFn({ method: "POST" }).handler(
  async () => {
    await requireAdmin();
    const { getServerIdentity } = await import("@/lib/server-access");
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja não identificada para instalar a suíte de e-commerce.");

    const db = getServerClient();
    const { createEmptyOmniPage } = await import("@/types/omni-builder");
    const { COMMERCE_WIX_APP_PAGES, applyTemplateToPage } = await import("@/lib/builder/omni-templates");

    const suiteDefinitions = [
      {
        templateId: "wix_commerce_home",
        title: "Vitrine Oficial & Início",
        slug: "inicio-loja",
        documentType: "storefront",
      },
      {
        templateId: "wix_commerce_catalog",
        title: "Catálogo Completo de Produtos",
        slug: "catalogo-produtos",
        documentType: "campaign",
      },
      {
        templateId: "wix_commerce_pdp",
        title: "Página de Produto (PDP) & Detalhes",
        slug: "detalhes-produto",
        documentType: "campaign",
      },
      {
        templateId: "wix_commerce_portal",
        title: "Minha Conta — Pedidos e Entregas",
        slug: "minhas-compras",
        documentType: "campaign",
      },
    ] as const;

    const provisionedPages: Array<{ id: string; slug: string; title: string; created: boolean }> = [];

    for (const def of suiteDefinitions) {
      const tplExists = COMMERCE_WIX_APP_PAGES.some((t) => t.id === def.templateId);
      if (!tplExists) continue;

      let omniDoc = createEmptyOmniPage(def.slug, def.title, "commerce" as any);
      omniDoc = applyTemplateToPage(omniDoc, def.templateId);
      omniDoc.published_at = new Date().toISOString();

      const { data: existing } = await db
        .from("experience_documents")
        .select("id, settings")
        .eq("store_id", identity.store_id)
        .eq("slug", def.slug)
        .maybeSingle();

      if (existing?.id) {
        omniDoc.id = existing.id;
        const mergedSettings = {
          ...((existing.settings as Record<string, unknown>) || {}),
          template_id: def.templateId,
          omni_page_draft: omniDoc,
          omni_page: omniDoc,
          wix_app_suite: "commerce_suite_v1",
        };
        await db
          .from("experience_documents")
          .update({
            title: def.title,
            is_active: true,
            settings: mergedSettings,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);

        provisionedPages.push({
          id: existing.id,
          slug: def.slug,
          title: def.title,
          created: false,
        });
      } else {
        const { data: createdDoc, error: createErr } = await db
          .from("experience_documents")
          .insert({
            store_id: identity.store_id,
            title: def.title,
            slug: def.slug,
            document_type: def.documentType,
            is_active: true,
            settings: {
              template_id: def.templateId,
              omni_page_draft: omniDoc,
              omni_page: omniDoc,
              wix_app_suite: "commerce_suite_v1",
            },
          })
          .select("id")
          .single();

        if (createErr || !createdDoc) continue;

        omniDoc.id = createdDoc.id;

        const { data: ver } = await db
          .from("experience_versions")
          .insert({
            document_id: createdDoc.id,
            version_number: 1,
            status: "published",
            document_snapshot: omniDoc,
            published_at: new Date().toISOString(),
          })
          .select("id")
          .single();

        if (ver?.id) {
          await db
            .from("experience_documents")
            .update({ published_version_id: ver.id })
            .eq("id", createdDoc.id);
        }

        provisionedPages.push({
          id: createdDoc.id,
          slug: def.slug,
          title: def.title,
          created: true,
        });
      }
    }

    return {
      status: "ok" as const,
      pagesCount: provisionedPages.length,
      pages: provisionedPages,
    };
  },
);

export const provisionServicesWixAppSuiteFn = createServerFn({ method: "POST" }).handler(
  async () => {
    await requireAdmin();
    const { getServerIdentity } = await import("@/lib/server-access");
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja não identificada para instalar a suíte de serviços.");

    const db = getServerClient();
    const { createEmptyOmniPage } = await import("@/types/omni-builder");
    const { SERVICES_WIX_APP_PAGES, applyTemplateToPage } = await import("@/lib/builder/omni-templates");

    const suiteDefinitions = [
      {
        templateId: "wix_services_home",
        title: "Apresentação & Especialistas",
        slug: "inicio-servicos",
        documentType: "storefront",
      },
      {
        templateId: "wix_services_booking",
        title: "Agendamento Online de Horários",
        slug: "agendamento-online",
        documentType: "campaign",
      },
      {
        templateId: "wix_services_calculator",
        title: "Simulador de Cotação Interativa",
        slug: "simulador-cotacao",
        documentType: "campaign",
      },
      {
        templateId: "wix_services_portal",
        title: "Minha Área — Atendimentos e Contratos",
        slug: "meus-atendimentos",
        documentType: "campaign",
      },
    ] as const;

    const provisionedPages: Array<{ id: string; slug: string; title: string; created: boolean }> = [];

    for (const def of suiteDefinitions) {
      const tplExists = SERVICES_WIX_APP_PAGES.some((t) => t.id === def.templateId);
      if (!tplExists) continue;

      let omniDoc = createEmptyOmniPage(def.slug, def.title, "services" as any);
      omniDoc = applyTemplateToPage(omniDoc, def.templateId);
      omniDoc.published_at = new Date().toISOString();

      const { data: existing } = await db
        .from("experience_documents")
        .select("id, settings")
        .eq("store_id", identity.store_id)
        .eq("slug", def.slug)
        .maybeSingle();

      if (existing?.id) {
        omniDoc.id = existing.id;
        const mergedSettings = {
          ...((existing.settings as Record<string, unknown>) || {}),
          template_id: def.templateId,
          omni_page_draft: omniDoc,
          omni_page: omniDoc,
          wix_app_suite: "services_suite_v1",
        };
        await db
          .from("experience_documents")
          .update({
            title: def.title,
            is_active: true,
            settings: mergedSettings,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);

        provisionedPages.push({
          id: existing.id,
          slug: def.slug,
          title: def.title,
          created: false,
        });
      } else {
        const { data: createdDoc, error: createErr } = await db
          .from("experience_documents")
          .insert({
            store_id: identity.store_id,
            title: def.title,
            slug: def.slug,
            document_type: def.documentType,
            is_active: true,
            settings: {
              template_id: def.templateId,
              omni_page_draft: omniDoc,
              omni_page: omniDoc,
              wix_app_suite: "services_suite_v1",
            },
          })
          .select("id")
          .single();

        if (createErr || !createdDoc) continue;

        omniDoc.id = createdDoc.id;

        const { data: ver } = await db
          .from("experience_versions")
          .insert({
            document_id: createdDoc.id,
            version_number: 1,
            status: "published",
            document_snapshot: omniDoc,
            published_at: new Date().toISOString(),
          })
          .select("id")
          .single();

        if (ver?.id) {
          await db
            .from("experience_documents")
            .update({ published_version_id: ver.id })
            .eq("id", createdDoc.id);
        }

        provisionedPages.push({
          id: createdDoc.id,
          slug: def.slug,
          title: def.title,
          created: true,
        });
      }
    }

    return {
      status: "ok" as const,
      pagesCount: provisionedPages.length,
      pages: provisionedPages,
    };
  },
);

export const provisionFormLeadWixAppSuiteFn = createServerFn({ method: "POST" }).handler(
  async () => {
    await requireAdmin();
    const { getServerIdentity } = await import("@/lib/server-access");
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Loja não identificada para instalar a suíte de formulários.");

    const db = getServerClient();
    const { createEmptyOmniPage } = await import("@/types/omni-builder");
    const { FORM_LEAD_WIX_APP_PAGES, applyTemplateToPage } = await import("@/lib/builder/omni-templates");

    const suiteDefinitions = [
      {
        templateId: "wix_lead_quiz",
        title: "Quiz Diagnóstico de Perfil",
        slug: "quiz-diagnostico",
        documentType: "campaign",
      },
      {
        templateId: "wix_lead_survey",
        title: "Pesquisa de Satisfação & NPS",
        slug: "pesquisa-satisfacao",
        documentType: "campaign",
      },
      {
        templateId: "wix_lead_careers",
        title: "Trabalhe Conosco & Banco de Talentos",
        slug: "trabalhe-conosco",
        documentType: "campaign",
      },
    ] as const;

    const provisionedPages: Array<{ id: string; slug: string; title: string; created: boolean }> = [];

    for (const def of suiteDefinitions) {
      const tplExists = FORM_LEAD_WIX_APP_PAGES.some((t) => t.id === def.templateId);
      if (!tplExists) continue;

      let omniDoc = createEmptyOmniPage(def.slug, def.title, "general" as any);
      omniDoc = applyTemplateToPage(omniDoc, def.templateId);
      omniDoc.published_at = new Date().toISOString();

      const { data: existing } = await db
        .from("experience_documents")
        .select("id, settings")
        .eq("store_id", identity.store_id)
        .eq("slug", def.slug)
        .maybeSingle();

      if (existing?.id) {
        omniDoc.id = existing.id;
        const mergedSettings = {
          ...((existing.settings as Record<string, unknown>) || {}),
          template_id: def.templateId,
          omni_page_draft: omniDoc,
          omni_page: omniDoc,
          wix_app_suite: "form_lead_suite_v1",
        };
        await db
          .from("experience_documents")
          .update({
            title: def.title,
            is_active: true,
            settings: mergedSettings,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);

        provisionedPages.push({
          id: existing.id,
          slug: def.slug,
          title: def.title,
          created: false,
        });
      } else {
        const { data: createdDoc, error: createErr } = await db
          .from("experience_documents")
          .insert({
            store_id: identity.store_id,
            title: def.title,
            slug: def.slug,
            document_type: def.documentType,
            is_active: true,
            settings: {
              template_id: def.templateId,
              omni_page_draft: omniDoc,
              omni_page: omniDoc,
              wix_app_suite: "form_lead_suite_v1",
            },
          })
          .select("id")
          .single();

        if (createErr || !createdDoc) continue;

        omniDoc.id = createdDoc.id;

        const { data: ver } = await db
          .from("experience_versions")
          .insert({
            document_id: createdDoc.id,
            version_number: 1,
            status: "published",
            document_snapshot: omniDoc,
            published_at: new Date().toISOString(),
          })
          .select("id")
          .single();

        if (ver?.id) {
          await db
            .from("experience_documents")
            .update({ published_version_id: ver.id })
            .eq("id", createdDoc.id);
        }

        provisionedPages.push({
          id: createdDoc.id,
          slug: def.slug,
          title: def.title,
          created: true,
        });
      }
    }

    return {
      status: "ok" as const,
      pagesCount: provisionedPages.length,
      pages: provisionedPages,
    };
  },
);

export const provisionNewsWixAppSuiteFn = createServerFn({ method: "POST" }).handler(
  async () => {
    await requireAdmin();
    const { getServerIdentity } = await import("@/lib/server-access");
    const identity = await getServerIdentity();
    if (!identity.store_id) {
      throw new Error("Loja não identificada para instalar a suíte do Portal de Notícias.");
    }

    const db = getServerClient();
    const { createEmptyOmniPage } = await import("@/types/omni-builder");
    const { NEWS_WIX_APP_PAGES, applyTemplateToPage } = await import("@/lib/builder/omni-templates");

    const suiteDefinitions = [
      {
        templateId: "wix_news_home",
        title: "Portal Regional de Notícias",
        slug: "noticias",
        documentType: "storefront",
      },
      {
        templateId: "wix_news_article",
        title: "Reportagem Completa",
        slug: "artigo",
        documentType: "storefront",
      },
      {
        templateId: "wix_news_advertise",
        title: "Anuncie no Portal",
        slug: "anuncie",
        documentType: "campaign",
      },
      {
        templateId: "wix_news_submit",
        title: "Enviar Pauta para a Redação",
        slug: "enviar-pauta",
        documentType: "campaign",
      },
    ] as const;

    const provisionedPages: Array<{ id: string; slug: string; title: string; created: boolean }> = [];

    for (const def of suiteDefinitions) {
      const tplExists = NEWS_WIX_APP_PAGES.some((t) => t.id === def.templateId);
      if (!tplExists) continue;

      let omniDoc = createEmptyOmniPage(def.slug, def.title, "media" as any);
      omniDoc = applyTemplateToPage(omniDoc, def.templateId);
      omniDoc.published_at = new Date().toISOString();

      const { data: existing } = await db
        .from("experience_documents")
        .select("id, settings")
        .eq("store_id", identity.store_id)
        .eq("slug", def.slug)
        .maybeSingle();

      if (existing?.id) {
        omniDoc.id = existing.id;
        const mergedSettings = {
          ...((existing.settings as Record<string, unknown>) || {}),
          template_id: def.templateId,
          omni_page_draft: omniDoc,
          omni_page: omniDoc,
          wix_app_suite: "news_portal_suite_v1",
        };
        await db
          .from("experience_documents")
          .update({
            title: def.title,
            is_active: true,
            settings: mergedSettings,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);

        provisionedPages.push({
          id: existing.id,
          slug: def.slug,
          title: def.title,
          created: false,
        });
      } else {
        const { data: createdDoc, error: createErr } = await db
          .from("experience_documents")
          .insert({
            store_id: identity.store_id,
            title: def.title,
            slug: def.slug,
            document_type: def.documentType,
            is_active: true,
            settings: {
              template_id: def.templateId,
              omni_page_draft: omniDoc,
              omni_page: omniDoc,
              wix_app_suite: "news_portal_suite_v1",
            },
          })
          .select("id")
          .single();

        if (createErr || !createdDoc) continue;

        omniDoc.id = createdDoc.id;

        const { data: ver } = await db
          .from("experience_versions")
          .insert({
            document_id: createdDoc.id,
            version_number: 1,
            status: "published",
            document_snapshot: omniDoc,
            published_at: new Date().toISOString(),
          })
          .select("id")
          .single();

        if (ver?.id) {
          await db
            .from("experience_documents")
            .update({ published_version_id: ver.id })
            .eq("id", createdDoc.id);
        }

        provisionedPages.push({
          id: createdDoc.id,
          slug: def.slug,
          title: def.title,
          created: true,
        });
      }
    }

    return {
      status: "ok" as const,
      pagesCount: provisionedPages.length,
      pages: provisionedPages,
    };
  },
);

const SubmitOmniPageLeadSchema = z.object({
  storeId: z.string().uuid().optional().nullable(),
  storeSlug: z.string().optional().nullable(),
  pageSlug: z.string().optional().nullable(),
  blockId: z.string().optional().nullable(),
  blockType: z.string().default("contact_form"),
  name: z.string().min(2, "Informe seu nome"),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  message: z.string().max(4000).optional().nullable(),
  destination: z.string().optional().nullable(),
  metadata: z.record(z.any()).optional().default({}),
});

export const submitOmniPageLeadFn = createServerFn({ method: "POST" })
  .validator(SubmitOmniPageLeadSchema)
  .handler(
    async ({
      data,
    }): Promise<{
      success: boolean;
      leadId: string | null;
      quoteRequestId: string | null;
      customerId: string | null;
      ticketId: string | null;
      ticketCode: string | null;
      trackingPath: string | null;
    }> => {
      const db = getServerClient();
      let resolvedStoreId = data.storeId || null;

      if (!resolvedStoreId && data.storeSlug) {
        const { data: storeRow } = await db
          .from("stores")
          .select("id")
          .eq("slug", data.storeSlug)
          .maybeSingle();
        if (storeRow?.id) resolvedStoreId = storeRow.id;
      }

      if (!resolvedStoreId && data.pageSlug) {
        const { data: docRow } = await db
          .from("experience_documents")
          .select("store_id")
          .eq("slug", data.pageSlug)
          .maybeSingle();
        if (docRow?.store_id) resolvedStoreId = docRow.store_id;
      }

      const now = new Date().toISOString();
      let leadId: string | null = null;
      let customerId: string | null = null;
      let quoteRequestId: string | null = null;
      let ticketId: string | null = null;
      let ticketCode: string | null = null;
      let trackingPath: string | null = null;

      if (resolvedStoreId) {
        // 1. Ingestao canonica unificada no CRM da loja (leads_crm + customers_crm)
        try {
          const { ingestOmnichannelLead } = await import("./omnichannel-lead-ingestion");
          const rawMeta = (data.metadata && typeof data.metadata === "object" ? data.metadata : {}) as Record<string, any>;
          const quizOrFormAnswers =
            (rawMeta.quizAnswers && typeof rawMeta.quizAnswers === "object" ? rawMeta.quizAnswers : null) ||
            (rawMeta.answers && typeof rawMeta.answers === "object" ? rawMeta.answers : null) ||
            rawMeta;

          const { extractClassifiedLeadContext } = await import("./lead-forms.functions");
          const linkedListingId = rawMeta.listingId || rawMeta.classifiedId || rawMeta.productId || null;
          let listingCtx: ReturnType<typeof extractClassifiedLeadContext> = null;
          if (linkedListingId && /^[0-9a-f-]{36}$/i.test(String(linkedListingId))) {
            const { data: clsRow } = await db
              .from("classifieds")
              .select("id, title, city, price_cents, niche_id, images, attributes")
              .eq("id", linkedListingId)
              .maybeSingle();
            listingCtx = extractClassifiedLeadContext(clsRow as any);
          }

          const ingested = await ingestOmnichannelLead(db, {
            storeId: resolvedStoreId,
            source: `omni_builder:${data.blockType}`,
            sourceDetail: data.pageSlug ? `Pagina ${data.pageSlug}` : data.blockType,
            fullName: data.name.trim(),
            phone: data.phone?.trim() || null,
            email: data.email?.trim() || null,
            destination: data.destination?.trim() || listingCtx?.destination || null,
            travelStart: rawMeta.departureDate || rawMeta.departure_date || listingCtx?.travelStart || null,
            travelEnd: rawMeta.returnDate || rawMeta.return_date || listingCtx?.travelEnd || null,
            estimatedValueCents:
              (typeof rawMeta.estimatedValueCents === "number" ? rawMeta.estimatedValueCents : null) ??
              listingCtx?.estimatedValueCents ??
              undefined,
            nicheId: listingCtx?.nicheId,
            message: data.message?.trim() || null,
            sourceListingId: linkedListingId,
            sourceListingOrigin: rawMeta.listingId || rawMeta.classifiedId ? "classified" : "builder",
            sourceListingTitle: rawMeta.listingTitle || rawMeta.packageTitle || listingCtx?.sourceListingTitle || null,
            customFields: {
              ...quizOrFormAnswers,
              ...(listingCtx?.packageImages?.length ? { package_images: listingCtx.packageImages } : {}),
              ...(listingCtx?.packageUrl ? { package_url: listingCtx.packageUrl } : {}),
              ...(Array.isArray(rawMeta.packageImages) && rawMeta.packageImages.length > 0
                ? { package_images: rawMeta.packageImages }
                : {}),
              utm_source: rawMeta.utmSource || rawMeta.utm_source || null,
              utm_medium: rawMeta.utmMedium || rawMeta.utm_medium || null,
              utm_campaign: rawMeta.utmCampaign || rawMeta.utm_campaign || null,
              utm_content: rawMeta.utmContent || rawMeta.utm_content || null,
              utm_term: rawMeta.utmTerm || rawMeta.utm_term || null,
              fbclid: rawMeta.fbclid || null,
              fbp: rawMeta.fbp || null,
              fbc: rawMeta.fbc || null,
              gclid: rawMeta.gclid || null,
              ctwa_clid: rawMeta.ctwaClid || rawMeta.ctwa_clid || null,
              gbraid: rawMeta.gbraid || null,
              wbraid: rawMeta.wbraid || null,
              ttclid: rawMeta.ttclid || null,
              ad_id: rawMeta.adId || rawMeta.ad_id || null,
              adset_id: rawMeta.adsetId || rawMeta.adset_id || null,
              campaign_id: rawMeta.campaignId || rawMeta.campaign_id || null,
              page_slug: data.pageSlug || null,
              block_id: data.blockId || null,
              block_type: data.blockType,
            },
          });

          if (ingested.leadId) leadId = ingested.leadId;
          if (ingested.customerId) customerId = ingested.customerId;
        } catch (err) {
          console.warn("[builder.functions] Falha na ingestao omnichannel:", err);
        }

        // 2. Se for formulário de cotação ou contiver destino turístico, gravar no Kanban de Cotações (travel_quote_requests)
        const isQuoteBlock =
          data.blockType.includes("quote") ||
          data.blockType.includes("tourism") ||
          Boolean(data.destination?.trim());

        if (isQuoteBlock) {
          try {
            const quotePayload: Record<string, any> = {
              store_id: resolvedStoreId,
              client_name: data.name.trim(),
              client_phone: data.phone?.trim() || "",
              client_email: data.email?.trim() || null,
              destination: data.destination?.trim() || "Cotação via Vitrine Builder",
              status: "new",
              notes: data.message?.trim() || null,
              source: "omni_builder_vitrine",
              created_at: now,
              updated_at: now,
              ...(leadId ? { lead_id: leadId } : {}),
            };
            let { data: createdQuote, error: qErr } = await db
              .from("travel_quote_requests")
              .insert(quotePayload)
              .select("id")
              .maybeSingle();

            if (qErr && leadId) {
              delete quotePayload.lead_id;
              const retryRes = await db
                .from("travel_quote_requests")
                .insert(quotePayload)
                .select("id")
                .maybeSingle();
              createdQuote = retryRes.data;
            }

            if (createdQuote?.id) {
              quoteRequestId = createdQuote.id;
            }
          } catch {
            // Resiliente se a loja não operar módulo de turismo
          }
        }
        const wantsSupportTicket =
          Boolean((data.metadata as any)?.createSupportTicket) ||
          data.blockType.includes("support");
        if (wantsSupportTicket) {
          try {
            const { insertCanonicalSupportTicket } = await import("./support-tickets.functions");
            const createdTicket = await insertCanonicalSupportTicket(db, {
              store_id: resolvedStoreId,
              author_name: data.name.trim(),
              subject: `Site — ${data.name.trim()}`,
              initial_message:
                data.message?.trim() || "Solicitação de suporte enviada pelo site oficial.",
              category: "other",
              priority: "normal",
              channel: "web_portal",
              customer_id: customerId,
              customer_name: data.name.trim(),
              customer_email: data.email?.trim() || null,
              customer_phone: data.phone?.trim() || null,
              is_staff_author: false,
              notify_assignee: true,
            });
            ticketId = createdTicket?.id || null;
            ticketCode = createdTicket?.ticket_code || null;
            trackingPath = createdTicket?.tracking_path || (ticketId ? `/chamado/${ticketId}` : null);
          } catch (ticketErr) {
            console.warn("[builder.functions] Falha ao abrir ticket de suporte:", ticketErr);
          }
        }
      }

      return {
        success: true,
        leadId,
        quoteRequestId,
        customerId,
        ticketId,
        ticketCode,
        trackingPath,
      };
    },
  );


