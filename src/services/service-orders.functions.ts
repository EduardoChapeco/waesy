/**
 * service-orders.functions.ts — BFF Server Functions para Ordens de Serviço (OS)
 * Para oficinas mecânicas, marcenarias, assistências técnicas e serviços especializados.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import {
  getServerIdentity,
  assertStoreAccess,
  assertWorkspaceModulePermission,
} from "@/lib/server-access";
import { isMissingSchemaObjectError } from "@/lib/booking/belasis-booking-rules";
import { assertStoreEntitlement } from "@/lib/architecture/module-plan-governance";
import { buildUnifiedDomainIntelligence } from "@/lib/compliance/domain-intelligence-engine";
import {
  calculateHomeServiceTravelFeeCents,
  resolveNicheExecutionDocumentKind,
  type HomeServicePolicyConfig,
} from "@/lib/booking/home-service-rules";
import { publishDomainEvent } from "./domain-events.functions";

// ============================================================
// Schemas
// ============================================================

const serviceOrderPartSchema = z.object({
 variant_id: z.string().uuid().optional(),
 name: z.string(),
 quantity: z.number().int().positive(),
 unit_price_cents: z.number().int().nonnegative(),
});

const inspectionChecklistItemSchema = z.object({
 item: z.string().min(1),
 ok: z.boolean().default(true),
 note: z.string().optional(),
});

const serviceAddressSchema = z.object({
  street: z.string().optional(),
  number: z.string().optional(),
  complement: z.string().optional(),
  neighborhood: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zip_code: z.string().optional(),
  reference: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

export const createServiceOrderSchema = z.object({
 store_id: z.string().uuid(),
 location_id: z.string().uuid().optional().nullable(),
 client_name: z.string().min(3, "Nome do cliente obrigatório"),
 client_phone: z.string().min(8, "Telefone obrigatório"),
 equipment_name: z.string().min(2, "Equipamento/Veículo obrigatório"),
 serial_number: z.string().optional(),
 reported_issue: z.string().min(5, "Defeito relatado obrigatório"),
 technical_diagnosis: z.string().optional(),
 niche_id: z.string().optional(),
 vehicle_plate: z.string().optional().nullable(),
 vehicle_brand_model: z.string().optional().nullable(),
 vehicle_year: z.number().int().min(1900).max(2100).optional().nullable(),
 odometer_km: z.number().int().nonnegative().optional().nullable(),
 chassis_vin: z.string().optional().nullable(),
 inspection_checklist: z.array(inspectionChecklistItemSchema).default([]),
 assigned_technician_id: z.string().uuid().optional().nullable(),
 estimated_delivery_at: z.string().optional().nullable(),
 parts_used: z.array(serviceOrderPartSchema).default([]),
 labor_cost_cents: z.number().int().nonnegative().default(0),
 parts_cost_cents: z.number().int().nonnegative().default(0),
 modality: z.enum(["in_store", "at_home", "online"]).optional().default("in_store"),
 service_address: serviceAddressSchema.optional().nullable(),
 distance_km: z.number().nonnegative().optional().nullable(),
 travel_fee_cents: z.number().int().nonnegative().optional().default(0),
 appointment_id: z.string().uuid().optional().nullable(),
});

export const updateServiceOrderSchema = z.object({
 order_id: z.string().uuid(),
 equipment_name: z.string().min(2).optional(),
 serial_number: z.string().optional().nullable(),
 reported_issue: z.string().min(3).optional(),
 technical_diagnosis: z.string().optional().nullable(),
 vehicle_plate: z.string().optional().nullable(),
 vehicle_brand_model: z.string().optional().nullable(),
 vehicle_year: z.number().int().min(1900).max(2100).optional().nullable(),
 odometer_km: z.number().int().nonnegative().optional().nullable(),
 chassis_vin: z.string().optional().nullable(),
 inspection_checklist: z.array(inspectionChecklistItemSchema).optional(),
 assigned_technician_id: z.string().uuid().optional().nullable(),
 estimated_delivery_at: z.string().optional().nullable(),
 parts_used: z.array(serviceOrderPartSchema).optional(),
 labor_cost_cents: z.number().int().nonnegative().optional(),
 parts_cost_cents: z.number().int().nonnegative().optional(),
 modality: z.enum(["in_store", "at_home", "online"]).optional(),
 service_address: serviceAddressSchema.optional().nullable(),
 distance_km: z.number().nonnegative().optional().nullable(),
 travel_fee_cents: z.number().int().nonnegative().optional(),
 appointment_id: z.string().uuid().optional().nullable(),
});

// ============================================================
// Server Functions
// ============================================================

/**
 * 1. Lista Ordens de Serviço da loja
 */
