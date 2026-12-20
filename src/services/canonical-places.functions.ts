/**
 * canonical-places.functions.ts
 * Engine Canônica Global de Lugares, Destinos, Atrações, Hotéis e Restaurantes:
 *  - Camada 0 (0 tokens): Lookup exato por google_place_id / canonical_slug / destination_id / global_hotel_id
 *  - Camada 1: Deduplicação híbrida via RPC resolve_canonical_place (alias + pg_trgm + Haversine 150m + pgvector)
 *  - Camada 2: Política de frescor (TTL diferenciado editorial/factual/volatile) via Source Policy Registry
 *  - Camada 3: Deep Research Worker (4 estágios, reutiliza executeUnifiedAiCall com prompt-shield)
 *  - Token Economy Hydration: hidrata todos os placeIds de um UIArtifact em 1 única query SQL batch
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { executeUnifiedAiCall } from "@/services/api-orchestrator.functions";
import { extractJsonFromAiText } from "@/lib/ai/multimodal-payload";
import {
  buildSandboxedPromptPayload,
  inspectPromptSecurity,
} from "@/lib/ai/prompt-shield";
import {
  getSourcePolicy,
  isPlaceFreshnessValid,
  type SourceType,
} from "@/lib/ai/source-policy-registry";
import { adaptVisualArtifactToWhatsAppText } from "@/lib/ai/visual-document-whatsapp";
import {
  CanonicalEntityTypeSchema,
  estimateLegBetweenPlaces,
  extractPlaceIdsFromBlocks,
  haversineDistanceKm,
  hydrateVisualPlaceDto,
  normalizePlaceKey,
  slugifyCanonicalPlace,
  UIArtifactBlockSchema,
  type CanonicalEntityType,
  type HydratedCanonicalPlaceDTO,
  type HydratedUIArtifact,
  type UIArtifactBlock,
} from "@/lib/ai/genui-travel-schema";
import { hasValidCoordinates } from "@/lib/ai/visual-blocks";

function escapeIlike(raw: string): string {
  return raw.trim().replace(/[%_\\]/g, "\\$&");
}

function estimateTokensSavedFromHydration(
  placesById: Record<string, HydratedCanonicalPlaceDTO>,
): number {
  const count = Object.keys(placesById).length;
  // Cada entidade hidratada diretamente do banco evita ~280 tokens de saída da LLM
  return count * 280;
}

export interface ResolveCanonicalPlaceInput {
  name: string;
  entityType?: CanonicalEntityType;
  cityName?: string | null;
  stateCode?: string | null;
  countryCode?: string;
  parentPlaceId?: string | null;
  slug?: string | null;
  googlePlaceId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  radiusMeters?: number;
  allowCreate?: boolean;
  editorialHint?: Partial<HydratedCanonicalPlaceDTO["editorial_data"]>;
  factualHint?: Partial<HydratedCanonicalPlaceDTO["factual_data"]>;
  visualHint?: Partial<HydratedCanonicalPlaceDTO["visual_assets"]>;
  sourceType?: SourceType;
  sourceDomain?: string;
  sourceUrl?: string | null;
}

/**
 * Pipeline único de resolução e deduplicação de entidades canônicas.
 * Nunca duplica registros com o mesmo google_place_id, slug+parent, alias ou
 * proximidade Haversine <= 150m com mesmo entity_type.
 */
