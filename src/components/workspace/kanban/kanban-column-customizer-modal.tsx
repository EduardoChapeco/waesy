import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  RotateCcw,
  Check,
  Plus,
  Trash2,
  Clock,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Gauge,
} from "lucide-react";
import {
  type KanbanStageDTO,
  type KanbanPurpose,
  saveKanbanStages,
  resetKanbanStages,
  KANBAN_PRESETS_CATALOG,
} from "@/services/kanban-config.functions";
import { listWhatsAppFlows } from "@/services/whatsapp-automation.functions";
import { listTaskWorkspaceResources } from "@/services/tasks.functions";
import type { TaskPhaseAutomations, TaskPhaseRules, WorkspaceStaffMember } from "@/lib/tasks/pipe-engine";
import {
  formatKanbanActionError,
  listAllNicheKanbanPresets,
} from "@/lib/niches/kanban-niche-taxonomy";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export interface KanbanColumnCustomizerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  module: string;
  currentStages?: any[];
  stages?: any[];
  onStagesUpdated: (newStages: any[]) => void;
}

const PURPOSE_OPTIONS: Array<{ value: KanbanPurpose; label: string }> = [
  { value: "inbox", label: "Entrada / Novo" },
  { value: "in_progress", label: "Em Andamento" },
  { value: "review", label: "Revisão / Espera" },
  { value: "won", label: "Concluído / Ganho" },
  { value: "lost", label: "Perdido / Cancelado" },
  { value: "archived", label: "Arquivado" },
];

const COLOR_PRESETS = [
  { value: "var(--muted-foreground)", label: "Neutro" },
  { value: "var(--primary)", label: "Primário" },
  { value: "var(--warning)", label: "Alerta" },
  { value: "var(--warning-strong)", label: "Laranja" },
  { value: "var(--success)", label: "Sucesso" },
  { value: "var(--destructive)", label: "Urgente" },
  { value: "var(--accent-foreground)", label: "Destaque" },
];

const PHASE_RULE_TOGGLES: Array<{ key: keyof TaskPhaseRules; label: string }> = [
  { key: "require_assignee", label: "Exigir responsável" },
  { key: "require_attachment", label: "Exigir anexo/mídia" },
  { key: "require_checklist_complete", label: "Checklist 100%" },
  { key: "require_due_date", label: "Exigir entrega" },
  { key: "require_description", label: "Exigir descrição" },
  { key: "require_comment", label: "Exigir comentário" },
];

const CONVERSION_EVENT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Automático (padrão da etapa)" },
  { value: "Lead", label: "Meta Lead / GA4 generate_lead" },
  { value: "QualifiedLead", label: "Meta QualifiedLead / GA4 qualify_lead" },
  { value: "Schedule", label: "Meta Schedule / Agendamento" },
  { value: "InitiateCheckout", label: "Meta InitiateCheckout" },
  { value: "Purchase", label: "Meta Purchase / GA4 purchase" },
  { value: "SubmitApplication", label: "Meta SubmitApplication" },
];

