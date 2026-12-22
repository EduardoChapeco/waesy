import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { resolveTenantStoreId } from "@/lib/server-access";
import { getServerIdentity, assertStoreAccess } from "@/lib/server-access";
import { getWorkingIntervalsForDate } from "@/services/store.functions";
import { sendWhatsAppNotification } from "./integrations.functions";
import { assertStoreEntitlement } from "@/lib/architecture/module-plan-governance";
import {
  calculateAppointmentCheckoutTotals,
  isMissingSchemaObjectError,
  isSlotBlockedByResourceBlock,
  resolveAppointmentCommissionBeneficiary,
  sanitizeClinicalAttachmentUrl,
  splitIntervalByBreak,
  type BookingTimeInterval,
} from "@/lib/booking/belasis-booking-rules";

// --- SCHEMAS ---

export const bookingServiceSchema = z.object({
 id: z.string().uuid(),
 store_id: z.string().uuid(),
 title: z.string(),
 description: z.string().nullable(),
 duration_minutes: z.number(),
 price_cents: z.number(),
 status: z.enum(["active", "archived"]),
});

export const createAppointmentSchema = z.object({
 service_id: z.string().uuid(),
 guest_name: z.string().min(2, "Nome é obrigatório"),
 guest_phone: z.string().min(10, "Telefone é obrigatório"),
 scheduled_at: z.string().datetime(),
 notes: z.string().optional(),
 pass_id: z.string().uuid().optional(),
 resource_id: z.string().uuid().optional(),
 location_id: z.string().uuid().optional().nullable(),
});

export const rescheduleAppointmentSchema = z.object({
  appointment_id: z.string().uuid(),
  new_scheduled_at: z.string().datetime(),
  new_resource_id: z.string().uuid().optional(),
  reason: z.string().optional(),
});

export const createManualAppointmentSchema = z.object({
  service_id: z.string().uuid(),
  resource_id: z.string().uuid().optional(),
  location_id: z.string().uuid().optional().nullable(),
  customer_id: z.string().uuid().optional().nullable(),
  guest_name: z.string().min(2, "Nome é obrigatório"),
  guest_phone: z.string().min(8, "Telefone é obrigatório"),
  scheduled_at: z.string().datetime(),
  duration_minutes: z.number().int().min(5).optional(),
  price_cents: z.number().int().min(0).optional(),
  payment_status: z.enum(["pay_at_location", "paid", "unpaid"]).default("pay_at_location"),
  payment_method: z.string().default("at_location"),
  notes: z.string().optional(),
  formula_notes: z.string().optional(),
  service_checklist: z.array(z.record(z.string(), z.unknown())).optional(),
  return_reminder_at: z.string().datetime().optional().nullable(),
  supplies_deducted: z.boolean().optional(),
  allow_overbooking: z.boolean().optional(),
  is_walk_in: z.boolean().optional(),
});

export const reconcilePastAppointmentsSchema = z.object({
  action: z.enum(["mark_completed", "mark_no_show"]),
  appointment_ids: z.array(z.string().uuid()).min(1),
});

// --- FUNCTIONS ---

/**
 * Consulta passes ativos do cliente logado para um serviço específico.
 */
export const listMyPassesForService = createServerFn({ method: "GET" })
 .validator(z.object({ service_id: z.string().uuid() }))
 .handler(async ({ data: { service_id } }) => {
 try {
 const identity = await getServerIdentity();
 if (!identity?.id) return [];

 const db = getServerClient();
 const { data: passes, error } = await db
 .from("customer_service_passes")
 .select(`
 id, package_id, total_credits, remaining_credits, expires_at, status,
 service_packages!inner (
 id, title, service_id
 )
 `)
 .eq("customer_id", identity.id)
 .eq("status", "active")
 .gt("remaining_credits", 0)
 .gt("expires_at", new Date().toISOString())
 .eq("service_packages.service_id", service_id);

 if (error) {
 console.error("[booking.functions] listMyPassesForService error:", error);
 return [];
 }

 return passes || [];
 } catch {
 return [];
 }
 });

/**
 * Lista todos os agendamentos do cliente logado (Próximos ou Histórico).
 */
export const listCustomerAppointments = createServerFn({ method: "GET" })
 .validator(
 z
 .object({
 status: z.enum(["all", "upcoming", "past"]).default("all").optional(),
 })
 .optional(),
 )
 .handler(async ({ data: params }) => {
 try {
 const identity = await getServerIdentity();
 if (!identity?.id) return [];

 const db = getServerClient();
 let query = db
 .from("booking_appointments")
 .select(`
 id, scheduled_at, status, notes, guest_name, guest_phone, pass_id, created_at,
 booking_services (
 id, title, duration_minutes, price_cents, category
 ),
 stores (
 id, name, slug, avatar_url, settings
 )
 `)
 .eq("customer_id", identity.id)
 .order("scheduled_at", { ascending: params?.status === "past" ? false : true });

 const now = new Date().toISOString();
 if (params?.status === "upcoming") {
 query = query.gte("scheduled_at", now);
 } else if (params?.status === "past") {
 query = query.lt("scheduled_at", now);
 }

 const { data, error } = await query;
 if (error) {
 console.error("[booking.functions] listCustomerAppointments error:", error);
 return [];
 }

 return data || [];
 } catch (e) {
 console.error("[booking.functions] listCustomerAppointments caught error:", e);
 return [];
 }
 });

/**
 * Cancela um agendamento do cliente e estorna créditos de pacotes se aplicável.
 */
export const cancelCustomerAppointment = createServerFn({ method: "POST" })
 .validator(z.object({ appointmentId: z.string().uuid(), reason: z.string().optional() }))
 .handler(async ({ data: { appointmentId, reason } }) => {
 try {
 const identity = await getServerIdentity();
 if (!identity?.id) throw new Error("Não autorizado.");

 const db = getServerClient();

 // Busca o agendamento pertencente ao cliente
 const { data: appt, error: fetchErr } = await db
 .from("booking_appointments")
 .select("id, status, scheduled_at, pass_id, customer_id")
 .eq("id", appointmentId)
 .eq("customer_id", identity.id)
 .single();

 if (fetchErr || !appt) {
 throw new Error("Agendamento não encontrado.");
 }

 if (appt.status === "cancelled") {
 return { success: true, message: "Agendamento já estava cancelado." };
 }

 // Atualiza o status para cancelado
 const { error: updateErr } = await db
 .from("booking_appointments")
 .update({
 status: "cancelled",
 notes: reason ? `Cancelado pelo cliente: ${reason}` : "Cancelado pelo cliente",
 updated_at: new Date().toISOString(),
 })
 .eq("id", appointmentId);

 if (updateErr) throw updateErr;

 // Se foi agendado com passe de sessões (pass_id), estorna 1 crédito
 if (appt.pass_id) {
 const { data: passRow } = await db
 .from("customer_service_passes")
 .select("id, remaining_credits, total_credits")
 .eq("id", appt.pass_id)
 .single();

 if (passRow) {
 const restoredBalance = Math.min(passRow.total_credits, passRow.remaining_credits + 1);
 await db
 .from("customer_service_passes")
 .update({
 remaining_credits: restoredBalance,
 status: "active",
 updated_at: new Date().toISOString(),
 })
 .eq("id", appt.pass_id);

 await db.from("service_pass_ledger").insert({
 pass_id: appt.pass_id,
 appointment_id: appt.id,
 movement_type: "session_cancelled_refund",
 credits_delta: 1,
 balance_after: restoredBalance,
 reason: "Reembolso de crédito por cancelamento do agendamento",
 });
 }
 }

 return { success: true, message: "Agendamento cancelado com sucesso." };
 } catch (e: unknown) {
 console.error("[booking.functions] cancelCustomerAppointment error:", e);
 throw new Error(
 (e instanceof Error ? e.message : String(e)) || "Erro ao cancelar agendamento.",
 );
 }
 });

/**
 * Lista serviços de agendamento disponíveis na loja atual ou na comunidade.
 */
export const listBookingServices = createServerFn({ method: "GET" })
 .validator(
 z
 .object({
 category: z.string().optional(),
 gender_target: z.string().optional(),
 search: z.string().optional(),
 })
 .optional(),
 )
 .handler(async ({ data: params }) => {
 try {
 const db = getServerClient();
 let query = db
 .from("booking_services")
 .select("*, stores(id, name, slug, settings)")
 .eq("status", "active")
 .order("title");

 if (params?.category && params.category !== "todos") {
 query = query.eq("category", params.category);
 }

 if (params?.gender_target && params.gender_target !== "todos") {
 const safeGender = String(params.gender_target).replace(/[^a-z0-9_-]/gi, "").toLowerCase();
 if (safeGender) {
 query = query.or(`gender_target.eq.${safeGender},gender_target.eq.unissex,gender_target.eq.todos`);
 }
 }

 if (params?.search && params.search.trim()) {
 const sanitized = params.search.trim().replace(/[,()."'\\*%]/g, "");
 if (sanitized) {
 const q = `%${sanitized}%`;
 query = query.or(`title.ilike.${q},description.ilike.${q}`);
 }
 }

 const { data, error } = await query;

 if (error) throw error;
 const mappedData = (data || []).map((row: any) => {
 const storeSettings = (row.stores?.settings as any) || {};
 const storeLogo = storeSettings.logoUrl || storeSettings.logo_url || null;
 return {
 ...row,
 stores: row.stores ? {
 ...row.stores,
 avatar_url: storeLogo,
 logo_url: storeLogo,
 } : null,
 };
 });

 return { status: "success" as const, data: mappedData };
 } catch (error: unknown) {
 console.error("[booking.functions] listBookingServices error:", error);
 return { status: "success" as const, data: [] };
 }
 });

/**
 * Busca detalhes canônicos de um serviço por ID para a página de detalhes.
 */
export const getBookingServiceById = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    try {
      const db = getServerClient();
      const { data: service, error } = await db
        .from("booking_services")
        .select(`
          *,
          stores (
            id, name, slug, avatar_url, settings
          )
        `)
        .eq("id", id)
        .eq("status", "active")
        .maybeSingle();

      if (error || !service) return null;

      const storeSettings = (service.stores?.settings as any) || {};
      const storeLogo = storeSettings.logoUrl || storeSettings.logo_url || null;

      // Buscar pacotes de sessões ativos para este serviço e recursos habilitados
      const [{ data: packages }, { data: serviceResourceLinks }] = await Promise.all([
        db
          .from("service_packages")
          .select("*")
          .eq("service_id", id)
          .eq("is_active", true)
          .order("price_cents"),
        db
          .from("booking_service_resources")
          .select("resource_id")
          .eq("service_id", id),
      ]);

      // Buscar outros serviços relacionados da mesma categoria ou loja
      const { data: related } = await db
        .from("booking_services")
        .select("id, title, price_cents, duration_minutes, image_url, category, stores(id, name, slug)")
        .eq("status", "active")
        .neq("id", id)
        .order("title")
        .limit(4);

      return {
        ...service,
        stores: service.stores ? {
          ...service.stores,
          avatar_url: storeLogo,
          logo_url: storeLogo,
        } : null,
        packages: packages || [],
        allowed_resource_ids: (serviceResourceLinks || []).map((r: any) => r.resource_id),
        relatedServices: related || [],
      };
    } catch (err: unknown) {
      console.error("[booking.functions] getBookingServiceById error:", err);
      return null;
    }
  });

/**
 * Busca horários disponíveis para um serviço em uma data específica.
 * Suporta filtragem por profissional/recurso (resource_id), calculando janelas de atendimento,
 * capacidade concorrente e horários configurados da loja e do recurso.
 */
