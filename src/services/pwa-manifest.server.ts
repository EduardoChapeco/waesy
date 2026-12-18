import { getServerClient } from "@/lib/supabase";

export async function fetchPlatformBrandForManifest() {
  const db = getServerClient();
  const { data } = await db
    .from("platform_brand_settings")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data;
}

export async function fetchStoreForManifest(params: {
  storeId?: string | null;
  slug?: string | null;
}) {
  const db = getServerClient();
  let query = db
    .from("stores")
    .select("id, name, slug, description, logo_url, custom_domain, is_platform_root, settings");

  if (params.storeId) {
    query = query.eq("id", params.storeId);
  } else if (params.slug) {
    query = query.eq("slug", params.slug);
  }

  const { data: store, error } = await query.maybeSingle();
  if (error || !store) {
    return { store: null, pwaConfig: null };
  }

  const { data: pwaConfig } = await db
    .from("store_pwa_configs")
    .select("*")
    .eq("store_id", store.id)
    .maybeSingle();

  return { store, pwaConfig };
}
