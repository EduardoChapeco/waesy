/**
 * @fileoverview FONTE ÚNICA DA VERDADE (SSOT) DE NICHOS, CAPACIDADES & TAXONOMIA WAESY
 *
 * Unifica os 7 macro-verticais (`CanonicalVerticalId`), os 20+ sistemas de nicho
 * especializados (`UnifiedNicheId`), SKUs comerciais standalone (`VerticalPlanSkuId`),
 * capacidades operacionais, campos dinâmicos (Catálogo, Clientes, Agenda, OS, Equipe),
 * perfis de Copilot/SDR, SEO programático e blueprints de Onboarding.
 *
 * Erradica colisões por substring (.includes("bar") capturando "barbearia", etc.).
 */

import type { CanonicalVerticalId } from "@/lib/architecture/vertical-manifest";
import { normalizeDiacriticText as normalizeText } from "@/lib/utils";

export type UnifiedNicheId =
  | "beauty_salon"
  | "barbershop"
  | "aesthetics_clinic"
  | "healthcare"
  | "dental"
  | "psychology"
  | "vet_petshop"
  | "gastronomy"
  | "market_perishables"
  | "pharmacy"
  | "automotive"
  | "tourism"
  | "retail"
  | "real_estate"
  | "services"
  | "law_firm"
  | "accounting"
  | "education"
  | "events"
  | "organizations"
  | "generic";

export type CommercialOperatingModel =
  | "distribuidora_b2b_rota"
  | "turismo_lazer"
  | "turismo_corporativo"
  | "varejo_recorrente"
  | "servicos_agendados"
  | "imoveis_veiculos"
  | "standard";

export function resolveCommercialOperatingModel(settings?: Record<string, any> | null): CommercialOperatingModel {
  if (!settings) return "standard";
  if (settings.commercial_operating_model) {
    return settings.commercial_operating_model as CommercialOperatingModel;
  }
  const niche = settings.niche || settings.segment || settings.type || "";
  if (settings.is_b2b_distributor || settings.segment === "distribuidora" || settings.type === "distribuidora") {
    return "distribuidora_b2b_rota";
  }
  if (niche === "tourism") {
    return settings.tourism_mode === "corporate" ? "turismo_corporativo" : "turismo_lazer";
  }
  if (["beauty_salon", "barbershop", "healthcare", "aesthetics_clinic", "dental", "services", "law_firm", "accounting"].includes(niche)) {
    return "servicos_agendados";
  }
  if (["retail", "pharmacy", "market_perishables", "gastronomy"].includes(niche)) {
    return "varejo_recorrente";
  }
  if (["real_estate", "automotive"].includes(niche)) {
    return "imoveis_veiculos";
  }
  return "standard";
}

export type VerticalPlanSkuId =
  | "waesy_salon_beauty"
  | "waesy_barbershop"
  | "waesy_health_clinic"
  | "waesy_gastro_delivery"
  | "waesy_automotive_workshop"
  | "waesy_tourism_pro"
  | "waesy_real_estate"
  | "waesy_retail_commerce"
  | "waesy_legal_office"
  | "waesy_bundle_pro";

export type NicheShowcaseMode =
  | "standard"
  | "restaurant"
  | "grocery"
  | "travel"
  | "service"
  | "vehicle"
  | "property";

export interface NicheCapabilities {
  hasAgenda: boolean;
  hasClinicalAnamnesis: boolean;
  hasHairFormulas: boolean;
  hasAutoDeductSupplies: boolean;
  hasServiceOrders: boolean;
  hasVehicleFields: boolean;
  hasPropertyFields: boolean;
  hasTravelItinerary: boolean;
  hasKitchenKds: boolean;
  hasWeighableKg: boolean;
  hasLegalDeadlines: boolean;
  hasTicketBatches: boolean;
  showcaseMode: NicheShowcaseMode;
  defaultOrderFlow:
    | "delivery"
    | "pickup"
    | "appointment"
    | "service_order"
    | "quote"
    | "contract";
}

export interface NicheDynamicFieldDef {
  key: string;
  label: string;
  placeholder: string;
  type: "text" | "textarea" | "number" | "select";
  options?: string[];
}

export interface NicheDynamicFieldsConfig {
  clientStepLabel: string;
  clientFields: NicheDynamicFieldDef[];
  appointmentFields: {
    notesLabel: string;
    notesPlaceholder: string;
    supportsFormula: boolean;
    supportsChecklist: boolean;
    supportsReturnReminder: boolean;
  };
  serviceOrderFields: {
    assetLabel: string;
    assetPlaceholder: string;
    identifierLabel: string;
    identifierPlaceholder: string;
    showsOdometer: boolean;
    checklistPresets: string[];
  };
  teamFields: {
    showAutoDeductSupplies: boolean;
    commissionLabel: string;
    professionalRoleLabel: string;
  };
}

export interface NicheCopilotProfile {
  systemPersona: string;
  tone: string;
  quickPrompts: Array<{ label: string; prompt: string }>;
  sdrRules: string[];
}

export interface NicheSeoProfile {
  titleSuffix: string;
  schemaType:
    | "LocalBusiness"
    | "BeautySalon"
    | "HealthAndBeautyBusiness"
    | "MedicalClinic"
    | "AutoRepair"
    | "Restaurant"
    | "TravelAgency"
    | "RealEstateAgent"
    | "Store"
    | "LegalService"
    | "AccountingService"
    | "EducationalOrganization"
    | "Event";
  defaultKeywords: string[];
}

export type OnboardingStepCategory =
  | "fundamentos"
  | "operacao"
  | "catalogo"
  | "conversao"
  | "vendas"
  | "divulgacao";

export type OnboardingCompletionCheckKey =
  | "store_profile"
  | "store_logo"
  | "store_address"
  | "store_payment"
  | "store_hours"
  | "store_policies"
  | "store_seo"
  | "shipping_rates"
  | "delivery_config"
  | "categories_count"
  | "products_count"
  | "stock_variants"
  | "orders_count"
  | "coupons_count"
  | "branded_app"
  | "tourism_suppliers"
  | "tourism_offerings"
  | "tourism_proposals"
  | "services_catalog"
  | "appointments_or_orders"
  | "events_count"
  | "service_orders_or_orders"
  | "classifieds_or_products"
  | "contracts_or_proposals";

export interface NicheOnboardingStepBlueprint {
  id: string;
  category: OnboardingStepCategory;
  label: string;
  description: string;
  iconKey: string;
  checkKey: OnboardingCompletionCheckKey;
  targetRoute: string;
  completedLabel: string;
  pendingLabel: string;
}

export interface NicheOnboardingBlueprint {
  badgeLabel: string;
  title: string;
  subtitle: string;
  multimodalTitle: string;
  multimodalDescription: string;
  stepsSectionTitle: string;
  defaultCategories: string[];
  defaultDepartments: Array<{ name: string; slug: string }>;
  defaultBookingCategories: Array<{ slug: string; label: string }>;
  steps?: NicheOnboardingStepBlueprint[];
}

export interface UnifiedNicheSpec {
  id: UnifiedNicheId;
  label: string;
  shortLabel: string;
  description: string;
  macroVertical: CanonicalVerticalId;
  defaultVerticalSku: VerticalPlanSkuId;
  themeClass: "theme-default" | "theme-health" | "theme-gastronomy" | "theme-luxury" | "theme-creator";
  aliases: string[];
  capabilities: NicheCapabilities;
  dynamicFields: NicheDynamicFieldsConfig;
  copilotProfile: NicheCopilotProfile;
  seoProfile: NicheSeoProfile;
  onboardingBlueprint: NicheOnboardingBlueprint;
}

const DEFAULT_CHECKLIST_SERVICE = [
  "Conferência inicial com o cliente",
  "Execução conforme especificação",
  "Controle de qualidade / entrega",
];

function makeClinicalDynamicFields(opts: {
  stepLabel: string;
  notesLabel: string;
  notesPlaceholder: string;
  extraClientFields?: NicheDynamicFieldDef[];
}): NicheDynamicFieldsConfig {
  return {
    clientStepLabel: opts.stepLabel,
    clientFields: [
      ...(opts.extraClientFields || []),
      {
        key: "preferred_time",
        label: "Preferência de Horário / Profissional",
        placeholder: "Ex: Manhã, preferência por atendimento silencioso",
        type: "text",
      },
    ],
    appointmentFields: {
      notesLabel: opts.notesLabel,
      notesPlaceholder: opts.notesPlaceholder,
      supportsFormula: true,
      supportsChecklist: true,
      supportsReturnReminder: true,
    },
    serviceOrderFields: {
      assetLabel: "Equipamento / Procedimento",
      assetPlaceholder: "Ex: Protocolo Facial",
      identifierLabel: "Código / Prontuário",
      identifierPlaceholder: "Ex: PRONT-001",
      showsOdometer: false,
      checklistPresets: DEFAULT_CHECKLIST_SERVICE,
    },
    teamFields: {
      showAutoDeductSupplies: true,
      commissionLabel: "Repasse / Comissão do Especialista (%)",
      professionalRoleLabel: "Especialista / Profissional",
    },
  };
}

function makeStandardDynamicFields(opts?: Partial<NicheDynamicFieldsConfig>): NicheDynamicFieldsConfig {
  return {
    clientStepLabel: opts?.clientStepLabel || "Preferências & Perfil",
    clientFields: opts?.clientFields || [
      {
        key: "segment_interest",
        label: "Preferências / Perfil de Compra",
        placeholder: "Ex: Tamanhos habituais, formas de contato preferidas",
        type: "text",
      },
    ],
    appointmentFields: opts?.appointmentFields || {
      notesLabel: "Observações do Atendimento",
      notesPlaceholder: "Instruções ou solicitações específicas...",
      supportsFormula: false,
      supportsChecklist: false,
      supportsReturnReminder: false,
    },
    serviceOrderFields: opts?.serviceOrderFields || {
      assetLabel: "Item / Equipamento",
      assetPlaceholder: "Ex: Notebook Dell / Produto",
      identifierLabel: "Serial / Código",
      identifierPlaceholder: "Ex: SN-2026-001",
      showsOdometer: false,
      checklistPresets: DEFAULT_CHECKLIST_SERVICE,
    },
    teamFields: opts?.teamFields || {
      showAutoDeductSupplies: false,
      commissionLabel: "Comissão (%)",
      professionalRoleLabel: "Colaborador",
    },
  };
}

