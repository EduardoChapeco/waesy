// motion-reduce: safe
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { Compass, MapPin, Clock, Star, WhatsappLogo, ShareNetwork, ArrowLeft, CheckCircle, SuitcaseRolling, SlidersHorizontal, CalendarDots, Users, CircleNotch, User, EnvelopeSimple, Phone, ChatText, ShieldCheck, AirplaneTilt, Ticket, CreditCard, QrCode, IdentificationCard, Plus, Trash, PencilSimple } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { TravelQuoteModal } from "@/components/tourism/travel-quote-modal";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { getPublicTourismById, bookTourismExperience, type TourismItemDTO, type TourismPassenger } from "@/services/tourism.functions";
import { getUserSession } from "@/services/auth.functions";
import { formatMoney } from "@/lib/money";
import { maskCpfProgressive, formatPhone } from "@/lib/document-validator";
import { toast } from "sonner";
import { trackAndOpenWhatsApp } from "@/lib/whatsapp";
import { ProtectedContactButton } from "@/components/common/protected-contact-button";
import { ProductTelemetry } from "@/components/commerce/product-telemetry";
import { WeatherWidget } from "@/components/classifieds/weather-widget";
import { MapLibreCanvas, type MapMarkerItem } from "@/components/mobility/maplibre-canvas";
import { ActionAuthGuardModal } from "@/components/common/action-auth-guard-modal";
import { useActionAuthGuard } from "@/hooks/use-action-auth-guard";
import { TravelItineraryTimeline } from "@/components/commerce/dynamic-sections/travel-itinerary-timeline";
import { SmartTravelBookingModal } from "@/components/tourism/booking/SmartTravelBookingModal";
import { buildTourismSeoHead } from "@/lib/seo/universal-seo-head";
import { ProposalWebShowcase } from "@/components/tourism/studio/proposal-web-showcase";
import { ExcursionAndPackageBlocks } from "@/components/tourism/studio/excursion-and-package-blocks";
import { blueprintFromGroupTour, blueprintToTravelProposalDTO } from "@/lib/tourism/travel-blueprint";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";

export const Route = createFileRoute("/_store/turismo/$id")({
  head: ({
    loaderData,
  }: {
    loaderData?: { experience: TourismItemDTO | null; session: any };
  }) => buildTourismSeoHead(loaderData?.experience),
  loader: async ({ params }): Promise<{ experience: TourismItemDTO | null; session: any }> => {
    try {
      const [experience, session] = await Promise.all([
        getPublicTourismById({ data: { experienceId: params.id } }),
        getUserSession().catch(() => null),
      ]);
      return { experience, session };
    } catch (error) {
      console.error("[loader:/_store/turismo/$id]", error);
      return { experience: null, session: null };
    }
  },
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      error={error}
      reset={reset}
      title="Falha ao carregar experiência"
      description="Não foi possível carregar os detalhes desta experiência turística."
    />
  ),
  component: TourismDetailPage,
});

