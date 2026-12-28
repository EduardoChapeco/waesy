/**
 * mcp-policy-engine.ts — Motor Puro Zero-Trust de Políticas, Planos, Quotas e Audiência MCP
 *
 * Responsabilidades:
 * 1. Separar estritamente audiências (`waesy-mcp-tenant` vs `waesy-mcp-admin`).
 * 2. Resolver a política efetiva de um tenant combinando:
 *    - Plano base (`mcp_plan_policies` / defaults canônicos)
 *    - Add-ons comerciais contratados (`COMMERCIAL_MODULE_CATALOG`)
 *    - Override individual do Admin Master (`mcp_store_overrides`)
 *    - Controles globais / kill-switches (`mcp_global_controls`)
 * 3. Avaliar se uma tool pode ser listada ou executada por um chamador específico
 *    (usuário OAuth, API Key de loja, Copilot ou agente interno).
 */

import type { StorePlanTier, CommercialModuleId } from "@/lib/architecture/module-plan-governance";

export type McpAudience = "waesy-mcp-tenant" | "waesy-mcp-admin";

export type McpCallerKind =
  | "anonymous"
  | "cookie_session"
  | "oauth_tenant"
  | "oauth_admin"
  | "mcp_api_key"
  | "copilot"
  | "internal_agent";

export interface McpPlanPolicyDTO {
  planTier: StorePlanTier;
  allowExternalOauth: boolean;
  allowWriteTools: boolean;
  dailyCallsLimit: number;
  rpmLimit: number;
  maxOauthClients: number;
  allowedModules: string[];
  blockedTools: string[];
}

export interface McpStoreOverrideDTO {
  storeId: string;
  isMcpBlocked: boolean;
  allowExternalOauth?: boolean | null;
  allowWriteTools?: boolean | null;
  dailyCallsLimit?: number | null;
  rpmLimit?: number | null;
  maxOauthClients?: number | null;
  extraAllowedModules: string[];
  blockedModules: string[];
  blockedTools: string[];
  notes?: string | null;
}

export interface McpGlobalControlsDTO {
  externalOauthEnabled: boolean;
  writeToolsEnabled: boolean;
  adminMcpEnabled: boolean;
  globallyBlockedTools: string[];
}

export interface EffectiveStoreMcpPolicy {
  planTier: StorePlanTier;
  isMcpBlocked: boolean;
  allowExternalOauth: boolean;
  allowWriteTools: boolean;
  dailyCallsLimit: number;
  rpmLimit: number;
  maxOauthClients: number;
  allowedModules: Set<string>;
  allowsAllModules: boolean;
  blockedTools: Set<string>;
}

export const DEFAULT_MCP_GLOBAL_CONTROLS: McpGlobalControlsDTO = {
  externalOauthEnabled: true,
  writeToolsEnabled: true,
  adminMcpEnabled: true,
  globallyBlockedTools: [],
};

