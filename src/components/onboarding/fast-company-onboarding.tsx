import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Building2,
  Phone,
  MapPin,
  Zap,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Store,
  CheckCircle2,
  Globe,
  Instagram,
  Plane,
  Utensils,
  Wrench,
  Package,
  Hotel,
  ShoppingBag,
  HeartPulse,
  Car,
  Loader2,
  Search,
  Ticket,
  ChevronDown,
  ChevronUp,
  Scissors,
  Calculator,
  Scale,
  Smartphone,
  Palette,
  Trash2,
  Plus,
  Type,
  BarChart3,
  CreditCard,
  QrCode,
  Copy,
  Users,
  Target,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/design-system/components";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import type { BrandedAppTemplateId } from "@/types/branded-app";
import {
  BRANDED_APP_TEMPLATE_OPTIONS,
  TemplateWireframePreview,
} from "@/components/branded-app/template-wireframe-preview";
import {
  fastRegisterCompany,
  getOnboardingPlanCatalogFn,
  getOnboardingViabilityPreviewFn,
  analyzeOnboardingMoodboardFn,
} from "@/services/company-mvp.functions";
import { ensureEnterpriseTitularSessionFn } from "@/services/enterprise-onboarding.functions";
import { syncSessionToCookies } from "@/services/auth.functions";
import {
  COMMERCIAL_MODULE_CATALOG,
  STORE_PLANS,
  type StorePlanTier,
} from "@/lib/architecture/module-plan-governance";
import { setTenantContext } from "@/services/identity.functions";
import { setClientContextCookies } from "@/lib/context-auth";
import { notifyOnboardingProgressUpdated } from "@/lib/onboarding-sync";
import { collectClientAttribution } from "@/lib/attribution-collector";
import { ImageUpload } from "@/components/ui/image-upload";
import { CityCombobox } from "@/components/ui/city-combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatBrazilianCityName, findCityByLabel } from "@/lib/constants/cities";
import { generateSlug } from "@/lib/slug-utils";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";
import { useMasterLocation, getStoredLocation } from "@/components/location/location-master-pill";
import {
  startMagicOnboardingJob,
  runMagicOnboardingJob,
  getOnboardingJobStatus,
  type MagicOnboardingResult,
  type OnboardingLiveLog,
  type OnboardingEvidenceScreenshot,
  type OnboardingLiveState,
} from "@/services/magic-onboarding.functions";
import { AiLiveExtractionDisplay } from "@/components/onboarding/ai-live-extraction-display";
import { LiveCompanyPreview } from "@/components/onboarding/live-company-preview";
import { OnboardingMapPicker } from "@/components/onboarding/onboarding-map-picker";
import {
  OnboardingLocationsSection,
  type OnboardingAdditionalLocation,
} from "@/components/onboarding/sections/onboarding-locations-section";
import {
  OnboardingTeamCondoSection,
  type OnboardingOperationalModel,
  type OnboardingRoomItem,
  type OnboardingTeamMemberItem,
} from "@/components/onboarding/sections/onboarding-team-condo-section";
import {
  OnboardingChannelsPaymentsSection,
  type OnboardingChannelsConfigState,
  type OnboardingPaymentConfigState,
} from "@/components/onboarding/sections/onboarding-channels-payments-section";
import { useCompanyAutofill } from "@/hooks/use-company-autofill";
import {
  formatCep,
  formatCnpj,
  formatCpf,
  formatPhone,
  cleanDocument,
  validateCpfMod11,
} from "@/lib/document-validator";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/**
 * Normaliza o alvo de extração a partir de Site Oficial e/ou Instagram Oficial.
 * Handles sem `@` (ex.: `rafaellastudiobeauty_`) e sem domínio viram `https://www.instagram.com/<handle>/`,
 * nunca `https://<handle>` inválido.
 */
