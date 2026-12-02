/**
 * chat-operations.functions.ts — BFF Server Functions para Operações Avançadas de Atendimento
 * Quick Answers (Macros), Tags/Kanban de Tickets e Agendamento de Mensagens WhatsApp
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient, SupabaseUnconfiguredError } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";

// ============================================================
// Schemas
// ============================================================

export const listQuickAnswersSchema = z.object({
  category: z.string().optional(),
  search: z.string().optional(),
  store_id: z.string().optional(),
  storeId: z.string().optional(),
});

export const createQuickAnswerSchema = z.object({
  id: z.string().uuid().optional(),
  store_id: z.string().optional(),
  storeId: z.string().optional(),
  shortcut: z.string().min(1).max(50),
  title: z.string().min(1).max(100),
  message: z.string().min(1).max(2000),
  category: z.string().default("geral"),
  media_url: z.string().url().optional().nullable(),
  header_type: z.enum(["none", "text", "image", "video", "document"]).optional(),
  header_value: z.string().max(500).optional().nullable(),
  footer_text: z.string().max(120).optional().nullable(),
  buttons_json: z
    .array(
      z.object({
        type: z.enum(["quick_reply", "url", "phone", "pix_copy"]),
        label: z.string().min(1).max(60),
        value: z.string().max(300).optional(),
      }),
    )
    .max(3)
    .optional(),
  sample_values_json: z.record(z.string(), z.string().max(240)).optional(),
  meta_sync_status: z.enum(["local", "draft", "pending", "approved", "rejected"]).optional(),
  submit_to_meta: z.boolean().optional(),
  niche_id: z.string().max(60).optional().nullable(),
});

export interface TemplateVariableContext {
  customerName?: string | null;
  customerPhone?: string | null;
  storeName?: string | null;
  orderNumber?: string | null;
  paymentLink?: string | null;
}

export function interpolateTemplateVariables(
  rawText: string,
  ctx: TemplateVariableContext = {},
): string {
  const customerName = ctx.customerName?.trim() || "Cliente";
  const customerPhone = ctx.customerPhone?.trim() || "";
  const storeName = ctx.storeName?.trim() || "Nossa Loja";
  const orderNumber = ctx.orderNumber?.trim() || "#PEDIDO";
  const paymentLink = ctx.paymentLink?.trim() || "https://waesy.app/checkout";

  return rawText
    .replace(/\{\{\s*nome_cliente\s*\}\}/gi, customerName)
    .replace(/\{\{\s*nome\s*\}\}/gi, customerName)
    .replace(/\{\{\s*telefone\s*\}\}/gi, customerPhone)
    .replace(/\{\{\s*loja\s*\}\}/gi, storeName)
    .replace(/\{\{\s*numero_pedido\s*\}\}/gi, orderNumber)
    .replace(/\{\{\s*link_pagamento\s*\}\}/gi, paymentLink);
}

export const deleteQuickAnswerSchema = z.object({
  id: z.string().uuid(),
  store_id: z.string().optional(),
  storeId: z.string().optional(),
});

export const listTagsSchema = z.object({
  is_kanban_column: z.boolean().optional(),
  store_id: z.string().optional(),
  storeId: z.string().optional(),
});

export const createTagSchema = z.object({
  store_id: z.string().optional(),
  storeId: z.string().optional(),
  name: z.string().min(1).max(50),
  color_hex: z.string().min(2).default("primary"),
  is_kanban_column: z.boolean().default(false),
  kanban_order: z.number().int().default(0),
});

export const assignTagSchema = z.object({
  threadId: z.string().uuid(),
  tagId: z.string().uuid(),
  store_id: z.string().optional(),
  storeId: z.string().optional(),
});

export const removeTagSchema = z.object({
  threadId: z.string().uuid(),
  tagId: z.string().uuid(),
  store_id: z.string().optional(),
  storeId: z.string().optional(),
});

export const scheduleMessageSchema = z.object({
  threadId: z.string().uuid().optional().nullable(),
  store_id: z.string().optional(),
  storeId: z.string().optional(),
  recipientPhone: z.string().min(8),
  messageText: z.string().min(1).max(2000),
  scheduledFor: z.string().datetime(),
});

export const cancelScheduledMessageSchema = z.object({
  id: z.string().uuid(),
  store_id: z.string().optional(),
  storeId: z.string().optional(),
});

// ============================================================
// 1. Respostas Rápidas / Macros
// ============================================================

export interface StoreQuickAnswerDTO {
  id: string;
  store_id: string;
  shortcut: string;
  title: string;
  message: string;
  category: string;
  media_url: string | null;
  header_type?: "none" | "text" | "image" | "video" | "document" | null;
  header_value?: string | null;
  footer_text?: string | null;
  buttons_json?: Array<{ type: "quick_reply" | "url" | "phone" | "pix_copy"; label: string; value?: string }> | null;
  sample_values_json?: Record<string, string> | null;
  meta_sync_status?: "local" | "draft" | "pending" | "approved" | "rejected" | null;
  meta_template_id?: string | null;
  meta_template_name?: string | null;
  meta_language?: string | null;
  meta_rejection_reason?: string | null;
  niche_id?: string | null;
  created_at: string;
  updated_at: string;
}

export const listStoreQuickAnswers = createServerFn({ method: "GET" })
  .validator(listQuickAnswersSchema.optional())
  .handler(async ({ data }): Promise<StoreQuickAnswerDTO[]> => {
    try {
      const category = data?.category;
      const search = data?.search;
      const identity = await getServerIdentity();
      const targetStoreId = data?.store_id || data?.storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) return [];
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      const extendedSelect =
        "id, store_id, shortcut, title, message, category, media_url, header_type, header_value, footer_text, buttons_json, sample_values_json, meta_sync_status, meta_template_id, meta_template_name, meta_language, meta_rejection_reason, niche_id, created_at, updated_at";
      const coreSelect = "id, store_id, shortcut, title, message, category, media_url, created_at, updated_at";

      const buildQuery = (cols: string) => {
        let q = (db as any)
          .from("store_quick_answers")
          .select(cols)
          .eq("store_id", targetStoreId)
          .order("shortcut", { ascending: true });
        if (category && category !== "all") q = q.eq("category", category);
        if (search && search.trim()) {
          const term = `%${search.trim().toLowerCase()}%`;
          q = q.or(`shortcut.ilike.${term},title.ilike.${term},message.ilike.${term}`);
        }
        return q;
      };

      let { data: items, error } = await buildQuery(extendedSelect);
      if (error && /column .* does not exist|schema cache/i.test(error.message || "")) {
        const fallback = await buildQuery(coreSelect);
        items = fallback.data;
        error = fallback.error;
      }
      if (error) throw error;
      return items || [];
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.warn("[chat-operations] listStoreQuickAnswers error:", e?.message || e);
      return [];
    }
  });

export const createStoreQuickAnswer = createServerFn({ method: "POST" })
  .validator(createQuickAnswerSchema)
  .handler(async ({ data: input }) => {
    try {
      const {
        id,
        shortcut,
        title,
        message,
        category,
        media_url,
        header_type,
        header_value,
        footer_text,
        buttons_json,
        sample_values_json,
        meta_sync_status,
        submit_to_meta,
        niche_id,
      } = input;
      const identity = await getServerIdentity();
      const targetStoreId = input.store_id || input.storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) throw new Error("Loja não informada.");
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      const cleanShortcut = shortcut.replace(/^\//, "").toLowerCase().trim();
      const nowIso = new Date().toISOString();

      let effectiveMetaStatus = meta_sync_status || "local";
      let metaTemplateId: string | null = null;
      let metaTemplateName: string | null = null;
      let metaRejectionReason: string | null = null;
      let metaSubmitMessage: string | null = null;

      if (submit_to_meta) {
        const [{ data: metaInst }, { data: storeRow }] = await Promise.all([
          db
            .from("whatsapp_channel_instances")
            .select("id, store_id, provider, instance_key, external_instance_id, phone_number_id, business_account_id, public_config, secret_payload_encrypted")
            .eq("store_id", targetStoreId)
            .eq("provider", "meta_cloud_api")
            .eq("is_active", true)
            .order("is_default", { ascending: false })
            .limit(1)
            .maybeSingle(),
          db.from("stores").select("name").eq("id", targetStoreId).maybeSingle(),
        ]);

        if (metaInst?.id) {
          const [
            { buildHybridTemplateFromQuickAnswer, buildMetaTemplateSubmissionPayload },
            { submitMetaOfficialTemplate },
          ] = await Promise.all([
            import("@/lib/whatsapp-hybrid-templates"),
            import("@/services/whatsapp-outbound-adapters.server"),
          ]);
          const hybridDef = buildHybridTemplateFromQuickAnswer(
            {
              shortcut: cleanShortcut,
              title,
              message,
              category,
              media_url,
              header_type,
              header_value,
              footer_text,
              buttons_json,
              sample_values_json,
              niche_id,
            },
            storeRow?.name,
          );
          const metaPayload = buildMetaTemplateSubmissionPayload({
            template: hybridDef,
            sampleValues: sample_values_json,
            storeName: storeRow?.name,
          });
          metaTemplateName = metaPayload.name;
          const submitRes = await submitMetaOfficialTemplate({
            instance: metaInst as any,
            payload: metaPayload,
          });
          effectiveMetaStatus = submitRes.status;
          metaTemplateId = submitRes.metaTemplateId;
          metaRejectionReason = submitRes.rejectionReason || null;
          metaSubmitMessage = submitRes.errorMessage || null;
        } else {
          effectiveMetaStatus = "local";
        }
      }

      const corePayload = {
        shortcut: cleanShortcut,
        title: title.trim(),
        message: message.trim(),
        category: category || "geral",
        media_url: media_url || (header_type && header_type !== "none" && header_type !== "text" ? header_value || null : null),
        updated_at: nowIso,
      };
      const extendedPayload = {
        ...corePayload,
        ...(header_type !== undefined ? { header_type } : {}),
        ...(header_value !== undefined ? { header_value: header_value || null } : {}),
        ...(footer_text !== undefined ? { footer_text: footer_text || null } : {}),
        ...(buttons_json !== undefined ? { buttons_json } : {}),
        ...(sample_values_json !== undefined ? { sample_values_json } : {}),
        meta_sync_status: effectiveMetaStatus,
        ...(metaTemplateId ? { meta_template_id: metaTemplateId } : {}),
        ...(metaTemplateName ? { meta_template_name: metaTemplateName } : {}),
        ...(metaRejectionReason !== null ? { meta_rejection_reason: metaRejectionReason } : {}),
        ...(niche_id !== undefined ? { niche_id: niche_id || null } : {}),
      };

      let item: any = null;
      if (id) {
        let { data: updated, error: updateErr } = await (db as any)
          .from("store_quick_answers")
          .update(extendedPayload)
          .eq("id", id)
          .eq("store_id", targetStoreId)
          .select()
          .single();
        if (updateErr && /column .* does not exist|schema cache/i.test(updateErr.message || "")) {
          const fallback = await db
            .from("store_quick_answers")
            .update(corePayload)
            .eq("id", id)
            .eq("store_id", targetStoreId)
            .select()
            .single();
          updated = fallback.data;
          updateErr = fallback.error;
        }
        if (updateErr) throw updateErr;
        item = {
          ...updated,
          header_type: updated?.header_type ?? header_type,
          header_value: updated?.header_value ?? header_value,
          footer_text: updated?.footer_text ?? footer_text,
          buttons_json: updated?.buttons_json ?? buttons_json,
          sample_values_json: updated?.sample_values_json ?? sample_values_json,
          meta_sync_status: updated?.meta_sync_status ?? effectiveMetaStatus,
          meta_template_id: updated?.meta_template_id ?? metaTemplateId,
          meta_rejection_reason: updated?.meta_rejection_reason ?? metaRejectionReason,
          meta_submit_message: metaSubmitMessage,
        };
      } else {
        let { data: upserted, error: upsertErr } = await (db as any)
          .from("store_quick_answers")
          .upsert(
            {
              store_id: targetStoreId,
              ...extendedPayload,
              created_by: identity.id,
            },
            { onConflict: "store_id,shortcut" }
          )
          .select()
          .single();
        if (upsertErr && /column .* does not exist|schema cache/i.test(upsertErr.message || "")) {
          const fallback = await db
            .from("store_quick_answers")
            .upsert(
              {
                store_id: targetStoreId,
                ...corePayload,
                created_by: identity.id,
              },
              { onConflict: "store_id,shortcut" }
            )
            .select()
            .single();
          upserted = fallback.data;
          upsertErr = fallback.error;
        }
        if (upsertErr) throw upsertErr;
        item = {
          ...upserted,
          header_type: upserted?.header_type ?? header_type,
          header_value: upserted?.header_value ?? header_value,
          footer_text: upserted?.footer_text ?? footer_text,
          buttons_json: upserted?.buttons_json ?? buttons_json,
          sample_values_json: upserted?.sample_values_json ?? sample_values_json,
          meta_sync_status: upserted?.meta_sync_status ?? effectiveMetaStatus,
          meta_template_id: upserted?.meta_template_id ?? metaTemplateId,
          meta_rejection_reason: upserted?.meta_rejection_reason ?? metaRejectionReason,
          meta_submit_message: metaSubmitMessage,
        };
      }

      // Espelha em chat_quick_replies para paridade com autocomplete /atalho
      await db
        .from("chat_quick_replies")
        .upsert(
          {
            store_id: targetStoreId,
            shortcut: cleanShortcut.slice(0, 30),
            title: title.trim().slice(0, 60),
            content: message.trim().slice(0, 1000),
            category: category || "geral",
            media_url: corePayload.media_url || null,
            created_by: identity.id,
            updated_at: nowIso,
          },
          { onConflict: "store_id,shortcut" }
        )
        .then(() => null, () => null);

      return item;
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[chat-operations] createStoreQuickAnswer error:", e);
      throw new Error(e?.message || "Erro ao salvar resposta rápida.");
    }
  });

export const syncStoreMetaTemplates = createServerFn({ method: "POST" })
  .validator(z.object({ store_id: z.string().optional(), storeId: z.string().optional() }).optional())
  .handler(async ({ data }) => {
    const identity = await getServerIdentity();
    const targetStoreId = data?.store_id || data?.storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
    if (!targetStoreId) throw new Error("Loja não informada.");
    assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
    const db = getServerClient();

    const { data: metaInst } = await db
      .from("whatsapp_channel_instances")
      .select("id, store_id, provider, instance_key, external_instance_id, phone_number_id, business_account_id, public_config, secret_payload_encrypted")
      .eq("store_id", targetStoreId)
      .eq("provider", "meta_cloud_api")
      .eq("is_active", true)
      .order("is_default", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!metaInst?.id) {
      return { synced: false, updatedCount: 0, errorMessage: "Nenhuma instância Meta Cloud API ativa encontrada." };
    }

    const { syncMetaOfficialTemplates } = await import("@/services/whatsapp-outbound-adapters.server");
    const syncRes = await syncMetaOfficialTemplates({ instance: metaInst as any });
    if (!syncRes.synced) {
      return { synced: false, updatedCount: 0, errorMessage: syncRes.errorMessage || "Falha ao consultar Meta API." };
    }

    const nowIso = new Date().toISOString();
    let updatedCount = 0;
    for (const remote of syncRes.templates) {
      const { data: matched } = await (db as any)
        .from("store_quick_answers")
        .update({
          meta_sync_status: remote.status,
          meta_template_id: remote.id || null,
          meta_rejection_reason: remote.rejectedReason || null,
          updated_at: nowIso,
        })
        .eq("store_id", targetStoreId)
        .or(`meta_template_name.eq.${remote.name},shortcut.eq.${remote.name}`)
        .select("id");
      if (Array.isArray(matched) && matched.length > 0) updatedCount += matched.length;
    }

    return { synced: true, updatedCount, remoteCount: syncRes.templates.length };
  });

export const deleteStoreQuickAnswer = createServerFn({ method: "POST" })
  .validator(deleteQuickAnswerSchema)
  .handler(async ({ data }) => {
    try {
      const { id } = data;
      const identity = await getServerIdentity();
      const targetStoreId = data.store_id || data.storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) throw new Error("Loja não informada.");
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      const { data: existing } = await db
        .from("store_quick_answers")
        .select("shortcut")
        .eq("id", id)
        .eq("store_id", targetStoreId)
        .maybeSingle();

      const { error } = await db
        .from("store_quick_answers")
        .delete()
        .eq("id", id)
        .eq("store_id", targetStoreId);

      if (error) throw error;

      if (existing?.shortcut) {
        await db
          .from("chat_quick_replies")
          .delete()
          .eq("store_id", targetStoreId)
          .eq("shortcut", existing.shortcut)
          .then(() => null, () => null);
      }

      return { success: true };
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[chat-operations] deleteStoreQuickAnswer error:", e);
      throw new Error(e?.message || "Erro ao excluir resposta rápida.");
    }
  });

// ============================================================
// 2. Tags e Etiquetas de Atendimento
// ============================================================

export const listChatThreadTags = createServerFn({ method: "GET" })
  .validator(listTagsSchema.optional())
  .handler(async ({ data }) => {
    try {
      const identity = await getServerIdentity();
      const targetStoreId = data?.store_id || data?.storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) return [];
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      let query = db
        .from("chat_thread_tags")
        .select("id, store_id, name, color_hex, is_kanban_column, kanban_order, created_at")
        .eq("store_id", targetStoreId)
        .order("kanban_order", { ascending: true })
        .order("name", { ascending: true });

      if (data?.is_kanban_column !== undefined) {
        query = query.eq("is_kanban_column", data.is_kanban_column);
      }

      const { data: tags, error } = await query;
      if (error) throw error;
      return tags || [];
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.warn("[chat-operations] listChatThreadTags error:", e?.message || e);
      return [];
    }
  });

export const createChatThreadTag = createServerFn({ method: "POST" })
  .validator(createTagSchema)
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      const targetStoreId = input.store_id || input.storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) throw new Error("Loja não informada.");
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      const { data: tag, error } = await db
        .from("chat_thread_tags")
        .upsert(
          {
            store_id: targetStoreId,
            name: input.name.trim(),
            color_hex: input.color_hex,
            is_kanban_column: input.is_kanban_column,
            kanban_order: input.kanban_order,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "store_id,name" }
        )
        .select()
        .single();

      if (error) throw error;
      return tag;
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[chat-operations] createChatThreadTag error:", e);
      throw new Error(e?.message || "Erro ao criar etiqueta.");
    }
  });

async function syncRelationalTagsToThreadAndCrm(
  db: ReturnType<typeof getServerClient>,
  storeId: string,
  threadId: string,
) {
  try {
    const { data: assignments } = await db
      .from("chat_thread_tag_assignments")
      .select("tag_id, chat_thread_tags(name)")
      .eq("store_id", storeId)
      .eq("thread_id", threadId);

    const tagNames = Array.from(
      new Set(
        ((assignments as any[]) || [])
          .map((a) => String(a?.chat_thread_tags?.name || "").trim())
          .filter(Boolean),
      ),
    );

    const { data: updatedThread } = await db
      .from("chat_threads")
      .update({ tags: tagNames, updated_at: new Date().toISOString() })
      .eq("id", threadId)
      .eq("store_id", storeId)
      .select("id, lead_id, metadata")
      .maybeSingle();

    const tMeta = (((updatedThread as any)?.metadata || {}) as Record<string, any>);
    const leadId = (updatedThread as any)?.lead_id || (tMeta.active_lead_id !== "none" ? tMeta.active_lead_id : null);
    if (leadId) {
      await db
        .from("leads_crm")
        .update({ tags: tagNames, updated_at: new Date().toISOString() })
        .eq("id", leadId)
        .eq("store_id", storeId);
    }
    const crmCustId = (updatedThread as any)?.crm_customer_id || tMeta.crm_customer_id || null;
    if (crmCustId) {
      await db
        .from("customers_crm")
        .update({ tags: tagNames, updated_at: new Date().toISOString() })
        .eq("id", crmCustId)
        .eq("store_id", storeId);
    }
  } catch {
    // Best-effort sync
  }
}

export const assignTagToThread = createServerFn({ method: "POST" })
  .validator(assignTagSchema)
  .handler(async ({ data: { threadId, tagId, store_id, storeId } }) => {
    try {
      const identity = await getServerIdentity();
      const targetStoreId = store_id || storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) throw new Error("Loja não informada.");
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      const { data: assignment, error } = await db
        .from("chat_thread_tag_assignments")
        .upsert(
          {
            thread_id: threadId,
            tag_id: tagId,
            store_id: targetStoreId,
            assigned_by: identity.id,
          },
          { onConflict: "thread_id,tag_id" }
        )
        .select()
        .single();

      if (error) throw error;
      await syncRelationalTagsToThreadAndCrm(db, targetStoreId, threadId);
      return assignment;
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[chat-operations] assignTagToThread error:", e);
      throw new Error(e?.message || "Erro ao vincular etiqueta.");
    }
  });

export const removeTagFromThread = createServerFn({ method: "POST" })
  .validator(removeTagSchema)
  .handler(async ({ data: { threadId, tagId, store_id, storeId } }) => {
    try {
      const identity = await getServerIdentity();
      const targetStoreId = store_id || storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) throw new Error("Loja não informada.");
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      const { error } = await db
        .from("chat_thread_tag_assignments")
        .delete()
        .eq("thread_id", threadId)
        .eq("tag_id", tagId)
        .eq("store_id", targetStoreId);

      if (error) throw error;
      await syncRelationalTagsToThreadAndCrm(db, targetStoreId, threadId);
      return { success: true };
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[chat-operations] removeTagFromThread error:", e);
      throw new Error(e?.message || "Erro ao desvincular etiqueta.");
    }
  });

// ============================================================
// 3. Agendamento de Mensagens WhatsApp
// ============================================================

export const scheduleWhatsAppMessage = createServerFn({ method: "POST" })
  .validator(scheduleMessageSchema)
  .handler(async ({ data: input }) => {
    try {
      const identity = await getServerIdentity();
      const targetStoreId = input.store_id || input.storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) throw new Error("Loja não informada.");
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      const cleanPhone = input.recipientPhone.replace(/\D/g, "");

      const { data: item, error } = await db
        .from("whatsapp_scheduled_messages")
        .insert({
          store_id: targetStoreId,
          thread_id: input.threadId || null,
          recipient_phone: cleanPhone,
          message_text: input.messageText.trim(),
          scheduled_for: input.scheduledFor,
          status: "scheduled",
          created_by: identity.id,
        })
        .select()
        .single();

      if (error) throw error;
      return item;
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[chat-operations] scheduleWhatsAppMessage error:", e);
      throw new Error(e?.message || "Erro ao agendar mensagem.");
    }
  });

export const listScheduledWhatsAppMessages = createServerFn({ method: "GET" })
  .validator(z.object({ threadId: z.string().uuid().optional(), store_id: z.string().optional(), storeId: z.string().optional() }).optional())
  .handler(async ({ data }) => {
    try {
      const identity = await getServerIdentity();
      const targetStoreId = data?.store_id || data?.storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) return [];
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      let query = db
        .from("whatsapp_scheduled_messages")
        .select("id, thread_id, recipient_phone, message_text, scheduled_for, status, sent_at, created_at")
        .eq("store_id", targetStoreId)
        .order("scheduled_for", { ascending: true });

      if (data?.threadId) {
        query = query.eq("thread_id", data.threadId);
      }

      const { data: list, error } = await query;
      if (error) throw error;
      return list || [];
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.warn("[chat-operations] listScheduledWhatsAppMessages error:", e?.message || e);
      return [];
    }
  });

export const cancelScheduledWhatsAppMessage = createServerFn({ method: "POST" })
  .validator(cancelScheduledMessageSchema)
  .handler(async ({ data }) => {
    try {
      const { id } = data;
      const identity = await getServerIdentity();
      const targetStoreId = data.store_id || data.storeId || identity?.store_id || identity?.memberships?.[0]?.store_id;
      if (!targetStoreId) throw new Error("Loja não informada.");
      assertStoreAccess(identity, STAFF_ROLES, targetStoreId);
      const db = getServerClient();

      const { error } = await db
        .from("whatsapp_scheduled_messages")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("store_id", targetStoreId)
        .eq("status", "scheduled");

      if (error) throw error;
      return { success: true };
    } catch (e: any) {
      if (e instanceof SupabaseUnconfiguredError) throw e;
      console.error("[chat-operations] cancelScheduledWhatsAppMessage error:", e);
      throw new Error(e?.message || "Erro ao cancelar mensagem agendada.");
    }
  });
