import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import {
  normalizeBrDateToIso,
  normalizeOperatorCode,
  OperatorCodeSchema,
} from "@/lib/travel-operator-sync";
import { mergeApiPayloadRespectingManualLocks } from "@/lib/commercial/commercial-policies";
import { loadStoreCommercialPolicyServer } from "@/services/commercial-policies.functions";
import { isMissingColumnError } from "@/lib/crm/customer-qualification";

export const OperatorSyncPassengerSchema = z.object({
  nome: z.string().min(1),
  tipo: z.string().optional().default("ADT"),
  birthDate: z.string().optional().default(""),
  nasc: z.string().optional().default(""),
  idade: z.union([z.string(), z.number()]).optional().default(""),
  cpf: z.string().optional().default(""),
  rg: z.string().optional().default(""),
  passaporte: z.string().optional().default(""),
  validadeDocumento: z.string().optional().default(""),
  email: z.string().optional().default(""),
  telefone: z.string().optional().default(""),
  nacionalidade: z.string().optional().default(""),
  quarto: z.string().optional().default(""),
  assento: z.string().optional().default(""),
  titular: z.boolean().optional().default(false),
});

export const OperatorSyncBoletoSchema = z.object({
  numeroParcela: z.number().int().positive().optional().default(1),
  totalParcelas: z.number().int().nonnegative().optional().default(1),
  vencimento: z.string().optional().default(""),
  valor: z.union([z.string(), z.number()]).optional().default("0,00"),
  linhaDigitavel: z.string().optional().default(""),
  pixCopiaECola: z.string().optional().default(""),
  pdfUrl: z.string().optional().default(""),
  linkPagamento: z.string().optional().default(""),
  status: z.string().optional().default("pending"),
  bancoEmissor: z.string().optional().default(""),
  canalPagamento: z.string().optional().default("boleto_bancario"),
});

export const OperatorSyncDocumentSchema = z.object({
  categoria: z.string().optional().default("operator_confirmation"),
  titulo: z.string().optional().default("Documento da Reserva"),
  url: z.string().optional().default(""),
  codigoConfirmacao: z.string().optional().default(""),
});

export const OperatorSyncItemSchema = z.object({
  id: z.string().min(1),
  operatorSlug: z.string().optional(),
  status: z.string().default("Confirmada"),
  criacao: z.string().optional().default(""),
  checkIn: z.string().optional().default(""),
  checkOut: z.string().optional().default(""),
  valorTotal: z.string().optional().default("0,00"),
  taxas: z.string().optional().default("0,00"),
  impostos: z.string().optional().default("0,00"),
  comissao: z.string().optional().default("0,00"),
  contato: z.string().optional().default(""),
  email: z.string().optional().default(""),
  telefone: z.string().optional().default(""),
  hotel: z.string().optional().default(""),
  destino: z.string().optional().default(""),
  localizador: z.string().optional().default(""),
  acomodacao: z.string().optional().default(""),
  regimeAlimentar: z.string().optional().default(""),
  vendedor: z.string().optional().default(""),
  unidade: z.string().optional().default(""),
  observacoes: z.string().optional().default(""),
  emergencia24h: z.string().optional().default(""),
  regrasCancelamento: z.string().optional().default(""),
  formaPagto: z.string().optional().default(""),
  statusPagto: z.string().optional().default("Aprovado"),
  scoreConfianca: z.number().optional().default(75),
  bancoEmissor: z.string().optional().default(""),
  parcelamento: z.string().optional().default("1x"),
  passageiros: z.array(OperatorSyncPassengerSchema).default([]),
  voos: z.array(z.record(z.any())).optional().default([]),
  hoteis: z.array(z.record(z.any())).optional().default([]),
  transfers: z.array(z.record(z.any())).optional().default([]),
  passeios: z.array(z.record(z.any())).optional().default([]),
  seguros: z.array(z.record(z.any())).optional().default([]),
  boletos: z.array(OperatorSyncBoletoSchema).optional().default([]),
  documentos: z.array(OperatorSyncDocumentSchema).optional().default([]),
});

export const IngestOperatorSyncBatchInputSchema = z.object({
  operatorCode: OperatorCodeSchema.optional().default("generic"),
  sourceKind: z.enum(["browser_extension", "local_miner", "csv_import"]).optional().default("browser_extension"),
  items: z.array(OperatorSyncItemSchema).min(1).max(200),
});

export type OperatorSyncItem = z.infer<typeof OperatorSyncItemSchema>;

export function parseBrlToCents(raw: string | number | undefined | null): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? Math.round(raw * 100) : 0;
  if (!raw) return 0;
  const s = String(raw).trim();
  if (!s) return 0;
  const cleaned = s.replace(/[^\d,.-]/g, "");
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const val = Number.parseFloat(normalized);
  return Number.isFinite(val) ? Math.max(0, Math.round(val * 100)) : 0;
}

function cleanCpfDigits(raw?: string | null): string | null {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length === 11 && !/^(\d)\1{10}$/.test(digits) ? digits : null;
}

function normalizeEmailValue(raw?: string | null): string | null {
  const s = String(raw || "").trim().toLowerCase();
  return s && s.includes("@") ? s : null;
}

function normalizePhoneValue(raw?: string | null): string | null {
  const s = String(raw || "").trim();
  const digits = s.replace(/\D/g, "");
  return digits.length >= 8 ? s : null;
}

function normalizeTravelerNameKey(raw?: string | null): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function parseInstallmentsCount(raw?: string | null): number {
  const m = String(raw || "").match(/(\d{1,2})/);
  const n = m ? Number.parseInt(m[1], 10) : 1;
  return Number.isFinite(n) && n >= 1 && n <= 48 ? n : 1;
}

