/**
 * multi-brand-engine.ts — Motor Canônico de Ecossistema Multi-Marca, Verticais & Desacoplamento de Marketplace
 *
 * Princípio Fundamental:
 * Single Core Engine (Núcleo Único), Multi-Brand Experience (Múltiplas Marcas Soberanas).
 * Qualquer evolução em RH, DP, GED, Financeiro, Caixa, Contratos, CRM, BOM e IA propaga-se
 * instantaneamente para todas as verticais sem duplicação de código.
 *
 * Especificação: docs/specs/SPEC-MULTI-BRAND-VERTICAL-ECOSYSTEM.md
 */

import type { NicheId, NicheModuleKey, NicheEntityNomenclature } from "./niches/niche-manifest";
import { isStorePlanExempt } from "./architecture/module-plan-governance";
import { evaluateStoreSubscriptionAccess } from "./billing/subscription-lifecycle";

export type CanonicalBrandVerticalId =
  | "waesy"
  | "wowbook"
  | "wider"
  | "turis"
  | "eventio"
  | "juris"
  | "talentlink"
  | "omnipage"
  | "signflow"
  | "waesy_news"
  | "waesy_copilot"
  | "waesy_studio";

export type BrandVerticalId =
  | CanonicalBrandVerticalId
  | "tableway"
  | "passhub"
  | "lexcloud";

export type SubscriptionTierId =
  | "free"
  | "basic"
  | "ultra_basic"
  | "starter"
  | "pro"
  | "enterprise"
  | "master_full";

export interface BrandEntityNomenclature {
  itemSingular: string;
  itemPlural: string;
  orderSingular: string;
  orderPlural: string;
  customerSingular: string;
  customerPlural: string;
  leadSingular?: string;
  leadPlural?: string;
  quoteSingular?: string;
  quotePlural?: string;
  proposalSingular?: string;
  proposalPlural?: string;
  resourceSingular?: string;
  resourcePlural?: string;
  catalogLabel?: string;
  newItemLabel?: string;
  primaryMetricLabel?: string;
  secondaryMetricLabel?: string;
}

export interface BrandVerticalConfig {
  id: BrandVerticalId;
  brandName: string;
  shortName: string;
  tagline: string;
  primaryDomain: string;
  hostPatterns: string[];
  primaryNiche: NicheId;
  targetSegments: string[];
  defaultModules: NicheModuleKey[];
  nomenclature: BrandEntityNomenclature;
  referenceBenchmarks: string[];
  isStandaloneSaas: boolean;
  defaultPublishToMarketplace: boolean;
}

export interface SubscriptionTierConfig {
  id: SubscriptionTierId;
  name: string;
  tagline: string;
  badgeLabel: string;
  includedModules: string[];
  allowsAllModules?: boolean;
}

export interface StoreEntitlementInput {
  subscription_tier?: string | null;
  brand_origin?: string | null;
  enabled_modules?: string[] | null;
  publish_to_marketplace?: boolean | null;
  waesy_marketplace_enabled?: boolean | null;
  settings?: Record<string, any> | null;
}

