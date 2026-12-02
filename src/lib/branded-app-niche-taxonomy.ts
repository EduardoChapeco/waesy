/**
 * branded-app-niche-taxonomy.ts — SSOT de Terminologia, Módulos e Documentos por Nicho no App Próprio
 *
 * Garante que cada App Oficial (/app/:slug) fale exatamente a língua do seu nicho
 * sem misturar rótulos genéricos ou vazar terminologia de outros segmentos.
 */

import type { BrandedAppTemplateId } from "@/types/branded-app";

export type PortalModuleKey =
  | "trips"
  | "proposals"
  | "orders"
  | "appointments"
  | "tickets"
  | "contracts"
  | "receivables"
  | "profile"
  | "support_tickets"
  | "coupons"
  | "gift_cards";

export interface BrandedAppNicheTaxonomy {
  templateId: BrandedAppTemplateId;
  catalogTabLabel: string;
  catalogSubtitle: string;
  portalTabLabel: string;
  portalTitle: string;
  portalSubtitle: string;
  emptyPortalDescription: string;
  moduleLabels: Record<PortalModuleKey, { title: string; subtitle: string }>;
  moduleOrder: PortalModuleKey[];
  documentTypes: Array<{ value: string; label: string }>;
  catalogEntityLabels: {
    products: string;
    services: string;
    tourism: string;
    events: string;
    classifieds: string;
  };
}

const TOURISM_NICHE_ALIASES = new Set([
  "tourism",
  "turismo",
  "agencia_viagens",
  "agencia_de_viagens",
  "viagens",
  "travel",
  "hospedagem",
  "hotel",
  "hotelaria",
  "pousada",
]);

const DELIVERY_NICHE_ALIASES = new Set([
  "gastronomy",
  "gastronomia",
  "alimentacao",
  "restaurante",
  "delivery",
  "lanchonete",
  "pizzaria",
  "mercado",
  "supermercado",
  "supermercado_delivery",
  "market_perishables",
  "food",
  "bebidas",
  "acougue",
]);

const SERVICES_NICHE_ALIASES = new Set([
  "beauty_salon",
  "barbershop",
  "healthcare",
  "aesthetics_clinic",
  "dental",
  "psychology",
  "services",
  "law_firm",
  "accounting",
  "servicos",
  "saude",
  "beleza",
  "salao",
  "salao_beleza",
  "barbearia",
  "clinica",
  "estetica",
  "odontologia",
  "psicologia",
  "advocacia",
  "contabilidade",
  "agendamento",
]);

const EVENTS_NICHE_ALIASES = new Set([
  "events",
  "eventos",
  "show",
  "shows",
  "ingressos",
  "passhub",
]);

