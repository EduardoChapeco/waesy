/**
 * domain-intelligence-engine.ts — Cérebro Único Multi-Nicho (SSOT)
 *
 * Consolida regras regulatórias, obrigações externas, documentos, preparos,
 * prazos e avisos não-alarmistas para todos os nichos do ecossistema Waesy (`UnifiedNicheId`).
 * Para Turismo, delega 100% para `buildUnifiedTripIntelligence` sem duplicar regras.
 */

import type { UnifiedNicheId } from "@/lib/niches/niche-ssot";
import {
  buildRegulatoryPropagationPayload,
  buildUnifiedTripIntelligence,
  type RegulatoryOverrideMap,
  type RegulatoryPassengerProfile,
} from "@/lib/travel/destination-regulatory-intelligence";

export type DomainObligationKind =
  | "external_fee"
  | "document"
  | "preparation"
  | "inspection"
  | "legal_deadline"
  | "warranty";

export interface DomainObligationItem {
  id: string;
  kind: DomainObligationKind;
  title: string;
  summary: string;
  estimateText: string;
  isExternalCost: boolean;
  courtesyByAgency: boolean;
  dueDaysBefore: number;
  suggestedDeadlineDate: string | null;
  regulatoryBody?: string;
  officialUrl?: string | null;
  contextTag?: string | null;
}

export interface UnifiedDomainIntelligenceInput {
  nicheId: UnifiedNicheId | string;
  destination?: string | null;
  serviceName?: string | null;
  flights?: Array<Record<string, any>> | null;
  hotels?: Array<Record<string, any>> | null;
  referenceDate?: string | null; // YYYY-MM-DD (ex: embarque, consulta, escritura, evento, entrega)
  endDate?: string | null;
  paxCount?: number;
  passengers?: RegulatoryPassengerProfile[] | null;
  hasMinor?: boolean;
  hasForeigner?: boolean;
  hasAllergiesOrPcd?: boolean;
  anamnesisNotes?: string | null;
  overrides?: RegulatoryOverrideMap | null;
  customNote?: string | null;
}

export interface UnifiedDomainIntelligenceResult {
  nicheId: string;
  sectionTitle: string;
  sectionSubtitle: string;
  obligations: DomainObligationItem[];
  checklistItems: Array<{
    id: string;
    label: string;
    category: string;
    dueDaysBefore: number;
    suggestedDeadlineDate: string | null;
    done: boolean;
  }>;
  whatsappSummary: string;
  contractClauseText: string;
  portalPayload: {
    extraFees: Array<{
      id: string;
      title: string;
      amount_cents: number;
      approximate_text: string;
      due_date: string | null;
      payer: "client" | "agency";
      status: "pending" | "paid";
      official_url: string | null;
      airport_iata: string | null;
    }>;
    requiredProcedures: Array<{
      id: string;
      title: string;
      deadline: string | null;
      official_url: string | null;
      instructions: string;
      status: "pendente" | "concluido";
    }>;
  };
}

