import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { getServerIdentity, assertStoreAccess } from '@/lib/server-access';
import { getServerClient } from '@/lib/supabase';
import type { TravelSupplierDTO, SupplierKind } from '@/types/travel-suppliers';

const supplierKindEnum = z.enum([
  'operator',
  'consolidator',
  'hotel_chain',
  'hotel',
  'receptive',
  'transfer',
  'insurance',
  'car_rental',
  'airline',
  'visa',
  'other',
]);

export const ListTravelSuppliersSchema = z.object({
  store_id: z.string().uuid().optional(),
  kind: z.string().optional(),
}).optional();

export const CreateTravelSupplierSchema = z.object({
  store_id: z.string().uuid().optional(),
  name: z.string().min(2),
  legal_name: z.string().nullable().optional(),
  kind: supplierKindEnum.default('operator'),
  document: z.string().nullable().optional(),
  commission_rate: z.number().min(0).max(100).default(0),
  commission_enabled: z.boolean().optional().default(true),
  over_enabled: z.boolean().optional().default(true),
  auto_sync_financials_enabled: z.boolean().optional().default(true),
  auto_sync_commissions_enabled: z.boolean().optional().default(true),
  app_markup_percent: z.number().min(0).max(100).nullable().optional(),
  agency_markup_percent: z.number().min(0).max(100).nullable().optional(),
  corporate_markup_percent: z.number().min(0).max(100).nullable().optional(),
  fare_pricing_mode: z.enum(['net', 'gross', 'gross_plus_over']).optional().default('net'),
  over_markup_percent: z.number().min(0).max(100).nullable().optional(),
  base_agency_commission_pct: z.number().min(0).max(100).optional(),
  over_retention_pct_when_financed: z.number().min(0).max(100).optional(),
  billing_cycle: z.enum(['semanal', 'quinzenal', 'mensal', 'por_venda']).optional(),
  default_settlement_method: z.string().optional(),
  financial_email: z.string().email().nullable().optional().or(z.literal('')),
  nfse_required: z.boolean().optional(),
  max_card_installments: z.number().int().min(1).max(36).default(12),
  max_boleto_installments: z.number().int().min(1).max(36).default(12),
  card_interest_free: z.boolean().default(true),
  boleto_requires_downpayment: z.boolean().default(false),
  boleto_downpayment_pct: z.number().min(0).max(100).default(0),
  pix_discount_pct: z.number().min(0).max(100).default(0),
  allowed_payment_methods: z.array(z.string().min(1)).min(1).default(['pix', 'credit_card', 'boleto']),
  payment_terms_template: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  email: z.string().email().nullable().optional().or(z.literal('')),
  phone: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  country: z.string().default('Brasil'),
});

export const UpdateTravelSupplierSchema = z.object({
  id: z.string().uuid(),
  patch: z.object({
    name: z.string().min(2).optional(),
    legal_name: z.string().nullable().optional(),
    kind: supplierKindEnum.optional(),
    document: z.string().nullable().optional(),
    commission_rate: z.number().min(0).max(100).optional(),
    commission_enabled: z.boolean().optional(),
    over_enabled: z.boolean().optional(),
    auto_sync_financials_enabled: z.boolean().optional(),
    auto_sync_commissions_enabled: z.boolean().optional(),
    app_markup_percent: z.number().min(0).max(100).nullable().optional(),
    agency_markup_percent: z.number().min(0).max(100).nullable().optional(),
    corporate_markup_percent: z.number().min(0).max(100).nullable().optional(),
    fare_pricing_mode: z.enum(['net', 'gross', 'gross_plus_over']).optional(),
    over_markup_percent: z.number().min(0).max(100).nullable().optional(),
    base_agency_commission_pct: z.number().min(0).max(100).optional(),
    over_retention_pct_when_financed: z.number().min(0).max(100).optional(),
    billing_cycle: z.enum(['semanal', 'quinzenal', 'mensal', 'por_venda']).optional(),
    default_settlement_method: z.string().optional(),
    financial_email: z.string().nullable().optional().or(z.literal('')),
    nfse_required: z.boolean().optional(),
    max_card_installments: z.number().int().min(1).max(36).optional(),
    max_boleto_installments: z.number().int().min(1).max(36).optional(),
    card_interest_free: z.boolean().optional(),
    boleto_requires_downpayment: z.boolean().optional(),
    boleto_downpayment_pct: z.number().min(0).max(100).optional(),
    pix_discount_pct: z.number().min(0).max(100).optional(),
    allowed_payment_methods: z.array(z.string().min(1)).min(1).optional(),
    payment_terms_template: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
    email: z.string().nullable().optional().or(z.literal('')),
    phone: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    state: z.string().nullable().optional(),
    country: z.string().optional(),
  }),
});

