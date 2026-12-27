import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { openOrCreateWhatsAppThreadForLead, listWhatsAppThreadsForLeadPicker } from "@/services/chat-quick-actions.functions";
import { useEffect, useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, Search, Plus, Phone, Mail, ArrowUpRight, TrendingUp, MessageCircle, ExternalLink, ChevronRight, Filter, DollarSign, Kanban, CheckCircle2, Clock, Building2, Tag, MoreHorizontal, X, Globe, Share2, Brain, Calendar, Navigation, EyeOff, BarChart3, Headphones, ShieldCheck, UserCheck, Inbox, Palette, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { CrmDashboardView } from "@/components/workspace/crm/crm-dashboard-view";
import { StorePersonasMatrix } from "@/components/workspace/crm/store-personas-matrix";
import { WhatsAppLeadsInbox } from "@/components/workspace/crm/whatsapp-leads-inbox";
import { RotaryQueueView } from "@/components/workspace/crm/rotary-queue-view";
import { FieldRoutesView } from "@/components/workspace/crm/field-routes-view";
import { CrmLeadsListView } from "@/components/workspace/crm/crm-leads-list-view";
import { CrmLeadsCalendarView } from "@/components/workspace/crm/crm-leads-calendar-view";
import { listCustomers, listLeads, updateLeadStatus, promoteLeadToCustomer, persistLeadMove, updateLeadDetails, ignoreLeadInCommercialFunnel, restoreLead, archiveLead, listArchivedLeads, deduplicateAndLinkLead, getLeadStats } from "@/services/crm.functions";
import { listStorePersonasOverview } from "@/services/ai-persona.functions";
import { IgnoredCommercialContactsDrawer } from "@/components/workspace/kanban/ignored-commercial-contacts-drawer";
import { CommercialOmnichannelInboxSheet } from "@/components/workspace/crm/commercial-omnichannel-inbox-sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TaskCardCoverPicker } from "@/components/tasks/task-card-cover-picker";
import { normalizeTaskCardCover, type TaskCardCover } from "@/lib/tasks/card-appearance";
import { formatKanbanActionError } from "@/lib/niches/kanban-niche-taxonomy";
import { toast } from "sonner";
import { getDashboardData } from "@/services/dashboard.functions";
import { getEntityUnifiedTimeline } from "@/services/domain-events.functions";
import { NicheKanbanBoard, NicheKanbanCardData } from "@/components/workspace/kanban/niche-kanban-board";
import { AdvancedLeadTagsPicker } from "@/components/tourism/crm/advanced-lead-tags-picker";
import { LeadRemindersManager } from "@/components/tourism/crm/lead-reminders-manager";
import { UnifiedEntityTimeline } from "@/components/workspace/timeline/unified-entity-timeline";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useNicheTaxonomy } from "@/hooks/use-niche-taxonomy";
import { useWorkspaceStore } from "@/components/workspace/workspace-store-context";
import { shouldShowGpsRoutesTab } from "@/lib/booking/home-service-rules";
import { NicheId } from "@/lib/niches/niche-manifest";
import { formatMoney } from "@/lib/money";
import { trackAndOpenWhatsApp } from "@/lib/whatsapp";
import { EmptyState, ErrorState } from "@/components/state/states";
import { buildEntityTraceHash, CustomerIdentityTagPill } from "@/lib/entity-trace-hash";
import { StatefulNavIcon } from "@/components/ui/stateful-nav-icon";
import { HiddenRawIntentDisclosure } from "@/components/tourism/shared/hidden-raw-intent-disclosure";
import { TravelLeadQualificationSheet } from "@/components/tourism/travel-qualification-and-signers-sheet";
import {
  looksLikeRawImportedTranscript,
  sanitizeKanbanLeadDestination,
  sanitizeKanbanLeadTitle,
} from "@/lib/travel/lead-display-sanitizer";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/workspace/crm")({
  head: () => ({
    meta: [{ title: "CRM | Workspace Waesy" }],
  }),
  validateSearch: (raw: Record<string, unknown>) => ({
    tab: typeof raw.tab === "string" ? raw.tab : undefined,
    search: typeof raw.search === "string" ? raw.search : undefined,
  }),
  loader: async () => {
    try {
      const [customers, dashboardMetrics] = await Promise.all([
        listCustomers({ data: { status: "all" } }),
        getDashboardData(),
      ]);
      return {
        initialCustomers: customers || [],
        dashboardMetrics,
        loadError: null as string | null,
      };
    } catch (err: any) {
      console.error("[loader:workspace.crm] Loader error:", err);
      return {
        initialCustomers: [],
        dashboardMetrics: null,
        loadError: err?.message || "Não foi possível carregar os contatos do CRM.",
      };
    }
  },
  component: WorkspaceCrmPage,
});

