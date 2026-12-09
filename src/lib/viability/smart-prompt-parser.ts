import { KNOWN_MUNICIPALITY_COORDINATES, normalizeCityKey } from "@/lib/geo-analytics";

export interface NicheViabilityDefaults {
  baseTicketBrl: string;
  estimatedRentBrl: string;
  defaultIdea: string;
}

export const NICHE_VIABILITY_DEFAULTS: Record<string, NicheViabilityDefaults> = {
  gastronomia: {
    baseTicketBrl: "58",
    estimatedRentBrl: "3800",
    defaultIdea: "Operação gastronômica com atendimento local e entrega rápida na região.",
  },
  turismo: {
    baseTicketBrl: "450",
    estimatedRentBrl: "3500",
    defaultIdea: "Agência de viagens, excursões e roteiros com atendimento consultivo e catálogo digital.",
  },
  imobiliario: {
    baseTicketBrl: "1800",
    estimatedRentBrl: "4500",
    defaultIdea: "Operação imobiliária focada em locação, captação regional e gestão patrimonial.",
  },
  servicos: {
    baseTicketBrl: "150",
    estimatedRentBrl: "2800",
    defaultIdea: "Prestação de serviços especializados com agendamento online e atendimento recorrente.",
  },
  varejo: {
    baseTicketBrl: "120",
    estimatedRentBrl: "3800",
    defaultIdea: "Comércio varejista integrado ao catálogo digital com retirada e entrega local.",
  },
  fitness: {
    baseTicketBrl: "140",
    estimatedRentBrl: "4500",
    defaultIdea: "Centro de treinamento e bem-estar com planos recorrentes para a vizinhança.",
  },
};

export const PRIORITY_POLES = [
  { city: "Chapecó", state: "SC", address: "Avenida Getúlio Vargas, Centro" },
  { city: "São Miguel do Oeste", state: "SC", address: "Rua Marcílio Dias, Centro" },
  { city: "Pinhalzinho", state: "SC", address: "Avenida Brasília, Centro" },
  { city: "Maravilha", state: "SC", address: "Avenida Araucária, Centro" },
  { city: "Concórdia", state: "SC", address: "Rua do Comércio, Centro" },
  { city: "Lages", state: "SC", address: "Avenida Presidente Vargas, Centro" },
  { city: "Florianópolis", state: "SC", address: "Avenida Mauro Ramos, Centro" },
  { city: "São Paulo", state: "SP", address: "Rua dos Pinheiros, Pinheiros" },
];

const DISPLAY_CITY_NAMES: Record<string, string> = {
  "sao miguel do oeste": "São Miguel do Oeste",
  chapeco: "Chapecó",
  pinhalzinho: "Pinhalzinho",
  maravilha: "Maravilha",
  concordia: "Concórdia",
  xanxere: "Xanxerê",
  lages: "Lages",
  florianopolis: "Florianópolis",
  "sao jose": "São José",
  "sao paulo": "São Paulo",
  curitiba: "Curitiba",
  "porto alegre": "Porto Alegre",
};

export function resolveStoreNicheSlug(store: any): string {
  const raw = `${store?.niche || ""} ${store?.category || ""} ${store?.segment || ""}`.toLowerCase();
  const normalized = normalizeCityKey(raw);
  if (!normalized) return "gastronomia";
  if (/(turism|tourism|viag|excurs|hotel|pousada)/.test(normalized)) return "turismo";
  if (/(imob|real_estate|construtor|patrimoni)/.test(normalized)) return "imobiliario";
  if (/(fitness|academ|esport|pilates|crossfit)/.test(normalized)) return "fitness";
  if (/(servic|clinic|saude|estetica|beleza|odont|barbear|advoc)/.test(normalized)) return "servicos";
  if (/(varej|retail|moda|roupa|calcad|supermercad|mercad|comercio)/.test(normalized)) return "varejo";
  return "gastronomia";
}

