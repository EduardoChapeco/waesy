import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Download, Loader2, Save, Share2, Users } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney as formatBrlFromCents } from "@/lib/money";
import type {
  ViabilityBusinessModelCanvas,
  ViabilityStudyDTO,
  ViabilitySwotMatrix,
} from "@/services/geomarketing-cortex.functions";

const BMC_BLOCKS: Array<{
  key: keyof ViabilityBusinessModelCanvas;
  label: string;
  subtitle: string;
}> = [
  { key: "key_partners", label: "1. Parceiros-Chave", subtitle: "Alianças, logística e fornecedores" },
  { key: "key_activities", label: "2. Atividades-Chave", subtitle: "Processos essenciais de execução" },
  { key: "key_resources", label: "3. Recursos-Chave", subtitle: "Ativos físicos, digitais e equipe" },
  { key: "value_propositions", label: "4. Proposta de Valor", subtitle: "Diferencial competitivo central" },
  { key: "customer_relationships", label: "5. Relacionamento", subtitle: "Retenção, fidelidade e suporte" },
  { key: "channels", label: "6. Canais de Aquisição", subtitle: "Vitrine, tráfego de rua e delivery" },
  { key: "customer_segments", label: "7. Segmentos de Clientes", subtitle: "Público-alvo na isócrona local" },
  { key: "cost_structure", label: "8. Estrutura de Custos", subtitle: "Ocupação, CMV e taxas operacionais" },
  { key: "revenue_streams", label: "9. Fontes de Receita", subtitle: "Ticket base, combos e recorrência" },
];

export type DossierTab = "overview" | "clients" | "canvas" | "compare";

export interface ViabilityDossierSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeTab: DossierTab;
  onActiveTabChange: (tab: DossierTab) => void;
  study: ViabilityStudyDTO | null;
  allStudies?: ViabilityStudyDTO[];
  editableSummary: string;
  onEditableSummaryChange: (value: string) => void;
  editableBmc: ViabilityBusinessModelCanvas | null;
  onEditableBmcChange: (bmc: ViabilityBusinessModelCanvas) => void;
  editableSwot: ViabilitySwotMatrix | null;
  onEditableSwotChange: (swot: ViabilitySwotMatrix) => void;
  onSaveCanvasAndSwot: () => void;
  isSavingCanvas: boolean;
  hasUnsavedChanges?: boolean;
  onExportPdf: () => void;
  isExportingPdf: boolean;
  onShareWhatsApp: () => void;
}

