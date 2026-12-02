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
  app_markup_percent: z.number().min(0).max(100).nullable().optional(),
  agency_markup_percent: z.number().min(0).max(100).nullable().optional(),
  corporate_markup_percent: z.number().min(0).max(100).nullable().optional(),
  fare_pricing_mode: z.enum(['net', 'gross']).optional().default('net'),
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
    app_markup_percent: z.number().min(0).max(100).nullable().optional(),
    agency_markup_percent: z.number().min(0).max(100).nullable().optional(),
    corporate_markup_percent: z.number().min(0).max(100).nullable().optional(),
    fare_pricing_mode: z.enum(['net', 'gross']).optional(),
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
    assertStoreAccess(identity);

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
      app_markup_percent: data.app_markup_percent ?? null,
      agency_markup_percent: data.agency_markup_percent ?? null,
      corporate_markup_percent: data.corporate_markup_percent ?? null,
      fare_pricing_mode: data.fare_pricing_mode || 'net',
    };

    let { data: row, error } = await db
      .from('travel_suppliers')
      .insert(fullInsert as any)
      .select('*')
      .single();

    if (error && /app_markup_percent|agency_markup_percent|corporate_markup_percent|fare_pricing_mode/i.test(error.message)) {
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

    if (error && /app_markup_percent|agency_markup_percent|corporate_markup_percent|fare_pricing_mode/i.test(error.message)) {
      const {
        app_markup_percent: _a,
        agency_markup_percent: _b,
        corporate_markup_percent: _c,
        fare_pricing_mode: _d,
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
  fare_pricing_mode: 'net' | 'gross';
}

export const AgencyDefaultChannelMarkupsSchema = z.object({
  store_id: z.string().uuid().optional(),
  app_markup_percent: z.number().min(0).max(100),
  agency_markup_percent: z.number().min(0).max(100),
  corporate_markup_percent: z.number().min(0).max(100),
  fare_pricing_mode: z.enum(['net', 'gross']).default('net'),
});

const DEFAULT_AGENCY_CHANNEL_MARKUPS: AgencyDefaultChannelMarkupsDTO = {
  app_markup_percent: 12,
  agency_markup_percent: 14,
  corporate_markup_percent: 8,
  fare_pricing_mode: 'net',
};

function parseAgencyChannelMarkups(raw: unknown): AgencyDefaultChannelMarkupsDTO {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const toPct = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? v : fallback;
  return {
    app_markup_percent: toPct(obj.app_markup_percent, DEFAULT_AGENCY_CHANNEL_MARKUPS.app_markup_percent),
    agency_markup_percent: toPct(obj.agency_markup_percent, DEFAULT_AGENCY_CHANNEL_MARKUPS.agency_markup_percent),
    corporate_markup_percent: toPct(
      obj.corporate_markup_percent,
      DEFAULT_AGENCY_CHANNEL_MARKUPS.corporate_markup_percent,
    ),
    fare_pricing_mode: obj.fare_pricing_mode === 'gross' ? 'gross' : 'net',
  };
}

export const getAgencyDefaultChannelMarkupsFn = createServerFn({ method: 'GET' })
  .validator(z.object({ store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data }): Promise<AgencyDefaultChannelMarkupsDTO> => {
    const identity = await getServerIdentity();
    const storeId = data?.store_id || identity.store_id;
    if (!storeId) return { ...DEFAULT_AGENCY_CHANNEL_MARKUPS };
    assertStoreAccess(identity);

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
  fare_pricing_mode?: 'net' | 'gross' | null;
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
        matched?.fare_pricing_mode === 'gross' || matched?.fare_pricing_mode === 'net'
          ? matched.fare_pricing_mode
          : agencyDefaults?.fare_pricing_mode ?? 'net',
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
      assertStoreAccess(identity);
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