export const DEFAULT_MCP_PLAN_POLICIES: Record<StorePlanTier, McpPlanPolicyDTO> = {
  free: {
    planTier: "free",
    allowExternalOauth: false,
    allowWriteTools: false,
    dailyCallsLimit: 50,
    rpmLimit: 10,
    maxOauthClients: 0,
    allowedModules: ["catalog", "directory", "workspace"],
    blockedTools: [],
  },
  basic: {
    planTier: "basic",
    allowExternalOauth: true,
    allowWriteTools: false,
    dailyCallsLimit: 300,
    rpmLimit: 20,
    maxOauthClients: 1,
    allowedModules: [
      "catalog",
      "directory",
      "workspace",
      "orders",
      "crm",
      "scheduling",
      "editorial_studio",
    ],
    blockedTools: [],
  },
  ultra_basic: {
    planTier: "ultra_basic",
    allowExternalOauth: true,
    allowWriteTools: false,
    dailyCallsLimit: 300,
    rpmLimit: 20,
    maxOauthClients: 1,
    allowedModules: [
      "catalog",
      "directory",
      "workspace",
      "orders",
      "crm",
      "scheduling",
      "editorial_studio",
    ],
    blockedTools: [],
  },
  starter: {
    planTier: "starter",
    allowExternalOauth: true,
    allowWriteTools: true,
    dailyCallsLimit: 1500,
    rpmLimit: 40,
    maxOauthClients: 3,
    allowedModules: [
      "catalog",
      "directory",
      "workspace",
      "orders",
      "crm",
      "scheduling",
      "editorial_studio",
      "forms",
      "tasks",
      "logistics",
      "support",
    ],
    blockedTools: [],
  },
  professional: {
    planTier: "professional",
    allowExternalOauth: true,
    allowWriteTools: true,
    dailyCallsLimit: 10000,
    rpmLimit: 100,
    maxOauthClients: 10,
    allowedModules: [
      "catalog",
      "directory",
      "workspace",
      "orders",
      "crm",
      "scheduling",
      "editorial_studio",
      "forms",
      "tasks",
      "logistics",
      "support",
      "marketing",
      "sponsors",
      "affiliates",
      "corporate_email",
      "builder",
      "financial",
      "tourism",
      "proposals",
      "contracts",
      "integrations",
    ],
    blockedTools: [],
  },
  enterprise: {
    planTier: "enterprise",
    allowExternalOauth: true,
    allowWriteTools: true,
    dailyCallsLimit: 100000,
    rpmLimit: 300,
    maxOauthClients: 50,
    allowedModules: ["*"],
    blockedTools: [],
  },
  master_full: {
    planTier: "master_full",
    allowExternalOauth: true,
    allowWriteTools: true,
    dailyCallsLimit: 500000,
    rpmLimit: 600,
    maxOauthClients: 100,
    allowedModules: ["*"],
    blockedTools: [],
  },
};

/** Mapeia add-ons comerciais contratados aos módulos MCP que eles desbloqueiam */
export const ADDON_TO_MCP_MODULES: Record<CommercialModuleId, string[]> = {
  module_omnichannel_whatsapp: ["crm", "support", "marketing"],
  module_ai_copilot_voice: ["workspace", "editorial_studio", "tasks"],
  module_financial_erp: ["financial", "fiscal"],
  module_tourism_studio: ["tourism", "proposals", "contracts"],
  module_food_delivery: ["orders", "logistics", "catalog"],
  module_ads_booster: ["marketing", "sponsors", "affiliates", "forms"],
};

export function normalizeStorePlanTier(raw?: string | null): StorePlanTier {
  const clean = String(raw || "").trim().toLowerCase();
  if (clean in DEFAULT_MCP_PLAN_POLICIES) {
    return clean as StorePlanTier;
  }
  if (clean === "free_mvp") return "free";
  if (clean === "pro" || clean === "growth") return "professional";
  if (clean === "scale") return "enterprise";
  return "free";
}

export function isWriteScopeOrAction(requiredScope?: string, isReadOnlyHint?: boolean): boolean {
  if (isReadOnlyHint === true) return false;
  if (!requiredScope) return false;
  const s = requiredScope.toLowerCase();
  return (
    s.endsWith(":write") ||
    s.endsWith(":admin") ||
    s.includes("write") ||
    s.includes("delete") ||
    s.includes("execute") ||
    s.includes("send")
  );
}

export function resolveEffectiveStoreMcpPolicy(params: {
  planTier?: string | null;
  planPolicy?: Partial<McpPlanPolicyDTO> | null;
  activeAddons?: CommercialModuleId[];
  storeOverride?: McpStoreOverrideDTO | null;
  globalControls?: McpGlobalControlsDTO | null;
}): EffectiveStoreMcpPolicy {
  const tier = normalizeStorePlanTier(params.planTier);
  const base = {
    ...DEFAULT_MCP_PLAN_POLICIES[tier],
    ...(params.planPolicy || {}),
    planTier: tier,
  };
  const globalCtrl = params.globalControls ?? DEFAULT_MCP_GLOBAL_CONTROLS;
  const ov = params.storeOverride;

  const isMcpBlocked = Boolean(ov?.isMcpBlocked);
  const allowExternalOauth =
    !isMcpBlocked &&
    globalCtrl.externalOauthEnabled &&
    (ov?.allowExternalOauth ?? base.allowExternalOauth);
  const allowWriteTools =
    !isMcpBlocked &&
    globalCtrl.writeToolsEnabled &&
    (ov?.allowWriteTools ?? base.allowWriteTools);

  const dailyCallsLimit = ov?.dailyCallsLimit ?? base.dailyCallsLimit;
  const rpmLimit = ov?.rpmLimit ?? base.rpmLimit;
  const maxOauthClients = ov?.maxOauthClients ?? base.maxOauthClients;

  const moduleSet = new Set<string>(base.allowedModules || []);
  for (const addon of params.activeAddons || []) {
    for (const mod of ADDON_TO_MCP_MODULES[addon] || []) {
      moduleSet.add(mod);
    }
  }
  for (const extra of ov?.extraAllowedModules || []) {
    moduleSet.add(extra);
  }
  const blockedModules = new Set<string>(ov?.blockedModules || []);
  for (const bm of blockedModules) {
    moduleSet.delete(bm);
  }

  const allowsAllModules = moduleSet.has("*") && blockedModules.size === 0;
  const blockedTools = new Set<string>([
    ...(globalCtrl.globallyBlockedTools || []),
    ...(base.blockedTools || []),
    ...(ov?.blockedTools || []),
  ]);

  return {
    planTier: tier,
    isMcpBlocked,
    allowExternalOauth,
    allowWriteTools,
    dailyCallsLimit,
    rpmLimit,
    maxOauthClients,
    allowedModules: moduleSet,
    allowsAllModules,
    blockedTools,
  };
}

