/**
 * sitemap-data.server.ts — Camada de dados server-side para geração de Sitemaps XML.
 * Centraliza todas as consultas ao Supabase fora das rotas SSR em src/routes/sitemap*.ts.
 */
import { getServerClient } from "@/lib/supabase";

export interface ClassifiedSitemapRow {
  id: string;
  updated_at: string | null;
}

export interface ProductSitemapRow {
  slug: string;
  updated_at: string | null;
}

export interface EmpresasSitemapData {
  stores: Array<{ slug: string | null; id: string; updated_at: string | null }>;
  directoryListings: Array<{
    id: string;
    store_id: string | null;
    stores: { slug?: string | null } | Array<{ slug?: string | null }> | null;
    updated_at: string | null;
  }>;
}

export interface NewsSitemapRow {
  slug: string;
  title: string;
  published_at: string | null;
  created_at: string | null;
  category: string | null;
}

export async function fetchClassifiedsSitemapRows(): Promise<ClassifiedSitemapRow[]> {
  const db = getServerClient();
  const { data, error } = await db
    .from("classifieds")
    .select("id, updated_at")
    .eq("status", "active")
    .order("updated_at", { ascending: false })
    .limit(50000);

  if (error) {
    console.error("[sitemap-data] fetchClassifiedsSitemapRows error:", error.message);
    throw new Error(`Erro ao consultar classificados para sitemap: ${error.message}`);
  }
  return (data || []) as ClassifiedSitemapRow[];
}

export async function fetchProductsSitemapRows(options?: {
  requireStoreSlug?: boolean;
}): Promise<ProductSitemapRow[]> {
  const db = getServerClient();
  const selectClause = options?.requireStoreSlug
    ? "slug, updated_at, store_id, stores!inner(slug)"
    : "slug, updated_at";

  const { data, error } = await db
    .from("products")
    .select(selectClause)
    .in("status", ["published", "active"])
    .order("updated_at", { ascending: false })
    .limit(50000);

  if (error) {
    console.error("[sitemap-data] fetchProductsSitemapRows error:", error.message);
    throw new Error(`Erro ao consultar produtos para sitemap: ${error.message}`);
  }
  return (data || []) as unknown as ProductSitemapRow[];
}

export async function fetchEmpresasSitemapData(): Promise<EmpresasSitemapData> {
  const db = getServerClient();
  const [storesRes, dirRes] = await Promise.all([
    db
      .from("stores")
      .select("slug, id, updated_at")
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(10000),
    db
      .from("directory_listings")
      .select("id, store_id, stores:stores!directory_listings_store_id_fkey(slug), updated_at")
      .order("updated_at", { ascending: false })
      .limit(10000),
  ]);

  if (storesRes.error || dirRes.error) {
    const msg = storesRes.error?.message || dirRes.error?.message || "Erro desconhecido";
    console.error("[sitemap-data] fetchEmpresasSitemapData error:", msg);
    throw new Error(`Erro ao consultar diretório/empresas para sitemap: ${msg}`);
  }

  return {
    stores: (storesRes.data || []) as EmpresasSitemapData["stores"],
    directoryListings: (dirRes.data || []) as unknown as EmpresasSitemapData["directoryListings"],
  };
}

export async function fetchNewsSitemapArticles(): Promise<NewsSitemapRow[]> {
  const db = getServerClient();
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();

  const { data: recentArticles, error: recentErr } = await db
    .from("news_articles")
    .select("slug, title, published_at, created_at, category")
    .eq("status", "published")
    .gte("published_at", threeDaysAgo)
    .order("published_at", { ascending: false })
    .limit(1000);

  if (recentErr) {
    console.error("[sitemap-data] fetchNewsSitemapArticles recent query error:", recentErr.message);
    throw new Error(`Erro ao consultar notícias recentes para sitemap: ${recentErr.message}`);
  }

  if (recentArticles && recentArticles.length > 0) {
    return recentArticles as NewsSitemapRow[];
  }

  const { data: fallbackArticles, error: fbErr } = await db
    .from("news_articles")
    .select("slug, title, published_at, created_at, category")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(100);

  if (fbErr) {
    console.error("[sitemap-data] fetchNewsSitemapArticles fallback query error:", fbErr.message);
    throw new Error(`Erro ao consultar notícias para sitemap: ${fbErr.message}`);
  }

  return (fallbackArticles || []) as NewsSitemapRow[];
}

