import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity, requirePlatformAdmin } from "@/lib/server-access";
import { getTierModules } from "@/lib/multi-brand-engine";
import { buildPlatformInvoiceInsertRow } from "./billing.functions";
import { resolveUnifiedNicheId, type VerticalPlanSkuId } from "@/lib/niches/niche-ssot";
import {
  COMMERCIAL_MODULE_CATALOG,
  STORE_PLANS,
  STAFF_MEMBER_ROLES,
  VERTICAL_PLAN_CATALOG,
  CommercialModuleId,
  StorePlanTier,
  getScopedCommercialModulesForStore,
  getScopedVerticalPlansForStore,
  isStoreModuleActive,
  isStorePlanExempt,
  calculateStoreMonthlyPlanTotalCents,
  calculateStorePlanChargeCents,
  calculateVerticalPlanChargeCents,
  resolveStoreWorkspaceCapabilities,
} from "@/lib/architecture/module-plan-governance";
import {
  activateStorePlanFromInvoice,
  buildPlanUpgradeNotes,
  type PlanUpgradeIntent,
} from "./plan-activation.server";
import { evaluateStoreSubscriptionAccess } from "@/lib/billing/subscription-lifecycle";
import { loadPlatformBillingPolicy } from "./billing-lifecycle.server";

const STORE_GOVERNANCE_SELECT =
  "id, name, slug, is_platform_root, plan_tier, subscription_tier, subscription_status, trial_ends_at, billing_cycle, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, quota_overrides, settings, created_at";

const VERTICAL_SKU_ENUM = z.enum([
  "waesy_salon_beauty",
  "waesy_barbershop",
  "waesy_health_clinic",
  "waesy_gastro_delivery",
  "waesy_automotive_workshop",
  "waesy_tourism_pro",
  "waesy_real_estate",
  "waesy_retail_commerce",
  "waesy_legal_office",
  "waesy_bundle_pro",
]);

function buildImmediatePlanInvoiceRow(storeId: string, amountCents: number, description: string) {
  const start = new Date();
  const end = new Date(start);
  end.setMonth(end.getMonth() + 1);
  return buildPlatformInvoiceInsertRow({
    storeId,
    periodStart: start.toISOString().slice(0, 10),
    periodEnd: end.toISOString().slice(0, 10),
    platformFeeCents: amountCents,
    description,
    notes: "Gerado automaticamente via autoatendimento de Assinaturas & Verticais.",
  });
}

