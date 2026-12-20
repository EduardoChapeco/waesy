import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerClient } from "@/lib/supabase";
import { getServerIdentity, assertStoreAccess, STAFF_ROLES, MANAGER_ROLES } from "@/lib/server-access";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { isUuid } from "@/lib/utils";
import {
  classifyTaskMediaKind,
  computeNextRecurrenceDate,
  evaluatePhaseTransition,
  resolveCanonicalStatusForPhase,
  type TaskAttachmentItem,
  type TaskLinkedDocument,
  type WorkspaceStaffMember,
} from "@/lib/tasks/pipe-engine";

// ---------------------------------------------------------------------------
// Helpers Internos de Segurança Multi-Tenant & Auditoria
// ---------------------------------------------------------------------------

async function requireTaskStoreAccess(storeId: string) {
  const identity = await getServerIdentity();
  assertStoreAccess(identity, STAFF_ROLES, storeId);
  return identity;
}

async function verifyTaskBelongsToStore(db: ReturnType<typeof getServerClient>, taskId: string, storeId: string) {
  const { data: row, error } = await db
    .from("workspace_tasks")
    .select("id, store_id, title, status, kanban_column_id, custom_fields")
    .eq("id", taskId)
    .eq("store_id", storeId)
    .maybeSingle();

  if (error || !row) {
    throw new Error("Tarefa não encontrada ou acesso negado para esta loja.");
  }
  return row;
}

async function insertTaskTimelineEvent(
  db: ReturnType<typeof getServerClient>,
  params: {
    taskId: string;
    authorProfileId: string | null;
    commentText: string;
    eventType: "comment" | "activity" | "status_change" | "assignment" | "due_change" | "automation";
    mentions?: string[];
    attachments?: any[];
    links?: any[];
    metadata?: Record<string, any>;
  },
) {
  const fullPayload = {
    task_id: params.taskId,
    author_profile_id: params.authorProfileId,
    comment_text: params.commentText,
    event_type: params.eventType,
    mentions: params.mentions || [],
    attachments: params.attachments || [],
    links: params.links || [],
    metadata: params.metadata || {},
  };

  let res = await db.from("workspace_task_comments").insert(fullPayload).select().single();
  if (res.error && /column .* does not exist/i.test(res.error.message || "")) {
    res = await db
      .from("workspace_task_comments")
      .insert({
        task_id: params.taskId,
        author_profile_id: params.authorProfileId,
        comment_text: params.commentText,
      })
      .select()
      .single();
  }
  return res;
}

async function notifyProfileRecipients(
  db: ReturnType<typeof getServerClient>,
  params: {
    recipientIds: string[];
    actorId?: string | null;
    title: string;
    message: string;
    linkUrl: string;
    authorName?: string | null;
  },
) {
  const targets = Array.from(new Set(params.recipientIds.filter((id) => isUuid(id) && id !== params.actorId)));
  if (targets.length === 0) return;
  try {
    await db.from("notifications").insert(
      targets.map((userId) => ({
        user_id: userId,
        type: "interaction",
        title: params.title,
        message: params.message,
        link_url: params.linkUrl,
        author_name: params.authorName || null,
        is_read: false,
      })),
    );
  } catch {
    // Não bloqueia operação principal
  }
}

async function syncNormalizedTaskAttachments(
  db: ReturnType<typeof getServerClient>,
  params: {
    storeId: string;
    taskId: string;
    uploadedBy: string | null;
    attachments: TaskAttachmentItem[];
  },
) {
  try {
    await db
      .from("workspace_task_attachments")
      .delete()
      .eq("store_id", params.storeId)
      .eq("task_id", params.taskId);

    if (params.attachments.length === 0) return;

    const rows = params.attachments
      .filter((att) => att?.url && /^https?:\/\//i.test(att.url))
      .map((att) => ({
        store_id: params.storeId,
        task_id: params.taskId,
        file_name: String(att.name || "Anexo").slice(0, 180),
        mime_type: att.mimeType || "application/octet-stream",
        file_size_bytes: Math.max(0, Math.round(Number(att.sizeBytes || 0))),
        media_kind: att.mediaKind || classifyTaskMediaKind(att.mimeType, att.name || att.url),
        storage_bucket: att.storageBucket || "task-attachments",
        storage_path: att.storagePath || null,
        public_url: att.url,
        uploaded_by: params.uploadedBy,
      }));

    if (rows.length > 0) {
      await db.from("workspace_task_attachments").insert(rows);
    }
  } catch {
    // Retrocompatível se a tabela ainda não foi migrada no ambiente remoto
  }
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export const TaskAttachmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  url: z.string().url(),
  mimeType: z.string().optional(),
  sizeBytes: z.number().nonnegative().optional(),
  mediaKind: z.enum(["image", "pdf", "document", "audio", "video"]).optional(),
  storageBucket: z.string().optional(),
  storagePath: z.string().optional(),
  addedAt: z.string().optional(),
  uploadedByName: z.string().nullable().optional(),
});

export const TaskLinkSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(160),
  url: z.string().url(),
  domain: z.string().optional(),
  addedAt: z.string().optional(),
});

export const TaskPriorityEnum = z.enum(["low", "medium", "high", "urgent"]);
export const TaskStatusEnum = z.enum(["todo", "in_progress", "review", "done", "archived"]);
export const TaskContextTypeEnum = z.enum([
 "general",
 "order",
 "lead",
 "group_tour",
 "table",
 "customer",
 "inventory",
 "lawsuit",
 "contract",
 "service",
 "vehicle",
 "real_estate",
]);

export const CreateTaskInputSchema = z.object({
 store_id: z.string().uuid(),
 title: z.string().min(1, "Título é obrigatório").max(200),
 description: z.string().optional(),
 priority: TaskPriorityEnum.default("medium"),
 status: TaskStatusEnum.default("todo"),
 due_date: z.string().optional().nullable(),
 expires_at: z.string().optional().nullable(),
 assigned_to_profile_id: z.string().uuid().optional().nullable(),
 assignee_ids: z.array(z.string().uuid()).optional(),
 crm_lead_id: z.string().uuid().optional().nullable(),
 customer_id: z.string().uuid().optional().nullable(),
 context_type: TaskContextTypeEnum.default("general"),
 context_id: z.string().optional().nullable(),
 context_label: z.string().optional().nullable(),
 tags: z.array(z.string()).default([]),
 is_my_day: z.boolean().default(false),
 estimated_minutes: z.number().int().default(0),
 recurrence: z.enum(["none", "daily", "weekly", "monthly", "weekdays"]).default("none"),
 custom_fields: z.record(z.any()).default({}),
 kanban_column_id: z.string().default("todo"),
 checklists: z.array(z.string()).optional(),
 attachments: z.array(TaskAttachmentSchema).optional(),
});

export const UpdateTaskStatusSchema = z.object({
 store_id: z.string().uuid(),
 task_id: z.string().uuid(),
 status: TaskStatusEnum,
 kanban_column_id: z.string().optional(),
 skip_phase_rules: z.boolean().optional(),
});

export const MoveTaskPhaseSchema = z.object({
 store_id: z.string().uuid(),
 task_id: z.string().uuid(),
 target_stage_key: z.string().min(1),
});

export const ToggleMyDaySchema = z.object({
 store_id: z.string().uuid(),
 task_id: z.string().uuid(),
 is_my_day: z.boolean(),
});

export const UpdateTaskInputSchema = z.object({
 store_id: z.string().uuid(),
 task_id: z.string().uuid(),
 title: z.string().min(1).max(200).optional(),
 description: z.string().optional().nullable(),
 priority: TaskPriorityEnum.optional(),
 due_date: z.string().optional().nullable(),
 expires_at: z.string().optional().nullable(),
 assigned_to_profile_id: z.string().uuid().optional().nullable(),
 assignee_ids: z.array(z.string().uuid()).optional(),
 crm_lead_id: z.string().uuid().optional().nullable(),
 customer_id: z.string().uuid().optional().nullable(),
 context_type: TaskContextTypeEnum.optional(),
 context_id: z.string().optional().nullable(),
 context_label: z.string().optional().nullable(),
 tags: z.array(z.string()).optional(),
 is_my_day: z.boolean().optional(),
 timer_seconds: z.number().int().optional(),
 estimated_minutes: z.number().int().optional(),
 recurrence: z.enum(["none", "daily", "weekly", "monthly", "weekdays"]).optional(),
 custom_fields: z.record(z.any()).optional(),
 kanban_column_id: z.string().optional(),
 attachments: z.array(TaskAttachmentSchema).optional(),
});

export const ChecklistActionSchema = z.object({
 store_id: z.string().uuid(),
 task_id: z.string().uuid(),
 checklist_id: z.string().uuid().optional(),
 title: z.string().min(1).optional(),
 is_completed: z.boolean().optional(),
});

export const ReorderChecklistSchema = z.object({
 store_id: z.string().uuid(),
 task_id: z.string().uuid(),
 ordered_ids: z.array(z.string().uuid()).min(1),
});

export const AddCommentSchema = z.object({
 store_id: z.string().uuid(),
 task_id: z.string().uuid(),
 comment_text: z.string().min(1, "Comentário não pode ser vazio"),
 mentions: z.array(z.string().uuid()).optional(),
 attachments: z.array(TaskAttachmentSchema).optional(),
 links: z.array(TaskLinkSchema).optional(),
});

export const ListWorkspaceTasksSchema = z.object({
 store_id: z.string().uuid(),
 view: z.string().optional(),
 search: z.string().optional(),
 tag: z.string().optional(),
 include_archived: z.boolean().optional(),
});

export const GetTaskDetailsSchema = z.object({
 store_id: z.string().uuid(),
 task_id: z.string().uuid(),
});

export const BulkUpdateTasksSchema = z.object({
 store_id: z.string().uuid(),
 task_ids: z.array(z.string().uuid()).min(1).max(100),
 action: z.enum(["move_phase", "set_priority", "toggle_my_day", "assign", "archive", "restore"]),
 target_stage_key: z.string().min(1).optional(),
 priority: TaskPriorityEnum.optional(),
 is_my_day: z.boolean().optional(),
 assignee_id: z.string().uuid().nullable().optional(),
});

