import { GLOBAL_BRAZIL_CITIES_CATALOG } from "@/lib/data/cities-brazil-catalog";
import {
  KNOWN_MUNICIPALITY_COORDINATES,
  findKnownCityCoordinates,
  normalizeCityKey,
  type GeoPointOfInterest,
} from "@/lib/geo-analytics";
import { enrichCnpj, fetchBrasilApiCnpj } from "@/lib/mining/cnpj-enrichment.engine";
import { fetchAllMarketIndicators } from "@/lib/mining/market-data-miner.engine";
import {
  decodeHtmlEntities,
  getRealisticBrowserHeaders,
  validators,
} from "@/lib/mining/scraper-utils";
import { cleanTargetAddress } from "@/lib/viability/smart-prompt-parser";
import { getAllActiveKeysForProvider } from "@/services/api-orchestrator.functions";

export type ViabilityGeocodePrecision =
  | "user_pin"
  | "exact_address"
  | "street"
  | "cep"
  | "city_center";

export interface ExactGeocodeResult {
  latitude: number;
  longitude: number;
  urbanAreaKm2: number;
  precision: ViabilityGeocodePrecision;
  source: string;
  matchedDisplayName: string | null;
}

export interface StoreCnpjProfileDTO {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  cnaeCode?: string;
  cnaeDescription?: string;
  porte?: string;
  capitalSocial?: number;
  situacao?: string;
  source: string;
}

export interface MacroEconomicIndicatorDTO {
  code: number;
  name: string;
  value: number;
  unit: string;
  referenceDate: string;
  source: string;
}

export interface WebSearchSnippetResult {
  title: string;
  url: string;
  snippet: string;
  provider: "firecrawl_search" | "duckduckgo_html";
}

const MACRO_CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 horas
let MACRO_CACHE: { data: MacroEconomicIndicatorDTO[]; expiresAt: number } | null = null;

function resolveCatalogCityCoordinates(
  city: string,
  state?: string | null,
): { latitude: number; longitude: number; state: string; urbanAreaKm2: number } | null {
  const known = findKnownCityCoordinates(city);
  if (known) return known;

  const normCity = normalizeCityKey(city);
  const normState = (state || "").trim().toUpperCase();
  if (!normCity) return null;

  const exactMatch = GLOBAL_BRAZIL_CITIES_CATALOG.find(
    (c) =>
      normalizeCityKey(c.name) === normCity &&
      (!normState || c.state.toUpperCase() === normState),
  );
  const anyMatch =
    exactMatch ||
    GLOBAL_BRAZIL_CITIES_CATALOG.find((c) => normalizeCityKey(c.name) === normCity);

  if (!anyMatch) return null;
  return {
    latitude: anyMatch.latitude,
    longitude: anyMatch.longitude,
    state: anyMatch.state,
    urbanAreaKm2: anyMatch.is_state_capital ? 140 : 28,
  };
}