export const listTravelSuppliers = createServerFn({ method: 'GET' })
  .validator(ListTravelSuppliersSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data?.store_id || identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    let q = db
      .from('travel_suppliers')
      .select('*')
      .eq('store_id', storeId)
      .order('name', { ascending: true });

    if (data?.kind && data.kind !== 'all') {
      q = q.eq('kind', data.kind);
    }

    const { data: rows, error } = await q;
    if (error) throw new Error('Erro ao listar fornecedores: ' + error.message);
    return (rows || []) as TravelSupplierDTO[];
  });

const SUPPLIER_WRITE_ROLES = ['owner', 'admin', 'manager', 'finance', 'gerente', 'financeiro', 'diretor'];

export const createTravelSupplier = createServerFn({ method: 'POST' })
  .validator(CreateTravelSupplierSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data.store_id || identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, SUPPLIER_WRITE_ROLES, storeId);

    const db = getServerClient();
    const effectiveBasePct = data.base_agency_commission_pct ?? data.commission_rate ?? 0;
    const baseInsert = {
      store_id: storeId,
      name: data.name,
      legal_name: data.legal_name || null,
      kind: data.kind || 'operator',
      document: data.document || null,
      commission_rate: effectiveBasePct,
      base_agency_commission_pct: effectiveBasePct,
      over_retention_pct_when_financed: data.over_retention_pct_when_financed ?? 0,
      billing_cycle: data.billing_cycle || 'mensal',
      default_settlement_method: data.default_settlement_method || 'fatura_abatida',
      financial_email: data.financial_email || null,
      nfse_required: data.nfse_required ?? true,
      max_card_installments: data.max_card_installments ?? 12,
      max_boleto_installments: data.max_boleto_installments ?? 12,
      card_interest_free: data.card_interest_free ?? true,
      boleto_requires_downpayment: data.boleto_requires_downpayment ?? false,
      boleto_downpayment_pct: data.boleto_downpayment_pct ?? 0,
      pix_discount_pct: data.pix_discount_pct ?? 0,
      allowed_payment_methods: data.allowed_payment_methods ?? ['pix', 'credit_card', 'boleto'],
      payment_terms_template: data.payment_terms_template || null,
      notes: data.notes || null,
      email: data.email || null,
      phone: data.phone || null,
      city: data.city || null,
      state: data.state || null,
      country: data.country || 'Brasil',
    };

    const fullInsert = {
      ...baseInsert,
      commission_enabled: data.commission_enabled ?? true,
      over_enabled: data.over_enabled ?? true,
      auto_sync_financials_enabled: data.auto_sync_financials_enabled ?? true,
      auto_sync_commissions_enabled: data.auto_sync_commissions_enabled ?? true,
      app_markup_percent: data.app_markup_percent ?? null,
      agency_markup_percent: data.agency_markup_percent ?? null,
      corporate_markup_percent: data.corporate_markup_percent ?? null,
      fare_pricing_mode: data.fare_pricing_mode || 'net',
      over_markup_percent: data.over_markup_percent ?? null,
    };

    let { data: row, error } = await db
      .from('travel_suppliers')
      .insert(fullInsert as any)
      .select('*')
      .single();

    if (
      error &&
      /app_markup_percent|agency_markup_percent|corporate_markup_percent|fare_pricing_mode|over_markup_percent|commission_enabled|over_enabled|auto_sync_/i.test(
        error.message,
      )
    ) {
      const retry = await db
        .from('travel_suppliers')
        .insert(baseInsert as any)
        .select('*')
        .single();
      row = retry.data;
      error = retry.error;
    }

    if (error) throw new Error('Erro ao cadastrar fornecedor: ' + error.message);
    return row as TravelSupplierDTO;
  });

