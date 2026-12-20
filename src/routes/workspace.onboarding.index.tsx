import { useState, useEffect } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  CheckCircle2,
  Clock,
  Store,
  Camera,
  Layers,
  ShoppingBag,
  CreditCard,
  ChevronRight,
  ShieldCheck,
  ArrowRight,
  Sliders,
  AlertCircle,
  MapPin,
  Truck,
  Package,
  FileText,
  Calendar,
  Compass,
  Wrench,
  Building2,
  Ticket,
  Smartphone,
  EyeOff,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ErrorState } from "@/components/state/states";
import {
  getOnboardingStatus,
  setOnboardingDismissed,
} from "@/services/onboarding.functions";
import { MagicOnboardingCard } from "@/components/onboarding/magic-onboarding-card";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";

export const Route = createFileRoute("/workspace/onboarding/")({
  head: () => ({
    meta: [
      {
        title: "Ativação da Empresa | Workspace Waesy",
      },
    ],
  }),
  loader: async () => {
    try {
      const data = await getOnboardingStatus();
      const allErrored =
        Array.isArray(data?.steps) &&
        data.steps.length > 0 &&
        data.steps.every((s) => s.status === "technical_error");

      if (allErrored) {
        return {
          onboarding: null,
          loadError: "Não foi possível consultar o progresso da empresa no banco de dados.",
        };
      }

      return { onboarding: data, loadError: null as string | null };
    } catch (err: any) {
      console.error("[loader:workspace.onboarding.index] Error:", err);
      return {
        onboarding: null,
        loadError: err?.message || "Não foi possível carregar o checklist de ativação.",
      };
    }
  },
  component: WorkspaceOnboardingPage,
});

interface NicheCopy {
  badgeLabel: string;
  title: string;
  subtitle: string;
  multimodalTitle: string;
  multimodalDescription: string;
  stepsSectionTitle: string;
}

const NICHE_COPIES: Record<string, NicheCopy> = {
  tourism: {
    badgeLabel: "Turismo",
    title: "Ativação da Agência",
    subtitle: "",
    multimodalTitle: "Importar Tarifários e Vouchers",
    multimodalDescription: "Digitalize orçamentos em PDF ou crie pacotes com roteiro.",
    stepsSectionTitle: "Etapas da Operação",
  },
  restaurant: {
    badgeLabel: "Gastronomia",
    title: "Ativação do Restaurante",
    subtitle: "",
    multimodalTitle: "Digitalizar Cardápio",
    multimodalDescription: "Envie foto do cardápio para importar pratos e adicionais.",
    stepsSectionTitle: "Etapas da Operação",
  },
};

function getNicheCopy(category?: string): NicheCopy {
  const spec = getUnifiedNicheSpec(category);
  if (spec.id === "tourism") return NICHE_COPIES.tourism;
  if (spec.id === "gastronomy") return NICHE_COPIES.restaurant;

  return spec.onboardingBlueprint;
}

export function parseOnboardingTargetRoute(rawRoute?: string | null): {
  to: string;
  search?: Record<string, string>;
} {
  const raw = String(rawRoute || "/workspace").trim();
  const [pathname, queryString] = raw.split("?");
  if (!queryString) return { to: pathname || "/workspace" };
  const entries = Array.from(new URLSearchParams(queryString).entries());
  if (entries.length === 0) return { to: pathname || "/workspace" };
  return {
    to: pathname || "/workspace",
    search: Object.fromEntries(entries),
  };
}

