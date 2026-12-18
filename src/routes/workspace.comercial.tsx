import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { openOrCreateWhatsAppThreadForLead } from "@/services/chat-quick-actions.functions";
import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Kanban, Bus, MessageSquare, Pencil, Users, Plus, Search, DollarSign, Phone, Mail, UserCheck, CheckCircle2, Clock, MoreVertical, Plane, Edit3, Calendar, MapPin, Tag, CheckSquare, Square, AlertTriangle, ChevronRight, ChevronLeft, X, Trash2, Layers, Upload, Calculator, FileText, ExternalLink, BarChart3, Settings2, Brain, FileSignature, History, Copy, Check, Star, EyeOff, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModuleTourModal, type TourSlide } from "@/components/ui/module-tour-modal";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CurrencyField } from "@/components/ui/currency-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { toast } from "sonner";
import { listLeads, updateLeadStatus, updateLeadDetails, promoteLeadToCustomer, createLead, toggleLeadChecklist, deleteLead, persistLeadMove, ignoreLeadInCommercialFunnel, restoreLead, getCustomer360Profile, calculateStoreLtvAndAdSpend, type StoreLtvAndAdSpendDTO, issueLeadContract, addLeadMeeting } from "@/services/crm.functions";
import { listTeamMembers } from "@/services/admin-team.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getStoreOnboardingForms } from "@/services/lead-forms.functions";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet } from "@/components/workspace/workspace-dashboard-sheet";
import { KanbanColumnCustomizerModal } from "@/components/workspace/kanban/kanban-column-customizer-modal";
import {
  KanbanStageNavigatorBar,
  KanbanEdgeScrollControls,
  useKanbanHorizontalScroll,
} from "@/components/workspace/kanban/kanban-stage-navigator";
import { IgnoredCommercialContactsDrawer } from "@/components/workspace/kanban/ignored-commercial-contacts-drawer";
import { LeadImportModal } from "@/components/commercial/lead-import-modal";
import { UnifiedProposalWorkspace } from "@/components/tourism/unified-proposal-workspace";
import { LeadCommissionCalculatorSheet } from "@/components/commercial/lead-commission-calculator-sheet";
import { LeadFlightGridSheet } from "@/components/commercial/lead-flight-grid-sheet";
import { LeadCard } from "@/components/tourism/crm/LeadCard";
import { Customer360PrintableDossier } from "@/components/dossier/customer-360-printable-dossier";
import { exportElementAsPdf } from "@/lib/pdf-export";
import { CommercialBudgetPadSheet } from "@/components/documents/CommercialBudgetPadSheet";
import { TourismPipeCardDossier } from "@/components/tourism/crm/TourismPipeCardDossier";
import { UniversalKanbanCard } from "@/components/workspace/kanban/universal-kanban-card";
import { listAgencyTravelProposals } from "@/services/travel-proposal.functions";
import { DestinationTagsPicker } from "@/components/tourism/shared/destination-tags-picker";
import { TravelPeriodTagsPicker } from "@/components/tourism/shared/travel-period-tags-picker";
import { RoomOccupancyBuilder } from "@/components/tourism/shared/room-occupancy-builder";
import { TravelIntentAiImporter } from "@/components/tourism/shared/travel-intent-ai-importer";
import { HiddenRawIntentDisclosure } from "@/components/tourism/shared/hidden-raw-intent-disclosure";
import {
  looksLikeRawImportedTranscript,
  sanitizeConcisePeriodLabel,
  sanitizeKanbanLeadDestination,
  sanitizeKanbanLeadTitle,
} from "@/lib/travel/lead-display-sanitizer";
import { AdvancedLeadTagsPicker } from "@/components/tourism/crm/advanced-lead-tags-picker";
import { LeadRemindersManager, type LeadReminderItem } from "@/components/tourism/crm/lead-reminders-manager";
import type {
  StructuredDestinationTag,
  StructuredPeriodSpec,
  StructuredRoomOccupancy,
} from "@/lib/travel/opportunity-matching-engine";
import { listKanbanStages, type KanbanStageDTO } from "@/services/kanban-config.functions";
import {
  getNicheContractBlueprint,
  buildStructuredCustomFieldsSummaryRows,
} from "@/lib/niches/unified-field-bridge";
import {
  getNicheKanbanPreset,
  getNicheKanbanStages,
  getNicheKanbanTerminology,
  doesLeadBelongToStage,
  resolveKanbanStageSynonym,
  formatKanbanActionError,
  getKanbanColumnDotClass,
  partitionLeadsIntoKanbanColumns,
} from "@/lib/niches/kanban-niche-taxonomy";

export const Route = createFileRoute("/workspace/comercial")({
  staleTime: 60_000,
  gcTime: 300_000,
  validateSearch: (search: Record<string, unknown>): { dealId?: string; leadId?: string } => ({
    dealId: typeof search.dealId === "string" && search.dealId.trim() ? search.dealId.trim() : undefined,
    leadId: typeof search.leadId === "string" && search.leadId.trim() ? search.leadId.trim() : undefined,
  }),
  head: () => ({ meta: [{ title: "Funil de Vendas | Workspace" }] }),
  loader: async ({ context }) => {
    try {
    const store = await ensureWorkspaceStoreSettings((context as any)?.queryClient);
    const [leadsRes, teamRes, proposalsRes, kanbanStages] = await Promise.all([
      listLeads().catch(() => []),
      listTeamMembers().catch(() => []),
      listAgencyTravelProposals().catch(() => []),
      store?.id ? listKanbanStages({ data: { storeId: store.id, module: "commercial_crm" } }).catch(() => []) : [],
    ]);
    return {
      leads: leadsRes || [],
      team: teamRes || [],
      store,
      proposals: proposalsRes || [],
      kanbanStages: (kanbanStages || []) as KanbanStageDTO[],
      loadError: null,
    };
    } catch (err) {
      console.error("[loader:workspace.comercial] Unhandled loader error:", err);
      return {
        leads: [],
        team: [],
        store: null,
        proposals: [],
        kanbanStages: [],
        loadError: err instanceof Error ? err.message : "Não foi possível carregar o módulo comercial.",
      };
    }
  },
  component: WorkspaceComercialPage,
});

type LeadStage = string;

interface StageColConfig {
  id: LeadStage;
  title: string;
  dotColor: string;
  badgeClass: string;
  description: string;
  purpose?: string;
  is_visible?: boolean;
}

const STAGES: StageColConfig[] = [
  {
    id: "new",
    title: "Novos Leads",
    dotColor: "bg-blue-500",
    badgeClass: "bg-blue-500/10 text-blue-600 border-blue-500/20",
    description: "Contatos recém-chegados aguardando abordagem",
  },
  {
    id: "contacted",
    title: "Primeiro Contato",
    dotColor: "bg-warning",
    badgeClass: "bg-warning/10 text-warning-strong border-warning/20",
    description: "Abordagem iniciada por WhatsApp, e-mail ou telefone",
  },
  {
    id: "qualified",
    title: "Qualificação",
    dotColor: "bg-purple-500",
    badgeClass: "bg-purple-500/10 text-purple-600 border-purple-500/20",
    description: "Perfil, destino e orçamento validados",
  },
  {
    id: "proposal",
    title: "Proposta Enviada",
    dotColor: "bg-indigo-500",
    badgeClass: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
    description: "Cotação / lâmina visual apresentada ao cliente",
  },
  {
    id: "negotiation",
    title: "Negociação",
    dotColor: "bg-orange-500",
    badgeClass: "bg-orange-500/10 text-orange-600 border-orange-500/20",
    description: "Ajuste de condições de pagamento e quartos",
  },
  {
    id: "won",
    title: "Fechado / Ganho",
    dotColor: "bg-emerald-500",
    badgeClass: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
    description: "Venda confirmada pronta para emissão e voucher",
  },
  {
    id: "lost",
    title: "Perdido",
    dotColor: "bg-rose-500",
    badgeClass: "bg-rose-500/10 text-rose-600 border-rose-500/20",
    description: "Negociação declinada ou sem retorno",
  },
];

export const INTEREST_TYPES = [
  { value: "package_flight", label: "Pacote Aéreo Completo" },
  { value: "hotel", label: "Somente Hospedagem / Resort" },
  { value: "package_ground", label: "Excursão Rodoviária / Terrestre" },
  { value: "flights", label: "Passagens Aéreas" },
  { value: "cruise", label: "Cruzeiro Marítimo" },
  { value: "visa", label: "Visto e Passaporte" },
  { value: "corporate", label: "Corporativo / Negócios" },
  { value: "other", label: "Outros Serviços" },
] as const;

export const LEAD_SOURCES = [
  { value: "App Oficial", label: "App Oficial" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "balcao", label: "Balcão / Loja Física" },
  { value: "instagram", label: "Instagram" },
  { value: "google_ads", label: "Google Ads" },
  { value: "indicacao", label: "Indicação" },
  { value: "site", label: "Site / Link na Bio" },
  { value: "outros", label: "Outros" },
] as const;

export const POPULAR_TAGS = [
  { name: "Família", tone: "info" },
  { name: "Lua de Mel", tone: "accent" },
  { name: "Alta Renda", tone: "success" },
  { name: "Resort All-Inclusive", tone: "warning" },
  { name: "Internacional", tone: "primary" },
  { name: "Urgente", tone: "danger" },
  { name: "Grupo", tone: "secondary" },
];

const TAG_TONE_CLASSES: Record<string, string> = {
  info: "bg-info text-info-foreground",
  accent: "bg-accent text-accent-foreground",
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  primary: "bg-primary text-primary-foreground",
  danger: "bg-destructive text-destructive-foreground",
  secondary: "bg-secondary text-secondary-foreground",
};

