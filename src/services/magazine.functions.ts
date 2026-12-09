import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient, getAnonServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { isPlatformAdminIdentity } from "@/lib/identity-core";
import type { NewsArticleDTO } from "./news.functions";
import type { NewsSubscriptionPlanDTO } from "@/types/news-magazine";

export type { NewsSubscriptionPlanDTO } from "@/types/news-magazine";

export type MagazineThemePreset =
  | "classic_paper"
  | "coated_gloss"
  | "warm_cream"
  | "newsprint"
  | "dark_ink"
  | "modern_editorial";

export type MagazineLayoutVariant =
  | "cover_story"
  | "double_spread"
  | "column"
  | "brief"
  | "photo_essay"
  | "video_feature"
  | "full_bleed_editorial"
  | "sponsored_full_page";

export interface MagazineIssueDTO {
  id: string;
  store_id: string;
  store_name?: string;
  store_slug?: string;
  store_avatar?: string | null;
  edition_number: number;
  month: number;
  year: number;
  title: string;
  subtitle?: string | null;
  slug: string;
  cover_image_url?: string | null;
  back_cover_image_url?: string | null;
  editorial_letter?: string | null;
  theme_preset: MagazineThemePreset;
  is_subscribers_only: boolean;
  is_next_issue_promo?: boolean;
  scheduled_publish_at?: string | null;
  teaser_headline?: string | null;
  teaser_description?: string | null;
  custom_pages?: Array<{
    id: string;
    title: string;
    body?: string | null;
    image_url?: string | null;
    cta_label?: string | null;
    cta_url?: string | null;
    position?: "after_cover" | "before_back_cover";
  }>;
  status: "draft" | "published" | "archived";
  published_at?: string | null;
  created_at: string;
  updated_at: string;
  articles_count?: number;
}

export interface MagazineIssueArticleDTO {
  id: string;
  issue_id: string;
  article_id: string;
  store_id: string;
  section_name: string;
  sort_order: number;
  layout_variant: MagazineLayoutVariant;
  custom_excerpt?: string | null;
  page_badge?: string | null;
  show_ad_after?: boolean;
  video_url?: string | null;
  article?: NewsArticleDTO | null;
}

export interface NewsReaderSubscriptionDTO {
  id: string;
  store_id: string;
  plan_id: string;
  plan_name?: string;
  user_id: string;
  subscriber_name?: string | null;
  subscriber_email?: string | null;
  status: "pending" | "active" | "past_due" | "cancelled" | "expired";
  payment_method?: string | null;
  started_at: string;
  expires_at: string;
  cancelled_at?: string | null;
  created_at: string;
}

/**
 * Verifica se o usuário atual possui acesso a conteúdo exclusivo (assinante ativo,
 * membro do workspace da loja ou administrador da plataforma).
 */
export async function checkReaderAccessToStoreContent(
  storeId: string,
): Promise<{ hasAccess: boolean; userId: string | null; reason: "member" | "subscriber" | "admin" | "locked" }> {
  try {
    const identity = await getServerIdentity();
    if (!identity.user_id) {
      return { hasAccess: false, userId: null, reason: "locked" };
    }
    if (isPlatformAdminIdentity(identity)) {
      return { hasAccess: true, userId: identity.user_id, reason: "admin" };
    }
    if (identity.store_id && identity.store_id === storeId) {
      return { hasAccess: true, userId: identity.user_id, reason: "member" };
    }

    const supabase = getServerClient();
    const { data: member } = await supabase
      .from("workspace_members")
      .select("id")
      .eq("store_id", storeId)
      .eq("profile_id", identity.user_id)
      .limit(1)
      .maybeSingle();

    if (member) {
      return { hasAccess: true, userId: identity.user_id, reason: "member" };
    }

    const nowIso = new Date().toISOString();
    const { data: sub } = await supabase
      .from("news_reader_subscriptions")
      .select("id, expires_at")
      .eq("store_id", storeId)
      .eq("user_id", identity.user_id)
      .eq("status", "active")
      .gt("expires_at", nowIso)
      .limit(1)
      .maybeSingle();

    if (sub) {
      return { hasAccess: true, userId: identity.user_id, reason: "subscriber" };
    }

    return { hasAccess: false, userId: identity.user_id, reason: "locked" };
  } catch {
    return { hasAccess: false, userId: null, reason: "locked" };
  }
}

// ── 1. Edições da Revista Digital (Workspace) ───────────────────────────────