export default function WorkspaceOnboardingPage() {
  const router = useRouter();
  const { onboarding = null, loadError = null } = ((Route.useLoaderData?.() as any) || {});
  const [isDismissed, setIsDismissed] = useState<boolean>(
    Boolean(onboarding?.onboardingDismissed),
  );
  const [isSavingDismiss, setIsSavingDismiss] = useState(false);

  useEffect(() => {
    setIsDismissed(Boolean(onboarding?.onboardingDismissed));
  }, [onboarding?.onboardingDismissed]);

  useEffect(() => {
    if (!onboarding || typeof window === "undefined") return;
    const progressPct = Number(onboarding.progressPercentage ?? 0);
    window.dispatchEvent(
      new CustomEvent("waesy:store-onboarding-updated", {
        detail: {
          storeId: onboarding.storeId,
          onboardingCompleted: Boolean(onboarding.onboardingCompleted || progressPct >= 100),
          onboardingProgress: progressPct,
        },
      }),
    );
  }, [onboarding?.storeId, onboarding?.onboardingCompleted, onboarding?.progressPercentage]);

  const handleToggleDismissActivation = async () => {
    const nextDismissed = !isDismissed;
    setIsSavingDismiss(true);
    try {
      await setOnboardingDismissed({ data: { dismissed: nextDismissed } });
      setIsDismissed(nextDismissed);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("waesy:store-onboarding-updated", {
            detail: {
              storeId: onboarding?.storeId,
              onboardingDismissed: nextDismissed,
              onboardingProgress: Number(onboarding?.progressPercentage ?? 0),
            },
          }),
        );
      }
      toast.success(
        nextDismissed
          ? "Ativação ocultada da barra principal. Reabra em Configurações quando precisar."
          : "Ativação reexibida na barra principal.",
      );
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível atualizar a visibilidade da ativação.");
    } finally {
      setIsSavingDismiss(false);
    }
  };

  if (loadError || !onboarding) {
    return (
      <div className="w-full px-0 sm:px-0 py-8">
        <ErrorState
          title="Erro ao carregar checklist de ativação"
          description={loadError || "Verifique sua conexão e tente atualizar novamente."}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  const niche = getNicheCopy(onboarding?.storeCategory);

  const categoryIcons: Record<string, any> = {
    fundamentos: Store,
    operacao: Sliders,
    catalogo: ShoppingBag,
    conversao: CreditCard,
    vendas: CreditCard,
    divulgacao: Layers,
  };

  const stepIconByKey: Record<string, any> = {
    Store,
    Camera,
    MapPin,
    CreditCard,
    Clock,
    Truck,
    Layers,
    ShoppingBag,
    Package,
    FileText,
    Calendar,
    Compass,
    Wrench,
    Building2,
    Ticket,
    Smartphone,
  };

  return (
    <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      <header className="border-b border-border/60 pb-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
              {niche.title}
            </h1>
            <p className="text-xs text-muted-foreground tabular-nums">
              {onboarding.completedSteps} de {onboarding.totalSteps} etapas concluídas
            </p>
          </div>

          <div className="flex flex-col items-start sm:items-end w-full sm:w-auto gap-2 shrink-0">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-semibold text-foreground tabular-nums">
                {onboarding.progressPercentage}%
              </span>
              <span className="text-xs text-muted-foreground">concluído</span>
            </div>
            <div className="w-full sm:w-44">
              <Progress value={onboarding.progressPercentage} className="h-2 rounded-full" />
            </div>
            {Number(onboarding.progressPercentage ?? 0) < 100 && (
              <Button
                type="button"
                variant="outline"
                disabled={isSavingDismiss}
                onClick={handleToggleDismissActivation}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 w-full sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isDismissed ? (
                  <>
                    <Eye className="size-4" />
                    <span>Reexibir na barra</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="size-4" />
                    <span>Ocultar da barra</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-card border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Camera className="size-4 text-primary shrink-0" />
              <div className="min-w-0">
                <h2 className="font-semibold text-sm text-foreground">
                  {niche.multimodalTitle}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {niche.multimodalDescription}
                </p>
              </div>
            </div>
            <Button asChild className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0 w-full sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace/onboarding/revisao">
                <span>Revisar</span>
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>

          <div className="p-4 rounded-xl bg-card border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <ShieldCheck className="size-4 text-muted-foreground shrink-0" />
              <div className="min-w-0">
                <h2 className="font-semibold text-sm text-foreground">
                  Viabilidade Local
                </h2>
                <p className="text-xs text-muted-foreground">
                  Indicadores regionais e concorrentes próximos.
                </p>
              </div>
            </div>
            <Button asChild variant="outline" className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0 w-full sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to={"/workspace/viabilidade" as any}>
                <span>Abrir</span>
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* ── 2. IMPORTAÇÃO DE DADOS VIA SITE OU PERFIL PÚBLICO ── */}
      <MagicOnboardingCard
        storeId={onboarding.storeId}
        onSuccess={() => {
          void router.invalidate();
        }}
      />

      {/* ── 3. LISTA DE ETAPAS DE CONFIGURAÇÃO MANUAL AGRUPADA POR FASE ── */}
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h2 className="text-base font-semibold text-foreground">{niche.stepsSectionTitle}</h2>
          <span className="text-xs text-muted-foreground">Ordem recomendada por fase</span>
        </div>

        {(onboarding.steps || []).length === 0 ? (
          <div className="p-6 rounded-2xl border border-dashed border-border/60 text-center text-xs text-muted-foreground">
            Nenhuma etapa pendente encontrada para este perfil.
          </div>
        ) : (
          (() => {
            const PHASE_ORDER: Array<{ key: string; title: string }> = [
              { key: "fundamentos", title: "Fundamentos da Empresa" },
              { key: "operacao", title: "Operação & Regras" },
              { key: "catalogo", title: "Catálogo & Ofertas" },
              { key: "vendas", title: "Regras Comerciais B2B" },
              { key: "conversao", title: "Primeiras Vendas" },
              { key: "divulgacao", title: "Divulgação & App" },
            ];
            const stepsList = (onboarding.steps || []) as any[];
            const grouped = PHASE_ORDER.map((phase) => ({
              ...phase,
              items: stepsList.filter((s) => s.category === phase.key),
            })).filter((g) => g.items.length > 0);
            const otherItems = stepsList.filter(
              (s) => !PHASE_ORDER.some((p) => p.key === s.category),
            );
            if (otherItems.length > 0) {
              grouped.push({ key: "outros", title: "Etapas Adicionais", items: otherItems });
            }

            return (
              <div className="space-y-6">
                {grouped.map((group) => {
                  const groupDone = group.items.filter((s) => s.status === "completed").length;
                  return (
                    <section key={group.key} className="space-y-3">
                      <div className="flex items-center justify-between border-b border-border/40 pb-2">
                        <h3 className="text-sm font-semibold text-foreground">{group.title}</h3>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {groupDone} de {group.items.length}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {group.items.map((step: any) => {
                          const Icon =
                            (step.iconKey && stepIconByKey[step.iconKey]) ||
                            categoryIcons[step.category] ||
                            Sliders;
                          const isDone = step.status === "completed";
                          const isPartial = step.status === "partially_configured";
                          const isLocked = step.status === "locked";
                          const isError = step.status === "technical_error";
                          const parsedTarget = parseOnboardingTargetRoute(step.targetRoute);

                          return (
                            <div
                              key={step.id}
                              className={`p-5 rounded-2xl border transition-colors flex flex-col justify-between gap-4 ${
                                isError
                                  ? "bg-card border-destructive/40"
                                  : isDone
                                    ? "bg-card border-border/50"
                                    : isPartial
                                      ? "bg-card border-warning/40"
                                      : "bg-card border-border/80 hover:border-primary/40"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div
                                    className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${
                                      isError
                                        ? "bg-destructive/10 text-destructive"
                                        : isDone
                                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                          : isPartial
                                            ? "bg-warning/10 text-warning"
                                            : "bg-muted text-foreground"
                                    }`}
                                  >
                                    {isError ? (
                                      <AlertCircle className="size-5" />
                                    ) : isDone ? (
                                      <CheckCircle2 className="size-5" />
                                    ) : isPartial ? (
                                      <Clock className="size-5" />
                                    ) : (
                                      <Icon className="size-5" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <h4 className="font-semibold text-sm text-foreground">{step.label}</h4>
                                    <p className="text-xs text-muted-foreground leading-relaxed mt-1">
                                      {step.description}
                                    </p>
                                  </div>
                                </div>
                                <Badge
                                  variant={isError ? "destructive" : isDone ? "secondary" : "outline"}
                                  className={`text-xs shrink-0 rounded-xl ${
                                    isDone
                                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-transparent font-medium"
                                      : isPartial
                                        ? "bg-warning/10 text-warning border-warning/30 font-medium"
                                        : ""
                                  }`}
                                >
                                  {isError
                                    ? "Erro"
                                    : isDone
                                      ? "Concluído"
                                      : isPartial
                                        ? "Parcial"
                                        : isLocked
                                          ? "Bloqueado"
                                          : "Pendente"}
                                </Badge>
                              </div>

                              <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/40">
                                <span className="text-xs text-muted-foreground truncate">
                                  {isError
                                    ? step.details || "Falha ao verificar no banco"
                                    : step.details || (isDone ? "Configurado" : "Requer preenchimento")}
                                </span>
                                <Button
                                  asChild
                                  variant={isDone ? "ghost" : "outline"}
                                  size="sm"
                                  className="h-11 min-h-11 px-4 text-xs font-semibold gap-1 rounded-lg shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <Link to={parsedTarget.to as any} search={parsedTarget.search as any}>
                                    <span>{isDone ? "Revisar" : isPartial ? "Completar" : "Configurar"}</span>
                                    <ChevronRight className="size-4" />
                                  </Link>
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            );
          })()
        )}
      </div>
    </div>
  );
}