export function resolveExtractionTargetUrl(
  websiteValue: string,
  instagramValue: string,
  overrideValue?: string,
): string {
  const override = (overrideValue || "").trim();
  const site = websiteValue.trim();
  const ig = instagramValue.trim();
  const rawTarget = override || site || ig;
  if (!rawTarget) return "";

  const isUsingInstagramFallback = !override && !site && Boolean(ig);
  const looksLikeBareHandle = !/^https?:\/\//i.test(rawTarget) && !rawTarget.includes(".");
  const isInstagramUrl = /instagram\.com\//i.test(rawTarget);

  if (rawTarget.startsWith("@") || isUsingInstagramFallback || looksLikeBareHandle || isInstagramUrl) {
    const cleanHandle = rawTarget
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
      .replace(/^@+/, "")
      .split(/[/?#]/)[0]
      .trim();
    return cleanHandle ? `https://www.instagram.com/${cleanHandle}/` : "";
  }

  if (!rawTarget.startsWith("http://") && !rawTarget.startsWith("https://")) {
    return `https://${rawTarget}`;
  }
  return rawTarget;
}

export const QUICK_CATEGORIES = [
  {
    id: "events",
    label: "Eventos, Shows e Ingressos",
    niche: "events",
    icon: Ticket,
    description: "Festas, baladas, congressos, feiras e bilheteria de ingressos",
  },
  {
    id: "turismo",
    label: "Viagens e Turismo",
    niche: "tourism",
    icon: Plane,
    description: "Agências, passeios, excursões, roteiros e experiências locais",
  },
  {
    id: "gastronomia",
    label: "Restaurantes e Gastronomia",
    niche: "gastronomy",
    icon: Utensils,
    description: "Bares, hamburguerias, restaurantes, pizzarias e delivery",
  },
  {
    id: "servicos",
    label: "Prestação de Serviços",
    niche: "services",
    icon: Wrench,
    description: "Advocacia, consultorias, reformas, oficinas, estética e suporte",
  },
  {
    id: "hospedagem",
    label: "Pousadas e Hospedagem",
    niche: "tourism",
    icon: Hotel,
    description: "Pousadas, chalés, hotéis e aluguel de imóveis por temporada",
  },
  {
    id: "equipamentos",
    label: "Aluguel de Equipamentos e Eventos",
    niche: "rental_events",
    icon: Package,
    description: "Locação de som, iluminação, palcos, geradores e tendas",
  },
  {
    id: "comercio",
    label: "Comércio e Varejo",
    niche: "retail",
    icon: ShoppingBag,
    description: "Lojas de roupas, calçados, eletrônicos e utilidades",
  },
  {
    id: "salao",
    label: "Salão e Estética",
    niche: "beauty_salon",
    icon: Scissors,
    description: "Agenda de cadeiras, comandas, comissões e pacotes de beleza",
  },
  {
    id: "barbearia",
    label: "Barbearia & Grooming",
    niche: "barbershop",
    icon: Scissors,
    description: "Agendamento por barbeiro, assinaturas de clube e comissões",
  },
  {
    id: "clinica",
    label: "Clínicas, Saúde & Bem-Estar",
    niche: "healthcare",
    icon: HeartPulse,
    description: "Consultórios médicos, odontologia, psicologia, fisioterapia e vet",
  },
  {
    id: "oficina",
    label: "Oficina, Estética Auto & Veículos",
    niche: "automotive",
    icon: Car,
    description: "Ordens de serviço (OS), check-in por placa, peças e revenda",
  },
  {
    id: "contabilidade",
    label: "Contabilidade & Consultoria",
    niche: "accounting",
    icon: Calculator,
    description: "Guias fiscais, OS de rotinas, honorários e certificados",
  },
  {
    id: "advocacia",
    label: "Advocacia & Escritório Jurídico",
    niche: "law_firm",
    icon: Scale,
    description: "Prazos, audiências, contratos digitais e cobrança de honorários",
  },
  {
    id: "outros",
    label: "Outros Negócios Locais",
    niche: "retail",
    icon: Building2,
    description: "Demais ramos comerciais e prestadores autônomos",
  },
];

export interface FastCompanyOnboardingProps {
  userId?: string;
  requireTitularAuth?: boolean;
  initialTitular?: {
    fullName?: string;
    cpf?: string;
    birthDate?: string;
    phone?: string;
    email?: string;
  };
  initialVertical?: string;
  initialSegment?: string;
  initialSku?: string;
  initialPhone?: string;
  initialEmail?: string;
  onSuccess?: (storeId: string) => void;
}

import { resolveCategoryFromCnae } from "@/lib/niches/cnae-niche-mapper";
export { resolveCategoryFromCnae };

function resolveInitialQuickCategory(vertical?: string, segment?: string): string {
  const byVertical: Record<string, string> = {
    turis: "turismo",
    tableway: "gastronomia",
    wowbook: "salao",
    passhub: "events",
    lexcloud: "advocacia",
    autocenter: "oficina",
    varejo: "comercio",
    talentlink: "servicos",
    signflow: "servicos",
    omnipage: "servicos",
    talk: "servicos",
    imobiliaria: "servicos",
  };
  if (vertical && byVertical[vertical.toLowerCase()]) {
    return byVertical[vertical.toLowerCase()];
  }
  if (segment) {
    const match = QUICK_CATEGORIES.find((c) => c.niche === segment || c.id === segment);
    if (match) return match.id;
  }
  return "events";
}

export function FastCompanyOnboarding({
  userId,
  requireTitularAuth = false,
  initialTitular,
  initialVertical,
  initialSegment,
  initialSku,
  initialPhone,
  initialEmail,
  onSuccess,
}: FastCompanyOnboardingProps = {}) {
  const navigate = useNavigate();

  const { location: masterLoc } = useMasterLocation();
  const detectedCity = masterLoc?.city && masterLoc.city.toLowerCase() !== "global" ? masterLoc.city : "";
  const detectedState = masterLoc?.state || "";

  // 0. Passo 0 — Titular Legal (quando usuário ainda não está logado)
  const [titularAuthenticated, setTitularAuthenticated] = useState<boolean>(
    () => Boolean(userId) || !requireTitularAuth,
  );
  const [titularFullName, setTitularFullName] = useState(initialTitular?.fullName || "");
  const [titularCpf, setTitularCpf] = useState(initialTitular?.cpf ? formatCpf(initialTitular.cpf) : "");
  const [titularBirthDate, setTitularBirthDate] = useState(initialTitular?.birthDate || "");
  const [titularPhone, setTitularPhone] = useState(
    initialTitular?.phone ? formatPhone(initialTitular.phone) : initialPhone ? formatPhone(initialPhone) : "",
  );
  const [titularEmail, setTitularEmail] = useState(initialTitular?.email || initialEmail || "");
  const [titularPassword, setTitularPassword] = useState("");
  const [isAuthenticatingTitular, setIsAuthenticatingTitular] = useState(false);

  // 1. Identificação Básica
  const [name, setName] = useState("");
  const [corporateName, setCorporateName] = useState("");
  const [cnpj, setCnpj] = useState("");

  // 2. Segmento & Nicho
  const [category, setCategory] = useState(() =>
    resolveInitialQuickCategory(initialVertical, initialSegment),
  );

  // 3. Localização Estruturada Completa (100% Conectada)
  const [cep, setCep] = useState("");
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [complement, setComplement] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState(detectedCity);
  const [state, setState] = useState(detectedState);
  const [latitude, setLatitude] = useState<number | undefined>(masterLoc.lat || undefined);
  const [longitude, setLongitude] = useState<number | undefined>(masterLoc.lng || undefined);
  const [referencePoint, setReferencePoint] = useState("");
  const [moodboardStyle, setMoodboardStyle] = useState<
    "minimal_apple" | "luxury_editorial" | "vibrant_local" | "corporate_trust"
  >("minimal_apple");
  const [moodboardImages, setMoodboardImages] = useState<string[]>([]);
  const [isAnalyzingMoodboard, setIsAnalyzingMoodboard] = useState(false);
  const [moodboardInsight, setMoodboardInsight] = useState<string>("");
  const [competitorInput, setCompetitorInput] = useState("");
  const [competitors, setCompetitors] = useState<string[]>([]);
  const [additionalLocations, setAdditionalLocations] = useState<OnboardingAdditionalLocation[]>([]);
  const [operationalModel, setOperationalModel] = useState<OnboardingOperationalModel>("single");
  const [defaultPartnerPct, setDefaultPartnerPct] = useState<number>(70);
  const [rooms, setRooms] = useState<OnboardingRoomItem[]>([]);
  const [teamMembers, setTeamMembers] = useState<OnboardingTeamMemberItem[]>([]);
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [detectedPixSource, setDetectedPixSource] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState<OnboardingPaymentConfigState>({
    acceptedMethods: ["pix", "credit_card"],
    pixKey: "",
    pixKeyType: "cpf_cnpj",
    maxInstallments: 6,
    pixDiscountPct: 0,
    gatewayProvider: "waesy_integrated",
  });
  const [channelsConfig, setChannelsConfig] = useState<OnboardingChannelsConfigState>({
    enableWhatsapp: true,
    enableInstagram: true,
    enableEmail: true,
  });
  const [generatedMagicLinks, setGeneratedMagicLinks] = useState<
    Array<{
      fullName: string;
      email: string;
      phone?: string | null;
      role: string;
      magicLinkUrl: string;
      expiresAt: string;
    }>
  >([]);

  // Briefing Estratégico Completo + Viabilidade Local
  const [teamSize, setTeamSize] = useState<string>("2 a 5 pessoas");
  const [monthlyVolumeBand, setMonthlyVolumeBand] = useState<string>("Até R$ 15 mil/mês");
  const [primaryGoals, setPrimaryGoals] = useState<string[]>([
    "Atrair novos clientes",
    "Automatizar atendimento no WhatsApp",
  ]);
  const [targetAudience, setTargetAudience] = useState("");
  const [averageTicket, setAverageTicket] = useState("");
  const [differentiators, setDifferentiators] = useState("");
  const [mainBottleneck, setMainBottleneck] = useState("");
  const [isLoadingViability, setIsLoadingViability] = useState(false);
  const [viabilityData, setViabilityData] = useState<{
    city: string;
    state: string;
    population: number;
    populationFormatted: string;
    gdpFormatted: string;
    perCapitaGdpEstimatedBrl: number;
    localDirectoryCount: number;
    mappedCompetitorsCount: number;
    source: string;
    summary: string;
    opportunities: string[];
  } | null>(null);

  // Plano & Checkout Zero-Trust
  const [selectedPlan, setSelectedPlan] = useState<StorePlanTier>("free");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "credit_card" | "trial">("pix");
  const [adminTrialDays, setAdminTrialDays] = useState<number>(0);
  const [planModulesByTier, setPlanModulesByTier] = useState<
    Partial<Record<StorePlanTier, Array<{ id: string; name: string; tagline: string }>>>
  >({});
  const [showAllStages, setShowAllStages] = useState<boolean>(false);
  const [checkoutResult, setCheckoutResult] = useState<{
    storeId: string;
    invoiceId: string | null;
    amountCents: number;
    pixQrCode: string | null;
    pixCopyPaste: string | null;
    paymentUrl: string | null;
    gatewayMessage?: string | null;
  } | null>(null);
  const [submitCnpjError, setSubmitCnpjError] = useState<string | null>(null);
  const [existingOwnedStore, setExistingOwnedStore] = useState<{ id: string; name: string } | null>(null);
  const checkoutPanelRef = useRef<HTMLDivElement | null>(null);
  const cnpjInputRef = useRef<HTMLInputElement | null>(null);
  const [activeStageAnchor, setActiveStageAnchor] = useState<1 | 2 | 3 | 4 | 5>(1);

  useEffect(() => {
    if (checkoutResult) {
      requestAnimationFrame(() => {
        checkoutPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [checkoutResult]);

  // 4. Canais de Atendimento & Bio
  const [phone, setPhone] = useState(initialPhone || "");
  const [email, setEmail] = useState(initialEmail || "");
  const [bio, setBio] = useState("");
  const [website, setWebsite] = useState("");
  const [instagram, setInstagram] = useState("");

  // 5. Identidade Visual & BrandKit
  const [logoUrl, setLogoUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [tagline, setTagline] = useState("");
  const [brandVoice, setBrandVoice] = useState("Consultivo, claro e confiável");
  const [brandColors, setBrandColors] = useState<{ primary: string; secondary: string; accent: string }>({
    primary: "",
    secondary: "",
    accent: "",
  });
  const [brandTypography, setBrandTypography] = useState<{ heading: string; body: string }>({
    heading: "Inter",
    body: "Inter",
  });
  const [extractedProducts, setExtractedProducts] = useState<
    Array<{ name: string; description: string; price_cents: number; category?: string; selected: boolean }>
  >([]);
  const [mobileTab, setMobileTab] = useState<"form" | "preview">("form");

  // 6. App Oficial Padronizado & Marketplace
  const resolveDefaultTemplate = (catId: string): BrandedAppTemplateId => {
    if (catId === "turismo" || catId === "hoteis" || catId === "hospedagem") return "tourism_cvc";
    if (catId === "gastronomia" || catId === "delivery" || catId === "mercado") return "delivery_ifood";
    if (catId === "events") return "events_sympla";
    if (
      catId === "salao" ||
      catId === "barbearia" ||
      catId === "clinica" ||
      catId === "servicos" ||
      catId === "oficina" ||
      catId === "contabilidade" ||
      catId === "advocacia"
    ) {
      return "services_agenda";
    }
    if (catId === "comercio") return "ecommerce_retail";
    return "standard_catalog";
  };
  const [activateBrandedApp, setActivateBrandedApp] = useState(true);
  const isStandaloneVertical = Boolean(
    initialVertical && initialVertical.toLowerCase() !== "waesy" && initialVertical.toLowerCase() !== "waesy_studio"
  );
  const [waesyMarketplaceEnabled, setWaesyMarketplaceEnabled] = useState(!isStandaloneVertical);
  const [appTemplateId, setAppTemplateId] = useState<BrandedAppTemplateId>(() =>
    resolveDefaultTemplate(resolveInitialQuickCategory(initialVertical, initialSegment)),
  );
  const [enableApiQuoter, setEnableApiQuoter] = useState(true);
  const [enableCorporateTravel, setEnableCorporateTravel] = useState(true);
  const [corporateAppUrl, setCorporateAppUrl] = useState("");

  useEffect(() => {
    setAppTemplateId(resolveDefaultTemplate(category));
  }, [category]);

  // Estados de Controle & IA
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [isExtractingAi, setIsExtractingAi] = useState(false);
  const [aiResult, setAiResult] = useState<MagicOnboardingResult | null>(null);
  const [aiJobId, setAiJobId] = useState<string | null>(null);
  const [showAiDisplay, setShowAiDisplay] = useState(false);
  const [aiLiveLogs, setAiLiveLogs] = useState<OnboardingLiveLog[]>([]);
  const [aiLiveScreenshots, setAiLiveScreenshots] = useState<OnboardingEvidenceScreenshot[]>([]);
  const [aiLiveProgress, setAiLiveProgress] = useState(0);
  const [aiActiveSquad, setAiActiveSquad] = useState("crawl");
  const [aiCompletedSquads, setAiCompletedSquads] = useState<string[]>([]);
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null);
  const [aiLiveViewerUrl, setAiLiveViewerUrl] = useState<string | null>(null);
  const [aiCurrentBrowsingUrl, setAiCurrentBrowsingUrl] = useState<string | null>(null);
  const [aiApplied, setAiApplied] = useState(false);

  const {
    isSearchingCnpj,
    isSearchingCep,
    detectedCnae,
    cnpjError,
    cepError,
    triggerCnpjLookup,
    triggerCepLookup,
    maybeAutoLookupCnpj,
    maybeAutoLookupCep,
  } = useCompanyAutofill({
    onCnpjSuccess: (data) => {
      if (data.tradeName || data.corporateName) setName(data.tradeName || data.corporateName || "");
      if (data.corporateName) setCorporateName(data.corporateName);
      if (data.phone) setPhone(data.phone);
      if (data.email) setEmail(data.email);
      if (data.street) setStreet(data.street);
      if (data.number) setNumber(data.number);
      if (data.complement) setComplement(data.complement);
      if (data.neighborhood) setNeighborhood(data.neighborhood);
      if (data.city) setCity(data.city);
      if (data.state) setState(data.state);
      if (data.cep) setCep(data.cep);
      if (data.latitude && data.longitude) {
        setLatitude(data.latitude);
        setLongitude(data.longitude);
      }
      if (data.quickCategory) setCategory(data.quickCategory);
    },
    onCepSuccess: (data) => {
      if (data.street) setStreet(data.street);
      if (data.neighborhood) setNeighborhood(data.neighborhood);
      if (data.city) setCity(data.city);
      if (data.state) setState(data.state);
      setCep(data.cep);
      // Não sobrescreve coordenada exata da rua com centroide de CEP genérico (ex: 89900-000)
      if (data.latitude && data.longitude && (data.street || !street.trim())) {
        setLatitude(data.latitude);
        setLongitude(data.longitude);
      }
    },
  });

  const handleLookupCep = (inputCep?: string) => triggerCepLookup(inputCep || cep);
  const handleLookupCnpj = () => triggerCnpjLookup(cnpj);

  const resolvedExtractionTarget = resolveExtractionTargetUrl(website, instagram);

  // Disparo do Motor de Extração com IA (Firecrawl + Steel)
  const handleStartAiExtraction = async (targetUrlOverride?: string) => {
    const formattedUrl = resolveExtractionTargetUrl(website, instagram, targetUrlOverride);
    if (!formattedUrl) {
      toast.error("Informe a URL do site ou perfil do Instagram.");
      return;
    }
    setAiResult(null);
    setAiErrorMessage(null);
    setAiLiveLogs([]);
    setAiLiveScreenshots([]);
    setAiLiveProgress(0);
    setAiActiveSquad("crawl");
    setAiCompletedSquads([]);
    setAiLiveViewerUrl(null);
    setAiCurrentBrowsingUrl(formattedUrl);
    setAiApplied(false);
    setIsExtractingAi(true);

    let pollInterval: ReturnType<typeof setInterval> | null = null;

    try {
      toast.loading("Verificando provedor de IA e iniciando extração...", { id: "ai-extract" });

      // 1. Pré-flight real: valida chave de IA ativa ANTES de abrir o terminal de extração
      const { jobId } = await startMagicOnboardingJob({
        data: {
          url: formattedUrl,
          company_name_hint: name || undefined,
          city_hint: city || undefined,
          state_hint: state || undefined,
          instagram_hint: instagram || undefined,
        },
      });

      setAiJobId(jobId);
      setShowAiDisplay(true);
      setAiLiveProgress(5);
      toast.loading("Extraindo site, prints e montando seu BrandKit ao vivo...", { id: "ai-extract" });

      // 2. Polling real no banco (ai_async_jobs) para exibir logs, prints e recuperar se a conexão HTTP oscilar
      let resolvedByPoll = false;
      pollInterval = setInterval(async () => {
        try {
          const job = await getOnboardingJobStatus({ data: { jobId } });
          if (typeof job?.progress_percent === "number") {
            setAiLiveProgress(job.progress_percent);
          }
          const jobResult = job?.result as any;
          const liveState = jobResult?.live_state as OnboardingLiveState | undefined;
          if (liveState) {
            if (Array.isArray(liveState.logs)) setAiLiveLogs(liveState.logs);
            if (Array.isArray(liveState.screenshots)) setAiLiveScreenshots(liveState.screenshots);
            if (liveState.active_squad) setAiActiveSquad(liveState.active_squad);
            if (Array.isArray(liveState.completed_squads)) setAiCompletedSquads(liveState.completed_squads);
            if (liveState.live_viewer_url) setAiLiveViewerUrl(liveState.live_viewer_url);
            if (liveState.current_browsing_url) setAiCurrentBrowsingUrl(liveState.current_browsing_url);
            if (liveState.partial_result) {
              const p = liveState.partial_result;
              if (p.company_name) setName((prev) => prev || p.company_name!);
              if (p.bio) setBio((prev) => prev || p.bio!);
              if (p.logo_url) setLogoUrl((prev) => prev || p.logo_url!);
              if (p.cover_url) setBannerUrl((prev) => prev || p.cover_url!);
              if (p.instagram_url) {
                const igHandle = p.instagram_url.split("instagram.com/")[1]?.split("/")[0]?.split("?")[0];
                if (igHandle) setInstagram((prev) => prev || `@${igHandle}`);
              }
              if (p.contact?.whatsapp || p.contact?.phone) {
                const rawPhone = p.contact.whatsapp || p.contact.phone || "";
                if (rawPhone) setPhone((prev) => prev || formatPhone(rawPhone));
              }
              if (p.contact?.email) setEmail((prev) => prev || p.contact!.email!);
              if (p.contact?.address) setStreet((prev) => prev || p.contact!.address!);
              if (p.contact?.city) setCity((prev) => prev || p.contact!.city!);
              if (p.contact?.state) setState((prev) => prev || p.contact!.state!);
              if (p.contact?.cep) setCep((prev) => prev || formatCep(p.contact!.cep!));
              if (p.contact?.cnpj) setCnpj((prev) => prev || formatCnpj(p.contact!.cnpj!));
              if (p.theme_colors?.primary || p.theme_colors?.secondary || p.theme_colors?.accent) {
                setBrandColors((prev) => ({
                  primary: prev.primary || p.theme_colors?.primary || "",
                  secondary: prev.secondary || p.theme_colors?.secondary || "",
                  accent: prev.accent || p.theme_colors?.accent || "",
                }));
              }
            }
          }
          if (job?.status === "completed" && jobResult?.consolidated && !resolvedByPoll) {
            resolvedByPoll = true;
            if (pollInterval) clearInterval(pollInterval);
            const c = jobResult.consolidated;
            const recovered: MagicOnboardingResult = {
              job_id: jobId,
              company_name: c.company_name || "",
              category: c.category || "",
              bio: c.bio || "",
              tagline: c.tagline || "",
              brand_voice: c.brand_dna?.tone_of_voice || "",
              logo_url: c.logo_url || null,
              cover_url: c.cover_url || null,
              instagram_url: c.evidence_summary?.sources_used?.find((u: string) => u.includes("instagram.com")) || null,
              live_viewer_url: liveState?.live_viewer_url || null,
              screenshots: liveState?.screenshots || [],
              captured_posts: c.captured_posts || [],
              logs: liveState?.logs || [],
              contact: c.contact || {},
              suggested_products: c.suggested_products || [],
              theme_colors: {
                primary: c.brand_kit?.primary_color,
                secondary: c.brand_kit?.secondary_color,
                accent: c.brand_kit?.accent_color,
              },
              brand_dna: {
                archetype: c.brand_dna?.archetype || "",
                tone_of_voice: c.brand_dna?.tone_of_voice || "",
                tone_adjectives: c.brand_dna?.tone_adjectives,
                content_pillars: c.brand_dna?.content_pillars,
                do_words: c.brand_dna?.do_words,
                dont_words: c.brand_dna?.forbidden_words,
                positioning_statement: c.brand_dna?.positioning_statement,
                value_proposition: c.brand_dna?.value_proposition,
                seven_sins_triggers: c.brand_dna?.seven_sins_triggers || {},
              },
              briefing: {
                title: c.briefing?.title || "",
                swot_strengths: c.briefing?.swot_strengths || [],
                swot_opportunities: c.briefing?.swot_opportunities || [],
              },
              products_created_count: jobResult.products_created_count || 0,
            };
            setAiResult(recovered);
            setAiLiveProgress(100);
            handleApplyAiResult(recovered, { overwrite: false });
            setIsExtractingAi(false);
            toast.success("Dados, prints e BrandKit aplicados automaticamente!", { id: "ai-extract" });
          } else if (job?.status === "failed") {
            if (pollInterval) clearInterval(pollInterval);
            const failMsg = job.error_message || "Falha na extração de dados.";
            setAiErrorMessage(failMsg);
            setIsExtractingAi(false);
            toast.error(failMsg, { id: "ai-extract" });
          }
        } catch {
          // Ignora falha transitória de polling
        }
      }, 1200);

      // 3. Executa o pipeline real (Site + Instagram + Google Meu Negócio + Prints + Concílio de IAs)
      const res = await runMagicOnboardingJob({
        data: {
          jobId,
          url: formattedUrl,
          company_name_hint: name || undefined,
          city_hint: city || undefined,
          state_hint: state || undefined,
          instagram_hint: instagram || undefined,
        },
      });

      if (res?.result && !resolvedByPoll) {
        resolvedByPoll = true;
        setAiResult(res.result);
        setAiLiveProgress(100);
        if (res.result.logs) setAiLiveLogs(res.result.logs);
        if (res.result.screenshots) setAiLiveScreenshots(res.result.screenshots);
        if (res.result.job_id) {
          setAiJobId(res.result.job_id);
        }
        handleApplyAiResult(res.result, { overwrite: false });
        toast.success("Dados, prints e BrandKit aplicados automaticamente!", { id: "ai-extract" });
      } else if (res && res.success === false && !resolvedByPoll) {
        throw new Error(res.message || "Falha na extração de dados.");
      }
    } catch (err: any) {
      const msg = err?.message || "Falha na extração de dados.";
      setAiErrorMessage(msg);
      toast.error(msg, { id: "ai-extract" });
    } finally {
      if (pollInterval) clearInterval(pollInterval);
      setIsExtractingAi(false);
    }
  };

  const handleApplyAiResult = (extracted: MagicOnboardingResult, opts?: { overwrite?: boolean }) => {
    const overwrite = opts?.overwrite === true;
    const applyStr = (
      setter: React.Dispatch<React.SetStateAction<string>>,
      val?: string | null
    ) => {
      if (!val || !val.trim()) return;
      setter((prev) => (overwrite || !prev.trim() ? val : prev));
    };

    applyStr(setName, extracted.company_name);
    applyStr(setBio, extracted.bio);
    applyStr(setTagline, extracted.tagline);
    if (extracted.contact?.whatsapp || extracted.contact?.phone) {
      const formatted = formatPhone(extracted.contact.whatsapp || extracted.contact.phone || "");
      applyStr(setPhone, formatted);
    }
    applyStr(setEmail, extracted.contact?.email);
    applyStr(setCity, extracted.contact?.city);
    applyStr(setState, extracted.contact?.state);
    applyStr(setStreet, extracted.contact?.address);

    if (extracted.category) {
      const match = QUICK_CATEGORIES.find(
        (c) => c.id === extracted.category || c.label.toLowerCase().includes(extracted.category.toLowerCase())
      );
      if (match) setCategory(match.id);
    }

    if (extracted.instagram_url) {
      const igHandle = extracted.instagram_url.split("instagram.com/")[1]?.split("/")[0]?.split("?")[0];
      if (igHandle) applyStr(setInstagram, `@${igHandle}`);
    }
    applyStr(setLogoUrl, extracted.logo_url);
    applyStr(setBannerUrl, extracted.cover_url);

    if (extracted.theme_colors) {
      const isValidHex = (c?: string) => Boolean(c && /^#[0-9a-fA-F]{3,8}$/.test(c));
      setBrandColors((prev) => ({
        primary: (overwrite || !prev.primary) && isValidHex(extracted.theme_colors?.primary) ? extracted.theme_colors!.primary! : prev.primary,
        secondary: (overwrite || !prev.secondary) && isValidHex(extracted.theme_colors?.secondary) ? extracted.theme_colors!.secondary! : prev.secondary,
        accent: (overwrite || !prev.accent) && isValidHex(extracted.theme_colors?.accent) ? extracted.theme_colors!.accent! : prev.accent,
      }));
    }

    if (Array.isArray(extracted.suggested_products) && extracted.suggested_products.length > 0) {
      setExtractedProducts((prev) =>
        overwrite || prev.length === 0
          ? extracted.suggested_products.map((p) => ({
              name: p.name,
              description: p.description || p.name,
              price_cents: Number(p.price_cents || 0),
              category: p.category,
              selected: true,
            }))
          : prev
      );
    }

    if (extracted.detected_payment?.pix_key || extracted.detected_payment?.payment_methods?.length) {
      setPaymentConfig((prev) => ({
        ...prev,
        pixKey: (overwrite || !prev.pixKey) && extracted.detected_payment?.pix_key
          ? extracted.detected_payment.pix_key
          : prev.pixKey,
        acceptedMethods: extracted.detected_payment?.payment_methods?.length
          ? Array.from(new Set([...prev.acceptedMethods, ...extracted.detected_payment.payment_methods]))
          : prev.acceptedMethods,
      }));
      if (extracted.detected_payment?.pix_key) {
        setDetectedPixSource(true);
      }
    }

    setAiApplied(true);
    if (overwrite) {
      toast.success("Identidade reaplicada ao formulário.");
    }
  };

  // Passo 0 — Autenticação / Cadastro Civil do Titular Legal (CPF Mod11 + 18+)
  const handleAuthenticateTitular = async (e: React.FormEvent) => {
    e.preventDefault();
    if (titularFullName.trim().length < 5) {
      toast.error("Informe o nome completo do titular legal.");
      return;
    }
    const cleanCpf = cleanDocument(titularCpf);
    if (!validateCpfMod11(cleanCpf)) {
      toast.error("CPF inválido pelo cálculo verificador da Receita Federal.");
      return;
    }
    if (!titularBirthDate) {
      toast.error("Informe a data de nascimento do titular (mínimo 18 anos).");
      return;
    }
    if (cleanDocument(titularPhone).length < 10) {
      toast.error("Informe o WhatsApp do titular legal.");
      return;
    }
    if (!titularEmail.includes("@")) {
      toast.error("Informe um e-mail corporativo válido.");
      return;
    }
    if (titularPassword.length < 8) {
      toast.error("A senha deve ter no mínimo 8 caracteres.");
      return;
    }

    setIsAuthenticatingTitular(true);
    try {
      const res = await ensureEnterpriseTitularSessionFn({
        data: {
          fullName: titularFullName.trim(),
          cpf: cleanCpf,
          birthDate: titularBirthDate,
          phone: titularPhone.trim(),
          email: titularEmail.trim(),
          password: titularPassword,
        },
      });
      if (res.session?.access_token && res.session?.refresh_token) {
        await syncSessionToCookies({
          data: {
            access_token: res.session.access_token,
            refresh_token: res.session.refresh_token,
          },
        });
      }
      if (!phone.trim()) setPhone(titularPhone);
      if (!email.trim()) setEmail(titularEmail);
      setTitularAuthenticated(true);
      toast.success("Titular legal validado! Continue para os dados da empresa.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível validar o titular legal.");
    } finally {
      setIsAuthenticatingTitular(false);
    }
  };

  // Análise Multimodal do Moodboard + Site (IA Vision)
  const handleRunMoodboardAnalysis = async () => {
    setIsAnalyzingMoodboard(true);
    try {
      const selectedCatObj = QUICK_CATEGORIES.find((c) => c.id === category) || QUICK_CATEGORIES[0];
      const res = await analyzeOnboardingMoodboardFn({
        data: {
          companyName: name.trim() || undefined,
          niche: selectedCatObj.niche,
          website: website.trim() || undefined,
          images: moodboardImages,
          currentStyle: moodboardStyle,
        },
      });
      if (res) {
        setMoodboardStyle(res.suggestedStyle);
        setBrandColors({
          primary: res.colors.primary,
          secondary: res.colors.secondary,
          accent: res.colors.accent,
        });
        setBrandTypography({
          heading: res.typography.heading,
          body: res.typography.body,
        });
        if (res.toneOfVoice) setBrandVoice(res.toneOfVoice);
        if (res.creativeDirection) setMoodboardInsight(res.creativeDirection);
        toast.success("Paleta, tipografia e direção criativa geradas a partir do Moodboard!");
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao analisar Moodboard.");
    } finally {
      setIsAnalyzingMoodboard(false);
    }
  };

  // Estudo de Viabilidade Local Automático (IBGE Censo 2022 + Concorrência Local)
  const handleLoadViabilityPreview = async (silent = false) => {
    const targetCity = city.trim();
    if (!targetCity) return;
    setIsLoadingViability(true);
    try {
      const selectedCatObj = QUICK_CATEGORIES.find((c) => c.id === category) || QUICK_CATEGORIES[0];
      const res = await getOnboardingViabilityPreviewFn({
        data: {
          city: targetCity,
          state: state.trim(),
          niche: selectedCatObj.niche,
          competitors: competitors.slice(0, 3),
        },
      });
      if (res?.summary) {
        setViabilityData({
          city: String(res.city || targetCity),
          state: String(res.state || state || "SC"),
          population: Number(res.population || 0),
          populationFormatted: String(res.populationFormatted || "0"),
          gdpFormatted: String(res.gdpFormatted || "N/D"),
          perCapitaGdpEstimatedBrl: Number(res.perCapitaGdpEstimatedBrl || 0),
          localDirectoryCount: Number(res.localDirectoryCount || 0),
          mappedCompetitorsCount: Number(res.mappedCompetitorsCount || 0),
          source: String(res.source || "IBGE Censo 2022"),
          summary: res.summary,
          opportunities: Array.isArray(res.opportunities) ? res.opportunities : [],
        });
        if (!silent) {
          toast.success(`Estudo de viabilidade atualizado para ${res.city || targetCity}/${res.state || state}.`);
        }
      }
    } catch {
      // Falha silenciosa em background
    } finally {
      setIsLoadingViability(false);
    }
  };

  useEffect(() => {
    let active = true;
    const selectedCatObj = QUICK_CATEGORIES.find((c) => c.id === category) || QUICK_CATEGORIES[0];
    getOnboardingPlanCatalogFn({ data: { niche: selectedCatObj.niche } })
      .then((res) => {
        if (!active || !res) return;
        setAdminTrialDays(Number(res.adminTrialDays || 0));
        if (Number(res.adminTrialDays || 0) <= 0 && paymentMethod === "trial") {
          setPaymentMethod("pix");
        }
        const byTier: Partial<Record<StorePlanTier, Array<{ id: string; name: string; tagline: string }>>> = {};
        for (const p of res.plans || []) {
          byTier[p.tier] = p.applicableModules || [];
        }
        setPlanModulesByTier(byTier);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [category]);

  useEffect(() => {
    if (!city.trim()) return;
    const timer = setTimeout(() => {
      void handleLoadViabilityPreview(true);
    }, 450);
    return () => clearTimeout(timer);
  }, [city, state, category, competitors.length]);

  const handleAdvanceStage = (nextStage: 1 | 2 | 3 | 4 | 5) => {
    if (activeStageAnchor === 1 && nextStage > 1) {
      if (isSubmitting || checkoutResult) return;
    setSubmitCnpjError(null);
    setExistingOwnedStore(null);

    if (!name.trim()) {
        toast.error("Informe o Nome Fantasia da empresa para avançar.");
        return;
      }
      if (!phone.trim()) {
        toast.error("Informe o WhatsApp comercial da empresa para avançar.");
        return;
      }
      if (!city.trim()) {
        toast.error("Informe a cidade de atuação da empresa para avançar.");
        return;
      }
    }
    setActiveStageAnchor(nextStage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // Submissão Segura com Garantia de Alternância de Tenant
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || checkoutResult) return;
    setSubmitCnpjError(null);
    setExistingOwnedStore(null);

    if (!name.trim()) {
      setActiveStageAnchor(1);
      toast.error("Por favor, informe o nome fantasia da sua empresa.");
      return;
    }
    if (!phone.trim()) {
      setActiveStageAnchor(1);
      toast.error("Por favor, informe o WhatsApp comercial de atendimento.");
      return;
    }
    if (!city.trim()) {
      setActiveStageAnchor(1);
      toast.error("Por favor, informe a cidade de atuação.");
      return;
    }

    setIsSubmitting(true);
    try {
      const fullAddress = street
        ? `${street}, ${number || "S/N"}${neighborhood ? ` - ${neighborhood}` : ""}, ${city} - ${state}`
        : city;

      const selectedCatObj = QUICK_CATEGORIES.find((c) => c.id === category) || QUICK_CATEGORIES[0];
      const nicheSpec = getUnifiedNicheSpec(selectedCatObj.niche);

      const res = await fastRegisterCompany({
        data: {
          name: name.trim(),
          corporateName: corporateName.trim() || name.trim(),
          category,
          niche: selectedCatObj.niche,
          primary_niche_id: nicheSpec.id,
          vertical_sku: initialSku || nicheSpec.defaultVerticalSku,
          brand_origin: initialVertical || undefined,
          phone: phone.trim(),
          email: email.trim() || undefined,
          city: city.trim(),
          state: state.trim(),
          address: fullAddress,
          street: street.trim() || undefined,
          number: number.trim() || undefined,
          complement: complement.trim() || undefined,
          neighborhood: neighborhood.trim() || undefined,
          zip_code: cep.replace(/\D/g, "") || undefined,
          latitude: latitude || undefined,
          longitude: longitude || undefined,
          referencePoint: referencePoint.trim() || undefined,
          moodboardStyle,
          moodboardImages: moodboardImages.length > 0 ? moodboardImages.slice(0, 4) : undefined,
          competitors: competitors.length > 0 ? competitors.slice(0, 3) : undefined,
          briefing: {
            teamSize: teamSize || undefined,
            monthlyVolumeBand: monthlyVolumeBand || undefined,
            primaryGoals: primaryGoals.length > 0 ? primaryGoals : undefined,
            targetAudience: targetAudience.trim() || undefined,
            averageTicket: averageTicket.trim() || undefined,
            differentiators: differentiators.trim() || undefined,
            mainBottleneck: mainBottleneck.trim() || undefined,
            viabilitySnapshot: viabilityData
              ? {
                  city: viabilityData.city,
                  state: viabilityData.state,
                  population: viabilityData.population,
                  populationFormatted: viabilityData.populationFormatted,
                  gdpFormatted: viabilityData.gdpFormatted,
                  perCapitaGdpEstimatedBrl: viabilityData.perCapitaGdpEstimatedBrl,
                  localDirectoryCount: viabilityData.localDirectoryCount,
                  mappedCompetitorsCount: viabilityData.mappedCompetitorsCount,
                  source: viabilityData.source,
                  summary: viabilityData.summary,
                }
              : undefined,
          },
          selectedPlan,
          billingCycle,
          paymentMethod,
          bio: bio.trim() || undefined,
          tagline: tagline.trim() || undefined,
          brandVoice: brandVoice.trim() || undefined,
          logoUrl: logoUrl.trim() || undefined,
          bannerUrl: bannerUrl.trim() || undefined,
          website: website.trim() || undefined,
          instagram: instagram.trim() || undefined,
          cnpj: cnpj.replace(/\D/g, "") || undefined,
          onboardingJobId: aiJobId || undefined,
          brandKitColors:
            brandColors.primary || brandColors.secondary || brandColors.accent
              ? {
                  primary: brandColors.primary || undefined,
                  secondary: brandColors.secondary || undefined,
                  accent: brandColors.accent || undefined,
                }
              : undefined,
          brandTypography: {
            heading: brandTypography.heading || "Inter",
            body: brandTypography.body || "Inter",
          },
          suggestedProducts: extractedProducts
            .filter((p) => p.selected && p.name.trim().length >= 2)
            .map((p) => ({
              name: p.name.trim(),
              description: p.description.trim() || p.name.trim(),
              price_cents: Number(p.price_cents || 0),
              category: p.category,
            })),
          waesy_marketplace_enabled: waesyMarketplaceEnabled,
          activateBrandedApp,
          appTemplateId,
          appNicheFeatures: {
            enableApiQuoter,
            enableCorporateTravel,
            corporateAppUrl: corporateAppUrl.trim() || undefined,
            enableClientPortal: true,
            enableInstallPrompt: true,
          },
          operationalModel,
          condoRules:
            operationalModel === "condo_salon_partner"
              ? {
                  defaultSplitMode: "percentage",
                  defaultPartnerPct,
                  defaultHostPct: Math.max(0, 100 - defaultPartnerPct),
                  perPartnerFeeCents: 0,
                  autoSplitPix: true,
                }
              : undefined,
          rooms: operationalModel === "condo_salon_partner" ? rooms : undefined,
          additionalLocations: additionalLocations.length > 0 ? additionalLocations : undefined,
          teamMembers: teamMembers.length > 0 ? teamMembers : undefined,
          selectedModules: selectedModules.length > 0 ? selectedModules : undefined,
          paymentConfig,
          channelsConfig,
          attribution: collectClientAttribution() as unknown as Record<string, unknown>,
        },
      });

      if (res && res.success === false) {
        const msg =
          res.message ||
          "Este CNPJ já está cadastrado na plataforma. Verifique o número ou acesse sua empresa existente.";
        setActiveStageAnchor(1);
        setSubmitCnpjError(msg);
        if (res.code === "CNPJ_ALREADY_OWNED" && res.storeId) {
          setExistingOwnedStore({
            id: res.storeId,
            name: res.existingStoreName || name.trim() || "Sua empresa",
          });
        }
        toast.error(msg);
        requestAnimationFrame(() => {
          cnpjInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          cnpjInputRef.current?.focus();
        });
        return;
      }

      if (res?.success) {
        const resolvedStore = res.store;
        const resolvedStoreId = resolvedStore?.id || (res as any).storeId;

        // 1. Sincroniza cookies canônicos no cliente e notifica o Workspace
        if (resolvedStoreId) {
          setClientContextCookies({ context: "store", storeId: resolvedStoreId });
          await setTenantContext({ data: { store_id: resolvedStoreId } });
          notifyOnboardingProgressUpdated(resolvedStoreId).catch(() => {});
        }

        // 2. Se plano pago exige checkout (Zero-Trust: conta permanece no piso Free até confirmação)
        if (res.checkout?.required && resolvedStoreId) {
          setCheckoutResult({
            storeId: resolvedStoreId,
            invoiceId: res.checkout.invoiceId,
            amountCents: res.checkout.amountCents,
            pixQrCode: res.checkout.pix?.qrCodeBase64 || null,
            pixCopyPaste: res.checkout.pix?.qrCode || null,
            paymentUrl: res.checkout.checkoutUrl || null,
            gatewayMessage: res.checkout.gatewayMessage || null,
          });
          toast.success(
            "Empresa criada no piso Free! Conclua o pagamento da fatura para liberar os módulos do plano escolhido.",
          );
          if (res.checkout.checkoutUrl && paymentMethod === "credit_card") {
            window.location.href = res.checkout.checkoutUrl;
            return;
          }
          return;
        }

        if (Array.isArray((res as any).generatedMagicLinks) && (res as any).generatedMagicLinks.length > 0) {
          setGeneratedMagicLinks((res as any).generatedMagicLinks);
        }

        toast.success("Empresa cadastrada! Redirecionando para o checklist do seu nicho...");
        if (Array.isArray((res as any).generatedMagicLinks) && (res as any).generatedMagicLinks.length > 0) {
          return;
        }
        if (onSuccess && resolvedStoreId) {
          onSuccess(resolvedStoreId);
        } else {
          window.location.href = resolvedStoreId
            ? `/workspace/onboarding?storeId=${resolvedStoreId}`
            : "/workspace/onboarding";
        }
      }
    } catch (err: any) {
      const rawMsg = String(err?.message || "Erro ao cadastrar empresa.");
      if (rawMsg.includes("stores_cnpj_unique_idx") || rawMsg.toLowerCase().includes("cnpj")) {
        const friendlyMsg =
          "Este CNPJ já está cadastrado em uma loja na plataforma. Altere o CNPJ ou acesse a empresa existente.";
        setActiveStageAnchor(1);
        setSubmitCnpjError(friendlyMsg);
        toast.error(friendlyMsg);
        requestAnimationFrame(() => {
          cnpjInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          cnpjInputRef.current?.focus();
        });
      } else {
        toast.error(rawMsg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedCat = QUICK_CATEGORIES.find((c) => c.id === category) || QUICK_CATEGORIES[0];
  const CatIcon = selectedCat.icon;
  const cleanSlug = generateSlug(name || "sua-empresa");
  const formattedAddressPreview = street
    ? `${street}, ${number || "S/N"}${neighborhood ? ` - ${neighborhood}` : ""}`
    : "";

  return (
    <div className="space-y-4">
      {/* Seletor Mobile (<1024px): Alterna instantaneamente entre Formulário e Prévia do App */}
      <div className="lg:hidden px-4 sm:px-0">
        <div className="grid grid-cols-2 p-1 rounded-xl bg-muted border border-border/80">
          <button
            type="button"
            onClick={() => setMobileTab("form")}
            className={cn(
              "h-11 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              mobileTab === "form"
                ? "bg-background text-foreground border border-border/60"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Building2 className="size-4" />
            <span>Dados da Empresa</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("preview")}
            className={cn(
              "h-11 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              mobileTab === "preview"
                ? "bg-background text-foreground border border-border/60"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Smartphone className="size-4" />
            <span>Prévia do App</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Coluna Esquerda: Formulário Estruturado (7 cols) */}
        <div className={cn("lg:col-span-7 space-y-5", mobileTab === "preview" && "hidden lg:block")}>
          <div className="px-4 sm:px-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-semibold text-foreground tracking-tight">
                  Onboarding Guiado da Empresa
                </h2>
                <p className="text-xs text-muted-foreground">
                  Etapa {activeStageAnchor} de 5 · {selectedCat.label} · {city ? `${city}/${state}` : "Brasil"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllStages((prev) => !prev)}
                className="h-11 min-h-11 px-3 rounded-lg border border-border bg-card text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showAllStages ? "Modo Guiado (1 etapa)" : "Ver Todas as 5 Etapas"}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pb-1">
              {(
                [
                  { id: 1 as const, label: "1. Empresa", anchor: "stage-identificacao" },
                  { id: 2 as const, label: "2. Presença", anchor: "stage-moodboard" },
                  { id: 3 as const, label: "3. Equipe & Dados", anchor: "stage-briefing" },
                  { id: 4 as const, label: "4. Marca & App", anchor: "stage-brandkit" },
                  { id: 5 as const, label: "5. Plano & Ativação", anchor: "stage-plano" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setActiveStageAnchor(st.id);
                    if (showAllStages) {
                      document.getElementById(st.anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                  }}
                  className={cn(
                    "h-11 min-h-11 px-2 rounded-lg text-xs font-semibold border whitespace-nowrap truncate cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    activeStageAnchor === st.id
                      ? "bg-primary text-primary-foreground border-primary"
                      : activeStageAnchor > st.id
                        ? "bg-primary/10 text-foreground border-primary/40"
                        : "bg-card text-muted-foreground border-border hover:text-foreground",
                  )}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* ── PASSO 0 (CONDICIONAL): TITULAR LEGAL & CREDENCIAL CIVIL ── */}
          {!titularAuthenticated && (
            <form
              onSubmit={handleAuthenticateTitular}
              className="p-4 sm:p-6 rounded-2xl bg-card border border-border/80 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-primary" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                    Passo 0. Identificação do Titular Legal (CPF)
                  </h3>
                </div>
                <Badge variant="secondary" className="text-2xs">
                  Obrigatório para não logados
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">Nome Completo do Titular *</label>
                  <Input
                    value={titularFullName}
                    onChange={(e) => setTitularFullName(e.target.value)}
                    placeholder="Nome civil conforme Receita Federal"
                    className="h-11 min-h-11 rounded-xl text-xs"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">CPF do Titular *</label>
                  <Input
                    value={titularCpf}
                    onChange={(e) => setTitularCpf(formatCpf(e.target.value))}
                    placeholder="000.000.000-00"
                    maxLength={14}
                    className="h-11 min-h-11 rounded-xl text-xs font-mono"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">Data de Nascimento (18+) *</label>
                  <Input
                    type="date"
                    value={titularBirthDate}
                    onChange={(e) => setTitularBirthDate(e.target.value)}
                    className="h-11 min-h-11 rounded-xl text-xs"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">WhatsApp do Titular *</label>
                  <Input
                    value={titularPhone}
                    onChange={(e) => setTitularPhone(formatPhone(e.target.value))}
                    placeholder="(49) 99999-9999"
                    className="h-11 min-h-11 rounded-xl text-xs"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">E-mail de Acesso *</label>
                  <Input
                    type="email"
                    value={titularEmail}
                    onChange={(e) => setTitularEmail(e.target.value)}
                    placeholder="voce@suaempresa.com.br"
                    className="h-11 min-h-11 rounded-xl text-xs"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">Senha de Acesso (mín. 8 caracteres) *</label>
                  <Input
                    type="password"
                    value={titularPassword}
                    onChange={(e) => setTitularPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-11 min-h-11 rounded-xl text-xs"
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={isAuthenticatingTitular}
                className="w-full sm:w-auto h-11 min-h-11 px-6 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isAuthenticatingTitular ? (
                  <>
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    <span>Validando Titular...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="size-4" />
                    <span>Validar Titular e Continuar para Etapa 1</span>
                  </>
                )}
              </Button>
            </form>
          )}

          {/* ── CHECKOUT PIX / FATURA DE ATIVAÇÃO (PÓS-CRIAÇÃO EM PLANO PAGO) ── */}
          {checkoutResult && (
            <div ref={checkoutPanelRef} className="p-4 sm:p-6 rounded-2xl bg-card border border-primary/50 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-3">
                <div className="flex items-center gap-2">
                  <QrCode className="size-5 text-primary" />
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Fatura de Ativação Gerada — Plano {STORE_PLANS[selectedPlan].name}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Sua empresa já foi criada no piso Free. Conclua o Pix abaixo para liberar os módulos pagos.
                    </p>
                  </div>
                </div>
                <Badge variant="default" className="text-xs">
                  R$ {(checkoutResult.amountCents / 100).toFixed(2).replace(".", ",")}
                </Badge>
              </div>

              {checkoutResult.pixQrCode && (
                <div className="flex justify-center py-2">
                  <img
                    src={
                      checkoutResult.pixQrCode.startsWith("data:")
                        ? checkoutResult.pixQrCode
                        : `data:image/png;base64,${checkoutResult.pixQrCode}`
                    }
                    alt="QR Code Pix para ativação do plano"
                    className="size-40 rounded-xl border border-border bg-background p-2 object-contain"
                  />
                </div>
              )}

              {checkoutResult.pixCopyPaste ? (
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-foreground">Código Pix Copia e Cola</label>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={checkoutResult.pixCopyPaste}
                      className="h-11 min-h-11 rounded-xl text-xs font-mono"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        navigator.clipboard.writeText(checkoutResult.pixCopyPaste || "");
                        toast.success("Código Pix copiado!");
                      }}
                      className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-1 shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      <Copy className="size-4" />
                      <span>Copiar Pix</span>
                    </Button>
                  </div>
                </div>
              ) : (
                checkoutResult.gatewayMessage && (
                  <p className="text-xs text-muted-foreground rounded-xl bg-muted p-3">
                    {checkoutResult.gatewayMessage}
                  </p>
                )
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  type="button"
                  onClick={() => {
                    window.location.href = `/workspace/onboarding?storeId=${checkoutResult.storeId}`;
                  }}
                  className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  <span>Acessar Checklist do Nicho (/workspace/onboarding)</span>
                  <ArrowRight className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const invParam = checkoutResult.invoiceId ? `&invoice=${checkoutResult.invoiceId}` : "";
                    window.location.href = `/workspace/configuracoes/planos?upgrade=${selectedPlan}&storeId=${checkoutResult.storeId}${invParam}`;
                  }}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Ver Fatura no Workspace
                </Button>
              </div>
            </div>
          )}

        <form onSubmit={handleSubmit} noValidate className="p-3 sm:p-8 rounded-2xl bg-card border border-border/80 space-y-8">
          {/* ════════════════════════════════════════════════════════════════════
              ETAPA 1: IDENTIFICAÇÃO & LOCALIZAÇÃO REAL
             ════════════════════════════════════════════════════════════════════ */}
          <div
            id="stage-identificacao"
            className={cn("space-y-4", !showAllStages && activeStageAnchor !== 1 && "hidden")}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
              <div className="flex items-center gap-2">
                <Building2 className="size-4 text-primary" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Etapa 1. Identificação & Localização Real
                </h3>
              </div>
              {detectedCnae && (
                <Badge variant="outline" className="text-xs font-medium rounded-lg border-primary/30 text-primary bg-primary/5">
                  CNAE {detectedCnae.code}
                </Badge>
              )}
            </div>

            {/* Bloco 1: Identificação Legal & Nicho */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Identificação Legal &amp; Nicho</span>
                <span className="text-2xs text-muted-foreground">Dados cadastrais e contato</span>
              </div>

            {/* CNPJ Opcional com Auto-preenchimento Receita Federal + CNAE */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground flex items-center justify-between gap-2">
                <span>CNPJ (Auto-preenchimento Receita Federal + CNAE)</span>
                <span className="text-2xs font-normal text-muted-foreground">Opcional para MEI/Autônomo</span>
              </label>
              <div className="flex items-center gap-2">
                <Input
                  ref={cnpjInputRef}
                  value={cnpj}
                  onChange={(e) => {
                    const formatted = formatCnpj(e.target.value);
                    setCnpj(formatted);
                    setSubmitCnpjError(null);
                    setExistingOwnedStore(null);
                    maybeAutoLookupCnpj(formatted);
                  }}
                  placeholder="00.000.000/0000-00"
                  className="h-11 min-h-11 rounded-xl text-base md:text-sm font-mono focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  maxLength={18}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleLookupCnpj}
                  disabled={isSearchingCnpj || cleanDocument(cnpj).length !== 14}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold shrink-0 gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                >
                  {isSearchingCnpj ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Search className="size-4" />
                  )}
                  <span>Buscar CNPJ</span>
                </Button>
              </div>
              {(cnpjError || submitCnpjError) && (
                <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 space-y-2">
                  <p className="text-xs text-destructive font-medium">
                    {submitCnpjError || cnpjError}
                  </p>
                  {existingOwnedStore && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        onClick={async () => {
                          setClientContextCookies({ context: "store", storeId: existingOwnedStore.id });
                          await setTenantContext({ data: { store_id: existingOwnedStore.id } }).catch(() => {});
                          window.location.href = `/workspace/onboarding?storeId=${existingOwnedStore.id}`;
                        }}
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        <span>Abrir Empresa ({existingOwnedStore.name})</span>
                        <ArrowRight className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setCnpj("");
                          setSubmitCnpjError(null);
                          setExistingOwnedStore(null);
                          cnpjInputRef.current?.focus();
                        }}
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        Usar Outro CNPJ
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">Nome Fantasia da Empresa *</label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Excelência Tour, Prime Eventos, Restaurante Central..."
                  className="h-11 min-h-11 rounded-xl text-base md:text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">Razão Social (Jurídico)</label>
                <Input
                  value={corporateName}
                  onChange={(e) => setCorporateName(e.target.value)}
                  placeholder="Ex: Excelência Viagens e Turismo LTDA"
                  className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
            </div>

            {/* Segmento Real da Empresa (NUNCA nomes internos de software) */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground">
                Segmento Real de Atuação da Empresa *
              </label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-11 min-h-11 rounded-xl text-sm font-medium bg-background border-border/80 focus-visible:ring-2 focus-visible:ring-ring">
                  <SelectValue placeholder="Selecione o segmento da sua empresa">
                    <span className="flex items-center gap-3 truncate">
                      <CatIcon className="size-4 text-primary shrink-0" />
                      <span className="font-medium text-foreground truncate">{selectedCat.label}</span>
                    </span>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="max-h-80 rounded-xl">
                  {QUICK_CATEGORIES.map((c) => {
                    const Icon = c.icon;
                    return (
                      <SelectItem key={c.id} value={c.id} className="min-h-11 py-2 cursor-pointer">
                        <span className="flex items-center gap-3 text-sm font-medium text-foreground">
                          <Icon className="size-4 text-primary shrink-0" />
                          <span>{c.label}</span>
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Contatos Comerciais */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground flex items-center gap-2">
                  <Phone className="size-4 text-primary" />
                  <span>WhatsApp Comercial *</span>
                </label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(formatPhone(e.target.value))}
                  placeholder="(49) 99999-9999"
                  className="h-11 min-h-11 rounded-xl text-base md:text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">E-mail Comercial</label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="contato@suaempresa.com.br"
                  className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
            </div>
            </div>

            {/* Bloco 2: Localização & Pino no Mapa */}
            <div className="pt-4 border-t border-border/50 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Localização &amp; Pino no Mapa</span>
                <span className="text-2xs text-muted-foreground">Endereço comercial e coordenadas</span>
              </div>

            {/* CEP + Cidade */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-6 space-y-2">
                <label className="text-xs font-semibold text-foreground">CEP Comercial</label>
                <div className="flex items-center gap-2">
                  <Input
                    value={cep}
                    onChange={(e) => {
                      const formatted = formatCep(e.target.value);
                      setCep(formatted);
                      if (formatted.replace(/\D/g, "").length === 8) {
                        handleLookupCep(formatted);
                      }
                    }}
                    placeholder="00000-000"
                    className="h-11 min-h-11 rounded-xl text-base md:text-sm font-mono focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    maxLength={9}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleLookupCep()}
                    disabled={isSearchingCep || cep.replace(/\D/g, "").length !== 8}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold shrink-0 gap-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 cursor-pointer"
                  >
                    {isSearchingCep ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Search className="size-4" />}
                    <span>Buscar CEP</span>
                  </Button>
                </div>
                {cepError && (
                  <p role="alert" className="text-xs text-destructive">
                    {cepError}
                  </p>
                )}
              </div>

              <div className="sm:col-span-6 space-y-2">
                <label className="text-xs font-semibold text-foreground">Cidade de Atuação *</label>
                <CityCombobox
                  value={city && state ? `${city} - ${state}` : city}
                  hideLabel
                  hideNeighborhood
                  hideHelperText
                  onChange={(_formatted, structured) => {
                    if (structured?.city) setCity(structured.city);
                    if (structured?.state) setState(structured.state);
                  }}
                />
              </div>
            </div>

            {/* Logradouro, Número, Complemento, Bairro */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground">Logradouro (Rua, Avenida, Praça)</label>
              <Input
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="Ex: Av. Getúlio Vargas, Rua Marechal Deodoro..."
                className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4 space-y-2">
                <label className="text-xs font-semibold text-foreground">Número *</label>
                <Input
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  placeholder="Ex: 120 ou S/N"
                  className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>

              <div className="sm:col-span-4 space-y-2">
                <label className="text-xs font-semibold text-foreground">Complemento</label>
                <Input
                  value={complement}
                  onChange={(e) => setComplement(e.target.value)}
                  placeholder="Ex: Sala 402, Bloco B"
                  className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>

              <div className="sm:col-span-4 space-y-2">
                <label className="text-xs font-semibold text-foreground">Bairro</label>
                <Input
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder="Ex: Centro, Jardim..."
                  className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
            </div>

            <OnboardingMapPicker
              latitude={latitude}
              longitude={longitude}
              street={street}
              number={number}
              neighborhood={neighborhood}
              city={city}
              state={state}
              cep={cep}
              onCoordinatesChange={(lat, lng) => {
                setLatitude(lat);
                setLongitude(lng);
              }}
              onReverseAddress={(addr) => {
                if (addr.street) setStreet(addr.street);
                if (addr.number) setNumber(addr.number);
                if (addr.neighborhood) setNeighborhood(addr.neighborhood);
                if (addr.city) setCity(addr.city);
                if (addr.state) setState(addr.state);
                if (addr.cep) setCep(addr.cep);
              }}
            />

            <div id="stage-mapa" className="space-y-2">
              <label className="text-xs font-semibold text-foreground">
                Ponto de Referência (Mapa & Chegada)
              </label>
              <Input
                value={referencePoint}
                onChange={(e) => setReferencePoint(e.target.value)}
                placeholder="Ex: Em frente à Praça Central, sala 204 no Edifício Comercial..."
                className="h-11 min-h-11 rounded-xl text-xs"
              />
            </div>

            <OnboardingLocationsSection
              defaultCity={city}
              defaultState={state}
              locations={additionalLocations}
              onChange={setAdditionalLocations}
            />
            </div>

            {!showAllStages && (
              <div className="flex items-center justify-end pt-4 border-t border-border/40">
                <Button
                  type="button"
                  onClick={() => handleAdvanceStage(2)}
                  className="h-11 min-h-11 px-6 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Continuar para Etapa 2 (Presença & Moodboard)</span>
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            )}
          </div>

          {/* ════════════════════════════════════════════════════════════════════
              ETAPA 2: PRESENÇA DIGITAL, CONCORRENTES & MOODBOARD VISUAL
             ════════════════════════════════════════════════════════════════════ */}
          <div
            id="stage-moodboard"
            className={cn(
              "space-y-5",
              showAllStages && "pt-6 border-t border-border/50",
              !showAllStages && activeStageAnchor !== 2 && "hidden",
            )}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
              <div className="flex items-center gap-2">
                <Globe className="size-4 text-primary" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Etapa 2. Presença Digital, Concorrentes & Moodboard Visual
                </h3>
              </div>
              <Badge variant="outline" className="text-2xs">
                Extração Real Steel + Firecrawl
              </Badge>
            </div>

            {/* Site Oficial + @Instagram + Extração Ao Vivo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                  <Globe className="size-3.5 text-primary" />
                  <span>Site Oficial</span>
                </label>
                <Input
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://suaempresa.com.br"
                  className="h-11 min-h-11 rounded-xl text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                  <Instagram className="size-3.5 text-primary" />
                  <span>Instagram Oficial</span>
                </label>
                <Input
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="@suaempresa"
                  className="h-11 min-h-11 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-muted/30 border border-border/60 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 text-xs text-muted-foreground">
                  <Globe className="size-4 text-primary shrink-0" />
                  <span className="truncate">
                    {resolvedExtractionTarget
                      ? `Alvo: ${resolvedExtractionTarget}`
                      : "Informe o Site Oficial ou @Instagram acima para iniciar a extração."}
                  </span>
                </div>
                <Button
                  type="button"
                  onClick={() => handleStartAiExtraction()}
                  disabled={isExtractingAi || !resolvedExtractionTarget}
                  className="w-full sm:w-auto h-11 min-h-11 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 cursor-pointer gap-2"
                >
                  {isExtractingAi ? (
                    <>
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                      <span>Extraindo...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="size-4" />
                      <span>Extrair Site / @Instagram</span>
                    </>
                  )}
                </Button>
              </div>

              {showAiDisplay && (
                <AiLiveExtractionDisplay
                  url={resolvedExtractionTarget}
                  isProcessing={isExtractingAi}
                  progressPercent={aiLiveProgress}
                  logs={aiLiveLogs}
                  screenshots={aiLiveScreenshots}
                  activeSquad={aiActiveSquad}
                  completedSquads={aiCompletedSquads}
                  liveViewerUrl={aiLiveViewerUrl}
                  currentBrowsingUrl={aiCurrentBrowsingUrl}
                  errorMessage={aiErrorMessage}
                  result={aiResult}
                  isApplied={aiApplied}
                  onApplyResult={(r) => handleApplyAiResult(r, { overwrite: true })}
                  onCancel={() => setShowAiDisplay(false)}
                />
              )}
            </div>

            {/* Concorrentes & Inspirações (Até 3 URLs / @handles) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-foreground">
                  Concorrentes & Inspirações (Até 3 URLs ou @handles)
                </label>
                <span className="text-2xs text-muted-foreground font-mono">
                  {competitors.length}/3 mapeados
                </span>
              </div>
              <div className="flex gap-2">
                <Input
                  value={competitorInput}
                  onChange={(e) => setCompetitorInput(e.target.value)}
                  placeholder="Ex: @agenciaconcorrente ou https://referencia.com.br"
                  className="h-11 min-h-11 rounded-xl text-xs"
                  disabled={competitors.length >= 3}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={competitors.length >= 3 || !competitorInput.trim()}
                  onClick={() => {
                    const clean = competitorInput.trim();
                    if (!clean || competitors.length >= 3) return;
                    if (!competitors.includes(clean)) {
                      setCompetitors((prev) => [...prev.slice(0, 2), clean]);
                    }
                    setCompetitorInput("");
                  }}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs shrink-0 cursor-pointer"
                >
                  <Plus className="size-4 mr-1" />
                  Adicionar
                </Button>
              </div>
              {competitors.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {competitors.map((comp) => (
                    <Badge key={comp} variant="secondary" className="gap-1 py-1 px-2 text-xs">
                      <span>{comp}</span>
                      <button
                        type="button"
                        onClick={() => setCompetitors((prev) => prev.filter((c) => c !== comp))}
                        aria-label={`Remover ${comp}`}
                        className="ml-1 text-muted-foreground hover:text-destructive cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            {/* Moodboard da Marca: Estilo Visual + Upload de até 4 imagens de referência + IA Vision */}
            <div className="space-y-3 pt-2 border-t border-border/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-foreground">
                  Moodboard da Marca (Direção Estética & Até 4 Referências Visuais)
                </label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleRunMoodboardAnalysis}
                  disabled={isAnalyzingMoodboard}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  {isAnalyzingMoodboard ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                      <span>Analisando Moodboard...</span>
                    </>
                  ) : (
                    <>
                      <Palette className="size-3.5 text-primary" />
                      <span>Sugerir Paleta & Tipografia com IA</span>
                    </>
                  )}
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: "minimal_apple" as const, label: "Clean & Minimal", desc: "Superfícies claras e limpas" },
                    { id: "luxury_editorial" as const, label: "Editorial Premium", desc: "Tipografia de destaque" },
                    { id: "vibrant_local" as const, label: "Varejo Vibrante", desc: "Conversão e ofertas" },
                    { id: "corporate_trust" as const, label: "Corporativo Sólido", desc: "B2B e institucional" },
                  ] as const
                ).map((mood) => (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() => setMoodboardStyle(mood.id)}
                    className={cn(
                      "p-3 rounded-lg border text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      moodboardStyle === mood.id
                        ? "border-primary bg-primary/5"
                        : "border-border bg-background hover:bg-muted/40",
                    )}
                  >
                    <p className="text-xs font-semibold text-foreground">{mood.label}</p>
                    <p className="text-2xs text-muted-foreground mt-1">{mood.desc}</p>
                  </button>
                ))}
              </div>

              {/* Grade de até 4 imagens/prints de referência do Moodboard */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                {[0, 1, 2, 3].map((slotIdx) => {
                  const imgUrl = moodboardImages[slotIdx] || "";
                  return (
                    <div key={`mood-slot-${slotIdx}`} className="space-y-1">
                      <span className="text-2xs text-muted-foreground block">
                        Referência {slotIdx + 1}
                      </span>
                      <div className="overflow-hidden">
                        <ImageUpload
                          value={imgUrl}
                          onChange={(url) => {
                            if (!url) return;
                            setMoodboardImages((prev) => {
                              const next = [...prev];
                              next[slotIdx] = url;
                              return next.filter(Boolean).slice(0, 4);
                            });
                          }}
                          onRemove={() => {
                            setMoodboardImages((prev) => prev.filter((_, idx) => idx !== slotIdx));
                          }}
                          bucket="covers"
                          aspectPreset="square"
                          variant="minimal"
                          label={`Print ${slotIdx + 1}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {moodboardInsight && (
                <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 text-xs text-foreground">
                  <span className="font-semibold">Direção Criativa IA: </span>
                  <span>{moodboardInsight}</span>
                </div>
              )}
            </div>

            {!showAllStages && (
              <div className="flex items-center justify-between gap-2 pt-4 border-t border-border/40">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleAdvanceStage(1)}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  <ArrowLeft className="size-4" />
                  <span>Voltar</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleAdvanceStage(3)}
                  className="h-11 min-h-11 px-6 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  <span>Continuar para Etapa 3 (Briefing & Viabilidade)</span>
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            )}
          </div>

          {/* ════════════════════════════════════════════════════════════════════
              ETAPA 3: BRIEFING ESTRATÉGICO COMPLETO & ESTUDO DE VIABILIDADE
             ════════════════════════════════════════════════════════════════════ */}
          <div
            id="stage-briefing"
            className={cn(
              "space-y-5",
              showAllStages && "pt-6 border-t border-border/50",
              !showAllStages && activeStageAnchor !== 3 && "hidden",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="size-4 text-primary" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Etapa 3. Briefing Estratégico & Estudo de Viabilidade Local
                </h3>
              </div>
              <Badge variant="outline" className="text-xs">
                {city ? `${city}/${state}` : "Região em análise"} · {selectedCat.label}
              </Badge>
            </div>

            {/* Porte da Equipe & Volume Mensal */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                  <Users className="size-3.5 text-primary" />
                  <span>Porte Atual da Equipe</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {["1 pessoa (Solo)", "2 a 5 pessoas", "6 a 15 pessoas", "16+ pessoas"].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setTeamSize(opt)}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        teamSize === opt
                          ? "border-primary bg-primary/10 text-foreground font-semibold"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                  <Target className="size-3.5 text-primary" />
                  <span>Volume / Faturamento Mensal</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    "Iniciando operação",
                    "Até R$ 15 mil/mês",
                    "R$ 15 mil a R$ 80 mil/mês",
                    "Acima de R$ 80 mil/mês",
                  ].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setMonthlyVolumeBand(opt)}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-lg border text-2xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        monthlyVolumeBand === opt
                          ? "border-primary bg-primary/10 text-foreground font-semibold"
                          : "border-border bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Objetivos Principais no Waesy */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground">
                Objetivos Principais no Waesy (Selecione um ou mais)
              </label>
              <div className="flex flex-wrap gap-2">
                {[
                  "Atrair novos clientes",
                  "Automatizar atendimento no WhatsApp",
                  "Organizar propostas, OS e agenda",
                  "Ter aplicativo próprio da marca",
                  "Vender online com Pix e Cartão",
                ].map((goal) => {
                  const active = primaryGoals.includes(goal);
                  return (
                    <button
                      key={goal}
                      type="button"
                      onClick={() =>
                        setPrimaryGoals((prev) =>
                          prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal],
                        )
                      }
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:bg-muted/40",
                      )}
                    >
                      {goal}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Público-Alvo, Ticket Médio, Diferenciais e Gargalo Principal */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-foreground">Público-Alvo Principal</label>
                  {targetAudience.trim() ? (
                    aiResult?.briefing?.ideal_customer_profile ? (
                      <span className="text-3xs font-medium text-primary bg-primary/10 px-2 py-1 rounded-full">
                        Extraído ({/instagram\.com/i.test(resolvedExtractionTarget) ? "Instagram" : "Site"})
                      </span>
                    ) : null
                  ) : (
                    <span className="text-3xs font-medium text-muted-foreground bg-muted px-2 py-1 rounded-full">
                      a confirmar
                    </span>
                  )}
                </div>
                <Input
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  placeholder="Ex: Famílias, empresas B2B, turistas regionais..."
                  className="h-11 min-h-11 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-foreground">Ticket Médio Estimado</label>
                  {!averageTicket.trim() && (
                    <span className="text-3xs font-medium text-muted-foreground bg-muted px-2 py-1 rounded-full">
                      a confirmar
                    </span>
                  )}
                </div>
                <Input
                  value={averageTicket}
                  onChange={(e) => setAverageTicket(e.target.value)}
                  placeholder="Ex: R$ 250 / R$ 4.500 por pacote"
                  className="h-11 min-h-11 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-foreground">Diferenciais Competitivos</label>
                  {differentiators.trim() ? (
                    aiResult?.tagline ? (
                      <span className="text-3xs font-medium text-primary bg-primary/10 px-2 py-1 rounded-full">
                        Extraído ({/instagram\.com/i.test(resolvedExtractionTarget) ? "Instagram" : "Site"})
                      </span>
                    ) : null
                  ) : (
                    <span className="text-3xs font-medium text-muted-foreground bg-muted px-2 py-1 rounded-full">
                      a confirmar
                    </span>
                  )}
                </div>
                <Input
                  value={differentiators}
                  onChange={(e) => setDifferentiators(e.target.value)}
                  placeholder="Ex: Atendimento 24h via WhatsApp, parcelamento em 12x..."
                  className="h-11 min-h-11 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-foreground">Principal Gargalo Hoje</label>
                  {!mainBottleneck.trim() && (
                    <span className="text-3xs font-medium text-muted-foreground bg-muted px-2 py-1 rounded-full">
                      a confirmar
                    </span>
                  )}
                </div>
                <Input
                  value={mainBottleneck}
                  onChange={(e) => setMainBottleneck(e.target.value)}
                  placeholder="Ex: Demora para responder orçamentos no WhatsApp..."
                  className="h-11 min-h-11 rounded-xl text-xs"
                />
              </div>
            </div>

            {/* Estudo de Viabilidade Local Automático (IBGE Censo 2022 + Concorrência Local) */}
            <div className="rounded-xl bg-muted/30 border border-border/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BarChart3 className="size-4 text-primary" />
                  <span className="text-xs font-semibold text-foreground">
                    Estudo de Viabilidade Local (IBGE Censo 2022 + Radar Local)
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleLoadViabilityPreview(false)}
                  disabled={isLoadingViability || !city.trim()}
                  className="h-11 min-h-11 px-3 rounded-lg text-2xs font-semibold cursor-pointer"
                >
                  {isLoadingViability ? (
                    <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <span>Atualizar Viabilidade</span>
                  )}
                </Button>
              </div>

              {viabilityData ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-3 rounded-lg bg-background border border-border/60">
                      <span className="text-2xs text-muted-foreground block">População IBGE</span>
                      <span className="text-xs font-semibold text-foreground">
                        {viabilityData.population > 0
                          ? `${viabilityData.populationFormatted} hab.`
                          : "Em apuração"}
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-background border border-border/60">
                      <span className="text-2xs text-muted-foreground block">PIB per Capita</span>
                      <span className="text-xs font-semibold text-foreground">
                        {viabilityData.perCapitaGdpEstimatedBrl > 0
                          ? `R$ ${Math.round(viabilityData.perCapitaGdpEstimatedBrl).toLocaleString("pt-BR")}`
                          : viabilityData.gdpFormatted}
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-background border border-border/60">
                      <span className="text-2xs text-muted-foreground block">Player(s) no Diretório</span>
                      <span className="text-xs font-semibold text-foreground">
                        {viabilityData.localDirectoryCount} ativo(s)
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-background border border-border/60">
                      <span className="text-2xs text-muted-foreground block">Concorrentes Mapeados</span>
                      <span className="text-xs font-semibold text-primary">
                        {viabilityData.mappedCompetitorsCount} referência(s)
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {viabilityData.summary}
                  </p>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Diagnóstico Inicial: operação {selectedCat.label} em {city || "sua cidade"} pronta para App Oficial + WhatsApp + SEO local ({competitors.length} concorrente(s) mapeado(s)).
                </p>
              )}
            </div>

            <OnboardingTeamCondoSection
              niche={selectedCat.niche}
              operationalModel={operationalModel}
              onOperationalModelChange={setOperationalModel}
              defaultPartnerPct={defaultPartnerPct}
              onDefaultPartnerPctChange={setDefaultPartnerPct}
              rooms={rooms}
              onRoomsChange={setRooms}
              teamMembers={teamMembers}
              onTeamMembersChange={setTeamMembers}
            />

            {!showAllStages && (
              <div className="flex items-center justify-between gap-2 pt-4 border-t border-border/40">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleAdvanceStage(2)}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  <ArrowLeft className="size-4" />
                  <span>Voltar</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleAdvanceStage(4)}
                  className="h-11 min-h-11 px-6 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  <span>Continuar para Etapa 4 (Brand Kit & App)</span>
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            )}
          </div>

          {/* ════════════════════════════════════════════════════════════════════
              ETAPA 4: BRAND KIT, OFERTAS EXEMPLO & APP OFICIAL
             ════════════════════════════════════════════════════════════════════ */}
          <div
            id="stage-brandkit"
            className={cn(
              "space-y-5",
              showAllStages && "pt-6 border-t border-border/50",
              !showAllStages && activeStageAnchor !== 4 && "hidden",
            )}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
              <div className="flex items-center gap-2">
                <Palette className="size-4 text-primary" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Etapa 4. Brand Kit, Ofertas Exemplo & App Oficial
                </h3>
              </div>
              <Badge variant="outline" className="text-2xs">
                Sincronizado com o Mockup Ao Vivo
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              <div className="sm:col-span-4 space-y-2">
                <label className="text-2xs font-medium text-muted-foreground block">Logotipo (1:1)</label>
                <ImageUpload
                  value={logoUrl}
                  onChange={setLogoUrl}
                  onRemove={() => setLogoUrl("")}
                  bucket="avatars"
                  aspectPreset="square"
                  variant="avatar"
                  className="size-28"
                  helperText="Formato quadrado"
                />
              </div>

              <div className="sm:col-span-8 space-y-2">
                <label className="text-2xs font-medium text-muted-foreground block">Banner / Capa da Vitrine (Opcional)</label>
                <ImageUpload
                  value={bannerUrl}
                  onChange={setBannerUrl}
                  onRemove={() => setBannerUrl("")}
                  bucket="covers"
                  aspectPreset="banner"
                  variant="banner"
                  label="Adicionar Capa"
                  helperText="Proporção 21:9 (Hero da Vitrine / App)"
                />
              </div>
            </div>

            {/* Paleta BrandKit, Tipografia, Tom de Voz & Slogan */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-border/40">
              <div className="sm:col-span-12 space-y-1">
                <label className="text-2xs font-medium text-muted-foreground flex items-center gap-1">
                  <span>Slogan / Tagline da Marca</span>
                </label>
                <Input
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Ex: Experiências que conectam você ao mundo"
                  className="h-11 min-h-11 rounded-xl text-xs"
                />
              </div>

              <div className="sm:col-span-12 space-y-1">
                <label className="text-2xs font-medium text-muted-foreground flex items-center gap-1">
                  <Palette className="size-3 text-primary" />
                  <span>Paleta do BrandKit (App & Vitrine)</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { key: "primary" as const, label: "Primária" },
                    { key: "secondary" as const, label: "Secundária" },
                    { key: "accent" as const, label: "Destaque" },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="h-11 min-h-11 px-3 rounded-xl border border-border/80 bg-background flex items-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-ring"
                    >
                      <input
                        type="color"
                        value={brandColors[item.key] || TOKEN_HEX.neutral900}
                        onChange={(e) =>
                          setBrandColors((prev) => ({ ...prev, [item.key]: e.target.value }))
                        }
                        aria-label={`Cor ${item.label}`}
                        className="size-6 rounded-md border-0 bg-transparent p-0 cursor-pointer shrink-0"
                      />
                      <span className="text-xs font-medium text-foreground">{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label className="text-2xs font-medium text-muted-foreground flex items-center gap-1">
                  <Type className="size-3 text-primary" />
                  <span>Fonte de Títulos</span>
                </label>
                <Select
                  value={brandTypography.heading}
                  onValueChange={(v) => setBrandTypography((prev) => ({ ...prev, heading: v }))}
                >
                  <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Inter", "Plus Jakarta Sans", "Outfit", "Playfair Display", "Montserrat"].map((font) => (
                      <SelectItem key={font} value={font}>
                        {font}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label className="text-2xs font-medium text-muted-foreground flex items-center gap-1">
                  <Type className="size-3 text-primary" />
                  <span>Fonte de Corpo</span>
                </label>
                <Select
                  value={brandTypography.body}
                  onValueChange={(v) => setBrandTypography((prev) => ({ ...prev, body: v }))}
                >
                  <SelectTrigger className="h-11 min-h-11 rounded-xl text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Inter", "Plus Jakarta Sans", "DM Sans"].map((font) => (
                      <SelectItem key={font} value={font}>
                        {font}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="sm:col-span-6 space-y-1">
                <label className="text-2xs font-medium text-muted-foreground">Tom de Voz da Marca</label>
                <Input
                  value={brandVoice}
                  onChange={(e) => setBrandVoice(e.target.value)}
                  placeholder="Consultivo, claro e confiável"
                  className="h-11 min-h-11 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">Apresentação / Bio da Empresa</label>
                <span className="text-2xs text-muted-foreground font-mono">{bio.length}/600</span>
              </div>
              <Textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Descreva especialidades, diferenciais ou horário de atendimento..."
                className="min-h-20 rounded-xl text-xs resize-none"
                maxLength={600}
              />
            </div>

            {/* Ofertas / Produtos de Exemplo Extraídos pela IA ou Adicionados */}
            <div className="space-y-3 pt-3 border-t border-border/40">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package className="size-4 text-primary" />
                  <span className="text-xs font-semibold text-foreground">
                    Ofertas &amp; Serviços Iniciais ({extractedProducts.filter((p) => p.selected).length})
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setExtractedProducts((prev) => [
                      ...prev,
                      { name: "", description: "", price_cents: 0, selected: true },
                    ])
                  }
                  className="h-11 min-h-11 px-3 rounded-lg text-2xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-3.5" />
                  <span>Adicionar Oferta</span>
                </Button>
              </div>

              {extractedProducts.length === 0 ? (
                <p className="text-2xs text-muted-foreground">
                  Extraia ofertas automaticamente do seu site/Instagram na Etapa 2 ou clique em &quot;Adicionar Oferta&quot; para cadastrar itens iniciais agora.
                </p>
              ) : (
                <div className="space-y-2">
                  {extractedProducts.map((prod, idx) => (
                    <div
                      key={`prod-row-${idx}`}
                      className={cn(
                        "p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-2 transition-colors",
                        prod.selected ? "bg-muted/20 border-border/80" : "bg-muted/5 border-border/40 opacity-60"
                      )}
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <Switch
                          checked={prod.selected}
                          onCheckedChange={(checked) =>
                            setExtractedProducts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, selected: checked } : item))
                            )
                          }
                          aria-label={`Incluir ${prod.name || "oferta"}`}
                        />
                        <Input
                          value={prod.name}
                          onChange={(e) =>
                            setExtractedProducts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                            )
                          }
                          placeholder="Nome do produto, roteiro ou serviço"
                          className="h-11 min-h-11 rounded-lg text-xs flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Input
                          type="text"
                          inputMode="decimal"
                          value={
                            prod.price_cents > 0
                              ? (prod.price_cents / 100).toLocaleString("pt-BR", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })
                              : ""
                          }
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            if (!raw) {
                              setExtractedProducts((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, price_cents: 0 } : item))
                              );
                              return;
                            }
                            const cleaned = raw.replace(/[^\d.,]/g, "");
                            let cents = 0;
                            if (cleaned.includes(",")) {
                              const [intPart, decPart = ""] = cleaned.split(",");
                              const normalized = `${intPart.replace(/\./g, "") || "0"}.${decPart.slice(0, 2).padEnd(2, "0")}`;
                              const parsed = Number(normalized);
                              if (Number.isFinite(parsed) && parsed >= 0) cents = Math.round(parsed * 100);
                            } else {
                              const digitsOnly = cleaned.replace(/\./g, "");
                              const parsed = Number(digitsOnly);
                              if (Number.isFinite(parsed) && parsed >= 0) cents = Math.round(parsed * 100);
                            }
                            setExtractedProducts((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, price_cents: Math.max(0, cents) } : item
                              )
                            );
                          }}
                          placeholder="1.290,00 (0 = consulta)"
                          aria-label={`Preço da oferta ${prod.name || idx + 1}`}
                          className="h-11 min-h-11 w-40 rounded-lg text-xs font-mono tabular-nums"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setExtractedProducts((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remover oferta"
                          className="size-11 min-h-11 text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* App Oficial Padronizado & Marketplace */}
            <div className="space-y-3 pt-3 border-t border-border/40">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-xl border border-border bg-background flex items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-bold text-foreground">Ativar App Oficial (/app)</p>
                    <p className="text-xs text-muted-foreground">
                      Catálogo PWA padronizado e instalável com layout do seu nicho
                    </p>
                  </div>
                  <Switch
                    checked={activateBrandedApp}
                    onCheckedChange={setActivateBrandedApp}
                    aria-label="Ativar App Oficial"
                  />
                </div>

                <div className="p-4 rounded-xl border border-border bg-background flex items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-bold text-foreground">Perfil no Marketplace Waesy</p>
                    <p className="text-xs text-muted-foreground">
                      Exibir empresa na rede Waesy (/loja) para descoberta orgânica
                    </p>
                  </div>
                  <Switch
                    checked={waesyMarketplaceEnabled}
                    onCheckedChange={setWaesyMarketplaceEnabled}
                    aria-label="Publicar perfil no Marketplace Waesy"
                  />
                </div>
              </div>

              {activateBrandedApp && (
                <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-3">
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-foreground">Modelo Visual do App</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {BRANDED_APP_TEMPLATE_OPTIONS.map((tpl) => {
                        const isSelected = appTemplateId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => setAppTemplateId(tpl.id)}
                            aria-pressed={isSelected}
                            className={cn(
                              "min-h-11 p-3 rounded-lg text-left border cursor-pointer transition-colors space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              isSelected
                                ? "bg-primary/5 border-primary"
                                : "bg-background border-border hover:bg-muted/40",
                            )}
                          >
                            <TemplateWireframePreview id={tpl.id} selected={isSelected} />
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-foreground truncate">
                                {tpl.label}
                              </span>
                              <span className="text-3xs font-medium text-muted-foreground shrink-0">
                                {tpl.tag}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {appTemplateId === "tourism_cvc" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/50">
                      <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-background border border-border/70">
                        <span className="text-xs font-semibold text-foreground">
                          Cotação Direta na API (Voos/Hotéis)
                        </span>
                        <Switch
                          checked={enableApiQuoter}
                          onCheckedChange={setEnableApiQuoter}
                          aria-label="Ativar cotação direta na API"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-background border border-border/70">
                        <span className="text-xs font-semibold text-foreground">
                          Botão Viagens Corporativas
                        </span>
                        <Switch
                          checked={enableCorporateTravel}
                          onCheckedChange={setEnableCorporateTravel}
                          aria-label="Ativar botão de viagens corporativas"
                        />
                      </div>
                      {enableCorporateTravel && (
                        <div className="sm:col-span-2 space-y-1">
                          <label className="text-xs font-semibold text-muted-foreground">
                            Link do App Corporativo (opcional — deixe em branco para usar o portal integrado)
                          </label>
                          <Input
                            value={corporateAppUrl}
                            onChange={(e) => setCorporateAppUrl(e.target.value)}
                            placeholder="https://corporativo.suaagencia.com.br"
                            className="h-11 min-h-11 rounded-xl text-xs bg-background"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {!showAllStages && (
              <div className="flex items-center justify-between gap-2 pt-4 border-t border-border/40">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleAdvanceStage(3)}
                  className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  <ArrowLeft className="size-4" />
                  <span>Voltar</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleAdvanceStage(5)}
                  className="h-11 min-h-11 px-6 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                >
                  <span>Continuar para Etapa 5 (Plano & Ativação)</span>
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            )}
          </div>

          {/* ════════════════════════════════════════════════════════════════════
              ETAPA 5: ESCOLHA DO PLANO (FREE VS PAGOS) & CHECKOUT / ATIVAÇÃO
             ════════════════════════════════════════════════════════════════════ */}
          <div
            id="stage-plano"
            className={cn(
              "space-y-4",
              showAllStages && "pt-6 border-t border-border/50",
              !showAllStages && activeStageAnchor !== 5 && "hidden",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CreditCard className="size-4 text-primary" />
                <label className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Etapa 5. Escolha do Plano & Governança de Módulos ({selectedCat.label})
                </label>
              </div>
              <Badge variant="outline" className="text-2xs gap-1">
                <Lock className="size-3 text-primary" />
                <span>Governança Zero-Trust Ativa</span>
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(["free", "starter", "professional", "enterprise"] as const).map((tierId) => {
                const planDef = STORE_PLANS[tierId];
                const isSelected = selectedPlan === tierId;
                const priceLabel =
                  planDef.monthlyPriceCents === 0
                    ? "R$ 0/mês"
                    : billingCycle === "annual"
                      ? `R$ ${Math.round((planDef.monthlyPriceCents * 0.85) / 100)}/mês`
                      : `R$ ${Math.round(planDef.monthlyPriceCents / 100)}/mês`;
                const nicheSpec = getUnifiedNicheSpec(selectedCat.niche);
                const resolvedModules =
                  planModulesByTier[tierId] ||
                  planDef.includedModules
                    .map((id) => COMMERCIAL_MODULE_CATALOG[id])
                    .filter(
                      (mod) =>
                        mod &&
                        (mod.applicableVerticals === "all" ||
                          mod.applicableVerticals.includes(nicheSpec.macroVertical)),
                    )
                    .map((mod) => ({ id: mod.id, name: mod.name, tagline: mod.tagline }));
                return (
                  <button
                    key={tierId}
                    type="button"
                    onClick={() => setSelectedPlan(tierId)}
                    className={cn(
                      "p-4 rounded-lg border text-left cursor-pointer transition-colors space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "border-primary bg-primary/5"
                        : "border-border bg-background hover:bg-muted/40",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">{planDef.name}</span>
                      <Badge variant={isSelected ? "default" : "secondary"} className="text-2xs">
                        {priceLabel}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground leading-snug">
                      {tierId === "free"
                        ? "Vitrine pública, App Oficial e gestão básica para validar sua operação."
                        : tierId === "starter"
                          ? "WhatsApp Omnichannel, CRM de clientes e catálogo ampliado."
                          : tierId === "professional"
                            ? "Copilot IA, ERP Financeiro, Studio Vertical e Domínio Próprio."
                            : "Multi-unidades, Ads Booster, instâncias ilimitadas e SLA prioritário."}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Badge variant="outline" className="text-3xs">
                        Até {planDef.maxStaffUsers >= 100 ? "Ilimitados" : planDef.maxStaffUsers} membro(s)
                      </Badge>
                      <Badge variant="outline" className="text-3xs">
                        {planDef.allowsCustomDomain ? "Domínio Próprio Incluso" : "Sem Domínio Próprio"}
                      </Badge>
                    </div>
                    {resolvedModules.length > 0 && (
                      <ul className="pt-2 border-t border-border/40 space-y-1">
                        {resolvedModules.slice(0, 4).map((m) => (
                          <li key={m.id} className="text-2xs text-muted-foreground flex items-center gap-1">
                            <CheckCircle2 className="size-3 text-primary shrink-0" />
                            <span className="truncate">{m.name}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedPlan !== "free" && (
              <div className="p-4 rounded-xl bg-muted/30 border border-border/70 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <span className="text-2xs font-semibold text-foreground block">Ciclo de Faturamento</span>
                    <SegmentedControl
                      fullWidth
                      value={billingCycle}
                      onChange={(val) => setBillingCycle(val as "monthly" | "annual")}
                      options={[
                        { id: "monthly", label: "Mensal" },
                        { id: "annual", label: "Anual (-15%)" },
                      ]}
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="text-2xs font-semibold text-foreground block">Forma de Pagamento</span>
                    <SegmentedControl
                      fullWidth
                      value={paymentMethod}
                      onChange={(val) => setPaymentMethod(val as "pix" | "credit_card" | "trial")}
                      options={[
                        { id: "pix", label: "Pix Instantâneo" },
                        { id: "credit_card", label: "Cartão de Crédito" },
                        ...(adminTrialDays > 0
                          ? [{ id: "trial", label: `Trial (${adminTrialDays}d)` }]
                          : []),
                      ]}
                    />
                  </div>
                </div>
                <p className="text-2xs text-muted-foreground">
                  {paymentMethod === "trial" && adminTrialDays > 0
                    ? `Período de avaliação de ${adminTrialDays} dias autorizado pela governança do Admin Master. Após o término, exige assinatura ativa.`
                    : `Regra Zero-Trust: sua empresa é criada imediatamente e a fatura de ativação é gerada. Os módulos pagos (${STORE_PLANS[selectedPlan].name}) são liberados assim que o pagamento for confirmado.`}
                </p>
              </div>
            )}

            <OnboardingChannelsPaymentsSection
              niche={selectedCat.niche}
              selectedPlan={selectedPlan}
              selectedModules={selectedModules}
              onSelectedModulesChange={setSelectedModules}
              paymentConfig={paymentConfig}
              onPaymentConfigChange={setPaymentConfig}
              channelsConfig={channelsConfig}
              onChannelsConfigChange={setChannelsConfig}
              isCondoModel={operationalModel === "condo_salon_partner"}
              detectedPixSource={detectedPixSource}
            />

            {operationalModel === "condo_salon_partner" && (
              <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 text-xs text-foreground">
                <span className="font-semibold">Regra Condomínio / Salão-Parceiro: </span>
                <span>
                  O espaço anfitrião possui assinatura base R$ 0,00. A cobrança e o repasse operam por profissional parceiro ativo nas salas.
                </span>
              </div>
            )}

            <div className="pt-4 border-t border-border/50 space-y-2">
              <p className="text-xs font-semibold text-foreground">
                Será provisionado automaticamente ao concluir:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-2xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-3.5 text-primary shrink-0" />
                  <span>Workspace isolado ({selectedCat.label})</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-3.5 text-primary shrink-0" />
                  <span>BrandKit &amp; DNA (Copilot + Talk CRM)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-3.5 text-primary shrink-0" />
                  <span>App Próprio (/app/{cleanSlug}) — 100% editável</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-3.5 text-primary shrink-0" />
                  <span>Bio Link (/bio/{cleanSlug}){waesyMarketplaceEnabled ? " + Vitrine" : ""}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {!showAllStages && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleAdvanceStage(4)}
                  className="h-12 min-h-12 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="size-4" />
                  <span>Voltar</span>
                </Button>
              )}
              <Button
                type="submit"
                disabled={isSubmitting || !titularAuthenticated || Boolean(checkoutResult)}
                className="flex-1 h-12 min-h-12 rounded-lg text-xs sm:text-sm font-semibold gap-2 bg-foreground text-background hover:bg-foreground/90 active:scale-99 transition-transform duration-200 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    <span>Provisionando Empresa, Brand Kit e Briefing...</span>
                  </>
                ) : checkoutResult ? (
                  <>
                    <CheckCircle2 className="size-4" />
                    <span>Fatura Gerada — Conclua o Pagamento Acima</span>
                  </>
                ) : (
                  <>
                    <span>
                      {selectedPlan === "free"
                        ? "Criar Empresa no Plano Free e Abrir Checklist do Nicho"
                        : paymentMethod === "trial" && adminTrialDays > 0
                          ? `Iniciar Trial (${adminTrialDays}d) — ${STORE_PLANS[selectedPlan].name}`
                          : `Criar Empresa e Gerar Checkout (${STORE_PLANS[selectedPlan].name})`}
                    </span>
                    <ArrowRight className="size-4" />
                  </>
                )}
              </Button>
            </div>

            {generatedMagicLinks.length > 0 && (
              <div className="pt-4 border-t border-border/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    Magic Links de Acesso da Equipe ({generatedMagicLinks.length})
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      window.location.href = "/workspace/onboarding";
                    }}
                    className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Abrir Workspace
                  </Button>
                </div>
                <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
                  {generatedMagicLinks.map((lnk, idx) => {
                    const fullUrl =
                      typeof window !== "undefined"
                        ? `${window.location.origin}${lnk.magicLinkUrl}`
                        : lnk.magicLinkUrl;
                    return (
                      <div key={`${lnk.email}-${idx}`} className="p-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">{lnk.fullName}</p>
                          <p className="text-2xs text-muted-foreground truncate">
                            {lnk.email} · {lnk.role}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              navigator.clipboard?.writeText(fullUrl);
                              toast.success(`Link de ${lnk.fullName} copiado!`);
                            }}
                            className="h-11 min-h-11 px-3 rounded-xl text-xs gap-1 cursor-pointer"
                          >
                            <Copy className="size-3.5" />
                            <span>Copiar Link</span>
                          </Button>
                          <a
                            href={`https://wa.me/${(lnk.phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(
                              `Olá ${lnk.fullName}, acesse seu painel na empresa ${name}: ${fullUrl}`,
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-11 min-h-11 px-3 rounded-xl border border-border bg-card text-xs font-medium inline-flex items-center gap-1 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span>WhatsApp</span>
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </form>
      </div>

      {/* Coluna Direita: Prévia Imersiva ao Vivo (App Oficial + Bio Link + Marketplace em escala 390px / 1280px) */}
      <div className={cn("lg:col-span-5 sticky top-24 px-4 sm:px-0", mobileTab === "form" && "hidden lg:block")}>
        <LiveCompanyPreview
          name={name}
          slug={cleanSlug}
          categoryLabel={selectedCat.label}
          CategoryIcon={CatIcon}
          city={city}
          state={state}
          formattedAddress={formattedAddressPreview}
          phone={phone}
          instagram={instagram}
          website={website}
          bio={bio}
          tagline={tagline}
          logoUrl={logoUrl}
          bannerUrl={bannerUrl}
          brandColors={brandColors}
          brandTypography={brandTypography}
          moodboardStyle={moodboardStyle}
          appTemplateId={appTemplateId}
          extractedProducts={extractedProducts}
          isExtractingAi={isExtractingAi}
          aiResult={aiResult}
        />
      </div>
      </div>
    </div>
  );
}