export async function fetchMainSitemapDynamicPaths(page: number, pageSize: number): Promise<string[]> {
  const db = getServerClient();
  const dynamicPaths: string[] = [];

  const fromIdx = (Math.max(1, page) - 1) * pageSize;
  const toIdx = fromIdx + pageSize - 1;

  const [
    pagesRes,
    productsRes,
    classifiedsRes,
    tourismRes,
    destRes,
    hotelsRes,
    jobsRes,
    newsRes,
    storesRes,
    dirRes,
    eventsRes,
    recipesRes,
    omniRes,
    formsRes,
    bioRes,
    commRes,
    rafflesRes,
  ] = await Promise.all([
    db.from("pages").select("slug").eq("status", "published").limit(1000),
    db.from("products").select("slug").in("status", ["published", "active"]).limit(5000),
    db.from("classifieds").select("id").eq("status", "active").limit(5000),
    db.from("tourism_experiences").select("id").eq("status", "published").limit(1000),
    db.from("destinations").select("slug").eq("is_active", true).limit(500),
    db.from("global_hotels").select("canonical_slug").eq("verified_by_master", true).not("canonical_slug", "is", null).limit(5000),
    db.from("jobs").select("id").eq("status", "published").limit(2000),
    db
      .from("news_articles")
      .select("slug")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .range(fromIdx, toIdx),
    db.from("stores").select("slug, id").eq("is_active", true).limit(3000),
    db.from("directory_listings").select("id").limit(2000),
    db.from("events").select("id").eq("status", "published").limit(1000),
    db.from("mined_raw_extractions").select("id").eq("content_type", "receitas").limit(1000),
    db.from("experience_documents").select("slug").eq("is_active", true).limit(1000),
    db.from("lead_forms").select("slug").eq("status", "active").limit(1000),
    db.from("link_in_bio").select("store_id, stores(slug)").limit(1000),
    db.from("communities").select("slug").limit(1000),
    db.from("raffles").select("id").eq("status", "active").limit(500),
  ]);

  const errors = [
    pagesRes.error,
    productsRes.error,
    classifiedsRes.error,
    tourismRes.error,
    destRes.error,
    hotelsRes.error,
    jobsRes.error,
    newsRes.error,
    storesRes.error,
    dirRes.error,
    eventsRes.error,
    recipesRes.error,
    omniRes.error,
    formsRes.error,
    bioRes.error,
    commRes.error,
    rafflesRes.error,
  ].filter(Boolean);

  if (errors.length > 0) {
    console.warn(`[sitemap-data] ${errors.length} subconsultas do sitemap principal falharam:`, errors[0]?.message);
  }

  for (const p of pagesRes.data || []) {
    if (p.slug) dynamicPaths.push(`/paginas/${p.slug}`);
  }
  for (const p of productsRes.data || []) {
    if (p.slug) dynamicPaths.push(`/produto/${p.slug}`);
  }
  for (const c of classifiedsRes.data || []) {
    if (c.id) dynamicPaths.push(`/classificados/${c.id}`);
  }
  for (const t of tourismRes.data || []) {
    if (t.id) dynamicPaths.push(`/turismo/${t.id}`);
  }
  for (const d of (destRes.data || []) as Array<{ slug?: string | null }>) {
    if (d.slug) dynamicPaths.push(`/turismo/destinos/${d.slug}`);
  }
  for (const h of (hotelsRes.data || []) as Array<{ canonical_slug?: string | null }>) {
    if (h.canonical_slug) dynamicPaths.push(`/turismo/hoteis/${h.canonical_slug}`);
  }
  for (const j of jobsRes.data || []) {
    if (j.id) dynamicPaths.push(`/empregos/${j.id}`);
  }
  for (const n of newsRes.data || []) {
    if (n.slug) dynamicPaths.push(`/noticias/${n.slug}`);
  }
  for (const s of storesRes.data || []) {
    dynamicPaths.push(`/diretorio/${s.slug || s.id}`);
    if (s.slug) dynamicPaths.push(`/loja/${s.slug}`);
  }
  for (const d of (dirRes.data || []) as Array<{ id?: string }>) {
    if (d.id) dynamicPaths.push(`/diretorio/${d.id}`);
  }
  for (const ev of (eventsRes.data || []) as Array<{ id?: string }>) {
    if (ev.id) dynamicPaths.push(`/evento/${ev.id}`);
  }
  for (const rec of (recipesRes.data || []) as Array<{ id?: string }>) {
    if (rec.id) dynamicPaths.push(`/receitas/${rec.id}`);
  }
  for (const doc of (omniRes.data || []) as Array<{ slug?: string }>) {
    if (doc.slug) dynamicPaths.push(`/paginas/${doc.slug}`);
  }
  for (const f of (formsRes.data || []) as Array<{ slug?: string }>) {
    if (f.slug) dynamicPaths.push(`/f/${f.slug}`);
  }
  for (const b of (bioRes.data || []) as Array<{ stores?: { slug?: string } | Array<{ slug?: string }> | null }>) {
    const storeSlug = Array.isArray(b.stores) ? b.stores[0]?.slug : b.stores?.slug;
    if (storeSlug) dynamicPaths.push(`/bio/${storeSlug}`);
  }
  for (const c of (commRes.data || []) as Array<{ slug?: string }>) {
    if (c.slug) dynamicPaths.push(`/c/${c.slug}`);
  }
  for (const rf of (rafflesRes.data || []) as Array<{ id?: string }>) {
    if (rf.id) dynamicPaths.push(`/concurso/${rf.id}`);
  }

  return dynamicPaths;
}