function normalizeBoletoPaymentChannel(raw?: string | null, opCode?: string): string {
  const val = String(raw || "").toLowerCase();
  const allowed = new Set([
    "incomum_chat",
    "frt_funpay",
    "santander_app",
    "orinter_portal",
    "agency_pix",
    "credit_card",
    "boleto_bancario",
  ]);
  if (allowed.has(val)) return val;
  if (val.includes("pix")) return "agency_pix";
  if (val.includes("cart") || val.includes("card")) return "credit_card";
  if (val.includes("santander")) return "santander_app";
  if (opCode === "orinter") return "orinter_portal";
  if (opCode === "frt") return "frt_funpay";
  if (opCode === "incomum") return "incomum_chat";
  return "boleto_bancario";
}

function normalizeBoletoStatus(raw?: string | null): string {
  const val = String(raw || "").toLowerCase();
  if (val === "reconciled" || /pago|liquidado|quitado|baixado/.test(val)) return "reconciled";
  if (val === "overdue" || /vencid|atrasad/.test(val)) return "overdue";
  if (val === "waived" || /cancelad|estornad|isent/.test(val)) return "waived";
  if (val === "receipt_uploaded") return "receipt_uploaded";
  return "pending";
}

function normalizeOfficialDocCategory(raw?: string | null, title = "", url = ""): string {
  const allowed = new Set([
    "operator_confirmation",
    "signed_contract",
    "payment_receipt",
    "hotel_voucher",
    "flight_eticket",
    "transfer_voucher",
    "insurance_policy",
  ]);
  const v = String(raw || "").trim().toLowerCase();
  if (allowed.has(v)) return v;
  const comb = `${title} ${url}`.toLowerCase();
  if (/contrat|termo|ades[aã]o/.test(comb)) return "signed_contract";
  if (/voucher.*hotel|hosped/.test(comb)) return "hotel_voucher";
  if (/e-?ticket|bilhete|a[eé]reo|passagem/.test(comb)) return "flight_eticket";
  if (/transfer|traslado/.test(comb)) return "transfer_voucher";
  if (/seguro|ap[oó]lice/.test(comb)) return "insurance_policy";
  if (/recibo|comprovante|nota/.test(comb)) return "payment_receipt";
  return "operator_confirmation";
}

function resolveTripStatus(rawStatus?: string | null, departureIso?: string | null, returnIso?: string | null): "confirmed" | "in_progress" | "completed" | "cancelled" {
  const s = String(rawStatus || "").toLowerCase();
  if (s.includes("cancel")) return "cancelled";
  const today = new Date().toISOString().slice(0, 10);
  if (returnIso && returnIso < today) return "completed";
  if (departureIso && returnIso && departureIso <= today && today <= returnIso) return "in_progress";
  return "confirmed";
}

async function findOrUpsertTravelerCustomer(params: {
  supabase: ReturnType<typeof getServerClient>;
  storeId: string;
  fullName: string;
  cpf: string | null;
  rg: string | null;
  passport: string | null;
  email: string | null;
  phone: string | null;
  birthDateIso: string | null;
  tripNumber: string;
  reservationId: string;
  operatorCode: string;
  destination: string;
  departureIso: string | null;
  returnIso: string | null;
  isTitular: boolean;
}): Promise<{ customerId: string | null; created: boolean; reused: boolean }> {
  const { supabase, storeId } = params;
  const filters: string[] = [];
  if (params.cpf) filters.push(`document.eq.${params.cpf}`);
  if (params.email) filters.push(`email.eq.${params.email}`);
  if (params.phone) filters.push(`phone.eq.${params.phone}`);

  let existing: any = null;
  if (filters.length > 0) {
    const { data } = await supabase
      .from("customers_crm")
      .select("id, name, full_name, email, phone, document, rg, birth_date, custom_fields")
      .eq("store_id", storeId)
      .or(filters.join(","))
      .limit(1)
      .maybeSingle();
    if (data?.id) existing = data;
  }

  // Fallback seguro para viajantes sem CPF/e-mail/telefone (ex: crianças/acompanhantes em viagens diferentes): nome exato + nascimento
  if (!existing && params.fullName && params.birthDateIso) {
    try {
      const { data } = await supabase
        .from("customers_crm")
        .select("id, name, full_name, email, phone, document, rg, birth_date, custom_fields")
        .eq("store_id", storeId)
        .eq("full_name", params.fullName)
        .eq("birth_date", params.birthDateIso)
        .limit(1)
        .maybeSingle();
      if (data?.id) existing = data;
    } catch {
      // Ignora em mocks simplificados
    }
  }

  const tripHistoryEntry = {
    trip_number: params.tripNumber,
    reservation_id: params.reservationId,
    operator: params.operatorCode.toUpperCase(),
    destination: params.destination,
    departure_date: params.departureIso,
    return_date: params.returnIso,
    role: params.isTitular ? "titular" : "acompanhante",
  };

  if (existing?.id) {
    const prevCustom = (existing.custom_fields && typeof existing.custom_fields === "object")
      ? (existing.custom_fields as Record<string, any>)
      : {};
    const prevTripNums: string[] = Array.isArray(prevCustom.linked_trip_numbers)
      ? prevCustom.linked_trip_numbers
      : [];
    const linkedTripNumbers = Array.from(new Set([...prevTripNums, params.tripNumber]));
    const prevHistory: any[] = Array.isArray(prevCustom.travel_history) ? prevCustom.travel_history : [];
    const nextHistory = [
      ...prevHistory.filter((h) => h?.trip_number !== params.tripNumber),
      tripHistoryEntry,
    ];

    const patch: Record<string, any> = {
      custom_fields: {
        ...prevCustom,
        linked_trip_numbers: linkedTripNumbers,
        travel_history: nextHistory,
        ...(params.passport && !prevCustom.passport_number ? { passport_number: params.passport } : {}),
      },
      updated_at: new Date().toISOString(),
    };
    if (!existing.document && params.cpf) patch.document = params.cpf;
    if (!existing.rg && params.rg) patch.rg = params.rg;
    if (!existing.email && params.email) patch.email = params.email;
    if (!existing.phone && params.phone) patch.phone = params.phone;
    if (!existing.birth_date && params.birthDateIso) patch.birth_date = params.birthDateIso;

    try {
      const { error: updErr } = await supabase
        .from("customers_crm")
        .update({ ...patch, relationship_type: "customer" })
        .eq("id", existing.id);
      if (updErr && isMissingColumnError(updErr, "relationship_type")) {
        await supabase
          .from("customers_crm")
          .update(patch)
          .eq("id", existing.id);
      }
    } catch {
      // Não bloqueia sincronização se atualização de enriquecimento falhar
    }
    return { customerId: existing.id, created: false, reused: true };
  }

  const insertPayload: Record<string, any> = {
    store_id: storeId,
    name: params.fullName,
    full_name: params.fullName,
    email: params.email,
    phone: params.phone,
    document: params.cpf,
    rg: params.rg,
    birth_date: params.birthDateIso,
    channel: "operator_sync",
    status: "active",
    notes: `Importado via sincronização ${params.operatorCode.toUpperCase()} (Reserva #${params.reservationId})`,
    custom_fields: {
      linked_trip_numbers: [params.tripNumber],
      travel_history: [tripHistoryEntry],
      ...(params.passport ? { passport_number: params.passport } : {}),
      customer_origin: "trip_booking",
    },
  };

  let { data: newCust, error: insErr } = await supabase
    .from("customers_crm")
    .insert({ ...insertPayload, relationship_type: "customer" })
    .select("id")
    .maybeSingle();

  if (insErr && isMissingColumnError(insErr, "relationship_type")) {
    const retryRes = await supabase
      .from("customers_crm")
      .insert(insertPayload)
      .select("id")
      .maybeSingle();
    newCust = retryRes.data;
  }

  return {
    customerId: newCust?.id || null,
    created: Boolean(newCust?.id),
    reused: false,
  };
}

