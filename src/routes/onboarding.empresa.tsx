import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  Building2,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  User,
  ShieldCheck,
  Store,
  Compass,
  UtensilsCrossed,
  ShoppingBag,
  Car,
  Home,
  Wrench,
  Truck,
  Ticket,
  Scale,
  Calendar,
  Search,
  Loader2,
  MapPin,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getUserSession, syncSessionToCookies } from "@/services/auth.functions";
import { setTenantContext } from "@/services/identity.functions";
import { setClientContextCookies } from "@/lib/context-auth";
import { collectClientAttribution } from "@/lib/attribution-collector";
import {
  registerEnterpriseOnboardingFn,
  ensureEnterpriseTitularSessionFn,
} from "@/services/enterprise-onboarding.functions";
import { FastCompanyOnboarding } from "@/components/onboarding/fast-company-onboarding";
import { useCompanyAutofill } from "@/hooks/use-company-autofill";
import { OnboardingMapPicker } from "@/components/onboarding/onboarding-map-picker";
import { PlatformBrandMark } from "@/components/brand/platform-brand-mark";
import { StoreAnalyticsInjector } from "@/components/analytics/StoreAnalyticsInjector";
import {
  maskCpfProgressive,
  maskCnpjProgressive,
  formatCep,
  formatPhone,
  validateCpfMod11,
  validateCnpjMod11,
  cleanDocument,
  validateBirthDate,
} from "@/lib/document-validator";
import { resolveSubsystemBySlug, resolveSubsystemFromHost } from "@/lib/vertical-subsystems";

type OnboardingEmpresaSearch = {
  vertical?: string;
  segment?: string;
  niche?: string;
  sku?: string;
};

export const Route = createFileRoute("/onboarding/empresa")({
  validateSearch: (search: Record<string, unknown>): OnboardingEmpresaSearch => ({
    vertical: typeof search?.vertical === "string" ? search.vertical : undefined,
    segment: typeof search?.segment === "string" ? search.segment : undefined,
    niche: typeof search?.niche === "string" ? search.niche : undefined,
    sku: typeof search?.sku === "string" ? search.sku : undefined,
  }),
  head: () => ({
    meta: [
      {
        title: "Credenciamento de Empresa & Workspace — Waesy",
      },
      {
        name: "description",
        content: "Crie o espaço de trabalho corporativo para sua empresa gerenciar catálogos, equipe, vendas e rotas.",
      },
    ],
  }),
  loader: async () => {
    try {
      const session = await getUserSession();
      return { session };
    } catch {
      return { session: null };
    }
  },
  component: EnterpriseOnboardingPage,
});

const NICHE_OPTIONS = [
  {
    id: "turismo",
    label: "Turismo & Viagens",
    description: "Pacotes, passagens, hotelaria, cotação e propostas digitais.",
    icon: Compass,
  },
  {
    id: "gastronomia",
    label: "Gastronomia & Restaurantes",
    description: "Cardápio digital, mesas, comandas, cozinha e entrega local.",
    icon: UtensilsCrossed,
  },
  {
    id: "varejo",
    label: "Comércio & Varejo",
    description: "Catálogo com grades, PDV ágil, controle de estoque e vitrine.",
    icon: ShoppingBag,
  },
  {
    id: "eventos",
    label: "Eventos & Ingressos",
    description: "Lotes de ingressos, check-in QR na portaria e promoters.",
    icon: Ticket,
  },
  {
    id: "servicos",
    label: "Prestação de Serviços",
    description: "Ordens de serviço, contratos digitais, equipe e orçamentos.",
    icon: Wrench,
  },
  {
    id: "beleza_clinica",
    label: "Saúde, Beleza & Estética",
    description: "Agendamentos, prontuário, salas e gestão de profissionais.",
    icon: Calendar,
  },
  {
    id: "juridico",
    label: "Advocacia & Jurídico",
    description: "Gestão de casos, prazos, documentos e honorários.",
    icon: Scale,
  },
  {
    id: "mercado",
    label: "Supermercados & Mercearias",
    description: "PDV de caixa rápido, produtos pesáveis por balança e lotes.",
    icon: Store,
  },
  {
    id: "b2b_distribuidora",
    label: "Atacado & Distribuidora",
    description: "Tabelas de preço por CNPJ, lotes mínimos e rotas de campo.",
    icon: Truck,
  },
  {
    id: "veiculos",
    label: "Oficinas & Veículos",
    description: "Ordens de serviço por placa, pátio, peças e concessionária.",
    icon: Car,
  },
  {
    id: "imoveis",
    label: "Imobiliária & Locação",
    description: "Portfólio de imóveis, vistorias fotográficas e contratos.",
    icon: Home,
  },
];

