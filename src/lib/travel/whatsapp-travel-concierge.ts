/**
 * whatsapp-travel-concierge.ts — Orquestrador conversacional de viagens via WhatsApp
 * (slot-filling seguro, montagem modular de pacote, carrossel estilo Passabot com URLs
 * de imagem e política estrita Waesy-only: NUNCA reserva nem cria cotação no InfoTravel).
 */

import { parseTravelIntentDeterministically } from "@/lib/travel/travel-intent-parser";
import { canonicalizeExternalImageUrl } from "@/lib/travel/global-catalog-dedup";
import { formatMoney } from "@/lib/money";

export type ConciergeServiceMode =
  | "package"
  | "hotel_only"
  | "flight_only"
  | "transfer_only"
  | "tour_or_ticket";

export interface WhatsAppTravelChannelPolicy {
  aiOnlyMode: boolean;
  allowLiveSupplierSearch: boolean;
  /** Travado em false por regra de negócio: reserva vai exclusivamente ao Waesy. */
  allowExternalBooking: false;
  /** Travado em false por regra de negócio: nunca cria cotação no InfoTravel. */
  allowExternalQuoteCreation: false;
  autoHandoffOnReserveIntent: boolean;
  autoHandoffAfterFailedTurns: number;
  minConfidenceForAutoSearch: number;
  humanSupportKeywords: string[];
}

export const DEFAULT_TRAVEL_CHANNEL_POLICY: WhatsAppTravelChannelPolicy = {
  aiOnlyMode: true,
  allowLiveSupplierSearch: false,
  allowExternalBooking: false,
  allowExternalQuoteCreation: false,
  autoHandoffOnReserveIntent: true,
  autoHandoffAfterFailedTurns: 2,
  minConfidenceForAutoSearch: 0.65,
  humanSupportKeywords: ["atendente", "humano", "pessoa", "consultor", "falar com alguem", "falar com alguém"],
};

export interface ConciergeTravelSlots {
  serviceMode: ConciergeServiceMode | null;
  originCity: string | null;
  destinationCity: string | null;
  departureDate: string | null;
  returnDate: string | null;
  adultsCount: number | null;
  adultsExplicit: boolean;
  childrenAges: number[];
  childrenCount: number;
  includeTransfers: boolean;
  includeOptionalTours: boolean;
  includeTickets: boolean;
  budgetMaxCents: number | null;
  hotelMinStars: number | null;
  mealPlan: string | null;
  failedUnderstandingTurns: number;
}

export type ConciergeNextAction =
  | "ask_clarification"
  | "confirm_before_search"
  | "ready_to_search"
  | "collect_passenger_data_for_waesy"
  | "handoff_to_human";

export interface ConciergeEvaluationResult {
  intent: "search" | "modify_package" | "reserve" | "human_support" | "unclear";
  slots: ConciergeTravelSlots;
  missingSlots: string[];
  ambiguousFlags: string[];
  nextAction: ConciergeNextAction;
  replyPrompt: string;
  reservationPolicy: {
    externalBookingAllowed: false;
    createInfotravelQuoteAllowed: false;
    targetSystem: "waesy_crm_proposal";
    requiredPassengerFields: string[];
  };
}

export function createEmptyConciergeSlots(): ConciergeTravelSlots {
  return {
    serviceMode: null,
    originCity: null,
    destinationCity: null,
    departureDate: null,
    returnDate: null,
    adultsCount: null,
    adultsExplicit: false,
    childrenAges: [],
    childrenCount: 0,
    includeTransfers: false,
    includeOptionalTours: false,
    includeTickets: false,
    budgetMaxCents: null,
    hotelMinStars: null,
    mealPlan: null,
    failedUnderstandingTurns: 0,
  };
}

