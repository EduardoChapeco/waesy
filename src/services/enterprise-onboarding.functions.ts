/**
 * src/services/enterprise-onboarding.functions.ts
 *
 * BFF Server Functions para Onboarding Corporativo Autônomo e Desacoplado.
 * Permite cadastrar organização, negócio e titular como proprietário (owner)
 * com governança Zero-Trust, validação legal estrita (CPF, Maioridade, CNPJ)
 * sem necessidade prévia de conta de consumidor civil.
 */

import { createServerFn } from "@tanstack/react-start";
import { getRequest, getResponseHeaders, setCookie } from "@tanstack/start-server-core";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, getSSRClient, clearIdentityCache } from "@/lib/server-access";
import { generateSlug, resolveUniqueStoreSlug } from "@/lib/slug-utils";
import {
  cleanDocument,
  validateCpfMod11,
  validateCnpjMod11,
  validateBirthDate,
} from "@/lib/document-validator";
import { resolveCanonicalCookieDomain } from "@/lib/auth-cookie-sanitizer";
import { resolveSubsystemBySlug } from "@/lib/vertical-subsystems";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";
import { VERTICAL_PLAN_CATALOG } from "@/lib/architecture/module-plan-governance";
import { buildDefaultStoreBiolinks } from "@/lib/onboarding/company-autofill";

export const registerEnterpriseOnboardingSchema = z.object({
  // Dados do Titular / Responsável Legal
  fullName: z
    .string()
    .min(3, "Nome completo deve ter pelo menos 3 caracteres")
    .max(120, "Nome completo muito longo"),
  cpf: z.string().min(11, "CPF deve ter no mínimo 11 dígitos"),
  birthDate: z.string().min(8, "Data de nascimento é obrigatória"),
  phone: z.string().min(10, "Telefone com DDD é obrigatório"),
  email: z.string().email("E-mail corporativo válido é obrigatório"),
  password: z
    .string()
    .min(6, "A senha deve ter no mínimo 6 caracteres")
    .optional()
    .or(z.literal("")),

  // Dados do Negócio / Empresa
  tradeName: z
    .string()
    .min(2, "Nome fantasia deve ter no mínimo 2 caracteres")
    .max(100, "Nome fantasia muito longo"),
  corporateName: z.string().max(140).optional().or(z.literal("")),
  cnpj: z.string().optional().or(z.literal("")),
  niche: z.string().min(2, "Selecione o segmento de atuação do seu negócio"),
  vertical: z.string().max(60).optional().or(z.literal("")),
  brandOrigin: z.string().max(60).optional().or(z.literal("")),
  verticalSku: z.string().max(60).optional().or(z.literal("")),
  city: z.string().min(2, "Cidade é obrigatória"),
  state: z.string().min(2, "Estado (UF) é obrigatório").max(2),
  address: z.string().max(200).optional().or(z.literal("")),
  zipCode: z.string().max(12).optional().or(z.literal("")),
  street: z.string().max(160).optional().or(z.literal("")),
  number: z.string().max(30).optional().or(z.literal("")),
  complement: z.string().max(120).optional().or(z.literal("")),
  neighborhood: z.string().max(120).optional().or(z.literal("")),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  selectedPlan: z.enum(["free", "starter", "professional", "pro", "enterprise"]).optional(),
  attribution: z.record(z.unknown()).optional(),
});

export type RegisterEnterpriseOnboardingInput = z.infer<
  typeof registerEnterpriseOnboardingSchema
>;

