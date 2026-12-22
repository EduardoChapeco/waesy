import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";
import { isUuid } from "@/lib/utils";
import {
  HELPDESK_DEFAULT_MACROS,
  HELPDESK_PRIORITY_SLA_MINUTES,
  buildDeterministicKbReplySuggestion,
  computeDualSlaState,
  filterPublicSupportMessages,
  formatTicketProtocol,
  normalizeStoreSupportFaqs,
  type HelpdeskCategory,
  type HelpdeskChannel,
  type HelpdeskPriority,
  type HelpdeskStatus,
  type StoreSupportFaqItem,
  type SupportMacroItem,
} from "@/lib/support/helpdesk-engine";
import type { TaskAttachmentItem } from "@/lib/tasks/pipe-engine";

// ---------------------------------------------------------------------------
// Helpers de Segurança Multi-Tenant
// ---------------------------------------------------------------------------

async function requireSupportStoreAccess(storeId: string) {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, STAFF_ROLES, storeId);
  return identity;
}

// ---------------------------------------------------------------------------
// Types & Schemas
// ---------------------------------------------------------------------------

export type TicketCategory = HelpdeskCategory;
export type TicketPriority = HelpdeskPriority;
export type TicketStatus = HelpdeskStatus;
export type TicketChannel = HelpdeskChannel;

export interface SupportTicketItem {
 id: string;
 store_id: string;
 ticket_number: number;
 ticket_code?: string;
 subject: string;
 category: TicketCategory;
 reason_label?: string | null;
 priority: TicketPriority;
 status: TicketStatus;
 channel?: TicketChannel;
 customer_id?: string | null;
 customer_name?: string | null;
 customer_email?: string | null;
 customer_avatar_url?: string | null;
 customer_phone?: string | null;
 trace_hash?: string | null;
 entity_trace_hash?: string | null;
 sac_function_role?: string | null;
 assigned_to_profile_id?: string | null;
 assigned_to_name?: string | null;
 thread_id?: string | null;
 source_origin?: "operator_ticket" | "chat_sac" | "tourism_incident" | "customer_portal";
 order_id?: string | null;
 booking_id?: string | null;
 tour_id?: string | null;
 linked_proposal_id?: string | null;
 attachment_urls?: string[];
 sla_due_at?: string | null;
 first_response_sla_due_at?: string | null;
 first_responded_at?: string | null;
 resolved_at?: string | null;
 sla_minutes?: number;
 sla_paused_at?: string | null;
 sla_paused_total_seconds?: number;
 csat_score?: number | null;
 csat_comment?: string | null;
 csat_submitted_at?: string | null;
 linked_task_id?: string | null;
 timer_spent_seconds?: number;
 created_at: string;
 updated_at: string;
}

export function computePausableSlaState(
  ticket: {
    sla_due_at?: string | null;
    sla_paused_at?: string | null;
    sla_paused_total_seconds?: number | null;
    status?: string;
  },
  nowMs: number = Date.now(),
): {
  isPaused: boolean;
  isBreached: boolean;
  remainingMinutes: number | null;
  pausedTotalMinutes: number;
} {
  const isWaitingCustomer = ticket.status === "waiting_customer";
  const isPaused = Boolean(ticket.sla_paused_at) || isWaitingCustomer;
  const basePausedSec = Math.max(0, Number(ticket.sla_paused_total_seconds || 0));
  const activePauseSec = Boolean(ticket.sla_paused_at)
    ? Math.max(0, Math.floor((nowMs - new Date(ticket.sla_paused_at!).getTime()) / 1000))
    : 0;
  const pausedTotalMinutes = Math.round((basePausedSec + activePauseSec) / 60);

  if (!ticket.sla_due_at) {
    return { isPaused, isBreached: false, remainingMinutes: null, pausedTotalMinutes };
  }

  const effectiveNow = Boolean(ticket.sla_paused_at)
    ? new Date(ticket.sla_paused_at!).getTime()
    : nowMs;
  const dueMs = new Date(ticket.sla_due_at).getTime();
  const remainingMinutes = Math.floor((dueMs - effectiveNow) / 60000);
  const isClosed = ticket.status === "resolved" || ticket.status === "closed";

  return {
    isPaused,
    isBreached: !isClosed && !isPaused && remainingMinutes < 0,
    remainingMinutes,
    pausedTotalMinutes,
  };
}

export { computeDualSlaState, filterPublicSupportMessages, formatTicketProtocol };
export type { StoreSupportFaqItem, SupportMacroItem };

export interface CustomerSuccessSheetRowDTO {
 id: string;
 entity_type: "trip" | "order" | "contract" | "dossier";
 entity_id: string;
 entity_code: string;
 entity_trace_hash: string;
 title: string;
 subtitle: string;
 service_date?: string | null;
 total_cents: number;
 status: string;
 customer_id?: string | null;
 customer_name: string;
 customer_phone?: string | null;
 customer_avatar_url?: string | null;
 customer_trace_hash: string;
 thread_id?: string | null;
 trip_id?: string | null;
 pnr_locator?: string | null;
 operator_package_id?: string | null;
 operator_name?: string | null;
 assigned_agent_name?: string | null;
 steps: {
   docs_received: boolean;
   contract_signed: boolean;
   payment_verified: boolean;
   issuance_completed: boolean;
   vouchers_sent: boolean;
   onboarding_ready: boolean;
   cs_completed: boolean;
 };
 completed_steps_count: number;
 progress_percent: number;
 linked_tasks_count: number;
 open_tickets_count: number;
}

export interface SupportMessageItem {
 id: string;
 ticket_id: string;
 sender_profile_id?: string | null;
 author_name?: string | null;
 is_staff_reply: boolean;
 is_internal?: boolean;
 message: string;
 attachment_url?: string | null;
 attachments?: TaskAttachmentItem[];
 created_at: string;
}

const SupportAttachmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string().url(),
  mimeType: z.string().optional(),
  sizeBytes: z.number().optional(),
  mediaKind: z.enum(["image", "pdf", "document", "audio", "video"]).optional(),
  storageBucket: z.string().optional(),
  storagePath: z.string().optional(),
  addedAt: z.string().optional(),
});

const TicketCategoryEnum = z.enum([
  "flight_change",
  "baggage",
  "refund",
  "reschedule",
  "defect_exchange",
  "finance",
  "system_bug",
  "integration",
  "tourism",
  "account",
  "other",
]);

const TicketChannelEnum = z.enum([
  "web_portal",
  "whatsapp",
  "official_app",
  "email",
  "internal",
]);

export const CreateSupportTicketSchema = z.object({
 store_id: z.string().uuid(),
 subject: z.string().min(4, "Assunto deve ter pelo menos 4 caracteres"),
 category: TicketCategoryEnum.default("other"),
 reason_label: z.string().max(120).optional().nullable(),
 priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
 channel: TicketChannelEnum.default("web_portal"),
 initial_message: z.string().min(5, "Descreva o problema em detalhes"),
 attachment_url: z.string().optional().nullable(),
 attachment_urls: z.array(z.string()).default([]),
 attachments: z.array(SupportAttachmentSchema).optional(),
 customer_id: z.string().uuid().optional().nullable(),
 customer_name: z.string().optional().nullable(),
 customer_email: z.string().optional().nullable(),
 customer_phone: z.string().optional().nullable(),
 department_slug: z.string().max(80).optional().nullable(),
 assigned_to_profile_id: z.string().uuid().optional().nullable(),
 thread_id: z.string().uuid().optional().nullable(),
 order_id: z.string().uuid().optional().nullable(),
 booking_id: z.string().uuid().optional().nullable(),
 tour_id: z.string().uuid().optional().nullable(),
 sla_minutes: z.number().int().min(15).optional(),
 source_inquiry_id: z.string().uuid().optional().nullable(),
});

export const AddTicketMessageSchema = z.object({
 ticket_id: z.string().uuid(),
 message: z.string().trim().min(2, "Mensagem não pode ser vazia"),
 attachment_url: z.string().optional().nullable(),
 attachments: z.array(SupportAttachmentSchema).optional(),
 is_internal: z.boolean().default(false),
 notify_whatsapp: z.boolean().optional().default(true),
});

// ---------------------------------------------------------------------------
// Server Functions
// ---------------------------------------------------------------------------