export const getAvailableSlots = createServerFn({ method: "GET" })
  .validator(
    z.object({
      service_id: z.string().uuid(),
      date: z.string(),
      resource_id: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data: { service_id, date, resource_id } }) => {
    try {
      const db = getServerClient();

      // 1. Buscar serviço para saber a duração e loja
      const { data: service, error: sErr } = await db
        .from("booking_services")
        .select("id, duration_minutes, store_id")
        .eq("id", service_id)
        .single();

      if (sErr || !service) throw new Error("Serviço não encontrado.");

      const tenantStoreId = await resolveTenantStoreId();
      const storeId = service.store_id || tenantStoreId;
      if (!storeId) throw new Error("Loja não encontrada no contexto.");

      // 2. Buscar agendamentos existentes do dia
      const startOfDay = new Date(`${date}T00:00:00.000Z`);
      const endOfDay = new Date(`${date}T23:59:59.999Z`);

      const { data: existing, error: apptErr } = await db
        .from("booking_appointments")
        .select("id, scheduled_at, resource_id, booking_services(duration_minutes)")
        .eq("store_id", storeId)
        .neq("status", "cancelled")
        .gte("scheduled_at", startOfDay.toISOString())
        .lte("scheduled_at", endOfDay.toISOString());

      if (apptErr) throw apptErr;

      // 3. Buscar intervalos de trabalho reais da loja
      const storeIntervals = await getWorkingIntervalsForDate(storeId, date);

      if (storeIntervals.length === 0) {
        // Loja fechada nesse dia
        return { status: "success" as const, data: [] };
      }

      // Se houver resource_id específico, carregar dados e disponibilidades do recurso
      let resourceCapacity = 1;
      let effectiveIntervals: BookingTimeInterval[] = storeIntervals;

      if (resource_id) {
        let resData: any = null;
        let resErr: any = null;
        const richRes = await db
          .from("booking_resources")
          .select("id, capacity, status, booking_resource_availabilities(day_of_week, start_time, end_time, break_start, break_end)")
          .eq("id", resource_id)
          .eq("store_id", storeId)
          .maybeSingle();

        if (richRes.error && isMissingSchemaObjectError(richRes.error)) {
          const fallbackRes = await db
            .from("booking_resources")
            .select("id, capacity, status, booking_resource_availabilities(day_of_week, start_time, end_time)")
            .eq("id", resource_id)
            .eq("store_id", storeId)
            .maybeSingle();
          resData = fallbackRes.data;
          resErr = fallbackRes.error;
        } else {
          resData = richRes.data;
          resErr = richRes.error;
        }

        if (!resErr && resData) {
          if (resData.status === "inactive") {
            return { status: "success" as const, data: [] };
          }
          if (resData.capacity && resData.capacity > 0) {
            resourceCapacity = resData.capacity;
          }

          const targetDayOfWeek = new Date(`${date}T12:00:00.000Z`).getUTCDay();
          const avails = (resData.booking_resource_availabilities || []).filter(
            (a: any) => a.day_of_week === targetDayOfWeek,
          );

          // Se o profissional tem escalas cadastradas, validar presença no dia
          if (avails.length > 0) {
            effectiveIntervals = avails.map((a: any) => ({
              from: a.start_time.slice(0, 5),
              to: a.end_time.slice(0, 5),
              break_start: a.break_start ? String(a.break_start).slice(0, 5) : null,
              break_end: a.break_end ? String(a.break_end).slice(0, 5) : null,
            }));
          }
        }
      }

      // 3b. Carregar bloqueios pontuais (almoço avulso, folga, férias) para o dia
      let activeBlocks: Array<{ starts_at: string; ends_at: string; resource_id?: string | null }> = [];
      try {
        const blocksRes = await db
          .from("booking_resource_blocks")
          .select("starts_at, ends_at, resource_id")
          .eq("store_id", storeId)
          .lte("starts_at", endOfDay.toISOString())
          .gte("ends_at", startOfDay.toISOString());
        if (!blocksRes.error && Array.isArray(blocksRes.data)) {
          activeBlocks = blocksRes.data as any[];
        }
      } catch {
        // Fallback silencioso se migration ainda não foi aplicada
      }

      const duration = service.duration_minutes || 60;
      const slots: string[] = [];

      // 4. Para cada intervalo configurado (descontando pausa/almoço), calcular slots válidos
      for (const interval of effectiveIntervals) {
        const subWindows = splitIntervalByBreak(interval);
        for (const win of subWindows) {
          let currentMinutes = win.fromMinutes;
          const intervalEndMinutes = win.toMinutes;

          while (currentMinutes + duration <= intervalEndMinutes) {
            const h = Math.floor(currentMinutes / 60);
            const m = currentMinutes % 60;
            const slotTime = new Date(
              `${date}T${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:00.000Z`,
            );
            const proposedEnd = new Date(slotTime.getTime() + duration * 60000);

            // Ignorar slot se houver bloqueio explícito do profissional ou da loja
            if (isSlotBlockedByResourceBlock(slotTime, proposedEnd, activeBlocks, resource_id)) {
              currentMinutes += duration;
              continue;
            }

            // Contar agendamentos sobrepostos
            const overlapping = (existing || []).filter((appt: any) => {
              if (resource_id && appt.resource_id && appt.resource_id !== resource_id) {
                return false;
              }
              const apptStart = new Date(appt.scheduled_at);
              const apptDuration = appt.booking_services?.duration_minutes || 60;
              const apptEnd = new Date(apptStart.getTime() + apptDuration * 60000);
              return slotTime < apptEnd && proposedEnd > apptStart;
            });

            if (overlapping.length < resourceCapacity) {
              slots.push(slotTime.toISOString());
            }

            currentMinutes += duration;
          }
        }
      }

      return { status: "success" as const, data: slots };
    } catch (error: unknown) {
      console.error("[booking.functions] getAvailableSlots error:", error);
      throw new Error(
        (error instanceof Error ? error.message : String(error)) ||
          "Erro ao buscar horários disponíveis.",
      );
    }
  });

/**
 * Cria um novo agendamento.
 */
export const createAppointment = createServerFn({ method: "POST" })
  .validator(createAppointmentSchema)
  .handler(async ({ data: input }) => {
    try {
      const db = getServerClient();

      // 1. Obter store_id a partir do serviço agendado
      const { data: service, error: sErr } = await db
        .from("booking_services")
        .select("id, store_id, title, duration_minutes, price_cents")
        .eq("id", input.service_id)
        .single();

      if (sErr || !service) throw new Error("Serviço não encontrado.");

      const tenantStoreId = await resolveTenantStoreId();
      const storeId = service.store_id || tenantStoreId;
      if (!storeId) throw new Error("Loja não encontrada no contexto.");

      const { data: storeRow } = await db
        .from("stores")
        .select("id, slug, plan_tier, subscription_tier, subscription_status, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, is_platform_root, quota_overrides, settings")
        .eq("id", storeId)
        .maybeSingle();
      if (storeRow) {
        assertStoreEntitlement(storeRow, { capability: "agenda_services" });
      }

      const apptStart = new Date(input.scheduled_at);
      if (Number.isNaN(apptStart.getTime()) || apptStart.getTime() <= Date.now()) {
        throw new Error("O horário do agendamento deve ser uma data futura válida.");
      }

      let customer_id: string | null = null;
      const identity = await getServerIdentity().catch(() => null);
      if (identity?.id) customer_id = identity.id;

      if (input.resource_id) {
        const { data: resource } = await db
          .from("booking_resources")
          .select("id, store_id, status")
          .eq("id", input.resource_id)
          .maybeSingle();
        if (!resource || resource.store_id !== storeId || resource.status !== "active") {
          throw new Error("Recurso de agenda inválido para este serviço.");
        }
      }

 let apptStatus = "pending";
 let passRow: any = null;

 // 1. Anti-Double Booking Enforcement via PostgreSQL Hold (Garante o slot antes de cobrar/debitar)
 const apptEnd = new Date(apptStart.getTime() + (service.duration_minutes || 60) * 60000);
 const { data: holdRes, error: holdErr } = await db.rpc("hold_resource_slot", {
 p_resource_id: input.resource_id || service.id,
    p_resource_type: input.resource_id ? "booking_resource" : "booking_service",
 p_start_at: apptStart.toISOString(),
 p_end_at: apptEnd.toISOString(),
 });

 if (holdErr || (holdRes && !(holdRes as any).success)) {
 throw new Error(
 (holdRes as any)?.message ||
 "Este horário já foi preenchido por outro cliente. Por favor, selecione outro horário."
 );
 }

 // 2. Dedução Atômica de Crédito de Passe (Zero Check-Then-Act & Zero Double Spending)
 if (input.pass_id) {
 if (!customer_id) throw new Error("Faça login para usar um passe de serviço.");
 
 const { data: passRes, error: passErr } = await db.rpc("consume_pass_credit_atomic", {
 p_pass_id: input.pass_id,
 p_customer_id: customer_id,
 p_store_id: storeId,
 p_service_id: input.service_id,
 });

 if (!passErr && passRes && (passRes as any).success) {
 passRow = passRes;
 apptStatus = "confirmed";
 } else {
 // Fallback atômico relacional com trava estrita de predicado
 const { data: currentPass } = await db
 .from("customer_service_passes")
 .select("id, remaining_credits, status")
 .eq("id", input.pass_id)
 .eq("customer_id", customer_id)
 .eq("store_id", storeId)
 .eq("status", "active")
 .gte("remaining_credits", 1)
 .maybeSingle();

 if (!currentPass) {
 throw new Error(
 (passRes as any)?.message ||
 "Créditos insuficientes no passe de serviço ou passe inválido para este agendamento."
 );
 }

 const { data: atomicPass, error: updateErr } = await db
 .from("customer_service_passes")
 .update({
 remaining_credits: Math.max(0, Number(currentPass.remaining_credits) - 1),
 status: Number(currentPass.remaining_credits) - 1 <= 0 ? "exhausted" : "active",
 updated_at: new Date().toISOString(),
 })
 .eq("id", input.pass_id)
 .eq("customer_id", customer_id)
 .eq("store_id", storeId)
 .eq("status", "active")
 .eq("remaining_credits", currentPass.remaining_credits)
 .select("id, remaining_credits, status")
 .single();

 if (updateErr || !atomicPass) {
 throw new Error(
 (passRes as any)?.message ||
 "Créditos insuficientes no passe de serviço ou passe inválido para este agendamento."
 );
 }
 passRow = atomicPass;
 apptStatus = "confirmed";
 }
 }

 const { data, error } = await db
 .from("booking_appointments")
 .insert({
 store_id: storeId,
 location_id: input.location_id || null,
 service_id: input.service_id,
 customer_id,
 guest_name: input.guest_name,
 guest_phone: input.guest_phone,
 scheduled_at: input.scheduled_at,
 duration_minutes: service.duration_minutes || 60,
 notes: input.notes,
 pass_id: input.pass_id || null,
 resource_id: input.resource_id || null,
 status: apptStatus,
 })
 .select()
 .single();

 if (error) throw error;

 if (input.pass_id && data && passRow) {
 // Grava no ledger de auditoria
 await db.from("service_pass_ledger").insert({
 pass_id: input.pass_id,
 appointment_id: data.id,
 movement_type: "session_booked",
 credits_delta: -1,
 balance_after: Math.max(0, passRow.remaining_credits - 1),
 reason: `Agendamento confirmado para ${input.scheduled_at}`,
 });
 }

      const backgroundTasks: Promise<unknown>[] = [];

      // Sincronização bilateral Agenda -> CRM (leads_crm + customers_crm)
      if (storeId && input.guest_name && input.guest_phone) {
        backgroundTasks.push(
          import("./omnichannel-lead-ingestion")
            .then(({ ingestOmnichannelLead }) =>
              ingestOmnichannelLead(db, {
                storeId,
                source: "App Oficial",
                sourceDetail: `Agendamento · ${service.title}`,
                fullName: input.guest_name,
                phone: input.guest_phone,
                title: service.title,
                estimatedValueCents: Number(service.price_cents || 0) || null,
                notes: input.notes || null,
                nicheId: storeRow?.primary_niche_id || "services",
                customFields: {
                  appointment_id: data.id,
                  service_id: input.service_id,
                  service_title: service.title,
                  resource_id: input.resource_id || null,
                  scheduled_at: input.scheduled_at,
                  origin_channel: "App Oficial",
                },
              }),
            )
            .catch((crmErr) =>
              console.warn("[booking] Sincronização CRM falhou (não bloqueante):", crmErr),
            ),
        );
      }

      // Notificação ativa via WhatsApp Cloud API (se configurada e número disponível)
      if (input.guest_phone && storeId) {
        const formattedDate = new Date(input.scheduled_at).toLocaleString("pt-BR", {
          timeZone: "America/Sao_Paulo",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
        backgroundTasks.push(
          sendWhatsAppNotification({
            storeId,
            recipientPhone: input.guest_phone,
            messageText: `Olá, ${input.guest_name}! Seu agendamento para "${service.title}" foi registrado com sucesso para ${formattedDate}. Status: ${apptStatus === "confirmed" ? "Confirmado" : "Pendente"}.`,
          }).catch((wErr) => console.warn("[booking] WhatsApp notification falhou (não bloqueante):", wErr)),
        );
      }

      if (backgroundTasks.length > 0) {
        await Promise.allSettled(backgroundTasks);
      }

 return { status: "success" as const, data };
 } catch (error: unknown) {
 console.error("[booking.functions] createAppointment error:", error);
 throw new Error(
 (error instanceof Error ? error.message : String(error)) || "Erro ao criar agendamento.",
 );
 }
 });

// --- PUBLIC RESOURCE DISCOVERY ---

export const listPublicStoreResources = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid() }))
  .handler(async ({ data: { store_id } }) => {
    try {
      const db = getServerClient();
      const richRes = await db
        .from("booking_resources")
        .select("id, name, resource_type, capacity, status, avatar_url, specialty, bio, online_booking_enabled")
        .eq("store_id", store_id)
        .eq("status", "active")
        .order("name", { ascending: true });

      if (!richRes.error) {
        return (richRes.data || []).filter((r: any) => r.online_booking_enabled !== false);
      }

      if (!isMissingSchemaObjectError(richRes.error)) {
        console.error("[booking.functions] listPublicStoreResources error:", richRes.error);
        return [];
      }

      const { data, error } = await db
        .from("booking_resources")
        .select("id, name, resource_type, capacity, status")
        .eq("store_id", store_id)
        .eq("status", "active")
        .order("name", { ascending: true });

      if (error) {
        console.error("[booking.functions] listPublicStoreResources error:", error);
        return [];
      }
      return data || [];
    } catch {
      return [];
    }
  });

// --- ADMIN / MANAGER FUNCTIONS ---

export const listResources = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
    const storeId = await resolveTenantStoreId();
    if (!storeId) throw new Error("Loja não encontrada no contexto.");

    const db = getServerClient();
    const richRes = await db
      .from("booking_resources")
      .select(
        `
        id, name, resource_type, capacity, status,
        employee_id, avatar_url, specialty, phone, email, color_hex,
        default_commission_rate, online_booking_enabled, bio,
        booking_resource_availabilities (
          id, day_of_week, start_time, end_time, break_start, break_end
        ),
        booking_service_resources (
          service_id
        )
        `,
      )
      .eq("store_id", storeId)
      .order("name", { ascending: true });

    if (!richRes.error) {
      return { status: "success" as const, data: richRes.data || [] };
    }

    if (!isMissingSchemaObjectError(richRes.error)) {
      throw richRes.error;
    }

    const { data, error } = await db
      .from("booking_resources")
      .select(
        `
        id, name, resource_type, capacity, status,
        booking_resource_availabilities (
          id, day_of_week, start_time, end_time
        ),
        booking_service_resources (
          service_id
        )
        `,
      )
      .eq("store_id", storeId)
      .order("name", { ascending: true });

    if (error) throw error;
    return { status: "success" as const, data: data || [] };
  } catch (error: unknown) {
    console.error("[booking.functions] listResources error:", error);
    throw new Error(
      (error instanceof Error ? error.message : String(error)) || "Erro ao listar recursos.",
    );
  }
});