export const listWorkspaceMagazineIssues = createServerFn({ method: "GET" }).handler(
  async (): Promise<MagazineIssueDTO[]> => {
    const identity = await getServerIdentity();
    if (!identity.store_id) return [];

    const supabase = getServerClient();
    const { data, error } = await supabase
      .from("magazine_issues")
      .select("*, magazine_issue_articles(id)")
      .eq("store_id", identity.store_id)
      .order("year", { ascending: false })
      .order("month", { ascending: false })
      .order("edition_number", { ascending: false });

    if (error) {
      console.error("[listWorkspaceMagazineIssues]", error.message);
      return [];
    }

    return (data || []).map((row: any) => ({
      ...row,
      articles_count: Array.isArray(row.magazine_issue_articles)
        ? row.magazine_issue_articles.length
        : 0,
    })) as MagazineIssueDTO[];
  },
);

export const getWorkspaceMagazineIssueDetail = createServerFn({ method: "GET" })
  .validator(z.object({ issueId: z.string().uuid() }))
  .handler(
    async ({
      data: { issueId },
    }): Promise<{
      issue: MagazineIssueDTO | null;
      items: MagazineIssueArticleDTO[];
    }> => {
      const identity = await getServerIdentity();
      if (!identity.store_id) throw new Error("Acesso negado.");

      const supabase = getServerClient();
      const { data: issue, error } = await supabase
        .from("magazine_issues")
        .select("*")
        .eq("id", issueId)
        .eq("store_id", identity.store_id)
        .maybeSingle();

      if (error || !issue) return { issue: null, items: [] };

      const { data: items } = await supabase
        .from("magazine_issue_articles")
        .select(
          "*, article:news_articles(id, store_id, title, slug, kicker, subtitle, cover_media_url, cover_media_type, category, reading_time_minutes, author_name, status, editorial_stage, is_members_only, published_at, created_at)",
        )
        .eq("issue_id", issueId)
        .eq("store_id", identity.store_id)
        .order("sort_order", { ascending: true });

      return {
        issue: issue as MagazineIssueDTO,
        items: (items || []) as MagazineIssueArticleDTO[],
      };
    },
  );

const createMagazineIssueSchema = z.object({
  edition_number: z.number().int().min(1).default(1),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2020).max(2100),
  title: z.string().min(3),
  subtitle: z.string().nullable().optional(),
  slug: z.string().min(2),
  cover_image_url: z.string().nullable().optional(),
  back_cover_image_url: z.string().nullable().optional(),
  editorial_letter: z.string().nullable().optional(),
  theme_preset: z
    .enum(["classic_paper", "coated_gloss", "warm_cream", "newsprint", "dark_ink", "modern_editorial"])
    .default("classic_paper"),
  is_subscribers_only: z.boolean().default(false),
  is_next_issue_promo: z.boolean().default(false),
  scheduled_publish_at: z.string().nullable().optional(),
  teaser_headline: z.string().nullable().optional(),
  teaser_description: z.string().nullable().optional(),
  custom_pages: z.array(z.any()).optional(),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
});

export const createMagazineIssue = createServerFn({ method: "POST" })
  .validator(createMagazineIssueSchema)
  .handler(async ({ data }): Promise<MagazineIssueDTO> => {
    const identity = await getServerIdentity();
    if (!identity.store_id || !identity.user_id) {
      throw new Error("Acesso negado.");
    }

    const supabase = getServerClient();
    const payload = {
      store_id: identity.store_id,
      edition_number: data.edition_number,
      month: data.month,
      year: data.year,
      title: data.title.trim(),
      subtitle: data.subtitle ?? null,
      slug: data.slug.trim().toLowerCase(),
      cover_image_url: data.cover_image_url || null,
      back_cover_image_url: data.back_cover_image_url || null,
      editorial_letter: data.editorial_letter ?? null,
      theme_preset: data.theme_preset,
      is_subscribers_only: data.is_subscribers_only,
      is_next_issue_promo: data.is_next_issue_promo,
      scheduled_publish_at: data.scheduled_publish_at || null,
      teaser_headline: data.teaser_headline ?? null,
      teaser_description: data.teaser_description ?? null,
      custom_pages: Array.isArray(data.custom_pages) ? data.custom_pages : [],
      status: data.status,
      published_at: data.status === "published" ? new Date().toISOString() : null,
      created_by_profile_id: identity.user_id,
    };

    const { data: created, error } = await supabase
      .from("magazine_issues")
      .insert(payload)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return created as MagazineIssueDTO;
  });