export const listSupportTickets = createServerFn({ method: "GET" })
 .validator(
 z.object({
 store_id: z.string().uuid(),
 status: z.string().optional(),
 })
 )
 .handler(async ({ data }): Promise<SupportTicketItem[]> => {
 await requireSupportStoreAccess(data.store_id);

 const db = getServerClient();
 let query = db
 .from("operator_support_tickets")
 .select("*")
 .eq("store_id", data.store_id)
 .order("updated_at", { ascending: false });

 if (data.status && data.status !== "all") {
 query = query.eq("status", data.status);
 }

 const [opRes, chatSacRes, incRes, portalRes] = await Promise.all([
   query,
   db
     .from("store_support_tickets")
     .select("*")
     .eq("store_id", data.store_id)
     .order("created_at", { ascending: false })
     .limit(50),
   db
     .from("tourism_incident_tickets")
     .select("*")
     .eq("store_id", data.store_id)
     .order("created_at", { ascending: false })
     .limit(50),
   db
     .from("support_tickets")
     .select("*")
     .eq("store_id", data.store_id)
     .order("updated_at", { ascending: false })
     .limit(50),
 ]);

 if (opRes.error) throw opRes.error;
 const opTickets = (opRes.data || []) as any[];
 const chatTickets = (chatSacRes.data || []) as any[];
 const incidents = (incRes.data || []) as any[];
 const portalTickets = (portalRes.data || []) as any[];

 const profileIds = Array.from(
   new Set(
     [
       ...opTickets.map((t) => t.customer_id),
       ...opTickets.map((t) => t.assigned_to_profile_id || t.assigned_to),
       ...chatTickets.map((t) => t.customer_id),
       ...portalTickets.map((t) => t.customer_id),
       ...portalTickets.map((t) => t.assigned_employee_id),
     ].filter(isUuid)
   )
 );

 const profileMap = new Map<string, { full_name?: string; avatar_url?: string; phone?: string; email?: string }>();
 if (profileIds.length > 0) {
   const { data: profiles } = await db
     .from("profiles")
     .select("id, full_name, avatar_url, phone, email")
     .in("id", profileIds);
   for (const p of profiles || []) {
     profileMap.set(p.id, p as any);
   }
 }

 const shortHash = (prefix: string, seed?: string | null) => {
   const cleaned = String(seed || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
   return `#${prefix}-${cleaned.slice(-4) || "0000"}`;
 };

 const enrichedOp: SupportTicketItem[] = opTickets.map((t: any, idx: number) => {
   const prof = t.customer_id ? profileMap.get(t.customer_id) : undefined;
   const assigneeId = t.assigned_to_profile_id || t.assigned_to || null;
   const assigneeProf = assigneeId ? profileMap.get(assigneeId) : undefined;
   const custName = t.customer_name || prof?.full_name || null;
   const custTrace = custName || t.customer_id ? shortHash("CLI", t.customer_id || custName) : null;
   const entTrace = t.tour_id
     ? shortHash("TRP", t.tour_id)
     : t.order_id
       ? shortHash("PED", t.order_id)
       : t.booking_id
         ? shortHash("AGD", t.booking_id)
         : null;
   const roleKey =
     t.category === "tourism" || t.category === "flight_change" || t.category === "baggage"
       ? "operadora_cia"
       : t.category === "finance" || t.category === "refund"
         ? "reembolso_financeiro"
         : t.priority === "urgent" || t.priority === "high"
           ? "sac_pepinos"
           : "customer_success";
   const ticketNum = Number(t.ticket_number || idx + 100);
   const protocol = t.ticket_code && String(t.ticket_code).startsWith("#TK-")
     ? t.ticket_code
     : formatTicketProtocol(ticketNum, t.created_at);
   return {
     ...t,
     ticket_number: ticketNum,
     ticket_code: protocol,
     channel: (t.channel || (t.thread_id ? "whatsapp" : "web_portal")) as TicketChannel,
     assigned_to_profile_id: assigneeId,
     assigned_to_name: assigneeProf?.full_name || null,
     customer_name: custName,
     customer_email: t.customer_email || prof?.email || null,
     customer_avatar_url: prof?.avatar_url || null,
     customer_phone: t.customer_phone || prof?.phone || null,
     trace_hash: custTrace,
     entity_trace_hash: entTrace,
     sac_function_role: roleKey,
     source_origin: "operator_ticket",
   };
 });

 const enrichedChatSac: SupportTicketItem[] = chatTickets
   .filter((ct: any) => !enrichedOp.some((op) => op.subject.includes(ct.title)))
   .map((ct: any, idx: number) => {
     let meta: Record<string, any> = {};
     if (typeof ct.resolution_notes === "string" && ct.resolution_notes.startsWith("{")) {
       try {
         meta = JSON.parse(ct.resolution_notes);
       } catch {
         meta = {};
       }
     }
     const prof = ct.customer_id ? profileMap.get(ct.customer_id) : undefined;
     const custName = meta.customer_name || prof?.full_name || "Cliente App/Chat";
     const custAvatar = meta.customer_avatar_url || prof?.avatar_url || null;
     const mappedStatus: TicketStatus =
       ct.status === "under_review" || ct.status === "action_required"
         ? "in_progress"
         : ct.status === "resolved"
           ? "resolved"
           : "open";
     const channel: TicketChannel =
       meta.source === "branded_app_portal" ? "official_app" : ct.thread_id ? "whatsapp" : "web_portal";
     return {
       id: ct.id,
       store_id: ct.store_id,
       ticket_number: 500 + idx,
       ticket_code: ct.ticket_code || formatTicketProtocol(500 + idx, ct.created_at),
       subject: ct.title,
       category: (meta.linked_entity_type === "trip" ? "tourism" : ct.ticket_type === "return_exchange" ? "defect_exchange" : ct.ticket_type === "billing_pix" ? "finance" : "other") as TicketCategory,
       priority: (ct.priority || "normal") as TicketPriority,
       status: mappedStatus,
       channel,
       customer_id: ct.customer_id || null,
       customer_name: custName,
       customer_phone: meta.customer_phone || prof?.phone || null,
       customer_avatar_url: custAvatar,
       trace_hash: meta.trace_hash || shortHash("CLI", ct.customer_id || custName),
       entity_trace_hash: meta.linked_entity_code || (meta.linked_entity_id ? shortHash("TRP", meta.linked_entity_id) : null),
       sac_function_role: meta.sac_function_role || "sac_pepinos",
       thread_id: ct.thread_id || null,
       linked_task_id: ct.linked_task_id || null,
       csat_score: ct.csat_score ?? meta.csat?.rating ?? null,
       csat_comment: ct.csat_comment ?? meta.csat?.comment ?? null,
       source_origin: "chat_sac",
       created_at: ct.created_at,
       updated_at: ct.updated_at || ct.created_at,
     };
   });

 const enrichedPortal: SupportTicketItem[] = portalTickets.map((pt: any, idx: number) => {
   const prof = pt.customer_id ? profileMap.get(pt.customer_id) : undefined;
   const assigneeProf = pt.assigned_employee_id ? profileMap.get(pt.assigned_employee_id) : undefined;
   const mappedStatus: TicketStatus =
     pt.status === "pending"
       ? "waiting_customer"
       : pt.status === "resolved"
         ? "resolved"
         : pt.status === "closed"
           ? "closed"
           : "open";
   return {
     id: pt.id,
     store_id: pt.store_id,
     ticket_number: 700 + idx,
     ticket_code: pt.ticket_code || formatTicketProtocol(700 + idx, pt.created_at),
     subject: pt.subject || "Chamado do Portal",
     category: (pt.context_type === "rma" ? "defect_exchange" : pt.context_type === "order" ? "finance" : "other") as TicketCategory,
     priority: (pt.priority || "normal") as TicketPriority,
     status: mappedStatus,
     channel: (pt.channel || "web_portal") as TicketChannel,
     customer_id: pt.customer_id || null,
     customer_name: prof?.full_name || "Cliente Portal",
     customer_email: prof?.email || null,
     customer_phone: prof?.phone || null,
     customer_avatar_url: prof?.avatar_url || null,
     assigned_to_profile_id: pt.assigned_employee_id || null,
     assigned_to_name: assigneeProf?.full_name || null,
     order_id: pt.context_type === "order" ? pt.context_id : null,
     sla_due_at: pt.sla_due_at || null,
     first_response_sla_due_at: pt.first_response_sla_due_at || null,
     first_responded_at: pt.first_responded_at || null,
     sla_paused_at: pt.sla_paused_at || null,
     sla_paused_total_seconds: Number(pt.sla_paused_total_seconds || 0),
     csat_score: pt.csat_score ?? null,
     csat_comment: pt.csat_comment ?? null,
     csat_submitted_at: pt.csat_submitted_at ?? null,
     linked_task_id: pt.linked_task_id || null,
     trace_hash: shortHash("CLI", pt.customer_id || pt.id),
     sac_function_role: "customer_success",
     source_origin: "customer_portal",
     created_at: pt.created_at,
     updated_at: pt.updated_at || pt.created_at,
   };
 });

 const enrichedIncidents: SupportTicketItem[] = incidents.map((inc: any, idx: number) => {
   const mappedStatus: TicketStatus =
     inc.status === "resolved" || inc.status === "closed"
       ? "resolved"
       : inc.status === "open"
         ? "open"
         : "in_progress";
   return {
     id: inc.id,
     store_id: inc.store_id,
     ticket_number: 800 + idx,
     ticket_code: formatTicketProtocol(800 + idx, inc.created_at),
     subject: `${inc.airline_code ? `[${inc.airline_code}] ` : ""}${inc.description || "Incidente de Viagem"}`,
     category: "flight_change",
     priority: (inc.priority || "high") as TicketPriority,
     status: mappedStatus,
     channel: "whatsapp",
     customer_name: inc.passenger_name || "Passageiro em Viagem",
     customer_phone: inc.passenger_contact || null,
     trace_hash: shortHash("CLI", inc.passenger_name || inc.id),
     entity_trace_hash: inc.booking_reference ? `#PNR-${String(inc.booking_reference).toUpperCase()}` : shortHash("TRP", inc.id),
     sac_function_role: "sac_pepinos",
     source_origin: "tourism_incident",
     created_at: inc.created_at,
     updated_at: inc.updated_at || inc.created_at,
   };
 });

 const allMerged = [...enrichedOp, ...enrichedPortal, ...enrichedChatSac, ...enrichedIncidents].sort(
   (a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime()
 );

 if (data.status && data.status !== "all") {
   return allMerged.filter((t) => t.status === data.status);
 }
 return allMerged;
 });

export const getSupportTicketDetails = createServerFn({ method: "GET" })
 .validator(z.object({ ticket_id: z.string().uuid(), store_id: z.string().uuid().optional() }))
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 const db = getServerClient();

 // 1. Tentar operator_support_tickets (principal)
 const { data: opTicket } = await db
   .from("operator_support_tickets")
   .select("*")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (opTicket) {
   assertStoreAccess(identity, STAFF_ROLES, data.store_id || opTicket.store_id);
   if (data.store_id && opTicket.store_id !== data.store_id) {
     throw new Error("Acesso negado: chamado não pertence a esta loja.");
   }
   const { data: messages, error: mErr } = await db
     .from("operator_support_messages")
     .select("*")
     .eq("ticket_id", data.ticket_id)
     .order("created_at", { ascending: true });
   if (mErr) throw mErr;

   const ticketNum = Number((opTicket as any).ticket_number || 1);
   const protocol = (opTicket as any).ticket_code && String((opTicket as any).ticket_code).startsWith("#TK-")
     ? (opTicket as any).ticket_code
     : formatTicketProtocol(ticketNum, opTicket.created_at);

   const { data: linkedEmails } = await db
     .from("corporate_email_threads")
     .select("id, trace_hash, subject, from_email, ai_category, ai_urgency, last_message_at")
     .eq("store_id", opTicket.store_id)
     .eq("ticket_id", opTicket.id)
     .order("last_message_at", { ascending: false })
     .limit(10)
     .then((r) => r, () => ({ data: [] as any[] }));

   return {
     ticket: {
       ...(opTicket as any),
       ticket_code: protocol,
       channel: ((opTicket as any).channel || ((opTicket as any).thread_id ? "whatsapp" : "web_portal")) as TicketChannel,
       source_origin: "operator_ticket",
     } as SupportTicketItem,
     messages: (messages || []) as SupportMessageItem[],
     linkedEmails: (linkedEmails || []) as any[],
   };
 }

 // 2. Fallback para support_tickets (Portal Cliente /conta/suporte)
 const { data: portalTicket } = await db
   .from("support_tickets")
   .select("*")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (portalTicket) {
   assertStoreAccess(identity, STAFF_ROLES, data.store_id || portalTicket.store_id);
   if (data.store_id && portalTicket.store_id !== data.store_id) {
     throw new Error("Acesso negado: chamado não pertence a esta loja.");
   }
   const { data: pMsgs } = await db
     .from("ticket_messages")
     .select("id, ticket_id, sender_id, content, attachments_jsonb, is_internal_note, created_at, structured_payload, client_decision, client_decision_at, client_decision_note")
     .eq("ticket_id", data.ticket_id)
     .order("created_at", { ascending: true });

   const senderIds = Array.from(
     new Set([
       ...(portalTicket.customer_id ? [portalTicket.customer_id] : []),
       ...(pMsgs || []).map((m: any) => m.sender_id).filter(Boolean),
     ]),
   );
   const { data: profRows } = senderIds.length > 0
     ? await db.from("profiles").select("id, full_name, phone, avatar_url").in("id", senderIds)
     : { data: [] as any[] };
   const profMap = new Map<string, any>((profRows || []).map((p: any) => [String(p.id), p]));
   const custProf = portalTicket.customer_id ? profMap.get(String(portalTicket.customer_id)) || null : null;

   return {
     ticket: {
       id: portalTicket.id,
       store_id: portalTicket.store_id,
       ticket_number: 700,
       ticket_code: (portalTicket as any).ticket_code || formatTicketProtocol(700, portalTicket.created_at),
       subject: portalTicket.subject,
       category: (portalTicket.context_type === "rma" ? "defect_exchange" : "other") as TicketCategory,
       priority: ((portalTicket as any).priority || "normal") as TicketPriority,
       status: (portalTicket.status === "pending" ? "waiting_customer" : portalTicket.status) as TicketStatus,
       channel: ((portalTicket as any).channel || "web_portal") as TicketChannel,
       customer_id: portalTicket.customer_id,
       customer_name: custProf?.full_name || "Cliente Portal",
       customer_email: custProf?.email || null,
       customer_phone: custProf?.phone || null,
       customer_avatar_url: custProf?.avatar_url || null,
       assigned_to_profile_id: portalTicket.assigned_employee_id || null,
       sla_due_at: (portalTicket as any).sla_due_at || null,
       first_response_sla_due_at: (portalTicket as any).first_response_sla_due_at || null,
       first_responded_at: (portalTicket as any).first_responded_at || null,
       sla_paused_at: (portalTicket as any).sla_paused_at || null,
       sla_paused_total_seconds: Number((portalTicket as any).sla_paused_total_seconds || 0),
       csat_score: (portalTicket as any).csat_score ?? null,
       csat_comment: (portalTicket as any).csat_comment ?? null,
       linked_task_id: (portalTicket as any).linked_task_id || null,
       source_origin: "customer_portal",
       created_at: portalTicket.created_at,
       updated_at: portalTicket.updated_at,
     } as SupportTicketItem,
     messages: (pMsgs || []).map((m: any) => ({
       id: m.id,
       ticket_id: m.ticket_id,
       sender_profile_id: m.sender_id,
       author_name: (m.sender_id ? profMap.get(String(m.sender_id))?.full_name : null) || null,
       is_staff_reply: m.sender_id !== portalTicket.customer_id,
       is_internal: Boolean(m.is_internal_note),
       message: m.content,
       attachments: Array.isArray(m.attachments_jsonb) ? m.attachments_jsonb : [],
       created_at: m.created_at,
     })) as SupportMessageItem[],
   };
 }

 // 3. Fallback para store_support_tickets (App Oficial / Chat SAC)
 const { data: appTicket } = await db
   .from("store_support_tickets")
   .select("*")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (appTicket) {
   assertStoreAccess(identity, STAFF_ROLES, data.store_id || appTicket.store_id);
   if (data.store_id && appTicket.store_id !== data.store_id) {
     throw new Error("Acesso negado: chamado não pertence a esta loja.");
   }
   let meta: Record<string, any> = {};
   if (typeof appTicket.resolution_notes === "string" && appTicket.resolution_notes.startsWith("{")) {
     try { meta = JSON.parse(appTicket.resolution_notes); } catch { meta = {}; }
   }
   const rawChatMsgs = appTicket.thread_id
     ? (await db.from("chat_messages").select("id, sender_id, is_staff_reply, message, payload, created_at").eq("thread_id", appTicket.thread_id).order("created_at", { ascending: true }).limit(80)).data || []
     : [];
   const metaMsgs = Array.isArray(meta.messages) ? meta.messages : [];
   const persistedMessages: SupportMessageItem[] = [
     ...rawChatMsgs.map((cm: any) => ({
       id: cm.id,
       ticket_id: appTicket.id,
       sender_profile_id: cm.sender_id || null,
       is_staff_reply: Boolean(cm.is_staff_reply),
       is_internal: Boolean(cm.payload?.is_internal || cm.payload?.is_whisper),
       message: cm.message,
       attachments: Array.isArray(cm.payload?.attachments) ? cm.payload.attachments : [],
       created_at: cm.created_at,
     })),
     ...metaMsgs,
   ];

   return {
     ticket: {
       id: appTicket.id,
       store_id: appTicket.store_id,
       ticket_number: 500,
       ticket_code: (appTicket as any).ticket_code || formatTicketProtocol(500, appTicket.created_at),
       subject: appTicket.title,
       category: "other" as TicketCategory,
       priority: (appTicket.priority || "normal") as TicketPriority,
       status: (appTicket.status === "resolved" ? "resolved" : appTicket.status === "under_review" ? "in_progress" : "open") as TicketStatus,
       channel: (meta.source === "branded_app_portal" ? "official_app" : "whatsapp") as TicketChannel,
       customer_id: appTicket.customer_id || null,
       customer_name: meta.customer_name || "Cliente App",
       customer_phone: meta.customer_phone || null,
       thread_id: appTicket.thread_id || null,
       order_id: appTicket.order_id || null,
       linked_task_id: (appTicket as any).linked_task_id || null,
       csat_score: (appTicket as any).csat_score ?? meta.csat?.rating ?? null,
       csat_comment: (appTicket as any).csat_comment ?? meta.csat?.comment ?? null,
       source_origin: "chat_sac",
       created_at: appTicket.created_at,
       updated_at: appTicket.updated_at || appTicket.created_at,
     } as SupportTicketItem,
     messages: persistedMessages,
   };
 }

 throw new Error("Chamado não encontrado.");
 });

export interface CanonicalSupportTicketInput {
  store_id: string;
  created_by_profile_id?: string | null;
  author_name?: string | null;
  subject: string;
  initial_message: string;
  category?: TicketCategory;
  reason_label?: string | null;
  priority?: TicketPriority;
  channel?: TicketChannel;
  customer_id?: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  department_slug?: string | null;
  assigned_to_profile_id?: string | null;
  thread_id?: string | null;
  order_id?: string | null;
  booking_id?: string | null;
  tour_id?: string | null;
  sla_minutes?: number | null;
  attachment_urls?: string[];
  attachments?: TaskAttachmentItem[];
  is_staff_author?: boolean;
  notify_assignee?: boolean;
}

export async function insertCanonicalSupportTicket(
  db: any,
  input: CanonicalSupportTicketInput,
): Promise<any> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const priority: TicketPriority = input.priority || "normal";
  const category: TicketCategory = input.category || "other";
  const channel: TicketChannel = input.channel || "web_portal";
  const slaCfg = HELPDESK_PRIORITY_SLA_MINUTES[priority] || HELPDESK_PRIORITY_SLA_MINUTES.normal;
  const resolutionMinutes = input.sla_minutes || slaCfg.resolutionMinutes;
  const firstResponseDueAt = new Date(nowMs + slaCfg.firstResponseMinutes * 60_000).toISOString();
  const slaDueAt = new Date(nowMs + resolutionMinutes * 60_000).toISOString();

  const { count } = await db
    .from("operator_support_tickets")
    .select("id", { count: "exact", head: true })
    .eq("store_id", input.store_id);
  const ticketCode = formatTicketProtocol((count ?? 0) + 1, nowIso);

  const attachmentUrls = Array.from(
    new Set([
      ...(input.attachment_urls || []),
      ...((input.attachments || []).map((a) => a.url)),
    ]),
  );

  let routedAssigneeId: string | null = input.assigned_to_profile_id || null;
  let routedDeptSlug: string | null = input.department_slug || null;
  let routedReason = "";
  try {
    const { routeSupportTicketAutomatically } = await import(
      "@/services/attendance-routing-engine.server"
    );
    const routing = await routeSupportTicketAutomatically({
      db,
      storeId: input.store_id,
      departmentSlug: input.department_slug || null,
      category,
      preferredAssigneeId: input.assigned_to_profile_id || null,
    });
    routedDeptSlug = routing.departmentSlug || routedDeptSlug;
    routedAssigneeId =
      routing.assignedToProfileId ||
      routedAssigneeId ||
      (input.is_staff_author ? input.created_by_profile_id || null : null);
    routedReason = routing.decision.reason;
  } catch {
    routedAssigneeId =
      routedAssigneeId || (input.is_staff_author ? input.created_by_profile_id || null : null);
  }

  const baseInsert: Record<string, any> = {
    store_id: input.store_id,
    created_by_profile_id: input.created_by_profile_id || null,
    ticket_code: ticketCode,
    subject: input.subject.trim().slice(0, 200),
    category,
    priority,
    status: "open",
    customer_id: input.customer_id || null,
    customer_name: input.customer_name?.trim() || null,
    order_id: input.order_id || null,
    booking_id: input.booking_id || null,
    tour_id: input.tour_id || null,
    attachment_urls: attachmentUrls,
    sla_due_at: slaDueAt,
    sla_minutes: resolutionMinutes,
  };

  let { data: ticket, error: tErr } = await db
    .from("operator_support_tickets")
    .insert({
      ...baseInsert,
      channel,
      reason_label: input.reason_label?.trim() || null,
      customer_email: input.customer_email?.trim() || null,
      customer_phone: input.customer_phone?.trim() || null,
      department_slug: routedDeptSlug,
      assigned_to_profile_id: routedAssigneeId,
      thread_id: input.thread_id || null,
      first_response_sla_due_at: firstResponseDueAt,
    })
    .select()
    .single();

  if (tErr && /column .* does not exist/i.test(tErr.message || "")) {
    const fb = await db
      .from("operator_support_tickets")
      .insert({
        ...baseInsert,
        channel,
        reason_label: input.reason_label?.trim() || null,
        customer_email: input.customer_email?.trim() || null,
        customer_phone: input.customer_phone?.trim() || null,
        assigned_to_profile_id: routedAssigneeId,
        thread_id: input.thread_id || null,
        first_response_sla_due_at: firstResponseDueAt,
      })
      .select()
      .single();
    ticket = fb.data;
    tErr = fb.error;
    if (tErr && /column .* does not exist/i.test(tErr.message || "")) {
      const fb2 = await db
        .from("operator_support_tickets")
        .insert(baseInsert)
        .select()
        .single();
      ticket = fb2.data;
      tErr = fb2.error;
    }
  }

  if (tErr || !ticket) throw tErr || new Error("Erro ao abrir chamado.");

  if (
    input.notify_assignee !== false &&
    routedAssigneeId &&
    routedAssigneeId !== input.created_by_profile_id
  ) {
    await db
      .from("notifications")
      .insert({
        user_id: routedAssigneeId,
        store_id: ticket.store_id || input.store_id || null,
        type: "support_ticket_assigned",
        title: `Novo chamado ${ticketCode} atribuído`,
        message: `${input.subject.trim()}${routedReason ? ` — ${routedReason}` : ""}`,
        link_url: `/workspace/suporte?ticketId=${ticket.id}`,
      })
      .then(() => null, () => null);
  }

  if (isUuid(input.customer_id)) {
    await db
      .from("customers_crm")
      .update({ last_commercial_touch_at: nowIso })
      .eq("store_id", input.store_id)
      .or(`id.eq.${input.customer_id},profile_id.eq.${input.customer_id}`)
      .then(() => null, () => null);
  }

  const trimmedMessage = String(input.initial_message ?? "").trim();
  if (trimmedMessage) {
    const initialMsg = await db
      .from("operator_support_messages")
      .insert({
        ticket_id: ticket.id,
        sender_profile_id: input.created_by_profile_id || null,
        author_name:
          input.author_name ||
          input.customer_name ||
          (input.is_staff_author ? "Atendimento" : "Cliente"),
        is_staff_reply: Boolean(input.is_staff_author),
        is_internal: false,
        message: trimmedMessage,
        attachment_url: attachmentUrls[0] || null,
        attachments: input.attachments || [],
      });

    if (initialMsg.error && /column .* does not exist/i.test(initialMsg.error.message || "")) {
      const fbMsg = await db.from("operator_support_messages").insert({
        ticket_id: ticket.id,
        sender_profile_id: input.created_by_profile_id || null,
        is_staff_reply: Boolean(input.is_staff_author),
        message: trimmedMessage,
        attachment_url: attachmentUrls[0] || null,
      });
      if (fbMsg.error) throw fbMsg.error;
    } else if (initialMsg.error) {
      throw initialMsg.error;
    }
  }

  return {
    ...ticket,
    ticket_code: ticketCode,
    channel,
    first_response_sla_due_at: firstResponseDueAt,
    tracking_path: `/chamado/${ticket.id}`,
  };
}

