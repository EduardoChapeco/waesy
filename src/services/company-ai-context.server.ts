/**
 * company-ai-context.server.ts — Motor Unificado de Contexto Empresarial, Setorial,
 * Territorial (IBGE/Geomarketing), Portfólio Multi-Nicho e Inteligência Competitiva.
 *
 * Projetado para alimentar TODAS as IAs de Estratégia e Marketing com dados reais
 * do workspace, degradando graciosamente se alguma fonte auxiliar estiver vazia
 * ou indisponível, sem jamais inventar métricas ou vazar dados privados cross-tenant.
 */

import { getServerClient } from "@/lib/supabase";
import { getIbgeMarketIntelligence } from "@/services/ibge-market-intelligence.functions";
import {
  matchesNicheKeywords,
  resolveNicheStrategicScope,
  type CatalogOfferingEntityType,
  type CompanyAiContextSnapshot,
  type CompanyAiContextSummaryDTO,
  type CompetitorContextEntry,
  type ContextGapItem,
  type UnifiedCatalogOffering,
} from "@/lib/ai/niche-strategic-scopes";
import { normalizeDiacriticText } from "@/lib/utils";

export interface BuildCompanyAiContextParams {
  storeId: string;
  includeIbge?: boolean;
  includeRegionalCompetitors?: boolean;
  includeCatalog?: boolean;
  includeStrategicMemory?: boolean;
}

