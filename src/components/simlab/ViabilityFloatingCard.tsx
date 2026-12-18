import { useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Store,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatMoney as formatBrlFromCents } from "@/lib/money";
import {
  NICHE_ECONOMIC_BENCHMARKS,
  OPERATING_MODEL_PROFILES,
  SERVICE_FACILITIES_CATALOG,
  computeFinancialViabilityMetrics,
  resolveEconomicBenchmark,
  type GeoPointOfInterest,
  type ViabilityOperatingModel,
} from "@/lib/geo-analytics";
import {
  PRIORITY_POLES,
  type DetectedPromptTag,
  type ViabilityPromptState,
} from "@/lib/viability/smart-prompt-parser";
import type {
  ComperatorCompetitorRow,
  CompetitorWebAuditDTO,
  ViabilityStudyDTO,
} from "@/services/geomarketing-cortex.functions";
import { cn } from "@/lib/utils";

export type ViabilityCardStage = "input" | "analyzing" | "result";
export type ViabilityResultStep = "overview" | "market" | "competitors" | "plan";

export interface ViabilityFloatingCardProps {
  stage: ViabilityCardStage;
  onStageChange: (stage: ViabilityCardStage) => void;
  resultStep: ViabilityResultStep;
  onResultStepChange: (step: ViabilityResultStep) => void;
  promptText: string;
  onPromptTextChange: (value: string) => void;
  detectedTags: DetectedPromptTag[];
  formState: ViabilityPromptState;
  onFormFieldChange: <K extends keyof ViabilityPromptState>(
    field: K,
    value: ViabilityPromptState[K],
  ) => void;
  onSelectPole: (pole: { city: string; state: string; address: string }) => void;
  onUseStorePreset?: () => void;
  hasStoreContext: boolean;
  pendingPin: { lat: number; lon: number } | null;
  pendingPinLabel?: string | null;
  isResolvingPin?: boolean;
  onClearPendingPin: () => void;
  onAnalyze: () => void;
  onCancelAnalyze?: () => void;
  onQuickEditCurrent?: () => void;
  analyzingStepIndex: number;
  activeStudy: ViabilityStudyDTO | null;
  errorMessage: string | null;
  onClearError: () => void;
  onOpenDossier: (initialTab?: "overview" | "clients" | "canvas") => void;
  onFocusPoi: (poi: GeoPointOfInterest) => void;
  onInspectCompetitor: (poi: GeoPointOfInterest) => void;
  inspectingPoiId: string | null;
  webAudits: Record<string, CompetitorWebAuditDTO>;
  onPromoteToRadar?: (comp: ComperatorCompetitorRow) => void;
  promotingCompetitorId?: string | null;
  promotedCompetitorIds?: Record<string, boolean>;
  onApplyScenario?: (
    ticketBrl: string,
    rentBrl: string,
    options?: { operatingModel?: ViabilityOperatingModel; cmvPct?: string },
  ) => void;
  onAskAdvisor?: (question: string) => Promise<string>;
}

const ANALYZING_STEPS = [
  "Posicionando ponto e isócronas",
  "Mapeando concorrentes e âncoras",
  "Cruzando dados IBGE e demanda",
  "Calculando preço e viabilidade",
];

const RESULT_TABS: Array<{ id: ViabilityResultStep; label: string }> = [
  { id: "overview", label: "Resumo" },
  { id: "market", label: "Mercado" },
  { id: "competitors", label: "Locais" },
  { id: "plan", label: "Plano" },
];