function normalizeNicheKey(primaryNicheId?: string | null): string {
  return String(primaryNicheId || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function resolveBrandedAppNicheTaxonomy(
  templateId: BrandedAppTemplateId,
  primaryNicheId?: string | null,
): BrandedAppNicheTaxonomy {
  const niche = normalizeNicheKey(primaryNicheId);

  if (
    templateId === "tourism_cvc" ||
    TOURISM_NICHE_ALIASES.has(niche) ||
    niche.includes("turis") ||
    niche.includes("viag")
  ) {
    return {
      templateId: "tourism_cvc",
      catalogTabLabel: "Pacotes & Roteiros",
      catalogSubtitle: "Roteiros, pacotes, excursões e serviços de viagem",
      portalTabLabel: "Minha Conta",
      portalTitle: "Área do Viajante",
      portalSubtitle: "Gerencie suas viagens, roteiros, vouchers, documentos e pagamentos",
      emptyPortalDescription:
        "Suas viagens, roteiros cotados, vouchers, contratos e parcelas aparecerão aqui.",
      moduleLabels: {
        trips: { title: "Minhas Viagens", subtitle: "Vouchers, localizadores e datas de embarque" },
        proposals: { title: "Meus Roteiros & Orçamentos", subtitle: "Propostas personalizadas e cotações" },
        orders: { title: "Minhas Reservas", subtitle: "Reservas e compras de serviços de viagem" },
        appointments: { title: "Atendimentos Agendados", subtitle: "Consultorias e reuniões de roteiro" },
        tickets: { title: "Ingressos & Passeios", subtitle: "QR Codes de passeios, parques e eventos" },
        contracts: { title: "Contratos de Viagem", subtitle: "Termos, autorizações e assinaturas" },
        receivables: { title: "Financeiro & Parcelas", subtitle: "Boletos, carnês, PIX e comprovantes" },
        profile: { title: "Meu Perfil & Documentos", subtitle: "Dados do viajante, passaporte, RG/CNH e vistos" },
        support_tickets: { title: "Central de Ajuda", subtitle: "Chamados e suporte durante a viagem" },
        coupons: { title: "Cupons de Desconto", subtitle: "Códigos promocionais ativos da agência" },
        gift_cards: { title: "Vales-Presente", subtitle: "Resgatar e consultar saldo na agência" },
      },
      moduleOrder: [
        "trips",
        "proposals",
        "orders",
        "receivables",
        "contracts",
        "tickets",
        "coupons",
        "gift_cards",
        "profile",
        "support_tickets",
      ],
      documentTypes: [
        { value: "passport", label: "Passaporte" },
        { value: "id_cnh", label: "RG ou CNH" },
        { value: "visa", label: "Visto / Autorização" },
        { value: "vaccine", label: "Comprovante de Vacina" },
        { value: "other", label: "Outro Documento" },
      ],
      catalogEntityLabels: {
        products: "Serviços Extras",
        services: "Consultorias",
        tourism: "Pacotes & Roteiros",
        events: "Excursões & Eventos",
        classifieds: "Destinos",
      },
    };
  }

  if (
    templateId === "delivery_ifood" ||
    DELIVERY_NICHE_ALIASES.has(niche) ||
    niche.includes("gastro") ||
    niche.includes("restaur") ||
    niche.includes("alimenta")
  ) {
    return {
      templateId: "delivery_ifood",
      catalogTabLabel: "Cardápio",
      catalogSubtitle: "Pratos, combos, bebidas e itens para entrega ou retirada",
      portalTabLabel: "Minha Conta",
      portalTitle: "Minha Conta",
      portalSubtitle: "Acompanhe pedidos, pagamentos e seus dados de entrega",
      emptyPortalDescription: "Seus pedidos, pagamentos e dados cadastrais aparecerão aqui.",
      moduleLabels: {
        orders: { title: "Meus Pedidos", subtitle: "Acompanhamento em tempo real e histórico" },
        proposals: { title: "Meus Orçamentos", subtitle: "Encomendas e eventos sob medida" },
        appointments: { title: "Reservas de Mesa", subtitle: "Horários reservados no local" },
        trips: { title: "Minhas Viagens", subtitle: "Reservas vinculadas" },
        tickets: { title: "Meus Ingressos", subtitle: "Eventos gastronômicos" },
        contracts: { title: "Contratos & Planos", subtitle: "Assinaturas e termos" },
        receivables: { title: "Financeiro & Pagamentos", subtitle: "Faturas, PIX e comprovantes" },
        profile: { title: "Meu Perfil & Endereço", subtitle: "Dados pessoais e documentos" },
        support_tickets: { title: "Ajuda com Pedido", subtitle: "Suporte direto com o estabelecimento" },
        coupons: { title: "Cupons de Desconto", subtitle: "Descontos exclusivos para seus pedidos" },
        gift_cards: { title: "Vales-Presente", subtitle: "Resgatar e consultar saldo na loja" },
      },
      moduleOrder: ["orders", "receivables", "coupons", "gift_cards", "appointments", "profile", "support_tickets"],
      documentTypes: [
        { value: "id_cnh", label: "RG ou CNH" },
        { value: "address_proof", label: "Comprovante de Endereço" },
        { value: "other", label: "Outro Documento" },
      ],
      catalogEntityLabels: {
        products: "Cardápio",
        services: "Serviços",
        tourism: "Pacotes",
        events: "Eventos",
        classifieds: "Destaques",
      },
    };
  }

  if (
    templateId === "services_agenda" ||
    SERVICES_NICHE_ALIASES.has(niche) ||
    niche.includes("servic") ||
    niche.includes("saude") ||
    niche.includes("belez") ||
    niche.includes("salao") ||
    niche.includes("clinic")
  ) {
    return {
      templateId: "services_agenda",
      catalogTabLabel: "Serviços",
      catalogSubtitle: "Especialidades, atendimentos e horários disponíveis",
      portalTabLabel: "Minha Conta",
      portalTitle: "Minha Conta",
      portalSubtitle: "Gerencie seus agendamentos, documentos, contratos e financeiro",
      emptyPortalDescription: "Seus agendamentos, orçamentos, contratos e pagamentos aparecerão aqui.",
      moduleLabels: {
        appointments: { title: "Meus Agendamentos", subtitle: "Horários confirmados e histórico" },
        proposals: { title: "Meus Orçamentos", subtitle: "Propostas de serviço e planos" },
        orders: { title: "Minhas Compras", subtitle: "Produtos e pacotes adquiridos" },
        contracts: { title: "Contratos & Termos", subtitle: "Consentimentos e contratos assinados" },
        receivables: { title: "Financeiro & Parcelas", subtitle: "Mensalidades, boletos e PIX" },
        profile: { title: "Meu Perfil & Documentos", subtitle: "Dados cadastrais, fichas e anexos" },
        trips: { title: "Minhas Viagens", subtitle: "Deslocamentos vinculados" },
        tickets: { title: "Meus Ingressos", subtitle: "Workshops e eventos" },
        support_tickets: { title: "Central de Suporte", subtitle: "Chamados e dúvidas" },
        coupons: { title: "Cupons de Desconto", subtitle: "Benefícios e códigos promocionais" },
        gift_cards: { title: "Vales-Presente", subtitle: "Resgatar e consultar saldo na clínica" },
      },
      moduleOrder: [
        "appointments",
        "proposals",
        "contracts",
        "receivables",
        "orders",
        "coupons",
        "gift_cards",
        "profile",
        "support_tickets",
      ],
      documentTypes: [
        { value: "id_cnh", label: "RG ou CNH" },
        { value: "health_card", label: "Carteirinha / Convênio" },
        { value: "exam_report", label: "Exame / Documento" },
        { value: "other", label: "Outro Anexo" },
      ],
      catalogEntityLabels: {
        products: "Produtos",
        services: "Serviços",
        tourism: "Pacotes",
        events: "Workshops",
        classifieds: "Portfólio",
      },
    };
  }

  if (
    templateId === "events_sympla" ||
    EVENTS_NICHE_ALIASES.has(niche) ||
    niche.includes("event") ||
    niche.includes("ingresso")
  ) {
    return {
      templateId: "events_sympla",
      catalogTabLabel: "Eventos",
      catalogSubtitle: "Programação, lotes e ingressos oficiais",
      portalTabLabel: "Minha Conta",
      portalTitle: "Minha Conta",
      portalSubtitle: "Acesse seus ingressos com QR Code, pedidos e perfil",
      emptyPortalDescription: "Seus ingressos, pedidos e comprovantes aparecerão aqui.",
      moduleLabels: {
        tickets: { title: "Meus Ingressos", subtitle: "QR Codes de acesso e check-in" },
        orders: { title: "Meus Pedidos", subtitle: "Compras de lotes e produtos oficiais" },
        proposals: { title: "Meus Orçamentos", subtitle: "Camarotes e cotas" },
        appointments: { title: "Agendamentos", subtitle: "Credenciamentos e horários" },
        trips: { title: "Minhas Viagens", subtitle: "Caravanas e hospedagens" },
        contracts: { title: "Contratos & Termos", subtitle: "Termos de participação" },
        receivables: { title: "Financeiro", subtitle: "Parcelas e pagamentos" },
        profile: { title: "Meu Perfil & Documentos", subtitle: "Dados do participante e comprovantes" },
        support_tickets: { title: "Suporte do Evento", subtitle: "Dúvidas sobre ingressos e acesso" },
        coupons: { title: "Cupons de Desconto", subtitle: "Códigos promocionais para ingressos" },
        gift_cards: { title: "Vales-Presente", subtitle: "Resgatar e consultar saldo de vales" },
      },
      moduleOrder: ["tickets", "orders", "receivables", "contracts", "coupons", "gift_cards", "profile", "support_tickets"],
      documentTypes: [
        { value: "id_cnh", label: "RG ou CNH" },
        { value: "student_id", label: "Comprovante Meia-Entrada" },
        { value: "other", label: "Outro Documento" },
      ],
      catalogEntityLabels: {
        products: "Loja Oficial",
        services: "Serviços",
        tourism: "Excursões",
        events: "Eventos",
        classifieds: "Destaques",
      },
    };
  }

  // Padrão: Varejo, E-commerce, B2B, Imóveis, Automotivo, Genérico
  return {
    templateId,
    catalogTabLabel: "Catálogo",
    catalogSubtitle: "Produtos, coleções e ofertas oficiais",
    portalTabLabel: "Minha Conta",
    portalTitle: "Minha Conta",
    portalSubtitle: "Gerencie pedidos, orçamentos, contratos, financeiro e seu perfil",
    emptyPortalDescription: "Seus pedidos, orçamentos, contratos e parcelas aparecerão aqui.",
    moduleLabels: {
      orders: { title: "Meus Pedidos", subtitle: "Status de entrega, retirada e histórico" },
      proposals: { title: "Meus Orçamentos", subtitle: "Propostas comerciais e cotações" },
      contracts: { title: "Contratos & Termos", subtitle: "Documentos e assinaturas digitais" },
      receivables: { title: "Financeiro & Parcelas", subtitle: "Boletos, carnês, PIX e comprovantes" },
      appointments: { title: "Meus Agendamentos", subtitle: "Visitas e atendimentos marcados" },
      trips: { title: "Minhas Viagens", subtitle: "Reservas vinculadas" },
      tickets: { title: "Meus Ingressos", subtitle: "Eventos e convites" },
      profile: { title: "Meu Perfil & Documentos", subtitle: "Dados cadastrais e envio de documentos" },
      support_tickets: { title: "Central de Suporte", subtitle: "Chamados e atendimento" },
      coupons: { title: "Cupons de Desconto", subtitle: "Códigos promocionais ativos da loja" },
      gift_cards: { title: "Vales-Presente", subtitle: "Resgatar e consultar saldo na loja" },
    },
    moduleOrder: [
      "orders",
      "proposals",
      "receivables",
      "contracts",
      "appointments",
      "coupons",
      "gift_cards",
      "profile",
      "support_tickets",
    ],
    documentTypes: [
      { value: "id_cnh", label: "RG ou CNH" },
      { value: "company_doc", label: "Cartão CNPJ / Contrato Social" },
      { value: "address_proof", label: "Comprovante de Endereço" },
      { value: "other", label: "Outro Documento" },
    ],
    catalogEntityLabels: {
      products: "Produtos",
      services: "Serviços",
      tourism: "Pacotes",
      events: "Eventos",
      classifieds: "Portfólio",
    },
  };
}
