/**
 * @fileoverview Motor Server-Side de Ciclo de Vida de Cobrança, Trial, Expirações e Bloqueios
 *
 * Responsabilidades:
 * 1. Carregar política global de cobrança (`stores(is_platform_root).settings.billing_policy`).
 * 2. Marcar faturas `platform_invoices` pendentes vencidas como `overdue`.
 * 3. Detectar e transicionar trials expirados (`trialing` + `trial_ends_at <= now`):
 *    - Se dentro da carência (`trialGraceDays > 0`): registra `grace_ends_at` e notifica.
 *    - Se fora da carência: transiciona para `past_due`, marca `blocked_due_to_debt` se `autoBlockOnTrialExpired`,
 *      emite fatura de conversão idempotente se `autoGenerateTrialInvoice`, registra auditoria e notifica.
 * 4. Aplicar bloqueio automático por inadimplência para faturas vencidas acima de `invoiceOverdueGraceDays`.
 * 5. Emitir faturas de renovação mensais/anuais idempotentes para lojas ativas próximas do próximo ciclo.
 */

import {
  DEFAULT_PLATFORM_BILLING_POLICY,
  evaluateStoreSubscriptionAccess,
  isSubjectExemptFromSubscription,
  resolvePlatformBillingPolicy,
  type PlatformBillingPolicy,
} from "@/lib/billing/subscription-lifecycle";
import {
  calculateStoreMonthlyPlanTotalCents,
  STORE_PLANS,
  VERTICAL_PLAN_CATALOG,
  type StorePlanTier,
  type VerticalPlanSkuId,
} from "@/lib/architecture/module-plan-governance";
import { buildPlatformInvoiceInsertRow } from "./billing.functions";
import { buildPlanUpgradeNotes, type PlanUpgradeIntent } from "./plan-activation.server";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface BillingSweepSummary {
  executedAt: string;
  dryRun: boolean;
  policy: PlatformBillingPolicy;
  invoicesMarkedOverdue: number;
  trialsMovedToGrace: number;
  trialsExpired: number;
  trialInvoicesCreated: number;
  storesBlockedForDebt: number;
  renewalInvoicesCreated: number;
  notificationsSent: number;
  details: Array<{
    storeId: string;
    storeName: string;
    action: string;
    detail: string;
  }>;
  errors: string[];
}

export async function loadPlatformBillingPolicy(db: any): Promise<{
  rootStoreId: string | null;
  rootSettings: Record<string, any>;
  policy: PlatformBillingPolicy;
}> {
  const { data: rootStore } = await db
    .from("stores")
    .select("id, settings")
    .eq("is_platform_root", true)
    .maybeSingle();

  const rootSettings =
    rootStore?.settings && typeof rootStore.settings === "object"
      ? (rootStore.settings as Record<string, any>)
      : {};

  return {
    rootStoreId: rootStore?.id || null,
    rootSettings,
    policy: resolvePlatformBillingPolicy(rootSettings),
  };
}

async function notifyStoreOwners(
  db: any,
  storeId: string,
  title: string,
  message: string,
  linkUrl: string,
): Promise<number> {
  try {
    const { data: owners } = await db
      .from("workspace_members")
      .select("user_id, profile_id")
      .eq("store_id", storeId)
      .in("role", ["owner", "admin"])
      .eq("is_active", true);

    const uniqueUserIds = Array.from(
      new Set(
        (owners || [])
          .map((m: any) => m.user_id || m.profile_id)
          .filter((v: unknown): v is string => typeof v === "string" && v.length > 0),
      ),
    );
    if (uniqueUserIds.length === 0) return 0;

    const rows = uniqueUserIds.map((userId) => ({
      user_id: userId,
      store_id: storeId,
      type: "billing",
      title,
      message,
      link_url: linkUrl,
    }));

    const { error } = await db.from("notifications").insert(rows);
    if (error) return 0;
    return rows.length;
  } catch {
    return 0;
  }
}