export const updateTravelSupplier = createServerFn({ method: 'POST' })
  .validator(UpdateTravelSupplierSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, SUPPLIER_WRITE_ROLES, storeId);

    const db = getServerClient();
    const patchPayload: Record<string, any> = {
      ...data.patch,
      updated_at: new Date().toISOString(),
    };
    if (data.patch.commission_rate !== undefined && data.patch.base_agency_commission_pct === undefined) {
      patchPayload.base_agency_commission_pct = data.patch.commission_rate;
    }
    let { data: row, error } = await db
      .from('travel_suppliers')
      .update(patchPayload)
      .eq('id', data.id)
      .eq('store_id', storeId)
      .select('*')
      .single();

    if (
      error &&
      /app_markup_percent|agency_markup_percent|corporate_markup_percent|fare_pricing_mode|over_markup_percent|commission_enabled|over_enabled|auto_sync_/i.test(
        error.message,
      )
    ) {
      const {
        app_markup_percent: _a,
        agency_markup_percent: _b,
        corporate_markup_percent: _c,
        fare_pricing_mode: _d,
        over_markup_percent: _e,
        commission_enabled: _ce,
        over_enabled: _oe,
        auto_sync_financials_enabled: _asf,
        auto_sync_commissions_enabled: _asc,
        ...legacyPatch
      } = patchPayload;
      const retry = await db
        .from('travel_suppliers')
        .update(legacyPatch)
        .eq('id', data.id)
        .eq('store_id', storeId)
        .select('*')
        .single();
      row = retry.data;
      error = retry.error;
    }

    if (error) throw new Error('Erro ao atualizar fornecedor: ' + error.message);
    return row as TravelSupplierDTO;
  });

export interface AgencyDefaultChannelMarkupsDTO {
  app_markup_percent: number;
  agency_markup_percent: number;
  corporate_markup_percent: number;
  fare_pricing_mode: 'net' | 'gross' | 'gross_plus_over';
  over_markup_percent?: number;
}

export const AgencyDefaultChannelMarkupsSchema = z.object({
  store_id: z.string().uuid().optional(),
  app_markup_percent: z.number().min(0).max(100),
  agency_markup_percent: z.number().min(0).max(100),
  corporate_markup_percent: z.number().min(0).max(100),
  fare_pricing_mode: z.enum(['net', 'gross', 'gross_plus_over']).default('net'),
  over_markup_percent: z.number().min(0).max(100).optional().default(0),
});

const DEFAULT_AGENCY_CHANNEL_MARKUPS: AgencyDefaultChannelMarkupsDTO = {
  app_markup_percent: 12,
  agency_markup_percent: 14,
  corporate_markup_percent: 8,
  fare_pricing_mode: 'net',
  over_markup_percent: 0,
};

function parseAgencyChannelMarkups(raw: unknown): AgencyDefaultChannelMarkupsDTO {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const toPct = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? v : fallback;
  const mode =
    obj.fare_pricing_mode === 'gross' || obj.fare_pricing_mode === 'gross_plus_over'
      ? obj.fare_pricing_mode
      : 'net';
  return {
    app_markup_percent: toPct(obj.app_markup_percent, DEFAULT_AGENCY_CHANNEL_MARKUPS.app_markup_percent),
    agency_markup_percent: toPct(obj.agency_markup_percent, DEFAULT_AGENCY_CHANNEL_MARKUPS.agency_markup_percent),
    corporate_markup_percent: toPct(
      obj.corporate_markup_percent,
      DEFAULT_AGENCY_CHANNEL_MARKUPS.corporate_markup_percent,
    ),
    fare_pricing_mode: mode,
    over_markup_percent: toPct(obj.over_markup_percent, 0),
  };
}

