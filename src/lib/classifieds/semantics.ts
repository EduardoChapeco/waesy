/**
 * Waesy Classifieds — Biblioteca Semântica & Taxonomia Modular de Nichos
 * 
 * Regras Invioláveis:
 * 1. NUNCA exibir "Retirada & Entrega Local" para imóveis, hospedagens, veículos ou serviços.
 * 2. NUNCA exibir "Novo / Na Caixa" para hospedagens, imóveis ou serviços.
 * 3. Cada nicho possui vocabulário, badges, fichas técnicas e CTAs contextuais dedicados.
 */

import { Home, Building, Key, Car, Tag, Ticket, Wrench, Tractor, Calendar, Clock, MapPin, CheckCircle2, ShieldCheck, Package, Truck, Layers, RefreshCw, CreditCard, QrCode, FileCheck, UserCheck, Lock, Plane, HeartHandshake, Utensils, Users, Banknote, Briefcase, Download, DownloadCloud, FileArchive, Gauge, Coins, TrendingUp, ShieldAlert, Star, Store, Flame, Apple, Bath, Fuel, Receipt, FileSpreadsheet, Landmark, Bus, Ship, Train, Building2 } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { getEducationLabel, getExperienceLabel, getRegimeLabel, getWorkplaceModelLabel } from "@/lib/classifieds/canonical-hiring";

export type SemanticClassifiedNicheId =
  | "hospitality_stay" // Hospedagem & Temporada (Chalés, Cabanas, Pousadas, Studios)
  | "real_estate_sale" // Imóveis (Venda de Casas, Aptos, Terrenos, Comerciais)
  | "real_estate_rent" // Imóveis (Locação Mensal Residencial / Comercial)
  | "vehicle" // Veículos & Automotivo (Carros, Motos, Náutica, Utilitários)
  | "goods" // Desapegos & Produtos Físicos (Eletrônicos, Móveis, Moda)
  | "service" // Serviços & Profissionais Autônomos
  | "agri" // Agronegócio & Maquinário Pesado
  | "travel" // Viagens & Pacotes Turísticos (Resorts, Roteiros, Excursões)
  | "equipment" // Aluguel de Equipamentos (Eventos, Obras, Som, Luz)
  | "donation" // Doações & Desapego Solidário (R$ 0,00)
  | "food" // Alimentação, Marmitas, Doces Caseiros & Gastronomia Artesanal
  | "digital" // Produtos Digitais, E-books, Cursos, Modelos, Softwares
  | "subscription" // Clubes, Assinaturas, Mensalidades Recorrentes
  | "job" // Empregos, Vagas & Recrutamento
  | "pharmacy" // Farmácia, Beleza & Saúde
  | "market" // Mercado, Hortifruti & Açougue
  | "business" // Negócios, M&A, Pontos Comerciais & Empresas à Venda (meuBIZ / Quero Um Negócio)
  | "event"; // Eventos, Festivais, Shows & Workshops

export interface ClassifiedNicheDefinition {
  id: SemanticClassifiedNicheId;
  canonicalCategory: "real_estate" | "vehicle" | "sale" | "service" | "job";
  dealType: "venda" | "aluguel" | "temporada" | "servico";
  title: string;
  label?: string;
  shortLabel: string;
  subtitle: string;
  icon: any;
  badge: string;
  priceSuffix: string;
  primaryActionLabel: string;
  secondaryActionLabel: string;
  showDeliveryBadges: boolean;
  showTechnicalSpecs: boolean;
  allowEscrowGuarantee: boolean;
}

