/**
 * Catálogo Canônico de Permissões RBAC Multi-Nicho e Normalização de Cargos.
 * Alinha UI, Navegação, Guarda de Rota, Matriz `workspace_role_permissions` e BFF.
 */

export type CanonicalWorkspaceRole =
  | "owner"
  | "admin"
  | "manager"
  | "finance"
  | "accounting"
  | "rh"
  | "operations"
  | "seller"
  | "support"
  | "cashier"
  | "stock"
  | "content";

export const WORKSPACE_ROLE_ALIASES: Record<string, CanonicalWorkspaceRole> = {
  owner: "owner",
  store_owner: "owner",
  proprietario: "owner",
  master: "owner",
  platform_admin: "owner",
  admin: "admin",
  manager: "manager",
  gerente: "manager",
  diretor: "manager",
  gestor: "manager",
  finance: "finance",
  financeiro: "finance",
  billing: "finance",
  accounting: "accounting",
  contador: "accounting",
  contabilidade: "accounting",
  auditor_contabil: "accounting",
  fiscal: "accounting",
  rh: "rh",
  recruiter: "rh",
  dp: "rh",
  operations: "operations",
  operacional: "operations",
  embarques: "operations",
  seller: "seller",
  vendedor: "seller",
  atendente: "seller",
  agente: "seller",
  consultor: "seller",
  support: "support",
  suporte: "support",
  cashier: "cashier",
  caixa: "cashier",
  stock: "stock",
  stockkeeper: "stock",
  estoquista: "stock",
  kitchen: "operations",
  operator: "operations",
  cozinha: "operations",
  content: "content",
  marketing: "content",
};

export function normalizeWorkspaceRole(rawRole?: string | null): CanonicalWorkspaceRole {
  const key = String(rawRole || "")
    .trim()
    .toLowerCase();
  return WORKSPACE_ROLE_ALIASES[key] || "seller";
}

export function isManagerialRole(rawRole?: string | null): boolean {
  const role = normalizeWorkspaceRole(rawRole);
  return role === "owner" || role === "admin" || role === "manager";
}

export function isFinanceOrManagerRole(rawRole?: string | null): boolean {
  const role = normalizeWorkspaceRole(rawRole);
  return role === "owner" || role === "admin" || role === "manager" || role === "finance";
}

export function isHrOrManagerRole(rawRole?: string | null): boolean {
  const role = normalizeWorkspaceRole(rawRole);
  return role === "owner" || role === "admin" || role === "manager" || role === "rh";
}

export function isAccountingOrManagerRole(rawRole?: string | null): boolean {
  const role = normalizeWorkspaceRole(rawRole);
  return role === "owner" || role === "admin" || role === "manager" || role === "accounting";
}

export interface RoleCatalogOption {
  key: CanonicalWorkspaceRole;
  name: string;
}

export function getAvailableRolesForNiche(nicheId?: string | null): RoleCatalogOption[] {
  const isTourism = nicheId === "tourism";
  const base: RoleCatalogOption[] = [
    { key: "manager", name: isTourism ? "Gerente Comercial" : "Gerente / Administrador" },
    { key: "finance", name: "Financeiro / Faturamento" },
    { key: "accounting", name: "Contabilidade / Fiscal" },
    { key: "rh", name: "RH / Departamento Pessoal" },
    { key: "seller", name: isTourism ? "Agente / Consultor de Viagens" : "Vendedor / Comercial" },
    { key: "operations", name: isTourism ? "Operacional / Embarques" : "Operacional / Atendimento" },
    { key: "support", name: "Suporte / Pós-Venda" },
    { key: "content", name: "Marketing e Conteúdo" },
  ];

  if (!isTourism) {
    base.push(
      { key: "cashier", name: "Operador de Caixa / PDV" },
      { key: "stock", name: "Estoquista / Expedição" },
    );
  }
  return base;
}

/**
 * Verifica se a combinação (role, moduleKey, actionKey) está explicitamente bloqueada
 * na matriz `workspace_role_permissions`, aplicando também o piso de segurança hierárquico.
 */
