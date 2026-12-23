import type {
  TaskAttachmentItem,
  TaskLinkItem,
  TaskLinkedDocument,
  TaskPhaseAutomations,
  TaskPhaseRules,
  TaskQuickDocument,
  WorkspaceStaffMember,
} from "@/lib/tasks/pipe-engine";
import type {
  CardColorToken,
  TaskCardCover,
  TaskLocationData,
  WorkspaceTaskLabel,
} from "@/lib/tasks/card-appearance";

export type {
  CardColorToken,
  TaskAttachmentItem,
  TaskCardCover,
  TaskLinkItem,
  TaskLinkedDocument,
  TaskLocationData,
  TaskPhaseAutomations,
  TaskPhaseRules,
  TaskQuickDocument,
  WorkspaceStaffMember,
  WorkspaceTaskLabel,
};

export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskStatus = "todo" | "in_progress" | "review" | "done" | "archived";
export type TaskContextType =
  | "general"
  | "order"
  | "lead"
  | "group_tour"
  | "table"
  | "customer"
  | "inventory"
  | "lawsuit"
  | "contract"
  | "service"
  | "vehicle"
  | "real_estate";

export interface TaskChecklistItem {
  id: string;
  task_id?: string;
  title: string;
  group_name?: string | null;
  is_completed: boolean;
  sort_order?: number;
  created_at?: string;
}

export type WorkspaceProjectType =
  | "internal"
  | "kanban"
  | "scrum"
  | "tickets"
  | "campaign"
  | "client_delivery";

export type WorkspaceProjectVisibility = "store" | "private";

export interface WorkspaceProject {
  id: string;
  store_id: string;
  name: string;
  description?: string | null;
  color_token: CardColorToken;
  icon?: string | null;
  status: "active" | "paused" | "completed" | "archived";
  project_type?: WorkspaceProjectType;
  visibility?: WorkspaceProjectVisibility;
  budget_cents?: number;
  chat_channel_id?: string | null;
  cover_image_url?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  owner_profile_id?: string | null;
  owner_name?: string | null;
  member_ids: string[];
  customer_id?: string | null;
  crm_lead_id?: string | null;
  linked_travel_project_id?: string | null;
  linked_copilot_project_id?: string | null;
  linked_studio_project_id?: string | null;
  sort_order?: number;
  created_at: string;
  updated_at: string;
  // Agregados server-side (estritamente tarefas vinculadas a este projeto)
  total_tasks?: number;
  open_tasks?: number;
  done_tasks?: number;
  overdue_tasks?: number;
  progress_pct?: number;
  members_count?: number;
  budget_spent_cents?: number;
}

export const PROJECT_TYPE_LABELS: Record<WorkspaceProjectType, string> = {
  internal: "Interno",
  kanban: "Kanban",
  scrum: "Scrum / Sprints",
  tickets: "Chamados",
  campaign: "Campanha",
  client_delivery: "Entrega a Cliente",
};

export const PROJECT_VISIBILITY_LABELS: Record<WorkspaceProjectVisibility, string> = {
  store: "Toda a equipe",
  private: "Privado",
};

export const PROJECT_STATUS_LABELS: Record<WorkspaceProject["status"], string> = {
  active: "Ativo",
  paused: "Pausado",
  completed: "Concluído",
  archived: "Arquivado",
};

export interface TaskApprovalRecord {
  id: string;
  author_profile_id?: string | null;
  author_name: string;
  action: "approved" | "requested_changes" | "rejected" | "submitted";
  notes?: string | null;
  timestamp: string;
}

export interface TaskActiveEditor {
  id: string;
  name: string;
  avatarUrl?: string | null;
}

export interface TaskInboxItem {
  id: string;
  kind: "email" | "form" | "draft";
  sourceId: string;
  title: string;
  subtitle?: string | null;
  snippet?: string | null;
  senderName?: string | null;
  senderEmail?: string | null;
  urgency?: "low" | "normal" | "high" | "critical";
  category?: string | null;
  traceHash?: string | null;
  customerId?: string | null;
  createdAt: string;
  tags?: string[];
  alreadyConvertedTaskId?: string | null;
}