export const listServiceOrders = createServerFn({ method: "GET" })
 .validator(
 z.object({
 store_id: z.string().uuid(),
 status: z.string().optional(),
 location_id: z.string().uuid().optional().nullable(),
 }),
 )
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity);
 if (data.location_id) {
   const { assertLocationAccess } = await import("@/lib/server-access");
   assertLocationAccess(identity, data.location_id);
 }

 const supabase = getServerClient();
 let query = supabase
 .from("service_orders")
 .select("*")
 .eq("store_id", identity.store_id)
 .order("created_at", { ascending: false });

 if (data.location_id) {
   query = query.eq("location_id", data.location_id);
 }

 if (data.status && data.status !== "all") {
 query = query.eq("status", data.status);
 }

 const { data: orders, error } = await query;
 if (error) throw new Error(`Falha ao listar OS: ${error.message}`);
 return orders || [];
 });

/**
 * 2. Cria nova Ordem de Serviço
 */
export const createServiceOrder = createServerFn({ method: "POST" })
 .validator(createServiceOrderSchema)
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity);

 const supabase = getServerClient();

 const { data: storeRow } = await supabase
 .from("stores")
 .select(
 "id, name, slug, is_platform_root, plan_tier, subscription_status, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, quota_overrides, settings"
 )
 .eq("id", identity.store_id)
 .maybeSingle();

 if (storeRow) {
 assertStoreEntitlement(storeRow, { capability: "service_orders" });
 }

 let travelFeeCents = 0;
 if (data.modality === "at_home") {
 const storeHomePolicy = ((storeRow?.settings as Record<string, any> | null)?.home_service || {}) as Partial<HomeServicePolicyConfig>;
 const canOverrideFee = ["owner", "admin", "manager", "gerente", "platform_admin", "master"].includes(
 String(identity.role || "").toLowerCase(),
 );
 if (data.travel_fee_cents && data.travel_fee_cents > 0 && canOverrideFee) {
 travelFeeCents = Math.max(0, Math.round(data.travel_fee_cents));
 } else if (data.distance_km != null && Number.isFinite(data.distance_km)) {
 const calc = calculateHomeServiceTravelFeeCents({
 distanceKm: data.distance_km,
 orderSubtotalCents: (data.parts_cost_cents || 0) + (data.labor_cost_cents || 0),
 storePolicy: storeHomePolicy,
 });
 if (!calc.allowed) {
 throw new Error(calc.reason || "Atendimento in-loco fora do raio permitido.");
 }
 travelFeeCents = calc.feeCents;
 } else {
 travelFeeCents = Math.max(0, Math.round(Number(storeHomePolicy.baseFeeCents || 0)));
 }
 }
 const totalCostCents = (data.parts_cost_cents || 0) + (data.labor_cost_cents || 0) + travelFeeCents;

 const resolvedNicheId = data.niche_id || storeRow?.primary_niche_id || "services";
 const autoChecklist =
 Array.isArray(data.inspection_checklist) && data.inspection_checklist.length > 0
 ? data.inspection_checklist
 : buildUnifiedDomainIntelligence({
 nicheId: resolvedNicheId,
 serviceName: data.equipment_name,
 referenceDate: data.estimated_delivery_at || null,
 }).checklistItems.map((c) => ({
 item: c.label,
 ok: c.done,
 }));

 const baseInsertPayload = {
 store_id: identity.store_id,
 location_id: data.location_id || null,
 client_name: data.client_name,
 client_phone: data.client_phone,
 equipment_name: data.equipment_name,
 serial_number: data.serial_number || null,
 reported_issue: data.reported_issue,
 technical_diagnosis: data.technical_diagnosis || null,
 niche_id: data.niche_id || storeRow?.primary_niche_id || null,
 vehicle_plate: data.vehicle_plate || null,
 vehicle_brand_model: data.vehicle_brand_model || null,
 vehicle_year: data.vehicle_year ?? null,
 odometer_km: data.odometer_km ?? null,
 chassis_vin: data.chassis_vin || null,
 inspection_checklist: autoChecklist,
 assigned_technician_id: data.assigned_technician_id || null,
 estimated_delivery_at: data.estimated_delivery_at || null,
 parts_used: data.parts_used,
 labor_cost_cents: data.labor_cost_cents,
 parts_cost_cents: data.parts_cost_cents,
 total_cost_cents: totalCostCents,
 status: "draft",
 };

 let { data: os, error } = await supabase
 .from("service_orders")
 .insert({
 ...baseInsertPayload,
 modality: data.modality || "in_store",
 service_address: data.modality === "at_home" ? (data.service_address || null) : null,
 distance_km: data.modality === "at_home" ? (data.distance_km ?? null) : null,
 travel_fee_cents: travelFeeCents,
 appointment_id: data.appointment_id || null,
 })
 .select()
 .single();

 if (error && isMissingSchemaObjectError(error)) {
 const fallback = await supabase
 .from("service_orders")
 .insert(baseInsertPayload)
 .select()
 .single();
 os = fallback.data;
 error = fallback.error;
 }

 if (error) throw new Error(`Falha ao abrir OS: ${error.message}`);

 await publishDomainEvent({
 eventName: "service_order.opened",
 entityType: "service_order",
 entityId: (os as any).id,
 storeId: identity.store_id,
 title: `OS aberta: ${data.equipment_name}`,
 description: `Cliente ${data.client_name} · ${autoChecklist.length} item(ns) de checklist`,
 }).catch(() => null);

 return os;
 });