export const DEFAULT_CHECKLIST_TEMPLATE = [
  { id: "item-1", text: "Primeiro contato via WhatsApp realizado", done: false },
  { id: "item-2", text: "Orçamento e preferências alinhadas", done: false },
  { id: "item-3", text: "Cotação / Proposta montada e enviada", done: false },
  { id: "item-4", text: "Follow-up de negociação realizado", done: false },
  { id: "item-5", text: "Documentos coletados para emissão do contrato", done: false },
];

function formatPaxBreakdown(lead: any) {
  const adults = lead.pax_adults || 0;
  const children = lead.pax_children || 0;
  const infants = lead.pax_infants || 0;
  if (adults > 0 || children > 0 || infants > 0) {
    const parts = [];
    if (adults > 0) parts.push(`${adults} ADT`);
    if (children > 0) parts.push(`${children} CHD`);
    if (infants > 0) parts.push(`${infants} INF`);
    return parts.join(", ");
  }
  return `${lead.pax_count || 1} Pax`;
}

function getTravelPeriodDisplay(lead: any) {
  if (lead.interest_period) return lead.interest_period;
  if (lead.travel_start) {
    const start = new Date(lead.travel_start).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
    if (lead.travel_end) {
      const end = new Date(lead.travel_end).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
      return `${start} a ${end}`;
    }
    return start;
  }
  return null;
}

function getStalenessInfo(lead: any) {
  if (lead.status === "won" || lead.status === "lost" || lead.status === "converted") {
    return { isStale: false, isCold: false, diffDays: 0 };
  }
  const lastContact = lead.last_contacted_at ? new Date(lead.last_contacted_at) : new Date(lead.created_at);
  const diffDays = Math.ceil(Math.abs(Date.now() - lastContact.getTime()) / (1000 * 60 * 60 * 24));
  return {
    isStale: diffDays >= 5,
    isCold: diffDays >= 10,
    diffDays,
  };
}


const COMERCIAL_TOUR_SLIDES: TourSlide[] = [
  {
    title: "Funil Visual de Oportunidades",
    description: "Acompanhe cada negociação desde o primeiro contato até o fechamento com estágios visuais e somatório financeiro em tempo real.",
    icon: Kanban,
    highlightBadge: "Kanban Visual",
    tip: "Arraste os cards entre as colunas para atualizar o estágio e disparar lembretes automáticos.",
  },
  {
    title: "Atendimento Rápido via WhatsApp",
    description: "Inicie conversas com mensagens pré-formatadas, envie propostas comerciais e acompanhe o histórico do cliente em um só lugar.",
    icon: Phone,
    highlightBadge: "WhatsApp Nativo",
    tip: "Clique no ícone de WhatsApp em qualquer card para abrir o chat diretamente.",
  },
  {
    title: "Propostas Comerciais e Cotações Inteligentes",
    description: "Gere links de propostas com fotos, itinerários e condições de pagamento parceladas prontas para assinatura e aprovação pelo cliente.",
    icon: FileText,
    highlightBadge: "Propostas & PNR",
    tip: "Ao aprovar uma proposta, ela é convertida automaticamente em viagem confirmada no módulo de Turismo.",
  },
];

