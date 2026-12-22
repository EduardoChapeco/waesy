import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  BarChart3,
  Building2,
  DollarSign,
  ExternalLink,
  Eye,
  LayoutGrid,
  Layers,
  Link2,
  List,
  Megaphone,
  MousePointerClick,
  Plus,
  Share2,
  TrendingUp,
} from "lucide-react";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { SponsorFormDialog } from "@/components/marketing/sponsors/SponsorFormDialog";
import { SponsorDossierSheet } from "@/components/marketing/sponsors/SponsorDossierSheet";
import {
  deleteSponsorFullFn,
  getSponsorsSuperPanelFn,
  toggleSponsorActiveFn,
  type SponsorFullDTO,
  type SponsorsSuperPanelSummaryDTO,
} from "@/services/sponsors.functions";
import {
  SPONSOR_CONTRACT_STATUSES,
  SPONSOR_TIERS,
  calculateSponsorRoiMetrics,
  formatCurrencyBRL,
  getContractStatusLabel,
  getTierLabel,
} from "@/lib/sponsors/sponsor-constants";
import { toast } from "sonner";

const EMPTY_SUMMARY: SponsorsSuperPanelSummaryDTO = {
  sponsors: [],
  kpis: {
    totalSponsors: 0,
    activeSponsors: 0,
    totalInvestmentCents: 0,
    totalImpressions: 0,
    totalClicks: 0,
    avgCtrPercent: 0,
    avgCpmBRL: null,
    avgCpcBRL: null,
    totalCreatives: 0,
  },
};

