import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CheckSquare,
  Download,
  LayoutGrid,
  MapPin,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Sliders,
  Square,
  Table,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { confirmActionToast } from "@/lib/ui/confirm-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { computeBudgetPacing, computeCampaignHealthFlags } from "@/lib/ad-tech/ads-analytics";
import { formatCampaignsToCsv, triggerTextDownload } from "@/lib/ad-tech/ads-csv";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  bulkDeleteAdCampaignsFn,
  bulkUpdateAdCampaignStatusFn,
  type AdCampaign,
} from "@/services/ads.functions";

const FORMAT_LABELS: Record<string, string> = {
  post_patrocinado: "Post no Feed",
  banner_destaque: "Banner",
  story_patrocinado: "Stories",
  stories_sponsor: "Stories Imersivos",
  busca_topo: "Topo da Busca",
};

export interface UnmatchedExternalCampaign {
  platform: "meta_ads" | "google_ads";
  externalCampaignId: string;
  campaignName: string;
  spendCents: number;
  impressions: number;
  clicks: number;
  conversions: number;
  ctrPercent: number;
  cpcCents: number;
}

export interface AdsCampaignsPanelProps {
  campaigns: AdCampaign[];
  unmatchedCampaigns: UnmatchedExternalCampaign[];
  statusFilter: string;
  onStatusFilterChange: (next: string) => void;
  viewMode: "table" | "cards";
  onViewModeChange: (mode: "table" | "cards") => void;
  updatingId: string | null;
  isSyncing: boolean;
  importingExternalId: string | null;
  onSync: () => void;
  onToggleStatus: (campaign: AdCampaign) => void;
  onDelete: (campaign: AdCampaign) => void;
  onEdit: (campaign: AdCampaign) => void;
  onOpenQuickCreate: () => void;
  onOpenImportExport: () => void;
  onImportExternal: (item: UnmatchedExternalCampaign) => void;
  onBulkChanged?: () => Promise<void> | void;
}

