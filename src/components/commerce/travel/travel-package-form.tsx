import React, { useState } from "react";
import {
  Plane,
  Bus,
  Ship,
  Hotel,
  Calendar,
  Plus,
  Trash2,
  Sliders,
  MapPin,
  Clock,
  ShieldCheck,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Star,
  X,
  Loader2,
  CreditCard,
  Car,
  CheckCircle2,
  MessageCircle,
  Bot,
  Building2,
  Tag,
  Key,
  Navigation,
  Users,
  FileText,
  DollarSign,
  Percent,
  ExternalLink,
  Route as RouteIcon,
  Image as ImageIcon,
} from "lucide-react";
import { ImageUpload } from "@/components/ui/image-upload";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  listHotelsBank,
  createHotel,
  listDestinations,
  createDestination,
  type HotelBankDTO,
  type DestinationDTO,
} from "@/services/travel-catalog.functions";
import { HotelCombobox, type HotelComboboxItem } from "@/components/ui/hotel-combobox";
import {
  type TravelPackageData,
  type TravelItineraryDay,
  type TravelNearbyRecommendation,
  type FlightDetails,
  type PaymentConditions,
  type TravelRoomRates,
} from "@/types/travel-package";
import { StoryHighlightUploader, type StoryHighlight } from "@/components/classifieds/story-highlight-uploader";
import { WeatherWidget } from "@/components/classifieds/weather-widget";
import {
  type DepartureOption,
  type DepartureStatus,
  DEPARTURE_STATUS_CONFIG,
  CANONICAL_AIRLINES as CANONICAL_AIRLINES_CATALOG,
  CANONICAL_BUS_CATEGORIES,
  CANONICAL_TRANSFER_VEHICLES,
  CANONICAL_GUIDE_SERVICES,
  CANONICAL_CRUISE_LINES,
  CANONICAL_TRANSPORT_TYPES,
} from "@/lib/classifieds/canonical-airports";
import { uploadClassifiedMedia } from "@/lib/classifieds/upload-classified-media";
import { formatMoney } from "@/lib/money";
import { calcDepositAndBalancePlan } from "@/lib/pricing/price-calculator";
import { CurrencyField } from "@/components/ui/currency-field";
import { AirportCombobox } from "@/components/ui/airport-combobox";
import { cn } from "@/lib/utils";
import { TravelAiImporterBanner } from "@/components/tourism/promotional-flyer/travel-ai-importer-banner";
import {
  publishExtractedTravelPackageToCatalogAndMatchRadar,
  type ExtractedTravelAdDTO,
} from "@/services/travel-ai-extractor.functions";
import {
  TravelPackageCruisesSection,
  TravelPackageMultiFlightsSection,
  TravelPackageMultiHotelsSection,
  TravelPackageTransfersAndToursSection,
  TravelPackageWebPageSection,
} from "./travel-package-unified-extensions";
import { clampInstallments } from "@/lib/tourism/payment-policy";
import { listAgencyGroupTours } from "@/services/group-tours.functions";

export interface TravelPackageFormProps {
  value: Partial<TravelPackageData>;
  onChange: (val: Partial<TravelPackageData>) => void;
  priceCents: number;
  activeSection?: "roteiro" | "hospedagem" | "transporte" | "tarifas" | "inclusoes" | "reserva" | "all";
  formValues?: any;
  onTitleChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  register?: any;
  setValue?: any;
  categoriesList?: Array<{ id: string; name: string }>;
  onOpenQuickCategory?: () => void;
  onPriceChange?: (cents: number) => void;
  onComparePriceChange?: (cents: number) => void;
  storeName?: string;
  storePhone?: string;
}

const CANONICAL_INCLUSIONS_CLEAN = [
  "Passagens aéreas ida e volta",
  "Hospedagem no hotel ou resort selecionado",
  "Regime All Inclusive (alimentação e bebidas inclusas)",
  "Pensão Completa (café da manhã, almoço e jantar)",
  "Café da manhã incluso diariamente",
  "Transfer aeroporto para hotel e retorno (in/out)",
  "Seguro viagem internacional com cobertura médica",
  "City tour panorâmico pelos principais pontos turísticos",
  "Guia de turismo credenciado CADASTUR acompanhante",
  "Ingressos e taxas das atrações programadas",
  "Bagagem despachada de 23kg inclusa",
  "Kit de viagem personalizado da agência",
];

const CANONICAL_EXCLUSIONS_CLEAN = [
  "Despesas pessoais e consumo de frigobar",
  "Refeições e bebidas não mencionadas no roteiro",
  "Bebidas alcoólicas fora do regime contratado",
  "Passeios e atividades opcionais no destino",
  "Taxas turísticas municipais ou governamentais locais",
  "Gorjetas para carregadores, motoristas e guias",
  "Check-in antecipado ou late check-out no hotel",
  "Emissão de passaportes e taxas consulares de vistos",
];

const CANONICAL_BOARDING_DOCS_CLEAN = [
  "Passaporte brasileiro válido por no mínimo 6 meses",
  "RG original em perfeito estado emitido há menos de 10 anos (Mercosul)",
  "Visto consular ou autorização eletrônica de viagem",
  "Certificado Internacional de Vacinação (Febre Amarela)",
  "Seguro viagem com cobertura mínima para despesas médicas hospitalares",
  "Autorização judicial com firma reconhecida para menores de idade desacompanhados",
];