export default function WorkspaceCrmPage() {
  const loaderData = (Route.useLoaderData() as any) || {};
  const initialCustomers = loaderData.initialCustomers || [];
  const dashboardMetrics = loaderData.dashboardMetrics || null;
  const loadError = loaderData.loadError || null;
  const router = useRouter();
  const navigate = useNavigate();
  const routeSearch = (Route.useSearch as any)?.() || {};
  const queryClient = useQueryClient();
  const activeStore = useWorkspaceStore();
  const { nicheId: activeNicheId } = useNicheTaxonomy(activeStore);
  const showGpsRoutes = useMemo(
    () =>
      shouldShowGpsRoutesTab({
        store: activeStore,
        storeSettings: activeStore?.settings,
        nicheId: activeNicheId,
      }),
    [activeStore, activeNicheId],
  );
  const [threadPickerOpen, setThreadPickerOpen] = useState(false);
  const [threadQuery, setThreadQuery] = useState("");
  const [threadResults, setThreadResults] = useState<any[]>([]);
  const [isLoadingThreads, setIsLoadingThreads] = useState(false);
  const [isOpeningWhatsApp, setIsOpeningWhatsApp] = useState(false);
  const [archivedSheetOpen, setArchivedSheetOpen] = useState(false);
  const [qualificationSheetOpen, setQualificationSheetOpen] = useState(false);
  const [dedupingLeadId, setDedupingLeadId] = useState<string | null>(null);

  const [search, setSearch] = useState(() => String(routeSearch?.search || ""));
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<"dashboard" | "clientes" | "funil" | "personas" | "whatsapp" | "rotas">(() => {
    const t = String(routeSearch?.tab || "").trim();
    if (t === "rotary") return "funil";
    if (["dashboard", "clientes", "funil", "personas", "whatsapp", "rotas"].includes(t)) {
      return t as any;
    }
    return "clientes";
  });
  const [funilViewMode, setFunilViewMode] = useState<"kanban" | "lista" | "calendario" | "rotary">(() => {
    return String(routeSearch?.tab || "").trim() === "rotary" ? "rotary" : "kanban";
  });
  const [rotaryAddTrigger, setRotaryAddTrigger] = useState(0);

  useEffect(() => {
    const nextTab = String(routeSearch?.tab || "").trim();
    if (nextTab === "rotary") {
      setActiveTab("funil");
      setFunilViewMode("rotary");
    } else if (["dashboard", "clientes", "funil", "personas", "whatsapp", "rotas"].includes(nextTab)) {
      if (nextTab === "rotas" && !showGpsRoutes) {
        setActiveTab("clientes");
      } else {
        setActiveTab(nextTab as any);
      }
    }
    if (routeSearch?.search !== undefined) {
      setSearch(String(routeSearch.search || ""));
    }
  }, [routeSearch?.tab, routeSearch?.search, showGpsRoutes]);

  useEffect(() => {
    if (activeTab === "rotas" && !showGpsRoutes) {
      setActiveTab("clientes");
    }
  }, [activeTab, showGpsRoutes]);
  const [isIgnoredDrawerOpen, setIsIgnoredDrawerOpen] = useState(false);
  const [isInboxSheetOpen, setIsInboxSheetOpen] = useState(false);

  const { data: leadStats } = useQuery<any>({
    queryKey: ["workspace-crm-lead-stats"],
    queryFn: () => getLeadStats(),
    staleTime: 60_000,
  });

  const { data: dashboardPersonaOverview } = useQuery<any>({
    queryKey: ["workspace-crm-dashboard-personas"],
    queryFn: () => listStorePersonasOverview({ data: { intent: "all", buyingStage: "all", limit: 20 } }),
    enabled: activeTab === "dashboard",
    staleTime: 60_000,
  });

  const { data: archivedLeads = [], isLoading: loadingArchivedLeads, refetch: refetchArchivedLeads } = useQuery<any[]>({
    queryKey: ["workspace-crm-archived-leads"],
    queryFn: () => listArchivedLeads(),
    enabled: archivedSheetOpen,
  });

  const handleOpenWhatsAppForLead = async (leadId: string, explicitThreadId?: string) => {
    setIsOpeningWhatsApp(true);
    try {
      const res = await openOrCreateWhatsAppThreadForLead({
        data: {
          leadId,
          ...(explicitThreadId ? { threadId: explicitThreadId } : {}),
        },
      });
      toast.success(res.created ? "Conversa WhatsApp iniciada e vinculada ao lead!" : "Conversa WhatsApp vinculada!");
      setSelectedEntity(null);
      setThreadPickerOpen(false);
      if (typeof window !== "undefined") {
        const params = new URLSearchParams();
        if (res.threadId) params.set("threadId", String(res.threadId));
        if (leadId) params.set("leadId", String(leadId));
        const qs = params.toString();
        window.open(`/workspace/atendimento/chat${qs ? `?${qs}` : ""}`, "_blank", "noopener,noreferrer");
      } else {
        await navigate({
          to: "/workspace/atendimento/chat",
          search: { threadId: res.threadId, leadId },
        });
      }
    } catch (err: any) {
      toast.error(err?.message || "Nao foi possivel abrir ou vincular conversa WhatsApp.");
    } finally {
      setIsOpeningWhatsApp(false);
    }
  };

  const loadWhatsAppThreadsForPicker = async (q: string) => {
    setIsLoadingThreads(true);
    try {
      const rows = await listWhatsAppThreadsForLeadPicker({ data: { query: q.trim() || undefined, limit: 20 } });
      setThreadResults(rows || []);
    } catch {
      setThreadResults([]);
    } finally {
      setIsLoadingThreads(false);
    }
  };

  const [selectedEntity, setSelectedEntity] = useState<{ id: string; name: string; type: "lead" | "customer" } | null>(null);

  const { data: customers = initialCustomers } = useQuery({
    queryKey: ["workspace-crm-customers", statusFilter, channelFilter],
    queryFn: () => listCustomers({ data: { status: statusFilter, channel: channelFilter } }),
    initialData: initialCustomers,
  });

  const { data: leads = [], refetch: refetchLeads } = useQuery({
    queryKey: ["workspace-crm-leads"],
    queryFn: () => listLeads(),
    enabled: activeTab === "funil" || activeTab === "dashboard",
  });

  const { data: timelineEvents = [], isLoading: isLoadingTimeline } = useQuery({
    queryKey: ["workspace-entity-timeline", selectedEntity?.type, selectedEntity?.id],
    queryFn: () =>
      selectedEntity
        ? getEntityUnifiedTimeline({ data: { entityType: selectedEntity.type, entityId: selectedEntity.id } })
        : Promise.resolve([]),
    enabled: !!selectedEntity,
  });

  const kanbanItems: NicheKanbanCardData[] = useMemo(() => {
    return (leads as any[]).map((l: any) => ({
      id: l.id,
      title:
        l.title && !looksLikeRawImportedTranscript(l.title)
          ? l.title
          : sanitizeKanbanLeadTitle(l.full_name, l.phone),
      status: l.status || "new",
      pipeline_stage: l.pipeline_stage || null,
      value: (l.estimated_value_cents || 0) / 100,
      contactName: sanitizeKanbanLeadTitle(l.full_name, l.phone),
      contactPhone: l.phone,
      tags: l.tags || [],
      followUpAt: l.follow_up_at || null,
      source: l.source || l.lead_source_detail || null,
      cardCover: l.card_cover || l.custom_fields?.card_cover || null,
      custom_fields: l.custom_fields || null,
      metadata: {
        ...(l.custom_fields || {}),
        follow_up_at: l.follow_up_at,
        source: l.source || l.lead_source_detail,
      },
    }));
  }, [leads]);

  const selectedLead = useMemo(() => {
    return selectedEntity?.type === "lead" ? (leads as any[]).find((l: any) => l.id === selectedEntity.id) : null;
  }, [selectedEntity, leads]);

  const handleTransitionLead = async (leadId: string, nextStatus: string) => {
    // Atualização otimista imediata no cache do React Query (0ms)
    const prevLeads = queryClient.getQueryData<any[]>(["workspace-crm-leads"]) || [];
    queryClient.setQueryData<any[]>(["workspace-crm-leads"], (old) => {
      if (!Array.isArray(old)) return old;
      return old.map((l) =>
        l.id === leadId
          ? {
              ...l,
              status: nextStatus,
              pipeline_stage: nextStatus,
              custom_fields: {
                ...(l.custom_fields && typeof l.custom_fields === "object" ? l.custom_fields : {}),
                kanban_stage_key: nextStatus,
              },
            }
          : l,
      );
    });

    try {
      await persistLeadMove({
        data: {
          leadId,
          toStatus: nextStatus,
          reorderedIds: [],
        },
      });
    } catch (err: any) {
      queryClient.setQueryData(["workspace-crm-leads"], prevLeads);
      toast.error(formatKanbanActionError(err, "Não foi possível mover o card no funil."));
    } finally {
      queryClient.invalidateQueries({ queryKey: ["workspace-crm-leads"] });
    }
  };

  const handleIgnoreLeadInCrm = async (leadId: string) => {
    const prevLeads = queryClient.getQueryData<any[]>(["workspace-crm-leads"]) || [];
    const target = prevLeads.find((l: any) => l.id === leadId);
    queryClient.setQueryData<any[]>(["workspace-crm-leads"], (old) =>
      Array.isArray(old) ? old.filter((l) => l.id !== leadId) : old,
    );
    try {
      await ignoreLeadInCommercialFunnel({
        data: { leadId, scope: "ignored", reason: "Ignorado no funil CRM", suppressContactCapture: true },
      });
      toast.success(`${target?.full_name || "Contato"} ocultado do funil comercial.`, {
        action: {
          label: "Desfazer",
          onClick: () => {
            void restoreLead({ data: { leadId } }).then(() => {
              void refetchLeads();
              queryClient.invalidateQueries({ queryKey: ["ignored-commercial-contacts"] });
            });
          },
        },
      });
      queryClient.invalidateQueries({ queryKey: ["ignored-commercial-contacts"] });
    } catch (err: any) {
      queryClient.setQueryData(["workspace-crm-leads"], prevLeads);
      toast.error(err?.message || "Não foi possível ocultar o contato.");
    } finally {
      queryClient.invalidateQueries({ queryKey: ["workspace-crm-leads"] });
    }
  };

  const filteredCustomers = useMemo(() => {
    let list = customers;
    if (channelFilter !== "all") {
      list = list.filter((c: any) => (c.channel || "").toLowerCase() === channelFilter.toLowerCase());
    }
    if (tagFilter !== "all") {
      list = list.filter((c: any) =>
        Array.isArray(c.tags) && c.tags.some((tg: string) => tg.toLowerCase() === tagFilter.toLowerCase()),
      );
    }
    if (!search.trim()) return list;
    const q = search.toLowerCase();
    return list.filter(
      (c: any) =>
        (c.fullName || c.name || c.full_name || "").toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q) ||
        c.phone?.includes(q) ||
        c.document?.includes(q) ||
        c.city?.toLowerCase().includes(q) ||
        buildEntityTraceHash("customer", c.id || c.phone).toLowerCase().includes(q) ||
        (Array.isArray(c.tags) && c.tags.some((tg: string) => tg.toLowerCase().includes(q)))
    );
  }, [customers, search, channelFilter, tagFilter]);

  const metrics = useMemo(() => {
    const total = customers.length;
    const active = customers.filter((c: any) => c.status === "active").length;
    const totalLtvCents = customers.reduce((acc: number, c: any) => acc + Number(c.ltvCents ?? c.total_spent_cents ?? 0), 0);
    const avgTicketCents = total > 0 ? Math.round(totalLtvCents / total) : 0;
    return {
      total,
      active,
      totalLtvCents,
      avgTicketCents,
      newCustomers30d: dashboardMetrics?.newCustomers30d ?? 0,
    };
  }, [customers, dashboardMetrics]);

  const activeFiltersCount =
    (statusFilter !== "all" ? 1 : 0) +
    (channelFilter !== "all" ? 1 : 0) +
    (tagFilter !== "all" ? 1 : 0);

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState
          title="Erro ao carregar CRM"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "w-full flex-1 flex flex-col min-h-0 px-0 animate-in fade-in duration-200",
        activeTab === "funil" && funilViewMode === "kanban"
          ? "sm:h-full min-h-0 sm:overflow-hidden gap-2"
          : "w-full space-y-4"
      )}
    >
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "clientes", label: "Clientes", icon: Users, count: metrics.total },
          { id: "whatsapp", label: "Inbox", icon: MessageCircle },
          { id: "personas", label: "Personas", icon: Brain },
          ...(showGpsRoutes
            ? [{ id: "rotas", label: "Rotas GPS", icon: Navigation }]
            : []),
          { id: "funil", label: "Funil", icon: Kanban, count: leadStats?.total },
        ]}
        activeTab={activeTab}
        onTabChange={(tabId) => setActiveTab(tabId as any)}
        viewModes={
          activeTab === "funil"
            ? [
                { id: "kanban", label: "Kanban", icon: Kanban },
                { id: "lista", label: "Lista", icon: List },
                { id: "calendario", label: "Calendário", icon: Calendar },
                { id: "rotary", label: "Dia a Dia", icon: Clock },
              ]
            : undefined
        }
        activeViewMode={activeTab === "funil" ? funilViewMode : undefined}
        onViewModeChange={
          activeTab === "funil" ? (mode) => setFunilViewMode(mode as any) : undefined
        }
        onOpenDashboard={() => setActiveTab(activeTab === "dashboard" ? "clientes" : "dashboard")}
        dashboardLabel={activeTab === "dashboard" ? "Clientes" : "Métricas"}
        searchValue={
          activeTab === "clientes" || activeTab === "funil"
            ? search
            : undefined
        }
        onSearchChange={
          activeTab === "clientes" || activeTab === "funil"
            ? setSearch
            : undefined
        }
        searchPlaceholder={
          activeTab === "funil" && funilViewMode === "rotary"
            ? "Buscar cliente, tel. ou cidade..."
            : "Buscar por nome, telefone, email..."
        }
        filters={
          activeTab === "clientes"
            ? [
                {
                  id: "status",
                  label: "Status",
                  value: statusFilter,
                  defaultValue: "all",
                  options: [
                    { label: "Todos os Status", value: "all" },
                    { label: "Apenas Ativos", value: "active" },
                    { label: "Inativos", value: "inactive" },
                  ],
                  onChange: (val) => setStatusFilter(val as any),
                },
                {
                  id: "channel",
                  label: "Canal",
                  value: channelFilter,
                  defaultValue: "all",
                  options: [
                    { label: "Todos os Canais", value: "all" },
                    { label: "WhatsApp", value: "whatsapp" },
                    { label: "Balcão / Direto", value: "direct" },
                    { label: "Site / E-commerce", value: "site" },
                    { label: "Indicação", value: "indicacao" },
                    { label: "Instagram", value: "instagram" },
                  ],
                  onChange: (val) => setChannelFilter(val),
                },
              ]
            : undefined
        }
        secondaryActions={
          activeTab === "funil"
            ? [
                ...(funilViewMode === "rotary"
                  ? [
                      {
                        label: "Novo Lead",
                        icon: Plus,
                        onClick: () => void navigate({ to: "/workspace/comercial" }),
                      },
                    ]
                  : []),
                {
                  label: "Funil Completo",
                  icon: ArrowUpRight,
                  onClick: () => void navigate({ to: "/workspace/comercial" }),
                },
                {
                  label: "Inbox",
                  icon: Inbox,
                  onClick: () => setIsInboxSheetOpen(true),
                },
                {
                  label: "Arquivados",
                  icon: Clock,
                  onClick: () => setArchivedSheetOpen(true),
                },
                {
                  label: "Ignorados & Equipe",
                  icon: EyeOff,
                  onClick: () => setIsIgnoredDrawerOpen(true),
                },
              ]
            : activeTab === "clientes"
            ? [
                {
                  label: "Base Completa",
                  icon: Users,
                  onClick: () => void navigate({ to: "/workspace/clientes", search: { novo: undefined, search: undefined, status: undefined } }),
                },
              ]
            : undefined
        }
        primaryAction={
          activeTab === "clientes"
            ? {
                label: "Novo Cliente",
                icon: Plus,
                onClick: () => void navigate({ to: "/workspace/clientes", search: { novo: true } as any }),
              }
            : activeTab === "funil"
            ? funilViewMode === "rotary"
              ? {
                  label: "Adicionar Cliente",
                  icon: Plus,
                  onClick: () => setRotaryAddTrigger((n) => n + 1),
                }
              : {
                  label: "Novo Lead",
                  icon: Plus,
                  onClick: () => void navigate({ to: "/workspace/comercial" }),
                }
            : undefined
        }
      />

      {activeTab === "dashboard" ? (
        <CrmDashboardView
          customers={customers}
          leads={leads as any[]}
          leadStats={leadStats}
          newCustomers30d={metrics.newCustomers30d}
          personaOverview={dashboardPersonaOverview}
          onNavigateTab={(tab) => {
            if (tab === "rotary") {
              setActiveTab("funil");
              setFunilViewMode("rotary");
            } else {
              setActiveTab(tab as any);
            }
          }}
        />
      ) : activeTab === "funil" ? (
        funilViewMode === "rotary" ? (
          <RotaryQueueView
            externalSearch={search}
            hideInternalHeader={true}
            addModalOpenTrigger={rotaryAddTrigger}
            onOpenCustomer={(cust) =>
              setSelectedEntity({ id: cust.id, name: cust.name, type: "customer" })
            }
          />
        ) : funilViewMode === "lista" ? (
          <CrmLeadsListView
            leads={kanbanItems}
            search={search}
            onSelectLead={(item) =>
              setSelectedEntity({ id: item.id, name: item.title, type: "lead" })
            }
          />
        ) : funilViewMode === "calendario" ? (
          <CrmLeadsCalendarView
            leads={kanbanItems}
            search={search}
            onSelectLead={(item) =>
              setSelectedEntity({ id: item.id, name: item.title, type: "lead" })
            }
          />
        ) : (
          <div className="flex-1 flex flex-col min-h-0 sm:overflow-hidden pt-2 gap-2">
            <NicheKanbanBoard
              nicheId={(activeNicheId as NicheId) || "generic"}
              entity="lead"
              items={kanbanItems}
              onTransitionStatus={handleTransitionLead}
              onIgnoreItem={(item) => void handleIgnoreLeadInCrm(item.id)}
              onCardClick={(item) =>
                setSelectedEntity({ id: item.id, name: item.title, type: "lead" })
              }
            />
          </div>
        )
      ) : activeTab === "personas" ? (
        <StorePersonasMatrix />
      ) : activeTab === "whatsapp" ? (
        <WhatsAppLeadsInbox />
      ) : activeTab === "rotas" ? (
        <FieldRoutesView
          onOpenCustomer={(cust) =>
            setSelectedEntity({ id: cust.id, name: cust.name, type: "customer" })
          }
        />
      ) : (
        <>
          {/* ── Tabela / Listagem de Clientes (Superfície Operacional Limpa) ── */}
          {filteredCustomers.length === 0 ? (
            <EmptyState
              icon={Users}
              title={search || activeFiltersCount > 0 ? "Nenhum contato encontrado" : "Nenhum cliente cadastrado ainda"}
              description={
                search || activeFiltersCount > 0
                  ? "Tente buscar com outro termo ou redefinir os filtros."
                  : "Use o botão Novo Cliente na barra superior para cadastrar ou importe sua base."
              }
            />
          ) : (
        <div className="rounded-lg border border-border/60 bg-card overflow-hidden">
          {/* Visualização Mobile: WhatsApp List Edge-to-Edge (< 640px) */}
          <div className="sm:hidden divide-y divide-border/40">
            {filteredCustomers.map((customer: any) => {
              const phoneDigits = customer.phone ? customer.phone.replace(/\D/g, "") : "";
              return (
                <div key={customer.id} className="p-4 flex items-center justify-between gap-3 hover:bg-muted/10 transition-colors">
                  <Link
                    to="/workspace/clientes/$id"
                    params={{ id: customer.id }}
                    className="flex items-center gap-3 min-w-0 flex-1"
                  >
                    <div className="size-11 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                      {(customer.fullName || customer.name || customer.full_name || "C").charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-sm text-foreground truncate">
                          {customer.fullName || customer.name || customer.full_name || "Cliente sem nome"}
                        </p>
                        {customer.status === "active" && (
                          <span className="size-2 rounded-full bg-success shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
                        <span className="font-mono text-foreground font-semibold">
                          {formatMoney(Number(customer.ltvCents ?? customer.total_spent_cents ?? 0))}
                        </span>
                        <span>•</span>
                        <span className="capitalize truncate">{customer.channel || "Direto"}</span>
                      </div>
                    </div>
                  </Link>

                  <div className="flex items-center gap-2 shrink-0">
                    {phoneDigits && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          trackAndOpenWhatsApp(
                            phoneDigits,
                            `Olá, ${customer.fullName || customer.name || customer.full_name || ""}! Como posso ajudar você hoje?`
                          )
                        }
                        className="size-11 p-0 rounded-lg text-success hover:text-success hover:bg-success/10 cursor-pointer"
                        title="WhatsApp"
                      >
                        <MessageCircle className="size-5" />
                      </Button>
                    )}
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="size-11 p-0 rounded-lg cursor-pointer"
                    >
                      <Link to="/workspace/clientes/$id" params={{ id: customer.id }}>
                        <ChevronRight className="size-4" />
                      </Link>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Visualização Desktop: Tabela de Alta Densidade (>= 640px) */}
          <div className="hidden sm:block overflow-x-auto scroll-area">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/30 border-b border-border/40 text-xs uppercase tracking-wider text-muted-foreground font-mono">
                <tr>
                  <th className="py-3 px-4 font-bold">Cliente</th>
                  <th className="py-3 px-4 font-bold hidden sm:table-cell">Contato</th>
                  <th className="py-3 px-4 font-bold hidden md:table-cell">Status</th>
                  <th className="py-3 px-4 font-bold hidden lg:table-cell">Canal</th>
                  <th className="py-3 px-4 font-bold text-right">Total em Compras</th>
                  <th className="py-3 px-4 font-bold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {filteredCustomers.map((customer: any) => {
                  const phoneDigits = customer.phone ? customer.phone.replace(/\D/g, "") : "";
                  return (
                    <tr key={customer.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-4 px-4">
                        <Link
                          to="/workspace/clientes/$id"
                          params={{ id: customer.id }}
                          className="flex items-center gap-3 group"
                        >
                          <CustomerIdentityTagPill
                            name={customer.fullName || customer.name || customer.full_name || "Cliente sem nome"}
                            avatarUrl={customer.avatar_url || null}
                            traceHash={buildEntityTraceHash("customer", customer.id || customer.phone)}
                            subtitle={customer.document || undefined}
                          />
                        </Link>
                      </td>

                      <td className="py-4 px-4 hidden sm:table-cell">
                        <div className="space-y-1">
                          {customer.phone && (
                            <p className="text-xs font-mono text-foreground">{customer.phone}</p>
                          )}
                          {customer.email && (
                            <p className="text-xs text-muted-foreground truncate max-w-44">
                              {customer.email}
                            </p>
                          )}
                          {!customer.phone && !customer.email && (
                            <span className="text-xs text-muted-foreground/60">—</span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-4 hidden md:table-cell">
                        <Badge
                          variant={customer.status === "active" ? "default" : "secondary"}
                          className="text-xs font-mono capitalize"
                        >
                          {customer.status === "active" ? "Ativo" : customer.status || "Pendente"}
                        </Badge>
                      </td>

                      <td className="py-4 px-4 hidden lg:table-cell">
                        <span className="text-xs text-muted-foreground capitalize">
                          {customer.channel || "Direto"}
                        </span>
                      </td>

                      <td className="py-4 px-4 text-right">
                        <span className="font-mono font-bold text-foreground text-xs">
                          {formatMoney(Number(customer.ltvCents ?? customer.total_spent_cents ?? 0))}
                        </span>
                      </td>

                      <td className="py-4 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {phoneDigits && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                trackAndOpenWhatsApp(
                                  phoneDigits,
                                  `Olá, ${customer.fullName || customer.name || customer.full_name || ""}! Como posso ajudar você hoje?`
                                )
                              }
                              className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-success hover:text-success hover:bg-success/10 cursor-pointer"
                              title="Conversar no WhatsApp"
                            >
                              <MessageCircle className="size-4" />
                            </Button>
                          )}

                          
                          {phoneDigits && (
                            <Button
                              asChild
                              variant="ghost"
                              size="sm"
                              className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-primary hover:text-primary hover:bg-primary/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              title="Atender no SAC"
                            >
                              <Link
                                to="/workspace/atendimento/chat"
                                search={{ search: customer.phone || customer.fullName || customer.name || customer.full_name || undefined, threadId: undefined }}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <Headphones className="size-4" />
                              </Link>
                            </Button>
                          )}

                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer"
                          >
                            <Link to="/workspace/clientes/$id" params={{ id: customer.id }}>
                              <span>Ficha</span>
                              <ChevronRight className="size-3" />
                            </Link>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
      )}

      {/* ── Sheet Lateral de Inspeção e Timeline 360 (P36 / P47) ── */}
      <Sheet open={!!selectedEntity} onOpenChange={(open) => !open && setSelectedEntity(null)}>
        <SheetContent side="right" size="wide" className="w-full sm:max-w-2xl p-0 flex flex-col">
          <SheetHeader className="p-6 border-b border-border/40">
            <div className="flex items-center justify-between">
              <SheetTitle className="text-base font-bold text-foreground">
                {selectedEntity?.name}
              </SheetTitle>
              <Badge variant="outline" className="text-xs font-semibold">
                {selectedEntity?.type === "lead" ? "Oportunidade" : "Cliente"}
              </Badge>
            </div>
            <SheetDescription className="text-xs text-muted-foreground">
              {selectedEntity?.type === "lead"
                ? "Ciclo comercial e conversão de oportunidade"
                : "Histórico consolidado do cliente e timeline"}
            </SheetDescription>
          </SheetHeader>

          {/* Quick Actions & Details para Leads */}
          {selectedLead && (
            <div className="p-4 border-b border-border/30 bg-muted/20 space-y-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                {selectedLead.phone && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Phone className="size-3.5 text-primary" />
                    <span>{selectedLead.phone}</span>
                  </div>
                )}
                {selectedLead.destination && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Globe className="size-3.5 text-primary shrink-0" />
                    <span className="line-clamp-2">
                      {sanitizeKanbanLeadDestination(selectedLead.destination, selectedLead.destination_tags)}
                    </span>
                  </div>
                )}
                {selectedLead.estimated_value_cents ? (
                  <div className="flex items-center gap-2 text-muted-foreground col-span-2">
                    <DollarSign className="size-3.5 text-primary" />
                    <span>Valor Estimado: {formatMoney(selectedLead.estimated_value_cents || 0)}</span>
                  </div>
                ) : null}
              </div>

              <HiddenRawIntentDisclosure
                rawText={
                  selectedLead.raw_intent_markdown ||
                  selectedLead.custom_fields?.raw_intent_markdown ||
                  (looksLikeRawImportedTranscript(selectedLead.notes) ? selectedLead.notes : null)
                }
              />

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  disabled={isOpeningWhatsApp}
                  onClick={() => void handleOpenWhatsAppForLead(selectedLead.id)}
                  className="flex-1 text-xs h-11 min-h-11 gap-2 cursor-pointer"
                >
                  <MessageCircle className="size-4" />
                  <span>{isOpeningWhatsApp ? "Abrindo..." : "Atender no WhatsApp"}</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const nextOpen = !threadPickerOpen;
                    setThreadPickerOpen(nextOpen);
                    if (nextOpen) void loadWhatsAppThreadsForPicker(threadQuery);
                  }}
                  className="text-xs h-11 min-h-11 gap-2 cursor-pointer"
                >
                  <Share2 className="size-3.5" />
                  <span>{threadPickerOpen ? "Fechar Vinculo" : "Vincular Chat"}</span>
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  className="text-xs h-11 min-h-11 gap-2"
                  asChild
                >
                  <Link
                    to="/workspace/turismo/propostas"
                    search={{
                      new: true,
                      leadId: selectedLead.id,
                      clientName: selectedLead.full_name || selectedLead.title || "",
                      phone: selectedLead.phone || "",
                      destination: selectedLead.destination || "",
                    } as any}
                  >
                    <ArrowUpRight className="size-3.5" />
                    Gerar Proposta
                  </Link>
                </Button>

                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="text-xs h-11 min-h-11 gap-2 cursor-pointer"
                    >
                      <Palette className="size-3.5 text-primary" />
                      <span>
                        {normalizeTaskCardCover(
                          selectedLead.card_cover || selectedLead.custom_fields?.card_cover,
                        )
                          ? "Capa ativa"
                          : "Capa"}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 p-3">
                    <TaskCardCoverPicker
                      storeId={String(
                        selectedLead.store_id ||
                          (dashboardMetrics as any)?.store?.id ||
                          "",
                      )}
                      value={normalizeTaskCardCover(
                        selectedLead.card_cover || selectedLead.custom_fields?.card_cover,
                      )}
                      onChange={async (nextCover: TaskCardCover | null) => {
                        try {
                          await updateLeadDetails({
                            data: {
                              leadId: selectedLead.id,
                              custom_fields: {
                                ...(selectedLead.custom_fields || {}),
                                card_cover: nextCover,
                              },
                            } as any,
                          });
                          toast.success(nextCover ? "Capa do card salva" : "Capa removida");
                          void refetchLeads();
                        } catch (err: any) {
                          toast.error(err?.message || "Erro ao salvar capa do card");
                        }
                      }}
                    />
                  </PopoverContent>
                </Popover>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="text-xs h-11 min-h-11 gap-2 cursor-pointer"
                  onClick={() => setQualificationSheetOpen(true)}
                >
                  <Globe className="size-3.5" />
                  <span>Qualificar Viagem</span>
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  className="text-xs h-11 min-h-11 gap-2"
                  disabled={dedupingLeadId === selectedLead.id}
                  onClick={async () => {
                    setDedupingLeadId(selectedLead.id);
                    try {
                      await deduplicateAndLinkLead({ data: { leadId: selectedLead.id } });
                      toast.success("Lead deduplicado e vinculado ao cliente.");
                      refetchLeads();
                    } catch (e: any) {
                      toast.error("Erro ao deduplicar lead: " + (e?.message || "falha desconhecida"));
                    } finally {
                      setDedupingLeadId(null);
                    }
                  }}
                >
                  <ShieldCheck className="size-3.5" />
                  <span>{dedupingLeadId === selectedLead.id ? "Vinculando..." : "Deduplicar"}</span>
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  className="text-xs h-11 min-h-11 gap-2"
                  onClick={async () => {
                    try {
                      await archiveLead({ data: { leadId: selectedLead.id, reason: "Arquivado no CRM" } });
                      toast.success("Lead arquivado.", {
                        action: {
                          label: "Desfazer",
                          onClick: async () => {
                            await restoreLead({ data: { leadId: selectedLead.id } });
                            refetchLeads();
                          },
                        },
                      });
                      refetchLeads();
                      setSelectedEntity(null);
                    } catch (e: any) {
                      toast.error("Erro ao arquivar lead: " + (e?.message || "falha desconhecida"));
                    }
                  }}
                >
                  <EyeOff className="size-3.5" />
                  <span>Arquivar</span>
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  className="text-xs h-11 min-h-11 gap-2"
                  onClick={async () => {
                    try {
                      await promoteLeadToCustomer({ data: { leadId: selectedLead.id } });
                      toast.success("Lead promovido a cliente com sucesso!");
                      refetchLeads();
                      setSelectedEntity(null);
                    } catch (e: any) {
                      toast.error("Erro ao promover lead: " + (e?.message || "falha desconhecida"));
                    }
                  }}
                >
                  <UserCheck className="size-3.5" />
                  Virar Cliente
                </Button>
              </div>

              {threadPickerOpen && (
                <div className="mt-2 p-3 rounded-xl border border-border/70 bg-background space-y-2">
                  <p className="text-xs font-semibold text-foreground">
                    Selecione uma conversa WhatsApp existente (inclusive contatos sem numero visivel)
                  </p>
                  <Input
                    value={threadQuery}
                    onChange={(e) => {
                      setThreadQuery(e.target.value);
                      void loadWhatsAppThreadsForPicker(e.target.value);
                    }}
                    placeholder="Buscar conversa por nome, telefone ou ultima mensagem..."
                    className="h-11 text-xs"
                  />
                  <div className="max-h-44 overflow-y-auto space-y-1">
                    {isLoadingThreads ? (
                      <p className="text-xs text-muted-foreground text-center py-3">Buscando conversas...</p>
                    ) : threadResults.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-3">Nenhuma conversa encontrada.</p>
                    ) : (
                      threadResults.map((th) => (
                        <button
                          key={th.id}
                          type="button"
                          disabled={isOpeningWhatsApp}
                          onClick={() => void handleOpenWhatsAppForLead(selectedLead.id, th.id)}
                          className="w-full min-h-11 px-3 py-2 rounded-lg border border-border/60 bg-card hover:bg-muted/50 text-left flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground truncate">
                              {th.group_subject || th.guest_name || th.primary_phone_e164 || "Conversa WhatsApp"}
                            </p>
                            <p className="text-2xs text-muted-foreground truncate">
                              {th.primary_phone_e164 || th.entity_id}{th.last_message_text ? ` · ${th.last_message_text}` : ""}
                            </p>
                          </div>
                          <Badge variant={th.lead_id === selectedLead.id ? "default" : "outline"} className="text-2xs shrink-0">
                            {th.lead_id === selectedLead.id ? "Vinculada" : "Vincular"}
                          </Badge>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Gestão Avançada de Tags do Lead */}
              <div className="pt-3 border-t border-border/40 space-y-2">
                <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                  Tags & Segmentação Comercial
                </span>
                <AdvancedLeadTagsPicker
                  tags={selectedLead.tags || []}
                  onChange={async (nextTags: string[]) => {
                    try {
                      await updateLeadDetails({
                        data: {
                          leadId: selectedLead.id,
                          tags: nextTags,
                        },
                      });
                      toast.success("Tags atualizadas com sucesso!");
                      refetchLeads();
                    } catch (e: any) {
                      toast.error("Erro ao atualizar tags: " + (e?.message || "falha desconhecida"));
                    }
                  }}
                />
              </div>

              {/* Gestão de Lembretes & Alarmes de Follow-up */}
              <div className="pt-3 border-t border-border/40">
                <LeadRemindersManager
                  reminders={selectedLead.custom_fields?.reminders || []}
                  onChange={async (nextReminders: any[], nextDue?: string | null) => {
                    try {
                      await updateLeadDetails({
                        data: {
                          leadId: selectedLead.id,
                          follow_up_at: nextDue ?? null,
                          custom_fields: {
                            ...(selectedLead.custom_fields || {}),
                            reminders: nextReminders,
                          },
                        },
                      });
                      refetchLeads();
                    } catch (e: any) {
                      toast.error("Erro ao atualizar lembretes: " + (e?.message || "falha desconhecida"));
                    }
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Timeline Unificada de Eventos
            </h4>
            <UnifiedEntityTimeline
              entries={timelineEvents}
              isLoading={isLoadingTimeline}
              emptyMessage="Nenhuma atividade ou evento registrado para este registro até o momento."
            />
          </div>
        </SheetContent>
      </Sheet>

      {selectedLead && (
        <TravelLeadQualificationSheet
          open={qualificationSheetOpen}
          onOpenChange={setQualificationSheetOpen}
          leadId={selectedLead.id}
          leadName={selectedLead.full_name || selectedLead.title || "Lead"}
          onSaved={() => void refetchLeads()}
        />
      )}

      <IgnoredCommercialContactsDrawer
        open={isIgnoredDrawerOpen}
        onOpenChange={setIsIgnoredDrawerOpen}
        onRestoredOrCleaned={() => {
          void refetchLeads();
          queryClient.invalidateQueries({ queryKey: ["workspace-crm-leads"] });
        }}
      />

      <CommercialOmnichannelInboxSheet
        open={isInboxSheetOpen}
        onOpenChange={setIsInboxSheetOpen}
        storeId={String((dashboardMetrics as any)?.store?.id || "")}
        title="Inbox CRM"
        onLeadCreated={() => {
          void refetchLeads();
          queryClient.invalidateQueries({ queryKey: ["workspace-crm-leads"] });
        }}
      />

      <Sheet open={archivedSheetOpen} onOpenChange={setArchivedSheetOpen}>
        <SheetContent side="right" className="w-full sm:max-w-lg p-6 overflow-y-auto space-y-4">
          <SheetHeader className="space-y-1">
            <SheetTitle className="text-base font-bold text-foreground">
              Leads Arquivados ({archivedLeads.length})
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              {leadStats?.total !== undefined
                ? `Total no funil: ${leadStats.total} · Restauráveis a qualquer momento.`
                : "Leads arquivados ou desqualificados da empresa."}
            </SheetDescription>
          </SheetHeader>
          {loadingArchivedLeads ? (
            <p className="text-xs text-muted-foreground py-6 text-center">Carregando arquivados...</p>
          ) : archivedLeads.length === 0 ? (
            <EmptyState title="Nenhum lead arquivado" description="Os leads arquivados aparecem aqui para restauração." />
          ) : (
            <div className="divide-y divide-border/60 border-t border-border/60">
              {archivedLeads.map((lead: any) => (
                <div key={lead.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">{lead.full_name || lead.title || "Lead"}</p>
                    <p className="text-xs text-muted-foreground truncate">{lead.phone || lead.status}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await restoreLead({ data: { leadId: lead.id } });
                        toast.success("Lead restaurado ao funil.");
                        void refetchArchivedLeads();
                        void refetchLeads();
                      } catch (err: any) {
                        toast.error(err?.message || "Erro ao restaurar lead.");
                      }
                    }}
                    className="h-11 min-h-11 px-3 text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                  >
                    Restaurar
                  </Button>
                </div>
              ))}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
