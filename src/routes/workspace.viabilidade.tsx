import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ChevronDown,
  Compass,
  Download,
  FileText,
  MoreHorizontal,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatMoney as formatBrlFromCents } from "@/lib/money";
import { getStoreSettings } from "@/services/store.functions";
import { getUserSession } from "@/services/auth.functions";
import {
  checkSessionVerticalAccess,
  type VerticalAccessCheckResult,
} from "@/lib/architecture/vertical-entitlement";
import {
  askViabilityAdvisor,
  deleteViabilityStudy,
  exportViabilityStudyDossier,
  getStoreViabilityAvgTicketCents,
  inspectCompetitorWebPresence,
  listViabilityStudies,
  promoteViabilityCompetitorToRadar,
  reverseGeocodeCoordinates,
  runCortexViabilityAndGeomarketingStudy,
  saveViabilityCanvasAndSwot,
  type ComperatorCompetitorRow,
  type CompetitorWebAuditDTO,
  type ViabilityBusinessModelCanvas,
  type ViabilityStudyDTO,
  type ViabilitySwotMatrix,
} from "@/services/geomarketing-cortex.functions";
import { GeomarketingInteractiveMap } from "@/components/simlab/GeomarketingInteractiveMap";
import {
  ViabilityFloatingCard,
  type ViabilityCardStage,
  type ViabilityResultStep,
} from "@/components/simlab/ViabilityFloatingCard";
import {
  ViabilityDossierSheet,
  type DossierTab,
} from "@/components/simlab/ViabilityDossierSheet";
import {
  resolveKnownCityCoordinates,
  type GeoPointOfInterest,
} from "@/lib/geo-analytics";
import { buildViabilityPrintableHtml } from "@/lib/viability/printable-dossier";
import {
  NICHE_VIABILITY_DEFAULTS,
  cleanTargetAddress,
  parseViabilityPrompt,
  resolveStoreNicheSlug,
  type DetectedPromptTag,
  type ViabilityPromptState,
} from "@/lib/viability/smart-prompt-parser";

export const Route = createFileRoute("/workspace/viabilidade")({
  head: () => ({
    meta: [
      {
        title: "Estudo de Viabilidade | Waesy",
      },
    ],
  }),
  loader: async () => {
    try {
      const session = await getUserSession().catch(() => null);
      const effectiveUserId = session?.id || session?.user?.id || null;
      const activeStoreId = session?.store_id || session?.memberships?.[0]?.store_id || null;
      const verticalAccess = checkSessionVerticalAccess(session, {
        pathname: "/workspace/viabilidade",
      });
      if (effectiveUserId && activeStoreId && !verticalAccess.allowed) {
        return {
          store: null,
          initialStudies: [],
          storeAvgTicketCents: null,
          verticalAccessDenied: verticalAccess,
        };
      }
      const [store, studies, ticketInfo] = await Promise.all([
        getStoreSettings().catch(() => null),
        listViabilityStudies({ data: { storeId: activeStoreId, limit: 12 } }).catch(() => []),
        getStoreViabilityAvgTicketCents({ data: { storeId: activeStoreId } }).catch(() => ({
          avgTicketCents: null,
          offeringsCount: 0,
          suggestedOperatingModel: "hibrido" as const,
        })),
      ]);
      return {
        store,
        initialStudies: studies || [],
        storeAvgTicketCents: ticketInfo?.avgTicketCents ?? null,
        suggestedOperatingModel: ticketInfo?.suggestedOperatingModel || "hibrido",
        verticalAccessDenied: null,
      };
    } catch (err) {
      console.error("[loader:workspace.viabilidade] Erro:", err);
      return {
        store: null,
        initialStudies: [],
        storeAvgTicketCents: null,
        suggestedOperatingModel: "hibrido" as const,
        verticalAccessDenied: null,
      };
    }
  },
  component: WorkspaceViabilityPage,
});