export const NICHE_DEFINITIONS: Record<SemanticClassifiedNicheId, ClassifiedNicheDefinition> = {
  hospitality_stay: {
    id: "hospitality_stay",
    canonicalCategory: "real_estate",
    dealType: "temporada",
    title: "Hospedagem",
    shortLabel: "Hospedagem",
    subtitle: "Chalés, cabanas, sítios e casas de temporada",
    icon: Key,
    badge: "Temporada",
    priceSuffix: "/diária",
    primaryActionLabel: "Reservar Diárias",
    secondaryActionLabel: "Consultar Datas",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  real_estate_sale: {
    id: "real_estate_sale",
    canonicalCategory: "real_estate",
    dealType: "venda",
    title: "Imóveis",
    shortLabel: "Venda Imóvel",
    subtitle: "Casas, apartamentos, terrenos e galpões",
    icon: Home,
    badge: "Venda",
    priceSuffix: "",
    primaryActionLabel: "Agendar Visita",
    secondaryActionLabel: "Fazer Proposta",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  real_estate_rent: {
    id: "real_estate_rent",
    canonicalCategory: "real_estate",
    dealType: "aluguel",
    title: "Locação",
    shortLabel: "Locação Mensal",
    subtitle: "Apartamentos, casas e salas corporativas",
    icon: Building,
    badge: "Locação",
    priceSuffix: "/mês",
    primaryActionLabel: "Agendar Visita",
    secondaryActionLabel: "Enviar Proposta",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  vehicle: {
    id: "vehicle",
    canonicalCategory: "vehicle",
    dealType: "venda",
    title: "Veículos",
    shortLabel: "Veículos",
    subtitle: "Carros, motos, caminhões e náutica",
    icon: Car,
    badge: "Veículo",
    priceSuffix: "",
    primaryActionLabel: "Agendar Test Drive",
    secondaryActionLabel: "Simular Financiamento",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  goods: {
    id: "goods",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Desapego",
    shortLabel: "Desapego",
    subtitle: "Eletrônicos, móveis, ferramentas e itens em geral",
    icon: Tag,
    badge: "Desapego",
    priceSuffix: "",
    primaryActionLabel: "Comprar",
    secondaryActionLabel: "Fazer Proposta",
    showDeliveryBadges: true,
    showTechnicalSpecs: false,
    allowEscrowGuarantee: false,
  },
  service: {
    id: "service",
    canonicalCategory: "service",
    dealType: "servico",
    title: "Serviços",
    shortLabel: "Serviços",
    subtitle: "Profissionais para pessoas físicas e empresas",
    icon: Wrench,
    badge: "Serviço",
    priceSuffix: " a partir de",
    primaryActionLabel: "Solicitar Orçamento",
    secondaryActionLabel: "WhatsApp",
    showDeliveryBadges: false,
    showTechnicalSpecs: false,
    allowEscrowGuarantee: false,
  },
  agri: {
    id: "agri",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Agronegócio",
    shortLabel: "Agro",
    subtitle: "Tratores, implementos, insumos e produção rural",
    icon: Tractor,
    badge: "Agro",
    priceSuffix: "",
    primaryActionLabel: "Agendar Vistoria",
    secondaryActionLabel: "Fazer Proposta",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  travel: {
    id: "travel",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Viagens",
    shortLabel: "Viagens",
    subtitle: "Pacotes, resorts, passeios guiados e excursões",
    icon: Plane,
    badge: "Roteiro",
    priceSuffix: " por pessoa",
    primaryActionLabel: "Reservar Vagas",
    secondaryActionLabel: "Consultar Roteiro",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  equipment: {
    id: "equipment",
    canonicalCategory: "sale",
    dealType: "aluguel",
    title: "Equipamentos",
    shortLabel: "Equipamentos",
    subtitle: "Locação de som, iluminação, máquinas e ferramentas",
    icon: Layers,
    badge: "Locação",
    priceSuffix: "/diária",
    primaryActionLabel: "Reservar Equipamento",
    secondaryActionLabel: "Consultar Datas",
    showDeliveryBadges: true,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  donation: {
    id: "donation",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Doações",
    shortLabel: "Doações",
    subtitle: "Itens gratuitos para a comunidade local",
    icon: HeartHandshake,
    badge: "Gratuito",
    priceSuffix: " (Gratuito)",
    primaryActionLabel: "Solicitar Doação",
    secondaryActionLabel: "Combinar Retirada",
    showDeliveryBadges: true,
    showTechnicalSpecs: false,
    allowEscrowGuarantee: false,
  },
  food: {
    id: "food",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Gastronomia",
    shortLabel: "Gastronomia",
    subtitle: "Pratos, doces, bebidas e marmitas",
    icon: Utensils,
    badge: "Gastronomia",
    priceSuffix: "",
    primaryActionLabel: "Fazer Pedido",
    secondaryActionLabel: "Tirar Dúvida",
    showDeliveryBadges: true,
    showTechnicalSpecs: false,
    allowEscrowGuarantee: false,
  },
  pharmacy: {
    id: "pharmacy",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Farmácia",
    shortLabel: "Farmácia",
    subtitle: "Medicamentos, suplementos e cuidados pessoais",
    icon: Package,
    badge: "Saúde",
    priceSuffix: "",
    primaryActionLabel: "Comprar",
    secondaryActionLabel: "Tirar Dúvida",
    showDeliveryBadges: true,
    showTechnicalSpecs: false,
    allowEscrowGuarantee: false,
  },
  market: {
    id: "market",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Mercado",
    shortLabel: "Mercado",
    subtitle: "Alimentos frescos, bebidas e essenciais",
    icon: Package,
    badge: "Mercado",
    priceSuffix: "",
    primaryActionLabel: "Adicionar à Cesta",
    secondaryActionLabel: "Disponibilidade",
    showDeliveryBadges: true,
    showTechnicalSpecs: false,
    allowEscrowGuarantee: false,
  },

  event: {
    id: "event",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Eventos & Shows",
    shortLabel: "Eventos",
    subtitle: "Festivais, workshops, congressos e shows",
    icon: Ticket,
    badge: "Evento",
    priceSuffix: "",
    primaryActionLabel: "Garantir Ingresso",
    secondaryActionLabel: "Ver Programação",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  business: {
    id: "business",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Negócios",
    shortLabel: "Negócios",
    subtitle: "Empresas em operação, pontos comerciais e cotas",
    icon: Briefcase,
    badge: "Negócios",
    priceSuffix: "",
    primaryActionLabel: "Tenho Interesse",
    secondaryActionLabel: "Falar com Dono",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },

  digital: {
    id: "digital",
    canonicalCategory: "sale",
    dealType: "venda",
    title: "Produtos Digitais",
    shortLabel: "Digital",
    subtitle: "E-books, cursos, arquivos e templates",
    icon: DownloadCloud,
    badge: "Download",
    priceSuffix: "",
    primaryActionLabel: "Baixar Arquivo",
    secondaryActionLabel: "Tirar Dúvida",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  subscription: {
    id: "subscription",
    canonicalCategory: "service",
    dealType: "servico",
    title: "Assinaturas",
    shortLabel: "Assinatura",
    subtitle: "Planos mensais e benefícios recorrentes",
    icon: RefreshCw,
    badge: "Recorrente",
    priceSuffix: "/mês",
    primaryActionLabel: "Assinar Plano",
    secondaryActionLabel: "Ver Benefícios",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
  job: {
    id: "job",
    canonicalCategory: "job",
    dealType: "servico",
    title: "Vagas de Emprego",
    shortLabel: "Vagas",
    subtitle: "Processos seletivos e oportunidades locais",
    icon: Briefcase,
    badge: "Vaga Aberta",
    priceSuffix: "",
    primaryActionLabel: "Candidatar-se",
    secondaryActionLabel: "Falar com Recrutador",
    showDeliveryBadges: false,
    showTechnicalSpecs: true,
    allowEscrowGuarantee: false,
  },
};

/**
 * Identifica o nicho semântico exato de um anúncio classificado a partir de suas propriedades.
 */
export function resolveClassifiedNiche(classified: any): ClassifiedNicheDefinition {
  if (!classified) return NICHE_DEFINITIONS.goods;

  const category = (classified.category || "").toLowerCase();
  const dealType = (classified.deal_type || classified.attributes?.deal_type || "").toLowerCase();
  const rawNiche = (classified.attributes?.niche || "").toLowerCase();
  const priceCents = Number(classified.price_cents || 0);

  // 1. Vaga de Emprego / Oportunidade Profissional
  if (
    category === "job" ||
    category === "vaga" ||
    category === "emprego" ||
    rawNiche === "vaga" ||
    rawNiche === "job"
  ) {
    return NICHE_DEFINITIONS.job;
  }

  // 1.1 Eventos, Shows, Workshops e Festivais
  if (
    category === "event" ||
    category === "evento" ||
    category === "show" ||
    category === "workshop" ||
    rawNiche === "event" ||
    rawNiche === "evento" ||
    rawNiche === "show" ||
    rawNiche === "workshop" ||
    classified.attributes?.event_date ||
    classified.attributes?.event_venue
  ) {
    return NICHE_DEFINITIONS.event;
  }

  // 2. Produto Digital / Download
  if (
    category === "digital" ||
    rawNiche === "digital" ||
    classified.is_digital ||
    classified.attributes?.is_digital ||
    classified.attributes?.digital_file_url
  ) {
    return NICHE_DEFINITIONS.digital;
  }

  // 3. Assinatura Recorrente / Clubes
  if (
    category === "subscription" ||
    category === "assinatura" ||
    rawNiche === "assinatura" ||
    rawNiche === "subscription"
  ) {
    return NICHE_DEFINITIONS.subscription;
  }

  // 4. Doações (categoria explícita donation/doacao, flag is_free_donation, ou preço zero exclusivo de desapego)
  if (
    category === "donation" ||
    category === "doacao" ||
    rawNiche === "doacao" ||
    rawNiche === "donation" ||
    classified.is_free_donation ||
    classified.attributes?.is_free_donation ||
    (priceCents === 0 &&
      !["service", "real_estate", "job", "business", "negocios", "negocio", "empresa", "vehicle", "veiculo", "veiculos"].includes(category) &&
      !classified.attributes?.is_business_sale &&
      !classified.attributes?.business_type)
  ) {
    return NICHE_DEFINITIONS.donation;
  }

  // 5. Alimentação & Gastronomia Artesanal
  if (
    category === "food" ||
    category === "alimentacao" ||
    category === "gastronomia" ||
    rawNiche === "alimentacao" ||
    rawNiche === "food" ||
    rawNiche === "gastronomia"
  ) {
    return NICHE_DEFINITIONS.food;
  }

  // 5.1 Farmácia, Saúde & Beleza
  if (
    category === "pharmacy" ||
    category === "farmacia" ||
    rawNiche === "pharmacy" ||
    rawNiche === "farmacia"
  ) {
    return NICHE_DEFINITIONS.pharmacy;
  }

  // 5.2 Mercado, Padaria & Essenciais
  if (
    category === "market" ||
    category === "mercado" ||
    rawNiche === "market" ||
    rawNiche === "mercado"
  ) {
    return NICHE_DEFINITIONS.market;
  }

  // 6. Turismo / Viagens / Pacotes
  if (
    category === "travel" ||
    category === "tourism" ||
    category === "viagem" ||
    rawNiche === "viagem" ||
    rawNiche === "turismo"
  ) {
    return NICHE_DEFINITIONS.travel;
  }

  // 6.5 Negócios, Empresas à Venda & M&A (meuBIZ / Quero Um Negócio)
  if (
    category === "business" ||
    category === "negocios" ||
    category === "empresa" ||
    category === "m&a" ||
    rawNiche === "business" ||
    rawNiche === "negocios" ||
    rawNiche === "empresa" ||
    rawNiche === "m&a" ||
    classified.attributes?.is_business_sale ||
    classified.attributes?.niche === "business"
  ) {
    return NICHE_DEFINITIONS.business;
  }

  // 7. Aluguel de Equipamentos & Ferramentas
  if (
    category === "equipment" ||
    category === "equipamento" ||
    rawNiche === "equipamento" ||
    (dealType === "aluguel" && category !== "real_estate")
  ) {
    return NICHE_DEFINITIONS.equipment;
  }

  // 8. Hospedagem / Temporada
  if (
    category === "hospitality" ||
    category === "hospedagem" ||
    dealType === "temporada" ||
    rawNiche === "hospedagem" ||
    rawNiche === "temporada" ||
    (category === "real_estate" && (dealType === "temporada" || classified.rental_period === "diaria" || classified.max_guests > 1))
  ) {
    return NICHE_DEFINITIONS.hospitality_stay;
  }

  // 9. Imóvel Venda
  if (category === "real_estate" && (dealType === "venda" || !dealType)) {
    return NICHE_DEFINITIONS.real_estate_sale;
  }

  // 10. Imóvel Aluguel
  if (category === "real_estate" && (dealType === "aluguel" || rawNiche === "locacao")) {
    return NICHE_DEFINITIONS.real_estate_rent;
  }

  // 11. Veículo
  if (category === "vehicle" || rawNiche === "veiculo" || rawNiche === "auto") {
    return NICHE_DEFINITIONS.vehicle;
  }

  // 12. Serviço
  if (category === "service" || rawNiche === "servico") {
    return NICHE_DEFINITIONS.service;
  }

  // 13. Agro
  if (category === "agri" || rawNiche === "agro" || rawNiche === "maquinario") {
    return NICHE_DEFINITIONS.agri;
  }

  // 14. Padrão: Desapego / Produtos Físicos
  return NICHE_DEFINITIONS.goods;
}

/**
 * Retorna os badges semânticos pertinentes ao nicho do anúncio.
 */
export function getSemanticBadges(classified: any): Array<{ label: string; icon: any; variant?: "default" | "secondary" | "outline" }> {
  const niche = resolveClassifiedNiche(classified);
  const badges: Array<{ label: string; icon: any; variant?: "default" | "secondary" | "outline" }> = [];
  const attrs = classified.attributes || {};

  // Badge primordial do nicho
  badges.push({
    label: niche.badge,
    icon: niche.icon,
    variant: "secondary",
  });

  // Nicho: Hospedagem / Temporada
  if (niche.id === "hospitality_stay") {
    const checkinType = attrs.checkin_type || "self_checkin";
    if (checkinType === "self_checkin" || checkinType === "smart_lock") {
      badges.push({ label: "Fechadura Eletrônica / Self Check-in", icon: Lock, variant: "outline" });
    } else if (checkinType === "host_greeting") {
      badges.push({ label: "Check-in com Anfitrião", icon: UserCheck, variant: "outline" });
    } else if (checkinType === "24h_desk") {
      badges.push({ label: "Recepção 24 Horas", icon: Clock, variant: "outline" });
    }

    const guests = classified.max_guests || attrs.max_guests;
    if (guests) {
      badges.push({ label: `Até ${guests} Hóspedes`, icon: CheckCircle2, variant: "outline" });
    }

    if (attrs.pet_friendly) {
      badges.push({ label: "Aceita Pets", icon: CheckCircle2, variant: "outline" });
    }
  }

  // Nicho: Imóvel (Venda ou Aluguel)
  if (niche.id === "real_estate_sale" || niche.id === "real_estate_rent") {
    if (attrs.furnished === "sim" || attrs.furnished === "completo") {
      badges.push({ label: "100% Mobiliado", icon: Layers, variant: "outline" });
    } else if (attrs.furnished === "semi") {
      badges.push({ label: "Semi-mobiliado", icon: Layers, variant: "outline" });
    }

    if (attrs.accepts_financing) {
      badges.push({ label: "Aceita Financiamento", icon: FileCheck, variant: "outline" });
    }

    if (attrs.accepts_trade || attrs.permuta) {
      badges.push({ label: "Estuda Permuta", icon: RefreshCw, variant: "outline" });
    }
  }

  // Nicho: Veículo
  if (niche.id === "vehicle") {
    if (attrs.cautelar_aprovada) {
      badges.push({ label: "Laudo Cautelar 100% Aprovado", icon: ShieldCheck, variant: "outline" });
    }
    if (attrs.unico_dono) {
      badges.push({ label: "Único Dono", icon: UserCheck, variant: "outline" });
    }
    if (attrs.ipva_pago) {
      badges.push({ label: "IPVA 2026 Pago", icon: FileCheck, variant: "outline" });
    }
    if (attrs.accepts_trade) {
      badges.push({ label: "Aceita Troca", icon: RefreshCw, variant: "outline" });
    }
  }

  // Nicho: Produto Digital
  if (niche.id === "digital") {
    if (attrs.digital_file_type) {
      badges.push({ label: `Formato ${attrs.digital_file_type.toUpperCase()}`, icon: FileArchive, variant: "outline" });
    }
    if (attrs.digital_preview_url) {
      badges.push({ label: "Demonstração Disponível", icon: FileCheck, variant: "outline" });
    }
  }

  // Nicho: Assinatura Recorrente
  if (niche.id === "subscription") {
    if (attrs.subscription_cycle) {
      badges.push({
        label: attrs.subscription_cycle === "anual" ? "Cobrança Anual" : "Cobrança Mensal",
        icon: RefreshCw,
        variant: "outline",
      });
    }
    if (attrs.trial_days) {
      badges.push({ label: `${attrs.trial_days} Dias de Teste`, icon: Clock, variant: "outline" });
    }
  }

  // Nicho: Doação Solidária
  if (niche.id === "donation") {
    badges.push({ label: "100% Gratuito (Solidário)", icon: HeartHandshake, variant: "outline" });
    if (attrs.delivery_mode) {
      badges.push({
        label: attrs.delivery_mode === "pickup" ? "Retirada em Mãos" : "A Combinar Entrega",
        icon: Truck,
        variant: "outline",
      });
    }
  }

  // Nicho: Equipamento
  if (niche.id === "equipment") {
    if (attrs.operator_included !== undefined) {
      badges.push({
        label: attrs.operator_included ? "Com Operador Incluso" : "Sem Operador Incluso",
        icon: UserCheck,
        variant: "outline",
      });
    }
    if (attrs.equipment_period) {
      badges.push({
        label: attrs.equipment_period === "mensal" ? "Locação Mensal" : attrs.equipment_period === "evento" ? "Locação por Evento" : "Locação por Diária",
        icon: Layers,
        variant: "outline",
      });
    }
  }

  // Nicho: Vaga de Emprego
  if (niche.id === "job") {
    if (attrs.regime) {
      badges.push({ label: getRegimeLabel(attrs.regime), icon: Briefcase, variant: "outline" });
    }
    if (attrs.work_model) {
      badges.push({ label: getWorkplaceModelLabel(attrs.work_model), icon: Home, variant: "outline" });
    }
  }

  // Nicho: Viagem
  if (niche.id === "travel") {
    if (attrs.duration_days) {
      badges.push({ label: `${attrs.duration_days} Dias de Roteiro`, icon: Calendar, variant: "outline" });
    }
    if (attrs.remaining_spots && Number(attrs.remaining_spots) > 0) {
      badges.push({ label: `${attrs.remaining_spots} Vagas Restantes`, icon: Users, variant: "outline" });
    }
  }

  // Nicho: Desapego / Produtos Físicos
  if (niche.id === "goods") {
    const deliveryMode = attrs.delivery_mode;
    if (deliveryMode === "both") {
      badges.push({ label: "Retirada em Mãos e Entrega Local", icon: Truck, variant: "outline" });
    } else if (deliveryMode === "pickup") {
      badges.push({ label: "Somente Retirada em Mãos", icon: Package, variant: "outline" });
    } else if (deliveryMode === "local_delivery") {
      badges.push({ label: "Entrega Expressa Regional", icon: Truck, variant: "outline" });
    } else if (deliveryMode === "shipping") {
      badges.push({ label: "Envio Correios / Transportadora", icon: Truck, variant: "outline" });
    }

    if (attrs.tested_on_site) {
      badges.push({ label: "Pode Testar na Hora", icon: CheckCircle2, variant: "outline" });
    }

    if (attrs.has_invoice) {
      badges.push({ label: "Com Nota Fiscal", icon: FileCheck, variant: "outline" });
    }
  }

  // Política de cancelamento
  if (attrs.cancellation_policy) {
    const pol = attrs.cancellation_policy;
    const polLabel =
      pol === "flexible"
        ? "Cancelamento Grátis (Flexível)"
        : pol === "moderate"
        ? "Cancelamento Moderado"
        : pol === "strict"
        ? "Cancelamento Rígido"
        : "Sem Cancelamento";
    badges.push({ label: polLabel, icon: ShieldCheck, variant: "outline" });
  }

  return badges;
}

export interface ClassifiedFeatureCard {
  title: string;
  value: string;
  icon: any;
  hint?: string;
}

/**
 * Retorna uma lista de Feature Cards estruturados (padrão 2 colunas no desktop)
 * Substitui pílulas minúsculas amontoadas por blocos com ícone, título e valor legível.
 */
export function getClassifiedFeatureCards(classified: any): ClassifiedFeatureCard[] {
  if (!classified) return [];
  const niche = resolveClassifiedNiche(classified);
  const attrs = classified.attributes || {};
  const cards: ClassifiedFeatureCard[] = [];

  // Nicho: Hospedagem & Temporada
  if (niche.id === "hospitality_stay") {
    cards.push({
      title: "Estadia",
      value: "Temporada & Diárias",
      icon: Key,
    });

    if (attrs.checkin_type) {
      cards.push({
        title: "Acesso",
        value: attrs.checkin_type === "self_checkin" || attrs.checkin_type === "smart_lock" 
          ? "Self Check-in" 
          : attrs.checkin_type === "host_greeting" 
          ? "Com Anfitrião" 
          : "Recepção 24h",
        icon: Lock,
        hint: attrs.checkin_type === "self_checkin" || attrs.checkin_type === "smart_lock" ? "Fechadura Digital" : undefined,
      });
    }

    const guests = classified.max_guests || attrs.max_guests;
    if (guests) {
      cards.push({
        title: "Capacidade",
        value: `Até ${guests} Hóspedes`,
        icon: Users,
      });
    }

    if (attrs.pet_friendly) {
      cards.push({
        title: "Animais",
        value: "Pet Friendly",
        icon: CheckCircle2,
      });
    } else if (classified.bedrooms) {
      cards.push({
        title: "Quartos",
        value: `${classified.bedrooms} Quarto${classified.bedrooms > 1 ? "s" : ""}`,
        icon: Home,
      });
    }
  }

  // Nicho: Imóvel Venda ou Locação
  else if (niche.id === "real_estate_sale" || niche.id === "real_estate_rent") {
    cards.push({
      title: "Tipo",
      value: niche.id === "real_estate_rent" ? "Locação Mensal" : "Venda Direta",
      icon: niche.id === "real_estate_rent" ? Building : Home,
    });

    if (attrs.furnished) {
      cards.push({
        title: "Mobiliário",
        value: attrs.furnished === "sim" || attrs.furnished === "completo" ? "100% Mobiliado" : "Semi-Mobiliado",
        icon: Layers,
      });
    }

    if (classified.bedrooms) {
      cards.push({
        title: "Dormitórios",
        value: `${classified.bedrooms} Quarto${classified.bedrooms > 1 ? "s" : ""}`,
        icon: Home,
      });
    }

    const baths = classified.bathrooms || attrs.bathrooms;
    if (baths) {
      cards.push({
        title: "Banheiros",
        value: `${baths} Banheiro${baths > 1 ? "s" : ""}`,
        icon: Bath,
      });
    }

    const spots = classified.garage_spots || attrs.garages || attrs.garage_spots;
    if (spots) {
      cards.push({
        title: "Garagem",
        value: `${spots} Vaga${spots > 1 ? "s" : ""}`,
        icon: Car,
      });
    }

    if (classified.area_sqm) {
      cards.push({
        title: "Área Útil",
        value: `${classified.area_sqm} m²`,
        icon: Layers,
      });
    }

    if (attrs.condo_fee_cents) {
      cards.push({
        title: "Condomínio",
        value: formatMoney(attrs.condo_fee_cents),
        icon: Building,
      });
    }

    if (attrs.iptu_cents) {
      cards.push({
        title: "IPTU",
        value: formatMoney(attrs.iptu_cents),
        icon: FileCheck,
      });
    } else if (attrs.accepts_financing) {
      cards.push({
        title: "Crédito",
        value: "Financiável",
        icon: FileCheck,
      });
    }
  }

  // Nicho: Veículo
  else if (niche.id === "vehicle") {
    cards.push({
      title: "Categoria",
      value: "Veículo",
      icon: Car,
    });

    if (attrs.year_fab || attrs.year_model) {
      cards.push({
        title: "Ano",
        value: `${attrs.year_fab || ""}/${attrs.year_model || ""}`,
        icon: Calendar,
      });
    }

    if (attrs.mileage_km) {
      cards.push({
        title: "Quilometragem",
        value: `${Number(attrs.mileage_km).toLocaleString("pt-BR")} km`,
        icon: Clock,
      });
    }

    if (attrs.transmission) {
      cards.push({
        title: "Câmbio",
        value: attrs.transmission === "automatic" || attrs.transmission === "automatica" ? "Automático" : attrs.transmission === "manual" ? "Manual" : String(attrs.transmission),
        icon: Gauge,
      });
    }

    if (attrs.fuel) {
      cards.push({
        title: "Combustível",
        value: attrs.fuel === "flex" ? "Flex" : attrs.fuel === "diesel" ? "Diesel" : attrs.fuel === "eletrico" ? "Elétrico" : attrs.fuel === "hibrido" ? "Híbrido" : String(attrs.fuel),
        icon: Fuel,
      });
    }

    if (attrs.fipe_price_cents) {
      cards.push({
        title: "Tabela Fipe",
        value: formatMoney(attrs.fipe_price_cents),
        icon: Coins,
      });
    }

    if (attrs.cautelar_aprovada) {
      cards.push({
        title: "Laudo",
        value: "Perícia Aprovada",
        icon: ShieldCheck,
      });
    } else if (attrs.unico_dono) {
      cards.push({
        title: "Histórico",
        value: "Único Dono",
        icon: UserCheck,
      });
    }
  }

  // Nicho: Serviços
  else if (niche.id === "service") {
    if (attrs.modality) {
      cards.push({
        title: "Atendimento",
        value: attrs.modality === "domicilio" ? "A Domicílio" : attrs.modality === "remoto" ? "Online / Remoto" : "Presencial",
        icon: Wrench,
      });
    }

    if (classified.service_duration_minutes) {
      cards.push({
        title: "Duração Média",
        value: `${classified.service_duration_minutes} min`,
        icon: Clock,
      });
    }

    if (attrs.warranty_days) {
      cards.push({
        title: "Garantia",
        value: `${attrs.warranty_days} dias`,
        icon: ShieldCheck,
      });
    }
  }

  // Nicho: Doação Solidária
  else if (niche.id === "donation") {
    cards.push({
      title: "Ação Solidária",
      value: "Doação Gratuita",
      icon: HeartHandshake,
      hint: "Sem custo financeiro",
    });

    if (attrs.delivery_mode) {
      cards.push({
        title: "Retirada",
        value: attrs.delivery_mode === "pickup" ? "Retirada no Local" : "A Combinar com Doador",
        icon: Truck,
      });
    }
  }

  // Nicho: Assinatura Recorrente
  else if (niche.id === "subscription") {
    if (attrs.subscription_cycle) {
      cards.push({
        title: "Cobrança",
        value: attrs.subscription_cycle === "anual" ? "Cobrança Anual" : "Mensalidade Recorrente",
        icon: RefreshCw,
      });
    }

    if (attrs.trial_days && Number(attrs.trial_days) > 0) {
      cards.push({
        title: "Período Teste",
        value: `${attrs.trial_days} dias grátis`,
        icon: ShieldCheck,
      });
    }

    if (attrs.setup_fee_cents) {
      cards.push({
        title: "Taxa Setup",
        value: formatMoney(attrs.setup_fee_cents),
        icon: CreditCard,
      });
    } else if (attrs.no_setup_fee) {
      cards.push({
        title: "Adesão",
        value: "Sem Taxa de Matrícula",
        icon: CheckCircle2,
      });
    }

    if (attrs.cancellation_policy || attrs.no_commitment) {
      cards.push({
        title: "Fidelidade",
        value: attrs.cancellation_policy || "Sem Fidelidade",
        icon: ShieldCheck,
      });
    }
  }

  // Nicho: Produto Digital
  else if (niche.id === "digital") {
    if (attrs.digital_file_type) {
      cards.push({
        title: "Formato",
        value: attrs.digital_file_type.toUpperCase(),
        icon: FileArchive,
      });
    }

    if (attrs.digital_file_size_bytes || attrs.file_size) {
      cards.push({
        title: "Tamanho",
        value: attrs.digital_file_size_bytes
          ? `${(attrs.digital_file_size_bytes / (1024 * 1024)).toFixed(1)} MB`
          : attrs.file_size,
        icon: DownloadCloud,
      });
    }

    if (attrs.digital_download_limit) {
      cards.push({
        title: "Download",
        value: `Até ${attrs.digital_download_limit} tentativas`,
        icon: Download,
      });
    }
  }

  // Nicho: Aluguel de Equipamentos
  else if (niche.id === "equipment") {
    if (attrs.equipment_period) {
      cards.push({
        title: "Período",
        value: attrs.equipment_period === "mensal"
          ? "Locação Mensal"
          : attrs.equipment_period === "evento"
          ? "Por Evento"
          : "Diária de Locação",
        icon: Layers,
      });
    }

    if (attrs.deposit_cents) {
      cards.push({
        title: "Caução",
        value: formatMoney(attrs.deposit_cents),
        icon: ShieldCheck,
      });
    }

    if (attrs.operator_included !== undefined) {
      cards.push({
        title: "Operador",
        value: attrs.operator_included ? "Operador Técnico Incluso" : "Por Conta do Cliente",
        icon: UserCheck,
      });
    }

    if (attrs.delivery_available !== undefined) {
      cards.push({
        title: "Logística",
        value: attrs.delivery_available ? "Entrega no Local" : "Retirada no Balcão",
        icon: Truck,
      });
    }
  }
  // Nicho: Evento & Shows
  else if (niche.id === "event") {
    cards.push({
      title: "Modalidade",
      value: attrs.event_format === "online" ? "Evento Online" : "Presencial",
      icon: Ticket,
    });

    if (attrs.event_date) {
      cards.push({
        title: "Data do Evento",
        value: String(attrs.event_date),
        icon: Calendar,
      });
    }

    if (attrs.event_time) {
      cards.push({
        title: "Horário",
        value: String(attrs.event_time),
        icon: Clock,
      });
    }

    const venue = attrs.event_venue || attrs.venue_name;
    if (venue) {
      cards.push({
        title: "Local / Espaço",
        value: String(venue),
        icon: MapPin,
      });
    }

    if (attrs.age_rating) {
      cards.push({
        title: "Classificação",
        value: String(attrs.age_rating),
        icon: ShieldCheck,
      });
    }

    if (attrs.ticket_tier) {
      cards.push({
        title: "Lote / Setor",
        value: String(attrs.ticket_tier),
        icon: Tag,
      });
    }
  }



  // Nicho: Vaga de Emprego
  else if (niche.id === "job") {
    cards.push({
      title: "Regime",
      value: getRegimeLabel(attrs.regime),
      icon: Briefcase,
    });

    cards.push({
      title: "Modelo",
      value: getWorkplaceModelLabel(attrs.work_model),
      icon: Home,
    });

    cards.push({
      title: "Escolaridade",
      value: getEducationLabel(attrs.min_education),
      icon: CheckCircle2,
    });

    cards.push({
      title: "Experiência",
      value: getExperienceLabel(attrs.experience_level),
      icon: Clock,
    });
  }

  // Nicho: Viagem
  else if (niche.id === "travel") {
    const flightDetails = attrs.flight_details || {};
    const transport = flightDetails.transport_type || attrs.transport_type;
    const transportLabel =
      transport === "flight"
        ? "Aéreo Incluso"
        : transport === "bus"
        ? "Rodoviário / Ônibus"
        : transport === "cruise"
        ? "Cruzeiro Marítimo"
        : transport === "train"
        ? "Ferroviário / Trem"
        : transport === "combo"
        ? "Multimodal (Voo + Transfer)"
        : transport === "car"
        ? "Carro Próprio / Roteiro"
        : "Pacote Turístico";

    cards.push({
      title: "Transporte",
      value: transportLabel,
      icon: transport === "bus" ? Bus : transport === "cruise" ? Ship : transport === "train" ? Train : Plane,
    });

    const lodgingName = attrs.lodgings?.[0]?.name || attrs.hotel_name;
    if (lodgingName) {
      cards.push({
        title: "Hospedagem",
        value: lodgingName,
        icon: Building2,
      });
    }

    const mealPlan = attrs.meal_plan || attrs.lodgings?.[0]?.regime;
    if (mealPlan) {
      cards.push({
        title: "Regime",
        value: mealPlan,
        icon: Utensils,
      });
    }

    const gateways = Array.isArray(flightDetails.boarding_gateways) ? flightDetails.boarding_gateways : [];
    const departure = gateways[0] || flightDetails.departure_airport || attrs.meeting_point;
    if (departure) {
      cards.push({
        title: "Embarque",
        value: departure,
        icon: MapPin,
      });
    }

    if (attrs.duration_days) {
      cards.push({
        title: "Duração",
        value: `${attrs.duration_days} Dias`,
        icon: Calendar,
      });
    }

    if (attrs.remaining_spots && Number(attrs.remaining_spots) > 0) {
      cards.push({
        title: "Disponibilidade",
        value: `${attrs.remaining_spots} Vagas`,
        icon: Users,
      });
    }

    if (attrs.max_installments && Number(attrs.max_installments) > 1) {
      cards.push({
        title: "Parcelamento",
        value: `Até ${attrs.max_installments}x ${attrs.card_interest_free ? "sem juros" : ""}`.trim(),
        icon: CreditCard,
      });
    }
  }

  // Nicho: Agronegócio & Maquinário
  else if (niche.id === "agri") {
    cards.push({
      title: "Segmento",
      value: "Agronegócio",
      icon: Tractor,
    });

    const hours = attrs.hours_used || attrs.horimetro;
    if (hours) {
      cards.push({
        title: "Horímetro",
        value: `${Number(hours).toLocaleString("pt-BR")} Horas`,
        icon: Clock,
      });
    }

    if (attrs.traction || attrs.tracao) {
      cards.push({
        title: "Tração",
        value: attrs.traction === "4x4" || attrs.tracao === "4x4" ? "Tração 4x4" : attrs.traction === "4x2" || attrs.tracao === "4x2" ? "Tração 4x2" : String(attrs.traction || attrs.tracao),
        icon: Gauge,
      });
    }

    if (attrs.year_fab) {
      cards.push({
        title: "Ano",
        value: String(attrs.year_fab),
        icon: Calendar,
      });
    }

    if (attrs.implement_type || attrs.subniche) {
      cards.push({
        title: "Implemento",
        value: String(attrs.implement_type || attrs.subniche),
        icon: Layers,
      });
    }

    if (attrs.cautelar_aprovada) {
      cards.push({
        title: "Laudo",
        value: "Vistoria no Campo",
        icon: ShieldCheck,
      });
    }
  }

  // Nicho: Negócios & Ponto Comercial
  else if (niche.id === "business") {
    cards.push({
      title: "Modalidade",
      value: "Ponto Comercial",
      icon: Building,
    });

    if (attrs.monthly_revenue_cents) {
      cards.push({
        title: "Faturamento",
        value: `${formatMoney(attrs.monthly_revenue_cents)}/mês`,
        icon: TrendingUp,
      });
    }

    if (attrs.ebitda_cents || attrs.net_margin_pct) {
      cards.push({
        title: "Resultado",
        value: attrs.net_margin_pct ? `${attrs.net_margin_pct}% Margem` : formatMoney(attrs.ebitda_cents),
        icon: Coins,
      });
    }

    const employees = attrs.employees_count || attrs.employees_range;
    if (employees) {
      cards.push({
        title: "Equipe",
        value: `${employees} Pessoas`,
        icon: Users,
      });
    }

    if (attrs.point_time_years) {
      cards.push({
        title: "Tempo no Ponto",
        value: `${attrs.point_time_years} Anos`,
        icon: Clock,
      });
    }

    if (attrs.cnpj_audited) {
      cards.push({
        title: "Segurança",
        value: "CNPJ Auditado",
        icon: ShieldCheck,
      });
    }
  }

  // Nicho: Mercado & Açougue & Hortifruti
  else if (niche.id === "market") {
    cards.push({
      title: "Origem",
      value: attrs.origin || "Mercado Regional",
      icon: Store,
    });

    if (attrs.grocery_department || attrs.department) {
      cards.push({
        title: "Setor",
        value: String(attrs.grocery_department || attrs.department),
        icon: Layers,
      });
    }

    if (attrs.ripeness_stage) {
      cards.push({
        title: "Ponto",
        value: attrs.ripeness_stage === "ready" ? "Pronto para Consumo" : attrs.ripeness_stage === "firm" ? "Firme / Durável" : attrs.ripeness_stage,
        icon: Apple,
      });
    }

    if (attrs.meat_cut) {
      cards.push({
        title: "Corte",
        value: String(attrs.meat_cut),
        icon: Flame,
      });
    }
  }

  // Nicho: Farmácia & Bem-Estar
  else if (niche.id === "pharmacy") {
    cards.push({
      title: "Classificação",
      value: "Saúde & Bem-Estar",
      icon: ShieldCheck,
    });

    if (attrs.subniche) {
      cards.push({
        title: "Linha",
        value: String(attrs.subniche),
        icon: Layers,
      });
    }

    if (attrs.retention_prescription !== undefined) {
      cards.push({
        title: "Prescrição",
        value: attrs.retention_prescription ? "Exige Receita" : "Venda Livre",
        icon: FileCheck,
      });
    }
  }

  // Nicho: Alimentação / Gastronomia
  else if (niche.id === "food") {
    if (attrs.meal_type) {
      cards.push({
        title: "Cardápio",
        value: attrs.meal_type.replace(/_/g, " "),
        icon: Utensils,
      });
    }

    if (attrs.prep_time) {
      cards.push({
        title: "Preparo",
        value: attrs.prep_time,
        icon: Clock,
      });
    }

    if (attrs.delivery_mode) {
      cards.push({
        title: "Entrega",
        value: attrs.delivery_mode === "pickup" ? "Retirada no Local" : "Entrega Delivery",
        icon: Truck,
      });
    }
  }

  // Nicho: Desapego / Bens Físicos
  else {
    cards.push({
      title: "Condição",
      value: classified.condition === "new" ? "Novo na Caixa" : "Usado Revisado",
      icon: Package,
    });

    if (attrs.brand) {
      cards.push({
        title: "Marca",
        value: String(attrs.brand),
        icon: Tag,
      });
    }

    const deliveryMode = attrs.delivery_mode;
    if (deliveryMode) {
      cards.push({
        title: "Disponibilidade",
        value: deliveryMode === "pickup" ? "Retirada Local" : "Envio / Entrega",
        icon: Truck,
      });
    }

    if (attrs.has_invoice) {
      cards.push({
        title: "Procedência",
        value: "Com Nota Fiscal",
        icon: FileCheck,
      });
    }

    if (attrs.warranty_months) {
      cards.push({
        title: "Garantia",
        value: `${attrs.warranty_months} Meses`,
        icon: ShieldCheck,
      });
    }

    if (attrs.tested_on_site) {
      cards.push({
        title: "Vistoria",
        value: "Testa na Retirada",
        icon: CheckCircle2,
      });
    }
  }

  return cards;
}

/**
 * Determina se o nicho semântico opera com transações financeiras / métodos de pagamento.
 * Vagas de emprego ("job" / "vaga") e doações solidárias ("donation" / "doacao") NUNCA cobram ou exigem formas de pagamento.
 */
export function isNichePaymentApplicable(nicheIdOrClassified: string | any): boolean {
  if (!nicheIdOrClassified) return true;
  let resolvedId = "";
  if (typeof nicheIdOrClassified === "string") {
    resolvedId = nicheIdOrClassified.toLowerCase();
  } else {
    const n = resolveClassifiedNiche(nicheIdOrClassified);
    resolvedId = n?.id || "";
  }
  const nonPaymentNiches = new Set([
    "job",
    "vaga",
    "donation",
    "doacao",
    "hospitality_stay",
    "hospedagem",
    "temporada",
    "aluguel_temporada",
    "real_estate_sale",
    "real_estate_rent",
    "imovel",
    "imoveis",
    "aluguel_imovel",
  ]);
  return !nonPaymentNiches.has(resolvedId);
}

export interface ClassifiedPaymentMethodItem {
  id: string;
  label: string;
  badge?: string;
  icon: any;
  /** Marca informativa: indica que a forma de pagamento é combinada diretamente com o vendedor */
  is_informative_only?: boolean;
}

/**
 * Retorna os métodos de pagamento estruturados do anúncio.
 * Em classificados e serviços C2C, os métodos são informativos (is_informative_only = true).
 * Para vagas de emprego ("job") e doações ("donation"), retorna imediatamente vazio.
 */
export function getClassifiedPaymentMethods(classified: any): ClassifiedPaymentMethodItem[] {
  if (!classified) return [];
  if (!isNichePaymentApplicable(classified)) return [];

  const attrs = classified.attributes || {};
  const paymentMethods = Array.isArray(attrs.payment_methods) ? attrs.payment_methods : [];
  const acceptedMethods = Array.isArray(attrs.accepted_payment_methods) ? attrs.accepted_payment_methods : [];
  const items: ClassifiedPaymentMethodItem[] = [];

  // 1. Pix
  if (
    attrs.accepts_pix === true ||
    paymentMethods.includes("pix") ||
    acceptedMethods.includes("pix") ||
    classified.accepts_pix === true
  ) {
    const discount = Number(attrs.pix_discount_percent || 0);
    items.push({
      id: "pix",
      label: "Pix Instantâneo",
      badge: discount > 0 ? `${discount}% off` : "À vista",
      icon: QrCode,
      is_informative_only: true,
    });
  }

  // 2. Cartão de Crédito
  if (
    attrs.accepts_card === true ||
    paymentMethods.includes("card") ||
    acceptedMethods.includes("cartao_credito") ||
    classified.accepts_card === true
  ) {
    const maxInst = Number(attrs.max_installments || 1);
    items.push({
      id: "card",
      label: "Cartão de Crédito",
      badge: maxInst > 1 ? `Até ${maxInst}x` : "Crédito à vista",
      icon: CreditCard,
      is_informative_only: true,
    });
  }

  // 3. Boleto Bancário
  if (
    attrs.accepts_boleto === true ||
    paymentMethods.includes("boleto") ||
    acceptedMethods.includes("boleto") ||
    classified.accepts_boleto === true
  ) {
    items.push({
      id: "boleto",
      label: "Boleto Bancário",
      badge: attrs.boleto_due_days ? `${attrs.boleto_due_days} dias` : "Boleto",
      icon: Receipt,
      is_informative_only: true,
    });
  }

  // 4. Carnê Digital / Boleto Parcelado
  if (
    attrs.accepts_carne === true ||
    attrs.accepts_boleto_installments === true ||
    paymentMethods.includes("carne") ||
    acceptedMethods.includes("carne_digital") ||
    acceptedMethods.includes("boleto_parcelado")
  ) {
    const maxCarne = Number(attrs.max_carne_installments || attrs.max_boleto_installments || 0);
    items.push({
      id: "carne",
      label: "Carnê / Parcelado",
      badge: maxCarne > 1 ? `Até ${maxCarne}x` : "Sob consulta",
      icon: FileSpreadsheet,
      is_informative_only: true,
    });
  }

  // 5. Financiamento
  if (
    attrs.accepts_financing === true ||
    paymentMethods.includes("financing") ||
    acceptedMethods.includes("financiamento")
  ) {
    items.push({
      id: "financing",
      label: "Financiamento",
      badge: "Bancos / Consórcio",
      icon: Landmark,
      is_informative_only: true,
    });
  }

  // 6. Dinheiro / À Vista (apenas se explicitamente habilitado)
  if (
    attrs.accepts_cash === true ||
    paymentMethods.includes("cash") ||
    acceptedMethods.includes("dinheiro")
  ) {
    items.push({
      id: "cash",
      label: "Dinheiro / À Vista",
      badge: "Na Entrega/Local",
      icon: Banknote,
      is_informative_only: true,
    });
  }

  // 7. Permuta / Troca
  if (
    attrs.accepts_trade === true ||
    paymentMethods.includes("trade") ||
    acceptedMethods.includes("permuta") ||
    classified.accepts_trade === true
  ) {
    items.push({
      id: "trade",
      label: "Aceita Permuta / Troca",
      badge: "Sob Avaliação",
      icon: RefreshCw,
      is_informative_only: true,
    });
  }

  return items;
}

/**
 * Determina se o anúncio deve utilizar o funil conversacional puro (Chat / WhatsApp)
 * em vez do checkout transacional com carrinho (Fase 2 - Master Prompt V140).
 */
export function isClassifiedConversational(classified: any): boolean {
  if (!classified) return true;
  const adType = String(classified.ad_type || classified.attributes?.ad_type || "").toLowerCase();
  if (adType === "product" || adType === "ecommerce" || adType === "loja") {
    return false;
  }
  if (adType === "classified" || adType === "service" || adType === "servico") {
    return true;
  }
  const niche = resolveClassifiedNiche(classified);
  const conversationalNiches: SemanticClassifiedNicheId[] = [
    "service",
    "real_estate_sale",
    "real_estate_rent",
    "vehicle",
    "job",
    "agri",
    "equipment",
    "donation",
    "business",
    "goods",
  ];
  return conversationalNiches.includes(niche.id);
}

/**
 * Retorna o rótulo semântico de condição do anúncio (eliminando "Novo/Na Caixa" para imóveis).
 */
export function getSemanticCondition(classified: any): { label: string; value: string } | null {
  const niche = resolveClassifiedNiche(classified);
  const attrs = classified.attributes || {};

  if (niche.id === "donation") {
    return { label: "Modalidade Solidária", value: "Item 100% Gratuito para Doação" };
  }

  if (niche.id === "subscription") {
    const cycle = attrs.subscription_cycle === "anual" ? "Assinatura Anual Recorrente" : "Assinatura Mensal Recorrente";
    return { label: "Cobrança", value: cycle };
  }

  if (niche.id === "digital") {
    return { label: "Entrega Digital", value: "Download Automático Imediato após Confirmação" };
  }

  if (niche.id === "job") {
    return { label: "Status da Vaga", value: "Processo Seletivo Aberto" };
  }

  if (niche.id === "travel") {
    return { label: "Status do Pacote", value: "Roteiro Confirmado / Inscrições Abertas" };
  }

  if (niche.id === "equipment") {
    const cond = attrs.condition ? (attrs.condition === "new" ? "Novo / Lacrado" : "Revisado e Testado") : "Revisado / Perfeito Funcionamento";
    return { label: "Estado do Equipamento", value: cond };
  }

  if (niche.id === "hospitality_stay") {
    const checkin = attrs.checkin_type === "smart_lock" || attrs.checkin_type === "self_checkin"
      ? "Self Check-in (Fechadura Digital)"
      : "Check-in Presencial com Anfitrião";
    return { label: "Acesso e Entrada", value: checkin };
  }

  if (niche.id === "real_estate_sale" || niche.id === "real_estate_rent") {
    const status = attrs.construction_status || (attrs.furnished === "sim" ? "Mobiliado e Pronto" : "Pronto para Ocupar");
    return { label: "Disponibilidade", value: status };
  }

  if (niche.id === "vehicle") {
    const cond = attrs.unico_dono ? "Único Dono / Impecável" : "Seminovo Revisado";
    return { label: "Conservação", value: cond };
  }

  if (niche.id === "service") {
    const mod = attrs.modality || "Atendimento Presencial / Domicílio";
    return { label: "Modalidade", value: mod };
  }

  // Para produtos físicos/desapegos, aplica a condição do item
  const condMap: Record<string, string> = {
    new: "Novo / Lacrado na Caixa",
    used: "Usado — Excelente Estado",
    refurbished: "Revisado / Perfeito Funcionamento",
  };

  const c = classified.condition || attrs.condition || "used";
  return { label: "Condição do Item", value: condMap[c] || "Seminovo" };
}

export interface ClassifiedHeroHighlight {
  primaryLabel: string;
  primaryValue: string;
  secondaryLabel?: string;
  secondaryValue?: string;
  tertiaryLabel?: string;
  tertiaryValue?: string;
}

export interface ClassifiedEditorialSpec {
  label: string;
  value: string;
}

/**
 * Retorna os valores de destaque primordial (Hero Highlights) do anúncio em tipografia marcante.
 * Ex: Viagens (Saída / Retorno / Duração), Hospedagem (Check-in / Check-out / Hóspedes), Veículos (Ano / KM / Câmbio), etc.
 */
export function getClassifiedHeroHighlight(classified: any, selectedDeparture?: any): ClassifiedHeroHighlight | null {
  if (!classified) return null;
  const niche = resolveClassifiedNiche(classified);
  const attrs = classified.attributes || {};

  // 1. Viagens & Pacotes Turísticos
  if (niche.id === "travel" || classified.category === "travel" || classified.category === "viagem") {
    const depDate = selectedDeparture?.departure_date || attrs.departure_date;
    const retDate = selectedDeparture?.return_date || attrs.return_date;
    const datesText = attrs.dates_text;

    const fmt = (d: string) => {
      try {
        const parts = d.split("-");
        if (parts.length === 3) {
          const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
          return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
        }
        return d;
      } catch {
        return d;
      }
    };

    // Duração inteligente
    let durationVal: string | null = null;
    if (attrs.duration_days) {
      const nights = attrs.duration_nights ? ` / ${attrs.duration_nights}N` : "";
      durationVal = `${attrs.duration_days} Dias${nights}`;
    } else if (attrs.duration_text) {
      durationVal = attrs.duration_text;
    } else if (depDate && retDate) {
      try {
        const d1 = new Date(depDate);
        const d2 = new Date(retDate);
        const diffDays = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays > 0) {
          durationVal = `${diffDays + 1} Dias`;
        }
      } catch {}
    }

    if (depDate || retDate) {
      const datesUnified = depDate && retDate
        ? `${fmt(depDate)} a ${fmt(retDate)}`
        : depDate ? `Saída: ${fmt(depDate)}` : `Retorno: ${fmt(retDate)}`;

      const depCity = attrs.departure_city || attrs.flight_details?.departure_city || "";
      const destCity = attrs.destination_city || attrs.destination || attrs.flight_details?.arrival_city || "";

      return {
        primaryLabel: "Período da Viagem",
        primaryValue: durationVal ? `${datesUnified} • ${durationVal}` : datesUnified,
        secondaryLabel: depCity ? "Embarque (Saída)" : undefined,
        secondaryValue: depCity || undefined,
        tertiaryLabel: destCity && destCity.toLowerCase() !== depCity.toLowerCase() ? "Destino" : undefined,
        tertiaryValue: destCity && destCity.toLowerCase() !== depCity.toLowerCase() ? destCity : undefined,
      };
    }
    if (datesText) {
      const depCity = attrs.departure_city || attrs.flight_details?.departure_city || "";
      const destCity = attrs.destination_city || attrs.destination || attrs.flight_details?.arrival_city || "";
      return {
        primaryLabel: "Período da Viagem",
        primaryValue: durationVal ? `${datesText} • ${durationVal}` : datesText,
        secondaryLabel: depCity ? "Embarque (Saída)" : undefined,
        secondaryValue: depCity || undefined,
        tertiaryLabel: destCity && destCity.toLowerCase() !== depCity.toLowerCase() ? "Destino" : undefined,
        tertiaryValue: destCity && destCity.toLowerCase() !== depCity.toLowerCase() ? destCity : undefined,
      };
    }
    return null;
  }

  // 2. Hospedagem & Temporada
  if (niche.id === "hospitality_stay") {
    const checkin = attrs.checkin_time || "14:00";
    const checkout = attrs.checkout_time || "11:00";
    const guests = classified.max_guests || attrs.max_guests;
    return {
      primaryLabel: "Check-in",
      primaryValue: checkin,
      secondaryLabel: "Check-out",
      secondaryValue: checkout,
      tertiaryLabel: guests ? "Capacidade" : undefined,
      tertiaryValue: guests ? `Até ${guests} hóspedes` : undefined,
    };
  }

  // 3. Imóveis (Venda ou Locação)
  if (niche.id === "real_estate_sale" || niche.id === "real_estate_rent") {
    const area = classified.area_sqm || attrs.area_sqm;
    const beds = classified.bedrooms || attrs.bedrooms;
    const parking = attrs.parking_spaces || attrs.parking_spots;
    if (area || beds) {
      return {
        primaryLabel: "Área Útil",
        primaryValue: area ? `${area} m²` : "Sob Consulta",
        secondaryLabel: "Dormitórios",
        secondaryValue: beds ? `${beds} Quarto${Number(beds) > 1 ? "s" : ""}` : "Sob Consulta",
        tertiaryLabel: parking ? "Vagas" : undefined,
        tertiaryValue: parking ? `${parking} Vaga${Number(parking) > 1 ? "s" : ""}` : undefined,
      };
    }
  }

  // 4. Veículos
  if (niche.id === "vehicle") {
    const year = attrs.year_fab || attrs.year_model ? `${attrs.year_fab || ""}/${attrs.year_model || ""}` : null;
    const km = attrs.mileage_km !== undefined ? `${Number(attrs.mileage_km).toLocaleString("pt-BR")} km` : null;
    const trans = attrs.transmission || null;
    if (year || km) {
      return {
        primaryLabel: "Ano / Mod.",
        primaryValue: year || "Não Informado",
        secondaryLabel: "Quilometragem",
        secondaryValue: km || "0 km (Novo)",
        tertiaryLabel: trans ? "Câmbio" : undefined,
        tertiaryValue: trans || undefined,
      };
    }
  }

  // 5. Vagas de Emprego
  if (niche.id === "job") {
    const reg = getRegimeLabel(attrs.regime);
    const model = getWorkplaceModelLabel(attrs.work_model) || attrs.work_schedule;
    const salary = attrs.salary_range || null;
    if (reg || model) {
      return {
        primaryLabel: "Regime",
        primaryValue: reg || "CLT",
        secondaryLabel: "Modelo",
        secondaryValue: model || "Integral",
        tertiaryLabel: salary ? "Remuneração" : undefined,
        tertiaryValue: salary || undefined,
      };
    }
  }

  // 6. Serviços
  if (niche.id === "service") {
    const duration = classified.service_duration_minutes ? `${classified.service_duration_minutes} min` : (attrs.estimated_days ? `${attrs.estimated_days} dias` : null);
    const warranty = attrs.warranty_days ? `${attrs.warranty_days} dias` : null;
    const modality = attrs.modality ? (attrs.modality === "remoto" ? "Online" : (attrs.modality === "domicilio" ? "A Domicílio" : "Presencial")) : null;
    if (duration || warranty) {
      return {
        primaryLabel: "Prazo Médio",
        primaryValue: duration || "A Combinar",
        secondaryLabel: "Garantia",
        secondaryValue: warranty || "Garantia Waesy",
        tertiaryLabel: modality ? "Atendimento" : undefined,
        tertiaryValue: modality || undefined,
      };
    }
  }

  // 7. Equipamentos
  if (niche.id === "equipment") {
    const period = attrs.equipment_period === "mensal" ? "Locação Mensal" : attrs.equipment_period === "evento" ? "Por Evento" : "Diária (24h)";
    const deposit = attrs.deposit_cents ? formatMoney(attrs.deposit_cents) : "Sem Caução";
    return {
      primaryLabel: "Período Base",
      primaryValue: period,
      secondaryLabel: "Caução / Garantia",
      secondaryValue: deposit,
    };
  }

  // 8. Produtos Digitais
  if (niche.id === "digital") {
    const fmt = attrs.digital_file_type ? attrs.digital_file_type.toUpperCase() : "DOWNLOAD";
    return {
      primaryLabel: "Formato",
      primaryValue: fmt,
      secondaryLabel: "Acesso",
      secondaryValue: "Download Imediato",
    };
  }

  // 9. Assinaturas Recorrentes
  if (niche.id === "subscription") {
    const cycle = attrs.subscription_cycle === "anual" ? "Plano Anual" : "Mensalidade";
    const policy = attrs.cancellation_policy || (attrs.no_commitment ? "Sem Fidelidade" : "Recorrente");
    return {
      primaryLabel: "Ciclo de Cobrança",
      primaryValue: cycle,
      secondaryLabel: "Fidelidade",
      secondaryValue: policy,
    };
  }

  // 10. Doações Solidárias
  if (niche.id === "donation") {
    return {
      primaryLabel: "Ação Solidária",
      primaryValue: "100% Gratuito",
      secondaryLabel: "Retirada",
      secondaryValue: attrs.delivery_mode === "pickup" ? "No Local" : "A Combinar",
    };
  }

  // 11. Negócios & M&A
  if (niche.id === "business") {
    const revenue = attrs.monthly_revenue_cents ? formatMoney(attrs.monthly_revenue_cents) : null;
    const type = attrs.business_type || "Ponto Ativo";
    if (revenue) {
      return {
        primaryLabel: "Faturamento Mensal",
        primaryValue: revenue,
        secondaryLabel: "Modalidade",
        secondaryValue: type,
      };
    }
  }

  // 12. Gastronomia
  if (niche.id === "food") {
    const prep = attrs.preparation_time_minutes ? `${attrs.preparation_time_minutes} min` : "Artesanal";
    return {
      primaryLabel: "Tempo de Preparo",
      primaryValue: prep,
      secondaryLabel: "Entrega / Retirada",
      secondaryValue: attrs.delivery_type || "Pronta Entrega",
    };
  }

  return null;
}

/**
 * Retorna as especificações essenciais no formato minimalista (sem pills/badges).
 * Ex: Duração, Regime, Vagas para viagens; Banheiros, Condomínio, IPTU para imóveis, etc.
 */
export function getClassifiedEditorialSpecs(classified: any): ClassifiedEditorialSpec[] {
  if (!classified) return [];
  const niche = resolveClassifiedNiche(classified);
  const attrs = classified.attributes || {};
  const specs: ClassifiedEditorialSpec[] = [];
  // Eventos
  if (niche.id === "event") {
    if (attrs.event_time) specs.push({ label: "Horário", value: String(attrs.event_time) });
    if (attrs.age_rating) specs.push({ label: "Classificação", value: String(attrs.age_rating) });
    if (attrs.ticket_tier) specs.push({ label: "Setor / Lote", value: String(attrs.ticket_tier) });
    if (attrs.event_format) specs.push({ label: "Modalidade", value: attrs.event_format === "online" ? "Evento Online" : "Presencial" });
    return specs;
  }

  // Agro
  if (niche.id === "agri") {
    if (attrs.power_cv) specs.push({ label: "Potência", value: `${attrs.power_cv} CV` });
    if (attrs.implement_type) specs.push({ label: "Implemento", value: String(attrs.implement_type) });
    if (attrs.cabin_type) specs.push({ label: "Cabine", value: attrs.cabin_type === "cabin" ? "Cabinado c/ Ar" : "Plataformado" });
    return specs;
  }



  // 1. Viagens
  if (niche.id === "travel" || classified.category === "travel" || classified.category === "viagem") {
    const hasDates = !!(attrs.departure_date || attrs.return_date || attrs.dates_text);
    // Somente adiciona Duração aqui se NÃO houver datas (pois com datas ela já está na tríade superior de Hero Highlight)
    if (!hasDates) {
      if (attrs.duration_days) {
        const nights = attrs.duration_nights ? ` / ${attrs.duration_nights}N` : "";
        specs.push({ label: "Duração", value: `${attrs.duration_days} Dias${nights}` });
      } else if (attrs.duration_text) {
        specs.push({ label: "Duração", value: attrs.duration_text });
      }
    }

    // Modalidade de Transporte
    const transport = attrs.flight_details?.transport_type || attrs.transport_type;
    if (transport) {
      const transLabel = transport === "bus" || transport === "terrestre"
        ? "Ônibus Leito / Terrestre"
        : (transport === "airplane" || transport === "aereo"
          ? "Aéreo Incluso"
          : (transport === "cruise" || transport === "cruzeiro" ? "Cruzeiro Marítimo" : transport));
      specs.push({ label: "Transporte", value: transLabel });
    }

    if (attrs.meal_regime_label || attrs.meal_regime) {
      specs.push({ label: "Regime", value: attrs.meal_regime_label || attrs.meal_regime });
    } else if (attrs.meals_included) {
      specs.push({ label: "Regime", value: "Refeições Inclusas" });
    }

    if (attrs.available_slots) {
      specs.push({ label: "Vagas", value: `${attrs.available_slots} disponível(is)` });
    } else if (attrs.slots_text) {
      specs.push({ label: "Vagas", value: attrs.slots_text });
    }
    return specs;
  }

  // 2. Hospedagem
  if (niche.id === "hospitality_stay") {
    const guests = classified.max_guests || attrs.max_guests;
    if (guests) specs.push({ label: "Capacidade", value: `Até ${guests} Hóspedes` });
    if (classified.bedrooms) specs.push({ label: "Quartos", value: `${classified.bedrooms} Quarto(s)` });
    if (attrs.bathrooms) specs.push({ label: "Banheiros", value: `${attrs.bathrooms} Banheiro(s)` });
    if (attrs.pet_friendly) specs.push({ label: "Animais", value: "Aceita Pets" });
    return specs;
  }

  // 3. Imóveis
  if (niche.id === "real_estate_sale" || niche.id === "real_estate_rent") {
    if (attrs.bathrooms) specs.push({ label: "Banheiros", value: `${attrs.bathrooms} Banheiro(s)` });
    if (attrs.parking_spaces) specs.push({ label: "Garagem", value: `${attrs.parking_spaces} Vaga(s)` });
    if (attrs.condo_fee_cents) specs.push({ label: "Condomínio", value: `${formatMoney(attrs.condo_fee_cents)}/mês` });
    if (attrs.iptu_cents) specs.push({ label: "IPTU", value: `${formatMoney(attrs.iptu_cents)}/ano` });
    if (attrs.furnished) specs.push({ label: "Mobiliário", value: attrs.furnished === "sim" ? "100% Mobiliado" : "Semi-Mobiliado" });
    return specs;
  }

  // 4. Veículos
  if (niche.id === "vehicle") {
    if (attrs.transmission) specs.push({ label: "Câmbio", value: attrs.transmission });
    if (attrs.fuel) specs.push({ label: "Combustível", value: attrs.fuel });
    if (attrs.color) specs.push({ label: "Cor", value: attrs.color });
    if (attrs.plate_final) specs.push({ label: "Placa", value: `Final ${attrs.plate_final}` });
    if (attrs.ipva_pago) specs.push({ label: "IPVA", value: "2026 Pago" });
    return specs;
  }

  // 5. Vagas
  if (niche.id === "job") {
    if (attrs.salary_range) specs.push({ label: "Faixa Salarial", value: attrs.salary_range });
    if (attrs.min_education) specs.push({ label: "Escolaridade", value: getEducationLabel(attrs.min_education) });
    if (attrs.experience_level) specs.push({ label: "Experiência", value: getExperienceLabel(attrs.experience_level) });
    return specs;
  }

  // 6. Serviços
  if (niche.id === "service") {
    if (attrs.modality) specs.push({ label: "Atendimento", value: attrs.modality === "domicilio" ? "A Domicílio" : (attrs.modality === "remoto" ? "Online / Remoto" : "Presencial") });
    if (attrs.free_quote) specs.push({ label: "Orçamento", value: "Gratuito" });
    if (attrs.business_hours) specs.push({ label: "Horário", value: attrs.business_hours });
    return specs;
  }

  // 7. Equipamentos
  if (niche.id === "equipment") {
    if (attrs.operator_included !== undefined) specs.push({ label: "Operador", value: attrs.operator_included ? "Incluso" : "Por Conta do Cliente" });
    if (attrs.delivery_available !== undefined) specs.push({ label: "Logística", value: attrs.delivery_available ? "Entrega no Local" : "Retirada no Balcão" });
    return specs;
  }

  // 8. Assinaturas
  if (niche.id === "subscription") {
    if (attrs.trial_days && Number(attrs.trial_days) > 0) specs.push({ label: "Período Teste", value: `${attrs.trial_days} dias grátis` });
    if (attrs.no_setup_fee) specs.push({ label: "Adesão", value: "Sem Taxa de Matrícula" });
    return specs;
  }

  // 9. Digital
  if (niche.id === "digital") {
    if (attrs.file_size || attrs.digital_file_size_bytes) {
      const sz = attrs.digital_file_size_bytes ? `${(attrs.digital_file_size_bytes / (1024 * 1024)).toFixed(1)} MB` : attrs.file_size;
      specs.push({ label: "Tamanho", value: sz });
    }
    if (attrs.digital_download_limit) specs.push({ label: "Tentativas", value: `Até ${attrs.digital_download_limit} downloads` });
    return specs;
  }

  return specs;
}

/**
 * Retorna o rótulo semântico exato e específico para a Ação Primária (CTA) de conversão.
 * No nicho de Turismo, inclui o modal específico: Terrestre, Aéreo, Cruzeiro, Multimodal, etc.
 */
export function getClassifiedPrimaryCtaLabel(classified: any): string {
  if (!classified) return "Comprar Agora";
  const niche = resolveClassifiedNiche(classified);
  const attrs = classified.attributes || {};
  const flightDetails = attrs.flight_details || {};
  const transportType = (flightDetails.transport_type || attrs.transport_type || "").toLowerCase();

  if (niche.id === "travel" || classified.category === "travel" || classified.category === "viagem") {
    if (transportType === "bus" || transportType === "terrestre") return "Reservar Pacote Terrestre";
    if (transportType === "airplane" || transportType === "aereo") return "Reservar Pacote Aéreo";
    if (transportType === "cruise" || transportType === "cruzeiro") return "Reservar Cruzeiro";
    if (transportType === "combo" || transportType === "misto") return "Reservar Pacote Multimodal";
    if (transportType === "train") return "Reservar Roteiro Ferroviário";
    if (transportType === "hotel_only") return "Reservar Pacote de Hospedagem";
    return "Reservar Pacote";
  }

  if (niche.id === "hospitality_stay") return "Reservar Estadia";
  if (niche.id === "real_estate_sale") return "Agendar Visita ao Imóvel";
  if (niche.id === "real_estate_rent") return "Agendar Visita / Alugar";
  if (niche.id === "vehicle") return "Agendar Test-Drive";
  if (niche.id === "event") return "Garantir Ingresso";
  if (niche.id === "agri") return "Agendar Vistoria no Campo";
  if (niche.id === "job") return "Candidatar-se à Vaga";
  if (niche.id === "service") return "Solicitar Orçamento";
  if (niche.id === "equipment") return "Solicitar Locação";
  if (niche.id === "digital") return "Baixar Arquivo";
  if (niche.id === "subscription") return "Assinar Plano";
  if (niche.id === "donation" || attrs.is_donation) return "Solicitar Doação";
  if (niche.id === "business") return "Solicitar Dossiê Executivo";
  if (niche.id === "food") return "Fazer Pedido";

  return Number(classified.price_cents || 0) > 0 ? "Comprar Agora" : "Fazer Proposta";
}

/**
 * Retorna as perguntas de qualificação e configuração padrão do fluxo de interesse (Onboarding / Lead Inquiry)
 * estritamente customizadas e personalizadas por nicho semântico.
 * 
 * Regra Inviolável (Anti-Generalização):
 * - NUNCA perguntar sobre entrada/permuta/veículo para Turismo, Gastronomia, Doações, Vagas, Assinaturas ou Serviços.
 * - Cada nicho deve refletir seu processo real de decisão e compra.
 */
export function getNicheDefaultInquiryConfig(nicheIdOrClassified: string | any, options?: { acceptsTrade?: boolean }): {
  title: string;
  subtitle: string;
  questions: Array<{
    id: string;
    label: string;
    type: "text" | "phone" | "select" | "checkbox" | "textarea";
    required?: boolean;
    options?: string[];
    placeholder?: string;
  }>;
} {
  const nicheKey = typeof nicheIdOrClassified === "string" 
    ? nicheIdOrClassified.toLowerCase() 
    : resolveClassifiedNiche(nicheIdOrClassified).id;
  // Eventos & Shows
  if (nicheKey === "event" || nicheKey === "evento" || nicheKey === "show") {
    return {
      title: "Reserva de Ingressos & Dúvidas",
      subtitle: "Informe seus dados para tirar dúvidas sobre o evento, lotes ou ingressos em grupo.",
      questions: [
        {
          id: "q1",
          label: "Quantos ingressos você precisa?",
          type: "select",
          options: ["1 ingresso (Individual)", "2 ingressos (Par)", "3 a 5 ingressos", "Grupo grande (6 ou mais)"],
          required: true,
        },
        {
          id: "q2",
          label: "Qual setor ou lote de preferência?",
          type: "select",
          options: ["Pista / Geral", "Área VIP / Frontstage", "Camarote / Mezanino", "Mesa / Reservado"],
          required: false,
        },
        {
          id: "q3",
          label: "Dúvidas sobre o evento, acessibilidade ou camarotes",
          type: "textarea",
          placeholder: "Digite suas dúvidas sobre censura, horários, acesso...",
          required: false,
        },
      ],
    };
  }

  // Agro & Maquinário
  if (nicheKey === "agri" || nicheKey === "agro" || nicheKey === "maquinario") {
    return {
      title: "Interesse no Maquinário / Equipamento Agro",
      subtitle: "Preencha para agendar vistoria no campo ou solicitar proposta comercial.",
      questions: [
        {
          id: "q1",
          label: "Qual seu prazo para fechar negócio?",
          type: "select",
          options: ["Imediato / Início de safra", "Próximos 30 dias", "Planejamento futuro"],
          required: true,
        },
        {
          id: "q2",
          label: "Forma de pagamento pretendida",
          type: "select",
          options: ["Recurso próprio / À vista", "Financiamento agro / Pronaf / Moderfrota", "Troca / Permuta com gado ou grãos", "Carta de consórcio contemplada"],
          required: true,
        },
        {
          id: "q3",
          label: "Deseja agendar vistoria técnica na propriedade?",
          type: "select",
          options: ["Sim, vistoria presencial", "Prefiro receber vídeos do funcionamento primeiro", "Apenas tirar dúvidas"],
          required: false,
        },
        {
          id: "q4",
          label: "Mensagem ou detalhes da proposta",
          type: "textarea",
          placeholder: "Descreva sua região, dúvida sobre o maquinário ou proposta...",
          required: false,
        },
      ],
    };
  }



  // 1. Viagem / Turismo
  if (nicheKey === "travel" || nicheKey === "viagem" || nicheKey === "turismo") {
    return {
      title: "Reserva & Atendimento do Pacote",
      subtitle: "Informe seus dados e preferências para confirmarmos vagas e disponibilidade da viagem.",
      questions: [
        {
          id: "q1",
          label: "Quantas vagas ou passageiros viajarão?",
          type: "select",
          options: ["1 pessoa (Individual)", "2 pessoas (Casal / Dupla)", "3 a 4 pessoas (Família)", "5 ou mais (Grupo)"],
          required: true,
        },
        {
          id: "q2",
          label: "Qual a data ou período de embarque de sua preferência?",
          type: "select",
          options: ["Data principal divulgada no anúncio", "Próximo final de semana", "Próximo mês / Férias", "Consultar outras datas"],
          required: true,
        },
        {
          id: "q3",
          label: "Dúvidas sobre roteiro, embarque ou solicitações especiais",
          type: "textarea",
          placeholder: "Ex: Embarque com crianças, alimentação especial, preferência de quarto ou assento...",
          required: false,
        },
      ],
    };
  }

  // 2. Hospedagem & Temporada
  if (nicheKey === "hospitality_stay" || nicheKey === "hospedagem" || nicheKey === "temporada") {
    return {
      title: "Consulta de Disponibilidade & Estadia",
      subtitle: "Preencha para verificar disponibilidade do imóvel e receber cotação personalizada.",
      questions: [
        {
          id: "q1",
          label: "Quantos hóspedes (adultos e crianças)?",
          type: "select",
          options: ["1 a 2 hóspedes", "3 a 4 hóspedes", "5 a 8 hóspedes", "Mais de 8 hóspedes"],
          required: true,
        },
        {
          id: "q2",
          label: "Qual o período pretendido para estadia?",
          type: "select",
          options: ["Próximo final de semana", "Feriado prolongado", "Férias / Temporada", "Datas sob consulta"],
          required: true,
        },
        {
          id: "q3",
          label: "Informações adicionais ou necessidades",
          type: "textarea",
          placeholder: "Ex: Viajando com pets, horário previsto de check-in, necessidade de berço...",
          required: false,
        },
      ],
    };
  }

  // 3. Imóveis — Venda
  if (nicheKey === "real_estate_sale" || nicheKey === "imovel") {
    const hasTrade = options?.acceptsTrade ?? false;
    const questions: any[] = [
      {
        id: "q1",
        label: "Qual seu prazo para fechar negócio ou mudar?",
        type: "select",
        options: ["Imediato / Este mês", "Próximos 3 a 6 meses", "Planejamento / Investimento futuro"],
        required: true,
      },
      {
        id: "q2",
        label: "Qual a forma de pagamento pretendida?",
        type: "select",
        options: hasTrade 
          ? ["Recurso próprio / À vista", "Financiamento bancário / FGTS", "Possuo imóvel ou veículo para permuta", "Carta de crédito / Consórcio"]
          : ["Recurso próprio / À vista", "Financiamento bancário / FGTS", "Carta de crédito / Consórcio"],
        required: true,
      },
      {
        id: "q3",
        label: "Deseja agendar uma visita presencial?",
        type: "select",
        options: ["Sim, durante a semana em horário comercial", "Sim, final de semana", "Apenas tirar dúvidas por enquanto"],
        required: false,
      },
      {
        id: "q4",
        label: "Mensagem ou proposta personalizada",
        type: "textarea",
        placeholder: "Descreva sua dúvida, proposta ou melhor horário para contato...",
        required: false,
      },
    ];
    return {
      title: "Tenho Interesse neste Imóvel",
      subtitle: "Preencha para receber atendimento com corretor ou agendar sua visita.",
      questions,
    };
  }

  // 4. Imóveis — Locação
  if (nicheKey === "real_estate_rent") {
    return {
      title: "Interesse em Locação",
      subtitle: "Envie suas preferências para agendar visita e conhecer as condições de locação.",
      questions: [
        {
          id: "q1",
          label: "Para quando pretende mudar?",
          type: "select",
          options: ["Imediato / Próximos 15 dias", "Próximo mês", "Apenas pesquisando valores"],
          required: true,
        },
        {
          id: "q2",
          label: "Garantia locatícia de preferência",
          type: "select",
          options: ["Seguro Fiança", "Caução", "Fiador", "A combinar com o proprietário"],
          required: true,
        },
        {
          id: "q3",
          label: "Deseja agendar visita?",
          type: "select",
          options: ["Sim, quanto antes", "Prefiro receber vídeo ou fotos adicionais primeiro", "Apenas tirar dúvidas"],
          required: false,
        },
      ],
    };
  }

  // 5. Veículos & Automotivo
  if (nicheKey === "vehicle" || nicheKey === "veiculo") {
    const hasTrade = options?.acceptsTrade ?? true;
    return {
      title: "Interesse no Veículo",
      subtitle: "Envie seus dados para agendar test-drive, simular financiamento ou fazer proposta.",
      questions: [
        {
          id: "q1",
          label: "Qual seu prazo para fechar negócio?",
          type: "select",
          options: ["Imediato / Esta semana", "Próximos 15 a 30 dias", "Pesquisando opções"],
          required: true,
        },
        {
          id: "q2",
          label: "Como pretende realizar a compra?",
          type: "select",
          options: hasTrade
            ? ["Pagamento à vista (PIX / Transferência)", "Financiamento bancário", "Tenho veículo para entrar na troca", "Consórcio contemplado"]
            : ["Pagamento à vista (PIX / Transferência)", "Financiamento bancário", "Consórcio contemplado"],
          required: true,
        },
        {
          id: "q3",
          label: "Deseja agendar test-drive ou vistoria?",
          type: "select",
          options: ["Sim, gostaria de ver o veículo pessoalmente", "Gostaria de simular as parcelas primeiro", "Apenas proposta direta"],
          required: false,
        },
        {
          id: "q4",
          label: "Mensagem ou detalhes da proposta",
          type: "textarea",
          placeholder: "Ex: Dados do veículo de troca (modelo/ano) ou melhor horário para ligação...",
          required: false,
        },
      ],
    };
  }

  // 6. Serviços & Profissionais Autônomos
  if (nicheKey === "service" || nicheKey === "servico") {
    return {
      title: "Solicitação de Orçamento & Atendimento",
      subtitle: "Descreva a sua necessidade para que o profissional prepare um orçamento sem compromisso.",
      questions: [
        {
          id: "q1",
          label: "Para quando você precisa do serviço?",
          type: "select",
          options: ["Urgente / Hoje mesmo", "Esta semana", "Próximas 2 semanas", "Apenas cotação futura"],
          required: true,
        },
        {
          id: "q2",
          label: "Onde o serviço será realizado?",
          type: "select",
          options: ["No meu endereço / Domicílio", "No estabelecimento do profissional", "Remoto / Online"],
          required: true,
        },
        {
          id: "q3",
          label: "Descreva o que precisa ser feito",
          type: "textarea",
          placeholder: "Detalhe o serviço, medidas, problemas ou dúvidas para agilizar o orçamento...",
          required: true,
        },
      ],
    };
  }

  // 7. Equipamentos / Locação
  if (nicheKey === "equipment" || nicheKey === "equipamento") {
    return {
      title: "Solicitação de Locação de Equipamento",
      subtitle: "Informe as datas e o local para cálculo da diária e frete.",
      questions: [
        {
          id: "q1",
          label: "Por quantos dias precisará do equipamento?",
          type: "select",
          options: ["1 diária", "Fim de semana (2 a 3 dias)", "1 semana", "15 a 30 dias (Mensal)"],
          required: true,
        },
        {
          id: "q2",
          label: "Necessita de entrega e retirada no local?",
          type: "select",
          options: ["Sim, solicitar frete / entrega na obra ou evento", "Não, farei a retirada no balcão"],
          required: true,
        },
        {
          id: "q3",
          label: "Observações ou data prevista",
          type: "textarea",
          placeholder: "Informe a data do evento/serviço e endereço se houver entrega...",
          required: false,
        },
      ],
    };
  }

  // 8. Gastronomia / Alimentação
  if (nicheKey === "food" || nicheKey === "gastronomia" || nicheKey === "alimentacao") {
    return {
      title: "Pedido & Encomenda Gastronômica",
      subtitle: "Envie seus dados e preferências para confirmar pedido ou encomenda especial.",
      questions: [
        {
          id: "q1",
          label: "Forma de recebimento desejada",
          type: "select",
          options: ["Entrega rápida (Delivery)", "Retirada no balcão", "Consumo no local"],
          required: true,
        },
        {
          id: "q2",
          label: "Para quando é o pedido?",
          type: "select",
          options: ["Para agora (Pronta entrega)", "Agendado para hoje mais tarde", "Encomenda para outra data"],
          required: true,
        },
        {
          id: "q3",
          label: "Observações, ponto de preparo ou restrições alimentares",
          type: "textarea",
          placeholder: "Ex: Sem cebola, ponto da carne, troco para quanto ou horário de retirada...",
          required: false,
        },
      ],
    };
  }

  // 9. Vagas de Emprego
  if (nicheKey === "job" || nicheKey === "vaga" || nicheKey === "emprego") {
    return {
      title: "Candidatura à Vaga de Emprego",
      subtitle: "Preencha suas informações para que o recrutador analise seu perfil profissional.",
      questions: [
        {
          id: "q1",
          label: "Qual sua disponibilidade para início?",
          type: "select",
          options: ["Imediato", "Em 15 dias (cumprindo aviso)", "A combinar"],
          required: true,
        },
        {
          id: "q2",
          label: "Possui experiência comprovada na função?",
          type: "select",
          options: ["Sim, mais de 2 anos", "Sim, entre 6 meses e 2 anos", "Pouca experiência, mas busco oportunidade", "Primeiro emprego na área"],
          required: true,
        },
        {
          id: "q3",
          label: "Resumo profissional ou link do currículo / LinkedIn",
          type: "textarea",
          placeholder: "Conte brevemente sobre suas principais experiências ou cole o link do seu currículo...",
          required: true,
        },
      ],
    };
  }

  // 10. Doações Solidárias
  if (nicheKey === "donation" || nicheKey === "doacao") {
    return {
      title: "Solicitação de Doação Solidária",
      subtitle: "Este item é 100% gratuito. Combine a retirada com respeito e pontualidade.",
      questions: [
        {
          id: "q1",
          label: "Você tem como buscar o item no local?",
          type: "select",
          options: ["Sim, posso retirar pessoalmente", "Posso enviar um entregador / frete por minha conta", "A combinar com o doador"],
          required: true,
        },
        {
          id: "q2",
          label: "Quando você pode fazer a retirada?",
          type: "select",
          options: ["Hoje mesmo", "Amanhã", "Final de semana", "A combinar"],
          required: true,
        },
        {
          id: "q3",
          label: "Mensagem para o doador",
          type: "textarea",
          placeholder: "Apresente-se com gentileza e combine os detalhes...",
          required: false,
        },
      ],
    };
  }

  // 11. Negócios, Empresas & M&A
  if (nicheKey === "business" || nicheKey === "negocios" || nicheKey === "empresa") {
    return {
      title: "Solicitação de Informações do Negócio",
      subtitle: "Envie sua manifestação de interesse para receber o dossiê confidencial do empreendimento.",
      questions: [
        {
          id: "q1",
          label: "Qual seu perfil como investidor ou comprador?",
          type: "select",
          options: ["Investidor / Empreendedor individual", "Empresa buscando expansão / M&A", "Grupo de investimentos / Fundo", "Apenas avaliando mercado"],
          required: true,
        },
        {
          id: "q2",
          label: "Capacidade de aporte e pagamento",
          type: "select",
          options: ["Recurso próprio disponível", "Busco financiamento / Linhas de crédito", "Tenho imóvel comercial como parte do pagamento", "A definir"],
          required: true,
        },
        {
          id: "q3",
          label: "Mensagem ou dúvidas preliminares",
          type: "textarea",
          placeholder: "Descreva seu interesse, se já atua no ramo e disponibilidade para reunião confidencial...",
          required: false,
        },
      ],
    };
  }

  // 12. Padrão: Desapegos & Produtos Físicos (Geral)
  const acceptsTrade = options?.acceptsTrade ?? false;
  const questions: Array<{
    id: string;
    label: string;
    type: "text" | "phone" | "select" | "checkbox" | "textarea";
    required?: boolean;
    options?: string[];
    placeholder?: string;
  }> = [
    {
      id: "q1",
      label: "Qual seu prazo para fechar negócio?",
      type: "select",
      options: ["Imediato / Esta semana", "Próximos 15 dias", "Apenas pesquisando valores"],
      required: true,
    },
    ...(acceptsTrade
      ? [{
          id: "q2",
          label: "Gostaria de avaliar permuta ou troca?",
          type: "select" as const,
          options: ["Não, pagamento integral à vista", "Sim, gostaria de propor troca"],
          required: false,
        }]
      : []),
    {
      id: "q3",
      label: "Mensagem ou proposta personalizada",
      type: "textarea",
      placeholder: "Descreva sua dúvida, proposta ou melhor horário para contato...",
      required: false,
    },
  ];

  return {
    title: "Tenho Interesse neste Produto",
    subtitle: "Responda algumas perguntas rápidas para receber atendimento ou proposta personalizada.",
    questions,
  };
}

export interface NicheTabLabels {
  overviewTab: string;
  specsTab: string;
  mediaTab: string;
  sellerTab: string;
  actionTab: string;
}

export function getNicheTabLabels(nicheOrClassified: any): NicheTabLabels {
  const nicheId = typeof nicheOrClassified === "string" 
    ? nicheOrClassified 
    : resolveClassifiedNiche(nicheOrClassified).id;

  switch (nicheId) {
    case "hospitality_stay":
      return {
        overviewTab: "Infos da Estadia",
        specsTab: "Comodidades & Regras",
        mediaTab: "Fotos & Ambientes",
        sellerTab: "Anfitrião / Pousada",
        actionTab: "Reservar Diárias",
      };
    case "real_estate_sale":
      return {
        overviewTab: "Detalhes do Imóvel",
        specsTab: "Ficha do Imóvel",
        mediaTab: "Fotos do Imóvel",
        sellerTab: "Corretor / Imobiliária",
        actionTab: "Agendar Visita",
      };
    case "real_estate_rent":
      return {
        overviewTab: "Detalhes da Locação",
        specsTab: "Ficha de Locação",
        mediaTab: "Fotos do Imóvel",
        sellerTab: "Locador / Imobiliária",
        actionTab: "Agendar Visita",
      };
    case "vehicle":
      return {
        overviewTab: "Detalhes do Veículo",
        specsTab: "Ficha Técnica",
        mediaTab: "Fotos & Laudo",
        sellerTab: "Vendedor / Loja",
        actionTab: "Agendar Test Drive",
      };
    case "agri":
      return {
        overviewTab: "Detalhes do Maquinário",
        specsTab: "Ficha Técnica Agro",
        mediaTab: "Fotos do Maquinário",
        sellerTab: "Vendedor / Revenda Agro",
        actionTab: "Agendar Vistoria",
      };
    case "service":
      return {
        overviewTab: "Detalhes do Serviço",
        specsTab: "Escopo & Prazos",
        mediaTab: "Portfólio / Fotos",
        sellerTab: "Profissional / Prestador",
        actionTab: "Solicitar Orçamento",
      };
    case "job":
      return {
        overviewTab: "Detalhes da Vaga",
        specsTab: "Requisitos & Atividades",
        mediaTab: "Fotos da Empresa",
        sellerTab: "Sobre a Empresa",
        actionTab: "Candidatar-se",
      };
    case "event":
      return {
        overviewTab: "Programação & Ingressos",
        specsTab: "Informações do Evento",
        mediaTab: "Fotos & Atrações",
        sellerTab: "Organizador do Evento",
        actionTab: "Garantir Ingresso",
      };
    case "business":
      return {
        overviewTab: "Sobre o Negócio",
        specsTab: "Métricas & DRE",
        mediaTab: "Fotos do Ponto",
        sellerTab: "Sócio / Proprietário",
        actionTab: "Tenho Interesse",
      };
    case "travel":
      return {
        overviewTab: "Infos do Pacote",
        specsTab: "Roteiro & Inclusos",
        mediaTab: "Fotos do Destino",
        sellerTab: "Agência / Operadora",
        actionTab: "Reservar Vagas",
      };
    case "equipment":
      return {
        overviewTab: "Detalhes da Locação",
        specsTab: "Ficha do Equipamento",
        mediaTab: "Fotos do Item",
        sellerTab: "Locadora / Proprietário",
        actionTab: "Reservar Equipamento",
      };
    case "donation":
      return {
        overviewTab: "Detalhes da Doação",
        specsTab: "Informações do Item",
        mediaTab: "Fotos do Item",
        sellerTab: "Doador Solidário",
        actionTab: "Solicitar Doação",
      };
    case "food":
      return {
        overviewTab: "Detalhes do Cardápio",
        specsTab: "Ingredientes & Porções",
        mediaTab: "Fotos do Prato",
        sellerTab: "Cozinha / Estabelecimento",
        actionTab: "Fazer Pedido",
      };
    case "pharmacy":
      return {
        overviewTab: "Especificações & Saúde",
        specsTab: "Bula & Orientações",
        mediaTab: "Fotos do Produto",
        sellerTab: "Farmácia / Distribuidor",
        actionTab: "Comprar",
      };
    case "digital":
      return {
        overviewTab: "Conteúdo Digital",
        specsTab: "Requisitos & Arquivos",
        mediaTab: "Prévia / Capturas",
        sellerTab: "Autor / Criador",
        actionTab: "Baixar Arquivo",
      };
    case "subscription":
      return {
        overviewTab: "Benefícios do Plano",
        specsTab: "Recursos Inclusos",
        mediaTab: "Fotos & Vantagens",
        sellerTab: "Clube / Fornecedor",
        actionTab: "Assinar Plano",
      };
    case "market":
      return {
        overviewTab: "Detalhes do Produto",
        specsTab: "Ficha Nutricional & Origem",
        mediaTab: "Fotos do Produto",
        sellerTab: "Mercado / Estabelecimento",
        actionTab: "Adicionar à Cesta",
      };
    case "goods":
    default:
      return {
        overviewTab: "Detalhes do Item",
        specsTab: "Especificações",
        mediaTab: "Fotos do Produto",
        sellerTab: "Anunciante",
        actionTab: "Comprar",
      };
  }
}