function detectServiceMode(lower: string): ConciergeServiceMode | null {
  if (/s[oó]\s+(?:o\s+)?hotel|apenas\s+hospedagem|s[oó]\s+hospedagem|sem\s+(?:voo|a[eé]reo)/.test(lower)) {
    return "hotel_only";
  }
  if (/s[oó]\s+(?:a\s+)?passagem|apenas\s+(?:voo|a[eé]reo)|s[oó]\s+(?:voo|a[eé]reo)|sem\s+hotel/.test(lower)) {
    return "flight_only";
  }
  if (/s[oó]\s+(?:o\s+)?(?:transfer|traslado)|apenas\s+(?:transfer|traslado)/.test(lower)) {
    return "transfer_only";
  }
  if (/(?:ingresso|passeio|city\s*tour|parque|excurs[aã]o\s+local)/.test(lower) && !/pacote|hotel|voo|passagem/.test(lower)) {
    return "tour_or_ticket";
  }
  if (/(?:pacote|viagem\s+completa|voo\s*\+\s*hotel|a[eé]reo\s*\+\s*hotel|com\s+tudo)/.test(lower)) {
    return "package";
  }
  return null;
}

function isReserveIntent(lower: string): boolean {
  return /\b(quero\s+reservar|pode\s+reservar|fechar\s+(?:esse|essa|o|a)?\s*(?:pacote|viagem|hotel|voo|reserva)?|emitir|comprar\s+(?:esse|essa|agora)|confirmar\s+reserva|vamos\s+fechar)\b/.test(
    lower,
  );
}

function isHumanSupportIntent(lower: string, policy: WhatsAppTravelChannelPolicy): boolean {
  return policy.humanSupportKeywords.some((kw) => lower.includes(kw.toLowerCase()));
}

function isModifyPackageIntent(lower: string): boolean {
  return /\b(adiciona|adicionar|coloca|colocar|incluir|inclui|tira|tirar|remover|trocar|sem\s+voo|com\s+transfer|com\s+traslado|com\s+passeio)\b/.test(
    lower,
  );
}

/**
 * Avalia um turno de conversa WhatsApp acumulando slots de forma determinística
 * antes de disparar qualquer consulta ao fornecedor.
 */