export async function resolveCanonicalPlace(
  supabase: any,
  input: ResolveCanonicalPlaceInput,
): Promise<{
  place: HydratedCanonicalPlaceDTO | null;
  matchReason: string;
  created: boolean;
  freshness: ReturnType<typeof isPlaceFreshnessValid> | null;
}> {
  const cleanName = String(input.name || "").trim();
  const normalizedName = normalizePlaceKey(cleanName);
  const slug = input.slug?.trim() || slugifyCanonicalPlace(cleanName);
  const city = input.cityName?.trim() || null;

  if (!cleanName && !input.googlePlaceId && !slug) {
    return { place: null, matchReason: "empty_input", created: false, freshness: null };
  }

  // Camada 0 + 1: RPC híbrida no banco (exato + alias + Haversine 150m + trigram)
  try {
    const { data: matches, error: rpcErr } = await supabase.rpc(
      "resolve_canonical_place",
      {
        p_name: cleanName,
        p_entity_type: input.entityType ?? null,
        p_city_name: city,
        p_parent_place_id: input.parentPlaceId ?? null,
        p_slug: slug || null,
        p_google_place_id: input.googlePlaceId ?? null,
        p_latitude: hasValidCoordinates(input.latitude, input.longitude)
          ? Number(input.latitude)
          : null,
        p_longitude: hasValidCoordinates(input.latitude, input.longitude)
          ? Number(input.longitude)
          : null,
        p_radius_meters: input.radiusMeters ?? 150,
        p_embedding: null,
      },
    );

    if (!rpcErr && Array.isArray(matches) && matches.length > 0) {
      const top = matches[0];
      const { data: row } = await supabase
        .from("canonical_places")
        .select("*")
        .eq("id", top.place_id)
        .maybeSingle();

      if (row) {
        // Se o nome informado for uma variação ainda não listada, acrescenta como alias
        if (
          cleanName &&
          normalizePlaceKey(row.name) !== normalizedName &&
          !Array.isArray(row.aliases)
        ) {
          await supabase
            .from("canonical_places")
            .update({ aliases: [cleanName] })
            .eq("id", row.id);
        } else if (
          cleanName &&
          normalizePlaceKey(row.name) !== normalizedName &&
          !(row.aliases as string[]).some(
            (a) => normalizePlaceKey(a) === normalizedName,
          )
        ) {
          await supabase
            .from("canonical_places")
            .update({ aliases: [...row.aliases, cleanName].slice(0, 20) })
            .eq("id", row.id);
        }

        const freshness = isPlaceFreshnessValid(row);
        return {
          place: hydrateVisualPlaceDto(row),
          matchReason: String(top.match_reason || "matched"),
          created: false,
          freshness,
        };
      }
    }
  } catch {
    // Fallback direto caso a migration ainda esteja sendo aplicada
  }

  // Fallback de lookup direto sem RPC (exato por slug + cidade)
  if (slug) {
    let q = supabase
      .from("canonical_places")
      .select("*")
      .eq("canonical_slug", slug)
      .neq("status", "retired")
      .limit(1);
    if (city) q = q.ilike("city_name", escapeIlike(city));
    const { data: directRow } = await q.maybeSingle();
    if (directRow) {
      return {
        place: hydrateVisualPlaceDto(directRow),
        matchReason: "direct_slug_fallback",
        created: false,
        freshness: isPlaceFreshnessValid(directRow),
      };
    }
  }

  if (!input.allowCreate || !cleanName) {
    return { place: null, matchReason: "not_found", created: false, freshness: null };
  }

  // Camada 3: criação idempotente de candidato/registro canônico
  const nowIso = new Date().toISOString();
  const payload = {
    parent_place_id: input.parentPlaceId ?? null,
    entity_type: input.entityType ?? "attraction",
    canonical_slug: slug || `local-${Date.now()}`,
    name: cleanName,
    normalized_name: normalizedName || cleanName.toLowerCase(),
    aliases: [],
    google_place_id: input.googlePlaceId ?? null,
    latitude: hasValidCoordinates(input.latitude, input.longitude)
      ? Number(input.latitude)
      : null,
    longitude: hasValidCoordinates(input.latitude, input.longitude)
      ? Number(input.longitude)
      : null,
    city_name: city,
    state_code: input.stateCode ?? null,
    country_code: (input.countryCode || "BR").slice(0, 2).toUpperCase(),
    visual_assets: input.visualHint ?? {},
    factual_data: input.factualHint ?? {},
    editorial_data: input.editorialHint ?? {},
    is_verified: input.sourceType === "internal_catalog" || input.sourceType === "official_site",
    status: "active",
    editorial_updated_at: input.editorialHint ? nowIso : null,
    factual_updated_at: input.factualHint ? nowIso : null,
    volatile_updated_at: nowIso,
  };

  const { data: createdRow, error: insertErr } = await supabase
    .from("canonical_places")
    .insert(payload)
    .select("*")
    .maybeSingle();

  if (insertErr || !createdRow) {
    return { place: null, matchReason: "insert_error", created: false, freshness: null };
  }

  if (input.sourceType && input.sourceDomain) {
    const policy = getSourcePolicy(input.sourceType);
    await supabase.from("canonical_place_sources").insert({
      place_id: createdRow.id,
      source_type: input.sourceType,
      source_domain: input.sourceDomain,
      source_url: input.sourceUrl ?? null,
      rights_policy_ref: policy.policyRef,
      confidence_score: input.sourceType === "official_site" ? 0.92 : 0.72,
    });
  }

  return {
    place: hydrateVisualPlaceDto(createdRow),
    matchReason: "created_new",
    created: true,
    freshness: isPlaceFreshnessValid(createdRow),
  };
}

/**
 * Token Economy Hydrator: resolve todos os placeIds de uma lista de blocos GenUI
 * em UMA única query SQL batch, injetando fotos, logos, preços, coordenadas,
 * fontes e deep links sem que a LLM precise reescrever dados do banco.
 */
