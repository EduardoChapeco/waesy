/**
 * BFF Server Functions para Pacotes de Serviços, Passes de Aulas e Multi-Agenda
 * Conectado às tabelas service_packages, customer_service_passes, service_pass_ledger, booking_appointments, orders
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { resolveTenantStoreId } from "@/lib/server-access";
import { calculateStockDeduction } from "@/lib/inventory/unit-consumption";
import {
  PAYMENT_METHODS,
  normalizePaymentMethod,
  toCashRegisterMethod,
  validateTenders,
  type PaymentTender,
} from "@/lib/payments/tender";

// --- SCHEMAS ---

export const ServicePackageItemSchema = z.object({
  id: z.string().uuid().optional(),
  item_type: z.enum(["service", "product", "custom"]),
  service_id: z.string().uuid().nullable().optional(),
  product_id: z.string().uuid().nullable().optional(),
  custom_title: z.string().nullable().optional(),
  custom_description: z.string().nullable().optional(),
  custom_image_url: z.string().nullable().optional(),
  quantity: z.number().int().min(1).default(1),
  original_price_cents: z.number().int().min(0).default(0),
  combo_price_cents: z.number().int().min(0).default(0),
  sort_order: z.number().int().min(0).default(0),
});

export const PackageCustomizationOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  price_delta_cents: z.number().int().default(0),
});

export const PackageCustomizationGroupSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  required: z.boolean().default(false),
  max_select: z.number().int().min(1).default(1),
  options: z.array(PackageCustomizationOptionSchema).default([]),
});

export const AllowedPaymentMethodEnum = z.enum(["pix", "credit_card", "cash", "carne", "manual"]);

export const ServicePackageSchema = z.object({
  id: z.string().uuid().optional(),
  service_id: z.string().uuid().nullable().optional(),
  slug: z.string().nullable().optional(),
  package_type: z.enum(["credits", "combo", "subscription"]).default("credits"),
  title: z.string().min(2, "Título é obrigatório"),
  description: z.string().nullable().optional(),
  cover_image_url: z.string().nullable().optional(),
  gallery_urls: z.array(z.string()).default([]),
  video_url: z.string().nullable().optional(),
  total_credits: z.number().int().min(1, "Deve ter pelo menos 1 crédito/sessão").default(1),
  original_price_cents: z.number().int().min(0).nullable().optional(),
  price_cents: z.number().int().min(0, "Preço inválido"),
  badge_label: z.string().nullable().optional(),
  validity_days: z.number().int().min(1).default(30),
  is_recurring: z.boolean().default(false),
  allow_subscription: z.boolean().default(false),
  recurrence_interval: z.enum(["weekly", "biweekly", "monthly"]).default("monthly"),
  subscription_billing_cycle: z.enum(["weekly", "biweekly", "monthly", "quarterly", "yearly"]).default("monthly"),
  allowed_payment_methods: z.array(AllowedPaymentMethodEnum).default(["pix", "credit_card"]),
  customization_groups: z.array(PackageCustomizationGroupSchema).default([]),
  niche_tags: z.array(z.string()).default([]),
  highlights: z.array(z.string()).default([]),
  faq_items: z
    .array(z.object({ question: z.string().min(1), answer: z.string().min(1) }))
    .default([]),
  rules_summary: z.string().nullable().optional(),
  cms_sections: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        body: z.string(),
        section_type: z.enum(["text", "checklist", "benefit", "warning"]).default("text"),
      }),
    )
    .default([]),
  items: z.array(ServicePackageItemSchema).default([]),
  max_reschedules_per_credit: z.number().int().default(2),
  is_active: z.boolean().default(true),
});

export const ManageCustomerSubscriptionSchema = z.object({
  recurrence_id: z.string().uuid(),
  action: z.enum(["pause", "resume", "cancel", "change_payment_method"]),
  payment_method: AllowedPaymentMethodEnum.optional(),
});

export const BookWithPassSchema = z.object({
  pass_id: z.string().uuid(),
  scheduled_at: z.string().datetime(),
  resource_id: z.string().uuid().optional(),
  guest_name: z.string().optional(),
  guest_phone: z.string().optional(),
  notes: z.string().optional(),
});

export const AdjustPassCreditsSchema = z.object({
  pass_id: z.string().uuid(),
  credits_delta: z.number().int().refine((val) => val !== 0, "O delta deve ser diferente de zero"),
  reason: z.string().min(3, "Justificativa obrigatória para auditoria"),
});

export const MarkAppointmentNoShowSchema = z.object({
  appointment_id: z.string().uuid(),
  penalty_applied: z.boolean().default(true),
  reason: z.string().optional(),
});

// --- HELPER DTO TYPES ---

export interface CustomerPassEnrichedDTO {
  id: string;
  store_id: string;
  customer_id: string;
  package_id: string | null;
  order_id: string | null;
  total_credits: number;
  remaining_credits: number;
  reserved_credits: number;
  completed_credits: number;
  available_credits: number;
  expires_at: string;
  status: "active" | "exhausted" | "expired" | "paused";
  auto_renew: boolean;
  package_snapshot: {
    title: string;
    description: string | null;
    service_id?: string;
    service_title?: string;
    duration_minutes?: number;
    price_cents: number;
    validity_days: number;
    total_credits: number;
  } | null;
  unit_price_cents: number | null;
  notes: string | null;
  created_at: string;
  service_packages?: {
    id: string;
    title: string;
    description: string | null;
    validity_days: number;
    booking_services?: {
      id: string;
      title: string;
      duration_minutes: number;
    } | null;
  } | null;
  stores?: {
    id: string;
    name: string;
    slug: string;
    avatar_url: string | null;
  } | null;
  customer_profile?: {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
    email: string | null;
    phone: string | null;
  } | null;
  upcoming_appointments: Array<{
    id: string;
    scheduled_at: string;
    status: string;
    session_number: number | null;
    check_in_at: string | null;
    notes: string | null;
  }>;
  service_pass_ledger: Array<{
    id: string;
    movement_type: string;
    credits_delta: number;
    balance_after: number;
    reason: string | null;
    created_at: string;
  }>;
}

function slugifyPackageTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function addBillingCycleToDate(base: Date, cycle: string): Date {
  const next = new Date(base);
  switch (cycle) {
    case "weekly":
      next.setDate(next.getDate() + 7);
      break;
    case "biweekly":
      next.setDate(next.getDate() + 14);
      break;
    case "quarterly":
      next.setMonth(next.getMonth() + 3);
      break;
    case "yearly":
      next.setFullYear(next.getFullYear() + 1);
      break;
    case "monthly":
    default:
      next.setMonth(next.getMonth() + 1);
      break;
  }
  return next;
}

function extractSortedProductMediaUrls(product: any): string[] {
  const media = Array.isArray(product?.product_media) ? [...product.product_media] : [];
  return media
    .sort((a: any, b: any) => Number(a?.sort_order ?? 0) - Number(b?.sort_order ?? 0))
    .map((m: any) => String(m?.url || "").trim())
    .filter(Boolean);
}

export function normalizePackageProductsMedia<T = any>(pkg: T): T {
  if (!pkg || typeof pkg !== "object") return pkg;
  const raw = pkg as any;
  if (Array.isArray(raw.service_package_items)) {
    const items = [...raw.service_package_items]
      .sort((a: any, b: any) => Number(a?.sort_order || 0) - Number(b?.sort_order || 0))
      .map((item: any) => {
        if (!item?.products) return item;
        const urls = extractSortedProductMediaUrls(item.products);
        return {
          ...item,
          products: {
            ...item.products,
            images: urls,
            image_url: urls[0] || null,
          },
        };
      });
    return { ...raw, service_package_items: items } as T;
  }
  return pkg;
}

const PACKAGE_SELECT_QUERY = `
  id,
  store_id,
  service_id,
  slug,
  package_type,
  title,
  description,
  cover_image_url,
  gallery_urls,
  video_url,
  total_credits,
  original_price_cents,
  price_cents,
  badge_label,
  validity_days,
  is_recurring,
  allow_subscription,
  recurrence_interval,
  subscription_billing_cycle,
  allowed_payment_methods,
  customization_groups,
  niche_tags,
  highlights,
  faq_items,
  rules_summary,
  cms_sections,
  max_reschedules_per_credit,
  is_active,
  created_at,
  booking_services (
    id,
    title,
    duration_minutes,
    price_cents,
    image_url
  ),
  stores (
    id,
    name,
    slug,
    avatar_url,
    city,
    state
  ),
  service_package_items (
    id,
    item_type,
    service_id,
    product_id,
    custom_title,
    custom_description,
    custom_image_url,
    quantity,
    original_price_cents,
    combo_price_cents,
    sort_order,
    booking_services (
      id,
      title,
      description,
      duration_minutes,
      price_cents,
      image_url
    ),
    products (
      id,
      title,
      slug,
      description,
      price_cents,
      product_media (
        url,
        sort_order
      )
    )
  )
`;

// --- SERVER FUNCTIONS ---

/**
 * Lista pacotes públicos de serviços/aulas/combos disponíveis em uma loja.
 */