function mapInitialVerticalToNicheOption(rawVerticalOrSegment?: string | null): string {
  const clean = String(rawVerticalOrSegment || "").trim().toLowerCase();
  if (!clean) return "turismo";
  if (clean === "pro" || clean === "waesy_bundle_pro" || clean === "waesy_studio") return "servicos";
  if (clean === "talk" || clean === "atendimento" || clean === "chat") return "servicos";
  if (clean === "copilot" || clean === "waesy_copilot" || clean === "ia") return "servicos";
  if (clean === "turis" || clean === "tourism" || clean === "turismo") return "turismo";
  if (clean === "wider" || clean === "tableway" || clean === "gastronomy" || clean === "gastronomia") return "gastronomia";
  if (clean === "eventio" || clean === "passhub" || clean === "events" || clean === "eventos") return "eventos";
  if (clean === "juris" || clean === "lexcloud" || clean === "law_firm" || clean === "juridico") return "juridico";
  if (clean === "wowbook" || clean === "beauty_salon" || clean === "healthcare" || clean === "beleza_clinica") return "beleza_clinica";
  if (clean === "mercado" || clean === "supermercado") return "mercado";
  if (clean === "store" || clean === "varejo" || clean === "retail" || clean === "lojas") return "varejo";
  if (clean === "autocenter" || clean === "oficinas" || clean === "automotive" || clean === "veiculos") return "veiculos";
  if (clean === "imobiliaria" || clean === "imoveis" || clean === "real_estate") return "imoveis";
  if (clean === "b2b_distribuidora") return "b2b_distribuidora";
  if (clean === "signflow" || clean === "talentlink" || clean === "omnipage" || clean === "services" || clean === "servicos") return "servicos";
  return "turismo";
}