export const getStorePlanOverview = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid() }))
  .handler(async ({ data: { storeId } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "platform_admin", "manager", "operator"], storeId);

    const db = getServerClient();
    const [{ data: store, error }, staffRes, instancesRes, catalogRes, invoicesRes] = await Promise.all([
      db
        .from("stores")
        .select(STORE_GOVERNANCE_SELECT)
        .eq("id", storeId)
        .single(),
      db
        .from("workspace_members")
        .select("profile_id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .in("role", [...STAFF_MEMBER_ROLES]),
      db
        .from("whatsapp_channel_instances")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .eq("is_active", true),
      db
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId),
      db
        .from("platform_invoices")
        .select("id, description, amount_cents, status, due_date, paid_at, created_at, notes")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false })
        .limit(12),
    ]);

    if (error || !store) throw new Error("Loja não encontrada.");

    const rawTier = (store.plan_tier || store.settings?.plan_tier || "free").toLowerCase() as StorePlanTier;
    const currentPlan = STORE_PLANS[rawTier] || STORE_PLANS.free;
    const storeSettings = (store.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
    const activeAddons: string[] = Array.isArray(storeSettings.active_modules) ? storeSettings.active_modules : [];
    const exempt = isStorePlanExempt(store);
    const resolved = resolveStoreWorkspaceCapabilities(store);
    const invoicesList = (invoicesRes.data || []) as any[];
    const nowMs = Date.now();
    const overdueInvoices = invoicesList.filter((inv) => {
      if (inv.status === "paid" || inv.status === "cancelled" || inv.status === "canceled") return false;
      if (inv.status === "overdue") return true;
      const dueMs = inv.due_date ? Date.parse(inv.due_date) : NaN;
      return Number.isFinite(dueMs) && dueMs < nowMs;
    });
    const maxOverdueDays = overdueInvoices.reduce((max, inv) => {
      const dueMs = inv.due_date ? Date.parse(inv.due_date) : NaN;
      if (!Number.isFinite(dueMs)) return max;
      return Math.max(max, Math.max(1, Math.floor((nowMs - dueMs) / (24 * 60 * 60 * 1000))));
    }, 0);
    const totalOverdueCents = overdueInvoices.reduce((sum, inv) => sum + Number(inv.amount_cents || 0), 0);
    const { policy } = await loadPlatformBillingPolicy(db).catch(() => ({ policy: undefined }));
    const subscriptionAccess = evaluateStoreSubscriptionAccess(store, {
      nowMs,
      policy,
      hasOverdueInvoice: overdueInvoices.length > 0,
      overdueDays: maxOverdueDays,
    });

    const modulesStatus = getScopedCommercialModulesForStore(store).map((mod) => {
      const isIncludedInPlan =
        currentPlan.includedModules.includes(mod.id) ||
        (resolved.hasExplicitVerticalPlan && resolved.verticalPlan.includedModules.includes(mod.id));
      const isSubscribedAsAddon = activeAddons.includes(mod.id);
      const isActive = isStoreModuleActive(store, mod.id);

      return {
        ...mod,
        isActive,
        isIncludedInPlan,
        isSubscribedAsAddon,
      };
    });

    return {
      store: {
        id: store.id,
        name: store.name,
        slug: store.slug,
        tier: currentPlan.tier,
        planName: resolved.hasExplicitVerticalPlan ? resolved.verticalPlan.name : currentPlan.name,
        isExempt: exempt,
        verticalSku: resolved.hasExplicitVerticalPlan ? resolved.verticalSku : null,
        primaryNicheId: resolved.primaryNicheId,
        enabledNiches: resolved.enabledNiches,
        subscriptionStatus: resolved.subscriptionStatus,
        trialEndsAt: store.trial_ends_at || null,
        billingCycle: store.billing_cycle || "monthly",
      },
      plan: currentPlan,
      verticalPlan: resolved.hasExplicitVerticalPlan ? resolved.verticalPlan : null,
      pendingPlanUpgrade: storeSettings.pending_plan_upgrade || null,
      subscriptionAccess,
      overdueInvoicesCount: overdueInvoices.length,
      totalOverdueCents,
      capabilities: resolved.capabilities,
      usage: {
        staffCount: staffRes.count || 0,
        maxStaffUsers: resolved.limits.maxTeamMembers,
        whatsAppInstancesCount: instancesRes.count || 0,
        maxWhatsAppInstances: resolved.limits.maxWhatsappInstances,
        catalogItemsCount: catalogRes.count || 0,
        maxCatalogItems: resolved.limits.maxCatalogItems,
        maxMonthlyAiCalls: resolved.limits.maxMonthlyAiCalls,
      },
      monthlyTotalCents: calculateStoreMonthlyPlanTotalCents(store),
      invoices: invoicesRes.data || [],
      modules: modulesStatus,
      availablePlans: Object.values(STORE_PLANS).filter((p) => !p.adminOnly),
      availableVerticalPlans: getScopedVerticalPlansForStore(store),
    };
  });