export function ViabilityDossierSheet({
  open,
  onOpenChange,
  activeTab,
  onActiveTabChange,
  study,
  allStudies = [],
  editableSummary,
  onEditableSummaryChange,
  editableBmc,
  onEditableBmcChange,
  editableSwot,
  onEditableSwotChange,
  onSaveCanvasAndSwot,
  isSavingCanvas,
  hasUnsavedChanges = false,
  onExportPdf,
  isExportingPdf,
  onShareWhatsApp,
}: ViabilityDossierSheetProps) {
  const [compareStudyId, setCompareStudyId] = useState<string>("");
  if (!study) return null;

  const comparableStudies = allStudies.filter((s) => s.id !== study.id);
  const compareTarget =
    comparableStudies.find((s) => s.id === compareStudyId) || comparableStudies[0] || null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="dossier" className="flex flex-col p-0 overflow-hidden">
        <SheetHeader className="px-6 py-5 border-b border-border/60 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                study.verdict === "GO"
                  ? "secondary"
                  : study.verdict === "PIVOT"
                    ? "outline"
                    : "destructive"
              }
              className="text-xs font-semibold tabular-nums"
            >
              {study.verdict} · {study.viability_score}/100
            </Badge>
            <span className="text-xs text-muted-foreground font-mono">
              Raio {study.radius_km} km
            </span>
          </div>
          <SheetTitle className="text-lg font-semibold text-foreground">
            Dossiê de Viabilidade
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            {study.business_name} · {study.target_address}, {study.city}/{study.state}
          </SheetDescription>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isExportingPdf}
              onClick={onExportPdf}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isExportingPdf ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Download className="size-4" />
              )}
              <span>{isExportingPdf ? "Gerando..." : "Exportar PDF"}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={onShareWhatsApp}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Share2 className="size-4" />
              <span>Enviar WhatsApp</span>
            </Button>

            {study.report_pdf_url && (
              <Button
                asChild
                variant="ghost"
                className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <a href={study.report_pdf_url} target="_blank" rel="noopener noreferrer">
                  <span>Abrir salvo</span>
                </a>
              </Button>
            )}

            {activeTab === "canvas" && (
              <Button
                type="button"
                variant="default"
                disabled={isSavingCanvas}
                onClick={onSaveCanvasAndSwot}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isSavingCanvas ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Save className="size-4" />
                )}
                <span>
                  {isSavingCanvas
                    ? "Salvando..."
                    : hasUnsavedChanges
                      ? "Salvar alterações"
                      : "Salvar plano"}
                </span>
              </Button>
            )}
          </div>
        </SheetHeader>

        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-waesy px-6 py-5">
          <div id="waesy-viability-executive-dossier" className="space-y-6">
            <Tabs
              value={activeTab}
              onValueChange={(val) => onActiveTabChange(val as DossierTab)}
              className="space-y-6"
            >
              <TabsList className="w-full justify-start">
                <TabsTrigger value="overview" className="text-xs font-semibold">
                  Visão Geral
                </TabsTrigger>
                <TabsTrigger value="clients" className="text-xs font-semibold">
                  Clientes
                </TabsTrigger>
                <TabsTrigger value="canvas" className="text-xs font-semibold">
                  Canvas & SWOT
                </TabsTrigger>
                {comparableStudies.length > 0 && (
                  <TabsTrigger value="compare" className="text-xs font-semibold">
                    Comparar A/B
                  </TabsTrigger>
                )}
              </TabsList>

              {/* ── ABA 1: VISÃO GERAL ── */}
              <TabsContent value="overview" className="space-y-6">
                <section className="space-y-2 pb-4 border-b border-border/60">
                  <h3 className="text-sm font-semibold text-foreground">Resumo Executivo</h3>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    {editableSummary || study.executive_summary}
                  </p>
                </section>

                {/* Indicadores Territoriais IBGE */}
                <section className="space-y-3 pb-4 border-b border-border/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      Indicadores Demográficos e Mercado
                    </h3>
                    <span className="text-xs text-muted-foreground">
                      {study.ibge_source || "IBGE Censo 2022 & SIDRA"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                      <span className="text-xs text-muted-foreground block">
                        População IBGE{study.ibge_population_year ? ` (${study.ibge_population_year})` : ""}
                      </span>
                      <span className="text-base font-semibold font-mono tabular-nums text-foreground">
                        {study.ibge_population > 0
                          ? study.ibge_population.toLocaleString("pt-BR")
                          : "Indisponível"}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                      <span className="text-xs text-muted-foreground block">
                        PIB Municipal{study.ibge_gdp_year ? ` (${study.ibge_gdp_year})` : ""}
                      </span>
                      <span className="text-base font-semibold font-mono tabular-nums text-foreground">
                        {typeof study.ibge_gdp_thousand_brl === "number" &&
                        study.ibge_gdp_thousand_brl > 0
                          ? `R$ ${(study.ibge_gdp_thousand_brl / 1000).toFixed(1)} mi`
                          : "Indisponível"}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                      <span className="text-xs text-muted-foreground block">Renda per capita</span>
                      <span className="text-base font-semibold font-mono tabular-nums text-foreground">
                        {study.ibge_per_capita_income_brl > 0
                          ? `R$ ${study.ibge_per_capita_income_brl.toLocaleString("pt-BR")}/mês`
                          : "Indisponível"}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                      <span className="text-xs text-muted-foreground block">SOM mensal</span>
                      <span className="text-base font-semibold font-mono tabular-nums text-primary">
                        {study.som_monthly_cents > 0
                          ? formatBrlFromCents(study.som_monthly_cents)
                          : "Indisponível"}
                      </span>
                    </div>
                  </div>
                  {(typeof study.ibge_density_hab_km2 === "number" ||
                    typeof study.ibge_area_km2 === "number") && (
                    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground font-mono tabular-nums">
                      {typeof study.ibge_density_hab_km2 === "number" && (
                        <span>Densidade: {study.ibge_density_hab_km2.toLocaleString("pt-BR")} hab/km²</span>
                      )}
                      {typeof study.ibge_area_km2 === "number" && (
                        <span>Área territorial: {study.ibge_area_km2.toLocaleString("pt-BR")} km²</span>
                      )}
                      <span>
                        Preço ótimo: {formatBrlFromCents(study.cortex_dynamic_price_cents)}
                      </span>
                      {study.ibge_cempre?.activeCompanies && (
                        <span>
                          CEMPRE: {study.ibge_cempre.activeCompanies.toLocaleString("pt-BR")} empresas
                          {study.ibge_cempre.salariedStaff
                            ? ` (${study.ibge_cempre.salariedStaff.toLocaleString("pt-BR")} assalariados)`
                            : ""}
                        </span>
                      )}
                      {study.platform_demand_telemetry && (
                        <span>
                          Loja (30d): {study.platform_demand_telemetry.storeOrdersLast30d} ped. ·{" "}
                          {study.platform_demand_telemetry.storeLeadsLast30d} leads
                        </span>
                      )}
                      {study.data_completeness && (
                        <span>
                          Completude: {study.data_completeness.scorePct}% ({study.data_completeness.level})
                        </span>
                      )}
                    </div>
                  )}

                  {(study.ibge_microregion || study.ibge_macroregion) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      {study.ibge_microregion && (
                        <div className="p-3 rounded-xl bg-muted/30 space-y-1">
                          <span className="text-xs font-semibold text-foreground block">
                            Microrregião (Região Imediata)
                          </span>
                          <p className="text-xs text-foreground font-medium">
                            {study.ibge_microregion.immediateRegionName}
                          </p>
                          <p className="text-xs text-muted-foreground font-mono tabular-nums">
                            {study.ibge_microregion.populationFormatted} hab. ·{" "}
                            {study.ibge_microregion.municipalitiesCount} municípios
                          </p>
                          {study.ibge_microregion.neighboringCities?.length > 0 && (
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              Polos próximos:{" "}
                              {study.ibge_microregion.neighboringCities.slice(0, 5).join(", ")}
                            </p>
                          )}
                        </div>
                      )}

                      {study.ibge_macroregion && (
                        <div className="p-3 rounded-xl bg-muted/30 space-y-1">
                          <span className="text-xs font-semibold text-foreground block">
                            Macrorregião (Região Intermediária)
                          </span>
                          <p className="text-xs text-foreground font-medium">
                            {study.ibge_macroregion.intermediateRegionName}
                          </p>
                          {study.ibge_macroregion.mesoregionName && (
                            <p className="text-xs text-muted-foreground">
                              Mesorregião: {study.ibge_macroregion.mesoregionName}
                            </p>
                          )}
                          {study.geocode_source && (
                            <p className="text-xs text-muted-foreground font-mono">
                              Geocodificação: {study.geocode_source}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {study.financial_viability && (
                    <div className="pt-3 border-t border-border/50 space-y-2">
                      <span className="text-xs font-semibold text-foreground block">
                        Unit Economics & Retorno Financeiro ({study.operating_model || "hibrido"})
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                          <span className="text-xs text-muted-foreground block">
                            Margem Contribuição
                          </span>
                          <span className="text-sm font-semibold font-mono tabular-nums text-foreground">
                            {formatBrlFromCents(
                              study.financial_viability.contributionMarginCents,
                            )}{" "}
                            ({study.financial_viability.contributionMarginPct}%)
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                          <span className="text-xs text-muted-foreground block">
                            Equilíbrio Contábil
                          </span>
                          <span className="text-sm font-semibold font-mono tabular-nums text-foreground">
                            {study.financial_viability.realBreakevenOrdersPerMonth} ped./mês
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                          <span className="text-xs text-muted-foreground block">
                            VPL 24m (SELIC {study.financial_viability.selicMonthlyDiscountRatePct}% a.m.)
                          </span>
                          <span className="text-sm font-semibold font-mono tabular-nums text-primary">
                            {formatBrlFromCents(study.financial_viability.npv24MonthsCents)}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                          <span className="text-xs text-muted-foreground block">
                            Retorno do Investimento
                          </span>
                          <span className="text-sm font-semibold font-mono tabular-nums text-foreground">
                            {study.financial_viability.paybackMonths !== null
                              ? `${study.financial_viability.paybackMonths} meses`
                              : "N/A"}{" "}
                            · {study.financial_viability.ltvToCacRatio}x
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {(study.neighborhood_flow || study.innovation_experience) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      {study.neighborhood_flow && (
                        <div className="p-3 rounded-xl bg-muted/30 space-y-1">
                          <span className="text-xs font-semibold text-foreground block">
                            Fluxo Urbano do Bairro (OSM)
                          </span>
                          <p className="text-xs text-foreground font-medium">
                            {study.neighborhood_flow.zoneVocationLabel}
                          </p>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {study.neighborhood_flow.diagnosis}
                          </p>
                        </div>
                      )}
                      {study.innovation_experience && (
                        <div className="p-3 rounded-xl bg-muted/30 space-y-1">
                          <span className="text-xs font-semibold text-foreground block">
                            Inovação & Oceano Azul (ERRC)
                          </span>
                          <p className="text-xs text-muted-foreground font-mono tabular-nums">
                            Inovação {study.innovation_experience.innovationPotentialScore}/100 ·
                            Atrito digital concorrentes{" "}
                            {study.innovation_experience.competitorDigitalFrictionPct}%
                          </p>
                          <p className="text-xs text-foreground">
                            Elevar: {study.innovation_experience.errcMatrix.raise[0]}
                          </p>
                          <p className="text-xs text-foreground">
                            Criar: {study.innovation_experience.errcMatrix.create[0]}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Indicadores Macroeconômicos (Banco Central) */}
                {study.macro_indicators && study.macro_indicators.length > 0 && (
                  <section className="space-y-3 pb-4 border-b border-border/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">
                        Indicadores Macroeconômicos (BCB)
                      </h3>
                      <span className="text-xs text-muted-foreground">
                        Banco Central Olinda / SGS
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {study.macro_indicators.map((ind) => (
                        <div key={ind.name} className="p-3 rounded-xl bg-muted/30 space-y-1">
                          <span className="text-xs text-muted-foreground block">{ind.name}</span>
                          <span className="text-base font-semibold font-mono tabular-nums text-foreground block">
                            {ind.unit === "BRL"
                              ? `R$ ${ind.value.toFixed(2)}`
                              : `${ind.value.toFixed(2)} ${ind.unit}`}
                          </span>
                          <span className="text-xs text-muted-foreground font-mono block">
                            Ref.: {ind.referenceDate}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Perfil Fiscal CNPJ (Receita Federal / BrasilAPI) */}
                {study.company_cnpj_profile && (
                  <section className="space-y-3 pb-4 border-b border-border/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">
                        Perfil Fiscal (Receita Federal)
                      </h3>
                      <span className="text-xs text-muted-foreground">
                        {study.company_cnpj_profile.source}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-muted/30 space-y-1 text-xs">
                      <p className="font-semibold text-foreground">
                        {study.company_cnpj_profile.razaoSocial}
                      </p>
                      <p className="font-mono text-muted-foreground tabular-nums">
                        CNPJ: {study.company_cnpj_profile.cnpj}
                        {study.company_cnpj_profile.porte
                          ? ` · Porte: ${study.company_cnpj_profile.porte}`
                          : ""}
                      </p>
                      {study.company_cnpj_profile.cnaeDescription && (
                        <p className="text-muted-foreground">
                          CNAE: {study.company_cnpj_profile.cnaeCode} —{" "}
                          {study.company_cnpj_profile.cnaeDescription}
                        </p>
                      )}
                      {typeof study.company_cnpj_profile.capitalSocial === "number" &&
                        study.company_cnpj_profile.capitalSocial > 0 && (
                          <p className="font-mono text-muted-foreground tabular-nums">
                            Capital social:{" "}
                            {formatBrlFromCents(
                              Math.round(study.company_cnpj_profile.capitalSocial * 100),
                            )}
                          </p>
                        )}
                    </div>
                  </section>
                )}

                {/* Fontes e Auditoria de Dados Reais */}
                {study.data_sources && study.data_sources.length > 0 && (
                  <section className="space-y-3 pb-4 border-b border-border/60">
                    <h3 className="text-sm font-semibold text-foreground">
                      Fontes e Auditoria de Dados
                    </h3>
                    <div className="divide-y divide-border/50">
                      {study.data_sources.map((src) => (
                        <div
                          key={src.id}
                          className="py-2 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1 min-w-0">
                            <span className="font-semibold text-foreground block">
                              {src.label}
                            </span>
                            <span className="text-muted-foreground block break-words">
                              {src.detail}
                            </span>
                          </div>
                          <Badge
                            variant={
                              src.status === "verified"
                                ? "secondary"
                                : src.status === "partial"
                                  ? "outline"
                                  : "destructive"
                            }
                            className="text-xs shrink-0"
                          >
                            {src.status === "verified"
                              ? "Verificado"
                              : src.status === "partial"
                                ? "Parcial"
                                : "Indisponível"}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 5 Forças de Porter */}
                {study.porter_five_forces && (
                  <section className="space-y-3 pb-4 border-b border-border/60">
                    <h3 className="text-sm font-semibold text-foreground">
                      5 Forças de Porter
                    </h3>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      {[
                        {
                          label: "1. Rivalidade Local",
                          item: study.porter_five_forces.rivalry_among_competitors,
                        },
                        {
                          label: "2. Poder dos Clientes",
                          item: study.porter_five_forces.buyer_bargaining_power,
                        },
                        {
                          label: "3. Poder de Fornecedores",
                          item: study.porter_five_forces.supplier_bargaining_power,
                        },
                        {
                          label: "4. Novos Entrantes",
                          item: study.porter_five_forces.threat_of_new_entrants,
                        },
                        {
                          label: "5. Produtos Substitutos",
                          item: study.porter_five_forces.threat_of_substitutes,
                        },
                      ].map((force) => (
                        <div key={force.label} className="p-3 rounded-xl bg-muted/30 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-foreground">
                              {force.label}
                            </span>
                            <Badge variant="outline" className="text-xs font-mono tabular-nums">
                              {force.item.level} ({force.item.score})
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {force.item.diagnosis}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Direcionadores de Posicionamento */}
                {study.sexy_canvas && (
                  <section className="space-y-3 pb-4 border-b border-border/60">
                    <h3 className="text-sm font-semibold text-foreground">
                      Direcionadores de Posicionamento
                    </h3>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-muted/30 space-y-1">
                        <span className="font-semibold text-foreground block">Desejo e Status</span>
                        <p className="text-muted-foreground">{study.sexy_canvas.lust_desire}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-muted/30 space-y-1">
                        <span className="font-semibold text-foreground block">Zero Fricção</span>
                        <p className="text-muted-foreground">{study.sexy_canvas.sloth_convenience}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-muted/30 space-y-1">
                        <span className="font-semibold text-foreground block">Pertencimento</span>
                        <p className="text-muted-foreground">{study.sexy_canvas.pride_belonging}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-muted/30 space-y-1">
                        <span className="font-semibold text-foreground block">Vantagem Percebida</span>
                        <p className="text-muted-foreground">{study.sexy_canvas.greed_advantage}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-muted/30 space-y-1 lg:col-span-2">
                        <span className="font-semibold text-foreground block">Segurança e Confiança</span>
                        <p className="text-muted-foreground">{study.sexy_canvas.security_trust}</p>
                      </div>
                    </div>
                  </section>
                )}

                {/* Recomendações Táticas */}
                {study.tactical_recommendations && study.tactical_recommendations.length > 0 && (
                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      Recomendações Táticas Imediatas
                    </h3>
                    <div className="divide-y divide-border/50">
                      {study.tactical_recommendations.map((rec, idx) => (
                        <div key={idx} className="py-3 flex items-start gap-3 text-xs">
                          <span className="font-mono font-semibold text-primary shrink-0">
                            0{idx + 1}
                          </span>
                          <p className="text-foreground leading-relaxed">{rec}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </TabsContent>

              {/* ── ABA 2: OPINIÃO DOS CLIENTES (SIMLAB) ── */}
              <TabsContent value="clients" className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/60">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Simulação de Mercado
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Arquétipos comportamentais simulados ({study.simlab_synthesis.sampleSize} perfis) calibrados sobre a renda de {study.simlab_synthesis.municipalityPreset}.
                    </p>
                  </div>
                  <Button
                    asChild
                    variant="outline"
                    className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Link to="/workspace/simlab/focus-group">
                      <Users className="size-4 text-primary" />
                      <span>Abrir Focus-Group</span>
                    </Link>
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                    <span className="text-xs text-muted-foreground block">Aprovação base</span>
                    <span className="text-base font-semibold font-mono tabular-nums text-foreground">
                      {study.simlab_synthesis.basePriceApprovalRatePct}%
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                    <span className="text-xs text-muted-foreground block">Aprovação ótimo</span>
                    <span className="text-base font-semibold font-mono tabular-nums text-primary">
                      {study.simlab_synthesis.dynamicPriceApprovalRatePct}%
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-muted/40 space-y-1">
                    <span className="text-xs text-muted-foreground block">Pedidos/mês estimados</span>
                    <span className="text-base font-semibold font-mono tabular-nums text-foreground">
                      {study.simlab_synthesis.estimatedMonthlyOrders}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {(study.simlab_synthesis.personaVerbatims || []).map((pv, idx) => (
                    <div key={idx} className="p-4 rounded-xl bg-muted/30 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground break-words">
                          {pv.personaName}
                        </span>
                        <Badge variant="outline" className="text-xs shrink-0">
                          Classe {pv.socialClass}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-mono tabular-nums">
                        <span>{pv.neighborhood}</span>
                        <span>Interesse: {pv.choiceProbabilityPct}%</span>
                      </div>
                      <p className="text-xs text-foreground leading-relaxed break-words">
                        &ldquo;{pv.verbatim}&rdquo;
                      </p>
                    </div>
                  ))}
                </div>
              </TabsContent>

              {/* ── ABA 3: CANVAS & SWOT EDITÁVEIS ── */}
              <TabsContent value="canvas" className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="dossier-summary-input" className="text-xs font-semibold text-foreground">
                    Resumo do Negócio
                  </Label>
                  <Textarea
                    id="dossier-summary-input"
                    rows={3}
                    value={editableSummary}
                    onChange={(e) => onEditableSummaryChange(e.target.value)}
                    className="text-xs sm:text-sm"
                  />
                </div>

                {editableBmc && (
                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      Business Model Canvas
                    </h3>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      {BMC_BLOCKS.map((block) => {
                        const currentList = editableBmc[block.key] || [];
                        return (
                          <div key={block.key} className="p-3 rounded-xl bg-muted/30 space-y-2">
                            <div>
                              <span className="text-xs font-semibold text-foreground block">
                                {block.label}
                              </span>
                              <span className="text-xs text-muted-foreground block">
                                {block.subtitle}
                              </span>
                            </div>
                            <Textarea
                              rows={3}
                              value={currentList.join("\n")}
                              onChange={(e) => {
                                const lines = e.target.value
                                  .split("\n")
                                  .map((l) => l.trim())
                                  .filter(Boolean);
                                onEditableBmcChange({ ...editableBmc, [block.key]: lines });
                              }}
                              className="text-xs bg-background"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {editableSwot && (
                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold text-foreground">Matriz SWOT</h3>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-muted/30 space-y-2">
                        <span className="text-xs font-semibold text-foreground block">
                          Pontos Fortes
                        </span>
                        <Textarea
                          rows={4}
                          value={(editableSwot.strengths || []).join("\n")}
                          onChange={(e) =>
                            onEditableSwotChange({
                              ...editableSwot,
                              strengths: e.target.value
                                .split("\n")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="text-xs bg-background"
                        />
                      </div>

                      <div className="p-3 rounded-xl bg-warning/10 space-y-2">
                        <span className="text-xs font-semibold text-warning-strong block">
                          Pontos a Melhorar
                        </span>
                        <Textarea
                          rows={4}
                          value={(editableSwot.weaknesses || []).join("\n")}
                          onChange={(e) =>
                            onEditableSwotChange({
                              ...editableSwot,
                              weaknesses: e.target.value
                                .split("\n")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="text-xs bg-background"
                        />
                      </div>

                      <div className="p-3 rounded-xl bg-primary/10 space-y-2">
                        <span className="text-xs font-semibold text-primary block">
                          Oportunidades
                        </span>
                        <Textarea
                          rows={4}
                          value={(editableSwot.opportunities || []).join("\n")}
                          onChange={(e) =>
                            onEditableSwotChange({
                              ...editableSwot,
                              opportunities: e.target.value
                                .split("\n")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="text-xs bg-background"
                        />
                      </div>

                      <div className="p-3 rounded-xl bg-destructive/10 space-y-2">
                        <span className="text-xs font-semibold text-destructive block">
                          Riscos e Desafios
                        </span>
                        <Textarea
                          rows={4}
                          value={(editableSwot.threats || []).join("\n")}
                          onChange={(e) =>
                            onEditableSwotChange({
                              ...editableSwot,
                              threats: e.target.value
                                .split("\n")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="text-xs bg-background"
                        />
                      </div>
                    </div>
                  </section>
                )}
              </TabsContent>

              {/* ── ABA 4: COMPARADOR DE PONTOS A vs B ── */}
              {comparableStudies.length > 0 && compareTarget && (
                <TabsContent value="compare" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Comparando: {study.target_address} vs {compareTarget.target_address}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {comparableStudies.slice(0, 4).map((cand) => (
                        <Button
                          key={cand.id}
                          type="button"
                          variant={compareTarget.id === cand.id ? "secondary" : "ghost"}
                          onClick={() => setCompareStudyId(cand.id)}
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {cand.city} ({cand.viability_score})
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="w-full overflow-x-auto" data-scroll-context="table">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-border text-left text-muted-foreground">
                          <th className="py-2 pr-3 font-medium">Indicador</th>
                          <th className="py-2 px-3 font-medium text-foreground">
                            Ponto A ({study.city})
                          </th>
                          <th className="py-2 pl-3 font-medium text-foreground">
                            Ponto B ({compareTarget.city})
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50 font-mono tabular-nums">
                        <tr>
                          <td className="py-2 pr-3 font-sans text-muted-foreground">Score / Veredito</td>
                          <td className="py-2 px-3 text-foreground font-semibold">
                            {study.viability_score}/100 ({study.verdict})
                          </td>
                          <td className="py-2 pl-3 text-foreground">
                            {compareTarget.viability_score}/100 ({compareTarget.verdict})
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-3 font-sans text-muted-foreground">SOM Mensal</td>
                          <td className="py-2 px-3 text-primary font-semibold">
                            {formatBrlFromCents(study.som_monthly_cents)}
                          </td>
                          <td className="py-2 pl-3 text-foreground">
                            {formatBrlFromCents(compareTarget.som_monthly_cents)}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-3 font-sans text-muted-foreground">VPL 24m (SELIC)</td>
                          <td className="py-2 px-3 text-foreground">
                            {study.financial_viability
                              ? formatBrlFromCents(study.financial_viability.npv24MonthsCents)
                              : "—"}
                          </td>
                          <td className="py-2 pl-3 text-foreground">
                            {compareTarget.financial_viability
                              ? formatBrlFromCents(
                                  compareTarget.financial_viability.npv24MonthsCents,
                                )
                              : "—"}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-3 font-sans text-muted-foreground">Retorno do Investimento</td>
                          <td className="py-2 px-3 text-foreground">
                            {study.financial_viability?.paybackMonths !== null &&
                            study.financial_viability?.paybackMonths !== undefined
                              ? `${study.financial_viability.paybackMonths}m`
                              : "—"}
                          </td>
                          <td className="py-2 pl-3 text-foreground">
                            {compareTarget.financial_viability?.paybackMonths !== null &&
                            compareTarget.financial_viability?.paybackMonths !== undefined
                              ? `${compareTarget.financial_viability.paybackMonths}m`
                              : "—"}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-3 font-sans text-muted-foreground">Fluxo Pedestre (OSM)</td>
                          <td className="py-2 px-3 text-foreground">
                            {study.neighborhood_flow?.isMapped
                              ? `${study.neighborhood_flow.pedestrianFlowScore}/100`
                              : "—"}
                          </td>
                          <td className="py-2 pl-3 text-foreground">
                            {compareTarget.neighborhood_flow?.isMapped
                              ? `${compareTarget.neighborhood_flow.pedestrianFlowScore}/100`
                              : "—"}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-3 font-sans text-muted-foreground">Concorrentes</td>
                          <td className="py-2 px-3 text-foreground">
                            {study.discovered_competitors.length}
                          </td>
                          <td className="py-2 pl-3 text-foreground">
                            {compareTarget.discovered_competitors.length}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 pr-3 font-sans text-muted-foreground">Participação Estimada</td>
                          <td className="py-2 px-3 text-foreground">
                            {study.huff_capture
                              ? `${study.huff_capture.huffCaptureProbabilityPct}%`
                              : "—"}
                          </td>
                          <td className="py-2 pl-3 text-foreground">
                            {compareTarget.huff_capture
                              ? `${compareTarget.huff_capture.huffCaptureProbabilityPct}%`
                              : "—"}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </TabsContent>
              )}
            </Tabs>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
