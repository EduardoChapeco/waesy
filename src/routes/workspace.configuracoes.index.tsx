import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { z } from "zod";
import { Search, Store, Save, Loader2, Building2, Phone, Mail, MapPin, Clock, ShieldCheck, FileText, Upload, Image as ImageIcon, Check, CheckCircle2, ExternalLink, ChevronRight, Plus, Trash2, HelpCircle, Package, Truck, Bike, Users, CreditCard, ListChecks, AlertTriangle, Globe, History, RefreshCw, BarChart3 } from 'lucide-react';
import { getStoreSettings, saveStoreSettings, getWorkingHours, saveWorkingHours, getPolicies, savePolicies, getStoreSeo, saveStoreSeo, getPaymentSettings, savePaymentSettings, getGlobalPaymentPolicy, executeHardRefresh, getHardRefreshPreview } from "@/services/store.functions";
import { saveAgencyPromoBanners } from "@/services/travel-proposal.functions";
import type { ProposalAgencyPromoBannerItem } from "@/lib/tourism/proposal-normalization";
import { listIntegrationSettings } from "@/services/integrations.functions";
import { createDefaultGlobalPaymentPolicy, type GlobalPaymentPolicy } from "@/lib/pricing/payment-policy";
import { GlobalPaymentPolicyPanel } from "@/components/finance/GlobalPaymentPolicyPanel";
import { OnlinePaymentGatewaysQuickPanel } from "@/components/settings/OnlinePaymentGatewaysQuickPanel";
import { notifyOnboardingProgressUpdated } from "@/lib/onboarding-sync";
import { getAuditLog } from "@/services/audit.functions";
import { lookupCnpj, lookupCep } from "@/services/public-apis.functions";
import { listManualPaymentMethods, saveManualPaymentMethod, deleteManualPaymentMethod } from "@/services/payment.functions";
import { uploadStoreMedia } from "@/services/storage.functions";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/ui/image-upload";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { CitySelect } from "@/components/ui/city-select";
import { AddressField } from "@/components/ui/address-field";
import { ErrorState } from "@/components/state/states";
import { BusinessHoursEditor } from "@/components/commerce/business-hours-editor";
import { NeighborhoodsManager } from "@/components/commerce/neighborhoods-manager";
import { DeliveryTimeAndRadiusMatrix, type DeliveryLogisticsConfig } from "@/components/commerce/delivery-time-and-radius-matrix";
import { CHAPECO_NEIGHBORHOODS, type NeighborhoodPreset } from "@/lib/constants/cities";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { WorkspaceLocationsPanel } from "@/components/workspace/workspace-locations-panel";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import { MultiBrandEcosystemGovernanceCard } from "@/components/workspace/multi-brand-ecosystem-governance-card";
import { HomeServicePolicyCard, normalizeHomeServicePolicy } from "@/components/workspace/home-service-policy-card";
import { isHomeServiceEligibleNiche, type HomeServicePolicyConfig } from "@/lib/booking/home-service-rules";
import { getStoreBrandKit } from "@/services/brand-kit.functions";
import { getCompanyAiContextSummary } from "@/services/company-ai-context.functions";
import { BrandKitManagerPanel } from "@/components/settings/brand-kit-manager-panel";
import { CompanyKnowledgeBasePanel } from "@/components/settings/company-knowledge-base-panel";
import { clearAllChatClientCache } from "@/lib/chat-client-cache";
import {
  CANONICAL_HARD_REFRESH_CONFIRM_PHRASE,
  isValidHardRefreshConfirmText,
  type HardRefreshPreview,
  type HardRefreshResult,
} from "@/lib/hard-refresh-utils";

export const ConfigTabSearchSchema = z.object({
  tab: z
    .enum([
      "vitrine",
      "marca",
      "conhecimento",
      "geral",
      "contato",
      "entrega",
      "horarios",
      "politicas",
      "checkout",
      "sistema",
      "auditoria",
      "seo",
      "dashboard",
    ])
    .optional(),
});

export type CanonicalConfigTab =
  | "vitrine"
  | "marca"
  | "conhecimento"
  | "contato"
  | "entrega"
  | "horarios"
  | "politicas"
  | "checkout"
  | "sistema"
  | "dashboard";

export function resolveCanonicalConfigTab(rawTab?: string | null): CanonicalConfigTab {
  const normalized = String(rawTab || "").trim().toLowerCase();
  if (
    normalized === "marca" ||
    normalized === "brand" ||
    normalized === "brand-kit" ||
    normalized === "brandkit" ||
    normalized === "identidade"
  ) {
    return "marca";
  }
  if (
    normalized === "conhecimento" ||
    normalized === "ia" ||
    normalized === "base-conhecimento" ||
    normalized === "knowledge" ||
    normalized === "rag" ||
    normalized === "dna"
  ) {
    return "conhecimento";
  }
  if (normalized === "contato" || normalized === "address" || normalized === "endereco") {
    return "contato";
  }
  if (normalized === "entrega" || normalized === "shipping" || normalized === "frete") {
    return "entrega";
  }
  if (normalized === "horarios" || normalized === "hours") {
    return "horarios";
  }
  if (normalized === "politicas" || normalized === "policies") {
    return "politicas";
  }
  if (
    normalized === "checkout" ||
    normalized === "payment" ||
    normalized === "pagamentos" ||
    normalized === "pix"
  ) {
    return "checkout";
  }
  if (
    normalized === "sistema" ||
    normalized === "auditoria" ||
    normalized === "audit" ||
    normalized === "reset" ||
    normalized === "danger"
  ) {
    return "sistema";
  }
  if (normalized === "dashboard" || normalized === "resumo" || normalized === "metricas") {
    return "dashboard";
  }
  return "vitrine";
}

export const Route = createFileRoute("/workspace/configuracoes/")({
 head: () => ({ meta: [{ title: "Configurações | Workspace Waesy" }] }),
 validateSearch: (search: Record<string, unknown>) => ConfigTabSearchSchema.catch({}).parse(search),
 loader: async () => {
   try {
     const [settingsRes, hoursRes, policiesRes, manualMethodsRes, seoRes, paymentSettingsRes, brandKitRes, globalPolicyRes, integrationsRes] = await Promise.all([
       getStoreSettings(),
       getWorkingHours().catch(() => null),
       getPolicies().catch(() => null),
       listManualPaymentMethods().catch(() => []),
       getStoreSeo().catch(() => null),
       getPaymentSettings().catch(() => null),
       getStoreBrandKit().catch(() => null),
       getGlobalPaymentPolicy().catch(() => createDefaultGlobalPaymentPolicy()),
       listIntegrationSettings().catch(() => []),
     ]);
     const contextSummary = settingsRes?.id
       ? await getCompanyAiContextSummary({ data: { storeId: settingsRes.id } }).catch(() => null)
       : null;
     return {
       store: settingsRes,
       workingHours: hoursRes,
       policies: policiesRes?.policies || {},
       manualMethods: manualMethodsRes || [],
       seoData: seoRes,
       paymentSettings: paymentSettingsRes,
       initialBrandKit: brandKitRes,
       initialContextSummary: contextSummary,
       globalPolicy: globalPolicyRes || createDefaultGlobalPaymentPolicy(),
       integrations: Array.isArray(integrationsRes) ? integrationsRes : [],
       loadError: settingsRes ? null : "Nenhuma empresa vinculada ao workspace atual.",
     };
   } catch (err: any) {
     return {
       store: null,
       workingHours: null,
       policies: {},
       manualMethods: [],
       seoData: null,
       paymentSettings: null,
       initialBrandKit: null,
       initialContextSummary: null,
       globalPolicy: createDefaultGlobalPaymentPolicy(),
       integrations: [],
       loadError: err?.message || "Erro ao carregar as configurações da empresa.",
     };
   }
 },
 component: WorkspaceConfiguracoesPage,
});

const DAYS_MAP = [
 { key: "mon", label: "Segunda-feira" },
 { key: "tue", label: "Terça-feira" },
 { key: "wed", label: "Quarta-feira" },
 { key: "thu", label: "Quinta-feira" },
 { key: "fri", label: "Sexta-feira" },
 { key: "sat", label: "Sábado" },
 { key: "sun", label: "Domingo" },
];

export function getDefaultModulesForNiche(nicheId: string): string[] {
  const baseCorporate = [
    "catalog",
    "orders",
    "pos",
    "studio",
    "biolink",
    "pages",
    "rh_dp",
  ];

  const lower = (nicheId || "").toLowerCase().trim();
  const unified = resolveUnifiedNicheId(lower);

  if (unified === "events" || lower.includes("ingresso") || lower.includes("show")) {
    return [...baseCorporate, "events"];
  }

  if (lower === "jobs" || lower.includes("empreg") || lower.includes("recrut") || lower.includes("vaga")) {
    return [...baseCorporate, "jobs"];
  }

  if (unified === "tourism") {
    return [
      "tourism",
      ...baseCorporate,
      "delivery", // Embarques & Frota
      "stock", // Vagas & Bloqueios
      "classifieds",
    ];
  }

  if (unified === "gastronomy" || unified === "market_perishables") {
    return [
      ...baseCorporate,
      "delivery",
      "stock",
    ];
  }

  if (
    [
      "services",
      "beauty_salon",
      "barbershop",
      "aesthetics_clinic",
      "healthcare",
      "dental",
      "psychology",
      "law_firm",
      "accounting",
      "education",
    ].includes(unified)
  ) {
    return [
      ...baseCorporate,
      "stock",
    ];
  }

  return [
    ...baseCorporate,
    "delivery",
    "stock",
    "classifieds",
  ];
}