export const listPublicStorePackages = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    try {
      const supabase = getServerClient();
      let storeId = data?.store_id;

      if (!storeId) {
        const resolved = await resolveTenantStoreId().catch(() => null);
        storeId = resolved || undefined;
      }

      let query = supabase
        .from("service_packages")
        .select(PACKAGE_SELECT_QUERY)
        .eq("is_active", true)
        .order("price_cents", { ascending: true });

      if (storeId) {
        query = query.eq("store_id", storeId);
      }

      const { data: rows, error } = await query;
      if (error) throw error;
      return (rows || []).map((row: any) => normalizePackageProductsMedia(row));
    } catch (e: any) {
      console.error("[service-packages] listPublicStorePackages error:", e);
      return [];
    }
  });

/**
 * Busca detalhes públicos completos de um Pacote / Combo / Kit por slug ou UUID.
 */
export const getPublicPackageBySlugOrId = createServerFn({ method: "GET" })
  .validator(z.object({ slugOrId: z.string().min(1) }))
  .handler(async ({ data }) => {
    try {
      const supabase = getServerClient();
      const raw = data.slugOrId.trim();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);

      let query = supabase
        .from("service_packages")
        .select(PACKAGE_SELECT_QUERY)
        .eq("is_active", true);

      query = isUuid ? query.eq("id", raw) : query.eq("slug", raw);

      const { data: pkg, error } = await query.maybeSingle();
      if (error) throw error;
      if (!pkg) return null;

      // Sort items by sort_order
      if (Array.isArray((pkg as any).service_package_items)) {
        (pkg as any).service_package_items.sort(
          (a: any, b: any) => Number(a.sort_order || 0) - Number(b.sort_order || 0),
        );
      }

      // Buscar outros combos da mesma loja
      const { data: related } = await supabase
        .from("service_packages")
        .select(PACKAGE_SELECT_QUERY)
        .eq("store_id", (pkg as any).store_id)
        .eq("is_active", true)
        .neq("id", (pkg as any).id)
        .limit(4);

      return {
        package: normalizePackageProductsMedia(pkg),
        related: (related || []).map((row: any) => normalizePackageProductsMedia(row)),
      };
    } catch (e: any) {
      console.error("[service-packages] getPublicPackageBySlugOrId error:", e);
      return null;
    }
  });

/**
 * Retorna todos os passes e pacotes do cliente logado com conciliação estrita de créditos (EARS-03 / B.25).
 */
export const getMyCustomerPasses = createServerFn({ method: "GET" }).handler(async (): Promise<CustomerPassEnrichedDTO[]> => {
  try {
    const identity = await getServerIdentity();
    if (!identity?.id) return [];

    const supabase = getServerClient();
    const { data: rawPasses, error } = await supabase
      .from("customer_service_passes")
      .select(
        `
        id,
        store_id,
        customer_id,
        package_id,
        order_id,
        total_credits,
        remaining_credits,
        expires_at,
        status,
        auto_renew,
        package_snapshot,
        unit_price_cents,
        notes,
        created_at,
        service_packages (
          id,
          title,
          description,
          validity_days,
          booking_services (
            id,
            title,
            duration_minutes
          )
        ),
        stores (
          id,
          name,
          slug,
          avatar_url
        ),
        service_pass_ledger (
          id,
          movement_type,
          credits_delta,
          balance_after,
          reason,
          created_at
        ),
        booking_appointments (
          id,
          scheduled_at,
          status,
          session_number,
          notes,
          check_in_at
        )
      `,
      )
      .eq("customer_id", identity.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    if (!rawPasses) return [];

    const now = new Date();

    return rawPasses.map((p: any) => {
      const appointments = (p.booking_appointments || []) as Array<any>;
      
      // Sessões futuras ativas reservam créditos:
      const activeReservations = appointments.filter((app) => 
        (app.status === "confirmed" || app.status === "pending") &&
        !app.check_in_at &&
        new Date(app.scheduled_at) >= now
      );

      // Sessões concluídas ou com check-in:
      const completedSessions = appointments.filter((app) =>
        app.status === "completed" || !!app.check_in_at
      );

      const reservedCredits = activeReservations.length;
      const completedCredits = completedSessions.length;
      const availableCredits = Math.max(0, p.remaining_credits);

      // Ordenar agendamentos futuros cronologicamente
      const upcoming = activeReservations.sort(
        (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()
      );

      return {
        id: p.id,
        store_id: p.store_id,
        customer_id: p.customer_id,
        package_id: p.package_id,
        order_id: p.order_id,
        total_credits: p.total_credits,
        remaining_credits: p.remaining_credits,
        reserved_credits: reservedCredits,
        completed_credits: completedCredits,
        available_credits: availableCredits,
        expires_at: p.expires_at,
        status: p.status,
        auto_renew: p.auto_renew,
        package_snapshot: p.package_snapshot || null,
        unit_price_cents: p.unit_price_cents || null,
        notes: p.notes || null,
        created_at: p.created_at,
        service_packages: p.service_packages,
        stores: p.stores,
        upcoming_appointments: upcoming,
        service_pass_ledger: (p.service_pass_ledger || []).sort(
          (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        ),
      };
    });
  } catch (e: any) {
    console.error("[service-packages] getMyCustomerPasses error:", e);
    return [];
  }
});

/**
 * Workspace: Lista todos os pacotes configurados na loja.
 */
export const listWorkspacePackages = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const storeId = identity.store_id || (await resolveTenantStoreId());
  if (!storeId) throw new Error("Loja não selecionada.");

  const supabase = getServerClient();
  const { data: packages, error } = await supabase
    .from("service_packages")
    .select(PACKAGE_SELECT_QUERY)
    .eq("store_id", storeId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (packages || []).map((pkg: any) => normalizePackageProductsMedia(pkg));
});

/**
 * Workspace: Lista produtos publicados da loja para composição de Combos e Kits híbridos.
 */
export const listWorkspaceProductsForCombo = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const storeId = identity.store_id || (await resolveTenantStoreId());
  if (!storeId) return [];

  const supabase = getServerClient();
  const { data, error } = await supabase
    .from("products")
    .select("id, title, price_cents, status, product_media ( url, sort_order )")
    .eq("store_id", storeId)
    .order("title", { ascending: true })
    .limit(200);

  if (error) {
    console.warn("[listWorkspaceProductsForCombo] Erro:", error.message);
    throw new Error(`Erro ao carregar produtos para combo: ${error.message}`);
  }
  return (data || []).map((p: any) => {
    const urls = extractSortedProductMediaUrls(p);
    return {
      ...p,
      name: p.title,
      images: urls,
      image_url: urls[0] || null,
    };
  });
});

