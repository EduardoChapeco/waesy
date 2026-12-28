import {
  COMMERCIAL_MODULE_CATALOG,
  STORE_PLANS,
  VERTICAL_PLAN_CATALOG,
  type CommercialModuleId,
  type StorePlanTier,
  type VerticalPlanSkuId,
} from "@/lib/architecture/module-plan-governance";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";

export type PlanUpgradeIntent =
  | { kind: "tier"; targetTier: StorePlanTier; billingCycle: "monthly" | "annual" }
  | { kind: "vertical"; verticalSku: VerticalPlanSkuId; billingCycle: "monthly" | "annual" }
  | { kind: "addon"; moduleId: CommercialModuleId; billingCycle: "monthly" | "annual" };

export function parsePlanUpgradeIntentFromInvoice(
  notes: string | null | undefined,
  pendingUpgrade?: Record<string, any> | null,
  invoiceId?: string | null,
): PlanUpgradeIntent | null {
  const rawNotes = String(notes || "");

  const cycleMatch = rawNotes.match(/billing_cycle:(monthly|annual)/i);
  const parsedCycle: "monthly" | "annual" =
    cycleMatch?.[1]?.toLowerCase() === "annual" ? "annual" : "monthly";

  const tierMatch = rawNotes.match(/upgrade_target_tier:(basic|ultra_basic|starter|professional|pro|enterprise)/i);
  if (tierMatch?.[1]) {
    const rawTier = tierMatch[1].toLowerCase();
    const targetTier: StorePlanTier = rawTier === "pro" ? "professional" : (rawTier as StorePlanTier);
    if (targetTier !== "free" && targetTier in STORE_PLANS) {
      return { kind: "tier", targetTier, billingCycle: parsedCycle };
    }
  }

  const verticalMatch = rawNotes.match(/upgrade_vertical_sku:([a-z0-9_]+)/i);
  if (verticalMatch?.[1] && verticalMatch[1] in VERTICAL_PLAN_CATALOG) {
    return {
      kind: "vertical",
      verticalSku: verticalMatch[1] as VerticalPlanSkuId,
      billingCycle: parsedCycle,
    };
  }

  const addonMatch = rawNotes.match(/upgrade_module_id:([a-z0-9_]+)/i);
  if (addonMatch?.[1] && addonMatch[1] in COMMERCIAL_MODULE_CATALOG) {
    return {
      kind: "addon",
      moduleId: addonMatch[1] as CommercialModuleId,
      billingCycle: parsedCycle,
    };
  }

  if (pendingUpgrade && typeof pendingUpgrade === "object") {
    const matchesInvoice =
      !pendingUpgrade.invoice_id || !invoiceId || pendingUpgrade.invoice_id === invoiceId;
    if (matchesInvoice) {
      const fallbackCycle: "monthly" | "annual" =
        pendingUpgrade.billing_cycle === "annual" ? "annual" : "monthly";
      if (
        typeof pendingUpgrade.vertical_sku === "string" &&
        pendingUpgrade.vertical_sku in VERTICAL_PLAN_CATALOG
      ) {
        return {
          kind: "vertical",
          verticalSku: pendingUpgrade.vertical_sku as VerticalPlanSkuId,
          billingCycle: fallbackCycle,
        };
      }
      if (
        typeof pendingUpgrade.module_id === "string" &&
        pendingUpgrade.module_id in COMMERCIAL_MODULE_CATALOG
      ) {
        return {
          kind: "addon",
          moduleId: pendingUpgrade.module_id as CommercialModuleId,
          billingCycle: fallbackCycle,
        };
      }
      const rawPendingTier = String(pendingUpgrade.target_tier || "").toLowerCase();
      const pendingTier = rawPendingTier === "pro" ? "professional" : rawPendingTier;
      if (
        pendingTier === "basic" ||
        pendingTier === "ultra_basic" ||
        pendingTier === "starter" ||
        pendingTier === "professional" ||
        pendingTier === "enterprise"
      ) {
        return {
          kind: "tier",
          targetTier: pendingTier as StorePlanTier,
          billingCycle: fallbackCycle,
        };
      }
    }
  }

  return null;
}

export function buildPlanUpgradeNotes(intent: PlanUpgradeIntent): string {
  if (intent.kind === "tier") {
    return `upgrade_target_tier:${intent.targetTier}|billing_cycle:${intent.billingCycle}`;
  }
  if (intent.kind === "vertical") {
    return `upgrade_vertical_sku:${intent.verticalSku}|billing_cycle:${intent.billingCycle}`;
  }
  return `upgrade_module_id:${intent.moduleId}|billing_cycle:${intent.billingCycle}`;
}

