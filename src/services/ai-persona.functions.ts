/**
 * ai-persona.functions.ts — Motor de Persona Comportamental Preditiva (Omni-Persona Engine)
 *
 * Compila a telemetria do usuário (buscas, afinidades, cliques, tempo de tela, ticket médio)
 * num payload JSON ultra-denso e otimizado para tokens, pronto para injeção silenciosa
 * nos prompts de IA (SDR, Recomendações, Buscas Semânticas e BioLinks).
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getCurrentIdentity } from "@/services/cart-helpers";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import {
  computeDeterministicPersona,
  type BuyingStage,
  type PersonaIntent,
  type PersonaLeadSignal,
  type PersonaOrderSignal,
  type PersonaSearchSignal,
  type PersonaSignalEvent,
} from "@/lib/crm/persona-intelligence-engine";
import {
  classifyCustomerRecord,
  isMissingColumnError,
} from "@/lib/crm/customer-qualification";

export interface PersonaDenseContext {
  affinities: string[]; // ex: ["eletronicos:0.85", "calcados:0.60"]
  recent_searches: string[]; // ex: ["iphone 13", "tenis corrida"]
  unmet_searches: string[]; // buscas com 0 resultados
  intent: PersonaIntent;
  buying_stage: BuyingStage;
  propensity_score: number;
  rfv_stage: string;
  price_bracket: "budget" | "balanced" | "premium";
  avg_ticket_cents: number;
  total_interactions: number;
  recent_entities_viewed: Array<{ type: string; id: string; title?: string }>;
  recommended_tone: "agile" | "consultative" | "promotional" | "exclusive";
  next_best_action: string;
  signals_used: string[];
}

/**
 * Helper interno para geração de contexto de persona no servidor (zero-overhead).
 */
export async function getAiPersonaContextInternal(params: {
  userId?: string | null;
  sessionId?: string | null;
  civilId?: string | null;
  storeId?: string | null;
}): Promise<PersonaDenseContext> {
  const supabase = getServerClient();
  const uid = params.userId || params.civilId || null;
  const sid = params.sessionId || null;
  const storeId = params.storeId || null;

  // Guarda defensiva: sem identidade nem sessão, nunca consultar tabelas globais sem filtro
  if (!uid && !sid) {
    return {
      affinities: [],
      recent_searches: [],
      unmet_searches: [],
      intent: "curious",
      buying_stage: "discovery",
      propensity_score: 15,
      rfv_stage: "unknown",
      price_bracket: "balanced",
      avg_ticket_cents: 0,
      total_interactions: 0,
      recent_entities_viewed: [],
      recommended_tone: "consultative",
      next_best_action: "Capturar interesse inicial via formulário ou triagem WhatsApp.",
      signals_used: [],
    };
  }

  const filterCol = uid ? "user_id" : "session_id";
  const filterVal = (uid || sid) as string;

  // 1. Coleta paralela de telemetria real + histórico transacional
  const [affRes, searchRes, behRes, telRes, ordRes, custRes] = await Promise.all([
    supabase
      .from("user_category_affinity")
      .select("niche, total_score")
      .eq(filterCol, filterVal)
      .order("total_score", { ascending: false })
      .limit(6),
    supabase
      .from("search_history")
      .select("query, normalized_query, results_count, niche, created_at")
      .eq(filterCol, filterVal)
      .order("created_at", { ascending: false })
      .limit(15),
    supabase
      .from("user_behavior_events")
      .select("event_type, entity_type, entity_id, dwell_time_ms, metadata, created_at")
      .eq(filterCol, filterVal)
      .order("created_at", { ascending: false })
      .limit(25),
    supabase
      .from("telemetry_logs")
      .select("event_type, path, dwell_time_ms, metadata, created_at")
      .eq(filterCol, filterVal)
      .order("created_at", { ascending: false })
      .limit(25),
    uid
      ? (() => {
          let q = supabase
            .from("orders")
            .select("status, total_cents, created_at")
            .eq("customer_id", uid)
            .order("created_at", { ascending: false })
            .limit(20);
          if (storeId) q = q.eq("store_id", storeId);
          return q;
        })()
      : Promise.resolve({ data: [] as any[] }),
    uid
      ? (() => {
          let q = supabase
            .from("customers_crm")
            .select("total_orders, total_spent_cents, last_order_at, last_nps_score, referrals_converted_count, channel")
            .eq("profile_id", uid)
            .limit(1);
          if (storeId) q = q.eq("store_id", storeId);
          return q.maybeSingle();
        })()
      : Promise.resolve({ data: null as any }),
  ]);

  const affinitiesInput = (affRes.data || []).map((a: any) => ({
    niche: String(a.niche || "geral"),
    score: Number(a.total_score || 0),
  }));

  const searchesInput: PersonaSearchSignal[] = (searchRes.data || []).map((s: any) => ({
    query: String(s.query || ""),
    normalizedQuery: s.normalized_query,
    resultsCount: Number(s.results_count ?? 0),
    niche: s.niche,
    createdAt: s.created_at,
  }));

  const eventsInput: PersonaSignalEvent[] = [
    ...(behRes.data || []).map((ev: any) => ({
      eventType: String(ev.event_type || "view_item"),
      entityType: ev.entity_type,
      entityId: ev.entity_id,
      dwellTimeMs: Number(ev.dwell_time_ms || 0),
      priceCents: typeof ev.metadata?.price_cents === "number" ? ev.metadata.price_cents : null,
      title: ev.metadata?.title || null,
      createdAt: ev.created_at,
    })),
    ...(telRes.data || []).map((tl: any) => ({
      eventType: String(tl.event_type || "pageview"),
      entityType: tl.metadata?.entity_type || null,
      entityId: tl.metadata?.entity_id || null,
      dwellTimeMs: Number(tl.dwell_time_ms || 0),
      priceCents: typeof tl.metadata?.price_cents === "number" ? tl.metadata.price_cents : null,
      title: tl.metadata?.title || tl.path || null,
      createdAt: tl.created_at,
    })),
  ];

  const ordersInput: PersonaOrderSignal[] = (ordRes.data || []).map((o: any) => ({
    status: String(o.status || "pending"),
    totalCents: Number(o.total_cents || 0),
    createdAt: o.created_at,
  }));

  const custRow = custRes.data as any;
  const computed = computeDeterministicPersona({
    nicheId: affinitiesInput[0]?.niche || "default",
    affinities: affinitiesInput,
    searches: searchesInput,
    events: eventsInput,
    orders: ordersInput,
    customer: custRow
      ? {
          totalOrders: custRow.total_orders,
          totalSpentCents: custRow.total_spent_cents,
          lastOrderAt: custRow.last_order_at,
          lastNpsScore: custRow.last_nps_score,
          referralsConvertedCount: custRow.referrals_converted_count,
          channel: custRow.channel,
        }
      : null,
  });

  const personaContext: PersonaDenseContext = {
    affinities: computed.affinities,
    recent_searches: computed.recentSearches,
    unmet_searches: computed.unmetSearches,
    intent: computed.intent,
    buying_stage: computed.buyingStage,
    propensity_score: computed.propensityScore,
    rfv_stage: computed.rfvStage,
    price_bracket: computed.priceBracket,
    avg_ticket_cents: computed.avgTicketCents,
    total_interactions: computed.totalInteractions,
    recent_entities_viewed: computed.recentEntitiesViewed,
    recommended_tone: computed.recommendedTone,
    next_best_action: computed.nextBestAction,
    signals_used: computed.signalsUsed,
  };

  // Salvar / atualizar perfil de persona sem duplicar sessões anônimas
  try {
    const profilePayload = {
      user_id: uid,
      session_id: sid,
      persona_code: computed.personaCode,
      persona_group: "consumer",
      intent_classification: computed.intent,
      price_sensitivity: computed.priceBracket,
      top_niches: computed.affinities,
      recent_queries: computed.recentSearches,
      avg_ticket_cents: computed.avgTicketCents,
      interaction_count: computed.totalInteractions,
      last_active_at: new Date().toISOString(),
      token_dense_context: personaContext as any,
      updated_at: new Date().toISOString(),
    };

    if (uid) {
      const { error: upsertErr } = await supabase
        .from("ai_persona_profiles")
        .upsert(profilePayload, { onConflict: "user_id" });
      if (upsertErr) {
        console.warn("[ai-persona] Upsert ai_persona_profiles aviso:", upsertErr.message);
      }
    } else if (sid) {
      const { data: existingAnon } = await supabase
        .from("ai_persona_profiles")
        .select("id")
        .eq("session_id", sid)
        .is("user_id", null)
        .limit(1)
        .maybeSingle();

      if (existingAnon?.id) {
        await supabase
          .from("ai_persona_profiles")
          .update(profilePayload)
          .eq("id", existingAnon.id);
      } else {
        await supabase.from("ai_persona_profiles").insert(profilePayload);
      }
    }
  } catch {
    // Ignorar falha assíncrona de cache de persona
  }

  return personaContext;
}

