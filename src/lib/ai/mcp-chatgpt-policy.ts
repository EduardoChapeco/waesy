/** Deny-by-default commercial policy for the external ChatGPT MCP surface. */
import {
  hasPermission,
  RoleSchema,
  type PermissionAction,
  type PermissionResource,
} from "@/registries/permission-registry";

export type McpAccessLevel = "none" | "read" | "operations" | "full";
export const MCP_ACCESS_RANK: Record<McpAccessLevel, number> = {
  none: 0,
  read: 1,
  operations: 2,
  full: 3,
};

const LEVEL_BY_PLAN: Record<string, McpAccessLevel> = {
  free: "none",
  free_mvp: "none",
  basic: "read",
  ultra_basic: "read",
  starter: "read",
  professional: "operations",
  pro: "operations",
  enterprise: "full",
  waesy_max: "full",
  master_full: "full",
};
export function resolveMcpPlanLevel(
  store: {
    plan_tier?: unknown;
    subscription_tier?: unknown;
    subscription_status?: unknown;
    trial_ends_at?: unknown;
  },
  now = Date.now(),
): McpAccessLevel {
  const status = String(store.subscription_status || "").toLowerCase();
  if (!["active", "exempt", "trialing"].includes(status)) return "none";
  if (
    status === "trialing" &&
    !(typeof store.trial_ends_at === "string" && Date.parse(store.trial_ends_at) > now)
  )
    return "none";
  const tiers = [store.plan_tier, store.subscription_tier]
    .filter((t) => typeof t === "string" && t.trim())
    .map((t) => String(t).trim().toLowerCase())
    .filter((t) => t !== "vertical_standalone");
  if (!tiers.length) return "none";
  // Conflicting billing fields cannot increase privilege.
  return tiers.reduce<McpAccessLevel>((level, tier) => {
    const next = Object.hasOwn(LEVEL_BY_PLAN, tier) ? LEVEL_BY_PLAN[tier] : "none";
    return MCP_ACCESS_RANK[next] < MCP_ACCESS_RANK[level] ? next : level;
  }, "full");
}

export function effectiveMcpLevel(plan: McpAccessLevel, grant: unknown): McpAccessLevel {
  if (typeof grant !== "string" || !Object.hasOwn(MCP_ACCESS_RANK, grant)) return "none";
  const granted = grant as McpAccessLevel;
  return MCP_ACCESS_RANK[granted] < MCP_ACCESS_RANK[plan] ? granted : plan;
}

export interface ChatGptToolPolicy {
  handler: string;
  level: Exclude<McpAccessLevel, "none">;
  action: PermissionAction;
  resource: PermissionResource;
  fields?: readonly string[];
  fixed?: Record<string, unknown>;
  capability?: string;
  description?: string;
}

const read = (
  handler: string,
  resource: PermissionResource,
  capability?: string,
): ChatGptToolPolicy => ({ handler, level: "read", action: "read", resource, capability });

/** Not derived from :read scopes or idempotence; some legacy "read" handlers write.
 * Mixed-mode tools are split and only allowed fields are accepted.
 */
