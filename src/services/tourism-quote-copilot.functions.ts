/**
 * tourism-quote-copilot.functions.ts — Assistente IA de Cotação de Viagens (Public-safe).
 * Recebe linguagem natural do cliente (ex: "Quero ir para Maceió em julho com 2 adultos e 1 criança"),
 * fragmenta o pedido em campos estruturados e solicita apenas o que estiver faltando.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const TourismQuoteCopilotDraftSchema = z.object({
  origin: z.string().trim().max(100).optional(),
  destination: z.string().trim().max(100).optional(),
  departureDate: z.string().trim().max(40).optional(),
  returnDate: z.string().trim().max(40).optional(),
  adults: z.number().int().min(1).max(20).optional(),
  children: z.number().int().min(0).max(12).optional(),
  tripType: z.enum(["pacotes", "aereo", "hoteis", "cruzeiros", "rodoviario", "carros"]).optional(),
  notes: z.string().trim().max(600).optional(),
});

export type TourismQuoteCopilotDraft = z.infer<typeof TourismQuoteCopilotDraftSchema>;

const ParseTourismQuoteInputSchema = z.object({
  message: z.string().trim().min(2).max(800),
  currentDraft: TourismQuoteCopilotDraftSchema.optional(),
  agencyName: z.string().trim().max(120).optional(),
});

export interface TourismQuoteCopilotResult {
  draft: TourismQuoteCopilotDraft;
  missingFields: Array<"destination" | "departureDate" | "adults">;
  assistantReply: string;
  readyToSubmit: boolean;
}

const MONTH_MAP: Record<string, string> = {
  janeiro: "01",
  jan: "01",
  fevereiro: "02",
  fev: "02",
  marco: "03",
  "março": "03",
  mar: "03",
  abril: "04",
  abr: "04",
  maio: "05",
  mai: "05",
  junho: "06",
  jun: "06",
  julho: "07",
  jul: "07",
  agosto: "08",
  ago: "08",
  setembro: "09",
  set: "09",
  outubro: "10",
  out: "10",
  novembro: "11",
  nov: "11",
  dezembro: "12",
  dez: "12",
};

function cleanLocation(raw: string): string {
  return raw
    .replace(/\b(dia|em|no|na|com|para|pra|por|até|ate|de|do|da|e|saindo|ida|volta|em\s+\d+)\b.*$/i, "")
    .replace(/[.,;!?]+$/g, "")
    .trim();
}

export function parseTourismQuoteMessageDeterministic(
  message: string,
  currentDraft?: TourismQuoteCopilotDraft,
): TourismQuoteCopilotResult {
  const text = message.trim();
  const lower = text.toLowerCase();
  const draft: TourismQuoteCopilotDraft = { ...(currentDraft || {}) };

  // 1. Tipo de viagem
  if (/\bcruzeir|\bnavio\b/i.test(lower)) draft.tripType = "cruzeiros";
  else if (/\bpassag|\bvoo|\ba[eé]re|\bavi[aã]o/i.test(lower)) draft.tripType = "aereo";
  else if (/\bhotel|\bresort|\bpousada|\bhosped/i.test(lower)) draft.tripType = "hoteis";
  else if (/\b[oô]nibus|\brodovi[aá]ri/i.test(lower)) draft.tripType = "rodoviario";
  else if (/\bcarro|\balug|\bve[ií]cul/i.test(lower)) draft.tripType = "carros";
  else if (!draft.tripType && /\bpacote|\bviag|\broteir/i.test(lower)) draft.tripType = "pacotes";

  // 2. Origem ("saindo de X" / "partindo de X")
  const originMatch = text.match(/\b(?:saindo|partindo)\s+(?:de|do|da)\s+([A-Za-zÀ-ÿ\s]{2,40})/i);
  if (originMatch?.[1]) {
    const cleaned = cleanLocation(originMatch[1]);
    if (cleaned.length >= 2) draft.origin = cleaned;
  }

  // 3. Destino ("para X" / "pra X" / "ir para X" / "destino X")
  const destMatch = text.match(/\b(?:ir\s+para|viajar\s+para|para|pra|destino(?:\s*:|\s+e|\s+é)?)\s+(?:o|a)?\s*([A-Za-zÀ-ÿ\s]{2,40})/i);
  if (destMatch?.[1]) {
    const cleaned = cleanLocation(destMatch[1]);
    if (cleaned.length >= 2 && !/^(mim|nós|nos|viagem|cotação|cotacao|orçamento|orcamento)$/i.test(cleaned)) {
      draft.destination = cleaned;
    }
  } else if (!draft.destination && text.split(/\s+/).length <= 3 && !/\d/.test(text)) {
    const maybeCity = text.replace(/[.,;!?]+$/g, "").trim();
    if (maybeCity.length >= 3) draft.destination = maybeCity;
  }

  // 4. Passageiros
  const adultsMatch = lower.match(/(\d{1,2})\s*(?:adulto|adultos|pessoa|pessoas|passageiro|passageiros)/i);
  if (adultsMatch?.[1]) {
    draft.adults = Math.max(1, Math.min(20, Number(adultsMatch[1])));
  } else if (/\bcasal\b/i.test(lower)) {
    draft.adults = 2;
  } else if (/\bsozinh[oa]\b|\b1\s*pessoa\b/i.test(lower)) {
    draft.adults = 1;
  }

  const childrenMatch = lower.match(/(\d{1,2})\s*(?:crian[cç]a|crian[cç]as|filho|filhos|menor|menores)/i);
  if (childrenMatch?.[1]) {
    draft.children = Math.max(0, Math.min(12, Number(childrenMatch[1])));
  }

  // 5. Datas (DD/MM/YYYY, DD/MM, YYYY-MM-DD ou mês por extenso)
  const isoDates = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/g);
  if (isoDates && isoDates.length > 0) {
    draft.departureDate = isoDates[0];
    if (isoDates[1]) draft.returnDate = isoDates[1];
  } else {
    const brDates = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g);
    const currentYear = new Date().getFullYear();
    if (brDates && brDates.length > 0) {
      const toIso = (raw: string) => {
        const [d, m, y] = raw.split("/");
        const year = y ? (y.length === 2 ? `20${y}` : y) : String(currentYear);
        return `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
      };
      draft.departureDate = toIso(brDates[0]);
      if (brDates[1]) draft.returnDate = toIso(brDates[1]);
    } else {
      const monthRegex = new RegExp(
        `\\b(?:dia\\s+(\\d{1,2})\\s+de\\s+)?(${Object.keys(MONTH_MAP).join("|")})(?:\\s+de\\s+(20\\d{2}))?\\b`,
        "i",
      );
      const monthMatch = lower.match(monthRegex);
      if (monthMatch) {
        const day = monthMatch[1] ? monthMatch[1].padStart(2, "0") : "01";
        const month = MONTH_MAP[monthMatch[2].toLowerCase()] || "01";
        const year = monthMatch[3] || String(currentYear);
        draft.departureDate = `${year}-${month}-${day}`;
      }
    }
  }

  // 6. Notas livres
  draft.notes = draft.notes ? `${draft.notes} | ${text}`.slice(0, 600) : text.slice(0, 600);

  // 7. Verifica campos faltantes
  const missingFields: Array<"destination" | "departureDate" | "adults"> = [];
  if (!draft.destination) missingFields.push("destination");
  if (!draft.departureDate) missingFields.push("departureDate");
  if (!draft.adults) missingFields.push("adults");

  let assistantReply: string;
  if (missingFields.length === 0) {
    assistantReply = `Perfeito! Organizei seu pedido para ${draft.destination} (${draft.adults} adulto(s)${
      draft.children ? `, ${draft.children} criança(s)` : ""
    }${draft.departureDate ? `, saída em ${draft.departureDate}` : ""}). Toque em "Enviar Cotação" para finalizar com nossa equipe.`;
  } else {
    const questions: string[] = [];
    if (missingFields.includes("destination")) questions.push("qual o destino desejado");
    if (missingFields.includes("departureDate")) questions.push("qual a data ou mês previsto");
    if (missingFields.includes("adults")) questions.push("quantos adultos (e crianças, se houver)");
    const prefix = draft.destination
      ? `Entendi seu interesse em ${draft.destination}. `
      : "Ótimo! ";
    assistantReply = `${prefix}Para montar sua cotação, me informe: ${questions.join(", ")}?`;
  }

  return {
    draft,
    missingFields,
    assistantReply,
    readyToSubmit: missingFields.length === 0,
  };
}

export const parseTourismQuotePromptFn = createServerFn({ method: "POST" })
  .validator(ParseTourismQuoteInputSchema)
  .handler(async ({ data }): Promise<TourismQuoteCopilotResult> => {
    return parseTourismQuoteMessageDeterministic(data.message, data.currentDraft);
  });