export const saveResource = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid().optional(),
      name: z.string().trim().min(1),
      resource_type: z.enum(["person", "room", "equipment"]),
      capacity: z.number().int().min(1).max(99).default(1),
      status: z.enum(["active", "inactive"]).default("active"),
      employee_id: z.string().uuid().nullable().optional(),
      avatar_url: z.string().trim().max(2048).nullable().optional(),
      specialty: z.string().trim().max(120).nullable().optional(),
      phone: z.string().trim().max(40).nullable().optional(),
      email: z.string().trim().max(160).nullable().optional(),
      color_hex: z.string().trim().max(24).nullable().optional(),
      default_commission_rate: z.number().min(0).max(100).nullable().optional(),
      online_booking_enabled: z.boolean().optional(),
      bio: z.string().trim().max(600).nullable().optional(),
      availabilities: z.array(
        z.object({
          day_of_week: z.number().int().min(0).max(6),
          start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
          end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
          break_start: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable().optional(),
          break_end: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable().optional(),
        }),
      ),
      service_ids: z.array(z.string().uuid()).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "gerente"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) throw new Error("Loja não encontrada no contexto.");

      for (const slot of input.availabilities) {
        if (slot.start_time.slice(0, 5) >= slot.end_time.slice(0, 5)) {
          throw new Error("Horário de início deve ser anterior ao horário de término.");
        }
        if (slot.break_start && slot.break_end && slot.break_start.slice(0, 5) >= slot.break_end.slice(0, 5)) {
          throw new Error("Horário de início do intervalo deve ser anterior ao término.");
        }
      }

      const db = getServerClient();
      let resourceId = input.id;

      const baseFields = {
        name: input.name,
        resource_type: input.resource_type,
        capacity: input.capacity,
        status: input.status,
      };
      const richFields: Record<string, unknown> = {
        ...baseFields,
        employee_id: input.employee_id ?? null,
        avatar_url: input.avatar_url || null,
        specialty: input.specialty || null,
        phone: input.phone || null,
        email: input.email || null,
        color_hex: input.color_hex || null,
        default_commission_rate: input.default_commission_rate ?? null,
        online_booking_enabled: input.online_booking_enabled ?? true,
        bio: input.bio || null,
      };

      if (!resourceId) {
        let ins = await db
          .from("booking_resources")
          .insert({ store_id: storeId, ...richFields })
          .select("id")
          .single();

        if (ins.error && isMissingSchemaObjectError(ins.error)) {
          ins = await db
            .from("booking_resources")
            .insert({ store_id: storeId, ...baseFields })
            .select("id")
            .single();
        }
        if (ins.error || !ins.data) throw ins.error || new Error("Falha ao criar recurso");
        resourceId = ins.data.id;
      } else {
        let upd = await db
          .from("booking_resources")
          .update(richFields)
          .eq("id", resourceId)
          .eq("store_id", storeId)
          .select("id")
          .maybeSingle();

        if (upd.error && isMissingSchemaObjectError(upd.error)) {
          upd = await db
            .from("booking_resources")
            .update(baseFields)
            .eq("id", resourceId)
            .eq("store_id", storeId)
            .select("id")
            .maybeSingle();
        }

        if (upd.error) throw upd.error;
        if (!upd.data) throw new Error("Recurso não encontrado para esta loja.");
      }

      const { error: delAvailErr } = await db
        .from("booking_resource_availabilities")
        .delete()
        .eq("resource_id", resourceId);
      if (delAvailErr) throw delAvailErr;

      if (input.availabilities.length > 0) {
        const richAvailRows = input.availabilities.map((a) => ({
          resource_id: resourceId,
          day_of_week: a.day_of_week,
          start_time: a.start_time.slice(0, 5),
          end_time: a.end_time.slice(0, 5),
          break_start: a.break_start ? a.break_start.slice(0, 5) : null,
          break_end: a.break_end ? a.break_end.slice(0, 5) : null,
        }));
        let vRes = await db.from("booking_resource_availabilities").insert(richAvailRows);
        if (vRes.error && isMissingSchemaObjectError(vRes.error)) {
          vRes = await db.from("booking_resource_availabilities").insert(
            input.availabilities.map((a) => ({
              resource_id: resourceId,
              day_of_week: a.day_of_week,
              start_time: a.start_time.slice(0, 5),
              end_time: a.end_time.slice(0, 5),
            })),
          );
        }
        if (vRes.error) throw vRes.error;
      }

      if (Array.isArray(input.service_ids)) {
        const { error: delSvcErr } = await db
          .from("booking_service_resources")
          .delete()
          .eq("resource_id", resourceId);
        if (delSvcErr) throw delSvcErr;

        if (input.service_ids.length > 0) {
          const { data: ownedServices, error: ownedErr } = await db
            .from("booking_services")
            .select("id")
            .eq("store_id", storeId)
            .in("id", input.service_ids);
          if (ownedErr) throw ownedErr;
          const validIds = (ownedServices || []).map((s: any) => s.id);
          if (validIds.length > 0) {
            const { error: insSvcErr } = await db.from("booking_service_resources").insert(
              validIds.map((service_id: string) => ({
                resource_id: resourceId,
                service_id,
              })),
            );
            if (insSvcErr) throw insSvcErr;
          }
        }
      }

      return { status: "success" as const, data: { id: resourceId } };
    } catch (e: unknown) {
      console.error("[booking] saveResource error:", e);
      throw new Error(
        e instanceof Error && e.message ? e.message : "Erro ao salvar recurso.",
      );
    }
  });

export const deleteResource = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "gerente"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) throw new Error("Loja não encontrada no contexto.");

      const db = getServerClient();

      const { data: storeRow } = await db
        .from("stores")
        .select("id, slug, plan_tier, subscription_tier, subscription_status, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, is_platform_root, quota_overrides, settings")
        .eq("id", storeId)
        .maybeSingle();
      if (storeRow) {
        assertStoreEntitlement(storeRow, { capability: "agenda_services" });
      }

      // Garante posse do recurso antes de remover vínculos filhos (zero delete cross-tenant)
      const { data: owned, error: ownErr } = await db
        .from("booking_resources")
        .select("id")
        .eq("id", input.id)
        .eq("store_id", storeId)
        .maybeSingle();
      if (ownErr) throw ownErr;
      if (!owned) throw new Error("Recurso não encontrado para esta loja.");

      await db.from("booking_service_resources").delete().eq("resource_id", input.id);
      await db.from("booking_resource_availabilities").delete().eq("resource_id", input.id);
      const { error } = await db
        .from("booking_resources")
        .delete()
        .eq("id", input.id)
        .eq("store_id", storeId);

      if (error) throw error;

      return { status: "success" as const };
    } catch (e: unknown) {
      console.error("[booking] deleteResource error:", e);
      throw new Error(
        e instanceof Error && e.message ? e.message : "Erro ao excluir recurso.",
      );
    }
  });

export const listAppointments = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        date_from: z.string().optional(),
        date_to: z.string().optional(),
        resource_id: z.string().uuid().optional(),
        location_id: z.string().uuid().optional(),
      })
      .optional(),
  )
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) throw new Error("Loja não encontrada no contexto.");

      const db = getServerClient();

      const buildApptQuery = (selectExpr: string) => {
        let q = db
          .from("booking_appointments")
          .select(selectExpr)
          .eq("store_id", storeId)
          .order("scheduled_at", { ascending: true });
        if (input?.date_from) q = q.gte("scheduled_at", input.date_from);
        if (input?.date_to) q = q.lte("scheduled_at", input.date_to);
        if (input?.resource_id) q = q.eq("resource_id", input.resource_id);
        if (input?.location_id) q = q.eq("location_id", input.location_id);
        return q;
      };

      const richSelect = `
          id, store_id, service_id, resource_id, location_id, customer_id,
          guest_name, guest_phone, scheduled_at, duration_minutes, status, notes,
          pass_id, session_number, price_cents, service_title, cancellation_policy,
          modality, payment_status, payment_method, reschedule_count, formula_notes,
          return_reminder_at, supplies_deducted, discount_cents, tip_cents,
          final_total_cents, is_overbooking_fit, extra_items, created_at,
          booking_services(id, title, price_cents, duration_minutes, modality, guidelines, cancellation_policy, category),
          booking_resources(id, name, resource_type, employee_id, avatar_url, specialty),
          stores(id, name, slug, phone, logo_url)
          `;
      const baseSelect = `
          id, store_id, service_id, resource_id, location_id, customer_id,
          guest_name, guest_phone, scheduled_at, duration_minutes, status, notes,
          pass_id, session_number, price_cents, service_title, cancellation_policy,
          modality, payment_status, payment_method, reschedule_count, formula_notes,
          return_reminder_at, supplies_deducted, created_at,
          booking_services(id, title, price_cents, duration_minutes, modality, guidelines, cancellation_policy, category),
          booking_resources(id, name, resource_type),
          stores(id, name, slug, phone, logo_url)
          `;

      let res = await buildApptQuery(richSelect);
      if (res.error && isMissingSchemaObjectError(res.error)) {
        res = await buildApptQuery(baseSelect);
      }
      if (res.error) throw res.error;
      return { status: "success" as const, data: res.data || [] };
    } catch (e: unknown) {
      console.error("[booking] listAppointments error:", e);
      throw new Error("Erro ao listar agendamentos.");
    }
  });

export const getBookingService = createServerFn({ method: "GET" })
 .validator(z.object({ id: z.string().uuid() }))
 .handler(async ({ data: { id } }) => {
 try {
 const db = getServerClient();
 const { data, error } = await db
 .from("booking_services")
 .select("*")
 .eq("id", id)
 .single();

 if (error) throw error;
 return { status: "success" as const, data };
 } catch (e: unknown) {
 console.error("[booking] getBookingService error:", e);
 throw new Error("Serviço não encontrado.");
 }
 });

export const bookingServiceAddonSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  price_cents: z.number().int().min(0).default(0),
  duration_minutes: z.number().int().min(0).max(480).default(0),
  is_required: z.boolean().default(false),
});

export const upsertBookingServiceSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(2, "Título é obrigatório"),
  description: z.string().optional().nullable(),
  duration_minutes: z.number().int().min(5, "Duração mínima é 5 minutos"),
  price_cents: z.number().int().min(0),
  compare_at_cents: z.number().int().min(0).optional().nullable(),
  requires_deposit: z.boolean().default(false),
  deposit_cents: z.number().int().min(0).optional().nullable(),
  deposit_percent: z.number().min(0).max(100).optional().nullable(),
  category: z.string().optional().nullable(),
  gender_target: z.string().optional().nullable(),
  modality: z.enum(["in_store", "at_home", "online"]).default("in_store"),
  image_url: z.string().optional().nullable(),
  cover_url: z.string().optional().nullable(),
  gallery_urls: z.array(z.string().trim().min(1)).default([]),
  video_url: z.string().optional().nullable(),
  status: z.enum(["active", "archived"]).default("active"),
  included_items: z.array(z.string().trim().min(1)).default([]),
  buffer_minutes_before: z.number().int().min(0).max(240).default(0),
  buffer_minutes_after: z.number().int().min(0).max(240).default(0),
  allows_overbooking: z.boolean().default(false),
  travel_fee_cents: z.number().int().min(0).default(0),
  travel_fee_per_km_cents: z.number().int().min(0).default(0),
  travel_radius_km: z.number().int().min(0).max(2000).optional().nullable(),
  home_service_notes: z.string().optional().nullable(),
  warranty_enabled: z.boolean().default(false),
  warranty_days: z.number().int().min(0).max(3650).optional().nullable(),
  warranty_terms: z.string().optional().nullable(),
  insurance_included: z.boolean().default(false),
  insurance_details: z.string().optional().nullable(),
  contract_template_id: z.string().uuid().optional().nullable(),
  requires_contract_signature: z.boolean().default(false),
  consent_required: z.boolean().default(false),
  addons: z.array(bookingServiceAddonSchema).default([]),
  linked_product_ids: z.array(z.string().uuid()).default([]),
  is_composite: z.boolean().default(false),
  pre_service_checklist: z.array(z.string().trim().min(1)).default([]),
  post_service_checklist: z.array(z.string().trim().min(1)).default([]),
  return_cycle_days: z.number().int().min(0).max(730).optional().nullable(),
  publish_to_storefront: z.boolean().default(true),
  publish_to_marketplace: z.boolean().default(false),
  publish_to_app: z.boolean().default(true),
  seo_title: z.string().optional().nullable(),
  seo_description: z.string().optional().nullable(),
  tags: z.array(z.string().trim().min(1)).default([]),
  guidelines: z.string().optional().nullable(),
  cancellation_policy: z.string().optional().nullable(),
  resource_ids: z.array(z.string().uuid()).optional(),
});

export const bulkBookingServicesActionSchema = z.object({
  service_ids: z.array(z.string().uuid()).min(1, "Selecione ao menos um serviço."),
  action: z.enum([
    "activate",
    "archive",
    "duplicate",
    "delete",
    "update_fields",
    "assign_resources",
  ]),
  patch: z
    .object({
      category: z.string().min(1).optional(),
      modality: z.enum(["in_store", "at_home", "online"]).optional(),
      gender_target: z.string().min(1).optional(),
      duration_minutes: z.number().int().min(5).max(1440).optional(),
      price_adjustment_type: z.enum(["percent", "fixed_cents", "set_cents"]).optional(),
      price_adjustment_value: z.number().optional(),
      allows_overbooking: z.boolean().optional(),
    })
    .optional(),
  resource_ids: z.array(z.string().uuid()).optional(),
  resource_mode: z.enum(["add", "replace", "remove"]).optional(),
});

export function computeAdjustedServicePriceCents(
  currentPriceCents: number,
  adjustmentType: "percent" | "fixed_cents" | "set_cents",
  adjustmentValue: number,
): number {
  const base = Math.max(0, Number(currentPriceCents || 0));
  if (adjustmentType === "set_cents") {
    return Math.max(0, Math.round(adjustmentValue));
  }
  if (adjustmentType === "fixed_cents") {
    return Math.max(0, Math.round(base + adjustmentValue));
  }
  return Math.max(0, Math.round(base * (1 + adjustmentValue / 100)));
}

