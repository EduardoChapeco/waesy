import { parseTravelIntentDeterministically } from "@/lib/travel/travel-intent-parser";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";

export interface SdrLeadFacts {
  destination?: string | null;
  travel_start?: string | null;
  travel_end?: string | null;
  pax_adults?: number | null;
  pax_children?: number | null;
  children_ages?: number[] | null;
  room_occupancies?: Array<{ adults?: number; adultsCount?: number; childrenAges?: number[]; roomLabel?: string }> | null;
  origin_city?: string | null;
  title?: string | null;
  estimated_value_cents?: number | null;
  sondagem_checklist?: Record<string, any> | null;
  custom_fields?: Record<string, any> | null;
}

export interface SdrMessageLike {
  message?: string | null;
  content?: string | null;
  is_staff_reply?: boolean;
  role?: string;
  payload?: Record<string, any> | null;
}

export interface SdrKnownFacts {
  nicheId: string;
  destination: string | null;
  travelStart: string | null;
  travelEnd: string | null;
  adults: number | null;
  children: number | null;
  childrenAges?: number[];
  roomsDistributionSummary?: string | null;
  originCity: string | null;
  requestedItemOrService: string | null;
  fulfillmentOrSchedule: string | null;
  budgetOrPayment: string | null;
  urgencyOrQuantity: string | null;
  missingFields: string[];
}

export type SdrMissingField =
  | "destino"
  | "período"
  | "passageiros"
  | "cidade de saída"
  | string;

function isTourismNiche(nicheId?: string | null): boolean {
  const raw = String(nicheId || "").trim().toLowerCase();
  if (["tourism", "turismo", "turis", "travel", "viagem", "viagens"].includes(raw)) {
    return true;
  }
  return resolveUnifiedNicheId(raw || "generic") === "tourism" && raw !== "" && raw !== "generic";
}

function extractCustomerOnlyText(
  input: string | ReadonlyArray<SdrMessageLike>,
): string {
  if (typeof input === "string") return input;
  if (!Array.isArray(input)) return "";
  return input
    .filter((m) => !m.is_staff_reply && m.role !== "assistant" && m.role !== "system")
    .map((m) =>
      [m.message, m.content, m.payload?.transcript, m.payload?.vision_summary]
        .filter((v) => typeof v === "string" && v.trim())
        .join(" "),
    )
    .filter(Boolean)
    .join("\n");
}

function extractNonTourismFacts(
  customerText: string,
  nicheId: string,
  lead?: SdrLeadFacts | null,
): Pick<
  SdrKnownFacts,
  "requestedItemOrService" | "fulfillmentOrSchedule" | "budgetOrPayment" | "urgencyOrQuantity" | "missingFields"
