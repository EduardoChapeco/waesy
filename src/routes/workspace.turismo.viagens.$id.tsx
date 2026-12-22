import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";
import { useMutation, useQuery } from "@tanstack/react-query";
import { getAgencySalesAndCommissionConfigFn } from "@/services/travel-pre-boarding-and-commissions.functions";
import { ArrowLeft, Plane, Building2, Users, FileText, Ticket, Calendar, Phone, Mail, Copy, Check, ExternalLink, Plus, Printer, Download, Luggage, Shield, ShieldCheck, Clock, Car, RefreshCw, FileCheck2, Loader2, Compass, AlertTriangle, CheckCircle2, Trash2, Edit2, CreditCard, Receipt, ShieldAlert, DollarSign, Building, Barcode, Calculator, Smartphone, UserPlus, ScanLine, LayoutGrid, List, MoreHorizontal } from "lucide-react";
import { WhatsappLogo } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/design-system/components";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/ui/currency-field";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { confirmActionToast } from "@/lib/ui/confirm-action";
import { getTripAggregate, saveConfirmationItem, saveTripPassenger, deleteTripPassenger, saveTripFinancialDetails, updateTripPortalCustomization, promoteTripPassengerToCustomer, getOrGenerateTripPortalLinkFn, rotateTripPortalTokenFn, syncTripRegulatoryAndVisasFn, type TripAggregateDTO, type TripConfirmationItemDTO, type TripPassengerDTO } from "@/services/travel-lifecycle.functions";
import { updateTravelVisaStatus } from "@/services/travel-visas.functions";
import { FileAttachmentUpload } from "@/components/ui/file-attachment-upload";
import { extractIdentityDocumentOcr } from "@/services/multimodal-ocr.functions";
import { listStoreFinancialAccountsFn, type StoreFinancialAccountDTO } from "@/services/financial-accounts.functions";
import { listStoreSalesAgentsFn } from "@/services/travel-commissions-unified.functions";
import { computeOperatorSettlement } from "@/lib/travel/operator-settlement-engine";
import { releaseTripVouchersToTraveler, toggleVoucherClientReleaseFn, createExtraTourVoucherForTrip, deleteTripVoucherById } from "@/services/travel-vouchers.functions";
import { TripOperationalStructureEditor, TripOfficialDocumentsPanel } from "@/components/tourism/trips/trip-post-sale-editors";
import { TripContractorsPanel } from "@/components/tourism/trips/trip-contractors-panel";
import { SourceGiftsPanel } from "@/components/gifts/source-gifts-panel";
import { MediaGalleryField } from "@/components/ui/media-gallery-field";
import { ImageUpload } from "@/components/ui/image-upload";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { importInfotravelBookingToTrip, syncInfotravelTrip } from "@/services/infotravel";
import { processBoletoOcr } from "@/services/travel-operator-ocr.functions";
import { formatUserFacingOcrError } from "@/lib/ai/ocr-payload-sanitizer";
import { VoucherCanvasRenderer } from "@/components/tourism/vouchers/VoucherCanvasRenderer";
import { CanvasArtboard } from "@/components/tourism/studio/studio-frame";
import { OperatorVoucherImportSheet } from "@/components/tourism/vouchers/operator-voucher-import-sheet";
import { exportElementAsPdf } from "@/lib/pdf-export";
import { forceLoadElementImages } from "@/lib/canvas/cors-safe-image";
import { formatMoney } from "@/lib/money";
import { formatIsoDatePtBr } from "@/lib/travel/trip-dates";
import { groupTravelersByFamilyOrRoom, type TravelerRole } from "@/lib/travel/traveler-family-scoping";
import { FAMOUS_HOTEL_PRESETS } from "@/lib/tourism/hotel-presets";
import { CancellationPenaltyCalculatorDialog } from "@/components/turismo/cancellation-penalty-calculator-dialog";
import { TripPaymentReceiptCard } from "@/components/turismo/trip-payment-receipt-card";
import { TripPoliciesWorkspaceTab } from "@/components/turismo/trip-policies-and-penalty-modal";
import { AgencyPostIssuanceCurationPanel } from "@/components/turismo/agency-post-issuance-curation-panel";
import { TripDetailHeader } from "@/components/tourism/trips/detail/TripDetailHeader";
import { TripOverviewTab } from "@/components/tourism/trips/detail/TripOverviewTab";
import { TripServicesTab } from "@/components/tourism/trips/detail/TripServicesTab";

export const Route = createFileRoute("/workspace/turismo/viagens/$id")({
  head: ({ loaderData }: any) => ({
    meta: [
      {
        title: loaderData?.aggregate?.trip
          ? `${loaderData.aggregate.trip.destination_city || "Viagem"} (${loaderData.aggregate.trip.trip_number}) | Workspace Waesy`
          : "Detalhes da Viagem | Workspace Waesy",
      },
    ],
  }),
  loader: async ({ params }) => {
    try {
      const aggregate = await getTripAggregate({ data: { tripId: params.id } });
      return { aggregate, loadError: null as string | null };
    } catch (err: any) {
      console.error("[loader:workspace.turismo.viagens.$id] Error:", err);
      return {
        aggregate: null,
        loadError: err?.message || "Não foi possível carregar os detalhes da viagem.",
      };
    }
  },
  component: () => (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Dossiê da Viagem"
      toolDescription="O dossiê operacional de viagem, passageiros e localizadores é exclusivo para agências de turismo."
    >
      <WorkspaceTripDetailPage />
    </NicheOperationalGuard>
  ),
});

type ActiveTab = "overview" | "passengers" | "services" | "locators" | "policies" | "contract" | "vouchers" | "financial" | "portal" | "audit";

function checkDocumentValidity(
  expiryDateStr?: string | null,
  tripStartDateStr?: string | null
): {
  status: "valid" | "warning" | "expired" | "unknown";
  label: string;
  daysRemaining?: number;
} {
  if (!expiryDateStr) return { status: "unknown", label: "Não informada" };
  const expiry = new Date(expiryDateStr);
  if (isNaN(expiry.getTime())) return { status: "unknown", label: "Data inválida" };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (expiry < today) {
    return { status: "expired", label: "VENCIDO" };
  }

  const baseDate = tripStartDateStr ? new Date(tripStartDateStr) : today;
  const diffTime = expiry.getTime() - baseDate.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return { status: "expired", label: "Vence antes do embarque" };
  } else if (diffDays < 180) {
    return {
      status: "warning",
      label: `Vence em ${diffDays} dias (< 6 meses)`,
      daysRemaining: diffDays,
    };
  }

  return { status: "valid", label: "Documento Válido", daysRemaining: diffDays };
}

