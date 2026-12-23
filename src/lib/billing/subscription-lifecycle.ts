/**
 * @fileoverview SSOT — Ciclo de Vida de Assinatura, Trial, Carência, Expiração e Bloqueios
 *
 * Módulo puro (sem imports de servidor) consumido de forma idêntica por:
 * - UI (Workspace Layout, Dashboard, Meu Plano, Faturas, Admin Master)
 * - BFF & Guards (auth-guards.server.ts, module-plan-governance.ts, multi-brand-engine.ts)
 * - Motor de varredura automática (billing-lifecycle.server.ts)
 */

export type SubscriptionAccessState =
  | "exempt"
  | "active"
  | "trial_active"
  | "trial_expiring_soon"
  | "trial_grace"
  | "trial_expired"
  | "past_due_grace"
  | "past_due_blocked"
  | "cancelled";

export type SubscriptionBlockType =
  | "trial_expired"
  | "invoice_overdue"
  | "debt_manual"
  | "cancelled"
  | null;

export interface PlatformBillingPolicy {
  /** Dias de trial padrão no onboarding (0 = sem trial automático). */
  onboardingTrialDays: number;
  /** Dias de carência após o término do trial antes do bloqueio total. */
  trialGraceDays: number;
  /** Dias de carência após o vencimento de uma fatura antes do bloqueio automático. */
  invoiceOverdueGraceDays: number;
  /** Bloquear acesso operacional automaticamente quando o trial expirar (após carência). */
  autoBlockOnTrialExpired: boolean;
  /** Bloquear acesso operacional automaticamente por fatura vencida (após carência). */
  autoBlockOnInvoiceOverdue: boolean;
  /** Atualizar faturas pendentes com due_date < now para status "overdue". */
  autoExpireInvoices: boolean;
  /** Gerar fatura inicial automaticamente quando o trial expirar. */
  autoGenerateTrialInvoice: boolean;
  /** Gerar fatura de renovação automaticamente antes do fim do ciclo. */
  autoGenerateRenewalInvoices: boolean;
  /** Antecedência (dias) para geração de fatura de renovação. */
  renewalLeadDays: number;
}

export const DEFAULT_PLATFORM_BILLING_POLICY: PlatformBillingPolicy = {
  onboardingTrialDays: 0,
  trialGraceDays: 0,
  invoiceOverdueGraceDays: 5,
  autoBlockOnTrialExpired: true,
  autoBlockOnInvoiceOverdue: true,
  autoExpireInvoices: true,
  autoGenerateTrialInvoice: true,
  autoGenerateRenewalInvoices: true,
  renewalLeadDays: 5,
};

export interface StoreSubscriptionSubject {
  id?: string | null;
  name?: string | null;
  slug?: string | null;
  is_platform_root?: boolean | null;
  is_active?: boolean | null;
  plan_tier?: string | null;
  subscription_tier?: string | null;
  subscription_status?: string | null;
  trial_ends_at?: string | null;
  billing_cycle?: string | null;
  vertical_sku?: string | null;
  master_license?: boolean | null;
  license_type?: string | null;
  settings?: Record<string, any> | null;
  store?: StoreSubscriptionSubject | null;
}