export const listWorkspaceBookingServices = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        status: z.enum(["all", "active", "archived"]).default("all").optional(),
        search: z.string().optional(),
      })
      .optional(),
  )
  .handler(async ({ data: params }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
    const storeId = await resolveTenantStoreId();
    if (!storeId) throw new Error("Loja não encontrada no contexto.");

    const db = getServerClient();
    let query = db
      .from("booking_services")
      .select("*")
      .eq("store_id", storeId)
      .order("title", { ascending: true });

    if (params?.status && params.status !== "all") {
      query = query.eq("status", params.status);
    }

    if (params?.search && params.search.trim()) {
      const sanitized = params.search.trim().replace(/[,()."'\\*%]/g, "");
      if (sanitized) {
        const q = `%${sanitized}%`;
        query = query.or(`title.ilike.${q},description.ilike.${q},category.ilike.${q}`);
      }
    }

    const { data: services, error } = await query;
    if (error) throw new Error(error.message || "Erro ao listar serviços.");

    const serviceList = services || [];
    if (serviceList.length === 0) {
      return { status: "success" as const, data: [] };
    }

    const serviceIds = serviceList.map((s: any) => s.id);

    const [resourcesRes, materialsRes, splitsRes, packagesRes, apptsRes] = await Promise.all([
      db
        .from("booking_service_resources")
        .select("service_id, resource_id")
        .in("service_id", serviceIds),
      db
        .from("service_consumed_materials")
        .select("service_id, quantity, cost_cents")
        .eq("store_id", storeId)
        .in("service_id", serviceIds),
      db
        .from("service_collaborator_splits")
        .select("service_id, employee_id, commission_type, commission_value")
        .eq("store_id", storeId)
        .in("service_id", serviceIds),
      db
        .from("service_packages")
        .select("service_id")
        .eq("store_id", storeId)
        .in("service_id", serviceIds),
      db
        .from("booking_appointments")
        .select("service_id")
        .eq("store_id", storeId)
        .in("service_id", serviceIds),
    ]);

    const resourceMap = new Map<string, string[]>();
    for (const row of resourcesRes.data || []) {
      const list = resourceMap.get(row.service_id) || [];
      list.push(row.resource_id);
      resourceMap.set(row.service_id, list);
    }

    const materialCountMap = new Map<string, number>();
    const materialCostMap = new Map<string, number>();
    for (const row of materialsRes.data || []) {
      materialCountMap.set(row.service_id, (materialCountMap.get(row.service_id) || 0) + 1);
      const itemCost = Math.round(Number(row.cost_cents || 0) * Number(row.quantity || 1));
      materialCostMap.set(row.service_id, (materialCostMap.get(row.service_id) || 0) + itemCost);
    }

    const splitsCountMap = new Map<string, number>();
    const defaultCommissionMap = new Map<
      string,
      { type: "percent" | "fixed"; value: number; base: "gross" | "net" }
    >();
    for (const row of splitsRes.data || []) {
      splitsCountMap.set(row.service_id, (splitsCountMap.get(row.service_id) || 0) + 1);
      if (!row.employee_id && !defaultCommissionMap.has(row.service_id)) {
        defaultCommissionMap.set(row.service_id, {
          type: row.commission_type === "fixed" ? "fixed" : "percent",
          value: Number(row.commission_value || 0),
          base: (row as any).calculation_base === "net" ? "net" : "gross",
        });
      }
    }

    const packagesCountMap = new Map<string, number>();
    for (const row of packagesRes.data || []) {
      if (row.service_id) {
        packagesCountMap.set(row.service_id, (packagesCountMap.get(row.service_id) || 0) + 1);
      }
    }

    const apptsCountMap = new Map<string, number>();
    for (const row of apptsRes.data || []) {
      apptsCountMap.set(row.service_id, (apptsCountMap.get(row.service_id) || 0) + 1);
    }

    const enriched = serviceList.map((svc: any) => {
      const resourceIds = resourceMap.get(svc.id) || [];
      const materialsCostCents = materialCostMap.get(svc.id) || 0;
      const defaultCommission = defaultCommissionMap.get(svc.id) || null;
      return {
        ...svc,
        included_items: Array.isArray(svc.included_items) ? svc.included_items : [],
        gallery_urls: Array.isArray(svc.gallery_urls) ? svc.gallery_urls : [],
        addons: Array.isArray(svc.addons) ? svc.addons : [],
        linked_product_ids: Array.isArray(svc.linked_product_ids) ? svc.linked_product_ids : [],
        pre_service_checklist: Array.isArray(svc.pre_service_checklist) ? svc.pre_service_checklist : [],
        post_service_checklist: Array.isArray(svc.post_service_checklist) ? svc.post_service_checklist : [],
        tags: Array.isArray(svc.tags) ? svc.tags : [],
        modality: svc.modality || "in_store",
        buffer_minutes_before: Number(svc.buffer_minutes_before || 0),
        buffer_minutes_after: Number(svc.buffer_minutes_after || 0),
        allows_overbooking: Boolean(svc.allows_overbooking),
        travel_fee_cents: Number(svc.travel_fee_cents || 0),
        travel_fee_per_km_cents: Number(svc.travel_fee_per_km_cents || 0),
        warranty_enabled: Boolean(svc.warranty_enabled),
        insurance_included: Boolean(svc.insurance_included),
        requires_deposit: Boolean(svc.requires_deposit),
        requires_contract_signature: Boolean(svc.requires_contract_signature),
        consent_required: Boolean(svc.consent_required),
        is_composite: Boolean(svc.is_composite),
        publish_to_storefront: svc.publish_to_storefront !== false,
        publish_to_marketplace: Boolean(svc.publish_to_marketplace),
        publish_to_app: svc.publish_to_app !== false,
        resource_ids: resourceIds,
        resources_count: resourceIds.length,
        materials_count: materialCountMap.get(svc.id) || 0,
        materials_cost_cents: materialsCostCents,
        splits_count: splitsCountMap.get(svc.id) || 0,
        default_commission: defaultCommission,
        packages_count: packagesCountMap.get(svc.id) || 0,
        appointments_count: apptsCountMap.get(svc.id) || 0,
      };
    });

    return { status: "success" as const, data: enriched };
  });

async function syncServiceResourcesForStore(
  db: ReturnType<typeof getServerClient>,
  storeId: string,
  serviceId: string,
  resourceIds: string[],
) {
  const uniqueIds = Array.from(new Set(resourceIds));
  await db.from("booking_service_resources").delete().eq("service_id", serviceId);

  if (uniqueIds.length === 0) return;

  const { data: validResources } = await db
    .from("booking_resources")
    .select("id")
    .eq("store_id", storeId)
    .in("id", uniqueIds);

  const validIds = (validResources || []).map((r: any) => r.id);
  if (validIds.length === 0) return;

  const rows = validIds.map((rid: string) => ({
    service_id: serviceId,
    resource_id: rid,
  }));
  const { error } = await db.from("booking_service_resources").insert(rows);
  if (error) throw error;
}

async function cloneSingleBookingService(
  db: ReturnType<typeof getServerClient>,
  storeId: string,
  sourceService: any,
) {
  const { data: cloned, error: insertErr } = await db
    .from("booking_services")
    .insert({
      store_id: storeId,
      title: `${sourceService.title} (Cópia)`,
      description: sourceService.description ?? null,
      duration_minutes: sourceService.duration_minutes ?? 30,
      price_cents: sourceService.price_cents ?? 0,
      category: sourceService.category ?? "geral",
      gender_target: sourceService.gender_target ?? "todos",
      modality: sourceService.modality ?? "in_store",
      image_url: sourceService.image_url ?? null,
      status: sourceService.status ?? "active",
      included_items: Array.isArray(sourceService.included_items) ? sourceService.included_items : [],
      buffer_minutes_before: Number(sourceService.buffer_minutes_before || 0),
      buffer_minutes_after: Number(sourceService.buffer_minutes_after || 0),
      allows_overbooking: Boolean(sourceService.allows_overbooking),
      guidelines: sourceService.guidelines ?? null,
      cancellation_policy: sourceService.cancellation_policy ?? null,
    })
    .select()
    .single();

  if (insertErr || !cloned) throw insertErr || new Error("Falha ao duplicar serviço.");

  const [resLinks, matLinks, splitLinks] = await Promise.all([
    db.from("booking_service_resources").select("resource_id").eq("service_id", sourceService.id),
    db
      .from("service_consumed_materials")
      .select("product_id, supply_id, recipe_id, quantity, unit_measure, unit, tolerance_extra, cost_cents, is_primary_gargalo")
      .eq("store_id", storeId)
      .eq("service_id", sourceService.id),
    db
      .from("service_collaborator_splits")
      .select("employee_id, commission_type, commission_value, discount_source, establishment_split_ratio, calculation_base")
      .eq("store_id", storeId)
      .eq("service_id", sourceService.id),
  ]);

  const tasks: PromiseLike<any>[] = [];

  if ((resLinks.data || []).length > 0) {
    tasks.push(
      db.from("booking_service_resources").insert(
        (resLinks.data || []).map((r: any) => ({
          service_id: cloned.id,
          resource_id: r.resource_id,
        })),
      ),
    );
  }

  if ((matLinks.data || []).length > 0) {
    tasks.push(
      db.from("service_consumed_materials").insert(
        (matLinks.data || []).map((m: any) => ({
          store_id: storeId,
          service_id: cloned.id,
          product_id: m.product_id,
          supply_id: m.supply_id,
          recipe_id: m.recipe_id,
          quantity: m.quantity,
          unit_measure: m.unit_measure,
          unit: m.unit,
          tolerance_extra: m.tolerance_extra,
          cost_cents: m.cost_cents,
          is_primary_gargalo: m.is_primary_gargalo,
        })),
      ),
    );
  }

  if ((splitLinks.data || []).length > 0) {
    tasks.push(
      db.from("service_collaborator_splits").insert(
        (splitLinks.data || []).map((s: any) => ({
          store_id: storeId,
          service_id: cloned.id,
          employee_id: s.employee_id,
          commission_type: s.commission_type,
          commission_value: s.commission_value,
          discount_source: s.discount_source,
          establishment_split_ratio: s.establishment_split_ratio,
          calculation_base: s.calculation_base,
        })),
      ),
    );
  }

  if (tasks.length > 0) {
    await Promise.all(tasks);
  }

  return cloned;
}

export const upsertBookingService = createServerFn({ method: "POST" })
  .validator(upsertBookingServiceSchema)
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) throw new Error("Loja não encontrada no contexto.");

      const db = getServerClient();
      const finalImage = input.cover_url || input.image_url || null;

      const payload = {
        title: input.title,
        description: input.description ?? null,
        duration_minutes: input.duration_minutes,
        price_cents: input.price_cents,
        compare_at_cents: input.compare_at_cents ?? null,
        requires_deposit: input.requires_deposit ?? false,
        deposit_cents: input.deposit_cents ?? null,
        deposit_percent: input.deposit_percent ?? null,
        category: input.category ?? "geral",
        gender_target: input.gender_target ?? "todos",
        modality: input.modality ?? "in_store",
        image_url: finalImage,
        gallery_urls: input.gallery_urls ?? [],
        video_url: input.video_url ?? null,
        status: input.status,
        included_items: input.included_items ?? [],
        buffer_minutes_before: input.buffer_minutes_before ?? 0,
        buffer_minutes_after: input.buffer_minutes_after ?? 0,
        allows_overbooking: input.allows_overbooking ?? false,
        travel_fee_cents: input.travel_fee_cents ?? 0,
        travel_fee_per_km_cents: input.travel_fee_per_km_cents ?? 0,
        travel_radius_km: input.travel_radius_km ?? null,
        home_service_notes: input.home_service_notes ?? null,
        warranty_enabled: input.warranty_enabled ?? false,
        warranty_days: input.warranty_days ?? null,
        warranty_terms: input.warranty_terms ?? null,
        insurance_included: input.insurance_included ?? false,
        insurance_details: input.insurance_details ?? null,
        contract_template_id: input.contract_template_id ?? null,
        requires_contract_signature: input.requires_contract_signature ?? false,
        consent_required: input.consent_required ?? false,
        addons: input.addons ?? [],
        linked_product_ids: input.linked_product_ids ?? [],
        is_composite: input.is_composite ?? false,
        pre_service_checklist: input.pre_service_checklist ?? [],
        post_service_checklist: input.post_service_checklist ?? [],
        return_cycle_days: input.return_cycle_days ?? null,
        publish_to_storefront: input.publish_to_storefront ?? true,
        publish_to_marketplace: input.publish_to_marketplace ?? false,
        publish_to_app: input.publish_to_app ?? true,
        seo_title: input.seo_title ?? null,
        seo_description: input.seo_description ?? null,
        tags: input.tags ?? [],
        guidelines: input.guidelines ?? null,
        cancellation_policy: input.cancellation_policy ?? null,
      };

      let savedService: any;
      if (input.id) {
        const { data, error } = await db
          .from("booking_services")
          .update({
            ...payload,
            updated_at: new Date().toISOString(),
          })
          .eq("id", input.id)
          .eq("store_id", storeId)
          .select()
          .single();

        if (error) throw error;
        savedService = data;
      } else {
        const { data, error } = await db
          .from("booking_services")
          .insert({
            store_id: storeId,
            ...payload,
          })
          .select()
          .single();

        if (error) throw error;
        savedService = data;
      }

      if (savedService?.id && Array.isArray(input.resource_ids)) {
        await syncServiceResourcesForStore(db, storeId, savedService.id, input.resource_ids);
      }

      return { status: "success" as const, data: savedService };
    } catch (e: unknown) {
      console.error("[booking] upsertBookingService error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao salvar serviço.",
      );
    }
  });

export const duplicateBookingService = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const storeId = await resolveTenantStoreId();
    if (!storeId) throw new Error("Loja não encontrada no contexto.");

    const db = getServerClient();
    const { data: source, error } = await db
      .from("booking_services")
      .select("*")
      .eq("id", id)
      .eq("store_id", storeId)
      .single();

    if (error || !source) throw new Error("Serviço não encontrado.");
    const cloned = await cloneSingleBookingService(db, storeId, source);
    return { status: "success" as const, data: cloned };
  });