/**
 * Server Function: buildAiPersonaContext
 * Endpoint BFF para compilar a telemetria do usuário num JSON token-denso
 */
export const buildAiPersonaContext = createServerFn({ method: "POST" })
  .validator(
    z.object({
      civilId: z.string().uuid().optional(),
      userId: z.string().uuid().optional(),
      sessionId: z.string().optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const { getServerIdentity } = await import("@/lib/server-access");
    const { isPlatformAdminIdentity } = await import("@/lib/identity-core");
    const callerIdentity = await getServerIdentity().catch(() => null);

    let effectiveUserId: string | null = null;
    let effectiveSessionId: string | null = null;

    const requestedUserId = input.userId || input.civilId || null;
    if (requestedUserId) {
      if (!callerIdentity?.id) {
        throw new Error("Unauthorized: Autenticação obrigatória para consultar persona de usuário.");
      }
      if (callerIdentity.id !== requestedUserId && !isPlatformAdminIdentity(callerIdentity)) {
        throw new Error("Forbidden: Não autorizado a consultar persona de outro usuário.");
      }
      effectiveUserId = requestedUserId;
    } else if (callerIdentity?.id) {
      effectiveUserId = callerIdentity.id;
    }

    if (!effectiveUserId) {
      try {
        const identity = await getCurrentIdentity();
        effectiveUserId = identity.customer_id;
        effectiveSessionId = input.sessionId && input.sessionId === identity.session_token
          ? input.sessionId
          : identity.session_token;
      } catch {
        // Visitante não autenticado sem sessão válida
      }
    } else if (input.sessionId) {
      effectiveSessionId = input.sessionId;
    }

    const context = await getAiPersonaContextInternal({
      userId: effectiveUserId,
      sessionId: effectiveSessionId,
      civilId: effectiveUserId,
    });

    const compressedContext = JSON.stringify(context);

    return {
      success: true,
      context,
      compressedContext,
      tokenEstimate: Math.ceil(compressedContext.length / 4),
    };
  });

export interface StorePersonaOverviewItem {
  id: string;
  sourceType: "customer" | "lead" | "visitor";
  displayName: string;
  phone: string | null;
  email: string | null;
  customerId: string | null;
  leadId: string | null;
  userId: string | null;
  sessionId: string | null;
  persona_code: string;
  intent_classification: PersonaIntent;
  buying_stage: BuyingStage;
  buying_stage_label: string;
  propensity_score: number;
  rfv_stage: string;
  rfv_score: number;
  price_sensitivity: "budget" | "balanced" | "premium";
  avg_ticket_cents: number;
  total_spent_cents: number;
  total_purchases: number;
  interaction_count: number;
  top_niches: string[];
  recent_queries: string[];
  unmet_queries: string[];
  recent_entities_viewed: Array<{ type: string; id: string; title?: string }>;
  signals_used: string[];
  next_best_action: string;
  recommended_tone: string;
  channel: string | null;
  last_active_at: string;
  token_dense_context: PersonaDenseContext & { ai_synthesis?: PersonaAiSynthesis | null };
  ai_synthesis: PersonaAiSynthesis | null;
}

export interface PersonaAiSynthesis {
  executive_summary: string;
  buying_stage_reasoning: string;
  objections_predicted: string[];
  recommended_approach: string;
  whatsapp_opener_script: string;
  recommended_offers: string[];
  generated_at: string;
}

/**
 * Server Function: listStorePersonasOverview
 * Compila personas reais da loja a partir de customers_crm, leads_crm, orders,
 * ai_persona_profiles, user_category_affinity, search_history, user_behavior_events e telemetry_logs.
 */
export const listStorePersonasOverview = createServerFn({ method: "GET" })
  .validator(
    z.object({
      intent: z.enum(["all", "curious", "warm", "ready_to_buy", "bargain_hunter", "vip"]).optional().default("all"),
      buyingStage: z
        .enum(["all", "discovery", "consideration", "decision", "post_purchase", "retention_vip", "churn_risk"])
        .optional()
        .default("all"),
      search: z.string().optional().default(""),
      limit: z.number().int().min(1).max(100).optional().default(40),
    }).optional()
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "support"]);

    const filterIntent = data?.intent || "all";
    const filterStage = data?.buyingStage || "all";
    const searchNeedle = (data?.search || "").trim().toLowerCase();
    const limit = data?.limit || 40;
    const storeId = identity.store_id;

    // 1. Buscar base real da loja em paralelo: loja, clientes, leads, pedidos e perfis cacheados
    const [storeRes, customersRes, leadsRes, ordersRes] = await Promise.all([
      storeId
        ? supabase.from("stores").select("primary_niche_id, name").eq("id", storeId).maybeSingle()
        : Promise.resolve({ data: null as any }),
      storeId
        ? (async () => {
            const selWithRel =
              "id, full_name, name, phone, email, profile_id, channel, status, deleted_at, relationship_type, document, tags, notes, lifetime_lead_count, custom_fields, total_orders, total_spent_cents, last_order_at, last_nps_score, referrals_converted_count, rfv_stage, rfv_score, behavioral_profile, updated_at, created_at";
            const selFallback =
              "id, full_name, name, phone, email, profile_id, channel, status, deleted_at, document, tags, notes, lifetime_lead_count, custom_fields, total_orders, total_spent_cents, last_order_at, last_nps_score, referrals_converted_count, rfv_stage, rfv_score, behavioral_profile, updated_at, created_at";
            let res = await supabase
              .from("customers_crm")
              .select(selWithRel)
              .eq("store_id", storeId)
              .is("deleted_at", null)
              .neq("status", "merged")
              .order("updated_at", { ascending: false })
              .limit(200);
            if (res.error && isMissingColumnError(res.error, "relationship_type")) {
              res = await supabase
                .from("customers_crm")
                .select(selFallback)
                .eq("store_id", storeId)
                .is("deleted_at", null)
                .neq("status", "merged")
                .order("updated_at", { ascending: false })
                .limit(200);
            }
            return res;
          })()
        : Promise.resolve({ data: [] as any[] }),
      storeId
        ? supabase
            .from("leads_crm")
            .select(
              "id, customer_id, full_name, phone, email, status, estimated_value_cents, niche, destination, source_channel, updated_at, created_at",
            )
            .eq("store_id", storeId)
            .order("updated_at", { ascending: false })
            .limit(150)
        : Promise.resolve({ data: [] as any[] }),
      storeId
        ? supabase
            .from("orders")
            .select("id, customer_id, buyer_id, status, total_cents, created_at")
            .eq("store_id", storeId)
            .order("created_at", { ascending: false })
            .limit(300)
        : Promise.resolve({ data: [] as any[] }),
    ]);

    const storeNiche = (storeRes.data as any)?.primary_niche_id || "default";
    const customers = (customersRes.data || []) as any[];
    const leads = (leadsRes.data || []) as any[];
    const orders = (ordersRes.data || []) as any[];

    const userIdSet = new Set<string>();
    for (const c of customers) {
      if (c.profile_id) userIdSet.add(String(c.profile_id));
    }
    for (const o of orders) {
      if (o.buyer_id) userIdSet.add(String(o.buyer_id));
    }
    const scopedUserIds = Array.from(userIdSet);

    // 2. Buscar telemetria real para os usuários vinculados + buscas recentes
    const [profilesRes, affRes, behRes, telRes, searchesRes] = await Promise.all([
      scopedUserIds.length > 0
        ? supabase
            .from("ai_persona_profiles")
            .select("*")
            .in("user_id", scopedUserIds)
            .order("last_active_at", { ascending: false })
            .limit(150)
        : supabase
            .from("ai_persona_profiles")
            .select("*")
            .order("last_active_at", { ascending: false })
            .limit(30),
      scopedUserIds.length > 0
        ? supabase
            .from("user_category_affinity")
            .select("user_id, session_id, niche, total_score")
            .in("user_id", scopedUserIds)
            .limit(300)
        : Promise.resolve({ data: [] as any[] }),
      scopedUserIds.length > 0
        ? supabase
            .from("user_behavior_events")
            .select("user_id, session_id, event_type, entity_type, entity_id, dwell_time_ms, metadata, created_at")
            .in("user_id", scopedUserIds)
            .order("created_at", { ascending: false })
            .limit(400)
        : Promise.resolve({ data: [] as any[] }),
      scopedUserIds.length > 0
        ? supabase
            .from("telemetry_logs")
            .select("user_id, session_id, event_type, path, dwell_time_ms, metadata, created_at")
            .in("user_id", scopedUserIds)
            .order("created_at", { ascending: false })
            .limit(400)
        : Promise.resolve({ data: [] as any[] }),
      scopedUserIds.length > 0
        ? supabase
            .from("search_history")
            .select("user_id, session_id, query, normalized_query, results_count, niche, created_at")
            .in("user_id", scopedUserIds)
            .order("created_at", { ascending: false })
            .limit(200)
        : supabase
            .from("search_history")
            .select("user_id, session_id, query, normalized_query, results_count, niche, created_at")
            .order("created_at", { ascending: false })
            .limit(40),
    ]);

    const rawProfiles = (profilesRes.data || []) as any[];
    const rawAffinities = (affRes.data || []) as any[];
    const rawBehavior = (behRes.data || []) as any[];
    const rawTelemetry = (telRes.data || []) as any[];
    const rawSearches = (searchesRes.data || []) as any[];

    // Índices auxiliares em memória O(1)
    const profileByUserId = new Map<string, any>();
    for (const p of rawProfiles) {
      if (p.user_id) profileByUserId.set(String(p.user_id), p);
    }

    const affByUser = new Map<string, Array<{ niche: string; score: number }>>();
    for (const a of rawAffinities) {
      const k = a.user_id ? String(a.user_id) : "";
      if (!k) continue;
      const list = affByUser.get(k) || [];
      list.push({ niche: String(a.niche || "geral"), score: Number(a.total_score || 0) });
      affByUser.set(k, list);
    }

    const eventsByUser = new Map<string, PersonaSignalEvent[]>();
    for (const ev of rawBehavior) {
      const k = ev.user_id ? String(ev.user_id) : "";
      if (!k) continue;
      const list = eventsByUser.get(k) || [];
      list.push({
        eventType: String(ev.event_type || "view_item"),
        entityType: ev.entity_type,
        entityId: ev.entity_id,
        dwellTimeMs: Number(ev.dwell_time_ms || 0),
        priceCents: typeof ev.metadata?.price_cents === "number" ? ev.metadata.price_cents : null,
        title: ev.metadata?.title || null,
        createdAt: ev.created_at,
      });
      eventsByUser.set(k, list);
    }
    for (const tl of rawTelemetry) {
      const k = tl.user_id ? String(tl.user_id) : "";
      if (!k) continue;
      const list = eventsByUser.get(k) || [];
      list.push({
        eventType: String(tl.event_type || "pageview"),
        entityType: tl.metadata?.entity_type || null,
        entityId: tl.metadata?.entity_id || null,
        dwellTimeMs: Number(tl.dwell_time_ms || 0),
        priceCents: typeof tl.metadata?.price_cents === "number" ? tl.metadata.price_cents : null,
        title: tl.metadata?.title || tl.path || null,
        createdAt: tl.created_at,
      });
      eventsByUser.set(k, list);
    }

    const searchesByUser = new Map<string, PersonaSearchSignal[]>();
    for (const s of rawSearches) {
      const k = s.user_id ? String(s.user_id) : "";
      if (!k) continue;
      const list = searchesByUser.get(k) || [];
      list.push({
        query: String(s.query || ""),
        normalizedQuery: s.normalized_query,
        resultsCount: Number(s.results_count ?? 0),
        niche: s.niche,
        createdAt: s.created_at,
      });
      searchesByUser.set(k, list);
    }

    const ordersByCustomerId = new Map<string, PersonaOrderSignal[]>();
    const ordersByBuyerId = new Map<string, PersonaOrderSignal[]>();
    for (const o of orders) {
      const sig: PersonaOrderSignal = {
        status: String(o.status || "pending"),
        totalCents: Number(o.total_cents || 0),
        createdAt: o.created_at,
      };
      if (o.customer_id) {
        const list = ordersByCustomerId.get(String(o.customer_id)) || [];
        list.push(sig);
        ordersByCustomerId.set(String(o.customer_id), list);
      }
      if (o.buyer_id) {
        const list = ordersByBuyerId.get(String(o.buyer_id)) || [];
        list.push(sig);
        ordersByBuyerId.set(String(o.buyer_id), list);
      }
    }

    const leadsByCustomerId = new Map<string, PersonaLeadSignal[]>();
    const orphanLeads: any[] = [];
    for (const l of leads) {
      const sig: PersonaLeadSignal = {
        status: String(l.status || "new"),
        estimatedValueCents: l.estimated_value_cents ? Number(l.estimated_value_cents) : null,
        niche: l.niche || storeNiche,
        createdAt: l.updated_at || l.created_at,
      };
      if (l.customer_id) {
        const list = leadsByCustomerId.get(String(l.customer_id)) || [];
        list.push(sig);
        leadsByCustomerId.set(String(l.customer_id), list);
      } else {
        orphanLeads.push(l);
      }
    }

    const allPersonas: StorePersonaOverviewItem[] = [];
    const seenUserIds = new Set<string>();

    // 3A. Compilar Personas reais de Clientes CRM
    for (const c of customers) {
      const uid = c.profile_id ? String(c.profile_id) : null;
      if (uid) seenUserIds.add(uid);
      const cachedProfile = uid ? profileByUserId.get(uid) : null;
      const custOrders = [
        ...(ordersByCustomerId.get(String(c.id)) || []),
        ...(uid ? ordersByBuyerId.get(uid) || [] : []),
      ];
      const custLeads = leadsByCustomerId.get(String(c.id)) || [];
      const custEvents = uid ? eventsByUser.get(uid) || [] : [];
      const custSearches = uid ? searchesByUser.get(uid) || [] : [];
      const custAffinities = uid ? affByUser.get(uid) || [] : [];

      const computed = computeDeterministicPersona({
        nicheId: storeNiche,
        affinities: custAffinities,
        searches: custSearches,
        events: custEvents,
        orders: custOrders,
        leads: custLeads,
        customer: {
          totalOrders: c.total_orders,
          totalSpentCents: c.total_spent_cents,
          lastOrderAt: c.last_order_at,
          lastNpsScore: c.last_nps_score,
          referralsConvertedCount: c.referrals_converted_count,
          channel: c.channel,
        },
      });

      const aiSynthesis =
        (c.behavioral_profile as any)?.ai_synthesis ||
        (cachedProfile?.token_dense_context as any)?.ai_synthesis ||
        null;

      const denseContext: PersonaDenseContext & { ai_synthesis?: PersonaAiSynthesis | null } = {
        affinities: computed.affinities,
        recent_searches: computed.recentSearches,
        unmet_searches: computed.unmetSearches,
        intent: computed.intent,
        buying_stage: computed.buyingStage,
        propensity_score: computed.propensityScore,
        rfv_stage: computed.rfvStage,
        price_bracket: computed.priceBracket,
        avg_ticket_cents: computed.avgTicketCents,
        total_interactions: computed.totalInteractions,
        recent_entities_viewed: computed.recentEntitiesViewed,
        recommended_tone: computed.recommendedTone,
        next_best_action: computed.nextBestAction,
        signals_used: computed.signalsUsed,
        ...(aiSynthesis ? { ai_synthesis: aiSynthesis } : {}),
      };

      allPersonas.push({
        id: `customer:${c.id}`,
        sourceType: "customer",
        displayName: String(c.full_name || c.name || "Cliente sem nome"),
        phone: c.phone || null,
        email: c.email || null,
        customerId: String(c.id),
        leadId: null,
        userId: uid,
        sessionId: cachedProfile?.session_id || null,
        persona_code: computed.personaCode,
        intent_classification: computed.intent,
        buying_stage: computed.buyingStage,
        buying_stage_label: computed.buyingStageLabel,
        propensity_score: computed.propensityScore,
        rfv_stage: computed.rfvStage,
        rfv_score: computed.rfvScore,
        price_sensitivity: computed.priceBracket,
        avg_ticket_cents: computed.avgTicketCents,
        total_spent_cents: computed.totalSpentCents,
        total_purchases: computed.totalPurchases,
        interaction_count: computed.totalInteractions,
        top_niches: computed.affinities,
        recent_queries: computed.recentSearches,
        unmet_queries: computed.unmetSearches,
        recent_entities_viewed: computed.recentEntitiesViewed,
        signals_used: computed.signalsUsed,
        next_best_action: computed.nextBestAction,
        recommended_tone: computed.recommendedTone,
        channel: c.channel || null,
        last_active_at:
          cachedProfile?.last_active_at ||
          c.last_order_at ||
          c.updated_at ||
          c.created_at ||
          new Date().toISOString(),
        token_dense_context: denseContext,
        ai_synthesis: aiSynthesis,
      });
    }

    // 3B. Compilar Personas reais de Leads ainda não promovidos a clientes
    for (const l of orphanLeads) {
      const computed = computeDeterministicPersona({
        nicheId: l.niche || storeNiche,
        leads: [
          {
            status: String(l.status || "new"),
            estimatedValueCents: l.estimated_value_cents ? Number(l.estimated_value_cents) : null,
            niche: l.niche || storeNiche,
            createdAt: l.updated_at || l.created_at,
          },
        ],
      });

      const denseContext: PersonaDenseContext = {
        affinities: computed.affinities,
        recent_searches: computed.recentSearches,
        unmet_searches: computed.unmetSearches,
        intent: computed.intent,
        buying_stage: computed.buyingStage,
        propensity_score: computed.propensityScore,
        rfv_stage: computed.rfvStage,
        price_bracket: computed.priceBracket,
        avg_ticket_cents: computed.avgTicketCents,
        total_interactions: computed.totalInteractions,
        recent_entities_viewed: computed.recentEntitiesViewed,
        recommended_tone: computed.recommendedTone,
        next_best_action: computed.nextBestAction,
        signals_used: computed.signalsUsed,
      };

      allPersonas.push({
        id: `lead:${l.id}`,
        sourceType: "lead",
        displayName: String(l.full_name || "Lead sem nome"),
        phone: l.phone || null,
        email: l.email || null,
        customerId: null,
        leadId: String(l.id),
        userId: null,
        sessionId: null,
        persona_code: computed.personaCode,
        intent_classification: computed.intent,
        buying_stage: computed.buyingStage,
        buying_stage_label: computed.buyingStageLabel,
        propensity_score: computed.propensityScore,
        rfv_stage: computed.rfvStage,
        rfv_score: computed.rfvScore,
        price_sensitivity: computed.priceBracket,
        avg_ticket_cents: computed.avgTicketCents,
        total_spent_cents: 0,
        total_purchases: 0,
        interaction_count: computed.totalInteractions,
        top_niches: l.niche ? [`${l.niche}:1.00`] : computed.affinities,
        recent_queries: l.destination ? [String(l.destination)] : [],
        unmet_queries: [],
        recent_entities_viewed: [],
        signals_used: computed.signalsUsed,
        next_best_action: computed.nextBestAction,
        recommended_tone: computed.recommendedTone,
        channel: l.source_channel || "lead",
        last_active_at: l.updated_at || l.created_at || new Date().toISOString(),
        token_dense_context: denseContext,
        ai_synthesis: null,
      });
    }

    // 3C. Incluir perfis comportamentais de visitantes/compradores que ainda não estão em customers_crm
    for (const p of rawProfiles) {
      if (p.user_id && seenUserIds.has(String(p.user_id))) continue;
      const uid = p.user_id ? String(p.user_id) : null;
      const computed = computeDeterministicPersona({
        nicheId: storeNiche,
        affinities: uid ? affByUser.get(uid) || [] : [],
        searches: uid ? searchesByUser.get(uid) || [] : [],
        events: uid ? eventsByUser.get(uid) || [] : [],
        orders: uid ? ordersByBuyerId.get(uid) || [] : [],
      });

      const ctx = (p.token_dense_context || {}) as any;
      const aiSynthesis = ctx?.ai_synthesis || null;

      allPersonas.push({
        id: `visitor:${p.id}`,
        sourceType: "visitor",
        displayName: uid ? "Comprador Autenticado" : "Visitante Anônimo",
        phone: null,
        email: null,
        customerId: null,
        leadId: null,
        userId: uid,
        sessionId: p.session_id || null,
        persona_code: p.persona_code || computed.personaCode,
        intent_classification: (p.intent_classification as PersonaIntent) || computed.intent,
        buying_stage: (ctx.buying_stage as BuyingStage) || computed.buyingStage,
        buying_stage_label: computed.buyingStageLabel,
        propensity_score: Number(ctx.propensity_score ?? computed.propensityScore),
        rfv_stage: String(ctx.rfv_stage || computed.rfvStage),
        rfv_score: computed.rfvScore,
        price_sensitivity: (p.price_sensitivity as any) || computed.priceBracket,
        avg_ticket_cents: Number(p.avg_ticket_cents || computed.avgTicketCents),
        total_spent_cents: computed.totalSpentCents,
        total_purchases: computed.totalPurchases,
        interaction_count: Number(p.interaction_count || computed.totalInteractions),
        top_niches: Array.isArray(p.top_niches) ? p.top_niches : computed.affinities,
        recent_queries: Array.isArray(p.recent_queries) ? p.recent_queries : computed.recentSearches,
        unmet_queries: Array.isArray(ctx.unmet_searches) ? ctx.unmet_searches : computed.unmetSearches,
        recent_entities_viewed: Array.isArray(ctx.recent_entities_viewed) ? ctx.recent_entities_viewed : [],
        signals_used: Array.isArray(ctx.signals_used) ? ctx.signals_used : computed.signalsUsed,
        next_best_action: ctx.next_best_action || computed.nextBestAction,
        recommended_tone: ctx.recommended_tone || computed.recommendedTone,
        channel: "site",
        last_active_at: p.last_active_at || p.updated_at || new Date().toISOString(),
        token_dense_context: {
          affinities: Array.isArray(p.top_niches) ? p.top_niches : computed.affinities,
          recent_searches: Array.isArray(p.recent_queries) ? p.recent_queries : computed.recentSearches,
          unmet_searches: computed.unmetSearches,
          intent: (p.intent_classification as PersonaIntent) || computed.intent,
          buying_stage: (ctx.buying_stage as BuyingStage) || computed.buyingStage,
          propensity_score: Number(ctx.propensity_score ?? computed.propensityScore),
          rfv_stage: String(ctx.rfv_stage || computed.rfvStage),
          price_bracket: (p.price_sensitivity as any) || computed.priceBracket,
          avg_ticket_cents: Number(p.avg_ticket_cents || computed.avgTicketCents),
          total_interactions: Number(p.interaction_count || computed.totalInteractions),
          recent_entities_viewed: Array.isArray(ctx.recent_entities_viewed) ? ctx.recent_entities_viewed : [],
          recommended_tone: ctx.recommended_tone || computed.recommendedTone,
          next_best_action: ctx.next_best_action || computed.nextBestAction,
          signals_used: computed.signalsUsed,
          ...(aiSynthesis ? { ai_synthesis: aiSynthesis } : {}),
        },
        ai_synthesis: aiSynthesis,
      });
    }

    // Ordenar por maior score de propensão e atividade recente
    allPersonas.sort((a, b) => {
      if (b.propensity_score !== a.propensity_score) {
        return b.propensity_score - a.propensity_score;
      }
      return Date.parse(b.last_active_at) - Date.parse(a.last_active_at);
    });

    // 4. Distribuições reais sobre o conjunto COMPLETO da loja (antes dos filtros!)
    const intentCounts: Record<PersonaIntent, number> = {
      ready_to_buy: 0,
      warm: 0,
      curious: 0,
      bargain_hunter: 0,
      vip: 0,
    };
    const buyingStageCounts: Record<BuyingStage, number> = {
      discovery: 0,
      consideration: 0,
      decision: 0,
      post_purchase: 0,
      retention_vip: 0,
      churn_risk: 0,
    };

    for (const p of allPersonas) {
      if (intentCounts[p.intent_classification] !== undefined) {
        intentCounts[p.intent_classification] += 1;
      }
      if (buyingStageCounts[p.buying_stage] !== undefined) {
        buyingStageCounts[p.buying_stage] += 1;
      }
    }

    // 5. Aplicar filtros de UI
    let filtered = allPersonas;
    if (filterIntent !== "all") {
      filtered = filtered.filter((p) => p.intent_classification === filterIntent);
    }
    if (filterStage !== "all") {
      filtered = filtered.filter((p) => p.buying_stage === filterStage);
    }
    if (searchNeedle) {
      filtered = filtered.filter(
        (p) =>
          p.displayName.toLowerCase().includes(searchNeedle) ||
          (p.phone || "").includes(searchNeedle) ||
          (p.email || "").toLowerCase().includes(searchNeedle) ||
          p.persona_code.toLowerCase().includes(searchNeedle) ||
          p.recent_queries.some((q) => q.toLowerCase().includes(searchNeedle)),
      );
    }

    // 6. Agregação de buscas mais frequentes e demandas não atendidas (zero-results)
    const searchMap = new Map<string, { query: string; count: number; zeroResults: boolean; niche: string }>();
    for (const s of rawSearches) {
      const key = s.normalized_query;
      const existing = searchMap.get(key);
      if (existing) {
        existing.count += 1;
        if (s.results_count === 0) existing.zeroResults = true;
      } else {
        searchMap.set(key, {
          query: s.query,
          count: 1,
          zeroResults: s.results_count === 0,
          niche: s.niche || "geral",
        });
      }
    }
    const topSearches = Array.from(searchMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);

    const avgPropensity =
      allPersonas.length > 0
        ? Math.round(allPersonas.reduce((acc, p) => acc + p.propensity_score, 0) / allPersonas.length)
        : 0;

    return {
      personas: filtered.slice(0, limit),
      topSearches,
      intentDistribution: intentCounts,
      buyingStageDistribution: buyingStageCounts,
      totalCount: allPersonas.length,
      filteredCount: filtered.length,
      summaryStats: {
        avgPropensity,
        customersCount: customers.filter((c: any) => classifyCustomerRecord(c).isQualifiedCustomer).length,
        leadsCount: orphanLeads.length,
        decisionReadyCount: buyingStageCounts.decision,
        churnRiskCount: buyingStageCounts.churn_risk,
      },
    };
  });