export interface SubscriptionAccessEvaluation {
  state: SubscriptionAccessState;
  isExempt: boolean;
  isBlocked: boolean;
  isGracePeriod: boolean;
  isTrial: boolean;
  isTrialExpired: boolean;
  blockedDueToDebt: boolean;
  blockType: SubscriptionBlockType;
  label: string;
  badgeVariant: "default" | "secondary" | "outline" | "destructive";
  reason: string | null;
  trialEndsAt: string | null;
  graceEndsAt: string | null;
  daysRemaining: number | null;
  daysExpired: number;
  shouldShowBanner: boolean;
  bannerTone: "warning" | "destructive" | "default";
  bannerTitle: string | null;
  bannerDescription: string | null;
  ctaLabel: string;
  ctaTo: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Rotas sempre acessíveis para evitar lockout do cliente durante regularização. */
export const SUBSCRIPTION_ALLOWED_PATHS: readonly string[] = [
  "/workspace/configuracoes/planos",
  "/workspace/financeiro/faturas",
  "/workspace/configuracoes/sessoes",
  "/workspace/suporte",
  "/auth/portal-selector",
] as const;

export function isSubscriptionAllowedPath(pathname: string | null | undefined): boolean {
  const p = String(pathname || "").trim().toLowerCase();
  if (!p) return false;
  return SUBSCRIPTION_ALLOWED_PATHS.some((allowed) => p === allowed || p.startsWith(`${allowed}/`));
}

function unwrapSubject(raw: StoreSubscriptionSubject | null | undefined): StoreSubscriptionSubject | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.store && typeof raw.store === "object") {
    return {
      ...raw,
      ...raw.store,
      settings: {
        ...(raw.settings && typeof raw.settings === "object" ? raw.settings : {}),
        ...(raw.store.settings && typeof raw.store.settings === "object" ? raw.store.settings : {}),
      },
    };
  }
  return raw;
}

export function isSubjectExemptFromSubscription(raw: StoreSubscriptionSubject | null | undefined): boolean {
  const s = unwrapSubject(raw);
  if (!s) return false;
  const settings = (s.settings && typeof s.settings === "object" ? s.settings : {}) as Record<string, any>;
  if (s.is_platform_root === true) return true;
  if (String(s.subscription_status || "").toLowerCase() === "exempt") return true;
  if (
    String(s.plan_tier || "").toLowerCase() === "master_full" ||
    String(s.subscription_tier || "").toLowerCase() === "master_full" ||
    String(settings.plan_tier || "").toLowerCase() === "master_full"
  ) {
    return true;
  }
  if (
    s.master_license === true ||
    settings.master_license === true ||
    String(settings.license_type || s.license_type || "").trim().toLowerCase() === "master"
  ) {
    return true;
  }
  if (settings.is_platform_demo === true || settings.all_modules_enabled === true) return true;
  return false;
}

function parseTimestampMs(raw: unknown): number | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function resolvePlatformBillingPolicy(
  rootSettings: Record<string, any> | null | undefined,
): PlatformBillingPolicy {
  const settings = rootSettings && typeof rootSettings === "object" ? rootSettings : {};
  const raw =
    settings.billing_policy && typeof settings.billing_policy === "object"
      ? (settings.billing_policy as Record<string, any>)
      : {};

  const legacyTrialDays =
    settings.onboarding_trial_days !== undefined ? settings.onboarding_trial_days : undefined;

  return {
    onboardingTrialDays: clampInt(
      raw.onboardingTrialDays ?? raw.onboarding_trial_days ?? legacyTrialDays,
      DEFAULT_PLATFORM_BILLING_POLICY.onboardingTrialDays,
      0,
      90,
    ),
    trialGraceDays: clampInt(
      raw.trialGraceDays ?? raw.trial_grace_days,
      DEFAULT_PLATFORM_BILLING_POLICY.trialGraceDays,
      0,
      30,
    ),
    invoiceOverdueGraceDays: clampInt(
      raw.invoiceOverdueGraceDays ?? raw.invoice_overdue_grace_days,
      DEFAULT_PLATFORM_BILLING_POLICY.invoiceOverdueGraceDays,
      0,
      30,
    ),
    autoBlockOnTrialExpired:
      typeof (raw.autoBlockOnTrialExpired ?? raw.auto_block_on_trial_expired) === "boolean"
        ? Boolean(raw.autoBlockOnTrialExpired ?? raw.auto_block_on_trial_expired)
        : DEFAULT_PLATFORM_BILLING_POLICY.autoBlockOnTrialExpired,
    autoBlockOnInvoiceOverdue:
      typeof (raw.autoBlockOnInvoiceOverdue ?? raw.auto_block_on_invoice_overdue) === "boolean"
        ? Boolean(raw.autoBlockOnInvoiceOverdue ?? raw.auto_block_on_invoice_overdue)
        : DEFAULT_PLATFORM_BILLING_POLICY.autoBlockOnInvoiceOverdue,
    autoExpireInvoices:
      typeof (raw.autoExpireInvoices ?? raw.auto_expire_invoices) === "boolean"
        ? Boolean(raw.autoExpireInvoices ?? raw.auto_expire_invoices)
        : DEFAULT_PLATFORM_BILLING_POLICY.autoExpireInvoices,
    autoGenerateTrialInvoice:
      typeof (raw.autoGenerateTrialInvoice ?? raw.auto_generate_trial_invoice) === "boolean"
        ? Boolean(raw.autoGenerateTrialInvoice ?? raw.auto_generate_trial_invoice)
        : DEFAULT_PLATFORM_BILLING_POLICY.autoGenerateTrialInvoice,
    autoGenerateRenewalInvoices:
      typeof (raw.autoGenerateRenewalInvoices ?? raw.auto_generate_renewal_invoices) === "boolean"
        ? Boolean(raw.autoGenerateRenewalInvoices ?? raw.auto_generate_renewal_invoices)
        : DEFAULT_PLATFORM_BILLING_POLICY.autoGenerateRenewalInvoices,
    renewalLeadDays: clampInt(
      raw.renewalLeadDays ?? raw.renewal_lead_days,
      DEFAULT_PLATFORM_BILLING_POLICY.renewalLeadDays,
      1,
      20,
    ),
  };
}