export function evaluateConciergeTurn(params: {
  message: string;
  previousSlots?: ConciergeTravelSlots | null;
  policy?: WhatsAppTravelChannelPolicy;
  referenceYear?: number;
  today?: Date;
}): ConciergeEvaluationResult {
  const policy = params.policy || DEFAULT_TRAVEL_CHANNEL_POLICY;
  const text = String(params.message || "").trim();
  const lower = text.toLowerCase();
  const prev = params.previousSlots || createEmptyConciergeSlots();
  const slots: ConciergeTravelSlots = {
    ...prev,
    childrenAges: [...prev.childrenAges],
  };

  const reservationPolicy = {
    externalBookingAllowed: false as const,
    createInfotravelQuoteAllowed: false as const,
    targetSystem: "waesy_crm_proposal" as const,
    requiredPassengerFields: ["fullName", "cpfOrPassport", "birthDate", "email", "phone"],
  };

  // 1. Transbordo explícito para atendimento humano
  if (isHumanSupportIntent(lower, policy)) {
    return {
      intent: "human_support",
      slots,
      missingSlots: [],
      ambiguousFlags: [],
      nextAction: "handoff_to_human",
      replyPrompt: "Perfeito! Vou encaminhar sua conversa agora para um consultor da nossa equipe.",
      reservationPolicy,
    };
  }

  // 2. Intenção de reserva — regra rígida Waesy-only (nunca reserva/cota no InfoTravel)
  if (isReserveIntent(lower)) {
    return {
      intent: "reserve",
      slots,
      missingSlots: [],
      ambiguousFlags: [],
      nextAction: "collect_passenger_data_for_waesy",
      replyPrompt:
        "Para avançar com sua solicitação no nosso sistema, me informe: nome completo dos passageiros, CPF ou passaporte, data de nascimento e e-mail. Um consultor confirma disponibilidade e conclui a emissão com você.",
      reservationPolicy,
    };
  }

  // 3. Extração determinística (reutiliza parser existente do Waesy)
  const parsed = parseTravelIntentDeterministically(text, {
    defaultOriginCity: prev.originCity,
    referenceYear: params.referenceYear,
    today: params.today,
  });

  const detectedMode = detectServiceMode(lower);
  if (detectedMode) slots.serviceMode = detectedMode;
  else if (!slots.serviceMode && parsed.destinations.length > 0) slots.serviceMode = "package";

  if (parsed.contact.originCity) slots.originCity = parsed.contact.originCity;
  if (parsed.destinations.length > 0) slots.destinationCity = parsed.destinations[0].label;
  if (parsed.period.startDate) slots.departureDate = parsed.period.startDate;
  if (parsed.period.endDate) slots.returnDate = parsed.period.endDate;

  if (parsed.adultsExplicit || (parsed.adultsCount > 0 && /\b\d+\s*(?:adultos?|pessoas?|pax)\b|casal|sozinho/.test(lower))) {
    slots.adultsCount = parsed.adultsCount;
    slots.adultsExplicit = true;
  }
  if (parsed.childrenAges.length > 0) {
    slots.childrenAges = parsed.childrenAges;
    slots.childrenCount = Math.max(parsed.childrenCount || 0, parsed.childrenAges.length);
  } else if (parsed.childrenCount && parsed.childrenCount > 0) {
    slots.childrenCount = parsed.childrenCount;
  }

  if (/traslado|transfer/.test(lower) && !/sem\s+(?:transfer|traslado)/.test(lower)) {
    slots.includeTransfers = true;
  }
  if (/passeio|city\s*tour/.test(lower) && !/sem\s+passeio/.test(lower)) {
    slots.includeOptionalTours = true;
  }
  if (/ingresso|parque/.test(lower) && !/sem\s+ingresso/.test(lower)) {
    slots.includeTickets = true;
  }
  if (parsed.budget.maxTotalBudgetCents) slots.budgetMaxCents = parsed.budget.maxTotalBudgetCents;
  if (parsed.preferences.minHotelStars) slots.hotelMinStars = parsed.preferences.minHotelStars;
  if (parsed.preferences.mealPlan) slots.mealPlan = parsed.preferences.mealPlan;

  const missingSlots: string[] = [];
  const ambiguousFlags = [...parsed.reviewFlags];

  if (!slots.destinationCity) missingSlots.push("destinationCity");
  if (!slots.departureDate) missingSlots.push("departureDate");
  if (
    (slots.serviceMode === "package" || slots.serviceMode === "hotel_only" || !slots.serviceMode) &&
    !slots.returnDate
  ) {
    missingSlots.push("returnDate");
  }
  if (
    (slots.serviceMode === "package" || slots.serviceMode === "flight_only" || !slots.serviceMode) &&
    !slots.originCity
  ) {
    missingSlots.push("originCity");
  }
  if (!slots.adultsExplicit) missingSlots.push("adultsCount");
  if (slots.childrenCount > slots.childrenAges.length) {
    ambiguousFlags.push("children_ages_missing");
  }

  const madeProgress =
    parsed.destinations.length > 0 ||
    Boolean(parsed.period.startDate) ||
    Boolean(parsed.period.endDate) ||
    Boolean(detectedMode) ||
    parsed.adultsExplicit ||
    isModifyPackageIntent(lower);

  if (!madeProgress && missingSlots.length > 0) {
    slots.failedUnderstandingTurns += 1;
    if (slots.failedUnderstandingTurns >= policy.autoHandoffAfterFailedTurns) {
      return {
        intent: "unclear",
        slots,
        missingSlots,
        ambiguousFlags,
        nextAction: "handoff_to_human",
        replyPrompt:
          "Para garantir que seu orçamento saia exatamente como você quer, vou chamar um consultor para continuar com você agora.",
        reservationPolicy,
      };
    }
    return {
      intent: "unclear",
      slots,
      missingSlots,
      ambiguousFlags,
      nextAction: "ask_clarification",
      replyPrompt:
        "Me conta em uma frase: para qual destino você quer ir, de qual cidade sai, datas e quantas pessoas?",
      reservationPolicy,
    };
  }

  slots.failedUnderstandingTurns = 0;

  if (missingSlots.length > 0 || ambiguousFlags.includes("children_ages_missing")) {
    const nextQuestion =
      missingSlots[0] === "destinationCity"
        ? "Para qual destino você está planejando viajar?"
        : missingSlots[0] === "originCity"
          ? "De qual cidade ou aeroporto você vai embarcar?"
          : missingSlots[0] === "departureDate"
            ? "Qual a data prevista de ida?"
            : missingSlots[0] === "returnDate"
              ? "E qual a data de volta?"
              : missingSlots[0] === "adultsCount"
                ? "Quantos adultos vão viajar? (Se houver crianças, me informe a idade de cada uma.)"
                : "Para cotar certinho as crianças, qual a idade de cada uma na data da viagem?";

    return {
      intent: isModifyPackageIntent(lower) ? "modify_package" : "search",
      slots,
      missingSlots,
      ambiguousFlags,
      nextAction: "ask_clarification",
      replyPrompt: nextQuestion,
      reservationPolicy,
    };
  }

  const intent = isModifyPackageIntent(lower) ? "modify_package" : "search";
  const hasLowConfidence = parsed.confidenceScore < policy.minConfidenceForAutoSearch || ambiguousFlags.length > 0;
  return {
    intent,
    slots,
    missingSlots: [],
    ambiguousFlags,
    nextAction: hasLowConfidence ? "confirm_before_search" : "ready_to_search",
    replyPrompt: hasLowConfidence
      ? `Entendi assim: ${slots.destinationCity}${slots.originCity ? ` saindo de ${slots.originCity}` : ""}, de ${slots.departureDate} a ${slots.returnDate || "—"}, para ${slots.adultsCount} adulto(s). Posso buscar as tarifas agora?`
      : `Buscando opções reais para ${slots.destinationCity}...`,
    reservationPolicy,
  };
}