export interface TaskCommentItem {
  id: string;
  task_id?: string;
  author_profile_id?: string | null;
  author_name?: string | null;
  author_avatar_url?: string | null;
  comment_text: string;
  event_type?: "comment" | "activity" | "status_change" | "assignment" | "due_change" | "automation" | string;
  mentions?: string[];
  attachments?: TaskAttachmentItem[];
  links?: TaskLinkItem[];
  metadata?: Record<string, any>;
  created_at: string;
}

export interface WorkspaceTask {
  id: string;
  store_id: string;
  task_code?: string;
  created_by_profile_id?: string | null;
  assigned_to_profile_id?: string | null;
  assigned_to_name?: string | null;
  assignee_ids?: string[];
  assignees?: WorkspaceStaffMember[];
  active_editor?: TaskActiveEditor | null;
  approvals?: TaskApprovalRecord[];
  title: string;
  description?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  start_date?: string | null;
  due_date?: string | null;
  expires_at?: string | null;
  phase_entered_at?: string | null;
  completed_at?: string | null;
  project_id?: string | null;
  watcher_ids?: string[];
  label_ids?: string[];
  card_cover?: TaskCardCover | null;
  location?: TaskLocationData | null;
  is_template?: boolean;
  inbox_status?: "inbox" | "board" | "dismissed";
  source_channel?: string | null;
  source_email_thread_id?: string | null;
  source_form_submission_id?: string | null;
  crm_lead_id?: string | null;
  customer_id?: string | null;
  context_type: TaskContextType;
  context_id?: string | null;
  context_label?: string | null;
  tags: string[];
  is_my_day: boolean;
  sort_order?: number;
  timer_seconds?: number;
  timer_started_at?: string | null;
  is_timer_running?: boolean;
  estimated_minutes?: number;
  recurrence?: "none" | "daily" | "weekly" | "monthly" | "weekdays";
  custom_fields?: Record<string, any>;
  kanban_column_id?: string;
  created_at: string;
  updated_at: string;
  workspace_task_checklists?: TaskChecklistItem[];
  workspace_task_comments?: Array<{ id: string; event_type?: string | null }>;
  workspace_task_attachments?: TaskAttachmentItem[];
}

export interface TaskWorkspaceResources {
  staff: WorkspaceStaffMember[];
  leads: Array<{ id: string; full_name: string; status?: string | null; destination?: string | null }>;
  customers: Array<{ id: string; full_name: string; phone?: string | null }>;
  documents: TaskLinkedDocument[];
  projects?: WorkspaceProject[];
  labels?: WorkspaceTaskLabel[];
}

export interface WorkspaceTaskColumn {
  id: string;
  store_id: string;
  name: string;
  column_key: string;
  color: string;
  sort_order: number;
  limit_wip: number;
  is_done_column: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface DailyTaskDigest {
  myDayCount: number;
  pendingCount: number;
  completedTodayCount: number;
  urgentCount: number;
  overdueCount: number;
  totalCount: number;
}

// Mapa de labels humanas para context_type
export const CONTEXT_TYPE_LABELS: Record<TaskContextType, string> = {
  general: "Geral / Operação",
  order: "Pedido / Venda",
  lead: "Lead / Oportunidade",
  group_tour: "Pacote de Viagem",
  table: "Mesa / Comanda",
  customer: "Cliente",
  inventory: "Estoque / Fornecedor",
  lawsuit: "Processo / Jurídico",
  contract: "Contrato / SignFlow",
  service: "Prestação de Serviço",
  vehicle: "Veículo / Oficina",
  real_estate: "Imóvel / Locação",
};

// Mapa de labels para prioridade
export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  urgent: "Urgente",
  high: "Alta",
  medium: "Normal",
  low: "Baixa",
};

// Mapa de labels para status
export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "A Fazer",
  in_progress: "Em Andamento",
  review: "Em Revisão",
  done: "Concluída",
  archived: "Arquivada",
};