export const createSupportTicket = createServerFn({ method: "POST" })
 .validator(CreateSupportTicketSchema)
 .handler(async ({ data }) => {
 const identity = await requireSupportStoreAccess(data.store_id);
 const db = getServerClient();

 const attachmentUrls = Array.from(
   new Set([
     ...(data.attachment_urls || []),
     ...(data.attachment_url ? [data.attachment_url] : []),
     ...((data.attachments || []).map((a) => a.url)),
   ]),
 );

 const created = await insertCanonicalSupportTicket(db, {
   store_id: data.store_id,
   created_by_profile_id: identity.id,
   author_name: identity.name || identity.fullName || "Atendimento",
   subject: data.subject,
   initial_message: data.initial_message,
   category: data.category,
   reason_label: data.reason_label,
   priority: data.priority,
   channel: data.channel || "web_portal",
   customer_id: data.customer_id,
   customer_name: data.customer_name,
   customer_email: data.customer_email,
   customer_phone: data.customer_phone,
   department_slug: data.department_slug,
   assigned_to_profile_id: data.assigned_to_profile_id,
   thread_id: data.thread_id,
   order_id: data.order_id,
   booking_id: data.booking_id,
   tour_id: data.tour_id,
   sla_minutes: data.sla_minutes,
   attachment_urls: attachmentUrls,
   attachments: data.attachments || [],
 });

 if (data.source_inquiry_id) {
   const { data: inqRow } = await db
     .from("audit_logs")
     .select("id, payload_snapshot")
     .eq("id", data.source_inquiry_id)
     .eq("store_id", data.store_id)
     .eq("action", "contact_form_submission")
     .maybeSingle();
   if (inqRow?.id) {
     const prevSnap =
       inqRow.payload_snapshot && typeof inqRow.payload_snapshot === "object"
         ? (inqRow.payload_snapshot as Record<string, any>)
         : {};
     await db
       .from("audit_logs")
       .update({
         payload_snapshot: {
           ...prevSnap,
           ticket_id: created.id,
           ticket_code: created.ticket_code,
           status: "converted",
         },
       })
       .eq("id", inqRow.id)
       .eq("store_id", data.store_id)
       .then(() => null, () => null);
   }
 }

 return created;
 });

export const addSupportTicketMessage = createServerFn({ method: "POST" })
 .validator(AddTicketMessageSchema)
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 const db = getServerClient();
 const isInternal = Boolean(data.is_internal);
 const nowIso = new Date().toISOString();
 const authorName = identity.name || identity.fullName || "Equipe";
 const attachments = data.attachments || [];
 const firstAttachmentUrl = data.attachment_url || attachments[0]?.url || null;

 // 1. Verificar operator_support_tickets
 const { data: opTicket } = await db
   .from("operator_support_tickets")
   .select("id, store_id, ticket_code, subject, customer_id, customer_phone, first_responded_at, status")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (opTicket) {
   assertStoreAccess(identity, STAFF_ROLES, opTicket.store_id);

   const primaryInsert = await db
     .from("operator_support_messages")
     .insert({
       ticket_id: data.ticket_id,
       sender_profile_id: identity.id,
       author_name: authorName,
       is_staff_reply: true,
       is_internal: isInternal,
       message: data.message.trim(),
       attachment_url: firstAttachmentUrl,
       attachments,
     })
     .select()
     .single();

   let msg = primaryInsert.data;
   let mErr = primaryInsert.error;
   if (mErr && /is_internal|attachments|author_name|column/i.test(mErr.message || "")) {
     const fallback = await db
       .from("operator_support_messages")
       .insert({
         ticket_id: data.ticket_id,
         sender_profile_id: identity.id,
         is_staff_reply: true,
         message: isInternal ? `[NOTA INTERNA] ${data.message.trim()}` : data.message.trim(),
         attachment_url: firstAttachmentUrl,
       })
       .select()
       .single();
     msg = fallback.data;
     mErr = fallback.error;
   }
   if (mErr) throw mErr;

   const ticketPatch: Record<string, any> = { updated_at: nowIso };
   if (!isInternal && !(opTicket as any).first_responded_at) {
     ticketPatch.first_responded_at = nowIso;
   }
   if (!isInternal && opTicket.status === "open") {
     ticketPatch.status = "in_progress";
   }
   const upd = await db
     .from("operator_support_tickets")
     .update(ticketPatch)
     .eq("id", data.ticket_id)
     .eq("store_id", opTicket.store_id);
   if (upd.error && /first_responded_at|column/i.test(upd.error.message || "")) {
     await db
       .from("operator_support_tickets")
       .update({ updated_at: nowIso, ...(ticketPatch.status ? { status: ticketPatch.status } : {}) })
       .eq("id", data.ticket_id)
       .eq("store_id", opTicket.store_id);
   }

   // Notificação multicanal APENAS em resposta pública (NUNCA em nota interna!)
   if (!isInternal) {
     if (opTicket.customer_id && isUuid(opTicket.customer_id)) {
       await db
         .from("notifications")
         .insert({
           user_id: opTicket.customer_id,
           store_id: opTicket.store_id || null,
           type: "system",
           title: `Nova resposta no chamado ${opTicket.ticket_code || ""}`.trim(),
           message: data.message.trim().slice(0, 180),
           link_url: `/chamado/${opTicket.id}`,
           author_name: authorName,
           is_read: false,
         })
         .then(() => null, () => null);
     }

     const phoneDigits = String((opTicket as any).customer_phone || "").replace(/\D/g, "");
     if (data.notify_whatsapp !== false && phoneDigits.length >= 10) {
       try {
         const { data: waInst } = await db
           .from("whatsapp_channel_instances")
           .select("id, provider")
           .eq("store_id", opTicket.store_id)
           .eq("is_active", true)
           .order("updated_at", { ascending: false })
           .limit(1)
           .maybeSingle();
         if (waInst?.id) {
           await db.from("whatsapp_outbox").upsert(
             {
               store_id: opTicket.store_id,
               channel_instance_id: waInst.id,
               provider: waInst.provider || "evolution_api",
               idempotency_key: `ticket-reply:${opTicket.id}:${msg?.id || Date.now()}`,
               recipient_phone: phoneDigits,
               message_type: "text",
               payload: {
                 text: `Atualização do chamado ${opTicket.ticket_code || ""}: ${data.message.trim()}\nAcompanhe: /chamado/${opTicket.id}`,
                 ticket_id: opTicket.id,
               },
               status: "pending",
             },
             { onConflict: "store_id,idempotency_key" },
           );
         }
       } catch {
         // Não bloqueia envio no portal
       }
     }
   }

   return {
     ...(msg as any),
     author_name: authorName,
     is_staff_reply: true,
     is_internal: isInternal,
     attachments,
   } as SupportMessageItem;
 }

 // 2. Fallback para support_tickets (Portal do Cliente)
 const { data: portalTicket } = await db
   .from("support_tickets")
   .select("id, store_id, customer_id, status")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (portalTicket) {
   assertStoreAccess(identity, STAFF_ROLES, portalTicket.store_id);
   const { data: created, error: pErr } = await db
     .from("ticket_messages")
     .insert({
       ticket_id: portalTicket.id,
       sender_id: identity.id,
       content: data.message.trim(),
       attachments_jsonb: attachments,
       is_internal_note: isInternal,
       created_at: nowIso,
     })
     .select()
     .single();
   if (pErr) throw pErr;
   if (!isInternal) {
     await db
       .from("support_tickets")
       .update({ status: "pending", updated_at: nowIso })
       .eq("id", portalTicket.id)
       .eq("store_id", portalTicket.store_id);
   }
   return {
     id: created.id,
     ticket_id: portalTicket.id,
     sender_profile_id: identity.id,
     author_name: authorName,
     is_staff_reply: true,
     is_internal: isInternal,
     message: created.content,
     attachments,
     created_at: created.created_at,
   } as SupportMessageItem;
 }

 // 3. Fallback para store_support_tickets (App Oficial / Chat SAC)
 const { data: appTicket } = await db
   .from("store_support_tickets")
   .select("id, store_id, thread_id, resolution_notes")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (appTicket) {
   assertStoreAccess(identity, STAFF_ROLES, appTicket.store_id);
   const syntheticMsg: SupportMessageItem = {
     id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
     ticket_id: appTicket.id,
     sender_profile_id: identity.id,
     author_name: authorName,
     is_staff_reply: true,
     is_internal: isInternal,
     message: data.message.trim(),
     attachment_url: firstAttachmentUrl,
     attachments,
     created_at: nowIso,
   };

   if (appTicket.thread_id) {
     await db.from("chat_messages").insert({
       thread_id: appTicket.thread_id,
       sender_id: identity.id,
       is_staff_reply: true,
       message: data.message.trim(),
       payload: { is_internal: isInternal, attachments },
       created_at: nowIso,
     });
   } else {
     let meta: Record<string, any> = {};
     if (typeof appTicket.resolution_notes === "string" && appTicket.resolution_notes.startsWith("{")) {
       try { meta = JSON.parse(appTicket.resolution_notes); } catch { meta = {}; }
     }
     const nextMsgs = [...(Array.isArray(meta.messages) ? meta.messages : []), syntheticMsg];
     await db
       .from("store_support_tickets")
       .update({
         resolution_notes: JSON.stringify({ ...meta, messages: nextMsgs }),
         updated_at: nowIso,
       })
       .eq("id", appTicket.id)
       .eq("store_id", appTicket.store_id);
   }

   return syntheticMsg;
 }

 throw new Error("Chamado não encontrado.");
 });

export const toggleSupportTicketSlaPause = createServerFn({ method: "POST" })
 .validator(
 z.object({
 ticket_id: z.string().uuid(),
 pause: z.boolean(),
 reason: z.string().max(300).optional(),
 }),
 )
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 const db = getServerClient();

 const { data: ticket, error: tErr } = await db
 .from("operator_support_tickets")
 .select("*")
 .eq("id", data.ticket_id)
 .single();

 if (tErr || !ticket) throw new Error("Chamado não encontrado.");
 assertStoreAccess(identity, STAFF_ROLES, ticket.store_id);

 const nowIso = new Date().toISOString();
 const nowMs = Date.now();
 let nextDueAt = ticket.sla_due_at as string | null;
 let nextFirstRespDueAt = (ticket as any).first_response_sla_due_at as string | null;
 let nextPausedAt: string | null = null;
 let nextPausedTotal = Number((ticket as any).sla_paused_total_seconds || 0);

 if (data.pause) {
 nextPausedAt = (ticket as any).sla_paused_at || nowIso;
 } else {
 if ((ticket as any).sla_paused_at) {
 const pausedSec = Math.max(0, Math.floor((nowMs - new Date((ticket as any).sla_paused_at).getTime()) / 1000));
 nextPausedTotal += pausedSec;
 if (nextDueAt) {
 nextDueAt = new Date(new Date(nextDueAt).getTime() + pausedSec * 1000).toISOString();
 }
 if (nextFirstRespDueAt && !(ticket as any).first_responded_at) {
 nextFirstRespDueAt = new Date(new Date(nextFirstRespDueAt).getTime() + pausedSec * 1000).toISOString();
 }
 }
 nextPausedAt = null;
 }

 const updateRes = await db
 .from("operator_support_tickets")
 .update({
 sla_paused_at: nextPausedAt,
 sla_paused_total_seconds: nextPausedTotal,
 sla_due_at: nextDueAt,
 ...(nextFirstRespDueAt ? { first_response_sla_due_at: nextFirstRespDueAt } : {}),
 updated_at: nowIso,
 })
 .eq("id", data.ticket_id)
 .eq("store_id", ticket.store_id)
 .select()
 .single();

 if (updateRes.error && /sla_paused|first_response|column/i.test(updateRes.error.message || "")) {
 await db
 .from("operator_support_tickets")
 .update({ sla_due_at: nextDueAt, updated_at: nowIso })
 .eq("id", data.ticket_id)
 .eq("store_id", ticket.store_id);
 } else if (updateRes.error) {
 throw updateRes.error;
 }

 const auditMsg = data.pause
 ? `SLA pausado.${data.reason ? ` Motivo: ${data.reason}` : ""}`
 : `SLA retomado e prazo compensado automaticamente.`;
 const noteRes = await db.from("operator_support_messages").insert({
 ticket_id: data.ticket_id,
 sender_profile_id: identity.id,
 is_staff_reply: true,
 is_internal: true,
 message: auditMsg,
 });
 if (noteRes.error) {
 await db.from("operator_support_messages").insert({
 ticket_id: data.ticket_id,
 sender_profile_id: identity.id,
 is_staff_reply: true,
 message: `[NOTA INTERNA] ${auditMsg}`,
 }).then(() => null, () => null);
 }

 return {
 ...(updateRes.data || ticket),
 sla_paused_at: nextPausedAt,
 sla_paused_total_seconds: nextPausedTotal,
 sla_due_at: nextDueAt,
 first_response_sla_due_at: nextFirstRespDueAt,
 } as SupportTicketItem;
 });

export const submitSupportTicketCsat = createServerFn({ method: "POST" })
 .validator(
 z.object({
 ticket_id: z.string().uuid(),
 score: z.number().int().min(1).max(5),
 comment: z.string().max(500).optional(),
 }),
 )
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 const db = getServerClient();

 const { data: ticket, error: tErr } = await db
 .from("operator_support_tickets")
 .select("*")
 .eq("id", data.ticket_id)
 .single();

 if (tErr || !ticket) throw new Error("Chamado não encontrado.");
 assertStoreAccess(identity, STAFF_ROLES, ticket.store_id);

 const nowIso = new Date().toISOString();
 const updateRes = await db
 .from("operator_support_tickets")
 .update({
 csat_score: data.score,
 csat_comment: data.comment?.trim() || null,
 csat_submitted_at: nowIso,
 updated_at: nowIso,
 })
 .eq("id", data.ticket_id)
 .select()
 .single();

 if (updateRes.error && /csat_|column/i.test(updateRes.error.message || "")) {
 await db.from("operator_support_messages").insert({
 ticket_id: data.ticket_id,
 sender_profile_id: identity.id,
 is_staff_reply: true,
 message: `[CSAT ${data.score}/5]${data.comment?.trim() ? ` ${data.comment.trim()}` : ""}`,
 });
 } else if (updateRes.error) {
 throw updateRes.error;
 }

 return {
 ...(updateRes.data || ticket),
 csat_score: data.score,
 csat_comment: data.comment?.trim() || null,
 csat_submitted_at: nowIso,
 } as SupportTicketItem;
 });

