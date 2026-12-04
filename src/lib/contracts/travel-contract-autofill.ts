import {
  compileContractDocument,
  type CompiledContractPassengerRow,
  type CompiledContractPayerRow,
} from "@/lib/contracts/contract-compiler";
import { sanitizeCustomerEmail } from "@/lib/contact-sanitize";
import { getNicheContractBlueprint, normalizeCustomFieldMap } from "@/lib/niches/unified-field-bridge";
import { FULL_TOURISM_49_CLAUSES } from "@/lib/contracts/tourism-audited-clauses";
import type {
  ContractPackageDraft,
  ContractPassengerDraft,
  ContractPayerDraft,
} from "@/lib/contracts/contract-parties-model";

export interface TravelContractAutofillClause {
  number: number;
  section: string;
  clause_text: string;
  is_mandatory: boolean;
  legal_basis?: string;
}

export interface TravelCancellationPolicyInput {
  policyKey?: string;
  policyName?: string;
  defaultFinePct?: number;
  freeCancellationWindowDays?: number;
  nonRefundableAirfareRule?: string | null;
  contractClausesTemplate?: string | null;
  fineTiers?: Array<{
    daysBeforeDeparture?: number;
    finePct?: number;
    label?: string;
  }>;
}

export type TourismClausePreset = "full_49" | "summary_5" | "agency";

export interface StudioPrefillPayload {
  title: string;
  category: string;
  contentMarkdown: string;
  variablesApplied: Record<string, string>;
  clauses: TravelContractAutofillClause[];
  payers?: ContractPayerDraft[];
  passengers?: ContractPassengerDraft[];
  packageDraft?: ContractPackageDraft;
  signer0: {
    name: string;
    email: string;
    phone: string;
    cpf: string;
    dispatchChannel: "whatsapp" | "email";
  };
  linkedContext: {
    entityType?: string;
    entityId?: string;
    dealId?: string;
  };
  metadata: Record<string, unknown>;
}

const DEFAULT_TOURISM_CLAUSES: TravelContractAutofillClause[] = [
  {
    number: 1,
    section: "DO OBJETO DO CONTRATO",
    clause_text:
      "O presente contrato tem por objeto a intermediação e prestação de serviços de turismo especificados no quadro resumo, compreendendo transporte, hospedagem, passeios e assessoria contratados.",
    is_mandatory: true,
  },
  {
    number: 2,
    section: "DAS CONDIÇÕES DE PAGAMENTO",
    clause_text:
      "O CONTRATANTE obriga-se a efetuar o pagamento do valor total acordado nas condições, prazos e modalidades descritas no resumo financeiro deste instrumento.",
    is_mandatory: true,
  },
  {
    number: 3,
    section: "DOS DOCUMENTOS DE VIAGEM",
    clause_text:
      "É de responsabilidade exclusiva do CONTRATANTE e passageiros portar documento oficial com foto (RG ou CNH) e, para viagens internacionais, passaporte válido por no mínimo 6 meses, vistos e vacinas exigidos.",
    is_mandatory: true,
  },
  {
    number: 4,
    section: "DAS POLÍTICAS DE CANCELAMENTO E REEMBOLSO",
    clause_text:
      "Em caso de desistência ou cancelamento pelo CONTRATANTE, aplicam-se as penalidades contratuais e taxas das operadoras e companhias aéreas envolvidas, observada a legislação de defesa do consumidor.",
    is_mandatory: true,
  },
  {
    number: 5,
    section: "DO FORO",
    clause_text:
      "Fica eleito o foro da Comarca da sede da CONTRATADA para dirimir controvérsias oriundas deste instrumento.",
    is_mandatory: true,
  },
];

