import { TOKEN_HEX } from "@/lib/design-tokens";
import {
  mapVerticalPresetToBaseTemplate,
  type BrandedAppPresetKey,
} from "@/lib/branded-app-defaults";
import { resolveSubsystemBySlug } from "@/lib/vertical-subsystems";
import type { BrandedAppTemplateId } from "@/types/branded-app";

export interface OnboardingBrandHeaderInfo {
  brandName: string;
  canonicalDomain: string;
  isVerticalBrand: boolean;
  verticalId: string;
}

export interface OnboardingPresetPalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
  headingFont: string;
  bodyFont: string;
}

export interface OnboardingNicheCopy {
  taglinePlaceholder: string;
  brandVoiceDefault: string;
  bioPlaceholder: string;
  offerPlaceholder: string;
  fallbackTradeName: string;
  fallbackCorporateName: string;
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCtaLabel: string;
}

const VERTICAL_TO_QUICK_CATEGORY: Record<string, string> = {
  turis: "turismo",
  wider: "gastronomia",
  tableway: "gastronomia",
  wowbook: "salao",
  eventio: "events",
  passhub: "events",
  juris: "advocacia",
  lexcloud: "advocacia",
  autocenter: "oficina",
  varejo: "comercio",
  imobiliaria: "servicos",
  talentlink: "servicos",
  signflow: "servicos",
  omnipage: "servicos",
  talk: "servicos",
  pro: "comercio",
  studio: "servicos",
  copilot: "servicos",
};

const NICHE_TO_QUICK_CATEGORY: Record<string, string> = {
  tourism: "turismo",
  turismo: "turismo",
  hoteis: "hospedagem",
  hospedagem: "hospedagem",
  gastronomy: "gastronomia",
  gastronomia: "gastronomia",
  delivery: "gastronomia",
  food: "gastronomia",
  market_perishables: "comercio",
  pharmacy: "comercio",
  events: "events",
  beauty_salon: "salao",
  salao: "salao",
  barbershop: "barbearia",
  barbearia: "barbearia",
  aesthetics_clinic: "clinica",
  healthcare: "clinica",
  dental: "clinica",
  psychology: "clinica",
  vet_petshop: "clinica",
  clinica: "clinica",
  automotive: "oficina",
  oficina: "oficina",
  accounting: "contabilidade",
  contabilidade: "contabilidade",
  law_firm: "advocacia",
  advocacia: "advocacia",
  retail: "comercio",
  comercio: "comercio",
  rental_events: "equipamentos",
  equipamentos: "equipamentos",
  real_estate: "servicos",
  services: "servicos",
  servicos: "servicos",
  education: "servicos",
  organizations: "servicos",
};

export function resolveInitialQuickCategory(
  vertical?: string | null,
  segment?: string | null,
  validCategoryIds?: readonly string[],
): string {
  const cleanVertical = String(vertical || "").trim().toLowerCase();
  if (cleanVertical && VERTICAL_TO_QUICK_CATEGORY[cleanVertical]) {
    return VERTICAL_TO_QUICK_CATEGORY[cleanVertical];
  }
  const cleanSegment = String(segment || "").trim().toLowerCase();
  if (cleanSegment) {
    if (NICHE_TO_QUICK_CATEGORY[cleanSegment]) {
      return NICHE_TO_QUICK_CATEGORY[cleanSegment];
    }
    if (validCategoryIds?.includes(cleanSegment)) {
      return cleanSegment;
    }
  }
  return "servicos";
}