export const bulkBookingServicesAction = createServerFn({ method: "POST" })
  .validator(bulkBookingServicesActionSchema)
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager"]);
    const storeId = await resolveTenantStoreId();
    if (!storeId) throw new Error("Loja não encontrada no contexto.");

    const db = getServerClient();
    const uniqueIds = Array.from(new Set(input.service_ids));

    const { data: ownedServices, error: fetchErr } = await db
      .from("booking_services")
      .select("*")
      .eq("store_id", storeId)
      .in("id", uniqueIds);

    if (fetchErr) throw fetchErr;
    const services = ownedServices || [];
    if (services.length === 0) {
      throw new Error("Nenhum serviço válido encontrado para esta loja.");
    }

    const ownedIds = services.map((s: any) => s.id);
    const nowIso = new Date().toISOString();

    if (input.action === "activate" || input.action === "archive") {
      const targetStatus = input.action === "activate" ? "active" : "archived";
      const { error } = await db
        .from("booking_services")
        .update({ status: targetStatus, updated_at: nowIso })
        .eq("store_id", storeId)
        .in("id", ownedIds);
      if (error) throw error;
      return {
        status: "success" as const,
        affectedCount: ownedIds.length,
        deletedCount: 0,
        archivedCount: targetStatus === "archived" ? ownedIds.length : 0,
      };
    }

    if (input.action === "duplicate") {
      const clonedItems: any[] = [];
      for (const svc of services) {
        const cloned = await cloneSingleBookingService(db, storeId, svc);
        clonedItems.push(cloned);
      }
      return {
        status: "success" as const,
        affectedCount: clonedItems.length,
        deletedCount: 0,
        archivedCount: 0,
        data: clonedItems,
      };
    }

    if (input.action === "update_fields") {
      const patch = input.patch;
      if (!patch) throw new Error("Informe os campos para edição em lote.");

      const hasPriceAdjustment =
        patch.price_adjustment_type !== undefined &&
        patch.price_adjustment_value !== undefined &&
        !Number.isNaN(patch.price_adjustment_value);

      if (!hasPriceAdjustment) {
        const updatePayload: Record<string, any> = { updated_at: nowIso };
        if (patch.category !== undefined) updatePayload.category = patch.category;
        if (patch.modality !== undefined) updatePayload.modality = patch.modality;
        if (patch.gender_target !== undefined) updatePayload.gender_target = patch.gender_target;
        if (patch.duration_minutes !== undefined) updatePayload.duration_minutes = patch.duration_minutes;
        if (patch.allows_overbooking !== undefined) updatePayload.allows_overbooking = patch.allows_overbooking;

        const { error } = await db
          .from("booking_services")
          .update(updatePayload)
          .eq("store_id", storeId)
          .in("id", ownedIds);
        if (error) throw error;
      } else {
        await Promise.all(
          services.map((svc: any) => {
            const updatePayload: Record<string, any> = {
              updated_at: nowIso,
              price_cents: computeAdjustedServicePriceCents(
                svc.price_cents || 0,
                patch.price_adjustment_type!,
                patch.price_adjustment_value!,
              ),
            };
            if (patch.category !== undefined) updatePayload.category = patch.category;
            if (patch.modality !== undefined) updatePayload.modality = patch.modality;
            if (patch.gender_target !== undefined) updatePayload.gender_target = patch.gender_target;
            if (patch.duration_minutes !== undefined) updatePayload.duration_minutes = patch.duration_minutes;
            if (patch.allows_overbooking !== undefined) updatePayload.allows_overbooking = patch.allows_overbooking;

            return db
              .from("booking_services")
              .update(updatePayload)
              .eq("id", svc.id)
              .eq("store_id", storeId);
          }),
        );
      }

      return {
        status: "success" as const,
        affectedCount: ownedIds.length,
        deletedCount: 0,
        archivedCount: 0,
      };
    }

    if (input.action === "assign_resources") {
      const resourceIds = Array.from(new Set(input.resource_ids || []));
      const mode = input.resource_mode || "add";

      const { data: validResources } = resourceIds.length
        ? await db
            .from("booking_resources")
            .select("id")
            .eq("store_id", storeId)
            .in("id", resourceIds)
        : { data: [] };

      const validResourceIds = (validResources || []).map((r: any) => r.id);

      if (mode === "replace") {
        await db.from("booking_service_resources").delete().in("service_id", ownedIds);
        if (validResourceIds.length > 0) {
          const rows = ownedIds.flatMap((sid) =>
            validResourceIds.map((rid) => ({ service_id: sid, resource_id: rid })),
          );
          await db.from("booking_service_resources").insert(rows);
        }
      } else if (mode === "remove") {
        if (validResourceIds.length > 0) {
          await db
            .from("booking_service_resources")
            .delete()
            .in("service_id", ownedIds)
            .in("resource_id", validResourceIds);
        }
      } else {
        // add (upsert ignore duplicates)
        if (validResourceIds.length > 0) {
          const rows = ownedIds.flatMap((sid) =>
            validResourceIds.map((rid) => ({ service_id: sid, resource_id: rid })),
          );
          await db
            .from("booking_service_resources")
            .upsert(rows, { onConflict: "service_id,resource_id", ignoreDuplicates: true });
        }
      }

      return {
        status: "success" as const,
        affectedCount: ownedIds.length,
        deletedCount: 0,
        archivedCount: 0,
      };
    }

    // action === "delete"
    const [apptsLinked, pkgsLinked] = await Promise.all([
      db
        .from("booking_appointments")
        .select("service_id")
        .eq("store_id", storeId)
        .in("service_id", ownedIds),
      db
        .from("service_packages")
        .select("service_id")
        .eq("store_id", storeId)
        .in("service_id", ownedIds),
    ]);

    const protectedIds = new Set<string>([
      ...(apptsLinked.data || []).map((a: any) => a.service_id).filter(Boolean),
      ...(pkgsLinked.data || []).map((p: any) => p.service_id).filter(Boolean),
    ]);

    const toDeleteIds = ownedIds.filter((id) => !protectedIds.has(id));
    const toArchiveIds = ownedIds.filter((id) => protectedIds.has(id));

    if (toDeleteIds.length > 0) {
      await Promise.all([
        db.from("service_consumed_materials").delete().eq("store_id", storeId).in("service_id", toDeleteIds),
        db.from("service_collaborator_splits").delete().eq("store_id", storeId).in("service_id", toDeleteIds),
      ]);
      const { error: delErr } = await db
        .from("booking_services")
        .delete()
        .eq("store_id", storeId)
        .in("id", toDeleteIds);
      if (delErr) throw delErr;
    }

    if (toArchiveIds.length > 0) {
      const { error: archErr } = await db
        .from("booking_services")
        .update({ status: "archived", updated_at: nowIso })
        .eq("store_id", storeId)
        .in("id", toArchiveIds);
      if (archErr) throw archErr;
    }

    return {
      status: "success" as const,
      affectedCount: ownedIds.length,
      deletedCount: toDeleteIds.length,
      archivedCount: toArchiveIds.length,
    };
  });

export const deleteBookingService = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid(), permanent: z.boolean().optional() }))
  .handler(async ({ data: { id, permanent } }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) throw new Error("Loja não encontrada no contexto.");

      const db = getServerClient();

      if (permanent) {
        const [{ count: apptCount }, { count: pkgCount }] = await Promise.all([
          db
            .from("booking_appointments")
            .select("id", { count: "exact", head: true })
            .eq("store_id", storeId)
            .eq("service_id", id),
          db
            .from("service_packages")
            .select("id", { count: "exact", head: true })
            .eq("store_id", storeId)
            .eq("service_id", id),
        ]);

        if ((apptCount || 0) === 0 && (pkgCount || 0) === 0) {
          await Promise.all([
            db.from("service_consumed_materials").delete().eq("store_id", storeId).eq("service_id", id),
            db.from("service_collaborator_splits").delete().eq("store_id", storeId).eq("service_id", id),
          ]);
          const { error: delErr } = await db
            .from("booking_services")
            .delete()
            .eq("id", id)
            .eq("store_id", storeId);
          if (delErr) throw delErr;
          return { status: "success" as const, mode: "deleted" as const };
        }
      }

      const { error } = await db
        .from("booking_services")
        .update({ status: "archived", updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("store_id", storeId);

      if (error) throw error;
      return { status: "success" as const, mode: "archived" as const };
    } catch (e: unknown) {
      console.error("[booking] deleteBookingService error:", e);
      throw new Error("Erro ao remover/arquivar serviço.");
    }
  });