export function evaluateWorkspacePermission(params: {
  rawRole?: string | null;
  moduleKey: string;
  actionKey: string;
  storedMatrix?: Record<string, Record<string, boolean>> | null;
}): boolean {
  const role = normalizeWorkspaceRole(params.rawRole);
  if (role === "owner" || role === "admin") return true;

  // Piso de segurança inviolável: funções operacionais jamais editam faixas, metas globais ou finanças da loja
  if (role === "seller" || role === "support" || role === "cashier" || role === "stock") {
    const forbiddenSellerModules = new Set([
      "comissoes_globais",
      "regras_metas",
      "financeiro",
      "folha_rh",
      "fornecedores_write",
    ]);
    if (
      forbiddenSellerModules.has(params.moduleKey) &&
      ["edit", "delete", "create", "pay", "edit_tiers", "edit_goals", "edit_salaries", "close_payroll"].includes(
        params.actionKey,
      )
    ) {
      return false;
    }
  }

  const configured = params.storedMatrix?.[params.moduleKey]?.[params.actionKey];
  if (typeof configured === "boolean") {
    return configured;
  }

  // Defaults seguros quando não customizado explicitamente na matriz
  if (role === "manager") return true;
  if (role === "finance") {
    return ["comissoes", "comissoes_globais", "financeiro", "clientes", "vendas", "metas"].includes(
      params.moduleKey,
    );
  }
  if (role === "accounting") {
    const allowedAccountingModules = new Set(["contabilidade", "fiscal", "dre", "financeiro_read"]);
    if (!allowedAccountingModules.has(params.moduleKey)) return false;
    return ["access", "read", "reconcile", "export"].includes(params.actionKey);
  }
  if (role === "rh") {
    return ["folha_rh", "ponto", "premiacoes_read"].includes(params.moduleKey);
  }
  if (role === "seller") {
    if (params.moduleKey === "minhas_vendas" || params.moduleKey === "metas_read") {
      return params.actionKey === "access" || params.actionKey === "view_own";
    }
    if (params.moduleKey === "comissoes") {
      return params.actionKey === "view_own";
    }
  }
  return false;
}

export type CanonicalSector =
  | "executive"
  | "sales"
  | "operations"
  | "support"
  | "finance"
  | "accounting"
  | "hr"
  | "stock"
  | "marketing"
  | "legal";

export interface CboSectorProfile {
  cboCode: string;
  title: string;
  sector: CanonicalSector;
  defaultRole: CanonicalWorkspaceRole;
  allowedModules: string[];
}

export const CANONICAL_CBO_SECTOR_PROFILES: CboSectorProfile[] = [
  { cboCode: "3548-15", title: "Agente de Viagem", sector: "sales", defaultRole: "seller", allowedModules: ["crm", "propostas", "minhas_vendas", "atendimento", "comissoes"] },
  { cboCode: "5211-10", title: "Vendedor de Comércio Varejista", sector: "sales", defaultRole: "seller", allowedModules: ["crm", "pedidos", "minhas_vendas", "atendimento", "comissoes"] },
  { cboCode: "4223-10", title: "Operador de Atendimento Omnichannel", sector: "support", defaultRole: "support", allowedModules: ["atendimento", "crm_read", "tickets"] },
  { cboCode: "2524-05", title: "Analista de Recursos Humanos", sector: "hr", defaultRole: "rh", allowedModules: ["folha_rh", "ponto", "compliance_rh", "premiacoes_read"] },
  { cboCode: "2525-15", title: "Analista Financeiro", sector: "finance", defaultRole: "finance", allowedModules: ["financeiro", "contas_pagar", "recebiveis", "faturas", "comissoes"] },
  { cboCode: "2522-10", title: "Contador", sector: "accounting", defaultRole: "accounting", allowedModules: ["contabilidade", "fiscal", "dre", "financeiro_read"] },
  { cboCode: "4141-05", title: "Almoxarife / Estoquista", sector: "stock", defaultRole: "stock", allowedModules: ["estoque", "catalogo", "expedicao"] },
  { cboCode: "2531-15", title: "Publicitário / Marketing", sector: "marketing", defaultRole: "content", allowedModules: ["vitrine", "email_marketing", "studio", "anuncios"] },
  { cboCode: "2410-05", title: "Advogado / Jurídico", sector: "legal", defaultRole: "manager", allowedModules: ["contratos", "ndas", "juridico", "compliance"] },
];

export function resolveSectorPresetByCbo(cboCode?: string | null): CboSectorProfile | null {
  const normalized = String(cboCode || "").trim();
  if (!normalized) return null;
  return CANONICAL_CBO_SECTOR_PROFILES.find((p) => p.cboCode === normalized) || null;
}
