/**
 * branded-app-portal-actions.functions.ts — Ações Isoladas do Portal do Cliente no App Oficial (/app/:slug)
 *
 * Implementa:
 * 1. Chat Direto Isolado (Cliente <-> Loja, sem misturar conversas de outras empresas)
 * 2. Chamados de Suporte / SAC do Cliente dentro do App (store_support_tickets / operator_support_tickets)
 * 3. Avaliações Verificadas da Empresa (exigindo compra/viagem/agendamento real na loja)
 * 4. Candidatura a Vagas Diretamente no App (validando que a vaga pertence à loja ativa)
 *
 * Isolamento Zero-Trust:
 * - Todo acesso exige sessão autenticada OU Magic Token ativo escopado exatamente para `storeId`.
 * - Se um `accessToken` explícito for informado e pertencer a outra loja ou estiver revogado/expirado,
 *   a operação falha fechado imediatamente (bloqueia enumeração e vazamento cross-tenant).
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getSSRClient } from "@/lib/server-access";
import { isSafeHttpUrl } from "@/lib/branded-app-links";
import { isMissingColumnError } from "@/lib/crm/customer-qualification";
import { buildBrazilPhoneVariants, sanitizePhoneDigits } from "@/lib/phone-match";
import { canonicalizeWhatsAppPhoneE164 } from "@/lib/whatsapp-canonical-phone";
import { resolveScopedClientPortalToken } from "@/services/branded-app.functions";
import {
  filterPublicSupportMessages,
  formatTicketProtocol,
} from "@/lib/support/helpdesk-engine";

export interface ScopedAppPortalIdentity {
  authenticated: boolean;
  authMode?: "account" | "magic_link";
  tokenInvalid?: boolean;
  storeId: string;
  userId: string | null;
  crmCustomerId: string | null;
  leadId: string | null;
  threadId: string | null;
  tokenId: string | null;
  clientCode: string | null;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  phoneDigits: string | null;
}

export async function resolveBrandedAppPortalIdentity(
  db: any,
  storeId: string,
  accessToken?: string | null,
): Promise<ScopedAppPortalIdentity> {
  const cleanToken = String(accessToken || "").trim();

  // 1. Se um token explícito foi fornecido, ele DEVE pertencer a esta loja e estar válido
  if (cleanToken) {
    const tokenRow = await resolveScopedClientPortalToken(db, storeId, cleanToken);
    if (!tokenRow) {
      return {
        authenticated: false,
        tokenInvalid: true,
        storeId,
        userId: null,
        crmCustomerId: null,
        leadId: null,
        threadId: null,
        tokenId: null,
        clientCode: null,
        customerName: "Visitante",
        customerEmail: null,
        customerPhone: null,
        phoneDigits: null,
      };
    }

    const phoneDigits =
      sanitizePhoneDigits(tokenRow.customer_phone_digits || tokenRow.customer_phone) || null;
    return {
      authenticated: true,
      authMode: "magic_link",
      storeId,
      userId: tokenRow.customer_id || null,
      crmCustomerId: tokenRow.crm_customer_id || null,
      leadId: tokenRow.lead_id || null,
      threadId: tokenRow.thread_id || null,
      tokenId: tokenRow.id || null,
      clientCode: tokenRow.client_code || null,
      customerName: String(tokenRow.customer_name || "Cliente").trim() || "Cliente",
      customerEmail: tokenRow.customer_email || null,
      customerPhone: tokenRow.customer_phone || phoneDigits,
      phoneDigits,
    };
  }

  // 2. Caso contrário, verifica sessão autenticada do usuário
  try {
    const ssr = await getSSRClient();
    const { data: authData } = await ssr.auth.getUser();
    const user = authData?.user;
    if (!user?.id) {
      return {
        authenticated: false,
        storeId,
        userId: null,
        crmCustomerId: null,
        leadId: null,
        threadId: null,
        tokenId: null,
        clientCode: null,
        customerName: "Visitante",
        customerEmail: null,
        customerPhone: null,
        phoneDigits: null,
      };
    }

    const { data: profile } = await db
      .from("profiles")
      .select("id, full_name, phone")
      .eq("id", user.id)
      .maybeSingle();

    const phoneRaw = profile?.phone || (user.user_metadata as any)?.phone || null;
    const phoneDigits = sanitizePhoneDigits(phoneRaw) || null;
    const fullName =
      profile?.full_name ||
      (user.user_metadata as any)?.full_name ||
      user.email?.split("@")[0] ||
      "Cliente";

    return {
      authenticated: true,
      authMode: "account",
      storeId,
      userId: user.id,
      crmCustomerId: null,
      leadId: null,
      threadId: null,
      tokenId: null,
      clientCode: null,
      customerName: String(fullName).trim(),
      customerEmail: user.email || null,
      customerPhone: phoneRaw,
      phoneDigits,
    };
  } catch {
    return {
      authenticated: false,
      storeId,
      userId: null,
      crmCustomerId: null,
      leadId: null,
      threadId: null,
      tokenId: null,
      clientCode: null,
      customerName: "Visitante",
      customerEmail: null,
      customerPhone: null,
      phoneDigits: null,
    };
  }
}

export interface AppDirectChatMessageDTO {
  id: string;
  thread_id: string;
  is_staff_reply: boolean;
  message: string;
  created_at: string;
}

export const getScopedAppChatMessagesFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      accessToken: z.string().nullable().optional(),
    }),
  )
  .handler(async ({ data }): Promise<{
    authenticated: boolean;
    threadId: string | null;
    messages: AppDirectChatMessageDTO[];
  }> => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) {
      return { authenticated: false, threadId: null, messages: [] };
    }

    let threadId: string | null = null;

    if (identity.threadId) {
      const { data: existingThread } = await db
        .from("chat_threads")
        .select("id, store_id")
        .eq("id", identity.threadId)
        .eq("store_id", data.storeId)
        .maybeSingle();
      if (existingThread?.id) {
        threadId = existingThread.id;
      }
    }

    if (!threadId && identity.userId) {
      const { data: userThreads } = await db
        .from("chat_threads")
        .select("id")
        .eq("store_id", data.storeId)
        .eq("customer_id", identity.userId)
        .order("updated_at", { ascending: false })
        .limit(1);
      if (userThreads?.[0]?.id) {
        threadId = userThreads[0].id;
      }
    }

    if (!threadId) {
      return { authenticated: true, threadId: null, messages: [] };
    }

    const { data: msgRows } = await db
      .from("chat_messages")
      .select("id, thread_id, is_staff_reply, message, created_at")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: true })
      .limit(100);

    return {
      authenticated: true,
      threadId,
      messages: (msgRows || []).map((m: any) => ({
        id: String(m.id),
        thread_id: String(m.thread_id),
        is_staff_reply: Boolean(m.is_staff_reply),
        message: String(m.message || ""),
        created_at: String(m.created_at || new Date().toISOString()),
      })),
    };
  });

export const sendScopedAppChatMessageFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      accessToken: z.string().nullable().optional(),
      message: z.string().min(1).max(2000),
      requestHumanHandoff: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }): Promise<{
    success: boolean;
    threadId: string;
    message: AppDirectChatMessageDTO;
  }> => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) {
      throw new Error("Acesso não autorizado ou token inválido para esta empresa.");
    }

    const cleanMessage = data.message.trim();
    if (!cleanMessage) {
      throw new Error("Digite uma mensagem válida.");
    }

    let threadId: string | null = null;

    if (identity.threadId) {
      const { data: tRow } = await db
        .from("chat_threads")
        .select("id")
        .eq("id", identity.threadId)
        .eq("store_id", data.storeId)
        .maybeSingle();
      if (tRow?.id) threadId = tRow.id;
    }

    if (!threadId && identity.userId) {
      const { data: existing } = await db
        .from("chat_threads")
        .select("id")
        .eq("store_id", data.storeId)
        .eq("customer_id", identity.userId)
        .order("updated_at", { ascending: false })
        .limit(1);
      if (existing?.[0]?.id) threadId = existing[0].id;
    }

    if (!threadId) {
      const { upsertCanonicalChatThreadSafe } = await import(
        "@/services/whatsapp-thread-canonical.server"
      );
      const appThreadFields = {
        customer_id: identity.userId || null,
        guest_name: identity.customerName,
        guest_email: identity.customerEmail || null,
        subject: `Atendimento no App · ${identity.customerName}`,
        context_type: "web",
        thread_type: "store",
        status: "open",
      };
      const canonicalApp = await upsertCanonicalChatThreadSafe(db, {
        storeId: data.storeId,
        channel: "web",
        externalChatId: identity.userId || identity.tokenId || `app:${data.storeId}:${Date.now()}`,
        contactName: identity.customerName,
        isGroup: false,
        metadata: {
          channel: "branded_app_portal",
          ...(identity.tokenId ? { app_token_id: identity.tokenId } : {}),
        },
        selectFields: "id, customer_id",
        createInsertExtra: appThreadFields,
        postRpcUpdate: ({ created, thread }) =>
          created
            ? appThreadFields
            : !thread?.customer_id && identity.userId
              ? { customer_id: identity.userId }
              : null,
      });

      if (!canonicalApp?.thread_id) {
        throw new Error("Não foi possível iniciar a conversa com a empresa.");
      }
      threadId = String(canonicalApp.thread_id);

      if (identity.tokenId) {
        await db
          .from("store_app_client_tokens")
          .update({ thread_id: threadId })
          .eq("id", identity.tokenId)
          .eq("store_id", data.storeId);
      }
    }

    const nowIso = new Date().toISOString();
    const { data: insertedMsg, error: msgErr } = await db
      .from("chat_messages")
      .insert({
        store_id: data.storeId,
        thread_id: threadId,
        sender_id: identity.userId || null,
        is_staff_reply: false,
        message: cleanMessage,
        occurred_at: nowIso,
        created_at: nowIso,
      })
      .select("id, thread_id, is_staff_reply, message, created_at")
      .single();

    if (msgErr || !insertedMsg) {
      throw new Error("Erro ao enviar mensagem para a empresa.");
    }

    await db
      .from("chat_threads")
      .update({ status: "open", updated_at: nowIso })
      .eq("id", threadId)
      .eq("store_id", data.storeId);

    if (data.requestHumanHandoff) {
      const handoffIso = new Date(Date.now() + 100).toISOString();
      await db.from("chat_messages").insert({
        store_id: data.storeId,
        thread_id: threadId,
        sender_id: null,
        is_staff_reply: true,
        message: "[Atendimento] Sua solicitação foi encaminhada para um atendente humano da equipe. Responderemos em breve por aqui.",
        occurred_at: handoffIso,
        created_at: handoffIso,
      });
    } else {
      try {
        const { data: storeAi } = await db
          .from("stores")
          .select("name, ai_sales_agent_enabled")
          .eq("id", data.storeId)
          .maybeSingle();
        if (storeAi?.ai_sales_agent_enabled) {
          const { data: recentStaff } = await db
            .from("chat_messages")
            .select("id, created_at")
            .eq("thread_id", threadId)
            .eq("is_staff_reply", true)
            .order("created_at", { ascending: false })
            .limit(1);
          const lastStaffAt = recentStaff?.[0]?.created_at
            ? new Date(recentStaff[0].created_at).getTime()
            : 0;
          const tenMinutesMs = 10 * 60 * 1000;
          if (!lastStaffAt || Date.now() - lastStaffAt > tenMinutesMs) {
            const aiMsgIso = new Date(Date.now() + 100).toISOString();
            await db.from("chat_messages").insert({
              store_id: data.storeId,
              thread_id: threadId,
              sender_id: null,
              is_staff_reply: true,
              message: `[Assistente IA · ${storeAi.name || "Atendimento"}] Recebemos sua mensagem e já encaminhamos o contexto para a equipe. Se preferir falar direto com um humano, toque em "Falar com Humano".`,
              occurred_at: aiMsgIso,
              created_at: aiMsgIso,
            });
          }
        }
      } catch {
        // Não bloqueia envio da mensagem principal caso a triagem IA falhe
      }
    }

    return {
      success: true,
      threadId: String(threadId),
      message: {
        id: String(insertedMsg.id),
        thread_id: String(insertedMsg.thread_id || threadId),
        is_staff_reply: Boolean(insertedMsg.is_staff_reply),
        message: String(insertedMsg.message || cleanMessage),
        created_at: String(insertedMsg.created_at || nowIso),
      },
    };
  });

export interface ClientAppSupportTicketDTO {
  id: string;
  ticket_code?: string;
  ticket_type: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  order_id?: string | null;
  csat_score?: number | null;
  csat_comment?: string | null;
  created_at: string;
}

function parseTicketMeta(resolutionNotes: unknown): Record<string, any> {
  if (typeof resolutionNotes === "string" && resolutionNotes.startsWith("{")) {
    try {
      const parsed = JSON.parse(resolutionNotes);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function doesClientOwnPortalTicket(
  ticket: { customer_id?: string | null; customer_phone?: string | null; resolution_notes?: unknown },
  identity: ScopedAppPortalIdentity,
): boolean {
  if (identity.userId && ticket.customer_id === identity.userId) return true;
  const meta = parseTicketMeta(ticket.resolution_notes);
  if (
    identity.clientCode &&
    typeof meta.client_code === "string" &&
    meta.client_code.trim().toUpperCase() === identity.clientCode.trim().toUpperCase()
  ) {
    return true;
  }
  const metaPhoneDigits = sanitizePhoneDigits(meta.customer_phone || ticket.customer_phone);
  if (identity.phoneDigits && metaPhoneDigits && metaPhoneDigits === identity.phoneDigits) {
    return true;
  }
  return false;
}

export const listClientAppTicketsFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      accessToken: z.string().nullable().optional(),
    }),
  )
  .handler(async ({ data }): Promise<ClientAppSupportTicketDTO[]> => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) return [];

    const [byCustomerRes, scopedMetaRes] = await Promise.all([
      identity.userId
        ? db
            .from("store_support_tickets")
            .select(
              "id, customer_id, customer_phone, ticket_type, title, description, status, priority, order_id, resolution_notes, created_at",
            )
            .eq("store_id", data.storeId)
            .eq("customer_id", identity.userId)
            .order("created_at", { ascending: false })
            .limit(50)
        : Promise.resolve({ data: [] }),
      identity.clientCode || identity.phoneDigits
        ? db
            .from("store_support_tickets")
            .select(
              "id, customer_id, customer_phone, ticket_type, title, description, status, priority, order_id, resolution_notes, created_at",
            )
            .eq("store_id", data.storeId)
            .order("created_at", { ascending: false })
            .limit(100)
        : Promise.resolve({ data: [] }),
    ]);

    const ticketMap = new Map<string, any>();
    for (const row of [...(byCustomerRes.data || []), ...(scopedMetaRes.data || [])]) {
      if (row?.id && !ticketMap.has(String(row.id))) {
        ticketMap.set(String(row.id), row);
      }
    }

    const filtered = Array.from(ticketMap.values())
      .filter((t) => doesClientOwnPortalTicket(t, identity))
      .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    return filtered.map((t: any) => {
      const meta = parseTicketMeta(t.resolution_notes);
      return {
        id: String(t.id),
        ticket_code: meta.ticket_code || formatTicketProtocol(String(t.id).slice(-4), t.created_at),
        ticket_type: String(t.ticket_type || "other"),
        title: String(t.title || "Chamado"),
        description: String(t.description || ""),
        status: String(t.status || "open"),
        priority: String(t.priority || "normal"),
        order_id: t.order_id || null,
        csat_score: meta.csat?.rating ?? null,
        csat_comment: meta.csat?.comment ?? null,
        created_at: String(t.created_at || new Date().toISOString()),
      };
    });
  });

export const createClientAppTicketFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      accessToken: z.string().nullable().optional(),
      ticketType: z
        .enum([
          "return_exchange",
          "missing_item",
          "defect_complaint",
          "delivery_issue",
          "billing_pix",
          "other",
        ])
        .default("other"),
      title: z.string().min(3).max(160),
      description: z.string().min(5).max(2000),
      orderId: z.string().uuid().nullable().optional(),
      priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
    }),
  )
  .handler(async ({ data }): Promise<{ success: boolean; ticket: ClientAppSupportTicketDTO }> => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) {
      throw new Error("Autenticação necessária para abrir um chamado nesta empresa.");
    }

    let verifiedOrderId: string | null = null;
    if (data.orderId) {
      const { data: ord } = await db
        .from("orders")
        .select("id, store_id, customer_id, customer_snapshot")
        .eq("id", data.orderId)
        .eq("store_id", data.storeId)
        .maybeSingle();

      if (!ord?.id) {
        throw new Error("Pedido não encontrado ou não pertence a esta empresa.");
      }

      const phoneVariants = buildBrazilPhoneVariants(identity.phoneDigits || identity.customerPhone);
      const snap = (ord.customer_snapshot && typeof ord.customer_snapshot === "object"
        ? ord.customer_snapshot
        : {}) as Record<string, any>;
      const snapPhone = sanitizePhoneDigits(snap.phone || snap.whatsapp || snap.telefone);
      const snapEmail =
        typeof snap.email === "string" ? snap.email.trim().toLowerCase() : null;

      const matchesUser = Boolean(identity.userId && ord.customer_id === identity.userId);
      const matchesCrm = Boolean(identity.crmCustomerId && ord.customer_id === identity.crmCustomerId);
      const matchesPhone = Boolean(snapPhone && phoneVariants.includes(snapPhone));
      const matchesEmail = Boolean(
        identity.customerEmail &&
          snapEmail &&
          snapEmail === identity.customerEmail.trim().toLowerCase(),
      );

      if (!matchesUser && !matchesCrm && !matchesPhone && !matchesEmail) {
        throw new Error("Acesso negado: este pedido não pertence ao seu cadastro.");
      }
      verifiedOrderId = String(ord.id);
    }

    const nowIso = new Date().toISOString();
    const { count } = await db
      .from("store_support_tickets")
      .select("id", { count: "exact", head: true })
      .eq("store_id", data.storeId);
    const protocolCode = formatTicketProtocol((count ?? 0) + 1, nowIso);

    const metaJson = JSON.stringify({
      ticket_code: protocolCode,
      customer_name: identity.customerName,
      customer_phone: identity.phoneDigits || identity.customerPhone || null,
      client_code: identity.clientCode || null,
      source: "branded_app_portal",
      messages: [],
    });

    const payload: Record<string, any> = {
      store_id: data.storeId,
      customer_id: identity.userId || null,
      customer_name: identity.customerName || null,
      customer_phone: identity.phoneDigits || identity.customerPhone || null,
      order_id: verifiedOrderId,
      ticket_type: data.ticketType,
      title: data.title.trim(),
      description: data.description.trim(),
      status: "open",
      priority: data.priority,
      resolution_notes: metaJson,
    };

    const { data: created, error } = await db
      .from("store_support_tickets")
      .insert(payload)
      .select("id, ticket_type, title, description, status, priority, order_id, created_at")
      .single();

    if (error || !created) {
      throw new Error("Não foi possível registrar seu chamado no momento.");
    }

    return {
      success: true,
      ticket: {
        id: String(created.id),
        ticket_code: protocolCode,
        ticket_type: String(created.ticket_type || data.ticketType),
        title: String(created.title || data.title),
        description: String(created.description || data.description),
        status: String(created.status || "open"),
        priority: String(created.priority || data.priority),
        order_id: created.order_id || null,
        created_at: String(created.created_at || nowIso),
      },
    };
  });

export const getClientAppTicketThreadFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      ticketId: z.string().uuid(),
      accessToken: z.string().nullable().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) throw new Error("Acesso não autorizado.");

    const { data: ticket } = await db
      .from("store_support_tickets")
      .select("id, store_id, customer_id, customer_phone, thread_id, ticket_type, title, description, status, priority, resolution_notes, created_at, updated_at")
      .eq("id", data.ticketId)
      .eq("store_id", data.storeId)
      .single();

    if (!ticket) throw new Error("Chamado não encontrado.");
    if (!doesClientOwnPortalTicket(ticket, identity)) throw new Error("Acesso negado a este chamado.");

    let meta: Record<string, any> = {};
    if (typeof ticket.resolution_notes === "string" && ticket.resolution_notes.startsWith("{")) {
      try { meta = JSON.parse(ticket.resolution_notes); } catch { meta = {}; }
    }

    const rawChatMsgs = ticket.thread_id
      ? (await db.from("chat_messages").select("id, is_staff_reply, message, payload, created_at").eq("thread_id", ticket.thread_id).order("created_at", { ascending: true }).limit(60)).data || []
      : [];

    const combined = [
      {
        id: `init-${ticket.id}`,
        message: ticket.description || ticket.title,
        is_staff_reply: false,
        is_internal: false,
        attachments: [],
        created_at: ticket.created_at,
      },
      ...(rawChatMsgs as any[]).map((m) => ({
        id: m.id,
        message: m.message,
        is_staff_reply: Boolean(m.is_staff_reply),
        payload: m.payload,
        attachments: Array.isArray(m.payload?.attachments) ? m.payload.attachments : [],
        created_at: m.created_at,
      })),
      ...(Array.isArray(meta.messages) ? meta.messages : []),
    ];

    const publicMessages = filterPublicSupportMessages(combined).map((m: any) => ({
      id: String(m.id),
      message: String(m.message || ""),
      isStaff: Boolean(m.is_staff_reply),
      attachments: Array.isArray(m.attachments) ? m.attachments : [],
      createdAt: String(m.created_at || ticket.created_at),
    }));

    return {
      id: ticket.id,
      protocolCode: meta.ticket_code || formatTicketProtocol(String(ticket.id).slice(-4), ticket.created_at),
      title: ticket.title,
      status: ticket.status,
      csat: meta.csat || null,
      messages: publicMessages,
    };
  });

export const sendClientAppTicketReplyFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      ticketId: z.string().uuid(),
      accessToken: z.string().nullable().optional(),
      message: z.string().trim().min(1).max(2000),
      attachments: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            url: z
              .string()
              .trim()
              .refine((val) => isSafeHttpUrl(val), "URL do anexo deve utilizar protocolo http(s)."),
            mimeType: z.string().optional(),
          }),
        )
        .optional(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) throw new Error("Acesso não autorizado.");

    const { data: ticket } = await db
      .from("store_support_tickets")
      .select("id, store_id, customer_id, customer_phone, thread_id, resolution_notes")
      .eq("id", data.ticketId)
      .eq("store_id", data.storeId)
      .single();

    if (!ticket) throw new Error("Chamado não encontrado.");
    if (!doesClientOwnPortalTicket(ticket, identity)) throw new Error("Acesso negado a este chamado.");

    const nowIso = new Date().toISOString();
    const safeAtts = data.attachments || [];

    if (ticket.thread_id) {
      const { error: msgInsertErr } = await db.from("chat_messages").insert({
        store_id: ticket.store_id || data.storeId,
        thread_id: ticket.thread_id,
        sender_id: identity.userId || null,
        is_staff_reply: false,
        message: data.message,
        payload: { is_internal: false, attachments: safeAtts },
        occurred_at: nowIso,
        created_at: nowIso,
      });
      if (msgInsertErr) {
        throw new Error("Não foi possível enviar a resposta do chamado: " + msgInsertErr.message);
      }
    } else {
      let meta: Record<string, any> = {};
      if (typeof ticket.resolution_notes === "string" && ticket.resolution_notes.startsWith("{")) {
        try { meta = JSON.parse(ticket.resolution_notes); } catch { meta = {}; }
      }
      const nextMsgs = [
        ...(Array.isArray(meta.messages) ? meta.messages : []),
        {
          id: `appmsg_${Date.now()}`,
          message: data.message,
          is_staff_reply: false,
          is_internal: false,
          attachments: safeAtts,
          created_at: nowIso,
        },
      ];
      const { error: ticketUpdateErr } = await db
        .from("store_support_tickets")
        .update({
          status: "open",
          resolution_notes: JSON.stringify({ ...meta, messages: nextMsgs }),
          updated_at: nowIso,
        })
        .eq("id", ticket.id)
        .eq("store_id", data.storeId);
      if (ticketUpdateErr) {
        throw new Error("Não foi possível atualizar o chamado: " + ticketUpdateErr.message);
      }
    }

    return { success: true };
  });

export const submitClientAppTicketCsatFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      ticketId: z.string().uuid(),
      accessToken: z.string().nullable().optional(),
      rating: z.number().int().min(1).max(5),
      comment: z.string().trim().max(500).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) throw new Error("Acesso não autorizado.");

    const { data: ticket } = await db
      .from("store_support_tickets")
      .select("id, store_id, customer_id, customer_phone, resolution_notes")
      .eq("id", data.ticketId)
      .eq("store_id", data.storeId)
      .single();

    if (!ticket) throw new Error("Chamado não encontrado.");
    if (!doesClientOwnPortalTicket(ticket, identity)) throw new Error("Acesso negado a este chamado.");

    let meta: Record<string, any> = {};
    if (typeof ticket.resolution_notes === "string" && ticket.resolution_notes.startsWith("{")) {
      try { meta = JSON.parse(ticket.resolution_notes); } catch { meta = {}; }
    }
    const nowIso = new Date().toISOString();
    const csat = { rating: data.rating, comment: data.comment || "", submittedAt: nowIso };
    const { error: csatUpdateErr } = await db
      .from("store_support_tickets")
      .update({
        resolution_notes: JSON.stringify({ ...meta, csat }),
        updated_at: nowIso,
      })
      .eq("id", ticket.id)
      .eq("store_id", data.storeId);
    if (csatUpdateErr) {
      throw new Error("Não foi possível registrar sua avaliação do chamado: " + csatUpdateErr.message);
    }

    return { success: true, csat };
  });

export const submitBrandedAppStoreReviewFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      accessToken: z.string().nullable().optional(),
      rating: z.number().int().min(1).max(5),
      comment: z.string().min(4).max(1200),
      reviewerName: z.string().max(120).optional(),
      productId: z.string().uuid().nullable().optional(),
      orderId: z.string().uuid().nullable().optional(),
      tripId: z.string().uuid().nullable().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) {
      throw new Error("Entre na sua conta ou código de acesso da loja para enviar uma avaliação verificada.");
    }

    // Verificação estrita de vínculo transacional (pedido, viagem/proposta aceita ou agendamento na loja)
    let verifiedOrderId: string | null = null;
    let verifiedTripId: string | null = null;
    let hasVerifiedTransaction = false;

    const phoneVariants = buildBrazilPhoneVariants(identity.phoneDigits || identity.customerPhone);

    if (!data.tripId) {
      const { data: storeOrders } = await db
        .from("orders")
        .select("id, customer_id, status, customer_snapshot")
        .eq("store_id", data.storeId)
        .order("created_at", { ascending: false })
        .limit(40);

      for (const ord of storeOrders || []) {
        const snapPhone = sanitizePhoneDigits((ord as any)?.customer_snapshot?.phone);
        const matchesUser = Boolean(identity.userId && ord.customer_id === identity.userId);
        const matchesPhone = Boolean(snapPhone && phoneVariants.includes(snapPhone));
        const isOwnedOrder = matchesUser || matchesPhone;
        if (!isOwnedOrder) continue;
        if (data.orderId && ord.id !== data.orderId) continue;
        hasVerifiedTransaction = true;
        verifiedOrderId = String(ord.id);
        break;
      }
    }

    if (!hasVerifiedTransaction && !data.orderId) {
      const { data: storeTrips } = await db
        .from("travel_proposals")
        .select("id, status, lead_id, customer_id, client_email, client_whatsapp")
        .eq("store_id", data.storeId)
        .in("status", ["accepted", "approved", "completed", "sent"])
        .limit(20);
      if (Array.isArray(storeTrips) && storeTrips.length > 0) {
        const matchedTrip = storeTrips.find((tp: any) => {
          if (data.tripId && tp.id !== data.tripId) return false;
          const tpPhone = sanitizePhoneDigits(tp.client_whatsapp);
          const matchesLead = Boolean(identity.leadId && tp.lead_id === identity.leadId);
          const matchesCustomer = Boolean(identity.userId && tp.customer_id === identity.userId);
          const matchesEmail = Boolean(
            identity.customerEmail &&
              tp.client_email &&
              String(tp.client_email).trim().toLowerCase() === identity.customerEmail.trim().toLowerCase(),
          );
          const matchesTripPhone = Boolean(tpPhone && phoneVariants.includes(tpPhone));
          return matchesLead || matchesCustomer || matchesEmail || matchesTripPhone;
        });
        if (matchedTrip) {
          hasVerifiedTransaction = true;
          verifiedTripId = String(matchedTrip.id);
        }
      }
    }

    if (!hasVerifiedTransaction) {
      throw new Error(
        "Avaliação exclusiva para clientes com pedido, viagem ou serviço confirmado nesta empresa.",
      );
    }

    let verifiedProductId: string | null = null;
    if (data.productId) {
      const { data: prodRow } = await db
        .from("products")
        .select("id")
        .eq("id", data.productId)
        .eq("store_id", data.storeId)
        .maybeSingle();

      if (!prodRow?.id) {
        throw new Error("Produto não encontrado ou não pertence a esta empresa.");
      }
      verifiedProductId = String(prodRow.id);
    }

    const reviewerDisplay =
      String(data.reviewerName || identity.customerName || "Cliente Verificado").trim();

    const { data: reviewRow, error: revErr } = await db
      .from("reviews")
      .insert({
        store_id: data.storeId,
        product_id: verifiedProductId,
        user_id: identity.userId || null,
        reviewer_name: reviewerDisplay,
        rating: data.rating,
        comment: data.comment.trim(),
        status: "approved",
        verified_purchase: true,
        order_id: verifiedOrderId,
        trip_id: verifiedTripId,
        source_channel: "branded_app",
      })
      .select("id, rating, comment, reviewer_name, verified_purchase, created_at")
      .single();

    if (revErr || !reviewRow) {
      throw new Error("Não foi possível salvar sua avaliação verificada.");
    }

    return {
      success: true,
      review: reviewRow,
    };
  });

export const applyToBrandedAppJobFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      jobId: z.string().uuid(),
      candidateName: z.string().min(2).max(120),
      candidateEmail: z.string().email(),
      candidatePhone: z.string().min(8).max(30),
      resumeUrl: z
        .string()
        .trim()
        .refine(
          (val) => val === "" || isSafeHttpUrl(val),
          "URL do currículo deve utilizar protocolo http(s).",
        )
        .nullable()
        .optional(),
      coverLetter: z.string().max(2000).nullable().optional(),
      salaryExpectationCents: z.number().int().min(0).nullable().optional(),
      previousCompanyName: z.string().max(120).nullable().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();

    // Valida que a vaga existe, está ativa e pertence estritamente à loja do App (Zero Cross-Tenant)
    const { data: job } = await db
      .from("jobs")
      .select("id, store_id, title, status")
      .eq("id", data.jobId)
      .eq("store_id", data.storeId)
      .maybeSingle();

    if (!job || job.status !== "active") {
      throw new Error("Vaga não encontrada ou encerrada nesta empresa.");
    }

    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, null);

    const { data: created, error } = await db
      .from("job_applications")
      .insert({
        job_id: data.jobId,
        candidate_profile_id: identity.userId || null,
        candidate_name: data.candidateName.trim(),
        candidate_email: data.candidateEmail.trim().toLowerCase(),
        candidate_phone: data.candidatePhone.trim(),
        resume_url: data.resumeUrl && data.resumeUrl.trim() ? data.resumeUrl.trim() : null,
        cover_letter: data.coverLetter?.trim() || null,
        status: "pending",
        salary_expectation_cents: data.salaryExpectationCents ?? null,
        previous_company_name: data.previousCompanyName?.trim() || null,
      })
      .select("id, created_at")
      .single();

    if (error || !created?.id) {
      throw new Error("Não foi possível registrar sua candidatura.");
    }

    try {
      const { ingestOmnichannelLead } = await import("@/services/omnichannel-lead-ingestion");
      await ingestOmnichannelLead(db, {
        storeId: data.storeId,
        fullName: data.candidateName.trim(),
        email: data.candidateEmail.trim().toLowerCase(),
        phone: data.candidatePhone.trim(),
        title: `Candidatura App: ${job.title}`,
        destination: `Vaga: ${job.title}`,
        source: "site",
        sourceDetail: "Aplicativo Oficial / Mural de Vagas",
        status: "new",
        notes: data.coverLetter?.trim()
          ? `Apresentação: ${data.coverLetter.trim()}`
          : `Candidatura enviada pelo Aplicativo Oficial da empresa.`,
        customFields: {
          tags: ["Candidato", "RH", "App Oficial", job.title],
          job_id: job.id,
          application_id: String(created.id),
        },
      });
    } catch {
      // Sincronia auxiliar de CRM não bloqueia a candidatura
    }

    return {
      success: true,
      applicationId: String(created.id),
    };
  });

// ─── 5. Perfil do Cliente & Documentos Escopados no App Oficial ────────────────

async function ensureScopedCrmCustomerRow(
  db: any,
  storeId: string,
  identity: ScopedAppPortalIdentity,
): Promise<{ id: string; metadata: Record<string, any> }> {
  if (identity.crmCustomerId) {
    const { data: row } = await db
      .from("customers_crm")
      .select("id, custom_fields")
      .eq("id", identity.crmCustomerId)
      .eq("store_id", storeId)
      .maybeSingle();
    if (row?.id) {
      return {
        id: String(row.id),
        metadata: (row.custom_fields && typeof row.custom_fields === "object" ? row.custom_fields : {}) as Record<string, any>,
      };
    }
  }

  if (identity.userId) {
    const { data: byProf } = await db
      .from("customers_crm")
      .select("id, custom_fields")
      .eq("store_id", storeId)
      .eq("profile_id", identity.userId)
      .maybeSingle();
    if (byProf?.id) {
      return {
        id: String(byProf.id),
        metadata: (byProf.custom_fields && typeof byProf.custom_fields === "object" ? byProf.custom_fields : {}) as Record<string, any>,
      };
    }
  }

  const canonicalPhone = identity.customerPhone
    ? canonicalizeWhatsAppPhoneE164(identity.customerPhone)
    : null;

  if (canonicalPhone) {
    const { data: byPhone } = await db
      .from("customers_crm")
      .select("id, custom_fields")
      .eq("store_id", storeId)
      .eq("canonical_phone_e164", canonicalPhone)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    if (byPhone?.id) {
      if (identity.userId) {
        await db
          .from("customers_crm")
          .update({ profile_id: identity.userId, updated_at: new Date().toISOString() })
          .eq("id", byPhone.id)
          .eq("store_id", storeId)
          .is("profile_id", null);
      }
      return {
        id: String(byPhone.id),
        metadata: (byPhone.custom_fields && typeof byPhone.custom_fields === "object" ? byPhone.custom_fields : {}) as Record<string, any>,
      };
    }
  }

  const insertPayload: Record<string, any> = {
    store_id: storeId,
    profile_id: identity.userId || null,
    full_name: identity.customerName || "Cliente",
    name: identity.customerName || "Cliente",
    email: identity.customerEmail || null,
    phone: identity.customerPhone || null,
    ...(canonicalPhone ? { canonical_phone_e164: canonicalPhone } : {}),
    relationship_type: "customer",
    custom_fields: { app_documents: [], customer_origin: "app_portal" },
  };

  let { data: created, error } = await db
    .from("customers_crm")
    .insert(insertPayload)
    .select("id, custom_fields")
    .single();

  if (
    error &&
    (/canonical_phone_e164|42703/i.test(String(error.message || error.code || "")) ||
      isMissingColumnError(error, "relationship_type"))
  ) {
    const { canonical_phone_e164: _cp, relationship_type: _rt, ...strippedPayload } = insertPayload;
    const retry = await db
      .from("customers_crm")
      .insert(strippedPayload)
      .select("id, custom_fields")
      .single();
    created = retry.data;
    error = retry.error;
  }

  if (error && canonicalPhone) {
    const isUniqueErr =
      String((error as any).code || "") === "23505" ||
      /duplicate key|unique constraint/i.test(String(error.message || ""));
    if (isUniqueErr) {
      const { data: raced } = await db
        .from("customers_crm")
        .select("id, custom_fields")
        .eq("store_id", storeId)
        .eq("canonical_phone_e164", canonicalPhone)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle();
      if (raced?.id) {
        if (identity.userId) {
          await db
            .from("customers_crm")
            .update({ profile_id: identity.userId, updated_at: new Date().toISOString() })
            .eq("id", raced.id)
            .eq("store_id", storeId)
            .is("profile_id", null);
        }
        return {
          id: String(raced.id),
          metadata: (raced.custom_fields && typeof raced.custom_fields === "object" ? raced.custom_fields : {}) as Record<string, any>,
        };
      }
    }
  }

  if (error || !created?.id) {
    throw new Error("Não foi possível vincular sua ficha cadastral nesta empresa.");
  }

  return {
    id: String(created.id),
    metadata: (created.custom_fields && typeof created.custom_fields === "object" ? created.custom_fields : {}) as Record<string, any>,
  };
}

export const updateBrandedAppClientProfileFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      accessToken: z.string().optional().nullable(),
      fullName: z.string().trim().min(2).max(160),
      phone: z.string().trim().max(40).optional().nullable(),
      city: z.string().trim().max(120).optional().nullable(),
      state: z.string().trim().max(40).optional().nullable(),
      birthDate: z.string().trim().max(20).optional().nullable(),
      cpf: z.string().trim().max(24).optional().nullable(),
      passportNumber: z.string().trim().max(40).optional().nullable(),
      passportExpiry: z.string().trim().max(20).optional().nullable(),
      addressStreet: z.string().trim().max(180).optional().nullable(),
      addressNumber: z.string().trim().max(30).optional().nullable(),
      addressNeighborhood: z.string().trim().max(120).optional().nullable(),
      addressZip: z.string().trim().max(20).optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) {
      throw new Error("Faça login para atualizar seus dados cadastrais.");
    }

    const cleanPhone = data.phone?.trim() || null;
    const cleanName = data.fullName.trim();
    const cleanCpf = data.cpf?.trim() || null;
    const cleanPassport = data.passportNumber?.trim() || null;
    const cleanPassportExpiry = data.passportExpiry?.trim() || null;
    const formattedAddress = [
      data.addressStreet?.trim(),
      data.addressNumber?.trim(),
      data.addressNeighborhood?.trim(),
      data.city?.trim(),
      data.state?.trim(),
      data.addressZip?.trim() ? `CEP ${data.addressZip.trim()}` : "",
    ]
      .filter(Boolean)
      .join(", ");

    if (identity.authMode === "account" && identity.userId) {
      const { error: profErr } = await db
        .from("profiles")
        .update({
          full_name: cleanName,
          phone: cleanPhone,
          city: data.city?.trim() || null,
          state: data.state?.trim() || null,
          birth_date: data.birthDate?.trim() || null,
          ...(cleanCpf !== null ? { cpf: cleanCpf } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("id", identity.userId);

      if (profErr) {
        throw new Error("Não foi possível atualizar seu perfil: " + profErr.message);
      }
    } else if (identity.tokenId) {
      const cleanPhoneDigits = sanitizePhoneDigits(cleanPhone) || null;
      const { error: tokenErr } = await db
        .from("store_app_client_tokens")
        .update({
          customer_name: cleanName,
          customer_phone: cleanPhone,
          customer_phone_digits: cleanPhoneDigits,
          updated_at: new Date().toISOString(),
        })
        .eq("id", identity.tokenId)
        .eq("store_id", data.storeId);

      if (tokenErr) {
        throw new Error("Não foi possível atualizar os dados do seu acesso nesta empresa: " + tokenErr.message);
      }
    }

    const crmRow = await ensureScopedCrmCustomerRow(db, data.storeId, identity);
    const { data: existingCrmMetaRow } = await db
      .from("customers_crm")
      .select("custom_fields")
      .eq("id", crmRow.id)
      .eq("store_id", data.storeId)
      .maybeSingle();
    const prevCustomFields =
      existingCrmMetaRow?.custom_fields && typeof existingCrmMetaRow.custom_fields === "object"
        ? (existingCrmMetaRow.custom_fields as Record<string, any>)
        : {};
    const nextTravelerSheet = {
      ...(prevCustomFields.traveler_sheet || {}),
      ...(cleanCpf !== null ? { cpf: cleanCpf } : {}),
      ...(cleanPassport !== null ? { passport_number: cleanPassport } : {}),
      ...(cleanPassportExpiry !== null ? { passport_expiry: cleanPassportExpiry } : {}),
      ...(data.addressZip !== undefined ? { address_zip: data.addressZip?.trim() || null } : {}),
      ...(data.addressStreet !== undefined ? { address_street: data.addressStreet?.trim() || null } : {}),
      ...(data.addressNumber !== undefined ? { address_number: data.addressNumber?.trim() || null } : {}),
      ...(data.addressNeighborhood !== undefined
        ? { address_neighborhood: data.addressNeighborhood?.trim() || null }
        : {}),
      ...(data.city !== undefined ? { city: data.city?.trim() || null } : {}),
      ...(data.state !== undefined ? { state: data.state?.trim() || null } : {}),
      ...(data.birthDate !== undefined ? { birth_date: data.birthDate?.trim() || null } : {}),
    };
    const crmPatch: Record<string, any> = {
      full_name: cleanName,
      name: cleanName,
      phone: cleanPhone,
      custom_fields: {
        ...prevCustomFields,
        traveler_sheet: nextTravelerSheet,
      },
      updated_at: new Date().toISOString(),
    };
    if (cleanCpf) crmPatch.cpf_cnpj = cleanCpf;
    if (formattedAddress) crmPatch.address = formattedAddress;
    if (data.city?.trim()) crmPatch.city = data.city.trim();
    if (data.state?.trim()) crmPatch.state = data.state.trim();

    const { error: crmErr } = await db
      .from("customers_crm")
      .update(crmPatch)
      .eq("id", crmRow.id)
      .eq("store_id", data.storeId);

    if (crmErr) {
      // Fallback caso alguma coluna opcional não exista no schema remoto
      const { error: fallbackErr } = await db
        .from("customers_crm")
        .update({
          full_name: cleanName,
          name: cleanName,
          phone: cleanPhone,
          updated_at: new Date().toISOString(),
        })
        .eq("id", crmRow.id)
        .eq("store_id", data.storeId);
      if (fallbackErr) {
        throw new Error("Não foi possível atualizar sua ficha cadastral nesta empresa: " + fallbackErr.message);
      }
    }

    // Sincronização bilateral estrita com trip_passengers da mesma agência (store_id)
    const cleanEmail = String(identity.customerEmail || "").trim().toLowerCase();
    const passengerPatch: Record<string, any> = {
      full_name: cleanName,
      phone: cleanPhone,
      updated_at: new Date().toISOString(),
    };
    if (cleanCpf) passengerPatch.document = cleanCpf;
    if (cleanPassport) passengerPatch.passport_number = cleanPassport;
    if (cleanPassportExpiry) passengerPatch.passport_expiry = cleanPassportExpiry;
    if (data.birthDate?.trim()) passengerPatch.birth_date = data.birthDate.trim();

    if (cleanEmail && cleanEmail.includes("@")) {
      await db
        .from("trip_passengers")
        .update(passengerPatch)
        .eq("store_id", data.storeId)
        .ilike("email", cleanEmail)
        .then(() => {});
    }

    return {
      success: true,
      scopedOnly: identity.authMode !== "account",
      syncedPassengers: Boolean(cleanEmail && cleanEmail.includes("@")),
    };
  });

export const saveBrandedAppClientDocumentFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      accessToken: z.string().optional().nullable(),
      title: z.string().trim().min(2).max(140),
      docType: z.string().trim().min(2).max(60),
      fileUrl: z
        .string()
        .trim()
        .refine((val) => isSafeHttpUrl(val), "URL do documento deve utilizar protocolo http(s)."),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) {
      throw new Error("Faça login para enviar documentos.");
    }

    const crmRow = await ensureScopedCrmCustomerRow(db, data.storeId, identity);
    const existingDocs = Array.isArray(crmRow.metadata.app_documents)
      ? crmRow.metadata.app_documents
      : [];

    const newDoc = {
      id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      title: data.title.trim(),
      doc_type: data.docType.trim(),
      file_url: data.fileUrl.trim(),
      status: "submitted",
      created_at: new Date().toISOString(),
    };

    const updatedDocs = [newDoc, ...existingDocs].slice(0, 30);
    const { error: docErr } = await db
      .from("customers_crm")
      .update({
        custom_fields: {
          ...crmRow.metadata,
          app_documents: updatedDocs,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", crmRow.id)
      .eq("store_id", data.storeId);

    if (docErr) {
      throw new Error("Não foi possível salvar o documento: " + docErr.message);
    }

    return { success: true, document: newDoc };
  });

export const removeBrandedAppClientDocumentFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      storeId: z.string().uuid(),
      accessToken: z.string().optional().nullable(),
      documentId: z.string().trim().min(1),
    }),
  )
  .handler(async ({ data }) => {
    const db = getServerClient();
    const identity = await resolveBrandedAppPortalIdentity(db, data.storeId, data.accessToken);
    if (!identity.authenticated) {
      throw new Error("Faça login para gerenciar documentos.");
    }

    const crmRow = await ensureScopedCrmCustomerRow(db, data.storeId, identity);
    const existingDocs = Array.isArray(crmRow.metadata.app_documents)
      ? crmRow.metadata.app_documents
      : [];

    const updatedDocs = existingDocs.filter((d: any) => String(d?.id) !== data.documentId);
    const { error: rmErr } = await db
      .from("customers_crm")
      .update({
        custom_fields: {
          ...crmRow.metadata,
          app_documents: updatedDocs,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", crmRow.id)
      .eq("store_id", data.storeId);

    if (rmErr) {
      throw new Error("Não foi possível remover o documento: " + rmErr.message);
    }

    return { success: true };
  });
