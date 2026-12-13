import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { getAgencySalesAndCommissionConfigFn } from "@/services/travel-pre-boarding-and-commissions.functions";
import { ArrowLeft, Plane, Building2, Users, FileText, Ticket, Calendar, Phone, Mail, Copy, Check, ExternalLink, Plus, Printer, Download, Luggage, Shield, ShieldCheck, Clock, Car, RefreshCw, FileCheck2, Loader2, Compass, AlertTriangle, CheckCircle2, Trash2, Edit2, CreditCard, Receipt, ShieldAlert, DollarSign, Building, Barcode, Calculator, Smartphone, UserPlus, ScanLine } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { getTripAggregate, saveConfirmationItem, saveTripPassenger, deleteTripPassenger, saveTripFinancialDetails, updateTripPortalCustomization, promoteTripPassengerToCustomer, getOrGenerateTripPortalLinkFn, syncTripRegulatoryAndVisasFn, type TripAggregateDTO, type TripConfirmationItemDTO, type TripPassengerDTO } from "@/services/travel-lifecycle.functions";
import { updateTravelVisaStatus } from "@/services/travel-visas.functions";
import { FileAttachmentUpload } from "@/components/ui/file-attachment-upload";
import { extractIdentityDocumentOcr } from "@/services/multimodal-ocr.functions";
import { listStoreFinancialAccountsFn, type StoreFinancialAccountDTO } from "@/services/financial-accounts.functions";
import { listStoreSalesAgentsFn } from "@/services/travel-commissions-unified.functions";
import { computeOperatorSettlement } from "@/lib/travel/operator-settlement-engine";
import { releaseTripVouchersToTraveler } from "@/services/travel-vouchers.functions";
import { TripOperationalStructureEditor, TripOfficialDocumentsPanel } from "@/components/tourism/trips/trip-post-sale-editors";
import { TripContractorsPanel } from "@/components/tourism/trips/trip-contractors-panel";
import { MediaGalleryField } from "@/components/ui/media-gallery-field";
import { ImageUpload } from "@/components/ui/image-upload";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { importInfotravelBookingToTrip, syncInfotravelTrip } from "@/services/infotravel";
import { processBoletoOcr } from "@/services/travel-operator-ocr.functions";
import { formatUserFacingOcrError } from "@/lib/ai/ocr-payload-sanitizer";
import { VoucherCanvasRenderer } from "@/components/tourism/vouchers/VoucherCanvasRenderer";
import { OperatorVoucherImportSheet } from "@/components/tourism/vouchers/operator-voucher-import-sheet";
import { exportElementAsPdf } from "@/lib/pdf-export";
import { forceLoadElementImages } from "@/lib/canvas/cors-safe-image";
import { formatMoney } from "@/lib/money";
import { FAMOUS_HOTEL_PRESETS } from "@/lib/tourism/hotel-presets";
import { CancellationPenaltyCalculatorDialog } from "@/components/turismo/cancellation-penalty-calculator-dialog";
import { TripPaymentReceiptCard } from "@/components/turismo/trip-payment-receipt-card";
import { PenaltyMiniTimer, TripPoliciesWorkspaceTab } from "@/components/turismo/trip-policies-and-penalty-modal";
import { AgencyPostIssuanceCurationPanel } from "@/components/turismo/agency-post-issuance-curation-panel";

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
  component: WorkspaceTripDetailPage,
});