export const updateMagazineIssue = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      edition_number: z.number().int().min(1).optional(),
      month: z.number().int().min(1).max(12).optional(),
      year: z.number().int().min(2020).max(2100).optional(),
      title: z.string().min(3).optional(),
      subtitle: z.string().nullable().optional(),
      slug: z.string().min(2).optional(),
      cover_image_url: z.string().nullable().optional(),
      back_cover_image_url: z.string().nullable().optional(),
      editorial_letter: z.string().nullable().optional(),
      theme_preset: z
        .enum(["classic_paper", "coated_gloss", "warm_cream", "newsprint", "dark_ink", "modern_editorial"])
        .optional(),
      is_subscribers_only: z.boolean().optional(),
      is_next_issue_promo: z.boolean().optional(),
      scheduled_publish_at: z.string().nullable().optional(),
      teaser_headline: z.string().nullable().optional(),
      teaser_description: z.string().nullable().optional(),
      custom_pages: z.array(z.any()).optional(),
      status: z.enum(["draft", "published", "archived"]).optional(),
    }),
  )
  .handler(async ({ data: { id, ...patch } }): Promise<MagazineIssueDTO> => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Acesso negado.");

    const supabase = getServerClient();
    const updatePayload: Record<string, any> = {
      ...patch,
      updated_at: new Date().toISOString(),
    };
    if (patch.status === "published") {
      updatePayload.published_at = new Date().toISOString();
    }

    const { data: updated, error } = await supabase
      .from("magazine_issues")
      .update(updatePayload)
      .eq("id", id)
      .eq("store_id", identity.store_id)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return updated as MagazineIssueDTO;
  });

export const deleteMagazineIssue = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Acesso negado.");

    const supabase = getServerClient();
    const { error } = await supabase
      .from("magazine_issues")
      .delete()
      .eq("id", id)
      .eq("store_id", identity.store_id);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const upsertMagazineIssueArticle = createServerFn({ method: "POST" })
  .validator(
    z.object({
      issue_id: z.string().uuid(),
      article_id: z.string().uuid(),
      section_name: z.string().min(1).default("Reportagem"),
      sort_order: z.number().int().min(0).default(0),
      layout_variant: z
        .enum([
          "cover_story",
          "double_spread",
          "column",
          "brief",
          "photo_essay",
          "video_feature",
          "full_bleed_editorial",
          "sponsored_full_page",
        ])
        .default("double_spread"),
      custom_excerpt: z.string().nullable().optional(),
      page_badge: z.string().nullable().optional(),
      show_ad_after: z.boolean().optional().default(false),
      video_url: z.string().nullable().optional(),
    }),
  )
  .handler(async ({ data }): Promise<MagazineIssueArticleDTO> => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Acesso negado.");

    const supabase = getServerClient();
    const { data: saved, error } = await supabase
      .from("magazine_issue_articles")
      .upsert(
        {
          issue_id: data.issue_id,
          article_id: data.article_id,
          store_id: identity.store_id,
          section_name: data.section_name.trim(),
          sort_order: data.sort_order,
          layout_variant: data.layout_variant,
          custom_excerpt: data.custom_excerpt ?? null,
          page_badge: data.page_badge ?? null,
          show_ad_after: Boolean(data.show_ad_after),
          video_url: data.video_url ?? null,
        },
        { onConflict: "issue_id,article_id" },
      )
      .select()
      .single();

    if (error) throw new Error(error.message);
    return saved as MagazineIssueArticleDTO;
  });

export const removeMagazineIssueArticle = createServerFn({ method: "POST" })
  .validator(z.object({ issue_id: z.string().uuid(), article_id: z.string().uuid() }))
  .handler(async ({ data: { issue_id, article_id } }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Acesso negado.");

    const supabase = getServerClient();
    const { error } = await supabase
      .from("magazine_issue_articles")
      .delete()
      .eq("issue_id", issue_id)
      .eq("article_id", article_id)
      .eq("store_id", identity.store_id);

    if (error) throw new Error(error.message);
    return { success: true };
  });

// ── 2. Leitura Pública da Revista Digital ───────────────────────────────────