export async function hydrateVisualArtifact(
  supabase: any,
  input: {
    artifactType: HydratedUIArtifact["artifactType"];
    title?: string;
    subtitle?: string;
    disclaimer?: string;
    blocks: UIArtifactBlock[];
  },
): Promise<HydratedUIArtifact> {
  const uniqueIds = extractPlaceIdsFromBlocks(input.blocks);
  const placesById: Record<string, HydratedCanonicalPlaceDTO> = {};

  if (uniqueIds.length > 0) {
    const [placesRes, sourcesRes] = await Promise.all([
      supabase
        .from("canonical_places")
        .select("*")
        .in("id", uniqueIds)
        .neq("status", "retired"),
      supabase
        .from("canonical_place_sources")
        .select("place_id, source_type, source_domain, source_url, fetched_at, confidence_score")
        .in("place_id", uniqueIds)
        .order("fetched_at", { ascending: false })
        .limit(uniqueIds.length * 4),
    ]);

    const sourcesByPlace = new Map<string, HydratedCanonicalPlaceDTO["sources"]>();
    for (const s of sourcesRes.data || []) {
      const list = sourcesByPlace.get(s.place_id) || [];
      if (list.length < 3) {
        list.push({
          source_type: s.source_type,
          source_domain: s.source_domain,
          source_url: s.source_url,
          fetched_at: s.fetched_at,
          confidence_score: Number(s.confidence_score || 0.8),
        });
      }
      sourcesByPlace.set(s.place_id, list);
    }

    for (const row of placesRes.data || []) {
      const hydrated = hydrateVisualPlaceDto({
        ...row,
        sources: sourcesByPlace.get(row.id) || [],
      });
      placesById[hydrated.id] = hydrated;
    }
  }

  return {
    artifactType: input.artifactType,
    schemaVersion: 1,
    title: input.title,
    subtitle: input.subtitle,
    blocks: input.blocks,
    placesById,
    disclaimer: input.disclaimer,
    tokensSavedEstimate: estimateTokensSavedFromHydration(placesById),
  };
}

/**
 * Monta automaticamente um Guia GenUI estruturado a partir de uma coleção de
 * locais canônicos reais já existentes no banco (0 tokens de LLM).
 */