function WorkspaceComercialPage() {
  const { leads: initialLeads = [], team = [], store = null, proposals: initialProposals = [], kanbanStages = [], loadError = null } = ((Route.useLoaderData?.() as any) || {});
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const routeSearch = Route.useSearch();
  const storeId = store?.id || "";

  const handleOpenInternalWhatsAppChat = async (leadId: string) => {
    try {
      const res = await openOrCreateWhatsAppThreadForLead({
        data: { storeId: storeId || undefined, leadId },
      });
      toast.success(
        res.created ? "Conversa WhatsApp criada e vinculada ao lead!" : "Abrindo conversa WhatsApp vinculada ao lead...",
      );
      setSelectedLead(null);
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
      toast.error(err?.message || "Nao foi possivel abrir o WhatsApp Waesy para este lead.");
    }
  };

  const { data: proposals = initialProposals } = useQuery({
    queryKey: ["agency-proposals"],
    queryFn: () => listAgencyTravelProposals(),
    initialData: initialProposals,
  });
  const nicheBlueprint = useMemo(() => getNicheContractBlueprint(store), [store]);
  const nichePreset = useMemo(() => getNicheKanbanPreset(store), [store]);
  const nicheTerminology = nichePreset.terminology;

  const [leads, setLeads] = useState<any[]>(initialLeads);
  useEffect(() => {
    setLeads(initialLeads);
  }, [initialLeads]);
  const handledDeepLinkRef = useRef<string>("");
  const [budgetPadTargetLead, setBudgetPadTargetLead] = useState<any | null>(null);

  // Modal de Agendamento Direto de Reuniões (lead_meetings)
  const [meetingModalOpen, setMeetingModalOpen] = useState(false);
  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingDate, setMeetingDate] = useState("");
  const [meetingDuration, setMeetingDuration] = useState(30);
  const [meetingType, setMeetingType] = useState<"call" | "video" | "in_person">("call");
  const [meetingNotes, setMeetingNotes] = useState("");
  const [isSchedulingMeeting, setIsSchedulingMeeting] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "kanban">(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("waesy.comercial.viewMode");
      if (saved === "list" || saved === "kanban") return saved;
    }
    return "kanban";
  });
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("waesy.comercial.viewMode", viewMode);
    }
  }, [viewMode]);
  const [selectedLead, setSelectedLead] = useState<any | null>(null);
  const [isNewLeadOpen, setIsNewLeadOpen] = useState(false);
  const [newLeadTargetStage, setNewLeadTargetStage] = useState<LeadStage>("new");
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);

  // Deep modular states (Transplanted Organs)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [proposalLead, setProposalLead] = useState<any | null>(null);
  const [calculatorLead, setCalculatorLead] = useState<any | null>(null);
  const [flightLead, setFlightLead] = useState<any | null>(null);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);
  const [stages, setStages] = useState<any[]>(() => {
    if (kanbanStages && kanbanStages.length > 0) {
      return kanbanStages.map((s: any) => ({
        id: s.stage_key,
        title: s.title,
        dotColor: getKanbanColumnDotClass(s.color),
        badgeClass: "bg-muted text-foreground",
        description: s.description || "",
        purpose: s.purpose,
        is_visible: s.is_visible !== false,
      }));
    }
    return nichePreset.stages.map((s) => ({
      id: s.stage_key,
      title: s.title,
      dotColor: getKanbanColumnDotClass(s.color),
      badgeClass: "bg-muted text-foreground",
      description: s.description || "",
      purpose: s.purpose,
      is_visible: s.is_visible !== false,
    }));
  });

  const visibleStages = useMemo(() => {
    return stages.filter((s: any) => s.is_visible !== false);
  }, [stages]);

  const [mobileActiveStage, setMobileActiveStage] = useState<string>("new");
  const [isIgnoredDrawerOpen, setIsIgnoredDrawerOpen] = useState(false);
  const {
    scrollContainerRef,
    canScrollLeft,
    canScrollRight,
    scrollByStep,
    scrollToColumn,
  } = useKanbanHorizontalScroll(visibleStages.length);
  const [isExportingLeadDossier, setIsExportingLeadDossier] = useState(false);

  const handleExportLeadDossier = async () => {
    if (!selectedLead) return;
    setIsExportingLeadDossier(true);
    try {
      const cleanName = (selectedLead.full_name || "lead").replace(/\s+/g, "_");
      await exportElementAsPdf("customer-360-lead-dossier", `Resumo_Lead_${cleanName}.pdf`);
      toast.success("Resumo do Lead exportado com sucesso!");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao gerar Resumo do Lead.");
    } finally {
      setIsExportingLeadDossier(false);
    }
  };

  // Formulário Avançado de Novo Lead (Padrão Enterprise)
  const initialNewLeadState = {
    name: "",
    email: "",
    phone: "",
    destination: "",
    interestType: "package_flight",
    interestPeriod: "",
    travelStart: "",
    travelEnd: "",
    paxAdults: 2,
    paxChildren: 0,
    paxInfants: 0,
    paxAgesStr: "",
    estimatedValueCents: 0,
    source: "whatsapp",
    leadSourceDetail: "",
    assignedTo: "",
    notes: "",
    tags: [] as string[],
    customChecklist: DEFAULT_CHECKLIST_TEMPLATE,
  };

  const [newLeadForm, setNewLeadForm] = useState(initialNewLeadState);
  const [newLeadDestTags, setNewLeadDestTags] = useState<StructuredDestinationTag[]>([]);
  const [newLeadPeriodSpec, setNewLeadPeriodSpec] = useState<StructuredPeriodSpec>({
    mode: "unspecified",
    flexibilityDays: 3,
    targetMonths: [],
    seasonTags: [],
    flexibleAnytime: false,
  });
  const [newLeadRooms, setNewLeadRooms] = useState<StructuredRoomOccupancy[]>([
    { roomNumber: 1, roomLabel: "Quarto 1", adultsCount: 2, childrenCount: 0, childrenAges: [] },
  ]);
  const [newLeadRawMarkdown, setNewLeadRawMarkdown] = useState("");
  const [newLeadReminders, setNewLeadReminders] = useState<LeadReminderItem[]>([]);
  const [newLeadFollowUpAt, setNewLeadFollowUpAt] = useState<string | null>(null);
  const [activeTabDetail, setActiveTabDetail] = useState<"viagem" | "cliente360" | "contratos" | "telemetria" | "checklist" | "comercial" | "notas">("viagem");
  const [selectedOnboardingFormSlug, setSelectedOnboardingFormSlug] = useState<string>("");
  const [budgetPadLeadOpen, setBudgetPadLeadOpen] = useState(false);

  const { data: onboardingFormsData } = useQuery({
    queryKey: ["store-onboarding-forms", storeId],
    queryFn: () => getStoreOnboardingForms({ data: { storeId: storeId || undefined } }),
    enabled: Boolean(storeId),
  });

  const activeOnboardingForm =
    (onboardingFormsData?.availableForms || []).find((f: any) => f.slug === selectedOnboardingFormSlug) ||
    onboardingFormsData?.defaultForm ||
    null;

  const handleCopyOnboardingFormLink = async () => {
    if (!activeOnboardingForm || !selectedLead) {
      toast.info("Nenhum formulário de onboarding configurado para este atendimento.");
      return;
    }
    const cleanPhone = (selectedLead.phone || "").replace(/\D/g, "");
    const params = new URLSearchParams();
    params.set("leadId", selectedLead.id);
    if (selectedLead.full_name) params.set("nome", selectedLead.full_name);
    if (cleanPhone) params.set("tel", cleanPhone);
    if (selectedLead.email) params.set("email", selectedLead.email);

    const url = `${window.location.origin}/f/${activeOnboardingForm.slug}?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link do formulário de onboarding copiado com sucesso!");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const handleSendOnboardingFormWhatsApp = () => {
    if (!activeOnboardingForm || !selectedLead) {
      toast.info("Nenhum formulário de onboarding configurado para este atendimento.");
      return;
    }
    const cleanPhone = (selectedLead.phone || "").replace(/\D/g, "");
    if (!cleanPhone) {
      toast.error("O lead não possui telefone cadastrado para envio via WhatsApp.");
      return;
    }
    const params = new URLSearchParams();
    params.set("leadId", selectedLead.id);
    if (selectedLead.full_name) params.set("nome", selectedLead.full_name);
    if (cleanPhone) params.set("tel", cleanPhone);
    if (selectedLead.email) params.set("email", selectedLead.email);

    const url = `${window.location.origin}/f/${activeOnboardingForm.slug}?${params.toString()}`;
    const firstName = (selectedLead.full_name || "Olá").split(" ")[0];
    const msg = `Olá, ${firstName}! Para que possamos montar sua proposta e roteiro com precisão, por favor preencha seus dados na nossa ficha rápida:\n\n${url}`;

    const formattedPhone = cleanPhone.startsWith("55") ? cleanPhone : `55${cleanPhone}`;
    window.open(`https://wa.me/${formattedPhone}?text=${encodeURIComponent(msg)}`, "_blank");
  };
  const [customer360Data, setCustomer360Data] = useState<{
    customer: any;
    otherLeads: any[];
    contracts: any[];
    activities: any[];
  } | null>(null);
  const [isLoading360, setIsLoading360] = useState(false);
  const [isIssuingContract, setIsIssuingContract] = useState(false);
  const [copiedMagicLink, setCopiedMagicLink] = useState(false);
  const [contractForm, setContractForm] = useState({
    title: "",
    packageSummary: "",
    totalValueCents: 0,
    paymentConditions: "À vista ou parcelado em até 10x",
  });

  const openLeadDetails = (lead: any) => {
    setSelectedLead(lead);
    setContractForm({
      title: lead.destination ? `Contrato de Viagem - ${lead.destination}` : `Contrato de Prestação de Serviços - ${lead.full_name || "Cliente"}`,
      packageSummary: lead.destination ? `Pacote Turístico completo para ${lead.destination}.` : "Prestação de serviços turísticos conforme proposta comercial.",
      totalValueCents: lead.estimated_value_cents || 0,
      paymentConditions: "Entrada + saldo em até 10x sem juros",
    });
    setActiveTabDetail("viagem");
    setIsLoading360(true);
    getCustomer360Profile({ data: { leadId: lead.id } })
      .then((res) => setCustomer360Data(res))
      .catch((err) => console.warn("Erro ao buscar perfil 360:", err))
      .finally(() => setIsLoading360(false));
  };

  const handleLoadCustomer360 = async (leadId: string) => {
    setIsLoading360(true);
    try {
      const res = await getCustomer360Profile({ data: { leadId } });
      setCustomer360Data(res);
    } catch (err) {
      console.warn("Erro ao buscar perfil 360:", err);
    } finally {
      setIsLoading360(false);
    }
  };

  useEffect(() => {
    const targetLeadId = routeSearch.leadId;
    const targetDealId = routeSearch.dealId;
    const deepKey = `${targetLeadId || ""}:${targetDealId || ""}`;
    if (!targetLeadId && !targetDealId) return;
    if (handledDeepLinkRef.current === deepKey || leads.length === 0) return;

    const matched = leads.find((l: any) => {
      if (targetLeadId && l.id === targetLeadId) return true;
      const cf = l.custom_fields && typeof l.custom_fields === "object" ? l.custom_fields : {};
      if (targetDealId && cf.source_deal_id === targetDealId) return true;
      return false;
    });
    if (matched) {
      handledDeepLinkRef.current = deepKey;
      openLeadDetails(matched);
    }
  }, [routeSearch.leadId, routeSearch.dealId, leads]);

  const buildKanbanProposalPayload = (leadObj: any) => {
    const cf = leadObj?.customFields && typeof leadObj.customFields === "object"
      ? leadObj.customFields
      : leadObj?.custom_fields && typeof leadObj.custom_fields === "object"
      ? leadObj.custom_fields
      : {};
    const resolvedCustomerId = leadObj.customerId || leadObj.customer_id || null;
    return {
      id: leadObj.id,
      customerId: resolvedCustomerId,
      customer_id: resolvedCustomerId,
      fullName: leadObj.fullName || leadObj.full_name || leadObj.name || "",
      phone: leadObj.phone || cf.phone || cf.whatsapp || "",
      email: leadObj.email || cf.email || "",
      clientDocument: String(
        leadObj.clientDocument || leadObj.document || leadObj.cpf_cnpj || cf.document || cf.cpf || "",
      ),
      destination: leadObj.destination || cf.source_listing_title || "",
      estimated_value_cents: leadObj.estimated_value_cents || 0,
      passenger_count:
        leadObj.passenger_count ||
        ((Number(leadObj.adultsCount ?? leadObj.pax_adults) || 2) +
          (Number(leadObj.childrenCount ?? leadObj.pax_children) || 0)),
      departureDate: leadObj.departureDate || leadObj.travel_start || undefined,
      returnDate: leadObj.returnDate || leadObj.travel_end || undefined,
      adultsCount: leadObj.adultsCount ?? leadObj.pax_adults ?? 2,
      childrenCount: leadObj.childrenCount ?? leadObj.pax_children ?? 0,
      childrenAges:
        Array.isArray(leadObj.childrenAges) && leadObj.childrenAges.length > 0
          ? leadObj.childrenAges
          : Array.isArray(leadObj.pax_ages)
            ? leadObj.pax_ages
            : Array.isArray(cf.children_ages)
              ? cf.children_ages
              : undefined,
      roomOccupancies:
        Array.isArray(leadObj.roomOccupancies) && leadObj.roomOccupancies.length > 0
          ? leadObj.roomOccupancies
          : Array.isArray(leadObj.room_occupancies)
            ? leadObj.room_occupancies
            : Array.isArray(cf.room_occupancies)
              ? cf.room_occupancies
              : undefined,
      notes: leadObj.notes || leadObj.message || "",
      customFields: cf,
      sourceListingId: leadObj.sourceListingId || leadObj.source_listing_id || cf.source_listing_id || "",
      sourceListingOrigin:
        leadObj.sourceListingOrigin || leadObj.source_listing_origin || cf.source_listing_origin || "",
      paxList: leadObj.paxList || (Array.isArray(leadObj.pax_list) ? leadObj.pax_list : undefined),
      boardingPoint: leadObj.boardingPoint || (cf.boarding_point ? String(cf.boarding_point) : undefined),
      departureOption: leadObj.departureOption || cf.departure_option || undefined,
    };
  };

  const handleOpenProposalOrBudget = (leadObj: any) => {
    const payload = buildKanbanProposalPayload(leadObj);
    if (nicheBlueprint.isTourism) {
      setProposalLead(payload);
      return;
    }
    navigate({
      to: "/workspace/orcamentos/novo",
      search: {
        leadId: payload.id || undefined,
        customerId: payload.customerId || undefined,
        mode: "commercial",
      },
    });
  };

  const filteredLeads = useMemo(() => {
    return leads.filter((l: any) => {
      const q = searchTerm.toLowerCase();
      const matchName = l.full_name?.toLowerCase().includes(q);
      const matchEmail = l.email?.toLowerCase().includes(q);
      const matchPhone = l.phone?.toLowerCase().includes(q);
      const matchMsg = l.message?.toLowerCase().includes(q);
      const matchDest = l.destination?.toLowerCase().includes(q);
      const matchPeriod = l.interest_period?.toLowerCase().includes(q);
      return matchName || matchEmail || matchPhone || matchMsg || matchDest || matchPeriod;
    });
  }, [leads, searchTerm]);

  const kanbanPartition = useMemo(() => {
    const visibleStageDescriptors = visibleStages.map((s: any) => ({
      stage_key: s.id,
      title: s.title,
      purpose: s.purpose,
      is_visible: s.is_visible !== false,
    }));
    return partitionLeadsIntoKanbanColumns(filteredLeads, visibleStageDescriptors, store);
  }, [filteredLeads, visibleStages, store]);

  const renderedStages = useMemo(() => {
    if (kanbanPartition.hiddenStageLeads.length === 0) return visibleStages;
    return [
      ...visibleStages,
      {
        id: "__hidden_stages__",
        title: "Etapas Ocultas",
        dotColor: "bg-muted-foreground",
        badgeClass: "bg-muted text-foreground",
        description: "Oportunidades alocadas em colunas ocultas na configuração",
        purpose: "in_progress",
        is_visible: true,
      },
    ];
  }, [visibleStages, kanbanPartition.hiddenStageLeads.length]);

  const leadsByStage = useMemo(() => {
    const map: Record<string, any[]> = { ...kanbanPartition.byStageKey };
    if (kanbanPartition.hiddenStageLeads.length > 0) {
      map["__hidden_stages__"] = kanbanPartition.hiddenStageLeads;
    }
    return map;
  }, [kanbanPartition]);

  // Total Pipeline Value
  const totalPipelineCents = useMemo(() => {
    return filteredLeads
      .filter((l: any) => l.status !== "lost")
      .reduce((sum: number, l: any) => sum + (l.estimated_value_cents || 0), 0);
  }, [filteredLeads]);

  const handleMoveStage = async (leadId: string, newStage: LeadStage) => {
    const prevLeads = [...leads];
    // Atualização otimista imediata na interface (0ms) preservando o stage_key canônico
    setLeads((prev) =>
      prev.map((l) =>
        l.id === leadId
          ? {
              ...l,
              status: newStage,
              pipeline_stage: newStage,
              custom_fields: {
                ...(l.custom_fields && typeof l.custom_fields === "object" ? l.custom_fields : {}),
                kanban_stage_key: newStage,
              },
            }
          : l,
      ),
    );
    if (selectedLead?.id === leadId) {
      setSelectedLead((prev: any) =>
        prev
          ? {
              ...prev,
              status: newStage,
              pipeline_stage: newStage,
              custom_fields: {
                ...(prev.custom_fields && typeof prev.custom_fields === "object" ? prev.custom_fields : {}),
                kanban_stage_key: newStage,
              },
            }
          : null,
      );
    }

    try {
      await persistLeadMove({
        data: {
          leadId,
          toStatus: newStage,
          reorderedIds: [],
          module: "commercial_crm",
        },
      });
      const resolvedStage = resolveKanbanStageSynonym(
        newStage,
        stages.map((s: any) => ({ stage_key: s.id, title: s.title, purpose: s.purpose })),
        store,
      );
      const stageTitle = stages.find((s: any) => s.id === newStage)?.title || resolvedStage.title || newStage;
      toast.success(`Oportunidade movida para "${stageTitle}"!`, {
        action: {
          label: "Ver coluna",
          onClick: () => {
            setMobileActiveStage(newStage);
            scrollToColumn(newStage);
          },
        },
      });
      router.invalidate();
    } catch (err: any) {
      // Rollback defensivo
      setLeads(prevLeads);
      if (selectedLead?.id === leadId) {
        const original = prevLeads.find((l) => l.id === leadId);
        if (original) setSelectedLead(original);
      }
      toast.error(formatKanbanActionError(err, "Erro ao mover oportunidade."));
    }
  };

  const handleOpenScheduleMeeting = () => {
    if (!selectedLead) return;
    setMeetingTitle(`Reunião Comercial - ${selectedLead.full_name || selectedLead.title || "Oportunidade"}`);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    setMeetingDate(tomorrow.toISOString().slice(0, 16));
    setMeetingDuration(30);
    setMeetingType("call");
    setMeetingNotes("");
    setMeetingModalOpen(true);
  };

  const handleConfirmScheduleMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead || !meetingDate) return;
    setIsSchedulingMeeting(true);
    try {
      await addLeadMeeting({
        data: {
          leadId: selectedLead.id,
          title: meetingTitle.trim() || `Reunião com ${selectedLead.full_name}`,
          description: meetingNotes.trim() || null,
          scheduledAt: new Date(meetingDate).toISOString(),
          durationMinutes: meetingDuration,
          meetingType,
        },
      });
      toast.success("Reunião agendada e registrada nas atividades do lead!");
      setMeetingModalOpen(false);
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao agendar reunião.");
    } finally {
      setIsSchedulingMeeting(false);
    }
  };

  const handleCopyMagicLink = async () => {
    if (!selectedLead) return;
    const token = selectedLead.magic_token || selectedLead.id;
    const url = `${window.location.origin}/m/lead/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedMagicLink(true);
      toast.success("Link do formulário autônomo copiado!");
      setTimeout(() => setCopiedMagicLink(false), 2500);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível copiar o link.");
    }
  };

  const handleCopyContractLink = async (publicToken: string) => {
    const url = `${window.location.origin}/viajante/${publicToken}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link de assinatura digital copiado!");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível copiar o link.");
    }
  };

  const handleIssueContract = async () => {
    if (!selectedLead) return;
    if (!contractForm.title.trim()) {
      toast.error("Informe o título do contrato.");
      return;
    }
    if (!contractForm.packageSummary.trim()) {
      toast.error("Informe o resumo dos serviços contratados.");
      return;
    }
    try {
      setIsIssuingContract(true);
      const res = await issueLeadContract({
        data: {
          leadId: selectedLead.id,
          contractTitle: contractForm.title,
          packageSummary: contractForm.packageSummary,
          totalValueCents: contractForm.totalValueCents || selectedLead.estimated_value_cents || 0,
          paymentConditions: contractForm.paymentConditions,
        },
      });
      toast.success(`Contrato gerado com sucesso! Token: ${res.publicToken}`);
      getCustomer360Profile({ data: { leadId: selectedLead.id } })
        .then((r) => setCustomer360Data(r))
        .catch(() => null);
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao emitir contrato.");
    } finally {
      setIsIssuingContract(false);
    }
  };

  const handlePromoteToCustomer = async (leadId: string) => {
    try {
      const res = await promoteLeadToCustomer({ data: { leadId } });
      toast.success(
        res.isAlreadyCustomer
          ? "Lead vinculado com sucesso ao cliente existente!"
          : "Lead promovido com sucesso para a Carteira de Clientes!"
      );
      if (selectedLead?.id === leadId) {
        setSelectedLead((prev: any) => (prev ? { ...prev, customer_id: res.customerId } : null));
        try {
          const profile360 = await getCustomer360Profile({ data: { leadId } });
          setCustomer360Data(profile360);
        } catch {
          // fallback silencioso
        }
      }
      router.invalidate();
      return res;
    } catch (err: any) {
      toast.error(err.message || "Erro ao converter lead.");
      throw err;
    }
  };

  const handleCreateNewLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLeadForm.name.trim()) {
      toast.error("Informe o nome do passageiro / titular.");
      return;
    }
    setIsSubmittingNew(true);
    try {
      const roomAdults = newLeadRooms.reduce((sum, r) => sum + (r.adultsCount || 1), 0);
      const roomAges = newLeadRooms.flatMap((r) => r.childrenAges || []);
      const paxAges =
        roomAges.length > 0
          ? roomAges
          : (newLeadForm.paxAgesStr || "")
              .split(",")
              .map((s) => parseInt(s.trim()))
              .filter((n) => !isNaN(n) && n >= 0 && n <= 17);

      const destText =
        newLeadDestTags.length > 0
          ? newLeadDestTags.map((d) => d.label).join(", ")
          : newLeadForm.destination.trim() || null;

      const createRes = await createLead({
        data: {
          fullName: newLeadForm.name.trim(),
          email: newLeadForm.email.trim() || null,
          phone: newLeadForm.phone.trim() || null,
          destination: destText,
          destinationTags: newLeadDestTags,
          interestType: newLeadForm.interestType || null,
          interestPeriod:
            sanitizeConcisePeriodLabel(newLeadPeriodSpec.displayLabel) ||
            sanitizeConcisePeriodLabel(newLeadForm.interestPeriod) ||
            null,
          periodTags: newLeadPeriodSpec.seasonTags,
          targetMonths: newLeadPeriodSpec.targetMonths,
          flexibilityDays: newLeadPeriodSpec.flexibilityDays,
          dateFlexibilityMode: newLeadPeriodSpec.mode,
          travelStart: newLeadPeriodSpec.startDate || newLeadForm.travelStart || null,
          travelEnd: newLeadPeriodSpec.endDate || newLeadForm.travelEnd || null,
          roomOccupancies: newLeadRooms,
          paxAdults: roomAdults || Number(newLeadForm.paxAdults) || 1,
          paxChildren: paxAges.length || Number(newLeadForm.paxChildren) || 0,
          paxInfants: paxAges.filter((a) => a <= 1).length || Number(newLeadForm.paxInfants) || 0,
          paxAges,
          rawIntentMarkdown: newLeadRawMarkdown.trim() || null,
          estimatedValueCents: newLeadForm.estimatedValueCents || 0,
          source: newLeadForm.source,
          leadSourceDetail: newLeadForm.leadSourceDetail.trim() || null,
          status: newLeadTargetStage,
          assignedTo: newLeadForm.assignedTo || null,
          followUpAt: newLeadFollowUpAt,
          reminders: newLeadReminders,
          tags: newLeadForm.tags,
          checklist: newLeadForm.customChecklist,
          notes: newLeadForm.notes.trim() || null,
        },
      });

      toast.success(
        createRes?.linkedThreadIds && createRes.linkedThreadIds.length > 0
          ? "Oportunidade adicionada e conversa WhatsApp vinculada automaticamente!"
          : "Oportunidade adicionada com sucesso ao funil comercial!",
      );
      setIsNewLeadOpen(false);
      setNewLeadForm(initialNewLeadState);
      setNewLeadDestTags([]);
      setNewLeadReminders([]);
      setNewLeadFollowUpAt(null);
      setNewLeadPeriodSpec({
        mode: "unspecified",
        flexibilityDays: 3,
        targetMonths: [],
        seasonTags: [],
        flexibleAnytime: false,
      });
      setNewLeadRooms([
        { roomNumber: 1, roomLabel: "Quarto 1", adultsCount: 2, childrenCount: 0, childrenAges: [] },
      ]);
      setNewLeadRawMarkdown("");
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao criar oportunidade.");
    } finally {
      setIsSubmittingNew(false);
    }
  };

  const handleSaveLeadFromDossier = async (updatedData: any) => {
    if (!selectedLead) return;
    try {
      const payload: Record<string, any> = { leadId: selectedLead.id };
      if (updatedData.name !== undefined) payload.fullName = updatedData.name?.trim() || undefined;
      if (updatedData.phone !== undefined) payload.phone = updatedData.phone?.trim() || undefined;
      if (updatedData.email !== undefined) payload.email = updatedData.email?.trim() || undefined;
      if (updatedData.destination !== undefined) payload.destination = updatedData.destination || null;
      if (updatedData.destination_tags !== undefined) payload.destinationTags = updatedData.destination_tags;
      if (updatedData.interest_type !== undefined) payload.interestType = updatedData.interest_type || null;
      if (updatedData.interest_period !== undefined) payload.interestPeriod = updatedData.interest_period || undefined;
      if (updatedData.period_tags !== undefined) payload.periodTags = updatedData.period_tags;
      if (updatedData.target_months !== undefined) payload.targetMonths = updatedData.target_months;
      if (updatedData.flexibility_days !== undefined) payload.flexibilityDays = updatedData.flexibility_days;
      if (updatedData.date_flexibility_mode !== undefined) payload.dateFlexibilityMode = updatedData.date_flexibility_mode;
      if (updatedData.travel_start !== undefined) payload.travelStart = updatedData.travel_start || null;
      if (updatedData.travel_end !== undefined) payload.travelEnd = updatedData.travel_end || null;
      if (updatedData.room_occupancies !== undefined) payload.roomOccupancies = updatedData.room_occupancies;
      if (updatedData.pax_adults !== undefined) payload.paxAdults = Number(updatedData.pax_adults) || 1;
      if (updatedData.pax_children !== undefined) payload.paxChildren = Number(updatedData.pax_children) || 0;
      if (updatedData.pax_infants !== undefined) payload.paxInfants = Number(updatedData.pax_infants) || 0;
      if (updatedData.pax_ages !== undefined) payload.paxAges = updatedData.pax_ages;
      if (updatedData.raw_intent_markdown !== undefined) payload.rawIntentMarkdown = updatedData.raw_intent_markdown;
      if (updatedData.source !== undefined) payload.source = updatedData.source || null;
      if (updatedData.lead_source_detail !== undefined) payload.lead_source_detail = updatedData.lead_source_detail || null;
      if (updatedData.estimated_value_cents !== undefined) payload.estimated_value_cents = updatedData.estimated_value_cents;
      if (updatedData.notes !== undefined) payload.notes = updatedData.notes;
      if (updatedData.status !== undefined) payload.status = updatedData.status as any;
      if (updatedData.assigned_to !== undefined) payload.assigned_to = updatedData.assigned_to || null;
      if (updatedData.follow_up_at !== undefined) payload.follow_up_at = updatedData.follow_up_at || null;
      if (updatedData.tags !== undefined) payload.tags = updatedData.tags;
      if (updatedData.checklist !== undefined) payload.checklist = updatedData.checklist;
      if (updatedData.attachments !== undefined) payload.attachments = updatedData.attachments;
      if (updatedData.custom_fields !== undefined) payload.custom_fields = updatedData.custom_fields;

      await updateLeadDetails({ data: payload as any });
      setLeads((prev) =>
        prev.map((l) =>
          l.id === selectedLead.id
            ? { ...l, ...updatedData, full_name: updatedData.name || l.full_name }
            : l
        )
      );
      setSelectedLead((prev: any) => (prev ? { ...prev, ...updatedData, full_name: updatedData.name || prev.full_name } : null));
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar alterações da oportunidade.");
      throw err;
    }
  };

  const handleToggleChecklist = async (itemId: string) => {
    if (!selectedLead) return;
    try {
      const res = await toggleLeadChecklist({
        data: {
          leadId: selectedLead.id,
          itemId,
        },
      });
      if (res.checklist) {
        setSelectedLead((prev: any) => (prev ? { ...prev, checklist: res.checklist } : null));
      }
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao atualizar checklist.");
    }
  };

  const handleToggleNewLeadTag = (tagStr: string) => {
    setNewLeadForm((prev) => {
      const exists = prev.tags.includes(tagStr);
      return {
        ...prev,
        tags: exists ? prev.tags.filter((t) => t !== tagStr) : [...prev.tags, tagStr],
      };
    });
  };

  const handleIgnoreLead = async (
    leadId: string,
    scope: "ignored" | "internal_team" | "supplier" = "ignored",
  ) => {
    const prevLeads = [...leads];
    const targetLead = leads.find((l: any) => l.id === leadId);
    setLeads((prev) => prev.filter((l) => l.id !== leadId));
    if (selectedLead?.id === leadId) setSelectedLead(null);

    try {
      await ignoreLeadInCommercialFunnel({
        data: {
          leadId,
          scope,
          reason: scope === "internal_team" ? "Equipe interna" : "Ignorado no funil comercial",
          suppressContactCapture: true,
        },
      });
      toast.success(
        scope === "internal_team"
          ? `${targetLead?.full_name || "Contato"} marcado como equipe e ocultado do funil.`
          : `${targetLead?.full_name || "Contato"} ocultado do funil comercial.`,
        {
          action: {
            label: "Desfazer",
            onClick: () => {
              void restoreLead({ data: { leadId } }).then(() => {
                router.invalidate();
                queryClient.invalidateQueries({ queryKey: ["ignored-commercial-contacts"] });
              });
            },
          },
        },
      );
      router.invalidate();
      queryClient.invalidateQueries({ queryKey: ["ignored-commercial-contacts"] });
    } catch (err: any) {
      setLeads(prevLeads);
      toast.error(err?.message || "Não foi possível ocultar o contato do funil.");
    }
  };

  const handleDeleteLead = async (leadId: string) => {
    try {
      await deleteLead({ data: { leadId } });
      toast.success("Lead removido com sucesso!");
      setSelectedLead(null);
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao remover lead.");
    }
  };

  return (
    <div
      className={cn(
        "w-full flex-1 flex flex-col gap-3 sm:gap-4 min-h-0 overflow-x-hidden",
        viewMode === "kanban" ? "pb-20 sm:pb-0 sm:h-full sm:overflow-hidden" : "pb-20 sm:pb-8",
      )}
    >
      {loadError && <div role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive shrink-0">{loadError}</div>}

      {/* ── BARRA OPERACIONAL CANÔNICA (1 LINHA UNIFICADA) ── */}
      <WorkspaceCanonicalToolbar
        className="shrink-0"
        viewModes={[
          { id: "list", label: "Lista", icon: List },
          { id: "kanban", label: "Kanban", icon: Kanban },
        ]}
        activeViewMode={viewMode}
        onViewModeChange={(mode) => setViewMode(mode === "list" ? "list" : "kanban")}
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder={nicheTerminology.searchPlaceholder}
        onMetricsClick={() => setIsDashboardOpen(true)}
        onColumnsClick={viewMode === "kanban" ? () => setIsCustomizerOpen(true) : undefined}
        secondaryActions={[
          {
            label: "Importar Leads",
            icon: Upload,
            onClick: () => setIsImportModalOpen(true),
            variant: "outline",
          },
          {
            label: "Ignorados & Equipe",
            icon: EyeOff,
            onClick: () => setIsIgnoredDrawerOpen(true),
            variant: "outline",
          },
        ]}
        primaryAction={{
          label: nicheTerminology.newLeadActionLabel,
          icon: Plus,
          onClick: () => {
            setNewLeadTargetStage(visibleStages[0]?.id || "new");
            setIsNewLeadOpen(true);
          },
        }}
      />

      {viewMode === "list" ? (
        <div className="rounded-2xl border border-border/70 bg-card overflow-hidden">
          {filteredLeads.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Nenhuma oportunidade encontrada para a busca atual.
            </div>
          ) : (
            <div className="overflow-x-auto scroll-area-carousel native-scroll">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead>Contato</TableHead>
                    <TableHead>Oportunidade</TableHead>
                    <TableHead>Etapa</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLeads.map((lead: any) => {
                    const cf = (lead.custom_fields || {}) as Record<string, any>;
                    const stageId = String(lead.pipeline_stage || lead.status || visibleStages[0]?.id || "new");
                    const estimatedCents = Number(
                      lead.estimated_value_cents ?? cf.estimated_value_cents ?? 0,
                    );
                    return (
                      <TableRow key={lead.id} className="hover:bg-muted/30 transition-colors">
                        <TableCell className="align-middle py-3">
                          <div className="space-y-1">
                            <div className="font-semibold text-sm text-foreground">
                              {lead.full_name || lead.name || lead.title || "Contato"}
                            </div>
                            {(lead.phone || lead.email) && (
                              <div className="text-xs font-mono text-muted-foreground">
                                {lead.phone || lead.email}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="align-middle text-sm text-foreground">
                          {lead.destination || cf.destination || lead.title || "—"}
                        </TableCell>
                        <TableCell className="align-middle">
                          <Select
                            value={
                              visibleStages.some((s: any) => s.id === stageId)
                                ? stageId
                                : visibleStages[0]?.id || "new"
                            }
                            onValueChange={(nextStage) =>
                              void handleMoveStage(lead.id, nextStage as any)
                            }
                          >
                            <SelectTrigger
                              aria-label={`Alterar etapa de ${lead.full_name || lead.title}`}
                              className="h-11 min-h-11 sm:h-9 sm:min-h-9 w-44 text-xs rounded-lg bg-background"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {visibleStages.map((s: any) => (
                                <SelectItem key={s.id} value={s.id} className="text-xs">
                                  {s.title}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="align-middle font-mono tabular-nums text-sm font-bold text-foreground">
                          {estimatedCents > 0 ? formatMoney(estimatedCents) : "A definir"}
                        </TableCell>
                        <TableCell className="align-middle text-right">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => openLeadDetails(lead)}
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Abrir Ficha
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      ) : (
        <>
      {/* ── BARRA DE NAVEGAÇÃO RÁPIDA DE ETAPAS (MOBILE) ── */}
      <KanbanStageNavigatorBar
        stages={renderedStages.map((s: any) => ({
          id: s.id,
          label: s.title,
          count: (leadsByStage[s.id] || []).length,
          color: s.dotColor,
        }))}
        activeStageId={mobileActiveStage}
        onSelectStage={(stageId) => {
          setMobileActiveStage(stageId);
          scrollToColumn(stageId);
        }}
        canScrollLeft={canScrollLeft}
        canScrollRight={canScrollRight}
        onScrollLeft={() => scrollByStep("left")}
        onScrollRight={() => scrollByStep("right")}
      />

      {/* ── KANBAN BOARD FULL VERTICAL & HORIZONTAL (COLUNAS ALTAS & SETAS LATERAIS) ── */}
      <div className="relative flex-1 min-h-0 flex w-full">
        <KanbanEdgeScrollControls
          canScrollLeft={canScrollLeft}
          canScrollRight={canScrollRight}
          onScrollLeft={() => scrollByStep("left")}
          onScrollRight={() => scrollByStep("right")}
        />
        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 flex gap-4 overflow-x-auto sm:overflow-y-hidden scroll-area-kanban pb-2 pt-1 items-stretch snap-x snap-mandatory scroll-smooth waesy-kanban-strip"
        >
        {renderedStages.map((stage: any, stageIndex: number) => {
          const stageLeads = leadsByStage[stage.id] || [];

          const stageTotalCents = stageLeads.reduce(
            (sum: number, l: any) => sum + (l.estimated_value_cents || 0),
            0
          );

          const prevStage = stageIndex > 0 ? renderedStages[stageIndex - 1] : null;
          const nextStage = stageIndex < renderedStages.length - 1 ? renderedStages[stageIndex + 1] : null;
          const isDragOver = dragOverStageId === stage.id;

          return (
            <div
              key={stage.id}
              id={`kanban-col-${stage.id}`}
              data-kanban-col={stage.id}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dragOverStageId !== stage.id) setDragOverStageId(stage.id);
              }}
              onDragLeave={(e) => {
                if (dragOverStageId === stage.id && !e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragOverStageId(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverStageId(null);
                const droppedLeadId =
                  e.dataTransfer.getData("text/waesy-kanban-id") ||
                  e.dataTransfer.getData("text/plain");
                if (droppedLeadId) {
                  void handleMoveStage(droppedLeadId, stage.id);
                }
              }}
              className={cn(
                "flex flex-col rounded-2xl border border-border/50 bg-muted/35 dark:bg-muted/25 w-full sm:w-80 min-w-full sm:min-w-80 shrink-0 min-h-96 sm:min-h-0 sm:h-full transition-colors motion-reduce:transition-none duration-200 snap-center overflow-hidden",
                isDragOver && "ring-2 ring-primary/40 border-primary/40 bg-primary/5"
              )}
            >
              {/* Header da Coluna com Somatório e Ação Rápida sem Corte */}
              <div className="px-4 py-3 border-b border-border/40 bg-transparent shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className={cn("size-2 rounded-full shrink-0", stage.dotColor)} />
                    <h3 className="text-xs font-semibold text-foreground leading-tight break-words line-clamp-2" title={stage.title}>
                      {stage.title}
                    </h3>
                    <span className="text-2xs font-mono tabular-nums font-semibold px-2 py-0 h-5 inline-flex items-center rounded-md border border-border/50 bg-background/80 text-muted-foreground shrink-0">
                      {stageLeads.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {stageTotalCents > 0 && (
                      <span className="text-2xs font-mono tabular-nums font-semibold text-muted-foreground px-2 py-0 h-5 inline-flex items-center rounded-md bg-background/80">
                        {formatMoney(stageTotalCents)}
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setNewLeadTargetStage(stage.id);
                        setIsNewLeadOpen(true);
                      }}
                      /* design-lint-ignore DL-14 reason:"Gatilho compacto de adicao rapida no header de coluna desktop" expiry:"2027-12-31" */
                      className="size-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-card cursor-pointer min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                      title={`Novo em ${stage.title}`}
                    >
                      <Plus className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>

              {/* Lista de Cards da Coluna (Altura Total sem corte max-h-96) */}
              <div className="p-3 space-y-3 flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-waesy">
                {stageLeads.length === 0 ? (
                  <div className="min-h-24 flex flex-col items-center justify-center px-3 py-6 text-center text-muted-foreground/70 text-xs select-none">
                    <span>Sem oportunidades</span>
                  </div>
                ) : (
                  stageLeads.map((lead: any) =>
                    nicheBlueprint.isTourism ? (
                      <LeadCard
                        key={lead.id}
                        lead={lead}
                        currentStageId={stage.id}
                        stages={visibleStages.map((s: any) => ({ id: s.id, title: s.title }))}
                        team={team}
                        onOpenDetails={openLeadDetails}
                        onGenerateProposal={handleOpenProposalOrBudget}
                        onCalculateCommission={setCalculatorLead}
                        onOpenFlightGrid={setFlightLead}
                        onStageChange={(leadId, newStage) => handleMoveStage(leadId, newStage as any)}
                        onPromote={handlePromoteToCustomer}
                        onIgnoreLead={handleIgnoreLead}
                        onDelete={handleDeleteLead}
                        prevStageId={prevStage?.id}
                        nextStageId={nextStage?.id}
                      />
                    ) : (
                      <div
                        key={lead.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/waesy-kanban-id", String(lead.id));
                          e.dataTransfer.setData("text/plain", String(lead.id));
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        className="cursor-grab active:cursor-grabbing"
                      >
                        <UniversalKanbanCard
                          id={lead.id}
                          variant={nichePreset.cardVariant || "standard"}
                          title={sanitizeKanbanLeadTitle(lead.full_name, lead.phone)}
                          subtitle={
                            sanitizeKanbanLeadDestination(lead.destination, lead.destination_tags) !== "Destino a definir"
                              ? sanitizeKanbanLeadDestination(lead.destination, lead.destination_tags)
                              : lead.custom_fields?.source_listing_title ||
                                lead.source_detail ||
                                lead.phone ||
                                nicheTerminology.interestFieldLabel
                          }
                          description={
                            lead.notes && !looksLikeRawImportedTranscript(lead.notes)
                              ? lead.notes
                              : lead.message && !looksLikeRawImportedTranscript(lead.message)
                                ? lead.message
                                : undefined
                          }
                          valueCents={lead.estimated_value_cents || undefined}
                          assigneeName={
                            team.find((m: any) => (m.profile_id || m.id) === lead.assigned_to)?.full_name ||
                            team.find((m: any) => (m.profile_id || m.id) === lead.assigned_to)?.name
                          }
                          checklistTotal={Array.isArray(lead.checklist) ? lead.checklist.length : 0}
                          checklistDone={
                            Array.isArray(lead.checklist)
                              ? lead.checklist.filter((it: any) => it?.done).length
                              : 0
                          }
                          tags={(() => {
                            const dynamicTags = buildStructuredCustomFieldsSummaryRows(lead.custom_fields)
                              .slice(0, 2)
                              .map((row) => `${row.label}: ${row.value}`);
                            const cf = (lead.custom_fields || {}) as Record<string, any>;
                            const adLabel =
                              cf.utm_campaign ||
                              cf.campaign ||
                              (cf.ctwa_clid ? "Anúncio CTWA" : cf.gclid || cf.gbraid || cf.wbraid ? "Google Ads" : cf.meta_ad_id || cf.ad_id ? `Anúncio #${cf.meta_ad_id || cf.ad_id}` : cf.fbclid ? "Meta Ads" : null);
                            const attrTags = adLabel ? [`Origem: ${adLabel}`] : [];
                            const baseTags = Array.isArray(lead.tags) ? lead.tags : [];
                            return [...attrTags, ...baseTags, ...dynamicTags].slice(0, 4);
                          })()}
                          onSelect={() => openLeadDetails(lead)}
                          onIgnore={() => void handleIgnoreLead(lead.id, "ignored")}
                          onAdvance={
                            nextStage
                              ? () => handleMoveStage(lead.id, nextStage.id as any)
                              : undefined
                          }
                          advanceLabel={nextStage ? `Mover: ${nextStage.title}` : undefined}
                        />
                      </div>
                    ),
                  )
                )}
              </div>

              {/* Rodapé Ghost Discreto de Adição na Etapa */}
              <div className="p-2 border-t border-border/40 bg-transparent shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setNewLeadTargetStage(stage.id);
                    setIsNewLeadOpen(true);
                  }}
                  className="w-full justify-start h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-background/80 gap-2 cursor-pointer"
                >
                  <Plus className="size-3.5 shrink-0" />
                  <span>Adicionar</span>
                </Button>
              </div>
            </div>
          );
        })}
        </div>
      </div>
        </>
      )}

      {/* ── MODAL / SHEET LATERAL DE NOVA OPORTUNIDADE (PADRÃO ENTERPRISE) ── */}
      <Sheet open={isNewLeadOpen} onOpenChange={setIsNewLeadOpen}>
        <SheetContent side="right" className="w-full sm:max-w-2xl p-6 flex flex-col justify-between overflow-y-auto overscroll-contain scrollbar-waesy">
          <div className="space-y-6">
            <SheetHeader className="p-0 text-left space-y-1 border-b border-border/50 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-primary bg-primary/10 border border-primary/20 px-2 py-1 rounded-md">
                  Cockpit Comercial Enterprise
                </span>
                <span className="text-xs text-muted-foreground">Etapa: {STAGES.find((s) => s.id === newLeadTargetStage)?.title}</span>
              </div>
              <SheetTitle className="text-lg font-bold text-foreground">Nova Oportunidade Comercial</SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                Cadastre viajantes e viagens com todas as especificações de voo, hotel e passageiros.
              </SheetDescription>
            </SheetHeader>

            <form id="new-lead-form" onSubmit={handleCreateNewLead} className="space-y-5">
              {/* Bloco 1: Contato */}
              <div className="space-y-3 p-4 rounded-lg border border-border/60 bg-muted/20">
                <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                  <Users className="size-3.5 text-primary" />
                  <span>Contato Principal</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground/75 font-semibold">Nome Completo *</Label>
                    <Input
                      value={newLeadForm.name}
                      onChange={(e) => setNewLeadForm((prev) => ({ ...prev, name: e.target.value }))}
                      placeholder="Ex: Roberto Carlos Silva"
                      className="h-11 min-h-11 text-xs rounded-lg"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground/75 font-semibold">Telefone / WhatsApp *</Label>
                    <Input
                      value={newLeadForm.phone}
                      onChange={(e) => setNewLeadForm((prev) => ({ ...prev, phone: e.target.value }))}
                      placeholder="(49) 99999-9999"
                      className="h-11 min-h-11 text-xs rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground/75 font-semibold">E-mail</Label>
                    <Input
                      type="email"
                      value={newLeadForm.email}
                      onChange={(e) => setNewLeadForm((prev) => ({ ...prev, email: e.target.value }))}
                      placeholder="roberto@email.com"
                      className="h-11 min-h-11 text-xs rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground/75 font-semibold">Canal / Origem</Label>
                    <Select
                      value={newLeadForm.source}
                      onValueChange={(val) => setNewLeadForm((prev) => ({ ...prev, source: val }))}
                    >
                      <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg">
                        {LEAD_SOURCES.map((s) => (
                          <SelectItem key={s.value} value={s.value} className="text-xs">
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex items-center gap-2 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-400">
                  <UserCheck className="size-4 shrink-0" />
                  <span>Contato sincronizado diretamente com a Carteira de Clientes da loja.</span>
                </div>
              </div>

              {/* Bloco 2: Viagem, Destino & Período */}
              <div className="space-y-3 p-4 rounded-lg border border-border/60 bg-muted/20">
                <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                  <MapPin className="size-3.5 text-primary" />
                  <span>Destino e Período</span>
                </h4>
                <div className="space-y-4">
                  <TravelIntentAiImporter
                    mode="lead_intent"
                    onApply={(parsed) => {
                      if (parsed.destinations.length > 0) setNewLeadDestTags(parsed.destinations);
                      if (parsed.period.mode !== "unspecified") setNewLeadPeriodSpec(parsed.period);
                      if (parsed.rooms.length > 0) setNewLeadRooms(parsed.rooms);
                      setNewLeadRawMarkdown(parsed.rawMarkdownPreserved);
                      setNewLeadForm((prev) => ({
                        ...prev,
                        name: parsed.contact.fullName || prev.name,
                        phone: parsed.contact.whatsapp || prev.phone,
                        email: parsed.contact.email || prev.email,
                        destination:
                          parsed.destinations.length > 0
                            ? parsed.destinations.map((d) => d.label).join(", ")
                            : prev.destination,
                        interestPeriod: sanitizeConcisePeriodLabel(parsed.period.displayLabel) || prev.interestPeriod,
                        travelStart: parsed.period.startDate || prev.travelStart,
                        travelEnd: parsed.period.endDate || prev.travelEnd,
                        paxAdults: parsed.adultsCount,
                        paxChildren: parsed.childrenAges.length,
                        paxInfants: parsed.childrenAges.filter((a) => a <= 1).length,
                        paxAgesStr: parsed.childrenAges.join(", "),
                        estimatedValueCents: parsed.budget.maxTotalBudgetCents || prev.estimatedValueCents,
                      }));
                      toast.success("Dados extraídos com sucesso! Revise os campos abaixo.");
                    }}
                  />

                  <HiddenRawIntentDisclosure
                    rawText={newLeadRawMarkdown}
                    collapsedLabel="Texto original salvo oculto no card"
                    onClear={() => setNewLeadRawMarkdown("")}
                  />

                  <DestinationTagsPicker
                    value={newLeadDestTags}
                    legacyText={newLeadForm.destination}
                    onChange={(tags) => {
                      setNewLeadDestTags(tags);
                      setNewLeadForm((prev) => ({
                        ...prev,
                        destination: tags.map((t) => t.label).join(", "),
                      }));
                    }}
                  />

                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground font-semibold">Tipo de Interesse</Label>
                    <Select
                      value={newLeadForm.interestType}
                      onValueChange={(val) => setNewLeadForm((prev) => ({ ...prev, interestType: val }))}
                    >
                      <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg">
                        {INTEREST_TYPES.map((t) => (
                          <SelectItem key={t.value} value={t.value} className="text-xs">
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <TravelPeriodTagsPicker
                    value={newLeadPeriodSpec}
                    onChange={(nextPeriod) => {
                      setNewLeadPeriodSpec(nextPeriod);
                      setNewLeadForm((prev) => ({
                        ...prev,
                        travelStart: nextPeriod.startDate || "",
                        travelEnd: nextPeriod.endDate || "",
                        interestPeriod: nextPeriod.displayLabel || "",
                      }));
                    }}
                  />
                </div>
              </div>

              {/* Bloco 3: Quartos & Idades (0 a 17 anos) */}
              <div className="space-y-3 p-4 rounded-lg border border-border/60 bg-muted/20">
                <RoomOccupancyBuilder
                  value={newLeadRooms}
                  onChange={(nextRooms) => {
                    setNewLeadRooms(nextRooms);
                    const totalAdt = nextRooms.reduce((sum, r) => sum + (r.adultsCount || 1), 0);
                    const allAges = nextRooms.flatMap((r) => r.childrenAges || []);
                    setNewLeadForm((prev) => ({
                      ...prev,
                      paxAdults: totalAdt,
                      paxChildren: allAges.length,
                      paxInfants: allAges.filter((a) => a <= 1).length,
                      paxAgesStr: allAges.join(", "),
                    }));
                  }}
                />
              </div>

              {/* Bloco 4: Condições Comerciais */}
              <div className="space-y-3 p-4 rounded-lg border border-border/60 bg-muted/20">
                <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                  <DollarSign className="size-3.5 text-primary" />
                  <span>Condições Comerciais</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground/75 font-semibold">Orçamento Estimado (R$)</Label>
                    <CurrencyField
                      value={newLeadForm.estimatedValueCents}
                      onChange={(cents) => setNewLeadForm((prev) => ({ ...prev, estimatedValueCents: cents ?? 0 }))}
                      className="h-8 text-xs rounded-lg font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground/75 font-semibold">Vendedor Responsável</Label>
                    <Select
                      value={newLeadForm.assignedTo || "none"}
                      onValueChange={(val) => setNewLeadForm((prev) => ({ ...prev, assignedTo: val === "none" ? "" : val }))}
                    >
                      <SelectTrigger className="h-8 text-xs rounded-lg">
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg">
                        <SelectItem value="none" className="text-xs text-muted-foreground">
                          Sem responsável atribuído
                        </SelectItem>
                        {team.map((m: any) => (
                          <SelectItem key={m.id || m.profile_id} value={m.profile_id || m.id} className="text-xs">
                            {m.name || m.email}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Tags Avançadas de Segmentação */}
                <div className="space-y-1 pt-1">
                  <Label className="text-xs text-muted-foreground/75 font-semibold">Tags de Segmentação & Interesses</Label>
                  <AdvancedLeadTagsPicker
                    tags={newLeadForm.tags}
                    onChange={(nextTags) => setNewLeadForm((prev) => ({ ...prev, tags: nextTags }))}
                  />
                </div>

                {/* Lembretes, Alarmes & Follow-up Imediato */}
                <div className="space-y-1 pt-1">
                  <LeadRemindersManager
                    reminders={newLeadReminders}
                    onChange={(nextReminders, nextFollowUp) => {
                      setNewLeadReminders(nextReminders);
                      if (nextFollowUp !== undefined) {
                        setNewLeadFollowUpAt(nextFollowUp);
                      }
                    }}
                  />
                </div>

                <div className="space-y-1 pt-1">
                  <Label className="text-xs text-muted-foreground/75 font-semibold">Observações / Notas Iniciais</Label>
                  <Textarea
                    value={newLeadForm.notes}
                    onChange={(e) => setNewLeadForm((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Preferências de resort, restrições alimentares, comemoração especial..."
                    className="text-xs rounded-lg resize-none"
                    rows={2}
                  />
                </div>
              </div>
            </form>
          </div>

          <SheetFooter className="p-0 pt-4 border-t border-border/60 flex items-center justify-between gap-2 mt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsNewLeadOpen(false)}
              className="rounded-lg text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="new-lead-form"
              size="sm"
              disabled={isSubmittingNew}
              className="rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isSubmittingNew ? "Salvando no Funil..." : "Salvar no Funil"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ── FICHA 360° DO LEAD (DOSSIÊ ENTERPRISE UNIFICADO) ── */}
      {selectedLead && (
        <Sheet open={Boolean(selectedLead)} onOpenChange={() => setSelectedLead(null)}>
          <SheetContent
            side="right"
            size="70"
            className="p-0 flex flex-col h-full bg-background border-l border-border/60 overflow-hidden w-full max-sm:inset-0 sm:max-w-4xl md:max-w-5xl lg:sheet-page-70"
          >
            <TourismPipeCardDossier
              lead={selectedLead}
              stages={visibleStages}
              team={team}
              proposals={proposals || []}
              onClose={() => setSelectedLead(null)}
              onMoveStage={(leadId, stageId) => handleMoveStage(leadId, stageId as any)}
              onSaveLead={handleSaveLeadFromDossier}
              onPromoteToCustomer={(leadId) => handlePromoteToCustomer(leadId)}
              onIgnoreLead={handleIgnoreLead}
              onGenerateProposal={(leadData) => {
                setSelectedLead(null);
                handleOpenProposalOrBudget(leadData);
              }}
              onScheduleMeeting={async (data) => {
                await addLeadMeeting({ data });
                toast.success("Reunião agendada com sucesso!");
                router.invalidate();
              }}
              onIssueContract={async (data) => {
                const res = await issueLeadContract({ data });
                const updated360 = await getCustomer360Profile({ data: { leadId: data.leadId } });
                setCustomer360Data(updated360);
                return res;
              }}
              onCopyContractLink={(publicToken) => {
                navigator.clipboard.writeText(`${window.location.origin}/contrato/${publicToken}`);
                toast.success("Link de assinatura digital copiado!");
              }}
              onOpenInternalWhatsAppChat={handleOpenInternalWhatsAppChat}
              onToggleChecklist={(itemId) => handleToggleChecklist(itemId)}
              customer360Data={customer360Data}
              activeOnboardingForm={activeOnboardingForm}
            />
          </SheetContent>
        </Sheet>
      )}

      {/* ── Painel de Métricas do Funil Sob Demanda (Apple HIG) ── */}
      <WorkspaceDashboardSheet
        open={isDashboardOpen}
        onOpenChange={setIsDashboardOpen}
        title="Funil de Vendas"
        description="Indicadores de volume, taxas de conversão e negociações em andamento."
        metrics={[
          {
            id: "pipeline_val",
            label: "Em Negociação",
            value: formatMoney(totalPipelineCents),
            icon: DollarSign,
            trend: { value: "Ativo", direction: "up" },
            description: "Somatório de estimativas em negociação ativa",
          },
          {
            id: "leads_active",
            label: "Leads em Atendimento",
            value: leads.filter((l: any) => l.status !== "lost" && l.status !== "won" && l.status !== "converted").length,
            icon: Kanban,
            description: "Oportunidades em contato, qualificação ou proposta",
          },
          {
            id: "won_leads",
            label: "Vendas Fechadas (Ganhos)",
            value: leads.filter((l: any) => l.status === "won" || l.status === "converted").length,
            icon: CheckCircle2,
            trend: { value: "Sucesso", direction: "up" },
            description: "Pacotes e viagens confirmadas e emitidas",
          },
          {
            id: "lost_leads",
            label: "Leads Perdidos",
            value: leads.filter((l: any) => l.status === "lost").length,
            icon: Clock,
            trend: { value: "Declinados", direction: "down" },
            description: "Oportunidades sem retorno ou recusadas",
          },
          {
            id: "total_leads",
            label: "Total de Leads Cadastrados",
            value: leads.length,
            icon: Users,
            description: "Volume total de contatos no sistema",
          },
        ]}
        breakdown={{
          title: "Distribuição de Oportunidades por Canal",
          items: LEAD_SOURCES.map((src) => ({
            label: src.label,
            value: leads.filter((l: any) => l.source === src.value).length,
            total: Math.max(leads.length, 1),
            color: src.value === "whatsapp" ? "bg-emerald-500" : src.value === "instagram" ? "bg-pink-500" : "bg-primary",
          })),
        }}
      />

      {/* ── Modal de Customização de Colunas do Funil ── */}
      {storeId && (
        <KanbanColumnCustomizerModal
          open={isCustomizerOpen}
          onOpenChange={setIsCustomizerOpen}
          storeId={storeId}
          module="commercial_crm"
          stages={stages.map((s: any) => ({
            stage_key: s.id || s.stage_key,
            title: s.title,
            purpose: s.purpose || (s.id === "won" ? "won" : s.id === "lost" ? "lost" : "in_progress"),
            color: s.dotColor || s.color || "var(--primary)",
            sort_order: s.sort_order ?? 0,
            is_visible: s.is_visible !== false,
            sla_minutes: s.sla_minutes,
          }))}
          onStagesUpdated={(updated) => {
            setStages(updated.map((s: any) => ({
              id: s.stage_key,
              title: s.title,
              dotColor: getKanbanColumnDotClass(s.color),
              badgeClass: "bg-muted text-foreground",
              description: s.description || "",
              purpose: s.purpose || (s.stage_key === "won" ? "won" : s.stage_key === "lost" ? "lost" : "in_progress"),
              is_visible: s.is_visible !== false,
              sla_minutes: s.sla_minutes,
            })));
          }}
        />
      )}

      <IgnoredCommercialContactsDrawer
        open={isIgnoredDrawerOpen}
        onOpenChange={setIsIgnoredDrawerOpen}
        onRestoredOrCleaned={() => {
          router.invalidate();
        }}
      />

      {/* ── Transplante Modular Comercial (Órgãos Deep de Negociação) ── */}
      <LeadImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={() => router.invalidate()}
      />

      <UnifiedProposalWorkspace
        open={Boolean(proposalLead)}
        onOpenChange={(open) => {
          if (!open) setProposalLead(null);
        }}
        lead={proposalLead}
        mode="kanban_lead_quote"
        onCreated={() => router.invalidate()}
      />

      <CommercialBudgetPadSheet
        open={budgetPadLeadOpen}
        onOpenChange={(isOpen) => {
          setBudgetPadLeadOpen(isOpen);
          if (!isOpen) setBudgetPadTargetLead(null);
        }}
        initialLeadId={budgetPadTargetLead?.id || selectedLead?.id}
        initialClientData={{
          name: budgetPadTargetLead?.fullName || selectedLead?.full_name || selectedLead?.name || "",
          cpfOrCnpj:
            budgetPadTargetLead?.clientDocument ||
            selectedLead?.document ||
            selectedLead?.cpf_cnpj ||
            selectedLead?.custom_fields?.document ||
            "",
          phone: budgetPadTargetLead?.phone || selectedLead?.phone || "",
          email: budgetPadTargetLead?.email || selectedLead?.email || "",
          cityState: budgetPadTargetLead?.destination || selectedLead?.destination || "",
        }}
        initialNotes={(() => {
          const cf = budgetPadTargetLead?.customFields || selectedLead?.custom_fields || {};
          const rows = buildStructuredCustomFieldsSummaryRows(cf);
          const cfLines = rows.map((r) => `• ${r.label}: ${r.value}`).join("\n");
          const baseNotes = String(budgetPadTargetLead?.notes || selectedLead?.notes || "").trim();
          return [baseNotes, cfLines].filter(Boolean).join("\n\n");
        })()}
        initialItems={(() => {
          const target = budgetPadTargetLead || selectedLead;
          if (!target) return undefined;
          const itemTitle =
            target.customFields?.source_listing_title ||
            target.custom_fields?.source_listing_title ||
            target.destination ||
            "";
          const amount = Number(target.estimated_value_cents || 0);
          if (!itemTitle && amount <= 0) return undefined;
          return [
            {
              title: String(itemTitle || "Item / Serviço Solicitado"),
              unit: "un",
              quantity: 1,
              unitPriceCents: amount > 0 ? amount : 0,
            },
          ];
        })()}
      />

      <LeadCommissionCalculatorSheet
        isOpen={!!calculatorLead}
        onClose={() => setCalculatorLead(null)}
        lead={calculatorLead}
        onSuccess={() => router.invalidate()}
      />

      <LeadFlightGridSheet
        isOpen={!!flightLead}
        onClose={() => setFlightLead(null)}
        lead={flightLead}
        storeId={storeId}
        onSuccess={() => router.invalidate()}
      />

      {/* ── ONBOARDING GUIADO DO COMERCIAL ── */}
      <ModuleTourModal
        moduleId="comercial"
        moduleName="Comercial & CRM"
        slides={COMERCIAL_TOUR_SLIDES}
        isOpen={isTourOpen}
        onOpenChange={setIsTourOpen}
      />

      {/* ── Modal Canônico de Agendamento de Reunião com o Lead (lead_meetings) ── */}
      <Dialog open={meetingModalOpen} onOpenChange={setMeetingModalOpen}>
        <DialogContent className="sm:max-w-md p-6 rounded-2xl bg-card space-y-4">
          <DialogHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <Calendar className="size-4 text-primary" />
              <DialogTitle className="text-base font-bold text-foreground">
                Agendar Reunião com Lead
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              A reunião será registrada no histórico de atividades e na agenda do vendedor responsável.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmScheduleMeeting} className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Título do Compromisso</Label>
              <Input
                value={meetingTitle}
                onChange={(e) => setMeetingTitle(e.target.value)}
                placeholder="Ex: Alinhamento de Proposta de Pacote"
                required
                className="h-11 min-h-11 rounded-lg text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Data e Hora</Label>
                <Input
                  type="datetime-local"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  required
                  className="h-11 min-h-11 rounded-lg text-xs font-mono"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Formato</Label>
                <Select value={meetingType} onValueChange={(val: any) => setMeetingType(val)}>
                  <SelectTrigger className="h-11 min-h-11 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="call">Ligação Telefônica</SelectItem>
                    <SelectItem value="video">Vídeoconferência (Meet / Zoom)</SelectItem>
                    <SelectItem value="in_person">Presencial na Agência</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Duração Estimada</Label>
              <Select value={String(meetingDuration)} onValueChange={(val) => setMeetingDuration(Number(val))}>
                <SelectTrigger className="h-11 min-h-11 rounded-lg text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 minutos (Alinhamento rápido)</SelectItem>
                  <SelectItem value="30">30 minutos (Padrão)</SelectItem>
                  <SelectItem value="45">45 minutos (Apresentação completa)</SelectItem>
                  <SelectItem value="60">60 minutos (Consultoria / Fechamento)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Pauta / Observações (Opcional)</Label>
              <Textarea
                value={meetingNotes}
                onChange={(e) => setMeetingNotes(e.target.value)}
                placeholder="Ex: Apresentar opções de hotel em Gramado e condições parceladas."
                className="min-h-20 text-xs rounded-lg resize-none"
              />
            </div>

            <DialogFooter className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setMeetingModalOpen(false)}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSchedulingMeeting || !meetingDate}
                className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 px-5 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Calendar className="size-4" />
                <span>{isSchedulingMeeting ? "Agendando..." : "Confirmar Agendamento"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
