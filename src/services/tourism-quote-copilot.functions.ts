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
  budgetText: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(600).optional(),
});

export type TourismQuoteCopilotDraft = z.infer<typeof TourismQuoteCopilotDraftSchema>;

const ParseTourismQuoteInputSchema = z.object({
  storeId: z.string().uuid().optional(),
  message: z.string().trim().min(2).max(800),
  currentDraft: TourismQuoteCopilotDraftSchema.optional(),
  agencyName: z.string().trim().max(120).optional(),
});

export interface TourismCopilotCatalogMatch {
  id: string;
  title: string;
  destination: string | null;
  price: number | null;
  cover_url: string | null;
}

export interface TourismQuoteCopilotResult {
  draft: TourismQuoteCopilotDraft;
  missingFields: Array<"destination" | "departureDate" | "adults">;
  assistantReply: string;
  readyToSubmit: boolean;
  matchedCatalogItems?: TourismCopilotCatalogMatch[];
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
  .handler(
    async ({
      data,
    }): Promise<TourismQuoteCopilotResult & { extractionSource?: "llm" | "deterministic_fallback" }> => {
      const deterministic = parseTourismQuoteMessageDeterministic(data.message, data.currentDraft);

      const loadCatalogMatches = async (destination?: string): Promise<TourismCopilotCatalogMatch[]> => {
        if (!data.storeId || !destination || destination.trim().length < 2) return [];
        try {
          const { getServerClient } = await import("@/lib/supabase");
          const db = getServerClient();
          const safeTerm = destination.trim().replace(/[%_]/g, "");
          const { data: rows } = await db
            .from("tourism_experiences")
            .select("id, title, destination, price, cover_url")
            .eq("store_id", data.storeId)
            .eq("status", "active")
            .or(`title.ilike.%${safeTerm}%,destination.ilike.%${safeTerm}%`)
            .limit(6);
          if (!Array.isArray(rows)) return [];
          return rows.map((r: any) => ({
            id: String(r.id),
            title: String(r.title || "Pacote"),
            destination: r.destination ? String(r.destination) : null,
            price: typeof r.price === "number" ? r.price : null,
            cover_url: r.cover_url ? String(r.cover_url) : null,
          }));
        } catch {
          return [];
        }
      };

      // Refinamento semântico via LLM real (preservando dados já extraídos + tratando linguagem natural complexa)
      try {
        const { executeUnifiedAiCall } = await import("./api-orchestrator.functions");
        const aiRes = await executeUnifiedAiCall({
          feature: "tourism_quote_copilot_extract",
          taskType: "fast_json",
          expectJson: true,
          temperature: 0.2,
          maxTokens: 450,
          systemPrompt:
            'Você é consultor de viagens. Extraia do pedido do viajante os campos de cotação e redija uma resposta curta e cordial em PT-BR (sem inventar preços ou voos). Retorne JSON estrito: {"destination":"string|null","origin":"string|null","departureDate":"YYYY-MM-DD|null","returnDate":"YYYY-MM-DD|null","adults":number|null,"children":number|null,"budgetText":"string|null","assistantReply":"string"}.',
          userPrompt: `Rascunho atual: ${JSON.stringify(deterministic.draft)}\nNova mensagem do cliente: "${data.message}"`,
        });

        const j = aiRes?.parsedJson;
        if (j && typeof j === "object") {
          const mergedDraft = {
            ...deterministic.draft,
            ...(typeof j.destination === "string" && j.destination.trim()
              ? { destination: j.destination.trim().slice(0, 120) }
              : {}),
            ...(typeof j.origin === "string" && j.origin.trim()
              ? { origin: j.origin.trim().slice(0, 120) }
              : {}),
            ...(typeof j.departureDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(j.departureDate)
              ? { departureDate: j.departureDate }
              : {}),
            ...(typeof j.returnDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(j.returnDate)
              ? { returnDate: j.returnDate }
              : {}),
            ...(typeof j.adults === "number" && j.adults >= 1 && j.adults <= 20
              ? { adults: Math.round(j.adults) }
              : {}),
            ...(typeof j.children === "number" && j.children >= 0 && j.children <= 12
              ? { children: Math.round(j.children) }
              : {}),
            ...(typeof j.budgetText === "string" && j.budgetText.trim()
              ? { budgetText: j.budgetText.trim().slice(0, 120) }
              : {}),
          };

          const missingFields: Array<"destination" | "departureDate" | "adults"> = [];
          if (!mergedDraft.destination) missingFields.push("destination");
          if (!mergedDraft.departureDate) missingFields.push("departureDate");
          if (!mergedDraft.adults) missingFields.push("adults");

          const matchedCatalogItems = await loadCatalogMatches(mergedDraft.destination);
          return {
            draft: mergedDraft,
            missingFields,
            assistantReply:
              typeof j.assistantReply === "string" && j.assistantReply.trim().length > 10
                ? j.assistantReply.trim().slice(0, 500)
                : deterministic.assistantReply,
            readyToSubmit: missingFields.length === 0,
            matchedCatalogItems,
            extractionSource: "llm",
          };
        }
      } catch {
        // Fallback determinístico explícito quando nenhum provedor LLM estiver disponível
      }

      const matchedCatalogItems = await loadCatalogMatches(deterministic.draft.destination);
      return {
        ...deterministic,
        matchedCatalogItems,
        extractionSource: "deterministic_fallback",
      };
    },
  );