function TourismDetailPage() {
  const { experience, session } = ((Route.useLoaderData?.() as any) || {});
  const navigate = useNavigate();

  const { requireAuth, modalProps } = useActionAuthGuard();

  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [isTravelQuoteOpen, setIsTravelQuoteOpen] = useState(false);
  const [customerName, setCustomerName] = useState(session?.user_metadata?.full_name || "");
  const [customerEmail, setCustomerEmail] = useState(session?.email || "");
  const [customerPhone, setCustomerPhone] = useState("");
  const [desiredDate, setDesiredDate] = useState("");
  const [guestsCount, setGuestsCount] = useState(1);
  const [passengers, setPassengers] = useState<TourismPassenger[]>([
    { name: session?.user_metadata?.full_name || "", document: "" },
  ]);
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "credit_card" | "agency_pay">("pix");
  const [message, setMessage] = useState("");
  const [activeImage, setActiveImage] = useState(0);
  const [issuedVoucher, setIssuedVoucher] = useState<{ voucherCode: string; bookingId: string } | null>(null);

  const canonicalItinerary = useMemo(() => {
    if (!experience?.itinerary || !Array.isArray(experience.itinerary)) return [];
    return experience.itinerary.map((item: any, idx: number) => ({
      id: `day-${idx + 1}`,
      day: item.day || idx + 1,
      title: item.title || `Dia ${idx + 1}`,
      description: item.description || "",
      morning: item.morning || (item.time ? `${item.time} - Atividade da manhã` : undefined),
      afternoon: item.afternoon,
      night: item.night,
    }));
  }, [experience?.itinerary]);

  const handleOpenBooking = () => {
    requireAuth({
      title: "Faça login para reservar",
      description: `Para emitir seu voucher digital de "${experience?.title || "viagem"}" e salvar em sua conta, faça login.`,
      actionContext: `Reserva: ${experience?.title || "Turismo"}`,
      onSuccess: () => {
        setIsBookingOpen(true);
      },
    });
  };

  const handleGuestsCountChange = (count: number) => {
    const validCount = Math.max(1, Math.min(50, count));
    setGuestsCount(validCount);
    setPassengers((prev) => {
      const next = [...prev];
      while (next.length < validCount) {
        next.push({ name: "", document: "" });
      }
      return next.slice(0, validCount);
    });
  };

  const handlePassengerChange = (index: number, field: keyof TourismPassenger, val: string) => {
    setPassengers((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: val };
      return next;
    });
  };

  const bookingMutation = useMutation({
    mutationFn: () =>
      bookTourismExperience({
        data: {
          experienceId: experience?.id || "",
          customerName: customerName || passengers[0]?.name || "Cliente",
          customerEmail,
          customerPhone,
          desiredDate,
          guestsCount,
          passengers,
          paymentMethod: paymentMethod === "agency_pay" ? "pix" : paymentMethod,
          message: message || undefined,
        },
      }),
    onSuccess: (res) => {
      setIssuedVoucher({ voucherCode: res.voucher_code, bookingId: res.booking_id });
      toast.success(res.message);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao realizar reserva.");
    },
  });

  const meta = useMemo(() => {
    if (!experience?.description) return {};
    try {
      if (typeof experience.description === "string" && experience.description.trim().startsWith("{")) {
        return JSON.parse(experience.description);
      }
    } catch {}
    return {};
  }, [experience?.description]);

  const [viewMode, setViewMode] = useState<"unified_editorial" | "standard">(
    "unified_editorial"
  );

  const unifiedBlueprint = useMemo(
    () => (experience ? blueprintFromGroupTour(experience) : null),
    [experience],
  );
  const unifiedProposal = useMemo(
    () => (unifiedBlueprint ? blueprintToTravelProposalDTO(unifiedBlueprint) : null),
    [unifiedBlueprint],
  );

  if (!experience) {
    return (
      <div className="w-full max-w-3xl mx-auto py-24 text-center space-y-4">
        <Compass size={48} className="text-muted-foreground/40 mx-auto" />
        <h1 className="text-xl font-bold text-foreground">Experiência Não Encontrada</h1>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          Este roteiro ou hospedagem pode ter sido desativado pelo anfitrião.
        </p>
        <Button asChild className="rounded-lg font-bold">
          <Link to="/turismo">
            <ArrowLeft size={16} weight="bold" className="mr-2" />
            Explorar todas as experiências
          </Link>
        </Button>
      </div>
    );
  }

  const images = experience.gallery_urls?.length > 0 ? experience.gallery_urls : [experience.image_url];

  const unitPriceCents = experience.price_cents || 0;
  const totalPriceCents = unitPriceCents * guestsCount;

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Link do passeio copiado para a área de transferência!");
    }
  };

  // ── Booking Dialog compartilhado ──────────────────────────────────
  const isGroupExcursion = experience?.category === "group_tour" || experience?.category === "excursion";

  const renderBookingDialog = (triggerElement?: React.ReactNode) => {
    if (isGroupExcursion) {
      return (
        <SmartTravelBookingModal
          open={isBookingOpen}
          onOpenChange={setIsBookingOpen}
          tourId={experience.id}
          tourTitle={experience.title}
          destination={experience.destination || experience.location || "Destino"}
          basePriceCents={unitPriceCents}
          seats={Array.isArray((experience as any)?.seats) ? (experience as any).seats : []}
          layoutSnapshot={(experience as any)?.vehicle_layout_snapshot || null}
          pricingPolicy={{
            seat_selection_mode: (experience as any)?.seat_selection_mode || "free",
            default_seat_fee_cents: Number((experience as any)?.default_seat_fee_cents || 0),
            seat_category_fees: (experience as any)?.seat_category_fees || {},
            require_payment_to_select_seat: (experience as any)?.require_payment_to_select_seat !== false,
            seat_hold_minutes: Number((experience as any)?.seat_hold_minutes || 15),
          }}
          allowSharedRooms={true}
          singleSupplementCents={Math.round(unitPriceCents * 0.35)}
          maxInstallments={Math.max(1, Number((experience as any)?.max_installments || (experience as any)?.attributes?.max_installments) || 1)}
          applyDepositRule={Boolean((experience as any)?.apply_deposit_rule || (experience as any)?.attributes?.apply_deposit_rule)}
          depositPercent={Number((experience as any)?.deposit_percent || (experience as any)?.attributes?.deposit_percent || 0)}
          fullPaymentBeforeDeparture={Boolean((experience as any)?.full_payment_before_departure || (experience as any)?.attributes?.full_payment_before_departure)}
          departureDate={(experience as any)?.departure_date || null}
          onSuccess={(_res) => {
            setIsBookingOpen(false);
            toast.success("Reserva realizada com sucesso!");
          }}
        />
      );
    }

    return (
    <Dialog open={isBookingOpen} onOpenChange={setIsBookingOpen}>
      {triggerElement && <DialogTrigger asChild>{triggerElement}</DialogTrigger>}
      <DialogContent className="sm:max-w-lg sm:rounded-lg p-5 sm:p-8 bg-card border-border">
        <DialogHeader className="space-y-2">
          <DialogTitle className="text-lg font-black text-foreground">
            Reservar {experience.title}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Informe os dados dos participantes e a data para confirmação e emissão do voucher digital.
          </DialogDescription>
        </DialogHeader>

        {issuedVoucher ? (
          <div className="py-6 text-center space-y-4">
            <div className="size-12 rounded-lg bg-muted text-foreground flex items-center justify-center mx-auto border border-border/60">
              <CheckCircle size={28} weight="bold" />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-bold text-foreground">Voucher Confirmado</h4>
              <p className="text-xs text-muted-foreground">
                Sua reserva está confirmada. Você pode consultar seu voucher em "Minhas Viagens".
              </p>
              <div className="pt-2 font-mono font-bold text-sm text-foreground bg-muted p-2 rounded-lg border border-border/60">
                Código: {issuedVoucher.voucherCode}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <Button asChild className="flex-1 rounded-lg font-bold text-xs bg-foreground text-background h-11">
                <Link to="/conta/viagens">
                  <Compass size={16} weight="bold" className="mr-2" />
                  <span>Ver Minhas Viagens</span>
                </Link>
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setIsBookingOpen(false);
                  setIssuedVoucher(null);
                }}
                className="rounded-lg font-bold text-xs h-11"
              >
                Fechar
              </Button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              bookingMutation.mutate();
            }}
            className="space-y-4 pt-2"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-xs font-bold text-foreground flex items-center gap-2">
                  <CalendarDots size={14} weight="bold" />
                  <span>Data do Passeio *</span>
                </label>
                <Input
                  required
                  type="date"
                  value={desiredDate}
                  onChange={(e) => setDesiredDate(e.target.value)}
                  className="rounded-lg h-10 text-xs bg-background"
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-foreground flex items-center gap-2">
                  <Users size={14} weight="bold" />
                  <span>Nº Passageiros *</span>
                </label>
                <Input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={guestsCount}
                  onChange={(e) => handleGuestsCountChange(parseInt(e.target.value.replace(/\D/g, "")) || 1)}
                  className="rounded-lg h-10 text-xs bg-background font-mono"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <span className="text-xs font-bold text-foreground flex items-center gap-2">
                <IdentificationCard size={14} weight="bold" />
                <span>Dados dos Participantes</span>
              </span>
              <div className="space-y-2 max-h-44 overflow-y-auto no-scrollbar pr-1">
                {passengers.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-lg bg-muted/40">
                    <Input
                      required
                      placeholder={`Nome do participante ${idx + 1}`}
                      value={p.name}
                      onChange={(e) => handlePassengerChange(idx, "name", e.target.value)}
                      className="rounded-lg h-8 text-xs bg-background"
                    />
                    <Input
                      placeholder="CPF / Doc (opcional)"
                      inputMode="numeric"
                      value={p.document || ""}
                      onChange={(e) => handlePassengerChange(idx, "document", maskCpfProgressive(e.target.value))}
                      className="rounded-lg h-8 text-xs bg-background font-mono"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-2">
                <label className="text-xs font-bold text-foreground flex items-center gap-2">
                  <Phone size={14} weight="bold" />
                  <span>WhatsApp para contato *</span>
                </label>
                <Input
                  required
                  type="tel"
                  inputMode="tel"
                  placeholder="(49) 99999-9999"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(formatPhone(e.target.value))}
                  className="rounded-lg h-10 text-xs bg-background font-mono"
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-foreground flex items-center gap-2">
                  <EnvelopeSimple size={14} weight="bold" />
                  <span>E-mail para o voucher *</span>
                </label>
                <Input
                  required
                  type="email"
                  placeholder="seu.email@exemplo.com"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="rounded-lg h-10 text-xs bg-background"
                />
              </div>
            </div>

            {totalPriceCents > 0 && (
              <div className="p-4 rounded-lg bg-muted/50 flex items-center justify-between text-xs font-bold">
                <span className="text-muted-foreground">
                  Total ({guestsCount}x {formatMoney(unitPriceCents)}):
                </span>
                <span className="text-sm font-black text-foreground">{formatMoney(totalPriceCents)}</span>
              </div>
            )}

            <Button
              type="submit"
              disabled={bookingMutation.isPending}
              className="w-full rounded-lg font-bold h-11 text-xs bg-foreground text-background mt-2"
            >
              {bookingMutation.isPending ? (
                <>
                  <CircleNotch size={16} className="animate-spin mr-2" />
                  Confirmando...
                </>
              ) : (
                "Confirmar Reserva"
              )}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
    );
  };

  // ── Rule 23: Modo Proprietário Canônico derivado da sessão segura ────
  const isOwner = Boolean(
    (session?.id || session?.user?.id) &&
      (session.id === (experience as any)?.author_profile_id ||
        session.user?.id === (experience as any)?.author_profile_id ||
        session.id === (experience as any)?.user_id ||
        session.user?.id === (experience as any)?.user_id ||
        session.role === "platform_admin" ||
        session.store_id === experience?.store_id ||
        session.memberships?.some((m: any) => m.store_id === experience?.store_id))
  );

  // ── Vista Editorial Unificada (ProposalWebShowcase + Blocos Excursão) ──
  if (viewMode === "unified_editorial" && unifiedBlueprint && unifiedProposal) {
    const rawWa = String(experience.contact_whatsapp || "").replace(/\D/g, "");
    const whatsappHref = rawWa
      ? `https://wa.me/${rawWa.startsWith("55") ? rawWa : `55${rawWa}`}?text=${encodeURIComponent(`Olá! Tenho interesse em "${experience.title}".`)}`
      : null;

    return (
      <div className="w-full min-h-screen bg-background">
        <div className="max-w-6xl mx-auto px-2 sm:px-4 pt-3 pb-2 flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/turismo"
            className="h-11 min-h-11 px-3 rounded-lg flex items-center justify-center text-xs font-semibold text-muted-foreground hover:text-foreground group gap-2 hover:bg-muted/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Voltar para Turismo"
          >
            <ArrowLeft size={18} weight="bold" className="group-hover:-translate-x-1 transition-transform" />
            <span>Voltar para Turismo</span>
          </Link>

          <div className="flex items-center gap-2">
            {isOwner && (
              <Button
                asChild
                variant="outline"
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Link
                  to={
                    isGroupExcursion
                      ? (`/workspace/turismo/grupos/$id` as any)
                      : (`/workspace/turismo` as any)
                  }
                  params={isGroupExcursion ? ({ id: experience.id } as any) : undefined}
                >
                  <PencilSimple size={14} weight="bold" />
                  <span>Editar Excursão</span>
                </Link>
              </Button>
            )}

            {isOwner && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/50 border border-border/60">
              <button
                type="button"
                onClick={() => setViewMode("unified_editorial")}
                aria-pressed={viewMode === "unified_editorial"}
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs font-bold rounded-lg transition-colors cursor-pointer bg-background text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Vitrine Editorial
              </button>
              <button
                type="button"
                onClick={() => setViewMode("standard")}
                aria-pressed={false}
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs font-bold rounded-lg transition-colors cursor-pointer text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Pré-visualização Padrão
              </button>
            </div>
            )}
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-2 sm:px-4">
          <ProposalWebShowcase
            proposal={unifiedProposal}
            ctaLabel={isGroupExcursion ? "Reservar Poltrona & Vaga" : "Solicitar Reserva"}
            onAcceptClick={handleOpenBooking}
            whatsappHref={whatsappHref}
            supplementarySlot={
              <ExcursionAndPackageBlocks
                tourId={experience.id}
                seats={unifiedBlueprint.publicSeats}
                layoutSnapshot={(experience as any)?.vehicle_layout_snapshot || null}
                pricingPolicy={{
                  seat_selection_mode: (experience as any)?.seat_selection_mode || "free",
                  default_seat_fee_cents: Number((experience as any)?.default_seat_fee_cents || 0),
                  seat_category_fees: (experience as any)?.seat_category_fees || {},
                  require_payment_to_select_seat: (experience as any)?.require_payment_to_select_seat !== false,
                  seat_hold_minutes: Number((experience as any)?.seat_hold_minutes || 15),
                }}
                totalSeats={unifiedBlueprint.totalSeats}
                availableSeats={unifiedBlueprint.availableSeats}
                busCompanyName={unifiedBlueprint.busCompanyName}
                boardingPoints={unifiedBlueprint.boardingPoints}
                pricingTiers={unifiedBlueprint.pricingTiers}
                extraOptions={unifiedBlueprint.extraOptions}
                onOpenBooking={handleOpenBooking}
              />
            }
          />
        </div>

        {renderBookingDialog()}
        <TravelQuoteModal
          open={isTravelQuoteOpen}
          onOpenChange={setIsTravelQuoteOpen}
          defaultDestination={experience.destination || experience.location || experience.title}
          defaultTripType={experience.category === "hospedagens" ? "hotel_only" : "air_package"}
        />
        <ActionAuthGuardModal {...modalProps} />
      </div>
    );
  }

  // ── Vista Standard ────────────────────────────────────────────────
  return (
    <>
      <div className="w-full max-w-6xl mx-auto space-y-6 pb-24 px-0 sm:px-4 md:px-0">
        <ProductTelemetry
          storeId={experience.store_id}
          productId={experience.id}
          productTitle={experience.title}
          description={experience.description || "Experiência turística e passeios"}
          priceCents={experience.price_cents || 0}
          imageUrl={experience.image_url}
          slug={experience.id}
          category={experience.category || "Turismo"}
        />

        {/* ── Rule 23: Owner Edit Mode Banner no Modo Standard ── */}
        {isOwner && (
          <div className="bg-muted/60 border border-border/80 rounded-lg px-4 py-3 flex items-center justify-between text-xs text-foreground">
            <div className="flex items-center gap-2">
              <span className="inline-block size-2 rounded-full bg-primary" />
              <span className="font-medium">Modo Proprietário: Você administra esta experiência.</span>
            </div>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-7 text-xs font-semibold rounded-lg border-border/80 min-h-11 sm:min-h-0"
            >
              <Link to={(isGroupExcursion ? `/workspace/turismo/grupos/${experience.id}` : `/workspace/turismo`) as any}>
                <PencilSimple size={14} className="mr-2" />
                {isGroupExcursion ? "Gerenciar Excursão" : "Painel de Turismo"}
              </Link>
            </Button>
          </div>
        )}

        {/* ── 1. Top Navigation & Breadcrumb ── */}
        <div className="flex items-center justify-between pt-2">
          <Link
            to="/turismo"
            className="size-11 sm:size-auto rounded-full sm:rounded-none flex items-center justify-center text-xs font-bold text-muted-foreground hover:text-foreground transition-colors group gap-2 hover:bg-muted/80 sm:hover:bg-transparent"
            aria-label="Voltar para Turismo"
          >
            <ArrowLeft size={18} weight="bold" className="group-hover:-translate-x-1 transition-transform" />
            <span className="hidden sm:inline">Voltar para Turismo</span>
          </Link>

          <div className="flex items-center gap-2">
            {isOwner && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="rounded-lg font-bold text-xs gap-2 h-9 min-h-11 sm:min-h-0"
              >
                <Link to={`/workspace/turismo` as any}>
                  <PencilSimple size={14} weight="bold" />
                  <span>Editar</span>
                </Link>
              </Button>
            )}

            <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/50 border border-border/60">
              <button
                type="button"
                onClick={() => setViewMode("unified_editorial")}
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 text-xs font-bold rounded-lg transition-colors text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Vitrine Editorial
              </button>
              <button
                type="button"
                onClick={() => setViewMode("standard")}
                className="px-3 py-1 text-xs font-bold rounded-lg transition-colors bg-background text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Página Padrão
              </button>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleShare}
              className="rounded-lg font-semibold text-xs gap-2 h-9 min-h-11 sm:min-h-0"
            >
              <ShareNetwork size={16} weight="bold" />
              <span>Compartilhar</span>
            </Button>
          </div>
        </div>

        {/* ── 2. Header & Title Block ── */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-xs font-medium bg-muted/60 text-foreground">
              {experience.badge_label || "Experiência"}
            </Badge>
            {(experience.rating ?? 0) > 0 && (
              <div className="flex items-center gap-1 text-xs font-medium text-foreground bg-muted/60 px-2 py-1 rounded-md border border-border/40">
                <Star size={13} weight="fill" className="text-foreground" />
                <span>{(experience.rating ?? 0).toFixed(1)}</span>
              </div>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight text-foreground">
            {experience.title}
          </h1>

          {experience.subtitle && (
            <p className="text-sm sm:text-base text-muted-foreground font-medium">{experience.subtitle}</p>
          )}

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm text-muted-foreground font-medium pt-1">
            <span className="flex items-center gap-2">
              <MapPin size={16} weight="bold" className="text-foreground shrink-0" />
              <span>{experience.location}</span>
            </span>
            <span className="flex items-center gap-2">
              <Clock size={16} weight="bold" className="text-foreground shrink-0" />
              <span>Duração: {experience.duration}</span>
            </span>
            <span className="flex items-center gap-2">
              <Compass size={16} weight="bold" className="text-foreground shrink-0" />
              <span>Anfitrião: {experience.provider_name}</span>
            </span>
          </div>
        </div>

        {/* ── 3. Visual Gallery ── */}
        <div className="space-y-3">
          <div className="relative w-full aspect-video sm:aspect-21/9 rounded-lg border border-border/60 overflow-hidden bg-muted">
            <img
              src={images[activeImage] || experience.image_url}
              alt={experience.title}
              className="size-full object-cover"
            />
          </div>

          {images.length > 1 && (
            <div className="flex gap-3 overflow-x-auto scroll-area-carousel no-scrollbar pb-2">
              {images.map((img: string, idx: number) => (
                <button
                  key={idx}
                  onClick={() => setActiveImage(idx)}
                  className={`relative w-20 sm:w-24 aspect-video rounded-lg overflow-hidden border-2 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    activeImage === idx ? "border-foreground" : "border-transparent opacity-70 hover:opacity-100"
                  }`}
                >
                  <img src={img} alt={`Thumb ${idx}`} className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── 4. Main Content Grid ── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Left Column */}
          <div className="md:col-span-2 space-y-8">
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-foreground">Sobre a Experiência</h2>
              <div className="text-sm sm:text-base text-muted-foreground leading-relaxed whitespace-pre-line">
                {experience.description}
              </div>
            </section>

            {/* Previsão do Tempo Real via wttr.in (Regra 21) */}
            {experience.location && (
              <div className="space-y-2">
                <WeatherWidget city={experience.location.split(",")[0].trim()} />
              </div>
            )}

            {/* Mapa de Localização e Destino Oficial */}
            {(meta.lat && meta.lng) ? (
              <section className="space-y-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <MapPin size={18} weight="bold" className="text-primary" />
                  <span>Localização e Pontos de Referência</span>
                </h3>
                <div className="h-56 sm:h-64 w-full rounded-lg overflow-hidden border border-border/60 shadow-2xs">
                  <MapLibreCanvas
                    center={{ lat: Number(meta.lat), lng: Number(meta.lng) }}
                    zoom={13}
                    markers={[
                      {
                        id: "tour-loc",
                        lat: Number(meta.lat),
                        lng: Number(meta.lng),
                        title: experience.title,
                        category: "Passeio / Destino",
                      },
                    ]}
                    className="size-full"
                  />
                </div>
              </section>
            ) : null}

            {/* Roteiro Dia a Dia (Regra 19 — só renderiza se cadastrado) */}
            {canonicalItinerary.length > 0 && (
              <TravelItineraryTimeline days={canonicalItinerary} />
            )}

            {/* O que está incluso */}
            {experience.included_items && experience.included_items.length > 0 && (
              <section className="space-y-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <CheckCircle size={18} weight="bold" className="text-emerald-600 dark:text-emerald-400" />
                  <span>O que está incluso no pacote</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {experience.included_items.map((item: string, idx: number) => (
                    <div
                      key={idx}
                      className="flex items-center gap-3 p-3 rounded-lg border border-border/60 bg-card text-xs font-medium text-foreground"
                    >
                      <CheckCircle size={14} weight="bold" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Documentação — Regra 19: só renderiza se campos reais existirem no banco */}
            {(experience.documentation_notes || experience.hotel_policies) && (
              <section className="p-5 rounded-lg bg-muted/20 border border-border/60 space-y-4">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <ShieldCheck size={18} weight="bold" className="text-primary" />
                  <span>Informações Importantes e Documentação</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {experience.documentation_notes && (
                    <div className="p-3 rounded-lg bg-card border border-border/40 space-y-1">
                      <span className="font-bold text-foreground block"> Documentação de Viagem:</span>
                      <p className="text-muted-foreground leading-relaxed">{experience.documentation_notes}</p>
                    </div>
                  )}
                  {experience.hotel_policies && (
                    <div className="p-3 rounded-lg bg-card border border-border/40 space-y-1">
                      <span className="font-bold text-foreground block"> Políticas de Hotelaria & Bagagem:</span>
                      <p className="text-muted-foreground leading-relaxed">{experience.hotel_policies}</p>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* O que levar */}
            {experience.what_to_bring && experience.what_to_bring.length > 0 && (
              <section className="space-y-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <SuitcaseRolling size={18} weight="bold" className="text-primary" />
                  <span>Recomendações / O que levar</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {experience.what_to_bring.map((item: string, idx: number) => (
                    <div
                      key={idx}
                      className="flex items-center gap-3 p-3 rounded-lg border border-border/60 bg-card text-xs font-medium text-foreground"
                    >
                      <span className="size-1.5 rounded-full bg-primary shrink-0" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Right Column: Pricing */}
          <aside className="space-y-4">
            <div className="p-6 rounded-lg border border-border/60 bg-card space-y-5 sticky top-20">
              <div>
                <span className="text-xs text-muted-foreground font-medium block">Valor da Experiência</span>
                <div className="text-2xl font-black text-foreground mt-1">{experience.price_display}</div>
              </div>

              <Button
                onClick={handleOpenBooking}
                className="w-full rounded-lg font-bold h-12 text-sm bg-foreground text-background gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Ticket size={18} weight="bold" />
                <span>Reservar</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => setIsTravelQuoteOpen(true)}
                className="w-full rounded-lg font-bold h-11 text-xs border-border gap-2 cursor-pointer bg-card hover:bg-muted/50"
              >
                <SlidersHorizontal size={16} weight="bold" className="text-primary" />
                <span>Personalizar Viagem / Cotar Outras Datas</span>
              </Button>

              {experience.contact_whatsapp && (
                <ProtectedContactButton
                  phone={experience.contact_whatsapp}
                  storeId={(experience as any).store_id || null}
                  entityType="tourism"
                  entityId={experience.id}
                  entityTitle={experience.title}
                  niche={experience.category || "turismo"}
                  variant="outline"
                  size="lg"
                  label="Conversar no WhatsApp"
                  className="w-full rounded-lg font-bold h-11 text-xs border-border gap-2"
                />
              )}

              <div className="pt-3 space-y-2 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} weight="bold" className="text-foreground shrink-0" />
                  <span>Experiência verificada e curada pelo ecossistema Waesy.</span>
                </div>
              </div>
            </div>
          </aside>
        </div>

        <TravelQuoteModal
          open={isTravelQuoteOpen}
          onOpenChange={setIsTravelQuoteOpen}
          defaultDestination={experience.location_name || experience.title}
          defaultTripType={
            experience.category === "hospedagens"
              ? "hotel_only"
              : (experience.category as string) === "cruzeiro"
                ? "cruise"
                : "air_package"
          }
        />
      </div>

      {/* ── Sticky Bottom CTA Bar (Mobile Only) — Regra 12: Thumb Zone / 3 Toques ── */}
      <div className="fixed bottom-0 left-0 right-0 z-30 md:hidden pb-safe bg-background border-t border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <span className="text-xs text-muted-foreground font-semibold block leading-none">A partir de</span>
            <span className="text-base font-black font-mono text-foreground leading-tight">
              {experience.price_display || "Consulte"}
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsTravelQuoteOpen(true)}
            className="rounded-lg font-bold text-xs h-11 px-4 border-border"
          >
            <SlidersHorizontal size={15} weight="bold" className="mr-2" />
            Cotar
          </Button>
          <Button
            size="sm"
            onClick={handleOpenBooking}
            className="rounded-lg font-bold text-xs h-11 px-5 bg-foreground text-background"
          >
            <Ticket size={15} weight="bold" className="mr-2" />
            Reservar
          </Button>
        </div>
      </div>

      {renderBookingDialog()}
      <ActionAuthGuardModal {...modalProps} />
    </>
  );
}