async function logAuditEvent(
  db: any,
  actorId: string | null,
  actorRole: string,
  storeId: string,
  action: string,
  payloadSnapshot: Record<string, any>,
) {
  try {
    await db.from("forensic_audit_events").insert({
      actor_id: actorId,
      actor_role: actorRole,
      target_entity_type: "store",
      target_entity_id: storeId,
      action,
      payload_snapshot: payloadSnapshot,
    });
  } catch (err) {
    console.warn(`[billing-lifecycle] Falha ao gravar auditoria ${action}:`, err);
  }
}

function buildConversionIntent(store: any): {
  intent: PlanUpgradeIntent;
  amountCents: number;
  description: string;
} | null {
  const billingCycle: "monthly" | "annual" =
    store.billing_cycle === "annual" ? "annual" : "monthly";
  const rawSku = String(store.vertical_sku || store.settings?.vertical_sku || "").trim();
  const skuDef =
    rawSku && rawSku in VERTICAL_PLAN_CATALOG
      ? VERTICAL_PLAN_CATALOG[rawSku as VerticalPlanSkuId]
      : null;

  if (skuDef && skuDef.monthlyPriceCents > 0) {
    const amountCents =
      billingCycle === "annual"
        ? skuDef.annualPriceCents || Math.round(skuDef.monthlyPriceCents * 12 * 0.8)
        : skuDef.monthlyPriceCents;
    return {
      intent: { kind: "vertical", verticalSku: skuDef.sku, billingCycle },
      amountCents,
      description: `Assinatura ${skuDef.name} (${billingCycle === "annual" ? "Anual" : "Mensal"})`,
    };
  }

  const rawTier = String(
    store.plan_tier || store.settings?.plan_tier || store.subscription_tier || "free",
  )
    .trim()
    .toLowerCase();
  const normalizedTier = (rawTier === "pro" ? "professional" : rawTier) as StorePlanTier;
  const planDef = STORE_PLANS[normalizedTier];
  if (!planDef || planDef.monthlyPriceCents <= 0 || planDef.isLicenseGrant) {
    return null;
  }

  const totalCents = calculateStoreMonthlyPlanTotalCents(store);
  const amountCents =
    billingCycle === "annual"
      ? planDef.annualMonthlyPriceCents * 12
      : Math.max(totalCents, planDef.monthlyPriceCents);

  return {
    intent: { kind: "tier", targetTier: planDef.tier, billingCycle },
    amountCents,
    description: `Assinatura Plano ${planDef.name} (${billingCycle === "annual" ? "Anual" : "Mensal"})`,
  };
}