/**
 * 2.1 Atualiza dados técnicos, veículo, checklist e valores de uma OS
 */
export const updateServiceOrder = createServerFn({ method: "POST" })
 .validator(updateServiceOrderSchema)
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity);

 const supabase = getServerClient();
 let existingRes = await supabase
 .from("service_orders")
 .select("id, store_id, labor_cost_cents, parts_cost_cents, travel_fee_cents, modality")
 .eq("id", data.order_id)
 .eq("store_id", identity.store_id)
 .maybeSingle();

 if (existingRes.error && isMissingSchemaObjectError(existingRes.error)) {
 existingRes = await supabase
 .from("service_orders")
 .select("id, store_id, labor_cost_cents, parts_cost_cents")
 .eq("id", data.order_id)
 .eq("store_id", identity.store_id)
 .maybeSingle() as any;
 }

 const { data: existing, error: fetchErr } = existingRes;

 if (fetchErr || !existing) {
 throw new Error("Ordem de serviço não encontrada.");
 }

 const laborCost = data.labor_cost_cents ?? existing.labor_cost_cents ?? 0;
 const partsCost = data.parts_cost_cents ?? existing.parts_cost_cents ?? 0;
 const effectiveModality = data.modality ?? (existing as any).modality ?? "in_store";
 const canOverrideFee = ["owner", "admin", "manager", "gerente", "platform_admin", "master"].includes(
 String(identity.role || "").toLowerCase(),
 );
 const travelFee =
 effectiveModality === "at_home"
 ? data.travel_fee_cents !== undefined && canOverrideFee
 ? Math.max(0, Math.round(data.travel_fee_cents))
 : Math.max(0, Number((existing as any).travel_fee_cents ?? 0))
 : 0;

 const patch: Record<string, any> = {
 updated_at: new Date().toISOString(),
 total_cost_cents: laborCost + partsCost + travelFee,
 };
 if (data.equipment_name !== undefined) patch.equipment_name = data.equipment_name;
 if (data.serial_number !== undefined) patch.serial_number = data.serial_number;
 if (data.reported_issue !== undefined) patch.reported_issue = data.reported_issue;
 if (data.technical_diagnosis !== undefined) patch.technical_diagnosis = data.technical_diagnosis;
 if (data.vehicle_plate !== undefined) patch.vehicle_plate = data.vehicle_plate;
 if (data.vehicle_brand_model !== undefined) patch.vehicle_brand_model = data.vehicle_brand_model;
 if (data.vehicle_year !== undefined) patch.vehicle_year = data.vehicle_year;
 if (data.odometer_km !== undefined) patch.odometer_km = data.odometer_km;
 if (data.chassis_vin !== undefined) patch.chassis_vin = data.chassis_vin;
 if (data.inspection_checklist !== undefined) patch.inspection_checklist = data.inspection_checklist;
 if (data.assigned_technician_id !== undefined) patch.assigned_technician_id = data.assigned_technician_id;
 if (data.estimated_delivery_at !== undefined) patch.estimated_delivery_at = data.estimated_delivery_at;
 if (data.parts_used !== undefined) patch.parts_used = data.parts_used;
 if (data.labor_cost_cents !== undefined) patch.labor_cost_cents = data.labor_cost_cents;
 if (data.parts_cost_cents !== undefined) patch.parts_cost_cents = data.parts_cost_cents;

 const inLocoPatch: Record<string, any> = {};
 if (data.modality !== undefined) inLocoPatch.modality = data.modality;
 if (data.service_address !== undefined) inLocoPatch.service_address = effectiveModality === "at_home" ? data.service_address : null;
 if (data.distance_km !== undefined) inLocoPatch.distance_km = effectiveModality === "at_home" ? data.distance_km : null;
 if (data.travel_fee_cents !== undefined || data.modality !== undefined) inLocoPatch.travel_fee_cents = travelFee;
 if (data.appointment_id !== undefined) inLocoPatch.appointment_id = data.appointment_id;

 let { data: updated, error } = await supabase
 .from("service_orders")
 .update({ ...patch, ...inLocoPatch })
 .eq("id", data.order_id)
 .eq("store_id", identity.store_id)
 .select()
 .single();

 if (error && isMissingSchemaObjectError(error)) {
 const fallback = await supabase
 .from("service_orders")
 .update(patch)
 .eq("id", data.order_id)
 .eq("store_id", identity.store_id)
 .select()
 .single();
 updated = fallback.data;
 error = fallback.error;
 }

 if (error) throw new Error(`Falha ao atualizar OS: ${error.message}`);
 return updated;
 });