export const linkSupportTicketToTask = createServerFn({ method: "POST" })
 .validator(
 z.object({
 ticket_id: z.string().uuid(),
 title: z.string().min(2).max(200).optional(),
 description: z.string().max(1500).optional(),
 priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
 assigned_sector: z.string().max(60).optional(),
 assignee_id: z.string().uuid().optional().nullable(),
 }),
 )
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 const db = getServerClient();

 let sourceTable: "operator_support_tickets" | "support_tickets" | "store_support_tickets" = "operator_support_tickets";
 let ticket: any = null;

 const { data: opRow } = await db.from("operator_support_tickets").select("*").eq("id", data.ticket_id).maybeSingle();
 if (opRow) {
   ticket = opRow;
   sourceTable = "operator_support_tickets";
 } else {
   const { data: portalRow } = await db.from("support_tickets").select("*").eq("id", data.ticket_id).maybeSingle();
   if (portalRow) {
     ticket = portalRow;
     sourceTable = "support_tickets";
   } else {
     const { data: appRow } = await db.from("store_support_tickets").select("*").eq("id", data.ticket_id).maybeSingle();
     if (appRow) {
       ticket = appRow;
       sourceTable = "store_support_tickets";
     }
   }
 }

 if (!ticket) throw new Error("Chamado não encontrado.");
 assertStoreAccess(identity, STAFF_ROLES, ticket.store_id);

 const taskCode = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;
 const ticketLabel = ticket.ticket_code || formatTicketProtocol(ticket.ticket_number || 1, ticket.created_at);
 const ticketSubject = ticket.subject || ticket.title || "Chamado de Suporte";
 const mappedPriority =
   data.priority ||
   (ticket.priority === "urgent" ? "urgent" : ticket.priority === "high" ? "high" : "medium");

 const assigneeIds = data.assignee_id ? [data.assignee_id] : [];
 const insertPayload: Record<string, any> = {
   store_id: ticket.store_id,
   task_code: taskCode,
   created_by_profile_id: identity.id,
   assigned_to_profile_id: data.assignee_id || null,
   title: data.title?.trim() || `[${ticketLabel}] ${ticketSubject}`,
   description:
     data.description?.trim() ||
     `Tarefa interna escalonada a partir do chamado ${ticketLabel}. Ao concluir, a thread interna do chamado será notificada automaticamente.`,
   priority: mappedPriority,
   status: "todo",
   kanban_column_id: "todo",
   context_type: "service",
   context_id: ticket.id,
   context_label: ticketLabel,
   is_my_day: true,
   custom_fields: {
     linked_ticket_id: ticket.id,
     linked_ticket_code: ticketLabel,
     linked_ticket_source: sourceTable,
     thread_id: ticket.thread_id || null,
     customer_name: ticket.customer_name || null,
     customer_id: ticket.customer_id || null,
     assigned_sector: data.assigned_sector || "sac_pepinos",
     assignee_ids: assigneeIds,
   },
 };

 let { data: createdTask, error: taskErr } = await db
   .from("workspace_tasks")
   .insert({
     ...insertPayload,
     assignee_ids: assigneeIds,
     customer_id: ticket.customer_id || null,
   })
   .select("id, task_code, title, status")
   .single();

 if (taskErr && /column .* does not exist|foreign key/i.test(taskErr.message || "")) {
   const fb = await db.from("workspace_tasks").insert(insertPayload).select("id, task_code, title, status").single();
   createdTask = fb.data;
   taskErr = fb.error;
 }

 if (taskErr || !createdTask) {
   throw new Error(taskErr?.message || "Erro ao criar tarefa vinculada.");
 }

 const nowIso = new Date().toISOString();
 await db
   .from(sourceTable)
   .update({ linked_task_id: createdTask.id, updated_at: nowIso })
   .eq("id", ticket.id)
   .eq("store_id", ticket.store_id)
   .then(() => null, () => null);

 const internalNote = `Tarefa interna ${createdTask.task_code} ("${createdTask.title}") criada e vinculada a este chamado.`;
 if (sourceTable === "operator_support_tickets") {
   const noteRes = await db.from("operator_support_messages").insert({
     ticket_id: ticket.id,
     sender_profile_id: identity.id,
     is_staff_reply: true,
     is_internal: true,
     message: internalNote,
   });
   if (noteRes.error) {
     await db.from("operator_support_messages").insert({
       ticket_id: ticket.id,
       sender_profile_id: identity.id,
       is_staff_reply: true,
       message: `[NOTA INTERNA] ${internalNote}`,
     }).then(() => null, () => null);
   }
 } else if (sourceTable === "support_tickets") {
   await db.from("ticket_messages").insert({
     ticket_id: ticket.id,
     sender_id: identity.id,
     content: internalNote,
     is_internal_note: true,
     created_at: nowIso,
   }).then(() => null, () => null);
 } else if (sourceTable === "store_support_tickets") {
   let parsedNotes: Record<string, any> = {};
   if (ticket.resolution_notes && String(ticket.resolution_notes).startsWith("{")) {
     try {
       parsedNotes = JSON.parse(String(ticket.resolution_notes));
     } catch {
       parsedNotes = { public_summary: String(ticket.resolution_notes) };
     }
   }
   const nextSteps = [
     ...(Array.isArray(parsedNotes.steps) ? parsedNotes.steps : []),
     { id: `task-${createdTask.id}`, label: internalNote, status: "open", created_at: nowIso },
   ];
   await db
     .from("store_support_tickets")
     .update({ resolution_notes: JSON.stringify({ ...parsedNotes, steps: nextSteps }), updated_at: nowIso })
     .eq("id", ticket.id)
     .eq("store_id", ticket.store_id)
     .then(() => null, () => null);
 }

 if (data.assignee_id && data.assignee_id !== identity.id) {
   await db
     .from("notifications")
     .insert({
       user_id: data.assignee_id,
       store_id: ticket.store_id || identity.store_id || null,
       type: "task_assigned_from_ticket",
       title: `Nova tarefa ${createdTask.task_code} do chamado ${ticketLabel}`,
       message: createdTask.title,
       link_url: `/workspace/tarefas?taskId=${createdTask.id}`,
     })
     .then(() => null, () => null);
 }

 return { task: createdTask, linked_task_id: createdTask.id };
 });

export const updateSupportTicketStatus = createServerFn({ method: "POST" })
 .validator(
 z.object({
 ticket_id: z.string().uuid(),
 status: z.enum(["open", "in_progress", "waiting_customer", "resolved", "closed"]),
 })
 )
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 const db = getServerClient();
 const nowIso = new Date().toISOString();
 const nowMs = Date.now();

 const { data: ticket } = await db
   .from("operator_support_tickets")
   .select("*")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (ticket) {
   assertStoreAccess(identity, STAFF_ROLES, ticket.store_id);

   let nextPausedAt = (ticket as any).sla_paused_at as string | null;
   let nextPausedTotal = Number((ticket as any).sla_paused_total_seconds || 0);
   let nextDueAt = (ticket as any).sla_due_at as string | null;
   let nextFirstRespDueAt = (ticket as any).first_response_sla_due_at as string | null;

   // Pausa automática ao entrar em "waiting_customer"
   if (data.status === "waiting_customer" && !nextPausedAt) {
     nextPausedAt = nowIso;
   }
   // Retomada automática ao sair de "waiting_customer" para status ativo
   if (
     (data.status === "open" || data.status === "in_progress") &&
     ticket.status === "waiting_customer" &&
     nextPausedAt
   ) {
     const pausedSec = Math.max(0, Math.floor((nowMs - new Date(nextPausedAt).getTime()) / 1000));
     nextPausedTotal += pausedSec;
     if (nextDueAt) nextDueAt = new Date(new Date(nextDueAt).getTime() + pausedSec * 1000).toISOString();
     if (nextFirstRespDueAt && !(ticket as any).first_responded_at) {
       nextFirstRespDueAt = new Date(new Date(nextFirstRespDueAt).getTime() + pausedSec * 1000).toISOString();
     }
     nextPausedAt = null;
   }

   const isClosing = data.status === "resolved" || data.status === "closed";
   const fullPatch: Record<string, any> = {
     status: data.status,
     sla_paused_at: isClosing ? null : nextPausedAt,
     sla_paused_total_seconds: nextPausedTotal,
     sla_due_at: nextDueAt,
     ...(nextFirstRespDueAt ? { first_response_sla_due_at: nextFirstRespDueAt } : {}),
     ...(isClosing ? { resolved_at: nowIso } : {}),
     updated_at: nowIso,
   };

   let { data: updated, error } = await db
     .from("operator_support_tickets")
     .update(fullPatch)
     .eq("id", data.ticket_id)
     .eq("store_id", ticket.store_id)
     .select()
     .single();

   if (error && /column|check|constraint/i.test(error.message || "")) {
     const safeStatus = data.status === "waiting_customer" ? "in_progress" : data.status;
     const fb = await db
       .from("operator_support_tickets")
       .update({ status: safeStatus, updated_at: nowIso })
       .eq("id", data.ticket_id)
       .eq("store_id", ticket.store_id)
       .select()
       .single();
     updated = fb.data;
     error = fb.error;
   }
   if (error) throw error;
   return updated;
 }

 // Fallback para support_tickets (Portal Cliente)
 const { data: portalTicket } = await db
   .from("support_tickets")
   .select("id, store_id")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (portalTicket) {
   assertStoreAccess(identity, STAFF_ROLES, portalTicket.store_id);
   const mappedPortalStatus =
     data.status === "waiting_customer"
       ? "pending"
       : data.status === "in_progress"
         ? "open"
         : data.status;
   const { data: updP, error: pErr } = await db
     .from("support_tickets")
     .update({ status: mappedPortalStatus, updated_at: nowIso })
     .eq("id", data.ticket_id)
     .eq("store_id", portalTicket.store_id)
     .select()
     .single();
   if (pErr) throw pErr;
   return updP;
 }

 // Fallback para store_support_tickets (Chat SAC / App Oficial)
 const { data: chatTicket } = await db
   .from("store_support_tickets")
   .select("id, store_id")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (chatTicket) {
   assertStoreAccess(identity, STAFF_ROLES, chatTicket.store_id);
   const mappedChatStatus =
     data.status === "in_progress" || data.status === "waiting_customer"
       ? "under_review"
       : data.status === "closed"
         ? "resolved"
         : data.status;
   const { data: updatedChat, error: cErr } = await db
     .from("store_support_tickets")
     .update({ status: mappedChatStatus, updated_at: nowIso })
     .eq("id", data.ticket_id)
     .eq("store_id", chatTicket.store_id)
     .select()
     .single();
   if (cErr) throw cErr;
   return updatedChat;
 }

 // Fallback para tourism_incident_tickets
 const { data: incTicket } = await db
   .from("tourism_incident_tickets")
   .select("id, store_id")
   .eq("id", data.ticket_id)
   .maybeSingle();

 if (incTicket) {
   assertStoreAccess(identity, STAFF_ROLES, incTicket.store_id);
   const mappedIncStatus =
     data.status === "in_progress" || data.status === "waiting_customer"
       ? "in_analysis"
       : data.status;
   const { data: updatedInc, error: iErr } = await db
     .from("tourism_incident_tickets")
     .update({ status: mappedIncStatus, updated_at: nowIso })
     .eq("id", data.ticket_id)
     .eq("store_id", incTicket.store_id)
     .select()
     .single();
   if (iErr) throw iErr;
   return updatedInc;
 }

 throw new Error("Chamado não encontrado.");
 });

// ---------------------------------------------------------------------------
// SUPERVISÃO, HANDOVER & GESTÃO DE SLAS DE SUPORTE
// ---------------------------------------------------------------------------

export const handoverSupportTicket = createServerFn({ method: "POST" })
 .validator(
 z.object({
 ticket_id: z.string().uuid(),
 target_operator_id: z.string().uuid(),
 reason: z.string().min(5, "Motivo da transferência é obrigatório."),
 internal_note: z.string().optional(),
 })
 )
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 const db = getServerClient();

 const { data: ticket, error: tErr } = await db
 .from("operator_support_tickets")
 .select("store_id")
 .eq("id", data.ticket_id)
 .single();

 if (tErr || !ticket) throw new Error("Chamado não encontrado.");
 assertStoreAccess(identity, ["owner", "admin", "manager", "support"], ticket.store_id);

 // 1. Atualizar operador responsável
 const { data: updated, error } = await db
 .from("operator_support_tickets")
 .update({
 assigned_to_profile_id: data.target_operator_id,
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.ticket_id)
 .eq("store_id", ticket.store_id)
 .select()
 .single();

 if (error) throw new Error("Erro ao transferir chamado: " + error.message);

 // 2. Registrar mensagem de sistema / nota interna (blindada contra cliente)
 await db.from("operator_support_messages").insert({
 ticket_id: data.ticket_id,
 sender_profile_id: identity.id,
 is_staff_reply: true,
 is_internal: true,
 message: `[TRANSFERÊNCIA DE ATENDIMENTO] Transferido por Supervisor. Motivo: ${data.reason}${data.internal_note ? ` | Nota: ${data.internal_note}` : ""}`,
 });

 return { status: "success", ticket: updated };
 });

export const escalateTicketSla = createServerFn({ method: "POST" })
 .validator(
 z.object({
 ticket_id: z.string().uuid(),
 escalation_reason: z.string().min(3),
 })
 )
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 const db = getServerClient();

 const { data: ticket, error: tErr } = await db
 .from("operator_support_tickets")
 .select("store_id")
 .eq("id", data.ticket_id)
 .single();

 if (tErr || !ticket) throw new Error("Chamado não encontrado.");
 assertStoreAccess(identity, ["owner", "admin", "manager", "support"], ticket.store_id);

 const { data: updated, error } = await db
 .from("operator_support_tickets")
 .update({
 priority: "urgent",
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.ticket_id)
 .eq("store_id", ticket.store_id)
 .select()
 .single();

 if (error) throw new Error("Erro ao escalar SLA do chamado: " + error.message);

 await db.from("operator_support_messages").insert({
 ticket_id: data.ticket_id,
 sender_profile_id: identity.id,
 is_staff_reply: true,
 is_internal: true,
 message: `[ALERTA DE ESCALAÇÃO DE SLA] Prioridade elevada para URGENTE. Motivo: ${data.escalation_reason}`,
 });

 return { status: "success", ticket: updated };
 });

export const listSupervisionDashboardMetrics = createServerFn({ method: "GET" })
 .validator(z.object({ store_id: z.string().uuid() }))
 .handler(async ({ data }) => {
 const identity = await getServerIdentity();
 assertStoreAccess(identity, ["owner", "admin", "manager"], data.store_id);
 const db = getServerClient();

 const { data: tickets, error } = await db
 .from("operator_support_tickets")
 .select("id, status, priority, sla_due_at, created_at, updated_at")
 .eq("store_id", data.store_id);

 if (error) throw new Error("Erro ao calcular métricas de supervisão: " + error.message);

 const all = tickets || [];
 const openTickets = all.filter((t: any) => t.status === "open" || t.status === "in_progress");
 const now = Date.now();

 let withinSla = 0;
 let nearBreachSla = 0; // Menos de 60 min para estourar
 let breachedSla = 0;

 for (const t of openTickets as any[]) {
 if (!t.sla_due_at) {
 withinSla++;
 continue;
 }
 const due = new Date(t.sla_due_at).getTime();
 const diffMinutes = Math.floor((due - now) / 60000);

 if (diffMinutes < 0) {
 breachedSla++;
 } else if (diffMinutes <= 60) {
 nearBreachSla++;
 } else {
 withinSla++;
 }
 }

 return {
 totalTickets: all.length,
 activeTicketsCount: openTickets.length,
 resolvedTicketsCount: all.filter((t: any) => t.status === "resolved" || t.status === "closed").length,
 slaStatus: {
 withinSla,
 nearBreachSla,
 breachedSla,
 complianceRatePct: openTickets.length > 0 ? Math.round((withinSla / openTickets.length) * 100) : 100,
 },
 };
 });


// ── OPERAÇÕES CANÔNICAS DE ATENDIMENTO AO CLIENTE (UNIFICADAS) ──
export const listAdminTickets = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid().optional() }).optional())
  .handler(async ({ data }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    const targetStoreId = data?.store_id || identity.store_id;
    assertStoreAccess(identity, ["owner", "admin", "manager", "seller", "support"], targetStoreId);

    let query = supabase
      .from("support_tickets")
      .select("id, customer_id, subject, status, context_type, context_id, created_at, updated_at")
      .order("updated_at", { ascending: false });

    if (targetStoreId) {
      query = query.eq("store_id", targetStoreId);
    } else if (!identity.isPlatformAdmin) {
      throw new Error("Loja não identificada para listar tickets.");
    }

    const { data: tickets, error } = await query;

    if (error) {
      console.error("[support-tickets] listAdminTickets error:", error.message);
      throw new Error(`Erro ao listar tickets administrativos: ${error.message}`);
    }

    const customerIds = Array.from(new Set((tickets || []).map((t: any) => t.customer_id).filter(Boolean)));
    const { data: custProfiles } = customerIds.length > 0
      ? await supabase.from("profiles").select("id, full_name, phone").in("id", customerIds)
      : { data: [] as any[] };
    const custMap = new Map<string, any>((custProfiles || []).map((p: any) => [String(p.id), p]));

    return (tickets || []).map((t: any) => {
      const prof = t.customer_id ? custMap.get(String(t.customer_id)) : null;
      return {
        ...t,
        profiles: prof || null,
        customerName: prof?.full_name || "Cliente",
        customerEmail: "",
      };
    });
  });

export const listCustomerTickets = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  if (!identity.id) return [];

  let query = supabase
    .from("support_tickets")
    .select("id, store_id, subject, status, context_type, created_at, updated_at, stores(id, name, slug, logo_url)")
    .eq("customer_id", identity.id)
    .order("updated_at", { ascending: false });

  if (identity.store_id) {
    query = query.eq("store_id", identity.store_id);
  }

  const { data: tickets, error } = await query;
  if (error || !tickets) return [];

  return tickets.map((t: any) => ({
    ...t,
    storeName: t.stores?.name || "Loja",
    storeSlug: t.stores?.slug || "",
  }));
});

export const listCustomerSupportContextOptions = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getServerClient();
  const identity = await getServerIdentity();
  if (!identity.id) return { orders: [], stores: [] };

  const { data: recentOrders } = await supabase
    .from("orders")
    .select("id, order_number, status, total_cents, created_at, store_id, stores(id, name, slug)")
    .eq("customer_id", identity.id)
    .order("created_at", { ascending: false })
    .limit(20);

  const orders = (recentOrders || []).map((o: any) => ({
    id: String(o.id),
    orderNumber: o.order_number || String(o.id).slice(0, 8),
    status: o.status || "pending",
    totalCents: Number(o.total_cents || 0),
    createdAt: o.created_at,
    storeId: String(o.store_id),
    storeName: o.stores?.name || "Loja",
  }));

  const storeMap = new Map<string, { id: string; name: string; slug: string }>();
  for (const o of recentOrders || []) {
    if (o.store_id && !storeMap.has(String(o.store_id))) {
      storeMap.set(String(o.store_id), {
        id: String(o.store_id),
        name: (o as any).stores?.name || "Loja",
        slug: (o as any).stores?.slug || "",
      });
    }
  }

  return {
    orders,
    stores: Array.from(storeMap.values()),
  };
});