> {
  const src = String(customerText || "").trim();
  const resolved = resolveUnifiedNicheId(nicheId || "generic");

  // 1. Item / Procedimento / Imóvel / Veículo / Serviço desejado
  let requestedItemOrService: string | null = lead?.title || null;
  const itemMatch =
    src.match(
      /(?:quero|preciso(?:\s+de)?|procuro|gostaria(?:\s+de)?|interesse\s+em|agendar|marcar|comprar|pedir|cotar|or[cç]amento\s+(?:de|para))\s+([^.!?\n]{3,70})/i,
    ) ||
    src.match(
      /\b(pizza|lanche|hamb[uú]rguer|combo|consulta|limpeza|botox|corte|barba|exame|apartamento|casa|terreno|sala comercial|suv|sedan|carro|moto|medicamento|rem[eé]dio|contrato|div[oó]rcio|contabilidade|curso|ingresso)[^.!?\n]{0,45}/i,
    );
  if (itemMatch?.[1] || itemMatch?.[0]) {
    requestedItemOrService = String(itemMatch[1] || itemMatch[0]).trim().slice(0, 80);
  }

  // 2. Modalidade (entrega/retirada) ou Horário / Prazo / Visita
  let fulfillmentOrSchedule: string | null = null;
  const scheduleMatch = src.match(
    /\b(entrega|delivery|retirar|retirada|balc[aã]o|hoje|amanh[aã]|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|manh[aã]|tarde|noite|\d{1,2}h(?:\d{2})?|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|visita\s+presencial|online|teleconsulta)\b[^.!?\n]{0,35}/i,
  );
  if (scheduleMatch?.[0]) {
    fulfillmentOrSchedule = scheduleMatch[0].trim().slice(0, 70);
  }

  // 3. Orçamento / Forma de Pagamento / Convênio / Troca
  let budgetOrPayment: string | null =
    typeof lead?.estimated_value_cents === "number" && lead.estimated_value_cents > 0
      ? `R$ ${(lead.estimated_value_cents / 100).toFixed(2)}`
      : null;
  const payMatch = src.match(
    /\b(pix|cart[aã]o|cr[eé]dito|d[eé]bito|dinheiro|boleto|parcelad[oa]|\d{1,2}x|financiamento|fgts|troca|conv[eê]nio|particular|unimed|bradesco\s+sa[uú]de|r\$\s*[\d.,]+|\d+\s*mil)\b[^.!?\n]{0,30}/i,
  );
  if (payMatch?.[0]) {
    budgetOrPayment = payMatch[0].trim().slice(0, 70);
  }

  // 4. Quantidade / Quartos / Urgência
  let urgencyOrQuantity: string | null = null;
  const qtyUrgencyMatch = src.match(
    /\b(urgente|emerg[eê]ncia|para\s+agora|\d+\s*(?:unidades?|caixas?|quartos?|su[ií]tes?|vagas?|pessoas?|ingressos?))\b/i,
  );
  if (qtyUrgencyMatch?.[0]) {
    urgencyOrQuantity = qtyUrgencyMatch[0].trim();
  }

  const missingFields: string[] = [];
  if (resolved === "gastronomy" || resolved === "market_perishables") {
    if (!requestedItemOrService) missingFields.push("itens do pedido");
    if (!fulfillmentOrSchedule) missingFields.push("entrega ou retirada");
    if (!budgetOrPayment) missingFields.push("forma de pagamento");
  } else if (
    [
      "healthcare",
      "dental",
      "aesthetics_clinic",
      "psychology",
      "beauty_salon",
      "barbershop",
      "vet_petshop",
    ].includes(resolved)
  ) {
    if (!requestedItemOrService) missingFields.push("procedimento ou especialidade");
    if (!fulfillmentOrSchedule) missingFields.push("horário de preferência");
    if (!budgetOrPayment) missingFields.push("convênio ou forma de pagamento");
  } else if (resolved === "real_estate") {
    if (!requestedItemOrService) missingFields.push("tipo de imóvel e objetivo");
    if (!fulfillmentOrSchedule && !/\b(bairro|centro|regi[aã]o|zona)\b/i.test(src)) {
      missingFields.push("bairro ou disponibilidade para visita");
    }
    if (!budgetOrPayment) missingFields.push("faixa de valor ou financiamento");
  } else if (resolved === "automotive") {
    if (!requestedItemOrService) missingFields.push("modelo ou versão desejada");
    if (!budgetOrPayment) missingFields.push("forma de pagamento ou veículo na troca");
    if (!fulfillmentOrSchedule) missingFields.push("disponibilidade para visita/test-drive");
  } else if (resolved === "retail" || resolved === "pharmacy") {
    if (!requestedItemOrService) missingFields.push("produto desejado");
    if (!fulfillmentOrSchedule) missingFields.push("entrega ou retirada");
    if (!budgetOrPayment) missingFields.push("forma de pagamento");
  } else if (["services", "law_firm", "accounting", "education", "events", "organizations"].includes(resolved)) {
    if (!requestedItemOrService) missingFields.push("serviço ou demanda principal");
    if (!fulfillmentOrSchedule) missingFields.push("prazo ou melhor horário");
    if (!budgetOrPayment) missingFields.push("condição ou orçamento");
  } else {
    if (!requestedItemOrService) missingFields.push("necessidade principal");
    if (!fulfillmentOrSchedule) missingFields.push("prazo ou modalidade");
    if (!budgetOrPayment) missingFields.push("forma de pagamento");
  }

  return {
    requestedItemOrService,
    fulfillmentOrSchedule,
    budgetOrPayment,
    urgencyOrQuantity,
    missingFields,
  };
}