function computeDeadlineIso(refDate?: string | null, daysBefore: number = 0): string | null {
  if (!refDate) return null;
  const clean = String(refDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const dt = new Date(`${clean}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  dt.setUTCDate(dt.getUTCDate() - Math.max(0, daysBefore));
  return dt.toISOString().slice(0, 10);
}

interface StaticNicheRule {
  id: string;
  kind: DomainObligationKind;
  title: string;
  summary: string;
  estimateText: string;
  isExternalCost: boolean;
  dueDaysBefore: number;
  regulatoryBody?: string;
}

const NICHE_COMPLIANCE_RULES: Record<string, { title: string; subtitle: string; rules: StaticNicheRule[] }> = {
  healthcare: {
    title: "Preparo, Anamnese & Documentação Clínica",
    subtitle: "Orientações clínicas e termos obrigatórios para um atendimento seguro.",
    rules: [
      {
        id: "health-consent",
        kind: "document",
        title: "Termo de Consentimento Informado & Anamnese",
        summary: "Preenchimento prévio de alergias, medicações em uso e assinatura do termo clínico.",
        estimateText: "Sem custo adicional",
        isExternalCost: false,
        dueDaysBefore: 1,
        regulatoryBody: "CFM / ANVISA",
      },
      {
        id: "health-prep",
        kind: "preparation",
        title: "Preparo Pré-Procedimento / Jejum (quando aplicável)",
        summary: "Seguir rigorosamente as orientações de jejum, suspensão de fármacos ou exames prévios.",
        estimateText: "Exames externos sob guia médica",
        isExternalCost: true,
        dueDaysBefore: 2,
        regulatoryBody: "CFM",
      },
    ],
  },
  dental: {
    title: "Preparo Odontológico & Termos Clínicos",
    subtitle: "Documentação clínica e orientações prévias ao procedimento.",
    rules: [
      {
        id: "dental-anamnesis",
        kind: "document",
        title: "Anamnese Odontológica & Consentimento (CRO)",
        summary: "Declaração de alergias, anestesias anteriores e plano de tratamento aprovado.",
        estimateText: "Sem custo adicional",
        isExternalCost: false,
        dueDaysBefore: 1,
        regulatoryBody: "CRO",
      },
      {
        id: "dental-imaging",
        kind: "preparation",
        title: "Radiografia / Tomografia Prévia (se solicitada)",
        summary: "Exames de imagem realizados em clínica radiológica externa devem ser enviados antes da sessão.",
        estimateText: "Pago diretamente à clínica de imagem (se não incluso)",
        isExternalCost: true,
        dueDaysBefore: 2,
        regulatoryBody: "CRO",
      },
    ],
  },
  aesthetics_clinic: {
    title: "Avaliação, Consentimento & Preparo Estético",
    subtitle: "Cuidados prévios e documentação obrigatória para segurança do procedimento.",
    rules: [
      {
        id: "aesthetics-consent",
        kind: "document",
        title: "Termo de Consentimento & Ficha de Contraindicações",
        summary: "Validação de histórico dermatológico, gestação, alergias e uso de ácidos.",
        estimateText: "Sem custo adicional",
        isExternalCost: false,
        dueDaysBefore: 1,
        regulatoryBody: "ANVISA / Conselhos de Saúde",
      },
      {
        id: "aesthetics-prep",
        kind: "preparation",
        title: "Cuidados Pré e Pós-Procedimento",
        summary: "Evitar exposição solar intensa e seguir protocolo de retorno agendado.",
        estimateText: "Orientação incluída",
        isExternalCost: false,
        dueDaysBefore: 2,
      },
    ],
  },
  real_estate: {
    title: "Documentação, Cartório & Impostos Externos",
    subtitle: "Obrigações legais e custos cartorários/municipais pagos diretamente aos órgãos competentes.",
    rules: [
      {
        id: "re-itbi-escritura",
        kind: "external_fee",
        title: "ITBI, Escritura Pública & Registro de Imóvel",
        summary: "Imposto municipal de transmissão e emolumentos cartorários são pagos diretamente ao órgão/cartório.",
        estimateText: "Conforme alíquota municipal (ITBI) e tabela do cartório",
        isExternalCost: true,
        dueDaysBefore: 5,
        regulatoryBody: "Prefeitura / Cartório de RGI / CRECI",
      },
      {
        id: "re-certidoes",
        kind: "document",
        title: "Matrícula Atualizada & Certidões Negativas",
        summary: "Conferência de ônus reais, certidões cíveis/fiscais e documentos pessoais dos compradores/locatários.",
        estimateText: "Taxas de certidões conforme cartório",
        isExternalCost: true,
        dueDaysBefore: 10,
        regulatoryBody: "CRECI",
      },
      {
        id: "re-vistoria",
        kind: "inspection",
        title: "Laudo de Vistoria & Entrega de Chaves",
        summary: "Registro fotográfico e assinatura do termo de vistoria antes da ocupação.",
        estimateText: "Incluso na assessoria",
        isExternalCost: false,
        dueDaysBefore: 1,
        regulatoryBody: "CRECI",
      },
    ],
  },
  automotive: {
    title: "Transferência, Vistoria & Obrigações DETRAN",
    subtitle: "Taxas estaduais e prazos legais separados do valor comercial do veículo/serviço.",
    rules: [
      {
        id: "auto-detran-transfer",
        kind: "external_fee",
        title: "Taxas de Transferência, Licenciamento & IPVA (DETRAN)",
        summary: "Guias estaduais de transferência, placa Mercosul e débitos vigentes são recolhidos junto ao DETRAN/despachante.",
        estimateText: "Conforme tabela DETRAN-UF / despachante",
        isExternalCost: true,
        dueDaysBefore: 5,
        regulatoryBody: "DETRAN",
      },
      {
        id: "auto-vistoria",
        kind: "inspection",
        title: "Vistoria Cautelar / Laudo ECV",
        summary: "Verificação de numeração de chassi, motor e histórico estrutural antes da transferência.",
        estimateText: "Conforme ECV credenciada",
        isExternalCost: true,
        dueDaysBefore: 3,
        regulatoryBody: "DETRAN / SENATRAN",
      },
      {
        id: "auto-comunicacao-venda",
        kind: "legal_deadline",
        title: "Comunicação de Venda (Prazo Legal 30 dias)",
        summary: "Protocolo obrigatório de transferência/comunicação de venda no prazo de 30 dias.",
        estimateText: "Obrigação legal sem multa se cumprida no prazo",
        isExternalCost: false,
        dueDaysBefore: 0,
        regulatoryBody: "CTB / DETRAN",
      },
    ],
  },
  law_firm: {
    title: "Custas Externas, Procuração & Prazos",
    subtitle: "Despesas processuais e documentos iniciais distintos dos honorários advocatícios.",
    rules: [
      {
        id: "law-custas",
        kind: "external_fee",
        title: "Custas Processuais, Emolumentos & Diligências",
        summary: "Guias judiciais, taxas de cartório e perícias são recolhidas diretamente pelo cliente quando aplicáveis.",
        estimateText: "Conforme tabela do Tribunal / Cartório",
        isExternalCost: true,
        dueDaysBefore: 5,
        regulatoryBody: "OAB / Tribunal",
      },
      {
        id: "law-procuracao",
        kind: "document",
        title: "Procuração Ad Judicia & Documentos Comprobatórios",
        summary: "Envio de documentos pessoais, contratos e procuração assinada para protocolo.",
        estimateText: "Sem custo adicional",
        isExternalCost: false,
        dueDaysBefore: 3,
        regulatoryBody: "OAB",
      },
    ],
  },
  accounting: {
    title: "Taxas Oficiais, Certificado Digital & Obrigações",
    subtitle: "Guias governamentais e documentos societários separados dos honorários contábeis.",
    rules: [
      {
        id: "acc-taxas-junta",
        kind: "external_fee",
        title: "Taxas de Junta Comercial, Alvará & Certificado Digital",
        summary: "Guias estaduais/municipais (DARE/DAM) e emissão de e-CNPJ/e-CPF são pagas aos órgãos emissores.",
        estimateText: "Conforme tabela da Junta Comercial / Prefeitura",
        isExternalCost: true,
        dueDaysBefore: 5,
        regulatoryBody: "CRC / Receita Federal",
      },
      {
        id: "acc-docs",
        kind: "document",
        title: "Movimentação Fiscal & Extratos Mensais",
        summary: "Envio tempestivo de notas fiscais e extratos para apuração dentro do prazo legal.",
        estimateText: "Incluso nos honorários",
        isExternalCost: false,
        dueDaysBefore: 3,
        regulatoryBody: "CRC",
      },
    ],
  },
  events: {
    title: "Regras de Acesso, Meia-Entrada & Segurança",
    subtitle: "Orientações oficiais para entrada tranquila no evento.",
    rules: [
      {
        id: "events-meia",
        kind: "document",
        title: "Documento Oficial & Comprovante de Meia-Entrada",
        summary: "Ingressos promocionais/meia-entrada exigem documento comprobatório válido na portaria.",
        estimateText: "Obrigatório no check-in do evento",
        isExternalCost: false,
        dueDaysBefore: 0,
        regulatoryBody: "Lei nº 12.933/2013",
      },
      {
        id: "events-age",
        kind: "legal_deadline",
        title: "Classificação Etária & Autorização de Menor",
        summary: "Menores desacompanhados devem portar autorização conforme portaria do evento e ECA.",
        estimateText: "Conferência na entrada",
        isExternalCost: false,
        dueDaysBefore: 2,
        regulatoryBody: "ECA / Juizado de Menores",
      },
    ],
  },
  services: {
    title: "Garantia, Escopo Técnico & Preparo",
    subtitle: "Condições técnicas e prazos de execução da Ordem de Serviço.",
    rules: [
      {
        id: "svc-warranty",
        kind: "warranty",
        title: "Garantia Legal de Serviço (90 dias — CDC Art. 26)",
        summary: "Serviços executados e peças substituídas contam com garantia legal contra defeitos de execução.",
        estimateText: "Incluso",
        isExternalCost: false,
        dueDaysBefore: 0,
        regulatoryBody: "CDC",
      },
      {
        id: "svc-approval",
        kind: "inspection",
        title: "Aprovação de Diagnóstico & Peças Adicionais",
        summary: "Qualquer peça ou serviço extra identificado no diagnóstico só é executado após aprovação do cliente.",
        estimateText: "Sob aprovação prévia",
        isExternalCost: true,
        dueDaysBefore: 1,
      },
    ],
  },
};

export function buildUnifiedDomainIntelligence(
  input: UnifiedDomainIntelligenceInput,
): UnifiedDomainIntelligenceResult {
  const niche = String(input.nicheId || "generic").trim().toLowerCase();

  // Turismo delega 100% para buildUnifiedTripIntelligence (SSOT único sem duplicação)
  if (niche === "tourism") {
    const tripIntel = buildUnifiedTripIntelligence({
      destination: input.destination || input.serviceName || "",
      flights: input.flights,
      hotels: input.hotels,
      paxCount: input.paxCount,
      departureDate: input.referenceDate,
      returnDate: input.endDate,
      passengers: input.passengers,
      hasMinor: input.hasMinor,
      hasForeigner: input.hasForeigner,
      overrides: input.overrides,
      customNote: input.customNote,
    });

    const payload = buildRegulatoryPropagationPayload(tripIntel.report, {
      paxCount: input.paxCount,
      departureDate: input.referenceDate,
      overrides: input.overrides,
    });

    const obligations: DomainObligationItem[] = tripIntel.requirements.map((r) => ({
      id: r.id,
      kind:
        r.category === "environmental_tax" ||
        r.category === "beach_and_marine_tax" ||
        r.category === "airport_tax" ||
        r.category === "resort_fee" ||
        r.category === "park_admission"
          ? "external_fee"
          : "document",
      title: r.title,
      summary: r.summary,
      estimateText: r.approximateEstimateText,
      isExternalCost: r.paymentTiming !== "agency_voucher" && !r.courtesyByAgency,
      courtesyByAgency: Boolean(r.courtesyByAgency),
      dueDaysBefore: r.dueDaysBeforeDeparture ?? 0,
      suggestedDeadlineDate: r.suggestedDeadlineDate ?? null,
      regulatoryBody: r.officialSource,
      officialUrl: r.externalUrl || null,
      contextTag: r.airportIata ? `Escala ${r.airportIata}` : null,
    }));

    return {
      nicheId: niche,
      sectionTitle: "Preparação, Documentos & Taxas Locais",
      sectionSubtitle:
        "Orientações oficiais para uma viagem tranquila. Quando aplicáveis, taxas locais e de conexão são pagas diretamente às autoridades ou aeroportos, sem alterar o valor da sua proposta.",
      obligations,
      checklistItems: payload.checklistItems.map((c) => ({
        id: c.id,
        label: c.text,
        category: c.category,
        dueDaysBefore: c.due_days_before,
        suggestedDeadlineDate: c.suggested_deadline,
        done: c.done,
      })),
      whatsappSummary: tripIntel.whatsappSummary,
      contractClauseText: tripIntel.contractClauseText,
      portalPayload: {
        extraFees: payload.extraFees.map((f) => ({
          id: f.id,
          title: f.title,
          amount_cents: f.amount_cents,
          approximate_text: f.approximate_text,
          due_date: f.due_date,
          payer: f.payer,
          status: f.status,
          official_url: f.official_url,
          airport_iata: f.airport_iata,
        })),
        requiredProcedures: payload.requiredProcedures.map((p) => ({
          id: p.id,
          title: p.title,
          deadline: p.deadline,
          official_url: p.official_url,
          instructions: p.instructions,
          status: p.status === "concluido" ? "concluido" : "pendente",
        })),
      },
    };
  }

  // Demais nichos (Saúde, Odonto, Estética, Imóveis, Veículos, Jurídico, Contábil, Eventos, Serviços, etc.)
  const config = NICHE_COMPLIANCE_RULES[niche] || NICHE_COMPLIANCE_RULES.services;
  const overrides = input.overrides || {};
  const rules = [...config.rules];

  if (input.hasMinor && niche !== "events") {
    rules.push({
      id: "niche-minor-guardian",
      kind: "document",
      title: "Autorização / Presença do Responsável Legal (Menor de 18 anos)",
      summary: "Atendimento ou contratação envolvendo menor de idade exige assinatura do responsável legal.",
      estimateText: "Sem custo adicional",
      isExternalCost: false,
      dueDaysBefore: 1,
      regulatoryBody: "ECA",
    });
  }

  if (input.hasAllergiesOrPcd || (input.anamnesisNotes && input.anamnesisNotes.trim().length > 0)) {
    rules.push({
      id: "niche-anamnesis-alert",
      kind: "preparation",
      title: "Atenção Especial: Alergias / Acessibilidade / Anamnese",
      summary: input.anamnesisNotes?.trim() || "Cliente declarou restrições ou necessidade de assistência especial.",
      estimateText: "Protocolo prioritário",
      isExternalCost: false,
      dueDaysBefore: 1,
    });
  }

  const obligations: DomainObligationItem[] = rules
    .filter((r) => !overrides[r.id]?.hidden)
    .map((r) => {
      const courtesy = Boolean(overrides[r.id]?.courtesyByAgency);
      return {
        id: r.id,
        kind: r.kind,
        title: r.title,
        summary: r.summary,
        estimateText: courtesy ? "Cortesia / Incluso pela Empresa" : r.estimateText,
        isExternalCost: r.isExternalCost && !courtesy,
        courtesyByAgency: courtesy,
        dueDaysBefore: r.dueDaysBefore,
        suggestedDeadlineDate: computeDeadlineIso(input.referenceDate, r.dueDaysBefore),
        regulatoryBody: r.regulatoryBody,
        officialUrl: null,
        contextTag: r.regulatoryBody || null,
      };
    });

  const checklistItems = obligations.map((o) => ({
    id: `chk-${o.id}`,
    label: `${o.title} — ${o.estimateText}${o.suggestedDeadlineDate ? ` (Prazo: ${o.suggestedDeadlineDate})` : ""}`,
    category: o.kind === "external_fee" ? "taxa" : "documento",
    dueDaysBefore: o.dueDaysBefore,
    suggestedDeadlineDate: o.suggestedDeadlineDate,
    done: o.courtesyByAgency,
  }));

  const whatsappLines = [
    `${config.title}:`,
    ...obligations.map(
      (o) =>
        `• ${o.title}: ${o.estimateText}${o.suggestedDeadlineDate ? ` · Prazo: ${o.suggestedDeadlineDate}` : ""}`,
    ),
    ...(input.customNote?.trim() ? [`Obs.: ${input.customNote.trim()}`] : []),
  ];

  const contractLines = [
    `O CONTRATANTE declara ciência das obrigações documentais, preparos e eventuais custos externos de terceiros/órgãos oficiais (${config.title}):`,
    ...obligations.map(
      (o) => `- ${o.title}: ${o.summary} (${o.estimateText})${o.suggestedDeadlineDate ? ` [Prazo: ${o.suggestedDeadlineDate}]` : ""}.`,
    ),
  ];

  const extraFees = obligations
    .filter((o) => o.kind === "external_fee")
    .map((o) => ({
      id: `ext-${o.id}`,
      title: o.title,
      amount_cents: 0,
      approximate_text: o.estimateText,
      due_date: o.suggestedDeadlineDate,
      payer: (o.courtesyByAgency ? "agency" : "client") as "client" | "agency",
      status: (o.courtesyByAgency ? "paid" : "pending") as "pending" | "paid",
      official_url: null,
      airport_iata: null,
    }));

  const requiredProcedures = obligations
    .filter((o) => o.kind !== "external_fee")
    .map((o) => ({
      id: `proc-${o.id}`,
      title: o.title,
      deadline: o.suggestedDeadlineDate,
      official_url: null,
      instructions: o.summary,
      status: (o.courtesyByAgency ? "concluido" : "pendente") as "pendente" | "concluido",
    }));

  return {
    nicheId: niche,
    sectionTitle: config.title,
    sectionSubtitle: config.subtitle,
    obligations,
    checklistItems,
    whatsappSummary: whatsappLines.join("\n"),
    contractClauseText: contractLines.join("\n"),
    portalPayload: { extraFees, requiredProcedures },
  };
}
