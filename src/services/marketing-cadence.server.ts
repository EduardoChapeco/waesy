/**
 * src/services/marketing-cadence.server.ts
 *
 * Motor Server-Side End-to-End de Nutricao, Cadencias Multietapa (D+0, D+1, D+3, D+7),
 * Recuperacao de Carrinho Abandonado, Alertas de Follow-Up Vencido e Retentativa Exponencial
 * de Conversoes Offline (Meta CAPI v22.0 + Google Data Manager API v1).
 */

import { getServerClient } from "@/lib/supabase";
import { parseSmartDelayMs } from "@/services/whatsapp-automation-runtime.server";
import { canonicalizeWhatsAppPhoneDigits, canonicalizeWhatsAppPhoneE164 } from "@/lib/whatsapp-canonical-phone";
import {
  dispatchGoogleDataManagerConversion,
  resolveMarketingCredentials,
} from "@/services/marketing-credentials.server";

export type CadenceTriggerType =
  | "lead_created"
  | "funnel_stage_changed"
  | "lead_won"
  | "lead_lost"
  | "quote_followup_24h"
  | "cart_abandoned";

export type CadenceStopReason =
  | "stopped_by_reply"
  | "stopped_by_conversion"
  | "stopped_by_opt_out"
  | "stopped_by_stage_change";

interface ExtractedCadenceStep {
  nodeId: string;
  title: string;
  delayMs: number;
  messageText: string;
  templateName: string | null;
  templateLanguage: string;
}

function extractOrderedActionSteps(nodes: unknown): ExtractedCadenceStep[] {
  if (!Array.isArray(nodes)) return [];
  const actions = nodes.filter((n: any) => n && n.type === "action");
  return actions.map((node: any, idx: number) => {
    const cfg = (node.config && typeof node.config === "object" ? node.config : {}) as Record<string, any>;
    let delayMs = 0;
    if (typeof cfg.delay_minutes === "number" && cfg.delay_minutes > 0) {
      delayMs = cfg.delay_minutes * 60_000;
    } else if (cfg.delay) {
      delayMs = parseSmartDelayMs(cfg.delay);
    } else if (idx > 0) {
      // Padrao progressivo D+1, D+3, D+7 quando multiplas acoes sao encadeadas sem delay explicito
      const defaultHours = idx === 1 ? 24 : idx === 2 ? 48 : 96;
      delayMs = defaultHours * 3_600_000;
    }
    return {
      nodeId: String(node.id || `step_${idx}`),
      title: String(node.title || `Passo ${idx + 1}`),
      delayMs,
      messageText: String(cfg.message || cfg.text || cfg.body || "").trim(),
      templateName: cfg.template_name ? String(cfg.template_name).trim() : null,
      templateLanguage: String(cfg.template_language || "pt_BR").trim(),
    };
  });
}

async function isContactOptedOut(
  db: any,
  storeId: string,
  phoneE164OrDigits: string | null | undefined,
  leadId?: string | null,
): Promise<boolean> {
  const digits = canonicalizeWhatsAppPhoneDigits(phoneE164OrDigits || "") || String(phoneE164OrDigits || "").replace(/\D/g, "");
  try {
    if (leadId) {
      const { data: leadRow } = await db
        .from("leads_crm")
        .select("whatsapp_opt_out")
        .eq("id", leadId)
        .eq("store_id", storeId)
        .maybeSingle();
      if (leadRow?.whatsapp_opt_out === true) return true;
    }
    if (digits.length >= 8) {
      const e164 = canonicalizeWhatsAppPhoneE164(digits) || `+${digits}`;
      const { data: optOutRow } = await db
        .from("whatsapp_opt_outs")
        .select("id")
        .eq("store_id", storeId)
        .in("phone", [digits, e164])
        .limit(1)
        .maybeSingle();
      if (optOutRow?.id) return true;

      const { data: identRow } = await db
        .from("whatsapp_contact_identities")
        .select("consent_status")
        .eq("store_id", storeId)
        .eq("phone_e164", e164)
        .limit(1)
        .maybeSingle();
      if (identRow?.consent_status === "opted_out") return true;
    }
  } catch {
    // Mocks enxutos sem tabelas auxiliares
  }
  return false;
}