export interface EvaluateMcpToolPolicyInput {
  toolName: string;
  toolModule?: string;
  toolTier: "public" | "store_staff" | "admin_only";
  requiredScope?: string;
  isReadOnly?: boolean;
  callerKind: McpCallerKind;
  callerAudience?: McpAudience;
  callerIsPlatformAdmin?: boolean;
  callerScopes?: string[];
  effectiveStorePolicy?: EffectiveStoreMcpPolicy | null;
  todayCallsUsed?: number;
  expectedAudience?: McpAudience;
}

export interface EvaluateMcpToolPolicyResult {
  allowed: boolean;
  httpStatus: 200 | 401 | 403 | 429;
  code?:
    | "AUDIENCE_MISMATCH"
    | "ADMIN_REQUIRED"
    | "STORE_BLOCKED"
    | "EXTERNAL_OAUTH_DISABLED"
    | "PLAN_MODULE_DENIED"
    | "PLAN_WRITE_DENIED"
    | "TOOL_BLOCKED"
    | "SCOPE_DENIED"
    | "DAILY_QUOTA_EXCEEDED";
  reason?: string;
}

function normalizeCanonicalMcpScope(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const stripped = trimmed.startsWith("store:") ? trimmed.slice("store:".length) : trimmed;
  if (stripped.startsWith("email:")) return `corporate_email:${stripped.slice("email:".length)}`;
  if (stripped.startsWith("finance:")) return `financial:${stripped.slice("finance:".length)}`;
  if (stripped.startsWith("pos:")) return `financial:${stripped.slice("pos:".length)}`;
  if (stripped.startsWith("fiscal:")) return `financial:${stripped.slice("fiscal:".length)}`;
  if (stripped.startsWith("chat:")) return `crm:${stripped.slice("chat:".length)}`;
  return stripped;
}

export function matchMcpScope(grantedScopes: string[] | undefined, requiredScope?: string): boolean {
  if (!requiredScope) return true;
  if (!Array.isArray(grantedScopes) || grantedScopes.length === 0) return false;
  if (grantedScopes.includes("*")) return true;
  const reqNorm = normalizeCanonicalMcpScope(requiredScope);
  for (const s of grantedScopes) {
    if (s === requiredScope) return true;
    const gNorm = normalizeCanonicalMcpScope(s);
    if (gNorm === reqNorm) return true;
    if (s.endsWith(":*") && requiredScope.startsWith(s.slice(0, -1))) return true;
    if (gNorm.endsWith(":*") && reqNorm.startsWith(gNorm.slice(0, -1))) return true;
  }
  return false;
}