export const listPublicMagazineIssues = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      storeSlug: z.string().optional(),
      limit: z.number().int().min(1).max(50).default(12),
    }),
  )
  .handler(async ({ data: { storeId, storeSlug, limit } }): Promise<MagazineIssueDTO[]> => {
    const supabase = getAnonServerClient();
    let targetStoreId = storeId;

    if (!targetStoreId && storeSlug) {
      const { data: st } = await supabase
        .from("stores")
        .select("id")
        .eq("slug", storeSlug)
        .maybeSingle();
      targetStoreId = st?.id;
    }

    let query = supabase
      .from("magazine_issues")
      .select("*, stores(name, slug, logo_url, avatar_url), magazine_issue_articles(id)")
      .eq("status", "published")
      .order("year", { ascending: false })
      .order("month", { ascending: false })
      .order("edition_number", { ascending: false })
      .limit(limit);

    if (targetStoreId) {
      query = query.eq("store_id", targetStoreId);
    }

    const { data, error } = await query;
    if (error) {
      console.error("[listPublicMagazineIssues]", error.message);
      return [];
    }

    return (data || []).map((row: any) => ({
      ...row,
      store_name: row.stores?.name || "Portal Editorial",
      store_slug: row.stores?.slug || "",
      store_avatar: row.stores?.logo_url || row.stores?.avatar_url || null,
      articles_count: Array.isArray(row.magazine_issue_articles)
        ? row.magazine_issue_articles.length
        : 0,
    })) as MagazineIssueDTO[];
  });

export const getPublicMagazineIssueDetail = createServerFn({ method: "GET" })
  .validator(
    z.object({
      issueId: z.string().uuid().optional(),
      slug: z.string().optional(),
      storeId: z.string().uuid().optional(),
    }),
  )
  .handler(
    async ({
      data: { issueId, slug, storeId },
    }): Promise<{
      issue: MagazineIssueDTO | null;
      items: MagazineIssueArticleDTO[];
      paywall_locked: boolean;
      plans: NewsSubscriptionPlanDTO[];
    }> => {
      const supabase = getAnonServerClient();

      let query = supabase
        .from("magazine_issues")
        .select("*, stores(name, slug, logo_url, avatar_url)")
        .eq("status", "published")
        .limit(1);

      if (issueId) {
        query = query.eq("id", issueId);
      } else if (slug) {
        query = query.eq("slug", slug);
        if (storeId) query = query.eq("store_id", storeId);
      } else {
        return { issue: null, items: [], paywall_locked: false, plans: [] };
      }

      const { data: issueRow, error } = await query.maybeSingle();
      if (error || !issueRow) {
        return { issue: null, items: [], paywall_locked: false, plans: [] };
      }

      const issue: MagazineIssueDTO = {
        ...(issueRow as any),
        store_name: (issueRow as any).stores?.name || "Portal Editorial",
        store_slug: (issueRow as any).stores?.slug || "",
        store_avatar:
          (issueRow as any).stores?.logo_url ||
          (issueRow as any).stores?.avatar_url ||
          null,
      };

      const access = issue.is_subscribers_only
        ? await checkReaderAccessToStoreContent(issue.store_id)
        : { hasAccess: true, userId: null, reason: "member" as const };

      const [itemsRes, plansRes] = await Promise.all([
        supabase
          .from("magazine_issue_articles")
          .select(
            "*, article:news_articles(id, store_id, title, slug, kicker, subtitle, content_sections, cover_media_url, cover_media_type, category, tags, reading_time_minutes, author_name, is_members_only, published_at, created_at)",
          )
          .eq("issue_id", issue.id)
          .order("sort_order", { ascending: true }),
        supabase
          .from("news_subscription_plans")
          .select("*")
          .eq("store_id", issue.store_id)
          .eq("is_active", true)
          .order("price_cents", { ascending: true }),
      ]);

      const rawItems = (itemsRes.data || []) as MagazineIssueArticleDTO[];
      const sanitizedItems = rawItems.map((item, idx) => {
        if (!access.hasAccess && idx > 0 && item.article) {
          return {
            ...item,
            article: {
              ...item.article,
              content_sections: (item.article.content_sections || []).slice(0, 1),
              paywall_locked: true,
            },
          };
        }
        return item;
      });

      return {
        issue,
        items: sanitizedItems,
        paywall_locked: !access.hasAccess,
        plans: (plansRes.data || []) as NewsSubscriptionPlanDTO[],
      };
    },
  );

// ── 3. Planos de Assinatura & Assinantes ────────────────────────────────────

export const listWorkspaceSubscriptionPlans = createServerFn({ method: "GET" }).handler(
  async (): Promise<NewsSubscriptionPlanDTO[]> => {
    const identity = await getServerIdentity();
    if (!identity.store_id) return [];

    const supabase = getServerClient();
    const { data, error } = await supabase
      .from("news_subscription_plans")
      .select("*")
      .eq("store_id", identity.store_id)
      .order("price_cents", { ascending: true });

    if (error) {
      console.error("[magazine] listWorkspaceSubscriptionPlans error:", error.message);
      throw new Error(`Erro ao listar planos de assinatura: ${error.message}`);
    }
    return (data || []) as NewsSubscriptionPlanDTO[];
  },
);