// ---------------------------------------------------------------------------
// Server Functions
// ---------------------------------------------------------------------------

export const listWorkspaceTasks = createServerFn({ method: "GET" })
 .validator(ListWorkspaceTasksSchema)
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const runListQuery = (includeExtended: boolean) => {
   const selectCols: string = includeExtended
     ? `
       id, store_id, task_code, title, description, priority, status, due_date, expires_at, phase_entered_at, completed_at,
       context_type, context_id, context_label, tags, is_my_day, sort_order, created_at, updated_at,
       assigned_to_profile_id, assignee_ids, crm_lead_id, customer_id,
       timer_seconds, timer_started_at, is_timer_running, estimated_minutes,
       recurrence, custom_fields, kanban_column_id,
       workspace_task_checklists ( id, title, is_completed, sort_order ),
       workspace_task_comments ( id, event_type )
     `
     : `
       id, store_id, task_code, title, description, priority, status, due_date, completed_at,
       context_type, context_id, context_label, tags, is_my_day, sort_order, created_at, updated_at,
       assigned_to_profile_id, timer_seconds, timer_started_at, is_timer_running, estimated_minutes,
       recurrence, custom_fields, kanban_column_id,
       workspace_task_checklists ( id, title, is_completed, sort_order ),
       workspace_task_comments ( id )
     `;

   let q: any = (db as any)
     .from("workspace_tasks")
     .select(selectCols)
     .eq("store_id", data.store_id)
     .order("sort_order", { ascending: true })
     .order("created_at", { ascending: false });

   if (data.view === "archived") {
     q = q.eq("status", "archived");
   } else if (!data.include_archived) {
     q = q.neq("status", "archived");
   }

   if (data.view === "my-day") {
     q = q.eq("is_my_day", true);
   }
   if (data.search && data.search.trim()) {
     q = q.ilike("title", `%${data.search.trim()}%`);
   }
   if (data.tag && data.tag.trim()) {
     q = q.contains("tags", [data.tag.trim()]);
   }
   return q;
 };

 let { data: tasks, error } = await runListQuery(true);
 if (error && /column .* does not exist/i.test(error.message || "")) {
   const fallback = await runListQuery(false);
   tasks = fallback.data;
   error = fallback.error;
 }
 if (error) throw error;
 const rawTasks = (tasks || []) as any[];

 const profileIds = Array.from(
   new Set(
     rawTasks
       .flatMap((t) => [
         t.assigned_to_profile_id,
         ...(Array.isArray(t.assignee_ids) ? t.assignee_ids : []),
         ...(Array.isArray((t.custom_fields as any)?.assignee_ids) ? (t.custom_fields as any).assignee_ids : []),
         t.context_id,
         (t.custom_fields as any)?.customer_id,
       ])
       .filter(isUuid)
   )
 );

 const profileMap = new Map<string, { full_name?: string; avatar_url?: string }>();
 if (profileIds.length > 0) {
   const { data: profiles } = await db
     .from("profiles")
     .select("id, full_name, avatar_url")
     .in("id", profileIds);
   for (const p of profiles || []) {
     profileMap.set(p.id, p);
   }
 }

 return rawTasks.map((t) => {
   const cf = ((t.custom_fields || {}) as Record<string, any>);
   const custProf = (cf.customer_id && profileMap.get(cf.customer_id)) || (t.context_id && profileMap.get(t.context_id));
   const resolvedAssigneeIds: string[] = Array.from(
     new Set(
       [
         ...(Array.isArray(t.assignee_ids) ? t.assignee_ids : []),
         ...(Array.isArray(cf.assignee_ids) ? cf.assignee_ids : []),
         ...(t.assigned_to_profile_id ? [t.assigned_to_profile_id] : []),
       ].filter(isUuid),
     ),
   );
   const assignees: WorkspaceStaffMember[] = resolvedAssigneeIds.map((pid) => {
     const prof = profileMap.get(pid);
     return {
       id: pid,
       full_name: prof?.full_name || "Colaborador",
       avatar_url: prof?.avatar_url || null,
     };
   });
   const primaryAssigneeProf = (t.assigned_to_profile_id || resolvedAssigneeIds[0])
     ? profileMap.get(t.assigned_to_profile_id || resolvedAssigneeIds[0])
     : undefined;

   const sortedChecklists = Array.isArray(t.workspace_task_checklists)
     ? [...t.workspace_task_checklists].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
     : [];

   return {
     ...t,
     expires_at: t.expires_at ?? cf.expires_at ?? null,
     phase_entered_at: t.phase_entered_at ?? cf.phase_entered_at ?? t.updated_at,
     crm_lead_id: t.crm_lead_id ?? cf.crm_lead_id ?? null,
     customer_id: t.customer_id ?? cf.customer_id ?? null,
     assignee_ids: resolvedAssigneeIds,
     assignees,
     assigned_to_name: primaryAssigneeProf?.full_name || cf.assigned_to_name || null,
     workspace_task_checklists: sortedChecklists,
     custom_fields: {
       ...cf,
       customer_name: cf.customer_name || custProf?.full_name || null,
       customer_avatar_url: cf.customer_avatar_url || custProf?.avatar_url || null,
       assigned_to_avatar_url: primaryAssigneeProf?.avatar_url || null,
       assignee_ids: resolvedAssigneeIds,
     },
   };
 });
 });

export const getTaskDetails = createServerFn({ method: "GET" })
 .validator(GetTaskDetailsSchema)
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 let { data: task, error } = await db
   .from("workspace_tasks")
   .select(`
     *,
     workspace_task_checklists ( id, title, is_completed, sort_order, created_at ),
     workspace_task_comments ( id, comment_text, created_at, author_profile_id, event_type, mentions, attachments, links, metadata )
   `)
   .eq("id", data.task_id)
   .eq("store_id", data.store_id)
   .single();

 if (error && /column .* does not exist/i.test(error.message || "")) {
   const fallback = await db
     .from("workspace_tasks")
     .select(`
       *,
       workspace_task_checklists ( id, title, is_completed, sort_order, created_at ),
       workspace_task_comments ( id, comment_text, created_at, author_profile_id )
     `)
     .eq("id", data.task_id)
     .eq("store_id", data.store_id)
     .single();
   task = fallback.data;
   error = fallback.error;
 }

 if (error) throw error;

 const cf = ((task as any)?.custom_fields || {}) as Record<string, any>;
 const rawComments = Array.isArray((task as any)?.workspace_task_comments)
   ? [...(task as any).workspace_task_comments].sort(
       (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
     )
   : [];
 const rawChecklists = Array.isArray((task as any)?.workspace_task_checklists)
   ? [...(task as any).workspace_task_checklists].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
   : [];

 const resolvedAssigneeIds: string[] = Array.from(
   new Set(
     [
       ...(Array.isArray((task as any)?.assignee_ids) ? (task as any).assignee_ids : []),
       ...(Array.isArray(cf.assignee_ids) ? cf.assignee_ids : []),
       ...((task as any)?.assigned_to_profile_id ? [(task as any).assigned_to_profile_id] : []),
     ].filter(isUuid),
   ),
 );

 const profileIds = Array.from(
   new Set([
     ...resolvedAssigneeIds,
     ...rawComments.map((c: any) => c.author_profile_id).filter(isUuid),
   ]),
 );
 const profileMap = new Map<string, { full_name?: string; avatar_url?: string }>();
 if (profileIds.length > 0) {
   const { data: profiles } = await db
     .from("profiles")
     .select("id, full_name, avatar_url")
     .in("id", profileIds);
   for (const p of profiles || []) {
     profileMap.set(p.id, p);
   }
 }

 let normalizedAttachments: TaskAttachmentItem[] = [];
 try {
   const { data: attRows } = await db
     .from("workspace_task_attachments")
     .select("id, file_name, mime_type, file_size_bytes, media_kind, storage_bucket, storage_path, public_url, created_at")
     .eq("store_id", data.store_id)
     .eq("task_id", data.task_id)
     .order("created_at", { ascending: false });
   if (Array.isArray(attRows) && attRows.length > 0) {
     normalizedAttachments = attRows.map((r: any) => ({
       id: r.id,
       name: r.file_name,
       url: r.public_url,
       mimeType: r.mime_type,
       sizeBytes: Number(r.file_size_bytes || 0),
       mediaKind: r.media_kind,
       storageBucket: r.storage_bucket,
       storagePath: r.storage_path,
       addedAt: r.created_at,
     }));
   }
 } catch {
   // Fallback silencioso para custom_fields.attachments
 }

 const cfAttachments: TaskAttachmentItem[] = Array.isArray(cf.attachments) ? cf.attachments : [];
 const mergedAttachmentsMap = new Map<string, TaskAttachmentItem>();
 for (const a of [...normalizedAttachments, ...cfAttachments]) {
   if (a?.url && !mergedAttachmentsMap.has(a.url)) {
     mergedAttachmentsMap.set(a.url, a);
   }
 }

 return {
   ...task,
   expires_at: (task as any)?.expires_at ?? cf.expires_at ?? null,
   phase_entered_at: (task as any)?.phase_entered_at ?? cf.phase_entered_at ?? (task as any)?.updated_at,
   crm_lead_id: (task as any)?.crm_lead_id ?? cf.crm_lead_id ?? null,
   customer_id: (task as any)?.customer_id ?? cf.customer_id ?? null,
   assignee_ids: resolvedAssigneeIds,
   assignees: resolvedAssigneeIds.map((pid) => ({
     id: pid,
     full_name: profileMap.get(pid)?.full_name || "Colaborador",
     avatar_url: profileMap.get(pid)?.avatar_url || null,
   })),
   workspace_task_checklists: rawChecklists,
   workspace_task_attachments: Array.from(mergedAttachmentsMap.values()),
   workspace_task_comments: rawComments.map((c: any) => {
     const prof = c.author_profile_id ? profileMap.get(c.author_profile_id) : undefined;
     return {
       ...c,
       author_name: prof?.full_name || (c.event_type && c.event_type !== "comment" ? "Sistema" : "Operador"),
       author_avatar_url: prof?.avatar_url || null,
     };
   }),
   custom_fields: {
     ...cf,
     attachments: Array.from(mergedAttachmentsMap.values()),
     assignee_ids: resolvedAssigneeIds,
   },
 };
 });