export function KanbanColumnCustomizerModal({
  open,
  onOpenChange,
  storeId,
  module,
  currentStages,
  stages: propStages,
  onStagesUpdated,
}: KanbanColumnCustomizerModalProps) {
  const initialStages = currentStages || propStages || [];
  const [stages, setStages] = useState<KanbanStageDTO[]>(initialStages);
  const [isSaving, setIsSaving] = useState(false);
  const [expandedStageKey, setExpandedStageKey] = useState<string | null>(null);
  const [cadenceWorkflows, setCadenceWorkflows] = useState<Array<{ id: string; title: string; status: string }>>([]);
  const [staffMembers, setStaffMembers] = useState<WorkspaceStaffMember[]>([]);
  const isTasksPipe = module === "tasks";

  useEffect(() => {
    if (open) {
      setStages(currentStages || propStages || []);
      setExpandedStageKey(null);
      if (storeId) {
        listWhatsAppFlows()
          .then((flows) => {
            setCadenceWorkflows(
              Array.isArray(flows)
                ? flows.map((f: any) => ({ id: String(f.id), title: String(f.title), status: String(f.status || "draft") }))
                : [],
            );
          })
          .catch(() => setCadenceWorkflows([]));
        listTaskWorkspaceResources({ data: { store_id: storeId } })
          .then((res: any) => {
            setStaffMembers(Array.isArray(res?.staff) ? res.staff : []);
          })
          .catch(() => setStaffMembers([]));
      }
    }
  }, [open, currentStages, propStages, storeId]);

  const handleMove = (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= stages.length) return;

    const copy = [...stages];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);

    const reordered = copy.map((s, idx) => ({ ...s, sort_order: idx }));
    setStages(reordered);
  };

  const handleTitleChange = (index: number, newTitle: string) => {
    const copy = [...stages];
    copy[index] = { ...copy[index], title: newTitle };
    setStages(copy);
  };

  const handlePurposeChange = (index: number, newPurpose: KanbanPurpose) => {
    const copy = [...stages];
    copy[index] = { ...copy[index], purpose: newPurpose };
    setStages(copy);
  };

  const handleColorChange = (index: number, newColor: string) => {
    const copy = [...stages];
    copy[index] = { ...copy[index], color: newColor };
    setStages(copy);
  };

  const handleToggleVisible = (index: number) => {
    const copy = [...stages];
    copy[index] = { ...copy[index], is_visible: !copy[index].is_visible };
    setStages(copy);
  };

  const handleAddStage = () => {
    const newKey = `col_${Date.now()}`;
    const newStage: KanbanStageDTO = {
      stage_key: newKey,
      title: "Nova Fase",
      purpose: "in_progress",
      color: "var(--primary)",
      sort_order: stages.length,
      is_visible: true,
      wip_limit: undefined,
      phase_rules: {},
      automations: {},
    };
    setStages((prev) => [...prev, newStage]);
  };

  const handleRemoveStage = (index: number) => {
    if (stages.length <= 2) {
      toast.error("O fluxo precisa de no mínimo 2 colunas ativas.");
      return;
    }
    setStages((prev) => prev.filter((_, i) => i !== index).map((s, idx) => ({ ...s, sort_order: idx })));
  };

  const handleSlaChange = (index: number, minutes: number | undefined) => {
    const copy = [...stages];
    copy[index] = { ...copy[index], sla_minutes: minutes };
    setStages(copy);
  };

  const handleWipLimitChange = (index: number, limit: number | undefined) => {
    const copy = [...stages];
    copy[index] = { ...copy[index], wip_limit: limit };
    setStages(copy);
  };

  const handleToggleRule = (index: number, ruleKey: keyof TaskPhaseRules) => {
    const copy = [...stages];
    const current = copy[index].phase_rules || {};
    copy[index] = {
      ...copy[index],
      phase_rules: { ...current, [ruleKey]: !current[ruleKey] },
    };
    setStages(copy);
  };

  const handleAutomationChange = (index: number, patch: Partial<TaskPhaseAutomations>) => {
    const copy = [...stages];
    const current = copy[index].automations || {};
    copy[index] = {
      ...copy[index],
      automations: { ...current, ...patch },
    };
    setStages(copy);
  };

  const handleRulePatch = (index: number, patch: Partial<TaskPhaseRules>) => {
    const copy = [...stages];
    const current = copy[index].phase_rules || {};
    copy[index] = {
      ...copy[index],
      phase_rules: { ...current, ...patch },
    };
    setStages(copy);
  };

  const toggleIdInList = (list: string[] | undefined, id: string): string[] => {
    const base = Array.isArray(list) ? list : [];
    return base.includes(id) ? base.filter((item) => item !== id) : [...base, id];
  };

  const handleStageConversionConfig = (
    index: number,
    patch: { conversion_event_name?: string | null; auto_cadence_workflow_id?: string | null },
  ) => {
    const copy = [...stages];
    copy[index] = {
      ...copy[index],
      ...patch,
    };
    setStages(copy);
  };

  const handleSave = async () => {
    if (!storeId) {
      toast.error("Loja não selecionada");
      return;
    }

    setIsSaving(true);
    try {
      await saveKanbanStages({
        data: {
          storeId,
          module,
          stages,
        },
      });

      onStagesUpdated(stages);
      onOpenChange(false);
      toast.success("Fases do Pipe atualizadas");
    } catch (err: any) {
      toast.error(formatKanbanActionError(err, "Erro ao salvar fases"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (!storeId) return;
    setIsSaving(true);
    try {
      const res = await resetKanbanStages({
        data: {
          storeId,
          module,
        },
      });
      setStages(res.defaults);
      onStagesUpdated(res.defaults);
      toast.success("Fases restauradas para o padrão");
    } catch (err: any) {
      toast.error(formatKanbanActionError(err, "Erro ao restaurar fases"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        className="sm:max-w-3xl lg:max-w-4xl max-h-overlay-max flex flex-col p-0 gap-0 rounded-2xl border border-border/80 bg-background overflow-hidden select-none"
      >
        <DialogHeader className="pl-6 pr-16 pt-5 pt-safe-modal pb-4 mb-0 shrink-0 border-b border-border/60 bg-muted/20">
          <DialogTitle className="text-base font-bold text-foreground">
            {isTasksPipe ? "Configurar Fases do Pipe" : "Personalizar Colunas do Kanban"}
          </DialogTitle>
        </DialogHeader>

        {/* Seletor Rápido de Presets por Nicho / Setor */}
        <div className="px-6 py-3 shrink-0 border-b border-border/40 bg-muted/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs font-medium text-muted-foreground">
            Modelos do Setor
          </span>
          {(() => {
            const allNichePresets = listAllNicheKanbanPresets();
            return (
              <select
                aria-label="Carregar modelo por setor"
                onChange={(e) => {
                  const selectedKey = e.target.value;
                  const nichePreset = allNichePresets.find((p) => p.nicheId === selectedKey);
                  if (nichePreset) {
                    setStages(
                      nichePreset.stages.map((st, idx) => ({
                        stage_key: st.stage_key,
                        title: st.title,
                        purpose: st.purpose,
                        color: st.color,
                        sort_order: idx,
                        is_visible: true,
                        wip_limit: undefined,
                        phase_rules: {},
                        automations: {},
                      }))
                    );
                    toast.success(`Modelo "${nichePreset.label}" carregado`);
                    return;
                  }
                  if (selectedKey && KANBAN_PRESETS_CATALOG[selectedKey]) {
                    setStages(KANBAN_PRESETS_CATALOG[selectedKey].stages);
                    toast.success(`Modelo "${KANBAN_PRESETS_CATALOG[selectedKey].title}" carregado`);
                  }
                }}
                defaultValue=""
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-medium bg-background border border-border/70 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <option value="" disabled>Carregar modelo...</option>
                {allNichePresets.map((p) => (
                  <option key={p.nicheId} value={p.nicheId}>
                    {p.label} ({p.stages.length} fases)
                  </option>
                ))}
              </select>
            );
          })()}
        </div>

        <div className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto scrollbar-waesy space-y-3">
          <div className="divide-y divide-border/60 rounded-xl border border-border/60 bg-background">
            {stages.map((stage, idx) => {
              const rulesCount = stage.phase_rules
                ? Object.values(stage.phase_rules).filter(Boolean).length
                : 0;
              const autoCount =
                (stage.automations
                  ? [
                      stage.automations.notify_assignees,
                      stage.automations.notify_whatsapp,
                      stage.automations.spawn_next_recurrence,
                      Boolean(stage.automations.sync_crm_lead_status),
                    ].filter(Boolean).length
                  : 0) +
                (stage.conversion_event_name ? 1 : 0) +
                (stage.auto_cadence_workflow_id ? 1 : 0);
              const isExpanded = expandedStageKey === stage.stage_key;

              return (
                <div
                  key={stage.stage_key}
                  className={cn(
                    "p-4 space-y-3 transition-colors duration-200",
                    stage.is_visible === false && "opacity-50 bg-muted/30"
                  )}
                >
                  {/* Linha 1: Cor, Nome da Fase e Ações de Ordem/Visibilidade/Exclusão */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative flex items-center justify-center size-8 rounded-lg hover:bg-muted/60 shrink-0">
                      <span
                        className="size-4 rounded-full border border-border shrink-0 waesy-dyn-bg"
                        style={{ "--dyn-bg": stage.color } as React.CSSProperties}
                      />
                      <select
                        aria-label={`Cor da fase ${stage.title}`}
                        value={stage.color}
                        onChange={(e) => handleColorChange(idx, e.target.value)}
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                        title="Mudar cor do indicador"
                      >
                        {COLOR_PRESETS.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <Input
                      value={stage.title}
                      onChange={(e) => handleTitleChange(idx, e.target.value)}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-sm font-semibold rounded-lg bg-background border-border/60 flex-1 min-w-0"
                      placeholder="Nome da fase"
                    />

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        variant={rulesCount + autoCount > 0 ? "secondary" : "ghost"}
                        size="sm"
                        onClick={() =>
                          setExpandedStageKey((cur) => (cur === stage.stage_key ? null : stage.stage_key))
                        }
                        className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        title="Conversão Meta/Google, cadência automática e regras"
                      >
                        <ShieldCheck className="size-3.5 text-primary" />
                        <span className="font-mono tabular-nums">{rulesCount + autoCount}</span>
                        {isExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="iconSm"
                        disabled={idx === 0}
                        onClick={() => handleMove(idx, "up")}
                        className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg border border-transparent hover:border-border/70 text-muted-foreground hover:text-foreground cursor-pointer"
                        title="Mover para cima"
                        aria-label="Mover fase para cima"
                      >
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="iconSm"
                        disabled={idx === stages.length - 1}
                        onClick={() => handleMove(idx, "down")}
                        className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg border border-transparent hover:border-border/70 text-muted-foreground hover:text-foreground cursor-pointer"
                        title="Mover para baixo"
                        aria-label="Mover fase para baixo"
                      >
                        <ArrowDown className="size-4" />
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="iconSm"
                        onClick={() => handleToggleVisible(idx)}
                        className={cn(
                          "size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg border border-transparent hover:border-border/70 cursor-pointer",
                          stage.is_visible
                            ? "text-muted-foreground hover:text-foreground"
                            : "text-destructive hover:text-destructive"
                        )}
                        title={stage.is_visible ? "Ocultar fase" : "Mostrar fase"}
                        aria-label={stage.is_visible ? "Ocultar fase" : "Mostrar fase"}
                      >
                        {stage.is_visible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="iconSm"
                        onClick={() => handleRemoveStage(idx)}
                        className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg border border-transparent hover:border-border/70 cursor-pointer text-muted-foreground hover:text-destructive"
                        title="Excluir fase"
                        aria-label="Excluir fase"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Linha 2: Propósito, SLA e WIP sem sobreposição */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:pl-10">
                    <div className={isTasksPipe ? "sm:col-span-6" : "sm:col-span-8"}>
                      <select
                        aria-label={`Propósito de ${stage.title}`}
                        value={stage.purpose}
                        onChange={(e) => handlePurposeChange(idx, e.target.value as KanbanPurpose)}
                        className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-medium bg-muted/40 border border-border/60 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                        title="Propósito da fase"
                      >
                        {PURPOSE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div
                      className={cn(
                        "flex items-center gap-2 bg-muted/40 px-3 h-11 sm:h-9 rounded-lg border border-border/50",
                        isTasksPipe ? "sm:col-span-3" : "sm:col-span-4",
                      )}
                      title="SLA máximo em minutos"
                    >
                      <Clock className="size-3.5 text-muted-foreground shrink-0" />
                      <input
                        type="number"
                        min={1}
                        aria-label={`SLA em minutos para ${stage.title}`}
                        value={stage.sla_minutes || ""}
                        onChange={(e) => handleSlaChange(idx, e.target.value ? Number(e.target.value) : undefined)}
                        placeholder="SLA (min)"
                        className="w-full min-w-0 h-full text-xs font-mono tabular-nums bg-transparent text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
                      />
                    </div>

                    {isTasksPipe && (
                      <div
                        className="sm:col-span-3 flex items-center gap-2 bg-muted/40 px-3 h-11 sm:h-9 rounded-lg border border-border/50"
                        title="Limite máximo simultâneo (WIP)"
                      >
                        <Gauge className="size-3.5 text-muted-foreground shrink-0" />
                        <input
                          type="number"
                          min={1}
                          max={500}
                          aria-label={`Limite WIP para ${stage.title}`}
                          value={stage.wip_limit || ""}
                          onChange={(e) =>
                            handleWipLimitChange(idx, e.target.value ? Number(e.target.value) : undefined)
                          }
                          placeholder="WIP máx."
                          className="w-full min-w-0 h-full text-xs font-mono tabular-nums bg-transparent text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  {/* Painel Expandido de Conversão Meta/Google, Cadência Automática & Regras */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-border/50 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                            Conversão Meta CAPI / Google
                          </span>
                          <select
                            aria-label={`Evento de conversão para ${stage.title}`}
                            value={stage.conversion_event_name || ""}
                            onChange={(e) =>
                              handleStageConversionConfig(idx, {
                                conversion_event_name: e.target.value || null,
                              })
                            }
                            className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-2 rounded-lg text-xs bg-muted/40 border border-border/60 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            {CONVERSION_EVENT_OPTIONS.map((opt) => (
                              <option key={opt.value || "auto"} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                            Cadência WhatsApp Automática
                          </span>
                          <select
                            aria-label={`Cadência automática para ${stage.title}`}
                            value={stage.auto_cadence_workflow_id || ""}
                            onChange={(e) =>
                              handleStageConversionConfig(idx, {
                                auto_cadence_workflow_id: e.target.value || null,
                              })
                            }
                            className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-2 rounded-lg text-xs bg-muted/40 border border-border/60 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            <option value="">Usar apenas gatilho padrão</option>
                            {cadenceWorkflows.map((wf) => (
                              <option key={wf.id} value={wf.id}>
                                {wf.title} ({wf.status === "active" ? "Ativo" : "Rascunho"})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {isTasksPipe && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border/40">
                          {/* Regras Obrigatórias */}
                          <div className="space-y-2">
                            <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                              Regras de Entrada na Fase
                            </span>
                            <div className="space-y-1">
                              {PHASE_RULE_TOGGLES.map((rule) => {
                                const checked = Boolean(stage.phase_rules?.[rule.key]);
                                return (
                                  <label
                                    key={rule.key}
                                    className="flex items-center gap-2 py-1 text-xs text-foreground cursor-pointer select-none"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => handleToggleRule(idx, rule.key)}
                                      className="size-4 rounded border-border accent-primary cursor-pointer"
                                    />
                                    <span>{rule.label}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          {/* Automações */}
                          <div className="space-y-2">
                            <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                              Automações ao Mover
                            </span>
                            <div className="space-y-1">
                              <label className="flex items-center gap-2 py-1 text-xs text-foreground cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={Boolean(stage.automations?.notify_assignees)}
                                  onChange={(e) =>
                                    handleAutomationChange(idx, { notify_assignees: e.target.checked })
                                  }
                                  className="size-4 rounded border-border accent-primary cursor-pointer"
                                />
                                <span>Notificar responsáveis</span>
                              </label>
                              <label className="flex items-center gap-2 py-1 text-xs text-foreground cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={Boolean(stage.automations?.notify_whatsapp)}
                                  onChange={(e) =>
                                    handleAutomationChange(idx, { notify_whatsapp: e.target.checked })
                                  }
                                  className="size-4 rounded border-border accent-primary cursor-pointer"
                                />
                                <span>Enviar aviso WhatsApp</span>
                              </label>
                              <label className="flex items-center gap-2 py-1 text-xs text-foreground cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={Boolean(stage.automations?.spawn_next_recurrence)}
                                  onChange={(e) =>
                                    handleAutomationChange(idx, {
                                      spawn_next_recurrence: e.target.checked,
                                    })
                                  }
                                  className="size-4 rounded border-border accent-primary cursor-pointer"
                                />
                                <span>Gerar próxima recorrência</span>
                              </label>
                              <div className="pt-2 space-y-1">
                                <span className="text-3xs font-medium text-muted-foreground block">
                                  Sincronizar Lead CRM vinculado
                                </span>
                                <select
                                  aria-label="Sincronizar status do Lead CRM"
                                  value={stage.automations?.sync_crm_lead_status || ""}
                                  onChange={(e) =>
                                    handleAutomationChange(idx, {
                                      sync_crm_lead_status: (e.target.value || null) as any,
                                    })
                                  }
                                  className="w-full h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 rounded-lg text-xs bg-muted/40 border border-border/60 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <option value="">Não alterar CRM</option>
                                  <option value="in_progress">Em Atendimento</option>
                                  <option value="proposal_sent">Proposta Enviada</option>
                                  <option value="won">Negócio Ganho</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Governança Universal da Etapa (Todos os Kanbans): Auto-Responsável, Bloqueio, Revisão & Auto-Ocultação */}
                      <div className="pt-3 border-t border-border/40 space-y-4">
                        <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground block">
                          Governança de Responsáveis, Bloqueio e Visibilidade
                        </span>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {/* Bloqueio de Edição & Revisão */}
                          <div className="space-y-2">
                            <label className="flex items-center gap-2 py-1 text-xs text-foreground cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(stage.phase_rules?.lock_editing_to_assignees)}
                                onChange={(e) =>
                                  handleRulePatch(idx, { lock_editing_to_assignees: e.target.checked })
                                }
                                className="size-4 rounded border-border accent-primary cursor-pointer"
                              />
                              <span>Somente responsáveis editam nesta etapa</span>
                            </label>
                            <label className="flex items-center gap-2 py-1 text-xs text-foreground cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(stage.phase_rules?.is_review_stage)}
                                onChange={(e) =>
                                  handleRulePatch(idx, { is_review_stage: e.target.checked })
                                }
                                className="size-4 rounded border-border accent-primary cursor-pointer"
                              />
                              <span>Etapa de revisão / aprovação</span>
                            </label>
                            <label className="flex items-center gap-2 py-1 text-xs text-foreground cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(
                                  stage.phase_rules?.auto_hide_on_enter || stage.automations?.auto_hide_on_enter,
                                )}
                                onChange={(e) => {
                                  handleRulePatch(idx, { auto_hide_on_enter: e.target.checked });
                                  handleAutomationChange(idx, { auto_hide_on_enter: e.target.checked });
                                }}
                                className="size-4 rounded border-border accent-primary cursor-pointer"
                              />
                              <span>Ocultar card automaticamente nesta etapa</span>
                            </label>
                            <label className="flex items-center gap-2 py-1 text-xs text-foreground cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(stage.phase_rules?.hide_from_non_assignees)}
                                onChange={(e) =>
                                  handleRulePatch(idx, { hide_from_non_assignees: e.target.checked })
                                }
                                className="size-4 rounded border-border accent-primary cursor-pointer"
                              />
                              <span>Ocultar de quem não é responsável</span>
                            </label>
                          </div>

                          {/* Handoff Automático & Prazo de Auto-Ocultação */}
                          <div className="space-y-3">
                            <div className="space-y-1">
                              <span className="text-3xs font-medium text-muted-foreground block">
                                Transferência automática ao entrar
                              </span>
                              <select
                                aria-label={`Modo de atribuição automática para ${stage.title}`}
                                value={stage.automations?.auto_assign_mode || "append"}
                                onChange={(e) =>
                                  handleAutomationChange(idx, {
                                    auto_assign_mode: e.target.value as "keep" | "replace" | "append",
                                  })
                                }
                                className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-2 rounded-lg text-xs bg-muted/40 border border-border/60 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <option value="append">Adicionar aos responsáveis atuais</option>
                                <option value="replace">Substituir responsáveis (handoff)</option>
                                <option value="keep">Manter responsáveis atuais</option>
                              </select>
                            </div>

                            <div className="space-y-1">
                              <span className="text-3xs font-medium text-muted-foreground block">
                                Auto-ocultar após N dias na etapa
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={365}
                                aria-label={`Dias para auto-ocultar em ${stage.title}`}
                                value={stage.phase_rules?.auto_hide_after_days ?? ""}
                                onChange={(e) =>
                                  handleRulePatch(idx, {
                                    auto_hide_after_days: e.target.value ? Number(e.target.value) : null,
                                  })
                                }
                                placeholder="0 = desativado"
                                className="w-full h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-mono tabular-nums bg-muted/40 border border-border/60 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              />
                            </div>
                          </div>
                        </div>

                        {staffMembers.length > 0 && (
                          <div className="space-y-3 pt-2 border-t border-border/30">
                            <div className="space-y-2">
                              <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
                                Responsáveis automáticos desta etapa
                              </span>
                              <div className="flex flex-wrap gap-2">
                                {staffMembers.slice(0, 12).map((member) => {
                                  const selected = Boolean(
                                    stage.automations?.auto_assign_profile_ids?.includes(member.id),
                                  );
                                  return (
                                    <button
                                      key={member.id}
                                      type="button"
                                      onClick={() =>
                                        handleAutomationChange(idx, {
                                          auto_assign_profile_ids: toggleIdInList(
                                            stage.automations?.auto_assign_profile_ids,
                                            member.id,
                                          ),
                                        })
                                      }
                                      className={cn(
                                        "h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg border text-2xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                        selected
                                          ? "border-primary bg-primary/10 text-primary"
                                          : "border-border/60 bg-background text-muted-foreground hover:text-foreground",
                                      )}
                                    >
                                      {member.full_name.split(" ")[0]}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="space-y-2">
                              <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground block">
                                Editores / Aprovadores autorizados na etapa
                              </span>
                              <div className="flex flex-wrap gap-2">
                                {staffMembers.slice(0, 12).map((member) => {
                                  const selected = Boolean(
                                    stage.phase_rules?.allowed_editor_profile_ids?.includes(member.id),
                                  );
                                  return (
                                    <button
                                      key={member.id}
                                      type="button"
                                      onClick={() => {
                                        const nextEditors = toggleIdInList(
                                          stage.phase_rules?.allowed_editor_profile_ids,
                                          member.id,
                                        );
                                        handleRulePatch(idx, {
                                          allowed_editor_profile_ids: nextEditors,
                                          ...(stage.phase_rules?.is_review_stage
                                            ? { review_approver_profile_ids: nextEditors }
                                            : {}),
                                        });
                                      }}
                                      className={cn(
                                        "h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg border text-2xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                        selected
                                          ? "border-warning bg-warning/15 text-warning-strong"
                                          : "border-border/60 bg-background text-muted-foreground hover:text-foreground",
                                      )}
                                    >
                                      {member.full_name.split(" ")[0]}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleAddStage}
            className="w-full h-11 min-h-11 rounded-lg border-dashed border-border/70 hover:border-primary text-xs font-semibold gap-2 cursor-pointer text-muted-foreground hover:text-foreground"
          >
            <Plus className="size-4" />
            <span>Adicionar Nova Fase</span>
          </Button>
        </div>

        <DialogFooter className="p-4 shrink-0 border-t border-border/60 bg-muted/20 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleReset}
            disabled={isSaving}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground gap-2 cursor-pointer shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RotateCcw className="size-3" />
            <span>Restaurar Padrão</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={isSaving}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold bg-primary text-primary-foreground gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Check className="size-4" />
              <span>{isSaving ? "Salvando..." : "Salvar Alterações"}</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
