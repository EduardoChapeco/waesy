import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { requirePlatformAdmin } from "@/lib/server-access";
import {
  DEFAULT_PLATFORM_BILLING_POLICY,
  type PlatformBillingPolicy,
} from "@/lib/billing/subscription-lifecycle";
import {
  loadPlatformBillingPolicy,
  runBillingLifecycleSweep,
} from "./billing-lifecycle.server";

const BillingPolicySchema = z.object({
  onboardingTrialDays: z.number().int().min(0).max(90),
  trialGraceDays: z.number().int().min(0).max(30),
  invoiceOverdueGraceDays: z.number().int().min(0).max(30),
  autoBlockOnTrialExpired: z.boolean(),
  autoBlockOnInvoiceOverdue: z.boolean(),
  autoExpireInvoices: z.boolean(),
  autoGenerateTrialInvoice: z.boolean(),
  autoGenerateRenewalInvoices: z.boolean(),
  renewalLeadDays: z.number().int().min(1).max(20),
});

export const adminGetPlatformBillingPolicy = createServerFn({ method: "GET" }).handler(
  async (): Promise<PlatformBillingPolicy> => {
    await requirePlatformAdmin();
    const db = getServerClient();
    try {
      const { policy } = await loadPlatformBillingPolicy(db);
      return policy;
    } catch {
      return DEFAULT_PLATFORM_BILLING_POLICY;
    }
  },
);

export const adminUpdatePlatformBillingPolicy = createServerFn({ method: "POST" })
  .validator(BillingPolicySchema)
  .handler(async ({ data }): Promise<{ success: true; policy: PlatformBillingPolicy }> => {
    const admin = await requirePlatformAdmin();
    const db = getServerClient();
    const { rootStoreId, rootSettings } = await loadPlatformBillingPolicy(db);
    if (!rootStoreId) {
      throw new Error("Loja raiz da plataforma (is_platform_root) não encontrada.");
    }

    const nowIso = new Date().toISOString();
    const nextSettings = {
      ...rootSettings,
      onboarding_trial_days: data.onboardingTrialDays,
      billing_policy: {
        ...data,
        updated_at: nowIso,
        updated_by: admin.id,
      },
    };

    const { error } = await db
      .from("stores")
      .update({ settings: nextSettings })
      .eq("id", rootStoreId);

    if (error) {
      throw new Error("Erro ao salvar política de cobrança: " + error.message);
    }

    try {
      await db.from("forensic_audit_events").insert({
        actor_id: admin.id,
        actor_role: "platform_admin",
        target_entity_type: "platform_billing_policy",
        target_entity_id: rootStoreId,
        action: "billing_policy_updated",
        payload_snapshot: data,
      });
    } catch {
      // auditoria não bloqueia atualização
    }

    return { success: true, policy: data };
  });

export const adminRunBillingLifecycleSweep = createServerFn({ method: "POST" })
  .validator(z.object({ dryRun: z.boolean().default(false) }).optional())
  .handler(async ({ data }) => {
    const admin = await requirePlatformAdmin();
    const db = getServerClient();
    return runBillingLifecycleSweep(db, {
      dryRun: Boolean(data?.dryRun),
      actorId: admin.id,
      actorRole: "platform_admin",
    });
  });

