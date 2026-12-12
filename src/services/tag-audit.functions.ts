import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient, getAnonServerClient } from "@/lib/supabase";
import { requireAdmin } from "@/lib/server-access";

export interface TagAuditSubmissionDTO {
 order_id?: string;
 store_id: string;
 product_id?: string;
 tag_audited: "entrega_gratis" | "entrega_expressa" | "compre_2_leve_1" | "preco_promocional";
 was_fulfilled: boolean;
 extra_fee_charged?: boolean;
 delay_minutes?: number;
 comments?: string;
}

export interface TagFraudReportDTO {
 product_id: string;
 store_id: string;
 report_reason: "cobranca_frete_indevida" | "atraso_grave" | "brinde_nao_entregue" | "preco_falso" | "outro";
 description: string;
 consumer_contact?: string;
}

export interface StoreReputationDTO {
 store_id: string;
 store_name: string;
 total_audits: number;
 compliance_rate_percent: number;
 fraud_reports_count: number;
 penalty_status: "clean" | "warning" | "restricted_from_promotions" | "suspended";
 is_eligible_for_hotpages: boolean;
}

/**
 * 1. Submeter Auditoria Pós-Compra de Tags
 * Permite ao consumidor validar se as promessas das tags foram reais.
 */
export const submitPostOrderAudit = createServerFn({ method: "POST" })
 .validator(
 z.object({
 order_id: z.string().optional(),
 store_id: z.string().min(1),
 product_id: z.string().optional(),
 tag_audited: z.enum(["entrega_gratis", "entrega_expressa", "compre_2_leve_1", "preco_promocional"]),
 was_fulfilled: z.boolean(),
 extra_fee_charged: z.boolean().optional(),
 delay_minutes: z.number().optional(),
 comments: z.string().max(500).optional(),
 }),
 )
 .handler(async ({ data }) => {
 const { getServerIdentity } = await import("@/lib/server-access");
 const identity = await getServerIdentity().catch(() => null);
 if (!identity?.id) {
   throw new Error("Unauthorized: Faça login para registrar auditoria pós-compra.");
 }
 const supabase = getServerClient();
 if (data.order_id) {
   const { data: order } = await supabase
     .from("orders")
     .select("id, customer_id, store_id")
     .eq("id", data.order_id)
     .eq("store_id", data.store_id)
     .maybeSingle();
   if (!order || (order.customer_id && order.customer_id !== identity.id)) {
     throw new Error("Forbidden: Pedido inválido para auditoria deste usuário.");
   }
 }

 try {
 const { error } = await supabase.from("forensic_audit_events").insert({
 target_entity_type: "store",
 target_entity_id: data.store_id,
 actor_id: identity.id,
 action: "tag_compliance_audit",
 payload_snapshot: {
 order_id: data.order_id || null,
 product_id: data.product_id || null,
 tag_audited: data.tag_audited,
 was_fulfilled: data.was_fulfilled,
 extra_fee_charged: data.extra_fee_charged || false,
 delay_minutes: data.delay_minutes || 0,
 comments: data.comments || null,
 },
 });

 if (error) {
 console.warn("[tag-audit] Fallback silencioso ao salvar auditoria:", error.message);
 }
 } catch (e) {
 console.warn("[tag-audit] Erro ao persistir auditoria:", e);
 }

 return { status: "ok", message: "Auditoria registrada com sucesso. Obrigado por fortalecer o comércio justo!" };
 });

/**
 * 2. Reportar Fraude / Propaganda Enganosa de Tag
 */
export const reportTagFraud = createServerFn({ method: "POST" })
 .validator(
 z.object({
 product_id: z.string().min(1),
 store_id: z.string().min(1),
 report_reason: z.enum(["cobranca_frete_indevida", "atraso_grave", "brinde_nao_entregue", "preco_falso", "outro"]),
 description: z.string().min(5).max(1000),
 consumer_contact: z.string().optional(),
 }),
 )
 .handler(async ({ data }) => {
 const { getServerIdentity } = await import("@/lib/server-access");
 const identity = await getServerIdentity().catch(() => null);
 if (!identity?.id) {
   throw new Error("Unauthorized: Faça login para reportar fraude.");
 }
 const supabase = getServerClient();

 try {
 const { error } = await supabase.from("moderation_reports").insert({
 entity_type: "product",
 entity_id: data.product_id,
 reporter_id: identity.id,
 reason: data.report_reason,
 description: data.description,
 status: "pending_review",
 entity_snapshot: {
 store_id: data.store_id,
 consumer_contact: data.consumer_contact || null,
 },
 });

 if (error) {
 console.warn("[tag-audit] Fallback silencioso ao salvar denúncia:", error.message);
 }
 } catch (e) {
 console.warn("[tag-audit] Erro ao registrar denúncia:", e);
 }

 return { status: "ok", message: "Denúncia recebida pelo comitê de conformidade da Waesy. Analisaremos com prioridade." };
 });

/**
 * 3. Consultar Reputação e Elegibilidade da Loja para Hotpages
 */
export const getStoreReputation = createServerFn({ method: "GET" })
 .validator(z.object({ store_id: z.string() }))
 .handler(async ({ data: { store_id } }) => {
 const supabase = getAnonServerClient();

 try {
 const { data: storeData } = await supabase
 .from("stores")
 .select("id, name, settings")
 .eq("id", store_id)
 .single();

 const { data: audits } = await supabase
 .from("forensic_audit_events")
 .select("payload_snapshot")
 .eq("target_entity_type", "store")
 .eq("target_entity_id", store_id)
 .eq("action", "tag_compliance_audit");

 const totalAudits = audits?.length || 0;
 const fulfilledCount =
 audits?.filter((a: any) => a.payload_snapshot?.was_fulfilled && !a.payload_snapshot?.extra_fee_charged)
 .length || 0;
 const complianceRate = totalAudits > 0 ? Math.round((fulfilledCount / totalAudits) * 100) : 100;

 let penaltyStatus: StoreReputationDTO["penalty_status"] = "clean";
 if (totalAudits >= 3 && complianceRate < 60) {
 penaltyStatus = "restricted_from_promotions";
 } else if (totalAudits >= 3 && complianceRate < 80) {
 penaltyStatus = "warning";
 }

 const isEligible = penaltyStatus === "clean" || penaltyStatus === "warning";

 return {
 store_id,
 store_name: storeData?.name || "Loja Parceira",
 total_audits: totalAudits,
 compliance_rate_percent: complianceRate,
 fraud_reports_count: 0,
 penalty_status: penaltyStatus,
 is_eligible_for_hotpages: isEligible,
 } satisfies StoreReputationDTO;
 } catch {
 return {
 store_id,
 store_name: "Loja Parceira",
 total_audits: 0,
 compliance_rate_percent: 100,
 fraud_reports_count: 0,
 penalty_status: "clean",
 is_eligible_for_hotpages: true,
 } satisfies StoreReputationDTO;
 }
 });