export function AdsCampaignsPanel({
  campaigns,
  unmatchedCampaigns,
  statusFilter,
  onStatusFilterChange,
  viewMode,
  onViewModeChange,
  updatingId,
  isSyncing,
  importingExternalId,
  onSync,
  onToggleStatus,
  onDelete,
  onEdit,
  onOpenQuickCreate,
  onOpenImportExport,
  onImportExternal,
  onBulkChanged,
}: AdsCampaignsPanelProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkRunning, setIsBulkRunning] = useState(false);

  const allSelected = campaigns.length > 0 && selectedIds.length === campaigns.length;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : campaigns.map((c) => c.id));
  };

  const handleBulkStatus = async (status: "active" | "paused") => {
    if (selectedIds.length === 0) return;
    setIsBulkRunning(true);
    try {
      const res = await bulkUpdateAdCampaignStatusFn({
        data: { campaignIds: selectedIds, status },
      });
      toast.success(
        `${res.updatedCount} campanha(s) ${status === "active" ? "ativada(s)" : "pausada(s)"}.`,
      );
      setSelectedIds([]);
      await onBulkChanged?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro na ação em lote.");
    } finally {
      setIsBulkRunning(false);
    }
  };

  const handleBulkExport = () => {
    const subset = campaigns.filter((c) => selectedIds.includes(c.id));
    if (subset.length === 0) return;
    const csv = formatCampaignsToCsv(subset);
    triggerTextDownload(`waesy-selecao-${subset.length}-campanhas.csv`, csv, "text/csv;charset=utf-8");
    toast.success(`${subset.length} campanha(s) exportada(s).`);
  };

  const handleBulkDelete = () => {
    if (selectedIds.length === 0) return;
    confirmActionToast(`Excluir ${selectedIds.length} campanha(s) selecionada(s)?`, async () => {
      setIsBulkRunning(true);
      try {
        const res = await bulkDeleteAdCampaignsFn({ data: { campaignIds: selectedIds } });
        toast.success(`${res.deletedCount} campanha(s) excluída(s).`);
        setSelectedIds([]);
        await onBulkChanged?.();
      } catch (err: any) {
        toast.error(err?.message || "Erro ao excluir em lote.");
      } finally {
        setIsBulkRunning(false);
      }
    });
  };
  const statusOptions = [
    { id: "all", label: "Todas" },
    { id: "active", label: "Veiculando" },
    { id: "paused", label: "Pausadas" },
    { id: "draft", label: "Rascunhos" },
  ];

  return (
    <div className="space-y-4">
      {/* Unmatched External Campaigns Banner (from Sync) */}
      {unmatchedCampaigns.length > 0 && (
        <div className="rounded-lg border border-border/60 bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Campanhas Externas Encontradas ({unmatchedCampaigns.length})
              </h3>
              <p className="text-xs text-muted-foreground">
                Importe para acompanhar gasto, cliques e atribuição sem duplicar registros.
              </p>
            </div>
          </div>
          <div className="divide-y divide-border/40">
            {unmatchedCampaigns.map((item) => (
              <div
                key={`${item.platform}-${item.externalCampaignId}`}
                className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="text-xs font-mono">
                      {item.platform === "google_ads" ? "Google Ads" : "Meta Ads"}
                    </Badge>
                    <span className="text-xs font-semibold text-foreground truncate">
                      {item.campaignName}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">
                    ID {item.externalCampaignId} · Gasto {formatMoney(item.spendCents)} · {item.impressions.toLocaleString("pt-BR")} imp · {item.clicks} clq
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={importingExternalId === item.externalCampaignId}
                  onClick={() => onImportExternal(item)}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold shrink-0 focus-visible:ring-2"
                >
                  {importingExternalId === item.externalCampaignId ? "Importando..." : "Importar"}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Campaigns List Container */}
      <div className="rounded-lg border border-border/60 bg-card overflow-hidden">
        <div className="p-4 bg-muted/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border/40">
          <div className="flex flex-wrap items-center gap-2">
            <Megaphone className="size-4 text-primary shrink-0" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-foreground mr-2">
              Campanhas ({campaigns.length})
            </h2>
            <div className="flex flex-wrap items-center gap-1">
              {statusOptions.map((opt) => (
                <Button
                  key={opt.id}
                  type="button"
                  variant={statusFilter === opt.id ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => onStatusFilterChange(opt.id)}
                  className="h-11 min-h-11 rounded-lg px-3 text-xs font-semibold focus-visible:ring-2"
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSyncing}
              onClick={onSync}
              className="h-11 min-h-11 rounded-lg px-3 text-xs font-medium gap-2 focus-visible:ring-2"
            >
              <RefreshCw className={cn("size-3.5", isSyncing && "animate-spin motion-reduce:animate-none")} />
              <span>{isSyncing ? "Sincronizando..." : "Sincronizar"}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenImportExport}
              className="h-11 min-h-11 rounded-lg px-3 text-xs font-medium gap-2 focus-visible:ring-2"
            >
              <Download className="size-3.5" />
              <span>CSV / JSON</span>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="h-11 min-h-11 rounded-lg px-3 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:ring-2"
            >
              <Link to="/workspace/marketing/anuncios/novo" search={{ tab: undefined }}>
                <Sliders className="size-3.5 mr-1" />
                <span>Editor Completo</span>
              </Link>
            </Button>

            <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border/40">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onViewModeChange("table")}
                className={cn(
                  "h-11 min-h-11 px-3 text-xs font-semibold rounded-md gap-1 focus-visible:ring-2",
                  viewMode === "table"
                    ? "bg-background text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
                aria-label="Visão em tabela"
              >
                <Table className="size-3.5" />
                <span className="hidden sm:inline">Tabela</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onViewModeChange("cards")}
                className={cn(
                  "h-11 min-h-11 px-3 text-xs font-semibold rounded-md gap-1 focus-visible:ring-2",
                  viewMode === "cards"
                    ? "bg-background text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
                aria-label="Visão em cards"
              >
                <LayoutGrid className="size-3.5" />
                <span className="hidden sm:inline">Cards</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Bulk Action Bar */}
        {selectedIds.length > 0 && (
          <div className="px-4 py-3 bg-primary/5 border-b border-primary/20 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-foreground">
              {selectedIds.length} selecionada(s)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBulkRunning}
                onClick={() => handleBulkStatus("active")}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2"
              >
                <Play className="size-3.5" />
                <span>Ativar</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBulkRunning}
                onClick={() => handleBulkStatus("paused")}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2"
              >
                <Pause className="size-3.5" />
                <span>Pausar</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBulkRunning}
                onClick={handleBulkExport}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2"
              >
                <Download className="size-3.5" />
                <span>Exportar</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isBulkRunning}
                onClick={handleBulkDelete}
                className="h-11 min-h-11 rounded-lg text-xs font-semibold text-destructive hover:text-destructive gap-1 focus-visible:ring-2"
              >
                <Trash2 className="size-3.5" />
                <span>Excluir</span>
              </Button>
            </div>
          </div>
        )}

        {campaigns.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="inline-flex size-12 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Megaphone className="size-6" />
            </div>
            <p className="text-sm font-semibold text-foreground">Nenhuma campanha encontrada</p>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              Crie um anúncio local, importe via CSV ou sincronize com Meta Ads e Google Ads.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={onOpenQuickCreate}
              className="rounded-lg mt-2 h-11 min-h-11 px-5 font-bold gap-2 focus-visible:ring-2"
            >
              <Plus className="size-4" />
              <span>Criar Anúncio</span>
            </Button>
          </div>
        ) : viewMode === "table" ? (
          <div className="overflow-x-auto scroll-area">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 text-muted-foreground font-semibold border-b border-border/40">
                <tr>
                  <th className="py-3 px-3 w-12">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      aria-label={allSelected ? "Desmarcar todas" : "Selecionar todas"}
                      className="size-11 flex items-center justify-center rounded-md hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {allSelected ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4" />}
                    </button>
                  </th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Campanha</th>
                  <th className="py-3 px-4">Canal / Formato</th>
                  <th className="py-3 px-4 text-right">Orçamento</th>
                  <th className="py-3 px-4 text-right">Gasto Real</th>
                  <th className="py-3 px-4 text-right">Impressões</th>
                  <th className="py-3 px-4 text-right">Cliques (CTR)</th>
                  <th className="py-3 px-4 text-right">CPC</th>
                  <th className="py-3 px-4 text-right">Leads</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {campaigns.map((c) => {
                  const impressions = Math.max(c.impressions_count || 0, 0);
                  const clicks = Math.max(c.clicks_count || 0, 0);
                  const ctr = impressions > 0 ? ((clicks / impressions) * 100).toFixed(2) : "0.00";
                  const cpcCents = c.spent_cents != null && clicks > 0 ? Math.round(c.spent_cents / clicks) : null;
                  const pacing = computeBudgetPacing(c);
                  const flags = computeCampaignHealthFlags(c);
                  const isBusy = updatingId === c.id;
                  const isSelected = selectedIds.includes(c.id);

                  return (
                    <tr key={c.id} className={cn("hover:bg-muted/20 transition-colors", isSelected && "bg-primary/5")}>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => toggleSelect(c.id)}
                          aria-label={isSelected ? `Desmarcar ${c.title}` : `Selecionar ${c.title}`}
                          className="size-11 flex items-center justify-center rounded-md hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {isSelected ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4" />}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <Button
                          type="button"
                          variant={c.status === "active" ? "secondary" : "outline"}
                          size="sm"
                          onClick={() => onToggleStatus(c)}
                          disabled={isBusy}
                          className="h-11 min-h-11 gap-2 px-3 rounded-lg text-xs font-bold uppercase tracking-wider focus-visible:ring-2"
                        >
                          {c.status === "active" ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                          <span>{c.status === "active" ? "Ativa" : c.status === "draft" ? "Rascunho" : "Pausada"}</span>
                        </Button>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <button
                          type="button"
                          onClick={() => onEdit(c)}
                          className="text-left min-w-0 max-w-full hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                        >
                          <div className="font-bold text-foreground truncate">{c.title}</div>
                          {c.headline && (
                            <div className="text-muted-foreground truncate text-xs">{c.headline}</div>
                          )}
                          {c.target_location && (
                            <div className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                              <MapPin className="size-3 text-primary" />
                              <span>{c.target_location}</span>
                            </div>
                          )}
                          {flags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {flags.slice(0, 2).map((flag) => (
                                <Badge
                                  key={flag.code}
                                  variant={
                                    flag.severity === "destructive"
                                      ? "destructive"
                                      : flag.severity === "warning"
                                        ? "secondary"
                                        : "outline"
                                  }
                                  className="text-xs"
                                >
                                  {flag.label}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          <Badge variant="outline" className="text-xs font-mono">
                            {FORMAT_LABELS[c.format] || c.format}
                          </Badge>
                          <span className="text-xs text-muted-foreground font-mono">
                            {c.platform || "waesy_local"}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-foreground">
                        {formatMoney(c.total_budget_cents)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-foreground">
                        <div>{c.spent_cents == null ? "—" : formatMoney(c.spent_cents)}</div>
                        {pacing.utilizationPercent != null && (
                          <div className="text-xs text-muted-foreground">
                            {pacing.utilizationPercent.toFixed(0)}%
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-foreground">
                        {impressions.toLocaleString("pt-BR")}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        <span className="font-semibold text-foreground">{clicks}</span>
                        <span className="text-muted-foreground ml-1">({ctr}%)</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-muted-foreground">
                        {cpcCents == null ? "—" : formatMoney(cpcCents)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-foreground">
                        {c.leads_count || 0}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onEdit(c)}
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2"
                          >
                            <Pencil className="size-3.5" />
                            <span>Gerenciar</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={isBusy}
                            onClick={() => onDelete(c)}
                            aria-label="Excluir campanha"
                            className="size-11 min-h-11 rounded-lg text-destructive hover:text-destructive focus-visible:ring-2"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {campaigns.map((c) => {
              const isBusy = updatingId === c.id;
              return (
                <div
                  key={c.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-muted/20 transition-colors"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={c.status === "active" ? "default" : "secondary"} className="text-xs font-bold uppercase">
                        {c.status === "active" ? "Veiculando" : c.status === "draft" ? "Rascunho" : "Pausada"}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {FORMAT_LABELS[c.format] || c.format}
                      </Badge>
                      <Badge variant="outline" className="text-xs font-mono">
                        {c.platform || "waesy_local"}
                      </Badge>
                    </div>
                    <h3 className="text-sm font-bold text-foreground truncate">{c.title}</h3>
                    <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-muted-foreground">
                      <span>
                        Orçamento:{" "}
                        <strong className="text-foreground font-mono">
                          {formatMoney(c.total_budget_cents)}
                        </strong>
                      </span>
                      <span>
                        Gasto real:{" "}
                        <strong className="text-foreground font-mono">
                          {c.spent_cents == null ? "Não observado" : formatMoney(c.spent_cents)}
                        </strong>
                      </span>
                      <span>
                        Impressões:{" "}
                        <strong className="text-foreground font-mono">
                          {c.impressions_count.toLocaleString("pt-BR")}
                        </strong>
                      </span>
                      <span>
                        Cliques: <strong className="text-foreground font-mono">{c.clicks_count}</strong>
                      </span>
                      <span>
                        Leads: <strong className="text-foreground font-mono">{c.leads_count || 0}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onEdit(c)}
                      className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2"
                    >
                      <Pencil className="size-3.5" />
                      <span>Gerenciar</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => onToggleStatus(c)}
                      className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2"
                    >
                      {c.status === "active" ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                      <span>{c.status === "active" ? "Pausar" : "Ativar"}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={isBusy}
                      onClick={() => onDelete(c)}
                      aria-label="Excluir campanha"
                      className="size-11 min-h-11 rounded-lg text-destructive hover:text-destructive focus-visible:ring-2"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
