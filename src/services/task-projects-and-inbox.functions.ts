/**
 * task-projects-and-inbox.functions.ts — BFF de Gestao de Projetos, Catalogo de Etiquetas (Labels)
 * e Inbox Contextualizado Omnichannel (Email IA + Formularios + Captura Rapida)
 *
 * 100% Real no Supabase | Multi-Tenant Seguro por store_id | Retrocompativel com fallback defensivo
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, STAFF_ROLES } from "@/lib/server-access";
import {
  SEED_WORKSPACE_LABELS,
  type CardColorToken,
  type WorkspaceTaskLabel,
} from "@/lib/tasks/card-appearance";
import type { TaskInboxItem, WorkspaceProject } from "@/components/tasks/task-types";

const ColorTokenSchema = z.enum([
  "none",
  "primary",
  "info",
  "success",
  "warning",
  "destructive",
  "accent",
  "muted",
]);

async function requireStoreStaff(storeId: string) {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, STAFF_ROLES, storeId);
  return identity;
}

// ============================================================================
// 1. GESTAO DE PROJETOS (workspace_projects) — 100% Nativo no Supabase
// ============================================================================

const ProjectTypeSchema = z.enum([
  "internal",
  "kanban",
  "scrum",
  "tickets",
  "campaign",
  "client_delivery",
]);

const ProjectVisibilitySchema = z.enum(["store", "private"]);

async function syncProjectMemberIds(db: any, storeId: string, projectId: string) {
  const { data: members } = await db
    .from("workspace_project_members")
    .select("profile_id")
    .eq("store_id", storeId)
    .eq("project_id", projectId);

  const memberIds = Array.from(
    new Set(((members || []) as any[]).map((m) => m.profile_id).filter(Boolean)),
  );
  await db
    .from("workspace_projects")
    .update({ member_ids: memberIds, updated_at: new Date().toISOString() })
    .eq("id", projectId)
    .eq("store_id", storeId);
  return memberIds;
}

export const listWorkspaceProjects = createServerFn({ method: "GET" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      include_archived: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }): Promise<WorkspaceProject[]> => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();

    let q: any = (db as any)
      .from("workspace_projects")
      .select("*")
      .eq("store_id", data.store_id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (!data.include_archived) {
      q = q.neq("status", "archived");
    }

    const { data: rows, error } = await q;
    if (error) throw new Error("Erro ao listar projetos: " + error.message);
    const projects = (rows || []) as any[];
    if (projects.length === 0) return [];

    const projectIds = projects.map((p) => p.id);
    const ownerIds = Array.from(new Set(projects.map((p) => p.owner_profile_id).filter(Boolean)));

    const [tasksRes, membersRes, budgetRes, ownersRes] = await Promise.all([
      (db as any)
        .from("workspace_tasks")
        .select("project_id, status, due_date")
        .eq("store_id", data.store_id)
        .not("project_id", "is", null)
        .neq("status", "archived")
        .in("project_id", projectIds),
      (db as any)
        .from("workspace_project_members")
        .select("project_id, profile_id")
        .eq("store_id", data.store_id)
        .in("project_id", projectIds),
      (db as any)
        .from("workspace_project_budget_entries")
        .select("project_id, entry_type, amount_cents")
        .eq("store_id", data.store_id)
        .eq("entry_type", "expense")
        .in("project_id", projectIds),
      ownerIds.length > 0
        ? (db as any).from("profiles").select("id, full_name").in("id", ownerIds)
        : Promise.resolve({ data: [] }),
    ]);

    const taskStats = new Map<string, { total: number; open: number; done: number; overdue: number }>();
    const nowMs = Date.now();
    for (const t of (tasksRes?.data || []) as any[]) {
      if (!t?.project_id) continue;
      const curr = taskStats.get(t.project_id) || { total: 0, open: 0, done: 0, overdue: 0 };
      curr.total += 1;
      if (t.status === "done") curr.done += 1;
      else {
        curr.open += 1;
        if (t.due_date && new Date(t.due_date).getTime() < nowMs) curr.overdue += 1;
      }
      taskStats.set(t.project_id, curr);
    }

    const memberCountMap = new Map<string, Set<string>>();
    for (const m of (membersRes?.data || []) as any[]) {
      if (!m?.project_id || !m?.profile_id) continue;
      const set = memberCountMap.get(m.project_id) || new Set<string>();
      set.add(m.profile_id);
      memberCountMap.set(m.project_id, set);
    }

    const spentMap = new Map<string, number>();
    for (const b of (budgetRes?.data || []) as any[]) {
      if (!b?.project_id) continue;
      spentMap.set(b.project_id, (spentMap.get(b.project_id) || 0) + Number(b.amount_cents || 0));
    }

    const ownerMap = new Map<string, string>();
    for (const o of (ownersRes?.data || []) as any[]) {
      if (o?.id && o?.full_name) ownerMap.set(o.id, o.full_name);
    }

    return projects.map((r: any) => {
      const st = taskStats.get(r.id) || { total: 0, open: 0, done: 0, overdue: 0 };
      const memberIds = Array.isArray(r.member_ids) ? r.member_ids : [];
      const uniqueMembers = memberCountMap.get(r.id);
      return {
        ...r,
        color_token: (r.color_token || "primary") as CardColorToken,
        project_type: r.project_type || "internal",
        visibility: r.visibility || "store",
        budget_cents: Number(r.budget_cents || 0),
        member_ids: memberIds,
        owner_name: r.owner_profile_id ? ownerMap.get(r.owner_profile_id) || null : null,
        total_tasks: st.total,
        open_tasks: st.open,
        done_tasks: st.done,
        overdue_tasks: st.overdue,
        progress_pct: st.total > 0 ? Math.round((st.done / st.total) * 100) : 0,
        members_count: uniqueMembers ? uniqueMembers.size : memberIds.length,
        budget_spent_cents: spentMap.get(r.id) || 0,
      };
    });
  });

export const createWorkspaceProject = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      name: z.string().trim().min(2, "Nome do projeto obrigatório").max(120),
      description: z.string().trim().max(1000).optional().nullable(),
      color_token: ColorTokenSchema.default("primary"),
      icon: z.string().max(40).default("folder"),
      project_type: ProjectTypeSchema.default("internal"),
      visibility: ProjectVisibilitySchema.default("store"),
      budget_cents: z.number().int().min(0).default(0),
      cover_image_url: z.string().url().optional().nullable(),
      start_date: z.string().optional().nullable(),
      due_date: z.string().optional().nullable(),
      member_ids: z.array(z.string().uuid()).optional(),
      customer_id: z.string().uuid().optional().nullable(),
      crm_lead_id: z.string().uuid().optional().nullable(),
      linked_travel_project_id: z.string().uuid().optional().nullable(),
      linked_copilot_project_id: z.string().uuid().optional().nullable(),
      linked_studio_project_id: z.string().uuid().optional().nullable(),
    }),
  )
  .handler(async ({ data }): Promise<WorkspaceProject> => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const nowIso = new Date().toISOString();
    const memberIds = Array.from(
      new Set([...(data.member_ids || []), identity.id].filter(Boolean)),
    );

    const { data: created, error } = await (db as any)
      .from("workspace_projects")
      .insert({
        store_id: data.store_id,
        name: data.name,
        description: data.description || null,
        color_token: data.color_token,
        icon: data.icon,
        project_type: data.project_type,
        visibility: data.visibility,
        budget_cents: data.budget_cents,
        cover_image_url: data.cover_image_url || null,
        status: "active",
        start_date: data.start_date ? new Date(data.start_date).toISOString() : null,
        due_date: data.due_date ? new Date(data.due_date).toISOString() : null,
        owner_profile_id: identity.id,
        member_ids: memberIds,
        customer_id: data.customer_id || null,
        crm_lead_id: data.crm_lead_id || null,
        linked_travel_project_id: data.linked_travel_project_id || null,
        linked_copilot_project_id: data.linked_copilot_project_id || null,
        linked_studio_project_id: data.linked_studio_project_id || null,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select("*")
      .single();

    if (error || !created) throw error || new Error("Erro ao criar projeto.");

    if (memberIds.length > 0) {
      await (db as any)
        .from("workspace_project_members")
        .upsert(
          memberIds.map((pid) => ({
            store_id: data.store_id,
            project_id: created.id,
            profile_id: pid,
            role: pid === identity.id ? "owner" : "member",
            allocation_pct: 100,
            added_by: identity.id,
          })),
          { onConflict: "project_id,profile_id" },
        )
        .then(() => null, () => null);
    }

    return created as WorkspaceProject;
  });

export const updateWorkspaceProject = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      project_id: z.string().uuid(),
      name: z.string().trim().min(2).max(120).optional(),
      description: z.string().trim().max(1000).optional().nullable(),
      color_token: ColorTokenSchema.optional(),
      icon: z.string().max(40).optional(),
      project_type: ProjectTypeSchema.optional(),
      visibility: ProjectVisibilitySchema.optional(),
      budget_cents: z.number().int().min(0).optional(),
      cover_image_url: z.string().url().optional().nullable(),
      status: z.enum(["active", "paused", "completed", "archived"]).optional(),
      start_date: z.string().optional().nullable(),
      due_date: z.string().optional().nullable(),
      member_ids: z.array(z.string().uuid()).optional(),
      customer_id: z.string().uuid().optional().nullable(),
      crm_lead_id: z.string().uuid().optional().nullable(),
      linked_travel_project_id: z.string().uuid().optional().nullable(),
      linked_copilot_project_id: z.string().uuid().optional().nullable(),
      linked_studio_project_id: z.string().uuid().optional().nullable(),
    }),
  )
  .handler(async ({ data }): Promise<WorkspaceProject> => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const nowIso = new Date().toISOString();

    const patch: Record<string, any> = { updated_at: nowIso };
    if (data.name !== undefined) patch.name = data.name;
    if (data.description !== undefined) patch.description = data.description;
    if (data.color_token !== undefined) patch.color_token = data.color_token;
    if (data.icon !== undefined) patch.icon = data.icon;
    if (data.project_type !== undefined) patch.project_type = data.project_type;
    if (data.visibility !== undefined) patch.visibility = data.visibility;
    if (data.budget_cents !== undefined) patch.budget_cents = data.budget_cents;
    if (data.cover_image_url !== undefined) patch.cover_image_url = data.cover_image_url;
    if (data.status !== undefined) patch.status = data.status;
    if (data.start_date !== undefined) patch.start_date = data.start_date ? new Date(data.start_date).toISOString() : null;
    if (data.due_date !== undefined) patch.due_date = data.due_date ? new Date(data.due_date).toISOString() : null;
    if (data.member_ids !== undefined) patch.member_ids = data.member_ids;
    if (data.customer_id !== undefined) patch.customer_id = data.customer_id;
    if (data.crm_lead_id !== undefined) patch.crm_lead_id = data.crm_lead_id;
    if (data.linked_travel_project_id !== undefined) patch.linked_travel_project_id = data.linked_travel_project_id;
    if (data.linked_copilot_project_id !== undefined) patch.linked_copilot_project_id = data.linked_copilot_project_id;
    if (data.linked_studio_project_id !== undefined) patch.linked_studio_project_id = data.linked_studio_project_id;

    const { data: updated, error } = await (db as any)
      .from("workspace_projects")
      .update(patch)
      .eq("id", data.project_id)
      .eq("store_id", data.store_id)
      .select("*")
      .single();

    if (error || !updated) throw error || new Error("Projeto não encontrado.");

    if (Array.isArray(data.member_ids) && data.member_ids.length > 0) {
      await (db as any)
        .from("workspace_project_members")
        .upsert(
          data.member_ids.map((pid) => ({
            store_id: data.store_id,
            project_id: data.project_id,
            profile_id: pid,
            role: pid === updated.owner_profile_id ? "owner" : "member",
            allocation_pct: 100,
            added_by: identity.id,
          })),
          { onConflict: "project_id,profile_id", ignoreDuplicates: true },
        )
        .then(() => null, () => null);
    }

    return updated as WorkspaceProject;
  });

export const deleteWorkspaceProject = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      project_id: z.string().uuid(),
      permanent: z.boolean().default(false),
    }),
  )
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();

    if (data.permanent) {
      const { error } = await (db as any)
        .from("workspace_projects")
        .delete()
        .eq("id", data.project_id)
        .eq("store_id", data.store_id);
      if (error) throw error;
      return { ok: true, mode: "deleted" as const };
    }

    const { error } = await (db as any)
      .from("workspace_projects")
      .update({ status: "archived", updated_at: new Date().toISOString() })
      .eq("id", data.project_id)
      .eq("store_id", data.store_id);
    if (error) throw error;
    return { ok: true, mode: "archived" as const };
  });

export const listProjectBridgeOptions = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();

    const [customersRes, leadsRes, travelRes, copilotRes, studioRes] = await Promise.all([
      (db as any)
        .from("customers_crm")
        .select("id, full_name")
        .eq("store_id", data.store_id)
        .order("updated_at", { ascending: false })
        .limit(40)
        .then((r: any) => r.data || [], () => []),
      (db as any)
        .from("leads_crm")
        .select("id, full_name, destination")
        .eq("store_id", data.store_id)
        .order("updated_at", { ascending: false })
        .limit(40)
        .then((r: any) => r.data || [], () => []),
      (db as any)
        .from("travel_projects")
        .select("id, name")
        .or(`agency_id.eq.${data.store_id},company_id.eq.${data.store_id}`)
        .order("updated_at", { ascending: false })
        .limit(30)
        .then((r: any) => r.data || [], () => []),
      (db as any)
        .from("copilot_projects")
        .select("id, title")
        .eq("store_id", data.store_id)
        .order("updated_at", { ascending: false })
        .limit(30)
        .then((r: any) => r.data || [], () => []),
      (db as any)
        .from("studio_projects")
        .select("id, title")
        .eq("store_id", data.store_id)
        .order("updated_at", { ascending: false })
        .limit(30)
        .then((r: any) => r.data || [], () => []),
    ]);

    return {
      customers: (customersRes as any[]).map((c) => ({ id: c.id as string, label: c.full_name || "Cliente" })),
      leads: (leadsRes as any[]).map((l) => ({
        id: l.id as string,
        label: l.destination ? `${l.full_name} · ${l.destination}` : l.full_name || "Lead",
      })),
      travelProjects: (travelRes as any[]).map((t) => ({ id: t.id as string, label: t.name || "Projeto de Viagem" })),
      copilotProjects: (copilotRes as any[]).map((c) => ({ id: c.id as string, label: c.title || "Base Copilot" })),
      studioProjects: (studioRes as any[]).map((s) => ({ id: s.id as string, label: s.title || "Projeto Studio" })),
    };
  });

// ============================================================================
// 2. CATALOGO DE ETIQUETAS (LABELS) POR LOJA — Seed Idempotente Real com UUID
// ============================================================================

export const listWorkspaceTaskLabels = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid() }))
  .handler(async ({ data }): Promise<WorkspaceTaskLabel[]> => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();

    const { data: rows, error } = await (db as any)
      .from("workspace_task_labels")
      .select("*")
      .eq("store_id", data.store_id)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) throw error;

    if (Array.isArray(rows) && rows.length > 0) {
      return rows.map((r: any) => ({
        id: r.id,
        store_id: r.store_id,
        name: r.name,
        color_token: (r.color_token || "primary") as CardColorToken,
        pattern: r.pattern || "none",
        sort_order: r.sort_order ?? 0,
      }));
    }

    // Seed idempotente real com UUIDs verdadeiros no Postgres para esta loja
    const seedPayload = SEED_WORKSPACE_LABELS.map((lbl) => ({
      store_id: data.store_id,
      name: lbl.name,
      color_token: lbl.color_token,
      pattern: lbl.pattern,
      sort_order: lbl.sort_order,
    }));

    const { data: seeded, error: seedErr } = await (db as any)
      .from("workspace_task_labels")
      .upsert(seedPayload, { onConflict: "store_id,name", ignoreDuplicates: true })
      .select("*");

    if (seedErr) throw seedErr;

    const finalRows =
      Array.isArray(seeded) && seeded.length > 0
        ? seeded
        : (
            await (db as any)
              .from("workspace_task_labels")
              .select("*")
              .eq("store_id", data.store_id)
              .order("sort_order", { ascending: true })
          ).data || [];

    return finalRows.map((r: any) => ({
      id: r.id,
      store_id: r.store_id,
      name: r.name,
      color_token: (r.color_token || "primary") as CardColorToken,
      pattern: r.pattern || "none",
      sort_order: r.sort_order ?? 0,
    }));
  });

export const upsertWorkspaceTaskLabel = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      label_id: z.string().uuid().optional(),
      name: z.string().trim().min(1, "Nome da etiqueta obrigatório").max(40),
      color_token: ColorTokenSchema.default("primary"),
      pattern: z.enum(["none", "stripe", "dots", "check"]).default("none"),
    }),
  )
  .handler(async ({ data }): Promise<WorkspaceTaskLabel> => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const nowIso = new Date().toISOString();

    const { data: row, error } = data.label_id
      ? await (db as any)
          .from("workspace_task_labels")
          .update({
            name: data.name,
            color_token: data.color_token,
            pattern: data.pattern,
            updated_at: nowIso,
          })
          .eq("id", data.label_id)
          .eq("store_id", data.store_id)
          .select("*")
          .single()
      : await (db as any)
          .from("workspace_task_labels")
          .upsert(
            {
              store_id: data.store_id,
              name: data.name,
              color_token: data.color_token,
              pattern: data.pattern,
              updated_at: nowIso,
            },
            { onConflict: "store_id,name" },
          )
          .select("*")
          .single();

    if (error || !row) throw error || new Error("Erro ao salvar etiqueta.");

    return {
      id: row.id,
      store_id: row.store_id,
      name: row.name,
      color_token: row.color_token as CardColorToken,
      pattern: row.pattern || "none",
      sort_order: row.sort_order ?? 0,
    };
  });

export const deleteWorkspaceTaskLabel = createServerFn({ method: "POST" })
  .validator(z.object({ store_id: z.string().uuid(), label_id: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();

    const { error } = await (db as any)
      .from("workspace_task_labels")
      .delete()
      .eq("id", data.label_id)
      .eq("store_id", data.store_id);

    if (error) throw error;
    return { ok: true };
  });

// ============================================================================
// 3. INBOX CONTEXTUALIZADO (E-MAIL IA + FORMULARIOS + CAPTURA RAPIDA)
// ============================================================================

export const dismissTaskInboxItem = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      kind: z.enum(["email", "form", "draft"]),
      source_id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();

    if (data.kind === "draft") {
      const { error } = await (db as any)
        .from("workspace_tasks")
        .update({
          inbox_status: "dismissed",
          status: "archived",
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.source_id)
        .eq("store_id", data.store_id);
      if (error) throw error;
      return { ok: true };
    }

    const { error } = await (db as any)
      .from("workspace_inbox_dismissals")
      .upsert(
        {
          store_id: data.store_id,
          kind: data.kind,
          source_id: data.source_id,
          dismissed_by: identity.id,
        },
        { onConflict: "store_id,kind,source_id" },
      );

    if (error) throw error;
    return { ok: true };
  });

export const listTaskInboxItems = createServerFn({ method: "GET" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      limit: z.number().int().min(5).max(80).default(30),
    }),
  )
  .handler(async ({ data }): Promise<TaskInboxItem[]> => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();

    // 1. Descobrir quais emails/formularios ja foram convertidos ou dispensados
    const [{ data: existingTasks }, { data: dismissals }] = await Promise.all([
      (db as any)
        .from("workspace_tasks")
        .select(
          "id, title, description, priority, status, tags, created_at, inbox_status, source_email_thread_id, source_form_submission_id",
        )
        .eq("store_id", data.store_id)
        .neq("status", "archived")
        .order("created_at", { ascending: false })
        .limit(250),
      (db as any)
        .from("workspace_inbox_dismissals")
        .select("kind, source_id")
        .eq("store_id", data.store_id)
        .limit(500),
    ]);

    const convertedEmailIds = new Set<string>();
    const convertedFormIds = new Set<string>();
    const dismissedKeys = new Set<string>(
      (dismissals || []).map((d: any) => `${d.kind}:${d.source_id}`),
    );
    const draftItems: TaskInboxItem[] = [];

    for (const t of existingTasks || []) {
      if (typeof t.source_email_thread_id === "string" && t.source_email_thread_id) {
        convertedEmailIds.add(t.source_email_thread_id);
      }
      if (typeof t.source_form_submission_id === "string" && t.source_form_submission_id) {
        convertedFormIds.add(t.source_form_submission_id);
      }
      if (t.inbox_status === "inbox") {
        draftItems.push({
          id: `draft:${t.id}`,
          kind: "draft",
          sourceId: t.id,
          title: t.title,
          subtitle: "Captura rápida no Inbox",
          snippet: t.description || null,
          urgency:
            t.priority === "urgent" ? "critical" : t.priority === "high" ? "high" : "normal",
          category: "inbox",
          createdAt: t.created_at,
          tags: Array.isArray(t.tags) ? t.tags : [],
        });
      }
    }

    // 2. Buscar E-mails Corporativos triados por IA (sem duplicar convertidos/dispensados)
    const emailItems: TaskInboxItem[] = [];
    const { data: threads } = await (db as any)
      .from("corporate_email_threads")
      .select(
        "id, subject, snippet, from_email, from_name, ai_category, ai_urgency, ai_summary, trace_hash, customer_id, task_id, last_message_at, created_at, is_quarantined, folder",
      )
      .eq("store_id", data.store_id)
      .eq("folder", "inbox")
      .eq("is_quarantined", false)
      .is("task_id", null)
      .order("last_message_at", { ascending: false })
      .limit(data.limit);

    for (const th of threads || []) {
      if (convertedEmailIds.has(th.id) || dismissedKeys.has(`email:${th.id}`)) continue;
      if (th.ai_category === "spam" || th.ai_category === "ads") continue;
      emailItems.push({
        id: `email:${th.id}`,
        kind: "email",
        sourceId: th.id,
        title: th.subject || "(Sem assunto)",
        subtitle: th.from_name || th.from_email,
        snippet: th.ai_summary || th.snippet || null,
        senderName: th.from_name || null,
        senderEmail: th.from_email || null,
        urgency:
          th.ai_urgency === "critical" || th.ai_urgency === "high" || th.ai_urgency === "low"
            ? th.ai_urgency
            : "normal",
        category: th.ai_category || "email",
        traceHash: th.trace_hash || null,
        customerId: th.customer_id || null,
        createdAt: th.last_message_at || th.created_at,
        tags: [th.ai_category || "email", ...(th.trace_hash ? [th.trace_hash] : [])].filter(Boolean),
      });
    }

    // 3. Buscar Respostas de Formularios pendentes (sem duplicar convertidas/dispensadas)
    const formItems: TaskInboxItem[] = [];
    const { data: submissions } = await (db as any)
      .from("lead_form_submissions")
      .select(
        "id, form_id, contact_name, contact_email, contact_phone, crm_status, raw_answers, created_at, lead_forms ( title, routing_target )",
      )
      .eq("store_id", data.store_id)
      .in("crm_status", ["new", "contacted"])
      .order("created_at", { ascending: false })
      .limit(Math.min(25, data.limit));

    for (const sub of submissions || []) {
      if (convertedFormIds.has(sub.id) || dismissedKeys.has(`form:${sub.id}`)) continue;
      const formTitle = (sub.lead_forms as any)?.title || "Formulário";
      const answerSummary = Object.entries((sub.raw_answers || {}) as Record<string, any>)
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${String(v ?? "").slice(0, 60)}`)
        .join(" · ");

      formItems.push({
        id: `form:${sub.id}`,
        kind: "form",
        sourceId: sub.id,
        title: `${formTitle}: ${sub.contact_name || "Novo contato"}`,
        subtitle: sub.contact_phone || sub.contact_email || "Formulário Web",
        snippet: answerSummary || null,
        senderName: sub.contact_name || null,
        senderEmail: sub.contact_email || null,
        urgency: (sub.lead_forms as any)?.routing_target === "task_inbox" ? "high" : "normal",
        category: "formulario",
        createdAt: sub.created_at,
        tags: ["formulario", formTitle.slice(0, 24)],
      });
    }

    const merged = [...draftItems, ...emailItems, ...formItems].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    return merged.slice(0, data.limit);
  });

export const createTaskFromEmailThread = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      email_thread_id: z.string().uuid(),
      project_id: z.string().uuid().optional().nullable(),
      target_stage_key: z.string().default("todo"),
      due_date: z.string().optional().nullable(),
      priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();

    const { data: thread, error: thErr } = await (db as any)
      .from("corporate_email_threads")
      .select("*")
      .eq("id", data.email_thread_id)
      .eq("store_id", data.store_id)
      .maybeSingle();

    if (thErr || !thread) throw new Error("Thread de e-mail não encontrada.");

    // Idempotencia nativa via coluna indexada source_email_thread_id
    const { data: already } = await (db as any)
      .from("workspace_tasks")
      .select("id, task_code, title, status, kanban_column_id")
      .eq("store_id", data.store_id)
      .eq("source_email_thread_id", data.email_thread_id)
      .neq("status", "archived")
      .maybeSingle();

    if (already) {
      return { task: already, alreadyExisted: true };
    }

    const { data: lastMsg } = await (db as any)
      .from("corporate_email_messages")
      .select("body_text, from_email")
      .eq("thread_id", thread.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const resolvedPriority =
      data.priority ||
      (thread.ai_urgency === "critical"
        ? "urgent"
        : thread.ai_urgency === "high"
          ? "high"
          : "medium");

    const taskCode = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;
    const nowIso = new Date().toISOString();
    const descriptionParts = [
      thread.ai_summary ? `Resumo IA: ${thread.ai_summary}` : null,
      `Remetente: ${thread.from_name ? `${thread.from_name} <${thread.from_email}>` : thread.from_email}`,
      thread.trace_hash ? `Rastreio: ${thread.trace_hash}` : null,
      lastMsg?.body_text ? `\n${String(lastMsg.body_text).slice(0, 1800)}` : thread.snippet || null,
    ].filter(Boolean);

    const { data: created, error } = await (db as any)
      .from("workspace_tasks")
      .insert({
        store_id: data.store_id,
        task_code: taskCode,
        created_by_profile_id: identity.id,
        assigned_to_profile_id: identity.id,
        assignee_ids: [identity.id],
        project_id: data.project_id || null,
        title: String(thread.subject || "Demanda recebida por e-mail").slice(0, 190),
        description: descriptionParts.join("\n"),
        priority: resolvedPriority,
        status: data.target_stage_key === "done" ? "done" : data.target_stage_key === "in_progress" ? "in_progress" : "todo",
        due_date: data.due_date ? new Date(data.due_date).toISOString() : null,
        context_type: thread.customer_id ? "customer" : "general",
        context_id: thread.customer_id || null,
        customer_id: thread.customer_id || null,
        context_label: [thread.from_name || thread.from_email, thread.trace_hash].filter(Boolean).join(" · "),
        tags: Array.from(new Set(["email", thread.ai_category || "inbox"].filter(Boolean))),
        is_my_day: false,
        kanban_column_id: data.target_stage_key || "todo",
        source_channel: "email",
        source_email_thread_id: thread.id,
        inbox_status: "board",
        phase_entered_at: nowIso,
        custom_fields: {
          email_from: thread.from_email,
          email_subject: thread.subject,
          trace_hash: thread.trace_hash || null,
          customer_name: thread.from_name || thread.from_email || null,
        },
      })
      .select("*")
      .single();

    if (error || !created) throw new Error(error?.message || "Erro ao criar tarefa a partir do e-mail.");

    await (db as any)
      .from("corporate_email_threads")
      .update({ task_id: created.id, updated_at: nowIso })
      .eq("id", thread.id)
      .eq("store_id", data.store_id);

    return { task: created, alreadyExisted: false };
  });

export const convertInboxItemToTask = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      kind: z.enum(["email", "form", "draft"]),
      source_id: z.string().uuid(),
      project_id: z.string().uuid().optional().nullable(),
      target_stage_key: z.string().default("todo"),
      due_date: z.string().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const nowIso = new Date().toISOString();

    if (data.kind === "email") {
      return createTaskFromEmailThread({
        data: {
          store_id: data.store_id,
          email_thread_id: data.source_id,
          project_id: data.project_id,
          target_stage_key: data.target_stage_key,
          due_date: data.due_date,
        },
      });
    }

    if (data.kind === "draft") {
      const patch: Record<string, any> = {
        kanban_column_id: data.target_stage_key || "todo",
        inbox_status: "board",
        updated_at: nowIso,
      };
      if (data.project_id !== undefined) patch.project_id = data.project_id;
      if (data.due_date) patch.due_date = new Date(data.due_date).toISOString();

      const { data: updated, error } = await (db as any)
        .from("workspace_tasks")
        .update(patch)
        .eq("id", data.source_id)
        .eq("store_id", data.store_id)
        .select("*")
        .single();

      if (error || !updated) throw error || new Error("Item do Inbox não encontrado.");
      return { task: updated, alreadyExisted: false };
    }

    // kind === "form"
    const { data: sub, error: subErr } = await (db as any)
      .from("lead_form_submissions")
      .select("*, lead_forms ( title, slug )")
      .eq("id", data.source_id)
      .eq("store_id", data.store_id)
      .maybeSingle();

    if (subErr || !sub) throw new Error("Resposta de formulário não encontrada.");

    const { data: already } = await (db as any)
      .from("workspace_tasks")
      .select("id, task_code, title, status, kanban_column_id")
      .eq("store_id", data.store_id)
      .eq("source_form_submission_id", data.source_id)
      .neq("status", "archived")
      .maybeSingle();

    if (already) return { task: already, alreadyExisted: true };

    const formTitle = (sub.lead_forms as any)?.title || "Formulário";
    const answersLines = Object.entries((sub.raw_answers || {}) as Record<string, any>).map(
      ([k, v]) => `- ${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v ?? "")}`,
    );
    const description = [
      `Origem: Formulário "${formTitle}"`,
      sub.contact_name ? `Contato: ${sub.contact_name}` : null,
      sub.contact_phone ? `Telefone: ${sub.contact_phone}` : null,
      sub.contact_email ? `E-mail: ${sub.contact_email}` : null,
      answersLines.length > 0 ? `\nRespostas:\n${answersLines.join("\n")}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const taskCode = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;
    const { data: created, error } = await (db as any)
      .from("workspace_tasks")
      .insert({
        store_id: data.store_id,
        task_code: taskCode,
        created_by_profile_id: identity.id,
        assigned_to_profile_id: identity.id,
        assignee_ids: [identity.id],
        project_id: data.project_id || null,
        title: `${formTitle}: ${sub.contact_name || "Nova demanda"}`.slice(0, 190),
        description,
        priority: "high",
        status: "todo",
        due_date: data.due_date ? new Date(data.due_date).toISOString() : null,
        context_type: "lead",
        context_label: [sub.contact_name, sub.contact_phone].filter(Boolean).join(" · "),
        tags: ["formulario", "demanda"],
        is_my_day: false,
        kanban_column_id: data.target_stage_key || "todo",
        source_channel: "form",
        source_form_submission_id: sub.id,
        inbox_status: "board",
        phase_entered_at: nowIso,
        custom_fields: {
          form_title: formTitle,
          customer_name: sub.contact_name || null,
        },
      })
      .select("*")
      .single();

    if (error || !created) throw new Error(error?.message || "Erro ao converter formulário em tarefa.");
    return { task: created, alreadyExisted: false };
  });

// ============================================================================
// 5. EQUIPE, ORÇAMENTO E CHAT INTERNO DO PROJETO (Enterprise Hub)
// ============================================================================

export const listProjectMembers = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid(), project_id: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();

    const { data: rows, error } = await (db as any)
      .from("workspace_project_members")
      .select("id, project_id, profile_id, role, allocation_pct, created_at")
      .eq("store_id", data.store_id)
      .eq("project_id", data.project_id)
      .order("created_at", { ascending: true });

    if (error) throw new Error("Erro ao listar membros do projeto: " + error.message);
    if (!Array.isArray(rows)) return [];

    const profileIds = Array.from(new Set(rows.map((r: any) => r.profile_id).filter(Boolean)));
    const profileMap = new Map<string, { full_name: string; avatar_url: string | null }>();
    if (profileIds.length > 0) {
      const { data: profiles } = await (db as any)
        .from("profiles")
        .select("id, full_name, avatar_url")
        .in("id", profileIds);
      for (const p of (profiles || []) as any[]) {
        profileMap.set(p.id, { full_name: p.full_name || "Colaborador", avatar_url: p.avatar_url || null });
      }
    }

    return rows.map((r: any) => ({
      ...r,
      full_name: profileMap.get(r.profile_id)?.full_name || "Colaborador",
      avatar_url: profileMap.get(r.profile_id)?.avatar_url || null,
    }));
  });

export const listStoreProjectMemberCandidates = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const { data: members, error } = await (db as any)
      .from("workspace_members")
      .select("profile_id, role, profiles(id, full_name, avatar_url)")
      .eq("store_id", data.store_id);

    if (error) throw new Error("Erro ao listar colaboradores da equipe: " + error.message);
    if (!Array.isArray(members)) return [];
    return members.map((m: any) => ({
      profile_id: m.profile_id,
      store_role: m.role,
      full_name: m.profiles?.full_name || "Colaborador",
      avatar_url: m.profiles?.avatar_url || null,
    }));
  });

export const upsertProjectMember = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      project_id: z.string().uuid(),
      profile_id: z.string().uuid(),
      role: z.enum(["owner", "manager", "member", "viewer"]).default("member"),
      allocation_pct: z.number().int().min(0).max(100).default(100),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const { data: saved, error } = await (db as any)
      .from("workspace_project_members")
      .upsert(
        {
          store_id: data.store_id,
          project_id: data.project_id,
          profile_id: data.profile_id,
          role: data.role,
          allocation_pct: data.allocation_pct,
          added_by: identity.id,
        },
        { onConflict: "project_id,profile_id" },
      )
      .select("*")
      .single();

    if (error || !saved) throw new Error(error?.message || "Erro ao adicionar membro ao projeto.");
    await syncProjectMemberIds(db, data.store_id, data.project_id).catch(() => null);
    return saved;
  });

export const removeProjectMember = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      project_id: z.string().uuid(),
      profile_id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const { error } = await (db as any)
      .from("workspace_project_members")
      .delete()
      .eq("store_id", data.store_id)
      .eq("project_id", data.project_id)
      .eq("profile_id", data.profile_id);

    if (error) throw new Error(error.message);
    await syncProjectMemberIds(db, data.store_id, data.project_id).catch(() => null);
    return { ok: true };
  });

export const listProjectBudgetEntries = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid(), project_id: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const { data: rows, error } = await (db as any)
      .from("workspace_project_budget_entries")
      .select("*")
      .eq("store_id", data.store_id)
      .eq("project_id", data.project_id)
      .order("reference_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) throw new Error("Erro ao listar orçamento do projeto: " + error.message);
    if (!Array.isArray(rows)) return [];
    return rows;
  });

export const addProjectBudgetEntry = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      project_id: z.string().uuid(),
      entry_type: z.enum(["investment", "expense", "revenue"]),
      category: z.string().trim().min(1).max(60).default("geral"),
      description: z.string().trim().min(2).max(200),
      amount_cents: z.number().int().positive("Valor deve ser maior que zero"),
      reference_date: z.string().max(20).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const { data: created, error } = await (db as any)
      .from("workspace_project_budget_entries")
      .insert({
        store_id: data.store_id,
        project_id: data.project_id,
        entry_type: data.entry_type,
        category: data.category,
        description: data.description,
        amount_cents: data.amount_cents,
        reference_date: data.reference_date || new Date().toISOString().slice(0, 10),
        created_by: identity.id,
      })
      .select("*")
      .single();

    if (error || !created) throw new Error(error?.message || "Erro ao registrar lançamento de orçamento.");
    return created;
  });

export const deleteProjectBudgetEntry = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      project_id: z.string().uuid(),
      entry_id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const { error } = await (db as any)
      .from("workspace_project_budget_entries")
      .delete()
      .eq("store_id", data.store_id)
      .eq("project_id", data.project_id)
      .eq("id", data.entry_id);

    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listProjectMessages = createServerFn({ method: "GET" })
  .validator(z.object({ store_id: z.string().uuid(), project_id: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const { data: rows, error } = await (db as any)
      .from("workspace_project_messages")
      .select("id, project_id, author_profile_id, body, linked_task_id, created_at")
      .eq("store_id", data.store_id)
      .eq("project_id", data.project_id)
      .order("created_at", { ascending: true })
      .limit(200);

    if (error) throw new Error("Erro ao listar mensagens do projeto: " + error.message);
    if (!Array.isArray(rows)) return [];

    const authorIds = Array.from(new Set(rows.map((r: any) => r.author_profile_id).filter(Boolean)));
    const authorMap = new Map<string, string>();
    if (authorIds.length > 0) {
      const { data: profiles } = await (db as any)
        .from("profiles")
        .select("id, full_name")
        .in("id", authorIds);
      for (const p of (profiles || []) as any[]) {
        if (p.full_name) authorMap.set(p.id, p.full_name);
      }
    }

    return rows.map((r: any) => ({
      ...r,
      author_name: authorMap.get(r.author_profile_id) || "Colaborador",
    }));
  });

export const sendProjectMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      project_id: z.string().uuid(),
      body: z.string().trim().min(1, "Digite uma mensagem").max(2000),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();
    const { data: created, error } = await (db as any)
      .from("workspace_project_messages")
      .insert({
        store_id: data.store_id,
        project_id: data.project_id,
        author_profile_id: identity.id,
        body: data.body,
      })
      .select("*")
      .single();

    if (error || !created) throw new Error(error?.message || "Erro ao enviar mensagem.");
    return created;
  });

export const convertProjectMessageToTask = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      project_id: z.string().uuid(),
      message_id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();

    const { data: msg, error: msgErr } = await (db as any)
      .from("workspace_project_messages")
      .select("id, body, linked_task_id")
      .eq("id", data.message_id)
      .eq("store_id", data.store_id)
      .eq("project_id", data.project_id)
      .maybeSingle();

    if (msgErr || !msg) throw new Error("Mensagem não encontrada.");
    if (msg.linked_task_id) return { taskId: msg.linked_task_id, alreadyExisted: true };

    const taskCode = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;
    const nowIso = new Date().toISOString();
    const { data: task, error: taskErr } = await (db as any)
      .from("workspace_tasks")
      .insert({
        store_id: data.store_id,
        task_code: taskCode,
        created_by_profile_id: identity.id,
        assigned_to_profile_id: identity.id,
        assignee_ids: [identity.id],
        project_id: data.project_id,
        title: String(msg.body || "Tarefa do chat").slice(0, 120),
        description: msg.body,
        priority: "medium",
        status: "todo",
        kanban_column_id: "todo",
        tags: ["projeto-chat"],
        inbox_status: "board",
        phase_entered_at: nowIso,
      })
      .select("id")
      .single();

    if (taskErr || !task) throw new Error(taskErr?.message || "Erro ao criar tarefa a partir da mensagem.");

    await (db as any)
      .from("workspace_project_messages")
      .update({ linked_task_id: task.id })
      .eq("id", msg.id)
      .eq("store_id", data.store_id);

    return { taskId: task.id, alreadyExisted: false };
  });

// ============================================================================
// 6. VINCULAÇÃO / DESVINCULAÇÃO E CRIAÇÃO DIRETA DE TAREFAS EM PROJETO
// ============================================================================

export const linkTaskToProject = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      task_id: z.string().uuid(),
      project_id: z.string().uuid().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    await requireStoreStaff(data.store_id);
    const db = getServerClient();

    if (data.project_id) {
      const { data: projectRow, error: pErr } = await (db as any)
        .from("workspace_projects")
        .select("id")
        .eq("id", data.project_id)
        .eq("store_id", data.store_id)
        .maybeSingle();
      if (pErr || !projectRow) {
        throw new Error("Projeto não encontrado nesta empresa.");
      }
    }

    const { data: taskRow, error: tErr } = await (db as any)
      .from("workspace_tasks")
      .select("id, custom_fields")
      .eq("id", data.task_id)
      .eq("store_id", data.store_id)
      .maybeSingle();

    if (tErr || !taskRow) {
      throw new Error("Tarefa não encontrada nesta empresa.");
    }

    const nextCustomFields = {
      ...((taskRow.custom_fields && typeof taskRow.custom_fields === "object"
        ? taskRow.custom_fields
        : {}) as Record<string, any>),
      project_id: data.project_id,
    };

    const { data: updated, error: updErr } = await (db as any)
      .from("workspace_tasks")
      .update({
        project_id: data.project_id,
        custom_fields: nextCustomFields,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.task_id)
      .eq("store_id", data.store_id)
      .select("id, title, project_id, status, due_date, priority")
      .single();

    if (updErr || !updated) {
      throw new Error(updErr?.message || "Erro ao atualizar vínculo da tarefa.");
    }

    return updated;
  });

export const createProjectTask = createServerFn({ method: "POST" })
  .validator(
    z.object({
      store_id: z.string().uuid(),
      project_id: z.string().uuid(),
      title: z.string().trim().min(2, "Informe o título da tarefa").max(200),
      description: z.string().trim().max(2000).optional().nullable(),
      priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
      due_date: z.string().optional().nullable(),
      assigned_to_profile_id: z.string().uuid().optional().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireStoreStaff(data.store_id);
    const db = getServerClient();

    const { data: projectRow, error: pErr } = await (db as any)
      .from("workspace_projects")
      .select("id, name")
      .eq("id", data.project_id)
      .eq("store_id", data.store_id)
      .maybeSingle();

    if (pErr || !projectRow) {
      throw new Error("Projeto não encontrado nesta empresa.");
    }

    const assigneeId = data.assigned_to_profile_id || identity.id;
    const taskCode = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;
    const nowIso = new Date().toISOString();

    const { data: created, error } = await (db as any)
      .from("workspace_tasks")
      .insert({
        store_id: data.store_id,
        task_code: taskCode,
        created_by_profile_id: identity.id,
        assigned_to_profile_id: assigneeId,
        assignee_ids: assigneeId ? [assigneeId] : [],
        project_id: data.project_id,
        title: data.title,
        description: data.description || null,
        priority: data.priority,
        status: "todo",
        kanban_column_id: "todo",
        due_date: data.due_date ? new Date(data.due_date).toISOString() : null,
        tags: [],
        inbox_status: "board",
        source_channel: "project",
        phase_entered_at: nowIso,
        custom_fields: {
          project_id: data.project_id,
          project_name: projectRow.name,
        },
      })
      .select("*")
      .single();

    if (error || !created) {
      throw new Error(error?.message || "Erro ao criar tarefa do projeto.");
    }

    return created;
  });
