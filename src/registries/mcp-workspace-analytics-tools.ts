import { z } from "zod";
import type { McpToolRegistryEntry } from "./mcp-tool-types";
import {
  computeConversationVitality,
  computeLeadVitality,
  formatHumanElapsedDuration,
  isThreadExemptFromVitality,
} from "@/lib/conversation-vitality";
import { resolveKanbanStageSynonym } from "@/lib/niches/kanban-niche-taxonomy";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";

function clampLimit(raw: unknown, fallback = 30, max = 150): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.max(Math.round(n), 1), max);
}

function buildThreadVitalityArgs(t: any, slaTargetMap?: Map<string, number>) {
  const deptKey = String(t.department || "geral").trim().toLowerCase();
  const target = slaTargetMap?.get(deptKey) ?? slaTargetMap?.get("geral") ?? 15;
  return {
    status: t.status,
    threadType: t.thread_type,
    contextType: t.context_type,
    entityId: t.entity_id,
    isGroup: Boolean(t.metadata?.is_group),
    isChannel: Boolean(t.metadata?.is_channel),
    contactScope: t.metadata?.contact_scope ?? null,
    suppressLeadCapture: Boolean(t.metadata?.suppress_lead_capture),
    isMergedDuplicate: Boolean(
      t.metadata?.merged_into || t.metadata?.merged_into_thread_id || t.metadata?.is_merged_duplicate,
    ),
    lastCustomerMessageAt: t.last_customer_message_at,
    lastStaffReplyAt: t.last_staff_reply_at,
    lastMessageAt: t.last_message_at,
    isLastReplyStaff: typeof t.last_message_is_staff === "boolean" ? t.last_message_is_staff : null,
    responseTargetMinutes: target,
    vitalityAi: t.vitality_ai_summary || null,
    metadata: t.metadata || null,
  };
}

function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function computeFormulaCells(
  headers: string[],
  rows: (string | number)[][],
  summaryCols?: number[],
): (string | number)[] | null {
  if (!summaryCols || summaryCols.length === 0 || rows.length === 0) return null;
  const colSet = new Set(summaryCols.filter((c) => c >= 0 && c < headers.length));
  if (colSet.size === 0) return null;
  const totalRow: (string | number)[] = headers.map((_, idx) => {
    if (idx === 0) return "Total";
    if (!colSet.has(idx)) return "";
    let sum = 0;
    let numericCount = 0;
    for (const r of rows) {
      const val = r[idx];
      if (typeof val === "number" && Number.isFinite(val)) {
        sum += val;
        numericCount++;
      } else if (typeof val === "string") {
        const cleaned = val
          .replace(/[R$\s.]/g, "")
          .replace(",", ".");
        const parsed = Number(cleaned);
        if (cleaned !== "" && Number.isFinite(parsed)) {
          sum += parsed;
          numericCount++;
        }
      }
    }
    return numericCount > 0 ? Number(sum.toFixed(2)) : "";
  });
  return totalRow;
}