export async function activateStorePlanFromInvoice(
  db: any,
  params: {
    invoiceId: string;
    storeId: string;
    notes?: string | null;
    actorId?: string | null;
    actorRole?: string;
  },
): Promise<{ activated: boolean; intent: PlanUpgradeIntent | null }> {
  const { data: store, error: storeErr } = await db
    .from("stores")
    .select(
      "id, name, plan_tier, subscription_tier, subscription_status, billing_cycle, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, settings",
    )
    .eq("id", params.storeId)
    .single();

  if (storeErr || !store) {
    return { activated: false, intent: null };
  }

  const currentSettings =
    store.settings && typeof store.settings === "object"
      ? (store.settings as Record<string, any>)
      : {};
  const intent = parsePlanUpgradeIntentFromInvoice(
    params.notes,
    currentSettings.pending_plan_upgrade || null,
    params.invoiceId,
  );

  if (!intent) {
    return { activated: false, intent: null };
  }

  const nowIso = new Date().toISOString();
  const existingActiveModules: string[] = Array.isArray(currentSettings.active_modules)
    ? [...currentSettings.active_modules]
    : [];
  const existingEnabledModules: string[] = Array.isArray(store.enabled_modules)
    ? [...store.enabled_modules]
    : [];

  let updatePayload: Record<string, any> = {};

  if (intent.kind === "tier") {
    const planDef = STORE_PLANS[intent.targetTier];
    const mergedModules = Array.from(
      new Set([...existingActiveModules, ...planDef.includedModules]),
    );
    const mergedEnabled = Array.from(
      new Set([...existingEnabledModules, ...planDef.includedModules]),
    );
    const nextVerticalSku =
      intent.targetTier === "enterprise" ? "waesy_bundle_pro" : store.vertical_sku || null;

    updatePayload = {
      plan_tier: intent.targetTier,
      subscription_tier: intent.targetTier === "professional" ? "pro" : intent.targetTier,
      subscription_status: "active",
      billing_cycle: intent.billingCycle,
      vertical_sku: nextVerticalSku,
      enabled_modules: mergedEnabled,
      settings: {
        ...currentSettings,
        plan_tier: intent.targetTier,
        subscription_tier: intent.targetTier === "professional" ? "pro" : intent.targetTier,
        subscription_status: "active",
        billing_cycle: intent.billingCycle,
        vertical_sku: nextVerticalSku,
        active_modules: mergedModules,
        enabled_modules: mergedEnabled,
        pending_plan_upgrade: null,
        updated_at: nowIso,
      },
    };
  } else if (intent.kind === "vertical") {
    const skuDef = VERTICAL_PLAN_CATALOG[intent.verticalSku];
    const resolvedPrimaryNiche = resolveUnifiedNicheId(
      store.primary_niche_id || skuDef.nicheIds[0] || store,
    );
    const existingNiches = Array.isArray(store.enabled_niches) ? store.enabled_niches : [];
    const resolvedNiches = Array.from(
      new Set([resolvedPrimaryNiche, ...existingNiches.map((n: string) => resolveUnifiedNicheId(n)), ...skuDef.nicheIds]),
    );
    const mergedActive = Array.from(new Set([...existingActiveModules, ...skuDef.includedModules]));
    const mergedEnabled = Array.from(
      new Set([...existingEnabledModules, ...skuDef.includedModules, ...skuDef.includedCapabilities]),
    );

    updatePayload = {
      vertical_sku: skuDef.sku,
      primary_niche_id: resolvedPrimaryNiche,
      enabled_niches: resolvedNiches,
      plan_tier: skuDef.baseTier,
      subscription_tier: skuDef.isStandalone ? "vertical_standalone" : "enterprise",
      subscription_status: "active",
      billing_cycle: intent.billingCycle,
      enabled_modules: mergedEnabled,
      settings: {
        ...currentSettings,
        plan_tier: skuDef.baseTier,
        subscription_tier: skuDef.isStandalone ? "vertical_standalone" : "enterprise",
        vertical_sku: skuDef.sku,
        primary_niche_id: resolvedPrimaryNiche,
        subscription_status: "active",
        billing_cycle: intent.billingCycle,
        active_modules: mergedActive,
        enabled_modules: mergedEnabled,
        pending_plan_upgrade: null,
        updated_at: nowIso,
      },
    };
  } else {
    const mergedActive = Array.from(new Set([...existingActiveModules, intent.moduleId]));
    const mergedEnabled = Array.from(new Set([...existingEnabledModules, intent.moduleId]));
    updatePayload = {
      enabled_modules: mergedEnabled,
      settings: {
        ...currentSettings,
        active_modules: mergedActive,
        enabled_modules: mergedEnabled,
        pending_plan_upgrade: null,
        updated_at: nowIso,
      },
    };
  }

  const { error: updateErr } = await db
    .from("stores")
    .update(updatePayload)
    .eq("id", params.storeId);

  if (updateErr) {
    throw new Error("Falha ao ativar plano pós-pagamento: " + updateErr.message);
  }

  try {
    await db.from("forensic_audit_events").insert({
      actor_id: params.actorId || null,
      actor_role: params.actorRole || "system",
      target_entity_type: "store",
      target_entity_id: params.storeId,
      action: "store_plan_activated_from_invoice",
      payload_snapshot: {
        invoice_id: params.invoiceId,
        intent,
        activated_at: nowIso,
      },
    });
  } catch (e) {
    console.warn("[plan-activation] Falha ao registrar auditoria:", e);
  }

  return { activated: true, intent };
}