/**
 * Workspace: Lista passes ativos e histórico de clientes da loja (EARS-06).
 */
export const listWorkspaceCustomerPasses = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);
  const storeId = identity.store_id || (await resolveTenantStoreId());
  if (!storeId) throw new Error("Loja não selecionada.");

  const supabase = getServerClient();
  const { data: passes, error } = await supabase
    .from("customer_service_passes")
    .select(
      `
      id,
      store_id,
      customer_id,
      package_id,
      order_id,
      total_credits,
      remaining_credits,
      expires_at,
      status,
      auto_renew,
      package_snapshot,
      unit_price_cents,
      notes,
      created_at,
      service_packages (
        id,
        title,
        description,
        booking_services (
          id,
          title
        )
      ),
      profiles:customer_id (
        id,
        full_name,
        avatar_url,
        phone
      ),
      booking_appointments (
        id,
        scheduled_at,
        status,
        session_number,
        check_in_at
      )
    `,
    )
    .eq("store_id", storeId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Erro ao listar passes de clientes: ${error.message}`);
  return passes || [];
});

/**
 * Workspace: Extrato auditável unificado de movimentos de ledger da loja (EARS-03 / EARS-06).
 */
export const listWorkspacePassLedger = createServerFn({ method: "GET" }).handler(async () => {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager"]);
  const storeId = identity.store_id || (await resolveTenantStoreId());
  if (!storeId) throw new Error("Loja não selecionada.");

  const supabase = getServerClient();
  const { data: ledger, error } = await supabase
    .from("service_pass_ledger")
    .select(
      `
      id,
      pass_id,
      appointment_id,
      movement_type,
      credits_delta,
      balance_after,
      reason,
      created_at,
      customer_service_passes!inner (
        id,
        store_id,
        customer_id,
        total_credits,
        package_snapshot,
        service_packages (
          title
        ),
        profiles:customer_id (
          full_name,
          phone
        )
      )
    `,
    )
    .eq("customer_service_passes.store_id", storeId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw new Error(`Erro ao listar extrato de pacotes: ${error.message}`);
  return ledger || [];
});

/**
 * Workspace: Ajuste manual de saldo de créditos com justificativa auditada (EARS-03 / EARS-06).
 */
export const adjustCustomerPassCredits = createServerFn({ method: "POST" })
  .validator(AdjustPassCreditsSchema)
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const storeId = identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Loja não selecionada.");

    const supabase = getServerClient();

    // Validar se o passe pertence à loja
    const { data: pass, error: passErr } = await supabase
      .from("customer_service_passes")
      .select("id, store_id, remaining_credits")
      .eq("id", input.pass_id)
      .single();

    if (passErr || !pass || pass.store_id !== storeId) {
      throw new Error("Passe não encontrado ou não pertence a esta unidade.");
    }

    const { data: result, error } = await supabase.rpc("adjust_service_pass_credits", {
      p_pass_id: input.pass_id,
      p_credits_delta: input.credits_delta,
      p_reason: input.reason.trim(),
    });

    if (error) {
      throw new Error(`Falha no ajuste de créditos: ${error.message}`);
    }

    return result;
  });

/**
 * Workspace: Registrar no-show com penalidade de crédito ou cortesia (EARS-05).
 */
export const markAppointmentNoShow = createServerFn({ method: "POST" })
  .validator(MarkAppointmentNoShowSchema)
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);
    const storeId = identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Loja não selecionada.");

    const supabase = getServerClient();

    // Validar agendamento
    const { data: appt, error: apptErr } = await supabase
      .from("booking_appointments")
      .select("id, store_id, pass_id")
      .eq("id", input.appointment_id)
      .single();

    if (apptErr || !appt || appt.store_id !== storeId) {
      throw new Error("Agendamento não encontrado nesta loja.");
    }

    const { data: result, error } = await supabase.rpc("mark_appointment_no_show", {
      p_appointment_id: input.appointment_id,
      p_operator_id: identity.id,
      p_forfeit_credit: Boolean(input.penalty_applied),
      p_reason: input.reason || "Não comparecimento do cliente (No-show)",
    });

    if (error) {
      throw new Error(`Falha ao registrar no-show: ${error.message}`);
    }

    return result;
  });

/**
 * Workspace: Salva (cria ou atualiza) um pacote de serviços.
 */
export const saveServicePackage = createServerFn({ method: "POST" })
  .validator(ServicePackageSchema)
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const storeId = identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Loja não selecionada.");

    const supabase = getServerClient();

    // Resolver service_id primário a partir dos itens se não informado diretamente
    const firstServiceItem = input.items.find((i) => i.item_type === "service" && i.service_id);
    const primaryServiceId = input.service_id || firstServiceItem?.service_id || null;

    // Calcular original_price_cents a partir dos itens se não informado
    const computedOriginalCents = input.items.reduce(
      (acc, item) => acc + Math.max(0, item.original_price_cents) * Math.max(1, item.quantity),
      0,
    );
    const originalPriceCents =
      typeof input.original_price_cents === "number" && input.original_price_cents > 0
        ? input.original_price_cents
        : computedOriginalCents > 0
          ? computedOriginalCents
          : null;

    const baseSlug = slugifyPackageTitle(input.slug?.trim() || input.title.trim()) || "combo";
    const resolvedSlug = input.id
      ? input.slug?.trim() || baseSlug
      : `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;

    const payload = {
      store_id: storeId,
      service_id: primaryServiceId,
      slug: resolvedSlug,
      package_type: input.package_type,
      title: input.title.trim(),
      description: input.description || null,
      cover_image_url: input.cover_image_url || null,
      gallery_urls: input.gallery_urls || [],
      video_url: input.video_url || null,
      total_credits: input.total_credits,
      original_price_cents: originalPriceCents,
      price_cents: input.price_cents,
      badge_label: input.badge_label || null,
      validity_days: input.validity_days,
      is_recurring: input.is_recurring || input.allow_subscription,
      allow_subscription: input.allow_subscription || input.is_recurring,
      recurrence_interval: input.recurrence_interval,
      subscription_billing_cycle: input.subscription_billing_cycle,
      allowed_payment_methods: input.allowed_payment_methods.length > 0 ? input.allowed_payment_methods : ["pix", "credit_card"],
      customization_groups: input.customization_groups || [],
      niche_tags: input.niche_tags || [],
      highlights: input.highlights || [],
      faq_items: input.faq_items || [],
      rules_summary: input.rules_summary || null,
      cms_sections: input.cms_sections || [],
      max_reschedules_per_credit: input.max_reschedules_per_credit,
      is_active: input.is_active,
      updated_at: new Date().toISOString(),
    };

    let savedPkg: any = null;
    if (input.id) {
      const { data: updated, error } = await supabase
        .from("service_packages")
        .update(payload)
        .eq("id", input.id)
        .eq("store_id", storeId)
        .select()
        .single();

      if (error) throw new Error(`Erro ao atualizar pacote: ${error.message}`);
      savedPkg = updated;
    } else {
      const { data: created, error } = await supabase
        .from("service_packages")
        .insert(payload)
        .select()
        .single();

      if (error) throw new Error(`Erro ao criar pacote: ${error.message}`);
      savedPkg = created;
    }

    // Sincronizar itens compostos (service_package_items)
    if (savedPkg?.id) {
      await supabase
        .from("service_package_items")
        .delete()
        .eq("package_id", savedPkg.id)
        .eq("store_id", storeId);

      if (input.items.length > 0) {
        const itemsToInsert = input.items.map((item, idx) => ({
          package_id: savedPkg.id,
          store_id: storeId,
          item_type: item.item_type,
          service_id: item.item_type === "service" ? item.service_id || null : null,
          product_id: item.item_type === "product" ? item.product_id || null : null,
          custom_title: item.custom_title || null,
          custom_description: item.custom_description || null,
          custom_image_url: item.custom_image_url || null,
          quantity: Math.max(1, item.quantity),
          original_price_cents: Math.max(0, item.original_price_cents),
          combo_price_cents: Math.max(0, item.combo_price_cents),
          sort_order: typeof item.sort_order === "number" ? item.sort_order : idx,
        }));

        const { error: itemsErr } = await supabase.from("service_package_items").insert(itemsToInsert);
        if (itemsErr) {
          console.error("[saveServicePackage] Erro ao salvar itens do combo:", itemsErr.message);
        }
      }
    }

    return savedPkg;
  });