function renderCadenceVariables(
  rawText: string,
  vars: {
    customerName: string;
    storeName: string;
    recoveryUrl?: string | null;
    stageTitle?: string | null;
    destination?: string | null;
    packageTitle?: string | null;
    travelStart?: string | null;
    travelEnd?: string | null;
    priceFormatted?: string | null;
    packageUrl?: string | null;
    proposalUrl?: string | null;
  },
): string {
  return rawText
    .replace(/\{\{\s*(nome_cliente|nome|cliente)\s*\}\}/gi, vars.customerName || "Cliente")
    .replace(/\{\{\s*(loja|empresa)\s*\}\}/gi, vars.storeName || "Nossa Equipe")
    .replace(/\{\{\s*(link_recuperacao|recovery_url|checkout_url)\s*\}\}/gi, vars.recoveryUrl || "")
    .replace(/\{\{\s*(etapa|estagio|stage)\s*\}\}/gi, vars.stageTitle || "")
    .replace(/\{\{\s*(destino|destination)\s*\}\}/gi, vars.destination || "seu destino")
    .replace(/\{\{\s*(pacote|roteiro|titulo)\s*\}\}/gi, vars.packageTitle || vars.destination || "seu roteiro")
    .replace(/\{\{\s*(data_embarque|data_ida|departure_date)\s*\}\}/gi, vars.travelStart || "a combinar")
    .replace(/\{\{\s*(data_retorno|data_volta|return_date)\s*\}\}/gi, vars.travelEnd || "a combinar")
    .replace(/\{\{\s*(valor|preco|orcamento)\s*\}\}/gi, vars.priceFormatted || "sob consulta")
    .replace(/\{\{\s*(link_pacote|package_url)\s*\}\}/gi, vars.packageUrl || "")
    .replace(/\{\{\s*(link_proposta|link|proposal_url)\s*\}\}/gi, vars.proposalUrl || vars.packageUrl || "");
}

/**
 * Inscreve automaticamente um Lead ou Comprador nas cadencias ativas de `store_workflows`
 * compativeis com o gatilho (`lead_created`, `funnel_stage_changed`, `cart_abandoned`, etc.).
 */