export const createCustomerTicket = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid().optional(),
      subject: z.string().min(3, "Assunto deve ter pelo menos 3 caracteres"),
      message: z.string().min(5, "Descreva seu problema com pelo menos 5 caracteres"),
      contextType: z.enum(["order", "rma", "general"]).default("general"),
      contextId: z.string().uuid().optional().nullable(),
    }),
  )
  .handler(async ({ data: { storeId, subject, message, contextType, contextId } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();

    if (!identity.id) throw new Error("Você precisa estar autenticado para abrir um chamado.");

    // Resolve storeId: 1) payload explícito; 2) contexto do pedido; 3) tenant da vitrine; 4) loja da identidade; 5) último pedido do cliente; 6) suporte institucional da plataforma Waesy
    let effectiveStoreId = storeId || null;
    if (!effectiveStoreId && contextId) {
      const { data: ord } = await supabase
        .from("orders")
        .select("store_id")
        .eq("id", contextId)
        .eq("customer_id", identity.id)
        .maybeSingle();
      effectiveStoreId = ord?.store_id || null;
    }
    if (!effectiveStoreId) {
      const { resolveTenantStoreId } = await import("@/lib/tenant.server");
      effectiveStoreId = (await resolveTenantStoreId().catch(() => null)) || identity.store_id || null;
    }
    if (!effectiveStoreId) {
      const { data: lastOrder } = await supabase
        .from("orders")
        .select("store_id")
        .eq("customer_id", identity.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      effectiveStoreId = lastOrder?.store_id || null;
    }
    if (!effectiveStoreId) {
      const { data: officialPlatformStore } = await supabase
        .from("stores")
        .select("id")
        .in("slug", ["waesy", "usewaesy"])
        .eq("is_active", true)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      effectiveStoreId = officialPlatformStore?.id || null;
    }
    if (!effectiveStoreId) {
      const { data: fallbackPlatformStore } = await supabase
        .from("stores")
        .select("id")
        .eq("is_active", true)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      effectiveStoreId = fallbackPlatformStore?.id || null;
    }
    if (!effectiveStoreId) {
      throw new Error("Loja de destino não identificada.");
    }

    // 1. Inserir ticket na tabela canônica support_tickets
    const { data: ticket, error: ticketErr } = await supabase
      .from("support_tickets")
      .insert({
        store_id: effectiveStoreId,
        customer_id: identity.id,
        subject: subject.trim(),
        status: "open",
        context_type: contextType,
        context_id: contextId || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (ticketErr || !ticket) {
      throw new Error("Erro ao criar chamado: " + (ticketErr?.message || "Tente novamente."));
    }

    // 2. Inserir primeira mensagem na tabela ticket_messages
    const { error: msgErr } = await supabase.from("ticket_messages").insert({
      ticket_id: ticket.id,
      sender_id: identity.id,
      content: message.trim(),
      is_internal_note: false,
      created_at: new Date().toISOString(),
    });

    if (msgErr) {
      console.warn("Chamado criado, mas houve aviso na primeira mensagem:", msgErr);
    }

    return ticket;
  });

export const getTicketThread = createServerFn({ method: "GET" })
  .validator(z.object({ ticketId: z.string().uuid() }))
  .handler(async ({ data: { ticketId } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();

    // 1. Buscar o chamado
    const { data: ticket, error: tErr } = await supabase
      .from("support_tickets")
      .select("id, store_id, customer_id, subject, status, ticket_code, csat_score, csat_comment, csat_submitted_at, stores(name, logo_url)")
      .eq("id", ticketId)
      .single();

    if (tErr || !ticket) throw new Error("Chamado não encontrado");

    // Validação de acesso estrita
    let isStoreStaff = false;
    if (ticket.customer_id !== identity.id) {
      assertStoreAccess(identity, STAFF_ROLES, ticket.store_id);
      isStoreStaff = true;
    } else if (ticket.store_id === identity.store_id) {
      try {
        assertStoreAccess(identity, STAFF_ROLES, ticket.store_id);
        isStoreStaff = true;
      } catch {
        isStoreStaff = false;
      }
    }

    // 2. Buscar mensagens (cliente NUNCA recebe is_internal_note = true)
    let msgQuery = supabase
      .from("ticket_messages")
      .select("id, sender_id, content, attachments_jsonb, is_internal_note, created_at")
      .eq("ticket_id", ticketId)
      .order("created_at", { ascending: true });

    if (!isStoreStaff) {
      msgQuery = msgQuery.eq("is_internal_note", false);
    }

    const { data: messages, error: mErr } = await msgQuery;
    if (mErr) throw new Error("Erro ao carregar mensagens: " + mErr.message);

    const safeMessages = isStoreStaff
      ? (messages || [])
      : filterPublicSupportMessages((messages || []) as any[]);

    const msgSenderIds = Array.from(new Set(safeMessages.map((m: any) => m.sender_id).filter(Boolean)));
    const { data: senderProfiles } = msgSenderIds.length > 0
      ? await supabase.from("profiles").select("id, full_name, avatar_url").in("id", msgSenderIds)
      : { data: [] as any[] };
    const senderProfMap = new Map<string, any>((senderProfiles || []).map((p: any) => [String(p.id), p]));

    return {
      ticketId: ticket.id,
      storeId: ticket.store_id,
      protocolCode: (ticket as any).ticket_code || formatTicketProtocol(ticket.id.slice(-4), undefined),
      ticketStatus: ticket.status,
      subject: ticket.subject,
      storeName: (ticket.stores as any)?.name || "Loja",
      csat: (ticket as any).csat_score
        ? {
            score: Number((ticket as any).csat_score),
            comment: (ticket as any).csat_comment || "",
            submittedAt: (ticket as any).csat_submitted_at || null,
          }
        : null,
      messages: safeMessages.map((m: any) => ({
        id: m.id,
        content: m.content,
        attachments: Array.isArray(m.attachments_jsonb) ? m.attachments_jsonb : [],
        isInternal: Boolean(m.is_internal_note),
        createdAt: m.created_at,
        isMe: m.sender_id === identity.id,
        senderName:
          (m.sender_id ? senderProfMap.get(String(m.sender_id))?.full_name : null) ||
          (m.sender_id === ticket.customer_id ? "Você" : "Atendimento"),
      })),
    };
  });

export const sendTicketMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ticketId: z.string().uuid(),
      content: z.string().min(1, "Mensagem não pode ser vazia"),
      isInternal: z.boolean().optional().default(false),
      attachments: z.array(SupportAttachmentSchema).optional(),
    }),
  )
  .handler(async ({ data: { ticketId, content, isInternal, attachments } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();

    if (!identity.id) throw new Error("Usuário não autenticado");

    const { data: ticket } = await supabase
      .from("support_tickets")
      .select("id, store_id, customer_id, status")
      .eq("id", ticketId)
      .single();

    if (!ticket) throw new Error("Chamado não encontrado");

    const isCustomer = identity.id === ticket.customer_id;

    // Se não for o cliente dono do chamado, EXIGE acesso staff à loja do chamado (fecha brecha P0)
    if (!isCustomer) {
      assertStoreAccess(identity, STAFF_ROLES, ticket.store_id);
    }

    if (isInternal && isCustomer) {
      throw new Error("Clientes não podem enviar notas internas.");
    }

    const nowIso = new Date().toISOString();
    const { error: insertErr } = await supabase.from("ticket_messages").insert({
      ticket_id: ticketId,
      sender_id: identity.id,
      content: content.trim(),
      attachments_jsonb: attachments || [],
      is_internal_note: isInternal,
      created_at: nowIso,
    });

    if (insertErr) throw new Error("Erro ao enviar mensagem: " + insertErr.message);

    if (!isInternal) {
      const newStatus = isCustomer ? "open" : "pending";
      await supabase
        .from("support_tickets")
        .update({ status: newStatus, updated_at: nowIso })
        .eq("id", ticketId)
        .eq("store_id", ticket.store_id);
    }

    return { status: "success" };
  });

export const closeCustomerTicket = createServerFn({ method: "POST" })
  .validator(z.object({ ticketId: z.string().uuid() }))
  .handler(async ({ data: { ticketId } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();

    if (!identity.id) throw new Error("Usuário não autenticado");

    const { data: ticket } = await supabase
      .from("support_tickets")
      .select("id, store_id, customer_id")
      .eq("id", ticketId)
      .single();

    if (!ticket) throw new Error("Chamado não encontrado");

    if (ticket.customer_id !== identity.id) {
      assertStoreAccess(identity, STAFF_ROLES, ticket.store_id);
    }

    const { error } = await supabase
      .from("support_tickets")
      .update({ status: "closed", updated_at: new Date().toISOString() })
      .eq("id", ticketId)
      .eq("store_id", ticket.store_id);

    if (error) throw new Error("Erro ao encerrar chamado: " + error.message);
    return { success: true };
  });

export const submitCustomerTicketCsat = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ticketId: z.string().uuid(),
      score: z.number().int().min(1).max(5),
      comment: z.string().trim().max(500).optional(),
    }),
  )
  .handler(async ({ data: { ticketId, score, comment } }) => {
    const supabase = getServerClient();
    const identity = await getServerIdentity();
    if (!identity.id) throw new Error("Usuário não autenticado.");

    const { data: ticket } = await supabase
      .from("support_tickets")
      .select("id, store_id, customer_id")
      .eq("id", ticketId)
      .single();

    if (!ticket) throw new Error("Chamado não encontrado.");
    if (ticket.customer_id !== identity.id) {
      throw new Error("Apenas o titular do chamado pode enviar a avaliação CSAT.");
    }

    const nowIso = new Date().toISOString();
    const upd = await supabase
      .from("support_tickets")
      .update({
        csat_score: score,
        csat_comment: comment || null,
        csat_submitted_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", ticketId)
      .eq("customer_id", identity.id);

    if (upd.error && /csat_|column/i.test(upd.error.message || "")) {
      await supabase.from("ticket_messages").insert({
        ticket_id: ticketId,
        sender_id: identity.id,
        content: `[CSAT ${score}/5]${comment ? ` ${comment}` : ""}`,
        is_internal_note: false,
        created_at: nowIso,
      });
    } else if (upd.error) {
      throw new Error(upd.error.message);
    }

    return { score, comment: comment || "", submittedAt: nowIso };
  });

export const listCustomerSuccessOnboardingSheet = createServerFn({ method: "GET" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      niche_filter: z.enum(["all", "trip", "order", "contract"]).optional(),
    })
  )
  .handler(async ({ data }): Promise<CustomerSuccessSheetRowDTO[]> => {
    await requireSupportStoreAccess(data.store_id);
    const db = getServerClient();

    const onlyTrips = data.niche_filter === "trip";

    const [tripsRes, ordersRes, contractsRes, threadsRes, tasksRes, ticketsRes] = await Promise.all([
      db
        .from("tourism_trips")
        .select("id, trip_number, title, destination_city, travel_start_date, total_cents, status, customer_id, client_name, client_whatsapp, operator_name, financial_details, created_at")
        .eq("store_id", data.store_id)
        .or("status.is.null,status.neq.cancelled")
        .order("created_at", { ascending: false })
        .limit(50),
      onlyTrips
        ? Promise.resolve({ data: [] as any[], error: null })
        : db
            .from("orders")
            .select("id, total_cents, status, customer_id, created_at")
            .eq("store_id", data.store_id)
            .order("created_at", { ascending: false })
            .limit(30),
      onlyTrips
        ? Promise.resolve({ data: [] as any[], error: null })
        : db
            .from("contracts")
            .select("id, verification_code, title, status, customer_id, metadata, created_at")
            .eq("store_id", data.store_id)
            .order("created_at", { ascending: false })
            .limit(20),
      db
        .from("chat_threads")
        .select("id, customer_id, guest_name, primary_phone_e164, entity_id, assigned_to_profile_id, metadata, updated_at")
        .eq("store_id", data.store_id)
        .order("updated_at", { ascending: false })
        .limit(60),
      db
        .from("workspace_tasks")
        .select("id, status, context_id, custom_fields, tags")
        .eq("store_id", data.store_id)
        .neq("status", "done")
        .neq("status", "archived")
        .limit(100),
      db
        .from("operator_support_tickets")
        .select("id, status, customer_id, tour_id, order_id")
        .eq("store_id", data.store_id)
        .in("status", ["open", "in_progress"])
        .limit(100),
    ]);

    let trips = (tripsRes.data || []) as any[];
    if (tripsRes.error) {
      console.error("[listCustomerSuccessOnboardingSheet] Erro ao buscar tourism_trips:", tripsRes.error.message);
      const fallbackTripsRes = await db
        .from("tourism_trips")
        .select("id, trip_number, title, destination_city, travel_start_date, total_cents, status, customer_id, client_name, client_whatsapp, created_at")
        .eq("store_id", data.store_id)
        .or("status.is.null,status.neq.cancelled")
        .order("created_at", { ascending: false })
        .limit(50);
      if (fallbackTripsRes.error) {
        console.error("[listCustomerSuccessOnboardingSheet] Erro no fallback tourism_trips:", fallbackTripsRes.error.message);
      } else {
        trips = (fallbackTripsRes.data || []) as any[];
      }
    }
    const orders = (ordersRes.data || []) as any[];
    const contracts = (contractsRes.data || []) as any[];
    const threads = (threadsRes.data || []) as any[];
    const activeTasks = (tasksRes.data || []) as any[];
    const openTickets = (ticketsRes.data || []) as any[];

    const customerIds = Array.from(
      new Set(
        [
          ...trips.map((t) => t.customer_id),
          ...orders.map((o) => o.customer_id),
          ...contracts.map((c) => c.customer_id),
          ...threads.map((th) => th.customer_id),
        ].filter((v): v is string => typeof v === "string" && v.length > 10)
      )
    );

    const profileMap = new Map<string, { full_name?: string; avatar_url?: string; phone?: string }>();
    if (customerIds.length > 0) {
      const { data: profiles } = await db
        .from("profiles")
        .select("id, full_name, avatar_url, phone")
        .in("id", customerIds);
      for (const p of profiles || []) {
        profileMap.set(p.id, p);
      }
    }

    const threadByCustomerId = new Map<string, any>();
    const threadByPhone = new Map<string, any>();
    for (const th of threads) {
      if (th.customer_id && !threadByCustomerId.has(th.customer_id)) {
        threadByCustomerId.set(th.customer_id, th);
      }
      const digits = String(th.primary_phone_e164 || th.entity_id || "").replace(/\D/g, "");
      if (digits.length >= 8 && !threadByPhone.has(digits)) {
        threadByPhone.set(digits, th);
      }
    }

    const shortHash = (prefix: string, seed?: string | null) => {
      const cleaned = String(seed || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
      return `#${prefix}-${cleaned.slice(-4) || "0000"}`;
    };

    const computeStepMetrics = (rawSteps: Record<string, any>, defaults: Partial<Record<string, boolean>> = {}) => {
      const steps = {
        docs_received: Boolean(rawSteps.docs_received ?? defaults.docs_received ?? false),
        contract_signed: Boolean(rawSteps.contract_signed ?? defaults.contract_signed ?? false),
        payment_verified: Boolean(rawSteps.payment_verified ?? defaults.payment_verified ?? false),
        issuance_completed: Boolean(rawSteps.issuance_completed ?? defaults.issuance_completed ?? false),
        vouchers_sent: Boolean(rawSteps.vouchers_sent ?? defaults.vouchers_sent ?? false),
        onboarding_ready: Boolean(rawSteps.onboarding_ready ?? defaults.onboarding_ready ?? false),
        cs_completed: Boolean(rawSteps.cs_completed ?? defaults.cs_completed ?? false),
      };
      const completedCount = Object.values(steps).filter(Boolean).length;
      const progressPercent = Math.round((completedCount / 7) * 100);
      return { steps, completedCount, progressPercent };
    };

    const rows: CustomerSuccessSheetRowDTO[] = [];

    // 1. Viagens confirmadas / em andamento (tourism_trips)
    for (const tr of trips) {
      const prof = tr.customer_id ? profileMap.get(tr.customer_id) : undefined;
      const digits = String(tr.client_whatsapp || prof?.phone || "").replace(/\D/g, "");
      const linkedThread = (tr.customer_id && threadByCustomerId.get(tr.customer_id)) || (digits ? threadByPhone.get(digits) : null);
      const threadMeta = (linkedThread?.metadata || {}) as Record<string, any>;
      const tripFin = (tr.financial_details || {}) as Record<string, any>;
      const mergedRawSteps = {
        ...(tripFin.cs_onboarding_steps || {}),
        ...(threadMeta.cs_onboarding_steps || {}),
      };
      const dossiers = Array.isArray(threadMeta.travel_dossiers) ? threadMeta.travel_dossiers : [];
      const primaryPnr = dossiers[0]?.pnrLocator || tripFin.pnr_locator || null;

      const { steps, completedCount, progressPercent } = computeStepMetrics(mergedRawSteps, {
        issuance_completed: tr.status === "confirmed" || tr.status === "in_progress" || tr.status === "completed",
        cs_completed: tr.status === "completed",
      });

      const custName = tr.client_name || prof?.full_name || linkedThread?.guest_name || "Passageiro";
      const custAvatar = threadMeta.customer_profile_override?.avatar_url || prof?.avatar_url || threadMeta.avatar_url || null;
      const custTrace = shortHash("CLI", tr.customer_id || digits || custName);
      const entTrace = tr.trip_number ? `#${String(tr.trip_number).toUpperCase()}` : shortHash("TRP", tr.id);

      const tasksCount = activeTasks.filter((tsk) => {
        const cf = (tsk.custom_fields || {}) as Record<string, any>;
        return (
          (tr.customer_id && (tsk.context_id === tr.customer_id || cf.customer_id === tr.customer_id)) ||
          cf.entity_id === tr.id ||
          (Array.isArray(tsk.tags) && tsk.tags.includes(custTrace))
        );
      }).length;

      const ticketsCount = openTickets.filter(
        (tk) => tk.tour_id === tr.id || (tr.customer_id && tk.customer_id === tr.customer_id)
      ).length;

      rows.push({
        id: `trip-${tr.id}`,
        entity_type: "trip",
        entity_id: tr.id,
        entity_code: tr.trip_number || `TRP-${tr.id.slice(0, 4).toUpperCase()}`,
        entity_trace_hash: entTrace,
        title: tr.destination_city || tr.title || "Roteiro de Viagem",
        subtitle: [tr.operator_name, primaryPnr ? `PNR ${primaryPnr}` : null].filter(Boolean).join(" · ") || "Pacote Turístico",
        service_date: tr.travel_start_date || tr.created_at,
        total_cents: Number(tr.total_cents || 0),
        status: tr.status,
        customer_id: tr.customer_id || null,
        customer_name: custName,
        customer_phone: tr.client_whatsapp || prof?.phone || linkedThread?.primary_phone_e164 || null,
        customer_avatar_url: custAvatar,
        customer_trace_hash: custTrace,
        thread_id: linkedThread?.id || null,
        trip_id: tr.id,
        pnr_locator: primaryPnr,
        operator_package_id: dossiers[0]?.operatorPackageId || tripFin.operator_package_id || null,
        operator_name: tr.operator_name || dossiers[0]?.operatorName || null,
        steps,
        completed_steps_count: completedCount,
        progress_percent: progressPercent,
        linked_tasks_count: tasksCount,
        open_tickets_count: ticketsCount,
      });
    }

    // 2. Dossiês de Viagem / PNR registrados diretamente nas conversas (sem tourism_trips duplicado)
    for (const th of threads) {
      const meta = (th.metadata || {}) as Record<string, any>;
      const dossiers = Array.isArray(meta.travel_dossiers) ? meta.travel_dossiers : [];
      if (dossiers.length === 0) continue;
      if (th.customer_id && rows.some((r) => r.customer_id === th.customer_id && r.entity_type === "trip")) continue;

      const d = dossiers[0];
      const prof = th.customer_id ? profileMap.get(th.customer_id) : undefined;
      const custName = meta.customer_profile_override?.full_name || prof?.full_name || th.guest_name || th.primary_phone_e164 || "Cliente em Atendimento";
      const custAvatar = meta.customer_profile_override?.avatar_url || prof?.avatar_url || meta.avatar_url || null;
      const custTrace = shortHash("CLI", th.customer_id || th.primary_phone_e164 || th.id);
      const entTrace = d.pnrLocator ? `#PNR-${String(d.pnrLocator).toUpperCase()}` : shortHash("TRP", d.id || th.id);

      const { steps, completedCount, progressPercent } = computeStepMetrics(meta.cs_onboarding_steps || {}, {
        issuance_completed: Boolean(d.pnrLocator || d.operatorPackageId),
      });

      const tasksCount = activeTasks.filter((tsk) => {
        const cf = (tsk.custom_fields || {}) as Record<string, any>;
        return cf.thread_id === th.id || (Array.isArray(tsk.tags) && tsk.tags.includes(custTrace));
      }).length;

      rows.push({
        id: `dossier-${th.id}`,
        entity_type: "dossier",
        entity_id: String(d.id || th.id),
        entity_code: d.pnrLocator || d.operatorPackageId || `PNR-${th.id.slice(0, 4).toUpperCase()}`,
        entity_trace_hash: entTrace,
        title: d.destination || "Viagem / Aéreo em Atendimento",
        subtitle: [d.operatorName, d.airlineName, d.pnrLocator ? `PNR ${d.pnrLocator}` : null].filter(Boolean).join(" · ") || "Dossiê PNR",
        service_date: d.departureDate || th.updated_at,
        total_cents: 0,
        status: d.flightStatus || "confirmed",
        customer_id: th.customer_id || null,
        customer_name: custName,
        customer_phone: th.primary_phone_e164 || prof?.phone || null,
        customer_avatar_url: custAvatar,
        customer_trace_hash: custTrace,
        thread_id: th.id,
        trip_id: null,
        pnr_locator: d.pnrLocator || null,
        operator_package_id: d.operatorPackageId || null,
        operator_name: d.operatorName || null,
        steps,
        completed_steps_count: completedCount,
        progress_percent: progressPercent,
        linked_tasks_count: tasksCount,
        open_tickets_count: 0,
      });
    }

    // 3. Pedidos / Compras (Multi-nicho E-commerce & Serviços)
    for (const ord of orders) {
      const prof = ord.customer_id ? profileMap.get(ord.customer_id) : undefined;
      const linkedThread = ord.customer_id ? threadByCustomerId.get(ord.customer_id) : null;
      const threadMeta = (linkedThread?.metadata || {}) as Record<string, any>;
      const custName = prof?.full_name || linkedThread?.guest_name || "Cliente Pedido";
      const custAvatar = threadMeta.customer_profile_override?.avatar_url || prof?.avatar_url || threadMeta.avatar_url || null;
      const custTrace = shortHash("CLI", ord.customer_id || ord.id);
      const entTrace = shortHash("PED", ord.id);
      const isPaid = ["paid", "completed", "delivered"].includes(String(ord.status));
      const isDelivered = ["completed", "delivered"].includes(String(ord.status));

      const { steps, completedCount, progressPercent } = computeStepMetrics(threadMeta.cs_onboarding_steps || {}, {
        docs_received: true,
        contract_signed: true,
        payment_verified: isPaid,
        issuance_completed: isPaid,
        vouchers_sent: isDelivered,
        onboarding_ready: isDelivered,
        cs_completed: ord.status === "completed",
      });

      const tasksCount = activeTasks.filter((tsk) => {
        const cf = (tsk.custom_fields || {}) as Record<string, any>;
        return tsk.context_id === ord.id || cf.entity_id === ord.id || (ord.customer_id && cf.customer_id === ord.customer_id);
      }).length;

      rows.push({
        id: `order-${ord.id}`,
        entity_type: "order",
        entity_id: ord.id,
        entity_code: `PED-${ord.id.slice(0, 6).toUpperCase()}`,
        entity_trace_hash: entTrace,
        title: `Pedido #${ord.id.slice(0, 6).toUpperCase()}`,
        subtitle: `Compra / Pedido · Status: ${ord.status}`,
        service_date: ord.created_at,
        total_cents: Number(ord.total_cents || 0),
        status: ord.status,
        customer_id: ord.customer_id || null,
        customer_name: custName,
        customer_phone: prof?.phone || linkedThread?.primary_phone_e164 || null,
        customer_avatar_url: custAvatar,
        customer_trace_hash: custTrace,
        thread_id: linkedThread?.id || null,
        trip_id: null,
        steps,
        completed_steps_count: completedCount,
        progress_percent: progressPercent,
        linked_tasks_count: tasksCount,
        open_tickets_count: openTickets.filter((tk) => tk.order_id === ord.id).length,
      });
    }

    // 4. Contratos / Agendamentos (Multi-nicho)
    for (const ctr of contracts) {
      if (ctr.customer_id && rows.some((r) => r.customer_id === ctr.customer_id && r.entity_type === "trip")) continue;
      const prof = ctr.customer_id ? profileMap.get(ctr.customer_id) : undefined;
      const linkedThread = ctr.customer_id ? threadByCustomerId.get(ctr.customer_id) : null;
      const threadMeta = (linkedThread?.metadata || {}) as Record<string, any>;
      const custName = prof?.full_name || linkedThread?.guest_name || (ctr.metadata as any)?.customer_name || "Cliente Contrato";
      const custAvatar = threadMeta.customer_profile_override?.avatar_url || prof?.avatar_url || threadMeta.avatar_url || null;
      const custTrace = shortHash("CLI", ctr.customer_id || ctr.id);
      const entTrace = ctr.verification_code ? `#CTR-${String(ctr.verification_code).slice(-4).toUpperCase()}` : shortHash("CTR", ctr.id);
      const isSigned = ctr.status === "signed" || ctr.status === "active" || ctr.status === "completed";

      const { steps, completedCount, progressPercent } = computeStepMetrics(threadMeta.cs_onboarding_steps || {}, {
        docs_received: true,
        contract_signed: isSigned,
      });

      rows.push({
        id: `contract-${ctr.id}`,
        entity_type: "contract",
        entity_id: ctr.id,
        entity_code: ctr.verification_code || `CTR-${ctr.id.slice(0, 5).toUpperCase()}`,
        entity_trace_hash: entTrace,
        title: ctr.title || "Contrato de Prestação de Serviço",
        subtitle: `Documento Contratual · ${isSigned ? "Assinado" : "Aguardando Assinatura"}`,
        service_date: ctr.created_at,
        total_cents: Number((ctr.metadata as any)?.total_amount_cents || 0),
        status: ctr.status,
        customer_id: ctr.customer_id || null,
        customer_name: custName,
        customer_phone: prof?.phone || linkedThread?.primary_phone_e164 || null,
        customer_avatar_url: custAvatar,
        customer_trace_hash: custTrace,
        thread_id: linkedThread?.id || null,
        trip_id: null,
        steps,
        completed_steps_count: completedCount,
        progress_percent: progressPercent,
        linked_tasks_count: 0,
        open_tickets_count: 0,
      });
    }

    if (data.niche_filter && data.niche_filter !== "all") {
      return rows.filter((r) => (data.niche_filter === "trip" ? r.entity_type === "trip" || r.entity_type === "dossier" : r.entity_type === data.niche_filter));
    }
    return rows;
  });

// ---------------------------------------------------------------------------
// Especialista Helpdesk: Atribuição, Dossiê 360°, Macros, Sugestão IA (KB),
// WhatsApp -> Ticket 1-Clique e Portal Público Unificado Anti-Vazamento
// ---------------------------------------------------------------------------

export const assignSupportTicket = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ticket_id: z.string().uuid(),
      assignee_id: z.string().uuid().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const db = getServerClient();
    const nowIso = new Date().toISOString();

    const { data: opTicket } = await db
      .from("operator_support_tickets")
      .select("id, store_id")
      .eq("id", data.ticket_id)
      .maybeSingle();

    if (opTicket) {
      assertStoreAccess(identity, STAFF_ROLES, opTicket.store_id);
      const upd = await db
        .from("operator_support_tickets")
        .update({ assigned_to_profile_id: data.assignee_id, updated_at: nowIso })
        .eq("id", opTicket.id)
        .eq("store_id", opTicket.store_id)
        .select()
        .single();
      if (upd.error && /column/i.test(upd.error.message || "")) {
        await db
          .from("operator_support_tickets")
          .update({ updated_at: nowIso })
          .eq("id", opTicket.id)
          .eq("store_id", opTicket.store_id);
      }
      await db
        .from("operator_support_messages")
        .insert({
          ticket_id: opTicket.id,
          sender_profile_id: identity.id,
          is_staff_reply: true,
          is_internal: true,
          message: data.assignee_id
            ? "Responsável pelo atendimento atualizado."
            : "Chamado devolvido para a fila Não Atribuídos.",
        })
        .then(() => null, () => null);
      return { success: true, assigned_to_profile_id: data.assignee_id };
    }

    const { data: portalTicket } = await db
      .from("support_tickets")
      .select("id, store_id")
      .eq("id", data.ticket_id)
      .maybeSingle();

    if (portalTicket) {
      assertStoreAccess(identity, STAFF_ROLES, portalTicket.store_id);
      await db
        .from("support_tickets")
        .update({ assigned_employee_id: data.assignee_id, updated_at: nowIso })
        .eq("id", portalTicket.id)
        .eq("store_id", portalTicket.store_id);
      return { success: true, assigned_to_profile_id: data.assignee_id };
    }

    throw new Error("Chamado não encontrado.");
  });

export interface SupportCustomerDossierDTO {
  customer: {
    id: string | null;
    name: string;
    email: string | null;
    phone: string | null;
    avatarUrl: string | null;
  };
  orders: Array<{ id: string; code: string; status: string; totalCents: number; createdAt: string }>;
  trips: Array<{ id: string; code: string; title: string; status: string; startDate: string | null }>;
  proposals: Array<{ id: string; title: string; status: string; createdAt: string }>;
  linkedTasks: Array<{ id: string; taskCode: string; title: string; status: string; priority: string }>;
  previousTickets: Array<{ id: string; code: string; subject: string; status: string; createdAt: string }>;
  staff: Array<{ id: string; full_name: string; avatar_url: string | null; role: string }>;
}

export const getSupportCustomerDossier = createServerFn({ method: "GET" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      ticket_id: z.string().uuid(),
      customer_id: z.string().uuid().optional().nullable(),
      customer_name: z.string().optional().nullable(),
      customer_phone: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }): Promise<SupportCustomerDossierDTO> => {
    await requireSupportStoreAccess(data.store_id);
    const db = getServerClient();

    // Autoriza customer_id contra o ticket da própria loja (previne enumeração cross-tenant de profiles)
    const { data: ticketRow } = await db
      .from("support_tickets")
      .select("id, store_id, customer_id")
      .eq("id", data.ticket_id)
      .eq("store_id", data.store_id)
      .maybeSingle();

    if (!ticketRow) {
      throw new Error("Ticket não encontrado para esta loja.");
    }

    const requestedCustomerId = isUuid(data.customer_id) ? data.customer_id : null;
    if (requestedCustomerId && ticketRow.customer_id && requestedCustomerId !== ticketRow.customer_id) {
      throw new Error("Cliente solicitado não pertence ao ticket informado.");
    }
    const customerId =
      ticketRow.customer_id && isUuid(ticketRow.customer_id)
        ? ticketRow.customer_id
        : requestedCustomerId;
    const [profRes, membersRes, ordersRes, tripsRes, proposalsRes, tasksRes, prevOpRes] =
      await Promise.all([
        customerId
          ? db.from("profiles").select("id, full_name, email, phone, avatar_url").eq("id", customerId).maybeSingle()
          : Promise.resolve({ data: null }),
        db
          .from("workspace_members")
          .select("profile_id, role")
          .eq("store_id", data.store_id)
          .neq("role", "customer")
          .limit(50),
        customerId
          ? db
              .from("orders")
              .select("id, status, total_cents, created_at")
              .eq("store_id", data.store_id)
              .eq("customer_id", customerId)
              .order("created_at", { ascending: false })
              .limit(8)
          : Promise.resolve({ data: [] }),
        customerId
          ? db
              .from("tourism_trips")
              .select("id, trip_number, title, destination_city, status, travel_start_date")
              .eq("store_id", data.store_id)
              .eq("customer_id", customerId)
              .order("created_at", { ascending: false })
              .limit(8)
          : Promise.resolve({ data: [] }),
        customerId
          ? db
              .from("travel_proposals")
              .select("id, title, destination_city, status, created_at")
              .eq("store_id", data.store_id)
              .eq("customer_id", customerId)
              .order("created_at", { ascending: false })
              .limit(6)
          : Promise.resolve({ data: [] }),
        db
          .from("workspace_tasks")
          .select("id, task_code, title, status, priority, context_id, custom_fields")
          .eq("store_id", data.store_id)
          .neq("status", "archived")
          .order("updated_at", { ascending: false })
          .limit(40),
        db
          .from("operator_support_tickets")
          .select("id, ticket_number, ticket_code, subject, status, customer_id, customer_name, created_at")
          .eq("store_id", data.store_id)
          .neq("id", data.ticket_id)
          .order("created_at", { ascending: false })
          .limit(30),
      ]);

    const memberRows = (membersRes.data || []) as Array<{ profile_id: string; role: string }>;
    const memberIds = Array.from(new Set(memberRows.map((m) => m.profile_id).filter(isUuid)));
    const staffProfMap = new Map<string, { full_name?: string; avatar_url?: string }>();
    if (memberIds.length > 0) {
      const { data: sProfs } = await db
        .from("profiles")
        .select("id, full_name, avatar_url")
        .in("id", memberIds);
      for (const p of sProfs || []) staffProfMap.set(p.id, p as any);
    }

    const staff = memberRows.filter((m) => isUuid(m.profile_id)).map((m) => ({
      id: m.profile_id,
      full_name: staffProfMap.get(m.profile_id)?.full_name || "Atendente",
      avatar_url: staffProfMap.get(m.profile_id)?.avatar_url || null,
      role: m.role,
    }));

    const linkedTasks = ((tasksRes.data || []) as any[])
      .filter((t) => {
        const cf = (t.custom_fields || {}) as Record<string, any>;
        return (
          t.context_id === data.ticket_id ||
          cf.linked_ticket_id === data.ticket_id ||
          (customerId && (t.context_id === customerId || cf.customer_id === customerId))
        );
      })
      .slice(0, 8)
      .map((t) => ({
        id: t.id,
        taskCode: t.task_code || "TSK",
        title: t.title,
        status: t.status,
        priority: t.priority,
      }));

    const lowerCustName = String(data.customer_name || profRes.data?.full_name || "").trim().toLowerCase();
    const previousTickets = ((prevOpRes.data || []) as any[])
      .filter((pt) => {
        if (customerId && pt.customer_id === customerId) return true;
        if (lowerCustName && String(pt.customer_name || "").trim().toLowerCase() === lowerCustName) return true;
        return false;
      })
      .slice(0, 6)
      .map((pt) => ({
        id: pt.id,
        code: pt.ticket_code || formatTicketProtocol(pt.ticket_number, pt.created_at),
        subject: pt.subject,
        status: pt.status,
        createdAt: pt.created_at,
      }));

    return {
      customer: {
        id: customerId,
        name: profRes.data?.full_name || data.customer_name || "Cliente sem cadastro",
        email: profRes.data?.email || null,
        phone: profRes.data?.phone || data.customer_phone || null,
        avatarUrl: profRes.data?.avatar_url || null,
      },
      orders: ((ordersRes.data || []) as any[]).map((o) => ({
        id: o.id,
        code: `PED-${String(o.id).slice(0, 6).toUpperCase()}`,
        status: o.status,
        totalCents: Number(o.total_cents || 0),
        createdAt: o.created_at,
      })),
      trips: ((tripsRes.data || []) as any[]).map((tr) => ({
        id: tr.id,
        code: tr.trip_number || `TRP-${String(tr.id).slice(0, 5).toUpperCase()}`,
        title: tr.destination_city || tr.title || "Viagem",
        status: tr.status,
        startDate: tr.travel_start_date || null,
      })),
      proposals: ((proposalsRes.data || []) as any[]).map((p) => ({
        id: p.id,
        title: p.title || p.destination_city || "Proposta",
        status: p.status || "draft",
        createdAt: p.created_at,
      })),
      linkedTasks,
      previousTickets,
      staff,
    };
  });