export function resolveDefaultTemplateForCategory(catId?: string | null): BrandedAppTemplateId {
  const clean = String(catId || "").trim().toLowerCase();
  if (
    clean === "turismo" ||
    clean === "tourism" ||
    clean === "hoteis" ||
    clean === "hospedagem"
  ) {
    return "tourism_cvc";
  }
  if (
    clean === "gastronomia" ||
    clean === "gastronomy" ||
    clean === "delivery" ||
    clean === "food" ||
    clean === "mercado" ||
    clean === "market_perishables"
  ) {
    return "delivery_ifood";
  }
  if (clean === "events" || clean === "eventos") {
    return "events_sympla";
  }
  if (
    clean === "salao" ||
    clean === "beauty_salon" ||
    clean === "barbearia" ||
    clean === "barbershop" ||
    clean === "clinica" ||
    clean === "aesthetics_clinic" ||
    clean === "healthcare" ||
    clean === "dental" ||
    clean === "psychology" ||
    clean === "vet_petshop" ||
    clean === "servicos" ||
    clean === "services" ||
    clean === "oficina" ||
    clean === "automotive" ||
    clean === "contabilidade" ||
    clean === "accounting" ||
    clean === "advocacia" ||
    clean === "law_firm"
  ) {
    return "services_agenda";
  }
  if (clean === "comercio" || clean === "retail" || clean === "pharmacy") {
    return "ecommerce_retail";
  }
  if (clean === "noticias" || clean === "news" || clean === "jornal") {
    return "news_portal";
  }
  if (clean === "revista" || clean === "magazine") {
    return "digital_magazine";
  }
  return "standard_catalog";
}

/**
 * Resolve o preset vertical canônico compartilhado entre Onboarding, Live Preview e Backend (BFF).
 */
export function resolveVerticalPresetForOnboarding(input: {
  vertical?: string | null;
  category?: string | null;
  niche?: string | null;
  templateId?: BrandedAppTemplateId | null;
}): BrandedAppPresetKey {
  const vertical = String(input.vertical || "").trim().toLowerCase();
  const category = String(input.category || "").trim().toLowerCase();
  const niche = String(input.niche || "").trim().toLowerCase();
  const templateId = input.templateId || null;

  // Se o usuário trocou explicitamente para um template base incompatível com o preset da vertical, respeitar a escolha
  if (templateId && templateId !== "services_agenda" && templateId !== "standard_catalog") {
    return templateId;
  }

  const hay = `${vertical} ${category} ${niche}`;

  if (
    (!templateId || templateId === "services_agenda") &&
    /wowbook|salao|beauty_salon|beauty|barbear|barbershop|estetic|aesthetics_clinic|cabelo|manicure|sobrancelha|spa/.test(
      hay,
    )
  ) {
    return "wowbook_salons";
  }

  if (
    (!templateId || templateId === "services_agenda") &&
    /autocenter|oficina|automotive|mecanica|veiculo|estetica_auto/.test(hay)
  ) {
    return "auto_workshop";
  }

  if (
    (!templateId || templateId === "standard_catalog") &&
    /imobiliaria|real_estate|imoveis|corretor/.test(hay)
  ) {
    return "real_estate";
  }

  if (templateId) {
    return templateId;
  }

  return resolveDefaultTemplateForCategory(category || niche || vertical);
}

