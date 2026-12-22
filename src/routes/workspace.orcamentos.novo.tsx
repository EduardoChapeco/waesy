import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useRef } from "react";
import { PLATFORM_LOCATION } from "@/lib/brand.config";
import { notifyOnboardingProgressUpdated } from "@/lib/onboarding-sync";
import { ArrowLeft, Loader2, Plus, Trash2, User, Plane, Building2, MapPin, Calendar, DollarSign, FileSpreadsheet, CheckCircle2, ShieldCheck, Luggage, Clock, Car, Compass, ArrowRight, FileCheck2, Image as ImageIcon, FileText, Boxes, Wrench, Package, MessageCircle, Database, Copy, ChevronDown, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeBackButton } from "@/components/ui/native-back-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { WaesyDocumentEditor } from "@/components/studio/WaesyDocumentEditor";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyField } from "@/components/ui/currency-field";
import { DateField } from "@/components/ui/date-time-field";
import { NumericField } from "@/components/ui/numeric-field";
import { PageHeader } from "@/components/commerce/page-header";
import { ImageUpload } from "@/components/ui/image-upload";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  createTravelProposal,
  updateTravelProposal,
  listStoreCatalogItemsForProposal,
  type FlightSegmentDTO,
  type HotelOptionDTO,
  type ItineraryDayDTO,
  type PricingBreakdownDTO,
  type TourOptionDTO,
  type TransferDTO,
} from "@/services/travel-proposal.functions";
import {
  normalizeHotelsList,
  normalizeToursList,
  normalizeTransfersList,
  type ProposalWebPageDTO,
} from "@/lib/tourism/proposal-normalization";
import {
  formatFlightStopsSummary,
  getFlightStopsOptions,
  resolveFlightStopsCount,
  syncFlightConnectionDetails,
} from "@/lib/tourism/flight-connections";
import { createQuote, type QuoteItemInput } from "@/services/quotes.functions";
import { getStoreSettings } from "@/services/store.functions";
import { listCustomers, getLeadById } from "@/services/crm.functions";
import { listAdminProducts } from "@/services/admin-catalog.functions";
import {
  formatDynamicFieldLabel,
  getNicheContractBlueprint,
  normalizeCustomFieldMap,
  type UnifiedBridgeCatalogContext,
} from "@/lib/niches/unified-field-bridge";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";
import { normalizeProposalNicheId } from "@/lib/tourism/proposal-theme-palettes";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/document-validator";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { MasterCatalogSearchDialog } from "@/components/admin/catalog/master-catalog-search-dialog";
import { ServiceSearchDialog } from "@/components/admin/services/service-search-dialog";
import { CANONICAL_DESTINATIONS, type CanonicalDestination } from "@/lib/tourism/destinations-catalog";

export const Route = createFileRoute("/workspace/orcamentos/novo")({
 head: () => ({ meta: [{ title: "Novo Orçamento Comercial | Workspace Waesy" }] }),
 validateSearch: (
 search: Record<string, unknown>,
 ): {
 leadId?: string;
 dealId?: string;
 customerId?: string;
 mode?: "commercial" | "travelos";
 sourceListingId?: string;
 } => ({
 leadId: typeof search.leadId === "string" && search.leadId.trim() ? search.leadId.trim() : undefined,
 dealId: typeof search.dealId === "string" && search.dealId.trim() ? search.dealId.trim() : undefined,
 customerId: typeof search.customerId === "string" && search.customerId.trim() ? search.customerId.trim() : undefined,
 mode: search.mode === "travelos" ? "travelos" : search.mode === "commercial" ? "commercial" : undefined,
 sourceListingId:
 typeof search.sourceListingId === "string" && search.sourceListingId.trim()
 ? search.sourceListingId.trim()
 : undefined,
 }),
 loader: async () => {
 try {
 const store = await getStoreSettings().catch(() => null);
 return { store };
 } catch (err) {
 console.error("[loader:workspace.orcamentos.novo] Unhandled loader error:", err);
 return { store: null };
 }
 },
 component: NovoOrcamentoRouterPage,
});