export function composeDeterministicDestinationGuide(params: {
  destinationPlace: HydratedCanonicalPlaceDTO;
  places: HydratedCanonicalPlaceDTO[];
  profileType?: string;
}): UIArtifactBlock[] {
  const { destinationPlace, places } = params;
  const blocks: UIArtifactBlock[] = [];
  const activePlaces = places.filter((p) => p.id !== destinationPlace.id);
  const withPhotos = activePlaces.filter((p) => Boolean(p.visual_assets.cover_image_url));
  const photoIds = (withPhotos.length > 0 ? withPhotos : activePlaces)
    .slice(0, 3)
    .map((p) => p.id);

  // 1. Hero Mosaic
  blocks.push({
    type: "hero_mosaic",
    title: `${destinationPlace.name}: guia visual`,
    subtitle:
      destinationPlace.editorial_data.short_summary ||
      "Circuitos por proximidade, atrações clássicas, natureza e achados culturais.",
    destinationPlaceId: destinationPlace.id,
    photoPlaceIds: photoIds.length > 0 ? photoIds : [destinationPlace.id],
    badges: [
      { label: `${activePlaces.length} locais`, tone: "neutral" },
      ...(activePlaces.some((p) => p.editorial_data.is_hidden_gem)
        ? [{ label: "Inclui achados culturais", tone: "secret" as const }]
        : []),
      ...(activePlaces.some((p) => p.entity_type === "beach" || p.entity_type === "park")
        ? [{ label: "Praias & parques", tone: "nature" as const }]
        : []),
    ],
  });

  if (activePlaces.length === 0) {
    return blocks;
  }

  // Agrupar locais por bairro/região (clustering geográfico determinístico)
  const grouped = new Map<string, HydratedCanonicalPlaceDTO[]>();
  for (const p of activePlaces) {
    const key = (p.neighborhood || p.city_name || "Região Principal").trim();
    const list = grouped.get(key) || [];
    list.push(p);
    grouped.set(key, list);
  }

  const circuitGroups = Array.from(grouped.entries()).slice(0, 8);
  const mapGroups = circuitGroups.map(([label, items], idx) => {
    const hasBoat = items.some((p) =>
      /\b(ilha|travessia|ferry|lancha|barco)\b/i.test(p.name),
    );
    return {
      groupId: `circuit-${idx + 1}`,
      label: `Circuito ${idx + 1} — ${label}`,
      placeIds: items.map((p) => p.id),
      transportMode: (hasBoat ? "boat_ferry" : "mixed") as "boat_ferry" | "mixed",
      drawRoutePolyline: !hasBoat,
    };
  });

  // 2. Mapa Interativo de Circuitos
  blocks.push({
    type: "interactive_circuit_map",
    title: `Mapa de circuitos em ${destinationPlace.name}`,
    groups: mapGroups,
    footnote:
      "Distâncias estimadas entre atrações do mesmo circuito. Travessias marítimas não traçam rota rodoviária.",
  });

  // 3. Tabela Logística
  const logisticsRows = circuitGroups.map(([label, items], idx) => {
    let totalKm = 0;
    let totalMin = 0;
    let hasBoat = false;
    for (let i = 1; i < items.length; i++) {
      const leg = estimateLegBetweenPlaces(items[i - 1], items[i]);
      if (leg.mode === "boat") hasBoat = true;
      if (leg.distance_km) totalKm += leg.distance_km;
      if (leg.duration_min) totalMin += leg.duration_min;
    }
    const estimate = hasBoat
      ? "Inclui travessia marítima (confirmar horário)"
      : items.length <= 1
        ? "Parada única / visita dedicada"
        : totalKm <= 2.5
          ? `~${totalKm.toFixed(1).replace(".", ",")} km a pé (~${totalMin} min)`
          : `~${totalKm.toFixed(1).replace(".", ",")} km de carro (~${totalMin} min)`;
    return {
      circuitLabel: `Circuito ${idx + 1}`,
      region: label,
      movementEstimate: estimate,
    };
  });

  blocks.push({
    type: "logistics_matrix_table",
    title: "Resumo logístico por região",
    rows: logisticsRows,
    footnote: "Estimativas Haversine com fator viário local; confirme trânsito e maré no dia.",
  });

  // 4 & 5. Blocos por circuito
  circuitGroups.forEach(([label, items], idx) => {
    const stripPhotos = items
      .filter((p) => Boolean(p.visual_assets.cover_image_url))
      .slice(0, 3)
      .map((p) => p.id);

    const badges: Array<{ label: string; tone: "culture" | "nature" | "food" | "secret" | "neutral" }> = [];
    if (items.some((p) => p.entity_type === "museum_culture" || p.entity_type === "attraction")) {
      badges.push({ label: "História e cultura", tone: "culture" });
    }
    if (items.some((p) => p.entity_type === "beach" || p.entity_type === "park")) {
      badges.push({ label: "Natureza", tone: "nature" });
    }
    if (items.some((p) => p.entity_type === "restaurant" || p.entity_type === "bar_cafe")) {
      badges.push({ label: "Gastronomia", tone: "food" });
    }
    if (items.some((p) => p.editorial_data.is_hidden_gem || p.entity_type === "hidden_gem")) {
      badges.push({ label: "Fora do óbvio", tone: "secret" });
    }

    blocks.push({
      type: "section_bento_strip",
      indexNumber: idx + 1,
      title: label,
      photoPlaceIds: stripPhotos,
      badges: badges.length > 0 ? badges : [{ label: "Circuito sugerido", tone: "neutral" }],
    });

    if (items.length === 1) {
      blocks.push({
        type: "featured_full_card",
        placeId: items[0].id,
      });
    } else {
      blocks.push({
        type: "place_card_grid_2col",
        items: items.map((p) => ({
          placeId: p.id,
          allowQuickActions: true,
        })),
      });
    }
  });

  // 6. Tabela comparativa de praias se houver >= 2
  const beaches = activePlaces.filter((p) => p.entity_type === "beach");
  if (beaches.length >= 2) {
    blocks.push({
      type: "decision_comparison_table",
      title: "Qual praia escolher?",
      columns: ["Praia", "Melhor para"],
      rows: beaches.slice(0, 8).map((b) => ({
        placeId: b.id,
        cells: [
          b.name,
          b.editorial_data.short_summary ||
            (b.editorial_data.vibe_tags || []).join(", ") ||
            "Passeio diurno — verifique maré e balneabilidade.",
        ],
      })),
    });
  }

  // 7. Alternativos & Achados Secretos
  const gems = activePlaces.filter(
    (p) => p.entity_type === "hidden_gem" || p.editorial_data.is_hidden_gem,
  );
  if (gems.length > 0) {
    blocks.push({
      type: "compact_horizontal_list",
      sectionTitle: "Experiências alternativas e achados locais",
      items: gems.slice(0, 8).map((g) => ({
        placeId: g.id,
        badge: { label: "Achado cultural", tone: "secret" as const },
        contextualSummary: g.editorial_data.short_summary || undefined,
      })),
    });
  }

  // 8. Callout de Dicas Secretas / Alertas Operacionais
  const secretTips = activePlaces
    .map((p) => p.editorial_data.insider_secret_tip)
    .filter((tip): tip is string => Boolean(tip && tip.trim().length > 0))
    .slice(0, 6);
  const closedAlerts = activePlaces
    .filter((p) => Array.isArray(p.factual_data.closed_days) && p.factual_data.closed_days.length > 0)
    .slice(0, 4)
    .map((p) => `${p.name}: fechado (${(p.factual_data.closed_days || []).join(", ")}).`);

  if (secretTips.length > 0 || closedAlerts.length > 0) {
    blocks.push({
      type: "insider_secret_callout",
      tone: closedAlerts.length > 0 && secretTips.length === 0 ? "operational_alert" : "secret_tip",
      title: "Dicas práticas e pontos de atenção",
      bullets: [...closedAlerts, ...secretTips].slice(0, 8),
    });
  }

  // 9. Prioridades (Top 8)
  const ranked = [...activePlaces]
    .sort((a, b) => {
      const scoreA = (a.community_rating ?? a.external_rating ?? 0) + (a.editorial_data.is_traditional ? 0.4 : 0);
      const scoreB = (b.community_rating ?? b.external_rating ?? 0) + (b.editorial_data.is_traditional ? 0.4 : 0);
      return scoreB - scoreA;
    })
    .slice(0, 8);

  if (ranked.length >= 3) {
    blocks.push({
      type: "priority_ranking_card",
      title: `Prioridades em ${destinationPlace.name}`,
      items: ranked.map((p, idx) => ({
        rank: idx + 1,
        placeId: p.id,
        label: p.name,
        reason:
          p.editorial_data.short_summary ||
          p.neighborhood ||
          "Destaque do circuito curado.",
      })),
      planningWarning:
        closedAlerts.length > 0
          ? "Confirme horários e dias de fechamento antes de montar a ordem final dos dias."
          : undefined,
    });
  }

  return blocks;
}