export const createWorkspaceTask = createServerFn({ method: "POST" })
 .validator(CreateTaskInputSchema)
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const taskCode = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;
 const nowIso = new Date().toISOString();

 const normalizedAssigneeIds = Array.from(
   new Set([
     ...(data.assignee_ids || []),
     ...(data.assigned_to_profile_id ? [data.assigned_to_profile_id] : []),
   ].filter(isUuid)),
 );
 const primaryAssigneeId = data.assigned_to_profile_id || normalizedAssigneeIds[0] || null;
 const mergedCustomFields: Record<string, any> = {
   ...(data.custom_fields || {}),
   assignee_ids: normalizedAssigneeIds,
   expires_at: data.expires_at ? new Date(data.expires_at).toISOString() : (data.custom_fields?.expires_at || null),
   phase_entered_at: nowIso,
   crm_lead_id: data.crm_lead_id || data.custom_fields?.crm_lead_id || null,
   customer_id: data.customer_id || data.custom_fields?.customer_id || null,
   ...(data.attachments ? { attachments: data.attachments } : {}),
 };

 const baseInsert = {
   store_id: data.store_id,
   task_code: taskCode,
   created_by_profile_id: identity.id,
   assigned_to_profile_id: primaryAssigneeId,
   title: data.title,
   description: data.description || null,
   priority: data.priority,
   status: data.status,
   due_date: data.due_date ? new Date(data.due_date).toISOString() : null,
   context_type: data.context_type,
   context_id: data.context_id || null,
   context_label: data.context_label || null,
   tags: data.tags,
   is_my_day: data.is_my_day,
   estimated_minutes: data.estimated_minutes ?? 0,
   recurrence: data.recurrence ?? "none",
   custom_fields: mergedCustomFields,
   kanban_column_id: data.kanban_column_id ?? (data.status || "todo"),
 };

 let { data: created, error } = await db
   .from("workspace_tasks")
   .insert({
     ...baseInsert,
     expires_at: data.expires_at ? new Date(data.expires_at).toISOString() : null,
     assignee_ids: normalizedAssigneeIds,
     phase_entered_at: nowIso,
     crm_lead_id: data.crm_lead_id || null,
     customer_id: data.customer_id || null,
   })
   .select()
   .single();

 if (error && /column .* does not exist/i.test(error.message || "")) {
   const fallback = await db.from("workspace_tasks").insert(baseInsert).select().single();
   created = fallback.data;
   error = fallback.error;
 }

 if (error) throw error;

 // Inserir checklists se houver
 if (data.checklists && data.checklists.length > 0) {
   const items = data.checklists
     .filter((c) => c.trim().length > 0)
     .map((title, idx) => ({
       task_id: created.id,
       title: title.trim(),
       sort_order: idx,
     }));

   if (items.length > 0) {
     await db.from("workspace_task_checklists").insert(items);
   }
 }

 // Sincronizar anexos normalizados
 const initialAttachments: TaskAttachmentItem[] = Array.isArray(data.attachments)
   ? data.attachments
   : Array.isArray(mergedCustomFields.attachments)
     ? mergedCustomFields.attachments
     : [];
 if (initialAttachments.length > 0) {
   await syncNormalizedTaskAttachments(db, {
     storeId: data.store_id,
     taskId: created.id,
     uploadedBy: identity.id,
     attachments: initialAttachments,
   });
 }

 // Registro de auditoria na timeline
 await insertTaskTimelineEvent(db, {
   taskId: created.id,
   authorProfileId: identity.id,
   eventType: "activity",
   commentText: `Tarefa ${taskCode} criada na fase "${created.kanban_column_id || created.status}".`,
   metadata: { action: "created", stage_key: created.kanban_column_id || created.status },
 }).catch(() => null);

 // Notificar responsáveis atribuídos
 if (normalizedAssigneeIds.length > 0) {
   await notifyProfileRecipients(db, {
     recipientIds: normalizedAssigneeIds,
     actorId: identity.id,
     title: `Nova tarefa atribuída (${taskCode})`,
     message: created.title,
     linkUrl: `/workspace/tarefas`,
     authorName: identity.name || identity.fullName || null,
   });
 }

 return created;
 });