/**
 * Workspace: Deleta um pacote de serviços.
 */
export const deleteServicePackage = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const storeId = identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Loja não selecionada.");

    const supabase = getServerClient();
    const { error } = await supabase
      .from("service_packages")
      .delete()
      .eq("id", id)
      .eq("store_id", storeId);

    if (error) throw new Error(`Erro ao remover pacote: ${error.message}`);
    return { success: true };
  });

/**
 * Agendamento Atômico utilizando Crédito de Passe (EARS-04).
 */
export const bookAppointmentWithPass = createServerFn({ method: "POST" })
  .validator(BookWithPassSchema)
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Você precisa estar autenticado para utilizar seus passes de aulas.");
    }

    const supabase = getServerClient();
    const { data: result, error } = await supabase.rpc("redeem_service_pass_credit", {
      p_pass_id: input.pass_id,
      p_customer_id: identity.id,
      p_scheduled_at: input.scheduled_at,
      p_resource_id: input.resource_id || null,
      p_guest_name: input.guest_name || (identity as any).name || (identity as any).email || null,
      p_guest_phone: input.guest_phone || null,
      p_notes: input.notes || null,
    });

    if (error) {
      throw new Error(`Falha ao agendar sessão: ${error.message}`);
    }

    return result;
  });

/**
 * Cancelamento e Reembolso do Crédito para o Passe do Cliente (EARS-05).
 */
export const cancelAppointmentAndRefundPass = createServerFn({ method: "POST" })
  .validator(z.object({ appointment_id: z.string().uuid(), reason: z.string().optional() }))
  .handler(async ({ data: { appointment_id, reason } }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Acesso negado.");
    }

    const supabase = getServerClient();
    const { data: result, error } = await supabase.rpc("refund_service_pass_credit", {
      p_appointment_id: appointment_id,
      p_user_id: identity.id,
      p_reason: reason || "Cancelamento tempestivo solicitado pelo cliente",
    });

    if (error) {
      throw new Error(`Erro ao cancelar agendamento: ${error.message}`);
    }

    return result;
  });

async function deductServiceMaterialsStock(supabase: any, storeId: string, serviceId: string) {
  try {
    const { data: materials } = await supabase
      .from("service_consumed_materials")
      .select("id, supply_id, product_id, quantity, unit_measure, supplies:supply_id(id, stock_on_hand, unit), products:product_id(id, product_variants(id, stock_on_hand))")
      .eq("service_id", serviceId);

    if (!Array.isArray(materials) || materials.length === 0) return;

    for (const mat of materials) {
      if (mat.supply_id && mat.supplies) {
        const { nextStock } = calculateStockDeduction({
          quantity: Number(mat.quantity || 0),
          consumedUnit: mat.unit_measure || mat.supplies.unit || "un",
          stockUnit: mat.supplies.unit || "un",
          currentStock: Number(mat.supplies.stock_on_hand || 0),
        });
        await supabase
          .from("supplies")
          .update({ stock_on_hand: nextStock, updated_at: new Date().toISOString() })
          .eq("id", mat.supply_id)
          .eq("store_id", storeId);
      } else if (mat.product_id && mat.products?.product_variants?.length > 0) {
        const firstVariant = mat.products.product_variants[0];
        const { nextStock } = calculateStockDeduction({
          quantity: Number(mat.quantity || 1),
          consumedUnit: mat.unit_measure || "un",
          stockUnit: "un",
          currentStock: Number(firstVariant.stock_on_hand || 0),
        });
        await supabase
          .from("product_variants")
          .update({ stock_on_hand: Math.floor(nextStock) })
          .eq("id", firstVariant.id);
      }
    }
  } catch (err) {
    console.warn("[deductServiceMaterialsStock] Erro não bloqueante:", err);
  }
}