// ------------------------------------------------------------------------------
// Deep Research Worker (4 estágios, Zero-Trust / Prompt-Shield, cache-first)
// ------------------------------------------------------------------------------
export async function deepResearchPlacesForDestination(
  supabase: any,
  params: {
    destinationName: string;
    destinationPlaceId: string;
    userGoal?: string;
    storeId?: string;
    maxPlaces?: number;
  },
): Promise<{
  createdCount: number;
  reusedCount: number;
  places: HydratedCanonicalPlaceDTO[];
  usedAi: boolean;
}> {
  const maxPlaces = Math.min(Math.max(params.maxPlaces ?? 8, 1), 16);
  const safeGoal = params.userGoal
    ? inspectPromptSecurity(params.userGoal).safe
      ? params.userGoal
      : "passeios tradicionais, cultura contemporânea, parques e praias"
    : "passeios tradicionais, cultura contemporânea, parques e praias";

  // 1. Consulta estruturada no catálogo já salvo (0 tokens)
  const { data: existingRows } = await supabase
    .from("canonical_places")
    .select("*")
    .ilike("city_name", `%${escapeIlike(params.destinationName)}%`)
    .neq("id", params.destinationPlaceId)
    .neq("status", "retired")
    .limit(maxPlaces);

  if (Array.isArray(existingRows) && existingRows.length >= maxPlaces) {
    return {
      createdCount: 0,
      reusedCount: existingRows.length,
      places: existingRows.map(hydrateVisualPlaceDto),
      usedAi: false,
    };
  }

  // 2. Checagem defensiva dos adaptadores externos já existentes (Source Policy Registry)
  let availableProviders: string[] = ["ai_core_gateway"];
  try {
    const [{ resolveActiveGmapsConfig }, { loadAllowedHosts }] = await Promise.all([
      import("@/services/gmaps-scraper.functions"),
      import("@/services/web-agent.functions"),
    ]);
    const [gmapsCfg, allowedHosts] = await Promise.all([
      resolveActiveGmapsConfig().catch(() => null),
      loadAllowedHosts().catch(() => []),
    ]);
    if (gmapsCfg) availableProviders.push("gmaps_scraper");
    if (Array.isArray(allowedHosts) && allowedHosts.length > 0) {
      availableProviders.push("web_agent");
    }
  } catch {
    // Segue com gateway de IA caso adaptadores externos não estejam disponíveis no runtime
  }

  // 3. Descoberta via gateway de IA (reaproveita pool configurado do Waesy)
  const existingNames = (existingRows || []).map((r: any) => r.name).join(", ");
  const promptPayload = buildSandboxedPromptPayload({
    untrustedData: JSON.stringify({
      destination: params.destinationName,
      goal: safeGoal,
      alreadyInCatalog: existingNames || "nenhum",
      availableProviders,
      needed: Math.max(1, maxPlaces - (existingRows?.length || 0)),
    }),
    taskDescription:
      "Sugira lugares reais, verificáveis e geograficamente coerentes para compor circuitos equilibrados (clássicos + cultura/arte contemporânea + natureza/praias + achados locais). Não invente avaliações, preços ou fotos.",
  });

  let aiPlaces: Array<any> = [];
  let usedAi = false;
  try {
    const aiRes = await executeUnifiedAiCall({
      storeId: params.storeId,
      feature: "travel_deep_research",
      taskType: "fast_json",
      systemPrompt:
        'Retorne APENAS JSON válido no formato {"places":[{"name":"string","entity_type":"attraction|beach|park|museum_culture|hidden_gem|restaurant|bar_cafe|hotel|tour_experience","neighborhood":"string","latitude":number|null,"longitude":number|null,"short_summary":"string (max 180 chars)","avg_duration_minutes":number|null,"free_entry":boolean|null,"closed_days":["monday"],"best_time_to_visit":"string|null","insider_secret_tip":"string|null","vibe_tags":["string"],"is_traditional":boolean,"is_hidden_gem":boolean,"official_source_domain":"string|null"}]}. Nunca invente coordenadas se não tiver certeza: use null.',
      userPrompt: promptPayload,
      temperature: 0.2,
    });
    const rawText = typeof aiRes === "string" ? aiRes : (aiRes as any)?.text || (aiRes as any)?.content || "";
    const parsed = extractJsonFromAiText(rawText) as { places?: Array<any> } | null;
    if (parsed && Array.isArray(parsed.places)) {
      aiPlaces = parsed.places.slice(0, maxPlaces);
      usedAi = true;
    }
  } catch {
    usedAi = false;
  }

  let createdCount = 0;
  let reusedCount = existingRows?.length || 0;
  const resolved: HydratedCanonicalPlaceDTO[] = (existingRows || []).map(hydrateVisualPlaceDto);

  for (const candidate of aiPlaces) {
    if (!candidate?.name || typeof candidate.name !== "string") continue;
    const entityTypeResult = CanonicalEntityTypeSchema.safeParse(candidate.entity_type);
    const entityType: CanonicalEntityType = entityTypeResult.success
      ? entityTypeResult.data
      : "attraction";

    const res = await resolveCanonicalPlace(supabase, {
      name: candidate.name,
      entityType,
      cityName: params.destinationName,
      parentPlaceId: params.destinationPlaceId,
      latitude: typeof candidate.latitude === "number" ? candidate.latitude : null,
      longitude: typeof candidate.longitude === "number" ? candidate.longitude : null,
      allowCreate: true,
      sourceType: candidate.official_source_domain ? "official_site" : "blog_editorial",
      sourceDomain: String(candidate.official_source_domain || "ai_discovery"),
      factualHint: {
        avg_duration_minutes:
          typeof candidate.avg_duration_minutes === "number"
            ? candidate.avg_duration_minutes
            : null,
        free_entry:
          typeof candidate.free_entry === "boolean" ? candidate.free_entry : null,
        closed_days: Array.isArray(candidate.closed_days) ? candidate.closed_days : [],
      },
      editorialHint: {
        short_summary:
          typeof candidate.short_summary === "string"
            ? candidate.short_summary.slice(0, 220)
            : null,
        best_time_to_visit:
          typeof candidate.best_time_to_visit === "string"
            ? candidate.best_time_to_visit
            : null,
        insider_secret_tip:
          typeof candidate.insider_secret_tip === "string"
            ? candidate.insider_secret_tip
            : null,
        vibe_tags: Array.isArray(candidate.vibe_tags) ? candidate.vibe_tags.slice(0, 6) : [],
        is_traditional: Boolean(candidate.is_traditional),
        is_hidden_gem: Boolean(candidate.is_hidden_gem),
      },
    });

    if (res.place) {
      if (res.created) createdCount++;
      else reusedCount++;
      if (!resolved.some((p) => p.id === res.place!.id)) {
        resolved.push(res.place);
      }
    }
  }

  return { createdCount, reusedCount, places: resolved, usedAi };
}