/**
 * 3. Atualiza status de uma Ordem de Serviço
 */
export const updateServiceOrderStatus = createServerFn({ method: "POST" })
 .validator(
 z.object({
 order_id: z.string().uuid(),
 status: z.enum([
 "draft",
 "waiting_approval",
 "in_repair",
 "ready_for_pickup",
 "delivered",
 "completed",
 "cancelled",
 ]),
 technical_diagnosis: z.string().optional(),
 }),
 )
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity);

 const supabase = getServerClient();

 // 1. Obter estado atual da OS para validar posse e verificar se já foi entregue/concluída
 const { data: currentOs, error: fetchErr } = await supabase
 .from("service_orders")
 .select("id, status, parts_used, store_id, assigned_technician_id, labor_cost_cents, total_cost_cents, client_name, equipment_name")
 .eq("id", data.order_id)
 .eq("store_id", identity.store_id)
 .maybeSingle();

 if (fetchErr || !currentOs) {
 throw new Error("Ordem de serviço não encontrada ou acesso não autorizado.");
 }

 const isConclusionStatus = data.status === "delivered" || data.status === "completed";
 const wasAlreadyConcluded = currentOs.status === "delivered" || currentOs.status === "completed";

 if (isConclusionStatus && !wasAlreadyConcluded) {
   await assertWorkspaceModulePermission(identity, "comandas", "finalize");
 }

 // 2. Atualizar status e diagnóstico técnico
 const { data: os, error } = await supabase
 .from("service_orders")
 .update({
 status: data.status,
 ...(data.technical_diagnosis ? { technical_diagnosis: data.technical_diagnosis } : {}),
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.order_id)
 .eq("store_id", identity.store_id)
 .select()
 .single();

 if (error) throw new Error(`Falha ao atualizar status da OS: ${error.message}`);

 // 3. Dedução de peças com idempotência estrita (apenas na transição para entregue/concluída)
 if (isConclusionStatus && !wasAlreadyConcluded && os?.parts_used && Array.isArray(os.parts_used)) {
 const { data: existingDeductions } = await supabase
 .from("stock_movements")
 .select("id")
 .eq("store_id", identity.store_id)
 .eq("reference_type", "service_order")
 .eq("reference_id", data.order_id)
 .limit(1);

 const alreadyDeducted = Boolean(existingDeductions && existingDeductions.length > 0);

 if (!alreadyDeducted) {
 for (const part of os.parts_used as any[]) {
 if (part.variant_id && part.quantity > 0) {
 try {
 const { data: variant } = await supabase
 .from("product_variants")
 .select("id, stock_on_hand, products!inner(store_id)")
 .eq("id", part.variant_id)
 .eq("products.store_id", identity.store_id)
 .maybeSingle();

 if (!variant) continue;

 const prevStock = variant?.stock_on_hand ?? 0;
 const newStock = Math.max(0, prevStock - part.quantity);

 await supabase.from("stock_movements").insert({
 store_id: identity.store_id,
 variant_id: variant.id,
 movement_type: "sale",
 qty: -part.quantity,
 reference_type: "service_order",
 reference_id: data.order_id,
 channel_origin: "workspace_services",
 channel_source: "service_order",
 note: `Consumo de peça na OS #${data.order_id.slice(0, 8)} (${part.name || "Peça/Insumo"})`,
 actor_id: identity.id,
 created_at: new Date().toISOString(),
 });

 const { error: variantStockErr } = await supabase
 .from("product_variants")
 .update({ stock_on_hand: newStock, updated_at: new Date().toISOString() })
 .eq("id", variant.id);
 if (variantStockErr) {
 console.warn(`[service-orders] Falha ao atualizar stock_on_hand de ${variant.id}:`, variantStockErr.message);
 }
 } catch (stockErr) {
 console.warn(`[service-orders] Erro ao consumir estoque de ${part.name}:`, stockErr);
 }
 }
 }
 }
 }

 // 4. Propagação de comissão técnica na conclusão / estorno no cancelamento
 const technicianId = (os as any)?.assigned_technician_id || (currentOs as any)?.assigned_technician_id;
 const osGrossCents = Number(
   (os as any)?.total_cost_cents ?? (os as any)?.labor_cost_cents ?? (currentOs as any)?.total_cost_cents ?? 0,
 );
 const nowIso = new Date().toISOString();

 // 3B. Propagação financeira/DRE, Caixa, Ledger SHA-256 e Auditoria na conclusão da OS
 if (isConclusionStatus && !wasAlreadyConcluded && osGrossCents > 0) {
   const osLabel = `OS #${data.order_id.slice(0, 8)} — ${(currentOs as any)?.equipment_name || "Serviço Técnico"}`;

   // Caixa aberto (se houver turno ativo)
   try {
     const [{ data: openRegister }, { data: existingCashEntry }] = await Promise.all([
       supabase
         .from("cash_registers")
         .select("id, opened_by")
         .eq("store_id", identity.store_id)
         .eq("status", "open")
         .order("opened_at", { ascending: false })
         .limit(1)
         .maybeSingle(),
       supabase
         .from("cash_register_entries")
         .select("id")
         .eq("external_reference_id", data.order_id)
         .eq("channel_source", "service_orders")
         .limit(1)
         .maybeSingle(),
     ]);

     if (openRegister && !existingCashEntry?.id) {
       const { error: cashErr } = await supabase.from("cash_register_entries").insert({
         cash_register_id: openRegister.id,
         order_id: null,
         amount_cents: osGrossCents,
         entry_type: "sale",
         payment_method: "other",
         notes: `${osLabel} (${(currentOs as any)?.client_name || "Cliente"})`,
         created_by: identity.id || openRegister.opened_by,
         channel_source: "service_orders",
         marketplace_fee_cents: 0,
         net_payout_cents: osGrossCents,
         external_reference_id: data.order_id,
         created_at: nowIso,
       });
       if (cashErr) {
         console.error("[service-orders] cash_register_entries insert error:", cashErr);
       }
     }
   } catch (cashErr: any) {
     console.warn("[service-orders] cash register entry warning:", cashErr?.message);
   }

   // DRE canônico (financial_transactions) — idempotente por [os:<id>]
   const osMarker = `[os:${data.order_id}]`;
   const { data: existingFinTx } = await supabase
     .from("financial_transactions")
     .select("id")
     .eq("store_id", identity.store_id)
     .ilike("description", `%${osMarker}%`)
     .limit(1)
     .maybeSingle();

   if (!existingFinTx?.id) {
     const { error: finErr } = await supabase.from("financial_transactions").insert({
       store_id: identity.store_id,
       type: "revenue_pos_sale",
       order_id: null,
       category: "Ordens de Serviço",
       description: `${osLabel} — ${(currentOs as any)?.client_name || "Cliente"} ${osMarker}`,
       amount_cents: osGrossCents,
       reference_date: nowIso.slice(0, 10),
       created_by: identity.id,
     });
     if (finErr) {
       console.error("[service-orders] financial_transactions insert error:", finErr);
       throw new Error("Falha ao lançar receita da OS no DRE.");
     }
   }

   // Ledger criptográfico SHA-256
   try {
     const { recordLedgerEntryCore } = await import("@/services/immutable-ledger.functions");
     await recordLedgerEntryCore({
       transactionType: "booking_payment",
       amountCents: osGrossCents,
       storeId: identity.store_id,
       referenceEntityType: "service_order",
       referenceEntityId: data.order_id,
       idempotencyKey: `service_order_checkout:${data.order_id}`,
       actorId: identity.id,
       actorRole: identity.role ?? "manager",
       metadata: {
         equipment_name: (currentOs as any)?.equipment_name || null,
         client_name: (currentOs as any)?.client_name || null,
         status: data.status,
       },
     });
   } catch (ledgerErr: any) {
     console.error("[service-orders] ledger imutável warning:", ledgerErr?.message);
   }

   // Trilha de auditoria de comanda (defensiva caso migration pendente)
   try {
     const auditRes = await supabase.from("comanda_audit_logs").insert({
       store_id: identity.store_id,
       action: "checkout",
       actor_id: identity.id,
       actor_role: identity.role || null,
       amount_cents: osGrossCents,
       metadata: {
         source: "service_order",
         service_order_id: data.order_id,
         status: data.status,
       },
     });
     if (auditRes.error && !isMissingSchemaObjectError(auditRes.error)) {
       console.error("[service-orders] comanda_audit_logs insert error:", auditRes.error);
     }
   } catch (auditErr: any) {
     console.warn("[service-orders] comanda_audit_logs warning:", auditErr?.message);
   }
 }

 if (isConclusionStatus && !wasAlreadyConcluded && technicianId) {
   try {
     const { recordTransactionalCommissionServer } = await import("@/services/commission-orchestrator.server");
     await recordTransactionalCommissionServer(supabase, {
       storeId: identity.store_id,
       employeeId: technicianId,
       sourceType: "service_order",
       sourceId: data.order_id,
       grossBaseCents: osGrossCents,
       actorId: identity.id,
       actorRole: identity.role ?? "manager",
       idempotencyKey: `service_order:${data.order_id}:${technicianId}`,
       metadata: { status: data.status },
     });
   } catch (commErr) {
     console.warn("[service-orders] Falha ao propagar comissão da OS:", commErr);
   }
 } else if (data.status === "cancelled") {
   try {
     const { reverseTransactionalCommissionsServer } = await import("@/services/commission-orchestrator.server");
     await reverseTransactionalCommissionsServer(supabase, {
       storeId: identity.store_id,
       sourceType: "service_order",
       sourceId: data.order_id,
       reason: "Ordem de serviço cancelada.",
       actorId: identity.id,
       actorRole: identity.role ?? "manager",
     });
   } catch (revErr) {
     console.warn("[service-orders] Falha ao estornar comissão da OS:", revErr);
   }
 }

 return os;
 });

