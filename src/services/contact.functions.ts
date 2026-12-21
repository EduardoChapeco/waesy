import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/start-server-core";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity } from "@/lib/server-access";
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limiter";

const SubmitContactSchema = z.object({
 storeId: z.string().uuid().optional().nullable(),
 sourceTag: z.string().max(80).optional(),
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

 // 1. Quando vinculado a uma loja (App Próprio / Vitrine), ingere lead real no CRM da loja
 let ingestedLeadId: string | null = null;
 if (data.storeId) {
 const { ingestOmnichannelLead } = await import("./omnichannel-lead-ingestion");
 const ingested = await ingestOmnichannelLead(db, {
 storeId: data.storeId,
 source: data.sourceTag || "branded_app_contact",
 sourceDetail: data.subject?.trim() || "Contato direto no App",
 fullName: data.name.trim(),
 phone: data.phone?.trim() || null,
 email: data.email.trim().toLowerCase(),
 customFields: {
 subject: data.subject?.trim() || "Dúvida Geral / Atendimento",
 message: data.message.trim(),
 source_tag: data.sourceTag || "branded_app_contact",
 },
 });
 ingestedLeadId = ingested.leadId || null;
 }

 // 2. Gravar mensagem de contato de forma real e auditável no Supabase
 const { data: log, error } = await db.from("audit_logs").insert({
 user_id: identity.id || null,
 store_id: resolvedStoreId,
 action: "contact_form_submission",
 entity_type: data.sourceTag || "support_inquiry",
 payload_snapshot: {
 name: data.name.trim(),
 email: data.email.trim(),
 phone: data.phone?.trim() || null,
 subject: data.subject?.trim() || "Dúvida Geral / Atendimento",
 message: data.message.trim(),
 lead_id: ingestedLeadId,
 status: "unread",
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
 message: "Mensagem recebida com sucesso! Nossa equipe entrará em contato em breve.",
 };
 });
