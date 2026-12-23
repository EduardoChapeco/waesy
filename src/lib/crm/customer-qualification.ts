/**
 * customer-qualification.ts — Fonte Única da Verdade (SSOT) para qualificação
 * de registros em `public.customers_crm`.
 *
 * Separa de forma determinística:
 * - `customer`   : Cliente / Viajante confirmado (cadastro manual, importação, compra/reserva/contrato ou promovido)
 * - `lead`       : Prospecto / Lead comercial no funil (`leads_crm`) ainda sem conversão
 * - `contact`    : Contato automático de atendimento (WhatsApp / Instagram / Chat) sem qualificação de cliente
 * - `non_client` : Contato ignorado, fornecedor, equipe interna ou marcado como não-cliente
 */

export type CustomerRelationshipType = "customer" | "lead" | "contact" | "non_client";

export type CustomerRelationshipFilter = CustomerRelationshipType | "all";

export const CUSTOMER_RELATIONSHIP_TYPES: readonly CustomerRelationshipType[] = [
  "customer",
  "lead",
  "contact",
  "non_client",
] as const;

export const QUALIFIED_RFV_CUSTOMER_STAGES = new Set<string>([
  "first_purchase",
  "recurring",
  "ex_client",
  "promoter",
]);

const EXCLUDED_CUSTOMER_STATUSES = new Set<string>(["merged", "archived"]);

const AUTO_CHAT_CHANNELS = new Set<string>([
  "whatsapp",
  "whatsapp_inbound",
  "whatsapp_sync",
  "instagram",
  "instagram_dm",
  "messenger",
  "chat",
  "webchat",
  "omnichannel",
  "telegram",
  "evolution",
]);

const EXPLICIT_CUSTOMER_ORIGINS = new Set<string>([
  "manual",
  "import",
  "spreadsheet_import",
  "csv",
  "voucher_contractor",
  "order_checkout",
  "trip_booking",
  "proposal_approved",
  "contract_signed",
  "promoted",
  "app_portal",
  "admin",
]);

const LEAD_ONLY_TAGS = new Set<string>([
  "lead",
  "lead omnichannel",
  "atendimento",
  "contato",
  "whatsapp",
  "prospecção",
  "prospeccao",
]);

export interface CustomerQualificationCandidate {
  id?: string | null;
  relationship_type?: string | null;
  status?: string | null;
  deleted_at?: string | null;
  rfv_stage?: string | null;
  total_orders?: number | null;
  total_spent_cents?: number | null;
  last_order_at?: string | null;
  document?: string | null;
  full_name?: string | null;
  name?: string | null;
  channel?: string | null;
  tags?: string[] | null;
  notes?: string | null;
  lifetime_lead_count?: number | null;
  custom_fields?: Record<string, unknown> | null;
  /** Sinais externos opcionais (pedidos, viagens, propostas aprovadas) */
  orderCount?: number | null;
  ltvCents?: number | null;
  hasActiveLead?: boolean | null;
}

export interface CustomerQualificationResult {
  relationshipType: CustomerRelationshipType;
  isQualifiedCustomer: boolean;
  isExcluded: boolean;
  reason: string;
}

/**
 * Detecta rótulos sintéticos auto-gerados pelo WhatsApp/Chat (números puros, @lid, "Contato", etc.)
 */
export function isSyntheticCustomerName(rawName?: string | null): boolean {
  const value = String(rawName || "").trim();
  if (!value) return true;
  const lower = value.toLowerCase();
  if (
    lower === "contato" ||
    lower === "cliente" ||
    lower === "cliente sem nome" ||
    lower === "visitante" ||
    lower === "desconhecido" ||
    lower === "sem nome" ||
    lower.includes("@lid") ||
    lower.includes("@s.whatsapp.net") ||
    lower.includes("@g.us")
  ) {
    return true;
  }
  const withoutPhoneChars = value.replace(/[\s+\-()./]/g, "");
  if (/^\d{6,}$/.test(withoutPhoneChars)) {
    return true;
  }
  return false;
}

export function normalizeRelationshipType(raw?: string | null): CustomerRelationshipType | null {
  const v = String(raw || "").trim().toLowerCase();
  if (v === "customer" || v === "lead" || v === "contact" || v === "non_client") {
    return v;
  }
  return null;
}

/**
 * Classifica de forma determinística qualquer linha de `customers_crm`.
 * Funciona tanto com a coluna `relationship_type` presente quanto em fallback pré-migração.
 */