export const updateAppointmentStatus = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      status: z.enum([
        "pending",
        "confirmed",
        "cancelled",
        "completed",
        "checked_in",
        "no_show",
        "in_service",
      ]),
      completed_by: z.string().uuid().optional(),
      professional_employee_id: z.string().uuid().optional().nullable(),
      no_show_marked_by: z.string().uuid().optional(),
      cancelled_by: z.string().uuid().optional(),
      cancellation_reason: z.string().optional(),
      payment_method: z.enum(["pix", "credit_card", "debit_card", "cash", "package_credit", "at_location", "other"]).optional(),
      discount_cents: z.number().int().min(0).optional(),
      tip_cents: z.number().int().min(0).optional(),
      extra_items: z
        .array(
          z.object({
            id: z.string(),
            item_type: z.enum(["service", "product"]),
            reference_id: z.string().uuid().optional().nullable(),
            title: z.string().min(1),
            quantity: z.number().int().min(1).default(1),
            unit_price_cents: z.number().int().min(0),
            professional_resource_id: z.string().uuid().optional().nullable(),
          }),
        )
        .optional(),
    }),
  )
  .handler(
    async ({
      data: {
        id,
        status,
        completed_by,
        professional_employee_id,
        no_show_marked_by,
        cancelled_by,
        cancellation_reason,
        payment_method,
        discount_cents,
        tip_cents,
        extra_items,
      },
    }) => {
      try {
        const identity = await getServerIdentity();
        assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
        const storeId = await resolveTenantStoreId();
        if (!storeId) throw new Error("Loja não selecionada.");

        const db = getServerClient();

        const { data: storeRow } = await db
          .from("stores")
          .select("id, slug, plan_tier, subscription_tier, subscription_status, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, is_platform_root, quota_overrides, settings")
          .eq("id", storeId)
          .maybeSingle();
        if (storeRow) {
          assertStoreEntitlement(storeRow, { capability: "agenda_services" });
        }

        const { data: appt } = await db
          .from("booking_appointments")
          .select("id, pass_id, status, guest_name, service_id, resource_id, price_cents, booking_services(title, price_cents)")
          .eq("id", id)
          .eq("store_id", storeId)
          .maybeSingle();

        if (!appt) {
          throw new Error("Agendamento não encontrado para esta loja.");
        }

        // Se for cancelado, estorno automático do passe de sessões se houver pass_id
        if (status === "cancelled") {
          if (appt.status !== "cancelled" && appt.pass_id) {
            const { data: passRow } = await db
              .from("customer_service_passes")
              .select("id, remaining_credits, total_credits")
              .eq("id", appt.pass_id)
              .eq("store_id", storeId)
              .maybeSingle();

            if (passRow) {
              const restoredBalance = Math.min(passRow.total_credits, passRow.remaining_credits + 1);
              await db
                .from("customer_service_passes")
                .update({
                  remaining_credits: restoredBalance,
                  status: "active",
                  updated_at: new Date().toISOString(),
                })
                .eq("id", appt.pass_id)
                .eq("store_id", storeId);

              await db.from("service_pass_ledger").insert({
                pass_id: appt.pass_id,
                appointment_id: appt.id,
                movement_type: "session_cancelled_refund",
                credits_delta: 1,
                balance_after: restoredBalance,
                reason: cancellation_reason || "Reembolso automático de crédito por cancelamento do agendamento pela recepção",
              });
            }
          }
        }

        const nowIso = new Date().toISOString();
        const updatePayload: Record<string, any> = {
          status,
          updated_at: nowIso,
        };

        let checkoutTotals = null as ReturnType<typeof calculateAppointmentCheckoutTotals> | null;

        if (status === "completed") {
          updatePayload.completed_at = nowIso;
          updatePayload.completed_by = completed_by || identity?.id || null;

          if (appt && appt.status !== "completed") {
            const baseServiceCents =
              Number((appt as any).price_cents) > 0
                ? Number((appt as any).price_cents)
                : Number((appt.booking_services as any)?.price_cents || 0);
            const serviceTitle = (appt.booking_services as any)?.title || "Serviço";

            // Resolver passe (se existir) para base justa de comissão do profissional
            let passUnitPriceCents: number | null = null;
            if (appt.pass_id) {
              const { data: passInfo } = await db
                .from("customer_service_passes")
                .select("unit_price_cents")
                .eq("id", appt.pass_id)
                .eq("store_id", storeId)
                .maybeSingle();
              if (passInfo?.unit_price_cents != null) {
                passUnitPriceCents = Number(passInfo.unit_price_cents);
              }
            }

            checkoutTotals = calculateAppointmentCheckoutTotals({
              baseServiceCents,
              hasActivePass: Boolean(appt.pass_id),
              passUnitPriceCents,
              extraItems: extra_items || [],
              discountCents: discount_cents || 0,
              tipCents: tip_cents || 0,
            });

            const effectivePaymentMethod =
              payment_method || (appt.pass_id && checkoutTotals.netChargeCents === 0 ? "package_credit" : "other");

            updatePayload.payment_status = "paid";
            updatePayload.payment_method = effectivePaymentMethod;

            // 1. Baixa automática e idempotente de insumos/kits + cálculo de custo dos insumos consumidos
            let consumedProductsCostCents = 0;
            if (appt.service_id && storeId) {
              try {
                const { data: matRows } = await db
                  .from("service_consumed_materials")
                  .select("quantity, supplies:supply_id(cost_cents_per_unit)")
                  .eq("store_id", storeId)
                  .eq("service_id", appt.service_id);
                for (const m of matRows || []) {
                  const unitCost = Number((m as any)?.supplies?.cost_cents_per_unit || 0);
                  const qty = Number((m as any)?.quantity || 1);
                  consumedProductsCostCents += Math.round(unitCost * qty);
                }

                const { executeServiceSupplyDeduction } = await import("@/services/gastronomy-supplies.functions");
                await executeServiceSupplyDeduction(db, storeId, {
                  appointmentId: appt.id,
                  bookingServiceId: appt.service_id,
                  serviceTitle,
                });
                updatePayload.supplies_deducted = true;
              } catch (supErr: any) {
                console.warn("[booking] Supply deduction warning:", supErr?.message);
              }
            }

            // 2. Baixa de estoque de produtos homecare vendidos na comanda do atendimento
            const productExtras = (extra_items || []).filter(
              (item) => item.item_type === "product" && Boolean(item.reference_id),
            );
            for (const prodItem of productExtras) {
              try {
                const { data: ownedProduct } = await db
                  .from("products")
                  .select("id")
                  .eq("id", prodItem.reference_id!)
                  .eq("store_id", storeId)
                  .maybeSingle();
                if (!ownedProduct?.id) {
                  console.warn("[booking] Blocked cross-tenant homecare product stock deduction:", prodItem.reference_id);
                  continue;
                }
                const { data: variants } = await db
                  .from("product_variants")
                  .select("id, stock_on_hand")
                  .eq("product_id", ownedProduct.id)
                  .order("created_at", { ascending: true })
                  .limit(1);
                const firstVar = variants?.[0];
                if (firstVar?.id) {
                  const nextStock = Math.max(0, Number(firstVar.stock_on_hand || 0) - prodItem.quantity);
                  await db
                    .from("product_variants")
                    .update({ stock_on_hand: nextStock, updated_at: nowIso })
                    .eq("id", firstVar.id)
                    .eq("product_id", ownedProduct.id);
                }
              } catch (prodErr: any) {
                console.warn("[booking] Homecare stock deduction warning:", prodErr?.message);
              }
            }

            // 3. Lançamento financeiro idempotente: Caixa (se aberto) + DRE (financial_transactions)
            try {
              const chargeCents = checkoutTotals.netChargeCents;
              if (chargeCents > 0) {
                const [{ data: openRegister }, { data: existingCashEntry }] = await Promise.all([
                  db
                    .from("cash_registers")
                    .select("id, opened_by")
                    .eq("store_id", storeId)
                    .eq("status", "open")
                    .order("opened_at", { ascending: false })
                    .limit(1)
                    .maybeSingle(),
                  db
                    .from("cash_register_entries")
                    .select("id")
                    .eq("external_reference_id", appt.id)
                    .eq("channel_source", "appointments")
                    .limit(1)
                    .maybeSingle(),
                ]);

                const extrasSuffix =
                  (extra_items || []).length > 0
                    ? ` + ${(extra_items || []).length} item(ns)`
                    : "";

                if (openRegister && !existingCashEntry?.id) {
                  await db.from("cash_register_entries").insert({
                    cash_register_id: openRegister.id,
                    order_id: null,
                    amount_cents: chargeCents,
                    entry_type: "sale",
                    payment_method: effectivePaymentMethod,
                    notes: `Atendimento: ${serviceTitle}${extrasSuffix} (${appt.guest_name || "Cliente"})`,
                    created_by: identity?.id || openRegister.opened_by,
                    channel_source: "appointments",
                    marketplace_fee_cents: 0,
                    net_payout_cents: chargeCents,
                    external_reference_id: appt.id,
                    created_at: nowIso,
                  });
                }

                // Alimentar DRE / Fluxo de Caixa (financial_transactions) de forma idempotente
                const txNoteMarker = `[booking:${appt.id}]`;
                const { data: existingFinTx } = await db
                  .from("financial_transactions")
                  .select("id")
                  .eq("store_id", storeId)
                  .ilike("description", `%${txNoteMarker}%`)
                  .limit(1)
                  .maybeSingle();

                if (!existingFinTx?.id) {
                  await db.from("financial_transactions").insert({
                    store_id: storeId,
                    type: "income",
                    category: "Atendimentos & Serviços",
                    description: `Atendimento: ${serviceTitle}${extrasSuffix} — ${appt.guest_name || "Cliente"} ${txNoteMarker}`,
                    amount_cents: chargeCents,
                    status: "paid",
                    payment_method: effectivePaymentMethod,
                    due_date: nowIso.slice(0, 10),
                    paid_at: nowIso,
                    created_by: identity?.id || null,
                  });
                }
              }
            } catch (cashErr: any) {
              console.warn("[booking] Cash/DRE financial entry warning:", cashErr?.message);
            }

            // 4. Propagação de comissão do profissional REAL (inclusive em atendimentos via Passe/Pacote!)
            try {
              let resourceEmployeeId: string | null = null;
              let resourceDefaultRate: number | null = null;
              if (appt.resource_id) {
                const resLookup = await db
                  .from("booking_resources")
                  .select("employee_id, default_commission_rate")
                  .eq("id", appt.resource_id)
                  .eq("store_id", storeId)
                  .maybeSingle();
                if (!resLookup.error && resLookup.data) {
                  resourceEmployeeId = (resLookup.data as any).employee_id || null;
                  resourceDefaultRate =
                    (resLookup.data as any).default_commission_rate != null
                      ? Number((resLookup.data as any).default_commission_rate)
                      : null;
                }
              }

              const beneficiaryId = resolveAppointmentCommissionBeneficiary({
                explicitProfessionalEmployeeId: professional_employee_id,
                resourceEmployeeId,
                completedBy: completed_by,
                actorId: identity?.id,
              });

              if (beneficiaryId && storeId && checkoutTotals.commissionBaseCents > 0) {
                const { recordTransactionalCommissionServer } = await import("@/services/commission-orchestrator.server");
                await recordTransactionalCommissionServer(db, {
                  storeId,
                  employeeId: beneficiaryId,
                  sourceType: "booking",
                  sourceId: appt.id,
                  serviceId: appt.service_id,
                  grossBaseCents: checkoutTotals.commissionBaseCents,
                  discountCents: checkoutTotals.discountCents,
                  consumedProductsCostCents,
                  explicitRatePctOverride: resourceDefaultRate,
                  actorId: identity?.id,
                  actorRole: identity?.role ?? "professional",
                  idempotencyKey: `booking:${appt.id}:${beneficiaryId}`,
                  metadata: {
                    service_title: serviceTitle,
                    guest_name: appt.guest_name || null,
                    paid_via_pass: Boolean(appt.pass_id),
                    payment_method: effectivePaymentMethod,
                    extra_items_count: (extra_items || []).length,
                    tip_cents: checkoutTotals.tipCents,
                  },
                });
              }
            } catch (commErr: any) {
              console.warn("[booking] Commission orchestration warning:", commErr?.message);
            }
          }
        } else if (status === "no_show") {
          updatePayload.no_show_marked_at = nowIso;
          updatePayload.no_show_marked_by = no_show_marked_by || identity?.id || null;
        } else if (status === "cancelled") {
          updatePayload.cancelled_at = nowIso;
          updatePayload.cancelled_by = cancelled_by || identity?.id || null;
          if (cancellation_reason) {
            updatePayload.cancellation_reason = cancellation_reason;
          }
        }

        const richUpdatePayload =
          checkoutTotals && status === "completed"
            ? {
                ...updatePayload,
                discount_cents: checkoutTotals.discountCents,
                tip_cents: checkoutTotals.tipCents,
                final_total_cents: checkoutTotals.netChargeCents,
                extra_items: extra_items || [],
              }
            : updatePayload;

        let updRes = await db
          .from("booking_appointments")
          .update(richUpdatePayload)
          .eq("id", id)
          .eq("store_id", storeId);

        if (updRes.error && isMissingSchemaObjectError(updRes.error)) {
          updRes = await db
            .from("booking_appointments")
            .update(updatePayload)
            .eq("id", id)
            .eq("store_id", storeId);
        }

        if (updRes.error) throw updRes.error;

        // Estorno / clawback automático de comissão em cancelamento ou falta (no_show)
        if ((status === "cancelled" || status === "no_show") && storeId) {
          try {
            const { reverseTransactionalCommissionsServer } = await import("@/services/commission-orchestrator.server");
            await reverseTransactionalCommissionsServer(db, {
              storeId,
              sourceType: "booking",
              sourceId: id,
              reason: cancellation_reason || `Agendamento marcado como ${status}`,
              actorId: identity?.id,
              actorRole: identity?.role ?? "manager",
            });
          } catch (revErr) {
            console.warn("[booking] Falha ao reverter comissão do agendamento:", revErr);
          }
        }

        return { success: true, totals: checkoutTotals };
      } catch (e: unknown) {
        console.error("[booking] updateAppointmentStatus error:", e);
        throw new Error("Erro ao atualizar status do agendamento.");
      }
    },
  );

export const addClinicalRecord = createServerFn({ method: "POST" })
  .validator(
    z.object({
      appointment_id: z.string().uuid(),
      record_type: z.enum(["anamnesis", "evolution", "allergy_warning", "general_note"]),
      content: z.string().min(1),
      attachments: z
        .array(
          z.object({
            url: z.string().min(1),
            label: z.enum(["before", "after", "exam", "other"]).default("other"),
            caption: z.string().max(160).optional(),
          }),
        )
        .max(12)
        .optional(),
      structured_data: z
        .record(
          z.string(),
          z.union([
            z.string(),
            z.number(),
            z.boolean(),
            z.null(),
            z.array(z.string()),
            z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
          ]),
        )
        .optional(),
      consent_signer_name: z.string().trim().max(140).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "professional"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) throw new Error("Loja não encontrada.");

      const db = getServerClient();

      const { data: appt, error: apptErr } = await db
        .from("booking_appointments")
        .select("id, customer_id, guest_name, guest_phone, service_checklist")
        .eq("id", input.appointment_id)
        .eq("store_id", storeId)
        .single();

      if (apptErr || !appt) throw apptErr || new Error("Agendamento não encontrado.");

      const safeAttachments = (input.attachments || [])
        .map((att) => {
          const url = sanitizeClinicalAttachmentUrl(att.url);
          return url ? { url, label: att.label, caption: att.caption || null } : null;
        })
        .filter(Boolean);

      const nowIso = new Date().toISOString();
      const baseInsert: Record<string, unknown> = {
        store_id: storeId,
        customer_id: appt.customer_id || null,
        appointment_id: input.appointment_id,
        author_id: identity.id,
        record_type: input.record_type,
        content: input.content,
        attachments: safeAttachments,
      };
      const richInsert: Record<string, unknown> = {
        ...baseInsert,
        guest_name: appt.guest_name || null,
        guest_phone: appt.guest_phone || null,
        structured_data: input.structured_data || {},
        consent_signer_name: input.consent_signer_name || null,
        consent_signed_at: input.consent_signer_name ? nowIso : null,
      };

      let insRes = await db.from("crm_clinical_records").insert(richInsert).select().single();

      if (insRes.error && isMissingSchemaObjectError(insRes.error)) {
        insRes = await db.from("crm_clinical_records").insert(baseInsert).select().single();
      }

      // Se a constraint NOT NULL antiga em customer_id ainda existir no banco remoto para clientes walk-in,
      // persistir o registro estruturado em booking_appointments.service_checklist para zero bloqueio!
      if (insRes.error && !appt.customer_id && /null value in column "customer_id"|23502/i.test(String(insRes.error.message || insRes.error.code || ""))) {
        const existingChecklist = Array.isArray((appt as any).service_checklist) ? (appt as any).service_checklist : [];
        const walkInRecord = {
          id: `walkin_${crypto.randomUUID()}`,
          kind: "clinical_record",
          record_type: input.record_type,
          content: input.content,
          attachments: safeAttachments,
          structured_data: input.structured_data || {},
          consent_signer_name: input.consent_signer_name || null,
          consent_signed_at: input.consent_signer_name ? nowIso : null,
          author_id: identity.id,
          created_at: nowIso,
        };
        const { error: fallbackErr } = await db
          .from("booking_appointments")
          .update({
            service_checklist: [...existingChecklist, walkInRecord],
            updated_at: nowIso,
          })
          .eq("id", input.appointment_id)
          .eq("store_id", storeId);
        if (fallbackErr) throw fallbackErr;
        return { success: true, data: walkInRecord, persistedViaWalkInFallback: true };
      }

      if (insRes.error) throw insRes.error;
      return { success: true, data: insRes.data };
    } catch (e: unknown) {
      console.error("[booking] addClinicalRecord error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao adicionar prontuário.",
      );
    }
  });

export const listClinicalRecords = createServerFn({ method: "GET" })
  .validator(z.object({ appointment_id: z.string().uuid() }))
  .handler(async ({ data: { appointment_id } }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "professional"]);
      const storeId = await resolveTenantStoreId();

      const db = getServerClient();
      const [{ data, error }, { data: apptMeta }] = await Promise.all([
        db
          .from("crm_clinical_records")
          .select("*")
          .eq("appointment_id", appointment_id)
          .eq("store_id", storeId)
          .order("created_at", { ascending: false }),
        db
          .from("booking_appointments")
          .select("id, formula_notes, service_checklist, return_reminder_at, supplies_deducted")
          .eq("id", appointment_id)
          .eq("store_id", storeId)
          .maybeSingle(),
      ]);

      if (error) throw error;
      const walkInFallbackRows = Array.isArray((apptMeta as any)?.service_checklist)
        ? ((apptMeta as any).service_checklist as any[]).filter((item) => item?.kind === "clinical_record")
        : [];
      const rows = [...(data || []), ...walkInFallbackRows].sort(
        (a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime(),
      );
      const authorIds = Array.from(new Set(rows.map((r: any) => r.author_id).filter(Boolean)));
      const authorMap = new Map<string, any>();
      if (authorIds.length > 0) {
        const { data: authors } = await db
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", authorIds);
        for (const a of authors || []) {
          authorMap.set(a.id, a);
        }
      }
      return {
        success: true,
        data: rows.map((r: any) => ({ ...r, author: r.author_id ? authorMap.get(r.author_id) || null : null })),
        clinicalMeta: apptMeta
          ? {
              formula_notes: (apptMeta as any).formula_notes || "",
              service_checklist: Array.isArray((apptMeta as any).service_checklist)
                ? ((apptMeta as any).service_checklist as any[]).filter((item) => item?.kind !== "clinical_record")
                : [],
              return_reminder_at: (apptMeta as any).return_reminder_at || null,
              supplies_deducted: Boolean((apptMeta as any).supplies_deducted),
            }
          : null,
      };
    } catch (e: unknown) {
      console.error("[booking] listClinicalRecords error:", e);
      throw new Error("Erro ao listar prontuários.");
    }
  });


// --- RESCHEDULING, MANUAL BOOKING, RECONCILIATION & DOSSIER (DEC-275) ---

/**
 * Remarca um agendamento para nova data/horário de forma atômica.
 * Suporta cliente (titular) ou prestador (staff da loja).
 * Libera o slot anterior em resource_availabilities e reserva o novo horário com trava anti-double booking.
 */
