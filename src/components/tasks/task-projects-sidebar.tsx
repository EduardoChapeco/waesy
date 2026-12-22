import React, { useState } from "react";
import {
  Check,
  FolderKanban,
  ImagePlus,
  Inbox,
  LayoutGrid,
  Layers,
  Loader2,
  PanelLeftClose,
  Plus,
  Sun,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  CARD_COLOR_PRESETS,
  SELECTABLE_CARD_COLORS,
  type CardColorToken,
} from "@/lib/tasks/card-appearance";
import {
  createWorkspaceProject,
  deleteWorkspaceProject,
  listProjectBridgeOptions,
  updateWorkspaceProject,
} from "@/services/task-projects-and-inbox.functions";
import { uploadStoreMedia } from "@/services/storage.functions";
import type {
  WorkspaceProject,
  WorkspaceStaffMember,
  WorkspaceTask,
} from "./task-types";

interface TaskProjectsSidebarProps {
  storeId: string;
  projects: WorkspaceProject[];
  tasks: WorkspaceTask[];
  staff: WorkspaceStaffMember[];
  selectedProjectId: string | null;
  inboxCount: number;
  inboxOpen: boolean;
  onSelectProject: (projectId: string | null) => void;
  onOpenProjectsHome?: () => void;
  projectsHomeOpen?: boolean;
  onSelectMyDay: () => void;
  onToggleInbox: () => void;
  onProjectsChanged: (next: WorkspaceProject[]) => void;
  onCollapse?: () => void;
  editingProject?: WorkspaceProject | null;
  onClearEditingProject?: () => void;
}

