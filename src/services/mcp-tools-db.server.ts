/**
 * mcp-tools-db.server.ts — Camada BFF / Persistência para Handlers MCP com acesso a DB.
 * Centraliza queries Supabase das ferramentas registradas em src/registries/mcp-tool-registry.ts
 * e src/registries/mcp-workspace-analytics-tools.ts dentro de src/services/.
 */
import type { McpToolRegistryEntry } from "@/registries/mcp-tool-types";
import {
  computeConversationVitality,
  computeLeadVitality,
  formatHumanElapsedDuration,
  isThreadExemptFromVitality,
} from "@/lib/conversation-vitality";
import { resolveKanbanStageSynonym } from "@/lib/niches/kanban-niche-taxonomy";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";
import { publishDomainEvent } from "@/services/domain-events.functions";
import {
  classifyCustomerRecord,
  isMissingColumnError,
} from "@/lib/crm/customer-qualification";

type McpHandlerFn = McpToolRegistryEntry["handler"];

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

export const MCP_WORKSPACE_ANALYTICS_HANDLERS: Record<string, McpHandlerFn> = {
  vitality_audit_forgotten_and_cooling: async (ctx, args) => {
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
  vitality_diagnose_conversations_ai: async (ctx, args) => {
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
  attendance_get_sector_overview: async (ctx, args) => {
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
  attendance_get_thread_conversation: async (ctx, args) => {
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
  attendance_transfer_or_assign_thread: async (ctx, args) => {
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
  crm_list_leads: async (ctx, args) => {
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
  crm_update_lead_stage_or_details: async (ctx, args) => {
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
  crm_search_customers: async (ctx, args) => {
      const limit = clampLimit(args.limit, 30, 100);
      const selWithRel =
        "id, full_name, name, phone, email, status, deleted_at, relationship_type, document, channel, total_orders, total_spent_cents, last_order_at, rfv_score, rfv_stage, tags, notes, lifetime_lead_count, custom_fields, created_at";
      const selFallback =
        "id, full_name, name, phone, email, status, deleted_at, document, channel, total_orders, total_spent_cents, last_order_at, rfv_score, rfv_stage, tags, notes, lifetime_lead_count, custom_fields, created_at";

      const runSearch = async (withRel: boolean) => {
        let query = ctx.supabase
          .from("customers_crm")
          .select(withRel ? selWithRel : selFallback)
          .eq("store_id", args.storeId)
          .is("deleted_at", null)
          .neq("status", "merged")
          .order("last_order_at", { ascending: false, nullsFirst: false })
          .limit(300);
        if (args.rfvStage) query = query.eq("rfv_stage", args.rfvStage);
        return query;
      };

      let { data, error } = await runSearch(true);
      if (error && isMissingColumnError(error, "relationship_type")) {
        const fallback = await runSearch(false);
        data = fallback.data;
        error = fallback.error;
      }
      if (error) throw new Error(error.message);

      const q = args.search?.trim().toLowerCase() || "";
      const includeUnqualified = Boolean((args as any).includeContacts || (args as any).includeAll);
      const filtered = ((data as any[]) || [])
        .map((c) => ({ row: c, qual: classifyCustomerRecord(c) }))
        .filter(({ row: c, qual }) => {
          if (qual.isExcluded) return false;
          if (!includeUnqualified && !args.rfvStage && !qual.isQualifiedCustomer) return false;
          if (!q) return true;
          return `${c.full_name || ""} ${c.name || ""} ${c.phone || ""} ${c.email || ""}`.toLowerCase().includes(q);
        });

      return {
        storeId: args.storeId,
        count: filtered.length,
        customers: filtered.slice(0, limit).map(({ row: c, qual }) => ({
          customerId: c.id,
          name: c.full_name || c.name || "Cliente",
          phone: c.phone || null,
          email: c.email || null,
          relationshipType: qual.relationshipType,
          rfvStage: c.rfv_stage || null,
          rfvScore: c.rfv_score ?? null,
          totalOrders: Number(c.total_orders || 0),
          totalSpentBrl: Number(((c.total_spent_cents || 0) / 100).toFixed(2)),
          lastOrderAt: c.last_order_at,
        })),
      };
    },
  support_get_tickets_overview: async (ctx, args) => {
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
  support_create_or_update_ticket: async (ctx, args) => {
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
  sales_get_performance_report: async (ctx, args) => {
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
  tasks_list_and_manage: async (ctx, args) => {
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
            kanban_column_id: args.status || "todo",
            project_id: args.projectId || null,
            label_ids: Array.isArray(args.labelIds) ? args.labelIds : [],
            watcher_ids: Array.isArray(args.watcherIds) ? args.watcherIds : [],
            start_date: args.startDateIso || null,
            due_date: args.dueDateIso || null,
            card_cover: args.cardCover || null,
            location: args.location || null,
            is_my_day: Boolean(args.isMyDay),
            inbox_status: "board",
            source_channel: "ai",
          })
          .select("id, task_code, title, priority, status, project_id, label_ids, start_date, due_date, card_cover, location, created_at")
          .single();

        if (error) throw new Error(error.message);

        if (data?.id && Array.isArray(args.checklists) && args.checklists.length > 0) {
          await ctx.supabase.from("workspace_task_checklists").insert(
            args.checklists.map((item: any, idx: number) => ({
              task_id: data.id,
              store_id: args.storeId,
              group_name: String(item.groupName || "Checklist").trim().slice(0, 80),
              title: String(item.title || "").trim().slice(0, 200),
              is_completed: false,
              sort_order: idx,
            })),
          );
        }

        return { success: true, task: data };
      }

      if (args.action === "update_status") {
        if (!args.taskId || !args.status) throw new Error("taskId e status obrigatórios para atualizar tarefa.");
        const { data, error } = await ctx.supabase
          .from("workspace_tasks")
          .update({
            status: args.status,
            kanban_column_id: args.status,
            completed_at: args.status === "done" ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", args.taskId)
          .eq("store_id", args.storeId)
          .select("id, task_code, title, status, priority, project_id")
          .maybeSingle();

        if (error) throw new Error(error.message);
        if (!data) throw new Error(`Tarefa "${args.taskId}" não pertence à loja ${args.storeId}.`);
        return { success: true, task: data };
      }

      const limit = clampLimit(args.limit, 30, 100);
      let query = ctx.supabase
        .from("workspace_tasks")
        .select("id, task_code, title, status, priority, project_id, label_ids, start_date, due_date, is_my_day, context_type, assigned_to_profile_id, inbox_status, source_channel, created_at")
        .eq("store_id", args.storeId)
        .neq("status", "archived")
        .order("due_date", { ascending: true, nullsFirst: false })
        .limit(limit);

      if (args.status) query = query.eq("status", args.status);
      if (args.priority) query = query.eq("priority", args.priority);
      if (args.isMyDay) query = query.eq("is_my_day", true);
      if (args.projectId) query = query.eq("project_id", args.projectId);
      if (args.labelId) query = query.contains("label_ids", [args.labelId]);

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
          projectId: t.project_id || null,
          labelIds: Array.isArray(t.label_ids) ? t.label_ids : [],
          startDate: t.start_date || null,
          dueDate: t.due_date,
          isMyDay: Boolean(t.is_my_day),
          inboxStatus: t.inbox_status || "board",
          sourceChannel: t.source_channel || "manual",
          contextType: t.context_type,
        })),
      };
    },
  workspace_projects_manage: async (ctx, args) => {
      if (args.action === "create") {
        if (!args.name?.trim()) throw new Error("Nome do projeto obrigatório.");
        const { data, error } = await ctx.supabase
          .from("workspace_projects")
          .insert({
            store_id: args.storeId,
            name: args.name.trim(),
            description: args.description?.trim() || null,
            color_token: args.colorToken || "primary",
            status: args.status || "active",
            start_date: args.startDateIso || null,
            due_date: args.dueDateIso || null,
            member_ids: Array.isArray(args.memberIds) ? args.memberIds : [],
            linked_travel_project_id: args.linkedTravelProjectId || null,
            linked_copilot_project_id: args.linkedCopilotProjectId || null,
            linked_studio_project_id: args.linkedStudioProjectId || null,
            owner_profile_id: ctx.identity?.id || null,
          })
          .select("id, store_id, name, description, color_token, status, start_date, due_date, member_ids, linked_travel_project_id, linked_copilot_project_id, linked_studio_project_id, created_at")
          .single();
        if (error) throw new Error(error.message);
        return { success: true, project: data };
      }

      if (args.action === "update" || args.action === "archive") {
        if (!args.projectId) throw new Error("projectId obrigatório para atualizar projeto.");
        const patch: Record<string, any> = { updated_at: new Date().toISOString() };
        if (args.action === "archive") {
          patch.status = "archived";
        } else {
          if (args.name !== undefined) patch.name = args.name.trim();
          if (args.description !== undefined) patch.description = args.description?.trim() || null;
          if (args.colorToken !== undefined) patch.color_token = args.colorToken;
          if (args.status !== undefined) patch.status = args.status;
          if (args.startDateIso !== undefined) patch.start_date = args.startDateIso;
          if (args.dueDateIso !== undefined) patch.due_date = args.dueDateIso;
          if (args.memberIds !== undefined) patch.member_ids = args.memberIds;
          if (args.linkedTravelProjectId !== undefined) patch.linked_travel_project_id = args.linkedTravelProjectId;
          if (args.linkedCopilotProjectId !== undefined) patch.linked_copilot_project_id = args.linkedCopilotProjectId;
          if (args.linkedStudioProjectId !== undefined) patch.linked_studio_project_id = args.linkedStudioProjectId;
        }
        const { data, error } = await ctx.supabase
          .from("workspace_projects")
          .update(patch)
          .eq("id", args.projectId)
          .eq("store_id", args.storeId)
          .select("id, name, status, color_token, start_date, due_date, updated_at")
          .maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) throw new Error(`Projeto "${args.projectId}" não pertence à loja ${args.storeId}.`);
        return { success: true, project: data };
      }

      const limit = clampLimit(args.limit, 50, 100);
      const { data, error } = await ctx.supabase
        .from("workspace_projects")
        .select("id, name, description, color_token, status, start_date, due_date, member_ids, created_at, updated_at")
        .eq("store_id", args.storeId)
        .neq("status", "archived")
        .order("updated_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return {
        storeId: args.storeId,
        count: (data || []).length,
        projects: data || [],
      };
    },
  workspace_inbox_triage: async (ctx, args) => {
      if (args.action === "dismiss") {
        if (!args.sourceChannel || !args.sourceId) {
          throw new Error("sourceChannel e sourceId obrigatórios para dispensar item do Inbox.");
        }
        if (args.sourceChannel === "manual") {
          await ctx.supabase
            .from("workspace_tasks")
            .update({ status: "archived", inbox_status: "dismissed", updated_at: new Date().toISOString() })
            .eq("id", args.sourceId)
            .eq("store_id", args.storeId);
        } else {
          const kind = args.sourceChannel === "email" ? "email" : "form";
          await ctx.supabase.from("workspace_inbox_dismissals").upsert(
            {
              store_id: args.storeId,
              kind,
              source_id: args.sourceId,
              dismissed_by: ctx.identity?.id || null,
            },
            { onConflict: "store_id,kind,source_id" },
          );
        }
        return { success: true, dismissed: true, sourceChannel: args.sourceChannel, sourceId: args.sourceId };
      }

      if (args.action === "convert_to_task") {
        if (!args.sourceChannel || !args.sourceId) {
          throw new Error("sourceChannel e sourceId obrigatórios para converter item do Inbox.");
        }
        const stageKey = args.targetStageKey || "todo";
        if (args.sourceChannel === "manual") {
          const { data, error } = await ctx.supabase
            .from("workspace_tasks")
            .update({
              inbox_status: "board",
              kanban_column_id: stageKey,
              ...(args.projectId !== undefined ? { project_id: args.projectId } : {}),
              ...(args.dueDateIso !== undefined ? { due_date: args.dueDateIso } : {}),
              updated_at: new Date().toISOString(),
            })
            .eq("id", args.sourceId)
            .eq("store_id", args.storeId)
            .select("id, task_code, title, status, kanban_column_id, project_id")
            .maybeSingle();
          if (error) throw new Error(error.message);
          if (!data) throw new Error(`Captura "${args.sourceId}" não pertence à loja ${args.storeId}.`);
          return { success: true, task: data };
        }
        if (args.sourceChannel === "email") {
          const { data: thread } = await ctx.supabase
            .from("corporate_email_threads")
            .select("id, subject, snippet, from_name, from_email, customer_id, ticket_id, task_id")
            .eq("id", args.sourceId)
            .eq("store_id", args.storeId)
            .maybeSingle();
          if (!thread) throw new Error(`Thread de e-mail "${args.sourceId}" não encontrada na loja.`);
          if (thread.task_id) {
            return { success: true, alreadyExisted: true, taskId: thread.task_id };
          }
          const code = `TSK-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
          const { data: task, error } = await ctx.supabase
            .from("workspace_tasks")
            .insert({
              store_id: args.storeId,
              created_by_profile_id: ctx.identity?.id || null,
              task_code: code,
              title: (thread.subject || "Demanda via E-mail").slice(0, 200),
              description: thread.snippet || null,
              status: "todo",
              kanban_column_id: stageKey,
              priority: "medium",
              project_id: args.projectId || null,
              due_date: args.dueDateIso || null,
              inbox_status: "board",
              source_channel: "email",
              source_email_thread_id: thread.id,
              linked_customer_id: thread.customer_id || null,
              linked_ticket_id: thread.ticket_id || null,
            })
            .select("id, task_code, title, status, project_id")
            .single();
          if (error) throw new Error(error.message);
          await ctx.supabase
            .from("corporate_email_threads")
            .update({ task_id: task.id })
            .eq("id", thread.id)
            .eq("store_id", args.storeId);
          return { success: true, task };
        }
        const { data: sub } = await ctx.supabase
          .from("lead_form_submissions")
          .select("id, contact_name, contact_email, contact_phone, raw_answers")
          .eq("id", args.sourceId)
          .eq("store_id", args.storeId)
          .maybeSingle();
        if (!sub) throw new Error(`Submissão de formulário "${args.sourceId}" não encontrada na loja.`);
        const code = `TSK-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        const { data: task, error } = await ctx.supabase
          .from("workspace_tasks")
          .insert({
            store_id: args.storeId,
            created_by_profile_id: ctx.identity?.id || null,
            task_code: code,
            title: `Formulário: ${sub.contact_name || "Lead"}`.slice(0, 200),
            description: `Contato: ${sub.contact_name || ""} | Tel: ${sub.contact_phone || ""} | E-mail: ${sub.contact_email || ""}`,
            status: "todo",
            kanban_column_id: stageKey,
            priority: "medium",
            project_id: args.projectId || null,
            due_date: args.dueDateIso || null,
            inbox_status: "board",
            source_channel: "form",
            source_form_submission_id: sub.id,
          })
          .select("id, task_code, title, status, project_id")
          .single();
        if (error) throw new Error(error.message);
        return { success: true, task };
      }

      const limit = clampLimit(args.limit, 25, 50);
      const [{ data: inboxTasks }, { data: emails }, { data: forms }, { data: dismissals }] = await Promise.all([
        ctx.supabase
          .from("workspace_tasks")
          .select("id, task_code, title, source_channel, created_at")
          .eq("store_id", args.storeId)
          .eq("inbox_status", "inbox")
          .neq("status", "archived")
          .limit(limit),
        ctx.supabase
          .from("corporate_email_threads")
          .select("id, subject, from_name, from_email, last_message_at")
          .eq("store_id", args.storeId)
          .eq("folder", "inbox")
          .is("task_id", null)
          .order("last_message_at", { ascending: false })
          .limit(limit),
        ctx.supabase
          .from("lead_form_submissions")
          .select("id, contact_name, contact_phone, created_at")
          .eq("store_id", args.storeId)
          .order("created_at", { ascending: false })
          .limit(limit),
        ctx.supabase
          .from("workspace_inbox_dismissals")
          .select("kind, source_id")
          .eq("store_id", args.storeId),
      ]);
      const dismissedSet = new Set(
        ((dismissals as any[]) || []).map((d) => `${d.kind}:${d.source_id}`),
      );
      return {
        storeId: args.storeId,
        captures: inboxTasks || [],
        emails: ((emails as any[]) || []).filter((e) => !dismissedSet.has(`email:${e.id}`)),
        forms: ((forms as any[]) || []).filter((f) => !dismissedSet.has(`form:${f.id}`)),
      };
    },
  email_list_corporate_inbox: async (ctx, args) => {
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
  email_get_thread_digest: async (ctx, args) => {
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
  catalog_manage_products: async (ctx, args) => {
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
  scheduling_list_appointments: async (ctx, args) => {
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
  workspace_get_executive_pulse: async (ctx, args) => {
      const days = Math.min(Math.max(Number(args.periodDays || 30), 1), 90);
      const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();

      const [
        { data: storeRow },
        { data: threads },
        { data: leads },
        { data: tickets },
        { data: orders },
        { data: tasks },
        { data: projects },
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
          .select("id, status, priority, due_date, inbox_status")
          .eq("store_id", args.storeId)
          .neq("status", "archived")
          .limit(200),
        ctx.supabase
          .from("workspace_projects")
          .select("id, status")
          .eq("store_id", args.storeId)
          .neq("status", "archived")
          .limit(100)
          .then((r: any) => r, () => ({ data: [] })),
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

      const { data: storeUnitsRows } = await ctx.supabase
        .from("store_locations")
        .select("id, label, city, state, is_primary, is_active, operational_status, auto_accept_orders")
        .eq("store_id", args.storeId)
        .eq("is_active", true)
        .order("is_primary", { ascending: false })
        .limit(25)
        .then((r: any) => r, () => ({ data: [] }));
      const activeUnits = (storeUnitsRows || []) as any[];
      const onlineUnitsCount = activeUnits.filter(
        (u) => (u.operational_status || "open") === "open",
      ).length;

      return {
        storeId: args.storeId,
        storeName: storeRow?.name || "Loja",
        activeNiche: {
          id: nicheSpec.id,
          label: nicheSpec.label,
          customerLabel: nicheSpec.dynamicFields?.clientStepLabel || "Cliente",
          orderLabel: nicheSpec.capabilities?.defaultOrderFlow || "order",
        },
        multiStore: {
          totalUnits: activeUnits.length,
          onlineUnits: onlineUnitsCount,
          units: activeUnits.map((u) => ({
            id: u.id,
            label: u.label,
            city: u.city,
            state: u.state,
            status: u.operational_status || "open",
            autoAcceptOrders: Boolean(u.auto_accept_orders),
          })),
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
            inboxPendingCount: ((tasks as any[]) || []).filter((t) => t.inbox_status === "inbox").length,
            activeProjectsCount: ((projects as any[]) || []).filter((p) => p.status === "active").length,
          },
          corporateEmail: {
            unreadInboxCount: unreadEmails,
          },
        },
        elapsedFormattedSample: formatHumanElapsedDuration(65),
      };
    },
  copilot_build_data_table: async (_ctx, args) => {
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
};

export const MCP_REGISTRY_DB_HANDLERS: Record<string, McpHandlerFn> = {
  search_catalog_products: async (ctx, args) => {
      const queryStr = String(args.query || "").trim();
      const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 50);
      let query = ctx.supabase
        .from("products")
        .select("id, title, slug, price_cents, store_id, media:product_media(url, sort_order)")
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(limit);

      if (args.storeId) {
        query = query.eq("store_id", args.storeId);
      }
      if (args.maxPrice) {
        query = query.lte("price_cents", Math.round(args.maxPrice * 100));
      }
      if (queryStr) {
        query = query.ilike("title", `%${queryStr}%`);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      let overrideMap = new Map<string, { is_available: boolean; price_override_cents: number | null }>();
      if (args.locationId && data && data.length > 0) {
        const { data: overrides } = await ctx.supabase
          .from("location_product_overrides")
          .select("product_id, is_available, price_override_cents")
          .eq("location_id", args.locationId)
          .in("product_id", data.map((p: any) => p.id))
          .is("variant_id", null)
          .then((r: any) => r, () => ({ data: [] }));
        overrideMap = new Map(
          ((overrides || []) as any[]).map((o) => [o.product_id, o]),
        );
      }

      const filtered = (data || []).filter((p: any) => {
        const ov = overrideMap.get(p.id);
        return !ov || ov.is_available !== false;
      });

      return {
        total: filtered.length,
        locationId: args.locationId || null,
        results: filtered.map((p: any) => {
          const ov = overrideMap.get(p.id);
          const effectiveCents = ov?.price_override_cents ?? p.price_cents ?? 0;
          return {
            id: p.id,
            title: p.title,
            slug: p.slug,
            priceBrl: effectiveCents / 100,
            storeId: p.store_id,
            thumbnailUrl: p.media?.[0]?.url || null,
          };
        }),
      };
    },
  list_store_units_and_availability: async (ctx, args) => {
      const targetStoreId = String(args.storeId || "").trim();
      if (!targetStoreId) throw new Error("storeId obrigatório para consultar unidades.");

      const { data: units, error } = await ctx.supabase
        .from("store_locations")
        .select("id, label, slug, city, state, address, whatsapp_phone, operational_status, working_hours, accepts_delivery, accepts_pickup, min_order_cents, auto_accept_orders")
        .eq("store_id", targetStoreId)
        .eq("is_active", true)
        .order("is_primary", { ascending: false })
        .limit(50);

      if (error) throw new Error(error.message);
      return {
        storeId: targetStoreId,
        totalUnits: (units || []).length,
        units: units || [],
      };
    },
  orders_extend_prep_sla: async (ctx, args) => {
      const storeId = String(args.storeId || "").trim();
      const orderId = String(args.orderId || "").trim();
      const extraMinutes = Math.min(120, Math.max(5, Number(args.extraMinutes) || 10));
      const { data: order, error: fetchErr } = await ctx.supabase
        .from("orders")
        .select("id, status, prep_time_sla_minutes, delivery_time_sla_minutes")
        .eq("id", orderId)
        .eq("store_id", storeId)
        .single();
      if (fetchErr || !order) throw new Error("Pedido não encontrado para extensão de SLA.");

      const nextPrep = Number(order.prep_time_sla_minutes || 20) + extraMinutes;
      const nextDelivery = Number(order.delivery_time_sla_minutes || 45) + extraMinutes;
      const { error: updErr } = await ctx.supabase
        .from("orders")
        .update({
          prep_time_sla_minutes: nextPrep,
          delivery_time_sla_minutes: nextDelivery,
          updated_at: new Date().toISOString(),
        })
        .eq("id", orderId)
        .eq("store_id", storeId);
      if (updErr) throw new Error(updErr.message);

      await ctx.supabase
        .from("order_events")
        .insert({
          order_id: orderId,
          store_id: storeId,
          actor_id: ctx.identity?.id || null,
          actor_type: "ai_agent",
          event_type: "prep_time_extended",
          from_status: order.status,
          to_status: order.status,
          note: args.reason || `SLA estendido em +${extraMinutes} min via Copilot MCP`,
          metadata: { extra_minutes: extraMinutes, new_prep_time_sla_minutes: nextPrep },
        })
        .then(() => {}, () => {});

      return { success: true, orderId, prepTimeSlaMinutes: nextPrep, deliveryTimeSlaMinutes: nextDelivery };
    },
  franchise_get_network_health: async (ctx, args) => {
      const storeId = String(args.storeId || "").trim();
      const periodDays = Math.min(365, Math.max(1, Number(args.periodDays) || 30));
      const { data: storeRow } = await ctx.supabase
        .from("stores")
        .select("id, organization_id")
        .eq("id", storeId)
        .maybeSingle();
      if (!storeRow?.organization_id) {
        return { hasFranchiseNetwork: false, units: [] };
      }
      const { data: network } = await ctx.supabase
        .from("franchise_networks")
        .select("id, name, slug, catalog_governance_mode, default_royalty_pct, default_marketing_fund_pct")
        .eq("organization_id", storeRow.organization_id)
        .eq("is_active", true)
        .maybeSingle();
      if (!network) {
        return { hasFranchiseNetwork: false, units: [] };
      }
      const toDate = new Date();
      const fromDate = new Date(toDate.getTime() - periodDays * 24 * 60 * 60 * 1000);
      const [{ data: overviewRows }, { data: healthRows }] = await Promise.all([
        ctx.supabase.rpc("get_franchise_network_overview", {
          p_network_id: network.id,
          p_from: fromDate.toISOString(),
          p_to: toDate.toISOString(),
        }),
        ctx.supabase
          .rpc("list_franchise_units_health", {
            p_network_id: network.id,
            p_from: fromDate.toISOString(),
            p_to: toDate.toISOString(),
          })
          .then((r: any) => r, () => ({ data: [] })),
      ]);
      return {
        hasFranchiseNetwork: true,
        network,
        overview: Array.isArray(overviewRows) ? overviewRows[0] || null : overviewRows || null,
        unitsHealth: Array.isArray(healthRows) ? healthRows : [],
      };
    },
  query_master_catalog: async (ctx, args) => {
      const { sanitizePostgrestFilterValue } = await import("@/lib/security/operator-url-guard");
      const q = sanitizePostgrestFilterValue(String(args.query || "").trim(), 80);
      const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 50);

      const { data, error } = await ctx.supabase
        .from("master_products")
        .select("id, ean, name, brand, category, suggested_price_cents, ncm")
        .or(`name.ilike.%${q}%,ean.eq.${q}`)
        .limit(limit);

      if (error) throw new Error(error.message);

      return {
        total: data?.length || 0,
        count: data?.length || 0,
        items: (data || []).map((item: any) => ({
          id: item.id,
          ean: item.ean,
          name: item.name,
          brand: item.brand,
          category: item.category,
          suggestedPriceBrl: item.suggested_price_cents ? item.suggested_price_cents / 100 : null,
          ncm: item.ncm,
        })),
      };
    },
  catalog_get_product_details: async (ctx, args) => {
      const isUuid = /^[0-9a-fA-F-]{36}$/.test(args.productId);
      let query = ctx.supabase
        .from("products")
        .select("id, title, slug, description, price_cents, compare_at_cents, status, store_id, media:product_media(url, sort_order), variants:product_variants(stock_on_hand, allow_backorder)")
        .limit(1);

      if (isUuid) {
        query = query.eq("id", args.productId);
      } else {
        query = query.eq("slug", args.productId);
      }
      if (args.storeId) {
        query = query.eq("store_id", args.storeId);
      }

      const { data, error } = await query.maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error(`Produto "${args.productId}" não encontrado.`);

      const variants = Array.isArray((data as any).variants) ? (data as any).variants : [];
      const stockQuantity = variants.reduce((sum: number, v: any) => sum + (Number(v.stock_on_hand) || 0), 0);

      return {
        id: data.id,
        title: data.title,
        slug: data.slug,
        description: data.description,
        priceBrl: (data.price_cents || 0) / 100,
        compareAtPriceBrl: data.compare_at_cents ? data.compare_at_cents / 100 : null,
        stockQuantity,
        status: data.status,
        storeId: data.store_id,
        images: (data.media || []).map((m: any) => m.url),
      };
    },
  catalog_list_categories: async (ctx, args) => {
      let query = ctx.supabase
        .from("categories")
        .select("id, name, slug, icon_url, custom_icon_url, icon_name, sort_order, parent_id")
        .order("sort_order", { ascending: true });

      if (args.storeId) {
        query = query.eq("store_id", args.storeId);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      return {
        count: data?.length || 0,
        categories: (data || []).map((c: any) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          icon: c.icon_url || c.custom_icon_url || c.icon_name || null,
          parentId: c.parent_id,
        })),
      };
    },
  update_product_stock: async (ctx, args) => {
      const nowIso = new Date().toISOString();
      const { data: product } = await ctx.supabase
        .from("products")
        .select("id, title")
        .eq("id", args.productId)
        .eq("store_id", args.storeId)
        .maybeSingle();

      if (!product) {
        throw new Error(`Produto não encontrado ou não pertence à loja ${args.storeId}.`);
      }

      const { data: variant } = await ctx.supabase
        .from("product_variants")
        .select("id")
        .eq("product_id", args.productId)
        .limit(1)
        .maybeSingle();

      if (variant) {
        const { error: varErr } = await ctx.supabase
          .from("product_variants")
          .update({ stock_on_hand: args.stockQuantity, updated_at: nowIso })
          .eq("id", variant.id);
        if (varErr) throw new Error(varErr.message);
      } else {
        const { error: insErr } = await ctx.supabase
          .from("product_variants")
          .insert({ product_id: args.productId, stock_on_hand: args.stockQuantity });
        if (insErr) throw new Error(insErr.message);
      }

      return {
        success: true,
        productId: product.id,
        title: product.title,
        newStockQuantity: args.stockQuantity,
        updatedAt: nowIso,
      };
    },
  get_store_directory_info: async (ctx, args) => {
      const isUuid = /^[0-9a-fA-F-]{36}$/.test(args.slugOrId);
      const query = ctx.supabase
        .from("stores")
        .select("id, name, slug, description, logo_url, phone, address, city, state, google_rating, verified_badge_url, settings")
        .limit(1);

      if (isUuid) {
        query.eq("id", args.slugOrId);
      } else {
        query.eq("slug", args.slugOrId);
      }

      const { data, error } = await query.maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error(`Empresa com slug/ID "${args.slugOrId}" não encontrada no diretório.`);

      return {
        id: data.id,
        name: data.name,
        slug: data.slug,
        description: data.description,
        logoUrl: data.logo_url,
        phone: data.phone,
        whatsapp: data.phone || (data.settings as any)?.whatsapp || null,
        city: data.city,
        state: data.state,
        rating: data.google_rating ?? null,
        isVerified: Boolean(data.verified_badge_url),
      };
    },
  directory_list_featured_stores: async (ctx, args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 30);
      let query = ctx.supabase
        .from("stores")
        .select("id, name, slug, description, logo_url, city, state, google_rating, verified_badge_url")
        .eq("is_active", true)
        .order("google_rating", { ascending: false, nullsFirst: false })
        .limit(limit);

      if (args.city) query = query.ilike("city", `%${args.city}%`);
      if (args.state) query = query.eq("state", args.state.toUpperCase());

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      return {
        count: data?.length || 0,
        stores: (data || []).map((s: any) => ({
          id: s.id,
          name: s.name,
          slug: s.slug,
          description: s.description,
          logoUrl: s.logo_url,
          city: s.city,
          state: s.state,
          rating: s.google_rating ?? null,
          isVerified: Boolean(s.verified_badge_url),
        })),
      };
    },
  wms_list_pending_orders: async (ctx, args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 50);
      const { data, error } = await ctx.supabase
        .from("orders")
        .select("id, status, total_cents, created_at, customer_snapshot, shipping_address, payments(status, method)")
        .eq("store_id", args.storeId)
        .in("status", ["paid", "preparing", "confirmed"])
        .order("created_at", { ascending: true })
        .limit(limit);

      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        pendingCount: data?.length || 0,
        orders: (data || []).map((o: any) => {
          const payment = Array.isArray(o.payments) ? o.payments[0] : o.payments;
          const snap = (o.customer_snapshot || {}) as Record<string, any>;
          return {
            orderId: o.id,
            status: o.status,
            paymentStatus: payment?.status || o.status,
            totalBrl: (o.total_cents || 0) / 100,
            customerName: snap.full_name || snap.name || "Cliente",
            deliveryAddress: o.shipping_address || null,
            createdAt: o.created_at,
          };
        }),
      };
    },
  logistics_track_shipment: async (ctx, args) => {
      const val = args.trackingCodeOrOrderId.trim();
      const isUuid = /^[0-9a-fA-F-]{36}$/.test(val);

      let query = ctx.supabase
        .from("shipments")
        .select("id, order_id, tracking_code, status, carrier_name, estimated_delivery, shipped_at, delivered_at, notes, updated_at")
        .limit(1);

      if (isUuid) {
        query = query.or(`id.eq.${val},order_id.eq.${val}`);
      } else {
        query = query.eq("tracking_code", val);
      }

      if (args.storeId) {
        query = query.eq("store_id", args.storeId);
      }

      const { data, error } = await query.maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) {
        return {
          found: false,
          message: `Nenhum envio localizado para o identificador "${val}".`,
        };
      }

      return {
        found: true,
        deliveryId: data.id,
        orderId: data.order_id,
        trackingCode: data.tracking_code,
        carrierName: data.carrier_name || "MotoLink",
        status: data.status,
        estimatedDeliveryAt: data.estimated_delivery || null,
        shippedAt: data.shipped_at || null,
        deliveredAt: data.delivered_at || null,
        notes: data.notes || null,
        lastUpdate: data.updated_at,
      };
    },
  orders_get_order_details: async (ctx, args) => {
      const { data, error } = await ctx.supabase
        .from("orders")
        .select("id, status, total_cents, subtotal_cents, shipping_cents, discount_cents, customer_snapshot, shipping_address, created_at, payments(status, method), items:order_items(id, item_id, product_title, qty, unit_price_cents, total_cents)")
        .eq("id", args.orderId)
        .eq("store_id", args.storeId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) throw new Error(`Pedido "${args.orderId}" não encontrado na loja ${args.storeId}.`);

      const payment = Array.isArray((data as any).payments) ? (data as any).payments[0] : (data as any).payments;
      const snap = ((data as any).customer_snapshot || {}) as Record<string, any>;

      return {
        orderId: data.id,
        status: data.status,
        paymentStatus: payment?.status || data.status,
        paymentMethod: payment?.method || null,
        totals: {
          subtotalBrl: (data.subtotal_cents || 0) / 100,
          shippingBrl: (data.shipping_cents || 0) / 100,
          discountBrl: (data.discount_cents || 0) / 100,
          totalBrl: (data.total_cents || 0) / 100,
        },
        customer: {
          name: snap.full_name || snap.name || null,
          email: snap.email || null,
          phone: snap.phone || null,
        },
        deliveryAddress: data.shipping_address,
        createdAt: data.created_at,
        items: (data.items || []).map((it: any) => ({
          id: it.id,
          productId: it.item_id,
          title: it.product_title,
          quantity: it.qty,
          unitPriceBrl: (it.unit_price_cents || 0) / 100,
          totalPriceBrl: (it.total_cents || 0) / 100,
        })),
      };
    },
  orders_update_order_status: async (ctx, args) => {
      const { data, error } = await ctx.supabase
        .from("orders")
        .update({
          status: args.newStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", args.orderId)
        .eq("store_id", args.storeId)
        .select("id, status, updated_at")
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) throw new Error(`Pedido "${args.orderId}" não pertence à loja ${args.storeId}.`);

      return {
        success: true,
        orderId: data.id,
        previousStatus: undefined,
        currentStatus: data.status,
        updatedAt: data.updated_at,
        note: args.note || null,
      };
    },
  scheduling_list_available_slots: async (ctx, args) => {
      const targetDate = new Date(`${args.date}T12:00:00-03:00`);
      const dayOfWeek = Number.isNaN(targetDate.getTime()) ? new Date().getDay() : targetDate.getDay();
      const dayStart = `${args.date}T00:00:00-03:00`;
      const dayEnd = `${args.date}T23:59:59-03:00`;

      const [{ data: service }, { data: resources }, { data: booked }] = await Promise.all([
        args.serviceId
          ? ctx.supabase
              .from("booking_services")
              .select("id, title, duration_minutes")
              .eq("id", args.serviceId)
              .eq("store_id", args.storeId)
              .maybeSingle()
          : ctx.supabase
              .from("booking_services")
              .select("id, title, duration_minutes")
              .eq("store_id", args.storeId)
              .eq("status", "active")
              .limit(1)
              .maybeSingle(),
        ctx.supabase
          .from("booking_resources")
          .select("id, name, capacity, availabilities:booking_resource_availabilities(day_of_week, start_time, end_time)")
          .eq("store_id", args.storeId)
          .eq("status", "active"),
        ctx.supabase
          .from("booking_appointments")
          .select("scheduled_at, duration_minutes, resource_id")
          .eq("store_id", args.storeId)
          .in("status", ["pending", "confirmed"])
          .gte("scheduled_at", dayStart)
          .lte("scheduled_at", dayEnd),
      ]);

      const durationMinutes = Number(service?.duration_minutes || 60);
      const dayAvailabilities = ((resources as any[]) || []).flatMap((r) =>
        ((r.availabilities as any[]) || []).filter((a) => Number(a.day_of_week) === dayOfWeek),
      );

      const candidateSlots: string[] = [];
      const availabilityConfigured = dayAvailabilities.length > 0;
      if (availabilityConfigured) {
        const slotSet = new Set<string>();
        for (const av of dayAvailabilities) {
          const [sh, sm] = String(av.start_time || "08:00").split(":").map(Number);
          const [eh, em] = String(av.end_time || "18:00").split(":").map(Number);
          let cur = sh * 60 + (sm || 0);
          const end = eh * 60 + (em || 0);
          while (cur + durationMinutes <= end && slotSet.size < 24) {
            const hh = String(Math.floor(cur / 60)).padStart(2, "0");
            const mm = String(cur % 60).padStart(2, "0");
            slotSet.add(`${hh}:${mm}`);
            cur += durationMinutes;
          }
        }
        candidateSlots.push(...Array.from(slotSet).sort());
      }

      const occupiedHours = new Set(
        ((booked as any[]) || []).map((b) => {
          const d = new Date(b.scheduled_at);
          return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
        }),
      );
      const availableSlots = candidateSlots.filter((s) => !occupiedHours.has(s));

      return {
        storeId: args.storeId,
        date: args.date,
        serviceTitle: service?.title || null,
        availabilityConfigured,
        availableSlots,
        bookedCount: occupiedHours.size,
        timezone: "America/Sao_Paulo",
        durationMinutes,
      };
    },
  tourism_get_trip_reconciliation_brief: async (ctx, args) => {
    const { computeTripOperationalPendings } = await import("@/lib/travel-document-conflicts");
    const [{ data: trip, error: tripErr }, { data: ingestions }, { data: conflicts }, { data: contracts }, { data: vouchers }] =
      await Promise.all([
        ctx.supabase
          .from("tourism_trips")
          .select("id, title, destination_city, travel_start_date, travel_end_date, status")
          .eq("id", args.tripId)
          .eq("store_id", args.storeId)
          .maybeSingle(),
        ctx.supabase
          .from("travel_document_ingestions")
          .select("id, source_kind, operator_code, content_sha256, normalized_payload, extraction_status, created_at")
          .eq("store_id", args.storeId)
          .order("created_at", { ascending: false })
          .limit(20),
        ctx.supabase
          .from("travel_document_conflicts")
          .select("id, field_path, status, severity")
          .eq("store_id", args.storeId)
          .eq("status", "open"),
        ctx.supabase
          .from("travel_contracts")
          .select("id, status, signed_at, updated_at")
          .eq("store_id", args.storeId)
          .eq("trip_id", args.tripId)
          .order("updated_at", { ascending: false })
          .limit(1),
        ctx.supabase
          .from("travel_vouchers")
          .select("id, status, created_at")
          .eq("store_id", args.storeId)
          .eq("trip_id", args.tripId),
      ]);

    if (tripErr) throw new Error(tripErr.message);
    if (!trip) throw new Error(`Viagem "${args.tripId}" não encontrada na agência autorizada.`);

    const latestContract = Array.isArray(contracts) && contracts[0] ? contracts[0] : null;
    const contractStatus = (latestContract?.status as "missing" | "draft" | "sent" | "signed" | "cancelled") || "missing";
    const openConflictsList = Array.isArray(conflicts) ? conflicts : [];
    const ingestionList = Array.isArray(ingestions) ? ingestions : [];
    const voucherList = Array.isArray(vouchers) ? vouchers : [];

    const hasConfirmedPaymentReceipt = ingestionList.some(
      (i: any) => i.source_kind === "payment_receipt" && i.extraction_status !== "failed",
    );
    const hasIssuedVoucherOrTicket =
      voucherList.some((v: any) => v.status === "issued" || v.status === "active") ||
      ingestionList.some((i: any) => i.source_kind === "voucher" && i.extraction_status !== "failed");

    const evaluation = computeTripOperationalPendings({
      contractStatus,
      requireSignedContractBeforeIssuance: true,
      openConflictsCount: openConflictsList.length,
      hasConfirmedPaymentReceipt,
      hasIssuedVoucherOrTicket,
      departureDateIso: (trip as any).travel_start_date || null,
    });

    return {
      mode: "read_only_no_external_effects",
      tripId: trip.id,
      storeId: args.storeId,
      unitId: args.unitId || null,
      title: trip.title,
      destination: trip.destination_city,
      departureDate: trip.travel_start_date,
      contractStatus,
      openConflictsCount: openConflictsList.length,
      readyForIssuance: evaluation.readyForIssuance,
      readyForBoarding: evaluation.readyForBoarding,
      pendings: evaluation.pendings,
      sources: ingestionList.slice(0, 10).map((i: any) => ({
        ingestionId: i.id,
        sourceKind: i.source_kind,
        operatorCode: i.operator_code,
        stableExternalId:
          i.stable_external_id ||
          i.normalized_payload?.stable_external_id ||
          i.normalized_payload?.stableExternalId ||
          i.content_sha256 ||
          null,
        createdAt: i.created_at,
      })),
    };
  },
  tourism_prepare_traveler_pack_art: async (ctx, args) => {
    const { buildSanitizedTravelShareArt } = await import("@/lib/tourism/traveler-pack-and-kanban");
    const [{ data: trip, error: tripErr }, { data: confirmations }] = await Promise.all([
      ctx.supabase
        .from("tourism_trips")
        .select("id, title, destination_city, travel_start_date, travel_end_date, notes")
        .eq("id", args.tripId)
        .eq("store_id", args.storeId)
        .maybeSingle(),
      ctx.supabase
        .from("trip_confirmation_items")
        .select("locator_code, provider_name")
        .eq("trip_id", args.tripId)
        .eq("store_id", args.storeId),
    ]);
    if (tripErr) throw new Error(tripErr.message);
    if (!trip) throw new Error(`Viagem "${args.tripId}" não encontrada na agência autorizada.`);

    const knownLocators = ((confirmations as any[]) || [])
      .map((c) => String(c.locator_code || "").trim())
      .filter(Boolean);

    return {
      mode: "draft_sanitized_no_external_effects",
      tripId: trip.id,
      art: buildSanitizedTravelShareArt({
        destination: trip.destination_city || trip.title || "Destino",
        dateRangeLabel: [trip.travel_start_date, trip.travel_end_date].filter(Boolean).join(" a "),
        rawHighlights: [trip.title || "", (trip as any).notes || ""].filter(Boolean),
        knownLocators,
      }),
    };
  },
  tourism_project_trello_boarding_card: async (ctx, args) => {
    const { buildTrelloBoardingProjection } = await import("@/lib/tourism/traveler-pack-and-kanban");
    const [{ data: trip, error: tripErr }, { data: openConflicts }] = await Promise.all([
      ctx.supabase
        .from("tourism_trips")
        .select("id, title, destination_city, travel_start_date, status")
        .eq("id", args.tripId)
        .eq("store_id", args.storeId)
        .maybeSingle(),
      ctx.supabase
        .from("travel_document_conflicts")
        .select("id")
        .eq("store_id", args.storeId)
        .eq("status", "open"),
    ]);
    if (tripErr) throw new Error(tripErr.message);
    if (!trip) throw new Error(`Viagem "${args.tripId}" não encontrada na agência autorizada.`);

    const projection = buildTrelloBoardingProjection({
      storeId: args.storeId,
      tripId: trip.id,
      travelerDisplayName: trip.title || "Viajante",
      destination: trip.destination_city || "Destino",
      departureDateIso: trip.travel_start_date || new Date().toISOString().slice(0, 10),
      operationalStage: trip.status === "completed" ? "completed" : "pre_boarding",
      pendingsCount: Array.isArray(openConflicts) ? openConflicts.length : 0,
      existingCardsByProjectionKey: {},
    });

    return {
      mode: "dry_run_projection_no_external_write",
      projection,
    };
  },
  tourism_evaluate_flight_checkin: async (_ctx, args) => {
    const { evaluateCheckinWindowPolicy } = await import("@/lib/tourism/checkin-window-policy");
    return {
      mode: "read_only_policy_evaluation",
      storeId: args.storeId,
      evaluation: evaluateCheckinWindowPolicy({
        airlineCode: args.airlineCode,
        isInternational: Boolean(args.isInternational),
        departureAtUtc: args.departureAtUtc,
        alreadyCheckedInByAirline: Boolean(args.alreadyCheckedInByAirline),
        passengerDataConfirmedForLatamAuto: Boolean(args.passengerDataConfirmedForLatamAuto),
      }),
    };
  },
  tourism_get_trip_manifest: async (ctx, args) => {
      const [{ data: trip, error: tripErr }, { data: paxRows }, { data: confirmationItems }] = await Promise.all([
        ctx.supabase
          .from("tourism_trips")
          .select("id, title, destination_city, travel_start_date, travel_end_date, status, adults_count, children_count, flights, rooms, notes")
          .eq("id", args.tripId)
          .eq("store_id", args.storeId)
          .maybeSingle(),
        ctx.supabase
          .from("trip_passengers")
          .select("id, full_name, document, birth_date, seat_number, room_id, is_lead_passenger")
          .eq("trip_id", args.tripId)
          .eq("store_id", args.storeId),
        ctx.supabase
          .from("trip_confirmation_items")
          .select("id, item_type, provider_name, locator_code, status, service_date")
          .eq("trip_id", args.tripId)
          .eq("store_id", args.storeId),
      ]);

      if (tripErr) throw new Error(tripErr.message);
      if (!trip) throw new Error(`Viagem "${args.tripId}" não encontrada na agência ${args.storeId}.`);

      const rawPassengers = Array.isArray(paxRows) ? paxRows : [];
      const jsonFlights = Array.isArray((trip as any).flights) ? (trip as any).flights : [];
      const dbLocators = ((confirmationItems as any[]) || []).map((c) => ({
        provider: c.provider_name || c.item_type || "Fornecedor",
        code: c.locator_code,
        itemType: c.item_type || "other",
        status: c.status || "confirmed",
      }));
      const jsonLocators = jsonFlights
        .filter((f: any) => f?.locator || f?.record_locator || f?.pnr)
        .map((f: any) => ({
          provider: f.airline || f.provider || "Reserva",
          code: f.locator || f.record_locator || f.pnr,
          flightNumber: f.flightNumber || f.flight_number || null,
        }));

      return {
        tripId: trip.id,
        title: trip.title,
        destination: trip.destination_city,
        departureDate: trip.travel_start_date,
        returnDate: trip.travel_end_date,
        status: trip.status,
        passengerCount: rawPassengers.length,
        maxCapacity: Number((trip as any).adults_count || 0) + Number((trip as any).children_count || 0),
        passengers: rawPassengers.map((p: any) => ({
          id: p.id,
          fullName: p.full_name,
          documentNumberMasked: p.document ? `***${String(p.document).slice(-4)}` : null,
          seatNumber: p.seat_number || null,
          roomId: p.room_id || null,
          isLeadPassenger: Boolean(p.is_lead_passenger),
        })),
        locators: [...dbLocators, ...jsonLocators],
      };
    },
  tourism_list_proposals: async (ctx, args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 15, 1), 30);
      const { data, error } = await ctx.supabase
        .from("travel_proposals")
        .select("id, title, client_name, destination_city, pricing, status, created_at, travel_start_date, travel_end_date")
        .eq("store_id", args.storeId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        count: data?.length || 0,
        proposals: (data || []).map((p: any) => {
          const pricing = (p.pricing || {}) as Record<string, any>;
          const totalCents =
            Number(pricing.total_cents || pricing.totalCents || 0) ||
            Math.round(Number(pricing.total || pricing.totalBrl || 0) * 100);
          return {
            id: p.id,
            title: p.title,
            clientName: p.client_name,
            destination: p.destination_city,
            totalBrl: Number((totalCents / 100).toFixed(2)),
            status: p.status,
            travelStartDate: p.travel_start_date || null,
            travelEndDate: p.travel_end_date || null,
            createdAt: p.created_at,
          };
        }),
      };
    },
  tourism_list_departures_kanban: async (ctx, args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 50);
      let query = ctx.supabase
        .from("travel_departures_kanban")
        .select("id, client_name, client_phone, destination, departure_date, return_date, stage, passengers_count, flight_number, hotel_name, destination_type")
        .eq("store_id", args.storeId)
        .order("departure_date", { ascending: true })
        .limit(limit);

      if (args.stage) {
        query = query.eq("stage", args.stage);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        count: data?.length || 0,
        departures: (data || []).map((d: any) => ({
          departureId: d.id,
          clientName: d.client_name,
          clientPhone: d.client_phone,
          destination: d.destination,
          departureDate: d.departure_date,
          returnDate: d.return_date,
          stage: d.stage,
          passengersCount: d.passengers_count,
          flightNumber: d.flight_number,
          hotelName: d.hotel_name,
          destinationType: d.destination_type,
        })),
      };
    },
  proposals_list_store_proposals: async (ctx, args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 50);
      let query = ctx.supabase
        .from("quotes")
        .select("id, quote_number, guest_name, guest_email, total_cents, status, valid_until, created_at")
        .eq("store_id", args.storeId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (args.status) {
        query = query.eq("status", args.status);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        count: data?.length || 0,
        proposals: (data || []).map((p: any) => ({
          id: p.id,
          title: p.quote_number || `Orçamento ${String(p.id).slice(0, 8)}`,
          clientName: p.guest_name || "Cliente",
          clientEmail: p.guest_email || null,
          totalBrl: (p.total_cents || 0) / 100,
          status: p.status,
          validUntil: p.valid_until,
          createdAt: p.created_at,
        })),
      };
    },
  contracts_get_contract_status: async (ctx, args) => {
      const cleanToken = args.contractIdOrToken.trim();
      const isUuid = /^[0-9a-fA-F-]{36}$/.test(cleanToken);
      let query = ctx.supabase
        .from("contracts")
        .select("id, title, status, verification_code, current_version, is_settled, created_at, updated_at")
        .eq("store_id", args.storeId)
        .limit(1);

      if (isUuid) {
        query = query.or(`id.eq.${cleanToken},verification_code.eq.${cleanToken}`);
      } else {
        query = query.eq("verification_code", cleanToken);
      }

      const { data, error } = await query.maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error(`Contrato "${cleanToken}" não localizado.`);

      const { data: latestVer } = await ctx.supabase
        .from("contract_versions")
        .select("id, is_sealed, sealed_at")
        .eq("contract_id", data.id)
        .eq("version_number", data.current_version || 1)
        .maybeSingle();

      const { data: envelopes } = latestVer?.id
        ? await ctx.supabase
            .from("signature_envelopes")
            .select("signer_name, signer_email, status, signed_at")
            .eq("contract_version_id", latestVer.id)
        : { data: [] };

      const envList = (envelopes as any[]) || [];
      const firstSigned = envList.find((e) => e.signed_at);

      return {
        id: data.id,
        title: data.title,
        status: data.status,
        isSigned: data.status === "completed" || Boolean(firstSigned),
        isSealed: Boolean(latestVer?.is_sealed),
        isSettled: Boolean(data.is_settled),
        verificationCode: data.verification_code,
        signersCount: envList.length,
        signedCount: envList.filter((e) => e.status === "signed").length,
        signedAt: firstSigned?.signed_at || null,
        signers: envList.map((e) => ({
          name: e.signer_name,
          status: e.status,
          signedAt: e.signed_at,
        })),
      };
    },
  pos_get_cash_status: async (ctx, args) => {
      const { data: openRegister, error: regErr } = await ctx.supabase
        .from("cash_registers")
        .select("id, opened_by, opened_at, initial_balance_cents, expected_closing_balance_cents, status")
        .eq("store_id", args.storeId)
        .eq("status", "open")
        .order("opened_at", { ascending: false })
        .maybeSingle();

      if (regErr) throw new Error(regErr.message);

      return {
        isOpen: Boolean(openRegister),
        registerId: openRegister?.id || null,
        operatorId: openRegister?.opened_by || null,
        openedAt: openRegister?.opened_at || null,
        openingAmountBrl: openRegister ? (openRegister.initial_balance_cents || 0) / 100 : 0,
        currentCashBrl: openRegister
          ? ((openRegister.expected_closing_balance_cents ?? openRegister.initial_balance_cents) || 0) / 100
          : 0,
      };
    },
  financial_get_cash_flow_summary: async (ctx, args) => {
      const sinceDate = new Date(Date.now() - (args.days || 30) * 86400000).toISOString();

      const { data: orders, error } = await ctx.supabase
        .from("orders")
        .select("total_cents, status, payments(status, method)")
        .eq("store_id", args.storeId)
        .in("status", ["paid", "completed", "shipped", "delivered"])
        .gte("created_at", sinceDate);

      if (error) throw new Error(error.message);

      let grossRevenueCents = 0;
      const byMethod: Record<string, number> = {};

      for (const ord of orders || []) {
        grossRevenueCents += ord.total_cents || 0;
        const firstPayment = Array.isArray((ord as any).payments) ? (ord as any).payments[0] : (ord as any).payments;
        const method = firstPayment?.method || "outros";
        byMethod[method] = (byMethod[method] || 0) + ((ord.total_cents || 0) / 100);
      }

      return {
        storeId: args.storeId,
        periodDays: args.days || 30,
        paidOrdersCount: orders?.length || 0,
        grossRevenueBrl: grossRevenueCents / 100,
        revenueByMethodBrl: byMethod,
      };
    },
  hr_list_team_members: async (ctx, args) => {
      const { data, error } = await ctx.supabase
        .from("workspace_members")
        .select("id, role, created_at, default_department_slug, attendance_presence, profile:profiles(id, full_name, phone, avatar_url)")
        .eq("store_id", args.storeId);

      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        memberCount: data?.length || 0,
        members: (data || []).map((m: any) => ({
          memberId: m.id,
          profileId: m.profile?.id || null,
          role: m.role,
          name: m.profile?.full_name || "Membro",
          phone: m.profile?.phone || null,
          department: m.default_department_slug || "geral",
          presence: m.attendance_presence || "offline",
          avatarUrl: m.profile?.avatar_url,
          joinedAt: m.created_at,
        })),
      };
    },
  fiscal_get_invoice_status: async (ctx, args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 50);
      const { data, error } = await ctx.supabase
        .from("store_nfe_invoices")
        .select("id, order_id, invoice_type, nfe_key, nfe_number, nfe_serie, danfe_pdf_url, status, valor_total_cents, issued_at, created_at")
        .eq("store_id", args.storeId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        count: data?.length || 0,
        invoices: (data || []).map((inv: any) => ({
          id: inv.id,
          orderId: inv.order_id,
          invoiceType: inv.invoice_type,
          accessKey: inv.nfe_key,
          number: inv.nfe_number,
          series: inv.nfe_serie,
          danfeUrl: inv.danfe_pdf_url || null,
          status: inv.status,
          totalBrl: (inv.valor_total_cents || 0) / 100,
          issuedAt: inv.issued_at || inv.created_at,
        })),
      };
    },
  marketplaces_get_sync_health: async (ctx, args) => {
      const { data: channels, error } = await ctx.supabase
        .from("marketplace_connectors")
        .select("id, platform, name, status, sync_status, last_sync_at, error_message")
        .eq("store_id", args.storeId);

      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        channels: (channels || []).map((ch: any) => ({
          connectorId: ch.id,
          channel: ch.platform,
          name: ch.name,
          status: ch.status,
          syncStatus: ch.sync_status,
          lastSync: ch.last_sync_at,
          errorMessage: ch.error_message || null,
        })),
      };
    },
  support_list_active_threads: async (ctx, args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 15, 1), 30);
      const { data, error } = await ctx.supabase
        .from("chat_threads")
        .select("id, customer_id, guest_email, status, last_message_at, unread_count")
        .eq("store_id", args.storeId)
        .eq("status", args.status || "open")
        .order("last_message_at", { ascending: false })
        .limit(limit);

      if (error) throw new Error(error.message);

      return {
        storeId: args.storeId,
        count: data?.length || 0,
        threads: (data || []).map((t: any) => ({
          threadId: t.id,
          customerId: t.customer_id,
          guestEmail: t.guest_email,
          status: t.status,
          unreadCount: t.unread_count || 0,
          lastMessageAt: t.last_message_at,
        })),
      };
    },
  support_get_rma_case_status: async (ctx, args) => {
      const { data, error } = await ctx.supabase
        .from("rma_requests")
        .select("id, order_id, type, status, resolution, notes, requested_at, resolved_at, created_at, updated_at")
        .eq("id", args.rmaId)
        .eq("store_id", args.storeId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) throw new Error(`Chamado RMA "${args.rmaId}" não encontrado.`);

      const { data: rmaItems } = await ctx.supabase
        .from("rma_items")
        .select("photos_jsonb")
        .eq("rma_id", data.id);

      const photosCount = ((rmaItems as any[]) || []).reduce((acc, item) => {
        const list = Array.isArray(item?.photos_jsonb) ? item.photos_jsonb : [];
        return acc + list.length;
      }, 0);

      return {
        rmaId: data.id,
        orderId: data.order_id,
        type: data.type,
        reason: data.notes || null,
        status: data.status,
        refundMethod: data.resolution || null,
        photosCount,
        hasForensics: false,
        forensics: null,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    },
  get_entity_unified_timeline: async (ctx, args) => {
      const storeId = ctx.storeId || ctx.identity?.store_id;
      let query = ctx.supabase
        .from("audit_logs")
        .select("id, user_id, action, entity_type, entity_id, payload_snapshot, created_at")
        .eq("entity_type", args.entityType)
        .eq("entity_id", args.entityId)
        .order("created_at", { ascending: false })
        .limit(args.limit || 50);

      if (storeId) {
        query = query.eq("store_id", storeId);
      }

      const { data, error } = await query;
      if (error) throw error;

      const rows = data || [];
      const userIds = Array.from(new Set(rows.map((e: any) => e.user_id).filter(Boolean)));
      const profileMap = new Map<string, string>();
      if (userIds.length > 0) {
        const { data: profiles } = await ctx.supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", userIds);
        for (const p of profiles || []) {
          if (p.full_name) profileMap.set(p.id, p.full_name);
        }
      }

      return {
        entityType: args.entityType,
        entityId: args.entityId,
        totalEvents: rows.length,
        events: rows.map((e: any) => ({
          id: e.id,
          action: e.action,
          title: e.payload_snapshot?.title || e.action,
          description: e.payload_snapshot?.description || "",
          actor: (e.user_id ? profileMap.get(e.user_id) : null) || "Sistema",
          timestamp: e.created_at,
          metadata: e.payload_snapshot?.metadata || {},
        })),
      };
    },
  crm_create_lead: async (ctx, args) => {
      const estimatedValueCents = args.estimatedBudget
        ? Math.max(0, Math.round(Number(args.estimatedBudget) * 100))
        : 0;
      const { ingestOmnichannelLead } = await import("@/services/omnichannel-lead-ingestion");
      const ingested = await ingestOmnichannelLead(ctx.supabase, {
        storeId: args.storeId,
        source: "site",
        sourceDetail: "MCP Tool",
        fullName: args.name,
        phone: args.phone || null,
        email: args.email || null,
        destination: args.destination || null,
        estimatedValueCents,
        notes: args.notes || null,
        status: "new",
        customFields: Array.isArray(args.tags) && args.tags.length > 0 ? { tags: args.tags } : undefined,
      });

      if (!ingested.success || !ingested.leadId) {
        throw new Error(ingested.reason || "Falha ao criar lead via MCP.");
      }

      if (Array.isArray(args.tags) && args.tags.length > 0) {
        await ctx.supabase
          .from("leads_crm")
          .update({ tags: args.tags, budget_cents: estimatedValueCents || null })
          .eq("id", ingested.leadId)
          .eq("store_id", args.storeId);
      }

      await publishDomainEvent({
        eventName: "lead.created",
        entityType: "lead",
        entityId: ingested.leadId,
        storeId: args.storeId,
        title: `Lead capturado: ${args.name}`,
        description: args.destination ? `Interesse em ${args.destination}` : undefined,
        metadata: { source: "mcp_tool", budget: args.estimatedBudget },
      });

      return {
        success: true,
        leadId: ingested.leadId,
        name: args.name,
        status: "new",
      };
    },
  crm_get_customer_360: async (ctx, args) => {
      const { data: customer, error: custErr } = await ctx.supabase
        .from("customers_crm")
        .select("*")
        .eq("id", args.customerId)
        .eq("store_id", args.storeId)
        .maybeSingle();

      if (custErr) throw new Error(custErr.message);
      if (!customer) throw new Error(`Cliente ${args.customerId} não encontrado.`);

      const { sanitizePostgrestFilterValue } = await import("@/lib/security/operator-url-guard");
      const safePhone = sanitizePostgrestFilterValue(customer.phone || "none", 40) || "none";
      const safeEmail = sanitizePostgrestFilterValue(customer.email || "none", 100) || "none";
      const { data: trips } = await ctx.supabase
        .from("tourism_trips")
        .select("id, trip_number, title, destination_city, travel_start_date, status, total_cents")
        .eq("store_id", args.storeId)
        .or(`customer_id.eq.${args.customerId},client_whatsapp.eq.${safePhone},client_email.eq.${safeEmail}`)
        .order("created_at", { ascending: false })
        .limit(10);

      return {
        customer: {
          id: customer.id,
          fullName: customer.full_name,
          email: customer.email,
          phone: customer.phone,
          document: customer.document,
          status: customer.status,
          tags: customer.tags || [],
          channel: customer.channel,
          createdAt: customer.created_at,
        },
        tripsCount: trips?.length || 0,
        trips: (trips || []).map((t: any) => ({
          tripId: t.id,
          tripNumber: t.trip_number,
          title: t.title,
          destination: t.destination_city,
          startDate: t.travel_start_date,
          status: t.status,
          totalBrl: (t.total_cents || 0) / 100,
        })),
      };
    },
  search_unified_listings: async (ctx, args) => {
      let q = ctx.supabase
        .from("unified_listings_view")
        .select("id, origin, item_type, niche_id, category_id, title, price_cents, images, status, created_at")
        .eq("status", "active")
        .limit(args.limit || 12);

      if (args.niche) {
        q = q.eq("niche_id", args.niche);
      }
      if (args.origin) {
        q = q.eq("origin", args.origin);
      }
      if (args.maxPriceCents) {
        q = q.lte("price_cents", args.maxPriceCents);
      }
      if (args.query) {
        q = q.ilike("title", `%${args.query}%`);
      }

      const { data, error } = await q;
      if (error) {
        throw new Error(`Falha na busca unificada: ${error.message}`);
      }

      return {
        totalFound: data?.length || 0,
        listings: (data || []).map((l: any) => ({
          id: l.id,
          origin: l.origin,
          niche: l.niche_id,
          title: l.title,
          priceBrl: (l.price_cents || 0) / 100,
          coverImage: l.images?.[0] || null,
          status: l.status,
        })),
      };
    },
  transact_unified_listing: async (ctx, args) => {
      const actorId = ctx.identity?.id ? String(ctx.identity.id) : null;
      if (!actorId) {
        throw new Error("Autenticação obrigatória para iniciar compra, reserva ou solicitação via Waesy.");
      }

      const { data: listing, error } = await ctx.supabase
        .from("unified_listings_view")
        .select("*")
        .eq("id", args.listingId)
        .single();

      if (error || listing === null || listing === undefined) {
        throw new Error("Anúncio não localizado para transação.");
      }

      const totalCents = Number(listing.price_cents || 0) * args.quantity;

      const { data: deal, error: dealErr } = await ctx.supabase
        .from("deals")
        .insert({
          classified_id: args.origin === "classified" ? args.listingId : null,
          buyer_id: actorId,
          seller_id: listing.author_id,
          status: "accepted",
          proposed_price_cents: totalCents,
          total_price_cents: totalCents,
          deal_type: args.transactionType === "booking" ? "rental" : "sale",
          is_direct_booking: true,
          terms: args.notes || `Transação iniciada via WebMCP (${args.transactionType}).`,
        })
        .select("id")
        .single();

      if (dealErr || deal === null || deal === undefined) {
        throw new Error(`Falha ao registrar negociação WebMCP: ${dealErr?.message}`);
      }

      return {
        success: true,
        dealId: deal.id,
        transactionType: args.transactionType,
        totalBrl: totalCents / 100,
        listingTitle: listing.title,
      };
    },
  search_hotels_and_resorts: async (ctx, args) => {
      let query = ctx.supabase
        .from("hotels_bank")
        .select("id, name, city, state, stars, regime_options, cover_photo_url, description, internal_rating, website, phone, address")
        .eq("is_active", true);

      if (args.city) query = query.ilike("city", `%${args.city}%`);
      if (args.state) query = query.ilike("state", `%${args.state}%`);
      if (args.minStars) query = query.gte("stars", args.minStars);
      if (args.query) query = query.ilike("name", `%${args.query}%`);

      const { data, error } = await query.order("internal_rating", { ascending: false }).limit(args.limit || 10);
      if (error) throw new Error(`Falha ao buscar hospedagens: ${error.message}`);
      return { total: data?.length || 0, hotels: data || [] };
    },
  search_public_tenders: async (ctx, args) => {
      let query = ctx.supabase
        .from("mined_tenders")
        .select("id, pncp_id, title, agency_name, modality, estimated_amount_cents, publication_date, closing_date, city, uf, portal_url, ai_risk_score, ai_curated_digest");

      if (args.city) query = query.ilike("city", `%${args.city}%`);
      if (args.uf) query = query.ilike("uf", `%${args.uf}%`);
      if (args.query) {
        const { sanitizePostgrestFilterValue } = await import("@/lib/security/operator-url-guard");
        const safeQ = sanitizePostgrestFilterValue(String(args.query), 80);
        if (safeQ) query = query.or(`title.ilike.%${safeQ}%,description.ilike.%${safeQ}%`);
      }

      const { data, error } = await query.order("publication_date", { ascending: false }).limit(args.limit || 10);
      if (error) throw new Error(`Falha ao consultar licitações: ${error.message}`);
      return { total: data?.length || 0, tenders: data || [] };
    },
  search_news_articles: async (ctx, args) => {
      let query = ctx.supabase
        .from("news_articles")
        .select("id, title, slug, subtitle, kicker, category, published_at, reading_time_minutes, source_url, cover_media_url")
        .eq("status", "published");

      if (args.category) query = query.eq("category", args.category);
      if (args.query) query = query.ilike("title", `%${args.query}%`);

      const { data, error } = await query.order("published_at", { ascending: false }).limit(args.limit || 10);
      if (error) throw new Error(`Falha ao buscar notícias: ${error.message}`);
      return { total: data?.length || 0, articles: data || [] };
    },
  meta_ads_diagnose_tracking: async (ctx, args) => {
      const [{ data: config, error }, { data: multiPixels }, { data: metaCred }] = await Promise.all([
        ctx.supabase
          .from("store_pixel_configs")
          .select("meta_pixel_id, meta_capi_token, google_ads_id, ga4_measurement_id, track_whatsapp_leads, track_catalog_views, track_quotes, track_purchases, updated_at")
          .eq("store_id", args.storeId)
          .maybeSingle(),
        (ctx.supabase.from("marketing_source_pixels") as any)
          .select("id, name, provider, external_pixel_id, capi_token_configured, is_default, is_active, last_fired_at")
          .eq("store_id", args.storeId)
          .eq("is_active", true)
          .then((r: any) => r, () => ({ data: [] })),
        ctx.supabase
          .from("integration_credentials")
          .select("id, is_active")
          .eq("store_id", args.storeId)
          .eq("provider", "meta_pixel")
          .eq("is_active", true)
          .maybeSingle()
          .then((r: any) => r, () => ({ data: null })),
      ]);

      if (error) throw new Error(`Falha ao obter telemetria: ${error.message}`);

      const activeSourcePixels = Array.isArray(multiPixels) ? multiPixels : [];
      const hasMultiMetaPixel = activeSourcePixels.some((p: any) => p.provider === "meta_pixel");
      const hasMultiMetaCapi = activeSourcePixels.some((p: any) => p.provider === "meta_pixel" && p.capi_token_configured);
      const hasPixel = Boolean(config?.meta_pixel_id || hasMultiMetaPixel);
      const hasCapi = Boolean(config?.meta_capi_token || metaCred?.is_active || hasMultiMetaCapi);

      return {
        storeId: args.storeId,
        pixelConfigured: hasPixel,
        capiConfigured: hasCapi,
        multiPixelCount: activeSourcePixels.length,
        sourcePixels: activeSourcePixels,
        trackingHealth: hasPixel && hasCapi ? "optimal" : (hasPixel ? "browser_only" : "disabled"),
        enabledEvents: {
          lead: Boolean(config?.track_whatsapp_leads || config?.track_quotes),
          whatsappClick: Boolean(config?.track_whatsapp_leads),
          addToCart: Boolean(config?.track_purchases),
          checkout: Boolean(config?.track_quotes || config?.track_purchases),
        },
        recommendations: !hasCapi
          ? ["Configure o token da Conversions API (CAPI) no cofre seguro (por Pixel ou padrão da loja) para garantir 100% de precisão server-side."]
          : ["Telemetria Multi-Pixel / CAPI ativa. Estágios de CRM e WhatsApp roteiam eventos de qualificação diretamente para os Pixels configurados."],
      };
    },
  crm_sync_qualified_lead_conversion: async (ctx, args) => {
      if (!ctx.storeId || ctx.storeId !== args.storeId) {
        throw new Error("Tenant do contexto não corresponde à loja solicitada.");
      }
      const { data: lead, error } = await ctx.supabase
        .from("leads_crm")
        .select("id, full_name, email, phone, notes, estimated_value_cents, custom_fields")
        .eq("id", args.leadId)
        .eq("store_id", args.storeId)
        .single();

      if (error || !lead) throw new Error("Lead não localizado no CRM da loja.");

      const { dispatchClosedLoopLeadQualification } = await import("@/services/pixels.functions");
      const conversionValue = Number(lead.estimated_value_cents || 0) / 100;
      if (["won", "converted"].includes(args.stage) && conversionValue <= 0) {
        throw new Error("Conversão financeira exige valor persistido maior que zero.");
      }
      const cf = (lead.custom_fields as Record<string, any>) || {};

      const result = await dispatchClosedLoopLeadQualification({
        data: {
          storeId: args.storeId,
          leadId: lead.id,
          stage: args.stage,
          eventId: `lead_${lead.id}_${args.stage}`,
          email: lead.email,
          phone: lead.phone,
          conversionValue,
          fbp: cf.fbp || cf.attribution?.fbp || null,
          fbc: cf.fbc || cf.attribution?.fbc || null,
          clientUserAgent: cf.userAgent || cf.attribution?.userAgent || null,
          sourceUrl: cf.sourceUrl || cf.attribution?.sourceUrl || null,
          adId: cf.meta_ad_id || cf.ad_id || cf.attribution?.ad_id || null,
          campaignId: cf.meta_campaign_id || cf.campaign_id || cf.attribution?.campaign_id || null,
          formId: cf.meta_form_id || cf.form_id || cf.attribution?.form_id || null,
          sourcePixelId: cf.source_pixel_id || cf.attribution?.source_pixel_id || null,
        },
      });

      if (!result.success) {
        throw new Error("A conversão qualificada não foi entregue a nenhum canal conectado.");
      }

      return {
        status: "synced",
        leadId: lead.id,
        leadName: lead.full_name,
        targetStage: args.stage,
        conversionValue,
        telemetry: result,
      };
    },
  meta_ads_get_closed_loop_roas: async (ctx, args) => {
      if (!ctx.storeId || ctx.storeId !== args.storeId) {
        throw new Error("Tenant do contexto não corresponde à loja solicitada.");
      }
      const [{ data: campaigns }, { data: leads }, { data: telemetry }, { data: pixels }] = await Promise.all([
        (ctx.supabase.from("store_ad_campaigns") as any)
          .select("id, title, external_campaign_id, spend_cents, status")
          .eq("store_id", args.storeId),
        ctx.supabase
          .from("leads_crm")
          .select("id, status, source, estimated_value_cents")
          .eq("store_id", args.storeId),
        (ctx.supabase.from("lead_conversion_telemetry") as any)
          .select("id, event_name, status, source_pixel_id, external_pixel_id")
          .eq("store_id", args.storeId)
          .order("created_at", { ascending: false })
          .limit(200),
        (ctx.supabase.from("marketing_source_pixels") as any)
          .select("id, name, external_pixel_id, is_default, is_active")
          .eq("store_id", args.storeId)
          .then((r: any) => r, () => ({ data: [] })),
      ]);

      const totalSpendCents = ((campaigns as any[]) || []).reduce((acc, c) => acc + Number(c.spend_cents || 0), 0);
      const totalLeads = (leads || []).length;
      const wonStatuses = new Set(["won", "converted", "closed", "ganho", "fechado"]);
      const wonLeads = (leads || []).filter((l: any) => wonStatuses.has(String(l.status || "").toLowerCase()));
      const wonRevenueCents = wonLeads.reduce((acc: number, l: any) => acc + Number(l.estimated_value_cents || 0), 0);
      const deliveredCapi = ((telemetry as any[]) || []).filter((t) => t.status === "delivered").length;

      return {
        storeId: args.storeId,
        campaignsCount: (campaigns || []).length,
        activePixelsCount: (pixels || []).length,
        totalLeads,
        wonDealsCount: wonLeads.length,
        totalSpendBrl: Number((totalSpendCents / 100).toFixed(2)),
        wonRevenueBrl: Number((wonRevenueCents / 100).toFixed(2)),
        roas: totalSpendCents > 0 ? Number((wonRevenueCents / totalSpendCents).toFixed(2)) : null,
        cplBrl: totalLeads > 0 && totalSpendCents > 0 ? Number(((totalSpendCents / totalLeads) / 100).toFixed(2)) : null,
        capiDeliveredCount: deliveredCapi,
        telemetryTotal: (telemetry || []).length,
      };
    },
  mining_query_mined_catalog: async (ctx, args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 20);
      const q = String(args.query || "").trim();
      if (args.source === "news") {
        let query = ctx.supabase
          .from("mined_articles")
          .select("id, title, slug, category, city, summary, published_at")
          .order("published_at", { ascending: false })
          .limit(limit);
        if (q) query = query.ilike("title", `%${q}%`);
        if (args.city) query = query.ilike("city", `%${args.city}%`);
        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return { source: "news", total: data?.length || 0, items: data || [] };
      }
      if (args.source === "jobs") {
        let query = ctx.supabase
          .from("jobs")
          .select("id, title, company_name, location_city, location_state, salary_display, contract_type, created_at")
          .order("created_at", { ascending: false })
          .limit(limit);
        if (q) query = query.ilike("title", `%${q}%`);
        if (args.city) query = query.ilike("location_city", `%${args.city}%`);
        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return { source: "jobs", total: data?.length || 0, items: data || [] };
      }
      if (args.source === "events") {
        let query = ctx.supabase
          .from("events")
          .select("id, title, slug, city, state, start_date, venue_name")
          .order("start_date", { ascending: true })
          .limit(limit);
        if (q) query = query.ilike("title", `%${q}%`);
        if (args.city) query = query.ilike("city", `%${args.city}%`);
        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return { source: "events", total: data?.length || 0, items: data || [] };
      }
      let query = ctx.supabase
        .from("directory_listings")
        .select("id, business_name, category, city, state, address, contact_phone, contact_whatsapp, website_url")
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (q) query = query.ilike("business_name", `%${q}%`);
      if (args.city) query = query.ilike("city", `%${args.city}%`);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return { source: "places", total: data?.length || 0, items: data || [] };
    },
  connector_github_ops: async (ctx, args) => {
      if (!ctx.identity?.id) {
        throw new Error("Autenticação obrigatória para operar o conector GitHub.");
      }
      const { getDecryptedConnectorCredentialsForUser, extractConnectorToken } = await import(
        "@/services/ai-connectors-secrets.server"
      );
      if (args.action === "push_files") {
        const { runDeployFilesToGitHubForUser } = await import("@/services/copilot-deploy.functions");
        return runDeployFilesToGitHubForUser(ctx.identity.id, {
          repoName: String(args.repoName || "waesy-copilot-app"),
          isPrivate: args.isPrivate !== false,
          branch: "main",
          files: (args.files && typeof args.files === "object" ? args.files : {}) as Record<string, string>,
        });
      }
      const record = await getDecryptedConnectorCredentialsForUser(ctx.identity.id, "github");
      const token = record ? extractConnectorToken(record.credentials) : "";
      if (!token) {
        throw new Error("Conector GitHub não conectado. Peça ao usuário para configurar em Conectores & MCP.");
      }
      const headers = {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Waesy-Copilot-Agent/1.0",
      };
      if (args.action === "get_file" && args.repoName && args.filePath) {
        const res = await fetch(
          `https://api.github.com/repos/${String(args.repoName)}/contents/${encodeURIComponent(String(args.filePath))}`,
          { headers },
        );
        if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
        const json = (await res.json()) as { content?: string; encoding?: string; html_url?: string };
        const decoded =
          json.encoding === "base64" && json.content
            ? Buffer.from(json.content, "base64").toString("utf8").slice(0, 8000)
            : "";
        return { path: args.filePath, url: json.html_url || null, content: decoded };
      }
      const reposRes = await fetch("https://api.github.com/user/repos?per_page=15&sort=updated", { headers });
      if (!reposRes.ok) throw new Error(`GitHub HTTP ${reposRes.status}`);
      const repos = (await reposRes.json()) as Array<{ full_name: string; html_url: string; private: boolean }>;
      return {
        repositories: repos.map((r) => ({
          fullName: r.full_name,
          url: r.html_url,
          isPrivate: r.private,
        })),
      };
    },
  tourism_duplicate_itinerary: async (ctx, args) => {
      const { randomUUID } = await import("node:crypto");
      const { data: source, error: srcErr } = await ctx.supabase
        .from("travel_proposals")
        .select("*")
        .eq("id", args.sourceProposalId)
        .eq("store_id", args.storeId)
        .maybeSingle();
      if (srcErr || !source) throw new Error("Proposta de origem não encontrada nesta agência.");

      const newToken = `prop-${randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const { data: cloned, error: cloneErr } = await ctx.supabase
        .from("travel_proposals")
        .insert({
          store_id: args.storeId,
          title: args.newTitle,
          client_name: args.newClientName || source.client_name,
          destination_city: source.destination_city,
          destination_iata: source.destination_iata,
          travel_start_date: args.travelStartDate || source.travel_start_date,
          travel_end_date: args.travelEndDate || source.travel_end_date,
          adults_count: source.adults_count,
          children_count: source.children_count,
          options: source.options,
          pricing: source.pricing,
          itinerary: source.itinerary,
          includes: source.includes,
          excludes: source.excludes,
          status: "draft",
          public_token: newToken,
        })
        .select("id, title, public_token")
        .single();

      if (cloneErr || !cloned) throw new Error(`Falha ao duplicar roteiro: ${cloneErr?.message}`);
      return {
        duplicatedProposalId: cloned.id,
        title: cloned.title,
        publicToken: cloned.public_token,
        _summary: `Roteiro duplicado com sucesso: ${cloned.title} (${cloned.id})`,
      };
    },
  workspace_configure_ai_agent: async (ctx, args) => {
      const { data: store } = await ctx.supabase
        .from("stores")
        .select("settings")
        .eq("id", args.storeId)
        .maybeSingle();
      const curSettings = (store?.settings && typeof store.settings === "object" ? store.settings : {}) as Record<string, any>;
      const prevAi = (curSettings.ai_automation_config || {}) as Record<string, any>;
      const nextAi = {
        ...prevAi,
        mode: args.mode,
        ...(args.enabledAgents ? { enabled_agents: args.enabledAgents } : {}),
        humanize_chunks: args.humanizeChunks ?? true,
        voice_replies_enabled: args.voiceRepliesEnabled ?? false,
      };
      const { error } = await ctx.supabase
        .from("stores")
        .update({
          settings: { ...curSettings, ai_automation_config: nextAi },
          updated_at: new Date().toISOString(),
        })
        .eq("id", args.storeId);
      if (error) throw new Error(error.message);
      return {
        storeId: args.storeId,
        aiAutomationConfig: nextAi,
        _summary: `Motor de IA WhatsApp configurado em modo "${args.mode}".`,
      };
    },
};