export function mergeCancellationPolicyIntoClauses(
  baseClauses: TravelContractAutofillClause[],
  policy?: TravelCancellationPolicyInput | null,
): TravelContractAutofillClause[] {
  const list = (baseClauses.length > 0 ? baseClauses : DEFAULT_TOURISM_CLAUSES).map((c) => ({ ...c }));
  if (!policy || !policy.policyName) return list;

  const tiersSummary =
    Array.isArray(policy.fineTiers) && policy.fineTiers.length > 0
      ? policy.fineTiers
          .map(
            (t) =>
              `Até ${t.daysBeforeDeparture ?? 0} dias antes do embarque: retenção de ${t.finePct ?? 0}% (${t.label || "faixa contratual"})`,
          )
          .join("; ")
      : `Retenção padrão configurada de ${policy.defaultFinePct ?? 0}%`;

  const clauseText = [
    policy.contractClausesTemplate || "",
    `Escalonamento de Multas da Agência (${policy.policyName}): ${tiersSummary}.`,
    typeof policy.freeCancellationWindowDays === "number"
      ? `Prazo de arrependimento: ${policy.freeCancellationWindowDays} dia(s).`
      : "",
    policy.nonRefundableAirfareRule ? `Regra de bilhete aéreo: ${policy.nonRefundableAirfareRule}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const cancelIdx = list.findIndex(
    (c) =>
      c.section.toLowerCase().includes("cancel") ||
      c.section.toLowerCase().includes("multa") ||
      c.section.toLowerCase().includes("desist"),
  );

  if (cancelIdx >= 0) {
    list[cancelIdx] = {
      ...list[cancelIdx],
      section: `Cancelamento, Alteração e Retenções (${policy.policyName})`,
      clause_text: clauseText,
    };
    return list;
  }

  return [
    ...list,
    {
      number: list.length + 1,
      section: `Cancelamento, Alteração e Retenções (${policy.policyName})`,
      clause_text: clauseText,
      is_mandatory: false,
      legal_basis: "Lei Geral do Turismo (Lei 11.771/2008) e Resolução ANAC 400",
    },
  ];
}

function buildIssuerFromStore(storeInfo?: Record<string, any> | null, fallbackName = "Empresa Contratada") {
  const s = storeInfo || {};
  return {
    name: s.name || fallbackName,
    document: s.cnpj || "",
    address: s.address || "",
    cityState: [s.city, s.state].filter(Boolean).join(" - "),
    phone: s.phone || "",
    email: s.email || "",
  };
}

function extractProposalPassengers(prop: Record<string, any>): CompiledContractPassengerRow[] {
  const rawList =
    (Array.isArray(prop.passengers) && prop.passengers) ||
    (Array.isArray(prop.travelers) && prop.travelers) ||
    (Array.isArray(prop.pax_list) && prop.pax_list) ||
    (Array.isArray(prop.pricing?.passengers) && prop.pricing.passengers) ||
    (Array.isArray(prop.pricing?.pax_list) && prop.pricing.pax_list) ||
    [];

  return rawList
    .map((p: any) => ({
      name: String(p?.name || p?.full_name || p?.fullName || "").trim(),
      document: String(p?.document || p?.cpf || p?.passport || "").trim() || undefined,
      birthDate: String(p?.birthDate || p?.birth_date || "").trim() || undefined,
      role: typeof p?.role === "string" ? p.role : undefined,
      boardingPoint: typeof p?.boardingPoint === "string" ? p.boardingPoint : undefined,
    }))
    .filter((p: CompiledContractPassengerRow) => p.name.length > 0);
}

export function compileTravelProposalForStudio(params: {
  proposal: Record<string, any>;
  storeInfo?: Record<string, any> | null;
  templateId?: string | null;
  agencyClauses?: TravelContractAutofillClause[];
  cancellationPolicy?: TravelCancellationPolicyInput | null;
}): StudioPrefillPayload {
  const prop = params.proposal || {};
  const destination = String(prop.destination_city || prop.destination || "").trim();
  const title = `Contrato de Viagem — ${prop.title || destination || prop.client_name || "Pacote Turístico"}`;
  const clientName = String(prop.client_name || "").trim();
  const clientDocument = String(prop.client_document || "").trim();
  const clientPhone = String(prop.client_whatsapp || prop.client_phone || "").trim();
  const clientEmail = sanitizeCustomerEmail(prop.client_email) || "";
  const clientAddress = String(prop.client_address || "").trim();
  const travelStartDate = typeof prop.travel_start_date === "string" ? prop.travel_start_date : undefined;
  const travelEndDate = typeof prop.travel_end_date === "string" ? prop.travel_end_date : undefined;

  const rawPricing = prop.pricing && typeof prop.pricing === "object" ? prop.pricing : {};
  const customFields = normalizeCustomFieldMap(rawPricing.custom_fields || {});
  const totalValueCents = Math.max(0, Number(rawPricing.total_price_cents || prop.total_price_cents || 0));
  const paymentConditions = String(
    prop.payment_conditions ||
      rawPricing.payment_conditions ||
      "Conforme condições comerciais da proposta aprovada.",
  ).trim();

  const passengers = extractProposalPassengers(prop);
  const itinerary = Array.isArray(prop.itinerary)
    ? prop.itinerary.map((day: any, idx: number) => ({
        day: day?.day_number || day?.day || idx + 1,
        title: String(day?.title || `Dia ${idx + 1}`),
        description: String(day?.description || ""),
        meals: typeof day?.meals === "string" ? day.meals : undefined,
      }))
    : [];

  const specs: Array<{ label: string; value: string }> = [];
  if (destination) specs.push({ label: "Destino", value: destination });
  if (travelStartDate) {
    specs.push({
      label: "Período",
      value: travelEndDate ? `${travelStartDate} a ${travelEndDate}` : travelStartDate,
    });
  }
  if (Array.isArray(prop.flights) && prop.flights.length > 0) {
    specs.push({
      label: "Aéreo",
      value: prop.flights
        .map(
          (f: any) =>
            `${f.airline_name || f.airline || "Cia"} (${f.origin_iata || f.origin || ""} -> ${f.destination_iata || f.destination || ""})`,
        )
        .join(", "),
    });
  }
  if (Array.isArray(prop.hotels) && prop.hotels.length > 0) {
    specs.push({
      label: "Hospedagem",
      value: prop.hotels
        .map((h: any) => `${h.hotel_name || h.name || "Hotel"}${h.room_type ? ` (${h.room_type})` : ""}`)
        .join(", "),
    });
  }
  if (Array.isArray(prop.includes) && prop.includes.length > 0) {
    specs.push({ label: "Inclusões", value: prop.includes.join(", ") });
  }

  const summaryParts = [
    destination ? `Destino: ${destination}.` : "",
    ...specs.filter((s) => s.label !== "Destino").map((s) => `${s.label}: ${s.value}.`),
  ].filter(Boolean);
  const summaryText = summaryParts.join(" ") || `Prestação de serviços turísticos para ${destination || "o destino"}.`;

  const clauses = mergeCancellationPolicyIntoClauses(
    params.agencyClauses || DEFAULT_TOURISM_CLAUSES,
    params.cancellationPolicy,
  );

  const blueprint = getNicheContractBlueprint("tourism");
  const compiled = compileContractDocument({
    title,
    nicheHint: "tourism",
    templateId: params.templateId || blueprint.defaultTemplateId,
    sectionConfig: {
      showItemsTable: true,
      showSpecsTable: true,
      showItineraryTable: itinerary.length > 0,
      showPassengersTable: passengers.length > 0,
      showFinancialTable: true,
      showCustomFieldsTable: Object.keys(customFields).length > 0,
      includeLegalClauses: true,
    },
    issuer: buildIssuerFromStore(params.storeInfo, "Agência Contratada"),
    customer: {
      name: clientName || "Viajante Contratante",
      document: clientDocument || undefined,
      phone: clientPhone || undefined,
      email: clientEmail || undefined,
      address: clientAddress || undefined,
    },
    items: [
      {
        title: prop.title || `Pacote Turístico — ${destination || "Sob Medida"}`,
        unit: "pacote",
        quantity: Math.max(1, passengers.length || 1),
        unitPriceCents: totalValueCents,
        totalPriceCents: totalValueCents,
      },
    ],
    specs,
    itinerary,
    passengers,
    customFields,
    totalValueCents,
    paymentConditions,
    travelStartDate,
    travelEndDate,
    destination: destination || undefined,
    hotelName: Array.isArray(prop.hotels) && prop.hotels[0] ? String(prop.hotels[0].hotel_name || prop.hotels[0].name || "") : undefined,
    summaryText,
    extraClauses: clauses.map((c) => ({
      number: c.number,
      section: c.section,
      clause_text: c.clause_text,
      is_mandatory: c.is_mandatory,
    })),
  });

  return {
    title,
    category: "tourism_package",
    contentMarkdown: compiled.contentMarkdown,
    variablesApplied: compiled.variablesApplied || {},
    clauses,
    signer0: {
      name: clientName,
      email: clientEmail,
      phone: clientPhone,
      cpf: clientDocument,
      dispatchChannel: clientPhone ? "whatsapp" : "email",
    },
    linkedContext: {
      entityType: "travel_proposal",
      entityId: typeof prop.id === "string" ? prop.id : undefined,
      dealId: typeof prop.lead_id === "string" ? prop.lead_id : undefined,
    },
    metadata: {
      proposal_id: prop.id || null,
      lead_id: prop.lead_id || null,
      client_name: clientName,
      client_document: clientDocument,
      client_email: clientEmail || null,
      client_phone: clientPhone,
      client_address: clientAddress || null,
      destination,
      travel_start_date: travelStartDate || null,
      travel_end_date: travelEndDate || null,
      package_summary: summaryText,
      total_value_cents: totalValueCents,
      payment_conditions: paymentConditions,
      passengers,
    },
  };
}

export function compileCrmCustomerForStudio(params: {
  customer: Record<string, any>;
  storeInfo?: Record<string, any> | null;
  isTourism: boolean;
  templateId?: string | null;
  agencyClauses?: TravelContractAutofillClause[];
  cancellationPolicy?: TravelCancellationPolicyInput | null;
}): StudioPrefillPayload {
  const c = params.customer || {};
  const clientName = String(c.fullName || c.full_name || c.name || "").trim();
  const clientDocument = String(c.document || c.taxId || c.cpf || "").trim();
  const clientPhone = String(c.phone || "").trim();
  const clientEmail = sanitizeCustomerEmail(c.email) || "";
  const clientAddress = [c.addressLine || c.address, c.city, c.state].filter(Boolean).join(" - ");
  const customFields = normalizeCustomFieldMap(c.custom_fields || {});

  const nicheKey = params.isTourism ? "tourism" : "general";
  const blueprint = getNicheContractBlueprint(nicheKey);
  const title = params.isTourism
    ? `Contrato de Viagem — ${clientName || "Cliente"}`
    : `Contrato — ${clientName || "Cliente"}`;
  const clauses = params.isTourism
    ? mergeCancellationPolicyIntoClauses(params.agencyClauses || DEFAULT_TOURISM_CLAUSES, params.cancellationPolicy)
    : [];

  const compiled = compileContractDocument({
    title,
    nicheHint: nicheKey,
    templateId: params.templateId || blueprint.defaultTemplateId,
    sectionConfig: {
      showItemsTable: true,
      showSpecsTable: true,
      showItineraryTable: false,
      showPassengersTable: params.isTourism,
      showFinancialTable: true,
      showCustomFieldsTable: Object.keys(customFields).length > 0,
      includeLegalClauses: true,
    },
    issuer: buildIssuerFromStore(params.storeInfo, params.isTourism ? "Agência Contratada" : "Empresa Contratada"),
    customer: {
      name: clientName || "Cliente",
      document: clientDocument || undefined,
      phone: clientPhone || undefined,
      email: clientEmail || undefined,
      address: clientAddress || undefined,
    },
    customFields,
    totalValueCents: 0,
    paymentConditions: "Conforme condições acordadas entre as partes.",
    extraClauses: clauses.map((cl) => ({
      number: cl.number,
      section: cl.section,
      clause_text: cl.clause_text,
      is_mandatory: cl.is_mandatory,
    })),
  });

  return {
    title,
    category: params.isTourism ? "tourism_package" : blueprint.contractCategory || "service_agreement",
    contentMarkdown: compiled.contentMarkdown,
    variablesApplied: compiled.variablesApplied || {},
    clauses,
    signer0: {
      name: clientName,
      email: clientEmail,
      phone: clientPhone,
      cpf: clientDocument,
      dispatchChannel: clientPhone ? "whatsapp" : "email",
    },
    linkedContext: {
      entityType: "customer",
      entityId: typeof c.id === "string" ? c.id : undefined,
    },
    metadata: {
      customer_id: c.id || null,
      client_name: clientName,
      client_document: clientDocument,
      client_email: clientEmail || null,
      client_phone: clientPhone,
      client_address: clientAddress || null,
      total_value_cents: 0,
    },
  };
}

export function resolveTourismClausesPreset(params: {
  preset?: TourismClausePreset;
  agencyClauses?: TravelContractAutofillClause[];
  cancellationPolicy?: TravelCancellationPolicyInput | null;
}): TravelContractAutofillClause[] {
  let base: TravelContractAutofillClause[];
  if (params.preset === "full_49") {
    base = FULL_TOURISM_49_CLAUSES.map((c) => ({ ...c }));
  } else if (params.preset === "summary_5") {
    base = DEFAULT_TOURISM_CLAUSES.map((c) => ({ ...c }));
  } else {
    base =
      params.agencyClauses && params.agencyClauses.length > 0
        ? params.agencyClauses.map((c) => ({ ...c }))
        : FULL_TOURISM_49_CLAUSES.map((c) => ({ ...c }));
  }
  return mergeCancellationPolicyIntoClauses(base, params.cancellationPolicy);
}

export function compileBlankContractForStudio(params: {
  storeInfo?: Record<string, any> | null;
  isTourism: boolean;
  templateId?: string | null;
  clausePreset?: TourismClausePreset;
  agencyClauses?: TravelContractAutofillClause[];
  cancellationPolicy?: TravelCancellationPolicyInput | null;
}): StudioPrefillPayload {
  const nicheKey = params.isTourism ? "tourism" : "general";
  const blueprint = getNicheContractBlueprint(nicheKey);
  const title = params.isTourism ? "Contrato de Prestação de Serviços Turísticos" : "Contrato de Prestação de Serviços";
  const clauses = params.isTourism
    ? resolveTourismClausesPreset({
        preset: params.clausePreset || "full_49",
        agencyClauses: params.agencyClauses,
        cancellationPolicy: params.cancellationPolicy,
      })
    : [];

  const compiled = compileContractDocument({
    title,
    nicheHint: nicheKey,
    templateId: params.templateId || blueprint.defaultTemplateId,
    sectionConfig: {
      showItemsTable: true,
      showSpecsTable: true,
      showItineraryTable: false,
      showPassengersTable: params.isTourism,
      showFinancialTable: true,
      showCustomFieldsTable: false,
      includeLegalClauses: true,
    },
    issuer: buildIssuerFromStore(params.storeInfo, params.isTourism ? "Agência Contratada" : "Empresa Contratada"),
    customer: {
      name: "{{cliente_nome}}",
      document: "{{cpf}}",
      phone: "{{telefone}}",
      email: "{{email}}",
      address: "{{endereco}}",
    },
    totalValueCents: 0,
    paymentConditions: "Conforme condições acordadas entre as partes.",
    extraClauses: clauses.map((cl) => ({
      number: cl.number,
      section: cl.section,
      clause_text: cl.clause_text,
      is_mandatory: cl.is_mandatory,
    })),
  });

  return {
    title,
    category: params.isTourism ? "tourism_package" : blueprint.contractCategory || "service_agreement",
    contentMarkdown: compiled.contentMarkdown,
    variablesApplied: compiled.variablesApplied || {},
    clauses,
    signer0: {
      name: "",
      email: "",
      phone: "",
      cpf: "",
      dispatchChannel: "whatsapp",
    },
    linkedContext: {},
    metadata: {},
  };
}

export function compileLeadForStudio(params: {
  lead: Record<string, any>;
  storeInfo?: Record<string, any> | null;
  isTourism: boolean;
  templateId?: string | null;
  clausePreset?: TourismClausePreset;
  agencyClauses?: TravelContractAutofillClause[];
  cancellationPolicy?: TravelCancellationPolicyInput | null;
}): StudioPrefillPayload {
  const lead = params.lead || {};
  const customFields = normalizeCustomFieldMap(lead.custom_fields || {});
  const clientName = String(lead.full_name || lead.name || customFields.nome || "Cliente").trim();
  const rawDoc = String(
    lead.document || lead.cpf || lead.cnpj || customFields.cpf || customFields.cnpj || customFields.documento || "",
  ).trim();
  const isPj = rawDoc.replace(/\D+/g, "").length === 14 || Boolean(customFields.razao_social || customFields.empresa);
  const clientPhone = String(lead.phone || lead.whatsapp || customFields.telefone || "").trim();
  const clientEmail = sanitizeCustomerEmail(lead.email || customFields.email) || "";
  const clientAddress = String(lead.address || customFields.endereco || "").trim();
  const totalValueCents = Math.max(0, Number(lead.estimated_value_cents || 0));

  const rawPax =
    (Array.isArray(lead.pax_list) && lead.pax_list) ||
    (Array.isArray(customFields.pax_list) && customFields.pax_list) ||
    (Array.isArray(customFields.passageiros) && customFields.passageiros) ||
    [];

  const passengers: ContractPassengerDraft[] = rawPax
    .map((p: any, idx: number) => ({
      id: `pax_lead_${idx}`,
      name: String(p?.name || p?.full_name || "").trim(),
      document: String(p?.document || p?.cpf || p?.passport || "").trim(),
      birthDate: String(p?.birthDate || p?.birth_date || "").trim(),
      boardingPoint: String(p?.boardingPoint || "").trim(),
      role: String(p?.role || "Passageiro").trim(),
      signContract: false,
    }))
    .filter((p: ContractPassengerDraft) => p.name.length > 0);

  const payers: ContractPayerDraft[] = [
    {
      id: "payer_lead_0",
      personType: isPj ? "pj" : "pf",
      name: clientName,
      legalName: isPj ? String(customFields.razao_social || customFields.empresa || clientName) : "",
      document: rawDoc,
      rg: String(customFields.rg || ""),
      birthDate: String(customFields.data_nascimento || ""),
      phone: clientPhone,
      email: clientEmail,
      address: clientAddress,
      cityState: String(customFields.cidade_uf || ""),
      legalRepresentativeName: isPj ? String(customFields.representante_legal || clientName) : "",
      legalRepresentativeCpf: isPj ? String(customFields.representante_cpf || "") : "",
      legalRepresentativeRole: "Sócio-Administrador",
      isAlsoTraveler: !isPj && passengers.some((p) => p.name.toLowerCase() === clientName.toLowerCase()),
    },
  ];

  const nicheKey = params.isTourism ? "tourism" : "general";
  const blueprint = getNicheContractBlueprint(nicheKey);
  const title = `Contrato — ${lead.title || clientName}`;
  const clauses = params.isTourism
    ? resolveTourismClausesPreset({
        preset: params.clausePreset || "full_49",
        agencyClauses: params.agencyClauses,
        cancellationPolicy: params.cancellationPolicy,
      })
    : [];

  const compiled = compileContractDocument({
    title,
    nicheHint: nicheKey,
    templateId: params.templateId || blueprint.defaultTemplateId,
    sectionConfig: {
      showItemsTable: true,
      showSpecsTable: true,
      showItineraryTable: false,
      showPassengersTable: params.isTourism || passengers.length > 0,
      showFinancialTable: true,
      showCustomFieldsTable: Object.keys(customFields).length > 0,
      includeLegalClauses: true,
    },
    issuer: buildIssuerFromStore(params.storeInfo, params.isTourism ? "Agência Contratada" : "Empresa Contratada"),
    customer: {
      name: clientName,
      document: rawDoc || undefined,
      phone: clientPhone || undefined,
      email: clientEmail || undefined,
      address: clientAddress || undefined,
    },
    payers: payers.map(toCompiledPayer),
    passengers: passengers.map(toCompiledPassenger),
    items: [
      {
        title: String(lead.title || "Objeto Negociado"),
        quantity: 1,
        unit: "un",
        unitPriceCents: totalValueCents,
        totalPriceCents: totalValueCents,
      },
    ],
    customFields,
    destination: typeof customFields.destino === "string" ? customFields.destino : undefined,
    totalValueCents,
    paymentConditions: String(customFields.forma_pagamento || "Conforme condições acordadas."),
    extraClauses: clauses.map((cl) => ({
      number: cl.number,
      section: cl.section,
      clause_text: cl.clause_text,
      is_mandatory: cl.is_mandatory,
    })),
  });

  return {
    title,
    category: params.isTourism ? "tourism_package" : blueprint.contractCategory || "service_agreement",
    contentMarkdown: compiled.contentMarkdown,
    variablesApplied: compiled.variablesApplied || {},
    clauses,
    payers,
    passengers,
    packageDraft: {
      reservationCode: String(customFields.localizador || ""),
      operatorName: String(customFields.operadora || ""),
      destination: String(customFields.destino || lead.title || ""),
      departureDate: String(customFields.data_ida || ""),
      returnDate: String(customFields.data_volta || ""),
      items: [String(lead.title || "Objeto Negociado")].filter(Boolean),
      totalCents: totalValueCents,
      paymentMethod: String(customFields.forma_pagamento || ""),
      paymentConditions: String(customFields.forma_pagamento || "Conforme condições acordadas."),
    },
    signer0: {
      name: isPj ? payers[0].legalRepresentativeName || clientName : clientName,
      email: clientEmail,
      phone: clientPhone,
      cpf: isPj ? payers[0].legalRepresentativeCpf || rawDoc : rawDoc,
      dispatchChannel: clientPhone ? "whatsapp" : "email",
    },
    linkedContext: {
      entityType: "lead",
      entityId: typeof lead.id === "string" ? lead.id : undefined,
    },
    metadata: {
      lead_id: lead.id || null,
      payers,
      passengers,
      total_value_cents: totalValueCents,
    },
  };
}

export function toCompiledPayer(p: ContractPayerDraft): CompiledContractPayerRow {
  return {
    personType: p.personType,
    name: p.name,
    legalName: p.legalName || undefined,
    document: p.document || undefined,
    rg: p.rg || undefined,
    birthDate: p.birthDate || undefined,
    phone: p.phone || undefined,
    email: p.email || undefined,
    address: p.address || undefined,
    cityState: p.cityState || undefined,
    legalRepresentativeName: p.legalRepresentativeName || undefined,
    legalRepresentativeCpf: p.legalRepresentativeCpf || undefined,
    legalRepresentativeRole: p.legalRepresentativeRole || undefined,
    isAlsoTraveler: p.isAlsoTraveler,
  };
}

export function toCompiledPassenger(p: ContractPassengerDraft): CompiledContractPassengerRow {
  return {
    name: p.name,
    document: p.document || undefined,
    birthDate: p.birthDate || undefined,
    boardingPoint: p.boardingPoint || undefined,
    role: p.role || undefined,
  };
}
