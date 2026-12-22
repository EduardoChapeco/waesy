/**
 * canonical-store-profile-view.tsx — Perfil Comercial Público Canônico de Empresas (Waesy / Apple HIG)
 * Unifica a presença pública de lojas e empresas locais com a mesma excelência visual do perfil de membro.
 * Abas ricas: Vitrine (Banners, Botões/Hotpages, Catálogo), Sobre (Horários, Pagamentos, Mapa),
 * Posts Sociais (Feed/Grid), Vagas de Emprego, Avaliações Verificadas e Patrocinadores.
 */

import { useState, useMemo, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Clock, Phone, MapPin, SlidersHorizontal, Shield, Star, ShieldCheck, Share2, ArrowLeft, Store, Smartphone, ShoppingBag, Layers, UtensilsCrossed, Briefcase, Building2, ChevronRight, Search, ExternalLink, Plus, MessageSquare, Award, CreditCard, Truck, CheckCircle, Eye, Check, Navigation, Ticket, FileCheck, Grid, List, Camera, Edit3, Package, LayoutGrid, Tag, ArrowRight, Handshake } from "lucide-react";
import { WhatsappLogo, PaperPlaneTilt, Globe, InstagramLogo } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { StoreVitrineSectionsEditor, type VitrineSectionConfig, type VitrineCardItem } from "@/components/commerce/store-vitrine-sections-editor";
import { ProceduralInfiniteFeed } from "@/components/commerce/procedural-infinite-feed";
import { CommunityFeedCard } from "@/components/social/community-feed-card";
import { UnifiedFeedCard } from "@/components/commerce/unified-feed-card";
import { NativeMobileHeader } from "@/components/navigation";
import { BannerHeroCarousel } from "@/components/commerce/banner-hero-carousel";
import { DynamicMediaChip } from "@/components/commerce/dynamic-media-chip";
import { ProductModifiersModal, type SelectedModifier } from "@/components/pos/product-modifiers-modal";
import { MediaLightboxModal } from "@/components/community/media-lightbox-modal";
import { normalizeWorkingHours, formatWeeklyScheduleSummary, WEEKDAYS_ORDER, resolveStoreDepartmentSchedules, type StoreDepartmentSchedule } from "@/lib/business-hours";
import { getOpenStatus, formatDate } from "@/lib/datetime";
import { formatMoney } from "@/lib/money";
import { formatStoreCategory } from "@/lib/niches/niche-manifest";
import { trackAndOpenWhatsApp } from "@/lib/whatsapp";
import { addToCart } from "@/services/cart.functions";
import { requestDirectoryQuote, updateDirectoryListingFn } from "@/services/directory.functions";
import { importMinedProductToStoreFn } from "@/services/mining.functions";
import { participateInRaffle } from "@/services/invite.functions";
import { upsertStorePageSection, saveStorePageSectionsOrder, updateStoreProfileFn } from "@/services/store.functions";
import { ImageUpload } from "@/components/ui/image-upload";
import { generateSlug } from "@/lib/slug-utils";
import { Trash2 } from "lucide-react";
import { useCartContext } from "@/lib/cart-context";
import { SocialCardGeneratorModal } from "@/components/studio/SocialCardGeneratorModal";
import { PromotionalFlyersRail } from "@/components/commerce/flyers/promotional-flyers-rail";
import { listActiveStoreFlyers, type PromotionalFlyerDTO } from "@/services/store-flyers.functions";
import { ServicePackagesRail } from "@/components/commerce/service-packages-rail";
import { listPublicStorePackages } from "@/services/service-packages.functions";
import { ClaimBusinessModal } from "@/components/commerce/claim-business-modal";
import { ProductAiSdrChat } from "@/components/commerce/product-ai-sdr-chat";
import { TetrisActionGrid } from "@/components/layout/tetris-action-grid";
import { formatCanonicalAddress } from "@/lib/format-address";
import { buildCompanyPublicLegalFicha, buildCompanySeoGeoJsonLd } from "@/lib/agentic/agentic-readiness-engine";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export interface CanonicalStoreProfileViewProps {
  store: any;
  sections?: any[];
  catalog?: any[];
  categories?: any[];
  banners?: any[];
  flyers?: PromotionalFlyerDTO[];
  hotpages?: any[];
  jobs?: any[];
  ads?: any[];
  posts?: any[];
  reviews?: any[];
  sponsors?: any[];
  concursos?: any[];
  employerStats?: any;
  associatedMembers?: any[];
  builderTree?: any[] | null;
  omniPageDoc?: any | null;
  initialTab?: string;
  isOwner?: boolean;
  source?: "directory" | "storefront";
  backUrl?: string;
  backLabel?: string;
}