export const SUBSCRIPTION_TIERS_REGISTRY: Record<SubscriptionTierId, SubscriptionTierConfig> = {
  free: {
    id: "free",
    name: "Gratuito",
    tagline: "Presença Inicial: Vitrine, App Oficial, Bio Link e operação básica para 1 usuário.",
    badgeLabel: "Grátis",
    includedModules: [
      "catalog",
      "orders",
      "reservations",
      "support",
      "marketing",
    ],
  },
  basic: {
    id: "basic",
    name: "Básico Inicial",
    tagline: "Entrada Comercial: Vitrine, pedidos e atendimento essencial por R$ 9,90/mês no anual.",
    badgeLabel: "50% OFF Anual",
    includedModules: [
      "catalog",
      "orders",
      "reservations",
      "support",
      "marketing",
    ],
  },
  ultra_basic: {
    id: "ultra_basic",
    name: "Ultra Básico",
    tagline: "Operação Ágil: Catálogo, pedidos, entregas locais e suporte integrado.",
    badgeLabel: "Custo-Benefício",
    includedModules: [
      "catalog",
      "orders",
      "reservations",
      "crm",
      "support",
      "marketing",
    ],
  },
  starter: {
    id: "starter",
    name: "Licença Padrão",
    tagline: "Operação Completa: Catálogo digital, WhatsApp Omnichannel e CRM.",
    badgeLabel: "Mais Popular",
    includedModules: [
      "catalog",
      "orders",
      "reservations",
      "crm",
      "support",
      "marketing",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "Gestão & Equipe: Controle de caixa, estoque automático, comissões e contratos.",
    badgeLabel: "Pro",
    includedModules: [
      "catalog",
      "orders",
      "kds",
      "tables",
      "reservations",
      "crm",
      "proposals",
      "quotes",
      "contracts",
      "financial",
      "tasks",
      "support",
      "inventory",
      "marketing",
      "affiliates",
      "copilot",
      "simlab",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    tagline: "Operação Completa & Automação: RH digital, BOM multi-nicho, IA autônoma e multi-filiais.",
    badgeLabel: "Enterprise",
    includedModules: [
      "catalog",
      "orders",
      "kds",
      "tables",
      "reservations",
      "crm",
      "proposals",
      "quotes",
      "boarding",
      "fleet",
      "contracts",
      "financial",
      "tasks",
      "support",
      "inventory",
      "marketing",
      "affiliates",
      "couriers",
      "simlab",
      "hr",
      "payroll",
      "ged",
      "copilot",
      "fiscal",
    ],
    allowsAllModules: true,
  },
  master_full: {
    id: "master_full",
    name: "Modo Full (Admin Master)",
    tagline: "Licença Total Cortesia: Todos os módulos liberados pelo Admin Master (R$ 0,00).",
    badgeLabel: "Cortesia Master",
    includedModules: [
      "catalog",
      "orders",
      "kds",
      "tables",
      "reservations",
      "crm",
      "proposals",
      "quotes",
      "boarding",
      "fleet",
      "contracts",
      "financial",
      "tasks",
      "support",
      "inventory",
      "marketing",
      "affiliates",
      "couriers",
      "simlab",
      "hr",
      "payroll",
      "ged",
      "copilot",
      "fiscal",
    ],
    allowsAllModules: true,
  },
};

export const BRAND_VERTICALS_REGISTRY: Record<CanonicalBrandVerticalId, BrandVerticalConfig> &
  Partial<Record<BrandVerticalId, BrandVerticalConfig>> = {
  waesy: {
    id: "waesy",
    brandName: "Waesy",
    shortName: "Waesy",
    tagline: "Marketplace Local, Classificados & Descoberta Urbana",
    primaryDomain: "waesy.com.br",
    hostPatterns: ["waesy.com.br", "www.waesy.com.br", "usewaesy.com", "usewaesy.pages.dev"],
    primaryNiche: "generic",
    targetSegments: ["Comércio Local", "Classificados", "Serviços Urbanos", "Mobilidade"],
    defaultModules: ["catalog", "orders", "crm", "financial", "marketing", "support"],
    nomenclature: {
      itemSingular: "Produto",
      itemPlural: "Produtos",
      orderSingular: "Pedido",
      orderPlural: "Pedidos",
      customerSingular: "Cliente",
      customerPlural: "Clientes",
      leadSingular: "Oportunidade",
      leadPlural: "Oportunidades",
      quoteSingular: "Orçamento",
      quotePlural: "Orçamentos",
      proposalSingular: "Proposta",
      proposalPlural: "Propostas",
      resourceSingular: "Recurso",
      resourcePlural: "Recursos",
    },
    referenceBenchmarks: ["Mercado Livre Local", "iFood", "OLX"],
    isStandaloneSaas: false,
    defaultPublishToMarketplace: true,
  },

  wowbook: {
    id: "wowbook",
    brandName: "WowBook",
    shortName: "WowBook",
    tagline: "Sistema Especializado para Barbearias, Salões, Estética & Consultórios",
    primaryDomain: "wowbook.com.br",
    hostPatterns: ["wowbook.com.br", "wowbook.", "app.wowbook"],
    primaryNiche: "healthcare",
    targetSegments: ["Barbearias", "Salões de Beleza", "Spas", "Clínicas de Estética", "Consultórios", "Terapeutas"],
    defaultModules: ["reservations", "catalog", "crm", "financial", "contracts", "inventory", "marketing", "tasks"],
    nomenclature: {
      itemSingular: "Procedimento",
      itemPlural: "Procedimentos & Serviços",
      orderSingular: "Atendimento",
      orderPlural: "Atendimentos",
      customerSingular: "Paciente / Cliente",
      customerPlural: "Pacientes & Clientes",
      leadSingular: "Interessado",
      leadPlural: "Interessados",
      quoteSingular: "Avaliação",
      quotePlural: "Avaliações",
      proposalSingular: "Plano de Tratamento",
      proposalPlural: "Planos de Tratamento",
      resourceSingular: "Profissional / Sala",
      resourcePlural: "Profissionais & Salas",
    },
    referenceBenchmarks: ["Belasis", "Trinks", "Avec", "Doctoralia"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: false,
  },

  wider: {
    id: "wider",
    brandName: "Wider",
    shortName: "Wider",
    tagline: "Gestão Gastronômica, Cardápio QR, KDS de Cozinha, Mesas & Delivery",
    primaryDomain: "wider.waesy.com.br",
    hostPatterns: [
      "wider.waesy.com.br",
      "wider.com.br",
      "wider.",
      "app.wider",
      "tableway.waesy.com.br",
      "tableway.com.br",
      "tableway.",
      "app.tableway",
    ],
    primaryNiche: "gastronomy",
    targetSegments: ["Restaurantes", "Pizzarias", "Hamburguerias", "Bares", "Cafeterias", "Dark Kitchens"],
    defaultModules: ["catalog", "orders", "kds", "tables", "inventory", "couriers", "financial", "crm", "marketing"],
    nomenclature: {
      itemSingular: "Prato / Item",
      itemPlural: "Cardápio & Bebidas",
      orderSingular: "Pedido / Comanda",
      orderPlural: "Pedidos & Comandas",
      customerSingular: "Cliente",
      customerPlural: "Clientes",
      leadSingular: "Reserva de Mesa",
      leadPlural: "Reservas de Mesa",
      quoteSingular: "Evento Gastronômico",
      quotePlural: "Eventos Gastronômicos",
      proposalSingular: "Menu Fechado",
      proposalPlural: "Menus Fechados",
      resourceSingular: "Mesa",
      resourcePlural: "Mesas & Ambientes",
    },
    referenceBenchmarks: ["iFood Gestor", "Saipos", "Totvs Chef", "Anota AI"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: false,
  },

  turis: {
    id: "turis",
    brandName: "Turis",
    shortName: "Turis",
    tagline: "Sistema Operacional para Agências de Viagens, Operadoras & Receptivo",
    primaryDomain: "turis.waesy.com.br",
    hostPatterns: ["turis.waesy.com.br", "turis.com.br", "turis.", "app.turis"],
    primaryNiche: "tourism",
    targetSegments: ["Agências de Viagens", "Operadoras de Turismo", "Turismo Receptivo", "Fretamento", "Excursões"],
    defaultModules: ["quotes", "proposals", "boarding", "fleet", "catalog", "orders", "contracts", "crm", "financial", "affiliates"],
    nomenclature: {
      itemSingular: "Roteiro / Pacote",
      itemPlural: "Roteiros & Pacotes",
      orderSingular: "Reserva de Viagem",
      orderPlural: "Reservas & Vouchers",
      customerSingular: "Passageiro / Viajante",
      customerPlural: "Passageiros",
      leadSingular: "Cotação de Viagem",
      leadPlural: "Funil de Cotações",
      quoteSingular: "Cotação",
      quotePlural: "Cotações",
      proposalSingular: "Proposta Visual",
      proposalPlural: "Propostas Visuais",
      resourceSingular: "Veículo / Poltrona",
      resourcePlural: "Frota & Embarques",
    },
    referenceBenchmarks: ["InfoTravel", "Monde", "Reserve"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: false,
  },

  eventio: {
    id: "eventio",
    brandName: "Eventio",
    shortName: "Eventio",
    tagline: "Plataforma de Eventos, Lotes de Ingressos, Check-in QR & Promoters",
    primaryDomain: "eventio.waesy.com.br",
    hostPatterns: [
      "eventio.waesy.com.br",
      "eventio.com.br",
      "eventio.",
      "app.eventio",
      "passhub.waesy.com.br",
      "passhub.com.br",
      "passhub.",
      "app.passhub",
    ],
    primaryNiche: "events",
    targetSegments: ["Produtoras de Shows", "Teatros", "Conferências", "Feiras", "Casas Noturnas"],
    defaultModules: ["catalog", "orders", "affiliates", "financial", "crm", "marketing", "contracts"],
    nomenclature: {
      itemSingular: "Evento / Lote",
      itemPlural: "Eventos & Ingressos",
      orderSingular: "Ingresso Emitido",
      orderPlural: "Ingressos & Bilheteria",
      customerSingular: "Participante",
      customerPlural: "Participantes",
      leadSingular: "Interessado VIP",
      leadPlural: "Lista VIP",
      quoteSingular: "Cota de Patrocínio",
      quotePlural: "Cotas de Patrocínio",
      proposalSingular: "Proposta de Evento",
      proposalPlural: "Propostas de Eventos",
      resourceSingular: "Setor / Camarote",
      resourcePlural: "Setores & Portaria",
    },
    referenceBenchmarks: ["Sympla", "Eventbrite", "Ingresse"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: false,
  },

  juris: {
    id: "juris",
    brandName: "Juris",
    shortName: "Juris",
    tagline: "Gestão Jurídica, Dossiê GED, Prazos Processuais & Assinatura Biométrica",
    primaryDomain: "juris.waesy.com.br",
    hostPatterns: [
      "juris.waesy.com.br",
      "juris.com.br",
      "juris.",
      "app.juris",
      "lexcloud.waesy.com.br",
      "lexcloud.com.br",
      "lexcloud.",
      "app.lexcloud",
    ],
    primaryNiche: "services",
    targetSegments: ["Escritórios de Advocacia", "Departamentos Jurídicos", "Compliance", "Auditorias"],
    defaultModules: ["contracts", "crm", "tasks", "financial", "proposals", "reservations", "support"],
    nomenclature: {
      itemSingular: "Serviço Jurídico",
      itemPlural: "Honorários & Áreas",
      orderSingular: "Processo / Caso",
      orderPlural: "Processos & Casos",
      customerSingular: "Constituinte / Cliente",
      customerPlural: "Clientes & Partes",
      leadSingular: "Consulta Inicial",
      leadPlural: "Triagem Jurídica",
      quoteSingular: "Estimativa de Honorários",
      quotePlural: "Estimativas de Honorários",
      proposalSingular: "Contrato de Honorários",
      proposalPlural: "Contratos de Honorários",
      resourceSingular: "Advogado / Diligência",
      resourcePlural: "Prazos & Diligências",
    },
    referenceBenchmarks: ["Astrea", "ProJuris", "LegalOne"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: false,
  },

  talentlink: {
    id: "talentlink",
    brandName: "TalentLink",
    shortName: "TalentLink",
    tagline: "Recrutamento ATS, Admissão Digital 100% Sem Papel, Ponto & Compliance CLT",
    primaryDomain: "talentlink.com.br",
    hostPatterns: ["talentlink.com.br", "talentlink.", "app.talentlink"],
    primaryNiche: "services",
    targetSegments: ["Agências de RH", "Headhunters", "Departamento Pessoal", "Empresas Empregadoras"],
    defaultModules: ["crm", "contracts", "tasks", "financial", "support"],
    nomenclature: {
      itemSingular: "Vaga Aberta",
      itemPlural: "Vagas & Posições",
      orderSingular: "Processo Admissional",
      orderPlural: "Admissões Digitais",
      customerSingular: "Candidato / Colaborador",
      customerPlural: "Talentos & Colaboradores",
      leadSingular: "Currículo Recebido",
      leadPlural: "Banco de Talentos",
      quoteSingular: "Proposta Salarial",
      quotePlural: "Propostas Salariais",
      proposalSingular: "Carta Oferta",
      proposalPlural: "Cartas Oferta",
      resourceSingular: "Recrutador",
      resourcePlural: "Equipe de RH",
    },
    referenceBenchmarks: ["Gupy", "Sólides", "Kenoby"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: false,
  },

  omnipage: {
    id: "omnipage",
    brandName: "OmniPage",
    shortName: "OmniPage",
    tagline: "Construtor Visual de Sites, Landing Pages de Alta Conversão & BioLinks",
    primaryDomain: "omnipage.com.br",
    hostPatterns: ["omnipage.com.br", "omnipage.", "app.omnipage"],
    primaryNiche: "creator",
    targetSegments: ["Profissionais Liberais", "Criadores Digitais", "Infoprodutores", "Negócios Locais"],
    defaultModules: ["marketing", "catalog", "crm", "affiliates", "financial"],
    nomenclature: {
      itemSingular: "Página / Oferta",
      itemPlural: "Páginas & BioLinks",
      orderSingular: "Conversão",
      orderPlural: "Conversões & Vendas",
      customerSingular: "Visitante / Lead",
      customerPlural: "Audiência & Leads",
      leadSingular: "Lead Capturado",
      leadPlural: "Leads Capturados",
      quoteSingular: "Briefing",
      quotePlural: "Briefings",
      proposalSingular: "Mídia Kit",
      proposalPlural: "Mídia Kits",
      resourceSingular: "Template",
      resourcePlural: "Templates",
    },
    referenceBenchmarks: ["Linktree", "Wix Studio", "Framer"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: false,
  },

  signflow: {
    id: "signflow",
    brandName: "SignFlow",
    shortName: "SignFlow",
    tagline: "Assinatura Eletrônica Biométrica, Gestão de Contratos & Dossiê ICP-Brasil",
    primaryDomain: "signflow.com.br",
    hostPatterns: ["signflow.com.br", "signflow.", "app.signflow"],
    primaryNiche: "services",
    targetSegments: ["Imobiliárias", "Contabilidades", "Financeiras", "Empresas em Geral"],
    defaultModules: ["contracts", "crm", "financial", "tasks"],
    nomenclature: {
      itemSingular: "Minuta / Modelo",
      itemPlural: "Modelos de Documento",
      orderSingular: "Envelope de Assinatura",
      orderPlural: "Documentos & Vias",
      customerSingular: "Signatário",
      customerPlural: "Signatários",
      leadSingular: "Solicitação de Assinatura",
      leadPlural: "Fila de Assinaturas",
      quoteSingular: "Validação",
      quotePlural: "Validações",
      proposalSingular: "Instrumento Particular",
      proposalPlural: "Instrumentos Particulares",
      resourceSingular: "Certificado",
      resourcePlural: "Cofre de Certificados",
    },
    referenceBenchmarks: ["DocuSign", "Clicksign", "ZapSign"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: false,
  },

  waesy_news: {
    id: "waesy_news",
    brandName: "Waesy News 360",
    shortName: "News 360",
    tagline: "CMS Editorial para Portais de Notícias, Colunistas & Ad Server Regional",
    primaryDomain: "noticias.waesy.com.br",
    hostPatterns: ["noticias.waesy.com.br", "news.waesy.com.br", "waesynews.com.br", "portal."],
    primaryNiche: "creator",
    targetSegments: ["Jornais Locais", "Portais de Notícias", "Rádios", "Mídia Independente"],
    defaultModules: ["marketing", "crm", "financial", "affiliates", "tasks"],
    nomenclature: {
      itemSingular: "Matéria / Artigo",
      itemPlural: "Matérias & Edições",
      orderSingular: "Inserção Publicitária",
      orderPlural: "Campanhas & Patrocínios",
      customerSingular: "Leitor / Assinante",
      customerPlural: "Leitores & Anunciantes",
      leadSingular: "Pauta / Denúncia",
      leadPlural: "Redação & Pautas",
      quoteSingular: "Proposta Comercial",
      quotePlural: "Propostas de Mídia",
      proposalSingular: "Plano de Patrocínio",
      proposalPlural: "Planos de Patrocínio",
      resourceSingular: "Jornalista / Colunista",
      resourcePlural: "Equipe Editorial",
    },
    referenceBenchmarks: ["WordPress VIP", "Ghost", "Substack"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: true,
  },

  waesy_copilot: {
    id: "waesy_copilot",
    brandName: "Waesy Copilot",
    shortName: "Copilot",
    tagline: "Orquestrador Multi-Agente, Computador Cloud & Automação Executiva",
    primaryDomain: "copilot.waesy.com.br",
    hostPatterns: ["copilot.waesy.com.br", "ai.waesy.com.br", "manus.waesy"],
    primaryNiche: "generic",
    targetSegments: ["Executivos", "Analistas", "Equipes de Operações", "Pesquisa de Mercado"],
    defaultModules: ["tasks", "crm", "simlab", "marketing", "financial"],
    nomenclature: {
      itemSingular: "Habilidade / Skill",
      itemPlural: "Habilidades & Conectores",
      orderSingular: "Missão Autônoma",
      orderPlural: "Missões & Execuções",
      customerSingular: "Operador",
      customerPlural: "Operadores",
      leadSingular: "Alvo Minerado",
      leadPlural: "Base Minerada",
      quoteSingular: "Simulação",
      quotePlural: "Simulações",
      proposalSingular: "Artefato Produzido",
      proposalPlural: "Artefatos Produzidos",
      resourceSingular: "Agente Cloud",
      resourcePlural: "Cluster de Agentes",
    },
    referenceBenchmarks: ["Manus.im", "Devin", "Perplexity Pro"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: false,
  },

  waesy_studio: {
    id: "waesy_studio",
    brandName: "Waesy Studio Business",
    shortName: "Studio Business",
    tagline: "ERP Multi-Nicho All-in-One para Operações Híbridas, Redes & Franquias",
    primaryDomain: "studio.waesy.com.br",
    hostPatterns: ["studio.waesy.com.br", "pro.waesy.com.br", "painel.waesy.com.br", "erp.waesy.com.br"],
    primaryNiche: "generic",
    targetSegments: ["Operações Híbridas", "Redes de Lojas", "Franquias", "Distribuidoras", "Indústrias Locais"],
    defaultModules: [
      "catalog",
      "orders",
      "kds",
      "tables",
      "reservations",
      "crm",
      "proposals",
      "quotes",
      "boarding",
      "fleet",
      "contracts",
      "financial",
      "tasks",
      "support",
      "inventory",
      "marketing",
      "affiliates",
      "couriers",
      "simlab",
    ],
    nomenclature: {
      itemSingular: "Item / Serviço",
      itemPlural: "Catálogo & Estoque",
      orderSingular: "Pedido / OS",
      orderPlural: "Pedidos & Operações",
      customerSingular: "Cliente / Parceiro",
      customerPlural: "Carteira de Clientes",
      leadSingular: "Lead Comercial",
      leadPlural: "Pipeline CRM",
      quoteSingular: "Cotação",
      quotePlural: "Cotações",
      proposalSingular: "Proposta Comercial",
      proposalPlural: "Propostas Comerciais",
      resourceSingular: "Unidade / Recurso",
      resourcePlural: "Unidades & Recursos",
    },
    referenceBenchmarks: ["Odoo", "SAP Business One", "Omie"],
    isStandaloneSaas: true,
    defaultPublishToMarketplace: true,
  },
};

Object.defineProperties(BRAND_VERTICALS_REGISTRY, {
  tableway: { get: () => BRAND_VERTICALS_REGISTRY.wider, enumerable: false },
  passhub: { get: () => BRAND_VERTICALS_REGISTRY.eventio, enumerable: false },
  lexcloud: { get: () => BRAND_VERTICALS_REGISTRY.juris, enumerable: false },
});

export const LEGACY_BRAND_VERTICAL_ALIASES: Record<string, CanonicalBrandVerticalId> = {
  tableway: "wider",
  passhub: "eventio",
  lexcloud: "juris",
};

export const BRAND_VERTICAL_LIST: BrandVerticalConfig[] = Object.values(
  BRAND_VERTICALS_REGISTRY,
) as BrandVerticalConfig[];
export const SUBSCRIPTION_TIER_LIST: SubscriptionTierConfig[] = Object.values(SUBSCRIPTION_TIERS_REGISTRY);

/**
 * Resolve a configuração de marca vertical pelo ID canônico ou alias legado.
 * Cai sempre de forma segura para `waesy` se não informado ou inválido.
 */
export function getBrandVerticalById(brandId?: string | null): BrandVerticalConfig {
  if (!brandId) return BRAND_VERTICALS_REGISTRY.waesy;
  const raw = brandId.trim().toLowerCase();
  const normalized = (LEGACY_BRAND_VERTICAL_ALIASES[raw] || raw) as CanonicalBrandVerticalId;
  return BRAND_VERTICALS_REGISTRY[normalized] ?? BRAND_VERTICALS_REGISTRY.waesy;
}

/**
 * Resolve a configuração de marca vertical inspecionando o header `Host` da requisição HTTP.
 * Suporta domínios dedicados (`wider.waesy.com.br`, `eventio.waesy.com.br`, `juris.waesy.com.br`) e aliases legados.
 */
export function resolveBrandContextFromHost(host?: string | null): BrandVerticalConfig {
  if (!host || typeof host !== "string") {
    return BRAND_VERTICALS_REGISTRY.waesy;
  }

  const cleanHost = host
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
  if (!cleanHost) {
    return BRAND_VERTICALS_REGISTRY.waesy;
  }

  // Verifica primeiro as verticais especializadas antes do fallback genérico waesy
  const priorityOrder: CanonicalBrandVerticalId[] = [
    "wowbook",
    "wider",
    "turis",
    "eventio",
    "juris",
    "talentlink",
    "omnipage",
    "signflow",
    "waesy_news",
    "waesy_copilot",
    "waesy_studio",
  ];

  const isTrustedSuffix =
    cleanHost === "waesy.com.br" ||
    cleanHost.endsWith(".waesy.com.br") ||
    cleanHost === "usewaesy.com" ||
    cleanHost.endsWith(".usewaesy.com") ||
    cleanHost === "usewaesy.pages.dev" ||
    cleanHost.endsWith(".usewaesy.pages.dev") ||
    cleanHost === "localhost" ||
    cleanHost.endsWith(".localhost");

  for (const brandId of priorityOrder) {
    const config = BRAND_VERTICALS_REGISTRY[brandId];
    const matches = config.hostPatterns.some(
      (pattern) =>
        cleanHost === pattern ||
        cleanHost.endsWith(`.${pattern}`) ||
        (pattern.endsWith(".") && isTrustedSuffix && cleanHost.startsWith(pattern)),
    );
    if (matches) {
      return config;
    }
  }

  return BRAND_VERTICALS_REGISTRY.waesy;
}

export function normalizeTierId(rawTier?: string | null): SubscriptionTierId {
  const clean = String(rawTier || "free").trim().toLowerCase();
  if (clean === "free" || clean === "free_mvp") return "free";
  if (clean === "professional" || clean === "pro") return "pro";
  if (clean === "enterprise" || clean === "waesy_max") return "enterprise";
  return "starter";
}

const SKU_CAPABILITY_MODULES: Record<string, string[]> = {
  waesy_salon_beauty: ["reservations", "catalog", "orders", "crm", "financial", "contracts"],
  waesy_barbershop: ["reservations", "catalog", "orders", "crm", "financial"],
  waesy_health_clinic: ["reservations", "catalog", "orders", "crm", "financial", "copilot"],
  waesy_gastro_delivery: ["catalog", "orders", "kds", "tables", "inventory", "couriers", "crm", "financial"],
  waesy_automotive_workshop: ["catalog", "orders", "service_orders", "vehicles", "inventory", "crm", "financial"],
  waesy_tourism_pro: ["catalog", "orders", "quotes", "proposals", "boarding", "fleet", "contracts", "crm", "financial", "copilot"],
  waesy_real_estate: ["catalog", "orders", "real_estate", "contracts", "crm", "financial"],
  waesy_retail_commerce: ["catalog", "orders", "inventory", "crm", "financial"],
  waesy_legal_office: ["catalog", "legal", "contracts", "proposals", "tasks", "crm", "financial"],
  waesy_bundle_pro: ["catalog", "orders", "kds", "tables", "reservations", "crm", "proposals", "quotes", "boarding", "fleet", "contracts", "financial", "tasks", "inventory", "hr", "copilot"],
};

const GROUP_ID_TO_CANONICAL_MODULE: Record<string, string> = {
  "overview": "__core__",
  "activation": "__core__",
  "settings": "__core__",
  "master-tasks": "__core__",
  "support-desk": "__core__",
  "crm-clients": "crm",
  "master-inbox": "crm",
  "whatsapp-automations": "crm",
  "commercial": "orders",
  "commercial-sales": "orders",
  "b2b-procurement": "quotes",
  "contracts-global": "contracts",
  "marketing": "marketing",
  "vitrine-content": "marketing",
  "marketing-strategy": "marketing",
  "marketing-campaigns": "marketing",
  "marketing-studio": "marketing",
  "marketing-promotions": "marketing",
  "market-intelligence": "copilot",
  "intelligence-squads": "copilot",
  "tourism-intelligence": "copilot",
  "finance": "financial",
  "fiscal-accounting": "financial",
  "team-rh": "hr",
  "tourism-crm": "proposals",
  "tourism-commercial": "quotes",
  "tourism-contracts": "contracts",
  "tourism-operations": "proposals",
  "tourism-trips": "proposals",
  "tourism-boarding": "boarding",
  "tourism-catalog": "quotes",
  "tourism-marketing": "marketing",
  "tourism-strategy": "marketing",
  "tourism-campaigns": "marketing",
  "tourism-promotions": "marketing",
  "tourism-finance": "financial",
  "gastro-catalog": "catalog",
  "gastro-orders": "orders",
  "retail-catalog": "catalog",
  "retail-sales": "orders",
  "services-agenda": "reservations",
  "services-catalog": "catalog",
  "services-supplies": "reservations",
  "logistics-services": "reservations",
  "automotive-workshop": "service_orders",
  "vehicles": "vehicles",
  "tech-repair": "service_orders",
  "tech-catalog": "catalog",
  "accounting": "financial",
  "legal": "legal",
  "legal-catalog": "legal",
  "legal-deadlines": "legal",
  "logistics-legal": "legal",
  "real-estate": "real_estate",
  "property-inspections": "real_estate",
  "logistics-properties": "real_estate",
  "events-tickets": "catalog",
  "events-catalog": "catalog",
  "logistics-events": "orders",
  "jobs": "crm",
  "jobs-catalog": "catalog",
  "supermarket": "catalog",
  "pharmacy": "catalog",
  "wholesale": "orders",
  "rental-events": "reservations",
  "pet": "catalog",
  "news": "marketing",
  "education": "catalog",
  "logistics-local-delivery": "orders",
  "logistics-expedition": "orders",
  "logistics-supermarket": "orders",
  "logistics-operations": "orders",
  "logistics-fleet": "fleet",
  "fleet-operations": "fleet",
  "governance-audit": "contracts",
  "donations-captacao": "financial",
};

/**
 * Retorna a lista unificada de módulos permitidos para um plano (Tier) e marca vertical.
 */
export function getTierModules(tier?: string | null, brandId?: string | null): string[] {
  const normalizedTier = normalizeTierId(tier);
  const tierConfig = SUBSCRIPTION_TIERS_REGISTRY[normalizedTier] ?? SUBSCRIPTION_TIERS_REGISTRY.enterprise;
  const brandConfig = getBrandVerticalById(brandId);

  if (tierConfig.allowsAllModules) {
    return Array.from(new Set([...tierConfig.includedModules, ...brandConfig.defaultModules]));
  }

  return Array.from(new Set(tierConfig.includedModules));
}

/**
 * Verifica deterministicamente se uma loja possui permissão para acessar determinado módulo.
 * Respeita o plano contratado (`subscription_tier`), SKU vertical, módulos extras (`enabled_modules`) e retrocompatibilidade.
 */
export function canAccessModule(
  store: StoreEntitlementInput | null | undefined,
  moduleKey: string,
): boolean {
  if (!moduleKey) return true;
  if (!store) return false;

  const rawAny = store as Record<string, any>;
  if (rawAny.is_platform_root === true || isStorePlanExempt(rawAny)) {
    return true;
  }
  if (
    rawAny.is_active === false ||
    (rawAny.approval_status && rawAny.approval_status !== "approved") ||
    evaluateStoreSubscriptionAccess(rawAny).isBlocked
  ) {
    return false;
  }

  const settings = store.settings ?? {};
  const tierCandidates = [
    store.subscription_tier,
    rawAny.plan_tier,
    settings.subscription_tier,
    settings.plan_tier,
    settings.subscriptionTier,
  ]
    .map((v) => String(v || "").trim().toLowerCase())
    .filter(Boolean);
  const prioritizedRawTier =
    tierCandidates.find((t) => t === "enterprise" || t === "enterprise_pro" || t === "waesy_max" || t === "master" || t === "unlimited") ||
    tierCandidates.find((t) => t === "professional" || t === "pro" || t === "vertical_standalone") ||
    tierCandidates.find((t) => t === "starter") ||
    tierCandidates[0] ||
    "free";
  const effectiveTier = normalizeTierId(prioritizedRawTier);

  const tierConfig = SUBSCRIPTION_TIERS_REGISTRY[effectiveTier] ?? SUBSCRIPTION_TIERS_REGISTRY.free;
  if (tierConfig.allowsAllModules) {
    return true;
  }

  const normalizedKey = moduleKey.trim().toLowerCase();
  const explicitModules: string[] = Array.isArray(store.enabled_modules)
    ? store.enabled_modules
    : Array.isArray(settings.enabled_modules)
      ? settings.enabled_modules
      : [];

  if (explicitModules.some((m) => String(m).toLowerCase() === normalizedKey)) {
    return true;
  }

  // Zero-Trust: plano gratuito nunca desbloqueia módulos pagos via SKU vertical
  if (effectiveTier !== "free") {
    const skuKey = String(rawAny.vertical_sku || settings.vertical_sku || "").toLowerCase();
    const skuModules = SKU_CAPABILITY_MODULES[skuKey] || [];
    if (skuModules.includes(normalizedKey)) {
      return true;
    }
  }

  return tierConfig.includedModules.includes(normalizedKey);
}

/**
 * Avalia se um grupo de navegação do Workspace deve permanecer visível para a loja.
 * Evita ocultamento acidental de grupos estruturais (overview/ajustes) ou módulos cobertos pelo SKU vertical.
 */
export function canAccessWorkspaceGroup(
  store: StoreEntitlementInput | null | undefined,
  groupId: string,
): boolean {
  if (!store) return false;
  const rawAny = store as Record<string, any>;
  if (rawAny.is_platform_root === true || isStorePlanExempt(rawAny)) return true;
  if (
    rawAny.is_active === false ||
    (rawAny.approval_status && rawAny.approval_status !== "approved") ||
    evaluateStoreSubscriptionAccess(rawAny).isBlocked
  ) {
    return false;
  }

  const normalizedGroup = String(groupId || "").trim().toLowerCase();
  const mappedModule = GROUP_ID_TO_CANONICAL_MODULE[normalizedGroup] || normalizedGroup;
  if (mappedModule === "__core__") {
    return true;
  }
  return canAccessModule(store, mappedModule) || canAccessModule(store, normalizedGroup);
}

/**
 * Verifica se a loja optou por publicar seu perfil e catálogo no Marketplace Civil compartilhado Waesy.
 * Lojas em modo Private SaaS (`waesy_marketplace_enabled: false` ou `publish_to_marketplace: false`)
 * permanecem 100% invisíveis na vitrine agregada do Marketplace, operando apenas no próprio link/ERP.
 */
export function shouldPublishStoreToMarketplace(
  store: Record<string, any> | null | undefined,
): boolean {
  if (!store) return false;
  const settings = (store.settings ?? {}) as Record<string, any>;

  if (store.waesy_marketplace_enabled === false || settings.waesy_marketplace_enabled === false) {
    return false;
  }
  if (store.publish_to_marketplace === false || settings.publish_to_marketplace === false) {
    return false;
  }
  if (store.is_published_to_marketplace === false) {
    return false;
  }

  return true;
}

/**
 * Verifica se um produto ou serviço individual deve aparecer na busca/vitrine do Marketplace Waesy.
 * Exige que tanto o item quanto a loja proprietária (se informada) estejam com Opt-In ativo.
 */
export function shouldPublishItemToMarketplace(
  item: Record<string, any> | null | undefined,
  store?: Record<string, any> | null,
): boolean {
  if (!item) return false;
  if (store && !shouldPublishStoreToMarketplace(store)) {
    return false;
  }

  if (item.is_published_to_marketplace === false) {
    return false;
  }
  const metadata = (item.metadata ?? item.attributes ?? item.settings ?? {}) as Record<string, any>;
  if (metadata.is_published_to_marketplace === false) {
    return false;
  }

  return true;
}
