/**
 * ibge-market-intelligence.functions.ts — BFF Server Functions para consulta
 * de indicadores socioeconômicos oficiais do IBGE (Censo 2022 e PIB Municipal).
 * Elimina alucinações de dados econômicos nas análises de mercado.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { logSystemError } from "@/lib/logger";

export interface IbgeMicroregionDTO {
  id: number;
  name: string;
  immediateRegionId: number;
  immediateRegionName: string;
  municipalitiesCount: number;
  population: number;
  populationFormatted: string;
  neighboringCities: string[];
}

export interface IbgeMacroregionDTO {
  mesoregionId: number;
  mesoregionName: string;
  intermediateRegionId: number;
  intermediateRegionName: string;
  regionName: string;
}

export interface IbgeMarketIntelligenceDTO {
  city: string;
  state: string;
  municipioId: number;
  population: number;
  populationFormatted: string;
  gdpThousandBrl: number;
  gdpFormatted: string;
  perCapitaGdpEstimatedBrl: number;
  demographicDensityHabKm2?: number;
  territorialAreaKm2?: number;
  populationYear?: string;
  gdpYear?: string;
  isDataAvailable?: boolean;
  vehicleFleetEstimate?: number;
  schoolingRatePct?: number;
  cempreActiveCompanies?: number | null;
  cempreLocalUnits?: number | null;
  cempreSalariedStaff?: number | null;
  cempreYear?: string | null;
  microregion?: IbgeMicroregionDTO | null;
  macroregion?: IbgeMacroregionDTO | null;
  fetchedAt?: string;
  source: string;
  insight: string;
}

// Cache em memória do servidor para evitar chamadas repetitivas à API do IBGE
const IBGE_CACHE = new Map<string, { data: IbgeMarketIntelligenceDTO; expiresAt: number }>();
let MUNICIPALITIES_INDEX_CACHE: { data: any[]; expiresAt: number } | null = null;
const CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 horas

// Dados oficiais Censo 2022 & PIB Municipal para contingência caso a API do IBGE oscile
const FALLBACK_CITIES: Record<
  string,
  {
    id: number;
    pop: number;
    gdp: number;
    state: string;
    density?: number;
    areaKm2?: number;
    gdpYear?: string;
    microregion?: IbgeMicroregionDTO;
    macroregion?: IbgeMacroregionDTO;
  }
> = {
  chapeco: {
    id: 4204202,
    pop: 254785,
    gdp: 13950000,
    state: "SC",
    density: 407.79,
    areaKm2: 624.8,
    gdpYear: "2021",
    macroregion: {
      mesoregionId: 4201,
      mesoregionName: "Oeste Catarinense",
      intermediateRegionId: 4204,
      intermediateRegionName: "Chapecó",
      regionName: "Sul",
    },
  },
  "sao miguel do oeste": {
    id: 4217204,
    pop: 44330,
    gdp: 3105098,
    state: "SC",
    density: 189.28,
    areaKm2: 234.2,
    gdpYear: "2023",
    microregion: {
      id: 42001,
      name: "São Miguel do Oeste",
      immediateRegionId: 420009,
      immediateRegionName: "São Miguel do Oeste",
      municipalitiesCount: 20,
      population: 172124,
      populationFormatted: "172.124",
      neighboringCities: [
        "Anchieta",
        "Bandeirante",
        "Barra Bonita",
        "Belmonte",
        "Descanso",
        "Dionísio Cerqueira",
        "Guaraciaba",
        "Guarujá do Sul",
        "Iporã do Oeste",
        "Itapiranga",
      ],
    },
    macroregion: {
      mesoregionId: 4201,
      mesoregionName: "Oeste Catarinense",
      intermediateRegionId: 4204,
      intermediateRegionName: "Chapecó",
      regionName: "Sul",
    },
  },
  xanxere: { id: 4219507, pop: 51642, gdp: 2680000, state: "SC", density: 136.7, areaKm2: 377.7, gdpYear: "2021" },
  concordia: { id: 4204301, pop: 81646, gdp: 4720000, state: "SC", density: 102.1, areaKm2: 799.2, gdpYear: "2021" },
  "porto alegre": { id: 4314902, pop: 1332570, gdp: 81560000, state: "RS", density: 2689.9, areaKm2: 495.4, gdpYear: "2021" },
  curitiba: { id: 4106902, pop: 1773733, gdp: 98000000, state: "PR", density: 4078.6, areaKm2: 434.9, gdpYear: "2021" },
  florianopolis: { id: 4205407, pop: 537211, gdp: 23550000, state: "SC", density: 796.1, areaKm2: 674.8, gdpYear: "2021" },
  pinhalzinho: { id: 4212908, pop: 21972, gdp: 1280000, state: "SC", density: 171.2, areaKm2: 128.3, gdpYear: "2021" },
  maravilha: { id: 4210506, pop: 28251, gdp: 1540000, state: "SC", density: 165.4, areaKm2: 170.8, gdpYear: "2021" },
  lages: { id: 4209300, pop: 164981, gdp: 6120000, state: "SC", density: 62.7, areaKm2: 2631.5, gdpYear: "2021" },
  "sao paulo": { id: 3550308, pop: 11451999, gdp: 828980000, state: "SP", density: 7528.3, areaKm2: 1521.1, gdpYear: "2021" },
};

function normalizeIbgeText(value: string): string {
  return (value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function extractLatestSerieValue(serie: Record<string, string> | undefined): {
  year: string | undefined;
  value: number | null;
} {
  if (!serie || typeof serie !== "object") {
    return { year: undefined, value: null };
  }
  const entries = Object.entries(serie)
    .filter(([, raw]) => raw !== undefined && raw !== null && raw !== "" && raw !== "..." && raw !== "-")
    .sort((a, b) => b[0].localeCompare(a[0]));
  if (entries.length === 0) {
    return { year: undefined, value: null };
  }
  const [year, raw] = entries[0];
  const parsed = Number(String(raw).replace(",", "."));
  return {
    year,
    value: Number.isFinite(parsed) && parsed > 0 ? parsed : null,
  };
}

function getMunState(m: any): string {
  return String(
    m?.microrregiao?.mesorregiao?.UF?.sigla ||
      m?.["regiao-imediata"]?.["regiao-intermediaria"]?.UF?.sigla ||
      ""
  ).toUpperCase();
}

function buildIbgeSlug(rawCity: string): string {
  return normalizeIbgeText(rawCity)
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function extractHierarchyFromMunicipality(munObj: any): {
  microId: number;
  microName: string;
  immediateId: number;
  immediateName: string;
  macro: IbgeMacroregionDTO | null;
} {
  if (!munObj || typeof munObj !== "object") {
    return { microId: 0, microName: "", immediateId: 0, immediateName: "", macro: null };
  }
  const micro = munObj.microrregiao || {};
  const meso = micro.mesorregiao || {};
  const imediata = munObj["regiao-imediata"] || {};
  const intermed = imediata["regiao-intermediaria"] || {};
  const uf = meso.UF || intermed.UF || {};
  const regiao = uf.regiao || {};

  const macro: IbgeMacroregionDTO | null =
    meso.id || intermed.id
      ? {
          mesoregionId: Number(meso.id || 0),
          mesoregionName: String(meso.nome || ""),
          intermediateRegionId: Number(intermed.id || 0),
          intermediateRegionName: String(intermed.nome || ""),
          regionName: String(regiao.nome || ""),
        }
      : null;

  return {
    microId: Number(micro.id || 0),
    microName: String(micro.nome || ""),
    immediateId: Number(imediata.id || 0),
    immediateName: String(imediata.nome || ""),
    macro,
  };
}

async function resolveMicroregionAggregates(params: {
  immediateId: number;
  immediateName: string;
  microId: number;
  microName: string;
  cityNameOfficial: string;
}): Promise<IbgeMicroregionDTO | null> {
  const { immediateId, immediateName, microId, microName, cityNameOfficial } = params;
  if (!immediateId) return null;
  try {
    const munRes = await fetch(
      `https://servicodados.ibge.gov.br/api/v1/localidades/regioes-imediatas/${immediateId}/municipios`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (!munRes.ok) return null;
    const peers: any[] = await munRes.json();
    if (!Array.isArray(peers) || peers.length === 0) return null;

    const ids = peers.map((p) => p.id).filter(Boolean);
    let microPop = 0;
    if (ids.length > 0) {
      const sidraRes = await fetch(
        `https://servicodados.ibge.gov.br/api/v3/agregados/4714/periodos/2022/variaveis/93?localidades=N6[${ids.join(",")}]`,
        { signal: AbortSignal.timeout(3000) }
      ).catch(() => null);
      if (sidraRes && sidraRes.ok) {
        const sidraJson: any[] = await sidraRes.json();
        const series: any[] = sidraJson?.[0]?.resultados?.[0]?.series || [];
        for (const s of series) {
          const val = Number(s?.serie?.["2022"]);
          if (Number.isFinite(val) && val > 0) {
            microPop += Math.round(val);
          }
        }
      }
    }

    const normalizedSelf = normalizeIbgeText(cityNameOfficial);
    const neighboringCities = peers
      .map((p) => String(p.nome || ""))
      .filter((n) => n && normalizeIbgeText(n) !== normalizedSelf)
      .slice(0, 12);

    return {
      id: microId || immediateId,
      name: microName || immediateName,
      immediateRegionId: immediateId,
      immediateRegionName: immediateName || microName,
      municipalitiesCount: peers.length,
      population: microPop,
      populationFormatted: microPop > 0 ? microPop.toLocaleString("pt-BR") : "Indisponível",
      neighboringCities,
    };
  } catch {
    return null;
  }
}

/**
 * Busca dados oficiais do IBGE para a localidade (Município, Microrregião/Região Imediata e Macrorregião).
 */
