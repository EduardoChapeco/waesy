import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import {
  Compass,
  Plane,
  Hotel,
  CreditCard,
  PhoneCall,
  MapPin,
  Clock,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  FileText,
  Download,
  Upload,
  Copy,
  MessageSquare,
  Send,
  Calendar,
  Luggage,
  AlertTriangle,
  ExternalLink,
  ArrowLeft,
  LifeBuoy,
  X,
  Ticket,
  QrCode,
  ScanLine,
  FileCheck2,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { readFileAsDataUrl } from "@/lib/media-utils";
import {
  getOperatorPaymentGuidance,
  answerTripCopilotGroundedQuestion,
  submitAndAutoMatchCustomerReceiptFn,
  type TripInstallmentBoletoDTO,
  type TripGroundedCopilotContext,
  type PaymentChannelType,
} from "@/services/travel-ecosystem-engines.functions";
import {
  getTravelerTripPortalDossier,
  addTripGroupMemoryMedia,
  submitTravelerProcedureAttachmentFn,
  toggleTravelerBoardingChecklistItemFn,
  sendTripSupportMessageFn,
  replyTripSupportTicketFn,
  askTripCopilotAiFn,
} from "@/services/travel-lifecycle.functions";
import { uploadTravelerTripAttachment } from "@/services/storage.functions";
import { extractIdentityDocumentOcr } from "@/services/multimodal-ocr.functions";
import { generateQrCodeDataUri } from "@/lib/qr-code";

function toSafeHref(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return null;
}

import { createTourismIncident } from "@/services/tourism-incidents.functions";
import { updateChangeCaseWorkflow } from "@/services/travel-reaccommodation.functions";
import { PreBoardingPresentationStudio } from "@/components/tourism/boarding/PreBoardingPresentationStudio";
import { PaxAnamnesisCard } from "@/components/turismo/pax-anamnesis-card";
import type { PaxAnamnesisDTO } from "@/lib/travel/pax-anamnesis-and-accessibility";
import { downloadTripIcsFile } from "@/services/travel-calendar-export";
import { SmartPackingChecklist } from "@/components/tourism/boarding/smart-packing-checklist";
import {
  ProposalHotelMediaGallery,
  ProposalItineraryMediaGrid,
} from "@/components/tourism/proposals/templates/blocks/UI";
import {
  TripPoliciesAndPenaltyModal,
  SectionPolicyInfoButton,
  PenaltyMiniTimer,
  TripPoliciesWorkspaceTab,
  type SectionPolicyPayload,
} from "@/components/turismo/trip-policies-and-penalty-modal";
import { TripPaymentReceiptCard } from "@/components/turismo/trip-payment-receipt-card";
import {
  FlightReaccommodationComparator,
  DepartureDayVisualChecklistBanner,
  TravelerOperationalPreBoardingSection,
  TravelerAgencyCurationAndMapSection,
} from "@/components/turismo/traveler-reaccommodation-and-curation";
import { InteractiveDestinationMapPanel } from "@/components/tourism/traveler/interactive-destination-map-panel";
import {
  normalizeEntityMediaList,
  resolveTransferDisplayTitle,
  resolveTransferKindBadge,
} from "@/lib/tourism/proposal-normalization";
import { buildUnifiedEmergencyGroups } from "@/lib/tourism/voucher-emergency-defaults";

export const Route = createFileRoute("/viajante/viagem/$id")({
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    ...(typeof search.token === "string" ? { token: search.token } : {}),
  }),
  head: () => ({
    meta: [{ title: "Minha Viagem · Portal do Passageiro | Waesy" }],
  }),
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: async ({ params, deps }) => {
    try {
      const dossier = await getTravelerTripPortalDossier({
        data: { tripIdOrCode: params.id, portalToken: deps.token || null },
      });
      return { dossier, accessDeniedReason: null as "auth_required" | "forbidden" | "error" | null };
    } catch (err: any) {
      const msg = String(err?.message || "");
      if (msg.includes("AUTH_REQUIRED")) {
        return { dossier: null, accessDeniedReason: "auth_required" as const };
      }
      if (msg.includes("FORBIDDEN")) {
        return { dossier: null, accessDeniedReason: "forbidden" as const };
      }
      console.warn("[loader:viajante.viagem.$id] Erro ao carregar dossiê da viagem:", err);
      return { dossier: null, accessDeniedReason: "error" as const };
    }
  },
  component: TripPortalPage,
});

type PortalTabKey = "resumo" | "vouchers" | "vistos" | "pre_embarque" | "roteiro" | "politicas" | "financeiro" | "copilot" | "emergencia" | "grupo";