export const listSupportMacros = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid() }))
  .handler(async ({ data }): Promise<SupportMacroItem[]> => {
    await requireSupportStoreAccess(data.store_id);
    const db = getServerClient();
    const { data: rows, error } = await db
      .from("support_macros")
      .select("id, title, shortcut, category, body")
      .eq("store_id", data.store_id)
      .order("updated_at", { ascending: false })
      .limit(50);

    if (error || !Array.isArray(rows) || rows.length === 0) {
      return HELPDESK_DEFAULT_MACROS;
    }

    return [
      ...rows.map((r: any) => ({
        id: r.id,
        title: r.title,
        shortcut: r.shortcut || null,
        category: r.category || "all",
        body: r.body,
      })),
      ...HELPDESK_DEFAULT_MACROS,
    ];
  });

export const saveSupportMacro = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      id: z.string().uuid().optional(),
      title: z.string().min(2).max(120),
      shortcut: z.string().max(40).optional().nullable(),
      category: z.string().max(40).default("all"),
      body: z.string().min(5).max(3000),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireSupportStoreAccess(data.store_id);
    const db = getServerClient();
    const nowIso = new Date().toISOString();

    if (data.id) {
      const { data: updated, error } = await db
        .from("support_macros")
        .update({
          title: data.title.trim(),
          shortcut: data.shortcut?.trim() || null,
          category: data.category,
          body: data.body.trim(),
          updated_at: nowIso,
        })
        .eq("id", data.id)
        .eq("store_id", data.store_id)
        .select("id, title, shortcut, category, body")
        .single();
      if (error) throw new Error(error.message);
      return updated as SupportMacroItem;
    }

    const { data: created, error } = await db
      .from("support_macros")
      .insert({
        store_id: data.store_id,
        title: data.title.trim(),
        shortcut: data.shortcut?.trim() || null,
        category: data.category,
        body: data.body.trim(),
        created_by_profile_id: identity.id,
        updated_at: nowIso,
      })
      .select("id, title, shortcut, category, body")
      .single();
    if (error) throw new Error(error.message);
    return created as SupportMacroItem;
  });