export function cleanTargetAddress(rawAddress: string | null | undefined, city?: string, state?: string): string {
  const original = String(rawAddress || "").trim();
  if (!original) return "Centro";

  const cityNorm = normalizeCityKey(city || "");
  const stateNorm = normalizeCityKey(state || "");

  let cleaned = original
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*brasil$/i, "")
    .trim();

  if (cityNorm) {
    const escapedCityParts = cityNorm.split(/\s+/).filter(Boolean);
    const segments = cleaned.split(/\s*(?:,| - | – | \/ )\s*/).filter(Boolean);

    while (segments.length > 1) {
      const lastNorm = normalizeCityKey(segments[segments.length - 1]);
      const matchesCity =
        lastNorm === cityNorm ||
        lastNorm === `${cityNorm} ${stateNorm}`.trim() ||
        lastNorm === `${cityNorm}/${stateNorm}` ||
        (escapedCityParts.length > 1 && lastNorm.startsWith(cityNorm));
      const matchesStateOnly = Boolean(stateNorm) && lastNorm === stateNorm;

      if (matchesCity || matchesStateOnly) {
        segments.pop();
      } else {
        break;
      }
    }

    cleaned = segments.join(", ").trim();
  }

  return cleaned || original;
}

export interface ViabilityPromptState {
  businessName: string;
  nicheSlug: string;
  ideaDescription: string;
  targetAddress: string;
  city: string;
  state: string;
  radiusKm: number;
  baseTicketBrlInput: string;
  estimatedRentBrlInput: string;
}

export interface DetectedPromptTag {
  key: "niche" | "city" | "address" | "ticket" | "rent" | "radius";
  label: string;
  value: string;
}

export interface ParsedViabilityPromptResult {
  patch: Partial<ViabilityPromptState>;
  detectedTags: DetectedPromptTag[];
}