export const getIbgeMarketIntelligence = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        cityName: z.string().min(2),
        state: z.string().optional().nullable(),
      })
      .parse(d)
  )
  .handler(async ({ data }): Promise<IbgeMarketIntelligenceDTO> => {
    const rawName = data.cityName.trim();
    const normalizedKey = normalizeIbgeText(rawName);
    const requestedState = (data.state || "").trim().toUpperCase();
    const cacheKey = requestedState ? `${normalizedKey}:${requestedState}` : normalizedKey;

    // 1. Verificar Cache em Memória
    const cached = IBGE_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    try {
      const knownFallback = FALLBACK_CITIES[normalizedKey];
      const useKnownFallback =
        Boolean(knownFallback) && (!requestedState || knownFallback.state === requestedState);

      let munId = useKnownFallback ? knownFallback.id : 0;
      let stateSigla = useKnownFallback ? knownFallback.state : requestedState || "BR";
      let cityNameOfficial = rawName;
      let munMetadata: any = null;

      // 2. Buscar ID e hierarquia do Município no IBGE (slug direto primeiro, cache de índice completo como fallback)
      if (!useKnownFallback) {
        const slug = buildIbgeSlug(rawName);
        if (slug) {
          const directRes = await fetch(
            `https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${encodeURIComponent(slug)}`,
            { signal: AbortSignal.timeout(2500) }
          ).catch(() => null);
          if (directRes && directRes.ok) {
            const payload = await directRes.json();
            const candidates = Array.isArray(payload) ? payload : payload?.id ? [payload] : [];
            const directMatch =
              (requestedState && candidates.find((m: any) => getMunState(m) === requestedState)) ||
              candidates[0];
            if (directMatch?.id) {
              munMetadata = directMatch;
              munId = directMatch.id;
              stateSigla = getMunState(directMatch) || requestedState || "BR";
              cityNameOfficial = directMatch.nome || rawName;
            }
          }
        }

        if (!munId) {
          let municipios: any[] = [];
          if (MUNICIPALITIES_INDEX_CACHE && MUNICIPALITIES_INDEX_CACHE.expiresAt > Date.now()) {
            municipios = MUNICIPALITIES_INDEX_CACHE.data;
          } else {
            const searchRes = await fetch(
              `https://servicodados.ibge.gov.br/api/v1/localidades/municipios?orderBy=nome`,
              { signal: AbortSignal.timeout(4000) }
            );
            if (!searchRes.ok) throw new Error(`IBGE HTTP ${searchRes.status}`);
            municipios = await searchRes.json();
            if (Array.isArray(municipios) && municipios.length > 0) {
              MUNICIPALITIES_INDEX_CACHE = {
                data: municipios,
                expiresAt: Date.now() + CACHE_TTL_MS,
              };
            }
          }

          const exactWithState = requestedState
            ? municipios.find(
                (m) => normalizeIbgeText(m.nome) === normalizedKey && getMunState(m) === requestedState
              )
            : undefined;
          const exactMatch =
            exactWithState || municipios.find((m) => normalizeIbgeText(m.nome) === normalizedKey);
          const prefixWithState =
            exactMatch ||
            (requestedState
              ? municipios.find(
                  (m) =>
                    normalizeIbgeText(m.nome).startsWith(normalizedKey) &&
                    getMunState(m) === requestedState
                )
              : undefined);
          const match =
            prefixWithState ||
            municipios.find((m) => normalizeIbgeText(m.nome).startsWith(normalizedKey)) ||
            municipios.find((m) => normalizeIbgeText(m.nome).includes(normalizedKey));

          if (!match) {
            throw new Error(`Município "${rawName}" não encontrado na base do IBGE.`);
          }

          munMetadata = match;
          munId = match.id;
          stateSigla = getMunState(match) || requestedState || "BR";
          cityNameOfficial = match.nome;
        }
      }

      // 3. Consultas SIDRA oficiais (Censo 4714 + PIB 5938 + CEMPRE 9509) + Localidade em paralelo:
      const [censoRes, gdpRes, cempreRes, detailRes] = await Promise.all([
        fetch(
          `https://servicodados.ibge.gov.br/api/v3/agregados/4714/periodos/2022/variaveis/93|614|6318?localidades=N6[${munId}]`,
          { signal: AbortSignal.timeout(3000) }
        ).catch(() => null),
        fetch(
          `https://servicodados.ibge.gov.br/api/v3/agregados/5938/periodos/-1/variaveis/37?localidades=N6[${munId}]`,
          { signal: AbortSignal.timeout(3000) }
        ).catch(() => null),
        fetch(
          `https://servicodados.ibge.gov.br/api/v3/agregados/9509/periodos/-1/variaveis/706|367|708?localidades=N6[${munId}]`,
          { signal: AbortSignal.timeout(3000) }
        ).catch(() => null),
        munMetadata
          ? Promise.resolve(null)
          : fetch(
              `https://servicodados.ibge.gov.br/api/v1/localidades/municipios/${munId}`,
              { signal: AbortSignal.timeout(2500) }
            ).catch(() => null),
      ]);

      if (!munMetadata && detailRes && detailRes.ok) {
        munMetadata = await detailRes.json().catch(() => null);
        if (munMetadata?.nome) {
          cityNameOfficial = munMetadata.nome;
        }
      }

      const hierarchy = extractHierarchyFromMunicipality(munMetadata);
      const microregionLive = hierarchy.immediateId
        ? await resolveMicroregionAggregates({
            immediateId: hierarchy.immediateId,
            immediateName: hierarchy.immediateName,
            microId: hierarchy.microId,
            microName: hierarchy.microName,
            cityNameOfficial,
          })
        : null;

      let popCount = 0;
      let popYear = "2022";
      let densityVal: number | undefined;
      let areaKm2Val: number | undefined;
      let gdpVal = 0;
      let gdpYear: string | undefined;
      let cempreActiveCompanies: number | null = null;
      let cempreLocalUnits: number | null = null;
      let cempreSalariedStaff: number | null = null;
      let cempreYear: string | null = null;

      if (censoRes && censoRes.ok) {
        const censoData: any[] = await censoRes.json();
        if (Array.isArray(censoData)) {
          for (const item of censoData) {
            const varId = String(item?.id || "");
            const serie = item?.resultados?.[0]?.series?.[0]?.serie;
            const extracted = extractLatestSerieValue(serie);
            if (varId === "93" && extracted.value !== null) {
              popCount = Math.round(extracted.value);
              if (extracted.year) popYear = extracted.year;
            } else if (varId === "614" && extracted.value !== null) {
              densityVal = Number(extracted.value.toFixed(2));
            } else if (varId === "6318" && extracted.value !== null) {
              areaKm2Val = Number(extracted.value.toFixed(2));
            }
          }
        }
      }

      if (gdpRes && gdpRes.ok) {
        const gdpData: any[] = await gdpRes.json();
        const serie = gdpData?.[0]?.resultados?.[0]?.series?.[0]?.serie;
        const extracted = extractLatestSerieValue(serie);
        if (extracted.value !== null) {
          gdpVal = extracted.value;
          gdpYear = extracted.year;
        }
      }

      if (cempreRes && cempreRes.ok) {
        const cempreData: any[] = await cempreRes.json().catch(() => []);
        if (Array.isArray(cempreData)) {
          for (const item of cempreData) {
            const varId = String(item?.id || "");
            const serie = item?.resultados?.[0]?.series?.[0]?.serie;
            const extracted = extractLatestSerieValue(serie);
            if (extracted.value !== null) {
              if (varId === "367") cempreActiveCompanies = Math.round(extracted.value);
              else if (varId === "706") cempreLocalUnits = Math.round(extracted.value);
              else if (varId === "708") cempreSalariedStaff = Math.round(extracted.value);
              if (extracted.year && !cempreYear) cempreYear = extracted.year;
            }
          }
        }
      }

      // Contingência verificada apenas quando o mesmo município/UF está no catálogo oficial
      if (popCount === 0 && useKnownFallback && knownFallback) {
        popCount = knownFallback.pop;
        densityVal = densityVal ?? knownFallback.density;
        areaKm2Val = areaKm2Val ?? knownFallback.areaKm2;
      }
      if (gdpVal === 0 && useKnownFallback && knownFallback) {
        gdpVal = knownFallback.gdp;
        gdpYear = gdpYear || knownFallback.gdpYear;
      }

      const finalMicroregion =
        microregionLive || (useKnownFallback ? knownFallback?.microregion ?? null : null);
      const finalMacroregion =
        hierarchy.macro || (useKnownFallback ? knownFallback?.macroregion ?? null : null);

      const hasPopulation = popCount > 0;
      const hasGdp = gdpVal > 0;
      const perCapitaGdp = hasPopulation && hasGdp ? (gdpVal * 1000) / popCount : 0;
      const isDataAvailable = hasPopulation || hasGdp;
      const fetchedAt = new Date().toISOString();

      const result: IbgeMarketIntelligenceDTO = {
        city: cityNameOfficial,
        state: stateSigla,
        municipioId: munId,
        population: popCount,
        populationFormatted: hasPopulation ? popCount.toLocaleString("pt-BR") : "Indisponível",
        gdpThousandBrl: gdpVal,
        gdpFormatted: hasGdp ? `R$ ${(gdpVal / 1000).toFixed(1)} milhões` : "Indisponível",
        perCapitaGdpEstimatedBrl: Number(perCapitaGdp.toFixed(2)),
        demographicDensityHabKm2: densityVal,
        territorialAreaKm2: areaKm2Val,
        populationYear: popYear,
        gdpYear,
        isDataAvailable,
        cempreActiveCompanies,
        cempreLocalUnits,
        cempreSalariedStaff,
        cempreYear,
        microregion: finalMicroregion,
        macroregion: finalMacroregion,
        fetchedAt,
        source: isDataAvailable ? "IBGE Censo 2022 & SIDRA" : "IBGE (Indisponível)",
        insight:
          hasPopulation && hasGdp
            ? `O município de ${cityNameOfficial} (${stateSigla}) conta com população oficial de ${popCount.toLocaleString(
                "pt-BR"
              )} habitantes (Censo ${popYear})${
                finalMicroregion && finalMicroregion.population > 0
                  ? `, polarizando a microrregião de ${finalMicroregion.immediateRegionName} (${finalMicroregion.municipalitiesCount} municípios, ${finalMicroregion.populationFormatted} hab.)`
                  : ""
              } e PIB de R$ ${(gdpVal / 1000).toFixed(1)} milhões${
                gdpYear ? ` (${gdpYear})` : ""
              }, com PIB per capita anual de R$ ${perCapitaGdp.toLocaleString("pt-BR", {
                minimumFractionDigits: 2,
              })}.`
            : hasPopulation
              ? `O município de ${cityNameOfficial} (${stateSigla}) conta com população oficial de ${popCount.toLocaleString(
                  "pt-BR"
                )} habitantes (Censo ${popYear}). PIB municipal não retornado pela API.`
              : `Indicadores estatísticos do IBGE para ${cityNameOfficial} (${stateSigla}) estão temporariamente inacessíveis.`,
      };

      if (isDataAvailable) {
        IBGE_CACHE.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });
      }
      return result;
    } catch (err: any) {
      logSystemError({
        route: "ibge-market-intelligence.getIbgeMarketIntelligence",
        contract_name: "ibge_market_data",
        operation: "FETCH_EXTERNAL_IBGE",
        payload: { cityName: rawName },
        error: err,
      });

      const fallback = FALLBACK_CITIES[normalizedKey];
      if (fallback && (!requestedState || fallback.state === requestedState)) {
        const perCapita = (fallback.gdp * 1000) / fallback.pop;
        return {
          city: rawName,
          state: fallback.state,
          municipioId: fallback.id,
          population: fallback.pop,
          populationFormatted: fallback.pop.toLocaleString("pt-BR"),
          gdpThousandBrl: fallback.gdp,
          gdpFormatted: `R$ ${(fallback.gdp / 1000).toFixed(1)} milhões`,
          perCapitaGdpEstimatedBrl: Number(perCapita.toFixed(2)),
          demographicDensityHabKm2: fallback.density,
          territorialAreaKm2: fallback.areaKm2,
          populationYear: "2022",
          gdpYear: fallback.gdpYear,
          isDataAvailable: true,
          microregion: fallback.microregion ?? null,
          macroregion: fallback.macroregion ?? null,
          fetchedAt: new Date().toISOString(),
          source: "IBGE Censo 2022 (Referencial de Contingência)",
          insight: `Estimativa oficial consolidada para ${rawName} (${fallback.state}) com população de ${fallback.pop.toLocaleString(
            "pt-BR"
          )} habitantes e PIB de R$ ${(fallback.gdp / 1000).toFixed(1)} milhões.`,
        };
      }

      // Retorno honesto sem inventar dados
      return {
        city: rawName,
        state: requestedState || "BR",
        municipioId: 0,
        population: 0,
        populationFormatted: "Indisponível",
        gdpThousandBrl: 0,
        gdpFormatted: "Indisponível",
        perCapitaGdpEstimatedBrl: 0,
        isDataAvailable: false,
        microregion: null,
        macroregion: null,
        fetchedAt: new Date().toISOString(),
        source: "IBGE (Indisponível)",
        insight: `Indicadores estatísticos do IBGE para ${rawName} estão temporariamente inacessíveis.`,
      };
    }
  });