export async function enrollLeadInMatchingWorkflows(
  dbInput: any,
  input: {
    storeId: string;
    triggerType: CadenceTriggerType;
    specificWorkflowId?: string | null;
    leadId?: string | null;
    customerId?: string | null;
    abandonedCartId?: string | null;
    recipientPhone?: string | null;
    recipientEmail?: string | null;
    recipientName?: string | null;
    context?: Record<string, any>;
  },
): Promise<{ enrolledCount: number; enrollmentIds: string[] }> {
  const db = dbInput || getServerClient();
  const cleanPhoneE164 = input.recipientPhone ? canonicalizeWhatsAppPhoneE164(input.recipientPhone) : null;
  const cleanDigits = input.recipientPhone
    ? canonicalizeWhatsAppPhoneDigits(input.recipientPhone) || input.recipientPhone.replace(/\D/g, "")
    : "";

  if (!cleanPhoneE164 && cleanDigits.length < 10) {
    return { enrolledCount: 0, enrollmentIds: [] };
  }

  const optedOut = await isContactOptedOut(db, input.storeId, cleanPhoneE164 || cleanDigits, input.leadId);
  if (optedOut) {
    return { enrolledCount: 0, enrollmentIds: [] };
  }

  let workflows: any[] = [];
  try {
    const { data } = await db
      .from("store_workflows")
      .select("id, title, trigger_type, status, nodes, entry_conditions, channel_instance_id")
      .eq("store_id", input.storeId)
      .eq("channel", "whatsapp")
      .eq("status", "active");
    workflows = Array.isArray(data) ? data : [];
  } catch {
    return { enrolledCount: 0, enrollmentIds: [] };
  }

const TRIGGER_EVENT_ALIASES: Record<string, CadenceTriggerType> = {
  lead_created: "lead_created",
  new_lead: "lead_created",
  funnel_stage_changed: "funnel_stage_changed",
  crm_stage_change: "funnel_stage_changed",
  lead_won: "lead_won",
  lead_lost: "lead_lost",
  quote_followup_24h: "quote_followup_24h",
  cart_abandoned: "cart_abandoned",
};

function resolveWorkflowTriggerEvent(wf: any): string {
  const entryCond = (wf.entry_conditions && typeof wf.entry_conditions === "object" ? wf.entry_conditions : {}) as Record<string, any>;
  const nodeTrigger = Array.isArray(wf.nodes)
    ? wf.nodes.find((n: any) => n && n.type === "trigger")?.config?.event
    : null;
  const raw = String(entryCond.trigger_event || nodeTrigger || wf.trigger_type || "").trim();
  return TRIGGER_EVENT_ALIASES[raw] || raw;
}

  const matchingFlows = workflows.filter((wf) => {
    if (input.specificWorkflowId && wf.id === input.specificWorkflowId) return true;
    const entryCond = (wf.entry_conditions && typeof wf.entry_conditions === "object" ? wf.entry_conditions : {}) as Record<string, any>;
    const declaredTrigger = resolveWorkflowTriggerEvent(wf);
    if (declaredTrigger !== input.triggerType) return false;
    if (input.triggerType === "funnel_stage_changed" && entryCond.stage_key) {
      return String(entryCond.stage_key) === String(input.context?.stage_key || "");
    }
    return true;
  });

  if (matchingFlows.length === 0) {
    return { enrolledCount: 0, enrollmentIds: [] };
  }

  const enrollmentIds: string[] = [];
  const nowMs = Date.now();

  for (const wf of matchingFlows) {
    const steps = extractOrderedActionSteps(wf.nodes);
    if (steps.length === 0) continue;

    // Evita re-inscrever o mesmo lead/carrinho no mesmo workflow enquanto ativo
    try {
      let dupQuery = db
        .from("crm_cadence_enrollments")
        .select("id")
        .eq("store_id", input.storeId)
        .eq("workflow_id", wf.id)
        .eq("status", "active");
      if (input.leadId) dupQuery = dupQuery.eq("lead_id", input.leadId);
      else if (input.abandonedCartId) dupQuery = dupQuery.eq("abandoned_cart_id", input.abandonedCartId);
      else dupQuery = dupQuery.eq("recipient_phone", cleanPhoneE164 || `+${cleanDigits}`);

      const { data: existingActive } = await dupQuery.limit(1).maybeSingle();
      if (existingActive?.id) continue;
    } catch (err) { console.warn("[marketing-cadence.server] non-blocking operation failed:", err); }

    const firstDelayMs = Math.max(0, steps[0].delayMs);
    const nextStepAtIso = new Date(nowMs + firstDelayMs).toISOString();

    try {
      const { data: inserted } = await db
        .from("crm_cadence_enrollments")
        .insert({
          store_id: input.storeId,
          lead_id: input.leadId || null,
          customer_id: input.customerId || null,
          abandoned_cart_id: input.abandonedCartId || null,
          workflow_id: wf.id,
          trigger_type: input.triggerType,
          recipient_phone: cleanPhoneE164 || `+${cleanDigits}`,
          recipient_email: input.recipientEmail || null,
          recipient_name: input.recipientName || null,
          current_step_index: 0,
          total_steps: steps.length,
          status: "active",
          next_step_at: nextStepAtIso,
          context_snapshot: {
            ...(input.context || {}),
            recipient_name: input.recipientName || null,
          },
        })
        .select("id")
        .maybeSingle();

      if (inserted?.id) {
        enrollmentIds.push(inserted.id);
        if (firstDelayMs <= 5_000) {
          await executeSingleCadenceStep(db, inserted.id).catch(() => null);
        }
      }
    } catch {
      // Tabela crm_cadence_enrollments ausente em mocks unitarios leves
    }
  }

  return { enrolledCount: enrollmentIds.length, enrollmentIds };
}