export const Route = createFileRoute("/workspace/marketing/patrocinadores")({
  head: () => ({ meta: [{ title: "Patrocinadores | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const summary = await getSponsorsSuperPanelFn().catch(() => EMPTY_SUMMARY);
      return { summary };
    } catch (err) {
      console.error("[loader:workspace.marketing.patrocinadores] Unhandled loader error:", err);
      return { summary: EMPTY_SUMMARY };
    }
  },
  component: WorkspacePatrocinadoresPage,
});

function WorkspacePatrocinadoresPage() {
  const loaderData = (Route.useLoaderData?.() as { summary?: SponsorsSuperPanelSummaryDTO }) || {};
  const router = useRouter();
  const [summary, setSummary] = useState<SponsorsSuperPanelSummaryDTO>(
    loaderData.summary || EMPTY_SUMMARY,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [tierFilter, setTierFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  const [formOpen, setFormOpen] = useState(false);
  const [editingSponsor, setEditingSponsor] = useState<SponsorFullDTO | null>(null);
  const [dossierSponsorId, setDossierSponsorId] = useState<string | null>(null);
  const [dossierOpen, setDossierOpen] = useState(false);

  const refreshSummary = async () => {
    const updated = await getSponsorsSuperPanelFn().catch(() => EMPTY_SUMMARY);
    setSummary(updated);
  };

  const filteredSponsors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.sponsors.filter((sp) => {
      if (tierFilter !== "all" && sp.tier !== tierFilter) return false;
      if (statusFilter === "active" && !sp.active) return false;
      if (statusFilter === "paused" && sp.active) return false;
      if (
        statusFilter !== "all" &&
        statusFilter !== "active" &&
        statusFilter !== "paused" &&
        sp.contract_status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        sp.name.toLowerCase().includes(q) ||
        (sp.legal_name || "").toLowerCase().includes(q) ||
        (sp.industry_category || "").toLowerCase().includes(q) ||
        (sp.contact_name || "").toLowerCase().includes(q)
      );
    });
  }, [summary.sponsors, searchQuery, tierFilter, statusFilter]);

  const handleOpenCreate = () => {
    setEditingSponsor(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (sp: SponsorFullDTO) => {
    setEditingSponsor(sp);
    setFormOpen(true);
  };

  const handleOpenDossier = (sp: SponsorFullDTO) => {
    setDossierSponsorId(sp.id);
    setDossierOpen(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSponsorFullFn({ data: { id } });
      toast.success("Patrocinador removido com sucesso.");
      if (dossierSponsorId === id) {
        setDossierOpen(false);
        setDossierSponsorId(null);
      }
      await refreshSummary();
    } catch {
      toast.error("Erro ao remover patrocinador.");
    }
  };

  const handleToggleActive = async (sp: SponsorFullDTO) => {
    try {
      await toggleSponsorActiveFn({ data: { id: sp.id, active: !sp.active } });
      toast.success(sp.active ? "Patrocinador pausado." : "Patrocinador reativado na Rede Display.");
      await refreshSummary();
    } catch {
      toast.error("Erro ao alterar status do patrocinador.");
    }
  };

  const handleCopyMagicLink = (token?: string | null) => {
    if (!token) {
      toast.error("Este patrocinador ainda não possui link mágico gerado.");
      return;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const magicUrl = `${origin}/patrocinador/${token}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(magicUrl);
      toast.success("Link mágico copiado para envio ao patrocinador.");
    }
  };

  const { kpis } = summary;

  return (
    <div className="w-full px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        title="Patrocinadores"
        searchPlaceholder="Buscar marca, razão social ou segmento..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        filters={[
          {
            id: "tier",
            label: "Cota",
            value: tierFilter,
            defaultValue: "all",
            options: [
              { label: "Todas as cotas", value: "all" },
              ...SPONSOR_TIERS.map((t) => ({ label: t.label, value: t.value })),
            ],
            onChange: setTierFilter,
          },
          {
            id: "status",
            label: "Status",
            value: statusFilter,
            defaultValue: "all",
            options: [
              { label: "Todos", value: "all" },
              { label: "Ativos na rede", value: "active" },
              { label: "Pausados", value: "paused" },
              ...SPONSOR_CONTRACT_STATUSES.map((s) => ({ label: s.label, value: s.value })),
            ],
            onChange: setStatusFilter,
          },
        ]}
        viewSwitcher={
          <div className="flex items-center gap-1 rounded-lg bg-muted/50 p-1 border border-border/60">
            <Button
              type="button"
              variant={viewMode === "cards" ? "default" : "ghost"}
              size="icon"
              onClick={() => setViewMode("cards")}
              className="size-9 rounded-md"
              aria-label="Visualizar em cards"
            >
              <LayoutGrid className="size-4" />
            </Button>
            <Button
              type="button"
              variant={viewMode === "table" ? "default" : "ghost"}
              size="icon"
              onClick={() => setViewMode("table")}
              className="size-9 rounded-md"
              aria-label="Visualizar em tabela"
            >
              <List className="size-4" />
            </Button>
          </div>
        }
        secondaryActions={[
          {
            label: "Métricas de Anúncios",
            icon: BarChart3,
            onClick: () => router.navigate({ to: "/workspace/marketing/telemetria" }),
          },
        ]}
        primaryAction={{
          label: "Novo Patrocinador",
          icon: Plus,
          onClick: handleOpenCreate,
        }}
      />

      {/* Faixa Executiva de KPIs de ROI */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-xl bg-card border border-border/60 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
            <span>Investimento Total</span>
            <DollarSign className="size-4 text-primary" />
          </div>
          <p className="text-lg sm:text-xl font-black font-mono text-foreground truncate">
            {formatCurrencyBRL(kpis.totalInvestmentCents)}
          </p>
          <span className="text-xs text-muted-foreground block">
            {kpis.activeSponsors}/{kpis.totalSponsors} ativos
          </span>
        </div>

        <div className="p-4 rounded-xl bg-card border border-border/60 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
            <span>Impressões</span>
            <Eye className="size-4 text-primary" />
          </div>
          <p className="text-lg sm:text-xl font-black font-mono text-foreground truncate">
            {kpis.totalImpressions.toLocaleString("pt-BR")}
          </p>
          <span className="text-xs text-muted-foreground block">
            CPM médio: {kpis.avgCpmBRL != null ? `R$ ${kpis.avgCpmBRL.toFixed(2)}` : "—"}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-card border border-border/60 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
            <span>Cliques</span>
            <MousePointerClick className="size-4 text-primary" />
          </div>
          <p className="text-lg sm:text-xl font-black font-mono text-foreground truncate">
            {kpis.totalClicks.toLocaleString("pt-BR")}
          </p>
          <span className="text-xs text-muted-foreground block">
            CPC médio: {kpis.avgCpcBRL != null ? `R$ ${kpis.avgCpcBRL.toFixed(2)}` : "—"}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-card border border-border/60 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
            <span>CTR Médio</span>
            <TrendingUp className="size-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-lg sm:text-xl font-black font-mono text-emerald-600 dark:text-emerald-400 truncate">
            {kpis.avgCtrPercent}%
          </p>
          <span className="text-xs text-muted-foreground block">Eficiência da rede</span>
        </div>

        <div className="p-4 rounded-xl bg-card border border-border/60 space-y-1 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
            <span>Criativos Ativos</span>
            <Layers className="size-4 text-primary" />
          </div>
          <p className="text-lg sm:text-xl font-black font-mono text-foreground truncate">
            {kpis.totalCreatives}
          </p>
          <span className="text-xs text-muted-foreground block">Banners e vídeos</span>
        </div>
      </div>

      {/* Estado Vazio ou Conteúdo */}
      {filteredSponsors.length === 0 ? (
        <div className="py-16 text-center rounded-xl border border-border/60 bg-card space-y-4">
          <Megaphone className="size-12 text-muted-foreground/40 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-foreground">
              {summary.sponsors.length === 0
                ? "Nenhum patrocinador cadastrado"
                : "Nenhum resultado para o filtro aplicado"}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              Cadastre marcas parceiras com contratos, múltiplos banners por canal e relatório auditado em tempo real.
            </p>
          </div>
          {summary.sponsors.length === 0 && (
            <Button onClick={handleOpenCreate} className="rounded-lg font-bold text-xs h-11 min-h-11">
              <Plus className="size-4 mr-2" />
              <span>Cadastrar Primeiro Patrocinador</span>
            </Button>
          )}
        </div>
      ) : viewMode === "table" ? (
        <div className="overflow-x-auto rounded-xl border border-border/60 bg-card"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground">
              <tr>
                <th className="text-left p-4 font-bold">Patrocinador</th>
                <th className="text-left p-4 font-bold">Cota / Status</th>
                <th className="text-right p-4 font-bold">Investimento</th>
                <th className="text-right p-4 font-bold">Views</th>
                <th className="text-right p-4 font-bold">Cliques / CTR</th>
                <th className="text-right p-4 font-bold">CPM / CPC</th>
                <th className="text-center p-4 font-bold">Criativos</th>
                <th className="text-right p-4 font-bold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filteredSponsors.map((sp) => {
                const roi = calculateSponsorRoiMetrics({
                  investmentCents: sp.investment_cents,
                  impressions: sp.views_count || 0,
                  clicks: sp.clicks_count || 0,
                });
                const reportToken = sp.public_report_token || sp.magic_token;

                return (
                  <tr
                    key={sp.id}
                    tabIndex={0}
                    className="hover:bg-muted/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    onClick={() => handleOpenDossier(sp)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleOpenDossier(sp);
                      }
                    }}
                  >
                    <td className="p-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="size-9 rounded-lg bg-muted p-1 flex items-center justify-center shrink-0 overflow-hidden">
                          {sp.logo_url ? (
                            <img
                              src={sp.logo_url}
                              alt={sp.name}
                              className="max-h-full max-w-full object-contain aspect-square"
                            />
                          ) : (
                            <Building2 className="size-4 text-muted-foreground/60" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-foreground truncate">{sp.name}</p>
                          <p className="text-muted-foreground truncate">
                            {sp.industry_category || sp.contact_name || "—"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-col gap-1 items-start">
                        <Badge variant="outline" className="text-xs">
                          {getTierLabel(sp.tier)}
                        </Badge>
                        <span className="text-muted-foreground">
                          {sp.active ? getContractStatusLabel(sp.contract_status) : "Pausado"}
                        </span>
                      </div>
                    </td>
                    <td className="p-4 text-right font-mono font-bold text-foreground">
                      {formatCurrencyBRL(sp.investment_cents)}
                    </td>
                    <td className="p-4 text-right font-mono">
                      {(sp.views_count || 0).toLocaleString("pt-BR")}
                    </td>
                    <td className="p-4 text-right font-mono">
                      <span className="font-bold">{(sp.clicks_count || 0).toLocaleString("pt-BR")}</span>
                      <span className="text-emerald-600 dark:text-emerald-400 block">
                        {roi.ctrPercent}%
                      </span>
                    </td>
                    <td className="p-4 text-right font-mono text-muted-foreground">
                      <div>{roi.cpmBRL != null ? `R$ ${roi.cpmBRL.toFixed(2)}` : "—"}</div>
                      <div>{roi.cpcBRL != null ? `R$ ${roi.cpcBRL.toFixed(2)}` : "—"}</div>
                    </td>
                    <td className="p-4 text-center font-mono font-bold">
                      {sp.creatives_count || 0}
                    </td>
                    <td
                      className="p-4 text-right focus-visible:outline-none"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenDossier(sp)}
                          className="h-11 rounded-lg text-xs font-bold"
                        >
                          Painel
                        </Button>
                        <CrudActionsMenu
                          entityName="Patrocinador"
                          onEdit={() => handleOpenEdit(sp)}
                          onDelete={() => handleDelete(sp.id)}
                          deleteConfirmTitle={`Excluir patrocinador "${sp.name}"?`}
                          deleteConfirmDescription="Esta ação removerá o patrocinador e seus criativos vinculados."
                          customActions={
                            reportToken
                              ? [
                                  {
                                    id: "copy-magic-link",
                                    label: "Copiar Link Mágico",
                                    icon: Link2,
                                    onClick: () => handleCopyMagicLink(reportToken),
                                  },
                                ]
                              : []
                          }
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredSponsors.map((sp) => {
            const views = sp.views_count || 0;
            const clicks = sp.clicks_count || 0;
            const roi = calculateSponsorRoiMetrics({
              investmentCents: sp.investment_cents,
              impressions: views,
              clicks,
              maxImpressionsQuota: sp.max_impressions_quota,
            });
            const reportToken = sp.public_report_token || sp.magic_token;

            return (
              <div
                key={sp.id}
                className="p-5 rounded-xl bg-card border border-border/60 space-y-4 flex flex-col justify-between transition-colors hover:border-primary/40"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-12 rounded-xl bg-muted p-2 flex items-center justify-center shrink-0 overflow-hidden">
                        {sp.logo_url ? (
                          <img
                            src={sp.logo_url}
                            alt={sp.name}
                            className="max-h-full max-w-full object-contain aspect-square"
                            width={48}
                            height={48}
                            loading="lazy"
                          />
                        ) : (
                          <Building2 className="size-5 text-muted-foreground/60" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-black text-foreground truncate">{sp.name}</h3>
                          <Badge variant={sp.active ? "default" : "secondary"} className="text-xs">
                            {sp.active ? "Ativo" : "Pausado"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground truncate mt-1">
                          {getTierLabel(sp.tier)} · {sp.industry_category || "Anunciante"} ·{" "}
                          {sp.creatives_count || 0} criativo(s)
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Switch
                        checked={sp.active}
                        onCheckedChange={() => handleToggleActive(sp)}
                        aria-label={`Ativar ou pausar ${sp.name}`}
                      />
                      <CrudActionsMenu
                        entityName="Patrocinador"
                        onEdit={() => handleOpenEdit(sp)}
                        onDelete={() => handleDelete(sp.id)}
                        deleteConfirmTitle={`Excluir patrocinador "${sp.name}"?`}
                        deleteConfirmDescription="Esta ação removerá o patrocinador e seus criativos vinculados."
                        customActions={
                          reportToken
                            ? [
                                {
                                  id: "copy-magic-link",
                                  label: "Copiar Link Mágico",
                                  icon: Link2,
                                  onClick: () => handleCopyMagicLink(reportToken),
                                },
                              ]
                            : []
                        }
                      />
                    </div>
                  </div>

                  {/* Métricas de ROI */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
                    <div className="p-3 rounded-lg bg-muted/40">
                      <span className="text-xs text-muted-foreground font-sans block">Investido</span>
                      <p className="text-xs font-bold text-foreground mt-1 truncate">
                        {formatCurrencyBRL(sp.investment_cents)}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/40">
                      <span className="text-xs text-muted-foreground font-sans block">Views</span>
                      <p className="text-xs font-bold text-foreground mt-1">
                        {views.toLocaleString("pt-BR")}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/40">
                      <span className="text-xs text-muted-foreground font-sans block">Cliques</span>
                      <p className="text-xs font-bold text-foreground mt-1">
                        {clicks.toLocaleString("pt-BR")}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-muted/40">
                      <span className="text-xs text-muted-foreground font-sans block">CTR</span>
                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                        {roi.ctrPercent}%
                      </p>
                    </div>
                  </div>

                  {roi.impressionsQuotaPercent != null && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-mono text-muted-foreground">
                        <span>Entrega da cota</span>
                        <span className="font-bold text-foreground">
                          {roi.impressionsQuotaPercent}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-border overflow-hidden">
                        <div
                          className="h-full bg-primary transition-opacity duration-200"
                          style={{ width: `${roi.impressionsQuotaPercent}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-border/50 flex flex-wrap items-center gap-2">
                  <Button
                    onClick={() => handleOpenDossier(sp)}
                    className="flex-1 rounded-lg text-xs font-bold h-11 min-h-11 gap-2"
                  >
                    <BarChart3 className="size-4" />
                    <span>Abrir Super Painel</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => handleCopyMagicLink(reportToken)}
                    className="size-11 rounded-lg min-h-11 min-w-11 shrink-0"
                    title="Copiar Link Mágico"
                    aria-label="Copiar Link Mágico"
                  >
                    <Share2 className="size-4" />
                  </Button>
                  {reportToken && (
                    <Button
                      asChild
                      variant="outline"
                      size="icon"
                      className="size-11 rounded-lg min-h-11 min-w-11 shrink-0"
                      title="Abrir Relatório Público"
                      aria-label="Abrir Relatório Público"
                    >
                      <Link
                        to="/patrocinador/$token"
                        params={{ token: reportToken }}
                        target="_blank"
                      >
                        <ExternalLink className="size-4" />
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SponsorFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        sponsor={editingSponsor}
        onSaved={() => {
          refreshSummary();
        }}
      />

      <SponsorDossierSheet
        sponsorId={dossierSponsorId}
        open={dossierOpen}
        onOpenChange={setDossierOpen}
        onEditSponsor={(sp) => {
          setEditingSponsor(sp);
          setFormOpen(true);
        }}
        onChanged={refreshSummary}
      />
    </div>
  );
}