async function deductComboProductsStock(supabase: any, storeId: string, items: any[], comboQty = 1) {
  try {
    const productItems = (items || []).filter((it: any) => it.item_type === "product" && it.product_id);
    for (const item of productItems) {
      const { data: variants } = await supabase
        .from("product_variants")
        .select("id, stock_on_hand")
        .eq("product_id", item.product_id)
        .limit(1);

      if (variants && variants.length > 0) {
        const v = variants[0];
        const { nextStock } = calculateStockDeduction({
          quantity: Number(item.quantity || 1) * Math.max(1, comboQty),
          consumedUnit: "un",
          stockUnit: "un",
          currentStock: Number(v.stock_on_hand || 0),
        });
        await supabase
          .from("product_variants")
          .update({ stock_on_hand: Math.floor(nextStock) })
          .eq("id", v.id);
      }
    }
  } catch (err) {
    console.warn("[deductComboProductsStock] Erro não bloqueante:", err);
  }
}

async function recordPackageFinancialTransaction(
  supabase: any,
  params: {
    storeId: string;
    createdBy: string | null;
    orderId: string | null;
    amountCents: number;
    description: string;
    isPos?: boolean;
  },
) {
  try {
    await supabase.from("financial_transactions").insert({
      store_id: params.storeId,
      order_id: params.orderId,
      type: params.isPos ? "revenue_pos_sale" : "revenue_sale",
      category: "service_package",
      amount_cents: Math.max(0, params.amountCents),
      description: params.description,
      reference_date: new Date().toISOString().slice(0, 10),
      created_by: params.createdBy,
    });
  } catch (err) {
    console.warn("[recordPackageFinancialTransaction] Erro não bloqueante:", err);
  }
}

/**
 * Workspace / Staff: Check-in de presença na sessão/aula (EARS-04) + Baixa de Insumos por Unidade.
 */
export const checkInAppointment = createServerFn({ method: "POST" })
  .validator(z.object({ appointment_id: z.string().uuid() }))
  .handler(async ({ data: { appointment_id } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);
    const storeId = identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Loja não encontrada.");

    const supabase = getServerClient();
    const { data: updated, error } = await supabase
      .from("booking_appointments")
      .update({
        check_in_at: new Date().toISOString(),
        check_in_by: identity.id,
        status: "completed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", appointment_id)
      .eq("store_id", storeId)
      .select()
      .single();

    if (error) throw new Error(`Erro ao registrar presença: ${error.message}`);

    if ((updated as any)?.service_id) {
      await deductServiceMaterialsStock(supabase, storeId, (updated as any).service_id);
    }

    return updated;
  });

/**
 * Compra Direta de Pacote de Aulas/Serviços com emissão imediata do Pedido e Passe com Snapshot Imutável (EARS-01 / EARS-02).
 */
export const buyServicePackageDirect = createServerFn({ method: "POST" })
  .validator(
    z.object({
      package_id: z.string().uuid(),
      payment_method: AllowedPaymentMethodEnum,
      purchase_mode: z.enum(["one_time", "subscription"]).default("one_time"),
      customer_name: z.string().min(2),
      customer_phone: z.string().min(8),
      selected_customizations: z
        .array(
          z.object({
            group_id: z.string(),
            group_title: z.string(),
            option_id: z.string(),
            option_label: z.string(),
            price_delta_cents: z.number().int().default(0),
          }),
        )
        .default([]),
    }),
  )
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Você precisa estar conectado com sua conta para adquirir pacotes.");
    }

    const supabase = getServerClient();

    // 1. Busca dados do pacote, itens e serviço
    const { data: pkg, error: pkgErr } = await supabase
      .from("service_packages")
      .select(PACKAGE_SELECT_QUERY)
      .eq("id", input.package_id)
      .eq("is_active", true)
      .single();

    if (pkgErr || !pkg) throw new Error("Pacote não encontrado ou inativo.");

    const pkgAny = pkg as any;
    const isSubscription = input.purchase_mode === "subscription";
    if (isSubscription && !pkgAny.allow_subscription && !pkgAny.is_recurring) {
      throw new Error("Este pacote não está habilitado para assinatura recorrente.");
    }

    const allowedMethods: string[] = Array.isArray(pkgAny.allowed_payment_methods) && pkgAny.allowed_payment_methods.length > 0
      ? pkgAny.allowed_payment_methods
      : ["pix", "credit_card"];
    if (!allowedMethods.includes(input.payment_method) && input.payment_method !== "manual") {
      throw new Error(`Forma de pagamento ${input.payment_method} não habilitada para este pacote.`);
    }

    const customizationExtraCents = (input.selected_customizations || []).reduce(
      (sum, opt) => sum + Number(opt.price_delta_cents || 0),
      0,
    );
    const finalTotalCents = Math.max(0, Number(pkgAny.price_cents || 0) + customizationExtraCents);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + Number(pkgAny.validity_days || 30));

    // 2. Snapshot imutável contratado (EARS-02)
    const packageSnapshot = {
      title: pkgAny.title,
      description: pkgAny.description,
      package_type: pkgAny.package_type || "credits",
      cover_image_url: pkgAny.cover_image_url || null,
      service_id: pkgAny.service_id || null,
      service_title: pkgAny.booking_services?.title || "Combo / Serviços",
      duration_minutes: pkgAny.booking_services?.duration_minutes || 60,
      original_price_cents: pkgAny.original_price_cents || null,
      price_cents: finalTotalCents,
      validity_days: pkgAny.validity_days,
      total_credits: pkgAny.total_credits,
      purchase_mode: input.purchase_mode,
      billing_cycle: isSubscription ? pkgAny.subscription_billing_cycle || pkgAny.recurrence_interval || "monthly" : null,
      items: (pkgAny.service_package_items || []).map((it: any) => ({
        item_type: it.item_type,
        title: it.custom_title || it.booking_services?.title || it.products?.title || it.products?.name || "Item",
        quantity: it.quantity,
        original_price_cents: it.original_price_cents,
        combo_price_cents: it.combo_price_cents,
      })),
      selected_customizations: input.selected_customizations || [],
      purchased_at: new Date().toISOString(),
      payment_method: input.payment_method,
    };

    const totalCredits = Math.max(1, Number(pkgAny.total_credits || 1));
    const unitPriceCents = Math.round(finalTotalCents / totalCredits);

    // 3. Criar Pedido Comercial rastreável (orders)
    let orderId: string | null = null;
    const { data: orderData, error: orderErr } = await supabase
      .from("orders")
      .insert({
        store_id: pkgAny.store_id,
        customer_id: identity.id,
        status: input.payment_method === "cash" || input.payment_method === "carne" ? "pending" : "paid",
        payment_method: input.payment_method,
        total_cents: finalTotalCents,
        delivery_type: "in_store",
        delivery_address: {
          recipient_name: input.customer_name,
          phone: input.customer_phone,
          notes: `${isSubscription ? "Assinatura" : "Pacote/Combo"}: ${pkgAny.title}`,
        },
      })
      .select("id")
      .single();

    if (!orderErr && orderData) {
      orderId = orderData.id;
    }

    // 4. Emite o Passe do Cliente amarrado ao Pedido e ao Snapshot Imutável
    const { data: pass, error: passErr } = await supabase
      .from("customer_service_passes")
      .insert({
        store_id: pkgAny.store_id,
        customer_id: identity.id,
        package_id: pkgAny.id,
        order_id: orderId,
        total_credits: totalCredits,
        remaining_credits: totalCredits,
        expires_at: expiresAt.toISOString(),
        status: "active",
        auto_renew: isSubscription,
        package_snapshot: packageSnapshot,
        selected_customizations: input.selected_customizations || [],
        unit_price_cents: unitPriceCents,
        notes: `${isSubscription ? "Assinatura" : "Compra"} via ${input.payment_method.toUpperCase()}`,
      })
      .select()
      .single();

    if (passErr || !pass) throw new Error(`Falha ao emitir passe: ${passErr?.message}`);

    // 5. Registra concessão no Ledger imutável (EARS-03)
    await supabase.from("service_pass_ledger").insert({
      pass_id: pass.id,
      movement_type: "credit_grant",
      credits_delta: totalCredits,
      balance_after: totalCredits,
      reason: `${isSubscription ? "Assinatura" : "Compra"} de "${pkgAny.title}" via ${input.payment_method.toUpperCase()} (Pedido #${orderId?.substring(0, 8) || "N/A"})`,
    });

    // 6. Baixa automática de estoque de produtos inclusos no combo + transação financeira
    await deductComboProductsStock(supabase, pkgAny.store_id, pkgAny.service_package_items || [], 1);
    await recordPackageFinancialTransaction(supabase, {
      storeId: pkgAny.store_id,
      createdBy: identity.id,
      orderId,
      amountCents: finalTotalCents,
      description: `${isSubscription ? "Assinatura" : "Compra de Combo/Pacote"}: ${pkgAny.title} (${input.payment_method.toUpperCase()})`,
      isPos: false,
    });

    // 6B. Propagação idempotente de comissões configuradas em service_package_commissions (SSOT)
    if (finalTotalCents > 0) {
      try {
        const { data: pkgComms } = await supabase
          .from("service_package_commissions")
          .select("professional_id, commission_percent, commission_fixed_cents, status")
          .eq("package_id", pkgAny.id)
          .eq("status", "active");

        if (Array.isArray(pkgComms) && pkgComms.length > 0) {
          const { recordTransactionalCommissionServer } = await import("@/services/commission-orchestrator.server");
          for (const rule of pkgComms as any[]) {
            if (!rule.professional_id) continue;
            const fixedCents = Math.max(0, Number(rule.commission_fixed_cents || 0));
            const pct = Math.max(0, Number(rule.commission_percent || 0));
            if (fixedCents <= 0 && pct <= 0) continue;
            await recordTransactionalCommissionServer(supabase, {
              storeId: pkgAny.store_id,
              employeeId: rule.professional_id,
              sourceType: "service_package",
              sourceId: pass.id,
              orderId,
              grossBaseCents: finalTotalCents,
              explicitRatePctOverride: fixedCents > 0 ? null : pct,
              explicitFixedAmountCentsOverride: fixedCents > 0 ? fixedCents : null,
              actorId: identity.id,
              actorRole: identity.role ?? "customer",
              idempotencyKey: `service_package:${pass.id}:${rule.professional_id}`,
              metadata: { package_id: pkgAny.id, package_title: pkgAny.title },
            });
          }
        }
      } catch (pkgCommErr) {
        console.warn("[buyServicePackageDirect] Falha ao propagar comissão de pacote:", pkgCommErr);
      }
    }

    // 7. Se for assinatura recorrente, cria registro oficial em service_package_recurrences
    let recurrenceId: string | null = null;
    if (isSubscription) {
      const cycle = pkgAny.subscription_billing_cycle || pkgAny.recurrence_interval || "monthly";
      const nextBillingDate = addBillingCycleToDate(new Date(), cycle);
      const { data: recData, error: recErr } = await supabase
        .from("service_package_recurrences")
        .insert({
          customer_pass_id: pass.id,
          package_id: pkgAny.id,
          customer_id: identity.id,
          store_id: pkgAny.store_id,
          billing_interval: cycle,
          auto_renew: true,
          next_billing_date: nextBillingDate.toISOString(),
          status: "active",
          payment_method: input.payment_method,
        })
        .select("id")
        .single();

      if (!recErr && recData) {
        recurrenceId = recData.id;
      }
    }

    return {
      success: true,
      pass_id: pass.id,
      order_id: orderId,
      recurrence_id: recurrenceId,
      purchase_mode: input.purchase_mode,
      package_title: pkgAny.title,
      total_credits: totalCredits,
      total_cents: finalTotalCents,
      unit_price_cents: unitPriceCents,
      expires_at: expiresAt.toISOString(),
    };
  });