function parseBrazilianNumber(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  // Formato 3.800 ou 3.800,50 -> remove pontos de milhar e troca vírgula por ponto
  const hasComma = cleaned.includes(",");
  const normalized = hasComma
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(cleaned)
      ? cleaned.replace(/\./g, "")
      : cleaned;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

const NICHE_KEYWORDS: Array<{ slug: string; label: string; pattern: RegExp }> = [
  {
    slug: "turismo",
    label: "Turismo",
    pattern: /\b(turismo|agencia de viagens|excurs[aã]o|excursoes|pacotes?|hotel|pousada|roteiros?|passeios?)\b/i,
  },
  {
    slug: "imobiliario",
    label: "Imobiliário",
    pattern: /\b(imobili[aá]ria|im[oó]veis|loca[cç][aã]o|corretora de im[oó]veis)\b/i,
  },
  {
    slug: "fitness",
    label: "Academia & Fitness",
    pattern: /\b(academia|crossfit|pilates|studio fitness|muscula[cç][aã]o|bem-estar)\b/i,
  },
  {
    slug: "servicos",
    label: "Serviços & Saúde",
    pattern: /\b(cl[ií]nica|est[eé]tica|sal[aã]o|barbearia|consult[oó]rio|odontol|pet\s*shop|lavanderia|oficina|servi[cç]os)\b/i,
  },
  {
    slug: "varejo",
    label: "Varejo & Comércio",
    pattern: /\b(loja|boutique|moda|roupas|cal[cç]ados|supermercado|minimercado|emp[oó]rio|farm[aá]cia|papelaria|varejo)\b/i,
  },
  {
    slug: "gastronomia",
    label: "Gastronomia",
    pattern: /\b(caf[eé]|cafeteria|padaria|panificadora|hamburgueria|burger|restaurante|pizzaria|bistr[oô]|a[cç]a[ií]|doceria|confeitaria|sorveteria|lanchonete)\b/i,
  },
];

export function parseViabilityPrompt(
  promptText: string,
  _current?: Partial<ViabilityPromptState>,
): ParsedViabilityPromptResult {
  const text = (promptText || "").trim();
  const patch: Partial<ViabilityPromptState> = {};
  const detectedTags: DetectedPromptTag[] = [];

  if (!text) {
    return { patch, detectedTags };
  }

  const normalizedText = normalizeCityKey(text);

  // 1. Nicho econômico
  for (const rule of NICHE_KEYWORDS) {
    if (rule.pattern.test(normalizedText) || rule.pattern.test(text)) {
      patch.nicheSlug = rule.slug;
      detectedTags.push({ key: "niche", label: "Nicho", value: rule.label });
      break;
    }
  }

  // 2. Cidade conhecida no território ou padrão Cidade/UF
  for (const [cityKey, coords] of Object.entries(KNOWN_MUNICIPALITY_COORDINATES)) {
    if (normalizedText.includes(cityKey)) {
      const displayCity = DISPLAY_CITY_NAMES[cityKey] || cityKey;
      patch.city = displayCity;
      patch.state = coords.state;
      detectedTags.push({ key: "city", label: "Cidade", value: `${displayCity}/${coords.state}` });
      break;
    }
  }

  if (!patch.city) {
    const cityUfMatch = text.match(
      /\b(?:em|de|para)\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+(?:\s+[A-Za-záéíóúâêôãõç]{2,}){0,3})\s*[/\-]\s*([A-Z]{2})\b/,
    );
    if (cityUfMatch) {
      const detectedCity = cityUfMatch[1].trim();
      const detectedUf = cityUfMatch[2].toUpperCase();
      patch.city = detectedCity;
      patch.state = detectedUf;
      detectedTags.push({ key: "city", label: "Cidade", value: `${detectedCity}/${detectedUf}` });
    }
  }

  // 3. Endereço / Esquina
  const addressMatch = text.match(
    /(?:^|\b(?:na|no|em)\s+)((?:Rua|R\.|Av\.|Avenida|Travessa|Alameda|Pra[cç]a|Rodovia|Estrada)\s+[^,\n;]+(?:,\s*(?:n[º°]?\s*)?\d{1,5})?)/i,
  );
  if (addressMatch && addressMatch[1]) {
    const cleanedAddr = cleanTargetAddress(addressMatch[1].trim(), patch.city, patch.state);
    patch.targetAddress = cleanedAddr;
    detectedTags.push({ key: "address", label: "Endereço", value: cleanedAddr });
  }

  // 4. Aluguel estimado
  const rentMatch = text.match(
    /aluguel(?:\s+estimado|\s+de)?\s*(?::|de)?\s*R?\$?\s*([\d.]+(?:,\d{1,2})?)/i,
  );
  if (rentMatch && rentMatch[1]) {
    const rentVal = parseBrazilianNumber(rentMatch[1]);
    if (rentVal !== null && rentVal >= 0) {
      patch.estimatedRentBrlInput = String(Math.round(rentVal));
      detectedTags.push({
        key: "rent",
        label: "Aluguel",
        value: `R$ ${Math.round(rentVal).toLocaleString("pt-BR")}`,
      });
    }
  }

  // 5. Ticket base / médio
  const ticketMatch = text.match(
    /ticket(?:\s+m[eé]dio|\s+base)?\s*(?::|de)?\s*R?\$?\s*([\d.]+(?:,\d{1,2})?)/i,
  );
  if (ticketMatch && ticketMatch[1]) {
    const ticketVal = parseBrazilianNumber(ticketMatch[1]);
    if (ticketVal !== null && ticketVal >= 5) {
      patch.baseTicketBrlInput = String(Math.round(ticketVal));
      detectedTags.push({
        key: "ticket",
        label: "Ticket",
        value: `R$ ${Math.round(ticketVal).toLocaleString("pt-BR")}`,
      });
    }
  } else {
    // Fallback para R$ X quando não está ligado à palavra aluguel
    const currencyMatches = [...text.matchAll(/R\$\s*([\d.]+(?:,\d{1,2})?)/gi)];
    for (const m of currencyMatches) {
      const idx = m.index ?? 0;
      const before = text.slice(Math.max(0, idx - 22), idx).toLowerCase();
      if (!before.includes("aluguel")) {
        const val = parseBrazilianNumber(m[1]);
        if (val !== null && val >= 5) {
          patch.baseTicketBrlInput = String(Math.round(val));
          detectedTags.push({
            key: "ticket",
            label: "Ticket",
            value: `R$ ${Math.round(val).toLocaleString("pt-BR")}`,
          });
          break;
        }
      }
    }
  }

  // 6. Raio de captura
  const radiusMatch = text.match(/\b(?:raio(?:\s+de)?\s*)?(\d+(?:[.,]\d+)?)\s*(km|metros|m)\b/i);
  if (radiusMatch && radiusMatch[1]) {
    const rawVal = parseBrazilianNumber(radiusMatch[1]);
    if (rawVal !== null && rawVal > 0) {
      const unit = radiusMatch[2].toLowerCase();
      const km = unit === "km" ? rawVal : rawVal / 1000;
      const clampedKm = Math.max(0.3, Math.min(10, Number(km.toFixed(1))));
      patch.radiusKm = clampedKm;
      detectedTags.push({ key: "radius", label: "Raio", value: `${clampedKm} km` });
    }
  }

  if (text.length >= 8) {
    patch.ideaDescription = text;
  }

  return { patch, detectedTags };
}