async function queryNominatim(
  queryText: string,
): Promise<{ lat: number; lon: number; displayName: string | null; type?: string } | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(queryText)}&limit=1&addressdetails=1`,
      {
        headers: {
          "User-Agent": "WaesyGeomarketingCortex/1.0",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(2500),
      },
    );
    if (!res.ok) return null;
    const items: any[] = await res.json();
    if (items && items.length > 0 && items[0].lat && items[0].lon) {
      const lat = parseFloat(items[0].lat);
      const lon = parseFloat(items[0].lon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return {
          lat,
          lon,
          displayName: items[0].display_name || null,
          type: items[0].type || items[0].class,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function queryPhoton(
  queryText: string,
): Promise<{ lat: number; lon: number; displayName: string | null } | null> {
  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(queryText)}&limit=1`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(2200),
      },
    );
    if (!res.ok) return null;
    const json: any = await res.json();
    const feat = json?.features?.[0];
    const coords = feat?.geometry?.coordinates;
    if (Array.isArray(coords) && coords.length >= 2) {
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        const props = feat.properties || {};
        const label = [props.name, props.street, props.city, props.state]
          .filter(Boolean)
          .join(", ");
        return { lat, lon, displayName: label || null };
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function queryBrasilApiCepCoords(
  zipCode?: string | null,
): Promise<{ lat: number; lon: number; displayName: string | null } | null> {
  const digits = String(zipCode || "").replace(/\D/g, "");
  if (digits.length !== 8) return null;
  try {
    const res = await fetch(`https://brasilapi.com.br/api/cep/v2/${digits}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(2200),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const lat = Number(data?.location?.coordinates?.latitude);
    const lon = Number(data?.location?.coordinates?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
      const label = [data.street, data.neighborhood, data.city, data.state]
        .filter(Boolean)
        .join(", ");
      return { lat, lon, displayName: label || null };
    }
  } catch {
    return null;
  }
  return null;
}

export async function geocodeExactLocation(params: {
  targetAddress: string;
  city: string;
  state: string;
  zipCode?: string | null;
  explicitLat?: number | null;
  explicitLon?: number | null;
}): Promise<ExactGeocodeResult> {
  const { targetAddress, city, state, zipCode, explicitLat, explicitLon } = params;
  const catalogMatch = resolveCatalogCityCoordinates(city, state);
  const urbanAreaKm2 = catalogMatch?.urbanAreaKm2 ?? 28;

  if (
    typeof explicitLat === "number" &&
    typeof explicitLon === "number" &&
    Number.isFinite(explicitLat) &&
    Number.isFinite(explicitLon) &&
    (explicitLat !== 0 || explicitLon !== 0)
  ) {
    return {
      latitude: explicitLat,
      longitude: explicitLon,
      urbanAreaKm2,
      precision: "user_pin",
      source: "Ponto marcado no mapa",
      matchedDisplayName: null,
    };
  }

  const cleanedAddress = cleanTargetAddress(targetAddress, city, state);
  const hasSpecificAddress =
    cleanedAddress.length > 3 && normalizeCityKey(cleanedAddress) !== "centro";

  // Tenta endereço exato no Nominatim e Photon em paralelo se um endereço foi informado
  if (hasSpecificAddress) {
    const fullQuery = `${cleanedAddress}, ${city}, ${state}, Brasil`;
    const [nomHit, photonHit, cepHit] = await Promise.all([
      queryNominatim(fullQuery),
      queryPhoton(fullQuery),
      queryBrasilApiCepCoords(zipCode),
    ]);

    if (nomHit) {
      const isExact = /\d+/.test(cleanedAddress) || nomHit.type === "house" || nomHit.type === "building";
      return {
        latitude: nomHit.lat,
        longitude: nomHit.lon,
        urbanAreaKm2,
        precision: isExact ? "exact_address" : "street",
        source: "OpenStreetMap Nominatim",
        matchedDisplayName: nomHit.displayName,
      };
    }

    if (photonHit) {
      return {
        latitude: photonHit.lat,
        longitude: photonHit.lon,
        urbanAreaKm2,
        precision: "street",
        source: "Photon Komoot OSM",
        matchedDisplayName: photonHit.displayName,
      };
    }

    if (cepHit) {
      return {
        latitude: cepHit.lat,
        longitude: cepHit.lon,
        urbanAreaKm2,
        precision: "cep",
        source: "BrasilAPI CEP v2",
        matchedDisplayName: cepHit.displayName,
      };
    }
  } else if (zipCode) {
    const cepHit = await queryBrasilApiCepCoords(zipCode);
    if (cepHit) {
      return {
        latitude: cepHit.lat,
        longitude: cepHit.lon,
        urbanAreaKm2,
        precision: "cep",
        source: "BrasilAPI CEP v2",
        matchedDisplayName: cepHit.displayName,
      };
    }
  }

  // Centro da cidade via Nominatim antes de cair no catálogo
  const cityHit = await queryNominatim(`${city}, ${state}, Brasil`);
  if (cityHit) {
    return {
      latitude: cityHit.lat,
      longitude: cityHit.lon,
      urbanAreaKm2,
      precision: "city_center",
      source: "OpenStreetMap Nominatim (Centro)",
      matchedDisplayName: cityHit.displayName,
    };
  }

  if (catalogMatch) {
    return {
      latitude: catalogMatch.latitude,
      longitude: catalogMatch.longitude,
      urbanAreaKm2: catalogMatch.urbanAreaKm2,
      precision: "city_center",
      source: "Catálogo IBGE Municipal",
      matchedDisplayName: `${city}, ${catalogMatch.state}`,
    };
  }

  return {
    latitude: KNOWN_MUNICIPALITY_COORDINATES.chapeco.latitude,
    longitude: KNOWN_MUNICIPALITY_COORDINATES.chapeco.longitude,
    urbanAreaKm2: 28,
    precision: "city_center",
    source: "Fallback Regional",
    matchedDisplayName: null,
  };
}

export async function enrichStoreCnpjProfile(
  rawCnpj: string | null | undefined,
): Promise<StoreCnpjProfileDTO | null> {
  const digits = String(rawCnpj || "").replace(/\D/g, "");
  if (digits.length !== 14 || !validators.isCNPJ(digits)) {
    return null;
  }

  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const enriched = await Promise.race([
      enrichCnpj(digits),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 3000);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });

    if (!enriched) return null;
    return {
      cnpj: enriched.cnpj,
      razaoSocial: enriched.razao_social,
      nomeFantasia: enriched.nome_fantasia,
      cnaeCode: enriched.cnae_principal?.codigo,
      cnaeDescription: enriched.cnae_principal?.descricao,
      porte: enriched.porte,
      capitalSocial: enriched.capital_social,
      situacao: enriched.situacao_cadastral,
      source: enriched.source === "receitaws" ? "ReceitaWS" : "BrasilAPI CNPJ",
    };
  } catch {
    return null;
  }
}

export function buildNicheSearchQueries(nicheSlug: string, city: string, state: string): string[] {
  const slug = (nicheSlug || "").toLowerCase();
  const loc = `${city} ${state}`.trim();

  if (slug.includes("turism") || slug.includes("viag") || slug.includes("hotel")) {
    return [
      `agência de viagens ${loc}`,
      `agência de turismo excursões ${loc}`,
    ];
  }
  if (slug.includes("imob")) {
    return [`imobiliária ${loc}`, `corretora de imóveis ${loc}`];
  }
  if (slug.includes("fitness") || slug.includes("academ")) {
    return [`academia musculação ${loc}`, `studio pilates crossfit ${loc}`];
  }
  if (slug.includes("servic") || slug.includes("saude")) {
    return [`clínica estética saúde ${loc}`, `consultório serviços ${loc}`];
  }
  if (slug.includes("varej") || slug.includes("moda") || slug.includes("mercad")) {
    return [`loja comércio ${loc}`, `supermercado varejo ${loc}`];
  }
  return [`restaurante cafeteria ${loc}`, `hamburgueria pizzaria ${loc}`];
}

const NOISE_DOMAINS = [
  "wikipedia.org",
  "facebook.com",
  "reclameaqui.com.br",
  "jusbrasil.com.br",
  "youtube.com",
  "linkedin.com",
  "tripadvisor.",
  "booking.com",
  "decolar.com",
  "kayak.com",
  "skyscanner.",
  "expedia.",
  "trivago.",
  "econodata.com.br",
  "cnpj.biz",
  "casadosdados.com.br",
  "consultasocio.com",
  "serasaexperian.",
  "guiamais.com.br",
  "telelistas.net",
  "apontador.com.br",
  "solutudo.com.br",
  "pinterest.",
  "tiktok.com",
  "duckduckgo.com",
  "google.com",
];

export function isAggregatorOrNoiseUrl(rawUrl: string, title = ""): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.endsWith(".gov.br")) return true;
    if (NOISE_DOMAINS.some((d) => host.includes(d))) return true;
    if (host.includes("instagram.com") && /^\/(explore|p|reel|stories)\b/.test(parsed.pathname)) {
      return true;
    }
    const lowerTitle = title.toLowerCase();
    if (
      lowerTitle.includes("melhores") &&
      (lowerTitle.includes("top 10") || lowerTitle.includes("ranking"))
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function parseDuckDuckGoHtmlResults(html: string): WebSearchSnippetResult[] {
  if (!html) return [];
  const results: WebSearchSnippetResult[] = [];
  const linkRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi;

  const links: Array<{ url: string; title: string; index: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(html)) !== null) {
    let rawHref = decodeHtmlEntities(match[1]);
    if (rawHref.startsWith("//")) rawHref = `https:${rawHref}`;
    try {
      const u = new URL(rawHref);
      const uddg = u.searchParams.get("uddg");
      if (uddg) rawHref = decodeURIComponent(uddg);
    } catch {
      // mantém rawHref
    }
    const title = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (rawHref.startsWith("http") && title.length > 2) {
      links.push({ url: rawHref, title, index: match.index });
    }
  }

  const snippets: Array<{ text: string; index: number }> = [];
  while ((match = snippetRegex.exec(html)) !== null) {
    const text = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    snippets.push({ text, index: match.index });
  }

  for (let i = 0; i < links.length; i++) {
    const link = links[i];
    const nextIdx = i + 1 < links.length ? links[i + 1].index : html.length;
    const matchedSnippet = snippets.find((s) => s.index > link.index && s.index < nextIdx);
    results.push({
      title: link.title,
      url: link.url,
      snippet: matchedSnippet?.text || "",
      provider: "duckduckgo_html",
    });
  }

  return results;
}

async function resolveFirecrawlSearchKeys(): Promise<string[]> {
  const keys: string[] = [];
  try {
    const poolKeys = await getAllActiveKeysForProvider("firecrawl", undefined);
    for (const k of poolKeys) {
      if (k.rawKey && !keys.includes(k.rawKey)) keys.push(k.rawKey);
    }
  } catch {
    // Segue para env
  }
  if (typeof process !== "undefined" && process.env) {
    const candidates = [
      process.env.FIRECRAWL_API_KEY,
      process.env.FIRECRAWL_API_KEY_1,
      process.env.VITE_FIRECRAWL_API_KEY,
    ];
    for (const c of candidates) {
      const clean = c?.trim();
      if (clean && clean.length > 5 && !keys.includes(clean)) keys.push(clean);
    }
  }
  return keys;
}

async function searchWithFirecrawl(query: string): Promise<WebSearchSnippetResult[]> {
  const keys = await resolveFirecrawlSearchKeys();
  for (const key of keys.slice(0, 2)) {
    try {
      const res = await fetch("https://api.firecrawl.dev/v1/search", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query,
          limit: 6,
          lang: "pt",
          country: "br",
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      const json: any = await res.json();
      const rows: any[] = Array.isArray(json?.data) ? json.data : [];
      if (rows.length > 0) {
        return rows
          .filter((r) => r?.url && r?.title)
          .map((r) => ({
            title: String(r.title).trim(),
            url: String(r.url).trim(),
            snippet: String(r.description || r.markdown || "").slice(0, 300),
            provider: "firecrawl_search" as const,
          }));
      }
    } catch {
      // Tenta próxima chave ou DuckDuckGo
    }
  }
  return [];
}

async function searchWithDuckDuckGo(query: string): Promise<WebSearchSnippetResult[]> {
  try {
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=br-pt`,
      {
        headers: getRealisticBrowserHeaders({ Referer: "https://html.duckduckgo.com/" }),
        signal: AbortSignal.timeout(3500),
      },
    );
    if (!res.ok) return [];
    const html = await res.text();
    return parseDuckDuckGoHtmlResults(html);
  } catch {
    return [];
  }
}

function cleanCompetitorTitle(rawTitle: string): string {
  return rawTitle
    .split(/\s+(?:\||-|–|·|•)\s+/)[0]
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

export async function mineRealWebCompetitorsForNiche(params: {
  nicheSlug: string;
  city: string;
  state: string;
  centerLat: number;
  centerLon: number;
  excludeBusinessName?: string | null;
  maxResults?: number;
}): Promise<GeoPointOfInterest[]> {
  const {
    nicheSlug,
    city,
    state,
    centerLat,
    centerLon,
    excludeBusinessName,
    maxResults = 5,
  } = params;

  const queries = buildNicheSearchQueries(nicheSlug, city, state);
  const excludeNorm = normalizeCityKey(excludeBusinessName || "");

  let rawHits: WebSearchSnippetResult[] = await searchWithFirecrawl(queries[0]);
  if (rawHits.length < 3) {
    const ddgHits = await Promise.all(queries.map((q) => searchWithDuckDuckGo(q)));
    rawHits = [...rawHits, ...ddgHits.flat()];
  }

  const seenDomains = new Set<string>();
  const seenNames = new Set<string>();
  const filtered: WebSearchSnippetResult[] = [];

  for (const hit of rawHits) {
    if (isAggregatorOrNoiseUrl(hit.url, hit.title)) continue;
    let domain = "";
    try {
      domain = new URL(hit.url).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      continue;
    }
    const cleanName = cleanCompetitorTitle(hit.title);
    const normName = normalizeCityKey(cleanName);
    if (!cleanName || normName.length < 3) continue;
    if (excludeNorm && (normName.includes(excludeNorm) || excludeNorm.includes(normName))) {
      continue;
    }
    if (seenDomains.has(domain) || seenNames.has(normName)) continue;

    seenDomains.add(domain);
    seenNames.add(normName);
    filtered.push({ ...hit, title: cleanName });
    if (filtered.length >= maxResults) break;
  }

  // Enriquece até 2 CNPJs encontrados em snippets via BrasilAPI (em paralelo com timeout curto)
  const results: GeoPointOfInterest[] = await Promise.all(
    filtered.map(async (item, idx) => {
      const cnpjMatch = item.snippet.match(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/);
      let enrichedCnpj: Awaited<ReturnType<typeof fetchBrasilApiCnpj>> = null;
      if (cnpjMatch && idx < 2) {
        const cleanedDigits = cnpjMatch[0].replace(/\D/g, "");
        if (validators.isCNPJ(cleanedDigits)) {
          enrichedCnpj = await Promise.race([
            fetchBrasilApiCnpj(cleanedDigits),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2200)),
          ]).catch(() => null);
        }
      }

      const finalAddress = enrichedCnpj?.endereco?.logradouro
        ? [
            enrichedCnpj.endereco.logradouro,
            enrichedCnpj.endereco.numero,
            enrichedCnpj.endereco.bairro,
          ]
            .filter(Boolean)
            .join(", ")
        : `${city}/${state}`;

      return {
        id: `web-${idx}-${Buffer.from(item.url).toString("base64url").slice(0, 10)}`,
        name: enrichedCnpj?.nome_fantasia || enrichedCnpj?.razao_social || item.title,
        kind: "competitor" as const,
        category: enrichedCnpj?.cnae_principal?.descricao || nicheSlug,
        latitude: centerLat,
        longitude: centerLon,
        weight: 1.0,
        avgPriceCents: null,
        rating: null,
        reviewsCount: null,
        source: enrichedCnpj ? ("brasilapi_cnpj" as const) : ("web_search" as const),
        address: finalAddress,
        website: item.url,
        phone: enrichedCnpj?.telefones?.[0] || null,
        cnpj: enrichedCnpj?.cnpj || null,
        cnae: enrichedCnpj?.cnae_principal?.codigo || null,
        sourceUrl: item.url,
        sourceLabel: enrichedCnpj
          ? "BrasilAPI CNPJ + Web"
          : item.provider === "firecrawl_search"
            ? "Busca Web (Firecrawl)"
            : "Busca Web",
      };
    }),
  );

  return results;
}

export async function fetchMacroEconomicContext(): Promise<MacroEconomicIndicatorDTO[]> {
  if (MACRO_CACHE && MACRO_CACHE.expiresAt > Date.now()) {
    return MACRO_CACHE.data;
  }

  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raw = await Promise.race([
      fetchAllMarketIndicators(),
      new Promise<[]>((resolve) => {
        timer = setTimeout(() => resolve([]), 2800);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });

    const mapped: MacroEconomicIndicatorDTO[] = (raw || []).map((ind) => ({
      code: ind.code,
      name: ind.name,
      value: ind.currentValue,
      unit: ind.unit,
      referenceDate: ind.referenceDate,
      source: "Banco Central do Brasil (Olinda)",
    }));

    if (mapped.length > 0) {
      MACRO_CACHE = { data: mapped, expiresAt: Date.now() + MACRO_CACHE_TTL_MS };
    }
    return mapped;
  } catch {
    return [];
  }
}
