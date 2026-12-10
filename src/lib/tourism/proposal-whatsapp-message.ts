/**
 * proposal-whatsapp-message.ts — Motor Puro de Mensagens Comerciais WhatsApp
 * para Propostas e Oportunidades de Turismo.
 *
 * Implementa as regras de formatação, cálculo por pessoa vs família,
 * condições de Campanha Black (parcelamento + brindes por faixa),
 * estágios de conversa, perfis de cliente e auditoria de inconsistências.
 */

import { formatMoney } from "@/lib/money";
import { resolveFlightDirection } from "@/lib/tourism/flight-connections";
import { resolveProposalCommercialOffer } from "@/lib/tourism/proposal-payment-calc";
import { buildUnifiedTripIntelligence } from "@/lib/travel/destination-regulatory-intelligence";
import type { TravelProposalDTO } from "@/services/travel-proposal.functions";

export type ProposalWhatsappFormat =
  | "padrao"
  | "ultracurto"
  | "curto"
  | "descritivo"
  | "emocional"
  | "comparativo"
  | "dia_a_dia"
  | "atualizacao"
  | "fechamento"
  | "grupo_promocional";

export type ProposalWhatsappStage =
  | "primeiro_contato"
  | "ja_interessado"
  | "nova_opcao"
  | "preco_melhorou"
  | "preco_aumentou"
  | "indeciso"
  | "fechamento"
  | "sumido"
  | "comparacao";

export type ProposalWhatsappProfile =
  | "consultivo"
  | "emocional"
  | "analitico"
  | "familia"
  | "casal";

export type ProposalCampaignMode = "none" | "black";

export interface ProposalWhatsappOptions {
  format: ProposalWhatsappFormat;
  stage: ProposalWhatsappStage;
  profile: ProposalWhatsappProfile;
  campaignMode: ProposalCampaignMode;
  includeBlackGift?: boolean;
  includeLink?: boolean;
  publicUrl?: string;
  recipientName?: string;
  priceDeltaNote?: string;
  customNote?: string;
}

export interface ProposalWhatsappResult {
  message: string;
  internalAlerts: string[];
  pricingScopeLabel: string;
  blackGiftLabel: string | null;
}

export const WHATSAPP_EMOJIS = {
  palm: String.fromCodePoint(0x1f334),
  beach: String.fromCodePoint(0x1f3d6, 0xfe0f),
  sun: String.fromCodePoint(0x2600, 0xfe0f),
  plane: String.fromCodePoint(0x2708, 0xfe0f),
  hotel: String.fromCodePoint(0x1f3e8),
  drink: String.fromCodePoint(0x1f379),
  meal: String.fromCodePoint(0x1f37d, 0xfe0f),
  bus: String.fromCodePoint(0x1f68c),
  card: String.fromCodePoint(0x1f4b3),
  money: String.fromCodePoint(0x1f4b0),
  gift: String.fromCodePoint(0x1f381),
  alert: String.fromCodePoint(0x1f6a8),
  fire: String.fromCodePoint(0x1f525),
  calendar: String.fromCodePoint(0x1f5d3, 0xfe0f),
  check: String.fromCodePoint(0x2705),
  pointRight: String.fromCodePoint(0x1f449, 0x1f3fb),
  pin: String.fromCodePoint(0x1f4cd),
  link: String.fromCodePoint(0x1f517),
  pushpin: String.fromCodePoint(0x1f4cc),
  people: String.fromCodePoint(0x1f465),
  sparkles: String.fromCodePoint(0x2728),
  bolt: String.fromCodePoint(0x26a1),
} as const;

export const WHATSAPP_FORMAT_OPTIONS: Array<{
  value: ProposalWhatsappFormat;
  label: string;
  description: string;
}> = [
  { value: "padrao", label: "Padrão", description: "Estrutura completa e escaneável" },
  { value: "ultracurto", label: "Ultracurto", description: "Direto: hotel, datas, voos, valor" },
  { value: "curto", label: "Curto", description: "Objetivo com 1 diferencial e pergunta" },
  { value: "descritivo", label: "Descritivo", description: "Estrutura, localização e alimentação" },
  { value: "emocional", label: "Emocional", description: "Foco na experiência e imagem mental" },
  { value: "comparativo", label: "Comparativo", description: "Compara hotéis ou opções" },
  { value: "dia_a_dia", label: "Dia a dia", description: "Roteiro cronológico resumido" },
  { value: "atualizacao", label: "Atualização", description: "Mudança de preço, datas ou voos" },
  { value: "fechamento", label: "Fechamento", description: "Oportunidade e próximo passo" },
  { value: "grupo_promocional", label: "Grupo Promo", description: "Compartilhável para listas/grupos" },
];

