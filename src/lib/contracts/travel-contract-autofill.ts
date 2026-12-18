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
  const proposalPassengerDrafts: ContractPassengerDraft[] = passengers.map((p, idx) => ({
    id: `pax_prop_${idx}`,
    name: p.name,
    document: p.document || "",
    birthDate: p.birthDate || "",
    boardingPoint: p.boardingPoint || "",
    role: p.role || "Passageiro",
    signContract: false,
  }));

  const rawPropContractors = Array.isArray(prop.contractors) ? prop.contractors : [];
  const proposalPayers: ContractPayerDraft[] =
    rawPropContractors.length > 0
      ? rawPropContractors
          .filter((c: any) => c?.name && String(c.name).trim().length > 0)
          .map((c: any, idx: number) => {
            const docStr = String(c.document || c.cpf || "").trim();
            const isPj = docStr.replace(/\D+/g, "").length === 14;
            const nameStr = String(c.name || "").trim();
            return {
              id: `payer_prop_${idx}`,
              personType: isPj ? "pj" : "pf",
              name: nameStr,
              legalName: isPj ? nameStr : "",
              document: docStr,
              rg: String(c.rg || "").trim(),
              birthDate: String(c.birth_date || c.birthDate || "").trim(),
              phone: String(c.phone || c.whatsapp || "").trim(),
              email: sanitizeCustomerEmail(c.email) || "",
              address: String(c.address || "").trim(),
              cityState: "",
              legalRepresentativeName: isPj ? nameStr : "",
              legalRepresentativeCpf: "",
              legalRepresentativeRole: "Sócio-Administrador",
              isAlsoTraveler:
                Boolean(c.is_also_passenger) ||
                proposalPassengerDrafts.some((p) => p.name.toLowerCase() === nameStr.toLowerCase()),
            };
          })
      : clientName
        ? [
            {
              id: "payer_prop_0",
              personType: clientDocument.replace(/\D+/g, "").length === 14 ? "pj" : "pf",
              name: clientName,
              legalName: clientDocument.replace(/\D+/g, "").length === 14 ? clientName : "",
              document: clientDocument,
              rg: "",
              birthDate: "",
              phone: clientPhone,
              email: clientEmail,
              address: clientAddress,
              cityState: "",
              legalRepresentativeName: clientDocument.replace(/\D+/g, "").length === 14 ? clientName : "",
              legalRepresentativeCpf: "",
              legalRepresentativeRole: "Sócio-Administrador",
              isAlsoTraveler: proposalPassengerDrafts.some((p) => p.name.toLowerCase() === clientName.toLowerCase()),
            },
          ]
        : [];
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
    payers: proposalPayers,
    passengers: proposalPassengerDrafts,
    packageDraft: {
      reservationCode: String(prop.proposal_number || prop.code || ""),
      operatorName: String(prop.operator_name || ""),
      destination: destination || String(prop.title || ""),
      departureDate: travelStartDate || "",
      returnDate: travelEndDate || "",
      items: specs.map((s) => `${s.label}: ${s.value}`),
      totalCents: totalValueCents,
      paymentMethod: String(prop.payment_method || rawPricing.payment_method || ""),
      paymentConditions,
    },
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

