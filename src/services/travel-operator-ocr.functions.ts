/**
 * travel-operator-ocr.functions.ts — Motor BFF de Extração por Visão Computacional / OCR
 * para Cotações de Operadoras de Viagem B2B e Carnês/Boletos Bancários
 * Padrão BigTech | Zero Mocks | Multi-Provedor com Failover Automático
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { executeUnifiedAiCall } from "./api-orchestrator.functions";
import { extractDocumentMechanically } from "./mechanical-document-extractor.server";
import {
  extractJsonFromAiText,
  inferMimeTypeFromFileName,
  normalizeMultimodalMedia,
} from "@/lib/ai/multimodal-payload";
import {
  formatUserFacingOcrError,
  mergeHybridOcrPayloads,
  ocrNullishBoolean,
  ocrNullishInt,
  ocrNullishIntArray,
  ocrNullishNumber,
  ocrNullishNumberRecord,
  ocrNullishString,
  ocrNullishStringArray,
  sanitizeOcrPayloadDeep,
} from "@/lib/ai/ocr-payload-sanitizer";
import {
  isMechanicalTextDenseEnough,
  prepareHybridDocumentBatch,
  type HybridDocumentInput,
} from "./hybrid-document-ocr.server";
import {
  extractOperatorQuoteDeterministically,
  normalizeExtractedQuoteResult,
  parseMoneyToCents,
} from "@/lib/tourism/quote-ocr-normalizer";
import { reconcileFlightDates, sanitizeTripRange } from "@/lib/travel/trip-dates";

export function hasMeaningfulOperatorQuoteData(validated: {
  destination?: string | null;
  gross_price_cents?: number | null;
  flights?: unknown[] | null;
  hotels?: unknown[] | null;
  transfers?: unknown[] | null;
  tours?: unknown[] | null;
  tickets?: unknown[] | null;
  cruises?: unknown[] | null;
  insurances?: unknown[] | null;
  car_rentals?: unknown[] | null;
  bus_segments?: unknown[] | null;
  itinerary_days?: unknown[] | null;
}): boolean {
  const dest = String(validated.destination || "").trim();
  return (
    Boolean(dest && dest !== "Destino a definir") ||
    Boolean(validated.gross_price_cents && validated.gross_price_cents > 0) ||
    Boolean(Array.isArray(validated.flights) && validated.flights.length > 0) ||
    Boolean(Array.isArray(validated.hotels) && validated.hotels.length > 0) ||
    Boolean(Array.isArray(validated.transfers) && validated.transfers.length > 0) ||
    Boolean(Array.isArray(validated.tours) && validated.tours.length > 0) ||
    Boolean(Array.isArray(validated.tickets) && validated.tickets.length > 0) ||
    Boolean(Array.isArray(validated.cruises) && validated.cruises.length > 0) ||
    Boolean(Array.isArray(validated.insurances) && validated.insurances.length > 0) ||
    Boolean(Array.isArray(validated.car_rentals) && validated.car_rentals.length > 0) ||
    Boolean(Array.isArray(validated.bus_segments) && validated.bus_segments.length > 0) ||
    Boolean(Array.isArray(validated.itinerary_days) && validated.itinerary_days.length > 0)
  );
}

// ─── CONTRATOS DE DADOS DE COTAÇÃO DE OPERADORA B2B ─────────────────────────

export const OperatorFlightItemSchema = z.object({
  leg: ocrNullishString(),
  type: z.preprocess((val) => {
    if (typeof val !== "string") return undefined;
    const low = val.trim().toLowerCase();
    if (low === "outbound" || low === "ida") return "outbound";
    if (low === "return" || low === "volta") return "return";
    if (low === "round_trip" || low === "ida_e_volta") return "round_trip";
    return undefined;
  }, z.enum(["outbound", "return", "round_trip"]).optional()),
  airline: ocrNullishString(),
  airline_name: ocrNullishString(),
  flight_number: ocrNullishString(),
  locator: ocrNullishString(),
  gds_locator: ocrNullishString(),
  airline_locator: ocrNullishString(),
  origin_iata: ocrNullishString(),
  origin_city: ocrNullishString(),
  destination_iata: ocrNullishString(),
  destination_city: ocrNullishString(),
  departure_time: ocrNullishString(),
  arrival_time: ocrNullishString(),
  date: ocrNullishString(),
  departure_date: ocrNullishString(),
  arrival_date: ocrNullishString(),
  baggage: ocrNullishString(),
  baggage_included: ocrNullishString(),
  connections_count: ocrNullishInt(),
  stops_count: ocrNullishInt(),
  cabin_class: ocrNullishString(),
  duration: ocrNullishString(),
  total_duration: ocrNullishString(),
  connection_wait: ocrNullishString(),
  layover_duration: ocrNullishString(),
  connection_airports: ocrNullishStringArray(),
  connection_details: z
    .array(
      z.object({
        iata: ocrNullishString().transform((v) => v || ""),
        city: ocrNullishString(),
        layover_duration: ocrNullishString(),
        notes: ocrNullishString(),
      }),
    )
    .optional()
    .nullable()
    .transform((arr) => (Array.isArray(arr) ? arr.filter((item) => Boolean(item.iata)) : undefined)),
  legs: z
    .array(
      z.object({
        from_iata: ocrNullishString(),
        from_city: ocrNullishString(),
        departure_date: ocrNullishString(),
        departure_time: ocrNullishString(),
        to_iata: ocrNullishString(),
        to_city: ocrNullishString(),
        arrival_date: ocrNullishString(),
        arrival_time: ocrNullishString(),
        duration_text: ocrNullishString(),
        airline: ocrNullishString(),
        operating_airline: ocrNullishString(),
        flight_number: ocrNullishString(),
        cabin_class: ocrNullishString(),
        aircraft: ocrNullishString(),
        terminal_from: ocrNullishString(),
        terminal_to: ocrNullishString(),
        baggage_rules: ocrNullishString(),
        layover_duration_after: ocrNullishString(),
        layover_notes: ocrNullishString(),
      }),
    )
    .optional()
    .nullable()
    .transform((arr) => (Array.isArray(arr) ? arr : undefined)),
});

export const OperatorHotelItemSchema = z.object({
  hotel_name: ocrNullishString().transform((v) => v || "Hotel a definir"),
  city: ocrNullishString(),
  room_category: ocrNullishString(),
  meal_plan: ocrNullishString(),
  board_basis: ocrNullishString(),
  checkin_date: ocrNullishString(),
  checkout_date: ocrNullishString(),
  nights_count: ocrNullishNumber().nullable(),
  stars: ocrNullishNumber().nullable(),
  address: ocrNullishString(),
  price_cents: ocrNullishNumber().nullable(),
});

export const OperatorTransferItemSchema = z.object({
  id: ocrNullishString(),
  name: ocrNullishString(),
  title: ocrNullishString(),
  kind: ocrNullishString(),
  type: ocrNullishString(),
  route_name: ocrNullishString(),
  route: ocrNullishString(),
  vehicle: ocrNullishString(),
  vehicle_type: ocrNullishString(),
  is_private: ocrNullishBoolean(),
  date: ocrNullishString(),
  included: ocrNullishBoolean(),
  price_cents: ocrNullishNumber().transform((v) => v ?? 0),
  supplier: ocrNullishString(),
  emergency_phone: ocrNullishString(),
  duration: ocrNullishString(),
  exclusions: ocrNullishString(),
  driver_language: ocrNullishString(),
  meeting_point: ocrNullishString(),
  luggage_notes: ocrNullishString(),
  notes: ocrNullishString(),
});

export const OperatorTicketItemSchema = z.object({
  id: ocrNullishString(),
  title: ocrNullishString().transform((v) => v || "Ingresso"),
  venue: ocrNullishString(),
  ticket_type: ocrNullishString(),
  date: ocrNullishString(),
  valid_until: ocrNullishString(),
  quantity: ocrNullishInt().nullable(),
  included: ocrNullishBoolean().transform((v) => v ?? true),
  price_cents: ocrNullishNumber().transform((v) => v ?? 0),
  description: ocrNullishString(),
  notes: ocrNullishString(),
});

export const OperatorInsuranceItemSchema = z.object({
  id: ocrNullishString(),
  provider: ocrNullishString().transform((v) => v || "Seguradora"),
  plan_name: ocrNullishString().transform((v) => v || "Seguro Viagem"),
  coverage_medical: ocrNullishString(),
  coverage_baggage: ocrNullishString(),
  start_date: ocrNullishString(),
  end_date: ocrNullishString(),
  travelers_count: ocrNullishInt().nullable(),
  included: ocrNullishBoolean().transform((v) => v ?? true),
  price_cents: ocrNullishNumber().transform((v) => v ?? 0),
  policy_number: ocrNullishString(),
  notes: ocrNullishString(),
});

export const OperatorCarRentalItemSchema = z.object({
  id: ocrNullishString(),
  company: ocrNullishString().transform((v) => v || "Locadora"),
  category: ocrNullishString().transform((v) => v || "Categoria a definir"),
  vehicle_model: ocrNullishString(),
  pickup_location: ocrNullishString(),
  dropoff_location: ocrNullishString(),
  pickup_date: ocrNullishString(),
  dropoff_date: ocrNullishString(),
  pickup_time: ocrNullishString(),
  dropoff_time: ocrNullishString(),
  protection_included: ocrNullishString(),
  included: ocrNullishBoolean().transform((v) => v ?? true),
  price_cents: ocrNullishNumber().transform((v) => v ?? 0),
  notes: ocrNullishString(),
});

export const OperatorBusSegmentItemSchema = z.object({
  id: ocrNullishString(),
  company: ocrNullishString().transform((v) => v || "Viação"),
  seat_class: ocrNullishString(),
  origin: ocrNullishString().transform((v) => v || ""),
  destination: ocrNullishString().transform((v) => v || ""),
  departure_date: ocrNullishString(),
  departure_time: ocrNullishString(),
  arrival_date: ocrNullishString(),
  arrival_time: ocrNullishString(),
  boarding_point: ocrNullishString(),
  dropoff_point: ocrNullishString(),
  included: ocrNullishBoolean().transform((v) => v ?? true),
  price_cents: ocrNullishNumber().transform((v) => v ?? 0),
  notes: ocrNullishString(),
});

export const OperatorCruiseItemSchema = z.object({
  id: ocrNullishString(),
  ship_name: ocrNullishString().transform((v) => v || "Cruzeiro"),
  company: ocrNullishString(),
  cabin_category: ocrNullishString(),
  departure_port: ocrNullishString(),
  arrival_port: ocrNullishString(),
  departure_date: ocrNullishString(),
  return_date: ocrNullishString(),
  duration_nights: ocrNullishInt().nullable(),
  board_basis: ocrNullishString(),
  route_summary: ocrNullishString(),
  price_cents: ocrNullishNumber().transform((v) => v ?? 0),
  notes: ocrNullishString(),
});

export const OperatorTourItemSchema = z.object({
  id: ocrNullishString(),
  title: ocrNullishString().transform((v) => v || "Passeio"),
  description: ocrNullishString().transform((v) => v ?? ""),
  date: ocrNullishString(),
  duration: ocrNullishString(),
  included: ocrNullishBoolean().transform((v) => v ?? true),
  is_included: ocrNullishBoolean().transform((v) => v ?? true),
  price_cents: ocrNullishNumber().transform((v) => v ?? 0),
  notes: ocrNullishString(),
});

export const OperatorItineraryDaySchema = z.object({
  day_number: ocrNullishInt().transform((v) => Math.max(1, v ?? 1)),
  date: ocrNullishString(),
  city: ocrNullishString(),
  title: ocrNullishString().transform((v) => v || "Dia do Roteiro"),
  description: ocrNullishString().transform((v) => v ?? ""),
  hotel_name: ocrNullishString(),
  overnight_city: ocrNullishString(),
  included_meals: ocrNullishStringArray().nullable(),
  transfers: ocrNullishStringArray().nullable(),
  activities: ocrNullishStringArray().nullable(),
});

export const OperatorQuoteExtractionResultSchema = z.object({
  client_name: ocrNullishString(),
  client_phone: ocrNullishString(),
  client_email: ocrNullishString(),
  client_document: ocrNullishString(),
  operator_name: ocrNullishString(),
  quote_reference_number: ocrNullishString(),
  agency_name: ocrNullishString(),
  consultant_name: ocrNullishString(),
  origin: ocrNullishString(),
  destination: ocrNullishString().transform((v) => v || "Destino a definir"),
  travel_start: ocrNullishString(),
  travel_end: ocrNullishString(),
  adults_count: ocrNullishInt().nullable(),
  children_count: ocrNullishInt().nullable(),
  infants_count: ocrNullishInt().nullable(),
  children_ages: ocrNullishIntArray().nullable(),
  passengers: z.array(z.record(z.string(), z.any())).optional().nullable(),
  contractors: z.array(z.record(z.string(), z.any())).optional().nullable(),
  flights: z.array(OperatorFlightItemSchema).optional().nullable(),
  hotels: z.array(OperatorHotelItemSchema).optional().nullable(),
  transfers: z.array(z.union([z.string(), OperatorTransferItemSchema])).optional().nullable(),
  bus_segments: z.array(OperatorBusSegmentItemSchema).optional().nullable(),
  cruises: z.array(OperatorCruiseItemSchema).optional().nullable(),
  tours: z.array(z.union([z.string(), OperatorTourItemSchema])).optional().nullable(),
  tickets: z.array(OperatorTicketItemSchema).optional().nullable(),
  insurances: z.array(OperatorInsuranceItemSchema).optional().nullable(),
  car_rentals: z.array(OperatorCarRentalItemSchema).optional().nullable(),
  inclusions: ocrNullishStringArray().nullable(),
  exclusions: ocrNullishStringArray().nullable(),
  taxes_cents: ocrNullishInt().nullable(),
  fees_cents: ocrNullishInt().nullable(),
  products_subtotal_cents: ocrNullishInt().nullable(),
  gross_price_cents: ocrNullishInt().nullable(),
  operator_net_cents: ocrNullishInt().nullable(),
  suggested_commission_cents: ocrNullishInt().nullable(),
  exchange_rate: ocrNullishNumber().nullable(),
  exchange_rate_date: ocrNullishString(),
  payment_options: z
    .array(
      z.object({
        method: ocrNullishString().transform((v) => v || "Pagamento"),
        max_installments: ocrNullishInt().nullable(),
        min_installment_cents: ocrNullishInt().nullable(),
        has_interest: ocrNullishBoolean().nullable(),
        notes: ocrNullishString(),
      }),
    )
    .optional()
    .nullable(),
  max_installments: ocrNullishInt().nullable(),
  installment_cents: ocrNullishInt().nullable(),
  has_downpayment: ocrNullishBoolean().nullable(),
  downpayment_pct: ocrNullishNumber().nullable(),
  downpayment_cents: ocrNullishInt().nullable(),
  first_installment_due: ocrNullishString(),
  pix_discount_pct: ocrNullishNumber().nullable(),
  card_installments: ocrNullishInt().nullable(),
  boleto_installments: ocrNullishInt().nullable(),
  currency: ocrNullishString(),
  cancellation_rules: ocrNullishString(),
  hotel_policies: ocrNullishString(),
  air_policies: ocrNullishString(),
  transfer_tour_policies: ocrNullishString(),
  car_rental_policies: ocrNullishString(),
  general_policies: ocrNullishString(),
  minor_travel_policy: ocrNullishString(),
  local_hotel_fees: ocrNullishString(),
  online_checkin_url: ocrNullishString(),
  booking_emission_deadline: ocrNullishString(),
  agency_penalty_pct: ocrNullishNumber().nullable(),
  penalty_tiers: z
    .array(
      z.object({
        label: ocrNullishString().transform((v) => v || "Regra de multa"),
        scope: ocrNullishString(),
        starts_at: ocrNullishString(),
        ends_at: ocrNullishString(),
        penalty_type: z.preprocess((val) => {
          if (typeof val !== "string") return "fixed";
          const low = val.trim().toLowerCase();
          if (low === "free" || low === "gratis" || low === "gratuito") return "free";
          if (low === "percent" || low === "percentual" || low === "percentage") return "percent";
          if (low === "full" || low === "total" || low === "non_refundable") return "full";
          return "fixed";
        }, z.enum(["free", "fixed", "percent", "full"])),
        penalty_cents: ocrNullishNumber().nullable(),
        penalty_pct: ocrNullishNumber().nullable(),
        description: ocrNullishString(),
      }),
    )
    .optional()
    .nullable(),
  faq_items: z
    .array(
      z.object({
        question: ocrNullishString().transform((v) => v || ""),
        answer: ocrNullishString().transform((v) => v || ""),
      }),
    )
    .optional()
    .nullable()
    .transform((arr) => (Array.isArray(arr) ? arr.filter((i) => i.question && i.answer) : arr)),
  notes: ocrNullishString(),
  raw_itinerary_lines: ocrNullishStringArray().nullable(),
  itinerary_days: z.array(OperatorItineraryDaySchema).optional().nullable(),
  confidence_by_field: ocrNullishNumberRecord().nullable(),
  review_flags: ocrNullishStringArray().nullable(),
});

export type OperatorQuoteExtractionResult = z.infer<typeof OperatorQuoteExtractionResultSchema>;

// ─── 1. EXTRAÇÃO DE COTAÇÃO DE OPERADORA (LOTE MULTI-DOCUMENTO: PDF / IMAGEM / TEXTO) ─

const OcrBatchFileItemSchema = z.object({
  fileBase64: z.string().max(15_000_000, "Arquivo excede o limite de 11 MB.").optional(),
  fileMime: z.string().max(120).optional(),
  fileName: z.string().max(255).optional(),
  rawText: z.string().max(200_000).optional(),
});

export const ProcessOperatorQuoteInputSchema = z.object({
  fileBase64: z.string().max(15_000_000, "Arquivo excede o limite de 11 MB.").optional(),
  fileMime: z.string().max(120).optional(),
  fileName: z.string().max(255).optional(),
  rawText: z.string().max(200_000).optional(),
  files: z.array(OcrBatchFileItemSchema).max(12).optional(),
  storeId: z.string().optional(),
});

export const processOperatorQuoteOcr = createServerFn({ method: "POST" })
  .validator(ProcessOperatorQuoteInputSchema)
  .handler(async ({ data }): Promise<{
    success: boolean;
    data: OperatorQuoteExtractionResult;
    usedAi: boolean;
    source: "llm_text" | "llm_multimodal" | "deterministic_fallback";
    warning?: string | null;
  }> => {
    const { getServerIdentity, assertStoreAccess } = await import("@/lib/server-access");
    const { STAFF_ROLES } = await import("@/lib/identity-core");
    const { requireStoreModuleAccess } = await import("@/lib/auth-guards.server");
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para processar OCR de cotações.");
    }
    const effectiveStoreIdForGate = data.storeId || identity.store_id;
    if (data.storeId) {
      (assertStoreAccess as any)(identity, STAFF_ROLES, data.storeId);
    }
    if (effectiveStoreIdForGate) {
      await requireStoreModuleAccess("module_tourism_studio", effectiveStoreIdForGate, { identity });
    }
    const systemPrompt = `Você é o Agente Especialista de OCR e Cotações B2B de Turismo da Waesy.
Sua missão é ler documentos, PDFs, vouchers ou prints de sistemas de operadoras de viagem (ex: CVC Corp, Orinter, Trend, Visual Turismo, E-HTL, Azul Viagens, RexturAdvance, Decolar B2B) e extrair os dados estruturados da cotação.

DIRETRIZES FUNDAMENTAIS (ZERO ALUCINAÇÃO):
1. Identifique o passageiro titular / cliente se constar no documento (client_name, client_phone, client_email, client_document).
2. Identifique a operadora emitente (ex: 'Orinter', 'Trend Viagens', 'CVC', 'Visual Turismo', 'FRT', 'Incomum', 'Azul Viagens').
3. Identifique a Origem (origin: cidade e/ou aeroporto IATA, ex: 'Chapecó (XAP)', 'Curitiba (CWB)', 'São Paulo (GRU)').
4. Identifique o Destino principal (destination: apenas o nome do destino/cidade/região, ex: 'Maceió', 'Cancún', 'Gramado'). NUNCA inclua frases ou observações longas no destino.
5. Extraia as datas exatas no formato YYYY-MM-DD:
   - travel_start: Data de início/embarque/check-in
   - travel_end: Data de retorno/desembarque/check-out
6. Extraia a composição de passageiros:
   - adults_count: Quantidade de adultos
   - children_count: Quantidade de crianças
   - children_ages: Array de números com as idades das crianças (ex: [4, 8])
7. Extraia os voos com precisão TOTAL (NUNCA omita conexões, mesmo em viagens com 2, 3, 4 ou mais paradas):
   - Agrupe todas as pernas da IDA em 1 objeto ("leg": "ida", "type": "outbound", origin_iata = primeiro aeroporto, destination_iata = destino final, departure_date/departure_time da 1ª perna, arrival_date/arrival_time da última perna) e todas as pernas da VOLTA em 1 objeto ("leg": "volta", "type": "return").
   - SEMPRE preencha "legs" com TODAS as pernas individuais na ordem exata (ex: XAP->GRU, GRU->LIM, LIM->PTY, PTY->MCO), incluindo "from_iata", "from_city", "departure_date" (YYYY-MM-DD), "departure_time", "to_iata", "to_city", "arrival_date" (YYYY-MM-DD), "arrival_time", "duration_text", "airline", "operating_airline", "flight_number", "cabin_class", "aircraft", "terminal_from", "terminal_to", "baggage_rules" e "layover_duration_after".
   - Paradas / Conexões REAIS: "stops_count" e "connections_count" DEVEM ser exatamente iguais a (legs.length - 1) — se houver 3, 4 ou 5 paradas, informe 3, 4 ou 5 (nunca trunque em 2). Preencha "connection_airports" com TODOS os IATAs intermediários na ordem e "connection_details" com cidade e tempo de espera de cada conexão.
   - Localizadores e Bagagem: extraia "locator"/"airline_locator"/"gds_locator" se constar, e bagagem inclusa real (ex: "Apenas mochila", "1x Mala de mão 10kg", "1x Despachada 23kg"). NUNCA marque uma conexão de ida (ex: XAP->GRU e GRU->SSA na mesma data) como "volta".
8. Extraia TODOS os hotéis/resorts listados (mesmo que haja 2 ou 3 hospedagens na mesma viagem, cada uma com suas datas exatas de check-in/check-out, cidade, ENDEREÇO COMPLETO em "address", categoria do quarto em "room_category", regime em "meal_plan", "nights_count", "stars" e "price_cents").
9. Extraia TODOS os traslados/serviços terrestres em "transfers" preservando 100% das observações (inclusive blocos longos de páginas seguintes):
   - "name": nome completo descritivo do traslado/serviço.
   - "kind": "arrival" | "departure" | "round_trip" | "intercity" | "service".
   - "vehicle_type": tipo real do veículo ("Transfer Regular", "Veículo 4x4", "Van Executiva", etc.). Se o documento não especificar privativo, use "Transfer Regular" e "is_private": false.
   - "supplier": fornecedor/receptivo local (ex: "Otium International"), "emergency_phone": WhatsApp/telefone de emergência (ex: "+1 809 696-9397"), "duration": duração estimada (ex: "Aproximadamente 01 hora cada trecho"), "driver_language": idioma (ex: "espanhol"), "luggage_notes": franquia de malas no transfer, "meeting_point": instruções de encontro ao chegar no aeroporto, "exclusions": o que não inclui (ex: "Não inclui manejo de malas e gorjeta ao motorista"), e "notes": TODAS as observações completas e avisos importantes do transfer sem resumir nem cortar.
10. SEPARE CORRETAMENTE CADA TIPO DE SERVIÇO (NUNCA MISTURE):
   - "tours": SOMENTE passeios, excursões guiadas e experiências (title, date, start_time, pickup_time, end_time, duration, location, address, meeting_point, supplier, contact_name, contact_phone, confirmation_code, full_itinerary, included, what_to_bring, price_cents, notes).
   - "tickets": SOMENTE ingressos de parques, museus, shows e atrações (title, venue, ticket_type, date, quantity, included, price_cents, notes).
   - "insurances": SOMENTE seguros viagem (provider, plan_name, coverage_medical, coverage_baggage, start_date, end_date, travelers_count, included, price_cents, policy_number, notes).
   - "car_rentals": SOMENTE locação de carros (company, category, vehicle_model, pickup_location, dropoff_location, pickup_date, dropoff_date, protection_included, price_cents, notes).
   - "bus_segments": SOMENTE transporte rodoviário/ônibus (company, seat_class, origin, destination, departure_date, departure_time, arrival_date, arrival_time, boarding_point, price_cents, notes).
   - "cruises": SOMENTE cruzeiros marítimos (ship_name, company, cabin_category, departure_port, arrival_port, departure_date, return_date, duration_nights, board_basis, route_summary, price_cents, notes).
11. Se o documento contiver roteiro dia a dia ou circuito multi-cidades ("Dia 1...", "Dia 2...", etc.), extraia TANTO as linhas em "raw_itinerary_lines" QUANTO o array estruturado "itinerary_days".
11.1. INCLUSÕES E EXCLUSÕES (OBRIGATÓRIO): SEMPRE preencha "inclusions" (tudo o que está efetivamente incluso no orçamento: aéreo, bagagem se houver, hospedagem + regime alimentar, traslados, seguro viagem, passeios, taxas) E "exclusions" (tudo o que o documento declara não incluso ou ausente: bagagem despachada quando a tarifa for sem bagagem, seguro viagem quando ausente, taxas locais/resort fee, gorjetas, manejo de malas, despesas pessoais, passeios opcionais).
12. Extraia a composição financeira completa (todos valores em centavos inteiros: R$ 243,06 -> 24306; R$ 33.565,86 -> 3356586):
   - products_subtotal_cents (Tarifa), taxes_cents (Taxas), fees_cents (Impostos), gross_price_cents (Total com taxas e impostos),
   - exchange_rate (câmbio numérico, ex: 5.82) e exchange_rate_date (YYYY-MM-DD),
   - agency_name e consultant_name (consultor/vendedor da agência, se constar),
   - operator_net_cents, suggested_commission_cents,
   - card_installments (SOMENTE parcelas no cartão de crédito, ex: 15), boleto_installments (SOMENTE se boleto constar explicitamente), max_installments, has_downpayment, downpayment_pct, downpayment_cents, first_installment_due, pix_discount_pct,
   - payment_options: lista detalhada por forma de pagamento (ex: [{ method: "Cartão de Crédito", max_installments: 15, min_installment_cents: 8000, has_interest: false, notes: "Em até 15 parcelas sem juros" }, ...]).
13. Extraia POLÍTICAS ISOLADAS POR FORNECEDOR E PRAZOS DE MULTA (CRÍTICO):
   - "hotel_policies": check-in/out, early check-in/late check-out com valores, alteração de nomes, tarifa não reembolsável, política de crianças no hotel e cancelamento por alta/baixa temporada.
   - "air_policies": traduza tokens GDS como CHANGE_PDE_TRUE_BRL_400_0 ("Alteração R$ 400,00") e REFUND_PDE_TRUE_PERCENT_90 ("Retenção de 90%"), regra 24h ANAC, bagagem real (ex: "SEM BAGAGEM"), churning e fake names.
   - "transfer_tour_policies": tempo de espera no aeroporto, pick-up OUT antes do voo, limite de malas (ex: 1x 23kg + 1 mão), política CHD e cadeirinha, placa de identificação e plantão no destino.
   - "car_rental_policies": se houver locação de carro, CNH física vs digital, PID, cartão físico, 72h cancelamento gratuito.
   - "minor_travel_policy": regras do ECA Art. 82 para crianças e adolescentes (autorização judicial/firma reconhecida).
   - "local_hotel_fees": menção a Resort Fee, Taxa de Turismo ou Taxas Municipais pagas no balcão.
   - "online_checkin_url": URL de check-in online do hotel, se houver.
   - "booking_emission_deadline": prazo limite de reserva/emissão em ISO (ex: "2026-11-08T13:36:00").
   - "penalty_tiers[]": marcos exatos de prazo com data/hora ISO e valor em centavos ou % (ex: "A partir de 15/06/2027 às 21:00:00 será cobrado BRL 776,10" -> starts_at: "2027-06-15T21:00:00", penalty_type: "fixed", penalty_cents: 77610, scope: "hotel").

Retorne ESTRITAMENTE um JSON compatível com o schema OperatorQuoteExtractionResult:
{
  "client_name": "Simone Costa",
  "client_phone": "499988456758",
  "operator_name": "FRT",
  "quote_reference_number": "642225",
  "destination": "Maceió - AL",
  "travel_start": "2027-01-09",
  "travel_end": "2027-01-14",
  "adults_count": 2,
  "children_count": 0,
  "infants_count": 0,
  "flights": [
    {
      "leg": "ida",
      "type": "outbound",
      "airline": "LATAM",
      "flight_number": "LA3412",
      "origin_iata": "XAP",
      "origin_city": "Chapecó",
      "destination_iata": "MCZ",
      "destination_city": "Maceió",
      "departure_time": "09:40",
      "arrival_time": "16:20",
      "date": "2027-01-09",
      "baggage": "1x Mala de mão 10kg + 1x Despachada 23kg",
      "connections_count": 1,
      "stops_count": 1,
      "total_duration": "6h 40m",
      "connection_wait": "1h 50m",
      "connection_airports": ["GRU"],
      "connection_details": [{ "iata": "GRU", "city": "São Paulo", "layover_duration": "1h 50m" }],
      "legs": [
        {
          "from_iata": "XAP",
          "from_city": "Chapecó",
          "departure_date": "2027-01-09",
          "departure_time": "09:40",
          "to_iata": "GRU",
          "to_city": "São Paulo",
          "arrival_date": "2027-01-09",
          "arrival_time": "11:10",
          "duration_text": "1h 30m",
          "airline": "LATAM",
          "flight_number": "LA3412",
          "cabin_class": "Econômica",
          "terminal_to": "2",
          "layover_duration_after": "1h 50m"
        },
        {
          "from_iata": "GRU",
          "from_city": "São Paulo",
          "departure_date": "2027-01-09",
          "departure_time": "13:00",
          "to_iata": "MCZ",
          "to_city": "Maceió",
          "arrival_date": "2027-01-09",
          "arrival_time": "16:20",
          "duration_text": "3h 20m",
          "airline": "LATAM",
          "flight_number": "LA3890",
          "cabin_class": "Econômica",
          "terminal_from": "2"
        }
      ]
    }
  ],
  "hotels": [
    {
      "hotel_name": "Jatiúca Hotel & Resort",
      "city": "Maceió",
      "room_category": "Superior Jardim",
      "meal_plan": "Meia Pensão (Café + Jantar)",
      "checkin_date": "2027-01-09",
      "checkout_date": "2027-01-14",
      "nights_count": 5,
      "stars": 5,
      "price_cents": 450000
    }
  ],
  "transfers": [
    {
      "name": "Traslado Aeroporto / Hotel / Aeroporto Regular",
      "kind": "round_trip",
      "vehicle_type": "Transfer Regular",
      "is_private": false,
      "price_cents": 24306
    }
  ],
  "tours": [
    {
      "title": "City Tour em Maceió",
      "date": "2027-01-10",
      "included": true,
      "price_cents": 15000
    }
  ],
  "inclusions": ["Passagem aérea ida e volta", "5 noites de hospedagem com Meia Pensão", "Traslados in/out"],
  "exclusions": ["Despesas pessoais", "Passeios opcionais não listados"],
  "products_subtotal_cents": 840000,
  "taxes_cents": 50000,
  "gross_price_cents": 890000,
  "operator_net_cents": 780000,
  "suggested_commission_cents": 110000,
  "max_installments": 10,
  "installment_cents": 89000,
  "currency": "BRL",
  "cancellation_rules": "Resumo das regras de cancelamento e prazos",
  "hotel_policies": "Políticas específicas do hotel (check-in/out, crianças, não reembolsável)",
  "air_policies": "Regras tarifárias aéreas (24h ANAC, alteração, reembolso, no-show, bagagem)",
  "transfer_tour_policies": "Regras de traslados e passeios (inclusos, horários, bagagem)",
  "general_policies": "Condições gerais da operadora",
  "agency_penalty_pct": 30,
  "penalty_tiers": [
    { "label": "Gratuito até 30 dias antes", "scope": "hotel", "ends_at": "2027-01-17T20:59:59", "penalty_type": "free" },
    { "label": "Multa fixa após 17/01/2027", "scope": "hotel", "starts_at": "2027-01-17T21:00:00", "penalty_type": "fixed", "penalty_cents": 124950 }
  ],
  "faq_items": [
    { "question": "O que acontece se eu cancelar após a emissão?", "answer": "Incide multa de 30% da agência + multas dos fornecedores conforme política tarifária." }
  ]
}`;

    const batchInputs: HybridDocumentInput[] = [];
    if (Array.isArray(data.files) && data.files.length > 0) {
      for (const f of data.files) {
        if (f.fileBase64 || f.rawText?.trim()) {
          batchInputs.push({
            base64: f.fileBase64,
            mimeType: f.fileMime,
            fileName: f.fileName,
            rawText: f.rawText,
          });
        }
      }
    }
    if (batchInputs.length === 0 && (data.fileBase64 || data.rawText?.trim())) {
      batchInputs.push({
        base64: data.fileBase64,
        mimeType: data.fileMime,
        fileName: data.fileName,
        rawText: data.rawText,
      });
    } else if (data.rawText?.trim() && Array.isArray(data.files) && data.files.length > 0) {
      batchInputs.push({ rawText: data.rawText.trim(), fileName: "texto_colado.txt" });
    }

    if (batchInputs.length === 0) {
      throw new Error("Envie ao menos 1 arquivo (PDF ou imagem) ou cole o texto da cotação.");
    }

    const preparedBatch = await prepareHybridDocumentBatch(batchInputs, {
      minCharsSinglePage: 40,
      maxFiles: 12,
      maxCombinedTextChars: 80_000,
    });

    const extractedMechanicalText = preparedBatch.combinedMechanicalText;
    const primaryVisionPayloads = preparedBatch.allOriginalVisualPayloads;
    const fallbackEmbeddedImages = preparedBatch.fallbackImagePages;
    const effectiveText = extractedMechanicalText;
    const deterministicBase =
      effectiveText.length >= 20 ? extractOperatorQuoteDeterministically(effectiveText) : {};

    const hasRawTextOnly = primaryVisionPayloads.length === 0 && Boolean(effectiveText);
    const hasFile = primaryVisionPayloads.length > 0;
    const fileLabel =
      preparedBatch.fileNames.length > 1
        ? `${preparedBatch.fileNames.length} documentos (${preparedBatch.fileNames.join(", ")})`
        : preparedBatch.fileNames[0] || data.fileName || "cotação";

    const multiDocDirective =
      preparedBatch.documents.length > 1
        ? "\nCONSOLIDAÇÃO MULTI-DOCUMENTO: Você recebeu múltiplos arquivos/páginas desta mesma cotação (ex: aéreo + hotel + traslado/passeio + condições). Unifique TODOS os serviços, voos, hotéis, traslados, passeios, políticas e valores em um único JSON consolidado sem perder itens de nenhum anexo."
        : "";

    let userPrompt = "";
    if (hasRawTextOnly) {
      userPrompt = `Analise o seguinte texto estruturado de cotação/orçamento da operadora (${fileLabel}) e extraia todos os dados no formato JSON:${multiDocDirective}\n\n${effectiveText.slice(0, 60_000)}`;
    } else {
      userPrompt = `Analise o(s) documento(s) anexo(s) de cotação/proposta da operadora (${fileLabel}) e extraia todos os dados estruturados no formato JSON.${multiDocDirective}${
        extractedMechanicalText
          ? `\n\nTexto auxiliar pré-extraído do(s) arquivo(s):\n${extractedMechanicalText.slice(0, 60_000)}`
          : ""
      }`;
    }

    let rawJson: any = null;
    let ocrSource: "llm_text" | "llm_multimodal" | "deterministic_fallback" = "deterministic_fallback";
    let ocrWarning: string | null = null;

    // Camada Híbrida 2: igual ao motor de Reservas — usa Groq fast_json somente quando todos os documentos
    // têm texto mecânico denso E o texto consolidado cabe com folga (<= 16KB). Lotes maiores ou imagens/scans
    // vão direto para Gemini Vision/contexto longo (Camada 3), evitando truncamento.
    const canRunFastText =
      (hasRawTextOnly || preparedBatch.allMechanicallyReadable) &&
      !preparedBatch.preferVisionDirectly;

    if (canRunFastText && effectiveText.length > 0) {
      try {
        const textPayloadPrompt = `Analise o seguinte texto estruturado da cotação/orçamento da operadora (${fileLabel}) e extraia todos os dados no formato JSON:${multiDocDirective}\n\n${effectiveText.slice(0, 30_000)}`;
        const textAiResponse = await executeUnifiedAiCall({
          preferredProvider: "groq",
          taskType: "fast_json",
          feature: "ocr_operator_quote_fast_text",
          storeId: data.storeId || identity.store_id || undefined,
          ownerId: identity.id || undefined,
          systemPrompt,
          userPrompt: textPayloadPrompt,
          responseFormat: "json_object",
          expectJson: true,
          temperature: 0.1,
        });

        const parsedTextJson =
          textAiResponse.parsedJson ??
          extractJsonFromAiText(textAiResponse.text || textAiResponse.content || "");
        if (parsedTextJson && typeof parsedTextJson === "object") {
          rawJson = sanitizeOcrPayloadDeep(parsedTextJson as Record<string, any>);
          ocrSource = "llm_text";
        }
      } catch (fastTextErr) {
        console.warn("[travel-operator-ocr] Extração rápida via texto Groq falhou, tentando multimodal:", fastTextErr);
      }
    }

    // Verifica se o JSON text-only ficou estruturalmente incompleto em relação ao documento (ex: PDF tabular sem voos ou sem total)
    const textLooksAviation = /\b(?:a[ée]reo|voo|iata|embarque|desembarque|\([A-Z]{3}\))\b/i.test(effectiveText);
    const textLooksPnr = /\b(?:localizador|pnr|record\s+locator|c[óo]d(?:igo)?(?:\s+de)?\s+reserva|airline\s+(?:ref|locator))\b/i.test(effectiveText);
    const textLooksHotel = /\b(?:hotel|resort|pousada|hospedagem|check-?in)\b/i.test(effectiveText);
    const textLooksTransfer = /\b(?:traslado|transfer|receptivo)\b/i.test(effectiveText);
    const textHasMoney = /\b(?:R\$|BRL|US\$|USD)\s*[\d.,]+/i.test(effectiveText);
    const rawGrossCents = Number(rawJson?.gross_price_cents || 0);
    const rawFlightsMissingLocator =
      textLooksPnr &&
      Array.isArray(rawJson?.flights) &&
      rawJson.flights.length > 0 &&
      rawJson.flights.some((fl: any) => !fl?.locator && !fl?.airline_locator && !fl?.gds_locator);
    const rawHotelsArePlaceholder =
      !Array.isArray(rawJson?.hotels) ||
      rawJson.hotels.length === 0 ||
      rawJson.hotels.every((h: any) =>
        !h?.hotel_name ||
        /^(?:n[ãa]o\s+especificad[oa]|n[ãa]o\s+informad[oa]|hotel\s+a\s+definir|a\s+definir)$/i.test(
          String(h.hotel_name).trim(),
        ),
      );
    const textResultIncomplete = Boolean(
      rawJson &&
        ((textLooksAviation && (!Array.isArray(rawJson.flights) || rawJson.flights.length === 0)) ||
          rawFlightsMissingLocator ||
          (textLooksHotel && rawHotelsArePlaceholder) ||
          (textLooksTransfer && (!Array.isArray(rawJson.transfers) || rawJson.transfers.length === 0)) ||
          !rawJson.origin ||
          !rawJson.travel_start ||
          !rawJson.travel_end ||
          (textHasMoney && rawGrossCents <= 0 && !rawJson.total && !rawJson.valor_total)),
    );

    // Tentativa Multimodal / Contexto Longo (Camada 3 Híbrida):
    // executa direto para imagens, scans ou lotes > 16KB, OU como reforço quando a Camada 2 veio incompleta.
    if ((!rawJson || textResultIncomplete) && (hasFile || effectiveText.length > 0)) {
      const effectiveStoreId = data.storeId || identity.store_id || undefined;
      const runVisionAttempt = async (visionImages: Array<{ mimeType: string; base64: string }>) => {
        const aiResponse = await executeUnifiedAiCall({
          preferredProvider: "gemini",
          taskType: visionImages.length > 0 ? "ocr" : "fast_json",
          feature: "ocr_operator_quote_multimodal",
          storeId: effectiveStoreId,
          ownerId: identity.id || undefined,
          systemPrompt,
          userPrompt,
          images: visionImages,
          responseFormat: "json_object",
          expectJson: true,
          temperature: 0.1,
        });

        const parsedVisionJson =
          aiResponse.parsedJson ??
          extractJsonFromAiText(aiResponse.text || aiResponse.content || "");
        if (parsedVisionJson && typeof parsedVisionJson === "object") {
          return sanitizeOcrPayloadDeep(parsedVisionJson as Record<string, any>);
        }
        return null;
      };

      try {
        const primaryBatch =
          preparedBatch.visionNeededPayloads.length > 0 && !textResultIncomplete
            ? preparedBatch.visionNeededPayloads
            : primaryVisionPayloads;
        let visionResult = await runVisionAttempt(primaryBatch).catch((primaryErr) => {
          console.warn("[travel-operator-ocr] Chamada IA multimodal no arquivo original falhou:", primaryErr);
          return null;
        });
        if (!visionResult && hasFile && fallbackEmbeddedImages.length > 0) {
          visionResult = await runVisionAttempt(fallbackEmbeddedImages).catch((imgErr) => {
            console.warn("[travel-operator-ocr] Fallback IA multimodal em JPEGs embutidos falhou:", imgErr);
            return null;
          });
        }
        if (visionResult) {
          rawJson = mergeHybridOcrPayloads(rawJson, visionResult);
          ocrSource = hasFile ? "llm_multimodal" : "llm_text";
        }
      } catch (aiErr) {
        console.warn("[travel-operator-ocr] Chamada IA multimodal falhou:", aiErr);
      }
    }

    // Tentativa 3: Se ambas as IAs falharam (offline/chaves indisponíveis), só aceita extrator determinístico se extrair dados REAIS
    if (!rawJson) {
      if (effectiveText && effectiveText.length >= 20) {
        const detKeys = Object.entries(deterministicBase || {}).filter(
          ([k, v]) =>
            k !== "currency" &&
            v !== undefined &&
            v !== null &&
            v !== "" &&
            v !== "Destino a definir" &&
            (!Array.isArray(v) || v.length > 0),
        );
        if (detKeys.length === 0) {
          throw new Error(
            "Os provedores de IA/OCR estão indisponíveis e não foi possível identificar dados estruturados (destino, voos, hotéis ou valores) neste arquivo.",
          );
        }
        rawJson = { ...deterministicBase };
        ocrSource = "deterministic_fallback";
        ocrWarning =
          "Provedor de IA indisponível no momento; extração feita via leitura determinística local do texto. Revise os campos.";
      } else {
        throw new Error("Não foi possível decodificar os dados do documento. Tente outro arquivo ou use o modo Colar Texto.");
      }
    } else if (deterministicBase && typeof deterministicBase === "object") {
      // Mesclagem defensiva: preenche campos omitidos ou arrays vazios retornados pela IA com a extração determinística
      for (const [k, v] of Object.entries(deterministicBase)) {
        const currentVal = rawJson[k];
        const isNumericPriceKey =
          k.endsWith("_cents") || k === "max_installments" || k === "adults_count";
        const isDateKey = k === "travel_start" || k === "travel_end";
        const isPlaceholderHotels =
          k === "hotels" &&
          Array.isArray(currentVal) &&
          currentVal.length > 0 &&
          currentVal.every((h: any) =>
            !h?.hotel_name ||
            /^(?:n[ãa]o\s+especificad[oa]|n[ãa]o\s+informad[oa]|hotel\s+a\s+definir|a\s+definir)$/i.test(
              String(h.hotel_name).trim(),
            ),
          );
        const isInvalidDate =
          isDateKey &&
          typeof currentVal === "string" &&
          !/^\d{4}-\d{2}-\d{2}/.test(currentVal.trim());
        const isPlaceholderDest =
          k === "destination" &&
          typeof currentVal === "string" &&
          /^(?:destino\s+a\s+definir|n[ãa]o\s+informad[oa]|a\s+definir)$/i.test(currentVal.trim());
        const isEmpty =
          currentVal === undefined ||
          currentVal === null ||
          currentVal === "" ||
          isPlaceholderDest ||
          isInvalidDate ||
          isPlaceholderHotels ||
          (isNumericPriceKey && typeof currentVal === "number" && currentVal <= 0) ||
          (Array.isArray(currentVal) && currentVal.length === 0);
        if (v !== undefined && v !== null && isEmpty) {
          rawJson[k] = v;
        }
      }
    }

    // Normalização defensiva pré-validação (Blindagem contra formatações mistas de IA)
    if (rawJson && typeof rawJson === "object") {
      const parseCents = (val: any, keyIsCents = false): number | undefined =>
        parseMoneyToCents(val, { keyIsCents });

      const extractPriceField = (keys: string[]): number | undefined => {
        for (const k of keys) {
          if (rawJson[k] !== undefined && rawJson[k] !== null) {
            const parsed = parseCents(rawJson[k], k.endsWith("_cents"));
            if (parsed !== undefined) return parsed;
          }
        }
        const containers = [rawJson.pricing, rawJson.financials, rawJson.valores, rawJson.financeiro, rawJson.totais];
        for (const c of containers) {
          if (c && typeof c === "object") {
            for (const k of keys) {
              if (c[k] !== undefined && c[k] !== null) {
                const parsed = parseCents(c[k], k.endsWith("_cents"));
                if (parsed !== undefined) return parsed;
              }
            }
          }
        }
        return undefined;
      };

      rawJson.gross_price_cents = extractPriceField([
        "gross_price_cents",
        "gross_price",
        "total_price_cents",
        "total_price",
        "total_cents",
        "total",
        "valor_total",
        "total_value_cents",
        "total_value",
        "price",
        "preco",
        "tarifa_total",
        "total_geral",
      ]);

      rawJson.operator_net_cents = extractPriceField([
        "operator_net_cents",
        "operator_net",
        "net_price_cents",
        "net_price",
        "valor_liquido",
        "net_cost_cents",
        "net_cost",
        "custo_operadora",
        "liquido",
      ]);

      rawJson.suggested_commission_cents = extractPriceField([
        "suggested_commission_cents",
        "commission_cents",
        "commission",
        "comissao",
        "over_cents",
        "over",
        "margem",
      ]);

      rawJson.client_name = rawJson.client_name || rawJson.client || rawJson.cliente || rawJson.passageiro || rawJson.titular || rawJson.passenger_name;
      rawJson.client_phone = rawJson.client_phone || rawJson.phone || rawJson.telefone || rawJson.whatsapp || rawJson.celular;
      rawJson.client_email = rawJson.client_email || rawJson.email;
      rawJson.client_document = rawJson.client_document || rawJson.cpf || rawJson.document || rawJson.documento || rawJson.passaporte;
      rawJson.operator_name = rawJson.operator_name || rawJson.operator || rawJson.operadora || rawJson.fornecedor;
      rawJson.origin =
        rawJson.origin ||
        rawJson.origem ||
        rawJson.cidade_origem ||
        rawJson.origin_city ||
        rawJson.origin_iata ||
        (Array.isArray(rawJson.flights) && rawJson.flights[0]
          ? rawJson.flights[0].origin_city || rawJson.flights[0].origin_iata
          : undefined);
      rawJson.destination = rawJson.destination || rawJson.cidade_destino || rawJson.destino;
      rawJson.travel_start = rawJson.travel_start || rawJson.start_date || rawJson.data_ida || rawJson.checkin;
      rawJson.travel_end = rawJson.travel_end || rawJson.end_date || rawJson.data_volta || rawJson.checkout;
      rawJson.adults_count = rawJson.adults_count || rawJson.adults || rawJson.adultos || rawJson.pax_adults;
      rawJson.children_count = rawJson.children_count ?? rawJson.children ?? rawJson.criancas ?? rawJson.pax_children;
      rawJson.children_ages = Array.isArray(rawJson.children_ages)
        ? rawJson.children_ages.map(Number).filter((n: any) => !isNaN(n))
        : (Array.isArray(rawJson.idades_criancas)
          ? rawJson.idades_criancas.map(Number).filter((n: any) => !isNaN(n))
          : undefined);
      rawJson.max_installments = rawJson.max_installments || rawJson.installments || rawJson.parcelas || rawJson.num_parcelas;
      rawJson.card_installments =
        rawJson.card_installments ||
        rawJson.parcelas_cartao ||
        (Array.isArray(rawJson.payment_options)
          ? rawJson.payment_options.find((o: any) => /cart[aã]o|credit/i.test(String(o?.method || "")))?.max_installments
          : undefined) ||
        rawJson.max_installments;
      rawJson.boleto_installments =
        rawJson.boleto_installments ||
        rawJson.parcelas_boleto ||
        (Array.isArray(rawJson.payment_options)
          ? rawJson.payment_options.find((o: any) => /boleto/i.test(String(o?.method || "")))?.max_installments
          : undefined);
      rawJson.fees_cents =
        parseCents(rawJson.fees_cents, true) ??
        parseCents(rawJson.impostos_cents, true) ??
        parseCents(rawJson.impostos || rawJson.fees, false);
      rawJson.exchange_rate =
        rawJson.exchange_rate !== undefined && rawJson.exchange_rate !== null
          ? Number(String(rawJson.exchange_rate).replace(",", "."))
          : undefined;
      rawJson.agency_name = rawJson.agency_name || rawJson.agencia || undefined;
      rawJson.consultant_name = rawJson.consultant_name || rawJson.consultor || rawJson.vendedor || undefined;
      rawJson.has_downpayment = typeof rawJson.has_downpayment === "boolean"
        ? rawJson.has_downpayment
        : (typeof rawJson.com_entrada === "boolean"
          ? rawJson.com_entrada
          : (rawJson.downpayment_pct || rawJson.entrada_pct || rawJson.downpayment_cents || rawJson.entrada_valor
            ? true
            : (rawJson.sem_entrada ? false : undefined)));
      rawJson.downpayment_pct = rawJson.downpayment_pct !== undefined
        ? Number(rawJson.downpayment_pct)
        : (rawJson.entrada_pct !== undefined ? Number(rawJson.entrada_pct) : undefined);
      rawJson.downpayment_cents = extractPriceField([
        "downpayment_cents",
        "downpayment",
        "entrada",
        "valor_entrada",
        "entrada_cents",
      ]);
      rawJson.first_installment_due = rawJson.first_installment_due || rawJson.vencimento_primeiro_boleto || rawJson.primeiro_vencimento || rawJson.primeiro_boleto;
      rawJson.pix_discount_pct = rawJson.pix_discount_pct !== undefined
        ? Number(rawJson.pix_discount_pct)
        : (rawJson.desconto_pix !== undefined ? Number(rawJson.desconto_pix) : undefined);

      if (Array.isArray(rawJson.hotels)) {
        rawJson.hotels = rawJson.hotels.map((h: any) => ({
          hotel_name: h.hotel_name || h.name || h.hotel || h.nome || "Hotel a definir",
          city: h.city || h.cidade,
          room_category: h.room_category || h.quarto || h.categoria || h.apartamento,
          meal_plan: h.meal_plan || h.regime || h.alimentacao || h.board_basis,
          checkin_date: h.checkin_date || h.checkin || h.entrada,
          checkout_date: h.checkout_date || h.checkout || h.saida,
          nights_count: h.nights_count ? Number(h.nights_count) : undefined,
          stars: h.stars ? Number(h.stars) : undefined,
          address: h.address || h.endereco,
          price_cents:
            parseCents(h.price_cents, true) ??
            parseCents(h.price || h.valor || h.preco || h.total, false),
        }));
      } else if (rawJson.hotel && typeof rawJson.hotel === "object") {
        rawJson.hotels = [{
          hotel_name: rawJson.hotel.hotel_name || rawJson.hotel.name || "Hotel a definir",
          city: rawJson.hotel.city,
          room_category: rawJson.hotel.room_category,
          meal_plan: rawJson.hotel.meal_plan,
          checkin_date: rawJson.hotel.checkin_date,
          checkout_date: rawJson.hotel.checkout_date,
          price_cents:
            parseCents(rawJson.hotel.price_cents, true) ??
            parseCents(rawJson.hotel.price || rawJson.hotel.valor, false),
        }];
      }

      if (Array.isArray(rawJson.flights)) {
        rawJson.flights = rawJson.flights.map((f: any) => ({
          leg: f.leg || f.trecho || (f.type === "return" ? "volta" : undefined),
          type: f.type || (f.leg === "volta" ? "return" : f.leg === "ida" ? "outbound" : undefined),
          airline: f.airline || f.airline_name || f.cia || f.companhia,
          airline_name: f.airline_name || f.airline || f.cia || f.companhia,
          flight_number: f.flight_number || f.numero_voo || f.flight || f.voo,
          origin_iata: f.origin_iata || f.origin || f.origem,
          origin_city: f.origin_city || f.cidade_origem,
          destination_iata: f.destination_iata || f.destination || f.destino,
          destination_city: f.destination_city || f.cidade_destino,
          departure_time: f.departure_time || f.horario_partida || f.saida || f.embarque,
          arrival_time: f.arrival_time || f.horario_chegada || f.chegada || f.pouso,
          date: f.date || f.departure_date || f.data,
          departure_date: f.departure_date || f.date || f.data,
          arrival_date: f.arrival_date || f.data_chegada,
          baggage: f.baggage || f.bagagem || f.baggage_included,
          baggage_included: f.baggage_included || f.baggage || f.bagagem,
          cabin_class: f.cabin_class || f.classe || f.cabin,
          connections_count: f.connections_count ?? f.stops_count ?? f.conexoes ?? f.stops,
          stops_count: f.stops_count ?? f.connections_count ?? f.conexoes ?? f.stops,
          duration: f.total_duration || f.duration || f.duracao_total || f.duracao,
          total_duration: f.total_duration || f.duration || f.duracao_total || f.duracao,
          connection_wait:
            f.connection_wait ||
            f.layover_duration ||
            f.tempo_conexao ||
            f.tempo_espera ||
            f.duracao_conexao ||
            f.layover,
          layover_duration:
            f.layover_duration ||
            f.connection_wait ||
            f.tempo_conexao ||
            f.tempo_espera ||
            f.duracao_conexao,
          connection_airports:
            f.connection_airports ||
            f.aeroportos_conexao ||
            f.conexoes_iata ||
            f.escalas,
          connection_details: f.connection_details || f.conexoes_detalhes,
          legs: Array.isArray(f.legs) ? f.legs : Array.isArray(f.pernas) ? f.pernas : undefined,
        }));
      } else if (rawJson.flight && typeof rawJson.flight === "object") {
        rawJson.flights = [{
          leg: rawJson.flight.leg,
          type: rawJson.flight.type,
          airline: rawJson.flight.airline || rawJson.flight.airline_name,
          airline_name: rawJson.flight.airline_name || rawJson.flight.airline,
          flight_number: rawJson.flight.flight_number,
          origin_iata: rawJson.flight.origin_iata || rawJson.flight.origin,
          destination_iata: rawJson.flight.destination_iata || rawJson.flight.destination,
          departure_time: rawJson.flight.departure_time,
          arrival_time: rawJson.flight.arrival_time,
          date: rawJson.flight.date || rawJson.flight.departure_date,
          departure_date: rawJson.flight.departure_date || rawJson.flight.date,
          connections_count: rawJson.flight.connections_count ?? rawJson.flight.stops_count,
          stops_count: rawJson.flight.stops_count ?? rawJson.flight.connections_count,
          duration: rawJson.flight.total_duration || rawJson.flight.duration,
          total_duration: rawJson.flight.total_duration || rawJson.flight.duration,
          connection_wait: rawJson.flight.connection_wait || rawJson.flight.layover_duration,
          layover_duration: rawJson.flight.layover_duration || rawJson.flight.connection_wait,
          connection_airports: rawJson.flight.connection_airports,
          connection_details: rawJson.flight.connection_details,
          legs: rawJson.flight.legs,
        }];
      }

      if (!rawJson.destination || rawJson.destination === "Destino a definir") {
        rawJson.destination = rawJson.hotels?.[0]?.city || rawJson.flights?.[0]?.destination_city || rawJson.destino || "Destino a definir";
      }

      rawJson.taxes_cents = extractPriceField(["taxes_cents", "impostos_taxas", "taxas", "taxes"]);
      rawJson.products_subtotal_cents = extractPriceField(["products_subtotal_cents", "produtos", "tarifa", "subtotal_cents"]);
      rawJson.infants_count = rawJson.infants_count ?? rawJson.infants ?? rawJson.bebes;

      rawJson = normalizeExtractedQuoteResult(rawJson);
      if (effectiveText && Array.isArray(rawJson?.flights) && rawJson.flights.length > 0) {
        const { backfillFlightLocatorsAndTickets } = await import("@/lib/tourism/aviation-locator-extractor");
        const resolved = backfillFlightLocatorsAndTickets({
          text: effectiveText,
          flights: rawJson.flights,
          passengers: [],
          generalLocator: rawJson.quote_reference_number,
        });
        rawJson.flights = resolved.flights;
      }

      // Gate unico de datas: volta nunca antes da ida; voos herdam datas do periodo e tratam voo noturno.
      const sanitizedRange = sanitizeTripRange(rawJson.travel_start, rawJson.travel_end);
      if (sanitizedRange.start) rawJson.travel_start = sanitizedRange.start;
      if (sanitizedRange.adjusted) rawJson.travel_end = sanitizedRange.end;
      if (Array.isArray(rawJson.flights) && rawJson.flights.length > 0) {
        const rec = reconcileFlightDates(rawJson.flights, sanitizedRange);
        rawJson.flights = rec.flights.map((fl: any) => ({
          ...fl,
          departure_date: fl.departure_date || undefined,
          arrival_date: fl.arrival_date || undefined,
          date: fl.date || fl.departure_date || undefined,
        }));
      }
    }

    const sanitizedForSchema = sanitizeOcrPayloadDeep(rawJson);
    let validated: OperatorQuoteExtractionResult;
    try {
      validated = OperatorQuoteExtractionResultSchema.parse(sanitizedForSchema);
    } catch (parseErr) {
      throw new Error(formatUserFacingOcrError(parseErr, "Não foi possível validar os campos extraídos da cotação."));
    }

    // Persistência no Banco Histórico Perpétuo de Preços (travel_price_observations)
    // Tabela imutável para identificação futura de temperatura, padrões tarifários e sazonalidade
    try {
      const { getServerClient } = await import("@/lib/supabase");
      const supabase = getServerClient();
      if (validated.gross_price_cents && validated.destination) {
        const routeFingerprint = `${(validated.operator_name || "operadora").toLowerCase()}:${validated.destination.toLowerCase().replace(/\s+/g, "-")}`;
        const travelStartDate = validated.travel_start || new Date().toISOString().slice(0, 10);
        const { error: obsError } = await supabase.from("travel_price_observations").insert({
          store_id: data.storeId || null,
          product_type: "package",
          route_fingerprint: routeFingerprint,
          travel_start_date: travelStartDate,
          travel_end_date: validated.travel_end || null,
          advance_days: 30,
          provider_code: (validated.operator_name || "operadora_b2b").toLowerCase(),
          fare_family: validated.cancellation_rules ? "flexivel" : "padrao",
          price_cents: validated.gross_price_cents,
          currency: validated.currency || "BRL",
          search_context_hash: `ocr:${Date.now()}:${validated.quote_reference_number || "quote"}`,
          availability_state: "available",
        });
        if (obsError) {
          console.warn("[processOperatorQuoteOcr] Falha ao gravar travel_price_observations:", obsError.message);
        }
      }
    } catch {
      // Falha de persistência analítica é tolerada defensivamente
    }

    if (!hasMeaningfulOperatorQuoteData(validated)) {
      throw new Error(
        "Não foi possível extrair destino, serviços (voos, hotéis, traslados, passeios, ingressos) ou valores reais deste documento. Verifique o arquivo enviado.",
      );
    }

    // Injeta multa oficial configurada pela agência em agency_contract_cancellation_policies quando não definida
    if ((validated.agency_penalty_pct === undefined || validated.agency_penalty_pct === null) && effectiveStoreIdForGate) {
      try {
        const { getServerClient } = await import("@/lib/supabase");
        const supabase = getServerClient();
        const { data: policyRows } = await supabase
          .from("agency_contract_cancellation_policies")
          .select("default_fine_pct, is_default")
          .eq("store_id", effectiveStoreIdForGate)
          .order("is_default", { ascending: false })
          .limit(3);
        const rows = Array.isArray(policyRows) ? policyRows : [];
        const def = rows.find((p: any) => Boolean(p?.is_default)) || rows[0];
        if (def && Number.isFinite(Number(def.default_fine_pct))) {
          validated.agency_penalty_pct = Number(def.default_fine_pct);
        }
      } catch {
        // Fallback silencioso caso tabela não esteja disponível no ambiente de teste
      }
    }

    return {
      success: true,
      data: validated,
      usedAi: ocrSource !== "deterministic_fallback",
      source: ocrSource,
      warning: ocrWarning,
    };
  });

// ─── CONTRATOS DE DADOS DE CARNÊS E BOLETOS BANCÁRIOS ───────────────────────

export const BoletoInstallmentItemSchema = z.object({
  installment_number: ocrNullishInt(),
  total_installments: ocrNullishInt(),
  due_date: ocrNullishString().transform((v) => v || ""),
  amount_cents: ocrNullishInt().transform((v) => Math.max(0, v ?? 0)),
  digitable_line: ocrNullishString(),
  barcode: ocrNullishString(),
  bank_name: ocrNullishString(),
  beneficiary_name: ocrNullishString(),
  beneficiary_document: ocrNullishString(),
  status: z.preprocess((val) => {
    if (typeof val !== "string") return undefined;
    const low = val.trim().toLowerCase();
    if (low === "pending" || low === "paid" || low === "overdue") return low;
    return undefined;
  }, z.enum(["pending", "paid", "overdue"]).optional()),
});

export const BoletoExtractionResultSchema = z.object({
  beneficiary_name: ocrNullishString(),
  beneficiary_document: ocrNullishString(),
  payer_name: ocrNullishString(),
  total_amount_cents: ocrNullishInt(),
  total_installments: ocrNullishInt(),
  currency: ocrNullishString(),
  installments: z
    .array(BoletoInstallmentItemSchema)
    .optional()
    .nullable()
    .transform((arr) =>
      Array.isArray(arr) ? arr.filter((i) => i.amount_cents > 0 && Boolean(i.due_date)) : undefined,
    ),
  raw_notes: ocrNullishString(),
});

export type BoletoExtractionResult = z.infer<typeof BoletoExtractionResultSchema>;

// ─── 2. EXTRAÇÃO EM LOTE DE CARNÊS / BOLETOS BANCÁRIOS ───────────────────────

export const ProcessBoletoInputSchema = z.object({
  fileBase64: z.string().max(15_000_000, "Arquivo excede o limite de 11 MB.").optional(),
  fileMime: z.string().max(120).optional(),
  fileName: z.string().max(255).optional(),
  rawText: z.string().max(200_000).optional(),
  files: z.array(OcrBatchFileItemSchema).max(12).optional(),
  storeId: z.string().optional(),
});

export const processBoletoOcr = createServerFn({ method: "POST" })
  .validator(ProcessBoletoInputSchema)
  .handler(async ({ data }): Promise<{ success: boolean; data: BoletoExtractionResult }> => {
    const { getServerIdentity, assertStoreAccess } = await import("@/lib/server-access");
    const { STAFF_ROLES } = await import("@/lib/identity-core");
    const identity = await getServerIdentity();
    if (!identity?.id) {
      throw new Error("Autenticação obrigatória para processar OCR de boletos.");
    }
    if (data.storeId) {
      (assertStoreAccess as any)(identity, STAFF_ROLES, data.storeId);
    }
    const systemPrompt = `Você é o Agente Especialista de OCR Financeiro e Conciliação Bancária da Waesy.
Sua missão é analisar arquivos PDF ou imagens de carnês de viagem, boletos bancários únicos ou múltiplos boletos parcelados (Santander, Itaú, Bradesco, Banco do Brasil, Sicoob, Sicredi, Safra, Koin, etc.) e extrair todas as parcelas estruturadas.

DIRETRIZES FUNDAMENTAIS:
1. Identifique o pagador (nome do cliente/viajante) e o beneficiário.
2. Identifique cada parcela individual contida no documento:
   - Número da parcela e total (ex: Parcela 01 de 10 -> installment_number: 1, total_installments: 10).
   - Data de vencimento em formato ISO (YYYY-MM-DD).
   - Valor do documento em centavos (ex: R$ 450,00 -> 45000).
   - Linha digitável (sequência de 47 ou 48 dígitos numéricos, sem pontos ou espaços se possível).
   - Código de barras (44 dígitos numéricos, se legível).
   - Nome do banco emissor.
3. Calcule o total geral de todas as parcelas em centavos.

Retorne ESTRITAMENTE um JSON compatível com o schema BoletoExtractionResult:
{
  "beneficiary_name": "Waesy Turismo / CVC",
  "beneficiary_document": "12.345.678/0001-90",
  "payer_name": "João da Silva",
  "total_amount_cents": 450000,
  "total_installments": 10,
  "currency": "BRL",
  "installments": [
    {
      "installment_number": 1,
      "total_installments": 10,
      "due_date": "2026-11-10",
      "amount_cents": 45000,
      "digitable_line": "03399000000000000000000000000000000000000000000",
      "barcode": "03391234567890123456789012345678901234567890",
      "bank_name": "Banco Santander",
      "status": "pending"
    }
  ]
}`;

    const effectiveStoreId = data.storeId || identity.store_id || undefined;
    const boletoBatchInputs: HybridDocumentInput[] = [];
    if (Array.isArray(data.files) && data.files.length > 0) {
      for (const f of data.files) {
        if (f.fileBase64 || f.rawText?.trim()) {
          boletoBatchInputs.push({
            base64: f.fileBase64,
            mimeType: f.fileMime,
            fileName: f.fileName,
            rawText: f.rawText,
          });
        }
      }
    }
    if (boletoBatchInputs.length === 0 && (data.fileBase64 || data.rawText?.trim())) {
      boletoBatchInputs.push({
        base64: data.fileBase64,
        mimeType: data.fileMime,
        fileName: data.fileName,
        rawText: data.rawText,
      });
    }
    if (boletoBatchInputs.length === 0) {
      throw new Error("Envie ao menos 1 arquivo de boleto/carnê ou cole o texto.");
    }

    const boletoBatch = await prepareHybridDocumentBatch(boletoBatchInputs, {
      minCharsSinglePage: 40,
      maxFiles: 12,
      maxCombinedTextChars: 80_000,
    });

    const extractedBoletoText = boletoBatch.combinedMechanicalText;
    const primaryBoletoImages = boletoBatch.allOriginalVisualPayloads;
    const fallbackBoletoImages = boletoBatch.fallbackImagePages;
    const boletoFileLabel =
      boletoBatch.fileNames.length > 1
        ? `${boletoBatch.fileNames.length} arquivos (${boletoBatch.fileNames.join(", ")})`
        : boletoBatch.fileNames[0] || data.fileName || "carnê";

    let rawJson: Record<string, any> | null = null;
    if (!boletoBatch.preferVisionDirectly && extractedBoletoText) {
      try {
        const textRes = await executeUnifiedAiCall({
          preferredProvider: "groq",
          taskType: "fast_json",
          feature: "ocr_boleto_fast_text",
          storeId: effectiveStoreId,
          ownerId: identity.id || undefined,
          systemPrompt,
          userPrompt: `Analise o texto extraído do(s) carnê(s)/boleto(s) (${boletoFileLabel}) e extraia todas as parcelas estruturadas no formato JSON:\n\n${extractedBoletoText.slice(0, 30_000)}`,
          responseFormat: "json_object",
          expectJson: true,
          temperature: 0.1,
        });
        const parsedText =
          textRes.parsedJson ?? extractJsonFromAiText(textRes.text || textRes.content || "");
        if (parsedText && typeof parsedText === "object") {
          rawJson = sanitizeOcrPayloadDeep(parsedText as Record<string, any>);
        }
      } catch (fastErr) {
        console.warn("[ocr_boleto] Extração rápida via texto falhou, tentando visão:", fastErr);
      }
    }

    const textBoletoHasInstallments = Array.isArray(rawJson?.installments) && rawJson.installments.length > 0;
    if ((!rawJson || !textBoletoHasInstallments) && (primaryBoletoImages.length > 0 || extractedBoletoText)) {
      const userPrompt = `Analise o(s) documento(s) de carnê/boleto (${boletoFileLabel}) e extraia TODAS as parcelas estruturadas de todos os arquivos no formato JSON.${
        extractedBoletoText ? `\n\nTexto auxiliar:\n${extractedBoletoText.slice(0, 45_000)}` : ""
      }`;
      const callVisionBoleto = async (imgs: Array<{ mimeType: string; base64: string }>) => {
        const aiRes = await executeUnifiedAiCall({
          preferredProvider: "gemini",
          taskType: imgs.length > 0 ? "ocr" : "fast_json",
          feature: "ocr_boleto",
          storeId: effectiveStoreId,
          ownerId: identity.id || undefined,
          systemPrompt,
          userPrompt,
          images: imgs,
          responseFormat: "json_object",
          expectJson: true,
          temperature: 0.1,
        });
        const parsed = aiRes.parsedJson ?? extractJsonFromAiText(aiRes.text || aiRes.content || "");
        return parsed && typeof parsed === "object" ? sanitizeOcrPayloadDeep(parsed as Record<string, any>) : null;
      };
      const visionHit =
        (await callVisionBoleto(primaryBoletoImages).catch(() => null)) ||
        (primaryBoletoImages.length > 0 && fallbackBoletoImages.length > 0
          ? await callVisionBoleto(fallbackBoletoImages).catch(() => null)
          : null);
      if (visionHit) {
        rawJson = mergeHybridOcrPayloads(rawJson, visionHit);
      }
    }

    if (!rawJson || typeof rawJson !== "object") {
      throw new Error("Não foi possível decodificar os dados do boleto.");
    }

    let validated: BoletoExtractionResult;
    try {
      validated = BoletoExtractionResultSchema.parse(sanitizeOcrPayloadDeep(rawJson));
    } catch (parseErr) {
      throw new Error(formatUserFacingOcrError(parseErr, "Não foi possível validar os dados do boleto."));
    }
    const detDigitableLines: string[] = [];
    if (extractedBoletoText) {
      const boletoLineRegex =
        /(?<!\d)(\d{5})[.\s]?(\d{5})\s+(\d{5})[.\s]?(\d{6})\s+(\d{5})[.\s]?(\d{6})\s+(\d)\s+(\d{14})(?!\d)/g;
      let bm: RegExpExecArray | null;
      while ((bm = boletoLineRegex.exec(extractedBoletoText)) !== null) {
        const line47 = `${bm[1]}${bm[2]}${bm[3]}${bm[4]}${bm[5]}${bm[6]}${bm[7]}${bm[8]}`;
        if (line47.length === 47 && !detDigitableLines.includes(line47)) {
          detDigitableLines.push(line47);
        }
      }
    }

    const toFebrabanBarcode44 = (line47: string): string | undefined => {
      const d = line47.replace(/\D/g, "");
      if (d.length !== 47) return undefined;
      // Febraban 47 -> 44: Banco(3) + Moeda(1) + DV(1) + Fator/Valor(14) + CampoLivre(25)
      return `${d.slice(0, 4)}${d.slice(32, 47)}${d.slice(4, 9)}${d.slice(10, 20)}${d.slice(21, 31)}`;
    };

    const sanitizedData: BoletoExtractionResult = {
      ...validated,
      installments: (validated.installments || []).map((inst, idx) => {
        const rawLine = inst.digitable_line ? inst.digitable_line.replace(/\D/g, "") : "";
        const resolvedLine =
          rawLine.length === 47 || rawLine.length === 48
            ? rawLine
            : detDigitableLines[idx] || rawLine || undefined;
        const rawBarcode = inst.barcode ? inst.barcode.replace(/\D/g, "") : "";
        const resolvedBarcode =
          rawBarcode.length === 44
            ? rawBarcode
            : resolvedLine && resolvedLine.length === 47
              ? toFebrabanBarcode44(resolvedLine)
              : rawBarcode || undefined;
        return {
          ...inst,
          digitable_line: resolvedLine,
          barcode: resolvedBarcode,
        };
      }),
    };

    return {
      success: true,
      data: sanitizedData,
    };
  });