// ============================================================
// COMISSÕES & RECORRÊNCIAS DE PACOTES (Cluster 4: service_package_commissions & service_package_recurrences)
// ============================================================

export const listPackageCommissions = createServerFn({ method: "GET" })
  .validator(z.object({ packageId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const supabase = getServerClient();
    const { data: pkg, error: pkgErr } = await supabase
      .from("service_packages")
      .select("id, store_id")
      .eq("id", data.packageId)
      .maybeSingle();

    if (pkgErr || !pkg?.store_id) {
      throw new Error("Pacote de serviços não encontrado.");
    }
    assertStoreAccess(identity, ["owner", "admin", "manager", "finance", "seller"], pkg.store_id);

    const { data: rows, error } = await supabase
      .from("service_package_commissions")
      .select("*")
      .eq("package_id", data.packageId)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error("Erro ao listar comissões do pacote: " + error.message);
    }
    return rows || [];
  });

export const savePackageCommission = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      packageId: z.string().uuid(),
      professionalId: z.string().uuid(),
      commissionPercent: z.number().min(0).max(100).default(0),
      commissionFixedCents: z.number().int().min(0).default(0),
      status: z.enum(["active", "inactive"]).default("active"),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const supabase = getServerClient();
    const { data: pkg, error: pkgErr } = await supabase
      .from("service_packages")
      .select("id, store_id")
      .eq("id", data.packageId)
      .maybeSingle();

    if (pkgErr || !pkg?.store_id) {
      throw new Error("Pacote de serviços não encontrado.");
    }
    assertStoreAccess(identity, ["owner", "admin", "manager"], pkg.store_id);

    const payload = {
      package_id: data.packageId,
      professional_id: data.professionalId,
      commission_percent: data.commissionPercent,
      commission_fixed_cents: data.commissionFixedCents,
      status: data.status,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await supabase
        .from("service_package_commissions")
        .update(payload)
        .eq("id", data.id)
        .eq("package_id", data.packageId)
        .select()
        .single();
      if (error) throw new Error("Erro ao atualizar comissão: " + error.message);
      return updated;
    } else {
      const { data: inserted, error } = await supabase
        .from("service_package_commissions")
        .insert(payload)
        .select()
        .single();
      if (error) throw new Error("Erro ao salvar comissão: " + error.message);
      return inserted;
    }
  });