async function executePhaseTransitionOnServer(params: {
  db: ReturnType<typeof getServerClient>;
  storeId: string;
  taskId: string;
  targetStageKey: string;
  explicitStatus?: "todo" | "in_progress" | "review" | "done" | "archived";
  skipPhaseRules?: boolean;
  actorId: string | null;
  actorName?: string | null;
}) {
  const { db, storeId, taskId, targetStageKey, explicitStatus, skipPhaseRules, actorId, actorName } = params;

  let { data: fullTask, error: loadErr } = await db
    .from("workspace_tasks")
    .select(`
      *,
      workspace_task_checklists ( id, title, is_completed, sort_order ),
      workspace_task_comments ( id, event_type )
    `)
    .eq("id", taskId)
    .eq("store_id", storeId)
    .single();

  if (loadErr && /column .* does not exist/i.test(loadErr.message || "")) {
    const fb = await db
      .from("workspace_tasks")
      .select(`
        *,
        workspace_task_checklists ( id, title, is_completed, sort_order ),
        workspace_task_comments ( id )
      `)
      .eq("id", taskId)
      .eq("store_id", storeId)
      .single();
    fullTask = fb.data;
    loadErr = fb.error;
  }

  if (loadErr || !fullTask) {
    throw new Error("Tarefa não encontrada para esta loja.");
  }

  // Buscar configuração da fase destino (WIP, regras obrigatórias, automações)
  const { data: stageRow } = await db
    .from("kanban_stage_configs")
    .select("*")
    .eq("store_id", storeId)
    .eq("module", "tasks")
    .eq("stage_key", targetStageKey)
    .maybeSingle();

  let targetStageCurrentCount = 0;
  if (stageRow && Number((stageRow as any).wip_limit || 0) > 0) {
    const { count } = await db
      .from("workspace_tasks")
      .select("id", { count: "exact", head: true })
      .eq("store_id", storeId)
      .eq("kanban_column_id", targetStageKey)
      .neq("status", "archived")
      .neq("id", taskId);
    targetStageCurrentCount = count ?? 0;
  }

  if (!skipPhaseRules && stageRow) {
    let normalizedAttachmentsCount: Array<{ id: string }> = [];
    try {
      const { data: attRows } = await db
        .from("workspace_task_attachments")
        .select("id")
        .eq("store_id", storeId)
        .eq("task_id", taskId);
      if (Array.isArray(attRows)) normalizedAttachmentsCount = attRows as Array<{ id: string }>;
    } catch {
      // Fallback via custom_fields.attachments
    }

    const check = evaluatePhaseTransition({
      task: {
        ...(fullTask as any),
        workspace_task_attachments: normalizedAttachmentsCount,
      },
      targetStage: {
        stage_key: (stageRow as any).stage_key,
        title: (stageRow as any).title,
        purpose: (stageRow as any).purpose,
        wip_limit: (stageRow as any).wip_limit,
        phase_rules: (stageRow as any).phase_rules,
      },
      targetStageCurrentCount,
    });

    if (!check.allowed) {
      throw new Error(check.violations.join(" "));
    }
  }

  const nextStatus =
    explicitStatus ||
    resolveCanonicalStatusForPhase(targetStageKey, (stageRow as any)?.purpose || null);
  const nowIso = new Date().toISOString();
  const completed_at = nextStatus === "done" ? nowIso : null;
  const cf = ((fullTask as any).custom_fields || {}) as Record<string, any>;
  const prevPhaseKey = (fullTask as any).kanban_column_id || (fullTask as any).status || "todo";

  const baseUpdate = {
    status: nextStatus,
    kanban_column_id: targetStageKey,
    completed_at,
    custom_fields: {
      ...cf,
      phase_entered_at: nowIso,
    },
    updated_at: nowIso,
  };

  let { data: updated, error } = await db
    .from("workspace_tasks")
    .update({
      ...baseUpdate,
      phase_entered_at: nowIso,
    })
    .eq("id", taskId)
    .eq("store_id", storeId)
    .select()
    .single();

  if (error && /column .* does not exist/i.test(error.message || "")) {
    const fb = await db
      .from("workspace_tasks")
      .update(baseUpdate)
      .eq("id", taskId)
      .eq("store_id", storeId)
      .select()
      .single();
    updated = fb.data;
    error = fb.error;
  }

  if (error) throw error;

  const targetTitle = (stageRow as any)?.title || targetStageKey;
  if (prevPhaseKey !== targetStageKey || (fullTask as any).status !== nextStatus) {
    await insertTaskTimelineEvent(db, {
      taskId,
      authorProfileId: actorId,
      eventType: "status_change",
      commentText:
        nextStatus === "done"
          ? `Tarefa concluída na fase "${targetTitle}".`
          : `Fase alterada de "${prevPhaseKey}" para "${targetTitle}".`,
      metadata: {
        from_stage: prevPhaseKey,
        to_stage: targetStageKey,
        status: nextStatus,
      },
    }).catch(() => null);
  }

  // Automações da Fase (Notificações, WhatsApp, Recorrência e CRM/Clientes)
  const automationsTriggered: string[] = [];
  const automations = (((stageRow as any)?.automations || {}) as {
    notify_assignees?: boolean;
    notify_whatsapp?: boolean;
    spawn_next_recurrence?: boolean;
    sync_crm_lead_status?: string | null;
  });

  const assigneeIds: string[] = Array.from(
    new Set(
      [
        ...(Array.isArray((fullTask as any).assignee_ids) ? (fullTask as any).assignee_ids : []),
        ...(Array.isArray(cf.assignee_ids) ? cf.assignee_ids : []),
        ...((fullTask as any).assigned_to_profile_id ? [(fullTask as any).assigned_to_profile_id] : []),
      ].filter(isUuid),
    ),
  );

  // 1. Notificação interna para responsáveis
  if (assigneeIds.length > 0 && (automations.notify_assignees === true || nextStatus === "done")) {
    await notifyProfileRecipients(db, {
      recipientIds: assigneeIds,
      actorId,
      title: `Tarefa movida para ${targetTitle}`,
      message: `${(fullTask as any).task_code || ""} ${(fullTask as any).title}`.trim(),
      linkUrl: `/workspace/tarefas`,
      authorName: actorName || null,
    });
    automationsTriggered.push("notified_assignees");
  }

  // 2. Notificação via WhatsApp Outbox (quando habilitado na fase)
  if (automations.notify_whatsapp === true && assigneeIds.length > 0) {
    try {
      const [{ data: waInstance }, { data: staffProfiles }] = await Promise.all([
        db
          .from("whatsapp_channel_instances")
          .select("id, provider")
          .eq("store_id", storeId)
          .eq("is_active", true)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        db.from("profiles").select("id, full_name, phone").in("id", assigneeIds),
      ]);

      if (waInstance?.id && Array.isArray(staffProfiles)) {
        let queuedAny = false;
        for (const prof of staffProfiles) {
          const digits = String((prof as any).phone || "").replace(/\D/g, "");
          if (digits.length < 10) continue;
          await db.from("whatsapp_outbox").upsert(
            {
              store_id: storeId,
              channel_instance_id: waInstance.id,
              provider: waInstance.provider || "evolution_api",
              idempotency_key: `task-phase:${taskId}:${targetStageKey}:${prof.id}:${nowIso.slice(0, 13)}`,
              recipient_phone: digits,
              message_type: "text",
              payload: {
                text: `Atualização de Tarefa (${(fullTask as any).task_code || "Waesy"}): "${(fullTask as any).title}" foi movida para *${targetTitle}*.`,
                task_id: taskId,
                stage_key: targetStageKey,
              },
              status: "pending",
            },
            { onConflict: "store_id,idempotency_key" },
          );
          queuedAny = true;
        }
        if (queuedAny) automationsTriggered.push("whatsapp_queued");
      }
    } catch {
      // Falha de fila externa nunca bloqueia o Pipe
    }
  }

  // 3. Próxima tarefa recorrente automática (idempotente)
  const recurrence = ((fullTask as any).recurrence || "none") as "none" | "daily" | "weekly" | "monthly" | "weekdays";
  if (
    nextStatus === "done" &&
    recurrence !== "none" &&
    automations.spawn_next_recurrence !== false &&
    !cf.spawned_next_task_id
  ) {
    try {
      const nextDueDate = computeNextRecurrenceDate((fullTask as any).due_date, recurrence);
      const nextCode = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;
      const { data: spawned } = await db
        .from("workspace_tasks")
        .insert({
          store_id: storeId,
          task_code: nextCode,
          created_by_profile_id: actorId,
          assigned_to_profile_id: (fullTask as any).assigned_to_profile_id || null,
          title: (fullTask as any).title,
          description: (fullTask as any).description || null,
          priority: (fullTask as any).priority || "medium",
          status: "todo",
          kanban_column_id: "todo",
          due_date: nextDueDate,
          context_type: (fullTask as any).context_type || "general",
          context_id: (fullTask as any).context_id || null,
          context_label: (fullTask as any).context_label || null,
          tags: Array.isArray((fullTask as any).tags) ? (fullTask as any).tags : [],
          is_my_day: Boolean((fullTask as any).is_my_day),
          estimated_minutes: (fullTask as any).estimated_minutes || 0,
          recurrence,
          custom_fields: {
            ...cf,
            spawned_from_task_id: taskId,
            spawned_next_task_id: null,
            phase_entered_at: nowIso,
          },
        })
        .select("id, task_code")
        .single();

      if (spawned?.id) {
        const prevChecklists = Array.isArray((fullTask as any).workspace_task_checklists)
          ? (fullTask as any).workspace_task_checklists
          : [];
        if (prevChecklists.length > 0) {
          await db.from("workspace_task_checklists").insert(
            prevChecklists.map((c: any, idx: number) => ({
              task_id: spawned.id,
              title: c.title,
              is_completed: false,
              sort_order: c.sort_order ?? idx,
            })),
          );
        }
        await db
          .from("workspace_tasks")
          .update({
            custom_fields: {
              ...cf,
              phase_entered_at: nowIso,
              spawned_next_task_id: spawned.id,
            },
          })
          .eq("id", taskId)
          .eq("store_id", storeId);

        await insertTaskTimelineEvent(db, {
          taskId,
          authorProfileId: actorId,
          eventType: "automation",
          commentText: `Automação: próxima tarefa recorrente ${spawned.task_code} criada automaticamente.`,
          metadata: { spawned_task_id: spawned.id },
        }).catch(() => null);
        automationsTriggered.push("next_recurrence_created");
      }
    } catch {
      // Não bloqueia conclusão
    }
  }

  // 4. Sincronização com Lead CRM vinculado (leads_crm)
  const linkedLeadId =
    (fullTask as any).crm_lead_id ||
    cf.crm_lead_id ||
    ((fullTask as any).context_type === "lead" && isUuid((fullTask as any).context_id)
      ? (fullTask as any).context_id
      : null);

  if (linkedLeadId && automations.sync_crm_lead_status) {
    try {
      await db
        .from("leads_crm")
        .update({
          status: automations.sync_crm_lead_status,
          pipeline_stage: automations.sync_crm_lead_status,
          updated_at: nowIso,
        })
        .eq("id", linkedLeadId)
        .eq("store_id", storeId);

      await insertTaskTimelineEvent(db, {
        taskId,
        authorProfileId: actorId,
        eventType: "automation",
        commentText: `Automação CRM: lead vinculado atualizado para "${automations.sync_crm_lead_status}".`,
        metadata: { crm_lead_id: linkedLeadId, lead_status: automations.sync_crm_lead_status },
      }).catch(() => null);
      automationsTriggered.push(`crm_lead_synced:${automations.sync_crm_lead_status}`);
    } catch {
      // Não bloqueia transição
    }
  }

  // 5. Sincronização com Cliente CRM vinculado (customers_crm)
  const linkedCustomerId =
    (fullTask as any).customer_id ||
    cf.customer_id ||
    ((fullTask as any).context_type === "customer" && isUuid((fullTask as any).context_id)
      ? (fullTask as any).context_id
      : null);

  if (linkedCustomerId && nextStatus === "done") {
    try {
      await db
        .from("customers_crm")
        .update({ updated_at: nowIso })
        .eq("id", linkedCustomerId)
        .eq("store_id", storeId);

      await insertTaskTimelineEvent(db, {
        taskId,
        authorProfileId: actorId,
        eventType: "automation",
        commentText: `Automação CRM: registro do cliente sincronizado após conclusão.`,
        metadata: { customer_id: linkedCustomerId },
      }).catch(() => null);
      automationsTriggered.push("customer_crm_synced");
    } catch {
      // Não bloqueia transição
    }
  }

  // 6. Vínculo Bidirecional Vivo: Tarefa Concluída -> Notifica Thread Interna do Ticket de Suporte
  const linkedTicketId =
    (isUuid(cf.linked_ticket_id) ? cf.linked_ticket_id : null) ||
    ((fullTask as any).context_type === "service" && isUuid((fullTask as any).context_id)
      ? (fullTask as any).context_id
      : null);

  if (linkedTicketId && nextStatus === "done") {
    try {
      const taskLabel = `${(fullTask as any).task_code || "TSK"} — ${(fullTask as any).title}`;
      const internalText = `Tarefa interna concluída no Pipe de Tarefas: "${taskLabel}" por ${actorName || "Equipe"}.`;

      const { data: opTicket } = await db
        .from("operator_support_tickets")
        .select("id, store_id, created_by_profile_id, assigned_to_profile_id, thread_id, customer_id")
        .eq("id", linkedTicketId)
        .eq("store_id", storeId)
        .maybeSingle();

      let linkedThreadId: string | null = isUuid(cf.thread_id) ? cf.thread_id : null;

      if (opTicket?.id) {
        if (!linkedThreadId && isUuid((opTicket as any).thread_id)) {
          linkedThreadId = (opTicket as any).thread_id;
        }
        const ins = await db.from("operator_support_messages").insert({
          ticket_id: opTicket.id,
          sender_profile_id: actorId,
          is_staff_reply: true,
          is_internal: true,
          author_name: actorName || "Pipe de Tarefas",
          message: internalText,
        });
        if (ins.error && /column .* does not exist/i.test(ins.error.message || "")) {
          await db.from("operator_support_messages").insert({
            ticket_id: opTicket.id,
            sender_profile_id: actorId,
            is_staff_reply: true,
            message: `[NOTA INTERNA] ${internalText}`,
          });
        }
        await db
          .from("operator_support_tickets")
          .update({ updated_at: nowIso })
          .eq("id", opTicket.id)
          .eq("store_id", storeId);

        const ticketWatchers = Array.from(
          new Set(
            [(opTicket as any).created_by_profile_id, (opTicket as any).assigned_to_profile_id].filter(isUuid),
          ),
        );
        if (ticketWatchers.length > 0) {
          await notifyProfileRecipients(db, {
            recipientIds: ticketWatchers,
            actorId,
            title: "Tarefa vinculada ao chamado concluída",
            message: internalText,
            linkUrl: `/workspace/suporte?ticketId=${opTicket.id}`,
            authorName: actorName || "Pipe de Tarefas",
          });
        }
        automationsTriggered.push("support_ticket_notified");
      } else {
        const { data: portalTicket } = await db
          .from("support_tickets")
          .select("id, store_id, assigned_employee_id")
          .eq("id", linkedTicketId)
          .eq("store_id", storeId)
          .maybeSingle();
        if (portalTicket?.id) {
          if (actorId) {
            await db.from("ticket_messages").insert({
              ticket_id: portalTicket.id,
              sender_id: actorId,
              content: internalText,
              is_internal_note: true,
              created_at: nowIso,
            });
          }
          await db
            .from("support_tickets")
            .update({ updated_at: nowIso })
            .eq("id", portalTicket.id)
            .eq("store_id", storeId);
          if (isUuid((portalTicket as any).assigned_employee_id)) {
            await notifyProfileRecipients(db, {
              recipientIds: [(portalTicket as any).assigned_employee_id],
              actorId,
              title: "Tarefa vinculada ao chamado concluída",
              message: internalText,
              linkUrl: `/workspace/suporte?ticketId=${portalTicket.id}`,
              authorName: actorName || "Pipe de Tarefas",
            });
          }
          automationsTriggered.push("support_ticket_notified");
        } else {
          const { data: storeTicket } = await db
            .from("store_support_tickets")
            .select("id, store_id, thread_id, resolution_notes")
            .eq("id", linkedTicketId)
            .eq("store_id", storeId)
            .maybeSingle();
          if (storeTicket?.id) {
            if (!linkedThreadId && isUuid((storeTicket as any).thread_id)) {
              linkedThreadId = (storeTicket as any).thread_id;
            }
            let parsedNotes: Record<string, any> = {};
            if (storeTicket.resolution_notes && String(storeTicket.resolution_notes).startsWith("{")) {
              try {
                parsedNotes = JSON.parse(String(storeTicket.resolution_notes));
              } catch {
                parsedNotes = { public_summary: String(storeTicket.resolution_notes) };
              }
            }
            const nextSteps = [
              ...(Array.isArray(parsedNotes.steps) ? parsedNotes.steps : []),
              { id: `done-${taskId}`, label: internalText, status: "done", created_at: nowIso },
            ];
            await db
              .from("store_support_tickets")
              .update({
                resolution_notes: JSON.stringify({ ...parsedNotes, steps: nextSteps }),
                updated_at: nowIso,
              })
              .eq("id", storeTicket.id)
              .eq("store_id", storeId);
            automationsTriggered.push("support_ticket_notified");
          }
        }
      }

      // Espelha atualização interna na conversa vinculada do Chat (quando existir thread_id)
      if (linkedThreadId) {
        await db
          .from("chat_messages")
          .insert({
            thread_id: linkedThreadId,
            sender_id: actorId,
            sender_profile_id: actorId,
            is_staff_reply: true,
            message_type: "system_whisper",
            message: `[Tarefa Concluída] ${internalText}`,
            payload: { is_internal: true, is_whisper: true, task_id: taskId, linked_ticket_id: linkedTicketId },
            created_at: nowIso,
          })
          .then(() => null, () => null);
        automationsTriggered.push("chat_thread_notified");
      }

      if (automationsTriggered.includes("support_ticket_notified")) {
        await insertTaskTimelineEvent(db, {
          taskId,
          authorProfileId: actorId,
          eventType: "automation",
          commentText: `Automação Suporte: nota interna enviada ao chamado vinculado.`,
          metadata: { linked_ticket_id: linkedTicketId },
        }).catch(() => null);
      }
    } catch {
      // Nunca bloqueia a conclusão da tarefa
    }
  }

  return {
    ...updated,
    automations_triggered: automationsTriggered,
  };
}

