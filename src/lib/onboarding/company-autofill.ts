import { formatCep, formatPhone, cleanDocument, validateCnpjMod11 } from "@/lib/document-validator";
import { formatBrazilianCityName, findCityByLabel } from "@/lib/constants/cities";

export interface DetectedCnaeInfo {
  code: string;
  description: string;
}

export interface NormalizedCnpjAutofill {
  tradeName?: string;
  corporateName?: string;
  phone?: string;
  email?: string;
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  cep?: string;
  latitude?: number;
  longitude?: number;
  cnae?: DetectedCnaeInfo;
  quickCategory?: string | null;
  enterpriseNiche?: string | null;
}

export interface NormalizedCepAutofill {
  street?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  cep: string;
  latitude?: number;
  longitude?: number;
}

function normalizeText(value?: string): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Mapeia CNAE da Receita Federal para a categoria canônica de /criar-negocio.
 */
export function resolveCategoryFromCnae(cnaeCode?: string, cnaeDesc?: string): string | null {
  const code = (cnaeCode || "").replace(/\D/g, "");
  const desc = normalizeText(cnaeDesc);

  if (code.startsWith("79") || desc.includes("turismo") || desc.includes("agencia de viag") || desc.includes("operador turistic")) {
    return "turismo";
  }
  if (code.startsWith("55") || desc.includes("hotel") || desc.includes("pousada") || desc.includes("alojamento")) {
    return "hospedagem";
  }
  if (code.startsWith("56") || desc.includes("restaurante") || desc.includes("lanchonete") || desc.includes("aliment") || desc.includes("pizzaria") || desc.includes("hamburgueria")) {
    return "gastronomia";
  }
  if (code.startsWith("90") || code.startsWith("93") || code.startsWith("8230") || desc.includes("evento") || desc.includes("espetaculo") || desc.includes("bilheteria") || desc.includes("ingresso")) {
    return "events";
  }
  if (code.startsWith("7739") || code.startsWith("7729") || (desc.includes("aluguel") && desc.includes("equipamento"))) {
    return "equipamentos";
  }
  if (code.startsWith("9602") || desc.includes("cabeleireiro") || desc.includes("estetica") || desc.includes("beleza")) {
    return desc.includes("barbearia") ? "barbearia" : "salao";
  }
  if (code.startsWith("86") || code.startsWith("75") || desc.includes("medic") || desc.includes("odontolog") || desc.includes("clinica") || desc.includes("psicolog") || desc.includes("veterinar")) {
    return "clinica";
  }
  if (code.startsWith("45") || desc.includes("oficina") || desc.includes("veiculo") || desc.includes("automov") || desc.includes("autopeca")) {
    return "oficina";
  }
  if (code.startsWith("6920") || desc.includes("contabil")) {
    return "contabilidade";
  }
  if (code.startsWith("6911") || desc.includes("advocac") || desc.includes("juridic")) {
    return "advocacia";
  }
  if (code.startsWith("47") || desc.includes("comercio varejista") || desc.includes("loja")) {
    return "comercio";
  }
  if (code.startsWith("62") || code.startsWith("63") || code.startsWith("70") || code.startsWith("71") || code.startsWith("73") || code.startsWith("74") || desc.includes("consultoria") || desc.includes("servicos")) {
    return "servicos";
  }
  return null;
}

/**
 * Mapeia CNAE da Receita Federal para os nichos verticais de /onboarding/empresa.
 */
export function resolveEnterpriseNicheFromCnae(cnaeCode?: string, cnaeDesc?: string): string | null {
  const code = (cnaeCode || "").replace(/\D/g, "");
  const desc = normalizeText(cnaeDesc);

  if (code.startsWith("79") || code.startsWith("55") || desc.includes("turismo") || desc.includes("agencia de viag") || desc.includes("hotel") || desc.includes("pousada")) {
    return "turismo";
  }
  if (code.startsWith("56") || desc.includes("restaurante") || desc.includes("lanchonete") || desc.includes("aliment") || desc.includes("pizzaria")) {
    return "gastronomia";
  }
  if (code.startsWith("90") || code.startsWith("93") || code.startsWith("8230") || desc.includes("evento") || desc.includes("bilheteria")) {
    return "eventos";
  }
  if (code.startsWith("6911") || desc.includes("advocac") || desc.includes("juridic")) {
    return "juridico";
  }
  if (code.startsWith("9602") || code.startsWith("86") || code.startsWith("75") || desc.includes("estetica") || desc.includes("clinica") || desc.includes("beleza") || desc.includes("odontolog")) {
    return "beleza_clinica";
  }
  if (code.startsWith("4711") || code.startsWith("4712") || desc.includes("supermercado") || desc.includes("mercearia")) {
    return "mercado";
  }
  if (code.startsWith("46") || desc.includes("atacado") || desc.includes("distribuidora")) {
    return "b2b_distribuidora";
  }
  if (code.startsWith("47") || desc.includes("comercio varejista") || desc.includes("loja")) {
    return "varejo";
  }
  if (code.startsWith("45") || desc.includes("oficina") || desc.includes("veiculo") || desc.includes("automov")) {
    return "veiculos";
  }
  if (code.startsWith("68") || desc.includes("imobili") || desc.includes("aluguel de imoveis")) {
    return "imoveis";
  }
  if (code.startsWith("62") || code.startsWith("63") || code.startsWith("6920") || code.startsWith("70") || code.startsWith("71") || code.startsWith("73") || code.startsWith("74") || desc.includes("servicos") || desc.includes("consultoria")) {
    return "servicos";
  }
  return null;
}