export default function TripPortalPage() {
  const { id } = Route.useParams();
  const { token: portalToken } = Route.useSearch();
  const router = useRouter();
  const [isRetryingLoad, setIsRetryingLoad] = useState(false);
  const loaderData = Route.useLoaderData?.() as {
    dossier: any;
    accessDeniedReason?: "auth_required" | "forbidden" | "error" | null;
  } | undefined;
  const dossier = loaderData?.dossier;
  const accessDeniedReason = loaderData?.accessDeniedReason ?? null;

  // Barreira honesta de autenticação / propriedade (Zero-Trust B.31)
  if (!dossier || !dossier.trip) {
    const isAuthRequired = accessDeniedReason === "auth_required";
    const isForbidden = accessDeniedReason === "forbidden";
    const isLoadError = accessDeniedReason === "error";
    const hasExpiredOrInvalidToken = isAuthRequired && Boolean(portalToken);
    return (
      <div className="min-h-dvh bg-background text-foreground flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-lg border border-border bg-card text-center space-y-4">
          <div className="size-12 rounded-lg bg-muted text-muted-foreground mx-auto flex items-center justify-center">
            {isAuthRequired || isForbidden ? (
              <ShieldCheck className="size-6 text-primary" />
            ) : isLoadError ? (
              <AlertTriangle className="size-6 text-warning-strong" />
            ) : (
              <Compass className="size-6" />
            )}
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {hasExpiredOrInvalidToken
              ? "Link de acesso expirado ou inválido"
              : isAuthRequired
                ? "Acesso exclusivo do viajante"
                : isForbidden
                  ? "Acesso restrito ao titular"
                  : isLoadError
                    ? "Falha temporária ao carregar viagem"
                    : "Viagem não localizada"}
          </h1>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {hasExpiredOrInvalidToken
              ? "Este link direto não é mais válido ou expirou. Faça login com a conta do passageiro ou solicite um novo link à agência."
              : isAuthRequired
                ? "Faça login com a conta vinculada ao CPF ou e-mail do passageiro para acessar seus vouchers, contratos e boletos."
                : isForbidden
                  ? "Esta viagem está vinculada a outro titular ou CPF. Verifique a conta conectada ou consulte suas reservas."
                  : isLoadError
                    ? "Não foi possível consultar os dados desta viagem no momento. Tente recarregar a página."
                    : (
                    <>
                      Não encontramos a reserva com identificador <span className="font-mono text-foreground font-semibold">#{id}</span>.
                      Verifique o código ou consulte suas viagens confirmadas no painel.
                    </>
                  )}
          </p>
          <div className="flex flex-col gap-2">
            {isLoadError && (
              <Button
                type="button"
                disabled={isRetryingLoad}
                onClick={async () => {
                  setIsRetryingLoad(true);
                  try {
                    await router.invalidate();
                  } finally {
                    setIsRetryingLoad(false);
                  }
                }}
                className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold w-full cursor-pointer"
              >
                <RefreshCw className={`size-4 mr-2 ${isRetryingLoad ? "animate-spin" : ""}`} />
                <span>{isRetryingLoad ? "Recarregando..." : "Tentar Novamente"}</span>
              </Button>
            )}
            {isAuthRequired && (
              <Button asChild className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold w-full cursor-pointer">
                <Link to="/entrar" search={{ returnUrl: `/viajante/viagem/${id}` }}>
                  Entrar para Ver Minha Viagem
                </Link>
              </Button>
            )}
            <Button
              asChild
              variant={isAuthRequired || isLoadError ? "outline" : "default"}
              className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold w-full cursor-pointer"
            >
              <Link to="/conta/viagens">
                <ArrowLeft className="size-4 mr-2" />
                <span>Ver Minhas Viagens</span>
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <TripPortalLoadedView key={dossier.trip.id} id={id} portalToken={portalToken} dossier={dossier} />;
}

function TripPortalLoadedView({
  id,
  portalToken,
  dossier,
}: {
  id: string;
  portalToken: string | undefined;
  dossier: any;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<PortalTabKey>("resumo");
  const [activePolicyModal, setActivePolicyModal] = useState<SectionPolicyPayload | null>(null);

  // Estado para suporte emergencial in-situ
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportUrgency, setSupportUrgency] = useState<"low" | "medium" | "high" | "critical">("high");
  const [supportCategory, setSupportCategory] = useState<"flight" | "hotel" | "transfer" | "health" | "document" | "general">("flight");
  const [supportSummary, setSupportSummary] = useState("");
  const [isSubmittingSupport, setIsSubmittingSupport] = useState(false);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [isUploadingGroupMedia, setIsUploadingGroupMedia] = useState(false);
  const [proceduresState, setProceduresState] = useState<any[]>(() =>
    Array.isArray(dossier?.trip?.portal_content?.required_procedures)
      ? dossier.trip.portal_content.required_procedures
      : [],
  );
  const [uploadingProcId, setUploadingProcId] = useState<string | null>(null);
  const [boardingChecklistState, setBoardingChecklistState] = useState<any[]>(() =>
    Array.isArray(dossier?.boardingChecklist) ? dossier.boardingChecklist : [],
  );
  const [supportTicketsState, setSupportTicketsState] = useState<any[]>(() =>
    Array.isArray(dossier?.supportTickets) ? dossier.supportTickets : [],
  );
  const [incidentsState, setIncidentsState] = useState<any[]>(() =>
    Array.isArray(dossier?.incidents) ? dossier.incidents : [],
  );
  const [chatSubject, setChatSubject] = useState("");
  const [chatMessage, setChatMessage] = useState("");
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingTicketId, setReplyingTicketId] = useState<string | null>(null);
  const [isAskingCopilot, setIsAskingCopilot] = useState(false);

  const handleSendSupportMessage = async () => {
    const tripId = dossier?.trip?.id;
    if (!tripId) return;
    if (!chatSubject.trim() || !chatMessage.trim()) {
      toast.info("Informe assunto e mensagem.");
      return;
    }
    setIsSendingChat(true);
    try {
      const res = await sendTripSupportMessageFn({
        data: {
          tripId,
          subject: chatSubject.trim(),
          message: chatMessage.trim(),
          portalToken: portalToken || null,
        },
      });
      if (res?.ticket) {
        setSupportTicketsState((prev) => [res.ticket, ...prev]);
      }
      setChatSubject("");
      setChatMessage("");
      toast.success("Mensagem enviada para a equipe de atendimento.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar mensagem.");
    } finally {
      setIsSendingChat(false);
    }
  };
  const [groupAlbumItems, setGroupAlbumItems] = useState<
    Array<{ id: string; url: string; mediaType: "image" | "video"; caption?: string | null; uploadedAt?: string }>
  >(() =>
    Array.isArray(dossier?.trip?.portal_content?.group_album)
      ? dossier.trip.portal_content.group_album.map((item: any, idx: number) => ({
          id: String(item.id || `gm-${idx}`),
          url: String(item.url || ""),
          mediaType: item.mediaType === "video" || item.type === "video" ? "video" : "image",
          caption: item.caption || null,
          uploadedAt: item.created_at || item.uploadedAt || undefined,
        }))
      : [],
  );

  const { trip, passengers, confirmationItems, vouchers, boletos, officialDocuments, flightChanges, agency } = dossier;
  const incidents = incidentsState;
  const hotelsList = Array.isArray(trip.hotels) ? trip.hotels.filter((h: any) => h && (h.hotel_name || h.name)) : [];
  const hotel = hotelsList.length > 0 ? hotelsList[0] : null;
  const hasHotel = Boolean(hotel && (hotel.hotel_name || hotel.name));
  const leadPassenger = passengers.find((p: any) => p.is_lead_passenger) || passengers[0];
  const leadPayerName = leadPassenger?.full_name || trip.client_name || "Passageiro Principal";

  const openAgencyWhatsApp = (messageText: string) => {
    const rawDigits = String(agency?.phone || "").replace(/\D/g, "");
    if (!rawDigits) {
      toast.info("Consulte os canais da agência cadastrados no seu voucher para cotações extras.");
      return;
    }
    const normalized = rawDigits.startsWith("55") ? rawDigits : `55${rawDigits}`;
    const msg = encodeURIComponent(messageText);
    window.open(`https://wa.me/${normalized}?text=${msg}`, "_blank", "noopener,noreferrer");
  };

  // Contexto Canônico Real da Viagem (zero mocks — B.33)
  const tripContext: TripGroundedCopilotContext = useMemo(
    () => ({
      tripCode: trip.trip_number || trip.id,
      destination: trip.destination_city || trip.title || "Destino",
      travelStartDate: trip.travel_start_date ? new Date(trip.travel_start_date).toLocaleDateString("pt-BR") : "A definir",
      travelEndDate: trip.travel_end_date ? new Date(trip.travel_end_date).toLocaleDateString("pt-BR") : "A definir",
      operatorName: trip.operator_name || agency.name || "Agência de Viagens",
      reservationCode: trip.trip_number || id,
      hotelName: hotel?.hotel_name || hotel?.name || "Hospedagem Confirmada",
      hotelAddress: hotel?.address || hotel?.city || hotel?.destination || trip.destination_city,
      hotelConfirmationId:
        hotel?.confirmation_id ||
        confirmationItems.find((c: any) => c.item_type === "hotel")?.locator_code ||
        "",
      mealPlan: hotel?.meal_plan || hotel?.board_basis || "Conforme Contrato",
      roomDescription: hotel?.room_type ? `Quarto — ${hotel.room_type}` : `${passengers.length || 1} Passageiro(s)`,
      flights: (trip.flights || []).map((fl: any) => ({
        direction: fl.direction || "ida",
        airline: fl.airline || fl.airline_name || "Companhia Aérea",
        flightNumber: fl.flightNumber || fl.flight_number || "",
        originIata: fl.originIata || fl.origin_iata || "Origem",
        destinationIata: fl.destinationIata || fl.destination_iata || "Destino",
        departureTime: fl.departureTime || fl.departure_time || "",
        arrivalTime: fl.arrivalTime || fl.arrival_time || "",
        pnr:
          fl.pnr ||
          fl.locator_code ||
          fl.locator ||
          confirmationItems.find((c: any) => c.item_type === "flight")?.locator_code ||
          "",
        handBaggageKg: fl.handBaggageKg ?? null,
        checkedBaggageCount: fl.checkedBaggageCount ?? null,
      })),
      transferDetails: trip.transfers?.[0]?.description || "",
      transferConfirmationId:
        trip.transfers?.[0]?.confirmation_id ||
        confirmationItems.find((c: any) => c.item_type === "transfer")?.locator_code ||
        "",
      emergencyPhone24h: agency.phone || "",
      cancellationRulesText:
        trip.cancellation_policy_snapshot?.contractClausesTemplate ||
        trip.tariff_rules?.cancellation_penalty ||
        "Cancelamento sujeito às normas do contrato de prestação de serviços turísticos.",
      fineSchedule: Array.isArray(trip.cancellation_policy_snapshot?.fineTiers)
        ? trip.cancellation_policy_snapshot.fineTiers.map((t: any) => ({
            daysBeforeDeparture: Number(t.daysBeforeDeparture || 0),
            penaltyPct: Number(t.finePct ?? t.penaltyPct ?? 0),
          }))
        : Array.isArray(trip.tariff_rules?.fine_schedule)
          ? trip.tariff_rules.fine_schedule
          : [],
      requiredDocuments: [
        "Documento de Identificação Oficial com foto (RG ou Passaporte)",
        "Voucher de Hospedagem e Localizador Aéreo",
        "Seguro Viagem ativo",
      ],
    }),
    [trip, hotel, agency, passengers, confirmationItems, id]
  );

  // Ficha Canônica de Anamnese & Acessibilidade PCD (Zero-Trust Anti-Fraude)
  const leadAnamnesis: PaxAnamnesisDTO = useMemo(() => {
    const meta = (leadPassenger?.metadata as Record<string, any>) || {};
    return {
      paxId: leadPassenger?.id || "00000000-0000-0000-0000-000000000000",
      tripId: trip.id || id,
      fullName: leadPassenger?.full_name || trip.client_name || "Passageiro Principal",
      documentType: (meta.document_type as any) || (leadPassenger?.cpf ? "cpf" : "rg"),
      documentNumber: leadPassenger?.cpf || meta.document_number || "Não Informado",
      birthDate: leadPassenger?.birth_date || meta.birth_date || "",
      nationality: meta.nationality || "BRA",
      pcdAssistanceCodes: (meta.pcd_assistance_codes as any) || ["NONE"],
      requiresCompanion: Boolean(meta.requires_companion),
      medicalClearanceRequired: Boolean(meta.medical_clearance_required),
      dietaryRestrictions: (meta.dietary_restrictions as any) || ["standard"],
      allergiesNotes: meta.allergies_notes || null,
      emergencyContact: meta.emergency_contact || {
        name: agency.name || "Central de Atendimento",
        phone: agency.phone || "",
        relationship: "Agência Emissora",
      },
      documentStatus: (meta.document_status as any) || "agent_homologated",
      ocrConfidenceScore: meta.ocr_confidence_score ?? null,
      appleWalletPassUrl: meta.apple_wallet_pass_url || null,
      googleWalletPassUrl: meta.google_wallet_pass_url || null,
      updatedAt: leadPassenger?.updated_at || new Date().toISOString(),
    };
  }, [leadPassenger, trip, id, agency]);

  // Documentos Oficiais Reais da Viagem (contratos, documentos oficiais e vouchers reais — B.33)
  const documentsList = useMemo(() => {
    const items: Array<{
      id: string;
      categoryLabel: string;
      title: string;
      code: string;
      fileName: string;
      fileUrl: string | null;
    }> = [];

    if (Array.isArray(officialDocuments) && officialDocuments.length > 0) {
      for (const doc of officialDocuments) {
        items.push({
          id: doc.id,
          categoryLabel:
            doc.doc_category === "operator_confirmation"
              ? "Confirmação Oficial da Operadora"
              : doc.doc_category === "signed_contract"
                ? "Contrato de Prestação de Serviços"
                : doc.doc_category === "payment_receipt"
                  ? "Recibo Financeiro"
                  : doc.doc_category === "hotel_voucher"
                    ? "Voucher de Hospedagem"
                    : doc.doc_category === "flight_eticket"
                      ? "Bilhete Aéreo (E-Ticket)"
                      : doc.doc_category === "insurance_policy"
                        ? "Apólice de Seguro Viagem"
                        : "Documento de Viagem",
          title: doc.title || `Documento #${String(doc.id).slice(0, 8)}`,
          code: doc.reservation_code || tripContext.reservationCode,
          fileName: doc.original_pdf_url?.split("/").pop() || `${doc.title || "documento"}.pdf`,
          fileUrl: doc.original_pdf_url || null,
        });
      }
    }

    if (dossier.contract?.public_token) {
      const isSigned =
        dossier.contract.status === "signed" || dossier.contract.status === "completed";
      items.push({
        id: `contract-${dossier.contract.id}`,
        categoryLabel: isSigned ? "Contrato Digital Assinado" : "Contrato Pendente de Assinatura",
        title: dossier.contract.contract_title || `Contrato #${tripContext.reservationCode}`,
        code: tripContext.reservationCode,
        fileName: `contrato-${tripContext.reservationCode}.pdf`,
        fileUrl: `/contrato/${dossier.contract.public_token}`,
      });
    }

    if (Array.isArray(vouchers)) {
      for (const v of vouchers) {
        if (!v?.public_token) continue;
        items.push({
          id: `voucher-${v.id}`,
          categoryLabel: "Voucher Oficial da Viagem",
          title: v.title || `Voucher #${v.voucher_number || tripContext.reservationCode}`,
          code: v.voucher_number || tripContext.reservationCode,
          fileName: `voucher-${v.voucher_number || v.id}.pdf`,
          fileUrl: `/voucher/${v.public_token}`,
        });
      }
    }

    return items;
  }, [officialDocuments, dossier.contract, vouchers, tripContext]);

  // Roteiro Real ou Derivado com Base no Destino e Datas
  const itineraryDays = useMemo(() => {
    if (trip.itinerary && Array.isArray(trip.itinerary) && trip.itinerary.length > 0) {
      return trip.itinerary.map((dayItem: any, idx: number) => ({
        dayIndex: dayItem.day || dayItem.day_number || idx + 1,
        dateFormatted: dayItem.date || `Dia ${dayItem.day || dayItem.day_number || idx + 1}`,
        title: dayItem.title || `Roteiro do Dia ${idx + 1}`,
        summary: dayItem.description || dayItem.summary || "",
        location: dayItem.location || dayItem.city || "",
        images: Array.isArray(dayItem.images)
          ? dayItem.images.filter(Boolean)
          : dayItem.image_url
            ? [dayItem.image_url]
            : [],
        media: Array.isArray(dayItem.media) ? dayItem.media : [],
        video_url: dayItem.video_url || null,
        object_position: dayItem.object_position || "center center",
        image_scale: typeof dayItem.image_scale === "number" ? dayItem.image_scale : 1,
        meals: Array.isArray(dayItem.meals)
          ? dayItem.meals
          : Array.isArray(dayItem.included_meals)
            ? dayItem.included_meals
            : [],
        tags: dayItem.tags || [],
        timeline: (dayItem.activities || []).map((act: any) => ({
          time: act.time || "09:00",
          title: act.title || act.name,
          category: act.category || "activity",
          description: act.description || "",
        })),
      }));
    }
    return [];
  }, [trip]);
  // Paradas Técnicas e Pontos de Embarque Rodoviários (Excursões e Viagens Terrestres)
  const roadStops = useMemo(() => {
    if (Array.isArray(trip?.technical_stops) && trip.technical_stops.length > 0) {
      return trip.technical_stops;
    }
    if (Array.isArray(trip?.boarding_points) && trip.boarding_points.length > 0) {
      return trip.boarding_points.map((p: any) => ({
        location: p.location || p.city || p.name,
        time: p.time || p.scheduled_time || "06:00",
        durationText: p.durationText || "Embarque de passageiros",
        type: "boarding",
      }));
    }
    if (Array.isArray(trip?.transfers) && trip.transfers.length > 0) {
      return trip.transfers
        .filter((tr: any) => tr.pickup || tr.pickup_location || tr.route || tr.description)
        .map((tr: any) => ({
          location:
            tr.route ||
            [tr.pickup || tr.pickup_location, tr.dropoff || tr.dropoff_location]
              .filter(Boolean)
              .join(" → ") ||
            tr.description ||
            "Transporte Rodoviário",
          time: tr.pickup_time || tr.time || tr.date || tr.service_date || "Horário programado",
          durationText: [tr.vehicle || tr.type, tr.dropoff_time ? `Chegada: ${tr.dropoff_time}` : "", tr.notes]
            .filter(Boolean)
            .join(" • ") || "Transfer / Transporte confirmado",
          type: "boarding",
        }));
    }
    return [];
  }, [trip]);

  // Gestão de Boletos Reais e Auto-Match OCR
  const [selectedPaymentChannel, setSelectedPaymentChannel] = useState<PaymentChannelType>("agency_pix");
  const [installments, setInstallments] = useState<TripInstallmentBoletoDTO[]>(() => {
    if (boletos && boletos.length > 0) {
      return boletos.map((b: any) => ({
        id: b.id,
        tripId: b.trip_id,
        installmentNumber: b.installment_number,
        totalInstallments: b.total_installments,
        dueDate: b.due_date,
        amountCents: b.amount_cents,
        currency: b.currency || "BRL",
        operatorSlug: b.operator_slug,
        paymentChannel: b.payment_channel,
        boletoPdfUrl: b.boleto_pdf_url,
        digitableLine: b.digitable_line,
        pixCopiaECola: b.pix_copia_e_cola,
        externalPaymentLink: b.external_payment_link,
        status: b.status,
        receiptFileUrl: b.receipt_file_url,
        ocrExtractedAmountCents: b.ocr_extracted_amount_cents,
        ocrExtractedDate: b.ocr_extracted_date,
        ocrExtractedPayer: b.ocr_extracted_payer,
        ocrMatchConfidence: b.ocr_match_confidence,
      }));
    }
    const rawFinancialInsts = Array.isArray((trip as any).financial_details?.installments)
      ? (trip as any).financial_details.installments
      : [];
    if (rawFinancialInsts.length > 0) {
      return rawFinancialInsts.map((inst: any, idx: number) => ({
        id: String(inst.id || `inst-${idx + 1}`),
        tripId: trip.id,
        installmentNumber: Number(inst.installment_number || inst.number || idx + 1),
        totalInstallments: Number(inst.total_installments || rawFinancialInsts.length),
        dueDate: String(inst.due_date || trip.travel_start_date || new Date().toISOString().slice(0, 10)),
        amountCents: Number(inst.amount_cents || 0),
        currency: trip.currency || "BRL",
        operatorSlug: "agency_direct",
        paymentChannel: "agency_pix",
        boletoPdfUrl: inst.boleto_pdf_url || null,
        digitableLine: inst.digitable_line || null,
        pixCopiaECola: inst.pix_copia_e_cola || null,
        externalPaymentLink: inst.external_payment_link || null,
        status: inst.status === "paid" || inst.status === "reconciled" ? "reconciled" : "pending",
        receiptFileUrl: inst.receipt_url || inst.receipt_file_url || null,
        ocrExtractedAmountCents: null,
        ocrExtractedDate: null,
        ocrExtractedPayer: null,
        ocrMatchConfidence: null,
      }));
    }
    return [];
  });

  const [declaredReceiptAmount, setDeclaredReceiptAmount] = useState(() =>
    ((installments[0]?.amountCents || 0) / 100).toFixed(2)
  );

  const paymentGuidance = useMemo(
    () => getOperatorPaymentGuidance(selectedPaymentChannel, tripContext.operatorName),
    [selectedPaymentChannel, tripContext.operatorName]
  );

  const handleReceiptFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setIsUploadingReceipt(true);
    try {
      const base64Data = await readFileAsDataUrl(file);
      const uploaded = await uploadTravelerTripAttachment({
        data: {
          tripId: trip.id,
          kind: "receipt",
          fileName: file.name,
          fileType: file.type || "application/pdf",
          base64Data,
          portalToken: portalToken || null,
        },
      });

      const amountCents = parseReaisToCents(declaredReceiptAmount, true) ?? 0;
      const todayIso = new Date().toISOString().slice(0, 10);
      const match = await submitAndAutoMatchCustomerReceiptFn({
        data: {
          tripId: trip.id,
          receiptFileUrl: uploaded.url,
          ocrAmountCents: amountCents,
          ocrPaymentDate: todayIso,
          ocrPayerName: leadPayerName,
          installments,
          portalToken: portalToken || null,
        },
      });

      if (match.matchedInstallmentId) {
        setInstallments((prev) =>
          prev.map((inst) =>
            inst.id === match.matchedInstallmentId
              ? {
                  ...inst,
                  status: match.newStatus,
                  receiptFileUrl: uploaded.url,
                  ocrExtractedAmountCents: amountCents,
                  ocrExtractedDate: todayIso,
                  ocrMatchConfidence: match.confidence,
                }
              : inst,
          ),
        );
        toast.success(match.explanationPt);
      } else {
        toast.info(match.explanationPt);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar comprovante financeiro.");
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const handleUploadGroupMemory = async (file: File | undefined) => {
    if (!file) return;
    setIsUploadingGroupMedia(true);
    try {
      const base64Data = await readFileAsDataUrl(file);
      const isVideo = (file.type || "").startsWith("video/");
      const uploaded = await uploadTravelerTripAttachment({
        data: {
          tripId: trip.id,
          kind: "group_memory",
          fileName: file.name,
          fileType: file.type || (isVideo ? "video/mp4" : "image/jpeg"),
          base64Data,
          portalToken: portalToken || null,
        },
      });
      const saved = await addTripGroupMemoryMedia({
        data: {
          tripId: trip.id,
          url: uploaded.url,
          mediaType: isVideo ? "video" : "image",
          caption: file.name.replace(/\.[^.]+$/, ""),
          portalToken: portalToken || null,
        },
      });
      if (Array.isArray(saved.album)) {
        setGroupAlbumItems(
          saved.album.map((item: any) => ({
            id: String(item.id),
            url: String(item.url),
            mediaType: item.type === "video" ? "video" : "image",
            caption: item.caption || null,
            uploadedAt: item.created_at || undefined,
          })),
        );
      }
      toast.success("Mídia publicada no álbum coletivo da viagem.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao publicar foto ou vídeo.");
    } finally {
      setIsUploadingGroupMedia(false);
    }
  };

  // Copilot Grounded da Viagem
  const [copilotInput, setCopilotInput] = useState("");
  const [copilotMessages, setCopilotMessages] = useState<
    Array<{
      role: "user" | "assistant";
      content: string;
      citations?: string[];
      actions?: Array<{ label: string; actionKey: string }>;
    }>
  >(() => {
    const initial = answerTripCopilotGroundedQuestion("resumo geral", tripContext);
    return [
      {
        role: "assistant",
        content: initial.answerPt,
        citations: initial.citations,
        actions: initial.suggestedActions,
      },
    ];
  });

  const handleAskCopilot = async (questionText?: string) => {
    const q = (questionText ?? copilotInput).trim();
    if (!q || isAskingCopilot) return;
    if (!questionText) setCopilotInput("");
    setCopilotMessages((prev) => [...prev, { role: "user", content: q }]);
    setIsAskingCopilot(true);
    try {
      const aiRes = await askTripCopilotAiFn({
        data: { tripId: trip.id, question: q, portalToken: portalToken || null },
      }).catch(() => null);
      if (aiRes?.usedAi && aiRes.answer) {
        setCopilotMessages((prev) => [
          ...prev,
          { role: "assistant", content: aiRes.answer, citations: ["Dossiê Oficial da Viagem · IA"] },
        ]);
      } else {
        const reply = answerTripCopilotGroundedQuestion(q, tripContext);
        setCopilotMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: reply.answerPt,
            citations: reply.citations,
            actions: reply.suggestedActions,
          },
        ]);
      }
    } finally {
      setIsAskingCopilot(false);
    }
  };

  // Abertura de Chamado Emergencial Real
  const handleCreateSupportTicket = async () => {
    if (!supportSummary.trim()) {
      toast.error("Informe a descrição do ocorrido.");
      return;
    }
    setIsSubmittingSupport(true);
    try {
      const incidentTypeMap: Record<typeof supportCategory, "flight_change" | "hotel_issue" | "transfer_delay" | "visa_issue" | "other"> = {
        flight: "flight_change",
        hotel: "hotel_issue",
        transfer: "transfer_delay",
        health: "other",
        document: "visa_issue",
        general: "other",
      };
      const priorityMap: Record<typeof supportUrgency, "low" | "normal" | "high" | "urgent"> = {
        low: "low",
        medium: "normal",
        high: "high",
        critical: "urgent",
      };
      const createdIncident = await createTourismIncident({
        data: {
          store_id: trip.store_id,
          trip_id: trip.id,
          incident_type: incidentTypeMap[supportCategory] || "other",
          priority: priorityMap[supportUrgency] || "normal",
          passenger_name: leadPayerName,
          booking_reference: tripContext.reservationCode,
          description: supportSummary.trim(),
          portalToken: portalToken || null,
        },
      });
      if (createdIncident) {
        setIncidentsState((prev) => [createdIncident, ...prev]);
      }
      toast.success("Chamado de suporte registrado. O plantão da agência foi notificado!");
      setSupportModalOpen(false);
      setSupportSummary("");
    } catch (err: any) {
      toast.error("Erro ao registrar chamado: " + err.message);
    } finally {
      setIsSubmittingSupport(false);
    }
  };

  // Aceite de Reacomodação de Voo
  const handleAcceptReaccommodation = async (caseId: string) => {
    try {
      await updateChangeCaseWorkflow({
        data: {
          id: caseId,
          workflow_status: "client_accepted",
          internal_notes: "Aprovado pelo passageiro via portal do viajante",
          portalToken: portalToken || null,
        },
      });
      await router.invalidate();
      toast.success("Reacomodação de voo aprovada com sucesso! O bilhete será reemitido.");
    } catch (err: any) {
      toast.error("Erro ao aprovar reacomodação: " + err.message);
    }
  };

  const totalPaidCents = installments
    .filter((i) => i.status === "reconciled")
    .reduce((acc, i) => acc + i.amountCents, 0);
  const installmentsSumCents = installments.reduce((acc, i) => acc + i.amountCents, 0);
  const totalTripCents =
    installmentsSumCents > 0
      ? installmentsSumCents
      : Number(trip.total_cents || trip.financial_details?.total_amount_cents || 0);
  const pendingCents = Math.max(0, installmentsSumCents > 0 ? totalTripCents - totalPaidCents : 0);

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col items-center pb-24 pb-safe">
      {/* Cabeçalho Canônico Bidirecional */}
      <div className="w-full bg-card text-card-foreground py-6 px-4 sm:px-6 border-b border-border">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 -ml-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Link to="/conta/viagens">
                  <ArrowLeft className="size-4" />
                  <span>Minhas Viagens</span>
                </Link>
              </Button>
              <Badge variant="secondary" className="text-xs font-mono">
                Reserva #{tripContext.reservationCode}
              </Badge>
              <Badge variant="outline" className="text-xs">
                {tripContext.operatorName}
              </Badge>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground break-words">
              {tripContext.destination} · {tripContext.hotelName}
            </h1>
            <p className="text-muted-foreground text-xs sm:text-sm">
              Embarque: {tripContext.travelStartDate} a {tripContext.travelEndDate} ·{" "}
              {tripContext.roomDescription}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="h-11 px-4 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{trip.status === "confirmed" ? "Viagem Confirmada & Emitida" : "Em Andamento"}</span>
            </span>

            <Button
              type="button"
              variant="outline"
              onClick={() => {
                downloadTripIcsFile({
                  reservationCode: tripContext.reservationCode,
                  destination: tripContext.destination,
                  operatorName: tripContext.operatorName,
                  travelStartDate: tripContext.travelStartDate,
                  travelEndDate: tripContext.travelEndDate,
                  flights: tripContext.flights,
                  hotel: {
                    hotelName: tripContext.hotelName,
                    hotelAddress: tripContext.hotelAddress,
                    confirmationId: tripContext.hotelConfirmationId || tripContext.reservationCode,
                    mealPlan: tripContext.mealPlan,
                  },
                });
                toast.success("Arquivo de calendário (.ics) gerado! Abra o arquivo para adicionar à sua agenda.");
              }}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Exportar voos e check-in para Google Calendar, Apple Calendar ou Outlook"
            >
              <Calendar className="size-4 text-primary" />
              <span>Adicionar ao Calendário</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => setSupportModalOpen(true)}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <LifeBuoy className="size-4 text-warning-strong" />
              <span>Plantão & Suporte</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Alerta de Reacomodação de Voo Pendente (Múltiplas Opções + Reembolso ANAC/Voluntário) */}
      {flightChanges && flightChanges.length > 0 && (
        <div className="max-w-5xl w-full px-4 sm:px-6 pt-4">
          <FlightReaccommodationComparator
            flightChanges={flightChanges}
            originalFlights={trip.flights}
            totalPackageCents={totalTripCents}
            departureDate={trip.travel_start_date}
            issuedAt={trip.created_at}
            agencyPenaltyPct={trip.tariff_rules?.agency_penalty_pct ?? 30}
          />
        </div>
      )}

      {/* Régua Horizontal Contínua de Abas (Invariante B.39) */}
      <div className="max-w-5xl w-full px-4 sm:px-6 pt-4">
        <div className="tab-list flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar pb-2 border-b border-border">
          {[
            { id: "resumo", label: "Resumo & Documentos", icon: FileText },
            ...(!(trip as any).portal_content?.visibility?.hide_vouchers
              ? [{ id: "vouchers", label: "Voucher Rápido", icon: Ticket }]
              : []),
            ...(!(trip as any).portal_content?.visibility?.hide_visas
              ? [{ id: "vistos", label: "Vistos & Embarque", icon: ShieldCheck }]
              : []),
            ...(!(trip as any).portal_content?.visibility?.hide_pre_boarding
              ? [{ id: "pre_embarque", label: "Guia de Embarque", icon: Calendar }]
              : []),
            ...(!(trip as any).portal_content?.visibility?.hide_itinerary
              ? [{ id: "roteiro", label: "O que fazer no destino", icon: Compass }]
              : []),
            { id: "politicas", label: "Políticas & Prazos", icon: ShieldAlert },
            ...(!(trip as any).portal_content?.visibility?.hide_financial &&
            (installments.length > 0 || Boolean(trip.financial_details) || totalTripCents > 0)
              ? [{ id: "financeiro", label: "Financeiro & Recibo", icon: CreditCard }]
              : []),
            ...(!(trip as any).portal_content?.visibility?.hide_group_album
              ? [{ id: "grupo", label: "Minhas Memórias & Grupo", icon: MessageSquare }]
              : []),
            { id: "copilot", label: "Assistente da Viagem", icon: MessageSquare },
            ...(!(trip as any).portal_content?.visibility?.hide_support
              ? [{ id: "emergencia", label: "Tickets & Emergência", icon: PhoneCall }]
              : []),
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as PortalTabKey)}
                className={`h-11 min-h-11 px-4 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/50 text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Conteúdo das Abas */}
        <div className="py-6 space-y-6">
          {/* ABA: VOUCHER RÁPIDO (QR CODE, PNR & ABERTURA IMEDIATA) */}
          {activeTab === "vouchers" && (
            <div className="space-y-4">
              <div className="p-5 rounded-xl border border-border bg-card space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                      <Ticket className="size-4 text-primary" />
                      <span>Vouchers Oficiais & Acesso Rápido</span>
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Apresente o QR Code ou localizador no check-in do aeroporto, hotel ou receptivo.
                    </p>
                  </div>
                  <Badge variant="secondary" className="font-mono text-xs">
                    Reserva #{tripContext.reservationCode}
                  </Badge>
                </div>

                {Array.isArray(vouchers) && vouchers.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {vouchers.map((v: any, vIdx: number) => {
                      const code = v.voucher_code || v.voucher_number || tripContext.reservationCode;
                      const qrUri = code ? generateQrCodeDataUri(String(code)) : "";
                      const vHref = v.public_token ? `/voucher/${v.public_token}` : null;
                      return (
                        <div key={v.id || vIdx} className="p-4 rounded-xl border border-border/80 bg-muted/20 flex flex-col sm:flex-row items-center gap-4">
                          {qrUri && (
                            <div className="size-24 rounded-lg bg-background border border-border p-2 shrink-0 flex items-center justify-center">
                              <img src={qrUri} alt={`QR ${code}`} className="size-full object-contain" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0 space-y-2 w-full">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-foreground truncate">
                                {v.title || `Voucher #${code}`}
                              </span>
                              <Badge variant="outline" className="text-2xs shrink-0">
                                {v.status || "Emitido"}
                              </Badge>
                            </div>
                            <div className="text-xs text-muted-foreground font-mono">
                              Código: <strong className="text-foreground">{code}</strong>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {vHref && (
                                <Button asChild size="sm" className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2">
                                  <a href={vHref} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="size-3.5" />
                                    <span>Abrir Voucher</span>
                                  </a>
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  navigator.clipboard.writeText(String(code));
                                  toast.success("Código copiado!");
                                }}
                                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                              >
                                <Copy className="size-3.5" />
                                <span>Copiar</span>
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-6 rounded-xl border border-dashed border-border text-center space-y-2">
                    <QrCode className="size-8 text-muted-foreground mx-auto" />
                    <p className="text-sm font-semibold text-foreground">Vouchers em processamento pela agência</p>
                    <p className="text-xs text-muted-foreground">
                      Assim que os localizadores forem liberados, eles aparecerão aqui automaticamente.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ABA: VISTOS, DOCUMENTOS EXIGIDOS (OCR) & EMBARQUE AO VIVO */}
          {activeTab === "vistos" && (
            <div className="space-y-6">
              {/* Sincronização com Embarques */}
              <div className="p-5 rounded-xl border border-border bg-card space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                      <Plane className="size-4 text-primary" />
                      <span>Status de Embarque em Tempo Real</span>
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Sincronizado diretamente com o painel operacional de Embarques da agência.
                    </p>
                  </div>
                  <Badge variant="secondary" className="text-xs font-bold">
                    {dossier?.boardingCard?.stage === "vouchers_ready"
                      ? "Vouchers Emitidos"
                      : dossier?.boardingCard?.stage === "checkin_48h"
                        ? "Check-in Aberto (48h)"
                        : dossier?.boardingCard?.stage === "traveling"
                          ? "Em Viagem"
                          : dossier?.boardingCard?.stage === "post_trip"
                            ? "Concluída / Pós-Viagem"
                            : "Reserva Confirmada"}
                  </Badge>
                </div>

                {boardingChecklistState.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {boardingChecklistState.map((chk: any) => (
                      <button
                        key={chk.id}
                        type="button"
                        onClick={async () => {
                          const nextVal = !chk.is_completed;
                          setBoardingChecklistState((prev) =>
                            prev.map((item) => (item.id === chk.id ? { ...item, is_completed: nextVal } : item)),
                          );
                          try {
                            await toggleTravelerBoardingChecklistItemFn({
                              data: {
                                tripId: trip.id,
                                itemId: chk.id,
                                isCompleted: nextVal,
                                portalToken: portalToken || null,
                              },
                            });
                            toast.success(nextVal ? "Item marcado como concluído!" : "Item desmarcado.");
                          } catch (err: any) {
                            setBoardingChecklistState((prev) =>
                              prev.map((item) => (item.id === chk.id ? { ...item, is_completed: !nextVal } : item)),
                            );
                            toast.error(err?.message || "Não foi possível atualizar item.");
                          }
                        }}
                        className="p-3 rounded-lg border border-border/70 bg-muted/20 hover:bg-muted/40 flex items-center justify-between gap-3 text-left min-h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CheckCircle2
                            className={`size-4 shrink-0 ${chk.is_completed ? "text-emerald-500" : "text-muted-foreground/50"}`}
                          />
                          <span className={`text-xs font-semibold break-words ${chk.is_completed ? "line-through text-muted-foreground" : "text-foreground"}`}>
                            {chk.label}
                          </span>
                        </div>
                        <Badge variant={chk.is_completed ? "secondary" : "outline"} className="text-2xs shrink-0">
                          {chk.is_completed ? "Concluído" : "Pendente"}
                        </Badge>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Vistos Consulares Vinculados */}
              {Array.isArray(dossier?.visas) && dossier.visas.length > 0 && (
                <div className="p-5 rounded-xl border border-border bg-card space-y-3">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <FileCheck2 className="size-4 text-primary" />
                    <span>Processos de Visto Consular ({dossier.visas.length})</span>
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {dossier.visas.map((visa: any) => {
                      const isIssued = visa.status === "aprovado" || visa.status === "entregue";
                      return (
                        <div key={visa.id} className="p-4 rounded-xl border border-border/80 bg-muted/20 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-foreground">{visa.country} · {visa.visa_category}</span>
                            <Badge variant={isIssued ? "secondary" : "outline"}>
                              {isIssued ? "Visto Emitido" : visa.status?.replace(/_/g, " ") || "Em andamento"}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground">Titular: {visa.client_name}</p>
                          {visa.expected_date && (
                            <p className="text-muted-foreground font-mono">Previsão: {new Date(visa.expected_date).toLocaleDateString("pt-BR")}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Requisitos & Envio com OCR */}
              <div className="p-5 rounded-xl border border-border bg-card space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <ShieldCheck className="size-4 text-primary" />
                    <span>Documentos Exigidos & Leitura Inteligente (OCR)</span>
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Envie passaporte, visto emitido ou comprovante de vacina. O sistema lê automaticamente os dados do documento.
                  </p>
                </div>

                {proceduresState.filter((p) => p.enabled !== false).length > 0 ? (
                  <div className="space-y-3">
                    {proceduresState
                      .filter((p) => p.enabled !== false)
                      .map((proc: any) => {
                        const isDone = proc.status === "concluido" || proc.status === "visto_emitido";
                        return (
                          <div key={proc.id} className="p-4 rounded-xl border border-border/80 bg-muted/20 space-y-3 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-sm text-foreground">{proc.title}</span>
                              <Badge variant={isDone ? "secondary" : "outline"}>
                                {proc.status === "visto_emitido"
                                  ? "Visto Emitido"
                                  : proc.status === "concluido"
                                    ? "Concluído"
                                    : proc.status === "em_analise"
                                      ? "Em Análise"
                                      : "Pendente"}
                              </Badge>
                            </div>
                            {proc.instructions && (
                              <p className="text-muted-foreground leading-relaxed">{proc.instructions}</p>
                            )}
                            {proc.ocr_data && (
                              <div className="p-3 rounded-lg bg-background border border-border/70 space-y-1 text-2xs text-foreground">
                                <div className="font-mono">
                                  Dados OCR: {proc.ocr_data.full_name || ""} {proc.ocr_data.document_number ? `· Doc ${proc.ocr_data.document_number}` : ""} {(proc.ocr_data.document_expiry || proc.ocr_data.expiry_date) ? `· Validade ${proc.ocr_data.document_expiry || proc.ocr_data.expiry_date}` : ""}
                                </div>
                                {proc.ocr_data.ocr_validation?.message && (
                                  <div className={`font-semibold ${proc.ocr_data.ocr_validation.status === "expired" ? "text-destructive" : proc.ocr_data.ocr_validation.status === "warning_6m" ? "text-warning-strong" : "text-emerald-600"}`}>
                                    {proc.ocr_data.ocr_validation.message}
                                  </div>
                                )}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="h-11 min-h-11 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                                <ScanLine className="size-4" />
                                <span>{uploadingProcId === proc.id ? "Processando OCR..." : "Enviar Anexo + OCR"}</span>
                                <input
                                  type="file"
                                  accept="image/*,application/pdf"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    setUploadingProcId(proc.id);
                                    try {
                                      const dataUrl = await readFileAsDataUrl(file);
                                      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] || "" : dataUrl;
                                      const [uploaded, ocrRes] = await Promise.all([
                                        uploadTravelerTripAttachment({
                                          data: {
                                            tripId: trip.id,
                                            kind: "document",
                                            fileName: file.name,
                                            fileType: file.type || "application/pdf",
                                            base64Data: dataUrl,
                                            portalToken: portalToken || null,
                                          },
                                        }),
                                        extractIdentityDocumentOcr({
                                          data: {
                                            base64,
                                            mimeType: file.type || "image/jpeg",
                                            fileName: file.name,
                                            tripId: trip.id,
                                            portalToken: portalToken || null,
                                          },
                                        }).catch(() => null),
                                      ]);
                                      const res = await submitTravelerProcedureAttachmentFn({
                                        data: {
                                          tripId: trip.id,
                                          procedureId: proc.id,
                                          proofUrl: uploaded.url,
                                          ocrData: ocrRes || undefined,
                                          portalToken: portalToken || null,
                                        },
                                      });
                                      setProceduresState(res.procedures || []);
                                      toast.success("Documento enviado e analisado com sucesso!");
                                    } catch (err: any) {
                                      toast.error(err?.message || "Erro ao enviar documento.");
                                    } finally {
                                      setUploadingProcId(null);
                                    }
                                  }}
                                />
                              </label>
                              {toSafeHref(proc.proof_url) && (
                                <Button asChild variant="outline" size="sm" className="h-11 min-h-11 px-3 rounded-lg text-xs">
                                  <a href={toSafeHref(proc.proof_url)!} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="size-3.5 mr-2" />
                                    <span>Ver Anexo</span>
                                  </a>
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Nenhum requisito documental pendente foi ativado pela agência para esta viagem.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ABA 1: RESUMO EM SQUIRCLES PADRONIZADOS */}
          {activeTab === "resumo" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Voos Confirmados (Renderizado estritamente quando há voos reais - Invariante B.33) */}
                {tripContext.flights.length > 0 && tripContext.flights.some((f) => f.flightNumber || f.pnr) && (
                  <div className="p-5 rounded-xl border border-border bg-card space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-foreground font-bold text-sm">
                        <Plane className="size-4 shrink-0 text-sky-500" />
                        <span>Passagens Aéreas Confirmadas</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="text-xs font-mono font-bold">
                          {tripContext.flights.find((f) => f.pnr)?.pnr
                            ? `Código: ${tripContext.flights.find((f) => f.pnr)?.pnr}`
                            : "Localizador em emissão"}
                        </Badge>
                        <SectionPolicyInfoButton
                          label="Tarifas e Políticas Aéreas"
                          onClick={() =>
                            setActivePolicyModal({
                              category: "flight",
                              title: "Regras Tarifárias e Políticas Aéreas",
                              subtitle: `Trechos confirmados · ${tripContext.destination}`,
                              summaryText:
                                trip.tariff_rules?.air_policies ||
                                (trip.flights || []).map((f: any) => f.fare_rules).filter(Boolean).join("\n\n") ||
                                trip.tariff_rules?.cancellation_penalty ||
                                tripContext.cancellationRulesText,
                              fullText: trip.tariff_rules?.general_operator_policies || null,
                              baggageRules:
                                trip.tariff_rules?.baggage_rules ||
                                (trip.flights || []).map((f: any) => f.baggage).filter(Boolean).join(" · ") ||
                                null,
                              penaltyTiers: trip.tariff_rules?.penalty_tiers || null,
                              totalPackageCents: totalTripCents,
                              departureDate: trip.travel_start_date,
                              issuedAt: trip.created_at,
                              cancellationDeadline: trip.tariff_rules?.cancellation_deadline || null,
                              agencyPenaltyPct: trip.tariff_rules?.agency_penalty_pct ?? 30,
                            })
                          }
                        />
                      </div>
                    </div>

                    <div className="divide-y divide-border/60">
                      {tripContext.flights.map((fl, idx) => (
                        <div
                          key={idx}
                          className="py-3 first:pt-0 last:pb-0 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between font-bold text-foreground">
                            <span>
                              {fl.direction === "ida" ? "Voo de Ida" : "Voo de Volta"} · {fl.airline} {fl.flightNumber}
                            </span>
                            <span className="font-mono text-primary font-bold">
                              {fl.originIata} {fl.departureTime} → {fl.destinationIata} {fl.arrivalTime}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-muted-foreground pt-1">
                            <span>Bagagem: Mala de mão ({fl.handBaggageKg}kg) + {fl.checkedBaggageCount} despachada (23kg)</span>
                            {fl.pnr && (
                              <span className="text-emerald-600 font-semibold font-mono">Confirmado</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Destaque Editorial da Viagem (Capa + Nota de Boas-Vindas da Agência) */}
                {(() => {
                  const portalContent = ((trip as any).portal_content && typeof (trip as any).portal_content === "object")
                    ? (trip as any).portal_content
                    : {};
                  const coverUrl = trip.cover_image_url || null;
                  const welcomeNote = portalContent.welcome_note || null;
                  const portalMedia = normalizeEntityMediaList({ media: portalContent.portal_media });
                  const portalTips = Array.isArray(portalContent.portal_tips) ? portalContent.portal_tips : [];
                  if (!coverUrl && !welcomeNote && portalMedia.length === 0 && portalTips.length === 0) return null;
                  return (
                    <div className="md:col-span-2 rounded-xl border border-border bg-card overflow-hidden">
                      {coverUrl && (
                        <div className="h-48 sm:h-64 w-full overflow-hidden bg-muted">
                          <img
                            src={coverUrl}
                            alt={tripContext.destination}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        </div>
                      )}
                      {(welcomeNote || portalMedia.length > 0 || portalTips.length > 0) && (
                        <div className="p-5 space-y-4">
                          {welcomeNote && (
                            <div className="space-y-1">
                              <span className="text-xs font-bold uppercase tracking-wider text-primary">
                                Orientações da {agency?.name || "Agência"}
                              </span>
                              <p className="text-sm text-foreground/90 whitespace-pre-line break-words leading-relaxed">
                                {welcomeNote}
                              </p>
                            </div>
                          )}

                          {portalMedia.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {portalMedia.map((m, mIdx) => (
                                <figure key={m.id || mIdx} className="rounded-lg overflow-hidden border border-border/70 bg-muted/20">
                                  {m.type === "video" ? (
                                    <video
                                      src={m.url}
                                      controls
                                      preload="metadata"
                                      className="w-full aspect-video object-cover bg-muted"
                                    />
                                  ) : (
                                    <div className="aspect-video w-full overflow-hidden">
                                      <img
                                        src={m.url}
                                        alt={m.caption || `${tripContext.destination} — Mídia ${mIdx + 1}`}
                                        className="w-full h-full object-cover"
                                        loading="lazy"
                                      />
                                    </div>
                                  )}
                                  {m.caption && (
                                    <figcaption className="px-3 py-2 text-xs text-muted-foreground truncate">
                                      {m.caption}
                                    </figcaption>
                                  )}
                                </figure>
                              ))}
                            </div>
                          )}

                          {portalTips.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {portalTips.map((tip: any, tIdx: number) => (
                                <div key={tip.id || tIdx} className="p-3 rounded-lg border border-border/60 bg-muted/20 space-y-1 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-foreground">{tip.title}</span>
                                    {tip.category && (
                                      <Badge variant="outline" className="text-2xs uppercase">
                                        {tip.category}
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="text-muted-foreground whitespace-pre-line break-words leading-relaxed">
                                    {tip.description}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Hospedagens Confirmadas (Suporta Multi-Hotel / Split Stay com Galerias) */}
                {hasHotel && (
                  <div className="p-5 rounded-xl border border-border bg-card space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-foreground font-bold text-sm">
                        <Hotel className="size-4 shrink-0 text-rose-500" />
                        <span>
                          {hotelsList.length > 1 ? `Hospedagens Reservadas (${hotelsList.length})` : "Hospedagem Reservada"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {tripContext.hotelConfirmationId && (
                          <Badge variant="outline" className="text-xs font-mono">
                            Reserva: {tripContext.hotelConfirmationId}
                          </Badge>
                        )}
                        <SectionPolicyInfoButton
                          label="Políticas do Hotel"
                          onClick={() =>
                            setActivePolicyModal({
                              category: "hotel",
                              title: `Políticas de Hospedagem — ${hotel?.hotel_name || hotel?.name || "Hotel"}`,
                              subtitle: hotel?.address || hotel?.city || tripContext.destination,
                              summaryText:
                                hotel?.cancellation_policy ||
                                trip.tariff_rules?.hotel_policies ||
                                tripContext.cancellationRulesText,
                              fullText: [
                                hotel?.description,
                                hotel?.child_policy ? `Política de Crianças: ${hotel.child_policy}` : null,
                                hotel?.no_show_policy ? `No-Show: ${hotel.no_show_policy}` : null,
                                hotel?.general_policies,
                              ]
                                .filter(Boolean)
                                .join("\n\n") || null,
                              extraMeta: [
                                hotel?.checkin_time ? { label: "Horário Check-in", value: hotel.checkin_time } : null,
                                hotel?.checkout_time ? { label: "Horário Check-out", value: hotel.checkout_time } : null,
                                hotel?.phone ? { label: "Telefone do Hotel", value: hotel.phone } : null,
                                hotel?.meal_plan ? { label: "Regime", value: hotel.meal_plan } : null,
                              ].filter(Boolean) as Array<{ label: string; value: string }>,
                              penaltyTiers: trip.tariff_rules?.penalty_tiers || null,
                              totalPackageCents: totalTripCents,
                              departureDate: trip.travel_start_date,
                              issuedAt: trip.created_at,
                              cancellationDeadline: trip.tariff_rules?.cancellation_deadline || null,
                              agencyPenaltyPct: trip.tariff_rules?.agency_penalty_pct ?? 30,
                            })
                          }
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      {hotelsList.map((h: any, hIdx: number) => {
                        const hName = h.hotel_name || h.name || "Hospedagem";
                        const hMediaImages = Array.isArray(h.images) && h.images.length > 0
                          ? h.images.filter(Boolean)
                          : h.image_url
                            ? [h.image_url]
                            : [];
                        return (
                          <div key={h.id || hIdx} className="p-4 rounded-lg bg-muted/30 border border-border/70 space-y-2 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-bold text-foreground break-words">{hName}</p>
                              {(h.destination || h.city) && (
                                <Badge variant="outline" className="text-2xs">{h.destination || h.city}</Badge>
                              )}
                            </div>
                            {(h.address || h.city || h.destination) && (
                              <p className="text-muted-foreground break-words">
                                {h.address || h.city || h.destination}
                              </p>
                            )}
                            <div className="pt-1 border-t border-border/40 flex flex-wrap gap-2">
                              {(h.meal_plan || h.board_basis) && (
                                <Badge variant="secondary" className="text-xs">
                                  {h.meal_plan || h.board_basis}
                                </Badge>
                              )}
                              <Badge variant="outline" className="text-xs">
                                Entrada: {h.checkin_date || h.check_in || h.checkin || tripContext.travelStartDate} · Saída: {h.checkout_date || h.check_out || h.checkout || tripContext.travelEndDate}
                              </Badge>
                            </div>
                            {h.room_type && (
                              <p className="text-foreground/90 font-medium break-words pt-1">
                                Quarto — {h.room_type}
                              </p>
                            )}
                            {(hMediaImages.length > 0 || (Array.isArray(h.media) && h.media.length > 0)) && (
                              <ProposalHotelMediaGallery
                                images={hMediaImages}
                                media={h.media}
                                title={hName}
                                objectPosition={h.object_position}
                                scale={h.image_scale}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Traslados e Passeios Confirmados */}
                {((Array.isArray(trip.transfers) && trip.transfers.length > 0) ||
                  (Array.isArray(trip.tours) && trip.tours.length > 0)) && (
                  <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {Array.isArray(trip.transfers) && trip.transfers.length > 0 && (
                      <div className="p-5 rounded-xl border border-border bg-card space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-foreground">
                            Traslados e Receptivo ({trip.transfers.length})
                          </span>
                          <SectionPolicyInfoButton
                            label="Regras do Transfer"
                            onClick={() => {
                              const firstTr = trip.transfers[0] || {};
                              setActivePolicyModal({
                                category: "transfer",
                                title: "Políticas e Regras de Traslados",
                                subtitle: firstTr.supplier || "Receptivo Local",
                                summaryText:
                                  trip.tariff_rules?.transfer_tour_policies ||
                                  firstTr.observations ||
                                  tripContext.cancellationRulesText,
                                fullText: trip.transfers
                                  .map((t: any) => t.description || t.notes)
                                  .filter(Boolean)
                                  .join("\n\n") || null,
                                baggageRules: firstTr.baggage_rules || null,
                                included: firstTr.included || null,
                                notIncluded: firstTr.not_included || null,
                                whatToBring: firstTr.what_to_bring || null,
                                extraMeta: [
                                  firstTr.emergency_phone ? { label: "Plantão Receptivo", value: firstTr.emergency_phone } : null,
                                  firstTr.address ? { label: "Endereço Base", value: firstTr.address } : null,
                                ].filter(Boolean) as Array<{ label: string; value: string }>,
                                penaltyTiers: trip.tariff_rules?.penalty_tiers || null,
                                totalPackageCents: totalTripCents,
                                departureDate: trip.travel_start_date,
                                issuedAt: trip.created_at,
                                agencyPenaltyPct: trip.tariff_rules?.agency_penalty_pct ?? 30,
                              });
                            }}
                          />
                        </div>
                        <div className="space-y-2">
                          {trip.transfers.map((tr: any, tIdx: number) => (
                            <div key={tr.id || tIdx} className="p-3 rounded-lg bg-muted/30 border border-border/60 text-xs space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-foreground break-words">
                                  {resolveTransferDisplayTitle(tr, tIdx)}
                                </span>
                                <Badge variant="secondary" className="text-2xs shrink-0">
                                  {resolveTransferKindBadge(tr.kind || tr.type)}
                                </Badge>
                              </div>
                              <p className="text-muted-foreground">
                                {[tr.vehicle || tr.vehicle_type, tr.date, tr.pickup_time].filter(Boolean).join(" · ") || "Receptivo agendado"}
                              </p>
                              {tr.notes && <p className="text-muted-foreground/90">{tr.notes}</p>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {Array.isArray(trip.tours) && trip.tours.length > 0 && (
                      <div className="p-5 rounded-xl border border-border bg-card space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-foreground">
                            Passeios e Experiências ({trip.tours.length})
                          </span>
                          <SectionPolicyInfoButton
                            label="Regras e Detalhes"
                            onClick={() => {
                              const firstTour = trip.tours[0] || {};
                              setActivePolicyModal({
                                category: "tour",
                                title: "Detalhes e Políticas dos Passeios",
                                subtitle: `${trip.tours.length} passeio(s) / combo(s) vinculados`,
                                summaryText:
                                  trip.tariff_rules?.transfer_tour_policies ||
                                  firstTour.observations ||
                                  tripContext.cancellationRulesText,
                                fullText: trip.tours
                                  .map((t: any) =>
                                    [
                                      t.title,
                                      t.description,
                                      Array.isArray(t.options) && t.options.length > 0
                                        ? `Opções: ${t.options.join(" | ")}`
                                        : null,
                                      t.observations,
                                    ]
                                      .filter(Boolean)
                                      .join("\n"),
                                  )
                                  .join("\n\n") || null,
                                included: firstTour.included || null,
                                notIncluded: firstTour.not_included || null,
                                whatToBring: firstTour.what_to_bring || null,
                                penaltyTiers: trip.tariff_rules?.penalty_tiers || null,
                                totalPackageCents: totalTripCents,
                                departureDate: trip.travel_start_date,
                                issuedAt: trip.created_at,
                                agencyPenaltyPct: trip.tariff_rules?.agency_penalty_pct ?? 30,
                              });
                            }}
                          />
                        </div>
                        <div className="space-y-3">
                          {trip.tours.map((tu: any, tuIdx: number) => {
                            const tuImages = Array.isArray(tu.images) && tu.images.length > 0
                              ? tu.images.filter(Boolean)
                              : tu.image_url
                                ? [tu.image_url]
                                : [];
                            return (
                              <div key={tu.id || tuIdx} className="p-3 rounded-lg bg-muted/30 border border-border/60 text-xs space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-foreground break-words">
                                    {tu.title || tu.name || `Passeio ${tuIdx + 1}`}
                                  </span>
                                  <Badge variant="outline" className="text-2xs shrink-0">
                                    {tu.included === false ? "Opcional" : "Incluso"}
                                  </Badge>
                                </div>
                                {(tu.date || tu.duration) && (
                                  <p className="text-muted-foreground">
                                    {[tu.date, tu.duration].filter(Boolean).join(" · ")}
                                  </p>
                                )}
                                {tu.description && tu.description !== tu.title && (
                                  <p className="text-muted-foreground whitespace-pre-line break-words">{tu.description}</p>
                                )}
                                {(tuImages.length > 0 || (Array.isArray(tu.media) && tu.media.length > 0)) && (
                                  <ProposalHotelMediaGallery
                                    images={tuImages}
                                    media={tu.media}
                                    title={tu.title}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Sugestões de Serviços Complementares da Viagem (VOLL Image 5) */}
                <div className="md:col-span-2 p-4 rounded-xl border border-dashed border-border/80 bg-muted/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-foreground">
                    Complete seu itinerário com serviços adicionais:
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {!hasHotel && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          openAgencyWhatsApp(
                            `Olá! Gostaria de cotar opções de hotel para minha viagem a ${tripContext.destination}.`,
                          )
                        }
                        className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <Hotel className="size-4 mr-2 text-rose-500" />
                        <span>+ Adicionar Hotel</span>
                      </Button>
                    )}
                    {tripContext.flights.length === 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          openAgencyWhatsApp(
                            `Olá! Gostaria de cotar passagens aéreas para minha viagem a ${tripContext.destination}.`,
                          )
                        }
                        className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <Plane className="size-4 mr-2 text-sky-500" />
                        <span>+ Adicionar Voo</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        openAgencyWhatsApp(
                          `Olá! Gostaria de cotar aluguel de carro ou transfer para minha viagem a ${tripContext.destination}.`,
                        )
                      }
                      className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      <Luggage className="size-4 mr-2 text-warning-strong" />
                      <span>+ Alugar Carro / Transfer</span>
                    </Button>
                  </div>
                </div>
              </div>

              {/* Card de Acessibilidade PCD, Anamnese e Documentos Blindados */}
              <PaxAnamnesisCard anamnesis={leadAnamnesis} />

              {/* Documentos & Vouchers em PDF */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-primary font-bold text-sm">
                  <FileText className="size-4 shrink-0" />
                  <span>Documentos e Vouchers da Viagem</span>
                </div>
                {documentsList.length === 0 ? (
                  <div className="p-6 rounded-lg border border-dashed border-border bg-muted/20 text-center space-y-1 text-xs">
                    <p className="font-semibold text-foreground">
                      Nenhum documento publicado pela agência até o momento
                    </p>
                    <p className="text-muted-foreground">
                      Assim que o contrato, voucher oficial ou confirmação da operadora for emitido, ele aparecerá aqui para download.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {documentsList.map((docItem: any) => {
                      const safeDocHref = toSafeHref(docItem.fileUrl);
                      return (
                        <div
                          key={docItem.id}
                          className="p-4 rounded-lg bg-card border border-border flex flex-col justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1">
                            <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">
                              {docItem.categoryLabel}
                            </span>
                            <p className="font-bold text-foreground break-words">{docItem.title}</p>
                          </div>
                          {safeDocHref ? (
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              className="h-11 min-h-11 w-full text-xs font-semibold gap-2 cursor-pointer"
                            >
                              <a href={safeDocHref} target="_blank" rel="noopener noreferrer">
                                <Download className="size-4" />
                                <span>Visualizar Documento</span>
                              </a>
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground italic">Aguardando emissão</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ABA 2: APRESENTAÇÃO DE PRÉ-EMBARQUE & CHECKLIST DE MALA */}
          {activeTab === "pre_embarque" && (
            <div className="space-y-6">
              <DepartureDayVisualChecklistBanner
                departureDate={trip.travel_start_date}
                voucherUrl={vouchers?.[0]?.public_token ? `/voucher/${vouchers[0].public_token}` : null}
                officialDocuments={officialDocuments}
              />
              <TravelerOperationalPreBoardingSection
                tripId={trip.id}
                portalContent={trip.portal_content}
                destination={tripContext.destination || trip.title || null}
                flights={Array.isArray(trip.flights) ? trip.flights : []}
                departureDate={trip.travel_start_date || null}
                paxCount={Math.max(1, Array.isArray(passengers) ? passengers.length : 1)}
              />
              <SmartPackingChecklist tripId={trip.id} destination={tripContext.destination} />
              <PreBoardingPresentationStudio
                tripId={trip.id}
                isPassengerPortal={true}
                initialTripInput={{
                  presentationType: "pre_boarding_guide",
                  agencyName: agency?.name || tripContext.operatorName,
                  agencyEmergencyPhone: tripContext.emergencyPhone24h,
                  tripTitle: `Guia Oficial de Pré-Embarque — ${tripContext.destination}`,
                  conceptSubtitle: `${tripContext.destination} · Reserva #${tripContext.reservationCode}`,
                  passengersNames: passengers?.map((p: any) => p.full_name || p.name).filter(Boolean) || [trip.client_name || "Passageiro"],
                  adultsCount: Math.max(1, passengers?.length || 1),
                  childrenCount: 0,
                  startDate: tripContext.travelStartDate,
                  endDate: tripContext.travelEndDate,
                  originCity: trip.origin_city || tripContext.flights[0]?.originIata || "",
                  destinations: [tripContext.destination],
                  countries: [trip.destination_country || "Brasil"],
                  flights: tripContext.flights.map((f: any) => ({
                    direction: f.direction === "volta" ? "volta" : "ida",
                    date: f.direction === "volta" ? tripContext.travelEndDate : tripContext.travelStartDate,
                    airline: f.airline,
                    flightNumber: f.flightNumber,
                    originIata: f.originIata,
                    destinationIata: f.destinationIata,
                    departureTime: f.departureTime,
                    arrivalTime: f.arrivalTime,
                    durationText: "",
                    sameTicket: true,
                  })),
                  hotels: tripContext.hotelName
                    ? [
                        {
                          name: tripContext.hotelName,
                          city: tripContext.destination,
                          address: tripContext.hotelAddress,
                          mealPlan: tripContext.mealPlan,
                        },
                      ]
                    : [],
                }}
              />
            </div>
          )}

          {/* ABA 3: ROTEIRO DIA A DIA */}
          {activeTab === "roteiro" && (
            <div className="space-y-4">
              {/* Cabeçalho claro: O que fazer no destino */}
              <div className="p-5 rounded-lg border border-border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Compass className="size-4 text-primary" />
                    <span>O que fazer em {tripContext.destination}</span>
                  </h2>
                  <p className="text-xs text-muted-foreground mt-1">
                    Dicas da agência, passeios indicados, gastronomia e roteiro dia a dia.
                  </p>
                </div>
                <Button
                  asChild
                  variant="outline"
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 shrink-0"
                >
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`O que fazer em ${tripContext.destination}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="size-3.5 text-primary" />
                    <span>Explorar no Mapa</span>
                  </a>
                </Button>
              </div>

              {/* Dicas práticas do destino */}
              {Array.isArray((trip as any).portal_content?.portal_tips) &&
                (trip as any).portal_content.portal_tips.length > 0 && (
                  <div className="p-5 rounded-lg border border-border bg-card space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Dicas e Recomendações do Destino
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {(trip as any).portal_content.portal_tips.map((tip: string, tIdx: number) => (
                        <div
                          key={tIdx}
                          className="p-3 rounded-lg bg-muted/40 border border-border/60 flex items-start gap-2"
                        >
                          <CheckCircle2 className="size-4 text-primary shrink-0 mt-1" />
                          <span className="leading-relaxed whitespace-pre-line">{tip}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Passeios & Ingressos Confirmados no Pacote */}
              {Array.isArray(trip.tours) && trip.tours.length > 0 && (
                <div className="p-5 rounded-lg border border-border bg-card space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Passeios & Experiências do Pacote ({trip.tours.length})
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {trip.tours.map((t: any, idx: number) => (
                      <div
                        key={idx}
                        className="p-3 rounded-lg bg-muted/40 border border-border/60 border-l-4 border-l-emerald-500 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-foreground">{t.title || t.name || `Passeio #${idx + 1}`}</span>
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-2xs font-bold">
                            {t.included === false ? "Opcional" : "Incluso"}
                          </Badge>
                        </div>
                        {(t.tour_date || t.date || t.duration || t.location || t.meeting_point) && (
                          <p className="text-muted-foreground font-mono">
                            {[t.tour_date || t.date, t.duration, t.location || t.meeting_point].filter(Boolean).join(" · ")}
                          </p>
                        )}
                        {(t.description || t.notes) && (
                          <p className="text-muted-foreground leading-relaxed">{t.description || t.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <TravelerAgencyCurationAndMapSection
                destination={tripContext.destination}
                portalContent={trip.portal_content}
                agencyWhatsapp={agency?.phone}
              />

              {/* Mapa Interativo com Pontos Turísticos, Restaurantes & Lojas Parceiras com Desconto */}
              {tripContext.destination && (
                <div className="p-4 sm:p-5 rounded-xl bg-card border border-border">
                  <InteractiveDestinationMapPanel
                    city={tripContext.destination}
                    storeId={trip.store_id || null}
                    transportMode={
                      roadStops.length > 0
                        ? "bus"
                        : Array.isArray((trip as any)?.cruises) && (trip as any).cruises.length > 0
                          ? "cruise"
                          : "flight"
                    }
                  />
                </div>
              )}
              {/* Bloco de Paradas Técnicas e Pontos de Encontro (Excursão / Rodoviário) */}
              {roadStops.length > 0 && (
                <div className="p-5 rounded-lg border border-primary/20 bg-primary/5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-foreground font-bold text-sm">
                      <MapPin className="size-4 text-primary" />
                      <span>Paradas Técnicas e Pontos de Encontro Rodoviários</span>
                    </div>
                    <Badge variant="outline" className="text-xs font-mono border-primary/30 text-primary">
                      {roadStops.length} Parada(s)
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Pontos programados de abastecimento, refeição e embarque com rotas diretas para GPS.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {roadStops.map((stop: any, sIdx: number) => {
                      const locQuery = encodeURIComponent(stop.location || stop.address || stop.name || "Ponto de Parada");
                      return (
                        <div
                          key={sIdx}
                          className="p-3 rounded-lg bg-card border border-border/70 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-foreground flex items-center gap-2">
                              <Clock className="size-3.5 text-primary shrink-0" />
                              <span className="font-mono">{stop.time}</span>
                            </span>
                            <Badge variant="secondary" className="text-xs font-mono font-medium">
                              {stop.durationText || "30 min parada"}
                            </Badge>
                          </div>
                          <p className="font-semibold text-foreground break-words">
                            {stop.location || stop.address || stop.name}
                          </p>
                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring flex-1"
                            >
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${locQuery}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <ExternalLink className="size-3 text-primary" />
                                <span>Google Maps</span>
                              </a>
                            </Button>
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring flex-1"
                            >
                              <a
                                href={`https://waze.com/ul?q=${locQuery}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <Compass className="size-3 text-primary" />
                                <span>Waze</span>
                              </a>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {itineraryDays.length === 0 && (
                <div className="p-8 text-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
                  Nenhum roteiro detalhado cadastrado para esta viagem.
                </div>
              )}

              {itineraryDays.map((day: any) => (
                <div
                  key={day.dayIndex}
                  className="p-5 rounded-lg border border-border bg-card space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-foreground">
                        Dia {day.dayIndex} · {day.title}
                      </span>
                      {day.location && (
                        <Badge variant="secondary" className="text-xs">
                          {day.location}
                        </Badge>
                      )}
                    </div>
                    <Badge variant="outline" className="text-xs font-mono">
                      {day.dateFormatted}
                    </Badge>
                  </div>
                  {day.summary && (
                    <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                      {day.summary}
                    </p>
                  )}
                  {Array.isArray(day.images) && day.images.length > 0 && (
                    <ProposalItineraryMediaGrid
                      images={day.images}
                      title={day.title}
                      objectPosition={day.object_position}
                      scale={day.image_scale}
                    />
                  )}
                  {day.video_url && (
                    <video
                      src={day.video_url}
                      controls
                      preload="metadata"
                      className="w-full max-w-lg rounded-lg border border-border aspect-video bg-muted"
                    />
                  )}
                  {Array.isArray(day.meals) && day.meals.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {day.meals.map((meal: string, mIdx: number) => (
                        <Badge key={mIdx} variant="outline" className="text-xs">
                          {meal}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {day.timeline && day.timeline.length > 0 && (
                    <div className="divide-y divide-border/50 pt-2">
                      {day.timeline.map((act: any, aIdx: number) => {
                        const actLocation = act.location || (act.category === "stop" ? act.title : null);
                        const actLocQuery = actLocation ? encodeURIComponent(actLocation) : null;
                        return (
                          <div
                            key={aIdx}
                            className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <span className="font-mono text-primary font-bold shrink-0">{act.time}</span>
                              <div className="space-y-1 min-w-0">
                                <p className="font-bold text-foreground">{act.title}</p>
                                {act.description && (
                                  <p className="text-muted-foreground break-words">{act.description}</p>
                                )}
                                {actLocation && (
                                  <p className="text-xs text-muted-foreground flex items-center gap-1 font-mono pt-1">
                                    <MapPin className="size-3 text-primary shrink-0" />
                                    <span>{actLocation}</span>
                                  </p>
                                )}
                              </div>
                            </div>

                            {actLocQuery && (
                              <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0">
                                <Button
                                  asChild
                                  variant="outline"
                                  size="sm"
                                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <a
                                    href={`https://www.google.com/maps/search/?api=1&query=${actLocQuery}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <ExternalLink className="size-3 text-primary" />
                                    <span>Google Maps</span>
                                  </a>
                                </Button>
                                <Button
                                  asChild
                                  variant="outline"
                                  size="sm"
                                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <a
                                    href={`https://waze.com/ul?q=${actLocQuery}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <Compass className="size-3 text-primary" />
                                    <span>Waze</span>
                                  </a>
                                </Button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}

              {(Array.isArray(trip.tours) && trip.tours.length > 0) ||
              (Array.isArray(trip.includes) && trip.includes.length > 0) ||
              (Array.isArray(trip.excludes) && trip.excludes.length > 0) ? (
                <div className="p-5 rounded-lg border border-border bg-card space-y-4">
                  {Array.isArray(trip.tours) && trip.tours.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                        Passeios & Experiências
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {trip.tours.map((tour: any, tIdx: number) => (
                          <div key={tIdx} className="p-3 rounded-lg bg-muted/40 text-xs space-y-1">
                            <span className="font-bold text-foreground block">
                              {tour.title || tour.name}
                            </span>
                            {(tour.date || tour.tour_date || tour.duration) && (
                              <span className="text-muted-foreground font-mono block">
                                {[tour.date || tour.tour_date, tour.duration].filter(Boolean).join(" • ")}
                              </span>
                            )}
                            {(tour.description || tour.notes) && (
                              <p className="text-muted-foreground">{tour.description || tour.notes}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {Array.isArray(trip.includes) && trip.includes.length > 0 && (
                      <div className="space-y-1 text-xs">
                        <span className="font-bold text-foreground uppercase tracking-wider block">
                          Incluso no Pacote
                        </span>
                        <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                          {trip.includes.map((inc: string, iIdx: number) => (
                            <li key={iIdx}>{inc}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {Array.isArray(trip.excludes) && trip.excludes.length > 0 && (
                      <div className="space-y-1 text-xs">
                        <span className="font-bold text-foreground uppercase tracking-wider block">
                          Não Incluso
                        </span>
                        <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                          {trip.excludes.map((exc: string, eIdx: number) => (
                            <li key={eIdx}>{exc}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* ABA 3.5: POLÍTICAS & PRAZOS */}
          {activeTab === "politicas" && (
            <TripPoliciesWorkspaceTab
              tariffRules={trip.tariff_rules}
              totalPackageCents={totalTripCents}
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

          {/* ABA 4: FINANCEIRO & BOLETOS */}
          {activeTab === "financeiro" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-lg border border-border bg-card space-y-1">
                  <span className="text-xs text-muted-foreground">Valor Total da Viagem</span>
                  <p className="text-lg font-bold text-foreground">{formatMoney(totalTripCents)}</p>
                </div>
                <div className="p-4 rounded-lg border border-border bg-card space-y-1">
                  <span className="text-xs text-emerald-600 dark:text-emerald-400">Total Liquidado</span>
                  <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(totalPaidCents)}</p>
                </div>
                <div className="p-4 rounded-lg border border-border bg-card space-y-1">
                  <span className="text-xs text-muted-foreground">Saldo a Conciliar</span>
                  <p className="text-lg font-bold text-foreground">{formatMoney(pendingCents)}</p>
                </div>
              </div>

              <TripPaymentReceiptCard
                financialDetails={trip.financial_details}
                operatorName={trip.operator_name}
                totalTripCents={totalTripCents}
              />

              <PenaltyMiniTimer
                tiers={trip.tariff_rules?.penalty_tiers}
                agencyPenaltyPct={trip.tariff_rules?.agency_penalty_pct ?? 30}
                totalPackageCents={totalTripCents}
                onSimulateCancel={() =>
                  setActivePolicyModal({
                    category: "general",
                    title: "Simulador de Cancelamento e Multas",
                    subtitle: tripContext.destination,
                    summaryText: tripContext.cancellationRulesText,
                    fullText: trip.tariff_rules?.general_operator_policies || null,
                    penaltyTiers: trip.tariff_rules?.penalty_tiers || null,
                    totalPackageCents: totalTripCents,
                    departureDate: trip.travel_start_date,
                    issuedAt: trip.created_at,
                    cancellationDeadline: trip.tariff_rules?.cancellation_deadline || null,
                    agencyPenaltyPct: trip.tariff_rules?.agency_penalty_pct ?? 30,
                  })
                }
              />

              <div className="p-4 rounded-lg border border-border bg-card space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-foreground">Enviar Comprovante de Pagamento</h3>
                    <p className="text-xs text-muted-foreground">
                      {paymentGuidance.headline}: {paymentGuidance.instructionsPt}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="receipt-amount-input" className="text-xs font-semibold">
                        Valor pago (R$)
                      </Label>
                      <Input
                        id="receipt-amount-input"
                        type="text"
                        inputMode="decimal"
                        value={declaredReceiptAmount}
                        onChange={(e) => setDeclaredReceiptAmount(e.target.value)}
                        className="h-11 w-32 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="receipt-file-upload" className="text-xs font-semibold block">
                        Anexar comprovante
                      </Label>
                      <label
                        htmlFor="receipt-file-upload"
                        className={`h-11 min-h-11 px-4 rounded-lg border border-input bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-ring ${
                          isUploadingReceipt ? "opacity-60 pointer-events-none" : ""
                        }`}
                      >
                        <Upload className="size-4 shrink-0" />
                        <span>{isUploadingReceipt ? "Enviando..." : "Enviar PDF / Imagem"}</span>
                        <input
                          id="receipt-file-upload"
                          type="file"
                          accept="application/pdf,image/*"
                          disabled={isUploadingReceipt}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            void handleReceiptFileUpload(f);
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-bold text-foreground">Parcelas e Boletos</h3>
                {installments.map((inst) => (
                  <div
                    key={inst.id}
                    className="p-4 rounded-lg border border-border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-foreground">
                          Parcela {inst.installmentNumber} de {inst.totalInstallments}
                        </span>
                        <Badge
                          variant={inst.status === "reconciled" ? "default" : "secondary"}
                          className="text-xs"
                        >
                          {inst.status === "reconciled"
                            ? "Pago / Conciliado"
                            : inst.status === "receipt_uploaded"
                              ? "Comprovante Enviado"
                              : "Pendente"}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        Vencimento: {inst.dueDate} · Valor: {formatMoney(inst.amountCents)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {toSafeHref(inst.boletoPdfUrl) && (
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                        >
                          <a href={toSafeHref(inst.boletoPdfUrl)!} target="_blank" rel="noopener noreferrer">
                            <Download className="size-4" />
                            <span>Boleto PDF</span>
                          </a>
                        </Button>
                      )}
                      {inst.digitableLine && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            navigator.clipboard.writeText(inst.digitableLine || "");
                            toast.success("Linha digitável copiada!");
                          }}
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                        >
                          <Copy className="size-4" />
                          <span>Copiar Código</span>
                        </Button>
                      )}
                      {toSafeHref(inst.receiptFileUrl) && (
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                        >
                          <a href={toSafeHref(inst.receiptFileUrl)!} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="size-4" />
                            <span>Ver Comprovante</span>
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ABA GRUPO & MURAL DA EXCURSÃO (TIMELINE COLETIVA E FOTOS) */}
          {activeTab === "grupo" && (
            <div className="space-y-6 animate-in fade-in duration-200 motion-reduce:animate-none">
              <div className="p-5 rounded-lg border border-border bg-card space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-primary font-bold text-sm">
                    <MessageSquare className="size-4" />
                    <span>Mural Coletivo & Recomendações da Excursão</span>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs">
                    {passengers.length || 1} Viajantes Confirmados
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Espaço compartilhado do grupo para alinhamentos com o guia, avisos de pontualidade e compartilhamento de memórias da viagem.
                </p>
              </div>

              {/* Linha do Tempo e Avisos do Guia */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-5 rounded-lg border border-border bg-card divide-y divide-border/60">
                  <span className="font-bold uppercase tracking-wider text-muted-foreground block text-xs pb-3">
                    Pontos de Encontro & Avisos da Coordenação
                  </span>
                  <div className="py-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-foreground">Horário de Embarque</span>
                      {(roadStops[0]?.time || trip?.transfers?.[0]?.pickup_time) && (
                        <Badge variant="secondary" className="font-mono text-xs">
                          {roadStops[0]?.time || trip?.transfers?.[0]?.pickup_time}
                        </Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground">
                      Apresente-se com antecedência no ponto combinado portando documento oficial com foto (RG ou Passaporte).
                    </p>
                  </div>

                  <div className="py-3 space-y-1">
                    <span className="font-bold text-foreground block">Bagagem e Documentos</span>
                    <p className="text-muted-foreground">
                      Respeite a franquia prevista em seu contrato e mantenha documentos, remédios e eletrônicos na bagagem de mão.
                    </p>
                  </div>

                  <div className="pt-3">
                    <div className="p-4 rounded-lg bg-emerald-500/10 space-y-3 text-emerald-800 dark:text-emerald-300">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs sm:text-sm flex items-center gap-2">
                          <CheckCircle2 className="size-4 text-emerald-600" />
                          <span>Canal Oficial de Avisos</span>
                        </span>
                        <Badge variant="outline" className="text-xs font-mono border-emerald-600/30 text-emerald-700 dark:text-emerald-300">
                          {trip?.guide_name ? `Guia: ${trip.guide_name}` : "Equipe Oficial"}
                        </Badge>
                      </div>

                      <p className="text-xs leading-relaxed">
                        Consulte o guia responsável ou o canal oficial para avisos de embarque e alterações locais.
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {toSafeHref(trip?.whatsapp_group_url || (trip as any)?.metadata?.whatsapp_group_url) && (
                          <Button
                            asChild
                            size="sm"
                            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 bg-emerald-600 hover:bg-emerald-700 text-primary-foreground cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <a
                              href={toSafeHref(trip?.whatsapp_group_url || (trip as any)?.metadata?.whatsapp_group_url)!}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <MessageSquare className="size-3.5" />
                              <span>Entrar no Grupo no WhatsApp</span>
                            </a>
                          </Button>
                        )}

                        {(trip?.guide_phone || (trip as any)?.metadata?.guide_phone) && (
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2 border-emerald-600/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/10 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <a
                              href={`https://wa.me/${String(trip?.guide_phone || (trip as any)?.metadata?.guide_phone).replace(/\D/g, "")}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <PhoneCall className="size-3.5" />
                              <span>Falar com o Guia</span>
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Galeria de Fotos e Memórias do Grupo */}
                <div className="p-5 rounded-lg border border-border bg-card space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold uppercase tracking-wider text-muted-foreground block text-xs">
                      Álbum Coletivo de Memórias ({groupAlbumItems.length})
                    </span>
                    <label
                      htmlFor="group-memory-upload"
                      className={`h-11 min-h-11 px-4 rounded-lg border border-input bg-background hover:bg-muted text-foreground text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-ring ${
                        isUploadingGroupMedia ? "opacity-60 pointer-events-none" : ""
                      }`}
                    >
                      <Upload className="size-4 shrink-0" />
                      <span>{isUploadingGroupMedia ? "Publicando..." : "Enviar Foto ou Vídeo"}</span>
                      <input
                        id="group-memory-upload"
                        type="file"
                        accept="image/*,video/mp4,video/webm,video/quicktime"
                        disabled={isUploadingGroupMedia}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          void handleUploadGroupMemory(f);
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {groupAlbumItems.length === 0 ? (
                    <div className="p-6 rounded-lg bg-muted/20 border border-dashed border-border flex flex-col items-center justify-center text-center space-y-2">
                      <div className="size-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                        <Upload className="size-5" />
                      </div>
                      <p className="font-semibold text-foreground text-xs">
                        Nenhuma foto ou vídeo publicado ainda
                      </p>
                      <p className="text-xs text-muted-foreground max-w-xs">
                        Publique fotos e vídeos dos passeios e paradas para montar o álbum oficial desta viagem.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {groupAlbumItems.map((item) => (
                        <figure
                          key={item.id}
                          className="rounded-lg overflow-hidden border border-border/70 bg-muted/20"
                        >
                          {item.mediaType === "video" ? (
                            <video
                              src={item.url}
                              controls
                              preload="metadata"
                              className="w-full aspect-video object-cover bg-muted"
                            />
                          ) : (
                            <div className="aspect-video w-full overflow-hidden">
                              <img
                                src={item.url}
                                alt={item.caption || `${tripContext.destination} — Memória do Grupo`}
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>
                          )}
                          {item.caption && (
                            <figcaption className="px-3 py-2 text-xs text-muted-foreground truncate">
                              {item.caption}
                            </figcaption>
                          )}
                        </figure>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ABA 5: COPILOT DA VIAGEM */}
          {activeTab === "copilot" && (
            <div className="space-y-4">
              <div className="p-5 rounded-lg border border-border bg-card space-y-2">
                <div className="flex items-center gap-2 text-primary font-bold text-sm">
                  <MessageSquare className="size-4" />
                  <span>Assessor da Viagem (Copilot Grounded)</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Pergunte sobre sua viagem para {tripContext.destination}, franquia de bagagem, regras de contrato e ANAC.
                </p>
              </div>

              {/* Histórico de Mensagens Grounded */}
              <div className="space-y-3 max-h-96 overflow-y-auto p-3 rounded-lg bg-muted/20 border border-border">
                {copilotMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`p-4 rounded-lg text-xs space-y-2 ${
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground ml-auto max-w-xl"
                        : "bg-card border border-border text-foreground max-w-3xl"
                    }`}
                  >
                    <div className="whitespace-pre-line leading-relaxed break-words">
                      {msg.content}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <Input
                  value={copilotInput}
                  onChange={(e) => setCopilotInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAskCopilot();
                  }}
                  placeholder="Pergunte sobre horários de voo, bagagem, hotel..."
                  className="h-11 rounded-lg text-sm flex-1"
                />
                <Button
                  type="button"
                  onClick={() => handleAskCopilot()}
                  className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  <Send className="size-4" />
                  <span>Perguntar</span>
                </Button>
              </div>
            </div>
          )}

          {/* ABA 6: PLANTÃO 24H & EMERGÊNCIA (NOSSOS CONTATOS + NÚMEROS LOCAIS) */}
          {activeTab === "emergencia" && (() => {
            const voucherMain = Array.isArray((trip as any).tourism_vouchers)
              ? (trip as any).tourism_vouchers[0]
              : null;
            const emergencyGroups = buildUnifiedEmergencyGroups({
              agencyName: agency?.name || "Agência Responsável",
              agencyPhone: tripContext.emergencyPhone24h || agency?.phone || null,
              insuranceProvider: voucherMain?.insurance?.provider || null,
              insurancePhone: voucherMain?.insurance?.emergency_phone || null,
              voucherEmergencyContacts: Array.isArray(voucherMain?.emergency_contacts)
                ? voucherMain.emergency_contacts
                : [],
              studioLocalContacts: Array.isArray(voucherMain?.studio_config?.local_emergency_contacts)
                ? voucherMain.studio_config.local_emergency_contacts
                : [],
              portalLocalContacts: Array.isArray((trip as any).portal_content?.local_contacts)
                ? (trip as any).portal_content.local_contacts
                : [],
            });
            return (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Nossos Contatos (Agência, Plantão 24h & Seguro) */}
                  <div className="p-5 rounded-lg border border-border bg-card space-y-4">
                    <div className="flex items-center gap-2 text-primary font-bold text-sm">
                      <PhoneCall className="size-4" />
                      <span>Nossos Contatos & Plantão 24h</span>
                    </div>
                    <div className="space-y-3 text-xs">
                      {emergencyGroups.agencyContacts.map((c, cIdx) => {
                        const digits = String(c.phone || "").replace(/\D/g, "");
                        return (
                          <div
                            key={cIdx}
                            className="p-3 rounded-lg bg-muted/40 border border-border/60 border-l-4 border-l-primary flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <span className="text-2xs font-bold uppercase text-muted-foreground block">
                                {c.category || "Plantão"}
                              </span>
                              <span className="font-bold text-foreground block truncate">{c.name}</span>
                              <span className="font-mono text-primary font-semibold block">{c.phone}</span>
                            </div>
                            {digits && (
                              <Button
                                asChild
                                size="sm"
                                className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold shrink-0"
                              >
                                <a
                                  href={c.whatsapp ? `https://wa.me/55${digits}` : `tel:${digits}`}
                                  target={c.whatsapp ? "_blank" : undefined}
                                  rel={c.whatsapp ? "noopener noreferrer" : undefined}
                                >
                                  {c.whatsapp ? "WhatsApp" : "Ligar"}
                                </a>
                              </Button>
                            )}
                          </div>
                        );
                      })}
                      <p className="text-muted-foreground leading-relaxed break-words pt-1">
                        {tripContext.cancellationRulesText}
                      </p>
                      <Button
                        type="button"
                        onClick={() => setSupportModalOpen(true)}
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 w-full cursor-pointer"
                      >
                        <LifeBuoy className="size-4" />
                        <span>Abrir Chamado de Emergência</span>
                      </Button>
                    </div>
                  </div>

                  {/* Números Locais de Emergência */}
                  <div className="p-5 rounded-lg border border-border bg-card space-y-4">
                    <div className="flex items-center gap-2 text-destructive font-bold text-sm">
                      <ShieldAlert className="size-4" />
                      <span>Números Locais de Emergência</span>
                    </div>
                    <div className="space-y-2 text-xs">
                      {emergencyGroups.localContacts.map((c, lIdx) => {
                        const digits = String(c.phone || "").replace(/\D/g, "");
                        return (
                          <div
                            key={lIdx}
                            className="p-3 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <span className="text-2xs font-bold uppercase text-destructive block">
                                {c.category || "Emergência Local"}
                              </span>
                              <span className="font-bold text-foreground block truncate">{c.name}</span>
                              {c.description && (
                                <span className="text-muted-foreground block truncate">{c.description}</span>
                              )}
                              <span className="font-mono font-bold text-foreground block">{c.phone}</span>
                            </div>
                            {digits && (
                              <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold border-destructive/30 text-destructive hover:bg-destructive/10 shrink-0"
                              >
                                <a href={c.whatsapp ? `https://wa.me/55${digits}` : `tel:${digits}`}>
                                  {c.whatsapp ? "WhatsApp" : "Ligar"}
                                </a>
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                    {/* Checklist Oficial de Embarque */}
                <div className="p-5 rounded-lg border border-border bg-card space-y-4">
                  <div className="flex items-center gap-2 text-primary font-bold text-sm">
                    <ShieldCheck className="size-4" />
                    <span>Checklist Oficial de Embarque</span>
                  </div>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-foreground/90">
                    {tripContext.requiredDocuments.map((docItem, idx) => (
                      <li
                        key={idx}
                        className="p-3 rounded-lg bg-muted/40 border border-border/60 flex items-center gap-2"
                      >
                        <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
                        <span className="break-words">{docItem}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Tickets & Chat Direto com a Equipe */}
                <div className="p-5 rounded-xl border border-border bg-card space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                        <MessageSquare className="size-4 text-primary" />
                        <span>Tickets & Chat com a Equipe</span>
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Envie dúvidas ou solicitações diretamente para o time de atendimento da agência.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          try {
                            const fresh = await getTravelerTripPortalDossier({
                              data: { tripIdOrCode: id, portalToken: portalToken || null },
                            });
                            if (fresh?.supportTickets) {
                              setSupportTicketsState(fresh.supportTickets);
                              toast.success("Mensagens atualizadas!");
                            }
                          } catch {
                            toast.error("Não foi possível atualizar os tickets.");
                          }
                        }}
                        className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        Atualizar
                      </Button>
                      <Badge variant="outline" className="text-xs">
                        {supportTicketsState.length + (Array.isArray(incidents) ? incidents.length : 0)} chamado(s)
                      </Badge>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input
                      value={chatSubject}
                      onChange={(e) => setChatSubject(e.target.value)}
                      placeholder="Assunto (Ex: Assento, Visto, Transfer)"
                      className="h-11 text-xs rounded-lg"
                    />
                    <Input
                      value={chatMessage}
                      onChange={(e) => setChatMessage(e.target.value)}
                      placeholder="Escreva sua mensagem para a equipe..."
                      className="h-11 text-xs rounded-lg sm:col-span-2"
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      disabled={isSendingChat}
                      onClick={handleSendSupportMessage}
                      className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                    >
                      <Send className="size-3.5" />
                      <span>{isSendingChat ? "Enviando..." : "Enviar para Equipe"}</span>
                    </Button>
                  </div>

                  {(supportTicketsState.length > 0 || (Array.isArray(incidents) && incidents.length > 0)) && (
                    <div className="space-y-2 pt-2 border-t border-border/60">
                      {supportTicketsState.map((tk: any) => (
                        <div key={tk.id} className="p-4 rounded-lg border border-border/70 bg-muted/20 space-y-3 text-xs">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-2xs text-primary font-bold">{tk.ticket_code}</span>
                                <span className="font-bold text-foreground truncate">{tk.subject}</span>
                              </div>
                              {tk.description && (
                                <p className="text-muted-foreground break-words">{tk.description}</p>
                              )}
                            </div>
                            <Badge variant="outline" className="text-2xs shrink-0">
                              {tk.status || "open"}
                            </Badge>
                          </div>

                          {Array.isArray(tk.messages) && tk.messages.length > 0 && (
                            <div className="space-y-2 pl-3 border-l-2 border-border">
                              {tk.messages.map((m: any) => (
                                <div key={m.id} className="p-2 rounded-lg bg-background border border-border/60">
                                  <p className="text-foreground break-words">{m.content}</p>
                                  <span className="text-2xs text-muted-foreground font-mono">
                                    {m.created_at ? new Date(m.created_at).toLocaleString("pt-BR") : ""}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center gap-2">
                            <Input
                              value={replyDrafts[tk.id] || ""}
                              onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [tk.id]: e.target.value }))}
                              placeholder="Responder neste chamado..."
                              className="h-11 text-xs rounded-lg flex-1"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              disabled={replyingTicketId === tk.id}
                              onClick={async () => {
                                const msgText = (replyDrafts[tk.id] || "").trim();
                                if (!msgText) return;
                                setReplyingTicketId(tk.id);
                                try {
                                  const res = await replyTripSupportTicketFn({
                                    data: {
                                      tripId: trip.id,
                                      ticketId: tk.id,
                                      message: msgText,
                                      portalToken: portalToken || null,
                                    },
                                  });
                                  setSupportTicketsState((prev) =>
                                    prev.map((item) =>
                                      item.id === tk.id
                                        ? { ...item, messages: [...(item.messages || []), res.message] }
                                        : item,
                                    ),
                                  );
                                  setReplyDrafts((prev) => ({ ...prev, [tk.id]: "" }));
                                  toast.success("Resposta enviada!");
                                } catch (err: any) {
                                  toast.error(err?.message || "Erro ao responder.");
                                } finally {
                                  setReplyingTicketId(null);
                                }
                              }}
                              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer"
                            >
                              {replyingTicketId === tk.id ? "Enviando..." : "Responder"}
                            </Button>
                          </div>
                        </div>
                      ))}
                      {(incidents || []).map((inc: any) => (
                        <div key={inc.id} className="p-3 rounded-lg border border-border/70 bg-muted/20 flex items-start justify-between gap-3 text-xs">
                          <div className="space-y-1 min-w-0">
                            <span className="font-bold text-foreground block">{inc.incident_type || "Atendimento"}</span>
                            <p className="text-muted-foreground break-words">{inc.description}</p>
                          </div>
                          <Badge variant="outline" className="text-2xs shrink-0">
                            {inc.status || "open"}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Modal de Abertura de Chamado Emergencial */}
      {supportModalOpen && (
        <div className="fixed inset-0 z-50 bg-overlay flex items-center justify-center p-4">
          <div className="bg-card text-card-foreground border border-border rounded-lg max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                <LifeBuoy className="size-5 text-warning-strong" />
                <span>Acionar Plantão de Atendimento</span>
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setSupportModalOpen(false)}
                className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                aria-label="Fechar"
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label htmlFor="urgency-select">Nível de Urgência</Label>
                <select
                  id="urgency-select"
                  value={supportUrgency}
                  onChange={(e) => setSupportUrgency(e.target.value as any)}
                  className="h-11 w-full rounded-lg border border-border bg-background px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="critical">Crítico — Em trânsito / Aeroporto / Embarque imediato</option>
                  <option value="high">Alto — Hospedagem / Traslado nas próximas horas</option>
                  <option value="medium">Médio — Dúvida de itinerário / Solicitação de serviço</option>
                  <option value="low">Baixo — Informações gerais</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="category-select">Categoria</Label>
                <select
                  id="category-select"
                  value={supportCategory}
                  onChange={(e) => setSupportCategory(e.target.value as any)}
                  className="h-11 w-full rounded-lg border border-border bg-background px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="flight">Voo / Aéreo / Conexão</option>
                  <option value="hotel">Hospedagem / Check-in</option>
                  <option value="transfer">Traslado / Transporte</option>
                  <option value="health">Saúde / Emergência Médica</option>
                  <option value="document">Perda de Documento</option>
                  <option value="general">Outros Assuntos</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="support-desc">Descrição do Ocorrido</Label>
                <textarea
                  id="support-desc"
                  rows={4}
                  value={supportSummary}
                  onChange={(e) => setSupportSummary(e.target.value)}
                  placeholder="Descreva detalhadamente o que ocorreu para que o plantão possa intervir imediatamente..."
                  className="w-full rounded-lg border border-border bg-background p-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSupportModalOpen(false)}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={isSubmittingSupport}
                onClick={handleCreateSupportTicket}
                className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                {isSubmittingSupport ? "Enviando..." : "Registrar Chamado"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <TripPoliciesAndPenaltyModal
        open={Boolean(activePolicyModal)}
        onOpenChange={(open) => {
          if (!open) setActivePolicyModal(null);
        }}
        policy={activePolicyModal}
      />
    </div>
  );
}