export const rescheduleAppointment = createServerFn({ method: "POST" })
  .validator(rescheduleAppointmentSchema)
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      if (!identity?.id) throw new Error("Não autorizado.");

      const db = getServerClient();

      // 1. Buscar o agendamento
      const { data: appt, error: apptErr } = await db
        .from("booking_appointments")
        .select(`
          id, store_id, customer_id, service_id, resource_id, scheduled_at,
          duration_minutes, status, pass_id, notes, reschedule_count,
          booking_services ( id, title, duration_minutes, price_cents )
        `)
        .eq("id", input.appointment_id)
        .single();

      if (apptErr || !appt) throw new Error("Agendamento não encontrado.");

      if (appt.store_id) {
        const { data: storeRow } = await db
          .from("stores")
          .select("id, slug, plan_tier, subscription_tier, subscription_status, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, is_platform_root, quota_overrides, settings")
          .eq("id", appt.store_id)
          .maybeSingle();
        if (storeRow) {
          assertStoreEntitlement(storeRow, { capability: "agenda_services" });
        }
      }

      // 2. Verificar permissão: titular do agendamento OU staff da loja
      const isOwner = appt.customer_id === identity.id;
      let isStaff = false;
      if (!isOwner) {
        try {
          assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
          const storeId = await resolveTenantStoreId();
          isStaff = storeId === appt.store_id;
        } catch {
          isStaff = false;
        }
      }

      if (!isOwner && !isStaff) {
        throw new Error("Você não possui permissão para remarcar este agendamento.");
      }

      // 3. Validar estado do agendamento
      if (["cancelled", "completed", "no_show"].includes(appt.status)) {
        throw new Error(`Não é possível remarcar um agendamento ${appt.status === "completed" ? "já concluído" : appt.status === "cancelled" ? "cancelado" : "marcado como falta"}.`);
      }

      // 4. Validar nova data/horário futura
      const newStart = new Date(input.new_scheduled_at);
      if (Number.isNaN(newStart.getTime()) || newStart.getTime() <= Date.now()) {
        throw new Error("O novo horário deve ser uma data e hora futura válida.");
      }

      const duration = appt.duration_minutes || (appt.booking_services as any)?.duration_minutes || 60;
      const newEnd = new Date(newStart.getTime() + duration * 60000);
      const targetResourceId = input.new_resource_id || appt.resource_id;

      // 5. Anti-Double Booking Hold no novo slot
      const { data: holdRes, error: holdErr } = await db.rpc("hold_resource_slot", {
        p_resource_id: targetResourceId || appt.service_id,
        p_resource_type: targetResourceId ? "booking_resource" : "booking_service",
        p_start_at: newStart.toISOString(),
        p_end_at: newEnd.toISOString(),
      });

      if (holdErr || (holdRes && !(holdRes as any).success)) {
        throw new Error((holdRes as any)?.message || "O novo horário selecionado já está ocupado por outro atendimento.");
      }

      // 6. Liberar o slot anterior
      const oldStart = new Date(appt.scheduled_at);
      const oldEnd = new Date(oldStart.getTime() + duration * 60000);
      try {
        await db.rpc("release_resource_slot", {
          p_resource_id: appt.resource_id || appt.service_id,
          p_start_at: oldStart.toISOString(),
          p_end_at: oldEnd.toISOString(),
        });
      } catch {
        // Ignora se procedure opcional não existir
      }

      // 7. Atualizar o agendamento com rastreabilidade
      const currentCount = appt.reschedule_count || 0;
      const appendNote = input.reason
        ? `Remarcado (${isStaff ? "prestador" : "cliente"}): ${input.reason}`
        : `Remarcado de ${new Date(appt.scheduled_at).toLocaleString("pt-BR")}`;
      const updatedNotes = appt.notes ? `${appt.notes} | ${appendNote}` : appendNote;

      const { data: updatedAppt, error: updateErr } = await db
        .from("booking_appointments")
        .update({
          scheduled_at: input.new_scheduled_at,
          resource_id: targetResourceId,
          rescheduled_from_id: appt.id,
          reschedule_count: currentCount + 1,
          status: "confirmed",
          notes: updatedNotes,
          updated_at: new Date().toISOString(),
        })
        .eq("id", appt.id)
        .select()
        .single();

      if (updateErr) throw updateErr;

      // 8. Se houver passe, registrar no ledger
      if (appt.pass_id) {
        try {
          await db.from("service_pass_ledger").insert({
            pass_id: appt.pass_id,
            appointment_id: appt.id,
            movement_type: "session_booked",
            credits_delta: 0,
            balance_after: 0,
            reason: `Remarcação para ${new Date(input.new_scheduled_at).toLocaleString("pt-BR")}`,
          });
        } catch {
          // Auditoria não bloqueante
        }
      }

      return { success: true, data: updatedAppt };
    } catch (e: unknown) {
      console.error("[booking.functions] rescheduleAppointment error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao remarcar agendamento."
      );
    }
  });

/**
 * Cadastra um agendamento manual na recepção / telefone / walk-in pelo prestador.
 */
export const createManualAppointment = createServerFn({ method: "POST" })
  .validator(createManualAppointmentSchema)
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) throw new Error("Loja não encontrada no contexto operacional.");

      const db = getServerClient();

      const { data: storeRow } = await db
        .from("stores")
        .select("id, slug, plan_tier, subscription_tier, subscription_status, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, is_platform_root, quota_overrides, settings")
        .eq("id", storeId)
        .maybeSingle();
      if (storeRow) {
        assertStoreEntitlement(storeRow, { capability: "agenda_services" });
      }

      // Buscar serviço
      const { data: service, error: sErr } = await db
        .from("booking_services")
        .select("id, store_id, title, duration_minutes, price_cents, cancellation_policy, modality")
        .eq("id", input.service_id)
        .eq("store_id", storeId)
        .single();

      if (sErr || !service) throw new Error("Serviço não encontrado na loja.");

      const apptStart = new Date(input.scheduled_at);
      if (Number.isNaN(apptStart.getTime())) {
        throw new Error("Data e horário de agendamento inválidos.");
      }

      const duration = input.duration_minutes || service.duration_minutes || 60;
      const priceCents = input.price_cents !== undefined ? input.price_cents : (service.price_cents || 0);
      const apptEnd = new Date(apptStart.getTime() + duration * 60000);

      // Trava de Anti-Double Booking no banco (ignorada apenas quando recepção autoriza Encaixe)
      if (!input.allow_overbooking) {
        const targetResourceId = input.resource_id || service.id;
        const { data: holdRes, error: holdErr } = await db.rpc("hold_resource_slot", {
          p_resource_id: targetResourceId,
          p_resource_type: input.resource_id ? "booking_resource" : "booking_service",
          p_start_at: apptStart.toISOString(),
          p_end_at: apptEnd.toISOString(),
        });

        if (holdErr || (holdRes && !(holdRes as any).success)) {
          throw new Error((holdRes as any)?.message || "Este horário já está ocupado por outro atendimento.");
        }
      }

      const manualTag = input.allow_overbooking ? "[Encaixe]" : "[Lançamento Manual]";
      const baseInsertPayload = {
        store_id: storeId,
        location_id: input.location_id || null,
        service_id: service.id,
        resource_id: input.resource_id || null,
        customer_id: input.customer_id || null,
        guest_name: input.guest_name,
        guest_phone: input.guest_phone,
        scheduled_at: input.scheduled_at,
        duration_minutes: duration,
        price_cents: priceCents,
        service_title: service.title,
        cancellation_policy: service.cancellation_policy || null,
        modality: service.modality || "in_store",
        payment_status: input.payment_status || "pay_at_location",
        payment_method: input.payment_method || "at_location",
        notes: input.notes ? `${manualTag} ${input.notes}` : manualTag,
        formula_notes: input.formula_notes || null,
        service_checklist: input.service_checklist || [],
        return_reminder_at: input.return_reminder_at || null,
        supplies_deducted: Boolean(input.supplies_deducted),
        status: "confirmed",
      };

      let insManual = await db
        .from("booking_appointments")
        .insert({
          ...baseInsertPayload,
          is_overbooking_fit: Boolean(input.allow_overbooking),
          is_walk_in: Boolean(input.is_walk_in),
        })
        .select()
        .single();

      if (insManual.error && isMissingSchemaObjectError(insManual.error)) {
        insManual = await db
          .from("booking_appointments")
          .insert(baseInsertPayload)
          .select()
          .single();
      }

      if (insManual.error) throw insManual.error;

      return { status: "success" as const, data: insManual.data };
    } catch (e: unknown) {
      console.error("[booking.functions] createManualAppointment error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao cadastrar agendamento manual."
      );
    }
  });

/**
 * Reconcilia e fecha em lote agendamentos passados pendentes de finalização (Fechamento de Turno).
 */
export const reconcilePastAppointments = createServerFn({ method: "POST" })
  .validator(reconcilePastAppointmentsSchema)
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) throw new Error("Loja não encontrada no contexto.");

      const db = getServerClient();

      const { data: storeRow } = await db
        .from("stores")
        .select("id, slug, plan_tier, subscription_tier, subscription_status, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, is_platform_root, quota_overrides, settings")
        .eq("id", storeId)
        .maybeSingle();
      if (storeRow) {
        assertStoreEntitlement(storeRow, { capability: "agenda_services" });
      }
      const targetStatus = input.action === "mark_completed" ? "completed" : "no_show";
      const nowIso = new Date().toISOString();

      const updateData: Record<string, any> = {
        status: targetStatus,
        updated_at: nowIso,
      };

      if (input.action === "mark_completed") {
        updateData.completed_at = nowIso;
        updateData.completed_by = identity.id;
      } else {
        updateData.no_show_marked_at = nowIso;
        updateData.no_show_marked_by = identity.id;
      }

      // Buscar agendamentos elegíveis antes da atualização para propagar DRE, insumos e comissões sem duplicação
      const { data: beforeRows } = await db
        .from("booking_appointments")
        .select("id, status, pass_id, guest_name, service_id, resource_id, price_cents, booking_services(title, price_cents)")
        .in("id", input.appointment_ids)
        .eq("store_id", storeId);

      const { data, error } = await db
        .from("booking_appointments")
        .update(updateData)
        .in("id", input.appointment_ids)
        .eq("store_id", storeId)
        .select("id, status");

      if (error) throw error;

      if (input.action === "mark_completed" && Array.isArray(beforeRows) && beforeRows.length > 0) {
        const [{ recordTransactionalCommissionServer }, { executeServiceSupplyDeduction }] = await Promise.all([
          import("@/services/commission-orchestrator.server"),
          import("@/services/gastronomy-supplies.functions"),
        ]);

        for (const appt of beforeRows as any[]) {
          if (!appt?.id || appt.status === "completed") continue;
          try {
            const basePriceCents =
              Number(appt.price_cents) > 0
                ? Number(appt.price_cents)
                : Number(appt.booking_services?.price_cents || 0);
            const serviceTitle = appt.booking_services?.title || "Serviço";

            let passUnitPriceCents: number | null = null;
            if (appt.pass_id) {
              const { data: passInfo } = await db
                .from("customer_service_passes")
                .select("unit_price_cents")
                .eq("id", appt.pass_id)
                .eq("store_id", storeId)
                .maybeSingle();
              if (passInfo?.unit_price_cents != null) {
                passUnitPriceCents = Number(passInfo.unit_price_cents);
              }
            }

            const totals = calculateAppointmentCheckoutTotals({
              baseServiceCents: basePriceCents,
              hasActivePass: Boolean(appt.pass_id),
              passUnitPriceCents,
            });

            // 1. Baixa idempotente de insumos + custo
            let consumedProductsCostCents = 0;
            if (appt.service_id) {
              const { data: matRows } = await db
                .from("service_consumed_materials")
                .select("quantity, supplies:supply_id(cost_cents_per_unit)")
                .eq("store_id", storeId)
                .eq("service_id", appt.service_id);
              for (const m of matRows || []) {
                consumedProductsCostCents += Math.round(
                  Number((m as any)?.supplies?.cost_cents_per_unit || 0) * Number((m as any)?.quantity || 1),
                );
              }
              await executeServiceSupplyDeduction(db, storeId, {
                appointmentId: appt.id,
                bookingServiceId: appt.service_id,
                serviceTitle,
              }).catch(() => {});
            }

            // 2. DRE idempotente
            if (totals.netChargeCents > 0) {
              const txMarker = `[booking:${appt.id}]`;
              const { data: existingFinTx } = await db
                .from("financial_transactions")
                .select("id")
                .eq("store_id", storeId)
                .ilike("description", `%${txMarker}%`)
                .limit(1)
                .maybeSingle();

              if (!existingFinTx?.id) {
                await db.from("financial_transactions").insert({
                  store_id: storeId,
                  type: "income",
                  category: "Atendimentos & Serviços",
                  description: `Atendimento (Fechamento de Turno): ${serviceTitle} — ${appt.guest_name || "Cliente"} ${txMarker}`,
                  amount_cents: totals.netChargeCents,
                  status: "paid",
                  payment_method: "other",
                  due_date: nowIso.slice(0, 10),
                  paid_at: nowIso,
                  created_by: identity.id,
                });
              }
            }

            // 3. Comissão idempotente para o profissional real
            let resourceEmployeeId: string | null = null;
            let resourceDefaultRate: number | null = null;
            if (appt.resource_id) {
              const resLookup = await db
                .from("booking_resources")
                .select("employee_id, default_commission_rate")
                .eq("id", appt.resource_id)
                .eq("store_id", storeId)
                .maybeSingle();
              if (!resLookup.error && resLookup.data) {
                resourceEmployeeId = (resLookup.data as any).employee_id || null;
                resourceDefaultRate =
                  (resLookup.data as any).default_commission_rate != null
                    ? Number((resLookup.data as any).default_commission_rate)
                    : null;
              }
            }

            const beneficiaryId = resolveAppointmentCommissionBeneficiary({
              resourceEmployeeId,
              completedBy: identity.id,
              actorId: identity.id,
            });
            if (beneficiaryId && totals.commissionBaseCents > 0) {
              await recordTransactionalCommissionServer(db, {
                storeId,
                employeeId: beneficiaryId,
                sourceType: "booking",
                sourceId: appt.id,
                serviceId: appt.service_id,
                grossBaseCents: totals.commissionBaseCents,
                consumedProductsCostCents,
                explicitRatePctOverride: resourceDefaultRate,
                actorId: identity.id,
                actorRole: identity.role ?? "manager",
                idempotencyKey: `booking:${appt.id}:${beneficiaryId}`,
                metadata: {
                  service_title: serviceTitle,
                  guest_name: appt.guest_name || null,
                  paid_via_pass: Boolean(appt.pass_id),
                  reconciled_batch: true,
                },
              });
            }
          } catch (batchErr) {
            console.warn("[booking] reconcilePastAppointments item sync warning:", appt.id, batchErr);
          }
        }
      } else if (input.action === "mark_no_show") {
        const { reverseTransactionalCommissionsServer } = await import("@/services/commission-orchestrator.server");
        for (const apptId of input.appointment_ids) {
          await reverseTransactionalCommissionsServer(db, {
            storeId,
            sourceType: "booking",
            sourceId: apptId,
            reason: "Falta (No-Show) registrada no fechamento de turno",
            actorId: identity.id,
            actorRole: identity.role ?? "manager",
          }).catch(() => {});
        }
      }
      return { success: true, updated_count: data?.length || 0, target_status: targetStatus };
    } catch (e: unknown) {
      console.error("[booking.functions] reconcilePastAppointments error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao reconciliar agendamentos passados."
      );
    }
  });

