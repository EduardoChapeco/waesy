import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { assertStoreAccess, getServerIdentity } from "@/lib/server-access";
import { STAFF_ROLES } from "@/lib/identity-core";

export const FINANCIAL_ACCOUNT_TYPES = [
  "cash_drawer",
  "bank_account",
  "pix_account",
  "card_machine",
  "operator_direct",
  "operator_billed",
] as const;

export type FinancialAccountType = (typeof FINANCIAL_ACCOUNT_TYPES)[number];

export const SETTLEMENT_CHANNELS = [
  "dinheiro",
  "pix",
  "cartao_credito",
  "cartao_debito",
  "transferencia",
  "boleto",
  "faturado",
] as const;

export type SettlementChannel = (typeof SETTLEMENT_CHANNELS)[number];

export interface StoreFinancialAccountDTO {
  id: string;
  store_id: string;
  name: string;
  account_type: FinancialAccountType;
  custody_holder: "agency" | "operator";
  settlement_channel: SettlementChannel;
  bank_name: string | null;
  agency_number: string | null;
  account_number: string | null;
  pix_key: string | null;
  linked_cash_register_required: boolean;
  allow_manual_entry: boolean;
  is_default: boolean;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

const FINANCE_ADMIN_ROLES = [
  "owner",
  "admin",
  "proprietario",
  "manager",
  "gerente",
  "diretor",
  "finance",
  "financeiro",
];

const DEFAULT_ACCOUNT_PRESETS: Array<Omit<StoreFinancialAccountDTO, "id" | "store_id" | "created_at" | "updated_at">> = [
  {
    name: "Caixa Balcão (Dinheiro)",
    account_type: "cash_drawer",
    custody_holder: "agency",
    settlement_channel: "dinheiro",
    bank_name: null,
    agency_number: null,
    account_number: null,
    pix_key: null,
    linked_cash_register_required: true,
    allow_manual_entry: true,
    is_default: true,
    is_active: true,
    notes: "Caixa físico da agência vinculado ao turno aberto.",
  },
  {
    name: "Conta Bancária / Pix Agência",
    account_type: "pix_account",
    custody_holder: "agency",
    settlement_channel: "pix",
    bank_name: "Conta Principal",
    agency_number: null,
    account_number: null,
    pix_key: null,
    linked_cash_register_required: false,
    allow_manual_entry: true,
    is_default: false,
    is_active: true,
    notes: "Recebimentos via Pix ou TED na conta bancária da agência.",
  },
  {
    name: "Maquininha / Cartão Agência",
    account_type: "card_machine",
    custody_holder: "agency",
    settlement_channel: "cartao_credito",
    bank_name: null,
    agency_number: null,
    account_number: null,
    pix_key: null,
    linked_cash_register_required: false,
    allow_manual_entry: true,
    is_default: false,
    is_active: true,
    notes: "Passado na máquina/link da própria agência.",
  },
  {
    name: "Cartão Direto na Operadora",
    account_type: "operator_direct",
    custody_holder: "operator",
    settlement_channel: "cartao_credito",
    bank_name: null,
    agency_number: null,
    account_number: null,
    pix_key: null,
    linked_cash_register_required: false,
    allow_manual_entry: false,
    is_default: false,
    is_active: true,
    notes: "Cliente paga direto à operadora; agência recebe comissão + over.",
  },
  {
    name: "Faturado / Boleto Operadora",
    account_type: "operator_billed",
    custody_holder: "operator",
    settlement_channel: "faturado",
    bank_name: null,
    agency_number: null,
    account_number: null,
    pix_key: null,
    linked_cash_register_required: false,
    allow_manual_entry: false,
    is_default: false,
    is_active: true,
    notes: "Faturado contra a agência; gera boleto/título em Contas a Pagar à Operadora.",
  },
];

export async function ensureStoreFinancialAccountsSeeded(
  supabase: ReturnType<typeof getServerClient>,
  storeId: string,
  actorProfileId?: string | null,
): Promise<StoreFinancialAccountDTO[]> {
  const { data: existing, error } = await supabase
    .from("store_financial_accounts")
    .select("*")
    .eq("store_id", storeId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`Erro ao carregar contas financeiras: ${error.message}`);
  }

  if (existing && existing.length > 0) {
    return existing as StoreFinancialAccountDTO[];
  }

  const rowsToInsert = DEFAULT_ACCOUNT_PRESETS.map((preset) => ({
    ...preset,
    store_id: storeId,
    created_by: actorProfileId || null,
  }));