function NovoOrcamentoRouterPage() {
 const { store } = ((Route.useLoaderData?.() as any) || {});
 const search = Route.useSearch();
 const storeNicheHint =
 (store as any)?.niche_id ||
 (store as any)?.niche ||
 (store as any)?.segment ||
 (store as any)?.settings?.niche ||
 "general_deal";
 const blueprint = getNicheContractBlueprint(storeNicheHint);
 const isTourism = blueprint.isTourism;

 const [activeMode, setActiveMode] = useState<"commercial" | "travelos">(
 search.mode === "travelos" && isTourism ? "travelos" : "commercial",
 );

  return (
    <div className="space-y-6 w-full px-0 sm:px-0">
      {isTourism && (
        <div className="w-full flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-4 border-b border-border/60">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Compass className="size-4 text-primary shrink-0" />
            <span>Formato da Proposta</span>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/60 text-xs w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveMode("commercial")}
              className={cn(
                "flex-1 sm:flex-initial focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                "px-4 py-2 rounded-lg font-semibold text-xs transition-colors duration-200 cursor-pointer min-h-11 sm:min-h-9",
                activeMode === "commercial"
                  ? "bg-background text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Produtos e Serviços
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("travelos")}
              className={cn(
                "flex-1 sm:flex-initial focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                "px-4 py-2 rounded-lg font-semibold text-xs transition-colors duration-200 cursor-pointer flex items-center justify-center gap-2 min-h-11 sm:min-h-9",
                activeMode === "travelos"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Plane className="size-3.5" />
              <span>Roteiro de Viagem</span>
            </button>
          </div>
        </div>
      )}

 {activeMode === "travelos" ? (
 <NovoOrcamentoTravelosPage
 leadId={search.leadId}
 dealId={search.dealId}
 prefillListingId={search.sourceListingId}
 />
 ) : (
 <NovoOrcamentoComercialUniversalPage
 store={store}
 leadId={search.leadId}
 dealId={search.dealId}
 prefillCustomerId={search.customerId}
 prefillListingId={search.sourceListingId}
 />
 )}
 </div>
 );
}

function NovoOrcamentoTravelosPage({
 leadId,
 dealId,
 prefillListingId,
}: {
 leadId?: string;
 dealId?: string;
 prefillListingId?: string;
}) {
 const navigate = useNavigate();
 const [activeTab, setActiveTab] = useState<"geral" | "voos" | "hospedagem" | "roteiro" | "financeiro">("geral");
 const [isSubmitting, setIsSubmitting] = useState(false);
 const [linkedListingId, setLinkedListingId] = useState<string | undefined>(prefillListingId);
 const [linkedListingOrigin, setLinkedListingOrigin] = useState<"product" | "classified" | "experience" | undefined>(undefined);
 const [transfers, setTransfers] = useState<TransferDTO[]>([]);
 const [tours, setTours] = useState<TourOptionDTO[]>([]);
 const [importedWebPageConfig, setImportedWebPageConfig] = useState<ProposalWebPageDTO | null>(null);
 const [customFieldEntries, setCustomFieldEntries] = useState<Array<{ key: string; value: string }>>([]);
 const [newTravelCustomKey, setNewTravelCustomKey] = useState("");
 const [newTravelCustomVal, setNewTravelCustomVal] = useState("");
 const [isCmsCatalogOpen, setIsCmsCatalogOpen] = useState(false);
 const [cmsCatalogSearch, setCmsCatalogSearch] = useState("");

 const { data: hydratedLead } = useQuery({
 queryKey: ["orcamento-novo-lead", leadId],
 queryFn: () => getLeadById({ data: { leadId: leadId! } }),
 enabled: Boolean(leadId),
 staleTime: 60_000,
 });

 const { data: cmsCatalogItems = [], isLoading: isLoadingCmsCatalog } = useQuery({
 queryKey: ["orcamento-novo-cms-catalog"],
 queryFn: () => listStoreCatalogItemsForProposal(),
 staleTime: 60_000,
 });

 // 1. Dados Principais da Proposta / Cliente
 const [proposalData, setProposalData] = useState({
 title: "",
 subtitle: "",
 clientName: "",
 clientWhatsapp: "",
 clientEmail: "",
 destinationCity: "",
 travelStartDate: "",
 travelEndDate: "",
 adultsCount: 2,
 childrenCount: 0,
 coverImageUrl: "",
 });

 // Origem & Destino Canônico
 const [selectedCanonicalDest, setSelectedCanonicalDest] = useState<CanonicalDestination | null>(null);
 const [originCity, setOriginCity] = useState("");
 const [originIata, setOriginIata] = useState("");
 const [destinationIata, setDestinationIata] = useState("");

 // 2. Trechos Aéreos (Flight Segments)
 const [flights, setFlights] = useState<FlightSegmentDTO[]>([]);

 // 3. Hotéis e Resorts
 const [hotels, setHotels] = useState<HotelOptionDTO[]>([]);

 // 4. Roteiro Dia a Dia (Itinerário)
 const [itinerary, setItinerary] = useState<ItineraryDayDTO[]>([]);
 const [itineraryEditorView, setItineraryEditorView] = useState<"table" | "cards">("table");

 // 5. Precificação & Condições Financeiras (Integer Cents)
 const [currency, setCurrency] = useState<"BRL" | "USD" | "EUR">("BRL");
 const [exchangeRate, setExchangeRate] = useState<number>(0);
 const [costPerPersonCents, setCostPerPersonCents] = useState<number>(0);
 const [markupPercent, setMarkupPercent] = useState<number>(0);
 const [boardingTaxCents, setBoardingTaxCents] = useState<number>(0);
 const [discountCents, setDiscountCents] = useState<number>(0);
 const [maxInstallments, setMaxInstallments] = useState<number>(1);
 const [validUntilDays, setValidUntilDays] = useState<number>(3);

 // 6. Distribuição de Quartos
 const [roomDistribution, setRoomDistribution] = useState<string>("");

 // Cálculos Automáticos
 const totalPax = Math.max(1, proposalData.adultsCount + proposalData.childrenCount);
 const basePriceCents = Math.round(costPerPersonCents * (1 + markupPercent / 100)) * totalPax;
 const totalPriceCents = Math.max(0, basePriceCents + (boardingTaxCents * totalPax) - discountCents);
 const installmentValueCents = Math.round(totalPriceCents / maxInstallments);

 // Inclusos e Não Inclusos
 const [includesText, setIncludesText] = useState(
 "• Passagens aéreas ida e volta com bagagem despachada\n• Hospedagem com regime All-Inclusive\n• Traslados privativos Aeroporto / Hotel / Aeroporto\n• Seguro viagem internacional completo com cobertura médica\n• Suporte 24h da agência via WhatsApp durante toda a viagem"
 );
 const [excludesText, setExcludesText] = useState(
 "• Despesas de caráter pessoal e passeios opcionais não citados\n• Taxas turísticas governamentais locais pagas no destino"
 );

 const applyCmsCatalogToTravelos = (item: UnifiedBridgeCatalogContext) => {
   setLinkedListingId(item.id);
   setLinkedListingOrigin(item.origin);
   if (item.originCity) setOriginCity(item.originCity);
   if (item.priceCents > 0) setCostPerPersonCents(item.priceCents);

   setProposalData((prev) => ({
     ...prev,
     title: item.title || prev.title,
     subtitle: item.description ? item.description.slice(0, 140) : prev.subtitle,
     destinationCity: item.destination || prev.destinationCity,
     coverImageUrl: item.heroImageUrl || prev.coverImageUrl,
     travelStartDate: item.departureDate ? String(item.departureDate).split("T")[0] : prev.travelStartDate,
     travelEndDate: item.returnDate ? String(item.returnDate).split("T")[0] : prev.travelEndDate,
   }));

   if (Array.isArray(item.includes) && item.includes.length > 0) {
     setIncludesText(item.includes.map((inc: string) => `• ${inc}`).join("\n"));
   }
   if (Array.isArray(item.excludes) && item.excludes.length > 0) {
     setExcludesText(item.excludes.map((exc: string) => `• ${exc}`).join("\n"));
   }
   if (Array.isArray(item.itinerary) && item.itinerary.length > 0) {
     setItinerary(
       item.itinerary.map((d: any, idx: number) => {
         const singleImg = d.image_url || d.imageUrl || undefined;
         const dayImages = Array.isArray(d.images) && d.images.length > 0
           ? d.images.filter(Boolean)
           : singleImg
             ? [singleImg]
             : [];
         return {
           id: crypto.randomUUID(),
           day_number: Number(d.day) || idx + 1,
           title: d.title || `Dia ${idx + 1}`,
           description: d.description || "",
           location: d.location || undefined,
           image_url: singleImg || dayImages[0],
           images: dayImages,
           media: Array.isArray(d.media) ? d.media : undefined,
           video_url: d.videoUrl || d.video_url || undefined,
           included_meals: Array.isArray(d.included_meals)
             ? d.included_meals
             : Array.isArray(d.meals)
               ? d.meals
               : d.meals
                 ? [String(d.meals)]
                 : [],
         };
       }),
     );
   }
   const sourceHotels =
     Array.isArray(item.hotels) && item.hotels.length > 0
       ? item.hotels
       : Array.isArray(item.lodgings)
         ? item.lodgings
         : [];
   if (sourceHotels.length > 0) {
     setHotels(
       normalizeHotelsList(
         sourceHotels.map((h: any) => ({
           id: h.id || crypto.randomUUID(),
           hotel_name: h.hotel_name || h.hotelName || h.name || "Hospedagem",
           destination: h.destination || h.city || h.location || item.destination || "",
           room_type: h.room_type || h.roomType || "Suíte Standard",
           board_basis: h.board_basis || h.boardBasis || h.meal_plan || "breakfast",
           checkin_date: h.checkin_date || h.check_in || undefined,
           checkout_date: h.checkout_date || h.check_out || undefined,
           nights_count: Number(h.nights_count || 3),
           image_url: h.image_url || h.featured_image_url || undefined,
           images: Array.isArray(h.images) ? h.images : Array.isArray(h.photos) ? h.photos : undefined,
           media: Array.isArray(h.media) ? h.media : undefined,
         })),
       ) as HotelOptionDTO[],
     );
   }
   if (Array.isArray(item.transfers) && item.transfers.length > 0) {
     setTransfers(normalizeTransfersList(item.transfers) as TransferDTO[]);
   }
   if (Array.isArray(item.tours) && item.tours.length > 0) {
     setTours(normalizeToursList(item.tours) as TourOptionDTO[]);
   }
   if (item.webPageConfig) {
     setImportedWebPageConfig(item.webPageConfig);
   }
   if (Array.isArray(item.flights) && item.flights.length > 0) {
     setFlights(
       item.flights.map((f: any) => {
         const conns = Array.isArray(f.connection_airports) ? f.connection_airports : undefined;
         const stops = resolveFlightStopsCount(f);
         const wait = f.connection_wait || f.layover_duration || undefined;
         const totalDur = f.total_duration || f.duration || undefined;
         return {
           id: f.id || crypto.randomUUID(),
           type: f.type === "return" || f.leg === "volta" ? "return" : "outbound",
           leg: f.leg || (f.type === "return" ? "volta" : "ida"),
           airline_name: f.airline_name || f.airline || "Companhia Aérea",
           flight_number: f.flight_number || undefined,
           origin_iata: f.origin_iata || originIata,
           origin_city: f.origin_city || item.originCity || originCity,
           destination_iata: f.destination_iata || destinationIata,
           destination_city: f.destination_city || item.destination || "",
           departure_time: f.departure_time || undefined,
           arrival_time: f.arrival_time || undefined,
           baggage_included: f.baggage_included || "1x 23kg",
           cabin_class: (f as any).cabin_class || "Econômica",
           stops,
           stops_count: stops,
           ...(conns && conns.length > 0 ? { connection_airports: conns } : {}),
           ...(wait ? { connection_wait: wait, layover_duration: wait } : {}),
           ...(totalDur ? { total_duration: totalDur, duration: totalDur } : {}),
         };
       }),
     );
   }

   const mergedEntriesMap = normalizeCustomFieldMap({
     ...Object.fromEntries(customFieldEntries.filter((e) => e.key).map((e) => [e.key, e.value])),
     ...item.rawAttributes,
     ...(item.nicheId ? { proposal_niche: normalizeProposalNicheId(item.nicheId) } : {}),
     ...(item.boardingRequirements ? { boarding_requirements: item.boardingRequirements } : {}),
     ...(item.cancellationPolicy ? { cancellation_policy: item.cancellationPolicy } : {}),
     ...(item.transportType ? { transport_type: item.transportType } : {}),
   });
   setCustomFieldEntries(
     Object.entries(mergedEntriesMap).map(([key, val]) => ({
       key,
       value: String(val),
     })),
   );
   setIsCmsCatalogOpen(false);
   toast.success(`"${item.title}" importado do Catálogo CMS!`);
 };

 useEffect(() => {
   const lead = (hydratedLead as any)?.lead;
   if (!lead) return;
   const leadCf = normalizeCustomFieldMap(lead.custom_fields || {});
   setProposalData((prev) => ({
     ...prev,
     title: prev.title || lead.title || (lead.destination ? `Pacote ${lead.destination}` : prev.title),
     clientName: prev.clientName || lead.full_name || "",
     clientWhatsapp: prev.clientWhatsapp || lead.phone || "",
     clientEmail: prev.clientEmail || lead.email || "",
     destinationCity: prev.destinationCity || lead.destination || lead.destination_of_interest || "",
     adultsCount: lead.pax_count ? Math.max(1, Number(lead.pax_count)) : prev.adultsCount,
   }));
   if (lead.estimated_value_cents && costPerPersonCents === 0) {
     const pax = Math.max(1, Number(lead.pax_count || proposalData.adultsCount || 1));
     setCostPerPersonCents(Math.round(Number(lead.estimated_value_cents) / pax));
   }
   if (lead.source_listing_id) setLinkedListingId(lead.source_listing_id);
   if (Object.keys(leadCf).length > 0) {
     setCustomFieldEntries((prev) => {
       if (prev.length > 0) return prev;
       return Object.entries(leadCf).map(([key, val]) => ({ key, value: String(val) }));
     });
   }
 }, [hydratedLead]);

 useEffect(() => {
   if (!prefillListingId || !Array.isArray(cmsCatalogItems) || cmsCatalogItems.length === 0) return;
   const match = (cmsCatalogItems as UnifiedBridgeCatalogContext[]).find(
     (it) => it.id === prefillListingId,
   );
   if (match && !proposalData.title) {
     applyCmsCatalogToTravelos(match);
   }
 }, [prefillListingId, cmsCatalogItems]);

 // Seleção Inteligente de Destino Canônico
 const handleSelectCanonicalDestination = (dest: CanonicalDestination) => {
 setSelectedCanonicalDest(dest);
 setDestinationIata(dest.iata);
 setProposalData((prev) => ({
 ...prev,
 destinationCity: dest.name,
 coverImageUrl: dest.coverImage,
 title: prev.title || `Pacote Completo: ${dest.name}`,
 subtitle: prev.subtitle || `Melhor temporada: ${dest.bestSeason} • Gastronomia e Lazer`,
 }));

 // Se não houver voos, cria automaticamente ida e volta canônica
 if (flights.length === 0) {
 setFlights([
 {
 id: crypto.randomUUID(),
 type: "outbound",
 airline_name: "Azul Linhas Aéreas",
 origin_iata: originIata,
 origin_city: originCity,
 destination_iata: dest.iata,
 destination_city: dest.city,
 departure_time: "08:30",
 arrival_time: "13:45",
 baggage_included: "1x 23kg despachada + 1x 10kg mão",
 cabin_class: "Econômica",
 stops_count: 1,
 },
 {
 id: crypto.randomUUID(),
 type: "return",
 airline_name: "Azul Linhas Aéreas",
 origin_iata: dest.iata,
 origin_city: dest.city,
 destination_iata: originIata,
 destination_city: originCity,
 departure_time: "15:20",
 arrival_time: "20:30",
 baggage_included: "1x 23kg despachada + 1x 10kg mão",
 cabin_class: "Econômica",
 stops_count: 1,
 },
 ]);
 }

 // Se não houver itinerário, gera dias com os destaques reais do destino
 if (itinerary.length === 0 && dest.highlights.length > 0) {
 handleGenerateItineraryFromDestination(dest);
 }
 };

 // Geração Automática de Roteiro Canônico
 const handleGenerateItineraryFromDestination = (targetDest?: CanonicalDestination) => {
 const dest = targetDest || selectedCanonicalDest;
 if (!dest) {
 toast.error("Selecione um destino primeiro para gerar o roteiro.");
 return;
 }

 const generatedDays: ItineraryDayDTO[] = [
 {
 id: crypto.randomUUID(),
 day_number: 1,
 title: `Dia 1 — Chegada em ${dest.city} & Recepção`,
 description: `Desembarque no aeroporto (${dest.iata}), transfer privativo até a hospedagem e check-in. Restante do dia livre para aclimatação e jantar de boas-vindas com especialidade local (${dest.gastronomyTip}).`,
 included_meals: ["Jantar de Boas-Vindas"],
 },
 ...dest.highlights.slice(0, 4).map((hl, i) => ({
 id: crypto.randomUUID(),
 day_number: i + 2,
 title: `Dia ${i + 2} — ${hl}`,
 description: `Passeio guiado e dia dedicado a explorar ${hl}. Experiência imersiva no destino com guia credenciado e paradas para fotos e culinária típica.`,
 included_meals: ["Café da Manhã"],
 })),
 {
 id: crypto.randomUUID(),
 day_number: Math.min(dest.highlights.length + 2, 6),
 title: `Dia ${Math.min(dest.highlights.length + 2, 6)} — Check-out & Voo de Retorno`,
 description: `Café da manhã na hospedagem, transfer in/out até o aeroporto (${dest.iata}) e embarque no voo com destino a ${originCity} (${originIata}).`,
 included_meals: ["Café da Manhã"],
 },
 ];

 setItinerary(generatedDays);
 toast.success(`Roteiro com ${generatedDays.length} dias gerado com base em ${dest.name}!`);
 };

 // Ações de Adição e Remoção
 const handleAddFlight = () => {
 const isOutbound = flights.length % 2 === 0;
 setFlights((prev) => [
 ...prev,
 {
 id: crypto.randomUUID(),
 type: isOutbound ? "outbound" : "return",
 airline_name: "Azul Linhas Aéreas",
 origin_iata: isOutbound ? originIata : (destinationIata || "DEST"),
 origin_city: isOutbound ? originCity : (proposalData.destinationCity || "Destino"),
 destination_iata: isOutbound ? (destinationIata || "DEST") : originIata,
 destination_city: isOutbound ? (proposalData.destinationCity || "Destino") : originCity,
 departure_time: isOutbound ? "08:30" : "16:00",
 arrival_time: isOutbound ? "13:45" : "21:15",
 baggage_included: "1x 23kg despachada + 1x 10kg mão",
 cabin_class: "Econômica",
 stops_count: 1,
 },
 ]);
 };

 const handleAddHotel = () => {
 setHotels((prev) => [
 ...prev,
 {
 id: crypto.randomUUID(),
 hotel_name: "",
 stars: undefined,
 room_type: "",
 board_basis: "",
 checkin_date: "",
 checkout_date: "",
 nights_count: 0,
 amenities: [],
 },
 ]);
 };

 const handleAddItineraryDay = () => {
 setItinerary((prev) => [
 ...prev,
 {
 id: crypto.randomUUID(),
 day_number: prev.length + 1,
 title: `Dia ${prev.length + 1} — Exploração & Lazer`,
 description: "Dia dedicado a passeios guiados, gastronomia local e compras.",
 included_meals: ["Café da Manhã"],
 },
 ]);
 };

 // Submissão & Criação no Banco
 const handleSaveProposal = async (openStudio: boolean = true) => {
 if (!proposalData.clientName.trim() || !proposalData.clientWhatsapp.trim()) {
 toast.error("Preencha o Nome e WhatsApp do Cliente.");
 setActiveTab("geral");
 return;
 }

 setIsSubmitting(true);
 try {
 const compiledCustomFields = normalizeCustomFieldMap({
 ...(originCity ? { origin_city: originCity } : {}),
 ...(originIata ? { origin_iata: originIata } : {}),
 ...(destinationIata ? { destination_iata: destinationIata } : {}),
 ...(roomDistribution ? { room_distribution: roomDistribution } : {}),
 ...(dealId ? { deal_id: dealId } : {}),
 ...Object.fromEntries(customFieldEntries.filter((e) => e.key.trim() && e.value.trim()).map((e) => [e.key.trim(), e.value.trim()])),
 });

 // 1. Cria a proposta/orçamento no banco
 const res = await createTravelProposal({
 data: {
 leadId: leadId || undefined,
 sourceListingId: linkedListingId || undefined,
 sourceListingOrigin: linkedListingOrigin || undefined,
 customFields: compiledCustomFields,
 clientName: proposalData.clientName,
 clientWhatsapp: proposalData.clientWhatsapp,
 clientEmail: proposalData.clientEmail || undefined,
 title: proposalData.title,
 destinationCity: proposalData.destinationCity || "Destino Especial",
 createWebPage: openStudio || Boolean(importedWebPageConfig),
 webPageConfig: importedWebPageConfig || undefined,
 },
 });

 if (!res?.id) throw new Error("Falha ao gerar ID do orçamento");

 // 2. Atualiza todos os dados detalhados (voos, hotéis, roteiro, financeiro)
 const validUntilDate = new Date();
 validUntilDate.setDate(validUntilDate.getDate() + validUntilDays);

 await updateTravelProposal({
 data: {
 id: res.id,
 patch: {
 title: proposalData.title,
 subtitle: proposalData.subtitle,
 cover_image_url: proposalData.coverImageUrl,
 client_name: proposalData.clientName,
 client_whatsapp: proposalData.clientWhatsapp,
 client_email: proposalData.clientEmail || null,
 destination_city: proposalData.destinationCity,
 travel_start_date: proposalData.travelStartDate || null,
 travel_end_date: proposalData.travelEndDate || null,
 adults_count: proposalData.adultsCount,
 children_count: proposalData.childrenCount,
 flights,
 hotels,
 transfers,
 tours,
 itinerary,
 rooms: [
   {
     id: "room-1",
     roomNumber: 1,
     roomType: roomDistribution || "Casal",
     adults: proposalData.adultsCount,
     children: proposalData.childrenCount,
     childrenAges: [],
     price_cents: totalPriceCents,
     price_per_person_cents: Math.round(totalPriceCents / Math.max(1, totalPax)),
   },
 ],
 includes: includesText.split("\n").filter((l) => l.trim().length > 0),
 excludes: excludesText.split("\n").filter((l) => l.trim().length > 0),
 pricing: {
 currency,
 base_price_cents: basePriceCents,
 boarding_tax_cents: boardingTaxCents * totalPax,
 other_taxes_cents: 0,
 discount_cents: discountCents,
 total_price_cents: totalPriceCents,
 custom_fields: compiledCustomFields,
 installments_options: [
 {
 installments_count: maxInstallments,
 installment_value_cents: installmentValueCents,
 method: "credit_card",
 has_interest: false,
 },
 {
 installments_count: 1,
 installment_value_cents: Math.round(totalPriceCents * 0.95),
 method: "pix",
 has_interest: false,
 },
 ],
 },
 valid_until: validUntilDate.toISOString(),
 status: "draft",
 },
 },
 });

 toast.success(
 openStudio
 ? "Proposta visual criada! Abrindo Studio..."
 : "Rascunho da proposta salvo! Abrindo visualização...",
 );

 navigate({
 to: "/workspace/turismo/propostas/$id",
 params: { id: res.id },
 });
 } catch (err: any) {
 toast.error(err.message || "Erro ao salvar proposta.");
 } finally {
 setIsSubmitting(false);
 }
 };

 return (
 <div className="flex flex-col gap-6 w-full">
 {/* Topo / Breadcrumb & Ações */}
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
 <div className="flex items-center gap-3">
 <Button asChild variant="ghost" size="icon" className="rounded-lg size-9 min-h-11 sm:min-h-0 min-w-11 sm:min-w-0">
 <Link to="/workspace/orcamentos">
 <ArrowLeft className="size-4" />
 </Link>
 </Button>
 <div className="space-y-1">
 <h1 className="text-xl sm:text-2xl font-semibold text-foreground tracking-tight">
 Novo Orçamento
 </h1>
 <p className="text-xs text-muted-foreground font-mono tabular-nums">
 Total: {formatMoney(totalPriceCents)}
 </p>
 </div>
 </div>

 <div className="flex flex-wrap items-center gap-2">
 <Button
 type="button"
 onClick={() => setIsCmsCatalogOpen(true)}
 variant="outline"
 className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
 >
 <Database className="size-3.5 text-primary" />
 <span>Importar do Catálogo</span>
 </Button>
 <Button
 onClick={() => handleSaveProposal(false)}
 disabled={isSubmitting}
 variant="outline"
 className="h-10 rounded-lg text-xs font-bold gap-2 min-h-11 sm:min-h-0"
 >
 <span>Salvar Rascunho</span>
 </Button>
 <Button
 onClick={() => handleSaveProposal(true)}
 disabled={isSubmitting}
 className="h-10 rounded-lg text-xs font-bold gap-2 bg-primary text-primary-foreground  cursor-pointer min-h-11 sm:min-h-0"
 >
 <FileSpreadsheet className="size-4" />
 <span>Salvar e Abrir Lâmina Visual</span>
 <ArrowRight className="size-4" />
 </Button>
 </div>
 </div>

 {/* Abas do Construtor Travelos */}
 <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)} className="w-full space-y-6">
 <TabsList className="waesy-tab-strip items-center justify-start gap-2 w-full max-w-full min-w-0 p-1 bg-muted/60 rounded-lg h-12">
 <TabsTrigger value="geral" className="rounded-lg font-bold text-xs gap-2 whitespace-nowrap shrink-0 px-4 h-10">
 <User className="size-3.5" />
 <span>1. Cliente e Destino</span>
 </TabsTrigger>
 <TabsTrigger value="voos" className="rounded-lg font-bold text-xs gap-2 whitespace-nowrap shrink-0 px-4 h-10">
 <Plane className="size-3.5" />
 <span>2. Aéreo & Voos ({flights.length})</span>
 </TabsTrigger>
 <TabsTrigger value="hospedagem" className="rounded-lg font-bold text-xs gap-2 whitespace-nowrap shrink-0 px-4 h-10">
 <Building2 className="size-3.5" />
 <span>3. Hotéis ({hotels.length})</span>
 </TabsTrigger>
 <TabsTrigger value="roteiro" className="rounded-lg font-bold text-xs gap-2 whitespace-nowrap shrink-0 px-4 h-10">
 <Compass className="size-3.5" />
 <span>4. Roteiro Dia a Dia ({itinerary.length})</span>
 </TabsTrigger>
 <TabsTrigger value="financeiro" className="rounded-lg font-bold text-xs gap-2 whitespace-nowrap shrink-0 px-4 h-10">
 <DollarSign className="size-3.5" />
 <span>5. Financeiro e Lâmina</span>
 </TabsTrigger>
 </TabsList>

 {/* ─── ABA 1: CLIENTE & DESTINO ─── */}
 <TabsContent value="geral" className="space-y-6">
 <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
 {/* Bloco Cliente */}
 <div className="p-6 rounded-lg bg-card border border-border/80 space-y-4">
 <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
 <User className="size-4 text-primary" />
 <span>Passageiro Principal / Contratante</span>
 </h3>
 <div className="space-y-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Nome Completo *</Label>
 <Input
 value={proposalData.clientName}
 onChange={(e) => setProposalData({ ...proposalData, clientName: e.target.value })}
 placeholder="Ex: Carlos Eduardo Silva"
 className="h-10 rounded-lg text-xs"
 required
 />
 </div>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">WhatsApp / Celular *</Label>
 <Input
 type="tel"
                      inputMode="tel"
                      value={proposalData.clientWhatsapp}
                      onChange={(e) => setProposalData({ ...proposalData, clientWhatsapp: formatPhone(e.target.value) })}
                      placeholder="Ex: (11) 99999-8888"
                      className="h-10 rounded-lg text-xs font-mono"
                      required
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">E-mail (Opcional)</Label>
 <Input
 type="email"
 value={proposalData.clientEmail}
 onChange={(e) => setProposalData({ ...proposalData, clientEmail: e.target.value })}
 placeholder="cliente@email.com"
 className="h-10 rounded-lg text-xs"
 />
 </div>
 </div>
 </div>
 </div>

 {/* Bloco Destino e Datas */}
 <div className="p-6 rounded-lg bg-card border border-border/80 space-y-4">
 <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
 <MapPin className="size-4 text-primary" />
 <span>Destino e Configuração da Viagem</span>
 </h3>
 <div className="space-y-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Título da Proposta *</Label>
 <Input
 value={proposalData.title}
 onChange={(e) => setProposalData({ ...proposalData, title: e.target.value })}
 placeholder="Ex: Férias em Cancún & Riviera Maya All-Inclusive"
 className="h-10 rounded-lg text-xs font-bold"
 />
 </div>
 <div className="space-y-2">
 <div className="flex items-center justify-between">
 <Label className="text-xs font-bold">Cidade / Destino Principal *</Label>
 {destinationIata && (
 <Badge variant="outline" className="text-xs font-mono text-primary border-primary/30 font-bold">
  Gateway: {destinationIata}
 </Badge>
 )}
 </div>
 <Input
 value={proposalData.destinationCity}
 onChange={(e) => {
 const val = e.target.value;
 setProposalData({ ...proposalData, destinationCity: val });
 const match = CANONICAL_DESTINATIONS.find(
 (d) => d.name.toLowerCase() === val.toLowerCase() || d.city.toLowerCase() === val.toLowerCase()
 );
 if (match) handleSelectCanonicalDestination(match);
 }}
 placeholder="Ex: Maceió & Maragogi, AL ou Cancún"
 className="h-10 rounded-lg text-xs font-bold"
 required
 />

 {/* Chips Rápidos do Catálogo Canônico */}
 <div className="space-y-1 pt-1">
 <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
 Destinos Populares (1 Toque com Voos & Roteiro):
 </span>
 <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto no-scrollbar pr-1">
 {CANONICAL_DESTINATIONS.slice(0, 12).map((dest) => (
 <button
 key={dest.id}
 type="button"
 onClick={() => handleSelectCanonicalDestination(dest)}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "text-xs font-medium px-3 py-1 rounded-lg border transition-colors duration-200 cursor-pointer flex items-center gap-2",
 destinationIata === dest.iata || proposalData.destinationCity === dest.name
 ? "bg-primary text-primary-foreground border-primary font-bold shadow-2xs"
 : "bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground border-border/60"
 )}
 >
 <span>{dest.name}</span>
 <span
 className={cn(
 "text-xs font-mono font-black px-1 rounded",
 destinationIata === dest.iata || proposalData.destinationCity === dest.name
 ? "bg-card text-foreground"
 : "bg-muted text-foreground"
 )}
 >
 {dest.iata}
 </span>
 </button>
 ))}
 </div>
 </div>

 {/* Card Inteligente do Destino */}
 {selectedCanonicalDest && (
 <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 space-y-2 mt-2 animate-in fade-in duration-150">
 <div className="flex items-center gap-3">
 <img
 src={selectedCanonicalDest.coverImage}
 alt={selectedCanonicalDest.name}
 className="size-10 rounded-lg object-cover border border-border/60 shrink-0"
 />
 <div className="min-w-0 flex-1">
 <div className="flex items-center gap-2">
 <h4 className="text-xs font-bold text-foreground truncate">{selectedCanonicalDest.name}</h4>
 <Badge variant="secondary" className="text-xs font-mono font-bold bg-primary/10 text-primary">
 {selectedCanonicalDest.iata} • {selectedCanonicalDest.state}
 </Badge>
 </div>
 <p className="text-xs text-primary font-medium">
  <strong>Melhor época:</strong> {selectedCanonicalDest.bestSeason}
 </p>
 <p className="text-xs text-muted-foreground line-clamp-1">
  {selectedCanonicalDest.gastronomyTip}
 </p>
 </div>
 </div>
 </div>
 )}
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Foto de Capa da Proposta de Viagem</Label>
 <ImageUpload
 value={proposalData.coverImageUrl}
 onChange={(url) => setProposalData({ ...proposalData, coverImageUrl: url })}
 onRemove={() => setProposalData({ ...proposalData, coverImageUrl: "" })}
 bucket="cms-media"
 aspectPreset="widescreen"
 helperText="Foto panorâmica de capa da proposta que o cliente verá (16:9)"
 />
 </div>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Data de Ida</Label>
 <DateField
 value={proposalData.travelStartDate}
 onChange={(val) => setProposalData({ ...proposalData, travelStartDate: val })}
 className="h-11 rounded-lg text-xs font-mono"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Data de Retorno</Label>
 <DateField
 value={proposalData.travelEndDate}
 onChange={(val) => setProposalData({ ...proposalData, travelEndDate: val })}
 min={proposalData.travelStartDate || undefined}
 className="h-11 rounded-lg text-xs font-mono"
 />
 </div>
 </div>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Adultos (Pagantes)</Label>
 <NumericField
 min={1}
 fallbackValue={1}
 value={proposalData.adultsCount}
 onChange={(val) => setProposalData({ ...proposalData, adultsCount: val })}
 className="h-11 rounded-lg text-xs font-mono"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Crianças (CHD)</Label>
 <Input
 type="number"
 min={0}
 value={proposalData.childrenCount}
 onChange={(e) => setProposalData({ ...proposalData, childrenCount: Number(e.target.value) || 0 })}
 className="h-10 rounded-lg text-xs font-mono"
 />
 </div>
 </div>

 {/* Campos Personalizados & Regras CMS */}
 <div className="pt-4 border-t border-border/60 space-y-3">
 <div className="flex items-center justify-between">
 <Label className="text-xs font-bold text-foreground">Campos Personalizados & Regras CMS</Label>
 <Badge variant="outline" className="text-xs font-mono">{customFieldEntries.length}</Badge>
 </div>
 {customFieldEntries.length > 0 && (
 <div className="space-y-2">
 {customFieldEntries.map((entry, idx) => (
 <div key={`${entry.key}-${idx}`} className="flex items-center gap-2">
 <Input
 value={entry.key}
 onChange={(e) => {
 const val = e.target.value;
 setCustomFieldEntries((prev) => prev.map((it, i) => (i === idx ? { ...it, key: val } : it)));
 }}
 placeholder="Campo"
 className="h-9 text-xs font-mono flex-1"
 />
 <Input
 value={entry.value}
 onChange={(e) => {
 const val = e.target.value;
 setCustomFieldEntries((prev) => prev.map((it, i) => (i === idx ? { ...it, value: val } : it)));
 }}
 placeholder="Valor"
 className="h-9 text-xs flex-1"
 />
 <Button
 type="button"
 variant="ghost"
 size="icon"
 onClick={() => setCustomFieldEntries((prev) => prev.filter((_, i) => i !== idx))}
 className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive shrink-0"
 >
 <Trash2 className="size-3.5" />
 </Button>
 </div>
 ))}
 </div>
 )}
 <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
 <Input
 value={newTravelCustomKey}
 onChange={(e) => setNewTravelCustomKey(e.target.value)}
 placeholder="Novo campo (ex: Embarque / Visto)"
 className="h-11 text-xs flex-1"
 />
 <Input
 value={newTravelCustomVal}
 onChange={(e) => setNewTravelCustomVal(e.target.value)}
 placeholder="Valor"
 className="h-11 text-xs flex-1"
 />
 <Button
 type="button"
 variant="outline"
 onClick={() => {
 if (!newTravelCustomKey.trim() || !newTravelCustomVal.trim()) return;
 setCustomFieldEntries((prev) => [
 ...prev,
 { key: newTravelCustomKey.trim(), value: newTravelCustomVal.trim() },
 ]);
 setNewTravelCustomKey("");
 setNewTravelCustomVal("");
 }}
 className="h-11 min-h-11 px-4 text-xs font-bold rounded-lg shrink-0"
 >
 <Plus className="size-3.5 mr-1" />
 Adicionar
 </Button>
 </div>
 </div>
 </div>
 </div>
 </div>
 </TabsContent>

 {/* ─── ABA 2: VOOS & AÉREO ─── */}
 <TabsContent value="voos" className="space-y-4">
 <div className="flex items-center justify-between">
 <div>
 <h3 className="text-base font-bold text-foreground">Malha Aérea e Trechos de Voo</h3>
 <p className="text-xs text-muted-foreground">Adicione voos de ida, volta e conexões com horários e bagagem inclusa.</p>
 </div>
 <Button onClick={handleAddFlight} variant="outline" size="sm" className="rounded-lg text-xs font-bold gap-2">
 <Plus className="size-3.5" />
 <span>Adicionar Trecho</span>
 </Button>
 </div>

 {flights.map((flight, idx) => (
 <div key={flight.id} className="p-5 rounded-lg bg-card border border-border/80 space-y-4">
 <div className="flex items-center justify-between border-b border-border/60 pb-3">
 <div className="flex items-center gap-2">
 <Badge variant="secondary" className="text-xs font-bold px-2 py-1 rounded-lg">
 Trecho {idx + 1}: {flight.type === "outbound" ? "Ida" : flight.type === "return" ? "Volta" : "Interno"}
 </Badge>
 <span className="text-xs font-bold text-foreground">{flight.airline_name}</span>
 </div>
 {flights.length > 1 && (
 <Button
 onClick={() => setFlights((prev) => prev.filter((f) => f.id !== flight.id))}
 variant="ghost"
 size="icon"
 className="size-8 text-destructive hover:bg-destructive/10 rounded-lg min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 >
 <Trash2 className="size-3.5" />
 </Button>
 )}
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Cia Aérea</Label>
 <Input
 value={flight.airline_name}
 onChange={(e) => {
 const val = e.target.value;
 setFlights((prev) => prev.map((f) => (f.id === flight.id ? { ...f, airline_name: val } : f)));
 }}
 placeholder="LATAM / Gol / Azul / TAP"
 className="h-9 rounded-lg text-xs"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Nº do Voo</Label>
 <Input
 value={flight.flight_number || ""}
 onChange={(e) => {
 const val = e.target.value;
 setFlights((prev) => prev.map((f) => (f.id === flight.id ? { ...f, flight_number: val } : f)));
 }}
 placeholder="LA8100"
 className="h-9 rounded-lg text-xs font-mono"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Origem (IATA / Cidade)</Label>
 <Input
 value={`${flight.origin_iata} - ${flight.origin_city}`}
 onChange={(e) => {
 const [iata, city] = e.target.value.split("-");
 setFlights((prev) =>
 prev.map((f) =>
 f.id === flight.id ? { ...f, origin_iata: (iata || "").trim(), origin_city: (city || "").trim() } : f
 )
 );
 }}
 placeholder="GRU - São Paulo"
 className="h-9 rounded-lg text-xs"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Destino (IATA / Cidade)</Label>
 <Input
 value={`${flight.destination_iata} - ${flight.destination_city}`}
 onChange={(e) => {
 const [iata, city] = e.target.value.split("-");
 setFlights((prev) =>
 prev.map((f) =>
 f.id === flight.id ? { ...f, destination_iata: (iata || "").trim(), destination_city: (city || "").trim() } : f
 )
 );
 }}
 placeholder="CUN - Cancún"
 className="h-9 rounded-lg text-xs"
 />
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Horário de Partida e Chegada</Label>
 <div className="flex items-center gap-2">
 <Input
 value={flight.departure_time}
 onChange={(e) => {
 const val = e.target.value;
 setFlights((prev) => prev.map((f) => (f.id === flight.id ? { ...f, departure_time: val } : f)));
 }}
 placeholder="08:30"
 className="h-9 rounded-lg text-xs font-mono"
 />
 <span></span>
 <Input
 value={flight.arrival_time}
 onChange={(e) => {
 const val = e.target.value;
 setFlights((prev) => prev.map((f) => (f.id === flight.id ? { ...f, arrival_time: val } : f)));
 }}
 placeholder="14:45"
 className="h-9 rounded-lg text-xs font-mono"
 />
 </div>
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Franquia de Bagagem</Label>
 <Input
 value={typeof flight.baggage_included === "string" ? flight.baggage_included : flight.baggage_included ? "Inclusa" : ""}
 onChange={(e) => {
 const val = e.target.value;
 setFlights((prev) => prev.map((f) => (f.id === flight.id ? { ...f, baggage_included: val } : f)));
 }}
 placeholder="1x 23kg despachada + 10kg mão"
 className="h-9 rounded-lg text-xs"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Classe da Cabine</Label>
 <Select
 value={flight.cabin_class || "Econômica"}
 onValueChange={(val) =>
 setFlights((prev) => prev.map((f) => (f.id === flight.id ? { ...f, cabin_class: val } : f)))
 }
 >
 <SelectTrigger className="h-9 rounded-lg text-xs">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="Econômica">Econômica</SelectItem>
 <SelectItem value="Premium Economy">Premium Economy</SelectItem>
 <SelectItem value="Executiva (Business)">Executiva (Business)</SelectItem>
 <SelectItem value="Primeira Classe">Primeira Classe</SelectItem>
 </SelectContent>
 </Select>
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Paradas / Conexões</Label>
 <Select
   value={String(resolveFlightStopsCount(flight))}
   onValueChange={(val) => {
     const nextStops = Math.max(0, Number(val) || 0);
     setFlights((prev) =>
       prev.map((f) =>
         f.id === flight.id
           ? {
               ...f,
               stops_count: nextStops,
               stops: nextStops,
               ...(nextStops === 0
                 ? { connection_airports: [], connection_details: [], connection_wait: "", layover_duration: "", legs: undefined }
                 : {}),
             }
           : f,
       ),
     );
   }}
 >
   <SelectTrigger className="h-9 rounded-lg text-xs">
     <SelectValue />
   </SelectTrigger>
   <SelectContent>
     {getFlightStopsOptions(resolveFlightStopsCount(flight)).map((opt) => (
       <SelectItem key={opt.value} value={String(opt.value)}>
         {opt.label}
       </SelectItem>
     ))}
   </SelectContent>
 </Select>
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Conexões (IATA)</Label>
 <Input
   value={Array.isArray(flight.connection_airports) ? flight.connection_airports.join(", ") : ""}
   onChange={(e) => {
     const parsed = e.target.value
       .split(/[,;/\s]+/)
       .map((c) => c.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
       .filter((c) => c.length === 3);
     setFlights((prev) =>
       prev.map((f) => {
         if (f.id !== flight.id) return f;
         const nextStops = parsed.length > 0 ? Math.max(parsed.length, resolveFlightStopsCount(f)) : resolveFlightStopsCount(f);
         return {
           ...f,
           connection_airports: parsed,
           connection_details: syncFlightConnectionDetails(parsed, f.connection_details, f.connection_wait || f.layover_duration),
           stops_count: nextStops,
           stops: nextStops,
         };
       }),
     );
   }}
   placeholder="Ex: GRU ou VCP, REC"
   className="h-9 rounded-lg text-xs font-mono uppercase"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Tempo de Conexão</Label>
 <Input
   value={flight.connection_wait || flight.layover_duration || ""}
   onChange={(e) => {
     const wait = e.target.value;
     setFlights((prev) =>
       prev.map((f) =>
         f.id === flight.id
           ? {
               ...f,
               connection_wait: wait,
               layover_duration: wait,
               connection_details: Array.isArray(f.connection_details) && f.connection_details.length > 0
                 ? f.connection_details.map((d, dIdx) => (dIdx === 0 ? { ...d, layover_duration: wait } : d))
                 : f.connection_details,
             }
           : f,
       ),
     );
   }}
   placeholder="Ex: 1h 45m"
   className="h-9 rounded-lg text-xs"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Duração Total</Label>
 <Input
   value={flight.total_duration || flight.duration || ""}
   onChange={(e) => {
     const dur = e.target.value;
     setFlights((prev) =>
       prev.map((f) => (f.id === flight.id ? { ...f, total_duration: dur, duration: dur } : f)),
     );
   }}
   placeholder="Ex: 6h 40m"
   className="h-9 rounded-lg text-xs"
 />
 </div>
 </div>
 </div>
 ))}
 </TabsContent>

 {/* ─── ABA 3: HOSPEDAGEM ─── */}
 <TabsContent value="hospedagem" className="space-y-4">
 <div className="flex items-center justify-between">
 <div>
 <h3 className="text-base font-bold text-foreground">Hospedagem, Resorts e Hotéis</h3>
 <p className="text-xs text-muted-foreground">Cadastre as opções de hotel com regime de alimentação e noites.</p>
 </div>
 <Button onClick={handleAddHotel} variant="outline" size="sm" className="rounded-lg text-xs font-bold gap-2">
 <Plus className="size-3.5" />
 <span>Adicionar Hotel</span>
 </Button>
 </div>

 {hotels.map((hotel, idx) => (
 <div key={hotel.id} className="p-5 rounded-lg bg-card border border-border/80 space-y-4">
 <div className="flex items-center justify-between border-b border-border/60 pb-3">
 <div className="flex items-center gap-2">
 <Badge variant="secondary" className="text-xs font-bold px-2 py-1 rounded-lg">
 Opção {idx + 1}
 </Badge>
 <span className="text-xs font-bold text-foreground">{hotel.hotel_name || "Hospedagem"}</span>
 {hotel.stars ? <span className="inline-flex items-center gap-1 text-xs text-warning-strong">{hotel.stars}<Star className="size-3 fill-current" /></span> : null}
 </div>
 {hotels.length > 1 && (
 <Button
 onClick={() => setHotels((prev) => prev.filter((h) => h.id !== hotel.id))}
 variant="ghost"
 size="icon"
 className="size-8 text-destructive hover:bg-destructive/10 rounded-lg min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 >
 <Trash2 className="size-3.5" />
 </Button>
 )}
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Nome do Hotel / Resort</Label>
 <Input
 value={hotel.hotel_name}
 onChange={(e) => {
 const val = e.target.value;
 setHotels((prev) => prev.map((h) => (h.id === hotel.id ? { ...h, hotel_name: val } : h)));
 }}
 placeholder="Ex: Hard Rock Hotel Cancún"
 className="h-9 rounded-lg text-xs font-bold"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Tipo de Quarto / Acomodação</Label>
 <Input
 value={hotel.room_type}
 onChange={(e) => {
 const val = e.target.value;
 setHotels((prev) => prev.map((h) => (h.id === hotel.id ? { ...h, room_type: val } : h)));
 }}
 placeholder="Ex: Deluxe Vista Mar King"
 className="h-9 rounded-lg text-xs"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Regime de Alimentação</Label>
 <Select
 value={hotel.board_basis}
 onValueChange={(val: any) =>
 setHotels((prev) => prev.map((h) => (h.id === hotel.id ? { ...h, board_basis: val } : h)))
 }
 >
 <SelectTrigger className="h-9 rounded-lg text-xs">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="all_inclusive">All-Inclusive (Tudo Incluso)</SelectItem>
 <SelectItem value="breakfast">Café da Manhã Incluso</SelectItem>
 <SelectItem value="half_board">Meia Pensão (Café + Jantar)</SelectItem>
 <SelectItem value="full_board">Pensão Completa (Café + Almoço + Jantar)</SelectItem>
 <SelectItem value="none">Apenas Hospedagem</SelectItem>
 </SelectContent>
 </Select>
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Foto de Capa do Hotel</Label>
 <ImageUpload
 value={hotel.image_url}
 onChange={(url) => setHotels((prev) => prev.map((h) => (h.id === hotel.id ? { ...h, image_url: url } : h)))}
 onRemove={() => setHotels((prev) => prev.map((h) => (h.id === hotel.id ? { ...h, image_url: "" } : h)))}
 bucket="cms-media"
 aspectPreset="widescreen"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Número de Noites</Label>
 <NumericField
 min={1}
 fallbackValue={1}
 value={hotel.nights_count}
 onChange={(val) => {
 setHotels((prev) => prev.map((h) => (h.id === hotel.id ? { ...h, nights_count: val } : h)));
 }}
 className="h-11 rounded-lg text-xs font-mono"
 />
 </div>
 </div>
 </div>
 ))}
 </TabsContent>

 {/* ─── ABA 4: ROTEIRO DIA A DIA ─── */}
 <TabsContent value="roteiro" className="space-y-4">
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div>
 <h3 className="text-base font-bold text-foreground">Roteiro da Viagem</h3>
 <p className="text-xs text-muted-foreground">Monte o cronograma diário em tabela avançada ou cartões com fotos.</p>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/60 shrink-0">
 <button
 type="button"
 onClick={() => setItineraryEditorView("table")}
 className={cn(
 "px-3 h-11 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
 itineraryEditorView === "table" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground",
 )}
 >
 Tabela
 </button>
 <button
 type="button"
 onClick={() => setItineraryEditorView("cards")}
 className={cn(
 "px-3 h-11 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
 itineraryEditorView === "cards" ? "bg-background text-foreground shadow-2xs" : "text-muted-foreground",
 )}
 >
 Cards
 </button>
 </div>
 {selectedCanonicalDest && (
 <Button
 type="button"
 onClick={() => handleGenerateItineraryFromDestination()}
 size="sm"
 className="rounded-lg text-xs font-bold gap-2 bg-primary/10 text-primary hover:bg-primary/20 border border-primary/20 cursor-pointer"
 >
 <Compass className="size-3.5" />
 <span>Gerar Roteiro Sugerido ({selectedCanonicalDest.name})</span>
 </Button>
 )}
 <Button onClick={handleAddItineraryDay} variant="outline" size="sm" className="rounded-lg text-xs font-bold gap-2">
 <Plus className="size-3.5" />
 <span>Adicionar Dia</span>
 </Button>
 </div>
 </div>

 {itineraryEditorView === "table" ? (
 <div className="overflow-x-auto scroll-area-table rounded-lg border border-border bg-card">
 <table className="w-full text-xs text-left border-collapse">
 <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase tracking-wider">
 <tr>
 <th className="px-3 py-3 font-semibold whitespace-nowrap w-20">Dia</th>
 <th className="px-3 py-3 font-semibold min-w-52">Título do Dia</th>
 <th className="px-3 py-3 font-semibold min-w-64">Descrição / Atividades</th>
 <th className="px-3 py-3 font-semibold text-right w-28">Ações</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-border/60">
 {itinerary.map((day, idx) => (
 <tr key={day.id} className="align-top hover:bg-muted/20">
 <td className="px-3 py-3 whitespace-nowrap">
 <Badge variant="outline" className="text-xs font-mono font-bold">
 Dia {idx + 1}
 </Badge>
 </td>
 <td className="px-3 py-3">
 <Input
 value={day.title}
 onChange={(e) => {
 const val = e.target.value;
 setItinerary((prev) => prev.map((d) => (d.id === day.id ? { ...d, title: val } : d)));
 }}
 placeholder="Ex: Chegada & City Tour"
 className="h-9 rounded-lg text-xs font-semibold"
 />
 </td>
 <td className="px-3 py-3">
 <Textarea
 value={day.description}
 onChange={(e) => {
 const val = e.target.value;
 setItinerary((prev) => prev.map((d) => (d.id === day.id ? { ...d, description: val } : d)));
 }}
 placeholder="Horários, paradas, atividades e dicas..."
 className="rounded-lg text-xs min-h-14"
 />
 </td>
 <td className="px-3 py-3 text-right whitespace-nowrap">
 <div className="inline-flex items-center gap-1">
 <Button
 type="button"
 variant="ghost"
 size="icon"
 disabled={idx === 0}
 aria-label={`Mover Dia ${idx + 1} para cima`}
 onClick={() =>
 setItinerary((prev) => {
 const next = [...prev];
 [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
 return next;
 })
 }
 className="size-11 rounded-lg"
 >
 ↑
 </Button>
 <Button
 type="button"
 variant="ghost"
 size="icon"
 disabled={idx === itinerary.length - 1}
 aria-label={`Mover Dia ${idx + 1} para baixo`}
 onClick={() =>
 setItinerary((prev) => {
 const next = [...prev];
 [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
 return next;
 })
 }
 className="size-11 rounded-lg"
 >
 ↓
 </Button>
 {itinerary.length > 1 && (
 <Button
 type="button"
 onClick={() => setItinerary((prev) => prev.filter((d) => d.id !== day.id))}
 variant="ghost"
 size="icon"
 aria-label={`Remover Dia ${idx + 1}`}
 className="size-11 text-destructive hover:bg-destructive/10 rounded-lg"
 >
 <Trash2 className="size-3.5" />
 </Button>
 )}
 </div>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 ) : (
 <div className="space-y-3">
 {itinerary.map((day, idx) => (
 <div key={day.id} className="p-5 rounded-lg bg-card border border-border/80 space-y-3">
 <div className="flex items-center justify-between border-b border-border/60 pb-3">
 <Badge variant="outline" className="text-xs font-bold px-2 py-1 rounded-lg border-primary/30 text-primary bg-primary/10">
 Dia {idx + 1}
 </Badge>
 {itinerary.length > 1 && (
 <Button
 onClick={() => setItinerary((prev) => prev.filter((d) => d.id !== day.id))}
 variant="ghost"
 size="icon"
 className="size-8 text-destructive hover:bg-destructive/10 rounded-lg min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 >
 <Trash2 className="size-3.5" />
 </Button>
 )}
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Título do Dia</Label>
 <Input
 value={day.title}
 onChange={(e) => {
 const val = e.target.value;
 setItinerary((prev) => prev.map((d) => (d.id === day.id ? { ...d, title: val } : d)));
 }}
 placeholder="Ex: Passeio em Chichén Itzá & Cenotes Sagrados"
 className="h-9 rounded-lg text-xs font-bold"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Foto de Destaque da Atração</Label>
 <ImageUpload
 value={day.image_url}
 onChange={(url) =>
   setItinerary((prev) =>
     prev.map((d) =>
       d.id === day.id
         ? {
             ...d,
             image_url: url,
             images: Array.from(new Set([url, ...(Array.isArray(d.images) ? d.images.filter(Boolean) : [])])),
           }
         : d,
     ),
   )
 }
 onRemove={() =>
   setItinerary((prev) =>
     prev.map((d) =>
       d.id === day.id
         ? {
             ...d,
             image_url: "",
             images: Array.isArray(d.images) ? d.images.filter((img) => img !== day.image_url) : [],
           }
         : d,
     ),
   )
 }
 bucket="cms-media"
 aspectPreset="widescreen"
 />
 </div>
 </div>

 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground/75 font-bold">Descrição da Experiência</Label>
 <Textarea
 value={day.description}
 onChange={(e) => {
 const val = e.target.value;
 setItinerary((prev) => prev.map((d) => (d.id === day.id ? { ...d, description: val } : d)));
 }}
 placeholder="Descreva as atividades, horários de saída, paradas e dicas..."
 className="rounded-lg text-xs min-h-16"
 />
 </div>
 </div>
 ))}
 </div>
 )}
 </TabsContent>

 {/* ─── ABA 5: FINANCEIRO & LÂMINA ─── */}
 <TabsContent value="financeiro" className="space-y-6">
 <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
 {/* Bloco de Valores e Margem */}
 <div className="p-6 rounded-lg bg-card border border-border/80 space-y-4">
 <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
 <DollarSign className="size-4 text-emerald-600" />
 <span>Composição de Custos e Margem de Lucro</span>
 </h3>

 <div className="space-y-3">
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Moeda Base</Label>
 <Select value={currency} onValueChange={(val: any) => setCurrency(val)}>
 <SelectTrigger className="h-10 rounded-lg text-xs font-bold">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="BRL">Real Brasileiro (BRL R$)</SelectItem>
 <SelectItem value="USD">Dólar Americano (USD $)</SelectItem>
 <SelectItem value="EUR">Euro (EUR €)</SelectItem>
 </SelectContent>
 </Select>
 </div>
 {currency !== "BRL" && (
 <div className="space-y-2">
 <Label className="text-xs font-bold">Câmbio Travado</Label>
 <NumericField
 min={0.01}
 step={0.01}
 allowDecimal
 precision={4}
 fallbackValue={1}
 value={exchangeRate}
 onChange={setExchangeRate}
 className="h-11 rounded-lg text-xs font-mono"
 />
 </div>
 )}
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Custo / Pessoa (R$)</Label>
 <CurrencyField
 entryMode="free"
 value={costPerPersonCents}
 onChange={(val) => setCostPerPersonCents(val ?? 0)}
 className="h-11 rounded-lg text-xs font-mono font-bold"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Margem / Markup (%)</Label>
 <NumericField
 min={0}
 step={0.5}
 allowDecimal
 precision={2}
 fallbackValue={0}
 suffix="%"
 value={markupPercent}
 onChange={setMarkupPercent}
 className="h-11 rounded-lg text-xs font-mono font-bold text-emerald-600"
 />
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Taxas de Embarque / Pessoa</Label>
 <CurrencyField
 entryMode="free"
 value={boardingTaxCents}
 onChange={(val) => setBoardingTaxCents(val ?? 0)}
 className="h-11 rounded-lg text-xs font-mono"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Desconto Geral (R$)</Label>
 <CurrencyField
 entryMode="free"
 value={discountCents}
 onChange={(val) => setDiscountCents(val ?? 0)}
 className="h-11 rounded-lg text-xs font-mono text-destructive"
 />
 </div>
 </div>

 <div className="p-4 rounded-lg bg-muted/50 border border-border/50 space-y-2 text-xs">
 <div className="flex justify-between">
 <span className="text-muted-foreground">Passageiros:</span>
 <span className="font-bold">{totalPax} pessoa(s)</span>
 </div>
 <div className="flex justify-between">
 <span className="text-muted-foreground">Valor por Passageiro:</span>
 <span className="font-bold">{formatMoney(Math.round(totalPriceCents / totalPax))}</span>
 </div>
 <div className="flex justify-between text-sm font-black pt-2 border-t border-border/60">
 <span className="text-foreground">Total do Pacote:</span>
 <span className="text-primary">{formatMoney(totalPriceCents)}</span>
 </div>
 <div className="flex justify-between text-xs text-muted-foreground/75 text-muted-foreground">
 <span>Opção Parcelada:</span>
 <span className="font-mono">{maxInstallments}x de {formatMoney(installmentValueCents)} sem juros</span>
 </div>
 </div>
 </div>
 </div>

 {/* Inclusos e Condições */}
 <div className="p-6 rounded-lg bg-card border border-border/80 space-y-4">
 <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
 <FileCheck2 className="size-4 text-primary" />
 <span>Itens Inclusos e Termos</span>
 </h3>

 <div className="space-y-3">
 <div className="space-y-2">
 <Label className="text-xs font-bold">Itens Inclusos no Pacote</Label>
 <Textarea
 value={includesText}
 onChange={(e) => setIncludesText(e.target.value)}
 className="rounded-lg text-xs min-h-24 font-mono leading-relaxed"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Itens Não Inclusos</Label>
 <Textarea
 value={excludesText}
 onChange={(e) => setExcludesText(e.target.value)}
 className="rounded-lg text-xs min-h-16 font-mono leading-relaxed"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Validade da Cotação (Dias)</Label>
 <NumericField
 min={1}
 max={90}
 fallbackValue={3}
 value={validUntilDays}
 onChange={setValidUntilDays}
 className="h-11 rounded-lg text-xs font-mono"
 />
 </div>
 <div className="space-y-2">
 <Label className="text-xs font-bold">Distribuição de Quartos (Acomodação)</Label>
 <Input
 value={roomDistribution}
 onChange={(e) => setRoomDistribution(e.target.value)}
 placeholder="Ex: 1 Quarto Duplo + 1 Quarto Triplo (Família)"
 className="h-10 rounded-lg text-xs"
 />
 <p className="text-xs text-muted-foreground/75 text-muted-foreground">Detalhamento de quartos para o template do WhatsApp</p>
 </div>
 </div>
 </div>
 </div>

 {/* ─── AÇÃO DE SHARE WHATSAPP ─── */}
 <div className="p-5 rounded-lg bg-card border border-border/80 space-y-3">
 <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
 <span className="size-4 text-emerald-600 flex items-center justify-center text-sm"></span>
 <span>Compartilhar Cotação via WhatsApp</span>
 </div>
 <p className="text-xs text-muted-foreground/75 text-muted-foreground leading-relaxed">
 Gere um template profissional de proposta turística e envie diretamente para o cliente via WhatsApp.
 O template inclui destino, datas, passageiros, hotéis, voos, valores e condições de pagamento.
 </p>
 <div className="flex flex-wrap gap-2">
 <button
 type="button"
 onClick={() => {
 const clientName = proposalData.clientName || 'Cliente';
 const dest = proposalData.destinationCity || selectedCanonicalDest?.name || 'Destino Especial';
 const startDate = proposalData.travelStartDate ? new Date(proposalData.travelStartDate + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) : '';
 const endDate = proposalData.travelEndDate ? new Date(proposalData.travelEndDate + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) : '';
 const adultsLabel = proposalData.adultsCount > 0 ? `${proposalData.adultsCount} adulto${proposalData.adultsCount > 1 ? 's' : ''}` : '';
 const childrenLabel = proposalData.childrenCount > 0 ? ` + ${proposalData.childrenCount} criança${proposalData.childrenCount > 1 ? 's' : ''}` : '';
 const paxLine = `${adultsLabel}${childrenLabel} (${totalPax} PAX)`;
 const flightLines = flights.length > 0
 ? flights.map(f => `    ${f.type === 'outbound' ? 'Ida' : f.type === 'return' ? 'Volta' : 'Conexão'}: ${f.origin_iata} → ${f.destination_iata} | ${f.airline_name} | ${f.departure_time} – ${f.arrival_time} | ${formatFlightStopsSummary(f)}${f.baggage_included ? ` | Bagagem: ${f.baggage_included}` : ''}`).join('\n')
 : '   Voos a confirmar';
 const hotelLines = hotels.length > 0
 ? hotels.map(h => `    ${h.hotel_name} (${h.stars ? ''.repeat(h.stars) : ''}) | ${h.nights_count || 1} noite${(h.nights_count || 1) > 1 ? 's' : ''} | ${h.board_basis === 'all_inclusive' ? 'All-Inclusive' : h.board_basis === 'breakfast' ? 'Café da Manhã' : h.board_basis === 'half_board' ? 'Meia Pensão' : 'Hospedagem'}`).join('\n')
 : '   Hotel a confirmar';
 const pixPrice = Math.round(totalPriceCents * 0.95);
 const installLine = maxInstallments > 1 ? `    Parcelado: ${maxInstallments}x de ${formatMoney(installmentValueCents)} sem juros` : '';

 const lines = [
 `*PROPOSTA — ${proposalData.title || `Pacote ${dest}`}*`,
 ``,
 `Olá, *${clientName.split(' ')[0]}*! Segue seu roteiro personalizado:`,
 ``,
 ` *Destino:* ${dest}`,
 startDate ? ` *Período:* ${startDate}${endDate ? ` até ${endDate}` : ''}` : '',
 ` *Passageiros:* ${paxLine}`,
 roomDistribution ? ` *Quartos:* ${roomDistribution}` : '',
 ``,
 ` *AÉREO*`,
 flightLines,
 ``,
 ` *HOSPEDAGEM*`,
 hotelLines,
 ``,
 ` *VALORES DO PACOTE*`,
 `    Por pessoa: ${formatMoney(Math.round(totalPriceCents / totalPax))}`,
 `    Total do Pacote: *${formatMoney(totalPriceCents)}*`,
 `    À Vista via Pix (5% OFF): *${formatMoney(pixPrice)}*`,
 installLine,
 ``,
 ` *INCLUSO:*`,
 ...includesText.split('\n').filter(l => l.trim()).map(l => `   ${l}`),
 ``,
 ` *NÃO INCLUSO:*`,
 ...excludesText.split('\n').filter(l => l.trim()).map(l => `   ${l}`),
 ``,
 `⏳ *Proposta válida por ${validUntilDays} dias.*`,
 ``,
 `Entre em contato para confirmar disponibilidade e reservar sua viagem! `,
 ].filter(l => l !== '').join('\n');

 const phone = proposalData.clientWhatsapp?.replace(/\D/g, '');
 const msg = encodeURIComponent(lines);
 if (phone) {
 window.open(`https://wa.me/55${phone}?text=${msg}`, '_blank');
 } else {
 window.open(`https://wa.me/?text=${msg}`, '_blank');
 }
 }}
 className="h-10 px-5 rounded-lg text-xs font-bold flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground transition-colors cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0"
 >
 <span></span>
 <span>Enviar Proposta via WhatsApp</span>
 </button>

 <button
 type="button"
 onClick={() => {
 const clientName = proposalData.clientName || 'Cliente';
 const dest = proposalData.destinationCity || selectedCanonicalDest?.name || 'Destino Especial';
 const pixPrice = Math.round(totalPriceCents * 0.95);
 const installLine = maxInstallments > 1 ? ` | ${maxInstallments}x de ${formatMoney(installmentValueCents)} s/j` : '';
 const paxLine = `${totalPax} PAX${roomDistribution ? ` | ${roomDistribution}` : ''}`;

 const text = [
 `*${proposalData.title || `Pacote ${dest}`}*`,
 ` ${dest} |  ${paxLine}`,
 ` Total: *${formatMoney(totalPriceCents)}* | Pix: *${formatMoney(pixPrice)}*${installLine}`,
 `⏳ Válida por ${validUntilDays} dias.`,
 `Para mais detalhes, responda esta mensagem! `,
 ].join('\n');

 navigator.clipboard?.writeText(text);
 toast.success('Texto copiado! Cole no WhatsApp, e-mail ou onde quiser.');
 }}
 className="h-10 px-4 rounded-lg text-xs font-bold flex items-center gap-2 bg-muted hover:bg-muted/80 text-foreground border border-border/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0"
 >
 <span>Copiar Resumo</span>
 </button>
 </div>
 </div>
 </TabsContent>
 </Tabs>

 <Dialog open={isCmsCatalogOpen} onOpenChange={setIsCmsCatalogOpen}>
 <DialogContent className="max-w-2xl p-0 overflow-hidden bg-card border-border/80">
 <DialogHeader className="p-5 pb-3 border-b border-border/60">
 <DialogTitle className="text-base font-bold flex items-center gap-2">
 <Database className="size-4 text-primary" />
 <span>Importar Pacote ou Roteiro</span>
 </DialogTitle>
 <DialogDescription className="text-xs text-muted-foreground">
 Selecionar um item preenche destino, voos, hospedagem, roteiro, regras e campos personalizados.
 </DialogDescription>
 <Input
 value={cmsCatalogSearch}
 onChange={(e) => setCmsCatalogSearch(e.target.value)}
 placeholder="Buscar pacote ou anúncio..."
 className="mt-2 h-11 text-xs rounded-lg"
 />
 </DialogHeader>
 <ScrollArea className="max-h-96 p-4">
 {isLoadingCmsCatalog ? (
 <div className="py-10 flex justify-center">
 <Loader2 className="size-5 animate-spin motion-reduce:animate-none text-primary" />
 </div>
 ) : (
 <div className="space-y-2">
 {(cmsCatalogItems as UnifiedBridgeCatalogContext[])
 .filter((it) => {
 if (!cmsCatalogSearch.trim()) return true;
 const q = cmsCatalogSearch.toLowerCase();
 return (
 it.title.toLowerCase().includes(q) ||
 (it.destination && it.destination.toLowerCase().includes(q))
 );
 })
 .map((item) => (
 <div
 key={`${item.origin}-${item.id}`}
 className="p-3 rounded-lg border border-border/70 bg-muted/20 flex items-center justify-between gap-3"
 >
 <div className="min-w-0 flex-1 space-y-1">
 <div className="flex items-center gap-2">
 <p className="text-xs font-bold text-foreground truncate">{item.title}</p>
 <Badge variant="outline" className="text-2xs shrink-0">
 {item.origin === "experience" ? "Excursão" : item.origin === "classified" ? "Anúncio" : "Produto CMS"}
 </Badge>
 </div>
 <p className="text-2xs text-muted-foreground truncate">
 {[item.destination, getUnifiedNicheSpec(item.nicheId).label, formatMoney(item.priceCents)].filter(Boolean).join(" • ")}
 </p>
 </div>
 <Button
 type="button"
 size="sm"
 onClick={() => applyCmsCatalogToTravelos(item)}
 className="h-11 min-h-11 px-4 text-xs font-bold rounded-lg shrink-0"
 >
 Importar
 </Button>
 </div>
 ))}
 </div>
 )}
 </ScrollArea>
 </DialogContent>
 </Dialog>
 </div>
 );
}

interface QuoteLineItem {
 id: string;
 item_type: "product_variant" | "service" | "rental_equipment" | "manual_item";
 name: string;
 description: string;
 sku: string;
 unit_price_cents: number;
 quantity: number;
 discount_cents: number;
 product_variant_id?: string;
 image_url?: string;
}

function NovoOrcamentoComercialUniversalPage({
 store,
 leadId,
 dealId,
 prefillCustomerId,
 prefillListingId,
}: {
 store?: any;
 leadId?: string;
 dealId?: string;
 prefillCustomerId?: string;
 prefillListingId?: string;
}) {
 const navigate = useNavigate();
 const [isSubmitting, setIsSubmitting] = useState(false);

 // Vínculo Omnichannel (Lead CRM, Anúncio CMS, Nicho e Campos Dinâmicos)
 const storeNicheHint =
 store?.niche_id || store?.niche || store?.segment || store?.settings?.niche || "general_deal";
 const [linkedNicheId, setLinkedNicheId] = useState<string>(storeNicheHint);
 const [linkedListingId, setLinkedListingId] = useState<string | undefined>(prefillListingId);
 const [linkedListingOrigin, setLinkedListingOrigin] = useState<"product" | "classified" | "experience" | undefined>(undefined);
 const [transfers, setTransfers] = useState<TransferDTO[]>([]);
 const [tours, setTours] = useState<TourOptionDTO[]>([]);
 const [importedWebPageConfig, setImportedWebPageConfig] = useState<ProposalWebPageDTO | null>(null);
 const [customFieldEntries, setCustomFieldEntries] = useState<Array<{ id: string; key: string; value: string }>>([]);
 const [newCustomKey, setNewCustomKey] = useState("");
 const [newCustomVal, setNewCustomVal] = useState("");
 const [isCmsBridgeOpen, setIsCmsBridgeOpen] = useState(false);
 const [cmsBridgeSearch, setCmsBridgeSearch] = useState("");

 // Cliente & Vínculo
 const [customerId, setCustomerId] = useState<string | null>(prefillCustomerId || null);
 const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
 const [clientSearch, setClientSearch] = useState("");
 const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
 const clientSearchRef = useRef<HTMLDivElement | null>(null);
 const [customerData, setCustomerData] = useState({
 name: "",
 email: "",
 phone: "",
 document: "",
 });

 useEffect(() => {
 if (!isClientDropdownOpen) return;
 const handleClickOutside = (event: MouseEvent) => {
 if (clientSearchRef.current && !clientSearchRef.current.contains(event.target as Node)) {
 setIsClientDropdownOpen(false);
 }
 };
 const handleEscape = (event: KeyboardEvent) => {
 if (event.key === "Escape") setIsClientDropdownOpen(false);
 };
 document.addEventListener("mousedown", handleClickOutside);
 document.addEventListener("keydown", handleEscape);
 return () => {
 document.removeEventListener("mousedown", handleClickOutside);
 document.removeEventListener("keydown", handleEscape);
 };
 }, [isClientDropdownOpen]);

 const { data: hydratedLead } = useQuery({
 queryKey: ["orcamento-universal-lead", leadId],
 queryFn: () => getLeadById({ data: { leadId: leadId! } }),
 enabled: Boolean(leadId),
 staleTime: 60_000,
 });

 const { data: cmsBridgeItems = [], isLoading: isLoadingCmsBridge } = useQuery({
 queryKey: ["orcamento-universal-cms-bridge"],
 queryFn: () => listStoreCatalogItemsForProposal(),
 staleTime: 60_000,
 });

 // Busca de clientes no CRM em tempo real
 const { data: crmCustomers = [], isLoading: isLoadingCustomers } = useQuery({
 queryKey: ["crm-customers-search", clientSearch],
 queryFn: () => listCustomers({ data: { query: clientSearch.trim() } }),
 enabled: clientSearch.trim().length >= 1,
 staleTime: 30_000,
 });

 const handleSelectCmsBridgeItem = (cmsItem: UnifiedBridgeCatalogContext) => {
   setLinkedListingId(cmsItem.id);
   setLinkedListingOrigin(cmsItem.origin === "product" ? "product" : "classified");
   if (cmsItem.nicheId) setLinkedNicheId(cmsItem.nicheId);

   const specsSummary = cmsItem.specsRows
     .slice(0, 4)
     .map((s) => `${s.label}: ${s.value}`)
     .join(" | ");

   const rawAttrs = (cmsItem.rawAttributes || {}) as Record<string, unknown>;
   const nextItem: QuoteLineItem = {
     id: crypto.randomUUID(),
     item_type: cmsItem.origin === "product" ? "product_variant" : "manual_item",
     name: cmsItem.title,
     description: specsSummary || cmsItem.description?.slice(0, 140) || "",
     sku: typeof rawAttrs.sku === "string" ? rawAttrs.sku : "",
     unit_price_cents: cmsItem.priceCents || 0,
     quantity: 1,
     discount_cents: 0,
     image_url: cmsItem.heroImageUrl || undefined,
   };

   setItems((prev) => {
     const firstEmpty = prev.length === 1 && !prev[0].name.trim() && prev[0].unit_price_cents === 0;
     return firstEmpty ? [nextItem] : [...prev, nextItem];
   });

   const mergedMap = normalizeCustomFieldMap({
     ...Object.fromEntries(customFieldEntries.filter((e) => e.key.trim()).map((e) => [e.key.trim(), e.value])),
     ...rawAttrs,
     ...Object.fromEntries(cmsItem.specsRows.map((s) => [s.label, s.value])),
     ...(cmsItem.destination ? { destination: cmsItem.destination } : {}),
     ...(cmsItem.originCity ? { origin_city: cmsItem.originCity } : {}),
   });
   setCustomFieldEntries(
     Object.entries(mergedMap).map(([key, value]) => ({
       id: crypto.randomUUID(),
       key,
       value: String(value),
     })),
   );
   setIsCmsBridgeOpen(false);
   toast.success(`"${cmsItem.title}" adicionado ao orçamento!`);
 };

 useEffect(() => {
   const lead = (hydratedLead as any)?.lead;
   if (!lead) return;
   const leadCf = normalizeCustomFieldMap(lead.custom_fields || {});
   setCustomerData((prev) => ({
     name: prev.name || lead.full_name || "",
     email: prev.email || lead.email || "",
     phone: prev.phone || lead.phone || "",
     document: prev.document || String(leadCf.cpf || leadCf.document || ""),
   }));
   if (lead.source_listing_id) setLinkedListingId(lead.source_listing_id);
   if (lead.niche_id) setLinkedNicheId(lead.niche_id);
   if (Object.keys(leadCf).length > 0) {
     setCustomFieldEntries((prev) => {
       if (prev.length > 0) return prev;
       return Object.entries(leadCf).map(([key, value]) => ({
         id: crypto.randomUUID(),
         key,
         value: String(value),
       }));
     });
   }
   if (lead.title || lead.destination || lead.estimated_value_cents) {
     setItems((prev) => {
       if (prev.length === 1 && !prev[0].name.trim() && prev[0].unit_price_cents === 0) {
         return [
           {
             ...prev[0],
             name: lead.title || lead.destination || "Proposta / Atendimento",
             description: lead.notes || "",
             unit_price_cents: Number(lead.estimated_value_cents || 0),
           },
         ];
       }
       return prev;
     });
   }
 }, [hydratedLead]);

 useEffect(() => {
   if (!prefillListingId || !Array.isArray(cmsBridgeItems) || cmsBridgeItems.length === 0) return;
   const match = (cmsBridgeItems as UnifiedBridgeCatalogContext[]).find(
     (it) => it.id === prefillListingId,
   );
   if (match && items.length === 1 && !items[0].name.trim()) {
     handleSelectCmsBridgeItem(match);
   }
 }, [prefillListingId, cmsBridgeItems]);

 // Catálogo de Produtos da Loja
 const { data: catalogProducts = [], isLoading: isLoadingCatalog } = useQuery({
 queryKey: ["admin-products-catalog"],
 queryFn: () => listAdminProducts(),
 staleTime: 60_000,
 });

 // Modal do Catálogo
 const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
 const [catalogSearch, setCatalogSearch] = useState("");
 const [catalogCategory, setCatalogCategory] = useState("all");
 const [targetLineItemId, setTargetLineItemId] = useState<string | null>(null);

 // Modais de Catálogo Mestre Central & Serviços Sob Demanda
 const [isMasterCatalogOpen, setIsMasterCatalogOpen] = useState(false);
 const [isServiceCatalogOpen, setIsServiceCatalogOpen] = useState(false);

 // Condições & Termos
 const [conditions, setConditions] = useState("");
 const [internalNotes, setInternalNotes] = useState("");
 const [validUntilDays, setValidUntilDays] = useState(7);

 // Itens do Orçamento
 const [items, setItems] = useState<QuoteLineItem[]>([
 {
 id: crypto.randomUUID(),
 item_type: "manual_item",
 name: "",
 description: "",
 sku: "",
 unit_price_cents: 0,
 quantity: 1,
 discount_cents: 0,
 },
 ]);

 // Categorias do Catálogo
 const catalogCategories = Array.from(
 new Set(
 catalogProducts
 .map((p: any) => p.product_types?.name || p.category_name)
 .filter(Boolean),
 ),
 );

 const filteredCatalog = catalogProducts.filter((p: any) => {
 if (p.status === "archived") return false;
 if (catalogCategory !== "all") {
 const cat = p.product_types?.name || p.category_name;
 if (cat !== catalogCategory) return false;
 }
 if (!catalogSearch.trim()) return true;
 const q = catalogSearch.toLowerCase();
 return (
 p.title.toLowerCase().includes(q) ||
 (p.brand && p.brand.toLowerCase().includes(q)) ||
 (p.product_variants &&
 p.product_variants.some((v: any) => v.sku && v.sku.toLowerCase().includes(q)))
 );
 });

 const handleSelectCustomer = (c: any) => {
 setCustomerId(c.id);
 setSelectedCustomer(c);
 setCustomerData({
 name: c.full_name || c.legal_name || "",
 email: c.email || "",
 phone: c.phone || "",
 document: c.document || "",
 });
 setIsClientDropdownOpen(false);
 setClientSearch("");
 toast.success(`Cliente ${c.full_name || c.legal_name} selecionado.`);
 };

 const handleUnlinkCustomer = () => {
 setCustomerId(null);
 setSelectedCustomer(null);
 toast.info("Vínculo removido. Os dados digitados foram mantidos.");
 };

 const handleOpenCatalogForNewItem = () => {
 setTargetLineItemId(null);
 setIsCatalogModalOpen(true);
 };

 const handleOpenCatalogForExistingItem = (lineId: string) => {
 setTargetLineItemId(lineId);
 setIsCatalogModalOpen(true);
 };

 const handleSelectProduct = (product: any, variant?: any) => {
 const chosenVariant = variant || product.product_variants?.[0];
 const unitPrice =
 chosenVariant?.price_override_cents ?? product.price_cents ?? 0;
 const sku = chosenVariant?.sku || "";
 const imageUrl = product.product_media?.[0]?.url || "";

 if (targetLineItemId) {
 setItems((prev) =>
 prev.map((i) =>
 i.id === targetLineItemId
 ? {
 ...i,
 item_type: "product_variant",
 name: product.title,
 sku: sku,
 unit_price_cents: unitPrice,
 product_variant_id: chosenVariant?.id,
 image_url: imageUrl,
 }
 : i,
 ),
 );
 } else {
 setItems((prev) => [
 ...prev,
 {
 id: crypto.randomUUID(),
 item_type: "product_variant",
 name: product.title,
 description: "",
 sku: sku,
 unit_price_cents: unitPrice,
 quantity: 1,
 discount_cents: 0,
 product_variant_id: chosenVariant?.id,
 image_url: imageUrl,
 },
 ]);
 }

 setIsCatalogModalOpen(false);
 setTargetLineItemId(null);
 toast.success(`"${product.title}" adicionado aos itens!`);
 };

  const handleSelectMasterProduct = (p: any) => {
    const price = p.suggested_price_cents || p.price_cents || 0;
    const sku = p.gtin_ean || p.ncm || "";
    const img = p.image_url || "";
    setItems((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        item_type: "product_variant",
        name: p.name || p.title,
        description: p.description || (p.brand ? `Marca: ${p.brand}` : ""),
        sku: sku,
        unit_price_cents: price,
        quantity: 1,
        discount_cents: 0,
        image_url: img,
      },
    ]);
    setIsMasterCatalogOpen(false);
    toast.success(`"${p.name || p.title}" adicionado ao orçamento!`);
  };

  const handleSelectOnDemandService = (s: any) => {
    const price =
      s.price_range_reference_cents?.typical ||
      s.price_range_reference_cents?.min ||
      s.hourly_rate_benchmark_cents ||
      0;
    const desc =
      s.description || (s.scope_checklist?.length ? `Escopo: ${s.scope_checklist.join(", ")}` : "");
    setItems((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        item_type: "service",
        name: s.name || s.title,
        description: desc,
        sku: s.billing_unit ? `Unidade: ${s.billing_unit}` : "",
        unit_price_cents: price,
        quantity: 1,
        discount_cents: 0,
      },
    ]);
    setIsServiceCatalogOpen(false);
    toast.success(`Serviço "${s.name || s.title}" adicionado ao orçamento!`);
  };

 const handleAddItem = () => {
 setItems((prev) => [
 ...prev,
 {
 id: crypto.randomUUID(),
 item_type: "manual_item",
 name: "",
 description: "",
 sku: "",
 unit_price_cents: 0,
 quantity: 1,
 discount_cents: 0,
 },
 ]);
 };

 const handleDuplicateItem = (item: QuoteLineItem) => {
 setItems((prev) => [
 ...prev,
 {
 ...item,
 id: crypto.randomUUID(),
 },
 ]);
 toast.success("Item duplicado.");
 };

 const handleRemoveItem = (id: string) => {
 if (items.length <= 1) {
 toast.error("O orçamento precisa de ao menos 1 item.");
 return;
 }
 setItems((prev) => prev.filter((i) => i.id !== id));
 };

 const handleUpdateItem = (id: string, updates: Partial<QuoteLineItem>) => {
 setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...updates } : i)));
 };

 // Cálculos
 const subtotalCents = items.reduce((acc, i) => acc + i.unit_price_cents * i.quantity, 0);
 const totalDiscountCents = items.reduce((acc, i) => acc + i.discount_cents, 0);
 const totalCents = Math.max(0, subtotalCents - totalDiscountCents);

 // Presets de Condições Comerciais
 const applyConditionPreset = (text: string) => {
 setConditions((prev) => (prev ? `${prev}\n\n${text}` : text));
 toast.success("Condição comercial adicionada!");
 };

 const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();

 if (!customerData.name.trim()) {
 toast.error("Informe o nome do cliente ou selecione um cliente cadastrado.");
 return;
 }

 const validItems = items.filter((i) => i.name.trim().length > 0 && i.unit_price_cents > 0);
 if (validItems.length === 0) {
 toast.error("Informe ao menos 1 item com nome e valor válido.");
 return;
 }

 setIsSubmitting(true);
 try {
 const validUntilDate = new Date();
 validUntilDate.setDate(validUntilDate.getDate() + validUntilDays);

 const compiledCustomFields = normalizeCustomFieldMap({
 ...(customerData.document.trim() ? { customer_document: customerData.document.trim() } : {}),
 ...(dealId ? { deal_id: dealId } : {}),
 ...Object.fromEntries(customFieldEntries.filter((e) => e.key.trim() && e.value.trim()).map((e) => [e.key.trim(), e.value.trim()])),
 });

 const payload = {
 customer_id: customerId || undefined,
 lead_id: leadId || undefined,
 source_listing_id: linkedListingId || undefined,
 source_listing_origin: linkedListingOrigin || undefined,
 niche_id: linkedNicheId || undefined,
 custom_fields: Object.keys(compiledCustomFields).length > 0 ? compiledCustomFields : undefined,
 guest_name: customerData.name.trim(),
 guest_email: customerData.email.trim() || undefined,
 guest_phone: customerData.phone.trim() || undefined,
 valid_until: validUntilDate.toISOString(),
 conditions: conditions.trim() || undefined,
 internal_notes: internalNotes.trim() || undefined,
 items: validItems.map((i, idx) => ({
 item_type: i.item_type,
 product_variant_id: i.product_variant_id || undefined,
 name: i.name.trim(),
 description: i.description.trim() || undefined,
 sku: i.sku.trim() || undefined,
 unit_price_cents: i.unit_price_cents,
 quantity: i.quantity,
 discount_cents: i.discount_cents,
 position: idx,
 })),
 };

 await createQuote({ data: payload });

 toast.success("Orçamento comercial criado e vinculado com sucesso!");
 void notifyOnboardingProgressUpdated();
 navigate({ to: "/workspace/orcamentos" });
 } catch (err: any) {
 toast.error(err?.message || "Erro ao salvar o orçamento.");
 } finally {
 setIsSubmitting(false);
 }
 };

 return (
 <div className="space-y-6 w-full pb-16 animate-in fade-in duration-200">
 <PageHeader /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
 eyebrow="Propostas Comerciais"
 title="Novo Orçamento"
 actions={<NativeBackButton fallbackHref="/workspace/orcamentos" />}
 />

 <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
 {/* Coluna Esquerda: Dados do Cliente + Tabela de Itens (8 Cols) */}
 <div className="lg:col-span-8 space-y-6">
 {/* Card 1: Cliente */}
 <div className="p-4 sm:p-6 rounded-xl bg-card border border-border/70 space-y-4">
 <div className="flex items-center justify-between gap-2">
 <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground">
 <User className="size-4 text-primary" />
 <span>Cliente</span>
 </div>
 {customerId && (
 <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20 text-xs font-semibold">
 Cliente Selecionado
 </Badge>
 )}
 </div>

 {/* Busca de Cliente */}
 <div ref={clientSearchRef} className="relative">
 <div className="relative">
 <Input
 value={clientSearch}
 onChange={(e) => {
 setClientSearch(e.target.value);
 setIsClientDropdownOpen(true);
 }}
 onFocus={() => {
 if (clientSearch.trim().length >= 1) setIsClientDropdownOpen(true);
 }}
 placeholder="Buscar cliente por nome, CPF/CNPJ, WhatsApp ou e-mail..."
 className="h-10 rounded-lg text-xs bg-muted/30 pl-3 pr-8 border-border/70"
 />
 {isLoadingCustomers && (
 <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 size-3.5 animate-spin motion-reduce:animate-none text-muted-foreground" />
 )}
 </div>

 {/* Dropdown de Resultados */}
 {isClientDropdownOpen && clientSearch.trim().length >= 1 && (
 <div role="listbox" className="absolute left-0 right-0 top-11 z-50 rounded-xl bg-card border border-border/80 overflow-hidden animate-in fade-in-50 zoom-in-95">
 <div className="p-2 border-b border-border/60 bg-muted/40 flex items-center justify-between text-xs text-muted-foreground font-semibold">
 <span>Clientes encontrados ({crmCustomers.length})</span>
 <button
 type="button"
 onClick={() => setIsClientDropdownOpen(false)}
 className="text-xs hover:text-foreground cursor-pointer px-2 py-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 Fechar
 </button>
 </div>
 <div className="max-h-56 overflow-y-auto no-scrollbar p-1 divide-y divide-border/40">
 {crmCustomers.length === 0 ? (
 <div className="p-4 text-center text-xs text-muted-foreground">
 Nenhum cliente encontrado para "{clientSearch}".
 </div>
 ) : (
 crmCustomers.map((c: any) => (
 <button
 key={c.id}
 type="button"
 onClick={() => handleSelectCustomer(c)}
 className="w-full text-left p-3 rounded-lg hover:bg-muted/60 transition-colors flex items-center justify-between gap-3 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <div className="space-y-1 min-w-0">
 <p className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors truncate">
 {c.full_name || c.legal_name}
 </p>
 <p className="text-xs text-muted-foreground truncate">
 {[c.document, c.phone, c.email].filter(Boolean).join(" • ")}
 </p>
 </div>
 <Badge variant="outline" className="text-xs shrink-0">
 Selecionar
 </Badge>
 </button>
 ))
 )}
 </div>
 </div>
 )}
 </div>

 {/* Banner de Cliente Selecionado */}
 {selectedCustomer && (
 <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-primary/5 border border-primary/20 text-xs">
 <div className="flex items-center gap-2 min-w-0">
 <ShieldCheck className="size-4 text-primary shrink-0" />
 <span className="truncate">
 <strong>{selectedCustomer.full_name || selectedCustomer.legal_name}</strong>
 {selectedCustomer.document && ` • ${selectedCustomer.document}`}
 </span>
 </div>
 <Button
 type="button"
 variant="ghost"
 size="sm"
 onClick={handleUnlinkCustomer}
 className="h-8 text-xs text-muted-foreground hover:text-destructive cursor-pointer min-h-11 sm:min-h-0 shrink-0"
 >
 Limpar vínculo
 </Button>
 </div>
 )}

 {/* Campos do Cliente em Grade 2x2 Equilibrada */}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
 <div className="space-y-1">
 <Label className="text-xs font-medium">Nome ou Razão Social *</Label>
 <Input
 value={customerData.name}
 onChange={(e) => setCustomerData((p) => ({ ...p, name: e.target.value }))}
 placeholder="Ex: Ana Clara ou Empresa LTDA"
 className="h-10 rounded-lg text-xs"
 required
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs font-medium">CPF ou CNPJ</Label>
 <Input
 value={customerData.document}
 onChange={(e) => setCustomerData((p) => ({ ...p, document: e.target.value }))}
 placeholder="000.000.000-00"
 className="h-10 rounded-lg text-xs font-mono"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs font-medium">WhatsApp</Label>
 <Input
 value={customerData.phone}
 onChange={(e) => setCustomerData((p) => ({ ...p, phone: formatPhone(e.target.value) }))}
 placeholder="(49) 99999-0000"
 className="h-10 rounded-lg text-xs font-mono"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs font-medium">E-mail</Label>
 <Input
 type="email"
 value={customerData.email}
 onChange={(e) => setCustomerData((p) => ({ ...p, email: e.target.value }))}
 placeholder="contato@cliente.com"
 className="h-10 rounded-lg text-xs"
 />
 </div>
 </div>
 </div>

 {/* Card 2: Itens do Orçamento */}
 <div className="p-4 sm:p-6 rounded-xl bg-card border border-border/70 space-y-4">
 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
 <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground">
 <Package className="size-4 text-primary" />
 <span>Itens do Orçamento ({items.length})</span>
 </div>
 <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
 <DropdownMenu>
 <DropdownMenuTrigger asChild>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs font-semibold gap-2 h-11 sm:h-9 px-3 cursor-pointer flex-1 sm:flex-initial"
 >
 <Package className="size-3.5 text-primary" />
 <span>Importar do Catálogo</span>
 <ChevronDown className="size-3.5 text-muted-foreground" />
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end" className="w-56">
 <DropdownMenuItem onClick={handleOpenCatalogForNewItem} className="gap-2 text-xs cursor-pointer">
 <Package className="size-3.5 text-primary" />
 <span>Produtos da Loja</span>
 </DropdownMenuItem>
 <DropdownMenuItem onClick={() => setIsCmsBridgeOpen(true)} className="gap-2 text-xs cursor-pointer">
 <Database className="size-3.5 text-primary" />
 <span>Pacotes e Anúncios</span>
 </DropdownMenuItem>
 <DropdownMenuItem onClick={() => setIsMasterCatalogOpen(true)} className="gap-2 text-xs cursor-pointer">
 <Boxes className="size-3.5 text-primary" />
 <span>Catálogo Geral</span>
 </DropdownMenuItem>
 <DropdownMenuItem onClick={() => setIsServiceCatalogOpen(true)} className="gap-2 text-xs cursor-pointer">
 <Wrench className="size-3.5 text-primary" />
 <span>Serviços</span>
 </DropdownMenuItem>
 </DropdownMenuContent>
 </DropdownMenu>

 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={handleAddItem}
 className="rounded-lg text-xs font-semibold gap-2 h-11 sm:h-9 px-3 cursor-pointer flex-1 sm:flex-initial"
 >
 <Plus className="size-3.5" />
 <span>Novo Item</span>
 </Button>
 </div>
 </div>

 <div className="space-y-3">
 {items.map((item, idx) => {
 const lineTotal = item.unit_price_cents * item.quantity - item.discount_cents;

 return (
 <div
 key={item.id}
 className="p-4 rounded-xl bg-muted/20 border border-border/70 space-y-3 relative group transition-colors duration-200 hover:border-border"
 >
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div className="flex flex-wrap items-center gap-2">
 <Badge variant="secondary" className="text-xs font-mono px-2 py-1">
 #{idx + 1}
 </Badge>
 <Select
 value={item.item_type}
 onValueChange={(val: any) => handleUpdateItem(item.id, { item_type: val })}
 >
 <SelectTrigger className="h-9 sm:h-8 text-xs text-muted-foreground rounded-lg w-44 bg-background">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="product_variant">Produto</SelectItem>
 <SelectItem value="service">Serviço</SelectItem>
 <SelectItem value="rental_equipment">Locação</SelectItem>
 <SelectItem value="manual_item">Personalizado</SelectItem>
 </SelectContent>
 </Select>

 <Button
 type="button"
 variant="ghost"
 size="sm"
 onClick={() => handleOpenCatalogForExistingItem(item.id)}
 className="h-8 px-2 text-xs font-semibold text-primary hover:bg-primary/10 rounded-lg cursor-pointer min-h-11 sm:min-h-0"
 >
 Escolher da Loja
 </Button>

 {item.sku && (
 <Badge variant="outline" className="text-xs font-mono">
 Cód: {item.sku}
 </Badge>
 )}
 </div>

 <div className="flex items-center gap-1">
 <Button
 type="button"
 variant="ghost"
 size="icon"
 title="Duplicar item"
 onClick={() => handleDuplicateItem(item)}
 className="size-8 text-muted-foreground hover:text-foreground rounded-lg cursor-pointer min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 >
 <Copy className="size-3.5" />
 </Button>
 {items.length > 1 && (
 <Button
 type="button"
 variant="ghost"
 size="icon"
 title="Remover item"
 onClick={() => handleRemoveItem(item.id)}
 className="size-8 text-muted-foreground hover:text-destructive rounded-lg cursor-pointer min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
 >
 <Trash2 className="size-3.5" />
 </Button>
 )}
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
 <div className="sm:col-span-6 space-y-1">
 <Label className="text-xs font-medium text-muted-foreground">
 Nome do Item *
 </Label>
 <div className="flex items-center gap-2">
 {item.image_url && (
 <img
 src={item.image_url}
 alt=""
 className="size-9 rounded-lg object-cover border border-border shrink-0"
 />
 )}
 <Input
 value={item.name}
 onChange={(e) => handleUpdateItem(item.id, { name: e.target.value })}
 placeholder="Ex: Pacote Gramado, Consultoria, Produto..."
 className="h-10 text-xs rounded-lg bg-background flex-1"
 required
 />
 </div>
 </div>

 <div className="sm:col-span-2 space-y-1">
 <Label className="text-xs font-medium text-muted-foreground">Qtd</Label>
 <NumericField
 min={1}
 fallbackValue={1}
 value={item.quantity}
 onChange={(val) => handleUpdateItem(item.id, { quantity: val })}
 className="h-11 text-xs rounded-lg font-mono text-center bg-background"
 />
 </div>

 <div className="sm:col-span-2 space-y-1">
 <Label className="text-xs font-medium text-muted-foreground">Valor Un. (R$)</Label>
 <CurrencyField
 value={item.unit_price_cents}
 onChange={(val) => handleUpdateItem(item.id, { unit_price_cents: val })}
 className="h-10 text-xs rounded-lg font-mono bg-background"
 />
 </div>

 <div className="sm:col-span-2 space-y-1">
 <Label className="text-xs font-medium text-muted-foreground">Total</Label>
 <div className="h-10 px-3 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-end font-mono font-bold text-xs text-foreground">
 {formatMoney(Math.max(0, lineTotal))}
 </div>
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
 <div className="sm:col-span-9 space-y-1">
 <Label className="text-xs font-medium text-muted-foreground">
 Descrição / Detalhes
 </Label>
 <Input
 value={item.description}
 onChange={(e) => handleUpdateItem(item.id, { description: e.target.value })}
 placeholder="Opcional: especificações, prazos ou detalhes do item"
 className="h-10 text-xs rounded-lg bg-background"
 />
 </div>

 <div className="sm:col-span-3 space-y-1">
 <Label className="text-xs font-medium text-muted-foreground">Desconto (R$)</Label>
 <CurrencyField
 value={item.discount_cents}
 onChange={(val) => handleUpdateItem(item.id, { discount_cents: Math.max(0, val ?? 0) })}
 className="h-10 text-xs rounded-lg font-mono bg-background"
 />
 </div>
 </div>
 </div>
 );
 })}
 </div>
 </div>

 {/* Card 3: Condições e Pagamento */}
 <div className="p-4 sm:p-6 rounded-xl bg-card border border-border/70 space-y-4">
 <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground">
 <FileCheck2 className="size-4 text-primary" />
 <span>Condições e Pagamento</span>
 </div>

 {/* Modelos Rápidos de Condição */}
 <div className="space-y-2">
 <span className="text-xs font-medium text-muted-foreground">Modelos rápidos</span>
 <div className="flex flex-wrap gap-2">
 {[
 { label: "Pix à Vista (5% OFF)", text: "Pagamento à vista via Pix com 5% de desconto. Chave PIX informada após aprovação." },
 { label: "10x sem Juros", text: "Parcelamento em até 10x sem juros no cartão de crédito." },
 { label: "50% Entrada + 50% Entrega", text: "50% de entrada na aprovação do pedido e saldo de 50% na conclusão / entrega dos serviços." },
 { label: "Boleto 30/60/90 Dias", text: "Faturamento corporativo em 3 parcelas (30/60/90 dias) via boleto bancário mediante aprovação cadastral." },
 { label: "20% Entrada + Saldo", text: "Entrada facilitada de 20% no ato da contratação e o saldo restante em até 10x no cartão." },
 ].map((preset) => (
 <button
 key={preset.label}
 type="button"
 onClick={() => applyConditionPreset(preset.text)}
 className="text-xs font-medium px-3 py-2 rounded-lg bg-muted/70 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors border border-border/50 min-h-11 sm:min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 {preset.label}
 </button>
 ))}
 </div>
 </div>

 <div className="space-y-4">
 <div className="space-y-1">
 <Label className="text-xs font-medium">Condições de Pagamento e Entrega</Label>
 <WaesyDocumentEditor
 value={conditions}
 onChange={setConditions}
 minHeightClass="min-h-48"
 placeholder="Ex: Pagamento 50% de entrada e 50% na entrega. Prazo de execução: 15 dias úteis."
 variables={[
   { key: "{{cliente_nome}}", label: "Cliente" },
   { key: "{{valor_total}}", label: "Valor Total" },
   { key: "{{validade}}", label: "Validade" },
   { key: "{{condicoes_pagamento}}", label: "Condições" },
   { key: "{{empresa_nome}}", label: "Empresa" },
 ]}
 />
 </div>

 <div className="space-y-1">
 <Label className="text-xs font-medium">Anotações Internas</Label>
 <Textarea
 value={internalNotes}
 onChange={(e) => setInternalNotes(e.target.value)}
 placeholder="Visível apenas para a equipe interna (ex: margem aprovada, observações de atendimento)."
 className="rounded-lg text-xs min-h-12"
 />
 </div>

 {/* Informações Adicionais */}
 <div className="pt-4 border-t border-border/60 space-y-3">
 <div className="flex items-center justify-between gap-2">
 <Label className="text-xs font-semibold text-foreground">Informações Adicionais</Label>
 {customFieldEntries.length > 0 && (
 <Badge variant="outline" className="text-xs font-mono">
 {customFieldEntries.length}
 </Badge>
 )}
 </div>
 {customFieldEntries.length > 0 && (
 <div className="space-y-2">
 {customFieldEntries.map((entry, idx) => (
 <div key={entry.id} className="flex items-center gap-2">
 <Input
 value={entry.key}
 onChange={(e) => {
 const val = e.target.value;
 setCustomFieldEntries((prev) => prev.map((it, i) => (i === idx ? { ...it, key: val } : it)));
 }}
 placeholder="Campo"
 className="h-10 text-xs flex-1 rounded-lg"
 />
 <Input
 value={entry.value}
 onChange={(e) => {
 const val = e.target.value;
 setCustomFieldEntries((prev) => prev.map((it, i) => (i === idx ? { ...it, value: val } : it)));
 }}
 placeholder="Valor"
 className="h-10 text-xs flex-1 rounded-lg"
 />
 <Button
 type="button"
 variant="ghost"
 size="icon"
 onClick={() => setCustomFieldEntries((prev) => prev.filter((_, i) => i !== idx))}
 className="size-11 min-h-11 min-w-11 sm:size-10 sm:min-h-10 sm:min-w-10 text-muted-foreground hover:text-destructive shrink-0 rounded-lg"
 >
 <Trash2 className="size-3.5" />
 </Button>
 </div>
 ))}
 </div>
 )}
 <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
 <Input
 value={newCustomKey}
 onChange={(e) => setNewCustomKey(e.target.value)}
 placeholder="Nome do campo (ex: Check-in, Destino, Placa)"
 className="h-11 sm:h-10 text-xs flex-1 rounded-lg"
 />
 <Input
 value={newCustomVal}
 onChange={(e) => setNewCustomVal(e.target.value)}
 placeholder="Informação"
 className="h-11 sm:h-10 text-xs flex-1 rounded-lg"
 />
 <Button
 type="button"
 variant="outline"
 onClick={() => {
 if (!newCustomKey.trim() || !newCustomVal.trim()) return;
 setCustomFieldEntries((prev) => [
 ...prev,
 { id: crypto.randomUUID(), key: newCustomKey.trim(), value: newCustomVal.trim() },
 ]);
 setNewCustomKey("");
 setNewCustomVal("");
 }}
 className="h-11 min-h-11 sm:h-10 sm:min-h-10 px-4 text-xs font-semibold rounded-lg shrink-0"
 >
 <Plus className="size-3.5 mr-1" /> Adicionar
 </Button>
 </div>
 </div>
 </div>
 </div>
 </div>

 {/* Coluna Direita: Resumo do Orçamento (4 Cols Sticky) */}
 <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
 <div className="p-4 sm:p-6 rounded-xl bg-card border border-border/70 space-y-4">
 <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
 <DollarSign className="size-4 text-primary" />
 <span>Resumo do Orçamento</span>
 </h3>

 <div className="space-y-2 pt-3 border-t border-border/60 text-xs">
 <div className="flex justify-between text-muted-foreground">
 <span>Subtotal ({items.filter((i) => i.name.trim()).length} {items.filter((i) => i.name.trim()).length === 1 ? "item" : "itens"})</span>
 <span className="font-mono font-semibold text-foreground">{formatMoney(subtotalCents)}</span>
 </div>

 {totalDiscountCents > 0 && (
 <div className="flex justify-between text-destructive">
 <span>Descontos</span>
 <span className="font-mono font-semibold">-{formatMoney(totalDiscountCents)}</span>
 </div>
 )}

 <div className="flex justify-between items-baseline text-base font-bold pt-3 border-t border-border/80 text-foreground">
 <span>Valor Total</span>
 <span className="text-primary font-mono">{formatMoney(totalCents)}</span>
 </div>
 </div>

 <div className="pt-3 border-t border-border/60 space-y-2">
 <div className="flex items-center justify-between gap-2">
 <Label className="text-xs font-medium">Validade (dias)</Label>
 <span className="text-xs text-muted-foreground font-mono">
 Até {new Date(Date.now() + Math.max(1, validUntilDays) * 86_400_000).toLocaleDateString("pt-BR")}
 </span>
 </div>
 <NumericField
 min={1}
 max={90}
 fallbackValue={7}
 value={validUntilDays}
 onChange={setValidUntilDays}
 className="h-11 rounded-lg text-xs font-mono"
 />
 </div>

 <Button
 type="submit"
 disabled={isSubmitting}
 className="w-full h-11 rounded-lg font-semibold text-xs bg-primary text-primary-foreground gap-2 mt-2 cursor-pointer"
 >
 {isSubmitting ? (
 <>
 <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
 <span>Salvando...</span>
 </>
 ) : (
 <>
 <CheckCircle2 className="size-4" />
 <span>Salvar Orçamento</span>
 </>
 )}
 </Button>

 {/* Envio Rápido via WhatsApp */}
 {customerData.phone && totalCents > 0 && (
 <Button
 type="button"
 variant="outline"
 className="w-full h-11 rounded-lg font-semibold text-xs gap-2 cursor-pointer"
 onClick={() => {
   let msg = `*Orçamento Comercial*\n\n`;
   items.forEach((item) => {
     if (!item.name.trim()) return;
     msg += `• ${item.quantity}x ${item.name}\n`;
     if (item.description) msg += `  _${item.description}_\n`;
   });
   msg += `\n*Total: ${formatMoney(totalCents)}*\n`;
   msg += `Validade: ${validUntilDays} dias\n`;

   const phone = customerData.phone.replace(/\D/g, "");
   window.open(`https://wa.me/55${phone}?text=${encodeURIComponent(msg)}`, "_blank");
 }}
 >
 <MessageCircle className="size-4 text-primary" />
 <span>Enviar via WhatsApp</span>
 </Button>
 )}
 </div>
 </div>
 </form>

 {/* Modal de Conexão com Catálogo de Produtos */}
 <Dialog open={isCatalogModalOpen} onOpenChange={setIsCatalogModalOpen}>
 <DialogContent className="sm:max-w-2xl rounded-lg p-0 overflow-hidden bg-card border-border">
 <DialogHeader className="p-5 border-b border-border/60 bg-muted/20">
 <DialogTitle className="text-base font-bold flex items-center gap-2">
 <Package className="size-4 text-primary" />
 <span>Conectar Produto do Catálogo</span>
 </DialogTitle>
 <DialogDescription className="text-xs text-muted-foreground">
 Selecione um produto cadastrado na sua loja para preencher nome, SKU e valor unitário automaticamente.
 </DialogDescription>

 {/* Busca no Catálogo */}
 <div className="mt-3 space-y-2">
 <Input
 value={catalogSearch}
 onChange={(e) => setCatalogSearch(e.target.value)}
 placeholder="Buscar por título, marca ou SKU..."
 className="h-9 text-xs rounded-lg bg-background"
 autoFocus
 />

 {catalogCategories.length > 0 && (
 <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel pb-1 no-scrollbar text-xs">
 <button
 type="button"
 onClick={() => setCatalogCategory("all")}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "px-3 py-1 rounded-lg font-bold text-xs text-muted-foreground/75 whitespace-nowrap transition-colors cursor-pointer",
 catalogCategory === "all"
 ? "bg-primary text-primary-foreground"
 : "bg-muted text-muted-foreground hover:text-foreground",
 )}
 >
 Todos
 </button>
 {catalogCategories.map((cat: any) => (
 <button
 key={cat}
 type="button"
 onClick={() => setCatalogCategory(cat)}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "px-3 py-1 rounded-lg font-bold text-xs text-muted-foreground/75 whitespace-nowrap transition-colors cursor-pointer",
 catalogCategory === cat
 ? "bg-primary text-primary-foreground"
 : "bg-muted text-muted-foreground hover:text-foreground",
 )}
 >
 {cat}
 </button>
 ))}
 </div>
 )}
 </div>
 </DialogHeader>

 <ScrollArea className="max-h-96 p-4">
 {isLoadingCatalog ? (
 <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
 <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-primary" />
 <span className="text-xs">Carregando catálogo da loja...</span>
 </div>
 ) : filteredCatalog.length === 0 ? (
 <div className="py-12 text-center text-xs text-muted-foreground">
 Nenhum produto ativo encontrado no catálogo.
 </div>
 ) : (
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 {filteredCatalog.map((product: any) => {
 const variant = product.product_variants?.[0];
 const price = variant?.price_override_cents ?? product.price_cents ?? 0;
 const img = product.product_media?.[0]?.url;

 return (
 <div
    key={product.id}
    role="button"
    tabIndex={0}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleSelectProduct(product, variant);
      }
    }}
    onClick={() => handleSelectProduct(product, variant)}
    className="p-3 rounded-lg border border-border/70 hover:border-primary/50 bg-card hover:bg-muted/30 transition-colors duration-200 flex items-center gap-3 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
  >
 {img ? (
 <img
 src={img}
 alt=""
 className="size-12 rounded-lg object-cover border border-border shrink-0"
 />
 ) : (
 <div className="size-12 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0">
 <Package className="size-5" />
 </div>
 )}

 <div className="min-w-0 flex-1 space-y-1">
 <p className="text-xs font-bold text-foreground group-hover:text-primary transition-colors truncate">
 {product.title}
 </p>
 <div className="flex items-center gap-2 text-xs text-muted-foreground">
 {variant?.sku && (
 <span className="font-mono bg-muted px-1 rounded">
 {variant.sku}
 </span>
 )}
 {product.product_types?.name && (
 <span>{product.product_types.name}</span>
 )}
 </div>
 <p className="text-xs font-mono font-bold text-primary">
 {formatMoney(price)}
 </p>
 </div>

 <Button
 type="button"
 size="sm"
 onClick={(e) => {
 e.stopPropagation();
 handleSelectProduct(product, variant);
 }}
 className="rounded-lg text-xs font-bold h-11 min-h-11 px-3 shrink-0 cursor-pointer"
 >
 Inserir
 </Button>
 </div>
 );
 })}
 </div>
 )}
 </ScrollArea>
      </DialogContent>
    </Dialog>

    <MasterCatalogSearchDialog
      open={isMasterCatalogOpen}
      onOpenChange={setIsMasterCatalogOpen}
      onSelectProduct={handleSelectMasterProduct}
    />

    <ServiceSearchDialog
      open={isServiceCatalogOpen}
      onOpenChange={setIsServiceCatalogOpen}
      onSelectService={handleSelectOnDemandService}
    />

    <Dialog open={isCmsBridgeOpen} onOpenChange={setIsCmsBridgeOpen}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden bg-card border-border/80">
        <DialogHeader className="p-5 pb-3 border-b border-border/60">
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <Database className="size-4 text-primary" />
            <span>Importar Pacote ou Anúncio</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Selecione um item publicado para preencher título, descrição, valor e detalhes automaticamente.
          </DialogDescription>
          <Input
            value={cmsBridgeSearch}
            onChange={(e) => setCmsBridgeSearch(e.target.value)}
            placeholder="Buscar anúncio ou produto..."
            className="mt-2 h-11 text-xs rounded-lg"
          />
        </DialogHeader>
        <ScrollArea className="max-h-96 p-4">
          {isLoadingCmsBridge ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="size-5 animate-spin motion-reduce:animate-none text-primary" />
            </div>
          ) : (
            <div className="space-y-2">
              {(cmsBridgeItems as UnifiedBridgeCatalogContext[])
                .filter((it) => {
                  if (!cmsBridgeSearch.trim()) return true;
                  const q = cmsBridgeSearch.toLowerCase();
                  const skuVal = (it.rawAttributes as Record<string, unknown> | undefined)?.sku;
                  return (
                    it.title.toLowerCase().includes(q) ||
                    getUnifiedNicheSpec(it.nicheId).label.toLowerCase().includes(q) ||
                    (typeof skuVal === "string" && skuVal.toLowerCase().includes(q))
                  );
                })
                .map((item) => (
                  <div
                    key={`${item.origin}-${item.id}`}
                    className="p-3 rounded-lg border border-border/70 bg-muted/20 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-bold text-foreground truncate">{item.title}</p>
                        <Badge variant="outline" className="text-2xs shrink-0">
                          {getUnifiedNicheSpec(item.nicheId).label}
                        </Badge>
                      </div>
                      <p className="text-2xs text-muted-foreground truncate">
                        {[
                          typeof (item.rawAttributes as Record<string, unknown> | undefined)?.sku === "string"
                            ? String((item.rawAttributes as Record<string, unknown>).sku)
                            : "",
                          item.specsRows.slice(0, 2).map((s) => `${s.label}: ${s.value}`).join(" • "),
                          formatMoney(item.priceCents),
                        ]
                          .filter(Boolean)
                          .join(" • ")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleSelectCmsBridgeItem(item)}
                      className="h-11 min-h-11 px-4 text-xs font-bold rounded-lg shrink-0"
                    >
                      Inserir
                    </Button>
                  </div>
                ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  </div>
  );
}