export function TaskProjectsSidebar({
  storeId,
  projects,
  tasks,
  staff,
  selectedProjectId,
  inboxCount,
  inboxOpen,
  onSelectProject,
  onOpenProjectsHome,
  projectsHomeOpen = false,
  onSelectMyDay,
  onToggleInbox,
  onProjectsChanged,
  onCollapse,
  editingProject = null,
  onClearEditingProject,
}: TaskProjectsSidebarProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [colorToken, setColorToken] = useState<CardColorToken>("primary");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [status, setStatus] = useState<WorkspaceProject["status"]>("active");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [customerId, setCustomerId] = useState<string>("");
  const [crmLeadId, setCrmLeadId] = useState<string>("");
  const [linkedTravelProjectId, setLinkedTravelProjectId] = useState<string>("");
  const [linkedCopilotProjectId, setLinkedCopilotProjectId] = useState<string>("");
  const [linkedStudioProjectId, setLinkedStudioProjectId] = useState<string>("");
  const [bridgeOptions, setBridgeOptions] = useState<{
    customers: Array<{ id: string; label: string }>;
    leads: Array<{ id: string; label: string }>;
    travelProjects: Array<{ id: string; label: string }>;
    copilotProjects: Array<{ id: string; label: string }>;
    studioProjects: Array<{ id: string; label: string }>;
  }>({ customers: [], leads: [], travelProjects: [], copilotProjects: [], studioProjects: [] });
  const [saving, setSaving] = useState(false);
  const coverInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!modalOpen || !storeId) return;
    void listProjectBridgeOptions({ data: { store_id: storeId } })
      .then((res) => setBridgeOptions(res))
      .catch(() => null);
  }, [modalOpen, storeId]);

  React.useEffect(() => {
    if (editingProject) {
      setName(editingProject.name);
      setDescription(editingProject.description || "");
      setColorToken(editingProject.color_token || "primary");
      setStartDate(editingProject.start_date ? editingProject.start_date.slice(0, 10) : "");
      setDueDate(editingProject.due_date ? editingProject.due_date.slice(0, 10) : "");
      setStatus(editingProject.status || "active");
      setMemberIds(Array.isArray(editingProject.member_ids) ? editingProject.member_ids : []);
      setCoverImageUrl(editingProject.cover_image_url || null);
      setCustomerId(editingProject.customer_id || "");
      setCrmLeadId(editingProject.crm_lead_id || "");
      setLinkedTravelProjectId(editingProject.linked_travel_project_id || "");
      setLinkedCopilotProjectId(editingProject.linked_copilot_project_id || "");
      setLinkedStudioProjectId(editingProject.linked_studio_project_id || "");
      setModalOpen(true);
    }
  }, [editingProject]);

  const openCreateModal = () => {
    onClearEditingProject?.();
    setName("");
    setDescription("");
    setColorToken("primary");
    setStartDate("");
    setDueDate("");
    setStatus("active");
    setMemberIds([]);
    setCoverImageUrl(null);
    setCustomerId("");
    setCrmLeadId("");
    setLinkedTravelProjectId("");
    setLinkedCopilotProjectId("");
    setLinkedStudioProjectId("");
    setModalOpen(true);
  };

  const handleUploadProjectCover = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !storeId) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Envie uma imagem válida (JPG, PNG ou WebP).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("A imagem de capa deve ter no máximo 10 MB.");
      return;
    }
    setUploadingCover(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Falha ao ler arquivo."));
        reader.readAsDataURL(file);
      });
      const res = await uploadStoreMedia({
        data: {
          fileName: file.name,
          fileType: file.type,
          base64Data,
          bucket: "store-assets",
          storeId,
        },
      });
      if (!res?.url) throw new Error("URL não retornada.");
      setCoverImageUrl(res.url);
      toast.success("Capa do projeto enviada");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar capa do projeto");
    } finally {
      setUploadingCover(false);
    }
  };

  const handleCloseModal = (open: boolean) => {
    setModalOpen(open);
    if (!open) onClearEditingProject?.();
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName || saving) return;
    setSaving(true);
    try {
      if (editingProject) {
        const updated = await updateWorkspaceProject({
          data: {
            store_id: storeId,
            project_id: editingProject.id,
            name: cleanName,
            description: description.trim() || null,
            color_token: colorToken,
            status,
            start_date: startDate || null,
            due_date: dueDate || null,
            member_ids: memberIds,
            cover_image_url: coverImageUrl,
            customer_id: customerId || null,
            crm_lead_id: crmLeadId || null,
            linked_travel_project_id: linkedTravelProjectId || null,
            linked_copilot_project_id: linkedCopilotProjectId || null,
            linked_studio_project_id: linkedStudioProjectId || null,
          },
        });
        onProjectsChanged(projects.map((p) => (p.id === updated.id ? updated : p)));
        toast.success(`Projeto "${updated.name}" atualizado`);
      } else {
        const created = await createWorkspaceProject({
          data: {
            store_id: storeId,
            name: cleanName,
            description: description.trim() || null,
            color_token: colorToken,
            start_date: startDate || null,
            due_date: dueDate || null,
            member_ids: memberIds,
            cover_image_url: coverImageUrl,
            customer_id: customerId || null,
            crm_lead_id: crmLeadId || null,
            linked_travel_project_id: linkedTravelProjectId || null,
            linked_copilot_project_id: linkedCopilotProjectId || null,
            linked_studio_project_id: linkedStudioProjectId || null,
          },
        });
        onProjectsChanged([created, ...projects]);
        onSelectProject(created.id);
        toast.success(`Projeto "${created.name}" criado`);
      }
      handleCloseModal(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar projeto");
    } finally {
      setSaving(false);
    }
  };

  const openTasks = tasks.filter((t) => t.status !== "archived");
  const myDayCount = openTasks.filter((t) => t.is_my_day && t.status !== "done").length;

  return (
    <>
      <aside className="w-full lg:w-60 shrink-0 rounded-2xl border border-border/60 bg-muted/20 p-3 flex flex-col gap-4 overflow-y-auto scrollbar-waesy">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-xs font-semibold text-foreground flex items-center gap-2">
            <FolderKanban className="size-4 text-primary" />
            <span>Espaço de Projetos</span>
          </span>
          {onCollapse && (
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              onClick={onCollapse}
              title="Recolher projetos"
              aria-label="Recolher projetos"
              className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-foreground"
            >
              <PanelLeftClose className="size-4" />
            </Button>
          )}
        </div>

        {/* Atalhos Globais */}
        <div className="space-y-1">
          {onOpenProjectsHome && (
            <button
              type="button"
              onClick={onOpenProjectsHome}
              className={cn(
                "w-full flex items-center justify-between gap-2 px-3 h-11 sm:h-9 rounded-xl text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                projectsHomeOpen
                  ? "bg-card text-foreground border border-border/70 font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
              )}
            >
              <span className="flex items-center gap-2 min-w-0">
                <LayoutGrid className="size-4 shrink-0 text-primary" />
                <span className="truncate">Visão Geral de Projetos</span>
              </span>
              <span className="text-2xs font-mono tabular-nums text-muted-foreground">
                {projects.length}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectProject(null)}
            className={cn(
              "w-full flex items-center justify-between gap-2 px-3 h-11 sm:h-9 rounded-xl text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selectedProjectId === null && !inboxOpen
                ? "bg-card text-foreground border border-border/70 font-semibold"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Layers className="size-4 shrink-0" />
              <span className="truncate">Todas as Tarefas</span>
            </span>
            <span className="text-2xs font-mono tabular-nums text-muted-foreground">
              {openTasks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={onSelectMyDay}
            className="w-full flex items-center justify-between gap-2 px-3 h-11 sm:h-9 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Sun className="size-4 shrink-0 text-warning-strong" />
              <span className="truncate">Meu Dia</span>
            </span>
            <span className="text-2xs font-mono tabular-nums text-muted-foreground">
              {myDayCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleInbox}
            aria-pressed={inboxOpen}
            className={cn(
              "w-full flex items-center justify-between gap-2 px-3 h-11 sm:h-9 rounded-xl text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              inboxOpen
                ? "bg-primary/10 text-primary border border-primary/30 font-semibold"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Inbox className="size-4 shrink-0" />
              <span className="truncate">Inbox (E-mail & Forms)</span>
            </span>
            {inboxCount > 0 && (
              <span className="px-2 py-0 h-5 inline-flex items-center rounded-full bg-primary text-primary-foreground text-3xs font-mono font-bold tabular-nums">
                {inboxCount}
              </span>
            )}
          </button>
        </div>

        {/* Lista de Projetos (Taskapp Style) */}
        <div className="space-y-2 pt-2 border-t border-border/50 flex-1">
          <div className="flex items-center justify-between px-1">
            <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground">
              Projetos ({projects.length})
            </span>
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              onClick={openCreateModal}
              title="Criar novo projeto"
              aria-label="Criar novo projeto"
              className="size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-primary"
            >
              <Plus className="size-4" />
            </Button>
          </div>

          {projects.length === 0 ? (
            <div className="px-2 py-3 space-y-2 text-center">
              <p className="text-2xs text-muted-foreground">
                Organize demandas por projeto, campanha ou cliente.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openCreateModal}
                className="w-full h-11 sm:h-8 rounded-lg text-xs font-medium gap-1 cursor-pointer"
              >
                <Plus className="size-3.5" />
                <span>Criar Projeto</span>
              </Button>
            </div>
          ) : (
            <div className="space-y-1">
              {projects.map((proj) => {
                const preset = CARD_COLOR_PRESETS[proj.color_token] || CARD_COLOR_PRESETS.primary;
                const count = openTasks.filter(
                  (t) => (t.project_id || (t.custom_fields as any)?.project_id) === proj.id,
                ).length;
                const active = selectedProjectId === proj.id;

                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onSelectProject(proj.id)}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 px-3 h-11 sm:h-9 rounded-xl text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-card text-foreground border border-border/70 font-semibold"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={cn("size-2.5 rounded-full shrink-0", preset.dotClass)} />
                      <span className="truncate">{proj.name}</span>
                    </span>
                    <span className="text-2xs font-mono tabular-nums text-muted-foreground shrink-0">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Dialog de Criar / Editar Projeto */}
      <Dialog open={modalOpen} onOpenChange={handleCloseModal}>
        <DialogContent className="sm:max-w-lg max-h-overlay-max flex flex-col p-0 gap-0 rounded-2xl border border-border/80 bg-background overflow-hidden">
          <DialogHeader className="pl-6 pr-16 pt-5 pt-safe-modal pb-4 mb-0 shrink-0 border-b border-border/60 bg-muted/20">
            <DialogTitle className="text-sm font-bold text-foreground">
              {editingProject ? "Editar Projeto" : "Novo Projeto"}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveProject} className="flex-1 min-h-0 overflow-y-auto scrollbar-waesy p-6 space-y-4">
            <div className="space-y-1">
              <label htmlFor="proj-name" className="text-xs font-semibold text-foreground block">
                Nome do Projeto *
              </label>
              <Input
                id="proj-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Lançamento Site, Expedição Outubro, Rebranding..."
                required
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="proj-desc" className="text-xs font-semibold text-foreground block">
                Descrição / Escopo
              </label>
              <Textarea
                id="proj-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Objetivo, entregas principais ou observações da equipe..."
                className="min-h-20 rounded-lg text-xs resize-none"
              />
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-foreground block">Capa do Projeto (Bucket Real)</span>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleUploadProjectCover(e.target.files)}
              />
              {coverImageUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-border/60 aspect-video max-h-32 w-full bg-muted">
                  <img src={coverImageUrl} alt="Capa do projeto" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setCoverImageUrl(null)}
                    aria-label="Remover capa do projeto"
                    className="absolute top-2 right-2 size-11 min-h-11 min-w-11 sm:size-7 sm:min-h-0 sm:min-w-0 rounded-full bg-background/90 text-foreground flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingCover}
                  onClick={() => coverInputRef.current?.click()}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 gap-2 text-xs"
                >
                  {uploadingCover ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : <ImagePlus className="size-3.5" />}
                  <span>{uploadingCover ? "Enviando..." : "Enviar Imagem de Capa"}</span>
                </Button>
              )}
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-foreground block">Cor do Projeto</span>
              <div className="flex flex-wrap gap-2">
                {SELECTABLE_CARD_COLORS.map((token) => {
                  const preset = CARD_COLOR_PRESETS[token];
                  const selected = colorToken === token;
                  return (
                    <button
                      key={token}
                      type="button"
                      onClick={() => setColorToken(token)}
                      title={preset.label}
                      aria-label={`Cor ${preset.label}`}
                      className={cn(
                        "size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg border flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        preset.swatchClass,
                        selected && "ring-2 ring-offset-2 ring-ring",
                      )}
                    >
                      {selected && <Check className="size-3.5 text-primary-foreground" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="proj-start" className="text-xs font-semibold text-foreground block">
                  Início
                </label>
                <Input
                  id="proj-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="proj-due" className="text-xs font-semibold text-foreground block">
                  Prazo Final
                </label>
                <Input
                  id="proj-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-mono"
                />
              </div>
            </div>

            {staff.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-foreground flex items-center gap-1">
                  <Users className="size-3.5 text-muted-foreground" />
                  <span>Membros do Projeto ({memberIds.length})</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {staff.map((m) => {
                    const active = memberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setMemberIds((prev) =>
                            prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id],
                          )
                        }
                        className={cn(
                          "h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          active
                            ? "border-primary bg-primary/10 text-primary font-semibold"
                            : "border-border bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <span>{m.full_name.split(" ")[0]}</span>
                        {active && <Check className="size-3" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(bridgeOptions.customers.length > 0 ||
              bridgeOptions.leads.length > 0 ||
              bridgeOptions.travelProjects.length > 0 ||
              bridgeOptions.copilotProjects.length > 0 ||
              bridgeOptions.studioProjects.length > 0) && (
              <div className="space-y-2 pt-2 border-t border-border/50">
                <span className="text-xs font-semibold text-foreground block">
                  Vínculos e Pontes Opcionais
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {bridgeOptions.customers.length > 0 && (
                    <select
                      aria-label="Cliente CRM vinculado"
                      value={customerId}
                      onChange={(e) => setCustomerId(e.target.value)}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Cliente CRM (opcional)</option>
                      {bridgeOptions.customers.map((c) => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                  )}
                  {bridgeOptions.leads.length > 0 && (
                    <select
                      aria-label="Lead CRM vinculado"
                      value={crmLeadId}
                      onChange={(e) => setCrmLeadId(e.target.value)}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Lead CRM (opcional)</option>
                      {bridgeOptions.leads.map((l) => (
                        <option key={l.id} value={l.id}>{l.label}</option>
                      ))}
                    </select>
                  )}
                  {bridgeOptions.travelProjects.length > 0 && (
                    <select
                      aria-label="Projeto de Viagem vinculado"
                      value={linkedTravelProjectId}
                      onChange={(e) => setLinkedTravelProjectId(e.target.value)}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Projeto de Viagem (opcional)</option>
                      {bridgeOptions.travelProjects.map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                  )}
                  {bridgeOptions.copilotProjects.length > 0 && (
                    <select
                      aria-label="Base IA Copilot vinculada"
                      value={linkedCopilotProjectId}
                      onChange={(e) => setLinkedCopilotProjectId(e.target.value)}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Base IA Copilot (opcional)</option>
                      {bridgeOptions.copilotProjects.map((c) => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                  )}
                  {bridgeOptions.studioProjects.length > 0 && (
                    <select
                      aria-label="Projeto Studio vinculado"
                      value={linkedStudioProjectId}
                      onChange={(e) => setLinkedStudioProjectId(e.target.value)}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Projeto Studio (opcional)</option>
                      {bridgeOptions.studioProjects.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )}

            {editingProject && (
              <div className="space-y-1">
                <label htmlFor="proj-status" className="text-xs font-semibold text-foreground block">
                  Status do Projeto
                </label>
                <select
                  id="proj-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as WorkspaceProject["status"])}
                  className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg border border-input bg-background text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="active">Em Andamento</option>
                  <option value="paused">Pausado</option>
                  <option value="completed">Concluído</option>
                  <option value="archived">Arquivado</option>
                </select>
              </div>
            )}

            <DialogFooter className="pt-2 flex flex-row items-center justify-between gap-2">
              {editingProject ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await deleteWorkspaceProject({
                        data: { store_id: storeId, project_id: editingProject.id, permanent: false },
                      });
                      onProjectsChanged(projects.filter((p) => p.id !== editingProject.id));
                      if (selectedProjectId === editingProject.id) onSelectProject(null);
                      toast.success(`Projeto "${editingProject.name}" arquivado`);
                      handleCloseModal(false);
                    } catch (err: any) {
                      toast.error(err?.message || "Erro ao arquivar projeto");
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="h-11 sm:h-9 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  Arquivar Projeto
                </Button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => handleCloseModal(false)}
                  className="h-11 sm:h-9 text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={!name.trim() || saving}
                  className="h-11 sm:h-9 px-5 text-xs font-semibold"
                >
                  {saving ? "Salvando..." : editingProject ? "Salvar Alterações" : "Criar Projeto"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