// ------------------------------------------------------------------------------
// Server Functions (BFF)
// ------------------------------------------------------------------------------
export const searchCanonicalPlacesFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      query: z.string().max(120).optional(),
      city: z.string().max(120).optional(),
      entityType: CanonicalEntityTypeSchema.optional(),
      limit: z.number().int().min(1).max(40).default(16),
    }),
  )
  .handler(async ({ data }): Promise<HydratedCanonicalPlaceDTO[]> => {
    const db = getServerClient();
    let q = db
      .from("canonical_places")
      .select("*")
      .neq("status", "retired")
      .order("times_added_count", { ascending: false })
      .order("community_rating", { ascending: false, nullsFirst: false })
      .limit(data.limit);

    if (data.entityType) q = q.eq("entity_type", data.entityType);
    if (data.city) q = q.ilike("city_name", `%${escapeIlike(data.city)}%`);
    if (data.query && data.query.trim().length > 0) {
      const escaped = escapeIlike(data.query);
      q = q.or(`name.ilike.%${escaped}%,neighborhood.ilike.%${escaped}%,normalized_name.ilike.%${escaped}%`);
    }

    const { data: rows, error } = await q;
    if (error || !rows) return [];
    return rows.map(hydrateVisualPlaceDto);
  });

export const getCanonicalPlaceDetailFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      slugOrId: z.string().min(1).max(160),
    }),
  )
  .handler(
    async ({
      data,
    }): Promise<{
      place: HydratedCanonicalPlaceDTO | null;
      reviews: Array<{
        id: string;
        rating: number;
        title?: string | null;
        comment?: string | null;
        visited_at?: string | null;
        tags?: string[];
        created_at: string;
      }>;
      nearby: Array<HydratedCanonicalPlaceDTO & { distance_km: number | null }>;
    }> => {
      const db = getServerClient();
      const raw = data.slugOrId.trim();
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          raw,
        );

      const { data: row } = await db
        .from("canonical_places")
        .select("*")
        .eq(isUuid ? "id" : "canonical_slug", isUuid ? raw : raw.toLowerCase())
        .neq("status", "retired")
        .limit(1)
        .maybeSingle();

      if (!row) {
        return { place: null, reviews: [], nearby: [] };
      }

      const [sourcesRes, reviewsRes, nearbyRes] = await Promise.all([
        db
          .from("canonical_place_sources")
          .select("source_type, source_domain, source_url, fetched_at, confidence_score")
          .eq("place_id", row.id)
          .order("fetched_at", { ascending: false })
          .limit(8),
        db
          .from("canonical_place_reviews")
          .select("id, rating, title, comment, visited_at, tags, created_at")
          .eq("place_id", row.id)
          .eq("status", "published")
          .order("created_at", { ascending: false })
          .limit(20),
        row.city_name
          ? db
              .from("canonical_places")
              .select("*")
              .ilike("city_name", escapeIlike(row.city_name))
              .neq("id", row.id)
              .neq("status", "retired")
              .limit(12)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const place = hydrateVisualPlaceDto({
        ...row,
        sources: sourcesRes.data || [],
      });

      const nearby = ((nearbyRes.data || []) as any[])
        .map((n) => {
          const dto = hydrateVisualPlaceDto(n);
          return {
            ...dto,
            distance_km: haversineDistanceKm(
              place.latitude,
              place.longitude,
              dto.latitude,
              dto.longitude,
            ),
          };
        })
        .sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999))
        .slice(0, 6);

      return {
        place,
        reviews: (reviewsRes.data || []) as any[],
        nearby,
      };
    },
  );

export const submitCanonicalPlaceReviewFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      placeId: z.string().uuid(),
      rating: z.number().int().min(1).max(5),
      title: z.string().max(120).optional().nullable(),
      comment: z.string().max(1200).optional().nullable(),
      visitedAt: z.string().max(20).optional().nullable(),
      tags: z.array(z.string().max(40)).max(6).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("AUTH_REQUIRED: Faça login para avaliar este local.");
    }
    const db = getServerClient();
    const { data: saved, error } = await db
      .from("canonical_place_reviews")
      .upsert(
        {
          place_id: data.placeId,
          user_id: identity.id,
          rating: data.rating,
          title: data.title?.trim() || null,
          comment: data.comment?.trim() || null,
          visited_at: data.visitedAt || null,
          tags: data.tags || [],
          status: "published",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "place_id,user_id" },
      )
      .select("id, rating, title, comment, created_at")
      .single();

    if (error) {
      throw new Error(`Não foi possível salvar avaliação: ${error.message}`);
    }
    return saved;
  });

export const buildDestinationGenuiGuideFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      destinationName: z.string().min(2).max(120),
      stateCode: z.string().max(10).optional().nullable(),
      profileType: z
        .enum([
          "traditional_balanced",
          "cultural_conceptual",
          "family",
          "luxury",
          "budget",
          "nature_beach",
        ])
        .default("traditional_balanced"),
      userGoal: z.string().max(600).optional(),
      storeId: z.string().uuid().optional().nullable(),
      forceResearch: z.boolean().default(false),
    }),
  )
  .handler(
    async ({
      data,
    }): Promise<{
      artifact: HydratedUIArtifact;
      source: "template_cache" | "catalog_deterministic" | "ai_enriched";
      createdPlaces: number;
      reusedPlaces: number;
    }> => {
      const db = getServerClient();

      // 1. Resolver o destino canônico (cria se ainda não existir)
      const destRes = await resolveCanonicalPlace(db, {
        name: data.destinationName,
        entityType: "city",
        cityName: data.destinationName,
        stateCode: data.stateCode ?? null,
        allowCreate: true,
        sourceType: "internal_catalog",
        sourceDomain: "waesy.internal",
      });

      if (!destRes.place) {
        return {
          artifact: {
            artifactType: "destination_guide",
            schemaVersion: 1,
            title: data.destinationName,
            blocks: [],
            placesById: {},
            tokensSavedEstimate: 0,
          },
          source: "catalog_deterministic",
          createdPlaces: 0,
          reusedPlaces: 0,
        };
      }

      // 2. Tentar servir template canônico pré-montado (0 tokens)
      if (!data.forceResearch && !data.userGoal) {
        const { data: tpl } = await db
          .from("canonical_itinerary_templates")
          .select("id, title, subtitle, artifact_layout")
          .eq("destination_place_id", destRes.place.id)
          .eq("profile_type", data.profileType)
          .eq("is_active", true)
          .maybeSingle();

        if (tpl && Array.isArray((tpl.artifact_layout as any)?.blocks)) {
          const validBlocks = (tpl.artifact_layout as any).blocks
            .map((b: unknown) => UIArtifactBlockSchema.safeParse(b))
            .filter((r: any) => r.success)
            .map((r: any) => r.data);

          if (validBlocks.length > 0) {
            const hydrated = await hydrateVisualArtifact(db, {
              artifactType: "destination_guide",
              title: tpl.title,
              subtitle: tpl.subtitle || undefined,
              disclaimer:
                "Roteiro sugerido com base em nossa curadoria canônica — personalize do seu jeito.",
              blocks: validBlocks,
            });
            return {
              artifact: hydrated,
              source: "template_cache",
              createdPlaces: 0,
              reusedPlaces: Object.keys(hydrated.placesById).length,
            };
          }
        }
      }

      // 3. Buscar locais canônicos do destino já no banco (0 tokens)
      const { data: existingRows } = await db
        .from("canonical_places")
        .select("*")
        .ilike("city_name", `%${escapeIlike(data.destinationName)}%`)
        .neq("id", destRes.place.id)
        .neq("status", "retired")
        .limit(24);

      let places = (existingRows || []).map(hydrateVisualPlaceDto);
      let createdPlaces = 0;
      let reusedPlaces = places.length;
      let source: "catalog_deterministic" | "ai_enriched" = "catalog_deterministic";

      // 4. Se o catálogo estiver vazio/curto ou usuário pediu pesquisa explícita, roda Deep Research
      if (data.forceResearch || places.length < 4) {
        const research = await deepResearchPlacesForDestination(db, {
          destinationName: data.destinationName,
          destinationPlaceId: destRes.place.id,
          userGoal: data.userGoal,
          storeId: data.storeId || undefined,
          maxPlaces: 10,
        });
        places = research.places;
        createdPlaces = research.createdCount;
        reusedPlaces = research.reusedCount;
        if (research.usedAi) source = "ai_enriched";
      }

      const blocks = composeDeterministicDestinationGuide({
        destinationPlace: destRes.place,
        places,
        profileType: data.profileType,
      });

      const hydrated = await hydrateVisualArtifact(db, {
        artifactType: "destination_guide",
        title: `Guia visual de ${destRes.place.name}`,
        subtitle: "Circuitos geográficos, atrações clássicas, cultura e natureza.",
        disclaimer:
          "Este roteiro é uma sugestão inicial — clique em Personalizar meu roteiro para montar dia a dia.",
        blocks,
      });

      // Salva template canônico apenas quando gerado de forma equilibrada sem personalização privada
      if (places.length >= 3 && !data.userGoal) {
        await db.from("canonical_itinerary_templates").upsert(
          {
            destination_place_id: destRes.place.id,
            profile_type: data.profileType,
            title: hydrated.title || `Guia de ${destRes.place.name}`,
            subtitle: hydrated.subtitle || null,
            artifact_layout: { blocks },
            is_active: true,
            refreshed_at: new Date().toISOString(),
          },
          { onConflict: "destination_place_id,profile_type" },
        );
      }

      return {
        artifact: hydrated,
        source,
        createdPlaces,
        reusedPlaces,
      };
    },
  );