  const { data: inserted, error: insertErr } = await supabase
    .from("store_financial_accounts")
    .insert(rowsToInsert)
    .select("*");

  if (insertErr) {
    throw new Error(`Erro ao inicializar contas financeiras padrão: ${insertErr.message}`);
  }

  return (inserted || []) as StoreFinancialAccountDTO[];
}

export async function assertActiveStoreFinancialAccount(
  supabase: ReturnType<typeof getServerClient>,
  storeId: string,
  accountId: string,
): Promise<StoreFinancialAccountDTO> {
  const { data, error } = await supabase
    .from("store_financial_accounts")
    .select("*")
    .eq("id", accountId)
    .eq("store_id", storeId)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !data) {
    throw new Error("Conta/meio financeiro inválido, inativo ou não pertence a esta agência.");
  }
  return data as StoreFinancialAccountDTO;
}

export const ListFinancialAccountsSchema = z.object({
  includeInactive: z.boolean().optional(),
});

export const listStoreFinancialAccountsFn = createServerFn({ method: "GET" })
  .validator(ListFinancialAccountsSchema.optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, STAFF_ROLES);
    const supabase = getServerClient();

    const allAccounts = await ensureStoreFinancialAccountsSeeded(supabase, identity.store_id, identity.id);
    if (data?.includeInactive) {
      return allAccounts;
    }
    return allAccounts.filter((acc) => acc.is_active);
  });

export const SaveFinancialAccountSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Informe o nome da conta/meio."),
  account_type: z.enum(FINANCIAL_ACCOUNT_TYPES),
  custody_holder: z.enum(["agency", "operator"]),
  settlement_channel: z.enum(SETTLEMENT_CHANNELS),
  bank_name: z.string().trim().max(120).optional().nullable(),
  agency_number: z.string().trim().max(40).optional().nullable(),
  account_number: z.string().trim().max(60).optional().nullable(),
  pix_key: z.string().trim().max(160).optional().nullable(),
  linked_cash_register_required: z.boolean().default(false),
  allow_manual_entry: z.boolean().default(true),
  is_default: z.boolean().default(false),
  is_active: z.boolean().default(true),
  notes: z.string().trim().max(400).optional().nullable(),
});

export const saveStoreFinancialAccountFn = createServerFn({ method: "POST" })
  .validator(SaveFinancialAccountSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, FINANCE_ADMIN_ROLES);
    const supabase = getServerClient();

    if (data.is_default) {
      await supabase
        .from("store_financial_accounts")
        .update({ is_default: false })
        .eq("store_id", identity.store_id);
    }

    const payload = {
      store_id: identity.store_id,
      name: data.name,
      account_type: data.account_type,
      custody_holder: data.custody_holder,
      settlement_channel: data.settlement_channel,
      bank_name: data.bank_name || null,
      agency_number: data.agency_number || null,
      account_number: data.account_number || null,
      pix_key: data.pix_key || null,
      linked_cash_register_required: data.linked_cash_register_required,
      allow_manual_entry: data.allow_manual_entry,
      is_default: data.is_default,
      is_active: data.is_active,
      notes: data.notes || null,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await supabase
        .from("store_financial_accounts")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", identity.store_id)
        .select("*")
        .single();
      if (error) throw new Error(`Erro ao atualizar conta financeira: ${error.message}`);
      return updated as StoreFinancialAccountDTO;
    }

    const { data: inserted, error } = await supabase
      .from("store_financial_accounts")
      .insert({ ...payload, created_by: identity.id })
      .select("*")
      .single();
    if (error) throw new Error(`Erro ao cadastrar conta financeira: ${error.message}`);
    return inserted as StoreFinancialAccountDTO;
  });

export const ToggleFinancialAccountSchema = z.object({
  id: z.string().uuid(),
  is_active: z.boolean(),
});

export const toggleStoreFinancialAccountFn = createServerFn({ method: "POST" })
  .validator(ToggleFinancialAccountSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, FINANCE_ADMIN_ROLES);
    const supabase = getServerClient();

    const { data: updated, error } = await supabase
      .from("store_financial_accounts")
      .update({ is_active: data.is_active, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("store_id", identity.store_id)
      .select("*")
      .single();

    if (error) throw new Error(`Erro ao alterar status da conta financeira: ${error.message}`);
    return updated as StoreFinancialAccountDTO;
  });