export interface WhatsAppCarouselCard {
  title: string;
  subtitle: string;
  imageUrl: string | null;
  buttonLabel: string;
  buttonUrl: string;
}

/**
 * Monta cards de carrossel estilo Passabot usando URLs externas HTTPS (sem baixar mídia).
 * Link de checkout/solicitação aponta exclusivamente para o Waesy.
 */
export function buildWhatsAppQuoteCarousel(params: {
  waesyProposalBaseUrl: string;
  proposalToken: string;
  options: Array<{
    title: string;
    subtitle?: string;
    totalCents: number;
    imageUrl?: string | null;
    boardName?: string | null;
  }>;
  maxCards?: number;
}): WhatsAppCarouselCard[] {
  const max = Math.max(1, Math.min(10, params.maxCards ?? 5));
  const safeOrigin = String(params.waesyProposalBaseUrl || "").replace(/\/+$/, "");
  const checkoutUrl = `${safeOrigin}/proposta/${encodeURIComponent(params.proposalToken)}`;

  return params.options.slice(0, max).map((opt) => {
    const cleanImg = canonicalizeExternalImageUrl(opt.imageUrl)?.url || null;
    const parts = [opt.boardName, opt.totalCents > 0 ? `Total ${formatMoney(opt.totalCents)}` : "Sob consulta"].filter(
      Boolean,
    );
    return {
      title: opt.title.slice(0, 60),
      subtitle: (opt.subtitle ? `${opt.subtitle} · ` : "") + parts.join(" · "),
      imageUrl: cleanImg,
      buttonLabel: "Montar e Solicitar",
      buttonUrl: checkoutUrl,
    };
  });
}
