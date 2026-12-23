/**
 * contextual-metrics.functions.ts — BFF Canônico de Métricas Contextuais por Módulo
 *
 * Fornece KPIs, séries temporais, distribuições por estágio/status, gargalos e
 * destaques calculados diretamente a partir do banco de dados real (Supabase)
 * com isolamento multi-tenant via `getServerIdentity` + `assertStoreAccess`.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";
import {
  classifyCustomerRecord,
  isMissingColumnError,
} from "@/lib/crm/customer-qualification";

export const CONTEXTUAL_METRICS_MODULES = [
  "tarefas",
  "projetos",
  "pedidos",
  "clientes",
  "comercial",
  "suporte",
  "turismo",
  "financeiro",
  "agenda",
  "estoque",
] as const;

export type ContextualMetricsModule = (typeof CONTEXTUAL_METRICS_MODULES)[number];

export interface ContextualMetricKpi {
  id: string;
  label: string;
  value: number;
  format: "number" | "currency_cents" | "percent" | "days";
  helper?: string;
  tone?: "default" | "primary" | "success" | "warning" | "danger";
}

export interface ContextualMetricSeriesPoint {
  label: string;
  created: number;
  completed: number;
  valueCents?: number;
}

export interface ContextualMetricBreakdownItem {
  id: string;
  label: string;
  count: number;
  percent: number;
  color: string;
  valueCents?: number;
}

export interface ContextualMetricAlert {
  id: string;
  title: string;
  subtitle: string;
  severity: "warning" | "danger" | "info";
  to: string;
}

export interface ContextualMetricHighlight {
  id: string;
  label: string;
  subtitle?: string;
  count: number;
  secondaryValue?: string;
}

export interface ContextualMetricsPayload {
  module: ContextualMetricsModule;
  title: string;
  subtitle: string;
  periodDays: number;
  primaryRoute: string;
  kpis: ContextualMetricKpi[];
  series: ContextualMetricSeriesPoint[];
  breakdowns: ContextualMetricBreakdownItem[];
  breakdownTitle: string;
  alerts: ContextualMetricAlert[];
  highlights: ContextualMetricHighlight[];
  highlightsTitle: string;
  generatedAt: string;
}

const InputSchema = z.object({
  module: z.enum(CONTEXTUAL_METRICS_MODULES),
  periodDays: z.number().int().min(1).max(3650).default(30),
  projectId: z.string().uuid().optional().nullable(),
});

const PALETTE = [
  "var(--primary)",
  "var(--info)",
  "var(--warning)",
  "var(--success)",
  "var(--destructive)",
  "var(--muted-foreground)",
];

function buildDayBuckets(periodDays: number): { key: string; label: string }[] {
  const days = Math.min(Math.max(periodDays, 7), 90);
  const step = days > 30 ? Math.ceil(days / 15) : days > 14 ? 2 : 1;
  const now = new Date();
  const buckets: { key: string; label: string }[] = [];
  for (let i = days - 1; i >= 0; i -= step) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
    buckets.push({ key, label });
  }
  return buckets;
}

function groupIntoSeries(
  rows: Array<{ created_at?: string | null; completed_at?: string | null; value_cents?: number | null }>,
  periodDays: number,
  donePredicate?: (row: any) => boolean,
): ContextualMetricSeriesPoint[] {
  const buckets = buildDayBuckets(periodDays);
  if (buckets.length === 0) return [];
  const startKey = buckets[0].key;
  const map = new Map<string, ContextualMetricSeriesPoint>();
  for (const b of buckets) {
    map.set(b.key, { label: b.label, created: 0, completed: 0, valueCents: 0 });
  }

  const findBucketKey = (iso: string | null | undefined) => {
    if (!iso) return null;
    const day = String(iso).slice(0, 10);
    if (day < startKey) return null;
    let best = buckets[0].key;
    for (const b of buckets) {
      if (b.key <= day) best = b.key;
      else break;
    }
    return best;
  };

  for (const row of rows) {
    const ck = findBucketKey(row.created_at);
    if (ck) {
      const target = map.get(ck)!;
      target.created += 1;
      target.valueCents = (target.valueCents || 0) + Number(row.value_cents || 0);
    }
    const isDone = donePredicate ? donePredicate(row) : Boolean(row.completed_at);
    if (isDone) {
      const dk = findBucketKey(row.completed_at || row.created_at);
      if (dk) {
        map.get(dk)!.completed += 1;
      }
    }
  }

  return Array.from(map.values());
}

function buildBreakdown(
  counts: Map<string, { label: string; count: number; valueCents?: number }>,
  total: number,
): ContextualMetricBreakdownItem[] {
  const safeTotal = Math.max(total, 1);
  return Array.from(counts.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8)
    .map(([id, item], idx) => ({
      id,
      label: item.label,
      count: item.count,
      percent: Math.round((item.count / safeTotal) * 100),
      color: PALETTE[idx % PALETTE.length],
      ...(item.valueCents !== undefined ? { valueCents: item.valueCents } : {}),
    }));
}

async function safeQuery<T>(fn: () => PromiseLike<{ data: T | null; error: any }>): Promise<T | null> {
  try {
    const { data, error } = await fn();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

export const getContextualModuleMetricsFn = createServerFn({ method: "GET" })
  .validator(InputSchema)
  .handler(async ({ data }): Promise<ContextualMetricsPayload> => {
    const identity = await getServerIdentity();
    assertStoreAccess(identity, STAFF_ROLES);
    const storeId = identity.store_id;
    const db = getServerClient();

    const periodDays = data.periodDays || 30;
    const sinceIso =
      periodDays >= 3650
        ? "2000-01-01T00:00:00.000Z"
        : new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();

    const emptyBase = (
      title: string,
      subtitle: string,
      primaryRoute: string,
      breakdownTitle = "Distribuição",
      highlightsTitle = "Destaques",
    ): ContextualMetricsPayload => ({
      module: data.module,
      title,
      subtitle,
      periodDays,
      primaryRoute,
      kpis: [],
      series: [],
      breakdowns: [],
      breakdownTitle,
      alerts: [],
      highlights: [],
      highlightsTitle,
      generatedAt: nowIso,
    });

    if (!storeId) {
      return emptyBase("Métricas", "Selecione uma loja ativa", "/workspace");
    }

    // ── TAREFAS ─────────────────────────────────────────────────────────────
    if (data.module === "tarefas") {
      let query = db
        .from("workspace_tasks")
        .select("id, title, status, priority, due_date, completed_at, created_at, assigned_to_profile_id, project_id, custom_fields")
        .eq("store_id", storeId)
        .gte("created_at", sinceIso)
        .limit(1000);
      if (data.projectId) {
        query = query.eq("project_id", data.projectId);
      }
      const rows = (await safeQuery<any[]>(() => query)) || [];
      const active = rows.filter((r) => !["archived", "cancelled"].includes(r.status));
      const done = active.filter((r) => r.status === "done");
      const open = active.filter((r) => r.status !== "done");
      const overdue = open.filter((r) => r.due_date && new Date(r.due_date).getTime() < nowMs);
      const urgent = open.filter((r) => r.priority === "urgent" || r.priority === "high");
      const unassigned = open.filter((r) => !r.assigned_to_profile_id);
      const completionRate = active.length > 0 ? Math.round((done.length / active.length) * 100) : 0;

      const statusLabels: Record<string, string> = {
        todo: "A Fazer",
        in_progress: "Em Andamento",
        review: "Em Revisão",
        done: "Concluído",
      };
      const statusMap = new Map<string, { label: string; count: number }>();
      for (const r of active) {
        const key = String(r.status || "todo");
        const prev = statusMap.get(key) || { label: statusLabels[key] || key, count: 0 };
        prev.count += 1;
        statusMap.set(key, prev);
      }

      const priorityMap = new Map<string, number>();
      for (const r of open) {
        const p = String(r.priority || "medium");
        priorityMap.set(p, (priorityMap.get(p) || 0) + 1);
      }

      const alerts: ContextualMetricAlert[] = [];
      for (const t of overdue.slice(0, 5)) {
        alerts.push({
          id: `overdue-${t.id}`,
          title: t.title || "Tarefa atrasada",
          subtitle: `Vencimento em ${new Date(t.due_date).toLocaleDateString("pt-BR")}`,
          severity: "danger",
          to: `/workspace/tarefas?taskId=${t.id}`,
        });
      }
      if (unassigned.length > 0) {
        alerts.push({
          id: "unassigned-tasks",
          title: `${unassigned.length} tarefa(s) sem responsável`,
          subtitle: "Defina responsáveis para equilibrar a carga da equipe.",
          severity: "warning",
          to: "/workspace/tarefas",
        });
      }

      return {
        ...emptyBase(
          data.projectId ? "Métricas do Projeto" : "Métricas de Tarefas",
          "Execução, SLA, gargalos e taxa de conclusão no período.",
          data.projectId ? `/workspace/projetos/${data.projectId}` : "/workspace/tarefas",
          "Por Status",
          "Prioridades em Aberto",
        ),
        kpis: [
          { id: "total", label: "Total no período", value: active.length, format: "number", tone: "default" },
          { id: "open", label: "Em aberto", value: open.length, format: "number", tone: "primary" },
          { id: "done", label: "Concluídas", value: done.length, format: "number", tone: "success", helper: `${completionRate}% taxa` },
          { id: "overdue", label: "Atrasadas", value: overdue.length, format: "number", tone: overdue.length > 0 ? "danger" : "default" },
          { id: "urgent", label: "Alta / Urgente", value: urgent.length, format: "number", tone: urgent.length > 0 ? "warning" : "default" },
          { id: "rate", label: "Taxa de conclusão", value: completionRate, format: "percent", tone: "success" },
        ],
        series: groupIntoSeries(active, periodDays, (r) => r.status === "done"),
        breakdowns: buildBreakdown(statusMap, active.length),
        alerts,
        highlights: Array.from(priorityMap.entries()).map(([p, count]) => ({
          id: p,
          label: p === "urgent" ? "Urgente" : p === "high" ? "Alta" : p === "low" ? "Baixa" : "Média",
          count,
        })),
      };
    }

    // ── PROJETOS (estritamente tarefas vinculadas a project_id) ───────────────
    if (data.module === "projetos") {
      const [projectsRaw, linkedTasksRaw] = await Promise.all([
        safeQuery<any[]>(() =>
          db
            .from("workspace_projects")
            .select("id, name, status, color_token, created_at, due_date")
            .eq("store_id", storeId)
            .order("created_at", { ascending: false })
            .limit(200),
        ),
        safeQuery<any[]>(() =>
          db
            .from("workspace_tasks")
            .select("id, project_id, status, due_date, created_at, completed_at")
            .eq("store_id", storeId)
            .not("project_id", "is", null)
            .limit(2000),
        ),
      ]);
      const projects = projectsRaw || [];
      const linkedTasks = (linkedTasksRaw || []).filter(
        (t) => Boolean(t.project_id) && t.status !== "archived",
      );
      const projectTaskStats = new Map<string, { total: number; done: number; overdue: number }>();
      for (const t of linkedTasks) {
        const curr = projectTaskStats.get(t.project_id) || { total: 0, done: 0, overdue: 0 };
        curr.total += 1;
        if (t.status === "done") curr.done += 1;
        else if (t.due_date && new Date(t.due_date).getTime() < nowMs) curr.overdue += 1;
        projectTaskStats.set(t.project_id, curr);
      }

      const activeProjects = projects.filter((p) => p.status !== "archived" && p.status !== "completed");
      const completedProjects = projects.filter((p) => p.status === "completed");
      const totalOverdue = Array.from(projectTaskStats.values()).reduce((acc, s) => acc + s.overdue, 0);
      const totalLinkedTasks = Array.from(projectTaskStats.values()).reduce((acc, s) => acc + s.total, 0);
      const totalLinkedDone = Array.from(projectTaskStats.values()).reduce((acc, s) => acc + s.done, 0);
      const avgProgress = totalLinkedTasks > 0 ? Math.round((totalLinkedDone / totalLinkedTasks) * 100) : 0;

      const statusCounts = new Map<string, { label: string; count: number }>();
      const projStatusLabel: Record<string, string> = {
        active: "Ativo",
        planning: "Planejamento",
        paused: "Pausado",
        completed: "Concluído",
        archived: "Arquivado",
      };
      for (const p of projects) {
        const key = String(p.status || "active");
        const prev = statusCounts.get(key) || { label: projStatusLabel[key] || key, count: 0 };
        prev.count += 1;
        statusCounts.set(key, prev);
      }

      const highlights: ContextualMetricHighlight[] = projects.slice(0, 6).map((p) => {
        const st = projectTaskStats.get(p.id) || { total: 0, done: 0, overdue: 0 };
        const pct = st.total > 0 ? Math.round((st.done / st.total) * 100) : 0;
        return {
          id: p.id,
          label: p.name,
          subtitle: `${st.done}/${st.total} tarefas${st.overdue > 0 ? ` • ${st.overdue} atrasada(s)` : ""}`,
          count: st.total,
          secondaryValue: `${pct}%`,
        };
      });

      const alerts: ContextualMetricAlert[] = projects
        .filter((p) => (projectTaskStats.get(p.id)?.overdue || 0) > 0)
        .slice(0, 5)
        .map((p) => ({
          id: `proj-overdue-${p.id}`,
          title: p.name,
          subtitle: `${projectTaskStats.get(p.id)!.overdue} tarefa(s) em atraso`,
          severity: "danger" as const,
          to: `/workspace/projetos/${p.id}`,
        }));

      return {
        ...emptyBase(
          "Métricas de Projetos",
          "Portfólio, progresso médio, entregas e projetos com atraso.",
          "/workspace/projetos",
          "Projetos por Status",
          "Progresso por Projeto",
        ),
        kpis: [
          { id: "projects", label: "Projetos ativos", value: activeProjects.length, format: "number", tone: "primary" },
          { id: "completed", label: "Concluídos", value: completedProjects.length, format: "number", tone: "success" },
          { id: "tasks", label: "Tarefas vinculadas", value: totalLinkedTasks, format: "number", tone: "default" },
          { id: "avgProgress", label: "Progresso médio", value: avgProgress, format: "percent", tone: "success" },
          { id: "overdue", label: "Entregas atrasadas", value: totalOverdue, format: "number", tone: totalOverdue > 0 ? "danger" : "default" },
        ],
        series: groupIntoSeries(linkedTasks, periodDays, (r) => r.status === "done"),
        breakdowns: buildBreakdown(statusCounts, projects.length),
        alerts,
        highlights,
      };
    }

    // ── PEDIDOS ─────────────────────────────────────────────────────────────
    if (data.module === "pedidos") {
      const rows = (await safeQuery<any[]>(() =>
        db
          .from("orders")
          .select("id, status, total_cents, created_at, origin_channel")
          .eq("store_id", storeId)
          .gte("created_at", sinceIso)
          .limit(1000),
      )) || [];
      const paidStatuses = new Set(["paid", "processing", "shipped", "delivered", "completed"]);
      const paid = rows.filter((r) => paidStatuses.has(r.status));
      const cancelled = rows.filter((r) => r.status === "cancelled" || r.status === "refunded");
      const revenueCents = paid.reduce((acc, r) => acc + Number(r.total_cents || 0), 0);
      const avgTicket = paid.length > 0 ? Math.round(revenueCents / paid.length) : 0;

      const statusMap = new Map<string, { label: string; count: number; valueCents: number }>();
      for (const r of rows) {
        const k = String(r.status || "pending");
        const prev = statusMap.get(k) || { label: k, count: 0, valueCents: 0 };
        prev.count += 1;
        prev.valueCents += Number(r.total_cents || 0);
        statusMap.set(k, prev);
      }

      const channelMap = new Map<string, { count: number; valueCents: number }>();
      for (const r of rows) {
        const ch = String(r.origin_channel || "app");
        const prev = channelMap.get(ch) || { count: 0, valueCents: 0 };
        prev.count += 1;
        prev.valueCents += Number(r.total_cents || 0);
        channelMap.set(ch, prev);
      }

      return {
        ...emptyBase(
          "Métricas de Pedidos",
          "Receita, ticket médio, status operacional e mix de canais.",
          "/workspace/pedidos",
          "Por Status",
          "Por Canal",
        ),
        kpis: [
          { id: "orders", label: "Pedidos no período", value: rows.length, format: "number", tone: "primary" },
          { id: "revenue", label: "Receita válida", value: revenueCents, format: "currency_cents", tone: "success" },
          { id: "ticket", label: "Ticket médio", value: avgTicket, format: "currency_cents", tone: "default" },
          { id: "cancelled", label: "Cancelados", value: cancelled.length, format: "number", tone: cancelled.length > 0 ? "danger" : "default" },
        ],
        series: groupIntoSeries(
          rows.map((r) => ({ ...r, value_cents: r.total_cents })),
          periodDays,
          (r) => paidStatuses.has(r.status),
        ),
        breakdowns: buildBreakdown(statusMap, rows.length),
        alerts:
          cancelled.length > 0
            ? [
                {
                  id: "cancelled-orders",
                  title: `${cancelled.length} pedido(s) cancelado(s)/estornado(s)`,
                  subtitle: "Revise os motivos de cancelamento para proteger a conversão.",
                  severity: "warning",
                  to: "/workspace/pedidos",
                },
              ]
            : [],
        highlights: Array.from(channelMap.entries()).map(([ch, st]) => ({
          id: ch,
          label: ch.toUpperCase(),
          count: st.count,
          secondaryValue: `R$ ${(st.valueCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
        })),
      };
    }

    // ── CLIENTES ────────────────────────────────────────────────────────────
    if (data.module === "clientes") {
      const selectWithRel =
        "id, full_name, name, kind, created_at, status, deleted_at, relationship_type, rfv_stage, total_orders, total_spent_cents, last_order_at, document, channel, tags, notes, lifetime_lead_count, custom_fields";
      const selectFallback =
        "id, full_name, name, kind, created_at, status, deleted_at, rfv_stage, total_orders, total_spent_cents, last_order_at, document, channel, tags, notes, lifetime_lead_count, custom_fields";

      let rawRowsRes = await db
        .from("customers_crm")
        .select(selectWithRel)
        .eq("store_id", storeId)
        .is("deleted_at", null)
        .limit(2000);

      if (rawRowsRes.error && isMissingColumnError(rawRowsRes.error, "relationship_type")) {
        rawRowsRes = await db
          .from("customers_crm")
          .select(selectFallback)
          .eq("store_id", storeId)
          .is("deleted_at", null)
          .limit(2000);
      }

      const rows = ((rawRowsRes.data || []) as any[]).filter(
        (r) => classifyCustomerRecord(r).isQualifiedCustomer,
      );
      const inPeriod = rows.filter((r) => r.created_at && r.created_at >= sinceIso);
      const totalLtv = rows.reduce((acc, r) => acc + Number(r.total_spent_cents || 0), 0);
      const typeMap = new Map<string, { label: string; count: number }>();
      for (const r of rows) {
        const k = String(r.kind || "individual");
        const prev = typeMap.get(k) || {
          label: k === "company" ? "Pessoa Jurídica" : "Pessoa Física",
          count: 0,
        };
        prev.count += 1;
        typeMap.set(k, prev);
      }

      return {
        ...emptyBase(
          "Métricas de Clientes",
          "Crescimento da carteira confirmada, perfil e valor acumulado (LTV).",
          "/workspace/clientes",
          "Perfil da Base",
          "Maiores Clientes",
        ),
        kpis: [
          { id: "total", label: "Clientes na carteira", value: rows.length, format: "number", tone: "primary" },
          { id: "new", label: "Novos no período", value: inPeriod.length, format: "number", tone: "success" },
          { id: "ltv", label: "Receita acumulada", value: totalLtv, format: "currency_cents", tone: "default" },
        ],
        series: groupIntoSeries(inPeriod, periodDays),
        breakdowns: buildBreakdown(typeMap, rows.length),
        alerts: [],
        highlights: [...rows]
          .sort((a, b) => Number(b.total_spent_cents || 0) - Number(a.total_spent_cents || 0))
          .slice(0, 5)
          .map((c) => ({
            id: c.id,
            label: c.full_name || c.name || "Cliente",
            count: 1,
            secondaryValue: `R$ ${(Number(c.total_spent_cents || 0) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
          })),
      };
    }

    // ── COMERCIAL / CRM ─────────────────────────────────────────────────────
    if (data.module === "comercial") {
      const [leadsRaw, quotesRaw] = await Promise.all([
        safeQuery<any[]>(() =>
          db
            .from("leads_crm")
            .select("id, status, created_at")
            .eq("store_id", storeId)
            .gte("created_at", sinceIso)
            .limit(1000),
        ),
        safeQuery<any[]>(() =>
          db
            .from("quotes")
            .select("id, status, total_cents, created_at")
            .eq("store_id", storeId)
            .gte("created_at", sinceIso)
            .limit(1000),
        ),
      ]);
      const leads = leadsRaw || [];
      const quotes = quotesRaw || [];
      const won = quotes.filter((q) => ["approved", "won", "accepted", "converted"].includes(q.status));
      const pipelineCents = quotes
        .filter((q) => !["rejected", "cancelled", "lost"].includes(q.status))
        .reduce((acc, q) => acc + Number(q.total_cents || 0), 0);
      const convRate = quotes.length > 0 ? Math.round((won.length / quotes.length) * 100) : 0;

      const stageMap = new Map<string, { label: string; count: number }>();
      for (const l of leads) {
        const k = String(l.status || "new");
        const prev = stageMap.get(k) || { label: k, count: 0 };
        prev.count += 1;
        stageMap.set(k, prev);
      }

      return {
        ...emptyBase(
          "Métricas Comerciais",
          "Leads, propostas, pipeline e taxa de conversão.",
          "/workspace/crm",
          "Leads por Etapa",
          "Resumo de Propostas",
        ),
        kpis: [
          { id: "leads", label: "Leads no período", value: leads.length, format: "number", tone: "primary" },
          { id: "quotes", label: "Propostas criadas", value: quotes.length, format: "number", tone: "default" },
          { id: "won", label: "Aprovadas / Ganhas", value: won.length, format: "number", tone: "success" },
          { id: "conv", label: "Conversão", value: convRate, format: "percent", tone: "success" },
          { id: "pipeline", label: "Pipeline ativo", value: pipelineCents, format: "currency_cents", tone: "primary" },
        ],
        series: groupIntoSeries(leads, periodDays, (r) => r.status === "won" || r.status === "converted"),
        breakdowns: buildBreakdown(stageMap, leads.length),
        alerts: [],
        highlights: [
          { id: "quotes-won", label: "Propostas ganhas", count: won.length },
          { id: "quotes-total", label: "Total de propostas", count: quotes.length },
        ],
      };
    }

    // ── SUPORTE ─────────────────────────────────────────────────────────────
    if (data.module === "suporte") {
      const rows = (await safeQuery<any[]>(() =>
        db
          .from("support_tickets")
          .select("id, subject, status, priority, created_at, resolved_at")
          .eq("store_id", storeId)
          .gte("created_at", sinceIso)
          .limit(1000),
      )) || [];
      const resolved = rows.filter((r) => r.status === "resolved" || r.status === "closed");
      const open = rows.filter((r) => !["resolved", "closed"].includes(r.status));
      const resRate = rows.length > 0 ? Math.round((resolved.length / rows.length) * 100) : 0;
      const statusMap = new Map<string, { label: string; count: number }>();
      for (const r of rows) {
        const k = String(r.status || "open");
        const prev = statusMap.get(k) || { label: k, count: 0 };
        prev.count += 1;
        statusMap.set(k, prev);
      }

      return {
        ...emptyBase(
          "Métricas de Suporte",
          "Chamados, fila aberta e taxa de resolução.",
          "/workspace/suporte",
          "Chamados por Status",
          "Chamados Prioritários",
        ),
        kpis: [
          { id: "total", label: "Chamados", value: rows.length, format: "number", tone: "default" },
          { id: "open", label: "Em aberto", value: open.length, format: "number", tone: open.length > 0 ? "warning" : "default" },
          { id: "resolved", label: "Resolvidos", value: resolved.length, format: "number", tone: "success" },
          { id: "rate", label: "Taxa de resolução", value: resRate, format: "percent", tone: "success" },
        ],
        series: groupIntoSeries(rows, periodDays, (r) => r.status === "resolved" || r.status === "closed"),
        breakdowns: buildBreakdown(statusMap, rows.length),
        alerts: open.slice(0, 5).map((t) => ({
          id: `ticket-${t.id}`,
          title: t.subject || "Chamado em aberto",
          subtitle: `Prioridade: ${t.priority || "normal"}`,
          severity: t.priority === "urgent" ? "danger" : "warning",
          to: "/workspace/suporte",
        })),
        highlights: [],
      };
    }

    // ── TURISMO ─────────────────────────────────────────────────────────────
    if (data.module === "turismo") {
      const trips = (await safeQuery<any[]>(() =>
        db
          .from("tourism_trips")
          .select("id, title, status, departure_date, created_at, total_value_cents")
          .eq("store_id", storeId)
          .limit(500),
      )) || [];
      const inPeriod = trips.filter((t) => !t.created_at || t.created_at >= sinceIso);
      const totalValue = inPeriod.reduce((acc, t) => acc + Number(t.total_value_cents || 0), 0);
      const upcoming = trips.filter((t) => t.departure_date && new Date(t.departure_date).getTime() >= nowMs);

      const statusMap = new Map<string, { label: string; count: number }>();
      for (const t of trips) {
        const k = String(t.status || "active");
        const prev = statusMap.get(k) || { label: k, count: 0 };
        prev.count += 1;
        statusMap.set(k, prev);
      }

      return {
        ...emptyBase(
          "Métricas de Turismo",
          "Viagens, embarques futuros e volume operado.",
          "/workspace/turismo",
          "Viagens por Status",
          "Próximos Embarques",
        ),
        kpis: [
          { id: "trips", label: "Viagens no período", value: inPeriod.length, format: "number", tone: "primary" },
          { id: "upcoming", label: "Embarques futuros", value: upcoming.length, format: "number", tone: "success" },
          { id: "volume", label: "Volume operado", value: totalValue, format: "currency_cents", tone: "success" },
        ],
        series: groupIntoSeries(inPeriod, periodDays),
        breakdowns: buildBreakdown(statusMap, trips.length),
        alerts: [],
        highlights: upcoming.slice(0, 5).map((t) => ({
          id: t.id,
          label: t.title || "Viagem",
          subtitle: t.departure_date ? new Date(t.departure_date).toLocaleDateString("pt-BR") : undefined,
          count: 1,
        })),
      };
    }

    // ── FINANCEIRO ──────────────────────────────────────────────────────────
    if (data.module === "financeiro") {
      const txs = (await safeQuery<any[]>(() =>
        db
          .from("financial_transactions")
          .select("id, type, amount_cents, status, created_at")
          .eq("store_id", storeId)
          .gte("created_at", sinceIso)
          .limit(2000),
      )) || [];
      let income = 0;
      let expense = 0;
      const typeMap = new Map<string, { label: string; count: number; valueCents: number }>();
      for (const tx of txs) {
        const amt = Number(tx.amount_cents || 0);
        if (["revenue_sale", "revenue_pos_sale", "income"].includes(tx.type)) income += amt;
        else if (["expense", "cost", "payout", "refund"].includes(tx.type)) expense += amt;
        const k = String(tx.type || "other");
        const prev = typeMap.get(k) || { label: k, count: 0, valueCents: 0 };
        prev.count += 1;
        prev.valueCents += amt;
        typeMap.set(k, prev);
      }

      return {
        ...emptyBase(
          "Métricas Financeiras",
          "Entradas, saídas, saldo operacional e natureza dos lançamentos.",
          "/workspace/financeiro",
          "Por Tipo de Lançamento",
          "Resumo",
        ),
        kpis: [
          { id: "income", label: "Entradas", value: income, format: "currency_cents", tone: "success" },
          { id: "expense", label: "Saídas", value: expense, format: "currency_cents", tone: "danger" },
          { id: "net", label: "Saldo líquido", value: income - expense, format: "currency_cents", tone: income >= expense ? "success" : "danger" },
          { id: "count", label: "Lançamentos", value: txs.length, format: "number", tone: "default" },
        ],
        series: groupIntoSeries(
          txs.map((t) => ({ ...t, value_cents: t.amount_cents })),
          periodDays,
          (r) => ["revenue_sale", "revenue_pos_sale", "income"].includes(r.type),
        ),
        breakdowns: buildBreakdown(typeMap, txs.length),
        alerts: [],
        highlights: [],
      };
    }

    // ── AGENDA ──────────────────────────────────────────────────────────────
    if (data.module === "agenda") {
      const rows = (await safeQuery<any[]>(() =>
        db
          .from("booking_appointments")
          .select("id, status, scheduled_at, created_at")
          .eq("store_id", storeId)
          .gte("created_at", sinceIso)
          .limit(1000),
      )) || [];
      const done = rows.filter((r) => r.status === "completed");
      const cancelled = rows.filter((r) => r.status === "cancelled" || r.status === "no_show");
      const statusMap = new Map<string, { label: string; count: number }>();
      for (const r of rows) {
        const k = String(r.status || "scheduled");
        const prev = statusMap.get(k) || { label: k, count: 0 };
        prev.count += 1;
        statusMap.set(k, prev);
      }

      return {
        ...emptyBase(
          "Métricas de Agenda",
          "Agendamentos, comparecimento e cancelamentos.",
          "/workspace/agenda",
          "Por Status",
          "Resumo",
        ),
        kpis: [
          { id: "total", label: "Agendamentos", value: rows.length, format: "number", tone: "primary" },
          { id: "done", label: "Concluídos", value: done.length, format: "number", tone: "success" },
          { id: "cancelled", label: "Cancelados / Faltas", value: cancelled.length, format: "number", tone: cancelled.length > 0 ? "danger" : "default" },
        ],
        series: groupIntoSeries(rows, periodDays, (r) => r.status === "completed"),
        breakdowns: buildBreakdown(statusMap, rows.length),
        alerts: [],
        highlights: [],
      };
    }

    // ── ESTOQUE ─────────────────────────────────────────────────────────────
    const products = (await safeQuery<any[]>(() =>
      db
        .from("products")
        .select("id, title, status, price_cents, product_variants(stock_on_hand)")
        .eq("store_id", storeId)
        .limit(500),
    )) || [];
    let lowStock = 0;
    let outOfStock = 0;
    const statusMap = new Map<string, { label: string; count: number }>();
    const lowItems: ContextualMetricAlert[] = [];
    for (const p of products) {
      const k = String(p.status || "active");
      const prev = statusMap.get(k) || { label: k, count: 0 };
      prev.count += 1;
      statusMap.set(k, prev);
      const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
      if (variants.length > 0) {
        const sum = variants.reduce((acc: number, v: any) => acc + Number(v.stock_on_hand || 0), 0);
        if (sum <= 0) {
          outOfStock += 1;
          if (lowItems.length < 5) {
            lowItems.push({
              id: `oos-${p.id}`,
              title: p.title || "Produto sem estoque",
              subtitle: "Estoque zerado",
              severity: "danger",
              to: "/workspace/estoque",
            });
          }
        } else if (sum <= 5) {
          lowStock += 1;
        }
      }
    }

    return {
      ...emptyBase(
        "Métricas de Estoque",
        "Situação do catálogo, rupturas e itens críticos.",
        "/workspace/estoque",
        "Catálogo por Status",
        "Resumo",
      ),
      kpis: [
        { id: "total", label: "Produtos cadastrados", value: products.length, format: "number", tone: "primary" },
        { id: "oos", label: "Sem estoque", value: outOfStock, format: "number", tone: outOfStock > 0 ? "danger" : "default" },
        { id: "low", label: "Estoque baixo (<=5)", value: lowStock, format: "number", tone: lowStock > 0 ? "warning" : "default" },
      ],
      series: [],
      breakdowns: buildBreakdown(statusMap, products.length),
      alerts: lowItems,
      highlights: [],
    };
  });