export const upsertSubscriptionPlan = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      name: z.string().min(2),
      description: z.string().nullable().optional(),
      price_cents: z.number().int().min(0),
      billing_interval: z.enum(["monthly", "quarterly", "annual"]).default("monthly"),
      benefits: z.array(z.string()).default([]),
      includes_digital_magazine: z.boolean().default(true),
      includes_portal_paywall: z.boolean().default(true),
      is_active: z.boolean().default(true),
    }),
  )
  .handler(async ({ data }): Promise<NewsSubscriptionPlanDTO> => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Acesso negado.");

    const supabase = getServerClient();
    const payload = {
      store_id: identity.store_id,
      name: data.name.trim(),
      description: data.description ?? null,
      price_cents: data.price_cents,
      billing_interval: data.billing_interval,
      benefits: data.benefits,
      includes_digital_magazine: data.includes_digital_magazine,
      includes_portal_paywall: data.includes_portal_paywall,
      is_active: data.is_active,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await supabase
        .from("news_subscription_plans")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", identity.store_id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return updated as NewsSubscriptionPlanDTO;
    }

    const { data: created, error } = await supabase
      .from("news_subscription_plans")
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return created as NewsSubscriptionPlanDTO;
  });

export const deleteSubscriptionPlan = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const identity = await getServerIdentity();
    if (!identity.store_id) throw new Error("Acesso negado.");

    const supabase = getServerClient();
    const { error } = await supabase
      .from("news_subscription_plans")
      .delete()
      .eq("id", id)
      .eq("store_id", identity.store_id);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const listWorkspaceSubscribers = createServerFn({ method: "GET" }).handler(
  async (): Promise<NewsReaderSubscriptionDTO[]> => {
    const identity = await getServerIdentity();
    if (!identity.store_id) return [];

    const supabase = getServerClient();
    const { data, error } = await supabase
      .from("news_reader_subscriptions")
      .select("*, plan:news_subscription_plans(name), profile:profiles(full_name, email)")
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      console.error("[magazine] listWorkspaceSubscribers error:", error.message);
      throw new Error(`Erro ao listar assinantes: ${error.message}`);
    }
    return (data || []).map((row: any) => ({
      ...row,
      plan_name: row.plan?.name || "Assinatura",
      subscriber_name: row.profile?.full_name || "Leitor",
      subscriber_email: row.profile?.email || null,
    })) as NewsReaderSubscriptionDTO[];
  },
);

export const listPublicSubscriptionPlans = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid() }))
  .handler(async ({ data: { storeId } }): Promise<NewsSubscriptionPlanDTO[]> => {
    const supabase = getAnonServerClient();
    const { data, error } = await supabase
      .from("news_subscription_plans")
      .select("*")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .order("price_cents", { ascending: true });

    if (error) {
      console.error("[magazine] listPublicSubscriptionPlans error:", error.message);
      throw new Error(`Erro ao carregar planos públicos: ${error.message}`);
    }
    return (data || []) as NewsSubscriptionPlanDTO[];
  });

export const getMyReaderSubscriptionStatus = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid() }))
  .handler(async ({ data: { storeId } }) => {
    const access = await checkReaderAccessToStoreContent(storeId);
    return {
      hasAccess: access.hasAccess,
      reason: access.reason,
      isAuthenticated: Boolean(access.userId),
    };
  });

export const subscribeToNewsPortal = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      planId: z.string().uuid(),
      paymentMethod: z.enum(["pix", "card"]).default("pix"),
    }),
  )
  .handler(async ({ data: { storeId, planId, paymentMethod } }) => {
    const identity = await getServerIdentity();
    if (!identity.user_id) {
      throw new Error("Faça login para assinar este portal.");
    }

    const supabase = getServerClient();
    const { data: plan, error: planErr } = await supabase
      .from("news_subscription_plans")
      .select("*")
      .eq("id", planId)
      .eq("store_id", storeId)
      .eq("is_active", true)
      .maybeSingle();

    if (planErr || !plan) {
      throw new Error("Plano de assinatura não encontrado ou inativo.");
    }

    const days =
      plan.billing_interval === "annual"
        ? 365
        : plan.billing_interval === "quarterly"
          ? 90
          : 30;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

    const { data: created, error } = await supabase
      .from("news_reader_subscriptions")
      .insert({
        store_id: storeId,
        plan_id: planId,
        user_id: identity.user_id,
        status: "active",
        payment_method: paymentMethod,
        started_at: new Date().toISOString(),
        expires_at: expiresAt,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return created as NewsReaderSubscriptionDTO;
  });