export async function runBillingLifecycleSweep(
  db: any,
  opts?: {
    dryRun?: boolean;
    now?: Date;
    actorId?: string | null;
    actorRole?: string;
    policyOverride?: Partial<PlatformBillingPolicy>;
  },
): Promise<BillingSweepSummary> {
  const now = opts?.now ?? new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const dryRun = Boolean(opts?.dryRun);
  const actorId = opts?.actorId ?? null;
  const actorRole = opts?.actorRole ?? "billing_cron";

  const { policy: loadedPolicy } = await loadPlatformBillingPolicy(db);
  const policy: PlatformBillingPolicy = {
    ...DEFAULT_PLATFORM_BILLING_POLICY,
    ...loadedPolicy,
    ...(opts?.policyOverride || {}),
  };

  const summary: BillingSweepSummary = {
    executedAt: nowIso,
    dryRun,
    policy,
    invoicesMarkedOverdue: 0,
    trialsMovedToGrace: 0,
    trialsExpired: 0,
    trialInvoicesCreated: 0,
    storesBlockedForDebt: 0,
    renewalInvoicesCreated: 0,
    notificationsSent: 0,
    details: [],
    errors: [],
  };

  // ── 1. Atualizar faturas pendentes vencidas para "overdue" ──
  if (policy.autoExpireInvoices) {
    try {
      const { data: overdueCandidates, error: invErr } = await db
        .from("platform_invoices")
        .select("id, store_id, due_date, status")
        .eq("status", "pending")
        .not("due_date", "is", null)
        .lt("due_date", nowIso);

      if (invErr) {
        summary.errors.push(`Erro ao buscar faturas vencidas: ${invErr.message}`);
      } else if (overdueCandidates && overdueCandidates.length > 0) {
        summary.invoicesMarkedOverdue = overdueCandidates.length;
        if (!dryRun) {
          const ids = overdueCandidates.map((i: any) => i.id);
          const { error: updErr } = await db
            .from("platform_invoices")
            .update({ status: "overdue" })
            .in("id", ids);
          if (updErr) {
            summary.errors.push(`Erro ao marcar faturas como overdue: ${updErr.message}`);
          }
        }
      }
    } catch (err: any) {
      summary.errors.push(`Exceção ao expirar faturas: ${err?.message || String(err)}`);
    }
  }

  // ── 2. Carregar lojas e faturas em aberto para avaliação consolidada ──
  const [storesRes, openInvoicesRes] = await Promise.all([
    db
      .from("stores")
      .select(
        "id, name, slug, is_active, is_platform_root, plan_tier, subscription_tier, subscription_status, trial_ends_at, billing_cycle, vertical_sku, enabled_modules, settings, created_at",
      ),
    db
      .from("platform_invoices")
      .select("id, store_id, amount_cents, status, due_date, notes, description, created_at")
      .in("status", ["pending", "overdue"]),
  ]);

  if (storesRes.error) {
    summary.errors.push(`Erro ao carregar lojas: ${storesRes.error.message}`);
    return summary;
  }

  const stores = (storesRes.data || []) as any[];
  const openInvoices = (openInvoicesRes.data || []) as any[];
  const openInvoicesByStore = new Map<string, any[]>();
  for (const inv of openInvoices) {
    if (!inv.store_id) continue;
    const list = openInvoicesByStore.get(inv.store_id) || [];
    list.push(inv);
    openInvoicesByStore.set(inv.store_id, list);
  }

  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;

  for (const store of stores) {
    try {
      if (isSubjectExemptFromSubscription(store)) continue;

      const settings =
        store.settings && typeof store.settings === "object"
          ? (store.settings as Record<string, any>)
          : {};
      const storeOpenInvoices = openInvoicesByStore.get(store.id) || [];
      const overdueInvoices = storeOpenInvoices.filter((inv) => {
        if (inv.status === "overdue") return true;
        if (!inv.due_date) return false;
        const dueMs = Date.parse(inv.due_date);
        return Number.isFinite(dueMs) && dueMs < nowMs;
      });
      const maxOverdueDays = overdueInvoices.reduce((max, inv) => {
        const dueMs = Date.parse(inv.due_date || "");
        if (!Number.isFinite(dueMs)) return max;
        const days = Math.max(1, Math.floor((nowMs - dueMs) / DAY_MS));
        return Math.max(max, days);
      }, 0);

      const rawStatus = String(
        store.subscription_status || settings.subscription_status || "active",
      )
        .trim()
        .toLowerCase();

      // ── 2A. Tratamento de Trials Expirados ──
      if (rawStatus === "trialing" && store.trial_ends_at) {
        const trialEndsMs = Date.parse(store.trial_ends_at);
        if (Number.isFinite(trialEndsMs) && trialEndsMs <= nowMs) {
          const evalResult = evaluateStoreSubscriptionAccess(store, {
            nowMs,
            policy,
          });

          if (evalResult.state === "trial_grace") {
            const graceIso = evalResult.graceEndsAt || new Date(trialEndsMs + policy.trialGraceDays * DAY_MS).toISOString();
            if (settings.grace_ends_at !== graceIso) {
              summary.trialsMovedToGrace += 1;
              summary.details.push({
                storeId: store.id,
                storeName: store.name,
                action: "trial_moved_to_grace",
                detail: `Carência até ${graceIso.slice(0, 10)}`,
              });
              if (!dryRun) {
                await db
                  .from("stores")
                  .update({
                    settings: {
                      ...settings,
                      trial_expired_at: settings.trial_expired_at || nowIso,
                      grace_ends_at: graceIso,
                      last_billing_sweep_at: nowIso,
                    },
                  })
                  .eq("id", store.id);
                await logAuditEvent(db, actorId, actorRole, store.id, "trial_entered_grace_period", {
                  trial_ends_at: store.trial_ends_at,
                  grace_ends_at: graceIso,
                });
                summary.notificationsSent += await notifyStoreOwners(
                  db,
                  store.id,
                  "Período de teste encerrado",
                  `Seu trial terminou em ${store.trial_ends_at.slice(0, 10)}. Regularize até ${graceIso.slice(0, 10)} para evitar bloqueio.`,
                  "/workspace/configuracoes/planos/escolher",
                );
              }
            }
            continue;
          }

          if (evalResult.state === "trial_expired") {
            summary.trialsExpired += 1;
            const blockReason = `Período de teste expirado em ${new Date(trialEndsMs).toLocaleDateString("pt-BR")}. Ative um plano para liberar o Workspace.`;
            summary.details.push({
              storeId: store.id,
              storeName: store.name,
              action: policy.autoBlockOnTrialExpired ? "trial_expired_and_blocked" : "trial_expired_past_due",
              detail: blockReason,
            });

            if (!dryRun) {
              // Emitir fatura de conversão idempotente se habilitado e não houver fatura aberta
              if (policy.autoGenerateTrialInvoice && storeOpenInvoices.length === 0) {
                const conversion = buildConversionIntent(store);
                if (conversion) {
                  const periodStart = nowIso.slice(0, 10);
                  const periodEndDate = new Date(now);
                  periodEndDate.setMonth(
                    periodEndDate.getMonth() + (conversion.intent.billingCycle === "annual" ? 12 : 1),
                  );
                  const notes = `${buildPlanUpgradeNotes(conversion.intent)}|trial_conversion:${currentMonthKey}`;
                  const row = buildPlatformInvoiceInsertRow({
                    storeId: store.id,
                    periodStart,
                    periodEnd: periodEndDate.toISOString().slice(0, 10),
                    platformFeeCents: conversion.amountCents,
                    description: conversion.description,
                    notes,
                  });
                  // Vencimento em 3 dias para conversão de trial
                  const dueDate = new Date(nowMs + 3 * DAY_MS).toISOString();
                  const { error: invInsertErr } = await db
                    .from("platform_invoices")
                    .insert({ ...row, due_date: dueDate });
                  if (!invInsertErr) {
                    summary.trialInvoicesCreated += 1;
                  }
                }
              }

              const nextSettings = {
                ...settings,
                subscription_status: "past_due",
                trial_expired_at: settings.trial_expired_at || nowIso,
                grace_ends_at: null,
                ...(policy.autoBlockOnTrialExpired
                  ? {
                      blocked_due_to_debt: true,
                      blocked_at: nowIso,
                      debt_block_type: "trial_expired",
                      debt_block_reason: blockReason,
                    }
                  : {}),
                last_billing_sweep_at: nowIso,
              };

              await db
                .from("stores")
                .update({
                  subscription_status: "past_due",
                  settings: nextSettings,
                })
                .eq("id", store.id);

              await logAuditEvent(db, actorId, actorRole, store.id, "trial_expired_auto_transition", {
                trial_ends_at: store.trial_ends_at,
                blocked: policy.autoBlockOnTrialExpired,
              });

              summary.notificationsSent += await notifyStoreOwners(
                db,
                store.id,
                "Trial expirado — ative seu plano",
                blockReason,
                "/workspace/configuracoes/planos/escolher",
              );
            }
            continue;
          }
        }
      }

      // ── 2B. Bloqueio automático por faturas vencidas após carência ──
      if (
        policy.autoBlockOnInvoiceOverdue &&
        overdueInvoices.length > 0 &&
        maxOverdueDays > policy.invoiceOverdueGraceDays &&
        !settings.blocked_due_to_debt
      ) {
        const blockReason = `Acesso bloqueado automaticamente por fatura vencida há ${maxOverdueDays} dia(s). Regularize para reativar.`;
        summary.storesBlockedForDebt += 1;
        summary.details.push({
          storeId: store.id,
          storeName: store.name,
          action: "blocked_overdue_invoice",
          detail: blockReason,
        });

        if (!dryRun) {
          await db
            .from("stores")
            .update({
              subscription_status: "past_due",
              settings: {
                ...settings,
                subscription_status: "past_due",
                blocked_due_to_debt: true,
                blocked_at: nowIso,
                debt_block_type: "invoice_overdue",
                debt_block_reason: blockReason,
                last_billing_sweep_at: nowIso,
              },
            })
            .eq("id", store.id);

          await logAuditEvent(db, actorId, actorRole, store.id, "store_auto_blocked_overdue_invoice", {
            overdue_days: maxOverdueDays,
            overdue_invoice_ids: overdueInvoices.map((i: any) => i.id),
          });

          summary.notificationsSent += await notifyStoreOwners(
            db,
            store.id,
            "Conta bloqueada por fatura em atraso",
            blockReason,
            "/workspace/financeiro/faturas",
          );
        }
        continue;
      }

      // ── 2C. Geração idempotente de faturas de renovação para planos pagos ativos ──
      if (
        policy.autoGenerateRenewalInvoices &&
        rawStatus === "active" &&
        storeOpenInvoices.length === 0
      ) {
        const periodEndMs = Date.parse(String(settings.current_period_end || ""));
        const shouldRenewNow =
          Number.isFinite(periodEndMs) &&
          periodEndMs - nowMs <= policy.renewalLeadDays * DAY_MS;

        if (shouldRenewNow) {
          const conversion = buildConversionIntent(store);
          if (conversion) {
            const renewalMarker = `renewal_cycle:${currentMonthKey}`;
            const hasRenewalAlready = openInvoices.some(
              (inv) => inv.store_id === store.id && String(inv.notes || "").includes(renewalMarker),
            );
            if (!hasRenewalAlready) {
              summary.renewalInvoicesCreated += 1;
              summary.details.push({
                storeId: store.id,
                storeName: store.name,
                action: "renewal_invoice_created",
                detail: `${conversion.description} (${currentMonthKey})`,
              });
              if (!dryRun) {
                const start = new Date(periodEndMs);
                const end = new Date(start);
                end.setMonth(
                  end.getMonth() + (conversion.intent.billingCycle === "annual" ? 12 : 1),
                );
                const notes = `${buildPlanUpgradeNotes(conversion.intent)}|${renewalMarker}`;
                const row = buildPlatformInvoiceInsertRow({
                  storeId: store.id,
                  periodStart: start.toISOString().slice(0, 10),
                  periodEnd: end.toISOString().slice(0, 10),
                  platformFeeCents: conversion.amountCents,
                  description: conversion.description,
                  notes,
                });
                await db.from("platform_invoices").insert({
                  ...row,
                  due_date: start.toISOString(),
                });
                summary.notificationsSent += await notifyStoreOwners(
                  db,
                  store.id,
                  "Nova fatura de renovação emitida",
                  `Sua fatura "${conversion.description}" vence em ${start.toLocaleDateString("pt-BR")}.`,
                  "/workspace/financeiro/faturas",
                );
              }
            }
          }
        }
      }
    } catch (storeErr: any) {
      summary.errors.push(`Loja ${store.id}: ${storeErr?.message || String(storeErr)}`);
    }
  }

  return summary;
}