export const UNIVERSAL_WORKSPACE_MCP_TOOLS: Record<string, McpToolRegistryEntry> = {
  // ─── 1. VITALIDADE DE CONVERSAS & LEADS (ESQUECIDOS vs ESFRIANDO) ────────
  vitality_audit_forgotten_and_cooling: {
    name: "vitality_audit_forgotten_and_cooling",
    module: "vitality",
    description:
      "Audita conversas e leads da loja distinguindo quem parou de responder: clientes esquecidos/sem retorno da equipe versus leads esfriando/sem retorno do cliente. Exclui grupos, canais, equipe interna e encerrados.",
    tier: "store_staff",
    requiredScope: "store:chat:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      department: z.string().optional(),
      focus: z.enum(["all", "team_forgot", "client_cooling", "leads_only"]).default("all"),
      includeLeads: z.boolean().default(true),
      limit: z.number().int().min(1).max(150).default(50),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        department: { type: "string", description: "Filtro opcional de setor/fila (slug)" },
        focus: {
          type: "string",
          enum: ["all", "team_forgot", "client_cooling", "leads_only"],
          description: "all | team_forgot (equipe esqueceu) | client_cooling (cliente parou de responder) | leads_only",
        },
        includeLeads: { type: "boolean", description: "Incluir análise de leads do CRM em leads_crm" },
        limit: { type: "integer", description: "Máximo de itens detalhados por categoria (padrão 50)" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const limit = clampLimit(args.limit, 50, 150);
      const deptFilter = args.department?.trim().toLowerCase() || null;

      const [{ data: depts }, { data: rawThreads, error: threadErr }] = await Promise.all([
        ctx.supabase
          .from("chat_departments")
          .select("slug, name, sla_minutes")
          .eq("store_id", args.storeId),
        ctx.supabase
          .from("chat_threads")
          .select(
            "id, status, department, assigned_to_profile_id, lead_id, customer_id, guest_name, guest_phone, primary_phone_e164, thread_type, context_type, entity_id, tags, last_message_text, last_message_at, last_customer_message_at, last_staff_reply_at, last_message_is_staff, vitality_state, vitality_ai_summary, metadata, updated_at",
          )
          .eq("store_id", args.storeId)
          .neq("status", "archived")
          .order("last_message_at", { ascending: false })
          .limit(350),
      ]);

      if (threadErr) throw new Error(`Falha ao auditar vitalidade: ${threadErr.message}`);

      const deptSlaMap = new Map<string, number>();
      const deptNameMap = new Map<string, string>();
      for (const d of (depts as any[]) || []) {
        const slug = String(d.slug || "").trim().toLowerCase();
        if (!slug) continue;
        if (typeof d.sla_minutes === "number" && d.sla_minutes > 0) {
          deptSlaMap.set(slug, d.sla_minutes);
        }
        deptNameMap.set(slug, d.name || slug);
      }

      const teamForgot: any[] = [];
      const clientCooling: any[] = [];
      let exemptCount = 0;

      if (args.focus !== "leads_only") {
        for (const t of (rawThreads as any[]) || []) {
          const deptSlug = String(t.department || "geral").trim().toLowerCase();
          if (deptFilter && deptSlug !== deptFilter && deptNameMap.get(deptSlug)?.toLowerCase() !== deptFilter) {
            continue;
          }
          const vitInput = buildThreadVitalityArgs(t, deptSlaMap);
          if (isThreadExemptFromVitality(vitInput)) {
            exemptCount++;
            continue;
          }
          const v = computeConversationVitality(vitInput);
          const aiDiag = v.aiDiagnosis || t.vitality_ai_summary || null;
          if (aiDiag?.whoStopped === "naturally_closed") continue;

          const row = {
            threadId: t.id,
            leadId: t.lead_id || null,
            contactName: t.guest_name || t.primary_phone_e164 || t.guest_phone || "Contato WhatsApp",
            phone: t.primary_phone_e164 || t.guest_phone || null,
            department: deptNameMap.get(deptSlug) || t.department || "Geral",
            status: t.status,
            vitalityState: v.state,
            badge: v.badgeLabel || v.state,
            whoStopped: v.owner === "team" ? "Equipe não respondeu" : v.owner === "client" ? "Cliente parou de responder" : "Equilibrado",
            elapsedLabel: v.elapsedLabel,
            elapsedMinutes: v.elapsedMinutes,
            lastMessagePreview: t.last_message_text ? String(t.last_message_text).slice(0, 140) : null,
            lastMessageAt: t.last_message_at,
            aiSummary: aiDiag?.reason || null,
            suggestedNextStep: aiDiag?.suggestedNextStep || null,
          };

          if (v.isTeamForgot || v.isTeamDelayed) {
            teamForgot.push(row);
          } else if (v.isLeadCooling || v.isClientNoReturn) {
            clientCooling.push(row);
          }
        }
      }

      teamForgot.sort((a, b) => b.elapsedMinutes - a.elapsedMinutes);
      clientCooling.sort((a, b) => b.elapsedMinutes - a.elapsedMinutes);

      const staleLeads: any[] = [];
      if (args.includeLeads) {
        const { data: rawLeads } = await ctx.supabase
          .from("leads_crm")
          .select(
            "id, full_name, title, phone, status, pipeline_stage, assigned_to, estimated_value_cents, destination, source, follow_up_at, last_contacted_at, staleness_status, custom_fields, created_at, updated_at",
          )
          .eq("store_id", args.storeId)
          .order("updated_at", { ascending: false })
          .limit(250);

        for (const lead of (rawLeads as any[]) || []) {
          if (lead.custom_fields?.ignored_as_non_lead === true) continue;
          const lv = computeLeadVitality({
            status: lead.status,
            pipeline_stage: lead.pipeline_stage,
            staleness_status: lead.staleness_status,
            last_contacted_at: lead.last_contacted_at,
            follow_up_at: lead.follow_up_at,
            created_at: lead.created_at,
            updated_at: lead.updated_at,
            custom_fields: lead.custom_fields,
          });
          if (lv.state === "terminal" || lv.state === "healthy") continue;
          staleLeads.push({
            leadId: lead.id,
            name: lead.full_name || lead.title || "Lead",
            phone: lead.phone || null,
            stage: lead.custom_fields?.kanban_stage_key || lead.pipeline_stage || lead.status,
            vitalityState: lv.state,
            label: lv.label,
            daysInactive: lv.daysInactive,
            hoursInactive: lv.hoursInactive,
            estimatedValueBrl: Number(((lead.estimated_value_cents || 0) / 100).toFixed(2)),
            source: lead.source || null,
          });
        }
        staleLeads.sort((a, b) => b.hoursInactive - a.hoursInactive);
      }

      const filteredTeamForgot = args.focus === "client_cooling" || args.focus === "leads_only" ? [] : teamForgot.slice(0, limit);
      const filteredClientCooling = args.focus === "team_forgot" || args.focus === "leads_only" ? [] : clientCooling.slice(0, limit);

      const suggestedTableHeaders = [
        "Cliente",
        "Telefone",
        "Setor / Estágio",
        "Quem Parou",
        "Tempo Sem Resposta",
        "Última Mensagem / Contexto",
      ];
      const combinedForTable = [
        ...filteredTeamForgot.map((i) => [
          i.contactName,
          i.phone || "-",
          i.department,
          "Equipe esqueceu",
          i.elapsedLabel || `${i.elapsedMinutes}m`,
          i.lastMessagePreview || "-",
        ]),
        ...filteredClientCooling.map((i) => [
          i.contactName,
          i.phone || "-",
          i.department,
          i.badge || "Lead esfriando",
          i.elapsedLabel || `${i.elapsedMinutes}m`,
          i.lastMessagePreview || "-",
        ]),
      ].slice(0, limit);

      return {
        storeId: args.storeId,
        summary: {
          teamForgotTotal: teamForgot.length,
          clientCoolingTotal: clientCooling.length,
          staleLeadsTotal: staleLeads.length,
          exemptConversationsIgnored: exemptCount,
        },
        teamForgot: filteredTeamForgot,
        clientCooling: filteredClientCooling,
        staleLeads: staleLeads.slice(0, limit),
        tableReady: {
          title: "Auditoria de Vitalidade — Conversas Esquecidas e Leads Esfriando",
          headers: suggestedTableHeaders,
          rows: combinedForTable,
        },
      };
    },
  },

  vitality_diagnose_conversations_ai: {
    name: "vitality_diagnose_conversations_ai",
    module: "vitality",
    description:
      "Lê o histórico real de mensagens das conversas selecionadas/críticas e usa IA para classificar quem parou de responder (team_forgot, client_stopped, client_asked_wait, naturally_closed), sugerir próxima ação e gravar na thread.",
    tier: "store_staff",
    requiredScope: "store:chat:write",
    permission: { action: "update", resource: "customers" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      threadIds: z.array(z.string().uuid()).max(20).optional(),
      maxThreads: z.number().int().min(1).max(20).default(10),
      useAi: z.boolean().default(true),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        threadIds: { type: "array", items: { type: "string" }, description: "IDs opcionais de conversas específicas" },
        maxThreads: { type: "integer", description: "Quantidade máxima de conversas a diagnosticar (máx 20)" },
        useAi: { type: "boolean", description: "Usar diagnóstico semântico por IA com fallback determinístico (padrão true)" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const { diagnoseConversationVitalityWithAi } = await import(
        "@/services/conversation-vitality-ai.server"
      );
      const res = await diagnoseConversationVitalityWithAi(ctx.supabase, {
        storeId: args.storeId,
        threadIds: args.threadIds,
        maxThreads: args.maxThreads || 10,
        useAi: args.useAi !== false,
        persistToThreads: true,
      });

      return {
        storeId: args.storeId,
        analyzedCount: res.analyzedCount,
        usedAiCount: res.usedAiCount,
        items: res.items.map((item) => ({
          threadId: item.threadId,
          contactName: item.contactName,
          phone: item.phone,
          department: item.department,
          badgeLabel: item.badgeLabel,
          elapsedLabel: item.elapsedLabel,
          whoStopped: item.aiDiagnosis.whoStopped,
          urgency: item.aiDiagnosis.urgency,
          reason: item.aiDiagnosis.reason,
          suggestedNextStep: item.aiDiagnosis.suggestedNextStep,
          suggestedFollowUpMessage: item.aiDiagnosis.suggestedFollowUpMessage || null,
          source: item.aiDiagnosis.analysisSource || "deterministic_rules",
        })),
      };
    },
  },

  // ─── 2. SETORES DE ATENDIMENTO, FILAS, ATENDENTES & CONVERSAS ────────────
  attendance_get_sector_overview: {
    name: "attendance_get_sector_overview",
    module: "attendance",
    description:
      "Mede desempenho e filas de todos os setores/departamentos de atendimento (ou de um setor específico): conversas abertas, esquecidas pela equipe, leads esfriando, atendentes online e carga individual.",
    tier: "store_staff",
    requiredScope: "store:chat:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      departmentSlugOrName: z.string().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        departmentSlugOrName: { type: "string", description: "Nome ou slug opcional de um setor específico (ex: 'suporte', 'vendas', 'financeiro')" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const targetFilter = args.departmentSlugOrName?.trim().toLowerCase() || null;

      const [{ data: depts }, { data: members }, { data: rawThreads, error: tErr }] = await Promise.all([
        ctx.supabase
          .from("chat_departments")
          .select("id, slug, name, is_active, sla_minutes, idle_overflow_minutes, routing_mode, fallback_sector_slug")
          .eq("store_id", args.storeId),
        ctx.supabase
          .from("workspace_members")
          .select("id, profile_id, role, is_active, department_id, default_department_slug, is_attendance_agent, attendance_presence, max_concurrent_chats, profiles:profiles(id, full_name, phone)")
          .eq("store_id", args.storeId)
          .eq("is_active", true),
        ctx.supabase
          .from("chat_threads")
          .select(
            "id, status, department, assigned_to_profile_id, thread_type, context_type, entity_id, last_message_at, last_customer_message_at, last_staff_reply_at, last_message_is_staff, vitality_ai_summary, metadata",
          )
          .eq("store_id", args.storeId)
          .neq("status", "archived")
          .limit(500),
      ]);

      if (tErr) throw new Error(`Falha ao carregar setores: ${tErr.message}`);

      const deptMap = new Map<
        string,
        {
          slug: string;
          name: string;
          isActive: boolean;
          targetReplyMinutes: number;
          routingMode: string | null;
          openThreads: number;
          teamForgotCount: number;
          teamDelayedCount: number;
          clientCoolingCount: number;
          unassignedCount: number;
          agentsCount: number;
          onlineAgentsCount: number;
        }
      >();

      for (const d of (depts as any[]) || []) {
        const slug = String(d.slug || "").trim().toLowerCase();
        if (!slug) continue;
        deptMap.set(slug, {
          slug,
          name: d.name || slug,
          isActive: d.is_active !== false,
          targetReplyMinutes: Number(d.sla_minutes || 15),
          routingMode: d.routing_mode || null,
          openThreads: 0,
          teamForgotCount: 0,
          teamDelayedCount: 0,
          clientCoolingCount: 0,
          unassignedCount: 0,
          agentsCount: 0,
          onlineAgentsCount: 0,
        });
      }

      if (!deptMap.has("geral")) {
        deptMap.set("geral", {
          slug: "geral",
          name: "Atendimento Geral",
          isActive: true,
          targetReplyMinutes: 15,
          routingMode: "manual",
          openThreads: 0,
          teamForgotCount: 0,
          teamDelayedCount: 0,
          clientCoolingCount: 0,
          unassignedCount: 0,
          agentsCount: 0,
          onlineAgentsCount: 0,
        });
      }

      const slaMap = new Map<string, number>();
      for (const [slug, val] of deptMap.entries()) {
        slaMap.set(slug, val.targetReplyMinutes);
      }

      const agentStatsMap = new Map<
        string,
        {
          profileId: string;
          name: string;
          role: string;
          department: string;
          presence: string;
          activeChats: number;
          teamForgotChats: number;
          clientCoolingChats: number;
        }
      >();

      for (const m of (members as any[]) || []) {
        const slug = String(m.default_department_slug || "geral").trim().toLowerCase();
        const deptEntry = deptMap.get(slug);
        if (deptEntry && m.is_attendance_agent !== false) {
          deptEntry.agentsCount++;
          if (String(m.attendance_presence || "").toLowerCase() === "online") {
            deptEntry.onlineAgentsCount++;
          }
        }
        if (m.profile_id) {
          agentStatsMap.set(m.profile_id, {
            profileId: m.profile_id,
            name: m.profiles?.full_name || "Atendente",
            role: m.role,
            department: deptMap.get(slug)?.name || slug,
            presence: m.attendance_presence || "offline",
            activeChats: 0,
            teamForgotChats: 0,
            clientCoolingChats: 0,
          });
        }
      }

      for (const t of (rawThreads as any[]) || []) {
        const vitArgs = buildThreadVitalityArgs(t, slaMap);
        if (isThreadExemptFromVitality(vitArgs)) continue;
        const v = computeConversationVitality(vitArgs);
        const slug = String(t.department || "geral").trim().toLowerCase();
        if (!deptMap.has(slug)) {
          deptMap.set(slug, {
            slug,
            name: t.department || slug,
            isActive: true,
            targetReplyMinutes: 15,
            routingMode: null,
            openThreads: 0,
            teamForgotCount: 0,
            teamDelayedCount: 0,
            clientCoolingCount: 0,
            unassignedCount: 0,
            agentsCount: 0,
            onlineAgentsCount: 0,
          });
        }
        const bucket = deptMap.get(slug)!;
        bucket.openThreads++;
        if (!t.assigned_to_profile_id) bucket.unassignedCount++;
        if (v.isTeamForgot) bucket.teamForgotCount++;
        else if (v.isTeamDelayed) bucket.teamDelayedCount++;
        if (v.isLeadCooling || v.isClientNoReturn) bucket.clientCoolingCount++;

        if (t.assigned_to_profile_id && agentStatsMap.has(t.assigned_to_profile_id)) {
          const ag = agentStatsMap.get(t.assigned_to_profile_id)!;
          ag.activeChats++;
          if (v.isTeamForgot || v.isTeamDelayed) ag.teamForgotChats++;
          if (v.isLeadCooling || v.isClientNoReturn) ag.clientCoolingChats++;
        }
      }

      let sectors = Array.from(deptMap.values());
      if (targetFilter) {
        sectors = sectors.filter(
          (s) => s.slug.includes(targetFilter) || s.name.toLowerCase().includes(targetFilter),
        );
      }

      let agents = Array.from(agentStatsMap.values());
      if (targetFilter) {
        agents = agents.filter((a) => a.department.toLowerCase().includes(targetFilter));
      }

      return {
        storeId: args.storeId,
        sectorCount: sectors.length,
        sectors,
        agents,
      };
    },
  },

  attendance_get_thread_conversation: {
    name: "attendance_get_thread_conversation",
    module: "attendance",
    description:
      "Lê os metadados de uma conversa do WhatsApp/chat e suas últimas mensagens reais (excluindo notas sigilosas apenas se solicitado) junto com o diagnóstico de vitalidade.",
    tier: "store_staff",
    requiredScope: "store:chat:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      threadId: z.string().uuid(),
      limit: z.number().int().min(1).max(60).default(25),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        threadId: { type: "string", description: "UUID da conversa (chat_threads)" },
        limit: { type: "integer", description: "Quantidade de mensagens recentes (padrão 25, máx 60)" },
      },
      required: ["storeId", "threadId"],
    },
    handler: async (ctx, args) => {
      const limit = clampLimit(args.limit, 25, 60);
      const [{ data: thread, error: tErr }, { data: msgs, error: mErr }] = await Promise.all([
        ctx.supabase
          .from("chat_threads")
          .select(
            "id, store_id, status, department, assigned_to_profile_id, lead_id, customer_id, guest_name, primary_phone_e164, thread_type, context_type, entity_id, last_message_at, last_customer_message_at, last_staff_reply_at, last_message_is_staff, vitality_state, vitality_ai_summary, metadata",
          )
          .eq("id", args.threadId)
          .eq("store_id", args.storeId)
          .maybeSingle(),
        ctx.supabase
          .from("chat_messages")
          .select("id, is_staff_reply, is_internal, message, message_type, created_at, payload")
          .eq("thread_id", args.threadId)
          .order("created_at", { ascending: false })
          .limit(limit),
      ]);

      if (tErr) throw new Error(tErr.message);
      if (!thread) throw new Error(`Conversa "${args.threadId}" não encontrada nesta loja.`);
      if (mErr) throw new Error(mErr.message);

      const vitality = computeConversationVitality(buildThreadVitalityArgs(thread));
      return {
        threadId: thread.id,
        contactName: thread.guest_name || thread.primary_phone_e164 || "Contato",
        phone: thread.primary_phone_e164 || null,
        department: thread.department || "geral",
        status: thread.status,
        leadId: thread.lead_id || null,
        vitality,
        messages: ([...(msgs || [])].reverse()).map((m: any) => ({
          id: m.id,
          sender: m.is_internal || m.payload?.is_internal ? "Nota Interna" : m.is_staff_reply ? "Equipe" : "Cliente",
          type: m.message_type || "text",
          text: m.message || `[${m.message_type || "mídia"}]`,
          createdAt: m.created_at,
        })),
      };
    },
  },

  attendance_transfer_or_assign_thread: {
    name: "attendance_transfer_or_assign_thread",
    module: "attendance",
    description:
      "Transfere uma conversa para outro setor/departamento, atribui a um atendente ou atualiza o status da conversa (open, pending, resolved, closed).",
    tier: "store_staff",
    requiredScope: "store:chat:write",
    permission: { action: "update", resource: "customers" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      threadId: z.string().uuid(),
      departmentSlug: z.string().min(1).optional(),
      assignedToProfileId: z.string().uuid().nullable().optional(),
      status: z.enum(["open", "pending", "resolved", "closed"]).optional(),
      internalNote: z.string().max(400).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        threadId: { type: "string", description: "UUID da conversa" },
        departmentSlug: { type: "string", description: "Slug do setor destino" },
        assignedToProfileId: { type: "string", description: "UUID do atendente responsável (ou null para liberar)" },
        status: { type: "string", enum: ["open", "pending", "resolved", "closed"] },
        internalNote: { type: "string", description: "Nota interna opcional registrando o motivo da ação" },
      },
      required: ["storeId", "threadId"],
    },
    handler: async (ctx, args) => {
      const patch: Record<string, any> = { updated_at: new Date().toISOString() };
      if (args.departmentSlug) patch.department = args.departmentSlug.trim().toLowerCase();
      if (args.assignedToProfileId !== undefined) patch.assigned_to_profile_id = args.assignedToProfileId;
      if (args.status) patch.status = args.status;

      const { data: updated, error } = await ctx.supabase
        .from("chat_threads")
        .update(patch)
        .eq("id", args.threadId)
        .eq("store_id", args.storeId)
        .select("id, department, assigned_to_profile_id, status")
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!updated) throw new Error(`Conversa "${args.threadId}" não encontrada nesta loja.`);

      if (args.internalNote?.trim()) {
        const { error: msgErr } = await ctx.supabase.from("chat_messages").insert({
          thread_id: args.threadId,
          sender_id: ctx.identity?.id || null,
          is_staff_reply: true,
          is_internal: true,
          message_type: "text",
          message: `[Copilot MCP] ${args.internalNote.trim()}`,
          payload: { is_internal: true, source: "copilot_mcp", store_id: args.storeId },
        });
        if (msgErr) throw new Error(`Conversa atualizada, mas falha ao gravar nota interna: ${msgErr.message}`);
      }

      return { success: true, thread: updated };
    },
  },

  // ─── 3. CRM, PIPELINES, ESTÁGIOS & CLIENTES ──────────────────────────────
  crm_list_leads: {
    name: "crm_list_leads",
    module: "crm",
    description:
      "Lista leads e oportunidades do funil CRM da loja com estágio real (custom_fields.kanban_stage_key/pipeline_stage/status), valor estimado, temperatura/vitalidade e totais por coluna do Kanban.",
    tier: "store_staff",
    requiredScope: "store:crm:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      stage: z.string().optional(),
      search: z.string().optional(),
      vitalityFilter: z.enum(["all", "forgotten", "cooling", "cold"]).default("all"),
      includeIgnored: z.boolean().default(false),
      limit: z.number().int().min(1).max(150).default(50),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        stage: { type: "string", description: "Filtro opcional por estágio ou nome da coluna do Kanban" },
        search: { type: "string", description: "Busca por nome, telefone, título ou destino/interesse" },
        vitalityFilter: { type: "string", enum: ["all", "forgotten", "cooling", "cold"] },
        includeIgnored: { type: "boolean", description: "Incluir contatos ocultados/ignorados do funil comercial" },
        limit: { type: "integer", description: "Máximo de leads retornados (padrão 50, máx 150)" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const limit = clampLimit(args.limit, 50, 150);
      const [{ data: stageCfgRows }, { data: rawLeads, error }] = await Promise.all([
        ctx.supabase
          .from("kanban_stage_configs")
          .select("stage_key, title, purpose, module")
          .eq("store_id", args.storeId),
        ctx.supabase
          .from("leads_crm")
          .select(
            "id, full_name, title, phone, email, status, pipeline_stage, assigned_to, owner_id, source, estimated_value_cents, destination, interest_type, follow_up_at, last_contacted_at, staleness_status, custom_fields, created_at, updated_at",
          )
          .eq("store_id", args.storeId)
          .order("updated_at", { ascending: false })
          .limit(350),
      ]);

      if (error) throw new Error(`Falha ao listar leads CRM: ${error.message}`);

      const stageTitleByKey = new Map<string, string>();
      for (const s of (stageCfgRows as any[]) || []) {
        if (s.stage_key) stageTitleByKey.set(String(s.stage_key).toLowerCase(), s.title || s.stage_key);
      }

      const stageFilterNorm = args.stage?.trim().toLowerCase() || null;
      const searchNorm = args.search?.trim().toLowerCase() || null;

      const stageCounts: Record<string, { count: number; totalValueBrl: number }> = {};
      const matched: any[] = [];
      let pipelineValueCents = 0;

      for (const lead of (rawLeads as any[]) || []) {
        const isIgnored = lead.custom_fields?.ignored_as_non_lead === true;
        if (isIgnored && !args.includeIgnored) continue;

        const stageKey = String(lead.custom_fields?.kanban_stage_key || lead.pipeline_stage || lead.status || "new");
        const stageLabel = stageTitleByKey.get(stageKey.toLowerCase()) || stageKey;
        const lv = computeLeadVitality({
          status: lead.status,
          pipeline_stage: lead.pipeline_stage,
          staleness_status: lead.staleness_status,
          last_contacted_at: lead.last_contacted_at,
          follow_up_at: lead.follow_up_at,
          created_at: lead.created_at,
          updated_at: lead.updated_at,
          custom_fields: lead.custom_fields,
        });

        if (stageFilterNorm) {
          const hitKey = stageKey.toLowerCase().includes(stageFilterNorm);
          const hitLabel = stageLabel.toLowerCase().includes(stageFilterNorm);
          if (!hitKey && !hitLabel) continue;
        }
        if (searchNorm) {
          const hay = `${lead.full_name || ""} ${lead.title || ""} ${lead.phone || ""} ${lead.destination || ""} ${lead.interest_type || ""}`.toLowerCase();
          if (!hay.includes(searchNorm)) continue;
        }
        if (args.vitalityFilter === "forgotten" && !lv.isTeamForgot && lv.state !== "followup_overdue") continue;
        if (args.vitalityFilter === "cooling" && lv.state !== "lead_cooling" && lv.state !== "client_no_return") continue;
        if (args.vitalityFilter === "cold" && !lv.isCold) continue;

        const cents = Number(lead.estimated_value_cents || 0);
        pipelineValueCents += cents;
        if (!stageCounts[stageLabel]) stageCounts[stageLabel] = { count: 0, totalValueBrl: 0 };
        stageCounts[stageLabel].count++;
        stageCounts[stageLabel].totalValueBrl = Number(
          (stageCounts[stageLabel].totalValueBrl + cents / 100).toFixed(2),
        );

        if (matched.length < limit) {
          matched.push({
            leadId: lead.id,
            name: lead.full_name || lead.title || "Lead sem nome",
            phone: lead.phone || null,
            stageKey,
            stageLabel,
            estimatedValueBrl: Number((cents / 100).toFixed(2)),
            source: lead.source || null,
            vitalityLabel: lv.label || "Em dia",
            daysInactive: lv.daysInactive,
            destinationOrInterest: lead.destination || lead.interest_type || null,
            updatedAt: lead.updated_at,
          });
        }
      }

      return {
        storeId: args.storeId,
        totalMatched: Object.values(stageCounts).reduce((acc, s) => acc + s.count, 0),
        totalPipelineBrl: Number((pipelineValueCents / 100).toFixed(2)),
        byStage: stageCounts,
        leads: matched,
      };
    },
  },

  crm_update_lead_stage_or_details: {
    name: "crm_update_lead_stage_or_details",
    module: "crm",
    description:
      "Move um lead para qualquer estágio do Kanban (com persistência tripla segura de status, pipeline_stage e custom_fields.kanban_stage_key) ou ignora/oculta contato não-comercial do funil.",
    tier: "store_staff",
    requiredScope: "store:crm:write",
    permission: { action: "update", resource: "customers" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      leadId: z.string().uuid(),
      targetStage: z.string().optional(),
      ignoreAsNonLead: z.boolean().optional(),
      ignoreReason: z.string().max(240).optional(),
      notesAppend: z.string().max(500).optional(),
      estimatedValueBrl: z.number().min(0).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        leadId: { type: "string", description: "UUID do lead em leads_crm" },
        targetStage: { type: "string", description: "Chave ou nome do estágio destino no Kanban" },
        ignoreAsNonLead: { type: "boolean", description: "Se true, oculta o contato do funil comercial sem apagar conversas WhatsApp" },
        ignoreReason: { type: "string", description: "Motivo da ocultação (ex: 'Equipe interna', 'Fornecedor')" },
        notesAppend: { type: "string", description: "Observação adicional salva nas notas do lead" },
        estimatedValueBrl: { type: "number", description: "Valor estimado em R$" },
      },
      required: ["storeId", "leadId"],
    },
    handler: async (ctx, args) => {
      const [{ data: lead, error: leadErr }, { data: stageRows }, { data: storeRow }] = await Promise.all([
        ctx.supabase
          .from("leads_crm")
          .select("id, full_name, status, pipeline_stage, notes, custom_fields, estimated_value_cents")
          .eq("id", args.leadId)
          .eq("store_id", args.storeId)
          .maybeSingle(),
        ctx.supabase
          .from("kanban_stage_configs")
          .select("stage_key, title, purpose, sort_order, is_visible, module")
          .eq("store_id", args.storeId)
          .order("sort_order", { ascending: true }),
        ctx.supabase
          .from("stores")
          .select("primary_niche_id, settings")
          .eq("id", args.storeId)
          .maybeSingle(),
      ]);

      if (leadErr) throw new Error(leadErr.message);
      if (!lead) throw new Error(`Lead "${args.leadId}" não pertence à loja ${args.storeId}.`);

      const now = new Date().toISOString();
      const cf = { ...((lead.custom_fields as Record<string, any>) || {}) };
      const patch: Record<string, any> = { updated_at: now };

      if (args.ignoreAsNonLead === true) {
        cf.ignored_as_non_lead = true;
        cf.ignored_at = now;
        cf.ignored_reason = args.ignoreReason?.trim() || "Ocultado via Copilot";
        patch.status = "lost";
        patch.pipeline_stage = "archived_non_lead";
      } else if (args.targetStage?.trim()) {
        delete cf.ignored_as_non_lead;
        const stages = ((stageRows as any[]) || []).filter((s) => s.is_visible !== false);
        const resolved = resolveKanbanStageSynonym(args.targetStage.trim(), stages, storeRow || undefined);
        cf.kanban_stage_key = resolved.matchedStageKey;
        cf.kanban_stage_purpose = resolved.purpose;
        cf.kanban_stage_updated_at = now;
        patch.status = resolved.matchedStageKey;
        patch.pipeline_stage = resolved.matchedStageKey;
        patch.last_contacted_at = now;

        await (ctx.supabase.rpc as any)("persist_lead_move", {
          _lead_id: args.leadId,
          _to_status: resolved.matchedStageKey,
          _reordered_ids: [],
          _store_id: args.storeId,
        }).then(() => null, () => null);
      }

      if (typeof args.estimatedValueBrl === "number" && Number.isFinite(args.estimatedValueBrl)) {
        patch.estimated_value_cents = Math.round(args.estimatedValueBrl * 100);
      }
      if (args.notesAppend?.trim()) {
        const prefix = lead.notes ? `${lead.notes}\n` : "";
        patch.notes = `${prefix}[Copilot] ${args.notesAppend.trim()}`;
      }

      patch.custom_fields = cf;

      let { error: upErr } = await ctx.supabase
        .from("leads_crm")
        .update(patch)
        .eq("id", args.leadId)
        .eq("store_id", args.storeId);

      if (upErr && /pipeline_stage|column/i.test(upErr.message || "")) {
        delete patch.pipeline_stage;
        ({ error: upErr } = await ctx.supabase
          .from("leads_crm")
          .update(patch)
          .eq("id", args.leadId)
          .eq("store_id", args.storeId));
      }

      if (upErr) throw new Error(`Falha ao atualizar lead: ${upErr.message}`);

      return {
        success: true,
        leadId: args.leadId,
        name: lead.full_name,
        stageKey: cf.kanban_stage_key || patch.pipeline_stage || patch.status || lead.status,
        ignoredAsNonLead: Boolean(cf.ignored_as_non_lead),
      };
    },
  },

  crm_search_customers: {
    name: "crm_search_customers",
    module: "crm",
    description:
      "Pesquisa clientes cadastrados na carteira (customers_crm) por nome, telefone, e-mail ou estágio RFV, com total de pedidos e LTV.",
    tier: "store_staff",
    requiredScope: "store:crm:read",
    permission: { action: "read", resource: "customers" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      search: z.string().optional(),
      rfvStage: z.string().optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        search: { type: "string", description: "Nome, telefone ou e-mail do cliente" },
        rfvStage: { type: "string", description: "Segmento RFV (ex: vip, at_risk, champion)" },
        limit: { type: "integer", description: "Limite de resultados (padrão 30, máx 100)" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const limit = clampLimit(args.limit, 30, 100);
      let query = ctx.supabase
        .from("customers_crm")
        .select("id, full_name, name, phone, email, status, channel, total_orders, total_spent_cents, last_order_at, rfv_score, rfv_stage, tags, created_at")
        .eq("store_id", args.storeId)
        .order("last_order_at", { ascending: false, nullsFirst: false })
        .limit(200);

      if (args.rfvStage) query = query.eq("rfv_stage", args.rfvStage);

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      const q = args.search?.trim().toLowerCase() || "";
      const filtered = ((data as any[]) || []).filter((c) => {
        if (!q) return true;
        return `${c.full_name || ""} ${c.name || ""} ${c.phone || ""} ${c.email || ""}`.toLowerCase().includes(q);
      });

      return {
        storeId: args.storeId,
        count: filtered.length,
        customers: filtered.slice(0, limit).map((c) => ({
          customerId: c.id,
          name: c.full_name || c.name || "Cliente",
          phone: c.phone || null,
          email: c.email || null,
          rfvStage: c.rfv_stage || null,
          rfvScore: c.rfv_score ?? null,
          totalOrders: Number(c.total_orders || 0),
          totalSpentBrl: Number(((c.total_spent_cents || 0) / 100).toFixed(2)),
          lastOrderAt: c.last_order_at,
        })),
      };
    },
  },

  // ─── 4. SUPORTE & CHAMADOS (HELP DESK + APP CLIENTE) ────────────────────
  support_get_tickets_overview: {
    name: "support_get_tickets_overview",
    module: "support",
    description:
      "Consolida dados completos do setor de suporte: chamados internos/operacionais (operator_support_tickets) e chamados de clientes/App (store_support_tickets), incluindo status, prioridades, prazos vencidos, CSAT e listagem filtrável.",
    tier: "store_staff",
    requiredScope: "store:support:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      status: z.enum(["all", "open", "in_progress", "waiting_customer", "resolved", "closed"]).default("all"),
      priority: z.enum(["all", "low", "normal", "high", "urgent"]).default("all"),
      limit: z.number().int().min(1).max(100).default(40),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        status: { type: "string", enum: ["all", "open", "in_progress", "waiting_customer", "resolved", "closed"] },
        priority: { type: "string", enum: ["all", "low", "normal", "high", "urgent"] },
        limit: { type: "integer", description: "Máximo de chamados retornados (padrão 40)" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const limit = clampLimit(args.limit, 40, 100);
      const [{ data: opTickets, error: opErr }, { data: storeTickets, error: stErr }] = await Promise.all([
        ctx.supabase
          .from("operator_support_tickets")
          .select(
            "id, ticket_code, ticket_number, subject, category, status, priority, channel, customer_name, customer_phone, assigned_to_profile_id, sla_due_at, first_responded_at, resolved_at, created_at, updated_at",
          )
          .eq("store_id", args.storeId)
          .order("updated_at", { ascending: false })
          .limit(250),
        ctx.supabase
          .from("store_support_tickets")
          .select(
            "id, ticket_code, ticket_type, title, status, priority, channel, customer_profile_id, order_id, refund_amount_cents, csat_score, created_at, updated_at",
          )
          .eq("store_id", args.storeId)
          .order("updated_at", { ascending: false })
          .limit(150),
      ]);

      if (opErr) throw new Error(`Falha ao consultar suporte operacional: ${opErr.message}`);
      if (stErr && !/does not exist|relation/i.test(stErr.message || "")) {
        throw new Error(`Falha ao consultar chamados do portal do cliente: ${stErr.message}`);
      }

      const combined = [
        ...((opTickets as any[]) || []).map((t) => ({
          id: t.id,
          source: "helpdesk_operacional",
          code: t.ticket_code || (t.ticket_number ? `#${t.ticket_number}` : t.id.slice(0, 8)),
          title: t.subject,
          category: t.category || "geral",
          status: t.status,
          priority: t.priority || "normal",
          channel: t.channel || "web_portal",
          customerName: t.customer_name || null,
          dueAt: t.sla_due_at || null,
          csatScore: null as number | null,
          createdAt: t.created_at,
        })),
        ...((storeTickets as any[]) || []).map((t) => ({
          id: t.id,
          source: "portal_cliente",
          code: t.ticket_code || t.id.slice(0, 8),
          title: t.title,
          category: t.ticket_type || "suporte",
          status: t.status,
          priority: t.priority || "normal",
          channel: t.channel || "official_app",
          customerName: null,
          dueAt: null as string | null,
          csatScore: typeof t.csat_score === "number" ? t.csat_score : null,
          createdAt: t.created_at,
        })),
      ];

      const nowMs = Date.now();
      const filtered = combined.filter((item) => {
        if (args.status !== "all" && item.status !== args.status) return false;
        if (args.priority !== "all" && item.priority !== args.priority) return false;
        return true;
      });

      const openCount = combined.filter((i) => !["resolved", "closed"].includes(i.status)).length;
      const overdueCount = combined.filter(
        (i) => !["resolved", "closed"].includes(i.status) && i.dueAt && Date.parse(i.dueAt) < nowMs,
      ).length;
      const csatValues = combined.map((i) => i.csatScore).filter((n): n is number => typeof n === "number");
      const avgCsat =
        csatValues.length > 0
          ? Number((csatValues.reduce((a, b) => a + b, 0) / csatValues.length).toFixed(2))
          : null;

      return {
        storeId: args.storeId,
        summary: {
          totalTickets: combined.length,
          openOrActive: openCount,
          resolvedOrClosed: combined.length - openCount,
          overdueResponseCount: overdueCount,
          urgentOpenCount: combined.filter((i) => !["resolved", "closed"].includes(i.status) && i.priority === "urgent").length,
          averageCsat: avgCsat,
          csatResponsesCount: csatValues.length,
        },
        tickets: filtered.slice(0, limit),
      };
    },
  },

  support_create_or_update_ticket: {
    name: "support_create_or_update_ticket",
    module: "support",
    description: "Cria um novo chamado de suporte ou atualiza status, prioridade ou responsável de um chamado existente.",
    tier: "store_staff",
    requiredScope: "store:support:write",
    permission: { action: "update", resource: "orders" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      action: z.enum(["create", "update"]),
      ticketId: z.string().uuid().optional(),
      subject: z.string().min(3).max(160).optional(),
      category: z.string().optional(),
      priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
      status: z.enum(["open", "in_progress", "waiting_customer", "resolved", "closed"]).optional(),
      customerName: z.string().optional(),
      customerPhone: z.string().optional(),
      assignedToProfileId: z.string().uuid().nullable().optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        action: { type: "string", enum: ["create", "update"] },
        ticketId: { type: "string", description: "UUID do chamado (obrigatório quando action=update)" },
        subject: { type: "string", description: "Título/Assunto do chamado (obrigatório quando action=create)" },
        category: { type: "string" },
        priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
        status: { type: "string", enum: ["open", "in_progress", "waiting_customer", "resolved", "closed"] },
        customerName: { type: "string" },
        customerPhone: { type: "string" },
        assignedToProfileId: { type: "string", nullable: true },
      },
      required: ["storeId", "action"],
    },
    handler: async (ctx, args) => {
      if (args.action === "create") {
        if (!args.subject?.trim()) throw new Error("Assunto obrigatório para abrir chamado.");
        const code = `TKT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        const { data, error } = await ctx.supabase
          .from("operator_support_tickets")
          .insert({
            store_id: args.storeId,
            created_by_profile_id: ctx.identity?.id || null,
            ticket_code: code,
            subject: args.subject.trim(),
            category: args.category || "other",
            priority: args.priority || "normal",
            status: args.status || "open",
            customer_name: args.customerName || null,
            customer_phone: args.customerPhone || null,
            assigned_to_profile_id: args.assignedToProfileId || null,
          })
          .select("id, ticket_code, subject, status, priority, created_at")
          .single();

        if (error) throw new Error(error.message);
        return { success: true, ticket: data };
      }

      if (!args.ticketId) throw new Error("ticketId obrigatório para atualizar chamado.");
      const patch: Record<string, any> = { updated_at: new Date().toISOString() };
      if (args.status) {
        patch.status = args.status;
        if (args.status === "resolved" || args.status === "closed") {
          patch.resolved_at = new Date().toISOString();
        }
      }
      if (args.priority) patch.priority = args.priority;
      if (args.assignedToProfileId !== undefined) patch.assigned_to_profile_id = args.assignedToProfileId;

      const { data, error } = await ctx.supabase
        .from("operator_support_tickets")
        .update(patch)
        .eq("id", args.ticketId)
        .eq("store_id", args.storeId)
        .select("id, ticket_code, subject, status, priority, updated_at")
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) throw new Error(`Chamado "${args.ticketId}" não pertence à loja ${args.storeId}.`);
      return { success: true, ticket: data };
    },
  },

  // ─── 5. VENDAS, RECEITAS, FINANCEIRO & COMISSÕES ──────────────────────────
  sales_get_performance_report: {
    name: "sales_get_performance_report",
    module: "financial",
    description:
      "Gera relatório completo de vendas, pedidos, transações financeiras (entradas vs saídas), contas a pagar pendentes e comissões no período escolhido.",
    tier: "store_staff",
    requiredScope: "store:financial:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      days: z.number().int().min(1).max(365).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        days: { type: "integer", description: "Janela em dias (padrão 30, máx 365)" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const days = Math.min(Math.max(Number(args.days || 30), 1), 365);
      const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();

      const [{ data: orders, error: oErr }, { data: finTx }, { data: obligations }, { data: comms }] = await Promise.all([
        ctx.supabase
          .from("orders")
          .select("id, status, total_cents, origin_channel, created_at")
          .eq("store_id", args.storeId)
          .gte("created_at", sinceIso)
          .order("created_at", { ascending: false })
          .limit(500),
        ctx.supabase
          .from("financial_transactions")
          .select("id, type, category, amount_cents, description, reference_date")
          .eq("store_id", args.storeId)
          .gte("created_at", sinceIso)
          .limit(500)
          .then((r: any) => r, () => ({ data: [] })),
        ctx.supabase
          .from("financial_obligations")
          .select("id, title, supplier_name, amount_cents, due_date, status")
          .eq("store_id", args.storeId)
          .in("status", ["pending", "overdue"])
          .limit(200)
          .then((r: any) => r, () => ({ data: [] })),
        ctx.supabase
          .from("commissions")
          .select("id, commission_amount_cents, status")
          .eq("store_id", args.storeId)
          .gte("created_at", sinceIso)
          .limit(300)
          .then((r: any) => r, () => ({ data: [] })),
      ]);

      if (oErr) throw new Error(`Falha ao gerar relatório comercial: ${oErr.message}`);

      const paidStatuses = new Set(["paid", "confirmed", "preparing", "shipped", "delivered", "completed"]);
      let paidOrders = 0;
      let cancelledOrders = 0;
      let grossPaidCents = 0;
      const byChannel: Record<string, { count: number; totalBrl: number }> = {};

      for (const o of (orders as any[]) || []) {
        const cents = Number(o.total_cents || 0);
        const st = String(o.status || "").toLowerCase();
        if (st === "cancelled" || st === "refunded") {
          cancelledOrders++;
          continue;
        }
        if (paidStatuses.has(st)) {
          paidOrders++;
          grossPaidCents += cents;
          const ch = o.origin_channel || "direto";
          if (!byChannel[ch]) byChannel[ch] = { count: 0, totalBrl: 0 };
          byChannel[ch].count++;
          byChannel[ch].totalBrl = Number((byChannel[ch].totalBrl + cents / 100).toFixed(2));
        }
      }

      let inflowCents = 0;
      let outflowCents = 0;
      for (const tx of (finTx as any[]) || []) {
        const amt = Number(tx.amount_cents || 0);
        if (amt >= 0) inflowCents += amt;
        else outflowCents += Math.abs(amt);
      }

      const openObligationsCents = ((obligations as any[]) || []).reduce(
        (acc, ob) => acc + Number(ob.amount_cents || 0),
        0,
      );
      const commissionsTotalCents = ((comms as any[]) || []).reduce(
        (acc, c) => acc + Number(c.commission_amount_cents || 0),
        0,
      );

      return {
        storeId: args.storeId,
        periodDays: days,
        ordersSummary: {
          totalOrders: (orders || []).length,
          paidOrActiveOrders: paidOrders,
          cancelledOrders,
          grossPaidBrl: Number((grossPaidCents / 100).toFixed(2)),
          averageTicketBrl: paidOrders > 0 ? Number((grossPaidCents / paidOrders / 100).toFixed(2)) : 0,
        },
        financialLedger: {
          inflowBrl: Number((inflowCents / 100).toFixed(2)),
          outflowBrl: Number((outflowCents / 100).toFixed(2)),
          netBalanceBrl: Number(((inflowCents - outflowCents) / 100).toFixed(2)),
          pendingPayablesBrl: Number((openObligationsCents / 100).toFixed(2)),
          pendingPayablesCount: (obligations || []).length,
          commissionsPeriodBrl: Number((commissionsTotalCents / 100).toFixed(2)),
        },
        salesByChannel: byChannel,
      };
    },
  },

  // ─── 6. TAREFAS OPERACIONAIS ──────────────────────────────────────────────
  tasks_list_and_manage: {
    name: "tasks_list_and_manage",
    module: "tasks",
    description: "Lista, cria ou atualiza tarefas operacionais em workspace_tasks (Meu Dia, pendências por prioridade e prazos).",
    tier: "store_staff",
    requiredScope: "store:tasks:write",
    permission: { action: "update", resource: "reports" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      action: z.enum(["list", "create", "update_status"]).default("list"),
      status: z.enum(["todo", "in_progress", "review", "done", "archived"]).optional(),
      priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
      taskId: z.string().uuid().optional(),
      title: z.string().min(2).max(160).optional(),
      description: z.string().max(1000).optional(),
      dueDateIso: z.string().optional(),
      isMyDay: z.boolean().optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        action: { type: "string", enum: ["list", "create", "update_status"] },
        status: { type: "string", enum: ["todo", "in_progress", "review", "done", "archived"] },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
        taskId: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        dueDateIso: { type: "string" },
        isMyDay: { type: "boolean" },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      if (args.action === "create") {
        if (!args.title?.trim()) throw new Error("Título obrigatório para criar tarefa.");
        const code = `TSK-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        const { data, error } = await ctx.supabase
          .from("workspace_tasks")
          .insert({
            store_id: args.storeId,
            created_by_profile_id: ctx.identity?.id || null,
            assigned_to_profile_id: ctx.identity?.id || null,
            task_code: code,
            title: args.title.trim(),
            description: args.description?.trim() || null,
            priority: args.priority || "medium",
            status: args.status || "todo",
            due_date: args.dueDateIso || null,
            is_my_day: Boolean(args.isMyDay),
          })
          .select("id, task_code, title, priority, status, due_date, created_at")
          .single();

        if (error) throw new Error(error.message);
        return { success: true, task: data };
      }

      if (args.action === "update_status") {
        if (!args.taskId || !args.status) throw new Error("taskId e status obrigatórios para atualizar tarefa.");
        const { data, error } = await ctx.supabase
          .from("workspace_tasks")
          .update({
            status: args.status,
            completed_at: args.status === "done" ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", args.taskId)
          .eq("store_id", args.storeId)
          .select("id, task_code, title, status, priority")
          .maybeSingle();

        if (error) throw new Error(error.message);
        if (!data) throw new Error(`Tarefa "${args.taskId}" não pertence à loja ${args.storeId}.`);
        return { success: true, task: data };
      }

      const limit = clampLimit(args.limit, 30, 100);
      let query = ctx.supabase
        .from("workspace_tasks")
        .select("id, task_code, title, status, priority, due_date, is_my_day, context_type, assigned_to_profile_id, created_at")
        .eq("store_id", args.storeId)
        .neq("status", "archived")
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(limit);

      if (args.status) query = query.eq("status", args.status);
      if (args.priority) query = query.eq("priority", args.priority);
      if (args.isMyDay) query = query.eq("is_my_day", true);

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        count: (data || []).length,
        tasks: (data || []).map((t: any) => ({
          taskId: t.id,
          code: t.task_code || t.id.slice(0, 8),
          title: t.title,
          status: t.status,
          priority: t.priority,
          dueDate: t.due_date,
          isMyDay: Boolean(t.is_my_day),
          contextType: t.context_type,
        })),
      };
    },
  },

  // ─── 7. E-MAIL CORPORATIVO ────────────────────────────────────────────────
  email_list_corporate_inbox: {
    name: "email_list_corporate_inbox",
    module: "email",
    description: "Lista e filtra e-mails corporativos da loja por pasta, categoria IA (urgent/support/commercial/financial) e não lidos.",
    tier: "store_staff",
    requiredScope: "store:email:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      folder: z.enum(["inbox", "sent", "drafts", "archive"]).default("inbox"),
      aiCategory: z.enum(["all", "urgent", "support", "commercial", "financial"]).default("all"),
      unreadOnly: z.boolean().default(false),
      limit: z.number().int().min(1).max(60).default(25),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        folder: { type: "string", enum: ["inbox", "sent", "drafts", "archive"] },
        aiCategory: { type: "string", enum: ["all", "urgent", "support", "commercial", "financial"] },
        unreadOnly: { type: "boolean" },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const limit = clampLimit(args.limit, 25, 60);
      let query = ctx.supabase
        .from("corporate_email_threads")
        .select("id, subject, snippet, from_email, from_name, folder, ai_category, ai_urgency, ai_summary, is_read, ticket_code, last_message_at")
        .eq("store_id", args.storeId)
        .eq("folder", args.folder || "inbox")
        .order("last_message_at", { ascending: false })
        .limit(limit);

      if (args.aiCategory && args.aiCategory !== "all") query = query.eq("ai_category", args.aiCategory);
      if (args.unreadOnly) query = query.eq("is_read", false);

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        count: (data || []).length,
        threads: (data || []).map((e: any) => ({
          emailThreadId: e.id,
          subject: e.subject,
          from: e.from_name ? `${e.from_name} <${e.from_email}>` : e.from_email,
          category: e.ai_category,
          urgency: e.ai_urgency,
          isRead: Boolean(e.is_read),
          summary: e.ai_summary || e.snippet || null,
          ticketCode: e.ticket_code || null,
          lastMessageAt: e.last_message_at,
        })),
      };
    },
  },

  email_get_thread_digest: {
    name: "email_get_thread_digest",
    module: "email",
    description: "Lê o digest compacto (~60 tokens) e o texto delta sem citações de uma thread de e-mail para economia máxima de tokens.",
    tier: "store_staff",
    requiredScope: "store:email:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      threadId: z.string().uuid(),
      maxMessages: z.number().int().min(1).max(10).default(3),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        threadId: { type: "string", description: "UUID da thread de e-mail" },
        maxMessages: { type: "integer", description: "Máximo de mensagens recentes" },
      },
      required: ["storeId", "threadId"],
    },
    handler: async (ctx, args) => {
      const limit = clampLimit(args.maxMessages, 3, 10);
      const [{ data: thread, error: thErr }, { data: messages, error: msgErr }] = await Promise.all([
        ctx.supabase
          .from("corporate_email_threads")
          .select("id, subject, trace_hash, from_email, ai_category, ai_urgency, ai_summary, ai_digest, security_threat_level, prompt_injection_detected, is_quarantined, ticket_code, pnr_locator")
          .eq("store_id", args.storeId)
          .eq("id", args.threadId)
          .maybeSingle(),
        ctx.supabase
          .from("corporate_email_messages")
          .select("id, direction, from_email, body_delta_text, body_text, ai_digest, created_at")
          .eq("store_id", args.storeId)
          .eq("thread_id", args.threadId)
          .order("created_at", { ascending: false })
          .limit(limit),
      ]);

      if (thErr) throw new Error(thErr.message);
      if (msgErr) throw new Error(msgErr.message);
      if (!thread) throw new Error("Thread de e-mail não encontrada.");

      return {
        threadId: thread.id,
        traceHash: thread.trace_hash,
        subject: thread.subject,
        security: {
          threatLevel: thread.security_threat_level || "none",
          isQuarantined: Boolean(thread.is_quarantined),
          promptInjectionDetected: Boolean(thread.prompt_injection_detected),
        },
        digest: thread.ai_digest || { oneLine: thread.ai_summary || thread.subject },
        recentDeltas: thread.prompt_injection_detected
          ? []
          : (messages || []).reverse().map((m: any) => ({
              direction: m.direction,
              from: m.from_email,
              delta: String(m.body_delta_text || m.body_text || "").slice(0, 800),
              at: m.created_at,
            })),
      };
    },
  },

  // ─── 8. CATÁLOGO & ESTOQUE ────────────────────────────────────────────────
  catalog_manage_products: {
    name: "catalog_manage_products",
    module: "catalog",
    description: "Consulta produtos e estoque da loja (incluindo alertas de estoque baixo) ou ajusta estoque de uma variante/produto.",
    tier: "store_staff",
    requiredScope: "store:catalog:write",
    permission: { action: "update", resource: "products" },
    idempotent: false,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      action: z.enum(["list", "update_stock"]).default("list"),
      search: z.string().optional(),
      lowStockOnly: z.boolean().default(false),
      productId: z.string().uuid().optional(),
      variantId: z.string().uuid().optional(),
      newStock: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        action: { type: "string", enum: ["list", "update_stock"] },
        search: { type: "string" },
        lowStockOnly: { type: "boolean" },
        productId: { type: "string", description: "UUID do produto" },
        variantId: { type: "string", description: "UUID opcional da variação em product_variants" },
        newStock: { type: "integer" },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      if (args.action === "update_stock") {
        if ((!args.productId && !args.variantId) || typeof args.newStock !== "number") {
          throw new Error("productId (ou variantId) e newStock obrigatórios para ajustar estoque.");
        }
        const now = new Date().toISOString();
        let targetProductId = args.productId || null;
        if (args.variantId) {
          const { data: vRow, error: vErr } = await ctx.supabase
            .from("product_variants")
            .update({ stock_on_hand: args.newStock, updated_at: now })
            .eq("id", args.variantId)
            .select("id, product_id, title, stock_on_hand, product:products!inner(id, store_id, title)")
            .eq("product.store_id", args.storeId)
            .maybeSingle();
          if (vErr) throw new Error(vErr.message);
          if (!vRow) throw new Error(`Variação "${args.variantId}" não pertence à loja ${args.storeId}.`);
          return {
            success: true,
            variantId: vRow.id,
            productId: vRow.product_id,
            stockOnHand: vRow.stock_on_hand,
          };
        }

        const { data: prodRow, error: pErr } = await ctx.supabase
          .from("products")
          .select("id, title, product_variants(id)")
          .eq("id", targetProductId)
          .eq("store_id", args.storeId)
          .maybeSingle();
        if (pErr) throw new Error(pErr.message);
        if (!prodRow) throw new Error(`Produto "${targetProductId}" não pertence à loja ${args.storeId}.`);

        const variantIds = Array.isArray((prodRow as any).product_variants)
          ? (prodRow as any).product_variants.map((v: any) => v.id).filter(Boolean)
          : [];
        if (variantIds.length === 0) {
          throw new Error(`Produto "${prodRow.title}" não possui variações com controle de estoque cadastrado.`);
        }
        const { error: uErr } = await ctx.supabase
          .from("product_variants")
          .update({ stock_on_hand: args.newStock, updated_at: now })
          .in("id", variantIds);
        if (uErr) throw new Error(uErr.message);
        return { success: true, product: { id: prodRow.id, title: prodRow.title, stock_on_hand: args.newStock } };
      }

      const limit = clampLimit(args.limit, 30, 100);
      const { data, error } = await ctx.supabase
        .from("products")
        .select("id, title, slug, status, price_cents, product_variants(id, sku, stock_on_hand, allow_backorder)")
        .eq("store_id", args.storeId)
        .order("updated_at", { ascending: false })
        .limit(200);

      if (error) throw new Error(error.message);

      const q = args.search?.trim().toLowerCase() || "";
      const mapped = ((data as any[]) || []).map((p) => {
        const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
        const totalStock = variants.reduce(
          (sum: number, v: any) => sum + (v.allow_backorder ? 99 : Math.max(0, Number(v.stock_on_hand || 0))),
          0,
        );
        return {
          productId: p.id,
          title: p.title,
          status: p.status,
          priceBrl: Number(((p.price_cents || 0) / 100).toFixed(2)),
          stockOnHand: totalStock,
          variantsCount: variants.length,
        };
      });

      const items = mapped.filter((p) => {
        if (q && !String(p.title || "").toLowerCase().includes(q)) return false;
        if (args.lowStockOnly && p.stockOnHand > 5) return false;
        return true;
      });

      return {
        storeId: args.storeId,
        count: items.length,
        products: items.slice(0, limit),
      };
    },
  },

  // ─── 9. AGENDA, RESERVAS & ORDENS DE SERVIÇO (SAÚDE/BELEZA/OFICINAS) ─────
  scheduling_list_appointments: {
    name: "scheduling_list_appointments",
    module: "scheduling",
    description:
      "Lista agendamentos, atendimentos agendados (booking_appointments) e ordens de serviço técnicas (service_orders) para qualquer nicho de serviços, saúde, estética ou oficina.",
    tier: "store_staff",
    requiredScope: "store:scheduling:read",
    permission: { action: "read", resource: "orders" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      status: z.string().optional(),
      limit: z.number().int().min(1).max(80).default(25),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        status: { type: "string" },
        limit: { type: "integer" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const limit = clampLimit(args.limit, 25, 80);
      const [{ data: appts }, { data: osOrders }] = await Promise.all([
        ctx.supabase
          .from("booking_appointments")
          .select("id, service_id, resource_id, guest_name, guest_phone, scheduled_at, duration_minutes, status, notes")
          .eq("store_id", args.storeId)
          .order("scheduled_at", { ascending: true })
          .limit(limit)
          .then((r: any) => r, () => ({ data: [] })),
        ctx.supabase
          .from("service_orders")
          .select("id, client_name, client_phone, equipment_name, reported_issue, total_cost_cents, status, created_at")
          .eq("store_id", args.storeId)
          .order("created_at", { ascending: false })
          .limit(limit)
          .then((r: any) => r, () => ({ data: [] })),
      ]);

      return {
        storeId: args.storeId,
        appointmentsCount: (appts || []).length,
        appointments: appts || [],
        serviceOrdersCount: (osOrders || []).length,
        serviceOrders: ((osOrders as any[]) || []).map((os) => ({
          id: os.id,
          clientName: os.client_name,
          equipment: os.equipment_name,
          issue: os.reported_issue,
          totalBrl: Number(((os.total_cost_cents || 0) / 100).toFixed(2)),
          status: os.status,
          createdAt: os.created_at,
        })),
      };
    },
  },

  // ─── 10. PULSO EXECUTIVO UNIVERSAL MULTI-NICHO ────────────────────────────
  workspace_get_executive_pulse: {
    name: "workspace_get_executive_pulse",
    module: "workspace",
    description:
      "Visão executiva completa da operação da loja adaptada automaticamente ao nicho ativo: Vitalidade de Conversas, Funil CRM, Suporte, Vendas/Financeiro, Tarefas, E-mails e Agenda/OS em uma única chamada.",
    tier: "store_staff",
    requiredScope: "store:analytics:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid(),
      periodDays: z.number().int().min(1).max(90).default(30),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID da loja autorizada" },
        periodDays: { type: "integer", description: "Janela para métricas financeiras (padrão 30)" },
      },
      required: ["storeId"],
    },
    handler: async (ctx, args) => {
      const days = Math.min(Math.max(Number(args.periodDays || 30), 1), 90);
      const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();

      const [
        { data: storeRow },
        { data: threads },
        { data: leads },
        { data: tickets },
        { data: orders },
        { data: tasks },
        { data: emails },
      ] = await Promise.all([
        ctx.supabase
          .from("stores")
          .select("id, name, primary_niche_id, enabled_niches, settings")
          .eq("id", args.storeId)
          .maybeSingle(),
        ctx.supabase
          .from("chat_threads")
          .select("id, status, department, thread_type, context_type, entity_id, last_message_at, last_customer_message_at, last_staff_reply_at, last_message_is_staff, vitality_ai_summary, metadata")
          .eq("store_id", args.storeId)
          .neq("status", "archived")
          .limit(350),
        ctx.supabase
          .from("leads_crm")
          .select("id, status, pipeline_stage, estimated_value_cents, custom_fields")
          .eq("store_id", args.storeId)
          .limit(350),
        ctx.supabase
          .from("operator_support_tickets")
          .select("id, status, priority, sla_due_at")
          .eq("store_id", args.storeId)
          .limit(250),
        ctx.supabase
          .from("orders")
          .select("id, status, total_cents")
          .eq("store_id", args.storeId)
          .gte("created_at", sinceIso)
          .limit(350),
        ctx.supabase
          .from("workspace_tasks")
          .select("id, status, priority, due_date")
          .eq("store_id", args.storeId)
          .neq("status", "archived")
          .limit(200),
        ctx.supabase
          .from("corporate_email_threads")
          .select("id, is_read, ai_category")
          .eq("store_id", args.storeId)
          .eq("folder", "inbox")
          .limit(150)
          .then((r: any) => r, () => ({ data: [] })),
      ]);

      const nicheSpec = getUnifiedNicheSpec(storeRow || undefined);

      let teamForgot = 0;
      let clientCooling = 0;
      let activeConversations = 0;
      for (const t of (threads as any[]) || []) {
        const va = buildThreadVitalityArgs(t);
        if (isThreadExemptFromVitality(va)) continue;
        activeConversations++;
        const v = computeConversationVitality(va);
        if (v.isTeamForgot || v.isTeamDelayed) teamForgot++;
        else if (v.isLeadCooling || v.isClientNoReturn) clientCooling++;
      }

      const activeLeads = ((leads as any[]) || []).filter((l) => l.custom_fields?.ignored_as_non_lead !== true);
      const pipelineCents = activeLeads.reduce((acc, l) => acc + Number(l.estimated_value_cents || 0), 0);

      const openTickets = ((tickets as any[]) || []).filter((tk) => !["resolved", "closed"].includes(tk.status));
      const paidOrders = ((orders as any[]) || []).filter((o) =>
        ["paid", "confirmed", "preparing", "shipped", "delivered", "completed"].includes(String(o.status || "").toLowerCase()),
      );
      const revenueCents = paidOrders.reduce((acc, o) => acc + Number(o.total_cents || 0), 0);
      const openTasks = ((tasks as any[]) || []).filter((tk) => tk.status !== "done");
      const unreadEmails = ((emails as any[]) || []).filter((em) => !em.is_read).length;

      return {
        storeId: args.storeId,
        storeName: storeRow?.name || "Loja",
        activeNiche: {
          id: nicheSpec.id,
          label: nicheSpec.label,
          customerLabel: nicheSpec.dynamicFields?.clientStepLabel || "Cliente",
          orderLabel: nicheSpec.capabilities?.defaultOrderFlow || "order",
        },
        pulse: {
          attendance: {
            activeConversations,
            teamForgotCount: teamForgot,
            clientCoolingCount: clientCooling,
          },
          crm: {
            activeLeadsCount: activeLeads.length,
            pipelineTotalBrl: formatBrl(pipelineCents),
          },
          support: {
            openTicketsCount: openTickets.length,
            urgentTicketsCount: openTickets.filter((t) => t.priority === "urgent").length,
          },
          salesPeriod: {
            days,
            paidOrdersCount: paidOrders.length,
            grossRevenueBrl: formatBrl(revenueCents),
          },
          tasks: {
            openTasksCount: openTasks.length,
            urgentTasksCount: openTasks.filter((t) => t.priority === "urgent" || t.priority === "high").length,
          },
          corporateEmail: {
            unreadInboxCount: unreadEmails,
          },
        },
        elapsedFormattedSample: formatHumanElapsedDuration(65),
      };
    },
  },

  // ─── 11. GERADOR DE TABELAS & PLANILHAS ESTRUTURADAS ──────────────────────
  copilot_build_data_table: {
    name: "copilot_build_data_table",
    module: "workspace",
    description:
      "Formata e valida qualquer conjunto de registros reais obtidos pelas ferramentas MCP em uma tabela/planilha estruturada exportável para Excel (.xls/.csv) com totalização automática.",
    tier: "store_staff",
    requiredScope: "store:analytics:read",
    permission: { action: "read", resource: "reports" },
    idempotent: true,
    rateLimitBucket: "webmcp_tool_call_staff",
    inputZodSchema: z.object({
      storeId: z.string().uuid().optional(),
      title: z.string().min(2).max(140),
      headers: z.array(z.string().min(1)).min(1).max(12),
      rows: z.array(z.array(z.union([z.string(), z.number()]))).max(200),
      summaryColumns: z.array(z.number().int().min(0).max(11)).optional(),
    }),
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", description: "UUID opcional da loja autorizada" },
        title: { type: "string", description: "Título da planilha/tabela" },
        headers: { type: "array", items: { type: "string" }, description: "Cabeçalhos das colunas" },
        rows: {
          type: "array",
          items: { type: "array", items: { type: ["string", "number"] } },
          description: "Linhas reais coletadas das ferramentas MCP anteriores",
        },
        summaryColumns: {
          type: "array",
          items: { type: "integer" },
          description: "Índices base-0 das colunas numéricas que devem receber linha Total automática",
        },
      },
      required: ["title", "headers", "rows"],
    },
    handler: async (_ctx, args) => {
      const normalizedRows = (args.rows || []).map((row: (string | number)[]) =>
        args.headers.map((_: string, idx: number) => (row[idx] !== undefined && row[idx] !== null ? row[idx] : "")),
      );
      const totalRow = computeFormulaCells(args.headers, normalizedRows, args.summaryColumns);
      const finalRows = totalRow ? [...normalizedRows, totalRow] : normalizedRows;

      return {
        type: "table",
        title: args.title,
        headers: args.headers,
        columns: args.headers,
        rows: finalRows,
        rowCount: normalizedRows.length,
        hasTotalRow: Boolean(totalRow),
      };
    },
  },
};
