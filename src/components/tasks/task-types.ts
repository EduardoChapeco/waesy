import type {
  TaskAttachmentItem,
  TaskLinkItem,
  TaskLinkedDocument,
  TaskPhaseAutomations,
  TaskPhaseRules,
  TaskQuickDocument,
  WorkspaceStaffMember,
} from "@/lib/tasks/pipe-engine";

export type {
  TaskAttachmentItem,
  TaskLinkItem,
  TaskLinkedDocument,
  TaskPhaseAutomations,
  TaskPhaseRules,
  TaskQuickDocument,
  WorkspaceStaffMember,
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
  is_completed: boolean;
  sort_order?: number;
  created_at?: string;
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
  title: string;
  description?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  due_date?: string | null;
  expires_at?: string | null;
  phase_entered_at?: string | null;
  completed_at?: string | null;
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
  customer: "Cliente / Passageiro",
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
