import React, { useState } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import { Grid, Building2, Calendar, Compass, ArrowLeft, Share2, CheckCircle2, Plane, MapPin, MessageCircle, Maximize2, Edit3, Settings, CreditCard, QrCode, Truck, ShieldCheck, Star, Award, HeartHandshake, ImagePlus, Clock, Utensils, Car, Home as HomeIcon, Briefcase, Wrench, FileArchive, Tag, BadgePercent, Check, Info, ExternalLink, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Handshake, Landmark, Coins, Receipt, FileSpreadsheet, BookOpenCheck, ShieldAlert, Bus, Ship, Train, Navigation, Route as RouteIcon, X, Users, Phone, Mail, MessageSquare, Send, Store as StoreIcon, User, Download, Loader2, FileText, Smartphone, Laptop, Tv, Gamepad2, Armchair, Shirt, GraduationCap, Crown, Bed, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/money";
import { trackAndOpenWhatsApp } from "@/lib/whatsapp";
import { registerClassifiedLead } from "@/services/company-mvp.functions";
import { getDigitalDownloadSignedUrl } from "@/services/classifieds.functions";
import { getEducationLabel, getExperienceLabel, getRegimeLabel, getWorkplaceModelLabel } from "@/lib/classifieds/canonical-hiring";
import { MapLibreCanvas } from "@/components/mobility/maplibre-canvas";
import { FavoriteButton } from "@/components/common/favorite-button";
import { LeadFormModal } from "@/components/leads/lead-form-modal";
import { resolveClassifiedNiche, getClassifiedFeatureCards, getClassifiedPaymentMethods, getClassifiedHeroHighlight, getClassifiedEditorialSpecs, getClassifiedPrimaryCtaLabel } from "@/lib/classifieds/semantics";
import { formatDate } from "@/lib/datetime";
import { WeatherWidget } from "@/components/classifieds/weather-widget";
import { VerifiedBadge } from "@/components/common/VerifiedBadge";
import { DepartureOption, CANONICAL_BUS_CATEGORIES, CANONICAL_GUIDE_SERVICES, CANONICAL_TRANSFER_VEHICLES, DEPARTURE_STATUS_CONFIG } from "@/lib/classifieds/canonical-airports";
import { cn } from "@/lib/utils";
import { TravelBookingDossierModal } from "./travel-booking-dossier-modal";
import { TravelPromoFlyerModal } from "@/components/tourism/promotional-flyer/travel-promo-flyer-modal";
import { TravelFlightItineraryCard } from "./travel-flight-itinerary-card";
import { formatFlightStopsSummary } from "@/lib/tourism/flight-connections";
import { NicheSpecificationsDisplay } from "@/components/common/niche-specifications-display";
import { resolveClassifiedDetailedSpecs } from "@/lib/classifieds/canonical-specs-resolver";
import { evaluateOfferLifecycleState } from "@/lib/travel/excelencia-offer-engine";


export interface EditorialShowcaseViewProps {
  classified: any;
  isOwner?: boolean;
  onOpenBookingModal?: (selectedDeparture?: DepartureOption) => void;
  onOpenProposalModal?: () => void;
  onEditClassified?: () => void;
  onOpenCompanionCard?: () => void;
  previewViewport?: "mobile" | "desktop";
  ctaLabelOverride?: string;
  ctaDisabled?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Disclaimers Canônicos de Valores Flutuantes & Demonstrativos
// ─────────────────────────────────────────────────────────────────────────────
const DISCLAIMER_LABELS: Record<string, string> = {
  demonstrative: "Valor ilustrativo / demonstrativo — proposta final emitida sob consulta conforme especificações.",
  subject_to_availability: "Preço e disponibilidade sujeitos a alteração e confirmação de estoque sem aviso prévio.",
  seasonal: "Tarifa promocional válida para baixa temporada e dias úteis.",
  exchange_rate: "Valores sujeitos a flutuação cambial, taxas governamentais e tarifas dinâmicas.",
  custom: "Consulte condições comerciais atualizadas diretamente com o anunciante.",
};

export function EditorialShowcaseView({
  classified,
  isOwner = false,
  onOpenBookingModal,
  onOpenProposalModal,
  onEditClassified,
  onOpenCompanionCard,
  previewViewport,
  ctaLabelOverride,
  ctaDisabled = false,
}: EditorialShowcaseViewProps) {
  const isForcedMobile = previewViewport === "mobile";
  const isForcedDesktop = previewViewport === "desktop";
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"grid" | "resort" | "itinerary" | "explore">("resort");
  const [activeStoryModal, setActiveStoryModal] = useState<any | null>(null);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [isBookingDossierOpen, setIsBookingDossierOpen] = useState(false);
  const [isLeadFormModalOpen, setIsLeadFormModalOpen] = useState(false);
  const [isPromoFlyerOpen, setIsPromoFlyerOpen] = useState(false);
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [isInstallmentsModalOpen, setIsInstallmentsModalOpen] = useState(false);
  const [selectedDepartureId, setSelectedDepartureId] = useState<string | null>(null);
  const [contactMessage, setContactMessage] = useState("");
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [isDownloadingDigital, setIsDownloadingDigital] = useState(false);
  const [showAllInstallments, setShowAllInstallments] = useState(false);
  const [showChatInput, setShowChatInput] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [showDesktopInstallments, setShowDesktopInstallments] = useState(false);
  const [selectedVideoUrl, setSelectedVideoUrl] = useState<string | null>(null);
  const [isPixPaymentModalOpen, setIsPixPaymentModalOpen] = useState(false);

  const images: string[] =
    (Array.isArray(classified?.images) && classified.images.length > 0 ? classified.images : null) ||
    (Array.isArray(classified?.photos) && classified.photos.length > 0 ? classified.photos : null) ||
    (Array.isArray(classified?.media) && classified.media.length > 0 ? classified.media : null) ||
    [];

  const feedMedia: any[] =
    (Array.isArray(classified?.feed_media) && classified.feed_media.length > 0 ? classified.feed_media : null) ||
    (Array.isArray(classified?.attributes?.feed_media) && classified.attributes.feed_media.length > 0 ? classified.attributes.feed_media : null) ||
    (Array.isArray(classified?.attributes?.feed_images) && classified.attributes.feed_images.length > 0 ? classified.attributes.feed_images : null) ||
    (Array.isArray(classified?.attributes?.travel?.feed_images) && classified.attributes.travel.feed_images.length > 0 ? classified.attributes.travel.feed_images : null) ||
    (Array.isArray(classified?.feed_images) && classified.feed_images.length > 0 ? classified.feed_images : null) ||
    [];

  const feedImages = feedMedia;

  // ── Atalhos de Teclado Desktop para Galeria & Modal Ampliado ─────────────
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (images.length <= 1) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        const nextIdx = (activeImageIndex + 1) % images.length;
        setActiveImageIndex(nextIdx);
        if (fullscreenImage) {
          setFullscreenImage(images[nextIdx]);
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const prevIdx = (activeImageIndex - 1 + images.length) % images.length;
        setActiveImageIndex(prevIdx);
        if (fullscreenImage) {
          setFullscreenImage(images[prevIdx]);
        }
      } else if (e.key === "Escape" && fullscreenImage) {
        setFullscreenImage(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [images, activeImageIndex, fullscreenImage]);

  const handleDownloadDigitalFile = async () => {
    if (!classified?.id) return;
    setIsDownloadingDigital(true);
    try {
      const res = await getDigitalDownloadSignedUrl({
        data: { classifiedId: classified.id },
      });
      if (res?.downloadUrl) {
        window.open(res.downloadUrl, "_blank");
        toast.success(`Download de "${res.fileName}" liberado com sucesso!`);
      } else {
        toast.error("Link de download não disponível no momento.");
      }
    } catch (err: any) {
      console.error("Erro ao baixar arquivo:", err);
      toast.error(err?.message || "Falha ao gerar link de download.");
    } finally {
      setIsDownloadingDigital(false);
    }
  };

  const attrs = classified?.attributes || {};
  const nicheDef = resolveClassifiedNiche(classified);
  const nicheId = String(attrs.niche || nicheDef.id || "goods").toLowerCase();
  const isTravel = nicheId === "travel" || nicheId.includes("viag") || nicheId.includes("tour") || classified?.category === "travel";
  const isHospitality = nicheId === "hospitality_stay" || nicheId.includes("hosped") || nicheId.includes("temporada");
  const featureList = React.useMemo(() => resolveClassifiedDetailedSpecs(classified), [classified]);
  const offerLifecycle = React.useMemo(() => evaluateOfferLifecycleState({ status: classified?.status === "archived" ? "archived" : undefined, expiresAt: attrs?.offer_expires_at || attrs?.expires_at || classified?.expires_at || null }), [classified?.status, classified?.expires_at, attrs?.offer_expires_at, attrs?.expires_at]);

  // Inclusões dinâmicas para o flyer promocional
  const travelPromoInclusions = React.useMemo(() => {
    const list: string[] = [];
    const flight = attrs.flight_details;
    if (flight?.departure_iata || flight?.arrival_iata || flight?.transport_type === "airplane") {
      const origin = flight?.departure_iata ? `desde ${flight.departure_iata}` : "";
      list.push(`Aéreos ${origin}`.trim());
    }

    const lodgingsList = Array.isArray(attrs.lodgings) ? attrs.lodgings : [];
    const hasLodging = lodgingsList.length > 0 || Boolean(attrs.meal_plan);
    if (attrs.meal_plan) {
      if (attrs.meal_plan === "all_inclusive") list.push("Hospedagem All Inclusive");
      else if (attrs.meal_plan === "cafe") list.push("Hospedagem com café");
      else if (attrs.meal_plan === "meia_pensao") list.push("Hospedagem meia pensão");
      else if (attrs.meal_plan === "completa") list.push("Hospedagem pensão completa");
      else list.push(`Hospedagem (${attrs.meal_plan})`);
    } else if (hasLodging) {
      list.push("Hospedagem inclusa");
    }

    const bioBullets: string[] = Array.isArray(attrs.bio_bullets) ? attrs.bio_bullets : [];
    bioBullets.forEach((bullet) => {
      const b = String(bullet).trim();
      if (!b || list.length >= 4 || list.includes(b)) return;
      list.push(b);
    });

    const realTransfersAndTours: any[] = Array.isArray(attrs.transfers_and_tours)
      ? attrs.transfers_and_tours
      : [];
    realTransfersAndTours.forEach((item: any) => {
      const title = String(item?.title || "").trim();
      if (title && item?.type !== "optional" && list.length < 4 && !list.includes(title)) {
        list.push(title);
      }
    });

    return list.slice(0, 4);
  }, [attrs.flight_details, attrs.lodgings, attrs.meal_plan, attrs.bio_bullets, attrs.transfers_and_tours]);
  const isGoods = nicheId === "goods" || nicheId.includes("goods") || nicheId.includes("desapego") || attrs.desapego_subcategory || (!isTravel && !isHospitality && !nicheId.includes("veic") && !nicheId.includes("imov") && !nicheId.includes("serv") && !nicheId.includes("vaga") && !nicheId.includes("food") && !nicheId.includes("doacao") && !nicheId.includes("digit") && !nicheId.includes("assinatura") && !nicheId.includes("equip"));

  // ── Modalidade de Preço & Dinamismo ──────────────────────────────────────────
  const pricingType: string = attrs.pricing_type || (classified?.negotiable ? "fixed" : "fixed");
  const priceDisclaimerKey: string = attrs.price_disclaimer || "none";
  const customDisclaimer: string = attrs.custom_disclaimer || "";
  const priceMinCents: number | undefined = attrs.price_min_cents;
  const priceMaxCents: number | undefined = attrs.price_max_cents;

  const disclaimerText =
    priceDisclaimerKey === "custom" && customDisclaimer
      ? customDisclaimer
      : DISCLAIMER_LABELS[priceDisclaimerKey] || null;

  // ── Regras de Pagamento (Mescla payment_rules + attrs para evitar deriva) ──
  const paymentRules = (attrs.payment_rules && typeof attrs.payment_rules === "object")
    ? (attrs.payment_rules as Record<string, any>)
    : {};
  const priceCents = classified?.price_cents || 0;
  const maxInstallments = Math.max(
    1,
    Number(paymentRules.max_installments) || 0,
    Number(attrs.max_installments) || 0,
    1,
  );
  const cardInterestFree =
    paymentRules.card_interest_free !== undefined
      ? !!paymentRules.card_interest_free
      : attrs.card_interest_free !== undefined
        ? !!attrs.card_interest_free
        : true;
  const installmentCents =
    priceCents > 0 && maxInstallments > 1
      ? Math.round(priceCents / maxInstallments)
      : priceCents;

  const acceptsPix = paymentRules.accepts_pix !== undefined ? !!paymentRules.accepts_pix : (attrs.accepts_pix !== undefined ? !!attrs.accepts_pix : true);
  const pixDiscountPercent = Number(paymentRules.pix_discount_percent ?? attrs.pix_discount_percent) || 0;
  const acceptsCard = paymentRules.accepts_card !== undefined ? !!paymentRules.accepts_card : (attrs.accepts_card !== undefined ? !!attrs.accepts_card : true);
  const acceptsBoleto = Boolean(paymentRules.accepts_boleto ?? attrs.accepts_boleto);
  const boletoDueDays = Number(paymentRules.boleto_due_days ?? attrs.boleto_due_days) || 3;
  const acceptsBoletoInstallments = Boolean(paymentRules.accepts_boleto_installments ?? attrs.accepts_boleto_installments);
  const maxBoletoInstallments = Math.max(1, Number(paymentRules.max_boleto_installments ?? attrs.max_boleto_installments) || 1);
  const boletoMinDownPaymentCents = paymentRules.boleto_min_down_payment_cents ?? attrs.boleto_min_down_payment_cents;
  const boletoNotes = paymentRules.boleto_notes || attrs.boleto_notes || "";
  const acceptsCarne = Boolean(paymentRules.accepts_carne ?? attrs.accepts_carne);
  const maxCarneInstallments = Math.max(1, Number(paymentRules.max_carne_installments ?? attrs.max_carne_installments) || 1);
  const carneGraceDays = Number(paymentRules.carne_grace_days ?? attrs.carne_grace_days) || 30;
  const carneMinDownPaymentCents = paymentRules.carne_min_down_payment_cents ?? attrs.carne_min_down_payment_cents;
  const carneNotes = paymentRules.carne_notes || attrs.carne_notes || "";
  const acceptsCash = paymentRules.accepts_cash !== undefined ? !!paymentRules.accepts_cash : (attrs.accepts_cash !== undefined ? !!attrs.accepts_cash : true);
  const acceptsTrade = Boolean(paymentRules.accepts_trade ?? attrs.accepts_trade ?? classified?.accepts_trade);
  const tradeNotes = paymentRules.trade_notes || attrs.trade_notes || "";
  const acceptsFinancing = Boolean(paymentRules.accepts_financing ?? attrs.accepts_financing);
  const financingNotes = paymentRules.financing_notes || attrs.financing_notes || "";
  const cancellationPolicy = String(attrs.cancellation_policy || "").trim();

  // ── Anunciante / Loja Parceira / Verificação (Isolamento Estrito Empresa vs Anunciante) ──
  const store = classified?.store;
  const authorProfile = classified?.profiles;
  const isCompany = Boolean(classified?.store_id && store?.id);
  const advertiserName = isCompany ? (store?.name || "Loja Oficial") : (authorProfile?.full_name || "Anunciante");
  const advertiserAvatar = isCompany ? store?.logo_url : authorProfile?.avatar_url;

  // ── Privacidade de Endereço / Localização (LGPD & Anti-Tracking) ──
  const hideLocation = Boolean(
    attrs.hide_location ||
    attrs.hide_address ||
    attrs.location_privacy === "hidden" ||
    authorProfile?.hide_location
  );

  const advertiserCity = hideLocation
    ? null
    : isCompany
    ? (store?.city ? `${store.city}${store.state ? ` • ${store.state}` : ""}` : (classified?.city || "Brasil"))
    : (classified?.location_name || classified?.city || "Brasil");
  const advertiserPhone = classified?.contact_whatsapp || classified?.whatsapp || (isCompany ? store?.phone : authorProfile?.phone);
  const advertiserEmail = classified?.contact_email || (isCompany ? store?.email : null);
  const storeProfileUrl = isCompany
    ? (store?.id ? `/perfil-da-loja?storeId=${store.id}` : store?.slug ? `/perfil-da-loja?slug=${store.slug}` : null)
    : (authorProfile?.id ? `/membro/${authorProfile.id}` : null);

  const effectivePixKey: string | null =
    classified?.pix_key ||
    attrs?.pix_key ||
    (isCompany ? (store?.pix_key || store?.settings?.pix_key) : null) ||
    null;
  const effectivePixReceiver: string | null =
    (isCompany ? store?.name : authorProfile?.full_name) || classified?.author_name || null;
  const effectivePaymentLink: string | null =
    attrs?.payment_link ||
    classified?.payment_link ||
    attrs?.external_payment_url ||
    null;

  // ── Parcelamento com ou sem juros ─────────────────────────────────────────
  const installmentsInterestFree = attrs.installments_interest_free !== false;

  // ── Destaques e Diferenciais ──────────────────────────────────────────────
  const storyHighlights = Array.isArray(attrs.story_highlights) ? attrs.story_highlights : [];
  const bioBullets: string[] = Array.isArray(attrs.bio_bullets) ? attrs.bio_bullets : [];
  const flightDetails = attrs.flight_details || null;
  const rawTransportType: string = flightDetails?.transport_type || attrs.transport_type || "";
  const transportType: string =
    rawTransportType === "flight" || rawTransportType === "aereo"
      ? "airplane"
      : rawTransportType === "terrestre" || rawTransportType === "onibus"
      ? "bus"
      : rawTransportType === "cruzeiro"
      ? "cruise"
      : rawTransportType === "misto"
      ? "combo"
      : rawTransportType === "ferrovia" || rawTransportType === "trem"
      ? "train"
      : rawTransportType === "rodoviario"
      ? "car"
      : rawTransportType;
  const itineraryDays = Array.isArray(attrs.itinerary_days) && attrs.itinerary_days.length > 0
    ? attrs.itinerary_days
    : Array.isArray(classified?.itinerary_days) && classified.itinerary_days.length > 0
    ? classified.itinerary_days
    : Array.isArray(attrs.itinerary) && attrs.itinerary.length > 0
    ? attrs.itinerary
    : [];
  const departureOptions: DepartureOption[] = Array.isArray(attrs.departure_options) ? attrs.departure_options : [];
  const selectedDeparture = departureOptions.find((d: DepartureOption) => (d.id || "") === selectedDepartureId) || null;

  const departureCity: string =
    attrs.departure_city ||
    flightDetails?.departure_city ||
    attrs.origin_city ||
    (!hideLocation && classified?.location_name ? classified.location_name : "") ||
    "";

  const destinationCity: string =
    attrs.destination_city ||
    attrs.destination ||
    flightDetails?.arrival_city ||
    flightDetails?.destination ||
    "";

  // ── Hospedagens Cadastradas no Pacote de Turismo ──
  const travelLodgings = React.useMemo(() => {
    if (Array.isArray(attrs.lodgings) && attrs.lodgings.length > 0) return attrs.lodgings;
    if (Array.isArray(attrs.hotels) && attrs.hotels.length > 0) return attrs.hotels;
    if (attrs.hotel_details) return Array.isArray(attrs.hotel_details) ? attrs.hotel_details : [attrs.hotel_details];
    if (attrs.hotel_name) {
      return [{
        id: "primary-hotel",
        name: attrs.hotel_name,
        type: attrs.hotel_type || "hotel",
        stars: attrs.hotel_stars || 4,
        city: attrs.destination_city || destinationCity || "",
        address: attrs.hotel_address || "",
        regime: attrs.meal_plan || "Café da Manhã",
        description: attrs.hotel_description || "",
        amenities: attrs.hotel_amenities || attrs.amenities || [],
        checkin_time: attrs.checkin_time || "14:00",
        checkout_time: attrs.checkout_time || "11:00",
      }];
    }
    return [];
  }, [attrs, destinationCity]);

  // ── Estatísticas do Topo (Polimórficas por Nicho — Zero Fake Fallback) ──
  const getHeaderStats = () => {
    const list: { label: string; val: string }[] = [];

    if (isTravel) {
      if (attrs.duration_text) list.push({ label: "Duração", val: attrs.duration_text });
      if (attrs.meal_plan) list.push({ label: "Regime", val: attrs.meal_plan });
      if (attrs.guests_text || attrs.vacancies_text) list.push({ label: "Vagas", val: attrs.guests_text || attrs.vacancies_text });
      return list;
    }
    if (nicheId.includes("alim") || nicheId.includes("gastro") || nicheId.includes("restaurante")) {
      if (attrs.prep_time) list.push({ label: "Preparo", val: attrs.prep_time });
      if (attrs.meal_type) list.push({ label: "Tipo", val: attrs.meal_type.replace(/_/g, " ") });
      if (Array.isArray(attrs.service_modes) && attrs.service_modes.length > 0) {
        list.push({ label: "Entrega", val: attrs.service_modes.includes("motolink") ? "Delivery" : "Retirada" });
      }
      return list;
    }
    if (nicheId.includes("hosped") || nicheId.includes("temporada")) {
      if (attrs.property_type) list.push({ label: "Tipo", val: attrs.property_type });
      if (attrs.max_guests) list.push({ label: "Hóspedes", val: `${attrs.max_guests} máx.` });
      if (attrs.bedrooms) list.push({ label: "Quartos", val: `${attrs.bedrooms} qto(s)` });
      return list;
    }
    if (nicheId.includes("imov") || nicheId.includes("real_estate")) {
      if (attrs.area_sqm) list.push({ label: "Área", val: `${attrs.area_sqm} m²` });
      if (attrs.bedrooms) list.push({ label: "Quartos", val: `${attrs.bedrooms} qtos` });
      if (attrs.parking_spots) list.push({ label: "Vagas", val: `${attrs.parking_spots} vg(s)` });
      return list;
    }
    if (nicheId.includes("veic") || nicheId.includes("car") || nicheId.includes("auto")) {
      if (attrs.year_model) list.push({ label: "Ano", val: `${attrs.year_fab ? `${attrs.year_fab}/` : ""}${attrs.year_model}` });
      if (attrs.mileage_km) list.push({ label: "Km", val: `${attrs.mileage_km} km` });
      if (attrs.transmission) list.push({ label: "Câmbio", val: attrs.transmission });
      return list;
    }
    if (nicheId.includes("serv") || nicheId.includes("prof")) {
      if (attrs.modality) list.push({ label: "Modalidade", val: attrs.modality === "remoto" ? "Online / Remoto" : "Presencial" });
      if (attrs.service_area) list.push({ label: "Região", val: attrs.service_area });
      if (attrs.estimated_duration) list.push({ label: "Duração", val: `~${attrs.estimated_duration} min` });
      return list;
    }
    if (nicheId.includes("equip")) {
      if (attrs.equipment_period) list.push({ label: "Período", val: attrs.equipment_period === "evento" ? "Por Evento" : "Por Diária" });
      if (attrs.deposit_cents) list.push({ label: "Caução", val: formatMoney(attrs.deposit_cents) });
      return list;
    }
    if (nicheId.includes("digit")) {
      if (attrs.digital_file_type) list.push({ label: "Formato", val: attrs.digital_file_type });
      if (attrs.digital_download_limit) list.push({ label: "Downloads", val: `${attrs.digital_download_limit}` });
      return list;
    }
    if (nicheId.includes("vaga") || nicheId.includes("job")) {
      if (attrs.work_model) list.push({ label: "Modelo", val: attrs.work_model === "remoto" ? "Remoto" : attrs.work_model === "hibrido" ? "Híbrido" : "Presencial" });
      if (attrs.regime) list.push({ label: "Regime", val: attrs.regime });
      if (attrs.salary_range) list.push({ label: "Remuneração", val: attrs.salary_range });
      return list;
    }
    if (nicheId.includes("doacao") || attrs.is_donation) {
      list.push({ label: "Tipo", val: "Doação" });
      if (attrs.condition) list.push({ label: "Condição", val: attrs.condition.replace(/_/g, " ") });
      return list;
    }
    if (nicheId.includes("assinatura") || classified?.pricing_model === "recurring") {
      if (classified?.billing_cycle) {
        list.push({ label: "Ciclo", val: classified.billing_cycle === "yearly" ? "Anual" : classified.billing_cycle === "quarterly" ? "Trimestral" : classified.billing_cycle === "semiannual" ? "Semestral" : "Mensal" });
      }
      if (classified?.setup_fee_cents) list.push({ label: "Adesão", val: formatMoney(classified.setup_fee_cents) });
      if (classified?.trial_days) list.push({ label: "Teste", val: `${classified.trial_days} dias grátis` });
      return list;
    }

    // Desapego / Genérico
    const condition = attrs.condition || attrs.item_condition;
    if (condition) {
      const condLabel = condition === "novo" ? "Novo" : condition === "usado_excelente" ? "Como Novo" : condition === "usado_bom" ? "Bom Estado" : condition.replace(/_/g, " ");
      list.push({ label: "Condição", val: condLabel });
    }
    if (attrs.item_warranty || attrs.warranty) {
      list.push({ label: "Garantia", val: attrs.item_warranty || attrs.warranty });
    }
    if (classified?.negotiable) {
      list.push({ label: "Negociação", val: "Aceita Proposta" });
    }
    return list;
  };

  const headerStats = getHeaderStats();

  // ── Labels das 4 Abas Semânticas ──────────────────────────────────────────
  const getTabLabels = () => {
    if (isTravel) {
      return { tab2: "Infos do pacote", tab3: "Roteiro Dia a Dia", tab4: "Condições & Embarque" };
    }
    if (nicheId.includes("alim") || nicheId.includes("gastro")) {
      return { tab2: "Cardápio", tab3: "Detalhes", tab4: "Retirada & Pagto" };
    }
    if (nicheId.includes("hosped")) {
      return { tab2: "Acomodação", tab3: "Regras & Comodidades", tab4: "Local & Diárias" };
    }
    if (nicheId.includes("imov")) {
      return { tab2: "Ficha do Imóvel", tab3: "Condomínio & Lazer", tab4: "Bairro & Proposta" };
    }
    if (nicheId.includes("veic")) {
      return { tab2: "Ficha Técnica", tab3: "Opcionais & Laudo", tab4: "Test-Drive & Financiamento" };
    }
    if (nicheId.includes("serv")) {
      return { tab2: "Sobre o Serviço", tab3: "Etapas & Prazos", tab4: "Orçamento & Pagto" };
    }
    if (nicheId.includes("equip")) {
      return { tab2: "Equipamento", tab3: "Itens Inclusos", tab4: "Locação & Retirada" };
    }
    if (nicheId.includes("digit")) {
      return { tab2: "Conteúdo", tab3: "O que está incluso", tab4: "Acesso & Pagto" };
    }
    if (nicheId.includes("vaga") || nicheId.includes("job")) {
      return { tab2: "Requisitos & Vaga", tab3: "Benefícios & Skills", tab4: "Candidatura & Detalhes" };
    }
    if (nicheId.includes("doacao") || attrs.is_donation) {
      return { tab2: "Detalhes do Item", tab3: "Regras de Retirada", tab4: "Retirada Solidária" };
    }
    if (nicheId.includes("assinatura") || classified?.pricing_model === "recurring") {
      return { tab2: "Recursos do Plano", tab3: "Vantagens Inclusas", tab4: "Ciclo & Cobrança" };
    }
    if (nicheId.includes("desapego")) {
      return { tab2: "Ficha Técnica", tab3: "Acessórios & Garantia", tab4: "Entrega & Pagamento" };
    }
    return { tab2: "Especificações", tab3: "Diferenciais", tab4: "Pagamento" };
  };

  const tabLabels = getTabLabels();

  // ── Abas Disponíveis Dinâmicas (Oculta Fotos vazias e Roteiro vazio) ───────
  const availableTabs = React.useMemo(() => {
    const tabs: Array<{ id: "resort" | "grid" | "itinerary" | "explore"; label: string; icon: any }> = [];

    // Aba 1: Ficha / Infos do pacote (sempre visível)
    tabs.push({
      id: "resort",
      label: isTravel ? "Infos do pacote" : tabLabels.tab2,
      icon: Building2,
    });

    // Aba 2: Fotos (somente se houver mídias válidas no feed)
    const hasValidFeedImages =
      Array.isArray(feedImages) &&
      feedImages.some((item) => {
        const url = typeof item === "string" ? item.trim() : (item?.url || item?.src || "").trim();
        return Boolean(url && url.length > 5);
      });
    if (hasValidFeedImages) {
      tabs.push({
        id: "grid",
        label: "Fotos",
        icon: Grid,
      });
    }

    // Aba 3: Roteiro (sempre visível para viagens, ou se houver dias/skills/benefícios cadastrados)
    const hasItineraryContent = isTravel ||
      itineraryDays.length > 0 ||
      Boolean(attrs.benefits?.length || attrs.skills?.length || attrs.available_weekdays?.length);
    if (hasItineraryContent) {
      tabs.push({
        id: "itinerary",
        label: isTravel ? "Roteiro" : tabLabels.tab3,
        icon: Calendar,
      });
    }

    // Aba 4: Condições Comerciais (sempre visível)
    tabs.push({
      id: "explore",
      label: isTravel ? "Condições" : tabLabels.tab4,
      icon: Compass,
    });

    return tabs;
  }, [isTravel, tabLabels, feedImages, itineraryDays, attrs]);

  // Se a aba ativa não estiver mais disponível, faz fallback seguro para a primeira
  React.useEffect(() => {
    if (!availableTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(availableTabs[0]?.id || "resort");
    }
  }, [availableTabs, activeTab]);

  // ── CTA Text do Botão Primário Dinâmico ─────────────────────────────────────
  const isCustomOrUnlistedQuote = Boolean(
    classified?.is_custom_quote ||
    classified?.visibility_mode === "unlisted" ||
    attrs?.is_custom_quote ||
    attrs?.visibility_mode === "unlisted"
  );

  const getPrimaryCtaLabel = () => {
    if (ctaLabelOverride) return ctaLabelOverride;
    if (isTravel) {
      if (isCustomOrUnlistedQuote) return "Aceitar Orçamento e Reservar";
      if (transportType === "airplane" || transportType === "aereo") return "Consultar e Reservar";
      if (transportType === "bus" || transportType === "terrestre") return "Reservar Pacote Terrestre";
      if (transportType === "cruise" || transportType === "cruzeiro") return "Consultar Cruzeiro";
      if (transportType === "combo" || transportType === "misto") return "Consultar Pacote Multimodal";
      if (transportType === "train" || transportType === "ferrovia") return "Reservar Roteiro Ferroviário";
      if (transportType === "car" || transportType === "rodoviario") return "Reservar Pacote Rodoviário";
      if (transportType === "hotel_only") return "Consultar Disponibilidade";
      return "Consultar e Reservar";
    }
    return getClassifiedPrimaryCtaLabel(classified);
  };

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.share) {
      navigator.share({
        title: classified.title,
        text: classified.content?.slice(0, 100),
        url: window.location.href,
      }).catch(() => {});
    } else if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Link copiado para a área de transferência!");
    }
  };

  const handleOpenAction = async () => {
    if (ctaDisabled) return;

    const willOpenLeadForm = Boolean(
      classified?.lead_form || classified?.form_id || classified?.attributes?.inquiry_config?.enabled,
    );
    const willOpenBookingDossier = Boolean(
      !willOpenLeadForm &&
        !isCustomOrUnlistedQuote &&
        isTravel &&
        (transportType === "airplane" || transportType === "aereo" || transportType === "cruise" || transportType === "combo"),
    );

    if (classified?.id && !isCustomOrUnlistedQuote && !willOpenLeadForm && !willOpenBookingDossier) {
      try {
        registerClassifiedLead({
          data: {
            classifiedId: classified.id,
            proposedPriceCents: priceCents,
            message: `Ação primária no anúncio "${classified.title}". Modalidade: ${pricingType}. Valor: ${formatMoney(priceCents)}`,
          },
        }).catch(() => {});
      } catch {}
    }

    if (willOpenLeadForm) {
      setIsLeadFormModalOpen(true);
      return;
    }

    if (isCustomOrUnlistedQuote && onOpenBookingModal) {
      onOpenBookingModal(selectedDeparture || undefined);
      return;
    }

    if (willOpenBookingDossier) {
      setIsBookingDossierOpen(true);
      return;
    }

    if (onOpenBookingModal) {
      onOpenBookingModal(selectedDeparture || undefined);
      return;
    }

    if (nicheId.includes("viag") || nicheId.includes("tour")) {
      setIsBookingDossierOpen(true);
    } else if (onOpenProposalModal) {
      onOpenProposalModal();
    } else {
      handleWhatsAppDirect();
    }
  };

  const handlePrimaryCtaClick = handleOpenAction;

  const handleWhatsAppDirect = async () => {
    if (!classified?.contact_whatsapp && !classified?.whatsapp) return;
    const phone = classified.contact_whatsapp || classified.whatsapp;
    if (classified.id) {
      try {
        registerClassifiedLead({
          data: {
            classifiedId: classified.id,
            proposedPriceCents: priceCents,
            message: `Contato direto via WhatsApp na Vitrine Imersiva para "${classified.title}"`,
          },
        }).catch(() => {});
      } catch {}
    }

    let priceMsg = "";
    if (pricingType === "on_quote") {
      priceMsg = "(Sob Consulta)";
    } else if (pricingType === "starting_at") {
      priceMsg = `(A partir de ${formatMoney(priceCents)})`;
    } else if (pricingType === "price_range" && priceMinCents && priceMaxCents) {
      priceMsg = `(${formatMoney(priceMinCents)} a ${formatMoney(priceMaxCents)})`;
    } else if (priceCents > 0) {
      priceMsg = maxInstallments > 1 ? `(${maxInstallments}x de ${formatMoney(installmentCents)})` : `(${formatMoney(priceCents)})`;
    }

    await trackAndOpenWhatsApp({
      phone,
      entityType: "classified",
      entityId: classified.id,
      entityTitle: classified.title,
      customMessage: `Olá! Vi o anúncio "${classified.title}" no Waesy ${priceMsg} e gostaria de mais informações!`,
    });
  };

  const handleEditClick = () => {
    if (onEditClassified) {
      onEditClassified();
    } else if (classified?.id) {
      navigate({ to: "/conta/classificados/novo", search: { editId: classified.id } });
    }
  };

  const handleSendAppMessage = async () => {
    if (!contactMessage.trim()) {
      toast.error("Por favor, digite sua mensagem antes de enviar.");
      return;
    }
    setIsSendingMessage(true);
    try {
      if (classified?.id) {
        await registerClassifiedLead({
          data: {
            classifiedId: classified.id,
            proposedPriceCents: priceCents,
            message: contactMessage.trim(),
          },
        });
      }
      toast.success("Mensagem enviada com sucesso ao anunciante!");
      setContactMessage("");
      setIsContactModalOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar mensagem");
    } finally {
      setIsSendingMessage(false);
    }
  };

  return (
    <div
      data-active-template="editorial"
      data-active-niche={nicheId}
      data-render-mode={isForcedMobile ? "mobile-native" : isForcedDesktop ? "desktop-native" : "responsive"}
      className="min-h-dvh bg-background text-foreground pb-28 font-sans select-none"
    >
      {/* ── Top Bar Fixo de Navegação (Apenas Mobile) ── */}
      <div className={cn(isForcedMobile ? "flex" : isForcedDesktop ? "hidden" : "md:hidden flex", "sticky top-0 z-30 bg-background border-b border-border px-3 py-2 items-center justify-between")}>
        <button
          type="button"
          onClick={() => navigate({ to: "/classificados", search: {} as any })}
          className="size-11 min-h-11 min-w-11 -ml-1 flex items-center justify-center text-foreground hover:bg-muted rounded-lg transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Voltar"
        >
          <ArrowLeft className="size-5" />
        </button>

        <div className="flex items-center gap-2 max-w-50 sm:max-w-md min-w-0">
          <span className="font-extrabold text-xs tracking-tight text-foreground line-clamp-1 break-words">
            {classified.title || "Vitrine Imersiva"}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {/* Lápis de Edição Rápida para o Proprietário (Apple Clean & Direct Action) */}
          {isOwner && (
            <button
              type="button"
              onClick={handleEditClick}
              className="size-11 min-h-11 min-w-11 flex items-center justify-center text-foreground hover:bg-muted rounded-lg transition-colors active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title="Editar Anúncio"
              aria-label="Editar Anúncio"
            >
              <Edit3 className="size-4.5" />
            </button>
          )}

          {onOpenCompanionCard && (
            <button
              type="button"
              onClick={onOpenCompanionCard}
              className="size-11 min-h-11 min-w-11 flex items-center justify-center text-foreground hover:bg-muted rounded-lg transition-colors active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title="Guia Digital 9:16 (WhatsApp)"
              aria-label="Guia Digital 9:16"
            >
              <Smartphone className="size-4.5" />
            </button>
          )}

          {/* Gerador de Flyer Story (Apenas Viagem / Turismo) */}
          {isTravel && (
            <button
              type="button"
              onClick={() => setIsPromoFlyerOpen(true)}
              className="size-11 min-h-11 min-w-11 flex items-center justify-center text-foreground hover:bg-muted rounded-lg transition-colors active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title="Gerar Story 9:16"
              aria-label="Gerar Story 9:16"
            >
              <Star className="size-4.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleShare}
            className="p-2 text-foreground hover:bg-muted rounded-lg transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Compartilhar"
          >
            <Share2 className="size-4.5" />
          </button>
          {classified.id && (
            <FavoriteButton
              entityId={classified.id}
              entityType="classified"
              title={classified.title}
              className="size-11 min-h-11"
            />
          )}
        </div>
      </div>

      <div className="w-full max-w-7xl mx-auto px-0 sm:px-4 md:px-0 pt-0 sm:pt-4 space-y-4 animate-in fade-in duration-200">
        {isTravel && offerLifecycle.isExpired && offerLifecycle.publicBannerMessage && (
          <div role="status" className="mx-3 sm:mx-0 p-4 rounded-lg border border-warning/40 bg-warning/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs sm:text-sm font-bold text-foreground">Oferta expirada — consulte valor atualizado</p>
              <p className="text-xs text-muted-foreground">{offerLifecycle.publicBannerMessage}</p>
            </div>
            <Button type="button" onClick={handleWhatsAppDirect} className="h-11 min-h-11 px-4 rounded-lg bg-primary text-primary-foreground text-xs font-bold shrink-0 cursor-pointer focus-visible:ring-2">
              {offerLifecycle.ctaLabel}
            </Button>
          </div>
        )}

        {/* ── Desktop Contextual Header / Breadcrumbs (Apenas Desktop) ── */}
        <div className={cn(isForcedMobile ? "hidden" : isForcedDesktop ? "flex" : "hidden md:flex", "items-center justify-between py-2 border-b border-border/40")}>
          <button
            type="button"
            onClick={() => navigate({ to: "/classificados", search: {} as any })}
            className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4 group-hover:-translate-x-0.5 transition-transform" />
            <span>Voltar aos Classificados</span>
          </button>

          <div className="flex items-center gap-2">
            {isOwner && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleEditClick}
                className="h-11 min-h-11 gap-2 rounded-lg border-border bg-card text-foreground hover:bg-muted font-semibold text-xs cursor-pointer"
              >
                <Edit3 className="size-4" />
                <span>Editar Anúncio</span>
              </Button>
            )}
            {onOpenCompanionCard && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenCompanionCard}
                className="h-11 min-h-11 gap-2 rounded-lg border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900 font-semibold text-xs cursor-pointer"
                title="Guia Digital WhatsApp"
              >
                <Smartphone className="size-4" />
                <span>Guia 9:16</span>
              </Button>
            )}
            {isTravel && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsPromoFlyerOpen(true)}
                className="h-11 min-h-11 gap-2 rounded-lg border-border bg-card text-foreground hover:bg-muted font-semibold text-xs cursor-pointer"
                title="Gerar Flyer 9:16"
              >
                <Star className="size-4" />
                <span>Gerar Story 9:16</span>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleShare}
              className="h-11 min-h-11 sm:h-9 gap-2 rounded-lg text-muted-foreground hover:text-foreground font-semibold text-xs cursor-pointer"
            >
              <Share2 className="size-3.5" />
              <span>Compartilhar</span>
            </Button>
            {classified.id && (
              <FavoriteButton
                entityId={classified.id}
                entityType="classified"
                title={classified.title}
                className="size-11 min-h-11"
              />
            )}
          </div>
        </div>

        {/* ── Grid Principal Responsiva (Desktop 2 Colunas Estilo Mercado Livre / Airbnb) ── */}
        <div className={cn("grid grid-cols-1 gap-8 items-start", !isForcedMobile && "lg:grid-cols-12")}>
          {/* Coluna Esquerda: Mídias, Roteiro & Abas Editoriais (7 colunas no Desktop) */}
          <div className={cn("space-y-4", !isForcedMobile && "lg:col-span-7")}>
            {/* ── Galeria Editorial Proporcional (Hero Natural 16:10 + Miniaturas) ── */}
            {images.length > 0 && (
              <div className="w-full space-y-2">
                <div className="relative w-full aspect-banner-classic sm:aspect-post-card rounded-none sm:rounded-lg overflow-hidden bg-muted border-0 sm:border sm:border-border group">
                  <img role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
                    src={images[activeImageIndex] || images[0]}
                    alt={classified.title}
                    className="size-full object-cover object-center cursor-pointer group-hover:scale-105 transition-transform duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => setFullscreenImage(images[activeImageIndex] || images[0])}
                  />
                  <div className="absolute top-3 right-3 flex items-center gap-2">
                    <span className="px-3 py-1 rounded-md bg-card border border-border text-foreground text-xs font-mono font-medium">
                      {images.length} {images.length === 1 ? "foto" : "fotos"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFullscreenImage(images[activeImageIndex] || images[0])}
                    className="absolute bottom-4 right-4 min-h-11 px-3 py-2 rounded-lg bg-card hover:bg-accent text-foreground text-xs font-semibold border border-border flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Maximize2 className="size-3.5" />
                    <span>Expandir</span>
                  </button>
                </div>

                {/* Miniaturas de Acesso Rápido com Alternância Fiel da Foto Principal (Início 100% visível na margem esquerda) */}
                {images.length > 1 && (
                  /* design-lint-ignore DL-30 reason:"Trilho horizontal de miniaturas da galeria de fotos com overflow nativo" expiry:"2027-12-31" */
                  <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar px-4 sm:px-0 py-2 w-full">
                    {images.slice(0, images.length > 10 ? 9 : 10).map((img, idx) => {
                      const isActive = activeImageIndex === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveImageIndex(idx)}
                          className={cn(
                            "relative aspect-square size-14 sm:size-16 rounded-lg overflow-hidden border bg-muted shrink-0 group cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                            isActive
                              ? "border-primary ring-2 ring-primary ring-offset-2 ring-offset-background scale-105"
                              : "border-border/50 hover:border-primary/50 opacity-80 hover:opacity-100"
                          )}
                          title={`Ver imagem ${idx + 1}`}
                        >
                          <img src={img} alt={`Miniatura ${idx + 1}`} className="size-full object-cover group-hover:scale-105 transition-transform" />
                        </button>
                      );
                    })}
                    {images.length > 10 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("grid")}
                        className="aspect-square size-14 sm:size-16 rounded-lg border border-dashed border-border/70 flex flex-col items-center justify-center text-muted-foreground hover:text-foreground hover:border-primary text-xs font-bold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span>+{images.length - 9}</span>
                        <span className="text-xs font-normal">fotos</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}


            {/* Stats movidos para a coluna direita — sem pills repetitivos aqui */}

        {/* ── Título, Subtítulo & Bullets ── */}
        <div className="space-y-2 px-4 sm:px-0">
          {/* Título & Localização — Apenas no Mobile (no Desktop está em destaque no card fixo à direita) */}
          <div className={cn("space-y-1", !isForcedMobile && "lg:hidden")}>
            {isTravel ? (
              departureCity ? (
                <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider flex-wrap">
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Navigation className="size-3 shrink-0" />
                    <span>Saída:</span>
                  </span>
                  <span className="font-bold text-foreground">{departureCity}</span>
                  {destinationCity && destinationCity.toLowerCase() !== departureCity.toLowerCase() && (
                    <>
                      <span className="text-muted-foreground/60 mx-1">&rarr;</span>
                      <span className="inline-flex items-center gap-1 text-primary">
                        <span>Destino:</span>
                      </span>
                      <span className="font-bold text-foreground">{destinationCity}</span>
                    </>
                  )}
                </div>
              ) : null
            ) : (
              !hideLocation && classified.location_name && (
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest flex items-center gap-1">
                  <MapPin className="size-3 text-primary shrink-0" />
                  <span>{classified.location_name}</span>
                </p>
              )
            )}
            <h1 className="text-lg sm:text-xl font-black text-foreground tracking-tight leading-snug break-words text-wrap w-full">
              {classified.title || "Sem título"}
            </h1>
          </div>

          {/* Bullets de Diferenciais Contextuais — Visíveis em Mobile e Desktop */}
          {bioBullets.length > 0 ? (
            <div className="space-y-2 pt-1">
              <p className="hidden lg:block text-xs uppercase tracking-wider text-muted-foreground font-bold pb-1">
                Destaques Inclusos
              </p>
              <ul className="space-y-2">
                {bioBullets.map((bullet, idx) => (
                  <li key={idx} className="text-sm sm:text-base text-foreground/90 flex items-start gap-2 font-medium">
                    <span className="leading-relaxed">{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            classified.content && (
              <p className="text-sm sm:text-base text-foreground/90 leading-relaxed whitespace-pre-line">
                {classified.content}
              </p>
            )
          )}
        </div>

        {/* ── Card do Anunciante / Loja Parceira (Visível no Mobile) ── */}
        <div className={cn("mx-4 sm:mx-0 p-4 rounded-lg bg-muted/30 border border-border/50 flex items-center justify-between gap-3 transition-colors hover:bg-muted/40", !isForcedMobile && "lg:hidden")}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-11 rounded-lg bg-background border border-border/60 overflow-hidden shrink-0 flex items-center justify-center">
              {advertiserAvatar ? (
                <img src={advertiserAvatar} alt={advertiserName} className="size-full object-cover" />
              ) : isCompany ? (
                <StoreIcon className="size-5 text-muted-foreground" />
              ) : (
                <User className="size-5 text-muted-foreground" />
              )}
            </div>
            <div className="min-w-0 flex flex-col">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-extrabold text-xs sm:text-sm text-foreground break-words">
                  {advertiserName}
                </span>
                <VerifiedBadge
                  isVerified={Boolean((classified as any)?.store?.is_verified || (classified as any)?.author?.is_verified || (classified as any)?.is_verified)}
                  badgeUrl={(classified as any)?.store?.verified_badge_url || (classified as any)?.author?.verified_badge_url || null}
                  size="sm"
                  title="Verificado pelo Admin Master"
                />
              </div>
              <span className="text-xs text-muted-foreground break-words">
                {isTravel ? (isCompany ? "Agência / Operadora Oficial" : "Organizador da Excursão") : (advertiserCity ? `${advertiserCity} • ` : "") + (isCompany ? "Loja Oficial" : ((classified as any)?.store?.is_verified || (classified as any)?.author?.is_verified ? "Anunciante Verificado" : "Anunciante"))}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {storeProfileUrl ? (
              <Button asChild size="sm" variant="outline" className="h-11 min-h-11 sm:h-9 px-3 rounded-lg text-xs font-bold border-border/80 hover:bg-background">
                <Link to={storeProfileUrl}>
                  <span>{isCompany ? "Ver Loja" : "Ver Perfil"}</span>
                  <ChevronRight className="size-3 ml-1" />
                </Link>
              </Button>
            ) : (
              <Badge variant="outline" className="text-xs border-emerald-500/30 text-emerald-600 bg-emerald-500/5">
                Verificado
              </Badge>
            )}
          </div>
        </div>

        {/* ── Destaques Visuais ── */}
        {storyHighlights.length > 0 && (
          <div className="flex items-center gap-4 overflow-x-auto carousel no-scrollbar py-2">
            {storyHighlights.map((hl: any, index: number) => (
              <button
                key={hl.id || index}
                type="button"
                onClick={() => setActiveStoryModal(hl)}
                className="flex flex-col items-center gap-2 shrink-0 group active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="size-16 rounded-lg p-1 bg-border hover:bg-primary transition-colors">
                  <img
                    src={hl.image || images[0]}
                    alt={hl.title}
                    className="size-full rounded-lg object-cover border border-background"
                  />
                </div>
                <span className="text-xs font-medium text-foreground tracking-tight w-16 text-center line-clamp-2 break-words">
                  {hl.title}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* ── Abas Canônicas em Linha Única Horizontal Contínua (Invariante B.39) ── */}
        <div className="border-t border-border/40 pt-1 px-4 sm:px-0">
          {/* design-lint-ignore DL-30 reason:"Barra horizontal de abas canonicas em linha unica com overflow nativo" expiry:"2027-12-31" */}
          <div className="flex flex-nowrap items-center border-b border-border/40 overflow-x-auto scroll-area-carousel no-scrollbar gap-1 pb-px w-full">
            {availableTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "h-11 min-h-11 px-3 flex-1 min-w-max sm:min-w-0 flex flex-row items-center justify-center gap-2 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "border-foreground text-foreground font-bold"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/30"
                  )}
                  aria-label={tab.label}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* ── Aba 1: Grid de Mídias do Feed (Até 12 Mídias: Fotos, GIFs e Vídeos MP4) ── */}
          {activeTab === "grid" && (
            <div className="pt-3">
              {feedImages.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg overflow-hidden">
                  {feedImages.slice(0, 12).map((item, i) => {
                    const rawUrl = typeof item === "string" ? item : (item?.url || item?.src || "");
                    const isVideo = /\.(mp4|webm|mov|m4v|ogg)(\?.*)?$/i.test(rawUrl) || item?.type === "video";
                    const isGif = /\.gif(\?.*)?$/i.test(rawUrl) || item?.type === "gif";

                    return (
                      <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
                        key={i}
                        className="relative aspect-square bg-muted rounded-lg overflow-hidden group cursor-pointer border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => {
                          if (isVideo) {
                            setSelectedVideoUrl(rawUrl);
                          } else {
                            setFullscreenImage(rawUrl);
                          }
                        }}
                      >
                        {isVideo ? (
                          <div className="size-full relative flex items-center justify-center bg-foreground">
                            <video
                              src={rawUrl}
                              className="size-full object-cover group-hover:scale-105 transition-transform duration-300 pointer-events-none"
                              muted
                              playsInline
                              preload="metadata"
                            />
                            <div className="absolute inset-0 bg-foreground/30 flex items-center justify-center">
                              <div className="size-10 rounded-lg bg-card border border-border flex items-center justify-center group-hover:scale-110 transition-transform">
                                <Play className="size-4 fill-foreground text-foreground ml-1" />
                              </div>
                            </div>
                            <span className="absolute top-2 right-2 px-2 py-1 rounded-md bg-card border border-border text-xs font-bold text-foreground uppercase tracking-wider font-mono">
                              Vídeo
                            </span>
                          </div>
                        ) : (
                          <div className="size-full relative">
                            <img
                              src={rawUrl}
                              alt={`Mídia do Feed ${i + 1}`}
                              className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                              loading="lazy"
                            />
                            {isGif && (
                              <span className="absolute top-2 right-1.5 px-2 py-1 rounded-md bg-card border border-border text-foreground text-xs font-bold uppercase tracking-wider font-mono">
                                GIF
                              </span>
                            )}
                            <div className="absolute inset-0 bg-foreground/15 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <Maximize2 className="size-4 text-primary-foreground" />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-10 px-4 rounded-lg bg-muted border border-border text-center space-y-2">
                  <div className="size-10 rounded-lg bg-card border border-border text-primary flex items-center justify-center mx-auto">
                    <ImagePlus className="size-5" />
                  </div>
                  <h4 className="text-xs font-bold text-foreground">Carrossel de Destaques</h4>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                    Todas as fotos e detalhes visuais principais deste anúncio estão disponíveis no carrossel de topo.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── Aba 2: Ficha Técnica & Especificações do Nicho ── */}
          {activeTab === "resort" && (
            <div className="pt-4 space-y-4">
              {/* Especificações por Nicho */}

              {/* Pacote de Viagem & Turismo (Paridade CMS ↔ Vitrine - Regra 19) */}
              {isTravel && (
                <div className="space-y-4">
                  {featureList.length > 0 && (
                    <NicheSpecificationsDisplay
                      items={featureList}
                      title="Destaques & Especificações do Pacote"
                    />
                  )}

                  {/* Bullets / Itens Inclusos (bio_bullets ou inclusions) */}
                  {(bioBullets.length > 0 || (Array.isArray(attrs.inclusions) && attrs.inclusions.length > 0)) && (
                    <div className="pt-3 border-t border-border/30 space-y-2">
                      <span className="font-bold text-foreground block text-sm">
                        O que está incluso neste pacote:
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(bioBullets.length > 0 ? bioBullets : attrs.inclusions).map((item: string, i: number) => (
                          <div key={i} className="flex items-start gap-2 p-3 rounded-lg bg-background/60 border border-border/30">
                            <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
                            <span className="text-xs sm:text-sm text-foreground/90 font-medium leading-snug">{item}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Exclusões (se cadastradas) */}
                  {Array.isArray(attrs.exclusions) && attrs.exclusions.length > 0 && (
                    <div className="pt-2 border-t border-border/30 space-y-2">
                      <span className="font-bold text-muted-foreground block text-xs uppercase tracking-wider">
                        Não incluso:
                      </span>
                      <ul className="space-y-1">
                        {attrs.exclusions.map((item: string, i: number) => (
                          <li key={i} className="text-xs text-muted-foreground flex items-center gap-2">
                            <X className="size-3 text-destructive shrink-0" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Malha Aérea & Conexões (Estilo Google Flights / CVC) */}
                  {flightDetails &&
                    (transportType === "airplane" ||
                      transportType === "combo" ||
                      Boolean(flightDetails.departure_iata || flightDetails.arrival_iata)) && (
                      <div className="pt-3 border-t border-border/30">
                        <TravelFlightItineraryCard
                          flightDetails={flightDetails}
                          originCity={departureCity}
                          destinationCity={destinationCity}
                          departureDateText={
                            attrs.departure_date ? formatDate(attrs.departure_date) : attrs.dates_text
                          }
                          returnDateText={
                            attrs.return_date ? formatDate(attrs.return_date) : undefined
                          }
                        />
                      </div>
                    )}

                  {/* Hospedagem & Acomodação do Pacote (Nicho Turismo / Viagem) */}
                  {travelLodgings.length > 0 ? (
                    <div className="pt-3 border-t border-border/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground block text-sm flex items-center gap-2">
                          <Building2 className="size-4 text-primary" />
                          <span>Hospedagem & Acomodação ({travelLodgings.length} {travelLodgings.length > 1 ? "opções" : "hotel"})</span>
                        </span>
                        {attrs.meal_plan && (
                          <Badge variant="secondary" className="text-xs font-bold text-foreground border-border bg-secondary">
                            {attrs.meal_plan}
                          </Badge>
                        )}
                      </div>

                      <div className="space-y-3">
                        {travelLodgings.map((lodging: any, lIdx: number) => {
                          const lodgingPhotos: string[] = Array.isArray(lodging.images) && lodging.images.length > 0
                            ? lodging.images.filter(Boolean)
                            : Array.isArray(lodging.gallery_urls) && lodging.gallery_urls.length > 0
                              ? lodging.gallery_urls.filter(Boolean)
                              : Array.isArray(lodging.photos) && lodging.photos.length > 0
                                ? lodging.photos.filter(Boolean)
                                : lodging.cover_image_url
                                  ? [lodging.cover_image_url]
                                  : [];

                          return (
                            <div
                              key={lodging.id || lIdx}
                              className="p-4 rounded-lg bg-background border border-border space-y-3"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border">
                                <div className="flex items-center gap-2">
                                  <div className="size-8 rounded-lg bg-muted border border-border text-foreground flex items-center justify-center shrink-0">
                                    <Building2 className="size-4" />
                                  </div>
                                  <div>
                                    <h5 className="font-bold text-sm text-foreground leading-tight">
                                      {lodging.name || "Hospedagem Confirmada"}
                                    </h5>
                                    <p className="text-xs text-muted-foreground">
                                      {lodging.city || lodging.address || destinationCity || "Localização privilegiada"}
                                      {lodging.type ? ` • ${lodging.type.toUpperCase()}` : ""}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  {lodging.stars ? (
                                    <span className="text-xs font-bold text-warning-strong bg-muted px-2 py-1 rounded-md border border-border">
                                      {lodging.stars} estrelas
                                    </span>
                                  ) : null}
                                  {lodging.room_category ? (
                                    <Badge variant="outline" className="text-xs font-semibold">
                                      {lodging.room_category}
                                    </Badge>
                                  ) : null}
                                </div>
                              </div>

                              {/* Carrossel Visual de Fotos do Hotel (quando disponível) */}
                              {lodgingPhotos.length > 0 && (
                                <div className="flex items-center gap-2 overflow-x-auto carousel no-scrollbar py-1">
                                  {lodgingPhotos.map((photoUrl, pIdx) => (
                                    <button
                                      key={pIdx}
                                      type="button"
                                      onClick={() => setFullscreenImage(photoUrl)}
                                      className="relative shrink-0 w-40 sm:w-48 aspect-video rounded-lg overflow-hidden border border-border bg-muted group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                      <img
                                        src={photoUrl}
                                        alt={`${lodging.name || "Hotel"} - Foto ${pIdx + 1}`}
                                        className="size-full object-cover group-hover:scale-105 transition-transform duration-200"
                                        loading="lazy"
                                      />
                                      <span className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-card border border-border text-foreground text-xs font-mono">
                                        {pIdx + 1}/{lodgingPhotos.length}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}

                              {/* Informações Rápidas: Regime, Check-in, Check-out, Voucher */}
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                <div className="p-2 rounded-lg bg-muted border border-border">
                                  <span className="text-muted-foreground block text-xs">Regime</span>
                                  <strong className="text-foreground text-xs">{lodging.regime || attrs.meal_plan || "Café da Manhã"}</strong>
                                </div>
                                <div className="p-2 rounded-lg bg-muted border border-border">
                                  <span className="text-muted-foreground block text-xs">Check-in</span>
                                  <strong className="text-foreground text-xs font-mono">{lodging.checkin_time || "14:00"}</strong>
                                </div>
                                <div className="p-2 rounded-lg bg-muted border border-border">
                                  <span className="text-muted-foreground block text-xs">Check-out</span>
                                  <strong className="text-foreground text-xs font-mono">{lodging.checkout_time || "11:00"}</strong>
                                </div>
                                <div className="p-2 rounded-lg bg-muted border border-border">
                                  <span className="text-muted-foreground block text-xs">Reserva</span>
                                  <strong className="text-foreground text-xs">{lodging.booking_code ? `Cód: ${lodging.booking_code}` : "Incluso no Pacote"}</strong>
                                </div>
                              </div>

                              {lodging.address && (
                                <p className="text-xs text-muted-foreground flex items-center gap-2 pt-1">
                                  <MapPin className="size-4 text-primary shrink-0" />
                                  <span>{lodging.address}</span>
                                </p>
                              )}

                              {lodging.description && (
                                <p className="text-xs text-foreground leading-relaxed pt-1 whitespace-pre-line bg-muted p-3 rounded-lg border border-border">
                                  {lodging.description}
                                </p>
                              )}

                              {Array.isArray(lodging.amenities) && lodging.amenities.length > 0 && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                  {lodging.amenities.map((am: string, aIdx: number) => (
                                    <span
                                      key={aIdx}
                                      className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-medium bg-secondary text-foreground border border-border"
                                    >
                                      <Check className="size-3 text-emerald-700 dark:text-emerald-300 shrink-0" />
                                      <span>{am}</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-border/30 space-y-2">
                      <span className="font-bold text-foreground block text-sm flex items-center gap-2">
                        <Building2 className="size-4 text-primary" />
                        <span>Hospedagem</span>
                      </span>
                      <div className="p-3 rounded-lg bg-background border border-border text-xs text-muted-foreground flex items-center justify-between">
                        <span>Acomodação selecionada e homologada pela agência.</span>
                        <strong className="text-foreground">{attrs.meal_plan || "Inclusa no pacote"}</strong>
                      </div>
                    </div>
                  )}

                  {/* Transfers, Receptivos e Passeios do Pacote */}
                  {Array.isArray(attrs.transfers_and_tours) && attrs.transfers_and_tours.length > 0 && (
                    <div className="pt-3 border-t border-border space-y-3">
                      <span className="font-bold text-foreground block text-sm flex items-center gap-2">
                        <Bus className="size-4 text-primary" />
                        <span>Transfers, Receptivos e Passeios ({attrs.transfers_and_tours.length})</span>
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {attrs.transfers_and_tours.map((tr: any, tIdx: number) => (
                          <div
                            key={tr.id || tIdx}
                            className="p-4 rounded-lg bg-background border border-border space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-foreground">{tr.title || tr.name || "Serviço Receptivo"}</span>
                              <Badge variant="secondary" className="text-xs">
                                {tr.type === "optional" ? "Opcional" : "Incluso"}
                              </Badge>
                            </div>
                            {tr.description && (
                              <p className="text-xs text-muted-foreground leading-relaxed">{tr.description}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Especificações Canônicas em Cards Grandes Squircles (Categorias Não-Turismo) */}
              {!isTravel && featureList.length > 0 && (
                <div className="space-y-4">
                  <NicheSpecificationsDisplay
                    items={featureList}
                    title="Especificações Técnicas"
                  />

                  {/* Regras da Hospedagem (quando preenchidas) */}
                  {attrs.house_rules && (
                    <div className="rounded-lg border border-border bg-card p-4 space-y-2 text-xs">
                      <span className="font-bold text-foreground uppercase tracking-wider block">Regras da Hospedagem</span>
                      <p className="text-muted-foreground whitespace-pre-line leading-relaxed">{attrs.house_rules}</p>
                    </div>
                  )}

                  {/* Produto Digital — Ação de Download Seguro */}
                  {(nicheId.includes("digit") || attrs.is_digital || attrs.digital_file_url) && (
                    <div className="p-4 rounded-lg bg-card border border-border flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="size-9 rounded-lg bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                          <FileArchive className="size-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-foreground block">Arquivo Digital Pronto para Download</span>
                          <span className="text-xs text-muted-foreground">{attrs.digital_file_type ? String(attrs.digital_file_type).toUpperCase() : "Acesso Vitalício"}</span>
                        </div>
                      </div>
                      <Button
                        type="button"
                        onClick={handleDownloadDigitalFile}
                        disabled={isDownloadingDigital}
                        size="sm"
                        className="h-11 min-h-11 px-4 rounded-lg font-bold text-xs gap-2 bg-primary text-primary-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        {isDownloadingDigital ? (
                          <>
                            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                            <span>Baixando...</span>
                          </>
                        ) : (
                          <>
                            <Download className="size-3.5" />
                            <span>Baixar Arquivo</span>
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Descrição Completa do Anúncio */}
              {classified.content && (
                <div className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-3">
                  <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Sobre o Anúncio
                  </h3>
                  <div className="text-sm text-foreground/90 leading-relaxed whitespace-pre-line">
                    {classified.content}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Aba 3: Conteúdo / Aprofundamento / Roteiro ── */}
          {activeTab === "itinerary" && (
            <div className="pt-4 space-y-4">
              {itineraryDays.length > 0 ? (
                <div className="relative pl-7 space-y-6 before:absolute before:left-3 before:top-3 before:bottom-3 before:w-0.5 before:bg-border">
                    {itineraryDays.map((item: any, idx: number) => (
                    <div key={idx} className="relative space-y-3">
                      <div className="absolute -left-7 top-0.5 size-7 rounded-lg bg-card border-2 border-primary flex items-center justify-center text-xs font-bold text-foreground">
                        {item.day_number || idx + 1}
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-bold text-sm sm:text-base text-foreground tracking-tight">
                            {item.title || `Dia ${item.day_number || idx + 1}`}
                          </h4>
                          {item.date && (
                            <span className="text-xs font-mono font-medium text-muted-foreground shrink-0 bg-muted border border-border px-2 py-1 rounded-md">
                              {item.date}
                            </span>
                          )}
                        </div>
                        {/* Fotos do Dia — suporte a .images[] (novo) ou .image (legado) */}
                        {(() => {
                          const imgs: string[] = Array.isArray(item.images) && item.images.length > 0
                            ? item.images
                            : item.image ? [item.image] : [];
                          if (imgs.length === 0) return null;
                          return (
                            <div className={cn("gap-2 pt-1", imgs.length === 1 ? "block" : "grid grid-cols-2")}>
                              {imgs.map((src: string, imgIdx: number) => (
                                <img key={imgIdx} src={src} alt={`${item.title} - foto ${imgIdx + 1}`} className="w-full h-32 sm:h-36 object-cover rounded-lg border border-border" loading="lazy" />
                              ))}
                            </div>
                          );
                        })()}
                        {item.description && (
                          <p className="text-sm sm:text-base text-foreground/90 leading-relaxed font-normal">{item.description}</p>
                        )}
                        {/* Refeições Incluídas */}
                        {Array.isArray(item.meals_included) && item.meals_included.length > 0 && (
                          <div className="flex gap-2 flex-wrap pt-1">
                            {item.meals_included.map((m: string) => (
                              <span key={m} className="text-xs px-3 py-1 rounded-lg bg-muted border border-border text-foreground font-semibold flex items-center gap-1">
                                {m === "breakfast" ? "Café da Manhã" : m === "lunch" ? "Almoço" : "Jantar"}
                              </span>
                            ))}
                          </div>
                        )}
                        {/* Hotel/Pousada */}
                        {item.hotel_name && (
                          <p className="text-xs sm:text-sm text-foreground/90 flex items-center gap-2">
                            <Bed className="size-3.5 text-muted-foreground shrink-0" />
                            <span className="font-semibold text-foreground">{item.hotel_name}</span>
                          </p>
                        )}
                        {/* Transporte do Dia */}
                        {item.transport && (
                          <p className="text-xs sm:text-sm text-foreground/90 flex items-center gap-2">
                            <Bus className="size-3.5 text-muted-foreground shrink-0" />
                            <span className="font-medium">{item.transport}</span>
                          </p>
                        )}
                        {/* Atividades / Tags */}
                        {Array.isArray(item.activities) && item.activities.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {item.activities.map((act: string, ai: number) => (
                              <span key={ai} className="text-xs px-3 py-1 rounded-lg bg-muted border border-border text-foreground font-medium">
                                {act}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : isTravel ? (
                <div className="p-6 rounded-lg bg-card border border-border text-center space-y-3">
                  <div className="size-10 rounded-lg bg-muted border border-border text-primary flex items-center justify-center mx-auto">
                    <Calendar className="size-5" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-bold text-sm text-foreground">Roteiro Dinâmico e Personalizável</h4>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                      {attrs.itinerary_summary || classified.description || "Este pacote conta com cronograma personalizado. Fale com nossos consultores para detalhar paradas, passeios adicionais e itinerários sob medida."}
                    </p>
                  </div>
                </div>
              ) : (
                /* Fallback semântico rico para outros nichos: diferenciais, requisitos e vantagens */
                <div className="space-y-3">
                  {/* Benefícios (Vagas) */}
                  {Array.isArray(attrs.benefits) && attrs.benefits.length > 0 && (
                    <div className="p-4 rounded-lg bg-muted/20 border border-border/30 space-y-2">
                      <h4 className="font-bold text-xs text-foreground uppercase tracking-wider flex items-center gap-2">
                        <Award className="size-3.5 text-primary" />
                        <span>Benefícios e Vantagens</span>
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {attrs.benefits.map((b: string, i: number) => (
                          <Badge key={i} variant="secondary" className="text-xs font-semibold px-3 py-1 rounded-lg gap-2 bg-primary/10 text-primary border-primary/20 flex items-center">
                            <Check className="size-3 text-primary shrink-0" />
                            <span>{b}</span>
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Habilidades & Competências (Vagas) */}
                  {Array.isArray(attrs.skills) && attrs.skills.length > 0 && (
                    <div className="p-4 rounded-lg bg-muted/20 border border-border/30 space-y-2">
                      <h4 className="font-bold text-xs text-foreground uppercase tracking-wider flex items-center gap-2">
                        <GraduationCap className="size-3.5 text-primary" />
                        <span>Competências e Habilidades Desejadas</span>
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {attrs.skills.map((s: string, i: number) => (
                          <Badge key={i} variant="outline" className="text-xs font-medium px-3 py-1 rounded-lg">
                            {s}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Dias de Atendimento (Serviço) */}
                  {Array.isArray(attrs.available_weekdays) && attrs.available_weekdays.length > 0 && (
                    <div className="p-4 rounded-lg bg-muted/20 border border-border/30 space-y-2">
                      <h4 className="font-bold text-xs text-foreground uppercase tracking-wider flex items-center gap-2">
                        <Calendar className="size-3.5 text-primary" />
                        <span>Dias da Semana com Atendimento</span>
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { id: "seg", label: "Segunda" },
                          { id: "ter", label: "Terça" },
                          { id: "qua", label: "Quarta" },
                          { id: "qui", label: "Quinta" },
                          { id: "sex", label: "Sexta" },
                          { id: "sab", label: "Sábado" },
                          { id: "dom", label: "Domingo" },
                        ].map((day) => {
                          const isAvail = attrs.available_weekdays.includes(day.id);
                          return (
                            <Badge
                              key={day.id}
                              variant={isAvail ? "default" : "outline"}
                              className={`text-xs px-3 py-1 rounded-lg ${
                                isAvail ? "bg-primary text-primary-foreground font-semibold" : "opacity-35 line-through"
                              }`}
                            >
                              {day.label}
                            </Badge>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Recursos Inclusos na Assinatura */}
                  {(classified.pricing_model === "recurring" || nicheId.includes("assinatura")) &&
                    Array.isArray(classified.recurring_features || attrs.recurring_features) &&
                    (classified.recurring_features || attrs.recurring_features).length > 0 && (
                      <div className="p-4 rounded-lg bg-muted/20 border border-border/30 space-y-2">
                        <h4 className="font-bold text-xs text-foreground uppercase tracking-wider flex items-center gap-2">
                          <Award className="size-3.5 text-primary" />
                          <span>Vantagens do Plano</span>
                        </h4>
                        <div className="space-y-2">
                          {(classified.recurring_features || attrs.recurring_features).map((feat: string, i: number) => (
                            <p key={i} className="text-xs text-foreground font-medium flex items-center gap-2">
                              <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
                              <span>{feat}</span>
                            </p>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Opcionais & Diferenciais (Veículo ou Desapego) */}
                  {Array.isArray(attrs.features) && attrs.features.length > 0 && (
                    <div className="p-4 rounded-lg bg-muted/20 border border-border/30 space-y-2">
                      <h4 className="font-bold text-xs text-foreground uppercase tracking-wider">Opcionais e Diferenciais</h4>
                      <div className="flex flex-wrap gap-2">
                        {attrs.features.map((f: string, i: number) => (
                          <Badge key={i} variant="secondary" className="text-xs font-medium bg-muted">
                            {f}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Procedência (Veículo) */}
                  {Array.isArray(attrs.provenance) && attrs.provenance.length > 0 && (
                    <div className="p-4 rounded-lg bg-muted/20 border border-border/30 space-y-2">
                      <h4 className="font-bold text-xs text-foreground uppercase tracking-wider">Procedência e Documentação</h4>
                      <div className="flex flex-wrap gap-2">
                        {attrs.provenance.map((p: string, i: number) => (
                          <Badge key={i} variant="outline" className="text-xs font-medium bg-primary/10 text-primary border-primary/20 gap-1 flex items-center">
                            <Check className="size-3 text-primary shrink-0" />
                            <span>{p}</span>
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Comodidades (Hospedagem / Imóvel) */}
                  {Array.isArray(attrs.amenities) && attrs.amenities.length > 0 && (
                    <div className="p-4 rounded-lg bg-muted/20 border border-border/30 space-y-2">
                      <h4 className="font-bold text-xs text-foreground uppercase tracking-wider">Comodidades</h4>
                      <div className="flex flex-wrap gap-2">
                        {attrs.amenities.map((a: string, i: number) => (
                          <Badge key={i} variant="outline" className="text-xs font-medium bg-background gap-1 flex items-center">
                            <Check className="size-3 text-primary shrink-0" />
                            <span>{a}</span>
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Destaques Livres (Bio Bullets) */}
                  {bioBullets.length > 0 && (
                    <div className="p-4 rounded-lg bg-muted/20 border border-border/30 space-y-2">
                      <h4 className="font-bold text-xs text-foreground uppercase tracking-wider">Destaques</h4>
                      <div className="space-y-2">
                        {bioBullets.map((b, i) => (
                          <p key={i} className="text-xs text-foreground font-medium flex items-center gap-2">
                            <span className="size-1.5 rounded-full bg-primary shrink-0" />
                            <span>{b}</span>
                          </p>
                        ))}
                      </div>
                    </div>
                  )}

                  {!attrs.amenities?.length &&
                    !bioBullets.length &&
                    !attrs.benefits?.length &&
                    !attrs.skills?.length &&
                    !attrs.features?.length &&
                    !attrs.available_weekdays?.length &&
                    !classified.recurring_features?.length && (
                      <div className="py-12 text-center text-xs text-muted-foreground">
                        Nenhum roteiro ou diferencial detalhado cadastrado.
                      </div>
                    )}
                </div>
              )}
            </div>
          )}

          {/* ── Aba 4: Explore, Condições Comerciais & Pagamento ── */}
          {activeTab === "explore" && (
            <div className="pt-4 space-y-4">
              {/* Card de Preço & Condição Principal */}
              {!((nicheId.includes("doacao") || attrs.is_donation) || (nicheId.includes("vaga") || classified.category === "job")) && (
                <div className="p-4 rounded-lg bg-muted/40 border border-border/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold tracking-wider uppercase text-muted-foreground">
                      Condição Comercial
                    </span>
                    <Badge className="bg-primary/10 text-primary border border-primary/20 text-xs font-bold">
                      {pricingType === "starting_at" ? "A partir de" : pricingType === "on_quote" ? "Sob Cotação" : "Tarifa Direta"}
                    </Badge>
                  </div>

                  <div className="flex items-baseline gap-2">
                    {pricingType === "on_quote" ? (
                      <span className="text-xl sm:text-2xl font-black text-foreground tracking-tight font-display">
                        Sob Consulta
                      </span>
                    ) : pricingType === "free" ? (
                      <span className="text-xl sm:text-2xl font-black text-emerald-600 tracking-tight font-display">
                        Gratuito (Doação)
                      </span>
                    ) : pricingType === "exchange_only" ? (
                      <span className="text-xl sm:text-2xl font-black text-warning-strong tracking-tight font-display">
                        Somente Troca / Permuta
                      </span>
                    ) : pricingType === "price_range" && priceMinCents && priceMaxCents ? (
                      <span className="text-xl sm:text-2xl font-black text-foreground tracking-tight font-display">
                        {formatMoney(priceMinCents)} a {formatMoney(priceMaxCents)}
                      </span>
                    ) : priceCents > 0 ? (
                      <>
                        {pricingType === "starting_at" && (
                          <span className="text-xs text-muted-foreground font-semibold">A partir de</span>
                        )}
                        <span className="text-2xl font-black text-foreground tracking-tight font-display">
                          {maxInstallments > 1 ? `${maxInstallments}x ${formatMoney(installmentCents)}` : formatMoney(priceCents)}
                        </span>
                        {maxInstallments > 1 && (
                          <span className="text-xs text-muted-foreground font-medium">sem juros</span>
                        )}
                      </>
                    ) : (
                      <span className="text-lg font-bold text-foreground">Consulte Valores</span>
                    )}
                  </div>

                  {/* Precificação por Pessoa, por Adulto & Tarifário por Quarto */}
                  {(Number(attrs.price_per_person_cents) > 0 ||
                    Number(attrs.price_per_adult_cents) > 0 ||
                    (Array.isArray(attrs.rooms) && attrs.rooms.length > 0) ||
                    (attrs.room_rates && typeof attrs.room_rates === "object" && !Array.isArray(attrs.room_rates))) && (
                    <div className="pt-3 mt-2 border-t border-border/50 space-y-3">
                      {(Number(attrs.price_per_person_cents) > 0 || Number(attrs.price_per_adult_cents) > 0) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {Number(attrs.price_per_person_cents) > 0 && (
                            <div className="p-3 rounded-lg bg-background border border-border/60 flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-muted-foreground">Valor por Pessoa</span>
                              <strong className="text-sm font-black font-mono text-foreground">
                                {formatMoney(Number(attrs.price_per_person_cents))}
                              </strong>
                            </div>
                          )}
                          {Number(attrs.price_per_adult_cents) > 0 && (
                            <div className="p-3 rounded-lg bg-background border border-border/60 flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-muted-foreground">Valor por Adulto</span>
                              <strong className="text-sm font-black font-mono text-primary">
                                {formatMoney(Number(attrs.price_per_adult_cents))}
                              </strong>
                            </div>
                          )}
                        </div>
                      )}

                      {Array.isArray(attrs.rooms) && attrs.rooms.length > 0 ? (
                        <div className="space-y-2">
                          <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                            Distribuição e Valores por Quarto
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {attrs.rooms.map((rm: any, rmIdx: number) => (
                              <div
                                key={rm.id || rmIdx}
                                className="p-3 rounded-lg bg-background border border-border/60 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-bold text-foreground truncate">
                                    {rm.roomType ? `Quarto ${rm.roomNumber || rmIdx + 1} • ${rm.roomType}` : `Quarto ${rm.roomNumber || rmIdx + 1}`}
                                  </p>
                                  <p className="text-2xs text-muted-foreground">
                                    {rm.adults ?? 2} adulto(s){Number(rm.children) > 0 ? ` + ${rm.children} criança(s)` : ""}
                                  </p>
                                </div>
                                {Number(rm.price_cents) > 0 && (
                                  <div className="text-right shrink-0">
                                    <span className="font-mono font-black text-foreground block">
                                      {formatMoney(Number(rm.price_cents))}
                                    </span>
                                    {Number(rm.price_per_person_cents) > 0 && (
                                      <span className="text-2xs font-mono text-muted-foreground block">
                                        {formatMoney(Number(rm.price_per_person_cents))}/pax
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : attrs.room_rates && typeof attrs.room_rates === "object" && !Array.isArray(attrs.room_rates) ? (
                        (() => {
                          const rateItems = [
                            { label: "Individual (Single)", value: Number(attrs.room_rates.single_cents) },
                            { label: "Duplo / Casal", value: Number(attrs.room_rates.double_cents) },
                            { label: "Triplo", value: Number(attrs.room_rates.triple_cents) },
                            { label: "Quádruplo", value: Number(attrs.room_rates.quad_cents) },
                            { label: "Criança", value: Number(attrs.room_rates.child_cents) },
                          ].filter((r) => Number.isFinite(r.value) && r.value > 0);
                          if (rateItems.length === 0) return null;
                          return (
                            <div className="space-y-2">
                              <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                                Tarifário por Acomodação
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {rateItems.map((item) => (
                                  <div
                                    key={item.label}
                                    className="p-3 rounded-lg bg-background border border-border/60 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="font-medium text-muted-foreground">{item.label}</span>
                                    <strong className="font-mono font-bold text-foreground">
                                      {formatMoney(item.value)}
                                    </strong>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()
                      ) : null}
                    </div>
                  )}

                  {/* Disclaimer legal em destaque */}
                  {disclaimerText && (
                    <p className="text-xs text-muted-foreground flex items-start gap-1 pt-1">
                      <Info className="size-3 text-primary shrink-0 mt-1" />
                      <span>{disclaimerText}</span>
                    </p>
                  )}
                </div>
              )}

              {/* Card Específico de Retirada Solidária (Doação) */}
              {(nicheId.includes("doacao") || attrs.is_donation) ? (
                <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/25 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-xs uppercase tracking-wider">
                    <HeartHandshake className="size-4 text-emerald-600" />
                    <span>Condições de Retirada Solidária</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-3 rounded-lg bg-background border border-border/50 space-y-1">
                      <p className="font-bold text-foreground">Valor: R$ 0,00 (Gratuito)</p>
                      <p className="text-xs text-muted-foreground">Proibida a cobrança de qualquer valor pelo item anunciado nesta modalidade.</p>
                    </div>
                    <div className="p-3 rounded-lg bg-background border border-border/50 space-y-1">
                      <p className="font-bold text-foreground">Retirada e Ponto de Encontro</p>
                      <p className="text-xs text-muted-foreground">O endereço ou local público seguro é combinado diretamente com o doador via chat ou WhatsApp.</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed pt-1">
                    Iniciativa solidária para incentivar a sustentabilidade, doação comunitária e economia circular.
                  </p>
                </div>
              ) : (nicheId.includes("vaga") || classified.category === "job") ? (
                <div className="p-4 rounded-lg bg-primary/5 border border-primary/20 space-y-3">
                  <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-wider">
                    <Briefcase className="size-4 text-primary" />
                    <span>Processo Seletivo e Candidatura</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-center">
                    <div className="p-3 rounded-lg bg-background border border-border/50 space-y-1">
                      <span className="text-xs text-muted-foreground block">Inscrições</span>
                      <strong className="text-xs font-bold text-emerald-600 block">Abertas</strong>
                    </div>
                    <div className="p-3 rounded-lg bg-background border border-border/50 space-y-1">
                      <span className="text-xs text-muted-foreground block">Triagem Média</span>
                      <strong className="text-xs font-bold text-foreground block">Em até 48h</strong>
                    </div>
                    <div className="p-3 rounded-lg bg-background border border-border/50 space-y-1">
                      <span className="text-xs text-muted-foreground block">Canal Oficial</span>
                      <strong className="text-xs font-bold text-primary block">Waesy / WhatsApp</strong>
                    </div>
                  </div>
                  {attrs.work_schedule && (
                    <div className="p-3 rounded-lg bg-background border border-border/50 text-xs flex items-center justify-between">
                      <span className="text-muted-foreground">Escala / Turno:</span>
                      <strong className="text-foreground">{attrs.work_schedule}</strong>
                    </div>
                  )}
                </div>
              ) : (nicheId.includes("assinatura") || classified.pricing_model === "recurring") ? (
                <div className="p-4 rounded-lg bg-muted/30 border border-border/40 space-y-3">
                  <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-wider">
                    <CreditCard className="size-4 text-primary" />
                    <span>Condições do Plano &amp; Assinatura</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-3 rounded-lg bg-background border border-border/50 space-y-1">
                      <p className="font-bold text-foreground">Cobrança Periódica</p>
                      <p className="text-xs text-muted-foreground">
                        {classified.billing_cycle === "yearly" ? "Renovação Anual" : classified.billing_cycle === "quarterly" ? "Renovação Trimestral" : classified.billing_cycle === "semiannual" ? "Renovação Semestral" : "Renovação Mensal"}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-background border border-border/50 space-y-1">
                      <p className="font-bold text-foreground">Cancelamento Descomplicado</p>
                      <p className="text-xs text-muted-foreground">Sem fidelidade obrigatória ou multas abusivas.</p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-border/30 flex items-center justify-between text-xs text-muted-foreground">
                    <span>Meios aceitos para assinatura:</span>
                    <span className="font-bold text-foreground">{acceptsCard ? "Cartão de Crédito" : ""}{acceptsCard && acceptsPix ? " e " : ""}{acceptsPix ? "PIX" : ""}</span>
                  </div>
                </div>
              ) : (
                /* Card Completo de Regras de Pagamento Comercial */
                <div className="p-4 rounded-lg bg-muted/30 border border-border/40 space-y-3">
                  <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-wider">
                    <CreditCard className="size-4 text-primary" />
                    <span>Formas de Pagamento e Condições</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                    {acceptsPix && (
                      <div className="p-2 rounded-lg bg-background border border-border/50 flex items-center gap-2">
                        <div className="size-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                          <QrCode className="size-4.5" />
                        </div>
                        <div>
                          <p className="font-bold text-foreground">PIX à Vista</p>
                          <p className="text-xs text-muted-foreground">
                            {pixDiscountPercent > 0 ? `${pixDiscountPercent}% de desconto imediato` : "Aprovação instantânea"}
                          </p>
                        </div>
                      </div>
                    )}

                    {acceptsCard && (
                      <div className="p-2 rounded-lg bg-background border border-border/50 flex items-center gap-2">
                        <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <CreditCard className="size-4.5" />
                        </div>
                        <div>
                          <p className="font-bold text-foreground">Cartão de Crédito</p>
                          <p className="text-xs text-muted-foreground">
                            Em até <strong>{maxInstallments}x</strong> {installmentCents > 0 ? `de ${formatMoney(installmentCents)}` : ""} {cardInterestFree ? "(sem juros)" : ""}
                          </p>
                        </div>
                      </div>
                    )}

                    {acceptsBoleto && (
                      <div className="p-2 rounded-lg bg-background border border-border/50 flex items-center gap-2">
                        <div className="size-8 rounded-lg bg-muted text-foreground flex items-center justify-center shrink-0">
                          <Receipt className="size-4.5 text-muted-foreground" />
                        </div>
                        <div>
                          <p className="font-bold text-foreground">Boleto à Vista</p>
                          <p className="text-xs text-muted-foreground">
                            Vencimento em {boletoDueDays} dias úteis
                          </p>
                        </div>
                      </div>
                    )}

                    {acceptsBoletoInstallments && (
                      <div className="p-2 rounded-lg bg-background border border-border/50 flex items-center gap-2">
                        <div className="size-8 rounded-lg bg-warning/10 text-warning-strong flex items-center justify-center shrink-0">
                          <FileSpreadsheet className="size-4.5" />
                        </div>
                        <div>
                          <p className="font-bold text-foreground">Boleto Parcelado Direto</p>
                          <p className="text-xs text-muted-foreground">
                            {maxBoletoInstallments > 1 ? <>Em até <strong>{maxBoletoInstallments}x</strong></> : "À vista no boleto"} {boletoMinDownPaymentCents ? `(Entrada ${formatMoney(boletoMinDownPaymentCents)})` : "direto com anunciante"}
                          </p>
                        </div>
                      </div>
                    )}

                    {acceptsCarne && (
                      <div className="p-2 rounded-lg bg-background border border-primary/40 flex items-center gap-2">
                        <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <BookOpenCheck className="size-4.5" />
                        </div>
                        <div>
                          <p className="font-bold text-foreground">Carnê Digital da Loja</p>
                          <p className="text-xs text-muted-foreground">
                            {maxCarneInstallments > 1 ? <>Em até <strong>{maxCarneInstallments}x</strong></> : "À vista no carnê"} {carneGraceDays ? `(1ª parcela em ${carneGraceDays}d)` : ""} direto na Waesy
                          </p>
                        </div>
                      </div>
                    )}

                    {acceptsCash && (
                      <div className="p-2 rounded-lg bg-background border border-border/50 flex items-center gap-2">
                        <div className="size-8 rounded-lg bg-slate-500/10 text-slate-600 flex items-center justify-center shrink-0">
                          <Coins className="size-4.5" />
                        </div>
                        <div>
                          <p className="font-bold text-foreground">Dinheiro em Espécie</p>
                          <p className="text-xs text-muted-foreground">Pagamento presencial na entrega / retirada</p>
                        </div>
                      </div>
                    )}

                    {acceptsTrade && (
                      <div className="p-2 rounded-lg bg-background border border-border/50 flex items-center gap-2">
                        <div className="size-8 rounded-lg bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
                          <Handshake className="size-4.5" />
                        </div>
                        <div>
                          <p className="font-bold text-foreground">Aceita Permuta / Troca</p>
                          <p className="text-xs text-muted-foreground">
                            {tradeNotes || "Aceita propostas de troca sob avaliação"}
                          </p>
                        </div>
                      </div>
                    )}

                    {acceptsFinancing && (
                      <div className="p-2 rounded-lg bg-background border border-border/50 flex items-center gap-2">
                        <div className="size-8 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
                          <Landmark className="size-4.5" />
                        </div>
                        <div>
                          <p className="font-bold text-foreground">Financiamento / Consórcio</p>
                          <p className="text-xs text-muted-foreground">{financingNotes || "Suporte bancário e aprovação de crédito"}</p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Política de Cancelamento */}
                  {cancellationPolicy && (
                    <div className="pt-2 border-t border-border/30 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span className="shrink-0">Política de Cancelamento:</span>
                      <span className="font-bold text-foreground text-right whitespace-pre-line">{cancellationPolicy}</span>
                    </div>
                  )}

                  {/* Requisitos de Embarque, Logística e Campos Customizados */}
                  {(attrs.boarding_requirements ||
                    attrs.gateway_logistics ||
                    (Array.isArray(attrs.custom_field_entries) && attrs.custom_field_entries.length > 0)) && (
                    <div className="pt-3 border-t border-border/30 space-y-3">
                      {attrs.boarding_requirements && (
                        <div className="p-3 rounded-lg bg-background border border-border/60 space-y-1">
                          <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                            Requisitos de Embarque e Documentação
                          </span>
                          <p className="text-xs text-foreground whitespace-pre-line leading-relaxed">
                            {String(attrs.boarding_requirements)}
                          </p>
                        </div>
                      )}
                      {attrs.gateway_logistics && (
                        <div className="p-3 rounded-lg bg-background border border-border/60 space-y-1">
                          <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                            Logística de Embarque e Gateway
                          </span>
                          <p className="text-xs text-foreground whitespace-pre-line leading-relaxed">
                            {String(attrs.gateway_logistics)}
                          </p>
                        </div>
                      )}
                      {Array.isArray(attrs.custom_field_entries) && attrs.custom_field_entries.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {attrs.custom_field_entries.map((entry: any, eIdx: number) => (
                            <div
                              key={entry.key || eIdx}
                              className="p-3 rounded-lg bg-background border border-border/60 space-y-1"
                            >
                              <span className="text-2xs font-bold uppercase tracking-wider text-muted-foreground block">
                                {entry.label}
                              </span>
                              <span className="text-xs font-semibold text-foreground whitespace-pre-line block">
                                {entry.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Card de Transporte Polimórfico (Apenas Turismo/Viagens) */}
              {isTravel && flightDetails && (
                <div className="p-4 rounded-lg bg-muted/40 border border-border/40 space-y-3">

                  {/* ── AÉREO ── */}
                  {(transportType === "airplane") && (
                    <>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="size-8 rounded-lg bg-foreground text-background flex items-center justify-center">
                            <Plane className="size-4" />
                          </div>
                          <div>
                            <h4 className="font-bold text-xs text-foreground">Voo Incluso</h4>
                            {flightDetails.duration_text && (
                              <p className="text-xs text-muted-foreground">{flightDetails.duration_text}</p>
                            )}
                          </div>
                        </div>
                        {flightDetails.price_text && (
                          <span className="font-extrabold text-sm text-foreground font-display">
                            {flightDetails.price_text}
                          </span>
                        )}
                      </div>
                      {(flightDetails.departure_iata || flightDetails.arrival_iata) && (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="font-mono font-bold text-foreground">{flightDetails.departure_iata}</span>
                          <ChevronRight className="size-3.5 shrink-0" />
                          <span className="font-mono font-bold text-foreground">{flightDetails.arrival_iata}</span>
                          {flightDetails.airline && <span className="text-xs">• {flightDetails.airline}</span>}
                          {(Number(flightDetails.connections ?? 0) === 0 && !flightDetails.connection_airports?.length) ? (
                            <span className="text-xs text-emerald-600">• Direto</span>
                          ) : (
                            <span className="text-xs text-warning-strong">
                              • {formatFlightStopsSummary({
                                  stops_count: flightDetails.connections,
                                  connection_airports: flightDetails.connection_airports,
                                  connection_wait: flightDetails.connection_wait,
                                })}
                            </span>
                          )}
                        </div>
                      )}
                      {(flightDetails.departure_time || flightDetails.arrival_time) && (
                        <div className="flex items-center gap-3 text-xs text-muted-foreground">
                          {flightDetails.departure_time && <span>Embarque: <span className="font-mono font-bold text-foreground">{flightDetails.departure_time}</span></span>}
                          {flightDetails.arrival_time && <span>Chegada: <span className="font-mono font-bold text-foreground">{flightDetails.arrival_time}</span></span>}
                        </div>
                      )}
                    </>
                  )}

                  {/* ── TERRESTRE / EXCURSÃO ── */}
                  {transportType === "bus" && (
                    <>
                      <div className="flex items-center gap-3">
                        <div className="size-9 rounded-lg bg-foreground text-background flex items-center justify-center shrink-0">
                          <Bus className="size-4.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-sm text-foreground">Excursão Terrestre</h4>
                          {flightDetails.duration_text && (
                            <p className="text-xs text-muted-foreground">{flightDetails.duration_text}</p>
                          )}
                        </div>
                        {(() => {
                          const cat = CANONICAL_BUS_CATEGORIES.find(b => b.id === flightDetails.bus_category);
                          return cat ? (
                            <Badge variant="outline" className="ml-auto text-xs font-semibold px-3 py-1">{cat.label}</Badge>
                          ) : null;
                        })()}
                      </div>
                      {flightDetails.bus_company && (
                        <p className="text-xs text-muted-foreground flex items-center gap-2 font-medium">
                          <span>Operador / Frota:</span>
                          <span className="text-foreground font-semibold">{flightDetails.bus_company}</span>
                        </p>
                      )}
                      {flightDetails.meeting_point && (
                        <div className="flex items-start gap-2 p-3 rounded-lg bg-background border border-border/70">
                          <MapPin className="size-4 text-primary mt-1 shrink-0" />
                          <div className="space-y-1">
                            <p className="text-xs font-bold text-foreground uppercase tracking-wide">Ponto de Encontro</p>
                            <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed font-medium">{flightDetails.meeting_point}</p>
                          </div>
                        </div>
                      )}
                      {flightDetails.departure_city && !flightDetails.meeting_point && (
                        <p className="text-xs sm:text-sm text-foreground/90 flex items-center gap-2">
                          <MapPin className="size-3.5 shrink-0 text-primary" /> Saída de: <span className="font-bold text-foreground">{flightDetails.departure_city}</span>
                          {flightDetails.departure_time && <span className="font-mono font-bold text-primary">• {flightDetails.departure_time}</span>}
                        </p>
                      )}
                      {Array.isArray(flightDetails.boarding_gateways) && flightDetails.boarding_gateways.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                            Embarques na Rota
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {flightDetails.boarding_gateways.map((gw: string, i: number) => (
                              <span key={i} className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-primary/10 border border-primary/25 text-xs font-semibold text-primary">
                                <Navigation className="size-3 shrink-0" />{gw}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {flightDetails.guide_service && (() => {
                        const guide = CANONICAL_GUIDE_SERVICES.find(g => g.id === flightDetails.guide_service);
                        return guide ? (
                          <div className="flex items-center gap-2 text-xs sm:text-sm text-foreground/90 pt-1">
                            <span className="text-muted-foreground">Acompanhamento:</span>
                            <span className="font-bold text-foreground">{guide.label}</span>
                          </div>
                        ) : null;
                      })()}
                      {flightDetails.return_departure_time && (
                        <p className="text-xs sm:text-sm text-muted-foreground pt-1">
                          Retorno previsto: <span className="font-mono font-bold text-foreground">{flightDetails.return_departure_time}</span>
                        </p>
                      )}
                    </>
                  )}

                  {/* ── MULTIMODAL / COMBO ── */}
                  {transportType === "combo" && (
                    <div className="space-y-3">
                      {/* Trecho 1: Voo */}
                      <div className="flex items-center gap-2">
                        <div className="size-7 rounded-lg bg-foreground text-background flex items-center justify-center shrink-0">
                          <Plane className="size-3.5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-foreground">Voo</p>
                          <p className="text-xs text-muted-foreground break-words text-wrap">
                            {flightDetails.combo_flight_from_iata}
                            {flightDetails.combo_flight_from_iata && flightDetails.combo_flight_to_iata && " → "}
                            {flightDetails.combo_flight_to_iata}
                            {flightDetails.combo_airline && ` • ${flightDetails.combo_airline}`}
                          </p>
                        </div>
                        {flightDetails.combo_flight_price_text && (
                          <span className="text-xs font-bold text-foreground shrink-0">{flightDetails.combo_flight_price_text}</span>
                        )}
                      </div>
                      {/* Divider */}
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <div className="flex-1 h-px bg-border/50" />
                        <RouteIcon className="size-3.5 shrink-0" />
                        <div className="flex-1 h-px bg-border/50" />
                      </div>
                      {/* Trecho 2: Transfer */}
                      <div className="flex items-center gap-2">
                        <div className="size-7 rounded-lg bg-warning/15  text-warning-strong  flex items-center justify-center shrink-0">
                          {(() => {
                            const v = flightDetails.transfer_vehicle || "";
                            if (v.includes("barco") || v.includes("lancha")) return <Ship className="size-3.5" />;
                            return <Bus className="size-3.5" />;
                          })()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-foreground">
                            Transfer {flightDetails.transfer_duration ? `(${flightDetails.transfer_duration})` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground break-words text-wrap">
                            {flightDetails.transfer_from}
                            {flightDetails.transfer_from && flightDetails.transfer_to && " → "}
                            {flightDetails.transfer_to}
                            {(() => {
                              const v = CANONICAL_TRANSFER_VEHICLES.find(x => x.id === flightDetails.transfer_vehicle);
                              return v ? ` • ${v.label}` : "";
                            })()}
                          </p>
                        </div>
                      </div>
                      {flightDetails.guide_service && (() => {
                        const guide = CANONICAL_GUIDE_SERVICES.find(g => g.id === flightDetails.guide_service);
                        return guide ? (
                          <p className="text-xs text-muted-foreground">{guide.label}</p>
                        ) : null;
                      })()}
                      {flightDetails.combo_notes && (
                        <p className="text-xs text-muted-foreground italic">{flightDetails.combo_notes}</p>
                      )}
                    </div>
                  )}

                  {/* ── CRUZEIRO ── */}
                  {transportType === "cruise" && (
                    <>
                      <div className="flex items-center gap-2">
                        <div className="size-8 rounded-lg bg-foreground text-background flex items-center justify-center">
                          <Ship className="size-4" />
                        </div>
                        <div>
                          <h4 className="font-bold text-xs text-foreground">{flightDetails.ship_name || "Cruzeiro"}</h4>
                          {flightDetails.cruise_line && <p className="text-xs text-muted-foreground">{flightDetails.cruise_line}</p>}
                        </div>
                        {flightDetails.cabin_category && (
                          <Badge variant="outline" className="ml-auto text-xs">{flightDetails.cabin_category}</Badge>
                        )}
                      </div>
                      {flightDetails.embarkation_port && (
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <MapPin className="size-3" /> {flightDetails.embarkation_port}
                        </p>
                      )}
                    </>
                  )}

                  {/* ── CARRO / HOTEL ONLY ── */}
                  {(transportType === "car" || transportType === "hotel_only") && flightDetails.meeting_point && (
                    <div className="flex items-start gap-2">
                      <div className="size-7 rounded-lg bg-muted text-muted-foreground flex items-center justify-center shrink-0">
                        {transportType === "car" ? <Car className="size-3.5" /> : <MapPin className="size-3.5" />}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-foreground">Check-in / Encontro</p>
                        <p className="text-xs text-muted-foreground">{flightDetails.meeting_point}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Saídas Confirmadas (Múltiplas Datas - Apenas Turismo/Excursões) */}
              {isTravel && departureOptions.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-bold text-xs text-foreground uppercase tracking-wider flex items-center gap-2">
                    <Calendar className="size-3.5 text-primary" />
                    Saídas Disponíveis
                  </h4>
                  <div className="space-y-2">
                    {departureOptions.map((opt: DepartureOption, i: number) => {
                      const cfg = (opt.status && DEPARTURE_STATUS_CONFIG[opt.status as keyof typeof DEPARTURE_STATUS_CONFIG]) || DEPARTURE_STATUS_CONFIG.confirmed;
                      const depDate = opt.departure_date ? new Date(opt.departure_date + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : "";
                      const retDate = opt.return_date ? new Date(opt.return_date + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }) : "";
                      const optId = opt.id || String(i);
                      const isSelected = selectedDepartureId === optId || (!selectedDepartureId && i === 0);
                      return (
                        <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
                          key={opt.id || i}
                          onClick={() => setSelectedDepartureId(selectedDepartureId === optId ? null : optId)}
                          className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                            "flex items-center justify-between p-2 rounded-lg border transition-colors cursor-pointer text-left",
                            isSelected
                              ? "border-primary ring-2 ring-primary/25 bg-primary/5"
                              : "bg-background border-border/50 hover:border-primary/40 hover:bg-muted/30"
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <Calendar className="size-3.5 text-primary shrink-0" />
                            <div>
                              <div className="flex items-center gap-2">
                                {opt.label && <p className="text-xs font-bold text-foreground">{opt.label}</p>}
                                {isSelected && (
                                  <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-1 rounded-md">
                                    Selecionada
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {depDate}{depDate && retDate && " — "}{retDate}
                                {opt.departure_time && <span className="font-mono ml-1">{opt.departure_time}</span>}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {opt.available_seats !== undefined && opt.available_seats > 0 && (
                              <span className="text-xs text-muted-foreground">{opt.available_seats} vagas</span>
                            )}
                            <span className={cn("text-xs font-bold px-2 py-1 rounded-md border", cfg.color)}>
                              {cfg.icon} {cfg.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Clima Real via wttr.in (Exclusivo para Viagens e Hospedagem) */}
              {(isTravel || isHospitality) && destinationCity ? (
                <WeatherWidget city={destinationCity} />
              ) : null}

              {/* Mapa Interativo */}
              {!hideLocation && classified.location_lat && classified.location_lng ? (
                <div className="space-y-2">
                  <h4 className="font-bold text-xs text-foreground flex items-center gap-2">
                    <MapPin className="size-4 text-primary" />
                    <span>Localização</span>
                  </h4>
                  <div className="h-56 w-full rounded-lg overflow-hidden border border-border/40 relative">
                    <MapLibreCanvas
                      center={{
                        lat: classified.location_lat,
                        lng: classified.location_lng,
                      }}
                      zoom={13}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Coluna Direita: Painel Sticky de Preço, Datas, Stats e CTAs (5 colunas no Desktop) */}
      <div className={cn(isForcedMobile ? "block pt-2 px-4 sm:px-0" : "hidden lg:block lg:col-span-5 lg:sticky lg:top-24", "space-y-4")}>
        <div className="bg-card rounded-lg border border-border/70 p-6 sm:p-7 space-y-5">

          {/* ── 1. Localização / Rota + Título ── */}
          <div className="space-y-2">
            {isTravel ? (
              departureCity ? (
                <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider flex-wrap">
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Navigation className="size-3 shrink-0" />
                    <span>Saída:</span>
                  </span>
                  <span className="font-bold text-foreground">{departureCity}</span>
                  {destinationCity && destinationCity.toLowerCase() !== departureCity.toLowerCase() && (
                    <>
                      <span className="text-muted-foreground/60 mx-1">&rarr;</span>
                      <span className="inline-flex items-center gap-1 text-primary">
                        <span>Destino:</span>
                      </span>
                      <span className="font-bold text-foreground">{destinationCity}</span>
                    </>
                  )}
                </div>
              ) : null
            ) : (
              !hideLocation && classified.location_name && (
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest flex items-center gap-2">
                  <MapPin className="size-3 shrink-0 text-primary" />
                  <span>{classified.location_name}</span>
                </p>
              )
            )}
            <h1 className="text-2xl sm:text-3xl font-black text-foreground leading-tight tracking-tight">
              {classified.title}
            </h1>
          </div>

          {/* ── 2. Destaque Primário Semântico (Tríade de Viagem: Saída / Retorno / Duração em 3 colunas) ── */}
          {(() => {
            const heroHighlight = getClassifiedHeroHighlight(classified, selectedDeparture);
            if (!heroHighlight) return null;
            const gridCols = heroHighlight.tertiaryValue
              ? "grid-cols-1 sm:grid-cols-3"
              : heroHighlight.secondaryValue
              ? "grid-cols-2"
              : "grid-cols-1";
            return (
              <div className={`grid ${gridCols} gap-3 sm:gap-4 py-4 border-t border-b border-border/40`}>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                    {heroHighlight.primaryLabel}
                  </p>
                  <p className="text-sm sm:text-base font-bold text-foreground mt-1 leading-snug break-words">
                    {heroHighlight.primaryValue}
                  </p>
                </div>
                {heroHighlight.secondaryLabel && heroHighlight.secondaryValue && (
                  <div>
                    <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                      {heroHighlight.secondaryLabel}
                    </p>
                    <p className="text-sm sm:text-base font-bold text-foreground mt-1 leading-snug break-words">
                      {heroHighlight.secondaryValue}
                    </p>
                  </div>
                )}
                {heroHighlight.tertiaryLabel && heroHighlight.tertiaryValue && (
                  <div>
                    <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                      {heroHighlight.tertiaryLabel}
                    </p>
                    <p className="text-sm sm:text-base font-bold text-foreground mt-1 leading-snug break-words">
                      {heroHighlight.tertiaryValue}
                    </p>
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── 3. Precificação ── */}
          <div className="p-4 rounded-lg bg-muted/25 dark:bg-muted/15 border border-border/60 space-y-2">
            {pricingType === "starting_at" && (
              <p className="text-xs uppercase font-bold text-muted-foreground tracking-wider">A partir de</p>
            )}
            <div className="flex flex-col">
              {pricingType === "on_quote" ? (
                <span className="text-2xl sm:text-3xl font-black text-foreground">Sob Consulta</span>
              ) : pricingType === "free" ? (
                <span className="text-2xl sm:text-3xl font-black text-emerald-600">Gratuito</span>
              ) : pricingType === "exchange_only" ? (
                <span className="text-2xl sm:text-3xl font-black text-warning-strong">Somente Troca</span>
              ) : priceCents > 0 ? (
                <>
                  {maxInstallments > 1 ? (
                    <>
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-bold text-muted-foreground">{maxInstallments}x</span>
                        <span className="text-3xl sm:text-4xl font-black text-foreground tracking-tight font-display">
                          {formatMoney(installmentCents)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground pt-2 border-t border-border/40 mt-1">
                        <span>Total à vista: <strong className="text-foreground">{formatMoney(priceCents)}</strong></span>
                        <span>•</span>
                        <span className={installmentsInterestFree ? "text-emerald-600 dark:text-emerald-400 font-bold" : "text-primary font-semibold"}>
                          {installmentsInterestFree ? "sem juros" : "no cartão"}
                        </span>
                      </div>

                      {/* Toggle Inline da Tabela Completa de Parcelas no Desktop */}
                      <button
                        type="button"
                        onClick={() => setShowDesktopInstallments(!showDesktopInstallments)}
                        className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>{showDesktopInstallments ? "Ocultar tabela" : `Ver parcelas em até ${maxInstallments}x`}</span>
                        <ChevronDown className={cn("size-3 transition-transform", showDesktopInstallments && "rotate-180")} />
                      </button>

                      {showDesktopInstallments && (
                        <div className="pt-2 divide-y divide-border/20 max-h-48 overflow-y-auto no-scrollbar border-t border-border/30 mt-1">
                          {Array.from({ length: maxInstallments }, (_, idx) => {
                            const num = idx + 1;
                            const part = Math.round(priceCents / num);
                            return (
                              <div key={num} className="py-2 flex items-center justify-between text-xs">
                                <span className="text-foreground font-medium">{num}x de {formatMoney(part)}</span>
                                <span className={installmentsInterestFree ? "text-emerald-600 dark:text-emerald-400 font-semibold" : "text-muted-foreground"}>
                                  {installmentsInterestFree ? "Sem juros" : "No cartão"}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="text-3xl sm:text-4xl font-black text-foreground tracking-tight font-display">
                      {formatMoney(priceCents)}
                    </span>
                  )}
                  {pixDiscountPercent > 0 && (() => {
                    const pixPrice = Math.round(priceCents * (1 - pixDiscountPercent / 100));
                    const pixSavings = priceCents - pixPrice;
                    return (
                      <div className="pt-2 border-t border-border/40 mt-1 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">À vista no PIX:</span>
                          <span className="text-xs font-black text-foreground font-display">{formatMoney(pixPrice)}</span>
                        </div>
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2 py-1 rounded-md border border-emerald-500/20">
                          Economize {formatMoney(pixSavings)} (-{pixDiscountPercent}%)
                        </span>
                      </div>
                    );
                  })()}
                  {(Number(attrs.price_per_person_cents) > 0 || Number(attrs.price_per_adult_cents) > 0) && (
                    <div className="pt-2 border-t border-border/40 mt-1 grid grid-cols-2 gap-2 text-xs">
                      {Number(attrs.price_per_person_cents) > 0 && (
                        <div className="p-2 rounded-md bg-background/80 border border-border/50">
                          <span className="text-2xs text-muted-foreground block">Por Pessoa</span>
                          <strong className="font-mono font-bold text-foreground">
                            {formatMoney(Number(attrs.price_per_person_cents))}
                          </strong>
                        </div>
                      )}
                      {Number(attrs.price_per_adult_cents) > 0 && (
                        <div className="p-2 rounded-md bg-background/80 border border-border/50">
                          <span className="text-2xs text-muted-foreground block">Por Adulto</span>
                          <strong className="font-mono font-bold text-primary">
                            {formatMoney(Number(attrs.price_per_adult_cents))}
                          </strong>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <span className="text-xl font-bold text-foreground">Consulte Valores</span>
              )}
            </div>
          </div>

          {/* ── 4. Specs Minimalistas (Duração / Regime / Vagas e outros nichos — Sem Pills) ── */}
          {(() => {
            const editorialSpecs = getClassifiedEditorialSpecs(classified);
            const combinedSpecs = editorialSpecs.length > 0
              ? editorialSpecs
              : headerStats.map(s => ({ label: s.label, value: s.val }));
            if (combinedSpecs.length === 0) return null;
            return (
              <div className="border-t border-border/40 pt-4 grid grid-cols-2 gap-x-6 gap-y-4">
                {combinedSpecs.map((spec, i) => (
                  <div key={i}>
                    <p className="text-xs uppercase tracking-widest text-muted-foreground font-semibold">
                      {spec.label}
                    </p>
                    <p className="text-sm font-bold text-foreground mt-1 leading-snug">
                      {spec.value}
                    </p>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* ── 5. Feature Cards — lista textual limpa complementar ── */}
          {(() => {
            const fCards = getClassifiedFeatureCards(classified);
            if (!fCards || fCards.length === 0) return null;
            return (
              <div className="border-t border-border/40 pt-2 space-y-0">
                {fCards.map((card, idx) => (
                  <div
                    key={idx}
                    className="flex items-baseline justify-between py-2 border-b border-border/30 last:border-0"
                  >
                    <span className="text-xs text-muted-foreground">{card.title}</span>
                    <span className="text-xs font-bold text-foreground text-right">{card.value}</span>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* ── 6. Botões de Conversão Primária Desktop ── */}
          <div className="space-y-2 pt-1 border-t border-border/40">
            <Button
              type="button"
              disabled={ctaDisabled}
              onClick={handleOpenAction}
              className="w-full h-12 sm:h-13 rounded-lg bg-foreground text-background hover:bg-foreground/90 font-black text-sm tracking-tight active:scale-98 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {getPrimaryCtaLabel()}
            </Button>

            <div className="grid grid-cols-2 gap-2">
              {advertiserPhone && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleWhatsAppDirect}
                  className="h-11 rounded-lg border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-bold text-xs gap-2 cursor-pointer"
                >
                  <MessageCircle className="size-4" />
                  <span>WhatsApp</span>
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => setIsContactModalOpen(true)}
                className="h-11 rounded-lg border-border/80 text-foreground hover:bg-muted font-bold text-xs gap-2 cursor-pointer"
              >
                <MessageSquare className="size-4" />
                <span>Mais Opções</span>
              </Button>
            </div>
          </div>

          {/* ── 7. Card do Anunciante Desktop (Integrado na Base) ── */}
          <div className="pt-3 border-t border-border/40 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-11 rounded-lg bg-background border border-border/70 overflow-hidden shrink-0 flex items-center justify-center">
                {advertiserAvatar ? (
                  <img src={advertiserAvatar} alt={advertiserName} className="size-full object-cover" />
                ) : isCompany ? (
                  <StoreIcon className="size-5 text-muted-foreground" />
                ) : (
                  <User className="size-5 text-muted-foreground" />
                )}
              </div>
              <div className="min-w-0 flex flex-col">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-sm text-foreground break-words">
                    {advertiserName}
                  </span>
                  <VerifiedBadge
                    isVerified={Boolean((classified as any)?.store?.is_verified || (classified as any)?.author?.is_verified || (classified as any)?.is_verified)}
                    badgeUrl={(classified as any)?.store?.verified_badge_url || (classified as any)?.author?.verified_badge_url || null}
                    size="sm"
                    title="Verificado pelo Admin Master"
                  />
                </div>
                <span className="text-xs text-muted-foreground break-words">
                  {isTravel ? (isCompany ? "Agência / Operadora Oficial" : "Organizador da Excursão") : (advertiserCity ? `${advertiserCity} • ` : "") + (isCompany ? "Loja Oficial" : "Anunciante")}
                </span>
              </div>
            </div>

            {storeProfileUrl && (
              <Button asChild size="sm" variant="outline" className="h-11 min-h-11 sm:h-9 px-3 rounded-lg text-xs font-bold border-border/80 hover:bg-background shrink-0">
                <Link to={storeProfileUrl}>
                  <span>{isCompany ? "Ver Loja" : "Ver Perfil"}</span>
                  <ChevronRight className="size-3 ml-1" />
                </Link>
              </Button>
            )}
          </div>

        </div>
      </div>
      </div>
      {/* close lg:grid-cols-12 */}
      </div>

      {/* ── Barra Inferior Flutuante Fixa (Apenas no Mobile) ── */}
      <div className={cn(isForcedMobile ? "hidden" : "md:hidden", "fixed bottom-0 inset-x-0 z-30 bg-background border-t border-border pb-3 pb-safe")}>
        <div className="max-w-3xl lg:max-w-4xl mx-auto px-4 sm:px-6 md:px-8 py-2 sm:py-3 flex items-center justify-between gap-3">
          {/* Lado Esquerdo: Valor Parcelado / Total Limpo (Sem cortes, clicável para abrir opções) */}
          <button
            type="button"
            onClick={() => setIsContactModalOpen(true)}
            className="flex flex-col text-left min-w-0 flex-1 cursor-pointer group active:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title="Ver opções de pagamento e atendimento"
          >
            {pricingType === "on_quote" ? (
              <div className="flex items-center gap-1">
                <span className="text-sm sm:text-base font-black text-foreground tracking-tight">Sob Consulta</span>
                <ChevronUp className="size-3.5 text-muted-foreground" />
              </div>
            ) : pricingType === "free" ? (
              <div className="flex items-center gap-1">
                <span className="text-sm sm:text-base font-black text-emerald-600 tracking-tight">Gratuito</span>
                <ChevronUp className="size-3.5 text-muted-foreground" />
              </div>
            ) : pricingType === "exchange_only" ? (
              <div className="flex items-center gap-1">
                <span className="text-sm sm:text-base font-black text-warning-strong tracking-tight">Somente Troca</span>
                <ChevronUp className="size-3.5 text-muted-foreground" />
              </div>
            ) : priceCents > 0 ? (
              <>
                <div className="flex items-baseline gap-2 min-w-0">
                  {pricingType === "starting_at" && (
                    <span className="text-xs font-bold text-muted-foreground uppercase shrink-0">A partir</span>
                  )}
                  {maxInstallments > 1 ? (
                    <>
                      <span className="text-xs sm:text-sm font-bold text-muted-foreground uppercase tracking-tight shrink-0">
                        {maxInstallments}x de
                      </span>
                      <span className="text-base sm:text-lg font-black text-foreground tracking-tight font-display whitespace-nowrap shrink-0">
                        {formatMoney(installmentCents)}
                      </span>
                    </>
                  ) : (
                    <span className="text-base sm:text-lg font-black text-foreground tracking-tight font-display whitespace-nowrap shrink-0">
                      {formatMoney(priceCents)}
                    </span>
                  )}
                  <ChevronUp className="size-3.5 text-muted-foreground shrink-0 group-hover:-translate-y-0.5 transition-transform" />
                </div>
                <div className="flex items-center gap-2 text-xs sm:text-xs text-muted-foreground flex-wrap gap-1">
                  {maxInstallments > 1 ? (
                    <>
                      <span>Total: {formatMoney(priceCents)}</span>
                      <span>•</span>
                      <span className={installmentsInterestFree ? "text-emerald-600 dark:text-emerald-400 font-semibold" : ""}>
                        {installmentsInterestFree ? "sem juros" : "no cartão"}
                      </span>
                    </>
                  ) : (
                    <span>À vista</span>
                  )}
                  {pixDiscountPercent > 0 && (
                    <span className="ml-1 text-emerald-600 dark:text-emerald-400 font-bold bg-muted border border-border px-2 py-1 rounded-md text-xs">
                      -{pixDiscountPercent}% PIX
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-foreground">Consulte Valores</span>
                <ChevronUp className="size-3 text-muted-foreground" />
              </div>
            )}
          </button>

          {/* Lado Direito: Botão Primário Responsivo */}
          <Button
            type="button"
            disabled={ctaDisabled}
            onClick={handlePrimaryCtaClick}
            className="h-11 px-5 sm:px-7 rounded-lg bg-foreground text-background hover:opacity-90 font-extrabold text-xs tracking-tight active:scale-95 transition-colors shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {getPrimaryCtaLabel()}
          </Button>
        </div>
      </div>

      {/* ── Modal de Story Individual ── */}
      {activeStoryModal && (
        <Dialog open={!!activeStoryModal} onOpenChange={() => setActiveStoryModal(null)}>
          <DialogContent className="max-w-sm p-4 rounded-lg bg-background border border-border">
            <DialogHeader>
              <DialogTitle className="text-sm font-bold text-foreground">
                {activeStoryModal.title}
              </DialogTitle>
            </DialogHeader>
            <div className="pt-2">
              <img
                src={activeStoryModal.image || images[0]}
                alt={activeStoryModal.title}
                className="w-full h-80 object-cover rounded-lg"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* ── Modal de Imagem em Tela Cheia (Padrão Apple & Airbnb com Navegação Completa) ── */}
      {fullscreenImage && (
        <Dialog open={!!fullscreenImage} onOpenChange={() => setFullscreenImage(null)}>
          <DialogContent hideCloseButton className="max-w-4xl p-0 bg-foreground border-none overflow-hidden sm:rounded-lg text-background select-none">
            {/* Topbar do Modal: Contador e Botão Fechar */}
            <div className="absolute top-3 left-3 right-3 z-50 flex items-center justify-between pointer-events-none">
              <span className="px-3 py-2 rounded-md bg-card text-foreground text-xs font-mono font-medium border border-border pointer-events-auto">
                Foto {activeImageIndex + 1} de {images.length}
              </span>
              <button
                type="button"
                onClick={() => setFullscreenImage(null)}
                className="size-11 rounded-lg bg-card hover:bg-muted text-foreground flex items-center justify-center border border-border transition-colors pointer-events-auto cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title="Fechar (Esc)"
                aria-label="Fechar ampliação"
              >
                <X className="size-4.5" />
              </button>
            </div>

            {/* Imagem Principal Centralizada */}
            <div className="relative w-full flex-1 min-h-0 flex items-center justify-center p-4">
              <img
                src={fullscreenImage}
                alt={`Foto ${activeImageIndex + 1}`}
                className="max-w-full max-h-full object-contain rounded-lg animate-in fade-in duration-200"
              />

              {/* Chevrons Flutuantes de Navegação (se houver mais de 1 foto) */}
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const prevIdx = (activeImageIndex - 1 + images.length) % images.length;
                      setActiveImageIndex(prevIdx);
                      setFullscreenImage(images[prevIdx]);
                    }}
                    className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 size-11 rounded-lg bg-card hover:bg-muted text-foreground flex items-center justify-center border border-border transition-colors cursor-pointer hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    title="Foto anterior (Seta esquerda)"
                    aria-label="Foto anterior"
                  >
                    <ChevronLeft className="size-6" />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const nextIdx = (activeImageIndex + 1) % images.length;
                      setActiveImageIndex(nextIdx);
                      setFullscreenImage(images[nextIdx]);
                    }}
                    className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 size-11 rounded-lg bg-card hover:bg-muted text-foreground flex items-center justify-center border border-border transition-colors cursor-pointer hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    title="Próxima foto (Seta direita)"
                    aria-label="Próxima foto"
                  >
                    <ChevronRight className="size-6" />
                  </button>
                </>
              )}
            </div>

            {/* Miniaturas na Base do Modal */}
            {images.length > 1 && (
              <div className="p-3 bg-foreground border-t border-border flex items-center justify-center gap-2 overflow-x-auto carousel no-scrollbar">
                {images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActiveImageIndex(idx);
                      setFullscreenImage(img);
                    }}
                    className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                      "size-12 rounded-lg overflow-hidden border shrink-0 transition-colors cursor-pointer",
                      activeImageIndex === idx
                        ? "border-primary ring-2 ring-primary scale-105 opacity-100"
                        : "border-border opacity-60 hover:opacity-90"
                    )}
                  >
                    <img src={img} alt={`Miniatura ${idx + 1}`} className="size-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}

      {/* ── Modal de Opções de Pagamento, Atendimento & Negociação (Apple HIG List Format) ── */}
      <Dialog open={isContactModalOpen} onOpenChange={setIsContactModalOpen}>
        <DialogContent className="max-w-md p-5 rounded-lg bg-background border border-border max-h-(--spacing-screen-90,90vh) overflow-y-auto no-scrollbar">
          <DialogHeader className="pb-1">
            <DialogTitle className="text-base font-bold text-foreground">
              {classified.title || "Opções & Atendimento"}
            </DialogTitle>
            <p className="text-xs text-muted-foreground">
              {advertiserCity ? `${advertiserCity} • ` : ""}{advertiserName}
            </p>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* ── 1. Valores & Condições de Pagamento (Formato Lista Apple HIG) ── */}
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground px-1 block">
                Valores e Condições de Pagamento
              </span>
              <div className="rounded-lg border border-border/60 bg-muted/20 divide-y divide-border/40 overflow-hidden text-xs">
                {/* 1.1 Valor Total */}
                <div className="p-4 flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">Valor Total</span>
                  <span className="font-black text-base text-foreground font-display">
                    {priceCents > 0 ? formatMoney(priceCents) : "Sob Consulta"}
                  </span>
                </div>

                {/* 1.2 Valor com Desconto no PIX */}
                {priceCents > 0 && (
                  <div className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground font-medium">À Vista no PIX</span>
                      {pixDiscountPercent > 0 && (
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-md">
                          -{pixDiscountPercent}% OFF
                        </span>
                      )}
                    </div>
                    <span className="font-bold text-sm text-emerald-600 dark:text-emerald-400 font-display">
                      {formatMoney(pixDiscountPercent > 0 ? Math.round(priceCents * (1 - pixDiscountPercent / 100)) : priceCents)}
                    </span>
                  </div>
                )}

                {/* 1.3 Valor Parcelado (com/sem juros) */}
                {priceCents > 0 && maxInstallments > 1 && (
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground font-medium">Parcelamento no Cartão</span>
                      <span className="font-bold text-foreground">
                        Até {maxInstallments}x de {formatMoney(installmentCents)}{" "}
                        <span className={installmentsInterestFree ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground font-normal"}>
                          ({installmentsInterestFree ? "Sem juros" : "No cartão"})
                        </span>
                      </span>
                    </div>

                    {/* Toggle Expansível de Todas as Parcelas */}
                    <button
                      type="button"
                      onClick={() => setShowAllInstallments(!showAllInstallments)}
                      className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>{showAllInstallments ? "Ocultar tabela" : `Ver todas as parcelas (1x a ${maxInstallments}x)`}</span>
                      <ChevronDown className={cn("size-3 transition-transform", showAllInstallments && "rotate-180")} />
                    </button>

                    {showAllInstallments && (
                      <div className="pt-2 divide-y divide-border/20 max-h-44 overflow-y-auto no-scrollbar">
                        {Array.from({ length: maxInstallments }, (_, idx) => {
                          const num = idx + 1;
                          const part = Math.round(priceCents / num);
                          return (
                            <div key={num} className="py-2 flex items-center justify-between text-xs">
                              <span className="text-foreground">{num}x de {formatMoney(part)}</span>
                              <span className={installmentsInterestFree ? "text-emerald-600 dark:text-emerald-400 font-medium" : "text-muted-foreground"}>
                                {installmentsInterestFree ? "Sem juros" : "No cartão"}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* 1.4 Formas de Pagamento Aceitas */}
                <div className="p-4 flex items-center justify-between text-muted-foreground">
                  <span className="font-medium">Formas de Pagamento</span>
                  <span className="font-semibold text-foreground text-xs">
                    PIX • Cartão de Crédito{acceptsBoleto ? " • Boleto" : ""}{acceptsCash ? " • Dinheiro" : ""}
                  </span>
                </div>
              </div>
            </div>

            {/* ── 2. Opções de Atendimento & Negociação (Botões em Lista Apple HIG) ── */}
            <div className="space-y-2 pt-1">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground px-1 block">
                Canais de Atendimento e Negociação
              </span>

              {/* Botão 1: WhatsApp Oficial */}
              {advertiserPhone && (
                <button
                  type="button"
                  onClick={() => {
                    setIsContactModalOpen(false);
                    handleWhatsAppDirect();
                  }}
                  className="w-full min-h-12 p-3 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-between text-left transition-colors active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-3">
                    <div className="size-9 rounded-lg bg-emerald-500 text-foreground flex items-center justify-center shrink-0">
                      <MessageCircle className="size-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">WhatsApp Oficial</p>
                      <p className="text-xs text-muted-foreground">Atendimento direto com resposta rápida</p>
                    </div>
                  </div>
                  <ChevronRight className="size-4 text-emerald-600" />
                </button>
              )}

              {/* Botão 2: Inbox / Chat pelo App */}
              <button
                type="button"
                onClick={() => setShowChatInput(!showChatInput)}
                className="w-full min-h-12 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 border border-border/50 flex items-center justify-between text-left transition-colors active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-3">
                  <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <MessageSquare className="size-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-foreground">Inbox / Chat pelo App</p>
                    <p className="text-xs text-muted-foreground">Envie uma mensagem direta ao anunciante</p>
                  </div>
                </div>
                <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", showChatInput && "rotate-180")} />
              </button>

              {showChatInput && (
                <div className="p-3 rounded-lg bg-muted/20 border border-border/40 space-y-2">
                  <Textarea
                    placeholder="Olá! Tenho interesse neste anúncio e gostaria de tirar dúvidas ou fazer uma proposta..."
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    rows={3}
                    className="text-xs resize-none"
                  />
                  <Button
                    type="button"
                    onClick={handleSendAppMessage}
                    disabled={isSendingMessage || !contactMessage.trim()}
                    className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2"
                  >
                    {isSendingMessage ? "Enviando..." : "Enviar Mensagem pelo Chat"}
                  </Button>
                </div>
              )}

              
              {/* Botão PIX Direto */}
              {effectivePixKey && (
                <button
                  type="button"
                  onClick={() => {
                    setIsContactModalOpen(false);
                    setIsPixPaymentModalOpen(true);
                  }}
                  className="w-full min-h-12 p-3 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-between text-left transition-colors active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-3">
                    <div className="size-9 rounded-lg bg-emerald-600 text-foreground flex items-center justify-center shrink-0">
                      <QrCode className="size-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">Pagar com PIX Instantâneo</p>
                      <p className="text-xs text-muted-foreground">Copiar chave PIX e transferir com confirmação</p>
                    </div>
                  </div>
                  <ChevronRight className="size-4 text-emerald-600" />
                </button>
              )}

              {/* Botão Link de Pagamento Direto */}
              {effectivePaymentLink && (
                <a
                  href={effectivePaymentLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setIsContactModalOpen(false)}
                  className="w-full min-h-12 p-3 rounded-lg bg-blue-500/10 hover:bg-blue-500/15 border border-blue-500/25 flex items-center justify-between text-left transition-colors active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-3">
                    <div className="size-9 rounded-lg bg-blue-600 text-foreground flex items-center justify-center shrink-0">
                      <CreditCard className="size-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-blue-800 dark:text-blue-300">Pagar com Cartão Online</p>
                      <p className="text-xs text-muted-foreground">Checkout seguro externo do anunciante</p>
                    </div>
                  </div>
                  <ExternalLink className="size-4 text-blue-600" />
                </a>
              )}

              {/* Botão 3: Enviar Proposta / Reserva Formal */}
              {(isTravel || isHospitality) ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsContactModalOpen(false);
                    setIsBookingDossierOpen(true);
                  }}
                  className="w-full min-h-12 p-3 rounded-lg bg-foreground text-background hover:bg-foreground/90 flex items-center justify-between text-left transition-colors active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-3">
                    <div className="size-9 rounded-lg bg-background/20 text-background flex items-center justify-center shrink-0">
                      <Calendar className="size-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-background">Reservar Pacote Terrestre</p>
                      <p className="text-xs text-background/80">Preencher dados dos passageiros e itinerário</p>
                    </div>
                  </div>
                  <ChevronRight className="size-4 text-background/80" />
                </button>
              ) : onOpenProposalModal ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsContactModalOpen(false);
                    onOpenProposalModal();
                  }}
                  className="w-full min-h-12 p-3 rounded-lg bg-foreground text-background hover:bg-foreground/90 flex items-center justify-between text-left transition-colors active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-3">
                    <div className="size-9 rounded-lg bg-background/20 text-background flex items-center justify-center shrink-0">
                      <Send className="size-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-background">Enviar Proposta Formal</p>
                      <p className="text-xs text-background/80">Negocie valores e condições personalizadas</p>
                    </div>
                  </div>
                  <ChevronRight className="size-4 text-background/80" />
                </button>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      
      {/* ── Modal Player de Vídeo do Feed ── */}
      <Dialog open={!!selectedVideoUrl} onOpenChange={(open) => !open && setSelectedVideoUrl(null)}>
        <DialogContent className="max-w-2xl p-2 sm:p-4 rounded-lg bg-card border border-border text-foreground">
          <div className="relative aspect-video rounded-lg overflow-hidden bg-neutral-950 flex items-center justify-center">
            {selectedVideoUrl && (
              <video
                src={selectedVideoUrl}
                controls
                autoPlay
                playsInline
                className="size-full object-contain"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Modal de Pagamento Rápido via PIX ── */}
      <Dialog open={isPixPaymentModalOpen} onOpenChange={setIsPixPaymentModalOpen}>
        <DialogContent className="max-w-sm p-5 rounded-lg bg-background border border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <QrCode className="size-5 text-emerald-600" />
              <span>Pagar com PIX</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {priceCents > 0 && (
              <div className="p-4 rounded-lg bg-muted border border-border text-center">
                <span className="text-xs text-muted-foreground font-medium">Valor Total</span>
                <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-display">
                  {formatMoney(priceCents)}
                </p>
                {effectivePixReceiver && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Beneficiário: <strong className="text-foreground">{effectivePixReceiver}</strong>
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-foreground">Chave PIX do Anunciante</Label>
              <div className="p-3 rounded-lg bg-muted border border-border font-mono text-xs text-foreground break-all select-all flex items-center justify-between gap-2">
                <span>{effectivePixKey || "Chave PIX sob consulta"}</span>
              </div>
              <Button
                type="button"
                onClick={() => {
                  if (effectivePixKey) {
                    navigator.clipboard.writeText(effectivePixKey);
                    toast.success("Chave PIX copiada para a área de transferência!");
                  }
                }}
                className="w-full h-11 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-primary-foreground font-bold text-xs gap-2"
              >
                <Check className="size-4" />
                <span>Copiar Chave PIX</span>
              </Button>
            </div>

            <div className="p-3 rounded-lg bg-muted border border-border text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Instruções:</p>
              <p>1. Abra o app do seu banco e selecione a opção PIX Copia e Cola / Chave.</p>
              <p>2. Confirme o valor e o nome do beneficiário.</p>
              <p>3. Após pagar, envie o comprovante diretamente pelo chat ou WhatsApp do anúncio.</p>
            </div>

            {advertiserPhone && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsPixPaymentModalOpen(false);
                  handleWhatsAppDirect();
                }}
                className="w-full h-11 min-h-11 rounded-lg border-border text-foreground font-semibold text-xs gap-2"
              >
                <MessageCircle className="size-4" />
                <span>Enviar Comprovante pelo WhatsApp</span>
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>


      {/* ── Modal de Detalhamento de Parcelas ── */}
      <Dialog open={isInstallmentsModalOpen} onOpenChange={setIsInstallmentsModalOpen}>
        <DialogContent className="max-w-sm p-5 rounded-lg bg-background border border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <CreditCard className="size-5 text-primary" />
              <span>Condições de Pagamento</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 pt-2">
            <div className="p-3 rounded-lg bg-muted border border-border text-center">
              <span className="text-xs text-muted-foreground font-medium">Valor Total</span>
              <p className="text-xl font-black text-foreground font-display">{formatMoney(priceCents)}</p>
              {pixDiscountPercent > 0 && (
                <p className="text-xs font-bold text-emerald-600 mt-1">
                  PIX: {formatMoney(Math.round(priceCents * (1 - pixDiscountPercent / 100)))} ({pixDiscountPercent}% de desconto)
                </p>
              )}
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto no-scrollbar pr-1 divide-y divide-border/30">
              {Array.from({ length: maxInstallments }, (_, idx) => {
                const num = idx + 1;
                const partCents = Math.round(priceCents / num);
                return (
                  <div key={num} className="pt-2 first:pt-0 flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">{num}x de {formatMoney(partCents)}</span>
                    <span className={installmentsInterestFree ? "text-emerald-600 dark:text-emerald-400 font-medium" : "text-muted-foreground"}>
                      {installmentsInterestFree ? "Sem juros" : "No cartão"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Modal de Informações do Anúncio ── */}
      <TravelBookingDossierModal
        open={isBookingDossierOpen}
        onOpenChange={setIsBookingDossierOpen}
        classified={classified}
      />

      {/* ── Modal do Gerador de Flyers / Stories Promocionais ── */}
      <TravelPromoFlyerModal
        isOpen={isPromoFlyerOpen}
        onClose={() => setIsPromoFlyerOpen(false)}
        niche={isTravel ? "turismo" : (nicheId || "turismo")}
        destinationTitle={classified.title || attrs.destination_city || "Destino Turístico"}
        destinationCity={attrs.destination_city || attrs.destination}
        datesText={attrs.dates_text}
        inclusions={travelPromoInclusions}
        priceCents={classified.price_cents}
        installments={maxInstallments}
        backgroundImageUrl={images[0]}
        storeName={classified.stores?.name || classified.store_name || "Waesy Turismo"}
        publicOfferUrl={typeof window !== "undefined" ? window.location.href : undefined}
      />

      {/* ── Modal Universal de Captura de Leads / Landing ── */}
      {(classified?.lead_form || classified?.form_id || classified?.attributes?.inquiry_config?.enabled) && (
        <LeadFormModal
          formSlug={classified.lead_form?.slug || null}
          formId={classified.form_id || null}
          initialForm={classified.lead_form || null}
          classifiedId={classified.id}
          classifiedTitle={classified.title}
          prefillContext={{
            title: classified.title,
            destination:
              classified?.attributes?.destination_city ||
              classified?.attributes?.destination ||
              classified.city ||
              classified.title,
            departureDate:
              classified?.attributes?.departure_date ||
              classified?.attributes?.flight_details?.departure_date ||
              null,
            returnDate:
              classified?.attributes?.return_date ||
              classified?.attributes?.flight_details?.return_date ||
              null,
          }}
          nicheId={nicheId}
          isOpen={isLeadFormModalOpen}
          onOpenChange={setIsLeadFormModalOpen}
          civilInquiryConfig={classified?.attributes?.inquiry_config}
          onStartSdrChat={onOpenCompanionCard}
          triggerScrollPct={
            classified.lead_form?.trigger_mode === "scroll_50"
              ? (classified.lead_form.scroll_trigger_pct || 50)
              : null
          }
        />
      )}
    </div>
  );
}


// ── Retrocompatibilidade Canônica ───────────────────────────────────────────
export const InstagramTravelView = EditorialShowcaseView;
export type InstagramTravelViewProps = EditorialShowcaseViewProps;
