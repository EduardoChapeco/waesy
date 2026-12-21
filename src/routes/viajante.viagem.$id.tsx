import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import {
  Camera,
  Compass,
  CreditCard,
  MoreHorizontal,
  PhoneCall,
  ShieldCheck,
  ShieldAlert,
  FileText,
  Calendar,
  AlertTriangle,
  ArrowLeft,
  LifeBuoy,
  Sparkles,
  X,
  Ticket,
  RefreshCw,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { parseReaisToCents } from "@/lib/money";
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
  respondToTicketProposalFn,
  askTripCopilotAiFn,
} from "@/services/travel-lifecycle.functions";
import { uploadTravelerTripAttachment } from "@/services/storage.functions";
import { extractIdentityDocumentOcr } from "@/services/multimodal-ocr.functions";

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
import type { PaxAnamnesisDTO } from "@/lib/travel/pax-anamnesis-and-accessibility";
import { triggerBrowserIcsDownload as downloadTripIcsFile } from "@/lib/travel-calendar-download";
import {
  TripPoliciesAndPenaltyModal,
  TripPoliciesWorkspaceTab,
  type SectionPolicyPayload,
} from "@/components/turismo/trip-policies-and-penalty-modal";
import { FlightReaccommodationComparator } from "@/components/turismo/traveler-reaccommodation-and-curation";
import {
  calculateNightsCount,
  computeTripCountdown,
  formatPortalDateBr,
  normalizePortalFlights,
  normalizePortalHotels,
  normalizePortalTips,
  resolveRealTripHeroCover,
  resolveTripStatusBadge,
  resolveTripTravelScope,
  type PortalTabKey,
} from "@/lib/tourism/traveler-portal-normalization";
import { TravelerTripHero } from "@/components/tourism/traveler/portal/TravelerTripHero";
import {
  TravelerPortalNav,
  type PortalNavTabItem,
} from "@/components/tourism/traveler/portal/TravelerPortalNav";
import { TravelerOverviewTab } from "@/components/tourism/traveler/portal/TravelerOverviewTab";
import { TravelerVouchersTab } from "@/components/tourism/traveler/portal/TravelerVouchersTab";
import { TravelerBoardingAndPackingTab } from "@/components/tourism/traveler/portal/TravelerBoardingAndPackingTab";
import { TravelerItineraryTab } from "@/components/tourism/traveler/portal/TravelerItineraryTab";
import { TravelerFinancialTab } from "@/components/tourism/traveler/portal/TravelerFinancialTab";
import {
  TravelerCopilotTab,
  TravelerGroupTab,
} from "@/components/tourism/traveler/portal/TravelerCommunityAndCopilotTabs";
import { TravelerEmergencyAndSupportTab } from "@/components/tourism/traveler/portal/TravelerEmergencyAndSupportTab";
import { TravelerHomeChatView } from "@/components/tourism/traveler/portal/TravelerHomeChatView";
import { TravelerMoreMenuTab } from "@/components/tourism/traveler/portal/TravelerMoreMenuTab";
import { TravelerStagesAndAgendaTab } from "@/components/tourism/traveler/portal/TravelerStagesAndAgendaTab";
import { TravelerMemoriesFeedTab } from "@/components/tourism/traveler/portal/TravelerMemoriesFeedTab";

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
                <RefreshCw className={`size-4 mr-2 ${isRetryingLoad ? "animate-spin motion-reduce:animate-none" : ""}`} />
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
  const [memoryPrefill, setMemoryPrefill] = useState<{ location: string; day?: number } | null>(null);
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
  const normalizedFlights = useMemo(
    () => normalizePortalFlights(trip.flights, confirmationItems),
    [trip.flights, confirmationItems],
  );
  const normalizedHotels = useMemo(
    () =>
      normalizePortalHotels(
        trip.hotels,
        trip.travel_start_date,
        trip.travel_end_date,
        confirmationItems,
      ),
    [trip.hotels, trip.travel_start_date, trip.travel_end_date, confirmationItems],
  );
  const primaryHotel = normalizedHotels[0] || null;
  const portalTips = useMemo(
    () => normalizePortalTips((trip as any)?.portal_content?.portal_tips),
    [trip],
  );
  const travelStartBr = useMemo(
    () => formatPortalDateBr(trip.travel_start_date),
    [trip.travel_start_date],
  );
  const travelEndBr = useMemo(
    () => formatPortalDateBr(trip.travel_end_date),
    [trip.travel_end_date],
  );
  const nightsCount = useMemo(
    () =>
      calculateNightsCount(
        primaryHotel?.checkInRaw || trip.travel_start_date,
        primaryHotel?.checkOutRaw || trip.travel_end_date,
      ),
    [primaryHotel, trip.travel_start_date, trip.travel_end_date],
  );
  const tripCountdown = useMemo(
    () => computeTripCountdown(trip.travel_start_date, trip.travel_end_date),
    [trip.travel_start_date, trip.travel_end_date],
  );
  const heroCoverUrl = useMemo(
    () => resolveRealTripHeroCover(trip, normalizedHotels, vouchers),
    [trip, normalizedHotels, vouchers],
  );
  const statusBadge = useMemo(
    () => resolveTripStatusBadge(trip.status),
    [trip.status],
  );
  const travelScope = useMemo(
    () =>
      resolveTripTravelScope({
        destinationCity: trip.destination_city,
        destinationCountry: trip.destination_country,
        title: trip.title,
        flights: normalizedFlights.items,
        visas: dossier?.visas,
      }),
    [trip.destination_city, trip.destination_country, trip.title, normalizedFlights.items, dossier?.visas],
  );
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

  // Contexto Canônico Real da Viagem (datas sem shift de fuso + voos classificados — B.33)
  const tripContext: TripGroundedCopilotContext = useMemo(
    () => ({
      tripCode: trip.trip_number || trip.id,
      destination: trip.destination_city || trip.title || "Destino",
      travelStartDate: travelStartBr,
      travelEndDate: travelEndBr,
      operatorName: trip.operator_name || agency.name || "Agência de Viagens",
      reservationCode: trip.trip_number || id,
      hotelName: primaryHotel?.name || "Hospedagem Confirmada",
      hotelAddress: primaryHotel?.address || primaryHotel?.city || trip.destination_city,
      hotelConfirmationId: primaryHotel?.confirmationId || "",
      mealPlan: primaryHotel?.mealPlan || "Conforme Contrato",
      roomDescription: primaryHotel?.roomType
        ? `Quarto — ${primaryHotel.roomType}`
        : `${passengers.length || 1} Passageiro(s)`,
      flights: normalizedFlights.items.map((fl) => ({
        direction: fl.direction === "volta" ? "volta" : "ida",
        airline: fl.airline,
        flightNumber: fl.flightNumber,
        originIata: fl.originCode,
        destinationIata: fl.destinationCode,
        departureTime: fl.departureTime,
        arrivalTime: fl.arrivalTime,
        pnr: fl.pnr,
        handBaggageKg: fl.handBaggageKg ?? 0,
        checkedBaggageCount: fl.checkedBaggageCount ?? 0,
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
    [trip, primaryHotel, agency, passengers, normalizedFlights, confirmationItems, travelStartBr, travelEndBr, id]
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
      artifact?: any;
    }>
  >(() => {
    const persisted = Array.isArray(dossier?.copilotMessages) ? dossier.copilotMessages : [];
    if (persisted.length > 0) {
      return persisted.map((m: any) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: String(m.content || ""),
        citations: Array.isArray(m.citations) ? m.citations : undefined,
        actions: Array.isArray(m.actions) ? m.actions : undefined,
        artifact: m.artifact || null,
      }));
    }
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

  const handleAskCopilot = async (questionText?: string, inputMode: "text" | "audio" | "shortcut" = "text") => {
    const q = (questionText ?? copilotInput).trim();
    if (!q || isAskingCopilot) return;
    if (!questionText) setCopilotInput("");
    setCopilotMessages((prev) => [...prev, { role: "user", content: q }]);
    setIsAskingCopilot(true);
    try {
      const aiRes = await askTripCopilotAiFn({
        data: { tripId: trip.id, question: q, inputMode, portalToken: portalToken || null },
      }).catch(() => null);
      if (aiRes?.usedAi && (aiRes.answer || (aiRes as any)?.artifact)) {
        setCopilotMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              aiRes.answer ||
              "Preparei uma experiência visual interativa para a sua viagem.",
            citations: (aiRes as any)?.artifact
              ? ["Dossiê Oficial da Viagem · GenUI Canônico"]
              : ["Dossiê Oficial da Viagem · IA"],
            artifact: (aiRes as any)?.artifact || null,
          },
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

  const handleDownloadCalendar = () => {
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
  };

  const handleToggleChecklistItem = async (chk: any) => {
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
  };

  const handleUploadProcedureFile = async (procedureId: string, file: File) => {
    setUploadingProcId(procedureId);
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
          procedureId,
          proofUrl: uploaded.url,
          ocrData: ocrRes || undefined,
          portalToken: portalToken || null,
        },
      });
      setProceduresState(
        (res.procedures || []).map((proc: any) => ({
          ...proc,
          proof_url: toSafeHref(proc.proof_url),
        })),
      );
      toast.success("Documento enviado e analisado com sucesso!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar documento.");
    } finally {
      setUploadingProcId(null);
    }
  };

  const handleRefreshTickets = async () => {
    try {
      const fresh = await getTravelerTripPortalDossier({
        data: { tripIdOrCode: id, portalToken: portalToken || null },
      });
      if (fresh?.supportTickets) {
        setSupportTicketsState(fresh.supportTickets);
      }
      if (Array.isArray(fresh?.incidents)) {
        setIncidentsState(fresh.incidents);
      }
      if (fresh?.supportTickets || fresh?.incidents) {
        toast.success("Mensagens atualizadas!");
      }
    } catch {
      toast.error("Não foi possível atualizar os tickets.");
    }
  };

  const handleReplyTicket = async (ticketId: string) => {
    const msgText = (replyDrafts[ticketId] || "").trim();
    if (!msgText) return;
    setReplyingTicketId(ticketId);
    try {
      const res = await replyTripSupportTicketFn({
        data: {
          tripId: trip.id,
          ticketId,
          message: msgText,
          portalToken: portalToken || null,
        },
      });
      setSupportTicketsState((prev) =>
        prev.map((item) =>
          item.id === ticketId
            ? { ...item, messages: [...(item.messages || []), res.message] }
            : item,
        ),
      );
      setReplyDrafts((prev) => ({ ...prev, [ticketId]: "" }));
      toast.success("Resposta enviada!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao responder.");
    } finally {
      setReplyingTicketId(null);
    }
  };

  const handleRespondProposal = async (
    ticketId: string,
    messageId: string,
    decision: "accepted" | "declined",
  ) => {
    try {
      const res = await respondToTicketProposalFn({
        data: {
          tripId: trip.id,
          ticketId,
          messageId,
          decision,
          portalToken: portalToken || null,
        },
      });
      setSupportTicketsState((prev) =>
        prev.map((tk) =>
          tk.id === ticketId
            ? {
                ...tk,
                messages: [
                  ...(tk.messages || []).map((m: any) =>
                    m.id === messageId
                      ? { ...m, client_decision: decision, client_decision_at: res.decidedAt }
                      : m,
                  ),
                  ...(res.auditMessage ? [res.auditMessage] : []),
                ],
              }
            : tk,
        ),
      );
      toast.success(decision === "accepted" ? "OK registrado! A agência foi notificada." : "Pedido de ajuste enviado.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registrar sua decisão.");
    }
  };

  const primaryVoucherHref = (() => {
    if (!Array.isArray(vouchers)) return null;
    const releasedFirst = vouchers.find((v: any) => v?.is_released_to_client && v?.public_token);
    return releasedFirst ? `/voucher/${releasedFirst.public_token}` : null;
  })();

  const openSupportCount =
    supportTicketsState.filter((t: any) => t?.status !== "resolved" && t?.status !== "closed").length +
    (Array.isArray(incidents)
      ? incidents.filter((i: any) => i?.status !== "resolved" && i?.status !== "closed").length
      : 0);

  const pendingVouchersCount = Number(dossier?.pendingVouchersCount || 0);
  const visibility = (trip as any).portal_content?.visibility || {};
  const pendingProceduresCount = proceduresState.filter(
    (p) => p.enabled !== false && p.status !== "concluido" && p.status !== "visto_emitido",
  ).length;
  const pendingChecklistCount = boardingChecklistState.filter((c) => !c.is_completed).length;
  const meetingsCount = Array.isArray((trip as any).portal_content?.trip_meetings)
    ? (trip as any).portal_content.trip_meetings.length
    : 0;
  const isGroupTrip = Boolean(
    trip?.guide_name ||
      trip?.whatsapp_group_url ||
      (trip as any)?.metadata?.whatsapp_group_url ||
      groupAlbumItems.length > 0 ||
      roadStops.length > 0 ||
      (Array.isArray(passengers) && passengers.length >= 6),
  );

  // Navegação v2 limpa e minimalista (Home AI-First, Infos, Etapas & Agenda, Roteiro, Memórias, Financeiro, Suporte, Mais)
  const navTabs: PortalNavTabItem[] = [
    { id: "resumo", label: "Início & IA", icon: Sparkles },
    { id: "infos", label: "Infos", icon: FileText },
    ...(!visibility.hide_pre_boarding || !visibility.hide_visas
      ? [
          {
            id: "etapas" as const,
            label: "Etapas & Agenda",
            icon: Calendar,
            badgeCount: pendingProceduresCount + pendingChecklistCount,
          },
        ]
      : []),
    ...(!visibility.hide_itinerary
      ? [{ id: "roteiro" as const, label: "Roteiro", icon: Compass }]
      : []),
    ...(!visibility.hide_memories_feed
      ? [{ id: "memorias" as const, label: "Memórias", icon: Camera }]
      : []),
    ...(!visibility.hide_financial &&
    (installments.length > 0 || Boolean(trip.financial_details) || totalTripCents > 0)
      ? [{ id: "financeiro" as const, label: "Financeiro", icon: CreditCard }]
      : []),
    ...(!visibility.hide_support
      ? [
          {
            id: "emergencia" as const,
            label: "Suporte",
            icon: PhoneCall,
            badgeCount: openSupportCount,
          },
        ]
      : []),
    { id: "mais", label: "Mais", icon: MoreHorizontal },
  ];

  const isHomeAiFirst = activeTab === "resumo";

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col items-center pb-24 pb-safe">
      {/* 1 & 2. HERO + NAVEGAÇÃO STICKY (nas abas secundárias; na Home o Hero+Dock+Chat dominam) */}
      {!isHomeAiFirst && (
        <>
          <TravelerTripHero
            destination={tripContext.destination}
            hotelName={primaryHotel?.name || null}
            roomDescription={primaryHotel?.roomType ? `Quarto — ${primaryHotel.roomType}` : null}
            reservationCode={tripContext.reservationCode}
            operatorName={tripContext.operatorName}
            agencyName={agency?.name || tripContext.operatorName}
            agencyLogoUrl={agency?.logo_url || null}
            coverUrl={heroCoverUrl}
            travelStartBr={travelStartBr}
            travelEndBr={travelEndBr}
            nightsCount={nightsCount}
            passengersCount={Math.max(1, Array.isArray(passengers) ? passengers.length : 1)}
            leadPassengerName={leadPayerName}
            primaryPnr={normalizedFlights.primaryPnr}
            primaryVoucherHref={primaryVoucherHref}
            statusBadge={statusBadge}
            travelScope={travelScope}
            countdown={tripCountdown}
            primaryHotel={primaryHotel}
            flightsCount={normalizedFlights.items.length}
            onDownloadCalendar={handleDownloadCalendar}
            onOpenSupport={() => setSupportModalOpen(true)}
            onOpenVouchersTab={() => setActiveTab("vouchers")}
          />

          <TravelerPortalNav
            tabs={navTabs}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
          />
        </>
      )}

      {/* Alerta de Reacomodação de Voo Pendente */}
      {flightChanges && flightChanges.length > 0 && (
        <div className="max-w-6xl w-full px-4 sm:px-6 pt-6">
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

      {/* 3. CONTEÚDO MODULAR DAS ABAS */}
      <main className="max-w-6xl w-full px-3 sm:px-6 py-4 sm:py-8">
        <div className="space-y-6">
          {activeTab === "resumo" && (
            <TravelerHomeChatView
              trip={trip}
              destination={tripContext.destination}
              agencyName={agency?.name || tripContext.operatorName}
              agencyLogoUrl={agency?.logo_url || null}
              coverUrl={heroCoverUrl}
              reservationCode={tripContext.reservationCode}
              statusBadge={statusBadge}
              travelStartBr={travelStartBr}
              travelEndBr={travelEndBr}
              nightsCount={nightsCount}
              passengersCount={Math.max(1, Array.isArray(passengers) ? passengers.length : 1)}
              travelScope={travelScope}
              countdown={tripCountdown}
              flights={normalizedFlights.items}
              primaryHotel={primaryHotel}
              pendingTasksCount={pendingProceduresCount + pendingChecklistCount}
              pendingProceduresCount={pendingProceduresCount}
              releasedVouchersCount={Array.isArray(vouchers) ? vouchers.length : 0}
              pendingVouchersCount={pendingVouchersCount}
              primaryVoucherHref={primaryVoucherHref}
              meetingsCount={meetingsCount}
              unreadSupportCount={openSupportCount}
              copilotMessages={copilotMessages}
              copilotInput={copilotInput}
              isAskingCopilot={isAskingCopilot}
              onCopilotInputChange={setCopilotInput}
              onAskCopilot={handleAskCopilot}
              onNavigateTab={setActiveTab}
              onOpenSupportModal={() => setSupportModalOpen(true)}
              onDownloadCalendar={handleDownloadCalendar}
              showFinancial={
                !visibility.hide_financial &&
                (installments.length > 0 || Boolean(trip.financial_details) || totalTripCents > 0)
              }
              showItinerary={!visibility.hide_itinerary}
              showSupport={!visibility.hide_support}
              showMemories={!visibility.hide_memories_feed}
              showVouchers={!visibility.hide_vouchers}
              showPreBoarding={!visibility.hide_pre_boarding || !visibility.hide_visas}
            />
          )}

          {activeTab === "vouchers" && (
            <TravelerVouchersTab
              vouchers={vouchers}
              pendingVouchersCount={pendingVouchersCount}
              reservationCode={tripContext.reservationCode}
              primaryPnr={normalizedFlights.primaryPnr}
              primaryHotel={primaryHotel}
            />
          )}

          {activeTab === "infos" && (
            <TravelerOverviewTab
              trip={trip}
              agencyName={agency?.name || tripContext.operatorName}
              destination={tripContext.destination}
              cancellationRulesText={tripContext.cancellationRulesText}
              totalTripCents={totalTripCents}
              flightsData={normalizedFlights}
              hotels={normalizedHotels}
              passengers={passengers}
              documentsList={documentsList}
              portalTips={portalTips}
              leadAnamnesis={leadAnamnesis}
              onOpenPolicyModal={setActivePolicyModal}
              onRequestExtraService={openAgencyWhatsApp}
              onAskAboutItem={(q) => {
                setActiveTab("resumo");
                void handleAskCopilot(q, "shortcut");
              }}
            />
          )}

          {(activeTab === "etapas" || activeTab === "pre_embarque" || activeTab === "vistos") && (
            <TravelerStagesAndAgendaTab
              trip={trip}
              agencyName={agency?.name || tripContext.operatorName}
              emergencyPhone24h={tripContext.emergencyPhone24h}
              destination={tripContext.destination}
              reservationCode={tripContext.reservationCode}
              travelStartBr={travelStartBr}
              travelEndBr={travelEndBr}
              travelScope={travelScope}
              passengers={passengers}
              flights={normalizedFlights.items}
              hotelName={primaryHotel?.name || null}
              hotelAddress={primaryHotel?.address || primaryHotel?.city || null}
              mealPlan={primaryHotel?.mealPlan || null}
              voucherUrl={primaryVoucherHref}
              officialDocuments={officialDocuments}
              boardingStage={dossier?.boardingCard?.stage}
              boardingChecklist={boardingChecklistState}
              visas={dossier?.visas || []}
              procedures={proceduresState}
              boletos={installments}
              uploadingProcId={uploadingProcId}
              hideVisas={Boolean(visibility.hide_visas)}
              onToggleChecklistItem={handleToggleChecklistItem}
              onUploadProcedureFile={handleUploadProcedureFile}
              onDownloadCalendar={handleDownloadCalendar}
            />
          )}

          {activeTab === "memorias" && (
            <TravelerMemoriesFeedTab
              trip={trip}
              destination={tripContext.destination}
              portalToken={portalToken}
              passengersCount={Math.max(1, Array.isArray(passengers) ? passengers.length : 1)}
              firstPickupTime={roadStops[0]?.time || trip?.transfers?.[0]?.pickup_time || null}
              isGroupTrip={isGroupTrip && !visibility.hide_group_album}
              groupAlbumItems={groupAlbumItems}
              isUploadingGroupMedia={isUploadingGroupMedia}
              onUploadGroupMemory={handleUploadGroupMemory}
              initialPosts={Array.isArray(dossier?.memoryPosts) ? dossier.memoryPosts : []}
              prefillLocation={memoryPrefill?.location || null}
              prefillDay={memoryPrefill?.day || null}
            />
          )}

          {activeTab === "mais" && (
            <TravelerMoreMenuTab
              trip={trip}
              destination={tripContext.destination}
              contract={dossier?.contract || null}
              totalTripCents={totalTripCents}
              portalToken={portalToken}
              releasedVouchersCount={Array.isArray(vouchers) ? vouchers.length : 0}
              pendingVouchersCount={pendingVouchersCount}
              showContracts={!visibility.hide_contracts}
              showReaccommodation={!visibility.hide_reaccommodation}
              showCancelRequest={!visibility.hide_cancel_request}
              onNavigateTab={setActiveTab}
              onTicketCreated={(tk) => setSupportTicketsState((prev) => [tk, ...prev])}
            />
          )}

          {activeTab === "roteiro" && (
            <TravelerItineraryTab
              trip={trip}
              destination={tripContext.destination}
              agencyPhone={agency?.phone}
              portalTips={portalTips}
              roadStops={roadStops}
              itineraryDays={itineraryDays}
              onRegisterMemory={(loc, dayIdx) => {
                setMemoryPrefill({ location: loc, day: dayIdx });
                setActiveTab("memorias");
              }}
            />
          )}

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

          {activeTab === "financeiro" && (
            <TravelerFinancialTab
              trip={trip}
              destination={tripContext.destination}
              cancellationRulesText={tripContext.cancellationRulesText}
              totalTripCents={totalTripCents}
              totalPaidCents={totalPaidCents}
              pendingCents={pendingCents}
              installments={installments}
              declaredReceiptAmount={declaredReceiptAmount}
              isUploadingReceipt={isUploadingReceipt}
              paymentGuidance={paymentGuidance}
              onDeclaredReceiptAmountChange={setDeclaredReceiptAmount}
              onUploadReceipt={handleReceiptFileUpload}
              onOpenCancelSimulator={setActivePolicyModal}
            />
          )}

          {activeTab === "grupo" && (
            <TravelerGroupTab
              trip={trip}
              destination={tripContext.destination}
              passengersCount={Math.max(1, Array.isArray(passengers) ? passengers.length : 1)}
              firstPickupTime={roadStops[0]?.time || trip?.transfers?.[0]?.pickup_time || null}
              groupAlbumItems={groupAlbumItems}
              isUploadingGroupMedia={isUploadingGroupMedia}
              onUploadGroupMemory={handleUploadGroupMemory}
            />
          )}

          {activeTab === "emergencia" && (
            <div className="space-y-6">
              <TravelerEmergencyAndSupportTab
                trip={trip}
                agency={agency}
                emergencyPhone24h={tripContext.emergencyPhone24h}
                cancellationRulesText={tripContext.cancellationRulesText}
                requiredDocuments={tripContext.requiredDocuments}
                supportTickets={supportTicketsState}
                incidents={incidents}
                chatSubject={chatSubject}
                chatMessage={chatMessage}
                isSendingChat={isSendingChat}
                replyDrafts={replyDrafts}
                replyingTicketId={replyingTicketId}
                onChatSubjectChange={setChatSubject}
                onChatMessageChange={setChatMessage}
                onSendSupportMessage={handleSendSupportMessage}
                onRefreshTickets={handleRefreshTickets}
                onReplyDraftChange={(ticketId, val) =>
                  setReplyDrafts((prev) => ({ ...prev, [ticketId]: val }))
                }
                onReplyTicket={handleReplyTicket}
                onRespondProposal={handleRespondProposal}
                onOpenEmergencyModal={() => setSupportModalOpen(true)}
              />
              <TravelerCopilotTab
                destination={tripContext.destination}
                messages={copilotMessages}
                inputValue={copilotInput}
                isAsking={isAskingCopilot}
                onInputChange={setCopilotInput}
                onAsk={handleAskCopilot}
              />
            </div>
          )}
        </div>
      </main>

      {/* Pílula discreta de retorno à Home / Chat IA quando em aba secundária */}
      {!isHomeAiFirst && (
        <button
          type="button"
          onClick={() => setActiveTab("resumo")}
          className="fixed bottom-4 right-4 z-30 h-11 min-h-11 px-4 rounded-full bg-primary text-primary-foreground text-xs font-bold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring mb-safe"
        >
          <Sparkles className="size-4" />
          <span>Perguntar à IA</span>
        </button>
      )}

      {/* Modal de Abertura de Chamado Emergencial */}
      {supportModalOpen && (
        <div className="fixed inset-0 z-50 bg-overlay flex items-center justify-center p-4 pt-safe-modal">
          <div className="bg-card text-card-foreground border border-border rounded-lg max-w-lg w-full max-h-dvh overflow-y-auto p-6 space-y-4">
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
