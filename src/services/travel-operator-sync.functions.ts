import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { requireManager, requireStaff } from "@/lib/server-access";
import { normalizeOperatorDocument, OperatorCodeSchema } from "@/lib/travel-operator-sync";

export const IntegrationInputSchema = z.object({
  providerCode: OperatorCodeSchema,
  displayName: z.string().trim().min(2).max(120),
  supplierId: z.string().uuid().optional().nullable(),
  capabilities: z.record(z.boolean()).default({}),
  config: z.record(z.string()).default({}),
  status: z.enum(["active", "paused", "error"]).default("active"),
});

export const listTravelOperatorIntegrations = createServerFn({ method: "GET" }).handler(
  async () => {
    const identity = await requireManager();
    const supabase = getServerClient();
    const { data, error } = await supabase
      .from("travel_operator_integrations")
      .select(
        "id, provider_code, display_name, supplier_id, adapter_kind, adapter_version, capabilities, status, last_sync_at, updated_at",
      )
      .eq("store_id", identity.store_id)
      .order("display_name");
    if (error) throw new Error(`Não foi possível listar operadoras: ${error.message}`);
    return data || [];
  },
);

export const saveTravelOperatorIntegration = createServerFn({ method: "POST" })
  .validator(IntegrationInputSchema)
  .handler(async ({ data }) => {
    const {
      providerCode,
      displayName,
      supplierId = null,
      capabilities = {},
      config = {},
      status = "active",
    } = data ?? {};
    const identity = await requireManager();
    const supabase = getServerClient();
    const { data: row, error } = await supabase
      .from("travel_operator_integrations")
      .upsert(
        {
          store_id: identity.store_id,
          supplier_id: supplierId || null,
          provider_code: providerCode,
          display_name: displayName,
          adapter_kind: "document",
          adapter_version: "travel-operator-v1",
          capabilities: capabilities,
          config_payload: config,
          status: status,
          created_by_profile_id: identity.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_id,provider_code" },
      )
      .select(
        "id, provider_code, display_name, supplier_id, adapter_kind, adapter_version, capabilities, status, last_sync_at, updated_at",
      )
      .single();
    if (error) throw new Error(`Não foi possível salvar a operadora: ${error.message}`);
    return row;
  });

export const ListTravelOperatorSyncRunsSchema = z
  .object({
    status: z.string().optional(),
    limit: z.number().int().min(1).max(200).default(100),
  })
  .default({});

export const listTravelOperatorSyncRuns = createServerFn({ method: "GET" })
  .validator(ListTravelOperatorSyncRunsSchema)
  .handler(async ({ data }) => {
    const { status = undefined, limit = 100 } = data ?? {};
    const identity = await requireStaff();
    const supabase = getServerClient();
    let query = supabase
      .from("travel_operator_sync_runs")
      .select(
        "id, source_ingestion_id, source_kind, operator_code, adapter_version, status, error_message, created_at, completed_at",
      )
      .eq("store_id", identity.store_id)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (status) query = query.eq("status", status);
    const { data: rows, error } = await query;
    if (error) throw new Error(`Não foi possível listar sincronizações: ${error.message}`);
    return rows || [];
  });

export const SyncTravelDocumentSchema = z.object({ ingestionId: z.string().uuid() });

export const syncTravelDocumentToOperatorCanonical = createServerFn({ method: "POST" })
  .validator(SyncTravelDocumentSchema)
  .handler(async ({ data }) => {
    const { ingestionId } = data ?? {};
    const identity = await requireStaff();
    const supabase = getServerClient();
    const { data: ingestion, error: ingestionError } = await supabase
      .from("travel_document_ingestions")
      .select("id, store_id, source_kind, extraction, extraction_status, review_status")
      .eq("id", ingestionId)
      .eq("store_id", identity.store_id)
      .single();
    if (ingestionError || !ingestion) throw new Error("Ingestão não encontrada nesta agência.");

    const canonical = normalizeOperatorDocument({
      sourceKind: ingestion.source_kind,
      ingestionId: ingestion.id,
      extraction: ingestion.extraction,
    });
    const idempotencyKey = `operator-sync:${identity.store_id}:${ingestion.id}`;
    const { data: existing } = await supabase
      .from("travel_operator_sync_runs")
      .select("id, status, operator_code, normalized_payload")
      .eq("store_id", identity.store_id)
      .eq("source_ingestion_id", ingestion.id)
      .maybeSingle();
    if (existing) return { success: true, replayed: true, run: existing };

    const { data: integration } = await supabase
      .from("travel_operator_integrations")
      .select("id")
      .eq("store_id", identity.store_id)
      .eq("provider_code", canonical.operator.code)
      .maybeSingle();

    const requiresReview =
      ingestion.extraction_status !== "approved" && ingestion.extraction_status !== "applied";
    const runStatus = requiresReview ? "review_required" : "ready";
    const { data: run, error: runError } = await supabase
      .from("travel_operator_sync_runs")
      .insert({
        store_id: identity.store_id,
        integration_id: integration?.id || null,
        source_ingestion_id: ingestion.id,
        source_kind: ingestion.source_kind,
        operator_code: canonical.operator.code,
        adapter_version: canonical.schema_version,
        idempotency_key: idempotencyKey,
        status: runStatus,
        normalized_payload: canonical,
        created_by_profile_id: identity.id,
        completed_at: new Date().toISOString(),
      })
      .select("id, status, operator_code, normalized_payload, created_at, completed_at")
      .single();
    if (runError || !run)
      throw new Error(
        `Não foi possível registrar a sincronização: ${runError?.message || "run ausente"}`,
      );

    const { error: ingestionUpdateError } = await supabase
      .from("travel_document_ingestions")
      .update({
        operator_code: canonical.operator.code,
        normalized_payload: canonical,
        canonical_status: runStatus,
        sync_run_id: run.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ingestion.id)
      .eq("store_id", identity.store_id);
    if (ingestionUpdateError)
      throw new Error(
        `Sincronização criada, mas ingestão não atualizada: ${ingestionUpdateError.message}`,
      );

    await supabase.from("travel_timeline_events").insert({
      store_id: identity.store_id,
      lead_id: null,
      proposal_id: null,
      budget_id: null,
      sale_id: null,
      trip_id: null,
      event_type: "operator.document_synchronized",
      actor_profile_id: identity.id,
      correlation_id: idempotencyKey,
      payload: {
        run_id: run.id,
        ingestion_id: ingestion.id,
        operator_code: canonical.operator.code,
        status: runStatus,
      },
    });

    return { success: true, replayed: false, run };
  });

export const IngestOperatorSyncBatchSchema = z.object({
  operatorCode: OperatorCodeSchema,
  items: z.array(
    z.object({
      id: z.string().min(1),
      status: z.string().default("Confirmada"),
      criacao: z.string().optional().default(""),
      checkIn: z.string().optional().default(""),
      checkOut: z.string().optional().default(""),
      operatorSlug: z.string().optional(),
      destino: z.string().optional().default(""),
      localizador: z.string().optional().default(""),
      valorTotal: z.string().optional().default("0,00"),
      taxas: z.string().optional().default("0,00"),
      impostos: z.string().optional().default("0,00"),
      comissao: z.string().optional().default("0,00"),
      contato: z.string().optional().default(""),
      email: z.string().optional().default(""),
      telefone: z.string().optional().default(""),
      hotel: z.string().optional().default(""),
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
      passageiros: z
        .array(
          z.object({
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
          }),
        )
        .default([]),
      voos: z.array(z.record(z.any())).optional().default([]),
      hoteis: z.array(z.record(z.any())).optional().default([]),
      transfers: z.array(z.record(z.any())).optional().default([]),
      passeios: z.array(z.record(z.any())).optional().default([]),
      seguros: z.array(z.record(z.any())).optional().default([]),
      boletos: z
        .array(
          z.object({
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
          }),
        )
        .optional()
        .default([]),
      documentos: z
        .array(
          z.object({
            categoria: z.string().optional().default("operator_confirmation"),
            titulo: z.string().optional().default("Documento da Reserva"),
            url: z.string().optional().default(""),
            codigoConfirmacao: z.string().optional().default(""),
          }),
        )
        .optional()
        .default([]),
    }),
  ),
});

export const ingestOperatorSyncBatch = createServerFn({ method: "POST" })
  .validator(IngestOperatorSyncBatchSchema)
  .handler(async ({ data }) => {
    const { operatorCode, items = [] } = data ?? {};
    const identity = await requireStaff();
    const { reconcileOperatorSyncBatch } = await import("./travel-operator-sync.server");
    return reconcileOperatorSyncBatch({
      storeId: identity.store_id,
      createdByProfileId: identity.id,
      operatorCode,
      sourceKind: "csv_import",
      items,
    });
  });

export const ListImportedOperatorTripsSchema = z
  .object({
    limit: z.number().int().min(1).max(100).default(50),
  })
  .default({});

export const listImportedOperatorTrips = createServerFn({ method: "GET" })
  .validator(ListImportedOperatorTripsSchema)
  .handler(async ({ data }) => {
    const { limit = 50 } = data ?? {};
    const identity = await requireStaff();
    const supabase = getServerClient();

    const { data: trips, error } = await supabase
      .from("tourism_trips")
      .select(
        "id, trip_number, title, destination_city, travel_start_date, travel_end_date, total_cents, status, client_name, operator_name, created_at, updated_at",
      )
      .eq("store_id", identity.store_id)
      .ilike("trip_number", "OP-%")
      .order("updated_at", { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(`Não foi possível listar viagens importadas: ${error.message}`);
    }

    const rows = trips || [];
    if (rows.length === 0) return [];

    const tripIds = rows.map((t: any) => t.id);
    const [paxRes, bolRes, docRes] = await Promise.all([
      supabase.from("trip_passengers").select("trip_id").in("trip_id", tripIds),
      supabase.from("travel_trip_installment_boletos").select("trip_id").in("trip_id", tripIds),
      supabase.from("travel_trip_official_documents").select("trip_id").in("trip_id", tripIds),
    ]);

    const countBy = (arr: any[] | null | undefined) => {
      const m = new Map<string, number>();
      for (const item of arr || []) {
        if (item?.trip_id) m.set(item.trip_id, (m.get(item.trip_id) || 0) + 1);
      }
      return m;
    };

    const paxCount = countBy(paxRes.data);
    const bolCount = countBy(bolRes.data);
    const docCount = countBy(docRes.data);

    return rows.map((t: any) => ({
      ...t,
      passengers_count: paxCount.get(t.id) || 0,
      boletos_count: bolCount.get(t.id) || 0,
      documents_count: docCount.get(t.id) || 0,
    }));
  });