export function compileTripForStudio(params: {
  trip: Record<string, any>;
  passengers?: Array<Record<string, any>>;
  storeInfo?: Record<string, any> | null;
  templateId?: string | null;
  clausePreset?: TourismClausePreset;
  agencyClauses?: TravelContractAutofillClause[];
  cancellationPolicy?: TravelCancellationPolicyInput | null;
}): StudioPrefillPayload {
  const trip = params.trip || {};
  const fin = (trip.financial_details && typeof trip.financial_details === "object" ? trip.financial_details : {}) as Record<string, any>;
  const rawContractors = Array.isArray(fin.contractors) ? fin.contractors : [];
  const rawPassengers = Array.isArray(params.passengers) ? params.passengers : [];

  const passengers: ContractPassengerDraft[] = rawPassengers
    .map((p: any, idx: number) => {
      const meta = p?.documents_metadata && typeof p.documents_metadata === "object" ? p.documents_metadata : {};
      return {
        id: p?.id || `pax_trip_${idx}`,
        name: String(p?.full_name || p?.name || "").trim(),
        document: String(meta.cpf || p?.document || "").trim(),
        birthDate: String(p?.birth_date || "").trim(),
        boardingPoint: "",
        role: p?.is_lead_passenger ? "Titular" : "Passageiro",
        signContract: false,
      };
    })
    .filter((p) => p.name.length > 0);

  const payers: ContractPayerDraft[] =
    rawContractors.length > 0
      ? rawContractors
          .filter((c: any) => c?.name && String(c.name).trim().length > 0)
          .map((c: any, idx: number) => {
            const docDigits = String(c.cpf || "").replace(/\D+/g, "");
            const isPj = docDigits.length === 14;
            const nameStr = String(c.name || "").trim();
            return {
              id: `payer_trip_${idx}`,
              personType: isPj ? "pj" : "pf",
              name: nameStr,
              legalName: isPj ? nameStr : "",
              document: String(c.cpf || "").trim(),
              rg: String(c.rg || "").trim(),
              birthDate: String(c.birth_date || "").trim(),
              phone: String(c.phone || "").trim(),
              email: sanitizeCustomerEmail(c.email) || "",
              address: String(c.address || "").trim(),
              cityState: "",
              legalRepresentativeName: isPj ? nameStr : "",
              legalRepresentativeCpf: "",
              legalRepresentativeRole: "Sócio-Administrador",
              isAlsoTraveler: Boolean(c.is_also_passenger) || passengers.some((p) => p.name.toLowerCase() === nameStr.toLowerCase()),
            };
          })
      : [
          {
            id: "payer_trip_0",
            personType: String(trip.client_document || "").replace(/\D+/g, "").length === 14 ? "pj" : "pf",
            name: String(trip.client_name || passengers[0]?.name || "Cliente").trim(),
            legalName: "",
            document: String(trip.client_document || passengers[0]?.document || "").trim(),
            rg: "",
            birthDate: "",
            phone: String(trip.client_whatsapp || "").trim(),
            email: sanitizeCustomerEmail(trip.client_email) || "",
            address: "",
            cityState: "",
            legalRepresentativeName: "",
            legalRepresentativeCpf: "",
            legalRepresentativeRole: "Sócio-Administrador",
            isAlsoTraveler: true,
          },
        ];

  const rawSplits = Array.isArray(fin.payment_splits) ? fin.payment_splits : [];
  const genericSplitPayerRe =
    /^(?:ag[eê]ncia|faturado|operadora|caixa|boleto|cr[eé]dito\s+operadora|empresa|pagador|cliente|titular|n[ãa]o\s+informad[oa])$/i;

  const normalizeKey = (v?: string | null) => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
  const existingPayerKeys = new Set(payers.map((p) => normalizeKey(p.name)));
  for (const sp of rawSplits) {
    const spName = String(sp?.payer_name || "").trim();
    if (!spName || genericSplitPayerRe.test(spName)) continue;
    const spKey = normalizeKey(spName);
    if (existingPayerKeys.has(spKey)) continue;
    existingPayerKeys.add(spKey);
    const paxMatch = passengers.find((p) => normalizeKey(p.name) === spKey);
    const docStr = String(sp?.payer_document || paxMatch?.document || "").trim();
    const isPj = docStr.replace(/\D+/g, "").length === 14;
    payers.push({
      id: `payer_split_${payers.length}`,
      personType: isPj ? "pj" : "pf",
      name: spName,
      legalName: isPj ? spName : "",
      document: docStr,
      rg: "",
      birthDate: paxMatch?.birthDate || "",
      phone: "",
      email: "",
      address: "",
      cityState: "",
      legalRepresentativeName: isPj ? spName : "",
      legalRepresentativeCpf: "",
      legalRepresentativeRole: "Sócio-Administrador",
      isAlsoTraveler: Boolean(paxMatch),
    });
  }

  const primaryPayer = payers[0];
  const destination = String(trip.destination_city || trip.title || "Pacote Turístico").trim();
  const totalValueCents = Math.max(0, Number(trip.total_cents || fin.total_amount_cents || 0));
  const flights = Array.isArray(trip.flights) ? trip.flights : [];
  const hotels = Array.isArray(trip.hotels) ? trip.hotels : [];
  const transfers = Array.isArray(trip.transfers) ? trip.transfers : [];
  const tours = Array.isArray(trip.tours) ? trip.tours : [];

  const serviceDescriptions: string[] = [];
  if (Array.isArray(trip.includes) && trip.includes.length > 0) {
    serviceDescriptions.push(...trip.includes.map(String).filter(Boolean));
  } else {
    for (const f of flights) {
      serviceDescriptions.push(
        `Aéreo ${[f.airline, f.flight_number, f.origin && f.destination ? `${f.origin} → ${f.destination}` : ""].filter(Boolean).join(" ")}`,
      );
    }
    for (const h of hotels) {
      serviceDescriptions.push(
        `Hospedagem: ${h.name || "Hotel"}${h.nights ? ` (${h.nights} noites)` : ""}${h.meal_plan ? ` · ${h.meal_plan}` : ""}`,
      );
    }
    for (const t of transfers) {
      serviceDescriptions.push(`Transfer: ${t.type || t.supplier || "Terrestre"}`);
    }
    for (const tour of tours) {
      if (tour.title) serviceDescriptions.push(`Passeio: ${tour.title}`);
    }
  }
  if (serviceDescriptions.length === 0) {
    serviceDescriptions.push(String(trip.title || `Pacote Turístico — ${destination}`));
  }

  const paymentMethod = String(trip.payment_method || fin.payment_method || "Conforme condições acordadas").trim();
  const installmentsCount = Number(trip.installments_count || fin.installments_count || 1);
  const splitSummaries = rawSplits
    .filter((sp: any) => sp && (sp.payer_name || sp.payment_method || sp.amount_cents))
    .map((sp: any) => {
      const spMethod = String(sp.payment_method || paymentMethod || "Pagamento").toUpperCase();
      const spPayer = sp.payer_name ? ` (${sp.payer_name})` : "";
      const spInst = Number(sp.installments_count || 1);
      const spAmt = Number(sp.amount_cents || 0);
      const spAmtStr = `R$ ${(spAmt / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const instPart = spInst > 1 ? `, ${spInst}x` : "";
      const notePart = sp.notes ? ` - ${sp.notes}` : "";
      return `${spMethod}${spPayer}${instPart}: ${spAmtStr}${notePart}`;
    });
  const paymentConditions =
    splitSummaries.length > 0
      ? splitSummaries.join(" | ")
      : fin.receipt_info ||
        (installmentsCount > 1 ? `${paymentMethod} (${installmentsCount}x)` : paymentMethod);

  const compiledInstallments = rawSplits
    .filter((sp: any) => sp && Number(sp.amount_cents || 0) > 0)
    .map((sp: any, idx: number) => ({
      installmentNumber: idx + 1,
      dueDate: String(sp.due_date || trip.travel_start_date || "A definir"),
      amountCents: Number(sp.amount_cents || 0),
      method: [sp.payment_method || paymentMethod, sp.payer_name ? `(${sp.payer_name})` : ""]
        .filter(Boolean)
        .join(" "),
      status:
        sp.status === "paid"
          ? "Pago"
          : sp.status === "billed"
            ? "Faturado"
            : sp.status === "overdue"
              ? "Em atraso"
              : "Programada",
    }));

  const blueprint = getNicheContractBlueprint("tourism");
  const title = `Contrato de Viagem — ${trip.title || destination}`;
  const clauses = resolveTourismClausesPreset({
    preset: params.clausePreset || "full_49",
    agencyClauses: params.agencyClauses,
    cancellationPolicy: params.cancellationPolicy,
  });

  const compiled = compileContractDocument({
    title,
    nicheHint: "tourism",
    templateId: params.templateId || blueprint.defaultTemplateId,
    sectionConfig: {
      showItemsTable: true,
      showSpecsTable: true,
      showItineraryTable: Array.isArray(trip.itinerary) && trip.itinerary.length > 0,
      showPassengersTable: true,
      showFinancialTable: true,
      showCustomFieldsTable: false,
      includeLegalClauses: true,
    },
    issuer: buildIssuerFromStore(params.storeInfo, "Agência Contratada"),
    customer: {
      name: primaryPayer?.name || String(trip.client_name || "Cliente"),
      document: primaryPayer?.document || undefined,
      phone: primaryPayer?.phone || undefined,
      email: primaryPayer?.email || undefined,
      address: primaryPayer?.address || undefined,
    },
    payers: payers.map(toCompiledPayer),
    passengers: passengers.map(toCompiledPassenger),
    installments: compiledInstallments.length > 0 ? compiledInstallments : undefined,
    items: serviceDescriptions.map((desc, idx) => ({
      title: desc,
      quantity: 1,
      unit: "un",
      unitPriceCents: idx === 0 ? totalValueCents : 0,
      totalPriceCents: idx === 0 ? totalValueCents : 0,
    })),
    destination,
    totalValueCents,
    paymentConditions,
    extraClauses: clauses.map((cl) => ({
      number: cl.number,
      section: cl.section,
      clause_text: cl.clause_text,
      is_mandatory: cl.is_mandatory,
    })),
  });

  return {
    title,
    category: "tourism_package",
    contentMarkdown: compiled.contentMarkdown,
    variablesApplied: compiled.variablesApplied || {},
    clauses,
    payers,
    passengers,
    packageDraft: {
      reservationCode: String(trip.trip_number || flights[0]?.locator || ""),
      operatorName: String(trip.operator_name || ""),
      destination,
      departureDate: String(trip.travel_start_date || ""),
      returnDate: String(trip.travel_end_date || ""),
      items: serviceDescriptions,
      totalCents: totalValueCents,
      paymentMethod,
      paymentConditions,
    },
    signer0: {
      name: primaryPayer?.name || String(trip.client_name || ""),
      email: primaryPayer?.email || "",
      phone: primaryPayer?.phone || "",
      cpf: primaryPayer?.document || "",
      dispatchChannel: primaryPayer?.phone ? "whatsapp" : "email",
    },
    linkedContext: {
      entityType: "trip",
      entityId: typeof trip.id === "string" ? trip.id : undefined,
    },
    metadata: {
      trip_id: trip.id || null,
      trip_number: trip.trip_number || null,
      operator_name: trip.operator_name || null,
      destination,
      payers,
      passengers,
      total_value_cents: totalValueCents,
    },
  };
}

export function compileQuoteForStudio(params: {
  quote: Record<string, any>;
  storeInfo?: Record<string, any> | null;
  isTourism: boolean;
  templateId?: string | null;
  clausePreset?: TourismClausePreset;
  agencyClauses?: TravelContractAutofillClause[];
  cancellationPolicy?: TravelCancellationPolicyInput | null;
}): StudioPrefillPayload {
  const quote = params.quote || {};
  const customer = quote.customer && typeof quote.customer === "object" ? quote.customer : {};
  const customFields = normalizeCustomFieldMap(quote.custom_fields || {});
  const clientName = String(customer.name || customer.full_name || quote.customer_name || "Cliente").trim();
  const rawDoc = String(customer.document || customer.cpf || customer.cnpj || quote.customer_document || "").trim();
  const isPj = rawDoc.replace(/\D+/g, "").length === 14;
  const clientPhone = String(customer.phone || customer.whatsapp || quote.customer_phone || "").trim();
  const clientEmail = sanitizeCustomerEmail(customer.email || quote.customer_email) || "";
  const clientAddress = String(customer.address || quote.customer_address || customFields.endereco || "").trim();
  const totalValueCents = Math.max(0, Number(quote.total_cents || 0));
  const rawItems = Array.isArray(quote.items) ? quote.items : [];
  const items = rawItems.map((it: any) => ({
    title: String(it.title || it.description || "Item Orçado"),
    unit: String(it.unit || "un"),
    quantity: Math.max(1, Number(it.quantity || 1)),
    unitPriceCents: Number(it.unit_price_cents || 0),
    totalPriceCents: Number(it.line_total_cents || it.unit_price_cents || 0),
  }));
  const paymentConditions = String(
    quote.payment_conditions || customFields.forma_pagamento || "Conforme acordo comercial aprovado",
  ).trim();

  const payers: ContractPayerDraft[] = [
    {
      id: "payer_quote_0",
      personType: isPj ? "pj" : "pf",
      name: clientName,
      legalName: isPj ? clientName : "",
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
      isAlsoTraveler: params.isTourism,
    },
  ];

  const nicheKey = params.isTourism ? "tourism" : "general";
  const blueprint = getNicheContractBlueprint(nicheKey);
  const title = `Contrato — ${quote.quote_number || "Orçamento"} (${clientName})`;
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
    items,
    customFields,
    totalValueCents,
    paymentConditions,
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
    passengers: [],
    packageDraft: {
      reservationCode: String(quote.quote_number || ""),
      operatorName: String(customFields.operadora || ""),
      destination: String(customFields.destino || quote.title || ""),
      departureDate: String(customFields.data_ida || ""),
      returnDate: String(customFields.data_volta || ""),
      items: items.map((i: any) => i.title).filter(Boolean),
      totalCents: totalValueCents,
      paymentMethod: String(customFields.forma_pagamento || ""),
      paymentConditions,
    },
    signer0: {
      name: isPj ? payers[0].legalRepresentativeName || clientName : clientName,
      email: clientEmail,
      phone: clientPhone,
      cpf: isPj ? payers[0].legalRepresentativeCpf || rawDoc : rawDoc,
      dispatchChannel: clientPhone ? "whatsapp" : "email",
    },
    linkedContext: {
      entityType: "quote",
      entityId: typeof quote.id === "string" ? quote.id : undefined,
    },
    metadata: {
      quote_id: quote.id || null,
      quote_number: quote.quote_number || null,
      payers,
      total_value_cents: totalValueCents,
    },
  };
}