export const deleteSupportMacro = createServerFn({ method: "POST" })
  .validator(z.object({ store_id: z.string().uuid(), macro_id: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireSupportStoreAccess(data.store_id);
    const db = getServerClient();
    const { error } = await db
      .from("support_macros")
      .delete()
      .eq("id", data.macro_id)
      .eq("store_id", data.store_id);
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const suggestSupportReplyFromKb = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      ticket_id: z.string().uuid(),
      subject: z.string().min(1),
      protocol_code: z.string().optional(),
      customer_name: z.string().optional().nullable(),
      last_customer_message: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    await requireSupportStoreAccess(data.store_id);
    const db = getServerClient();

    const { data: storeRow } = await db
      .from("stores")
      .select("id, name, ai_knowledge_base, settings")
      .eq("id", data.store_id)
      .maybeSingle();

    const suggestion = buildDeterministicKbReplySuggestion({
      subject: data.subject,
      lastCustomerMessage: data.last_customer_message,
      customerName: data.customer_name,
      protocolCode: data.protocol_code || formatTicketProtocol(1),
      storeName: storeRow?.name || null,
      knowledgeBase: (storeRow as any)?.ai_knowledge_base || null,
      faqs: normalizeStoreSupportFaqs((storeRow as any)?.settings?.support_faqs),
    });

    return suggestion;
  });

export interface SupportInboundInquiryDTO {
  id: string;
  source_tag: string;
  name: string;
  email: string | null;
  phone: string | null;
  subject: string;
  message: string;
  lead_id: string | null;
  ticket_id: string | null;
  ticket_code: string | null;
  status: string;
  submitted_at: string;
}

export const listSupportInboundInquiries = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid() }))
  .handler(async ({ data }): Promise<SupportInboundInquiryDTO[]> => {
    await requireSupportStoreAccess(data.store_id);
    const db = getServerClient();
    const { data: rows, error } = await db
      .from("audit_logs")
      .select("id, entity_type, payload_snapshot, created_at")
      .eq("store_id", data.store_id)
      .eq("action", "contact_form_submission")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw new Error(error.message || "Falha ao carregar solicitações de formulário.");
    return (rows || []).map((row: any) => {
      const snap = (row.payload_snapshot && typeof row.payload_snapshot === "object"
        ? row.payload_snapshot
        : {}) as Record<string, any>;
      return {
        id: row.id,
        source_tag: String(row.entity_type || "support_inquiry"),
        name: String(snap.name || "Visitante"),
        email: snap.email ? String(snap.email) : null,
        phone: snap.phone ? String(snap.phone) : null,
        subject: String(snap.subject || "Contato via formulário"),
        message: String(snap.message || ""),
        lead_id: snap.lead_id ? String(snap.lead_id) : null,
        ticket_id: snap.ticket_id ? String(snap.ticket_id) : null,
        ticket_code: snap.ticket_code ? String(snap.ticket_code) : null,
        status: String(snap.status || (snap.ticket_id ? "converted" : "unread")),
        submitted_at: String(snap.submitted_at || row.created_at),
      };
    });
  });

export const getStoreSupportKnowledgeSettings = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid() }))
  .handler(async ({ data }): Promise<{ knowledgeBase: string; faqs: StoreSupportFaqItem[] }> => {
    await requireSupportStoreAccess(data.store_id);
    const db = getServerClient();
    const { data: storeRow, error } = await db
      .from("stores")
      .select("ai_knowledge_base, settings")
      .eq("id", data.store_id)
      .maybeSingle();

    if (error) throw new Error(error.message || "Falha ao carregar base de conhecimento.");
    if (!storeRow) throw new Error("Loja não encontrada.");
    return {
      knowledgeBase: String((storeRow as any)?.ai_knowledge_base || ""),
      faqs: normalizeStoreSupportFaqs((storeRow as any)?.settings?.support_faqs),
    };
  });

const StoreSupportFaqItemSchema = z.object({
  id: z.string().min(1).max(80),
  question: z.string().trim().min(3).max(240),
  answer: z.string().trim().min(3).max(2000),
  category: z.string().trim().max(60).optional(),
  active: z.boolean().optional(),
});

export const saveStoreSupportKnowledgeSettings = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      knowledge_base: z.string().max(20000),
      faqs: z.array(StoreSupportFaqItemSchema).max(100),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, ["owner", "admin", "manager", "support"], data.store_id);
    const db = getServerClient();
    const { data: current, error: readErr } = await db
      .from("stores")
      .select("settings")
      .eq("id", data.store_id)
      .maybeSingle();

    if (readErr || !current) {
      throw new Error(readErr?.message || "Não foi possível ler as configurações atuais da loja.");
    }

    const mergedSettings = {
      ...((current as any)?.settings && typeof (current as any).settings === "object"
        ? (current as any).settings
        : {}),
      support_faqs: data.faqs,
    };

    const { error } = await db
      .from("stores")
      .update({
        ai_knowledge_base: data.knowledge_base.trim(),
        settings: mergedSettings,
      })
      .eq("id", data.store_id);

    if (error) throw new Error(error.message || "Falha ao salvar base de conhecimento.");
    return { success: true, faqs: data.faqs, knowledgeBase: data.knowledge_base.trim() };
  });