export const registerEnterpriseOnboardingFn = createServerFn({ method: "POST" })
  .validator(registerEnterpriseOnboardingSchema)
  .handler(async ({ data }) => {
    let resHeaders: Headers | undefined;
    let cookieDomain: string | undefined;
    try {
      const core: any = await import("@tanstack/start-server-core");
      if (typeof core?.getResponseHeaders === "function") {
        resHeaders = core.getResponseHeaders() as unknown as Headers;
      }
      const reqHost = core?.getRequestHeader?.("host") || "";
      cookieDomain = resolveCanonicalCookieDomain(reqHost);
    } catch {
      resHeaders = undefined;
      cookieDomain = undefined;
    }

    const adminDb = getServerClient();
    const isProd = process.env.NODE_ENV === "production";

    // 1. Validação Legal do Titular
    const cleanCpf = cleanDocument(data.cpf);
    if (!cleanCpf || !validateCpfMod11(cleanCpf)) {
      throw new Error("CPF do responsável legal inválido. Verifique os dígitos informados.");
    }

    const birthCheck = validateBirthDate(data.birthDate, { minAge: 18 });
    if (!birthCheck.isValid) {
      throw new Error(
        birthCheck.error || "O responsável legal deve ser maior de 18 anos para registrar a empresa."
      );
    }

    const cleanCnpj = cleanDocument(data.cnpj);
    if (cleanCnpj && cleanCnpj.length > 0) {
      if (!validateCnpjMod11(cleanCnpj)) {
        throw new Error("CNPJ inválido. Verifique o número informado.");
      }
    }

    const cleanPhone = cleanDocument(data.phone);

    // 2. Identificação ou Criação do Titular (Zero-Trust Auth)
    let identity: any = null;
    try {
      identity = await getServerIdentity();
    } catch {
      identity = null;
    }

    let userId = identity?.id || null;
    let newSessionTokens: { access_token: string; refresh_token: string } | null = null;

    if (!userId) {
      // Usuário não autenticado: cadastra ou autentica titular diretamente
      const cleanEmail = data.email.trim().toLowerCase();
      if (!data.password || data.password.length < 6) {
        throw new Error("Defina uma senha de acesso de no mínimo 6 caracteres para sua empresa.");
      }

      // Checa se e-mail já existe no Auth
      const { data: userLookup } = await adminDb.auth.admin.listUsers({ perPage: 1000 }).catch(() => ({ data: { users: [] } }));
      const existingAuthUser = (userLookup?.users || []).find(
        (u) => u.email?.toLowerCase() === cleanEmail
      );

      if (existingAuthUser) {
        // Tenta autenticar com a senha informada
        const supabase = await getSSRClient(resHeaders);
        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: data.password,
        });

        if (signInErr || !signInData.user) {
          throw new Error(
            "Este e-mail corporativo já possui conta no Waesy. Digite sua senha correta para prosseguir com o credenciamento da empresa."
          );
        }
        userId = signInData.user.id;
        if (signInData.session) {
          newSessionTokens = {
            access_token: signInData.session.access_token,
            refresh_token: signInData.session.refresh_token,
          };
        }
      } else {
        // Cria usuário corporativo diretamente
        const { data: created, error: createErr } = await adminDb.auth.admin.createUser({
          email: cleanEmail,
          password: data.password,
          email_confirm: true,
          user_metadata: {
            full_name: data.fullName.trim(),
            cpf: cleanCpf,
            role: "owner",
          },
        });

        if (createErr || !created?.user) {
          const errMsg = String(createErr?.message || "");
          if (/already|exists|registered/i.test(errMsg)) {
            const supabase = await getSSRClient(resHeaders);
            const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
              email: cleanEmail,
              password: data.password,
            });
            if (signInErr || !signInData.user) {
              throw new Error(
                "Este e-mail corporativo já possui conta no Waesy. Digite sua senha correta para prosseguir com o credenciamento da empresa."
              );
            }
            userId = signInData.user.id;
            if (signInData.session) {
              newSessionTokens = {
                access_token: signInData.session.access_token,
                refresh_token: signInData.session.refresh_token,
              };
            }
          } else {
            throw new Error("Falha ao registrar credencial corporativa: " + (errMsg || "Erro desconhecido."));
          }
        } else {
          userId = created.user.id;

          // Autentica via SSR client para persistir cookies de sessão do novo usuário
          const supabase = await getSSRClient(resHeaders);
          const { data: signInData } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password: data.password,
          });
          if (signInData?.session) {
            newSessionTokens = {
              access_token: signInData.session.access_token,
              refresh_token: signInData.session.refresh_token,
            };
          }
        }
      }
    }

    if (!userId) {
      throw new Error("Não foi possível resolver a identidade do responsável legal.");
    }

    // 3. Garantir Perfil do Titular Atualizado no Postgres (profiles) respeitando imutabilidade civil
    const { data: existingProfile } = await adminDb
      .from("profiles")
      .select("id, full_name, cpf, birth_date, phone, role, is_verified")
      .eq("id", userId)
      .maybeSingle();

    const preservedRole =
      existingProfile?.role &&
      ["platform_admin", "master", "admin_master", "superadmin"].includes(existingProfile.role)
        ? existingProfile.role
        : "owner";
    const resolvedProfileCpf =
      existingProfile?.cpf && cleanDocument(existingProfile.cpf).length === 11
        ? cleanDocument(existingProfile.cpf)
        : cleanCpf;
    const resolvedProfileBirthDate =
      existingProfile?.birth_date || birthCheck.isoDate || data.birthDate;
    const resolvedProfileFullName =
      existingProfile?.is_verified && existingProfile?.full_name?.trim()
        ? existingProfile.full_name.trim()
        : data.fullName.trim();

    const { error: profileUpsertErr } = await adminDb.from("profiles").upsert(
      {
        id: userId,
        full_name: resolvedProfileFullName,
        cpf: resolvedProfileCpf,
        phone: cleanPhone || existingProfile?.phone || null,
        birth_date: resolvedProfileBirthDate,
        role: preservedRole,
      },
      { onConflict: "id" }
    );
    if (profileUpsertErr) {
      console.warn("[registerEnterpriseOnboardingFn] Aviso ao sincronizar profile:", profileUpsertErr.message);
    }

    // 4. Resolver slug único para a nova loja
    const storeSlug = await resolveUniqueStoreSlug(adminDb, data.tradeName);

    // 5. Criar Organização (colunas reais: id, name, slug, created_at, updated_at)
    const orgName = (data.corporateName?.trim() || data.tradeName.trim()).slice(0, 120);
    const { data: org, error: orgError } = await adminDb
      .from("organizations")
      .insert({
        name: orgName,
        slug: storeSlug,
      })
      .select("id")
      .single();

    if (orgError || !org) {
      console.error("[registerEnterpriseOnboardingFn] Erro ao criar organização:", orgError);
      throw new Error("Não foi possível registrar a organização: " + (orgError?.message || ""));
    }

    // 6. Montar Settings e Criar Loja com isolamento estrito de plano/vertical
    const resolvedSub =
      resolveSubsystemBySlug(data.vertical) || resolveSubsystemBySlug(data.niche);
    const resolvedBrandOrigin =
      data.brandOrigin?.trim() ||
      resolvedSub?.brandVerticalId ||
      resolvedSub?.id ||
      (data.niche === "talk" ? "talk" : data.niche === "copilot" ? "waesy_copilot" : "waesy");
    const resolvedPrimaryNiche =
      resolvedSub?.primaryNicheId || data.niche;
    const nicheSpec = getUnifiedNicheSpec(resolvedPrimaryNiche || "services");
    const requestedSku =
      data.verticalSku?.trim() ||
      resolvedSub?.defaultVerticalSku ||
      (data.niche === "pro" ? "waesy_bundle_pro" : nicheSpec.defaultVerticalSku);
    const resolvedSkuKey =
      requestedSku && requestedSku in VERTICAL_PLAN_CATALOG
        ? (requestedSku as keyof typeof VERTICAL_PLAN_CATALOG)
        : nicheSpec.defaultVerticalSku;
    const verticalPlan = VERTICAL_PLAN_CATALOG[resolvedSkuKey];
    const isAllInOnePro =
      verticalPlan.sku === "waesy_bundle_pro" ||
      resolvedBrandOrigin === "waesy_studio" ||
      resolvedBrandOrigin === "pro" ||
      data.vertical === "pro" ||
      data.niche === "pro";
    const selectedPlanRaw = String(data.selectedPlan || "free").trim().toLowerCase();
    const isFreePlan = !selectedPlanRaw || selectedPlanRaw === "free";
    const { loadPlatformBillingPolicy } = await import("./billing-lifecycle.server");
    const { policy: billingPolicy } = await loadPlatformBillingPolicy(adminDb).catch(() => ({
      policy: { onboardingTrialDays: 0 },
    }));
    const hasAdminTrial = !isFreePlan && billingPolicy.onboardingTrialDays > 0;
    const resolvedTier = isFreePlan ? "free" : hasAdminTrial ? (isAllInOnePro ? "pro" : verticalPlan.baseTier) : "free";
    const resolvedPlanTier = isFreePlan || !hasAdminTrial ? "free" : verticalPlan.baseTier;
    const resolvedVerticalSku = isFreePlan || !hasAdminTrial ? null : verticalPlan.sku;
    const resolvedEnabledModules = isFreePlan || !hasAdminTrial ? [] : verticalPlan.includedModules;
    const resolvedSubscriptionStatus = isFreePlan || !hasAdminTrial ? "active" : "trialing";
    const resolvedMarketplaceOptIn =
      resolvedBrandOrigin === "waesy" || resolvedBrandOrigin === "waesy_studio";
    const trialEndsAt = hasAdminTrial
      ? new Date(Date.now() + billingPolicy.onboardingTrialDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

    const defaultBiolinks = buildDefaultStoreBiolinks({
      slug: storeSlug,
      phone: cleanPhone || undefined,
      city: data.city.trim(),
      state: data.state.trim().toUpperCase(),
    });

    const settings = {
      type: nicheSpec.id,
      segment: nicheSpec.id,
      category: data.niche,
      niche: nicheSpec.id,
      primary_niche_id: nicheSpec.id,
      macro_vertical: nicheSpec.macroVertical,
      brand_origin: resolvedBrandOrigin,
      vertical_sku: resolvedVerticalSku,
      plan_tier: resolvedPlanTier,
      subscription_tier: resolvedTier,
      subscription_status: resolvedSubscriptionStatus,
      enabled_modules: resolvedEnabledModules,
      active_modules: resolvedEnabledModules,
      trade_name: data.tradeName.trim(),
      corporate_name: data.corporateName?.trim() || data.tradeName.trim(),
      cnpj: cleanCnpj || null,
      zip_code: data.zipCode?.replace(/\D/g, "") || null,
      street: data.street?.trim() || null,
      number: data.number?.trim() || null,
      complement: data.complement?.trim() || null,
      neighborhood: data.neighborhood?.trim() || null,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      is_address_public: true,
      coverage_cities: [data.city.trim()],
      biolinks: defaultBiolinks,
      user_id: userId,
      created_by: userId,
      created_via: "enterprise_onboarding_autonomous",
    };

    const builtAddress =
      data.address?.trim() ||
      (data.street?.trim()
        ? `${data.street.trim()}, ${data.number?.trim() || "S/N"}${data.neighborhood?.trim() ? ` - ${data.neighborhood.trim()}` : ""}, ${data.city.trim()} - ${data.state.trim().toUpperCase()}`
        : null);

    const storePayload = {
      organization_id: org.id,
      name: data.tradeName.trim().slice(0, 120),
      slug: storeSlug,
      cnpj: cleanCnpj || null,
      city: data.city.trim(),
      state: data.state.trim().toUpperCase(),
      address: builtAddress,
      zip_code: data.zipCode?.replace(/\D/g, "") || null,
      phone: cleanPhone || null,
      email: data.email.trim(),
      primary_niche_id: nicheSpec.id,
      enabled_niches: [nicheSpec.id],
      brand_origin: resolvedBrandOrigin,
      waesy_marketplace_enabled: resolvedMarketplaceOptIn,
      publish_to_marketplace: resolvedMarketplaceOptIn,
      vertical_sku: resolvedVerticalSku,
      plan_tier: resolvedPlanTier,
      subscription_tier: resolvedTier,
      subscription_status: resolvedSubscriptionStatus,
      trial_ends_at: trialEndsAt,
      billing_cycle: "monthly",
      enabled_modules: resolvedEnabledModules,
      settings,
      context_profile_id: userId,
      is_active: true,
      approval_status: "approved",
    };

    const { data: store, error: storeError } = await adminDb
      .from("stores")
      .insert(storePayload)
      .select("id, name, slug")
      .single();

    if (storeError || !store) {
      console.error("[registerEnterpriseOnboardingFn] Erro ao criar loja. Rollback:", storeError);
      await adminDb.from("organizations").delete().eq("id", org.id);
      throw new Error("Não foi possível criar o espaço de trabalho da loja: " + (storeError?.message || ""));
    }

    // 7. Vincular Titular como Owner em workspace_members com Rollback Atômico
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
      console.error("[registerEnterpriseOnboardingFn] Rollback membership:", memberError);
      await adminDb.from("stores").delete().eq("id", store.id);
      await adminDb.from("organizations").delete().eq("id", org.id);
      throw new Error("Falha ao registrar permissões de proprietário do espaço: " + memberError.message);
    }

    // 7.1 Provisionar Categorias Iniciais, Setores de Atendimento e App Oficial (/app/:slug)
    try {
      const defaultCategories =
        nicheSpec.onboardingBlueprint.defaultCategories.length > 0
          ? nicheSpec.onboardingBlueprint.defaultCategories
          : ["Destaques", "Mais Vendidos", "Novidades"];

      const catPayload = defaultCategories.map((catName, idx) => ({
        store_id: store.id,
        name: catName.slice(0, 100),
        slug: `${generateSlug(catName) || "categoria"}-${idx + 1}`,
        sort_order: idx,
        status: "active",
      }));
      await adminDb.from("categories").insert(catPayload);

      const defaultDepartments = nicheSpec.onboardingBlueprint.defaultDepartments || [];
      if (defaultDepartments.length > 0) {
        const deptPayload = defaultDepartments.map((dept) => ({
          store_id: store.id,
          slug: dept.slug || generateSlug(dept.name) || "geral",
          name: dept.name,
          description: `Fila automática provisionada para ${nicheSpec.label}`,
          sla_minutes: 15,
          is_active: true,
        }));
        await adminDb
          .from("chat_departments")
          .upsert(deptPayload, { onConflict: "store_id,slug", ignoreDuplicates: true });
      }
    } catch (bpErr: any) {
      console.warn("[registerEnterpriseOnboardingFn] Aviso blueprint inicial:", bpErr?.message);
    }

    try {
      const { provisionDefaultBrandedAppForStore } = await import("./branded-app.functions");
      await provisionDefaultBrandedAppForStore({
        storeId: store.id,
        storeName: store.name,
        storeSlug: store.slug,
        nicheOrCategory: nicheSpec.id,
        isAppEnabled: true,
      });
    } catch (appErr: any) {
      console.warn("[registerEnterpriseOnboardingFn] Aviso ao provisionar App Oficial:", appErr?.message);
    }

    // 8. Escrever Cookies de Contexto e Ativação Imediata do Workspace
    const writeCookieHeader = (name: string, value: string, maxAge: number) => {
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
            `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${cookieDomain ? `; Domain=${cookieDomain}` : ""}${isProd ? "; Secure" : ""}`
          );
        } catch {
          // Fallback silencioso
        }
      }
    };

    const maxAgeMonth = 60 * 60 * 24 * 30;
    writeCookieHeader("waesy_active_context", "store", maxAgeMonth);
    writeCookieHeader("waesy_active_tenant", store.id, maxAgeMonth);
    writeCookieHeader("waesy_store_id", store.id, maxAgeMonth);
    writeCookieHeader("waesy_active_creator", "", 0);

    try {
      await clearIdentityCache();
    } catch {
      // Ignorado
    }

    try {
      const req = getRequest();
      const { syncB2bOnboardingFunnelEvent } = await import("./marketing-credentials.server");
      await syncB2bOnboardingFunnelEvent({
        db: adminDb,
        stage: "workspace_created",
        storeId: store.id,
        name: data.fullName.trim(),
        companyName: store.name,
        whatsapp: cleanPhone || null,
        email: data.email.trim().toLowerCase(),
        cnpj: cleanCnpj || null,
        city: `${data.city.trim()} - ${data.state.trim().toUpperCase()}`,
        niche: nicheSpec.id,
        planTier: resolvedTier,
        onboardingProgress: 15,
        attribution: (data.attribution as Record<string, any>) || null,
        clientIpAddress: req?.headers.get("cf-connecting-ip") || req?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
        clientUserAgent: req?.headers.get("user-agent") || null,
      });
    } catch (err) {
      console.warn("[enterprise-onboarding.functions] non-blocking operation failed:", err);
    }

    return {
      success: true,
      store_id: store.id,
      storeName: store.name,
      slug: store.slug,
      redirectUrl: "/workspace/onboarding",
      session: newSessionTokens,
    };
  });