export default function WorkspaceConfiguracoesPage() {
  const {
    store,
    workingHours: initialHours,
    policies: initialPolicies,
    manualMethods: initialManualMethods,
    seoData: initialSeoData,
    paymentSettings: initialPaymentSettings,
    initialBrandKit,
    initialContextSummary,
    globalPolicy: initialGlobalPolicy,
    integrations: initialIntegrations,
    loadError,
  } = ((Route.useLoaderData?.() as any) || {});
  const router = useRouter();

  if (loadError || !store) {
    return (
      <div className="py-8">
        <ErrorState
          title="Erro ao carregar configurações da loja"
          description={
            loadError ||
            "Não foi possível obter os dados da loja. Verifique sua conexão e tente novamente."
          }
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  return (
    <WorkspaceConfiguracoesContent
      store={store}
      initialHours={initialHours}
      initialPolicies={initialPolicies}
      initialManualMethods={initialManualMethods}
      initialSeoData={initialSeoData}
      initialPaymentSettings={initialPaymentSettings}
      initialBrandKit={initialBrandKit}
      initialContextSummary={initialContextSummary}
      initialGlobalPolicy={initialGlobalPolicy}
      initialIntegrations={initialIntegrations}
    />
  );
}

function WorkspaceConfiguracoesContent({
  store,
  initialHours,
  initialPolicies,
  initialManualMethods,
  initialSeoData,
  initialPaymentSettings,
  initialBrandKit,
  initialContextSummary,
  initialGlobalPolicy,
  initialIntegrations,
}: {
  store: any;
  initialHours: any;
  initialPolicies: any;
  initialManualMethods: any[];
  initialSeoData?: any;
  initialPaymentSettings?: any;
  initialBrandKit?: any;
  initialContextSummary?: any;
  initialGlobalPolicy?: GlobalPaymentPolicy;
  initialIntegrations?: any[];
}) {
  const router = useRouter();
  const navigate = useNavigate();
  const routeSearch = ((Route.useSearch?.() as { tab?: string }) || {});
  const [activeTab, setActiveTab] = useState<CanonicalConfigTab>(() => {
    const urlTab =
      routeSearch.tab ||
      (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("tab") : null);
    return resolveCanonicalConfigTab(urlTab);
  });

  useEffect(() => {
    if (routeSearch.tab) {
      setActiveTab(resolveCanonicalConfigTab(routeSearch.tab));
    }
  }, [routeSearch.tab]);

  const handleTabChange = (nextVal: string) => {
    const canonical = resolveCanonicalConfigTab(nextVal);
    setActiveTab(canonical);
    navigate({
      to: "/workspace/configuracoes",
      search: { tab: canonical },
      replace: true,
    });
  };

  // Estados da Loja
  const [name, setName] = useState(store?.name || "");
  const [description, setDescription] = useState(store?.description || "");
  const [logoUrl, setLogoUrl] = useState(store?.settings?.logoUrl || (store as any)?.logo_url || "");
  const [bannerUrl, setBannerUrl] = useState(store?.settings?.bannerUrl || (store as any)?.banner_url || "");
  const [faviconUrl, setFaviconUrl] = useState(store?.settings?.faviconUrl || "");
  const [phone, setPhone] = useState(store?.phone || "");
  const [email, setEmail] = useState(store?.email || "");
  const [cnpj, setCnpj] = useState(store?.cnpj || "");
  const [address, setAddress] = useState(store?.address || "");

  // REG-02: SEO da Loja
  const [seoTitle, setSeoTitle] = useState(initialSeoData?.seo_title || "");
  const [seoDescription, setSeoDescription] = useState(initialSeoData?.seo_description || "");
  const [seoKeywords, setSeoKeywords] = useState(initialSeoData?.seo_keywords || "");
  const [isSavingSeo, setIsSavingSeo] = useState(false);

  // REG-03: Parcelamento & Desconto Pix
  const [pixDiscountPct, setPixDiscountPct] = useState<number>(
    Number(initialPaymentSettings?.pix_discount_percentage ?? 0),
  );
  const [maxInstallments, setMaxInstallments] = useState<number>(
    Number(initialPaymentSettings?.max_installments ?? 1),
  );
  const [interestFreeInstallments, setInterestFreeInstallments] = useState<number>(
    Number(initialPaymentSettings?.interest_free_installments ?? 0),
  );
  const [installmentInterestRate, setInstallmentInterestRate] = useState<number>(
    Number(initialPaymentSettings?.installment_interest_rate ?? 0),
  );
  const [isSavingPaymentRules, setIsSavingPaymentRules] = useState(false);

  // REG-04: Log de Auditoria
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditLoadedOnce, setAuditLoadedOnce] = useState(false);

  // REG-01: Zona de Perigo (Hard Refresh)
  const [hardRefreshText, setHardRefreshText] = useState("");
  const [hardRefreshIncludeCatalog, setHardRefreshIncludeCatalog] = useState(false);
  const [hardRefreshIncludeWhatsapp, setHardRefreshIncludeWhatsapp] = useState(true);
  const [isRefreshingAccount, setIsRefreshingAccount] = useState(false);
  const [hardRefreshError, setHardRefreshError] = useState<string | null>(null);
  const [hardRefreshResult, setHardRefreshResult] = useState<HardRefreshResult | null>(null);
  const [hardRefreshPreview, setHardRefreshPreview] = useState<HardRefreshPreview | null>(null);
  const [hardRefreshPreviewLoading, setHardRefreshPreviewLoading] = useState(false);
  const [hardRefreshPreviewError, setHardRefreshPreviewError] = useState<string | null>(null);
  const [hardRefreshPreviewLoadedOnce, setHardRefreshPreviewLoadedOnce] = useState(false);
  const isHardRefreshConfirmValid = isValidHardRefreshConfirmText(hardRefreshText);

  const loadHardRefreshPreview = async () => {
    setHardRefreshPreviewLoading(true);
    setHardRefreshPreviewError(null);
    try {
      const preview = await getHardRefreshPreview({
        data: { storeId: store?.id || undefined },
      });
      setHardRefreshPreview(preview);
      setHardRefreshPreviewLoadedOnce(true);
    } catch (err: any) {
      setHardRefreshPreviewError(err?.message || "Não foi possível inspecionar os dados atuais da conta.");
    } finally {
      setHardRefreshPreviewLoading(false);
    }
  };

  const loadAuditLogs = async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const logs = await getAuditLog();
      setAuditLogs(Array.isArray(logs) ? logs : []);
      setAuditLoadedOnce(true);
    } catch (err: any) {
      setAuditError(err?.message || "Não foi possível carregar o log de auditoria.");
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "sistema") {
      if (!auditLoadedOnce && !auditLoading) {
        void loadAuditLogs();
      }
      if (!hardRefreshPreviewLoadedOnce && !hardRefreshPreviewLoading) {
        void loadHardRefreshPreview();
      }
    }
  }, [activeTab]);

  const handleSaveSeo = async () => {
    setIsSavingSeo(true);
    try {
      await saveStoreSeo({
        data: {
          seo_title: seoTitle.slice(0, 60),
          seo_description: seoDescription.slice(0, 160),
          seo_keywords: seoKeywords,
        },
      });
      toast.success("Configurações de SEO salvas!");
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar SEO.");
    } finally {
      setIsSavingSeo(false);
    }
  };

  const handleSavePaymentRules = async () => {
    setIsSavingPaymentRules(true);
    try {
      await savePaymentSettings({
        data: {
          pix_key: pixKey,
          payment_instructions: paymentInstructions,
          pix_discount_percentage: Number(pixDiscountPct) || 0,
          max_installments: Math.max(1, Math.min(12, Number(maxInstallments) || 12)),
          interest_free_installments: Math.max(1, Math.min(12, Number(interestFreeInstallments) || 3)),
          installment_interest_rate: Number(installmentInterestRate) || 0,
        },
      });
      toast.success("Regras de Pix e parcelamento salvas!");
      void notifyOnboardingProgressUpdated(store?.id);
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar regras de pagamento.");
    } finally {
      setIsSavingPaymentRules(false);
    }
  };

  const handleHardRefresh = async () => {
    if (!isValidHardRefreshConfirmText(hardRefreshText)) {
      const msg = `Frase de segurança incorreta. Digite exatamente: ${CANONICAL_HARD_REFRESH_CONFIRM_PHRASE}`;
      setHardRefreshError(msg);
      toast.error(msg);
      return;
    }
    setIsRefreshingAccount(true);
    setHardRefreshError(null);
    setHardRefreshResult(null);
    try {
      const res = (await executeHardRefresh({
        data: {
          confirmText: hardRefreshText,
          storeId: store?.id || undefined,
          includeCatalog: hardRefreshIncludeCatalog,
          includeWhatsappMetadata: hardRefreshIncludeWhatsapp,
        },
      })) as HardRefreshResult;
      clearAllChatClientCache();
      const activeQueryClient = (router as any)?.options?.context?.queryClient;
      if (activeQueryClient) {
        activeQueryClient.removeQueries?.({ queryKey: ["workspace"] });
        activeQueryClient.clear?.();
      }
      setHardRefreshResult(res);
      setHardRefreshText("");
      toast.success(
        res?.message ||
          `Dados operacionais zerados (${res?.total_rows_deleted ?? 0} registros removidos).`,
      );
      router.invalidate();
      void loadAuditLogs();
      void loadHardRefreshPreview();
    } catch (err: any) {
      const errMsg = err?.message || "Erro ao executar Hard Refresh.";
      setHardRefreshError(errMsg);
      toast.error(errMsg);
    } finally {
      setIsRefreshingAccount(false);
    }
  };
  const [segment] = useState(
    (store as any)?.primary_niche_id ||
      store?.settings?.primary_niche_id ||
      store?.settings?.segment ||
      store?.settings?.type ||
      store?.settings?.niche ||
      (store?.name?.toLowerCase()?.includes("tour") ? "tourism" : "gastronomy")
  );

  const initialResolvedModules = (() => {
    const existing = store?.settings?.enabled_modules;
    const currentNicheKey = store?.settings?.segment || store?.settings?.type || store?.settings?.niche || (store?.name?.toLowerCase()?.includes("tour") ? "tourism" : "gastronomy");
    const defaults = getDefaultModulesForNiche(currentNicheKey);
    if (!existing || existing.length === 0) return defaults;
    if (currentNicheKey === "tourism" || currentNicheKey.includes("tour")) {
      return Array.from(new Set([...existing, "tourism", "events", "jobs"]));
    }
    return existing;
  })();

  const [enabledModules] = useState<string[]>(initialResolvedModules);
  const [city, setCity] = useState(store?.city || "");
  const [state, setState] = useState(store?.state || "");
  const [zipCode, setZipCode] = useState(store?.zip_code || "");
  const [latitude, setLatitude] = useState<number | null>(store?.latitude ?? store?.settings?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(store?.longitude ?? store?.settings?.longitude ?? null);

  // Estados Oficiais da Empresa (Receita Federal / CNPJ / Geodados)
  const [corporateName, setCorporateName] = useState(store?.settings?.corporate_name || store?.corporate_name || "");
  const [tradeName, setTradeName] = useState(store?.settings?.trade_name || store?.trade_name || store?.name || "");
  const [cnae, setCnae] = useState<any>(store?.settings?.cnae || null);
  const [registrationStatus, setRegistrationStatus] = useState<string>(store?.settings?.registration_status || "");
  const [legalNature, setLegalNature] = useState<string>(store?.settings?.legal_nature || "");
  const [neighborhood, setNeighborhood] = useState<string>(store?.settings?.neighborhood || "");
  const [isSearchingCnpj, setIsSearchingCnpj] = useState(false);
  const [isSearchingCep, setIsSearchingCep] = useState(false);

  const formatCnpjMask = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 14);
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
    if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
    if (digits.length <= 12) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
  };

  const formatCepMask = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 8);
    if (digits.length <= 5) return digits;
    return `${digits.slice(0, 5)}-${digits.slice(5, 8)}`;
  };

  const handleLookupCnpj = async (cnpjToSearch?: string) => {
    const targetCnpj = (cnpjToSearch || cnpj).replace(/\D/g, "");
    if (targetCnpj.length !== 14) {
      toast.error("Informe um CNPJ válido com 14 dígitos.");
      return;
    }
    setIsSearchingCnpj(true);
    try {
      const data = await lookupCnpj({ data: { cnpj: targetCnpj } });
      if (data) {
        setCnpj(formatCnpjMask(data.cnpj));
        if (data.corporateName) setCorporateName(data.corporateName);
        if (data.tradeName) {
          setTradeName(data.tradeName);
          if (!name.trim() || name === "Minha Empresa" || name === "Loja") {
            setName(data.tradeName);
          }
        }
        if (data.phone && !phone.trim()) setPhone(data.phone);
        if (data.email && !email.trim()) setEmail(data.email);
        if (data.registrationStatus) setRegistrationStatus(data.registrationStatus);
        if (data.mainCnae) setCnae(data.mainCnae);
        if (data.legalNature) setLegalNature(data.legalNature);
        if (data.address) {
          const addr = data.address;
          if (addr.street) {
            const formattedAddress = [
              addr.street,
              addr.number && addr.number !== "S/N" ? addr.number : "",
              addr.complement ? `Compl. ${addr.complement}` : "",
              addr.neighborhood ? `Bairro ${addr.neighborhood}` : ""
            ].filter(Boolean).join(", ");
            setAddress(formattedAddress);
          }
          if (addr.neighborhood) setNeighborhood(addr.neighborhood);
          if (addr.city) setCity(addr.city);
          if (addr.state) setState(addr.state);
          if (addr.cep) setZipCode(formatCepMask(addr.cep));
          if (addr.latitude) setLatitude(addr.latitude);
          if (addr.longitude) setLongitude(addr.longitude);
        }
        toast.success(`Dados oficiais carregados com sucesso da Receita Federal: ${data.corporateName}`);
      }
    } catch (e: any) {
      toast.error(e?.message || "Erro ao consultar dados do CNPJ na base pública.");
    } finally {
      setIsSearchingCnpj(false);
    }
  };

  const handleLookupCep = async (cepToSearch?: string) => {
    const targetCep = (cepToSearch || zipCode).replace(/\D/g, "");
    if (targetCep.length !== 8) {
      toast.error("Informe um CEP válido com 8 dígitos.");
      return;
    }
    setIsSearchingCep(true);
    try {
      const res = await lookupCep({ data: { cep: targetCep } });
      if (res) {
        setZipCode(formatCepMask(targetCep));
        if (res.city) setCity(res.city);
        if (res.state) setState(res.state);
        if (res.street) {
          setAddress([res.street, res.neighborhood ? `Bairro ${res.neighborhood}` : ""].filter(Boolean).join(", "));
        }
        if (res.neighborhood) setNeighborhood(res.neighborhood);
        if (res.latitude) setLatitude(res.latitude);
        if (res.longitude) setLongitude(res.longitude);
        toast.success(`CEP localizado: ${res.city} - ${res.state}`);
      }
    } catch (e: any) {
      toast.error(e?.message || "Erro ao consultar CEP.");
    } finally {
      setIsSearchingCep(false);
    }
  };

  // Formas de Pagamento & Gateway
  const [pixKey, setPixKey] = useState(store?.pix_key || "");
  const [whatsappPhone, setWhatsappPhone] = useState(
    store?.settings?.whatsapp_phone || store?.phone || "",
  );
  const [paymentInstructions, setPaymentInstructions] = useState(store?.payment_instructions || "");
  const [paymentProcessingMode, setPaymentProcessingMode] = useState<"platform_gateway" | "direct_store">(
    store?.payment_processing_mode || store?.settings?.payment_processing_mode || "platform_gateway"
  );
  const [manualMethods, setManualMethods] = useState<any[]>(initialManualMethods || []);
  const [newMethodName, setNewMethodName] = useState("");
  const [newMethodInstructions, setNewMethodInstructions] = useState("");
  const [isAddingMethod, setIsAddingMethod] = useState(false);

  const handleToggleManualMethod = async (method: any) => {
    try {
      await saveManualPaymentMethod({
        data: {
          id: method.id,
          name: method.name,
          instructions: method.instructions || "",
          surcharge_percentage: Number(method.surcharge_percentage || 0),
          discount_percentage: Number(method.discount_percentage || 0),
          is_active: !method.is_active,
        },
      });
      setManualMethods((prev) =>
        prev.map((m) => (m.id === method.id ? { ...m, is_active: !m.is_active } : m))
      );
      toast.success(method.is_active ? "Opção desativada." : "Opção ativada!");
    } catch {
      toast.error("Erro ao atualizar status da forma de pagamento.");
    }
  };

  const handleDeleteManualMethod = async (id: string) => {
    try {
      await deleteManualPaymentMethod({ data: { id } });
      setManualMethods((prev) => prev.filter((m) => m.id !== id));
      toast.success("Forma de pagamento removida.");
    } catch {
      toast.error("Erro ao remover forma de pagamento.");
    }
  };

  const handleCreateManualMethod = async () => {
    if (!newMethodName.trim()) {
      toast.error("Informe o nome da forma de pagamento.");
      return;
    }
    try {
      await saveManualPaymentMethod({
        data: {
          name: newMethodName.trim(),
          instructions: newMethodInstructions.trim() || undefined,
          surcharge_percentage: 0,
          discount_percentage: 0,
          is_active: true,
        },
      });
      const refreshed = await listManualPaymentMethods();
      setManualMethods(refreshed);
      setNewMethodName("");
      setNewMethodInstructions("");
      setIsAddingMethod(false);
      toast.success("Forma de pagamento cadastrada com sucesso!");
    } catch {
      toast.error("Erro ao cadastrar forma de pagamento.");
    }
  };

 // Horários
 const [hours, setHours] = useState<any>(initialHours || {});

 // Políticas
 const [privacyPolicy, setPrivacyPolicy] = useState(initialPolicies?.privacy_policy || "");
 const [returnPolicy, setReturnPolicy] = useState(
   initialPolicies?.return_policy || initialPolicies?.cancellation_policy || "",
 );
 const [cancellationPolicy, setCancellationPolicy] = useState(
   initialPolicies?.cancellation_policy || initialPolicies?.return_policy || "",
 );
 const [quotationPolicy, setQuotationPolicy] = useState(initialPolicies?.quotation_policy || "");
 const [sensitiveDataPolicy, setSensitiveDataPolicy] = useState(
   initialPolicies?.sensitive_data_policy || "",
 );
 const [boardingRules, setBoardingRules] = useState(initialPolicies?.boarding_rules || "");
 const [terms, setTerms] = useState(initialPolicies?.terms || "");
 const [agencyPolicies, setAgencyPolicies] = useState(initialPolicies?.agency_policies || "");
 const [generalPolicies, setGeneralPolicies] = useState(initialPolicies?.general_policies || "");
 const [baggageRules, setBaggageRules] = useState(initialPolicies?.baggage_rules || "");
 const [hotelPolicies, setHotelPolicies] = useState(initialPolicies?.hotel_policies || "");
 const [airPolicies, setAirPolicies] = useState(initialPolicies?.air_policies || "");
 const [transferTourPolicies, setTransferTourPolicies] = useState(
   initialPolicies?.transfer_tour_policies || "",
 );
 const [agencyPenaltyPct, setAgencyPenaltyPct] = useState<string>(
   initialPolicies?.agency_penalty_pct !== undefined && initialPolicies?.agency_penalty_pct !== null
     ? String(initialPolicies.agency_penalty_pct)
     : "30",
 );
 const [agencyPromoBanners, setAgencyPromoBanners] = useState<ProposalAgencyPromoBannerItem[]>(
   Array.isArray(store?.settings?.agency_promo_banners) ? store.settings.agency_promo_banners : [],
 );
 const [newCentralBannerUrl, setNewCentralBannerUrl] = useState("");
 const [newCentralBannerTitle, setNewCentralBannerTitle] = useState("");
 const [newCentralBannerSubtitle, setNewCentralBannerSubtitle] = useState("");
 const [newCentralBannerLink, setNewCentralBannerLink] = useState("");
 const [newCentralBannerCta, setNewCentralBannerCta] = useState("Saiba Mais");
 const [newCentralBannerPlacement, setNewCentralBannerPlacement] = useState<
   "footer_banner" | "mid_itinerary" | "sidebar_ad"
 >("footer_banner");
 const [newCentralBannerLayout, setNewCentralBannerLayout] = useState<
   "full_banner" | "card_split" | "carousel_grid" | "minimal_strip"
 >("card_split");

 // Bairros & Taxas de Entrega
 const [neighborhoods, setNeighborhoods] = useState<any[]>(
 store?.settings?.delivery_zones && store.settings.delivery_zones.length > 0
 ? store.settings.delivery_zones
 : CHAPECO_NEIGHBORHOODS,
 );

 // Modalidades de Atendimento (Delivery, Retirada, No Local)
 const [orderTypes, setOrderTypes] = useState(
 store?.settings?.order_types || { delivery: true, takeout: true, dine_in: true }
 );
 const [homeServicePolicy, setHomeServicePolicy] = useState<HomeServicePolicyConfig>(() =>
   normalizeHomeServicePolicy(
     store?.settings?.home_service,
     Boolean(store?.settings?.order_types?.at_home ?? store?.settings?.order_types?.in_loco ?? false),
   ),
 );
 useEffect(() => {
   if (!store?.settings) return;
   if (store.settings.order_types) {
     setOrderTypes(store.settings.order_types);
   }
   setHomeServicePolicy(
     normalizeHomeServicePolicy(
       store.settings.home_service,
       Boolean(store.settings.order_types?.at_home ?? store.settings.order_types?.in_loco ?? false),
     ),
   );
 }, [store?.id, store?.settings?.order_types, store?.settings?.home_service]);

 // Perguntas Customizadas de Checkout
 // Super Checkout Multi-Nicho Configs
  const initialCheckoutCfg = store?.settings?.checkout_config || {};
  const [cpfCheckoutEnabled, setCpfCheckoutEnabled] = useState<boolean>(
    initialCheckoutCfg.cpf_on_receipt?.enabled ?? true
  );
  const [cpfCheckoutRequired, setCpfCheckoutRequired] = useState<boolean>(
    initialCheckoutCfg.cpf_on_receipt?.required ?? false
  );
  const [cpfCheckoutDefaultChecked, setCpfCheckoutDefaultChecked] = useState<boolean>(
    initialCheckoutCfg.cpf_on_receipt?.default_requested ?? false
  );

  const [substitutionPolicyEnabled, setSubstitutionPolicyEnabled] = useState<boolean>(
    initialCheckoutCfg.substitution_policy?.enabled ?? true
  );
  const [substitutionDefaultOption, setSubstitutionDefaultOption] = useState<"similar" | "contact" | "cancel">(
    initialCheckoutCfg.substitution_policy?.default ?? "similar"
  );

  const [receiverInfoEnabled, setReceiverInfoEnabled] = useState<boolean>(
    initialCheckoutCfg.receiver_info?.enabled ?? true
  );

  const [utensilsPolicyEnabled, setUtensilsPolicyEnabled] = useState<boolean>(
    initialCheckoutCfg.utensils_policy?.enabled ?? true
  );

  const [itemNotesEnabled, setItemNotesEnabled] = useState<boolean>(
    initialCheckoutCfg.item_notes?.enabled ?? true
  );

  const [checkoutLayoutMode, setCheckoutLayoutMode] = useState<"auto" | "one_page" | "multi_step">(
    store?.settings?.checkout_layout_mode || "auto"
  );
  const [digitalDeliveryType, setDigitalDeliveryType] = useState<"secure_link" | "direct_download" | "license_key">(
    store?.settings?.digital_delivery_type || "secure_link"
  );
  const [digitalExternalUrl, setDigitalExternalUrl] = useState<string>(
    store?.settings?.digital_external_url || ""
  );
  const [digitalInstructions, setDigitalInstructions] = useState<string>(
    store?.settings?.digital_instructions || ""
  );
  const [weighablePricingMode, setWeighablePricingMode] = useState<"bands" | "scale_adjustment">(
    store?.settings?.weighable_pricing_mode || "bands"
  );
  const [servicePaymentPolicy, setServicePaymentPolicy] = useState<"online_full" | "deposit_and_balance" | "venue_pay">(
    store?.settings?.service_payment_policy || "online_full"
  );
  const [serviceDepositPercentage, setServiceDepositPercentage] = useState<number>(
    store?.settings?.service_deposit_percentage ?? 30
  );
  const [serviceFullPaymentBeforeDeparture, setServiceFullPaymentBeforeDeparture] = useState<boolean>(
    store?.settings?.service_full_payment_before_departure ?? true
  );
  const [serviceBalanceDeadlineDays, setServiceBalanceDeadlineDays] = useState<number>(
    store?.settings?.service_balance_deadline_days ?? 0
  );

  const [customFields, setCustomFields] = useState<any[]>(
 store?.settings?.custom_checkout_fields || [],
 );

 // Matriz de Entrega, Tempo de Preparo & Faixas de Raio (Estilo iFood Merchant)
 const [deliveryConfig, setDeliveryConfig] = useState<DeliveryLogisticsConfig>(
 store?.settings?.delivery_matrix || {
 manualPrepTimeEnabled: true,
 basePrepTimeMin: store?.settings?.delivery_time_min ? parseInt(String(store.settings.delivery_time_min), 10) || 15 : 15,
 radiusTiers: store?.settings?.radius_tiers || [],
 minOrderCents: store?.settings?.min_order_cents || 0,
 freeDeliveryThresholdCents: store?.settings?.free_delivery_threshold_cents || null,
 }
 );

 // Feriados & Pausa de Emergência
 const [holidayExceptions, setHolidayExceptions] = useState<any[]>(
 store?.settings?.holiday_exceptions || [],
 );

 const semantics = getNicheSemantics({ ...store, segment, name });
 const [emergencyPauseUntil, setEmergencyPauseUntil] = useState<string | null>(
 store?.settings?.emergency_pause_until || null,
 );

 const [isSaving, setIsSaving] = useState(false);
 const [isUploadingLogo, setIsUploadingLogo] = useState(false);
 const [isUploadingBanner, setIsUploadingBanner] = useState(false);

 const handleFileUpload = async (
 e: React.ChangeEvent<HTMLInputElement>,
 type: "logo" | "banner",
 ) => {
 const file = e.target.files?.[0];
 if (!file) return;

 const setUploading = type === "logo" ? setIsUploadingLogo : setIsUploadingBanner;
 setUploading(true);

 try {
 const reader = new FileReader();
 reader.onload = async () => {
 const base64Data = reader.result as string;
 try {
 const res = await uploadStoreMedia({
 data: {
 fileName: file.name,
 fileType: file.type,
 base64Data,
 bucket: "cms-media",
 },
 });
 if (res?.url) {
 if (type === "logo") setLogoUrl(res.url);
 else setBannerUrl(res.url);
 toast.success("Imagem enviada com sucesso!");
 }
 } catch {
 toast.error("Erro ao enviar imagem.");
 } finally {
 setUploading(false);
 }
 };
 reader.readAsDataURL(file);
 } catch {
 setUploading(false);
 toast.error("Falha ao ler arquivo.");
 }
 };

 const handleSaveAll = async () => {
    if (!name.trim()) {
      toast.error("O nome comercial é obrigatório.");
      return;
    }
    if (
      Boolean(orderTypes.at_home ?? orderTypes.in_loco ?? false) &&
      homeServicePolicy.defaultHours.some(
        (h) => h.enabled && String(h.startTime).slice(0, 5) >= String(h.endTime).slice(0, 5),
      )
    ) {
      toast.error("Corrija os horários de domicílio: o início deve ser anterior ao término.");
      return;
    }

    setIsSaving(true);
    try {
      // 1. Salva Dados da Loja, Bairros e Matriz de Entrega (Nicho/Módulos/Vertical são governados exclusivamente pelo Admin Master)
      await saveStoreSettings({
        data: {
          name: name.trim(),
          description: description.trim() || undefined,
          logoUrl: logoUrl.trim() || undefined,
          bannerUrl: bannerUrl.trim() || undefined,
          faviconUrl: faviconUrl.trim() || undefined,
          phone: phone.trim() || undefined,
          whatsapp_phone: whatsappPhone.trim() || null,
          email: email.trim() || undefined,
          cnpj: cnpj.trim() || undefined,
          corporate_name: corporateName.trim() || undefined,
          trade_name: tradeName.trim() || undefined,
          cnae: cnae || undefined,
          registration_status: registrationStatus || undefined,
          legal_nature: legalNature || undefined,
          neighborhood: neighborhood.trim() || undefined,
          address: address.trim() || undefined,
          city: city.trim() || undefined,
          state: state.trim().toUpperCase() || undefined,
          zip_code: zipCode.trim() || undefined,
          zipCode: zipCode.trim() || undefined,
          latitude: latitude !== null && !isNaN(Number(latitude)) ? Number(latitude) : undefined,
          longitude: longitude !== null && !isNaN(Number(longitude)) ? Number(longitude) : undefined,
          deliveryZones: neighborhoods,
          customCheckoutFields: customFields,
          checkout_config: {
            cpf_on_receipt: {
              enabled: cpfCheckoutEnabled,
              required: cpfCheckoutRequired,
              default_requested: cpfCheckoutDefaultChecked,
            },
            substitution_policy: {
              enabled: substitutionPolicyEnabled,
              default: substitutionDefaultOption,
            },
            receiver_info: {
              enabled: receiverInfoEnabled,
            },
            utensils_policy: {
              enabled: utensilsPolicyEnabled,
            },
            item_notes: {
              enabled: itemNotesEnabled,
            },
          },
          holidayExceptions: holidayExceptions,
          emergencyPauseUntil: emergencyPauseUntil,
          delivery_matrix: deliveryConfig,
          order_types: orderTypes,
          home_service: {
            ...homeServicePolicy,
            enabled: Boolean(orderTypes.at_home ?? orderTypes.in_loco ?? homeServicePolicy.enabled),
          },
          pix_key: pixKey.trim() || undefined,
          payment_instructions: paymentInstructions.trim() || undefined,
          payment_processing_mode: paymentProcessingMode,
          checkout_layout_mode: checkoutLayoutMode,
          digital_delivery_type: digitalDeliveryType,
          digital_external_url: digitalExternalUrl,
          digital_instructions: digitalInstructions,
          weighable_pricing_mode: weighablePricingMode,
          service_payment_policy: servicePaymentPolicy,
          service_deposit_percentage: Math.min(90, Math.max(5, Math.round(Number(serviceDepositPercentage) || 30))),
          service_full_payment_before_departure: serviceFullPaymentBeforeDeparture,
          service_balance_deadline_days: Math.min(180, Math.max(0, Math.round(Number(serviceBalanceDeadlineDays) || 0))),
        } as any,
      });

      // 2. Salva Políticas e Horários sem silenciar falhas de persistência
      await savePolicies({
        data: {
          privacy_policy: privacyPolicy,
          return_policy: returnPolicy,
          cancellation_policy: cancellationPolicy || returnPolicy,
          quotation_policy: quotationPolicy,
          sensitive_data_policy: sensitiveDataPolicy,
          boarding_rules: boardingRules,
          terms,
          agency_policies: agencyPolicies,
          general_policies: generalPolicies,
          baggage_rules: baggageRules,
          hotel_policies: hotelPolicies,
          air_policies: airPolicies,
          transfer_tour_policies: transferTourPolicies,
          agency_penalty_pct: Math.min(100, Math.max(0, Number(agencyPenaltyPct) || 30)),
          custom_policies: initialPolicies?.custom_policies || {},
        },
      });

      // 3. Salva Horários se existirem
      if (hours && Object.keys(hours).length > 0) {
        await saveWorkingHours({ data: hours });
      }

      // 4. Sincroniza regras de parcelamento e desconto Pix caso modificadas na aba Checkout
      try {
        await savePaymentSettings({
          data: {
            pix_key: pixKey.trim(),
            payment_instructions: paymentInstructions.trim(),
            pix_discount_percentage: Number(pixDiscountPct) || 0,
            max_installments: Math.max(1, Math.min(12, Number(maxInstallments) || 12)),
            interest_free_installments: Math.max(1, Math.min(12, Number(interestFreeInstallments) || 3)),
            installment_interest_rate: Number(installmentInterestRate) || 0,
          },
        });
      } catch {
        // Não bloqueia salvamento principal se regras de parcelamento não estiverem habilitadas
      }

      if (isTourism) {
        await saveAgencyPromoBanners({ data: { banners: agencyPromoBanners } });
      }

      toast.success("Configurações salvas com sucesso!");
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("waesy:store-branding-updated", {
            detail: {
              storeId: store?.id,
              name: name.trim(),
              logo_url: logoUrl.trim() || null,
              banner_url: bannerUrl.trim() || null,
              faviconUrl: faviconUrl.trim() || null,
              city: city.trim() || null,
              state: state.trim().toUpperCase() || null,
            },
          }),
        );
        void notifyOnboardingProgressUpdated(store?.id);
      }
      await router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar configurações.");
    } finally {
      setIsSaving(false);
    }
  };

 const currentNiche = getNicheSemantics({ ...(store || {}), segment });
 const isPhysicalDeliveryNiche =
   currentNiche?.capabilities?.defaultOrderFlow === "delivery" ||
   Boolean(currentNiche?.capabilities?.hasWeighableKg) ||
   [
     "gastronomy",
     "gastronomia",
     "market",
     "mercado",
     "market_perishables",
     "supermarket",
     "retail",
     "varejo",
     "moda",
     "fashion",
     "pharmacy",
     "farmacia",
     "pet",
     "petshop",
     "vet_petshop",
     "wholesale",
   ].includes(segment?.toLowerCase());
  const isTourism =
    [
      "tourism",
      "turismo",
      "viagens",
      "travel",
    ].includes(segment?.toLowerCase()) ||
    segment?.toLowerCase()?.includes("tour") ||
    segment?.toLowerCase()?.includes("turis") ||
    semantics?.nicheId === "tourism" ||
    currentNiche?.nicheId === "tourism";
  const hasDeliveryModule = enabledModules.includes("delivery") && isPhysicalDeliveryNiche;

  const unitLabel = isTourism ? "Agência" : "Empresa";

 return (
 <div className="space-y-6 animate-in fade-in duration-200 motion-reduce:animate-none w-full px-0 sm:px-4 md:px-0 pb-20">
 {/* ── 1. Toolbar Canônica ── */}
 <WorkspaceCanonicalToolbar
   title="Configurações"
   tabs={[
     { id: "vitrine", label: "Vitrine" },
     { id: "marca", label: "Marca & Voz" },
     { id: "conhecimento", label: "Base de Conhecimento" },
     { id: "contato", label: "Contato" },
     ...(hasDeliveryModule ? [{ id: "entrega", label: "Entrega" }] : []),
     { id: "horarios", label: "Horários" },
     { id: "politicas", label: "Políticas" },
     { id: "checkout", label: "Checkout" },
     { id: "sistema", label: "Sistema" },
     { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
   ]}
   activeTab={activeTab}
   onTabChange={handleTabChange}
   secondaryActions={[
     {
       label: "Ativação",
       icon: CheckCircle2,
       onClick: () => navigate({ to: "/workspace/onboarding" }),
     },
     {
       label: "Privacidade",
       icon: ShieldCheck,
       onClick: () => navigate({ to: "/workspace/configuracoes/privacidade-loja" }),
     },
     {
       label: "Sessões",
       icon: ShieldCheck,
       onClick: () => navigate({ to: "/workspace/configuracoes/sessoes" }),
     },
     {
       label: "Equipe",
       icon: Building2,
       onClick: () => navigate({ to: "/workspace/configuracoes/equipe" }),
     },
   ]}
   primaryAction={{
     label: isSaving ? "Salvando..." : "Salvar",
     icon: isSaving ? Loader2 : Save,
     onClick: handleSaveAll,
     disabled: isSaving,
     loading: isSaving,
   }}
 />

 {/* ── 2. Abas de Governança Nichadas (Sincronizadas com ?tab=) ── */}
 <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full space-y-6">

 <TabsContent value="dashboard" className="space-y-6">
   <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
     <Card className="p-4 rounded-lg border-border bg-card space-y-1">
       <span className="text-xs font-semibold text-muted-foreground">Módulos Ativos</span>
       <p className="text-2xl font-bold text-foreground">{enabledModules.length}</p>
       <p className="text-xs text-muted-foreground">{unitLabel} • {currentNiche.name}</p>
     </Card>
     <Card className="p-4 rounded-lg border-border bg-card space-y-1">
       <span className="text-xs font-semibold text-muted-foreground">Pagamentos Manuais</span>
       <p className="text-2xl font-bold text-foreground">{(initialManualMethods || []).length}</p>
       <p className="text-xs text-muted-foreground">Formas de recebimento</p>
     </Card>
     <Card className="p-4 rounded-lg border-border bg-card space-y-1">
       <span className="text-xs font-semibold text-muted-foreground">Integrações Ativas</span>
       <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
         {(initialIntegrations || []).filter((i: any) => i.is_active).length}
       </p>
       <p className="text-xs text-muted-foreground">Conectores habilitados</p>
     </Card>
     <Card className="p-4 rounded-lg border-border bg-card space-y-1">
       <span className="text-xs font-semibold text-muted-foreground">Base de Conhecimento</span>
       <p className="text-2xl font-bold text-primary">
         {initialContextSummary?.chunksCount ?? 0}
       </p>
       <p className="text-xs text-muted-foreground">Documentos indexados para IA</p>
     </Card>
   </div>
 </TabsContent>

 {/* ABA 1: Marca & Vitrine */}
 <TabsContent value="vitrine" className="space-y-6">
 <Card className="p-6 rounded-2xl border-border bg-card space-y-6 ">
 <div className=" pb-4">
 <h2 className="text-base font-semibold text-foreground">Identidade Visual</h2>
 <p className="text-xs text-muted-foreground">
 Estes elementos aparecem na vitrine pública, no cabeçalho e nas sacolas de compras.
 </p>
 </div>

 {/* Identidade Visual: Logotipo e Ícone */}
 <div className="space-y-4 pb-4 border-b border-border/40">
 <div className="space-y-1">
 <Label className="text-sm font-bold text-foreground">Logo da Empresa (1:1)</Label>
 <p className="text-xs text-muted-foreground">
 Logotipo oficial que representa sua empresa na vitrine e nas sacolas de compras.
 </p>
 </div>

 <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 w-full">
 {/* Logotipo */}
 <div className="w-full sm:w-auto shrink-0 space-y-2">
 <span className="text-xs font-medium text-muted-foreground block">Logotipo</span>
 <div className="size-24 sm:size-28">
 <ImageUpload
 value={logoUrl}
 onChange={(url) => {
   setLogoUrl(url);
   if (typeof window !== "undefined") {
     window.dispatchEvent(
       new CustomEvent("waesy:store-branding-updated", {
         detail: {
           storeId: store?.id,
           logo_url: url || null,
         },
       }),
     );
   }
 }}
 onRemove={() => {
   setLogoUrl("");
   if (typeof window !== "undefined") {
     window.dispatchEvent(
       new CustomEvent("waesy:store-branding-updated", {
         detail: {
           storeId: store?.id,
           logo_url: null,
         },
       }),
     );
   }
 }}
 bucket="cms-media"
 aspectPreset="square"
 variant="avatar"
 className="size-full"
 helperText="Formato quadrado"
 />
 </div>
 </div>
 </div>
 </div>

 {/* Favicon */}
 <div className="space-y-2 pt-2">
 <Label className="text-xs font-bold text-foreground">Ícone de Navegação (Favicon)</Label>
 <div className="flex items-center gap-4">
 <ImageUpload
 value={faviconUrl}
 onChange={(url) => setFaviconUrl(url)}
 onRemove={() => setFaviconUrl("")}
 bucket="cms-media"
 aspectPreset="square"
 variant="avatar"
 className="w-16 h-16 shrink-0"
 />
 <div className="flex-1 space-y-1">
 <p className="text-xs font-semibold text-foreground">Favicon</p>
 <p className="text-xs text-muted-foreground">
 Identifica sua marca na aba do navegador e no aplicativo móvel.
 </p>
 </div>
 </div>
 </div>

 {/* Nome Comercial */}
 <div className="space-y-2 pt-2">
 <Label className="text-xs font-semibold text-foreground">Nome Comercial *</Label>
 <Input
 value={name}
 onChange={(e) => setName(e.target.value)}
 placeholder="Ex: Excelência Tour"
 className="rounded-xl text-xs h-11 min-h-11 font-semibold"
 required
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground">Slogan e Bio</Label>
 <Textarea
 value={description}
 onChange={(e) => setDescription(e.target.value)}
 placeholder="Apresente sua proposta de valor e diferenciais..."
 rows={3}
 className="rounded-lg text-xs resize-none"
 />
 </div>

 {/* Modalidades de Atendimento / Prestação de Serviço Canônicas por Nicho */}
 {isTourism ? (
   <div className="p-5 rounded-lg bg-muted/20 border border-border/80 space-y-3">
     <div className="space-y-1">
       <Label className="text-xs font-bold text-foreground">Canais & Modalidades de Atendimento (Turismo & Agência)</Label>
       <p className="text-xs text-muted-foreground">
         Defina as formas que os passageiros e viajantes podem ser atendidos e emitir roteiros com sua agência.
       </p>
     </div>

     <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
       <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
         <div className="space-y-1 pr-2">
           <span className="text-xs font-bold text-foreground">Presencial na Agência</span>
           <p className="text-xs text-muted-foreground">Balcão físico com ou sem agendamento</p>
         </div>
         <Switch
           checked={orderTypes.in_person ?? orderTypes.dine_in ?? true}
           onCheckedChange={(c) => setOrderTypes({ ...orderTypes, in_person: c, dine_in: c })}
           className="scale-75"
         />
       </div>

       <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
         <div className="space-y-1 pr-2">
           <span className="text-xs font-bold text-foreground">Consultoria Online</span>
           <p className="text-xs text-muted-foreground">Atendimento WhatsApp e Vídeo</p>
         </div>
         <Switch
           checked={orderTypes.remote_online ?? true}
           onCheckedChange={(c) => setOrderTypes({ ...orderTypes, remote_online: c })}
           className="scale-75"
         />
       </div>

       <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
         <div className="space-y-1 pr-2">
           <span className="text-xs font-bold text-foreground">Emissão Autônoma</span>
           <p className="text-xs text-muted-foreground">Reserva e compra direta no portal</p>
         </div>
         <Switch
           checked={orderTypes.auto_checkout ?? orderTypes.delivery ?? true}
           onCheckedChange={(c) => setOrderTypes({ ...orderTypes, auto_checkout: c, delivery: c })}
           className="scale-75"
         />
       </div>

       <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
         <div className="space-y-1 pr-2">
           <span className="text-xs font-bold text-foreground">Corporativo / B2B</span>
           <p className="text-xs text-muted-foreground">Faturamento para empresas e grupos</p>
         </div>
         <Switch
           checked={orderTypes.corporate_b2b ?? false}
           onCheckedChange={(c) => setOrderTypes({ ...orderTypes, corporate_b2b: c })}
           className="scale-75"
         />
       </div>
     </div>
   </div>
 ) : isPhysicalDeliveryNiche ? (
   <div className="p-5 rounded-lg bg-muted/20 border border-border/80 space-y-3">
     <div className="space-y-1">
       <Label className="text-xs font-bold text-foreground">Modalidades de Atendimento</Label>
       <p className="text-xs text-muted-foreground">
         Selecione as formas que os clientes podem comprar e receber do seu estabelecimento.
       </p>
     </div>

     <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
       <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
         <div className="space-y-1">
           <span className="text-xs font-bold text-foreground">Delivery</span>
           <p className="text-xs text-muted-foreground">Entrega no endereço</p>
         </div>
         <Switch
           checked={orderTypes.delivery}
           onCheckedChange={(c) => setOrderTypes({ ...orderTypes, delivery: c })}
         />
       </div>

       <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
         <div className="space-y-1">
           <span className="text-xs font-bold text-foreground">Retirada</span>
           <p className="text-xs text-muted-foreground">Pegar no balcão</p>
         </div>
         <Switch
           checked={orderTypes.takeout}
           onCheckedChange={(c) => setOrderTypes({ ...orderTypes, takeout: c })}
         />
       </div>

       <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
         <div className="space-y-1">
           <span className="text-xs font-bold text-foreground">No Local / Mesas</span>
           <p className="text-xs text-muted-foreground">Consumo presencial</p>
         </div>
         <Switch
           checked={orderTypes.dine_in}
           onCheckedChange={(c) => setOrderTypes({ ...orderTypes, dine_in: c })}
         />
       </div>

       {isHomeServiceEligibleNiche({ ...(store || {}), primary_niche_id: segment }) && (
         <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70 sm:col-span-3">
           <div className="space-y-1">
             <span className="text-xs font-bold text-foreground">Domicílio / In-Loco</span>
             <p className="text-xs text-muted-foreground">Atendimento no endereço do cliente</p>
           </div>
           <Switch
             checked={Boolean(orderTypes.at_home ?? orderTypes.in_loco ?? false)}
             onCheckedChange={(c) => {
               setOrderTypes({ ...orderTypes, at_home: c, in_loco: c });
               setHomeServicePolicy((prev) => ({ ...prev, enabled: c }));
             }}
           />
         </div>
       )}
     </div>

     {isHomeServiceEligibleNiche({ ...(store || {}), primary_niche_id: segment }) &&
       Boolean(orderTypes.at_home ?? orderTypes.in_loco ?? false) && (
         <HomeServicePolicyCard
           value={{ ...homeServicePolicy, enabled: true }}
           onChange={setHomeServicePolicy}
         />
       )}
   </div>
 ) : (
   <div className="p-5 rounded-lg bg-muted/20 border border-border/80 space-y-3">
     <div className="space-y-1">
       <Label className="text-xs font-bold text-foreground">Canais de Atendimento e Prestação de Serviço</Label>
       <p className="text-xs text-muted-foreground">
         Defina as formas de atendimento oferecidas pelo seu negócio.
       </p>
     </div>

     <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
       <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
         <div className="space-y-1">
           <span className="text-xs font-bold text-foreground">Atendimento Presencial</span>
           <p className="text-xs text-muted-foreground">No estabelecimento</p>
         </div>
         <Switch
           checked={orderTypes.in_person ?? orderTypes.dine_in ?? true}
           onCheckedChange={(c) => setOrderTypes({ ...orderTypes, in_person: c, dine_in: c })}
           className="scale-75"
         />
       </div>

       {isHomeServiceEligibleNiche({ ...(store || {}), primary_niche_id: segment }) && (
         <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
           <div className="space-y-1">
             <span className="text-xs font-bold text-foreground">Domicílio / In-Loco</span>
             <p className="text-xs text-muted-foreground">No endereço do cliente</p>
           </div>
           <Switch
             checked={Boolean(orderTypes.at_home ?? orderTypes.in_loco ?? false)}
             onCheckedChange={(c) => {
               setOrderTypes({ ...orderTypes, at_home: c, in_loco: c });
               setHomeServicePolicy((prev) => ({ ...prev, enabled: c }));
             }}
             className="scale-75"
           />
         </div>
       )}

       <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border/70">
         <div className="space-y-1">
           <span className="text-xs font-bold text-foreground">Remoto / Online</span>
           <p className="text-xs text-muted-foreground">Via videoconferência</p>
         </div>
         <Switch
           checked={orderTypes.remote_online ?? true}
           onCheckedChange={(c) => setOrderTypes({ ...orderTypes, remote_online: c })}
           className="scale-75"
         />
       </div>
     </div>

     {isHomeServiceEligibleNiche({ ...(store || {}), primary_niche_id: segment }) &&
       Boolean(orderTypes.at_home ?? orderTypes.in_loco ?? false) && (
       <HomeServicePolicyCard
         value={{ ...homeServicePolicy, enabled: true }}
         onChange={setHomeServicePolicy}
       />
     )}
   </div>
 )}
 </Card>

 {/* Canal de Distribuição no Marketplace */}
 <Card className="p-6 rounded-2xl border-border bg-card space-y-5">
   <MultiBrandEcosystemGovernanceCard storeId={store?.id} mode="workspace" onUpdated={() => router.invalidate()} />
 </Card>

 {/* REG-02: SEO e Buscadores */}
 <Card className="p-6 rounded-2xl border-border bg-card space-y-5">
   <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border/40">
     <div className="space-y-1">
       <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
         <Globe className="size-4 text-primary" />
         <span>SEO e Buscadores</span>
       </h2>
       <p className="text-xs text-muted-foreground">
         Metadados exibidos no Google e ao compartilhar links da vitrine.
       </p>
     </div>
     <Button
       type="button"
       variant="outline"
       disabled={isSavingSeo}
       onClick={handleSaveSeo}
       className="h-11 min-h-11 rounded-xl text-xs font-semibold px-4 focus-visible:ring-2"
     >
       {isSavingSeo ? <Loader2 className="size-4 animate-spin mr-2" /> : <Save className="size-4 mr-2" />}
       Salvar SEO
     </Button>
   </div>

   <div className="space-y-4">
     <div className="space-y-1">
       <div className="flex items-center justify-between">
         <Label htmlFor="seo-title" className="text-xs font-semibold text-foreground">
           Título SEO (Meta Title)
         </Label>
         <span className="text-xs font-mono text-muted-foreground">{seoTitle.length}/60</span>
       </div>
       <Input
         id="seo-title"
         maxLength={60}
         value={seoTitle}
         onChange={(e) => setSeoTitle(e.target.value)}
         placeholder={name || "Nome da empresa e principal oferta"}
         className="h-11 min-h-11 text-xs rounded-xl"
       />
     </div>

     <div className="space-y-1">
       <div className="flex items-center justify-between">
         <Label htmlFor="seo-description" className="text-xs font-semibold text-foreground">
           Descrição SEO (Meta Description)
         </Label>
         <span className="text-xs font-mono text-muted-foreground">{seoDescription.length}/160</span>
       </div>
       <Textarea
         id="seo-description"
         maxLength={160}
         value={seoDescription}
         onChange={(e) => setSeoDescription(e.target.value)}
         placeholder="Resumo claro para aparecer nos resultados de busca..."
         className="min-h-20 text-xs rounded-xl"
       />
     </div>

     <div className="space-y-1">
       <Label htmlFor="seo-keywords" className="text-xs font-semibold text-foreground">
         Palavras-chave (separadas por vírgula)
       </Label>
       <Input
         id="seo-keywords"
         value={seoKeywords}
         onChange={(e) => setSeoKeywords(e.target.value)}
         placeholder="ex: excursões, pacotes de viagem, turismo rodoviário"
         className="h-11 min-h-11 text-xs rounded-xl"
       />
     </div>
   </div>
 </Card>
 </TabsContent>

 {/* ABA MARCA: Brand Kit & Voz da Marca */}
 <TabsContent value="marca" className="space-y-6">
   <BrandKitManagerPanel
     store={store}
     initialBrandKit={initialBrandKit}
     embedded
   />
 </TabsContent>

 {/* ABA CONHECIMENTO: Base de Conhecimento da IA & RAG */}
 <TabsContent value="conhecimento" className="space-y-6">
   <CompanyKnowledgeBasePanel
     store={store}
     initialContextSummary={initialContextSummary}
   />
 </TabsContent>

 {/* ABA 2: Contato & Endereço */}
 <TabsContent value="contato" className="space-y-6">
 <Card className="p-6 rounded-2xl border-border bg-card space-y-5 ">
 <div className=" pb-4">
 <h2 className="text-base font-semibold text-foreground">Contato e Localização</h2>
 <p className="text-xs text-muted-foreground">
 Dados utilizados para emissão de pedidos, frete local e comunicação com o cliente.
 </p>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground flex items-center gap-1">
 <Phone className="size-3 text-primary" />
 Telefone Comercial
 </Label>
 <Input
 value={phone}
 onChange={(e) => setPhone(e.target.value)}
 placeholder="(49) 3622-0000"
 className="rounded-lg text-xs h-11 min-h-11"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground flex items-center gap-1">
 <Phone className="size-3 text-success" />
 WhatsApp Oficial de Vendas
 </Label>
 <Input
 value={whatsappPhone}
 onChange={(e) => setWhatsappPhone(e.target.value)}
 placeholder="(49) 99999-9999"
 className="rounded-lg text-xs h-11 min-h-11"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground flex items-center gap-1">
 <Mail className="size-3 text-primary" />
 E-mail da Loja
 </Label>
 <Input
 type="email"
 value={email}
 onChange={(e) => setEmail(e.target.value)}
 placeholder="contato@minhaloja.com.br"
 className="rounded-lg text-xs h-11 min-h-11"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground flex items-center justify-between">
 <span>CNPJ Oficial da Empresa</span>
 {registrationStatus && (
 <Badge variant="outline" className="text-xs bg-emerald-500/10 text-emerald-600 border-emerald-500/30 gap-1 py-0 px-2 font-bold">
 <CheckCircle2 className="size-3" />
 <span>{registrationStatus}</span>
 </Badge>
 )}
 </Label>
 <div className="flex gap-2">
 <Input
 value={cnpj}
 onChange={(e) => {
 const formatted = formatCnpjMask(e.target.value);
 setCnpj(formatted);
 if (formatted.replace(/\D/g, "").length === 14) {
 handleLookupCnpj(formatted);
 }
 }}
 placeholder="00.000.000/0001-00"
 className="rounded-lg text-xs h-11 min-h-11 font-mono flex-1"
 />
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => handleLookupCnpj()}
 disabled={isSearchingCnpj}
 className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
 title="Puxar dados oficiais da Receita Federal / BrasilAPI"
 >
 {isSearchingCnpj ? (
 <Loader2 className="size-4 animate-spin text-primary" />
 ) : (
 <Search className="size-4 text-primary" />
 )}
 <span>Buscar</span>
 </Button>
 </div>
 </div>
 </div>

 {(corporateName || cnae || registrationStatus) && (
 <div className="rounded-lg border border-border/80 bg-muted/20 p-4 space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div className="flex items-center gap-2">
 <Building2 className="size-4 text-primary" />
 <span className="text-xs font-bold text-foreground">Ficha Cadastral Oficial (Receita Federal)</span>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 {registrationStatus && (
 <Badge variant="outline" className="text-xs bg-emerald-500/10 text-emerald-600 border-emerald-500/30 font-bold">
 Situação: {registrationStatus}
 </Badge>
 )}
 {cnae?.code && (
 <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/30 font-bold">
 CNAE: {cnae.code}
 </Badge>
 )}
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
 {corporateName && (
 <div>
 <span className="text-muted-foreground font-medium">Razão Social: </span>
 <span className="font-semibold text-foreground">{corporateName}</span>
 </div>
 )}
 {tradeName && (
 <div>
 <span className="text-muted-foreground font-medium">Nome Fantasia: </span>
 <span className="font-semibold text-foreground">{tradeName}</span>
 </div>
 )}
 {cnae?.description && (
 <div className="sm:col-span-2">
 <span className="text-muted-foreground font-medium">Atividade Principal: </span>
 <span className="text-foreground">{cnae.description}</span>
 </div>
 )}
 {legalNature && (
 <div className="sm:col-span-2">
 <span className="text-muted-foreground font-medium">Natureza Jurídica: </span>
 <span className="text-foreground">{legalNature}</span>
 </div>
 )}
 </div>
 </div>
 )}

 <div className="space-y-4">
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground flex items-center justify-between">
 <span>CEP</span>
 <span className="text-xs text-muted-foreground font-normal">Autocompleta rua e cidade</span>
 </Label>
 <div className="flex gap-2">
 <Input
 value={zipCode}
 onChange={(e) => {
 const formatted = formatCepMask(e.target.value);
 setZipCode(formatted);
 if (formatted.replace(/\D/g, "").length === 8) {
 handleLookupCep(formatted);
 }
 }}
 placeholder="00000-000"
 className="rounded-lg text-xs h-11 min-h-11 font-mono flex-1"
 />
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => handleLookupCep()}
 disabled={isSearchingCep}
 className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
 >
 {isSearchingCep ? <Loader2 className="size-4 animate-spin text-primary" /> : <Search className="size-4 text-primary" />}
 </Button>
 </div>
 </div>

 <div className="space-y-2 sm:col-span-2">
 <Label className="text-xs font-bold text-foreground">Bairro Oficial</Label>
 <Input
 value={neighborhood}
 onChange={(e) => setNeighborhood(e.target.value)}
 placeholder="Ex: Centro, Efapi, São Cristóvão"
 className="rounded-lg text-xs h-11 min-h-11"
 />
 </div>
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground">Logradouro, Número e Complemento</Label>
 <Input
 value={address}
 onChange={(e) => setAddress(e.target.value)}
 placeholder="Ex: Av. Getúlio Vargas, 100 - Sala 201"
 className="rounded-lg text-xs h-11 min-h-11"
 />
 </div>

 <CitySelect
 stateValue={state}
 cityValue={city}
 onStateChange={setState}
 onCityChange={setCity}
 />

 <div className="space-y-2 pt-1">
 <div className="flex items-center justify-between">
 <Label className="text-xs font-bold text-foreground">Coordenadas Georreferenciadas (GPS / Despacho)</Label>
 <span className="text-xs text-muted-foreground">Usadas no cálculo de rotas de entrega e despacho</span>
 </div>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground">Latitude</Label>
 <Input
 type="number"
 step="any"
 value={latitude ?? ""}
 onChange={(e) => setLatitude(e.target.value ? parseFloat(e.target.value) : null)}
 placeholder="-26.723"
 className="rounded-lg text-xs h-11 min-h-11 font-mono"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs text-muted-foreground">Longitude</Label>
 <Input
 type="number"
 step="any"
 value={longitude ?? ""}
 onChange={(e) => setLongitude(e.target.value ? parseFloat(e.target.value) : null)}
 placeholder="-53.518"
 className="rounded-lg text-xs h-11 min-h-11 font-mono"
 />
 </div>
 </div>
 </div>
 </div>
 </Card>
 <WorkspaceLocationsPanel />
 </TabsContent>

 {/* ABA: Entrega, Tempo de Preparo & Bairros */}
 <TabsContent value="entrega" className="space-y-6">
 <div className="space-y-6">
 <DeliveryTimeAndRadiusMatrix
 value={deliveryConfig}
 onChange={setDeliveryConfig}
 storeName={name || "Minha Loja"}
 storeCategory={currentNiche?.name || semantics?.name || "Loja"}
 storeLogoUrl={logoUrl}
 storeBannerUrl={bannerUrl}
 isGastronomy={semantics?.nicheId === "gastronomy" || segment === "gastronomy" || segment === "gastronomia"}
 neighborhoodsSlot={
 <div className="space-y-4 pt-4 border-t border-border/60">
 <div className="pb-1">
 <h3 className="text-sm font-bold text-foreground">Taxas por Bairro</h3>
 <p className="text-xs text-muted-foreground">
 Complemente o raio de entrega definindo regras e exceções por bairros específicos de {city || "sua cidade"}.
 </p>
 </div>
 <NeighborhoodsManager
 cityName={city || "Sua Cidade"}
 value={neighborhoods}
 onChange={setNeighborhoods}
 />
 </div>
 }
 />
 </div>

 <Card className="p-6 rounded-lg border-border bg-card space-y-5">
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border/40">
 <div>
 <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
 <Bike className="size-4 text-primary" />
 <span>Gestão de Entregadores & Despacho</span>
 </h3>
 <p className="text-xs text-muted-foreground mt-1">
 Controle motoboys da sua frota própria e integre chamados sob demanda via Waesy Go.
 </p>
 </div>
 <div className="flex items-center gap-2 flex-wrap">
 <Button
 asChild
 variant="outline"
 size="sm"
 className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
 >
 <Link to="/workspace/pedidos/entregadores">
 <Users className="size-3.5" />
 <span>Ver Entregadores</span>
 </Link>
 </Button>
 <Button
 asChild
 variant="outline"
 size="sm"
 className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
 >
 <Link to="/workspace/pedidos/entregadores/novo">
 <Plus className="size-3.5" />
 <span>Novo Entregador</span>
 </Link>
 </Button>
 <Button
 asChild
 size="sm"
 className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 bg-primary text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
 >
 <Link to="/workspace/pedidos/gestor">
 <Truck className="size-3.5" />
 <span>Painel de Despacho (KDS)</span>
 </Link>
 </Button>
 </div>
 </div>

 <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
 <div className="p-4 rounded-lg border border-border/80 bg-muted/20 space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground">Frota Própria (Interna)</span>
 <Badge variant="outline" className="text-xs py-0">Controle Total</Badge>
 </div>
 <p className="text-xs text-muted-foreground leading-relaxed">
 Motoboys fixos da sua loja. Você gerencia diárias, vales-combustível e acertos de taxas diretamente pelo painel financeiro.
 </p>
 </div>

 <div className="p-4 rounded-lg border border-primary/20 bg-primary/5 space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground">Waesy Go / MotoLink</span>
 <Badge variant="secondary" className="text-xs py-0 bg-primary/20 text-primary">R$ 0,99 taxa fixa</Badge>
 </div>
 <p className="text-xs text-muted-foreground leading-relaxed">
 Rede descentralizada de entregadores parceiros com despacho autônomo sob demanda. Zero comissão abusiva, 100% repassado ao condutor.
 </p>
 </div>
 </div>
 </Card>
 </TabsContent>

 {/* ABA 3: Horários de Atendimento */}
 <TabsContent value="horarios" className="space-y-6">
 <Card className="p-6 rounded-lg border-border bg-card space-y-5">
 <div className="pb-2">
 <h2 className="text-base font-bold text-foreground">Horários de Funcionamento</h2>
 <p className="text-xs text-muted-foreground">
 Define os horários de atendimento, agendamentos e recepção de novas solicitações.
 </p>
 </div>

 <BusinessHoursEditor
 value={hours}
 onChange={(newHours) => setHours(newHours)}
 holidayExceptions={holidayExceptions}
 onHolidayExceptionsChange={setHolidayExceptions}
 emergencyPauseUntil={emergencyPauseUntil}
 onEmergencyPauseChange={setEmergencyPauseUntil}
 showPresets={true}
 showStatusPreview={true}
 showHolidays={true}
 showEmergencyPause={true}
 />
 </Card>
 </TabsContent>

 {/* ABA 4: Políticas da Loja */}
 <TabsContent value="politicas" className="space-y-6">
 <Card className="p-6 rounded-lg border-border bg-card space-y-5 ">
 <div className="pb-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <div>
 <h2 className="text-base font-bold text-foreground">
   {isTourism ? "Políticas de Viagem & Embarque" : "Políticas Comerciais"}
 </h2>
 <p className="text-xs text-muted-foreground">
   {isTourism
     ? "Regras de cancelamento, validade de cotações, embarque ANAC e LGPD exibidas em propostas e vitrine."
     : "Exibidos no rodapé da vitrine e nas páginas de confirmação para garantir conformidade jurídica."}
 </p>
 </div>
 <Button
   type="button"
   variant="outline"
   className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
   onClick={() => {
     if (isTourism) {
       if (!terms.trim()) {
         setTerms(
           "Os serviços turísticos intermediados seguem as condições gerais da agência, operadoras parceiras e Código de Defesa do Consumidor.",
         );
       }
       if (!returnPolicy.trim()) {
         const defaultCancel =
           "Cancelamentos e remarcações seguem as regras tarifárias da companhia aérea, hotel ou operadora contratada, podendo incidir multa e diferença tarifária.";
         setReturnPolicy(defaultCancel);
         setCancellationPolicy(defaultCancel);
       }
       if (!boardingRules.trim()) {
         setBoardingRules(
           "Apresentação com antecedência mínima de 2h para voos nacionais e 3h para internacionais. Documento oficial com foto ou passaporte válido obrigatório conforme resolução ANAC.",
         );
       }
       if (!quotationPolicy.trim()) {
         setQuotationPolicy(
           "Valores e disponibilidade sujeitos a alteração sem aviso prévio até a emissão definitiva e confirmação do pagamento.",
         );
       }
       if (!privacyPolicy.trim()) {
         setPrivacyPolicy(
           "Dados pessoais e documentos de passageiros são tratados exclusivamente para reservas, emissões e embarque em conformidade com a LGPD.",
         );
       }
     } else {
       if (!terms.trim()) {
         setTerms(
           "As compras e atendimentos realizados nesta loja seguem as condições comerciais vigentes e o Código de Defesa do Consumidor.",
         );
       }
       if (!returnPolicy.trim()) {
         const defaultReturn = isPhysicalDeliveryNiche
           ? "Trocas e devoluções por arrependimento podem ser solicitadas em até 7 dias corridos após o recebimento, com produto sem uso."
           : "Cancelamentos e reagendamentos devem ser solicitados com antecedência mínima combinada no agendamento.";
         setReturnPolicy(defaultReturn);
         setCancellationPolicy(defaultReturn);
       }
       if (!privacyPolicy.trim()) {
         setPrivacyPolicy(
           "Os dados cadastrais são utilizados exclusivamente para processamento de pedidos, entrega e atendimento conforme a LGPD.",
         );
       }
     }
     toast.success("Modelo padrão aplicado aos campos vazios. Clique em Salvar para confirmar.");
   }}
 >
   <FileText className="size-4" />
   <span>Aplicar modelo padrão</span>
 </Button>
 </div>

 <div className="space-y-4">
 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground">Termos de Compra e Uso</Label>
 <Textarea
 value={terms}
 onChange={(e) => setTerms(e.target.value)}
 placeholder="Escreva os termos de uso aplicáveis à sua operação..."
 rows={4}
 className="rounded-lg text-xs"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground">
 {isTourism
 ? "Política de Cancelamento, Remarcação e Reembolso"
 : isPhysicalDeliveryNiche
 ? "Política de Trocas e Devoluções"
 : "Política de Cancelamento e Reagendamento"}
 </Label>
 <Textarea
 value={returnPolicy}
 onChange={(e) => {
   setReturnPolicy(e.target.value);
   setCancellationPolicy(e.target.value);
 }}
 placeholder={
 isTourism
 ? "Regras de cancelamento, multas de operadoras e companhias aéreas, remarcação e reembolso..."
 : isPhysicalDeliveryNiche
 ? "Instruções sobre prazos de 7 dias, condições do produto e reembolso..."
 : "Regras de antecedência para remarcação, tolerância de atraso e cancelamento..."
 }
 rows={4}
 className="rounded-lg text-xs"
 />
 </div>

 {isTourism && (
   <>
     <div className="space-y-2">
       <Label className="text-xs font-bold text-foreground">
         Regras de Embarque & Documentação (ANAC / Cadastur)
       </Label>
       <Textarea
         value={boardingRules}
         onChange={(e) => setBoardingRules(e.target.value)}
         placeholder="Antecedência de check-in, documentos aceitos para embarque nacional/internacional, autorização para menores..."
         rows={3}
         className="rounded-lg text-xs"
       />
     </div>

     <div className="space-y-2">
       <Label className="text-xs font-bold text-foreground">
         Validade de Cotações & Tarifas
       </Label>
       <Textarea
         value={quotationPolicy}
         onChange={(e) => setQuotationPolicy(e.target.value)}
         placeholder="Prazo de validade das cotações, variação cambial e garantia de tarifa somente após emissão..."
         rows={3}
         className="rounded-lg text-xs"
       />
     </div>

     <div className="space-y-2">
       <Label className="text-xs font-bold text-foreground">
         Política de Dados Sensíveis (Passaporte, Saúde & Vistos)
       </Label>
       <Textarea
         value={sensitiveDataPolicy}
         onChange={(e) => setSensitiveDataPolicy(e.target.value)}
         placeholder="Regras de proteção e descarte de documentos de viagem, passaportes, vacinas e autorizações..."
         rows={3}
         className="rounded-lg text-xs"
       />
     </div>

     <div className="pt-3 border-t border-border/40 space-y-3">
       <div>
         <h3 className="text-xs font-bold text-foreground">
           Regras Comerciais & Políticas Padrão das Propostas Web
         </h3>
         <p className="text-xs text-muted-foreground">
           Estes textos são puxados automaticamente ao criar novas propostas e páginas web da agência.
         </p>
       </div>

       <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
         <div className="space-y-1">
           <Label className="text-xs font-semibold text-foreground">
             Políticas da Agência (Atendimento & Emissão)
           </Label>
           <Textarea
             value={agencyPolicies}
             onChange={(e) => setAgencyPolicies(e.target.value)}
             placeholder="Atendimento, emissão de vouchers, suporte 24h..."
             rows={3}
             className="rounded-lg text-xs"
           />
         </div>
         <div className="space-y-1">
           <Label className="text-xs font-semibold text-foreground">
             Políticas Gerais (Check-in, No-Show & Taxas)
           </Label>
           <Textarea
             value={generalPolicies}
             onChange={(e) => setGeneralPolicies(e.target.value)}
             placeholder="Check-in/out, no-show, taxas locais..."
             rows={3}
             className="rounded-lg text-xs"
           />
         </div>
         <div className="space-y-1">
           <Label className="text-xs font-semibold text-foreground">
             Regras de Bagagem Padrão
           </Label>
           <Textarea
             value={baggageRules}
             onChange={(e) => setBaggageRules(e.target.value)}
             placeholder="Bagagem de mão 10kg, item pessoal, despacho..."
             rows={3}
             className="rounded-lg text-xs"
           />
         </div>
         <div className="space-y-1">
           <Label className="text-xs font-semibold text-foreground">
             Políticas de Hotel Padrão
           </Label>
           <Textarea
             value={hotelPolicies}
             onChange={(e) => setHotelPolicies(e.target.value)}
             placeholder="Horários de check-in/out, taxa turística, cama extra..."
             rows={3}
             className="rounded-lg text-xs"
           />
         </div>
         <div className="space-y-1">
           <Label className="text-xs font-semibold text-foreground">
             Regras Tarifárias Aéreas Padrão
           </Label>
           <Textarea
             value={airPolicies}
             onChange={(e) => setAirPolicies(e.target.value)}
             placeholder="Regra 24h ANAC, bilhete nominal, multa de remarcação..."
             rows={3}
             className="rounded-lg text-xs"
           />
         </div>
         <div className="space-y-1">
           <Label className="text-xs font-semibold text-foreground">
             Políticas de Transfers & Passeios
           </Label>
           <Textarea
             value={transferTourPolicies}
             onChange={(e) => setTransferTourPolicies(e.target.value)}
             placeholder="Tolerância de espera, bagagem no receptivo, cancelamento..."
             rows={3}
             className="rounded-lg text-xs"
           />
         </div>
       </div>

       <div className="max-w-xs space-y-1">
         <Label className="text-xs font-semibold text-foreground">
           Multa Contratual Padrão da Agência (%)
         </Label>
         <Input
           type="number"
           min={0}
           max={100}
           value={agencyPenaltyPct}
           onChange={(e) => setAgencyPenaltyPct(e.target.value)}
           placeholder="30"
           className="h-11 text-xs"
         />
       </div>

       <div className="pt-3 border-t border-border/40 space-y-3">
         <div>
           <h4 className="text-xs font-bold text-foreground">
             Banners Promocionais & Ads Centralizados da Agência
           </h4>
           <p className="text-xs text-muted-foreground">
             Cadastre campanhas uma única vez para aparecerem automaticamente nas propostas web da agência.
           </p>
         </div>

         <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
           <Input
             value={newCentralBannerTitle}
             onChange={(e) => setNewCentralBannerTitle(e.target.value)}
             placeholder="Título da campanha (Ex: Seguro Viagem 20% OFF)"
             className="h-11 text-xs"
           />
           <Input
             value={newCentralBannerCta}
             onChange={(e) => setNewCentralBannerCta(e.target.value)}
             placeholder="Texto do botão (Ex: Saiba Mais)"
             className="h-11 text-xs"
           />
           <select
             aria-label="Posição do banner centralizado"
             value={newCentralBannerPlacement}
             onChange={(e) => setNewCentralBannerPlacement(e.target.value as any)}
             className="h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground"
           >
             <option value="footer_banner">Rodapé da Proposta</option>
             <option value="mid_itinerary">Seção Promocional</option>
             <option value="sidebar_ad">Card Lateral (Sidebar)</option>
           </select>
           <select
             aria-label="Estilo do banner centralizado"
             value={newCentralBannerLayout}
             onChange={(e) => setNewCentralBannerLayout(e.target.value as any)}
             className="h-11 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground"
           >
             <option value="card_split">Card Dividido</option>
             <option value="full_banner">Banner Cheio</option>
             <option value="minimal_strip">Faixa Compacta</option>
             <option value="carousel_grid">Grade 2 Colunas</option>
           </select>
         </div>

         <Input
           value={newCentralBannerSubtitle}
           onChange={(e) => setNewCentralBannerSubtitle(e.target.value)}
           placeholder="Subtítulo / descrição da campanha (opcional)"
           className="h-11 text-xs"
         />
         <Input
           value={newCentralBannerLink}
           onChange={(e) => setNewCentralBannerLink(e.target.value)}
           placeholder="Link de destino (https://...)"
           className="h-11 text-xs"
         />
         <ImageUpload
           value={newCentralBannerUrl}
           onChange={(url) => setNewCentralBannerUrl(url)}
           bucket="cms-media"
           aspectPreset="banner"
         />
         <Button
           type="button"
           variant="outline"
           disabled={!newCentralBannerUrl.trim()}
           onClick={() => {
             if (!newCentralBannerUrl.trim()) return;
             setAgencyPromoBanners((prev) => [
               ...prev,
               {
                 id: `ad-${Date.now()}`,
                 title: newCentralBannerTitle.trim() || "Campanha da Agência",
                 subtitle: newCentralBannerSubtitle.trim() || null,
                 image_url: newCentralBannerUrl.trim(),
                 link_url: newCentralBannerLink.trim() || null,
                 cta_label: newCentralBannerCta.trim() || "Saiba Mais",
                 badge_text: "Destaque",
                 placement: newCentralBannerPlacement,
                 layout_style: newCentralBannerLayout,
                 active: true,
               },
             ].slice(0, 16));
             setNewCentralBannerUrl("");
             setNewCentralBannerTitle("");
             setNewCentralBannerSubtitle("");
             setNewCentralBannerLink("");
           }}
           className="h-11 min-h-11 px-4 gap-2 text-xs font-semibold cursor-pointer"
         >
           <Plus className="size-4" />
           <span>Adicionar Banner / Ad Centralizado</span>
         </Button>

         {agencyPromoBanners.length > 0 && (
           <div className="space-y-2">
             {agencyPromoBanners.map((ad) => (
               <div
                 key={ad.id}
                 className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-2"
               >
                 <div className="flex items-center gap-3 min-w-0">
                   <img
                     src={ad.image_url}
                     alt={ad.title}
                     className="h-10 w-16 rounded object-cover shrink-0 bg-background"
                   />
                   <div className="min-w-0">
                     <p className="text-xs font-semibold text-foreground truncate">{ad.title}</p>
                     <p className="text-2xs text-muted-foreground truncate">
                       {ad.placement === "sidebar_ad" ? "Sidebar" : "Proposta"} · {ad.layout_style || "card_split"}
                     </p>
                   </div>
                 </div>
                 <div className="flex items-center gap-2 shrink-0">
                   <Switch
                     checked={ad.active !== false}
                     onCheckedChange={(checked) =>
                       setAgencyPromoBanners((prev) =>
                         prev.map((item) => (item.id === ad.id ? { ...item, active: checked } : item)),
                       )
                     }
                   />
                   <Button
                     type="button"
                     variant="ghost"
                     size="sm"
                     aria-label={`Remover banner ${ad.title}`}
                     onClick={() =>
                       setAgencyPromoBanners((prev) => prev.filter((item) => item.id !== ad.id))
                     }
                     className="h-11 min-h-11 px-2 text-destructive cursor-pointer"
                   >
                     <Trash2 className="size-4" />
                   </Button>
                 </div>
               </div>
             ))}
           </div>
         )}
       </div>
     </div>
   </>
 )}

 <div className="space-y-2">
 <Label className="text-xs font-bold text-foreground">Política de Privacidade & LGPD</Label>
 <Textarea
 value={privacyPolicy}
 onChange={(e) => setPrivacyPolicy(e.target.value)}
 placeholder="Como sua empresa trata os dados dos clientes e LGPD..."
 rows={4}
 className="rounded-lg text-xs"
 />
 </div>
 </div>

 <div className="pt-4 border-t border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
   <div>
     <h3 className="text-xs font-bold text-foreground">Contratos Digitais & Cláusulas</h3>
     <p className="text-xs text-muted-foreground">
       {isTourism
         ? "Gerencie minutas de viagem, aditivos e assinatura eletrônica."
         : "Gerencie minutas comerciais e assinatura eletrônica."}
     </p>
   </div>
   <Button
     asChild
     variant="outline"
     className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
   >
     <Link to={(isTourism ? "/workspace/turismo/contratos" : "/workspace/contratos") as any}>
       <FileText className="size-4" />
       <span>Abrir Contratos</span>
       <ChevronRight className="size-4" />
     </Link>
   </Button>
 </div>
 </Card>
 </TabsContent>

 {/* ABA 5: Checkout & Modalidades de Pagamento */}
 <TabsContent value="checkout" className="space-y-6">
 {/* ── Modalidade de Processamento de Pagamentos & Gateway (Prioridade no Topo) ── */}
 <Card className="p-6 rounded-lg border-border bg-card space-y-6">
 <div className="pb-2 border-b border-border/40 flex items-center justify-between">
 <div>
 <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
 <CreditCard className="size-4 text-primary" />
 <span>Meios de Pagamento</span>
 </h2>
 <p className="text-xs text-muted-foreground mt-1">
 Escolha o modo de cobrança ou gerencie limites globais por canal (Online, App, PDV e Vendedores) na Central Financeira.
 </p>
 </div>
 <a
 href="/workspace/financeiro/pagamentos?tab=methods"
 className="inline-flex items-center justify-center h-11 min-h-11 px-4 rounded-lg border border-primary/40 bg-primary/10 text-primary text-xs font-bold hover:bg-primary/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
 >
 Formas de Recebimento (Financeiro)
 </a>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
 <button
            type="button"
            onClick={() => setPaymentProcessingMode("platform_gateway")}
            className={cn(
              "rounded-lg border p-4 cursor-pointer transition-colors motion-reduce:transition-none space-y-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
 paymentProcessingMode === "platform_gateway"
 ? "border-primary bg-primary/5 ring-1 ring-primary"
 : "border-border/70 hover:border-border"
 )}
 >
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground">Pagamentos Online & Gateway (APIs)</span>
 {paymentProcessingMode === "platform_gateway" && (
 <CheckCircle2 className="size-4 text-primary" />
 )}
 </div>
 <p className="text-xs text-muted-foreground leading-relaxed">
 Aceite cartão de crédito online, PIX automático e boleto conectando Asaas, Mercado Pago, Pagar.me, Stripe ou PayPal.
 </p>
 </button>

 <button
            type="button"
            onClick={() => setPaymentProcessingMode("direct_store")}
            className={cn(
              "rounded-lg border p-4 cursor-pointer transition-colors motion-reduce:transition-none space-y-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
 paymentProcessingMode === "direct_store"
 ? "border-primary bg-primary/5 ring-1 ring-primary"
 : "border-border/70 hover:border-border"
 )}
 >
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-foreground">Cobrança Direta da Empresa</span>
 {paymentProcessingMode === "direct_store" && (
 <CheckCircle2 className="size-4 text-primary" />
 )}
 </div>
 <p className="text-xs text-muted-foreground leading-relaxed">
 Chave Pix da sua empresa sem taxas intermediárias, ou acerto presencial conforme combinarem.
 </p>
 </button>
 </div>

 {paymentProcessingMode === "platform_gateway" && (
   <OnlinePaymentGatewaysQuickPanel initialIntegrations={initialIntegrations || []} />
 )}

 <div className="space-y-4 pt-2 border-t border-border/40">
 <div className="space-y-2">
 <Label className="text-xs font-semibold text-foreground">Chave Pix da Empresa (Recebimento Direto e Recibos)</Label>
 <Input
 value={pixKey}
 onChange={(e) => setPixKey(e.target.value)}
 placeholder="CPF, CNPJ, E-mail, Telefone ou Chave Aleatória"
 className="h-11 min-h-11 text-xs rounded-xl font-mono"
 />
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-semibold text-foreground">Instruções de Pagamento aos Clientes</Label>
 <Textarea
 value={paymentInstructions}
 onChange={(e) => setPaymentInstructions(e.target.value)}
 placeholder={
 isTourism
 ? "Ex: Efetue o Pix do sinal da reserva e envie o comprovante pelo WhatsApp da agência, ou solicite link de parcelamento."
 : "Ex: Efetue o Pix e envie o comprovante pelo WhatsApp da empresa, ou pague presencialmente."
 }
 className="min-h-20 text-xs rounded-xl"
 />
 </div>

 {/* REG-03: Regras de Desconto Pix e Parcelamento */}
 <div className="pt-4 border-t border-border/40 space-y-4">
   <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
     <div>
       <h3 className="text-xs font-bold text-foreground">Parcelamento e Desconto Pix</h3>
       <p className="text-xs text-muted-foreground">
         Regras comerciais aplicadas no cálculo de parcelas e desconto à vista.
       </p>
     </div>
     <Button
       type="button"
       variant="outline"
       disabled={isSavingPaymentRules}
       onClick={handleSavePaymentRules}
       className="h-11 min-h-11 rounded-xl text-xs font-semibold px-4 focus-visible:ring-2"
     >
       {isSavingPaymentRules ? <Loader2 className="size-4 animate-spin mr-2" /> : <Save className="size-4 mr-2" />}
       Salvar Regras
     </Button>
   </div>
   <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
     <div className="space-y-1">
       <Label htmlFor="pix-discount" className="text-xs font-semibold">Desconto Pix (%)</Label>
       <Input
         id="pix-discount"
         type="number"
         min={0}
         max={100}
         step="0.5"
         value={pixDiscountPct}
         onChange={(e) => setPixDiscountPct(Number(e.target.value))}
         className="h-11 min-h-11 text-xs rounded-xl"
       />
     </div>
     <div className="space-y-1">
       <Label htmlFor="max-installments" className="text-xs font-semibold">Máx. Parcelas</Label>
       <Input
         id="max-installments"
         type="number"
         min={1}
         max={12}
         value={maxInstallments}
         onChange={(e) => setMaxInstallments(Number(e.target.value))}
         className="h-11 min-h-11 text-xs rounded-xl"
       />
     </div>
     <div className="space-y-1">
       <Label htmlFor="interest-free" className="text-xs font-semibold">Parcelas sem Juros</Label>
       <Input
         id="interest-free"
         type="number"
         min={1}
         max={12}
         value={interestFreeInstallments}
         onChange={(e) => setInterestFreeInstallments(Number(e.target.value))}
         className="h-11 min-h-11 text-xs rounded-xl"
       />
     </div>
     <div className="space-y-1">
       <Label htmlFor="interest-rate" className="text-xs font-semibold">Juros ao Mês (%)</Label>
       <Input
         id="interest-rate"
         type="number"
         min={0}
         max={100}
         step="0.01"
         value={installmentInterestRate}
         onChange={(e) => setInstallmentInterestRate(Number(e.target.value))}
         className="h-11 min-h-11 text-xs rounded-xl"
       />
     </div>
   </div>
 </div>
 </div>
 </Card>

        {/* ── Matriz Unificada de Meios de Recebimento por Canal (Vitrine, App, PDV, Agendamento/WhatsApp) ── */}
        <Card className="p-6 rounded-2xl border-border bg-card">
          <GlobalPaymentPolicyPanel
            initialPolicy={initialGlobalPolicy || createDefaultGlobalPaymentPolicy()}
          />
        </Card>

        {/* Super Checkout: Opções Multi-Nicho & Comportamento */}
        <Card className="p-6 rounded-lg border-border bg-card space-y-6">
          <div className="pb-3 border-b border-border/40">
            <h2 className="text-sm font-bold text-foreground">
              Comportamento do Checkout
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Ative ou adapte os recursos do fechamento de acordo com o modelo da sua empresa.
            </p>
          </div>

          <div className="divide-y divide-border/50">
            {/* Bloco 1: Fiscal / CPF na Nota */}
            <div className="py-4 first:pt-0 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-xs font-bold text-foreground">CPF na Nota Fiscal</h3>
                  <p className="text-xs text-muted-foreground">Pergunta se o cliente deseja incluir documento fiscal</p>
                </div>
                <Switch
                  checked={cpfCheckoutEnabled}
                  onCheckedChange={setCpfCheckoutEnabled}
                />
              </div>

              {cpfCheckoutEnabled && (
                <div className="pt-2 pl-2 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Obrigatório preencher</span>
                    <Switch
                      checked={cpfCheckoutRequired}
                      onCheckedChange={setCpfCheckoutRequired}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Marcar "Sim" por padrão</span>
                    <Switch
                      checked={cpfCheckoutDefaultChecked}
                      onCheckedChange={setCpfCheckoutDefaultChecked}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Bloco 2: Logística & Quem Recebe */}
            {isPhysicalDeliveryNiche && (
              <div className="py-4 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-xs font-bold text-foreground">Recebedor</h3>
                    <p className="text-xs text-muted-foreground">Permite indicar outra pessoa (nome e telefone de contato)</p>
                  </div>
                  <Switch
                    checked={receiverInfoEnabled}
                    onCheckedChange={setReceiverInfoEnabled}
                  />
                </div>
              </div>
            )}

            {/* Bloco 3: Hortifrúti & Mercado: Falta de Itens */}
            {isPhysicalDeliveryNiche && (
              <div className="py-4 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-xs font-bold text-foreground">Falta de Itens</h3>
                    <p className="text-xs text-muted-foreground">Opções para quando um produto estiver esgotado no momento da separação</p>
                  </div>
                  <Switch
                    checked={substitutionPolicyEnabled}
                    onCheckedChange={setSubstitutionPolicyEnabled}
                  />
                </div>

                {substitutionPolicyEnabled && (
                  <div className="pt-2 pl-2 space-y-2 text-xs max-w-md">
                    <Label className="text-xs text-muted-foreground">Opção pré-selecionada sugerida:</Label>
                    <select
                      value={substitutionDefaultOption}
                      onChange={(e) => setSubstitutionDefaultOption(e.target.value as any)}
                      className="w-full h-11 px-3 rounded-lg bg-card border border-border/60 text-xs font-medium"
                    >
                      <option value="similar">Trocar por similar (mesma categoria)</option>
                      <option value="contact">Confirmar com o cliente via WhatsApp</option>
                      <option value="cancel">Cancelar item e abater valor</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Bloco 4: Gastronomia: Talheres Descartáveis */}
            {["gastronomy", "gastronomia", "restaurante", "restaurant", "food"].includes(
              segment?.toLowerCase() || "",
            ) && (
              <div className="py-4 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-xs font-bold text-foreground">Talheres e Descartáveis</h3>
                    <p className="text-xs text-muted-foreground">Pergunta ecológica: enviar talheres e guardanapos descartáveis?</p>
                  </div>
                  <Switch
                    checked={utensilsPolicyEnabled}
                    onCheckedChange={setUtensilsPolicyEnabled}
                  />
                </div>
              </div>
            )}

            {/* Bloco 5: Observações por Item */}
            <div className="py-4 last:pb-0 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-xs font-bold text-foreground">Observações por Item</h3>
                  <p className="text-xs text-muted-foreground">Permite ao cliente adicionar observações em itens individuais ("+ Observação do item")</p>
                </div>
                <Switch
                  checked={itemNotesEnabled}
                  onCheckedChange={setItemNotesEnabled}
                />
              </div>
            </div>
          </div>
        </Card>

        {/* ── Seletor de Modo de Layout do Checkout ── */}
        <Card className="p-6 rounded-lg border-border bg-card space-y-4">
          <div className="pb-2 border-b border-border/40">
            <h2 className="text-sm font-bold text-foreground">Layout e Fluxo do Checkout</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Escolha a apresentação do fechamento de pedido da sua loja.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { id: "auto", title: "Adaptativo por Nicho", desc: "Recomendado (Zero-Config). Ajusta automaticamente conforme o segmento." },
              { id: "one_page", title: "One-Page Fluido", desc: "Todas as seções em página contínua de alta conversão." },
              { id: "multi_step", title: "Multi-Step Wizard", desc: "Etapas sequenciais com avanço guiado (1. Dados -> 2. Entrega -> 3. Pagamento)." },
            ].map((opt) => (
              <button
                type="button"
                key={opt.id}
                onClick={() => setCheckoutLayoutMode(opt.id as any)}
                className={cn(
                  "p-4 rounded-lg border text-left cursor-pointer transition-colors motion-reduce:transition-none space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  checkoutLayoutMode === opt.id
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border/60 hover:border-border"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">{opt.title}</span>
                  {checkoutLayoutMode === opt.id && <CheckCircle2 className="size-4 text-primary" />}
                </div>
                <p className="text-xs text-muted-foreground leading-snug">{opt.desc}</p>
              </button>
            ))}
          </div>
        </Card>

        {/* ── Módulo de Produtos Digitais & Entregáveis (A05) ── */}
        <Card className="p-6 rounded-lg border-border bg-card space-y-4">
          <div className="pb-2 border-b border-border/40">
            <h2 className="text-sm font-bold text-foreground">Produtos Digitais & Vouchers</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Defina como seus clientes recebem conteúdos, arquivos, cursos ou acessos após a confirmação do pagamento.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { id: "secure_link", title: "Link com Senha Gerada", desc: "Link seguro com token/senha exclusiva gerada para cada comprador." },
              { id: "direct_download", title: "Download Direto de Arquivo", desc: "Download instantâneo de PDF, ZIP, áudio ou software na confirmação." },
              { id: "license_key", title: "Chave Serial / Licença", desc: "Emissão de código de ativação individual para desbloqueio." },
            ].map((dOpt) => (
              <button
                type="button"
                key={dOpt.id}
                onClick={() => setDigitalDeliveryType(dOpt.id as any)}
                className={cn(
                  "p-3 rounded-lg border cursor-pointer transition-colors motion-reduce:transition-none space-y-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  digitalDeliveryType === dOpt.id
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border/60 hover:border-border"
                )}
              >
                <span className="text-xs font-bold text-foreground">{dOpt.title}</span>
                <p className="text-xs text-muted-foreground leading-snug">{dOpt.desc}</p>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-foreground">URL Externa do Conteúdo (Drive, Área de Membros)</Label>
              <Input
                placeholder="https://drive.google.com/... ou link da área de membros"
                value={digitalExternalUrl}
                onChange={(e) => setDigitalExternalUrl(e.target.value)}
                className="h-11 text-xs rounded-lg"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-foreground">Instruções de Acesso para o Comprador</Label>
              <Input
                placeholder="Ex: Acesse o link acima e use sua senha gerada para desbloquear..."
                value={digitalInstructions}
                onChange={(e) => setDigitalInstructions(e.target.value)}
                className="h-11 text-xs rounded-lg"
              />
            </div>
          </div>
        </Card>

        {/* ── Módulo de Varejo por Quilo & Mercado (A14) ── */}
        {isPhysicalDeliveryNiche && (
          <Card className="p-6 rounded-lg border-border bg-card space-y-4">
            <div className="pb-2 border-b border-border/40">
              <h2 className="text-sm font-bold text-foreground">Produtos Pesáveis</h2>
              <p className="text-xs text-muted-foreground mt-1">
                Como sua empresa prefere gerenciar itens com microvariações de peso.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { id: "bands", title: "Faixas Fixas de Peso (100g em 100g)", desc: "Venda por faixas estimadas. O caixa físico ou PDV próprio absorve o acerto final." },
                { id: "scale_adjustment", title: "Separação com Ajuste de Balança", desc: "O separador digita o peso real medido no painel e o valor da nota/recibo é ajustado." },
              ].map((pOpt) => (
                <button
                  type="button"
                  key={pOpt.id}
                  onClick={() => setWeighablePricingMode(pOpt.id as any)}
                  className={cn(
                    "p-4 rounded-lg border cursor-pointer transition-colors motion-reduce:transition-none space-y-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    weighablePricingMode === pOpt.id
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "border-border/60 hover:border-border"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">{pOpt.title}</span>
                    {weighablePricingMode === pOpt.id && <CheckCircle2 className="size-4 text-primary" />}
                  </div>
                  <p className="text-xs text-muted-foreground leading-snug">{pOpt.desc}</p>
                </button>
              ))}
            </div>
          </Card>
        )}

        {/* ── Módulo de Políticas Financeiras de Serviços & Agendamentos (A08) ── */}
        <Card className="p-6 rounded-lg border-border bg-card space-y-4">
          <div className="pb-2 border-b border-border/40 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-foreground">
                {isTourism ? "Regras de Sinal e Reserva" : "Regras Financeiras de Agendamento"}
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                {isTourism
                  ? "Política padrão da agência. Aplique apenas nas viagens, pacotes e grupos em que você marcar esta regra."
                  : "Políticas de cobrança e proteção contra faltas (no-show) em serviços."}
              </p>
            </div>
            {isTourism && (
              <span className="text-2xs font-semibold px-2 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                Opcional por Viagem / Pacote / Grupo
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { id: "online_full", title: "100% Online Antecipado", desc: "Pagamento integral no ato da reserva pelo app para confirmar a vaga." },
              { id: "deposit_and_balance", title: "Sinal Antecipado + Saldo", desc: "Cobrança de percentual antecipado para garantir a vaga, com saldo combinado." },
              { id: "venue_pay", title: "Pagamento Presencial", desc: "Apenas reserva de vaga ou horário. Pagamento total presencialmente." },
            ].map((sOpt) => (
              <button
                type="button"
                key={sOpt.id}
                onClick={() => setServicePaymentPolicy(sOpt.id as any)}
                className={cn(
                  "p-3 rounded-lg border cursor-pointer transition-colors motion-reduce:transition-none space-y-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  servicePaymentPolicy === sOpt.id
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border/60 hover:border-border"
                )}
              >
                <span className="text-xs font-bold text-foreground">{sOpt.title}</span>
                <p className="text-xs text-muted-foreground leading-snug">{sOpt.desc}</p>
              </button>
            ))}
          </div>
          {servicePaymentPolicy === "deposit_and_balance" && (
            <div className="pt-2 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <Label className="text-xs text-muted-foreground whitespace-nowrap">Percentual de Sinal Antecipado (%):</Label>
                <NumericField
                  min={5}
                  max={90}
                  fallbackValue={30}
                  suffix="%"
                  value={serviceDepositPercentage}
                  onChange={setServiceDepositPercentage}
                  aria-label="Percentual de Sinal Antecipado (%)"
                  className="w-24 h-11 min-h-11 text-xs rounded-lg font-mono"
                />
                {isTourism && (
                  <span className="text-2xs text-muted-foreground font-mono">
                    Ex. R$ 1.000,00: Entrada {((1000 * serviceDepositPercentage) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} + Saldo {(1000 - (1000 * serviceDepositPercentage) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} = R$ 1.000,00
                  </span>
                )}
              </div>

              {isTourism && (
                <div className="p-3 rounded-lg bg-muted/30 border border-border/50 space-y-3">
                  <label className="flex items-center gap-2 cursor-pointer select-none min-h-11">
                    <input
                      type="checkbox"
                      checked={serviceFullPaymentBeforeDeparture}
                      onChange={(e) => setServiceFullPaymentBeforeDeparture(e.target.checked)}
                      className="size-4 rounded border-border text-primary cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
                    />
                    <span className="text-xs font-semibold text-foreground">
                      Exigir pagamento total (entrada + saldo) até a data do embarque
                    </span>
                  </label>
                  {serviceFullPaymentBeforeDeparture && (
                    <div className="flex flex-wrap items-center gap-3 pl-6">
                      <Label className="text-2xs text-muted-foreground whitespace-nowrap">
                        Dias de antecedência antes do embarque (0 = até o dia do embarque):
                      </Label>
                      <NumericField
                        min={0}
                        max={180}
                        fallbackValue={0}
                        value={serviceBalanceDeadlineDays}
                        onChange={setServiceBalanceDeadlineDays}
                        aria-label="Dias de antecedência antes do embarque"
                        className="w-24 h-11 min-h-11 text-xs rounded-lg font-mono"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </Card>

 {/* ── Formas de Pagamento Adicionais / Presenciais (Venda Direta) ── */}
 <Card className="p-6 rounded-2xl border-border bg-card space-y-6">
 <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/40">
 <div>
 <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
 <CreditCard className="size-4 text-primary" />
 <span>{isPhysicalDeliveryNiche ? "Pagamento na Entrega" : "Formas de Pagamento Adicionais"}</span>
 </h2>
 <p className="text-xs text-muted-foreground mt-1">
 {isPhysicalDeliveryNiche
 ? "Opções para o cliente pagar ao motorista/entregador ou no balcão da loja."
 : "Opções complementares como link parcelado, boleto, transferência ou pagamento na sede."}
 </p>
 </div>

 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => setIsAddingMethod(!isAddingMethod)}
 className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Plus className="size-4" />
 <span>Nova Forma</span>
 </Button>
 </div>

 {/* Sugestões Rápidas de Presets */}
 <div className="space-y-2">
 <Label className="text-xs font-bold text-muted-foreground">Sugestões Rápidas:</Label>
 <div className="flex flex-wrap gap-2">
 {isPhysicalDeliveryNiche ? (
 <>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => {
 setNewMethodName("Maquininha de Cartão (Débito e Crédito)");
 setNewMethodInstructions("Levamos a maquininha até você. Aceitamos Visa, Master, Elo e Hipercard.");
 setIsAddingMethod(true);
 }}
 >
 + Maquininha na Entrega
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => {
 setNewMethodName("Dinheiro (Informar Troco)");
 setNewMethodInstructions("Pagamento em dinheiro no momento da entrega.");
 setIsAddingMethod(true);
 }}
 >
 + Dinheiro com Troco
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => {
 setNewMethodName("Pix no Balcão");
 setNewMethodInstructions("Pague via QR Code exibido diretamente no balcão da loja.");
 setIsAddingMethod(true);
 }}
 >
 + Pix no Balcão
 </Button>
 </>
 ) : (
 <>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => {
 setNewMethodName("Link de Cartão Parcelado (até 12x)");
 setNewMethodInstructions("Enviamos o link seguro para parcelamento no cartão de crédito.");
 setIsAddingMethod(true);
 }}
 >
 + Link de Cartão Parcelado
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => {
 setNewMethodName("Boleto Bancário / Faturamento");
 setNewMethodInstructions("Emissão de boleto após confirmação dos dados cadastrais.");
 setIsAddingMethod(true);
 }}
 >
 + Boleto Bancário
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => {
 setNewMethodName("Pix ou Cartão Presencial");
 setNewMethodInstructions("Pagamento realizado diretamente na sede ou escritório.");
 setIsAddingMethod(true);
 }}
 >
 + Pix ou Cartão Presencial
 </Button>
 </>
 )}
 </div>
 </div>

 {/* Formulário de Adicionar Nova Forma */}
 {isAddingMethod && (
 <div className="p-4 rounded-lg bg-muted/40 border border-border/70 space-y-3 animate-in fade-in-50">
 <div className="space-y-1">
 <Label className="text-xs font-semibold text-foreground">Nome da Forma *</Label>
 <Input
 value={newMethodName}
 onChange={(e) => setNewMethodName(e.target.value)}
 placeholder="Ex: Maquininha de Cartão na Entrega, Dinheiro..."
 className="h-11 min-h-11 text-xs rounded-xl"
 />
 </div>
 <div className="space-y-1">
 <Label className="text-xs font-semibold text-foreground">Instruções ao Cliente (Opcional)</Label>
 <Input
 value={newMethodInstructions}
 onChange={(e) => setNewMethodInstructions(e.target.value)}
 placeholder="Ex: Aceitamos débito, crédito e vale refeição..."
 className="h-11 min-h-11 text-xs rounded-xl"
 />
 </div>
 <div className="flex justify-end gap-2 pt-1">
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => {
 setIsAddingMethod(false);
 setNewMethodName("");
 setNewMethodInstructions("");
 }}
 className="h-11 min-h-11 px-4 rounded-lg text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 Cancelar
 </Button>
 <Button
 type="button"
 size="sm"
 onClick={handleCreateManualMethod}
 className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 Salvar Opção
 </Button>
 </div>
 </div>
 )}

 {/* Listagem de Formas Cadastradas */}
 {manualMethods.length === 0 ? (
 <p className="text-xs text-muted-foreground italic">
 Nenhuma forma presencial cadastrada ainda. Utilize os botões de sugestão rápida acima para adicionar.
 </p>
 ) : (
 <div className="space-y-3">
 {manualMethods.map((method: any) => (
 <div
 key={method.id}
 className="p-4 rounded-lg border border-border bg-card flex items-center justify-between gap-3"
 >
 <div className="space-y-1 min-w-0">
 <div className="flex items-center gap-2">
 <span className="text-xs font-bold text-foreground">{method.name}</span>
 <Badge
 variant={method.is_active ? "default" : "secondary"}
 className="text-xs font-semibold"
 >
 {method.is_active ? "Ativo" : "Inativo"}
 </Badge>
 </div>
 {method.instructions && (
 <p className="text-xs text-muted-foreground truncate">{method.instructions}</p>
 )}
 </div>

 <div className="flex items-center gap-3 shrink-0">
 <Switch
 checked={method.is_active}
 onCheckedChange={() => handleToggleManualMethod(method)}
 />
 <Button
 type="button"
 variant="ghost"
 size="sm"
 aria-label={`Remover forma de pagamento ${method.name}`}
 onClick={() => handleDeleteManualMethod(method.id)}
 className="size-11 min-h-11 min-w-11 p-0 text-destructive/70 hover:text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Trash2 className="size-4" />
 </Button>
 </div>
 </div>
 ))}
 </div>
 )}
 </Card>

 <Card className="p-6 rounded-2xl border-border bg-card space-y-6">
 <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/40">
 <div>
 <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
 <ListChecks className="size-4 text-primary" />
 <span>Campos ({currentNiche.name})</span>
 </h2>
 <p className="text-xs text-muted-foreground mt-1">
 Perguntas adicionais que o cliente responde durante o fechamento do pedido.
 </p>
 </div>

 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => {
 setCustomFields((prev) => [
 ...prev,
 {
 id: `field_${Date.now()}`,
 label: "",
 placeholder: "",
 type: "text",
 required: true,
 help_text: "",
 },
 ]);
 }}
 className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Plus className="size-4" />
 <span>Adicionar Campo</span>
 </Button>
 </div>

 {/* Presets Sugeridos do Nicho */}
 <div className="space-y-2">
 <Label className="text-xs font-bold text-muted-foreground">Sugestões Rápidas para {currentNiche.name}:</Label>
 <div className="flex flex-wrap gap-2">
 {isTourism ? (
 <>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => setCustomFields((p) => [...p, { id: `f_${Date.now()}`, label: "Documento / Passaporte do Titular", placeholder: "RG, CPF ou Passaporte", type: "text", required: true }])}
 >
 + Documento / Passaporte
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => setCustomFields((p) => [...p, { id: `f_${Date.now()}`, label: "Data de Nascimento dos Passageiros", placeholder: "Ex: Passageiro 1: 15/04/1990", type: "text", required: true }])}
 >
 + Data de Nascimento
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => setCustomFields((p) => [...p, { id: `f_${Date.now()}`, label: "Preferência de Assento / Acomodação", placeholder: "Ex: Janela, Quarto Casal", type: "text", required: false }])}
 >
 + Preferência de Assento
 </Button>
 </>
 ) : isPhysicalDeliveryNiche ? (
 <>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => setCustomFields((p) => [...p, { id: `f_${Date.now()}`, label: "Observações / Alergias", placeholder: "Sem cebola, alergia a glúten...", type: "text", required: false }])}
 >
 + Observações / Alergias
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => setCustomFields((p) => [...p, { id: `f_${Date.now()}`, label: "Precisa de Troco?", placeholder: "Ex: Troco para R$ 50", type: "text", required: false }])}
 >
 + Troco em Dinheiro
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => setCustomFields((p) => [...p, { id: `f_${Date.now()}`, label: "Ponto de Referência", placeholder: "Próximo à praça central...", type: "text", required: false }])}
 >
 + Ponto de Referência
 </Button>
 </>
 ) : (
 <>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => setCustomFields((p) => [...p, { id: `f_${Date.now()}`, label: "CPF na Nota Fiscal", placeholder: "000.000.000-00", type: "text", required: false }])}
 >
 + CPF na Nota
 </Button>
 <Button
 type="button"
 variant="outline"
 size="sm"
 className="rounded-lg text-xs h-11 min-h-11"
 onClick={() => setCustomFields((p) => [...p, { id: `f_${Date.now()}`, label: "Instruções Especiais", placeholder: "Digite aqui suas orientações...", type: "textarea", required: false }])}
 >
 + Instruções Especiais
 </Button>
 </>
 )}
 </div>
 </div>

 {customFields.length === 0 ? (
 <div className="py-8 text-center space-y-1 border border-dashed border-border/70 rounded-lg">
 <ListChecks className="size-5 text-muted-foreground mx-auto" />
 <p className="text-xs font-medium text-muted-foreground">Nenhum campo personalizado ativo.</p>
 </div>
 ) : (
 <div className="space-y-4">
 {customFields.map((field, idx) => (
 <div
 key={field.id || idx}
 className="p-4 rounded-lg bg-muted/20 space-y-4"
 >
 <div className="flex items-center justify-between">
 <span className="text-xs font-mono font-bold text-foreground">
 Pergunta #{idx + 1}
 </span>
 <Button
 type="button"
 size="icon"
 variant="ghost"
 aria-label={`Remover pergunta ${idx + 1}`}
 onClick={() => {
 setCustomFields((prev) => prev.filter((_, i) => i !== idx));
 }}
 className="size-11 min-h-11 min-w-11 text-destructive hover:bg-destructive/10 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Trash2 className="size-4" />
 </Button>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
 <div className="space-y-1 sm:col-span-2">
 <Label className="text-xs font-bold">Título da Pergunta / Label *</Label>
 <Input
 value={field.label || ""}
 onChange={(e) => {
 const val = e.target.value;
 setCustomFields((prev) =>
 prev.map((f, i) => (i === idx ? { ...f, label: val } : f)),
 );
 }}
 placeholder="ex: Placa do Veículo, Nome para Gravação, etc."
 className="rounded-lg text-xs h-11 min-h-11"
 />
 </div>

 <div className="space-y-1">
 <Label className="text-xs font-bold">Tipo de Resposta</Label>
 <select
 value={field.type || "text"}
 onChange={(e) => {
 const val = e.target.value;
 setCustomFields((prev) =>
 prev.map((f, i) => (i === idx ? { ...f, type: val } : f)),
 );
 }}
 className="w-full h-11 min-h-11 px-3 rounded-lg bg-card text-xs font-semibold"
 >
 <option value="text">Texto Curto</option>
 <option value="textarea">Texto Longo (Mensagem)</option>
 <option value="date">Data</option>
 <option value="number">Número</option>
 </select>
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
 <div className="space-y-1">
 <Label className="text-xs font-bold">Texto de Exemplo (Placeholder)</Label>
 <Input
 value={field.placeholder || ""}
 onChange={(e) => {
 const val = e.target.value;
 setCustomFields((prev) =>
 prev.map((f, i) => (i === idx ? { ...f, placeholder: val } : f)),
 );
 }}
 placeholder="ex: ABC-1234 ou Maria & João"
 className="rounded-lg text-xs h-11 min-h-11"
 />
 </div>

 <div className="flex items-center justify-between p-2 rounded-lg bg-card ">
 <div>
 <Label className="text-xs font-bold block">Resposta Obrigatória</Label>
 <span className="text-xs text-muted-foreground">
 Cliente não consegue pagar sem preencher
 </span>
 </div>
 <Switch
 checked={field.required ?? true}
 onCheckedChange={(checked) => {
 setCustomFields((prev) =>
 prev.map((f, i) => (i === idx ? { ...f, required: checked } : f)),
 );
 }}
 />
 </div>
 </div>
 </div>
 ))}
 </div>
 )}
 </Card>
 </TabsContent>

 {/* ABA 7: Sistema, Auditoria & Zona de Perigo (REG-01 & REG-04) */}
 <TabsContent value="sistema" className="space-y-6">
   {/* REG-04: Registro de Auditoria da Equipe */}
   <Card className="p-6 rounded-2xl border-border bg-card space-y-5">
     <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border/40">
       <div className="space-y-1">
         <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
           <History className="size-4 text-primary" />
           <span>Registro de Auditoria</span>
         </h2>
         <p className="text-xs text-muted-foreground">
           Histórico imutável de ações operacionais realizadas pela equipe neste workspace.
         </p>
       </div>
       <div className="flex items-center gap-2">
         <Input
           value={auditSearch}
           onChange={(e) => setAuditSearch(e.target.value)}
           placeholder="Filtrar por ação ou usuário..."
           className="h-11 min-h-11 text-xs rounded-xl w-full sm:w-56"
         />
         <Button
           type="button"
           variant="outline"
           disabled={auditLoading}
           onClick={loadAuditLogs}
           className="h-11 min-h-11 rounded-xl text-xs font-semibold px-4 focus-visible:ring-2"
         >
           <RefreshCw className={cn("size-4 mr-2", auditLoading && "animate-spin")} />
           Atualizar
         </Button>
       </div>
     </div>

     {auditLoading && auditLogs.length === 0 ? (
       <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
         <Loader2 className="size-4 animate-spin" />
         <span>Carregando eventos de auditoria...</span>
       </div>
     ) : auditError ? (
       <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
         <p className="text-xs text-destructive font-medium">{auditError}</p>
         <Button type="button" variant="outline" onClick={loadAuditLogs} className="h-11 min-h-11 rounded-xl text-xs">
           Tentar novamente
         </Button>
       </div>
     ) : auditLogs.length === 0 ? (
       <div className="py-10 text-center space-y-1 border border-dashed border-border/70 rounded-xl">
         <History className="size-5 text-muted-foreground mx-auto" />
         <p className="text-xs font-medium text-muted-foreground">Nenhum evento de auditoria registrado ainda.</p>
       </div>
     ) : (
       <div className="carousel">
         <table className="w-full text-left border-collapse text-xs">
           <thead>
             <tr className="border-b border-border/60 text-muted-foreground">
               <th className="py-2 px-3 font-semibold">Data / Hora</th>
               <th className="py-2 px-3 font-semibold">Responsável</th>
               <th className="py-2 px-3 font-semibold">Ação</th>
               <th className="py-2 px-3 font-semibold">Descrição</th>
               <th className="py-2 px-3 font-semibold">Origem</th>
             </tr>
           </thead>
           <tbody className="divide-y divide-border/40">
             {auditLogs
               .filter((log) => {
                 const q = auditSearch.trim().toLowerCase();
                 if (!q) return true;
                 return (
                   String(log.action || "").toLowerCase().includes(q) ||
                   String(log.description || "").toLowerCase().includes(q) ||
                   String(log.actor_name || log.profiles?.full_name || "").toLowerCase().includes(q) ||
                   String(log.entity_type || "").toLowerCase().includes(q)
                 );
               })
               .slice(0, 50)
               .map((log) => (
                 <tr key={log.id} className="hover:bg-muted/30">
                   <td className="py-2 px-3 whitespace-nowrap font-mono text-muted-foreground">
                     {log.created_at ? new Date(log.created_at).toLocaleString("pt-BR") : "—"}
                   </td>
                   <td className="py-2 px-3 font-medium text-foreground">
                     {log.actor_name || log.profiles?.full_name || "Sistema"}
                   </td>
                   <td className="py-2 px-3">
                     <Badge variant="outline" className="font-mono text-xs">
                       {log.action || "EVENT"}
                     </Badge>
                   </td>
                   <td className="py-2 px-3 text-foreground/90 max-w-md">
                     {log.description || `${log.entity_type || "registro"}`}
                   </td>
                   <td className="py-2 px-3 text-muted-foreground whitespace-nowrap">
                     {log.geo_city || log.ip_address || "—"}
                   </td>
                 </tr>
               ))}
           </tbody>
         </table>
       </div>
     )}
   </Card>

   {/* REG-01: Zona de Perigo — Zerar Dados da Conta */}
   <Card className="p-6 rounded-2xl border-destructive/30 bg-card space-y-4">
     <div className="pb-4 border-b border-destructive/20 space-y-1">
       <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
         <h2 className="text-base font-semibold text-destructive flex items-center gap-2">
           <AlertTriangle className="size-4" />
           <span>Zona de Perigo</span>
         </h2>
         <Button
           type="button"
           variant="outline"
           disabled={hardRefreshPreviewLoading}
           onClick={loadHardRefreshPreview}
           className="h-11 min-h-11 rounded-xl text-xs font-semibold px-4 focus-visible:ring-2"
         >
           <RefreshCw className={cn("size-4 mr-2", hardRefreshPreviewLoading && "animate-spin")} />
           Verificar Dados Atuais
         </Button>
       </div>
       <p className="text-xs text-muted-foreground leading-relaxed">
         Zera os dados operacionais desta conta (leads, CRM, tarefas, vendas, pedidos, cotações, viagens, propostas, vouchers, contratos, financeiro, e-mail e conversas), preservando seu login, equipe, conexão WhatsApp e configurações da empresa.
       </p>
     </div>

     {/* Inventário pré-reset em tempo real */}
     {hardRefreshPreviewLoading && !hardRefreshPreview ? (
       <div className="p-4 rounded-xl bg-muted/30 flex items-center gap-2 text-xs text-muted-foreground">
         <Loader2 className="size-4 animate-spin" />
         <span>Inspecionando registros operacionais da conta...</span>
       </div>
     ) : hardRefreshPreviewError ? (
       <div role="alert" className="p-4 rounded-xl bg-destructive/5 border border-destructive/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
         <p className="text-xs text-destructive break-words">{hardRefreshPreviewError}</p>
         <Button type="button" variant="outline" onClick={loadHardRefreshPreview} className="h-11 min-h-11 rounded-xl text-xs focus-visible:ring-2">
           Tentar novamente
         </Button>
       </div>
     ) : hardRefreshPreview ? (
       <div className="p-4 rounded-xl bg-muted/30 space-y-2">
         <div className="flex flex-wrap items-center justify-between gap-2">
           <p className="text-xs font-semibold text-foreground">
             Diagnóstico atual da conta
           </p>
           <div className="flex flex-wrap items-center gap-2">
             <Badge variant="outline" className="font-mono text-xs tabular-nums">
               {hardRefreshPreview.total_operational} operacionais
             </Badge>
             <Badge variant="outline" className="font-mono text-xs tabular-nums">
               {hardRefreshPreview.total_catalog} catálogo
             </Badge>
           </div>
         </div>
         {hardRefreshPreview.total_operational === 0 && hardRefreshPreview.total_catalog === 0 ? (
           <p className="text-xs text-muted-foreground">
             Nenhum registro operacional ou de catálogo pendente nesta conta.
           </p>
         ) : (
           <p className="text-xs text-muted-foreground tabular-nums">
             Leads: {hardRefreshPreview.counts.leads} · Clientes: {hardRefreshPreview.counts.customers} · Conversas: {hardRefreshPreview.counts.chat_threads} · WhatsApp: {hardRefreshPreview.counts.whatsapp_records} · Cotações: {hardRefreshPreview.counts.quotes} · Propostas: {hardRefreshPreview.counts.proposals} · Viagens: {hardRefreshPreview.counts.trips} · Tarefas: {hardRefreshPreview.counts.tasks} · Contratos: {hardRefreshPreview.counts.contracts} · Financeiro: {hardRefreshPreview.counts.financial} · Pedidos: {hardRefreshPreview.counts.orders} · Catálogo: {hardRefreshPreview.counts.catalog}
           </p>
         )}
         {!hardRefreshPreview.can_execute && (
           <p role="alert" className="text-xs font-semibold text-destructive">
             Seu perfil atual ({hardRefreshPreview.actor_role}) não tem permissão de proprietário para zerar os dados desta empresa.
           </p>
         )}
       </div>
     ) : null}

     <div className="space-y-3">
       <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-muted/30">
         <div className="space-y-1">
           <Label htmlFor="hard-refresh-whatsapp" className="text-xs font-semibold text-foreground cursor-pointer">
             Limpar contatos, grupos e histórico de webhooks WhatsApp
           </Label>
           <p className="text-xs text-muted-foreground">
             Remove contatos sincronizados, eventos de webhook e filas mantendo a conexão ativa do número.
           </p>
         </div>
         <Switch
           id="hard-refresh-whatsapp"
           checked={hardRefreshIncludeWhatsapp}
           onCheckedChange={setHardRefreshIncludeWhatsapp}
         />
       </div>

       <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-muted/30">
         <div className="space-y-1">
           <Label htmlFor="hard-refresh-catalog" className="text-xs font-semibold text-foreground cursor-pointer">
             Também apagar catálogo de pacotes, produtos e categorias
           </Label>
           <p className="text-xs text-muted-foreground">
             Mantenha desmarcado para preservar seus pacotes, ofertas e produtos cadastrados.
           </p>
         </div>
         <Switch
           id="hard-refresh-catalog"
           checked={hardRefreshIncludeCatalog}
           onCheckedChange={setHardRefreshIncludeCatalog}
         />
       </div>
     </div>

     <div className="space-y-2">
       <Label htmlFor="hard-refresh-confirm" className="text-xs font-bold text-destructive">
         Para confirmar a exclusão irreversível, digite: {CANONICAL_HARD_REFRESH_CONFIRM_PHRASE}
       </Label>
       <div className="flex flex-col sm:flex-row gap-3">
         <Input
           id="hard-refresh-confirm"
           value={hardRefreshText}
           aria-describedby="hard-refresh-confirm-hint"
           aria-invalid={hardRefreshText.trim().length > 0 && !isHardRefreshConfirmValid}
           onChange={(e) => {
             setHardRefreshText(e.target.value);
             if (hardRefreshError) setHardRefreshError(null);
           }}
           placeholder={CANONICAL_HARD_REFRESH_CONFIRM_PHRASE}
           className="h-11 min-h-11 max-w-md border-destructive/40 text-xs font-mono rounded-xl focus-visible:ring-2"
         />
         <Button
           type="button"
           variant="destructive"
           disabled={
             isRefreshingAccount ||
             !isHardRefreshConfirmValid ||
             hardRefreshPreview?.can_execute === false
           }
           onClick={handleHardRefresh}
           className="h-11 min-h-11 rounded-xl text-xs font-semibold px-5 focus-visible:ring-2"
         >
           {isRefreshingAccount ? (
             <>
               <Loader2 className="size-4 animate-spin mr-2" />
               Zerando Dados...
             </>
           ) : (
             "Zerar Dados da Conta"
           )}
         </Button>
       </div>
       {hardRefreshText.trim().length > 0 && !isHardRefreshConfirmValid && (
         <p id="hard-refresh-confirm-hint" className="text-xs text-muted-foreground">
           Frase incompleta. Digite <span className="font-mono font-semibold text-foreground">{CANONICAL_HARD_REFRESH_CONFIRM_PHRASE}</span> (com ou sem acento) para liberar o botão.
         </p>
       )}
     </div>

     {hardRefreshError && (
       <div role="alert" className="p-4 rounded-xl bg-destructive/5 border border-destructive/30 space-y-1">
         <p className="text-xs font-semibold text-destructive">Não foi possível concluir o reset</p>
         <p className="text-xs text-destructive/90 break-words">{hardRefreshError}</p>
       </div>
     )}

     {hardRefreshResult && (
       <div role="status" className="p-4 rounded-xl bg-muted/40 space-y-2">
         <div className="flex items-center justify-between gap-2">
           <p className="text-xs font-semibold text-foreground">
             {hardRefreshResult.message}
           </p>
           <Badge variant="outline" className="font-mono text-xs tabular-nums">
             {hardRefreshResult.total_rows_deleted} registros
           </Badge>
         </div>
         <p className="text-xs text-muted-foreground tabular-nums">
           Leads: {hardRefreshResult.stats.leads} · Clientes: {hardRefreshResult.stats.customers} · Conversas: {hardRefreshResult.stats.chat_threads} · WhatsApp: {hardRefreshResult.stats.whatsapp_records} · Cotações: {hardRefreshResult.stats.quotes} · Propostas: {hardRefreshResult.stats.proposals} · Viagens: {hardRefreshResult.stats.trips} · Tarefas: {hardRefreshResult.stats.tasks} · Contratos: {hardRefreshResult.stats.contracts} · Financeiro: {hardRefreshResult.stats.financial} · Pedidos: {hardRefreshResult.stats.orders}
         </p>
         {hardRefreshResult.offload_warnings && hardRefreshResult.offload_warnings.length > 0 && (
           <p className="text-xs text-muted-foreground break-words">
             Avisos de telemetria secundária: {hardRefreshResult.offload_warnings.join(" | ")}
           </p>
         )}
       </div>
     )}
   </Card>
 </TabsContent>
 </Tabs>
 </div>
 );
}