export function ViabilityFloatingCard({
  stage,
  onStageChange,
  resultStep,
  onResultStepChange,
  promptText,
  onPromptTextChange,
  detectedTags,
  formState,
  onFormFieldChange,
  onSelectPole,
  onUseStorePreset,
  hasStoreContext,
  pendingPin,
  pendingPinLabel,
  isResolvingPin = false,
  onClearPendingPin,
  onAnalyze,
  onCancelAnalyze,
  onQuickEditCurrent,
  analyzingStepIndex,
  activeStudy,
  errorMessage,
  onClearError,
  onOpenDossier,
  onFocusPoi,
  onInspectCompetitor,
  inspectingPoiId,
  webAudits,
  onPromoteToRadar,
  promotingCompetitorId = null,
  promotedCompetitorIds = {},
  onApplyScenario,
  onAskAdvisor,
}: ViabilityFloatingCardProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [showParameters, setShowParameters] = useState(false);
  const [poiFilter, setPoiFilter] = useState<"competitors" | "anchors">("competitors");
  const [showWhatIf, setShowWhatIf] = useState(false);
  const [whatIfTicket, setWhatIfTicket] = useState("");
  const [whatIfRent, setWhatIfRent] = useState("");
  const [whatIfCmvPct, setWhatIfCmvPct] = useState("");
  const [whatIfModel, setWhatIfModel] = useState<ViabilityOperatingModel>("hibrido");
  const [advisorQuestion, setAdvisorQuestion] = useState("");
  const [advisorAnswer, setAdvisorAnswer] = useState<string | null>(null);
  const [isAskingAdvisor, setIsAskingAdvisor] = useState(false);

  useEffect(() => {
    if (activeStudy) {
      setWhatIfTicket(String(Math.round(activeStudy.base_ticket_cents / 100)));
      setWhatIfRent(String(Math.round(activeStudy.estimated_rent_cents / 100)));
      setWhatIfCmvPct(
        activeStudy.financial_viability
          ? String(activeStudy.financial_viability.cmvPctUsed)
          : "",
      );
      setWhatIfModel(activeStudy.operating_model || "hibrido");
      const lastHistory = activeStudy.advisor_history?.[activeStudy.advisor_history.length - 1];
      setAdvisorAnswer(lastHistory?.answer || null);
      setAdvisorQuestion("");
    }
  }, [activeStudy?.id]);

  async function submitAdvisorQuestion(q: string) {
    const clean = q.trim();
    if (!clean || !onAskAdvisor) return;
    setAdvisorQuestion(clean);
    setIsAskingAdvisor(true);
    try {
      const reply = await onAskAdvisor(clean);
      setAdvisorAnswer(reply);
    } finally {
      setIsAskingAdvisor(false);
    }
  }

  // Expande automaticamente ao entrar em análise ou erro
  useEffect(() => {
    if (stage === "analyzing" || errorMessage) {
      setIsCollapsed(false);
    }
  }, [stage, errorMessage]);

  if (isCollapsed) {
    return (
      <div className="absolute bottom-20 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-auto z-30">
        <div
          data-surface="popover"
          className="inline-flex items-center gap-2 p-1 pl-3 rounded-full bg-card border border-border shadow-overlay"
        >
          <span className="size-2 rounded-full bg-primary shrink-0" />
          <span className="text-xs font-semibold text-foreground truncate max-w-48">
            {activeStudy
              ? `${activeStudy.business_name} · ${activeStudy.viability_score}/100`
              : "Analisar ponto"}
          </span>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setIsCollapsed(false)}
            aria-label="Expandir painel"
            className="h-11 min-h-11 px-3 rounded-full text-xs font-semibold gap-1 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>Expandir</span>
            <ChevronUp className="size-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Painel de análise territorial"
      data-surface="popover"
      className="absolute bottom-20 left-2 right-2 sm:bottom-4 sm:left-4 sm:right-auto sm:w-96 sm:max-w-md z-30 rounded-2xl border border-border bg-card shadow-overlay flex flex-col max-h-vh-68 sm:max-h-vh-78 overflow-hidden transition-colors duration-200 motion-reduce:transition-none"
    >
      {/* Handle discreto e barra de controle */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/60 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {stage === "input" && (
            <>
              <Compass className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground truncate">
                Analisar ponto
              </h2>
            </>
          )}
          {stage === "analyzing" && (
            <>
              <Loader2 className="size-4 text-primary animate-spin motion-reduce:animate-none shrink-0" />
              <h2 className="text-sm font-semibold text-foreground truncate">
                Analisando região
              </h2>
            </>
          )}
          {stage === "result" && activeStudy && (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground truncate">
                  {activeStudy.business_name}
                </h2>
                <Badge
                  variant={
                    activeStudy.verdict === "GO"
                      ? "secondary"
                      : activeStudy.verdict === "PIVOT"
                        ? "outline"
                        : "destructive"
                  }
                  className="text-xs font-semibold shrink-0 tabular-nums"
                >
                  {activeStudy.verdict} · {activeStudy.viability_score}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground truncate">
                {activeStudy.target_address} · {activeStudy.city}/{activeStudy.state}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {stage === "input" && hasStoreContext && onUseStorePreset && (
            <Button
              type="button"
              variant="ghost"
              onClick={onUseStorePreset}
              className="h-11 min-h-11 px-2 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              Usar loja
            </Button>
          )}
          {stage === "input" && activeStudy && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onStageChange("result")}
              aria-label="Voltar ao resultado"
              className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={() => setIsCollapsed(true)}
            aria-label="Recolher painel"
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown className="size-4" />
          </Button>
        </div>
      </div>

      {/* Erro recuperável (DL-13) */}
      {errorMessage && (
        <div className="px-4 py-3 bg-destructive/10 border-b border-destructive/20 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-start gap-2 text-xs text-destructive min-w-0">
            <AlertCircle className="size-4 shrink-0" />
            <span className="break-words">{errorMessage}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onClearError();
                onAnalyze();
              }}
              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              Tentar novamente
            </Button>
          </div>
        </div>
      )}

      {/* Corpo com rolagem limpa */}
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-waesy p-4 space-y-4">
        {/* ── ESTADO 1: COMPOSER INTELIGENTE ── */}
        {stage === "input" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onAnalyze();
            }}
            className="space-y-3"
          >
            {pendingPin && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-muted/50 text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-foreground min-w-0">
                  {isResolvingPin ? (
                    <Loader2 className="size-4 text-primary animate-spin motion-reduce:animate-none shrink-0" />
                  ) : (
                    <MapPin className="size-4 text-primary shrink-0" />
                  )}
                  <span className="truncate">
                    {isResolvingPin
                      ? "Identificando endereço..."
                      : pendingPinLabel ||
                        `Esquina (${pendingPin.lat.toFixed(4)}, ${pendingPin.lon.toFixed(4)})`}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onClearPendingPin}
                  aria-label="Limpar ponto marcado"
                  className="size-11 min-h-11 min-w-11 p-0 rounded-lg shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-4" />
                </Button>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="viability-smart-prompt" className="text-xs font-medium text-muted-foreground">
                Descreva o negócio, local, ticket e aluguel
              </Label>
              <Textarea
                id="viability-smart-prompt"
                rows={3}
                value={promptText}
                onChange={(e) => onPromptTextChange(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    onAnalyze();
                  }
                }}
                placeholder="Ex: Agência de turismo na Rua La Salle, São Miguel do Oeste, ticket R$ 450, aluguel R$ 3.500"
                className="min-h-20 resize-none text-sm leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground font-mono">
              <span className="truncate max-w-44 text-foreground font-sans font-medium">
                {resolveEconomicBenchmark(formState.nicheSlug).label.split(",")[0]}
              </span>
              <span>·</span>
              <span>{formState.city}/{formState.state}</span>
              <span>·</span>
              <span>R$ {formState.baseTicketBrlInput}</span>
              <span>·</span>
              <span>{formState.radiusKm} km</span>
            </div>

            {detectedTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {detectedTags.map((tag) => (
                  <Badge key={tag.key} variant="secondary" className="text-xs font-medium">
                    {tag.label}: {tag.value}
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1">
              {Object.values(OPERATING_MODEL_PROFILES).map((mode) => {
                const activeMode = (formState.operatingModel || "hibrido") === mode.id;
                return (
                  <Button
                    key={mode.id}
                    type="button"
                    variant={activeMode ? "secondary" : "ghost"}
                    onClick={() => onFormFieldChange("operatingModel", mode.id)}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {mode.shortLabel}
                  </Button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setShowParameters((prev) => !prev)}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <SlidersHorizontal className="size-4" />
                <span>Parâmetros</span>
              </Button>

              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Compass className="size-4" />
                    <span>Polos IBGE</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 p-2">
                  <div className="space-y-1">
                    {PRIORITY_POLES.map((pole) => (
                      <Button
                        key={pole.city}
                        type="button"
                        variant={
                          formState.city.toLowerCase() === pole.city.toLowerCase()
                            ? "secondary"
                            : "ghost"
                        }
                        onClick={() => onSelectPole(pole)}
                        className="w-full h-11 min-h-11 justify-start px-3 rounded-lg text-xs font-medium gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <MapPin className="size-4 text-primary shrink-0" />
                        <span>
                          {pole.city}/{pole.state}
                        </span>
                      </Button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            {showParameters && (
              <div className="space-y-3 pt-2 border-t border-border/60">
                <div className="space-y-1">
                  <Label htmlFor="viability-business-name" className="text-xs text-muted-foreground">
                    Nome do negócio
                  </Label>
                  <Input
                    id="viability-business-name"
                    value={formState.businessName}
                    onChange={(e) => onFormFieldChange("businessName", e.target.value)}
                    placeholder="Nome do projeto"
                    className="h-11 min-h-11 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Nicho econômico</Label>
                  <Select
                    value={formState.nicheSlug}
                    onValueChange={(val) => onFormFieldChange("nicheSlug", val)}
                  >
                    <SelectTrigger className="h-11 min-h-11 text-xs">
                      <SelectValue placeholder="Selecione o nicho" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(NICHE_ECONOMIC_BENCHMARKS).map(([slug, info]) => (
                        <SelectItem key={slug} value={slug} className="text-xs">
                          {info.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="viability-address" className="text-xs text-muted-foreground">
                      Endereço / Esquina
                    </Label>
                    <Input
                      id="viability-address"
                      value={formState.targetAddress}
                      onChange={(e) => onFormFieldChange("targetAddress", e.target.value)}
                      placeholder="Rua / Avenida"
                      className="h-11 min-h-11 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="viability-city" className="text-xs text-muted-foreground">
                      Cidade
                    </Label>
                    <Input
                      id="viability-city"
                      value={formState.city}
                      onChange={(e) => onFormFieldChange("city", e.target.value)}
                      placeholder="Cidade"
                      className="h-11 min-h-11 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="viability-ticket" className="text-xs text-muted-foreground">
                      Ticket (R$)
                    </Label>
                    <Input
                      id="viability-ticket"
                      type="number"
                      min={5}
                      value={formState.baseTicketBrlInput}
                      onChange={(e) => onFormFieldChange("baseTicketBrlInput", e.target.value)}
                      className="h-11 min-h-11 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="viability-rent" className="text-xs text-muted-foreground">
                      Aluguel (R$)
                    </Label>
                    <Input
                      id="viability-rent"
                      type="number"
                      min={0}
                      step={100}
                      value={formState.estimatedRentBrlInput}
                      onChange={(e) => onFormFieldChange("estimatedRentBrlInput", e.target.value)}
                      className="h-11 min-h-11 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Raio</Label>
                    <Select
                      value={String(formState.radiusKm)}
                      onValueChange={(val) => onFormFieldChange("radiusKm", Number(val))}
                    >
                      <SelectTrigger className="h-11 min-h-11 text-xs font-mono">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0.5">0.5 km</SelectItem>
                        <SelectItem value="1">1 km</SelectItem>
                        <SelectItem value="2">2 km</SelectItem>
                        <SelectItem value="3">3 km</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Canal e Modelo de Atendimento</Label>
                  <Select
                    value={formState.operatingModel || "hibrido"}
                    onValueChange={(val) =>
                      onFormFieldChange("operatingModel", val as ViabilityOperatingModel)
                    }
                  >
                    <SelectTrigger className="h-11 min-h-11 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.values(OPERATING_MODEL_PROFILES).map((mode) => (
                        <SelectItem key={mode.id} value={mode.id} className="text-xs">
                          {mode.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    Facilidades no Atendimento
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {SERVICE_FACILITIES_CATALOG.map((fac) => {
                      const selectedList = formState.serviceFacilities || [];
                      const isSelected = selectedList.includes(fac.id);
                      return (
                        <Button
                          key={fac.id}
                          type="button"
                          variant={isSelected ? "secondary" : "outline"}
                          onClick={() => {
                            const next = isSelected
                              ? selectedList.filter((id) => id !== fac.id)
                              : [...selectedList, fac.id];
                            onFormFieldChange("serviceFacilities", next);
                          }}
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium gap-1 focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {isSelected && <Check className="size-4 text-primary shrink-0" />}
                          <span>{fac.label}</span>
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="viability-payroll" className="text-xs text-muted-foreground">
                      Folha/mês (R$)
                    </Label>
                    <Input
                      id="viability-payroll"
                      type="number"
                      min={0}
                      step={200}
                      placeholder="Auto"
                      value={formState.payrollBrlInput || ""}
                      onChange={(e) => onFormFieldChange("payrollBrlInput", e.target.value)}
                      className="h-11 min-h-11 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="viability-cmv" className="text-xs text-muted-foreground">
                      CMV/Custo (%)
                    </Label>
                    <Input
                      id="viability-cmv"
                      type="number"
                      min={1}
                      max={85}
                      placeholder="Auto"
                      value={formState.cmvPctInput || ""}
                      onChange={(e) => onFormFieldChange("cmvPctInput", e.target.value)}
                      className="h-11 min-h-11 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="viability-capex" className="text-xs text-muted-foreground">
                      CAPEX (R$)
                    </Label>
                    <Input
                      id="viability-capex"
                      type="number"
                      min={0}
                      step={1000}
                      placeholder="Auto"
                      value={formState.capexBrlInput || ""}
                      onChange={(e) => onFormFieldChange("capexBrlInput", e.target.value)}
                      className="h-11 min-h-11 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="viability-other-fixed" className="text-xs text-muted-foreground">
                      Outros fixos (R$)
                    </Label>
                    <Input
                      id="viability-other-fixed"
                      type="number"
                      min={0}
                      step={100}
                      placeholder="Auto"
                      value={formState.otherFixedBrlInput || ""}
                      onChange={(e) => onFormFieldChange("otherFixedBrlInput", e.target.value)}
                      className="h-11 min-h-11 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="viability-tax-fees" className="text-xs text-muted-foreground">
                      Impostos (%)
                    </Label>
                    <Input
                      id="viability-tax-fees"
                      type="number"
                      min={1}
                      max={40}
                      placeholder="Auto"
                      value={formState.taxAndFeesPctInput || ""}
                      onChange={(e) => onFormFieldChange("taxAndFeesPctInput", e.target.value)}
                      className="h-11 min-h-11 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="viability-cac" className="text-xs text-muted-foreground">
                      Custo por Cliente (R$)
                    </Label>
                    <Input
                      id="viability-cac"
                      type="number"
                      min={0}
                      step={5}
                      placeholder="Auto"
                      value={formState.cacBrlInput || ""}
                      onChange={(e) => onFormFieldChange("cacBrlInput", e.target.value)}
                      className="h-11 min-h-11 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>
            )}

            <Button
              type="submit"
              variant="default"
              className="w-full h-11 min-h-11 rounded-xl text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              Analisar ponto
            </Button>
          </form>
        )}

        {/* ── ESTADO 2: PROGRESSO POR ETAPAS ── */}
        {stage === "analyzing" && (
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-foreground">
                {formState.businessName || "Novo ponto"}
              </p>
              <p className="text-xs text-muted-foreground">
                {formState.targetAddress} · {formState.city}/{formState.state}
              </p>
            </div>

            <div className="divide-y divide-border/50">
              {ANALYZING_STEPS.map((stepLabel, idx) => {
                const isDone = idx < analyzingStepIndex;
                const isCurrent = idx === analyzingStepIndex;
                return (
                  <div key={stepLabel} className="py-3 flex items-center gap-3 text-xs">
                    {isDone ? (
                      <CheckCircle2 className="size-4 text-success shrink-0" />
                    ) : isCurrent ? (
                      <Loader2 className="size-4 text-primary animate-spin motion-reduce:animate-none shrink-0" />
                    ) : (
                      <span className="size-4 rounded-full border border-border shrink-0" />
                    )}
                    <span
                      className={cn(
                        isDone || isCurrent
                          ? "font-medium text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {stepLabel}
                    </span>
                  </div>
                );
              })}
            </div>

            {onCancelAnalyze && (
              <Button
                type="button"
                variant="outline"
                onClick={onCancelAnalyze}
                className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cancelar
              </Button>
            )}
          </div>
        )}

        {/* ── ESTADO 3: RESULTADO POR SUB-ETAPAS ── */}
        {stage === "result" && activeStudy && (
          <div className="space-y-4">
            {/* Segmented control interno */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-muted/50">
              {RESULT_TABS.map((tab) => {
                const isActive = resultStep === tab.id;
                return (
                  <Button
                    key={tab.id}
                    type="button"
                    variant={isActive ? "secondary" : "ghost"}
                    onClick={() => onResultStepChange(tab.id)}
                    className="h-11 min-h-11 px-2 rounded-lg text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {tab.label}
                  </Button>
                );
              })}
            </div>

            {/* Sub-etapa 1: Resumo */}
            {resultStep === "overview" && (
              <div className="space-y-4">
                {activeStudy.persisted === false && (
                  <div className="px-3 py-2 rounded-lg bg-warning/10 text-xs text-warning-strong">
                    Estudo exibido em memória (sem gravação no banco).
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border/60 rounded-xl bg-muted/30 py-3">
                  <div className="px-3 space-y-1 py-1 sm:py-0">
                    <span className="text-xs text-muted-foreground block">SOM mensal</span>
                    <span className="text-sm font-semibold font-mono tabular-nums text-foreground block">
                      {activeStudy.som_monthly_cents > 0
                        ? formatBrlFromCents(activeStudy.som_monthly_cents)
                        : "Indisponível"}
                    </span>
                  </div>
                  <div className="px-3 space-y-1 py-1 sm:py-0">
                    <span className="text-xs text-muted-foreground block">Preço ótimo</span>
                    <span className="text-sm font-semibold font-mono tabular-nums text-primary block">
                      {formatBrlFromCents(activeStudy.cortex_dynamic_price_cents)}
                    </span>
                  </div>
                  <div className="px-3 space-y-1 py-1 sm:py-0">
                    <span className="text-xs text-muted-foreground block">Equilíbrio</span>
                    <span className="text-sm font-semibold font-mono tabular-nums text-foreground block">
                      {activeStudy.simlab_synthesis.breakevenOrdersPerMonth} ped.
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-muted/30 text-xs">
                  <span className="text-muted-foreground">
                    Município:{" "}
                    <strong className="font-mono text-foreground tabular-nums">
                      {activeStudy.ibge_population > 0
                        ? `${activeStudy.ibge_population.toLocaleString("pt-BR")} hab.`
                        : "Indisponível"}
                    </strong>
                  </span>
                  <span className="text-muted-foreground">
                    Renda:{" "}
                    <strong className="font-mono text-foreground tabular-nums">
                      {activeStudy.ibge_per_capita_income_brl > 0
                        ? `R$ ${activeStudy.ibge_per_capita_income_brl.toLocaleString("pt-BR")}/mês`
                        : "Indisponível"}
                    </strong>
                  </span>
                </div>

                {(activeStudy.ibge_microregion ||
                  activeStudy.ibge_macroregion ||
                  activeStudy.geocode_source) && (
                  <div className="px-3 py-2 rounded-lg bg-muted/30 space-y-1 text-xs">
                    {activeStudy.ibge_microregion && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground truncate">
                          Microrregião ({activeStudy.ibge_microregion.municipalitiesCount} cid.)
                        </span>
                        <span className="font-mono font-medium text-foreground tabular-nums shrink-0">
                          {activeStudy.ibge_microregion.populationFormatted} hab.
                        </span>
                      </div>
                    )}
                    {activeStudy.ibge_macroregion && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Macrorregião</span>
                        <span className="font-medium text-foreground truncate">
                          {activeStudy.ibge_macroregion.intermediateRegionName}
                        </span>
                      </div>
                    )}
                    {activeStudy.geocode_source && (
                      <div className="text-muted-foreground font-mono truncate">
                        GPS: {activeStudy.geocode_source}
                      </div>
                    )}
                  </div>
                )}

                {activeStudy.macro_indicators && activeStudy.macro_indicators.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {activeStudy.macro_indicators.slice(0, 3).map((ind) => (
                      <Badge
                        key={ind.name}
                        variant="outline"
                        className="text-xs font-mono tabular-nums"
                      >
                        {ind.name.split(" ")[0]}{" "}
                        {ind.unit === "BRL"
                          ? `R$ ${ind.value.toFixed(2)}`
                          : `${ind.value.toFixed(2)}${ind.unit}`}
                      </Badge>
                    ))}
                  </div>
                )}

                <p className="text-xs text-muted-foreground leading-relaxed">
                  {activeStudy.territorial_diagnosis}
                </p>

                {(activeStudy.neighborhood_flow ||
                  activeStudy.innovation_experience ||
                  activeStudy.data_completeness) && (
                  <div className="divide-y divide-border/50 border-t border-border/50 pt-1">
                    {activeStudy.neighborhood_flow && (
                      <div className="py-2 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            Fluxo do Bairro
                          </span>
                          <Badge variant="secondary" className="text-xs font-mono tabular-nums">
                            {activeStudy.neighborhood_flow.isMapped
                              ? `Pedestre ${activeStudy.neighborhood_flow.pedestrianFlowScore}/100 · Trânsito ${activeStudy.neighborhood_flow.transitAccessScore}/100`
                              : "Sem densidade OSM"}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground leading-relaxed">
                          {activeStudy.neighborhood_flow.zoneVocationLabel}
                        </p>
                      </div>
                    )}
                    {activeStudy.innovation_experience && (
                      <div className="py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">
                          Inovação & Experiência
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {activeStudy.innovation_experience.innovationPotentialScore}/100 · Exp.{" "}
                          {activeStudy.innovation_experience.serviceExperienceScore}/100
                        </span>
                      </div>
                    )}
                    {activeStudy.data_completeness && (
                      <div className="py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">Completude dos dados</span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {activeStudy.data_completeness.scorePct}% (
                          {activeStudy.data_completeness.level})
                        </span>
                      </div>
                    )}
                    {activeStudy.ibge_cempre &&
                      (activeStudy.ibge_cempre.activeCompanies ||
                        activeStudy.ibge_cempre.salariedStaff) && (
                        <div className="py-2 flex items-center justify-between gap-2 text-xs">
                          <span className="text-muted-foreground">IBGE CEMPRE</span>
                          <span className="font-mono font-semibold tabular-nums text-foreground">
                            {activeStudy.ibge_cempre.activeCompanies?.toLocaleString("pt-BR") || "—"} emp. ·{" "}
                            {activeStudy.ibge_cempre.salariedStaff?.toLocaleString("pt-BR") || "—"} assal.
                          </span>
                        </div>
                      )}
                    {activeStudy.platform_demand_telemetry && (
                      <div className="py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">Desempenho da Loja (30d)</span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {activeStudy.platform_demand_telemetry.storeOrdersLast30d} ped. ·{" "}
                          {activeStudy.platform_demand_telemetry.storeLeadsLast30d} leads
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="divide-y divide-border/50">
                  {(activeStudy.isochrone_geojson?.features || []).map((feat) => (
                    <div
                      key={feat.properties.label}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-foreground">
                        {feat.properties.label}
                      </span>
                      <span className="font-mono text-muted-foreground tabular-nums">
                        {feat.properties.radiusKm} km · {feat.properties.estimatedMinutes} min
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sub-etapa 2: Mercado e Preço */}
            {resultStep === "market" && (
              <div className="space-y-4">
                <div className="divide-y divide-border/50">
                  <div className="py-2 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Mercado total</span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {activeStudy.tam_monthly_cents > 0
                        ? formatBrlFromCents(activeStudy.tam_monthly_cents)
                        : "Indisponível"}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Mercado na região</span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {activeStudy.sam_monthly_cents > 0
                        ? formatBrlFromCents(activeStudy.sam_monthly_cents)
                        : "Indisponível"}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Potencial mensal estimado</span>
                    <span className="font-mono font-semibold tabular-nums text-primary">
                      {activeStudy.som_monthly_cents > 0
                        ? formatBrlFromCents(activeStudy.som_monthly_cents)
                        : "Indisponível"}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Ticket base vs Ótimo</span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {formatBrlFromCents(activeStudy.base_ticket_cents)} →{" "}
                      {formatBrlFromCents(activeStudy.cortex_dynamic_price_cents)}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Peso do aluguel</span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {activeStudy.simlab_synthesis.rentToRevenueRatioPct}%
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Aprovação da amostra</span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {activeStudy.simlab_synthesis.dynamicPriceApprovalRatePct}%
                    </span>
                  </div>
                  {activeStudy.financial_viability && (
                    <>
                      <div className="py-2 flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Margem de contribuição</span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {formatBrlFromCents(
                            activeStudy.financial_viability.contributionMarginCents,
                          )}{" "}
                          ({activeStudy.financial_viability.contributionMarginPct}%)
                        </span>
                      </div>
                      <div className="py-2 flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">VPL (24m · SELIC)</span>
                        <span
                          className={cn(
                            "font-mono font-semibold tabular-nums",
                            activeStudy.financial_viability.npv24MonthsCents > 0
                              ? "text-primary"
                              : "text-destructive",
                          )}
                        >
                          {formatBrlFromCents(activeStudy.financial_viability.npv24MonthsCents)}
                        </span>
                      </div>
                      <div className="py-2 flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Retorno do investimento</span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {activeStudy.financial_viability.paybackMonths !== null
                            ? `${activeStudy.financial_viability.paybackMonths}m`
                            : "N/A"}{" "}
                          · {activeStudy.financial_viability.ltvToCacRatio}x
                        </span>
                      </div>
                    </>
                  )}
                  {activeStudy.huff_capture && (
                    <div className="py-2 flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Participação estimada na região</span>
                      <span className="font-mono font-semibold tabular-nums text-foreground">
                        {activeStudy.huff_capture.huffCaptureProbabilityPct}% ·{" "}
                        {activeStudy.huff_capture.twoSfcaSupplyDemandRatio.toLocaleString("pt-BR")}{" "}
                        hab/player
                      </span>
                    </div>
                  )}
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed">
                  {activeStudy.dynamic_price_rationale}
                </p>

                {activeStudy.simlab_synthesis.topObjections?.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-foreground block">
                      Principais objeções
                    </span>
                    <ul className="space-y-1 text-xs text-muted-foreground">
                      {activeStudy.simlab_synthesis.topObjections.map((obj, idx) => (
                        <li key={idx}>• {obj}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {showWhatIf && (() => {
                  const simTicketBrl = Math.max(5, Number(whatIfTicket) || activeStudy.base_ticket_cents / 100);
                  const simRentBrl = Math.max(0, Number(whatIfRent) || 0);
                  const simDynamicCents = Math.round(
                    simTicketBrl * 100 * (activeStudy.dynamic_price_multiplier || 1),
                  );
                  const parsedCmv = Number(whatIfCmvPct);
                  const simMetrics = computeFinancialViabilityMetrics({
                    avgTicketCents: simDynamicCents,
                    operatingModel: whatIfModel,
                    nicheSlug: activeStudy.niche_slug,
                    estimatedRentCents: Math.round(simRentBrl * 100),
                    cmvPct:
                      Number.isFinite(parsedCmv) && parsedCmv > 0
                        ? Math.min(0.85, Math.max(0.05, parsedCmv / 100))
                        : undefined,
                    projectedMonthlyOrders: activeStudy.simlab_synthesis.estimatedMonthlyOrders,
                  });
                  return (
                    <div className="p-3 rounded-xl bg-muted/40 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <Label htmlFor="whatif-ticket" className="text-xs text-muted-foreground">
                            Ticket (R$)
                          </Label>
                          <Input
                            id="whatif-ticket"
                            type="number"
                            min={5}
                            value={whatIfTicket}
                            onChange={(e) => setWhatIfTicket(e.target.value)}
                            className="h-11 min-h-11 text-sm font-mono tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="whatif-rent" className="text-xs text-muted-foreground">
                            Aluguel (R$)
                          </Label>
                          <Input
                            id="whatif-rent"
                            type="number"
                            min={0}
                            step={100}
                            value={whatIfRent}
                            onChange={(e) => setWhatIfRent(e.target.value)}
                            className="h-11 min-h-11 text-sm font-mono tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="whatif-cmv" className="text-xs text-muted-foreground">
                            CMV (%)
                          </Label>
                          <Input
                            id="whatif-cmv"
                            type="number"
                            min={5}
                            max={85}
                            value={whatIfCmvPct}
                            onChange={(e) => setWhatIfCmvPct(e.target.value)}
                            className="h-11 min-h-11 text-sm font-mono tabular-nums"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {Object.values(OPERATING_MODEL_PROFILES).map((mode) => (
                          <Button
                            key={mode.id}
                            type="button"
                            variant={whatIfModel === mode.id ? "secondary" : "ghost"}
                            onClick={() => setWhatIfModel(mode.id)}
                            className="h-11 min-h-11 px-2 rounded-lg text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {mode.shortLabel}
                          </Button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                        <span className="text-muted-foreground">
                          PE Real:{" "}
                          <strong className="text-foreground">
                            {simMetrics.realBreakevenOrdersPerMonth} ped.
                          </strong>
                        </span>
                        <span className="text-muted-foreground">
                          Margem:{" "}
                          <strong className="text-foreground">
                            {simMetrics.contributionMarginPct}%
                          </strong>
                        </span>
                        <span className="text-muted-foreground">
                          Payback:{" "}
                          <strong className="text-foreground">
                            {simMetrics.paybackMonths !== null
                              ? `${simMetrics.paybackMonths}m`
                              : "N/A"}
                          </strong>
                        </span>
                        <span className="text-muted-foreground">
                          VPL 24m:{" "}
                          <strong
                            className={
                              simMetrics.npv24MonthsCents > 0
                                ? "text-primary"
                                : "text-destructive"
                            }
                          >
                            {formatBrlFromCents(simMetrics.npv24MonthsCents)}
                          </strong>
                        </span>
                      </div>
                      {onApplyScenario && (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() =>
                            onApplyScenario(whatIfTicket, whatIfRent, {
                              operatingModel: whatIfModel,
                              cmvPct: whatIfCmvPct,
                            })
                          }
                          className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Aplicar cenário
                        </Button>
                      )}
                    </div>
                  );
                })()}

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowWhatIf((prev) => !prev)}
                    className="flex-1 h-11 min-h-11 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showWhatIf ? "Fechar simulador" : "Simular cenário"}
                  </Button>
                  {onQuickEditCurrent && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={onQuickEditCurrent}
                      className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Editar tudo
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Sub-etapa 3: Concorrentes e Âncoras */}
            {resultStep === "competitors" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted/40">
                  <Button
                    type="button"
                    variant={poiFilter === "competitors" ? "secondary" : "ghost"}
                    onClick={() => setPoiFilter("competitors")}
                    className="h-11 min-h-11 px-2 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Store className="size-3 shrink-0" />
                    <span>Concorrentes ({activeStudy.comperator_matrix.length})</span>
                  </Button>
                  <Button
                    type="button"
                    variant={poiFilter === "anchors" ? "secondary" : "ghost"}
                    onClick={() => setPoiFilter("anchors")}
                    className="h-11 min-h-11 px-2 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Building2 className="size-3 shrink-0" />
                    <span>Âncoras ({activeStudy.urban_anchors.length})</span>
                  </Button>
                </div>

                {poiFilter === "competitors" ? (
                  activeStudy.comperator_matrix.length === 0 ? (
                    <div className="py-6 text-center space-y-2">
                      <Store className="size-6 mx-auto text-muted-foreground" />
                      <p className="text-xs text-muted-foreground">
                        Nenhum concorrente mapeado neste raio.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-border/50">
                      {activeStudy.comperator_matrix.map((comp) => {
                        const poiMatch = activeStudy.discovered_competitors.find(
                          (p) => p.id === comp.id,
                        );
                        const audit = webAudits[comp.id];
                        const safeHref =
                          comp.website && /^https?:\/\//i.test(comp.website)
                            ? comp.website
                            : comp.sourceUrl && /^https?:\/\//i.test(comp.sourceUrl)
                              ? comp.sourceUrl
                              : null;
                        const isPromoted = Boolean(promotedCompetitorIds[comp.id]);
                        return (
                          <div key={comp.id} className="py-3 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (poiMatch) onFocusPoi(poiMatch);
                                }}
                                className="text-left min-w-0 flex-1 rounded-lg p-1 hover:bg-muted/50 transition-colors duration-200 motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <span className="text-xs font-semibold text-foreground block break-words">
                                  {comp.name}
                                </span>
                                <span className="text-xs text-muted-foreground font-mono tabular-nums block">
                                  {comp.distanceKm.toFixed(2)} km · {comp.sourceLabel || comp.source}
                                  {comp.estimatedTicketCents
                                    ? ` · ${formatBrlFromCents(comp.estimatedTicketCents)}`
                                    : ""}
                                </span>
                                {comp.cnpj && (
                                  <span className="text-xs text-muted-foreground font-mono tabular-nums block">
                                    CNPJ {comp.cnpj}
                                  </span>
                                )}
                                {poiMatch?.openingHours && (
                                  <span className="text-xs text-muted-foreground block">
                                    {poiMatch.openingHours}
                                  </span>
                                )}
                              </button>

                              <div className="flex items-center gap-1 shrink-0">
                                {safeHref && (
                                  <Button
                                    asChild
                                    variant="ghost"
                                    className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <a
                                      href={safeHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`Abrir fonte de ${comp.name}`}
                                    >
                                      <ExternalLink className="size-4" />
                                    </a>
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="outline"
                                  disabled={inspectingPoiId === comp.id || !poiMatch}
                                  onClick={() => {
                                    if (poiMatch) onInspectCompetitor(poiMatch);
                                  }}
                                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  {inspectingPoiId === comp.id ? "Auditando..." : "Auditar"}
                                </Button>
                              </div>
                            </div>

                            {onPromoteToRadar && (
                              <div className="flex items-center justify-end">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  disabled={promotingCompetitorId === comp.id || isPromoted}
                                  onClick={() => onPromoteToRadar(comp)}
                                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  {isPromoted ? (
                                    <Check className="size-3 shrink-0" />
                                  ) : (
                                    <Plus className="size-3 shrink-0" />
                                  )}
                                  <span>
                                    {promotingCompetitorId === comp.id
                                      ? "Salvando..."
                                      : isPromoted
                                        ? "No Radar"
                                        : "Monitorar"}
                                  </span>
                                </Button>
                              </div>
                            )}

                            {audit && (
                              <div className="p-2 rounded-lg bg-muted/40 text-xs space-y-1">
                                {audit.channelsDetected.length > 0 && (
                                  <div className="text-muted-foreground">
                                    Canais: {audit.channelsDetected.join(", ")}
                                  </div>
                                )}
                                {audit.publicPriceRange && (
                                  <div className="font-mono text-foreground">
                                    Faixa: {audit.publicPriceRange}
                                  </div>
                                )}
                                {audit.strategicWeaknessToExploit && (
                                  <p className="text-foreground">
                                    {audit.strategicWeaknessToExploit}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : activeStudy.urban_anchors.length === 0 ? (
                  <div className="py-6 text-center space-y-2">
                    <Building2 className="size-6 mx-auto text-muted-foreground" />
                    <p className="text-xs text-muted-foreground">
                      Nenhuma âncora urbana mapeada neste raio.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-border/50">
                    {activeStudy.urban_anchors.map((anc) => (
                      <button
                        key={anc.id}
                        type="button"
                        onClick={() => onFocusPoi(anc)}
                        className="w-full text-left py-3 px-1 rounded-lg hover:bg-muted/50 transition-colors duration-200 motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="text-xs font-semibold text-foreground block break-words">
                          {anc.name}
                        </span>
                        <span className="text-xs text-muted-foreground block">
                          {anc.category}
                          {anc.address ? ` · ${anc.address}` : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Sub-etapa 4: Plano */}
            {resultStep === "plan" && (
              <div className="space-y-4">
                <p className="text-xs text-foreground leading-relaxed">
                  {activeStudy.executive_summary}
                </p>

                {activeStudy.tactical_recommendations &&
                  activeStudy.tactical_recommendations.length > 0 && (
                    <div className="divide-y divide-border/50">
                      {activeStudy.tactical_recommendations.map((rec, idx) => (
                        <div key={idx} className="py-2 text-xs text-muted-foreground">
                          <span className="font-mono font-semibold text-primary mr-2">
                            0{idx + 1}.
                          </span>
                          <span className="text-foreground">{rec}</span>
                        </div>
                      ))}
                    </div>
                  )}

                {activeStudy.innovation_experience?.errcMatrix && (
                  <div className="pt-2 border-t border-border/50 space-y-1 text-xs">
                    <span className="font-semibold text-foreground block">
                      Oceano Azul (Elevar & Criar)
                    </span>
                    <p className="text-muted-foreground">
                      + Elevar: {activeStudy.innovation_experience.errcMatrix.raise[0]}
                    </p>
                    <p className="text-muted-foreground">
                      + Criar: {activeStudy.innovation_experience.errcMatrix.create[0]}
                    </p>
                  </div>
                )}

                {onAskAdvisor && (
                  <div className="pt-3 border-t border-border/60 space-y-2">
                    <Label htmlFor="viability-advisor-input" className="text-xs font-semibold text-foreground block">
                      Consultar estrategista
                    </Label>
                    <div className="flex flex-wrap gap-1">
                      {[
                        "Como reduzir o equilíbrio?",
                        "Como vencer concorrentes?",
                        "Plano de 30 dias",
                      ].map((prompt) => (
                        <Button
                          key={prompt}
                          type="button"
                          variant="ghost"
                          disabled={isAskingAdvisor}
                          onClick={() => void submitAdvisorQuestion(prompt)}
                          className="h-11 min-h-11 px-2 rounded-lg text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {prompt}
                        </Button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        id="viability-advisor-input"
                        value={advisorQuestion}
                        onChange={(e) => setAdvisorQuestion(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void submitAdvisorQuestion(advisorQuestion);
                          }
                        }}
                        placeholder="Pergunte sobre margem, preço ou local..."
                        className="h-11 min-h-11 text-sm"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={isAskingAdvisor || advisorQuestion.trim().length < 3}
                        onClick={() => void submitAdvisorQuestion(advisorQuestion)}
                        className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isAskingAdvisor ? "Analisando..." : "Perguntar"}
                      </Button>
                    </div>
                    {advisorAnswer && (
                      <div className="p-3 rounded-xl bg-muted/40 text-xs text-foreground leading-relaxed">
                        {advisorAnswer}
                      </div>
                    )}
                    {activeStudy.advisor_history &&
                      activeStudy.advisor_history.length > 1 && (
                        <div className="space-y-2 pt-1">
                          {activeStudy.advisor_history
                            .slice(-4, -1)
                            .reverse()
                            .map((turn, idx) => (
                              <div
                                key={`${turn.askedAt}-${idx}`}
                                className="p-2 rounded-lg bg-muted/20 text-xs space-y-1"
                              >
                                <span className="font-semibold text-muted-foreground block">
                                  {turn.question}
                                </span>
                                <span className="text-foreground block leading-relaxed">
                                  {turn.answer}
                                </span>
                              </div>
                            ))}
                        </div>
                      )}
                  </div>
                )}

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenDossier("canvas")}
                  className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Editar plano
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rodapé de Ações do Resultado */}
      {stage === "result" && activeStudy && (
        <div className="px-4 py-3 border-t border-border/60 flex items-center gap-2 shrink-0 bg-card">
          <Button
            type="button"
            variant="outline"
            onClick={() => onStageChange("input")}
            className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RotateCcw className="size-4" />
            <span>Novo ponto</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenDossier("overview")}
            className="flex-1 h-11 min-h-11 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
          >
            Abrir dossiê
          </Button>
        </div>
      )}
    </aside>
  );
}