export function WorkspaceViabilityPage() {
  const loaderData = (Route.useLoaderData?.() as {
    store: any;
    initialStudies: ViabilityStudyDTO[];
    storeAvgTicketCents?: number | null;
    suggestedOperatingModel?: ViabilityPromptState["operatingModel"];
    verticalAccessDenied?: VerticalAccessCheckResult | null;
  }) || {
    store: null,
    initialStudies: [],
    storeAvgTicketCents: null,
    suggestedOperatingModel: "hibrido",
    verticalAccessDenied: null,
  };

  if (loaderData.verticalAccessDenied) {
    return (
      <div className="min-h-96 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 sm:p-8 text-center space-y-4">
          <h2 className="text-lg font-bold text-foreground">
            Plano não ativo em {loaderData.verticalAccessDenied.targetLabel}
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {loaderData.verticalAccessDenied.reason}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
            <Button asChild className="w-full sm:w-auto h-11 min-h-11 px-5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace/configuracoes/planos">Ativar Waesy Pro</Link>
            </Button>
            <Button asChild variant="outline" className="w-full sm:w-auto h-11 min-h-11 px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace">Ir para meu Painel</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <WorkspaceViabilityAuthorizedView loaderData={loaderData} />;
}

function WorkspaceViabilityAuthorizedView({
  loaderData,
}: {
  loaderData: {
    store: any;
    initialStudies: ViabilityStudyDTO[];
    storeAvgTicketCents?: number | null;
    suggestedOperatingModel?: ViabilityPromptState["operatingModel"];
  };
}) {
  const store = loaderData.store;
  const storeAvgTicketBrl =
    typeof loaderData.storeAvgTicketCents === "number" && loaderData.storeAvgTicketCents > 0
      ? Math.round(loaderData.storeAvgTicketCents / 100).toString()
      : null;
  const [studies, setStudies] = useState<ViabilityStudyDTO[]>(loaderData.initialStudies || []);
  const [activeStudy, setActiveStudy] = useState<ViabilityStudyDTO | null>(
    loaderData.initialStudies?.[0] || null,
  );

  const initialNicheSlug = activeStudy?.niche_slug || resolveStoreNicheSlug(store);
  const initialNicheDefaults =
    NICHE_VIABILITY_DEFAULTS[initialNicheSlug] || NICHE_VIABILITY_DEFAULTS.gastronomia;
  const initialCity = activeStudy?.city || store?.city || "Chapecó";
  const initialState = activeStudy?.state || store?.state || "SC";

  const [formState, setFormState] = useState<ViabilityPromptState>(() => ({
    businessName: activeStudy?.business_name || store?.name || "Novo Negócio Local",
    nicheSlug: initialNicheSlug,
    ideaDescription:
      activeStudy?.idea_description || store?.description || initialNicheDefaults.defaultIdea,
    targetAddress: cleanTargetAddress(
      activeStudy?.target_address || store?.address,
      initialCity,
      initialState,
    ),
    city: initialCity,
    state: initialState,
    radiusKm: activeStudy?.radius_km || 2.0,
    baseTicketBrlInput: activeStudy
      ? (activeStudy.base_ticket_cents / 100).toFixed(0)
      : storeAvgTicketBrl || initialNicheDefaults.baseTicketBrl,
    estimatedRentBrlInput: activeStudy
      ? (activeStudy.estimated_rent_cents / 100).toFixed(0)
      : initialNicheDefaults.estimatedRentBrl,
    operatingModel:
      activeStudy?.operating_model || loaderData.suggestedOperatingModel || "hibrido",
    serviceFacilities: activeStudy?.service_facilities || [],
    payrollBrlInput: "",
    cmvPctInput: "",
    capexBrlInput: "",
  }));

  const [promptText, setPromptText] = useState<string>("");
  const [detectedTags, setDetectedTags] = useState<DetectedPromptTag[]>([]);
  const [pendingPin, setPendingPin] = useState<{ lat: number; lon: number } | null>(null);
  const [pendingPinLabel, setPendingPinLabel] = useState<string | null>(null);
  const [isResolvingPin, setIsResolvingPin] = useState(false);
  const [focusedPoiId, setFocusedPoiId] = useState<string | null>(null);

  const [cardStage, setCardStage] = useState<ViabilityCardStage>(
    activeStudy ? "result" : "input",
  );
  const [resultStep, setResultStep] = useState<ViabilityResultStep>("overview");
  const [analyzingStepIndex, setAnalyzingStepIndex] = useState<number>(0);
  const analyzingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeRequestIdRef = useRef<number>(0);
  const pinLookupIdRef = useRef<number>(0);

  const [dossierOpen, setDossierOpen] = useState(false);
  const [dossierTab, setDossierTab] = useState<DossierTab>("overview");
  const [isSavingCanvas, setIsSavingCanvas] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [webAudits, setWebAudits] = useState<Record<string, CompetitorWebAuditDTO>>({});
  const [inspectingPoiId, setInspectingPoiId] = useState<string | null>(null);
  const [promotingCompetitorId, setPromotingCompetitorId] = useState<string | null>(null);
  const [promotedCompetitorIds, setPromotedCompetitorIds] = useState<Record<string, boolean>>({});

  const [editableSwot, setEditableSwot] = useState<ViabilitySwotMatrix | null>(
    activeStudy?.swot_analysis || null,
  );
  const [editableBmc, setEditableBmc] = useState<ViabilityBusinessModelCanvas | null>(
    activeStudy?.bmc_canvas || null,
  );
  const [editableSummary, setEditableSummary] = useState<string>(
    activeStudy?.executive_summary || "",
  );

  const hasUnsavedCanvasChanges = useMemo(() => {
    if (!activeStudy) return false;
    return (
      editableSummary !== (activeStudy.executive_summary || "") ||
      JSON.stringify(editableSwot) !== JSON.stringify(activeStudy.swot_analysis) ||
      JSON.stringify(editableBmc) !== JSON.stringify(activeStudy.bmc_canvas)
    );
  }, [activeStudy, editableSummary, editableSwot, editableBmc]);

  useEffect(() => {
    if (activeStudy) {
      setEditableSwot(activeStudy.swot_analysis);
      setEditableBmc(activeStudy.bmc_canvas);
      setEditableSummary(activeStudy.executive_summary || "");
    }
  }, [activeStudy]);

  useEffect(() => {
    return () => {
      if (analyzingTimerRef.current) {
        clearInterval(analyzingTimerRef.current);
      }
    };
  }, []);

  const mapCenter = useMemo(() => {
    if (pendingPin) {
      return { lat: pendingPin.lat, lon: pendingPin.lon };
    }
    if (activeStudy) {
      return { lat: activeStudy.latitude, lon: activeStudy.longitude };
    }
    const known = resolveKnownCityCoordinates(formState.city);
    return { lat: known.latitude, lon: known.longitude };
  }, [pendingPin, activeStudy, formState.city]);

  const activePoiAudit = useMemo(() => {
    if (!focusedPoiId) return null;
    return webAudits[focusedPoiId] || null;
  }, [focusedPoiId, webAudits]);

  function handlePromptTextChange(nextText: string) {
    setPromptText(nextText);
    const parsed = parseViabilityPrompt(nextText, formState);
    setDetectedTags(parsed.detectedTags);
    if (Object.keys(parsed.patch).length > 0) {
      setFormState((prev) => ({ ...prev, ...parsed.patch }));
    }
  }

  function handleFormFieldChange<K extends keyof ViabilityPromptState>(
    field: K,
    value: ViabilityPromptState[K],
  ) {
    setFormState((prev) => {
      if (field === "nicheSlug" && typeof value === "string") {
        const prevDefault = NICHE_VIABILITY_DEFAULTS[prev.nicheSlug];
        const nextDefault = NICHE_VIABILITY_DEFAULTS[value];
        const shouldReplaceTicket =
          nextDefault && prev.baseTicketBrlInput === prevDefault?.baseTicketBrl;
        const shouldReplaceRent =
          nextDefault && prev.estimatedRentBrlInput === prevDefault?.estimatedRentBrl;
        return {
          ...prev,
          nicheSlug: value,
          baseTicketBrlInput: shouldReplaceTicket
            ? nextDefault.baseTicketBrl
            : prev.baseTicketBrlInput,
          estimatedRentBrlInput: shouldReplaceRent
            ? nextDefault.estimatedRentBrl
            : prev.estimatedRentBrlInput,
        };
      }
      return { ...prev, [field]: value };
    });
  }

  function syncFormFromStudy(st: ViabilityStudyDTO) {
    setFormState({
      businessName: st.business_name,
      nicheSlug: st.niche_slug,
      ideaDescription: st.idea_description,
      targetAddress: st.target_address,
      city: st.city,
      state: st.state,
      radiusKm: st.radius_km || 2.0,
      baseTicketBrlInput: (st.base_ticket_cents / 100).toFixed(0),
      estimatedRentBrlInput: (st.estimated_rent_cents / 100).toFixed(0),
      operatingModel: st.operating_model || "hibrido",
      serviceFacilities: Array.isArray(st.service_facilities) ? st.service_facilities : [],
      payrollBrlInput: st.financial_viability?.payrollCents
        ? String(Math.round(st.financial_viability.payrollCents / 100))
        : "",
      cmvPctInput:
        st.financial_viability?.cmvCents && st.financial_viability?.projectedRevenueCents > 0
          ? String(
              Math.round(
                (st.financial_viability.cmvCents / st.financial_viability.projectedRevenueCents) *
                  100,
              ),
            )
          : "",
      capexBrlInput: st.financial_viability?.capexCents
        ? String(Math.round(st.financial_viability.capexCents / 100))
        : "",
      otherFixedBrlInput: st.financial_viability?.otherFixedCents
        ? String(Math.round(st.financial_viability.otherFixedCents / 100))
        : "",
      taxAndFeesPctInput:
        st.financial_viability?.taxAndFeesCents &&
        st.financial_viability?.projectedRevenueCents > 0
          ? String(
              Math.round(
                (st.financial_viability.taxAndFeesCents /
                  st.financial_viability.projectedRevenueCents) *
                  100,
              ),
            )
          : "",
      cacBrlInput: st.financial_viability?.cacCents
        ? String(Math.round(st.financial_viability.cacCents / 100))
        : "",
    });
    setPromptText("");
    setDetectedTags([]);
    setPendingPin(null);
    setPendingPinLabel(null);
    setFocusedPoiId(null);
  }

  function handleSelectPole(pole: { city: string; state: string; address: string }) {
    setPendingPin(null);
    setPendingPinLabel(null);
    setFormState((prev) => ({
      ...prev,
      city: pole.city,
      state: pole.state,
      targetAddress: pole.address,
    }));
  }

  function handleUseStorePreset() {
    if (!store) return;
    const storeNiche = resolveStoreNicheSlug(store);
    const defaults =
      NICHE_VIABILITY_DEFAULTS[storeNiche] || NICHE_VIABILITY_DEFAULTS.gastronomia;
    const storeCity = store.city || "Chapecó";
    const storeState = store.state || "SC";
    setPendingPin(null);
    setPendingPinLabel(null);
    setFormState({
      businessName: store.name || "Minha Loja",
      nicheSlug: storeNiche,
      ideaDescription: store.description || defaults.defaultIdea,
      targetAddress: cleanTargetAddress(store.address, storeCity, storeState),
      city: storeCity,
      state: storeState,
      radiusKm: 2.0,
      baseTicketBrlInput: storeAvgTicketBrl || defaults.baseTicketBrl,
      estimatedRentBrlInput: defaults.estimatedRentBrl,
      operatingModel: loaderData.suggestedOperatingModel || "hibrido",
      serviceFacilities: [],
      payrollBrlInput: "",
      cmvPctInput: "",
      capexBrlInput: "",
    });
    setPromptText("");
    setDetectedTags([]);
    toast.success("Dados da loja carregados");
  }

  async function handleSelectMapCoordinates(lat: number, lon: number) {
    setPendingPin({ lat, lon });
    setPendingPinLabel(null);
    setCardStage("input");
    setIsResolvingPin(true);
    const lookupId = ++pinLookupIdRef.current;

    try {
      const resolved = await reverseGeocodeCoordinates({
        data: { latitude: lat, longitude: lon },
      });
      if (pinLookupIdRef.current !== lookupId) return;
      const addrLabel = resolved.neighborhood
        ? `${resolved.address} · ${resolved.neighborhood}`
        : resolved.address;
      setPendingPinLabel(
        resolved.city ? `${addrLabel} (${resolved.city}/${resolved.state})` : addrLabel,
      );
      setFormState((prev) => ({
        ...prev,
        targetAddress: resolved.address || prev.targetAddress,
        city: resolved.city || prev.city,
        state: resolved.state || prev.state,
      }));
    } catch {
      if (pinLookupIdRef.current === lookupId) {
        setPendingPinLabel(`Esquina (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
      }
    } finally {
      if (pinLookupIdRef.current === lookupId) {
        setIsResolvingPin(false);
      }
    }
  }

  function handleCancelAnalyze() {
    activeRequestIdRef.current += 1;
    if (analyzingTimerRef.current) {
      clearInterval(analyzingTimerRef.current);
      analyzingTimerRef.current = null;
    }
    setCardStage("input");
  }

  async function executeStudy(
    overrideLat?: number,
    overrideLon?: number,
    overrideEconomics?: {
      ticketBrl?: string;
      rentBrl?: string;
      operatingModel?: ViabilityPromptState["operatingModel"];
      cmvPct?: string;
    },
  ) {
    const requestId = ++activeRequestIdRef.current;
    setErrorMessage(null);
    setCardStage("analyzing");
    setAnalyzingStepIndex(0);

    if (analyzingTimerRef.current) {
      clearInterval(analyzingTimerRef.current);
    }
    analyzingTimerRef.current = setInterval(() => {
      setAnalyzingStepIndex((prev) => (prev < 3 ? prev + 1 : 3));
    }, 550);

    try {
      const targetLat = overrideLat ?? pendingPin?.lat ?? null;
      const targetLon = overrideLon ?? pendingPin?.lon ?? null;
      const defaults =
        NICHE_VIABILITY_DEFAULTS[formState.nicheSlug] || NICHE_VIABILITY_DEFAULTS.gastronomia;

      const ticketStr = overrideEconomics?.ticketBrl ?? formState.baseTicketBrlInput;
      const rentStr = overrideEconomics?.rentBrl ?? formState.estimatedRentBrlInput;
      const effectiveOperatingModel =
        overrideEconomics?.operatingModel ?? formState.operatingModel ?? "hibrido";
      const effectiveCmvStr = overrideEconomics?.cmvPct ?? formState.cmvPctInput ?? "";

      const baseTicketCents = Math.max(
        500,
        Math.round(
          (parseFloat(ticketStr.replace(",", ".")) || Number(defaults.baseTicketBrl)) * 100,
        ),
      );
      const estimatedRentCents = Math.max(
        0,
        Math.round(
          (parseFloat(rentStr.replace(",", ".")) || Number(defaults.estimatedRentBrl)) * 100,
        ),
      );

      const cleanedAddress = cleanTargetAddress(
        formState.targetAddress,
        formState.city,
        formState.state,
      );

      const payrollParsed = parseFloat((formState.payrollBrlInput || "").replace(",", "."));
      const cmvParsed = parseFloat(effectiveCmvStr.replace(",", "."));
      const capexParsed = parseFloat((formState.capexBrlInput || "").replace(",", "."));
      const otherFixedParsed = parseFloat((formState.otherFixedBrlInput || "").replace(",", "."));
      const taxPctParsed = parseFloat((formState.taxAndFeesPctInput || "").replace(",", "."));
      const cacParsed = parseFloat((formState.cacBrlInput || "").replace(",", "."));

      const result = await runCortexViabilityAndGeomarketingStudy({
        data: {
          storeId: store?.id || null,
          businessName: formState.businessName.trim() || "Novo Negócio Local",
          nicheSlug: formState.nicheSlug,
          ideaDescription: formState.ideaDescription.trim() || defaults.defaultIdea,
          targetAddress: cleanedAddress,
          city: formState.city.trim() || "Chapecó",
          state: formState.state.trim() || "SC",
          latitude: targetLat,
          longitude: targetLon,
          radiusKm: formState.radiusKm || 2.0,
          baseTicketCents,
          estimatedRentCents,
          operatingModel: effectiveOperatingModel,
          serviceFacilities: formState.serviceFacilities || [],
          payrollCents:
            Number.isFinite(payrollParsed) && payrollParsed >= 0
              ? Math.round(payrollParsed * 100)
              : undefined,
          cmvPct:
            Number.isFinite(cmvParsed) && cmvParsed > 0
              ? Math.min(0.85, Math.max(0.05, cmvParsed / 100))
              : undefined,
          capexCents:
            Number.isFinite(capexParsed) && capexParsed > 0
              ? Math.round(capexParsed * 100)
              : undefined,
          otherFixedCents:
            Number.isFinite(otherFixedParsed) && otherFixedParsed >= 0
              ? Math.round(otherFixedParsed * 100)
              : undefined,
          taxAndFeesPct:
            Number.isFinite(taxPctParsed) && taxPctParsed > 0
              ? Math.min(0.4, Math.max(0.01, taxPctParsed / 100))
              : undefined,
          cacCents:
            Number.isFinite(cacParsed) && cacParsed >= 0
              ? Math.round(cacParsed * 100)
              : undefined,
        },
      });

      if (activeRequestIdRef.current !== requestId) return;

      setActiveStudy(result);
      setStudies((prev) =>
        [result, ...prev.filter((item) => item.id !== result.id)].slice(0, 12),
      );
      setPendingPin(null);
      setPendingPinLabel(null);
      setFocusedPoiId(null);
      setResultStep("overview");
      setCardStage("result");
      toast.success(
        `${result.business_name}: ${result.verdict} (${result.viability_score}/100)`,
      );
    } catch (err: any) {
      if (activeRequestIdRef.current !== requestId) return;
      setErrorMessage(
        err?.message || "Não foi possível concluir a análise. Verifique os dados.",
      );
      setCardStage("input");
    } finally {
      if (activeRequestIdRef.current === requestId && analyzingTimerRef.current) {
        clearInterval(analyzingTimerRef.current);
        analyzingTimerRef.current = null;
      }
    }
  }

  async function handleAskAdvisor(question: string): Promise<string> {
    if (!activeStudy) return "";
    try {
      const res = await askViabilityAdvisor({
        data: {
          studyId: activeStudy.id,
          storeId: store?.id || activeStudy.store_id || null,
          question,
          contextSnapshot: {
            businessName: activeStudy.business_name,
            nicheSlug: activeStudy.niche_slug,
            city: activeStudy.city,
            state: activeStudy.state,
            viabilityScore: activeStudy.viability_score,
            verdict: activeStudy.verdict,
            baseTicketCents: activeStudy.base_ticket_cents,
            dynamicPriceCents: activeStudy.cortex_dynamic_price_cents,
            estimatedRentCents: activeStudy.estimated_rent_cents,
            somMonthlyCents: activeStudy.som_monthly_cents,
            breakevenOrdersPerMonth: activeStudy.simlab_synthesis.breakevenOrdersPerMonth,
            ibgePopulation: activeStudy.ibge_population,
            competitors: activeStudy.comperator_matrix.map((c) => c.name).slice(0, 10),
            anchorsCount: activeStudy.urban_anchors.length,
            macroSummary: (activeStudy.macro_indicators || [])
              .slice(0, 4)
              .map((m) => `${m.name}: ${m.value}${m.unit}`),
          },
        },
      });
      const answerText = res.answer;
      setActiveStudy((prev) =>
        prev && prev.id === activeStudy.id
          ? {
              ...prev,
              advisor_history: [
                ...(prev.advisor_history || []),
                { question, answer: answerText, askedAt: new Date().toISOString() },
              ],
            }
          : prev,
      );
      return answerText;
    } catch (err: any) {
      toast.error(err?.message || "Falha ao consultar estrategista.");
      return "Não foi possível obter resposta agora. Tente novamente.";
    }
  }

  function handleApplyScenario(
    ticketBrl: string,
    rentBrl: string,
    options?: {
      operatingModel?: ViabilityPromptState["operatingModel"];
      cmvPct?: string;
    },
  ) {
    if (!activeStudy) return;
    setFormState((prev) => ({
      ...prev,
      businessName: activeStudy.business_name,
      nicheSlug: activeStudy.niche_slug,
      ideaDescription: activeStudy.idea_description,
      targetAddress: activeStudy.target_address,
      city: activeStudy.city,
      state: activeStudy.state,
      radiusKm: activeStudy.radius_km || 2.0,
      baseTicketBrlInput: ticketBrl,
      estimatedRentBrlInput: rentBrl,
      operatingModel: options?.operatingModel ?? prev.operatingModel,
      cmvPctInput: options?.cmvPct ?? prev.cmvPctInput,
    }));
    void executeStudy(activeStudy.latitude, activeStudy.longitude, {
      ticketBrl,
      rentBrl,
      operatingModel: options?.operatingModel,
      cmvPct: options?.cmvPct,
    });
  }

  async function handleInspectCompetitor(poi: GeoPointOfInterest) {
    setInspectingPoiId(poi.id);
    setFocusedPoiId(poi.id);
    try {
      const audit = await inspectCompetitorWebPresence({
        data: {
          competitorId: poi.id,
          competitorName: poi.name,
          category: poi.category || formState.nicheSlug,
          city: activeStudy?.city || formState.city,
          estimatedTicketCents: poi.avgPriceCents ?? null,
          osmMetadata:
            poi.source === "osm_overpass"
              ? {
                  website: poi.website ?? null,
                  phone: poi.phone ?? null,
                  whatsapp: poi.whatsapp ?? null,
                  instagram: poi.instagram ?? null,
                  openingHours: poi.openingHours ?? null,
                  brand: poi.brand ?? null,
                }
              : undefined,
        },
      });
      setWebAudits((prev) => ({ ...prev, [poi.id]: audit }));
    } catch (err: any) {
      toast.error(err?.message || "Falha ao auditar presença digital.");
    } finally {
      setInspectingPoiId(null);
    }
  }

  async function handlePromoteToRadar(comp: ComperatorCompetitorRow) {
    const activeStoreId = store?.id || activeStudy?.store_id || null;
    if (!activeStoreId) {
      toast.error("Selecione uma loja ativa para adicionar ao Radar.");
      return;
    }
    setPromotingCompetitorId(comp.id);
    try {
      const poiMatch = activeStudy?.discovered_competitors.find((p) => p.id === comp.id);
      const res = await promoteViabilityCompetitorToRadar({
        data: {
          storeId: activeStoreId,
          name: comp.name,
          websiteUrl: comp.website || comp.sourceUrl || null,
          cnpj: comp.cnpj || null,
          cnae: comp.cnae || null,
          latitude: poiMatch?.latitude ?? null,
          longitude: poiMatch?.longitude ?? null,
          distanceKm: comp.distanceKm ?? null,
          estimatedTicketCents: comp.estimatedTicketCents ?? null,
          sourceLabel: comp.sourceLabel || comp.source,
        },
      });
      setPromotedCompetitorIds((prev) => ({ ...prev, [comp.id]: true }));
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao salvar concorrente no Radar.");
    } finally {
      setPromotingCompetitorId(null);
    }
  }

  async function handleDeleteStudy(studyId: string) {
    const previous = studies;
    const prevActive = activeStudy;
    const prevStage = cardStage;
    const nextList = studies.filter((s) => s.id !== studyId);
    setStudies(nextList);
    if (activeStudy?.id === studyId) {
      const nextActive = nextList[0] || null;
      setActiveStudy(nextActive);
      if (nextActive) {
        syncFormFromStudy(nextActive);
      } else {
        setCardStage("input");
      }
    }

    try {
      await deleteViabilityStudy({
        data: {
          studyId,
          storeId: store?.id || prevActive?.store_id || null,
        },
      });
      toast.success("Estudo excluído");
    } catch (err: any) {
      setStudies(previous);
      setActiveStudy(prevActive);
      setCardStage(prevStage);
      if (prevActive) {
        syncFormFromStudy(prevActive);
      }
      toast.error(err?.message || "Falha ao excluir estudo.");
    }
  }

  async function handleSaveCanvasAndSwot() {
    if (!activeStudy || !editableSwot || !editableBmc) return;
    setIsSavingCanvas(true);
    try {
      await saveViabilityCanvasAndSwot({
        data: {
          studyId: activeStudy.id,
          storeId: store?.id || activeStudy.store_id || null,
          swotAnalysis: editableSwot,
          bmcCanvas: editableBmc,
          executiveSummary: editableSummary,
        },
      });

      const updated: ViabilityStudyDTO = {
        ...activeStudy,
        swot_analysis: editableSwot,
        bmc_canvas: editableBmc,
        executive_summary: editableSummary,
      };
      setActiveStudy(updated);
      setStudies((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      toast.success("Plano salvo no workspace");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao salvar alterações.");
    } finally {
      setIsSavingCanvas(false);
    }
  }

  async function handleExportExecutivePdf() {
    if (!activeStudy) return;
    setIsExportingPdf(true);
    try {
      const studyForExport: ViabilityStudyDTO = {
        ...activeStudy,
        executive_summary: editableSummary || activeStudy.executive_summary,
        swot_analysis: editableSwot || activeStudy.swot_analysis,
        bmc_canvas: editableBmc || activeStudy.bmc_canvas,
      };
      const htmlContent = buildViabilityPrintableHtml(studyForExport);
      const result = await exportViabilityStudyDossier({
        data: {
          studyId: activeStudy.id,
          storeId: store?.id || activeStudy.store_id || null,
          htmlContent,
        },
      });
      if (!result.success) {
        throw new Error("Falha ao armazenar o dossiê.");
      }

      if (typeof document !== "undefined") {
        const iframe = document.createElement("iframe");
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        iframe.setAttribute("aria-hidden", "true");
        document.body.appendChild(iframe);
        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        if (doc) {
          doc.open();
          doc.write(htmlContent);
          doc.close();
          setTimeout(() => {
            try {
              iframe.contentWindow?.focus();
              iframe.contentWindow?.print();
            } finally {
              setTimeout(() => iframe.remove(), 1500);
            }
          }, 150);
        } else {
          iframe.remove();
        }
      }
      toast.success("Dossiê salvo e pronto para impressão");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao exportar dossiê.");
    } finally {
      setIsExportingPdf(false);
    }
  }

  function handleShareWhatsAppDossier() {
    if (!activeStudy) return;
    const text = `*Dossiê de Viabilidade Waesy*\n*Negócio:* ${activeStudy.business_name}\n*Cidade:* ${activeStudy.city}/${activeStudy.state}\n*Score:* ${activeStudy.viability_score}/100 (${activeStudy.verdict})\n*SOM Mensal:* ${formatBrlFromCents(activeStudy.som_monthly_cents)}\n*Resumo:* ${activeStudy.executive_summary}`;
    if (typeof window !== "undefined") {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
    }
  }

  function handleOpenDossier(tab: DossierTab = "overview") {
    setDossierTab(tab);
    setDossierOpen(true);
  }

  return (
    <div className="relative w-full h-full min-h-vh-75 flex-1 overflow-hidden bg-background">
      {/* ── CAMADA 0: MAPA INTERATIVO FULL-BLEED ── */}
      <div className="absolute inset-0 size-full z-0">
        <GeomarketingInteractiveMap
          fullBleed
          centerLat={mapCenter.lat}
          centerLon={mapCenter.lon}
          businessName={activeStudy?.business_name || formState.businessName}
          targetAddress={`${activeStudy?.target_address || formState.targetAddress} · ${activeStudy?.city || formState.city}/${activeStudy?.state || formState.state}`}
          isochroneGeojson={activeStudy?.isochrone_geojson || null}
          competitors={activeStudy?.discovered_competitors || []}
          anchors={activeStudy?.urban_anchors || []}
          isSimulating={cardStage === "analyzing"}
          score={activeStudy?.viability_score ?? null}
          verdict={activeStudy?.verdict ?? null}
          pendingPin={pendingPin}
          focusedPoiId={focusedPoiId}
          onSelectPoi={(poi) => setFocusedPoiId(poi?.id || null)}
          onInspectCompetitor={(poi) => void handleInspectCompetitor(poi)}
          inspectingPoiId={inspectingPoiId}
          poiAudit={activePoiAudit}
          onSelectCoordinates={(lat, lon) => {
            void handleSelectMapCoordinates(lat, lon);
          }}
        />
      </div>

      {/* ── CAMADA 1: BARRA FLUTUANTE MINIMALISTA TOPO ESQUERDO ── */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-20 flex flex-wrap items-center gap-2 max-w-md">
        <div
          data-surface="popover"
          className="flex items-center gap-1 p-1 rounded-xl bg-card border border-border shadow-overlay"
        >
          <Button
            asChild
            variant="ghost"
            aria-label="Voltar ao Painel"
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Link to="/workspace">
              <ArrowLeft className="size-4" />
            </Link>
          </Button>

          <span className="px-2 text-xs font-semibold text-foreground">
            Viabilidade
          </span>

          {studies.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium gap-1 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="truncate max-w-32">
                    {activeStudy ? activeStudy.business_name : "Histórico"}
                  </span>
                  <ChevronDown className="size-4 shrink-0" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-80">
                <DropdownMenuLabel className="text-xs">
                  Estudos salvos ({studies.length})
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {studies.map((st) => (
                  <div key={st.id} className="flex items-center gap-1 pr-1">
                    <DropdownMenuItem
                      onClick={() => {
                        setActiveStudy(st);
                        syncFormFromStudy(st);
                        setCardStage("result");
                        setResultStep("overview");
                      }}
                      className="flex-1 flex items-center justify-between gap-2 text-xs min-h-11 cursor-pointer"
                    >
                      <span className="truncate font-medium">{st.business_name}</span>
                      <Badge variant="outline" className="text-xs font-mono tabular-nums shrink-0">
                        {st.viability_score}/100
                      </Badge>
                    </DropdownMenuItem>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={`Excluir estudo ${st.business_name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteStudy(st.id);
                      }}
                      className="size-11 min-h-11 min-w-11 p-0 rounded-lg text-muted-foreground hover:text-destructive shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                aria-label="Mais ações"
                className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              {activeStudy && (
                <>
                  <DropdownMenuItem
                    onClick={() => handleOpenDossier("overview")}
                    className="text-xs min-h-11 gap-2 cursor-pointer"
                  >
                    <FileText className="size-4" />
                    <span>Abrir dossiê</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => void handleExportExecutivePdf()}
                    className="text-xs min-h-11 gap-2 cursor-pointer"
                  >
                    <Download className="size-4" />
                    <span>Exportar PDF</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={handleShareWhatsAppDossier}
                    className="text-xs min-h-11 gap-2 cursor-pointer"
                  >
                    <Share2 className="size-4" />
                    <span>Enviar WhatsApp</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem asChild className="text-xs min-h-11 gap-2 cursor-pointer">
                <Link to="/workspace/simlab/focus-group">
                  <Users className="size-4" />
                  <span>Focus-Group</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="text-xs min-h-11 gap-2 cursor-pointer">
                <Link to="/workspace/inteligencia/radar">
                  <Compass className="size-4" />
                  <span>Radar de Marca</span>
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {activeStudy && (
          <div
            data-surface="popover"
            className="hidden lg:inline-flex items-center gap-3 px-3 h-11 rounded-xl bg-card border border-border shadow-overlay text-xs font-mono tabular-nums"
          >
            <span className="font-semibold text-foreground">
              {activeStudy.viability_score}/100
            </span>
            <span className="text-muted-foreground">
              SOM {formatBrlFromCents(activeStudy.som_monthly_cents)}
            </span>
            <span className="text-primary font-semibold">
              Ótimo {formatBrlFromCents(activeStudy.cortex_dynamic_price_cents)}
            </span>
          </div>
        )}
      </div>

      {/* ── CAMADA 2: CARD FLUTUANTE INTELIGENTE (CANTO INFERIOR ESQUERDO) ── */}
      <ViabilityFloatingCard
        stage={cardStage}
        onStageChange={setCardStage}
        resultStep={resultStep}
        onResultStepChange={setResultStep}
        promptText={promptText}
        onPromptTextChange={handlePromptTextChange}
        detectedTags={detectedTags}
        formState={formState}
        onFormFieldChange={handleFormFieldChange}
        onSelectPole={handleSelectPole}
        onUseStorePreset={handleUseStorePreset}
        hasStoreContext={Boolean(store)}
        pendingPin={pendingPin}
        pendingPinLabel={pendingPinLabel}
        isResolvingPin={isResolvingPin}
        onClearPendingPin={() => {
          setPendingPin(null);
          setPendingPinLabel(null);
        }}
        onAnalyze={() => void executeStudy()}
        onCancelAnalyze={handleCancelAnalyze}
        onQuickEditCurrent={() => {
          if (activeStudy) {
            syncFormFromStudy(activeStudy);
          }
          setCardStage("input");
        }}
        analyzingStepIndex={analyzingStepIndex}
        activeStudy={activeStudy}
        errorMessage={errorMessage}
        onClearError={() => setErrorMessage(null)}
        onOpenDossier={handleOpenDossier}
        onFocusPoi={(poi) => setFocusedPoiId(poi.id)}
        onInspectCompetitor={(poi) => void handleInspectCompetitor(poi)}
        inspectingPoiId={inspectingPoiId}
        webAudits={webAudits}
        onPromoteToRadar={
          store?.id || activeStudy?.store_id ? handlePromoteToRadar : undefined
        }
        promotingCompetitorId={promotingCompetitorId}
        promotedCompetitorIds={promotedCompetitorIds}
        onApplyScenario={handleApplyScenario}
        onAskAdvisor={handleAskAdvisor}
      />

      {/* ── CAMADA 3: DOSSIÊ EXECUTIVO & EDITOR CANVAS/SWOT EM SHEET ── */}
      <ViabilityDossierSheet
        open={dossierOpen}
        onOpenChange={setDossierOpen}
        activeTab={dossierTab}
        onActiveTabChange={setDossierTab}
        study={activeStudy}
        allStudies={studies}
        editableSummary={editableSummary}
        onEditableSummaryChange={setEditableSummary}
        editableBmc={editableBmc}
        onEditableBmcChange={setEditableBmc}
        editableSwot={editableSwot}
        onEditableSwotChange={setEditableSwot}
        onSaveCanvasAndSwot={() => void handleSaveCanvasAndSwot()}
        isSavingCanvas={isSavingCanvas}
        hasUnsavedChanges={hasUnsavedCanvasChanges}
        onExportPdf={() => void handleExportExecutivePdf()}
        isExportingPdf={isExportingPdf}
        onShareWhatsApp={handleShareWhatsAppDossier}
      />
    </div>
  );
}