async function reconcileTravelerLead(params: {
  supabase: ReturnType<typeof getServerClient>;
  storeId: string;
  customerId: string | null;
  fullName: string;
  cpf: string | null;
  email: string | null;
  phone: string | null;
  destination: string;
  tripNumber: string;
  reservationId: string;
  operatorCode: string;
  departureIso: string | null;
  isTitular: boolean;
}): Promise<{ leadId: string | null; created: boolean }> {
  const { supabase, storeId } = params;
  const filters: string[] = [];
  if (params.customerId) filters.push(`customer_id.eq.${params.customerId}`);
  if (params.cpf) filters.push(`document.eq.${params.cpf}`);
  if (params.email) filters.push(`email.eq.${params.email}`);
  if (params.phone) filters.push(`phone.eq.${params.phone}`);

  let existingLead: any = null;
  try {
    if (filters.length > 0) {
      const { data } = await supabase
        .from("leads_crm")
        .select("id, customer_id, email, phone, document")
        .eq("store_id", storeId)
        .or(filters.join(","))
        .limit(1)
        .maybeSingle();
      if (data?.id) existingLead = data;
    } else if (params.fullName) {
      const { data } = await supabase
        .from("leads_crm")
        .select("id, customer_id, email, phone, document")
        .eq("store_id", storeId)
        .eq("full_name", params.fullName)
        .limit(1)
        .maybeSingle();
      if (data?.id) existingLead = data;
    }
  } catch {
    return { leadId: null, created: false };
  }

  const summaryMessage = `Reserva ${params.operatorCode.toUpperCase()} #${params.reservationId} (${params.tripNumber}) · Destino: ${params.destination}${params.departureIso ? ` · Embarque: ${params.departureIso}` : ""} · Papel: ${params.isTitular ? "Titular" : "Acompanhante"}`;

  if (existingLead?.id) {
    try {
      const patch: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (!existingLead.customer_id && params.customerId) patch.customer_id = params.customerId;
      if (!existingLead.document && params.cpf) patch.document = params.cpf;
      if (!existingLead.email && params.email) patch.email = params.email;
      if (!existingLead.phone && params.phone) patch.phone = params.phone;
      await supabase.from("leads_crm").update(patch).eq("id", existingLead.id);
    } catch {
      // Não bloqueia
    }
    return { leadId: existingLead.id, created: false };
  }

  try {
    const { data: insertedLead } = await supabase
      .from("leads_crm")
      .insert({
        store_id: storeId,
        customer_id: params.customerId,
        full_name: params.fullName,
        email: params.email || "",
        phone: params.phone,
        document: params.cpf,
        status: "converted",
        message: summaryMessage,
      })
      .select("id")
      .maybeSingle();
    return { leadId: insertedLead?.id || null, created: Boolean(insertedLead?.id) };
  } catch {
    return { leadId: null, created: false };
  }
}

