import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerIdentity, clearIdentityCache, getSSRClient } from "@/lib/server-access";
import { isPlatformAdminIdentity } from "@/lib/identity-core";
import { getServerClient } from "@/lib/supabase";
import { resolveUniqueStoreSlug } from "@/lib/slug-utils";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";

export const getIdentity = createServerFn({ method: "GET" }).handler(async () => {
  return await getServerIdentity();
});

export const setTenantContext = createServerFn({ method: "POST" })
  .validator(z.object({ store_id: z.string().uuid().nullable() }))
  .handler(async ({ data: { store_id } }) => {
    let setCookie: any;
    let resHeaders: Headers | undefined;
    try {
      const core: any = await import("@tanstack/start-server-core");
      setCookie = core?.setCookie;
      if (typeof core?.getResponseHeaders === "function") {
        resHeaders = core.getResponseHeaders() as unknown as Headers;
      }
    } catch {
      resHeaders = undefined;
    }
    const identity = await getServerIdentity();
    const adminDb = getServerClient();
    const isProd = process.env.NODE_ENV === "production";

    const { resolveCanonicalCookieDomain } = await import("@/lib/auth-cookie-sanitizer");
    let cookieDomain: string | undefined;
    try {
      const core: any = await import("@tanstack/start-server-core");
      const reqHost = core?.getRequestHeader?.("host") || "";
      cookieDomain = resolveCanonicalCookieDomain(reqHost);
    } catch {
      cookieDomain = undefined;
    }

    const writeContextCookie = (name: string, value: string, maxAge: number) => {
      try {
        setCookie(name, value, {
          path: "/",
          maxAge,
          httpOnly: false,
          secure: isProd,
          sameSite: "lax",
          ...(cookieDomain ? { domain: cookieDomain } : {}),
        });
      } catch {
        try {
          resHeaders?.append(
            "Set-Cookie",
            `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${cookieDomain ? `; Domain=${cookieDomain}` : ""}${isProd ? "; Secure" : ""}`,
          );
        } catch {
          // Ignorado se header já foi enviado
        }
      }
    };

    if (store_id === null) {
      writeContextCookie("waesy_active_context", "civil", 60 * 60 * 24 * 365);
      writeContextCookie("waesy_active_tenant", "", 0);
      writeContextCookie("waesy_store_id", "", 0);
      writeContextCookie("waesy_active_creator", "", 0);
      try {
        await clearIdentityCache();
      } catch (err) { console.warn("[identity] caught notice:", err); }
      return { success: true, store_id: null };
    }

    // 1. Exige autenticação
    if (!identity.id) {
      throw new Error("Não autenticado: faça login para acessar este espaço de trabalho.");
    }

    // 2. Verifica se a store solicitada existe no banco de dados
    const { data: targetStore, error: storeErr } = await adminDb
      .from("stores")
      .select("id, name, slug, is_active")
      .eq("id", store_id)
      .maybeSingle();

    if (storeErr || !targetStore) {
      throw new Error("Loja ou espaço de trabalho não encontrado.");
    }

    // 3. Validação estrita de autorização de tenant:
    // O usuário DEVE possuir registro legítimo em workspace_members para este store_id,
    // a menos que seja um platform_admin / master global.
    const isPlatformAdmin = isPlatformAdminIdentity(identity);

    if (!isPlatformAdmin) {
      const { data: membership, error: memErr } = await adminDb
        .from("workspace_members")
        .select("role")
        .eq("profile_id", identity.id)
        .eq("store_id", store_id)
        .maybeSingle();

      if (memErr || !membership) {
        throw new Error("Acesso não autorizado: você não é membro desta empresa ou workspace.");
      }
    }

    // 4. Persiste o cookie do tenant ativo e contexto de loja atomicamente
    writeContextCookie("waesy_active_context", "store", 60 * 60 * 24 * 30);
    writeContextCookie("waesy_active_tenant", store_id, 60 * 60 * 24 * 30);
    writeContextCookie("waesy_store_id", store_id, 60 * 60 * 24 * 30);
    writeContextCookie("waesy_active_creator", "", 0);

    try {
      await clearIdentityCache();
    } catch (err) { console.warn("[identity] caught notice:", err); }

    return {
      success: true,
      store_id,
      storeName: targetStore.name,
      isPlatformAdmin,
      isMaster: isPlatformAdmin,
    };
  });

