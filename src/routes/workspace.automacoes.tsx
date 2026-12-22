import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { Zap, GitBranch, MessageSquare, Mail, Tag, Plus, Play, Trash2, ToggleLeft, ToggleRight, CheckCircle2, ArrowRight, Settings2, Clock, ShoppingCart, UserPlus, TrendingUp, Package, Calendar, BarChart3, List } from "lucide-react";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Button } from "@/components/ui/button";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { EmptyState, ErrorState } from "@/components/state/states";
import { listWorkflows, createWorkflow, toggleWorkflowStatus, deleteWorkflow, triggerWorkflowExecution, seedCanonicalAutomationWorkflows } from "@/services/automation.functions";

type AutomationContext = "todos" | "marketing" | "atendimento" | "crm" | "vendas" | "financeiro" | "turismo";

const AUTOMATION_CONTEXT_META: Record<
  AutomationContext,
  { label: string; triggers: string[] | null }
> = {
  todos: { label: "Todos", triggers: null },
  marketing: { label: "Marketing", triggers: ["customer_birthday", "customer_created", "keyword_auto_reply", "post_return_nps"] },
  atendimento: { label: "Atendimento", triggers: ["greeting_message", "away_hours", "keyword_auto_reply"] },
  crm: { label: "CRM", triggers: ["lead_created", "lead_won", "lead_lost", "funnel_stage_changed", "quote_followup_24h"] },
  vendas: { label: "Vendas", triggers: ["order_created", "order_paid", "order_cancelled", "quote_followup_24h"] },
  financeiro: { label: "Financeiro", triggers: ["payment_due_reminder", "order_paid", "order_cancelled"] },
  turismo: { label: "Turismo", triggers: ["travel_approaching_d7", "travel_reminder_24h", "post_checkin_welcome", "post_return_nps", "quote_followup_24h"] },
};

const VALID_CONTEXTS = new Set<string>(Object.keys(AUTOMATION_CONTEXT_META));

export const Route = createFileRoute("/workspace/automacoes")({
  validateSearch: (search: Record<string, unknown>): { contexto?: AutomationContext } => {
    const raw = typeof search.contexto === "string" ? search.contexto.toLowerCase().trim() : "";
    return {
      contexto: VALID_CONTEXTS.has(raw) ? (raw as AutomationContext) : "todos",
    };
  },
  head: () => ({ meta: [{ title: "Workflows e Automações | Waesy" }] }),
  loader: async () => {
    try {
      const workflows = await listWorkflows();
      return { workflows: workflows || [], loadError: null as string | null };
    } catch (err: any) {
      console.error("[loader:workspace.automacoes] Unhandled loader error:", err);
      return { workflows: [], loadError: err?.message || "Erro ao carregar workflows." };
    }
  },
  component: AutomacoesWorkflowsPage,
});