export const adminManageStoreTrial = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      action: z.enum(["grant_trial", "extend_trial", "expire_now", "activate_paid", "set_exempt"]),
      days: z.number().int().min(1).max(365).optional(),
      reason: z.string().max(400).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const admin = await requirePlatformAdmin();
    const db = getServerClient();

    const { data: store, error: fetchErr } = await db
      .from("stores")
      .select("id, name, is_platform_root, is_active, subscription_status, trial_ends_at, billing_cycle, settings")
      .eq("id", data.storeId)
      .single();

    if (fetchErr || !store) {
      throw new Error("Loja não encontrada.");
    }
    if (store.is_platform_root && data.action === "expire_now") {
      throw new Error("A loja raiz da plataforma é imune à expiração de trial.");
    }

    const currentSettings =
      store.settings && typeof store.settings === "object"
        ? (store.settings as Record<string, any>)
        : {};
    const now = new Date();
    const nowIso = now.toISOString();
    const DAY_MS = 24 * 60 * 60 * 1000;
    const days = data.days ?? 14;

    let updatePayload: Record<string, any> = {};
    let message = "";

    if (data.action === "grant_trial" || data.action === "extend_trial") {
      const existingMs = store.trial_ends_at ? Date.parse(store.trial_ends_at) : NaN;
      const baseMs =
        data.action === "extend_trial" && Number.isFinite(existingMs) && existingMs > now.getTime()
          ? existingMs
          : now.getTime();
      const nextTrialEndIso = new Date(baseMs + days * DAY_MS).toISOString();
      updatePayload = {
        subscription_status: "trialing",
        trial_ends_at: nextTrialEndIso,
        is_active: true,
        settings: {
          ...currentSettings,
          subscription_status: "trialing",
          trial_ends_at: nextTrialEndIso,
          trial_expired_at: null,
          grace_ends_at: null,
          blocked_due_to_debt: false,
          blocked_at: null,
          debt_block_type: null,
          debt_block_reason: null,
          updated_at: nowIso,
        },
      };
      message = `Trial ${data.action === "extend_trial" ? "estendido" : "concedido"} até ${new Date(nextTrialEndIso).toLocaleDateString("pt-BR")}.`;
    } else if (data.action === "expire_now") {
      const expiredIso = new Date(now.getTime() - 1000).toISOString();
      const reason =
        data.reason?.trim() || "Período de teste encerrado manualmente pelo Admin Master.";
      updatePayload = {
        subscription_status: "past_due",
        trial_ends_at: expiredIso,
        settings: {
          ...currentSettings,
          subscription_status: "past_due",
          trial_ends_at: expiredIso,
          trial_expired_at: nowIso,
          grace_ends_at: null,
          blocked_due_to_debt: true,
          blocked_at: nowIso,
          debt_block_type: "trial_expired",
          debt_block_reason: reason,
          updated_at: nowIso,
        },
      };
      message = "Trial encerrado e acesso operacional bloqueado.";
    } else if (data.action === "activate_paid") {
      const nextPeriodEnd = new Date(now);
      nextPeriodEnd.setMonth(nextPeriodEnd.getMonth() + (store.billing_cycle === "annual" ? 12 : 1));
      updatePayload = {
        subscription_status: "active",
        trial_ends_at: null,
        is_active: true,
        settings: {
          ...currentSettings,
          subscription_status: "active",
          trial_ends_at: null,
          trial_expired_at: null,
          grace_ends_at: null,
          current_period_end: nextPeriodEnd.toISOString(),
          blocked_due_to_debt: false,
          blocked_at: null,
          debt_block_type: null,
          debt_block_reason: null,
          updated_at: nowIso,
        },
      };
      message = "Assinatura ativada e bloqueios removidos.";
    } else {
      updatePayload = {
        subscription_status: "exempt",
        trial_ends_at: null,
        is_active: true,
        settings: {
          ...currentSettings,
          subscription_status: "exempt",
          trial_ends_at: null,
          trial_expired_at: null,
          grace_ends_at: null,
          blocked_due_to_debt: false,
          blocked_at: null,
          debt_block_type: null,
          debt_block_reason: null,
          updated_at: nowIso,
        },
      };
      message = "Loja marcada como isenta de cobrança.";
    }

    const { error: updErr } = await db
      .from("stores")
      .update(updatePayload)
      .eq("id", data.storeId);

    if (updErr) {
      throw new Error("Erro ao atualizar assinatura da loja: " + updErr.message);
    }

    await import("@/lib/server-access").then((m) => m.clearIdentityCache?.()).catch(() => undefined);

    try {
      await db.from("forensic_audit_events").insert({
        actor_id: admin.id,
        actor_role: "platform_admin",
        target_entity_type: "store",
        target_entity_id: data.storeId,
        action: `admin_store_trial_${data.action}`,
        payload_snapshot: { days, reason: data.reason || null, message },
      });
    } catch {
      // auditoria não bloqueia ação principal
    }

    return { success: true, message, subscriptionStatus: updatePayload.subscription_status };
  });