export const createSupportTicketFromChatThread = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      thread_id: z.string().uuid(),
      subject: z.string().min(3).max(200).optional(),
      description: z.string().max(2000).optional().nullable(),
      category: TicketCategoryEnum.default("other"),
      priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
      department_slug: z.string().max(80).optional().nullable(),
      assigned_to_profile_id: z.string().uuid().optional().nullable(),
      attachment_urls: z.array(z.string()).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireSupportStoreAccess(data.store_id);
    const db = getServerClient();

    const [{ data: thread, error: thErr }, { data: recentMsgs }] = await Promise.all([
      db
        .from("chat_threads")
        .select("id, store_id, subject, department, customer_id, lead_id, guest_name, guest_email, primary_phone_e164")
        .eq("id", data.thread_id)
        .eq("store_id", data.store_id)
        .single(),
      db
        .from("chat_messages")
        .select("message, is_staff_reply, created_at, payload, attachments")
        .eq("thread_id", data.thread_id)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    if (thErr || !thread) throw new Error("Conversa não encontrada para esta loja.");

    const publicMsgs = filterPublicSupportMessages((recentMsgs || []) as any[]).reverse();
    const publicHistory = publicMsgs
      .map((m: any) => `${m.is_staff_reply ? "Atendente" : "Cliente"}: ${m.message}`)
      .join("\n");

    const extractedAttachments = Array.from(
      new Set([
        ...(data.attachment_urls || []),
        ...publicMsgs.flatMap((m: any) => {
          const urls: string[] = [];
          if (typeof m?.payload?.media?.url === "string") urls.push(m.payload.media.url);
          if (typeof m?.payload?.media_url === "string") urls.push(m.payload.media_url);
          if (Array.isArray(m?.attachments)) {
            for (const att of m.attachments) {
              if (typeof att === "string") urls.push(att);
              else if (typeof att?.url === "string") urls.push(att.url);
            }
          }
          return urls;
        }),
      ]),
    ).slice(0, 12);

    // Roteamento automático do chamado para o setor/atendente ativo
    let routedDeptSlug = data.department_slug || (thread as any).department || null;
    let routedAssigneeId = data.assigned_to_profile_id || null;
    let routedAgentName: string | null = null;
    try {
      const { routeSupportTicketAutomatically } = await import(
        "@/services/attendance-routing-engine.server"
      );
      const routing = await routeSupportTicketAutomatically({
        db,
        storeId: data.store_id,
        departmentSlug: routedDeptSlug,
        category: data.category,
        preferredAssigneeId: data.assigned_to_profile_id || null,
      });
      routedDeptSlug = routing.departmentSlug || routedDeptSlug;
      routedAssigneeId = routing.assignedToProfileId || routedAssigneeId || identity.id;
      routedAgentName = routing.assignedAgentName;
    } catch {
      routedAssigneeId = routedAssigneeId || identity.id;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const slaCfg = HELPDESK_PRIORITY_SLA_MINUTES[data.priority];
    const { count } = await db
      .from("operator_support_tickets")
      .select("id", { count: "exact", head: true })
      .eq("store_id", data.store_id);
    const ticketCode = formatTicketProtocol((count ?? 0) + 1, nowIso);
    const subjectText =
      data.subject?.trim() ||
      thread.subject ||
      `Atendimento WhatsApp · ${thread.guest_name || thread.primary_phone_e164 || "Cliente"}`;

    const baseInsert = {
      store_id: data.store_id,
      created_by_profile_id: identity.id,
      ticket_code: ticketCode,
      subject: subjectText.slice(0, 200),
      category: data.category,
      priority: data.priority,
      status: "open",
      customer_id: thread.customer_id || null,
      customer_name: thread.guest_name || thread.primary_phone_e164 || "Cliente WhatsApp",
      attachment_urls: extractedAttachments,
      sla_due_at: new Date(nowMs + slaCfg.resolutionMinutes * 60_000).toISOString(),
      sla_minutes: slaCfg.resolutionMinutes,
    };

    let { data: created, error: cErr } = await db
      .from("operator_support_tickets")
      .insert({
        ...baseInsert,
        channel: "whatsapp",
        customer_email: thread.guest_email || null,
        customer_phone: thread.primary_phone_e164 || null,
        department_slug: routedDeptSlug,
        assigned_to_profile_id: routedAssigneeId,
        thread_id: thread.id,
        first_response_sla_due_at: new Date(nowMs + slaCfg.firstResponseMinutes * 60_000).toISOString(),
      })
      .select()
      .single();

    if (cErr && /column .* does not exist/i.test(cErr.message || "")) {
      const fb = await db
        .from("operator_support_tickets")
        .insert({
          ...baseInsert,
          channel: "whatsapp",
          customer_email: thread.guest_email || null,
          customer_phone: thread.primary_phone_e164 || null,
          assigned_to_profile_id: routedAssigneeId,
          thread_id: thread.id,
          first_response_sla_due_at: new Date(nowMs + slaCfg.firstResponseMinutes * 60_000).toISOString(),
        })
        .select()
        .single();
      created = fb.data;
      cErr = fb.error;
      if (cErr && /column .* does not exist/i.test(cErr.message || "")) {
        const fb2 = await db.from("operator_support_tickets").insert(baseInsert).select().single();
        created = fb2.data;
        cErr = fb2.error;
      }
    }
    if (cErr || !created) throw new Error(cErr?.message || "Erro ao abrir ticket do WhatsApp.");

    const initialDescription = [
      data.description?.trim() || null,
      publicHistory ? `Histórico da conversa:\n${publicHistory}` : null,
    ]
      .filter(Boolean)
      .join("\n\n");

    await db
      .from("operator_support_messages")
      .insert({
        ticket_id: created.id,
        sender_profile_id: identity.id,
        is_staff_reply: false,
        is_internal: false,
        message: initialDescription || "Chamado aberto a partir da conversa no Chat.",
      })
      .then(() => null, () => null);

    await db
      .from("chat_messages")
      .insert({
        thread_id: thread.id,
        sender_id: identity.id,
        is_staff_reply: true,
        message: `Protocolo de atendimento ${ticketCode} aberto${routedAgentName ? ` (${routedAgentName})` : ""}. Acompanhe em /chamado/${created.id}`,
        payload: { is_internal: true, is_whisper: true, linked_ticket_id: created.id, ticket_code: ticketCode },
        created_at: nowIso,
      })
      .then(() => null, () => null);

    if (routedAssigneeId && routedAssigneeId !== identity.id) {
      await db
        .from("notifications")
        .insert({
          user_id: routedAssigneeId,
          store_id: created.store_id || identity.store_id || null,
          type: "support_ticket_from_chat",
          title: `Chamado ${ticketCode} aberto pelo Chat`,
          message: `${subjectText.slice(0, 140)} (${thread.guest_name || thread.primary_phone_e164 || "Cliente"})`,
          link_url: `/workspace/suporte?ticketId=${created.id}`,
        })
        .then(() => null, () => null);
    }

    if (thread.customer_id) {
      await db
        .from("customers_crm")
        .update({ last_commercial_touch_at: nowIso })
        .eq("store_id", data.store_id)
        .or(`id.eq.${thread.customer_id},profile_id.eq.${thread.customer_id}`)
        .then(() => null, () => null);
    }

    return {
      ticket: created,
      ticket_code: ticketCode,
      assigned_to_profile_id: routedAssigneeId,
      assigned_agent_name: routedAgentName,
      department_slug: routedDeptSlug,
      tracking_url: `/chamado/${created.id}`,
    };
  });

// ---------------------------------------------------------------------------
// Portal Público Unificado (/chamado/$ticketId) — Zero Vazamento de Nota Interna
// ---------------------------------------------------------------------------

export const getUnifiedPublicTicketPortal = createServerFn({ method: "GET" })
  .validator(z.object({ ticketId: z.string().min(4) }))
  .handler(async ({ data: { ticketId } }) => {
    const db = getServerClient();

    // 1. Tentar operator_support_tickets (ID ou ticket_code)
    let opTicket: any = null;
    if (isUuid(ticketId)) {
      const { data: row } = await db
        .from("operator_support_tickets")
        .select("*")
        .eq("id", ticketId)
        .maybeSingle();
      opTicket = row;
    } else {
      const { data: row } = await db
        .from("operator_support_tickets")
        .select("*")
        .eq("ticket_code", ticketId)
        .maybeSingle();
      opTicket = row;
    }

    if (opTicket) {
      const [{ data: storeRow }, { data: rawMsgs }, { data: assigneeProf }] = await Promise.all([
        db.from("stores").select("id, name, slug").eq("id", opTicket.store_id).maybeSingle(),
        db
          .from("operator_support_messages")
          .select("id, is_staff_reply, is_internal, message, attachment_url, attachments, author_name, created_at")
          .eq("ticket_id", opTicket.id)
          .order("created_at", { ascending: true })
          .limit(80),
        opTicket.assigned_to_profile_id
          ? db.from("profiles").select("full_name").eq("id", opTicket.assigned_to_profile_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      // BARREIRA ANTI-VAZAMENTO: remove 100% das notas internas
      const publicMessages = filterPublicSupportMessages((rawMsgs || []) as any[]).map((m: any) => ({
        id: m.id,
        message: m.message,
        isStaff: Boolean(m.is_staff_reply),
        authorName: m.is_staff_reply ? (m.author_name || assigneeProf?.full_name || "Atendimento") : "Você",
        attachments: Array.isArray(m.attachments) && m.attachments.length > 0
          ? m.attachments
          : m.attachment_url
            ? [{ id: `att-${m.id}`, name: "Anexo", url: m.attachment_url }]
            : [],
        createdAt: m.created_at,
      }));

      const protocolCode = opTicket.ticket_code || formatTicketProtocol(opTicket.ticket_number, opTicket.created_at);
      const steps = [
        {
          id: "st-created",
          label: `Protocolo ${protocolCode} registrado`,
          status: "done",
          created_at: opTicket.created_at,
        },
        ...(opTicket.first_responded_at
          ? [{ id: "st-first-resp", label: "Primeiro retorno da equipe registrado", status: "done", created_at: opTicket.first_responded_at }]
          : []),
        ...(opTicket.status === "waiting_customer"
          ? [{ id: "st-wait", label: "Aguardando retorno do cliente", status: "active", created_at: opTicket.updated_at }]
          : []),
        ...(opTicket.status === "resolved" || opTicket.status === "closed"
          ? [{ id: "st-resolved", label: "Atendimento concluído e liberado para avaliação", status: "done", created_at: opTicket.resolved_at || opTicket.updated_at }]
          : []),
      ];

      return {
        id: opTicket.id,
        source: "operator_ticket" as const,
        storeId: opTicket.store_id,
        protocolCode,
        title: opTicket.subject,
        description: publicMessages[0]?.message || "",
        status: opTicket.status,
        department: opTicket.category || "suporte",
        assignedAgentName: assigneeProf?.full_name || "Equipe de Suporte",
        storeName: storeRow?.name || "Central de Atendimento",
        storeSlug: storeRow?.slug || "",
        createdAt: opTicket.created_at,
        updatedAt: opTicket.updated_at,
        steps,
        publicMessages,
        csat: opTicket.csat_score
          ? {
              rating: Number(opTicket.csat_score),
              comment: opTicket.csat_comment || "",
              problemResolved: opTicket.status === "resolved" || opTicket.status === "closed",
              submittedAt: opTicket.csat_submitted_at || opTicket.updated_at,
            }
          : null,
      };
    }

    // 2. Fallback para store_support_tickets / chat_threads (comportamento existente + barreira anti-vazamento)
    let { data: storeTicket } = await db
      .from("store_support_tickets")
      .select("id, thread_id, store_id, title, description, status, priority, ticket_type, ticket_code, resolution_notes, csat_score, csat_comment, csat_submitted_at, created_at, updated_at")
      .eq("id", ticketId)
      .maybeSingle();

    if (!storeTicket && isUuid(ticketId)) {
      const { data: byThread } = await db
        .from("store_support_tickets")
        .select("id, thread_id, store_id, title, description, status, priority, ticket_type, ticket_code, resolution_notes, csat_score, csat_comment, csat_submitted_at, created_at, updated_at")
        .eq("thread_id", ticketId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      storeTicket = byThread || null;
    }

    const lookupThreadId = storeTicket?.thread_id || (isUuid(ticketId) ? ticketId : null);
    const { data: threadData } = lookupThreadId
      ? await db
          .from("chat_threads")
          .select("id, store_id, subject, department, status, guest_name, assigned_to_profile_id, created_at, updated_at, metadata")
          .eq("id", lookupThreadId)
          .maybeSingle()
      : { data: null };

    if (!storeTicket && !threadData) {
      throw new Error("Protocolo de atendimento não localizado.");
    }

    const effectiveStoreId = storeTicket?.store_id || threadData?.store_id;
    const [{ data: storeRow }, { data: agentRow }, rawChatRes] = await Promise.all([
      effectiveStoreId
        ? db.from("stores").select("name, slug").eq("id", effectiveStoreId).maybeSingle()
        : Promise.resolve({ data: null }),
      threadData?.assigned_to_profile_id
        ? db.from("profiles").select("full_name").eq("id", threadData.assigned_to_profile_id).maybeSingle()
        : Promise.resolve({ data: null }),
      lookupThreadId
        ? db
            .from("chat_messages")
            .select("id, message, is_staff_reply, payload, created_at")
            .eq("thread_id", lookupThreadId)
            .order("created_at", { ascending: true })
            .limit(60)
        : Promise.resolve({ data: [] }),
    ]);

    let meta: Record<string, any> = {};
    if (storeTicket?.resolution_notes && String(storeTicket.resolution_notes).startsWith("{")) {
      try { meta = JSON.parse(String(storeTicket.resolution_notes)); } catch { meta = {}; }
    }

    const metaMessages = Array.isArray(meta.messages) ? meta.messages : [];
    const combinedRaw = [
      ...((rawChatRes.data || []) as any[]).map((m) => ({
        id: m.id,
        message: m.message,
        is_staff_reply: m.is_staff_reply,
        payload: m.payload,
        attachments: Array.isArray(m.payload?.attachments) ? m.payload.attachments : [],
        created_at: m.created_at,
      })),
      ...metaMessages,
    ];

    const publicMessages = filterPublicSupportMessages(combinedRaw).map((m: any) => ({
      id: m.id,
      message: m.message,
      isStaff: Boolean(m.is_staff_reply),
      authorName: m.is_staff_reply ? (agentRow?.full_name || "Atendimento") : "Você",
      attachments: Array.isArray(m.attachments) ? m.attachments : [],
      createdAt: m.created_at,
    }));

    const protocolCode =
      (storeTicket as any)?.ticket_code ||
      formatTicketProtocol(String(storeTicket?.id || threadData?.id || ticketId).slice(-4), storeTicket?.created_at || threadData?.created_at);

    const steps = Array.isArray(meta.steps) && meta.steps.length > 0
      ? meta.steps
      : [
          {
            id: "st-open",
            label: `Solicitação ${protocolCode} recebida pela central`,
            status: "done",
            created_at: storeTicket?.created_at || threadData?.created_at || new Date().toISOString(),
          },
          ...(storeTicket?.status === "resolved" || threadData?.status === "archived"
            ? [{ id: "st-done", label: "Atendimento concluído", status: "done", created_at: storeTicket?.updated_at || threadData?.updated_at || new Date().toISOString() }]
            : []),
        ];

    return {
      id: storeTicket?.id || threadData?.id || ticketId,
      source: (storeTicket ? "store_ticket" : "chat_thread") as "store_ticket" | "chat_thread",
      storeId: effectiveStoreId || "",
      protocolCode,
      title: storeTicket?.title || threadData?.subject || "Atendimento ao Cliente",
      description: meta.public_summary || storeTicket?.description || "",
      status: storeTicket?.status || (threadData?.status === "archived" ? "resolved" : "open"),
      department: threadData?.department || "suporte",
      assignedAgentName: agentRow?.full_name || "Equipe de Atendimento",
      storeName: storeRow?.name || "Central de Atendimento",
      storeSlug: storeRow?.slug || "",
      createdAt: storeTicket?.created_at || threadData?.created_at || new Date().toISOString(),
      updatedAt: storeTicket?.updated_at || threadData?.updated_at || new Date().toISOString(),
      steps,
      publicMessages,
      csat: (storeTicket as any)?.csat_score
        ? {
            rating: Number((storeTicket as any).csat_score),
            comment: (storeTicket as any).csat_comment || "",
            problemResolved: storeTicket?.status === "resolved",
            submittedAt: (storeTicket as any).csat_submitted_at || storeTicket?.updated_at,
          }
        : meta.csat || (threadData?.metadata as any)?.csat || null,
    };
  });

export const postPublicPortalTicketMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ticketId: z.string().min(4),
      message: z.string().trim().min(1).max(2000),
      attachments: z.array(SupportAttachmentSchema).optional(),
    }),
  )
  .handler(async ({ data: { ticketId, message, attachments } }) => {
    const db = getServerClient();
    const identity = await getServerIdentity().catch(() => null);
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const safeAttachments = attachments || [];

    if (isUuid(ticketId)) {
      const { data: opTicket } = await db
        .from("operator_support_tickets")
        .select("*")
        .eq("id", ticketId)
        .maybeSingle();

      if (opTicket) {
        const ins = await db
          .from("operator_support_messages")
          .insert({
            ticket_id: opTicket.id,
            sender_profile_id: identity?.id || null,
            author_name: opTicket.customer_name || "Cliente",
            is_staff_reply: false,
            is_internal: false,
            message,
            attachment_url: safeAttachments[0]?.url || null,
            attachments: safeAttachments,
          })
          .select()
          .single();

        if (ins.error && /column/i.test(ins.error.message || "")) {
          await db.from("operator_support_messages").insert({
            ticket_id: opTicket.id,
            sender_profile_id: identity?.id || null,
            is_staff_reply: false,
            message,
            attachment_url: safeAttachments[0]?.url || null,
          });
        }

        // Retomar SLA automaticamente se estava aguardando cliente
        let nextDue = (opTicket as any).sla_due_at as string | null;
        let nextPausedTotal = Number((opTicket as any).sla_paused_total_seconds || 0);
        if ((opTicket as any).sla_paused_at) {
          const pausedSec = Math.max(0, Math.floor((nowMs - new Date((opTicket as any).sla_paused_at).getTime()) / 1000));
          nextPausedTotal += pausedSec;
          if (nextDue) nextDue = new Date(new Date(nextDue).getTime() + pausedSec * 1000).toISOString();
        }
        await db
          .from("operator_support_tickets")
          .update({
            status: opTicket.status === "waiting_customer" ? "in_progress" : opTicket.status === "resolved" ? "open" : opTicket.status,
            sla_paused_at: null,
            sla_paused_total_seconds: nextPausedTotal,
            sla_due_at: nextDue,
            updated_at: nowIso,
          })
          .eq("id", opTicket.id)
          .then(() => null, () => null);

        return { success: true };
      }

      const { data: storeTicket } = await db
        .from("store_support_tickets")
        .select("id, thread_id, resolution_notes")
        .eq("id", ticketId)
        .maybeSingle();

      if (storeTicket) {
        if (storeTicket.thread_id) {
          await db.from("chat_messages").insert({
            thread_id: storeTicket.thread_id,
            sender_id: identity?.id || null,
            is_staff_reply: false,
            message,
            payload: { is_internal: false, attachments: safeAttachments },
            created_at: nowIso,
          });
        } else {
          let meta: Record<string, any> = {};
          if (typeof storeTicket.resolution_notes === "string" && storeTicket.resolution_notes.startsWith("{")) {
            try { meta = JSON.parse(storeTicket.resolution_notes); } catch { meta = {}; }
          }
          const nextMsgs = [
            ...(Array.isArray(meta.messages) ? meta.messages : []),
            {
              id: `cmsg_${Date.now()}`,
              message,
              is_staff_reply: false,
              is_internal: false,
              attachments: safeAttachments,
              created_at: nowIso,
            },
          ];
          await db
            .from("store_support_tickets")
            .update({ resolution_notes: JSON.stringify({ ...meta, messages: nextMsgs }), updated_at: nowIso })
            .eq("id", storeTicket.id);
        }
        return { success: true };
      }
    }

    if (isUuid(ticketId)) {
      const { data: supTicket } = await db
        .from("support_tickets")
        .select("id, store_id, customer_id")
        .eq("id", ticketId)
        .maybeSingle();

      if (supTicket) {
        const { data: insertedMsg, error: supMsgErr } = await db
          .from("ticket_messages")
          .insert({
            ticket_id: supTicket.id,
            sender_id: identity?.id || supTicket.customer_id || null,
            content: message,
            is_internal_note: false,
            created_at: nowIso,
          })
          .select()
          .single();

        if (supMsgErr) {
          throw new Error("Erro ao registrar mensagem no chamado: " + supMsgErr.message);
        }

        await db
          .from("support_tickets")
          .update({ status: "open", updated_at: nowIso })
          .eq("id", supTicket.id)
          .then(() => null, () => null);

        return { message: insertedMsg, table: "support_tickets" };
      }
    }

    throw new Error("Chamado não encontrado para envio de mensagem.");
  });

export const submitUnifiedPublicTicketCsat = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ticketId: z.string().min(4),
      rating: z.number().int().min(1).max(5),
      comment: z.string().trim().max(600).optional(),
      problemResolved: z.boolean(),
    }),
  )
  .handler(async ({ data: { ticketId, rating, comment, problemResolved } }) => {
    const db = getServerClient();
    const nowIso = new Date().toISOString();
    const csat = { rating, comment: comment || "", problemResolved, submittedAt: nowIso };

    if (isUuid(ticketId)) {
      const { data: opTicket } = await db
        .from("operator_support_tickets")
        .select("id, status")
        .eq("id", ticketId)
        .maybeSingle();

      if (opTicket) {
        const nextStatus = problemResolved ? "resolved" : "open";
        await db
          .from("operator_support_tickets")
          .update({
            status: nextStatus,
            csat_score: rating,
            csat_comment: comment || null,
            csat_submitted_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", opTicket.id)
          .then(() => null, () => null);
        return { reopened: !problemResolved, csat };
      }

      const { data: supTicket } = await db
        .from("support_tickets")
        .select("id, status")
        .eq("id", ticketId)
        .maybeSingle();

      if (supTicket) {
        const nextStatus = problemResolved ? "resolved" : "open";
        await db
          .from("support_tickets")
          .update({
            status: nextStatus,
            updated_at: nowIso,
          })
          .eq("id", supTicket.id)
          .then(() => null, () => null);
        return { reopened: !problemResolved, csat };
      }

      const { data: storeTicket } = await db
        .from("store_support_tickets")
        .select("id, thread_id, resolution_notes")
        .eq("id", ticketId)
        .maybeSingle();

      if (storeTicket) {
        let meta: Record<string, any> = {};
        if (typeof storeTicket.resolution_notes === "string" && storeTicket.resolution_notes.startsWith("{")) {
          try { meta = JSON.parse(storeTicket.resolution_notes); } catch { meta = {}; }
        }
        const steps = Array.isArray(meta.steps) ? meta.steps : [];
        steps.push({
          id: `st-csat-${Date.now()}`,
          label: problemResolved
            ? `Resolução confirmada pelo cliente (${rating}/5)`
            : `Chamado reaberto pelo cliente (${rating}/5)`,
          status: "done",
          created_at: nowIso,
        });
        await db
          .from("store_support_tickets")
          .update({
            status: problemResolved ? "resolved" : "action_required",
            csat_score: rating,
            csat_comment: comment || null,
            csat_submitted_at: nowIso,
            resolution_notes: JSON.stringify({ ...meta, steps, csat }),
            updated_at: nowIso,
          })
          .eq("id", storeTicket.id)
          .then(() => null, () => null);
        return { reopened: !problemResolved, csat };
      }
    }

    throw new Error("Protocolo não encontrado para registro de avaliação.");
  });

// ---------------------------------------------------------------------------
// Canonical Aliases (F18)
// ---------------------------------------------------------------------------

export const listSupportTicketsFn = listSupportTickets;
export const getSupportTicketDetailsFn = getSupportTicketDetails;
export const createSupportTicketFn = createSupportTicket;
export const addSupportTicketMessageFn = addSupportTicketMessage;
export const updateSupportTicketStatusFn = updateSupportTicketStatus;
