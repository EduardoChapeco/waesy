import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useMemo, useEffect, useRef } from "react";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Compass,
  Plus,
  Search,
  Users,
  Calendar,
  CheckCircle2,
  Clock,
  MoreVertical,
  Plane,
  Building2,
  Tag,
  DollarSign,
  Phone,
  Mail,
  ExternalLink,
  Kanban,
  FileText,
  Send,
  FileSignature,
  ArrowRight,
  TrendingUp,
  MapPin,
  Check,
  Eye,
  EyeOff,
  SlidersHorizontal,
  AlertTriangle,
  Luggage,
  ShieldAlert,
  ShieldCheck,
  Receipt,
  UserCheck,
  Upload,
  Calculator,
  MessageSquare,
  Trash2,
  Edit3,
  Copy,
  CreditCard,
  Percent,
  RotateCcw,
  History,
  Star,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  X,
  CheckSquare,
  Square,
  Share2,
  Link2,
  List,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CurrencyField } from "@/components/ui/currency-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { TravelerVerificationFlow } from "@/components/tourism/checkout/TravelerVerificationFlow";
import { TourismPipeCardDossier } from "@/components/tourism/crm/TourismPipeCardDossier";
import { toast } from "sonner";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import {
  listLeads,
  updateLeadStatus,
  updateLeadDetails,
  promoteLeadToCustomer,
  createLead,
  toggleLeadChecklist,
  deleteLead,
  persistLeadMove,
  ignoreLeadInCommercialFunnel,
  restoreLead,
  getCustomer360Profile,
  issueLeadContract,
  listCustomers,
  addLeadMeeting,
} from "@/services/crm.functions";
import { listStoreTrips, convertProposalToTrip } from "@/services/travel-lifecycle.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import {
  listAgencyTravelProposals,
  bundleTravelProposalsIntoSingleLink,
  duplicateTravelProposal,
  deleteTravelProposal,
  updateTravelProposal,
} from "@/services/travel-proposal.functions";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { listDepartureCards, resolveAirlineCheckinUrl } from "@/services/travel-departures.functions";
import { listTravelSaleFinancialSheets } from "@/services/travel-financials.functions";
import { listTeamMembers } from "@/services/admin-team.functions";
import { getStoreOnboardingForms } from "@/services/lead-forms.functions";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet, type MetricCardItem } from "@/components/workspace/workspace-dashboard-sheet";
import { UnifiedProposalWorkspace, type UnifiedProposalWorkspaceLead } from "@/components/tourism/unified-proposal-workspace";
import { deriveTripDatesAndCities } from "@/lib/travel/trip-dates";
import { LeadCard } from "@/components/tourism/crm/LeadCard";
import { LeadImportModal } from "@/components/commercial/lead-import-modal";
import { LeadCommissionCalculatorSheet } from "@/components/commercial/lead-commission-calculator-sheet";
import { LeadFlightGridSheet } from "@/components/commercial/lead-flight-grid-sheet";
import { KanbanColumnCustomizerModal } from "@/components/workspace/kanban/kanban-column-customizer-modal";
import {
  KanbanStageNavigatorBar,
  KanbanEdgeScrollControls,
  useKanbanHorizontalScroll,
} from "@/components/workspace/kanban/kanban-stage-navigator";
import { IgnoredCommercialContactsDrawer } from "@/components/workspace/kanban/ignored-commercial-contacts-drawer";
import { TourismProposalsManager } from "@/components/tourism/proposals/TourismProposalsManager";
import { isProposalPendingClientReview } from "@/components/tourism/proposals/proposal-ui-helpers";
import { Customer360PrintableDossier } from "@/components/dossier/customer-360-printable-dossier";
import { DestinationTagsPicker } from "@/components/tourism/shared/destination-tags-picker";
import { TravelPeriodTagsPicker } from "@/components/tourism/shared/travel-period-tags-picker";
import { RoomOccupancyBuilder } from "@/components/tourism/shared/room-occupancy-builder";
import { TravelIntentAiImporter } from "@/components/tourism/shared/travel-intent-ai-importer";
import { HiddenRawIntentDisclosure } from "@/components/tourism/shared/hidden-raw-intent-disclosure";
import { AdvancedLeadTagsPicker } from "@/components/tourism/crm/advanced-lead-tags-picker";
import { LeadRemindersManager, type LeadReminderItem } from "@/components/tourism/crm/lead-reminders-manager";
import type {
  StructuredDestinationTag,
  StructuredPeriodSpec,
  StructuredRoomOccupancy,
} from "@/lib/travel/opportunity-matching-engine";
import { sanitizeConcisePeriodLabel } from "@/lib/travel/lead-display-sanitizer";
import { EmptyState } from "@/components/state/states";
import { listKanbanStages, type KanbanStageDTO } from "@/services/kanban-config.functions";
import {
  getNicheKanbanStages,
  getNicheKanbanTerminology,
  doesLeadBelongToStage,
  resolveKanbanStageSynonym,
  formatKanbanActionError,
  getKanbanColumnDotClass,
  partitionLeadsIntoKanbanColumns,
} from "@/lib/niches/kanban-niche-taxonomy";

export const Route = createFileRoute("/workspace/turismo/")({
  head: () => ({
    meta: [{ title: "Turismo & Viagens | Cockpit Operacional Workspace" }],
  }),
  validateSearch: (search: Record<string, unknown>): { leadId?: string; createProposal?: string } => ({
    leadId: typeof search.leadId === "string" ? search.leadId : undefined,
    createProposal: typeof search.createProposal === "string" ? search.createProposal : undefined,
  }),
  staleTime: 60_000,
  gcTime: 300_000,
  loader: async ({ context }) => {
    try {
      const store = await ensureWorkspaceStoreSettings((context as any)?.queryClient);
      const [leadsRes, proposalsRes, tripsRes, departuresRes, sheetsRes, customersRes, teamRes, kanbanStages] = await Promise.all([
        listLeads().catch(() => []),
        listAgencyTravelProposals().catch(() => []),
        listStoreTrips({ data: { status: "all" } }).catch(() => []),
        listDepartureCards({ data: {} }).catch(() => []),
        listTravelSaleFinancialSheets({ data: {} }).catch(() => []),
        listCustomers({ data: {} }).catch(() => []),
        listTeamMembers().catch(() => []),
        store?.id ? listKanbanStages({ data: { storeId: store.id, module: "turismo", niche: "turismo", department: "comercial" } }).catch(() => []) : [],
      ]);
      return {
        leads: leadsRes || [],
        proposals: proposalsRes || [],
        trips: tripsRes || [],
        departures: departuresRes || [],
        sheets: sheetsRes || [],
        customers: Array.isArray(customersRes) ? customersRes : (customersRes as any)?.customers || [],
        team: teamRes || [],
        store,
        kanbanStages: (kanbanStages || []) as KanbanStageDTO[],
      };
    } catch (err) {
      console.error("[loader:workspace.turismo.index] Loader fallback:", err);
      return {
        leads: [],
        proposals: [],
        trips: [],
        departures: [],
        sheets: [],
        customers: [],
        team: [],
        store: null,
        kanbanStages: [],
      };
    }
  },
  component: () => (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Cockpit de Turismo"
      toolDescription="O cockpit operacional de turismo, cotações e viagens é exclusivo para agências de turismo e operadoras."
    >
      <WorkspaceTurismoCockpitPage />
    </NicheOperationalGuard>
  ),
});

type TourismLeadStage = string;

interface TourismStageConfig {
  id: TourismLeadStage;
  title: string;
  dotColor: string;
  description: string;
  purpose?: string;
  is_visible?: boolean;
}

const TOURISM_TAXONOMY_TERMINOLOGY = getNicheKanbanTerminology("tourism");

const TOURISM_STAGES: TourismStageConfig[] = getNicheKanbanStages("tourism").map((s) => ({
  id: s.stage_key,
  title: s.title,
  dotColor: getKanbanColumnDotClass(s.color),
  description: s.description,
  purpose: s.purpose,
  is_visible: s.is_visible,
}));

export const INTEREST_TYPES = TOURISM_TAXONOMY_TERMINOLOGY.interestTypes;

export const LEAD_SOURCES = TOURISM_TAXONOMY_TERMINOLOGY.leadSources;

export const POPULAR_TAGS = [
  { name: "Família", tone: "info" },
  { name: "Lua de Mel", tone: "accent" },
  { name: "Alta Renda", tone: "success" },
  { name: "Resort All-Inclusive", tone: "warning" },
  { name: "Internacional", tone: "primary" },
  { name: "Urgente", tone: "danger" },
  { name: "Grupo", tone: "secondary" },
];

export const DEFAULT_CHECKLIST_TEMPLATE = TOURISM_TAXONOMY_TERMINOLOGY.defaultChecklist;

const initialNewLeadState = {
  clientId: "",
  name: "",
  email: "",
  phone: "",
  destination: "",
  originCity: "",
  originIata: "",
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
  tags: [] as string[],
  customChecklist: DEFAULT_CHECKLIST_TEMPLATE,
  notes: "",
};