/** Fatos ja informados pelo CLIENTE (fala do cliente + ficha do lead). Nunca usa falas do atendente. */
export function buildSdrKnownFacts(
  input: string | ReadonlyArray<SdrMessageLike>,
  leadOrNiche?: SdrLeadFacts | string | null,
  maybeNicheId: string = "generic",
): SdrKnownFacts {
  const lead = typeof leadOrNiche === "string" ? null : leadOrNiche;
  const rawNiche = typeof leadOrNiche === "string" ? leadOrNiche : maybeNicheId;
  const customerText = extractCustomerOnlyText(input);

  if (isTourismNiche(rawNiche)) {
    const p = parseTravelIntentDeterministically(customerText);
    const originMentioned = /(?:saindo de|saio de|origem|embarque)/i.test(customerText);
    const cf = (lead?.custom_fields && typeof lead.custom_fields === "object" ? lead.custom_fields : {}) as Record<string, any>;
    const rawRooms =
      (Array.isArray(lead?.room_occupancies) && lead.room_occupancies.length > 0 && lead.room_occupancies) ||
      (Array.isArray(cf.rooms_distribution) && cf.rooms_distribution.length > 0 && cf.rooms_distribution) ||
      (Array.isArray(cf.room_occupancies) && cf.room_occupancies.length > 0 && cf.room_occupancies) ||
      [];
    const roomsAdults =
      rawRooms.length > 0
        ? rawRooms.reduce((sum: number, r: any) => sum + Math.max(1, Number(r?.adults ?? r?.adultsCount ?? 1)), 0)
        : null;
    const roomsChildAges: number[] =
      rawRooms.length > 0
        ? rawRooms.flatMap((r: any) => (Array.isArray(r?.childrenAges) ? r.childrenAges.map(Number) : []))
        : Array.isArray(lead?.children_ages)
          ? lead.children_ages.map(Number)
          : Array.isArray(cf.children_ages)
            ? cf.children_ages.map(Number)
            : [];
    const roomsDistributionSummary =
      rawRooms.length > 0
        ? rawRooms
            .map((r: any, idx: number) => {
              const ad = Math.max(1, Number(r?.adults ?? r?.adultsCount ?? 1));
              const ages = Array.isArray(r?.childrenAges) ? r.childrenAges : [];
              return `${r?.roomLabel || `Quarto ${idx + 1}`}: ${ad} adulto(s)${ages.length > 0 ? `, ${ages.length} criança(s) (${ages.join(", ")} anos)` : ""}`;
            })
            .join(" | ")
        : null;

    const destination =
      p.destinations.length > 0 ? p.destinations.map((d) => d.label).join(", ") : lead?.destination || null;
    const travelStart = p.period.startDate || lead?.travel_start || (cf.flexible_dates ? (cf.flexible_duration || "Datas flexíveis") : null);
    const travelEnd = p.period.endDate || lead?.travel_end || null;
    const adults = (p.adultsExplicit ? p.adultsCount : null) || roomsAdults || lead?.pax_adults || null;
    const childrenAges = p.childrenAges.length > 0 ? p.childrenAges : roomsChildAges;
    const children = p.childrenCount || childrenAges.length || lead?.pax_children || null;
    const leadOrigin = lead?.origin_city || (typeof cf.origin_city === "string" && cf.origin_city.toLowerCase() !== "a definir" ? cf.origin_city : null);
    const originCity = (originMentioned ? p.contact.originCity : null) || leadOrigin || null;
    const budgetCents = Number(lead?.estimated_value_cents || cf.estimated_budget_cents || 0);
    const budgetOrPayment =
      budgetCents > 0
        ? `R$ ${(budgetCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
        : null;

    const missingFields: string[] = [];
    if (!destination) missingFields.push("destino");
    if (!travelStart) missingFields.push("período");
    if (!adults && !children) missingFields.push("passageiros");
    if (!originCity) missingFields.push("cidade de saída");

    return {
      nicheId: "tourism",
      destination,
      travelStart,
      travelEnd,
      adults,
      children,
      childrenAges,
      roomsDistributionSummary,
      originCity,
      requestedItemOrService: destination,
      fulfillmentOrSchedule: travelStart ? `${travelStart}${travelEnd ? ` a ${travelEnd}` : ""}` : null,
      budgetOrPayment,
      urgencyOrQuantity: roomsDistributionSummary || (adults || children ? `${adults ?? "?"} adulto(s)` : null),
      missingFields,
    };
  }

  const normalizedNiche = resolveUnifiedNicheId(rawNiche || "generic");
  const extracted = extractNonTourismFacts(customerText, normalizedNiche, lead);

  return {
    nicheId: normalizedNiche,
    destination: null,
    travelStart: null,
    travelEnd: null,
    adults: null,
    children: null,
    originCity: null,
    ...extracted,
  };
}

export function listMissingSdrFields(f: SdrKnownFacts): SdrMissingField[] {
  if (f.nicheId && f.nicheId !== "tourism") {
    return Array.isArray(f.missingFields) ? [...f.missingFields] : [];
  }
  const missing: SdrMissingField[] = [];
  if (!f.destination) missing.push("destino");
  if (!f.travelStart) missing.push("período");
  if (!f.adults && !f.children) missing.push("passageiros");
  if (!f.originCity) missing.push("cidade de saída");
  return missing;
}

export function formatSdrKnownFactsBlock(f: SdrKnownFacts): string {
  if (f.nicheId && f.nicheId !== "tourism") {
    const lines = [
      f.requestedItemOrService ? `- Item/Serviço: ${f.requestedItemOrService}` : null,
      f.fulfillmentOrSchedule ? `- Modalidade/Agenda: ${f.fulfillmentOrSchedule}` : null,
      f.budgetOrPayment ? `- Pagamento/Orçamento: ${f.budgetOrPayment}` : null,
      f.urgencyOrQuantity ? `- Quantidade/Urgência: ${f.urgencyOrQuantity}` : null,
    ].filter(Boolean);
    return lines.length > 0 ? lines.join("\n") : "- (nada informado ainda)";
  }

  const lines = [
    f.destination ? `- Destino: ${f.destination}` : null,
    f.travelStart ? `- Período: ${f.travelStart}${f.travelEnd ? ` a ${f.travelEnd}` : ""}` : null,
    f.roomsDistributionSummary
      ? `- Quartos e Passageiros: ${f.roomsDistributionSummary}`
      : f.adults || f.children
        ? `- Passageiros: ${f.adults ?? "?"} adulto(s)${f.children ? `, ${f.children} criança(s)${f.childrenAges?.length ? ` (${f.childrenAges.join(", ")} anos)` : ""}` : ""}`
        : null,
    f.originCity ? `- Saída: ${f.originCity}` : null,
    f.budgetOrPayment ? `- Orçamento estimado: ${f.budgetOrPayment}` : null,
  ].filter(Boolean);
  return lines.length > 0 ? lines.join("\n") : "- (nada informado ainda)";
}

function greeting(firstName: string | null): string {
  return firstName ? `Olá, ${firstName}!` : "Olá!";
}

/** Fallback sem LLM: pergunta apenas o que falta; nunca repete o que o cliente ja respondeu. */
export function buildFallbackSdrReply(params: {
  customerFirstName: string | null;
  operatorFirstName: string | null;
  storeName: string;
  facts: SdrKnownFacts;
  alreadyIntroduced: boolean;
  /** Ex.: "Temos disponível: X." (catalogo real). */
  catalogSnippet?: string;
  /** Nichos nao-turismo: pergunta de fechamento propria do nicho (campos de viagem nao se aplicam). */
  nicheClosingQuestion?: string;
}): string {
  const { customerFirstName, operatorFirstName, storeName, facts, alreadyIntroduced } = params;
  const missing = listMissingSdrFields(facts);
  const intro = alreadyIntroduced
    ? greeting(customerFirstName)
    : `${greeting(customerFirstName)} ${operatorFirstName ? `Aqui é ${operatorFirstName}, da ${storeName}.` : `Aqui é da ${storeName}.`}`;
  const catalog = params.catalogSnippet ? `${params.catalogSnippet}\n\n` : "";
  if (facts.nicheId && facts.nicheId !== "tourism") {
    if (missing.length === 0) {
      return `${intro} ${params.catalogSnippet ? `${params.catalogSnippet} ` : ""}Já anotei os detalhes principais. Posso confirmar seu atendimento e passar as condições finais?`;
    }
    if (params.nicheClosingQuestion && missing.length >= 2) {
      return `${intro}\n\n${catalog}${params.nicheClosingQuestion}`.replace(/\n\n\n+/g, "\n\n");
    }
    const next = missing.slice(0, 2).join(" e ");
    return `${intro} ${params.catalogSnippet ? `${params.catalogSnippet} ` : ""}Para agilizar seu atendimento, me confirma só: ${next}?`;
  }
  if (params.nicheClosingQuestion) {
    return `${intro}\n\n${catalog}${params.nicheClosingQuestion}`.replace(/\n\n\n+/g, "\n\n");
  }
  if (missing.length === 0) {
    return `${intro} ${params.catalogSnippet ? `${params.catalogSnippet} ` : ""}Já tenho os dados principais da sua viagem. Posso te enviar a proposta organizada com as condições?`;
  }
  const next = missing.slice(0, 2).join(" e ");
  return `${intro} ${params.catalogSnippet ? `${params.catalogSnippet} ` : ""}Para montar a melhor opção, me confirma só: ${next}?`;
}

/** Detecta se uma resposta gerada por LLM repetiu perguntas sobre fatos ja informados pelo cliente. */
export function hasRepeatedKnownQuestion(reply: string, facts: SdrKnownFacts): boolean {
  const lower = String(reply || "").toLowerCase();
  if (!lower.includes("?")) return false;
  if (facts.nicheId && facts.nicheId !== "tourism") {
    if (
      facts.fulfillmentOrSchedule &&
      /(entrega\s+ou\s+retirada|qual\s+(o\s+)?hor[aá]rio\s+de\s+prefer[eê]ncia)/i.test(lower)
    ) {
      return true;
    }
    if (facts.budgetOrPayment && /(qual\s+(a\s+)?forma\s+de\s+pagamento)/i.test(lower)) {
      return true;
    }
    return false;
  }
  if (facts.travelStart && /(qual\s+(o\s+)?per[ií]odo|quais?\s+(as\s+)?datas?|quando\s+(voc[eê]s?\s+)?(pretendem?|querem?|vão)\s+viajar)/i.test(lower)) {
    return true;
  }
  if ((facts.adults || facts.children) && /(quantas?\s+pessoas|quantos?\s+(adultos?|viajantes?|passageiros?|quartos?)|qual\s+a\s+idade\s+da[s]?\s+crian[cç]a)/i.test(lower)) {
    return true;
  }
  if (facts.destination && /(qual\s+(o\s+)?destino|para\s+onde\s+(voc[eê]s?\s+)?(querem?|vão)\s+viajar)/i.test(lower)) {
    return true;
  }
  if (
    facts.originCity &&
    /(de\s+onde\s+(voc[eê]s?\s+)?(saem|partem|vão\s+sair|embarcam)|qual\s+(a\s+)?(cidade|aeroporto)\s+de\s+(sa[ií]da|origem|embarque)|saindo\s+de\s+(qual|onde))/i.test(
      lower,
    )
  ) {
    return true;
  }
  if (facts.budgetOrPayment && /(qual\s+(o\s+)?or[cç]amento|quanto\s+(voc[eê]s?\s+)?pretendem?\s+investir)/i.test(lower)) {
    return true;
  }
  return false;
}