function EnterpriseOnboardingPage() {
  const { session } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [isPending, startTransition] = useTransition();

  const initialVerticalContext = (() => {
    const hostSub =
      typeof window !== "undefined" ? resolveSubsystemFromHost(window.location.hostname) : null;
    let stored: { vertical?: string; niche?: string; sku?: string } | null = null;
    if (typeof window !== "undefined") {
      try {
        const raw = sessionStorage.getItem("waesy_pending_vertical_onboarding");
        if (raw) stored = JSON.parse(raw);
      } catch {}
    }
    const verticalSlug =
      search?.vertical || stored?.vertical || (hostSub && hostSub.id !== "waesy" ? hostSub.id : undefined);
    const resolvedSub = resolveSubsystemBySlug(verticalSlug);
    const segmentKey =
      search?.vertical ||
      search?.segment ||
      search?.niche ||
      stored?.vertical ||
      stored?.niche ||
      resolvedSub?.id ||
      resolvedSub?.primaryNicheId;
    return {
      nicheOption: mapInitialVerticalToNicheOption(segmentKey),
      vertical: resolvedSub?.id || verticalSlug,
      brandOrigin: resolvedSub?.brandVerticalId || resolvedSub?.id,
      verticalSku: search?.sku || stored?.sku || resolvedSub?.defaultVerticalSku,
    };
  })();

  const [step, setStep] = useState<1 | 2>(() => (session?.id ? 2 : 1));
  const [useStudioMode, setUseStudioMode] = useState(true);
  const [resolvedUserId, setResolvedUserId] = useState<string | undefined>(session?.id || undefined);

  // Passo 1: Titular (pré-preenchido automaticamente quando a sessão já possui dados civis do perfil)
  const [fullName, setFullName] = useState(
    session?.profile?.full_name || (session as any)?.fullName || "",
  );
  const [cpf, setCpf] = useState(() =>
    session?.profile?.cpf ? maskCpfProgressive(String(session.profile.cpf)) : "",
  );
  const [birthDate, setBirthDate] = useState(() =>
    session?.profile?.birth_date ? String(session.profile.birth_date).slice(0, 10) : "",
  );
  const [phone, setPhone] = useState(() =>
    session?.profile?.phone ? formatPhone(String(session.profile.phone)) : "",
  );
  const [email, setEmail] = useState(session?.email || "");
  const [password, setPassword] = useState("");

  // Passo 2: Negócio
  const [tradeName, setTradeName] = useState("");
  const [corporateName, setCorporateName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [niche, setNiche] = useState(initialVerticalContext.nicheOption);
  const [zipCode, setZipCode] = useState("");
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [complement, setComplement] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [latitude, setLatitude] = useState<number | undefined>(undefined);
  const [longitude, setLongitude] = useState<number | undefined>(undefined);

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
      if (data.tradeName || data.corporateName) {
        setTradeName(data.tradeName || data.corporateName || "");
      }
      if (data.corporateName) setCorporateName(data.corporateName);
      if (data.phone) setPhone((prev: string) => prev || data.phone!);
      if (data.email) setEmail((prev: string) => prev || data.email!);
      if (data.cep) setZipCode(data.cep);
      if (data.street) setStreet(data.street);
      if (data.number) setNumber(data.number);
      if (data.complement) setComplement(data.complement);
      if (data.neighborhood) setNeighborhood(data.neighborhood);
      if (data.city) setCity(data.city);
      if (data.state) setState(data.state);
      if (data.latitude && data.longitude) {
        setLatitude(data.latitude);
        setLongitude(data.longitude);
      }
      if (data.enterpriseNiche) {
        setNiche(data.enterpriseNiche);
      }
    },
    onCepSuccess: (data) => {
      setZipCode(data.cep);
      if (data.street) setStreet(data.street);
      if (data.neighborhood) setNeighborhood(data.neighborhood);
      if (data.city) setCity(data.city);
      if (data.state) setState(data.state);
      // Não sobrescreve coordenada exata da rua com centroide de CEP genérico (ex: 89900-000)
      if (data.latitude && data.longitude && (data.street || !street.trim())) {
        setLatitude(data.latitude);
        setLongitude(data.longitude);
      }
    },
  });

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();

    if (!fullName.trim() || fullName.trim().length < 3) {
      toast.error("Informe o nome completo do responsável legal.");
      return;
    }

    const cleanCpf = cleanDocument(cpf);
    if (!cleanCpf || !validateCpfMod11(cleanCpf)) {
      toast.error("CPF inválido. Verifique os dígitos informados.");
      return;
    }

    if (!birthDate.trim()) {
      toast.error("Informe a data de nascimento do titular.");
      return;
    }

    const bCheck = validateBirthDate(birthDate, { minAge: 18 });
    if (!bCheck.isValid) {
      toast.error(bCheck.error || "O responsável deve ser maior de 18 anos.");
      return;
    }

    const cleanPhone = cleanDocument(phone);
    if (!cleanPhone || cleanPhone.length < 10) {
      toast.error("Informe um telefone de contato celular com DDD.");
      return;
    }

    if (!email.trim() || !email.includes("@")) {
      toast.error("Informe um e-mail corporativo válido.");
      return;
    }

    if (!resolvedUserId && (!password || password.length < 6)) {
      toast.error("Defina uma senha de acesso com no mínimo 6 caracteres.");
      return;
    }

    startTransition(async () => {
      try {
        const res = await ensureEnterpriseTitularSessionFn({
          data: {
            fullName,
            cpf,
            birthDate,
            phone,
            email,
            password: password || undefined,
          },
        });
        if (res?.session?.access_token && res?.session?.refresh_token) {
          try {
            const { getBrowserClient } = await import("@/lib/supabase");
            await getBrowserClient().auth.setSession({
              access_token: res.session.access_token,
              refresh_token: res.session.refresh_token,
            });
          } catch {}
          await syncSessionToCookies({
            data: {
              access_token: res.session.access_token,
              refresh_token: res.session.refresh_token,
            },
          }).catch(() => null);
        }
        if (res?.userId) {
          setResolvedUserId(res.userId);
        }
        setStep(2);
      } catch (err: any) {
        toast.error(err?.message || "Não foi possível validar os dados do titular.");
      }
    });
  };

  const handleFinalSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!tradeName.trim() || tradeName.trim().length < 2) {
      toast.error("Informe o nome fantasia da empresa.");
      return;
    }

    const cleanCnpj = cleanDocument(cnpj);
    if (cleanCnpj && cleanCnpj.length > 0) {
      if (!validateCnpjMod11(cleanCnpj)) {
        toast.error("CNPJ inválido. Verifique os dígitos informados.");
        return;
      }
    }

    if (!city.trim()) {
      toast.error("Informe a cidade sede do negócio.");
      return;
    }

    if (!state.trim() || state.trim().length !== 2) {
      toast.error("Informe a sigla do estado com 2 letras (ex: SC, SP, PR).");
      return;
    }

    startTransition(async () => {
      try {
        const res = await registerEnterpriseOnboardingFn({
          data: {
            fullName,
            cpf,
            birthDate,
            phone,
            email,
            password: password || undefined,
            tradeName,
            corporateName: corporateName || undefined,
            cnpj: cnpj || undefined,
            niche,
            vertical: initialVerticalContext.vertical || undefined,
            brandOrigin: initialVerticalContext.brandOrigin || undefined,
            verticalSku: initialVerticalContext.verticalSku || undefined,
            city,
            state: state.toUpperCase(),
            zipCode: zipCode || undefined,
            street: street || undefined,
            number: number || undefined,
            complement: complement || undefined,
            neighborhood: neighborhood || undefined,
            latitude,
            longitude,
            attribution: collectClientAttribution() as unknown as Record<string, unknown>,
          },
        });

        if (res.success) {
          toast.success("Empresa credenciada com sucesso! Bem-vindo ao Workspace.");
          if (res.session?.access_token && res.session?.refresh_token) {
            try {
              const { getBrowserClient } = await import("@/lib/supabase");
              await getBrowserClient().auth.setSession({
                access_token: res.session.access_token,
                refresh_token: res.session.refresh_token,
              });
            } catch {}
            await syncSessionToCookies({
              data: {
                access_token: res.session.access_token,
                refresh_token: res.session.refresh_token,
              },
            }).catch(() => null);
          }
          if (res.store_id) {
            setClientContextCookies({ context: "store", storeId: res.store_id });
            await setTenantContext({ data: { store_id: res.store_id } }).catch(() => null);
          }
          if (typeof window !== "undefined") {
            try {
              sessionStorage.removeItem("waesy_pending_vertical_onboarding");
            } catch {}
          }
          navigate({ to: "/workspace/onboarding", replace: true });
          if (typeof window !== "undefined" && res.store_id) {
            window.location.assign(`/workspace/onboarding?storeId=${encodeURIComponent(res.store_id)}`);
          }
        }
      } catch (err: any) {
        toast.error(err?.message || "Falha ao registrar empresa.");
      }
    });
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
      <StoreAnalyticsInjector storeId={null} pageContext="storefront" />
      {/* ── Top Header ── */}
      <header className="border-b border-border/80 bg-card/60 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg">
            <PlatformBrandMark size="md" />
          </Link>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {step === 2 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(1)}
                className="h-11 min-h-11 px-3 rounded-lg border-border/70 text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <User className="size-4" />
                <span className="hidden sm:inline">Titular Legal</span>
              </Button>
            )}
            <Link
              to="/auth/portal-selector"
              className="h-11 min-h-11 px-3 rounded-xl border border-border/70 hover:bg-muted/50 text-foreground font-semibold flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span>Já possuo empresa</span>
            </Link>
          </div>
        </div>
      </header>

      {/* ── Estúdio Completo de Criação com IA, DNA da Marca e Prévia ao Vivo ── */}
      {step === 2 && useStudioMode ? (
        <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-6 flex-1">
          <FastCompanyOnboarding
            userId={resolvedUserId}
            requireTitularAuth={!resolvedUserId}
            initialTitular={{
              fullName,
              cpf,
              birthDate,
              phone,
              email,
            }}
            initialVertical={initialVerticalContext.vertical}
            initialSegment={initialVerticalContext.nicheOption}
            initialSku={initialVerticalContext.verticalSku}
            initialPhone={phone}
            initialEmail={email}
            onSuccess={(createdStoreId) => {
              if (typeof window !== "undefined") {
                try {
                  sessionStorage.removeItem("waesy_pending_vertical_onboarding");
                } catch {}
                window.location.assign(`/workspace/onboarding?storeId=${encodeURIComponent(createdStoreId)}`);
              } else {
                navigate({ to: "/workspace/onboarding", replace: true });
              }
            }}
          />
        </main>
      ) : (
      <main className="max-w-2xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 space-y-8 flex-1">
        {/* Indicador de Passos */}
        <div className="flex items-center justify-between border-b border-border/50 pb-5">
          <div className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">
              Passo {step} de 2
            </span>
            <h1 className="text-2xl font-semibold text-foreground tracking-tight">
              {step === 1 ? "Titular da Empresa" : "Dados do Negócio"}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {step === 1 && Boolean(resolvedUserId) && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setUseStudioMode(true);
                  setStep(2);
                }}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>Ir para Estúdio da Empresa</span>
                <ArrowRight className="size-4" />
              </Button>
            )}
            <div
              className={`size-2.5 rounded-full ${
                step === 1 ? "bg-primary" : "bg-emerald-500"
              }`}
            />
            <div
              className={`size-2.5 rounded-full ${
                step === 2 ? "bg-primary" : "bg-muted"
              }`}
            />
          </div>
        </div>

        {/* ── ETAPA 1: TITULAR LEGAL ── */}
        {step === 1 && (
          <form onSubmit={handleNextStep} className="space-y-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="fullName" className="text-sm font-medium text-foreground">
                  Nome Completo *
                </Label>
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex: Carlos Eduardo de Oliveira"
                  required
                  className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="cpf" className="text-sm font-medium text-foreground">
                    CPF do Titular *
                  </Label>
                  <Input
                    id="cpf"
                    value={cpf}
                    onChange={(e) => setCpf(maskCpfProgressive(e.target.value))}
                    placeholder="000.000.000-00"
                    maxLength={14}
                    required
                    className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80 font-mono"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="birthDate" className="text-sm font-medium text-foreground">
                    Data de Nascimento *
                  </Label>
                  <Input
                    id="birthDate"
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    required
                    className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="phone" className="text-sm font-medium text-foreground">
                    WhatsApp *
                  </Label>
                  <Input
                    id="phone"
                    value={phone}
                    onChange={(e) => setPhone(formatPhone(e.target.value))}
                    placeholder="(00) 00000-0000"
                    maxLength={15}
                    required
                    className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80 font-mono"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email" className="text-sm font-medium text-foreground">
                    E-mail *
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contato@minhaempresa.com.br"
                    required
                    className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80"
                  />
                </div>
              </div>

              {!session?.id && (
                <div className="space-y-2">
                  <Label htmlFor="password" className="text-sm font-medium text-foreground">
                    Senha de Acesso (mínimo 6 dígitos) *
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80 font-mono"
                  />
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-border/40">
              <Button
                type="submit"
                disabled={isPending}
                className="w-full h-11 min-h-11 rounded-lg text-sm font-semibold bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary gap-2 cursor-pointer"
              >
                <span>{isPending ? "Validando..." : "Continuar para Estúdio da Empresa"}</span>
                <ArrowRight className="size-4" />
              </Button>
            </div>
          </form>
        )}

        {/* ── ETAPA 2 (Modo Compacto Fallback) ── */}
        {step === 2 && !useStudioMode && (
          <form onSubmit={handleFinalSubmit} className="space-y-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="cnpj" className="text-sm font-medium text-foreground">
                  CNPJ (opcional — preenche os dados automaticamente)
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="cnpj"
                    value={cnpj}
                    onChange={(e) => {
                      const formatted = maskCnpjProgressive(e.target.value);
                      setCnpj(formatted);
                      maybeAutoLookupCnpj(formatted);
                    }}
                    placeholder="00.000.000/0001-00"
                    maxLength={18}
                    className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80 font-mono"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void triggerCnpjLookup(cnpj)}
                    disabled={isSearchingCnpj || cleanDocument(cnpj).length !== 14}
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold shrink-0 gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {isSearchingCnpj ? (
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <Search className="size-4" />
                    )}
                    <span>Buscar CNPJ</span>
                  </Button>
                </div>
                {cnpjError && (
                  <p role="alert" className="text-xs text-destructive">
                    {cnpjError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="tradeName" className="text-sm font-medium text-foreground">
                    Nome Fantasia *
                  </Label>
                  <Input
                    id="tradeName"
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    placeholder="Ex: Destinos & Cia Turismo"
                    required
                    className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="corporateName" className="text-sm font-medium text-foreground">
                    Razão Social (opcional)
                  </Label>
                  <Input
                    id="corporateName"
                    value={corporateName}
                    onChange={(e) => setCorporateName(e.target.value)}
                    placeholder="Ex: Destinos & Cia Viagens e Turismo Ltda"
                    className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80"
                  />
                </div>
              </div>

              {/* Seletor Limpo de Vertical Principal (Pills + Select Canônico) */}
              <div className="space-y-3 pt-2 border-t border-border/40">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <Label className="text-sm font-medium text-foreground">
                    Segmento Principal *
                  </Label>
                  {detectedCnae && (
                    <span className="text-xs font-medium text-primary">
                      CNAE {detectedCnae.code}
                    </span>
                  )}
                </div>

                <Select value={niche} onValueChange={setNiche}>
                  <SelectTrigger className="h-11 min-h-11 rounded-xl text-sm font-medium bg-background border-border/80 focus-visible:ring-2 focus-visible:ring-ring">
                    <SelectValue placeholder="Escolha o segmento da sua empresa" />
                  </SelectTrigger>
                  <SelectContent className="max-h-80 rounded-xl">
                    {NICHE_OPTIONS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <SelectItem key={item.id} value={item.id} className="min-h-11 py-2 cursor-pointer">
                          <span className="flex items-center gap-3 text-sm font-medium text-foreground">
                            <Icon className="size-4 text-primary shrink-0" />
                            <span>{item.label}</span>
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              {/* Endereço Estruturado com CEP Automático */}
              <div className="space-y-4 pt-2 border-t border-border/40">
                <div className="space-y-2">
                  <Label htmlFor="zipCode" className="text-sm font-medium text-foreground">
                    CEP (opcional)
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="zipCode"
                      value={zipCode}
                      onChange={(e) => {
                        const formatted = formatCep(e.target.value);
                        setZipCode(formatted);
                        maybeAutoLookupCep(formatted);
                      }}
                      placeholder="00000-000"
                      maxLength={9}
                      className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80 font-mono"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void triggerCepLookup(zipCode)}
                      disabled={isSearchingCep || zipCode.replace(/\D/g, "").length !== 8}
                      className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold shrink-0 gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {isSearchingCep ? (
                        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <MapPin className="size-4" />
                      )}
                      <span>Buscar CEP</span>
                    </Button>
                  </div>
                  {cepError && (
                    <p role="alert" className="text-xs text-destructive">
                      {cepError}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2 space-y-2">
                    <Label htmlFor="street" className="text-sm font-medium text-foreground">
                      Logradouro
                    </Label>
                    <Input
                      id="street"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      placeholder="Rua, Avenida..."
                      className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="number" className="text-sm font-medium text-foreground">
                      Número
                    </Label>
                    <Input
                      id="number"
                      value={number}
                      onChange={(e) => setNumber(e.target.value)}
                      placeholder="S/N"
                      className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="neighborhood" className="text-sm font-medium text-foreground">
                      Bairro
                    </Label>
                    <Input
                      id="neighborhood"
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      placeholder="Centro"
                      className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="complement" className="text-sm font-medium text-foreground">
                      Complemento
                    </Label>
                    <Input
                      id="complement"
                      value={complement}
                      onChange={(e) => setComplement(e.target.value)}
                      placeholder="Sala, Bloco..."
                      className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2 space-y-2">
                    <Label htmlFor="city" className="text-sm font-medium text-foreground">
                      Cidade Sede *
                    </Label>
                    <Input
                      id="city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Ex: São Miguel do Oeste"
                      required
                      className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="state" className="text-sm font-medium text-foreground">
                      UF *
                    </Label>
                    <Input
                      id="state"
                      value={state}
                      onChange={(e) => setState(e.target.value.toUpperCase())}
                      placeholder="SC"
                      maxLength={2}
                      required
                      className="h-11 min-h-11 text-base md:text-sm rounded-xl bg-background border-border/80 font-mono uppercase"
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
                  cep={zipCode}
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
                    if (addr.cep) setZipCode(addr.cep);
                  }}
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-3 border-t border-border/40">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(1)}
                disabled={isPending}
                className="h-11 min-h-11 px-4 rounded-lg text-sm font-medium border-border/80 bg-background hover:bg-muted/50 gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ArrowLeft className="size-4" />
                <span>Voltar</span>
              </Button>

              <Button
                type="submit"
                disabled={isPending}
                className="flex-1 h-11 min-h-11 rounded-lg text-sm font-semibold bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary gap-2 cursor-pointer"
              >
                <span>{isPending ? "Criando..." : "Criar Empresa"}</span>
                <ArrowRight className="size-4" />
              </Button>
            </div>
          </form>
        )}
      </main>
      )}

      {/* ── Footer ── */}
      <footer className="border-t border-border/60 py-4 text-center text-xs text-muted-foreground">
        <p>Waesy Platform &copy; {new Date().getFullYear()} — Registro Corporativo Seguro.</p>
      </footer>
    </div>
  );
}