export default function WorkspaceTurismoCockpitPage() {
  const {
    leads: initialLeads,
    proposals: initialProposals,
    trips: initialTrips,
    departures: initialDepartures,
    sheets: initialSheets,
    customers: initialCustomers,
    team: initialTeam = [],
    store,
    kanbanStages = [],
  } = Route.useLoaderData();
  const router = useRouter();
  const routeSearch = Route.useSearch();
  const handledDeepLinkRef = useRef<string>("");
  const queryClient = useQueryClient();
  const storeId = store?.id || "";

  const [stages, setStages] = useState<any[]>(() => {
    if (kanbanStages && kanbanStages.length > 0 && kanbanStages.some((s: any) => s.stage_key === "todo") === false) {
      return kanbanStages.map((s: any) => ({
        id: s.stage_key,
        title: s.title,
        dotColor: getKanbanColumnDotClass(s.color),
        description: s.description || "",
        purpose: s.purpose,
        is_visible: s.is_visible !== false,
      }));
    }
    return TOURISM_STAGES;
  });

  const visibleStages = useMemo(() => {
    return stages.filter((s: any) => s.is_visible !== false);
  }, [stages]);

  const [isIgnoredDrawerOpen, setIsIgnoredDrawerOpen] = useState(false);
  const {
    scrollContainerRef,
    canScrollLeft,
    canScrollRight,
    scrollByStep,
    scrollToColumn,
  } = useKanbanHorizontalScroll(visibleStages.length);

  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [temperatureFilter, setTemperatureFilter] = useState("all");
  const [mobileActiveStage, setMobileActiveStage] = useState<TourismLeadStage>("new");
  const [selectedLead, setSelectedLead] = useState<any | null>(null);
  const [proposalLead, setProposalLead] = useState<UnifiedProposalWorkspaceLead | null>(null);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [calculatorLead, setCalculatorLead] = useState<any | null>(null);
  const [flightLead, setFlightLead] = useState<any | null>(null);
  const [activeViewTab, setActiveViewTab] = useState<"dashboard" | "kanban" | "viagens" | "propostas" | "comissoes">("kanban");
  const [leadDrawerTab, setLeadDrawerTab] = useState<
    "viagem" | "cliente360" | "contratos" | "onboarding" | "checklist" | "anamnese" | "reuniao" | "lgpd" | "pagamento"
  >("viagem");
  const [isBundlingProposals, setIsBundlingProposals] = useState(false);

  // Novo Lead / Oportunidade
  const [isNewLeadOpen, setIsNewLeadOpen] = useState(false);
  const [newLeadTargetStage, setNewLeadTargetStage] = useState<string>("new");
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
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);
  const [leadToDeleteId, setLeadToDeleteId] = useState<string | null>(null);
  const [isDeletingLead, setIsDeletingLead] = useState(false);
  const [proposalsPresetStatus, setProposalsPresetStatus] = useState<
    "todos" | "approved" | undefined
  >(undefined);
  const [crmViewMode, setCrmViewMode] = useState<"kanban" | "list">(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("waesy.turismo.crmViewMode");
      if (saved === "list" || saved === "kanban") return saved;
    }
    return "kanban";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("waesy.turismo.crmViewMode", crmViewMode);
    }
  }, [crmViewMode]);

  // Reunião
  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingObjective, setMeetingObjective] = useState("");
  const [meetingRoomUrl, setMeetingRoomUrl] = useState("");
  const [meetingDate, setMeetingDate] = useState("");
  const [meetingType, setMeetingType] = useState<"call" | "video" | "in_person">("call");
  const [isSavingMeeting, setIsSavingMeeting] = useState(false);

  // Contrato Digital
  const [contractForm, setContractForm] = useState({
    title: "",
    packageSummary: "",
    totalValueCents: 0,
    paymentConditions: "Entrada + saldo em até 10x sem juros",
  });
  const [isIssuingContract, setIsIssuingContract] = useState(false);

  // Perfil do Cliente & Dossiê
  const [customer360Data, setCustomer360Data] = useState<{
    customer: any;
    otherLeads: any[];
    contracts: any[];
    activities: any[];
    meetings?: any[];
    trips?: any[];
    incidents?: any[];
    proposals?: any[];
  } | null>(null);
  const [isLoading360, setIsLoading360] = useState(false);

  // Onboarding Forms da Loja
  const { data: onboardingFormsData } = useQuery({
    queryKey: ["store-onboarding-forms", storeId],
    queryFn: () => getStoreOnboardingForms({ data: { storeId: storeId || undefined } }),
    enabled: Boolean(storeId),
  });
  const [selectedOnboardingFormSlug, setSelectedOnboardingFormSlug] = useState<string>("");

  const activeOnboardingForm =
    (onboardingFormsData?.availableForms || []).find((f: any) => f.slug === selectedOnboardingFormSlug) ||
    onboardingFormsData?.defaultForm ||
    null;

  // TanStack Queries
  const { data: leads = initialLeads, refetch: refetchLeads } = useQuery({
    queryKey: ["tourism-cockpit-leads"],
    queryFn: () => listLeads(),
    initialData: initialLeads,
  });

  const { data: team = initialTeam } = useQuery({
    queryKey: ["agency-team-members"],
    queryFn: () => listTeamMembers(),
    initialData: initialTeam,
  });

  const { data: proposals = initialProposals } = useQuery({
    queryKey: ["agency-proposals"],
    queryFn: () => listAgencyTravelProposals(),
    initialData: initialProposals,
  });

  const { data: trips = initialTrips } = useQuery({
    queryKey: ["tourism-trips-list"],
    queryFn: () => listStoreTrips({ data: { status: "all" } }),
    initialData: initialTrips,
  });

  const { data: departures = initialDepartures } = useQuery({
    queryKey: ["tourism-departures-list"],
    queryFn: () => listDepartureCards({ data: {} }),
    initialData: initialDepartures,
  });

  const { data: sheets = initialSheets } = useQuery({
    queryKey: ["tourism-financial-sheets"],
    queryFn: () => listTravelSaleFinancialSheets({ data: {} }),
    initialData: initialSheets,
  });

  const { data: customers = initialCustomers } = useQuery({
    queryKey: ["crm-customers-list"],
    queryFn: () => listCustomers({ data: {} }),
    initialData: initialCustomers,
  });

  const syncProposalCaches = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["agency-proposals"] }),
      queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] }),
      queryClient.invalidateQueries({ queryKey: ["crm-leads"] }),
      queryClient.invalidateQueries({ queryKey: ["customer-360-profile"] }),
      router.invalidate(),
    ]);
  };

  // Conversão Direta de Proposta em Viagem Confirmada (Dossiê + Embarque + Financeiro)
  const handleConvertProposalToTrip = async (proposalId: string) => {
    try {
      const res = await convertProposalToTrip({ data: { proposalId, allowAdminOverride: true } });
      toast.success(`Viagem ${res.tripNumber} gerada com dossiê, embarque e ficha financeira!`);
      queryClient.invalidateQueries({ queryKey: ["tourism-trips-list"] });
      queryClient.invalidateQueries({ queryKey: ["tourism-departures-list"] });
      queryClient.invalidateQueries({ queryKey: ["tourism-financial-sheets"] });
      await syncProposalCaches();
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível converter a proposta em viagem.");
    }
  };

  const handlePublishProposal = async (proposalId: string) => {
    try {
      const res = await updateTravelProposal({ data: { id: proposalId, patch: { status: "sent" } } });
      toast.success("Proposta publicada! O cliente já pode visualizar e aceitar online.");
      if ((res?.matchedLeadsCount || 0) > 0) {
        toast.info(`Radar encontrou ${res.matchedLeadsCount} outro(s) lead(s) compatível(is) com esta proposta!`);
        queryClient.invalidateQueries({ queryKey: ["unified-radar-opportunities"] });
      }
      await syncProposalCaches();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao publicar proposta.");
    }
  };

  const handleArchiveProposal = async (proposalId: string) => {
    try {
      await updateTravelProposal({ data: { id: proposalId, patch: { status: "expired" } } });
      toast.success("Proposta arquivada.");
      await syncProposalCaches();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao arquivar proposta.");
    }
  };

  const handleCopyProposalLink = async (prop: any) => {
    if (!prop?.public_token) return;
    let publishedNow = false;
    try {
      if (prop.status === "draft") {
        await updateTravelProposal({ data: { id: prop.id, patch: { status: "sent" } } });
        publishedNow = true;
      }
      const url = `${window.location.origin}/proposta/${prop.public_token}`;
      await navigator.clipboard.writeText(url);
      toast.success(
        publishedNow
          ? "Proposta publicada e link público copiado!"
          : "Link público da proposta copiado!",
      );
      if (publishedNow) {
        await syncProposalCaches();
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível copiar o link da proposta.");
    }
  };

  const handleDuplicateProposal = async (proposalId: string) => {
    try {
      await duplicateTravelProposal({ data: { id: proposalId } });
      toast.success("Proposta duplicada com sucesso!");
      await syncProposalCaches();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao duplicar proposta.");
    }
  };

  const handleDeleteProposal = async (proposalId: string) => {
    await deleteTravelProposal({ data: { id: proposalId } });
    setCustomer360Data((prev) =>
      prev
        ? {
            ...prev,
            proposals: (prev.proposals || []).filter((p: any) => p.id !== proposalId),
          }
        : prev,
    );
    toast.success("Proposta excluída com sucesso!");
    await syncProposalCaches();
  };

  // Movimentação de Estágio no Funil (com suporte a Sondagem e Briefing, sinônimos de nicho e colunas customizadas)
  const handleMoveStage = async (leadId: string, nextStatus: string) => {
    const prevLeads = queryClient.getQueryData<any[]>(["tourism-cockpit-leads"]) || leads;
    queryClient.setQueryData<any[]>(["tourism-cockpit-leads"], (old) => {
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
    if (selectedLead?.id === leadId) {
      setSelectedLead((prev: any) =>
        prev
          ? {
              ...prev,
              status: nextStatus,
              pipeline_stage: nextStatus,
              custom_fields: {
                ...(prev.custom_fields && typeof prev.custom_fields === "object" ? prev.custom_fields : {}),
                kanban_stage_key: nextStatus,
              },
            }
          : null,
      );
    }

    try {
      await persistLeadMove({
        data: {
          leadId,
          toStatus: nextStatus,
          reorderedIds: [],
          module: "turismo",
        },
      });
      const resolvedStage = resolveKanbanStageSynonym(
        nextStatus,
        stages.map((s: any) => ({ stage_key: s.id, title: s.title, purpose: s.purpose })),
        "tourism",
      );
      const stageName = stages.find((s: any) => s.id === nextStatus)?.title || resolvedStage.title || nextStatus;
      toast.success(`Oportunidade movida para "${stageName}"`, {
        action: {
          label: "Ver coluna",
          onClick: () => {
            setMobileActiveStage(nextStatus);
            scrollToColumn(nextStatus);
          },
        },
      });

      if (nextStatus === "won" || resolvedStage.purpose === "won") {
        const linkedProposal = proposals.find(
          (p: any) =>
            p.lead_id === leadId ||
            p.quote_id === leadId ||
            (selectedLead?.full_name && p.customer_name === selectedLead.full_name),
        );
        if (linkedProposal?.id) {
          try {
            await convertProposalToTrip({
              data: { proposalId: linkedProposal.id, allowAdminOverride: true },
            });
            queryClient.invalidateQueries({ queryKey: ["tourism-trips-list"] });
            queryClient.invalidateQueries({ queryKey: ["tourism-departures-list"] });
            queryClient.invalidateQueries({ queryKey: ["tourism-financial-sheets"] });
          } catch (convertErr: any) {
            console.warn("[workspace.turismo.index] Falha ao converter proposta em viagem:", convertErr);
            toast.error(
              convertErr?.message ||
                "Oportunidade marcada como ganha, mas houve falha ao converter a proposta em viagem.",
            );
          }
        }
      }

      await refetchLeads();
      queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
    } catch (err: any) {
      queryClient.setQueryData(["tourism-cockpit-leads"], prevLeads);
      toast.error(formatKanbanActionError(err, "Não foi possível mover a oportunidade para esta etapa."));
    }
  };

  // Ocultar Contato no Funil Comercial (Não é Lead / Equipe Interna) sem afetar o WhatsApp
  const handleIgnoreLead = async (
    leadId: string,
    scope: "ignored" | "internal_team" | "supplier" = "ignored",
  ) => {
    const prevLeads = queryClient.getQueryData<any[]>(["tourism-cockpit-leads"]) || leads;
    const targetLead = (Array.isArray(leads) ? leads : []).find((l: any) => l.id === leadId);
    queryClient.setQueryData<any[]>(["tourism-cockpit-leads"], (old) =>
      Array.isArray(old) ? old.filter((l) => l.id !== leadId) : old,
    );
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
                void refetchLeads();
                queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
                queryClient.invalidateQueries({ queryKey: ["ignored-commercial-contacts"] });
              });
            },
          },
        },
      );
      await refetchLeads();
      queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
      queryClient.invalidateQueries({ queryKey: ["ignored-commercial-contacts"] });
    } catch (err: any) {
      queryClient.setQueryData(["tourism-cockpit-leads"], prevLeads);
      toast.error(err?.message || "Não foi possível ocultar o contato do funil.");
    }
  };

  // Exclusão de Lead
  const handleDeleteLead = (leadId: string) => {
    setLeadToDeleteId(leadId);
  };

  const confirmDeleteLead = async () => {
    if (!leadToDeleteId) return;
    setIsDeletingLead(true);
    try {
      await deleteLead({ data: { leadId: leadToDeleteId } });
      toast.success("Oportunidade removida com sucesso!");
      await refetchLeads();
      queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
      if (selectedLead?.id === leadToDeleteId) setSelectedLead(null);
      setLeadToDeleteId(null);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao excluir oportunidade.");
    } finally {
      setIsDeletingLead(false);
    }
  };

  // Conversão de Lead para Carteira de Clientes
  const handlePromoteToCustomer = async (leadId: string) => {
    try {
      const res = await promoteLeadToCustomer({ data: { leadId } });
      toast.success(
        res.isAlreadyCustomer
          ? "Lead vinculado com sucesso ao cliente existente!"
          : "Lead promovido com sucesso para a Carteira de Clientes!"
      );
      await refetchLeads();
      queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
      queryClient.invalidateQueries({ queryKey: ["crm-customers-list"] });
      let profile360: any = null;
      if (selectedLead?.id === leadId) {
        setSelectedLead((prev: any) => (prev ? { ...prev, customer_id: res.customerId } : null));
        try {
          profile360 = await getCustomer360Profile({ data: { leadId } });
          setCustomer360Data(profile360);
        } catch {
          // fallback silencioso
        }
      }
      return { ...res, profile360 };
    } catch (err: any) {
      toast.error(err?.message || "Erro ao converter lead.");
      throw err;
    }
  };

  // Criação de Nova Oportunidade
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

      await createLead({
        data: {
          fullName: newLeadForm.name.trim(),
          email: newLeadForm.email.trim() || null,
          phone: newLeadForm.phone.trim() || null,
          destination: destText,
          destinationTags: newLeadDestTags,
          originCity: newLeadForm.originCity.trim() || null,
          originIata: newLeadForm.originIata.trim() || null,
          interestType: newLeadForm.interestType || null,
          interestPeriod: newLeadPeriodSpec.displayLabel || newLeadForm.interestPeriod.trim() || null,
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
          status: newLeadTargetStage as any,
          assignedTo: newLeadForm.assignedTo || null,
          followUpAt: newLeadFollowUpAt,
          reminders: newLeadReminders,
          tags: newLeadForm.tags,
          checklist: newLeadForm.customChecklist,
          notes: newLeadForm.notes.trim() || null,
        },
      });

      toast.success("Oportunidade adicionada com sucesso ao funil comercial!");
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
      await refetchLeads();
      queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar oportunidade.");
    } finally {
      setIsSubmittingNew(false);
    }
  };

  const buildProposalPayloadFromLead = (lead: any): UnifiedProposalWorkspaceLead => {
    const cf = lead.custom_fields && typeof lead.custom_fields === "object" ? lead.custom_fields : {};
    const ocr = cf.ocr_extracted_quote && typeof cf.ocr_extracted_quote === "object" ? cf.ocr_extracted_quote : {};
    const derived = deriveTripDatesAndCities({
      travelStart: lead.travel_start || ocr.travel_start || cf.travel_start,
      travelEnd: lead.travel_end || ocr.travel_end || cf.travel_end,
      origin: ocr.origin || cf.origin,
      destination: lead.destination || ocr.destination,
      flights: Array.isArray(cf.quote_flights) && cf.quote_flights.length > 0 ? cf.quote_flights : ocr.flights,
      hotels: Array.isArray(cf.quote_hotels) && cf.quote_hotels.length > 0 ? cf.quote_hotels : ocr.hotels,
    });
    return {
      id: lead.id,
      fullName: lead.full_name,
      phone: lead.phone,
      email: lead.email,
      clientDocument: String(lead.document || lead.cpf_cnpj || cf.document || ""),
      origin: derived.origin || undefined,
      destination: derived.destination || lead.destination,
      estimated_value_cents: lead.estimated_value_cents,
      passenger_count: (lead.pax_adults || 2) + (lead.pax_children || 0),
      departureDate: derived.departureDate || lead.travel_start,
      returnDate: derived.returnDate || lead.travel_end,
      travel_start: derived.departureDate || lead.travel_start,
      travel_end: derived.returnDate || lead.travel_end,
      adultsCount: lead.pax_adults || 2,
      childrenCount: lead.pax_children || 0,
      childrenAges: Array.isArray(lead.pax_ages)
        ? lead.pax_ages
        : Array.isArray(cf.children_ages)
          ? cf.children_ages
          : undefined,
      roomOccupancies: Array.isArray(lead.room_occupancies)
        ? lead.room_occupancies
        : Array.isArray(cf.room_occupancies)
          ? cf.room_occupancies
          : undefined,
      pets: Array.isArray(cf.pets) ? cf.pets : undefined,
      notes: lead.notes || "",
      customFields: cf,
      sourceListingId: lead.source_listing_id || cf.source_listing_id || "",
      sourceListingOrigin: lead.source_listing_origin || cf.source_listing_origin || "",
      paxList: Array.isArray(lead.pax_list) ? lead.pax_list : undefined,
      boardingPoint: cf.boarding_point ? String(cf.boarding_point) : undefined,
      departureOption: cf.departure_option || undefined,
      cruises: lead.cruises || cf.cruises || cf.quote_cruises || undefined,
    };
  };

  // Abertura do Drawer com Carregamento Completo
  const openLeadDetails = (lead: any) => {
    setSelectedLead(lead);
    setContractForm({
      title: lead.destination
        ? `Contrato de Viagem - ${lead.destination}`
        : `Contrato de Prestação de Serviços - ${lead.full_name || "Cliente"}`,
      packageSummary: lead.destination
        ? `Pacote Turístico completo para ${lead.destination}.`
        : "Prestação de serviços turísticos conforme proposta comercial.",
      totalValueCents: lead.estimated_value_cents || 0,
      paymentConditions: "Entrada + saldo em até 10x sem juros",
    });
    setLeadDrawerTab("viagem");
    setIsLoading360(true);
    getCustomer360Profile({ data: { leadId: lead.id } })
      .then((res) => setCustomer360Data(res))
      .catch((err) => console.warn("Erro ao buscar perfil do cliente:", err))
      .finally(() => setIsLoading360(false));
  };

  useEffect(() => {
    const targetLeadId = routeSearch.leadId;
    if (!targetLeadId) return;
    const deepKey = `${targetLeadId}:${routeSearch.createProposal || ""}`;
    if (handledDeepLinkRef.current === deepKey || leads.length === 0) return;

    const matched = leads.find((l: any) => l.id === targetLeadId);
    if (matched) {
      handledDeepLinkRef.current = deepKey;
      openLeadDetails(matched);
      if (routeSearch.createProposal === "1") {
        setProposalLead(buildProposalPayloadFromLead(matched));
      }
    }
  }, [routeSearch.leadId, routeSearch.createProposal, leads]);

  // Salvar Alterações do Perfil do Cliente no Lead (preserva campos não enviados em saves parciais)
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
      await refetchLeads();
      queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
      setSelectedLead((prev: any) => (prev ? { ...prev, ...updatedData } : null));
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar alterações da oportunidade.");
      throw err;
    }
  };

  // Checklist do Lead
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
      await refetchLeads();
      queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar checklist.");
    }
  };

  // Emissão de Contrato Digital
  const handleIssueContract = async (contractData?: {
    leadId?: string;
    contractTitle?: string;
    packageSummary?: string;
    totalValueCents?: number;
    paymentConditions?: string;
  }) => {
    if (!selectedLead) return;
    const targetTitle = contractData?.contractTitle || contractForm.title;
    if (!targetTitle.trim()) {
      toast.error("Informe o título do contrato.");
      return;
    }
    const targetSummary = contractData?.packageSummary !== undefined ? contractData.packageSummary : contractForm.packageSummary;
    if (!targetSummary.trim()) {
      toast.error("Informe o resumo dos serviços contratados.");
      return;
    }
    try {
      setIsIssuingContract(true);
      const res = await issueLeadContract({
        data: {
          leadId: contractData?.leadId || selectedLead.id,
          contractTitle: targetTitle.trim(),
          packageSummary: targetSummary.trim(),
          totalValueCents: contractData?.totalValueCents || contractForm.totalValueCents || selectedLead.estimated_value_cents || 0,
          paymentConditions: contractData?.paymentConditions || contractForm.paymentConditions || "A combinar",
        },
      });
      toast.success(`Contrato gerado com sucesso! Token: ${res.publicToken}`);
      const updated360 = await getCustomer360Profile({ data: { leadId: selectedLead.id } });
      setCustomer360Data(updated360);
      await refetchLeads();
      return res;
    } catch (err: any) {
      toast.error(err?.message || "Erro ao emitir contrato.");
      throw err;
    } finally {
      setIsIssuingContract(false);
    }
  };

  const handleCopyContractLink = async (publicToken: string) => {
    const url = `${window.location.origin}/contrato/${publicToken}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link de assinatura digital copiado!");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível copiar o link.");
    }
  };

  // Onboarding Links & Disparo WhatsApp (Ficha de Passageiros / Anamnese / Acompanhantes)
  const handleCopyOnboardingFormLink = async () => {
    if (!selectedLead) return;
    const token = selectedLead.magic_token || selectedLead.id;
    const url = `${window.location.origin}/m/lead/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link da ficha de anamnese e acompanhantes copiado!");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const handleSendOnboardingFormWhatsApp = () => {
    if (!selectedLead) return;
    const cleanPhone = (selectedLead.phone || "").replace(/\D/g, "");
    if (!cleanPhone) {
      toast.error("O lead não possui telefone cadastrado para envio via WhatsApp.");
      return;
    }
    const token = selectedLead.magic_token || selectedLead.id;
    const url = `${window.location.origin}/m/lead/${token}`;
    const firstName = (selectedLead.full_name || "Olá").split(" ")[0];
    const msg = `Olá, ${firstName}! Para agilizar sua reserva e roteiro${selectedLead.destination ? ` para *${selectedLead.destination}*` : ""}, preencha sua ficha de passageiro, anamnese e acompanhantes pelo link seguro:\n\n${url}`;

    const formattedPhone = cleanPhone.startsWith("55") ? cleanPhone : `55${cleanPhone}`;
    window.open(`https://wa.me/${formattedPhone}?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const handleCopyMagicLink = async () => {
    if (!selectedLead) return;
    const token = selectedLead.magic_token || selectedLead.id;
    const url = `${window.location.origin}/m/lead/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link do formulário autônomo copiado!");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível copiar o link.");
    }
  };

  // Filtragem de Leads com Responsáveis e Canais
  const filteredLeads = useMemo(() => {
    return leads.filter((l: any) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchName = l.full_name?.toLowerCase().includes(q);
        const matchEmail = l.email?.toLowerCase().includes(q);
        const matchPhone = l.phone?.includes(q);
        const matchDest = l.destination?.toLowerCase().includes(q);
        const matchPeriod = l.interest_period?.toLowerCase().includes(q);
        if (!matchName && !matchEmail && !matchPhone && !matchDest && !matchPeriod) return false;
      }
      if (ownerFilter !== "all" && l.assigned_to !== ownerFilter) return false;
      if (
        sourceFilter !== "all" &&
        l.source !== sourceFilter &&
        l.acquisition_channel !== sourceFilter
      )
        return false;
      if (temperatureFilter !== "all") {
        const rawTemp = String(l.temperature || l.custom_fields?.temperature || "").toLowerCase();
        const lastDate = l.last_contacted_at || l.created_at;
        const daysInactive = lastDate ? Math.floor(Math.abs(Date.now() - new Date(lastDate).getTime()) / (1000 * 60 * 60 * 24)) : 0;
        const isCold = rawTemp === "cold" || rawTemp === "frio" || daysInactive >= 10;
        const isHot = rawTemp === "hot" || rawTemp === "quente" || ((l.estimated_value_cents || 0) >= 1200000 && !isCold);
        const resolvedTemp = isHot ? "hot" : isCold ? "cold" : "warm";
        if (resolvedTemp !== temperatureFilter) return false;
      }
      return true;
    });
  }, [leads, search, ownerFilter, sourceFilter, temperatureFilter]);

  // Agrupamento por Estágio Canônico com Particionamento Exato (Zero Leads Invisíveis / Zero Vazamento de Arquivados)
  const kanbanPartition = useMemo(() => {
    const visibleStageDescriptors = visibleStages.map((s: any) => ({
      stage_key: s.id,
      title: s.title,
      purpose: s.purpose,
      is_visible: s.is_visible !== false,
    }));
    return partitionLeadsIntoKanbanColumns(filteredLeads, visibleStageDescriptors, "tourism");
  }, [filteredLeads, visibleStages]);

  const renderedStages = useMemo(() => {
    if (kanbanPartition.hiddenStageLeads.length === 0) return visibleStages;
    return [
      ...visibleStages,
      {
        id: "__hidden_stages__",
        title: "Etapas Ocultas",
        dotColor: "bg-muted-foreground",
        description: "Oportunidades alocadas em colunas ocultas na configuração",
        purpose: "in_progress",
        is_visible: true,
      },
    ];
  }, [visibleStages, kanbanPartition.hiddenStageLeads.length]);

  const leadsByStage = useMemo(() => {
    const map: Record<string, any[]> = { ...kanbanPartition.byStageKey };
    if (!map["new"]) map["new"] = [];
    if (!map["won"]) {
      const wonStage = stages.find((s: any) => s.id === "won" || s.purpose === "won");
      map["won"] = wonStage ? map[wonStage.id] || [] : [];
    }
    if (kanbanPartition.hiddenStageLeads.length > 0) {
      map["__hidden_stages__"] = kanbanPartition.hiddenStageLeads;
    }
    return map;
  }, [kanbanPartition, stages]);

  // Data Base de Hoje
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  // Voos no Dia (Hoje)
  const todayDepartures = useMemo(() => {
    return departures.filter((d: any) => {
      if (!d.departure_date) return false;
      const date = new Date(d.departure_date);
      return (
        date.getDate() === today.getDate() &&
        date.getMonth() === today.getMonth() &&
        date.getFullYear() === today.getFullYear()
      );
    });
  }, [departures, today]);

  // Viajantes em Viagem (Em trânsito no destino)
  const activeInTransit = useMemo(() => {
    return departures.filter((d: any) => {
      if (d.stage === "in_travel") return true;
      if (!d.departure_date) return false;
      const dep = new Date(d.departure_date);
      const ret = d.return_date ? new Date(d.return_date) : null;
      if (ret) {
        return today >= dep && today <= ret;
      }
      return false;
    });
  }, [departures, today]);

  // Embarques Próximos (Próximos 7 dias)
  const upcomingWeekDepartures = useMemo(() => {
    return departures.filter((d: any) => {
      if (!d.departure_date) return false;
      const diffDays = Math.ceil((new Date(d.departure_date).getTime() - today.getTime()) / 86400000);
      return diffDays >= 0 && diffDays <= 7;
    });
  }, [departures, today]);

  // Alertas de Documentos / Check-in
  const documentationAlerts = useMemo(() => {
    return departures.filter((d: any) => {
      if (!d.departure_date) return false;
      const diffDays = Math.ceil((new Date(d.departure_date).getTime() - today.getTime()) / 86400000);
      const pct = d.checklist_completed_pct ?? 0;
      return (diffDays >= 0 && diffDays <= 3 && pct < 100) || d.has_urgent_alert;
    });
  }, [departures, today]);

  // Recebíveis / Faturas da Semana
  const pendingReceivablesWeek = useMemo(() => {
    return sheets.filter((s: any) => {
      if (s.receivable_status === "a_receber" || s.receivable_status === "parcialmente_recebido") {
        if (!s.expected_receipt_date) return true;
        const diffDays = Math.ceil((new Date(s.expected_receipt_date).getTime() - today.getTime()) / 86400000);
        return diffDays >= -7 && diffDays <= 7;
      }
      return false;
    });
  }, [sheets, today]);

  const totalPendingReceivablesCents = useMemo(() => {
    return pendingReceivablesWeek.reduce((acc: number, s: any) => {
      const exp = s.expected_receipt_cents || s.agency_revenue_cents || 0;
      const rec = s.received_cents || 0;
      return acc + Math.max(0, exp - rec);
    }, 0);
  }, [pendingReceivablesWeek]);

  // Métricas do Cockpit
  const pipelineMetrics = useMemo(() => {
    const totalLeads = leads.length;
    const totalPipelineCents = leads.reduce(
      (acc: number, l: any) => acc + (l.estimated_value_cents || 0),
      0
    );
    const wonCount = leadsByStage.won.length;
    const activeTripsCount = trips.length;

    return {
      totalLeads,
      totalPipelineCents,
      wonCount,
      activeTripsCount,
    };
  }, [leads, leadsByStage, trips]);

  const dashboardMetricCards: MetricCardItem[] = [
    {
      id: "pipeline_val",
      label: "Negociações Ativas",
      value: formatMoney(pipelineMetrics.totalPipelineCents),
      icon: DollarSign,
      description: "Valor total das oportunidades em aberto",
    },
    {
      id: "total_leads",
      label: "Oportunidades Ativas",
      value: pipelineMetrics.totalLeads,
      icon: Users,
      description: "Passageiros e famílias em atendimento",
    },
    {
      id: "won_sales",
      label: "Vendas Concluídas",
      value: pipelineMetrics.wonCount,
      icon: CheckCircle2,
      description: "Pacotes fechados com sucesso",
    },
    {
      id: "active_trips",
      label: "Viagens Confirmadas",
      value: pipelineMetrics.activeTripsCount,
      icon: Compass,
      description: "Roteiros ativos e com passageiros alocados",
    },
  ];

  return (
    <div
      className={cn(
        "w-full flex-1 flex flex-col min-h-0 px-0 animate-in fade-in duration-200",
        activeViewTab === "kanban"
          ? "sm:h-full min-h-0 sm:overflow-hidden gap-2 pb-20 sm:pb-0"
          : "space-y-3 pb-16 lg:pb-2"
      )}
    >
      {/* ── ALERTA DE PROPOSTAS COM ACEITE REAL DO CLIENTE AGUARDANDO CONVERSÃO ── */}
      {(() => {
        const clientAcceptedPendingProposals = proposals.filter((p: any) =>
          isProposalPendingClientReview(p),
        );
        if (clientAcceptedPendingProposals.length === 0) return null;
        return (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <span className="inline-flex size-2 rounded-full bg-emerald-500" />
              <span>
                <strong>{clientAcceptedPendingProposals.length}</strong>{" "}
                {clientAcceptedPendingProposals.length === 1
                  ? "proposta aceita pelo cliente aguardando revisão ou conversão em viagem."
                  : "propostas aceitas pelos clientes aguardando revisão ou conversão em viagem."}
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setProposalsPresetStatus("approved");
                setActiveViewTab("propostas");
              }}
              className="h-11 min-h-11 text-xs font-semibold rounded-lg border-emerald-500/40 hover:bg-emerald-500/10"
            >
              Ver Propostas Aceitas
            </Button>
          </div>
        );
      })()}

      {/* ── BARRA OPERACIONAL CANÔNICA (SILENCIOSA, ULTRAMINIMALISTA E ALTA DENSIDADE) ── */}
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "kanban", label: "Kanban", icon: Kanban, count: kanbanPartition.activeCount },
          { id: "comissoes", label: "Vendas & Comissões", icon: DollarSign, count: sheets.length },
          { id: "dashboard", label: "Painel & Alertas", icon: Compass },
          { id: "propostas", label: "Propostas", icon: FileText, count: proposals.length },
          { id: "viagens", label: "Viagens", icon: Plane, count: trips.length },
        ]}
        activeTab={activeViewTab}
        onTabChange={(tabId) => {
          if (tabId !== "propostas") setProposalsPresetStatus(undefined);
          setActiveViewTab(tabId as any);
        }}
        viewModes={
          activeViewTab === "kanban"
            ? [
                { id: "list", label: "Lista", icon: List },
                { id: "kanban", label: "Kanban", icon: Kanban },
              ]
            : undefined
        }
        activeViewMode={activeViewTab === "kanban" ? crmViewMode : undefined}
        onViewModeChange={
          activeViewTab === "kanban"
            ? (mode) => setCrmViewMode(mode === "list" ? "list" : "kanban")
            : undefined
        }
        searchValue={
          activeViewTab === "kanban" || activeViewTab === "viagens" ? search : undefined
        }
        onSearchChange={
          activeViewTab === "kanban" || activeViewTab === "viagens" ? setSearch : undefined
        }
        searchPlaceholder={
          activeViewTab === "viagens"
            ? "Buscar viagem por destino ou cliente..."
            : TOURISM_TAXONOMY_TERMINOLOGY.searchPlaceholder
        }
        filters={
          activeViewTab === "kanban"
            ? [
                {
                  id: "temperature",
                  label: "Temperatura",
                  value: temperatureFilter,
                  options: [
                    { label: "Todas Temperaturas", value: "all" },
                    { label: "Quente", value: "hot" },
                    { label: "Morno", value: "warm" },
                    { label: "Frio", value: "cold" },
                  ],
                  onChange: setTemperatureFilter,
                },
                {
                  id: "owner",
                  label: "Responsável",
                  value: ownerFilter,
                  options: [
                    { label: "Todos os Responsáveis", value: "all" },
                    ...team.map((m: any) => ({
                      label: m.full_name || m.name || "Membro",
                      value: m.profile_id || m.id,
                    })),
                  ],
                  onChange: setOwnerFilter,
                },
                {
                  id: "source",
                  label: "Origem",
                  value: sourceFilter,
                  options: [
                    { label: "Todas as Origens", value: "all" },
                    ...LEAD_SOURCES.map((s) => ({ label: s.label, value: s.value })),
                  ],
                  onChange: setSourceFilter,
                },
              ]
            : undefined
        }
        onMetricsClick={activeViewTab === "propostas" ? undefined : () => setIsDashboardOpen(true)}
        onColumnsClick={activeViewTab === "kanban" ? () => setIsCustomizerOpen(true) : undefined}
        secondaryActions={
          activeViewTab === "kanban"
            ? [
                {
                  label: "Minhas Vendas & Ranking",
                  icon: TrendingUp,
                  onClick: () => router.navigate({ to: "/workspace/turismo/minhas-vendas" }),
                  variant: "outline",
                },
                {
                  label: "Comissões & Operadoras",
                  icon: Receipt,
                  onClick: () => router.navigate({ to: "/workspace/turismo/comissoes" }),
                  variant: "outline",
                },
                {
                  label: "Metas & IA",
                  icon: Compass,
                  onClick: () => router.navigate({ to: "/workspace/relatorios/metas" }),
                  variant: "outline",
                },
                {
                  label: "Nova Proposta",
                  icon: FileText,
                  onClick: () =>
                    setProposalLead({
                      id: "",
                      fullName: "",
                      destination: "",
                      passenger_count: 2,
                    }),
                  variant: "outline",
                },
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
              ]
            : undefined
        }
        primaryAction={
          activeViewTab === "kanban"
            ? {
                label: "Nova Oportunidade",
                icon: Plus,
                onClick: () => {
                  setNewLeadTargetStage("new");
                  setIsNewLeadOpen(true);
                },
              }
            : activeViewTab === "viagens"
              ? {
                  label: "Gerenciar Viagens",
                  icon: Plane,
                  onClick: () => router.navigate({ to: "/workspace/turismo/viagens" }),
                }
              : undefined
        }
      />

      {/* ── CONTEÚDO DA VISÃO ATIVA ── */}

      {/* ABA DE DESTAQUE: VENDAS DO MÊS, COMISSÕES, PREMIAÇÕES & OPERADORAS */}
      {activeViewTab === "comissoes" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl border border-border bg-card space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Vendas Lançadas</span>
                <DollarSign className="size-4 text-primary" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-foreground">
                {formatMoney(
                  sheets.reduce((acc: number, s: any) => acc + Number(s.gross_sale_cents || 0), 0),
                )}
              </div>
              <p className="text-xs text-muted-foreground">{sheets.length} operação(ões) registradas</p>
            </div>

            <div className="p-4 rounded-2xl border border-primary/30 bg-primary/5 space-y-1">
              <div className="flex items-center justify-between text-primary">
                <span className="text-xs font-semibold">Receita Agência (Comissão + Over)</span>
                <TrendingUp className="size-4 text-primary" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-primary">
                {formatMoney(
                  sheets.reduce((acc: number, s: any) => acc + Number(s.agency_revenue_cents || 0), 0),
                )}
              </div>
              <p className="text-xs text-muted-foreground">Base tributável e margem líquida</p>
            </div>

            <div className="p-4 rounded-2xl border border-border bg-card space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Premiação Variável por Desempenho</span>
                <ShieldCheck className="size-4 text-emerald-600" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatMoney(
                  sheets.reduce(
                    (acc: number, s: any) => acc + Number(s.agent_commission_total_cents || 0),
                    0,
                  ),
                )}
              </div>
              <p className="text-xs text-muted-foreground">Bonificação comercial com recibo formal</p>
            </div>

            <div className="p-4 rounded-2xl border border-border bg-card space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">A Receber de Operadoras</span>
                <Receipt className="size-4 text-warning-strong" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-warning-strong">
                {formatMoney(totalPendingReceivablesCents)}
              </div>
              <p className="text-xs text-muted-foreground">Borderôs e conciliação bancária</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="p-4 rounded-2xl border border-border bg-card flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <Badge variant="secondary" className="text-xs">Produção Individual & Geral</Badge>
                <h3 className="text-sm font-bold text-foreground">
                  Minhas Vendas, Ranking Agente a Agente & Recibos de Premiação
                </h3>
                <p className="text-xs text-muted-foreground">
                  Cada consultor acompanha suas vendas, crescimento mensal e assina seus recibos; a gerência vê a agência inteira e liquida premiações comerciais.
                </p>
              </div>
              <Button
                asChild
                variant="outline"
                className="h-11 min-h-11 w-full justify-between focus-visible:ring-2"
              >
                <Link to="/workspace/turismo/minhas-vendas">
                  <span>Abrir Painel de Vendas & Recibos</span>
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>

            <div className="p-4 rounded-2xl border border-border bg-card flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <Badge variant="outline" className="text-xs">Backoffice & Operadoras</Badge>
                <h3 className="text-sm font-bold text-foreground">
                  Comissões, Over (PIX 0% vs Financiado) & Borderôs de Operadoras
                </h3>
                <p className="text-xs text-muted-foreground">
                  Planilha de faixas progressivas, 8 blocos auditáveis, baixa real de operadoras e emissão de NFS-e sobre a receita da agência.
                </p>
              </div>
              <Button
                asChild
                variant="outline"
                className="h-11 min-h-11 w-full justify-between focus-visible:ring-2"
              >
                <Link to="/workspace/turismo/comissoes">
                  <span>Abrir Gestão de Comissões & Operadoras</span>
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>

            <div className="p-4 rounded-2xl border border-border bg-card flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <Badge variant="outline" className="text-xs">Metas & Previsão</Badge>
                <h3 className="text-sm font-bold text-foreground">
                  Metas e Previsão de Vendas
                </h3>
                <p className="text-xs text-muted-foreground">
                  Acompanhe o ritmo de vendas, metas da equipe e a previsão de fechamento do mês.
                </p>
              </div>
              <Button
                asChild
                variant="outline"
                className="h-11 min-h-11 w-full justify-between focus-visible:ring-2"
              >
                <Link to="/workspace/relatorios/metas">
                  <span>Abrir Metas</span>
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 0. PAINEL EXECUTIVO DO PROPRIETÁRIO / GERENTE (DASHBOARD GERAL) */}
      {activeViewTab === "dashboard" && (
        <div className="space-y-6">
          {/* Grade Superior de KPIs em Superfícies Squircle */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl border border-border/60 bg-card space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Voos no Dia</span>
                <Plane className="size-3.5 text-primary" />
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground">
                {todayDepartures.length}
              </div>
              <p className="text-xs text-muted-foreground">Partidas programadas hoje</p>
            </div>

            <div className="p-4 rounded-2xl border border-border/60 bg-card space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Viajantes em Viagem</span>
                <Luggage className="size-3.5 text-emerald-600" />
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground">
                {activeInTransit.length}
              </div>
              <p className="text-xs text-muted-foreground">Passageiros no destino</p>
            </div>

            <div className="p-4 rounded-2xl border border-border/60 bg-card space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Embarques Próximos</span>
                <Calendar className="size-3.5 text-indigo-600" />
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground">
                {upcomingWeekDepartures.length}
              </div>
              <p className="text-xs text-muted-foreground">Nos próximos 7 dias</p>
            </div>

            <div className="p-4 rounded-2xl border border-border/60 bg-card space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold">Atenção Check-in</span>
                <AlertTriangle className="size-3.5 text-warning-strong" />
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground">
                {documentationAlerts.length}
              </div>
              <p className="text-xs text-muted-foreground">Pendências críticas</p>
            </div>

            <div className="p-4 rounded-2xl border border-foreground/15 bg-foreground text-background space-y-1 col-span-2 sm:col-span-1">
              <div className="flex items-center justify-between text-background/75">
                <span className="text-xs font-semibold">Recebíveis da Semana</span>
                <span className="text-2xs font-mono font-bold px-2 py-1 rounded-full bg-emerald-500/20 text-emerald-400">
                  Comissões
                </span>
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-background break-words">
                {formatMoney(totalPendingReceivablesCents)}
              </div>
              <p className="text-xs text-background/70">Aéreo + hotel + pacotes</p>
            </div>
          </div>

          {/* Duas Colunas Operacionais */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Coluna 1: Voos do Dia & Próximas 48h */}
            <div className="space-y-4">
              {/* Voos no Dia */}
              <div className="rounded-2xl border border-border/60 bg-card p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <div className="flex items-center gap-2">
                    <Plane className="size-4 text-primary" />
                    <h2 className="text-xs font-bold text-foreground">Embarques de Hoje</h2>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs">
                    {todayDepartures.length}
                  </Badge>
                </div>

                {todayDepartures.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground border border-dashed border-border/40 rounded-lg">
                    Nenhum voo programado para embarque hoje
                  </div>
                ) : (
                  <div className="space-y-2">
                    {todayDepartures.map((d: any) => {
                      const checkinUrl = resolveAirlineCheckinUrl(d.airline_code);
                      return (
                        <div
                          key={d.id}
                          className="p-3 rounded-lg border border-border/60 bg-muted/10 space-y-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="font-bold text-foreground block">{d.client_name}</span>
                              <span className="text-muted-foreground">{d.destination}</span>
                            </div>
                            <span className="font-mono font-semibold text-primary">
                              {d.airline_code ? `${d.airline_code} ${d.flight_number || ""}` : "Voo Direto"}
                            </span>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-border/30">
                            {d.airline_locator ? (
                              <div className="flex items-center gap-1 font-mono text-xs">
                                <span className="text-muted-foreground">PNR:</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(d.airline_locator || "");
                                    toast.success(`Localizador ${d.airline_locator} copiado!`);
                                  }}
                                  className="font-bold text-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  {d.airline_locator}
                                </button>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">Sem localizador</span>
                            )}

                            {checkinUrl && (
                              <a
                                href={checkinUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                              >
                                <ExternalLink className="size-3" />
                                <span>Check-in CIA</span>
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Embarques Próximos & Checklist */}
              <div className="rounded-lg border border-border/60 bg-card p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <div className="flex items-center gap-2">
                    <Clock className="size-4 text-indigo-600" />
                    <h2 className="text-xs font-bold text-foreground">Próximos Embarques</h2>
                  </div>
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="h-11 min-h-11 px-3 text-xs text-primary hover:bg-primary/10 gap-1 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Link to="/workspace/turismo/embarques">
                      <span>Ver Todos</span>
                      <ArrowRight className="size-3" />
                    </Link>
                  </Button>
                </div>

                {upcomingWeekDepartures.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground border border-dashed border-border/40 rounded-lg">
                    Nenhum embarque previsto nos próximos 7 dias
                  </div>
                ) : (
                  <div className="space-y-2">
                    {upcomingWeekDepartures.slice(0, 5).map((d: any) => {
                      const diffDays = Math.ceil((new Date(d.departure_date).getTime() - today.getTime()) / 86400000);
                      const pct = d.checklist_completed_pct ?? 0;
                      return (
                        <div
                          key={d.id}
                          className="p-3 rounded-lg border border-border/50 bg-background flex items-center justify-between text-xs gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-bold text-foreground block truncate">{d.client_name}</span>
                            <span className="text-muted-foreground truncate block">{d.destination}</span>
                          </div>

                          <div className="text-right shrink-0">
                            <span className={`text-xs font-mono font-bold px-2 py-1 rounded ${
                              diffDays <= 2 ? "bg-red-500/10 text-red-600" : "bg-muted text-muted-foreground"
                            }`}>
                              {diffDays === 0 ? "Hoje" : diffDays === 1 ? "Amanhã" : `em ${diffDays}d`}
                            </span>
                            <span className="block text-xs text-muted-foreground mt-1">
                              Checklist {pct}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Coluna 2: Viajantes em Viagem & Faturas da Semana */}
            <div className="space-y-4">
              {/* Viajantes em Viagem */}
              <div className="rounded-lg border border-border/60 bg-card p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <div className="flex items-center gap-2">
                    <Luggage className="size-4 text-emerald-600" />
                    <h2 className="text-xs font-bold text-foreground">Viajantes no Destino</h2>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs">
                    {activeInTransit.length}
                  </Badge>
                </div>

                {activeInTransit.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground border border-dashed border-border/40 rounded-lg">
                    Nenhum passageiro atualmente em trânsito no destino
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeInTransit.map((d: any) => (
                      <div
                        key={d.id}
                        className="p-3 rounded-lg border border-border/50 bg-background flex items-center justify-between text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-bold text-foreground block truncate">{d.client_name}</span>
                          <span className="text-muted-foreground truncate block">
                            {d.destination} {d.hotel_name ? `• ${d.hotel_name}` : ""}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <Badge variant="outline" className="text-xs text-emerald-600 border-border/60 font-mono">
                            Em Viagem
                          </Badge>
                          {d.return_date && (
                            <span className="block text-xs text-muted-foreground mt-1">
                              Retorno: {formatIsoDatePtBr(d.return_date)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recebíveis de Operadoras */}
              <div className="rounded-lg border border-border/60 bg-card p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <div className="flex items-center gap-2">
                    <Receipt className="size-4 text-primary" />
                    <h2 className="text-xs font-bold text-foreground">Comissões a Receber</h2>
                  </div>
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="h-11 min-h-11 px-3 text-xs text-primary hover:bg-primary/10 gap-1 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Link to="/workspace/turismo/comissoes">
                      <span>Ver Fichas</span>
                      <ArrowRight className="size-3" />
                    </Link>
                  </Button>
                </div>

                {pendingReceivablesWeek.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground border border-dashed border-border/40 rounded-lg">
                    Nenhuma fatura de comissão pendente com vencimento na semana
                  </div>
                ) : (
                  <div className="space-y-2">
                    {pendingReceivablesWeek.slice(0, 5).map((s: any) => {
                      const amount = (s.expected_receipt_cents || s.agency_revenue_cents || 0) - (s.received_cents || 0);
                      return (
                        <div
                          key={s.id}
                          className="p-3 rounded-lg border border-border/50 bg-background flex items-center justify-between text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-bold text-foreground block truncate">
                              {s.primary_operator} • {s.locator_code || s.internal_code}
                            </span>
                            <span className="text-muted-foreground truncate block">
                              Cliente: {s.client_name}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-mono font-bold text-primary block">
                              {formatMoney(Math.max(0, amount))}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {s.expected_receipt_date ? `Vence: ${s.expected_receipt_date}` : "A receber"}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 1. FUNIL DE VENDAS (MODO LISTA OU KANBAN WIDESCREEN) */}
      {activeViewTab === "kanban" && crmViewMode === "list" && (
        <div className="rounded-2xl border border-border/70 bg-card overflow-hidden">
          {filteredLeads.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Nenhuma oportunidade encontrada para os filtros ativos.
            </div>
          ) : (
            <div className="overflow-x-auto scroll-area-carousel native-scroll">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead>Cliente</TableHead>
                    <TableHead>Destino</TableHead>
                    <TableHead>Etapa</TableHead>
                    <TableHead>Temperatura</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLeads.map((lead: any) => {
                    const cf = (lead.custom_fields || {}) as Record<string, any>;
                    const destinationLabel =
                      lead.destination ||
                      cf.destination ||
                      cf.destino ||
                      lead.title ||
                      "Destino a definir";
                    const temp = String(lead.temperature || cf.temperature || "warm").toLowerCase();
                    const tempLabel = temp === "hot" ? "Quente" : temp === "cold" ? "Frio" : "Morno";
                    const stageId = String(lead.pipeline_stage || lead.status || visibleStages[0]?.id || "new");
                    const estimatedCents = Number(
                      lead.estimated_value_cents ?? cf.estimated_value_cents ?? 0,
                    );
                    return (
                      <TableRow key={lead.id} className="hover:bg-muted/30 transition-colors">
                        <TableCell className="align-middle py-3">
                          <div className="space-y-1">
                            <div className="font-semibold text-sm text-foreground">
                              {lead.full_name || lead.name || lead.title || "Oportunidade"}
                            </div>
                            {(lead.phone || lead.email) && (
                              <div className="text-xs text-muted-foreground font-mono">
                                {lead.phone || lead.email}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="align-middle">
                          <div className="space-y-1">
                            <div className="text-sm font-medium text-foreground">
                              {destinationLabel}
                            </div>
                            {cf.interest_period && (
                              <div className="text-xs text-muted-foreground">
                                {cf.interest_period}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="align-middle">
                          <Select
                            value={
                              visibleStages.some((s: any) => s.id === stageId)
                                ? stageId
                                : visibleStages[0]?.id || "new"
                            }
                            onValueChange={(nextStage) => handleMoveStage(lead.id, nextStage)}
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
                        <TableCell className="align-middle">
                          <Badge variant="outline" className="text-xs font-medium">
                            {tempLabel}
                          </Badge>
                        </TableCell>
                        <TableCell className="align-middle font-mono tabular-nums text-sm font-bold text-foreground">
                          {estimatedCents > 0 ? formatMoney(estimatedCents) : "A definir"}
                        </TableCell>
                        <TableCell className="align-middle text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => setProposalLead(buildProposalPayloadFromLead(lead))}
                              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              Proposta
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => openLeadDetails(lead)}
                              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              Abrir Ficha
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {activeViewTab === "kanban" && crmViewMode === "kanban" && (
        <div className="flex-1 flex flex-col min-h-0 gap-3">
          {/* Barra Canônica de Navegação Rápida de Etapas (Desktop + Mobile) */}
          <KanbanStageNavigatorBar
            stages={renderedStages.map((stage: any) => ({
              id: stage.id,
              label: stage.title,
              count: (leadsByStage[stage.id] || []).length,
              color: stage.dotColor,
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

          {/* Trilho Horizontal Widescreen Desktop + Setas Laterais Discretas + Coluna Ativa Mobile */}
          <div className="relative flex-1 min-h-0 flex w-full">
            <KanbanEdgeScrollControls
              canScrollLeft={canScrollLeft}
              canScrollRight={canScrollRight}
              onScrollLeft={() => scrollByStep("left")}
              onScrollRight={() => scrollByStep("right")}
            />
            {/* design-lint-ignore DL-27 reason:"Trilho horizontal canonico com rolagem suave para colunas do funil de atendimento" expiry:"2027-12-31" */}
            {/* design-lint-ignore DL-30 reason:"Trilho horizontal canonico com rolagem suave para colunas do funil de atendimento" expiry:"2027-12-31" */}
            <div
              ref={scrollContainerRef}
              className="flex gap-4 overflow-x-auto sm:overflow-y-hidden scroll-area-kanban pb-2 pt-1 items-stretch snap-x snap-mandatory scroll-smooth w-full flex-1 min-h-0 select-none waesy-kanban-strip"
            >
            {renderedStages.map((stage: any, stageIndex: number) => {
              const stageLeads = leadsByStage[stage.id] || [];
              const stageTotalCents = stageLeads.reduce(
                (sum: number, l: any) => sum + (l.estimated_value_cents || 0),
                0
              );
              const prevStage = stageIndex > 0 ? renderedStages[stageIndex - 1] : null;
              const nextStage = stageIndex < renderedStages.length - 1 ? renderedStages[stageIndex + 1] : null;
              const isMobileHidden = mobileActiveStage !== stage.id;
              const isDragOver = dragOverStageId === stage.id;

              return (
                <div
                  key={stage.id}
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
                    "flex-none w-full sm:w-80 snap-start rounded-2xl border border-border/50 bg-muted/35 dark:bg-muted/25 transition-colors motion-reduce:transition-none flex flex-col sm:h-full sm:min-h-0 overflow-hidden",
                    isDragOver && "ring-2 ring-primary/40 border-primary/40 bg-primary/5",
                    isMobileHidden && "hidden sm:flex"
                  )}
                >
                  {/* Cabeçalho da Coluna com Indicador Discreto, Título sem Corte, Somatório Tabular e Ação Rápida */}
                  <div className="px-4 py-3 border-b border-border/40 bg-transparent flex items-center justify-between shrink-0 gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className={cn("size-2 rounded-full shrink-0", stage.dotColor)} />
                      <span className="text-xs font-semibold tracking-tight text-foreground leading-tight break-words line-clamp-2" title={stage.title}>
                        {stage.title}
                      </span>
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
                        size="iconSm"
                        onClick={() => {
                          setNewLeadTargetStage(stage.id);
                          setIsNewLeadOpen(true);
                        }}
                        /* design-lint-ignore DL-14 reason:"Gatilho compacto de adicao rapida no header de coluna desktop" expiry:"2027-12-31" */
                        className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 rounded-lg border border-transparent hover:border-border/70 text-muted-foreground hover:text-foreground hover:bg-card cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                        title={`Novo lead em ${stage.title}`}
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Área de Rolagem Isolada dos Cards (Colunas Altas) */}
                  <div className="p-3 space-y-3 flex-none sm:flex-1 sm:min-h-0 sm:overflow-y-auto sm:overscroll-contain scrollbar-waesy">
                    {stageLeads.length === 0 ? (
                      <div className="min-h-24 py-6 px-3 flex flex-col items-center justify-center text-center text-xs text-muted-foreground/70 select-none">
                        <span>Sem oportunidades</span>
                      </div>
                    ) : (
                      stageLeads.map((lead: any) => (
                        <LeadCard
                          key={lead.id}
                          lead={lead}
                          currentStageId={stage.id}
                          stages={visibleStages.map((s: any) => ({ id: s.id, title: s.title }))}
                          team={team}
                          onOpenDetails={openLeadDetails}
                          onGenerateProposal={(lead) => setProposalLead(buildProposalPayloadFromLead(lead))}
                          onOpenFlightGrid={setFlightLead}
                          onStageChange={(leadId, newStage) => handleMoveStage(leadId, newStage)}
                          onPromote={handlePromoteToCustomer}
                          onIgnoreLead={handleIgnoreLead}
                          onDelete={handleDeleteLead}
                          prevStageId={prevStage?.id}
                          nextStageId={nextStage?.id}
                        />
                      ))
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
        </div>
      )}

      {/* 2. VIAGENS CONFIRMADAS */}
      {activeViewTab === "viagens" && (() => {
        const q = search.trim().toLowerCase();
        const filteredTrips = q
          ? trips.filter(
              (trip: any) =>
                String(trip.destination_city || "").toLowerCase().includes(q) ||
                String(trip.customer_name || trip.client_name || "").toLowerCase().includes(q) ||
                String(trip.trip_number || "").toLowerCase().includes(q),
            )
          : trips;

        return (
        <div className="space-y-3">
          {filteredTrips.length === 0 ? (
            <EmptyState
              title={
                q
                  ? "Nenhuma viagem encontrada para esta busca"
                  : "Nenhuma viagem confirmada cadastrada"
              }
              description={
                q
                  ? "Tente buscar por outro destino, passageiro ou código."
                  : "Quando uma proposta for aprovada no funil, ela é convertida em uma viagem confirmada."
              }
              actionLabel={q ? "Limpar Busca" : "Cadastrar Viagem Avulsa"}
              onAction={() =>
                q ? setSearch("") : router.navigate({ to: "/workspace/turismo/viagens" })
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredTrips.map((trip: any) => (
                <Link
                  key={trip.id}
                  to="/workspace/turismo/viagens/$id"
                  params={{ id: trip.id }}
                  className="p-4 rounded-2xl border border-border/60 bg-card hover:border-foreground/25 transition-colors block text-xs space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-foreground text-sm truncate">
                      {trip.destination_city || "Destino a Definir"}
                    </span>
                    <Badge variant="outline" className="font-mono text-xs text-emerald-600 border-border/60">
                      Confirmada
                    </Badge>
                  </div>

                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Calendar className="size-3.5" />
                    <span>Embarque: {trip.start_date || "A confirmar"}</span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-border/30 text-muted-foreground">
                    <span>{trip.customer_name || "Passageiro Principal"}</span>
                    <span className="font-mono tabular-nums font-bold text-foreground">
                      {formatMoney(trip.total_amount_cents || 0)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
        );
      })()}

      {/* 3. PROPOSTAS EMITIDAS (Sheet & Grid Canônicos Propagados) */}
      {activeViewTab === "propostas" && (
        <TourismProposalsManager
          embedded
          initialProposals={proposals}
          initialStatusFilter={proposalsPresetStatus}
          store={store}
          onOpenCreateModal={() =>
            setProposalLead({
              id: "",
              fullName: "",
              destination: "",
              passenger_count: 2,
            })
          }
          onConvertToTrip={handleConvertProposalToTrip}
        />
      )}

      {/* ── FICHA COMPLETA DO LEAD (PIPEFY-STYLE CARD WORKSPACE 2-COLUNAS) ── */}
      {selectedLead && (
        <Sheet open={Boolean(selectedLead)} onOpenChange={() => setSelectedLead(null)}>
          <SheetContent
            side="right"
            size="dossier"
            className="p-0 flex flex-col h-full bg-background border-l border-border/60 overflow-hidden w-full max-sm:inset-0 sm:max-w-4xl md:max-w-5xl lg:sheet-page-dossier"
          >
            <TourismPipeCardDossier
              lead={selectedLead}
              stages={visibleStages}
              team={team}
              proposals={proposals}
              onClose={() => setSelectedLead(null)}
              onMoveStage={(leadId, newStage) => handleMoveStage(leadId, newStage)}
              onSaveLead={handleSaveLeadFromDossier}
              onPromoteToCustomer={(leadId) => handlePromoteToCustomer(leadId)}
              onGenerateProposal={(leadData) => {
                setSelectedLead(null);
                setProposalLead(leadData);
              }}
              onScheduleMeeting={async (data) => {
                await addLeadMeeting({ data });
                refetchLeads();
              }}
              onToggleChecklist={(itemId) => handleToggleChecklist(itemId)}
              onIssueContract={handleIssueContract}
              onIgnoreLead={handleIgnoreLead}
              customer360Data={customer360Data}
              activeOnboardingForm={activeOnboardingForm}
            />
          </SheetContent>
        </Sheet>
      )}

      {/* ── MODAL LATERAL DE NOVA OPORTUNIDADE ── */}
      <Sheet open={isNewLeadOpen} onOpenChange={setIsNewLeadOpen}>
        <SheetContent side="right" className="w-full sm:max-w-2xl p-6 flex flex-col justify-between overflow-y-auto overscroll-contain scrollbar-waesy">
          <div className="space-y-6">
            <SheetHeader className="p-0 text-left space-y-1 border-b border-border/50 pb-3">
              <SheetTitle className="text-lg font-bold text-foreground">Nova Oportunidade</SheetTitle>
              <div className="text-xs text-muted-foreground">
                Etapa: {TOURISM_STAGES.find((s) => s.id === newLeadTargetStage)?.title}
              </div>
            </SheetHeader>

            <form id="new-lead-form" onSubmit={handleCreateNewLead} className="space-y-5 text-xs">
              {/* Bloco 1: Contato */}
              <div className="space-y-3 p-4 rounded-lg border border-border/60 bg-muted/20">
                <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                  <Users className="size-3.5 text-primary" />
                  <span>Contato Principal</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground font-semibold">Nome Completo *</Label>
                    <Input
                      value={newLeadForm.name}
                      onChange={(e) => setNewLeadForm((prev) => ({ ...prev, name: e.target.value }))}
                      placeholder="Ex: Roberto Carlos Silva"
                      className="h-10 text-xs rounded-lg"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground font-semibold">Telefone / WhatsApp *</Label>
                    <Input
                      value={newLeadForm.phone}
                      onChange={(e) => setNewLeadForm((prev) => ({ ...prev, phone: e.target.value }))}
                      placeholder="(49) 99999-9999"
                      className="h-10 text-xs rounded-lg font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground font-semibold">E-mail</Label>
                    <Input
                      type="email"
                      value={newLeadForm.email}
                      onChange={(e) => setNewLeadForm((prev) => ({ ...prev, email: e.target.value }))}
                      placeholder="roberto@email.com"
                      className="h-10 text-xs rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground font-semibold">Canal / Origem</Label>
                    <Select
                      value={newLeadForm.source}
                      onValueChange={(val) => setNewLeadForm((prev) => ({ ...prev, source: val }))}
                    >
                      <SelectTrigger className="h-10 text-xs rounded-lg">
                        <SelectValue placeholder="Selecione origem..." />
                      </SelectTrigger>
                      <SelectContent>
                        {LEAD_SOURCES.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Bloco 2: Especificações da Viagem */}
              <div className="space-y-3 p-4 rounded-lg border border-border/60 bg-muted/20">
                <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                  <MapPin className="size-3.5 text-primary" />
                  <span>Detalhes da Viagem</span>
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
                        originCity: parsed.contact.originCity || prev.originCity,
                        originIata: parsed.contact.originIata || prev.originIata,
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
                      toast.success("Dados da intenção do lead extraídos para revisão!");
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground font-semibold">Tipo de Pacote / Interesse</Label>
                      <Select
                        value={newLeadForm.interestType}
                        onValueChange={(val) => setNewLeadForm((prev) => ({ ...prev, interestType: val }))}
                      >
                        <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
                          <SelectValue placeholder="Selecione o tipo..." />
                        </SelectTrigger>
                        <SelectContent>
                          {INTEREST_TYPES.map((t) => (
                            <SelectItem key={t.value} value={t.value}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground font-semibold">Orçamento Estimado (R$)</Label>
                      <CurrencyField
                        value={newLeadForm.estimatedValueCents}
                        onChange={(val: any) => setNewLeadForm((prev) => ({ ...prev, estimatedValueCents: val || 0 }))}
                        className="h-11 min-h-11 text-xs rounded-lg font-mono"
                      />
                    </div>
                  </div>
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

              {/* Bloco 4: Consultor, Tags & Anotações */}
              <div className="space-y-3 p-4 rounded-lg border border-border/60 bg-muted/20">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground font-semibold">Consultor Responsável</Label>
                    <Select
                      value={newLeadForm.assignedTo}
                      onValueChange={(val) => setNewLeadForm((prev) => ({ ...prev, assignedTo: val }))}
                    >
                      <SelectTrigger className="h-10 text-xs rounded-lg">
                        <SelectValue placeholder="Selecione consultor..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Não atribuído</SelectItem>
                        {team.map((m: any) => (
                          <SelectItem key={m.profile_id || m.id} value={m.profile_id || m.id}>
                            {m.full_name || m.name || "Membro"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs text-muted-foreground font-semibold">Etapa Inicial</Label>
                    <Select
                      value={newLeadTargetStage}
                      onValueChange={setNewLeadTargetStage}
                    >
                      <SelectTrigger className="h-10 text-xs rounded-lg">
                        <SelectValue placeholder="Etapa..." />
                      </SelectTrigger>
                      <SelectContent>
                        {TOURISM_STAGES.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Tags Avançadas de Segmentação */}
                <div className="space-y-1 pt-1">
                  <Label className="text-2xs text-muted-foreground font-semibold">Tags de Atendimento & Interesses</Label>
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

                {/* Anotações Iniciais */}
                <div className="space-y-1">
                  <Label className="text-2xs text-muted-foreground font-semibold">Anotações Iniciais</Label>
                  <Textarea
                    rows={2}
                    value={newLeadForm.notes}
                    onChange={(e) => setNewLeadForm((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Preferências, restrições ou contexto da abordagem inicial..."
                    className="text-xs rounded-lg"
                  />
                </div>
              </div>
            </form>
          </div>

          <SheetFooter className="p-0 border-t border-border/50 pt-4 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsNewLeadOpen(false)}
              className="h-11 min-h-11 px-4 text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="new-lead-form"
              disabled={isSubmittingNew}
              className="h-11 min-h-11 px-6 text-xs font-bold bg-primary text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              {isSubmittingNew ? "Salvando..." : "Salvar Oportunidade"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ── MODAIS SATÉLITES: IMPORTAÇÃO, CUSTOMIZADOR, COMISSÃO E VOOS ── */}
      {isImportModalOpen && (
        <LeadImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onSuccess={() => {
            refetchLeads();
            queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
          }}
        />
      )}

      {isCustomizerOpen && (
        <KanbanColumnCustomizerModal
          open={isCustomizerOpen}
          onOpenChange={setIsCustomizerOpen}
          storeId={storeId}
          module="turismo"
          stages={stages.map((s: any) => ({
            stage_key: s.id || s.stage_key,
            title: s.title,
            purpose: s.purpose || (s.id === "won" ? "won" : s.id === "lost" ? "lost" : "in_progress"),
            color: s.dotColor || s.color || "var(--primary)",
            sort_order: s.sort_order ?? 0,
            is_visible: s.is_visible !== false,
            sla_minutes: s.sla_minutes,
          }))}
          onStagesUpdated={(newStages) => {
            setStages(newStages.map((s: any) => ({
              id: s.stage_key,
              title: s.title,
              dotColor: getKanbanColumnDotClass(s.color),
              description: s.description || "",
              purpose: s.purpose || (s.stage_key === "won" ? "won" : s.stage_key === "lost" ? "lost" : "in_progress"),
              is_visible: s.is_visible !== false,
              sla_minutes: s.sla_minutes,
            })));
            refetchLeads();
          }}
        />
      )}

      <IgnoredCommercialContactsDrawer
        open={isIgnoredDrawerOpen}
        onOpenChange={setIsIgnoredDrawerOpen}
        onRestoredOrCleaned={() => {
          void refetchLeads();
          queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
        }}
      />

      {calculatorLead && (
        <LeadCommissionCalculatorSheet
          isOpen={Boolean(calculatorLead)}
          onClose={() => setCalculatorLead(null)}
          lead={calculatorLead}
        />
      )}

      {flightLead && (
        <LeadFlightGridSheet
          isOpen={Boolean(flightLead)}
          onClose={() => setFlightLead(null)}
          lead={flightLead}
          storeId={storeId}
        />
      )}

      {/* ── CONSTRUTOR UNIFICADO DE PROPOSTAS (FUSÃO DOS 3 BUILDERS) ── */}
      {proposalLead && (
        <UnifiedProposalWorkspace
          open={Boolean(proposalLead)}
          onOpenChange={(open) => {
            if (!open) setProposalLead(null);
          }}
          lead={proposalLead}
          mode="kanban_lead_quote"
          onCreated={() => {
            refetchLeads();
            void syncProposalCaches();
          }}
        />
      )}

      {/* ── PAINEL DE MÉTRICAS OPERACIONAIS ── */}
      <WorkspaceDashboardSheet
        open={isDashboardOpen}
        onOpenChange={setIsDashboardOpen}
        title="Painel de Desempenho do Turismo"
        description="Indicadores comerciais de conversão, atendimentos e viagens da agência"
        metrics={dashboardMetricCards}
      />

      <AlertDialog open={Boolean(leadToDeleteId)} onOpenChange={(open) => { if (!open && !isDeletingLead) setLeadToDeleteId(null); }}>
        <AlertDialogContent className="max-w-md rounded-lg p-6 border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold">
              Remover oportunidade do funil?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Esta oportunidade comercial será excluída permanentemente do funil de turismo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2">
            <AlertDialogCancel disabled={isDeletingLead} className="h-11 sm:h-10 px-4 rounded-lg text-xs font-semibold">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction /* design-lint-ignore DL-15 reason:"Primitivo Radix com anel de foco teclado nativo" expiry:"2027-12-31" */
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteLead();
              }}
              disabled={isDeletingLead}
              className="h-11 sm:h-10 px-4 rounded-lg text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeletingLead ? "Removendo..." : "Remover Oportunidade"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