export const moveTaskToPhase = createServerFn({ method: "POST" })
 .validator(MoveTaskPhaseSchema)
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);
 const db = getServerClient();
 return executePhaseTransitionOnServer({
   db,
   storeId: data.store_id,
   taskId: data.task_id,
   targetStageKey: data.target_stage_key,
   actorId: identity.id,
   actorName: identity.name || identity.fullName || null,
 });
 });

export const updateTaskStatus = createServerFn({ method: "POST" })
 .validator(UpdateTaskStatusSchema)
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);
 const db = getServerClient();
 return executePhaseTransitionOnServer({
   db,
   storeId: data.store_id,
   taskId: data.task_id,
   targetStageKey: data.kanban_column_id || data.status,
   explicitStatus: data.status,
   skipPhaseRules: data.skip_phase_rules,
   actorId: identity.id,
   actorName: identity.name || identity.fullName || null,
 });
 });

export const toggleTaskMyDay = createServerFn({ method: "POST" })
 .validator(ToggleMyDaySchema)
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const { data: updated, error } = await db
 .from("workspace_tasks")
 .update({
 is_my_day: data.is_my_day,
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.task_id)
 .eq("store_id", data.store_id)
 .select()
 .single();

 if (error) throw error;
 return updated;
 });

export const updateWorkspaceTask = createServerFn({ method: "POST" })
 .validator(UpdateTaskInputSchema)
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const existing = await verifyTaskBelongsToStore(db, data.task_id, data.store_id);
 const prevCf = ((existing as any).custom_fields || {}) as Record<string, any>;
 const nowIso = new Date().toISOString();

 const nextCf: Record<string, any> = {
   ...prevCf,
   ...(data.custom_fields || {}),
 };
 if (data.expires_at !== undefined) {
   nextCf.expires_at = data.expires_at ? new Date(data.expires_at).toISOString() : null;
 }
 if (data.assignee_ids !== undefined) {
   nextCf.assignee_ids = data.assignee_ids;
 }
 if (data.crm_lead_id !== undefined) {
   nextCf.crm_lead_id = data.crm_lead_id;
 }
 if (data.customer_id !== undefined) {
   nextCf.customer_id = data.customer_id;
 }
 if (data.attachments !== undefined) {
   nextCf.attachments = data.attachments;
 }

 const basePayload: Record<string, any> = {
   updated_at: nowIso,
   custom_fields: nextCf,
 };

 if (data.title !== undefined) basePayload.title = data.title;
 if (data.description !== undefined) basePayload.description = data.description;
 if (data.priority !== undefined) basePayload.priority = data.priority;
 if (data.due_date !== undefined) {
   basePayload.due_date = data.due_date ? new Date(data.due_date).toISOString() : null;
 }
 if (data.assigned_to_profile_id !== undefined) {
   basePayload.assigned_to_profile_id = data.assigned_to_profile_id;
 } else if (data.assignee_ids !== undefined) {
   basePayload.assigned_to_profile_id = data.assignee_ids[0] || null;
 }
 if (data.context_type !== undefined) basePayload.context_type = data.context_type;
 if (data.context_id !== undefined) basePayload.context_id = data.context_id;
 if (data.context_label !== undefined) basePayload.context_label = data.context_label;
 if (data.tags !== undefined) basePayload.tags = data.tags;
 if (data.is_my_day !== undefined) basePayload.is_my_day = data.is_my_day;
 if (data.timer_seconds !== undefined) basePayload.timer_seconds = data.timer_seconds;
 if (data.estimated_minutes !== undefined) basePayload.estimated_minutes = data.estimated_minutes;
 if (data.recurrence !== undefined) basePayload.recurrence = data.recurrence;
 if (data.kanban_column_id !== undefined) basePayload.kanban_column_id = data.kanban_column_id;

 const extendedPayload: Record<string, any> = { ...basePayload };
 if (data.expires_at !== undefined) {
   extendedPayload.expires_at = data.expires_at ? new Date(data.expires_at).toISOString() : null;
 }
 if (data.assignee_ids !== undefined) {
   extendedPayload.assignee_ids = data.assignee_ids;
 }
 if (data.crm_lead_id !== undefined) {
   extendedPayload.crm_lead_id = data.crm_lead_id;
 }
 if (data.customer_id !== undefined) {
   extendedPayload.customer_id = data.customer_id;
 }

 let { data: updated, error } = await db
   .from("workspace_tasks")
   .update(extendedPayload)
   .eq("id", data.task_id)
   .eq("store_id", data.store_id)
   .select()
   .single();

 if (error && /column .* does not exist/i.test(error.message || "")) {
   const fb = await db
     .from("workspace_tasks")
     .update(basePayload)
     .eq("id", data.task_id)
     .eq("store_id", data.store_id)
     .select()
     .single();
   updated = fb.data;
   error = fb.error;
 }

 if (error) throw error;

 const attachmentsToSync: TaskAttachmentItem[] | null =
   data.attachments !== undefined
     ? data.attachments
     : data.custom_fields && Array.isArray(data.custom_fields.attachments)
       ? data.custom_fields.attachments
       : null;
 if (attachmentsToSync !== null) {
   await syncNormalizedTaskAttachments(db, {
     storeId: data.store_id,
     taskId: data.task_id,
     uploadedBy: identity.id,
     attachments: attachmentsToSync,
   });
 }

 if (data.due_date !== undefined || data.expires_at !== undefined) {
   const parts: string[] = [];
   if (data.due_date !== undefined) {
     parts.push(
       data.due_date
         ? `entrega definida para ${new Date(data.due_date).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
         : "prazo de entrega removido",
     );
   }
   if (data.expires_at !== undefined) {
     parts.push(
       data.expires_at
         ? `validade definida para ${new Date(data.expires_at).toLocaleDateString("pt-BR")}`
         : "validade removida",
     );
   }
   await insertTaskTimelineEvent(db, {
     taskId: data.task_id,
     authorProfileId: identity.id,
     eventType: "due_change",
     commentText: `Datas atualizadas: ${parts.join(" · ")}.`,
   }).catch(() => null);
 }

 if (data.assignee_ids !== undefined) {
   const prevIds = new Set<string>(Array.isArray(prevCf.assignee_ids) ? prevCf.assignee_ids : []);
   const newlyAdded = data.assignee_ids.filter((id) => !prevIds.has(id));
   if (newlyAdded.length > 0) {
     await notifyProfileRecipients(db, {
       recipientIds: newlyAdded,
       actorId: identity.id,
       title: "Você foi atribuído a uma tarefa",
       message: updated.title,
       linkUrl: `/workspace/tarefas`,
       authorName: identity.name || identity.fullName || null,
     });
     await insertTaskTimelineEvent(db, {
       taskId: data.task_id,
       authorProfileId: identity.id,
       eventType: "assignment",
       commentText: `Responsáveis da tarefa atualizados (${data.assignee_ids.length} atribuído(s)).`,
       metadata: { assignee_ids: data.assignee_ids },
     }).catch(() => null);
   }
 }

 return updated;
 });

export const processOverdueTaskAutomations = createServerFn({ method: "POST" })
 .validator(z.object({ store_id: z.string().uuid() }))
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);
 const db = getServerClient();
 const nowIso = new Date().toISOString();
 const todayKey = nowIso.slice(0, 10);

 const [tasksRes, stagesRes] = await Promise.all([
   (db as any)
     .from("workspace_tasks")
     .select("id, task_code, title, status, kanban_column_id, due_date, created_by_profile_id, assigned_to_profile_id, custom_fields")
     .eq("store_id", data.store_id)
     .neq("status", "done")
     .neq("status", "archived")
     .limit(200),
   db
     .from("kanban_stage_configs")
     .select("stage_key, automations")
     .eq("store_id", data.store_id)
     .eq("module", "tasks"),
 ]);

 const activeTasks = (tasksRes.data || []) as any[];
 const stageMap = new Map<string, any>();
 for (const st of (stagesRes.data || []) as any[]) {
   stageMap.set(st.stage_key, st);
 }

 const nowMs = Date.now();
 let notified = 0;
 let whatsappQueued = 0;

 let waInstance: { id: string; provider?: string } | null = null;
 const loadWaInstance = async () => {
   if (waInstance !== null) return waInstance;
   const { data: inst } = await db
     .from("whatsapp_channel_instances")
     .select("id, provider")
     .eq("store_id", data.store_id)
     .eq("is_active", true)
     .order("updated_at", { ascending: false })
     .limit(1)
     .maybeSingle();
   waInstance = (inst as any) || { id: "" };
   return waInstance;
 };

 for (const t of activeTasks) {
   const cf = (t.custom_fields || {}) as Record<string, any>;
   if (cf.overdue_notified_day === todayKey) continue;

   const dueMs = t.due_date ? new Date(t.due_date).getTime() : null;
   const expRaw = cf.expires_at || null;
   const expMs = expRaw ? new Date(expRaw).getTime() : null;
   const isDueExpired = dueMs !== null && Number.isFinite(dueMs) && dueMs < nowMs;
   const isValidityExpired = expMs !== null && Number.isFinite(expMs) && expMs < nowMs;

   if (!isDueExpired && !isValidityExpired) continue;

   const recipients = Array.from(
     new Set(
       [
         ...(Array.isArray(cf.assignee_ids) ? cf.assignee_ids : []),
         ...(t.assigned_to_profile_id ? [t.assigned_to_profile_id] : []),
         ...(t.created_by_profile_id ? [t.created_by_profile_id] : []),
       ].filter(isUuid),
     ),
   );

   const reasonLabel = isValidityExpired ? "validade expirada" : "prazo de entrega vencido";

   if (recipients.length > 0) {
     await notifyProfileRecipients(db, {
       recipientIds: recipients,
       actorId: null,
       title: `Alerta de prazo (${t.task_code || "Tarefa"})`,
       message: `"${t.title}" está com ${reasonLabel}.`,
       linkUrl: `/workspace/tarefas`,
       authorName: "Pipe Waesy",
     });
     notified += 1;
   }

   const stageCfg = stageMap.get(t.kanban_column_id || t.status || "todo");
   if (stageCfg?.automations?.notify_whatsapp === true && recipients.length > 0) {
     try {
       const inst = await loadWaInstance();
       if (inst?.id) {
         const { data: staffProfs } = await db
           .from("profiles")
           .select("id, phone")
           .in("id", recipients);
         for (const prof of (staffProfs || []) as any[]) {
           const digits = String(prof.phone || "").replace(/\D/g, "");
           if (digits.length < 10) continue;
           await db.from("whatsapp_outbox").upsert(
             {
               store_id: data.store_id,
               channel_instance_id: inst.id,
               provider: inst.provider || "evolution_api",
               idempotency_key: `task-overdue:${t.id}:${prof.id}:${todayKey}`,
               recipient_phone: digits,
               message_type: "text",
               payload: {
                 text: `Alerta de Prazo (${t.task_code || "Waesy"}): "${t.title}" está com ${reasonLabel}.`,
                 task_id: t.id,
               },
               status: "pending",
             },
             { onConflict: "store_id,idempotency_key" },
           );
           whatsappQueued += 1;
         }
       }
     } catch {
       // Não bloqueia varredura de vencimentos
     }
   }

   await db
     .from("workspace_tasks")
     .update({
       custom_fields: { ...cf, overdue_notified_day: todayKey },
       updated_at: nowIso,
     })
     .eq("id", t.id)
     .eq("store_id", data.store_id);

   await insertTaskTimelineEvent(db, {
     taskId: t.id,
     authorProfileId: identity.id,
     eventType: "automation",
     commentText: `Automação de prazo: alerta de ${reasonLabel} disparado aos responsáveis.`,
     metadata: { reason: reasonLabel, day: todayKey },
   }).catch(() => null);
 }

 return { checked: activeTasks.length, notified, whatsapp_queued: whatsappQueued };
 });

export const deleteWorkspaceTask = createServerFn({ method: "POST" })
 .validator(GetTaskDetailsSchema)
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const { error } = await db
 .from("workspace_tasks")
 .update({
   status: "archived",
   updated_at: new Date().toISOString(),
 })
 .eq("id", data.task_id)
 .eq("store_id", data.store_id);

 if (error) throw error;

 await insertTaskTimelineEvent(db, {
   taskId: data.task_id,
   authorProfileId: identity.id,
   eventType: "activity",
   commentText: "Tarefa arquivada.",
 }).catch(() => null);

 return { success: true };
 });

export const permanentlyDeleteWorkspaceTask = createServerFn({ method: "POST" })
 .validator(GetTaskDetailsSchema)
 .handler(async ({ data }) => {
   const identity = await getServerIdentity();
   assertStoreAccess(identity, MANAGER_ROLES, data.store_id);

   const db = getServerClient();
   await verifyTaskBelongsToStore(db, data.task_id, data.store_id);

   const { error } = await db
     .from("workspace_tasks")
     .delete()
     .eq("id", data.task_id)
     .eq("store_id", data.store_id);

   if (error) {
     throw new Error(`Não foi possível excluir a tarefa definitivamente: ${error.message}`);
   }

   return { success: true, deleted_id: data.task_id };
 });

export const restoreWorkspaceTask = createServerFn({ method: "POST" })
 .validator(
   z.object({
     store_id: z.string().uuid(),
     task_id: z.string().uuid(),
     previous_status: TaskStatusEnum.default("todo"),
   }),
 )
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);
 const db = getServerClient();
 const { data: restored, error } = await db
   .from("workspace_tasks")
   .update({
     status: data.previous_status === "archived" ? "todo" : data.previous_status,
     updated_at: new Date().toISOString(),
   })
   .eq("id", data.task_id)
   .eq("store_id", data.store_id)
   .select()
   .single();

 if (error) throw error;

 await insertTaskTimelineEvent(db, {
   taskId: data.task_id,
   authorProfileId: identity.id,
   eventType: "activity",
   commentText: "Tarefa restaurada do arquivo.",
 }).catch(() => null);

 return restored;
 });

export const duplicateWorkspaceTask = createServerFn({ method: "POST" })
 .validator(GetTaskDetailsSchema)
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);
 const db = getServerClient();

 const { data: src, error } = await db
   .from("workspace_tasks")
   .select("*, workspace_task_checklists ( title, sort_order )")
   .eq("id", data.task_id)
   .eq("store_id", data.store_id)
   .single();

 if (error || !src) throw new Error("Tarefa original não encontrada.");

 const { data: initialStageRow } = await db
   .from("kanban_stage_configs")
   .select("stage_key, purpose")
   .eq("store_id", data.store_id)
   .eq("module", "tasks")
   .neq("is_visible", false)
   .order("sort_order", { ascending: true })
   .limit(1)
   .maybeSingle();

 const initialStageKey = (initialStageRow as any)?.stage_key || "todo";
 const initialStatus = resolveCanonicalStatusForPhase(
   initialStageKey,
   (initialStageRow as any)?.purpose || "inbox",
 );

 const taskCode = `TSK-${Math.floor(1000 + Math.random() * 9000)}`;
 const srcAny = src as any;
 const srcCf = (srcAny.custom_fields || {}) as Record<string, any>;
 const nowIso = new Date().toISOString();

 const baseClonePayload: Record<string, any> = {
   store_id: data.store_id,
   task_code: taskCode,
   created_by_profile_id: identity.id,
   assigned_to_profile_id: srcAny.assigned_to_profile_id || null,
   title: `${srcAny.title} (Cópia)`.slice(0, 200),
   description: srcAny.description || null,
   priority: srcAny.priority || "medium",
   status: initialStatus,
   kanban_column_id: initialStageKey,
   due_date: srcAny.due_date || null,
   context_type: srcAny.context_type || "general",
   context_id: srcAny.context_id || null,
   context_label: srcAny.context_label || null,
   tags: Array.isArray(srcAny.tags) ? srcAny.tags : [],
   is_my_day: false,
   estimated_minutes: srcAny.estimated_minutes || 0,
   recurrence: srcAny.recurrence || "none",
   custom_fields: {
     ...srcCf,
     phase_entered_at: nowIso,
   },
 };

 const extendedClonePayload: Record<string, any> = {
   ...baseClonePayload,
   assignee_ids: Array.isArray(srcAny.assignee_ids) ? srcAny.assignee_ids : undefined,
   crm_lead_id: srcAny.crm_lead_id || null,
   customer_id: srcAny.customer_id || null,
   expires_at: srcAny.expires_at || srcCf.expires_at || null,
   phase_entered_at: nowIso,
 };

 let { data: clone, error: insErr } = await db
   .from("workspace_tasks")
   .insert(extendedClonePayload)
   .select()
   .single();

 if (insErr && /column .* does not exist/i.test(insErr.message || "")) {
   const fb = await db
     .from("workspace_tasks")
     .insert(baseClonePayload)
     .select()
     .single();
   clone = fb.data;
   insErr = fb.error;
 }

 if (insErr || !clone) throw insErr || new Error("Erro ao duplicar tarefa.");

 const checklists = Array.isArray(srcAny.workspace_task_checklists)
   ? srcAny.workspace_task_checklists
   : [];
 if (checklists.length > 0) {
   await db.from("workspace_task_checklists").insert(
     checklists.map((c: any, idx: number) => ({
       task_id: clone.id,
       title: c.title,
       is_completed: false,
       sort_order: c.sort_order ?? idx,
     })),
   );
 }

 await insertTaskTimelineEvent(db, {
   taskId: clone.id,
   authorProfileId: identity.id,
   eventType: "activity",
   commentText: `Tarefa duplicada a partir de ${srcAny.task_code ? `#${srcAny.task_code}` : srcAny.title}.`,
 }).catch(() => null);

 return clone;
 });

export const bulkUpdateWorkspaceTasks = createServerFn({ method: "POST" })
 .validator(BulkUpdateTasksSchema)
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);
 const db = getServerClient();
 const nowIso = new Date().toISOString();

 const { data: matchedTasks, error: fetchErr } = await db
   .from("workspace_tasks")
   .select("id, status, custom_fields")
   .eq("store_id", data.store_id)
   .in("id", data.task_ids);

 if (fetchErr) throw fetchErr;
 const validIds = (matchedTasks || []).map((t: any) => t.id as string);
 if (validIds.length === 0) {
   return { updated_count: 0, action: data.action };
 }

 const updatePayload: Record<string, any> = { updated_at: nowIso };
 let timelineNote = "";

 if (data.action === "move_phase") {
   const targetKey = data.target_stage_key || "todo";
   const { data: stageRow } = await db
     .from("kanban_stage_configs")
     .select("title, purpose")
     .eq("store_id", data.store_id)
     .eq("module", "tasks")
     .eq("stage_key", targetKey)
     .maybeSingle();

   const resolvedStatus = resolveCanonicalStatusForPhase(
     targetKey,
     (stageRow as any)?.purpose || null,
   );
   updatePayload.kanban_column_id = targetKey;
   updatePayload.status = resolvedStatus;
   updatePayload.phase_entered_at = nowIso;
   updatePayload.completed_at = resolvedStatus === "done" ? nowIso : null;
   timelineNote = `Ação em lote: movida para ${(stageRow as any)?.title || targetKey}.`;
 } else if (data.action === "set_priority") {
   updatePayload.priority = data.priority || "medium";
   timelineNote = `Ação em lote: prioridade alterada para ${updatePayload.priority}.`;
 } else if (data.action === "toggle_my_day") {
   updatePayload.is_my_day = Boolean(data.is_my_day);
   timelineNote = updatePayload.is_my_day
     ? "Ação em lote: adicionada ao Meu Dia."
     : "Ação em lote: removida do Meu Dia.";
 } else if (data.action === "assign") {
   updatePayload.assigned_to_profile_id = data.assignee_id || null;
   updatePayload.assignee_ids = data.assignee_id ? [data.assignee_id] : [];
   timelineNote = data.assignee_id
     ? "Ação em lote: responsável atribuído."
     : "Ação em lote: responsável removido.";
 } else if (data.action === "archive") {
   updatePayload.status = "archived";
   timelineNote = "Ação em lote: tarefa arquivada.";
 } else if (data.action === "restore") {
   updatePayload.status = "todo";
   timelineNote = "Ação em lote: tarefa restaurada do arquivo.";
 }

 let { error: updErr } = await db
   .from("workspace_tasks")
   .update(updatePayload)
   .eq("store_id", data.store_id)
   .in("id", validIds);

 if (updErr && /column .* does not exist/i.test(updErr.message || "")) {
   const { phase_entered_at: _pe, assignee_ids: _ai, ...fallbackPayload } = updatePayload;
   const fb = await db
     .from("workspace_tasks")
     .update(fallbackPayload)
     .eq("store_id", data.store_id)
     .in("id", validIds);
   updErr = fb.error;
 }

 if (updErr) throw updErr;

 if (timelineNote) {
   await Promise.allSettled(
     validIds.map((taskId) =>
       insertTaskTimelineEvent(db, {
         taskId,
         authorProfileId: identity.id,
         eventType: "activity",
         commentText: timelineNote,
       }),
     ),
   );
 }

 return { updated_count: validIds.length, action: data.action };
 });

export const toggleChecklistItem = createServerFn({ method: "POST" })
 .validator(ChecklistActionSchema)
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 if (!data.checklist_id || data.is_completed === undefined) {
   throw new Error("Parâmetros inválidos para checklist");
 }

 const db = getServerClient();
 await verifyTaskBelongsToStore(db, data.task_id, data.store_id);

 const { data: updated, error } = await db
 .from("workspace_task_checklists")
 .update({ is_completed: data.is_completed })
 .eq("id", data.checklist_id)
 .eq("task_id", data.task_id)
 .select()
 .single();

 if (error) throw error;
 return updated;
 });

export const addChecklistItem = createServerFn({ method: "POST" })
 .validator(ChecklistActionSchema)
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 if (!data.title) {
   throw new Error("Título do checklist é obrigatório");
 }

 const db = getServerClient();
 await verifyTaskBelongsToStore(db, data.task_id, data.store_id);

 const { count } = await db
   .from("workspace_task_checklists")
   .select("id", { count: "exact", head: true })
   .eq("task_id", data.task_id);

 const { data: created, error } = await db
 .from("workspace_task_checklists")
 .insert({
 task_id: data.task_id,
 title: data.title.trim(),
 sort_order: count ?? 0,
 })
 .select()
 .single();

 if (error) throw error;
 return created;
 });

export const deleteChecklistItem = createServerFn({ method: "POST" })
 .validator(
   z.object({
     store_id: z.string().uuid(),
     task_id: z.string().uuid(),
     checklist_id: z.string().uuid(),
   }),
 )
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);
 const db = getServerClient();
 await verifyTaskBelongsToStore(db, data.task_id, data.store_id);

 const { error } = await db
   .from("workspace_task_checklists")
   .delete()
   .eq("id", data.checklist_id)
   .eq("task_id", data.task_id);

 if (error) throw error;
 return { success: true };
 });

export const reorderChecklistItems = createServerFn({ method: "POST" })
 .validator(ReorderChecklistSchema)
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);
 const db = getServerClient();
 await verifyTaskBelongsToStore(db, data.task_id, data.store_id);

 await Promise.all(
   data.ordered_ids.map((id, idx) =>
     db
       .from("workspace_task_checklists")
       .update({ sort_order: idx })
       .eq("id", id)
       .eq("task_id", data.task_id),
   ),
 );

 return { success: true };
 });

export const addTaskComment = createServerFn({ method: "POST" })
 .validator(AddCommentSchema)
 .handler(async ({ data }) => {
 const identity = await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const task = await verifyTaskBelongsToStore(db, data.task_id, data.store_id);

 const { data: created, error } = await insertTaskTimelineEvent(db, {
   taskId: data.task_id,
   authorProfileId: identity.id,
   eventType: "comment",
   commentText: data.comment_text.trim(),
   mentions: data.mentions || [],
   attachments: data.attachments || [],
   links: data.links || [],
 });

 if (error) throw error;

 const { data: authorProf } = identity.id
   ? await db.from("profiles").select("full_name, avatar_url").eq("id", identity.id).maybeSingle()
   : { data: null };

 const authorName = authorProf?.full_name || identity.name || identity.fullName || "Operador";

 if (data.mentions && data.mentions.length > 0) {
   await notifyProfileRecipients(db, {
     recipientIds: data.mentions,
     actorId: identity.id,
     title: `${authorName} mencionou você em uma tarefa`,
     message: `${(task as any).title}: "${data.comment_text.trim().slice(0, 120)}"`,
     linkUrl: `/workspace/tarefas`,
     authorName,
   });
 }

 return {
   ...created,
   author_name: authorName,
   author_avatar_url: authorProf?.avatar_url || null,
 };
 });

export const listTaskWorkspaceResources = createServerFn({ method: "GET" })
 .validator(z.object({ store_id: z.string().uuid() }))
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);
 const db = getServerClient();

 const [membersRes, leadsRes, customersRes, contractsRes, briefingsRes, proposalsRes] =
   await Promise.all([
     db
       .from("workspace_members")
       .select("profile_id, role")
       .eq("store_id", data.store_id)
       .neq("role", "customer")
       .limit(100),
     db
       .from("leads_crm")
       .select("id, full_name, status, destination")
       .eq("store_id", data.store_id)
       .order("updated_at", { ascending: false })
       .limit(60),
     db
       .from("customers_crm")
       .select("id, full_name, name, phone")
       .eq("store_id", data.store_id)
       .order("updated_at", { ascending: false })
       .limit(60),
     db
       .from("contracts")
       .select("id, title, verification_code, status")
       .eq("store_id", data.store_id)
       .order("updated_at", { ascending: false })
       .limit(40),
     db
       .from("briefings")
       .select("id, title, updated_at")
       .eq("store_id", data.store_id)
       .order("updated_at", { ascending: false })
       .limit(30),
     db
       .from("travel_proposals")
       .select("id, title, destination_city, status, public_token")
       .eq("store_id", data.store_id)
       .order("updated_at", { ascending: false })
       .limit(40),
   ]);

 const memberRows = (membersRes.data || []) as Array<{ profile_id: string; role: string }>;
 const memberIds = Array.from(new Set(memberRows.map((m) => m.profile_id).filter(isUuid)));
 const staffProfileMap = new Map<string, { full_name?: string; avatar_url?: string; phone?: string }>();
 if (memberIds.length > 0) {
   const { data: profs } = await db
     .from("profiles")
     .select("id, full_name, avatar_url, phone")
     .in("id", memberIds);
   for (const p of profs || []) {
     staffProfileMap.set(p.id, p as any);
   }
 }

 const staff: WorkspaceStaffMember[] = memberRows
   .filter((m) => isUuid(m.profile_id))
   .map((m) => {
     const prof = staffProfileMap.get(m.profile_id);
     return {
       id: m.profile_id,
       full_name: prof?.full_name || "Colaborador",
       avatar_url: prof?.avatar_url || null,
       role: m.role,
       phone: prof?.phone || null,
     };
   });

 const documents: TaskLinkedDocument[] = [
   ...((contractsRes.data || []) as any[]).map((c) => ({
     id: c.id,
     kind: "contract" as const,
     title: c.title || "Contrato SignFlow",
     code: c.verification_code || null,
     status: c.status || null,
     href: `/workspace/contratos/${c.id}/editor`,
   })),
   ...((briefingsRes.data || []) as any[]).map((b) => ({
     id: b.id,
     kind: "briefing" as const,
     title: b.title || "Briefing Estratégico",
     code: "BRIEFING",
     status: "ativo",
     href: `/workspace/marketing/brand-kit`,
   })),
   ...((proposalsRes.data || []) as any[]).map((p) => ({
     id: p.id,
     kind: "travel_proposal" as const,
     title: p.title || p.destination_city || "Proposta de Viagem",
     code: p.public_token ? String(p.public_token).slice(0, 8).toUpperCase() : "PROP",
     status: p.status || null,
     href: `/workspace/turismo/propostas/${p.id}`,
   })),
 ];

 return {
   staff,
   leads: ((leadsRes.data || []) as any[]).map((l) => ({
     id: l.id,
     full_name: l.full_name || "Lead sem nome",
     status: l.status || null,
     destination: l.destination || null,
   })),
   customers: ((customersRes.data || []) as any[]).map((c) => ({
     id: c.id,
     full_name: c.full_name || c.name || "Cliente",
     phone: c.phone || null,
   })),
    documents,
  };
 });

export const SearchTaskLinkableEntitiesSchema = z.object({
  store_id: z.string().uuid(),
  kind: z.enum(["lead", "customer"]),
  query: z.string().max(120).optional().default(""),
  limit: z.number().int().min(1).max(30).optional().default(20),
});

export const searchTaskLinkableEntities = createServerFn({ method: "GET" })
  .validator(SearchTaskLinkableEntitiesSchema)
  .handler(async ({ data }) => {
    await requireTaskStoreAccess(data.store_id);
    const db = getServerClient();
    const rawQuery = (data.query || "").trim();
    const safeQuery = rawQuery.replace(/[,()\\*%]/g, " ").replace(/\s+/g, " ").trim();
    const maxItems = data.limit ?? 20;

    if (data.kind === "lead") {
      let req = db
        .from("leads_crm")
        .select("id, full_name, status, destination")
        .eq("store_id", data.store_id);

      if (safeQuery.length > 0) {
        req = req.or(`full_name.ilike.%${safeQuery}%,destination.ilike.%${safeQuery}%`);
      }

      const { data: rows, error } = await req
        .order("updated_at", { ascending: false })
        .limit(maxItems);

      if (error) throw error;
      return ((rows || []) as any[]).map((l) => ({
        value: String(l.id),
        label: String(l.full_name || "Lead sem nome"),
        sublabel: l.destination ? String(l.destination) : undefined,
      }));
    }

    let req = db
      .from("customers_crm")
      .select("id, full_name, name, phone")
      .eq("store_id", data.store_id);

    if (safeQuery.length > 0) {
      req = req.or(
        `full_name.ilike.%${safeQuery}%,name.ilike.%${safeQuery}%,phone.ilike.%${safeQuery}%`,
      );
    }

    const { data: rows, error } = await req
      .order("updated_at", { ascending: false })
      .limit(maxItems);

    if (error) throw error;
    return ((rows || []) as any[]).map((c) => ({
      value: String(c.id),
      label: String(c.full_name || c.name || "Cliente"),
      sublabel: c.phone ? String(c.phone) : undefined,
    }));
  });

export const getDailyTaskDigest = createServerFn({ method: "GET" })
 .validator(z.object({ store_id: z.string().uuid() }))
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const now = new Date();
 const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

 const { data: tasks, error } = await db
 .from("workspace_tasks")
 .select("id, status, priority, due_date, is_my_day, completed_at")
 .eq("store_id", data.store_id)
 .neq("status", "archived");

 if (error) throw error;

 const all = tasks || [];
 const myDayCount = all.filter((t) => t.is_my_day && t.status !== "done").length;
 const pendingCount = all.filter((t) => t.status !== "done").length;
 const completedTodayCount = all.filter(
 (t) => t.status === "done" && t.completed_at && t.completed_at >= startOfToday,
 ).length;
 const urgentCount = all.filter(
 (t) => (t.priority === "urgent" || t.priority === "high") && t.status !== "done",
 ).length;
 const overdueCount = all.filter(
 (t) => t.status !== "done" && t.due_date && t.due_date < startOfToday,
 ).length;

 return {
 myDayCount,
 pendingCount,
 completedTodayCount,
 urgentCount,
 overdueCount,
 totalCount: all.length,
 };
 });

// ---------------------------------------------------------------------------
// Timer Control Functions
// ---------------------------------------------------------------------------

export const startTaskTimer = createServerFn({ method: "POST" })
 .validator(z.object({ store_id: z.string().uuid(), task_id: z.string().uuid() }))
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const { data: updated, error } = await db
 .from("workspace_tasks")
 .update({
 is_timer_running: true,
 timer_started_at: new Date().toISOString(),
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.task_id)
 .eq("store_id", data.store_id)
 .select()
 .single();

 if (error) throw error;
 return updated;
 });

export const stopTaskTimer = createServerFn({ method: "POST" })
 .validator(z.object({ store_id: z.string().uuid(), task_id: z.string().uuid() }))
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const { data: current, error: fErr } = await db
 .from("workspace_tasks")
 .select("timer_seconds, timer_started_at, is_timer_running")
 .eq("id", data.task_id)
 .eq("store_id", data.store_id)
 .single();

 if (fErr || !current) throw new Error("Tarefa não encontrada.");

 let additionalSeconds = 0;
 if (current.is_timer_running && current.timer_started_at) {
 const diffMs = Date.now() - new Date(current.timer_started_at).getTime();
 additionalSeconds = Math.max(0, Math.floor(diffMs / 1000));
 }

 const totalSeconds = (current.timer_seconds || 0) + additionalSeconds;

 const { data: updated, error } = await db
 .from("workspace_tasks")
 .update({
 timer_seconds: totalSeconds,
 is_timer_running: false,
 timer_started_at: null,
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.task_id)
 .eq("store_id", data.store_id)
 .select()
 .single();

 if (error) throw error;
 return updated;
 });

export const resetTaskTimer = createServerFn({ method: "POST" })
 .validator(z.object({ store_id: z.string().uuid(), task_id: z.string().uuid() }))
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const { data: updated, error } = await db
 .from("workspace_tasks")
 .update({
 timer_seconds: 0,
 is_timer_running: false,
 timer_started_at: null,
 updated_at: new Date().toISOString(),
 })
 .eq("id", data.task_id)
 .eq("store_id", data.store_id)
 .select()
 .single();

 if (error) throw error;
 return updated;
 });

// ---------------------------------------------------------------------------
// Kanban Column Management
// ---------------------------------------------------------------------------

export const listTaskColumns = createServerFn({ method: "GET" })
 .validator(z.object({ store_id: z.string().uuid() }))
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 const { data: columns, error } = await db
 .from("workspace_task_columns")
 .select("*")
 .eq("store_id", data.store_id)
 .order("sort_order", { ascending: true });

 if (error) throw error;

 if (!columns || columns.length === 0) {
 return [
 { id: "col-todo", store_id: data.store_id, column_key: "todo", name: "A Fazer", color: TOKEN_HEX.neutral500, sort_order: 0, limit_wip: 0, is_done_column: false },
 { id: "col-in_progress", store_id: data.store_id, column_key: "in_progress", name: "Em Andamento", color: TOKEN_HEX.blue500, sort_order: 1, limit_wip: 0, is_done_column: false },
 { id: "col-review", store_id: data.store_id, column_key: "review", name: "Revisão / Bloqueado", color: TOKEN_HEX.amber500, sort_order: 2, limit_wip: 0, is_done_column: false },
 { id: "col-done", store_id: data.store_id, column_key: "done", name: "Concluído", color: TOKEN_HEX.green500, sort_order: 3, limit_wip: 0, is_done_column: true },
 ];
 }
 return columns;
 });

export const saveTaskColumns = createServerFn({ method: "POST" })
 .validator(
 z.object({
 store_id: z.string().uuid(),
 columns: z.array(
 z.object({
 name: z.string().min(1),
 column_key: z.string().min(1),
 color: z.string().default(TOKEN_HEX.blue600),
 sort_order: z.number().default(0),
 limit_wip: z.number().default(0),
 is_done_column: z.boolean().default(false),
 })
 ),
 })
 )
 .handler(async ({ data }) => {
 await requireTaskStoreAccess(data.store_id);

 const db = getServerClient();
 for (const col of data.columns) {
 await db.from("workspace_task_columns").upsert(
 {
 store_id: data.store_id,
 name: col.name,
 column_key: col.column_key,
 color: col.color,
 sort_order: col.sort_order,
 limit_wip: col.limit_wip,
 is_done_column: col.is_done_column,
 updated_at: new Date().toISOString(),
 },
 { onConflict: "store_id, column_key" }
 );
 }
 return { success: true };
 });