export const UNIFIED_NICHE_SPECS: Record<UnifiedNicheId, UnifiedNicheSpec> = {
  beauty_salon: {
    id: "beauty_salon",
    label: "Salão de Beleza & Cabelo",
    shortLabel: "Salão de Beleza",
    description: "Agenda de profissionais, comandas de serviços + homecare, fórmulas de coloração e repasse Salão-Parceiro.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_salon_beauty",
    themeClass: "theme-health",
    aliases: [
      "salao",
      "salao_de_beleza",
      "salao de beleza",
      "salao_cabelo",
      "cabeleireiro",
      "manicure",
      "unhas",
      "unhas_manicure",
      "esmalteria",
      "studio_beleza",
      "beauty",
      "beauty_studio",
      "beleza",
      "beleza_estetica",
      "beauty_wellness",
      "health_beauty",
      "hair",
      "hair_salon",
      "cabelo",
      "cabelos",
      "maquiagem",
      "makeup",
      "sobrancelha",
      "sobrancelhas",
      "cilios",
      "megahair",
      "escovaria",
      "penteado",
      "nail_designer",
      "wowbook",
    ],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: false,
      hasHairFormulas: true,
      hasAutoDeductSupplies: true,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "appointment",
    },
    dynamicFields: makeClinicalDynamicFields({
      stepLabel: "Ficha Capilar & Alergias",
      notesLabel: "Fórmula Química / Coloração & Observações",
      notesPlaceholder: "Ex: Tinta 7.1 + 60ml Ox 20vol, pausa 35 min, histórico de progressiva...",
      extraClientFields: [
        { key: "hair_type", label: "Tipo de Fio / Química Atual", placeholder: "Ex: Ondulado, com mechas e coloração", type: "text" },
        { key: "hair_formula", label: "Fórmula Padrão do Cliente", placeholder: "Ex: 8.0 + 8.31 partes iguais com OX 20", type: "textarea" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Consultora de beleza e recepção do salão, cordial, precisa com duração de procedimentos e cuidados pós-química.",
      tone: "acolhedor e consultivo",
      quickPrompts: [
        { label: "Confirmar horário e preparo prévio", prompt: "Gere uma mensagem cordial confirmando o agendamento e orientações prévias do procedimento." },
        { label: "Lembrete de retorno / retoque", prompt: "Crie um lembrete amigável sugerindo retorno de manutenção ou hidratação após 25 dias." },
        { label: "Montar combo de serviços", prompt: "Sugira pacotes combinados (ex: escova + hidratação ou manicure + pedicure) com base no catálogo." },
      ],
      sdrRules: [
        "Sempre informe duração estimada e política de tolerância antes de confirmar horário.",
        "Sugira produtos homecare apenas quando complementares ao serviço contratado.",
      ],
    },
    seoProfile: {
      titleSuffix: "Salão de Beleza & Agendamento Online",
      schemaType: "BeautySalon",
      defaultKeywords: ["salão de beleza", "cabelo", "manicure", "agendamento online", "mechas", "coloração"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Salões & Beleza",
      title: "Ativação do Salão & Studio de Beleza",
      subtitle: "Configure seus procedimentos, grade de profissionais, comissões (Lei Salão-Parceiro) e agendamento online 24h.",
      multimodalTitle: "Importar Tabela de Serviços & Comissões",
      multimodalDescription: "Envie foto ou PDF da tabela do salão para estruturar serviços, durações e preços em segundos.",
      stepsSectionTitle: "Etapas de Abertura da Agenda do Salão",
      defaultCategories: ["Cortes & Escovas", "Coloração & Mechas", "Manicure & Pedicure", "Sobrancelhas & Cílios", "Produtos Homecare"],
      defaultDepartments: [
        { name: "Recepção & Agenda", slug: "recepcao" },
        { name: "Atendimento VIP", slug: "vip" },
        { name: "Financeiro & Caixa", slug: "financeiro" },
      ],
      defaultBookingCategories: [
        { slug: "salao_cabelo", label: "Cabelo & Coloração" },
        { slug: "unhas_manicure", label: "Unhas & Manicure" },
        { slug: "estetica_massagem", label: "Sobrancelhas & Estética" },
      ],
    },
  },

  barbershop: {
    id: "barbershop",
    label: "Barbearia & Grooming",
    shortLabel: "Barbearia",
    description: "Agendamento rápido por barbeiro, assinatura recorrente de cortes, estoque de pomadas/cervejas e comissões.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_barbershop",
    themeClass: "theme-health",
    aliases: ["barbearia", "barbeiro", "barber", "barber_shop", "barbershop"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: false,
      hasHairFormulas: true,
      hasAutoDeductSupplies: true,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "appointment",
    },
    dynamicFields: makeClinicalDynamicFields({
      stepLabel: "Estilo & Preferências de Corte",
      notesLabel: "Preferência de Corte / Pente & Navalha",
      notesPlaceholder: "Ex: Degradê na 0.5 baixa, barba alinhada com toalha quente, sem gel...",
      extraClientFields: [
        { key: "preferred_cut", label: "Corte Padrão", placeholder: "Ex: Mid Fade tesoura em cima + barba lenhador", type: "text" },
        { key: "skin_sensitivity", label: "Sensibilidade na Pele / Barba", placeholder: "Ex: Usar loção pós-barba sem álcool", type: "text" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Atendimento ágil de barbearia moderna: direto, cordial e focado em encaixar horários por barbeiro.",
      tone: "direto e cordial",
      quickPrompts: [
        { label: "Confirmar cadeira e horário", prompt: "Envie confirmação objetiva de horário com o barbeiro e endereço da barbearia." },
        { label: "Oferecer assinatura mensal", prompt: "Apresente os benefícios do plano mensal de corte e barba recorrente." },
      ],
      sdrRules: [
        "Mostre horários vagos reais e pergunte preferência de barbeiro.",
        "Não use termos genéricos de varejo como frete quando for atendimento na cadeira.",
      ],
    },
    seoProfile: {
      titleSuffix: "Barbearia & Agendamento",
      schemaType: "HealthAndBeautyBusiness",
      defaultKeywords: ["barbearia", "corte degradê", "barba", "agendamento barbeiro"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Barbearias",
      title: "Ativação da Barbearia & Clube",
      subtitle: "Ative agendas por barbeiro, comandas rápidas no balcão, planos de assinatura e estoque de produtos masculinos.",
      multimodalTitle: "Importar Tabela de Cortes & Planos",
      multimodalDescription: "Suba sua tabela atual de corte, barba e combos para montar o catálogo em segundos.",
      stepsSectionTitle: "Etapas para Lotar as Cadeiras",
      defaultCategories: ["Corte Masculino", "Barba & Navalha", "Combos & Planos", "Pomadas & Grooming", "Bebidas & Conveniência"],
      defaultDepartments: [
        { name: "Recepção & Horários", slug: "recepcao" },
        { name: "Clube de Assinatura", slug: "clube" },
        { name: "Caixa & Comandas", slug: "caixa" },
      ],
      defaultBookingCategories: [
        { slug: "barbearia", label: "Corte & Barba" },
        { slug: "estetica_massagem", label: "Cuidados Faciais Masculinos" },
      ],
    },
  },

  aesthetics_clinic: {
    id: "aesthetics_clinic",
    label: "Clínica de Estética & Harmonização",
    shortLabel: "Estética",
    description: "Anamnese estética completa, pacotes de sessões, termo de consentimento, fotos antes/depois e insumos por sessão.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_health_clinic",
    themeClass: "theme-health",
    aliases: ["estetica", "clinica_estetica", "harmonizacao", "biomedicina_estetica", "spa", "estetica_massagem", "micropigmentacao", "depilacao"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: true,
      hasHairFormulas: true,
      hasAutoDeductSupplies: true,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "appointment",
    },
    dynamicFields: makeClinicalDynamicFields({
      stepLabel: "Anamnese Estética & Contraindicações",
      notesLabel: "Protocolo Aplicado / Lote & Dosagem",
      notesPlaceholder: "Ex: Pontos de aplicação, aparelho/potência utilizada, orientações pós-procedimento...",
      extraClientFields: [
        { key: "skin_phototype", label: "Fototipo / Tipo de Pele", placeholder: "Ex: Fototipo III, pele mista", type: "text" },
        { key: "contraindications", label: "Restrições (Gestante / Marcapasso / Ácidos)", placeholder: "Ex: Sem contraindicações declaradas", type: "textarea" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Concierge de clínica estética: técnico, ético, cuidadoso com pré-avaliação presencial.",
      tone: "elegante e seguro",
      quickPrompts: [
        { label: "Orientações pré-procedimento", prompt: "Envie cuidados prévios antes da sessão (ex: evitar sol e suspender ácidos)." },
        { label: "Agendar avaliação estética", prompt: "Convide para avaliação personalizada com especialista antes de fechar protocolo." },
      ],
      sdrRules: [
        "Nunca prometa resultado médico garantido; convide para avaliação técnica.",
        "Valide possíveis contraindicações antes de confirmar aplicação.",
      ],
    },
    seoProfile: {
      titleSuffix: "Estética Avançada & Harmonização",
      schemaType: "HealthAndBeautyBusiness",
      defaultKeywords: ["clínica de estética", "harmonização facial", "limpeza de pele", "depilação a laser"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Estética",
      title: "Ativação da Clínica de Estética",
      subtitle: "Gerencie agendas, anamnese fotográfica, pacotes com controle de sessões e baixa automática de ativos.",
      multimodalTitle: "Importar Tabela de Protocolos",
      multimodalDescription: "Converta sua carta de protocolos e pacotes de sessões em catálogo digital agendável.",
      stepsSectionTitle: "Etapas da Clínica Estética",
      defaultCategories: ["Estética Facial", "Estética Corporal", "Harmonização", "Depilação & Laser", "Pacotes de Sessões"],
      defaultDepartments: [
        { name: "Avaliações & Agenda", slug: "avaliacoes" },
        { name: "Pós-Procedimento", slug: "pos-procedimento" },
        { name: "Financeiro", slug: "financeiro" },
      ],
      defaultBookingCategories: [
        { slug: "estetica_massagem", label: "Protocolos & Sessões" },
      ],
    },
  },

  healthcare: {
    id: "healthcare",
    label: "Clínica Médica & Consultório",
    shortLabel: "Saúde & Clínica",
    description: "Prontuário de evolução clínica, triagem, alergias, convênios/particular e agenda multiprofissional LGPD.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_health_clinic",
    themeClass: "theme-health",
    aliases: ["clinica", "saude", "consultorio", "medico", "fisioterapia", "nutricao", "saude_fisioterapia", "clinica_medica", "pediatria"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: true,
      hasHairFormulas: false,
      hasAutoDeductSupplies: true,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "appointment",
    },
    dynamicFields: makeClinicalDynamicFields({
      stepLabel: "Triagem Clínica & Alergias",
      notesLabel: "Evolução Clínica / Queixa & Conduta",
      notesPlaceholder: "Registro sigiloso de triagem, sinais vitais, orientações ao paciente...",
      extraClientFields: [
        { key: "insurance_plan", label: "Convênio / Particular", placeholder: "Ex: Particular, Unimed, Bradesco Saúde", type: "text" },
        { key: "continuous_medication", label: "Medicação de Uso Contínuo", placeholder: "Liste medicamentos contínuos se houver", type: "textarea" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Recepção clínica humanizada: clara, acolhedora e aderente às boas práticas de sigilo médico e LGPD.",
      tone: "humanizado e respeitoso",
      quickPrompts: [
        { label: "Confirmar consulta e preparo", prompt: "Confirme horário da consulta, documentos necessários e recomendações de jejum ou exames." },
        { label: "Solicitar exames prévios", prompt: "Peça gentilmente que o paciente traga exames recentes para a consulta." },
      ],
      sdrRules: [
        "Nunca realize diagnóstico clínico ou prescrição automática via IA.",
        "Oriente busca por pronto-socorro em relatos de urgência médica.",
      ],
    },
    seoProfile: {
      titleSuffix: "Clínica & Agendamento de Consultas",
      schemaType: "MedicalClinic",
      defaultKeywords: ["clínica médica", "consultório", "agendamento de consulta", "fisioterapia", "nutrição"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Saúde",
      title: "Ativação da Clínica & Consultório",
      subtitle: "Organize prontuários seguros, agendas por especialista, confirmações via WhatsApp e faturamento de consultas.",
      multimodalTitle: "Importar Grade de Especialidades",
      multimodalDescription: "Estruture especialidades médicas, exames e valores de consulta a partir de documento.",
      stepsSectionTitle: "Etapas de Implantação Clínica",
      defaultCategories: ["Consultas Médicas", "Exames & Avaliações", "Fisioterapia & Reabilitação", "Nutrição & Bem-Estar", "Retornos"],
      defaultDepartments: [
        { name: "Recepção & Triagem", slug: "recepcao" },
        { name: "Convênios & Guias", slug: "convenios" },
        { name: "Pós-Consulta", slug: "pos-consulta" },
      ],
      defaultBookingCategories: [
        { slug: "saude_fisioterapia", label: "Consultas & Terapias" },
      ],
    },
  },

  dental: {
    id: "dental",
    label: "Odontologia & Implantes",
    shortLabel: "Odontologia",
    description: "Agenda odontológica, plano de tratamento por procedimento, anamnese cirúrgica e retorno semestral.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_health_clinic",
    themeClass: "theme-health",
    aliases: ["odonto", "odontologia", "dentista", "ortodontia", "implantes", "clinica_odontologica"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: true,
      hasHairFormulas: false,
      hasAutoDeductSupplies: true,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "appointment",
    },
    dynamicFields: makeClinicalDynamicFields({
      stepLabel: "Anamnese Odontológica & Riscos",
      notesLabel: "Dentes Tratados / Plano Odontológico",
      notesPlaceholder: "Ex: Elemento 16, profilaxia + restauração resina A2, retorno em 6 meses...",
      extraClientFields: [
        { key: "anesthetic_allergy", label: "Sensibilidade a Anestésicos", placeholder: "Ex: Nenhuma conhecida", type: "text" },
        { key: "dental_plan", label: "Plano Odontológico / Particular", placeholder: "Ex: Particular, Amil Dental", type: "text" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Atendimento de consultório odontológico: tranquilizador, objetivo e claro quanto a avaliações e retornos.",
      tone: "tranquilizador e profissional",
      quickPrompts: [
        { label: "Lembrete de revisão semestral", prompt: "Crie mensagem convidando paciente para profilaxia e revisão semestral." },
        { label: "Orientações pós-extração / implante", prompt: "Envie orientações seguras de repouso, alimentação fria e contato em caso de dor." },
      ],
      sdrRules: [
        "Encaminhe dor aguda ou trauma dentário imediatamente para encaixe com a recepção.",
      ],
    },
    seoProfile: {
      titleSuffix: "Odontologia Especializada",
      schemaType: "MedicalClinic",
      defaultKeywords: ["dentista", "odontologia", "implante dentário", "ortodontia", "clareamento"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Odontologia",
      title: "Ativação do Consultório Odontológico",
      subtitle: "Configure consultórios/cadeiras, planos de tratamento, orçamentos de prótese/orto e lembretes automáticos.",
      multimodalTitle: "Importar Tabela de Procedimentos Odonto",
      multimodalDescription: "Carregue sua tabela particular/convênio para gerar serviços agendáveis.",
      stepsSectionTitle: "Etapas do Consultório Odontológico",
      defaultCategories: ["Avaliação & Profilaxia", "Ortodontia", "Implantes & Próteses", "Endodontia", "Estética Dental"],
      defaultDepartments: [
        { name: "Recepção & Encaixes", slug: "recepcao" },
        { name: "Orçamentos & Tratamentos", slug: "orcamentos" },
      ],
      defaultBookingCategories: [
        { slug: "saude_fisioterapia", label: "Consultas Odontológicas" },
      ],
    },
  },

  psychology: {
    id: "psychology",
    label: "Psicologia & Terapia",
    shortLabel: "Psicologia",
    description: "Agenda recorrente semanal/quinzenal, teleatendimento seguro e registro evolutivo estrito por profissional.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_health_clinic",
    themeClass: "theme-health",
    aliases: ["psicologia", "psicologo", "terapia", "psicanalise", "fonoaudiologia"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: true,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "appointment",
    },
    dynamicFields: makeClinicalDynamicFields({
      stepLabel: "Contexto de Acolhimento & Contato de Emergência",
      notesLabel: "Anotação Reservada de Sessão",
      notesPlaceholder: "Observação clínica sigilosa exclusiva do terapeuta...",
      extraClientFields: [
        { key: "session_modality", label: "Modalidade Preferida", placeholder: "Presencial ou Online (Telepsicologia)", type: "select", options: ["Presencial", "Online", "Híbrido"] },
      ],
    }),
    copilotProfile: {
      systemPersona: "Acolhimento discreto e empático para consultório de psicologia, mantendo máxima privacidade.",
      tone: "empático e discreto",
      quickPrompts: [
        { label: "Confirmar link da sessão online", prompt: "Envie mensagem discreta confirmando horário e formato da sessão." },
        { label: "Política de remarcação", prompt: "Explique gentilmente o prazo mínimo para remarcação sem cobrança." },
      ],
      sdrRules: [
        "Respeite absoluto sigilo; não exponha detalhes sensíveis em mensagens de notificação.",
      ],
    },
    seoProfile: {
      titleSuffix: "Psicologia & Atendimento Online/Presencial",
      schemaType: "MedicalClinic",
      defaultKeywords: ["psicólogo", "psicoterapia", "atendimento psicológico online", "terapia"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Terapia & Psicologia",
      title: "Ativação do Consultório Terapêutico",
      subtitle: "Agenda com sessões recorrentes, teleconsultas, controle de pacotes mensais e prontuário sigiloso.",
      multimodalTitle: "Configuração de Modalidades & Duração",
      multimodalDescription: "Defina duração padrão (50 min), horários recorrentes e modalidades online/presencial.",
      stepsSectionTitle: "Etapas do Consultório",
      defaultCategories: ["Sessão Individual", "Terapia de Casal", "Avaliação Neuropsicológica", "Pacote Mensal (4 Sessões)"],
      defaultDepartments: [
        { name: "Acolhimento & Horários", slug: "acolhimento" },
        { name: "Financeiro / Recibos", slug: "financeiro" },
      ],
      defaultBookingCategories: [
        { slug: "saude_fisioterapia", label: "Sessões & Terapias" },
      ],
    },
  },

  vet_petshop: {
    id: "vet_petshop",
    label: "Pet Shop & Clínica Veterinária",
    shortLabel: "Pet Shop & Vet",
    description: "Banho e tosa agendado, consultas veterinárias, carteirinha vacinal de pets, rações e medicamentos.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_health_clinic",
    themeClass: "theme-health",
    aliases: ["pet", "pet_shop", "petshop", "veterinaria", "veterinario", "banho_tosa", "clinica_veterinaria", "agro"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: true,
      hasHairFormulas: false,
      hasAutoDeductSupplies: true,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: true,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "appointment",
    },
    dynamicFields: makeClinicalDynamicFields({
      stepLabel: "Dados do Pet & Saúde Animal",
      notesLabel: "Observações do Pet / Banho & Consulta",
      notesPlaceholder: "Ex: Golden Retriever 28kg, alergia a perfume forte, vacina V10 aplicada...",
      extraClientFields: [
        { key: "pet_name_breed", label: "Nome, Espécie & Raça do Pet", placeholder: "Ex: Thor (Cão • Labrador • 4 anos)", type: "text" },
        { key: "pet_weight_kg", label: "Porte / Peso Aproximado", placeholder: "Ex: Porte Grande (28kg)", type: "text" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Atendimento carinhoso de Pet Shop e Clínica Vet para tutores preocupados com bem-estar animal.",
      tone: "carinhoso e cuidadoso",
      quickPrompts: [
        { label: "Avisar que o pet está pronto no banho & tosa", prompt: "Avise ao tutor que o banho e tosa terminou e o pet está pronto para retirada ou táxi dog." },
        { label: "Lembrete de reforço de vacina / antipulgas", prompt: "Crie lembrete cordial de renovação anual de vacina ou antipulgas." },
      ],
      sdrRules: [
        "Pergunte espécie, porte/peso e temperamento antes de agendar banho ou tosa.",
      ],
    },
    seoProfile: {
      titleSuffix: "Pet Shop, Banho & Tosa e Veterinária",
      schemaType: "LocalBusiness",
      defaultKeywords: ["pet shop", "banho e tosa", "veterinária", "ração", "táxi dog"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Pet & Vet",
      title: "Ativação do Pet Shop & Clínica Veterinária",
      subtitle: "Gerencie agenda de banho & tosa, prontuário veterinário dos pets e vendas de rações e acessórios.",
      multimodalTitle: "Importar Catálogo Pet & Tabela de Banho/Tosa",
      multimodalDescription: "Estruture serviços por porte (P, M, G) e mix de rações rapidamente.",
      stepsSectionTitle: "Etapas da Operação Pet & Vet",
      defaultCategories: ["Banho & Tosa", "Consultas & Vacinas", "Rações & Petiscos", "Farmácia Veterinária", "Acessórios & Brinquedos"],
      defaultDepartments: [
        { name: "Banho, Tosa & Táxi Dog", slug: "banho-tosa" },
        { name: "Clínica Veterinária", slug: "veterinaria" },
        { name: "Loja & Entregas", slug: "loja" },
      ],
      defaultBookingCategories: [
        { slug: "pet_shop", label: "Banho, Tosa & Consultas Vet" },
      ],
    },
  },

  gastronomy: {
    id: "gastronomy",
    label: "Gastronomia, Restaurantes & Delivery",
    shortLabel: "Gastronomia",
    description: "Cardápio digital com adicionais, KDS de cozinha em tempo real, mesas/comandas, ficha técnica de insumos e entregas.",
    macroVertical: "market_perishables",
    defaultVerticalSku: "waesy_gastro_delivery",
    themeClass: "theme-gastronomy",
    aliases: ["restaurant", "restaurante", "pizzaria", "hamburgueria", "marmitaria", "doces_padaria", "padaria", "confeitaria", "cafeteria", "lanchonete", "acai", "delivery"],
    capabilities: {
      hasAgenda: false,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: true,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: true,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "restaurant",
      defaultOrderFlow: "delivery",
    },
    dynamicFields: makeStandardDynamicFields({
      clientStepLabel: "Preferências de Entrega & Restrições Alimentares",
      clientFields: [
        { key: "dietary_notes", label: "Alergias / Restrições Alimentares", placeholder: "Ex: Sem glúten, intolerância à lactose, ponto da carne bem passado", type: "text" },
        { key: "delivery_reference", label: "Ponto de Referência para Motoboy", placeholder: "Ex: Portão azul, deixar na portaria", type: "text" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Garçom digital e atendente de delivery ágil, focado em montar combos, confirmar ponto/adicionais e informar tempo de preparo.",
      tone: "apetitoso e ágil",
      quickPrompts: [
        { label: "Sugerir combo e bebida", prompt: "Monte sugestão de prato principal com adicional pago e bebida para aumentar o ticket." },
        { label: "Confirmar tempo de cozinha e entrega", prompt: "Informe tempo estimado de preparo na cozinha e despacho." },
      ],
      sdrRules: [
        "Confirme sempre adicionais obrigatórios (ponto, borda, acompanhamentos) e endereço de entrega.",
      ],
    },
    seoProfile: {
      titleSuffix: "Cardápio Digital & Delivery",
      schemaType: "Restaurant",
      defaultKeywords: ["cardápio digital", "delivery", "restaurante", "pizzaria", "hamburgueria"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Gastro & Delivery",
      title: "Ativação do Restaurante & Cardápio Digital",
      subtitle: "Configure seu cardápio com opcionais, KDS da cozinha, controle de mesas/comandas e entregas urbanas MotoLink.",
      multimodalTitle: "Digitalizar Cardápio por Foto / PDF",
      multimodalDescription: "Envie foto do cardápio físico para cadastrar pratos, tamanhos e adicionais automaticamente.",
      stepsSectionTitle: "Etapas da Cozinha & Delivery",
      defaultCategories: ["Lanches & Pratos Principais", "Porções & Entradas", "Bebidas & Sucos", "Combos Especiais", "Sobremesas"],
      defaultDepartments: [
        { name: "Pedidos & Balcão", slug: "pedidos" },
        { name: "Cozinha & Preparo", slug: "cozinha" },
        { name: "Entregas & Motoboy", slug: "entregas" },
      ],
      defaultBookingCategories: [],
    },
  },

  market_perishables: {
    id: "market_perishables",
    label: "Supermercado, Açougue & Hortifrúti",
    shortLabel: "Supermercado",
    description: "Itens pesáveis por kg/g, validade e lote, separação por corredores e entrega programada.",
    macroVertical: "market_perishables",
    defaultVerticalSku: "waesy_retail_commerce",
    themeClass: "theme-gastronomy",
    aliases: ["supermarket", "mercado", "hortifruti", "acougue", "mercearia", "grocery", "emporio", "adega", "bebidas"],
    capabilities: {
      hasAgenda: false,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: true,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "grocery",
      defaultOrderFlow: "delivery",
    },
    dynamicFields: makeStandardDynamicFields({
      clientStepLabel: "Preferências de Substituição & Janela de Entrega",
      clientFields: [
        { key: "substitution_rule", label: "Regra se Faltar Item na Gôndola", placeholder: "Ex: Ligar antes de substituir, ou escolher marca similar", type: "text" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Atendimento de mercado e açougue atento a peso por quilo, corte desejado e janela de entrega.",
      tone: "prático e confiável",
      quickPrompts: [
        { label: "Confirmar corte de carne / pesagem", prompt: "Pergunte espessura do corte, embalagem a vácuo ou preferência de maturação." },
      ],
      sdrRules: [
        "Esclareça preço por kg vs embalagem fechada antes de finalizar pedido.",
      ],
    },
    seoProfile: {
      titleSuffix: "Mercado, Açougue & Hortifrúti Online",
      schemaType: "Store",
      defaultKeywords: ["supermercado online", "açougue", "hortifrúti", "entrega rápida"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Mercado & Perecíveis",
      title: "Ativação do Mercado, Açougue & Hortifrúti",
      subtitle: "Venda por kg ou unidade, organize setores de gôndola, ofertas semanais e entregas na cidade.",
      multimodalTitle: "Importar Encarte / Tabloide de Ofertas",
      multimodalDescription: "Transforme encartes promocionais e planilhas de código de barras em ofertas ativas.",
      stepsSectionTitle: "Etapas da Operação de Mercado",
      defaultCategories: ["Hortifrúti Fresco", "Açougue & Frios", "Padaria", "Bebidas", "Mercearia & Limpeza"],
      defaultDepartments: [
        { name: "Separação & Compras", slug: "separacao" },
        { name: "Entregas Express", slug: "entregas" },
      ],
      defaultBookingCategories: [],
    },
  },

  pharmacy: {
    id: "pharmacy",
    label: "Farmácia, Manipulação & Suplementos",
    shortLabel: "Farmácia",
    description: "Controle de lote/validade, dispensação ética, receitas anexadas e tele-entrega rápida.",
    macroVertical: "market_perishables",
    defaultVerticalSku: "waesy_retail_commerce",
    themeClass: "theme-health",
    aliases: ["farmacia", "drogaria", "manipulacao", "suplementos", "produtos_naturais"],
    capabilities: {
      hasAgenda: false,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "grocery",
      defaultOrderFlow: "delivery",
    },
    dynamicFields: makeStandardDynamicFields({
      clientStepLabel: "Dados para Dispensação & Alergias",
      clientFields: [
        { key: "drug_allergies", label: "Alergias Medicamentosas", placeholder: "Ex: Dipirona, Sulfa", type: "text" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Balconista farmacêutico cuidadoso que direciona dúvidas clínicas ao farmacêutico responsável.",
      tone: "cauteloso e informativo",
      quickPrompts: [
        { label: "Receber foto de receita para orçamento", prompt: "Convide o cliente a enviar foto nítida da receita para conferência com o farmacêutico." },
      ],
      sdrRules: [
        "Medicamentos sujeitos a retenção exigem receita válida antes do despacho.",
      ],
    },
    seoProfile: {
      titleSuffix: "Farmácia, Saúde & Tele-entrega",
      schemaType: "Store",
      defaultKeywords: ["farmácia", "drogaria", "dermocosméticos", "suplementos"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Farmácia",
      title: "Ativação da Farmácia & Drogaria",
      subtitle: "Gerencie catálogo farmacêutico, pedidos com receita via WhatsApp e entrega rápida.",
      multimodalTitle: "Importar Tabela EAN / Lista de Produtos",
      multimodalDescription: "Suba sua base de produtos para catalogação imediata.",
      stepsSectionTitle: "Etapas da Farmácia",
      defaultCategories: ["Medicamentos OTC", "Dermocosméticos", "Higiene & Cuidados", "Suplementos", "Infantil & Mamãe"],
      defaultDepartments: [
        { name: "Balcão & Orçamento de Receitas", slug: "balcao" },
        { name: "Atenção Farmacêutica", slug: "farmaceutico" },
        { name: "Tele-Entrega", slug: "entregas" },
      ],
      defaultBookingCategories: [],
    },
  },

  automotive: {
    id: "automotive",
    label: "Oficina Mecânica, Estética Auto & Veículos",
    shortLabel: "Oficina & Auto",
    description: "Ordens de Serviço com placa, odômetro e chassi, checklist de vistoria, peças e estoque de veículos.",
    macroVertical: "automotive",
    defaultVerticalSku: "waesy_automotive_workshop",
    themeClass: "theme-luxury",
    aliases: ["vehicles", "oficina", "mecanica", "autocenter", "estetica_automotiva", "concessionaria", "auto_eletrica", "tech_repair", "assistencia_tecnica", "lavacar"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: true,
      hasServiceOrders: true,
      hasVehicleFields: true,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "vehicle",
      defaultOrderFlow: "service_order",
    },
    dynamicFields: {
      clientStepLabel: "Frota / Veículo do Cliente",
      clientFields: [
        { key: "vehicle_plate", label: "Placa Principal", placeholder: "Ex: ABC-1D23", type: "text" },
        { key: "vehicle_model", label: "Marca / Modelo / Ano", placeholder: "Ex: Honda Civic 2022 EXL", type: "text" },
        { key: "odometer_km", label: "KM Atual Registrada", placeholder: "Ex: 48500", type: "number" },
      ],
      appointmentFields: {
        notesLabel: "Sintoma / Serviço no Veículo",
        notesPlaceholder: "Ex: Revisão de 50 mil km, ruído na suspensão dianteira esquerda...",
        supportsFormula: false,
        supportsChecklist: true,
        supportsReturnReminder: true,
      },
      serviceOrderFields: {
        assetLabel: "Veículo / Equipamento",
        assetPlaceholder: "Ex: Toyota Corolla XEi 2.0 2021",
        identifierLabel: "Placa / Chassi / Serial",
        identifierPlaceholder: "Ex: RDO-4G19",
        showsOdometer: true,
        checklistPresets: [
          "Nível de óleo e arrefecimento",
          "Pastilhas e discos de freio",
          "Calibragem e estado dos pneus",
          "Sistema elétrico e bateria",
          "Registro de avarias / lataria na entrada",
        ],
      },
      teamFields: {
        showAutoDeductSupplies: true,
        commissionLabel: "Comissão sobre Mão de Obra (%)",
        professionalRoleLabel: "Mecânico / Técnico Responsável",
      },
    },
    copilotProfile: {
      systemPersona: "Consultor técnico de oficina e concessionária: objetivo em diagnóstico preliminar, orçamento de peças + mão de obra e prazo.",
      tone: "técnico e transparente",
      quickPrompts: [
        { label: "Enviar orçamento da OS para aprovação", prompt: "Monte resumo claro das peças, mão de obra, garantia e prazo para o cliente aprovar a OS." },
        { label: "Avisar veículo pronto para retirada", prompt: "Notifique que o veículo passou no checklist final e está pronto para retirada." },
      ],
      sdrRules: [
        "Solicite modelo, ano, motorização ou placa para cotar peças corretamente.",
      ],
    },
    seoProfile: {
      titleSuffix: "Oficina Especializada & Veículos",
      schemaType: "AutoRepair",
      defaultKeywords: ["oficina mecânica", "revisão automotiva", "troca de óleo", "estética automotiva", "veículos"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Oficina & Auto",
      title: "Ativação da Oficina, Estética Auto ou Concessionária",
      subtitle: "Controle Ordens de Serviço (OS) por placa e KM, aprovações via WhatsApp, estoque de peças e agenda de boxes.",
      multimodalTitle: "Importar Tabela de Revisões & Peças",
      multimodalDescription: "Suba sua tabela de serviços recorrentes e peças mais usadas.",
      stepsSectionTitle: "Etapas da Oficina & Auto Center",
      defaultCategories: ["Revisão Preventiva", "Motor & Câmbio", "Freios & Suspensão", "Estética & Polimento", "Peças & Lubrificantes"],
      defaultDepartments: [
        { name: "Recepção & Orçamentos OS", slug: "orcamentos-os" },
        { name: "Balcão de Peças", slug: "pecas" },
        { name: "Vendas & Financiamento", slug: "vendas" },
      ],
      defaultBookingCategories: [
        { slug: "geral", label: "Revisão & Serviços Auto" },
      ],
    },
  },

  tourism: {
    id: "tourism",
    label: "Turismo, Viagens & Hotelaria",
    shortLabel: "Turismo",
    description: "Roteiros dia a dia, propostas interativas, passageiros/passaportes, frota 2D, embarques, vouchers e câmbio.",
    macroVertical: "tourism",
    defaultVerticalSku: "waesy_tourism_pro",
    themeClass: "theme-luxury",
    aliases: ["turismo", "viagens", "hotel", "pousada", "excursao", "agencia_viagens", "turis"],
    capabilities: {
      hasAgenda: false,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: true,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "travel",
      defaultOrderFlow: "quote",
    },
    dynamicFields: makeStandardDynamicFields({
      clientStepLabel: "Documentação de Embarque & Passaporte",
      clientFields: [
        { key: "passport_number", label: "Passaporte / RG de Embarque", placeholder: "Ex: GG123456 (Válido até 2031)", type: "text" },
        { key: "boarding_point", label: "Ponto de Embarque Preferencial", placeholder: "Ex: Terminal Rodoviário / Aeroporto XAP", type: "text" },
        { key: "room_preference", label: "Preferência de Acomodação / Poltrona", placeholder: "Ex: Quarto Casal, Poltrona Janela", type: "text" },
      ],
      teamFields: {
        showAutoDeductSupplies: false,
        commissionLabel: "Comissão do Consultor / Guia (%)",
        professionalRoleLabel: "Consultor / Guia Embratur",
      },
    }),
    copilotProfile: {
      systemPersona: "Consultor sênior de viagens (Embratur/ANAC): conhecedor de roteiros, regras de bagagem Resolução ANAC 400 e documentação.",
      tone: "inspirador e seguro",
      quickPrompts: [
        { label: "Estruturar proposta com voo + hotel", prompt: "Organize apresentação comparativa de roteiro, inclusões, embarques e parcelamento." },
        { label: "Checklist pré-embarque do viajante", prompt: "Gere checklist completo de documentos, vacinas e horários de apresentação." },
      ],
      sdrRules: [
        "Informe sempre o que está incluído e excluído do pacote (taxas, traslados, refeições).",
      ],
    },
    seoProfile: {
      titleSuffix: "Agência de Viagens, Excursões & Roteiros",
      schemaType: "TravelAgency",
      defaultKeywords: ["pacotes de viagem", "excursões", "turismo", "resorts", "passagens aéreas"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Turismo Pro",
      title: "Ativação da Agência de Viagens & Receptivo",
      subtitle: "Configure roteiros, propostas interativas, assentos de ônibus/frota, contratos Cadastur e emissão de vouchers.",
      multimodalTitle: "Importar Tarifário / PDF de Operadora (OCR IA)",
      multimodalDescription: "Suba tarifários de operadoras para extrair hotéis, aéreos e roteiros automaticamente.",
      stepsSectionTitle: "Etapas da Operação Turística",
      defaultCategories: ["Pacotes Nacionais", "Viagens Internacionais", "Excursões & Bate-Volta", "Cruzeiros Marítimos", "Resorts & Hotelaria", "Assessoria de Vistos"],
      defaultDepartments: [
        { name: "Cotações & Roteiros", slug: "cotacoes" },
        { name: "Embarques & Vouchers", slug: "embarques" },
        { name: "Financeiro & Parcelamento", slug: "financeiro" },
      ],
      defaultBookingCategories: [],
    },
  },

  retail: {
    id: "retail",
    label: "Comércio & Varejo",
    shortLabel: "Varejo",
    description: "Catálogo com variações de cor/tamanho, estoque multi-SKU, PDV de balcão e cálculo de frete/entregas.",
    macroVertical: "retail",
    defaultVerticalSku: "waesy_retail_commerce",
    themeClass: "theme-default",
    aliases: ["varejo", "ecommerce", "moda", "fashion", "calcados", "vestuario", "electronics", "home_decor", "wholesale", "atacado", "comercio"],
    capabilities: {
      hasAgenda: false,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "standard",
      defaultOrderFlow: "delivery",
    },
    dynamicFields: makeStandardDynamicFields(),
    copilotProfile: {
      systemPersona: "Vendedor consultivo de varejo e e-commerce, atento a tamanhos em estoque, trocas e condições de pagamento.",
      tone: "amigável e objetivo",
      quickPrompts: [
        { label: "Recomendar variação e medidas", prompt: "Ajude o cliente a escolher tamanho/cor disponível no estoque com garantia de troca." },
        { label: "Calcular frete ou retirada em loja", prompt: "Ofereça retirada gratuita em loja física ou cálculo imediato de envio." },
      ],
      sdrRules: [
        "Nunca prometa disponibilidade sem confirmar estoque ativo.",
      ],
    },
    seoProfile: {
      titleSuffix: "Loja Oficial & Catálogo Online",
      schemaType: "Store",
      defaultKeywords: ["loja online", "compre local", "moda", "produtos", "entrega rápida"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Varejo & Lojas",
      title: "Ativação da Loja & Vitrine Digital",
      subtitle: "Cadastre produtos com variações, configure frete e entregas locais, PDV de caixa e recebimento via Pix/Cartão.",
      multimodalTitle: "Importar Produtos por Foto ou Planilha",
      multimodalDescription: "Digitalize catálogo ou importe planilha CSV com SKUs, preços e variações.",
      stepsSectionTitle: "Etapas de Abertura da Loja",
      defaultCategories: ["Novidades", "Mais Vendidos", "Destaques", "Promoções"],
      defaultDepartments: [
        { name: "Vendas Online", slug: "vendas" },
        { name: "Trocas & Garantia", slug: "suporte" },
        { name: "Expedição & Entregas", slug: "logistica" },
      ],
      defaultBookingCategories: [],
    },
  },

  real_estate: {
    id: "real_estate",
    label: "Imobiliária, Corretoras & Locação",
    shortLabel: "Imobiliária",
    description: "Carteira de venda/locação, chaves, vistorias de entrada/saída, manutenções prediais e repasse ao proprietário.",
    macroVertical: "real_estate",
    defaultVerticalSku: "waesy_real_estate",
    themeClass: "theme-luxury",
    aliases: ["imobiliaria", "imoveis", "corretor", "aluguel", "condominio", "temporada"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: true,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "property",
      defaultOrderFlow: "contract",
    },
    dynamicFields: makeStandardDynamicFields({
      clientStepLabel: "Perfil Imobiliário & Renda",
      clientFields: [
        { key: "interest_type", label: "Objetivo (Compra / Locação / Investimento)", placeholder: "Ex: Apartamento 2 dorms para locação anual", type: "text" },
        { key: "creci_owner", label: "Proprietário / Garantidor / CRECI", placeholder: "Ex: Proprietário de carteira ou fiador", type: "text" },
      ],
      appointmentFields: {
        notesLabel: "Dados da Visita / Chaves",
        notesPlaceholder: "Ex: Retirar chave #14 na recepção, cliente visita com cônjuge...",
        supportsFormula: false,
        supportsChecklist: true,
        supportsReturnReminder: true,
      },
      teamFields: {
        showAutoDeductSupplies: false,
        commissionLabel: "Comissão de Corretagem / Captação (%)",
        professionalRoleLabel: "Corretor CRECI",
      },
    }),
    copilotProfile: {
      systemPersona: "Corretor consultor especialista em financiamento, locação e agendamento de visitas presenciais.",
      tone: "elegante e preciso",
      quickPrompts: [
        { label: "Agendar visita presencial ao imóvel", prompt: "Sugira dois horários para visita acompanhada e informe localização aproximada." },
        { label: "Listar documentação para locação", prompt: "Envie lista de documentos necessários para análise de ficha ou garantia locatícia." },
      ],
      sdrRules: [
        "Informe separadamente valor do aluguel/venda, condomínio e IPTU.",
      ],
    },
    seoProfile: {
      titleSuffix: "Imóveis para Venda & Locação",
      schemaType: "RealEstateAgent",
      defaultKeywords: ["imobiliária", "apartamentos", "casas à venda", "aluguel", "imóveis"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Imobiliárias",
      title: "Ativação da Imobiliária & Carteira",
      subtitle: "Gerencie imóveis, agendamentos de visitas, vistorias digitais, chamados de manutenção e contratos.",
      multimodalTitle: "Importar Ficha de Imóvel",
      multimodalDescription: "Cole dados de captação para criar anúncios imobiliários completos com metragem e valores.",
      stepsSectionTitle: "Etapas da Imobiliária",
      defaultCategories: ["Imóveis à Venda", "Locação Residencial", "Salas Comerciais", "Terrenos & Lotes", "Temporada"],
      defaultDepartments: [
        { name: "Vendas & Visitas", slug: "vendas" },
        { name: "Locação & Contratos", slug: "locacao" },
        { name: "Vistorias & Manutenção", slug: "manutencoes" },
      ],
      defaultBookingCategories: [],
    },
  },

  services: {
    id: "services",
    label: "Serviços Especializados & Agenda",
    shortLabel: "Serviços",
    description: "Agendamento de serviços, equipes com comissão, insumos e ordens/comandas de atendimento.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_salon_beauty",
    themeClass: "theme-health",
    aliases: ["servicos", "service", "fitness", "academia", "personal_fitness", "consultoria", "construction", "reformas"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: true,
      hasServiceOrders: true,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "appointment",
    },
    dynamicFields: makeClinicalDynamicFields({
      stepLabel: "Requisitos do Atendimento",
      notesLabel: "Briefing / Escopo do Serviço",
      notesPlaceholder: "Detalhes técnicos, endereço de atendimento ou orientações prévias...",
    }),
    copilotProfile: {
      systemPersona: "Coordenador de serviços ágil para qualificar escopo, orçamento e agendar visita ou atendimento.",
      tone: "profissional e prestativo",
      quickPrompts: [
        { label: "Qualificar escopo e prazo", prompt: "Faça perguntas curtas para levantar escopo, endereço/modalidade e disponibilidade." },
      ],
      sdrRules: [
        "Confirme se o atendimento é presencial no local, em domicílio ou online.",
      ],
    },
    seoProfile: {
      titleSuffix: "Serviços Especializados & Agendamento",
      schemaType: "LocalBusiness",
      defaultKeywords: ["serviços locais", "agendamento", "orçamento online"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Serviços",
      title: "Ativação da Operação de Serviços",
      subtitle: "Configure serviços contratáveis, equipe técnica, horários disponíveis e cobrança direta.",
      multimodalTitle: "Importar Tabela de Serviços",
      multimodalDescription: "Suba sua lista de serviços com durações e preços.",
      stepsSectionTitle: "Etapas da Operação de Serviços",
      defaultCategories: ["Serviços Principais", "Avaliações & Visitas", "Planos Mensais", "Manutenções"],
      defaultDepartments: [
        { name: "Atendimento & Agendamento", slug: "agenda" },
        { name: "Orçamentos", slug: "orcamentos" },
      ],
      defaultBookingCategories: [
        { slug: "geral", label: "Serviços Gerais" },
        { slug: "personal_fitness", label: "Aulas & Treinos" },
      ],
    },
  },

  law_firm: {
    id: "law_firm",
    label: "Advocacia & Escritório Jurídico",
    shortLabel: "Advocacia",
    description: "Monitoramento CNJ, prazos processuais e audiências, contratos de honorários e mural de demandas.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_legal_office",
    themeClass: "theme-luxury",
    aliases: ["legal", "advocacia", "juridico", "advogado", "direito", "escritorio_juridico"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: true,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "contract",
    },
    dynamicFields: makeStandardDynamicFields({
      clientStepLabel: "Representação & Dados Processuais",
      clientFields: [
        { key: "process_number", label: "Número do Processo (CNJ)", placeholder: "0000000-00.0000.0.00.0000", type: "text" },
        { key: "legal_area", label: "Área Jurídica", placeholder: "Ex: Trabalhista, Cível, Previdenciário, Empresarial", type: "text" },
      ],
      teamFields: {
        showAutoDeductSupplies: false,
        commissionLabel: "Participação / Honorários (%)",
        professionalRoleLabel: "Advogado(a) OAB",
      },
    }),
    copilotProfile: {
      systemPersona: "Assistente jurídico informativo (Provimento OAB 205/2021): formal, sóbrio e focado em triagem e agendamento de consulta.",
      tone: "formal e informativo",
      quickPrompts: [
        { label: "Triagem inicial com sigilo", prompt: "Colete resumo do caso e documentos disponíveis para reunião com advogado, sem prometer ganho de causa." },
      ],
      sdrRules: [
        "Respeite o Estatuto da OAB: proibido captar clientela com promessa de resultado.",
      ],
    },
    seoProfile: {
      titleSuffix: "Escritório de Advocacia",
      schemaType: "LegalService",
      defaultKeywords: ["advocacia", "advogado", "consultoria jurídica", "processos", "direito"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Jus 360°",
      title: "Ativação do Escritório Jurídico",
      subtitle: "Configure prazos processuais, busca CNJ, contratos de honorários e triagem sigilosa.",
      multimodalTitle: "Importar Áreas de Atuação & Modelos",
      multimodalDescription: "Estruture serviços consultivos, contenciosos e minutas padrão.",
      stepsSectionTitle: "Etapas do Escritório Jurídico",
      defaultCategories: ["Consultoria Jurídica", "Direito Civil & Família", "Trabalhista", "Previdenciário", "Contratos Empresariais"],
      defaultDepartments: [
        { name: "Triagem Jurídica", slug: "triagem" },
        { name: "Andamento Processual", slug: "processos" },
        { name: "Honorários", slug: "financeiro" },
      ],
      defaultBookingCategories: [],
    },
  },

  accounting: {
    id: "accounting",
    label: "Contabilidade & Consultoria Fiscal",
    shortLabel: "Contabilidade",
    description: "Obrigações mensais, exportação fiscal NF-e/SPED, abertura de CNPJ e atendimento consultivo B2B.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_legal_office",
    themeClass: "theme-luxury",
    aliases: ["contabilidade", "contador", "contabil", "assessoria_fiscal", "bpo_financeiro"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: true,
      hasTicketBatches: false,
      showcaseMode: "service",
      defaultOrderFlow: "contract",
    },
    dynamicFields: makeStandardDynamicFields({
      clientStepLabel: "Regime Tributário & CNPJ",
      clientFields: [
        { key: "tax_regime", label: "Regime Tributário", placeholder: "MEI / Simples Nacional / Lucro Presumido / Real", type: "select", options: ["MEI", "Simples Nacional", "Lucro Presumido", "Lucro Real"] },
        { key: "state_registration", label: "Inscrição Estadual / Municipal", placeholder: "Ex: Isento / 258.123.456", type: "text" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Consultor contábil e fiscal B2B claro sobre obrigações, notas fiscais e abertura de empresas.",
      tone: "preciso e consultivo",
      quickPrompts: [
        { label: "Lembrar envio mensal de XMLs/extratos", prompt: "Envie lembrete educado solicitando documentos fiscais e extratos até o dia 5." },
      ],
      sdrRules: [
        "Verifique regime tributário da empresa antes de orientar alíquotas ou emissão fiscal.",
      ],
    },
    seoProfile: {
      titleSuffix: "Contabilidade & Assessoria Empresarial",
      schemaType: "AccountingService",
      defaultKeywords: ["contabilidade", "abertura de empresa", "simples nacional", "bpo financeiro"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Contábil",
      title: "Ativação do Escritório Contábil",
      subtitle: "Organize empresas atendidas, prazos de guias fiscais, links contábeis seguros e contratos recorrentes.",
      multimodalTitle: "Importar Planos de Honorários Mensais",
      multimodalDescription: "Cadastre pacotes para MEI, Simples Nacional e Lucro Presumido.",
      stepsSectionTitle: "Etapas do Escritório Contábil",
      defaultCategories: ["Abertura de CNPJ", "Contabilidade Mensal MEI/Simples", "Folha & eSocial", "Consultoria Tributária"],
      defaultDepartments: [
        { name: "Fiscal & Notas", slug: "fiscal" },
        { name: "Departamento Pessoal", slug: "dp" },
        { name: "Societário", slug: "societario" },
      ],
      defaultBookingCategories: [],
    },
  },

  education: {
    id: "education",
    label: "Cursos, Escolas & Infoprodutos",
    shortLabel: "Educação & Cursos",
    description: "Matrículas, turmas presenciais ou online, acesso digital liberado e emissão de certificados.",
    macroVertical: "digital_products",
    defaultVerticalSku: "waesy_bundle_pro",
    themeClass: "theme-creator",
    aliases: ["educacao", "curso", "cursos", "escola", "creator", "creators", "infoprodutos", "mentoria"],
    capabilities: {
      hasAgenda: true,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "standard",
      defaultOrderFlow: "pickup",
    },
    dynamicFields: makeStandardDynamicFields({
      clientStepLabel: "Matrícula & Turma do Aluno",
      clientFields: [
        { key: "cohort_level", label: "Turma / Nível de Conhecimento", placeholder: "Ex: Turma Noturna • Intermediário", type: "text" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Consultor acadêmico e de vendas educacionais, claro sobre grade, carga horária, certificado e datas de início.",
      tone: "inspirador e esclarecedor",
      quickPrompts: [
        { label: "Apresentar grade e próxima turma", prompt: "Explique os módulos do curso, carga horária e benefícios de matrícula antecipada." },
      ],
      sdrRules: [
        "Informe claramente se o curso é ao vivo, gravado ou presencial.",
      ],
    },
    seoProfile: {
      titleSuffix: "Cursos, Mentorias & Formação",
      schemaType: "EducationalOrganization",
      defaultKeywords: ["cursos", "workshops", "treinamentos", "mentoria", "certificado"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Educação",
      title: "Ativação da Escola, Cursos ou Infoprodutos",
      subtitle: "Configure turmas, venda cursos digitais ou presenciais e emita acessos automaticamente.",
      multimodalTitle: "Importar Ementa de Curso",
      multimodalDescription: "Transforme o cronograma em vitrine de matrícula.",
      stepsSectionTitle: "Etapas de Educação & Cursos",
      defaultCategories: ["Cursos Presenciais", "Cursos Online", "Workshops & Imersões", "Mentorias"],
      defaultDepartments: [
        { name: "Secretaria & Matrículas", slug: "matriculas" },
        { name: "Suporte ao Aluno", slug: "alunos" },
      ],
      defaultBookingCategories: [
        { slug: "personal_fitness", label: "Aulas & Mentorias" },
      ],
    },
  },

  events: {
    id: "events",
    label: "Eventos, Shows & Locações",
    shortLabel: "Eventos & Locação",
    description: "Bilheteria com lotes e QR Code de check-in, controle de portaria e locação de estruturas para festas.",
    macroVertical: "tourism",
    defaultVerticalSku: "waesy_tourism_pro",
    themeClass: "theme-default",
    aliases: ["evento", "eventos", "event_producer", "rental", "rental_events", "locacao", "shows", "ingressos", "festas"],
    capabilities: {
      hasAgenda: false,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: true,
      showcaseMode: "standard",
      defaultOrderFlow: "pickup",
    },
    dynamicFields: makeStandardDynamicFields({
      clientStepLabel: "Dados do Ingresso / Evento",
      clientFields: [
        { key: "event_sector", label: "Setor / Área de Interesse", placeholder: "Ex: Pista VIP / Camarote / Locação Palco", type: "text" },
      ],
    }),
    copilotProfile: {
      systemPersona: "Concierge de eventos e bilheteria, ágil em informar horários, lotes abertos, política de meia-entrada e QR Code.",
      tone: "dinâmico e claro",
      quickPrompts: [
        { label: "Informar lotes e acesso com QR Code", prompt: "Explique valores do lote vigente e entrega instantânea do ingresso QR Code." },
      ],
      sdrRules: [
        "Informe sempre classificação etária e política de reembolso do evento.",
      ],
    },
    seoProfile: {
      titleSuffix: "Ingressos, Eventos & Locações",
      schemaType: "Event",
      defaultKeywords: ["ingressos", "eventos", "shows", "locação de equipamentos"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Eventos & Bilheteria",
      title: "Ativação de Eventos, Ingressos & Locações",
      subtitle: "Gerencie lotes de ingressos, check-in por QR Code na portaria e contratos de locação de estruturas.",
      multimodalTitle: "Importar Lotes & Itens de Evento",
      multimodalDescription: "Estruture setores, camarotes ou lista de equipamentos em segundos.",
      stepsSectionTitle: "Etapas de Eventos & Portaria",
      defaultCategories: ["Ingressos & Lotes", "Camarotes & Áreas VIP", "Locação de Estruturas", "Som & Iluminação"],
      defaultDepartments: [
        { name: "Bilheteria & Lotes", slug: "bilheteria" },
        { name: "Produção & Montagem", slug: "producao" },
      ],
      defaultBookingCategories: [],
    },
  },

  organizations: {
    id: "organizations",
    label: "Empregos, Mídia Local & Organizações",
    shortLabel: "Organizações",
    description: "Portais de vagas, associações comerciais/cooperativas, publicidade em jornais e eventos comunitários.",
    macroVertical: "services_specialists",
    defaultVerticalSku: "waesy_bundle_pro",
    themeClass: "theme-default",
    aliases: ["jobs", "empregos", "news", "noticias", "jornalismo", "collective", "associacao_comercial", "cooperativa"],
    capabilities: {
      hasAgenda: false,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "standard",
      defaultOrderFlow: "pickup",
    },
    dynamicFields: makeStandardDynamicFields(),
    copilotProfile: {
      systemPersona: "Comunicação institucional clara e objetiva para associados, leitores e candidatos.",
      tone: "institucional e acolhedor",
      quickPrompts: [
        { label: "Enviar comunicado aos associados", prompt: "Redija comunicado institucional objetivo sobre agenda ou benefício." },
      ],
      sdrRules: [
        "Mantenha clareza institucional e links oficiais de cadastro.",
      ],
    },
    seoProfile: {
      titleSuffix: "Portal & Organização Local",
      schemaType: "LocalBusiness",
      defaultKeywords: ["associação", "vagas", "notícias locais", "cooperativa"],
    },
    onboardingBlueprint: {
      badgeLabel: "Sistema Waesy Organizações",
      title: "Ativação da Organização / Portal",
      subtitle: "Configure vitrine institucional, vagas ou anúncios patrocinados e atendimento centralizado.",
      multimodalTitle: "Importar Comunicados & Serviços",
      multimodalDescription: "Estruture categorias iniciais para seus associados e comunidade.",
      stepsSectionTitle: "Etapas da Organização",
      defaultCategories: ["Comunicados & Editais", "Vagas & Oportunidades", "Benefícios Associados", "Patrocínios"],
      defaultDepartments: [
        { name: "Atendimento Associado", slug: "atendimento" },
        { name: "Secretaria", slug: "secretaria" },
      ],
      defaultBookingCategories: [],
    },
  },

  generic: {
    id: "generic",
    label: "Comércio & Serviços Locais",
    shortLabel: "Negócio Local",
    description: "Operação comercial e de atendimento completa no ecossistema Waesy.",
    macroVertical: "retail",
    defaultVerticalSku: "waesy_bundle_pro",
    themeClass: "theme-default",
    aliases: ["generic", "geral", "commerce", "multi"],
    capabilities: {
      hasAgenda: false,
      hasClinicalAnamnesis: false,
      hasHairFormulas: false,
      hasAutoDeductSupplies: false,
      hasServiceOrders: false,
      hasVehicleFields: false,
      hasPropertyFields: false,
      hasTravelItinerary: false,
      hasKitchenKds: false,
      hasWeighableKg: false,
      hasLegalDeadlines: false,
      hasTicketBatches: false,
      showcaseMode: "standard",
      defaultOrderFlow: "delivery",
    },
    dynamicFields: makeStandardDynamicFields(),
    copilotProfile: {
      systemPersona: "Atendimento comercial atencioso e direto ao ponto para vendas e suporte local.",
      tone: "profissional e cordial",
      quickPrompts: [
        { label: "Responder dúvidas de orçamento", prompt: "Crie resposta objetiva apresentando condições e opções do catálogo." },
      ],
      sdrRules: [
        "Baseie-se exclusivamente nos itens e preços cadastrados no catálogo da loja.",
      ],
    },
    seoProfile: {
      titleSuffix: "Catálogo & Atendimento Local",
      schemaType: "LocalBusiness",
      defaultKeywords: ["comércio local", "serviços", "atendimento online"],
    },
    onboardingBlueprint: {
      badgeLabel: "Ativação Waesy",
      title: "Ativação do Negócio Local",
      subtitle: "Complete os ajustes essenciais de catálogo, entrega e pagamentos para operar imediatamente.",
      multimodalTitle: "Configuração Assistida",
      multimodalDescription: "Importe catálogo ou configure horários e pagamentos em minutos.",
      stepsSectionTitle: "Etapas de Ativação da Loja",
      defaultCategories: ["Destaques", "Mais Vendidos", "Novidades"],
      defaultDepartments: [
        { name: "Atendimento & Vendas", slug: "vendas" },
        { name: "Financeiro", slug: "financeiro" },
      ],
      defaultBookingCategories: [],
    },
  },
};

function tokenizeWords(value: string): Set<string> {
  const norm = normalizeText(value);
  return new Set(norm.split(/[^a-z0-9_]+/).filter(Boolean));
}

function hasAnyWord(tokens: Set<string>, normText: string, exactWords: string[], prefixWords: string[] = []): boolean {
  for (const w of exactWords) {
    if (tokens.has(w) || normText === w) return true;
  }
  for (const tok of tokens) {
    for (const pref of prefixWords) {
      if (tok.startsWith(pref)) return true;
    }
  }
  return false;
}

const EXACT_ALIAS_TO_UNIFIED: Record<string, UnifiedNicheId> = {};
for (const spec of Object.values(UNIFIED_NICHE_SPECS)) {
  EXACT_ALIAS_TO_UNIFIED[spec.id] = spec.id;
  for (const alias of spec.aliases) {
    EXACT_ALIAS_TO_UNIFIED[normalizeText(alias)] = spec.id;
  }
}

export function tryResolveUnifiedNicheId(input?: unknown): UnifiedNicheId | null {
  if (!input) return null;

  if (typeof input === "string") {
    return classifySingleString(input);
  }

  if (typeof input === "object") {
    const obj = input as Record<string, any>;
    const storeObj = obj.stores && typeof obj.stores === "object" ? obj.stores : {};
    const settings = (obj.settings && typeof obj.settings === "object" ? obj.settings : {}) as Record<string, any>;
    const storeSettings = (storeObj.settings && typeof storeObj.settings === "object" ? storeObj.settings : {}) as Record<string, any>;

    const explicitCandidates = [
      obj.primary_niche_id,
      storeObj.primary_niche_id,
      obj.niche_id,
      obj.nicheId,
      storeObj.niche_id,
      storeObj.nicheId,
      obj.segment,
      obj.type,
      obj.category,
      obj.niche,
      obj.sub_niche,
      obj.business_type,
      obj.store_type,
      obj.vertical,
      storeObj.segment,
      storeObj.type,
      storeObj.category,
      storeObj.niche,
      storeObj.sub_niche,
      storeObj.business_type,
      storeObj.store_type,
      storeObj.vertical,
      settings.primary_niche_id,
      settings.niche_id,
      settings.nicheId,
      settings.segment,
      settings.type,
      settings.niche,
      settings.sub_niche,
      settings.business_type,
      storeSettings.primary_niche_id,
      storeSettings.niche_id,
      storeSettings.nicheId,
      storeSettings.segment,
      storeSettings.type,
      storeSettings.niche,
      storeSettings.sub_niche,
      storeSettings.business_type,
    ];

    const enabledNichesRaw =
      Array.isArray(obj.enabled_niches)
        ? obj.enabled_niches
        : Array.isArray(storeObj.enabled_niches)
          ? storeObj.enabled_niches
          : Array.isArray(settings.enabled_niches)
            ? settings.enabled_niches
            : Array.isArray(storeSettings.enabled_niches)
              ? storeSettings.enabled_niches
              : [];

    const firstSpecificEnabled = enabledNichesRaw
      .map((item) => (typeof item === "string" ? classifySingleString(item) : null))
      .find((hit): hit is UnifiedNicheId => Boolean(hit && hit !== "generic" && hit !== "services"));

    let resolvedExplicit: UnifiedNicheId | null = null;
    for (const candidate of explicitCandidates) {
      if (typeof candidate === "string" && candidate.trim()) {
        const hit = classifySingleString(candidate);
        if (hit && hit !== "generic") {
          resolvedExplicit = hit;
          break;
        }
      }
    }

    const fallbackName = String(obj.name || storeObj.name || "");
    const fallbackDesc = String(obj.description || storeObj.description || "");
    const nameDescHit = classifySingleString(`${fallbackName} ${fallbackDesc}`);

    // Refina guarda-chuva amplo "services" quando enabled_niches ou nome/descrição
    // apontam para sub-nicho especializado de serviços (ex.: "Rafaella Beauty Studio").
    if (resolvedExplicit === "services") {
      if (firstSpecificEnabled) return firstSpecificEnabled;
      if (
        nameDescHit &&
        [
          "beauty_salon",
          "barbershop",
          "aesthetics_clinic",
          "dental",
          "psychology",
          "vet_petshop",
          "healthcare",
        ].includes(nameDescHit)
      ) {
        return nameDescHit;
      }
      return "services";
    }

    if (resolvedExplicit) {
      return resolvedExplicit;
    }

    if (firstSpecificEnabled) {
      return firstSpecificEnabled;
    }

    return nameDescHit;
  }

  return null;
}

/**
 * Classifica com precisão word-boundary erradicando colisões clássicas:
 * - "barbearia" NUNCA cai em gastronomia (.includes("bar"))
 * - "produtos" / "autocuidado" / "ultrassom" NUNCA caem em events / automotive / rental
 * - explicitSegment válido NUNCA é sobrescrito pelo nome fantasia
 */
export function resolveUnifiedNicheId(input?: unknown): UnifiedNicheId {
  return tryResolveUnifiedNicheId(input) || "retail";
}

function classifySingleString(raw: string): UnifiedNicheId | null {
  const norm = normalizeText(raw);
  if (!norm) return null;

  if (EXACT_ALIAS_TO_UNIFIED[norm]) {
    return EXACT_ALIAS_TO_UNIFIED[norm];
  }

  const tokens = tokenizeWords(norm);

  // 1. Especialidades específicas (verificadas ANTES de termos amplos como "bar", "auto", "produto")
  if (hasAnyWord(tokens, norm, ["barbearia", "barbeiro", "barber", "barbershop"], ["barbear"])) {
    return "barbershop";
  }
  if (
    hasAnyWord(
      tokens,
      norm,
      [
        "salao",
        "salon",
        "beauty",
        "beleza",
        "cabelo",
        "cabelos",
        "hair",
        "hairstyle",
        "hairdresser",
        "cabeleireiro",
        "cabeleireira",
        "manicure",
        "pedicure",
        "esmalteria",
        "unhas",
        "unha",
        "sobrancelha",
        "sobrancelhas",
        "cilios",
        "cilio",
        "maquiagem",
        "makeup",
        "megahair",
        "escovaria",
        "penteado",
        "penteados",
        "trancas",
        "mechas",
        "progressiva",
        "coloracao",
        "lash",
        "nail",
        "visagismo",
      ],
      ["cabeleir", "manicur", "esmalter", "sobrancelh", "maquiag"],
    )
  ) {
    return "beauty_salon";
  }
  if (hasAnyWord(tokens, norm, ["estetica", "harmonizacao", "spa", "biomedicina", "micropigmentacao", "depilacao", "massagem"], ["estetic", "harmoniz", "depilac"])) {
    return "aesthetics_clinic";
  }
  if (hasAnyWord(tokens, norm, ["odonto", "odontologia", "dentista", "ortodontia", "implantes", "endodontia"], ["odont", "dentist"])) {
    return "dental";
  }
  if (hasAnyWord(tokens, norm, ["psicologia", "psicologo", "psicanalise", "terapia", "terapeuta", "fonoaudiologia"], ["psicolog", "psicanal"])) {
    return "psychology";
  }
  if (hasAnyWord(tokens, norm, ["pet", "petshop", "veterinaria", "veterinario", "tosa", "racao", "agro", "agropecuaria"], ["veterin", "petshop"])) {
    return "vet_petshop";
  }
  if (hasAnyWord(tokens, norm, ["clinica", "medico", "medica", "saude", "consultorio", "fisioterapia", "nutricao", "exames"], ["clinic", "fisioterap", "medic"])) {
    return "healthcare";
  }

  // 2. Profissões regulamentadas / B2B
  if (hasAnyWord(tokens, norm, ["advocacia", "juridico", "advogado", "advogada", "direito", "legal", "oab"], ["advoc", "jurid"])) {
    return "law_firm";
  }
  if (hasAnyWord(tokens, norm, ["contabilidade", "contador", "contadora", "contabil", "fiscal", "tributario"], ["contab"])) {
    return "accounting";
  }

  // 3. Turismo
  if (hasAnyWord(tokens, norm, ["tourism", "turismo", "travel", "viagem", "viagens", "hotel", "pousada", "resort", "excursao", "excursoes", "roteiro", "roteiros", "cruzeiro", "antt", "passagem"], ["turis", "viag", "pousad", "excurs"])) {
    return "tourism";
  }

  // 4. Automotivo & Oficinas (antes de services genérico, sem match cego em "autocuidado")
  if (hasAnyWord(tokens, norm, ["automotive", "automotivo", "vehicles", "veiculos", "veiculo", "oficina", "mecanica", "mecanico", "autocenter", "concessionaria", "carros", "motos", "funilaria", "lavacar", "tech_repair"], ["automot", "veicul", "oficin", "mecanic", "concessionar"])) {
    return "automotive";
  }

  // 5. Gastronomia (token "bar" exato, nunca substring!)
  if (hasAnyWord(tokens, norm, ["gastronomy", "gastronomia", "restaurante", "restaurantes", "restaurant", "pizzaria", "hamburgueria", "lanchonete", "marmitaria", "padaria", "confeitaria", "doceria", "cafeteria", "bar", "bares", "acai", "hamburguer", "lanche", "pizza", "food"], ["gastro", "restauran", "pizz", "lanchon", "marmit", "confeit"])) {
    return "gastronomy";
  }

  // 6. Farmácia & Supermercado
  if (hasAnyWord(tokens, norm, ["pharmacy", "farmacia", "drogaria", "manipulacao", "suplementos"], ["farmac", "drogari"])) {
    return "pharmacy";
  }
  if (hasAnyWord(tokens, norm, ["supermarket", "supermercado", "mercado", "hortifruti", "acougue", "mercearia", "grocery", "emporio", "adega", "sacolao"], ["supermerc", "hortifrut", "acougu", "mercear"])) {
    return "market_perishables";
  }

  // 7. Imobiliária
  if (hasAnyWord(tokens, norm, ["real_estate", "imobiliaria", "imoveis", "imovel", "corretor", "corretora", "realtor"], ["imobil", "imove"])) {
    return "real_estate";
  }

  // 8. Eventos & Educação
  if (hasAnyWord(tokens, norm, ["events", "evento", "eventos", "show", "shows", "ingressos", "ingresso", "festa", "festas", "rental", "rental_events", "casamento"], ["event", "ingress"])) {
    return "events";
  }
  if (hasAnyWord(tokens, norm, ["education", "educacao", "curso", "cursos", "escola", "faculdade", "mentoria", "creator", "creators", "infoproduto"], ["educa", "mentor"])) {
    return "education";
  }

  // 9. Organizações / Empregos / Mídia
  if (hasAnyWord(tokens, norm, ["jobs", "empregos", "vagas", "recrutamento", "news", "noticias", "jornalismo", "collective", "cooperativa", "associacao", "associacao_comercial"], ["jornal", "associac", "cooperat"])) {
    return "organizations";
  }

  // 10. Serviços Gerais
  if (hasAnyWord(tokens, norm, ["services", "servicos", "servico", "assistencia", "conserto", "manutencao", "fitness", "academia", "consultoria", "reforma", "construction"], ["servic", "consultor"])) {
    return "services";
  }

  // 11. Varejo (Moda, Eletrônicos, Casa, Atacado)
  if (hasAnyWord(tokens, norm, ["retail", "varejo", "loja", "ecommerce", "moda", "roupas", "calcados", "vestuario", "boutique", "electronics", "eletronicos", "home_decor", "moveis", "wholesale", "atacado"], ["eletron", "vestuar", "calcad"])) {
    return "retail";
  }

  return null;
}

export function getUnifiedNicheSpec(storeOrNiche?: unknown): UnifiedNicheSpec {
  const id = resolveUnifiedNicheId(storeOrNiche);
  const spec = UNIFIED_NICHE_SPECS[id] || UNIFIED_NICHE_SPECS.retail;
  if (!spec.onboardingBlueprint.steps) {
    spec.onboardingBlueprint.steps = buildOnboardingStepsForNiche(spec.id);
  }
  return spec;
}

export function getNicheOnboardingStepBlueprints(
  storeOrNiche?: unknown,
): NicheOnboardingStepBlueprint[] {
  const spec = getUnifiedNicheSpec(storeOrNiche);
  return spec.onboardingBlueprint.steps || buildOnboardingStepsForNiche(spec.id);
}

function buildOnboardingStepsForNiche(nicheId: UnifiedNicheId): NicheOnboardingStepBlueprint[] {
  // 1. Turismo & Viagens (Agências, Operadoras, Receptivos, Excursões)
  if (nicheId === "tourism") {
    return [
      {
        id: "profile",
        category: "fundamentos",
        label: "Perfil e Dados da Agência",
        description: "Nome comercial, telefone, CNPJ e e-mail de atendimento.",
        iconKey: "Store",
        checkKey: "store_profile",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Perfil da agência completo",
        pendingLabel: "Complete os dados da agência",
      },
      {
        id: "logo",
        category: "fundamentos",
        label: "Logotipo e Identidade Visual",
        description: "Marca oficial exibida nas propostas, vouchers e App Oficial.",
        iconKey: "Camera",
        checkKey: "store_logo",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Logotipo cadastrado",
        pendingLabel: "Envie o logotipo da agência",
      },
      {
        id: "address",
        category: "fundamentos",
        label: "Localização da Agência",
        description: "Endereço físico ou atendimento online/regional.",
        iconKey: "MapPin",
        checkKey: "store_address",
        targetRoute: "/workspace/configuracoes?tab=contato",
        completedLabel: "Localização configurada",
        pendingLabel: "Defina a cidade e endereço da sede",
      },
      {
        id: "payment",
        category: "fundamentos",
        label: "Formas de Pagamento & Pix",
        description: "Chave Pix, parcelas e gateway de cobrança.",
        iconKey: "CreditCard",
        checkKey: "store_payment",
        targetRoute: "/workspace/configuracoes?tab=checkout",
        completedLabel: "Recebimento configurado",
        pendingLabel: "Configure Pix e parcelamento",
      },
      {
        id: "suppliers",
        category: "operacao",
        label: "Operadoras & Consolidadoras",
        description: "Conecte Wooba, InfoTravel ou fornecedores parceiros.",
        iconKey: "Compass",
        checkKey: "tourism_suppliers",
        targetRoute: "/workspace/turismo/fornecedores",
        completedLabel: "Fornecedores configurados",
        pendingLabel: "Cadastre operadoras ou consolidadoras",
      },
      {
        id: "categories",
        category: "catalogo",
        label: "Segmentos de Viagem",
        description: "Pacotes, aéreo, cruzeiros, hotéis e seguros.",
        iconKey: "Layers",
        checkKey: "categories_count",
        targetRoute: "/workspace/catalogo/categorias",
        completedLabel: "Segmentos cadastrados",
        pendingLabel: "Organize seus segmentos de viagem",
      },
      {
        id: "first_offering",
        category: "catalogo",
        label: "Primeiro Pacote ou Roteiro",
        description: "Cadastre uma viagem ou excursão com fotos e valor.",
        iconKey: "ShoppingBag",
        checkKey: "tourism_offerings",
        targetRoute: "/workspace/catalogo/produtos/novo",
        completedLabel: "Roteiros publicados na vitrine",
        pendingLabel: "Cadastre seu primeiro pacote ou roteiro",
      },
      {
        id: "policies",
        category: "operacao",
        label: "Políticas de Viagem & Embarque ANAC",
        description: "Regras de cancelamento, validade de cotações, embarque ANAC e LGPD.",
        iconKey: "FileText",
        checkKey: "store_policies",
        targetRoute: "/workspace/configuracoes?tab=politicas",
        completedLabel: "Políticas de viagem ativas",
        pendingLabel: "Defina políticas de viagem e embarque",
      },
      {
        id: "first_sale",
        category: "conversao",
        label: "Primeira Proposta ou Reserva",
        description: "Envie sua primeira cotação interativa ao cliente.",
        iconKey: "FileText",
        checkKey: "tourism_proposals",
        targetRoute: "/workspace/turismo/propostas",
        completedLabel: "Propostas emitidas",
        pendingLabel: "Crie sua primeira proposta interativa",
      },
      {
        id: "branded_app",
        category: "divulgacao",
        label: "App Oficial & Link Bio",
        description: "Personalize seu app estilo agência e link na bio.",
        iconKey: "Smartphone",
        checkKey: "branded_app",
        targetRoute: "/workspace/configuracoes/pwa",
        completedLabel: "App Oficial ativo",
        pendingLabel: "Ative o App Oficial da agência",
      },
    ];
  }

  // 2. Gastronomia & Delivery (Restaurantes, Pizzarias, Hamburguerias, Padarias)
  if (nicheId === "gastronomy") {
    return [
      {
        id: "profile",
        category: "fundamentos",
        label: "Perfil do Restaurante",
        description: "Nome comercial, WhatsApp de pedidos e CNPJ.",
        iconKey: "Store",
        checkKey: "store_profile",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Perfil completo",
        pendingLabel: "Complete os dados do restaurante",
      },
      {
        id: "logo",
        category: "fundamentos",
        label: "Logotipo & Marca do Cardápio",
        description: "Identidade visual exibida no cardápio digital e sacola.",
        iconKey: "Camera",
        checkKey: "store_logo",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Logotipo cadastrado",
        pendingLabel: "Envie a marca do restaurante",
      },
      {
        id: "address",
        category: "fundamentos",
        label: "Endereço da Cozinha ou Loja",
        description: "Ponto de partida para cálculo de raio de entrega e retirada.",
        iconKey: "MapPin",
        checkKey: "store_address",
        targetRoute: "/workspace/configuracoes?tab=contato",
        completedLabel: "Endereço configurado",
        pendingLabel: "Informe o endereço da unidade",
      },
      {
        id: "payment",
        category: "fundamentos",
        label: "Formas de Pagamento & Pix",
        description: "Chave Pix, maquininha na entrega e pagamento online.",
        iconKey: "CreditCard",
        checkKey: "store_payment",
        targetRoute: "/workspace/configuracoes?tab=checkout",
        completedLabel: "Pagamentos configurados",
        pendingLabel: "Configure Pix e formas na entrega",
      },
      {
        id: "delivery_zones",
        category: "operacao",
        label: "Raio, Taxas de Entrega & Bairros",
        description: "Tempo de preparo, faixas de KM e taxas por bairro.",
        iconKey: "Truck",
        checkKey: "delivery_config",
        targetRoute: "/workspace/configuracoes?tab=entrega",
        completedLabel: "Matriz de entrega configurada",
        pendingLabel: "Defina taxas e tempo de preparo",
      },
      {
        id: "hours",
        category: "operacao",
        label: "Horários de Funcionamento",
        description: "Turnos de abertura da cozinha e pausa de emergência.",
        iconKey: "Clock",
        checkKey: "store_hours",
        targetRoute: "/workspace/configuracoes?tab=horarios",
        completedLabel: "Horários definidos",
        pendingLabel: "Configure o horário de atendimento",
      },
      {
        id: "categories",
        category: "catalogo",
        label: "Categorias do Cardápio",
        description: "Pratos principais, lanches, bebidas e sobremesas.",
        iconKey: "Layers",
        checkKey: "categories_count",
        targetRoute: "/workspace/catalogo/categorias",
        completedLabel: "Categorias criadas",
        pendingLabel: "Crie as seções do cardápio",
      },
      {
        id: "first_offering",
        category: "catalogo",
        label: "Primeiro Prato ou Item",
        description: "Cadastre prato com foto, preço e adicionais.",
        iconKey: "ShoppingBag",
        checkKey: "products_count",
        targetRoute: "/workspace/catalogo/produtos/novo",
        completedLabel: "Cardápio com itens ativos",
        pendingLabel: "Adicione o primeiro item ao cardápio",
      },
      {
        id: "first_sale",
        category: "conversao",
        label: "Primeiro Pedido Recebido",
        description: "Primeiro pedido recebido no cardápio digital ou PDV.",
        iconKey: "ShoppingBag",
        checkKey: "orders_count",
        targetRoute: "/workspace/pedidos",
        completedLabel: "Pedidos realizados",
        pendingLabel: "Aguardando primeiro pedido",
      },
      {
        id: "branded_app",
        category: "divulgacao",
        label: "Cardápio Digital & App Oficial",
        description: "Ative o aplicativo próprio de delivery sem comissões.",
        iconKey: "Smartphone",
        checkKey: "branded_app",
        targetRoute: "/workspace/configuracoes/pwa",
        completedLabel: "App de Delivery ativo",
        pendingLabel: "Ative seu App Oficial de Delivery",
      },
    ];
  }

  // 3. Beleza, Estética, Clínicas, Odonto, Psicologia & Petshop
  if (
    nicheId === "beauty_salon" ||
    nicheId === "barbershop" ||
    nicheId === "aesthetics_clinic" ||
    nicheId === "healthcare" ||
    nicheId === "dental" ||
    nicheId === "psychology" ||
    nicheId === "vet_petshop"
  ) {
    return [
      {
        id: "profile",
        category: "fundamentos",
        label: "Perfil do Espaço ou Clínica",
        description: "Nome comercial, WhatsApp de agendamento e registro.",
        iconKey: "Store",
        checkKey: "store_profile",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Perfil completo",
        pendingLabel: "Complete os dados de contato",
      },
      {
        id: "logo",
        category: "fundamentos",
        label: "Logotipo & Identidade Visual",
        description: "Marca exibida na agenda online e confirmações.",
        iconKey: "Camera",
        checkKey: "store_logo",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Logotipo cadastrado",
        pendingLabel: "Envie o logotipo do espaço",
      },
      {
        id: "address",
        category: "fundamentos",
        label: "Endereço de Atendimento",
        description: "Localização do consultório, clínica ou estúdio.",
        iconKey: "MapPin",
        checkKey: "store_address",
        targetRoute: "/workspace/configuracoes?tab=contato",
        completedLabel: "Localização configurada",
        pendingLabel: "Informe o endereço de atendimento",
      },
      {
        id: "payment",
        category: "fundamentos",
        label: "Formas de Pagamento & Sinal",
        description: "Chave Pix, regras de sinal antecipado e cobrança.",
        iconKey: "CreditCard",
        checkKey: "store_payment",
        targetRoute: "/workspace/configuracoes?tab=checkout",
        completedLabel: "Recebimento configurado",
        pendingLabel: "Configure Pix e política de sinal",
      },
      {
        id: "hours",
        category: "operacao",
        label: "Grade de Horários & Expediente",
        description: "Dias e turnos disponíveis para agendamento online.",
        iconKey: "Clock",
        checkKey: "store_hours",
        targetRoute: "/workspace/configuracoes?tab=horarios",
        completedLabel: "Grade de horários ativa",
        pendingLabel: "Defina os horários de atendimento",
      },
      {
        id: "categories",
        category: "catalogo",
        label: "Especialidades & Categorias",
        description: "Organize procedimentos e serviços por categoria.",
        iconKey: "Layers",
        checkKey: "categories_count",
        targetRoute: "/workspace/catalogo/categorias",
        completedLabel: "Especialidades organizadas",
        pendingLabel: "Crie categorias de procedimentos",
      },
      {
        id: "first_offering",
        category: "catalogo",
        label: "Primeiro Serviço ou Procedimento",
        description: "Cadastre serviço com duração, valor e profissional.",
        iconKey: "Calendar",
        checkKey: "services_catalog",
        targetRoute: "/workspace/agenda/servicos",
        completedLabel: "Serviços cadastrados na agenda",
        pendingLabel: "Cadastre o primeiro serviço agendável",
      },
      {
        id: "policies",
        category: "operacao",
        label: "Política de Agendamento & Faltas",
        description: "Termos de remarcação, tolerância e privacidade.",
        iconKey: "FileText",
        checkKey: "store_policies",
        targetRoute: "/workspace/configuracoes?tab=politicas",
        completedLabel: "Políticas configuradas",
        pendingLabel: "Defina regras de remarcação e faltas",
      },
      {
        id: "first_sale",
        category: "conversao",
        label: "Primeiro Agendamento Confirmado",
        description: "Primeira reserva registrada na agenda digital.",
        iconKey: "Calendar",
        checkKey: "appointments_or_orders",
        targetRoute: "/workspace/agenda",
        completedLabel: "Agendamentos ativos",
        pendingLabel: "Registre o primeiro agendamento",
      },
      {
        id: "branded_app",
        category: "divulgacao",
        label: "App de Agendamento & PWA",
        description: "Ative o aplicativo próprio para clientes agendarem.",
        iconKey: "Smartphone",
        checkKey: "branded_app",
        targetRoute: "/workspace/configuracoes/pwa",
        completedLabel: "App de Agendamento ativo",
        pendingLabel: "Ative seu App Oficial de Agendamento",
      },
    ];
  }

  // 4. Eventos, Shows & Ingressos
  if (nicheId === "events") {
    return [
      {
        id: "profile",
        category: "fundamentos",
        label: "Perfil do Organizador ou Casa",
        description: "Nome oficial da produtora, contato e CNPJ.",
        iconKey: "Store",
        checkKey: "store_profile",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Perfil do organizador completo",
        pendingLabel: "Complete os dados da produtora",
      },
      {
        id: "logo",
        category: "fundamentos",
        label: "Logotipo da Produtora",
        description: "Marca exibida nos ingressos, vouchers e vitrine.",
        iconKey: "Camera",
        checkKey: "store_logo",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Logotipo cadastrado",
        pendingLabel: "Envie o logotipo oficial",
      },
      {
        id: "address",
        category: "fundamentos",
        label: "Localização ou Sede",
        description: "Endereço principal da casa de eventos ou produtora.",
        iconKey: "MapPin",
        checkKey: "store_address",
        targetRoute: "/workspace/configuracoes?tab=contato",
        completedLabel: "Endereço configurado",
        pendingLabel: "Informe a cidade e endereço base",
      },
      {
        id: "payment",
        category: "fundamentos",
        label: "Recebimento & Chave Pix",
        description: "Configuração de Pix e gateway para venda de lotes.",
        iconKey: "CreditCard",
        checkKey: "store_payment",
        targetRoute: "/workspace/configuracoes?tab=checkout",
        completedLabel: "Bilheteria pronta para receber",
        pendingLabel: "Configure Pix para venda de ingressos",
      },
      {
        id: "categories",
        category: "catalogo",
        label: "Categorias de Eventos",
        description: "Shows, workshops, festas, esportes ou corporativo.",
        iconKey: "Layers",
        checkKey: "categories_count",
        targetRoute: "/workspace/catalogo/categorias",
        completedLabel: "Categorias configuradas",
        pendingLabel: "Crie categorias para seus eventos",
      },
      {
        id: "first_offering",
        category: "catalogo",
        label: "Publicar Primeiro Evento",
        description: "Crie evento com data, local e lotes de ingressos.",
        iconKey: "Ticket",
        checkKey: "events_count",
        targetRoute: "/workspace/eventos",
        completedLabel: "Eventos publicados",
        pendingLabel: "Publique seu primeiro evento e lote",
      },
      {
        id: "policies",
        category: "operacao",
        label: "Políticas de Meia-Entrada & Cancelamento",
        description: "Regras de reembolso, titularidade e acesso ao local.",
        iconKey: "FileText",
        checkKey: "store_policies",
        targetRoute: "/workspace/configuracoes?tab=politicas",
        completedLabel: "Termos de bilheteria ativos",
        pendingLabel: "Defina regras de acesso e cancelamento",
      },
      {
        id: "first_sale",
        category: "conversao",
        label: "Primeiro Ingresso Emitido",
        description: "Primeira inscrição ou venda de lote confirmada.",
        iconKey: "Ticket",
        checkKey: "orders_count",
        targetRoute: "/workspace/pedidos",
        completedLabel: "Ingressos emitidos",
        pendingLabel: "Aguardando primeira venda de ingresso",
      },
      {
        id: "branded_app",
        category: "divulgacao",
        label: "App Oficial de Eventos & Bilheteria",
        description: "Publique o app de eventos com carteira de ingressos.",
        iconKey: "Smartphone",
        checkKey: "branded_app",
        targetRoute: "/workspace/configuracoes/pwa",
        completedLabel: "App de Eventos ativo",
        pendingLabel: "Ative seu App Oficial de Eventos",
      },
    ];
  }

  // 5. Oficinas, Centros Automotivos & Assistência Técnica
  if (nicheId === "automotive") {
    return [
      {
        id: "profile",
        category: "fundamentos",
        label: "Perfil da Oficina ou Centro Automotivo",
        description: "Nome comercial, WhatsApp técnico e CNPJ.",
        iconKey: "Store",
        checkKey: "store_profile",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Perfil completo",
        pendingLabel: "Complete os dados da oficina",
      },
      {
        id: "logo",
        category: "fundamentos",
        label: "Logotipo da Oficina",
        description: "Marca impressa nas ordens de serviço e orçamentos.",
        iconKey: "Camera",
        checkKey: "store_logo",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Logotipo cadastrado",
        pendingLabel: "Envie o logotipo da oficina",
      },
      {
        id: "address",
        category: "fundamentos",
        label: "Endereço da Oficina",
        description: "Localização para recepção de veículos e clientes.",
        iconKey: "MapPin",
        checkKey: "store_address",
        targetRoute: "/workspace/configuracoes?tab=contato",
        completedLabel: "Endereço configurado",
        pendingLabel: "Informe o endereço da oficina",
      },
      {
        id: "payment",
        category: "fundamentos",
        label: "Formas de Pagamento & Pix",
        description: "Chave Pix, parcelamento de serviços e peças.",
        iconKey: "CreditCard",
        checkKey: "store_payment",
        targetRoute: "/workspace/configuracoes?tab=checkout",
        completedLabel: "Recebimento configurado",
        pendingLabel: "Configure Pix e formas de pagamento",
      },
      {
        id: "hours",
        category: "operacao",
        label: "Horário de Recepção & Pátio",
        description: "Expediente de atendimento técnico e entrega.",
        iconKey: "Clock",
        checkKey: "store_hours",
        targetRoute: "/workspace/configuracoes?tab=horarios",
        completedLabel: "Horários definidos",
        pendingLabel: "Configure o expediente da oficina",
      },
      {
        id: "categories",
        category: "catalogo",
        label: "Categorias de Serviços & Peças",
        description: "Revisão, mecânica, elétrica, estética ou peças.",
        iconKey: "Layers",
        checkKey: "categories_count",
        targetRoute: "/workspace/catalogo/categorias",
        completedLabel: "Categorias cadastradas",
        pendingLabel: "Crie categorias de mão de obra e peças",
      },
      {
        id: "first_offering",
        category: "catalogo",
        label: "Primeiro Serviço ou Peça",
        description: "Cadastre mão de obra padrão ou item de reposição.",
        iconKey: "Wrench",
        checkKey: "services_catalog",
        targetRoute: "/workspace/catalogo/produtos/novo",
        completedLabel: "Tabela de serviços ativa",
        pendingLabel: "Cadastre o primeiro serviço ou peça",
      },
      {
        id: "policies",
        category: "operacao",
        label: "Garantia de Serviços & Termos",
        description: "Prazo de garantia legal de peças e mão de obra.",
        iconKey: "FileText",
        checkKey: "store_policies",
        targetRoute: "/workspace/configuracoes?tab=politicas",
        completedLabel: "Termos de garantia ativos",
        pendingLabel: "Defina condições de garantia e aprovação",
      },
      {
        id: "first_sale",
        category: "conversao",
        label: "Primeiro Orçamento Técnico",
        description: "Registre seu primeiro orçamento ou ordem de serviço.",
        iconKey: "FileText",
        checkKey: "service_orders_or_orders",
        targetRoute: "/workspace/orcamentos",
        completedLabel: "Orçamentos emitidos",
        pendingLabel: "Emita seu primeiro orçamento",
      },
      {
        id: "branded_app",
        category: "divulgacao",
        label: "App da Oficina & Acompanhamento",
        description: "Ative o app para clientes acompanharem serviços.",
        iconKey: "Smartphone",
        checkKey: "branded_app",
        targetRoute: "/workspace/configuracoes/pwa",
        completedLabel: "App da Oficina ativo",
        pendingLabel: "Ative o App Oficial da oficina",
      },
    ];
  }

  // 6. Imobiliária & Corretores
  if (nicheId === "real_estate") {
    return [
      {
        id: "profile",
        category: "fundamentos",
        label: "Perfil da Imobiliária ou Corretor",
        description: "Nome comercial, CRECI/CNPJ e WhatsApp de plantão.",
        iconKey: "Store",
        checkKey: "store_profile",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Perfil completo",
        pendingLabel: "Complete os dados da imobiliária",
      },
      {
        id: "logo",
        category: "fundamentos",
        label: "Logotipo & Marca Imobiliária",
        description: "Identidade visual nas fichas de imóveis e propostas.",
        iconKey: "Camera",
        checkKey: "store_logo",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Logotipo cadastrado",
        pendingLabel: "Envie o logotipo da imobiliária",
      },
      {
        id: "address",
        category: "fundamentos",
        label: "Endereço da Sede ou Região",
        description: "Localização do escritório e praça de atuação.",
        iconKey: "MapPin",
        checkKey: "store_address",
        targetRoute: "/workspace/configuracoes?tab=contato",
        completedLabel: "Localização configurada",
        pendingLabel: "Informe o endereço do escritório",
      },
      {
        id: "payment",
        category: "fundamentos",
        label: "Dados de Recebimento & Pix",
        description: "Chave Pix para reservas, sinais e taxas.",
        iconKey: "CreditCard",
        checkKey: "store_payment",
        targetRoute: "/workspace/configuracoes?tab=checkout",
        completedLabel: "Recebimento configurado",
        pendingLabel: "Configure a chave Pix da imobiliária",
      },
      {
        id: "categories",
        category: "catalogo",
        label: "Tipos de Imóveis",
        description: "Apartamentos, casas, terrenos, salas comerciais e rurais.",
        iconKey: "Layers",
        checkKey: "categories_count",
        targetRoute: "/workspace/catalogo/categorias",
        completedLabel: "Tipologias criadas",
        pendingLabel: "Organize as categorias de imóveis",
      },
      {
        id: "first_offering",
        category: "catalogo",
        label: "Primeiro Imóvel na Carteira",
        description: "Cadastre imóvel para venda, locação ou temporada.",
        iconKey: "Building2",
        checkKey: "classifieds_or_products",
        targetRoute: "/workspace/catalogo/produtos/novo",
        completedLabel: "Imóveis publicados na vitrine",
        pendingLabel: "Cadastre o primeiro imóvel",
      },
      {
        id: "policies",
        category: "operacao",
        label: "Termos de Visita, Locação & Privacidade",
        description: "Políticas de agendamento de visita, proposta e LGPD.",
        iconKey: "FileText",
        checkKey: "store_policies",
        targetRoute: "/workspace/configuracoes?tab=politicas",
        completedLabel: "Políticas imobiliárias ativas",
        pendingLabel: "Defina os termos de visita e negociação",
      },
      {
        id: "first_sale",
        category: "conversao",
        label: "Contratos & Propostas Imobiliárias",
        description: "Emita ou acompanhe propostas e contratos de imóveis.",
        iconKey: "FileText",
        checkKey: "contracts_or_proposals",
        targetRoute: "/workspace/contratos",
        completedLabel: "Contratos ativos",
        pendingLabel: "Crie seu primeiro contrato ou proposta",
      },
      {
        id: "branded_app",
        category: "divulgacao",
        label: "App da Imobiliária & Vitrine",
        description: "Publique o app oficial com busca de imóveis.",
        iconKey: "Smartphone",
        checkKey: "branded_app",
        targetRoute: "/workspace/configuracoes/pwa",
        completedLabel: "App Imobiliário ativo",
        pendingLabel: "Ative o App Oficial da imobiliária",
      },
    ];
  }

  // 7. Jurídico, Contabilidade, Educação, Organizações & Serviços Profissionais
  if (
    nicheId === "law_firm" ||
    nicheId === "accounting" ||
    nicheId === "education" ||
    nicheId === "services" ||
    nicheId === "organizations"
  ) {
    return [
      {
        id: "profile",
        category: "fundamentos",
        label: "Perfil do Escritório ou Empresa",
        description: "Identificação institucional, telefone e CNPJ.",
        iconKey: "Store",
        checkKey: "store_profile",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Perfil institucional completo",
        pendingLabel: "Complete os dados institucionais",
      },
      {
        id: "logo",
        category: "fundamentos",
        label: "Logotipo Institucional",
        description: "Identidade visual para propostas, contratos e portal.",
        iconKey: "Camera",
        checkKey: "store_logo",
        targetRoute: "/workspace/configuracoes?tab=vitrine",
        completedLabel: "Logotipo cadastrado",
        pendingLabel: "Envie o logotipo institucional",
      },
      {
        id: "address",
        category: "fundamentos",
        label: "Endereço da Sede ou Atendimento",
        description: "Localização presencial ou área de atuação remota.",
        iconKey: "MapPin",
        checkKey: "store_address",
        targetRoute: "/workspace/configuracoes?tab=contato",
        completedLabel: "Localização configurada",
        pendingLabel: "Informe o endereço da sede",
      },
      {
        id: "payment",
        category: "fundamentos",
        label: "Honorários, Mensalidades & Pix",
        description: "Chave Pix e métodos de faturamento para clientes.",
        iconKey: "CreditCard",
        checkKey: "store_payment",
        targetRoute: "/workspace/configuracoes?tab=checkout",
        completedLabel: "Recebimento configurado",
        pendingLabel: "Configure Pix e formas de cobrança",
      },
      {
        id: "hours",
        category: "operacao",
        label: "Horários de Atendimento",
        description: "Expediente para reuniões, consultas e suporte.",
        iconKey: "Clock",
        checkKey: "store_hours",
        targetRoute: "/workspace/configuracoes?tab=horarios",
        completedLabel: "Expediente configurado",
        pendingLabel: "Defina os horários de atendimento",
      },
      {
        id: "categories",
        category: "catalogo",
        label: "Áreas de Atuação & Serviços",
        description: "Segmentação do portfólio de serviços ou cursos.",
        iconKey: "Layers",
        checkKey: "categories_count",
        targetRoute: "/workspace/catalogo/categorias",
        completedLabel: "Áreas cadastradas",
        pendingLabel: "Organize suas áreas de atuação",
      },
      {
        id: "first_offering",
        category: "catalogo",
        label: "Primeiro Serviço ou Plano",
        description: "Cadastre serviço, consultoria ou pacote de honorários.",
        iconKey: "ShoppingBag",
        checkKey: "services_catalog",
        targetRoute: "/workspace/catalogo/produtos/novo",
        completedLabel: "Portfólio de serviços ativo",
        pendingLabel: "Cadastre o primeiro serviço ou plano",
      },
      {
        id: "policies",
        category: "operacao",
        label: "Termos de Prestação de Serviço & LGPD",
        description: "Cláusulas padrão de confidencialidade e contratação.",
        iconKey: "FileText",
        checkKey: "store_policies",
        targetRoute: "/workspace/configuracoes?tab=politicas",
        completedLabel: "Termos jurídicos configurados",
        pendingLabel: "Defina políticas e termos de serviço",
      },
      {
        id: "first_sale",
        category: "conversao",
        label: "Primeiro Contrato ou Orçamento",
        description: "Emita sua primeira proposta ou contrato digital.",
        iconKey: "FileText",
        checkKey: "contracts_or_proposals",
        targetRoute: "/workspace/contratos",
        completedLabel: "Contratos ou propostas emitidos",
        pendingLabel: "Emita seu primeiro contrato ou orçamento",
      },
      {
        id: "branded_app",
        category: "divulgacao",
        label: "Portal do Cliente & App Oficial",
        description: "Ative a área do cliente com acompanhamento e documentos.",
        iconKey: "Smartphone",
        checkKey: "branded_app",
        targetRoute: "/workspace/configuracoes/pwa",
        completedLabel: "Portal do Cliente ativo",
        pendingLabel: "Ative o App Oficial e Portal do Cliente",
      },
    ];
  }

  // 8. Varejo, Moda, Farmácia, Supermercado & Comércio Físico (retail, market_perishables, pharmacy, generic)
  return [
    {
      id: "profile",
      category: "fundamentos",
      label: "Perfil e Dados da Loja",
      description: "Nome comercial, telefone, CNPJ e e-mail de contato.",
      iconKey: "Store",
      checkKey: "store_profile",
      targetRoute: "/workspace/configuracoes?tab=vitrine",
      completedLabel: "Perfil completo",
      pendingLabel: "Pendente complemento de dados",
    },
    {
      id: "logo",
      category: "fundamentos",
      label: "Logotipo da Loja",
      description: "Identidade visual da marca para o cabeçalho e recibos.",
      iconKey: "Camera",
      checkKey: "store_logo",
      targetRoute: "/workspace/configuracoes?tab=vitrine",
      completedLabel: "Logotipo ou ícone cadastrados",
      pendingLabel: "Envie a imagem da sua marca",
    },
    {
      id: "address",
      category: "fundamentos",
      label: "Endereço Físico ou Sede",
      description: "Endereço de saída dos fretes e retirada presencial.",
      iconKey: "MapPin",
      checkKey: "store_address",
      targetRoute: "/workspace/configuracoes?tab=contato",
      completedLabel: "Endereço completo",
      pendingLabel: "Informe o endereço da loja",
    },
    {
      id: "payment",
      category: "fundamentos",
      label: "Formas de Pagamento & Pix",
      description: "Configuração de chave Pix manual e métodos de cobrança.",
      iconKey: "CreditCard",
      checkKey: "store_payment",
      targetRoute: "/workspace/configuracoes?tab=checkout",
      completedLabel: "Pix ativado",
      pendingLabel: "Ative o Pix para receber pagamentos",
    },
    {
      id: "shipping",
      category: "operacao",
      label: "Tabelas de Frete e Entrega",
      description: "Opções de envio por região ou retirada presencial.",
      iconKey: "Truck",
      checkKey: "shipping_rates",
      targetRoute: "/workspace/logistica/tabelas",
      completedLabel: "Tabelas de entrega ativas",
      pendingLabel: "Cadastre uma taxa de entrega",
    },
    {
      id: "categories",
      category: "catalogo",
      label: "Categorias de Produtos",
      description: "Organização do catálogo por seções e departamentos.",
      iconKey: "Layers",
      checkKey: "categories_count",
      targetRoute: "/workspace/catalogo/categorias",
      completedLabel: "Categorias cadastradas",
      pendingLabel: "Crie a primeira categoria",
    },
    {
      id: "first_product",
      category: "catalogo",
      label: "Cadastro do Primeiro Produto",
      description: "Inclusão de produto com título, preço e fotos na vitrine.",
      iconKey: "ShoppingBag",
      checkKey: "products_count",
      targetRoute: "/workspace/catalogo/produtos/novo",
      completedLabel: "Produtos ativos no catálogo",
      pendingLabel: "Adicione seu primeiro produto",
    },
    {
      id: "stock",
      category: "catalogo",
      label: "Estoque Inicial por Variação",
      description: "Disponibilização de saldo para venda por variação.",
      iconKey: "Package",
      checkKey: "stock_variants",
      targetRoute: "/workspace/estoque",
      completedLabel: "Saldo de estoque configurado",
      pendingLabel: "Adicione estoque aos produtos",
    },
    {
      id: "policies",
      category: "operacao",
      label: "Políticas Comerciais da Loja",
      description: "Termos de trocas, devoluções e privacidade.",
      iconKey: "FileText",
      checkKey: "store_policies",
      targetRoute: "/workspace/configuracoes?tab=politicas",
      completedLabel: "Políticas configuradas",
      pendingLabel: "Defina as regras comerciais",
    },
    {
      id: "first_order",
      category: "conversao",
      label: "Primeiro Pedido Realizado",
      description: "Primeira venda efetuada no e-commerce ou no PDV.",
      iconKey: "ShoppingBag",
      checkKey: "orders_count",
      targetRoute: "/workspace/pedidos",
      completedLabel: "Pedidos recebidos",
      pendingLabel: "Aguardando primeira venda",
    },
    {
      id: "branded_app",
      category: "divulgacao",
      label: "App Oficial & PWA",
      description: "Ativação do App próprio com catálogo e sacola.",
      iconKey: "Smartphone",
      checkKey: "branded_app",
      targetRoute: "/workspace/configuracoes/pwa",
      completedLabel: "App Oficial ativo",
      pendingLabel: "Ative e personalize seu App Oficial",
    },
  ];
}

for (const spec of Object.values(UNIFIED_NICHE_SPECS)) {
  spec.onboardingBlueprint.steps = buildOnboardingStepsForNiche(spec.id);
}

export function listSellableNicheSystems(): UnifiedNicheSpec[] {
  return Object.values(UNIFIED_NICHE_SPECS).filter((s) => s.id !== "generic");
}

export interface CanonicalSegmentOption {
  id: UnifiedNicheId;
  label: string;
  shortLabel: string;
  description: string;
  macroVertical: CanonicalVerticalId;
}

export function listCanonicalSegmentOptions(): CanonicalSegmentOption[] {
  const sellable = listSellableNicheSystems().map((s) => ({
    id: s.id,
    label: s.label,
    shortLabel: s.shortLabel,
    description: s.description,
    macroVertical: s.macroVertical,
  }));
  const generic = UNIFIED_NICHE_SPECS.generic;
  return [
    ...sellable,
    {
      id: generic.id,
      label: `${generic.label} (Outros)`,
      shortLabel: generic.shortLabel,
      description: generic.description,
      macroVertical: generic.macroVertical,
    },
  ];
}

export function getBookingCategoryLabelFromSsot(categorySlug?: string | null): string {
  if (!categorySlug) return "Serviço Agendado";
  const key = normalizeText(categorySlug);
  for (const spec of Object.values(UNIFIED_NICHE_SPECS)) {
    const found = spec.onboardingBlueprint.defaultBookingCategories.find(
      (c) => normalizeText(c.slug) === key,
    );
    if (found) return found.label;
  }
  if (key === "geral") return "Atendimento Geral";
  return categorySlug.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ---------------------------------------------------------------------------
// Catálogo Canônico de Blocos & Templates de Automação WhatsApp por Nicho (SSOT)
// Zero mistura de nichos (Prompt #54 / #55): Turismo nunca vê Mobilidade/Varejo.
// ---------------------------------------------------------------------------

export type WhatsAppTypedButtonKind = "quick_reply" | "url" | "phone" | "pix_copy";

export interface WhatsAppTypedButton {
  type: WhatsAppTypedButtonKind;
  label: string;
  value?: string;
}

export interface WhatsAppNicheBlock {
  id: string;
  title: string;
  description: string;
  steps: [string, string, string];
  actionTitle: string;
  actionKey: string;
  icon: "plane" | "bag" | "car" | "bot" | "file";
}

export interface WhatsAppNicheTemplatePreset {
  shortcut: string;
  header: string;
  category: string;
  body: string;
  buttons: WhatsAppTypedButton[];
  format?: "standard" | "carousel";
  carouselHint?: string;
}

export interface WhatsAppNicheCatalog {
  tabLabel: string;
  variables: string[];
  sampleValues: Record<string, string>;
  flowVariablesHint: string;
  defaultFooter: string;
  templates: WhatsAppNicheTemplatePreset[];
  blocks: WhatsAppNicheBlock[];
}

export function isStoreMobilityContext(store?: Record<string, any> | null): boolean {
  if (!store || typeof store !== "object") return false;
  const settings = (store.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
  const raw = [
    store.niche,
    store.category,
    store.segment,
    store.type,
    settings.niche,
    settings.segment,
    settings.type,
    settings.vertical,
  ]
    .filter(Boolean)
    .map((v) => normalizeText(String(v)))
    .join(" ");
  return /(mobilidade|motolink|waesy_go|corrida|frete|transportadora|motoboy|delivery_fleet)/i.test(raw);
}

export function getWhatsAppNicheCatalog(
  nicheId: UnifiedNicheId,
  storeName?: string | null,
  options?: { isMobilityContext?: boolean },
): WhatsAppNicheCatalog {
  const safeStoreName = String(storeName || "").trim() || "Atendimento Oficial";

  if (options?.isMobilityContext === true) {
    return {
      tabLabel: "Blocos do Segmento",
      defaultFooter: safeStoreName,
      variables: ["{{nome_cliente}}", "{{origem}}", "{{destino}}", "{{codigo_otp}}", "{{link_rastreio}}"],
      sampleValues: {
        nome_cliente: "Rafael Costa",
        origem: "Av. Brasil, 1200",
        destino: "Aeroporto Regional",
        codigo_otp: "4829",
        link_rastreio: "https://app.mobilidade.com/corrida/4829",
      },
      flowVariablesHint: "{{nome_cliente}}, {{origem}}, {{destino}}, {{codigo_otp}}, {{link_rastreio}}",
      templates: [
        {
          shortcut: "confirmacao_corrida_otp",
          header: "Corrida Confirmada",
          category: "confirmacao",
          body: "Olá {{nome_cliente}}, seu motorista está a caminho de {{origem}} até {{destino}}. Código de embarque: {{codigo_otp}}. Acompanhe em {{link_rastreio}}.",
          buttons: [{ type: "url", label: "Rastrear Corrida", value: "{{link_rastreio}}" }],
        },
        {
          shortcut: "cotacao_frete_urbano",
          header: "Cotação de Frete",
          category: "orcamento",
          body: "Olá {{nome_cliente}}, calculamos seu frete de {{origem}} até {{destino}} com a {{loja}}. Deseja confirmar o despacho agora?",
          buttons: [
            { type: "quick_reply", label: "Confirmar Despacho" },
            { type: "quick_reply", label: "Alterar Endereço" },
          ],
        },
      ],
      blocks: [
        {
          id: "mobility_dispatch",
          title: "Despacho de Mobilidade (Waesy Go)",
          description: "Recebe origem e destino no WhatsApp e aciona o condutor disponível.",
          steps: [
            "1. Identifica o endereço de coleta e destino na mensagem.",
            "2. Calcula tarifa justa com taxa fixa transparente.",
            "3. Envia código OTP e link de rastreio em tempo real.",
          ],
          actionTitle: "Despacho de Mobilidade",
          actionKey: "mobility_quote_dispatch",
          icon: "car",
        },
        {
          id: "mobility_freight",
          title: "Cotação de Frete e Entregas",
          description: "Estimativa instantânea para entregas urbanas e encomendas.",
          steps: [
            "1. Coleta endereços, volume e urgência da entrega.",
            "2. Informa valor e previsão de coleta imediata.",
            "3. Confirma o chamado vinculando entregador ativo.",
          ],
          actionTitle: "Cotação de Frete",
          actionKey: "mobility_quote_dispatch",
          icon: "car",
        },
      ],
    };
  }

  if (nicheId === "tourism") {
    return {
      tabLabel: "Blocos do Segmento",
      defaultFooter: safeStoreName,
      variables: [
        "{{nome_cliente}}",
        "{{pacote}}",
        "{{destino}}",
        "{{data_embarque}}",
        "{{data_retorno}}",
        "{{valor}}",
        "{{localizador}}",
        "{{link_pacote}}",
        "{{link_proposta}}",
        "{{link_voucher}}",
      ],
      sampleValues: {
        nome_cliente: "Maria Silva",
        pacote: "Cancún All-Inclusive 7 Noites",
        destino: "Cancún",
        data_embarque: "15/07/2026",
        data_retorno: "22/07/2026",
        valor: "R$ 6.890,00",
        localizador: "WX48KL",
        link_pacote: "https://app.agencia.com/classificados/cancun-7-noites",
        link_proposta: "https://app.agencia.com/proposta/cancun",
        link_voucher: "https://app.agencia.com/voucher/wx48kl",
      },
      flowVariablesHint:
        "{{nome_cliente}}, {{pacote}}, {{destino}}, {{data_embarque}}, {{data_retorno}}, {{valor}}, {{localizador}}, {{link_pacote}}, {{link_proposta}}, {{link_voucher}}",
      templates: [
        {
          shortcut: "cadastro_cliente_boas_vindas",
          header: "Cadastro Confirmado",
          category: "boas_vindas",
          body: "Olá {{nome_cliente}}, seu cadastro na {{loja}} foi confirmado! A partir de agora você recebe cotações, roteiros exclusivos e o link das suas propostas direto por aqui.",
          buttons: [
            { type: "quick_reply", label: "Pedir Cotação" },
            { type: "quick_reply", label: "Ver Roteiros" },
          ],
        },
        {
          shortcut: "inscricao_roteiro_recebida",
          header: "Interesse em Roteiro",
          category: "orcamento",
          body: "Olá {{nome_cliente}}! Recebemos sua solicitação para o pacote *{{pacote}}* ({{destino}}) com saída prevista em {{data_embarque}}. Nossa equipe já está preparando sua cotação personalizada. Confira os detalhes do roteiro: {{link_pacote}}",
          buttons: [
            { type: "url", label: "Ver Roteiro", value: "{{link_pacote}}" },
            { type: "quick_reply", label: "Ajustar Datas" },
          ],
        },
        {
          shortcut: "cotacao_automatica_gds",
          header: "Cotação Pronta em Tempo Real",
          category: "orcamento",
          body: "Olá {{nome_cliente}}! Consultamos disponibilidade em tempo real na {{loja}} para *{{pacote}}* ({{destino}} · {{data_embarque}} a {{data_retorno}}). Valor estimado a partir de *{{valor}}*. Veja a página interativa completa e aprove online: {{link_proposta}}",
          buttons: [
            { type: "url", label: "Abrir Página da Cotação", value: "{{link_proposta}}" },
            { type: "quick_reply", label: "Aprovar e Reservar" },
          ],
        },
        {
          shortcut: "carrossel_pacote_viagem",
          header: "Destaques do Pacote",
          category: "orcamento",
          format: "carousel",
          carouselHint: "Envia carrossel com as imagens do pacote geradas no Builder/Editor + link web da proposta.",
          body: "Olá {{nome_cliente}}, preparamos uma seleção visual do pacote *{{pacote}}* para {{destino}} ({{data_embarque}} a {{data_retorno}}). Deslize os cards para ver hotel, roteiro e valores a partir de *{{valor}}* ou acesse a página completa: {{link_proposta}}",
          buttons: [
            { type: "url", label: "Ver Página Completa", value: "{{link_proposta}}" },
            { type: "quick_reply", label: "Quero Reservar" },
          ],
        },
        {
          shortcut: "boas_vindas_viagem",
          header: "Atendimento de Viagens",
          category: "boas_vindas",
          body: "Olá {{nome_cliente}}, que bom receber seu contato na {{loja}}! Para montarmos seu roteiro para {{destino}}, nos conte as datas desejadas e quantos viajantes vão embarcar.",
          buttons: [
            { type: "quick_reply", label: "Informar Datas" },
            { type: "quick_reply", label: "Falar com Consultor" },
          ],
        },
        {
          shortcut: "sondagem_orcamento",
          header: "Sondagem de Roteiro",
          category: "orcamento",
          body: "Olá {{nome_cliente}}, recebemos seu interesse em {{destino}} com saída prevista em {{data_embarque}}. Qual faixa de investimento e regime de hospedagem prefere?",
          buttons: [
            { type: "quick_reply", label: "All-Inclusive" },
            { type: "quick_reply", label: "Café da Manhã" },
          ],
        },
        {
          shortcut: "proposta_pronta_png",
          header: "Sua Proposta de Viagem",
          category: "orcamento",
          body: "Olá {{nome_cliente}}, sua proposta visual personalizada para {{destino}} ({{data_embarque}}) está pronta! Confira o roteiro completo e aprove em {{link_proposta}}.",
          buttons: [
            { type: "url", label: "Abrir Proposta", value: "{{link_proposta}}" },
            { type: "quick_reply", label: "Aprovar Roteiro" },
          ],
        },
        {
          shortcut: "cotacao_enviada",
          header: "Cotação Disponível",
          category: "orcamento",
          body: "Olá {{nome_cliente}}, sua cotação para {{destino}} com embarque em {{data_embarque}} foi atualizada! Acesse os valores e condições em {{link_proposta}}.",
          buttons: [
            { type: "url", label: "Ver Proposta", value: "{{link_proposta}}" },
            { type: "quick_reply", label: "Aprovar Roteiro" },
          ],
        },
        {
          shortcut: "lembrete_embarque_d2",
          header: "Lembrete de Embarque D-2",
          category: "confirmacao",
          body: "Olá {{nome_cliente}}, faltam 2 dias para sua viagem a {{destino}} ({{data_embarque}})! Localizador: {{localizador}}. Seus vouchers consolidados estão em {{link_voucher}}.",
          buttons: [
            { type: "url", label: "Abrir Vouchers", value: "{{link_voucher}}" },
            { type: "quick_reply", label: "Plantão Embarque" },
          ],
        },
        {
          shortcut: "pos_viagem_avaliacao",
          header: "Como foi sua viagem?",
          category: "pos_venda",
          body: "Olá {{nome_cliente}}, esperamos que sua experiência em {{destino}} tenha sido incrível! De 0 a 10, que nota você dá ao atendimento da {{loja}}?",
          buttons: [
            { type: "quick_reply", label: "Nota 10 · Excelente" },
            { type: "quick_reply", label: "Enviar Sugestão" },
          ],
        },
        {
          shortcut: "reativacao_ferias",
          header: "Próximas Férias",
          category: "pos_venda",
          body: "Olá {{nome_cliente}}, selecionamos tarifas exclusivas para sua próxima viagem a {{destino}} com condições especiais para clientes da {{loja}}.",
          buttons: [
            { type: "quick_reply", label: "Ver Tarifas" },
            { type: "quick_reply", label: "Indicar Amigo" },
          ],
        },
      ],
      blocks: [
        {
          id: "tourism_triage_4as",
          title: "Triagem e Sondagem 4 As (IA)",
          description: "Coleta origem, destino, datas, adultos/crianças e orçamento no CRM.",
          steps: [
            "1. Identifica destino, datas, quartos e idades de crianças na conversa.",
            "2. Preenche automaticamente a ficha estruturada e sondagem no Kanban.",
            "3. Evita perguntas repetidas quando o cliente veio do App Oficial.",
          ],
          actionTitle: "Triagem e Sondagem 4 As (IA)",
          actionKey: "tourism_triage_4as",
          icon: "bot",
        },
        {
          id: "tourism_gds_quote",
          title: "Cotação em Operadoras (InfoTravel / Wooba)",
          description: "Consulta disponibilidade e tarifas reais com markup comercial da agência.",
          steps: [
            "1. Lê origem, destino, datas e composição de quartos do lead.",
            "2. Consulta operadoras conectadas aplicando o markup do canal.",
            "3. Devolve opções estruturadas com validade tarifária.",
          ],
          actionTitle: "Cotação em Operadoras (GDS)",
          actionKey: "corporate_travel_quote",
          icon: "plane",
        },
        {
          id: "tourism_visual_proposal",
          title: "Envio de Proposta Visual (PNG + Link)",
          description: "Gera card visual com Brand Kit e envia link interativo de aprovação.",
          steps: [
            "1. Renderiza o card PNG da proposta no padrão visual da agência.",
            "2. Dispara imagem + resumo estruturado + link interativo no WhatsApp.",
            "3. Notifica o consultor assim que o viajante abrir ou aprovar.",
          ],
          actionTitle: "Enviar Proposta Visual PNG",
          actionKey: "send_proposal_png",
          icon: "file",
        },
        {
          id: "tourism_preboarding_d30_d2",
          title: "Pré-Embarque e Check-in (D-30 / D-2)",
          description: "Checklist de documentos, vouchers consolidados e alerta de voo.",
          steps: [
            "1. Envia checklist de documentação, vistos e vacinas em D-30.",
            "2. Dispara vouchers e localizador PNR 48 horas antes do embarque.",
            "3. Aciona canal de plantão caso haja alteração de malha aérea.",
          ],
          actionTitle: "Pré-Embarque e Vouchers",
          actionKey: "tourism_pre_boarding_voucher",
          icon: "plane",
        },
        {
          id: "tourism_review_booster",
          title: "Pós-Viagem e Review Booster (D+2)",
          description: "Coleta NPS pós-retorno; notas >= 8 direcionam para o Google Meu Negócio.",
          steps: [
            "1. Dispara pesquisa rápida 2 dias após o retorno (respeitando financeiro).",
            "2. Notas 8–10 geram depoimento e abrem link direto de avaliação.",
            "3. Notas abaixo de 8 abrem ticket interno de atenção imediata.",
          ],
          actionTitle: "Pós-Viagem Review Booster",
          actionKey: "tourism_post_trip_nps",
          icon: "bot",
        },
        {
          id: "tourism_rfv_referral",
          title: "Reativação e Indicação (RFV)",
          description: "Aciona ex-clientes com gatilho de férias e janela de créditos por indicação.",
          steps: [
            "1. Segmenta viajantes inativos no radar RFV com opt-in confirmado.",
            "2. Envia oportunidade curada para o perfil de destino do cliente.",
            "3. Gera código de indicação vinculado à carteira do viajante.",
          ],
          actionTitle: "Reativação RFV e Indicação",
          actionKey: "tourism_rfv_reactivation",
          icon: "file",
        },
      ],
    };
  }

  if (nicheId === "gastronomy") {
    return {
      tabLabel: "Blocos do Segmento",
      defaultFooter: safeStoreName,
      variables: ["{{nome_cliente}}", "{{numero_pedido}}", "{{tempo_preparo}}", "{{link_rastreio}}", "{{link_pagamento}}"],
      sampleValues: {
        nome_cliente: "Carlos Souza",
        numero_pedido: "#2048",
        tempo_preparo: "35 min",
        link_rastreio: "https://app.loja.com/pedido/2048",
        link_pagamento: "https://app.loja.com/pix/2048",
      },
      flowVariablesHint: "{{nome_cliente}}, {{numero_pedido}}, {{tempo_preparo}}, {{link_rastreio}}",
      templates: [
        {
          shortcut: "cardapio_digital",
          header: "Cardápio Digital",
          category: "boas_vindas",
          body: "Olá {{nome_cliente}}, acesse nosso cardápio atualizado e faça seu pedido sem filas: {{link_rastreio}}.",
          buttons: [{ type: "url", label: "Ver Cardápio", value: "{{link_rastreio}}" }],
        },
        {
          shortcut: "pedido_saiu_entrega",
          header: "Saiu para Entrega",
          category: "confirmacao",
          body: "Olá {{nome_cliente}}, seu pedido {{numero_pedido}} acabou de sair da cozinha! Acompanhe em {{link_rastreio}}.",
          buttons: [{ type: "quick_reply", label: "Recebi o Pedido" }],
        },
        {
          shortcut: "cupom_recompra_delivery",
          header: "Cupom de Retorno",
          category: "pos_venda",
          body: "Olá {{nome_cliente}}, preparamos um cupom exclusivo para seu próximo pedido na {{loja}}.",
          buttons: [{ type: "quick_reply", label: "Quero o Cupom" }],
        },
      ],
      blocks: [
        {
          id: "gastro_menu",
          title: "Cardápio Digital no WhatsApp",
          description: "Envia cardápio atualizado com adicionais e taxa por bairro.",
          steps: [
            "1. Compartilha link do cardápio com itens disponíveis.",
            "2. Confirma endereço e tempo médio de preparo.",
            "3. Gera Pix automático e envia pedido ao KDS.",
          ],
          actionTitle: "Cardápio Digital",
          actionKey: "catalog_reservation_sdr",
          icon: "bag",
        },
        {
          id: "gastro_kds_status",
          title: "Status de Preparo e KDS",
          description: "Avisa automaticamente quando o pedido entra em produção.",
          steps: [
            "1. Monitora atualização de status na cozinha (KDS).",
            "2. Envia aviso de preparo com previsão exata.",
            "3. Reduz perguntas repetitivas no balcão.",
          ],
          actionTitle: "Status KDS",
          actionKey: "kds_status_notify",
          icon: "file",
        },
        {
          id: "gastro_delivery",
          title: "Saiu para Entrega",
          description: "Notifica a saída do entregador com rastreio em tempo real.",
          steps: [
            "1. Dispara aviso quando o pedido sai para rota.",
            "2. Informa link de acompanhamento ao cliente.",
            "3. Solicita avaliação rápida após entrega.",
          ],
          actionTitle: "Notificação Entrega",
          actionKey: "delivery_status_notify",
          icon: "car",
        },
        {
          id: "gastro_reactivation",
          title: "Cupom de Recompra",
          description: "Recupera clientes recorrentes inativos com oferta personalizada.",
          steps: [
            "1. Identifica clientes com opt-in sem pedidos há 15 dias.",
            "2. Dispara cupom com validade controlada.",
            "3. Mede conversão direto no painel de campanhas.",
          ],
          actionTitle: "Cupom Recompra",
          actionKey: "loyalty_reactivation_sdr",
          icon: "bot",
        },
      ],
    };
  }

  if (
    nicheId === "beauty_salon" ||
    nicheId === "barbershop" ||
    nicheId === "aesthetics_clinic" ||
    nicheId === "healthcare" ||
    nicheId === "dental" ||
    nicheId === "psychology" ||
    nicheId === "vet_petshop"
  ) {
    return {
      tabLabel: "Blocos do Segmento",
      defaultFooter: safeStoreName,
      variables: ["{{nome_cliente}}", "{{servico}}", "{{data_hora}}", "{{profissional}}", "{{link_agenda}}"],
      sampleValues: {
        nome_cliente: "Juliana Costa",
        servico: "Avaliação Completa",
        data_hora: "Amanhã às 14:30",
        profissional: "Dra. Camila",
        link_agenda: "https://app.clinica.com/agenda",
      },
      flowVariablesHint: "{{nome_cliente}}, {{servico}}, {{data_hora}}, {{profissional}}",
      templates: [
        {
          shortcut: "agendamento_guiado",
          header: "Agendar Horário",
          category: "boas_vindas",
          body: "Olá {{nome_cliente}}, escolha o melhor horário para {{servico}} com {{profissional}}: {{link_agenda}}.",
          buttons: [{ type: "url", label: "Ver Horários", value: "{{link_agenda}}" }],
        },
        {
          shortcut: "lembrete_agendamento_d1",
          header: "Confirmação de Horário",
          category: "confirmacao",
          body: "Olá {{nome_cliente}}, lembramos do seu atendimento de {{servico}} em {{data_hora}} com {{profissional}}.",
          buttons: [
            { type: "quick_reply", label: "Confirmar Presença" },
            { type: "quick_reply", label: "Reagendar" },
          ],
        },
      ],
      blocks: [
        {
          id: "booking_guided",
          title: "Agendamento Guiado",
          description: "Mostra horários vagos reais e reserva direto na agenda.",
          steps: [
            "1. Identifica procedimento e profissional de preferência.",
            "2. Consulta agenda real em tempo real.",
            "3. Confirma reserva com sinal Pix opcional.",
          ],
          actionTitle: "Agendamento Guiado",
          actionKey: "booking_schedule_sdr",
          icon: "bot",
        },
        {
          id: "booking_d1",
          title: "Lembrete D-1 de Confirmação",
          description: "Reduz faltas com confirmação em 1 clique.",
          steps: [
            "1. Envia lembrete automático 24 horas antes.",
            "2. Atualiza status na agenda ao confirmar.",
            "3. Libera vaga em caso de cancelamento.",
          ],
          actionTitle: "Lembrete D-1",
          actionKey: "booking_noshow_reminder",
          icon: "file",
        },
        {
          id: "booking_waitlist",
          title: "Lista de Espera Inteligente",
          description: "Aciona automaticamente pacientes/clientes quando surge vaga.",
          steps: [
            "1. Detecta cancelamento no turno.",
            "2. Notifica lista de espera por ordem de prioridade.",
            "3. Preenche o horário sem intervenção manual.",
          ],
          actionTitle: "Lista de Espera",
          actionKey: "booking_waitlist_fill",
          icon: "bot",
        },
        {
          id: "booking_return",
          title: "Retorno e Manutenção",
          description: "Convida o cliente no intervalo ideal pós-atendimento.",
          steps: [
            "1. Calcula ciclo recomendado do procedimento.",
            "2. Envia convite com link direto de agenda.",
            "3. Registra recorrência no CRM.",
          ],
          actionTitle: "Retorno Periódico",
          actionKey: "booking_return_cycle",
          icon: "bag",
        },
      ],
    };
  }

  if (nicheId === "events") {
    return {
      tabLabel: "Blocos do Segmento",
      defaultFooter: safeStoreName,
      variables: ["{{nome_cliente}}", "{{evento}}", "{{lote}}", "{{link_ingresso}}", "{{data_hora}}"],
      sampleValues: {
        nome_cliente: "Lucas Mendes",
        evento: "Festival de Inverno",
        lote: "2º Lote VIP",
        link_ingresso: "https://app.evento.com/qr/9821",
        data_hora: "Sábado às 20:00",
      },
      flowVariablesHint: "{{nome_cliente}}, {{evento}}, {{lote}}, {{link_ingresso}}",
      templates: [
        {
          shortcut: "envio_qr_ingresso",
          header: "Seu Ingresso QR",
          category: "confirmacao",
          body: "Olá {{nome_cliente}}, seu ingresso ({{lote}}) para {{evento}} está confirmado! Acesse seu QR Code em {{link_ingresso}}.",
          buttons: [{ type: "url", label: "Abrir QR Code", value: "{{link_ingresso}}" }],
        },
      ],
      blocks: [
        {
          id: "event_ticket_buy",
          title: "Compra de Ingresso",
          description: "Apresenta lotes ativos e gera checkout Pix no WhatsApp.",
          steps: [
            "1. Exibe lotes e setores disponíveis.",
            "2. Gera cobrança instantânea.",
            "3. Confirma emissão automaticamente.",
          ],
          actionTitle: "Venda de Ingresso",
          actionKey: "event_ticket_sale",
          icon: "bag",
        },
        {
          id: "event_qr_send",
          title: "Envio de QR Code",
          description: "Entrega imediata do ingresso digital após pagamento.",
          steps: [
            "1. Gera QR Code antifraude vinculado ao CPF.",
            "2. Envia imagem e link no WhatsApp.",
            "3. Sincroniza com a portaria.",
          ],
          actionTitle: "Envio de QR Code",
          actionKey: "event_qr_delivery",
          icon: "file",
        },
        {
          id: "event_gate_reminder",
          title: "Lembrete de Portaria",
          description: "Horário de abertura, mapa e regras de acesso no dia.",
          steps: [
            "1. Envia localização e horário de portões.",
            "2. Reenvia link rápido do QR Code.",
            "3. Reduz filas na entrada.",
          ],
          actionTitle: "Lembrete Portaria",
          actionKey: "event_gate_reminder",
          icon: "bot",
        },
        {
          id: "event_post",
          title: "Pós-Evento e Pesquisa",
          description: "Coleta feedback e divulga próxima edição.",
          steps: [
            "1. Envia pesquisa rápida no dia seguinte.",
            "2. Disponibiliza link de fotos oficiais.",
            "3. Cadastra interessados na pré-venda.",
          ],
          actionTitle: "Pós-Evento",
          actionKey: "event_post_feedback",
          icon: "bot",
        },
      ],
    };
  }

  if (nicheId === "services" || nicheId === "law_firm" || nicheId === "accounting") {
    return {
      tabLabel: "Blocos do Segmento",
      defaultFooter: safeStoreName,
      variables: ["{{nome_cliente}}", "{{protocolo}}", "{{link_contrato}}", "{{link_pagamento}}"],
      sampleValues: {
        nome_cliente: "Fernanda Lima",
        protocolo: "OS-1042",
        link_contrato: "https://app.escritorio.com/assinar/1042",
        link_pagamento: "https://app.escritorio.com/pix/1042",
      },
      flowVariablesHint: "{{nome_cliente}}, {{protocolo}}, {{link_contrato}}, {{link_pagamento}}",
      templates: [
        {
          shortcut: "envio_contrato_signflow",
          header: "Contrato para Assinatura",
          category: "confirmacao",
          body: "Olá {{nome_cliente}}, seu contrato referente ao protocolo {{protocolo}} está pronto para assinatura digital em {{link_contrato}}.",
          buttons: [{ type: "url", label: "Assinar Contrato", value: "{{link_contrato}}" }],
        },
      ],
      blocks: [
        {
          id: "srv_triage",
          title: "Qualificação de Caso / OS",
          description: "Coleta dados iniciais e encaminha ao especialista certo.",
          steps: [
            "1. Identifica demanda e urgência.",
            "2. Solicita documentos essenciais.",
            "3. Cria registro estruturado no CRM.",
          ],
          actionTitle: "Qualificação de Caso",
          actionKey: "service_case_triage",
          icon: "bot",
        },
        {
          id: "srv_signflow",
          title: "Envio de Contrato SignFlow",
          description: "Dispara link seguro de assinatura digital direto no chat.",
          steps: [
            "1. Gera minuta com variáveis do cliente.",
            "2. Envia link de assinatura eletrônica.",
            "3. Notifica a equipe ao concluir assinatura.",
          ],
          actionTitle: "Contrato SignFlow",
          actionKey: "send_signflow_contract",
          icon: "file",
        },
        {
          id: "srv_billing",
          title: "Cobrança Pix e Honorários",
          description: "Envio de fatura, chave Pix e lembrete de vencimento.",
          steps: [
            "1. Envia cobrança com código Pix copia e cola.",
            "2. Confirma baixa automática no Waesy Pro.",
            "3. Emite recibo ao cliente.",
          ],
          actionTitle: "Cobrança Pix",
          actionKey: "send_pix_billing",
          icon: "bag",
        },
        {
          id: "srv_status",
          title: "Andamento de Protocolo",
          description: "Atualiza o cliente automaticamente a cada mudança de fase.",
          steps: [
            "1. Detecta mudança de etapa na tarefa/OS.",
            "2. Notifica progresso com clareza.",
            "3. Permite responder dúvidas sem ligar.",
          ],
          actionTitle: "Aviso de Andamento",
          actionKey: "service_status_update",
          icon: "bot",
        },
      ],
    };
  }

  if (nicheId === "real_estate") {
    return {
      tabLabel: "Blocos do Segmento",
      defaultFooter: safeStoreName,
      variables: ["{{nome_cliente}}", "{{imovel}}", "{{bairro}}", "{{data_visita}}", "{{link_imovel}}"],
      sampleValues: {
        nome_cliente: "Patrícia Souza",
        imovel: "Apartamento 3 Suítes Vista Parque",
        bairro: "Centro",
        data_visita: "Quinta às 16:00",
        link_imovel: "https://app.imobiliaria.com/imovel/302",
      },
      flowVariablesHint: "{{nome_cliente}}, {{imovel}}, {{bairro}}, {{data_visita}}, {{link_imovel}}",
      templates: [
        {
          shortcut: "qualificacao_imovel",
          header: "Atendimento Imobiliário",
          category: "boas_vindas",
          body: "Olá {{nome_cliente}}, obrigado pelo contato com a {{loja}}! Você busca compra ou locação no bairro {{bairro}}?",
          buttons: [
            { type: "quick_reply", label: "Compra" },
            { type: "quick_reply", label: "Locação" },
          ],
        },
        {
          shortcut: "confirmacao_visita_imovel",
          header: "Visita Agendada",
          category: "confirmacao",
          body: "Olá {{nome_cliente}}, sua visita ao {{imovel}} ({{bairro}}) está confirmada para {{data_visita}}. Veja a ficha completa em {{link_imovel}}.",
          buttons: [
            { type: "url", label: "Ver Ficha do Imóvel", value: "{{link_imovel}}" },
            { type: "quick_reply", label: "Confirmar Visita" },
          ],
        },
      ],
      blocks: [
        {
          id: "re_qualify",
          title: "Qualificação de Imóvel e Perfil",
          description: "Identifica compra/locação, bairro, dormitórios e faixa de financiamento.",
          steps: [
            "1. Coleta objetivo, região e quantidade de dormitórios.",
            "2. Registra interesse estruturado no funil de imóveis.",
            "3. Sugere imóveis compatíveis do portfólio ativo.",
          ],
          actionTitle: "Qualificação Imobiliária",
          actionKey: "service_case_triage",
          icon: "bot",
        },
        {
          id: "re_visit",
          title: "Agendamento de Visita Guiada",
          description: "Coordena agenda do corretor e envia localização e lembrete D-1.",
          steps: [
            "1. Propõe horários disponíveis com o corretor responsável.",
            "2. Confirma endereço e ficha completa do imóvel.",
            "3. Envia lembrete automático 24 horas antes.",
          ],
          actionTitle: "Agendamento de Visita",
          actionKey: "booking_schedule_sdr",
          icon: "file",
        },
        {
          id: "re_contract",
          title: "Proposta e Contrato Digital",
          description: "Envia proposta de compra/locação e assinatura digital SignFlow.",
          steps: [
            "1. Coleta documentação básica do comprador ou locatário.",
            "2. Gera contrato de reserva ou locação automaticamente.",
            "3. Acompanha assinatura eletrônica em tempo real.",
          ],
          actionTitle: "Contrato Imobiliário",
          actionKey: "send_signflow_contract",
          icon: "file",
        },
      ],
    };
  }

  if (nicheId === "automotive") {
    return {
      tabLabel: "Blocos do Segmento",
      defaultFooter: safeStoreName,
      variables: ["{{nome_cliente}}", "{{placa}}", "{{veiculo}}", "{{numero_os}}", "{{link_orcamento}}"],
      sampleValues: {
        nome_cliente: "Marcos Oliveira",
        placa: "ABC-1D23",
        veiculo: "Toyota Corolla 2022",
        numero_os: "OS-3094",
        link_orcamento: "https://app.oficina.com/os/3094",
      },
      flowVariablesHint: "{{nome_cliente}}, {{placa}}, {{veiculo}}, {{numero_os}}, {{link_orcamento}}",
      templates: [
        {
          shortcut: "checkin_placa_os",
          header: "Ordem de Serviço Aberta",
          category: "confirmacao",
          body: "Olá {{nome_cliente}}, recebemos seu {{veiculo}} (placa {{placa}}) na {{loja}}. Sua ordem de serviço é {{numero_os}}.",
          buttons: [{ type: "url", label: "Acompanhar OS", value: "{{link_orcamento}}" }],
        },
        {
          shortcut: "orcamento_pecas_os",
          header: "Orçamento de Peças e Serviços",
          category: "orcamento",
          body: "Olá {{nome_cliente}}, o diagnóstico do {{veiculo}} ({{numero_os}}) ficou pronto! Aprove peças e mão de obra em {{link_orcamento}}.",
          buttons: [
            { type: "url", label: "Ver Orçamento", value: "{{link_orcamento}}" },
            { type: "quick_reply", label: "Aprovar Serviço" },
          ],
        },
        {
          shortcut: "veiculo_pronto_retirada",
          header: "Veículo Pronto para Retirada",
          category: "pos_venda",
          body: "Olá {{nome_cliente}}, seu {{veiculo}} (placa {{placa}}) já está revisado e pronto para retirada na {{loja}}!",
          buttons: [{ type: "quick_reply", label: "Confirmar Retirada" }],
        },
      ],
      blocks: [
        {
          id: "auto_checkin_os",
          title: "Check-in por Placa e OS",
          description: "Abre ordem de serviço vinculada à placa e histórico do veículo.",
          steps: [
            "1. Identifica placa, modelo e quilometragem informados no WhatsApp.",
            "2. Registra entrada e sintomas relatados na Ordem de Serviço.",
            "3. Envia protocolo da OS com previsão de diagnóstico.",
          ],
          actionTitle: "Check-in por Placa e OS",
          actionKey: "automotive_checkin_os",
          icon: "car",
        },
        {
          id: "auto_quote_approval",
          title: "Aprovação de Orçamento de Peças",
          description: "Envia lista de peças e serviços com aprovação em 1 clique.",
          steps: [
            "1. Compartilha orçamento detalhado com fotos do diagnóstico.",
            "2. Registra aprovação digital do cliente direto na OS.",
            "3. Libera separação de peças no estoque automaticamente.",
          ],
          actionTitle: "Aprovação de Orçamento OS",
          actionKey: "automotive_quote_approval",
          icon: "file",
        },
        {
          id: "auto_ready_pickup",
          title: "Status na Bancada e Retirada",
          description: "Avisa conclusão do serviço, garantia e link de pagamento Pix.",
          steps: [
            "1. Notifica o cliente assim que o veículo passa pelo teste final.",
            "2. Envia resumo da garantia e link de quitação.",
            "3. Solicita avaliação pós-retirada.",
          ],
          actionTitle: "Aviso de Retirada de Veículo",
          actionKey: "automotive_ready_pickup",
          icon: "car",
        },
        {
          id: "auto_km_reminder",
          title: "Revisão Preventiva por KM",
          description: "Convida o motorista para troca de óleo e revisão periódica.",
          steps: [
            "1. Monitora data da última revisão e quilometragem estimada.",
            "2. Dispara lembrete personalizado pelo modelo do veículo.",
            "3. Agenda horário direto na bancada da oficina.",
          ],
          actionTitle: "Revisão Preventiva",
          actionKey: "automotive_km_reminder",
          icon: "bot",
        },
      ],
    };
  }

  return {
    tabLabel: "Blocos do Segmento",
    defaultFooter: safeStoreName,
    variables: ["{{nome_cliente}}", "{{numero_pedido}}", "{{link_pagamento}}", "{{loja}}"],
    sampleValues: {
      nome_cliente: "Pedro Almeida",
      numero_pedido: "#4091",
      link_pagamento: "https://app.loja.com/checkout/4091",
      loja: safeStoreName,
    },
    flowVariablesHint: "{{nome_cliente}}, {{numero_pedido}}, {{link_pagamento}}, {{loja}}",
    templates: [
      {
        shortcut: "confirmacao_pedido",
        header: "Pedido Confirmado",
        category: "confirmacao",
        body: "Olá {{nome_cliente}}, seu pedido {{numero_pedido}} na {{loja}} foi confirmado! Acompanhe em {{link_pagamento}}.",
        buttons: [
          { type: "url", label: "Acompanhar Pedido", value: "{{link_pagamento}}" },
          { type: "quick_reply", label: "Falar com Atendente" },
        ],
      },
      {
        shortcut: "carrinho_abandonado",
        header: "Finalize seu Pedido",
        category: "orcamento",
        body: "Olá {{nome_cliente}}, seus itens ainda estão reservados. Conclua em 1 clique por {{link_pagamento}}.",
        buttons: [{ type: "url", label: "Retomar Compra", value: "{{link_pagamento}}" }],
      },
    ],
    blocks: [
      {
        id: "retail_catalog",
        title: "Catálogo e Estoque no Chat",
        description: "Envia ofertas com estoque real e checkout Pix.",
        steps: [
          "1. Identifica necessidade do cliente no WhatsApp.",
          "2. Consulta catálogo e estoque atualizado da loja.",
          "3. Gera link de pagamento ou confirmação imediata.",
        ],
        actionTitle: "Catálogo no Atendimento",
        actionKey: "catalog_reservation_sdr",
        icon: "bag",
      },
      {
        id: "retail_cart",
        title: "Recuperação de Carrinho e Orçamento",
        description: "Retomada automática de negociações pendentes.",
        steps: [
          "1. Detecta carrinho ou orçamento abandonado.",
          "2. Envia link de retomada com condições de pagamento.",
          "3. Encaminha dúvidas para vendedor humano.",
        ],
        actionTitle: "Recuperação de Checkout",
        actionKey: "cart_recovery_sdr",
        icon: "bot",
      },
      {
        id: "retail_tracking",
        title: "Envio, Retirada e Pós-Venda",
        description: "Notificações de separação, código de rastreio e avaliação.",
        steps: [
          "1. Confirma pagamento e separação do pedido.",
          "2. Envia rastreio ou aviso de pronto para retirada.",
          "3. Solicita avaliação de satisfação no pós-venda.",
        ],
        actionTitle: "Aviso de Envio e Entrega",
        actionKey: "order_shipping_notify",
        icon: "file",
      },
    ],
  };
}