export function classifyCustomerRecord(
  row: CustomerQualificationCandidate | null | undefined,
): CustomerQualificationResult {
  if (!row) {
    return {
      relationshipType: "non_client",
      isQualifiedCustomer: false,
      isExcluded: true,
      reason: "empty_record",
    };
  }

  const status = String(row.status || "active").trim().toLowerCase();
  if (row.deleted_at || EXCLUDED_CUSTOMER_STATUSES.has(status)) {
    return {
      relationshipType: "non_client",
      isQualifiedCustomer: false,
      isExcluded: true,
      reason: row.deleted_at ? "soft_deleted" : `status_${status}`,
    };
  }

  const rfvStage = String(row.rfv_stage || "").trim().toLowerCase();
  const customFields =
    row.custom_fields && typeof row.custom_fields === "object"
      ? (row.custom_fields as Record<string, unknown>)
      : {};
  const explicitOrigin = String(
    customFields.customer_origin || customFields.relationship_origin || "",
  )
    .trim()
    .toLowerCase();

  const ordersCount = Math.max(Number(row.total_orders || 0), Number(row.orderCount || 0));
  const spentCents = Math.max(Number(row.total_spent_cents || 0), Number(row.ltvCents || 0));
  const hasPurchaseSignal =
    ordersCount > 0 ||
    spentCents > 0 ||
    Boolean(row.last_order_at) ||
    QUALIFIED_RFV_CUSTOMER_STAGES.has(rfvStage);

  const explicitType = normalizeRelationshipType(row.relationship_type);

  // 1. Não-cliente explícito (nunca conta como cliente, salvo se houver compra real registrada)
  if ((explicitType === "non_client" || rfvStage === "non_client") && !hasPurchaseSignal) {
    return {
      relationshipType: "non_client",
      isQualifiedCustomer: false,
      isExcluded: false,
      reason: "marked_non_client",
    };
  }

  // 2. Qualquer sinal real de compra/viagem/contrato sempre promove a cliente
  if (hasPurchaseSignal) {
    return {
      relationshipType: "customer",
      isQualifiedCustomer: true,
      isExcluded: false,
      reason: "commercial_transaction",
    };
  }

  // 3. Coluna canônica `relationship_type` quando presente no banco
  if (explicitType) {
    return {
      relationshipType: explicitType,
      isQualifiedCustomer: explicitType === "customer",
      isExcluded: false,
      reason: `explicit_${explicitType}`,
    };
  }

  // 4. Origem explícita gravada em custom_fields (resiliência pré-migração)
  if (EXPLICIT_CUSTOMER_ORIGINS.has(explicitOrigin)) {
    return {
      relationshipType: "customer",
      isQualifiedCustomer: true,
      isExcluded: false,
      reason: `origin_${explicitOrigin}`,
    };
  }

  // 5. Documento fiscal (CPF/CNPJ) preenchido indica cadastro real de cliente
  const cleanDoc = String(row.document || "").replace(/\D/g, "");
  if (cleanDoc.length >= 11) {
    return {
      relationshipType: "customer",
      isQualifiedCustomer: true,
      isExcluded: false,
      reason: "has_tax_document",
    };
  }

  // 6. Detecção de registros originados automaticamente de chat/WhatsApp ou leads
  const channel = String(row.channel || "").trim().toLowerCase();
  const notes = String(row.notes || "").trim().toLowerCase();
  const tags = Array.isArray(row.tags)
    ? row.tags.map((t) => String(t || "").trim().toLowerCase()).filter(Boolean)
    : [];
  const hasOnlyLeadOrChatTags =
    tags.length > 0 && tags.every((tag) => LEAD_ONLY_TAGS.has(tag));
  const looksLikeAutoLeadNote =
    notes.includes("contato criado a partir da oportunidade") ||
    notes.includes("contato originado via atendimento");

  if (
    row.hasActiveLead ||
    Number(row.lifetime_lead_count || 0) > 0 ||
    rfvStage === "opportunity" ||
    tags.includes("lead") ||
    tags.includes("lead omnichannel") ||
    looksLikeAutoLeadNote
  ) {
    // Se veio do chat sem oportunidade, é contato; se tem lead, é lead
    if (notes.includes("contato originado via atendimento") && !row.hasActiveLead && Number(row.lifetime_lead_count || 0) === 0) {
      return {
        relationshipType: "contact",
        isQualifiedCustomer: false,
        isExcluded: false,
        reason: "chat_auto_contact",
      };
    }
    return {
      relationshipType: "lead",
      isQualifiedCustomer: false,
      isExcluded: false,
      reason: "lead_pipeline_record",
    };
  }

  if (
    AUTO_CHAT_CHANNELS.has(channel) ||
    rfvStage === "unknown" ||
    hasOnlyLeadOrChatTags ||
    isSyntheticCustomerName(row.full_name || row.name)
  ) {
    return {
      relationshipType: "contact",
      isQualifiedCustomer: false,
      isExcluded: false,
      reason: "auto_chat_or_unqualified_contact",
    };
  }

  // 7. Cadastro direto/manual sem sinal de chat automático (ex: balcão, site, indicação, direto)
  return {
    relationshipType: "customer",
    isQualifiedCustomer: true,
    isExcluded: false,
    reason: "direct_customer_registration",
  };
}

export function isQualifiedCustomerRecord(
  row: CustomerQualificationCandidate | null | undefined,
): boolean {
  return classifyCustomerRecord(row).isQualifiedCustomer;
}

export function getRelationshipTypeLabelPt(type: CustomerRelationshipType): string {
  switch (type) {
    case "customer":
      return "Cliente";
    case "lead":
      return "Lead";
    case "contact":
      return "Contato Chat";
    case "non_client":
      return "Não-Cliente";
  }
}

export function isMissingColumnError(error: unknown, columnName: string): boolean {
  const err = error as { message?: string; code?: string; details?: string } | null;
  if (!err) return false;
  const code = String(err.code || "");
  const msg = `${err.message || ""} ${err.details || ""}`.toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    (msg.includes(columnName.toLowerCase()) &&
      (msg.includes("does not exist") ||
        msg.includes("could not find") ||
        msg.includes("schema cache")))
  );
}