export const toggleStoreModuleAddon = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      moduleId: z.enum([
        "module_omnichannel_whatsapp",
        "module_ai_copilot_voice",
        "module_financial_erp",
        "module_tourism_studio",
        "module_food_delivery",
        "module_ads_booster",
      ]),
      active: z.boolean(),
    })
  )
  .handler(async ({ data: { storeId, moduleId, active } }) => {
    await requirePlatformAdmin();

    const db = getServerClient();
    const { data: store } = await db
      .from("stores")
      .select(STORE_GOVERNANCE_SELECT)
      .eq("id", storeId)
      .single();

    if (!store) throw new Error("Loja não encontrada.");

    const currentSettings = (store.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
    const currentActiveModules: string[] = Array.isArray(currentSettings.active_modules) ? [...currentSettings.active_modules] : [];
    const currentEnabledCols: string[] = Array.isArray(store.enabled_modules) ? [...store.enabled_modules] : [];

    let nextModules: string[];
    let nextEnabledCols: string[];
    if (active) {
      if (!currentActiveModules.includes(moduleId)) {
        currentActiveModules.push(moduleId);
      }
      if (!currentEnabledCols.includes(moduleId)) {
        currentEnabledCols.push(moduleId);
      }
      nextModules = currentActiveModules;
      nextEnabledCols = currentEnabledCols;
    } else {
      nextModules = currentActiveModules.filter((m) => m !== moduleId);
      nextEnabledCols = currentEnabledCols.filter((m) => m !== moduleId);
    }

    const nextSettings = {
      ...currentSettings,
      active_modules: nextModules,
      updated_at: new Date().toISOString(),
    };

    const { error: updateError } = await db
      .from("stores")
      .update({
        settings: nextSettings,
        enabled_modules: nextEnabledCols,
      })
      .eq("id", storeId);

    if (updateError) throw updateError;
    await import("@/lib/server-access").then((m) => m.clearIdentityCache?.()).catch(() => undefined);

    const addonDef = COMMERCIAL_MODULE_CATALOG[moduleId];
    const exempt = isStorePlanExempt(store);
    const resolved = resolveStoreWorkspaceCapabilities(store);
    const includedInCurrent =
      STORE_PLANS[resolved.tier].includedModules.includes(moduleId) ||
      resolved.verticalPlan.includedModules.includes(moduleId);

    if (active && !exempt && !includedInCurrent && addonDef.monthlyPriceCents > 0) {
      await db.from("platform_invoices").insert(
        buildImmediatePlanInvoiceRow(
          storeId,
          addonDef.monthlyPriceCents,
          `Add-on Avulso: ${addonDef.name}`
        )
      );
    }

    return {
      success: true,
      moduleId,
      active,
      activeModules: nextModules,
    };
  });

export const updateStorePlanTier = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      planTier: z.enum([
        "free",
        "basic",
        "ultra_basic",
        "starter",
        "professional",
        "enterprise",
        "master_full",
      ]),
    })
  )
  .handler(async ({ data: { storeId, planTier } }) => {
    await requirePlatformAdmin();

    const db = getServerClient();
    const { data: store } = await db
      .from("stores")
      .select(STORE_GOVERNANCE_SELECT)
      .eq("id", storeId)
      .single();

    if (!store) throw new Error("Loja não encontrada.");

    const planDef = STORE_PLANS[planTier];
    const isMasterGrant = Boolean(planDef.isLicenseGrant);
    const exempt = isMasterGrant || isStorePlanExempt(store);
    const subscriptionTier = planTier === "professional" ? "pro" : planTier;
    const currentSettings = (store.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
    const existingAddons = Array.isArray(currentSettings.active_modules) ? currentSettings.active_modules : [];
    const brandOrigin = (currentSettings.brand_origin as string | undefined) || "waesy";
    const mergedModules = Array.from(
      new Set([
        ...planDef.includedModules,
        ...getTierModules(subscriptionTier, brandOrigin),
        ...existingAddons,
      ]),
    );
    const nextSettings = {
      ...currentSettings,
      plan_tier: planTier,
      subscription_tier: subscriptionTier,
      enabled_modules: mergedModules,
      subscription_status: exempt ? "exempt" : "active",
      trial_ends_at: null,
      trial_expired_at: null,
      grace_ends_at: null,
      blocked_due_to_debt: false,
      blocked_at: null,
      debt_block_type: null,
      debt_block_reason: null,
      master_license: isMasterGrant ? true : Boolean(currentSettings.master_license),
      all_modules_enabled: isMasterGrant ? true : Boolean(currentSettings.all_modules_enabled),
      updated_at: new Date().toISOString(),
    };

    const { error } = await db
      .from("stores")
      .update({
        plan_tier: planTier,
        subscription_tier: subscriptionTier,
        subscription_status: exempt ? "exempt" : "active",
        trial_ends_at: null,
        is_active: true,
        enabled_modules: mergedModules,
        settings: nextSettings,
      })
      .eq("id", storeId);

    if (error) throw error;
    await import("@/lib/server-access").then((m) => m.clearIdentityCache?.()).catch(() => undefined);

    if (!exempt && planDef.monthlyPriceCents > 0) {
      await db.from("platform_invoices").insert(
        buildImmediatePlanInvoiceRow(
          storeId,
          planDef.monthlyPriceCents,
          `Assinatura Plano ${planDef.name} (Mensal)`
        )
      );
    }

    return { success: true, storeId, planTier };
  });

export const updateStoreVerticalSubscription = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      verticalSku: VERTICAL_SKU_ENUM,
      primaryNicheId: z.string().optional(),
      enabledNiches: z.array(z.string()).optional(),
      billingCycle: z.enum(["monthly", "annual"]).optional().default("monthly"),
      subscriptionStatus: z.enum(["trialing", "active", "past_due", "cancelled", "exempt"]).optional(),
    })
  )
  .handler(async ({ data }) => {
    await requirePlatformAdmin();

    const db = getServerClient();
    const { data: store, error: fetchError } = await db
      .from("stores")
      .select(STORE_GOVERNANCE_SELECT)
      .eq("id", data.storeId)
      .single();

    if (fetchError || !store) throw new Error("Loja não encontrada.");

    const skuDef = VERTICAL_PLAN_CATALOG[data.verticalSku as VerticalPlanSkuId];
    if (!skuDef) throw new Error("SKU vertical inválido.");

    const exempt = isStorePlanExempt(store);
    const resolvedPrimaryNiche = resolveUnifiedNicheId(
      data.primaryNicheId || store.primary_niche_id || skuDef.nicheIds[0] || store
    );
    const resolvedNiches = Array.from(
      new Set([
        resolvedPrimaryNiche,
        ...(Array.isArray(data.enabledNiches)
          ? data.enabledNiches.map((n) => resolveUnifiedNicheId(n))
          : skuDef.nicheIds),
      ])
    );

    const nextStatus = exempt
      ? "exempt"
      : data.subscriptionStatus || (store.subscription_status === "trialing" ? "active" : store.subscription_status || "active");

    const currentSettings = (store.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
    const existingAddons = Array.isArray(currentSettings.active_modules) ? currentSettings.active_modules : [];
    const mergedModules = Array.from(new Set([...skuDef.includedModules, ...skuDef.includedCapabilities, ...existingAddons]));

    const clearTrialAndBlock = nextStatus === "active" || nextStatus === "exempt";
    const nextSettings = {
      ...currentSettings,
      plan_tier: skuDef.baseTier,
      vertical_sku: skuDef.sku,
      primary_niche_id: resolvedPrimaryNiche,
      segment: resolvedPrimaryNiche,
      niche: resolvedPrimaryNiche,
      type: resolvedPrimaryNiche,
      subscription_status: nextStatus,
      ...(clearTrialAndBlock
        ? {
            trial_ends_at: null,
            trial_expired_at: null,
            grace_ends_at: null,
            blocked_due_to_debt: false,
            blocked_at: null,
            debt_block_type: null,
            debt_block_reason: null,
          }
        : {}),
      billing_cycle: data.billingCycle,
      updated_at: new Date().toISOString(),
    };

    const { error: updateErr } = await db
      .from("stores")
      .update({
        vertical_sku: skuDef.sku,
        primary_niche_id: resolvedPrimaryNiche,
        enabled_niches: resolvedNiches,
        plan_tier: skuDef.baseTier,
        subscription_tier: skuDef.isStandalone ? "vertical_standalone" : "enterprise",
        subscription_status: nextStatus,
        ...(clearTrialAndBlock ? { trial_ends_at: null, is_active: true } : {}),
        billing_cycle: data.billingCycle,
        enabled_modules: mergedModules,
        settings: nextSettings,
      })
      .eq("id", data.storeId);

    if (updateErr) throw new Error("Erro ao ativar plano vertical: " + updateErr.message);
    await import("@/lib/server-access").then((m) => m.clearIdentityCache?.()).catch(() => undefined);

    const priceCents = data.billingCycle === "annual" ? skuDef.annualPriceCents : skuDef.monthlyPriceCents;
    if (!exempt && nextStatus === "active" && priceCents > 0) {
      await db.from("platform_invoices").insert(
        buildImmediatePlanInvoiceRow(
          data.storeId,
          priceCents,
          `Sistema Vertical ${skuDef.name} (${data.billingCycle === "annual" ? "Anual" : "Mensal"})`
        )
      );
    }

    return {
      success: true,
      storeId: data.storeId,
      verticalSku: skuDef.sku,
      primaryNicheId: resolvedPrimaryNiche,
      enabledNiches: resolvedNiches,
      subscriptionStatus: nextStatus,
    };
  });

export const requestStorePlanCheckout = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      targetType: z.enum(["tier", "vertical", "addon"]),
      targetId: z.string().min(2),
      billingCycle: z.enum(["monthly", "annual"]).default("monthly"),
      paymentMethod: z.enum(["pix", "credit_card", "boleto"]).default("pix"),
      cardToken: z.string().optional().nullable(),
      installments: z.number().int().min(1).max(12).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"], data.storeId);

    const db = getServerClient();
    const { data: store, error: storeErr } = await db
      .from("stores")
      .select("id, name, email, cnpj, settings, vertical_sku, plan_tier, is_platform_root")
      .eq("id", data.storeId)
      .single();

    if (storeErr || !store) {
      throw new Error("Loja não encontrada.");
    }

    let intent: PlanUpgradeIntent;
    let amountCents = 0;
    let description = "";

    if (data.targetType === "tier") {
      const tier = data.targetId as StorePlanTier;
      if (tier === "free") {
        const currentSettings =
          store.settings && typeof store.settings === "object"
            ? (store.settings as Record<string, any>)
            : {};
        // Não permite escapar de faturas vencidas já emitidas via downgrade
        const { data: overdueRows } = await db
          .from("platform_invoices")
          .select("id")
          .eq("store_id", data.storeId)
          .in("status", ["pending", "overdue"])
          .lt("due_date", new Date().toISOString())
          .limit(1);
        if (overdueRows && overdueRows.length > 0) {
          throw new Error(
            "Existem faturas vencidas em aberto nesta loja. Regularize as pendências antes de migrar para o plano Gratuito.",
          );
        }

        const nowIso = new Date().toISOString();
        const { error: freeErr } = await db
          .from("stores")
          .update({
            plan_tier: "free",
            subscription_tier: "free",
            subscription_status: "active",
            trial_ends_at: null,
            vertical_sku: null,
            enabled_modules: [],
            is_active: true,
            settings: {
              ...currentSettings,
              plan_tier: "free",
              subscription_tier: "free",
              subscription_status: "active",
              trial_ends_at: null,
              trial_expired_at: null,
              grace_ends_at: null,
              vertical_sku: null,
              active_modules: [],
              enabled_modules: [],
              pending_plan_upgrade: null,
              blocked_due_to_debt: false,
              blocked_at: null,
              debt_block_type: null,
              debt_block_reason: null,
              updated_at: nowIso,
            },
          })
          .eq("id", data.storeId);

        if (freeErr) {
          throw new Error("Erro ao migrar para o plano Gratuito: " + freeErr.message);
        }

        await db
          .from("platform_invoices")
          .update({ status: "cancelled" })
          .eq("store_id", data.storeId)
          .eq("status", "pending");

        await import("@/lib/server-access").then((m) => m.clearIdentityCache?.()).catch(() => undefined);

        return {
          success: true,
          invoiceId: null,
          status: "paid" as const,
          amountCents: 0,
          description: "Plano Gratuito ativado",
          pixQrCodeBase64: null,
          pixCopyPaste: null,
          pixKey: null,
          beneficiaryName: null,
          gatewayMessage: "Sua empresa foi migrada para o plano Gratuito com acesso aos recursos básicos.",
        };
      }

      if (!(tier in STORE_PLANS) || STORE_PLANS[tier]?.adminOnly) {
        throw new Error("Plano selecionado inválido para checkout.");
      }
      intent = { kind: "tier", targetTier: tier, billingCycle: data.billingCycle };
      amountCents = calculateStorePlanChargeCents(tier, data.billingCycle);
      description = `Assinatura Plano ${STORE_PLANS[tier].name} (${data.billingCycle === "annual" ? "Anual" : "Mensal"})`;
    } else if (data.targetType === "vertical") {
      const sku = data.targetId as VerticalPlanSkuId;
      if (!(sku in VERTICAL_PLAN_CATALOG)) {
        throw new Error("Sistema vertical inválido para checkout.");
      }
      intent = { kind: "vertical", verticalSku: sku, billingCycle: data.billingCycle };
      amountCents = calculateVerticalPlanChargeCents(sku, data.billingCycle);
      description = `Sistema Vertical ${VERTICAL_PLAN_CATALOG[sku].name} (${data.billingCycle === "annual" ? "Anual" : "Mensal"})`;
    } else {
      const moduleId = data.targetId as CommercialModuleId;
      if (!(moduleId in COMMERCIAL_MODULE_CATALOG)) {
        throw new Error("Módulo adicional inválido.");
      }
      intent = { kind: "addon", moduleId, billingCycle: data.billingCycle };
      const modDef = COMMERCIAL_MODULE_CATALOG[moduleId];
      amountCents =
        data.billingCycle === "annual"
          ? Math.round(modDef.monthlyPriceCents * 12 * 0.85)
          : modDef.monthlyPriceCents;
      description = `Add-on ${modDef.name} (${data.billingCycle === "annual" ? "Anual" : "Mensal"})`;
    }

    if (amountCents <= 0) {
      throw new Error("Este item não requer cobrança.");
    }

    const upgradeNotes = buildPlanUpgradeNotes(intent);
    const currentSettings =
      store.settings && typeof store.settings === "object"
        ? (store.settings as Record<string, any>)
        : {};

    // Idempotência: reaproveita fatura em aberto com a mesma intenção de upgrade
    const { data: openInvoices } = await db
      .from("platform_invoices")
      .select("id, amount_cents, status, notes")
      .eq("store_id", data.storeId)
      .in("status", ["pending", "overdue"])
      .order("created_at", { ascending: false })
      .limit(10);

    let invoiceId: string | null =
      (openInvoices || []).find((inv: any) => inv.notes === upgradeNotes)?.id || null;

    if (!invoiceId) {
      const start = new Date();
      const end = new Date(start);
      end.setMonth(end.getMonth() + (data.billingCycle === "annual" ? 12 : 1));
      const row = buildPlatformInvoiceInsertRow({
        storeId: data.storeId,
        periodStart: start.toISOString().slice(0, 10),
        periodEnd: end.toISOString().slice(0, 10),
        platformFeeCents: amountCents,
        description,
        notes: upgradeNotes,
      });
      const { data: inserted, error: invErr } = await db
        .from("platform_invoices")
        .insert(row)
        .select("id")
        .single();
      if (invErr || !inserted?.id) {
        throw new Error("Falha ao registrar fatura de contratação.");
      }
      invoiceId = inserted.id;
    }

    const nextPending = {
      ...(intent.kind === "tier" ? { target_tier: intent.targetTier } : {}),
      ...(intent.kind === "vertical" ? { vertical_sku: intent.verticalSku } : {}),
      ...(intent.kind === "addon" ? { module_id: intent.moduleId } : {}),
      billing_cycle: data.billingCycle,
      amount_cents: amountCents,
      invoice_id: invoiceId,
      requested_at: new Date().toISOString(),
    };

    await db
      .from("stores")
      .update({
        settings: {
          ...currentSettings,
          pending_plan_upgrade: nextPending,
        },
      })
      .eq("id", data.storeId);

    const payerEmail = (store.email || identity.email || "").trim();
    if (payerEmail && invoiceId) {
      try {
        const { createGatewayPayment } = await import("./payment-gateway.server");
        const gw = await createGatewayPayment({
          orderId: invoiceId,
          amountCents,
          method: data.paymentMethod,
          idempotencyKey: `plan_checkout_${invoiceId}_${data.paymentMethod}_${new Date().toISOString().slice(0, 10)}`,
          payer: {
            name: store.name || "Empresa Waesy",
            email: payerEmail,
            cpf: store.cnpj || undefined,
          },
          cardToken: data.cardToken || undefined,
          installments: data.installments,
          context: "invoice",
        });

        if (gw.status === "paid") {
          await db
            .from("platform_invoices")
            .update({
              status: "paid",
              paid_at: new Date().toISOString(),
              notes: `${upgradeNotes} | Pago via ${gw.provider} (${gw.providerRef})`,
            })
            .eq("id", invoiceId);

          await activateStorePlanFromInvoice(db, {
            invoiceId,
            storeId: data.storeId,
            notes: upgradeNotes,
            actorId: identity.id,
            actorRole: "merchant",
          });
        }

        return {
          success: true,
          invoiceId,
          status: gw.status,
          amountCents,
          description,
          pixQrCodeBase64: gw.pix?.qrCodeBase64 || null,
          pixCopyPaste: gw.pix?.qrCode || null,
          pixKey: process.env.PLATFORM_PIX_KEY?.trim() || null,
          beneficiaryName: process.env.PLATFORM_PIX_BENEFICIARY_NAME?.trim() || null,
          gatewayMessage:
            gw.status === "paid"
              ? "Pagamento confirmado! Plano e módulos ativados imediatamente."
              : "Cobrança gerada. Conclua o pagamento para liberar os recursos.",
        };
      } catch (gwErr: any) {
        const pixKey = process.env.PLATFORM_PIX_KEY?.trim() || null;
        const beneficiaryName = process.env.PLATFORM_PIX_BENEFICIARY_NAME?.trim() || null;
        return {
          success: true,
          invoiceId,
          status: "pending" as const,
          amountCents,
          description,
          pixQrCodeBase64: null,
          pixCopyPaste: null,
          pixKey,
          beneficiaryName,
          gatewayMessage: pixKey
            ? "Fatura gerada. Pague via chave Pix oficial abaixo e envie o comprovante na Central de Faturas."
            : gwErr?.message || "Fatura registrada. Conclua o pagamento na Central de Faturas para ativação.",
        };
      }
    }

    return {
      success: true,
      invoiceId,
      status: "pending" as const,
      amountCents,
      description,
      pixQrCodeBase64: null,
      pixCopyPaste: null,
      pixKey: process.env.PLATFORM_PIX_KEY?.trim() || null,
      beneficiaryName: process.env.PLATFORM_PIX_BENEFICIARY_NAME?.trim() || null,
      gatewayMessage: "Fatura registrada. Conclua o pagamento na Central de Faturas.",
    };
  });

export const cancelPendingPlanUpgrade = createServerFn({ method: "POST" })
  .validator(z.object({ storeId: z.string().uuid() }))
  .handler(async ({ data: { storeId } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin"], storeId);

    const db = getServerClient();
    const { data: store } = await db
      .from("stores")
      .select("id, settings")
      .eq("id", storeId)
      .single();

    if (!store) throw new Error("Loja não encontrada.");
    const currentSettings =
      store.settings && typeof store.settings === "object"
        ? (store.settings as Record<string, any>)
        : {};
    const pendingInvoiceId = currentSettings.pending_plan_upgrade?.invoice_id;

    await db
      .from("stores")
      .update({
        settings: {
          ...currentSettings,
          pending_plan_upgrade: null,
          updated_at: new Date().toISOString(),
        },
      })
      .eq("id", storeId);

    if (pendingInvoiceId) {
      await db
        .from("platform_invoices")
        .update({ status: "cancelled" })
        .eq("id", pendingInvoiceId)
        .eq("store_id", storeId)
        .eq("status", "pending");
    }

    return { success: true };
  });
