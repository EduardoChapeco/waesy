import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/start-server-core";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limiter";

const SubmitContactSchema = z.object({
 storeId: z.string().uuid().optional().nullable(),
 sourceTag: z.string().max(80).optional(),
 intent: z.enum(["lead", "support"]).optional(),
 createSupportTicket: z.boolean().optional(),
 category: z
   .enum([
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
   ])
   .optional(),
 priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
 name: z.string().min(2, "Nome é obrigatório"),
 email: z.string().email("E-mail inválido"),
 phone: z.string().optional(),
 subject: z.string().optional(),
 message: z.string().min(5, "Mensagem deve conter no mínimo 5 caracteres"),
});

export const submitContactMessage = createServerFn({ method: "POST" })
 .validator(SubmitContactSchema)
 .handler(async ({ data }) => {
 const request = getRequest();
 const clientIp = extractClientIp(request);

 // Proteção Anti-Spam / Anti-Flood de E-mails
 enforceRateLimit(clientIp, "email_contact_form");

 const db = getServerClient();
 const identity = await getServerIdentity().catch(() => ({ id: null, store_id: null }));
 const resolvedStoreId = data.storeId || identity.store_id || null;
 const resolvedSubject = data.subject?.trim() || "Dúvida Geral / Atendimento";
 const sourceTag = data.sourceTag || "branded_app_contact";

 // 1. Quando vinculado a uma loja (App Próprio / Vitrine), ingere lead real no CRM da loja
 let ingestedLeadId: string | null = null;
 let ingestedCustomerId: string | null = null;
 if (data.storeId) {
 const { ingestOmnichannelLead } = await import("./omnichannel-lead-ingestion");
 const ingested = await ingestOmnichannelLead(db, {
 storeId: data.storeId,
 source: sourceTag,
 sourceDetail: resolvedSubject,
 fullName: data.name.trim(),
 phone: data.phone?.trim() || null,
 email: data.email.trim().toLowerCase(),
 customFields: {
 subject: resolvedSubject,
 message: data.message.trim(),
 source_tag: sourceTag,
 },
 });
 ingestedLeadId = ingested.leadId || null;
 ingestedCustomerId = (ingested as any).customerId || null;
 }

 // 2. Abertura canônica de chamado de suporte quando for intenção de atendimento/suporte
 let createdTicketId: string | null = null;
 let createdTicketCode: string | null = null;
 let trackingPath: string | null = null;
 const shouldCreateTicket =
   Boolean(data.storeId) &&
   (data.createSupportTicket === true ||
     data.intent === "support" ||
     (data.createSupportTicket !== false &&
       (sourceTag === "branded_app_contact" ||
         sourceTag === "store_contact_form" ||
         sourceTag === "support_inquiry")));

 if (shouldCreateTicket && data.storeId) {
   try {
     const { insertCanonicalSupportTicket } = await import("./support-tickets.functions");
     const ticket = await insertCanonicalSupportTicket(db, {
       store_id: data.storeId,
       created_by_profile_id: identity.id || null,
       author_name: data.name.trim(),
       subject: resolvedSubject,
       initial_message: data.message.trim(),
       category: data.category || "other",
       priority: data.priority || "normal",
       channel: sourceTag.startsWith("branded_app") ? "official_app" : "web_portal",
       customer_id: ingestedCustomerId,
       customer_name: data.name.trim(),
       customer_email: data.email.trim().toLowerCase(),
       customer_phone: data.phone?.trim() || null,
       is_staff_author: false,
       notify_assignee: true,
     });
     createdTicketId = ticket?.id || null;
     createdTicketCode = ticket?.ticket_code || null;
     trackingPath = ticket?.tracking_path || (createdTicketId ? `/chamado/${createdTicketId}` : null);
   } catch (ticketErr) {
     console.warn("[submitContactMessage] ticket creation warning:", ticketErr);
   }
 }

 // 3. Gravar mensagem de contato de forma real e auditável no Supabase
 const { data: log, error } = await db.from("audit_logs").insert({
 user_id: identity.id || null,
 store_id: resolvedStoreId,
 action: "contact_form_submission",
 entity_type: sourceTag,
 payload_snapshot: {
 name: data.name.trim(),
 email: data.email.trim(),
 phone: data.phone?.trim() || null,
 subject: resolvedSubject,
 message: data.message.trim(),
 lead_id: ingestedLeadId,
 ticket_id: createdTicketId,
 ticket_code: createdTicketCode,
 status: createdTicketId ? "converted" : "unread",
 submitted_at: new Date().toISOString(),
 },
 }).select().single();

 if (error) {
 console.error("[submitContactMessage] db error:", error);
 throw new Error("Não foi possível registrar seu contato. Tente novamente.");
 }

 return {
 success: true,
 inquiry_id: log?.id,
 lead_id: ingestedLeadId,
 ticket_id: createdTicketId,
 ticket_code: createdTicketCode,
 tracking_path: trackingPath,
 message: createdTicketCode
   ? `Solicitação registrada! Protocolo ${createdTicketCode}.`
   : "Mensagem recebida com sucesso! Nossa equipe entrará em contato em breve.",
 };
 });
