import { useState, useMemo, useEffect, useRef, useId } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notifyOnboardingProgressUpdated } from "@/lib/onboarding-sync";
import { ProposalRegulatoryNoticesSection } from "@/components/tourism/shared/ProposalRegulatoryNoticesSection";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Plane,
  Building2,
  Users,
  MapPin,
  Plus,
  Minus,
  Trash2,
  FileText,
  CreditCard,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
  Send,
  Upload,
  CheckCircle2,
  Calendar,
  ExternalLink,
  Tag,
  Check,
  Eye,
  Loader2,
  X,
  Bus,
  ShoppingCart,
  ArrowLeftRight,
  Clock,
  Package,
  Zap,
  Layers,
  Search,
  Globe,
  Compass,
  Ship,
  Anchor,
  Ticket,
  ShieldCheck,
  Car,
  BadgeDollarSign,
  Settings,
} from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { WaesyDocumentEditor } from "@/components/studio/WaesyDocumentEditor";
import { CurrencyField } from "@/components/ui/currency-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatMoney } from "@/lib/money";
import {
  createTravelProposal,
  generateProposalItineraryAI,
  listStoreCatalogItemsForProposal,
  type TravelProposalDTO,
  type ProposalCanvasFormat,
  type FlightSegmentDTO,
  type HotelDTO,
  type TourOptionDTO,
  type TransferDTO,
  type BusSegmentDTO,
  type CruiseDTO,
  type CruiseItineraryDayDTO,
  type TicketOptionDTO,
  type InsuranceOptionDTO,
  type CarRentalOptionDTO,
} from "@/services/travel-proposal.functions";
import { CruiseRouteSvgMap } from "@/components/tourism/shared/CruiseRouteSvgMap";
import {
  normalizeHotelsList,
  normalizeToursList,
  normalizeTransfersList,
  resolveFlightSegmentDirection,
  resolveTransferDisplayTitle,
  resolveTransferKindBadge,
  sanitizeRichTextToPlain,
} from "@/lib/tourism/proposal-normalization";
import { buildDeterministicProposalItinerary } from "@/lib/tourism/quote-ocr-normalizer";
import {
  buildFlightLegsScaffold,
  deriveFlightPatchFromLegs,
  getFlightStopsOptions,
  resolveFlightStopsCount,
  syncFlightConnectionDetails,
} from "@/lib/tourism/flight-connections";
import { sanitizeLeadCustomFieldsForProposal } from "@/lib/tourism/proposal-custom-fields";
import { createAgencyTravelQuote } from "@/services/tourism.functions";
import { createCustomer } from "@/services/crm.functions";
import { CustomerSearchCombobox } from "@/components/crm/CustomerSearchCombobox";
import { HorizontalScrollStrip } from "@/components/tourism/shared/HorizontalScrollStrip";
import { TravelPetsEditor } from "@/components/tourism/shared/TravelPetsEditor";
import { formatTravelPetsSummary, normalizeTravelPetsList, type TravelPetDTO } from "@/lib/tourism/pets";
import { PassHubLiveQuoterPanel } from "@/components/tourism/quotes/passhub-live-quoter-panel";
import { listHotelsBank } from "@/services/travel-catalog.functions";
import { listTravelSuppliers, getTravelCommercialPolicyFn } from "@/services/travel-suppliers.functions";
import { ProposalInternalPricingPanel } from "@/components/tourism/studio/ProposalInternalPricingPanel";
import {
  calculateInternalProposalPricing,
  distributeOverAndDiscountsToItems,
  type ProposalInternalPricingBreakdown,
} from "@/lib/travel-pricing";
import { getAgencySalesAndCommissionConfigFn } from "@/services/travel-pre-boarding-and-commissions.functions";
import { getMySalesAndCommissionsSummaryFn } from "@/services/travel-commissions-unified.functions";
import { calculateTravelSaleCommissionBreakdown } from "@/lib/travel/commission-engine";
import { parseUniversalDocumentOCR } from "@/services/multimodal-ocr.functions";
import { processOperatorQuoteOcr, type OperatorQuoteExtractionResult } from "@/services/travel-operator-ocr.functions";
import { publishExtractedTravelPackageToCatalogAndMatchRadar } from "@/services/travel-ai-extractor.functions";
import { getHotelByNameOrSlug } from "@/lib/data/hotels-resorts-catalog";
import {
  allocateTotalCentsAcrossAdults,
  resolveDestinationGatewayEngine,
  calculateMultiRoomQuoteBreakdown,
  type QuoteRoomConfigInput,
  type OperatorPaymentCampaignRule,
} from "@/services/travel-ecosystem-engines.functions";
import {
  getInfotravelIntegrationStatusFn,
  infotravelSearchPackages,
  type InfoTravelOperatorSlug,
} from "@/services/infotravel";
import {
  ProposalShareWhatsappModal,
  type ProposalRadarMatchedLeadPreview,
} from "@/components/tourism/studio/proposal-share-whatsapp-modal";
import { TRAVEL_PACKAGE_TEMPLATES, type TravelPackageTemplate } from "@/lib/tourism/tourism-templates";
import { normalizeProposalNicheId } from "@/lib/tourism/proposal-theme-palettes";
import type { UnifiedBridgeCatalogContext } from "@/lib/niches/unified-field-bridge";
import { CANONICAL_DESTINATIONS } from "@/lib/tourism/destinations-catalog";
import { normalizeOpportunityText } from "@/lib/travel/opportunity-matching-engine";
import { reconcileFlightDates, sanitizeTripRange, deriveTripDatesAndCities } from "@/lib/travel/trip-dates";
import { formatUserFacingOcrError } from "@/lib/ai/ocr-payload-sanitizer";
import {
  formatProposalHotelDateRange,
  resolveProposalHotelSummaryStatus,
} from "@/components/tourism/proposals/proposal-ui-helpers";
import { deriveCanonicalInclusionsAndExclusions } from "@/lib/tourism/quote-ocr-normalizer";
import type { DestinationCatalogSearchHit } from "@/lib/travel/travel-intent-parser";
import { searchUnifiedDestinationsCatalogFn } from "@/services/travel-intent-ai.functions";

export interface UnifiedProposalWorkspaceLead {
  id: string;
  customerId?: string | null;
  customer_id?: string | null;
  fullName?: string;
  email?: string | null;
  phone?: string | null;
  clientDocument?: string | null;
  origin?: string | null;
  destination?: string | null;
  estimated_value_cents?: number;
  passenger_count?: number;
  departureDate?: string | null;
  returnDate?: string | null;
  travel_start?: string | null;
  travel_end?: string | null;
  adultsCount?: number;
  childrenCount?: number;
  childrenAges?: number[];
  roomOccupancies?: Array<{
    roomIndex?: number;
    roomNumber?: number;
    adultsCount?: number;
    adults?: number;
    childrenCount?: number;
    childrenAges?: number[];
    boardBasis?: string | null;
  }>;
  notes?: string | null;
  cover_image?: string | null;
  cover_image_url?: string | null;
  payment_plan?: any;
  customFields?: Record<string, unknown>;
  sourceListingId?: string | null;
  sourceListingOrigin?: "product" | "classified" | string | null;
  paxList?: any[];
  boardingPoint?: string | null;
  departureOption?: any;
  cruises?: any[];
  pets?: TravelPetDTO[];
}

export interface UnifiedProposalWorkspaceProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: "standalone_proposal" | "kanban_lead_quote";
  lead?: UnifiedProposalWorkspaceLead | null;
  initialLeadId?: string | null;
  initialClientName?: string;
  initialClientPhone?: string;
  initialClientEmail?: string;
  initialDestination?: string;
  sourcePackageTitle?: string;
  onCreated?: (result: { proposalId?: string; quoteId?: string; proposal?: TravelProposalDTO }) => void;
}

export const SUGGESTED_ROOM_ADDONS = [
  { code: "checked_bag_23", label: "Bagagem Despachada 23kg" },
  { code: "travel_insurance", label: "Seguro Viagem" },
  { code: "vip_transfer", label: "Transfer Privativo" },
  { code: "child_seat", label: "Bebê Conforto / Cadeirinha" },
];

export const COMMON_INCLUSIONS_TAGS = [
  "Transfer In/Out Aeroporto ↔ Hotel",
  "Seguro Viagem Cobertura Completa",
  "City Tour Histórico no Destino",
  "Passeio Náutico / Escuna",
  "Ingressos para Parques Temáticos",
  "Bagagem Despachada 23kg",
];