export const listPackageRecurrences = createServerFn({ method: "GET" })
  .validator(z.object({ storeId: z.string().uuid().optional(), packageId: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const storeId = data?.storeId || identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Loja não selecionada.");
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"], storeId);

    const supabase = getServerClient();
    let q = supabase
      .from("service_package_recurrences")
      .select(`
        *,
        service_packages ( id, title, price_cents, cover_image_url ),
        profiles:customer_id ( id, full_name, phone, avatar_url )
      `)
      .eq("store_id", storeId);

    if (data?.packageId) q = q.eq("package_id", data.packageId);

    const { data: rows, error } = await q.order("next_billing_date", { ascending: true });
    if (error) {
      console.error("[listPackageRecurrences] Erro:", error.message);
      throw new Error(`Erro ao carregar assinaturas mensais: ${error.message}`);
    }
    return rows || [];
  });

/**
 * Cliente: Lista suas próprias assinaturas mensais/recorrentes de pacotes e combos.
 */
export const getMyPackageRecurrences = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const identity = await getServerIdentity();
    if (!identity?.id) return [];

    const supabase = getServerClient();
    const { data, error } = await supabase
      .from("service_package_recurrences")
      .select(`
        *,
        service_packages ( id, title, slug, price_cents, cover_image_url, total_credits ),
        stores ( id, name, slug, avatar_url )
      `)
      .eq("customer_id", identity.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return data || [];
  } catch (e: any) {
    console.error("[service-packages] getMyPackageRecurrences error:", e);
    return [];
  }
});

/**
 * Cliente: Gerencia sua assinatura (pausar, retomar, cancelar ou alterar meio de pagamento).
 */
export const manageCustomerSubscription = createServerFn({ method: "POST" })
  .validator(ManageCustomerSubscriptionSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Autenticação necessária.");

    const supabase = getServerClient();
    const { data: rec, error: recErr } = await supabase
      .from("service_package_recurrences")
      .select("*")
      .eq("id", data.recurrence_id)
      .eq("customer_id", identity.id)
      .single();

    if (recErr || !rec) throw new Error("Assinatura não encontrada.");

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (data.action === "pause") {
      updates.status = "paused";
      updates.auto_renew = false;
    } else if (data.action === "resume") {
      updates.status = "active";
      updates.auto_renew = true;
    } else if (data.action === "cancel") {
      updates.status = "cancelled";
      updates.auto_renew = false;
    } else if (data.action === "change_payment_method") {
      if (!data.payment_method) throw new Error("Informe a nova forma de pagamento.");
      updates.payment_method = data.payment_method;
    }

    const { data: updated, error: updErr } = await supabase
      .from("service_package_recurrences")
      .update(updates)
      .eq("id", data.recurrence_id)
      .eq("customer_id", identity.id)
      .select()
      .single();

    if (updErr) throw new Error(`Erro ao atualizar assinatura: ${updErr.message}`);

    if (rec.customer_pass_id && (data.action === "pause" || data.action === "resume" || data.action === "cancel")) {
      await supabase
        .from("customer_service_passes")
        .update({ auto_renew: updates.auto_renew, updated_at: new Date().toISOString() })
        .eq("id", rec.customer_pass_id)
        .eq("customer_id", identity.id);
    }

    return updated;
  });

/**
 * Equipe da loja: Gerencia assinatura recorrente de um cliente (pausar, retomar, cancelar ou alterar meio).
 * Estritamente protegido por assertStoreAccess no store_id do registro.
 */
export const manageStorePackageRecurrence = createServerFn({ method: "POST" })
  .validator(ManageCustomerSubscriptionSchema)
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) throw new Error("Autenticação necessária.");

    const supabase = getServerClient();
    const { data: rec, error: recErr } = await supabase
      .from("service_package_recurrences")
      .select("*")
      .eq("id", data.recurrence_id)
      .single();

    if (recErr || !rec) throw new Error("Assinatura não encontrada.");

    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"], rec.store_id);

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (data.action === "pause") {
      updates.status = "paused";
      updates.auto_renew = false;
    } else if (data.action === "resume") {
      updates.status = "active";
      updates.auto_renew = true;
    } else if (data.action === "cancel") {
      updates.status = "cancelled";
      updates.auto_renew = false;
    } else if (data.action === "change_payment_method") {
      if (!data.payment_method) throw new Error("Informe a nova forma de pagamento.");
      updates.payment_method = data.payment_method;
    }

    const { data: updated, error: updErr } = await supabase
      .from("service_package_recurrences")
      .update(updates)
      .eq("id", data.recurrence_id)
      .eq("store_id", rec.store_id)
      .select()
      .single();

    if (updErr) throw new Error(`Erro ao atualizar assinatura: ${updErr.message}`);

    if (rec.customer_pass_id && (data.action === "pause" || data.action === "resume" || data.action === "cancel")) {
      await supabase
        .from("customer_service_passes")
        .update({ auto_renew: updates.auto_renew, updated_at: new Date().toISOString() })
        .eq("id", rec.customer_pass_id)
        .eq("store_id", rec.store_id);
    }

    return updated;
  });

export const savePackageRecurrence = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      customerPassId: z.string().uuid(),
      packageId: z.string().uuid(),
      customerId: z.string().uuid(),
      storeId: z.string().uuid(),
      billingInterval: z.enum(["weekly", "biweekly", "monthly", "quarterly", "yearly"]).default("monthly"),
      autoRenew: z.boolean().default(true),
      nextBillingDate: z.string(),
      status: z.enum(["active", "paused", "cancelled"]).default("active"),
      paymentMethod: z.string().default("pix"),
    })
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"], data.storeId);

    const supabase = getServerClient();
    const payload = {
      customer_pass_id: data.customerPassId,
      package_id: data.packageId,
      customer_id: data.customerId,
      store_id: data.storeId,
      billing_interval: data.billingInterval,
      auto_renew: data.autoRenew,
      next_billing_date: data.nextBillingDate,
      status: data.status,
      payment_method: data.paymentMethod,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await supabase
        .from("service_package_recurrences")
        .update(payload)
        .eq("id", data.id)
        .eq("store_id", data.storeId)
        .select()
        .single();
      if (error) throw new Error("Erro ao atualizar recorrência: " + error.message);
      return updated;
    } else {
      const { data: inserted, error } = await supabase
        .from("service_package_recurrences")
        .insert(payload)
        .select()
        .single();
      if (error) throw new Error("Erro ao salvar recorrência: " + error.message);
      return inserted;
    }
  });

/**
 * PDV: Venda direta no caixa de Pacote/Combo/Assinatura ou Serviço Avulso,
 * com vínculo ao cliente, registro no caixa, transação financeira, emissão de passe e baixa de estoque.
 */