type ActiveTab = "overview" | "passengers" | "services" | "locators" | "policies" | "contract" | "vouchers" | "financial" | "portal";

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
  const [isInfotravelBusy, setIsInfotravelBusy] = useState(false);
  const [isInfotravelDialogOpen, setIsInfotravelDialogOpen] = useState(false);
  const [infotravelBookingInput, setInfotravelBookingInput] = useState("");
  const [isPenaltyCalculatorOpen, setIsPenaltyCalculatorOpen] = useState(false);

  // ── Estados Financeiros & Boletos 3-em-1 ──
  const tripFinancialDetails = (aggregate?.trip?.financial_details || {}) as any;
  const [financialGrossCents, setFinancialGrossCents] = useState<number>(
    tripFinancialDetails.gross_price_cents ?? aggregate?.trip?.total_cents ?? 0
  );
  const [financialTaxesCents, setFinancialTaxesCents] = useState<number>(
    Number(tripFinancialDetails.taxes_cents || 0) + Number(tripFinancialDetails.fees_cents || 0)
  );
  const [financialOperatorNetCents, setFinancialOperatorNetCents] = useState<number>(
    tripFinancialDetails.operator_net_cents ?? 0
  );
  const [financialAgencyPct, setFinancialAgencyPct] = useState<number>(
    Number(tripFinancialDetails.agency_commission_pct ?? 10)
  );
  const [financialFareMode, setFinancialFareMode] = useState<"gross" | "net" | "gross_plus_over">(
    tripFinancialDetails.fare_pricing_mode === "net"
      ? "net"
      : tripFinancialDetails.fare_pricing_mode === "gross_plus_over"
        ? "gross_plus_over"
        : "gross"
  );
  const [financialSellerProfileId, setFinancialSellerProfileId] = useState<string>(
    tripFinancialDetails.seller_profile_id || (aggregate?.trip as any)?.created_by_profile_id || ""
  );
  const [financialLeadOrigin, setFinancialLeadOrigin] = useState<string>(
    tripFinancialDetails.lead_origin_channel || "whatsapp"
  );
  const [salesAgents, setSalesAgents] = useState<Array<{ profileId: string; name: string; role: string }>>([]);
  const [financialAgentPercent, setFinancialAgentPercent] = useState<number>(
    tripFinancialDetails.agent_commission_percent ?? 30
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
  }>({
    hide_financial: Boolean(initialPortalContent.visibility?.hide_financial),
    hide_pre_boarding: Boolean(initialPortalContent.visibility?.hide_pre_boarding),
    hide_itinerary: Boolean(initialPortalContent.visibility?.hide_itinerary),
    hide_support: Boolean(initialPortalContent.visibility?.hide_support),
    hide_group_album: Boolean(initialPortalContent.visibility?.hide_group_album),
    hide_vouchers: Boolean(initialPortalContent.visibility?.hide_vouchers),
    hide_visas: Boolean(initialPortalContent.visibility?.hide_visas),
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
          isLeadPassenger: data.isLeadPassenger,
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
      notes: "",
    });
    setIsPassengerSheetOpen(true);
  };

  const openEditPassenger = (pax: TripPassengerDTO) => {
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
      isLeadPassenger: pax.is_lead_passenger || false,
      notes: pax.notes || "",
    });
    setIsPassengerSheetOpen(true);
  };

  const cleanWhatsapp = (trip.client_whatsapp || "").replace(/\D/g, "");

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20 animate-in fade-in duration-200 motion-reduce:transition-none">
      {/* ── 1. CABEÇALHO DA VIAGEM ── */}
      <div className="flex flex-col gap-4 p-4 sm:p-5 rounded-lg bg-card border border-border/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <NativeBackButton fallbackHref="/workspace/turismo/viagens" />

            <div className="space-y-1 min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-foreground truncate">
                {trip.destination_city || trip.title}
              </h1>
              <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                <span className="font-mono uppercase">{trip.trip_number}</span>
                <span>·</span>
                <Badge variant="outline" className="text-xs font-medium uppercase">
                  {trip.status}
                </Badge>
                {trip.operator_name && (
                  <span className="font-medium text-foreground">{trip.operator_name}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleImportInfotravel}
              disabled={isInfotravelBusy}
              className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isInfotravelBusy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plane className="size-4" />}
              <span>Importar InfoTravel</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleSyncInfotravel}
              disabled={isInfotravelBusy}
              className="rounded-lg text-xs font-semibold gap-2 h-11 min-h-11 px-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className={`size-4 sm:size-3.5 ${isInfotravelBusy ? "animate-spin motion-reduce:animate-none" : ""}`} />
              <span>Sincronizar GDS</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsImportVoucherOpen(true)} /* focus-visible:ring-2 */
              className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 bg-primary/10 text-primary hover:bg-primary/20 border-primary/20 cursor-pointer"
            >
              <FileText className="size-4 sm:size-3.5" />
              <span>Importar da Operadora (OCR)</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleCopyPortalUrl}
              className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 px-4 sm:px-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isPortalCopied ? <Check className="size-4 sm:size-3.5 text-emerald-600" /> : <Copy className="size-4 sm:size-3.5" />}
              <span>Copiar Minha Viagem</span>
            </Button>

            <Button
              asChild
              variant="outline"
              className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 px-4 sm:px-3 bg-primary/10 text-primary hover:bg-primary/20 border-primary/25 cursor-pointer"
            >
              <a href={travelerPortalPath} target="_blank" rel="noopener noreferrer">
                <Smartphone className="size-4 sm:size-3.5" />
                <span>Ver no App</span>
              </a>
            </Button>

            {voucherPublicUrl && (
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyVoucherUrl} /* focus-visible:ring-2 */
                className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 cursor-pointer"
              >
                {isCopied ? <Check className="size-4 sm:size-3.5 text-emerald-600" /> : <Copy className="size-4 sm:size-3.5" />}
                <span>Copiar Voucher</span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={handleCopyPortalUrl}
              className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 px-4 sm:px-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isPortalCopied ? <Check className="size-4 sm:size-3.5 text-emerald-600" /> : <Copy className="size-4 sm:size-3.5" />}
              <span>Copiar Minha Viagem</span>
            </Button>

            <Button
              asChild
              variant="outline"
              className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 px-4 sm:px-3 bg-primary/10 text-primary hover:bg-primary/20 border-primary/25 cursor-pointer"
            >
              <a href={travelerPortalPath} target="_blank" rel="noopener noreferrer">
                <Smartphone className="size-4 sm:size-3.5" />
                <span>Ver no App</span>
              </a>
            </Button>

            {voucherPublicUrl && (
              <Button asChild variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 cursor-pointer">
                <a href={voucherPublicUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-4 sm:size-3.5" />
                  <span>Abrir Voucher</span>
                </a>
              </Button>
            )}

            {contractPublicUrl && (
              <Button asChild variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 cursor-pointer">
                <a href={contractPublicUrl} target="_blank" rel="noopener noreferrer">
                  <FileCheck2 className="size-4 sm:size-3.5 text-primary" />
                  <span>Contrato</span>
                </a>
              </Button>
            )}

            <Button asChild variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 cursor-pointer">
              <Link to="/workspace/turismo/vouchers">
                <Ticket className="size-4 sm:size-3.5 text-primary" />
                <span>Vouchers</span>
              </Link>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => setIsPenaltyCalculatorOpen(true)}
              className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 cursor-pointer"
            >
              <Calculator className="size-4 sm:size-3.5 text-primary" />
              <span>Simular Multa ANAC</span>
            </Button>

            <Button
              type="button"
              onClick={async () => { /* focus-visible:ring-2 */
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
                  `Estamos à disposição no plantão da agência para qualquer apoio antes ou durante a viagem!`
                );
                window.open(`https://wa.me/55${rawPhone}?text=${msg}`, "_blank", "noopener,noreferrer");
                toast.success("Abrindo WhatsApp com Kit de Viagem...");
              }}
              className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
            >
              <WhatsappLogo size={16} weight="fill" />
              <span>Disparar Kit WhatsApp</span>
            </Button>
          </div>
        </div>

        {/* Metadados Rápidos */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-border/60 text-xs">
          <div>
            <span className="text-xs text-muted-foreground/75 text-muted-foreground block">Cliente Titular</span>
            <span className="font-bold text-foreground">{trip.client_name}</span>
          </div>

          <div>
            <span className="text-xs text-muted-foreground/75 text-muted-foreground block">Período de Viagem</span>
            <span className="font-bold text-foreground">
              {trip.travel_start_date ? new Date(trip.travel_start_date).toLocaleDateString("pt-BR") : "A definir"}
              {trip.travel_end_date && ` até ${new Date(trip.travel_end_date).toLocaleDateString("pt-BR")}`}
            </span>
          </div>

          <div>
            <span className="text-xs text-muted-foreground/75 text-muted-foreground block">Passageiros</span>
            <span className="font-bold text-foreground">
              {aggregate.passengers.length || (trip.adults_count + trip.children_count)} pessoa(s)
            </span>
          </div>

          <div>
            <span className="text-xs text-muted-foreground/75 text-muted-foreground block">Valor Total</span>
            <span className="font-bold text-primary">{formatMoney(trip.total_cents)}</span>
          </div>
        </div>
      </div>

      {/* ── 2. ABAS DE NAVEGAÇÃO ── */}
      {/* design-lint-ignore DL-30 reason:"Horizontal scrollable tabs navigation bar" expiry:"2027-12-31" */}
      <div className="flex items-center overflow-x-auto scroll-area-carousel pb-1">
        <SegmentedControl
          size="sm"
          value={activeTab}
          onChange={(val) => setActiveTab(val as any)}
          options={[
            { id: "overview", label: "Visão Geral e Roteiro", icon: <Compass className="size-3.5" /> },
            { id: "passengers", label: "Viajantes & Validades", icon: <Users className="size-3.5" />, badge: String(aggregate.passengers.length) },
            {
              id: "services",
              label: "Serviços & Ingressos",
              icon: <Compass className="size-3.5" />,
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
            { id: "locators", label: "Localizadores PNR", icon: <Ticket className="size-3.5" />, badge: String(aggregate.confirmationItems.length) },
            { id: "policies", label: "Políticas & Multas", icon: <ShieldCheck className="size-3.5" /> },
            { id: "contract", label: "Contrato Digital", icon: <FileCheck2 className="size-3.5" /> },
            { id: "vouchers", label: "Vouchers A4", icon: <Plane className="size-3.5" /> },
            { id: "financial", label: "Financeiro, Boletos e Comissões", icon: <CreditCard className="size-3.5" /> },
            { id: "portal", label: "Portal do Viajante", icon: <ExternalLink className="size-3.5" /> },
          ]}
        />
      </div>

      {/* ── 3. CONTEÚDO DAS ABAS ── */}

      {/* ABA 1: VISÃO GERAL */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          {/* ── CARD 1: CHECKLIST OPERACIONAL DE ATENDIMENTO DA AGÊNCIA [REQ-19] ── */}
          <div className="p-4 sm:p-5 rounded-lg bg-card border border-border/80 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
              <div className="flex items-center gap-2">
                <FileCheck2 className="size-4 text-primary" />
                <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                  Checklist de Atendimento
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="flex items-start gap-2 p-3 rounded-lg border border-border/60 bg-muted/20 hover:bg-muted/30 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  defaultChecked={Boolean(trip.client_document)}
                  className="mt-1 size-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                />
                <div className="space-y-1 min-w-0">
                  <span className="font-bold text-foreground block">1. Validade de Documentos</span>
                  <span className="text-xs text-muted-foreground/75 text-muted-foreground block leading-tight">
                    RG &lt; 10 anos ou Passaporte válido por mais de 6 meses + Visto aplicável.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-2 p-3 rounded-lg border border-border/60 bg-muted/20 hover:bg-muted/30 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  defaultChecked={Boolean(
                    (trip as any).contract_token ||
                      aggregate.contract?.status === "signed" ||
                      aggregate.contract?.status === "completed",
                  )}
                  className="mt-1 size-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                />
                <div className="space-y-1 min-w-0">
                  <span className="font-bold text-foreground block">2. Contrato Assinado</span>
                  <span className="text-xs text-muted-foreground/75 text-muted-foreground block leading-tight">
                    Minuta de intermediação turística aceita ou assinada com hash SHA-256.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-2 p-3 rounded-lg border border-border/60 bg-muted/20 hover:bg-muted/30 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  defaultChecked={Boolean(mainVoucher)}
                  className="mt-1 size-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                />
                <div className="space-y-1 min-w-0">
                  <span className="font-bold text-foreground block">3. Vouchers e Apólices Emitidos</span>
                  <span className="text-xs text-muted-foreground/75 text-muted-foreground block leading-tight">
                    Bilhetes carregados e disponíveis na Carteira Digital do Viajante (PWA).
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-2 p-3 rounded-lg border border-border/60 bg-muted/20 hover:bg-muted/30 transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  defaultChecked={aggregate.confirmationItems.some((it) => it.item_type === "flight" && it.status === "confirmed")}
                  className="mt-1 size-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                />
                <div className="space-y-1 min-w-0">
                  <span className="font-bold text-foreground block">4. Check-in e Disparo de Kit</span>
                  <span className="text-xs text-muted-foreground/75 text-muted-foreground block leading-tight">
                    Check-in aéreo concluído e kit de viagem disparado no WhatsApp do cliente.
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Card de Operadora & Suporte de Emergência */}
          {(trip.operator_name || trip.operator_contacts) && (
            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
                <div className="flex items-center gap-2">
                  <Building className="size-4 text-primary" />
                  <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                    Operadora e Central de Plantão 24h
                  </h3>
                </div>
                {trip.operator_name && (
                  <Badge variant="outline" className="text-xs font-bold text-primary border-primary/30">
                    {trip.operator_name}
                  </Badge>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {trip.operator_contacts?.emergency_phone && (
                  <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
                    <span className="text-xs text-muted-foreground/75 text-muted-foreground flex items-center gap-2 font-medium">
                      <Phone className="size-3.5 text-warning-strong" /> Plantão de Emergência 24h
                    </span>
                    <p className="font-mono font-bold text-foreground text-sm">
                      {trip.operator_contacts.emergency_phone}
                    </p>
                  </div>
                )}
                {trip.operator_contacts?.commercial_phone && (
                  <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
                    <span className="text-xs text-muted-foreground/75 text-muted-foreground flex items-center gap-2 font-medium">
                      <Phone className="size-3.5 text-primary" /> Suporte Comercial
                    </span>
                    <p className="font-mono font-bold text-foreground text-sm">
                      {trip.operator_contacts.commercial_phone}
                    </p>
                  </div>
                )}
                {trip.operator_contacts?.support_email && (
                  <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
                    <span className="text-xs text-muted-foreground/75 text-muted-foreground flex items-center gap-2 font-medium">
                      <Mail className="size-3.5 text-muted-foreground" /> Desk Operacional
                    </span>
                    <p className="font-mono text-foreground text-xs truncate">
                      {trip.operator_contacts.support_email}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Card de Regras Tarifárias & Cancelamento */}
          {trip.tariff_rules && Object.keys(trip.tariff_rules).length > 0 && (
            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-border/60">
                <ShieldAlert className="size-4 text-warning-strong" />
                <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                  Regras Tarifárias, Cancelamento e Bagagem
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {(trip.tariff_rules.cancellation_deadline || trip.tariff_rules.cancel_deadline) && (
                  <div className="p-3 rounded-lg bg-warning/5 border border-warning/20 space-y-1">
                    <span className="text-xs text-muted-foreground/75 font-bold text-warning-strong  block">
                      Prazo Limite de Cancelamento
                    </span>
                    <p className="text-foreground text-xs">
                      {trip.tariff_rules.cancellation_deadline || trip.tariff_rules.cancel_deadline}
                    </p>
                  </div>
                )}

                {(trip.tariff_rules.cancellation_penalty || trip.tariff_rules.cancel_penalty_text) && (
                  <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
                    <span className="text-xs text-muted-foreground/75 font-bold text-muted-foreground block">
                      Penalidades e Multas de Cancelamento
                    </span>
                    <p className="text-foreground text-xs">
                      {trip.tariff_rules.cancellation_penalty || trip.tariff_rules.cancel_penalty_text}
                    </p>
                  </div>
                )}

                {(trip.tariff_rules.baggage_rules || trip.tariff_rules.baggage_allowance_summary) && (
                  <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1 sm:col-span-2">
                    <span className="text-xs text-muted-foreground/75 font-bold text-muted-foreground flex items-center gap-2">
                      <Luggage className="size-3.5 text-primary" /> Franquia de Bagagem Oficial
                    </span>
                    <p className="text-foreground text-xs">
                      {trip.tariff_rules.baggage_rules || trip.tariff_rules.baggage_allowance_summary}
                    </p>
                  </div>
                )}
              </div>

              <PenaltyMiniTimer
                tiers={trip.tariff_rules?.penalty_tiers}
                agencyPenaltyPct={trip.tariff_rules?.agency_penalty_pct ?? 30}
                totalPackageCents={trip.total_cents || 0}
              />
            </div>
          )}

          <TripPaymentReceiptCard
            financialDetails={trip.financial_details}
            operatorName={trip.operator_name}
            totalTripCents={trip.total_cents || 0}
          />

          {/* Card de Condições Financeiras & Boletos */}
          {(trip.financial_details || trip.payment_method) && (
            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
                <div className="flex items-center gap-2">
                  <DollarSign className="size-4 text-emerald-600" />
                  <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                    Condições Financeiras e Pagamento
                  </h3>
                </div>
                <span className="text-xs font-bold text-primary font-mono">
                  {formatMoney(trip.total_cents)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground/75 text-muted-foreground block">Forma de Pagamento</span>
                  <p className="font-bold text-foreground">
                    {trip.payment_method || trip.financial_details?.payment_method || "A Definir"}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground/75 text-muted-foreground block">Condição de Parcelamento</span>
                  <p className="font-bold text-foreground">
                    {trip.installments_count || trip.financial_details?.installments_count || 1}x sem juros
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground/75 text-muted-foreground block">Status Financeiro</span>
                  <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-500/30 font-bold uppercase">
                    Confirmado
                  </Badge>
                </div>
              </div>

              {/* Boletos / Linhas digitáveis se houver */}
              {((Array.isArray(aggregate.boletos) && aggregate.boletos.length > 0) ||
                (trip.financial_details?.installments && trip.financial_details.installments.length > 0)) && (
                <div className="space-y-2 pt-2 border-t border-border/60">
                  <span className="text-xs font-bold text-foreground flex items-center gap-2">
                    <Barcode className="size-4 text-primary" /> Parcelas / Boletos Bancários
                  </span>
                  <div className="divide-y divide-border/60 rounded-lg border border-border/60 bg-muted/10">
                    {(Array.isArray(aggregate.boletos) && aggregate.boletos.length > 0
                      ? aggregate.boletos
                      : trip.financial_details.installments
                    ).map((inst: any, idx: number) => {
                      const barcodeValue = inst.digitable_line || inst.barcode || "";
                      const instNum = inst.installment_number || inst.number || idx + 1;
                      return (
                        <div key={inst.id || idx} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div className="space-y-1">
                            <span className="font-bold text-foreground">
                              Parcela {instNum}: {inst.amount_cents ? formatMoney(inst.amount_cents) : "—"}
                            </span>
                            {inst.due_date && (
                              <p className="text-xs text-muted-foreground/75 text-muted-foreground">Vencimento: {inst.due_date}</p>
                            )}
                            {barcodeValue && (
                              <p className="font-mono text-xs text-muted-foreground break-all">
                                Linha: {barcodeValue}
                              </p>
                            )}
                          </div>
                          {barcodeValue && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                navigator.clipboard.writeText(barcodeValue);
                                toast.success("Código do boleto copiado!");
                              }}
                              className="rounded-lg text-xs font-bold gap-2 h-11 self-start sm:self-auto px-3 cursor-pointer"
                            >
                              <Copy className="size-3" />
                              <span>Copiar Código</span>
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Voos */}
          {trip.flights && trip.flights.length > 0 && (
            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-border/60">
                <Plane className="size-4 text-primary" />
                <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                  Voos e Malha Aérea
                </h3>
              </div>

              <div className="space-y-2">
                {trip.flights.map((f: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg border border-border/60 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <span className="font-bold text-foreground">
                        {(f.origin_iata || f.origin || "Origem")} → {(f.destination_iata || f.destination || "Destino")}
                      </span>
                      <p className="text-xs text-muted-foreground/75 text-muted-foreground">
                        {f.airline_name || f.airline || "Cia Aérea"} • Voo {f.flight_number || "—"} {f.date && `• ${f.date}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground/75">
                      {(f.locator || f.locator_code) && (
                        <div className="bg-card px-3 py-1 rounded-lg border border-border/80">
                          <span className="text-xs text-muted-foreground block uppercase">PNR</span>
                          <span className="font-bold text-foreground">{f.locator || f.locator_code}</span>
                        </div>
                      )}
                      {(f.departure_time || f.arrival_time) && (
                        <span>
                          {f.departure_time || "--:--"} - {f.arrival_time || "--:--"}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Hospedagens */}
          {trip.hotels && trip.hotels.length > 0 && (
            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-border/60">
                <Building2 className="size-4 text-primary" />
                <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                  Hospedagens e Resorts
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {trip.hotels.map((h: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg border border-border/60 bg-muted/20 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-foreground">{h.hotel_name || h.name}</span>
                      {(h.confirmation || h.confirmation_id) && (
                        <span className="font-mono text-xs bg-card px-2 py-1 rounded border border-border">
                          Loc: {h.confirmation || h.confirmation_id}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground/75 text-muted-foreground">
                      <span>Regime: <strong className="text-foreground">{h.meal_plan || "Café"}</strong></span>
                      <span>Quarto: <strong className="text-foreground">{h.room_type || "Standard"}</strong></span>
                      <span>Check-in: <strong className="text-foreground">{h.checkin_date || h.checkin || "—"}</strong></span>
                      <span>Check-out: <strong className="text-foreground">{h.checkout_date || h.checkout || "—"}</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Roteiro Dia a Dia Sincronizado da Proposta */}
          {Array.isArray(trip.itinerary) && trip.itinerary.length > 0 && (
            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-3 text-xs">
              <h3 className="font-bold text-foreground uppercase tracking-wider text-xs">
                Roteiro Dia a Dia Programado ({trip.itinerary.length} dias)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {trip.itinerary.map((day: any, dIdx: number) => (
                  <div key={dIdx} className="p-3 rounded-lg bg-muted/30 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-foreground">
                        Dia {day.day || dIdx + 1}: {day.title || "Programação"}
                      </span>
                      {(day.city || day.location) && (
                        <span className="px-2 py-1 rounded bg-background text-xs font-mono text-muted-foreground">
                          {day.city || day.location}
                        </span>
                      )}
                    </div>
                    {day.description && (
                      <p className="text-muted-foreground leading-relaxed">{day.description}</p>
                    )}
                    {Array.isArray(day.meals || day.included_meals) &&
                      (day.meals || day.included_meals).length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {(day.meals || day.included_meals).map((meal: string, mIdx: number) => (
                            <span
                              key={mIdx}
                              className="px-2 py-1 rounded bg-background text-xs text-foreground font-medium"
                            >
                              {meal}
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Inclusões, Exclusões & Observações */}
          {(trip.includes?.length > 0 || trip.excludes?.length > 0 || trip.notes) && (
            <div className="p-4 rounded-lg bg-card border border-border/80 space-y-3 text-xs">
              <h3 className="font-bold text-foreground uppercase tracking-wider text-xs">
                Inclusões, Exclusões e Orientações ao Viajante
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {trip.includes?.length > 0 && (
                  <div className="space-y-1">
                    <span className="font-bold text-foreground block">Incluso no Pacote:</span>
                    <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                      {trip.includes.map((inc: string, i: number) => (
                        <li key={i}>{inc}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {trip.excludes?.length > 0 && (
                  <div className="space-y-1">
                    <span className="font-bold text-foreground block">Não Incluso:</span>
                    <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                      {trip.excludes.map((exc: string, i: number) => (
                        <li key={i}>{exc}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {trip.notes && (
                <p className="p-3 rounded-lg bg-muted/30 text-muted-foreground leading-relaxed">
                  {trip.notes}
                </p>
              )}
            </div>
          )}

          <TripOperationalStructureEditor
            aggregate={aggregate}
            onSaved={async () => {
              const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
              if (updated) setAggregate(updated);
            }}
          />
        </div>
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

          <div className="p-4 rounded-lg bg-card border border-border/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
            <div>
              <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
                <Users className="size-4 text-primary" />
                <span>Lista Oficial de Viajantes e Controle de Documentação</span>
              </h3>
              <p className="text-xs text-muted-foreground/75 text-muted-foreground">
                Documentos completos extraídos via OCR ou editados pelo agente, com monitoramento automático de validade de passaportes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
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
              <Button
                type="button"
                variant="outline"
                disabled={isScanningIdentityOcr}
                onClick={() => document.getElementById("trip-pax-ocr-input")?.click()}
                className="rounded-lg text-xs font-bold gap-2 h-11 px-4 cursor-pointer"
              >
                {isScanningIdentityOcr ? <Loader2 className="size-4 animate-spin" /> : <ScanLine className="size-4 text-primary" />}
                <span>{isScanningIdentityOcr ? "Lendo..." : "Ler Doc (OCR)"}</span>
              </Button>

              {!trip.customer_id && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={promotingPassengerId === "titular"}
                  onClick={() => handlePromotePassengerToCrm()}
                  className="rounded-lg text-xs font-bold gap-2 h-11 px-4 cursor-pointer"
                >
                  {promotingPassengerId === "titular" ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4 text-primary" />}
                  <span>Vincular Titular ao CRM</span>
                </Button>
              )}

              {aggregate.passengers.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await releaseTripVouchersToTraveler({ data: { tripId: trip.id } });
                      const refreshed = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
                      if (refreshed) setAggregate(refreshed);
                      toast.success(`Vouchers liberados para todos os ${aggregate.passengers.length} viajantes no Portal Digital.`);
                    } catch (err: any) {
                      toast.error(err?.message || "Erro ao liberar vouchers para os viajantes.");
                    }
                  }}
                  className="rounded-lg text-xs font-bold gap-2 h-11 px-4 cursor-pointer border-primary/30 text-primary hover:bg-primary/5"
                >
                  <Ticket className="size-3.5" />
                  <span>Liberar Vouchers para Todos ({aggregate.passengers.length})</span>
                </Button>
              )}

              <Button
                type="button"
                onClick={openNewPassenger} /* focus-visible:ring-2 */
                className="rounded-lg text-xs font-bold gap-2 h-11 px-4 cursor-pointer shadow-xs"
              >
                <Plus className="size-4 sm:size-3.5" />
                <span>Novo Passageiro</span>
              </Button>
            </div>
          </div>

          {aggregate.passengers.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground space-y-3">
              <Users className="size-10 mx-auto text-muted-foreground/40" />
              <div className="space-y-1">
                <p className="font-semibold text-foreground">Nenhum passageiro detalhado cadastrado</p>
                <p className="text-xs text-muted-foreground/75">Importe um voucher via OCR ou adicione os viajantes manualmente.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={openNewPassenger} /* focus-visible:ring-2 */
                className="h-11 px-5 rounded-lg text-xs font-bold cursor-pointer"
              >
                Cadastrar Passageiro Titular
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {aggregate.passengers.map((pax) => {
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
                  <div
                    key={pax.id}
                    className="p-4 rounded-lg border border-border/60 bg-muted/15 space-y-3 text-xs flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-foreground text-sm">{pax.full_name}</span>
                            {pax.is_lead_passenger && (
                              <Badge variant="outline" className="text-xs font-bold text-primary border-primary/30">
                                Titular
                              </Badge>
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground/75 text-muted-foreground">
                            Nacionalidade: <strong className="text-foreground">{pax.nationality || "Brasileira"}</strong>
                            {pax.birth_date && ` • Nascimento: ${pax.birth_date}`}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => openEditPassenger(pax)} /* focus-visible:ring-2 */
                            className="size-11 p-0 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <Edit2 className="size-4 sm:size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={deletePassengerMut.isPending}
                            onClick={() => { /* focus-visible:ring-2 */
                              if (confirm(`Tem certeza que deseja excluir o passageiro ${pax.full_name}?`)) {
                                deletePassengerMut.mutate(pax.id);
                              }
                            }}
                            className="size-11 p-0 rounded-lg text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-4 sm:size-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Caixa de Documentos & Validade */}
                      <div className="p-2 rounded-lg bg-card border border-border/70 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground/75 text-muted-foreground">
                            {docTypeLabel}: <strong className="font-mono text-foreground">{pax.document || "Não cadastrado"}</strong>
                          </span>
                          <Badge variant="outline" className="text-xs uppercase font-mono">
                            {pax.document_type || "Doc"}
                          </Badge>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/50 text-xs text-muted-foreground/75">
                          <span className="text-muted-foreground">
                            Validade: <strong className="font-mono text-foreground">{pax.document_expiry || "Não informada"}</strong>
                          </span>

                          {/* Badge de Alerta de Validade */}
                          {validity.status === "expired" && (
                            <Badge className="text-xs font-bold bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30 gap-1">
                              <AlertTriangle className="size-3" />
                              <span>{validity.label}</span>
                            </Badge>
                          )}
                          {validity.status === "warning" && (
                            <Badge className="text-xs font-bold bg-warning/15 text-warning-strong  border border-warning/30 gap-1">
                              <AlertTriangle className="size-3" />
                              <span>{validity.label}</span>
                            </Badge>
                          )}
                          {validity.status === "valid" && (
                            <Badge className="text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 gap-1">
                              <CheckCircle2 className="size-3" />
                              <span>{validity.label}</span>
                            </Badge>
                          )}
                        </div>
                      </div>

                      {pax.seat_number && (
                        <p className="text-xs text-muted-foreground/75 text-muted-foreground">
                          Assento Reservado: <strong className="font-mono text-foreground">{pax.seat_number}</strong>
                        </p>
                      )}

                      {((pax as any).phone ||
                        (pax as any).email ||
                        (pax as any).documents_metadata?.ticket_number ||
                        ((pax as any).documents_metadata?.cpf && pax.document_type !== "cpf")) && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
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

                      <div className="pt-2 border-t border-border/50 flex items-center justify-between gap-2">
                        {(pax.documents_metadata as any)?.customer_id ? (
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-2xs font-bold">
                            Vinculado ao CRM
                          </Badge>
                        ) : (
                          <span className="text-2xs text-muted-foreground">Não vinculado ao CRM</span>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={promotingPassengerId === pax.id}
                          onClick={() => handlePromotePassengerToCrm(pax.id)}
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                        >
                          {promotingPassengerId === pax.id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <UserPlus className="size-3.5 text-primary" />
                          )}
                          <span>{(pax.documents_metadata as any)?.customer_id ? "Sincronizar CRM" : "Vincular a Cliente CRM"}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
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
          </div>
        </div>
      )}

      {/* ABA 2.5: SERVIÇOS & INGRESSOS CONTRATADOS */}
      {activeTab === "services" && (
        <div className="p-4 rounded-lg bg-card border border-border/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
            <div>
              <h3 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
                <Compass className="size-4 text-primary" />
                <span>Passeios, Ingressos, Traslados e Serviços Adicionais</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Gestão e acréscimo de serviços na viagem com incremento no valor contratado e comissão apurada.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Traslados Contratados */}
            <div className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-3">
              <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-wider">
                <Car className="size-4 text-primary" />
                <span>Traslados e Transfers</span>
              </div>
              {Array.isArray(trip.transfers) && trip.transfers.length > 0 ? (
                <div className="space-y-2">
                  {trip.transfers.map((tr: any, idx: number) => (
                    <div key={idx} className="p-3 rounded bg-background text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-foreground">
                          {tr.title || tr.name || tr.description || tr.vehicle || `Transfer #${idx + 1}`}
                        </span>
                        {(tr.type || tr.vehicle) && (
                          <span className="px-2 py-1 rounded bg-muted text-xs font-mono text-muted-foreground">
                            {[tr.type, tr.vehicle].filter(Boolean).join(" • ")}
                          </span>
                        )}
                      </div>
                      {(tr.route || tr.origin || tr.destination || tr.pickup || tr.pickup_location || tr.dropoff || tr.dropoff_location) && (
                        <p className="text-muted-foreground">
                          {tr.route ||
                            [
                              tr.origin || tr.pickup || tr.pickup_location,
                              tr.destination || tr.dropoff || tr.dropoff_location,
                            ]
                              .filter(Boolean)
                              .join(" → ")}
                        </p>
                      )}
                      {(tr.service_date || tr.date || tr.pickup_time || tr.time || tr.dropoff_time || tr.supplier || tr.confirmation) && (
                        <span className="text-xs text-muted-foreground block font-mono">
                          {[
                            tr.service_date || tr.date ? `Data: ${tr.service_date || tr.date}` : "",
                            tr.pickup_time || tr.time ? `Saída: ${tr.pickup_time || tr.time}` : "",
                            tr.dropoff_time ? `Chegada: ${tr.dropoff_time}` : "",
                            tr.supplier ? `Receptivo: ${tr.supplier}` : "",
                            tr.confirmation ? `Conf: ${tr.confirmation}` : "",
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        </span>
                      )}
                      {tr.notes && <p className="text-xs text-muted-foreground">{tr.notes}</p>}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">Nenhum transfer privativo ou regular vinculado a esta reserva.</p>
              )}
            </div>

            {/* Passeios & Ingressos */}
            <div className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-3">
              <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-wider">
                <Ticket className="size-4 text-primary" />
                <span>Ingressos e Tours Locais</span>
              </div>
              {Array.isArray(trip.tours) && trip.tours.length > 0 ? (
                <div className="space-y-2">
                  {trip.tours.map((tour: any, idx: number) => (
                    <div key={idx} className="p-3 rounded bg-background text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-foreground">{tour.title || tour.name || `Passeio #${idx + 1}`}</span>
                        {tour.included !== undefined && (
                          <span className="px-2 py-1 rounded bg-muted text-xs font-mono text-muted-foreground">
                            {tour.included ? "Incluso" : "Opcional"}
                          </span>
                        )}
                      </div>
                      <p className="text-muted-foreground">{tour.description || tour.notes || "Ingresso oficial de atração"}</p>
                      {(tour.tour_date || tour.date || tour.duration || tour.location || tour.meeting_point || tour.confirmation) && (
                        <span className="text-xs text-muted-foreground block font-mono">
                          {[
                            tour.tour_date || tour.date,
                            tour.duration,
                            tour.location || tour.meeting_point,
                            tour.confirmation ? `Conf: ${tour.confirmation}` : "",
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">Nenhum passeio ou ingresso registrado nesta viagem.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ABA 3: LOCALIZADORES PNR */}
      {activeTab === "locators" && (
        <div className="p-4 rounded-lg bg-card border border-border/80 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
            <div>
              <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                Localizadores e Confirmações de Fornecedores
              </h3>
              <p className="text-xs text-muted-foreground/75 text-muted-foreground">
                Códigos PNR de companhias aéreas, reservas de hotéis, apólices de seguros e transfers.
              </p>
            </div>

            <Button
              type="button"
              onClick={() => setIsAddLocatorOpen(true)} /* focus-visible:ring-2 */
              className="rounded-lg text-xs font-bold gap-2 h-11 px-4 cursor-pointer shadow-xs"
            >
              <Plus className="size-4 sm:size-3.5" />
              <span>Novo Localizador</span>
            </Button>
          </div>

          {aggregate.confirmationItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground space-y-2">
              <Plane className="size-8 mx-auto text-muted-foreground/50" />
              <p>Nenhum localizador específico cadastrado ainda.</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAddLocatorOpen(true)} /* focus-visible:ring-2 */
                className="h-11 px-5 rounded-lg text-xs font-bold cursor-pointer"
              >
                Cadastrar Primeiro Localizador
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {aggregate.confirmationItems.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-foreground">{item.provider_name}</span>
                      <Badge variant="outline" className="text-xs uppercase font-mono">
                        {item.item_type}
                      </Badge>
                      <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-500/30 font-bold uppercase">
                        {item.status}
                      </Badge>
                    </div>
                    {item.notes && <p className="text-xs text-muted-foreground/75 text-muted-foreground">{item.notes}</p>}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="bg-muted/40 px-3 py-2 rounded-lg border border-border/60 font-mono font-bold text-sm text-foreground">
                      {item.locator_code}
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => { /* focus-visible:ring-2 */
                        navigator.clipboard.writeText(item.locator_code);
                        toast.success(`Localizador ${item.locator_code} copiado!`);
                      }}
                      className="size-11 p-0 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <Copy className="size-4 sm:size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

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
              <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                Contrato Digital de Viagem
              </h3>
              <p className="text-xs text-muted-foreground/75 text-muted-foreground">
                Documento jurídico vinculado com assinatura eletrônica e fé pública.
              </p>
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
              <p>Nenhum contrato digital foi gerado automaticamente.</p>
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-card border border-border/80">
            <div>
              <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                Voucher Oficial de Embarque (Padrão A4)
              </h3>
              <p className="text-xs text-muted-foreground/75 text-muted-foreground">
                Documento de apresentação com código de autenticidade e QR Code para embarque.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mainVoucher?.id && (
                <Button
                  asChild
                  className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 cursor-pointer"
                >
                  <Link
                    to="/workspace/turismo/vouchers/$id"
                    params={{ id: String(mainVoucher.id) }}
                  >
                    <FileText className="size-4 sm:size-3.5" />
                    <span>Editar no Voucher Studio</span>
                  </Link>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => setIsImportVoucherOpen(true)} /* focus-visible:ring-2 */
                className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 bg-primary/10 text-primary hover:bg-primary/20 border-primary/20 cursor-pointer"
              >
                <FileText className="size-4 sm:size-3.5" />
                <span>Importar Voucher (OCR)</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={isExportingPdf}
                onClick={handleExportPdf} /* focus-visible:ring-2 */
                className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 cursor-pointer"
              >
                {isExportingPdf ? <Loader2 className="size-4 sm:size-3.5 animate-spin" /> : <Download className="size-4 sm:size-3.5" />}
                <span>Baixar PDF</span>
              </Button>

              <Button
                type="button"
                onClick={handlePrint} /* focus-visible:ring-2 */
                className="rounded-lg text-xs font-bold gap-2 h-11 px-4 sm:px-3 bg-foreground text-background hover:bg-foreground/90 cursor-pointer shadow-xs"
              >
                <Printer className="size-4 sm:size-3.5" />
                <span>Imprimir Voucher</span>
              </Button>
            </div>
          </div>

          {/* Cartão de Embarque A4 Renderizado */}
          <div id="voucher-printable-area" className="flex justify-center">
            <div className="w-full max-w-4xl rounded-2xl overflow-hidden border border-border/80 bg-card">
              <VoucherCanvasRenderer
                trip={trip}
                voucher={mainVoucher}
                store={{
                  name: store?.name,
                  logo_url: store?.logo_url || null,
                  whatsapp_phone: store?.whatsapp_phone || null,
                }}
              />
            </div>
          </div>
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
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Composição da Venda, Vendedor e Comissão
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
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                  <Barcode className="size-4 text-primary" />
                  Carnê & Boletos Bancários ({financialInstallments.length} parcelas)
                </h3>
                <p className="text-xs text-muted-foreground/75 text-muted-foreground">
                  Suporte às 3 modalidades: extração por IA, upload manual ou link externo da financiadora.
                </p>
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
                        taxesAndFeesCents: financialTaxesCents,
                        operatorNetCents: financialOperatorNetCents,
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
              <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
                Personalizar Portal Minha Viagem
              </h3>
              <p className="text-xs text-muted-foreground">
                Fotos, vídeos do destino e dicas práticas exibidas diretamente no painel do passageiro.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  try {
                    const path = await ensureMagicPortalPath();
                    const fullUrl = `${window.location.origin}${path}`;
                    await navigator.clipboard.writeText(fullUrl);
                    toast.success("Link seguro do Portal Minha Viagem copiado!");
                  } catch {
                    toast.error("Não foi possível gerar o link seguro.");
                  }
                }}
                className="h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
              >
                <Copy className="size-3.5" />
                <span>Copiar Link do Cliente</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  const path = await ensureMagicPortalPath().catch(() => travelerPortalPath);
                  window.open(path, "_blank", "noopener,noreferrer");
                }}
                className="h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
              >
                <ExternalLink className="size-3.5" />
                <span>Abrir Portal do Viajante</span>
              </Button>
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
                    toast.success("Portal do Viajante atualizado!");
                  } catch (err: any) {
                    toast.error(err?.message || "Erro ao salvar personalização do portal.");
                  } finally {
                    setIsSavingPortal(false);
                  }
                }}
                className="h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer"
              >
                {isSavingPortal ? <Loader2 className="size-3.5 animate-spin" /> : null}
                <span>Salvar Portal</span>
              </Button>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-border/50">
            <div>
              <Label className="text-xs font-bold text-foreground block">
                Visibilidade de Módulos no App & Portal do Viajante
              </Label>
              <p className="text-xs text-muted-foreground">
                Controle quais abas e informações financeiras ficam visíveis para o cliente.
              </p>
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
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                  <ShieldCheck className="size-4 text-primary" />
                  <span>Vistos, Requisitos do Destino & Sincronização com Embarques</span>
                </h4>
                <p className="text-xs text-muted-foreground">
                  Detecte automaticamente vistos, vacinas e documentos exigidos, ative/desative para o cliente, anexe comprovantes e execute OCR.
                </p>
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

                        <label className="h-11 min-h-11 px-3 rounded-lg border border-border bg-muted/40 hover:bg-muted inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                          {scanningProcId === proc.id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <ScanLine className="size-3.5 text-primary" />
                          )}
                          <span>OCR Doc</span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            className="hidden"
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
                <p className="text-muted-foreground">Envie foto ou PDF de RG, CNH ou Passaporte para preencher automaticamente.</p>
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

            <div className="flex items-center gap-2 pt-2">
              <label
                htmlFor="isLeadCheck"
                className="min-h-11 inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer"
              >
                <input
                  type="checkbox"
                  id="isLeadCheck"
                  checked={passengerForm.isLeadPassenger}
                  onChange={(e) => setPassengerForm((p) => ({ ...p, isLeadPassenger: e.target.checked }))}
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
        onSuccess={async () => {
          const updated = await getTripAggregate({ data: { tripId: trip.id } }).catch(() => null);
          if (updated) setAggregate(updated);
        }}
      />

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
              Informe o código ou localizador oficial da reserva no InfoTravel para vincular a esta viagem.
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