export const CHATGPT_MCP_TOOLS: Readonly<Record<string, ChatGptToolPolicy>> = Object.freeze({
  catalog_list_store_products: {
    ...read("catalog_manage_products", "products"),
    fixed: { action: "list" },
    fields: ["storeId", "search", "lowStockOnly", "limit"],
    description: "Consulta produtos e estoque, sem alterar registros.",
  },
  wms_list_pending_orders: read("wms_list_pending_orders", "orders"),
  orders_get_order_details: read("orders_get_order_details", "orders"),
  crm_list_leads: read("crm_list_leads", "customers", "crm_customers"),
  crm_search_customers: read("crm_search_customers", "customers", "crm_customers"),
  crm_get_customer_360: read("crm_get_customer_360", "customers", "crm_customers"),
  attendance_get_sector_overview: read(
    "attendance_get_sector_overview",
    "reports",
    "whatsapp_inbox",
  ),
  hr_list_team_members: read("hr_list_team_members", "staff"),
  support_get_tickets_overview: read("support_get_tickets_overview", "orders"),
  support_list_active_threads: read("support_list_active_threads", "customers"),
  support_get_rma_case_status: read("support_get_rma_case_status", "orders"),
  scheduling_list_appointments: read("scheduling_list_appointments", "orders", "agenda_services"),
  tourism_list_proposals: read("tourism_list_proposals", "tourism", "tourism_ops"),
  tourism_list_departures_kanban: read("tourism_list_departures_kanban", "tourism", "tourism_ops"),
  tourism_get_trip_manifest: {
    ...read("tourism_get_trip_manifest", "tourism", "tourism_ops"),
    description:
      "Consulta resumo de viagem e passageiros, sem documentos ou localizadores de reservas.",
  },
  proposals_list_store_proposals: read("proposals_list_store_proposals", "proposals"),
  contracts_get_contract_status: read("contracts_get_contract_status", "reports"),
  sales_get_performance_report: read("sales_get_performance_report", "reports", "financial_ledger"),
  financial_get_cash_flow_summary: read(
    "financial_get_cash_flow_summary",
    "reports",
    "financial_ledger",
  ),
  pos_get_cash_status: read("pos_get_cash_status", "reports", "financial_ledger"),
  fiscal_get_invoice_status: read("fiscal_get_invoice_status", "fiscal", "financial_ledger"),
  tasks_list: {
    ...read("tasks_list_and_manage", "reports"),
    fixed: { action: "list" },
    fields: ["storeId", "status", "priority", "isMyDay", "limit"],
    description: "Lista tarefas por status e prioridade.",
  },
  tasks_create: {
    handler: "tasks_list_and_manage",
    level: "operations",
    action: "create",
    resource: "reports",
    fixed: { action: "create" },
    fields: ["storeId", "title", "description", "priority", "dueDateIso", "isMyDay"],
    description: "Cria uma tarefa operacional.",
  },
  tasks_update_status: {
    handler: "tasks_list_and_manage",
    level: "operations",
    action: "update",
    resource: "reports",
    fixed: { action: "update_status" },
    fields: ["storeId", "taskId", "status"],
    description: "Atualiza o status de uma tarefa.",
  },
  support_create_ticket: {
    handler: "support_create_or_update_ticket",
    level: "operations",
    action: "create",
    resource: "orders",
    fixed: { action: "create" },
    fields: ["storeId", "subject", "category", "priority", "customerName", "customerPhone"],
    description: "Abre um chamado de suporte.",
  },
  support_update_ticket: {
    handler: "support_create_or_update_ticket",
    level: "operations",
    action: "update",
    resource: "orders",
    fixed: { action: "update" },
    fields: ["storeId", "ticketId", "status", "priority"],
    description: "Atualiza chamado da empresa.",
  },
  crm_update_lead: {
    handler: "crm_update_lead_stage_or_details",
    level: "operations",
    action: "update",
    resource: "customers",
    capability: "crm_customers",
    fixed: { ignoreAsNonLead: false },
    fields: ["storeId", "leadId", "targetStage", "notesAppend", "estimatedValueBrl"],
    description: "Atualiza estágio, notas ou valor estimado de um lead.",
  },
  tourism_duplicate_itinerary: {
    handler: "tourism_duplicate_itinerary",
    level: "full",
    action: "create",
    resource: "tourism",
    capability: "tourism_ops",
    description: "Duplica uma proposta turística como rascunho, sem publicar ou cobrar.",
  },
  crm_archive_nonlead: {
    handler: "crm_update_lead_stage_or_details",
    level: "full",
    action: "update",
    resource: "customers",
    capability: "crm_customers",
    fixed: { ignoreAsNonLead: true },
    fields: ["storeId", "leadId", "ignoreReason"],
    description: "Arquiva um não-lead do funil comercial, sem apagar conversas.",
  },
});

export function getChatGptToolPolicy(name: string): ChatGptToolPolicy | undefined {
  return Object.hasOwn(CHATGPT_MCP_TOOLS, name) ? CHATGPT_MCP_TOOLS[name] : undefined;
}

export function authorizeChatGptTool(
  policy: ChatGptToolPolicy,
  context: {
    plan: McpAccessLevel;
    grant: unknown;
    role: unknown;
    capabilities: readonly string[];
  },
): boolean {
  const level = effectiveMcpLevel(context.plan, context.grant);
  if (MCP_ACCESS_RANK[level] < MCP_ACCESS_RANK[policy.level]) return false;
  const parsed = RoleSchema.safeParse(context.role);
  if (
    !parsed.success ||
    !["owner", "admin", "manager", "seller", "stock", "finance", "content", "support"].includes(
      parsed.data,
    )
  )
    return false;
  if (policy.capability && !context.capabilities.includes(policy.capability)) return false;
  return hasPermission(parsed.data, policy.action, policy.resource);
}

export function prepareChatGptArguments(
  policy: ChatGptToolPolicy,
  args: Record<string, unknown>,
  properties: Record<string, unknown>,
): Record<string, unknown> {
  const allowed = new Set(
    policy.fields || Object.keys(properties).filter((k) => !Object.hasOwn(policy.fixed || {}, k)),
  );
  // Never accept a hidden action, mismatched tenant, or unknown input.
  for (const key of Object.keys(args)) {
    if (key !== "idempotencyKey" && !allowed.has(key)) throw new Error("Argumento não permitido.");
  }
  return {
    ...Object.fromEntries(Object.entries(args).filter(([k]) => k !== "idempotencyKey")),
    ...policy.fixed,
  };
}

/** Remove bearer-style URLs/codes and documents the initial tools do not need to disclose. */
const REDACTED_OUTPUT_KEYS = new Set([
  "publictoken",
  "verificationcode",
  "accesskey",
  "danfeurl",
  "locators",
  "document",
  "documentnumbermasked",
  "errorMessage".toLowerCase(),
]);
export function sanitizeChatGptOutput(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeChatGptOutput);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !REDACTED_OUTPUT_KEYS.has(key.toLowerCase()))
        .map(([key, content]) => [key, sanitizeChatGptOutput(content)]),
    );
  }
  return value;
}