function parseJsonSafe<T>(value: unknown, fallback: T): T {
  if (!value) return fallback;
  if (typeof value === "object") return value as T;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return (parsed ?? fallback) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

async function safeQuery<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

function normalizeNameKey(name: string | null | undefined): string {
  return normalizeDiacriticText(name || "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function buildCompanyAiContext(
  params: BuildCompanyAiContextParams,
): Promise<CompanyAiContextSnapshot> {
  const {
    storeId,
    includeIbge = true,
    includeRegionalCompetitors = true,
    includeCatalog = true,
    includeStrategicMemory = true,
  } = params;

  const supabase = getServerClient();

  // 1. Dados cadastrais da loja
  const storeRow = await safeQuery<Record<string, any> | null>(async () => {
    const { data, error } = await supabase
      .from("stores")
      .select(
        "id, name, slug, description, address, city, state, zip_code, cnpj, phone, email, custom_domain, settings, ai_knowledge_base, enabled_modules, publish_to_marketplace, payment_instructions, google_rating, google_review_count",
      )
      .eq("id", storeId)
      .maybeSingle();
    if (error) return null;
    return data as Record<string, any> | null;
  }, null);

  const settings = parseJsonSafe<Record<string, any>>(storeRow?.settings, {});
  const segmentRaw =
    (typeof settings.niche === "string" && settings.niche) ||
    (typeof settings.segment === "string" && settings.segment) ||
    (typeof settings.type === "string" && settings.type) ||
    (typeof settings.category === "string" && settings.category) ||
    null;

  const nicheScope = resolveNicheStrategicScope(
    storeRow ? { ...storeRow, settings } : { settings },
  );

  const city = typeof storeRow?.city === "string" && storeRow.city.trim() ? storeRow.city.trim() : null;
  const state = typeof storeRow?.state === "string" && storeRow.state.trim() ? storeRow.state.trim() : null;
  const address = typeof storeRow?.address === "string" && storeRow.address.trim() ? storeRow.address.trim() : null;
  const neighborhood =
    typeof settings.neighborhood === "string" && settings.neighborhood.trim()
      ? settings.neighborhood.trim()
      : null;

  const enabledModules = Array.isArray(storeRow?.enabled_modules)
    ? storeRow.enabled_modules.map(String)
    : Array.isArray(settings.enabled_modules)
      ? settings.enabled_modules.map(String)
      : [];

  const googleReviewCount =
    typeof storeRow?.google_review_count === "number" && storeRow.google_review_count > 0
      ? storeRow.google_review_count
      : null;
  const googleRating =
    googleReviewCount && typeof storeRow?.google_rating === "number" && storeRow.google_rating > 0
      ? storeRow.google_rating
      : null;

  const locationLabel =
    city && state ? `${city} - ${state}` : city || state || "Localidade não informada";

  // 2. Consultas paralelas resilientes (Catálogo, Concorrentes, IBGE, Viabilidade, Memória)
  const [
    productsRows,
    servicesRows,
    tourismRows,
    classifiedRows,
    eventRows,
    monitoredRows,
    directoryRows,
    regionalStoresRows,
    ibgeData,
    viabilityRow,
    brandDnaRow,
    bmcRow,
    briefingRow,
    knowledgeDocsRows,
    brandVoiceRow,
  ] = await Promise.all([
    includeCatalog
      ? safeQuery<any[]>(async () => {
          const { data } = await supabase
            .from("products")
            .select("id, title, description, price_cents, brand, status")
            .eq("store_id", storeId)
            .in("status", ["active", "published"])
            .order("created_at", { ascending: false })
            .limit(15);
          return Array.isArray(data) ? data : [];
        }, [])
      : Promise.resolve([]),

    includeCatalog
      ? safeQuery<any[]>(async () => {
          const { data } = await supabase
            .from("booking_services")
            .select("id, title, description, price_cents, duration_minutes, category, modality")
            .eq("store_id", storeId)
            .eq("status", "active")
            .order("title", { ascending: true })
            .limit(15);
          return Array.isArray(data) ? data : [];
        }, [])
      : Promise.resolve([]),

    includeCatalog
      ? safeQuery<any[]>(async () => {
          const { data } = await supabase
            .from("tourism_experiences")
            .select("id, title, destination, location, category, price_cents, departure_date, return_date, total_seats, available_seats")
            .eq("store_id", storeId)
            .order("created_at", { ascending: false })
            .limit(15);
          return Array.isArray(data) ? data : [];
        }, [])
      : Promise.resolve([]),

    includeCatalog
      ? safeQuery<any[]>(async () => {
          const { data } = await supabase
            .from("classifieds")
            .select("id, title, content, category, deal_type, price_cents, city, state")
            .eq("store_id", storeId)
            .in("status", ["active", "published"])
            .order("created_at", { ascending: false })
            .limit(15);
          return Array.isArray(data) ? data : [];
        }, [])
      : Promise.resolve([]),

    includeCatalog
      ? safeQuery<any[]>(async () => {
          const { data } = await supabase
            .from("events")
            .select("id, title, description, category, city, start_date")
            .eq("store_id", storeId)
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            .limit(10);
          return Array.isArray(data) ? data : [];
        }, [])
      : Promise.resolve([]),

    safeQuery<any[]>(async () => {
      const { data } = await supabase
        .from("market_competitors")
        .select(
          "id, name, website_url, instagram_handle, notes, snapshots:competitor_snapshots(extracted_dna, marketing_hooks, captured_at)",
        )
        .eq("store_id", storeId)
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(10);
      return Array.isArray(data) ? data : [];
    }, []),

    includeRegionalCompetitors && city
      ? safeQuery<any[]>(async () => {
          const { data } = await supabase
            .from("directory_listings")
            .select("id, business_name, category, metadata, city, address, rating, reviews_count")
            .ilike("city", `%${city}%`)
            .limit(40);
          return Array.isArray(data) ? data : [];
        }, [])
      : Promise.resolve([]),

    includeRegionalCompetitors && city
      ? safeQuery<any[]>(async () => {
          const { data } = await supabase
            .from("stores")
            .select("id, name, city, state, address, settings, google_rating, google_review_count")
            .eq("publish_to_marketplace", true)
            .ilike("city", `%${city}%`)
            .neq("id", storeId)
            .limit(30);
          return Array.isArray(data) ? data : [];
        }, [])
      : Promise.resolve([]),

    includeIbge && city
      ? safeQuery(
          () => getIbgeMarketIntelligence({ data: { cityName: city, state: state || undefined } }),
          null,
        )
      : Promise.resolve(null),

    safeQuery<Record<string, any> | null>(async () => {
      const { data } = await supabase
        .from("market_viability_studies")
        .select("verdict, simlab_synthesis, discovered_competitors")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data) return data as Record<string, any>;
      const { data: fallbackData } = await supabase
        .from("store_viability_studies")
        .select("verdict, simlab_synthesis, discovered_competitors")
        .eq("store_id", storeId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return (fallbackData as Record<string, any> | null) ?? null;
    }, null),

    includeStrategicMemory
      ? safeQuery<Record<string, any> | null>(async () => {
          const { data } = await supabase
            .from("brand_dna_profiles")
            .select(
              "archetype, archetype_justification, tone_of_voice, tone_rules, content_pillars, forbidden_words, swot_analysis, seven_sins_triggers",
            )
            .eq("store_id", storeId)
            .maybeSingle();
          return (data as Record<string, any> | null) ?? null;
        }, null)
      : Promise.resolve(null),

    includeStrategicMemory
      ? safeQuery<Record<string, any> | null>(async () => {
          const { data } = await supabase
            .from("store_business_model_canvas")
            .select(
              "key_partners, key_activities, key_resources, value_propositions, customer_relationships, channels, customer_segments, cost_structure, revenue_streams",
            )
            .eq("store_id", storeId)
            .maybeSingle();
          return (data as Record<string, any> | null) ?? null;
        }, null)
      : Promise.resolve(null),

    includeStrategicMemory
      ? safeQuery<Record<string, any> | null>(async () => {
          const { data, error } = await supabase
            .from("briefings")
            .select("*")
            .eq("store_id", storeId)
            .maybeSingle();
          if (error) return null;
          return (data as Record<string, any> | null) ?? null;
        }, null)
      : Promise.resolve(null),

    includeStrategicMemory
      ? safeQuery<any[]>(async () => {
          const { data } = await supabase
            .from("store_knowledge_documents")
            .select("id, title, source_type, status")
            .eq("store_id", storeId)
            .eq("status", "ready")
            .order("updated_at", { ascending: false })
            .limit(20);
          return Array.isArray(data) ? data : [];
        }, [])
      : Promise.resolve([]),

    includeStrategicMemory
      ? safeQuery<Record<string, any> | null>(async () => {
          const { data } = await supabase
            .from("ai_brand_voice_settings")
            .select("persona_name, formality, verbosity, approved_examples, forbidden_terms")
            .eq("store_id", storeId)
            .maybeSingle();
          return (data as Record<string, any> | null) ?? null;
        }, null)
      : Promise.resolve(null),
  ]);

  // 3. Normalizar catálogo multi-nicho
  const offerings: UnifiedCatalogOffering[] = [
    ...tourismRows.map((t) => ({
      id: String(t.id),
      entityType: "tourism_experience" as const,
      entityLabel: "Turismo",
      title: String(t.title || "Roteiro"),
      description: t.destination ? `Destino: ${t.destination}` : null,
      priceCents: typeof t.price_cents === "number" ? t.price_cents : null,
      category: t.category ? String(t.category) : null,
      metadataSummary: [
        t.destination ? `Destino: ${t.destination}` : null,
        t.departure_date ? `Saída: ${t.departure_date}` : null,
        typeof t.available_seats === "number" ? `Vagas disp.: ${t.available_seats}` : null,
      ]
        .filter(Boolean)
        .join(", ") || null,
    })),
    ...servicesRows.map((s) => ({
      id: String(s.id),
      entityType: "booking_service" as const,
      entityLabel: "Serviço",
      title: String(s.title || "Serviço"),
      description: s.description ? String(s.description) : null,
      priceCents: typeof s.price_cents === "number" ? s.price_cents : null,
      category: s.category ? String(s.category) : null,
      metadataSummary: [
        typeof s.duration_minutes === "number" ? `${s.duration_minutes} min` : null,
        s.modality ? String(s.modality) : null,
      ]
        .filter(Boolean)
        .join(", ") || null,
    })),
    ...productsRows.map((p) => ({
      id: String(p.id),
      entityType: "product" as const,
      entityLabel: "Produto",
      title: String(p.title || "Produto"),
      description: p.description ? String(p.description) : null,
      priceCents: typeof p.price_cents === "number" ? p.price_cents : null,
      category: p.brand ? String(p.brand) : null,
      metadataSummary: p.brand ? `Marca: ${p.brand}` : null,
    })),
    ...classifiedRows.map((c) => ({
      id: String(c.id),
      entityType: "classified" as const,
      entityLabel: "Anúncio",
      title: String(c.title || "Anúncio"),
      description: c.content ? String(c.content) : null,
      priceCents: typeof c.price_cents === "number" ? c.price_cents : null,
      category: c.category ? String(c.category) : null,
      metadataSummary: [c.deal_type ? String(c.deal_type) : null, c.city ? String(c.city) : null]
        .filter(Boolean)
        .join(", ") || null,
    })),
    ...eventRows.map((e) => ({
      id: String(e.id),
      entityType: "event" as const,
      entityLabel: "Evento",
      title: String(e.title || "Evento"),
      description: e.description ? String(e.description) : null,
      priceCents: null,
      category: e.category ? String(e.category) : null,
      metadataSummary: [e.city ? String(e.city) : null, e.start_date ? String(e.start_date) : null]
        .filter(Boolean)
        .join(", ") || null,
    })),
  ];

  // 4. Concorrentes Monitorados (Tier A)
  const seenCompNames = new Set<string>();
  const ownNameKey = normalizeNameKey(storeRow?.name);
  if (ownNameKey) seenCompNames.add(ownNameKey);

  const monitored: CompetitorContextEntry[] = monitoredRows
    .filter((r) => Boolean(r?.name))
    .map((r) => {
      const snaps = Array.isArray(r.snapshots) ? r.snapshots : [];
      const latestSnap =
        snaps.length > 0
          ? [...snaps].sort(
              (a, b) =>
                new Date(b.captured_at || 0).getTime() - new Date(a.captured_at || 0).getTime(),
            )[0]
          : null;
      const dna = parseJsonSafe<Record<string, any>>(latestSnap?.extracted_dna, {});
      seenCompNames.add(normalizeNameKey(r.name));
      return {
        id: String(r.id),
        name: String(r.name),
        tier: "monitored_radar" as const,
        city: null,
        address: null,
        category: null,
        websiteUrl: r.website_url || null,
        instagramHandle: r.instagram_handle || null,
        notes: r.notes || null,
        rating: null,
        reviewCount: null,
        extractedStrengths: Array.isArray(dna.strengths) ? dna.strengths.map(String) : [],
        extractedWeaknesses: Array.isArray(dna.weaknesses) ? dna.weaknesses.map(String) : [],
        differentiationGap: typeof dna.differentiation_gap === "string" && dna.differentiation_gap ? dna.differentiation_gap : null,
        marketingHooks: Array.isArray(latestSnap?.marketing_hooks) ? latestSnap.marketing_hooks.map(String) : [],
      };
    });

  // 5. Concorrentes Regionais (Tier B: Stores públicas no marketplace + Diretório no mesmo nicho/cidade)
  const regional: CompetitorContextEntry[] = [];

  for (const st of regionalStoresRows) {
    if (regional.length >= 8) break;
    const stName = typeof st?.name === "string" ? st.name.trim() : "";
    if (!stName) continue;
    const key = normalizeNameKey(stName);
    if (!key || seenCompNames.has(key)) continue;

    const stSettings = parseJsonSafe<Record<string, any>>(st.settings, {});
    const stCandidateText = [
      stName,
      stSettings.niche,
      stSettings.segment,
      stSettings.type,
      stSettings.category,
    ]
      .filter(Boolean)
      .join(" ");

    if (!matchesNicheKeywords(stCandidateText, nicheScope, { ...st, settings: stSettings })) {
      continue;
    }

    seenCompNames.add(key);
    const revCount =
      typeof st.google_review_count === "number" && st.google_review_count > 0
        ? st.google_review_count
        : null;
    const ratingVal =
      revCount && typeof st.google_rating === "number" && st.google_rating > 0
        ? st.google_rating
        : null;

    regional.push({
      id: `store-${st.id}`,
      name: stName,
      tier: "regional_marketplace",
      city: st.city || city,
      address: st.address || null,
      category: stSettings.segment || stSettings.niche || nicheScope.nicheLabel,
      websiteUrl: null,
      instagramHandle: null,
      notes: null,
      rating: ratingVal,
      reviewCount: revCount,
      extractedStrengths: [],
      extractedWeaknesses: [],
      differentiationGap: null,
      marketingHooks: [],
    });
  }

  for (const dir of directoryRows) {
    if (regional.length >= 8) break;
    const dirName = typeof dir?.business_name === "string" ? dir.business_name.trim() : "";
    if (!dirName) continue;
    const key = normalizeNameKey(dirName);
    if (!key || seenCompNames.has(key)) continue;

    const meta = parseJsonSafe<Record<string, any>>(dir.metadata, {});
    const dirText = [dirName, dir.category, meta.subcategory, meta.segment].filter(Boolean).join(" ");
    if (!matchesNicheKeywords(dirText, nicheScope)) continue;

    seenCompNames.add(key);
    const revCount =
      typeof dir.reviews_count === "number" && dir.reviews_count > 0 ? dir.reviews_count : null;
    const ratingVal =
      revCount && typeof dir.rating === "number" && dir.rating > 0 ? dir.rating : null;

    regional.push({
      id: `dir-${dir.id}`,
      name: dirName,
      tier: "regional_directory",
      city: dir.city || city,
      address: dir.address || null,
      category: meta.subcategory || dir.category || null,
      websiteUrl: null,
      instagramHandle: null,
      notes: null,
      rating: ratingVal,
      reviewCount: revCount,
      extractedStrengths: [],
      extractedWeaknesses: [],
      differentiationGap: null,
      marketingHooks: [],
    });
  }

  // 6. Memória Estratégica (Brand DNA, Voz da Marca, BMC, Briefing e RAG)
  const swotObj = parseJsonSafe<Record<string, any>>(brandDnaRow?.swot_analysis, {});
  const brandVoiceForbidden = Array.isArray((brandVoiceRow as any)?.forbidden_terms)
    ? (brandVoiceRow as any).forbidden_terms.map(String)
    : [];
  const profileForbidden = Array.isArray(brandDnaRow?.forbidden_words)
    ? brandDnaRow.forbidden_words.map(String)
    : [];
  const mergedForbiddenWords = Array.from(new Set([...profileForbidden, ...brandVoiceForbidden]));

  const brandDna =
    brandDnaRow || brandVoiceRow
      ? {
          archetype: String(brandDnaRow?.archetype || ""),
          archetypeJustification: brandDnaRow?.archetype_justification || null,
          toneOfVoice: String(
            brandDnaRow?.tone_of_voice ||
              (brandVoiceRow?.formality ? `Formalidade ${brandVoiceRow.formality}` : ""),
          ),
          toneRules: Array.isArray(brandDnaRow?.tone_rules) ? brandDnaRow.tone_rules.map(String) : [],
          contentPillars: Array.isArray(brandDnaRow?.content_pillars)
            ? brandDnaRow.content_pillars.map(String)
            : [],
          forbiddenWords: mergedForbiddenWords,
          swotAnalysis: {
            strengths: Array.isArray(swotObj.strengths) ? swotObj.strengths.map(String) : [],
            weaknesses: Array.isArray(swotObj.weaknesses) ? swotObj.weaknesses.map(String) : [],
            opportunities: Array.isArray(swotObj.opportunities)
              ? swotObj.opportunities.map(String)
              : [],
            threats: Array.isArray(swotObj.threats) ? swotObj.threats.map(String) : [],
          },
          sevenSinsTriggers: parseJsonSafe<Record<string, string>>(
            brandDnaRow?.seven_sins_triggers,
            {},
          ),
        }
      : null;

  let bmcSummary: Record<string, string[]> | null = null;
  if (bmcRow) {
    const extractTexts = (arr: unknown): string[] =>
      Array.isArray(arr)
        ? arr
            .map((it) => (typeof it === "string" ? it : String((it as any)?.text || "")))
            .filter(Boolean)
        : [];
    const candidateBmc: Record<string, string[]> = {
      key_partners: extractTexts(bmcRow.key_partners),
      key_activities: extractTexts(bmcRow.key_activities),
      key_resources: extractTexts(bmcRow.key_resources),
      value_propositions: extractTexts(bmcRow.value_propositions),
      customer_relationships: extractTexts(bmcRow.customer_relationships),
      channels: extractTexts(bmcRow.channels),
      customer_segments: extractTexts(bmcRow.customer_segments),
      cost_structure: extractTexts(bmcRow.cost_structure),
      revenue_streams: extractTexts(bmcRow.revenue_streams),
    };
    if (Object.values(candidateBmc).some((v) => v.length > 0)) {
      bmcSummary = candidateBmc;
    }
  }

  let briefingSummary: CompanyAiContextSnapshot["strategicMemory"]["briefingSummary"] = null;
  if (briefingRow) {
    const icp = parseJsonSafe<Record<string, any>>(briefingRow.ideal_customer_profile, {});
    const comp = parseJsonSafe<Record<string, any>>(briefingRow.company ?? icp.company, {});
    const aud = parseJsonSafe<Record<string, any>>(briefingRow.audience ?? icp.audience, {});
    const cont = parseJsonSafe<Record<string, any>>(briefingRow.content ?? icp.content, {});
    briefingSummary = {
      tagline: comp.tagline || null,
      valueProposition: comp.value_proposition || cont.value_proposition || null,
      differentials: comp.differentials || null,
      targetAudience: aud.description || icp.description || null,
      brandPersonality: aud.personality || icp.personality || null,
      toneOfVoice: cont.tone_of_voice || null,
      avoidTopics: cont.avoid_topics || null,
      contentPillars: Array.isArray(cont.pillars) ? cont.pillars.map(String) : [],
      keywords: Array.isArray(cont.keywords) ? cont.keywords.map(String) : [],
      completenessScore: Number(briefingRow.completeness_score ?? icp.completeness_score ?? 0),
    };
  }

  // 7. Prontidão & Lacunas de Contexto
  const activeSignals: string[] = [];
  const missingGaps: ContextGapItem[] = [];
  let readiness = 0;

  if (storeRow?.name) {
    readiness += 15;
    activeSignals.push(`Empresa: ${storeRow.name}`);
  }
  if (storeRow?.description && storeRow.description.trim().length > 15) {
    readiness += 15;
    activeSignals.push("Descrição institucional preenchida");
  } else {
    missingGaps.push({
      key: "description",
      label: "Descrição da empresa",
      description: "Descreva serviços, diferenciais e história para análises mais precisas.",
      actionRoute: "/workspace/configuracoes",
      actionLabel: "Completar empresa",
    });
  }

  if (city && address) {
    readiness += 15;
    activeSignals.push(`Endereço completo em ${locationLabel}`);
  } else if (city) {
    readiness += 10;
    activeSignals.push(`Cidade cadastrada: ${locationLabel}`);
    missingGaps.push({
      key: "address",
      label: "Endereço físico completo",
      description: "Informe rua e bairro para refinar concorrentes próximos e ponto comercial.",
      actionRoute: "/workspace/configuracoes?tab=contato",
      actionLabel: "Informar endereço",
    });
  } else {
    missingGaps.push({
      key: "location",
      label: "Cidade e endereço da empresa",
      description: "Sem cidade/UF cadastrados a IA não consegue cruzar dados do IBGE e concorrentes locais.",
      actionRoute: "/workspace/configuracoes?tab=contato",
      actionLabel: "Definir localização",
    });
  }

  if (offerings.length > 0) {
    readiness += 20;
    activeSignals.push(`${offerings.length} oferta(s) no portfólio (${nicheScope.catalogEntityLabels})`);
  } else {
    missingGaps.push({
      key: "catalog",
      label: `Catálogo (${nicheScope.catalogEntityLabels})`,
      description: "Cadastre ao menos 1 produto, serviço ou pacote para embasar forças e campanhas.",
      actionRoute:
        nicheScope.nicheId === "tourism"
          ? "/workspace/turismo/viagens"
          : "/workspace/catalogo/produtos",
      actionLabel: "Cadastrar catálogo",
    });
  }

  if (monitored.length > 0 || regional.length > 0) {
    readiness += 15;
    activeSignals.push(
      `${monitored.length} concorrente(s) no Radar + ${regional.length} na região`,
    );
  } else {
    missingGaps.push({
      key: "competitors",
      label: "Concorrentes monitorados",
      description: "Adicione concorrentes no Radar de Mercado para comparações reais de ameaças e diferenciais.",
      actionRoute: "/workspace/inteligencia/radar",
      actionLabel: "Abrir Radar",
    });
  }

  if (
    storeRow?.ai_knowledge_base ||
    (Array.isArray(knowledgeDocsRows) && knowledgeDocsRows.length > 0) ||
    briefingSummary ||
    brandDna?.archetype ||
    bmcSummary
  ) {
    readiness += 10;
    activeSignals.push("Memória estratégica (Briefing / Perfil da Marca / Plano de Negócio / Base IA)");
  } else {
    missingGaps.push({
      key: "briefing",
      label: "Marca & Base de Conhecimento",
      description: "Defina a Identidade Visual, tom de voz e base de conhecimento para alinhar todas as IAs.",
      actionRoute: "/workspace/configuracoes?tab=conhecimento",
      actionLabel: "Configurar Base IA",
    });
  }

  if (Array.isArray(knowledgeDocsRows) && knowledgeDocsRows.length > 0) {
    activeSignals.push(`${knowledgeDocsRows.length} documento(s) indexado(s) no RAG`);
  }
  if (settings.working_hours || settings.business_hours) {
    activeSignals.push("Horários de funcionamento cadastrados");
  }
  if (settings.policies && Object.values(settings.policies).some((v) => typeof v === "string" && v.trim().length > 0)) {
    activeSignals.push("Políticas comerciais configuradas");
  }

  if (ibgeData && ibgeData.population > 0) {
    readiness += 10;
    activeSignals.push(`IBGE ${ibgeData.city}: ${ibgeData.populationFormatted} hab.`);
  }

  const rawAnchorsSource = Array.isArray(viabilityRow?.urban_anchors)
    ? viabilityRow.urban_anchors
    : Array.isArray(viabilityRow?.discovered_competitors)
      ? viabilityRow.discovered_competitors.filter((p: any) => p?.kind === "anchor")
      : [];
  const urbanAnchors = rawAnchorsSource
    .map((a: any) => (typeof a === "string" ? a : String(a?.name || "")))
    .filter(Boolean);

  return {
    storeFound: Boolean(storeRow),
    storeId,
    company: {
      name: String(storeRow?.name || ""),
      slug: storeRow?.slug || null,
      description: String(storeRow?.description || ""),
      segmentRaw,
      cnpj: storeRow?.cnpj || null,
      address,
      neighborhood,
      city,
      state,
      zipCode: storeRow?.zip_code || null,
      phone: storeRow?.phone || null,
      email: storeRow?.email || null,
      customDomain: storeRow?.custom_domain || null,
      aiKnowledgeBase: storeRow?.ai_knowledge_base || null,
      paymentInstructions: storeRow?.payment_instructions || null,
      enabledModules,
      googleRating,
      googleReviewCount,
      latitude: typeof settings.latitude === "number" ? settings.latitude : null,
      longitude: typeof settings.longitude === "number" ? settings.longitude : null,
    },
    nicheScope,
    territory: {
      locationLabel,
      ibgePopulation: ibgeData?.population && ibgeData.population > 0 ? ibgeData.population : null,
      ibgePopulationFormatted:
        ibgeData?.population && ibgeData.population > 0 ? ibgeData.populationFormatted : null,
      ibgeGdpFormatted:
        ibgeData?.gdpThousandBrl && ibgeData.gdpThousandBrl > 0 ? ibgeData.gdpFormatted : null,
      ibgePerCapitaBrl:
        ibgeData?.perCapitaGdpEstimatedBrl && ibgeData.perCapitaGdpEstimatedBrl > 0
          ? ibgeData.perCapitaGdpEstimatedBrl
          : null,
      ibgeSource: ibgeData?.source || null,
      ibgeInsight: ibgeData?.insight || null,
      ibgeMicroregionName: ibgeData?.microregion?.immediateRegionName || null,
      ibgeMicroregionPopulationFormatted: ibgeData?.microregion?.populationFormatted || null,
      ibgeMacroregionName: ibgeData?.macroregion?.intermediateRegionName || null,
      viabilityDiagnosis:
        viabilityRow?.territorial_diagnosis ||
        viabilityRow?.simlab_synthesis?.territorial_diagnosis ||
        null,
      viabilityVerdict: viabilityRow?.verdict || null,
      urbanAnchors,
    },
    offerings,
    competitors: {
      monitored,
      regional,
    },
    strategicMemory: {
      brandDna,
      bmcSummary,
      briefingSummary,
    },
    readinessScore: Math.min(readiness, 100),
    activeSignals,
    missingGaps,
  };
}

export function summarizeCompanyAiContext(
  ctx: CompanyAiContextSnapshot,
): CompanyAiContextSummaryDTO {
  const breakdown: Record<CatalogOfferingEntityType, number> = {
    product: 0,
    booking_service: 0,
    tourism_experience: 0,
    classified: 0,
    event: 0,
  };
  for (const item of ctx.offerings) {
    breakdown[item.entityType] = (breakdown[item.entityType] || 0) + 1;
  }

  return {
    storeId: ctx.storeId,
    companyName: ctx.company.name,
    nicheId: ctx.nicheScope.nicheId,
    nicheLabel: ctx.nicheScope.nicheLabel,
    operatingModel: ctx.nicheScope.operatingModel,
    locationLabel: ctx.territory.locationLabel,
    hasAddress: Boolean(ctx.company.address),
    hasDescription: Boolean(ctx.company.description?.trim()),
    hasKnowledgeBase: Boolean(ctx.company.aiKnowledgeBase?.trim()),
    ibgePopulationFormatted: ctx.territory.ibgePopulationFormatted,
    ibgePerCapitaBrl: ctx.territory.ibgePerCapitaBrl,
    offeringsCount: ctx.offerings.length,
    offeringsBreakdown: breakdown,
    offeringsPreview: ctx.offerings.slice(0, 6).map((o) => ({
      title: o.title,
      entityLabel: o.entityLabel,
      priceCents: o.priceCents,
    })),
    monitoredCompetitorsCount: ctx.competitors.monitored.length,
    regionalCompetitorsCount: ctx.competitors.regional.length,
    competitorsPreview: [...ctx.competitors.monitored, ...ctx.competitors.regional]
      .slice(0, 8)
      .map((c) => ({
        name: c.name,
        tier: c.tier,
        city: c.city,
      })),
    hasBrandDna: Boolean(ctx.strategicMemory.brandDna?.archetype),
    hasBmc: Boolean(ctx.strategicMemory.bmcSummary),
    hasBriefing: Boolean(ctx.strategicMemory.briefingSummary),
    hasViabilityStudy: Boolean(ctx.territory.viabilityDiagnosis),
    readinessScore: ctx.readinessScore,
    activeSignals: ctx.activeSignals,
    missingGaps: ctx.missingGaps,
  };
}