/**
 * 4. Converte um agendamento in-loco/técnico em Ordem de Serviço (OS) para nichos de OS.
 */
export const createServiceOrderFromAppointment = createServerFn({ method: "POST" })
  .validator(z.object({ appointment_id: z.string().uuid() }))
  .handler(async ({ data: { appointment_id } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity);
    const supabase = getServerClient();

    const { data: storeRow } = await supabase
      .from("stores")
      .select("id, primary_niche_id, settings")
      .eq("id", identity.store_id)
      .maybeSingle();

    const docKind = resolveNicheExecutionDocumentKind(storeRow || {});
    if (docKind !== "service_order") {
      throw new Error("Este nicho utiliza comanda de atendimento em vez de Ordem de Serviço.");
    }

    let apptRes = await supabase
      .from("booking_appointments")
      .select("id, store_id, location_id, guest_name, guest_phone, service_title, notes, price_cents, modality, service_address, distance_km, travel_fee_cents, booking_services(title, price_cents)")
      .eq("id", appointment_id)
      .eq("store_id", identity.store_id)
      .maybeSingle();

    if (apptRes.error && isMissingSchemaObjectError(apptRes.error)) {
      apptRes = (await supabase
        .from("booking_appointments")
        .select("id, store_id, location_id, guest_name, guest_phone, service_title, notes, price_cents, modality, booking_services(title, price_cents)")
        .eq("id", appointment_id)
        .eq("store_id", identity.store_id)
        .maybeSingle()) as any;
    }

    const { data: appt, error: apptErr } = apptRes;

    if (apptErr || !appt) {
      throw new Error("Agendamento não encontrado para conversão em OS.");
    }

    const travelFee = appt.modality === "at_home" ? Math.max(0, Number(appt.travel_fee_cents || 0)) : 0;
    const laborCost = Math.max(0, Number(appt.price_cents ?? (appt as any).booking_services?.price_cents ?? 0));
    const { data: createdOs, error: insertErr } = await supabase
      .from("service_orders")
      .insert({
        store_id: identity.store_id,
        location_id: appt.location_id || null,
        client_name: appt.guest_name || "Cliente",
        client_phone: appt.guest_phone || "0000000000",
        equipment_name: appt.service_title || (appt as any).booking_services?.title || "Atendimento Técnico",
        reported_issue: appt.notes || "Atendimento originado da agenda",
        niche_id: storeRow?.primary_niche_id || "services",
        labor_cost_cents: laborCost,
        parts_cost_cents: 0,
        travel_fee_cents: travelFee,
        total_cost_cents: laborCost + travelFee,
        modality: appt.modality || "in_store",
        service_address: appt.modality === "at_home" ? (appt.service_address || null) : null,
        distance_km: appt.modality === "at_home" ? (appt.distance_km ?? null) : null,
        appointment_id: appt.id,
        status: "draft",
      })
      .select()
      .single();

    if (insertErr) throw new Error(`Falha ao converter agendamento em OS: ${insertErr.message}`);
    return createdOs;
  });