export function TravelPackageForm({
  value,
  onChange,
  priceCents,
  activeSection = "all",
  formValues,
  onTitleChange,
  categoriesList = [],
  onOpenQuickCategory,
  onPriceChange,
  onComparePriceChange,
  setValue,
  storeName = "Agência Parceira",
  storePhone = "",
}: TravelPackageFormProps) {
  const queryClient = useQueryClient();

  // Estados locais para inputs rápidos
  const [newInclusionText, setNewInclusionText] = useState("");
  const [newExclusionText, setNewExclusionText] = useState("");
  const [newDocText, setNewDocText] = useState("");
  const [newBadgeText, setNewBadgeText] = useState("");
  const [newBioBulletText, setNewBioBulletText] = useState("");
  const [gatewayInput, setGatewayInput] = useState("");

  // Modal / Formulário Rápido de Destino
  const [showNewDestModal, setShowNewDestModal] = useState(false);
  const [quickDestName, setQuickDestName] = useState("");
  const [quickDestRegion, setQuickDestRegion] = useState("");
  const [isSavingDest, setIsSavingDest] = useState(false);

  // Modal / Formulário Rápido de Hotel
  const [showNewHotelModal, setShowNewHotelModal] = useState(false);
  const [quickHotelName, setQuickHotelName] = useState("");
  const [quickHotelCity, setQuickHotelCity] = useState("");
  const [quickHotelRegime, setQuickHotelRegime] = useState("All Inclusive");
  const [isSavingHotel, setIsSavingHotel] = useState(false);

  // Queries para carregar Destinos e Banco de Hotéis
  const { data: destinationsList = [], isLoading: isLoadingDestinations } = useQuery({
    queryKey: ["travel_destinations_options"],
    queryFn: () => listDestinations().catch(() => []),
  });

  const { data: hotelsBankList = [], isLoading: isLoadingHotels } = useQuery({
    queryKey: ["travel_hotels_options"],
    queryFn: () => listHotelsBank().catch(() => []),
  });

  const { data: agencyGroupTours = [] } = useQuery({
    queryKey: ["travel_agency_group_tours_options"],
    queryFn: () => listAgencyGroupTours().catch(() => []),
  });

  const destination = value.destination || { name: "", region: "", country: "Brasil" };
  const resort = value.resort || {
    name: "",
    meal_plan: "All Inclusive",
    duration_text: "",
    guests_text: "",
    badges: [],
    bio_bullets: [],
  };
  const inclusions = value.inclusions || [];
  const exclusions = value.exclusions || [];
  const itinerary = value.itinerary_days || [];
  const flightDetails = value.flight_details || {
    origin_airport: "",
    destination_iata: "",
    flight_type: "Direto",
    baggage_included: true,
    transfer_included: true,
    flight_duration: "",
    airline_partner: "",
  };
  const recommendations = value.recommendations || [];
  const departureOptions: DepartureOption[] = value.departure_options || [];
  const roomRates: TravelRoomRates = value.room_rates || {};
  const boardingDocs: string[] = value.boarding_requirements || [];

  // Condições Comerciais & Parcelamento (Bilateral — SSOT 1x..36x contínuo)
  const paymentConditions = value.payment_conditions || {};
  const maxInstallments = clampInstallments(paymentConditions.installments_max ?? 12, 12);
  const feeFreeInstallments = Math.max(
    1,
    Math.min(maxInstallments, paymentConditions.installments_fee_free ?? maxInstallments)
  );
  const pixDiscountPercent = paymentConditions.pix_discount_percent ?? 0;
  const depositPercent = paymentConditions.deposit_percent ?? 0;
  const useDepositRule = Boolean(paymentConditions.use_store_deposit_rule || depositPercent > 0);
  const fullPaymentBeforeDeparture = Boolean(paymentConditions.full_payment_before_departure);
  const depositBalancePlan = calcDepositAndBalancePlan({
    totalCents: priceCents,
    depositPercent: useDepositRule ? (depositPercent || 10) : 0,
    applyDepositRule: useDepositRule,
    fullPaymentBeforeDeparture,
    balanceDeadlineDays: paymentConditions.balance_deadline_days ?? 0,
  });
  const acceptsBoleto = paymentConditions.accepts_boleto ?? true;
  const boletoInstallments = clampInstallments(paymentConditions.boleto_installments ?? 12, 12);
  const hasBoletoDownpayment = Boolean(paymentConditions.has_boleto_downpayment);
  const boletoDownpaymentType = paymentConditions.boleto_downpayment_type || "percentage";
  const boletoDownpaymentPct = paymentConditions.boleto_downpayment_pct ?? 20;
  const boletoDownpaymentFixedCents = paymentConditions.boleto_downpayment_fixed_cents ?? 0;
  const firstBoletoDue = paymentConditions.first_boleto_due || "Primeiro boleto para 30 dias";
  const firstBoletoCondition = paymentConditions.first_boleto_condition || "Sem juros operadora";
  const customTermsText = paymentConditions.custom_terms_text || "";

  const installmentCents = maxInstallments > 0 && priceCents > 0 ? Math.round(priceCents / maxInstallments) : 0;
  const pixCents =
    pixDiscountPercent > 0 && priceCents > 0 ? Math.round(priceCents * (1 - pixDiscountPercent / 100)) : priceCents;

  const updatePaymentConditions = (field: keyof PaymentConditions, val: any) => {
    onChange({
      ...value,
      payment_conditions: {
        ...value.payment_conditions,
        [field]: val,
      },
    });
  };

  const updateDestination = (field: string, val: any) => {
    onChange({
      ...value,
      destination: { ...destination, [field]: val },
    });
  };

  const updateResort = (field: string, val: any) => {
    onChange({
      ...value,
      resort: { ...resort, [field]: val },
    });
  };

  const updateFlightDetails = (field: string, val: any) => {
    onChange({
      ...value,
      flight_details: { ...flightDetails, [field]: val },
    });
  };

  const updateRoomRate = (field: keyof TravelRoomRates, cents: number) => {
    onChange({
      ...value,
      room_rates: {
        ...roomRates,
        [field]: cents,
      },
    });
  };

  // Story Highlights
  const highlights: StoryHighlight[] = (value.story_highlights || resort.highlights || []).map((h: any) => ({
    id: h.id,
    title: h.title || h.label || "Destaque",
    image: h.image || h.imageUrl || "",
  }));

  const handleHighlightsChange = (newHls: StoryHighlight[]) => {
    onChange({
      ...value,
      story_highlights: newHls.map((h) => ({
        id: h.id,
        label: h.title,
        title: h.title,
        imageUrl: h.image,
        image: h.image,
      })) as any,
    });
  };

  const handleSelectHotelFromCombobox = (hotelId: string, hotelItem?: HotelComboboxItem) => {
    if (!hotelId) {
      onChange({
        ...value,
        resort: {
          ...resort,
          name: "",
        },
      });
      return;
    }

    if (!hotelItem) {
      const foundInStore = hotelsBankList.find((h: HotelBankDTO) => h.id === hotelId);
      if (foundInStore) {
        handleSelectHotelFromBank(hotelId);
      }
      return;
    }

    const defaultMealPlan = hotelItem.regime_options?.[0] || resort.meal_plan || "All Inclusive";
    const hotelCity = hotelItem.city || destination.name;
    const hotelRegion = hotelItem.state ? `${hotelItem.state}, ${hotelItem.country || "Brasil"}` : destination.region;

    // Inclusão inteligente de hospedagem no pacote se ainda não houver
    const currentInclusions = [...(value.inclusions || [])];
    const accommodationInclusion = `Hospedagem em ${hotelItem.name} (${defaultMealPlan})`;
    if (
      !currentInclusions.some(
        (inc) =>
          inc.toLowerCase().includes("hospedagem") ||
          inc.toLowerCase().includes(hotelItem.name.toLowerCase()),
      )
    ) {
      currentInclusions.unshift(accommodationInclusion);
    }

    onChange({
      ...value,
      resort: {
        ...resort,
        hotel_id: (hotelItem as any).id || (resort as any).hotel_id,
        name: hotelItem.name,
        meal_plan: defaultMealPlan,
        cover_image_url: hotelItem.cover_photo_url || resort.cover_image_url,
        badges: hotelItem.badges && hotelItem.badges.length > 0 ? hotelItem.badges : resort.badges,
        bio_bullets:
          hotelItem.bio_bullets && hotelItem.bio_bullets.length > 0
            ? hotelItem.bio_bullets
            : resort.bio_bullets,
        photos:
          hotelItem.photos && hotelItem.photos.length > 0
            ? hotelItem.photos
            : resort.photos,
      } as any,
      destination: {
        ...destination,
        name: hotelCity,
        region: hotelRegion,
        country: hotelItem.country || destination.country || "Brasil",
      },
      inclusions: currentInclusions,
    });
    toast.success(`Hotel "${hotelItem.name}" vinculado com autopreenchimento!`);
  };

  const handleSelectHotelFromBank = (hotelId: string) => {
    if (!hotelId) return;
    const hotel = hotelsBankList.find((h: HotelBankDTO) => h.id === hotelId);
    if (!hotel) return;

    onChange({
      ...value,
      resort: {
        ...resort,
        hotel_id: hotel.id,
        name: hotel.name,
        meal_plan: hotel.regime_options?.[0] || resort.meal_plan || "",
        cover_image_url: hotel.cover_photo_url || resort.cover_image_url,
        badges: hotel.badges && hotel.badges.length > 0 ? hotel.badges : resort.badges,
        bio_bullets: hotel.bio_bullets && hotel.bio_bullets.length > 0 ? hotel.bio_bullets : resort.bio_bullets,
        photos: hotel.photos && hotel.photos.length > 0 ? hotel.photos : resort.photos,
      } as any,
      destination: {
        ...destination,
        name: hotel.city || destination.name,
        region: hotel.state ? `${hotel.state}, Brasil` : destination.region,
      },
    });
    toast.success(`Hotel "${hotel.name}" vinculado com sucesso!`);
  };

  const handleSelectDestinationFromBank = (destId: string) => {
    if (!destId) return;
    const dest = destinationsList.find((d: DestinationDTO) => d.id === destId);
    if (!dest) return;

    const lat = Number((dest as any).latitude ?? (dest as any).lat ?? 0);
    const lng = Number((dest as any).longitude ?? (dest as any).lng ?? 0);

    onChange({
      ...value,
      destination: {
        ...destination,
        destination_id: dest.id,
        name: dest.name,
        region: dest.state
          ? `${dest.state}, ${dest.country}`
          : dest.region
            ? `${dest.region}, ${dest.country}`
            : dest.country,
        country: dest.country,
        iata_gateway: dest.iata_gateway || destination.iata_gateway,
        gallery_urls: dest.gallery_urls && dest.gallery_urls.length > 0 ? dest.gallery_urls : destination.gallery_urls,
        description: dest.description || destination.description,
        ...(Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0
          ? { map_coordinates: { latitude: lat, longitude: lng } }
          : {}),
      } as any,
    });
    toast.success(`Destino "${dest.name}" vinculado ao pacote!`);
  };

  const handleQuickAddDest = async () => {
    if (!quickDestName.trim()) {
      toast.error("Informe o nome da cidade ou destino.");
      return;
    }
    setIsSavingDest(true);
    try {
      const created = await createDestination({
        data: {
          name: quickDestName.trim(),
          region: quickDestRegion.trim() || undefined,
          country: "Brasil",
        },
      });

      queryClient.invalidateQueries({ queryKey: ["travel_destinations_options"] });
      onChange({
        ...value,
        destination: {
          ...destination,
          destination_id: created.id,
          name: created.name,
          ...(created.region ? { region: created.region } : {}),
        } as any,
      });
      setShowNewDestModal(false);
      setQuickDestName("");
      setQuickDestRegion("");
      toast.success(`Destino "${created.name}" cadastrado no catálogo oficial!`);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar destino.");
    } finally {
      setIsSavingDest(false);
    }
  };

  const handleQuickAddHotel = async () => {
    if (!quickHotelName.trim() || !quickHotelCity.trim()) {
      toast.error("Informe o nome do hotel e a cidade.");
      return;
    }
    setIsSavingHotel(true);
    try {
      const created = await createHotel({
        data: {
          name: quickHotelName.trim(),
          city: quickHotelCity.trim(),
          country: "Brasil",
          regime_options: [quickHotelRegime],
        },
      });

      queryClient.invalidateQueries({ queryKey: ["travel_hotels_options"] });
      onChange({
        ...value,
        resort: {
          ...resort,
          hotel_id: created.id,
          name: created.name,
          meal_plan: quickHotelRegime,
        } as any,
        destination: {
          ...destination,
          name: created.city || destination.name,
        },
      });
      setShowNewHotelModal(false);
      setQuickHotelName("");
      setQuickHotelCity("");
      toast.success(`Hotel "${created.name}" cadastrado e vinculado!`);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar hotel no catálogo.");
    } finally {
      setIsSavingHotel(false);
    }
  };

  // Inclusões
  const toggleInclusion = (label: string) => {
    const next = inclusions.includes(label) ? inclusions.filter((i) => i !== label) : [...inclusions, label];
    onChange({ ...value, inclusions: next });
  };

  const addCustomInclusion = () => {
    if (!newInclusionText.trim()) return;
    if (!inclusions.includes(newInclusionText.trim())) {
      onChange({ ...value, inclusions: [...inclusions, newInclusionText.trim()] });
    }
    setNewInclusionText("");
  };

  // Exclusões
  const toggleExclusion = (label: string) => {
    const next = exclusions.includes(label) ? exclusions.filter((i) => i !== label) : [...exclusions, label];
    onChange({ ...value, exclusions: next });
  };

  const addCustomExclusion = () => {
    if (!newExclusionText.trim()) return;
    if (!exclusions.includes(newExclusionText.trim())) {
      onChange({ ...value, exclusions: [...exclusions, newExclusionText.trim()] });
    }
    setNewExclusionText("");
  };

  // Documentação e Requisitos de Embarque
  const toggleBoardingDoc = (label: string) => {
    const next = boardingDocs.includes(label) ? boardingDocs.filter((i) => i !== label) : [...boardingDocs, label];
    onChange({ ...value, boarding_requirements: next });
  };

  const addCustomDoc = () => {
    if (!newDocText.trim()) return;
    if (!boardingDocs.includes(newDocText.trim())) {
      onChange({ ...value, boarding_requirements: [...boardingDocs, newDocText.trim()] });
    }
    setNewDocText("");
  };

  // Badges
  const addBadge = () => {
    if (!newBadgeText.trim()) return;
    const current = resort.badges || [];
    if (!current.includes(newBadgeText.trim())) {
      updateResort("badges", [...current, newBadgeText.trim()]);
    }
    setNewBadgeText("");
  };

  const removeBadge = (idx: number) => {
    const current = resort.badges || [];
    updateResort(
      "badges",
      current.filter((_, i) => i !== idx)
    );
  };

  // Diferenciais do Pacote (Bio Bullets)
  const addBioBullet = () => {
    if (!newBioBulletText.trim()) return;
    const current = resort.bio_bullets || [];
    if (!current.includes(newBioBulletText.trim())) {
      updateResort("bio_bullets", [...current, newBioBulletText.trim()]);
    }
    setNewBioBulletText("");
  };

  const removeBioBullet = (idx: number) => {
    const current = resort.bio_bullets || [];
    updateResort(
      "bio_bullets",
      current.filter((_, i) => i !== idx)
    );
  };

  const moveBioBullet = (idx: number, direction: "up" | "down") => {
    const current = resort.bio_bullets || [];
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= current.length) return;
    const next = [...current];
    const temp = next[idx];
    next[idx] = next[targetIdx];
    next[targetIdx] = temp;
    updateResort("bio_bullets", next);
  };

  // Roteiro Dia a Dia
  const addItineraryDay = () => {
    const newDayNumber = itinerary.length + 1;
    const newDay: TravelItineraryDay = {
      id: `day_${Date.now()}`,
      day: newDayNumber,
      title: `Dia ${newDayNumber} — Chegada e Boas-Vindas`,
      description: "Chegada ao destino, recepção no aeroporto, transfer para o resort e dia livre para relaxar.",
    };
    onChange({ ...value, itinerary_days: [...itinerary, newDay] });
  };

  const updateItineraryDay = (index: number, field: string, val: any) => {
    const next = [...itinerary];
    next[index] = { ...next[index], [field]: val };
    onChange({ ...value, itinerary_days: next });
  };

  const addItineraryDayPhoto = (index: number, url: string) => {
    if (!url.trim()) return;
    const next = [...itinerary];
    const current = next[index];
    if (!current) return;
    const existing = Array.isArray(current.images)
      ? current.images.filter(Boolean)
      : current.imageUrl
        ? [current.imageUrl]
        : [];
    const nextImages = Array.from(new Set([...existing, url.trim()]));
    next[index] = {
      ...current,
      imageUrl: nextImages[0] || "",
      images: nextImages,
    };
    onChange({ ...value, itinerary_days: next });
  };

  const removeItineraryDayPhoto = (index: number, imgIdx: number) => {
    const next = [...itinerary];
    const current = next[index];
    if (!current) return;
    const existing = Array.isArray(current.images)
      ? current.images.filter(Boolean)
      : current.imageUrl
        ? [current.imageUrl]
        : [];
    const nextImages = existing.filter((_, i) => i !== imgIdx);
    next[index] = {
      ...current,
      imageUrl: nextImages[0] || "",
      images: nextImages,
    };
    onChange({ ...value, itinerary_days: next });
  };

  const removeItineraryDay = (index: number) => {
    const next = itinerary.filter((_, i) => i !== index);
    const reindexed = next.map((item, i) => ({ ...item, day: i + 1 }));
    onChange({ ...value, itinerary_days: reindexed });
  };

  const moveDay = (index: number, direction: "up" | "down") => {
    const targetIdx = direction === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= itinerary.length) return;
    const next = [...itinerary];
    const temp = next[index];
    next[index] = next[targetIdx];
    next[targetIdx] = temp;
    const reindexed = next.map((item, i) => ({ ...item, day: i + 1 }));
    onChange({ ...value, itinerary_days: reindexed });
  };

  // Curadoria de Recomendações Locais
  const addRecommendation = () => {
    const newRec: TravelNearbyRecommendation = {
      id: `rec_${Date.now()}`,
      title: "",
      category: "",
      distance: "",
      rating: 0,
    };
    onChange({
      ...value,
      recommendations: [...recommendations, newRec],
    });
  };

  const updateRecommendation = (index: number, field: string, val: any) => {
    const next = [...recommendations];
    next[index] = { ...next[index], [field]: val };
    onChange({ ...value, recommendations: next });
  };

  const removeRecommendation = (index: number) => {
    const next = recommendations.filter((_, i) => i !== index);
    onChange({ ...value, recommendations: next });
  };

  // Saídas Confirmadas (Departure Options)
  const handleAddDeparture = () => {
    const newOpt: DepartureOption = {
      id: `dep_${Date.now()}`,
      label: `Saída ${departureOptions.length + 1}`,
      departure_date: "",
      return_date: "",
      status: "confirmed",
      available_seats: 20,
    };
    onChange({
      ...value,
      departure_options: [...departureOptions, newOpt],
    });
  };

  const handleUpdateDeparture = (id: string, patch: Partial<DepartureOption>) => {
    onChange({
      ...value,
      departure_options: departureOptions.map((opt) => (opt.id === id ? { ...opt, ...patch } : opt)),
    });
  };

  const handleRemoveDeparture = (id: string) => {
    onChange({
      ...value,
      departure_options: departureOptions.filter((opt) => opt.id !== id),
    });
  };

  // Gateways Rodoviários
  const handleAddGateway = () => {
    if (!gatewayInput.trim()) return;
    const current = (flightDetails as any).boarding_gateways || [];
    if (!current.includes(gatewayInput.trim())) {
      updateFlightDetails("boarding_gateways", [...current, gatewayInput.trim()]);
    }
    setGatewayInput("");
  };

  const handleRemoveGateway = (gw: string) => {
    const current = (flightDetails as any).boarding_gateways || [];
    updateFlightDetails(
      "boarding_gateways",
      current.filter((g: string) => g !== gw)
    );
  };

  // Flags de Visibilidade por Seção
  const showRoteiro = activeSection === "roteiro" || activeSection === "all";
  const showHospedagem = activeSection === "hospedagem" || activeSection === "all";
  const showTransporte = activeSection === "transporte" || activeSection === "all";
  const showTarifas = activeSection === "tarifas" || activeSection === "all";
  const showInclusoes = activeSection === "inclusoes" || activeSection === "all";
  const showReserva = activeSection === "reserva" || activeSection === "all";

  // Modal de Transporte Ativo
  const currentTransportType = value.transport_type || "aereo";
  const [lastExtractedOcrAd, setLastExtractedOcrAd] = useState<ExtractedTravelAdDTO | null>(null);
  const [isAutoPublishingOcr, setIsAutoPublishingOcr] = useState(false);

  const handleOcrPackageExtracted = (extracted: ExtractedTravelAdDTO) => {
    setLastExtractedOcrAd(extracted);

    if (extracted.title && setValue) {
      setValue("title", extracted.title, { shouldDirty: true });
    }

    if (extracted.price_cents && extracted.price_cents > 0 && onPriceChange) {
      onPriceChange(extracted.price_cents);
    }

    const matchedBankHotel = hotelsBankList.find(
      (h: HotelBankDTO) =>
        (extracted.matched_hotel_id && h.id === extracted.matched_hotel_id) ||
        (extracted.hotel_name && h.name.toLowerCase().includes(extracted.hotel_name.toLowerCase())),
    );

    const nextDepartureOptions = [...departureOptions];
    if (extracted.departure_date) {
      nextDepartureOptions.unshift({
        id: `dep_ocr_${Date.now()}`,
        label: extracted.dates_text || "Saída Extraída via OCR",
        departure_date: extracted.departure_date,
        return_date: extracted.return_date || "",
        status: "confirmed",
        available_seats: 20,
      });
    }

    const mappedTransport =
      extracted.transport_type === "bus"
        ? "terrestre"
        : extracted.transport_type === "cruise"
          ? "cruzeiro"
          : extracted.transport_type === "combo"
            ? "misto"
            : extracted.transport_type === "car"
              ? "car"
              : "aereo";

    const extractedHotels =
      Array.isArray(extracted.hotels) && extracted.hotels.length > 0
        ? extracted.hotels.map((h, idx) => ({
            id: `ocr-hotel-${Date.now()}-${idx}`,
            hotel_name: h.hotel_name,
            destination: h.city || extracted.destination_city || "",
            checkin_date: h.checkin_date || undefined,
            checkout_date: h.checkout_date || undefined,
            nights_count: h.nights_count || undefined,
            room_type: h.room_type || undefined,
            board_basis: h.board_basis || extracted.meal_plan || "Café da Manhã",
            media: [],
            images: [],
          }))
        : value.hotels;

    const extractedTransfers =
      Array.isArray(extracted.transfers) && extracted.transfers.length > 0
        ? extracted.transfers.map((t, idx) => ({
            id: `ocr-transfer-${Date.now()}-${idx}`,
            name: t.name,
            kind: t.kind || "Transfer",
            date: t.date || undefined,
            vehicle: t.vehicle || undefined,
          }))
        : value.transfers;

    const extractedItinerary =
      Array.isArray(extracted.itinerary_days) && extracted.itinerary_days.length > 0
        ? extracted.itinerary_days.map((d) => ({
            id: `ocr-day-${Date.now()}-${d.day_number}`,
            day: d.day_number,
            day_number: d.day_number,
            date: d.date || undefined,
            city: d.city || undefined,
            title: d.title,
            description: d.description || "",
            hotel_name: d.hotel_name || undefined,
            included_meals: Array.isArray(d.included_meals) ? d.included_meals : [],
          }))
        : value.itinerary_days;

    onChange({
      ...value,
      transport_type: mappedTransport,
      destination: {
        ...destination,
        name: extracted.destination_city || destination.name,
        region: extracted.destination_state || destination.region,
        country: extracted.destination_country || destination.country || "Brasil",
        iata_gateway: extracted.arrival_iata || destination.iata_gateway,
      },
      resort: {
        ...resort,
        name: matchedBankHotel?.name || extracted.hotel_name || extracted.hotels?.[0]?.hotel_name || resort.name,
        duration_text: extracted.duration_text || resort.duration_text,
        meal_plan:
          extracted.meal_plan ||
          matchedBankHotel?.regime_options?.[0] ||
          resort.meal_plan ||
          "Café da Manhã",
        cover_image_url:
          matchedBankHotel?.cover_photo_url ||
          extracted.suggested_background_url ||
          resort.cover_image_url,
        photos:
          matchedBankHotel?.photos && matchedBankHotel.photos.length > 0
            ? matchedBankHotel.photos
            : resort.photos,
        badges:
          matchedBankHotel?.badges && matchedBankHotel.badges.length > 0
            ? matchedBankHotel.badges
            : resort.badges,
        bio_bullets:
          extracted.highlights && extracted.highlights.length > 0
            ? extracted.highlights
            : matchedBankHotel?.bio_bullets || resort.bio_bullets,
      },
      flight_details: {
        ...flightDetails,
        departure_airport: extracted.departure_city || flightDetails.departure_airport,
        departure_iata: extracted.departure_iata || flightDetails.departure_iata,
        arrival_iata: extracted.arrival_iata || flightDetails.arrival_iata,
      },
      hotels: extractedHotels,
      transfers: extractedTransfers,
      itinerary_days: extractedItinerary,
      inclusions:
        extracted.inclusions && extracted.inclusions.length > 0
          ? Array.from(new Set([...(value.inclusions || []), ...extracted.inclusions]))
          : value.inclusions,
      payment_conditions: {
        ...value.payment_conditions,
        ...(extracted.max_installments ? { installments_max: extracted.max_installments } : {}),
      },
      departure_options: nextDepartureOptions,
    });
  };

  const handleAutoPublishOcrToCatalogAndRadar = async () => {
    if (!lastExtractedOcrAd) return;
    setIsAutoPublishingOcr(true);
    try {
      const res = await publishExtractedTravelPackageToCatalogAndMatchRadar({
        data: lastExtractedOcrAd,
      });
      toast.success(
        `Publicado no catálogo! ${res.radarMatchesFound} match(es) no Radar e ${res.matchedCrmLeadsCount} lead(s) compatíveis.`,
      );
      queryClient.invalidateQueries({ queryKey: ["opportunity-matches"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-crm-leads"] });
    } catch (err: any) {
      toast.error(err?.message || "Falha ao autopublicar pacote no catálogo.");
    } finally {
      setIsAutoPublishingOcr(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* ─────────────────────────────────────────────────────────────
          0. IMPORTADOR OCR DE PRINT / FOLDER + AUTOPUBLICAÇÃO NO RADAR
      ───────────────────────────────────────────────────────────── */}
      {showRoteiro && (
        <div className="space-y-3">
          <TravelAiImporterBanner onExtracted={handleOcrPackageExtracted} />
          {lastExtractedOcrAd && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              <div className="text-xs text-foreground">
                <span className="font-bold">Pacote pronto para Catálogo & Radar:</span>{" "}
                {lastExtractedOcrAd.title} ({lastExtractedOcrAd.destination_city})
                {lastExtractedOcrAd.hotel_name ? ` · Hotel: ${lastExtractedOcrAd.hotel_name}` : ""}
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleAutoPublishOcrToCatalogAndRadar}
                disabled={isAutoPublishingOcr}
                className="h-11 min-h-11 px-4 text-xs font-bold gap-2 shrink-0 focus-visible:ring-2"
              >
                {isAutoPublishingOcr ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-3.5" />
                )}
                <span>Autopublicar & Cruzar Oportunidades</span>
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          1. ABA ROTEIRO & DESTINO
      ───────────────────────────────────────────────────────────── */}
      {showRoteiro && (
        <div className="space-y-6">
          {/* Identificação e Visibilidade do Pacote */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Tag className="size-4 text-primary" />
                <span>Identificação & Visibilidade do Pacote</span>
              </div>
              <Badge variant="outline" className="text-2xs font-mono text-primary bg-primary/10 border-primary/20">
                Padrão Editorial
              </Badge>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-foreground">Nome do Pacote / Roteiro</Label>
              <Input
                value={formValues?.title ?? ""}
                onChange={onTitleChange}
                placeholder="Ex: Punta Cana All Inclusive — Resort Frente Mar com Aéreo"
                className="h-11 rounded-lg text-sm bg-background font-medium focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {setValue && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-foreground">Categoria do Catálogo</Label>
                    {onOpenQuickCategory && (
                      <button
                        type="button"
                        onClick={onOpenQuickCategory}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1"
                      >
                        Nova categoria
                      </button>
                    )}
                  </div>
                  <Select
                    value={formValues?.category_id || "none"}
                    onValueChange={(v) => setValue("category_id", v === "none" ? "" : v)}
                  >
                    <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                      <SelectValue placeholder="Selecione a categoria..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem categoria</SelectItem>
                      {categoriesList.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-medium text-foreground">Resumo Comercial (Vitrine)</Label>
                  <Input
                    value={formValues?.short_description ?? ""}
                    onChange={(e) => setValue("short_description", e.target.value)}
                    placeholder="Ex: 5 noites All Inclusive com aéreo e transfer"
                    className="h-11 rounded-lg text-xs bg-background"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-foreground font-medium">Modo de Exibição na Vitrine</Label>
                <Select
                  value={value.visibility_mode || "public"}
                  onValueChange={(v: "public" | "unlisted" | "private") => onChange({ ...value, visibility_mode: v })}
                >
                  <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="public">Público na Vitrine & Catálogo</SelectItem>
                    <SelectItem value="unlisted">Não Listado (Apenas Link Direto)</SelectItem>
                    <SelectItem value="private">Rascunho Interno Privado</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs text-foreground font-medium">Tipo de Oferta Comercial</Label>
                <Select
                  value={value.is_custom_quote ? "custom_quote" : "standard_package"}
                  onValueChange={(v) => onChange({ ...value, is_custom_quote: v === "custom_quote" })}
                >
                  <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="standard_package">Pacote de Vitrine (CTA: Garantir Reserva)</SelectItem>
                    <SelectItem value="custom_quote">Orçamento Sob Medida (CTA: Aceitar Orçamento)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Composição de Passageiros Base */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/40">
              <div className="space-y-1">
                <Label className="text-xs text-foreground font-medium">Qtd. Adultos Base</Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={value.adults_count ?? 2}
                  onChange={(e) =>
                    onChange({ ...value, adults_count: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="h-11 rounded-lg text-xs bg-background font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-foreground font-medium">Qtd. Crianças Base</Label>
                <Input
                  type="number"
                  min={0}
                  max={10}
                  value={value.children_count ?? 0}
                  onChange={(e) =>
                    onChange({ ...value, children_count: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="h-11 rounded-lg text-xs bg-background font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-foreground font-medium">Idade Máx. Criança (Anos)</Label>
                <Input
                  type="number"
                  min={1}
                  max={17}
                  value={value.children_max_age ?? 11}
                  onChange={(e) =>
                    onChange({ ...value, children_max_age: Math.max(1, Number(e.target.value) || 11) })
                  }
                  className="h-11 rounded-lg text-xs bg-background font-mono"
                />
              </div>
            </div>
          </div>

          {/* Destino Turístico & Banco Canônico */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <MapPin className="size-4 text-primary" />
                <span>Destino Turístico da Viagem</span>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowNewDestModal(!showNewDestModal)}
                className="rounded-lg text-xs font-semibold gap-1 min-h-11 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-3.5" />
                <span>+ Novo Destino</span>
              </Button>
            </div>

            {/* Seletor de Destino Pré-cadastrado */}
            {destinationsList.length > 0 && (
              <div className="p-3 rounded-lg bg-muted/20 border border-border/50 space-y-2">
                <Label className="text-2xs font-semibold text-muted-foreground flex items-center gap-1">
                  <Sliders className="size-3 text-primary" />
                  <span>Vincular do Catálogo de Destinos</span>
                </Label>
                <Select onValueChange={handleSelectDestinationFromBank}>
                  <SelectTrigger disabled={isLoadingDestinations} className="h-11 rounded-lg text-xs bg-background">
                    <SelectValue placeholder="Escolher um destino cadastrado..." />
                  </SelectTrigger>
                  <SelectContent>
                    {destinationsList.map((d: DestinationDTO) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name} ({d.region || d.country})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Modal Inline de Cadastro Rápido de Destino */}
            {showNewDestModal && (
              <div className="p-4 rounded-lg bg-muted/40 border border-primary/30 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-foreground">Cadastrar Novo Destino</h4>
                  <button
                    type="button"
                    onClick={() => setShowNewDestModal(false)}
                    className="size-11 min-h-11 min-w-11 flex items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-2xs font-semibold text-muted-foreground">Cidade / Destino</Label>
                    <Input
                      value={quickDestName}
                      onChange={(e) => setQuickDestName(e.target.value)}
                      placeholder="Ex: Ilhéus, Maceió, Natal, Orlando"
                      className="h-10 rounded-lg text-xs bg-background"
                      disabled={isSavingDest}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs font-semibold text-muted-foreground">Estado / Região</Label>
                    <Input
                      value={quickDestRegion}
                      onChange={(e) => setQuickDestRegion(e.target.value)}
                      placeholder="Ex: Bahia, Flórida, Alagoas"
                      className="h-10 rounded-lg text-xs bg-background"
                      disabled={isSavingDest}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowNewDestModal(false)}
                    disabled={isSavingDest}
                    className="rounded-lg text-xs min-h-11"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleQuickAddDest}
                    disabled={isSavingDest || !quickDestName.trim()}
                    className="rounded-lg text-xs font-semibold bg-primary text-primary-foreground gap-2 min-h-11"
                  >
                    {isSavingDest ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                        <span>Salvando...</span>
                      </>
                    ) : (
                      <span>Salvar Destino</span>
                    )}
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Cidade / Destino</Label>
                <Input
                  value={destination.name}
                  onChange={(e) => updateDestination("name", e.target.value)}
                  placeholder="Ex: Porto Seguro, Gramado, Punta Cana"
                  className="h-11 rounded-lg text-xs bg-background font-medium"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Estado / Região</Label>
                <Input
                  value={destination.region || ""}
                  onChange={(e) => updateDestination("region", e.target.value)}
                  placeholder="Ex: Bahia, Serra Gaúcha, Caribe"
                  className="h-11 rounded-lg text-xs bg-background font-medium"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">País</Label>
                <Input
                  value={destination.country || "Brasil"}
                  onChange={(e) => updateDestination("country", e.target.value)}
                  placeholder="Brasil"
                  className="h-11 rounded-lg text-xs bg-background font-medium"
                />
              </div>
              <div className="space-y-1">
                <AirportCombobox
                  label="Aeroporto de Chegada / IATA Gateway"
                  value={destination.iata_gateway || ""}
                  onChange={(val) => updateDestination("iata_gateway", val)}
                  placeholder="Buscar aeroporto de chegada..."
                />
              </div>
            </div>

            {/* Widget de Clima Real em Tempo Real */}
            {destination.name && (
              <div className="pt-2">
                <WeatherWidget city={destination.name} className="border-border/60" />
              </div>
            )}
          </div>

          {/* Destaques Visuais */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Star className="size-4 text-primary" />
                <span>Destaques Visuais</span>
              </div>
            </div>
            <StoryHighlightUploader
              highlights={highlights}
              onChange={handleHighlightsChange}
              onUpload={(file) => uploadClassifiedMedia(file, "travel-highlights")}
              maxHighlights={8}
            />
          </div>

          {/* Diferenciais do Pacote */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <CheckCircle2 className="size-4 text-primary" />
                <span>Diferenciais do Pacote</span>
              </div>
            </div>

            <div className="flex gap-2">
              <Input
                value={newBioBulletText}
                onChange={(e) => setNewBioBulletText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addBioBullet();
                  }
                }}
                placeholder="Ex: Resort pé na areia com complexo aquático aquecido"
                className="h-11 rounded-lg text-xs bg-background flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addBioBullet}
                disabled={!newBioBulletText.trim()}
                className="h-11 px-4 rounded-lg text-xs font-semibold border-primary/30 text-primary hover:bg-primary/5 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4 mr-1" />
                Adicionar
              </Button>
            </div>

            {resort.bio_bullets && resort.bio_bullets.length > 0 && (
              <div className="space-y-2 pt-1">
                {resort.bio_bullets.map((bullet, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 p-3 rounded-lg bg-muted/20 border border-border/50 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-xs font-mono text-muted-foreground w-4 text-center shrink-0">
                        {idx + 1}.
                      </span>
                      <span className="text-foreground font-medium truncate">{bullet}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {resort.bio_bullets!.length > 1 && (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={idx === 0}
                            onClick={() => moveBioBullet(idx, "up")}
                            className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                            title="Mover para cima"
                          >
                            <ChevronUp className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={idx === resort.bio_bullets!.length - 1}
                            onClick={() => moveBioBullet(idx, "down")}
                            className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                            title="Mover para baixo"
                          >
                            <ChevronDown className="size-3.5" />
                          </Button>
                        </>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removeBioBullet(idx)}
                        className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Roteiro Dia a Dia (Itinerário Enriquecido) */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Calendar className="size-4 text-primary" />
                <span>Roteiro Dia a Dia (Itinerário)</span>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addItineraryDay}
                className="rounded-lg text-xs font-semibold gap-1 min-h-11 cursor-pointer border-primary/30 text-primary hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-3.5" />
                <span>+ Adicionar Dia</span>
              </Button>
            </div>

            {itinerary.length === 0 ? (
              <div className="text-center py-8 border border-dashed border-border/60 rounded-lg bg-muted/10 space-y-2">
                <Calendar className="size-8 text-muted-foreground/50 mx-auto" />
                <p className="text-xs text-muted-foreground">Nenhum dia cadastrado ainda no roteiro.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addItineraryDay}
                  className="rounded-lg text-xs font-semibold gap-1 min-h-11 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Cadastrar Primeiro Dia</span>
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                {itinerary.map((dayItem, idx) => (
                  <div
                    key={dayItem.id || idx}
                    className="p-4 rounded-lg bg-card border border-border/60 space-y-3 relative group"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="text-xs font-mono font-bold text-primary bg-primary/10 border-primary/20"
                        >
                          Dia {dayItem.day}
                        </Badge>
                        <span className="text-xs font-semibold text-foreground truncate max-w-xs">
                          {dayItem.title || "Dia sem título"}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={idx === 0}
                          onClick={() => moveDay(idx, "up")}
                            className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                          title="Mover dia para cima"
                        >
                          <ChevronUp className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={idx === itinerary.length - 1}
                          onClick={() => moveDay(idx, "down")}
                            className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                          title="Mover dia para baixo"
                        >
                          <ChevronDown className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeItineraryDay(idx)}
                        className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer"
                          title="Excluir dia"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-2xs font-semibold text-muted-foreground">Cidade / Etapa do Circuito</Label>
                        <Input
                          value={dayItem.city || ""}
                          onChange={(e) => updateItineraryDay(idx, "city", e.target.value)}
                          placeholder="Ex: Roma / Florença"
                          className="h-11 rounded-lg text-xs bg-background"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-2xs font-semibold text-muted-foreground">Hotel do Pernoite</Label>
                        <Input
                          value={dayItem.hotel_name || ""}
                          onChange={(e) => updateItineraryDay(idx, "hotel_name", e.target.value)}
                          placeholder="Ex: Hotel Grand Plaza (opcional)"
                          className="h-11 rounded-lg text-xs bg-background"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-2xs font-semibold text-muted-foreground">Título do Dia</Label>
                      <Input
                        value={dayItem.title}
                        onChange={(e) => updateItineraryDay(idx, "title", e.target.value)}
                        placeholder="Ex: Passeio de Escuna e Almoço Típico"
                        className="h-11 rounded-lg text-xs bg-background"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-2xs font-semibold text-muted-foreground">Descrição das Atividades</Label>
                      <Textarea
                        value={dayItem.description}
                        onChange={(e) => updateItineraryDay(idx, "description", e.target.value)}
                        placeholder="Descreva o que os passageiros farão neste dia..."
                        className="text-xs bg-background min-h-20 rounded-lg"
                      />
                    </div>

                    {(() => {
                      const dayPhotos = Array.isArray(dayItem.images)
                        ? dayItem.images.filter(Boolean)
                        : dayItem.imageUrl
                          ? [dayItem.imageUrl]
                          : [];
                      return (
                        <div className="pt-2 border-t border-border/50 space-y-2">
                          <span className="text-2xs font-semibold text-foreground flex items-center gap-2">
                            <ImageIcon className="size-3.5 text-primary" />
                            <span>Fotos do Dia ({dayPhotos.length})</span>
                          </span>
                          <ImageUpload
                            value=""
                            onChange={(url) => addItineraryDayPhoto(idx, url)}
                            aspectPreset="widescreen"
                            bucket="cms-media"
                            label="Adicionar Foto do Dia"
                          />
                          {dayPhotos.length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {dayPhotos.map((imgUrl, imgIdx) => (
                                <div key={imgIdx} className="relative h-20 rounded-lg overflow-hidden border border-border">
                                  <img
                                    src={imgUrl}
                                    alt={`${dayItem.title || `Dia ${dayItem.day}`} ${imgIdx + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => removeItineraryDayPhoto(idx, imgIdx)}
                                    className="absolute top-1 right-1 min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 rounded-full bg-background/90 text-destructive flex items-center justify-center shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    title="Remover foto"
                                  >
                                    <X className="size-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Curadoria de Recomendações Locais */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Navigation className="size-4 text-primary" />
                <span>Curadoria de Dicas & Atrações Locais</span>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addRecommendation}
                className="rounded-lg text-xs font-semibold gap-1 min-h-11 cursor-pointer border-primary/30 text-primary hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-3.5" />
                <span>+ Adicionar Dica</span>
              </Button>
            </div>

            {recommendations.length === 0 ? (
              <p className="text-xs text-muted-foreground/70 py-4 text-center border border-dashed border-border/50 rounded-lg">
                Nenhuma atração ou dica local cadastrada ainda.
              </p>
            ) : (
              <div className="space-y-3">
                {recommendations.map((rec, idx) => (
                  <div key={rec.id || idx} className="p-3 rounded-lg bg-card border border-border/60 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">Atração {idx + 1}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removeRecommendation(idx)}
                        className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Nome da Atração</Label>
                        <Input
                          value={rec.title}
                          onChange={(e) => updateRecommendation(idx, "title", e.target.value)}
                          placeholder="Ex: Praia dos Carneiros"
                          className="h-10 rounded-lg text-xs bg-background"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Categoria</Label>
                        <Input
                          value={rec.category}
                          onChange={(e) => updateRecommendation(idx, "category", e.target.value)}
                          placeholder="Ex: Praia / Ecoturismo"
                          className="h-10 rounded-lg text-xs bg-background"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Distância do Hotel</Label>
                        <Input
                          value={rec.distance}
                          onChange={(e) => updateRecommendation(idx, "distance", e.target.value)}
                          placeholder="Ex: 15 min de carro"
                          className="h-10 rounded-lg text-xs bg-background"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          2. ABA HOSPEDAGEM & HOTÉIS
      ───────────────────────────────────────────────────────────── */}
      {showHospedagem && (
        <div className="space-y-6">
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Hotel className="size-4 text-primary" />
                <span>Hospedagem, Resort & Comodidades</span>
              </div>

              <div className="flex items-center gap-2">
                {hotelsBankList.length > 0 && (
                  <Badge variant="outline" className="text-2xs font-mono">
                    {hotelsBankList.length} no Catálogo
                  </Badge>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowNewHotelModal(!showNewHotelModal)}
                className="rounded-lg text-xs font-semibold gap-1 min-h-11 cursor-pointer border-primary/30 text-primary hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-3.5" />
                  <span>+ Novo Hotel</span>
                </Button>
              </div>
            </div>

            {/* Seletor de Hotel Inteligente com Combobox Tátil e Busca em Tempo Real */}
            <div className="p-3 rounded-lg bg-muted/20 border border-border/50 space-y-2">
              <HotelCombobox
                label="Vincular do Catálogo Oficial de Hotéis & Resorts"
                placeholder="Buscar hotel, resort ou pousada (ex: Salinas, Nannai, Tivoli)..."
                value={resort.name}
                storeHotels={hotelsBankList}
                disabled={isLoadingHotels}
                onChange={(hotelId, hotelItem) => handleSelectHotelFromCombobox(hotelId, hotelItem)}
                helperText="Busque no banco central ou no catálogo de sua agência para preencher automaticamente destino, fotos e refeições."
              />
            </div>

            {/* Modal Inline de Cadastro Rápido de Hotel */}
            {showNewHotelModal && (
              <div className="p-4 rounded-lg bg-muted/40 border border-primary/30 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-foreground">Cadastrar Novo Hotel no Catálogo</h4>
                  <button
                    type="button"
                    onClick={() => setShowNewHotelModal(false)}
                    className="size-11 min-h-11 min-w-11 flex items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-2xs font-semibold text-muted-foreground">Nome do Hotel/Resort</Label>
                    <Input
                      value={quickHotelName}
                      onChange={(e) => setQuickHotelName(e.target.value)}
                      placeholder="Ex: Resort Tororomba, Salinas Maragogi"
                      className="h-10 rounded-lg text-xs bg-background"
                      disabled={isSavingHotel}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-2xs font-semibold text-muted-foreground">Cidade / UF</Label>
                    <Input
                      value={quickHotelCity}
                      onChange={(e) => setQuickHotelCity(e.target.value)}
                      placeholder="Ex: Ilhéus, BA"
                      className="h-10 rounded-lg text-xs bg-background"
                      disabled={isSavingHotel}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-2xs font-semibold text-muted-foreground">Regime Alimentar</Label>
                  <Select value={quickHotelRegime} onValueChange={setQuickHotelRegime} disabled={isSavingHotel}>
                    <SelectTrigger className="h-10 rounded-lg text-xs bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="All Inclusive">All Inclusive (Tudo Incluso)</SelectItem>
                      <SelectItem value="Pensão Completa">Pensão Completa (3 Refeições)</SelectItem>
                      <SelectItem value="Meia Pensão">Meia Pensão (Café e Jantar)</SelectItem>
                      <SelectItem value="Café da Manhã">Café da Manhã Incluso</SelectItem>
                      <SelectItem value="Só Hospedagem">Só Hospedagem</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowNewHotelModal(false)}
                    disabled={isSavingHotel}
                    className="rounded-lg text-xs min-h-11"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleQuickAddHotel}
                    disabled={isSavingHotel || !quickHotelName.trim() || !quickHotelCity.trim()}
                    className="rounded-lg text-xs font-semibold bg-primary text-primary-foreground gap-2 min-h-11"
                  >
                    {isSavingHotel ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                        <span>Salvando...</span>
                      </>
                    ) : (
                      <span>Salvar Hotel</span>
                    )}
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-medium text-foreground">Nome do Hotel / Pousada / Resort</Label>
                <Input
                  value={resort.name}
                  onChange={(e) => updateResort("name", e.target.value)}
                  placeholder="Ex: Carmel Charme Resort, Salinas de Maceió"
                  className="h-11 rounded-lg text-xs bg-background font-medium"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Regime Alimentar</Label>
                <Select
                  value={resort.meal_plan || "All Inclusive"}
                  onValueChange={(val) => updateResort("meal_plan", val)}
                >
                  <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All Inclusive">All Inclusive (Tudo Incluso)</SelectItem>
                    <SelectItem value="Pensão Completa">Pensão Completa (3 Refeições)</SelectItem>
                    <SelectItem value="Meia Pensão">Meia Pensão (Café e Jantar)</SelectItem>
                    <SelectItem value="Café da Manhã">Café da Manhã Incluso</SelectItem>
                    <SelectItem value="Só Hospedagem">Só Hospedagem</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Duração do Pacote (Ex: 5D / 4N)</Label>
                <Input
                  value={resort.duration_text || ""}
                  onChange={(e) => updateResort("duration_text", e.target.value)}
                  placeholder="Ex: 5 Dias / 4 Noites"
                  className="h-11 rounded-lg text-xs bg-background font-medium"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-medium text-foreground">Hóspedes Recomendados</Label>
                <Input
                  value={resort.guests_text || ""}
                  onChange={(e) => updateResort("guests_text", e.target.value)}
                  placeholder="Ex: 2 Adultos + 1 Criança Free"
                  className="h-11 rounded-lg text-xs bg-background font-medium"
                />
              </div>
            </div>

            {/* Badges de Selos do Hotel */}
            <div className="pt-2 border-t border-border/40 space-y-3">
              <Label className="text-xs font-semibold text-foreground">Selos & Destaques de Hospedagem</Label>
              <div className="flex gap-2">
                <Input
                  value={newBadgeText}
                  onChange={(e) => setNewBadgeText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addBadge();
                    }
                  }}
                  placeholder="Ex: Pé na Areia, Vista Mar, Spa Completo, All Inclusive"
                  className="h-11 rounded-lg text-xs bg-background flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addBadge}
                  disabled={!newBadgeText.trim()}
                  className="h-11 px-4 rounded-lg text-xs font-semibold border-primary/30 text-primary hover:bg-primary/5 cursor-pointer"
                >
                  <Plus className="size-4 mr-1" />
                  Adicionar
                </Button>
              </div>

              {resort.badges && resort.badges.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {resort.badges.map((badge, idx) => (
                    <Badge
                      key={idx}
                      variant="secondary"
                      className="px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 bg-primary/10 text-primary border border-primary/20"
                    >
                      <span>{badge}</span>
                      <button
                        type="button"
                        onClick={() => removeBadge(idx)}
                        className="size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center hover:bg-destructive/20 text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>

          <TravelPackageMultiHotelsSection value={value} onChange={onChange} />
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          3. ABA TRANSPORTE & LOGÍSTICA
      ───────────────────────────────────────────────────────────── */}
      {showTransporte && (
        <div className="space-y-6">
          {/* Seletor de Modal de Transporte */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <RouteIcon className="size-4 text-primary" />
                <span>Modal de Transporte Principal</span>
              </div>
              <Badge variant="outline" className="text-2xs font-mono text-primary bg-primary/10 border-primary/30">
                Logística Integrada
              </Badge>
            </div>

            {/* Chips de seleção do modal sem emojis */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: "aereo", label: "Aéreo Comercial", icon: Plane },
                { id: "terrestre", label: "Excursão Rodoviária", icon: Bus },
                { id: "cruzeiro", label: "Cruzeiro Marítimo", icon: Ship },
                { id: "misto", label: "Multimodal (Combo)", icon: RouteIcon },
                { id: "car", label: "Carro Próprio / Local", icon: Car },
              ].map((m) => {
                const Icon = m.icon;
                const isSelected = currentTransportType === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChange({ ...value, transport_type: m.id as any })}
                    className={cn(
                      "h-11 px-4 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors duration-200 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "bg-primary text-primary-foreground border-primary shadow-xs"
                        : "bg-background border-border/60 text-muted-foreground hover:border-primary/50 hover:text-foreground"
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* ── MODAL AÉREO ── */}
            {(currentTransportType === "aereo" || currentTransportType === "misto") && (
              <div className="rounded-lg border border-border/50 bg-muted/20 p-4 space-y-4 pt-4 mt-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                  <Plane className="size-4" />
                  <span>Detalhes da Malha Aérea</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <AirportCombobox
                      label="Aeroporto de Origem (IATA)"
                      value={flightDetails.origin_airport || flightDetails.departure_iata || ""}
                      onChange={(val) => {
                        onChange({
                          ...value,
                          flight_details: {
                            ...flightDetails,
                            origin_airport: val,
                            departure_iata: val,
                          },
                        });
                      }}
                      placeholder="Buscar aeroporto de saída..."
                    />
                  </div>

                  <div className="space-y-1">
                    <AirportCombobox
                      label="Aeroporto de Destino (IATA)"
                      value={flightDetails.destination_iata || destination.iata_gateway || ""}
                      onChange={(val) => {
                        onChange({
                          ...value,
                          flight_details: {
                            ...flightDetails,
                            destination_iata: val,
                          },
                          destination: {
                            ...destination,
                            iata_gateway: val,
                          },
                        });
                      }}
                      placeholder="Buscar aeroporto de chegada..."
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Companhia Aérea</Label>
                    <Select
                      value={flightDetails.airline_partner || flightDetails.airline_name || ""}
                      onValueChange={(val) => {
                        onChange({
                          ...value,
                          flight_details: {
                            ...flightDetails,
                            airline_partner: val,
                            airline_name: val,
                          },
                        });
                      }}
                    >
                      <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                        <SelectValue placeholder="Selecione a Cia Aérea parceira..." />
                      </SelectTrigger>
                      <SelectContent>
                        {CANONICAL_AIRLINES_CATALOG.map((al) => (
                          <SelectItem key={al.id} value={al.label}>
                            {al.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Tipo de Voo</Label>
                    <Select
                      value={flightDetails.flight_type || "Direto"}
                      onValueChange={(val: any) => updateFlightDetails("flight_type", val)}
                    >
                      <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Direto">Voo Direto (Sem Escalas)</SelectItem>
                        <SelectItem value="Com Conexão">Voo com 1 ou mais conexões</SelectItem>
                        <SelectItem value="Fretamento Exclusivo">Fretamento Exclusivo (Charter)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/40">
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Nº Voo Ida</Label>
                    <Input
                      value={flightDetails.flight_number_out || ""}
                      onChange={(e) => updateFlightDetails("flight_number_out", e.target.value.toUpperCase())}
                      placeholder="Ex: LA 3410"
                      className="h-11 rounded-lg text-xs bg-background font-mono uppercase"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Saída Ida</Label>
                    <Input
                      type="time"
                      value={flightDetails.departure_time_out || ""}
                      onChange={(e) => updateFlightDetails("departure_time_out", e.target.value)}
                      className="h-11 rounded-lg text-xs bg-background font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Chegada Ida</Label>
                    <Input
                      type="time"
                      value={flightDetails.arrival_time_out || ""}
                      onChange={(e) => updateFlightDetails("arrival_time_out", e.target.value)}
                      className="h-11 rounded-lg text-xs bg-background font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Nº Voo Volta</Label>
                    <Input
                      value={flightDetails.flight_number_return || ""}
                      onChange={(e) => updateFlightDetails("flight_number_return", e.target.value.toUpperCase())}
                      placeholder="Ex: LA 3411"
                      className="h-11 rounded-lg text-xs bg-background font-mono uppercase"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Saída Volta</Label>
                    <Input
                      type="time"
                      value={flightDetails.departure_time_return || ""}
                      onChange={(e) => updateFlightDetails("departure_time_return", e.target.value)}
                      className="h-11 rounded-lg text-xs bg-background font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Chegada Volta</Label>
                    <Input
                      type="time"
                      value={flightDetails.arrival_time_return || ""}
                      onChange={(e) => updateFlightDetails("arrival_time_return", e.target.value)}
                      className="h-11 rounded-lg text-xs bg-background font-mono"
                    />
                  </div>
                </div>

                {/* Franquia de Bagagem Inclusa */}
                <div className="pt-3 border-t border-border/40 space-y-2">
                  <Label className="text-xs font-semibold text-foreground">Franquia de Bagagem</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateFlightDetails("baggage_included", !flightDetails.baggage_included)
                      }
                      className={cn(
                        "h-11 px-3 rounded-lg border text-xs font-semibold flex items-center justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        flightDetails.baggage_included
                          ? "bg-primary/10 border-primary/40 text-primary"
                          : "bg-background border-border/50 text-muted-foreground"
                      )}
                    >
                      <span>Bagagem de Bordo (10kg)</span>
                      <span>{flightDetails.baggage_included ? "Inclusa" : "Não Inclusa"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateFlightDetails("transfer_included", !flightDetails.transfer_included)
                      }
                      className={cn(
                        "h-11 px-3 rounded-lg border text-xs font-semibold flex items-center justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        flightDetails.transfer_included
                          ? "bg-primary/10 border-primary/40 text-primary"
                          : "bg-background border-border/50 text-muted-foreground"
                      )}
                    >
                      <span>Transfer In/Out Aeroporto/Hotel</span>
                      <span>{flightDetails.transfer_included ? "Incluso" : "Não Incluso"}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ── MODAL TERRESTRE / RODOVIÁRIO ── */}
            {currentTransportType === "terrestre" && (
              <div className="rounded-lg border border-border/50 bg-muted/20 p-4 space-y-4 pt-4 mt-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                  <Bus className="size-4" />
                  <span>Detalhes da Excursão Rodoviária</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Categoria do Veículo</Label>
                    <Select
                      value={flightDetails.bus_category || "leito_total"}
                      onValueChange={(val) => updateFlightDetails("bus_category", val)}
                    >
                      <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CANONICAL_BUS_CATEGORIES.map((b) => (
                          <SelectItem key={b.id} value={b.id}>
                            {b.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Empresa Fretadora / Operadora</Label>
                    <Input
                      value={flightDetails.bus_company || ""}
                      onChange={(e) => updateFlightDetails("bus_company", e.target.value)}
                      placeholder="Ex: Auto Viação Catarinense, Fretur SC"
                      className="h-11 rounded-lg text-xs bg-background"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Ponto de Partida / Embarque Inicial</Label>
                    <Input
                      value={flightDetails.bus_departure_terminal || ""}
                      onChange={(e) => updateFlightDetails("bus_departure_terminal", e.target.value)}
                      placeholder="Ex: Terminal Rodoviário de Chapecó — 22:00h"
                      className="h-11 rounded-lg text-xs bg-background"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Ponto de Desembarque no Destino</Label>
                    <Input
                      value={flightDetails.bus_arrival_terminal || ""}
                      onChange={(e) => updateFlightDetails("bus_arrival_terminal", e.target.value)}
                      placeholder="Ex: Hotel ou Centro Turístico"
                      className="h-11 rounded-lg text-xs bg-background"
                    />
                  </div>
                </div>

                {/* Pontos de Embarque na Rota (Gateways) */}
                <div className="space-y-2 pt-2 border-t border-border/40">
                  <Label className="text-xs font-medium text-foreground flex items-center gap-2">
                    <Navigation className="size-3.5 text-primary" />
                    <span>Pontos de Embarque ao Longo da Rota</span>
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Cidades ou paradas autorizadas onde passageiros podem embarcar.
                  </p>
                  <div className="flex gap-2">
                    <Input
                      value={gatewayInput}
                      onChange={(e) => setGatewayInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddGateway();
                        }
                      }}
                      placeholder="Ex: Xaxim, Xanxerê, Joaçaba..."
                      className="h-11 rounded-lg text-xs bg-background flex-1"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddGateway}
                      className="h-11 px-4 rounded-lg text-xs font-semibold border-primary/30 text-primary hover:bg-primary/5 cursor-pointer"
                    >
                      <Plus className="size-4 mr-1" />
                      Adicionar
                    </Button>
                  </div>

                  {((flightDetails as any).boarding_gateways || []).length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {((flightDetails as any).boarding_gateways || []).map((gw: string) => (
                        <span
                          key={gw}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-md bg-primary/10 border border-primary/20 text-xs font-medium text-primary"
                        >
                          <Navigation className="size-3" />
                          {gw}
                          <button
                            type="button"
                            onClick={() => handleRemoveGateway(gw)}
                            className="size-11 min-h-11 min-w-11 hover:bg-destructive/20 rounded flex items-center justify-center ml-1 text-primary hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="size-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── MODAL CRUZEIRO ── */}
            {currentTransportType === "cruzeiro" && (
              <div className="rounded-lg border border-border/50 bg-muted/20 p-4 space-y-4 pt-4 mt-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                  <Ship className="size-4" />
                  <span>Detalhes do Cruzeiro Marítimo</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Companhia Marítima</Label>
                    <Select
                      value={flightDetails.cruise_line || ""}
                      onValueChange={(val) => updateFlightDetails("cruise_line", val)}
                    >
                      <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                        <SelectValue placeholder="Selecione a armadora..." />
                      </SelectTrigger>
                      <SelectContent>
                        {CANONICAL_CRUISE_LINES.map((c) => (
                          <SelectItem key={c.id} value={c.label}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Nome do Navio</Label>
                    <Input
                      value={flightDetails.ship_name || ""}
                      onChange={(e) => updateFlightDetails("ship_name", e.target.value)}
                      placeholder="Ex: MSC Grandiosa, Costa Diadema"
                      className="h-11 rounded-lg text-xs bg-background"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Porto de Embarque</Label>
                    <Input
                      value={flightDetails.embarkation_port || ""}
                      onChange={(e) => updateFlightDetails("embarkation_port", e.target.value)}
                      placeholder="Ex: Porto de Santos — Terminal Concais"
                      className="h-11 rounded-lg text-xs bg-background"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-foreground">Categoria da Cabine</Label>
                    <Input
                      value={flightDetails.cabin_category || ""}
                      onChange={(e) => updateFlightDetails("cabin_category", e.target.value)}
                      placeholder="Ex: Cabine com Varanda para o Mar"
                      className="h-11 rounded-lg text-xs bg-background"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ── MODAL CARRO PRÓPRIO / HOTEL ONLY ── */}
            {currentTransportType === "car" && (
              <div className="rounded-lg border border-border/50 bg-muted/10 p-4 space-y-2 mt-2">
                <p className="text-xs text-muted-foreground">
                  Pacote voltado para viagem em veículo próprio ou alugado. O cliente organiza o trajeto até o destino.
                </p>
                <div className="space-y-1 pt-2">
                  <Label className="text-xs font-medium text-foreground">Ponto de Encontro / Recepção no Destino</Label>
                  <Input
                    value={flightDetails.origin_airport || ""}
                    onChange={(e) => updateFlightDetails("origin_airport", e.target.value)}
                    placeholder="Ex: Recepção do Resort a partir das 14:00h"
                    className="h-11 rounded-lg text-xs bg-background"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Saídas Confirmadas (Departure Options) */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                  <Calendar className="size-4 text-primary" />
                  <span>Saídas Confirmadas & Múltiplas Datas</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Cadastre as datas em que a viagem acontecerá. O cliente poderá escolher a data de sua preferência.
                </p>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddDeparture}
                className="rounded-lg text-xs font-semibold gap-1 min-h-11 cursor-pointer border-primary/30 text-primary hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-3.5" />
                <span>+ Adicionar Saída</span>
              </Button>
            </div>

            {departureOptions.length === 0 ? (
              <div className="text-center py-6 border border-dashed border-border/60 rounded-lg bg-muted/10 space-y-2">
                <Calendar className="size-7 text-muted-foreground/50 mx-auto" />
                <p className="text-xs text-muted-foreground">
                  Nenhuma data cadastrada. Se não houver saídas cadastradas, o pacote será exibido sob consulta.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddDeparture}
                className="rounded-lg text-xs font-semibold gap-1 min-h-11 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Cadastrar Primeira Saída</span>
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {departureOptions.map((opt, idx) => (
                  <div
                    key={opt.id}
                    className="rounded-lg border border-border/60 bg-card p-4 space-y-3 relative group"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">
                        {opt.label || `Saída ${idx + 1}`}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveDeparture(opt.id)}
                        className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Rótulo / Temporada</Label>
                        <Input
                          value={opt.label || ""}
                          onChange={(e) => handleUpdateDeparture(opt.id, { label: e.target.value })}
                          placeholder="Ex: Feriado de Páscoa"
                          className="h-11 rounded-lg text-xs bg-background"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Data de Saída</Label>
                        <Input
                          type="date"
                          value={opt.departure_date}
                          onChange={(e) => handleUpdateDeparture(opt.id, { departure_date: e.target.value })}
                          className="h-11 rounded-lg text-xs bg-background font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Data de Retorno</Label>
                        <Input
                          type="date"
                          value={opt.return_date}
                          onChange={(e) => handleUpdateDeparture(opt.id, { return_date: e.target.value })}
                          className="h-11 rounded-lg text-xs bg-background font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Status da Saída</Label>
                        <Select
                          value={opt.status}
                          onValueChange={(val: DepartureStatus) =>
                            handleUpdateDeparture(opt.id, { status: val })
                          }
                        >
                          <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="confirmed">Confirmada</SelectItem>
                            <SelectItem value="filling_fast">Quase Esgotando</SelectItem>
                            <SelectItem value="few_seats">Últimas Vagas</SelectItem>
                            <SelectItem value="sold_out">Esgotada</SelectItem>
                            <SelectItem value="on_request">Sob Consulta</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Horário de Saída</Label>
                        <Input
                          type="time"
                          value={opt.departure_time || ""}
                          onChange={(e) => handleUpdateDeparture(opt.id, { departure_time: e.target.value })}
                          className="h-11 rounded-lg text-xs bg-background font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Vagas Disponíveis</Label>
                        <Input
                          type="number"
                          min={0}
                          value={opt.available_seats ?? ""}
                          onChange={(e) =>
                            handleUpdateDeparture(opt.id, {
                              available_seats: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)),
                            })
                          }
                          placeholder="Ex: 12"
                          className="h-11 rounded-lg text-xs bg-background font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Preço Específico (R$)</Label>
                        <Input
                          type="number"
                          step="0.01"
                          value={opt.price_override_cents ? opt.price_override_cents / 100 : ""}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value || "0");
                            handleUpdateDeparture(opt.id, {
                              price_override_cents: val > 0 ? Math.round(val * 100) : undefined,
                            });
                          }}
                          placeholder="Opcional"
                          className="h-11 rounded-lg text-xs bg-background font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-2xs font-medium text-muted-foreground">Observação</Label>
                        <Input
                          value={opt.notes || ""}
                          onChange={(e) => handleUpdateDeparture(opt.id, { notes: e.target.value })}
                          placeholder="Ex: Voo direto saindo de GRU"
                          className="h-11 rounded-lg text-xs bg-background"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Vínculo com Grupo / Excursão (Mapa de Poltronas & Embarque) */}
          {agencyGroupTours.length > 0 && (
            <div className="bg-card rounded-lg p-5 space-y-3 border border-border/70">
              <div className="flex items-center justify-between pb-2 border-b border-border/40">
                <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Vínculo com Grupo / Excursão
                </span>
                {(value as any).linked_group_tour_id && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange({ ...value, linked_group_tour_id: null } as any)}
                    className="h-11 min-h-11 text-xs text-muted-foreground hover:text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Desvincular
                  </Button>
                )}
              </div>
              <Select
                value={(value as any).linked_group_tour_id || "none"}
                onValueChange={(val) =>
                  onChange({
                    ...value,
                    linked_group_tour_id: val === "none" ? null : val,
                  } as any)
                }
              >
                <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                  <SelectValue placeholder="Vincular a uma excursão/grupo com mapa de poltronas..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem vínculo (Pacote avulso)</SelectItem>
                  {agencyGroupTours.map((gt: any) => (
                    <SelectItem key={gt.id} value={gt.id}>
                      {gt.title} {gt.departureDate ? `(${gt.departureDate})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <TravelPackageMultiFlightsSection value={value} onChange={onChange} />
          <TravelPackageCruisesSection value={value} onChange={onChange} />
          <TravelPackageTransfersAndToursSection value={value} onChange={onChange} />
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          4. ABA TARIFAS & QUARTOS
      ───────────────────────────────────────────────────────────── */}
      {showTarifas && (
        <div className="space-y-6">
          {/* Preço Base de Vitrine */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <DollarSign className="size-4 text-primary" />
                <span>Preço Base do Pacote (Por Pessoa em Apto Duplo)</span>
              </div>
              <Badge variant="outline" className="text-2xs font-mono text-primary bg-primary/10 border-primary/20">
                Moeda: Real (BRL)
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-foreground">Preço Promocional (De)</Label>
                <div className="relative">
                  <span className="absolute left-3 top-3 text-xs text-muted-foreground font-mono">R$</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={formValues?.compare_at_cents ? formValues.compare_at_cents / 100 : ""}
                    onChange={(e) => {
                      const cents = Math.round(parseFloat(e.target.value || "0") * 100);
                      if (onComparePriceChange) {
                        onComparePriceChange(cents);
                      } else if (setValue) {
                        setValue("compare_at_cents", cents);
                      }
                    }}
                    placeholder="0,00 (Preço riscado anterior)"
                    className="h-11 pl-9 rounded-lg text-sm bg-background font-mono"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold text-foreground">Preço à Vista / Principal (Por)</Label>
                <div className="relative">
                  <span className="absolute left-3 top-3 text-xs text-muted-foreground font-mono">R$</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={priceCents ? priceCents / 100 : ""}
                    onChange={(e) => {
                      const cents = Math.round(parseFloat(e.target.value || "0") * 100);
                      if (onPriceChange) onPriceChange(cents);
                    }}
                    placeholder="4.250,00"
                    className="h-11 pl-9 rounded-lg text-sm bg-background font-mono font-bold text-primary"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Tarifário por Tipo de Acomodação */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                  <Users className="size-4 text-primary" />
                  <span>Tarifário por Tipo de Quarto & Acomodação</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Valores calculados por pessoa de acordo com a distribuição do quarto.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              <div className="space-y-1 p-3 rounded-lg bg-muted/20 border border-border/50">
                <Label className="text-xs font-medium text-foreground">Quarto Individual (Single)</Label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2.5 text-2xs text-muted-foreground font-mono">R$</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={roomRates.single_cents ? roomRates.single_cents / 100 : ""}
                    onChange={(e) =>
                      updateRoomRate("single_cents", Math.round(parseFloat(e.target.value || "0") * 100))
                    }
                    placeholder="Ex: 5.600,00"
                    className="h-10 pl-8 rounded-lg text-xs bg-background font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1 p-3 rounded-lg bg-muted/20 border border-border/50">
                <Label className="text-xs font-medium text-foreground">Quarto Duplo (Double — Padrão)</Label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2.5 text-2xs text-muted-foreground font-mono">R$</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={roomRates.double_cents ? roomRates.double_cents / 100 : (priceCents ? priceCents / 100 : "")}
                    onChange={(e) =>
                      updateRoomRate("double_cents", Math.round(parseFloat(e.target.value || "0") * 100))
                    }
                    placeholder="Ex: 4.250,00"
                    className="h-10 pl-8 rounded-lg text-xs bg-background font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1 p-3 rounded-lg bg-muted/20 border border-border/50">
                <Label className="text-xs font-medium text-foreground">Quarto Triplo (Triple)</Label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2.5 text-2xs text-muted-foreground font-mono">R$</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={roomRates.triple_cents ? roomRates.triple_cents / 100 : ""}
                    onChange={(e) =>
                      updateRoomRate("triple_cents", Math.round(parseFloat(e.target.value || "0") * 100))
                    }
                    placeholder="Ex: 3.990,00"
                    className="h-10 pl-8 rounded-lg text-xs bg-background font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1 p-3 rounded-lg bg-muted/20 border border-border/50">
                <Label className="text-xs font-medium text-foreground">Quarto Quádruplo (Quad)</Label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2.5 text-2xs text-muted-foreground font-mono">R$</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={roomRates.quad_cents ? roomRates.quad_cents / 100 : ""}
                    onChange={(e) =>
                      updateRoomRate("quad_cents", Math.round(parseFloat(e.target.value || "0") * 100))
                    }
                    placeholder="Ex: 3.750,00"
                    className="h-10 pl-8 rounded-lg text-xs bg-background font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1 p-3 rounded-lg bg-muted/20 border border-border/50">
                <Label className="text-xs font-medium text-foreground">Criança / Cama Extra (Child)</Label>
                <div className="relative">
                  <span className="absolute left-2.5 top-2.5 text-2xs text-muted-foreground font-mono">R$</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={roomRates.child_cents ? roomRates.child_cents / 100 : ""}
                    onChange={(e) =>
                      updateRoomRate("child_cents", Math.round(parseFloat(e.target.value || "0") * 100))
                    }
                    placeholder="Ex: 1.890,00"
                    className="h-10 pl-8 rounded-lg text-xs bg-background font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Condições Comerciais e Parcelamento */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <CreditCard className="size-4 text-primary" />
                <span>Condições Comerciais e Parcelamento</span>
              </div>
              <Badge variant="outline" className="text-2xs font-mono text-emerald-600 bg-emerald-500/10 border-emerald-500/20">
                Parcelamento Flexível
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Slider de Parcelamento Máximo */}
              <div className="space-y-2 sm:col-span-2 p-4 rounded-lg bg-muted/20 border border-border/50">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-foreground">Parcelamento Máximo no Cartão</Label>
                  <span className="text-sm font-black font-display text-primary">
                    Até {maxInstallments}x {priceCents > 0 ? `de ${formatMoney(installmentCents)}` : ""}
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={36}
                  step={1}
                  value={maxInstallments}
                  onChange={(e) => updatePaymentConditions("installments_max", Number(e.target.value))}
                  className="w-full h-2 rounded-full accent-primary cursor-pointer"
                  aria-label="Máximo de parcelas permitidas"
                />
                <div className="flex justify-between text-2xs text-muted-foreground font-mono">
                  <span>1x</span>
                  <span>6x</span>
                  <span>10x</span>
                  <span>12x</span>
                  <span>16x</span>
                  <span>24x</span>
                  <span>36x</span>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs text-foreground font-medium">Parcelas Sem Juros</Label>
                <Input
                  type="number"
                  min={1}
                  max={maxInstallments}
                  value={feeFreeInstallments}
                  onChange={(e) => updatePaymentConditions("installments_fee_free", Number(e.target.value))}
                  placeholder="12"
                  className="h-11 rounded-lg text-xs bg-background font-mono"
                />
                <p className="text-2xs text-muted-foreground">Quantas parcelas a agência oferece sem acréscimo.</p>
              </div>

              <div className="space-y-2">
                <Label className="text-xs text-foreground font-medium">Desconto à Vista no PIX (%)</Label>
                <Input
                  type="number"
                  min={0}
                  max={50}
                  value={pixDiscountPercent}
                  onChange={(e) => updatePaymentConditions("pix_discount_percent", Number(e.target.value))}
                  placeholder="5"
                  className="h-11 rounded-lg text-xs bg-background font-mono"
                />
                {pixDiscountPercent > 0 && priceCents > 0 && (
                  <p className="text-2xs text-emerald-600 font-semibold font-mono">
                    Valor no PIX: {formatMoney(pixCents)} ({pixDiscountPercent}% OFF)
                  </p>
                )}
              </div>

              <div className="space-y-3 p-4 rounded-lg bg-muted/20 border border-border/50 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none min-h-11">
                    <input
                      type="checkbox"
                      checked={useDepositRule}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        onChange({
                          ...value,
                          payment_conditions: {
                            ...value.payment_conditions,
                            use_store_deposit_rule: checked,
                            deposit_percent: checked ? (depositPercent > 0 ? depositPercent : 10) : 0,
                            full_payment_before_departure: checked ? (paymentConditions.full_payment_before_departure ?? true) : false,
                          },
                        });
                      }}
                      className="size-4 rounded border-border text-primary cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span className="text-xs font-bold text-foreground">
                      Aplicar Regra de Sinal Antecipado + Saldo neste pacote
                    </span>
                  </label>
                  <span className="text-2xs text-muted-foreground">
                    {useDepositRule ? "Ativo para este pacote" : "Opcional (não aplicado)"}
                  </span>
                </div>

                {useDepositRule && (
                  <div className="space-y-3 pt-2 border-t border-border/30">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs text-foreground font-medium">Sinal Mínimo de Entrada (%)</Label>
                        <Input
                          type="number"
                          min={5}
                          max={90}
                          value={depositPercent || 10}
                          onChange={(e) =>
                            updatePaymentConditions(
                              "deposit_percent",
                              Math.min(90, Math.max(5, Number(e.target.value) || 10))
                            )
                          }
                          placeholder="10"
                          className="h-11 rounded-lg text-xs bg-background font-mono"
                        />
                      </div>

                      <div className="space-y-1 flex flex-col justify-end">
                        <label className="flex items-center gap-2 cursor-pointer select-none min-h-11 px-3 rounded-lg border border-border/60 bg-background">
                          <input
                            type="checkbox"
                            checked={fullPaymentBeforeDeparture}
                            onChange={(e) => updatePaymentConditions("full_payment_before_departure", e.target.checked)}
                            className="size-4 rounded border-border text-primary cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                          />
                          <span className="text-xs font-medium text-foreground">
                            Quitação total até a data do embarque
                          </span>
                        </label>
                      </div>
                    </div>

                    {priceCents > 0 && (
                      <div className="flex flex-wrap items-center gap-4 p-3 rounded-lg bg-card border border-border/50 text-2xs font-mono">
                        <span>
                          Entrada ({depositBalancePlan.depositPercent}%):{" "}
                          <strong className="text-primary">{formatMoney(depositBalancePlan.depositCents)}</strong>
                        </span>
                        <span>
                          Saldo Restante:{" "}
                          <strong className="text-foreground">{formatMoney(depositBalancePlan.balanceCents)}</strong>
                        </span>
                        <span>
                          Total Somado:{" "}
                          <strong className="text-emerald-600">{formatMoney(depositBalancePlan.summedTotalCents)}</strong>
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Boleto Bancário Faturado */}
              <div className="space-y-3 p-4 rounded-lg bg-muted/20 border border-border/50 sm:col-span-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={acceptsBoleto}
                      onChange={(e) => updatePaymentConditions("accepts_boleto", e.target.checked)}
                      className="size-4 rounded border-border text-primary cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span className="text-xs font-bold text-foreground">Boleto Bancário Faturado</span>
                  </label>
                  {acceptsBoleto && (
                    <div className="flex items-center gap-2">
                      <span className="text-2xs text-muted-foreground">Exigir Entrada?</span>
                      <button
                        type="button"
                        onClick={() => updatePaymentConditions("has_boleto_downpayment", !hasBoletoDownpayment)}
                        className={`min-h-11 sm:h-9 px-3 rounded-full text-2xs font-bold transition-colors cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          hasBoletoDownpayment
                            ? "bg-warning text-warning-foreground border-warning"
                            : "bg-muted text-muted-foreground border-transparent"
                        }`}
                      >
                        {hasBoletoDownpayment ? "Com Entrada" : "Sem Entrada (Livre)"}
                      </button>
                    </div>
                  )}
                </div>

                {acceptsBoleto && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/30">
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground font-semibold">Qtd. Parcelas</Label>
                      <select
                        value={boletoInstallments}
                        onChange={(e) => updatePaymentConditions("boleto_installments", Number(e.target.value))}
                        className="w-full h-10 rounded-lg bg-background border border-border px-2 text-xs font-medium text-foreground cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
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
                            value={boletoDownpaymentType}
                            onChange={(e) => updatePaymentConditions("boleto_downpayment_type", e.target.value as any)}
                            className="h-10 rounded-lg bg-background border border-border px-2 text-2xs text-foreground cursor-pointer"
                          >
                            <option value="percentage">%</option>
                            <option value="fixed_cents">R$</option>
                          </select>
                          {boletoDownpaymentType === "percentage" ? (
                            <Input
                              type="number"
                              min={1}
                              max={90}
                              value={boletoDownpaymentPct}
                              onChange={(e) => updatePaymentConditions("boleto_downpayment_pct", Number(e.target.value))}
                              className="h-10 rounded-lg text-xs font-mono"
                              placeholder="%"
                            />
                          ) : (
                            <CurrencyField
                              value={boletoDownpaymentFixedCents}
                              onChange={(val: any) => updatePaymentConditions("boleto_downpayment_fixed_cents", val || 0)}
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
                          onChange={(e) => updatePaymentConditions("first_boleto_due", e.target.value)}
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
                        value={hasBoletoDownpayment ? firstBoletoDue : firstBoletoCondition}
                        onChange={(e) => {
                          if (hasBoletoDownpayment) {
                            updatePaymentConditions("first_boleto_due", e.target.value);
                          } else {
                            updatePaymentConditions("first_boleto_condition", e.target.value);
                          }
                        }}
                        placeholder={hasBoletoDownpayment ? "Ex: 30 dias após entrada" : "Sem juros operadora"}
                        className="h-10 text-xs rounded-lg"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Texto das Condições Comerciais ao Cliente */}
              <div className="space-y-2 pt-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-foreground">
                  Texto Comercial das Condições de Pagamento
                </Label>
                <Textarea
                  rows={2}
                  value={customTermsText}
                  onChange={(e) => updatePaymentConditions("custom_terms_text", e.target.value)}
                  placeholder="Ex: Entrada via PIX + saldo em até 10x sem juros no cartão de crédito ou boleto bancário..."
                  className="text-xs rounded-lg"
                />
              </div>

              {/* Pagamento Online via Gateway / Link Direto */}
              <div className="space-y-3 p-4 rounded-lg bg-primary/5 border border-primary/30 sm:col-span-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(paymentConditions.allow_online_gateway_payment)}
                      onChange={(e) => updatePaymentConditions("allow_online_gateway_payment", e.target.checked)}
                      className="size-4 rounded border-border text-primary cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span className="text-xs font-bold text-foreground">Habilitar Pagamento Online via Gateway</span>
                  </label>
                  <span className="text-2xs text-muted-foreground">Checkout seguro / Cartão & PIX</span>
                </div>
                {paymentConditions.allow_online_gateway_payment && (
                  <div className="space-y-2 pt-2 border-t border-primary/20">
                    <Label className="text-2xs text-muted-foreground font-semibold">
                      Link / URL do Gateway ou Checkout Externo (Opcional)
                    </Label>
                    <Input
                      type="url"
                      value={paymentConditions.payment_gateway_url || ""}
                      onChange={(e) => updatePaymentConditions("payment_gateway_url", e.target.value)}
                      placeholder="https://seguro.agencia.com.br/checkout/..."
                      className="h-10 text-xs rounded-lg bg-background"
                    />
                    <p className="text-2xs text-muted-foreground">
                      Se preenchido, direciona o cliente diretamente para a fatura/link de pagamento configurado pela agência.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Campanhas de Operadoras Parceiras & Disclaimers */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Building2 className="size-4 text-primary" />
                <span>Operadora Consolidada & Transparência</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Operadora Parceira</Label>
                <Select
                  value={value.operator_campaign || "propria"}
                  onValueChange={(val) => onChange({ ...value, operator_campaign: val })}
                >
                  <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="propria">Operação Própria / Agência Local</SelectItem>
                    <SelectItem value="Orinter">Orinter Tour & Travel</SelectItem>
                    <SelectItem value="FRT">FRT Operadora</SelectItem>
                    <SelectItem value="Incomum">Incomum Viagens</SelectItem>
                    <SelectItem value="CVC">CVC Corp</SelectItem>
                    <SelectItem value="ViagensPromo">ViagensPromo</SelectItem>
                    <SelectItem value="E-HTL">E-HTL Hotéis</SelectItem>
                    <SelectItem value="Europlus">Europlus Operadora</SelectItem>
                    <SelectItem value="Schultz">Schultz Operadora</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Aviso Legal de Tarifas (Disclaimer)</Label>
                <Select
                  value={value.disclaimer_type || "padrao"}
                  onValueChange={(val) => onChange({ ...value, disclaimer_type: val })}
                >
                  <SelectTrigger className="h-11 rounded-lg text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="padrao">Tarifas por pessoa em apto duplo, sujeitas a disponibilidade</SelectItem>
                    <SelectItem value="cambio">Valores convertidos pelo câmbio turismo na data do fechamento</SelectItem>
                    <SelectItem value="promocional">Valores promocionais com limite de assentos e quartos</SelectItem>
                    <SelectItem value="custom">Sob medida: tarifas cotadas exclusivamente para o cliente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          5. ABA INCLUSÕES, REGRAS & DOCUMENTAÇÃO
      ───────────────────────────────────────────────────────────── */}
      {showInclusoes && (
        <div className="space-y-6">
          {/* Checklist de Inclusões ("O que inclui") */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600">
                <ShieldCheck className="size-4" />
                <span>O Que Está Incluso no Pacote</span>
              </div>
              <Badge variant="outline" className="text-2xs font-mono text-emerald-600 bg-emerald-500/10 border-emerald-500/20">
                {inclusions.length} inclusos
              </Badge>
            </div>

            {/* Presets clicáveis rápidos sem emojis */}
            <div className="space-y-2">
              <Label className="text-2xs font-semibold text-muted-foreground">Sugestões Rápidas de Inclusões</Label>
              <div className="flex flex-wrap gap-2">
                {CANONICAL_INCLUSIONS_CLEAN.map((item) => {
                  const isChecked = inclusions.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleInclusion(item)}
                      className={cn(
                        "min-h-11 px-3 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isChecked
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-semibold"
                          : "bg-background border-border/60 text-muted-foreground hover:border-emerald-500/30"
                      )}
                    >
                      <CheckCircle2 className={cn("size-3.5 shrink-0", isChecked ? "text-emerald-600" : "text-muted-foreground/40")} />
                      <span>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inclusão Personalizada */}
            <div className="flex gap-2 pt-2 border-t border-border/40">
              <Input
                value={newInclusionText}
                onChange={(e) => setNewInclusionText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomInclusion();
                  }
                }}
                placeholder="Adicionar item customizado que está incluso..."
                className="h-11 rounded-lg text-xs bg-background flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addCustomInclusion}
                disabled={!newInclusionText.trim()}
                className="h-11 px-4 rounded-lg text-xs font-semibold border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/5 cursor-pointer"
              >
                <Plus className="size-4 mr-1" />
                Adicionar
              </Button>
            </div>
          </div>

          {/* Checklist de Exclusões ("O que NÃO inclui") */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-destructive">
                <ShieldAlert className="size-4" />
                <span>O Que Não Está Incluso no Pacote</span>
              </div>
              <Badge variant="outline" className="text-2xs font-mono text-destructive bg-destructive/10 border-destructive/20">
                {exclusions.length} exclusos
              </Badge>
            </div>

            {/* Presets clicáveis rápidos sem emojis */}
            <div className="space-y-2">
              <Label className="text-2xs font-semibold text-muted-foreground">Sugestões Rápidas de Exclusões</Label>
              <div className="flex flex-wrap gap-2">
                {CANONICAL_EXCLUSIONS_CLEAN.map((item) => {
                  const isChecked = exclusions.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleExclusion(item)}
                      className={cn(
                        "min-h-11 px-3 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isChecked
                          ? "bg-destructive/15 border-destructive/40 text-destructive font-semibold"
                          : "bg-background border-border/60 text-muted-foreground hover:border-destructive/30"
                      )}
                    >
                      <X className={cn("size-3.5 shrink-0", isChecked ? "text-destructive" : "text-muted-foreground/40")} />
                      <span>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Exclusão Personalizada */}
            <div className="flex gap-2 pt-2 border-t border-border/40">
              <Input
                value={newExclusionText}
                onChange={(e) => setNewExclusionText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomExclusion();
                  }
                }}
                placeholder="Adicionar item customizado que NÃO está incluso..."
                className="h-11 rounded-lg text-xs bg-background flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addCustomExclusion}
                disabled={!newExclusionText.trim()}
                className="h-11 px-4 rounded-lg text-xs font-semibold border-destructive/30 text-destructive hover:bg-destructive/5 cursor-pointer"
              >
                <Plus className="size-4 mr-1" />
                Adicionar
              </Button>
            </div>
          </div>

          {/* Requisitos de Embarque & Documentação */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <FileText className="size-4 text-primary" />
                <span>Requisitos de Embarque & Documentação</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {CANONICAL_BOARDING_DOCS_CLEAN.map((item) => {
                  const isChecked = boardingDocs.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleBoardingDoc(item)}
                      className={cn(
                        "min-h-11 px-3 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isChecked
                          ? "bg-primary/15 border-primary/40 text-primary font-semibold"
                          : "bg-background border-border/60 text-muted-foreground hover:border-primary/30"
                      )}
                    >
                      <CheckCircle2 className={cn("size-3.5 shrink-0", isChecked ? "text-primary" : "text-muted-foreground/40")} />
                      <span>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-border/40">
              <Input
                value={newDocText}
                onChange={(e) => setNewDocText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomDoc();
                  }
                }}
                placeholder="Adicionar exigência de embarque..."
                className="h-11 rounded-lg text-xs bg-background flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addCustomDoc}
                disabled={!newDocText.trim()}
                className="h-11 px-4 rounded-lg text-xs font-semibold border-primary/30 text-primary hover:bg-primary/5 cursor-pointer"
              >
                <Plus className="size-4 mr-1" />
                Adicionar
              </Button>
            </div>
          </div>

          {/* Política de Cancelamento e Reembolso */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Clock className="size-4 text-primary" />
                <span>Política de Cancelamento & Reembolso</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                {
                  id: "flexivel",
                  label: "Flexível (Até 30 dias)",
                  desc: "Reembolso integral cancelando até 30 dias antes do embarque.",
                },
                {
                  id: "moderada",
                  label: "Moderada (Taxa de 20%)",
                  desc: "Cancelamento até 45 dias com taxa administrativa da agência.",
                },
                {
                  id: "rigorosa",
                  label: "Não Reembolsável",
                  desc: "Tarifas promocionais emitidas sem direito a cancelamento voluntário.",
                },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChange({ ...value, cancellation_policy: p.desc })}
                  className={cn(
                    "p-3 rounded-lg border text-left space-y-1 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    value.cancellation_policy === p.desc
                      ? "bg-primary/10 border-primary/40 text-primary"
                      : "bg-background border-border/60 text-muted-foreground hover:border-primary/30"
                  )}
                >
                  <span className="text-xs font-bold text-foreground block">{p.label}</span>
                  <span className="text-2xs text-muted-foreground leading-snug block">{p.desc}</span>
                </button>
              ))}
            </div>

            <div className="space-y-1 pt-2">
              <Label className="text-xs font-medium text-foreground">Texto Detalhado da Política</Label>
              <Textarea
                value={value.cancellation_policy || ""}
                onChange={(e) => onChange({ ...value, cancellation_policy: e.target.value })}
                placeholder="Descreva as condições contratuais de cancelamento, prazos e taxas aplicáveis..."
                className="text-xs bg-background min-h-20 rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          6. ABA RESERVA ONLINE & IA SDR
      ───────────────────────────────────────────────────────────── */}
      {showReserva && (
        <div className="space-y-6">
          {/* WhatsApp & Atendimento Humano Direto */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600">
                <MessageCircle className="size-4" />
                <span>Reserva Online & Canal Direto no WhatsApp</span>
              </div>
              <Badge variant="outline" className="text-2xs font-mono text-emerald-600 bg-emerald-500/10 border-emerald-500/20">
                Atendimento Imediato
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">Nome da Agência / Atendente</Label>
                <Input
                  value={storeName}
                  disabled
                  className="h-11 rounded-lg text-xs bg-muted/30 font-medium"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">WhatsApp Cadastrado</Label>
                <Input
                  value={storePhone || "Configurado nas configurações da loja"}
                  disabled
                  className="h-11 rounded-lg text-xs bg-muted/30 font-mono"
                />
              </div>
            </div>

            <div className="p-4 rounded-lg bg-emerald-500/5 border border-emerald-500/20 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  Mensagem Automática Pré-configurada para o Cliente
                </span>
                <span className="text-2xs font-mono text-muted-foreground">Link Dinâmico</span>
              </div>
              <p className="text-xs font-mono text-foreground/80 bg-background/80 p-3 rounded-md border border-border/50">
                Olá {storeName}! Gostaria de mais informações e garantir minha reserva para o pacote &quot;
                {formValues?.title || destination.name || "Viagem"}&quot; com saída para {destination.name || "o destino"}.
              </p>
            </div>
          </div>

          {/* IA Sales Advisor / SDR para Viagens */}
          <div className="bg-card rounded-lg p-5 space-y-4 border border-border/70 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-border/40">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                <Bot className="size-4" />
                <span>IA Sales Advisor (Consultor Virtual de Viagens)</span>
              </div>
              <Badge variant="outline" className="text-2xs font-mono text-primary bg-primary/10 border-primary/20">
                Atendimento 24/7
              </Badge>
            </div>

            <div className="flex items-center justify-between p-4 rounded-lg bg-muted/20 border border-border/50">
              <div>
                <span className="text-xs font-bold text-foreground block">
                  Ativar Consultor Virtual IA para este Pacote
                </span>
                <span className="text-2xs text-muted-foreground block">
                  A IA responderá dúvidas de passageiros no chat da vitrine com base nas regras deste roteiro.
                </span>
              </div>
              <input
                type="checkbox"
                checked={Boolean(value.ai_sales_advisor_enabled ?? true)}
                onChange={(e) => onChange({ ...value, ai_sales_advisor_enabled: e.target.checked })}
                className="size-5 rounded border-border text-primary accent-primary cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-medium text-foreground">
                Instruções & Argumentos Comerciais para a IA
              </Label>
              <Textarea
                value={value.ai_sales_advisor_prompt || ""}
                onChange={(e) => onChange({ ...value, ai_sales_advisor_prompt: e.target.value })}
                placeholder="Ex: Enfatizar que as vagas são limitadas para a saída de Páscoa e que o resort possui regime All Inclusive completo sem custos extras no destino..."
                className="text-xs bg-background min-h-24 rounded-lg"
              />
            </div>
          </div>

          <TravelPackageWebPageSection
            value={value}
            onChange={onChange}
            productTitle={formValues?.title}
            priceCents={priceCents}
            storeName={storeName}
            storePhone={storePhone}
          />
        </div>
      )}
    </div>
  );
}