export const WHATSAPP_STAGE_OPTIONS: Array<{ value: ProposalWhatsappStage; label: string }> = [
  { value: "primeiro_contato", label: "1º Contato" },
  { value: "ja_interessado", label: "Já interessado" },
  { value: "nova_opcao", label: "Nova opção" },
  { value: "preco_melhorou", label: "Preço melhorou" },
  { value: "preco_aumentou", label: "Preço aumentou" },
  { value: "indeciso", label: "Indeciso" },
  { value: "fechamento", label: "Fechamento" },
  { value: "sumido", label: "Cliente sumido" },
  { value: "comparacao", label: "Comparação" },
];

export const WHATSAPP_PROFILE_OPTIONS: Array<{ value: ProposalWhatsappProfile; label: string }> = [
  { value: "consultivo", label: "Consultivo" },
  { value: "emocional", label: "Emocional" },
  { value: "analitico", label: "Analítico" },
  { value: "familia", label: "Família" },
  { value: "casal", label: "Casal" },
];

function parseIsoDateParts(raw?: string | null): { y: number; m: number; d: number } | null {
  if (!raw || typeof raw !== "string") return null;
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatBrDateRange(startRaw?: string | null, endRaw?: string | null): {
  label: string;
  nights: number | null;
} {
  const s = parseIsoDateParts(startRaw);
  const e = parseIsoDateParts(endRaw);
  if (!s && !e) {
    return { label: "Datas a confirmar", nights: null };
  }
  if (s && !e) {
    return { label: `${pad2(s.d)}/${pad2(s.m)}/${s.y}`, nights: null };
  }
  if (!s && e) {
    return { label: `${pad2(e.d)}/${pad2(e.m)}/${e.y}`, nights: null };
  }
  const sMs = Date.UTC(s!.y, s!.m - 1, s!.d);
  const eMs = Date.UTC(e!.y, e!.m - 1, e!.d);
  const nights = eMs > sMs ? Math.round((eMs - sMs) / 86400000) : null;
  const sameMonthYear = s!.y === e!.y && s!.m === e!.m;
  const label = sameMonthYear
    ? `${pad2(s!.d)} a ${pad2(e!.d)}/${pad2(e!.m)}/${e!.y}`
    : `${pad2(s!.d)}/${pad2(s!.m)}/${s!.y} a ${pad2(e!.d)}/${pad2(e!.m)}/${e!.y}`;
  return { label, nights };
}

function formatHour(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  const timeMatch = trimmed.match(/(\d{2}):(\d{2})/);
  if (timeMatch) return `${timeMatch[1]}h${timeMatch[2]}`;
  return trimmed;
}

/**
 * Regra de brindes de campanha Black (por quarto):
 * - Abaixo de R$ 7.000: bolsa de viagem
 * - De R$ 7.000 a menos de R$ 10.000: 2 capas de mala
 * - R$ 10.000 ou mais: mala de bordo
 */
export function resolveBlackGiftByRoomCents(roomTotalCents: number): string {
  if (roomTotalCents >= 1_000_000) return "mala de bordo";
  if (roomTotalCents >= 700_000) return "2 capas de mala";
  return "bolsa de viagem";
}

/**
 * Audita inconsistências entre datas de voo, hospedagem e valores antes do envio.
 */
export function auditProposalConsistency(proposal: TravelProposalDTO): string[] {
  const alerts: string[] = [];
  const startDate = proposal.travel_start_date?.slice(0, 10) || null;
  const endDate = proposal.travel_end_date?.slice(0, 10) || null;

  if (!startDate || !endDate) {
    alerts.push("Datas de ida ou volta da viagem não estão preenchidas.");
  }

  const totalCents = Number(proposal.pricing?.total_price_cents || 0);
  if (totalCents <= 0) {
    alerts.push("Valor total da proposta está zerado (R$ 0,00).");
  }

  const flights = Array.isArray(proposal.flights) ? proposal.flights : [];
  if (flights.length > 0 && startDate && endDate) {
    const outbound = flights.find((f, i) => resolveFlightDirection(f, i, flights) === "ida") || flights[0];
    const inbound =
      [...flights].reverse().find((f, i) => resolveFlightDirection(f, flights.length - 1 - i, flights) === "volta") ||
      (flights.length > 1 ? flights[flights.length - 1] : null);

    const outDate = (outbound?.departure_date || "").slice(0, 10);
    const inDate = (inbound?.departure_date || "").slice(0, 10);

    if (outDate && outDate !== startDate) {
      alerts.push(`Data do voo de ida (${outDate}) diverge do início da viagem (${startDate}).`);
    }
    if (inDate && inDate !== endDate) {
      alerts.push(`Data do voo de volta (${inDate}) diverge do fim da viagem (${endDate}).`);
    }
  }

  const hotels = Array.isArray(proposal.hotels) ? proposal.hotels : [];
  if (hotels.length === 1 && startDate && endDate) {
    const h = hotels[0];
    const hIn = (h.check_in || h.checkin_date || "").slice(0, 10);
    const hOut = (h.check_out || h.checkout_date || "").slice(0, 10);
    if (hIn && hIn !== startDate) {
      alerts.push(`Check-in do hotel (${hIn}) diverge do início da viagem (${startDate}).`);
    }
    if (hOut && hOut !== endDate) {
      alerts.push(`Check-out do hotel (${hOut}) diverge do fim da viagem (${endDate}).`);
    }
  }

  return alerts;
}

function resolveOpeningLine(
  stage: ProposalWhatsappStage,
  firstName: string,
  destination: string,
  profile: ProposalWhatsappProfile,
  priceDeltaNote?: string,
): string {
  const greet = firstName ? `Olá, ${firstName}!` : "Olá!";
  switch (stage) {
    case "primeiro_contato":
      if (profile === "emocional") {
        return `${greet} Separei uma opção especial para você viver dias inesquecíveis em ${destination}.`;
      }
      if (profile === "familia") {
        return `${greet} Preparei uma proposta pensada para a praticidade e o conforto da sua família em ${destination}.`;
      }
      if (profile === "casal") {
        return `${greet} Montei um roteiro sob medida para vocês aproveitarem ${destination} com tranquilidade.`;
      }
      return `${greet} Preparei a cotação para a sua viagem a ${destination} com todos os detalhes confirmados:`;
    case "ja_interessado":
      return `${greet} Seguindo com a sua viagem para ${destination}, organizei os detalhes atualizados aqui para facilitar sua análise:`;
    case "nova_opcao":
      return `${greet} Encontrei também essa opção excelente em ${destination} que vale muito a pena considerar:`;
    case "preco_melhorou":
      return `${greet} Boa notícia sobre ${destination}: ${priceDeltaNote?.trim() || "a tarifa teve uma redução importante agora"}!`;
    case "preco_aumentou":
      return `${greet} Passando para atualizar com transparência a cotação de ${destination}: ${priceDeltaNote?.trim() || "houve reajuste tarifário na disponibilidade atual"}.`;
    case "indeciso":
      return `${greet} Para te ajudar a decidir com segurança sobre ${destination}, resumi os pontos que mais fazem diferença no custo-benefício dessa opção:`;
    case "fechamento":
      return `${greet} A condição para ${destination} está confirmada na disponibilidade atual — deixei tudo pronto para avançarmos:`;
    case "sumido":
      return `${greet} Passando sem pressa para saber como estão os planos para ${destination} e deixar essa opção à mão caso queira retomar:`;
    case "comparacao":
      return `${greet} Coloquei as alternativas de ${destination} lado a lado para você comparar estrutura e investimento com clareza:`;
  }
}

function resolveClosingQuestion(
  stage: ProposalWhatsappStage,
  hasMultipleHotels: boolean,
): string {
  switch (stage) {
    case "fechamento":
      return "Quer que eu solicite a reserva com essa condição agora?";
    case "comparacao":
      return hasMultipleHotels
        ? "Qual dos hotéis te agradou mais pelo estilo da viagem?"
        : "O que você achou do equilíbrio entre estrutura e valor nessa opção?";
    case "preco_melhorou":
      return "Quer que eu tente garantir essa tarifa antes que vire novamente?";
    case "sumido":
      return "Essas datas continuam boas para vocês ou prefere que eu ajuste o período?";
    case "indeciso":
      return "O que falta ajustar para essa viagem ficar ideal para vocês?";
    default:
      return "Essa data e estrutura ficam boas para vocês?";
  }
}

function formatFlightsLines(proposal: TravelProposalDTO): string[] {
  const flights = Array.isArray(proposal.flights) ? proposal.flights : [];
  if (flights.length === 0) return [];

  const lines: string[] = [];
  flights.forEach((f, idx) => {
    const dir = resolveFlightDirection(f, idx, flights);
    const label = dir === "ida" ? "Ida" : dir === "volta" ? "Volta" : `Trecho ${idx + 1}`;
    const origin = (f.origin_iata || f.origin || "").trim();
    const dest = (f.destination_iata || f.destination || "").trim();
    const dep = formatHour(f.departure_time || f.departure_date);
    const arr = formatHour(f.arrival_time || f.arrival_date);
    const routePart = [origin, dep].filter(Boolean).join(" ") + (dest || arr ? ` → ${[dest, arr].filter(Boolean).join(" ")}` : "");
    if (routePart.trim()) {
      lines.push(`${WHATSAPP_EMOJIS.plane} ${label}: ${routePart.trim()}`);
    }
  });
  return lines;
}

function formatPricingLines(
  proposal: TravelProposalDTO,
  options: ProposalWhatsappOptions,
): {
  lines: string[];
  pricingScopeLabel: string;
  blackGiftLabel: string | null;
} {
  const totalCents = Math.max(0, Number(proposal.pricing?.total_price_cents || 0));
  const adults = Math.max(1, Number(proposal.adults_count || 1));
  const children = Math.max(0, Number(proposal.children_count || 0));
  const roomsCount = Math.max(1, Array.isArray(proposal.rooms) && proposal.rooms.length > 0 ? proposal.rooms.length : 1);
  const isFamilyWithChildren = children > 0;

  // Regra 2: só adultos -> valor por pessoa; com crianças -> valor total da família
  const perPersonCents =
    Number(proposal.pricing?.price_per_person_cents || 0) > 0
      ? Number(proposal.pricing.price_per_person_cents)
      : Math.round(totalCents / adults);

  const referenceCents = isFamilyWithChildren ? totalCents : perPersonCents;
  const pricingScopeLabel = isFamilyWithChildren
    ? `Total da família (${adults} adulto${adults > 1 ? "s" : ""} + ${children} criança${children > 1 ? "s" : ""})`
    : adults > 1
      ? `Por pessoa (base ${adults} adultos)`
      : "Por pessoa";

  const lines: string[] = [];
  lines.push(`${WHATSAPP_EMOJIS.money} *${formatMoney(referenceCents)}* (${pricingScopeLabel})`);
  if (!isFamilyWithChildren && adults > 1 && totalCents > 0 && totalCents !== referenceCents) {
    lines.push(`${WHATSAPP_EMOJIS.people} Total para ${adults} adultos: ${formatMoney(totalCents)}`);
  }

  if (options.campaignMode === "black") {
    const cardInstallmentCents = Math.round(referenceCents / 16);
    const boletoInstallmentCents = Math.round(referenceCents / 15);
    lines.push(`${WHATSAPP_EMOJIS.card} *16x de ${formatMoney(cardInstallmentCents)}* no cartão`);
    lines.push(`${WHATSAPP_EMOJIS.money} *15x de ${formatMoney(boletoInstallmentCents)}* no boleto`);
    lines.push(`${WHATSAPP_EMOJIS.pointRight} Sem entrada e sem juros! 1º pagamento em aprox. 40 dias (boleto sujeito à análise de crédito).`);

    const perRoomCents = Math.round(totalCents / roomsCount);
    const gift = options.includeBlackGift !== false ? resolveBlackGiftByRoomCents(perRoomCents) : null;
    if (gift) {
      lines.push(`${WHATSAPP_EMOJIS.gift} Brinde Black: *${gift}*!`);
    }
    return { lines, pricingScopeLabel, blackGiftLabel: gift };
  }

  // Fora da Black: usar apenas condições comerciais efetivamente informadas na proposta
  const webPayment = proposal.web_page?.payment_display_config;
  const offer = resolveProposalCommercialOffer({
    totalCents: referenceCents,
    discountCents: proposal.pricing?.discount_cents,
    pricingInstallments: proposal.pricing?.installments_options,
    paymentDisplayConfig: {
      ...(webPayment || {}),
      max_installments: webPayment?.max_installments ?? proposal.pricing?.installments_max,
      pix_discount_percent: webPayment?.pix_discount_percent ?? proposal.pricing?.pix_discount_percent,
    },
  });

  if (offer.cardEnabled && offer.maxInstallments > 1) {
    const row = offer.installmentTable[offer.installmentTable.length - 1];
    const instCents = row?.installmentCents ?? Math.round(referenceCents / offer.maxInstallments);
    lines.push(
      `${WHATSAPP_EMOJIS.card} ${offer.maxInstallments}x de *${formatMoney(instCents)}* no cartão${offer.interestFree ? " sem juros" : ""}`,
    );
  }
  if (offer.pixEnabled && offer.pixDiscountPercent > 0) {
    lines.push(`${WHATSAPP_EMOJIS.sparkles} À vista no PIX (${offer.pixDiscountPercent}% off): *${formatMoney(offer.pixFinalCents)}*`);
  }
  const rawTerms = (proposal.pricing?.payment_terms || proposal.pricing?.payment_notes || "").trim();
  if (rawTerms) {
    lines.push(`${WHATSAPP_EMOJIS.pointRight} ${rawTerms}`);
  }

  return { lines, pricingScopeLabel, blackGiftLabel: null };
}

/**
 * Gera a mensagem comercial formatada deterministicamente com base nos dados reais da proposta.
 */
export function buildProposalWhatsappMessage(
  proposal: TravelProposalDTO,
  options: ProposalWhatsappOptions,
): ProposalWhatsappResult {
  const internalAlerts = auditProposalConsistency(proposal);
  const firstName = (options.recipientName ?? proposal.client_name ?? "")
    .trim()
    .split(/\s+/)[0] || "";
  const destination = (proposal.destination_city || proposal.destination || "Destino").trim();
  const { label: dateLabel, nights } = formatBrDateRange(
    proposal.travel_start_date,
    proposal.travel_end_date,
  );
  const nightsSuffix = nights ? ` – ${nights} noite${nights > 1 ? "s" : ""}` : "";
  const hotels = Array.isArray(proposal.hotels) ? proposal.hotels : [];
  const mainHotel = hotels[0];
  const hotelName = mainHotel?.hotel_name || mainHotel?.name || "";
  const boardBasis = mainHotel?.board_basis || "";
  const flightLines = formatFlightsLines(proposal);
  const firstFlight = proposal.flights?.[0];
  const airlineName = firstFlight?.airline_name || firstFlight?.airline || "";
  const originCity = firstFlight?.origin_iata || firstFlight?.origin || "";

  const inclusions: string[] = [];
  if (flightLines.length > 0) {
    const airParts = ["Aéreos ida e volta"];
    if (originCity) airParts.push(`saindo de ${originCity}`);
    if (airlineName) airParts.push(`(${airlineName})`);
    inclusions.push(`${WHATSAPP_EMOJIS.check} ${airParts.join(" ")}`);
  }
  if (hotelName) {
    inclusions.push(`${WHATSAPP_EMOJIS.check} Hospedagem: ${hotelName}${boardBasis ? ` (${boardBasis})` : ""}`);
  }
  if (Array.isArray(proposal.transfers) && proposal.transfers.length > 0) {
    inclusions.push(`${WHATSAPP_EMOJIS.check} Traslados aeroporto/hotel/aeroporto`);
  }
  if (Array.isArray(proposal.tours) && proposal.tours.length > 0) {
    inclusions.push(`${WHATSAPP_EMOJIS.check} ${proposal.tours.length} passeio${proposal.tours.length > 1 ? "s" : ""} incluso${proposal.tours.length > 1 ? "s" : ""}`);
  }
  if (Array.isArray(proposal.includes)) {
    for (const item of proposal.includes.slice(0, 4)) {
      const clean = String(item || "").trim();
      if (clean && !inclusions.some((inc) => inc.toLowerCase().includes(clean.toLowerCase()))) {
        inclusions.push(`${WHATSAPP_EMOJIS.check} ${clean}`);
      }
    }
  }

  const { lines: pricingLines, pricingScopeLabel, blackGiftLabel } = formatPricingLines(proposal, options);
  const linkLine =
    options.includeLink !== false && options.publicUrl
      ? `${WHATSAPP_EMOJIS.link} Veja os detalhes completos da proposta:\n${options.publicUrl}`
      : "";

  const customNoteLine = options.customNote?.trim() ? `${WHATSAPP_EMOJIS.pushpin} ${options.customNote.trim()}` : "";
  const closingQuestion = resolveClosingQuestion(options.stage, hotels.length > 1);
  const titleHeader = `${WHATSAPP_EMOJIS.palm} *${destination.toUpperCase()}*${hotelName ? ` – ${hotelName}` : ""}`;

  // ─── Formatos específicos ──────────────────────────────────────────────────

  if (options.format === "ultracurto") {
    const parts = [
      titleHeader,
      `${WHATSAPP_EMOJIS.calendar} ${dateLabel}${nightsSuffix}`,
      ...inclusions.slice(0, 3),
      ...flightLines,
      ...pricingLines,
      customNoteLine,
      linkLine,
    ].filter(Boolean);
    return { message: parts.join("\n\n").replace(/\n{3,}/g, "\n\n"), internalAlerts, pricingScopeLabel, blackGiftLabel };
  }

  if (options.format === "grupo_promocional") {
    const header =
      options.campaignMode === "black"
        ? `${WHATSAPP_EMOJIS.alert}${WHATSAPP_EMOJIS.fire} *OPORTUNIDADE BLACK – ${destination.toUpperCase()}!*`
        : `${WHATSAPP_EMOJIS.alert} *OPORTUNIDADE DE VIAGEM – ${destination.toUpperCase()}!*`;
    const parts = [
      header,
      `${WHATSAPP_EMOJIS.palm} ${dateLabel}${nightsSuffix}`,
      inclusions.join("\n"),
      flightLines.join("\n"),
      pricingLines.join("\n"),
      customNoteLine,
      linkLine,
      `${WHATSAPP_EMOJIS.bolt} Valores sujeitos à disponibilidade e alteração sem aviso prévio.`,
    ].filter(Boolean);
    return { message: parts.join("\n\n"), internalAlerts, pricingScopeLabel, blackGiftLabel };
  }

  if (options.format === "comparativo" && hotels.length > 1) {
    const hotelBlocks = hotels.slice(0, 4).map((h, i) => {
      const name = h.hotel_name || h.name || `Opção ${i + 1}`;
      const board = h.board_basis ? ` · ${h.board_basis}` : "";
      const nightsTxt = h.nights_count || h.nights ? ` · ${h.nights_count || h.nights} noites` : "";
      const priceTxt = h.price_cents && h.price_cents > 0 ? ` (${formatMoney(h.price_cents)})` : "";
      return `${WHATSAPP_EMOJIS.hotel} *Opção ${i + 1}: ${name}*${board}${nightsTxt}${priceTxt}`;
    });
    const parts = [
      resolveOpeningLine("comparacao", firstName, destination, options.profile, options.priceDeltaNote),
      `${WHATSAPP_EMOJIS.calendar} ${dateLabel}${nightsSuffix}`,
      hotelBlocks.join("\n"),
      flightLines.join("\n"),
      pricingLines.join("\n"),
      customNoteLine,
      linkLine,
      closingQuestion,
    ].filter(Boolean);
    return { message: parts.join("\n\n"), internalAlerts, pricingScopeLabel, blackGiftLabel };
  }

  if (options.format === "dia_a_dia" && Array.isArray(proposal.itinerary) && proposal.itinerary.length > 0) {
    const dayLines = proposal.itinerary.slice(0, 7).map((d) => {
      const dayTitle = d.title || `Dia ${d.day_number}`;
      return `${WHATSAPP_EMOJIS.pin} *Dia ${d.day_number}:* ${dayTitle}`;
    });
    const parts = [
      resolveOpeningLine(options.stage, firstName, destination, options.profile, options.priceDeltaNote),
      titleHeader,
      `${WHATSAPP_EMOJIS.calendar} ${dateLabel}${nightsSuffix}`,
      dayLines.join("\n"),
      flightLines.join("\n"),
      pricingLines.join("\n"),
      customNoteLine,
      linkLine,
      closingQuestion,
    ].filter(Boolean);
    return { message: parts.join("\n\n"), internalAlerts, pricingScopeLabel, blackGiftLabel };
  }

  if (options.format === "atualizacao") {
    const parts = [
      resolveOpeningLine(
        options.stage === "preco_aumentou" || options.stage === "preco_melhorou"
          ? options.stage
          : "preco_melhorou",
        firstName,
        destination,
        options.profile,
        options.priceDeltaNote,
      ),
      titleHeader,
      `${WHATSAPP_EMOJIS.calendar} ${dateLabel}${nightsSuffix}`,
      flightLines.join("\n"),
      pricingLines.join("\n"),
      customNoteLine,
      linkLine,
      closingQuestion,
    ].filter(Boolean);
    return { message: parts.join("\n\n"), internalAlerts, pricingScopeLabel, blackGiftLabel };
  }

  if (options.format === "curto") {
    const diffLine = mainHotel?.description
      ? `${WHATSAPP_EMOJIS.hotel} ${mainHotel.description.trim().slice(0, 140)}`
      : boardBasis
        ? `${WHATSAPP_EMOJIS.hotel} Hospedagem com ${boardBasis}`
        : "";
    const parts = [
      resolveOpeningLine(options.stage, firstName, destination, options.profile, options.priceDeltaNote),
      `${titleHeader}\n${WHATSAPP_EMOJIS.calendar} ${dateLabel}${nightsSuffix}`,
      diffLine,
      inclusions.slice(0, 3).join("\n"),
      flightLines.join("\n"),
      pricingLines.join("\n"),
      customNoteLine,
      linkLine,
      closingQuestion,
    ].filter(Boolean);
    return { message: parts.join("\n\n"), internalAlerts, pricingScopeLabel, blackGiftLabel };
  }

  // Formatos padrão, descritivo, emocional, fechamento
  const hotelHighlightLine =
    options.format === "descritivo" && mainHotel?.description
      ? `${WHATSAPP_EMOJIS.hotel} *Sobre o hotel:* ${mainHotel.description.trim().slice(0, 260)}`
      : options.format === "emocional"
        ? `${WHATSAPP_EMOJIS.sun} Imagine aproveitar ${destination} com tudo organizado — desde o embarque até os dias de descanso no ${hotelName || "hotel selecionado"}.`
        : mainHotel?.address
          ? `${WHATSAPP_EMOJIS.hotel} Localização: ${mainHotel.address}`
          : "";

  const regulatorySummary = !(proposal as any)?.custom_fields?.hide_regulatory_notices
    ? buildUnifiedTripIntelligence({
        destination: [proposal.destination, proposal.destination_city, proposal.title].filter(Boolean).join(" "),
        flights: Array.isArray(proposal.flights) ? proposal.flights : [],
        paxCount: Math.max(1, (proposal.adults_count || 1) + (proposal.children_count || 0)),
        departureDate: proposal.travel_start_date || null,
        returnDate: proposal.travel_end_date || null,
        overrides: (proposal as any)?.custom_fields?.regulatory_overrides || null,
        customNote: (proposal as any)?.custom_fields?.regulatory_custom_note || null,
      }).whatsappSummary
    : "";

  const parts = [
    resolveOpeningLine(options.stage, firstName, destination, options.profile, options.priceDeltaNote),
    `${titleHeader}\n${WHATSAPP_EMOJIS.calendar} ${dateLabel}${nightsSuffix}`,
    hotelHighlightLine,
    inclusions.join("\n"),
    flightLines.join("\n"),
    pricingLines.join("\n"),
    regulatorySummary ? `${WHATSAPP_EMOJIS.pushpin} ${regulatorySummary}` : "",
    customNoteLine,
    linkLine,
    closingQuestion,
  ].filter(Boolean);

  return {
    message: parts.join("\n\n"),
    internalAlerts,
    pricingScopeLabel,
    blackGiftLabel,
  };
}