/**
 * Server Function: syncStorePersonasFn
 * Recalcula em lote RFV e perfil comportamental determinístico na base real da loja.
 */
export const syncStorePersonasFn = createServerFn({ method: "POST" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  assertStoreAccess(identity, ["owner", "admin", "manager", "seller"]);
  const storeId = identity.store_id;
  if (!storeId) {
    throw new Error("Loja não identificada no contexto atual.");
  }

  const [storeRes, customersRes, ordersRes, leadsRes] = await Promise.all([
    supabase.from("stores").select("primary_niche_id").eq("id", storeId).maybeSingle(),
    supabase
      .from("customers_crm")
      .select("id, profile_id, total_orders, total_spent_cents, last_order_at, last_nps_score, referrals_converted_count, channel, behavioral_profile")
      .eq("store_id", storeId)
      .limit(100),
    supabase
      .from("orders")
      .select("customer_id, buyer_id, status, total_cents, created_at")
      .eq("store_id", storeId)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("leads_crm")
      .select("customer_id, status, estimated_value_cents, niche, updated_at, created_at")
      .eq("store_id", storeId)
      .limit(200),
  ]);

  const storeNiche = (storeRes.data as any)?.primary_niche_id || "default";
  const customers = (customersRes.data || []) as any[];
  const orders = (ordersRes.data || []) as any[];
  const leads = (leadsRes.data || []) as any[];

  let updatedCount = 0;
  for (const c of customers) {
    const custOrders = orders
      .filter((o) => o.customer_id === c.id || (c.profile_id && o.buyer_id === c.profile_id))
      .map((o) => ({
        status: String(o.status || "pending"),
        totalCents: Number(o.total_cents || 0),
        createdAt: o.created_at,
      }));

    const custLeads = leads
      .filter((l) => l.customer_id === c.id)
      .map((l) => ({
        status: String(l.status || "new"),
        estimatedValueCents: l.estimated_value_cents ? Number(l.estimated_value_cents) : null,
        niche: l.niche || storeNiche,
        createdAt: l.updated_at || l.created_at,
      }));

    const computed = computeDeterministicPersona({
      nicheId: storeNiche,
      orders: custOrders,
      leads: custLeads,
      customer: {
        totalOrders: c.total_orders,
        totalSpentCents: c.total_spent_cents,
        lastOrderAt: c.last_order_at,
        lastNpsScore: c.last_nps_score,
        referralsConvertedCount: c.referrals_converted_count,
        channel: c.channel,
      },
    });

    const existingBehavioral = (c.behavioral_profile || {}) as Record<string, any>;
    const { error } = await supabase
      .from("customers_crm")
      .update({
        rfv_stage: computed.rfvStage,
        rfv_score: computed.rfvScore,
        behavioral_profile: {
          ...existingBehavioral,
          buying_stage: computed.buyingStage,
          intent: computed.intent,
          propensity_score: computed.propensityScore,
          signals_used: computed.signalsUsed,
          next_best_action: computed.nextBestAction,
          synced_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", c.id)
      .eq("store_id", storeId);

    if (!error) updatedCount += 1;

    if (c.profile_id) {
      await getAiPersonaContextInternal({
        userId: String(c.profile_id),
        storeId,
      }).catch(() => {});
    }
  }

  return {
    success: true,
    syncedCustomers: updatedCount,
  };
});

const aiSynthesisOutputSchema = z.object({
  executive_summary: z.string(),
  buying_stage_reasoning: z.string(),
  objections_predicted: z.array(z.string()).default([]),
  recommended_approach: z.string(),
  whatsapp_opener_script: z.string(),
  recommended_offers: z.array(z.string()).default([]),
});

/**
 * Server Function: analyzePersonaWithAiFn
 * Gera diagnóstico tático real via LLM (executeUnifiedAiCall) usando exclusivamente
 * os sinais reais do cliente/lead/visitante e persiste em ai_persona_profiles / customers_crm.
 */
export const analyzePersonaWithAiFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      personaId: z.string(),
      displayName: z.string(),
      customerId: z.string().uuid().nullable().optional(),
      leadId: z.string().uuid().nullable().optional(),
      userId: z.string().uuid().nullable().optional(),
      sessionId: z.string().nullable().optional(),
      buyingStage: z.string(),
      buyingStageLabel: z.string(),
      intent: z.string(),
      propensityScore: z.number(),
      rfvStage: z.string(),
      avgTicketCents: z.number(),
      totalSpentCents: z.number(),
      totalPurchases: z.number(),
      topNiches: z.array(z.string()).default([]),
      recentQueries: z.array(z.string()).default([]),
      unmetQueries: z.array(z.string()).default([]),
      signalsUsed: z.array(z.string()).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "support"]);
    const storeId = identity.store_id;

    // Enriquecer com últimas notas de lead ou histórico real se houver
    let leadNotesContext = "";
    if (data.leadId && storeId) {
      const { data: leadRow } = await supabase
        .from("leads_crm")
        .select("notes, destination, status, source_channel")
        .eq("id", data.leadId)
        .eq("store_id", storeId)
        .maybeSingle();
      if (leadRow) {
        leadNotesContext = `Lead Status: ${leadRow.status}; Canal: ${leadRow.source_channel || "N/A"}; Destino/Interesse: ${leadRow.destination || "N/A"}; Notas: ${String(leadRow.notes || "").slice(0, 400)}`;
      }
    }

    const systemPrompt = `Você é um Especialista Sênior em Inteligência Comercial, CRM e Psicologia de Consumo.
Analise os dados REAIS abaixo de um comprador/lead e gere um diagnóstico tático objetivo em JSON válido.
Regras estritas:
- Nunca invente compras, valores ou buscas que não estejam nos dados fornecidos.
- Baseie o raciocínio exclusivamente nos sinais observados.
- Retorne JSON com exatamente as chaves:
  - "executive_summary": string (máx 2 frases)
  - "buying_stage_reasoning": string (por que está no estágio ${data.buyingStageLabel})
  - "objections_predicted": string[] (2 a 3 objeções prováveis)
  - "recommended_approach": string (estratégia tática direta)
  - "whatsapp_opener_script": string (mensagem pronta, natural e humana para enviar no WhatsApp usando o nome ${data.displayName})
  - "recommended_offers": string[] (2 sugestões de oferta ou gancho comercial)`;

    const userPrompt = JSON.stringify({
      nome: data.displayName,
      estagio_compra: data.buyingStageLabel,
      intencao: data.intent,
      propensao_0_100: data.propensityScore,
      estagio_rfv: data.rfvStage,
      total_compras: data.totalPurchases,
      total_gasto_reais: (data.totalSpentCents / 100).toFixed(2),
      ticket_medio_reais: (data.avgTicketCents / 100).toFixed(2),
      afinidades_nicho: data.topNiches,
      buscas_recentes: data.recentQueries,
      buscas_sem_resultado: data.unmetQueries,
      sinais_observados: data.signalsUsed,
      contexto_lead: leadNotesContext || null,
    });

    const aiRes = await executeUnifiedAiCall({
      storeId: storeId || undefined,
      ownerId: identity.id,
      feature: "crm_persona_tactical_synthesis",
      taskType: "fast_json",
      expectJson: true,
      systemPrompt,
      userPrompt,
      maxTokens: 700,
    });

    if (!aiRes?.text) {
      throw new Error("Não foi possível gerar análise de IA no momento.");
    }

    let parsedRaw: unknown;
    try {
      const cleaned = aiRes.text
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim();
      parsedRaw = JSON.parse(cleaned);
    } catch {
      throw new Error("Resposta da IA não retornou JSON estruturado válido.");
    }

    const parsed = aiSynthesisOutputSchema.parse(parsedRaw);
    const synthesis: PersonaAiSynthesis = {
      ...parsed,
      generated_at: new Date().toISOString(),
    };

    // Persistir em customers_crm.behavioral_profile quando aplicável
    if (data.customerId && storeId) {
      const { data: custRow } = await supabase
        .from("customers_crm")
        .select("behavioral_profile")
        .eq("id", data.customerId)
        .eq("store_id", storeId)
        .maybeSingle();
      const prev = ((custRow as any)?.behavioral_profile || {}) as Record<string, any>;
      await supabase
        .from("customers_crm")
        .update({
          behavioral_profile: { ...prev, ai_synthesis: synthesis },
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.customerId)
        .eq("store_id", storeId);
    }

    // Persistir em ai_persona_profiles.token_dense_context quando aplicável
    if (data.userId) {
      const { data: profRow } = await supabase
        .from("ai_persona_profiles")
        .select("id, token_dense_context")
        .eq("user_id", data.userId)
        .maybeSingle();
      if (profRow?.id) {
        const prevCtx = ((profRow as any).token_dense_context || {}) as Record<string, any>;
        await supabase
          .from("ai_persona_profiles")
          .update({
            token_dense_context: { ...prevCtx, ai_synthesis: synthesis },
            updated_at: new Date().toISOString(),
          })
          .eq("id", profRow.id);
      }
    }

    return {
      success: true,
      synthesis,
      provider: aiRes.provider,
      model: aiRes.modelUsed,
    };
  });