export const ensureEnterpriseTitularSessionSchema = z.object({
  fullName: z.string().min(3, "Nome completo deve ter pelo menos 3 caracteres").max(120),
  cpf: z.string().min(11, "CPF deve ter no mínimo 11 dígitos"),
  birthDate: z.string().min(8, "Data de nascimento é obrigatória"),
  phone: z.string().min(10, "Telefone com DDD é obrigatório"),
  email: z.string().email("E-mail corporativo válido é obrigatório"),
  password: z.string().min(6, "A senha deve ter no mínimo 6 caracteres").optional().or(z.literal("")),
});

export const ensureEnterpriseTitularSessionFn = createServerFn({ method: "POST" })
  .validator(ensureEnterpriseTitularSessionSchema)
  .handler(async ({ data }) => {
    let resHeaders: Headers | undefined;
    try {
      const core: any = await import("@tanstack/start-server-core");
      if (typeof core?.getResponseHeaders === "function") {
        resHeaders = core.getResponseHeaders() as unknown as Headers;
      }
    } catch {
      resHeaders = undefined;
    }

    const adminDb = getServerClient();
    const cleanCpf = cleanDocument(data.cpf);
    if (!cleanCpf || !validateCpfMod11(cleanCpf)) {
      throw new Error("CPF do responsável legal inválido. Verifique os dígitos informados.");
    }

    const birthCheck = validateBirthDate(data.birthDate, { minAge: 18 });
    if (!birthCheck.isValid) {
      throw new Error(
        birthCheck.error || "O responsável legal deve ser maior de 18 anos para registrar a empresa."
      );
    }

    const cleanPhone = cleanDocument(data.phone);

    let identity: any = null;
    try {
      identity = await getServerIdentity();
    } catch {
      identity = null;
    }

    let userId = identity?.id || null;
    let newSessionTokens: { access_token: string; refresh_token: string } | null = null;

    if (!userId) {
      const cleanEmail = data.email.trim().toLowerCase();
      if (!data.password || data.password.length < 6) {
        throw new Error("Defina uma senha de acesso de no mínimo 6 caracteres para sua empresa.");
      }

      const { data: userLookup } = await adminDb.auth.admin
        .listUsers({ perPage: 1000 })
        .catch(() => ({ data: { users: [] } }));
      const existingAuthUser = (userLookup?.users || []).find(
        (u) => u.email?.toLowerCase() === cleanEmail
      );

      if (existingAuthUser) {
        const supabase = await getSSRClient(resHeaders);
        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: data.password,
        });
        if (signInErr || !signInData.user) {
          throw new Error(
            "Este e-mail corporativo já possui conta no Waesy. Digite sua senha correta para prosseguir."
          );
        }
        userId = signInData.user.id;
        if (signInData.session) {
          newSessionTokens = {
            access_token: signInData.session.access_token,
            refresh_token: signInData.session.refresh_token,
          };
        }
      } else {
        const { data: created, error: createErr } = await adminDb.auth.admin.createUser({
          email: cleanEmail,
          password: data.password,
          email_confirm: true,
          user_metadata: {
            full_name: data.fullName.trim(),
            cpf: cleanCpf,
            role: "owner",
          },
        });

        if (createErr || !created?.user) {
          const errMsg = String(createErr?.message || "");
          if (/already|exists|registered/i.test(errMsg)) {
            const supabase = await getSSRClient(resHeaders);
            const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
              email: cleanEmail,
              password: data.password,
            });
            if (signInErr || !signInData.user) {
              throw new Error(
                "Este e-mail corporativo já possui conta no Waesy. Digite sua senha correta para prosseguir."
              );
            }
            userId = signInData.user.id;
            if (signInData.session) {
              newSessionTokens = {
                access_token: signInData.session.access_token,
                refresh_token: signInData.session.refresh_token,
              };
            }
          } else {
            throw new Error("Falha ao registrar credencial corporativa: " + (errMsg || "Erro desconhecido."));
          }
        } else {
          userId = created.user.id;
          const supabase = await getSSRClient(resHeaders);
          const { data: signInData } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password: data.password,
          });
          if (signInData?.session) {
            newSessionTokens = {
              access_token: signInData.session.access_token,
              refresh_token: signInData.session.refresh_token,
            };
          }
        }
      }
    }

    if (!userId) {
      throw new Error("Não foi possível resolver a identidade do responsável legal.");
    }

    const { data: existingProfile } = await adminDb
      .from("profiles")
      .select("id, full_name, cpf, birth_date, phone, role, is_verified")
      .eq("id", userId)
      .maybeSingle();

    const preservedRole =
      existingProfile?.role &&
      ["platform_admin", "master", "admin_master", "superadmin"].includes(existingProfile.role)
        ? existingProfile.role
        : "owner";
    const resolvedProfileCpf =
      existingProfile?.cpf && cleanDocument(existingProfile.cpf).length === 11
        ? cleanDocument(existingProfile.cpf)
        : cleanCpf;
    const resolvedProfileBirthDate =
      existingProfile?.birth_date || birthCheck.isoDate || data.birthDate;
    const resolvedProfileFullName =
      existingProfile?.is_verified && existingProfile?.full_name?.trim()
        ? existingProfile.full_name.trim()
        : data.fullName.trim();

    await adminDb.from("profiles").upsert(
      {
        id: userId,
        full_name: resolvedProfileFullName,
        cpf: resolvedProfileCpf,
        phone: cleanPhone || existingProfile?.phone || null,
        birth_date: resolvedProfileBirthDate,
        role: preservedRole,
      },
      { onConflict: "id" }
    );

    try {
      await clearIdentityCache();
    } catch (err) {
      console.warn("[enterprise-onboarding.functions] non-blocking operation failed:", err);
    }

    return {
      success: true,
      userId,
      session: newSessionTokens,
    };
  });