export function getOnboardingPresetPalette(presetKey: BrandedAppPresetKey): OnboardingPresetPalette {
  switch (presetKey) {
    case "wowbook_salons":
      return {
        primary: TOKEN_HEX.green700,
        secondary: TOKEN_HEX.green100,
        accent: TOKEN_HEX.amber600,
        background: TOKEN_HEX.white,
        text: TOKEN_HEX.neutral900,
        headingFont: "Plus Jakarta Sans",
        bodyFont: "DM Sans",
      };
    case "tourism_cvc":
      return {
        primary: TOKEN_HEX.blue700,
        secondary: TOKEN_HEX.blue100,
        accent: TOKEN_HEX.amber600,
        background: TOKEN_HEX.white,
        text: TOKEN_HEX.neutral950,
        headingFont: "Plus Jakarta Sans",
        bodyFont: "Inter",
      };
    case "delivery_ifood":
      return {
        primary: TOKEN_HEX.red600,
        secondary: TOKEN_HEX.red100,
        accent: TOKEN_HEX.amber600,
        background: TOKEN_HEX.white,
        text: TOKEN_HEX.neutral950,
        headingFont: "Outfit",
        bodyFont: "Plus Jakarta Sans",
      };
    case "events_sympla":
      return {
        primary: TOKEN_HEX.accentDefault,
        secondary: TOKEN_HEX.blue100,
        accent: TOKEN_HEX.amber500,
        background: TOKEN_HEX.white,
        text: TOKEN_HEX.neutral950,
        headingFont: "Montserrat",
        bodyFont: "Inter",
      };
    case "auto_workshop":
      return {
        primary: TOKEN_HEX.amber600,
        secondary: TOKEN_HEX.amber100,
        accent: TOKEN_HEX.neutral800,
        background: TOKEN_HEX.neutral50,
        text: TOKEN_HEX.neutral950,
        headingFont: "Montserrat",
        bodyFont: "Inter",
      };
    case "real_estate":
      return {
        primary: TOKEN_HEX.green700,
        secondary: TOKEN_HEX.green100,
        accent: TOKEN_HEX.blue700,
        background: TOKEN_HEX.neutral50,
        text: TOKEN_HEX.neutral900,
        headingFont: "Playfair Display",
        bodyFont: "Inter",
      };
    case "ecommerce_retail":
      return {
        primary: TOKEN_HEX.accentDefault,
        secondary: TOKEN_HEX.neutral100,
        accent: TOKEN_HEX.blue600,
        background: TOKEN_HEX.white,
        text: TOKEN_HEX.neutral900,
        headingFont: "Inter",
        bodyFont: "Inter",
      };
    case "news_portal":
      return {
        primary: TOKEN_HEX.blue700,
        secondary: TOKEN_HEX.neutral100,
        accent: TOKEN_HEX.red600,
        background: TOKEN_HEX.white,
        text: TOKEN_HEX.neutral900,
        headingFont: "Playfair Display",
        bodyFont: "Inter",
      };
    case "digital_magazine":
      return {
        primary: TOKEN_HEX.amber700,
        secondary: TOKEN_HEX.amber100,
        accent: TOKEN_HEX.neutral800,
        background: TOKEN_HEX.neutral50,
        text: TOKEN_HEX.neutral900,
        headingFont: "Playfair Display",
        bodyFont: "DM Sans",
      };
    case "services_agenda":
      return {
        primary: TOKEN_HEX.green700,
        secondary: TOKEN_HEX.green100,
        accent: TOKEN_HEX.blue600,
        background: TOKEN_HEX.white,
        text: TOKEN_HEX.neutral900,
        headingFont: "Plus Jakarta Sans",
        bodyFont: "DM Sans",
      };
    case "standard_catalog":
    default:
      return {
        primary: TOKEN_HEX.blue600,
        secondary: TOKEN_HEX.blue100,
        accent: TOKEN_HEX.neutral800,
        background: TOKEN_HEX.white,
        text: TOKEN_HEX.neutral900,
        headingFont: "Inter",
        bodyFont: "Inter",
      };
  }
}