const TRIGGER_META: Record<string, { label: string; icon: any; color: string; defaultTemplate?: string }> = {
  greeting_message: {
    label: "Saudação Inicial",
    icon: MessageSquare,
    color: "text-foreground bg-muted border-border",
    defaultTemplate: "Olá {nome}. Como podemos ajudar hoje?",
  },
  away_hours: {
    label: "Fora de Horário",
    icon: Clock,
    color: "text-warning-strong bg-muted border-border",
    defaultTemplate: "Olá {nome}, recebemos sua mensagem! Retornaremos no próximo horário útil.",
  },
  keyword_auto_reply: {
    label: "Resposta por Palavra-Chave",
    icon: Zap,
    color: "text-foreground bg-muted border-border",
    defaultTemplate: "Olá {nome}! Seguem as informações solicitadas: {link_dossie}",
  },
  funnel_stage_changed: {
    label: "Avanço no Funil",
    icon: GitBranch,
    color: "text-foreground bg-muted border-border",
    defaultTemplate: "Olá {nome}, sua proposta está pronta: {link_dossie}",
  },
  customer_birthday: {
    label: "Aniversário do Cliente",
    icon: Calendar,
    color: "text-foreground bg-muted border-border",
    defaultTemplate: "Olá {nome}, feliz aniversário! Preparamos uma condição especial para você: {link_dossie}",
  },
  travel_approaching_d7: {
    label: "Contagem para Embarque",
    icon: Clock,
    color: "text-warning-strong bg-muted border-border",
    defaultTemplate: "Olá {nome}, confira o dossiê do seu embarque para {destino} em {data_viagem} às {hora}: {link_dossie}",
  },
  travel_reminder_24h: {
    label: "Lembrete de Embarque",
    icon: Clock,
    color: "text-warning-strong bg-muted border-border",
    defaultTemplate: "Olá {nome}, sua viagem para {destino} parte amanhã ({data_viagem}) às {hora}. Vouchers: {link_dossie}",
  },
  post_checkin_welcome: {
    label: "Check-in de Viagem",
    icon: CheckCircle2,
    color: "text-success bg-muted border-border",
    defaultTemplate: "Olá {nome}, seu roteiro em {destino} está disponível: {link_dossie}",
  },
  post_return_nps: {
    label: "Pesquisa de Satisfação",
    icon: MessageSquare,
    color: "text-foreground bg-muted border-border",
    defaultTemplate: "Olá {nome}, avalie de 0 a 10 sua experiência conosco: {link_dossie}",
  },
  quote_followup_24h: {
    label: "Acompanhamento de Orçamento / Cotação",
    icon: TrendingUp,
    color: "text-warning-strong bg-muted border-border",
    defaultTemplate: "Olá {nome}, sua proposta está atualizada e disponível aqui: {link_dossie}",
  },
  payment_due_reminder: {
    label: "Cobrança Preventiva / Amigável (Pix)",
    icon: Tag,
    color: "text-primary bg-primary/10 border-primary/30",
    defaultTemplate: "Olá {nome}, lembramos que sua parcela vence hoje. Acesse os detalhes para pagamento: {link_dossie}",
  },
  order_paid: {
    label: "Pedido Pago",
    icon: CheckCircle2,
    color: "text-success bg-success/10 border-success/30",
  },
  order_created: {
    label: "Pedido Criado",
    icon: ShoppingCart,
    color: "text-primary bg-primary/10 border-primary/30",
  },
  order_cancelled: {
    label: "Pedido Cancelado",
    icon: Trash2,
    color: "text-destructive bg-destructive/10 border-destructive/30",
  },
  customer_created: {
    label: "Novo Cliente",
    icon: UserPlus,
    color: "text-primary bg-primary/10 border-primary/30",
  },
  lead_created: {
    label: "Lead Criado",
    icon: TrendingUp,
    color: "text-warning-strong bg-warning/10 border-warning/30",
  },
  lead_won: {
    label: "Lead Ganho",
    icon: CheckCircle2,
    color: "text-success bg-success/10 border-success/30",
  },
  lead_lost: {
    label: "Lead Perdido",
    icon: Trash2,
    color: "text-destructive bg-destructive/10 border-destructive/30",
  },
  booking_confirmed: {
    label: "Reserva Confirmada",
    icon: Calendar,
    color: "text-primary bg-primary/10 border-primary/30",
  },
  booking_cancelled: {
    label: "Reserva Cancelada",
    icon: Calendar,
    color: "text-destructive bg-destructive/10 border-destructive/30",
  },
  cart_abandoned: {
    label: "Carrinho Abandonado",
    icon: ShoppingCart,
    color: "text-warning-strong bg-warning/10 border-warning/30",
  },
  product_low_stock: {
    label: "Estoque Baixo",
    icon: Package,
    color: "text-warning-strong bg-warning/10 border-warning/30",
  },
  manual: {
    label: "Manual / API",
    icon: Settings2,
    color: "text-muted-foreground bg-muted border-border",
  },
};

const DYNAMIC_VARIABLES = ["{nome}", "{destino}", "{data_viagem}", "{hora}", "{link_dossie}"];

// Preview visual de nós canônicos do workflow
const WORKFLOW_PREVIEW_NODES = [
  { id: "1", type: "trigger", icon: Zap, label: "Gatilho" },
  { id: "2", type: "condition", icon: GitBranch, label: "Condição" },
  { id: "3", type: "action", icon: MessageSquare, label: "Ação WhatsApp" },
  { id: "4", type: "action", icon: Tag, label: "Adicionar Tag" },
];