export async function reconcileOperatorSyncBatch(input: {
  storeId: string;
  createdByProfileId?: string | null;
  operatorCode?: string | null;
  sourceKind?: "browser_extension" | "local_miner" | "csv_import";
  items: OperatorSyncItem[];
}) {
  const supabase = getServerClient();
  const defaultOpCode = normalizeOperatorCode(input.operatorCode);

  let processedCount = 0;
  let totalPaxCount = 0;
  let reconciledTripsCount = 0;
  let updatedTripsCount = 0;
  let reconciledCustomersCount = 0;
  let reusedCustomersCount = 0;
  let reconciledLeadsCount = 0;
  let boletosUpserted = 0;
  let documentsUpserted = 0;
  const errors: Array<{ id: string; reason: string }> = [];
  const touchedOperators = new Set<string>([defaultOpCode]);

  for (const item of input.items) {
    const itemOpCode = item.operatorSlug
      ? normalizeOperatorCode(item.operatorSlug)
      : defaultOpCode;
    touchedOperators.add(itemOpCode);
    const idempotencyKey = `operator-batch:${input.storeId}:${itemOpCode}:${item.id}`;

    try {
      const { data: existingRun } = await supabase
        .from("travel_operator_sync_runs")
        .select("id")
        .eq("store_id", input.storeId)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      const normalizedPayload = {
        schema_version: "travel-operator-v2",
        operator: { code: itemOpCode },
        reservation: item,
        ingested_at: new Date().toISOString(),
      };

      if (!existingRun) {
        const { error: runInsertErr } = await supabase.from("travel_operator_sync_runs").insert({
          store_id: input.storeId,
          operator_code: itemOpCode,
          source_kind: input.sourceKind || "browser_extension",
          adapter_version: "travel-operator-v2",
          idempotency_key: idempotencyKey,
          status: "ready",
          normalized_payload: normalizedPayload,
          created_by_profile_id: input.createdByProfileId || null,
          completed_at: new Date().toISOString(),
        });
        if (runInsertErr) {
          errors.push({ id: item.id, reason: runInsertErr.message });
          continue;
        }
        processedCount++;
      } else {
        await supabase
          .from("travel_operator_sync_runs")
          .update({
            normalized_payload: normalizedPayload,
            completed_at: new Date().toISOString(),
          })
          .eq("id", existingRun.id);
      }

      const totalCents = parseBrlToCents(item.valorTotal);
      const taxesCents = parseBrlToCents(item.taxas) + parseBrlToCents(item.impostos);
      const commissionCents = parseBrlToCents(item.comissao);
      const netSaleCents = Math.max(0, totalCents - taxesCents);
      const destinationLabel = (item.destino || item.hotel || itemOpCode.toUpperCase()).trim();
      const tripNumber = `OP-${itemOpCode.toUpperCase()}-${item.id}`;
      const tripTitle = item.hotel
        ? `${item.hotel} (#${item.id})`
        : `Reserva ${itemOpCode.toUpperCase()} #${item.id}`;

      // Datas reais sem fabricação sintética (+14d/+5d eliminados)
      const departureIso = normalizeBrDateToIso(item.checkIn);
      const returnIso = normalizeBrDateToIso(item.checkOut);
      const saleDateIso = normalizeBrDateToIso(item.criacao) || new Date().toISOString().slice(0, 10);

      // 1. Reconciliação Zero-Duplicação de TODOS os Viajantes (Titular + Acompanhantes) em customers_crm + leads_crm
      const rawPassengers =
        item.passageiros && item.passageiros.length > 0
          ? item.passageiros
          : [
              {
                nome: (item.contato || `Cliente Reserva #${item.id}`).trim(),
                tipo: "ADT",
                birthDate: "",
                nasc: "",
                idade: "",
                cpf: "",
                rg: "",
                passaporte: "",
                validadeDocumento: "",
                email: item.email || "",
                telefone: item.telefone || "",
                nacionalidade: "",
                quarto: "",
                assento: "",
                titular: true,
              },
            ];

      const titularEmail = normalizeEmailValue(item.email);
      const titularPhone = normalizePhoneValue(item.telefone);
      const resolvedTravelers: Array<{
        pax: (typeof rawPassengers)[number];
        customerId: string | null;
        leadId: string | null;
        cleanCpf: string | null;
        birthIso: string | null;
        email: string | null;
        phone: string | null;
        isTitular: boolean;
      }> = [];

      let primaryCustomerId: string | null = null;
      let primaryLeadId: string | null = null;
      let primaryName = (item.contato || rawPassengers[0]?.nome || `Cliente Reserva #${item.id}`).trim();
      let primaryDocument: string | null = null;

      for (let idx = 0; idx < rawPassengers.length; idx++) {
        const pax = rawPassengers[idx];
        const isTitular = Boolean(pax.titular || idx === 0);
        const paxName = (pax.nome || (isTitular ? item.contato : "") || `Passageiro ${idx + 1}`).trim();
        const paxCpf = cleanCpfDigits(pax.cpf);
        const paxRg = (pax.rg || "").trim() || null;
        const paxPassport = (pax.passaporte || "").trim() || null;
        const paxBirthIso = normalizeBrDateToIso(pax.birthDate || pax.nasc);
        const paxEmail = normalizeEmailValue(pax.email) || (isTitular ? titularEmail : null);
        const paxPhone = normalizePhoneValue(pax.telefone) || (isTitular ? titularPhone : null);

        const custRes = await findOrUpsertTravelerCustomer({
          supabase,
          storeId: input.storeId,
          fullName: paxName,
          cpf: paxCpf,
          rg: paxRg,
          passport: paxPassport,
          email: paxEmail,
          phone: paxPhone,
          birthDateIso: paxBirthIso,
          tripNumber,
          reservationId: item.id,
          operatorCode: itemOpCode,
          destination: destinationLabel,
          departureIso,
          returnIso,
          isTitular,
        });

        if (custRes.created) reconciledCustomersCount++;
        if (custRes.reused) reusedCustomersCount++;

        const leadRes = await reconcileTravelerLead({
          supabase,
          storeId: input.storeId,
          customerId: custRes.customerId,
          fullName: paxName,
          cpf: paxCpf,
          email: paxEmail,
          phone: paxPhone,
          destination: destinationLabel,
          tripNumber,
          reservationId: item.id,
          operatorCode: itemOpCode,
          departureIso,
          isTitular,
        });

        if (leadRes.created) reconciledLeadsCount++;

        if (isTitular && !primaryCustomerId) {
          primaryCustomerId = custRes.customerId;
          primaryLeadId = leadRes.leadId;
          primaryName = (item.contato || paxName).trim();
          primaryDocument = paxCpf;
        }

        resolvedTravelers.push({
          pax,
          customerId: custRes.customerId,
          leadId: leadRes.leadId,
          cleanCpf: paxCpf,
          birthIso: paxBirthIso,
          email: paxEmail,
          phone: paxPhone,
          isTitular,
        });
      }

      // 2. Viagem (tourism_trips) — Create OU Update Idempotente
      const { data: existingTrip } = await supabase
        .from("tourism_trips")
        .select("id")
        .eq("store_id", input.storeId)
        .or(`trip_number.eq.${tripNumber},title.ilike.%#${item.id}%`)
        .limit(1)
        .maybeSingle();

      let tripId = existingTrip?.id || null;
      const isCancelled = (item.status || "").toLowerCase().includes("cancel");
      const tripStatus = resolveTripStatus(item.status, departureIso, returnIso);
      const adultsCount = Math.max(
        1,
        rawPassengers.filter((p) => (p.tipo || "ADT").toUpperCase() === "ADT").length || 1,
      );
      const childrenCount = rawPassengers.filter(
        (p) => (p.tipo || "").toUpperCase() !== "ADT",
      ).length;
      const installmentsCount = parseInstallmentsCount(item.parcelamento);

      const hotelsPayload =
        item.hoteis && item.hoteis.length > 0
          ? item.hoteis
          : item.hotel
            ? [
                {
                  nome: item.hotel,
                  destino: destinationLabel,
                  checkIn: departureIso,
                  checkOut: returnIso,
                  acomodacao: item.acomodacao || "Standard",
                  regime: item.regimeAlimentar || null,
                  confirmacao: item.localizador || item.id,
                },
              ]
            : [];

      const tripCorePayload = {
        customer_id: primaryCustomerId,
        lead_id: primaryLeadId,
        trip_number: tripNumber,
        title: tripTitle,
        destination_city: destinationLabel,
        travel_start_date: departureIso,
        travel_end_date: returnIso,
        adults_count: adultsCount,
        children_count: childrenCount,
        currency: "BRL",
        total_cents: totalCents,
        status: tripStatus,
        client_name: primaryName,
        client_whatsapp: titularPhone || "Não informado",
        client_email: titularEmail,
        client_document: primaryDocument,
        operator_name: itemOpCode.toUpperCase(),
        payment_method: item.formaPagto || null,
        installments_count: installmentsCount,
        flights: item.voos || [],
        hotels: hotelsPayload,
        transfers: item.transfers || [],
        tours: item.passeios || [],
        insurance: item.seguros && item.seguros.length > 0 ? { policies: item.seguros } : {},
        operator_contacts: item.emergencia24h ? { emergency_phone_24h: item.emergencia24h } : {},
        tariff_rules: item.regrasCancelamento ? { cancellation_rules: item.regrasCancelamento } : {},
        financial_details: {
          gross_cents: totalCents,
          taxes_cents: taxesCents,
          net_cents: netSaleCents,
          commission_cents: commissionCents,
          payment_method: item.formaPagto || null,
          payment_status: item.statusPagto || "Aprovado",
          installments_label: item.parcelamento || "1x",
          issuing_bank: item.bancoEmissor || null,
          confidence_score: item.scoreConfianca,
          seller_name: item.vendedor || null,
          agency_unit: item.unidade || null,
        },
        notes: [
          `Reserva ${itemOpCode.toUpperCase()} #${item.id}`,
          item.acomodacao ? `Acomodação: ${item.acomodacao}` : null,
          item.regimeAlimentar ? `Regime: ${item.regimeAlimentar}` : null,
          `Pagto: ${item.formaPagto || "N/A"} (${item.parcelamento || "1x"})`,
          `Score: ${item.scoreConfianca}`,
          item.observacoes ? `Obs: ${item.observacoes}` : null,
        ]
          .filter(Boolean)
          .join(" | "),
      };

      if (!tripId) {
        const { data: createdTrip, error: tripErr } = await supabase
          .from("tourism_trips")
          .insert({
            store_id: input.storeId,
            created_by_profile_id: input.createdByProfileId || null,
            ...tripCorePayload,
          })
          .select("id")
          .maybeSingle();

        if (tripErr) {
          errors.push({ id: item.id, reason: `tourism_trips: ${tripErr.message}` });
        } else if (createdTrip?.id) {
          tripId = createdTrip.id;
          reconciledTripsCount++;
        }
      } else {
        const { error: tripUpdateErr } = await supabase
          .from("tourism_trips")
          .update({
            ...tripCorePayload,
            updated_at: new Date().toISOString(),
          })
          .eq("id", tripId);
        if (tripUpdateErr) {
          errors.push({ id: item.id, reason: `tourism_trips(update): ${tripUpdateErr.message}` });
        } else {
          updatedTripsCount++;
        }
      }

      if (tripId) {
        // 3. Passageiros (trip_passengers) — idempotente por documento ou nome dentro da viagem, com vínculo ao perfil CRM
        let existingTripPax: any[] = [];
        try {
          const { data: existingPaxRows } = await supabase
            .from("trip_passengers")
            .select("id, full_name, document")
            .eq("trip_id", tripId)
            .limit(200);
          if (Array.isArray(existingPaxRows)) existingTripPax = existingPaxRows;
        } catch {
          // Segue inserindo em mocks sem listagem
        }

        const existingPaxByDoc = new Map<string, any>();
        const existingPaxByName = new Map<string, any>();
        for (const ep of existingTripPax) {
          const d = cleanCpfDigits(ep.document);
          if (d) existingPaxByDoc.set(d, ep);
          if (ep.full_name) existingPaxByName.set(normalizeTravelerNameKey(ep.full_name), ep);
        }

        const paxRowsToInsert: Record<string, any>[] = [];
        for (const t of resolvedTravelers) {
          const docValue = t.cleanCpf || (t.pax.passaporte || "").trim() || (t.pax.rg || "").trim() || null;
          const docType = t.cleanCpf
            ? "cpf"
            : (t.pax.passaporte || "").trim()
              ? "passport"
              : (t.pax.rg || "").trim()
                ? "rg"
                : null;
          const docExpiryIso = normalizeBrDateToIso(t.pax.validadeDocumento);
          const paxRowPayload = {
            store_id: input.storeId,
            trip_id: tripId,
            full_name: t.pax.nome,
            document: docValue,
            document_type: docType,
            document_expiry: docExpiryIso,
            birth_date: t.birthIso,
            email: t.email,
            phone: t.phone,
            nationality: (t.pax.nacionalidade || "").trim() || "Brasileira",
            room_id: (t.pax.quarto || "").trim() || null,
            seat_number: (t.pax.assento || "").trim() || null,
            is_lead_passenger: t.isTitular,
            notes: `Tipo: ${(t.pax.tipo || "ADT").toUpperCase()}${t.pax.idade ? ` | Idade: ${t.pax.idade}` : ""}`,
            documents_metadata: {
              customer_id: t.customerId,
              lead_id: t.leadId,
              cpf: t.cleanCpf,
              rg: (t.pax.rg || "").trim() || null,
              passport_number: (t.pax.passaporte || "").trim() || null,
              passenger_type: (t.pax.tipo || "ADT").toUpperCase(),
              reservation_id: item.id,
              operator_code: itemOpCode,
            },
          };

          const existingMatch =
            (t.cleanCpf && existingPaxByDoc.get(t.cleanCpf)) ||
            existingPaxByName.get(normalizeTravelerNameKey(t.pax.nome));

          if (existingMatch?.id) {
            await supabase
              .from("trip_passengers")
              .update({ ...paxRowPayload, updated_at: new Date().toISOString() })
              .eq("id", existingMatch.id);
          } else {
            paxRowsToInsert.push(paxRowPayload);
          }
        }

        if (paxRowsToInsert.length > 0) {
          const { error: paxErr } = await supabase.from("trip_passengers").insert(paxRowsToInsert);
          if (paxErr) {
            errors.push({ id: item.id, reason: `trip_passengers: ${paxErr.message}` });
          }
        }

        // 4. Localizadores & Serviços (trip_confirmation_items)
        if (item.localizador || item.hotel || (item.voos && item.voos.length > 0)) {
          try {
            const locCode = item.localizador || item.id;
            const { data: existingLoc } = await supabase
              .from("trip_confirmation_items")
              .select("id")
              .eq("trip_id", tripId)
              .eq("locator_code", locCode)
              .limit(1)
              .maybeSingle();
            if (!existingLoc?.id) {
              await supabase.from("trip_confirmation_items").insert({
                store_id: input.storeId,
                trip_id: tripId,
                item_type: item.voos && item.voos.length > 0 ? "flight" : item.hotel ? "hotel" : "other",
                provider_name: itemOpCode.toUpperCase(),
                locator_code: locCode,
                status: isCancelled ? "cancelled" : "confirmed",
                service_date: departureIso,
                details: {
                  hotel: item.hotel || null,
                  acomodacao: item.acomodacao || null,
                  regime: item.regimeAlimentar || null,
                  voos: item.voos || [],
                },
                notes: `Sincronizado via ${itemOpCode.toUpperCase()} #${item.id}`,
              });
            }
          } catch {
            // Não interrompe lote
          }
        }

        // 5. Kanban de Embarques (travel_departures_kanban) — somente quando há data de embarque real
        if (departureIso) {
          try {
            const { upsertDepartureCardForTripServer } = await import("./travel-departures-sync.server");
            await upsertDepartureCardForTripServer(supabase, {
              storeId: input.storeId,
              tripId,
              clientName: primaryName,
              clientPhone: titularPhone,
              destination: destinationLabel,
              departureDate: `${departureIso}T09:00:00Z`,
              returnDate: returnIso ? `${returnIso}T18:00:00Z` : null,
              passengersCount: Math.max(1, resolvedTravelers.length),
              flights: Array.isArray(item.voos) ? item.voos : [],
              airlineLocator: item.localizador || item.id,
              hotelName: item.hotel || null,
              notes: `Importado de ${itemOpCode.toUpperCase()} #${item.id}`,
              promoteToStage:
                tripStatus === "completed" ? "completed" : tripStatus === "in_progress" ? "traveling" : null,
              seedChecklistIfMissing: true,
            });
          } catch (kanbanErr: any) {
            errors.push({ id: item.id, reason: `travel_departures_kanban: ${kanbanErr?.message || String(kanbanErr)}` });
          }
        }

        // 6. Ficha Financeira da Venda (travel_sale_financial_sheets) com governanca global + por operadora e protecao manual
        const [syncPolicy, operatorRuleRes] = await Promise.all([
          loadStoreCommercialPolicyServer(supabase, input.storeId),
          supabase
            .from("travel_suppliers")
            .select("commission_enabled, over_enabled, auto_sync_financials_enabled, auto_sync_commissions_enabled")
            .eq("store_id", input.storeId)
            .ilike("name", `%${itemOpCode}%`)
            .limit(1)
            .maybeSingle()
            .then((r) => (r.error ? { data: null as any } : r)),
        ]);
        const opFlags = (operatorRuleRes?.data || {}) as Record<string, any>;
        const operatorAllowsSheetSync = opFlags.auto_sync_financials_enabled !== false;
        const operatorAllowsCommissionSync =
          opFlags.commission_enabled !== false && opFlags.auto_sync_commissions_enabled !== false;

        const allowOperatorSheetSync =
          operatorAllowsSheetSync &&
          syncPolicy.sync_policies.operator_sync_sheets.enabled &&
          syncPolicy.sync_policies.operator_sync_sheets.mode !== "manual" &&
          syncPolicy.conflict_resolution_mode !== "manual_only";
        const allowOperatorCommissionSync =
          operatorAllowsCommissionSync &&
          syncPolicy.commissions_enabled &&
          syncPolicy.agency_commission_enabled &&
          syncPolicy.sync_policies.operator_sync_commissions.enabled &&
          syncPolicy.sync_policies.operator_sync_commissions.mode !== "manual";

        if (totalCents > 0 && allowOperatorSheetSync) {
          const competenceMonth = saleDateIso.slice(0, 7);
          const effectiveCommissionCents = allowOperatorCommissionSync ? commissionCents : 0;
          const nowSyncIso = new Date().toISOString();
          const sheetPayload = {
            store_id: input.storeId,
            internal_code: tripNumber,
            competence_month: competenceMonth,
            client_name: primaryName,
            client_document: primaryDocument,
            seller_name: (item.vendedor || "").trim() || "Consultor Principal",
            agency_unit: (item.unidade || "").trim() || "Matriz",
            primary_operator: itemOpCode.toUpperCase(),
            locator_code: item.localizador || item.id,
            destination: destinationLabel,
            sale_date: saleDateIso,
            departure_date: departureIso,
            return_date: returnIso,
            booking_status: isCancelled
              ? "cancelada"
              : tripStatus === "completed"
                ? "concluida"
                : tripStatus === "in_progress"
                  ? "em_viagem"
                  : "confirmada",
            gross_sale_cents: totalCents,
            non_commissionable_cents: taxesCents,
            net_sale_cents: netSaleCents,
            commission_calculated_cents: effectiveCommissionCents,
            commission_final_cents: effectiveCommissionCents,
            agency_revenue_cents: effectiveCommissionCents,
            expected_receipt_cents: effectiveCommissionCents,
            receivable_status: (item.statusPagto || "").toLowerCase().includes("liquidado")
              ? "recebido"
              : "a_receber",
            general_notes: `Sync ${itemOpCode.toUpperCase()} #${item.id} | Pagto: ${item.formaPagto || "N/A"} (${item.parcelamento || "1x"}) | Banco: ${item.bancoEmissor || "Operadora"}`,
          };

          const { data: existingSheet } = await supabase
            .from("travel_sale_financial_sheets")
            .select("id, manual_locked_fields")
            .eq("store_id", input.storeId)
            .eq("internal_code", tripNumber)
            .limit(1)
            .maybeSingle()
            .then(
              (r) =>
                r.error
                  ? supabase
                      .from("travel_sale_financial_sheets")
                      .select("id")
                      .eq("store_id", input.storeId)
                      .eq("internal_code", tripNumber)
                      .limit(1)
                      .maybeSingle()
                  : r,
            );

          if (existingSheet?.id) {
            const { shouldUpdate, mergedPatch } = mergeApiPayloadRespectingManualLocks({
              existingRow: existingSheet as Record<string, any>,
              incomingPayload: sheetPayload,
              conflictMode: syncPolicy.conflict_resolution_mode,
              lockedFields: (existingSheet as any).manual_locked_fields,
            });
            if (shouldUpdate) {
              const { error: updErr } = await supabase
                .from("travel_sale_financial_sheets")
                .update({
                  ...mergedPatch,
                  sync_source: input.sourceKind,
                  last_synced_at: nowSyncIso,
                  last_synced_snapshot: sheetPayload,
                  updated_at: nowSyncIso,
                })
                .eq("id", existingSheet.id);
              if (updErr && /sync_source|last_synced_at|last_synced_snapshot/i.test(updErr.message)) {
                await supabase
                  .from("travel_sale_financial_sheets")
                  .update({ ...mergedPatch, updated_at: nowSyncIso })
                  .eq("id", existingSheet.id);
              }
            }
          } else {
            let { error: sheetErr } = await supabase
              .from("travel_sale_financial_sheets")
              .insert({
                ...sheetPayload,
                sync_source: input.sourceKind,
                last_synced_at: nowSyncIso,
                last_synced_snapshot: sheetPayload,
              });
            if (sheetErr && /sync_source|last_synced_at|last_synced_snapshot/i.test(sheetErr.message)) {
              const retry = await supabase
                .from("travel_sale_financial_sheets")
                .insert(sheetPayload);
              sheetErr = retry.error;
            }
            if (sheetErr) {
              errors.push({
                id: item.id,
                reason: `travel_sale_financial_sheets: ${sheetErr.message}`,
              });
            }
          }
        }

        // 7. Boletos e Parcelas (travel_trip_installment_boletos)
        if (item.boletos && item.boletos.length > 0) {
          const totalInst = Math.max(
            item.boletos.length,
            ...item.boletos.map((b) => b.totalParcelas || 0),
          );
          for (let bIdx = 0; bIdx < item.boletos.length; bIdx++) {
            const b = item.boletos[bIdx];
            const instNum = b.numeroParcela || bIdx + 1;
            const dueIso = normalizeBrDateToIso(b.vencimento) || departureIso || saleDateIso;
            const amountCents = parseBrlToCents(b.valor);
            const boletoRow = {
              store_id: input.storeId,
              trip_id: tripId,
              installment_number: instNum,
              total_installments: totalInst,
              due_date: dueIso,
              amount_cents: amountCents,
              currency: "BRL",
              operator_slug: itemOpCode,
              payment_channel: normalizeBoletoPaymentChannel(b.canalPagamento || item.formaPagto, itemOpCode),
              boleto_pdf_url: (b.pdfUrl || "").trim() || null,
              digitable_line: (b.linhaDigitavel || "").trim() || null,
              pix_copia_e_cola: (b.pixCopiaECola || "").trim() || null,
              external_payment_link: (b.linkPagamento || b.pdfUrl || "").trim() || null,
              status: normalizeBoletoStatus(b.status),
              customer_notes: b.bancoEmissor ? `Banco: ${b.bancoEmissor} · Reserva #${item.id}` : `Reserva #${item.id}`,
              updated_at: new Date().toISOString(),
            };

            try {
              const tableApi: any = supabase.from("travel_trip_installment_boletos");
              if (typeof tableApi?.upsert === "function") {
                const { error: bolErr } = await tableApi.upsert(boletoRow, {
                  onConflict: "trip_id,installment_number",
                });
                if (!bolErr) boletosUpserted++;
              } else {
                const { data: existingBol } = await supabase
                  .from("travel_trip_installment_boletos")
                  .select("id")
                  .eq("trip_id", tripId)
                  .eq("installment_number", instNum)
                  .limit(1)
                  .maybeSingle();
                if (existingBol?.id) {
                  await supabase
                    .from("travel_trip_installment_boletos")
                    .update(boletoRow)
                    .eq("id", existingBol.id);
                } else {
                  await supabase.from("travel_trip_installment_boletos").insert(boletoRow);
                }
                boletosUpserted++;
              }
            } catch (bolErr: any) {
              errors.push({ id: item.id, reason: `travel_trip_installment_boletos: ${bolErr?.message || "erro"}` });
            }
          }
        }

        // 8. Contratos, Vouchers e Documentos Oficiais (travel_trip_official_documents)
        if (item.documentos && item.documentos.length > 0) {
          for (const doc of item.documentos) {
            const pdfUrl = (doc.url || "").trim();
            if (!pdfUrl) continue;
            const category = normalizeOfficialDocCategory(doc.categoria, doc.titulo, pdfUrl);
            const title = (doc.titulo || "Documento da Reserva").trim().slice(0, 180);

            try {
              const { data: existingDoc } = await supabase
                .from("travel_trip_official_documents")
                .select("id")
                .eq("trip_id", tripId)
                .eq("original_pdf_url", pdfUrl)
                .limit(1)
                .maybeSingle();

              if (!existingDoc?.id) {
                const { error: docErr } = await supabase
                  .from("travel_trip_official_documents")
                  .insert({
                    store_id: input.storeId,
                    trip_id: tripId,
                    doc_category: category,
                    operator_name: itemOpCode.toUpperCase(),
                    reservation_code: item.localizador || item.id,
                    hotel_confirmation_id: category === "hotel_voucher" ? (doc.codigoConfirmacao || item.localizador || null) : null,
                    transfer_confirmation_id: category === "transfer_voucher" ? (doc.codigoConfirmacao || item.localizador || null) : null,
                    title,
                    original_pdf_url: pdfUrl,
                    ocr_extracted_json: {
                      source: input.sourceKind || "browser_extension",
                      reservation_id: item.id,
                      operator_code: itemOpCode,
                    },
                    cancellation_rules_text: item.regrasCancelamento || null,
                    emergency_phone_24h: item.emergencia24h || null,
                    is_visible_to_client: true,
                  });
                if (!docErr) documentsUpserted++;
              }
            } catch (docErr: any) {
              errors.push({ id: item.id, reason: `travel_trip_official_documents: ${docErr?.message || "erro"}` });
            }
          }
        }
      }

      totalPaxCount += Math.max(1, resolvedTravelers.length);
    } catch (err: any) {
      errors.push({ id: item.id, reason: err?.message || "Erro inesperado na reconciliação" });
    }
  }

  for (const opCode of touchedOperators) {
    await supabase
      .from("travel_operator_integrations")
      .update({
        last_sync_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("store_id", input.storeId)
      .eq("provider_code", opCode);
  }

  return {
    success:
      errors.length === 0 ||
      processedCount > 0 ||
      reconciledTripsCount > 0 ||
      updatedTripsCount > 0,
    operatorCode: defaultOpCode,
    totalReceived: input.items.length,
    newProcessed: processedCount,
    reconciledTripsCount,
    updatedTripsCount,
    reconciledCustomersCount,
    reusedCustomersCount,
    reconciledLeadsCount,
    boletosUpserted,
    documentsUpserted,
    totalPax: totalPaxCount,
    errors,
    timestamp: new Date().toISOString(),
  };
}