/**
 * Retorna o dossiê detalhado e auditável de um agendamento.
 * Disponível para o cliente titular do agendamento ou para a equipe da loja prestadora.
 */
export const getAppointmentDossier = createServerFn({ method: "GET" })
  .validator(z.object({ appointment_id: z.string().uuid() }))
  .handler(async ({ data: { appointment_id } }) => {
    try {
      const identity = await getServerIdentity().catch(() => null);
      const db = getServerClient();

      const { data: appt, error: apptErr } = await db
        .from("booking_appointments")
        .select(`
          id, store_id, service_id, resource_id, customer_id, guest_name, guest_phone,
          scheduled_at, duration_minutes, status, notes, pass_id, session_number,
          price_cents, service_title, cancellation_policy, modality, payment_status,
          payment_method, rescheduled_from_id, reschedule_count, cancelled_by,
          cancellation_reason, cancelled_at, check_in_at, no_show_marked_at,
          formula_notes, service_checklist, return_reminder_at, supplies_deducted,
          completed_at, created_at, updated_at,
          booking_services ( id, title, duration_minutes, price_cents, category, included_items, guidelines, cancellation_policy, modality ),
          booking_resources ( id, name, resource_type ),
          stores ( id, name, slug, avatar_url, settings, address_line:address, city, state, phone )
        `)
        .eq("id", appointment_id)
        .single();

      if (apptErr || !appt) throw new Error("Agendamento não encontrado.");

      // Verificar permissão
      const isCustomer = identity?.id && appt.customer_id === identity.id;
      let isStaff = false;
      if (identity?.id && !isCustomer) {
        try {
          assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
          const storeId = await resolveTenantStoreId();
          isStaff = storeId === appt.store_id;
        } catch {
          isStaff = false;
        }
      }

      if (!isCustomer && !isStaff) {
        throw new Error("Acesso negado ao dossiê do agendamento.");
      }

      return {
        success: true,
        data: appt,
        permissions: {
          can_cancel: ["pending", "confirmed"].includes(appt.status),
          can_reschedule: ["pending", "confirmed"].includes(appt.status),
          can_check_in: isStaff && ["pending", "confirmed"].includes(appt.status),
          can_complete: isStaff && ["in_service", "checked_in", "confirmed"].includes(appt.status),
          can_mark_no_show: isStaff && ["pending", "confirmed"].includes(appt.status),
          is_staff: isStaff,
          is_customer: Boolean(isCustomer),
        },
      };
    } catch (e: unknown) {
      console.error("[booking.functions] getAppointmentDossier error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao carregar dossiê do agendamento."
      );
    }
  });

export const updateAppointmentClinicalNotesSchema = z.object({
  appointment_id: z.string().uuid(),
  formula_notes: z.string().optional().nullable(),
  service_checklist: z.array(z.record(z.string(), z.unknown())).optional(),
  return_reminder_at: z.string().datetime().optional().nullable(),
  supplies_deducted: z.boolean().optional(),
});

/**
 * Atualiza anotações clínicas, fórmulas químicas, checklist técnico e lembrete de retorno
 * em um agendamento da vertical de Serviços & Especialistas.
 */
export const updateAppointmentClinicalNotes = createServerFn({ method: "POST" })
  .validator((data: z.infer<typeof updateAppointmentClinicalNotesSchema>) =>
    updateAppointmentClinicalNotesSchema.parse(data),
  )
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) throw new Error("Loja não encontrada no contexto operacional.");

      const db = getServerClient();
      const { data: storeRow } = await db
        .from("stores")
        .select("id, slug, plan_tier, subscription_tier, subscription_status, vertical_sku, primary_niche_id, enabled_niches, enabled_modules, is_platform_root, quota_overrides, settings")
        .eq("id", storeId)
        .maybeSingle();
      if (storeRow) {
        assertStoreEntitlement(storeRow, { capability: "agenda_services" });
      }

      const patch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (input.formula_notes !== undefined) patch.formula_notes = input.formula_notes;
      if (input.service_checklist !== undefined) patch.service_checklist = input.service_checklist;
      if (input.return_reminder_at !== undefined) patch.return_reminder_at = input.return_reminder_at;
      if (input.supplies_deducted !== undefined) patch.supplies_deducted = input.supplies_deducted;

      const { data, error } = await db
        .from("booking_appointments")
        .update(patch)
        .eq("id", input.appointment_id)
        .eq("store_id", storeId)
        .select("id, formula_notes, service_checklist, return_reminder_at, supplies_deducted, updated_at")
        .single();

      if (error || !data) throw error || new Error("Agendamento não encontrado.");
      return { status: "success" as const, data };
    } catch (e: unknown) {
      console.error("[booking.functions] updateAppointmentClinicalNotes error:", e);
      throw new Error(
        (e instanceof Error ? e.message : String(e)) || "Erro ao salvar ficha técnica do atendimento.",
      );
    }
  });

// --- BELASIS / BELEZA: EQUIPE, BLOQUEIOS DE HORÁRIO & LISTA DE ESPERA ---

export const listWorkspaceTeamForBooking = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
    const storeId = await resolveTenantStoreId();
    if (!storeId) return [];

    const db = getServerClient();
    const { data: members, error } = await db
      .from("workspace_members")
      .select("profile_id, role, commission_enabled, store_commission_rate")
      .eq("store_id", storeId);

    if (error || !members || members.length === 0) return [];
    const profileIds = Array.from(new Set(members.map((m: any) => m.profile_id).filter(Boolean)));
    const { data: profiles } = await db
      .from("profiles")
      .select("id, full_name, email, avatar_url, phone")
      .in("id", profileIds);
    const pMap = new Map<string, any>();
    for (const p of profiles || []) pMap.set(p.id, p);

    return members.map((m: any) => {
      const p = pMap.get(m.profile_id) || {};
      return {
        profile_id: m.profile_id,
        full_name: p.full_name || p.email || "Colaborador",
        email: p.email || null,
        avatar_url: p.avatar_url || null,
        phone: p.phone || null,
        role: m.role,
        commission_enabled: m.commission_enabled !== false,
        store_commission_rate: m.store_commission_rate != null ? Number(m.store_commission_rate) : null,
      };
    });
  } catch (e) {
    console.warn("[booking.functions] listWorkspaceTeamForBooking warning:", e);
    return [];
  }
});

export const listResourceBlocks = createServerFn({ method: "GET" })
  .validator(
    z
      .object({
        date_from: z.string().optional(),
        date_to: z.string().optional(),
        resource_id: z.string().uuid().optional(),
      })
      .optional(),
  )
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) return { status: "success" as const, data: [] };

      const db = getServerClient();
      let query = db
        .from("booking_resource_blocks")
        .select("id, store_id, resource_id, starts_at, ends_at, block_type, reason, created_at, booking_resources(id, name)")
        .eq("store_id", storeId)
        .order("starts_at", { ascending: true });

      if (input?.date_from) query = query.gte("ends_at", input.date_from);
      if (input?.date_to) query = query.lte("starts_at", input.date_to);
      if (input?.resource_id) query = query.eq("resource_id", input.resource_id);

      const { data, error } = await query;
      if (error && isMissingSchemaObjectError(error)) {
        return { status: "success" as const, data: [], migrationPending: true };
      }
      if (error) throw error;
      return { status: "success" as const, data: data || [] };
    } catch (e: unknown) {
      console.error("[booking.functions] listResourceBlocks error:", e);
      return { status: "success" as const, data: [] };
    }
  });

export const createResourceBlock = createServerFn({ method: "POST" })
  .validator(
    z.object({
      resource_id: z.string().uuid().nullable().optional(),
      starts_at: z.string().datetime(),
      ends_at: z.string().datetime(),
      block_type: z.enum(["break", "day_off", "vacation", "maintenance", "meeting", "other"]).default("break"),
      reason: z.string().trim().max(240).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
    const storeId = await resolveTenantStoreId();
    if (!storeId) throw new Error("Loja não encontrada no contexto.");

    if (new Date(input.ends_at) <= new Date(input.starts_at)) {
      throw new Error("O horário de término do bloqueio deve ser posterior ao início.");
    }

    const db = getServerClient();
    if (input.resource_id) {
      const { data: ownedRes } = await db
        .from("booking_resources")
        .select("id")
        .eq("id", input.resource_id)
        .eq("store_id", storeId)
        .maybeSingle();
      if (!ownedRes?.id) throw new Error("Profissional/recurso não encontrado para esta loja.");
    }
    const { data, error } = await db
      .from("booking_resource_blocks")
      .insert({
        store_id: storeId,
        resource_id: input.resource_id || null,
        starts_at: input.starts_at,
        ends_at: input.ends_at,
        block_type: input.block_type,
        reason: input.reason || null,
        created_by: identity.id,
      })
      .select()
      .single();

    if (error) {
      if (isMissingSchemaObjectError(error)) {
        throw new Error("A tabela de bloqueios de agenda requer aplicação da migration SQL mais recente.");
      }
      throw new Error(error.message || "Erro ao criar bloqueio de horário.");
    }
    return { status: "success" as const, data };
  });

export const deleteResourceBlock = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data: { id } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
    const storeId = await resolveTenantStoreId();
    if (!storeId) throw new Error("Loja não encontrada no contexto.");

    const db = getServerClient();
    const { error } = await db
      .from("booking_resource_blocks")
      .delete()
      .eq("id", id)
      .eq("store_id", storeId);

    if (error) throw new Error(error.message || "Erro ao remover bloqueio.");
    return { status: "success" as const };
  });

export const listBookingWaitlist = createServerFn({ method: "GET" })
  .validator(z.object({ status: z.string().optional() }).optional())
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
      const storeId = await resolveTenantStoreId();
      if (!storeId) return { status: "success" as const, data: [] };

      const db = getServerClient();
      let query = db
        .from("booking_waitlist")
        .select("id, store_id, service_id, resource_id, guest_name, guest_phone, preferred_date, preferred_period, status, notes, notified_at, created_at, booking_services(id, title, price_cents, duration_minutes), booking_resources(id, name)")
        .eq("store_id", storeId)
        .order("preferred_date", { ascending: true })
        .order("created_at", { ascending: true });

      if (input?.status && input.status !== "all") {
        query = query.eq("status", input.status);
      }

      const { data, error } = await query;
      if (error && isMissingSchemaObjectError(error)) {
        return { status: "success" as const, data: [], migrationPending: true };
      }
      if (error) throw error;
      return { status: "success" as const, data: data || [] };
    } catch (e) {
      console.error("[booking.functions] listBookingWaitlist error:", e);
      return { status: "success" as const, data: [] };
    }
  });

export const addToBookingWaitlist = createServerFn({ method: "POST" })
  .validator(
    z.object({
      service_id: z.string().uuid().nullable().optional(),
      resource_id: z.string().uuid().nullable().optional(),
      guest_name: z.string().trim().min(2, "Informe o nome do cliente."),
      guest_phone: z.string().trim().max(40).optional(),
      preferred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      preferred_period: z.enum(["any", "morning", "afternoon", "evening"]).default("any"),
      notes: z.string().trim().max(300).optional(),
    }),
  )
  .handler(async ({ data: input }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
    const storeId = await resolveTenantStoreId();
    if (!storeId) throw new Error("Loja não encontrada no contexto.");

    const db = getServerClient();
    if (input.service_id) {
      const { data: ownedSvc } = await db
        .from("booking_services")
        .select("id")
        .eq("id", input.service_id)
        .eq("store_id", storeId)
        .maybeSingle();
      if (!ownedSvc?.id) throw new Error("Serviço não encontrado para esta loja.");
    }
    if (input.resource_id) {
      const { data: ownedRes } = await db
        .from("booking_resources")
        .select("id")
        .eq("id", input.resource_id)
        .eq("store_id", storeId)
        .maybeSingle();
      if (!ownedRes?.id) throw new Error("Profissional/recurso não encontrado para esta loja.");
    }
    const { data, error } = await db
      .from("booking_waitlist")
      .insert({
        store_id: storeId,
        service_id: input.service_id || null,
        resource_id: input.resource_id || null,
        guest_name: input.guest_name,
        guest_phone: input.guest_phone || null,
        preferred_date: input.preferred_date,
        preferred_period: input.preferred_period,
        notes: input.notes || null,
        status: "waiting",
        created_by: identity.id,
      })
      .select()
      .single();

    if (error) {
      if (isMissingSchemaObjectError(error)) {
        throw new Error("A tabela de lista de espera requer aplicação da migration SQL mais recente.");
      }
      throw new Error(error.message || "Erro ao adicionar à lista de espera.");
    }
    return { status: "success" as const, data };
  });

export const updateBookingWaitlistStatus = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      status: z.enum(["waiting", "notified", "booked", "cancelled", "expired"]),
    }),
  )
  .handler(async ({ data: { id, status } }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "gerente", "professional"]);
    const storeId = await resolveTenantStoreId();
    if (!storeId) throw new Error("Loja não encontrada no contexto.");

    const db = getServerClient();
    const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
    if (status === "notified") patch.notified_at = new Date().toISOString();

    const { error } = await db
      .from("booking_waitlist")
      .update(patch)
      .eq("id", id)
      .eq("store_id", storeId);

    if (error) throw new Error(error.message || "Erro ao atualizar lista de espera.");
    return { status: "success" as const };
  });