export function evaluateMcpToolPolicy(input: EvaluateMcpToolPolicyInput): EvaluateMcpToolPolicyResult {
  // 1. Separação estrita de audiência (tenant vs admin)
  if (input.expectedAudience && input.callerAudience && input.callerAudience !== input.expectedAudience) {
    return {
      allowed: false,
      httpStatus: 403,
      code: "AUDIENCE_MISMATCH",
      reason: `Token de audiência "${input.callerAudience}" rejeitado neste servidor ("${input.expectedAudience}").`,
    };
  }

  // 2. Tools admin_only exigem exclusivamente platform_admin autenticado no plano admin
  if (input.toolTier === "admin_only") {
    if (!input.callerIsPlatformAdmin) {
      return {
        allowed: false,
        httpStatus: 403,
        code: "ADMIN_REQUIRED",
        reason: "Acesso exclusivo ao Admin Master Global.",
      };
    }
    if (input.callerKind === "oauth_tenant" || input.callerKind === "mcp_api_key") {
      return {
        allowed: false,
        httpStatus: 403,
        code: "AUDIENCE_MISMATCH",
        reason: "Credenciais de tenant não podem acessar ferramentas administrativas globais.",
      };
    }
    if (input.callerKind === "oauth_admin" && !matchMcpScope(input.callerScopes, input.requiredScope)) {
      return {
        allowed: false,
        httpStatus: 403,
        code: "SCOPE_DENIED",
        reason: `Token Admin não possui o escopo "${input.requiredScope}".`,
      };
    }
    return { allowed: true, httpStatus: 200 };
  }

  // 3. Tools públicas sempre liberadas (salvo bloqueio explícito global)
  if (input.toolTier === "public") {
    if (input.effectiveStorePolicy?.blockedTools.has(input.toolName)) {
      return {
        allowed: false,
        httpStatus: 403,
        code: "TOOL_BLOCKED",
        reason: `Ferramenta "${input.toolName}" desativada pela governança da plataforma.`,
      };
    }
    return { allowed: true, httpStatus: 200 };
  }

  // 4. Validação de escopo para OAuth Tenant, API Key e Agentes Internos
  if (
    (input.callerKind === "oauth_tenant" ||
      input.callerKind === "mcp_api_key" ||
      input.callerKind === "internal_agent") &&
    !matchMcpScope(input.callerScopes, input.requiredScope)
  ) {
    return {
      allowed: false,
      httpStatus: 403,
      code: "SCOPE_DENIED",
      reason: `Credencial não possui o escopo exigido "${input.requiredScope}".`,
    };
  }

  // 5. Política do plano / override da loja
  const policy = input.effectiveStorePolicy;
  if (policy) {
    if (policy.isMcpBlocked) {
      return {
        allowed: false,
        httpStatus: 403,
        code: "STORE_BLOCKED",
        reason: "O acesso MCP desta loja está temporariamente suspenso pelo administrador.",
      };
    }

    if (
      (input.callerKind === "oauth_tenant" || input.callerKind === "mcp_api_key") &&
      !policy.allowExternalOauth
    ) {
      return {
        allowed: false,
        httpStatus: 403,
        code: "EXTERNAL_OAUTH_DISABLED",
        reason: `O plano atual (${policy.planTier}) não inclui conexões MCP externas. Faça upgrade para liberar.`,
      };
    }

    if (policy.blockedTools.has(input.toolName)) {
      return {
        allowed: false,
        httpStatus: 403,
        code: "TOOL_BLOCKED",
        reason: `Ferramenta "${input.toolName}" bloqueada para esta conta.`,
      };
    }

    const isWrite = isWriteScopeOrAction(input.requiredScope, input.isReadOnly);
    if (isWrite && !policy.allowWriteTools) {
      return {
        allowed: false,
        httpStatus: 403,
        code: "PLAN_WRITE_DENIED",
        reason: `Ações de escrita via MCP exigem plano Starter ou superior (plano atual: ${policy.planTier}).`,
      };
    }

    if (
      input.toolModule &&
      !policy.allowsAllModules &&
      !policy.allowedModules.has("*") &&
      !policy.allowedModules.has(input.toolModule)
    ) {
      return {
        allowed: false,
        httpStatus: 403,
        code: "PLAN_MODULE_DENIED",
        reason: `O módulo MCP "${input.toolModule}" não está incluído no plano atual (${policy.planTier}).`,
      };
    }

    if (
      typeof input.todayCallsUsed === "number" &&
      policy.dailyCallsLimit > 0 &&
      input.todayCallsUsed >= policy.dailyCallsLimit
    ) {
      return {
        allowed: false,
        httpStatus: 429,
        code: "DAILY_QUOTA_EXCEEDED",
        reason: `Limite diário de chamadas MCP atingido (${policy.dailyCallsLimit}/dia no plano ${policy.planTier}).`,
      };
    }
  }

  return { allowed: true, httpStatus: 200 };
}