export function getOnboardingNicheCopy(
  presetKey: BrandedAppPresetKey,
  categoryOrNiche?: string | null,
): OnboardingNicheCopy {
  const baseTemplate = mapVerticalPresetToBaseTemplate(presetKey);
  const cat = String(categoryOrNiche || "").trim().toLowerCase();

  if (presetKey === "wowbook_salons") {
    return {
      taglinePlaceholder: "Ex: Realce sua beleza com horários sob medida",
      brandVoiceDefault: "Acolhedor, sofisticado e próximo",
      bioPlaceholder: "Descreva especialidades, equipe, combos e horários de atendimento...",
      offerPlaceholder: "Ex: Corte feminino, escova, manicure ou pacote noiva",
      fallbackTradeName: "Ex: Studio Bella Beleza",
      fallbackCorporateName: "Ex: Studio Bella Cabelo e Estética Ltda",
      heroBadge: "Agendamento Online",
      heroTitle: "Agende seu Horário com Praticidade",
      heroSubtitle: "Escolha seu serviço, profissional preferido e horário direto pelo aplicativo.",
      heroCtaLabel: "Agendar Horário",
    };
  }

  if (presetKey === "auto_workshop") {
    return {
      taglinePlaceholder: "Ex: Revisão completa e confiança em cada quilômetro",
      brandVoiceDefault: "Técnico, transparente e ágil",
      bioPlaceholder: "Informe serviços mecânicos, estética automotiva, marcas atendidas e garantias...",
      offerPlaceholder: "Ex: Revisão 10 mil km, alinhamento ou troca de óleo",
      fallbackTradeName: "Ex: Auto Center Confiança",
      fallbackCorporateName: "Ex: Auto Center Confiança Serviços Automotivos Ltda",
      heroBadge: "Serviço Automotivo",
      heroTitle: "Manutenção e Orçamento Transparente",
      heroSubtitle: "Solicite revisão, acompanhe ordens de serviço e reserve seu horário online.",
      heroCtaLabel: "Solicitar Orçamento",
    };
  }

  if (presetKey === "real_estate") {
    return {
      taglinePlaceholder: "Ex: O imóvel certo para o seu próximo capítulo",
      brandVoiceDefault: "Consultivo, seguro e transparente",
      bioPlaceholder: "Apresente regiões de atuação, tipos de imóveis, compra, venda e locação...",
      offerPlaceholder: "Ex: Apartamento 2 dormitórios no Centro",
      fallbackTradeName: "Ex: Horizonte Imóveis",
      fallbackCorporateName: "Ex: Horizonte Negócios Imobiliários Ltda",
      heroBadge: "Imóveis & Visitas",
      heroTitle: "Encontre Seu Próximo Imóvel",
      heroSubtitle: "Explore lançamentos, imóveis selecionados e agende visita com um corretor.",
      heroCtaLabel: "Ver Imóveis",
    };
  }

  if (baseTemplate === "tourism_cvc") {
    return {
      taglinePlaceholder: "Ex: Experiências que conectam você ao mundo",
      brandVoiceDefault: "Consultivo, claro e confiável",
      bioPlaceholder: "Descreva destinos, pacotes, cruzeiros e horários de atendimento...",
      offerPlaceholder: "Ex: Pacote Gramado 4 noites ou Excursão litoral",
      fallbackTradeName: "Ex: Destinos & Cia Turismo",
      fallbackCorporateName: "Ex: Destinos & Cia Viagens e Turismo Ltda",
      heroBadge: "Atendimento Direto",
      heroTitle: "Sua Próxima Viagem Começa Aqui",
      heroSubtitle: "Pacotes nacionais e internacionais, cruzeiros e atendimento consultivo direto no app.",
      heroCtaLabel: "Solicitar Cotação",
    };
  }

  if (baseTemplate === "delivery_ifood") {
    return {
      taglinePlaceholder: "Ex: Sabor fresco entregue rápido na sua porta",
      brandVoiceDefault: "Acolhedor, ágil e convidativo",
      bioPlaceholder: "Descreva especialidades da casa, horário de entrega, retirada e área atendida...",
      offerPlaceholder: "Ex: Combo artesanal, pizza grande ou prato executivo",
      fallbackTradeName: "Ex: Sabor da Casa Gourmet",
      fallbackCorporateName: "Ex: Sabor da Casa Alimentos Ltda",
      heroBadge: "Cardápio Digital",
      heroTitle: "Peça Direto pelo App",
      heroSubtitle: "Entrega rápida, combos especiais e retirada no balcão disponíveis hoje.",
      heroCtaLabel: "Ver Cardápio",
    };
  }

  if (baseTemplate === "events_sympla") {
    return {
      taglinePlaceholder: "Ex: Os melhores eventos e experiências da região",
      brandVoiceDefault: "Vibrante, claro e direto",
      bioPlaceholder: "Descreva tipos de eventos, ingressos, lotes, locais e políticas de acesso...",
      offerPlaceholder: "Ex: Ingresso Pista 1º Lote ou Camarote VIP",
      fallbackTradeName: "Ex: Arena Live Eventos",
      fallbackCorporateName: "Ex: Arena Live Produções e Eventos Ltda",
      heroBadge: "Ingressos Oficiais",
      heroTitle: "Garanta Seu Ingresso Online",
      heroSubtitle: "Confira a programação completa, lotes ativos e check-in rápido por QR Code.",
      heroCtaLabel: "Ver Eventos",
    };
  }

  if (baseTemplate === "services_agenda") {
    const isLegalOrAccounting = /advoc|law_firm|contab|accounting/.test(cat);
    return {
      taglinePlaceholder: isLegalOrAccounting
        ? "Ex: Clareza e segurança nas decisões da sua empresa"
        : "Ex: Atendimento especializado no horário ideal para você",
      brandVoiceDefault: isLegalOrAccounting
        ? "Técnico, ético e acessível"
        : "Acolhedor, profissional e claro",
      bioPlaceholder: "Descreva especialidades, diferenciais, certificações e horários de atendimento...",
      offerPlaceholder: isLegalOrAccounting
        ? "Ex: Consultoria tributária ou revisão contratual"
        : "Ex: Consulta inicial, avaliação ou sessão avulsa",
      fallbackTradeName: isLegalOrAccounting ? "Ex: Almeida & Associados" : "Ex: Clínica Bem Estar",
      fallbackCorporateName: isLegalOrAccounting
        ? "Ex: Almeida & Associados Consultoria Ltda"
        : "Ex: Clínica Bem Estar Serviços Ltda",
      heroBadge: "Agendamento Online",
      heroTitle: isLegalOrAccounting
        ? "Atendimento Especializado Sob Medida"
        : "Reserve Seu Atendimento Online",
      heroSubtitle: "Escolha o serviço desejado, consulte horários e fale direto com a equipe.",
      heroCtaLabel: "Agendar Horário",
    };
  }

  if (baseTemplate === "news_portal" || baseTemplate === "digital_magazine") {
    return {
      taglinePlaceholder: "Ex: Informação independente e histórias da nossa região",
      brandVoiceDefault: "Editorial, objetivo e confiável",
      bioPlaceholder: "Descreva linha editorial, cobertura regional e canais de contato da redação...",
      offerPlaceholder: "Ex: Assinatura mensal ou anúncio editorial",
      fallbackTradeName: "Ex: Jornal Regional",
      fallbackCorporateName: "Ex: Editora Jornal Regional Ltda",
      heroBadge: baseTemplate === "digital_magazine" ? "Revista Digital" : "Portal Oficial",
      heroTitle: "Edições e Notícias em Destaque",
      heroSubtitle: "Acompanhe reportagens, edições mensais e conteúdo exclusivo direto no app.",
      heroCtaLabel: "Ler Agora",
    };
  }

  return {
    taglinePlaceholder: "Ex: Qualidade e praticidade para o seu dia a dia",
    brandVoiceDefault: "Claro, objetivo e prestativo",
    bioPlaceholder: "Descreva produtos, diferenciais, entrega e horários de atendimento...",
    offerPlaceholder: "Ex: Produto destaque ou serviço principal",
    fallbackTradeName: "Ex: Loja Modelo",
    fallbackCorporateName: "Ex: Loja Modelo Comércio Ltda",
    heroBadge: "Catálogo Oficial",
    heroTitle: "Destaques e Ofertas Direto no App",
    heroSubtitle: "Confira produtos selecionados, condições exclusivas e atendimento rápido.",
    heroCtaLabel: "Explorar Catálogo",
  };
}

export function resolveOnboardingBrandHeader(
  verticalSlug?: string | null,
): OnboardingBrandHeaderInfo {
  const clean = String(verticalSlug || "").trim().toLowerCase();
  const sub = clean ? resolveSubsystemBySlug(clean) : null;
  if (sub && sub.id !== "waesy") {
    return {
      brandName: sub.shortName || sub.name,
      canonicalDomain: sub.canonicalDomain,
      isVerticalBrand: true,
      verticalId: sub.id,
    };
  }
  return {
    brandName: "Waesy",
    canonicalDomain: "waesy.com.br",
    isVerticalBrand: false,
    verticalId: "waesy",
  };
}

export function resolveVerticalPresetForNicheString(
  nicheOrCategory?: string | null,
  baseTemplateId?: BrandedAppTemplateId | null,
): BrandedAppPresetKey {
  return resolveVerticalPresetForOnboarding({
    vertical: nicheOrCategory,
    category: nicheOrCategory,
    niche: nicheOrCategory,
    templateId: baseTemplateId,
  });
}