/**
 * Interrompe imediatamente todas as cadencias ativas de um Lead ou Telefone
 * quando o cliente responde no WhatsApp, converte ou solicita opt-out.
 */
export async function stopActiveCadencesForContact(
  dbInput: any,
  input: {
    storeId: string;
    leadId?: string | null;
    phone?: string | null;
    reason: CadenceStopReason;
  },
): Promise<{ stoppedCount: number }> {
  const db = dbInput || getServerClient();
  const nowIso = new Date().toISOString();
  let stoppedCount = 0;

  try {
    if (input.leadId) {
      const { data } = await db
        .from("crm_cadence_enrollments")
        .update({
          status: input.reason,
          stopped_reason: input.reason,
          updated_at: nowIso,
        })
        .eq("store_id", input.storeId)
        .eq("lead_id", input.leadId)
        .eq("status", "active")
        .select("id");
      if (Array.isArray(data)) stoppedCount += data.length;
    }

    if (input.phone) {
      const e164 = canonicalizeWhatsAppPhoneE164(input.phone);
      const digits = canonicalizeWhatsAppPhoneDigits(input.phone) || input.phone.replace(/\D/g, "");
      const candidates = Array.from(new Set([e164, digits ? `+${digits}` : null, digits || null].filter(Boolean))) as string[];
      if (candidates.length > 0) {
        const { data } = await db
          .from("crm_cadence_enrollments")
          .update({
            status: input.reason,
            stopped_reason: input.reason,
            updated_at: nowIso,
          })
          .eq("store_id", input.storeId)
          .in("recipient_phone", candidates)
          .eq("status", "active")
          .select("id");
        if (Array.isArray(data)) stoppedCount += data.length;
      }
    }
  } catch (err) { console.warn("[marketing-cadence.server] non-blocking operation failed:", err); }

  return { stoppedCount };
}