export function formatShortBrDate(iso?: string | null): string {
  const ms = parseTimestampMs(iso);
  if (ms === null) return "—";
  return new Date(ms).toLocaleDateString("pt-BR");
}

/**
 * Avalia em tempo real o estado real de assinatura, expiração de trial, carência e bloqueio da loja.
 */
export function evaluateStoreSubscriptionAccess(
  rawStore: StoreSubscriptionSubject | null | undefined,
  opts?: {
    nowMs?: number;
    policy?: Partial<PlatformBillingPolicy>;
    hasOverdueInvoice?: boolean;
    overdueDays?: number;
  },
): SubscriptionAccessEvaluation {
  const store = unwrapSubject(rawStore);
  const nowMs = opts?.nowMs ?? Date.now();
  const policy: PlatformBillingPolicy = {
    ...DEFAULT_PLATFORM_BILLING_POLICY,
    ...(opts?.policy || {}),
  };

  if (!store) {
    return {
      state: "active",
      isExempt: false,
      isBlocked: false,
      isGracePeriod: false,
      isTrial: false,
      isTrialExpired: false,
      blockedDueToDebt: false,
      blockType: null,
      label: "Ativo",
      badgeVariant: "secondary",
      reason: null,
      trialEndsAt: null,
      graceEndsAt: null,
      daysRemaining: null,
      daysExpired: 0,
      shouldShowBanner: false,
      bannerTone: "default",
      bannerTitle: null,
      bannerDescription: null,
      ctaLabel: "Gerenciar Plano",
      ctaTo: "/workspace/configuracoes/planos",
    };
  }

  const settings = (store.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
  const trialEndsAt = (store.trial_ends_at || settings.trial_ends_at || null) as string | null;
  const trialEndsMs = parseTimestampMs(trialEndsAt);
  const graceEndsRaw = (settings.grace_ends_at || null) as string | null;
  const graceEndsMs = parseTimestampMs(graceEndsRaw);

  if (isSubjectExemptFromSubscription(store)) {
    return {
      state: "exempt",
      isExempt: true,
      isBlocked: false,
      isGracePeriod: false,
      isTrial: false,
      isTrialExpired: false,
      blockedDueToDebt: false,
      blockType: null,
      label: "Licença Master",
      badgeVariant: "secondary",
      reason: null,
      trialEndsAt,
      graceEndsAt: null,
      daysRemaining: null,
      daysExpired: 0,
      shouldShowBanner: false,
      bannerTone: "default",
      bannerTitle: null,
      bannerDescription: null,
      ctaLabel: "Ver Plano",
      ctaTo: "/workspace/configuracoes/planos",
    };
  }

  const rawStatus = String(store.subscription_status || settings.subscription_status || "active")
    .trim()
    .toLowerCase();
  const blockedDueToDebt = Boolean(settings.blocked_due_to_debt);
  const customBlockReason =
    typeof settings.debt_block_reason === "string" && settings.debt_block_reason.trim()
      ? settings.debt_block_reason.trim()
      : null;
  const blockTypeFromSettings =
    settings.debt_block_type === "trial_expired" ||
    settings.debt_block_type === "invoice_overdue" ||
    settings.debt_block_type === "debt_manual" ||
    settings.debt_block_type === "cancelled"
      ? (settings.debt_block_type as SubscriptionBlockType)
      : null;

  // 1. Cancelamento explícito sempre bloqueia
  if (rawStatus === "cancelled" || rawStatus === "canceled" || rawStatus === "suspended") {
    return {
      state: "cancelled",
      isExempt: false,
      isBlocked: true,
      isGracePeriod: false,
      isTrial: false,
      isTrialExpired: false,
      blockedDueToDebt,
      blockType: "cancelled",
      label: "Assinatura Cancelada",
      badgeVariant: "destructive",
      reason:
        customBlockReason ||
        "Sua assinatura está cancelada ou suspensa. Escolha um plano para reativar o acesso ao Workspace.",
      trialEndsAt,
      graceEndsAt: null,
      daysRemaining: 0,
      daysExpired: 0,
      shouldShowBanner: true,
      bannerTone: "destructive",
      bannerTitle: "Assinatura cancelada. Reative seu plano para voltar a operar.",
      bannerDescription: "Os módulos operacionais estão bloqueados até a escolha e confirmação de um plano.",
      ctaLabel: "Reativar Plano",
      ctaTo: "/workspace/configuracoes/planos/escolher",
    };
  }

  // 2. Bloqueio explícito (manual, por dívida ou gravado pelo cron de expiração)
  if (blockedDueToDebt) {
    const isTrialBlock = blockTypeFromSettings === "trial_expired";
    return {
      state: isTrialBlock ? "trial_expired" : "past_due_blocked",
      isExempt: false,
      isBlocked: true,
      isGracePeriod: false,
      isTrial: isTrialBlock,
      isTrialExpired: isTrialBlock,
      blockedDueToDebt: true,
      blockType: blockTypeFromSettings || "debt_manual",
      label: isTrialBlock ? "Trial Expirado" : "Bloqueada por Inadimplência",
      badgeVariant: "destructive",
      reason:
        customBlockReason ||
        (isTrialBlock
          ? "Seu período de teste expirou. Ative um plano para desbloquear todos os módulos."
          : "Acesso bloqueado por fatura em atraso ou pendência financeira. Regularize para retomar a operação."),
      trialEndsAt,
      graceEndsAt: graceEndsRaw,
      daysRemaining: 0,
      daysExpired:
        trialEndsMs !== null && nowMs > trialEndsMs
          ? Math.max(1, Math.floor((nowMs - trialEndsMs) / DAY_MS))
          : opts?.overdueDays ?? 0,
      shouldShowBanner: true,
      bannerTone: "destructive",
      bannerTitle: isTrialBlock
        ? "Período de teste expirado. Ative seu plano para liberar o Workspace."
        : "Conta bloqueada por pendência financeira. Regularize suas faturas.",
      bannerDescription: customBlockReason,
      ctaLabel: isTrialBlock ? "Ativar Plano" : "Pagar Faturas",
      ctaTo: isTrialBlock ? "/workspace/configuracoes/planos/escolher" : "/workspace/financeiro/faturas",
    };
  }

  // 3. Avaliação de Trial em tempo real
  if (rawStatus === "trialing") {
    if (trialEndsMs !== null) {
      const diffMs = trialEndsMs - nowMs;
      if (diffMs <= 0) {
        const daysExpired = Math.max(1, Math.ceil(Math.abs(diffMs) / DAY_MS));
        const effectiveGraceEndMs =
          graceEndsMs !== null && graceEndsMs > trialEndsMs
            ? graceEndsMs
            : trialEndsMs + policy.trialGraceDays * DAY_MS;
        const effectiveGraceIso = new Date(effectiveGraceEndMs).toISOString();

        if (policy.trialGraceDays > 0 && nowMs <= effectiveGraceEndMs) {
          const graceDaysLeft = Math.max(0, Math.ceil((effectiveGraceEndMs - nowMs) / DAY_MS));
          return {
            state: "trial_grace",
            isExempt: false,
            isBlocked: false,
            isGracePeriod: true,
            isTrial: true,
            isTrialExpired: true,
            blockedDueToDebt: false,
            blockType: null,
            label: "Trial Expirado (Carência)",
            badgeVariant: "destructive",
            reason: `Seu período de avaliação encerrou em ${formatShortBrDate(trialEndsAt)}. Você está em carência até ${formatShortBrDate(effectiveGraceIso)}.`,
            trialEndsAt,
            graceEndsAt: effectiveGraceIso,
            daysRemaining: graceDaysLeft,
            daysExpired,
            shouldShowBanner: true,
            bannerTone: "destructive",
            bannerTitle: `Trial encerrado em ${formatShortBrDate(trialEndsAt)}. Bloqueio automático em ${graceDaysLeft} dia(s).`,
            bannerDescription: "Ative seu plano ou regularize sua fatura para evitar interrupção dos módulos.",
            ctaLabel: "Ativar Plano Agora",
            ctaTo: "/workspace/configuracoes/planos/escolher",
          };
        }

        const shouldBlock = policy.autoBlockOnTrialExpired;
        return {
          state: "trial_expired",
          isExempt: false,
          isBlocked: shouldBlock,
          isGracePeriod: false,
          isTrial: true,
          isTrialExpired: true,
          blockedDueToDebt: false,
          blockType: shouldBlock ? "trial_expired" : null,
          label: "Trial Expirado",
          badgeVariant: "destructive",
          reason: `Seu período de teste encerrou em ${formatShortBrDate(trialEndsAt)} (há ${daysExpired} dia(s)). Escolha e ative um plano para continuar operando.`,
          trialEndsAt,
          graceEndsAt: null,
          daysRemaining: 0,
          daysExpired,
          shouldShowBanner: true,
          bannerTone: "destructive",
          bannerTitle: `Período de teste expirado em ${formatShortBrDate(trialEndsAt)} (há ${daysExpired} dia(s)).`,
          bannerDescription: "Os módulos operacionais estão bloqueados até a ativação de um plano.",
          ctaLabel: "Ativar Plano",
          ctaTo: "/workspace/configuracoes/planos/escolher",
        };
      }

      const daysRemaining = Math.max(1, Math.ceil(diffMs / DAY_MS));
      if (daysRemaining <= 3) {
        return {
          state: "trial_expiring_soon",
          isExempt: false,
          isBlocked: false,
          isGracePeriod: false,
          isTrial: true,
          isTrialExpired: false,
          blockedDueToDebt: false,
          blockType: null,
          label: `Trial (${daysRemaining}d restante${daysRemaining > 1 ? "s" : ""})`,
          badgeVariant: "outline",
          reason: null,
          trialEndsAt,
          graceEndsAt: null,
          daysRemaining,
          daysExpired: 0,
          shouldShowBanner: true,
          bannerTone: "destructive",
          bannerTitle: `Seu período de teste termina em ${daysRemaining} dia(s) (${formatShortBrDate(trialEndsAt)}).`,
          bannerDescription: "Ative seu plano antes do vencimento para evitar bloqueio dos módulos.",
          ctaLabel: "Ativar Plano",
          ctaTo: "/workspace/configuracoes/planos/escolher",
        };
      }

      return {
        state: "trial_active",
        isExempt: false,
        isBlocked: false,
        isGracePeriod: false,
        isTrial: true,
        isTrialExpired: false,
        blockedDueToDebt: false,
        blockType: null,
        label: "Período de Teste",
        badgeVariant: "outline",
        reason: null,
        trialEndsAt,
        graceEndsAt: null,
        daysRemaining,
        daysExpired: 0,
        shouldShowBanner: true,
        bannerTone: "warning",
        bannerTitle: `Período de avaliação ativo (${daysRemaining} dias restantes, até ${formatShortBrDate(trialEndsAt)}).`,
        bannerDescription: "Ative seu plano para manter todos os módulos liberados sem interrupção.",
        ctaLabel: "Gerenciar Plano",
        ctaTo: "/workspace/configuracoes/planos",
      };
    }

    return {
      state: "trial_active",
      isExempt: false,
      isBlocked: false,
      isGracePeriod: false,
      isTrial: true,
      isTrialExpired: false,
      blockedDueToDebt: false,
      blockType: null,
      label: "Período de Teste",
      badgeVariant: "outline",
      reason: null,
      trialEndsAt: null,
      graceEndsAt: null,
      daysRemaining: null,
      daysExpired: 0,
      shouldShowBanner: true,
      bannerTone: "warning",
      bannerTitle: "Período de avaliação ativo. Ative seu plano para manter todos os módulos liberados.",
      bannerDescription: null,
      ctaLabel: "Gerenciar Plano",
      ctaTo: "/workspace/configuracoes/planos",
    };
  }

  // 4. Assinatura em atraso (past_due)
  if (rawStatus === "past_due") {
    const expiredOriginMs =
      parseTimestampMs(settings.trial_expired_at) ?? trialEndsMs ?? null;
    const isTrialOrigin = Boolean(
      blockTypeFromSettings === "trial_expired" ||
        settings.trial_expired_at ||
        (expiredOriginMs !== null && nowMs >= expiredOriginMs),
    );
    const inGrace = graceEndsMs !== null && nowMs <= graceEndsMs;

    if (inGrace) {
      const graceDaysLeft = Math.max(0, Math.ceil((graceEndsMs! - nowMs) / DAY_MS));
      return {
        state: "past_due_grace",
        isExempt: false,
        isBlocked: false,
        isGracePeriod: true,
        isTrial: isTrialOrigin,
        isTrialExpired: isTrialOrigin,
        blockedDueToDebt: false,
        blockType: null,
        label: "Pagamento Pendente (Carência)",
        badgeVariant: "destructive",
        reason: `Regularize sua assinatura até ${formatShortBrDate(graceEndsRaw)} para evitar o bloqueio operacional.`,
        trialEndsAt,
        graceEndsAt: graceEndsRaw,
        daysRemaining: graceDaysLeft,
        daysExpired: opts?.overdueDays ?? 0,
        shouldShowBanner: true,
        bannerTone: "destructive",
        bannerTitle: `Pagamento pendente. Bloqueio previsto em ${graceDaysLeft} dia(s) (${formatShortBrDate(graceEndsRaw)}).`,
        bannerDescription: "Quitando a fatura em aberto o acesso é preservado automaticamente.",
        ctaLabel: "Pagar Agora",
        ctaTo: "/workspace/financeiro/faturas",
      };
    }

    return {
      state: isTrialOrigin ? "trial_expired" : "past_due_blocked",
      isExempt: false,
      isBlocked: true,
      isGracePeriod: false,
      isTrial: isTrialOrigin,
      isTrialExpired: isTrialOrigin,
      blockedDueToDebt: false,
      blockType: isTrialOrigin ? "trial_expired" : "invoice_overdue",
      label: isTrialOrigin ? "Trial Expirado" : "Pagamento Pendente",
      badgeVariant: "destructive",
      reason:
        customBlockReason ||
        (isTrialOrigin
          ? "Seu período de teste expirou e a conta aguarda ativação de plano para liberar os módulos."
          : "Sua assinatura possui fatura vencida. Regularize o pagamento para desbloquear o Workspace."),
      trialEndsAt,
      graceEndsAt: graceEndsRaw,
      daysRemaining: 0,
      daysExpired:
        opts?.overdueDays ??
        (expiredOriginMs !== null && nowMs > expiredOriginMs
          ? Math.max(1, Math.floor((nowMs - expiredOriginMs) / DAY_MS))
          : 0),
      shouldShowBanner: true,
      bannerTone: "destructive",
      bannerTitle: isTrialOrigin
        ? "Período de teste expirado. Ative seu plano para liberar os módulos."
        : "Assinatura com fatura vencida. Regularize para reativar a operação.",
      bannerDescription: customBlockReason,
      ctaLabel: isTrialOrigin ? "Ativar Plano" : "Pagar Faturas",
      ctaTo: isTrialOrigin ? "/workspace/configuracoes/planos/escolher" : "/workspace/financeiro/faturas",
    };
  }

  // 5. Ativa com fatura vencida detectada externamente
  if (opts?.hasOverdueInvoice) {
    const overdueDays = Math.max(1, Number(opts.overdueDays || 1));
    const shouldBlock =
      policy.autoBlockOnInvoiceOverdue && overdueDays > policy.invoiceOverdueGraceDays;
    return {
      state: shouldBlock ? "past_due_blocked" : "past_due_grace",
      isExempt: false,
      isBlocked: shouldBlock,
      isGracePeriod: !shouldBlock,
      isTrial: false,
      isTrialExpired: false,
      blockedDueToDebt: false,
      blockType: shouldBlock ? "invoice_overdue" : null,
      label: shouldBlock ? "Fatura Vencida (Bloqueada)" : `Fatura Vencida (${overdueDays}d)`,
      badgeVariant: "destructive",
      reason: shouldBlock
        ? `Há fatura(s) vencida(s) há ${overdueDays} dia(s). Regularize o pagamento para reativar o acesso.`
        : `Há fatura(s) vencida(s) há ${overdueDays} dia(s). Regularize para evitar bloqueio automático.`,
      trialEndsAt,
      graceEndsAt: null,
      daysRemaining: Math.max(0, policy.invoiceOverdueGraceDays - overdueDays),
      daysExpired: overdueDays,
      shouldShowBanner: true,
      bannerTone: "destructive",
      bannerTitle: shouldBlock
        ? `Acesso bloqueado por fatura vencida há ${overdueDays} dia(s).`
        : `Fatura vencida há ${overdueDays} dia(s). Regularize para evitar bloqueio.`,
      bannerDescription: null,
      ctaLabel: "Pagar Faturas",
      ctaTo: "/workspace/financeiro/faturas",
    };
  }

  return {
    state: "active",
    isExempt: false,
    isBlocked: false,
    isGracePeriod: false,
    isTrial: false,
    isTrialExpired: false,
    blockedDueToDebt: false,
    blockType: null,
    label: "Ativo",
    badgeVariant: "secondary",
    reason: null,
    trialEndsAt,
    graceEndsAt: null,
    daysRemaining: null,
    daysExpired: 0,
    shouldShowBanner: false,
    bannerTone: "default",
    bannerTitle: null,
    bannerDescription: null,
    ctaLabel: "Gerenciar Plano",
    ctaTo: "/workspace/configuracoes/planos",
  };
}
