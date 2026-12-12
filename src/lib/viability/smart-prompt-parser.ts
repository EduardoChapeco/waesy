import {
  KNOWN_MUNICIPALITY_COORDINATES,
  normalizeCityKey,
  type ViabilityOperatingModel,
} from "@/lib/geo-analytics";
import { tryResolveUnifiedNicheId } from "@/lib/niches/niche-ssot";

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
  farmacia: {
    baseTicketBrl: "85",
    estimatedRentBrl: "4200",
    defaultIdea: "Farmácia e drogaria com atenção farmacêutica, convênios e entrega rápida.",
  },
  automotivo: {
    baseTicketBrl: "420",
    estimatedRentBrl: "5500",
    defaultIdea: "Oficina mecânica e centro automotivo com orçamento digital e revisão programada.",
  },
  pet: {
    baseTicketBrl: "130",
    estimatedRentBrl: "3200",
    defaultIdea: "Pet shop e clínica veterinária com banho, tosa e assinatura de ração.",
  },
  saude: {
    baseTicketBrl: "240",
    estimatedRentBrl: "4800",
    defaultIdea: "Clínica de saúde e odontologia com agendamento digital e atendimento humanizado.",
  },
  beleza: {
    baseTicketBrl: "110",
    estimatedRentBrl: "3000",
    defaultIdea: "Salão de beleza, barbearia e estética com agenda online e pacotes recorrentes.",
  },
  mercado: {
    baseTicketBrl: "95",
    estimatedRentBrl: "6500",
    defaultIdea: "Supermercado, padaria ou empório de bairro com hortifrúti fresco e ofertas locais.",
  },
  advocacia: {
    baseTicketBrl: "650",
    estimatedRentBrl: "3200",
    defaultIdea: "Escritório de advocacia ou contabilidade com atendimento consultivo e digital.",
  },
  educacao: {
    baseTicketBrl: "290",
    estimatedRentBrl: "4200",
    defaultIdea: "Escola, centro de idiomas ou cursos livres com turmas presenciais e híbridas.",
  },
  eventos: {
    baseTicketBrl: "220",
    estimatedRentBrl: "5000",
    defaultIdea: "Espaço para eventos, buffet e produções com venda de lotes e check-in digital.",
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

const UNIFIED_NICHE_TO_VIABILITY_SLUG: Record<string, string> = {
  gastronomy: "gastronomia",
  tourism: "turismo",
  real_estate: "imobiliario",
  pharmacy: "farmacia",
  automotive: "automotivo",
  vet_petshop: "pet",
  healthcare: "saude",
  dental: "saude",
  psychology: "saude",
  beauty_salon: "beleza",
  barbershop: "beleza",
  aesthetics_clinic: "beleza",
  market_perishables: "mercado",
  law_firm: "advocacia",
  accounting: "advocacia",
  education: "educacao",
  events: "eventos",
  services: "servicos",
  organizations: "servicos",
  retail: "varejo",
  generic: "varejo",
};

export function resolveStoreNicheSlug(store: any): string {
  const raw = `${store?.niche || ""} ${store?.category || ""} ${store?.segment || ""}`.toLowerCase();
  const normalized = normalizeCityKey(raw);
  if (!normalized) return "gastronomia";
  if (/(fitness|academ|esport|pilates|crossfit)/.test(normalized)) return "fitness";
  const unified = tryResolveUnifiedNicheId(
    store?.niche || store?.segment || store?.category || store?.type,
  );
  if (unified && UNIFIED_NICHE_TO_VIABILITY_SLUG[unified]) {
    return UNIFIED_NICHE_TO_VIABILITY_SLUG[unified];
  }
  if (/(turism|tourism|viag|excurs|hotel|pousada)/.test(normalized)) return "turismo";
  if (/(farmac|drogaria|manipul)/.test(normalized)) return "farmacia";
  if (/(automot|oficina|mecanica|autope|concessionaria)/.test(normalized)) return "automotivo";
  if (/(pet\s*shop|veterin|banho\s*e\s*tosa)/.test(normalized)) return "pet";
  if (/(imob|real_estate|construtor|patrimoni)/.test(normalized)) return "imobiliario";
  if (/(advoc|contabil|juridic)/.test(normalized)) return "advocacia";
  if (/(escola|curso|idioma|educac)/.test(normalized)) return "educacao";
  if (/(evento|buffet|ingresso|casa de show)/.test(normalized)) return "eventos";
  if (/(salao|barbear|estetica|manicure)/.test(normalized)) return "beleza";
  if (/(clinic|saude|odont|dentist|psicolog)/.test(normalized)) return "saude";
  if (/(supermercad|minimercado|padaria|acougue|hortifruti)/.test(normalized)) return "mercado";
  if (/(servic|lavanderia)/.test(normalized)) return "servicos";
  if (/(varej|retail|moda|roupa|calcad|comercio)/.test(normalized)) return "varejo";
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
  operatingModel?: ViabilityOperatingModel;
  serviceFacilities?: string[];
  payrollBrlInput?: string;
  capexBrlInput?: string;
  cmvPctInput?: string;
  otherFixedBrlInput?: string;
  taxAndFeesPctInput?: string;
  cacBrlInput?: string;
}

export interface DetectedPromptTag {
  key: "niche" | "city" | "address" | "ticket" | "rent" | "radius" | "channel";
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
    slug: "farmacia",
    label: "Farmácia",
    pattern: /\b(farm[aá]cia|drogaria|manipula[cç][aã]o)\b/i,
  },
  {
    slug: "automotivo",
    label: "Automotivo",
    pattern: /\b(oficina|mec[aâ]nica|autope[cç]as|centro automotivo|concession[aá]ria|funilaria|est[eé]tica automotiva)\b/i,
  },
  {
    slug: "pet",
    label: "Pet & Veterinária",
    pattern: /\b(pet\s*shop|veterin[aá]ri[oa]|banho\s*e\s*tosa|cl[ií]nica pet)\b/i,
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
    slug: "advocacia",
    label: "Advocacia & Contábil",
    pattern: /\b(advocacia|escrit[oó]rio jur[ií]dico|contabilidade|cont[aá]bil)\b/i,
  },
  {
    slug: "educacao",
    label: "Educação & Cursos",
    pattern: /\b(escola|escola de idiomas|cursos?|treinamentos?|ensino)\b/i,
  },
  {
    slug: "eventos",
    label: "Eventos & Buffet",
    pattern: /\b(eventos|buffet|casa de festas|produ[cç][aã]o cultural)\b/i,
  },
  {
    slug: "beleza",
    label: "Beleza & Barbearia",
    pattern: /\b(sal[aã]o|barbearia|est[eé]tica|manicure|sobrancelha)\b/i,
  },
  {
    slug: "saude",
    label: "Saúde & Clínicas",
    pattern: /\b(cl[ií]nica|consult[oó]rio|odontol|dentista|psicolog|fisioterapia)\b/i,
  },
  {
    slug: "mercado",
    label: "Supermercado & Padaria",
    pattern: /\b(supermercado|minimercado|emp[oó]rio|padaria|panificadora|a[cç]ougue|hortifruti)\b/i,
  },
  {
    slug: "servicos",
    label: "Serviços",
    pattern: /\b(lavanderia|servi[cç]os|assist[eê]ncia t[eé]cnica)\b/i,
  },
  {
    slug: "varejo",
    label: "Varejo & Comércio",
    pattern: /\b(loja|boutique|moda|roupas|cal[cç]ados|papelaria|varejo)\b/i,
  },
  {
    slug: "gastronomia",
    label: "Gastronomia",
    pattern: /\b(caf[eé]|cafeteria|hamburgueria|burger|restaurante|pizzaria|bistr[oô]|a[cç]a[ií]|doceria|confeitaria|sorveteria|lanchonete)\b/i,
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

  // 7. Canal / Modelo operacional (delivery, e-commerce, presencial, híbrido, consultivo)
  if (/\b(delivery|ifood|entrega|dark kitchen|tele-entrega)\b/i.test(text)) {
    patch.operatingModel = /\b(sal[aã]o|mesa|presencial|h[ií]brido)\b/i.test(text)
      ? "hibrido"
      : "delivery";
    detectedTags.push({
      key: "channel",
      label: "Canal",
      value: patch.operatingModel === "hibrido" ? "Híbrido" : "Delivery",
    });
  } else if (/\b(e-?commerce|loja online|loja virtual|site de vendas)\b/i.test(text)) {
    patch.operatingModel = /\b(f[ií]sic|balc[aã]o|h[ií]brido)\b/i.test(text)
      ? "hibrido"
      : "ecommerce";
    detectedTags.push({
      key: "channel",
      label: "Canal",
      value: patch.operatingModel === "hibrido" ? "Híbrido" : "E-commerce",
    });
  } else if (/\b(online e presencial|remoto|whatsapp|consultiv)\b/i.test(text)) {
    patch.operatingModel = "consultivo_online";
    detectedTags.push({ key: "channel", label: "Canal", value: "Consultivo" });
  } else if (/\b(presencial|loja f[ií]sica|de rua)\b/i.test(text)) {
    patch.operatingModel = "presencial";
    detectedTags.push({ key: "channel", label: "Canal", value: "Presencial" });
  }

  if (text.length >= 8) {
    patch.ideaDescription = text;
  }

  return { patch, detectedTags };
}