async function executeSingleCadenceStep(db: any, enrollmentId: string): Promise<boolean> {
  const { data: enrollment } = await db
    .from("crm_cadence_enrollments")
    .select("*")
    .eq("id", enrollmentId)
    .eq("status", "active")
    .maybeSingle();

  if (!enrollment) return false;

  const optedOut = await isContactOptedOut(
    db,
    enrollment.store_id,
    enrollment.recipient_phone,
    enrollment.lead_id,
  );
  const nowIso = new Date().toISOString();

  if (optedOut) {
    await db
      .from("crm_cadence_enrollments")
      .update({
        status: "stopped_by_opt_out",
        stopped_reason: "stopped_by_opt_out",
        updated_at: nowIso,
      })
      .eq("id", enrollment.id);
    return false;
  }

  const [{ data: wf }, { data: storeRow }] = await Promise.all([
    db
      .from("store_workflows")
      .select("id, title, status, nodes, channel_instance_id")
      .eq("id", enrollment.workflow_id)
      .eq("store_id", enrollment.store_id)
      .maybeSingle(),
    db.from("stores").select("id, name").eq("id", enrollment.store_id).maybeSingle(),
  ]);

  if (!wf || wf.status !== "active") {
    await db
      .from("crm_cadence_enrollments")
      .update({ status: "failed", stopped_reason: "workflow_inactive", updated_at: nowIso })
      .eq("id", enrollment.id);
    return false;
  }

  const steps = extractOrderedActionSteps(wf.nodes);
  const stepIdx = Number(enrollment.current_step_index || 0);
  const step = steps[stepIdx];
  if (!step) {
    await db
      .from("crm_cadence_enrollments")
      .update({ status: "completed", updated_at: nowIso })
      .eq("id", enrollment.id);
    return false;
  }

  // Resolver instancia ativa de WhatsApp da loja
  let instance: any = null;
  if (wf.channel_instance_id) {
    const { data } = await db
      .from("whatsapp_channel_instances")
      .select("id, provider, status")
      .eq("id", wf.channel_instance_id)
      .eq("store_id", enrollment.store_id)
      .maybeSingle();
    instance = data;
  }
  if (!instance) {
    const { data } = await db
      .from("whatsapp_channel_instances")
      .select("id, provider, status")
      .eq("store_id", enrollment.store_id)
      .in("status", ["connected", "open", "active"])
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    instance = data;
  }

  if (!instance || !enrollment.recipient_phone) {
    return false;
  }

  const ctx = (enrollment.context_snapshot && typeof enrollment.context_snapshot === "object"
    ? enrollment.context_snapshot
    : {}) as Record<string, any>;

  let customerName = String(ctx.recipient_name || "").trim();
  if (!customerName && enrollment.lead_id) {
    const { data: lRow } = await db
      .from("leads_crm")
      .select("full_name")
      .eq("id", enrollment.lead_id)
      .maybeSingle();
    if (lRow?.full_name) customerName = String(lRow.full_name).trim();
  }

  const storeName = String(storeRow?.name || "Atendimento").trim();
  const renderedBody = renderCadenceVariables(step.messageText || `Olá {{nome_cliente}}, tudo bem? Aqui é da {{loja}}.`, {
    customerName: customerName || "Cliente",
    storeName,
    recoveryUrl: ctx.recovery_url || null,
    stageTitle: ctx.stage_title || null,
    destination: ctx.destination || null,
    packageTitle: ctx.source_listing_title || ctx.package_title || null,
    travelStart: ctx.travel_start || null,
    travelEnd: ctx.travel_end || null,
    priceFormatted: ctx.price_formatted || null,
    packageUrl: ctx.package_url || null,
    proposalUrl: ctx.proposal_url || null,
  });

  const isMetaTemplate = Boolean(step.templateName && instance.provider === "meta_cloud_api");
  const outboxPayload = isMetaTemplate
    ? {
        template: {
          name: step.templateName,
          language: { code: step.templateLanguage || "pt_BR" },
          components: [],
        },
        cadence_enrollment_id: enrollment.id,
        workflow_id: wf.id,
        opt_out_keyword: "SAIR",
      }
    : {
        text: renderedBody,
        cadence_enrollment_id: enrollment.id,
        workflow_id: wf.id,
        simulate_presence: true,
        typing_delay_ms: 1500,
        opt_out_keyword: "SAIR",
      };

  const idempotencyKey = `cadence:${enrollment.id}:step:${stepIdx}`;
  await db
    .from("whatsapp_outbox")
    .upsert(
      {
        store_id: enrollment.store_id,
        channel_instance_id: instance.id,
        provider: instance.provider,
        idempotency_key: idempotencyKey,
        recipient_phone: enrollment.recipient_phone,
        message_type: isMetaTemplate ? "template" : "text",
        payload: outboxPayload,
        next_attempt_at: nowIso,
        status: "pending",
      },
      { onConflict: "store_id,idempotency_key", ignoreDuplicates: true },
    );

  const nextIdx = stepIdx + 1;
  const hasMoreSteps = nextIdx < steps.length;
  const nextDelayMs = hasMoreSteps ? Math.max(60_000, steps[nextIdx].delayMs) : 0;

  await db
    .from("crm_cadence_enrollments")
    .update({
      current_step_index: nextIdx,
      total_steps: steps.length,
      status: hasMoreSteps ? "active" : "completed",
      last_step_at: nowIso,
      next_step_at: hasMoreSteps ? new Date(Date.now() + nextDelayMs).toISOString() : nowIso,
      updated_at: nowIso,
    })
    .eq("id", enrollment.id);

  if (enrollment.lead_id) {
    await db
      .from("leads_crm")
      .update({ last_cadence_touch_at: nowIso, last_contacted_at: nowIso, updated_at: nowIso })
      .eq("id", enrollment.lead_id)
      .eq("store_id", enrollment.store_id)
      .then(() => null, () => null);
  }

  if (enrollment.abandoned_cart_id) {
    const { data: cartLog } = await db
      .from("abandoned_carts_log")
      .select("reminder_count, status")
      .eq("id", enrollment.abandoned_cart_id)
      .maybeSingle();
    if (cartLog && cartLog.status === "pending") {
      await db
        .from("abandoned_carts_log")
        .update({
          status: "contacted",
          reminder_count: Number(cartLog.reminder_count || 0) + 1,
          last_reminded_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", enrollment.abandoned_cart_id)
        .then(() => null, () => null);
    }
  }

  return true;
}

/**
 * Executa o ciclo completo de:
 * 1. Passos vencidos de cadencias de nutricao (`crm_cadence_enrollments`)
 * 2. Varredura de carrinhos abandonados > 30min (`abandoned_carts_log`)
 * 3. Alertas ativos de `follow_up_at` vencido para consultores (`leads_crm` -> `notifications`)
 * 4. Retentativa com backoff exponencial da `marketing_conversion_outbox` (Meta CAPI + Google Data Manager)
 */
export async function processDueCadencesAndFollowUpsAndOutbox(
  dbInput?: any,
  options?: { storeId?: string | null; batchLimit?: number },
): Promise<{
  cadenceStepsQueued: number;
  abandonedCartsEnrolled: number;
  followUpAlertsSent: number;
  outboxRetried: number;
  outboxDelivered: number;
}> {
  const db = dbInput || getServerClient();
  const limit = Math.max(1, Math.min(100, options?.batchLimit || 25));
  const nowIso = new Date().toISOString();

  let cadenceStepsQueued = 0;
  let abandonedCartsEnrolled = 0;
  let followUpAlertsSent = 0;
  let outboxRetried = 0;
  let outboxDelivered = 0;

  // 1. Processar passos vencidos de cadencias
  try {
    let dueQuery = db
      .from("crm_cadence_enrollments")
      .select("id")
      .eq("status", "active")
      .lte("next_step_at", nowIso)
      .order("next_step_at", { ascending: true })
      .limit(limit);
    if (options?.storeId) dueQuery = dueQuery.eq("store_id", options.storeId);

    const { data: dueEnrollments } = await dueQuery;
    for (const row of dueEnrollments || []) {
      const ok = await executeSingleCadenceStep(db, row.id).catch(() => false);
      if (ok) cadenceStepsQueued++;
    }
    if (cadenceStepsQueued > 0) {
      import("./whatsapp-outbox.worker")
        .then((m) => m.runWhatsAppOutboxWorker({ batchSize: Math.min(10, cadenceStepsQueued) }))
        .catch(() => null);
    }
  } catch (err) { console.warn("[marketing-cadence.server] non-blocking operation failed:", err); }

  // 2. Varredura de carrinhos abandonados pendentes ha mais de 30 minutos
  try {
    const thirtyMinAgoIso = new Date(Date.now() - 30 * 60_000).toISOString();
    let cartQuery = db
      .from("abandoned_carts_log")
      .select("id, store_id, customer_id, guest_name, guest_email, guest_phone, total_cents, recovery_url")
      .eq("status", "pending")
      .lte("updated_at", thirtyMinAgoIso)
      .limit(limit);
    if (options?.storeId) cartQuery = cartQuery.eq("store_id", options.storeId);

    const { data: staleCarts } = await cartQuery;
    for (const c of staleCarts || []) {
      if (!c.guest_phone) continue;
      const res = await enrollLeadInMatchingWorkflows(db, {
        storeId: c.store_id,
        triggerType: "cart_abandoned",
        abandonedCartId: c.id,
        customerId: c.customer_id || null,
        recipientPhone: c.guest_phone,
        recipientEmail: c.guest_email || null,
        recipientName: c.guest_name || "Cliente",
        context: {
          total_cents: c.total_cents,
          recovery_url: c.recovery_url || `/checkout?store=${c.store_id}`,
        },
      });
      if (res.enrolledCount > 0) abandonedCartsEnrolled++;
    }
  } catch (err) { console.warn("[marketing-cadence.server] non-blocking operation failed:", err); }

  // 3. Alertas ativos de Follow-Up vencido no CRM
  try {
    let followQuery = db
      .from("leads_crm")
      .select("id, store_id, full_name, phone, assigned_to, follow_up_at, status")
      .is("closed_at", null)
      .is("follow_up_notified_at", null)
      .not("follow_up_at", "is", null)
      .lte("follow_up_at", nowIso)
      .limit(limit);
    if (options?.storeId) followQuery = followQuery.eq("store_id", options.storeId);

    const { data: dueLeads } = await followQuery;
    for (const lead of dueLeads || []) {
      const st = String(lead.status || "").toLowerCase();
      if (["won", "lost", "converted"].includes(st)) continue;

      if (lead.assigned_to) {
        await db
          .from("notifications")
          .insert({
            user_id: lead.assigned_to,
            store_id: lead.store_id,
            type: "crm_followup",
            title: "Follow-up comercial vencido",
            message: `Retornar contato com ${lead.full_name || "Lead"} (${lead.phone || "CRM"}).`,
            link_url: "/workspace/crm",
          })
          .then(() => null, () => null);
      } else {
        try {
          const { notifyStoreStaff } = await import("@/lib/notifications/store-staff-notify");
          await notifyStoreStaff({
            db,
            storeId: lead.store_id,
            type: "interaction",
            title: "Follow-up comercial pendente",
            message: `Lead ${lead.full_name || "sem nome"} aguarda retorno agendado no Kanban.`,
            linkUrl: "/workspace/crm",
          });
        } catch (err) { console.warn("[marketing-cadence.server] non-blocking operation failed:", err); }
      }

      await db
        .from("leads_crm")
        .update({ follow_up_notified_at: nowIso })
        .eq("id", lead.id)
        .eq("store_id", lead.store_id)
        .then(() => null, () => null);

      await db
        .from("lead_activities")
        .insert({
          lead_id: lead.id,
          store_id: lead.store_id,
          type: "followup_alert",
          content: "Alerta automático de follow-up vencido disparado para o consultor responsável.",
        })
        .then(() => null, () => null);

      followUpAlertsSent++;
    }
  } catch (err) { console.warn("[marketing-cadence.server] non-blocking operation failed:", err); }

  // 4. Retentativa com Backoff Exponencial da Outbox de Conversoes (Meta CAPI + Google Data Manager)
  try {
    let outboxQuery = db
      .from("marketing_conversion_outbox")
      .select("*")
      .in("status", ["pending", "failed"])
      .lte("next_attempt_at", nowIso)
      .order("next_attempt_at", { ascending: true })
      .limit(limit);
    if (options?.storeId) outboxQuery = outboxQuery.eq("store_id", options.storeId);

    const { data: dueOutbox } = await outboxQuery;
    for (const entry of dueOutbox || []) {
      const attempts = Number(entry.attempts || 0);
      const maxAttempts = Number(entry.max_attempts || 5);
      if (attempts >= maxAttempts) {
        await db
          .from("marketing_conversion_outbox")
          .update({ status: "dead_letter", updated_at: nowIso })
          .eq("id", entry.id);
        continue;
      }

      outboxRetried++;
      let delivered = false;
      let errText: string | null = null;
      let responseData: Record<string, any> = {};

      try {
        const creds = await resolveMarketingCredentials(db, entry.store_id);
        const payloadObj = (entry.payload && typeof entry.payload === "object" ? entry.payload : {}) as Record<string, any>;

        if (entry.target_channel === "meta_capi") {
          const pixelId = String(payloadObj.pixel_id || creds.meta.pixelId || "").trim();
          const token = creds.meta.capiAccessToken;
          let bodyObj = payloadObj.body || (payloadObj.data ? payloadObj : null);
          if (!bodyObj?.data) {
            const { createHash } = await import("node:crypto");
            const sha256 = (val: string) => createHash("sha256").update(val.trim().toLowerCase()).digest("hex");
            const userData: Record<string, any> = {};
            if (typeof payloadObj.email === "string" && payloadObj.email.trim()) {
              userData.em = [sha256(payloadObj.email)];
            }
            if (typeof payloadObj.phone === "string" && payloadObj.phone.trim()) {
              const e164 = canonicalizeWhatsAppPhoneE164(payloadObj.phone);
              if (e164) userData.ph = [sha256(e164)];
            }
            if (entry.lead_id) {
              userData.external_id = [sha256(String(entry.lead_id))];
            }
            const rawMetaLead = String(payloadObj.metaLeadgenId || payloadObj.meta_leadgen_id || "").replace(/\D/g, "");
            if (rawMetaLead.length >= 10) {
              const safeNum = Number(rawMetaLead);
              userData.lead_id = Number.isSafeInteger(safeNum) ? safeNum : rawMetaLead;
            }
            if (payloadObj.fbp) userData.fbp = payloadObj.fbp;
            if (payloadObj.fbc) userData.fbc = payloadObj.fbc;
            bodyObj = {
              data: [
                {
                  event_name: entry.event_name || "Lead",
                  event_time: Math.floor(Date.now() / 1000),
                  action_source: entry.action_source || "system_generated",
                  event_id: entry.event_id,
                  user_data: userData,
                  custom_data: {
                    currency: "BRL",
                    value: Number(payloadObj.value || 0),
                    ...(payloadObj.stage ? { crm_stage: payloadObj.stage } : {}),
                    lead_event_source: "Waesy CRM",
                  },
                },
              ],
            };
          }
          if (pixelId && token && bodyObj?.data) {
            const res = await fetch(
              `https://graph.facebook.com/v22.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(token)}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(bodyObj),
                signal: AbortSignal.timeout(6000),
              },
            );
            responseData = (await res.json().catch(() => ({}))) as Record<string, any>;
            delivered = res.ok;
            if (!delivered) errText = String(responseData?.error?.message || `HTTP ${res.status}`);
          } else {
            errText = "missing_meta_pixel_or_token";
          }
        } else if (entry.target_channel === "google_data_manager") {
          const dmRes = await dispatchGoogleDataManagerConversion({
            db,
            storeId: entry.store_id,
            eventId: entry.event_id,
            conversionValue: Number(payloadObj.conversionValue || payloadObj.value || 0),
            currency: String(payloadObj.currency || "BRL"),
            gclid: payloadObj.gclid || null,
            gbraid: payloadObj.gbraid || null,
            wbraid: payloadObj.wbraid || null,
            email: payloadObj.email || null,
            phone: payloadObj.phone || null,
            consentGranted: payloadObj.consentGranted !== false,
          });
          delivered = dmRes.sent;
          responseData = dmRes as unknown as Record<string, any>;
          if (!delivered) errText = dmRes.details || dmRes.status;
        }
      } catch (err: any) {
        errText = err?.message || "retry_network_error";
      }

      const nextAttempts = attempts + 1;
      if (delivered) {
        outboxDelivered++;
        await db
          .from("marketing_conversion_outbox")
          .update({
            status: "delivered",
            attempts: nextAttempts,
            delivered_at: nowIso,
            last_error: null,
            response_data: responseData,
            updated_at: nowIso,
          })
          .eq("id", entry.id);
      } else {
        const backoffSec = Math.min(3600, 60 * Math.pow(2, nextAttempts));
        await db
          .from("marketing_conversion_outbox")
          .update({
            status: nextAttempts >= maxAttempts ? "dead_letter" : "failed",
            attempts: nextAttempts,
            next_attempt_at: new Date(Date.now() + backoffSec * 1000).toISOString(),
            last_error: errText,
            response_data: responseData,
            updated_at: nowIso,
          })
          .eq("id", entry.id);
      }
    }
  } catch (err) { console.warn("[marketing-cadence.server] non-blocking operation failed:", err); }

  return {
    cadenceStepsQueued,
    abandonedCartsEnrolled,
    followUpAlertsSent,
    outboxRetried,
    outboxDelivered,
  };
}