export const getAgencyDefaultChannelMarkupsFn = createServerFn({ method: 'GET' })
  .validator(z.object({ store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data }): Promise<AgencyDefaultChannelMarkupsDTO> => {
    const identity = await getServerIdentity();
    const storeId = data?.store_id || identity.store_id;
    if (!storeId) return { ...DEFAULT_AGENCY_CHANNEL_MARKUPS };
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: storeRow } = await db
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();

    const settings = (storeRow?.settings as Record<string, unknown> | null) || {};
    return parseAgencyChannelMarkups(settings.travel_channel_markups);
  });

export const saveAgencyDefaultChannelMarkupsFn = createServerFn({ method: 'POST' })
  .validator(AgencyDefaultChannelMarkupsSchema)
  .handler(async ({ data }): Promise<AgencyDefaultChannelMarkupsDTO> => {
    const identity = await getServerIdentity();
    const storeId = data.store_id || identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, SUPPLIER_WRITE_ROLES, storeId);

    const db = getServerClient();
    const { data: storeRow, error: readErr } = await db
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();
    if (readErr) throw new Error('Erro ao ler configurações da agência: ' + readErr.message);

    const currentSettings =
      storeRow?.settings && typeof storeRow.settings === 'object'
        ? (storeRow.settings as Record<string, unknown>)
        : {};
    const nextPolicy: AgencyDefaultChannelMarkupsDTO = {
      app_markup_percent: data.app_markup_percent,
      agency_markup_percent: data.agency_markup_percent,
      corporate_markup_percent: data.corporate_markup_percent,
      fare_pricing_mode: data.fare_pricing_mode,
      over_markup_percent: data.over_markup_percent ?? 0,
    };

    const { error: updateErr } = await db
      .from('stores')
      .update({
        settings: {
          ...currentSettings,
          travel_channel_markups: nextPolicy,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', storeId);

    if (updateErr) throw new Error('Erro ao salvar política padrão de markup: ' + updateErr.message);
    return nextPolicy;
  });

export interface TravelCommercialPolicyDTO {
  consultant_max_discount_pct: number;
  manager_max_discount_pct: number;
  min_agency_margin_pct: number;
  min_agency_margin_cents: number;
  require_discount_reason: boolean;
  allow_pix_supplier_subsidy_without_approval: boolean;
}

const DEFAULT_COMMERCIAL_POLICY: TravelCommercialPolicyDTO = {
  consultant_max_discount_pct: 3,
  manager_max_discount_pct: 8,
  min_agency_margin_pct: 5,
  min_agency_margin_cents: 10000,
  require_discount_reason: true,
  allow_pix_supplier_subsidy_without_approval: true,
};

export const TravelCommercialPolicySchema = z.object({
  store_id: z.string().uuid().optional(),
  consultant_max_discount_pct: z.number().min(0).max(100),
  manager_max_discount_pct: z.number().min(0).max(100),
  min_agency_margin_pct: z.number().min(0).max(100),
  min_agency_margin_cents: z.number().int().min(0),
  require_discount_reason: z.boolean().default(true),
  allow_pix_supplier_subsidy_without_approval: z.boolean().default(true),
});

function parseCommercialPolicy(raw: unknown): TravelCommercialPolicyDTO {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const toPct = (v: unknown, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? v : fb;
  const toInt = (v: unknown, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : fb;
  return {
    consultant_max_discount_pct: toPct(obj.consultant_max_discount_pct, DEFAULT_COMMERCIAL_POLICY.consultant_max_discount_pct),
    manager_max_discount_pct: toPct(obj.manager_max_discount_pct, DEFAULT_COMMERCIAL_POLICY.manager_max_discount_pct),
    min_agency_margin_pct: toPct(obj.min_agency_margin_pct, DEFAULT_COMMERCIAL_POLICY.min_agency_margin_pct),
    min_agency_margin_cents: toInt(obj.min_agency_margin_cents, DEFAULT_COMMERCIAL_POLICY.min_agency_margin_cents),
    require_discount_reason:
      typeof obj.require_discount_reason === 'boolean'
        ? obj.require_discount_reason
        : DEFAULT_COMMERCIAL_POLICY.require_discount_reason,
    allow_pix_supplier_subsidy_without_approval:
      typeof obj.allow_pix_supplier_subsidy_without_approval === 'boolean'
        ? obj.allow_pix_supplier_subsidy_without_approval
        : DEFAULT_COMMERCIAL_POLICY.allow_pix_supplier_subsidy_without_approval,
  };
}

export const getTravelCommercialPolicyFn = createServerFn({ method: 'GET' })
  .validator(z.object({ store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data }): Promise<TravelCommercialPolicyDTO> => {
    const identity = await getServerIdentity();
    const storeId = data?.store_id || identity.store_id;
    if (!storeId) return { ...DEFAULT_COMMERCIAL_POLICY };
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: storeRow } = await db
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();

    const settings = (storeRow?.settings as Record<string, unknown> | null) || {};
    return parseCommercialPolicy(settings.travel_commercial_policy);
  });

export const saveTravelCommercialPolicyFn = createServerFn({ method: 'POST' })
  .validator(TravelCommercialPolicySchema)
  .handler(async ({ data }): Promise<TravelCommercialPolicyDTO> => {
    const identity = await getServerIdentity();
    const storeId = data.store_id || identity.store_id;
    if (!storeId) throw new Error('Loja não selecionada.');
    assertStoreAccess(identity, SUPPLIER_WRITE_ROLES, storeId);

    const db = getServerClient();
    const { data: storeRow, error: readErr } = await db
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();
    if (readErr) throw new Error('Erro ao ler configurações comerciais: ' + readErr.message);

    const currentSettings =
      storeRow?.settings && typeof storeRow.settings === 'object'
        ? (storeRow.settings as Record<string, unknown>)
        : {};
    const nextPolicy: TravelCommercialPolicyDTO = {
      consultant_max_discount_pct: data.consultant_max_discount_pct,
      manager_max_discount_pct: Math.max(data.consultant_max_discount_pct, data.manager_max_discount_pct),
      min_agency_margin_pct: data.min_agency_margin_pct,
      min_agency_margin_cents: data.min_agency_margin_cents,
      require_discount_reason: data.require_discount_reason,
      allow_pix_supplier_subsidy_without_approval: data.allow_pix_supplier_subsidy_without_approval,
    };

    const { error: updateErr } = await db
      .from('stores')
      .update({
        settings: {
          ...currentSettings,
          travel_commercial_policy: nextPolicy,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', storeId);

    if (updateErr) throw new Error('Erro ao salvar política comercial: ' + updateErr.message);
    return nextPolicy;
  });

export interface TravelDiscountAuditSummaryDTO {
  total_proposals_analyzed: number;
  proposals_with_discount: number;
  total_sold_cents: number;
  total_discount_cents: number;
  supplier_funded_discount_cents: number;
  agency_funded_discount_cents: number;
  agent_funded_discount_cents: number;
  avg_discount_pct: number;
  policy_exceptions_count: number;
  recent_exceptions: Array<{
    proposal_id: string;
    title: string;
    client_name: string;
    total_discount_cents: number;
    policy_status: string;
    violations: string[];
    updated_at: string;
  }>;
}

export const getTravelDiscountAuditFn = createServerFn({ method: 'GET' })
  .validator(z.object({ store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data }): Promise<TravelDiscountAuditSummaryDTO> => {
    const identity = await getServerIdentity();
    const storeId = data?.store_id || identity.store_id;
    if (!storeId) {
      return {
        total_proposals_analyzed: 0,
        proposals_with_discount: 0,
        total_sold_cents: 0,
        total_discount_cents: 0,
        supplier_funded_discount_cents: 0,
        agency_funded_discount_cents: 0,
        agent_funded_discount_cents: 0,
        avg_discount_pct: 0,
        policy_exceptions_count: 0,
        recent_exceptions: [],
      };
    }
    assertStoreAccess(identity, undefined, storeId);

    const db = getServerClient();
    const { data: rows } = await db
      .from('travel_proposals')
      .select('id, title, client_name, pricing, custom_fields, updated_at')
      .eq('store_id', storeId)
      .order('updated_at', { ascending: false })
      .limit(200);

    const list = Array.isArray(rows) ? rows : [];
    let proposalsWithDiscount = 0;
    let totalSoldCents = 0;
    let totalDiscountCents = 0;
    let supplierFundedCents = 0;
    let agencyFundedCents = 0;
    let agentFundedCents = 0;
    let exceptionsCount = 0;
    const recentExceptions: TravelDiscountAuditSummaryDTO['recent_exceptions'] = [];

    for (const r of list) {
      const pricing = (r.pricing && typeof r.pricing === 'object' ? r.pricing : {}) as Record<string, any>;
      const cf = (r.custom_fields && typeof r.custom_fields === 'object' ? r.custom_fields : {}) as Record<string, any>;
      const internal = (cf.internal_pricing || pricing.internal_pricing || null) as Record<string, any> | null;

      const sold = Number(pricing.total_price_cents || pricing.final_total_cents || 0);
      const disc = Number(internal?.total_discount_cents ?? pricing.discount_cents ?? 0);
      if (sold > 0) totalSoldCents += sold;
      if (disc > 0) {
        proposalsWithDiscount += 1;
        totalDiscountCents += disc;
      }
      if (internal) {
        supplierFundedCents += Number(internal.supplier_funded_discount_cents || 0);
        agencyFundedCents += Number(internal.agency_funded_discount_cents || 0);
        agentFundedCents += Number(internal.agent_funded_discount_cents || 0);
        const pStatus = String(internal.policy_status || 'within_policy');
        if (pStatus !== 'within_policy') {
          exceptionsCount += 1;
          if (recentExceptions.length < 10) {
            recentExceptions.push({
              proposal_id: String(r.id),
              title: String(r.title || 'Proposta'),
              client_name: String(r.client_name || 'Cliente'),
              total_discount_cents: disc,
              policy_status: pStatus,
              violations: Array.isArray(internal.policy_violations) ? internal.policy_violations : [],
              updated_at: String(r.updated_at || ''),
            });
          }
        }
      } else if (disc > 0) {
        agencyFundedCents += disc;
      }
    }

    const grossRef = totalSoldCents + totalDiscountCents;
    const avgDiscountPct = grossRef > 0 ? Math.round((totalDiscountCents / grossRef) * 10000) / 100 : 0;

    return {
      total_proposals_analyzed: list.length,
      proposals_with_discount: proposalsWithDiscount,
      total_sold_cents: totalSoldCents,
      total_discount_cents: totalDiscountCents,
      supplier_funded_discount_cents: supplierFundedCents,
      agency_funded_discount_cents: agencyFundedCents,
      agent_funded_discount_cents: agentFundedCents,
      avg_discount_pct: avgDiscountPct,
      policy_exceptions_count: exceptionsCount,
      recent_exceptions: recentExceptions,
    };
  });

/**
 * Carrega a política comercial de markups por canal e regime tarifário (net/gross)
 * cadastrada em `travel_suppliers` para a operadora/fornecedor da loja, com fallback
 * automático para a política padrão da agência em `stores.settings.travel_channel_markups`.
 */
export async function loadSupplierMarkupPolicyForStore(
  db: any,
  storeId: string,
  operatorHint?: string | null,
): Promise<{
  app_markup_percent?: number | null;
  agency_markup_percent?: number | null;
  corporate_markup_percent?: number | null;
  fare_pricing_mode?: 'net' | 'gross' | 'gross_plus_over' | null;
  over_markup_percent?: number | null;
  commission_rate?: number | null;
} | null> {
  try {
    const [suppliersRes, storeRes] = await Promise.all([
      db
        .from('travel_suppliers')
        .select('name, kind, commission_rate, app_markup_percent, agency_markup_percent, corporate_markup_percent, fare_pricing_mode')
        .eq('store_id', storeId)
        .eq('is_active', true)
        .limit(50),
      db
        .from('stores')
        .select('settings')
        .eq('id', storeId)
        .maybeSingle(),
    ]);

    const rows = Array.isArray(suppliersRes?.data) ? suppliersRes.data : [];
    const storeSettings =
      storeRes?.data?.settings && typeof storeRes.data.settings === 'object'
        ? (storeRes.data.settings as Record<string, unknown>)
        : {};
    const agencyDefaults = storeSettings.travel_channel_markups
      ? parseAgencyChannelMarkups(storeSettings.travel_channel_markups)
      : null;

    const hint = String(operatorHint || '').toLowerCase().replace(/^infotravel_/, '').trim();
    const matched =
      (hint
        ? rows.find((r: any) => String(r.name || '').toLowerCase().includes(hint))
        : null) ||
      rows.find(
        (r: any) =>
          typeof r.app_markup_percent === 'number' ||
          typeof r.agency_markup_percent === 'number' ||
          typeof r.corporate_markup_percent === 'number',
      ) ||
      null;

    if (!matched && !agencyDefaults) return null;

    return {
      app_markup_percent:
        typeof matched?.app_markup_percent === 'number'
          ? matched.app_markup_percent
          : agencyDefaults?.app_markup_percent ?? null,
      agency_markup_percent:
        typeof matched?.agency_markup_percent === 'number'
          ? matched.agency_markup_percent
          : agencyDefaults?.agency_markup_percent ?? null,
      corporate_markup_percent:
        typeof matched?.corporate_markup_percent === 'number'
          ? matched.corporate_markup_percent
          : agencyDefaults?.corporate_markup_percent ?? null,
      fare_pricing_mode:
        matched?.fare_pricing_mode === 'gross' ||
        matched?.fare_pricing_mode === 'net' ||
        matched?.fare_pricing_mode === 'gross_plus_over'
          ? matched.fare_pricing_mode
          : agencyDefaults?.fare_pricing_mode ?? 'net',
      over_markup_percent:
        typeof (matched as any)?.over_markup_percent === 'number'
          ? (matched as any).over_markup_percent
          : agencyDefaults?.over_markup_percent ?? 0,
      commission_rate: typeof matched?.commission_rate === 'number' ? matched.commission_rate : null,
    };
  } catch {
    return null;
  }
}

export const deleteTravelSupplier = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = identity.store_id;
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, SUPPLIER_WRITE_ROLES, storeId);

    const db = getServerClient();
    const { error } = await db
      .from('travel_suppliers')
      .delete()
      .eq('id', data.id)
      .eq('store_id', storeId);

    if (error) throw new Error('Erro ao remover fornecedor: ' + error.message);
    return { success: true };
  });

export const searchTravelSuppliers = createServerFn({ method: 'GET' })
  .validator(z.object({ search: z.string(), kind: z.string().optional() }))
  .handler(async ({ data }) => {
    try {
      const identity = await getServerIdentity();
      const storeId = identity.store_id;
      if (!storeId) return [];
      assertStoreAccess(identity, undefined, storeId);
      const db = getServerClient();

      let q = db
        .from('travel_suppliers')
        .select('id, name, kind, city, country, phone, email, commission_rate')
        .eq('store_id', storeId)
        .ilike('name', `%${data.search}%`)
        .order('name')
        .limit(10);

      if (data.kind && data.kind !== 'all') {
        q = q.eq('kind', data.kind);
      }

      const { data: rows, error } = await q;
      if (error) throw new Error('Erro ao buscar fornecedores: ' + error.message);
      return rows || [];
    } catch (err: any) {
      throw new Error(err?.message || 'Erro ao buscar fornecedores.');
    }
  });