export const createStoreSchema = z.object({
  name: z.string().min(2, "O nome deve ter no mínimo 2 caracteres").max(100, "O nome não pode exceder 100 caracteres"),
  slug: z.string().min(2).max(100).optional(),
  type: z.string().optional().default("retail"),
  segment: z.string().optional(),
  category: z.string().optional(),
  document: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email("E-mail inválido").optional().or(z.literal("")),
  logoUrl: z.string().url().optional().or(z.literal("")),
  bannerUrl: z.string().url().optional().or(z.literal("")),
});

export type CreateStoreInput = z.infer<typeof createStoreSchema>;

export const createStore = createServerFn({ method: "POST" })
  .validator(createStoreSchema)
  .handler(async ({ data }) => {
    let setCookie: any;
    let resHeaders: Headers | undefined;
    try {
      const core: any = await import("@tanstack/start-server-core");
      setCookie = core?.setCookie;
      if (typeof core?.getResponseHeaders === "function") {
        resHeaders = core.getResponseHeaders() as unknown as Headers;
      }
    } catch {
      resHeaders = undefined;
    }
    let identity: any = null;
    try {
      identity = await getServerIdentity();
    } catch {
      identity = null;
    }

    let userId = identity?.id || null;
    if (!userId) {
      try {
        const ssrClient = await getSSRClient(resHeaders);
        const { data: authData } = await ssrClient.auth.getUser();
        userId = authData?.user?.id || null;
      } catch {
        userId = null;
      }
    }

    if (!userId) {
      throw new Error("Sessão não autenticada. Faça login para cadastrar sua loja.");
    }

    const adminDb = getServerClient();

    // 0. Garantir existência de perfil no banco com role 'owner'
    const { data: existingProfile } = await adminDb
      .from("profiles")
      .select("id, role")
      .eq("id", userId)
      .maybeSingle();

    if (!existingProfile) {
      await adminDb.from("profiles").insert({
        id: userId,
        role: "owner",
      });
    } else if (existingProfile.role === "customer" || !existingProfile.role) {
      await adminDb.from("profiles").update({ role: "owner" }).eq("id", userId);
    }

    // 1. Resolver slug único e limpo sem números aleatórios espúrios (DEC-297 / Microfase 2)
    const storeSlug = await resolveUniqueStoreSlug(adminDb, data.name, data.slug);

    // 2. Criar Organização com slug correspondente (colunas reais: id, name, slug, created_at, updated_at)
    const { data: org, error: orgError } = await adminDb
      .from("organizations")
      .insert({
        name: data.name.trim().slice(0, 120),
        slug: storeSlug,
      })
      .select("id")
      .single();

    if (orgError) {
      console.error("[createStore] Erro ao criar organização:", orgError);
      throw new Error("Não foi possível criar a organização do negócio: " + orgError.message);
    }

    // 3. Montar settings estruturado com SSOT de nichos
    const resolvedSegment = data.segment || data.type || data.category || "retail";
    const nicheSpec = getUnifiedNicheSpec(resolvedSegment);
    const settings = {
      type: nicheSpec.id,
      segment: nicheSpec.id,
      category: data.category || nicheSpec.id,
      niche: nicheSpec.id,
      primary_niche_id: nicheSpec.id,
      macro_vertical: nicheSpec.macroVertical,
      logoUrl: data.logoUrl || null,
      bannerUrl: data.bannerUrl || null,
      created_by: userId,
      created_via: "create_store_direct",
    };

    // 3.5 Checar flag global do Admin Master de aprovacao previa de empresas
    let requiresApproval = false;
    try {
      const { data: brandGovernance } = await adminDb
        .from("platform_brand_settings")
        .select("require_company_approval")
        .limit(1)
        .maybeSingle();
      requiresApproval = Boolean(brandGovernance?.require_company_approval && !identity?.isPlatformAdmin);
    } catch {
      requiresApproval = false;
    }

    // 4. Criar Loja vinculando context_profile_id e governanca de aprovacao Master
    const storePayload = {
      organization_id: org.id,
      name: data.name,
      slug: storeSlug,
      cnpj: data.document || null,
      city: data.city || null,
      state: data.state || null,
      address: data.address || null,
      phone: data.phone || null,
      email: data.email || null,
      logo_url: data.logoUrl || null,
      banner_url: data.bannerUrl || null,
      primary_niche_id: nicheSpec.id,
      enabled_niches: [nicheSpec.id],
      settings,
      context_profile_id: userId,
      is_active: !requiresApproval,
      approval_status: requiresApproval ? "pending" : "approved",
    };

    const { data: store, error: storeError } = await adminDb
      .from("stores")
      .insert(storePayload)
      .select("id, name, slug")
      .single();

    if (storeError) {
      console.error("[createStore] Erro ao criar loja. Executando rollback:", storeError);
      await adminDb.from("organizations").delete().eq("id", org.id);
      throw new Error("Não foi possível criar a loja: " + storeError.message);
    }

    // 5. Vincular usuário como Owner em workspace_members com Rollback Atômico (Anti-Zombie Store)
    const { error: memberError } = await adminDb.from("workspace_members").upsert(
      {
        profile_id: userId,
        user_id: userId,
        store_id: store.id,
        role: "owner",
        is_active: true,
      },
      { onConflict: "profile_id,store_id" }
    );

    if (memberError) {
      console.error("[createStore] Falha no vínculo seguro de workspace_members. Executando rollback atômico:", memberError);
      await adminDb.from("stores").delete().eq("id", store.id);
      await adminDb.from("organizations").delete().eq("id", org.id);
      throw new Error("A loja não foi ativada porque o vínculo seguro do proprietário falhou: " + memberError.message);
    }

    // 6. Atualizar cookies de sessão para o novo tenant ativo
    const isProd = process.env.NODE_ENV === "production";
    const writeStoreCookie = (name: string, value: string, maxAge: number) => {
      try {
        setCookie(name, value, {
          path: "/",
          maxAge,
          httpOnly: false,
          secure: isProd,
          sameSite: "lax" as const,
        });
      } catch {
        try {
          resHeaders?.append(
            "Set-Cookie",
            `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${isProd ? "; Secure" : ""}`,
          );
        } catch (cookieErr) {
          console.warn("[createStore] Aviso ao definir cookies:", cookieErr);
        }
      }
    };
    writeStoreCookie("waesy_active_context", "store", 60 * 60 * 24 * 365);
    writeStoreCookie("waesy_active_tenant", store.id, 60 * 60 * 24 * 365);
    writeStoreCookie("waesy_store_id", store.id, 60 * 60 * 24 * 365);
    writeStoreCookie("waesy_active_creator", "", 0);

    // 7. Invalidar cache de identidade
    try {
      await clearIdentityCache();
    } catch {
      // Silencioso
    }

    return {
      success: true,
      storeId: store.id,
      storeName: store.name,
      storeSlug: store.slug,
    };
  });

export const createBusinessProfile = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().min(2, "O nome deve ter no mínimo 2 caracteres"),
      type: z.enum(["event_producer", "band", "creator", "ecommerce", "physical_store"]),
      document: z.string().optional(),
    }),
  )
  .handler(async ({ data: { name, type, document } }) => {
    return await createStore({
      data: {
        name,
        type,
        segment: type,
        document,
      },
    });
  });

export const getRequestHostFn = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const core: any = await import("@tanstack/start-server-core");
    return String(core?.getRequestHeader?.("host") || "").trim();
  } catch {
    return "";
  }
});