export function sanitizeDestinationString(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  // Delimita por hífen, traço, travessão, pipe, ponto de bala, dois pontos, barra ou quebra de linha
  const parts = trimmed.split(/[\s\u00A0]*[-–—|•·:\/\n][\s\u00A0]*/);
  let cityCandidate = (parts[0] || trimmed).trim();
  if (cityCandidate.length > 40) {
    cityCandidate = cityCandidate.slice(0, 40).trim();
  }
  // Title Case if shouting in all-caps
  if (cityCandidate === cityCandidate.toUpperCase() && cityCandidate.length > 2) {
    return cityCandidate
      .toLowerCase()
      .split(" ")
      .map((w) => (w.length > 2 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
      .join(" ");
  }
  return cityCandidate;
}

export function UnifiedProposalWorkspace({
  open,
  onOpenChange,
  mode = "standalone_proposal",
  lead,
  initialLeadId,
  initialClientName = "",
  initialClientPhone = "",
  initialClientEmail = "",
  initialDestination = "",
  sourcePackageTitle = "",
  onCreated,
}: UnifiedProposalWorkspaceProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const ocrFileInputRef = useRef<HTMLInputElement | null>(null);

  type WorkspaceStepTab =
    | "destino"
    | "aereo"
    | "quartos"
    | "traslados"
    | "passeios"
    | "ingressos"
    | "seguros"
    | "rodoviario"
    | "cruzeiros"
    | "carros"
    | "roteiro"
    | "opcoes"
    | "pagamento"
    | "precificacao";
  const WIZARD_STEP_ORDER: WorkspaceStepTab[] = [
    "destino",
    "aereo",
    "quartos",
    "traslados",
    "passeios",
    "ingressos",
    "seguros",
    "rodoviario",
    "cruzeiros",
    "carros",
    "roteiro",
    "opcoes",
    "pagamento",
    "precificacao",
  ];
  const [stepTab, setStepTab] = useState<WorkspaceStepTab>("destino");
  const [enabledServiceTabs, setEnabledServiceTabs] = useState<WorkspaceStepTab[]>([
    "aereo",
    "quartos",
    "traslados",
    "passeios",
  ]);
  const [quoteSourceMode, setQuoteSourceMode] = useState<"manual_ocr" | "infotravel_api">("manual_ocr");
  const [builderViewMode, setBuilderViewMode] = useState<"quick_canvas" | "wizard">("quick_canvas");
  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [catalogSearchQuery, setCatalogSearchQuery] = useState("");

  // Dados do Lead / Cliente
  const workspaceFieldId = useId();
  const effectiveLeadId = lead?.id || initialLeadId || "";
  const [clientName, setClientName] = useState(lead?.fullName || initialClientName);
  const [clientPhone, setClientPhone] = useState(lead?.phone || initialClientPhone);
  const [clientEmail, setClientEmail] = useState(lead?.email || initialClientEmail);
  const [clientDocument, setClientDocument] = useState(lead?.clientDocument || "");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    lead?.customerId || lead?.customer_id || null,
  );
  const [isCreatingInlineCustomer, setIsCreatingInlineCustomer] = useState(false);
  const [customTitle, setCustomTitle] = useState(sourcePackageTitle || "");
  const [canvasFormat, setCanvasFormat] = useState<ProposalCanvasFormat>("a4-portrait");
  const [templateTheme, setTemplateTheme] = useState<string>("editorial-flat");
  const [currency, setCurrency] = useState<string>("BRL");
  const [validUntilDays, setValidUntilDays] = useState<number>(7);
  const [selectedPackageTemplateId, setSelectedPackageTemplateId] = useState<string | null>(null);
  const [selectedSourceCatalogItem, setSelectedSourceCatalogItem] = useState<UnifiedBridgeCatalogContext | null>(null);
  const autoAppliedListingRef = useRef<string>("");
  const createdQuoteIdRef = useRef<string | undefined>(undefined);
  const createdLeadIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    createdQuoteIdRef.current = undefined;
    createdLeadIdRef.current = undefined;
  }, [open, effectiveLeadId]);
  const [showOcrTextModal, setShowOcrTextModal] = useState(false);
  const [ocrPastedText, setOcrPastedText] = useState("");
  const [originCity, setOriginCity] = useState("");

  const { data: storeCatalogItems = [], isLoading: isLoadingCatalogItems } = useQuery({
    queryKey: ["proposal-store-catalog-items"],
    queryFn: () => listStoreCatalogItemsForProposal().catch(() => []),
    enabled: open,
  });

  const handleQuickCreateCustomer = async () => {
    if (!clientName.trim()) {
      toast.error("Informe o nome do passageiro antes de salvar no CRM.");
      return;
    }
    setIsCreatingInlineCustomer(true);
    try {
      const created = await createCustomer({
        data: {
          full_name: clientName.trim(),
          phone: clientPhone.trim() || undefined,
          email: clientEmail.trim() || undefined,
          document_number: clientDocument.trim() || undefined,
        } as any,
      });
      if ((created as any)?.id) {
        setSelectedCustomerId((created as any).id);
      }
      toast.success(`Cliente "${clientName.trim()}" cadastrado e vinculado no CRM!`);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível cadastrar o cliente no CRM.");
    } finally {
      setIsCreatingInlineCustomer(false);
    }
  };

  const [destinationQuery, setDestinationQuery] = useState(
    sanitizeDestinationString(lead?.destination || initialDestination)
  );
  const [destSuggestionsOpen, setDestSuggestionsOpen] = useState(false);
  const [remoteDestHits, setRemoteDestHits] = useState<DestinationCatalogSearchHit[]>([]);
  const destPickerContainerRef = useRef<HTMLDivElement | null>(null);
  const [lastOcrExtraction, setLastOcrExtraction] = useState<OperatorQuoteExtractionResult | null>(null);
  const [newInclusionInput, setNewInclusionInput] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");

  // Malha Aérea Dinâmica (Voos - PassHub / Infotravel)
  const [proposalFlights, setProposalFlights] = useState<FlightSegmentDTO[]>([]);

  // Gate de datas: volta nunca antes da ida (corrige o ano da volta) e voos herdam datas ausentes.
  useEffect(() => {
    const r = sanitizeTripRange(departureDate, returnDate);
    if (r.adjusted && r.end && r.end !== returnDate) setReturnDate(r.end);
  }, [departureDate, returnDate]);

  useEffect(() => {
    setProposalFlights((prev) => {
      if (prev.length === 0) return prev;
      const needsFill = prev.some((f) => !f.departure_date || !f.arrival_date);
      if (!needsFill) return prev;
      return reconcileFlightDates(prev as any[], { start: departureDate, end: returnDate }).flights as FlightSegmentDTO[];
    });
  }, [departureDate, returnDate, proposalFlights.length]);

  const mapExtractedFlightToDto = (
    f: any,
    idx: number,
    options?: {
      idPrefix?: string;
      fallbackOrigin?: string;
      fallbackDestCity?: string;
      fallbackDate?: string;
      defaultAirline?: string;
      defaultBaggage?: string;
      defaultDepTime?: string;
      defaultArrTime?: string;
    },
  ): FlightSegmentDTO => {
    const dir = resolveFlightSegmentDirection(f, idx);
    const rawConnAirports = Array.isArray(f.connection_airports)
      ? f.connection_airports
      : Array.isArray(f.connectionAirports)
        ? f.connectionAirports
        : typeof f.connection_airports === "string"
          ? f.connection_airports.split(/[,;/\s]+/)
          : [];
    const connectionAirports = rawConnAirports
      .map((c: any) => String(c || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
      .filter((c: string) => c.length === 3);
    const connectionWait = String(f.connection_wait || f.connectionWait || f.layover_duration || "").trim();
    const totalDuration = String(f.total_duration || f.totalDuration || f.duration || "").trim();
    const stops = resolveFlightStopsCount({
      stops_count: f.stops_count ?? f.stopsCount ?? f.connections_count ?? f.stops,
      connection_airports: connectionAirports,
      connection_details: f.connection_details,
      legs: f.legs,
    });
    const connectionDetails =
      connectionAirports.length > 0
        ? syncFlightConnectionDetails(connectionAirports, f.connection_details, connectionWait)
        : undefined;
    const baggageVal = f.baggage_included ?? f.baggageIncluded ?? f.baggage;
    const baggageText =
      typeof baggageVal === "string" && baggageVal.trim()
        ? baggageVal.trim()
        : baggageVal === true
          ? "Inclusa"
          : options?.defaultBaggage ?? "";

    return {
      id: f.id || `${options?.idPrefix || "fl"}-${Date.now()}-${idx}`,
      type: dir === "volta" ? "return" : "outbound",
      leg: dir,
      airline: f.airline_name || f.airline || options?.defaultAirline || "",
      airline_name: f.airline_name || f.airline || options?.defaultAirline || "",
      flight_number: f.flight_number || f.flightNumber || "",
      origin: f.origin_iata || f.origin || options?.fallbackOrigin || "",
      origin_iata: f.origin_iata || f.origin || options?.fallbackOrigin || "",
      origin_city: f.origin_city || f.originCity || options?.fallbackOrigin || "",
      destination: f.destination_iata || f.destination || "",
      destination_iata: f.destination_iata || f.destination || "",
      destination_city: f.destination_city || f.destinationCity || options?.fallbackDestCity || "",
      departure_date: f.departure_date || f.date || options?.fallbackDate || "",
      ...(f.arrival_date ? { arrival_date: f.arrival_date } : {}),
      departure_time: f.departure_time || f.departureTime || options?.defaultDepTime || "",
      arrival_time: f.arrival_time || f.arrivalTime || options?.defaultArrTime || "",
      ...(f.cabin_class ? { cabin_class: f.cabin_class } : {}),
      baggage: baggageText,
      baggage_included: baggageText,
      stops,
      stops_count: stops,
      ...(totalDuration ? { total_duration: totalDuration, duration: totalDuration } : {}),
      ...(connectionWait ? { connection_wait: connectionWait, layover_duration: connectionWait } : {}),
      ...(connectionAirports.length > 0 ? { connection_airports: connectionAirports } : {}),
      ...(connectionDetails && connectionDetails.length > 0 ? { connection_details: connectionDetails } : {}),
      ...(Array.isArray(f.legs) && f.legs.length > 0 ? { legs: f.legs } : {}),
    };
  };

  const handleAddFlight = () => {
    const isSecond = proposalFlights.length === 1;
    const newFlight: FlightSegmentDTO = {
      id: `fl-${Date.now()}`,
      type: isSecond ? "return" : "outbound",
      leg: isSecond ? "volta" : "ida",
      airline: "",
      flight_number: "",
      origin_iata: isSecond ? (proposalFlights[0]?.destination_iata || "") : (originCity || ""),
      origin_city: isSecond ? (proposalFlights[0]?.destination_city || "") : (originCity || ""),
      destination_iata: isSecond ? (proposalFlights[0]?.origin_iata || "") : (destinationQuery || ""),
      destination_city: isSecond ? (proposalFlights[0]?.origin_city || "") : (destinationQuery || ""),
      departure_date: isSecond ? (returnDate || departureDate) : departureDate,
      departure_time: "",
      arrival_time: "",
      baggage_included: "Mochila + Mala 10kg",
      stops: 0,
      stops_count: 0,
      connection_airports: [],
      connection_details: [],
      connection_wait: "",
      total_duration: "",
    };
    setProposalFlights((prev) => [...prev, newFlight]);
  };

  const handleRemoveFlight = (idx: number) => {
    setProposalFlights((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateFlight = (idx: number, patch: Partial<FlightSegmentDTO>) => {
    setProposalFlights((prev) =>
      prev.map((f, i) => (i === idx ? { ...f, ...patch } : f))
    );
  };

  // Serviços Separados por Tipo (Traslados, Rodoviário, Cruzeiros, Passeios, Ingressos, Seguros, Carros)
  const [proposalTransfers, setProposalTransfers] = useState<TransferDTO[]>([]);
  const [proposalBusSegments, setProposalBusSegments] = useState<BusSegmentDTO[]>([]);
  const [proposalCruises, setProposalCruises] = useState<CruiseDTO[]>([]);
  const [proposalTours, setProposalTours] = useState<TourOptionDTO[]>([]);
  const [proposalTickets, setProposalTickets] = useState<TicketOptionDTO[]>([]);
  const [proposalInsurances, setProposalInsurances] = useState<InsuranceOptionDTO[]>([]);
  const [proposalCarRentals, setProposalCarRentals] = useState<CarRentalOptionDTO[]>([]);
  const [taxesCents, setTaxesCents] = useState<number>(0);
  const [feesCents, setFeesCents] = useState<number>(0);
  const [exchangeRate, setExchangeRate] = useState<number | null>(null);
  const [exchangeRateDate, setExchangeRateDate] = useState<string>("");
  const [proposalPets, setProposalPets] = useState<TravelPetDTO[]>(() =>
    normalizeTravelPetsList(lead?.pets || (lead?.customFields as any)?.pets),
  );
  const [proposalHotels, setProposalHotels] = useState<HotelDTO[]>([]);

  // Backfill defensivo: se os voos ou hotéis carregados já possuem datas válidas e
  // Data de Embarque / Retorno ainda estiverem vazias, preenche automaticamente
  // para impedir divergência entre o formulário e o resumo lateral.
  useEffect(() => {
    if (departureDate && returnDate) return;
    if (proposalFlights.length === 0 && proposalHotels.length === 0) return;
    const derived = deriveTripDatesAndCities({
      travelStart: departureDate || undefined,
      travelEnd: returnDate || undefined,
      flights: proposalFlights as any,
      hotels: proposalHotels as any,
    });
    if (!departureDate && derived.departureDate) {
      setDepartureDate(derived.departureDate);
    }
    if (!returnDate && derived.returnDate) {
      setReturnDate(derived.returnDate);
    }
  }, [proposalFlights, proposalHotels, departureDate, returnDate]);
  const [createWebPageToo, setCreateWebPageToo] = useState<boolean>(true);
  const [isGeneratingItinerary, setIsGeneratingItinerary] = useState<boolean>(false);
  const [passHubHotelsByName, setPassHubHotelsByName] = useState<Record<string, HotelDTO>>({});
  const [passHubQuoteSessionId, setPassHubQuoteSessionId] = useState<string>("");
  const [isPassHubQuoterExpanded, setIsPassHubQuoterExpanded] = useState<boolean>(true);

  // Autocomplete do Banco de Hotéis
  const [hotelQuery, setHotelQuery] = useState("");
  const [isHotelDropdownOpen, setIsHotelDropdownOpen] = useState(false);

  const { data: hotelSuggestions = [] } = useQuery({
    queryKey: ["hotels-bank-suggestions", hotelQuery],
    queryFn: () => listHotelsBank({ data: { search: hotelQuery.trim() } }),
    enabled: hotelQuery.trim().length >= 2,
    staleTime: 30_000,
  });

  // Tags Rápidas de Inclusões e Exclusões (Livre e configurável, sem itens fake)
  const [selectedInclusions, setSelectedInclusions] = useState<string[]>([]);
  const [selectedExclusions, setSelectedExclusions] = useState<string[]>([]);
  const [newExclusionInput, setNewExclusionInput] = useState("");
  const [showRegulatoryNotices, setShowRegulatoryNotices] = useState<boolean>(true);
  const [regulatoryOverrides, setRegulatoryOverrides] = useState<
    Record<string, { courtesyByAgency?: boolean }>
  >({});
  const [regulatoryCustomNote, setRegulatoryCustomNote] = useState<string>("");
  const [proposalItinerary, setProposalItinerary] = useState<
    Array<{
      day: number;
      title: string;
      description: string;
      meals?: string;
      image_url?: string;
      images?: string[];
      location?: string;
      highlight?: string;
    }>
  >([]);

  const toggleInclusionTag = (tag: string) => {
    setSelectedInclusions((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const toggleExclusionTag = (tag: string) => {
    setSelectedExclusions((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  // OCR Multimodal
  const [isScanningOcr, setIsScanningOcr] = useState(false);

  // Auto-binding quando o lead muda
  useEffect(() => {
    if (open) {
      if (lead) {
        setSelectedCustomerId(lead.customerId || lead.customer_id || null);
        if (lead.fullName) setClientName(lead.fullName);
        if (lead.phone) setClientPhone(lead.phone);
        if (lead.email) setClientEmail(lead.email);
        if (lead.clientDocument) setClientDocument(lead.clientDocument);
        if (lead.destination) setDestinationQuery(sanitizeDestinationString(lead.destination));
        if (lead.departureDate) {
          const iso = normalizeDateToIso(lead.departureDate);
          if (iso) setDepartureDate(iso);
        }
        if (lead.returnDate) {
          const iso = normalizeDateToIso(lead.returnDate);
          if (iso) setReturnDate(iso);
        }
        const adults = Math.max(1, lead.adultsCount || (lead.passenger_count ? Math.max(1, lead.passenger_count) : 2));
        const children = Math.max(0, lead.childrenCount || 0);
        const leadChildAges = Array.isArray(lead.childrenAges)
          ? lead.childrenAges.map((a) => Math.max(0, Math.min(17, Number(a) || 0)))
          : [];
        const hydratedChildrenAges =
          children > 0
            ? Array.from({ length: children }, (_, idx) => leadChildAges[idx] ?? 6)
            : leadChildAges;
        if (Array.isArray(lead.roomOccupancies) && lead.roomOccupancies.length > 0) {
          setRooms(
            lead.roomOccupancies.map((rm, idx) => {
              const rmAdults = Math.max(1, Number(rm.adultsCount ?? rm.adults ?? 2) || 2);
              const rmAges = Array.isArray(rm.childrenAges)
                ? rm.childrenAges.map((a) => Math.max(0, Math.min(17, Number(a) || 0)))
                : [];
              const rmChildren = Math.max(Number(rm.childrenCount || 0) || 0, rmAges.length);
              const paddedAges = Array.from({ length: rmChildren }, (_, ageIdx) => rmAges[ageIdx] ?? 6);
              return {
                roomNumber: idx + 1,
                roomLabel: `Quarto ${idx + 1}`,
                roomCategory: rmAdults >= 3 ? "Grupo" : rmAdults === 1 ? "Single" : "Standard Double",
                mealPlan: rm.boardBasis || "",
                adultsCount: rmAdults,
                childrenCount: rmChildren,
                childrenAges: paddedAges,
                ...(lead.estimated_value_cents
                  ? (() => {
                      const alloc = allocateTotalCentsAcrossAdults(
                        lead.estimated_value_cents,
                        rmAdults,
                      );
                      return {
                        baseAdultPriceCents: alloc.baseAdultPriceCents,
                        exactAdultsTotalCents: alloc.exactAdultsTotalCents,
                      };
                    })()
                  : { baseAdultPriceCents: 0 }),
                baseChildPriceCents: 0,
                addons: [],
                payerName: lead.fullName || "",
              };
            }),
          );
        } else {
          setRooms((prev) => [
            {
              ...prev[0],
              adultsCount: adults,
              childrenCount: Math.max(children, hydratedChildrenAges.length),
              childrenAges: hydratedChildrenAges,
              ...(lead.estimated_value_cents
                ? (() => {
                    const alloc = allocateTotalCentsAcrossAdults(
                      lead.estimated_value_cents,
                      adults,
                    );
                    return {
                      baseAdultPriceCents: alloc.baseAdultPriceCents,
                      exactAdultsTotalCents: alloc.exactAdultsTotalCents,
                    };
                  })()
                : { baseAdultPriceCents: prev[0].baseAdultPriceCents }),
              payerName: lead.fullName || prev[0].payerName,
            },
            ...prev.slice(1),
          ]);
        }
        const extraLeadNotes: string[] = [];
        if (lead.notes) {
          const cleanedLeadNotes = lead.notes
            .split("\n")
            .filter((line) => !/^\s*\[OCR\s+Cota[çc][ãa]o\]/i.test(line))
            .join("\n")
            .trim();
          if (cleanedLeadNotes) extraLeadNotes.push(cleanedLeadNotes);
        }
        if (lead.boardingPoint) extraLeadNotes.push(`Ponto de Embarque: ${lead.boardingPoint}`);
        if (extraLeadNotes.length > 0) {
          setNotes((curr) => (curr ? curr : extraLeadNotes.join("\n")));
        }

        // Hidratação Direta de Cotações / OCR de Operadoras extraídas no Card do CRM
        const cf = (lead.customFields || {}) as Record<string, any>;
        const ocr = (cf.ocr_extracted_quote || {}) as Record<string, any>;
        const incomingHotels = Array.isArray(cf.quote_hotels) && cf.quote_hotels.length > 0 ? cf.quote_hotels : (Array.isArray(ocr.hotels) ? ocr.hotels : []);
        const incomingFlights = Array.isArray(cf.quote_flights) && cf.quote_flights.length > 0 ? cf.quote_flights : (Array.isArray(ocr.flights) ? ocr.flights : []);
        const incomingTransfers = Array.isArray(cf.quote_transfers) && cf.quote_transfers.length > 0 ? cf.quote_transfers : (Array.isArray(ocr.transfers) ? ocr.transfers : []);
        const incomingCruises = Array.isArray(cf.quote_cruises) && cf.quote_cruises.length > 0 ? cf.quote_cruises : Array.isArray((lead as any).cruises) ? (lead as any).cruises : (Array.isArray(ocr.cruises) ? ocr.cruises : []);
        const incomingTours = Array.isArray(cf.quote_tours) && cf.quote_tours.length > 0 ? cf.quote_tours : (Array.isArray(ocr.tours) ? ocr.tours : []);
        const incomingTickets = Array.isArray(cf.quote_tickets) && cf.quote_tickets.length > 0 ? cf.quote_tickets : (Array.isArray(ocr.tickets) ? ocr.tickets : []);
        const incomingInsurances = Array.isArray(cf.quote_insurances) && cf.quote_insurances.length > 0 ? cf.quote_insurances : (Array.isArray(ocr.insurances) ? ocr.insurances : []);
        const incomingCarRentals = Array.isArray(cf.quote_car_rentals) && cf.quote_car_rentals.length > 0 ? cf.quote_car_rentals : (Array.isArray(ocr.car_rentals) ? ocr.car_rentals : []);
        const incomingBusSegments = Array.isArray(cf.quote_bus_segments) && cf.quote_bus_segments.length > 0 ? cf.quote_bus_segments : (Array.isArray(ocr.bus_segments) ? ocr.bus_segments : []);

        if (incomingHotels.length > 0) {
          const normH = normalizeHotelsList(incomingHotels) as HotelDTO[];
          setProposalHotels(normH);
          const firstH: any = normH[0];
          const hName = firstH?.hotel_name || firstH?.name || "";
          if (hName) setHotelQuery(hName);
        }

        if (incomingFlights.length > 0) {
          setProposalFlights(
            incomingFlights.map((f: any, idx: number) =>
              mapExtractedFlightToDto(f, idx, {
                idPrefix: "fl-ocr",
                fallbackOrigin: lead.origin || ocr.origin || originCity || "",
                fallbackDestCity: sanitizeDestinationString(lead.destination || ocr.destination || ""),
                defaultBaggage: "Conforme companhia",
              }),
            ),
          );
        }

        // Derivação canônica de datas (Ida/Volta), Origem e Destino a partir do Lead + OCR + Voos + Hotéis
        const hydratedTrip = deriveTripDatesAndCities({
          travelStart: lead.departureDate || lead.travel_start || ocr.travel_start || cf.travel_start,
          travelEnd: lead.returnDate || lead.travel_end || ocr.travel_end || cf.travel_end,
          origin: lead.origin || ocr.origin || cf.origin,
          destination: lead.destination || ocr.destination,
          flights: incomingFlights,
          hotels: incomingHotels,
        });
        if (hydratedTrip.departureDate) setDepartureDate(hydratedTrip.departureDate);
        if (hydratedTrip.returnDate) setReturnDate(hydratedTrip.returnDate);
        if (hydratedTrip.origin) setOriginCity(hydratedTrip.origin);
        if (hydratedTrip.destination) {
          setDestinationQuery(sanitizeDestinationString(hydratedTrip.destination));
        }

        if (incomingTransfers.length > 0) {
          setProposalTransfers(normalizeTransfersList(incomingTransfers) as TransferDTO[]);
        }

        if (incomingCruises.length > 0) {
          setProposalCruises(incomingCruises as CruiseDTO[]);
        }

        if (incomingTours.length > 0) {
          setProposalTours(normalizeToursList(incomingTours) as TourOptionDTO[]);
        }

        if (incomingTickets.length > 0) setProposalTickets(incomingTickets);
        if (incomingInsurances.length > 0) setProposalInsurances(incomingInsurances);
        if (incomingCarRentals.length > 0) setProposalCarRentals(incomingCarRentals);
        if (incomingBusSegments.length > 0) setProposalBusSegments(incomingBusSegments);
        const detectedOcrServiceTabs: WorkspaceStepTab[] = [
          ...(incomingFlights.length > 0 ? (["aereo"] as WorkspaceStepTab[]) : []),
          ...(incomingHotels.length > 0 ? (["quartos"] as WorkspaceStepTab[]) : []),
          ...(incomingTransfers.length > 0 ? (["traslados"] as WorkspaceStepTab[]) : []),
          ...(incomingTours.length > 0 ? (["passeios"] as WorkspaceStepTab[]) : []),
          ...(incomingTickets.length > 0 ? (["ingressos"] as WorkspaceStepTab[]) : []),
          ...(incomingInsurances.length > 0 ? (["seguros"] as WorkspaceStepTab[]) : []),
          ...(incomingBusSegments.length > 0 ? (["rodoviario"] as WorkspaceStepTab[]) : []),
          ...(incomingCruises.length > 0 ? (["cruzeiros"] as WorkspaceStepTab[]) : []),
          ...(incomingCarRentals.length > 0 ? (["carros"] as WorkspaceStepTab[]) : []),
        ];
        if (detectedOcrServiceTabs.length > 0) {
          setEnabledServiceTabs(detectedOcrServiceTabs);
        }
        if (ocr.currency && typeof ocr.currency === "string") setCurrency(ocr.currency.toUpperCase());
        if (typeof ocr.taxes_cents === "number" && ocr.taxes_cents > 0) setTaxesCents(ocr.taxes_cents);
        if (typeof ocr.fees_cents === "number" && ocr.fees_cents > 0) setFeesCents(ocr.fees_cents);
        if (typeof ocr.exchange_rate === "number" && ocr.exchange_rate > 0) setExchangeRate(ocr.exchange_rate);
        if (typeof ocr.exchange_rate_date === "string" && ocr.exchange_rate_date) setExchangeRateDate(ocr.exchange_rate_date);

        const incomingInclusions =
          Array.isArray(cf.quote_inclusions) && cf.quote_inclusions.length > 0
            ? cf.quote_inclusions
            : Array.isArray(ocr.inclusions)
              ? ocr.inclusions
              : [];
        const incomingExclusions =
          Array.isArray(cf.quote_exclusions) && cf.quote_exclusions.length > 0
            ? cf.quote_exclusions
            : Array.isArray(ocr.exclusions)
              ? ocr.exclusions
              : [];

        const derivedIncExc = deriveCanonicalInclusionsAndExclusions({
          inclusions: incomingInclusions,
          exclusions: incomingExclusions,
          flights: incomingFlights,
          hotels: incomingHotels,
          transfers: incomingTransfers,
          tours: incomingTours,
          tickets: incomingTickets,
          insurances: incomingInsurances,
          carRentals: incomingCarRentals,
          busSegments: incomingBusSegments,
          cruises: incomingCruises,
          localHotelFees: typeof ocr.local_hotel_fees === "string" ? ocr.local_hotel_fees : undefined,
          airPolicies: typeof ocr.air_policies === "string" ? ocr.air_policies : undefined,
        });
        if (derivedIncExc.inclusions.length > 0) {
          setSelectedInclusions(derivedIncExc.inclusions);
        }
        if (derivedIncExc.exclusions.length > 0) {
          setSelectedExclusions(derivedIncExc.exclusions);
        }

        const incomingPets = normalizeTravelPetsList(lead.pets || cf.pets);
        setProposalPets(incomingPets);

        if (ocr.operator_name) {
          setOperatorName(ocr.operator_name);
        }

        if (lead.payment_plan) {
          const pp = lead.payment_plan;
          if (pp.operatorName) setOperatorName(pp.operatorName);
          if (typeof pp.agencyCommissionPct === "number") setAgencyCommissionPct(pp.agencyCommissionPct);
          if (pp.enableBoleto !== undefined) setEnableBoleto(Boolean(pp.enableBoleto));
          if (pp.boletoInstallments !== undefined) setBoletoInstallments(Number(pp.boletoInstallments));
          if (pp.hasBoletoDownpayment !== undefined) setHasBoletoDownpayment(Boolean(pp.hasBoletoDownpayment));
          if (pp.downpaymentType) setDownpaymentType(pp.downpaymentType);
          if (typeof pp.downpaymentPct === "number") setDownpaymentPct(pp.downpaymentPct);
          if (typeof pp.downpaymentFixedCents === "number") setDownpaymentFixedCents(pp.downpaymentFixedCents);
          if (pp.firstBoletoDue) setFirstBoletoDue(pp.firstBoletoDue);
          if (pp.enableCard !== undefined) setEnableCard(Boolean(pp.enableCard));
          if (pp.cardInstallments !== undefined) setCardInstallments(Number(pp.cardInstallments));
          if (pp.enablePixDiscount !== undefined) setEnablePixDiscount(Boolean(pp.enablePixDiscount));
          if (typeof pp.pixDiscountPct === "number") setPixDiscountPct(pp.pixDiscountPct);
          if (pp.notes) {
            setCustomPaymentTermsText(pp.notes);
            setIsTermsCustomized(Boolean(pp.isTermsCustomized));
          }
        }
      } else {
        if (initialClientName) setClientName(initialClientName);
        if (initialClientPhone) setClientPhone(initialClientPhone);
        if (initialClientEmail) setClientEmail(initialClientEmail);
        if (initialDestination) setDestinationQuery(sanitizeDestinationString(initialDestination));
      }
    }
  }, [open, lead, initialClientName, initialClientPhone, initialClientEmail, initialDestination]);

  // Gateway Regional
  const gatewayResolution = useMemo(
    () => resolveDestinationGatewayEngine(destinationQuery),
    [destinationQuery]
  );

  const initialLeadAdults = lead?.adultsCount || (lead?.passenger_count ? Math.max(1, lead.passenger_count) : 2);
  // Divisão Real por Quartos
  const [rooms, setRooms] = useState<QuoteRoomConfigInput[]>([
    {
      roomNumber: 1,
      roomLabel:
        initialLeadAdults === 1
          ? "Quarto 1 — Single"
          : initialLeadAdults === 2
            ? "Quarto 1 — Casal"
            : "Grupo / Participantes",
      roomCategory: initialLeadAdults === 1 ? "Single" : initialLeadAdults === 2 ? "Standard Double" : "Grupo",
      mealPlan: "",
      adultsCount: initialLeadAdults,
      childrenCount: Math.max(lead?.childrenCount || 0, Array.isArray(lead?.childrenAges) ? lead.childrenAges.length : 0),
      childrenAges: Array.isArray(lead?.childrenAges)
        ? lead.childrenAges.map((a) => Math.max(0, Math.min(17, Number(a) || 0)))
        : Array.from({ length: Math.max(0, lead?.childrenCount || 0) }, () => 6),
      ...(lead?.estimated_value_cents
        ? (() => {
            const alloc = allocateTotalCentsAcrossAdults(
              lead.estimated_value_cents,
              Math.max(1, lead?.adultsCount || lead?.passenger_count || 2),
            );
            return {
              baseAdultPriceCents: alloc.baseAdultPriceCents,
              exactAdultsTotalCents: alloc.exactAdultsTotalCents,
            };
          })()
        : { baseAdultPriceCents: 0 }),
      baseChildPriceCents: 0,
      addons: [],
      payerName: lead?.fullName || initialClientName || "",
    },
  ]);

  // Opções Comparativas do Bundle
  const [bundleOptions, setBundleOptions] = useState<
    Array<{
      optionLabel: string;
      hotelName: string;
      airlineDesc: string;
      operatorSlug: string;
      adultPriceCents: number;
      isRecommended: boolean;
      quoteSessionId?: string;
      offerSnapshotId?: string;
    }>
  >([
    {
      optionLabel: "Opção 1 — Seleção Principal",
      hotelName: "",
      airlineDesc: "",
      operatorSlug: "",
      adultPriceCents: lead?.estimated_value_cents
        ? allocateTotalCentsAcrossAdults(lead.estimated_value_cents, initialLeadAdults).baseAdultPriceCents
        : 0,
      isRecommended: true,
    },
  ]);

  // Operadora & Condições de Pagamento Flexíveis (100% Livres & Configuráveis pela Agência)
  const [operatorName, setOperatorName] = useState<string>("");
  const [agencyCommissionPct, setAgencyCommissionPct] = useState<number>(0);
  const [internalPricing, setInternalPricing] = useState<ProposalInternalPricingBreakdown | null>(null);
  const [enableBoleto, setEnableBoleto] = useState<boolean>(false);
  const [boletoInstallments, setBoletoInstallments] = useState<number>(1);
  const [hasBoletoDownpayment, setHasBoletoDownpayment] = useState<boolean>(false); // Zero entrada por padrão!
  const [downpaymentType, setDownpaymentType] = useState<"percentage" | "fixed_cents">("percentage");
  const [downpaymentPct, setDownpaymentPct] = useState<number>(0);
  const [downpaymentFixedCents, setDownpaymentFixedCents] = useState<number>(0);
  const [firstBoletoDue, setFirstBoletoDue] = useState<string>("");

  const [enableCard, setEnableCard] = useState<boolean>(false);
  const [cardInstallments, setCardInstallments] = useState<number>(1);

  const [enablePixDiscount, setEnablePixDiscount] = useState<boolean>(false);
  const [pixDiscountPct, setPixDiscountPct] = useState<number>(0);

  const [customPaymentTermsText, setCustomPaymentTermsText] = useState<string>("");
  const [isTermsCustomized, setIsTermsCustomized] = useState<boolean>(false);

  const [notes, setNotes] = useState("");
  const [infotravelOperatorFilter, setInfotravelOperatorFilter] = useState<InfoTravelOperatorSlug>("infotravel_default");
  const [isSearchingInfotravel, setIsSearchingInfotravel] = useState(false);

  const filteredStoreCatalogItems = useMemo(() => {
    const q = catalogSearchQuery.trim().toLowerCase();
    const list = Array.isArray(storeCatalogItems) ? storeCatalogItems : [];
    if (!q) return list;
    return list.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.destination.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.includes.some((inc) => inc.toLowerCase().includes(q)),
    );
  }, [catalogSearchQuery, storeCatalogItems]);

  const filteredCatalogPackages = useMemo(() => {
    const q = catalogSearchQuery.trim().toLowerCase();
    if (!q) return TRAVEL_PACKAGE_TEMPLATES;
    return TRAVEL_PACKAGE_TEMPLATES.filter(
      (pkg) =>
        pkg.title.toLowerCase().includes(q) ||
        pkg.destinationCity.toLowerCase().includes(q) ||
        pkg.subtitle?.toLowerCase().includes(q) ||
        pkg.includes?.some((inc) => inc.toLowerCase().includes(q))
    );
  }, [catalogSearchQuery]);

  const handleApplyStoreCatalogItem = (item: UnifiedBridgeCatalogContext, silent = false) => {
    const cleanCity = sanitizeDestinationString(item.destination || item.title);
    if (cleanCity) setDestinationQuery(cleanCity);
    if (item.title) setCustomTitle(item.title);
    if (item.originCity) setOriginCity(item.originCity);
    if (item.departureDate) setDepartureDate(String(item.departureDate).split("T")[0]);
    if (item.returnDate) setReturnDate(String(item.returnDate).split("T")[0]);
    setSelectedSourceCatalogItem(item);

    if (Array.isArray(item.flights) && item.flights.length > 0) {
      setProposalFlights(
        item.flights.map((f: any, idx: number) =>
          mapExtractedFlightToDto(f, idx, {
            idPrefix: "fl-cms",
            fallbackOrigin: originCity || "",
            fallbackDestCity: cleanCity,
            fallbackDate: item.departureDate || departureDate,
            defaultBaggage: "Conforme companhia",
          }),
        ),
      );
    }

    if (Array.isArray(item.hotels) && item.hotels.length > 0) {
      const normalizedItemHotels = normalizeHotelsList(item.hotels) as HotelDTO[];
      setProposalHotels(normalizedItemHotels);
      const mainH: any = normalizedItemHotels[0];
      const hotelLabel = mainH?.hotel_name || mainH?.name || item.title;
      setBundleOptions([
        {
          optionLabel: "Opção Principal",
          hotelName: hotelLabel,
          airlineDesc: item.flights?.[0]?.airline || "Transporte Incluso",
          operatorSlug: "",
          adultPriceCents: item.priceCents > 0 ? item.priceCents : 0,
          isRecommended: true,
        },
      ]);
      setHotelQuery(hotelLabel);
    }

    if (Array.isArray(item.transfers) && item.transfers.length > 0) {
      setProposalTransfers(normalizeTransfersList(item.transfers) as TransferDTO[]);
    }

    if (Array.isArray(item.tours) && item.tours.length > 0) {
      setProposalTours(normalizeToursList(item.tours) as TourOptionDTO[]);
    }

    if (item.webPageConfig) {
      setCreateWebPageToo(true);
    }

    if (item.priceCents > 0) {
      setRooms((prev) => [
        {
          ...prev[0],
          baseAdultPriceCents: item.priceCents,
        },
        ...prev.slice(1),
      ]);
    }

    if (Array.isArray(item.itinerary) && item.itinerary.length > 0) {
      setProposalItinerary(
        item.itinerary.map((d: any, idx: number) => {
          const singleImg = d.image_url || d.imageUrl || "";
          const dayImages = Array.isArray(d.images) && d.images.length > 0
            ? d.images.filter(Boolean)
            : singleImg
              ? [singleImg]
              : [];
          return {
            day: d.day || d.day_number || idx + 1,
            title: d.title || `Dia ${idx + 1}`,
            description: d.description || "",
            meals: Array.isArray(d.meals) ? d.meals.join(", ") : d.meals || "Conforme roteiro",
            image_url: singleImg || dayImages[0] || undefined,
            images: dayImages,
            media: Array.isArray(d.media) ? d.media : undefined,
            video_url: d.videoUrl || d.video_url || undefined,
            location: d.location || undefined,
            highlight: d.highlight || undefined,
          };
        }),
      );
    }

    if (Array.isArray(item.includes) && item.includes.length > 0) {
      setSelectedInclusions(item.includes);
    }
    if (Array.isArray(item.excludes) && item.excludes.length > 0) {
      setSelectedExclusions(item.excludes);
    }
    if (item.paymentConditionsText) {
      setCustomPaymentTermsText(item.paymentConditionsText);
      setIsTermsCustomized(true);
    }

    if (Array.isArray((item as any).tickets) && (item as any).tickets.length > 0) {
      setProposalTickets((item as any).tickets);
    }
    if (Array.isArray((item as any).insurances) && (item as any).insurances.length > 0) {
      setProposalInsurances((item as any).insurances);
    }
    if (Array.isArray((item as any).carRentals) && (item as any).carRentals.length > 0) {
      setProposalCarRentals((item as any).carRentals);
    }
    if (Array.isArray((item as any).busSegments) && (item as any).busSegments.length > 0) {
      setProposalBusSegments((item as any).busSegments);
    }
    if (Array.isArray((item as any).cruises) && (item as any).cruises.length > 0) {
      setProposalCruises((item as any).cruises);
    }
    if (Array.isArray((item as any).pets) && (item as any).pets.length > 0) {
      setProposalPets((item as any).pets);
    }
    if ((item as any).currency && typeof (item as any).currency === "string") {
      setCurrency((item as any).currency.toUpperCase());
    }
    if (typeof (item as any).boardingTaxCents === "number" && (item as any).boardingTaxCents > 0) {
      setTaxesCents((item as any).boardingTaxCents);
    }
    if (typeof (item as any).otherTaxesCents === "number" && (item as any).otherTaxesCents > 0) {
      setFeesCents((item as any).otherTaxesCents);
    }

    if (!silent) {
      setShowCatalogModal(false);
      toast.success(`Item CMS "${item.title}" conectado a proposta!`);
    }
  };

  useEffect(() => {
    if (!open || !lead?.sourceListingId || !Array.isArray(storeCatalogItems) || storeCatalogItems.length === 0) {
      return;
    }
    const syncKey = `${lead.id}:${lead.sourceListingId}`;
    if (autoAppliedListingRef.current === syncKey) return;
    const matched = storeCatalogItems.find((it) => it.id === lead.sourceListingId);
    if (matched) {
      autoAppliedListingRef.current = syncKey;
      handleApplyStoreCatalogItem(matched, true);
    }
  }, [open, lead?.id, lead?.sourceListingId, storeCatalogItems]);

  const handleApplyCatalogPackage = (pkg: TravelPackageTemplate) => {
    const cleanCity = sanitizeDestinationString(pkg.destinationCity);
    setDestinationQuery(cleanCity);
    setCustomTitle(pkg.title);
    if (pkg.templateTheme) setTemplateTheme(pkg.templateTheme);
    if (pkg.canvasFormat) setCanvasFormat(pkg.canvasFormat);

    if (Array.isArray(pkg.flights) && pkg.flights.length > 0) {
      setProposalFlights(
        pkg.flights.map((f: any, idx: number) =>
          mapExtractedFlightToDto(f, idx, {
            idPrefix: "fl-pkg",
            fallbackOrigin: originCity || "",
            fallbackDestCity: cleanCity,
            fallbackDate: departureDate,
            defaultBaggage: "Mochila + Mala 10kg",
            defaultDepTime: "08:00",
            defaultArrTime: "11:30",
          }),
        ),
      );
    }

    if (Array.isArray(pkg.hotels) && pkg.hotels.length > 0) {
      const normalizedPkgHotels = normalizeHotelsList(pkg.hotels) as HotelDTO[];
      setProposalHotels(normalizedPkgHotels);
      const mainH = normalizedPkgHotels[0];
      setBundleOptions([
        {
          optionLabel: "Opção Principal",
          hotelName: mainH?.hotel_name || mainH?.name || pkg.title,
          airlineDesc: pkg.flights?.[0]?.airline_name || "Aéreo Incluso",
          operatorSlug: "",
          adultPriceCents: Math.round(pkg.suggestedPriceCents / Math.max(1, pkg.defaultAdults)),
          isRecommended: true,
        },
      ]);
      setHotelQuery(mainH?.hotel_name || mainH?.name || "");
    }

    if (pkg.suggestedPriceCents > 0) {
      const rate = Math.round(pkg.suggestedPriceCents / Math.max(1, pkg.defaultAdults));
      setRooms([
        {
          roomNumber: 1,
          roomLabel: "Quarto 1 - Casal",
          roomCategory: "Standard Double",
          mealPlan: "",
          adultsCount: pkg.defaultAdults || 2,
          childrenCount: pkg.defaultChildren || 0,
          childrenAges: Array.from({ length: Math.max(0, pkg.defaultChildren || 0) }, () => 6),
          baseAdultPriceCents: rate,
          baseChildPriceCents: 0,
          addons: [],
          payerName: clientName || "",
        },
      ]);
    }

    if (Array.isArray(pkg.itinerary) && pkg.itinerary.length > 0) {
      setProposalItinerary(
        pkg.itinerary.map((d: any, idx: number) => {
          const singleImg = d.image_url || d.imageUrl || "";
          const dayImages = Array.isArray(d.images) && d.images.length > 0
            ? d.images.filter(Boolean)
            : singleImg
              ? [singleImg]
              : [];
          return {
            day: d.day || idx + 1,
            title: d.title || `Dia ${idx + 1}`,
            description: d.description || "",
            meals: d.meals || "Café da Manhã",
            image_url: singleImg || dayImages[0] || undefined,
            images: dayImages,
            location: d.location || undefined,
            highlight: d.highlight || undefined,
          };
        })
      );
    }

    if (Array.isArray(pkg.includes) && pkg.includes.length > 0) {
      setSelectedInclusions(pkg.includes);
    }
    if (Array.isArray(pkg.excludes) && pkg.excludes.length > 0) {
      setSelectedExclusions(pkg.excludes);
    }

    if (Array.isArray(pkg.transfers) && pkg.transfers.length > 0) {
      setProposalTransfers(
        pkg.transfers.map((t: any) => ({
          type: t.type || "Transfer In/Out",
          vehicle: t.vehicle || (t as any).vehicle_type || "Transporte Executivo",
          date: departureDate,
          notes: t.notes || (t as any).description || "",
        }))
      );
    }

    setSelectedPackageTemplateId(pkg.id);
    setShowCatalogModal(false);
    toast.success(`Pacote "${pkg.title}" aplicado na proposta!`);
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Fornecedores & Operadoras Cadastradas na Agência (Sem Mocks Hardcoded)
  const { data: rawRegisteredSuppliers = [] } = useQuery({
    queryKey: ["travel-suppliers-active"],
    queryFn: () => listTravelSuppliers({ data: {} }),
    enabled: open,
  });

  const { data: erpCommissionConfig } = useQuery({
    queryKey: ["agency-erp-commission-config-proposal"],
    queryFn: () => getAgencySalesAndCommissionConfigFn({ data: {} }),
    enabled: open,
  });

  const { data: myCommissionSummary } = useQuery({
    queryKey: ["my-travel-commission-summary-proposal"],
    queryFn: () => getMySalesAndCommissionsSummaryFn({ data: {} }),
    enabled: open,
  });

  const { data: commercialPolicy } = useQuery({
    queryKey: ["travel-commercial-policy-proposal"],
    queryFn: () => getTravelCommercialPolicyFn({ data: {} }),
    enabled: open,
  });

  const isManagerOrOwner = Boolean(
    erpCommissionConfig?.isManagerOrOwner || myCommissionSummary?.canEditRules,
  );
  const myActiveTier = myCommissionSummary?.summary?.tier || null;

  const registeredSuppliers = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        commission_rate: number;
        maxBoletoInstallments?: number;
        boletoRequiresDownpayment?: boolean;
        boletoDownpaymentPct?: number;
        maxCardInstallments?: number;
        pixDiscountPct?: number;
      }
    >();
    for (const sup of rawRegisteredSuppliers as any[]) {
      if (sup?.name) {
        map.set(sup.name.toLowerCase(), {
          id: sup.id || `sup-${sup.name}`,
          name: sup.name,
          commission_rate: Number(sup.commission_rate) || 0,
          maxBoletoInstallments:
            sup.max_boleto_installments != null ? Number(sup.max_boleto_installments) : undefined,
          boletoRequiresDownpayment:
            sup.boleto_requires_downpayment != null ? Boolean(sup.boleto_requires_downpayment) : undefined,
          boletoDownpaymentPct:
            sup.boleto_downpayment_pct != null ? Number(sup.boleto_downpayment_pct) : undefined,
          maxCardInstallments:
            sup.max_card_installments != null ? Number(sup.max_card_installments) : undefined,
          pixDiscountPct:
            sup.pix_discount_pct != null ? Number(sup.pix_discount_pct) : undefined,
        });
      }
    }
    for (const op of erpCommissionConfig?.operatorConfigs || []) {
      if (op?.operatorName) {
        const existing = map.get(op.operatorName.toLowerCase());
        map.set(op.operatorName.toLowerCase(), {
          id: existing?.id || `erp-op-${op.operatorName}`,
          name: op.operatorName,
          commission_rate: Number(op.baseAgencyCommissionPct) || existing?.commission_rate || 0,
          maxBoletoInstallments: existing?.maxBoletoInstallments ?? op.maxBoletoInstallments,
          boletoRequiresDownpayment: existing?.boletoRequiresDownpayment ?? op.boletoRequiresDownpayment,
          boletoDownpaymentPct: existing?.boletoDownpaymentPct ?? op.boletoDownpaymentPct,
          maxCardInstallments: existing?.maxCardInstallments ?? op.maxCardInstallments,
          pixDiscountPct: existing?.pixDiscountPct ?? op.pixDiscountPct,
        });
      }
    }
    return Array.from(map.values());
  }, [rawRegisteredSuppliers, erpCommissionConfig]);

  // Pós-salvamento: Modal de WhatsApp e Radar
  const [createdProposalForWhatsapp, setCreatedProposalForWhatsapp] = useState<TravelProposalDTO | null>(null);
  const [createdMatchedLeads, setCreatedMatchedLeads] = useState<ProposalRadarMatchedLeadPreview[]>([]);
  const [airfarePerAdultCents, setAirfarePerAdultCents] = useState<number>(0);
  const [transferPerAdultCents, setTransferPerAdultCents] = useState<number>(0);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (destPickerContainerRef.current && !destPickerContainerRef.current.contains(e.target as Node)) {
        setDestSuggestionsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    const q = destinationQuery.trim();
    if (!destSuggestionsOpen || q.length < 2) {
      setRemoteDestHits([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchUnifiedDestinationsCatalogFn({
          data: { query: q, limit: 8, includeAirports: true, includeCities: true },
        });
        if (!cancelled) setRemoteDestHits(res.hits || []);
      } catch {
        if (!cancelled) setRemoteDestHits([]);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [destinationQuery, destSuggestionsOpen]);

  const localDestSuggestions = useMemo<DestinationCatalogSearchHit[]>(() => {
    const q = normalizeOpportunityText(destinationQuery);
    return CANONICAL_DESTINATIONS.filter((d) => {
      if (!q) return true;
      return normalizeOpportunityText(`${d.name} ${d.city} ${d.state} ${d.iata}`).includes(q);
    })
      .slice(0, 6)
      .map((d) => ({
        id: `local-${d.id}`,
        label: `${d.name}${d.state && d.state !== "INT" ? ` (${d.state})` : ""}`,
        normalized: normalizeOpportunityText(d.city || d.name),
        iata: d.iata || null,
        gatewayIatas: d.iata ? [d.iata] : [],
        city: d.city,
        state: d.state,
        country: d.country,
        destinationId: d.id,
        cityIbge: null,
        source: "canonical" as const,
        subtitle: `${d.state === "INT" ? d.country : `${d.city} - ${d.state}`} · Gateway ${d.iata}`,
      }));
  }, [destinationQuery]);

  const displayDestSuggestions = useMemo(() => {
    const map = new Map<string, DestinationCatalogSearchHit>();
    for (const h of [...remoteDestHits, ...localDestSuggestions]) {
      const key = `${h.normalized}::${h.iata || ""}`;
      if (!map.has(key)) map.set(key, h);
    }
    return Array.from(map.values()).slice(0, 8);
  }, [remoteDestHits, localDestSuggestions]);

  const {
    data: infotravelStatus,
    isLoading: isLoadingInfotravelStatus,
    refetch: refetchInfotravelStatus,
  } = useQuery({
    queryKey: ["infotravel-integration-status"],
    queryFn: () => getInfotravelIntegrationStatusFn(),
    enabled: open,
  });

  const isInfotravelConfigured = !isLoadingInfotravelStatus && Boolean(infotravelStatus?.isConfigured);

  const activeCampaign: OperatorPaymentCampaignRule = useMemo(() => {
    return {
      operatorSlug: operatorName.toLowerCase().replace(/[^a-z0-9]/g, "_") || "custom",
      operatorDisplayName: operatorName.trim() || "Fornecedor",
      maxBoletoInstallments: enableBoleto ? Math.max(1, boletoInstallments) : 1,
      boletoMinDownpaymentPct: hasBoletoDownpayment ? (downpaymentType === "percentage" ? downpaymentPct : 0) : 0,
      hasDownpayment: hasBoletoDownpayment,
      downpaymentType,
      downpaymentFixedCents: hasBoletoDownpayment && downpaymentType === "fixed_cents" ? downpaymentFixedCents : 0,
      maxCardInstallments: enableCard ? Math.max(1, cardInstallments) : 1,
      pixCashDiscountPct: enablePixDiscount ? pixDiscountPct : 0,
      firstBoletoDueDescription: firstBoletoDue,
    };
  }, [
    operatorName,
    enableBoleto,
    boletoInstallments,
    hasBoletoDownpayment,
    downpaymentType,
    downpaymentPct,
    downpaymentFixedCents,
    enableCard,
    cardInstallments,
    enablePixDiscount,
    pixDiscountPct,
    firstBoletoDue,
  ]);

  const calculation = useMemo(
    () => calculateMultiRoomQuoteBreakdown(rooms, activeCampaign),
    [rooms, activeCampaign]
  );

  const extraGroundChargedCents = useMemo(() => {
    const trCents = proposalTransfers.reduce(
      (acc, t: any) => acc + (t?.add_to_quote ? Number(t.price_cents || 0) : 0),
      0,
    );
    const tourCents = proposalTours.reduce(
      (acc, t: any) => acc + (t?.add_to_quote ? Number(t.price_cents || 0) : 0),
      0,
    );
    return trCents + tourCents;
  }, [proposalTransfers, proposalTours]);

  const effectiveGrandTotalCents = calculation.grandTotalCents + extraGroundChargedCents;

  const resolvedInternalPricing: ProposalInternalPricingBreakdown = useMemo(() => {
    if (internalPricing) return internalPricing;
    return calculateInternalProposalPricing({
      pricingSource: agencyCommissionPct > 0 ? "manual_gross" : "manual_net",
      farePricingMode: agencyCommissionPct > 0 ? "gross" : "net",
      operatorTablePriceCents: effectiveGrandTotalCents,
      supplierNetCents: 0,
      taxesAndFeesCents: taxesCents + feesCents,
      embeddedCommissionPct: agencyCommissionPct,
      agencyMarkupOverPct: 0,
      agencyServiceFeeCents: 0,
      discounts: [],
      policy: commercialPolicy,
      actorRole: isManagerOrOwner ? "manager" : "consultant",
    });
  }, [
    internalPricing,
    agencyCommissionPct,
    effectiveGrandTotalCents,
    taxesCents,
    feesCents,
    commercialPolicy,
    isManagerOrOwner,
  ]);

  const effectiveClientTotalCents = internalPricing
    ? internalPricing.final_selling_price_cents
    : effectiveGrandTotalCents;

  const visibleWizardTabs = [
    { id: "destino" as WorkspaceStepTab, label: "Destino", icon: MapPin, count: 0, always: true },
    { id: "aereo" as WorkspaceStepTab, label: "Aéreo", icon: Plane, count: proposalFlights.length },
    { id: "quartos" as WorkspaceStepTab, label: "Hospedagem", icon: Building2, count: proposalHotels.length || rooms.length },
    { id: "traslados" as WorkspaceStepTab, label: "Traslados", icon: ArrowLeftRight, count: proposalTransfers.length },
    { id: "passeios" as WorkspaceStepTab, label: "Passeios", icon: Compass, count: proposalTours.length },
    { id: "ingressos" as WorkspaceStepTab, label: "Ingressos", icon: Ticket, count: proposalTickets.length },
    { id: "seguros" as WorkspaceStepTab, label: "Seguros", icon: ShieldCheck, count: proposalInsurances.length },
    { id: "rodoviario" as WorkspaceStepTab, label: "Rodoviário", icon: Bus, count: proposalBusSegments.length },
    { id: "cruzeiros" as WorkspaceStepTab, label: "Cruzeiros", icon: Ship, count: proposalCruises.length },
    { id: "carros" as WorkspaceStepTab, label: "Carros", icon: Car, count: proposalCarRentals.length },
    { id: "roteiro" as WorkspaceStepTab, label: "Roteiro", icon: Calendar, count: proposalItinerary.length },
    { id: "opcoes" as WorkspaceStepTab, label: "Inclusões", icon: Tag, count: selectedInclusions.length, always: true },
    { id: "pagamento" as WorkspaceStepTab, label: "Valores & Políticas", icon: CreditCard, count: 0, always: true },
    { id: "precificacao" as WorkspaceStepTab, label: "Precificação & Comissão", icon: BadgeDollarSign, count: 0, always: true },
  ].filter(
    (tab) =>
      tab.always ||
      tab.count > 0 ||
      tab.id === stepTab ||
      enabledServiceTabs.includes(tab.id),
  );

  const dilutedClientItems = useMemo(() => {
    const flightsBase = proposalFlights.reduce((acc, f: any) => acc + Number(f?.price_cents || 0), 0);
    const hotelsBase = proposalHotels.reduce((acc, h: any) => acc + Number(h?.price_cents || 0), 0);
    const groundBase = extraGroundChargedCents;
    const taxesTotal = resolvedInternalPricing.taxes_and_fees_cents || taxesCents + feesCents;
    const itemsSum = flightsBase + hotelsBase + groundBase;
    const fallbackHotels =
      itemsSum <= 0 ? Math.max(0, effectiveGrandTotalCents - taxesTotal) : hotelsBase;

    return distributeOverAndDiscountsToItems({
      flightsCents: flightsBase,
      hotelsCents: fallbackHotels,
      groundCents: groundBase,
      taxesCents: taxesTotal,
      overCents: resolvedInternalPricing.agency_markup_over_cents || 0,
      serviceFeeCents: resolvedInternalPricing.agency_service_fee_cents || 0,
      totalDiscountCents: resolvedInternalPricing.total_discount_cents || 0,
      target: resolvedInternalPricing.over_dilution_target ?? "proportional",
      showItemizedPrices: Boolean(resolvedInternalPricing.show_itemized_prices_to_client),
    });
  }, [
    proposalFlights,
    proposalHotels,
    extraGroundChargedCents,
    resolvedInternalPricing,
    taxesCents,
    feesCents,
    effectiveGrandTotalCents,
  ]);

  const handleGenerateWorkspaceItinerary = async () => {
    if (!destinationQuery.trim()) {
      toast.info("Informe o destino principal antes de gerar o roteiro.");
      return;
    }
    setIsGeneratingItinerary(true);
    try {
      const effectiveHotels =
        proposalHotels.length > 0
          ? proposalHotels
          : hotelQuery.trim()
            ? [{ hotel_name: hotelQuery.trim(), destination: destinationQuery, checkin_date: departureDate, checkout_date: returnDate }]
            : [];
      const res = await generateProposalItineraryAI({
        data: {
          destination: destinationQuery.trim(),
          startDate: departureDate || undefined,
          endDate: returnDate || undefined,
          flights: proposalFlights,
          hotels: effectiveHotels,
          transfers: proposalTransfers,
          tours: proposalTours,
          rawItineraryText: lastOcrExtraction?.raw_itinerary_lines?.join("\n") || undefined,
          useAiEnrichment: true,
        },
      });
      if (Array.isArray(res?.days) && res.days.length > 0) {
        setProposalItinerary(
          res.days.map((d) => ({
            day: d.day_number,
            title: d.title,
            description: d.description,
            meals: Array.isArray(d.included_meals) ? d.included_meals.join(", ") : "",
            location: d.location,
          })),
        );
        toast.success(`Roteiro de ${res.days.length} dia(s) gerado com sucesso.`);
      }
    } catch {
      const fallbackDays = buildDeterministicProposalItinerary({
        destination: destinationQuery.trim(),
        startDate: departureDate,
        endDate: returnDate,
        flights: proposalFlights,
        hotels: proposalHotels,
        transfers: proposalTransfers,
        tours: proposalTours,
      });
      setProposalItinerary(
        fallbackDays.map((d) => ({
          day: d.day_number,
          title: d.title,
          description: d.description,
          meals: Array.isArray(d.included_meals) ? d.included_meals.join(", ") : "",
          location: d.location,
        })),
      );
      toast.success(`Roteiro base de ${fallbackDays.length} dia(s) montado.`);
    } finally {
      setIsGeneratingItinerary(false);
    }
  };

  const generatedTermsText = useMemo(() => {
    const parts: string[] = [];
    if (enableBoleto) {
      if (hasBoletoDownpayment) {
        const downpaymentStr =
          downpaymentType === "fixed_cents"
            ? formatMoney(downpaymentFixedCents)
            : `${downpaymentPct}% (${formatMoney(Math.round((effectiveGrandTotalCents * downpaymentPct) / 100))})`;
        const remaining = Math.max(1, boletoInstallments - 1);
        const remainingVal = Math.round(
          (effectiveGrandTotalCents -
            (downpaymentType === "fixed_cents"
              ? downpaymentFixedCents
              : Math.round((effectiveGrandTotalCents * downpaymentPct) / 100))) /
            remaining
        );
        parts.push(
          `Boleto: Entrada de ${downpaymentStr} + ${remaining}x de ${formatMoney(remainingVal)}`
        );
      } else {
        const monthlyVal = Math.round(
          effectiveGrandTotalCents / Math.max(1, boletoInstallments)
        );
        parts.push(
          `Boleto: Até ${boletoInstallments}x de ${formatMoney(monthlyVal)} sem entrada (${firstBoletoDue})`
        );
      }
    }
    if (enableCard) {
      const cardVal = Math.round(
        effectiveGrandTotalCents / Math.max(1, cardInstallments)
      );
      parts.push(`Cartão: Até ${cardInstallments}x de ${formatMoney(cardVal)} sem juros`);
    }
    if (enablePixDiscount && pixDiscountPct > 0) {
      const pixVal = Math.round(effectiveGrandTotalCents * (1 - pixDiscountPct / 100));
      parts.push(`À Vista no Pix: ${formatMoney(pixVal)} (${pixDiscountPct}% de desconto)`);
    }
    return parts.join(" | ");
  }, [
    enableBoleto,
    hasBoletoDownpayment,
    downpaymentType,
    downpaymentFixedCents,
    downpaymentPct,
    boletoInstallments,
    firstBoletoDue,
    enableCard,
    cardInstallments,
    enablePixDiscount,
    pixDiscountPct,
    effectiveGrandTotalCents,
  ]);

  // Manipulação de Quartos
  const handleAddRoom = () => {
    const nextRoomNumber = rooms.length + 1;
    setRooms((prev) => [
      ...prev,
      {
        roomNumber: nextRoomNumber,
        roomLabel: `Quarto ${nextRoomNumber} — Duplo`,
        roomCategory: "Standard Double",
        mealPlan: "",
        adultsCount: 2,
        childrenCount: 0,
        childrenAges: [],
        baseAdultPriceCents: rooms[0]?.baseAdultPriceCents || 0,
        baseChildPriceCents: rooms[0]?.baseChildPriceCents || 0,
        addons: [],
        payerName: "",
      },
    ]);
  };

  const handleRemoveRoom = (roomNumber: number) => {
    if (rooms.length <= 1) {
      toast.info("A proposta deve conter no mínimo 1 quarto.");
      return;
    }
    setRooms((prev) => prev.filter((r) => r.roomNumber !== roomNumber));
  };

  const handleUpdateRoom = (roomNumber: number, patch: Partial<QuoteRoomConfigInput>) => {
    const clearsExactTotal =
      "baseAdultPriceCents" in patch || "adultsCount" in patch || "singleSupplementPct" in patch;
    setRooms((prev) =>
      prev.map((r) =>
        r.roomNumber === roomNumber
          ? {
              ...r,
              ...patch,
              ...(clearsExactTotal && !("exactAdultsTotalCents" in patch)
                ? { exactAdultsTotalCents: undefined }
                : {}),
            }
          : r,
      )
    );
  };

  const handleToggleRoomAddon = (
    roomNumber: number,
    addon: { code: string; label: string; priceCents: number }
  ) => {
    setRooms((prev) =>
      prev.map((r) => {
        if (r.roomNumber !== roomNumber) return r;
        const exists = r.addons.some((a) => a.code === addon.code);
        const newAddons = exists
          ? r.addons.filter((a) => a.code !== addon.code)
          : [...r.addons, addon];
        return { ...r, addons: newAddons };
      })
    );
  };

  // OCR de Documentos / Orçamentos
  const [isPublishingOcrToRadar, setIsPublishingOcrToRadar] = useState(false);

  const handlePublishProposalToCatalogAndRadar = async () => {
    if (!destinationQuery.trim()) {
      toast.error("Informe o destino antes de publicar no Catálogo e Radar.");
      return;
    }
    setIsPublishingOcrToRadar(true);
    try {
      const primaryHotel = bundleOptions[0]?.hotelName || hotelQuery || "";
      const res = await publishExtractedTravelPackageToCatalogAndMatchRadar({
        data: {
          title: customTitle.trim() || `Pacote ${destinationQuery.trim()}`,
          destination_city: destinationQuery.trim(),
          destination_country: "Brasil",
          departure_city: originCity || "",
          departure_date: departureDate || null,
          return_date: returnDate || null,
          hotel_name: primaryHotel || null,
          meal_plan: rooms[0]?.mealPlan || "",
          transport_type: "airplane",
          inclusions: selectedInclusions,
          highlights: [],
          price_cents: effectiveGrandTotalCents || rooms[0]?.baseAdultPriceCents || 0,
          max_installments: Math.max(1, activeCampaign.maxCardInstallments || 1),
          pricing_mode: "per_person",
          visibility: "public",
          confidence_score: 0.95,
        },
      });
      toast.success(
        `Publicado no catálogo! ${res.radarMatchesFound} match(es) no Radar e ${res.matchedCrmLeadsCount} lead(s) compatíveis.`,
      );
      queryClient.invalidateQueries({ queryKey: ["opportunity-matches"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-crm-leads"] });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao publicar oferta no Catálogo & Radar.");
    } finally {
      setIsPublishingOcrToRadar(false);
    }
  };

  const normalizeDateToIso = (d?: string | null): string | null => {
    if (!d) return null;
    const clean = d.trim();
    if (!clean) return null;
    // YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
    // YYYY-MM-DDTHH:mm:ss
    if (/^\d{4}-\d{2}-\d{2}T/.test(clean)) return clean.split("T")[0];
    // DD/MM/YYYY ou DD/MM/YYYY HH:mm
    if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(clean)) {
      const datePart = clean.split(" ")[0];
      const [day, month, year] = datePart.split("/");
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
    // DD-MM-YYYY
    if (/^\d{1,2}-\d{1,2}-\d{4}/.test(clean)) {
      const datePart = clean.split(" ")[0];
      const [day, month, year] = datePart.split("-");
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
    // DD/MM/YY (ano de 2 dígitos)
    if (/^\d{1,2}\/\d{1,2}\/\d{2}$/.test(clean)) {
      const [day, month, yy] = clean.split("/");
      const year = Number(yy) < 50 ? `20${yy}` : `19${yy}`;
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
    // Formato por extenso em português: "9 de janeiro de 2027" ou "09 de jan de 2027"
    const monthsPt: Record<string, string> = {
      jan: "01", fev: "02", mar: "03", abr: "04", mai: "05", jun: "06",
      jul: "07", ago: "08", set: "09", out: "10", nov: "11", dez: "12",
      janeiro: "01", fevereiro: "02", marco: "03", "março": "03", abril: "04",
      maio: "05", junho: "06", julho: "07", agosto: "08", setembro: "09",
      outubro: "10", novembro: "11", dezembro: "12",
    };
    const ptMatch = clean.toLowerCase().match(/(\d{1,2})\s*(?:de|\/|-|\s)\s*([a-zç]+)\s*(?:de|\/|-|\s)\s*(\d{2,4})/);
    if (ptMatch) {
      const day = ptMatch[1].padStart(2, "0");
      const monthStr = ptMatch[2];
      const yy = ptMatch[3];
      const year = yy.length === 2 ? (Number(yy) < 50 ? `20${yy}` : `19${yy}`) : yy;
      const month = monthsPt[monthStr] || monthsPt[monthStr.slice(0, 3)];
      if (month) return `${year}-${month}-${day}`;
    }
    const parsed = new Date(clean);
    if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
    return null;
  };

  const applyExtractedTravelData = (extracted: {
    destination?: string | null;
    origin?: string | null;
    departureDate?: string | null;
    returnDate?: string | null;
    clientName?: string | null;
    clientPhone?: string | null;
    clientEmail?: string | null;
    clientDocument?: string | null;
    operatorName?: string | null;
    hotelName?: string | null;
    mealPlan?: string | null;
    roomCategory?: string | null;
    adultsCount?: number | null;
    childrenCount?: number | null;
    childrenAges?: number[] | null;
    grossPriceCents?: number | null;
    operatorNetCents?: number | null;
    suggestedCommissionCents?: number | null;
    maxInstallments?: number | null;
    hasDownpayment?: boolean | null;
    downpaymentPct?: number | null;
    downpaymentFixedCents?: number | null;
    firstBoletoDue?: string | null;
    pixDiscountPct?: number | null;
    cardInstallments?: number | null;
    boletoInstallments?: number | null;
    inclusions?: string[] | null;
    exclusions?: string[] | null;
    cancellationRules?: string | null;
    hotelsList?: Array<{ hotel_name?: string; meal_plan?: string; room_category?: string; price_cents?: number } | any>;
    toursList?: Array<any>;
    rawItineraryLines?: string[];
    structuredItineraryDays?: Array<any>;
  }): number => {
    let fieldsUpdated = 0;

    const cleanDest = sanitizeDestinationString(extracted.destination);
    if (cleanDest && cleanDest !== "Destino a definir") {
      setDestinationQuery(cleanDest);
      setCustomTitle(`Proposta ${cleanDest}`);
      fieldsUpdated++;
    }

    if (extracted.origin?.trim()) {
      setOriginCity(extracted.origin.trim());
      fieldsUpdated++;
    }

    const isoDep = normalizeDateToIso(extracted.departureDate);
    if (isoDep) {
      setDepartureDate(isoDep);
      fieldsUpdated++;
    }

    const isoRet = normalizeDateToIso(extracted.returnDate);
    if (isoRet) {
      setReturnDate(isoRet);
      fieldsUpdated++;
    }

    if (extracted.clientName?.trim()) {
      setClientName(extracted.clientName.trim());
      fieldsUpdated++;
    }

    if (extracted.clientPhone?.trim()) {
      setClientPhone(extracted.clientPhone.trim());
      fieldsUpdated++;
    }

    if (extracted.clientEmail?.trim()) {
      setClientEmail(extracted.clientEmail.trim());
      fieldsUpdated++;
    }

    if (extracted.clientDocument?.trim()) {
      setClientDocument(extracted.clientDocument.trim());
      fieldsUpdated++;
    }

    if (extracted.operatorName?.trim()) {
      setOperatorName(extracted.operatorName.trim());
      fieldsUpdated++;
    }

    const detectedHotel = extracted.hotelName?.trim();
    if (detectedHotel) {
      const matchedInBank = (hotelSuggestions as any[]).find(
        (h) => h.name && h.name.toLowerCase().includes(detectedHotel.toLowerCase()),
      );
      const canonicalHotel = matchedInBank?.name || detectedHotel;
      setHotelQuery(canonicalHotel);
      setBundleOptions((prev) =>
        prev.map((opt, i) => (i === 0 ? { ...opt, hotelName: canonicalHotel } : opt)),
      );
      fieldsUpdated++;
    }

    const adults = Math.max(1, extracted.adultsCount || 2);
    const children = Math.max(0, extracted.childrenCount || 0);
    const grossCents = extracted.grossPriceCents || 0;
    const perAdultCents = grossCents > 0 ? Math.round(grossCents / adults) : 0;

    if (grossCents > 0 || extracted.adultsCount || extracted.mealPlan || extracted.roomCategory || extracted.childrenAges) {
      setRooms((prev) => {
        const rawAges =
          Array.isArray(extracted.childrenAges) && extracted.childrenAges.length > 0
            ? extracted.childrenAges
            : prev[0].childrenAges;
        const targetChildCount = Math.max(children, rawAges.length);
        const normalizedAges = Array.from({ length: targetChildCount }, (_, idx) => rawAges[idx] ?? 6);
        return [
          {
            ...prev[0],
            adultsCount: adults,
            childrenCount: targetChildCount,
            childrenAges: normalizedAges,
            baseAdultPriceCents: perAdultCents > 0 ? perAdultCents : prev[0].baseAdultPriceCents,
            mealPlan: extracted.mealPlan?.trim() || prev[0].mealPlan,
            roomCategory: extracted.roomCategory?.trim() || prev[0].roomCategory,
          },
          ...prev.slice(1),
        ];
      });

      if (perAdultCents > 0) {
        setBundleOptions((prev) =>
          prev.map((opt, i) =>
            i === 0
              ? {
                  ...opt,
                  adultPriceCents: perAdultCents,
                  hotelName: detectedHotel || opt.hotelName,
                }
              : opt,
          ),
        );
      }
      fieldsUpdated++;
    }

    if (Array.isArray(extracted.hotelsList) && extracted.hotelsList.length > 0) {
      const normalizedH = normalizeHotelsList(
        extracted.hotelsList.map((h: any, idx: number) => ({
          id: `hotel-ocr-${idx + 1}`,
          hotel_name: h.hotel_name || h.name || "Hospedagem",
          destination: h.city || cleanDest || destinationQuery || "",
          room_type: h.room_category || h.room_type || extracted.roomCategory || "",
          board_basis: h.meal_plan || h.board_basis || extracted.mealPlan || "",
          checkin_date: normalizeDateToIso(h.checkin_date) || isoDep || departureDate || undefined,
          checkout_date: normalizeDateToIso(h.checkout_date) || isoRet || returnDate || undefined,
          nights_count: h.nights_count ?? undefined,
          stars: h.stars ?? undefined,
          address: h.address ?? undefined,
          price_cents: h.price_cents ?? undefined,
        })),
      ) as HotelDTO[];

      setProposalHotels(normalizedH);
      const summaryHotelLabel = normalizedH.map((h) => h.hotel_name).filter(Boolean).join(" + ");
      if (summaryHotelLabel) {
        setHotelQuery(normalizedH[0]?.hotel_name || summaryHotelLabel);
        setBundleOptions((prev) => [
          {
            ...(prev[0] || {
              optionLabel: "Opção Principal",
              hotelName: "",
              airlineDesc: "",
              operatorSlug: "",
              adultPriceCents: 0,
              isRecommended: true,
            }),
            optionLabel: "Opção Principal",
            hotelName: summaryHotelLabel,
            operatorSlug: extracted.operatorName || prev[0]?.operatorSlug || "",
            adultPriceCents: perAdultCents > 0 ? perAdultCents : (prev[0]?.adultPriceCents || 0),
          },
        ]);
      }
      fieldsUpdated++;
    } else if (detectedHotel) {
      setProposalHotels([
        {
          id: "hotel-ocr-1",
          hotel_name: detectedHotel,
          destination: cleanDest || destinationQuery || "",
          room_type: extracted.roomCategory?.trim() || undefined,
          board_basis: extracted.mealPlan?.trim() || undefined,
          checkin_date: isoDep || departureDate || undefined,
          checkout_date: isoRet || returnDate || undefined,
        },
      ]);
    }

    if (Array.isArray(extracted.toursList) && extracted.toursList.length > 0) {
      const normalizedT = normalizeToursList(extracted.toursList) as TourOptionDTO[];
      setProposalTours(normalizedT);
      fieldsUpdated++;
    }

    if ((Array.isArray(extracted.structuredItineraryDays) && extracted.structuredItineraryDays.length > 0) || (Array.isArray(extracted.rawItineraryLines) && extracted.rawItineraryLines.length > 0)) {
      const built = buildDeterministicProposalItinerary({
        destination: cleanDest || destinationQuery || "Destino",
        startDate: isoDep || departureDate,
        endDate: isoRet || returnDate,
        hotels: extracted.hotelsList || [],
        tours: extracted.toursList || [],
        rawItineraryLines: extracted.rawItineraryLines,
        structuredItineraryDays: extracted.structuredItineraryDays,
      });
      if (built.length > 0) {
        setProposalItinerary(
          built.map((d) => ({
            day: d.day_number,
            title: d.title,
            description: d.description,
            meals: Array.isArray(d.included_meals) ? d.included_meals.join(", ") : "",
            location: d.location,
          })),
        );
      }
    }

    if (extracted.operatorNetCents && extracted.grossPriceCents && extracted.grossPriceCents > extracted.operatorNetCents) {
      const commCents = extracted.suggestedCommissionCents || (extracted.grossPriceCents - extracted.operatorNetCents);
      const commPct = Math.round((commCents / extracted.grossPriceCents) * 100);
      if (commPct > 0 && commPct <= 50) {
        setAgencyCommissionPct(commPct);
        fieldsUpdated++;
      }
    }

    if (extracted.hasDownpayment !== undefined && extracted.hasDownpayment !== null) {
      setHasBoletoDownpayment(Boolean(extracted.hasDownpayment));
      fieldsUpdated++;
    }

    if (extracted.downpaymentPct !== undefined && extracted.downpaymentPct !== null && extracted.downpaymentPct > 0) {
      setDownpaymentType("percentage");
      setDownpaymentPct(extracted.downpaymentPct);
      setHasBoletoDownpayment(true);
      fieldsUpdated++;
    } else if (extracted.downpaymentFixedCents !== undefined && extracted.downpaymentFixedCents !== null && extracted.downpaymentFixedCents > 0) {
      setDownpaymentType("fixed_cents");
      setDownpaymentFixedCents(extracted.downpaymentFixedCents);
      setHasBoletoDownpayment(true);
      fieldsUpdated++;
    }

    if (extracted.firstBoletoDue?.trim()) {
      setFirstBoletoDue(extracted.firstBoletoDue.trim());
      fieldsUpdated++;
    }

    if (extracted.pixDiscountPct !== undefined && extracted.pixDiscountPct !== null) {
      setEnablePixDiscount(true);
      setPixDiscountPct(extracted.pixDiscountPct);
      fieldsUpdated++;
    }

    if (extracted.cardInstallments && extracted.cardInstallments > 0) {
      setEnableCard(true);
      setCardInstallments(extracted.cardInstallments);
      fieldsUpdated++;
    } else if (extracted.maxInstallments && extracted.maxInstallments > 0) {
      setEnableCard(true);
      setCardInstallments(extracted.maxInstallments);
      fieldsUpdated++;
    }

    if (extracted.boletoInstallments && extracted.boletoInstallments > 0) {
      setEnableBoleto(true);
      setBoletoInstallments(extracted.boletoInstallments);
      fieldsUpdated++;
    }

    if (Array.isArray(extracted.inclusions) && extracted.inclusions.length > 0) {
      setSelectedInclusions((prev) => {
        const set = new Set(prev);
        for (const inc of extracted.inclusions!) {
          if (inc && typeof inc === "string" && inc.trim()) {
            set.add(inc.trim());
          }
        }
        return Array.from(set);
      });
      fieldsUpdated++;
    }

    if (Array.isArray(extracted.exclusions) && extracted.exclusions.length > 0) {
      setSelectedExclusions((prev) => {
        const set = new Set(prev);
        for (const exc of extracted.exclusions!) {
          if (exc && typeof exc === "string" && exc.trim()) {
            set.add(exc.trim());
          }
        }
        return Array.from(set);
      });
      fieldsUpdated++;
    }

    if (extracted.cancellationRules?.trim()) {
      const cleanRule = extracted.cancellationRules.trim();
      setNotes((prev) => (prev ? (prev.includes(cleanRule) ? prev : `${prev}\n${cleanRule}`) : cleanRule));
      fieldsUpdated++;
    }

    return fieldsUpdated;
  };

  const handleOcrFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []).slice(0, 12);
    if (selectedFiles.length === 0) return;

    const oversized = selectedFiles.find((f) => f.size > 15 * 1024 * 1024);
    if (oversized) {
      toast.error(`O arquivo "${oversized.name}" excede o limite de 15 MB.`);
      e.target.value = "";
      return;
    }

    setIsScanningOcr(true);
    const label =
      selectedFiles.length === 1
        ? selectedFiles[0].name
        : `${selectedFiles.length} documentos`;
    const toastId = toast.loading(`Lendo ${label} com OCR híbrido...`);

    try {
      const batchFiles = await Promise.all(
        selectedFiles.map(
          (file) =>
            new Promise<{ fileBase64: string; fileMime: string; fileName: string }>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => {
                const raw = String(reader.result || "");
                const base64Data = raw.includes(",") ? raw.split(",")[1] : raw;
                const resolvedMime =
                  file.type ||
                  (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
                resolve({
                  fileBase64: base64Data,
                  fileMime: resolvedMime,
                  fileName: file.name,
                });
              };
              reader.onerror = () => reject(new Error(`Falha ao ler "${file.name}".`));
              reader.readAsDataURL(file);
            }),
        ),
      );

      let primaryOcrError: unknown = null;
      // 1. Tenta primeiramente o motor especializado de operadoras B2B (suporta lote multi-documento)
      const quoteRes = await processOperatorQuoteOcr({
        data: {
          files: batchFiles,
          ...(batchFiles.length === 1 ? batchFiles[0] : {}),
          storeId: (lead as any)?.store_id || (lead as any)?.storeId || undefined,
        },
      }).catch((err) => {
        primaryOcrError = err;
        console.warn("[proposal-ocr] Falha no processOperatorQuoteOcr, tentando fallback universal:", err);
        return null;
      });

      if (quoteRes?.data) {
        const q = quoteRes.data;
        if (Array.isArray(q.flights) && q.flights.length > 0) {
          setProposalFlights(
            q.flights.map((f: any, i: number) =>
              mapExtractedFlightToDto(f, i, {
                idPrefix: "fl-ocr",
                fallbackDate: i === 0 ? (q.travel_start || "") : (q.travel_end || ""),
                defaultAirline: "Companhia Aérea",
              }),
            ),
          );
        }
        if (Array.isArray(q.transfers) && q.transfers.length > 0) {
          const normalizedTr = normalizeTransfersList(q.transfers) as TransferDTO[];
          const enrichedTr = normalizedTr.map((tr) =>
            !tr.notes && q.transfer_tour_policies
              ? { ...tr, notes: q.transfer_tour_policies }
              : tr,
          );
          setProposalTransfers(enrichedTr);
        }
        if (Array.isArray(q.tours) && q.tours.length > 0) {
          setProposalTours(normalizeToursList(q.tours) as TourOptionDTO[]);
        }
        if (Array.isArray((q as any).tickets) && (q as any).tickets.length > 0) {
          setProposalTickets((q as any).tickets);
        }
        if (Array.isArray((q as any).insurances) && (q as any).insurances.length > 0) {
          setProposalInsurances((q as any).insurances);
        }
        if (Array.isArray((q as any).car_rentals) && (q as any).car_rentals.length > 0) {
          setProposalCarRentals((q as any).car_rentals);
        }
        if (Array.isArray((q as any).bus_segments) && (q as any).bus_segments.length > 0) {
          setProposalBusSegments((q as any).bus_segments);
        }
        if (Array.isArray((q as any).cruises) && (q as any).cruises.length > 0) {
          setProposalCruises((q as any).cruises);
        }
        if (q.currency && typeof q.currency === "string") setCurrency(q.currency.toUpperCase());
        if (typeof q.taxes_cents === "number" && q.taxes_cents > 0) setTaxesCents(q.taxes_cents);
        if (typeof (q as any).fees_cents === "number" && (q as any).fees_cents > 0) setFeesCents((q as any).fees_cents);
        if (typeof (q as any).exchange_rate === "number" && (q as any).exchange_rate > 0) setExchangeRate((q as any).exchange_rate);
        if (typeof (q as any).exchange_rate_date === "string" && (q as any).exchange_rate_date) setExchangeRateDate((q as any).exchange_rate_date);
        if (typeof q.notes === "string" && q.notes.trim()) {
          setNotes((prev) => (prev ? (prev.includes(q.notes!.trim()) ? prev : `${prev}\n${q.notes!.trim()}`) : q.notes!.trim()));
        }
        const derivedQuoteTrip = deriveTripDatesAndCities({
          travelStart: q.travel_start,
          travelEnd: q.travel_end,
          origin: q.origin,
          destination: q.destination,
          flights: q.flights as any,
          hotels: q.hotels as any,
        });
        const detectedDest = derivedQuoteTrip.destination || undefined;

        const derivedQuoteIncExc = deriveCanonicalInclusionsAndExclusions({
          inclusions: q.inclusions || [],
          exclusions: q.exclusions || [],
          flights: (q.flights as any) || [],
          hotels: (q.hotels as any) || [],
          transfers: (q.transfers as any) || [],
          tours: (q.tours as any) || [],
          tickets: ((q as any).tickets as any) || [],
          insurances: ((q as any).insurances as any) || [],
          carRentals: ((q as any).car_rentals as any) || [],
          busSegments: ((q as any).bus_segments as any) || [],
          cruises: ((q as any).cruises as any) || [],
          localHotelFees: (q as any).local_hotel_fees,
          airPolicies: (q as any).air_policies,
        });
        const updatedCount = applyExtractedTravelData({
          destination: detectedDest,
          origin: derivedQuoteTrip.origin || undefined,
          departureDate: derivedQuoteTrip.departureDate,
          returnDate: derivedQuoteTrip.returnDate,
          clientName: q.client_name,
          clientPhone: q.client_phone,
          clientEmail: q.client_email,
          clientDocument: q.client_document,
          operatorName: q.operator_name,
          hotelName: q.hotels?.[0]?.hotel_name,
          mealPlan: q.hotels?.[0]?.meal_plan,
          roomCategory: q.hotels?.[0]?.room_category,
          adultsCount: q.adults_count,
          childrenCount: q.children_count,
          childrenAges: q.children_ages,
          grossPriceCents: q.gross_price_cents,
          operatorNetCents: q.operator_net_cents,
          suggestedCommissionCents: q.suggested_commission_cents,
          maxInstallments: q.max_installments,
          hasDownpayment: q.has_downpayment,
          downpaymentPct: q.downpayment_pct,
          downpaymentFixedCents: q.downpayment_cents,
          firstBoletoDue: q.first_installment_due,
          pixDiscountPct: q.pix_discount_pct,
          cardInstallments: q.card_installments,
          boletoInstallments: q.boleto_installments,
          inclusions: derivedQuoteIncExc.inclusions,
          exclusions: derivedQuoteIncExc.exclusions,
          cancellationRules: q.cancellation_rules,
          hotelsList: q.hotels ?? undefined,
          toursList: q.tours ?? undefined,
          rawItineraryLines: q.raw_itinerary_lines ?? undefined,
          structuredItineraryDays: q.itinerary_days ?? undefined,
        });

        setLastOcrExtraction(q);

        const modeLabel = quoteRes.source === "llm_text" ? "texto rápido" : quoteRes.source === "llm_multimodal" ? "visão IA" : "leitura local";
        if (updatedCount > 0 || (Array.isArray(q.flights) && q.flights.length > 0)) {
          if (Array.isArray(q.flights) && q.flights.length > 0) {
            setStepTab("aereo");
          } else if (q.hotels?.[0]?.hotel_name) {
            setStepTab("opcoes");
          } else {
            setStepTab("destino");
          }
          const highlights = [
            detectedDest ? `Destino: ${detectedDest}` : null,
            Array.isArray(q.flights) && q.flights.length > 0 ? `${q.flights.length} voo(s)` : null,
            q.hotels?.[0]?.hotel_name ? `Hotel: ${q.hotels[0].hotel_name}` : null,
            q.gross_price_cents ? `Total: ${formatMoney(q.gross_price_cents)}` : null,
          ].filter(Boolean);
          toast.success(
            `${selectedFiles.length > 1 ? `${selectedFiles.length} documentos consolidados` : "Cotação extraída"} via ${modeLabel}! (${highlights.join(" · ")})`,
            { id: toastId },
          );
          return;
        }
        toast.info(`Documento(s) lido(s) via ${modeLabel}. Confira os campos da proposta.`, { id: toastId });
        return;
      }

      // 2. Fallback para o motor universal em lote se o específico não tiver retornado campos
      const universalRes = await parseUniversalDocumentOCR({
        data: {
          files: batchFiles.map((bf) => ({
            base64: bf.fileBase64,
            name: bf.fileName,
            mimeType: bf.fileMime as any,
          })),
          nicheHint: "tourism",
        },
      }).catch(() => null);

      if (universalRes && universalRes.confidence !== "low") {
        if (Array.isArray(universalRes.flightSegments) && universalRes.flightSegments.length > 0) {
          setProposalFlights(
            universalRes.flightSegments.map((f: any, i: number) =>
              mapExtractedFlightToDto(f, i, {
                idPrefix: "fl-ocr-u",
                fallbackDate: (i === 0 ? universalRes.dates?.departure : universalRes.dates?.return) || "",
                defaultAirline: "Companhia Aérea",
              }),
            ),
          );
        }
        if (Array.isArray(universalRes.transfers) && universalRes.transfers.length > 0) {
          setProposalTransfers(normalizeTransfersList(universalRes.transfers) as TransferDTO[]);
        }

        const derivedUniversalTrip = deriveTripDatesAndCities({
          travelStart: universalRes.dates?.departure,
          travelEnd: universalRes.dates?.return,
          origin: universalRes.flightSegments?.[0]?.origin,
          destination: universalRes.destinationCity,
          flights: (universalRes.flightSegments || []).map((seg: any) => ({
            origin_iata: seg.origin,
            destination_iata: seg.destination,
            departure_date: seg.departureTime,
          })),
          hotels: universalRes.hotels?.length
            ? universalRes.hotels
            : universalRes.hotel
              ? [universalRes.hotel]
              : [],
        });
        const updatedCount = applyExtractedTravelData({
          destination: derivedUniversalTrip.destination || universalRes.destinationCity,
          origin: derivedUniversalTrip.origin || universalRes.flightSegments?.[0]?.origin,
          departureDate: derivedUniversalTrip.departureDate || universalRes.dates?.departure,
          returnDate: derivedUniversalTrip.returnDate || universalRes.dates?.return,
          clientName: universalRes.clientName,
          clientPhone: universalRes.clientPhone,
          clientEmail: (universalRes as any).clientEmail,
          clientDocument: universalRes.clientDocument,
          operatorName: universalRes.companyName !== "Não identificado" ? universalRes.companyName : undefined,
          hotelName: universalRes.hotel?.name || universalRes.hotels?.[0]?.name,
          hotelsList: Array.isArray(universalRes.hotels)
            ? universalRes.hotels.map((h) => ({
                hotel_name: h.name || "Hotel a definir",
                city: h.city,
                room_category: h.roomType,
                meal_plan: h.mealPlan,
                checkin_date: h.checkIn,
                checkout_date: h.checkOut,
                nights_count: h.nights,
                address: h.address,
              }))
            : undefined,
          grossPriceCents: universalRes.financials?.totalCents || universalRes.financial?.totalAmountCents,
          structuredItineraryDays: universalRes.itinerary_days,
        });

        setLastOcrExtraction({
          operator_name: universalRes.companyName !== "Não identificado" ? universalRes.companyName : undefined,
          destination: universalRes.destinationCity,
          gross_price_cents: universalRes.financials?.totalCents || universalRes.financial?.totalAmountCents,
          hotels: universalRes.hotel?.name ? [{ hotel_name: universalRes.hotel.name }] : [],
          flights: (universalRes.flightSegments || []).map((f: any) => ({
            airline: f.airline,
            flight_number: f.flightNumber,
            origin_iata: f.origin,
            destination_iata: f.destination,
          })),
        } as any);

        if (updatedCount > 0 || (Array.isArray(universalRes.flightSegments) && universalRes.flightSegments.length > 0)) {
          if (Array.isArray(universalRes.flightSegments) && universalRes.flightSegments.length > 0) {
            setStepTab("aereo");
          } else {
            setStepTab("opcoes");
          }
          toast.success("Dados do(s) documento(s) extraídos e preenchidos com sucesso!", { id: toastId });
          return;
        }
      }

      toast.error(
        primaryOcrError
          ? formatUserFacingOcrError(
              primaryOcrError,
              "Não foi possível extrair dados estruturados destes arquivos. Use 'Colar Texto' ou preencha manualmente.",
            )
          : "Não foi possível extrair dados estruturados destes arquivos. Use o botão 'Colar Texto' ou preencha manualmente.",
        { id: toastId },
      );
    } catch (innerErr: any) {
      toast.error(
        formatUserFacingOcrError(innerErr, "Erro no processamento do OCR da operadora."),
        { id: toastId },
      );
    } finally {
      setIsScanningOcr(false);
      e.target.value = "";
    }
  };

  const handleParsePastedOcrText = async () => {
    const raw = ocrPastedText.trim();
    if (!raw) {
      toast.error("Cole o texto do orçamento, GDS ou WhatsApp para extrair os dados.");
      return;
    }

    const toastId = toast.loading("Analisando texto da cotação...");
    try {
      const res = await processOperatorQuoteOcr({
        data: {
          rawText: raw,
          storeId: (lead as any)?.store_id || (lead as any)?.storeId || undefined,
        },
      }).catch(() => null);

      if (res?.data) {
        const q = res.data;
        if (Array.isArray(q.flights) && q.flights.length > 0) {
          setProposalFlights(
            q.flights.map((f: any, i: number) =>
              mapExtractedFlightToDto(f, i, {
                idPrefix: "fl-ocr-txt",
                fallbackDate: i === 0 ? (q.travel_start || "") : (q.travel_end || ""),
                defaultAirline: "Companhia Aérea",
              }),
            ),
          );
        }
        if (Array.isArray(q.transfers) && q.transfers.length > 0) {
          const normalizedTr = normalizeTransfersList(q.transfers) as TransferDTO[];
          const enrichedTr = normalizedTr.map((tr) =>
            !tr.notes && q.transfer_tour_policies
              ? { ...tr, notes: q.transfer_tour_policies }
              : tr,
          );
          setProposalTransfers(enrichedTr);
        }
        if (Array.isArray(q.tours) && q.tours.length > 0) {
          setProposalTours(normalizeToursList(q.tours) as TourOptionDTO[]);
        }
        if (Array.isArray((q as any).tickets) && (q as any).tickets.length > 0) {
          setProposalTickets((q as any).tickets);
        }
        if (Array.isArray((q as any).insurances) && (q as any).insurances.length > 0) {
          setProposalInsurances((q as any).insurances);
        }
        if (Array.isArray((q as any).car_rentals) && (q as any).car_rentals.length > 0) {
          setProposalCarRentals((q as any).car_rentals);
        }
        if (Array.isArray((q as any).bus_segments) && (q as any).bus_segments.length > 0) {
          setProposalBusSegments((q as any).bus_segments);
        }
        if (Array.isArray((q as any).cruises) && (q as any).cruises.length > 0) {
          setProposalCruises((q as any).cruises);
        }
        if (q.currency && typeof q.currency === "string") setCurrency(q.currency.toUpperCase());
        if (typeof q.taxes_cents === "number" && q.taxes_cents > 0) setTaxesCents(q.taxes_cents);
        if (typeof (q as any).fees_cents === "number" && (q as any).fees_cents > 0) setFeesCents((q as any).fees_cents);
        if (typeof (q as any).exchange_rate === "number" && (q as any).exchange_rate > 0) setExchangeRate((q as any).exchange_rate);
        if (typeof (q as any).exchange_rate_date === "string" && (q as any).exchange_rate_date) setExchangeRateDate((q as any).exchange_rate_date);
        if (typeof q.notes === "string" && q.notes.trim()) {
          setNotes((prev) => (prev ? (prev.includes(q.notes!.trim()) ? prev : `${prev}\n${q.notes!.trim()}`) : q.notes!.trim()));
        }
        const derivedPastedTrip = deriveTripDatesAndCities({
          travelStart: q.travel_start,
          travelEnd: q.travel_end,
          origin: q.origin,
          destination: q.destination,
          flights: q.flights as any,
          hotels: q.hotels as any,
        });
        const detectedDest = derivedPastedTrip.destination || undefined;

        const derivedPastedIncExc = deriveCanonicalInclusionsAndExclusions({
          inclusions: q.inclusions || [],
          exclusions: q.exclusions || [],
          flights: (q.flights as any) || [],
          hotels: (q.hotels as any) || [],
          transfers: (q.transfers as any) || [],
          tours: (q.tours as any) || [],
          tickets: ((q as any).tickets as any) || [],
          insurances: ((q as any).insurances as any) || [],
          carRentals: ((q as any).car_rentals as any) || [],
          busSegments: ((q as any).bus_segments as any) || [],
          cruises: ((q as any).cruises as any) || [],
          localHotelFees: (q as any).local_hotel_fees,
          airPolicies: (q as any).air_policies,
        });
        const updated = applyExtractedTravelData({
          destination: detectedDest,
          origin: derivedPastedTrip.origin || undefined,
          departureDate: derivedPastedTrip.departureDate,
          returnDate: derivedPastedTrip.returnDate,
          clientName: q.client_name,
          clientPhone: q.client_phone,
          clientEmail: q.client_email,
          clientDocument: q.client_document,
          operatorName: q.operator_name,
          hotelName: q.hotels?.[0]?.hotel_name,
          mealPlan: q.hotels?.[0]?.meal_plan,
          roomCategory: q.hotels?.[0]?.room_category,
          adultsCount: q.adults_count,
          childrenCount: q.children_count,
          childrenAges: q.children_ages,
          grossPriceCents: q.gross_price_cents,
          operatorNetCents: q.operator_net_cents,
          suggestedCommissionCents: q.suggested_commission_cents,
          maxInstallments: q.max_installments,
          hasDownpayment: q.has_downpayment,
          downpaymentPct: q.downpayment_pct,
          downpaymentFixedCents: q.downpayment_cents,
          firstBoletoDue: q.first_installment_due,
          pixDiscountPct: q.pix_discount_pct,
          cardInstallments: q.card_installments,
          boletoInstallments: q.boleto_installments,
          inclusions: derivedPastedIncExc.inclusions,
          exclusions: derivedPastedIncExc.exclusions,
          cancellationRules: q.cancellation_rules,
          hotelsList: q.hotels ?? undefined,
          toursList: q.tours ?? undefined,
          rawItineraryLines: q.raw_itinerary_lines ?? undefined,
          structuredItineraryDays: q.itinerary_days ?? undefined,
        });

        setLastOcrExtraction(q);

        if (updated > 0 || (Array.isArray(q.flights) && q.flights.length > 0)) {
          if (Array.isArray(q.flights) && q.flights.length > 0) {
            setStepTab("aereo");
          } else if (q.hotels?.[0]?.hotel_name) {
            setStepTab("opcoes");
          }
          setShowOcrTextModal(false);
          setOcrPastedText("");
          toast.success("Texto analisado e dados da proposta preenchidos com sucesso!", { id: toastId });
          return;
        }
      }

      // Fallback regex local se offline ou IA não retornar campos
      const priceMatch = raw.match(/R\$\s*([\d.]+(?:,\d{2})?)/i);
      if (priceMatch?.[1]) {
        const parsedVal = parseFloat(priceMatch[1].replace(/\./g, "").replace(",", "."));
        if (!isNaN(parsedVal) && parsedVal > 0) {
          const perAdultCents = Math.round((parsedVal * 100) / 2);
          setRooms((prev) =>
            prev.map((r, i) => (i === 0 ? { ...r, baseAdultPriceCents: perAdultCents } : r)),
          );
          setBundleOptions((prev) =>
            prev.map((o, i) => (i === 0 ? { ...o, adultPriceCents: perAdultCents } : o)),
          );
        }
      }
      const dateMatches = raw.match(/\b(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/g);
      if (dateMatches && dateMatches.length >= 1) {
        const toIso = (d: string) =>
          d.includes("/") ? d.split("/").reverse().join("-") : d;
        setDepartureDate(toIso(dateMatches[0]));
        if (dateMatches[1]) setReturnDate(toIso(dateMatches[1]));
      }
      const matchedTpl = TRAVEL_PACKAGE_TEMPLATES.find((t) =>
        raw.toLowerCase().includes(t.destinationCity.split(",")[0].toLowerCase()),
      );
      if (matchedTpl) {
        setDestinationQuery(matchedTpl.destinationCity);
      }
      setShowOcrTextModal(false);
      setOcrPastedText("");
      toast.success("Texto analisado e tarifas/datas aplicadas à proposta!", { id: toastId });
    } catch {
      setShowOcrTextModal(false);
      toast.error("Erro ao processar texto colado. Preencha os campos manualmente.", { id: toastId });
    }
  };

  // Busca InfoTravel Ao Vivo
  const handleSearchInfotravelLive = async () => {
    if (!isInfotravelConfigured) {
      toast.error(
        "Chave da API InfoTravel não configurada. Acesse as Integrações para ativar."
      );
      return;
    }
    setIsSearchingInfotravel(true);
    try {
      const packages = await infotravelSearchPackages({
        data: {
          destination: destinationQuery,
          departureDate,
          returnDate,
          adults: rooms.reduce((acc, r) => acc + r.adultsCount, 0),
          childrenAges: rooms.flatMap((r) => r.childrenAges),
          roomOccupancies: rooms.map((r) => ({
            adults: r.adultsCount,
            childrenAges: r.childrenAges,
          })),
          operatorSlug: infotravelOperatorFilter,
        },
      });
      if (!packages || packages.length === 0) {
        toast.info("Nenhuma tarifa ativa retornada pela API InfoTravel.");
        await refetchInfotravelStatus();
        return;
      }
      setBundleOptions(
        packages.slice(0, 4).map((pkg, idx) => ({
          optionLabel: `Opção ${idx + 1} — ${pkg.operatorSlug.toUpperCase()}`,
          hotelName: pkg.hotelName || pkg.packageName,
          airlineDesc: `${pkg.includesFlight ? "Aéreo Incluso" : "Terrestre"} · ${pkg.boardType || "Café da Manhã"}`,
          operatorSlug: pkg.operatorSlug,
          adultPriceCents: Math.round((pkg.priceTotalBrl / 2) * 100),
          isRecommended: idx === 0,
          quoteSessionId: pkg.quoteSessionId,
          offerSnapshotId: pkg.offerSnapshotId,
        }))
      );
      toast.success(`${packages.length} pacotes carregados diretamente da API InfoTravel!`);
    } catch (err: any) {
      toast.error(err?.message || "Erro na comunicação com a API InfoTravel.");
      await refetchInfotravelStatus();
    } finally {
      setIsSearchingInfotravel(false);
    }
  };

  // Mutação para Salvar a Proposta Canônica
  const saveProposalMutation = useMutation({
    mutationFn: async ({ openStudioAfterSave }: { openStudioAfterSave: boolean }) => {
      const mainHotel = bundleOptions[0]?.hotelName || "";
      const roomSummaryLines = calculation.rooms.map(
        (r) =>
          `• ${r.roomLabel} (${r.adultsCount} Adultos${r.childrenCount > 0 ? ` + ${r.childrenCount} Crianças` : ""}): ${formatMoney(r.roomTotalCents)}${
            r.addons.length > 0 ? ` [Inclui: ${r.addons.map((a) => a.label).join(", ")}]` : ""
          }`
      );

      const gatewayText = gatewayResolution
        ? `\nLogística Regional de Aeroporto Gateway: Desembarque em ${gatewayResolution.primaryAirportIata} (${gatewayResolution.primaryAirportName}) + ${gatewayResolution.recommendedTransferType.replace("_", " ")} (${gatewayResolution.primaryDistanceKm} km / ${gatewayResolution.primaryTransferDurationMins} min).`
        : "";

      const optionsComparisonText =
        bundleOptions.length > 1
          ? `\nOpções Comparativas:\n` +
            bundleOptions
              .map(
                (opt) =>
                  `- ${opt.optionLabel}: ${opt.hotelName} (${opt.airlineDesc}) — ${formatMoney(opt.adultPriceCents)}/adulto`
              )
              .join("\n")
          : "";

      const inclusionsText = `\nItens Inclusos:\n${selectedInclusions.map((inc) => ` ${inc}`).join("\n")}`;

      const fullSummary =
        `Proposta de Viagem (${activeCampaign.operatorDisplayName}).\n` +
        `Divisão por Quartos:\n${roomSummaryLines.join("\n")}` +
        inclusionsText +
        gatewayText +
        optionsComparisonText +
        (notes ? `\nObservações: ${notes}` : "");

      // Cria cotação no CRM se houver telefone (vinculando ao lead existente para evitar duplicação no funil)
      const knownLeadId =
        (effectiveLeadId && effectiveLeadId.length === 36 ? effectiveLeadId : undefined) ||
        createdLeadIdRef.current;
      let createdQuoteId: string | undefined = createdQuoteIdRef.current;
      let resolvedEffectiveLeadId: string | undefined = knownLeadId;
      if (!createdQuoteId && clientPhone.trim()) {
        try {
          const qRes = await createAgencyTravelQuote({
            data: {
              lead_id: knownLeadId,
              contact_name: clientName || "Cliente em Atendimento",
              contact_whatsapp: clientPhone,
              contact_email: clientEmail || null,
              destination_city: destinationQuery,
              origin_city: originCity,
              departure_date: departureDate || null,
              return_date: returnDate || null,
              adults_count: calculation.totalAdults,
              children_count: calculation.totalChildren,
              children_ages: calculation.rooms.flatMap((r) => r.childrenAges),
              room_occupancies: calculation.rooms.map((r) => ({
                adults: r.adultsCount,
                childrenAges: r.childrenAges,
              })),
              trip_type: "air_package",
              quote_session_id: bundleOptions[0]?.quoteSessionId || passHubQuoteSessionId || null,
              quote_amount_cents: calculation.grandTotalCents || null,
              agency_notes: [mainHotel, fullSummary].filter(Boolean).join("\n"),
              source: "workspace_unified_proposal",
            },
          });
          createdQuoteId = qRes.id;
          createdQuoteIdRef.current = qRes.id;
          if (!resolvedEffectiveLeadId && qRes.leadId && qRes.leadId.length === 36) {
            resolvedEffectiveLeadId = qRes.leadId;
            createdLeadIdRef.current = qRes.leadId;
          }
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Não foi possível salvar a cotação no CRM.");
          throw error;
        }
      }

      // Aplica template de pacote somente se explicitamente escolhido pelo agente
      const matchedPkgTemplate = selectedPackageTemplateId
        ? TRAVEL_PACKAGE_TEMPLATES.find((t) => t.id === selectedPackageTemplateId)
        : undefined;
      const effectiveTitle =
        customTitle.trim() ||
        (sourcePackageTitle
          ? `${sourcePackageTitle} — ${destinationQuery}`
          : matchedPkgTemplate?.title ||
            `Proposta ${destinationQuery} (${calculation.rooms.length} Quarto${calculation.rooms.length > 1 ? "s" : ""})`);

      const propRes = await createTravelProposal({
        data: {
          quoteId: createdQuoteId,
          status: openStudioAfterSave ? "draft" : undefined,
          title: effectiveTitle,
          destinationCity: destinationQuery,
          travelStartDate: departureDate || undefined,
          travelEndDate: returnDate || undefined,
          adultsCount: calculation.totalAdults,
          childrenCount: calculation.totalChildren,
          childrenAges: calculation.rooms.flatMap((r) => r.childrenAges || []),
          pets: proposalPets.length > 0 ? proposalPets : undefined,
          airfarePerAdultCents: airfarePerAdultCents > 0 ? airfarePerAdultCents : undefined,
          transferPerAdultCents: transferPerAdultCents > 0 ? transferPerAdultCents : undefined,
          clientName: clientName || "Cliente Convidado",
          clientWhatsapp: clientPhone || undefined,
          clientEmail: clientEmail || undefined,
          clientDocument: clientDocument || undefined,
          customerId: selectedCustomerId || undefined,
          leadId: resolvedEffectiveLeadId,
          currency,
          validUntilDays,
          canvasFormat,
          templateTheme,
          templateId: matchedPkgTemplate?.id,
          coverPhotoUrl:
            selectedSourceCatalogItem?.heroImageUrl ||
            lead?.cover_image_url ||
            lead?.cover_image ||
            matchedPkgTemplate?.coverImageUrl ||
            undefined,
          customFields: {
            ...sanitizeLeadCustomFieldsForProposal(selectedSourceCatalogItem?.rawAttributes || {}),
            ...(proposalPets.length > 0 ? { pets: proposalPets, pets_count: proposalPets.length } : {}),
            ...(selectedSourceCatalogItem?.nicheId
              ? { proposal_niche: normalizeProposalNicheId(selectedSourceCatalogItem.nicheId) }
              : {}),
            ...sanitizeLeadCustomFieldsForProposal(lead?.customFields || {}),
            ...(() => {
              const ocrQ: any = lastOcrExtraction || (lead?.customFields as any)?.ocr_extracted_quote;
              if (!ocrQ || typeof ocrQ !== "object") return {};
              const hasPolicies = Boolean(
                ocrQ.hotel_policies ||
                  ocrQ.air_policies ||
                  ocrQ.transfer_tour_policies ||
                  ocrQ.car_rental_policies ||
                  ocrQ.general_policies ||
                  ocrQ.cancellation_rules ||
                  ocrQ.local_hotel_fees ||
                  ocrQ.minor_travel_policy ||
                  ocrQ.booking_emission_deadline ||
                  (Array.isArray(ocrQ.penalty_tiers) && ocrQ.penalty_tiers.length > 0),
              );
              const faqPayload =
                Array.isArray(ocrQ.faq_items) && ocrQ.faq_items.length > 0
                  ? { faq_items: ocrQ.faq_items }
                  : {};
              if (!hasPolicies && Object.keys(faqPayload).length === 0) return {};
              return {
                ...faqPayload,
                ...(hasPolicies
                  ? {
                      policies_config: {
                        ...((lead?.customFields as any)?.policies_config || {}),
                        ...(ocrQ.hotel_policies ? { hotel_policies: ocrQ.hotel_policies } : {}),
                        ...(ocrQ.air_policies ? { air_policies: ocrQ.air_policies } : {}),
                        ...(ocrQ.transfer_tour_policies ? { transfer_tour_policies: ocrQ.transfer_tour_policies } : {}),
                        ...(ocrQ.car_rental_policies ? { car_rental_policies: ocrQ.car_rental_policies } : {}),
                        ...(ocrQ.general_policies ? { general_policies: ocrQ.general_policies } : {}),
                        ...(ocrQ.cancellation_rules ? { cancellation_rules: ocrQ.cancellation_rules } : {}),
                        ...(ocrQ.local_hotel_fees ? { local_hotel_fees: ocrQ.local_hotel_fees } : {}),
                        ...(ocrQ.minor_travel_policy ? { minor_travel_policy: ocrQ.minor_travel_policy } : {}),
                        ...(ocrQ.booking_emission_deadline ? { booking_emission_deadline: ocrQ.booking_emission_deadline } : {}),
                        ...(Array.isArray(ocrQ.penalty_tiers) ? { penalty_tiers: ocrQ.penalty_tiers } : {}),
                        ...(typeof ocrQ.agency_penalty_pct === "number" ? { agency_penalty_pct: ocrQ.agency_penalty_pct } : {}),
                      },
                    }
                  : {}),
              };
            })(),
            ...(gatewayResolution
              ? {
                  gateway_logistics: `Desembarque em ${gatewayResolution.primaryAirportIata} (${gatewayResolution.primaryAirportName}) + ${gatewayResolution.recommendedTransferType.replace("_", " ")} (${gatewayResolution.primaryDistanceKm} km / ${gatewayResolution.primaryTransferDurationMins} min).`,
                }
              : {}),
            show_price_per_person: true,
            show_price_per_room: true,
          },
          sourceListingId: selectedSourceCatalogItem?.id || lead?.sourceListingId || undefined,
          sourceListingOrigin:
            selectedSourceCatalogItem?.origin ||
            (lead?.sourceListingOrigin === "product" || lead?.sourceListingOrigin === "classified"
              ? lead.sourceListingOrigin
              : undefined),
          initialNotes: notes.trim() || undefined,
          flights: proposalFlights.length > 0 ? proposalFlights : (matchedPkgTemplate?.flights || []),
          hotels: normalizeHotelsList(
            (proposalHotels.length > 0
              ? proposalHotels
              : bundleOptions.slice(0, 1).filter((opt) => opt.hotelName.trim()).map((opt, idx) => ({
                  id: opt.offerSnapshotId || `hotel-${idx + 1}`,
                  hotel_name: opt.hotelName,
                }))
            ).map((h: any, idx: number) => {
              const nameKey = String(h.hotel_name || h.name || "").trim().toLowerCase();
              const passHubHotel = passHubHotelsByName[nameKey];
              const sourceHotel: any =
                passHubHotel ||
                (selectedSourceCatalogItem?.hotels as any)?.[idx] ||
                (selectedSourceCatalogItem?.hotels as any)?.[0] ||
                matchedPkgTemplate?.hotels?.[idx] ||
                matchedPkgTemplate?.hotels?.[0];
              const hotelImages = Array.isArray(h.images) && h.images.length > 0
                ? h.images.filter(Boolean)
                : Array.isArray(sourceHotel?.images)
                  ? sourceHotel.images.filter(Boolean)
                  : sourceHotel?.image_url
                    ? [sourceHotel.image_url]
                    : [];
              return {
                ...sourceHotel,
                ...h,
                id: h.id || `hotel-${idx + 1}`,
                hotel_name: h.hotel_name || h.name,
                name: h.hotel_name || h.name,
                stars: h.stars ?? sourceHotel?.stars ?? matchedPkgTemplate?.hotels?.[0]?.stars,
                destination: h.destination || destinationQuery,
                checkin_date: h.checkin_date || h.check_in || sourceHotel?.checkin_date || departureDate,
                checkout_date: h.checkout_date || h.check_out || sourceHotel?.checkout_date || returnDate,
                check_in: h.checkin_date || h.check_in || sourceHotel?.checkin_date || departureDate,
                check_out: h.checkout_date || h.check_out || sourceHotel?.checkout_date || returnDate,
                nights_count:
                  h.nights_count ||
                  sourceHotel?.nights_count ||
                  (departureDate && returnDate
                    ? Math.max(1, Math.ceil((new Date(returnDate).getTime() - new Date(departureDate).getTime()) / 86400000))
                    : undefined),
                room_type: h.room_type || sourceHotel?.room_type || calculation.rooms.map((r) => r.roomLabel).join(" | "),
                board_basis: h.board_basis || sourceHotel?.board_basis || calculation.rooms[0]?.mealPlan || "",
                image_url:
                  h.image_url ||
                  sourceHotel?.image_url ||
                  hotelImages[0] ||
                  matchedPkgTemplate?.hotels?.[0]?.image_url ||
                  matchedPkgTemplate?.coverImageUrl,
                images: hotelImages,
                amenities: h.amenities || sourceHotel?.amenities || matchedPkgTemplate?.hotels?.[0]?.amenities || [],
                price_cents: h.price_cents ?? sourceHotel?.price_cents,
              };
            }),
          ),
          itinerary:
            proposalItinerary.length > 0
              ? proposalItinerary
              : (matchedPkgTemplate?.itinerary || []),
          transfers:
            proposalTransfers.length > 0
              ? normalizeTransfersList(proposalTransfers)
              : ((matchedPkgTemplate?.transfers as any) || []),
          cruises:
            proposalCruises.length > 0
              ? proposalCruises
              : ((matchedPkgTemplate as any)?.cruises || []),
          bus_segments: proposalBusSegments.length > 0 ? proposalBusSegments : [],
          tours:
            proposalTours.length > 0
              ? normalizeToursList(proposalTours)
              : (matchedPkgTemplate?.tours || []),
          tickets: proposalTickets.length > 0 ? proposalTickets : [],
          insurances: proposalInsurances.length > 0 ? proposalInsurances : [],
          car_rentals: proposalCarRentals.length > 0 ? proposalCarRentals : [],
          createWebPage: createWebPageToo,
          webPageConfig: selectedSourceCatalogItem?.webPageConfig || undefined,
          options:
            bundleOptions.length > 1
              ? bundleOptions.map((opt, idx) => {
                  const passHubHotel = passHubHotelsByName[opt.hotelName.trim().toLowerCase()];
                  const optTotalCents =
                    opt.adultPriceCents > 0
                      ? opt.adultPriceCents * Math.max(1, calculation.totalAdults)
                      : effectiveGrandTotalCents;
                  return {
                    id: `opt-${idx + 1}`,
                    name: opt.optionLabel || `Opção ${idx + 1}`,
                    badge: opt.isRecommended ? "Recomendada" : undefined,
                    hotel_name: opt.hotelName || undefined,
                    hotel_stars: passHubHotel?.stars,
                    room_type: passHubHotel?.room_type || calculation.rooms[0]?.roomLabel,
                    meal_plan: passHubHotel?.board_basis || calculation.rooms[0]?.mealPlan,
                    airline: opt.airlineDesc || proposalFlights[0]?.airline_name || proposalFlights[0]?.airline,
                    flights: proposalFlights.length > 0 ? proposalFlights : undefined,
                    hotels: opt.hotelName.trim()
                      ? [{ ...(passHubHotel || {}), hotel_name: opt.hotelName }]
                      : undefined,
                    transfers: proposalTransfers.length > 0 ? normalizeTransfersList(proposalTransfers) : undefined,
                    tours: proposalTours.length > 0 ? normalizeToursList(proposalTours) : undefined,
                    includes: selectedInclusions.length > 0 ? selectedInclusions : undefined,
                    is_recommended: opt.isRecommended,
                    pricing: {
                      currency,
                      base_price_cents: optTotalCents,
                      boarding_tax_cents: 0,
                      other_taxes_cents: 0,
                      discount_cents: 0,
                      total_price_cents: optTotalCents,
                      total_cents: optTotalCents,
                      installments_options: [],
                    },
                  };
                })
              : undefined,
          rooms: calculation.rooms.map((r) => ({
            id: `room-${r.roomNumber}`,
            roomNumber: r.roomNumber,
            roomType: r.roomLabel,
            adults: r.adultsCount,
            children: r.childrenCount,
            childrenAges: r.childrenAges,
            price_cents: r.roomTotalCents,
            price_per_person_cents: Math.round(
              r.roomTotalCents / Math.max(1, r.adultsCount + r.childrenCount),
            ),
            board_basis: r.mealPlan || undefined,
          })),
          pricing: {
            currency,
            base_price_cents:
              taxesCents + feesCents > 0 && effectiveGrandTotalCents > taxesCents + feesCents
                ? effectiveGrandTotalCents - taxesCents - feesCents
                : calculation.grandBaseCents + extraGroundChargedCents,
            boarding_tax_cents: taxesCents > 0 ? taxesCents : calculation.grandAddonsCents,
            other_taxes_cents: feesCents,
            taxes_cents: taxesCents,
            fees_cents: feesCents,
            ...(exchangeRate ? { exchange_rate: exchangeRate } : {}),
            ...(exchangeRateDate ? { exchange_rate_date: exchangeRateDate } : {}),
            ...(Array.isArray((lastOcrExtraction as any)?.payment_options)
              ? { payment_options: (lastOcrExtraction as any).payment_options }
              : {}),
            discount_cents: resolvedInternalPricing.total_discount_cents || 0,
            total_price_cents: effectiveClientTotalCents,
            total_cents: effectiveClientTotalCents,
            custom_fields: {
              internal_pricing: resolvedInternalPricing,
              show_itemized_prices_to_client: dilutedClientItems.show_itemized_prices
                ? "true"
                : "false",
              diluted_client_items_json: dilutedClientItems.show_itemized_prices
                ? JSON.stringify({
                    flights_cents: dilutedClientItems.flights_cents,
                    hotels_cents: dilutedClientItems.hotels_cents,
                    ground_cents: dilutedClientItems.ground_cents,
                    taxes_cents: dilutedClientItems.taxes_cents,
                  })
                : null,
              hide_regulatory_notices: !showRegulatoryNotices,
              regulatory_overrides: regulatoryOverrides,
              regulatory_custom_note: regulatoryCustomNote.trim() || null,
            },
            installments_options: [
              ...(enablePixDiscount
                ? [
                    {
                      installments_count: 1,
                      installment_value_cents: Math.round(
                        effectiveClientTotalCents * (1 - activeCampaign.pixCashDiscountPct / 100),
                      ),
                      method: "pix",
                      has_interest: false,
                    },
                  ]
                : []),
              ...(enableCard
                ? [
                    {
                      installments_count: activeCampaign.maxCardInstallments,
                      installment_value_cents: Math.round(
                        effectiveClientTotalCents / Math.max(1, activeCampaign.maxCardInstallments),
                      ),
                      method: "credit_card",
                      has_interest: false,
                    },
                  ]
                : []),
              ...(enableBoleto
                ? [
                    {
                      installments_count: activeCampaign.maxBoletoInstallments,
                      installment_value_cents: Math.round(
                        effectiveClientTotalCents / Math.max(1, activeCampaign.maxBoletoInstallments),
                      ),
                      method: "boleto",
                      has_interest: false,
                    },
                  ]
                : []),
            ],
            payment_terms:
              isTermsCustomized && sanitizeRichTextToPlain(customPaymentTermsText)
                ? sanitizeRichTextToPlain(customPaymentTermsText)
                : undefined,
          },
          includes: selectedInclusions,
          excludes:
            selectedExclusions.length > 0
              ? selectedExclusions
              : (matchedPkgTemplate?.excludes || []),
        },
      });

      const hydratedProposal: TravelProposalDTO = {
        id: propRes.id,
        quote_id: createdQuoteId || propRes.id,
        public_token: propRes.publicToken,
        agency_name: "",
        title: effectiveTitle,
        client_name: clientName || "Cliente Convidado",
        client_whatsapp: clientPhone || "",
        client_email: clientEmail || null,
        adults_count: calculation.totalAdults,
        children_count: calculation.totalChildren,
        canvas_format: canvasFormat,
        template_theme: templateTheme,
        destination_city: destinationQuery,
        travel_start_date: departureDate || null,
        travel_end_date: returnDate || null,
        flights: proposalFlights.length > 0 ? proposalFlights : (matchedPkgTemplate?.flights || []),
        hotels: normalizeHotelsList(
          proposalHotels.length > 0
            ? proposalHotels
            : bundleOptions.slice(0, 1).filter((opt) => opt.hotelName.trim()).map((opt) => {
                const passHubHotel = passHubHotelsByName[opt.hotelName.trim().toLowerCase()];
                return {
                  ...(passHubHotel || {}),
                  hotel_name: opt.hotelName,
                };
              }),
        ) as HotelDTO[],
        itinerary: (proposalItinerary.length > 0 ? proposalItinerary : (matchedPkgTemplate?.itinerary || [])).map(
          (d: any, idx: number) => {
            const singleImg = d.image_url || d.imageUrl || undefined;
            const dayImgs = Array.isArray(d.images) && d.images.length > 0
              ? d.images.filter(Boolean)
              : singleImg
                ? [singleImg]
                : [];
            return {
              id: d.id || `day-${idx + 1}`,
              day_number: d.day_number ?? d.day ?? idx + 1,
              day: d.day ?? d.day_number ?? idx + 1,
              title: d.title || `Dia ${idx + 1}`,
              description: d.description || "",
              meals: d.meals || "",
              image_url: singleImg || dayImgs[0],
              images: dayImgs,
            };
          }
        ),
        transfers: proposalTransfers.length > 0 ? proposalTransfers : ((matchedPkgTemplate?.transfers || []).map((t: any) => ({
          type: t.type,
          vehicle: t.vehicle || t.vehicle_type,
          date: t.date,
          notes: t.notes || t.description,
        }))),
        tours: proposalTours.length > 0 ? proposalTours : (matchedPkgTemplate?.tours || []),
        rooms: calculation.rooms.map((room) => ({
          roomNumber: room.roomNumber,
          roomType: room.roomLabel,
          adults: room.adultsCount,
          children: room.childrenCount,
          childrenAges: room.childrenAges,
          price_cents: room.roomTotalCents,
          price_per_person_cents: Math.round(
            room.roomTotalCents / Math.max(1, room.adultsCount + room.childrenCount),
          ),
          board_basis: room.mealPlan || undefined,
        })),
        includes: selectedInclusions,
        excludes: selectedExclusions.length > 0 ? selectedExclusions : (matchedPkgTemplate?.excludes || []),
        pricing: {
          currency,
          base_price_cents: calculation.grandBaseCents + extraGroundChargedCents,
          boarding_tax_cents: calculation.grandAddonsCents,
          other_taxes_cents: 0,
          discount_cents: resolvedInternalPricing.total_discount_cents || 0,
          total_price_cents: effectiveGrandTotalCents,
          installments_options: [
            ...(enableCard ? [{
              installments_count: cardInstallments,
              installment_value_cents: calculation.campaignSummary.cardMonthlyInstallmentCents,
              method: "credit_card",
              has_interest: false,
            }] : []),
            ...(enableBoleto ? [{
              installments_count: boletoInstallments,
              installment_value_cents: calculation.campaignSummary.boletoMonthlyInstallmentCents,
              method: "boleto",
              has_interest: false,
            }] : []),
            ...(enablePixDiscount ? [{
              installments_count: 1,
              installment_value_cents: Math.round(calculation.grandTotalCents * (1 - pixDiscountPct / 100)),
              method: "pix",
              has_interest: false,
            }] : []),
          ],
        },
        status: "draft",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      return {
        proposal: hydratedProposal,
        quoteId: createdQuoteId,
        openStudioAfterSave,
        matchedLeadsCount: propRes.matchedLeadsCount || 0,
        matchedLeads: propRes.matchedLeads || [],
      };
    },
    onSuccess: (res) => {
      toast.success("Proposta criada com sucesso!");
      void notifyOnboardingProgressUpdated();
      setCreatedMatchedLeads(res.matchedLeads || []);
      if ((res.matchedLeadsCount || 0) > 0) {
        toast.info(
          `Radar detectou ${res.matchedLeadsCount} outro(s) lead(s) compatível(is) com esta oferta!`,
          {
            duration: 9000,
            action: {
              label: "Ver no Radar",
              onClick: () => navigate({ to: "/workspace/turismo/oportunidades" }),
            },
          }
        );
      }
      queryClient.invalidateQueries({ queryKey: ["agency-proposals"] });
      queryClient.invalidateQueries({ queryKey: ["unified-radar-opportunities"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-crm-leads"] });
      queryClient.invalidateQueries({ queryKey: ["tourism-cockpit-leads"] });
      queryClient.invalidateQueries({ queryKey: ["crm-leads"] });
      queryClient.invalidateQueries({ queryKey: ["lead-dossier"] });
      queryClient.invalidateQueries({ queryKey: ["customer-360-profile"] });
      queryClient.invalidateQueries({ queryKey: ["agency-quotes"] });

      if (onCreated) {
        onCreated({
          proposalId: res.proposal?.id,
          quoteId: res.quoteId,
          proposal: res.proposal as any,
        });
      }

      if (res.openStudioAfterSave && res.proposal?.id) {
        navigate({
          to: "/workspace/turismo/propostas/$id",
          params: { id: res.proposal.id },
        });
      } else {
        // Abre o modal de compartilhamento WhatsApp
        setCreatedProposalForWhatsapp(res.proposal as any);
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar proposta.");
    },
  });

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-full max-w-full sm:max-w-2xl md:max-w-3xl lg:max-w-5xl xl:max-w-6xl 2xl:max-w-7xl p-0 flex flex-col h-full bg-background border-l border-border/60">
          {/* Cabeçalho com folga lateral pr-16 para jamais colidir com o botão Fechar (X) */}
          <SheetHeader className="p-4 sm:p-6 pr-16 sm:pr-16 border-b border-border/40 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                  <FileText className="size-4" />
                </span>
                <div className="min-w-0">
                  <SheetTitle className="text-base sm:text-lg font-bold text-foreground">
                    Nova Proposta
                  </SheetTitle>
                  <SheetDescription className="sr-only">
                    Elaboração e envio de proposta comercial
                  </SheetDescription>
                </div>
              </div>

              {/* Gatilho OCR & Catálogo Rápido */}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCatalogModal(true)}
                  className="h-11 min-h-11 px-3 text-xs gap-2 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  title="Puxar pacote ou roteiro pré-configurado do catálogo"
                >
                  <Package className="size-4 text-primary shrink-0" />
                  <span className="sr-only sm:not-sr-only">Puxar do Catálogo</span>
                </Button>
                <input
                  type="file"
                  multiple
                  ref={ocrFileInputRef}
                  onChange={handleOcrFileUpload}
                  accept="application/pdf,image/*"
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => ocrFileInputRef.current?.click()}
                  disabled={isScanningOcr}
                  className="h-11 min-h-11 px-3 text-xs gap-2 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  title="Importar um ou mais documentos da cotação (PDFs ou imagens)"
                >
                  {isScanningOcr ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-primary shrink-0" />
                  ) : (
                    <Upload className="size-4 text-primary shrink-0" />
                  )}
                  <span className="sr-only sm:not-sr-only">Importar Documentos</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowOcrTextModal((prev) => !prev)}
                  className="h-11 min-h-11 px-3 text-xs gap-2 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  title="Colar texto bruto de orçamento WhatsApp, GDS ou Operadora"
                >
                  <FileText className="size-4 text-primary shrink-0" />
                  <span className="sr-only sm:not-sr-only">Colar Texto</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handlePublishProposalToCatalogAndRadar}
                  disabled={isPublishingOcrToRadar || !destinationQuery.trim()}
                  className="h-11 min-h-11 px-3 text-xs gap-2 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  title="Autopublicar no Catálogo de Viagens e cruzar com Radar de Oportunidades"
                >
                  {isPublishingOcrToRadar ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-primary shrink-0" />
                  ) : (
                    <CheckCircle2 className="size-4 text-primary shrink-0" />
                  )}
                  <span className="sr-only sm:not-sr-only">Publicar no Radar</span>
                </Button>
              </div>
            </div>

            {showOcrTextModal && (
              <div className="mt-3 p-3 rounded-lg bg-muted/40 border border-border/60 space-y-2">
                <Label className="text-xs font-bold text-foreground">
                  Colar Texto de Orçamento (WhatsApp, GDS Amadeus/Sabre ou Operadora)
                </Label>
                <Textarea
                  value={ocrPastedText}
                  onChange={(e) => setOcrPastedText(e.target.value)}
                  placeholder="Cole aqui o texto copiado do WhatsApp ou portal da operadora (ex: destino, datas, valores em R$, voos)..."
                  className="h-20 text-xs rounded-lg resize-none bg-background"
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowOcrTextModal(false)}
                    className="h-11 text-xs"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleParsePastedOcrText}
                    className="h-11 text-xs font-bold"
                  >
                    Extrair Dados do Texto
                  </Button>
                </div>
              </div>
            )}

            {/* Seletor de Modo: Modo Rápido (Tudo em 1 Tela) vs Passo a Passo */}
            <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-2 border-t border-border/30">
              <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-muted/60 border border-border/40 max-w-full">
                <button
                  type="button"
                  onClick={() => setBuilderViewMode("quick_canvas")}
                  className={`h-11 min-h-11 px-3 rounded-md text-xs font-semibold transition-colors flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    builderViewMode === "quick_canvas"
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Zap className="size-3 text-primary" />
                  <span>Modo Rápido (Tudo em 1 Tela)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderViewMode("wizard")}
                  className={`h-11 min-h-11 px-3 rounded-md text-xs font-semibold transition-colors flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    builderViewMode === "wizard"
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Layers className="size-3 text-primary" />
                  <span>Passo a Passo ({visibleWizardTabs.length} Etapas)</span>
                </button>
              </div>
            </div>

            {/* Navegação Rápida (Pills de Salto no Modo Rápido ou Abas no Modo Wizard) */}
            {builderViewMode === "quick_canvas" ? (
              <HorizontalScrollStrip
                className="mt-2 border-b border-border/30 pb-2"
                contentClassName="gap-2"
                ariaLabel="Seções da proposta"
              >
                <button
                  type="button"
                  onClick={() => scrollToSection("sec-destino")}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium bg-muted/40 hover:bg-muted text-foreground border border-border/40 hover:border-border transition-colors shrink-0 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MapPin className="size-3 text-primary" />
                  <span>1. Destino & Pax</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection("sec-aereo")}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium bg-muted/40 hover:bg-muted text-foreground border border-border/40 hover:border-border transition-colors shrink-0 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plane className="size-3 text-primary" />
                  <span>2. Voos ({proposalFlights.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection("sec-quartos")}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium bg-muted/40 hover:bg-muted text-foreground border border-border/40 hover:border-border transition-colors shrink-0 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Building2 className="size-3 text-primary" />
                  <span>3. Hospedagem & Quartos ({rooms.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection("sec-opcoes")}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium bg-muted/40 hover:bg-muted text-foreground border border-border/40 hover:border-border transition-colors shrink-0 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Tag className="size-3 text-primary" />
                  <span>4. Inclusões & Serviços</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection("sec-rodoviario")}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium bg-muted/40 hover:bg-muted text-foreground border border-border/40 hover:border-border transition-colors shrink-0 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Bus className="size-3 text-primary" />
                  <span>5. Rodoviário & Roteiro ({proposalItinerary.length}d)</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection("sec-pagamento")}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium bg-muted/40 hover:bg-muted text-foreground border border-border/40 hover:border-border transition-colors shrink-0 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CreditCard className="size-3 text-primary" />
                  <span>6. Condições & Template</span>
                </button>
              </HorizontalScrollStrip>
            ) : (
              <HorizontalScrollStrip
                className="mt-2 border-b border-border/30 pb-2"
                contentClassName="gap-1"
                ariaLabel="Etapas da proposta"
              >
                {visibleWizardTabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = stepTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStepTab(tab.id)}
                      className={`h-11 min-h-11 px-4 text-xs font-semibold rounded-lg transition-colors shrink-0 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active
                          ? "bg-primary text-primary-foreground font-bold shadow-xs"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
                      }`}
                    >
                      <Icon className="size-3.5 shrink-0" />
                      <span>{tab.label}{tab.count > 0 ? ` (${tab.count})` : ""}</span>
                    </button>
                  );
                })}
              </HorizontalScrollStrip>
            )}
          </SheetHeader>

          {/* Conteúdo com Rolagem */}
          {/* Corpo com Grid Adaptativo (Formulário + Dock de Resumo em telas grandes) */}
          <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 xl:grid-cols-12">
            {/* Coluna Principal: Formulário de Cotação */}
            <div className="xl:col-span-8 min-w-0 min-h-0 h-full overflow-y-auto scrollbar-waesy p-4 sm:p-6 space-y-6">
            {/* Banner Informativo de Documento Importado */}
            {lastOcrExtraction && (
              <div className="p-4 rounded-xl bg-primary/10 border border-primary/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="size-8 rounded-lg bg-primary/15 flex items-center justify-center text-primary shrink-0 mt-1 sm:mt-0">
                    <Zap className="size-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-foreground">
                        Dados Importados {lastOcrExtraction.operator_name ? `(${lastOcrExtraction.operator_name})` : ""}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground mt-1">
                      {lastOcrExtraction.destination && <span>Destino: <strong className="text-foreground">{lastOcrExtraction.destination}</strong></span>}
                      {proposalFlights.length > 0 && <span>Malha: <strong className="text-foreground">{proposalFlights.length} voo(s)</strong></span>}
                      {proposalHotels.length > 0 && <span>Hospedagens: <strong className="text-foreground">{proposalHotels.length}</strong></span>}
                      {proposalTransfers.length > 0 && <span>Traslados: <strong className="text-foreground">{proposalTransfers.length}</strong></span>}
                      {proposalTours.length > 0 && <span>Passeios: <strong className="text-foreground">{proposalTours.length}</strong></span>}
                      {lastOcrExtraction.gross_price_cents ? <span>Total: <strong className="text-success font-mono font-bold">{formatMoney(lastOcrExtraction.gross_price_cents)}</strong></span> : null}
                      {lastOcrExtraction.max_installments ? <span>Parcelamento: <strong className="text-foreground">Até {lastOcrExtraction.max_installments}x</strong></span> : null}
                    </div>
                    {Array.isArray(lastOcrExtraction.review_flags) && lastOcrExtraction.review_flags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {lastOcrExtraction.review_flags.map((flag, fIdx) => (
                          <Badge key={fIdx} variant="outline" className="text-xs border-warning text-warning-strong bg-warning/10">
                            {flag}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  {proposalFlights.length > 0 && (
                    <Button size="sm" variant="outline" className="min-h-11 h-11 text-2xs font-semibold" onClick={() => setStepTab("aereo")}>
                      <Plane className="size-3 mr-1" />
                      Revisar Voos
                    </Button>
                  )}
                  <Button size="sm" variant="outline" className="min-h-11 h-11 text-2xs font-semibold" onClick={() => setStepTab("quartos")}>
                    <Building2 className="size-3 mr-1" />
                    Quartos
                  </Button>
                  <Button size="sm" variant="ghost" className="size-11 p-0 text-muted-foreground hover:text-foreground" onClick={() => setLastOcrExtraction(null)}>
                    <X className="size-3.5" />
                  </Button>
                </div>
              </div>
            )}

            {/* ETAPA 1: DESTINO & DATAS */}
            {(builderViewMode === "quick_canvas" || stepTab === "destino") && (
              <div id="sec-destino" className="space-y-4">
                {builderViewMode === "quick_canvas" && (
                  <div className="flex items-center justify-between pb-2 border-b border-border/40">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <MapPin className="size-4 text-primary" />
                      <span>1. Destino, Passageiro & Datas</span>
                    </h3>
                    <Badge variant="outline" className="text-2xs font-mono">
                      Etapa 1
                    </Badge>
                  </div>
                )}

                {/* Seletor explícito de serviços da proposta */}
                <div className="p-3 rounded-xl bg-muted/30 border border-border/50 space-y-2">
                  <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                    Serviços ativos nesta proposta
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: "aereo" as WorkspaceStepTab, label: "Aéreo", count: proposalFlights.length },
                      { id: "quartos" as WorkspaceStepTab, label: "Hospedagem", count: proposalHotels.length },
                      { id: "traslados" as WorkspaceStepTab, label: "Traslados", count: proposalTransfers.length },
                      { id: "passeios" as WorkspaceStepTab, label: "Passeios", count: proposalTours.length },
                      { id: "ingressos" as WorkspaceStepTab, label: "Ingressos", count: proposalTickets.length },
                      { id: "seguros" as WorkspaceStepTab, label: "Seguros", count: proposalInsurances.length },
                      { id: "rodoviario" as WorkspaceStepTab, label: "Rodoviário", count: proposalBusSegments.length },
                      { id: "cruzeiros" as WorkspaceStepTab, label: "Cruzeiros", count: proposalCruises.length },
                      { id: "carros" as WorkspaceStepTab, label: "Carros", count: proposalCarRentals.length },
                      { id: "roteiro" as WorkspaceStepTab, label: "Roteiro", count: proposalItinerary.length },
                    ].map((svc) => {
                      const isOn = svc.count > 0 || enabledServiceTabs.includes(svc.id);
                      return (
                        <button
                          key={svc.id}
                          type="button"
                          onClick={() =>
                            setEnabledServiceTabs((prev) =>
                              prev.includes(svc.id) ? prev.filter((x) => x !== svc.id) : [...prev, svc.id],
                            )
                          }
                          className={`h-11 min-h-11 px-3 rounded-lg text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            isOn
                              ? "bg-primary/10 border-primary/40 text-primary"
                              : "bg-background border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {svc.label}{svc.count > 0 ? ` (${svc.count})` : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {/* Vínculo Inteligente com CRM + Criação Inline de Cliente */}
                <div className="p-3 rounded-lg bg-muted/30 border border-border/60 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-bold text-foreground flex items-center gap-2">
                      <Users className="size-3.5 text-primary" />
                      <span>Passageiro / Cliente CRM</span>
                    </Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleQuickCreateCustomer}
                      disabled={isCreatingInlineCustomer}
                      className="h-11 px-3 text-xs font-semibold gap-1"
                    >
                      {isCreatingInlineCustomer ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Plus className="size-3" />
                      )}
                      <span>Salvar Cliente no CRM</span>
                    </Button>
                  </div>

                  <CustomerSearchCombobox
                    value={selectedCustomerId || ""}
                    selectedLabel={clientName || undefined}
                    placeholder="Buscar cliente existente do CRM ou preencher abaixo..."
                    searchPlaceholder="Digite nome, telefone ou CPF..."
                    onSelectCustomer={(found) => {
                      setSelectedCustomerId(found?.id || null);
                      if (found) {
                        setClientName(found.full_name || found.name || "");
                        setClientPhone(found.phone || found.whatsapp || "");
                        setClientEmail(found.email || "");
                        setClientDocument(found.document_number || found.cpf || found.document || "");
                      }
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-foreground">Nome do Passageiro Principal / Lead</Label>
                    <Input
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="Ex: João da Silva"
                      className="h-11 min-h-11 rounded-lg text-xs"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-foreground">WhatsApp com DDD</Label>
                    <Input
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="Ex: 49999998888"
                      className="h-11 min-h-11 rounded-lg text-xs"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-foreground">E-mail do Cliente</Label>
                    <Input
                      type="email"
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="cliente@email.com"
                      className="h-11 min-h-11 rounded-lg text-xs"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-foreground">CPF / Documento (Opcional)</Label>
                    <Input
                      value={clientDocument}
                      onChange={(e) => setClientDocument(e.target.value)}
                      placeholder="000.000.000-00"
                      className="h-11 min-h-11 rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-medium text-foreground">Título Personalizado da Proposta</Label>
                  <Input
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder={`Ex: Proposta ${destinationQuery ? destinationQuery : "Personalizada"}`}
                    className="h-11 min-h-11 rounded-lg text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-foreground">Origem do Voo</Label>
                    <Input
                      value={originCity}
                      onChange={(e) => setOriginCity(e.target.value)}
                      placeholder="Ex: Chapecó (XAP) ou Florianópolis (FLN)"
                      className="h-11 min-h-11 rounded-lg text-xs"
                    />
                  </div>

                  <div ref={destPickerContainerRef} className="space-y-2 relative">
                    <Label
                      htmlFor={`${workspaceFieldId}-destination`}
                      className="text-xs font-medium text-foreground flex items-center justify-between gap-2"
                    >
                      <span>Cidade / Destino</span>
                      {lastOcrExtraction?.confidence_by_field &&
                        lastOcrExtraction.confidence_by_field.destination < 0.6 && (
                          <Badge variant="outline" className="text-2xs bg-warning/10 text-warning-strong border-warning/30">
                            Revisar
                          </Badge>
                        )}
                    </Label>
                    <Input
                      id={`${workspaceFieldId}-destination`}
                      value={destinationQuery}
                      onFocus={() => setDestSuggestionsOpen(true)}
                      onChange={(e) => {
                        setDestinationQuery(e.target.value);
                        setDestSuggestionsOpen(true);
                      }}
                      placeholder="Ex: Buenos Aires, Maceió, Paris, Cancún..."
                      className="h-11 min-h-11 rounded-lg text-xs font-semibold"
                    />
                    {destSuggestionsOpen && displayDestSuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full z-40 mt-1 rounded-lg border border-border bg-popover text-popover-foreground shadow-md max-h-60 overflow-y-auto p-1 space-y-1">
                        {displayDestSuggestions.map((hit) => (
                          <button
                            key={hit.id}
                            type="button"
                            onClick={() => {
                              setDestinationQuery(hit.city || hit.label);
                              setDestSuggestionsOpen(false);
                            }}
                            className="w-full min-h-11 px-3 py-2 rounded-md text-left hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="text-xs font-medium text-foreground truncate">{hit.label}</span>
                            {hit.iata && (
                              <Badge variant="outline" className="text-2xs font-mono shrink-0">
                                {hit.iata}
                              </Badge>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-foreground flex items-center justify-between gap-2">
                      <span>Data de Embarque (Ida)</span>
                      {lastOcrExtraction?.confidence_by_field &&
                        lastOcrExtraction.confidence_by_field.dates < 0.6 && (
                          <Badge variant="outline" className="text-2xs bg-warning/10 text-warning-strong border-warning/30">
                            Revisar
                          </Badge>
                        )}
                    </Label>
                    <Input
                      type="date"
                      value={departureDate}
                      onChange={(e) => setDepartureDate(e.target.value)}
                      className="h-11 min-h-11 rounded-lg text-xs"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-foreground flex items-center justify-between gap-2">
                      <span>Data de Retorno (Volta)</span>
                      {lastOcrExtraction?.confidence_by_field &&
                        lastOcrExtraction.confidence_by_field.dates < 0.6 && (
                          <Badge variant="outline" className="text-2xs bg-warning/10 text-warning-strong border-warning/30">
                            Revisar
                          </Badge>
                        )}
                    </Label>
                    <Input
                      type="date"
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      className="h-11 min-h-11 rounded-lg text-xs"
                    />
                  </div>
                </div>

                {gatewayResolution && (
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/60 text-xs space-y-1">
                    <div className="flex items-center gap-2 font-medium text-foreground">
                      <Plane className="size-3.5 text-primary" />
                      <span>Aeroporto de Desembarque Recomendado:</span>
                      <Badge variant="outline" className="font-mono text-xs">
                        {gatewayResolution.primaryAirportIata} — {gatewayResolution.primaryAirportName}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      Conexão terrestre recomendada: {gatewayResolution.recommendedTransferType.replace("_", " ")} ({gatewayResolution.primaryDistanceKm} km / ~{gatewayResolution.primaryTransferDurationMins} min).
                    </p>
                  </div>
                )}

                {/* Buscador Multi-API Ao Vivo */}
                <div className="space-y-3 pt-3 border-t border-border/50">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Search className="size-4 text-primary" />
                      <span className="text-xs font-bold text-foreground">
                        Cotador Ao Vivo (Voos, Hotéis, Pacotes & Passeios)
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsPassHubQuoterExpanded((prev) => !prev)}
                      className="h-11 sm:h-9 px-3 text-xs font-semibold rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {isPassHubQuoterExpanded ? "Ocultar Buscador" : "Abrir Buscador"}
                    </Button>
                  </div>

                  {isPassHubQuoterExpanded && (
                    <PassHubLiveQuoterPanel
                      compact
                      initialOriginIata={
                        proposalFlights[0]?.origin_iata ||
                        originCity.match(/\(([A-Z]{3})\)/)?.[1] ||
                        (/^[A-Za-z]{3}$/.test(originCity.trim()) ? originCity.trim().toUpperCase() : "")
                      }
                      initialDestinationIata={
                        proposalFlights[0]?.destination_iata ||
                        destinationQuery.match(/\(([A-Z]{3})\)/)?.[1] ||
                        gatewayResolution?.primaryAirportIata ||
                        ""
                      }
                      initialDestinationCity={destinationQuery}
                      initialDepartureDate={departureDate}
                      initialReturnDate={returnDate}
                      initialRooms={rooms.map((r) => ({
                        adults: r.adultsCount,
                        childrenAges: r.childrenAges || [],
                      }))}
                      onAddFlight={(flight, meta) => {
                        setProposalFlights((prev) => [...prev, flight]);
                        if (meta.quoteSessionId) setPassHubQuoteSessionId(meta.quoteSessionId);
                        const perAdultDelta = meta.priceCents > 0
                          ? Math.round(meta.priceCents / Math.max(1, calculation.totalAdults))
                          : 0;
                        setBundleOptions((prev) =>
                          prev.map((opt, idx) =>
                            idx === 0
                              ? {
                                  ...opt,
                                  airlineDesc: opt.airlineDesc || flight.airline_name || flight.airline || "",
                                  operatorSlug: opt.operatorSlug || meta.providerCode,
                                  quoteSessionId: meta.quoteSessionId || opt.quoteSessionId,
                                  adultPriceCents: opt.adultPriceCents === 0 && perAdultDelta > 0 ? perAdultDelta : opt.adultPriceCents,
                                }
                              : opt,
                          ),
                        );
                        if (perAdultDelta > 0) {
                          setRooms((prev) =>
                            prev.map((r, idx) =>
                              idx === 0 && r.baseAdultPriceCents === 0
                                ? { ...r, baseAdultPriceCents: perAdultDelta }
                                : r,
                            ),
                          );
                        }
                        if (flight.origin_iata && !originCity.trim()) setOriginCity(flight.origin_iata);
                        if (flight.destination_iata && !destinationQuery.trim()) setDestinationQuery(flight.destination_iata);
                        toast.success(`Voo ${flight.airline_name || flight.airline} (${flight.origin_iata} → ${flight.destination_iata}) adicionado!`);
                      }}
                      onAddHotel={(hotel, meta) => {
                        const hotelKey = (hotel.hotel_name || "").trim().toLowerCase();
                        if (hotelKey) {
                          setPassHubHotelsByName((prev) => ({ ...prev, [hotelKey]: hotel }));
                        }
                        if (meta.quoteSessionId) setPassHubQuoteSessionId(meta.quoteSessionId);
                        if (hotel.destination && !destinationQuery.trim()) setDestinationQuery(hotel.destination);
                        if (hotel.checkin_date && !departureDate) setDepartureDate(hotel.checkin_date);
                        if (hotel.checkout_date && !returnDate) setReturnDate(hotel.checkout_date);
                        const perAdultDelta = meta.priceCents > 0
                          ? Math.round(meta.priceCents / Math.max(1, calculation.totalAdults))
                          : 0;
                        setProposalHotels((prev) =>
                          normalizeHotelsList([
                            ...prev,
                            {
                              ...hotel,
                              id: `hotel-ph-${Date.now()}`,
                              hotel_name: hotel.hotel_name || "Hospedagem",
                              destination: hotel.destination || destinationQuery,
                              checkin_date: hotel.checkin_date || departureDate || undefined,
                              checkout_date: hotel.checkout_date || returnDate || undefined,
                              price_cents: meta.priceCents > 0 ? meta.priceCents : hotel.price_cents,
                            },
                          ]) as HotelDTO[],
                        );
                        setHotelQuery(hotel.hotel_name || "");
                        setBundleOptions((prev) => {
                          const first = prev[0];
                          if (!first || !first.hotelName.trim()) {
                            return prev.map((opt, idx) =>
                              idx === 0
                                ? {
                                    ...opt,
                                    hotelName: hotel.hotel_name || "",
                                    operatorSlug: meta.providerCode,
                                    quoteSessionId: meta.quoteSessionId || opt.quoteSessionId,
                                    adultPriceCents: perAdultDelta > 0 && opt.adultPriceCents === 0 ? perAdultDelta : opt.adultPriceCents,
                                  }
                                : opt,
                            );
                          }
                          return prev.map((opt, idx) =>
                            idx === 0
                              ? {
                                  ...opt,
                                  hotelName: opt.hotelName.includes(hotel.hotel_name || "")
                                    ? opt.hotelName
                                    : `${opt.hotelName} + ${hotel.hotel_name}`,
                                }
                              : opt,
                          );
                        });
                        if (perAdultDelta > 0) {
                          setRooms((prev) =>
                            prev.map((r, idx) =>
                              idx === 0 && r.baseAdultPriceCents === 0
                                ? { ...r, baseAdultPriceCents: perAdultDelta }
                                : r,
                            ),
                          );
                        }
                        toast.success(`Hotel ${hotel.hotel_name} vinculado ao pacote!`);
                      }}
                      onAddTransfer={(transfer, meta) => {
                        setProposalTransfers((prev) => [...prev, transfer]);
                        if (meta.quoteSessionId) setPassHubQuoteSessionId(meta.quoteSessionId);
                        toast.success(`Transfer "${transfer.route_name || transfer.vehicle || "Executivo"}" adicionado!`);
                      }}
                      onAddTour={(tour, meta) => {
                        setProposalTours((prev) => [...prev, tour]);
                        if (meta.quoteSessionId) setPassHubQuoteSessionId(meta.quoteSessionId);
                        if (tour.included && tour.title) {
                          setSelectedInclusions((prev) =>
                            prev.includes(tour.title) ? prev : [...prev, tour.title],
                          );
                        }
                        toast.success(`Passeio "${tour.title}" adicionado à proposta!`);
                      }}
                      onAddCar={(car, meta) => {
                        setProposalCarRentals((prev) => [
                          ...prev,
                          {
                            id: car.id || `car-${Date.now()}`,
                            company: car.rentalCompany || "Locadora",
                            category: car.vehicleCategory || "Econômico",
                            vehicle_model: car.vehicleModelExample || "",
                            pickup_location: car.pickupLocation || "",
                            pickup_date: departureDate || "",
                            dropoff_date: returnDate || "",
                            price_cents: car.totalPriceCents || 0,
                            included: true,
                            notes: `${car.vehicleCategory || ""} · ${car.transmission || ""}`.trim(),
                          },
                        ]);
                        if (meta.quoteSessionId) setPassHubQuoteSessionId(meta.quoteSessionId);
                        toast.success(`Locação "${car.vehicleModelExample || car.vehicleCategory}" adicionada em Carros!`);
                      }}
                      onImportPackage={(pkg, meta) => {
                        if (pkg.destination) setDestinationQuery(pkg.destination);
                        if (!customTitle.trim()) setCustomTitle(pkg.packageName);
                        if (pkg.departureDate) setDepartureDate(pkg.departureDate);
                        if (pkg.returnDate) setReturnDate(pkg.returnDate);
                        if (meta.quoteSessionId) setPassHubQuoteSessionId(meta.quoteSessionId);
                        const perAdultCents = pkg.priceTotalCents > 0
                          ? Math.round(pkg.priceTotalCents / Math.max(1, calculation.totalAdults))
                          : 0;
                        if (pkg.hotelName) {
                          const key = pkg.hotelName.trim().toLowerCase();
                          setPassHubHotelsByName((prev) => ({
                            ...prev,
                            [key]: {
                              hotel_name: pkg.hotelName || "",
                              destination: pkg.destination,
                              checkin_date: pkg.departureDate,
                              checkout_date: pkg.returnDate,
                              nights_count: pkg.nights,
                              board_basis: pkg.boardType || undefined,
                              image_url: pkg.imageUrl || undefined,
                              price_cents: pkg.priceTotalCents,
                            },
                          }));
                        }
                        setBundleOptions((prev) => [
                          {
                            optionLabel: "Opção 1 — Pacote Selecionado",
                            hotelName: pkg.hotelName || prev[0]?.hotelName || "",
                            airlineDesc: pkg.includesFlight ? "Aéreo Incluso no Pacote" : prev[0]?.airlineDesc || "",
                            operatorSlug: pkg.operatorSlug,
                            adultPriceCents: perAdultCents > 0 ? perAdultCents : (prev[0]?.adultPriceCents || 0),
                            isRecommended: true,
                            quoteSessionId: meta.quoteSessionId,
                          },
                          ...prev.slice(1),
                        ]);
                        if (perAdultCents > 0) {
                          setRooms((prev) =>
                            prev.map((r, idx) =>
                              idx === 0 ? { ...r, baseAdultPriceCents: perAdultCents } : r,
                            ),
                          );
                        }
                        if (Array.isArray(pkg.includedItems) && pkg.includedItems.length > 0) {
                          setSelectedInclusions((prev) =>
                            Array.from(new Set([...prev, ...pkg.includedItems])),
                          );
                        }
                        toast.success(`Pacote "${pkg.packageName}" importado para montagem!`);
                      }}
                      onAddComparativeOption={(optionPayload) => {
                        if (optionPayload.quoteSessionId) setPassHubQuoteSessionId(optionPayload.quoteSessionId);
                        if (optionPayload.hotel) {
                          const key = (optionPayload.hotel.hotel_name || "").trim().toLowerCase();
                          if (key) {
                            setPassHubHotelsByName((prev) => ({ ...prev, [key]: optionPayload.hotel! }));
                          }
                        }
                        const perAdultCents = optionPayload.totalPriceCents > 0
                          ? Math.round(optionPayload.totalPriceCents / Math.max(1, calculation.totalAdults))
                          : 0;
                        setBundleOptions((prev) => {
                          if (prev.length === 1 && !prev[0].hotelName.trim() && !prev[0].airlineDesc.trim()) {
                            return [
                              {
                                optionLabel: optionPayload.optionLabel,
                                hotelName: optionPayload.hotelName,
                                airlineDesc: optionPayload.airlineDesc,
                                operatorSlug: optionPayload.operatorSlug,
                                adultPriceCents: perAdultCents,
                                isRecommended: true,
                                quoteSessionId: optionPayload.quoteSessionId,
                              },
                            ];
                          }
                          return [
                            ...prev,
                            {
                              optionLabel: optionPayload.optionLabel,
                              hotelName: optionPayload.hotelName,
                              airlineDesc: optionPayload.airlineDesc,
                              operatorSlug: optionPayload.operatorSlug,
                              adultPriceCents: perAdultCents,
                              isRecommended: false,
                              quoteSessionId: optionPayload.quoteSessionId,
                            },
                          ];
                        });
                        toast.success(`"${optionPayload.optionLabel}" adicionada às opções comparativas!`);
                      }}
                    />
                  )}
                </div>
              </div>
            )}

            {/* ETAPA 2: MALHA AÉREA & VOOS (PASSHUB / INFOTRAVEL) */}
            {(builderViewMode === "quick_canvas" || stepTab === "aereo") && (
              <div id="sec-aereo" className={`space-y-4 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <Plane className="size-4 text-primary" />
                      <span>Malha Aérea & Trechos de Voo ({proposalFlights.length})</span>
                    </h3>
                    <p className="text-2xs text-muted-foreground">
                      Configure os voos de ida, volta e conexões com horários e franquia de bagagem
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddFlight}
                    className="h-11 min-h-11 px-3 text-xs gap-2 font-semibold"
                  >
                    <Plus className="size-3.5" />
                    <span>Adicionar Trecho</span>
                  </Button>
                </div>

                {proposalFlights.length === 0 ? (
                  <div className="p-6 text-center rounded-lg border border-dashed border-border/60 bg-muted/20 space-y-2">
                    <Plane className="size-6 text-muted-foreground mx-auto opacity-50" />
                    <p className="text-xs text-muted-foreground">Nenhum voo adicionado à cotação.</p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleAddFlight}
                      className="h-11 px-4 text-xs font-bold"
                    >
                      Configurar Voo de Ida e Volta
                    </Button>
                  </div>
                ) : (
                  proposalFlights.map((flight, fIdx) => (
                    <div
                      key={flight.id || fIdx}
                      className="p-4 rounded-lg border border-border/60 bg-card space-y-3"
                    >
                      <div className="flex items-center justify-between border-b border-border/30 pb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Direção do trecho ${fIdx + 1}`}
                            value={resolveFlightSegmentDirection(flight, fIdx, proposalFlights)}
                            onChange={(e) => {
                              const nextDir = e.target.value as "ida" | "volta" | "trecho";
                              handleUpdateFlight(fIdx, {
                                leg: nextDir,
                                type: nextDir === "volta" ? "return" : "outbound",
                              });
                            }}
                            className="h-11 sm:h-9 rounded-md bg-muted px-2 text-2xs font-bold uppercase text-foreground border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <option value="ida">Trecho #{fIdx + 1} · Ida</option>
                            <option value="volta">Trecho #{fIdx + 1} · Volta</option>
                            <option value="trecho">Trecho #{fIdx + 1} · Interno</option>
                          </select>
                          <Input
                            placeholder="Companhia (Ex: LATAM, GOL, AZUL)"
                            value={flight.airline || ""}
                            onChange={(e) => handleUpdateFlight(fIdx, { airline: e.target.value })}
                            className="h-9 text-xs font-semibold max-w-44"
                          />
                          <Input
                            placeholder="Nº Voo (Ex: LA 3241)"
                            value={flight.flight_number || ""}
                            onChange={(e) => handleUpdateFlight(fIdx, { flight_number: e.target.value })}
                            className="h-9 text-xs font-mono max-w-28"
                          />
                        </div>

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveFlight(fIdx)}
                          className="size-9 p-0 text-muted-foreground hover:text-destructive min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                          title="Remover trecho"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <Label className="text-2xs text-muted-foreground">Origem (IATA / Cidade)</Label>
                          <Input
                            placeholder="Ex: XAP (Chapecó)"
                            value={flight.origin_iata ? `${flight.origin_iata} - ${flight.origin_city || ""}` : (flight.origin || "")}
                            onChange={(e) => {
                              const val = e.target.value;
                              const parts = val.split("-");
                              handleUpdateFlight(fIdx, {
                                origin_iata: parts[0]?.trim() || val,
                                origin_city: parts[1]?.trim() || "",
                                origin: val,
                              });
                            }}
                            className="h-9 mt-1 text-xs font-mono"
                          />
                        </div>

                        <div>
                          <Label className="text-2xs text-muted-foreground">Destino (IATA / Cidade)</Label>
                          <Input
                            placeholder="Ex: GRU (São Paulo)"
                            value={flight.destination_iata ? `${flight.destination_iata} - ${flight.destination_city || ""}` : (flight.destination || "")}
                            onChange={(e) => {
                              const val = e.target.value;
                              const parts = val.split("-");
                              handleUpdateFlight(fIdx, {
                                destination_iata: parts[0]?.trim() || val,
                                destination_city: parts[1]?.trim() || "",
                                destination: val,
                              });
                            }}
                            className="h-9 mt-1 text-xs font-mono"
                          />
                        </div>

                        <div>
                          <Label className="text-2xs text-muted-foreground">Horário Saída ↔ Chegada</Label>
                          <div className="grid grid-cols-2 gap-1 mt-1">
                            <Input
                              type="time"
                              value={flight.departure_time || ""}
                              onChange={(e) => handleUpdateFlight(fIdx, { departure_time: e.target.value })}
                              className="h-9 text-xs font-mono px-1"
                            />
                            <Input
                              type="time"
                              value={flight.arrival_time || ""}
                              onChange={(e) => handleUpdateFlight(fIdx, { arrival_time: e.target.value })}
                              className="h-9 text-xs font-mono px-1"
                            />
                          </div>
                        </div>

                        <div className="col-span-2">
                          <Label className="text-2xs text-muted-foreground">Data Saída ↔ Chegada</Label>
                          <div className="grid grid-cols-2 gap-1 mt-1">
                            <Input
                              type="date"
                              aria-label="Data de saída do voo"
                              value={(flight.departure_date || "").slice(0, 10)}
                              onChange={(e) => handleUpdateFlight(fIdx, { departure_date: e.target.value })}
                              className="h-9 text-xs font-mono px-1"
                            />
                            <Input
                              type="date"
                              aria-label="Data de chegada do voo"
                              value={(flight.arrival_date || "").slice(0, 10)}
                              min={(flight.departure_date || "").slice(0, 10) || undefined}
                              onChange={(e) => handleUpdateFlight(fIdx, { arrival_date: e.target.value })}
                              className="h-9 text-xs font-mono px-1"
                            />
                          </div>
                          {flight.departure_date && flight.arrival_date && flight.arrival_date < flight.departure_date && (
                            <p className="text-2xs text-destructive mt-1">Chegada antes da saída.</p>
                          )}
                        </div>

                        <div>
                          <Label className="text-2xs text-muted-foreground">Franquia de Bagagem</Label>
                          <select
                            value={typeof flight.baggage_included === "string" && flight.baggage_included ? flight.baggage_included : "Mochila + Mala 10kg"}
                            onChange={(e) => handleUpdateFlight(fIdx, { baggage_included: e.target.value })}
                            className="w-full h-9 mt-1 rounded-lg bg-background border border-border text-xs px-2"
                          >
                            <option value="Apenas Mochila (Item Pessoal)">Apenas Mochila (Item Pessoal)</option>
                            <option value="Mochila + Mala 10kg">Mochila + Mala 10kg</option>
                            <option value="Bagagem Despachada 23kg">Bagagem Despachada 23kg</option>
                            <option value="2x Bagagens Despachadas 23kg">2x Bagagens Despachadas 23kg</option>
                          </select>
                        </div>

                        <div>
                          <Label className="text-2xs text-muted-foreground">Paradas / Conexões</Label>
                          <select
                            aria-label="Paradas e conexões do voo"
                            value={resolveFlightStopsCount(flight)}
                            onChange={(e) => {
                              const nextStops = Math.max(0, Number(e.target.value) || 0);
                              if (nextStops === 0) {
                                handleUpdateFlight(fIdx, {
                                  stops_count: 0,
                                  stops: 0,
                                  connection_airports: [],
                                  connection_details: [],
                                  connection_wait: "",
                                  layover_duration: "",
                                  legs: undefined,
                                });
                              } else {
                                const hasLegs = Array.isArray(flight.legs) && flight.legs.length > 0;
                                const nextLegs = hasLegs
                                  ? buildFlightLegsScaffold(flight, nextStops)
                                  : undefined;
                                handleUpdateFlight(fIdx, {
                                  stops_count: nextStops,
                                  stops: nextStops,
                                  ...(nextLegs ? deriveFlightPatchFromLegs(nextLegs, flight.connection_details) : {}),
                                });
                              }
                            }}
                            className="w-full h-9 mt-1 rounded-lg bg-background border border-border text-xs px-2"
                          >
                            {getFlightStopsOptions(resolveFlightStopsCount(flight)).map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <Label className="text-2xs text-muted-foreground">Aeroportos de Conexão (IATA)</Label>
                          <Input
                            placeholder="Ex: GRU ou VCP, REC"
                            value={Array.isArray(flight.connection_airports) ? flight.connection_airports.join(", ") : ""}
                            onChange={(e) => {
                              const parsed = e.target.value
                                .split(/[,;/\s]+/)
                                .map((c) => c.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
                                .filter((c) => c.length === 3);
                              const nextStops = parsed.length > 0 ? Math.max(parsed.length, resolveFlightStopsCount(flight)) : resolveFlightStopsCount(flight);
                              handleUpdateFlight(fIdx, {
                                connection_airports: parsed,
                                connection_details: syncFlightConnectionDetails(
                                  parsed,
                                  flight.connection_details,
                                  flight.connection_wait || flight.layover_duration,
                                ),
                                stops_count: nextStops,
                                stops: nextStops,
                              });
                            }}
                            className="h-9 mt-1 text-xs font-mono uppercase"
                          />
                        </div>

                        <div>
                          <Label className="text-2xs text-muted-foreground">Tempo de Conexão</Label>
                          <Input
                            placeholder="Ex: 1h 45m"
                            value={flight.connection_wait || flight.layover_duration || ""}
                            onChange={(e) => {
                              const wait = e.target.value;
                              const nextDetails = Array.isArray(flight.connection_details) && flight.connection_details.length > 0
                                ? flight.connection_details.map((d, dIdx) => (dIdx === 0 ? { ...d, layover_duration: wait } : d))
                                : flight.connection_details;
                              handleUpdateFlight(fIdx, {
                                connection_wait: wait,
                                layover_duration: wait,
                                connection_details: nextDetails,
                              });
                            }}
                            className="h-9 mt-1 text-xs"
                          />
                        </div>

                        <div>
                          <Label className="text-2xs text-muted-foreground">Duração Total</Label>
                          <Input
                            placeholder="Ex: 6h 40m"
                            value={flight.total_duration || flight.duration || ""}
                            onChange={(e) =>
                              handleUpdateFlight(fIdx, {
                                total_duration: e.target.value,
                                duration: e.target.value,
                              })
                            }
                            className="h-9 mt-1 text-xs"
                          />
                        </div>
                      </div>

                      {/* Pernas individuais / Conexões detalhadas (legs[]) */}
                      {resolveFlightStopsCount(flight) > 0 && (!Array.isArray(flight.legs) || flight.legs.length === 0) && (
                        <div className="pt-2 border-t border-border/40 flex items-center justify-between gap-2">
                          <span className="text-2xs text-muted-foreground">
                            {resolveFlightStopsCount(flight)} {resolveFlightStopsCount(flight) === 1 ? "parada" : "paradas"} — detalhe cada voo individual se desejar.
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              const scaffold = buildFlightLegsScaffold(flight, resolveFlightStopsCount(flight));
                              handleUpdateFlight(fIdx, deriveFlightPatchFromLegs(scaffold, flight.connection_details));
                            }}
                            className="h-11 sm:h-8 px-3 text-2xs font-semibold gap-1"
                          >
                            <Plus className="size-3" /> Detalhar {resolveFlightStopsCount(flight) + 1} voos
                          </Button>
                        </div>
                      )}
                      {Array.isArray(flight.legs) && flight.legs.length > 0 && (
                        <div className="pt-2 border-t border-border/40 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-2xs font-bold uppercase tracking-wide text-muted-foreground">
                              Pernas do Trecho ({flight.legs.length} voos · {Math.max(0, flight.legs.length - 1)} {flight.legs.length - 1 === 1 ? "parada" : "paradas"})
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                const lastLeg = flight.legs?.[flight.legs.length - 1];
                                const nextLegs = [
                                  ...(flight.legs || []),
                                  {
                                    from_iata: lastLeg?.to_iata || "",
                                    to_iata: "",
                                    departure_date: lastLeg?.arrival_date || lastLeg?.departure_date || "",
                                    departure_time: "",
                                    arrival_time: "",
                                    airline: flight.airline || "",
                                    flight_number: "",
                                  },
                                ];
                                handleUpdateFlight(fIdx, deriveFlightPatchFromLegs(nextLegs, flight.connection_details));
                              }}
                              className="h-11 min-h-11 px-3 text-2xs font-semibold gap-1"
                            >
                              <Plus className="size-3" /> Perna
                            </Button>
                          </div>
                          <div className="space-y-2">
                            {flight.legs.map((lg: any, lIdx: number) => (
                              <div key={lIdx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 p-2 rounded-md bg-muted/40 border border-border/40 text-xs">
                                <Input
                                  value={lg.from_iata || ""}
                                  onChange={(e) => {
                                    const nextLegs = (flight.legs || []).map((item: any, idx: number) =>
                                      idx === lIdx ? { ...item, from_iata: e.target.value.toUpperCase() } : item,
                                    );
                                    handleUpdateFlight(fIdx, { legs: nextLegs });
                                  }}
                                  placeholder="Orig IATA"
                                  className="h-9 text-2xs font-mono uppercase"
                                />
                                <Input
                                  value={lg.to_iata || ""}
                                  onChange={(e) => {
                                    const nextLegs = (flight.legs || []).map((item: any, idx: number) =>
                                      idx === lIdx ? { ...item, to_iata: e.target.value.toUpperCase() } : item,
                                    );
                                    handleUpdateFlight(fIdx, { legs: nextLegs });
                                  }}
                                  placeholder="Dest IATA"
                                  className="h-9 text-2xs font-mono uppercase"
                                />
                                <Input
                                  value={lg.flight_number || ""}
                                  onChange={(e) => {
                                    const nextLegs = (flight.legs || []).map((item: any, idx: number) =>
                                      idx === lIdx ? { ...item, flight_number: e.target.value } : item,
                                    );
                                    handleUpdateFlight(fIdx, { legs: nextLegs });
                                  }}
                                  placeholder="Voo"
                                  className="h-9 text-2xs font-mono"
                                />
                                <Input
                                  type="date"
                                  value={lg.departure_date || ""}
                                  onChange={(e) => {
                                    const nextLegs = (flight.legs || []).map((item: any, idx: number) =>
                                      idx === lIdx ? { ...item, departure_date: e.target.value } : item,
                                    );
                                    handleUpdateFlight(fIdx, { legs: nextLegs });
                                  }}
                                  className="h-9 text-2xs"
                                />
                                <Input
                                  value={lg.departure_time || ""}
                                  onChange={(e) => {
                                    const nextLegs = (flight.legs || []).map((item: any, idx: number) =>
                                      idx === lIdx ? { ...item, departure_time: e.target.value } : item,
                                    );
                                    handleUpdateFlight(fIdx, { legs: nextLegs });
                                  }}
                                  placeholder="Saída HH:MM"
                                  className="h-9 text-2xs font-mono"
                                />
                                <Input
                                  value={lg.arrival_time || ""}
                                  onChange={(e) => {
                                    const nextLegs = (flight.legs || []).map((item: any, idx: number) =>
                                      idx === lIdx ? { ...item, arrival_time: e.target.value } : item,
                                    );
                                    handleUpdateFlight(fIdx, { legs: nextLegs });
                                  }}
                                  placeholder="Chegada HH:MM"
                                  className="h-9 text-2xs font-mono"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ETAPA 3: HOSPEDAGEM, QUARTOS & PETS */}
            {(builderViewMode === "quick_canvas" || stepTab === "quartos") && (
              <div id="sec-quartos" className={`space-y-4 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                {builderViewMode === "quick_canvas" && (
                  <div className="flex items-center justify-between pb-2 border-b border-border/40">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <Building2 className="size-4 text-primary" />
                      <span>3. Hospedagem, Quartos & Pets</span>
                    </h3>
                    <Badge variant="outline" className="text-2xs font-mono">
                      {rooms.length} {rooms.length === 1 ? "Quarto" : "Quartos"}
                    </Badge>
                  </div>
                )}

                {/* Autocomplete de Hotéis */}
                <div className="space-y-2 relative">
                  <Label className="text-xs font-medium text-foreground">Buscar no Banco de Hotéis Parceiros</Label>
                  <Input
                    value={hotelQuery}
                    onChange={(e) => {
                      setHotelQuery(e.target.value);
                      setIsHotelDropdownOpen(true);
                    }}
                    onFocus={() => setIsHotelDropdownOpen(true)}
                    placeholder="Digite o nome do hotel para autocompletar..."
                    className="h-11 min-h-11 rounded-lg text-xs"
                  />

                  {isHotelDropdownOpen && hotelSuggestions.length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-popover border border-border rounded-lg shadow-overlay z-50 max-h-48 overflow-y-auto">
                      {hotelSuggestions.map((h: any) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => {
                            setProposalHotels((prev) =>
                              normalizeHotelsList([
                                ...prev,
                                {
                                  id: `hotel-bank-${h.id || Date.now()}`,
                                  hotel_name: h.name,
                                  destination: h.city || destinationQuery,
                                  stars: h.stars,
                                  checkin_date: departureDate || undefined,
                                  checkout_date: returnDate || undefined,
                                },
                              ]) as HotelDTO[],
                            );
                            setBundleOptions((prev) =>
                              prev.map((opt, i) =>
                                i === 0
                                  ? {
                                      ...opt,
                                      hotelName: opt.hotelName.trim()
                                        ? opt.hotelName.includes(h.name)
                                          ? opt.hotelName
                                          : `${opt.hotelName} + ${h.name}`
                                        : h.name,
                                    }
                                  : opt,
                              ),
                            );
                            setHotelQuery(h.name);
                            setIsHotelDropdownOpen(false);
                            toast.success(`Hotel "${h.name}" selecionado!`);
                          }}
                          className="w-full h-11 min-h-11 px-3 text-xs text-left hover:bg-muted/60 flex items-center justify-between border-b border-border/20 last:border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="font-semibold text-foreground truncate">{h.name}</span>
                          <span className="text-2xs text-muted-foreground">{h.city} · {h.stars}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Hospedagens da Viagem (1 ou mais hotéis dentro do mesmo pacote) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-semibold text-foreground">
                      Hospedagens do Pacote ({proposalHotels.length})
                    </Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setProposalHotels((prev) => [
                          ...prev,
                          {
                            id: `hotel-m-${Date.now()}`,
                            hotel_name: "",
                            destination: destinationQuery || "",
                            checkin_date: departureDate || undefined,
                            checkout_date: returnDate || undefined,
                            board_basis: rooms[0]?.mealPlan || "",
                          },
                        ])
                      }
                      className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="size-3.5" />
                      <span>Adicionar Hotel</span>
                    </Button>
                  </div>

                  {proposalHotels.length > 0 ? (
                    <div className="space-y-2">
                      {proposalHotels.map((hotelItem, hIdx) => (
                        <div
                          key={hotelItem.id || hIdx}
                          className="p-3 rounded-lg border border-border/60 bg-card space-y-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <Input
                              value={hotelItem.hotel_name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setProposalHotels((prev) =>
                                  prev.map((h, idx) =>
                                    idx === hIdx ? { ...h, hotel_name: val } : h,
                                  ),
                                );
                              }}
                              placeholder={`Nome do Hotel / Pousada #${hIdx + 1}`}
                              className="h-11 min-h-11 text-xs flex-1"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setProposalHotels((prev) => prev.filter((_, idx) => idx !== hIdx))
                              }
                              aria-label="Remover hotel"
                              className="h-11 min-h-11 w-11 p-0 text-destructive hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <Input
                              type="date"
                              value={hotelItem.checkin_date || ""}
                              onChange={(e) =>
                                setProposalHotels((prev) =>
                                  prev.map((h, idx) =>
                                    idx === hIdx ? { ...h, checkin_date: e.target.value, check_in: e.target.value } : h,
                                  ),
                                )
                              }
                              aria-label="Check-in"
                              className="h-11 min-h-11 text-xs"
                            />
                            <Input
                              type="date"
                              value={hotelItem.checkout_date || ""}
                              onChange={(e) =>
                                setProposalHotels((prev) =>
                                  prev.map((h, idx) =>
                                    idx === hIdx ? { ...h, checkout_date: e.target.value, check_out: e.target.value } : h,
                                  ),
                                )
                              }
                              aria-label="Check-out"
                              className="h-11 min-h-11 text-xs"
                            />
                            <Input
                              value={hotelItem.board_basis || ""}
                              onChange={(e) =>
                                setProposalHotels((prev) =>
                                  prev.map((h, idx) =>
                                    idx === hIdx ? { ...h, board_basis: e.target.value } : h,
                                  ),
                                )
                              }
                              placeholder="Regime (ex: All Inclusive, Café da Manhã)"
                              className="h-11 min-h-11 text-xs"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <Input
                              value={hotelItem.room_type || ""}
                              onChange={(e) =>
                                setProposalHotels((prev) =>
                                  prev.map((h, idx) =>
                                    idx === hIdx ? { ...h, room_type: e.target.value } : h,
                                  ),
                                )
                              }
                              placeholder="Categoria do quarto (ex: Junior Suite Pool View)"
                              className="h-11 min-h-11 text-xs"
                            />
                            <Input
                              value={hotelItem.address || ""}
                              onChange={(e) =>
                                setProposalHotels((prev) =>
                                  prev.map((h, idx) =>
                                    idx === hIdx ? { ...h, address: e.target.value } : h,
                                  ),
                                )
                              }
                              placeholder="Endereço completo do hotel"
                              className="h-11 min-h-11 text-xs"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Opções Comparativas (somente quando há múltiplos pacotes alternativos) */}
                <div className="space-y-3 pt-2 border-t border-border/20">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-medium text-foreground">
                      Opções Comparativas ({bundleOptions.length})
                    </Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setBundleOptions((prev) => [
                          ...prev,
                          {
                            optionLabel: `Opção ${prev.length + 1}`,
                            hotelName: "",
                            airlineDesc: prev[0]?.airlineDesc || "",
                            operatorSlug: "",
                            adultPriceCents: prev[0]?.adultPriceCents || 0,
                            isRecommended: false,
                          },
                        ])
                      }
                      className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="size-3.5" />
                      <span>Adicionar Opção</span>
                    </Button>
                  </div>
                  {bundleOptions.map((opt, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg border border-border/60 bg-card space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Input
                          value={opt.optionLabel}
                          onChange={(e) =>
                            setBundleOptions((prev) =>
                              prev.map((o, i) => (i === idx ? { ...o, optionLabel: e.target.value } : o))
                            )
                          }
                          placeholder={`Opção ${idx + 1} (ex: Seleção Principal)`}
                          className="h-11 min-h-11 font-semibold text-xs max-w-56"
                        />
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs font-mono">
                            {formatMoney(opt.adultPriceCents)}/adulto
                          </Badge>
                          {bundleOptions.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setBundleOptions((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label="Remover opção"
                              className="h-11 min-h-11 w-11 p-0 text-destructive hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <Input
                        value={opt.hotelName}
                        onChange={(e) =>
                          setBundleOptions((prev) =>
                            prev.map((o, i) => (i === idx ? { ...o, hotelName: e.target.value } : o))
                          )
                        }
                        placeholder="Resumo da opção ou hotel principal"
                        className="h-11 min-h-11 text-xs"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-border/20">
                  <span className="text-xs font-bold text-foreground">
                    Configuração de Quartos ({rooms.length})
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddRoom}
                    className="h-11 min-h-11 px-3 text-xs gap-2 font-medium"
                  >
                    <Plus className="size-3.5" />
                    <span>Adicionar Quarto</span>
                  </Button>
                </div>

                {rooms.map((room) => (
                  <div
                    key={room.roomNumber}
                    className="p-4 rounded-lg border border-border/60 bg-card space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-border/30 pb-2">
                      <div className="flex items-center gap-2">
                        <Building2 className="size-4 text-primary" />
                        <Input
                          value={room.roomLabel}
                          aria-label={`Nome do quarto ${room.roomNumber}`}
                          onChange={(e) =>
                            handleUpdateRoom(room.roomNumber, { roomLabel: e.target.value })
                          }
                          className="h-11 min-h-11 lg:h-9 lg:min-h-9 text-base lg:text-xs font-semibold max-w-50"
                        />
                      </div>

                      {rooms.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveRoom(room.roomNumber)}
                          aria-label={`Remover ${room.roomLabel || `Quarto ${room.roomNumber}`}`}
                          className="size-11 p-0 text-muted-foreground hover:text-destructive"
                          title="Remover quarto"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-xs text-muted-foreground">Adultos</span>
                        <div className="flex items-center gap-2 mt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Diminuir adultos no ${room.roomLabel || `Quarto ${room.roomNumber}`}`}
                            onClick={() =>
                              handleUpdateRoom(room.roomNumber, {
                                adultsCount: Math.max(1, room.adultsCount - 1),
                              })
                            }
                            className="size-11 p-0"
                          >
                            <Minus className="size-3" />
                          </Button>
                          <span className="font-bold text-foreground w-6 text-center">
                            {room.adultsCount}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Aumentar adultos no ${room.roomLabel || `Quarto ${room.roomNumber}`}`}
                            onClick={() =>
                              handleUpdateRoom(room.roomNumber, {
                                adultsCount: room.adultsCount + 1,
                              })
                            }
                            className="size-11 p-0"
                          >
                            <Plus className="size-3" />
                          </Button>
                        </div>
                      </div>

                      <div>
                        <span className="text-xs text-muted-foreground">Crianças (0-17a)</span>
                        <div className="flex items-center gap-2 mt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Diminuir crianças no ${room.roomLabel || `Quarto ${room.roomNumber}`}`}
                            onClick={() => {
                              const newCount = Math.max(0, room.childrenCount - 1);
                              handleUpdateRoom(room.roomNumber, {
                                childrenCount: newCount,
                                childrenAges: room.childrenAges.slice(0, newCount),
                              });
                            }}
                            className="size-11 p-0"
                          >
                            <Minus className="size-3" />
                          </Button>
                          <span className="font-bold text-foreground w-6 text-center">
                            {room.childrenCount}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Aumentar crianças no ${room.roomLabel || `Quarto ${room.roomNumber}`}`}
                            onClick={() => {
                              const newCount = room.childrenCount + 1;
                              handleUpdateRoom(room.roomNumber, {
                                childrenCount: newCount,
                                childrenAges: [...room.childrenAges, 6],
                              });
                            }}
                            className="size-11 p-0"
                          >
                            <Plus className="size-3" />
                          </Button>
                        </div>
                      </div>

                      <div>
                        <Label htmlFor={`${workspaceFieldId}-room-adult-rate-${room.roomNumber}`} className="text-xs text-muted-foreground">Tarifa Adulto (R$)</Label>
                        <CurrencyField
                          id={`${workspaceFieldId}-room-adult-rate-${room.roomNumber}`}
                          entryMode="free"
                          value={room.baseAdultPriceCents}
                          onChange={(val) =>
                            handleUpdateRoom(room.roomNumber, {
                              baseAdultPriceCents: val ?? 0,
                            })
                          }
                          className="h-11 min-h-11 lg:h-9 lg:min-h-9 mt-1 text-base lg:text-xs font-mono"
                        />
                      </div>

                      <div>
                        <Label htmlFor={`${workspaceFieldId}-room-child-rate-${room.roomNumber}`} className="text-xs text-muted-foreground">Tarifa Criança (R$)</Label>
                        <CurrencyField
                          id={`${workspaceFieldId}-room-child-rate-${room.roomNumber}`}
                          entryMode="free"
                          value={room.baseChildPriceCents}
                          onChange={(val) =>
                            handleUpdateRoom(room.roomNumber, {
                              baseChildPriceCents: val ?? 0,
                            })
                          }
                          className="h-11 min-h-11 lg:h-9 lg:min-h-9 mt-1 text-base lg:text-xs font-mono"
                        />
                      </div>
                    </div>

                    {room.childrenAges.length > 0 && (
                      <div className="pt-2 border-t border-border/20 space-y-2">
                        <span className="text-xs font-semibold text-foreground block">
                          Idades das Crianças neste Quarto (0 a 17 anos)
                        </span>
                        <div className="flex flex-wrap gap-3">
                          {room.childrenAges.map((age, childIdx) => {
                            const ageSelectId = `${workspaceFieldId}-room-${room.roomNumber}-child-${childIdx}-age`;
                            return (
                            <div key={childIdx} className="min-w-44 flex-1 space-y-1">
                              <Label htmlFor={ageSelectId} className="text-xs text-muted-foreground">
                                Criança {childIdx + 1}
                              </Label>
                              <Select
                                value={String(age)}
                                onValueChange={(val) => {
                                  const nextAges = [...room.childrenAges];
                                  nextAges[childIdx] = Number(val);
                                  handleUpdateRoom(room.roomNumber, { childrenAges: nextAges });
                                }}
                              >
                                <SelectTrigger id={ageSelectId} className="h-11 min-h-11 lg:h-9 lg:min-h-9 text-base lg:text-xs">
                                  <SelectValue placeholder="Idade" />
                                </SelectTrigger>
                                <SelectContent>
                                  {Array.from({ length: 18 }, (_, i) => (
                                    <SelectItem key={i} value={String(i)}>
                                      {i === 0
                                        ? "Menor de 1 ano (Colo)"
                                        : i === 1
                                          ? "1 ano (Colo)"
                                          : i <= 11
                                            ? `${i} anos (CHD Aéreo + Transfer)`
                                            : `${i} anos (Tarifa Adulto)`}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Adicionais deste Quarto (100% livres e editáveis pelo agente) */}
                    <div className="pt-3 border-t border-border/20 space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-foreground">
                          Adicionais deste Quarto
                        </Label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            const newAddon = {
                              code: `addon-${Date.now()}`,
                              label: "",
                              priceCents: 0,
                            };
                            handleUpdateRoom(room.roomNumber, {
                              addons: [...room.addons, newAddon],
                            });
                          }}
                          className="min-h-11 h-11 px-3 text-2xs text-primary font-bold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Plus className="size-3" />
                          <span>Adicionar Item</span>
                        </Button>
                      </div>

                      {/* Lista de Adicionais Adicionados */}
                      {room.addons.length > 0 && (
                        <div className="space-y-2">
                          {room.addons.map((ad, adIdx) => (
                            <div
                              key={ad.code || adIdx}
                              className="flex items-center gap-2 p-2 rounded-lg bg-muted/20 border border-border/40"
                            >
                              <Input
                                value={ad.label}
                                onChange={(e) => {
                                  const updated = [...room.addons];
                                  updated[adIdx] = { ...updated[adIdx], label: e.target.value };
                                  handleUpdateRoom(room.roomNumber, { addons: updated });
                                }}
                                placeholder="Descrição do adicional (ex: Bagagem 23kg, Seguro Viagem...)"
                                className="h-9 text-xs flex-1 rounded-md"
                              />
                              <div className="w-32 shrink-0">
                                <CurrencyField
                                  value={ad.priceCents || 0}
                                  onChange={(val: any) => {
                                    const updated = [...room.addons];
                                    updated[adIdx] = { ...updated[adIdx], priceCents: val || 0 };
                                    handleUpdateRoom(room.roomNumber, { addons: updated });
                                  }}
                                  className="h-9 text-xs font-mono rounded-md"
                                />
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  const updated = room.addons.filter((_, i) => i !== adIdx);
                                  handleUpdateRoom(room.roomNumber, { addons: updated });
                                }}
                                className="size-11 rounded-md text-muted-foreground hover:text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                                title="Remover adicional"
                              >
                                <X className="size-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Sugestões Rápidas */}
                      <div className="flex flex-wrap items-center gap-2 py-1">
                        <span className="text-2xs text-muted-foreground mr-1 shrink-0">Sugestões rápidas:</span>
                        {SUGGESTED_ROOM_ADDONS.map((sug) => {
                          const alreadyAdded = room.addons.some(
                            (a) => a.label.toLowerCase() === sug.label.toLowerCase()
                          );
                          return (
                            <Button
                              key={sug.code}
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={alreadyAdded}
                              onClick={() => {
                                const newAddon = {
                                  code: `addon-${Date.now()}-${sug.code}`,
                                  label: sug.label,
                                  priceCents: 0,
                                };
                                handleUpdateRoom(room.roomNumber, {
                                  addons: [...room.addons, newAddon],
                                });
                              }}
                              className={`px-3 rounded-lg text-2xs font-medium shrink-0 ${
                                alreadyAdded
                                  ? "bg-muted text-muted-foreground/60"
                                  : "bg-muted/40 hover:bg-muted text-foreground"
                              }`}
                            >
                              + {sug.label}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}

                <TravelPetsEditor value={proposalPets} onChange={setProposalPets} />
              </div>
            )}

            {/* ETAPA 4: INCLUSÕES & SERVIÇOS */}
            {(builderViewMode === "quick_canvas" || stepTab === "opcoes") && (
              <div id="sec-opcoes" className={`space-y-4 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                {builderViewMode === "quick_canvas" && (
                  <div className="flex items-center justify-between pb-2 border-b border-border/40">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <Tag className="size-4 text-primary" />
                      <span>4. Inclusões & Exclusões</span>
                    </h3>
                    <Badge variant="outline" className="text-2xs font-mono">
                      {selectedInclusions.length} Inclusões
                    </Badge>
                  </div>
                )}

                {/* Itens Inclusos no Pacote */}
                <div className="space-y-3 pt-3 border-t border-border/20">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">Itens Inclusos no Pacote</Label>
                    <p className="text-2xs text-muted-foreground">
                      Digite para adicionar itens personalizados ou clique nas sugestões rápidas abaixo.
                    </p>
                  </div>

                  {/* Campo de Busca / Adição Personalizada */}
                  <div className="flex items-center gap-2">
                    <Input
                      value={newInclusionInput}
                      onChange={(e) => setNewInclusionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && newInclusionInput.trim()) {
                          e.preventDefault();
                          if (!selectedInclusions.includes(newInclusionInput.trim())) {
                            setSelectedInclusions((prev) => [...prev, newInclusionInput.trim()]);
                          }
                          setNewInclusionInput("");
                        }
                      }}
                      placeholder="Adicionar ou filtrar inclusão (ex: Almoço Típico, Passeio de Barco)..."
                      className="h-11 min-h-11 text-xs flex-1 rounded-lg"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={!newInclusionInput.trim()}
                      onClick={() => {
                        if (newInclusionInput.trim() && !selectedInclusions.includes(newInclusionInput.trim())) {
                          setSelectedInclusions((prev) => [...prev, newInclusionInput.trim()]);
                        }
                        setNewInclusionInput("");
                      }}
                      className="h-11 min-h-11 px-4 text-xs font-bold gap-1 shrink-0 cursor-pointer"
                    >
                      <Plus className="size-3.5" />
                      <span>Adicionar</span>
                    </Button>
                  </div>

                  {/* Sugestões Rápidas em Linha Única com Scroll Horizontal */}
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-2xs text-muted-foreground shrink-0">Sugestões rápidas:</span>
                    <HorizontalScrollStrip contentClassName="gap-2 py-1" ariaLabel="Sugestões rápidas de inclusões">
                      {COMMON_INCLUSIONS_TAGS.filter((tag) =>
                        !newInclusionInput.trim() || tag.toLowerCase().includes(newInclusionInput.toLowerCase())
                      ).map((tag) => {
                        const isSelected = selectedInclusions.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleInclusionTag(tag)}
                            className={`h-11 min-h-11 px-3 rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring flex items-center gap-1 ${
                              isSelected
                                ? "bg-primary text-primary-foreground font-bold shadow-xs"
                                : "bg-muted/40 hover:bg-muted text-foreground border border-border/40 hover:border-border"
                            }`}
                          >
                            {isSelected ? <Check className="size-3" /> : <Plus className="size-3" />}
                            <span>{tag}</span>
                          </button>
                        );
                      })}
                    </HorizontalScrollStrip>
                  </div>

                  {/* Lista de Itens Inclusos Ativos */}
                  {selectedInclusions.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-border/20">
                      <span className="text-2xs font-bold text-muted-foreground block">
                        Inclusões Ativas na Proposta ({selectedInclusions.length}):
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {selectedInclusions.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleInclusionTag(tag)}
                            className="h-11 min-h-11 inline-flex items-center gap-2 px-3 rounded-lg text-xs bg-primary/10 text-primary border border-primary/20 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            title="Remover inclusão"
                          >
                            <span>{tag}</span>
                            <X className="size-3" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Itens Não Inclusos (Exclusões) — 1 Linha Scroll Horizontal + Filtro */}
                <div className="space-y-3 pt-3 border-t border-border/20">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">O Que Não Inclui (Exclusões)</Label>
                    <p className="text-2xs text-muted-foreground">
                      Digite para filtrar ou adicionar exclusões em 1 linha com rolagem horizontal.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Input
                      value={newExclusionInput}
                      onChange={(e) => setNewExclusionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && newExclusionInput.trim()) {
                          e.preventDefault();
                          if (!selectedExclusions.includes(newExclusionInput.trim())) {
                            setSelectedExclusions((prev) => [...prev, newExclusionInput.trim()]);
                          }
                          setNewExclusionInput("");
                        }
                      }}
                      placeholder="Adicionar ou filtrar exclusão (ex: Despesas pessoais, Taxas municipais)..."
                      className="h-11 min-h-11 text-xs flex-1 rounded-lg"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={!newExclusionInput.trim()}
                      onClick={() => {
                        if (newExclusionInput.trim() && !selectedExclusions.includes(newExclusionInput.trim())) {
                          setSelectedExclusions((prev) => [...prev, newExclusionInput.trim()]);
                        }
                        setNewExclusionInput("");
                      }}
                      className="h-11 min-h-11 px-4 text-xs font-bold gap-1 shrink-0 cursor-pointer"
                    >
                      <Plus className="size-3.5" />
                      <span>Adicionar</span>
                    </Button>
                  </div>

                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-2xs text-muted-foreground shrink-0">Sugestões rápidas:</span>
                    <HorizontalScrollStrip contentClassName="gap-2 py-1" ariaLabel="Sugestões rápidas de exclusões">
                      {[
                        "Despesas de caráter pessoal",
                        "Refeições e bebidas não mencionadas",
                        "Taxas turísticas municipais no check-in",
                        "Ingressos em atrações opcionais",
                        "Bagagem despachada extra",
                      ]
                        .filter(
                          (tag) =>
                            !newExclusionInput.trim() ||
                            tag.toLowerCase().includes(newExclusionInput.trim().toLowerCase()),
                        )
                        .map((tag) => {
                          const isSelected = selectedExclusions.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => toggleExclusionTag(tag)}
                              className={`h-11 min-h-11 px-3 rounded-lg text-xs font-medium transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring flex items-center gap-1 ${
                                isSelected
                                  ? "bg-destructive/15 text-destructive border border-destructive/30 font-bold"
                                  : "bg-muted/40 hover:bg-muted text-foreground border border-border/40 hover:border-border"
                              }`}
                            >
                              {isSelected ? <Check className="size-3" /> : <Plus className="size-3" />}
                              <span>{tag}</span>
                            </button>
                          );
                        })}
                    </HorizontalScrollStrip>
                  </div>

                  {selectedExclusions.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {selectedExclusions.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleExclusionTag(tag)}
                          className="h-11 min-h-11 inline-flex items-center gap-2 px-3 rounded-lg text-xs bg-destructive/10 text-destructive border border-destructive/20 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          title="Remover exclusão"
                        >
                          <span>{tag}</span>
                          <X className="size-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Controle & Preview: Preparação, Documentos & Taxas Locais (não somadas ao pacote) */}
                <div className="space-y-3 pt-4 border-t border-border/20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-foreground">
                        Avisos de Taxas Locais, Escalas &amp; Vistos na Proposta
                      </Label>
                      <p className="text-2xs text-muted-foreground">
                        Exibe seção informativa separada do preço do pacote (não altera o valor da venda).
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant={showRegulatoryNotices ? "secondary" : "outline"}
                      onClick={() => setShowRegulatoryNotices((prev) => !prev)}
                      className="h-11 min-h-11 px-4 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {showRegulatoryNotices ? "Visível na Proposta" : "Oculto na Proposta"}
                    </Button>
                  </div>

                  {showRegulatoryNotices && (
                    <div className="space-y-3">
                      <ProposalRegulatoryNoticesSection
                        destination={[destinationQuery, sourcePackageTitle].filter(Boolean).join(" ") || null}
                        flights={proposalFlights}
                        paxCount={Math.max(1, Number(lead?.adultsCount ?? (lead as any)?.paxAdults ?? 2) + Number(lead?.childrenCount ?? (lead as any)?.paxChildren ?? 0))}
                        departureDate={departureDate || null}
                        hasLodging={proposalHotels.length > 0 || Boolean(bundleOptions[0]?.hotelName?.trim())}
                        overrides={regulatoryOverrides}
                        customNote={regulatoryCustomNote}
                        onToggleCourtesy={(reqId) =>
                          setRegulatoryOverrides((prev) => ({
                            ...prev,
                            [reqId]: {
                              ...prev[reqId],
                              courtesyByAgency: !prev[reqId]?.courtesyByAgency,
                            },
                          }))
                        }
                        printMode
                      />
                      <div className="space-y-1">
                        <Label className="text-2xs text-muted-foreground">
                          Observação do Consultor para Taxas / Vistos (opcional)
                        </Label>
                        <Input
                          value={regulatoryCustomNote}
                          onChange={(e) => setRegulatoryCustomNote(e.target.value)}
                          placeholder="Ex: Nossa equipe auxilia no preenchimento do E-Ticket 72h antes do embarque."
                          className="h-11 min-h-11 text-xs rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ETAPA: TRASLADOS & RECEPTIVO */}
            {(builderViewMode === "quick_canvas" || stepTab === "traslados") && (
              <div id="sec-traslados" className={`space-y-4 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <ArrowLeftRight className="size-4 text-primary" />
                      <span>Traslados e Receptivo ({proposalTransfers.length})</span>
                      {lastOcrExtraction?.confidence_by_field &&
                        lastOcrExtraction.confidence_by_field.transfers < 0.6 && (
                          <Badge variant="outline" className="text-2xs bg-warning/10 text-warning-strong border-warning/30">
                            Revisar
                          </Badge>
                        )}
                    </h3>
                    <p className="text-2xs text-muted-foreground">
                      Traslados aeroporto/hotel e serviços de receptivo com observações e regras completas
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setProposalTransfers((prev) => [
                        ...prev,
                        {
                          id: `tr-${Date.now()}`,
                          name: "",
                          route_name: "",
                          kind: "round_trip",
                          type: "Ida e Volta",
                          vehicle: "",
                          vehicle_type: "",
                          date: departureDate || "",
                          is_private: false,
                          price_cents: 0,
                          notes: "",
                        },
                      ])
                    }
                    className="min-h-11 h-11 px-3 text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-3.5" />
                    <span>Adicionar Traslado</span>
                  </Button>
                </div>

                {proposalTransfers.length === 0 ? (
                  <div className="p-4 rounded-lg border border-dashed border-border/80 bg-muted/10 text-center text-xs text-muted-foreground">
                    Nenhum traslado ou ônibus vinculado até o momento.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {proposalTransfers.map((trItem, tIdx) => {
                      const trAny = trItem as any;
                      return (
                        <div key={trItem.id || tIdx} className="p-4 rounded-lg border border-border/60 bg-card space-y-3">
                          <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/30">
                            <span className="text-xs font-bold text-foreground">
                              Trecho #{tIdx + 1} · {resolveTransferKindBadge(trAny.kind || trItem.type)}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setProposalTransfers((prev) => prev.filter((_, idx) => idx !== tIdx))
                              }
                              className="min-h-11 h-11 px-3 text-xs text-destructive hover:text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              Remover
                            </Button>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-2xs font-bold">Nome do Traslado / Rota</Label>
                            <Input
                              placeholder="Ex: Aeroporto de Fortaleza / Hotel / Aeroporto"
                              value={trAny.name || trItem.route_name || trItem.route || trAny.description || ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                setProposalTransfers((prev) =>
                                  prev.map((item, idx) =>
                                    idx === tIdx
                                      ? { ...item, name: val, title: val, route_name: val, route: val, description: val }
                                      : item,
                                  ),
                                );
                              }}
                              className="h-11 min-h-11 text-xs rounded-lg"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                            <div className="space-y-1">
                              <Label className="text-2xs font-bold">Veículo / Categoria</Label>
                              <Input
                                placeholder="Ex: 4x4, Van, Regular, Leito DD"
                                value={trItem.vehicle || trItem.vehicle_type || ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setProposalTransfers((prev) =>
                                    prev.map((item, idx) =>
                                      idx === tIdx ? { ...item, vehicle: val, vehicle_type: val } : item,
                                    ),
                                  );
                                }}
                                className="h-11 min-h-11 text-xs rounded-lg"
                              />
                            </div>

                            <div className="space-y-1">
                              <Label className="text-2xs font-bold">Data</Label>
                              <Input
                                type="date"
                                value={trItem.date || ""}
                                onChange={(e) =>
                                  setProposalTransfers((prev) =>
                                    prev.map((item, idx) =>
                                      idx === tIdx ? { ...item, date: e.target.value } : item,
                                    ),
                                  )
                                }
                                className="h-11 min-h-11 text-xs rounded-lg"
                              />
                            </div>

                            <div className="space-y-1">
                              <Label className="text-2xs font-bold">Valor do Item (fixo)</Label>
                              <CurrencyField
                                value={Number(trItem.price_cents || 0)}
                                onChange={(cents) =>
                                  setProposalTransfers((prev) =>
                                    prev.map((item, idx) =>
                                      idx === tIdx ? { ...item, price_cents: cents } : item,
                                    ),
                                  )
                                }
                                className="h-11 min-h-11 text-xs"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                            <Input
                              placeholder="Fornecedor / Receptivo (ex: Otium)"
                              value={(trItem as any).supplier || ""}
                              onChange={(e) =>
                                setProposalTransfers((prev) =>
                                  prev.map((item, idx) => (idx === tIdx ? { ...item, supplier: e.target.value } : item)),
                                )
                              }
                              className="h-11 min-h-11 text-xs rounded-lg"
                            />
                            <Input
                              placeholder="WhatsApp / Emergência local"
                              value={(trItem as any).emergency_phone || ""}
                              onChange={(e) =>
                                setProposalTransfers((prev) =>
                                  prev.map((item, idx) => (idx === tIdx ? { ...item, emergency_phone: e.target.value } : item)),
                                )
                              }
                              className="h-11 min-h-11 text-xs rounded-lg"
                            />
                            <Input
                              placeholder="Duração / Idioma (ex: 1h · Espanhol)"
                              value={(trItem as any).duration || ""}
                              onChange={(e) =>
                                setProposalTransfers((prev) =>
                                  prev.map((item, idx) => (idx === tIdx ? { ...item, duration: e.target.value } : item)),
                                )
                              }
                              className="h-11 min-h-11 text-xs rounded-lg"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <Input
                              placeholder="Franquia de bagagem no transfer"
                              value={trItem.luggage_notes || ""}
                              onChange={(e) =>
                                setProposalTransfers((prev) =>
                                  prev.map((item, idx) => (idx === tIdx ? { ...item, luggage_notes: e.target.value } : item)),
                                )
                              }
                              className="h-11 min-h-11 text-xs rounded-lg"
                            />
                            <Input
                              placeholder="O que não inclui (ex: gorjetas, manejo de malas)"
                              value={(trItem as any).exclusions || ""}
                              onChange={(e) =>
                                setProposalTransfers((prev) =>
                                  prev.map((item, idx) => (idx === tIdx ? { ...item, exclusions: e.target.value } : item)),
                                )
                              }
                              className="h-11 min-h-11 text-xs rounded-lg"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <label className="inline-flex items-center gap-2 cursor-pointer min-h-11">
                              <input
                                type="checkbox"
                                checked={Boolean(trItem.is_private)}
                                onChange={(e) =>
                                  setProposalTransfers((prev) =>
                                    prev.map((item, idx) =>
                                      idx === tIdx ? { ...item, is_private: e.target.checked } : item,
                                    ),
                                  )
                                }
                              />
                              <span>Serviço Privativo</span>
                            </label>
                            <label className="inline-flex items-center gap-2 cursor-pointer min-h-11">
                              <input
                                type="checkbox"
                                checked={Boolean(trAny.add_to_quote)}
                                onChange={(e) =>
                                  setProposalTransfers((prev) =>
                                    prev.map((item, idx) =>
                                      idx === tIdx ? { ...item, add_to_quote: e.target.checked } : item,
                                    ),
                                  )
                                }
                              />
                              <span>Somar ao Total (por item)</span>
                            </label>
                          </div>

                          <Textarea
                            placeholder="Observações / Pontos de embarque e horários..."
                            value={trItem.notes || ""}
                            onChange={(e) =>
                              setProposalTransfers((prev) =>
                                prev.map((item, idx) =>
                                  idx === tIdx ? { ...item, notes: e.target.value } : item,
                                ),
                              )
                            }
                            className="text-xs rounded-lg min-h-16"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ETAPA: RODOVIÁRIO & ÔNIBUS */}
            {(builderViewMode === "quick_canvas" || stepTab === "rodoviario") && (
              <div id="sec-rodoviario" className={`space-y-3 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <Bus className="size-4 text-primary" />
                      <span>Rodoviário e Ônibus ({proposalBusSegments.length})</span>
                    </h3>
                    <p className="text-2xs text-muted-foreground">
                      Trechos rodoviários, fretamentos e ônibus de linha com pontos de embarque
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setProposalBusSegments((prev) => [
                        ...prev,
                        {
                          id: `bus-${Date.now()}`,
                          company: "",
                          seat_class: "",
                          origin: "",
                          destination: "",
                          departure_date: departureDate || "",
                          departure_time: "",
                          arrival_time: "",
                          boarding_point: "",
                          price_cents: 0,
                          included: true,
                          notes: "",
                        },
                      ])
                    }
                    className="h-11 min-h-11 px-3 text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-3.5" />
                    <span>Adicionar Trecho Ônibus</span>
                  </Button>
                </div>
                {proposalBusSegments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhum trecho rodoviário adicionado.</p>
                ) : (
                  <div className="space-y-2">
                    {proposalBusSegments.map((bus, bIdx) => (
                      <div key={bus.id || bIdx} className="p-3 rounded-lg border border-border/60 bg-card space-y-2 text-xs">
                        <div className="flex items-center gap-2">
                          <Input
                            value={bus.company || ""}
                            onChange={(e) => setProposalBusSegments((prev) => prev.map((it, i) => (i === bIdx ? { ...it, company: e.target.value } : it)))}
                            placeholder="Viação / Frota"
                            className="h-11 min-h-11 text-xs flex-1"
                          />
                          <Input
                            value={bus.seat_class || ""}
                            onChange={(e) => setProposalBusSegments((prev) => prev.map((it, i) => (i === bIdx ? { ...it, seat_class: e.target.value } : it)))}
                            placeholder="Categoria (ex: Leito DD)"
                            className="h-11 min-h-11 text-xs flex-1"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Remover trecho rodoviário"
                            onClick={() => setProposalBusSegments((prev) => prev.filter((_, i) => i !== bIdx))}
                            className="h-11 min-h-11 w-11 p-0 text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <Input
                            value={bus.origin || ""}
                            onChange={(e) => setProposalBusSegments((prev) => prev.map((it, i) => (i === bIdx ? { ...it, origin: e.target.value } : it)))}
                            placeholder="Origem"
                            className="h-11 min-h-11 text-xs"
                          />
                          <Input
                            value={bus.destination || ""}
                            onChange={(e) => setProposalBusSegments((prev) => prev.map((it, i) => (i === bIdx ? { ...it, destination: e.target.value } : it)))}
                            placeholder="Destino"
                            className="h-11 min-h-11 text-xs"
                          />
                          <Input
                            type="date"
                            value={bus.departure_date || ""}
                            onChange={(e) => setProposalBusSegments((prev) => prev.map((it, i) => (i === bIdx ? { ...it, departure_date: e.target.value } : it)))}
                            className="h-11 min-h-11 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ETAPA: CRUZEIROS MARÍTIMOS (SEM PRÉ-CONFIGURADOS) */}
            {(builderViewMode === "quick_canvas" || stepTab === "cruzeiros") && (
              <div id="sec-cruzeiros" className={`space-y-3 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <Ship className="size-4 text-primary" />
                      <span>Cruzeiros Marítimos ({proposalCruises.length})</span>
                    </h4>
                    <p className="text-2xs text-muted-foreground">
                      Navios, cabines e itinerários marítimos sob demanda
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowCatalogModal(true)}
                      className="h-11 min-h-11 px-3 text-xs font-medium gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Package className="size-3.5" />
                      <span>Importar do Catálogo</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setProposalCruises((prev) => [
                          ...prev,
                          {
                            id: `cruise_${Date.now()}`,
                            ship_name: "",
                            company: "",
                            cabin_category: "",
                            board_basis: "",
                            departure_port: "",
                            arrival_port: "",
                            duration_nights: 0,
                            departure_date: departureDate || "",
                            return_date: returnDate || "",
                            itinerary: [],
                          },
                        ])
                      }
                      className="h-11 min-h-11 px-3 text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="size-3.5" />
                      <span>Adicionar Cruzeiro</span>
                    </Button>
                  </div>
                </div>

                  {proposalCruises.length > 0 && (
                    <div className="space-y-3">
                      {proposalCruises.map((cr, idx) => (
                        <div key={cr.id || idx} className="p-3 rounded-lg border border-border/60 bg-card space-y-3 text-xs">
                          <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
                            <span className="font-bold text-foreground flex items-center gap-2">
                              <Ship className="size-3.5 text-primary" />
                              <span>{cr.ship_name || `Cruzeiro #${idx + 1}`} ({cr.company || "Armadora"})</span>
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setProposalCruises((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label="Remover cruzeiro"
                              className="h-11 min-h-11 w-11 p-0 text-destructive hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>

                          {/* Miniatura do Mapa Vetorial Náutico na Costa Brasileira */}
                          {Array.isArray(cr.itinerary) && cr.itinerary.length > 0 && (
                            <div className="rounded-lg overflow-hidden border border-border/40">
                              <CruiseRouteSvgMap
                                itinerary={cr.itinerary}
                                shipName={cr.ship_name}
                                showDisclaimer={false}
                              />
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <Input
                              value={cr.ship_name || ""}
                              onChange={(e) =>
                                setProposalCruises((prev) =>
                                  prev.map((c, i) => (i === idx ? { ...c, ship_name: e.target.value } : c)),
                                )
                              }
                              placeholder="Nome do Navio (ex: MSC Grandiosa)"
                              className="h-11 min-h-11 text-xs"
                            />
                            <Input
                              value={cr.company || ""}
                              onChange={(e) =>
                                setProposalCruises((prev) =>
                                  prev.map((c, i) => (i === idx ? { ...c, company: e.target.value } : c)),
                                )
                              }
                              placeholder="Armadora (ex: MSC Cruzeiros)"
                              className="h-11 min-h-11 text-xs"
                            />
                            <Input
                              value={cr.cabin_category || ""}
                              onChange={(e) =>
                                setProposalCruises((prev) =>
                                  prev.map((c, i) => (i === idx ? { ...c, cabin_category: e.target.value } : c)),
                                )
                              }
                              placeholder="Categoria da Cabine (ex: Varanda)"
                              className="h-11 min-h-11 text-xs"
                            />
                            <Input
                              value={cr.board_basis || ""}
                              onChange={(e) =>
                                setProposalCruises((prev) =>
                                  prev.map((c, i) => (i === idx ? { ...c, board_basis: e.target.value } : c)),
                                )
                              }
                              placeholder="Regime (ex: Pensão Completa)"
                              className="h-11 min-h-11 text-xs"
                            />
                            <Input
                              value={cr.departure_port || ""}
                              onChange={(e) =>
                                setProposalCruises((prev) =>
                                  prev.map((c, i) => (i === idx ? { ...c, departure_port: e.target.value } : c)),
                                )
                              }
                              placeholder="Porto de Saída (ex: Santos)"
                              className="h-11 min-h-11 text-xs"
                            />
                            <Input
                              value={cr.arrival_port || ""}
                              onChange={(e) =>
                                setProposalCruises((prev) =>
                                  prev.map((c, i) => (i === idx ? { ...c, arrival_port: e.target.value } : c)),
                                )
                              }
                              placeholder="Porto de Chegada (ex: Santos)"
                              className="h-11 min-h-11 text-xs"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {/* ETAPA: PASSEIOS & EXPERIÊNCIAS (SEPARADO DE INGRESSOS) */}
            {(builderViewMode === "quick_canvas" || stepTab === "passeios") && (
              <div id="sec-passeios" className={`space-y-3 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <Compass className="size-4 text-primary" />
                      <span>Passeios e Experiências ({proposalTours.length})</span>
                      {lastOcrExtraction?.confidence_by_field &&
                        lastOcrExtraction.confidence_by_field.tours < 0.6 && (
                          <Badge variant="outline" className="text-2xs bg-warning/10 text-warning-strong border-warning/30">
                            Revisar
                          </Badge>
                        )}
                    </h4>
                    <p className="text-2xs text-muted-foreground">
                      Tours, passeios guiados e excursões (separados de ingressos de atrações)
                    </p>
                  </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setProposalTours((prev) => [
                          ...prev,
                          {
                            id: `tour-${Date.now()}`,
                            title: "",
                            description: "",
                            date: departureDate || "",
                            included: true,
                            is_included: true,
                            price_cents: 0,
                          },
                        ])
                      }
                      className="h-11 min-h-11 px-3 text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="size-3.5" />
                      <span>Adicionar Passeio</span>
                    </Button>
                  </div>

                  {proposalTours.length > 0 && (
                    <div className="space-y-2">
                      {proposalTours.map((tourItem: any, tIdx: number) => (
                        <div key={tourItem.id || tIdx} className="p-3 rounded-lg border border-border/60 bg-card space-y-2 text-xs">
                          <div className="flex items-center gap-2">
                            <Input
                              value={tourItem.title || ""}
                              onChange={(e) =>
                                setProposalTours((prev) =>
                                  prev.map((item, idx) =>
                                    idx === tIdx ? { ...item, title: e.target.value } : item,
                                  ),
                                )
                              }
                              placeholder="Nome do passeio ou ingresso"
                              className="h-11 min-h-11 text-xs flex-1 font-semibold"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setProposalTours((prev) => prev.filter((_, idx) => idx !== tIdx))
                              }
                              aria-label="Remover passeio"
                              className="h-11 min-h-11 w-11 p-0 text-destructive hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <Input
                              type="date"
                              value={tourItem.date || ""}
                              onChange={(e) =>
                                setProposalTours((prev) =>
                                  prev.map((item, idx) =>
                                    idx === tIdx ? { ...item, date: e.target.value } : item,
                                  ),
                                )
                              }
                              className="h-11 min-h-11 text-xs"
                            />
                            <Input
                              value={tourItem.duration || ""}
                              onChange={(e) =>
                                setProposalTours((prev) =>
                                  prev.map((item, idx) =>
                                    idx === tIdx ? { ...item, duration: e.target.value } : item,
                                  ),
                                )
                              }
                              placeholder="Duração (ex: Dia inteiro)"
                              className="h-11 min-h-11 text-xs"
                            />
                            <CurrencyField
                              value={Number(tourItem.price_cents || 0)}
                              onChange={(cents) =>
                                setProposalTours((prev) =>
                                  prev.map((item, idx) =>
                                    idx === tIdx ? { ...item, price_cents: cents } : item,
                                  ),
                                )
                              }
                              className="h-11 min-h-11 text-xs"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <label className="inline-flex items-center gap-2 cursor-pointer min-h-11 text-xs">
                              <input
                                type="checkbox"
                                checked={tourItem.included !== false}
                                onChange={(e) =>
                                  setProposalTours((prev) =>
                                    prev.map((item, idx) =>
                                      idx === tIdx ? { ...item, included: e.target.checked, is_included: e.target.checked } : item,
                                    ),
                                  )
                                }
                              />
                              <span>Incluso no Pacote</span>
                            </label>
                            <label className="inline-flex items-center gap-2 cursor-pointer min-h-11 text-xs">
                              <input
                                type="checkbox"
                                checked={Boolean(tourItem.add_to_quote)}
                                onChange={(e) =>
                                  setProposalTours((prev) =>
                                    prev.map((item, idx) =>
                                      idx === tIdx ? { ...item, add_to_quote: e.target.checked } : item,
                                    ),
                                  )
                                }
                              />
                              <span>Somar ao Total (por item)</span>
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {/* ETAPA: INGRESSOS & ATRAÇÕES (SEPARADO DE PASSEIOS) */}
            {(builderViewMode === "quick_canvas" || stepTab === "ingressos") && (
              <div id="sec-ingressos" className={`space-y-3 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <Ticket className="size-4 text-primary" />
                      <span>Ingressos e Atrações ({proposalTickets.length})</span>
                    </h4>
                    <p className="text-2xs text-muted-foreground">
                      Entradas de parques temáticos, museus, shows e atrações
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setProposalTickets((prev) => [
                        ...prev,
                        {
                          id: `tkt-${Date.now()}`,
                          title: "",
                          venue: "",
                          ticket_type: "",
                          date: departureDate || "",
                          quantity: 1,
                          price_cents: 0,
                          included: true,
                          notes: "",
                        },
                      ])
                    }
                    className="h-11 min-h-11 px-3 text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-3.5" />
                    <span>Adicionar Ingresso</span>
                  </Button>
                </div>
                {proposalTickets.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhum ingresso adicionado.</p>
                ) : (
                  <div className="space-y-2">
                    {proposalTickets.map((tkt, idx) => (
                      <div key={tkt.id || idx} className="p-3 rounded-lg border border-border/60 bg-card space-y-2 text-xs">
                        <div className="flex items-center gap-2">
                          <Input
                            value={tkt.title || ""}
                            onChange={(e) => setProposalTickets((prev) => prev.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it)))}
                            placeholder="Nome do ingresso (ex: Parque Universal 2 Dias)"
                            className="h-11 min-h-11 text-xs flex-1 font-semibold"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Remover ingresso"
                            onClick={() => setProposalTickets((prev) => prev.filter((_, i) => i !== idx))}
                            className="h-11 min-h-11 w-11 p-0 text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <Input
                            value={tkt.venue || ""}
                            onChange={(e) => setProposalTickets((prev) => prev.map((it, i) => (i === idx ? { ...it, venue: e.target.value } : it)))}
                            placeholder="Local / Parque"
                            className="h-11 min-h-11 text-xs"
                          />
                          <Input
                            value={tkt.ticket_type || ""}
                            onChange={(e) => setProposalTickets((prev) => prev.map((it, i) => (i === idx ? { ...it, ticket_type: e.target.value } : it)))}
                            placeholder="Tipo (ex: Park-to-Park)"
                            className="h-11 min-h-11 text-xs"
                          />
                          <Input
                            type="date"
                            value={tkt.date || ""}
                            onChange={(e) => setProposalTickets((prev) => prev.map((it, i) => (i === idx ? { ...it, date: e.target.value } : it)))}
                            className="h-11 min-h-11 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ETAPA: SEGUROS VIAGEM */}
            {(builderViewMode === "quick_canvas" || stepTab === "seguros") && (
              <div id="sec-seguros" className={`space-y-3 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <ShieldCheck className="size-4 text-primary" />
                      <span>Seguros Viagem ({proposalInsurances.length})</span>
                    </h4>
                    <p className="text-2xs text-muted-foreground">
                      Seguradora, plano, coberturas médicas/bagagem e vigência
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setProposalInsurances((prev) => [
                        ...prev,
                        {
                          id: `ins-${Date.now()}`,
                          provider: "",
                          plan_name: "",
                          coverage_medical: "",
                          coverage_baggage: "",
                          start_date: departureDate || "",
                          end_date: returnDate || "",
                          travelers_count: calculation.totalPassengers,
                          price_cents: 0,
                          included: true,
                          notes: "",
                        },
                      ])
                    }
                    className="h-11 min-h-11 px-3 text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-3.5" />
                    <span>Adicionar Seguro</span>
                  </Button>
                </div>
                {proposalInsurances.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhum seguro viagem adicionado.</p>
                ) : (
                  <div className="space-y-2">
                    {proposalInsurances.map((ins, idx) => (
                      <div key={ins.id || idx} className="p-3 rounded-lg border border-border/60 bg-card space-y-2 text-xs">
                        <div className="flex items-center gap-2">
                          <Input
                            value={ins.provider || ""}
                            onChange={(e) => setProposalInsurances((prev) => prev.map((it, i) => (i === idx ? { ...it, provider: e.target.value } : it)))}
                            placeholder="Seguradora (ex: Assist Card, Coris, GTA)"
                            className="h-11 min-h-11 text-xs flex-1 font-semibold"
                          />
                          <Input
                            value={ins.plan_name || ""}
                            onChange={(e) => setProposalInsurances((prev) => prev.map((it, i) => (i === idx ? { ...it, plan_name: e.target.value } : it)))}
                            placeholder="Plano (ex: AC 60)"
                            className="h-11 min-h-11 text-xs flex-1"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Remover seguro"
                            onClick={() => setProposalInsurances((prev) => prev.filter((_, i) => i !== idx))}
                            className="h-11 min-h-11 w-11 p-0 text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <Input
                            value={ins.coverage_medical || ""}
                            onChange={(e) => setProposalInsurances((prev) => prev.map((it, i) => (i === idx ? { ...it, coverage_medical: e.target.value } : it)))}
                            placeholder="Cobertura Médica (ex: USD 60.000)"
                            className="h-11 min-h-11 text-xs"
                          />
                          <Input
                            value={ins.coverage_baggage || ""}
                            onChange={(e) => setProposalInsurances((prev) => prev.map((it, i) => (i === idx ? { ...it, coverage_baggage: e.target.value } : it)))}
                            placeholder="Cobertura Bagagem (ex: USD 1.200)"
                            className="h-11 min-h-11 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ETAPA: LOCAÇÃO DE CARROS */}
            {(builderViewMode === "quick_canvas" || stepTab === "carros") && (
              <div id="sec-carros" className={`space-y-3 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <Car className="size-4 text-primary" />
                      <span>Locação de Veículos ({proposalCarRentals.length})</span>
                    </h4>
                    <p className="text-2xs text-muted-foreground">
                      Locadora, categoria do veículo, retirada, devolução e proteções
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setProposalCarRentals((prev) => [
                        ...prev,
                        {
                          id: `car-${Date.now()}`,
                          company: "",
                          category: "",
                          vehicle_model: "",
                          pickup_location: "",
                          dropoff_location: "",
                          pickup_date: departureDate || "",
                          dropoff_date: returnDate || "",
                          protection_included: "",
                          price_cents: 0,
                          included: true,
                          notes: "",
                        },
                      ])
                    }
                    className="h-11 min-h-11 px-3 text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-3.5" />
                    <span>Adicionar Carro</span>
                  </Button>
                </div>
                {proposalCarRentals.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhuma locação de veículo adicionada.</p>
                ) : (
                  <div className="space-y-2">
                    {proposalCarRentals.map((car, idx) => (
                      <div key={car.id || idx} className="p-3 rounded-lg border border-border/60 bg-card space-y-2 text-xs">
                        <div className="flex items-center gap-2">
                          <Input
                            value={car.company || ""}
                            onChange={(e) => setProposalCarRentals((prev) => prev.map((it, i) => (i === idx ? { ...it, company: e.target.value } : it)))}
                            placeholder="Locadora (ex: Alamo, Localiza, Hertz)"
                            className="h-11 min-h-11 text-xs flex-1 font-semibold"
                          />
                          <Input
                            value={car.category || ""}
                            onChange={(e) => setProposalCarRentals((prev) => prev.map((it, i) => (i === idx ? { ...it, category: e.target.value } : it)))}
                            placeholder="Categoria / Modelo (ex: SUV Automático)"
                            className="h-11 min-h-11 text-xs flex-1"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Remover carro"
                            onClick={() => setProposalCarRentals((prev) => prev.filter((_, i) => i !== idx))}
                            className="h-11 min-h-11 w-11 p-0 text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <Input
                            value={car.pickup_location || ""}
                            onChange={(e) => setProposalCarRentals((prev) => prev.map((it, i) => (i === idx ? { ...it, pickup_location: e.target.value } : it)))}
                            placeholder="Local de retirada"
                            className="h-11 min-h-11 text-xs"
                          />
                          <Input
                            value={car.protection_included || ""}
                            onChange={(e) => setProposalCarRentals((prev) => prev.map((it, i) => (i === idx ? { ...it, protection_included: e.target.value } : it)))}
                            placeholder="Proteções (ex: LDW + SLI)"
                            className="h-11 min-h-11 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ETAPA: ROTEIRO DIA A DIA */}
            {(builderViewMode === "quick_canvas" || stepTab === "roteiro") && (
              <div id="sec-roteiro" className={`space-y-3 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wide text-foreground">
                        Roteiro Dia a Dia ({proposalItinerary.length} Dias)
                      </h4>
                      <p className="text-2xs text-muted-foreground">
                        Sincronizado diretamente com o Estúdio Visual, PDF e Portal Minha Viagem
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={isGeneratingItinerary}
                        onClick={handleGenerateWorkspaceItinerary}
                        className="h-11 min-h-11 px-3 text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isGeneratingItinerary ? (
                          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <Compass className="size-3.5" />
                        )}
                        <span>Gerar Roteiro</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setProposalItinerary((prev) => [
                            ...prev,
                            {
                              day: prev.length + 1,
                              title: `Dia ${prev.length + 1} — ${destinationQuery || "Roteiro"}`,
                              description: "",
                              meals: "Café da Manhã",
                            },
                          ])
                        }
                        className="h-11 min-h-11 px-3 text-xs font-bold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Plus className="size-3.5" />
                        <span>Adicionar Dia</span>
                      </Button>
                    </div>
                  </div>

                  {proposalItinerary.length === 0 ? (
                    <div className="p-4 rounded-lg border border-dashed border-border/60 bg-muted/10 text-center text-xs text-muted-foreground">
                      Nenhum dia de roteiro adicionado manualmente (você pode adicionar dias acima ou importar de um pacote).
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {proposalItinerary.map((dayItem, dIdx) => (
                        <div
                          key={dIdx}
                          className="p-3 rounded-lg border border-border/60 bg-card space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-primary font-mono">
                              Dia {dayItem.day}
                            </span>
                            <Input
                              value={dayItem.title}
                              onChange={(e) =>
                                setProposalItinerary((prev) =>
                                  prev.map((item, i) =>
                                    i === dIdx ? { ...item, title: e.target.value } : item,
                                  ),
                                )
                              }
                              placeholder="Título do dia (ex: Chegada, Recepção e Check-in)"
                              className="h-9 text-xs font-semibold flex-1"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setProposalItinerary((prev) =>
                                  prev
                                    .filter((_, i) => i !== dIdx)
                                    .map((item, i) => ({ ...item, day: i + 1 })),
                                )
                              }
                              className="h-11 w-11 p-0 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                          <Textarea
                            value={dayItem.description}
                            onChange={(e) =>
                              setProposalItinerary((prev) =>
                                prev.map((item, i) =>
                                  i === dIdx ? { ...item, description: e.target.value } : item,
                                ),
                              )
                            }
                            placeholder="Descrição detalhada das atividades do dia, horários e dicas..."
                            className="text-xs min-h-16"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ETAPA 6: CONDIÇÕES & FORNECEDOR (100% PERSONALIZÁVEL) */}
            {(builderViewMode === "quick_canvas" || stepTab === "pagamento") && (
              <div id="sec-pagamento" className={`space-y-5 ${builderViewMode === "quick_canvas" ? "pt-6 border-t border-border/40" : ""}`}>
                {builderViewMode === "quick_canvas" && (
                  <div className="flex items-center justify-between pb-2 border-b border-border/40">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-foreground flex items-center gap-2">
                      <CreditCard className="size-4 text-primary" />
                      <span>6. Condições Comerciais, Fornecedor & Template</span>
                    </h3>
                    <Badge variant="outline" className="text-2xs font-mono">
                      Fechamento
                    </Badge>
                  </div>
                )}
                {/* 1. Operadora / Fornecedor */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-foreground">Operadora / Fornecedor</Label>
                    <span className="text-2xs text-muted-foreground">Selecione ou digite livremente</span>
                  </div>
                  <Input
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    placeholder="Operadora ou fornecedor"
                    className="h-11 min-h-11 rounded-lg text-xs font-medium"
                  />
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {registeredSuppliers.length > 0 ? (
                      <>
                        <span className="text-2xs text-muted-foreground mr-1">Fornecedores da Agência:</span>
                        {registeredSuppliers.map((sup: any) => (
                          <Button
                            key={sup.id}
                            type="button"
                            variant={operatorName.toLowerCase() === sup.name.toLowerCase() ? "secondary" : "outline"}
                            size="sm"
                            onClick={() => {
                              setOperatorName(sup.name);
                              if (typeof sup.commission_rate === "number") {
                                setAgencyCommissionPct(sup.commission_rate);
                              }
                              if (sup.maxBoletoInstallments && sup.maxBoletoInstallments > 1) {
                                setEnableBoleto(true);
                                setBoletoInstallments(sup.maxBoletoInstallments);
                              }
                              if (sup.boletoRequiresDownpayment !== undefined) {
                                setHasBoletoDownpayment(Boolean(sup.boletoRequiresDownpayment));
                              }
                              if (sup.boletoDownpaymentPct && sup.boletoDownpaymentPct > 0) {
                                setDownpaymentType("percentage");
                                setDownpaymentPct(sup.boletoDownpaymentPct);
                              }
                              if (sup.maxCardInstallments && sup.maxCardInstallments > 1) {
                                setEnableCard(true);
                                setCardInstallments(sup.maxCardInstallments);
                              }
                              if (sup.pixDiscountPct && sup.pixDiscountPct > 0) {
                                setEnablePixDiscount(true);
                                setPixDiscountPct(sup.pixDiscountPct);
                              }
                            }}
                            className={`px-3 rounded-lg text-2xs font-medium ${
                              operatorName.toLowerCase() === sup.name.toLowerCase()
                                ? "border-primary bg-primary/10 text-primary font-semibold"
                                : "bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {sup.name}
                            {sup.commission_rate > 0 && ` (${sup.commission_rate}%)`}
                          </Button>
                        ))}
                      </>
                    ) : (
                      <span className="text-2xs text-muted-foreground">
                        Nenhum fornecedor pré-configurado na agência. Digite o nome acima livremente.
                      </span>
                    )}
                    <a
                      href="/workspace/turismo/fornecedores"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-2xs text-primary hover:underline ml-auto font-medium"
                    >
                      <ExternalLink className="size-3" />
                      <span>Gerenciar Fornecedores & Comissões</span>
                    </a>
                  </div>
                </div>

                {/* 2. Formas de Pagamento & Parcelamento (Totalmente Livres) */}
                <div className="space-y-4 p-4 rounded-xl border border-border/50 bg-muted/10">
                  <span className="text-xs font-bold text-foreground block pb-1 border-b border-border/30">
                    Condições Comerciais & Parcelamento
                  </span>

                  {/* Boleto Bancário */}
                  <div className="space-y-3 p-3 rounded-lg bg-background border border-border/40">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={enableBoleto}
                          onChange={(e) => setEnableBoleto(e.target.checked)}
                          className="size-4 rounded border-border text-primary cursor-pointer"
                        />
                        <span className="text-xs font-bold text-foreground">Boleto Bancário Faturado</span>
                      </label>
                      {enableBoleto && (
                        <div className="flex items-center gap-2">
                          <span className="text-2xs text-muted-foreground">Exigir Entrada?</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setHasBoletoDownpayment(!hasBoletoDownpayment)}
                            className={`px-3 rounded-lg text-2xs font-bold ${
                              hasBoletoDownpayment
                                ? "bg-warning/15 text-warning-strong border-warning/40 hover:bg-warning/20"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {hasBoletoDownpayment ? "Com Entrada" : "Sem Entrada (Livre)"}
                          </Button>
                        </div>
                      )}
                    </div>

                    {enableBoleto && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/20">
                        <div className="space-y-1">
                          <Label className="text-2xs text-muted-foreground font-semibold">Qtd. Parcelas</Label>
                          <select
                            value={boletoInstallments}
                            onChange={(e) => setBoletoInstallments(Number(e.target.value))}
                            className="w-full h-10 rounded-lg bg-background border border-border px-2 text-xs font-medium text-foreground"
                          >
                            {Array.from({ length: 36 }, (_, i) => i + 1).map((n) => (
                              <option key={n} value={n}>
                                Até {n}x {hasBoletoDownpayment ? `(Entrada + ${n - 1}x)` : "no Boleto"}
                              </option>
                            ))}
                          </select>
                        </div>

                        {hasBoletoDownpayment ? (
                          <div className="space-y-1">
                            <Label className="text-2xs text-muted-foreground font-semibold">Valor da Entrada</Label>
                            <div className="flex items-center gap-1">
                              <select
                                value={downpaymentType}
                                onChange={(e) => setDownpaymentType(e.target.value as any)}
                                className="h-10 rounded-lg bg-background border border-border px-2 text-2xs text-foreground"
                              >
                                <option value="percentage">%</option>
                                <option value="fixed_cents">R$</option>
                              </select>
                              {downpaymentType === "percentage" ? (
                                <Input
                                  type="number"
                                  min={1}
                                  max={90}
                                  value={downpaymentPct}
                                  onChange={(e) => setDownpaymentPct(Number(e.target.value))}
                                  className="h-10 rounded-lg text-xs font-mono"
                                  placeholder="%"
                                />
                              ) : (
                                <CurrencyField
                                  value={downpaymentFixedCents}
                                  onChange={(val: any) => setDownpaymentFixedCents(val || 0)}
                                  className="h-10 rounded-lg text-xs font-mono"
                                />
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <Label className="text-2xs text-muted-foreground font-semibold">Vencimento do 1º Boleto</Label>
                            <Input
                              value={firstBoletoDue}
                              onChange={(e) => setFirstBoletoDue(e.target.value)}
                              placeholder="Ex: 30 dias da emissão"
                              className="h-10 rounded-lg text-xs"
                            />
                          </div>
                        )}

                        <div className="space-y-1">
                          <Label className="text-2xs text-muted-foreground font-semibold">
                            {hasBoletoDownpayment ? "Vencimento 1º Boleto" : "Condição / Carência"}
                          </Label>
                          <Input
                            value={firstBoletoDue}
                            onChange={(e) => setFirstBoletoDue(e.target.value)}
                            placeholder="Ex: 30 dias após entrada"
                            className="h-10 rounded-lg text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Cartão de Crédito */}
                  <div className="space-y-3 p-3 rounded-lg bg-background border border-border/40">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={enableCard}
                          onChange={(e) => setEnableCard(e.target.checked)}
                          className="size-4 rounded border-border text-primary cursor-pointer"
                        />
                        <span className="text-xs font-bold text-foreground">Cartão de Crédito</span>
                      </label>
                      {enableCard && (
                        <div className="flex items-center gap-2">
                          <Label className="text-2xs text-muted-foreground">Parcelas sem Juros:</Label>
                          <select
                            value={cardInstallments}
                            onChange={(e) => setCardInstallments(Number(e.target.value))}
                            className="h-9 rounded-lg bg-background border border-border px-2 text-xs font-medium text-foreground"
                          >
                            {Array.from({ length: 36 }, (_, i) => i + 1).map((n) => (
                              <option key={n} value={n}>
                                Até {n}x sem juros
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* À Vista no Pix */}
                  <div className="space-y-3 p-3 rounded-lg bg-background border border-border/40">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={enablePixDiscount}
                          onChange={(e) => setEnablePixDiscount(e.target.checked)}
                          className="size-4 rounded border-border text-primary cursor-pointer"
                        />
                        <span className="text-xs font-bold text-foreground">À Vista no Pix / Transferência</span>
                      </label>
                      {enablePixDiscount && (
                        <div className="flex items-center gap-2">
                          <Label className="text-2xs text-muted-foreground">Desconto (%):</Label>
                          <Input
                            type="number"
                            min={0}
                            max={30}
                            value={pixDiscountPct}
                            onChange={(e) => setPixDiscountPct(Number(e.target.value))}
                            className="h-8 w-20 rounded-lg text-xs font-mono text-center"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Observações Comerciais Opcionais (100% Livre — sem texto automático redundante) */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-foreground">
                        Observações de Pagamento ao Cliente (Opcional)
                      </Label>
                      {customPaymentTermsText && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsTermsCustomized(false);
                            setCustomPaymentTermsText("");
                          }}
                          className="text-2xs text-primary hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Limpar texto
                        </button>
                      )}
                    </div>
                    <WaesyDocumentEditor
                      value={customPaymentTermsText}
                      onChange={(nextVal) => {
                        const plain = sanitizeRichTextToPlain(nextVal);
                        if (!plain) {
                          setIsTermsCustomized(false);
                          setCustomPaymentTermsText("");
                          return;
                        }
                        setIsTermsCustomized(true);
                        setCustomPaymentTermsText(plain);
                      }}
                      minHeightClass="min-h-28"
                      placeholder="Opcional: escreva observações livres sobre pagamento (deixe vazio para exibir apenas os meios e simulador acima)..."
                      variables={[
                        { key: "{{cliente_nome}}", label: "Passageiro" },
                        { key: "{{destino}}", label: "Destino" },
                        { key: "{{passageiros}}", label: "Passageiros" },
                        { key: "{{valor_total}}", label: "Valor Total" },
                        { key: "{{validade}}", label: "Validade" },
                        { key: "{{condicoes_pagamento}}", label: "Pagamento" },
                      ]}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/60 flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Settings className="size-3.5 text-primary shrink-0" />
                        <span>Precificação, Markup & Comissão</span>
                      </div>
                      <p className="text-2xs text-muted-foreground">
                        Modo {resolvedInternalPricing.fare_pricing_mode.toUpperCase()} · Final:{" "}
                        <strong className="text-foreground font-mono">
                          {formatMoney(effectiveClientTotalCents)}
                        </strong>
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStepTab("precificacao")}
                      className="h-11 shrink-0 text-xs font-semibold"
                    >
                      <BadgeDollarSign className="size-4 mr-2" />
                      <span>Configurar</span>
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-medium text-foreground">Observações / Condições Especiais</Label>
                    <Input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ex: Cotação sujeita a disponibilidade tarifária"
                      className="h-11 min-h-11 rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* Personalização de Design, Moeda e Validade */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg bg-muted/30 border border-border/60">
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-muted-foreground">Template Visual</Label>
                    <select
                      value={templateTheme}
                      onChange={(e) => setTemplateTheme(e.target.value)}
                      className="w-full h-11 rounded-lg bg-background border border-border px-2 text-xs text-foreground"
                    >
                      <option value="editorial-flat">Clean Apple</option>
                      <option value="dark-premium">Dark Luxo</option>
                      <option value="executivo-b2b">Executivo B2B</option>
                      <option value="landscape-presentation">Paisagem</option>
                      <option value="vertical-premium">Vertical Premium</option>
                      <option value="group-catalog">Catálogo Grupo</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-muted-foreground">Formato Canvas</Label>
                    <select
                      value={canvasFormat}
                      onChange={(e) => setCanvasFormat(e.target.value as ProposalCanvasFormat)}
                      className="w-full h-11 rounded-lg bg-background border border-border px-2 text-xs text-foreground"
                    >
                      <option value="a4-portrait">A4 Retrato</option>
                      <option value="a4-landscape">A4 Paisagem</option>
                      <option value="story-916">Story 9:16</option>
                      <option value="presentation-169">Slide 16:9</option>
                      <option value="letter-portrait">Carta (Letter)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-muted-foreground">Moeda</Label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-full h-11 rounded-lg bg-background border border-border px-2 text-xs text-foreground"
                    >
                      <option value="BRL">BRL (R$)</option>
                      <option value="USD">USD (US$)</option>
                      <option value="EUR">EUR (€)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-muted-foreground">Validade (Dias)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={60}
                      value={validUntilDays}
                      onChange={(e) => setValidUntilDays(Math.max(1, Number(e.target.value) || 7))}
                      className="h-11 rounded-lg text-xs font-mono"
                    />
                  </div>
                </div>

                {/* Resumo Financeiro Consolidado */}
                <div className="p-4 rounded-lg bg-card border border-border/60 space-y-3">
                  <div className="flex items-center justify-between border-b border-border/30 pb-2">
                    <span className="text-xs font-bold text-foreground">Resumo Consolidado da Proposta</span>
                    <Badge variant="outline" className="text-xs font-mono text-primary border-primary/30">
                      {calculation.totalPassengers} passageiros ({calculation.totalAdults} ADT + {calculation.totalChildren} CHD)
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="text-muted-foreground block text-2xs">Tarifa Base</span>
                      <span className="font-bold text-foreground">{formatMoney(calculation.grandBaseCents)}</span>
                    </div>

                    <div>
                      <span className="text-muted-foreground block text-2xs">Adicionais</span>
                      <span className="font-bold text-foreground">{formatMoney(calculation.grandAddonsCents)}</span>
                    </div>

                    <div>
                      <span className="text-muted-foreground block text-2xs">Total da Venda</span>
                      <span className="text-sm font-extrabold text-primary">{formatMoney(calculation.grandTotalCents)}</span>
                    </div>
                  </div>

                  <div className="p-3 rounded bg-muted/40 border border-border/40 text-2xs text-muted-foreground space-y-2">
                    {enableBoleto && (
                      <div>
                        <strong className="text-foreground">Opção Boleto:</strong>{" "}
                        {hasBoletoDownpayment
                          ? `Entrada de ${formatMoney(calculation.campaignSummary.boletoDownpaymentCents)} + ${Math.max(1, boletoInstallments - 1)}x de ${formatMoney(calculation.campaignSummary.boletoMonthlyInstallmentCents)}`
                          : `Até ${boletoInstallments}x de ${formatMoney(calculation.campaignSummary.boletoMonthlyInstallmentCents)} sem entrada (${firstBoletoDue})`}
                      </div>
                    )}
                    {enableCard && (
                      <div>
                        <strong className="text-foreground">Opção Cartão:</strong> Até {cardInstallments}x de{" "}
                        {formatMoney(calculation.campaignSummary.cardMonthlyInstallmentCents)} sem juros
                      </div>
                    )}
                    {enablePixDiscount && pixDiscountPct > 0 && (
                      <div>
                        <strong className="text-foreground">À Vista no Pix:</strong>{" "}
                        {formatMoney(Math.round(calculation.grandTotalCents * (1 - pixDiscountPct / 100)))}{" "}
                        ({pixDiscountPct}% off)
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-border/40 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Base Simulação CHD no Radar
                      </span>
                      <span className="text-2xs text-muted-foreground">
                        Opcional · Criança 2–11 anos (Aéreo + Transfer)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor={`${workspaceFieldId}-airfare-chd`} className="text-2xs text-muted-foreground">
                          Aéreo por Adulto (Promocional)
                        </Label>
                        <CurrencyField
                          id={`${workspaceFieldId}-airfare-chd`}
                          value={airfarePerAdultCents || undefined}
                          onChange={(v) => setAirfarePerAdultCents(v ?? 0)}
                          placeholder="0,00"
                          className="h-11 min-h-11 rounded-lg text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`${workspaceFieldId}-transfer-chd`} className="text-2xs text-muted-foreground">
                          Transfer por Adulto
                        </Label>
                        <CurrencyField
                          id={`${workspaceFieldId}-transfer-chd`}
                          value={transferPerAdultCents || undefined}
                          onChange={(v) => setTransferPerAdultCents(v ?? 0)}
                          placeholder="0,00"
                          className="h-11 min-h-11 rounded-lg text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {createdMatchedLeads.length > 0 && (
                    <div className="pt-3 border-t border-border/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-foreground">
                          Radar: {createdMatchedLeads.length} lead(s) compatível(is)
                        </span>
                        <Link
                          to="/workspace/turismo/oportunidades"
                          className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 min-h-11 px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                        >
                          <span>Abrir Radar</span>
                          <ArrowRight className="size-3.5" />
                        </Link>
                      </div>
                      <div className="space-y-2">
                        {createdMatchedLeads.slice(0, 3).map((ml, idx) => (
                          <div
                            key={`${ml.leadId || ml.fullName}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground truncate">{ml.fullName}</p>
                              <p className="text-2xs text-muted-foreground truncate">
                                Score {ml.matchScore}% · Estimado {formatMoney(ml.effectiveTotalCents)}
                                {ml.requiresChildRequote ? " · Recotar CHD" : ""}
                              </p>
                            </div>
                            <Badge variant="outline" className="text-2xs shrink-0">
                              {ml.historicalVerdict === "great_deal"
                                ? "Abaixo da média"
                                : ml.historicalVerdict === "above_market"
                                  ? "Acima da média"
                                  : "Compatível"}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ABA ESPECIAL: PRECIFICAÇÃO, MARKUP, COMISSÃO & DESCONTOS (INTERNA) */}
            {stepTab === "precificacao" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50">
                  <div className="flex items-center gap-2">
                    <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <BadgeDollarSign className="size-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-foreground">
                        Configurações de Precificação & Comissão
                      </h3>
                      <p className="text-2xs text-muted-foreground">
                        Cálculo automático sobre valor líquido antes das taxas, diluição de over e auditoria DRE.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStepTab("pagamento")}
                    className="h-11 text-xs font-semibold"
                  >
                    <span>Voltar para Valores & Políticas</span>
                  </Button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-medium text-foreground">Comissão da Agência (%)</Label>
                    <Badge variant="outline" className="text-2xs font-mono">
                      {isManagerOrOwner ? "Editável (Gestor)" : "Somente Leitura (Agente)"}
                    </Badge>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    disabled={!isManagerOrOwner}
                    readOnly={!isManagerOrOwner}
                    value={agencyCommissionPct}
                    onChange={(e) => {
                      if (!isManagerOrOwner) return;
                      setAgencyCommissionPct(Math.max(0, Math.min(100, Number(e.target.value))));
                    }}
                    title={
                      isManagerOrOwner
                        ? "Altere o percentual de comissão da agência para esta proposta"
                        : "Apenas gestores/proprietários podem alterar a taxa de comissão da agência"
                    }
                    className="h-11 min-h-11 rounded-lg text-xs font-mono font-bold disabled:opacity-80 disabled:cursor-not-allowed"
                  />
                  <div className="flex items-center justify-between text-2xs text-muted-foreground font-mono">
                    <span>Repasse Fornecedor: {Math.max(0, 100 - agencyCommissionPct)}%</span>
                    {myActiveTier && (() => {
                      const previewBreakdown = calculateTravelSaleCommissionBreakdown({
                        grossSaleCents: effectiveClientTotalCents,
                        operatorTablePriceCents: resolvedInternalPricing.operator_table_price_cents,
                        taxesAndFeesCents: resolvedInternalPricing.taxes_and_fees_cents,
                        baseCommissionPct:
                          resolvedInternalPricing.fare_pricing_mode === "net"
                            ? 0
                            : agencyCommissionPct,
                        farePricingMode: resolvedInternalPricing.fare_pricing_mode,
                        supplierNetCents: resolvedInternalPricing.supplier_net_cents,
                        agencyServiceFeeCents: resolvedInternalPricing.agency_service_fee_cents,
                        supplierFundedDiscountCents: resolvedInternalPricing.supplier_funded_discount_cents,
                        agencyFundedDiscountCents: resolvedInternalPricing.agency_funded_discount_cents,
                        agentFundedDiscountCents: resolvedInternalPricing.agent_funded_discount_cents,
                        cumulativeMonthlyGoalVolumeCents:
                          myCommissionSummary?.summary?.totalGrossCents || 0,
                        agentProfile: {
                          agentId: myCommissionSummary?.agent?.profileId || "me",
                          agentName: myCommissionSummary?.agent?.name || "Consultor",
                          goalEvaluationBasis:
                            (myCommissionSummary?.agent as any)?.goalEvaluationBasis || "gross_sale",
                          commissionCalculationBasis:
                            (myCommissionSummary?.agent as any)?.commissionCalculationBasis ||
                            "net_sale_plus_over",
                          baseCommissionPct: myActiveTier.basePct,
                          defaultOverCommissionPct: myActiveTier.overPct,
                          tiers: [],
                          payoutMode:
                            (myCommissionSummary?.agent as any)?.payoutMode || "off_payroll_award",
                          releaseTrigger:
                            (myCommissionSummary?.agent as any)?.releaseTrigger ||
                            "no_recebimento_operadora",
                        },
                      });
                      return (
                        <span>
                          Premiação Estimada ({previewBreakdown.appliedCommissionPct}% s/ Líq.):{" "}
                          {formatMoney(previewBreakdown.agentCommissionTotalCents)}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                <ProposalInternalPricingPanel
                  value={resolvedInternalPricing}
                  onChange={(next) => {
                    setInternalPricing(next);
                    if (isManagerOrOwner && next.embedded_commission_pct !== agencyCommissionPct) {
                      setAgencyCommissionPct(next.embedded_commission_pct);
                    }
                  }}
                  commercialPolicy={commercialPolicy}
                  isManagerOrOwner={Boolean(isManagerOrOwner)}
                  hideAgencyNetFromSeller={Boolean(
                    (myCommissionSummary?.agent as any)?.hideAgencyNetFromSeller,
                  )}
                  estimatedAgentCommissionCents={
                    myActiveTier
                      ? calculateTravelSaleCommissionBreakdown({
                          grossSaleCents: effectiveClientTotalCents,
                          operatorTablePriceCents: resolvedInternalPricing.operator_table_price_cents,
                          taxesAndFeesCents: resolvedInternalPricing.taxes_and_fees_cents,
                          baseCommissionPct:
                            resolvedInternalPricing.fare_pricing_mode === "net"
                              ? 0
                              : agencyCommissionPct,
                          farePricingMode: resolvedInternalPricing.fare_pricing_mode,
                          supplierNetCents: resolvedInternalPricing.supplier_net_cents,
                          agencyServiceFeeCents: resolvedInternalPricing.agency_service_fee_cents,
                          supplierFundedDiscountCents: resolvedInternalPricing.supplier_funded_discount_cents,
                          agencyFundedDiscountCents: resolvedInternalPricing.agency_funded_discount_cents,
                          agentFundedDiscountCents: resolvedInternalPricing.agent_funded_discount_cents,
                          cumulativeMonthlyGoalVolumeCents:
                            myCommissionSummary?.summary?.totalGrossCents || 0,
                          agentProfile: {
                            agentId: myCommissionSummary?.agent?.profileId || "me",
                            agentName: myCommissionSummary?.agent?.name || "Consultor",
                            goalEvaluationBasis:
                              (myCommissionSummary?.agent as any)?.goalEvaluationBasis || "gross_sale",
                            commissionCalculationBasis:
                              (myCommissionSummary?.agent as any)?.commissionCalculationBasis ||
                              "net_sale_plus_over",
                            baseCommissionPct: myActiveTier.basePct,
                            defaultOverCommissionPct: myActiveTier.overPct,
                            tiers: [],
                            payoutMode:
                              (myCommissionSummary?.agent as any)?.payoutMode || "off_payroll_award",
                            releaseTrigger:
                              (myCommissionSummary?.agent as any)?.releaseTrigger ||
                              "no_recebimento_operadora",
                          },
                        }).agentCommissionTotalCents
                      : undefined
                  }
                  onResetToItemsTotal={() => {
                    setInternalPricing(null);
                    toast.success("Precificação recalculada automaticamente a partir dos itens!");
                  }}
                />
              </div>
            )}
          </div>

          {/* ── DOCK LATERAL: RESUMO EM TEMPO REAL ── */}
            <div className="hidden xl:flex xl:col-span-4 min-w-0 min-h-0 h-full flex-col border-l border-border/50 bg-muted/20 p-5 overflow-y-auto scrollbar-waesy space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="size-4 text-primary" />
                  <span className="font-bold text-xs uppercase tracking-wide text-foreground">Seu Resumo</span>
                </div>
                <Badge variant="outline" className="text-2xs font-mono">
                  {currency}
                </Badge>
              </div>

              {proposalPets.length > 0 && (
                <div className="p-2 rounded-lg bg-primary/5 border border-primary/20 text-xs flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">Pets na Viagem</span>
                  <span className="text-primary font-medium">{formatTravelPetsSummary(proposalPets)}</span>
                </div>
              )}

              {/* Card Voo Ida/Volta */}
              {proposalFlights.length > 0 ? (
                <div className="p-3 rounded-lg bg-card border border-border/60 space-y-2">
                  <div className="flex items-center justify-between text-2xs font-bold text-primary">
                    <span className="flex items-center gap-2"><Plane className="size-3" /> Malha Aérea ({proposalFlights.length} trechos)</span>
                    <span className="text-muted-foreground font-normal">{proposalFlights[0].airline}</span>
                  </div>
                  {proposalFlights.map((fl, fIdx) => (
                    <div key={fl.id || fIdx} className="text-xs pt-1 border-t border-border/30 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono font-bold">{fl.origin_iata || fl.origin || "Origem"}</span>
                          <span className="text-muted-foreground mx-1">→</span>
                          <span className="font-mono font-bold">{fl.destination_iata || fl.destination || "Destino"}</span>
                          {Array.isArray(fl.connection_airports) && fl.connection_airports.length > 0 && (
                            <span className="text-2xs text-primary font-mono ml-2">
                              via {fl.connection_airports.join(", ")}
                            </span>
                          )}
                          <span className="text-2xs text-muted-foreground block">
                            {[fl.departure_date ? fl.departure_date.slice(0, 10).split("-").reverse().join("/") : null, fl.departure_time, fl.arrival_time ? `→ ${fl.arrival_date && fl.arrival_date !== fl.departure_date ? `${fl.arrival_date.slice(0, 10).split("-").reverse().join("/")} ` : ""}${fl.arrival_time}` : null].filter(Boolean).join(" ")}
                          </span>
                        </div>
                        <Badge variant="secondary" className="text-2xs shrink-0">{fl.baggage_included || "10kg"}</Badge>
                      </div>
                      {Array.isArray(fl.legs) && fl.legs.length > 1 && (
                        <div className="pl-2 border-l border-border/60 space-y-1 text-2xs text-muted-foreground">
                          {fl.legs.map((lg: any, lIdx: number) => (
                            <div key={lIdx} className="flex items-center justify-between gap-1 font-mono">
                              <span>{lg.from_iata} → {lg.to_iata}{lg.flight_number ? ` (${lg.flight_number})` : ""}</span>
                              <span>{lg.departure_time || ""}–{lg.arrival_time || ""}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-lg border border-dashed border-border/60 text-2xs text-muted-foreground flex items-center gap-2">
                  <Plane className="size-3.5 text-muted-foreground/60" />
                  <span>Nenhum voo configurado.</span>
                </div>
              )}

              {/* Card Hotel */}
              {(proposalHotels.length > 0 || bundleOptions[0]?.hotelName) ? (() => {
                const summaryHotels =
                  proposalHotels.length > 0
                    ? proposalHotels
                    : [{ hotel_name: bundleOptions[0].hotelName } as HotelDTO];
                const hotelStatus = resolveProposalHotelSummaryStatus(
                  summaryHotels,
                  departureDate,
                  returnDate,
                );
                return (
                  <div className="p-3 rounded-lg bg-card border border-border/60 space-y-1 text-xs">
                    <div className="flex items-center justify-between text-2xs font-bold text-primary">
                      <span className="flex items-center gap-2"><Building2 className="size-3" /> Hospedagem ({summaryHotels.length})</span>
                      <span className={`${hotelStatus.toneClassName} font-bold`}>{hotelStatus.label}</span>
                    </div>
                    {summaryHotels.map((h, i) => {
                      const displayHotelName = (h.hotel_name || "").trim() || "Nome não informado";
                      const dateRange = formatProposalHotelDateRange(
                        h.checkin_date || departureDate,
                        h.checkout_date || returnDate,
                      );
                      return (
                        <div key={i} className="space-y-1">
                          <p className={`font-bold truncate ${hotelStatus.hasNamedHotel && (h.hotel_name || "").trim() ? "text-foreground" : "text-muted-foreground italic"}`}>
                            {displayHotelName}
                          </p>
                          <p className="text-2xs text-muted-foreground">
                            {[
                              h.room_type || rooms[0]?.roomLabel,
                              h.board_basis,
                              dateRange,
                            ].filter(Boolean).join(" • ")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                );
              })() : (
                <div className="p-3 rounded-lg border border-dashed border-border/60 text-2xs text-muted-foreground flex items-center gap-2">
                  <Building2 className="size-3.5 text-muted-foreground/60" />
                  <span>Nenhum hotel selecionado.</span>
                </div>
              )}

              {/* Card Traslados */}
              {proposalTransfers.length > 0 ? (
                <div className="p-3 rounded-lg bg-card border border-border space-y-1 text-xs">
                  <div className="flex items-center justify-between text-2xs font-bold text-primary">
                    <span className="flex items-center gap-2"><Bus className="size-3" /> Traslados ({proposalTransfers.length})</span>
                  </div>
                  {proposalTransfers.map((t, idx) => (
                    <div key={t.id || idx} className="flex items-center justify-between gap-2 text-2xs">
                      <span className="font-semibold text-foreground truncate">{resolveTransferDisplayTitle(t as any, idx)}</span>
                      {Number(t.price_cents || 0) > 0 && (
                        <span className="font-mono text-muted-foreground shrink-0">{formatMoney(Number(t.price_cents))}</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Card Cruzeiros */}
              {proposalCruises.length > 0 ? (
                <div className="p-3 rounded-lg bg-card border border-border space-y-1 text-xs">
                  <div className="flex items-center justify-between text-2xs font-bold text-primary">
                    <span className="flex items-center gap-2"><Ship className="size-3" /> Cruzeiros ({proposalCruises.length})</span>
                  </div>
                  {proposalCruises.map((cr, idx) => (
                    <div key={cr.id || idx} className="flex items-center justify-between gap-2 text-2xs">
                      <span className="font-semibold text-foreground truncate">{cr.ship_name} ({cr.company})</span>
                      <span className="text-muted-foreground shrink-0">{cr.duration_nights || 3}N</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Card Passeios */}
              {proposalTours.length > 0 ? (
                <div className="p-3 rounded-lg bg-card border border-border space-y-1 text-xs">
                  <div className="flex items-center justify-between text-2xs font-bold text-primary">
                    <span className="flex items-center gap-2"><Compass className="size-3" /> Passeios ({proposalTours.length})</span>
                  </div>
                  {proposalTours.map((tour, idx) => (
                    <div key={tour.id || idx} className="flex items-center justify-between gap-2 text-2xs">
                      <span className="font-semibold text-foreground truncate">{tour.title}</span>
                      {Number(tour.price_cents || 0) > 0 && (
                        <span className="font-mono text-muted-foreground shrink-0">{formatMoney(Number(tour.price_cents))}</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Card Ingressos */}
              {proposalTickets.length > 0 ? (
                <div className="p-3 rounded-lg bg-card border border-border space-y-1 text-xs">
                  <div className="flex items-center justify-between text-2xs font-bold text-primary">
                    <span className="flex items-center gap-2"><Ticket className="size-3" /> Ingressos ({proposalTickets.length})</span>
                  </div>
                  {proposalTickets.map((tkt, idx) => (
                    <div key={tkt.id || idx} className="flex items-center justify-between gap-2 text-2xs">
                      <span className="font-semibold text-foreground truncate">{tkt.title || "Ingresso"}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Card Seguros */}
              {proposalInsurances.length > 0 ? (
                <div className="p-3 rounded-lg bg-card border border-border space-y-1 text-xs">
                  <div className="flex items-center justify-between text-2xs font-bold text-primary">
                    <span className="flex items-center gap-2"><ShieldCheck className="size-3" /> Seguros ({proposalInsurances.length})</span>
                  </div>
                  {proposalInsurances.map((ins, idx) => (
                    <div key={ins.id || idx} className="flex items-center justify-between gap-2 text-2xs">
                      <span className="font-semibold text-foreground truncate">{ins.provider} {ins.plan_name}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Card Carros */}
              {proposalCarRentals.length > 0 ? (
                <div className="p-3 rounded-lg bg-card border border-border space-y-1 text-xs">
                  <div className="flex items-center justify-between text-2xs font-bold text-primary">
                    <span className="flex items-center gap-2"><Car className="size-3" /> Carros ({proposalCarRentals.length})</span>
                  </div>
                  {proposalCarRentals.map((car, idx) => (
                    <div key={car.id || idx} className="flex items-center justify-between gap-2 text-2xs">
                      <span className="font-semibold text-foreground truncate">{car.company} · {car.category}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Card Inclusões */}
              {selectedInclusions.length > 0 && (
                <div className="p-3 rounded-lg bg-card border border-border space-y-2">
                  <span className="text-2xs font-bold text-muted-foreground block">Inclusões ({selectedInclusions.length}):</span>
                  <div className="flex flex-wrap gap-1">
                    {selectedInclusions.map((inc) => (
                      <span key={inc} className="text-2xs px-2 py-1 rounded-md bg-muted text-foreground border border-border">
                        {inc.split(" ")[0]} {inc.split(" ")[1] || ""}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Totalização Consolidada */}
              <div className="mt-auto pt-4 border-t border-border space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-muted-foreground flex items-center gap-2">
                    <span>Total da Proposta</span>
                    {lastOcrExtraction?.confidence_by_field &&
                      lastOcrExtraction.confidence_by_field.pricing < 0.6 && (
                        <Badge variant="outline" className="text-2xs bg-warning/10 text-warning-strong border-warning/30">
                          Revisar
                        </Badge>
                      )}
                  </span>
                  <span className="text-xl font-black font-mono text-foreground">{formatMoney(effectiveClientTotalCents)}</span>
                </div>
                <div className="flex items-baseline justify-between text-2xs text-muted-foreground">
                  <span>Por passageiro adulto ({calculation.totalAdults}x)</span>
                  <span className="font-mono font-semibold">{formatMoney(Math.round(effectiveClientTotalCents / Math.max(1, calculation.totalAdults)))}</span>
                </div>

                {/* Breakdown Financeiro (Taxas / Impostos / Câmbio quando presentes) */}
                {(taxesCents > 0 || feesCents > 0 || exchangeRate) && (
                  <div className="p-3 rounded-lg bg-card border border-border/60 space-y-1 text-2xs text-muted-foreground">
                    {taxesCents > 0 && (
                      <div className="flex justify-between">
                        <span>Taxas</span>
                        <span className="font-mono text-foreground">{formatMoney(taxesCents)}</span>
                      </div>
                    )}
                    {feesCents > 0 && (
                      <div className="flex justify-between">
                        <span>Impostos</span>
                        <span className="font-mono text-foreground">{formatMoney(feesCents)}</span>
                      </div>
                    )}
                    {exchangeRate && (
                      <div className="flex justify-between">
                        <span>Câmbio referência</span>
                        <span className="font-mono text-foreground">R$ {exchangeRate.toFixed(2).replace(".", ",")}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Condições de Pagamento */}
                {(enableCard || enableBoleto || enablePixDiscount) && (
                  <div className="p-3 rounded-lg bg-muted border border-border space-y-1 text-2xs text-muted-foreground">
                    {enableCard && (
                      <div className="flex justify-between">
                        <span>Cartão de Crédito</span>
                        <span className="font-bold text-foreground">Até {cardInstallments}x</span>
                      </div>
                    )}
                    {enableBoleto && (
                      <div className="flex justify-between">
                        <span>Boleto Bancário</span>
                        <span className="font-bold text-foreground">Até {boletoInstallments}x</span>
                      </div>
                    )}
                    {enablePixDiscount && (
                      <div className="flex justify-between font-bold text-foreground">
                        <span>À vista no PIX ({pixDiscountPct}% off)</span>
                        <span>{formatMoney(Math.round(effectiveClientTotalCents * (1 - pixDiscountPct / 100)))}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Opção de Criação Conjunta da Página Web Editorial */}
                <label className="flex items-center justify-between gap-2 p-3 rounded-lg border border-border bg-card cursor-pointer min-h-11">
                  <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Globe className="size-4 text-primary shrink-0" />
                    <span>Criar página web também</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={createWebPageToo}
                    onChange={(e) => setCreateWebPageToo(e.target.checked)}
                    className="size-4"
                  />
                </label>

                {/* Ações */}
                <div className="space-y-2 pt-2">
                  <Button
                    type="button"
                    onClick={() => saveProposalMutation.mutate({ openStudioAfterSave: true })}
                    disabled={saveProposalMutation.isPending}
                    className="w-full h-11 text-xs font-bold gap-2 bg-primary text-primary-foreground cursor-pointer"
                  >
                    {saveProposalMutation.isPending ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Layers className="size-4" />}
                    <span>Salvar & Abrir Studio</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => saveProposalMutation.mutate({ openStudioAfterSave: false })}
                    disabled={saveProposalMutation.isPending}
                    className="w-full h-11 text-xs font-semibold gap-2 border-border text-foreground hover:bg-muted cursor-pointer"
                  >
                    <Send className="size-4 text-primary" />
                    <span>Salvar & WhatsApp</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Rodapé de Ações com Toque 44px — pareado em xl:hidden com o dock hidden xl:flex (zero zona morta) */}
          <SheetFooter className="p-4 sm:px-6 sm:py-4 border-t border-border/40 shrink-0 bg-background flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:space-x-0">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
              {builderViewMode === "wizard" && stepTab !== "destino" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const idx = WIZARD_STEP_ORDER.indexOf(stepTab);
                    if (idx > 0) setStepTab(WIZARD_STEP_ORDER[idx - 1]);
                  }}
                  className="h-11 min-h-11 px-4 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Voltar
                </Button>
              )}

              {builderViewMode === "wizard" && stepTab !== WIZARD_STEP_ORDER[WIZARD_STEP_ORDER.length - 1] && (
                <Button
                  type="button"
                  onClick={() => {
                    const idx = WIZARD_STEP_ORDER.indexOf(stepTab);
                    if (idx >= 0 && idx < WIZARD_STEP_ORDER.length - 1) setStepTab(WIZARD_STEP_ORDER[idx + 1]);
                  }}
                  className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Próximo</span>
                  <ArrowRight className="size-4 shrink-0" />
                </Button>
              )}

              {builderViewMode === "quick_canvas" && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline" className="text-2xs font-mono">
                    {calculation.totalPassengers} passageiros ({calculation.totalAdults} ADT{calculation.totalChildren > 0 ? ` + ${calculation.totalChildren} CHD` : ""})
                  </Badge>
                  <span className="font-mono">
                    Total: <strong className="text-foreground">{formatMoney(effectiveGrandTotalCents)}</strong>
                  </span>
                </div>
              )}
            </div>

            {/* Ações primárias no rodapé visíveis em todo viewport < xl (mobile, tablet e telas comprimidas), evitando zona morta e duplicação com o dock xl */}
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end xl:hidden">
              <label className="inline-flex items-center gap-2 h-11 min-h-11 px-3 rounded-lg border border-border bg-card cursor-pointer text-xs font-semibold text-foreground focus-within:ring-2 focus-within:ring-ring">
                <input
                  type="checkbox"
                  checked={createWebPageToo}
                  onChange={(e) => setCreateWebPageToo(e.target.checked)}
                  className="size-4"
                />
                <Globe className="size-4 text-primary shrink-0" />
                <span>Criar página web</span>
              </label>

              <Button
                type="button"
                variant="outline"
                onClick={() => saveProposalMutation.mutate({ openStudioAfterSave: false })}
                disabled={saveProposalMutation.isPending}
                className="h-11 min-h-11 px-4 text-xs font-medium gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {saveProposalMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none shrink-0" />
                ) : (
                  <Send className="size-4 text-primary shrink-0" />
                )}
                <span>Salvar & WhatsApp</span>
              </Button>

              <Button
                type="button"
                onClick={() => saveProposalMutation.mutate({ openStudioAfterSave: true })}
                disabled={saveProposalMutation.isPending}
                className="h-11 min-h-11 px-4 text-xs font-bold gap-2 bg-primary text-primary-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {saveProposalMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none shrink-0" />
                ) : (
                  <Layers className="size-4 shrink-0" />
                )}
                <span>Salvar & Abrir Studio</span>
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Modal de Importação Rápida de Pacote / Roteiro do Catálogo */}
      <Dialog open={showCatalogModal} onOpenChange={setShowCatalogModal}>
        <DialogContent size="lg" className="max-h-screen flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-4 sm:p-6 border-b border-border/40 pb-3">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-lg bg-primary/10 text-primary">
                <Package className="size-4" />
              </span>
              <div>
                <DialogTitle className="text-base font-bold text-foreground">
                  Catálogo de Pacotes & Roteiros Prontos
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Selecione um roteiro ou pacote para preencher automaticamente voos, hotéis, inclusões, itinerário e preços na proposta.
                </DialogDescription>
              </div>
            </div>
            <div className="mt-3 relative">
              <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={catalogSearchQuery}
                onChange={(e) => setCatalogSearchQuery(e.target.value)}
                placeholder="Buscar por destino, roteiro, atração (ex: Gramado, Maceió, Paris, Disney)..."
                className="pl-9 h-11 text-xs rounded-lg"
              />
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {isLoadingCatalogItems ? (
              <div className="p-4 rounded-lg border border-border/50 bg-muted/20 text-xs text-muted-foreground flex items-center gap-2">
                <Loader2 className="size-4 animate-spin text-primary" />
                <span>Carregando pacotes e produtos do seu catálogo CMS...</span>
              </div>
            ) : filteredStoreCatalogItems.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Meu Catálogo CMS & Vitrine ({filteredStoreCatalogItems.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredStoreCatalogItems.map((item) => (
                    <div
                      key={`${item.origin}-${item.id}`}
                      className="p-4 rounded-xl border border-primary/30 bg-card hover:border-primary transition-colors flex flex-col justify-between space-y-2"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" className="text-2xs font-bold text-primary border-primary/30">
                            {item.origin === "experience"
                              ? "Excursão"
                              : item.origin === "product"
                                ? "Produto CMS"
                                : "Anúncio Vitrine"}
                          </Badge>
                          {item.durationLabel && (
                            <span className="text-2xs font-mono text-muted-foreground">
                              {item.durationLabel}
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-bold text-foreground line-clamp-1">
                          {item.title}
                        </h4>
                        <p className="text-2xs text-muted-foreground flex items-center gap-1">
                          <MapPin className="size-3 text-primary shrink-0" />
                          <span className="truncate">{item.destination || item.subtitle || "Item do catálogo"}</span>
                        </p>
                        {item.specsRows.length > 0 && (
                          <p className="text-3xs text-muted-foreground line-clamp-2 leading-relaxed">
                            {item.specsRows.slice(0, 3).map((s) => `${s.label}: ${s.value}`).join(" · ")}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-border/30 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-3xs text-muted-foreground block">Valor Base</span>
                          <span className="text-xs font-bold font-mono text-foreground">
                            {formatMoney(item.priceCents || 0)}
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleApplyStoreCatalogItem(item)}
                          className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Plus className="size-3" />
                          <span>Aplicar na Proposta</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-3">
              {filteredStoreCatalogItems.length > 0 && (
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                  Roteiros Modelos Prontos ({filteredCatalogPackages.length})
                </span>
              )}
              {filteredCatalogPackages.length === 0 && filteredStoreCatalogItems.length === 0 ? (
                <div className="p-8 text-center rounded-lg border border-dashed border-border/60 text-muted-foreground text-xs space-y-1">
                  <Package className="size-8 mx-auto opacity-40 mb-2" />
                  <p className="font-semibold text-foreground">Nenhum pacote encontrado para a busca.</p>
                  <p>Tente outro termo ou limpe a busca para ver todos os modelos.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredCatalogPackages.map((pkg) => (
                    <div
                      key={pkg.id}
                      className="p-4 rounded-xl border border-border/60 bg-card hover:border-primary/50 transition-colors flex flex-col justify-between space-y-2"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="outline" className="text-2xs font-bold text-primary border-primary/30">
                            {pkg.badge || "Pacote Completo"}
                          </Badge>
                          <span className="text-2xs font-mono text-muted-foreground">
                            {pkg.durationDays}D / {pkg.durationNights || pkg.durationDays - 1}N
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-foreground line-clamp-1">
                          {pkg.title}
                        </h4>
                        <p className="text-2xs text-muted-foreground flex items-center gap-1">
                          <MapPin className="size-3 text-primary shrink-0" />
                          <span>{pkg.destinationCity}</span>
                        </p>
                        {pkg.includes && pkg.includes.length > 0 && (
                          <p className="text-3xs text-muted-foreground line-clamp-2 leading-relaxed">
                            Inclui: {pkg.includes.slice(0, 3).join(", ")}{pkg.includes.length > 3 ? "..." : ""}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-border/30 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-3xs text-muted-foreground block">A partir de</span>
                          <span className="text-xs font-bold font-mono text-foreground">
                            {formatMoney(pkg.suggestedPriceCents || 0)}
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleApplyCatalogPackage(pkg)}
                          className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Plus className="size-3" />
                          <span>Aplicar na Proposta</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de Disparo WhatsApp Integrado */}
      {createdProposalForWhatsapp && (
        <ProposalShareWhatsappModal
          isOpen={Boolean(createdProposalForWhatsapp)}
          onClose={() => {
            setCreatedProposalForWhatsapp(null);
            setCreatedMatchedLeads([]);
            onOpenChange(false);
          }}
          proposal={createdProposalForWhatsapp}
          matchedLeads={createdMatchedLeads}
        />
      )}
    </>
  );
}