export const sellPackageOrServiceAtPos = createServerFn({ method: "POST" })
  .validator(
    z.object({
      kind: z.enum(["package", "service"]),
      item_id: z.string().uuid(),
      qty: z.number().int().min(1).default(1),
      payment_method: z.enum(["cash", "pix", "credit", "debit", "other"]),
      register_id: z.string().uuid().optional(),
      customer_id: z.string().uuid().nullable().optional(),
      customer_name: z.string().optional(),
      purchase_mode: z.enum(["one_time", "subscription"]).default("one_time"),
      discount_cents: z.number().int().min(0).default(0),
      tenders: z
        .array(
          z.object({
            method: z.enum(PAYMENT_METHODS),
            amount_cents: z.number().int().positive(),
            status: z.enum(["paid", "pending", "billed"]).default("paid"),
            installments: z.number().int().min(1).max(48).optional(),
          }),
        )
        .max(10)
        .optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);
    const storeId = identity.store_id || (await resolveTenantStoreId());
    if (!storeId) throw new Error("Loja não selecionada.");

    const supabase = getServerClient();
    const mappedPayMethod = input.payment_method === "credit" || input.payment_method === "debit"
      ? "credit_card"
      : input.payment_method;

    let itemTitle = "Item PDV";
    let unitPriceCents = 0;
    let totalCredits = 0;
    let pkgAny: any = null;

    if (input.kind === "package") {
      const { data: pkg, error: pkgErr } = await supabase
        .from("service_packages")
        .select(PACKAGE_SELECT_QUERY)
        .eq("id", input.item_id)
        .eq("store_id", storeId)
        .single();
      if (pkgErr || !pkg) throw new Error("Pacote/Combo não encontrado nesta loja.");
      pkgAny = pkg;
      itemTitle = pkgAny.title;
      unitPriceCents = Number(pkgAny.price_cents || 0);
      totalCredits = Math.max(1, Number(pkgAny.total_credits || 1)) * input.qty;
    } else {
      const { data: svc, error: svcErr } = await supabase
        .from("booking_services")
        .select("id, title, price_cents, duration_minutes")
        .eq("id", input.item_id)
        .eq("store_id", storeId)
        .single();
      if (svcErr || !svc) throw new Error("Serviço não encontrado nesta loja.");
      itemTitle = svc.title;
      unitPriceCents = Number(svc.price_cents || 0);
    }

    const finalTotalCents = Math.max(0, unitPriceCents * input.qty - input.discount_cents);
    const targetCustomerId = input.customer_id || null;

    const tenderList: PaymentTender[] = input.tenders?.length
      ? input.tenders.map((t) => ({ ...t, status: t.status }))
      : finalTotalCents > 0
        ? [{ method: normalizePaymentMethod(input.payment_method), amount_cents: finalTotalCents, status: "paid" as const }]
        : [];
    if (input.tenders?.length) {
      const check = validateTenders(tenderList, finalTotalCents);
      if (!check.ok) {
        throw new Error(check.errors.join(" "));
      }
    }

    // 1. Criar Pedido PDV
    const distinctPosMethods = Array.from(new Set(tenderList.map((t) => t.method)));
    const orderPayMethod =
      distinctPosMethods.length > 1
        ? "mixed"
        : distinctPosMethods.length === 1
          ? distinctPosMethods[0]
          : mappedPayMethod;

    const { data: orderData } = await supabase
      .from("orders")
      .insert({
        store_id: storeId,
        customer_id: targetCustomerId,
        status: "paid",
        payment_method: orderPayMethod,
        total_cents: finalTotalCents,
        delivery_type: "in_store",
        delivery_address: {
          recipient_name: input.customer_name?.trim() || "Cliente Balcão PDV",
          notes: `PDV ${input.kind === "package" ? "Combo/Pacote" : "Serviço"}: ${itemTitle} (${input.qty}x)`,
        },
      })
      .select("id")
      .single();

    const orderId = orderData?.id || null;

    // 2. Registrar entrada no Caixa Aberto por forma recebida (se houver register_id)
    if (input.register_id) {
      const paidTenders = tenderList.filter((t) => t.status === "paid");
      for (const t of paidTenders) {
        await supabase
          .from("cash_register_entries")
          .insert({
            cash_register_id: input.register_id,
            order_id: orderId,
            entry_type: "sale",
            amount_cents: t.amount_cents,
            payment_method: toCashRegisterMethod(t.method),
            notes: `PDV: ${itemTitle} (${input.qty}x)`,
            created_by: identity.id,
          })
          .then(() => null, () => null);
      }
    }

    // 3. Registrar Transação Financeira
    await recordPackageFinancialTransaction(supabase, {
      storeId,
      createdBy: identity.id,
      orderId,
      amountCents: finalTotalCents,
      description: `PDV ${input.kind === "package" ? "Combo/Pacote" : "Serviço"}: ${itemTitle} (${mappedPayMethod.toUpperCase()})`,
      isPos: true,
    });

    // 4. Se for Pacote/Combo: emitir passe + ledger + recorrência (se assinatura) + baixa de produtos
    let passId: string | null = null;
    if (input.kind === "package" && pkgAny) {
      if (targetCustomerId) {
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + Number(pkgAny.validity_days || 30));

        const isSubscription = input.purchase_mode === "subscription" && Boolean(pkgAny.allow_subscription || pkgAny.is_recurring);
        const { data: pass } = await supabase
          .from("customer_service_passes")
          .insert({
            store_id: storeId,
            customer_id: targetCustomerId,
            package_id: pkgAny.id,
            order_id: orderId,
            total_credits: totalCredits,
            remaining_credits: totalCredits,
            expires_at: expiresAt.toISOString(),
            status: "active",
            auto_renew: isSubscription,
            package_snapshot: {
              title: pkgAny.title,
              description: pkgAny.description,
              package_type: pkgAny.package_type || "combo",
              cover_image_url: pkgAny.cover_image_url || null,
              price_cents: finalTotalCents,
              validity_days: pkgAny.validity_days,
              total_credits: totalCredits,
              purchased_at: new Date().toISOString(),
              payment_method: mappedPayMethod,
            },
            unit_price_cents: Math.round(finalTotalCents / totalCredits),
            notes: `Venda PDV (${input.qty}x)`,
          })
          .select("id")
          .single();

        if (pass?.id) {
          passId = pass.id;
          await supabase.from("service_pass_ledger").insert({
            pass_id: pass.id,
            movement_type: "credit_grant",
            credits_delta: totalCredits,
            balance_after: totalCredits,
            reason: `Venda PDV "${pkgAny.title}" (${input.qty}x)`,
          });

          if (isSubscription) {
            const cycle = pkgAny.subscription_billing_cycle || pkgAny.recurrence_interval || "monthly";
            await supabase.from("service_package_recurrences").insert({
              customer_pass_id: pass.id,
              package_id: pkgAny.id,
              customer_id: targetCustomerId,
              store_id: storeId,
              billing_interval: cycle,
              auto_renew: true,
              next_billing_date: addBillingCycleToDate(new Date(), cycle).toISOString(),
              status: "active",
              payment_method: mappedPayMethod,
            });
          }
        }
      }

      await deductComboProductsStock(supabase, storeId, pkgAny.service_package_items || [], input.qty);
    } else if (input.kind === "service") {
      await deductServiceMaterialsStock(supabase, storeId, input.item_id);
    }

    return {
      success: true,
      order_id: orderId,
      pass_id: passId,
      total_cents: finalTotalCents,
      item_title: itemTitle,
    };
  });