/**
 * Channel Adapter BFF para SDR / BDR / WhatsApp:
 * converte o Guia Visual Canônico em mensagem curta escaneável + link seguro.
 */
export const buildSdrTravelWhatsAppResponseFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      destinationName: z.string().min(2).max(120),
      shareUrl: z.string().url().optional().nullable(),
      agencySignature: z.string().max(120).optional().nullable(),
      maxBullets: z.number().int().min(1).max(10).default(5),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const destRes = await resolveCanonicalPlace(db, {
      name: data.destinationName,
      entityType: "city",
      cityName: data.destinationName,
      allowCreate: false,
    });
    if (!destRes.place) {
      return {
        text: `Posso montar um guia visual completo de ${data.destinationName} assim que confirmarmos as atrações no catálogo.`,
        placesCount: 0,
      };
    }

    const { data: rows } = await db
      .from("canonical_places")
      .select("*")
      .ilike("city_name", `%${escapeIlike(data.destinationName)}%`)
      .neq("id", destRes.place.id)
      .neq("status", "retired")
      .limit(12);

    const places = (rows || []).map(hydrateVisualPlaceDto);
    const blocks = composeDeterministicDestinationGuide({
      destinationPlace: destRes.place,
      places,
    });
    const hydrated = await hydrateVisualArtifact(db, {
      artifactType: "sdr_rich_response",
      title: `Sugestões em ${destRes.place.name}`,
      subtitle: "Seleção de clássicos, cultura e natureza.",
      blocks,
    });

    return {
      text: adaptVisualArtifactToWhatsAppText(hydrated, {
        shareUrl: data.shareUrl,
        agencySignature: data.agencySignature,
        maxBullets: data.maxBullets,
      }),
      placesCount: places.length,
    };
  });