function AutomacoesWorkflowsPage() {
  const { workflows: initialWorkflows, loadError } = ((Route.useLoaderData?.() as any) || {});
  const search = Route.useSearch() as { contexto?: AutomationContext };
  const router = useRouter();

  const [workflows, setWorkflows] = useState<any[]>(initialWorkflows || []);
  const [activeContext, setActiveContext] = useState<AutomationContext>(search?.contexto || "todos");
  const [activeView, setActiveView] = useState<"operacao" | "dashboard">("operacao");

  useEffect(() => {
    const nextCtx = search?.contexto || "todos";
    setActiveContext(nextCtx);
    const triggers = AUTOMATION_CONTEXT_META[nextCtx]?.triggers;
    if (triggers && triggers.length > 0) {
      setTriggerType((prev) => (triggers.includes(prev) ? prev : triggers[0]));
    }
  }, [search?.contexto]);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "draft">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const handleRunTest = async (wf: any) => {
    setExecutingId(wf.id);
    try {
      const res = await triggerWorkflowExecution({ data: { id: wf.id } });
      toast.success(
        `Workflow "${wf.title}" executado (${res.result.actions_dispatched} ação WhatsApp disparada).`
      );
      setWorkflows((prev) =>
        prev.map((w) =>
          w.id === wf.id
            ? { ...w, execution_count: res.execution_count, last_run_at: res.last_run_at }
            : w
        )
      );
    } catch (err: any) {
      toast.error(err?.message || "Erro ao executar teste do workflow.");
    } finally {
      setExecutingId(null);
    }
  };

  const handleSeedCanonical = async () => {
    setIsSeeding(true);
    try {
      const res = await seedCanonicalAutomationWorkflows();
      setWorkflows(res.workflows || []);
      toast.success(
        res.inserted > 0
          ? `${res.inserted} gatilhos canônicos instalados com sucesso.`
          : "Todos os 6 gatilhos canônicos já estão configurados."
      );
    } catch (err: any) {
      toast.error(err?.message || "Erro ao instalar gatilhos padrão.");
    } finally {
      setIsSeeding(false);
    }
  };

  // Form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [triggerType, setTriggerType] = useState<string>("customer_birthday");
  const [sendTime, setSendTime] = useState<string>("09:00");
  const [delayMinutes, setDelayMinutes] = useState<number>(0);
  const [messageTemplate, setMessageTemplate] = useState<string>(
    TRIGGER_META.customer_birthday.defaultTemplate || ""
  );

  const handleTriggerChange = (val: string) => {
    setTriggerType(val);
    const meta = TRIGGER_META[val];
    if (meta?.defaultTemplate) {
      setMessageTemplate(meta.defaultTemplate);
    }
  };

  const handleInsertVariable = (variable: string) => {
    setMessageTemplate((prev) => `${prev}${prev.endsWith(" ") || !prev ? "" : " "}${variable}`);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { toast.error("Dê um nome ao workflow."); return; }
    setIsSaving(true);
    try {
      const created = await createWorkflow({
        data: {
          title: title.trim(),
          description: description.trim() || null,
          triggerType: triggerType as any,
          sendTime: sendTime || "09:00",
          delayMinutes: Number(delayMinutes) || 0,
          messageTemplate: messageTemplate.trim() || null,
        },
      });
      toast.success("Fluxo automático criado com sucesso.");
      setWorkflows((prev) => [created, ...prev]);
      setIsCreateOpen(false);
      setTitle("");
      setDescription("");
      setTriggerType("customer_birthday");
      setSendTime("09:00");
      setDelayMinutes(0);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar workflow.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggle = async (wf: any) => {
    setLoadingId(wf.id);
    try {
      const isActive = wf.status === "active";
      await toggleWorkflowStatus({ data: { id: wf.id, active: !isActive } });
      setWorkflows((prev) =>
        prev.map((w) => w.id === wf.id ? { ...w, status: !isActive ? "active" : "inactive" } : w)
      );
      toast.success(isActive ? "Fluxo desativado." : "Fluxo ativado.");
    } catch {
      toast.error("Erro ao alterar status.");
    } finally {
      setLoadingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setLoadingId(id);
    try {
      await deleteWorkflow({ data: { id } });
      setWorkflows((prev) => prev.filter((w) => w.id !== id));
      toast.success("Fluxo removido.");
    } catch {
      toast.error("Erro ao deletar workflow.");
    } finally {
      setLoadingId(null);
    }
  };

  const activeCount = workflows.filter((w) => w.status === "active").length;
  const draftCount = workflows.filter((w) => w.status === "draft").length;

  const filteredWorkflows = useMemo(() => {
    const allowedTriggers = AUTOMATION_CONTEXT_META[activeContext]?.triggers ?? null;
    return workflows.filter((w) => {
      if (allowedTriggers && !allowedTriggers.includes(w.trigger_type)) return false;
      if (statusFilter === "active" && w.status !== "active") return false;
      if (statusFilter === "draft" && w.status !== "draft") return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const meta = TRIGGER_META[w.trigger_type] || TRIGGER_META.manual;
        const matchesTitle = (w.title || "").toLowerCase().includes(q);
        const matchesDesc = (w.description || "").toLowerCase().includes(q);
        const matchesTrigger = meta.label.toLowerCase().includes(q);
        if (!matchesTitle && !matchesDesc && !matchesTrigger) return false;
      }
      return true;
    });
  }, [workflows, activeContext, statusFilter, searchQuery]);

  return (
    <div className="w-full px-0 sm:px-4 md:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      {/* ── Contexto por Supermódulo ── */}
      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar pb-1"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
        {(Object.keys(AUTOMATION_CONTEXT_META) as AutomationContext[]).map((ctx) => {
          const isSelected = activeContext === ctx;
          return (
            <Button
              key={ctx}
              type="button"
              size="sm"
              variant={isSelected ? "default" : "outline"}
              onClick={() => setActiveContext(ctx)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold shrink-0 focus-visible:ring-2"
            >
              {AUTOMATION_CONTEXT_META[ctx].label}
            </Button>
          );
        })}
      </div>

      {/* ── Toolbar Canônica ── */}
      <WorkspaceCanonicalToolbar
        title={activeContext === "todos" ? "Automações" : `Automações · ${AUTOMATION_CONTEXT_META[activeContext].label}`}
        tabs={[
          { id: "all", label: "Todos", icon: List, count: workflows.length },
          { id: "active", label: "Ativos", icon: CheckCircle2, count: activeCount },
          { id: "draft", label: "Rascunhos", icon: Clock, count: draftCount },
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
        ]}
        activeTab={activeView === "dashboard" ? "dashboard" : statusFilter}
        onTabChange={(tabId) => {
          if (tabId === "dashboard") {
            setActiveView("dashboard");
          } else {
            setActiveView("operacao");
            setStatusFilter(tabId as "all" | "active" | "draft");
          }
        }}
        searchPlaceholder="Buscar workflow por título ou gatilho..."
        searchValue={activeView === "operacao" ? searchQuery : undefined}
        onSearchChange={activeView === "operacao" ? setSearchQuery : undefined}
        secondaryActions={[
          {
            label: isSeeding ? "Instalando..." : "Gatilhos Canônicos",
            icon: Zap,
            onClick: handleSeedCanonical,
            disabled: isSeeding,
            variant: "outline",
          },
          {
            label: "WhatsApp",
            icon: MessageSquare,
            onClick: () => router.navigate({ to: "/workspace/whatsapp/automacoes" }),
            variant: "outline",
          },
        ]}
        primaryAction={{
          label: "Novo Fluxo",
          icon: Plus,
          onClick: () => setIsCreateOpen(true),
        }}
      />

      {loadError && (
        <ErrorState
          title="Erro ao carregar automações"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      )}

      {activeView === "dashboard" ? (
        <>
          {/* ── KPIs ── */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-card rounded-lg border border-border/60 p-4 space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Total de Workflows
              </span>
              <div className="text-2xl font-black text-foreground">{workflows.length}</div>
            </div>
            <div className="bg-card rounded-lg border border-border/60 p-4 space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Ativos</span>
              <div className="text-2xl font-black text-success">{activeCount}</div>
            </div>
            <div className="bg-card rounded-lg border border-border/60 p-4 space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Rascunhos</span>
              <div className="text-2xl font-black text-warning-strong">{draftCount}</div>
            </div>
            <div className="bg-card rounded-lg border border-border/60 p-4 space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Execuções</span>
              <div className="text-2xl font-black text-foreground">
                {workflows.reduce((sum, w) => sum + (w.execution_count || 0), 0)}
              </div>
            </div>
          </div>

          {/* ── Preview Visual do Motor de Automação ── */}
          <div className="bg-card border border-border/50 p-8 rounded-lg space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-foreground">Construtor Visual de Automações</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Combine gatilhos, condições e ações para criar fluxos automáticos.
                </p>
              </div>
              <Badge variant="outline" className="text-xs font-bold uppercase px-3 py-1 gap-1 border-success/30 text-success bg-success/10">
                <Zap className="size-3 text-success" />
                Automação Ativa
              </Badge>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4 justify-center py-4">
              {WORKFLOW_PREVIEW_NODES.map((node, idx) => {
                const Icon = node.icon;
                const colors = [
                  "text-warning-strong bg-warning/10 border-warning/30",
                  "text-primary bg-primary/10 border-primary/30",
                  "text-success bg-success/10 border-success/30",
                  "text-primary bg-primary/10 border-primary/30",
                ];
                return (
                  <div key={node.id} className="flex flex-col sm:flex-row items-center gap-4">
                    <div
                      className={`p-4 rounded-lg border w-52 text-center space-y-2 ${colors[idx]} transition-transform duration-200 motion-reduce:transition-none hover:scale-105 cursor-default`}
                    >
                      <div className="flex items-center justify-center">
                        <Icon className="h-6 w-6" />
                      </div>
                      <h4 className="font-bold text-sm text-foreground">{node.label}</h4>
                      <Badge variant="outline" className="text-xs uppercase font-bold py-1 px-2">
                        {node.type}
                      </Badge>
                    </div>
                    {idx < WORKFLOW_PREVIEW_NODES.length - 1 && (
                      <ArrowRight className="h-5 w-5 text-muted-foreground rotate-90 sm:rotate-0 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        /* ── Lista de Workflows Reais ── */
        <div className="space-y-3">
          <h3 className="font-bold text-sm text-foreground px-1">Seus Workflows</h3>

          {filteredWorkflows.length === 0 ? (
            <EmptyState
              title="Nenhum workflow encontrado"
              description={
                workflows.length === 0
                  ? "Crie seu primeiro workflow para automatizar réguas de CRM, disparo de mensagens e integrações."
                  : "Nenhum workflow corresponde aos filtros selecionados."
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredWorkflows.map((wf: any) => {
              const meta = TRIGGER_META[wf.trigger_type] || TRIGGER_META.manual;
              const Icon = meta.icon;
              const isActive = wf.status === "active";
              const isLoading = loadingId === wf.id;
              const actionNode = Array.isArray(wf.nodes)
                ? wf.nodes.find((n: any) => n.type === "action") || wf.nodes[0]
                : null;
              const wfSendTime = actionNode?.config?.sendTime;
              const wfDelayMinutes = actionNode?.config?.delayMinutes;

              return (
                <div
                  key={wf.id}
                  className="bg-card rounded-lg border border-border/60 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 group hover:border-primary/30 transition-colors duration-200"
                >
                  <div className="flex items-center gap-4 sm:gap-4 min-w-0">
                    <div
                      className={`size-11 rounded-lg border flex items-center justify-center shrink-0 ${meta.color}`}
                    >
                      <Icon className="size-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-bold text-sm text-foreground truncate">{wf.title}</h4>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <Badge variant="outline" className="text-xs font-semibold px-2 py-0">
                          {meta.label}
                        </Badge>
                        <Badge
                          variant={isActive ? "default" : "secondary"}
                          className={`text-xs font-bold px-2 py-0 ${isActive ? "bg-success text-success-foreground" : ""}`}
                        >
                          {isActive ? "Ativo" : wf.status === "draft" ? "Rascunho" : "Inativo"}
                        </Badge>
                        {wfSendTime && (
                          <Badge variant="outline" className="text-xs font-mono px-2 py-0">
                            Disparo: {wfSendTime}
                          </Badge>
                        )}
                        {typeof wfDelayMinutes === "number" && wfDelayMinutes > 0 && (
                          <Badge variant="outline" className="text-xs font-mono px-2 py-0">
                            Delay: +{wfDelayMinutes}min
                          </Badge>
                        )}
                        {wf.execution_count > 0 && (
                          <span className="text-xs text-muted-foreground font-mono">
                            {wf.execution_count} execuções
                          </span>
                        )}
                        {wf.last_run_at && (
                          <span className="text-xs text-muted-foreground hidden sm:inline">
                            Última: {new Date(wf.last_run_at).toLocaleDateString("pt-BR")}
                          </span>
                        )}
                      </div>
                      {wf.description && (
                        <p className="text-xs text-muted-foreground mt-1 truncate">{wf.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t border-border/40 sm:border-0 w-full sm:w-auto">
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={isLoading || executingId === wf.id}
                      onClick={() => handleRunTest(wf)}
                      className="size-11 sm:size-9 rounded-lg text-primary hover:bg-primary/10 cursor-pointer min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                      title="Testar Fluxo Manualmente"
                    >
                      {executingId === wf.id ? (
                        <Clock className="size-4 animate-spin motion-reduce:animate-none text-primary" />
                      ) : (
                        <Play className="size-4 fill-primary/20 text-primary" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={isLoading || executingId === wf.id}
                      onClick={() => handleToggle(wf)}
                      className={`size-11 sm:size-9 rounded-lg cursor-pointer ${isActive ? "text-success" : "text-muted-foreground"} min-h-11 sm:min-h-0 min-w-11 sm:min-w-0`}
                      title={isActive ? "Desativar" : "Ativar"}
                    >
                      {isActive ? <ToggleRight className="size-5" /> : <ToggleLeft className="size-5" />}
                    </Button>
                    <CrudActionsMenu
                      entityName="Automação"
                      onToggleStatus={() => handleToggle(wf)}
                      statusLabel={isActive ? "Pausar Workflow" : "Ativar Workflow"}
                      onDelete={() => handleDelete(wf.id)}
                      deleteConfirmTitle={`Excluir automação "${wf.title || wf.name}"?`}
                      deleteConfirmDescription="Esta ação removerá permanentemente o gatilho, as condições e as ações automatizadas deste fluxo."
                      customActions={[
                        {
                          id: "execute-now",
                          label: "Disparar Teste Manual",
                          icon: Play,
                          onClick: () => handleRunTest(wf),
                          disabled: isLoading || executingId === wf.id,
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* ── Sheet: Criar Novo Workflow ── */}
      <Sheet open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <SheetContent side="right" size="wide" className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl flex flex-col justify-between overflow-y-auto overscroll-contain">
          <div>
            <SheetHeader className="pb-4">
              <SheetTitle>Novo Fluxo Automático</SheetTitle>
              <SheetDescription>
                Configure o gatilho, horário de envio, delay e template com variáveis dinâmicas.
              </SheetDescription>
            </SheetHeader>
            <form id="create-workflow-form" onSubmit={handleCreate} className="space-y-4 py-2">
              <div className="space-y-2">
                <Label className="text-xs">Nome do Fluxo</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Check-list Pré-Embarque D-7"
                  className="text-xs min-h-11"
                  required
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-2 sm:col-span-1">
                  <Label className="text-xs">Gatilho Disparador</Label>
                  <Select value={triggerType} onValueChange={handleTriggerChange}>
                    <SelectTrigger className="text-xs min-h-11">
                      <SelectValue placeholder="Selecione o gatilho..." />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(TRIGGER_META).map(([key, meta]) => {
                        const Icon = meta.icon;
                        return (
                          <SelectItem key={key} value={key} className="text-xs">
                            <div className="flex items-center gap-2">
                              <Icon className="size-4" />
                              {meta.label}
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Horário de Envio</Label>
                  <Input
                    type="time"
                    value={sendTime}
                    onChange={(e) => setSendTime(e.target.value)}
                    className="text-xs min-h-11"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Delay após Evento (minutos)</Label>
                  <Input
                    type="number"
                    min={0}
                    step={5}
                    value={delayMinutes}
                    onChange={(e) => setDelayMinutes(Number(e.target.value))}
                    className="text-xs min-h-11"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <Label className="text-xs">Template da Mensagem WhatsApp</Label>
                  <div className="flex flex-wrap gap-2">
                    {DYNAMIC_VARIABLES.map((v) => (
                      <Button
                        key={v}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleInsertVariable(v)}
                        className="min-h-11 px-3 text-xs font-mono"
                      >
                        {v}
                      </Button>
                    ))}
                  </div>
                </div>
                <Textarea
                  value={messageTemplate}
                  onChange={(e) => setMessageTemplate(e.target.value)}
                  placeholder="Olá {nome}, sua viagem para {destino} em {data_viagem} às {hora} está confirmada. Acesse: {link_dossie}"
                  rows={3}
                  className="text-xs font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Descrição Interna (opcional)</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Descreva o objetivo deste workflow para sua equipe..."
                  rows={2}
                  className="text-xs"
                />
              </div>
            </form>
          </div>
          <SheetFooter className="pt-4 border-t border-border/40">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateOpen(false)}
              className="text-xs min-h-11"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="create-workflow-form"
              variant="outline"
              disabled={isSaving}
              className="text-xs font-bold min-h-11 border-primary/40 text-primary hover:bg-primary/10"
            >
              {isSaving ? "Criando..." : "Criar Workflow"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