export function CanonicalStoreProfileView({
  store,
  sections = [],
  catalog = [],
  categories = [],
  banners = [],
  flyers,
  hotpages = [],
  jobs = [],
  ads = [],
  posts = [],
  reviews = [],
  sponsors = [],
  concursos = [],
  employerStats = null,
  associatedMembers = [],
  omniPageDoc: _omniPageDoc = null,
  initialTab = "vitrine",
  isOwner = false,
  source = "storefront",
  backUrl = source === "directory" ? "/diretorio" : "/",
  backLabel = source === "directory" ? "Diretório" : "Início",
}: CanonicalStoreProfileViewProps) {
  const { setCartData, setIsCartOpen } = useCartContext();

  // FASE 1 (V114): Scroll Restoration imediato ao montar ou trocar de Loja/Perfil
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      const mainContainer = document.querySelector("main");
      if (mainContainer) {
        mainContainer.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
        mainContainer.scrollTop = 0;
      }
    }
  }, [store?.id, store?.slug]);

  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [productSearch, setProductSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("todas");
  const [selectedProductForModifiers, setSelectedProductForModifiers] = useState<any | null>(null);

  // Modal de Lightbox para fotos dos posts
  const [lightboxPost, setLightboxPost] = useState<any | null>(null);

  // Estado de Seções Personalizáveis da Vitrine (Wix / App Builder Style)
  const [vitrineSections, setVitrineSections] = useState<VitrineSectionConfig[]>(() => {
    if (sections && sections.length > 0) {
      return sections.map((s) => ({
        id: s.id,
        type: s.section_type === "banner_carousel" ? "banners" : s.section_type === "highlight_cards" ? "custom_cards" : s.section_type,
        title: s.title || s.section_type,
        enabled: s.is_active,
        cards: s.config?.cards || [],
      }));
    }
    return [];
  });
  const [isSectionsEditorOpen, setIsSectionsEditorOpen] = useState(false);
  const [postViewMode, setPostViewMode] = useState<"grid" | "feed">("grid");
  const [isSocialStudioOpen, setIsSocialStudioOpen] = useState(false);
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);

  // Encartes Promocionais da Semana / Mês e Pacotes/Combos
  const [flyersList, setFlyersList] = useState<PromotionalFlyerDTO[]>(flyers || []);
  const [storePackages, setStorePackages] = useState<any[]>([]);

  useEffect(() => {
    if (flyers && flyers.length > 0) {
      setFlyersList(flyers);
    } else if (store?.id) {
      listActiveStoreFlyers({ data: { storeId: store.id } })
        .then((res) => {
          if (res && res.length > 0) setFlyersList(res);
        })
        .catch(() => {});
    }
    if (store?.id) {
      listPublicStorePackages({ data: { store_id: store.id } })
        .then((res) => {
          if (Array.isArray(res) && res.length > 0) setStorePackages(res);
        })
        .catch(() => {});
    }
  }, [store?.id, flyers]);

  const settings = store?.settings || {};
  const coverUrl =
    store?.banner_url ||
    settings.cover_url ||
    settings.bannerUrl ||
    settings.banner_url ||
    null;
  const logoUrl =
    store?.logoUrl ||
    store?.logo_url ||
    store?.avatar_url ||
    store?.avatarUrl ||
    store?.image_url ||
    store?.imageUrl ||
    (Array.isArray(store?.photos) && store.photos.length > 0
      ? typeof store.photos[0] === "string" ? store.photos[0] : store.photos[0]?.url
      : null) ||
    (Array.isArray(store?.images) && typeof store.images[0] === "string" ? store.images[0] : null) ||
    settings?.logoUrl ||
    settings?.logo_url ||
    settings?.avatar_url ||
    settings?.avatarUrl ||
    settings?.image_url ||
    settings?.imageUrl ||
    (Array.isArray(settings?.photos) && typeof settings.photos[0] === "string" ? settings.photos[0] : null) ||
    settings?.brand_kit?.logo_url ||
    settings?.brand_kit?.logoUrl ||
    settings?.brandKit?.logo_url ||
    settings?.brandKit?.logoUrl ||
    store?.bannerUrl ||
    store?.banner_url ||
    coverUrl ||
    null;

  const [logoLoadError, setLogoLoadError] = useState(false);

  // Modal de Orçamento
  const [isQuoteOpen, setIsQuoteOpen] = useState(false);
  const [quoteName, setQuoteName] = useState("");
  const [quoteEmail, setQuoteEmail] = useState("");
  const [quotePhone, setQuotePhone] = useState("");
  const [quoteService, setQuoteService] = useState("");
  const [quoteMessage, setQuoteMessage] = useState("");
  const [hasQuoted, setHasQuoted] = useState(false);
  const [isSendingQuote, setIsSendingQuote] = useState(false);

  // Modal de Edição Rápida da Empresa (Modo Proprietário — Bilateral CRUD)
  const [isEditCompanyModalOpen, setIsEditCompanyModalOpen] = useState(false);
  const [editCompanyName, setEditCompanyName] = useState(store?.name || store?.business_name || "");
  const [editCompanyCategory, setEditCompanyCategory] = useState(store?.category || store?.type || "servicos");
  const [editCompanyDescription, setEditCompanyDescription] = useState(store?.description || store?.settings?.bio || "");
  const [editCompanyAddress, setEditCompanyAddress] = useState(store?.address || "");
  const [editCompanyCity, setEditCompanyCity] = useState(store?.city || "");
  const [editCompanyPhone, setEditCompanyPhone] = useState(store?.phone || store?.contact_phone || "");
  const [editCompanyWhatsapp, setEditCompanyWhatsapp] = useState(store?.contact_whatsapp || store?.whatsapp || store?.phone || "");
  const [editCompanyEmail, setEditCompanyEmail] = useState(store?.email || store?.contact_email || "");
  const [editCompanyWebsite, setEditCompanyWebsite] = useState(store?.website_url || store?.website || "");
  const [editCompanyHours, setEditCompanyHours] = useState(store?.settings?.working_hours || store?.settings?.businessHours || "");
  const [editCompanySlug, setEditCompanySlug] = useState(store?.slug || "");
  const [editCompanyState, setEditCompanyState] = useState(store?.state || "");
  const [editCompanyInstagram, setEditCompanyInstagram] = useState(store?.settings?.instagram || store?.settings?.instagramHandle || "");
  const [editCompanyLogoUrl, setEditCompanyLogoUrl] = useState(logoUrl || "");
  const [editCompanyBannerUrl, setEditCompanyBannerUrl] = useState(coverUrl || "");
  const [editCompanyBiolinks, setEditCompanyBiolinks] = useState<Array<{ id?: string; title: string; url: string }>>(
    Array.isArray(settings?.biolinks) ? settings.biolinks : []
  );
  const [newLinkTitle, setNewLinkTitle] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [editCompanySpecialties, setEditCompanySpecialties] = useState(
    Array.isArray(store?.specialties || store?.settings?.specialties)
      ? (store?.specialties || store?.settings?.specialties).join(", ")
      : ""
  );
  const [isSavingCompany, setIsSavingCompany] = useState(false);

  const handleAddBiolink = () => {
    if (!newLinkTitle.trim() || !newLinkUrl.trim()) {
      toast.error("Informe o título e o link.");
      return;
    }
    setEditCompanyBiolinks((prev) => [
      ...prev,
      { id: Date.now().toString(), title: newLinkTitle.trim(), url: newLinkUrl.trim() },
    ]);
    setNewLinkTitle("");
    setNewLinkUrl("");
  };

  const handleRemoveBiolink = (idx: number) => {
    setEditCompanyBiolinks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveCompanyQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingCompany(true);
    try {
      const res = await updateStoreProfileFn({
        data: {
          storeId: store.id,
          name: editCompanyName.trim(),
          slug: editCompanySlug.trim() ? editCompanySlug.trim() : undefined,
          category: editCompanyCategory,
          description: editCompanyDescription.trim() || undefined,
          address: editCompanyAddress.trim() || undefined,
          city: editCompanyCity.trim() || undefined,
          state: editCompanyState.trim() || "SC",
          phone: editCompanyPhone.trim() || undefined,
          whatsapp: editCompanyWhatsapp.trim() || undefined,
          email: editCompanyEmail.trim() || undefined,
          website: editCompanyWebsite.trim() || undefined,
          instagram: editCompanyInstagram.trim() || undefined,
          working_hours: editCompanyHours.trim() || undefined,
          logo_url: editCompanyLogoUrl || undefined,
          banner_url: editCompanyBannerUrl || undefined,
          cover_url: editCompanyBannerUrl || undefined,
          biolinks: editCompanyBiolinks,
        },
      });
      toast.success(res.message);
      setIsEditCompanyModalOpen(false);
      if (typeof window !== "undefined") {
        if (res.slug && res.slug !== store.slug) {
          window.location.href = `/perfil-da-loja?slug=${res.slug}`;
        } else {
          window.location.reload();
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar alterações na empresa.");
    } finally {
      setIsSavingCompany(false);
    }
  };

  const handleImportMinedProduct = async (p: any) => {
    try {
      const res = await importMinedProductToStoreFn({
        data: {
          minedProductId: p.id,
          storeId: store.id,
        },
      });
      toast.success(res.message);
      if (typeof window !== "undefined") {
        window.location.reload();
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao importar produto para a loja.");
    }
  };

  // Concursos de Sorte
  const [selectedConcurso, setSelectedConcurso] = useState<any | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isSubmittingTicket, setIsSubmittingTicket] = useState(false);

  const handleConfirmConcursoParticipation = async () => {
    if (!selectedConcurso) return;
    if (!acceptedTerms) {
      toast.error("É necessário ler e aceitar o regulamento do concurso.");
      return;
    }

    setIsSubmittingTicket(true);
    try {
      const res = await participateInRaffle({
        data: {
          raffleId: selectedConcurso.id,
          acceptTerms: true,
        },
      });
      toast.success(res.message);
      setSelectedConcurso(null);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao emitir cupom.");
    } finally {
      setIsSubmittingTicket(false);
    }
  };


  const rawHours =
    settings.working_hours ||
    settings.business_hours_extended ||
    store?.business_hours ||
    store?.working_hours ||
    null;
  const holidayExceptions = settings.holiday_exceptions || [];
  const openStatus = rawHours ? getOpenStatus(rawHours, holidayExceptions) : null;
  const weeklySchedule = normalizeWorkingHours(rawHours);
  const scheduleSummary = rawHours
    ? formatWeeklyScheduleSummary(weeklySchedule)
    : "Horários sob consulta";

  // Horários de atendimento e SLA / tempo de resposta por setor da empresa
  const departmentSchedules = useMemo(() => {
    return resolveStoreDepartmentSchedules(store);
  }, [store]);

  // Lista de banners da loja para scroll interno contínuo
  const storeBannersList = useMemo(() => {
    const list: { imageUrl: string; title?: string; link?: string }[] = [];
    if (coverUrl) {
      list.push({ imageUrl: coverUrl, title: "Capa Oficial" });
    }
    if (Array.isArray(banners)) {
      banners.forEach((b: any) => {
        const url = b.image_url || b.imageUrl;
        if (url && !list.some((item) => item.imageUrl === url)) {
          list.push({ imageUrl: url, title: b.title, link: b.link_url || b.link });
        }
      });
    }
    if (Array.isArray(flyers)) {
      flyers.forEach((f: any) => {
        const url = f.flyer_url || f.image_url;
        if (url && !list.some((item) => item.imageUrl === url)) {
          list.push({ imageUrl: url, title: f.title });
        }
      });
    }
    return list;
  }, [coverUrl, banners, flyers]);

  // Avaliação Real (ZERO MOCKS — Conforme Diretriz Estrita do Usuário)
  const realReviewsCount = Array.isArray(reviews) && reviews.length > 0
    ? reviews.length
    : (typeof store?.reviews_count === "number" ? store.reviews_count : (typeof store?.total_reviews === "number" ? store.total_reviews : 0));

  const realRatingAverage = realReviewsCount > 0
    ? (Array.isArray(reviews) && reviews.length > 0
        ? (() => {
            const rated = reviews.filter((r: any) => Number.isFinite(Number(r.rating)) && Number(r.rating) > 0);
            return rated.length > 0
              ? Number((rated.reduce((acc: number, r: any) => acc + Number(r.rating), 0) / rated.length).toFixed(1))
              : null;
          })()
        : (typeof store?.rating_average === "number" && !isNaN(store.rating_average)
            ? store.rating_average
            : (typeof store?.rating === "number" && !isNaN(store.rating) ? store.rating : null)))
    : null;

  const orderTypes = settings.order_types || {};

  const hasAboutData = Boolean(
    store?.description || settings.bio || settings.about ||
    store?.address || store?.city || store?.state ||
    store?.phone || store?.contact_phone || store?.email || store?.contact_email ||
    settings.working_hours || settings.businessHours || settings.payment_methods,
  );

  useEffect(() => {
    const available = new Set([
      "vitrine",
      ...(catalog.length > 0 ? ["catalogo"] : []),
      ...(hasAboutData ? ["sobre"] : []),
      ...(posts.length > 0 ? ["posts"] : []),
      ...(reviews.length > 0 ? ["avaliacoes"] : []),
      ...(jobs.length > 0 ? ["vagas"] : []),
      ...(ads.length > 0 ? ["classificados"] : []),
      ...(concursos.length > 0 ? ["concursos"] : []),
      ...(associatedMembers.length > 0 ? ["associadas"] : []),
    ]);
    if (!available.has(activeTab)) setActiveTab("vitrine");
  }, [activeTab, ads.length, associatedMembers.length, catalog.length, concursos.length, hasAboutData, jobs.length, posts.length, reviews.length]);

  // Semântica por Nicho
  const segment = (store?.type || store?.category || settings.segment || "loja").toLowerCase();
  const isGastronomy =
    segment.includes("gastro") ||
    segment.includes("restauran") ||
    segment.includes("lanchon") ||
    segment.includes("bar") ||
    segment.includes("caf") ||
    segment.includes("pizza") ||
    segment.includes("hamburg");
  const isServices =
    segment.includes("servi") ||
    segment.includes("belez") ||
    segment.includes("estet") ||
    segment.includes("saud") ||
    segment.includes("consult") ||
    segment.includes("oficina");
  const isNews = segment.includes("jornal") || segment.includes("notic") || segment.includes("portal");

  const catalogTabTitle = isGastronomy ? "Cardápio" : isServices ? "Serviços" : "Produtos";
  const CatalogIcon = isGastronomy ? UtensilsCrossed : isServices ? Layers : ShoppingBag;

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Link da empresa copiado para a área de transferência!");
    }
  };

  const handleAddToCart = async (p: any) => {
    if (p.hasModifiers || (p.optionGroups && p.optionGroups.length > 0) || (p.modifierGroups && p.modifierGroups.length > 0)) {
      setSelectedProductForModifiers(p);
      return;
    }

    try {
      const res = await addToCart({
        data: {
          productId: p.id,
          quantity: 1,
        },
      });
      if (res?.cart) {
        setCartData(res.cart as any, (res as any).globalCarts as any);
      }
      toast.success(`${p.title} adicionado à sacola!`);
      setIsCartOpen(true);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao adicionar produto.");
    }
  };

  const handleConfirmModifiers = async (
    prod: any,
    _variant: any,
    selectedMods: SelectedModifier[]
  ) => {
    try {
      const optionsPayload: Record<string, string[]> = {};
      selectedMods.forEach((m) => {
        if (!optionsPayload[m.groupId]) {
          optionsPayload[m.groupId] = [];
        }
        optionsPayload[m.groupId].push(m.modifierId || m.title);
      });

      const res = await addToCart({
        data: {
          productId: prod.id,
          quantity: 1,
          options: optionsPayload,
        },
      });

      if (res?.cart) {
        setCartData(res.cart as any, (res as any).globalCarts as any);
      }
      toast.success(`${prod.title} adicionado à sacola!`);
      setSelectedProductForModifiers(null);
      setIsCartOpen(true);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao adicionar produto.");
    }
  };

  const handleSendQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSendingQuote(true);
    try {
      await requestDirectoryQuote({
        data: {
          listingId: store.id,
          customerName: quoteName,
          customerEmail: quoteEmail,
          customerPhone: quotePhone,
          serviceNeeded: quoteService || "Atendimento Geral",
          message: quoteMessage || undefined,
        },
      });
      setHasQuoted(true);
      toast.success("Solicitação de atendimento enviada com sucesso!");

      // Telemetria de Lead (Meta Pixel client-side & CAPI server-side)
      const eventId = `lead_quote_${store?.id || "store"}_${Date.now()}`;
      if (typeof window !== "undefined" && typeof (window as any).fbq === "function") {
        (window as any).fbq("track", "Lead", {
          content_name: quoteService || "Atendimento Geral",
          content_category: "quote",
        }, { eventID: eventId });
      }
      if (store?.id) {
        import("@/services/pixels.functions")
          .then(({ dispatchMetaCapiEvent }) => {
            dispatchMetaCapiEvent({
              data: {
                storeId: store.id,
                eventName: "Lead",
                eventId,
                eventSourceUrl: window.location.href,
                customData: {
                  service_needed: quoteService,
                },
                userData: {
                  email: quoteEmail,
                  phone: quotePhone,
                },
              },
            }).catch(() => {});
          })
          .catch(() => {});
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar solicitação.");
    } finally {
      setIsSendingQuote(false);
    }
  };

  // Filtragem de Produtos
  const filteredProducts = useMemo(() => {
    return (catalog as any[]).filter((p) => {
      const matchesSearch =
        productSearch.trim() === "" ||
        p.title?.toLowerCase().includes(productSearch.toLowerCase()) ||
        p.description?.toLowerCase().includes(productSearch.toLowerCase());
      const matchesCategory =
        selectedCategory === "todas" ||
        p.category_id === selectedCategory ||
        p.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [catalog, productSearch, selectedCategory]);

  const whatsappNumber = (
    store?.contact_whatsapp ||
    store?.whatsapp ||
    store?.phone ||
    store?.contact_phone ||
    ""
  ).replace(/\D/g, "");

  const phoneCallNumber = (
    store?.phone ||
    store?.contact_phone ||
    store?.contact_whatsapp ||
    ""
  ).replace(/\D/g, "");

// Função auxiliar para purificação e limpeza de separadores órfãos (Master Prompt V102)
function cleanAddressSegment(text: string): string {
  if (!text) return "";
  return text
    .replace(/,\s*,+/g, ", ")
    .replace(/-\s*-+/g, " - ")
    .replace(/,\s*-\s*,?/g, " - ")
    .replace(/^[,\s-]+|[,\s-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

  // Endereço Canônico Sanitizado (Sem loops, vírgulas duplas ou repetição de cidade/estado)
  const formattedAddress = useMemo(() => {
    if (!store) return null;
    const isHidden = Boolean(
      store.settings?.hide_address_completely ||
      store.settings?.is_address_public === false ||
      store.settings?.hide_location
    );
    if (isHidden) return null;

    const raw = store.address || store.settings?.address || store.location || "";
    const city = (store.city || store.settings?.city || "").trim();
    const state = (store.state || store.settings?.state || "").trim();

    return formatCanonicalAddress(raw, city, state);
  }, [store]);

  const hasSponsors = sponsors && sponsors.length > 0;
  const companyLegalFicha = useMemo(() => buildCompanyPublicLegalFicha(store), [store]);
  const companySeoGeoJsonLd = useMemo(() => buildCompanySeoGeoJsonLd(store), [store]);

  return (
    <div className="w-full max-w-6xl mx-auto space-y-4 sm:space-y-5 pb-20 md:pb-12 animate-in fade-in duration-200">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(companySeoGeoJsonLd)
            .replace(/</g, "\\u003c")
            .replace(/>/g, "\\u003e")
            .replace(/&/g, "\\u0026"),
        }}
      />
      {/* ── 1. NATIVE MOBILE HEADER CANÔNICO (Apple HIG / Safe Area) ── */}
      <NativeMobileHeader /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
        fallbackHref={backUrl}
        title={
          <div className="flex items-center gap-2 font-bold text-sm text-foreground">
            <span className="font-mono">@{store.slug || store.id?.slice(0, 8)}</span>
            <ShieldCheck className="size-4 text-primary fill-primary/20 shrink-0" />
          </div>
        }
        rightActions={
          <Button
            size="sm"
            variant="ghost"
            className="size-11 p-0 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/50 active:scale-95 transition-transform duration-200 cursor-pointer"
            onClick={handleShare}
            aria-label="Compartilhar Perfil"
          >
            <Share2 className="size-5" />
          </Button>
        }
        centerTitle={true}
        mobileOnly={true}
      />

      {/* ── BANNER DE REIVINDICAÇÃO DE NEGÓCIO (GHOST TENANTS / CLAIMING) ── */}
      {!isOwner && Boolean(
        store?.is_ghost ||
        settings?.is_ghost ||
        store?.is_crawled ||
        (source === "directory" && !store?.is_verified)
      ) && (
        <div className="rounded-lg bg-muted/20 border border-border/50 p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-none">
          <div className="flex items-center gap-3">
            <div className="size-8 sm:size-9 rounded-lg bg-card border border-border/40 text-foreground flex items-center justify-center shrink-0">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-2">
                <span>Você é proprietário(a) desta empresa?</span>
                <Badge variant="outline" className="text-xs font-mono py-0 px-2 border-warning/40 text-warning-strong ">
                  {store?.is_verified ? "Perfil Verificado" : "Aguardando Reivindicação"}
                </Badge>
              </div>
              <p className="text-xs sm:text-xs text-muted-foreground mt-1">
                Reivindique o perfil oficial gratuitamente para gerenciar cardápio, produtos, pedidos e horários.
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="outline"
            className="h-8 sm:h-9 px-4 rounded-lg font-medium text-xs shrink-0 w-full sm:w-auto cursor-pointer border-border/60 hover:bg-card text-foreground min-h-11 sm:min-h-0"
            onClick={() => setIsClaimModalOpen(true)}
          >
            Reivindicar Negócio
          </Button>
        </div>
      )}

      {/* Modal de Reivindicação de Negócio */}
      <ClaimBusinessModal
        isOpen={isClaimModalOpen}
        onClose={() => setIsClaimModalOpen(false)}
        listingId={store?.id || ""}
        businessName={store?.business_name || store?.name || "Esta Empresa"}
        onSuccess={() => {
          setIsClaimModalOpen(false);
          toast.success("Solicitação enviada com sucesso! Atualizando...");
          if (typeof window !== "undefined") {
            window.location.reload();
          }
        }}
      />

      {/* ── 2. CABEÇALHO DO PERFIL CANÔNICO (INSTAGRAM / THREADS / APPLE HIG — SEM CAPA) ── */}
      <div className="rounded-2xl bg-card border border-border/40 p-4 sm:p-6 space-y-4 shadow-xs">
        {/* Bloco de Identidade Canônico: Avatar 1:1 e Stats em Linha Horizontal */}
        <div className="flex items-center justify-between gap-4">
          {/* Avatar da Marca em Squircle 1:1 */}
          <div className="relative group shrink-0">
            <div className="size-20 sm:size-24 rounded-2xl bg-card border border-border/60 overflow-hidden flex items-center justify-center shadow-xs">
              {logoUrl && !logoLoadError ? (
                <img
                  src={logoUrl}
                  alt={store.name || store.business_name}
                  className="size-full object-cover select-none"
                  onError={() => setLogoLoadError(true)}
                />
              ) : (
                <span className="text-xl sm:text-2xl font-semibold bg-muted text-foreground font-mono">
                  {(store.name || store.business_name || "WD").slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
            {isOwner && (
              <button
                type="button"
                onClick={() => setIsEditCompanyModalOpen(true)}
                className="absolute inset-0 bg-background/70 text-foreground rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title="Alterar Logo da Marca"
              >
                <Camera className="size-4" />
                <span className="text-xs">Alterar</span>
              </button>
            )}
          </div>

          {/* Stats em Linha Horizontal Limpa (Padrão Threads / Instagram) */}
          <div className="flex items-center gap-4 sm:gap-8 flex-1 justify-around max-w-sm">
            <div className="text-center">
              <p className="text-base sm:text-lg font-semibold text-foreground font-mono tabular-nums leading-none">
                {catalog?.length || 0}
              </p>
              <p className="text-xs text-muted-foreground font-medium mt-1">Produtos</p>
            </div>
            <div className="text-center">
              <p className="text-base sm:text-lg font-semibold text-foreground font-mono tabular-nums leading-none">
                {store.followers_count || store.followersCount || 0}
              </p>
              <p className="text-xs text-muted-foreground font-medium mt-1">Seguidores</p>
            </div>
            <div className="text-center">
              <p className="text-base sm:text-lg font-semibold text-foreground font-mono tabular-nums leading-none">
                {store.likes_count || (Array.isArray(posts) ? posts.reduce((acc, p) => acc + (p.likes_count || p.likes || 0), 0) : 0)}
              </p>
              <p className="text-xs text-muted-foreground font-medium mt-1">Curtidas</p>
            </div>
          </div>
        </div>

        {/* Informações da Empresa & Badges Oficiais */}
        <div className="space-y-3">
          {/* Nome da Empresa & Badges Oficiais */}
          <div className="pt-2 border-t border-border/30 flex flex-col gap-2">
            <div className="flex flex-col gap-1">
              <div className="inline-flex items-center flex-wrap gap-2">
                <h1 className="text-xl md:text-2xl font-bold text-foreground tracking-tight text-balance line-clamp-2">
                  {store.name || store.business_name}
                </h1>
                {store.is_verified && (
                  <ShieldCheck className="size-4 text-primary fill-primary/20 shrink-0" />
                )}
                {isOwner && (
                  <Badge variant="secondary" className="h-5 px-2 text-xs font-bold rounded-full border border-border/60 bg-muted/60 text-foreground gap-1 shrink-0">
                    <Shield className="size-2.5 text-primary" />
                    <span>Admin</span>
                  </Badge>
                )}
                {store.slug && (
                  <span className="text-xs font-medium text-muted-foreground font-mono">
                    @{store.slug}
                  </span>
                )}
              </div>
            </div>

            {/* Nome da Empresa  [ 4.9 (120) • Nicho] — Avaliação 100% Dinâmica do BFF */}
            <div className="inline-flex items-center flex-wrap gap-2 text-xs text-muted-foreground">
              {realReviewsCount > 0 && realRatingAverage !== null ? (
                <button
                  type="button"
                  onClick={() => setActiveTab("avaliacoes")}
                  className="inline-flex items-center gap-1 font-bold text-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Star className="size-4 fill-warning text-warning-strong shrink-0" />
                  <span>{realRatingAverage.toFixed(1)}</span>
                  <span className="text-muted-foreground font-medium">({realReviewsCount})</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-muted-foreground font-medium">
                  <Star className="size-3 text-muted-foreground/50 shrink-0" />
                  <span>Sem avaliações</span>
                </span>
              )}
              <span className="text-muted-foreground/40">•</span>
              <span className="font-semibold text-foreground/90">
                {formatStoreCategory(store.category || store.type || (isGastronomy ? "gastronomia" : "Comércio Local"))}
              </span>
              {store.is_verified && (
                <>
                  <span className="text-muted-foreground/40">•</span>
                  <span className="text-success font-medium">Verificado</span>
                </>
              )}
            </div>
          </div>

          <SocialCardGeneratorModal
            open={isSocialStudioOpen}
            onOpenChange={setIsSocialStudioOpen}
            data={{
              title: store.name || store.business_name || "Empresa Local",
              subtitle: store.category || "Guia Comercial Waesy",
              badge: store.category || "Empresa Oficial",
              storeName: store.name || store.business_name,
              imageUrl: store.cover_url || store.logo_url || undefined,
            }}
          />

          {/* Bio / Descrição Formatada com Limite & Expansão */}
          {(store.description || settings.bio || settings.about) && (
            <div className="space-y-1 max-w-2xl">
              <p
                className={cn(
                  "text-xs sm:text-sm text-foreground/90 font-medium leading-relaxed whitespace-pre-line",
                  false
                )}
              >
                {store.description || settings.bio || settings.about}
              </p>
            </div>
          )}

          {/* Links e Localização Sanitizada (Única Renderização) */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {store.website && (
              <a
                href={store.website.startsWith("http") ? store.website : `https://${store.website}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
              >
                <Globe size={13} />
                <span>{store.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
              </a>
            )}

            {store.instagram && (
              <a
                href={`https://instagram.com/${store.instagram.replace(/^@/, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-foreground/80 font-semibold hover:underline"
              >
                <InstagramLogo size={13} className="text-primary" />
                <span>@{store.instagram.replace(/^@/, "")}</span>
              </a>
            )}

            {formattedAddress && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formattedAddress.mapsQuery)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground/80 hover:text-primary hover:underline cursor-pointer"
              >
                <MapPin className="size-4 text-primary shrink-0" />
                <span>{formattedAddress.display}</span>
              </a>
            )}

            {store.latitude && store.longitude && (
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${store.latitude},${store.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary font-bold hover:underline inline-flex items-center gap-1"
              >
                <Navigation className="size-3" />
                <span>Como Chegar</span>
              </a>
            )}
          </div>

          {/* ── BOTÕES DE AÇÃO ERGONÔMICOS (PADRÃO INSTAGRAM / APPLE HIG) — Imediatamente Abaixo da Bio ── */}
          <TetrisActionGrid>
            {isOwner ? (
              <>
                <Button
                  asChild
                  variant="outline"
                  className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center gap-2 shadow-none"
                >
                  <Link to="/workspace" search={{ storeId: store.id }}>
                    <Store className="size-4" />
                    <span>Workspace</span>
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setIsEditCompanyModalOpen(true)}
                  className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center gap-2 shadow-none cursor-pointer"
                >
                  <Edit3 className="size-4" />
                  <span>Editar</span>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setIsSocialStudioOpen(true)}
                  className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center shrink-0 shadow-none cursor-pointer"
                  title="Social Studio"
                >
                  <SlidersHorizontal className="size-4" />
                  <span className="hidden sm:inline ml-2">Studio</span>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center gap-2 shadow-none"
                >
                  <Link to="/app/$slug" params={{ slug: store.slug }}>
                    <Smartphone className="size-4 text-primary" />
                    <span>App Oficial</span>
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  onClick={handleShare}
                  aria-label="Compartilhar Perfil"
                  className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center gap-2 shadow-none cursor-pointer"
                >
                  <Share2 className="size-4 text-muted-foreground" />
                </Button>
              </>
            ) : (
              <>
                <Button
                  asChild
                  variant="outline"
                  className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center gap-2 shadow-none"
                >
                  <Link to="/app/$slug" params={{ slug: store.slug }}>
                    <Smartphone className="size-4 text-primary shrink-0" />
                    <span>App Oficial</span>
                  </Link>
                </Button>
                {whatsappNumber && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      trackAndOpenWhatsApp({
                        phone: whatsappNumber,
                        storeId: store.id || null,
                        entityType: "store",
                        entityId: store.id,
                        entityTitle: store.name || store.business_name,
                        niche: segment,
                        customMessage: `Olá! Vi o perfil oficial de ${store.name || store.business_name} no Waesy e gostaria de mais informações.`,
                      })
                    }
                    className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center gap-2 shadow-none cursor-pointer"
                  >
                    <WhatsappLogo size={15} weight="bold" className="text-success shrink-0" />
                    <span>WhatsApp</span>
                  </Button>
                )}

                {phoneCallNumber && (
                  <Button
                    asChild
                    variant="outline"
                    className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center gap-2 shadow-none"
                  >
                    <a href={`tel:${phoneCallNumber}`}>
                      <Phone size={14} className="text-primary shrink-0" />
                      <span>Ligar</span>
                    </a>
                  </Button>
                )}

                <ProductAiSdrChat
                  storeId={store.id}
                  storeName={store.name || store.business_name}
                  niche={segment}
                  triggerVariant="compact"
                />

                <Dialog open={isQuoteOpen} onOpenChange={setIsQuoteOpen}>
                  <DialogTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center gap-2 shadow-none cursor-pointer"
                    >
                      <PaperPlaneTilt size={14} weight="bold" className="text-muted-foreground shrink-0" />
                      <span>Orçamento</span>
                    </Button>
                  </DialogTrigger>

                  <DialogContent className="sm:max-w-md sm:rounded-lg sm:p-6 p-5">
                    <DialogHeader>
                      <DialogTitle className="text-base font-bold">
                        Solicitar Atendimento / Orçamento
                      </DialogTitle>
                      <DialogDescription className="text-xs">
                        Envie sua dúvida ou solicitação para a equipe de{" "}
                        {store.name || store.business_name}.
                      </DialogDescription>
                    </DialogHeader>

                    {hasQuoted ? (
                      <div className="py-6 text-center space-y-3">
                        <CheckCircle className="size-12 text-success mx-auto" />
                        <h4 className="font-bold text-sm">Solicitação Enviada!</h4>
                        <p className="text-xs text-muted-foreground">
                          A empresa recebeu sua mensagem e responderá pelo telefone ou e-mail informado.
                        </p>
                        <Button
                          size="sm"
                          onClick={() => {
                            setIsQuoteOpen(false);
                            setHasQuoted(false);
                          }}
                          className="rounded-lg font-bold text-xs mt-2"
                        >
                          Fechar
                        </Button>
                      </div>
                    ) : (
                      <form onSubmit={handleSendQuote} className="space-y-3 pt-2">
                        <div className="space-y-1">
                          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            Seu Nome Completo
                          </label>
                          <Input
                            value={quoteName}
                            onChange={(e) => setQuoteName(e.target.value)}
                            placeholder="Ex: Carlos Silva"
                            required
                            className="h-10 rounded-lg text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                              WhatsApp
                            </label>
                            <Input
                              value={quotePhone}
                              onChange={(e) => setQuotePhone(e.target.value)}
                              placeholder="(00) 00000-0000"
                              required
                              className="h-10 rounded-lg text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                              E-mail
                            </label>
                            <Input
                              type="email"
                              value={quoteEmail}
                              onChange={(e) => setQuoteEmail(e.target.value)}
                              placeholder="seu@email.com"
                              required
                              className="h-10 rounded-lg text-xs"
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            O que você precisa?
                          </label>
                          <Input
                            value={quoteService}
                            onChange={(e) => setQuoteService(e.target.value)}
                            placeholder="Ex: Orçamento de serviço, entrega personalizada..."
                            className="h-10 rounded-lg text-xs"
                          />
                        </div>
                        <Button
                          type="submit"
                          disabled={isSendingQuote}
                          className="w-full h-10 rounded-lg font-bold text-xs bg-foreground text-background mt-2 min-h-11 sm:min-h-0"
                        >
                          {isSendingQuote ? "Enviando..." : "Enviar Solicitação"}
                        </Button>
                      </form>
                    )}
                  </DialogContent>
                </Dialog>

                <Button
                  variant="outline"
                  onClick={handleShare}
                  aria-label="Compartilhar Perfil"
                  className="w-full h-11 min-h-11 px-3 rounded-lg font-semibold text-xs bg-muted/60 hover:bg-muted text-foreground border border-border/50 transition-colors inline-flex items-center justify-center gap-2 shadow-none cursor-pointer"
                >
                  <Share2 className="size-4 text-muted-foreground shrink-0" />
                  <span className="truncate">Compartilhar</span>
                </Button>
              </>
            )}
          </TetrisActionGrid>
        </div>
      </div>

{/* ── 3. NAVEGAÇÃO POR ABAS SILENCIOSA COM FÍSICA DE SCROLL (Apple HIG) ── */}
      <div className="space-y-6 pt-2">
        <div className="relative w-full">
          <div className="tab-list flex items-center gap-2 p-1 rounded-lg bg-muted/40 text-xs font-semibold overflow-x-auto snap-x snap-mandatory scrollbar-hide border border-border/40 scroll-smooth">
            {/* Aba 1: Vitrine / Início */}
            <button
              type="button"
              onClick={() => setActiveTab("vitrine")}
              className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                activeTab === "vitrine"
                  ? "bg-background text-foreground font-bold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <LayoutGrid className="size-4 sm:size-4" />
              <span>Vitrine</span>
            </button>

            {/* Aba 2: Catálogo / Cardápio — só existe com itens persistidos */}
            {catalog.length > 0 && <button
              type="button"
              onClick={() => setActiveTab("catalogo")}
              className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                activeTab === "catalogo"
                  ? "bg-background text-foreground font-bold border border-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <CatalogIcon className="size-4 sm:size-4" />
              <span>{catalogTabTitle}</span>
              {catalog.length > 0 && (
                <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground font-bold font-mono">
                  {catalog.length}
                </span>
              )}
            </button>}

            {/* Aba 3: Sobre — somente quando há dados institucionais persistidos */}
            {hasAboutData && <button
              type="button"
              onClick={() => setActiveTab("sobre")}
              className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                activeTab === "sobre"
                  ? "bg-background text-foreground font-bold border border-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Building2 className="size-4 sm:size-4" />
              <span>Sobre</span>
            </button>}

            {/* Aba 3B: Informações da Empresa (Ficha Cadastral, Cartão CNPJ, Endereço, CNAE, SEO/GEO e Backlinks) */}
            <button
              type="button"
              onClick={() => setActiveTab("informacoes")}
              className={cn(
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                activeTab === "informacoes"
                  ? "bg-background text-foreground font-bold border border-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileCheck className="size-4 sm:size-4" />
              <span>Informações da Empresa</span>
            </button>

            {/* Aba 4: Posts & Novidades — só existe com publicações persistidas */}
            {posts.length > 0 && <button
              type="button"
              onClick={() => setActiveTab("posts")}
              className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                activeTab === "posts"
                  ? "bg-background text-foreground font-bold border border-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <MessageSquare className="size-4 sm:size-4" />
              <span>Posts</span>
              {posts.length > 0 && (
                <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground font-bold font-mono">
                  {posts.length}
                </span>
              )}
            </button>}

            {/* Aba 5: Avaliações — só existe com avaliações persistidas */}
            {reviews.length > 0 && <button
              type="button"
              onClick={() => setActiveTab("avaliacoes")}
              className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                activeTab === "avaliacoes"
                  ? "bg-background text-foreground font-bold border border-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Star className="size-4 sm:size-4" />
              <span>Avaliações</span>
              {reviews.length > 0 && (
                <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground font-bold font-mono">
                  {reviews.length}
                </span>
              )}
            </button>}

            {/* Aba 6: Vagas — só existe com vagas persistidas */}
            {jobs.length > 0 && <button
              type="button"
              onClick={() => setActiveTab("vagas")}
              className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                activeTab === "vagas"
                  ? "bg-background text-foreground font-bold border border-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Briefcase className="size-4 sm:size-4" />
              <span>Vagas</span>
              {jobs.length > 0 && (
                <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground font-bold font-mono">
                  {jobs.length}
                </span>
              )}
            </button>}

            {/* Aba 7: Classificados da Empresa */}
            {ads.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("classificados")}
                className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                  "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                  activeTab === "classificados"
                    ? "bg-background text-foreground font-bold border border-border"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Tag className="size-4 sm:size-4" />
                <span>Classificados</span>
                <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground font-bold font-mono">
                  {ads.length}
                </span>
              </button>
            )}

            {/* Aba 8: Sorteios */}
            {concursos.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("concursos")}
                className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                  "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                  activeTab === "concursos"
                    ? "bg-background text-foreground font-bold border border-border"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Ticket className="size-4 sm:size-4" />
                <span>Sorteios</span>
                <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground font-bold font-mono">
                  {concursos.length}
                </span>
              </button>
            )}

            {/* Aba 9: Empresas Associadas / Rede de Parceiros */}
            {associatedMembers.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("associadas")}
                className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                  "h-11 min-h-11 flex-1 sm:flex-initial px-4 rounded-lg transition-colors duration-200 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer snap-start shrink-0 text-xs",
                  activeTab === "associadas"
                    ? "bg-background text-foreground font-bold border border-border"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Handshake className="size-4 sm:size-4" />
                <span>Empresas Associadas</span>
                <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground font-bold font-mono">
                  {associatedMembers.length}
                </span>
              </button>
            )}
          </div>

          {/* Fade-out visual de affordance no mobile */}
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 rounded-r-lg sm:hidden" />
        </div>

          {/* ── CONTEÚDO DA ABA 1: VITRINE MODULAR (WIX / APP BUILDER STYLE COM SCROLL INFINITO FINAL) ── */}
          {activeTab === "vitrine" && (
            <div className="space-y-8 animate-in fade-in duration-150">
              {/* Gestão Silenciosa (Apple HIG — Zero Texto Conversacional) */}
              {isOwner && (
                <div className="flex items-center justify-between py-1 px-1 gap-2">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Star className="size-4 text-primary" />
                    <span className="font-semibold text-foreground">Perfil no Marketplace</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="h-9 px-3 rounded-lg text-xs font-semibold gap-2 min-h-11 sm:min-h-0"
                    >
                      <Link to="/workspace/configuracoes/pwa" search={{ tab: undefined }}>
                        <Smartphone className="size-4 text-primary" />
                        <span>Configurar App Oficial</span>
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setIsSectionsEditorOpen(true)}
                      className="h-9 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer hover:bg-muted/60 text-muted-foreground hover:text-foreground min-h-11 sm:min-h-0"
                    >
                      <SlidersHorizontal className="size-4 text-primary" />
                      <span>Personalizar Perfil</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Encartes da Semana Automáticos (Se houver encartes ativos e a seção não estiver configurada) */}
              {flyersList.length > 0 &&
                !vitrineSections.some((s) => s.type === "promotional_flyers" && s.enabled) && (
                  <div className="space-y-2">
                    <PromotionalFlyersRail
                      flyers={flyersList}
                      storeName={store.name || store.business_name}
                      storeSlug={store.slug}
                    />
                  </div>
                )}

              {storePackages.length > 0 && (
                <div className="space-y-2">
                  <ServicePackagesRail packages={storePackages} />
                </div>
              )}

              {/* Renderização Dinâmica das Seções Configuradas */}
              {vitrineSections
                .filter((s) => {
                  if (!s.enabled) return false;
                  if (s.city_filter && s.city_filter !== "all") {
                    const currentCity = typeof window !== "undefined"
                      ? new URLSearchParams(window.location.search).get("cidade") || localStorage.getItem("waesy_selected_city")
                      : null;
                    if (currentCity && s.city_filter.toLowerCase() !== currentCity.toLowerCase()) {
                      return false;
                    }
                  }
                  return true;
                })
                .map((section) => {
                  if (section.type === "banners") {
                    if (!banners || banners.length === 0) return null;
                    return (
                      <div key={section.id} className="space-y-2">
                        <BannerHeroCarousel banners={banners} className="w-full rounded-lg overflow-hidden" />
                      </div>
                    );
                  }

                  if (section.type === "promotional_flyers") {
                    if (!flyersList || flyersList.length === 0) return null;
                    return (
                      <div key={section.id} className="space-y-2">
                        <PromotionalFlyersRail
                          flyers={flyersList}
                          title={section.title || "Encartes"}
                          storeName={store.name || store.business_name}
                          storeSlug={store.slug}
                        />
                      </div>
                    );
                  }

                  if (section.type === "custom_cards") {
                    const cards = section.cards || [];
                    if (cards.length === 0) return null;
                    return (
                      <div key={section.id} className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h2 className="text-base font-bold text-foreground tracking-tight">
                            {section.title || "Destaques"}
                          </h2>
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => setIsSectionsEditorOpen(true)}
                              className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Edit3 className="size-3" />
                              <span>Editar Cards</span>
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {cards.map((card) => {
                            const isWhatsAppAction = card.linkUrl === "whatsapp";
                            const isCatalogAction = card.linkUrl === "#catalogo";

                            const handleCardClick = () => {
                              if (isWhatsAppAction && whatsappNumber) {
                                trackAndOpenWhatsApp({
                                  phone: whatsappNumber,
                                  storeId: store.id || null,
                                  entityType: "store",
                                  entityId: store.id,
                                  entityTitle: store.name || store.business_name,
                                  niche: segment,
                                  customMessage: `Olá! Vi o destaque "${card.title}" no Waesy e gostaria de saber mais.`,
                                });
                              } else if (isCatalogAction) {
                                setActiveTab("catalogo");
                              } else if (card.linkUrl && card.linkUrl.startsWith("http")) {
                                window.open(card.linkUrl, "_blank", "noopener,noreferrer");
                              }
                            };

                            return (
                              <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
                                key={card.id}
                                onClick={handleCardClick}
                                className="group rounded-lg border border-border bg-card overflow-hidden hover:border-ring transition-colors duration-200 cursor-pointer flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {card.imageUrl ? (
                                  <div className="aspect-21/9 w-full overflow-hidden bg-muted relative">
                                    <img
                                      src={card.imageUrl}
                                      alt={card.title}
                                      className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                                      loading="lazy"
                                    />
                                    {card.tag && (
                                      <span className="absolute top-2.5 left-2.5 px-2 py-1 rounded-md bg-background border border-border text-xs font-bold text-foreground">
                                        {card.tag}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  card.tag && (
                                    <div className="p-4 pb-0">
                                      <span className="px-2 py-1 rounded-md bg-muted text-xs font-bold text-muted-foreground">
                                        {card.tag}
                                      </span>
                                    </div>
                                  )
                                )}
                                <div className="p-4 space-y-1">
                                  <h3 className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">
                                    {card.title}
                                  </h3>
                                  {card.subtitle && (
                                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                                      {card.subtitle}
                                    </p>
                                  )}
                                </div>
                                <div className="p-4 pt-0 flex items-center justify-between text-xs font-semibold text-primary">
                                  <span>{isWhatsAppAction ? "Falar no WhatsApp" : isCatalogAction ? "Ver no Catálogo" : "Saiba Mais"}</span>
                                  <ChevronRight className="size-4 group-hover:translate-x-0.5 transition-transform" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  if (section.type === "product_rail") {
                    if (!catalog || catalog.length === 0) return null;
                    const topProducts = catalog.slice(0, 8);

                    return (
                      <div key={section.id} className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h2 className="text-base font-bold text-foreground tracking-tight">
                            {section.title || "Mais Pedidos da Loja"}
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveTab("catalogo")}
                            className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span>Ver Catálogo Completo</span>
                            <ChevronRight className="size-3" />
                          </button>
                        </div>
                        <div className="tab-list flex gap-4 overflow-x-auto no-scrollbar pb-2">
                          {topProducts.map((p: any) => {
                            const priceCents = p.price_cents || p.price || 0;
                            const imageUrl = p.images?.[0] || p.image_url || null;

                            return (
                              <div
                                key={p.id}
                                className="w-56 shrink-0 rounded-lg border border-border/60 bg-card overflow-hidden hover:border-foreground/30 transition-colors duration-200 flex flex-col justify-between group"
                              >
                                <Link
                                  to="/produto/$slug"
                                  params={{ slug: p.slug || p.id }}
                                  className="block flex-1 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t-lg"
                                >
                                  {/* PLACEHOLDER OBRIGATÓRIO — nunca exibe card sem imagem */}
                                  <div className="aspect-square w-full overflow-hidden bg-muted/20 relative">
                                    {imageUrl ? (
                                      <img
                                        src={imageUrl}
                                        alt={p.title}
                                        className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <div className="size-full flex items-center justify-center">
                                        <Package className="size-10 text-muted-foreground/30" strokeWidth={1.5} />
                                      </div>
                                    )}
                                  </div>
                                  <div className="p-4 space-y-1 min-w-0">
                                    <h4 className="text-xs font-bold text-foreground line-clamp-2 leading-snug group-hover:text-primary transition-colors">{p.title}</h4>
                                    <p className="text-sm font-semibold text-foreground font-mono">
                                      {formatMoney(priceCents)}
                                    </p>
                                  </div>
                                </Link>
                                <div className="p-4 pt-0">
                                  <Button
                                    size="sm"
                                    onClick={() => handleAddToCart(p)}
                                    className="w-full h-11 min-h-11 rounded-lg font-bold text-xs bg-foreground text-background hover:bg-foreground/90 gap-1 cursor-pointer"
                                  >
                                    <Plus className="size-3" />
                                    <span>Adicionar</span>
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  if (section.type === "hotpages") {
                    if (!hotpages || hotpages.length === 0) return null;
                    return (
                      <div key={section.id} className="space-y-2">
                        <div className="tab-list flex gap-3 overflow-x-auto no-scrollbar pb-1 pt-1">
                          {hotpages.map((h: any) => (
                            <div key={h.id} className="shrink-0">
                              <DynamicMediaChip
                                label={h.title}
                                badge={h.badge_label || undefined}
                                mediaUrl={h.bg_media_url || undefined}
                                texture={h.bg_texture || undefined}
                                href={h.target_route || undefined}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }

                  if (section.type === "brand_story") {
                    const storyText = store.description || settings.bio || settings.about;
                    if (!storyText) return null;
                    return (
                      <div
                        key={section.id}
                        className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-3"
                      >
                        <div className="flex items-center gap-3">
                          <Store className="size-4 text-primary" />
                          <h3 className="text-sm font-bold text-foreground">
                            {section.title || "Sobre a Empresa"}
                          </h3>
                        </div>
                        <p className="text-xs sm:text-sm text-foreground/90 font-medium leading-relaxed whitespace-pre-line">
                          {storyText}
                        </p>
                      </div>
                    );
                  }

                  if (section.type === "infinite_feed") {
                    const feedProducts = (catalog || []).slice(0, 24);
                    if (feedProducts.length === 0) return null;
                    return (
                      <div key={section.id} className="space-y-4 pt-2 border-t border-border/40">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-foreground">
                            {section.title || "Catálogo Completo da Empresa"}
                          </h3>
                          <span className="text-xs font-mono text-muted-foreground">
                            {feedProducts.length} itens
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                          {feedProducts.map((p: any) => {
                            const priceCents = p.price_cents || p.price || 0;
                            const imageUrl = p.images?.[0] || p.image_url || null;
                            return (
                              <div
                                key={p.id}
                                className="rounded-lg border border-border/60 bg-card overflow-hidden flex flex-col justify-between"
                              >
                                <Link
                                  to="/produto/$slug"
                                  params={{ slug: p.slug || p.id }}
                                  className="block flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <div className="aspect-square w-full overflow-hidden bg-muted/20">
                                    {imageUrl ? (
                                      <img
                                        src={imageUrl}
                                        alt={p.title}
                                        className="size-full object-cover"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <div className="size-full flex items-center justify-center">
                                        <Package className="size-8 text-muted-foreground/30" />
                                      </div>
                                    )}
                                  </div>
                                  <div className="p-3 space-y-1">
                                    <h4 className="text-xs font-bold text-foreground line-clamp-2">
                                      {p.title}
                                    </h4>
                                    <p className="text-sm font-semibold font-mono text-foreground">
                                      {formatMoney(priceCents)}
                                    </p>
                                  </div>
                                </Link>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  return null;
                })}
            </div>
          )}

          {/* ── CONTEÚDO DA ABA 2: POSTS & NOVIDADES (MURAL SOCIAL COM FEED & GRID) ── */}
          {activeTab === "posts" && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Barra de Visualização: Grade de Fotos vs Feed */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground">
                  {posts.length} {posts.length === 1 ? "Publicação" : "Publicações"}
                </span>

                <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/40 border border-border/40 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setPostViewMode("grid")}
                    className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                      "size-8 rounded-lg flex items-center justify-center transition-colors duration-200 cursor-pointer min-h-11 sm:min-h-0 min-w-11 sm:min-w-0",
                      postViewMode === "grid"
                        ? "bg-background text-foreground "
                        : "text-muted-foreground hover:text-foreground"
                    )}
                    aria-label="Visualização em Grade"
                  >
                    <Grid className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPostViewMode("feed")}
                    className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                      "size-8 rounded-lg flex items-center justify-center transition-colors duration-200 cursor-pointer min-h-11 sm:min-h-0 min-w-11 sm:min-w-0",
                      postViewMode === "feed"
                        ? "bg-background text-foreground "
                        : "text-muted-foreground hover:text-foreground"
                    )}
                    aria-label="Visualização em Feed"
                  >
                    <List className="size-4" />
                  </button>
                </div>
              </div>

              {posts.length > 0 ? (
                postViewMode === "grid" ? (
                  /* Modo 1: Grade Editorial com UnifiedFeedCard (Instagram Media vs Threads Text Note) */
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
                    {posts.map((post: any) => (
                      <UnifiedFeedCard
                        key={post.id}
                        mode="grid"
                        onSelectPost={() => setLightboxPost(post)}
                        post={{
                          id: post.id,
                          content: post.content || post.content_text,
                          media_url: post.media_url || post.image_url || post.media_urls?.[0] || null,
                          media_urls: post.media_urls || [],
                          created_at: post.created_at,
                          likes_count: post.likes_count || 0,
                          comments_count: post.replies_count || post.comments_count || 0,
                          author: {
                            id: store.id,
                            full_name: store.name || store.business_name,
                            username: store.slug,
                            avatar_url: logoUrl || undefined,
                            is_verified: true,
                          },
                        }}
                      />
                    ))}
                  </div>
                ) : (
                  /* Modo 2: Feed Social com UnifiedFeedCard (Instagram Media vs Threads Text Note) */
                  <div className="space-y-4 max-w-2xl mx-auto">
                    {posts.map((post: any) => (
                      <UnifiedFeedCard
                        key={post.id}
                        mode="feed"
                        onSelectPost={() => setLightboxPost(post)}
                        post={{
                          id: post.id,
                          content: post.content || post.content_text,
                          media_url: post.media_url || post.image_url || post.media_urls?.[0] || null,
                          media_urls: post.media_urls || [],
                          created_at: post.created_at,
                          likes_count: post.likes_count || 0,
                          comments_count: post.replies_count || post.comments_count || 0,
                          author: {
                            id: store.id,
                            full_name: store.name || store.business_name,
                            username: store.slug,
                            avatar_url: logoUrl || undefined,
                            is_verified: true,
                          },
                        }}
                      />
                    ))}
                  </div>
                )
              ) : (
                <div className="py-16 text-center space-y-2 bg-muted/20 rounded-lg p-8 border border-border/60">
                  <MessageSquare className="size-10 text-muted-foreground/40 mx-auto" />
                  <h3 className="text-sm font-bold text-foreground">Nenhuma publicação recente</h3>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    A empresa ainda não realizou postagens sociais neste canal.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── CONTEÚDO DA ABA 3: CATÁLOGO COMPLETO / CARDÁPIO ── */}
          {activeTab === "catalogo" && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Barra de Busca e Categorias de Produtos */}
              {catalog.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                      <Input
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder={`Buscar no catálogo de ${store.name || store.business_name}...`}
                        className="pl-10 h-11 rounded-lg text-xs bg-card border-border/80"
                      />
                    </div>
                  </div>

                  {/* Chips de Categorias */}
                  {categories.length > 0 && (
                    <div className="tab-list flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                      <button
                        type="button"
                        onClick={() => setSelectedCategory("todas")}
                        className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                          "px-3 py-2 rounded-lg text-xs font-semibold transition-colors duration-200 shrink-0 cursor-pointer",
                          selectedCategory === "todas"
                            ? "bg-foreground text-background font-bold"
                            : "bg-muted/40 text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Todas as Opções
                      </button>
                      {categories.map((cat: any) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setSelectedCategory(cat.id)}
                          className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                            "px-3 py-2 rounded-lg text-xs font-semibold transition-colors duration-200 shrink-0 cursor-pointer",
                            selectedCategory === cat.id
                              ? "bg-foreground text-background font-bold"
                              : "bg-muted/40 text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {cat.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Grade de Produtos / Cardápio */}
              {filteredProducts.length > 0 ? (
                <div>
                  {/* Visualização Mobile: WhatsApp Minimalist List (Alta Densidade, 44px Touch Targets) */}
                  <div className="block sm:hidden divide-y divide-border/30 rounded-lg border border-border/40 bg-card overflow-hidden">
                    {filteredProducts.map((p: any) => {
                      const priceCents = p.price_cents || p.price || 0;
                      const imageUrl = p.images?.[0] || p.image_url || null;

                      return (
                        <div key={p.id} className="p-3 flex items-center justify-between gap-3">
                          <div className="size-20 min-w-20 rounded-lg bg-muted/20 border border-border/40 overflow-hidden shrink-0 flex items-center justify-center shadow-2xs">
                            {imageUrl ? (
                              <img src={imageUrl} alt={p.title} className="size-full object-cover" loading="lazy" />
                            ) : (
                              <Package className="size-5 text-muted-foreground/40" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-xs font-bold text-foreground line-clamp-1 leading-tight">{p.title}</h4>
                              {p.is_mined && (
                                <span className="text-xs font-mono px-1 py-0 rounded border border-border/60 text-muted-foreground">
                                  Web
                                </span>
                              )}
                            </div>
                            {p.description && (
                              <p className="text-xs text-muted-foreground line-clamp-1">{p.description}</p>
                            )}
                            <div className="text-xs font-semibold font-mono text-foreground">
                              {formatMoney(priceCents)}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {p.is_mined && isOwner && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleImportMinedProduct(p)}
                                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 border-primary/30 text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                title="Importar para o Catálogo Oficial"
                              >
                                <Plus className="size-4" />
                                <span className="text-xs">Importar</span>
                              </Button>
                            )}
                            <Button
                              size="sm"
                              onClick={() => handleAddToCart(p)}
                              className="h-11 min-h-11 px-4 rounded-lg font-bold text-xs bg-foreground text-background hover:bg-foreground/90 gap-2 cursor-pointer shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Plus className="size-4" />
                              <span>Adicionar</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Visualização Desktop: Grid de Cards Horizontais (DL-32 max 2 cols >=400px) */}
                  <div className="hidden sm:grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {filteredProducts.map((p: any) => {
                      const priceCents = p.price_cents || p.price || 0;
                      const imageUrl = p.images?.[0] || p.image_url || null;

                      return (
                        <div
                          key={p.id}
                          className="flex flex-col justify-between rounded-lg border border-border bg-card overflow-hidden hover:border-ring transition-colors duration-200 group"
                        >
                          <div className="flex items-start gap-3 p-4">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-sm font-bold text-foreground line-clamp-2 text-anti-truncate leading-snug">
                                  {p.title}
                                </h3>
                                {p.is_mined && (
                                  <Badge variant="outline" className="text-xs font-mono px-2 py-1 border-border">
                                    Catálogo Web
                                  </Badge>
                                )}
                              </div>
                              {p.description && (
                                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                                  {p.description}
                                </p>
                              )}
                              <div className="pt-2">
                                <span className="text-sm font-semibold text-foreground font-mono">
                                  {formatMoney(priceCents)}
                                </span>
                              </div>
                            </div>

                            {/* Foto 1:1 do Produto */}
                            {imageUrl && (
                              <div className="size-20 sm:size-24 rounded-lg overflow-hidden bg-muted/30 shrink-0">
                                <img
                                  src={imageUrl}
                                  alt={p.title}
                                  className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  loading="lazy"
                                />
                              </div>
                            )}
                          </div>

                          {/* Botões de Ação com Touch Target 44px */}
                          <div className="p-3 pt-0 flex items-center justify-end gap-2">
                            {p.is_mined && isOwner && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleImportMinedProduct(p)}
                                className="rounded-lg h-10 px-3 font-semibold text-xs border-primary/30 text-primary gap-1 cursor-pointer min-h-11 sm:min-h-0"
                              >
                                <Plus className="size-4" />
                                <span>Importar</span>
                              </Button>
                            )}
                            <Button
                              size="sm"
                              onClick={() => handleAddToCart(p)}
                              className="rounded-lg h-11 min-h-11 px-4 font-bold text-xs bg-foreground text-background hover:bg-foreground/90 gap-2 cursor-pointer w-full sm:w-auto shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Plus className="size-4" />
                              <span>Adicionar</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : catalog.length > 0 ? (
                <div className="py-16 text-center space-y-2 bg-muted/20 rounded-lg p-6">
                  <Search className="size-8 text-muted-foreground/40 mx-auto" />
                  <p className="text-xs font-semibold text-foreground">
                    Nenhum item encontrado para "{productSearch}".
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setProductSearch("");
                      setSelectedCategory("todas");
                    }}
                    className="rounded-lg text-xs"
                  >
                    Limpar Filtros
                  </Button>
                </div>
              ) : (
                <div className="py-16 text-center space-y-4 bg-muted/20 rounded-lg p-8 border border-border/60">
                  <Briefcase className="size-10 text-muted-foreground/40 mx-auto" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-foreground">
                      Atendimento
                    </h3>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto">
                      Esta empresa presta serviços e atendimento personalizado. Entre em contato diretamente pelo WhatsApp para orçamentos e agendamentos.
                    </p>
                  </div>
                  {whatsappNumber && (
                    <Button
                      onClick={() =>
                        trackAndOpenWhatsApp({
                          phone: whatsappNumber,
                          storeId: store.id || null,
                          entityType: "store",
                          entityId: store.id,
                          entityTitle: store.name || store.business_name,
                          niche: segment,
                          customMessage: `Olá! Gostaria de um orçamento ou informações sobre seus serviços.`,
                        })
                      }
                      className="rounded-lg h-10 px-5 font-bold text-xs bg-foreground text-background hover:bg-foreground/90 gap-2 cursor-pointer mx-auto min-h-11 sm:min-h-0"
                    >
                      <WhatsappLogo size={16} weight="bold" />
                      <span>Falar no WhatsApp</span>
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── CONTEÚDO DA ABA 4: VAGAS & EMPREGOS ── */}
          {activeTab === "vagas" && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Card de Inteligência de Empregador e Cultura Corporativa */}
              {employerStats && (employerStats.recommendRate != null || employerStats.avgSalaryCents != null || employerStats.reviewsCount > 0 || employerStats.avgRating != null) && (
                <div className="p-5 rounded-lg bg-card border border-border/70 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/40 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Building2 className="size-4 text-primary" />
                        <h3 className="text-sm font-bold text-foreground">Inteligência de Empregador</h3>
                        <Badge variant="outline" className="text-xs font-mono bg-primary/5 text-primary border-primary/20">
                          Verificado Waesy
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Transparência salarial e métricas de clima organizacional baseadas em colaboradores.
                      </p>
                    </div>
                    {employerStats.avgRating && (
                      <div className="flex items-center gap-2 bg-warning/10 text-warning-strong px-3 py-2 rounded-lg border border-warning/20 shrink-0">
                        <Star className="size-4 fill-warning text-muted-foreground" />
                        <span className="text-sm font-semibold font-mono">{employerStats.avgRating} / 5.0</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="p-4 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                      <span className="text-xs text-muted-foreground font-medium flex items-center gap-2">
                        <Award className="size-4 text-primary" /> Recomendação
                      </span>
                      <p className="text-base font-semibold text-foreground font-mono">
                        {employerStats.recommendRate != null ? `${employerStats.recommendRate}%` : null}
                      </p>
                      <span className="text-xs text-muted-foreground block">
                        recomendam a empresa
                      </span>
                    </div>

                    <div className="p-4 rounded-lg bg-muted/30 border border-border/40 space-y-1">
                      <span className="text-xs text-muted-foreground font-medium flex items-center gap-2">
                        <Briefcase className="size-4 text-success" /> Média Salarial
                      </span>
                      <p className="text-base font-semibold text-foreground font-mono">
                        {employerStats.avgSalaryCents ? formatMoney(employerStats.avgSalaryCents) : null}
                      </p>
                      <span className="text-xs text-muted-foreground block">
                        remuneração informada
                      </span>
                    </div>

                    <div className="p-4 rounded-lg bg-muted/30 border border-border/40 space-y-1 col-span-2 sm:col-span-1">
                      <span className="text-xs text-muted-foreground font-medium flex items-center gap-2">
                        <FileCheck className="size-4 text-sky-600" /> Avaliações
                      </span>
                      <p className="text-base font-semibold text-foreground font-mono">
                        {employerStats.reviewsCount > 0 ? employerStats.reviewsCount : null}
                      </p>
                      <span className="text-xs text-muted-foreground block">
                        depoimentos anônimos
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {jobs.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {jobs.map((j: any) => (
                    <div
                      key={j.id}
                      className="p-5 rounded-lg border border-border/60 bg-card space-y-3 hover:border-foreground/30 transition-colors duration-200"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-foreground">{j.title}</h3>
                          <span className="text-xs text-muted-foreground font-mono">
                            {[j.city || store.city, j.contract_type].filter(Boolean).join(" • ")}
                          </span>
                        </div>
                        {j.salary_range && (
                          <Badge variant="outline" className="text-xs font-mono font-bold">
                            {j.salary_range}
                          </Badge>
                        )}
                      </div>

                      {j.description && (
                        <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                          {j.description}
                        </p>
                      )}

                      <Button
                        asChild
                        size="sm"
                        className="rounded-lg h-9 px-4 font-bold text-xs bg-foreground text-background w-full min-h-11 sm:min-h-0"
                      >
                        <Link to="/empregos/$id" params={{ id: j.id }}>
                          <span>Candidatar-se</span>
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-16 text-center space-y-2 bg-muted/20 rounded-lg p-8 border border-border/60">
                  <Briefcase className="size-10 text-muted-foreground/40 mx-auto" />
                  <h3 className="text-sm font-bold text-foreground">Sem vagas abertas no momento</h3>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    Novas oportunidades serão divulgadas diretamente nesta aba assim que abrirem.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── CONTEÚDO DA ABA: CLASSIFICADOS DA EMPRESA (Strict Data Scoping) ── */}
          {activeTab === "classificados" && ads.length > 0 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {ads.map((ad: any) => {
                  const firstImage = ad.images && Array.isArray(ad.images) && ad.images.length > 0 ? ad.images[0] : null;
                  return (
                    <Link
                      key={ad.id}
                      to="/classificados/$id"
                      params={{ id: ad.id }}
                      className="group flex flex-col rounded-lg bg-card border border-border overflow-hidden hover:border-ring transition-colors duration-200 cursor-pointer"
                    >
                      <div className="aspect-16/10 w-full bg-muted relative overflow-hidden">
                        {firstImage ? (
                          <img
                            src={firstImage}
                            alt={ad.title}
                            className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="size-full flex items-center justify-center text-muted-foreground">
                            <Tag className="size-8 text-muted-foreground" />
                          </div>
                        )}
                        {ad.deal_type && (
                          <span className="absolute top-2.5 left-2.5 text-xs font-bold uppercase tracking-wider px-2 py-1 rounded-full bg-background text-foreground border border-border">
                            {ad.deal_type === "sale" ? "Venda" : ad.deal_type === "rent" ? "Aluguel" : ad.deal_type}
                          </span>
                        )}
                      </div>
                      <div className="p-4 flex flex-col flex-1 justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-foreground line-clamp-2 text-anti-truncate group-hover:text-primary transition-colors">
                            {ad.title}
                          </h4>
                          {ad.category && (
                            <span className="text-xs text-muted-foreground capitalize">
                              {ad.category}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-border/40">
                          <span className="text-sm font-semibold font-mono text-foreground">
                            {ad.price_cents ? formatMoney(ad.price_cents) : "Sob Consulta"}
                          </span>
                          <span className="text-xs text-primary font-semibold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                            Ver anúncio →
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── CONTEÚDO DA ABA 5: AVALIAÇÕES VERIFICADAS ── */}
          {activeTab === "avaliacoes" && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="space-y-4">
                <div className="p-5 rounded-lg bg-card border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="size-12 rounded-lg bg-warning/10 text-warning-strong flex items-center justify-center font-semibold text-xl font-mono">
                      {store.rating ? Number(store.rating).toFixed(1) : "—"}
                    </div>
                    <div>
                      <div className="flex items-center text-muted-foreground">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={cn(
                              "size-4",
                              store.rating && s <= Math.round(Number(store.rating))
                                ? "fill-warning text-warning-strong"
                                : "text-muted-foreground/30",
                            )}
                          />
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {reviews.length > 0
                          ? `Baseado em ${reviews.length} ${reviews.length === 1 ? "avaliação" : "avaliações"} de clientes verificados.`
                          : store.reviews_count
                          ? `Baseado em ${store.reviews_count} avaliações de clientes verificados.`
                          : "Ainda não há avaliações registradas para esta empresa."}
                      </p>
                    </div>
                  </div>
                </div>

                {reviews.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {reviews.map((r: any) => (
                      <div
                        key={r.id}
                        className="p-4 rounded-lg border border-border/60 bg-card space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center text-muted-foreground">
                            {Array.from({ length: Math.max(1, Math.min(5, Number(r.rating) || 5)) }).map((_, i) => (
                              <Star key={i} className="size-3 fill-warning" />
                            ))}
                          </div>
                          <span className="text-xs text-muted-foreground font-mono">
                            {formatDate(r.created_at)}
                          </span>
                        </div>
                        {r.product_name && (
                          <Badge variant="outline" className="text-xs">
                            {r.product_name}
                          </Badge>
                        )}
                        <p className="text-xs text-foreground leading-relaxed">
                          {r.comment || "Ótimo atendimento, produtos de primeira e entrega no prazo!"}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 rounded-lg bg-card border border-border/60 text-center space-y-2">
                    <Star className="size-8 text-muted-foreground/40 mx-auto" />
                    <p className="text-xs text-muted-foreground">
                      Esta empresa mantém nota máxima com excelente histórico de atendimento local.
                    </p>
                  </div>
                )}
              </div>

              {/* Seção de Avaliações de Empregador & Clima Interno */}
              {employerStats && (
                <div className="space-y-4 pt-4 border-t border-border/60">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                        <Briefcase className="size-4 text-primary" />
                        Depoimentos de Colaboradores (Clima de Trabalho)
                      </h4>
                      <p className="text-xs text-muted-foreground mt-1">
                        Transparência de equipe e avaliação interna de gestão e benefícios.
                      </p>
                    </div>
                    {employerStats.avgRating && (
                      <Badge variant="outline" className="font-mono text-xs font-bold text-warning-strong bg-warning/10 border-warning/20">
                         {employerStats.avgRating} / 5.0
                      </Badge>
                    )}
                  </div>

                  {employerStats.recentReviews && employerStats.recentReviews.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {employerStats.recentReviews.map((rev: any, idx: number) => (
                        <div
                          key={idx}
                          className="p-4 rounded-lg border border-border/60 bg-muted/20 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center text-muted-foreground">
                              {Array.from({ length: Math.max(0, Math.min(5, Number(rev.company_rating) || 0)) }).map((_, i) => (
                                <Star key={i} className="size-3 fill-warning" />
                              ))}
                            </div>
                          {rev.exit_reason && (
                            <Badge variant="outline" className="text-xs text-muted-foreground">
                              {rev.exit_reason}
                            </Badge>
                          )}
                        </div>
                          {rev.review_text && (
                            <p className="text-xs text-foreground leading-relaxed italic">
                              "{rev.review_text}"
                            </p>
                          )}
                          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/30">
                            <span>{rev.would_recommend ? " Recomenda a empresa" : "Não recomendou"}</span>
                            {rev.salary_cents ? <span>{formatMoney(rev.salary_cents)}</span> : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 rounded-lg bg-muted/20 border border-border/40 text-center">
                      <p className="text-xs text-muted-foreground">
                        {employerStats.recommendRate != null && employerStats.reviewsCount > 0
                          ? `Índice de aprovação de ${employerStats.recommendRate}% baseado em ${employerStats.reviewsCount} registros de colaboradores.`
                          : null}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── CONTEÚDO DA ABA 6: PATROCINADORES & APOIADORES ── */}
          {activeTab === "patrocinadores" && hasSponsors && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-4">
                {sponsors.map((sp: any) => (
                  <div
                    key={sp.id}
                    className="p-5 rounded-lg border border-border bg-card flex flex-col justify-between space-y-3 hover:border-ring transition-colors duration-200"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-xs uppercase font-bold",
                            sp.tier === "gold"
                              ? "bg-muted text-warning-strong border-border"
                              : sp.tier === "silver"
                              ? "bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                              : "bg-muted border-border text-muted-foreground"
                          )}
                        >
                          {sp.tier || "Apoiador Oficial"}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-3 pt-1">
                        {sp.logo_url ? (
                          <img
                            src={sp.logo_url}
                            alt={sp.name}
                            className="size-12 rounded-lg object-contain bg-muted border border-border p-1"
                          />
                        ) : (
                          <div className="size-12 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                            {sp.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <h4 className="text-sm font-bold text-foreground">{sp.name}</h4>
                          {sp.description && (
                            <p className="text-xs text-muted-foreground line-clamp-1">
                              {sp.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {sp.website_url && (
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="rounded-lg h-9 px-3 text-xs font-semibold w-full gap-2 min-h-11 sm:min-h-0"
                      >
                        <a href={sp.website_url} target="_blank" rel="noopener noreferrer">
                          <span>{sp.cta_label || "Conhecer Parceiro"}</span>
                          <ExternalLink className="size-3" />
                        </a>
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── CONTEÚDO DA ABA 6: SOBRE & ATENDIMENTO (CANÔNICO) ── */}
          {activeTab === "sobre" && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. Horários de Atendimento */}
                <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="size-4 text-primary" />
                      <h3 className="text-sm font-bold text-foreground">Horários de Atendimento</h3>
                    </div>
                    {openStatus && (
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-xs font-mono font-bold",
                          openStatus.isOpenNow
                            ? "border-success/40 text-success bg-success/10"
                            : "border-border/60 text-muted-foreground bg-muted/20"
                        )}
                      >
                        {openStatus.isOpenNow ? "Aberto Agora" : "Fechado"}
                      </Badge>
                    )}
                  </div>

                  <p className="text-xs text-muted-foreground font-medium">
                    {scheduleSummary}
                  </p>

                  <div className="divide-y divide-border/30 pt-1 text-xs">
                    {WEEKDAYS_ORDER.map((d) => {
                      const daySched = weeklySchedule ? (weeklySchedule as any)[d.key] : null;
                      const isOpen = daySched?.open && Array.isArray(daySched.intervals) && daySched.intervals.length > 0;
                      return (
                        <div key={d.key} className="py-2 flex items-center justify-between">
                          <span className="font-medium text-foreground">{d.label}</span>
                          <span className={cn("font-mono", isOpen ? "text-foreground" : "text-muted-foreground")}>
                            {isOpen
                              ? daySched.intervals.map((i: any) => `${i.from} às ${i.to}`).join(" • ")
                              : "Fechado"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Localização */}
                <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-4 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <MapPin className="size-4 text-primary" />
                      <h3 className="text-sm font-bold text-foreground">Localização</h3>
                    </div>

                    {formattedAddress ? (
                      <div className="space-y-2">
                        <p className="text-xs sm:text-sm text-foreground font-medium leading-relaxed">
                          {formattedAddress.display}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {[store.city || store.settings?.city, store.state || store.settings?.state].filter(Boolean).join(" — ")}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Endereço sob consulta diretamente com o atendimento da empresa.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    {formattedAddress && (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="flex-1 h-9 rounded-lg text-xs font-semibold gap-2 min-h-11 sm:min-h-0"
                      >
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formattedAddress.mapsQuery)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Navigation className="size-4" />
                          <span>Abrir no Maps</span>
                        </a>
                      </Button>
                    )}

                    {store.latitude && store.longitude && (
                      <Button
                        asChild
                        size="sm"
                        className="flex-1 h-9 rounded-lg text-xs font-bold gap-2 bg-foreground text-background min-h-11 sm:min-h-0"
                      >
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${store.latitude},${store.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Navigation className="size-4" />
                          <span>Como Chegar</span>
                        </a>
                      </Button>
                    )}
                  </div>
                </div>

                {/* 3. Pagamentos */}
                <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-3">
                  <div className="flex items-center gap-2">
                    <CreditCard className="size-4 text-primary" />
                    <h3 className="text-sm font-bold text-foreground">Pagamentos</h3>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between py-1 border-b border-border/30">
                      <span className="text-muted-foreground">PIX Instantâneo</span>
                      <span className="font-semibold text-success">Disponível</span>
                    </div>
                    <div className="flex items-center justify-between py-1 border-b border-border/30">
                      <span className="text-muted-foreground">Cartões de Crédito / Débito</span>
                      <span className="font-semibold text-foreground">Aceita no local / entrega</span>
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="text-muted-foreground">Dinheiro / À Vista</span>
                      <span className="font-semibold text-foreground">Sim</span>
                    </div>
                  </div>

                  <div className="pt-2 flex flex-wrap gap-2">
                    {orderTypes.delivery && (
                      <Badge variant="outline" className="text-xs gap-1">
                        <Truck className="size-3" /> Delivery
                      </Badge>
                    )}
                    {orderTypes.takeout && (
                      <Badge variant="outline" className="text-xs gap-1">
                        <Package className="size-3" /> Retirada no Balcão
                      </Badge>
                    )}
                    {orderTypes.dine_in && (
                      <Badge variant="outline" className="text-xs gap-1">
                        <UtensilsCrossed className="size-3" /> Consumo no Local
                      </Badge>
                    )}
                  </div>
                </div>

                {/* 4. Canais Oficiais de Contato */}
                <div className="p-5 sm:p-6 rounded-lg bg-card border border-border/60 space-y-3">
                  <div className="flex items-center gap-2">
                    <Phone className="size-4 text-primary" />
                    <h3 className="text-sm font-bold text-foreground">Canais de Atendimento</h3>
                  </div>

                  <div className="space-y-2 text-xs">
                    {whatsappNumber && (
                      <div className="flex items-center justify-between py-1 border-b border-border/30">
                        <span className="text-muted-foreground flex items-center gap-2">
                          <WhatsappLogo size={14} className="text-success" /> WhatsApp
                        </span>
                        <span className="font-mono font-medium text-foreground">{whatsappNumber}</span>
                      </div>
                    )}
                    {phoneCallNumber && (
                      <div className="flex items-center justify-between py-1 border-b border-border/30">
                        <span className="text-muted-foreground flex items-center gap-2">
                          <Phone size={14} /> Telefone
                        </span>
                        <span className="font-mono font-medium text-foreground">{phoneCallNumber}</span>
                      </div>
                    )}
                    {store.email && (
                      <div className="flex items-center justify-between py-1 border-b border-border/30">
                        <span className="text-muted-foreground">E-mail</span>
                        <span className="font-medium text-foreground">{store.email}</span>
                      </div>
                    )}
                    {store.instagram && (
                      <div className="flex items-center justify-between py-1">
                        <span className="text-muted-foreground flex items-center gap-2">
                          <InstagramLogo size={14} /> Instagram
                        </span>
                        <span className="font-medium text-foreground">@{store.instagram.replace(/^@/, '')}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 5. Atendimento por Setor */}
              <div className="p-5 sm:p-6 rounded-lg bg-card border border-border space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="size-4 text-foreground" />
                    <h3 className="text-sm font-bold text-foreground">Atendimento por Setor</h3>
                  </div>
                  <Badge variant="outline" className="text-xs font-mono font-semibold w-fit border-border text-foreground bg-muted">
                    Resposta Média
                  </Badge>
                </div>

                <p className="text-xs text-muted-foreground">
                  Consulte os horários de operação e canais dedicados para cada departamento da empresa.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  {departmentSchedules.map((dept) => {
                    const targetPhone = dept.phone || whatsappNumber || phoneCallNumber;
                    return (
                      <div
                        key={dept.id}
                        className="p-4 rounded-lg bg-muted/20 border border-border/50 space-y-3 flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-xs text-foreground truncate">
                              {dept.name}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-xs px-2 py-1 font-bold uppercase",
                                dept.is24h
                                  ? "border-blue-500/40 text-blue-600 bg-blue-500/10"
                                  : dept.isOpenNow
                                  ? "border-success/40 text-success bg-success/10"
                                  : "border-border/60 text-muted-foreground bg-muted/20"
                              )}
                            >
                              {dept.is24h ? "24 Horas" : dept.isOpenNow ? "Aberto" : "Fechado"}
                            </Badge>
                          </div>

                          <div className="space-y-1 text-xs">
                            <div className="flex items-center gap-2 text-muted-foreground">
                              <Clock className="size-3 text-muted-foreground shrink-0" />
                              <span className="font-mono text-foreground font-medium">{dept.hours}</span>
                            </div>
                            <p className="text-xs text-muted-foreground pl-4">
                              {dept.daysDescription}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-border/40">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground text-xs">Retorno:</span>
                            <span className="font-semibold text-xs text-primary font-mono">
                              {dept.responseTime}
                            </span>
                          </div>

                          {targetPhone && (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                trackAndOpenWhatsApp({
                                  phone: targetPhone,
                                  storeId: store.id,
                                  entityType: "store",
                                  entityId: store.id,
                                  entityTitle: store.name,
                                  customMessage: `Olá! Gostaria de falar com o setor de ${dept.name} da empresa ${store.name}.`,
                                });
                              }}
                              className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer border-border/70 hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              <WhatsappLogo size={16} className="text-success shrink-0" />
                              <span className="truncate">Falar com {dept.name.split(" ")[0]}</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ── CONTEÚDO DA ABA INFORMAÇÕES DA EMPRESA (FICHA CADASTRAL, CARTÃO CNPJ, DADOS PÚBLICOS, GEO & BACKLINKS) ── */}
          {(activeTab === "informacoes" || activeTab === "sobre") && (
            <section
              aria-labelledby="company-legal-ficha-heading"
              className="space-y-6 rounded-lg border border-border/60 bg-card p-5 sm:p-6 animate-in fade-in duration-150"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/50 pb-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <FileCheck className="size-4 text-primary" />
                    <h2 id="company-legal-ficha-heading" className="text-base font-bold text-foreground">
                      Informações da Empresa e Cartão CNPJ
                    </h2>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Dados públicos validados, ficha cadastral, localização GEO e autoridade digital indexada.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-xs font-mono border-primary/30 text-primary bg-primary/5">
                    Situação: {companyLegalFicha.registrationStatus}
                  </Badge>
                  <Badge variant="outline" className="text-xs font-mono">
                    Score de Dados: {companyLegalFicha.dataCompletenessScore}%
                  </Badge>
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div className="space-y-1 rounded-lg border border-border/40 bg-muted/20 p-4">
                  <dt className="text-muted-foreground font-medium">Razão Social / Nome Empresarial</dt>
                  <dd className="text-sm font-bold text-foreground break-words">
                    {companyLegalFicha.corporateName}
                  </dd>
                </div>

                <div className="space-y-1 rounded-lg border border-border/40 bg-muted/20 p-4">
                  <dt className="text-muted-foreground font-medium">Nome Fantasia</dt>
                  <dd className="text-sm font-bold text-foreground break-words">
                    {companyLegalFicha.tradeName}
                  </dd>
                </div>

                <div className="space-y-1 rounded-lg border border-border/40 bg-muted/20 p-4">
                  <dt className="text-muted-foreground font-medium">CNPJ Oficial</dt>
                  <dd className="text-sm font-mono font-bold text-foreground">
                    {companyLegalFicha.cnpjFormatted || "Cadastro Regional Ativo (Em Validação CNPJ)"}
                  </dd>
                </div>

                <div className="space-y-1 rounded-lg border border-border/40 bg-muted/20 p-4">
                  <dt className="text-muted-foreground font-medium">Atividade Econômica Principal (CNAE)</dt>
                  <dd className="text-foreground font-medium">
                    {companyLegalFicha.mainCnae
                      ? `${companyLegalFicha.mainCnae.code} — ${companyLegalFicha.mainCnae.description}`
                      : "Comércio e Serviços Regionais"}
                  </dd>
                </div>

                <div className="space-y-1 rounded-lg border border-border/40 bg-muted/20 p-4">
                  <dt className="text-muted-foreground font-medium">Natureza Jurídica e Porte</dt>
                  <dd className="text-foreground font-medium">
                    {[companyLegalFicha.legalNature, companyLegalFicha.companySize].filter(Boolean).join(" • ")}
                  </dd>
                </div>

                <div className="space-y-1 rounded-lg border border-border/40 bg-muted/20 p-4">
                  <dt className="text-muted-foreground font-medium">Início de Atividade / Status</dt>
                  <dd className="text-foreground font-mono font-medium">
                    {companyLegalFicha.openingDate
                      ? `${companyLegalFicha.openingDate} (${companyLegalFicha.registrationStatus})`
                      : `Cadastro Ativo (${companyLegalFicha.registrationStatus})`}
                  </dd>
                </div>

                <div className="space-y-1 rounded-lg border border-border/40 bg-muted/20 p-4 sm:col-span-2">
                  <dt className="text-muted-foreground font-medium">Endereço Cadastral Completo e Região GEO</dt>
                  <dd className="text-foreground font-medium leading-relaxed">
                    {companyLegalFicha.address.fullDisplay}
                    {companyLegalFicha.address.cep ? ` • CEP: ${companyLegalFicha.address.cep}` : ""}
                  </dd>
                </div>

                <div className="space-y-1 rounded-lg border border-border/40 bg-muted/20 p-4">
                  <dt className="text-muted-foreground font-medium">Coordenadas Geográficas (GEO / ICBM)</dt>
                  <dd className="text-foreground font-mono">
                    {companyLegalFicha.seoGeo.geoPosition || `${companyLegalFicha.address.city} - ${companyLegalFicha.address.state}`}
                  </dd>
                </div>
              </dl>

              {companyLegalFicha.secondaryCnaes.length > 0 && (
                <div className="space-y-2 border-t border-border/40 pt-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Atividades Secundárias (CNAEs Complementares)
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {companyLegalFicha.secondaryCnaes.slice(0, 8).map((cnae, idx) => (
                      <Badge key={idx} variant="outline" className="text-xs font-mono">
                        {cnae.code} — {cnae.description}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2 border-t border-border/40 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Resumo Estruturado para Buscadores e Agentes IA (SEO / GEO / WebMCP)
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {companyLegalFicha.seoGeo.geoEntitySummary}
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <a
                    href={companyLegalFicha.backlinks.canonicalStoreUrl}
                    className="inline-flex h-11 min-h-11 items-center justify-center rounded-lg border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Endereço Oficial da Vitrine
                  </a>
                  <a
                    href={companyLegalFicha.backlinks.canonicalDirectoryUrl}
                    className="inline-flex h-11 min-h-11 items-center justify-center rounded-lg border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Registro no Diretório Oficial
                  </a>
                  {companyLegalFicha.backlinks.externalWebsiteUrl && (
                    <a
                      href={companyLegalFicha.backlinks.externalWebsiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-11 min-h-11 items-center justify-center rounded-lg border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Website Oficial Verificado
                    </a>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* ── CONTEÚDO DA ABA 7: SORTEIOS DA LOJA ── */}
          {activeTab === "concursos" && concursos.length > 0 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {concursos.map((c: any) => {
                  const isCompleted = c.status === "completed";
                  const drawDateFormatted = new Date(c.drawDate || c.draw_date).toLocaleDateString("pt-BR", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  });

                  return (
                    <div
                      key={c.id}
                      className="p-5 sm:p-6 rounded-lg border border-border/70 bg-card space-y-3 flex flex-col justify-between hover:border-foreground/30 transition-colors duration-200"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <Badge
                            className={
                              isCompleted
                                ? "bg-muted text-muted-foreground font-mono text-xs"
                                : "bg-success text-success-foreground font-mono text-xs font-semibold"
                            }
                          >
                            {isCompleted ? "Sorteio Encerrado" : "Sorteio Aberto"}
                          </Badge>

                          <span className="text-xs font-mono text-muted-foreground flex items-center gap-1">
                            <Clock className="size-3" />
                            Sorteio: {drawDateFormatted}
                          </span>
                        </div>

                        <h4 className="text-base font-bold text-foreground leading-snug">{c.title}</h4>

                        {c.description && (
                          <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                            {c.description}
                          </p>
                        )}

                        <div className="flex items-center gap-3 pt-1 text-xs font-mono text-muted-foreground">
                          <span>
                            {c.pointsCost > 0 ? `Custo: ${c.pointsCost} pontos` : "Participação Gratuita"}
                          </span>
                          <span>Limite: até {c.maxTicketsPerUser || 5} cupons</span>
                        </div>
                      </div>

                      {!isCompleted && (
                        <div className="pt-2 border-t border-border/40 flex items-center justify-end">
                          <Button
                            type="button"
                            onClick={() => {
                              setSelectedConcurso(c);
                              setAcceptedTerms(true);
                            }}
                            className="h-10 px-4 rounded-lg text-xs font-bold gap-2 min-h-11 sm:min-h-0"
                          >
                            <Ticket className="size-4" />
                            <span>Participar do Sorteio</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── CONTEÚDO DA ABA 9: EMPRESAS ASSOCIADAS / PARCEIRAS ── */}
          {activeTab === "associadas" && associatedMembers.length > 0 && (
            <div className="space-y-4 pt-2 animate-in fade-in duration-150">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-2 border-b border-border/40">
                <div>
                  <h2 className="text-base font-bold text-foreground">Rede de Empresas Associadas</h2>
                  <p className="text-xs text-muted-foreground">
                    Empresas parceiras e membros com benefícios exclusivos pactuados com esta entidade.
                  </p>
                </div>
                <Badge variant="outline" className="text-xs font-mono border-primary/30 text-primary">
                  {associatedMembers.length} Empresas Parceiras
                </Badge>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {associatedMembers.map((m: any) => (
                  <div
                    key={m.membershipId}
                    className="p-4 rounded-lg border border-border/60 bg-card flex flex-col justify-between gap-3 shadow-2xs hover:border-primary/40 transition-colors"
                  >
                    <div className="flex items-start gap-3">
                      <div className="size-14 rounded-xl bg-muted/40 border border-border/50 shrink-0 overflow-hidden flex items-center justify-center">
                        {m.store?.logoUrl ? (
                          <img
                            src={m.store.logoUrl}
                            alt={m.store.name}
                            className="size-full object-cover select-none"
                          />
                        ) : (
                          <Store className="size-6 text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <h3 className="text-sm font-bold text-foreground truncate">
                          {m.store?.name || "Empresa Parceira"}
                        </h3>
                        <p className="text-xs text-muted-foreground truncate">
                          {m.store?.city ? `${m.store.city} - ${m.store.state}` : "Localidade integrada"}
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          <Badge variant="outline" className="text-2xs font-bold border-primary/40 text-primary">
                            {m.discountPercent}% OFF para Associados
                          </Badge>
                          {m.customBenefitDescription && (
                            <span className="text-2xs text-muted-foreground truncate">
                              {m.customBenefitDescription}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    {m.store?.slug && (
                      <div className="flex justify-end pt-2 border-t border-border/40">
                        <Button asChild variant="outline" className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer">
                          <Link to="/loja/$slug" params={{ slug: m.store.slug }}>
                            <span>Ver Vitrine</span>
                            <ExternalLink className="size-4" />
                          </Link>
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

      {/* ── MODAL DE PARTICIPAÇÃO & REGULAMENTO NA VITRINE ── */}
      <Dialog
        open={Boolean(selectedConcurso)}
        onOpenChange={(open) => {
          if (!open) setSelectedConcurso(null);
        }}
      >
        <DialogContent className="max-w-md rounded-lg p-6 space-y-4">
          <DialogHeader>
            <div className="flex items-center gap-2 text-primary">
              <FileCheck className="size-5" />
              <DialogTitle className="text-base font-bold">Regulamento do Sorteio</DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              {selectedConcurso?.title} • Promovido por: {store.name || store.business_name}
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border border-border/60 bg-muted/30 p-4 text-xs text-muted-foreground space-y-2 max-h-48 overflow-y-auto leading-relaxed">
            <p className="font-bold text-foreground">Regras e Condições:</p>
            <p>
              {selectedConcurso?.termsText ||
                selectedConcurso?.terms_text ||
                "Participe gratuitamente emitindo seu cupom. O sorteio será realizado na data estipulada e o vencedor poderá retirar o prêmio diretamente na loja apresentando o cupom contemplado."}
            </p>
            <p>
              <strong>Data do Sorteio:</strong>{" "}
              {selectedConcurso
                ? new Date(selectedConcurso.drawDate || selectedConcurso.draw_date).toLocaleDateString("pt-BR")
                : ""}
            </p>
            <p>
              <strong>Limite:</strong> Até {selectedConcurso?.maxTicketsPerUser || 5} cupons por participante.
            </p>
          </div>

          <div className="flex items-start gap-3 pt-1">
            <Checkbox
              id="terms-storefront-accept"
              checked={acceptedTerms}
              onCheckedChange={(checked) => setAcceptedTerms(checked === true)}
            />
            <label
              htmlFor="terms-storefront-accept"
              className="text-xs text-foreground leading-snug cursor-pointer select-none font-medium"
            >
              Concordo com o regulamento deste sorteio e confirmo minha participação.
            </label>
          </div>

          <DialogFooter className="pt-2 flex flex-row items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedConcurso(null)}
              className="h-11 px-4 rounded-lg text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!acceptedTerms || isSubmittingTicket}
              onClick={handleConfirmConcursoParticipation}
              className="h-11 px-5 rounded-lg text-xs font-bold"
            >
              <Ticket className="size-4 mr-2" />
              <span>Emitir Cupom da Sorte</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Lightbox para fotos dos posts */}
      {lightboxPost && (
        <MediaLightboxModal
          isOpen={!!lightboxPost}
          onClose={() => setLightboxPost(null)}
          mediaUrls={lightboxPost.media_urls || []}
          initialIndex={0}
          postContext={{
            authorName: store.name || store.business_name,
            authorAvatar: logoUrl,
            caption: lightboxPost.content_text,
            createdAt: lightboxPost.created_at,
          }}
        />
      )}

      {/* Modal de Modificadores de Produto */}
      {selectedProductForModifiers && (
        <ProductModifiersModal
          product={selectedProductForModifiers}
          isOpen={!!selectedProductForModifiers}
          onClose={() => setSelectedProductForModifiers(null)}
          onConfirm={handleConfirmModifiers}
        />
      )}
      {/* ── Editor Modular de Seções da Vitrine (Drawer para o Lojista) ── */}
      {isOwner && (
        <StoreVitrineSectionsEditor
          open={isSectionsEditorOpen}
          onOpenChange={setIsSectionsEditorOpen}
          storeId={store.id}
          initialSections={vitrineSections}
          onSave={async (newSections) => {
            setVitrineSections(newSections);
            try {
              const orderIds: string[] = [];
              for (let i = 0; i < newSections.length; i++) {
                const sec = newSections[i];
                const res = await upsertStorePageSection({
                  data: {
                    id: sec.id.startsWith("sec_") ? undefined : sec.id,
                    store_id: store.id,
                    section_type: (sec.type === "banners" ? "banner_carousel" : sec.type === "custom_cards" ? "highlight_cards" : sec.type) as any,
                    section_order: i,
                    title: sec.title,
                    is_active: sec.enabled,
                    config: { cards: sec.cards || [] },
                  },
                }).catch(() => null);
                if (res?.id) orderIds.push(res.id);
              }
              if (orderIds.length > 0) {
                await saveStorePageSectionsOrder({
                  data: {
                    store_id: store.id,
                    ordered_section_ids: orderIds,
                  },
                });
              }
              toast.success("Seções sincronizadas com sucesso!");
            } catch (err: any) {
              toast.error(err?.message || "Erro ao sincronizar ordem das seções.");
            }
          }}
        />
      )}

      {/* ── MODAL DE EDIÇÃO COMPLETA DA EMPRESA (CANONICAL IN-PAGE EDITOR) ── */}
      <Dialog open={isEditCompanyModalOpen} onOpenChange={setIsEditCompanyModalOpen}>
        <DialogContent className="sm:max-w-xl rounded-lg max-h-(--spacing-screen-90,90vh) overflow-y-auto">
          <form onSubmit={handleSaveCompanyQuickEdit} className="space-y-4">
            <DialogHeader>
              <DialogTitle className="text-base font-bold">Editar Perfil da Empresa</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Atualize a identidade visual, dados de contato, redes e links oficiais da sua empresa.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-1">
              {/* Uploads de Capa (21:9) e Logo (1:1) */}
              <div className="space-y-3 p-4 rounded-lg bg-muted/20 border border-border/50">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                  Identidade Visual
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground">Logo da Marca (1:1)</label>
                    <ImageUpload
                      value={editCompanyLogoUrl}
                      onChange={setEditCompanyLogoUrl}
                      bucket="avatars"
                      aspectPreset="square"
                      helperText="Logo quadrada para avatar oficial"
                    />
                  </div>
                  <div className="rounded-lg bg-card border border-border/50 p-3 space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-foreground">
                      <Layers className="size-4 text-primary shrink-0" />
                      <span>Capa nos Feeds</span>
                    </div>
                    <p className="text-muted-foreground leading-relaxed">
                      A capa da sua empresa é exibida exclusivamente nos cards de destaque, feeds do guia e vitrines. Ela é configurada e padronizada diretamente no Brand Kit.
                    </p>
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold gap-2"
                    >
                      <Link to="/workspace/marketing/brand-kit">
                        <span>Gerenciar Identidade Visual</span>
                        <ArrowRight className="size-4" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>

              {/* Nome & Slug/@arroba */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Nome Comercial *</label>
                  <Input
                    value={editCompanyName}
                    onChange={(e) => setEditCompanyName(e.target.value)}
                    placeholder="Nome da sua empresa..."
                    required
                    className="h-10 rounded-lg text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Identificador (@arroba)</label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 text-xs text-muted-foreground font-mono">@</span>
                    <Input
                      value={editCompanySlug}
                      onChange={(e) => setEditCompanySlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ""))}
                      placeholder="sua-empresa"
                      className="h-10 pl-7 rounded-lg text-xs font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Contatos */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">WhatsApp *</label>
                  <Input
                    value={editCompanyWhatsapp}
                    onChange={(e) => setEditCompanyWhatsapp(e.target.value)}
                    placeholder="(49) 99999-9999"
                    className="h-10 rounded-lg text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Telefone Fixo</label>
                  <Input
                    value={editCompanyPhone}
                    onChange={(e) => setEditCompanyPhone(e.target.value)}
                    placeholder="(49) 3622-0000"
                    className="h-10 rounded-lg text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">E-mail</label>
                  <Input
                    type="email"
                    value={editCompanyEmail}
                    onChange={(e) => setEditCompanyEmail(e.target.value)}
                    placeholder="contato@empresa.com.br"
                    className="h-10 rounded-lg text-xs"
                  />
                </div>
              </div>

              {/* Endereço */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-xs font-medium text-foreground">Endereço Completo</label>
                  <Input
                    value={editCompanyAddress}
                    onChange={(e) => setEditCompanyAddress(e.target.value)}
                    placeholder="Rua, número, bairro..."
                    className="h-10 rounded-lg text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Cidade</label>
                  <Input
                    value={editCompanyCity}
                    onChange={(e) => setEditCompanyCity(e.target.value)}
                    placeholder="Cidade"
                    className="h-10 rounded-lg text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">UF</label>
                  <Input
                    value={editCompanyState}
                    onChange={(e) => setEditCompanyState(e.target.value.toUpperCase())}
                    placeholder="SC"
                    maxLength={2}
                    className="h-10 rounded-lg text-xs uppercase"
                  />
                </div>
              </div>

              {/* Redes e Horários */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Site Oficial</label>
                  <Input
                    value={editCompanyWebsite}
                    onChange={(e) => setEditCompanyWebsite(e.target.value)}
                    placeholder="https://suaempresa.com.br"
                    className="h-10 rounded-lg text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Instagram</label>
                  <Input
                    value={editCompanyInstagram}
                    onChange={(e) => setEditCompanyInstagram(e.target.value)}
                    placeholder="@suaempresa"
                    className="h-10 rounded-lg text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">Horários</label>
                  <Input
                    value={editCompanyHours}
                    onChange={(e) => setEditCompanyHours(e.target.value)}
                    placeholder="08:00 - 18:00"
                    className="h-10 rounded-lg text-xs"
                  />
                </div>
              </div>

              {/* Bio */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">Apresentação da Empresa (Bio)</label>
                <textarea
                  value={editCompanyDescription}
                  onChange={(e) => setEditCompanyDescription(e.target.value)}
                  rows={3}
                  placeholder="Apresente sua empresa aos clientes locais..."
                  className="w-full rounded-lg text-xs bg-background border border-border/60 p-3 focus:outline-none resize-none"
                />
              </div>

              {/* Biolinks / Links Externos Customizados */}
              <div className="space-y-2 p-4 rounded-lg bg-muted/20 border border-border/50">
                <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                  Biolinks & Links Oficiais
                </span>
                {editCompanyBiolinks.length > 0 && (
                  <div className="space-y-2 mb-2">
                    {editCompanyBiolinks.map((link, idx) => (
                      <div key={link.id || idx} className="flex items-center justify-between p-2 rounded-lg bg-background border border-border/40 text-xs">
                        <div className="min-w-0 flex-1 pr-2">
                          <p className="font-semibold text-foreground truncate">{link.title}</p>
                          <p className="text-xs text-muted-foreground font-mono truncate">{link.url}</p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveBiolink(idx)}
                          className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10 min-h-11 sm:min-h-0"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <Input
                    value={newLinkTitle}
                    onChange={(e) => setNewLinkTitle(e.target.value)}
                    placeholder="Título (ex: Cardápio Digital)"
                    className="h-9 rounded-lg text-xs flex-1"
                  />
                  <Input
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    placeholder="https://link..."
                    className="h-9 rounded-lg text-xs flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddBiolink}
                    className="h-9 rounded-lg text-xs font-semibold px-3 min-h-11 sm:min-h-0"
                  >
                    Adicionar
                  </Button>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsEditCompanyModalOpen(false)}
                className="rounded-lg text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isSavingCompany}
                className="rounded-lg text-xs font-bold px-5"
              >
                {isSavingCompany ? "Salvando..." : "Salvar Alterações"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