export function isCompleteValidCnpj(rawCnpj: string): boolean {
  const clean = cleanDocument(rawCnpj);
  return clean.length === 14 && validateCnpjMod11(clean);
}

export function normalizeCnpjAutofillResult(res: any): NormalizedCnpjAutofill {
  const resolvedCity = res?.address?.city ? formatBrazilianCityName(String(res.address.city)) : undefined;
  const resolvedState = res?.address?.state ? String(res.address.state).toUpperCase().slice(0, 2) : undefined;

  let latitude = res?.address?.latitude ? Number(res.address.latitude) : undefined;
  let longitude = res?.address?.longitude ? Number(res.address.longitude) : undefined;

  if ((!latitude || !longitude) && resolvedCity) {
    const canonicalMatch =
      findCityByLabel(`${resolvedCity} - ${resolvedState || ""}`) || findCityByLabel(resolvedCity);
    if (canonicalMatch?.lat && canonicalMatch?.lng) {
      latitude = canonicalMatch.lat;
      longitude = canonicalMatch.lng;
    }
  }

  const cnaeCode = res?.mainCnae?.code ? String(res.mainCnae.code) : "";
  const cnaeDesc = res?.mainCnae?.description ? String(res.mainCnae.description) : "";

  return {
    tradeName: res?.tradeName || undefined,
    corporateName: res?.corporateName || undefined,
    phone: res?.phone ? formatPhone(String(res.phone)) : undefined,
    email: res?.email ? String(res.email) : undefined,
    street: res?.address?.street ? String(res.address.street) : undefined,
    number: res?.address?.number ? String(res.address.number) : undefined,
    complement: res?.address?.complement ? String(res.address.complement) : undefined,
    neighborhood: res?.address?.neighborhood ? formatBrazilianCityName(String(res.address.neighborhood)) : undefined,
    city: resolvedCity,
    state: resolvedState,
    cep: res?.address?.cep ? formatCep(String(res.address.cep)) : undefined,
    latitude,
    longitude,
    cnae: cnaeCode || cnaeDesc ? { code: cnaeCode, description: cnaeDesc } : undefined,
    quickCategory: cnaeCode || cnaeDesc ? resolveCategoryFromCnae(cnaeCode, cnaeDesc) : null,
    enterpriseNiche: cnaeCode || cnaeDesc ? resolveEnterpriseNicheFromCnae(cnaeCode, cnaeDesc) : null,
  };
}

export function normalizeCepAutofillResult(res: any, rawCep: string): NormalizedCepAutofill {
  return {
    street: res?.street ? String(res.street) : undefined,
    neighborhood: res?.neighborhood ? String(res.neighborhood) : undefined,
    city: res?.city ? String(res.city) : undefined,
    state: res?.state ? String(res.state).toUpperCase().slice(0, 2) : undefined,
    cep: formatCep(rawCep.replace(/\D/g, "")),
    latitude: res?.latitude ? Number(res.latitude) : undefined,
    longitude: res?.longitude ? Number(res.longitude) : undefined,
  };
}

export interface DefaultBiolinkItem {
  id: string;
  title: string;
  url: string;
  icon: "whatsapp" | "instagram" | "globe" | "map" | "store";
  highlight?: boolean;
}

export function buildDefaultStoreBiolinks(params: {
  slug: string;
  phone?: string;
  instagram?: string;
  website?: string;
  city?: string;
  state?: string;
}): DefaultBiolinkItem[] {
  const links: DefaultBiolinkItem[] = [];
  const digits = (params.phone || "").replace(/\D/g, "");
  if (digits.length >= 10) {
    const waDigits = digits.startsWith("55") ? digits : `55${digits}`;
    links.push({
      id: "biolink-whatsapp",
      title: "Falar no WhatsApp",
      url: `https://wa.me/${waDigits}`,
      icon: "whatsapp",
      highlight: true,
    });
  }
  links.push({
    id: "biolink-app",
    title: "Ver Catálogo & Ofertas",
    url: `/app/${params.slug}`,
    icon: "store",
  });
  const cleanIg = (params.instagram || "").replace(/^@/, "").trim();
  if (cleanIg) {
    links.push({
      id: "biolink-instagram",
      title: `Instagram @${cleanIg}`,
      url: `https://instagram.com/${cleanIg}`,
      icon: "instagram",
    });
  }
  if (params.website && /^https?:\/\//i.test(params.website)) {
    links.push({
      id: "biolink-site",
      title: "Site Oficial",
      url: params.website,
      icon: "globe",
    });
  }
  if (params.city) {
    const query = [params.city, params.state].filter(Boolean).join(", ");
    links.push({
      id: "biolink-map",
      title: "Como Chegar",
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
      icon: "map",
    });
  }
  return links;
}