function WorkspaceTripDetailPage() {
  const { aggregate: initialAggregate, loadError } = ((Route.useLoaderData?.() as any) || {});
  const [aggregate, setAggregate] = useState<TripAggregateDTO | null>(initialAggregate);
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [isCopied, setIsCopied] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isImportVoucherOpen, setIsImportVoucherOpen] = useState(false);
  const [importVoucherMode, setImportVoucherMode] = useState<"main" | "extra_tour" | "replace_reaccommodation">("main");
  const [selectedVoucherId, setSelectedVoucherId] = useState<string | null>(null);
  const [isExtraTourSheetOpen, setIsExtraTourSheetOpen] = useState(false);
  const [extraTourForm, setExtraTourForm] = useState({
    title: "",
    date: "",
    startTime: "",
    pickupTime: "",
    duration: "",
    meetingPoint: "",
    address: "",
    supplier: "",
    contactName: "",
    contactPhone: "",
    confirmationCode: "",
    fullItinerary: "",
    inclusionsText: "",
    recommendationsText: "",
    assignedRoomNumbers: [] as string[],
    assignedPassengerNames: [] as string[],
  });
  const [isInfotravelBusy, setIsInfotravelBusy] = useState(false);
  const [isInfotravelDialogOpen, setIsInfotravelDialogOpen] = useState(false);
  const [infotravelBookingInput, setInfotravelBookingInput] = useState("");
  const [isPenaltyCalculatorOpen, setIsPenaltyCalculatorOpen] = useState(false);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditSourceFilter, setAuditSourceFilter] = useState("all");

  // ── Estados Financeiros & Boletos 3-em-1 ──
  const tripFinancialDetails = (aggregate?.trip?.financial_details || {}) as any;
  const ssotSheet = (aggregate?.financialSheet || null) as any;
  const [financialGrossCents, setFinancialGrossCents] = useState<number>(
    ssotSheet?.gross_sale_cents ?? tripFinancialDetails.gross_price_cents ?? aggregate?.trip?.total_cents ?? 0
  );
  const [financialTablePriceCents, setFinancialTablePriceCents] = useState<number>(
    ssotSheet?.operator_table_price_cents ??
      tripFinancialDetails.operator_table_price_cents ??
      tripFinancialDetails.gross_price_cents ??
      aggregate?.trip?.total_cents ??
      0
  );
  const [financialTaxesCents, setFinancialTaxesCents] = useState<number>(
    ssotSheet?.non_commissionable_cents ??
      Number(tripFinancialDetails.taxes_cents || 0) + Number(tripFinancialDetails.fees_cents || 0)
  );
  const [financialOperatorNetCents, setFinancialOperatorNetCents] = useState<number>(
    tripFinancialDetails.operator_net_cents ?? 0
  );
  const [financialServiceFeeCents, setFinancialServiceFeeCents] = useState<number>(
    tripFinancialDetails.agency_service_fee_cents ?? 0
  );
  const [financialSupplierDiscountCents, setFinancialSupplierDiscountCents] = useState<number>(
    ssotSheet?.supplier_funded_discount_cents ?? tripFinancialDetails.supplier_funded_discount_cents ?? 0
  );
  const [financialAgencyDiscountCents, setFinancialAgencyDiscountCents] = useState<number>(
    ssotSheet?.agency_funded_discount_cents ?? tripFinancialDetails.agency_funded_discount_cents ?? 0
  );
  const [financialAgentDiscountCents, setFinancialAgentDiscountCents] = useState<number>(
    ssotSheet?.agent_funded_discount_cents ?? tripFinancialDetails.agent_funded_discount_cents ?? 0
  );
  const [financialAgencyPct, setFinancialAgencyPct] = useState<number>(
    Number(ssotSheet?.commission_percentage ?? tripFinancialDetails.agency_commission_pct ?? 0)
  );
  const [financialFareMode, setFinancialFareMode] = useState<"gross" | "net" | "gross_plus_over">(
    (ssotSheet?.fare_pricing_mode || tripFinancialDetails.fare_pricing_mode) === "net"
      ? "net"
      : (ssotSheet?.fare_pricing_mode || tripFinancialDetails.fare_pricing_mode) === "gross_plus_over"
        ? "gross_plus_over"
        : "gross"
  );
  const [financialSellerProfileId, setFinancialSellerProfileId] = useState<string>(
    ssotSheet?.seller_profile_id ||
      tripFinancialDetails.seller_profile_id ||
      (aggregate?.trip as any)?.created_by_profile_id ||
      ""
  );
  const [financialLeadOrigin, setFinancialLeadOrigin] = useState<string>(
    ssotSheet?.lead_origin_channel || tripFinancialDetails.lead_origin_channel || "whatsapp"
  );
  const [salesAgents, setSalesAgents] = useState<Array<{ profileId: string; name: string; role: string }>>([]);
  const [financialAgentPercent, setFinancialAgentPercent] = useState<number>(
    ssotSheet?.agent_base_commission_pct ?? tripFinancialDetails.agent_commission_percent ?? 30
  );
  const [financialOperatorName, setFinancialOperatorName] = useState<string>(
    tripFinancialDetails.operator_name || aggregate?.trip?.operator_name || ""
  );
  const [financialExternalUrl, setFinancialExternalUrl] = useState<string>(
    tripFinancialDetails.external_finance_url || ""
  );
  const [financialPaymentMethod, setFinancialPaymentMethod] = useState<string>(
    tripFinancialDetails.payment_method || aggregate?.trip?.payment_method || "boleto_parcelado"
  );
  const [financialInstallments, setFinancialInstallments] = useState<any[]>(() => {
    const canonicalBoletos = Array.isArray(aggregate?.boletos) ? aggregate.boletos : [];
    if (canonicalBoletos.length > 0) {
      return canonicalBoletos.map((b: any) => ({
        id: b.id,
        installment_number: b.installment_number,
        total_installments: b.total_installments,
        due_date: b.due_date,
        amount_cents: b.amount_cents,
        digitable_line: b.digitable_line || "",
        pdf_url: b.boleto_pdf_url || "",
        receipt_file_url: b.receipt_file_url || null,
        bank_name: b.operator_slug || undefined,
        status:
          b.status === "reconciled" || b.status === "paid"
            ? "paid"
            : b.status === "receipt_uploaded"
              ? "receipt_uploaded"
              : b.status === "overdue"
                ? "overdue"
                : "pending",
        paid_at: b.reconciled_at || null,
      }));
    }
    return Array.isArray(tripFinancialDetails.installments) ? tripFinancialDetails.installments : [];
  });
  const [isOcrBoletoLoading, setIsOcrBoletoLoading] = useState(false);
  const [isSavingFinancial, setIsSavingFinancial] = useState(false);
  const [financialPaymentSplits, setFinancialPaymentSplits] = useState<any[]>(() =>
    Array.isArray(aggregate?.paymentSplits) ? aggregate.paymentSplits : [],
  );

  const { data: storeFinancialAccounts = [] } = useQuery<StoreFinancialAccountDTO[]>({
    queryKey: ["store-financial-accounts"],
    queryFn: () => listStoreFinancialAccountsFn(),
  });

  const { data: tripCommPermissions } = useQuery({
    queryKey: ["trip-detail-financial-rbac"],
    queryFn: () => getAgencySalesAndCommissionConfigFn({ data: {} }),
  });
  const canEditTripFinancials = Boolean(tripCommPermissions?.isManagerOrOwner);
  const [isAddInstallmentOpen, setIsAddInstallmentOpen] = useState(false);
  const [newInstNumber, setNewInstNumber] = useState(1);
  const [newInstTotal, setNewInstTotal] = useState(10);
  const [newInstDueDate, setNewInstDueDate] = useState("");
  const [newInstAmountCents, setNewInstAmountCents] = useState(0);
  const [newInstDigitableLine, setNewInstDigitableLine] = useState("");
  const [newInstBankName, setNewInstBankName] = useState("Banco");

  // ── Estados do Portal do Viajante Personalizado (Fotos, Vídeos e Dicas) ──
  const initialPortalContent = ((aggregate?.trip as any)?.portal_content && typeof (aggregate?.trip as any)?.portal_content === "object")
    ? (aggregate?.trip as any).portal_content
    : {};
  const [portalCoverUrl, setPortalCoverUrl] = useState<string>(aggregate?.trip?.cover_image_url || "");
  const [portalWelcomeNote, setPortalWelcomeNote] = useState<string>(initialPortalContent.welcome_note || "");
  const [portalMediaItems, setPortalMediaItems] = useState<any[]>(
    Array.isArray(initialPortalContent.portal_media) ? initialPortalContent.portal_media : [],
  );
  const [portalTipsList, setPortalTipsList] = useState<Array<{ id: string; category: string; title: string; description: string }>>(
    Array.isArray(initialPortalContent.portal_tips) ? initialPortalContent.portal_tips : [],
  );
  const [portalVisibility, setPortalVisibility] = useState<{
    hide_financial: boolean;
    hide_pre_boarding: boolean;
    hide_itinerary: boolean;
    hide_support: boolean;
    hide_group_album: boolean;
    hide_vouchers: boolean;
    hide_visas: boolean;
    hide_contracts: boolean;
    hide_cancel_request: boolean;
    hide_reaccommodation: boolean;
    hide_memories_feed: boolean;
  }>({
    hide_financial: Boolean(initialPortalContent.visibility?.hide_financial),
    hide_pre_boarding: Boolean(initialPortalContent.visibility?.hide_pre_boarding),
    hide_itinerary: Boolean(initialPortalContent.visibility?.hide_itinerary),
    hide_support: Boolean(initialPortalContent.visibility?.hide_support),
    hide_group_album: Boolean(initialPortalContent.visibility?.hide_group_album),
    hide_vouchers: Boolean(initialPortalContent.visibility?.hide_vouchers),
    hide_visas: Boolean(initialPortalContent.visibility?.hide_visas),
    hide_contracts: Boolean(initialPortalContent.visibility?.hide_contracts),
    hide_cancel_request: Boolean(initialPortalContent.visibility?.hide_cancel_request),
    hide_reaccommodation: Boolean(initialPortalContent.visibility?.hide_reaccommodation),
    hide_memories_feed: Boolean(initialPortalContent.visibility?.hide_memories_feed),
  });
  const [portalToken, setPortalToken] = useState<string>(String(initialPortalContent.public_token || ""));
  const [portalProcedures, setPortalProcedures] = useState<any[]>(
    Array.isArray(initialPortalContent.required_procedures) ? initialPortalContent.required_procedures : [],
  );
  const [isSyncingRegulatory, setIsSyncingRegulatory] = useState(false);
  const [scanningProcId, setScanningProcId] = useState<string | null>(null);
  const [newTipCategory, setNewTipCategory] = useState("Dica");
  const [newTipTitle, setNewTipTitle] = useState("");
  const [newTipDescription, setNewTipDescription] = useState("");
  const [isSavingPortal, setIsSavingPortal] = useState(false);

  // Modal de Adicionar Localizador
  const [isAddLocatorOpen, setIsAddLocatorOpen] = useState(false);
  const [locatorForm, setLocatorForm] = useState({
    itemType: "flight" as const,
    providerName: "",
    locatorCode: "",
    status: "confirmed" as const,
    serviceDate: "",
    notes: "",
  });

  // Modal de Passageiro
  const [passengerViewMode, setPassengerViewMode] = useState<"cards" | "list">("cards");
  const [isPassengerSheetOpen, setIsPassengerSheetOpen] = useState(false);
  const [passengerForm, setPassengerForm] = useState({
    id: undefined as string | undefined,
    fullName: "",
    documentType: "rg",
    document: "",
    documentExpiry: "",
    nationality: "Brasileira",
    birthDate: "",
    email: "",
    phone: "",
    seatNumber: "",
    isLeadPassenger: false,
    roomNumber: "",
    familyGroup: "",
    travelerRole: "acompanhante" as TravelerRole,
    guardianName: "",
    notes: "",
  });

  const saveLocatorMutation = useMutation({
    mutationFn: (data: typeof locatorForm) =>
      saveConfirmationItem({
        data: {
          tripId: aggregate?.trip?.id || "",
          itemType: data.itemType,
          providerName: data.providerName,
          locatorCode: data.locatorCode,
          status: data.status,
          serviceDate: data.serviceDate || undefined,
          notes: data.notes || undefined,
        },
      }),
    onSuccess: (res) => {
      toast.success("Localizador cadastrado com sucesso!");
      setIsAddLocatorOpen(false);
      setLocatorForm({
        itemType: "flight",
        providerName: "",
        locatorCode: "",
        status: "confirmed",
        serviceDate: "",
        notes: "",
      });
      const newItem: TripConfirmationItemDTO = {
        id: res.id,
        trip_id: aggregate?.trip?.id || "",
        item_type: locatorForm.itemType,
        provider_name: locatorForm.providerName,
        locator_code: locatorForm.locatorCode,
        status: locatorForm.status,
        service_date: locatorForm.serviceDate || null,
        notes: locatorForm.notes || null,
      };
      setAggregate((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          confirmationItems: [newItem, ...(prev.confirmationItems || [])],
        };
      });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar localizador");
    },
  });

  const savePassengerMut = useMutation({
    mutationFn: (data: typeof passengerForm) =>
      saveTripPassenger({
        data: {
          id: data.id,
          tripId: aggregate?.trip?.id || "",
          fullName: data.fullName,
          documentType: data.documentType,
          document: data.document,
          documentExpiry: data.documentExpiry || undefined,
          nationality: data.nationality,
          birthDate: data.birthDate || undefined,
          email: data.email || undefined,
          phone: data.phone || undefined,
          seatNumber: data.seatNumber || undefined,
          isLeadPassenger: data.travelerRole === "titular" || data.isLeadPassenger,
          roomNumber: data.roomNumber || undefined,
          familyGroup: data.familyGroup || undefined,
          travelerRole: data.travelerRole,
          guardianName: data.guardianName || undefined,
          notes: data.notes || undefined,
        },
      }),
    onSuccess: async () => {
      toast.success("Passageiro salvo com sucesso!");
      setIsPassengerSheetOpen(false);
      const updated = await getTripAggregate({ data: { tripId: aggregate?.trip?.id || "" } }).catch(() => null);
      if (updated) setAggregate(updated);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar passageiro");
    },
  });

  const deletePassengerMut = useMutation({
    mutationFn: (passengerId: string) =>
      deleteTripPassenger({
        data: { passengerId },
      }),
    onSuccess: async () => {
      toast.success("Passageiro excluído!");
      const updated = await getTripAggregate({ data: { tripId: aggregate?.trip?.id || "" } }).catch(() => null);
      if (updated) setAggregate(updated);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao excluir passageiro");
    },
  });

  const saveExtraTourVoucherMut = useMutation({
    mutationFn: () =>
      createExtraTourVoucherForTrip({
        data: {
          tripId: aggregate?.trip?.id || "",
          storeId: aggregate?.trip?.store_id,
          title: extraTourForm.title.trim(),
          tours: [
            {
              title: extraTourForm.title.trim(),
              date: extraTourForm.date || null,
              start_time: extraTourForm.startTime || null,
              pickup_time: extraTourForm.pickupTime || null,
              duration: extraTourForm.duration || null,
              meeting_point: extraTourForm.meetingPoint || null,
              address: extraTourForm.address || null,
              supplier: extraTourForm.supplier || null,
              contact_name: extraTourForm.contactName || null,
              contact_phone: extraTourForm.contactPhone || null,
              confirmation_code: extraTourForm.confirmationCode || null,
              full_itinerary: extraTourForm.fullItinerary || null,
              description: extraTourForm.fullItinerary || null,
              inclusions: extraTourForm.inclusionsText
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean),
              recommendations: extraTourForm.recommendationsText
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean),
              assigned_room_numbers: extraTourForm.assignedRoomNumbers,
              assigned_passenger_names: extraTourForm.assignedPassengerNames,
            },
          ],
          passengers: aggregate?.passengers
            ?.filter((p: any) => {
              if (
                extraTourForm.assignedRoomNumbers.length === 0 &&
                extraTourForm.assignedPassengerNames.length === 0
              ) {
                return true;
              }
              const pRoom = (p.room_number || p.documents_metadata?.room_number || "").trim();
              return (
                extraTourForm.assignedPassengerNames.includes(p.full_name) ||
                (pRoom && extraTourForm.assignedRoomNumbers.includes(pRoom))
              );
            })
            .map((p: any) => ({
              name: p.full_name,
              document: p.document,
              document_type: p.document_type,
              room_number: p.room_number || p.documents_metadata?.room_number,
              family_group: p.family_group || p.documents_metadata?.family_group,
              traveler_role: p.traveler_role || p.documents_metadata?.traveler_role,
              guardian_name: p.guardian_name || p.documents_metadata?.guardian_name,
            })) || [],
        },
      }),
    onSuccess: async (res) => {
      toast.success("Voucher extra de passeio criado!");
      setIsExtraTourSheetOpen(false);
      setSelectedVoucherId(res.voucherId);
      const updated = await getTripAggregate({ data: { tripId: aggregate?.trip?.id || "" } }).catch(() => null);
      if (updated) setAggregate(updated);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao criar voucher extra.");
    },
  });

  const handleImportInfotravel = () => {
    if (!aggregate?.trip) return;
    setInfotravelBookingInput("");
    setIsInfotravelDialogOpen(true);
  };

  const handleConfirmImportInfotravel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aggregate?.trip) return;
    const bookingId = infotravelBookingInput.trim();
    if (!bookingId) return;
    setIsInfotravelBusy(true);
    try {
      await importInfotravelBookingToTrip({ data: { agencyId: aggregate.trip.store_id, bookingId, tripId: aggregate.trip.id } });
      const updated = await getTripAggregate({ data: { tripId: aggregate.trip.id } });
      setAggregate(updated);
      setIsInfotravelDialogOpen(false);
      setInfotravelBookingInput("");
      toast.success("Reserva InfoTravel importada e aplicada à viagem.");
    } catch (error: any) {
      toast.error(error?.message || "Não foi possível importar a reserva InfoTravel.");
    } finally {
      setIsInfotravelBusy(false);
    }
  };

  const handleSyncInfotravel = async () => {
    if (!aggregate?.trip) return;
    setIsInfotravelBusy(true);
    try {
      await syncInfotravelTrip({ data: { agencyId: aggregate.trip.store_id, tripId: aggregate.trip.id } });
      const updated = await getTripAggregate({ data: { tripId: aggregate.trip.id } });
      setAggregate(updated);
      toast.success("Sincronização InfoTravel concluída.");
    } catch (error: any) {
      toast.error(error?.message || "Não foi possível sincronizar a viagem no InfoTravel.");
    } finally {
      setIsInfotravelBusy(false);
    }
  };

  if (aggregate === null || aggregate === undefined || aggregate.trip === null || aggregate.trip === undefined) {
    return (
      <div className="py-20 text-center space-y-4">
        <div className="size-12 rounded-lg bg-muted/60 flex items-center justify-center mx-auto text-muted-foreground">
          <Compass className="size-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-foreground">
            {loadError && !String(loadError).toLowerCase().includes("não encontrada")
              ? "Erro ao carregar viagem"
              : "Viagem não encontrada"}
          </h2>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {loadError || "A reserva solicitada não existe ou ainda não foi confirmada."}
          </p>
        </div>
        <Button asChild  variant="outline" className="rounded-lg text-xs font-bold h-11 min-h-11 px-3 text-xs">
          <Link to="/workspace/turismo/viagens">Voltar para Viagens e Reservas</Link>
        </Button>
      </div>
    );
  }

  const trip = aggregate.trip;
  const store = aggregate.store;
  const mainVoucher = aggregate.vouchers[0];
  const activeVoucher =
    aggregate.vouchers.find((v) => v.id === selectedVoucherId) || mainVoucher;

  const origin = typeof window !== "undefined" ? window.location.origin : "https://usewaesy.com";
  const voucherPublicUrl = mainVoucher ? `${origin}/voucher/${mainVoucher.public_token}` : "";
  const contractPublicUrl = aggregate.contract?.public_token
    ? `${origin}/contrato/${aggregate.contract.public_token}`
    : "";

  const handleCopyVoucherUrl = () => {
    if (!voucherPublicUrl) return;
    navigator.clipboard.writeText(voucherPublicUrl);
    setIsCopied(true);
    toast.success("Link do voucher copiado!");
    setTimeout(() => setIsCopied(false), 2000);
  };

  const [isPortalCopied, setIsPortalCopied] = useState(false);
  const [isScanningIdentityOcr, setIsScanningIdentityOcr] = useState(false);
  const [promotingPassengerId, setPromotingPassengerId] = useState<string | null>(null);
  const travelerPortalPath = portalToken
    ? `/viajante/viagem/${trip.id}?token=${encodeURIComponent(portalToken)}`
    : `/viajante/viagem/${trip.id}`;

  const ensureMagicPortalPath = async (): Promise<string> => {
    if (portalToken) return `/viajante/viagem/${trip.id}?token=${encodeURIComponent(portalToken)}`;
    const res = await getOrGenerateTripPortalLinkFn({ data: { tripId: trip.id } });
    if (res?.publicToken) {
      setPortalToken(res.publicToken);
      return res.portalPath;
    }
    return `/viajante/viagem/${trip.id}`;
  };

  const handleScanIdentityOcr = async (file: File | undefined) => {
    if (!file) return;
    setIsScanningIdentityOcr(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const raw = String(reader.result || "");
          resolve(raw.includes(",") ? raw.split(",")[1] || "" : raw);
        };
        reader.onerror = () => reject(new Error("Falha ao ler arquivo."));
        reader.readAsDataURL(file);
      });
      const extracted = await extractIdentityDocumentOcr({
        data: {
          base64,
          mimeType: file.type || "image/jpeg",
          fileName: file.name,
        },
      });
      setPassengerForm((prev) => ({
        ...prev,
        fullName: extracted.full_name || prev.fullName,
        documentType: extracted.document_type || prev.documentType || "rg",
        document: extracted.document_number || extracted.cpf || prev.document,
        documentExpiry: extracted.document_expiry || prev.documentExpiry,
        birthDate: extracted.birth_date || prev.birthDate,
        nationality: extracted.nationality || prev.nationality || "Brasileira",
      }));
      setIsPassengerSheetOpen(true);
      toast.success("Documento lido via OCR! Confira os dados antes de salvar.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível ler o documento via OCR.");
    } finally {
      setIsScanningIdentityOcr(false);
    }
  };

  const handlePromotePassengerToCrm = async (passengerId?: string) => {
    setPromotingPassengerId(passengerId || "titular");
    try {
      const res = await promoteTripPassengerToCustomer({
        data: { tripId: trip.id, passengerId },
      });
      const refreshed = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
      if (refreshed) setAggregate(refreshed);
      toast.success(
        res.created
          ? "Cliente criado e vinculado ao CRM com sucesso!"
          : "Cliente existente atualizado e vinculado ao CRM!",
      );
    } catch (err: any) {
      toast.error(err?.message || "Erro ao vincular passageiro ao CRM.");
    } finally {
      setPromotingPassengerId(null);
    }
  };

  const handleCopyPortalUrl = () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    navigator.clipboard.writeText(`${origin}${travelerPortalPath}`);
    setIsPortalCopied(true);
    toast.success("Link Minha Viagem copiado!");
    setTimeout(() => setIsPortalCopied(false), 2000);
  };

  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  const handleExportPdf = async () => {
    try {
      setIsExportingPdf(true);
      const targetId = document.getElementById("voucher-canvas")
        ? "voucher-canvas"
        : "voucher-printable-area";
      const targetEl = document.getElementById(targetId);
      if (targetEl) {
        await forceLoadElementImages(targetEl, 4000);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      }
      await exportElementAsPdf(
        targetId,
        `Voucher_${trip.trip_number}_${trip.destination_city}.pdf`
      );
      toast.success("PDF gerado com sucesso!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao gerar PDF.");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const openNewPassenger = () => {
    setPassengerForm({
      id: undefined,
      fullName: "",
      documentType: "passport",
      document: "",
      documentExpiry: "",
      nationality: "Brasileira",
      birthDate: "",
      email: "",
      phone: "",
      seatNumber: "",
      isLeadPassenger: false,
      roomNumber: "",
      familyGroup: "",
      travelerRole: "acompanhante",
      guardianName: "",
      notes: "",
    });
    setIsPassengerSheetOpen(true);
  };

  const openEditPassenger = (pax: TripPassengerDTO) => {
    const rawPax = pax as any;
    const role: TravelerRole =
      rawPax.traveler_role || (pax.is_lead_passenger ? "titular" : "acompanhante");
    setPassengerForm({
      id: pax.id,
      fullName: pax.full_name || "",
      documentType: pax.document_type || "rg",
      document: pax.document || "",
      documentExpiry: pax.document_expiry || "",
      nationality: pax.nationality || "Brasileira",
      birthDate: pax.birth_date || "",
      email: pax.email || "",
      phone: pax.phone || "",
      seatNumber: pax.seat_number || "",
      isLeadPassenger: pax.is_lead_passenger || role === "titular",
      roomNumber: rawPax.room_number || rawPax.documents_metadata?.room_number || "",
      familyGroup: rawPax.family_group || rawPax.documents_metadata?.family_group || "",
      travelerRole: role,
      guardianName: rawPax.guardian_name || rawPax.documents_metadata?.guardian_name || "",
      notes: pax.notes || "",
    });
    setIsPassengerSheetOpen(true);
  };

  const cleanWhatsapp = (trip.client_whatsapp || "").replace(/\D/g, "");

  const handleSendWhatsappKit = async () => {
    const rawPhone = (trip.client_whatsapp || "").replace(/\D/g, "");
    if (!rawPhone) {
      toast.error("Cliente não possui WhatsApp cadastrado.");
      return;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const magicPath = await ensureMagicPortalPath().catch(() => travelerPortalPath);
    const travelerPortalUrl = `${origin}${magicPath}`;
    const contractToken = aggregate.contract?.public_token || (trip as any).contract_token || "";
    const contractUrl = contractToken ? `${origin}/contrato/${contractToken}` : "";
    const msg = encodeURIComponent(
      `Olá ${trip.client_name}! Segue o seu Kit de Viagem para ${trip.destination_city} (Ref: ${trip.trip_number}):\n\n` +
        `Portal Minha Viagem & Vouchers: ${travelerPortalUrl}\n` +
        (contractUrl ? `Contrato de Intermediação Assinado: ${contractUrl}\n\n` : "\n") +
        `Estamos à disposição no plantão da agência para qualquer apoio antes ou durante a viagem!`,
    );
    window.open(`https://wa.me/55${rawPhone}?text=${msg}`, "_blank", "noopener,noreferrer");
    toast.success("Abrindo WhatsApp com Kit de Viagem...");
  };

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200 motion-reduce:transition-none">
      {/* ── 1. CABEÇALHO DA VIAGEM (Hierarquia Limpa, Sem Botões Duplicados) ── */}
      <TripDetailHeader
        aggregate={aggregate}
        isInfotravelBusy={isInfotravelBusy}
        isPortalCopied={isPortalCopied}
        isVoucherCopied={isCopied}
        travelerPortalPath={travelerPortalPath}
        voucherPublicUrl={voucherPublicUrl}
        contractPublicUrl={contractPublicUrl}
        onImportInfotravel={handleImportInfotravel}
        onSyncInfotravel={handleSyncInfotravel}
        onOpenImportOcr={() => setIsImportVoucherOpen(true)}
        onCopyPortalUrl={handleCopyPortalUrl}
        onCopyVoucherUrl={handleCopyVoucherUrl}
        onOpenPenaltyCalculator={() => setIsPenaltyCalculatorOpen(true)}
        onSendWhatsappKit={handleSendWhatsappKit}
      />

      {/* ── 2. ABAS DE NAVEGAÇÃO ── */}
      {/* design-lint-ignore DL-30 reason:"Horizontal scrollable tabs navigation bar" expiry:"2027-12-31" */}
      <div className="flex items-center overflow-x-auto scroll-area-carousel pb-1">
        <SegmentedControl
          size="sm"
          value={activeTab}
          onChange={(val) => setActiveTab(val as any)}
          options={[
            { id: "overview", label: "Visão Geral", icon: <Compass className="size-3.5" /> },
            { id: "passengers", label: "Viajantes", icon: <Users className="size-3.5" />, badge: String(aggregate.passengers.length) },
            {
              id: "services",
              label: "Serviços",
              icon: <Car className="size-3.5" />,
              badge:
                (Array.isArray(trip.transfers) ? trip.transfers.length : 0) +
                  (Array.isArray(trip.tours) ? trip.tours.length : 0) >
                0
                  ? String(
                      (Array.isArray(trip.transfers) ? trip.transfers.length : 0) +
                        (Array.isArray(trip.tours) ? trip.tours.length : 0),
                    )
                  : undefined,
            },
            { id: "locators", label: "Localizadores", icon: <Ticket className="size-3.5" />, badge: String(aggregate.confirmationItems.length) },
            { id: "policies", label: "Políticas", icon: <ShieldCheck className="size-3.5" /> },
            { id: "contract", label: "Contrato", icon: <FileCheck2 className="size-3.5" /> },
            { id: "vouchers", label: "Vouchers", icon: <Plane className="size-3.5" /> },
            { id: "financial", label: "Financeiro", icon: <CreditCard className="size-3.5" /> },
            { id: "portal", label: "Portal", icon: <ExternalLink className="size-3.5" /> },
            {
              id: "audit",
              label: "Logs",
              icon: <Clock className="size-3.5" />,
              badge: Array.isArray(((trip as any).portal_content as any)?.version_history) && ((trip as any).portal_content as any).version_history.length > 0
                ? String(((trip as any).portal_content as any).version_history.length)
                : undefined,
            },
          ]}
        />
      </div>

      {/* ── 3. CONTEÚDO DAS ABAS ── */}

          {/* ABA 1: VISÃO GERAL (Layout 2 Colunas, Hierarquia Operacional, Zero Containeritis) */}
      {activeTab === "audit" && (() => {
        const versionHistory: any[] = Array.isArray(((trip as any).portal_content as any)?.version_history)
          ? ((trip as any).portal_content as any).version_history
          : [];
        const sourceLabels: Record<string, string> = {
          manual_edit: "Edição Manual",
          ocr_import: "Importação OCR",
          reaccommodation: "Reacomodação / Substituição",
          extra_tour_voucher: "Voucher Extra de Passeio",
          infotravel_sync: "Sincronização InfoTravel",
          wooba_sync: "Sincronização Wooba",
          portal_customization: "Portal & Visibilidade",
          passenger_edit: "Viajantes & Quartos",
          voucher_delete: "Exclusão de Voucher",
        };
        const filteredHistory = versionHistory.filter((entry: any) => {
          if (auditSourceFilter !== "all" && entry.source !== auditSourceFilter) return false;
          if (!auditSearch.trim()) return true;
          const q = auditSearch.trim().toLowerCase();
          const inSummary = String(entry.summary || "").toLowerCase().includes(q);
          const inActor = String(entry.actor_name || "").toLowerCase().includes(q);
          const inChanges = Array.isArray(entry.changes)
            ? entry.changes.some((c: any) =>
                `${c.label || ""} ${c.field || ""} ${c.before || ""} ${c.after || ""}`.toLowerCase().includes(q),
              )
            : false;
          return inSummary || inActor || inChanges;
        });

        const exportLogsJson = () => {
          const blob = new Blob([JSON.stringify(filteredHistory, null, 2)], { type: "application/json;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `viagem-${trip.trip_number || trip.id}-logs.json`;
          link.click();
          URL.revokeObjectURL(url);
        };

        const exportLogsCsv = () => {
          const header = ["Versao", "Data", "Origem", "Autor", "Resumo", "Alteracoes"];
          const rows = filteredHistory.map((e: any) => [
            e.version || "",
            e.timestamp || "",
            e.source || "",
            `"${String(e.actor_name || "").replace(/"/g, '""')}"`,
            `"${String(e.summary || "").replace(/"/g, '""')}"`,
            `"${(Array.isArray(e.changes) ? e.changes.map((c: any) => `${c.label}: ${c.before} -> ${c.after}`).join(" | ") : "").replace(/"/g, '""')}"`,
          ].join(";"));
          const blob = new Blob([[header.join(";"), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `viagem-${trip.trip_number || trip.id}-logs.csv`;
          link.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Histórico de Versões
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="text-xs font-mono">
                    {filteredHistory.length} / {versionHistory.length} versão(ões)
                  </Badge>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={exportLogsCsv}
                    disabled={filteredHistory.length === 0}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                  >
                    <Download className="size-3.5" /> CSV
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={exportLogsJson}
                    disabled={filteredHistory.length === 0}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                  >
                    <Download className="size-3.5" /> JSON
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  placeholder="Buscar por campo, PNR, ator ou resumo..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="h-11 text-xs sm:col-span-2"
                />
                <select
                  aria-label="Filtrar origem do log"
                  value={auditSourceFilter}
                  onChange={(e) => setAuditSourceFilter(e.target.value)}
                  className="h-11 rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="all">Todas as origens</option>
                  {Object.entries(sourceLabels).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground rounded-lg border border-dashed border-border">
                Nenhum registro encontrado para o filtro selecionado.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredHistory.map((entry: any) => (
                  <div key={entry.id || entry.version} className="p-4 rounded-lg bg-card border border-border/80 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono text-xs">
                          v{entry.version || 1}
                        </Badge>
                        <Badge variant="secondary" className="text-xs">
                          {sourceLabels[entry.source] || entry.source}
                        </Badge>
                        <span className="font-bold text-foreground">{entry.summary}</span>
                      </div>
                      <span className="text-muted-foreground font-mono">
                        {entry.actor_name || "Equipe"} · {entry.timestamp ? new Date(entry.timestamp).toLocaleString("pt-BR") : ""}
                      </span>
                    </div>
                    {Array.isArray(entry.changes) && entry.changes.length > 0 && (
                      <div className="pt-2 border-t border-border/50 space-y-1">
                        {entry.changes.map((ch: any, cIdx: number) => (
                          <div key={cIdx} className="flex flex-wrap items-baseline gap-2 text-xs">
                            <span className="font-semibold text-foreground">{ch.label || ch.field}:</span>
                            <span className="text-muted-foreground line-through">{ch.before}</span>
                            <span className="text-muted-foreground">→</span>
                            <span className="text-foreground font-medium">{ch.after}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ABA 1: VISÃO GERAL (Layout 2 Colunas, Hierarquia Operacional, Zero Containeritis) */}
      {activeTab === "overview" && (
        <TripOverviewTab
          aggregate={aggregate}
          mainVoucher={mainVoucher}
          onNavigateTab={(tab) => setActiveTab(tab)}
          onStructureSaved={async () => {
            const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
            if (updated) setAggregate(updated);
          }}
        />
      )}

      {/* ABA 2: CONTRATANTES, PASSAGEIROS & ROOMING LIST (Com Acompanhamento de Validade de Documentos) */}
      {activeTab === "passengers" && (
        <div className="space-y-6">
          <TripContractorsPanel
            tripId={trip.id}
            initialContractors={
              Array.isArray((trip.financial_details as any)?.contractors)
                ? (trip.financial_details as any).contractors
                : []
            }
            onSaved={async () => {
              const refreshed = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
              if (refreshed) setAggregate(refreshed);
            }}
          />

          <section className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-border/60">
            <div className="flex items-center gap-2 min-w-0">
              <Users className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">Viajantes</h2>
              <Badge variant="secondary" className="text-xs font-mono tabular-nums">
                {aggregate.passengers.length}
              </Badge>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                id="trip-pax-ocr-input"
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  handleScanIdentityOcr(file);
                }}
              />

              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-1">
                <button
                  type="button"
                  onClick={() => setPassengerViewMode("cards")}
                  className={`inline-flex items-center gap-1 px-3 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-md text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    passengerViewMode === "cards"
                      ? "bg-background text-foreground border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <LayoutGrid className="size-3.5" /> Cards
                </button>
                <button
                  type="button"
                  onClick={() => setPassengerViewMode("list")}
                  className={`inline-flex items-center gap-1 px-3 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-md text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    passengerViewMode === "list"
                      ? "bg-background text-foreground border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <List className="size-3.5" /> Lista
                </button>
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Mais ações de viajantes"
                    className="rounded-lg size-11 min-h-11 min-w-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {isScanningIdentityOcr || promotingPassengerId === "titular" ? (
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <MoreHorizontal className="size-4" />
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    disabled={isScanningIdentityOcr}
                    onClick={() => document.getElementById("trip-pax-ocr-input")?.click()}
                    className="gap-2 cursor-pointer"
                  >
                    <ScanLine className="size-4 text-muted-foreground" />
                    <span>{isScanningIdentityOcr ? "Lendo OCR..." : "Ler Doc (OCR)"}</span>
                  </DropdownMenuItem>
                  {!trip.customer_id && (
                    <DropdownMenuItem
                      disabled={promotingPassengerId === "titular"}
                      onClick={() => handlePromotePassengerToCrm()}
                      className="gap-2 cursor-pointer"
                    >
                      <UserPlus className="size-4 text-muted-foreground" />
                      <span>Vincular Titular ao CRM</span>
                    </DropdownMenuItem>
                  )}
                  {aggregate.passengers.length > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={async () => {
                          try {
                            await releaseTripVouchersToTraveler({ data: { tripId: trip.id } });
                            const refreshed = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
                            if (refreshed) setAggregate(refreshed);
                            toast.success(`Vouchers liberados para ${aggregate.passengers.length} viajante(s).`);
                          } catch (err: any) {
                            toast.error(err?.message || "Erro ao liberar vouchers.");
                          }
                        }}
                        className="gap-2 cursor-pointer"
                      >
                        <Ticket className="size-4 text-muted-foreground" />
                        <span>Liberar Vouchers ({aggregate.passengers.length})</span>
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                variant="default"
                onClick={openNewPassenger}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Novo Passageiro</span>
              </Button>
            </div>
          </div>

          {aggregate.passengers.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground space-y-3 rounded-xl border border-dashed border-border">
              <Users className="size-10 mx-auto text-muted-foreground/40" />
              <div className="space-y-1">
                <p className="font-semibold text-foreground text-sm">Nenhum passageiro cadastrado</p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={openNewPassenger}
                className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cadastrar Titular
              </Button>
            </div>
          ) : passengerViewMode === "list" ? (
            <div className="space-y-4">
              {groupTravelersByFamilyOrRoom(
                aggregate.passengers.map((p: any) => ({
                  id: p.id,
                  name: p.full_name,
                  full_name: p.full_name,
                  document_type: p.document_type,
                  document: p.document,
                  document_expiry: p.document_expiry,
                  birth_date: p.birth_date,
                  is_lead: p.is_lead_passenger,
                  room_number: p.room_number || p.documents_metadata?.room_number,
                  family_group: p.family_group || p.documents_metadata?.family_group,
                  traveler_role: p.traveler_role || p.documents_metadata?.traveler_role,
                  guardian_name: p.guardian_name || p.documents_metadata?.guardian_name,
                  ticket_number: p.documents_metadata?.ticket_number,
                  raw: p,
                })),
              ).map((group) => (
                <div key={group.groupKey} className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {(group as any).groupLabel || (group as any).label}
                    </span>
                    <Badge variant="outline" className="text-xs tabular-nums">
                      {group.members.length}
                    </Badge>
                  </div>
                  <div className="divide-y divide-border/60 rounded-xl border border-border bg-card">
                    {group.members.map((member: any) => {
                      const pax = member.raw as TripPassengerDTO;
                      return (
                        <div
                          key={pax.id}
                          className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground">{pax.full_name}</span>
                              {member.traveler_role === "titular" && (
                                <Badge variant="outline" className="text-xs font-semibold text-primary border-primary/30">
                                  Titular
                                </Badge>
                              )}
                              {member.traveler_role === "crianca" && (
                                <Badge variant="outline" className="text-xs">Criança</Badge>
                              )}
                              {member.traveler_role === "bebe" && (
                                <Badge variant="outline" className="text-xs">Bebê</Badge>
                              )}
                              {member.traveler_role === "pet" && (
                                <Badge variant="outline" className="text-xs">Pet</Badge>
                              )}
                              {member.guardian_name && (
                                <span className="text-xs text-muted-foreground">
                                  Resp.: <strong className="text-foreground">{member.guardian_name}</strong>
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                              {pax.document && <span className="font-mono">{pax.document_type?.toUpperCase() || "DOC"}: {pax.document}</span>}
                              {member.ticket_number && <span className="font-mono">ETK: {member.ticket_number}</span>}
                              {pax.birth_date && <span>Nasc.: {formatIsoDatePtBr(pax.birth_date)}</span>}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={promotingPassengerId === pax.id}
                              onClick={() => handlePromotePassengerToCrm(pax.id)}
                              className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-medium gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {promotingPassengerId === pax.id ? (
                                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                              ) : (
                                <UserPlus className="size-3.5 text-primary" />
                              )}
                              <span>{(pax.documents_metadata as any)?.customer_id ? "CRM" : "Vincular"}</span>
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Editar ${pax.full_name}`}
                              onClick={() => openEditPassenger(pax)}
                              className="size-11 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Edit2 className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Excluir ${pax.full_name}`}
                              disabled={deletePassengerMut.isPending}
                              onClick={() => {
                                confirmActionToast(`Excluir o passageiro ${pax.full_name}?`, () => {
                                  deletePassengerMut.mutate(pax.id);
                                });
                              }}
                              className="size-11 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {aggregate.passengers.map((pax) => {
                const rawPax = pax as any;
                const paxRole = rawPax.traveler_role || (pax.is_lead_passenger ? "titular" : "acompanhante");
                const paxRoom = rawPax.room_number || rawPax.documents_metadata?.room_number;
                const paxFamily = rawPax.family_group || rawPax.documents_metadata?.family_group;
                const paxGuardian = rawPax.guardian_name || rawPax.documents_metadata?.guardian_name;
                const validity = checkDocumentValidity(pax.document_expiry, trip.travel_start_date);
                const docTypeLabel =
                  pax.document_type === "passport"
                    ? "Passaporte"
                    : pax.document_type === "rg"
                    ? "RG"
                    : pax.document_type === "cnh"
                    ? "CNH"
                    : pax.document_type === "cpf"
                    ? "CPF"
                    : "Documento";

                return (
                  <article
                    key={pax.id}
                    className="p-4 rounded-xl border border-border bg-card space-y-3 text-xs flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground text-sm leading-tight">
                              {pax.full_name}
                            </span>
                            {paxRole === "titular" && (
                              <Badge variant="outline" className="text-xs font-semibold text-primary border-primary/30">
                                Titular
                              </Badge>
                            )}
                            {paxRole === "crianca" && (
                              <Badge variant="outline" className="text-xs">Criança</Badge>
                            )}
                            {paxRole === "bebe" && (
                              <Badge variant="outline" className="text-xs">Bebê</Badge>
                            )}
                            {paxRole === "pet" && (
                              <Badge variant="outline" className="text-xs">Pet</Badge>
                            )}
                            {paxRoom && (
                              <Badge variant="secondary" className="text-xs">{paxRoom}</Badge>
                            )}
                            {paxFamily && (
                              <Badge variant="outline" className="text-xs">{paxFamily}</Badge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            {pax.nationality && <span>{pax.nationality}</span>}
                            {pax.nationality && pax.birth_date && <span aria-hidden="true">·</span>}
                            {pax.birth_date && <span className="tabular-nums">{formatIsoDatePtBr(pax.birth_date)}</span>}
                            {paxGuardian && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Resp.: <strong className="text-foreground">{paxGuardian}</strong></span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Editar ${pax.full_name}`}
                            onClick={() => openEditPassenger(pax)}
                            className="size-11 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Edit2 className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Excluir ${pax.full_name}`}
                            disabled={deletePassengerMut.isPending}
                            onClick={() => {
                              confirmActionToast(`Excluir o passageiro ${pax.full_name}?`, () => {
                                deletePassengerMut.mutate(pax.id);
                              });
                            }}
                            className="size-11 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>

                      {/* Documento e Validade (plano com divisória, sem card aninhado) */}
                      <div className="pt-3 border-t border-border/60 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            {docTypeLabel}: <strong className="font-mono text-foreground">{pax.document || "Não cadastrado"}</strong>
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {pax.document_expiry ? formatIsoDatePtBr(pax.document_expiry) : "Sem validade"}
                          </span>
                        </div>

                        {validity.status === "expired" && (
                          <Badge className="text-xs font-semibold bg-destructive/15 text-destructive border border-destructive/30 gap-1">
                            <AlertTriangle className="size-3" />
                            <span>{validity.label}</span>
                          </Badge>
                        )}
                        {validity.status === "warning" && (
                          <Badge className="text-xs font-semibold bg-warning/15 text-warning-strong border border-warning/30 gap-1">
                            <AlertTriangle className="size-3" />
                            <span>{validity.label}</span>
                          </Badge>
                        )}
                        {validity.status === "valid" && (
                          <Badge className="text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 gap-1">
                            <CheckCircle2 className="size-3" />
                            <span>{validity.label}</span>
                          </Badge>
                        )}
                      </div>

                      {(pax.seat_number ||
                        (pax as any).phone ||
                        (pax as any).email ||
                        (pax as any).documents_metadata?.ticket_number ||
                        ((pax as any).documents_metadata?.cpf && pax.document_type !== "cpf")) && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {pax.seat_number && (
                            <span>
                              Assento: <strong className="font-mono text-foreground">{pax.seat_number}</strong>
                            </span>
                          )}
                          {(pax as any).phone && (
                            <span>
                              Tel: <strong className="text-foreground">{(pax as any).phone}</strong>
                            </span>
                          )}
                          {(pax as any).email && (
                            <span>
                              E-mail: <strong className="text-foreground">{(pax as any).email}</strong>
                            </span>
                          )}
                          {(pax as any).documents_metadata?.ticket_number && (
                            <span>
                              ETK: <strong className="font-mono text-foreground">{(pax as any).documents_metadata.ticket_number}</strong>
                            </span>
                          )}
                          {(pax as any).documents_metadata?.cpf && pax.document_type !== "cpf" && (
                            <span>
                              CPF: <strong className="font-mono text-foreground">{(pax as any).documents_metadata.cpf}</strong>
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                      {(pax.documents_metadata as any)?.customer_id ? (
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-medium">
                          CRM vinculado
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">Sem CRM</span>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={promotingPassengerId === pax.id}
                        onClick={() => handlePromotePassengerToCrm(pax.id)}
                        className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-medium gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {promotingPassengerId === pax.id ? (
                          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <UserPlus className="size-3.5 text-primary" />
                        )}
                        <span>{(pax.documents_metadata as any)?.customer_id ? "Sincronizar" : "Vincular CRM"}</span>
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <TripOfficialDocumentsPanel
            aggregate={aggregate}
            onChanged={async () => {
              const refreshed = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
              if (refreshed) setAggregate(refreshed);
            }}
          />
          </section>
        </div>
      )}

      {/* ABA 2.5: SERVIÇOS & INGRESSOS CONTRATADOS */}
      {activeTab === "services" && (
        <TripServicesTab
          trip={trip}
          onOpenImportOcr={() => setIsImportVoucherOpen(true)}
        />
      )}

      {/* ABA 3: LOCALIZADORES PNR */}
      {activeTab === "locators" && (() => {
        const ITEM_TYPE_LABELS: Record<string, string> = {
          flight: "Aéreo",
          hotel: "Hotel",
          transfer: "Transfer",
          tour: "Passeio",
          package: "Operadora",
          insurance: "Seguro",
          car: "Locação",
        };
        const STATUS_ITEM_LABELS: Record<string, string> = {
          confirmed: "Confirmado",
          pending: "Pendente",
          cancelled: "Cancelado",
        };
        const realLocators = aggregate.confirmationItems.filter((item) => {
          const code = String(item.locator_code || "").trim().toUpperCase();
          return code !== "" && code !== "ABC123" && code !== "HTL-9988" && code !== "TRF-123" && code !== "LA3042" && code !== "SWBDQT";
        });
        return (
        <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
          <div className="px-5 py-4 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-foreground">
                Localizadores
              </h2>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAddLocatorOpen(true)}
              className="rounded-xl text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring self-start sm:self-auto"
            >
              <Plus className="size-4 text-primary" />
              <span>Novo Localizador</span>
            </Button>
          </div>

          {realLocators.length === 0 ? (
            <div className="py-12 px-5 text-center text-xs text-muted-foreground space-y-3">
              <Plane className="size-8 mx-auto text-muted-foreground/40" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">Nenhum localizador cadastrado</p>
                <p className="text-xs text-muted-foreground">
                  Importe o voucher da operadora via OCR ou adicione o localizador manualmente.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAddLocatorOpen(true)}
                className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cadastrar Primeiro Localizador
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {realLocators.map((item) => {
                const typeLabel = ITEM_TYPE_LABELS[String(item.item_type || "").toLowerCase()] || item.item_type;
                const statusLabel = STATUS_ITEM_LABELS[String(item.status || "").toLowerCase()] || item.status;
                return (
                <div key={item.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-muted/20 transition-colors">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{item.provider_name}</span>
                      <Badge variant="secondary" className="text-xs font-medium">
                        {typeLabel}
                      </Badge>
                      <Badge variant="outline" className="text-xs font-medium text-primary border-primary/25 bg-primary/10">
                        {statusLabel}
                      </Badge>
                    </div>
                    {item.notes && <p className="text-xs text-muted-foreground">{item.notes}</p>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(item.locator_code);
                        toast.success(`Localizador ${item.locator_code} copiado.`);
                      }}
                      className="h-11 min-h-11 px-4 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors flex items-center gap-2 font-mono font-bold text-sm text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>{item.locator_code}</span>
                      <Copy className="size-4 text-muted-foreground" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </section>
        );
      })()}

      {/* ABA 3.5: POLÍTICAS & MULTAS */}
      {activeTab === "policies" && (
        <TripPoliciesWorkspaceTab
          tariffRules={trip.tariff_rules}
          totalPackageCents={trip.total_cents || 0}
          departureDate={trip.travel_start_date}
          issuedAt={trip.created_at}
          hotelCostCents={
            Array.isArray(trip.hotels)
              ? trip.hotels.reduce((acc: number, h: any) => acc + (Number(h?.price_cents) || 0), 0)
              : 0
          }
          transferCostCents={
            Array.isArray(trip.transfers)
              ? trip.transfers.reduce((acc: number, t: any) => acc + (Number(t?.price_cents) || 0), 0)
              : 0
          }
        />
      )}

      {/* ABA 4: CONTRATO DIGITAL */}
      {activeTab === "contract" && (
        <div className="p-4 rounded-lg bg-card border border-border/80 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Contrato Digital
              </h2>
            </div>

            {contractPublicUrl && (
              <Button asChild variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 px-3">
                <a href={contractPublicUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-3.5" />
                  <span>Página de Assinatura</span>
                </a>
              </Button>
            )}
          </div>

          {aggregate.contract ? (
            <div className="space-y-3 text-xs">
              <div className="p-4 rounded-lg border border-border/60 bg-muted/20 flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-foreground">{aggregate.contract.contract_title}</h4>
                  <span className="text-xs text-muted-foreground/75 text-muted-foreground">
                    Contratante: {aggregate.contract.client_name} • CPF: {aggregate.contract.client_document}
                  </span>
                </div>
                <Badge
                  variant="outline"
                  className={`text-xs font-bold uppercase ${
                    aggregate.contract.status === "signed" || aggregate.contract.status === "completed"
                      ? "text-emerald-600 border-emerald-500/30 bg-emerald-500/10"
                      : "text-warning-strong border-warning/30 bg-warning/10"
                  }`}
                >
                  {aggregate.contract.status === "signed" || aggregate.contract.status === "completed"
                    ? "Assinado"
                    : "Pendente de Assinatura"}
                </Badge>
              </div>

              <div className="p-4 rounded-lg border border-border/60 bg-card space-y-2">
                <span className="font-bold text-foreground block">Cláusulas e Condições Gerais:</span>
                <p className="text-muted-foreground leading-relaxed text-xs text-muted-foreground/75">
                  {aggregate.contract.package_summary}
                </p>
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <Button asChild variant="outline" className="rounded-lg text-xs font-bold h-11 min-h-11 px-3">
                    <Link to="/workspace/turismo/contratos">Abrir Central de Contratos</Link>
                  </Button>
                  {(aggregate.contract as any).public_token && (
                    <Button asChild variant="ghost" className="rounded-lg text-xs font-bold h-11 min-h-11 px-3">
                      <Link
                        to="/contrato/$token"
                        params={{ token: String((aggregate.contract as any).public_token) }}
                      >
                        Ver Portal de Assinatura
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-muted-foreground space-y-2">
              <FileCheck2 className="size-8 mx-auto text-muted-foreground/50" />
              <p>Nenhum contrato digital emitido.</p>
              <Button asChild className="rounded-lg text-xs font-bold h-11 min-h-11 px-3">
                <Link
                  to="/workspace/contratos/novo"
                  search={{
                    source: "trip",
                    tripId: trip.id,
                    proposalId: trip.proposal_id || undefined,
                    niche: "tourism",
                  } as any}
                >
                  Emitir Novo Contrato
                </Link>
              </Button>
            </div>
          )}

          <TripOfficialDocumentsPanel
            aggregate={aggregate}
            onChanged={async () => {
              const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
              if (updated) setAggregate(updated);
            }}
          />
        </div>
      )}

      {/* ABA 5: CENTRAL DE VOUCHERS */}
      {activeTab === "vouchers" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
            <div className="flex items-center gap-2 min-w-0">
              <Ticket className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">Vouchers</h2>
              <Badge variant="secondary" className="text-xs font-mono tabular-nums">
                {aggregate.vouchers.length}
              </Badge>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {aggregate.vouchers.length > 0 && (
                <Button
                  type="button"
                      variant="outline"
                  onClick={async () => {
                    try {
                      await releaseTripVouchersToTraveler({ data: { tripId: trip.id } });
                      const refreshed = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
                      if (refreshed) setAggregate(refreshed);
                      toast.success("Vouchers liberados no App do Cliente.");
                    } catch (err: any) {
                      toast.error(err?.message || "Erro ao liberar vouchers.");
                    }
                  }}
                  className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CheckCircle2 className="size-4" />
                  <span>Liberar no App</span>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                disabled={isExportingPdf}
                onClick={handleExportPdf}
                className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isExportingPdf ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Download className="size-4" />}
                <span>Baixar PDF</span>
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Mais ações do voucher"
                    className="rounded-lg size-11 min-h-11 min-w-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    onClick={() => {
                      setImportVoucherMode("main");
                      setIsImportVoucherOpen(true);
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <FileText className="size-4 text-muted-foreground" />
                    <span>Importar Voucher (OCR)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setImportVoucherMode("extra_tour");
                      setIsImportVoucherOpen(true);
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <Compass className="size-4 text-muted-foreground" />
                    <span>Importar Passeio (OCR)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setImportVoucherMode("replace_reaccommodation");
                      setIsImportVoucherOpen(true);
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <RefreshCw className="size-4 text-muted-foreground" />
                    <span>Substituir / Reacomodar (OCR)</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => {
                      setExtraTourForm({
                        title: "",
                        date: trip.travel_start_date || "",
                        startTime: "",
                        pickupTime: "",
                        duration: "",
                        meetingPoint: "",
                        address: "",
                        supplier: "",
                        contactName: "",
                        contactPhone: "",
                        confirmationCode: "",
                        fullItinerary: "",
                        inclusionsText: "",
                        recommendationsText: "",
                        assignedRoomNumbers: [],
                        assignedPassengerNames: [],
                      });
                      setIsExtraTourSheetOpen(true);
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <Plus className="size-4 text-muted-foreground" />
                    <span>Criar Voucher Extra</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handlePrint} className="gap-2 cursor-pointer">
                    <Printer className="size-4 text-muted-foreground" />
                    <span>Imprimir</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {activeVoucher?.id && (
                <Button
                  asChild
                  className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Link
                    to="/workspace/turismo/vouchers/$id"
                    params={{ id: String(activeVoucher.id) }}
                  >
                    <FileText className="size-4" />
                    <span>Editar no Studio</span>
                  </Link>
                </Button>
              )}
            </div>
          </div>

          {aggregate.vouchers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-muted/25 border border-border/60">
              <span className="text-xs font-bold text-muted-foreground mr-1">
                Vouchers da Viagem ({aggregate.vouchers.length}):
              </span>
              {aggregate.vouchers.map((v: any, vIdx: number) => {
                const isSelected = activeVoucher?.id === v.id;
                const isExtraTour = v.voucher_type === "tour" || v.voucher_type === "activity";
                return (
                  <button
                    key={v.id || vIdx}
                    type="button"
                    onClick={() => setSelectedVoucherId(v.id)}
                    className={`px-3 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold border cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isSelected
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {isExtraTour
                      ? `Passeio: ${v.destination || v.voucher_code || "Extra"}`
                      : `Principal (${v.voucher_code || vIdx + 1})`}
                  </button>
                );
              })}
              {activeVoucher?.id && (
                <Button
                  type="button"
                  variant={
                    (activeVoucher as any).is_released_to_client ||
                    (Array.isArray((trip as any).portal_content?.released_voucher_ids) &&
                      (trip as any).portal_content.released_voucher_ids.includes(String(activeVoucher.id)))
                      ? "secondary"
                      : "outline"
                  }
                  size="sm"
                  onClick={async () => {
                    const currentReleased = Boolean(
                      (activeVoucher as any).is_released_to_client ||
                        (Array.isArray((trip as any).portal_content?.released_voucher_ids) &&
                          (trip as any).portal_content.released_voucher_ids.includes(String(activeVoucher.id))),
                    );
                    try {
                      await toggleVoucherClientReleaseFn({
                        data: {
                          voucherId: activeVoucher.id,
                          sourceTable: (activeVoucher as any).source_table === "travel_vouchers" ? "travel_vouchers" : "tourism_vouchers",
                          tripId: trip.id,
                          released: !currentReleased,
                          storeId: trip.store_id,
                        },
                      });
                      const refreshed = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
                      if (refreshed) setAggregate(refreshed);
                      toast.success(!currentReleased ? "Voucher liberado no App do Cliente." : "Voucher ocultado do App do Cliente.");
                    } catch (err: any) {
                      toast.error(err?.message || "Erro ao alterar liberação.");
                    }
                  }}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer"
                >
                  <span>
                    {(activeVoucher as any).is_released_to_client ||
                    (Array.isArray((trip as any).portal_content?.released_voucher_ids) &&
                      (trip as any).portal_content.released_voucher_ids.includes(String(activeVoucher.id)))
                      ? "Liberado · Ocultar"
                      : "Bloqueado · Liberar"}
                  </span>
                </Button>
              )}
              {activeVoucher?.public_token && (
                <a
                  href={`/voucher/${activeVoucher.public_token}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto inline-flex items-center gap-1 px-3 h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold text-primary hover:underline"
                >
                  <ExternalLink className="size-3.5" /> Abrir Experiência Web
                </a>
              )}
              {activeVoucher?.id && aggregate.vouchers.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    confirmActionToast(
                      `Excluir o voucher ${activeVoucher.voucher_code || activeVoucher.destination || ""}?`,
                      async () => {
                        await deleteTripVoucherById({
                          data: { tripId: trip.id, voucherId: activeVoucher.id, storeId: trip.store_id },
                        });
                        setSelectedVoucherId(null);
                        const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
                        if (updated) setAggregate(updated);
                        toast.success("Voucher removido da viagem.");
                      },
                    );
                  }}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs text-destructive hover:text-destructive cursor-pointer"
                >
                  <Trash2 className="size-3.5 mr-1" /> Excluir
                </Button>
              )}
            </div>
          )}

          {/* Cartão de Embarque A4 Renderizado na largura canônica do formato */}
          <div id="voucher-printable-area" className="w-full overflow-auto flex justify-center">
            <CanvasArtboard
              format={
                activeVoucher?.template === "story" || (activeVoucher?.template as string) === "story-916"
                  ? "story-916"
                  : (activeVoucher as any)?.studio_config?.canvas_format || "a4-portrait"
              }
              className="rounded-2xl overflow-hidden border border-border/80 bg-card"
            >
              <VoucherCanvasRenderer
                trip={trip}
                voucher={activeVoucher}
                store={{
                  name: store?.name,
                  logo_url: store?.logo_url || null,
                  whatsapp_phone: store?.whatsapp_phone || null,
                }}
              />
            </CanvasArtboard>
          </div>

          <SourceGiftsPanel
            sourceType="tourism_trip"
            sourceId={trip.id}
            sourceReference={trip.trip_number || trip.title}
            customerName={trip.client_name || null}
            customerPhone={trip.client_whatsapp || null}
            customerEmail={trip.client_email || null}
          />
        </div>
      )}

      {/* ABA 6: GESTÃO FINANCEIRA, BOLETOS & COMISSÕES (PADRÃO BIGTECH) */}
      {activeTab === "financial" && (
        <div className="space-y-6">
          {/* 1. KPIs FINANCEIROS & MARGEM DA AGÊNCIA */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
              <span className="text-xs text-muted-foreground/75 font-semibold text-muted-foreground block">Venda Bruta (Cliente)</span>
              <span className="text-base sm:text-lg font-bold text-foreground">
                {formatMoney(financialGrossCents)}
              </span>
              <span className="text-xs text-muted-foreground block">Valor final contratado</span>
            </div>

            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-1">
              <span className="text-xs text-muted-foreground/75 font-semibold text-muted-foreground block">Custo Operadora B2B</span>
              <span className="text-base sm:text-lg font-bold text-muted-foreground">
                {formatMoney(financialOperatorNetCents)}
              </span>
              <span className="text-xs text-muted-foreground block">{financialOperatorName || "Operadora"} líquida</span>
            </div>

            <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1">
              <span className="text-xs text-muted-foreground/75 font-semibold text-emerald-800 dark:text-emerald-300 block">Comissão Agência</span>
              <span className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {formatMoney(
                  financialFareMode === "net"
                    ? Math.max(0, financialGrossCents - financialTaxesCents - financialOperatorNetCents)
                    : Math.round((Math.max(0, financialGrossCents - financialTaxesCents) * financialAgencyPct) / 100),
                )}
              </span>
              <span className="text-xs text-emerald-700/80 dark:text-emerald-400/80 block">
                Base: {formatMoney(Math.max(0, financialGrossCents - financialTaxesCents))} ({financialFareMode === "net" ? "Net+Markup" : `${financialAgencyPct}%`})
              </span>
            </div>

            <div className="p-4 rounded-lg bg-primary/10 border border-primary/20 space-y-1">
              <span className="text-xs text-muted-foreground/75 font-semibold text-primary block">Comissão do Consultor</span>
              <span className="text-base sm:text-lg font-bold text-primary">
                {formatMoney(
                  Math.round(
                    (financialFareMode === "net"
                      ? Math.max(0, financialGrossCents - financialTaxesCents - financialOperatorNetCents)
                      : Math.round((Math.max(0, financialGrossCents - financialTaxesCents) * financialAgencyPct) / 100)) *
                      (financialAgentPercent / 100),
                  ),
                )}
              </span>
              <span className="text-xs text-primary/80 block">{financialAgentPercent}% da comissão agência</span>
            </div>
          </div>

          {/* 2. CONFIGURAÇÃO DE VALORES E OPERADORA */}
          <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Composição da Venda
              </h3>
              {canEditTripFinancials && salesAgents.length === 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-11 min-h-11 text-xs"
                  onClick={() => {
                    listStoreSalesAgentsFn()
                      .then((res) => setSalesAgents(res?.agents || []))
                      .catch(() => {});
                  }}
                >
                  Carregar Equipe
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Vendedor / Consultor Responsável</Label>
                <select
                  disabled={!canEditTripFinancials}
                  value={financialSellerProfileId}
                  onFocus={() => {
                    if (salesAgents.length === 0) {
                      listStoreSalesAgentsFn()
                        .then((res) => setSalesAgents(res?.agents || []))
                        .catch(() => {});
                    }
                  }}
                  onChange={(e) => setFinancialSellerProfileId(e.target.value)}
                  className="w-full h-11 rounded-lg border border-input bg-background px-3 text-xs text-foreground disabled:opacity-75"
                >
                  <option value="">Selecionar consultor...</option>
                  {salesAgents.map((ag) => (
                    <option key={ag.profileId} value={ag.profileId}>
                      {ag.name} ({ag.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Canal / Origem do Lead</Label>
                <select
                  disabled={!canEditTripFinancials}
                  value={financialLeadOrigin}
                  onChange={(e) => setFinancialLeadOrigin(e.target.value)}
                  className="w-full h-11 rounded-lg border border-input bg-background px-3 text-xs text-foreground disabled:opacity-75"
                >
                  <option value="whatsapp">WhatsApp / Atendimento Direto</option>
                  <option value="meta_ads">Meta Ads (Instagram / Facebook)</option>
                  <option value="google_ads">Google Ads / Pesquisa</option>
                  <option value="balcao_presencial">Balcão / Loja Física</option>
                  <option value="indicacao">Indicação / Recorrência</option>
                  <option value="vitrine_online">Vitrine Online / Site</option>
                  <option value="corporativo">Corporativo / B2B</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Regime Tarifário</Label>
                <select
                  disabled={!canEditTripFinancials}
                  value={financialFareMode}
                  onChange={(e) => setFinancialFareMode(e.target.value as any)}
                  className="w-full h-11 rounded-lg border border-input bg-background px-3 text-xs text-foreground disabled:opacity-75"
                >
                  <option value="gross">Gross (Comissão % sobre Base)</option>
                  <option value="net">Net + Markup</option>
                  <option value="gross_plus_over">Gross + Over / RAV</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Valor Total Bruto (R$)</Label>
                <CurrencyField
                  disabled={!canEditTripFinancials}
                  value={financialGrossCents}
                  onChange={(cents) => {
                    if (!canEditTripFinancials) return;
                    setFinancialGrossCents(cents ?? 0);
                  }}
                  className="h-11 text-xs rounded-lg disabled:opacity-75"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Taxas Embarque / ISS (R$)</Label>
                <CurrencyField
                  disabled={!canEditTripFinancials}
                  value={financialTaxesCents}
                  onChange={(cents) => {
                    if (!canEditTripFinancials) return;
                    setFinancialTaxesCents(cents ?? 0);
                  }}
                  className="h-11 text-xs rounded-lg disabled:opacity-75"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Custo Líquido Operador (R$)</Label>
                <CurrencyField
                  disabled={!canEditTripFinancials}
                  value={financialOperatorNetCents}
                  onChange={(cents) => {
                    if (!canEditTripFinancials) return;
                    setFinancialOperatorNetCents(cents ?? 0);
                  }}
                  className="h-11 text-xs rounded-lg disabled:opacity-75"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">% Comissão Agência</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  disabled={!canEditTripFinancials}
                  value={financialAgencyPct}
                  onChange={(e) => {
                    if (!canEditTripFinancials) return;
                    setFinancialAgencyPct(Number(e.target.value || 0));
                  }}
                  className="h-11 text-xs rounded-lg font-mono disabled:opacity-75"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">% Comissão Consultor</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  disabled={!canEditTripFinancials}
                  value={financialAgentPercent}
                  onChange={(e) => {
                    if (!canEditTripFinancials) return;
                    setFinancialAgentPercent(Number(e.target.value || 0));
                  }}
                  className="h-11 text-xs rounded-lg font-mono disabled:opacity-75"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Operadora / Consolidadora</Label>
                <Input
                  disabled={!canEditTripFinancials}
                  value={financialOperatorName}
                  onChange={(e) => {
                    if (!canEditTripFinancials) return;
                    setFinancialOperatorName(e.target.value);
                  }}
                  placeholder="Ex: CVC, Trend, Orinter, Visual"
                  className="h-11 text-xs rounded-lg disabled:opacity-75"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Base Comissionável (Bruto - Taxas)</Label>
                <div className="h-11 px-3 rounded-lg border border-border bg-muted/30 flex items-center text-xs font-mono font-bold text-foreground">
                  {formatMoney(Math.max(0, financialGrossCents - financialTaxesCents))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-border/60">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Tabela Operadora (R$)</Label>
                <CurrencyField
                  disabled={!canEditTripFinancials}
                  value={financialTablePriceCents}
                  onChange={(cents) => {
                    if (!canEditTripFinancials) return;
                    setFinancialTablePriceCents(cents ?? 0);
                  }}
                  className="h-11 text-xs rounded-lg disabled:opacity-75"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Taxa Serviço / RAV (R$)</Label>
                <CurrencyField
                  disabled={!canEditTripFinancials}
                  value={financialServiceFeeCents}
                  onChange={(cents) => {
                    if (!canEditTripFinancials) return;
                    setFinancialServiceFeeCents(cents ?? 0);
                  }}
                  className="h-11 text-xs rounded-lg disabled:opacity-75"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Desc. Operadora / Agência (R$)</Label>
                <CurrencyField
                  disabled={!canEditTripFinancials}
                  value={financialAgencyDiscountCents}
                  onChange={(cents) => {
                    if (!canEditTripFinancials) return;
                    setFinancialAgencyDiscountCents(cents ?? 0);
                  }}
                  className="h-11 text-xs rounded-lg disabled:opacity-75"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Desc. Consultor (R$)</Label>
                <CurrencyField
                  disabled={!canEditTripFinancials}
                  value={financialAgentDiscountCents}
                  onChange={(cents) => {
                    if (!canEditTripFinancials) return;
                    setFinancialAgentDiscountCents(cents ?? 0);
                  }}
                  className="h-11 text-xs rounded-lg disabled:opacity-75"
                />
              </div>
            </div>

            {ssotSheet && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg bg-muted/30 border border-border/60 text-xs">
                <div>
                  <span className="text-muted-foreground block">Receita Agência (SSOT)</span>
                  <strong className="font-mono text-foreground">{formatMoney(ssotSheet.agency_revenue_cents || 0)}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Over Líquido</span>
                  <strong className="font-mono text-foreground">{formatMoney(ssotSheet.over_net_final_cents || 0)}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Prêmio Consultor ({ssotSheet.agent_tier_name || "Base"})</span>
                  <strong className="font-mono text-primary">{formatMoney(ssotSheet.agent_commission_total_cents || 0)}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block">Status Liberação</span>
                  <strong className="uppercase text-foreground">{ssotSheet.agent_commission_status || "pending"}</strong>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/60">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Forma de Pagamento Contratada</Label>
                <Select value={financialPaymentMethod} onValueChange={setFinancialPaymentMethod}>
                  <SelectTrigger className="h-11 text-xs rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="financiamento_bancario">Financiamento Bancário / Carnê Parceiro</SelectItem>
                    <SelectItem value="cartao_operadora">Cartão de Crédito via Operadora</SelectItem>
                    <SelectItem value="credit_card">Cartão de Crédito Direto na Agência</SelectItem>
                    <SelectItem value="boleto_parcelado">Boleto Bancário Parcelado / Carnê</SelectItem>
                    <SelectItem value="pix">Pix / TED à Vista</SelectItem>
                    <SelectItem value="faturado_corporativo">Faturamento Corporativo a Prazo</SelectItem>
                    <SelectItem value="checkout_app_terrestre">Pagamento Online no App (Exclusivo Terrestre / Excursões)</SelectItem>
                    <SelectItem value="combinado_consultor">Personalizado / Combinado com Consultor</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Link da Financiadora Externa (Opcional)</Label>
                <div className="flex gap-2">
                  <Input
                    value={financialExternalUrl}
                    onChange={(e) => setFinancialExternalUrl(e.target.value)}
                    placeholder="https://financiadora.com.br/proposta/..."
                    className="h-9 text-xs rounded-lg flex-1 font-mono"
                  />
                  {financialExternalUrl && (
                    <Button asChild variant="outline" className="h-11 rounded-lg px-3 shrink-0">
                      <a href={financialExternalUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="size-3.5" />
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 3. GESTÃO DE BOLETOS 3-EM-1 (OCR POR IA, MANUAL E EXTERNO) */}
          <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/80 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Barcode className="size-4 text-primary shrink-0" />
                  <span>Boletos</span>
                  <Badge variant="secondary" className="text-xs font-mono tabular-nums">
                    {financialInstallments.length}
                  </Badge>
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Input Invisível para OCR de Boletos */}
                <input
                  type="file"
                  id="boleto-ocr-file"
                  multiple
                  accept="application/pdf,image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const selectedFiles = Array.from(e.target.files || []).slice(0, 12);
                    e.target.value = "";
                    if (selectedFiles.length === 0) return;
                    const oversized = selectedFiles.find((f) => f.size > 15 * 1024 * 1024);
                    if (oversized) {
                      toast.error(`O arquivo "${oversized.name}" excede o limite de 15 MB.`);
                      return;
                    }
                    setIsOcrBoletoLoading(true);
                    try {
                      const batchFiles = await Promise.all(
                        selectedFiles.map(
                          (file) =>
                            new Promise<{ fileBase64: string; fileMime: string; fileName: string }>((resolve, reject) => {
                              const reader = new FileReader();
                              reader.onload = () => {
                                const dataUrl = String(reader.result || "");
                                const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
                                const resolvedMime =
                                  file.type ||
                                  (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
                                resolve({
                                  fileBase64: base64,
                                  fileMime: resolvedMime,
                                  fileName: file.name,
                                });
                              };
                              reader.onerror = () =>
                                reject(reader.error || new Error(`Falha ao ler ${file.name}.`));
                              reader.readAsDataURL(file);
                            }),
                        ),
                      );
                      const res = await processBoletoOcr({
                        data: {
                          files: batchFiles,
                          ...(batchFiles.length === 1 ? batchFiles[0] : {}),
                        },
                      });
                      const installments = res.data.installments ?? [];
                      if (res.success && installments.length > 0) {
                        setFinancialInstallments((prev) => [
                          ...prev,
                          ...installments.map((inst) => ({
                            id: crypto.randomUUID(),
                            ...inst,
                          })),
                        ]);
                        toast.success(
                          `OCR concluído: ${installments.length} parcela(s) extraída(s) de ${selectedFiles.length} arquivo(s)!`,
                        );
                      } else {
                        toast.warning("Nenhuma parcela foi identificada no(s) arquivo(s).");
                      }
                    } catch (err: any) {
                      toast.error(formatUserFacingOcrError(err, "Erro ao processar boleto com IA."));
                    } finally {
                      setIsOcrBoletoLoading(false);
                    }
                  }}
                />

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isOcrBoletoLoading}
                  onClick={() => document.getElementById("boleto-ocr-file")?.click()} /* focus-visible:ring-2 */
                  className="rounded-lg text-xs font-bold gap-2 h-11 bg-primary/10 border-primary/20 text-primary hover:bg-primary/20 cursor-pointer"
                >
                  {isOcrBoletoLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Barcode className="size-3.5" />}
                  <span>{isOcrBoletoLoading ? "Lendo Carnê..." : " Importar Carnê (OCR IA)"}</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => { /* focus-visible:ring-2 */
                    setNewInstNumber(financialInstallments.length + 1);
                    setNewInstTotal(Math.max(10, financialInstallments.length + 1));
                    setNewInstAmountCents(
                      financialGrossCents > 0
                        ? Math.round(financialGrossCents / Math.max(1, financialInstallments.length + 1))
                        : 0
                    );
                    setIsAddInstallmentOpen(true);
                  }}
                  className="rounded-lg text-xs font-bold gap-2 h-11 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Adicionar Parcela</span>
                </Button>
              </div>
            </div>

            {/* TABELA DE PARCELAS DO CARNÊ */}
            {financialInstallments.length === 0 ? (
              <div className="py-8 text-center space-y-2 border border-dashed border-border/70 rounded-lg">
                <Barcode className="size-8 text-muted-foreground mx-auto" />
                <p className="text-xs font-bold text-foreground">Nenhum boleto registrado nesta viagem</p>
                <p className="text-xs text-muted-foreground/75 text-muted-foreground max-w-sm mx-auto">
                  Utilize o botão " Importar Carnê (OCR IA)" para ler um PDF bancário com todas as parcelas ou adicione manualmente.
                </p>
              </div>
            ) : (
              <div className="border border-border/70 rounded-lg overflow-hidden divide-y divide-border/60">
                {financialInstallments.map((inst, idx) => {
                  const isPaid = inst.status === "paid" || inst.status === "reconciled";
                  const isReceiptUploaded = inst.status === "receipt_uploaded";
                  return (
                    <div key={inst.id || idx} className="p-3 bg-card hover:bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label={isPaid ? "Marcar parcela como pendente" : "Marcar parcela como paga"}
                          onClick={() => {
                            setFinancialInstallments((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      status:
                                        item.status === "paid" || item.status === "reconciled" ? "pending" : "paid",
                                      paid_at:
                                        item.status === "paid" || item.status === "reconciled"
                                          ? null
                                          : new Date().toISOString(),
                                    }
                                  : item
                              )
                            );
                          }}
                          className={
                            isPaid
                              ? "bg-emerald-600 border-emerald-600 text-primary-foreground hover:bg-emerald-700"
                              : "border-border/80 hover:border-primary text-transparent"
                          }
                        >
                          <Check className="size-4" />
                        </Button>

                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-foreground">
                              Parcela {inst.installment_number} de {inst.total_installments || financialInstallments.length}
                            </span>
                            <Badge
                              variant={isPaid ? "default" : "secondary"}
                              className={`text-xs px-2 py-0 font-bold ${
                                isPaid
                                  ? "bg-emerald-600 text-primary-foreground"
                                  : isReceiptUploaded
                                    ? "bg-primary/15 text-primary border border-primary/30"
                                    : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {isPaid ? "PAGA" : isReceiptUploaded ? "COMPROVANTE ENVIADO" : "PENDENTE"}
                            </Badge>
                            {inst.bank_name && (
                              <span className="text-xs text-muted-foreground">({inst.bank_name})</span>
                            )}
                          </div>

                          <span className="text-xs text-muted-foreground/75 text-muted-foreground block mt-1">
                            Vencimento: <strong className="text-foreground">{inst.due_date || "Não informada"}</strong>
                          </span>

                          {inst.digitable_line && (
                            <span className="font-mono text-xs text-muted-foreground/80 truncate block max-w-xs sm:max-w-md">
                              {inst.digitable_line}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        <span className="text-xs font-bold text-foreground">
                          {formatMoney(inst.amount_cents)}
                        </span>

                        {inst.digitable_line && (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => { /* focus-visible:ring-2 */
                              navigator.clipboard.writeText(inst.digitable_line);
                              toast.success("Linha digitável copiada!");
                            }}
                            className="size-11 rounded-lg cursor-pointer flex items-center justify-center"
                            title="Copiar Linha Digitável"
                          >
                            <Copy className="size-3.5" />
                          </Button>
                        )}

                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => { /* focus-visible:ring-2 */
                            setFinancialInstallments((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          className="size-11 rounded-lg text-destructive/70 hover:text-destructive hover:bg-destructive/10 cursor-pointer flex items-center justify-center"
                          title="Remover Parcela"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* RATEIO POR PAGADOR / CASAL / CONTA PRÉ-CONFIGURADA */}
            <div className="p-4 rounded-xl bg-muted/20 border border-border space-y-3 mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-foreground">
                    Rateio por Pessoa / Casal e Conta Pré-Configurada ({financialPaymentSplits.length})
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Vincule cada pagador ao caixa, banco, Pix ou faturado operadora para conciliação automática no DRE e Contas a Pagar.
                  </p>
                </div>
                {canEditTripFinancials && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const defAcc = storeFinancialAccounts.find((a) => a.is_default) || storeFinancialAccounts[0];
                      setFinancialPaymentSplits((prev) => [
                        ...prev,
                        {
                          payer_name: trip.client_name || "Pagador",
                          pax_group_label: "",
                          financial_account_id: defAcc?.id || null,
                          payment_method: defAcc?.settlement_channel || "pix",
                          custody_holder: defAcc?.custody_holder || "agency",
                          amount_cents: 0,
                          installments_count: 1,
                          status: defAcc?.account_type === "operator_billed" ? "billed" : "paid",
                          receipt_reference: "",
                        },
                      ]);
                    }}
                    className="h-11 text-xs"
                  >
                    <Plus className="size-3.5 mr-1" /> Adicionar Pagador
                  </Button>
                )}
              </div>

              {financialPaymentSplits.length > 0 && (
                <div className="space-y-2">
                  {financialPaymentSplits.map((sp, spIdx) => (
                    <div key={sp.id || spIdx} className="p-3 rounded-lg bg-card border border-border grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                      <div>
                        <Label className="text-xs text-muted-foreground">Pagador</Label>
                        <Input
                          value={sp.payer_name || ""}
                          disabled={!canEditTripFinancials}
                          onChange={(e) => {
                            const next = [...financialPaymentSplits];
                            next[spIdx] = { ...next[spIdx], payer_name: e.target.value };
                            setFinancialPaymentSplits(next);
                          }}
                          className="h-9 text-xs"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Casal / Pax</Label>
                        <Input
                          value={sp.pax_group_label || ""}
                          disabled={!canEditTripFinancials}
                          onChange={(e) => {
                            const next = [...financialPaymentSplits];
                            next[spIdx] = { ...next[spIdx], pax_group_label: e.target.value };
                            setFinancialPaymentSplits(next);
                          }}
                          className="h-9 text-xs"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Conta / Caixa</Label>
                        <Select
                          value={sp.financial_account_id || ""}
                          disabled={!canEditTripFinancials}
                          onValueChange={(accId) => {
                            const acc = storeFinancialAccounts.find((a) => a.id === accId);
                            const next = [...financialPaymentSplits];
                            next[spIdx] = {
                              ...next[spIdx],
                              financial_account_id: accId,
                              custody_holder: acc?.custody_holder || next[spIdx].custody_holder,
                              payment_method:
                                acc?.account_type === "operator_billed"
                                  ? "faturado"
                                  : acc?.settlement_channel || next[spIdx].payment_method,
                              status: acc?.account_type === "operator_billed" ? "billed" : next[spIdx].status,
                            };
                            setFinancialPaymentSplits(next);
                          }}
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder="Selecione" />
                          </SelectTrigger>
                          <SelectContent>
                            {storeFinancialAccounts.map((acc) => (
                              <SelectItem key={acc.id} value={acc.id}>
                                {acc.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">CPF/CNPJ Pagador</Label>
                        <Input
                          disabled={!canEditTripFinancials}
                          value={sp.payer_document || ""}
                          onChange={(e) => {
                            const next = [...financialPaymentSplits];
                            next[spIdx] = { ...next[spIdx], payer_document: e.target.value };
                            setFinancialPaymentSplits(next);
                          }}
                          placeholder="000.000.000-00"
                          className="h-11 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Vencimento</Label>
                        <Input
                          type="date"
                          disabled={!canEditTripFinancials}
                          value={sp.due_date || ""}
                          onChange={(e) => {
                            const next = [...financialPaymentSplits];
                            next[spIdx] = { ...next[spIdx], due_date: e.target.value };
                            setFinancialPaymentSplits(next);
                          }}
                          className="h-11 text-xs"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Valor (R$)</Label>
                        <CurrencyField
                          compact
                          disabled={!canEditTripFinancials}
                          value={sp.amount_cents ?? 0}
                          onChange={(cents) => {
                            const next = [...financialPaymentSplits];
                            next[spIdx] = { ...next[spIdx], amount_cents: cents ?? 0 };
                            setFinancialPaymentSplits(next);
                          }}
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Select
                          value={sp.status || "paid"}
                          disabled={!canEditTripFinancials}
                          onValueChange={(st) => {
                            const next = [...financialPaymentSplits];
                            next[spIdx] = { ...next[spIdx], status: st };
                            setFinancialPaymentSplits(next);
                          }}
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="paid">Pago</SelectItem>
                            <SelectItem value="pending">Pendente</SelectItem>
                            <SelectItem value="billed">Faturado</SelectItem>
                          </SelectContent>
                        </Select>
                        {canEditTripFinancials && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setFinancialPaymentSplits((prev) => prev.filter((_, i) => i !== spIdx))}
                            className="h-11 px-2 text-destructive shrink-0"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {(() => {
                const tripSettlement = computeOperatorSettlement({
                  grossSaleCents: financialGrossCents,
                  agencyRevenueCents: Math.max(0, financialGrossCents - financialOperatorNetCents),
                  splits: financialPaymentSplits,
                });
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border text-xs">
                    <div>
                      <span className="text-muted-foreground block">Recebido Agência</span>
                      <span className="font-mono font-bold">{formatMoney(tripSettlement.collectedByAgencyTotalCents)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Direto Operadora</span>
                      <span className="font-mono font-bold">{formatMoney(tripSettlement.collectedByOperatorCents)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Faturado</span>
                      <span className="font-mono font-bold">{formatMoney(tripSettlement.billedToAgencyCents)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">
                        {tripSettlement.operatorPayableCents > 0 ? "Devido à Operadora" : "A Receber da Operadora"}
                      </span>
                      <span className={`font-mono font-bold ${tripSettlement.operatorPayableCents > 0 ? "text-destructive" : "text-emerald-600"}`}>
                        {formatMoney(
                          tripSettlement.operatorPayableCents > 0
                            ? tripSettlement.operatorPayableCents
                            : tripSettlement.operatorReceivableCents,
                        )}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* BOTÃO SALVAR ALTERAÇÕES FINANCEIRAS (EXCLUSIVO GESTOR / FINANCEIRO) */}
            {canEditTripFinancials ? (
              <div className="flex justify-end pt-3">
                <Button
                  type="button"
                  disabled={isSavingFinancial}
                  onClick={async () => { /* focus-visible:ring-2 */
                  setIsSavingFinancial(true);
                  try {
                    await saveTripFinancialDetails({
                      data: {
                        tripId: trip.id,
                        grossPriceCents: financialGrossCents,
                        operatorTablePriceCents: financialTablePriceCents || undefined,
                        taxesAndFeesCents: financialTaxesCents,
                        operatorNetCents: financialOperatorNetCents,
                        agencyServiceFeeCents: financialServiceFeeCents,
                        supplierFundedDiscountCents: financialSupplierDiscountCents,
                        agencyFundedDiscountCents: financialAgencyDiscountCents,
                        agentFundedDiscountCents: financialAgentDiscountCents,
                        agencyCommissionPct: financialAgencyPct,
                        farePricingMode: financialFareMode,
                        sellerProfileId: financialSellerProfileId || null,
                        leadOriginChannel: financialLeadOrigin || null,
                        agencyCommissionCents:
                          financialFareMode === "net"
                            ? Math.max(0, financialGrossCents - financialTaxesCents - financialOperatorNetCents)
                            : Math.round((Math.max(0, financialGrossCents - financialTaxesCents) * financialAgencyPct) / 100),
                        agentCommissionCents: Math.round(
                          (financialFareMode === "net"
                            ? Math.max(0, financialGrossCents - financialTaxesCents - financialOperatorNetCents)
                            : Math.round((Math.max(0, financialGrossCents - financialTaxesCents) * financialAgencyPct) / 100)) *
                            (financialAgentPercent / 100),
                        ),
                        agentCommissionPercent: financialAgentPercent,
                        operatorName: financialOperatorName || undefined,
                        paymentMethod: financialPaymentMethod,
                        installmentsCount: financialInstallments.length || undefined,
                        externalFinanceUrl: financialExternalUrl || undefined,
                        paymentSplits: financialPaymentSplits,
                        installments: financialInstallments.map((it) => ({
                          ...it,
                          status:
                            it.status === "paid" || it.status === "reconciled"
                              ? ("paid" as const)
                              : it.status === "overdue"
                                ? ("overdue" as const)
                                : ("pending" as const),
                        })),
                      },
                    });
                    const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
                    if (updated) setAggregate(updated);
                    toast.success("Dados financeiros e boletos salvos com sucesso!");
                  } catch (err: any) {
                    toast.error(err?.message || "Erro ao salvar dados financeiros.");
                  } finally {
                    setIsSavingFinancial(false);
                  }
                }}
                className="rounded-lg text-xs font-bold gap-2 h-11 px-5 bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
              >
                {isSavingFinancial ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <CheckCircle2 className="size-4" />}
                  <span>{isSavingFinancial ? "Salvando..." : "Salvar Financeiro"}</span>
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground pt-2">
                Edição financeira e ajuste de comissão restritos à gerência/financeiro.
              </p>
            )}
          </div>

          {/* MODAL PARA ADICIONAR PARCELA MANUAL */}
          <Sheet open={isAddInstallmentOpen} onOpenChange={setIsAddInstallmentOpen}>
            <SheetContent side="right" className="w-full sm:max-w-md p-6 overflow-y-auto space-y-4">
              <SheetHeader>
                <SheetTitle className="text-sm font-bold text-foreground">Adicionar Parcela de Carnê</SheetTitle>
                <SheetDescription className="text-xs text-muted-foreground">
                  Cadastre uma parcela com linha digitável e vencimento para conciliação.
                </SheetDescription>
              </SheetHeader>

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Número da Parcela</Label>
                    <Input
                      type="number"
                      value={newInstNumber}
                      onChange={(e) => setNewInstNumber(parseInt(e.target.value || "1"))}
                      className="h-9 text-xs rounded-lg font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Total de Parcelas</Label>
                    <Input
                      type="number"
                      value={newInstTotal}
                      onChange={(e) => setNewInstTotal(parseInt(e.target.value || "10"))}
                      className="h-9 text-xs rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Vencimento</Label>
                    <Input
                      type="date"
                      value={newInstDueDate}
                      onChange={(e) => setNewInstDueDate(e.target.value)}
                      className="h-9 text-xs rounded-lg font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Valor da Parcela (R$)</Label>
                    <CurrencyField
                      compact
                      value={newInstAmountCents}
                      onChange={(cents) => setNewInstAmountCents(cents ?? 0)}
                      className="h-9 text-xs rounded-lg"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Banco Emissor</Label>
                  <Input
                    value={newInstBankName}
                    onChange={(e) => setNewInstBankName(e.target.value)}
                    placeholder="Ex: Banco emissor"
                    className="h-9 text-xs rounded-lg"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Linha Digitável (47-48 dígitos)</Label>
                  <Input
                    value={newInstDigitableLine}
                    onChange={(e) => setNewInstDigitableLine(e.target.value.replace(/\D/g, ""))}
                    placeholder="Cole os números da linha digitável"
                    className="h-9 text-xs rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="pt-4 flex justify-end gap-2 border-t border-border/60">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsAddInstallmentOpen(false)} /* focus-visible:ring-2 */
                  className="rounded-lg h-11 px-4 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => { /* focus-visible:ring-2 */
                    if (!newInstDueDate || newInstAmountCents <= 0) {
                      toast.error("Informe a data de vencimento e o valor da parcela.");
                      return;
                    }
                    setFinancialInstallments((prev) => [
                      ...prev,
                      {
                        id: crypto.randomUUID(),
                        installment_number: newInstNumber,
                        total_installments: newInstTotal,
                        due_date: newInstDueDate,
                        amount_cents: newInstAmountCents,
                        digitable_line: newInstDigitableLine,
                        bank_name: newInstBankName,
                        status: "pending",
                      },
                    ]);
                    setIsAddInstallmentOpen(false);
                    toast.success("Parcela adicionada!");
                  }}
                  className="rounded-lg h-11 min-h-11 text-xs font-bold"
                >
                  Adicionar
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      )}

      {/* ABA 8: PORTAL DO VIAJANTE (MÍDIAS, VÍDEOS, CAPA & DICAS PÓS-VENDA) */}
      {activeTab === "portal" && (
        <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/80 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Portal do Viajante
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {aggregate.vouchers.length > 0 && (
                <Button
                  type="button"
                      variant="outline"
                  onClick={async () => {
                    try {
                      await releaseTripVouchersToTraveler({ data: { tripId: trip.id } });
                      const refreshed = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
                      if (refreshed) setAggregate(refreshed);
                      toast.success("Vouchers liberados no App do Cliente.");
                    } catch (err: any) {
                      toast.error(err?.message || "Erro ao liberar vouchers.");
                    }
                  }}
                  className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <CheckCircle2 className="size-4" />
                  <span>Liberar no App</span>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Abrir Portal do Viajante"
                title="Abrir Portal do Viajante"
                onClick={async () => {
                  const path = await ensureMagicPortalPath().catch(() => travelerPortalPath);
                  window.open(path, "_blank", "noopener,noreferrer");
                }}
                className="size-11 min-h-11 min-w-11 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ExternalLink className="size-4" />
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Mais ações do portal"
                    className="size-11 min-h-11 min-w-11 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    onClick={async () => {
                      try {
                        const path = await ensureMagicPortalPath();
                        const fullUrl = `${window.location.origin}${path}`;
                        await navigator.clipboard.writeText(fullUrl);
                        toast.success("Link seguro do Portal copiado.");
                      } catch {
                        toast.error("Não foi possível gerar o link seguro.");
                      }
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <Copy className="size-4 text-muted-foreground" />
                    <span>Copiar Link do Cliente</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={async () => {
                      try {
                        const res = await rotateTripPortalTokenFn({ data: { tripId: trip.id } });
                        setPortalToken(res.publicToken);
                        const fullUrl = `${window.location.origin}${res.portalPath}`;
                        await navigator.clipboard.writeText(fullUrl).catch(() => {});
                        toast.success("Novo link seguro gerado e copiado.");
                      } catch (err: any) {
                        toast.error(err?.message || "Erro ao renovar link.");
                      }
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <RefreshCw className="size-4 text-muted-foreground" />
                    <span>Renovar Link</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                disabled={isSavingPortal}
                onClick={async () => {
                  setIsSavingPortal(true);
                  try {
                    await updateTripPortalCustomization({
                      data: {
                        tripId: trip.id,
                        coverImageUrl: portalCoverUrl || null,
                        welcomeNote: portalWelcomeNote || null,
                        portalMedia: portalMediaItems,
                        portalTips: portalTipsList,
                        visibility: portalVisibility,
                        requiredProcedures: portalProcedures,
                      },
                    });
                    const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
                    if (updated) setAggregate(updated);
                    toast.success("Portal do Viajante atualizado.");
                  } catch (err: any) {
                    toast.error(err?.message || "Erro ao salvar personalização do portal.");
                  } finally {
                    setIsSavingPortal(false);
                  }
                }}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isSavingPortal ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : null}
                <span>Salvar Portal</span>
              </Button>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-border/50">
            <div>
              <Label className="text-sm font-semibold text-foreground block">
                Módulos Visíveis
              </Label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {([
                { key: "hide_vouchers", label: "Aba Voucher Rápido" },
                { key: "hide_visas", label: "Vistos & Requisitos (OCR)" },
                { key: "hide_financial", label: "Financeiro, Valores & Recibos" },
                { key: "hide_pre_boarding", label: "Pré-Embarque & Reuniões" },
                { key: "hide_itinerary", label: "Roteiro & Mapa Curado" },
                { key: "hide_support", label: "Suporte, Tickets & Chat 24h" },
                { key: "hide_group_album", label: "Memórias & Álbum do Grupo" },
                { key: "hide_memories_feed", label: "Feed Privado de Memórias" },
                { key: "hide_contracts", label: "Contratos & Assinaturas" },
                { key: "hide_reaccommodation", label: "Simulação de Remarcação" },
                { key: "hide_cancel_request", label: "Simular / Solicitar Cancelamento" },
              ] as const).map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 px-3 py-3 rounded-lg border border-border/70 bg-muted/20"
                >
                  <span className="text-xs font-semibold text-foreground">{item.label}</span>
                  <Switch
                    checked={!portalVisibility[item.key]}
                    onCheckedChange={(visible) =>
                      setPortalVisibility((prev) => ({ ...prev, [item.key]: !visible }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          {/* ── SINCRONIZAÇÃO E2E: VISTOS, REQUISITOS REGULATÓRIOS, EMBARQUES & OCR ── */}
          <div className="p-4 rounded-xl border border-border/80 bg-muted/15 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <ShieldCheck className="size-4 text-primary shrink-0" />
                  <span>Vistos e Requisitos</span>
                </h4>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={isSyncingRegulatory}
                onClick={async () => {
                  setIsSyncingRegulatory(true);
                  try {
                    const res = await syncTripRegulatoryAndVisasFn({ data: { tripId: trip.id } });
                    setPortalProcedures(res.procedures || []);
                    const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
                    if (updated) setAggregate(updated);
                    toast.success(`Sincronizado! ${res.detectedCount} requisito(s) avaliado(s) e vinculados a Vistos/Embarques.`);
                  } catch (err: any) {
                    toast.error(err?.message || "Erro ao sincronizar requisitos.");
                  } finally {
                    setIsSyncingRegulatory(false);
                  }
                }}
                className="h-11 px-4 rounded-lg text-xs font-bold gap-2 shrink-0 cursor-pointer"
              >
                {isSyncingRegulatory ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                <span>Detectar Requisitos & Sincronizar</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-3 rounded-lg border border-border/70 bg-background flex items-center justify-between gap-2">
                <div>
                  <span className="text-muted-foreground block">Estágio em Embarques</span>
                  <span className="font-bold text-foreground">
                    {aggregate?.boardingCard?.stage || "Não vinculado"}
                  </span>
                </div>
                <Button asChild variant="ghost" size="sm" className="h-11 min-h-11 px-3 text-xs">
                  <Link to="/workspace/turismo/embarques">Abrir</Link>
                </Button>
              </div>
              <div className="p-3 rounded-lg border border-border/70 bg-background flex items-center justify-between gap-2">
                <div>
                  <span className="text-muted-foreground block">Vistos Vinculados</span>
                  <span className="font-bold text-foreground">
                    {Array.isArray(aggregate?.visas) ? `${aggregate.visas.length} processo(s)` : "0 processo(s)"}
                  </span>
                </div>
                <Button asChild variant="ghost" size="sm" className="h-11 min-h-11 px-3 text-xs">
                  <Link to="/workspace/turismo/vistos">Abrir</Link>
                </Button>
              </div>
              <div className="p-3 rounded-lg border border-border/70 bg-background flex items-center justify-between gap-2">
                <div>
                  <span className="text-muted-foreground block">Tickets / Chamados</span>
                  <span className="font-bold text-foreground">
                    {Array.isArray(aggregate?.tickets) ? `${aggregate.tickets.length} registro(s)` : "0 registro(s)"}
                  </span>
                </div>
                <Badge variant="outline" className="text-2xs">Sync Ativo</Badge>
              </div>
            </div>

            {portalProcedures.length > 0 && (
              <div className="space-y-2">
                {portalProcedures.map((proc, pIdx) => (
                  <div
                    key={proc.id || pIdx}
                    className="p-3 rounded-lg border border-border/70 bg-background space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Switch
                          checked={proc.enabled !== false}
                          onCheckedChange={(checked) =>
                            setPortalProcedures((prev) =>
                              prev.map((item, idx) => (idx === pIdx ? { ...item, enabled: checked } : item)),
                            )
                          }
                        />
                        <span className="font-bold text-foreground truncate">{proc.title}</span>
                        {proc.category && <Badge variant="secondary" className="text-2xs">{proc.category}</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          value={proc.status || "pendente"}
                          onValueChange={async (val) => {
                            setPortalProcedures((prev) =>
                              prev.map((item, idx) => (idx === pIdx ? { ...item, status: val } : item)),
                            );
                            if (proc.source_visa_id && (val === "visto_emitido" || val === "concluido" || val === "em_analise")) {
                              const mappedVisaStatus = val === "visto_emitido" || val === "concluido" ? "aprovado" : "em_analise_consular";
                              await updateTravelVisaStatus({ data: { id: proc.source_visa_id, status: mappedVisaStatus } }).catch(() => {});
                            }
                          }}
                        >
                          <SelectTrigger className="h-11 w-44 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pendente">Pendente</SelectItem>
                            <SelectItem value="em_analise">Em Análise</SelectItem>
                            <SelectItem value="visto_emitido">Visto Emitido</SelectItem>
                            <SelectItem value="concluido">Concluído</SelectItem>
                          </SelectContent>
                        </Select>

                        <label className="h-11 min-h-11 px-3 rounded-lg border border-border bg-muted/40 hover:bg-muted inline-flex items-center gap-2 text-xs font-semibold cursor-pointer focus-within:ring-2 focus-within:ring-primary">
                          {scanningProcId === proc.id ? (
                            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                          ) : (
                            <ScanLine className="size-3.5 text-primary" />
                          )}
                          <span>OCR Doc</span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            className="sr-only"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              setScanningProcId(proc.id);
                              try {
                                const base64 = await new Promise<string>((resolve, reject) => {
                                  const reader = new FileReader();
                                  reader.onload = () => {
                                    const raw = String(reader.result || "");
                                    resolve(raw.includes(",") ? raw.split(",")[1] || "" : raw);
                                  };
                                  reader.onerror = () => reject(new Error("Falha ao ler arquivo."));
                                  reader.readAsDataURL(file);
                                });
                                const ocr = await extractIdentityDocumentOcr({
                                  data: { base64, mimeType: file.type || "image/jpeg", fileName: file.name },
                                });
                                setPortalProcedures((prev) =>
                                  prev.map((item, idx) =>
                                    idx === pIdx
                                      ? { ...item, ocr_data: ocr, status: "concluido" }
                                      : item,
                                  ),
                                );
                                toast.success("Documento lido via OCR e vinculado ao requisito!");
                              } catch (err: any) {
                                toast.error(err?.message || "Erro no OCR do documento.");
                              } finally {
                                setScanningProcId(null);
                              }
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {proc.instructions && (
                      <p className="text-muted-foreground leading-relaxed">{proc.instructions}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <FileAttachmentUpload
                        value={proc.proof_url || ""}
                        onChange={(url) =>
                          setPortalProcedures((prev) =>
                            prev.map((item, idx) => (idx === pIdx ? { ...item, proof_url: url } : item)),
                          )
                        }
                        bucket="identity-vault"
                        label="Anexar Comprovante / Visto"
                      />
                      {proc.ocr_data && (
                        <Badge variant="outline" className="text-2xs font-mono">
                          OCR: {proc.ocr_data.full_name || proc.ocr_data.document_number || "Extraído"}
                        </Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 max-w-xl">
            <Label className="text-xs font-bold text-foreground">Foto de Capa da Viagem</Label>
            <ImageUpload
              value={portalCoverUrl}
              onChange={(url) => setPortalCoverUrl(url)}
              onRemove={() => setPortalCoverUrl("")}
              variant="banner"
              aspectPreset="cover"
              allowAspectSwitch={false}
              bucket="cms-media"
              helperText="Capa panorâmica (3:1) exibida em Minhas Viagens e no topo do Guia do Passageiro"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold text-foreground">Mensagem de Boas-vindas & Orientações Gerais</Label>
            <Textarea
              value={portalWelcomeNote}
              onChange={(e) => setPortalWelcomeNote(e.target.value)}
              placeholder="Escreva boas-vindas, regras de bagagem, recomendações de clima ou informações de embarque..."
              className="min-h-24 text-xs rounded-lg"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-border/50">
            <MediaGalleryField
              label="Galeria de Fotos & Vídeos do Destino"
              items={portalMediaItems}
              onChange={setPortalMediaItems}
              bucket="cms-media"
              allowVideos={true}
              defaultAspectPreset="16:9"
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-border/50">
            <Label className="text-xs font-bold text-foreground block">
              Dicas Práticas & Recomendações ({portalTipsList.length})
            </Label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input
                value={newTipCategory}
                onChange={(e) => setNewTipCategory(e.target.value)}
                placeholder="Categoria (Ex: Clima)"
                className="h-11 text-xs rounded-lg"
              />
              <Input
                value={newTipTitle}
                onChange={(e) => setNewTipTitle(e.target.value)}
                placeholder="Título da dica"
                className="h-11 text-xs rounded-lg sm:col-span-2"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={newTipDescription}
                onChange={(e) => setNewTipDescription(e.target.value)}
                placeholder="Descrição completa da recomendação para o passageiro..."
                className="h-11 text-xs rounded-lg flex-1"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (!newTipTitle.trim() || !newTipDescription.trim()) {
                    toast.info("Informe título e descrição da dica.");
                    return;
                  }
                  setPortalTipsList((prev) => [
                    ...prev,
                    {
                      id: `tip_${Date.now()}`,
                      category: newTipCategory.trim() || "Dica",
                      title: newTipTitle.trim(),
                      description: newTipDescription.trim(),
                    },
                  ]);
                  setNewTipTitle("");
                  setNewTipDescription("");
                }}
                className="h-11 px-4 rounded-lg text-xs font-bold gap-1 shrink-0"
              >
                <Plus className="size-3.5" />
                <span>Adicionar Dica</span>
              </Button>
            </div>

            {portalTipsList.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {portalTipsList.map((tip, tIdx) => (
                  <div key={tip.id || tIdx} className="p-3 rounded-lg border border-border bg-muted/20 flex items-start justify-between gap-2 text-xs">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-2xs">{tip.category}</Badge>
                        <span className="font-bold text-foreground truncate">{tip.title}</span>
                      </div>
                      <p className="text-muted-foreground break-words">{tip.description}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Remover dica"
                      onClick={() => setPortalTipsList((prev) => prev.filter((_, i) => i !== tIdx))}
                      className="h-11 w-11 p-0 text-destructive shrink-0"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <AgencyPostIssuanceCurationPanel
            tripId={trip.id}
            initialPortalContent={initialPortalContent}
            onSaved={async () => {
              const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
              if (updated) setAggregate(updated);
            }}
          />
        </div>
      )}

      {/* ── MODAL / SHEET: CADASTRAR / EDITAR PASSAGEIRO ── */}
      <Sheet open={isPassengerSheetOpen} onOpenChange={setIsPassengerSheetOpen}>
        <SheetContent
          side="right"
          size="wide"
          className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl p-6 overflow-y-auto"
        >
          <SheetHeader className="pb-4 border-b border-border/60">
            <SheetTitle className="text-sm font-bold text-foreground">
              {passengerForm.id ? "Editar Passageiro" : "Novo Passageiro"}
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Dados oficiais e controle de validade de passaporte/documento para embarque.
            </SheetDescription>
          </SheetHeader>

          <div className="py-4 space-y-4 text-xs">
            <div className="p-3 rounded-lg border border-primary/25 bg-primary/5 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <p className="font-bold text-foreground">Preenchimento Rápido por Documento (OCR)</p>
                <p className="text-muted-foreground">Envie foto ou PDF de RG, CNH ou Passaporte.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={isScanningIdentityOcr}
                onClick={() => document.getElementById("trip-pax-ocr-input")?.click()}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer bg-card"
              >
                {isScanningIdentityOcr ? <Loader2 className="size-4 animate-spin" /> : <ScanLine className="size-4 text-primary" />}
                <span>{isScanningIdentityOcr ? "Extraindo..." : "Escanear Documento"}</span>
              </Button>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Nome Completo (como no Documento) *</Label>
              <Input
                value={passengerForm.fullName}
                onChange={(e) => setPassengerForm((p) => ({ ...p, fullName: e.target.value }))}
                placeholder="Ex: Carlos Eduardo Silva"
                className="h-9 text-xs rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Tipo de Documento</Label>
                <Select
                  value={passengerForm.documentType}
                  onValueChange={(val) => setPassengerForm((p) => ({ ...p, documentType: val }))}
                >
                  <SelectTrigger className="h-9 text-xs rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="passport">Passaporte</SelectItem>
                    <SelectItem value="rg">RG</SelectItem>
                    <SelectItem value="cnh">CNH</SelectItem>
                    <SelectItem value="cpf">CPF</SelectItem>
                    <SelectItem value="other">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Número do Documento</Label>
                <Input
                  value={passengerForm.document}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, document: e.target.value.toUpperCase() }))}
                  placeholder="Ex: FL938472 ou 12.345.678-9"
                  className="h-9 text-xs rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Validade do Documento *</Label>
                <Input
                  type="date"
                  value={passengerForm.documentExpiry}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, documentExpiry: e.target.value }))}
                  className="h-9 text-xs rounded-lg font-mono"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Nacionalidade</Label>
                <Input
                  value={passengerForm.nationality}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, nationality: e.target.value }))}
                  placeholder="Ex: Brasileira"
                  className="h-9 text-xs rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Data de Nascimento</Label>
                <Input
                  type="date"
                  value={passengerForm.birthDate}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, birthDate: e.target.value }))}
                  className="h-9 text-xs rounded-lg font-mono"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Assento</Label>
                <Input
                  value={passengerForm.seatNumber}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, seatNumber: e.target.value.toUpperCase() }))}
                  placeholder="Ex: 14A"
                  className="h-9 text-xs rounded-lg font-mono uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">WhatsApp / Telefone</Label>
                <Input
                  value={passengerForm.phone}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="(00) 00000-0000"
                  className="h-9 text-xs rounded-lg font-mono"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">E-mail</Label>
                <Input
                  type="email"
                  value={passengerForm.email}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="cliente@email.com"
                  className="h-11 text-xs rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/60">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Papel no Grupo</Label>
                <select
                  value={passengerForm.travelerRole}
                  onChange={(e) => {
                    const role = e.target.value as TravelerRole;
                    setPassengerForm((p) => ({
                      ...p,
                      travelerRole: role,
                      isLeadPassenger: role === "titular",
                    }));
                  }}
                  className="w-full h-11 sm:h-9 px-3 text-xs rounded-lg border border-input bg-background text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="titular">Titular do Quarto</option>
                  <option value="acompanhante">Acompanhante</option>
                  <option value="crianca">Criança</option>
                  <option value="bebe">Bebê</option>
                  <option value="pet">Pet</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Quarto / UH</Label>
                <Input
                  value={passengerForm.roomNumber}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, roomNumber: e.target.value }))}
                  placeholder="Ex: Quarto 1"
                  className="h-11 sm:h-9 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Família / Núcleo</Label>
                <Input
                  value={passengerForm.familyGroup}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, familyGroup: e.target.value }))}
                  placeholder="Ex: Família Silva"
                  className="h-11 sm:h-9 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Responsável (Criança/Pet)</Label>
                <Input
                  value={passengerForm.guardianName}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, guardianName: e.target.value }))}
                  placeholder="Nome do titular responsável"
                  className="h-11 sm:h-9 text-xs rounded-lg"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <label
                htmlFor="isLeadCheck"
                className="min-h-11 inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer"
              >
                <input
                  type="checkbox"
                  id="isLeadCheck"
                  checked={passengerForm.isLeadPassenger}
                  onChange={(e) =>
                    setPassengerForm((p) => ({
                      ...p,
                      isLeadPassenger: e.target.checked,
                      travelerRole: e.target.checked ? "titular" : p.travelerRole === "titular" ? "acompanhante" : p.travelerRole,
                    }))
                  }
                  className="size-5 rounded border-border text-primary focus-visible:ring-2 focus-visible:ring-primary"
                />
                <span>Passageiro Titular / Responsável pela Reserva</span>
              </label>
            </div>
          </div>

          <SheetFooter className="gap-2 sm:gap-2 pt-4 border-t border-border/60 flex items-center justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsPassengerSheetOpen(false)}
              className="h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={savePassengerMut.isPending || Boolean(passengerForm.fullName) === false}
              onClick={() => savePassengerMut.mutate(passengerForm)}
              className="h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer"
            >
              {savePassengerMut.isPending ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : null}
              <span>Salvar Passageiro</span>
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ── MODAL / SHEET: ADICIONAR LOCALIZADOR ── */}
      <Sheet open={isAddLocatorOpen} onOpenChange={setIsAddLocatorOpen}>
        <SheetContent
          side="right"
          size="wide"
          className="w-full max-sm:max-w-full max-sm:w-screen sm:max-w-3xl md:max-w-4xl lg:max-w-2xl xl:max-w-2xl p-6"
        >
          <SheetHeader className="pb-4 border-b border-border/60">
            <SheetTitle className="text-sm font-bold text-foreground">
              Cadastrar Localizador de Serviço
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Adicione códigos de reserva (PNR de voo, confirmação de hotel, etc.)
            </SheetDescription>
          </SheetHeader>

          <div className="py-4 space-y-4 text-xs">
            <div className="space-y-3">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Tipo de Serviço *</Label>
                <Select
                  value={locatorForm.itemType}
                  onValueChange={(val: any) =>
                    setLocatorForm((prev) => ({ ...prev, itemType: val }))
                  }
                >
                  <SelectTrigger className="h-11 text-xs rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="flight">Voo / Malha Aérea</SelectItem>
                    <SelectItem value="hotel">Hotel / Hospedagem</SelectItem>
                    <SelectItem value="transfer">Transfer / Receptivo</SelectItem>
                    <SelectItem value="tour">Passeio / Ingresso</SelectItem>
                    <SelectItem value="insurance">Seguro Viagem</SelectItem>
                    <SelectItem value="cruise">Cruzeiro Marítimo</SelectItem>
                    <SelectItem value="other">Outro Fornecedor</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {(locatorForm.itemType as string) === "hotel" && (
                <div className="space-y-2 p-3 rounded-lg bg-primary/5 border border-primary/20">
                  <Label className="text-xs text-muted-foreground/75 font-bold text-primary flex items-center gap-1">
                    <Compass className="size-3" />
                    <span>Rede de Hotéis e Resorts Homologados</span>
                  </Label>
                  <Select
                    onValueChange={(presetId) => {
                      const preset = FAMOUS_HOTEL_PRESETS.find((p) => p.id === presetId);
                      if (preset) {
                        setLocatorForm((prev) => ({
                          ...prev,
                          providerName: preset.name,
                          notes: `${preset.city}/${preset.state}${preset.regime_options?.[0] ? ` · ${preset.regime_options[0]}` : ""} · ${preset.stars} estrelas`,
                        }));
                        toast.success(`Dados de ${preset.name} carregados com sucesso!`);
                      }
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs bg-background rounded-lg">
                      <SelectValue placeholder="Selecione um resort pré-cadastrado..." />
                    </SelectTrigger>
                    <SelectContent>
                      {FAMOUS_HOTEL_PRESETS.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} ({p.city})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Nome do Fornecedor / Cia *</Label>
                <Input
                  value={locatorForm.providerName}
                  onChange={(e) => setLocatorForm((prev) => ({ ...prev, providerName: e.target.value }))}
                  placeholder="Ex: LATAM, Gol, CVC, Hotel Fasano"
                  className="h-9 text-xs rounded-lg"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Código Localizador / Reserva *</Label>
                <Input
                  value={locatorForm.locatorCode}
                  onChange={(e) => setLocatorForm((prev) => ({ ...prev, locatorCode: e.target.value.toUpperCase() }))}
                  placeholder="Ex: AB34XY ou 982341"
                  className="h-9 text-xs font-mono rounded-lg uppercase tracking-wider"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Observações / Detalhes</Label>
                <Input
                  value={locatorForm.notes}
                  onChange={(e) => setLocatorForm((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Ex: Voo JJ3451 ou Quarto Vista Mar"
                  className="h-9 text-xs rounded-lg"
                />
              </div>
            </div>
          </div>

          <SheetFooter className="gap-2 sm:gap-2 pt-4 border-t border-border/60 flex items-center justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAddLocatorOpen(false)} /* focus-visible:ring-2 */
              className="h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={saveLocatorMutation.isPending || Boolean(locatorForm.providerName) === false || Boolean(locatorForm.locatorCode) === false}
              onClick={() => saveLocatorMutation.mutate(locatorForm)} /* focus-visible:ring-2 */
              className="h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer shadow-xs"
            >
              {saveLocatorMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
              <span>Salvar Localizador</span>
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ── SHEET DE IMPORTAÇÃO DE VOUCHER DA OPERADORA COM OCR IA ── */}
      <OperatorVoucherImportSheet
        open={isImportVoucherOpen}
        onOpenChange={setIsImportVoucherOpen}
        tripId={trip.id}
        storeId={trip.store_id}
        defaultImportMode={importVoucherMode}
        targetVoucherId={importVoucherMode === "replace_reaccommodation" ? activeVoucher?.id || null : null}
        onSuccess={async () => {
          const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
          if (updated) setAggregate(updated);
        }}
      />

      {/* ── SHEET DE CRIAÇÃO MANUAL DE VOUCHER EXTRA DE PASSEIO ── */}
      <Sheet open={isExtraTourSheetOpen} onOpenChange={setIsExtraTourSheetOpen}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Novo Voucher Extra de Passeio</SheetTitle>
            <SheetDescription>
              Adicione um passeio ou experiência pós-venda com horários, contatos e roteiro completo.
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-4 py-4 text-xs">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Título do Passeio / Experiência *</Label>
              <Input
                value={extraTourForm.title}
                onChange={(e) => setExtraTourForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ex: Passeio de Escuna Ilha dos Frades"
                className="h-11 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Data</Label>
                <Input
                  type="date"
                  value={extraTourForm.date}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, date: e.target.value }))}
                  className="h-11 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Busca / Pick-up</Label>
                <Input
                  value={extraTourForm.pickupTime}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, pickupTime: e.target.value }))}
                  placeholder="07:45"
                  className="h-11 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Início</Label>
                <Input
                  value={extraTourForm.startTime}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, startTime: e.target.value }))}
                  placeholder="08:30"
                  className="h-11 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Duração</Label>
                <Input
                  value={extraTourForm.duration}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, duration: e.target.value }))}
                  placeholder="8 horas"
                  className="h-11 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Ponto de Encontro</Label>
                <Input
                  value={extraTourForm.meetingPoint}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, meetingPoint: e.target.value }))}
                  placeholder="Recepção do Hotel"
                  className="h-11 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Endereço / Local</Label>
                <Input
                  value={extraTourForm.address}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, address: e.target.value }))}
                  placeholder="Terminal Náutico, Av. da França"
                  className="h-11 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Receptivo / Guia</Label>
                <Input
                  value={extraTourForm.contactName}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, contactName: e.target.value }))}
                  placeholder="Nome ou operadora"
                  className="h-11 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">WhatsApp / Telefone</Label>
                <Input
                  value={extraTourForm.contactPhone}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, contactPhone: e.target.value }))}
                  placeholder="(71) 99999-0000"
                  className="h-11 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Localizador / Ingresso</Label>
                <Input
                  value={extraTourForm.confirmationCode}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, confirmationCode: e.target.value }))}
                  placeholder="PAS-9841"
                  className="h-11 text-xs font-mono"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Roteiro Completo & Orientações</Label>
              <Textarea
                rows={4}
                value={extraTourForm.fullItinerary}
                onChange={(e) => setExtraTourForm((f) => ({ ...f, fullItinerary: e.target.value }))}
                placeholder="Descreva horários, paradas, embarque e observações..."
                className="text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">O que está incluso (1 por linha)</Label>
                <Textarea
                  rows={3}
                  value={extraTourForm.inclusionsText}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, inclusionsText: e.target.value }))}
                  placeholder={"Transporte ida e volta\nIngresso"}
                  className="text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">O que levar (1 por linha)</Label>
                <Textarea
                  rows={3}
                  value={extraTourForm.recommendationsText}
                  onChange={(e) => setExtraTourForm((f) => ({ ...f, recommendationsText: e.target.value }))}
                  placeholder={"Documento com foto\nProtetor solar"}
                  className="text-xs"
                />
              </div>
            </div>
            {aggregate.passengers.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border/60">
                <Label className="text-xs font-semibold block">
                  Vincular a Quartos / Viajantes (vazio = todos da viagem)
                </Label>
                <div className="flex flex-wrap gap-2">
                  {Array.from(
                    new Set(
                      aggregate.passengers
                        .map((p: any) => (p.room_number || p.documents_metadata?.room_number || "").trim())
                        .filter(Boolean),
                    ),
                  ).map((room) => {
                    const selected = extraTourForm.assignedRoomNumbers.includes(room);
                    return (
                      <button
                        key={`extra-room-${room}`}
                        type="button"
                        onClick={() =>
                          setExtraTourForm((f) => ({
                            ...f,
                            assignedRoomNumbers: selected
                              ? f.assignedRoomNumbers.filter((r) => r !== room)
                              : [...f.assignedRoomNumbers, room],
                          }))
                        }
                        className={`px-3 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-full text-xs font-semibold border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          selected
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-muted-foreground border-border"
                        }`}
                      >
                        {room}
                      </button>
                    );
                  })}
                  {aggregate.passengers.map((p) => {
                    const selected = extraTourForm.assignedPassengerNames.includes(p.full_name);
                    return (
                      <button
                        key={`extra-pax-${p.id}`}
                        type="button"
                        onClick={() =>
                          setExtraTourForm((f) => ({
                            ...f,
                            assignedPassengerNames: selected
                              ? f.assignedPassengerNames.filter((n) => n !== p.full_name)
                              : [...f.assignedPassengerNames, p.full_name],
                          }))
                        }
                        className={`px-3 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-full text-xs font-medium border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          selected
                            ? "bg-secondary text-secondary-foreground border-primary"
                            : "bg-background text-muted-foreground border-border"
                        }`}
                      >
                        {p.full_name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <SheetFooter className="gap-2 pt-4 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsExtraTourSheetOpen(false)}
              className="h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={saveExtraTourVoucherMut.isPending || extraTourForm.title.trim().length < 2}
              onClick={() => saveExtraTourVoucherMut.mutate()}
              className="h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer"
            >
              {saveExtraTourVoucherMut.isPending && <Loader2 className="size-4 animate-spin" />}
              <span>Emitir Voucher Extra</span>
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ── SIMULADOR & CALCULADORA DE MULTAS CONTRATUAIS ANAC ── */}
      <CancellationPenaltyCalculatorDialog
        open={isPenaltyCalculatorOpen}
        onOpenChange={setIsPenaltyCalculatorOpen}
        defaultTripTotalCents={trip.total_cents || 0}
        departureDate={trip.travel_start_date || undefined}
      />

      {/* ── DIÁLOGO NATIVO DE IMPORTAÇÃO INFOTRAVEL ── */}
      <Dialog open={isInfotravelDialogOpen} onOpenChange={(open) => { if (!open && !isInfotravelBusy) setIsInfotravelDialogOpen(false); }}>
        <DialogContent className="sm:max-w-md rounded-lg p-6 border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Importar reserva InfoTravel</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Informe o código da reserva no InfoTravel.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmImportInfotravel} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="infotravel-booking-code" className="text-xs font-semibold">
                Código / Localizador *
              </Label>
              <Input
                id="infotravel-booking-code"
                value={infotravelBookingInput}
                onChange={(e) => setInfotravelBookingInput(e.target.value)}
                placeholder="Ex: IT-984210"
                className="h-11 rounded-lg text-sm font-mono uppercase"
                autoFocus
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsInfotravelDialogOpen(false)}
                disabled={isInfotravelBusy}
                className="h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isInfotravelBusy || !infotravelBookingInput.trim()}
                className="h-11 px-5 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isInfotravelBusy ? <Loader2 className="size-4 animate-spin" /> : null}
                <span>Importar Reserva</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
