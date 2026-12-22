import React, { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  Building2,
  Calendar,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mail,
  MousePointerClick,
  Pencil,
  Phone,
  Plus,
  Radio,
  RefreshCw,
  Share2,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ImageUpload } from "@/components/ui/image-upload";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  createSponsorCreativeFn,
  deleteSponsorCreativeFn,
  getSponsorDossierFn,
  listArticlesForSponsorLinkingFn,
  regenerateSponsorReportTokenFn,
  toggleSponsorArticleExclusiveFn,
  updateSponsorCreativeFn,
  updateSponsorFullFn,
  type SponsorCreativeRecordDTO,
  type SponsorDossierDTO,
  type SponsorFullDTO,
} from "@/services/sponsors.functions";
import {
  SPONSOR_CREATIVE_ASPECTS,
  SPONSOR_PLACEMENT_ZONES,
  formatCurrencyBRL,
  formatDurationCompact,
  getBillingCycleLabel,
  getBillingModelLabel,
  getContractStatusLabel,
  getPlacementZoneLabel,
  getTierLabel,
} from "@/lib/sponsors/sponsor-constants";
import { toast } from "sonner";

export interface SponsorDossierSheetProps {
  sponsorId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditSponsor: (sponsor: SponsorFullDTO) => void;
  onChanged: () => void;
}

const PERIOD_OPTIONS = [
  { value: 7, label: "7 dias" },
  { value: 30, label: "30 dias" },
  { value: 90, label: "90 dias" },
  { value: 365, label: "12 meses" },
] as const;

export function SponsorDossierSheet({
  sponsorId,
  open,
  onOpenChange,
  onEditSponsor,
  onChanged,
}: SponsorDossierSheetProps) {
  const [dossier, setDossier] = useState<SponsorDossierDTO | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [periodDays, setPeriodDays] = useState(30);
  const [activeTab, setActiveTab] = useState("roi");

  // Creative form state
  const [showCreativeForm, setShowCreativeForm] = useState(false);
  const [editingCreative, setEditingCreative] = useState<SponsorCreativeRecordDTO | null>(null);
  const [cTitle, setCTitle] = useState("");
  const [cZone, setCZone] = useState("feed_in_stream");
  const [cMediaType, setCMediaType] = useState<"image" | "video">("image");
  const [cAspect, setCAspect] = useState<"16:9" | "1:1" | "9:16" | "4:3" | "banner">("16:9");
  const [cImageUrl, setCImageUrl] = useState("");
  const [cVideoUrl, setCVideoUrl] = useState("");
  const [cHeadline, setCHeadline] = useState("");
  const [cCta, setCCta] = useState("Saiba Mais");
  const [cTargetUrl, setCTargetUrl] = useState("");
  const [cUtmCampaign, setCUtmCampaign] = useState("");
  const [cSaving, setCSaving] = useState(false);

  // Quick placements editor
  const [savingPlacements, setSavingPlacements] = useState(false);
  const [regenLoading, setRegenLoading] = useState(false);

  // Article linking
  const [articleSearch, setArticleSearch] = useState("");
  const [availableArticles, setAvailableArticles] = useState<
    { id: string; title: string; category: string; views_count: number; exclusive_sponsor_ids: string[] }[]
  >([]);
  const [showArticlePicker, setShowArticlePicker] = useState(false);
  const [linkingArticleId, setLinkingArticleId] = useState<string | null>(null);

  const loadDossier = useCallback(async () => {
    if (!sponsorId) return;
    setIsLoading(true);
    try {
      const data = await getSponsorDossierFn({ data: { sponsorId, days: periodDays } });
      setDossier(data);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao carregar dossiê do patrocinador.");
      setDossier(null);
    } finally {
      setIsLoading(false);
    }
  }, [sponsorId, periodDays]);

  useEffect(() => {
    if (open && sponsorId) {
      loadDossier();
    }
  }, [open, sponsorId, loadDossier]);

  const resetCreativeForm = () => {
    setEditingCreative(null);
    setCTitle("");
    setCZone("feed_in_stream");
    setCMediaType("image");
    setCAspect("16:9");
    setCImageUrl("");
    setCVideoUrl("");
    setCHeadline("");
    setCCta(dossier?.sponsor.cta_label || "Saiba Mais");
    setCTargetUrl(dossier?.sponsor.website_url || "");
    setCUtmCampaign("");
    setShowCreativeForm(false);
  };

  const openEditCreative = (c: SponsorCreativeRecordDTO) => {
    setEditingCreative(c);
    setCTitle(c.title);
    setCZone(c.placement_zone);
    setCMediaType(c.media_type);
    setCAspect(c.aspect_ratio);
    setCImageUrl(c.image_url || "");
    setCVideoUrl(c.video_url || "");
    setCHeadline(c.headline || "");
    setCCta(c.cta_label || "Saiba Mais");
    setCTargetUrl(c.target_url || "");
    setCUtmCampaign(c.utm_campaign || "");
    setShowCreativeForm(true);
  };

  const handleSaveCreative = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sponsorId) return;
    if (!cTitle.trim()) {
      toast.error("Informe um título para o material.");
      return;
    }

    setCSaving(true);
    try {
      if (editingCreative) {
        await updateSponsorCreativeFn({
          data: {
            id: editingCreative.id,
            sponsor_id: sponsorId,
            title: cTitle.trim(),
            placement_zone: cZone,
            media_type: cMediaType,
            aspect_ratio: cAspect,
            image_url: cImageUrl.trim() || null,
            video_url: cVideoUrl.trim() || null,
            headline: cHeadline.trim() || null,
            cta_label: cCta.trim() || "Saiba Mais",
            target_url: cTargetUrl.trim() || null,
            utm_campaign: cUtmCampaign.trim() || null,
          },
        });
        toast.success("Criativo atualizado e sincronizado na Rede Display.");
      } else {
        await createSponsorCreativeFn({
          data: {
            sponsor_id: sponsorId,
            title: cTitle.trim(),
            placement_zone: cZone,
            media_type: cMediaType,
            aspect_ratio: cAspect,
            image_url: cImageUrl.trim() || null,
            video_url: cVideoUrl.trim() || null,
            headline: cHeadline.trim() || null,
            cta_label: cCta.trim() || "Saiba Mais",
            target_url: cTargetUrl.trim() || null,
            utm_campaign: cUtmCampaign.trim() || null,
            sort_order: dossier?.creatives.length || 0,
            active: true,
          },
        });
        toast.success("Novo criativo cadastrado e sincronizado.");
      }
      resetCreativeForm();
      await loadDossier();
      onChanged();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar criativo.");
    } finally {
      setCSaving(false);
    }
  };

  const handleToggleCreative = async (c: SponsorCreativeRecordDTO) => {
    if (!sponsorId) return;
    try {
      await updateSponsorCreativeFn({
        data: { id: c.id, sponsor_id: sponsorId, active: !c.active },
      });
      await loadDossier();
      onChanged();
    } catch {
      toast.error("Erro ao alterar status do criativo.");
    }
  };

  const handleDeleteCreative = async (c: SponsorCreativeRecordDTO) => {
    if (!sponsorId) return;
    try {
      await deleteSponsorCreativeFn({ data: { id: c.id, sponsor_id: sponsorId } });
      toast.success("Criativo removido.");
      await loadDossier();
      onChanged();
    } catch {
      toast.error("Erro ao excluir criativo.");
    }
  };

  const handleToggleZoneQuick = async (zoneId: string) => {
    if (!dossier) return;
    const sp = dossier.sponsor;
    const currentList = sp.allowed_placements || [];
    const nextList = currentList.includes(zoneId)
      ? currentList.filter((id) => id !== zoneId)
      : [...currentList, zoneId];

    setSavingPlacements(true);
    try {
      await updateSponsorFullFn({
        data: {
          id: sp.id,
          placement_mode: "specific",
          allowed_placements: nextList,
        },
      });
      await loadDossier();
      onChanged();
      toast.success("Canais de veiculação atualizados.");
    } catch {
      toast.error("Erro ao atualizar canais.");
    } finally {
      setSavingPlacements(false);
    }
  };

  const handleSetAllZonesMode = async () => {
    if (!dossier) return;
    setSavingPlacements(true);
    try {
      await updateSponsorFullFn({
        data: { id: dossier.sponsor.id, placement_mode: "all" },
      });
      await loadDossier();
      onChanged();
      toast.success("Patrocinador liberado para todas as zonas.");
    } catch {
      toast.error("Erro ao atualizar modo de veiculação.");
    } finally {
      setSavingPlacements(false);
    }
  };

  const reportToken = dossier?.sponsor.public_report_token || dossier?.sponsor.magic_token;
  const magicUrl =
    reportToken && typeof window !== "undefined"
      ? `${window.location.origin}/patrocinador/${reportToken}`
      : "";

  const handleCopyMagicLink = () => {
    if (!magicUrl) return;
    navigator.clipboard?.writeText(magicUrl);
    toast.success("Link mágico copiado para a área de transferência.");
  };

  const handleRegenerateToken = async () => {
    if (!dossier) return;
    setRegenLoading(true);
    try {
      await regenerateSponsorReportTokenFn({ data: { id: dossier.sponsor.id } });
      await loadDossier();
      onChanged();
      toast.success("Novo token de relatório gerado com sucesso.");
    } catch {
      toast.error("Erro ao regenerar token.");
    } finally {
      setRegenLoading(false);
    }
  };

  const handleLoadArticles = async (queryText?: string) => {
    try {
      const list = await listArticlesForSponsorLinkingFn({
        data: { query: queryText || undefined },
      });
      setAvailableArticles(list);
    } catch {
      toast.error("Erro ao buscar matérias do portal.");
    }
  };

  const handleToggleArticleExclusive = async (articleId: string, exclusive: boolean) => {
    if (!sponsorId) return;
    setLinkingArticleId(articleId);
    try {
      await toggleSponsorArticleExclusiveFn({
        data: { sponsorId, articleId, exclusive },
      });
      toast.success(
        exclusive ? "Patrocinador fixado como exclusivo nesta matéria." : "Exclusividade removida da matéria.",
      );
      await Promise.all([loadDossier(), handleLoadArticles(articleSearch)]);
      onChanged();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao vincular matéria.");
    } finally {
      setLinkingArticleId(null);
    }
  };

  const handleExportCsv = () => {
    if (!dossier) return;
    const rows: string[] = [];
    rows.push("Secao,Chave,Impressoes,Cliques,CTR_%");
    rows.push(
      `Resumo,${dossier.periodDays}_dias,${dossier.metrics.totalViewable},${dossier.metrics.totalClicks},${dossier.metrics.ctrPercent}`,
    );
    for (const z of dossier.byZone) {
      rows.push(`Canal,${z.zone},${z.viewableImpressions},${z.clicks},${z.ctrPercent}`);
    }
    for (const p of dossier.dailyPoints) {
      const ctr = p.impressions > 0 ? ((p.clicks / p.impressions) * 100).toFixed(2) : "0";
      rows.push(`Diario,${p.date},${p.impressions},${p.clicks},${ctr}`);
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio-patrocinador-${dossier.sponsor.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Relatório CSV exportado.");
  };

  const sp = dossier?.sponsor;
  const currentAspectMeta = SPONSOR_CREATIVE_ASPECTS.find((a) => a.value === cAspect);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" size="dossier" className="p-0 flex flex-col overflow-hidden bg-background">
        {isLoading && !dossier ? (
          <div className="flex-1 flex items-center justify-center p-12">
            <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-primary" />
          </div>
        ) : !dossier || !sp ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center gap-3">
            <Building2 className="size-10 text-muted-foreground/40" />
            <p className="text-sm font-bold text-foreground">Patrocinador não encontrado</p>
            <p className="text-xs text-muted-foreground">
              Selecione um anunciante válido para abrir o painel completo.
            </p>
          </div>
        ) : (
          <>
            <SheetHeader className="px-6 pt-6 pb-4 bg-muted/30 border-b border-border/60 shrink-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pr-8">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-12 rounded-xl bg-card border border-border/60 flex items-center justify-center shrink-0 overflow-hidden p-2">
                    {sp.logo_url ? (
                      <img
                        src={sp.logo_url}
                        alt={sp.name}
                        className="max-h-full max-w-full object-contain aspect-square"
                      />
                    ) : (
                      <Building2 className="size-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="text-lg font-black tracking-tight truncate">
                        {sp.name}
                      </SheetTitle>
                      <Badge variant={sp.active ? "default" : "secondary"} className="text-xs">
                        {sp.active ? "Ativo" : "Pausado"}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {getTierLabel(sp.tier)}
                      </Badge>
                    </div>
                    <SheetDescription className="text-xs text-muted-foreground truncate mt-1">
                      {sp.industry_category || "Anunciante"} · {getContractStatusLabel(sp.contract_status)} ·{" "}
                      {formatCurrencyBRL(sp.investment_cents)}
                    </SheetDescription>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onEditSponsor(sp)}
                    className="rounded-lg h-11 min-h-11 gap-2 text-xs font-bold"
                  >
                    <Pencil className="size-3.5" />
                    <span>Editar Cadastro</span>
                  </Button>
                </div>
              </div>
            </SheetHeader>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
              <div className="px-6 pt-2 border-b border-border/60 shrink-0 overflow-x-auto no-scrollbar"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
                <TabsList variant="line" className="gap-5">
                  <TabsTrigger value="roi" className="gap-2 text-xs font-bold">
                    <BarChart3 className="size-3.5" />
                    <span>ROI e Métricas</span>
                  </TabsTrigger>
                  <TabsTrigger value="creatives" className="gap-2 text-xs font-bold">
                    <Layers className="size-3.5" />
                    <span>Materiais ({dossier.creatives.length})</span>
                  </TabsTrigger>
                  <TabsTrigger value="channels" className="gap-2 text-xs font-bold">
                    <Radio className="size-3.5" />
                    <span>Canais e Veiculações</span>
                  </TabsTrigger>
                  <TabsTrigger value="profile" className="gap-2 text-xs font-bold">
                    <FileText className="size-3.5" />
                    <span>Cadastro e Contrato</span>
                  </TabsTrigger>
                  <TabsTrigger value="report" className="gap-2 text-xs font-bold">
                    <Share2 className="size-3.5" />
                    <span>Link Mágico</span>
                  </TabsTrigger>
                </TabsList>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6 pb-20">
                {/* ABA 1: ROI & MÉTRICAS */}
                <TabsContent value="roi" className="mt-0 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                      Desempenho Consolidado
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {PERIOD_OPTIONS.map((p) => (
                        <Button
                          key={p.value}
                          size="sm"
                          variant={periodDays === p.value ? "default" : "ghost"}
                          onClick={() => setPeriodDays(p.value)}
                          className="h-11 rounded-lg text-xs font-bold"
                        >
                          {p.label}
                        </Button>
                      ))}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleExportCsv}
                        className="h-11 rounded-lg text-xs font-bold gap-2 ml-1"
                      >
                        <Download className="size-3.5" />
                        <span>CSV</span>
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-4 rounded-xl bg-muted/40 space-y-1">
                      <span className="text-xs text-muted-foreground font-semibold">Investimento</span>
                      <p className="text-lg font-black font-mono text-foreground">
                        {formatCurrencyBRL(sp.investment_cents)}
                      </p>
                      <span className="text-xs text-muted-foreground block">
                        {getBillingModelLabel(sp.billing_model)}
                      </span>
                    </div>
                    <div className="p-4 rounded-xl bg-muted/40 space-y-1">
                      <span className="text-xs text-muted-foreground font-semibold">Impressões IAB</span>
                      <p className="text-lg font-black font-mono text-foreground">
                        {dossier.metrics.totalViewable.toLocaleString("pt-BR")}
                      </p>
                      <span className="text-xs text-muted-foreground block">
                        Viewability: {dossier.metrics.viewabilityRatePercent}%
                      </span>
                    </div>
                    <div className="p-4 rounded-xl bg-muted/40 space-y-1">
                      <span className="text-xs text-muted-foreground font-semibold">Cliques / CTR</span>
                      <p className="text-lg font-black font-mono text-foreground">
                        {dossier.metrics.totalClicks.toLocaleString("pt-BR")}
                      </p>
                      <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold block">
                        CTR {dossier.metrics.ctrPercent}%
                      </span>
                    </div>
                    <div className="p-4 rounded-xl bg-muted/40 space-y-1">
                      <span className="text-xs text-muted-foreground font-semibold">CPM / CPC Real</span>
                      <p className="text-lg font-black font-mono text-foreground">
                        {dossier.metrics.cpmBRL != null
                          ? `R$ ${dossier.metrics.cpmBRL.toFixed(2)}`
                          : "—"}
                      </p>
                      <span className="text-xs text-muted-foreground block">
                        CPC:{" "}
                        {dossier.metrics.cpcBRL != null
                          ? `R$ ${dossier.metrics.cpcBRL.toFixed(2)}`
                          : "—"}
                      </span>
                    </div>
                  </div>

                  {/* Quotas contratadas */}
                  {(dossier.metrics.impressionsQuotaPercent != null ||
                    dossier.metrics.clicksQuotaPercent != null) && (
                    <div className="p-4 rounded-xl bg-muted/30 space-y-4">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Consumo de Quotas Contratadas
                      </h4>
                      {dossier.metrics.impressionsQuotaPercent != null && (
                        <div className="space-y-2">
                          <div className="flex justify-between text-xs font-mono">
                            <span>Impressões</span>
                            <span className="font-bold">
                              {dossier.metrics.totalViewable.toLocaleString("pt-BR")} /{" "}
                              {sp.max_impressions_quota?.toLocaleString("pt-BR")} (
                              {dossier.metrics.impressionsQuotaPercent}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-border overflow-hidden">
                            <div
                              className="h-full bg-primary transition-opacity duration-200"
                              style={{ width: `${dossier.metrics.impressionsQuotaPercent}%` }}
                            />
                          </div>
                        </div>
                      )}
                      {dossier.metrics.clicksQuotaPercent != null && (
                        <div className="space-y-2">
                          <div className="flex justify-between text-xs font-mono">
                            <span>Cliques</span>
                            <span className="font-bold">
                              {dossier.metrics.totalClicks.toLocaleString("pt-BR")} /{" "}
                              {sp.max_clicks_quota?.toLocaleString("pt-BR")} (
                              {dossier.metrics.clicksQuotaPercent}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-border overflow-hidden">
                            <div
                              className="h-full bg-emerald-600 transition-opacity duration-200"
                              style={{ width: `${dossier.metrics.clicksQuotaPercent}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Breakdown por Canal */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Retorno por Canal / Zona de Exibição
                      </h4>
                      <span className="text-xs font-mono text-muted-foreground">
                        Atenção total: {formatDurationCompact(dossier.metrics.totalDurationSeconds)}
                      </span>
                    </div>
                    {dossier.byZone.length === 0 ? (
                      <div className="p-6 rounded-xl bg-muted/20 text-center text-xs text-muted-foreground">
                        Nenhum evento segmentado por zona registrado nos últimos {periodDays} dias.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-border/60"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
                        <table className="w-full text-xs">
                          <thead className="bg-muted/40 text-muted-foreground">
                            <tr>
                              <th className="text-left p-3 font-bold">Canal / Zona</th>
                              <th className="text-right p-3 font-bold">Views IAB</th>
                              <th className="text-right p-3 font-bold">Cliques</th>
                              <th className="text-right p-3 font-bold">CTR</th>
                              <th className="text-right p-3 font-bold">Tempo</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50 font-mono">
                            {dossier.byZone.map((z) => (
                              <tr key={z.zone}>
                                <td className="p-3 font-sans font-bold text-foreground">
                                  {getPlacementZoneLabel(z.zone)}
                                </td>
                                <td className="p-3 text-right">
                                  {z.viewableImpressions.toLocaleString("pt-BR")}
                                </td>
                                <td className="p-3 text-right">{z.clicks.toLocaleString("pt-BR")}</td>
                                <td className="p-3 text-right text-emerald-600 dark:text-emerald-400 font-bold">
                                  {z.ctrPercent}%
                                </td>
                                <td className="p-3 text-right text-muted-foreground">
                                  {formatDurationCompact(z.durationSeconds)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Evolução Diária */}
                  {dossier.dailyPoints.length > 0 && (() => {
                    const maxImp = Math.max(1, ...dossier.dailyPoints.map((d) => d.impressions));
                    return (
                      <div className="space-y-3">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Evolução Diária de Entrega
                        </h4>
                        <div className="p-4 rounded-xl border border-border/60 bg-card space-y-3">
                          <div className="flex items-end gap-2 h-28">
                            {dossier.dailyPoints.slice(-30).map((pt) => {
                              const pct = Math.max(6, Math.round((pt.impressions / maxImp) * 100));
                              return (
                                <div
                                  key={pt.date}
                                  className="flex-1 flex flex-col justify-end h-full min-w-1"
                                  title={`${pt.date}: ${pt.impressions} views / ${pt.clicks} cliques`}
                                >
                                  <div
                                    className="w-full rounded-t bg-primary/80 transition-opacity duration-200"
                                    style={{ height: `${pct}%` }}
                                  />
                                </div>
                              );
                            })}
                          </div>
                          <div className="flex items-center justify-between text-xs font-mono text-muted-foreground border-t border-border/40 pt-2">
                            <span>{dossier.dailyPoints[0]?.date}</span>
                            <span>{dossier.dailyPoints[dossier.dailyPoints.length - 1]?.date}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Dispositivo e Cidade */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Dispositivos
                      </h4>
                      {dossier.byDevice.length === 0 ? (
                        <p className="text-xs text-muted-foreground p-4 rounded-lg bg-muted/20">
                          Sem dados de dispositivo neste período.
                        </p>
                      ) : (
                        <div className="divide-y divide-border/50 rounded-xl border border-border/60">
                          {dossier.byDevice.map((d) => (
                            <div
                              key={d.device}
                              className="px-4 py-3 flex items-center justify-between text-xs font-mono"
                            >
                              <span className="font-sans font-semibold capitalize">{d.device}</span>
                              <span>
                                {d.impressions} views · {d.clicks} cliques
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Cidades com Maior Entrega
                      </h4>
                      {dossier.byCity.length === 0 ? (
                        <p className="text-xs text-muted-foreground p-4 rounded-lg bg-muted/20">
                          Sem dados geográficos neste período.
                        </p>
                      ) : (
                        <div className="divide-y divide-border/50 rounded-xl border border-border/60">
                          {dossier.byCity.slice(0, 6).map((c) => (
                            <div
                              key={c.city}
                              className="px-4 py-3 flex items-center justify-between text-xs font-mono"
                            >
                              <span className="font-sans font-semibold truncate">{c.city}</span>
                              <span>
                                {c.impressions} views · {c.clicks} cliques
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </TabsContent>

                {/* ABA 2: MÚLTIPLOS MATERIAIS & CRIATIVOS */}
                <TabsContent value="creatives" className="mt-0 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-black text-foreground">
                        Biblioteca de Banners e Vídeos
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Cada canal pode receber um criativo dedicado. Alterações sincronizam com a Rede Display.
                      </p>
                    </div>
                    {!showCreativeForm && (
                      <Button
                        size="sm"
                        onClick={() => {
                          resetCreativeForm();
                          setShowCreativeForm(true);
                        }}
                        className="rounded-lg h-11 min-h-11 gap-2 text-xs font-bold shrink-0"
                      >
                        <Plus className="size-4" />
                        <span>Novo Criativo</span>
                      </Button>
                    )}
                  </div>

                  {showCreativeForm && (
                    <form
                      onSubmit={handleSaveCreative}
                      className="p-5 rounded-xl bg-muted/40 space-y-4 border border-border/60"
                    >
                      <div className="flex items-center justify-between">
                        <h5 className="text-xs font-black uppercase tracking-wider text-foreground">
                          {editingCreative ? "Editar Criativo" : "Adicionar Novo Banner / Vídeo"}
                        </h5>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={resetCreativeForm}
                          className="h-11 text-xs"
                        >
                          Cancelar
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label className="text-xs font-bold">Nome do Criativo *</Label>
                          <Input
                            placeholder="Ex: Banner Natal Superbanner"
                            value={cTitle}
                            onChange={(e) => setCTitle(e.target.value)}
                            className="h-11 rounded-lg text-xs bg-background"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs font-bold">Canal / Zona Alvo</Label>
                          <select
                            value={cZone}
                            onChange={(e) => setCZone(e.target.value)}
                            className="w-full h-11 px-3 rounded-lg bg-background text-xs font-semibold border border-input"
                          >
                            {SPONSOR_PLACEMENT_ZONES.map((z) => (
                              <option key={z.id} value={z.id}>
                                {z.label} ({z.recommendedAspect})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-2">
                          <Label className="text-xs font-bold">Tipo de Mídia</Label>
                          <select
                            value={cMediaType}
                            onChange={(e) => setCMediaType(e.target.value as "image" | "video")}
                            className="w-full h-11 px-3 rounded-lg bg-background text-xs font-semibold border border-input"
                          >
                            <option value="image">Imagem / Banner</option>
                            <option value="video">Vídeo (MP4 / WebM)</option>
                          </select>
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs font-bold">Proporção</Label>
                          <select
                            value={cAspect}
                            onChange={(e) => setCAspect(e.target.value as any)}
                            className="w-full h-11 px-3 rounded-lg bg-background text-xs font-semibold border border-input"
                          >
                            {SPONSOR_CREATIVE_ASPECTS.map((a) => (
                              <option key={a.value} value={a.value}>
                                {a.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs font-bold">Texto do Botão (CTA)</Label>
                          <Input
                            value={cCta}
                            onChange={(e) => setCCta(e.target.value)}
                            className="h-11 rounded-lg text-xs bg-background"
                          />
                        </div>
                      </div>

                      {cMediaType === "image" ? (
                        <div className="space-y-2">
                          <Label className="text-xs font-bold">Upload do Banner</Label>
                          <ImageUpload
                            value={cImageUrl}
                            onChange={setCImageUrl}
                            aspectPreset={
                              currentAspectMeta?.preset === "landscape"
                                ? "banner"
                                : currentAspectMeta?.preset === "story"
                                  ? "portrait"
                                  : currentAspectMeta?.preset || "widescreen"
                            }
                            bucket="cms-media"
                            helperText={`Formato ${cAspect}`}
                          />
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <Label className="text-xs font-bold">URL do Vídeo (MP4 / WebM)</Label>
                          <Input
                            placeholder="https://exemplo.com/criativo.mp4"
                            value={cVideoUrl}
                            onChange={(e) => setCVideoUrl(e.target.value)}
                            className="h-11 rounded-lg text-xs font-mono bg-background"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label className="text-xs font-bold">Título de Exibição (Headline)</Label>
                          <Input
                            placeholder="Opcional — usa o nome da marca se vazio"
                            value={cHeadline}
                            onChange={(e) => setCHeadline(e.target.value)}
                            className="h-11 rounded-lg text-xs bg-background"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs font-bold">Link de Destino Específico</Label>
                          <Input
                            placeholder="https://..."
                            value={cTargetUrl}
                            onChange={(e) => setCTargetUrl(e.target.value)}
                            className="h-11 rounded-lg text-xs font-mono bg-background"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs font-bold">Campanha UTM (Opcional)</Label>
                        <Input
                          placeholder="ex: natal_2026_superbanner"
                          value={cUtmCampaign}
                          onChange={(e) => setCUtmCampaign(e.target.value)}
                          className="h-11 rounded-lg text-xs font-mono bg-background"
                        />
                      </div>

                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          disabled={cSaving}
                          className="rounded-lg h-11 min-h-11 font-bold text-xs gap-2"
                        >
                          {cSaving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />}
                          <span>{editingCreative ? "Atualizar Criativo" : "Salvar Criativo"}</span>
                        </Button>
                      </div>
                    </form>
                  )}

                  {dossier.creatives.length === 0 && !showCreativeForm ? (
                    <div className="p-10 rounded-xl border border-dashed border-border text-center space-y-2">
                      <ImageIcon className="size-8 text-muted-foreground/40 mx-auto" />
                      <p className="text-xs font-bold text-foreground">
                        Nenhum criativo múltiplo cadastrado
                      </p>
                      <p className="text-xs text-muted-foreground">
                        A rede está usando o banner/vídeo principal do cadastro do patrocinador.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-border/60 rounded-xl border border-border/60">
                      {dossier.creatives.map((c) => (
                        <div
                          key={c.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center gap-4"
                        >
                          <div className="w-full sm:w-32 aspect-video rounded-lg bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                            {c.media_type === "video" && c.video_url ? (
                              <Video className="size-6 text-primary" />
                            ) : c.image_url ? (
                              <img
                                src={c.image_url}
                                alt={c.title}
                                className="size-full object-cover"
                              />
                            ) : (
                              <ImageIcon className="size-5 text-muted-foreground/40" />
                            )}
                          </div>

                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-black text-foreground truncate">
                                {c.title}
                              </span>
                              <Badge variant="outline" className="text-xs">
                                {getPlacementZoneLabel(c.placement_zone)}
                              </Badge>
                              <Badge variant="secondary" className="text-xs font-mono">
                                {c.aspect_ratio}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground truncate">
                              CTA: {c.cta_label}
                              {c.headline ? ` · "${c.headline}"` : ""}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <Switch
                              checked={c.active}
                              onCheckedChange={() => handleToggleCreative(c)}
                              aria-label={`Ativar criativo ${c.title}`}
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openEditCreative(c)}
                              className="size-11 rounded-lg min-h-11 min-w-11"
                              title="Editar criativo"
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteCreative(c)}
                              className="size-11 rounded-lg min-h-11 min-w-11 text-destructive"
                              title="Excluir criativo"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>

                {/* ABA 3: CANAIS & VEICULAÇÕES */}
                <TabsContent value="channels" className="mt-0 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-black text-foreground">
                        Zonas da Rede Display
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Modo atual:{" "}
                        <strong className="text-foreground">
                          {sp.placement_mode === "specific"
                            ? `${(sp.allowed_placements || []).length} zonas selecionadas`
                            : "Todas as zonas liberadas"}
                        </strong>
                        {" · "}Peso na rotação: {sp.priority_weight || 10}
                      </p>
                    </div>
                    {sp.placement_mode === "specific" && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={savingPlacements}
                        onClick={handleSetAllZonesMode}
                        className="rounded-lg h-11 min-h-11 text-xs font-bold"
                      >
                        Liberar Todas as Zonas
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {SPONSOR_PLACEMENT_ZONES.map((zone) => {
                      const isAllowed =
                        sp.placement_mode !== "specific" ||
                        (sp.allowed_placements || []).includes(zone.id);
                      const zoneStat = dossier.byZone.find((z) => z.zone === zone.id);
                      const hasCreative = dossier.creatives.some(
                        (c) => c.active && c.placement_zone === zone.id,
                      );

                      return (
                        <button
                          key={zone.id}
                          type="button"
                          disabled={savingPlacements}
                          onClick={() => handleToggleZoneQuick(zone.id)}
                          className={`text-left p-4 rounded-xl border transition-colors min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            isAllowed
                              ? "border-primary/40 bg-primary/5"
                              : "border-border/60 bg-muted/20 opacity-75"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-foreground">{zone.label}</span>
                            <Badge variant={isAllowed ? "default" : "secondary"} className="text-xs">
                              {isAllowed ? "Ativa" : "Inativa"}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">{zone.description}</p>
                          <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-border/40 text-xs font-mono">
                            <span className="text-muted-foreground">
                              {hasCreative ? "Criativo dedicado" : "Usa criativo padrão"}
                            </span>
                            <span className="font-bold text-foreground">
                              {zoneStat
                                ? `${zoneStat.viewableImpressions} views · ${zoneStat.clicks} cl.`
                                : "0 views"}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Segmentação */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border/60">
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                        Cidades-alvo
                      </span>
                      <p className="text-xs text-foreground">
                        {sp.target_cities && sp.target_cities.length > 0
                          ? sp.target_cities.join(", ")
                          : "Todas as cidades"}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                        Editorias-alvo
                      </span>
                      <p className="text-xs text-foreground">
                        {sp.target_categories && sp.target_categories.length > 0
                          ? sp.target_categories.join(", ")
                          : "Todas as editorias"}
                      </p>
                    </div>
                  </div>

                  {/* Matérias Vinculadas */}
                  <div className="space-y-3 pt-2 border-t border-border/60">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Matérias com Exclusividade ou Override ({dossier.linkedArticles.length})
                      </h4>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const next = !showArticlePicker;
                          setShowArticlePicker(next);
                          if (next) handleLoadArticles(articleSearch);
                        }}
                        className="h-11 rounded-lg text-xs font-bold gap-2"
                      >
                        <Plus className="size-3.5" />
                        <span>{showArticlePicker ? "Fechar Seletor" : "Vincular Matéria"}</span>
                      </Button>
                    </div>

                    {showArticlePicker && (
                      <div className="p-4 rounded-xl bg-muted/30 border border-border/60 space-y-3">
                        <div className="flex gap-2">
                          <Input
                            placeholder="Buscar matéria por título..."
                            value={articleSearch}
                            onChange={(e) => setArticleSearch(e.target.value)}
                            className="h-10 rounded-lg text-xs bg-background"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleLoadArticles(articleSearch)}
                            className="h-11 rounded-lg text-xs font-bold shrink-0"
                          >
                            Buscar
                          </Button>
                        </div>
                        <div className="max-h-56 overflow-y-auto divide-y divide-border/50 rounded-lg bg-background border border-border/50">
                          {availableArticles.length === 0 ? (
                            <p className="p-4 text-xs text-muted-foreground text-center">
                              Nenhuma matéria encontrada neste portal.
                            </p>
                          ) : (
                            availableArticles.map((art) => {
                              const isExcl = sponsorId
                                ? art.exclusive_sponsor_ids.includes(sponsorId)
                                : false;
                              return (
                                <div
                                  key={art.id}
                                  className="p-3 flex items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-foreground truncate">
                                      {art.title}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                      {art.category} · {art.views_count} leituras
                                    </p>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={isExcl ? "secondary" : "outline"}
                                    disabled={linkingArticleId === art.id}
                                    onClick={() => handleToggleArticleExclusive(art.id, !isExcl)}
                                    className="h-11 rounded-lg text-xs font-bold shrink-0"
                                  >
                                    {isExcl ? "Remover" : "Fixar Exclusivo"}
                                  </Button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    {dossier.linkedArticles.length === 0 ? (
                      <p className="text-xs text-muted-foreground p-4 rounded-lg bg-muted/20">
                        Nenhuma matéria fixou este patrocinador exclusivamente ainda. Ele participa da rotação geral.
                      </p>
                    ) : (
                      <div className="divide-y divide-border/50 rounded-xl border border-border/60">
                        {dossier.linkedArticles.map((art) => (
                          <div
                            key={art.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-foreground truncate">
                                {art.title}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {art.category} · {art.views_count} leituras
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {art.isExclusive && <Badge className="text-xs">Exclusivo</Badge>}
                              {art.placementZones.map((z) => (
                                <Badge key={z} variant="outline" className="text-xs">
                                  {getPlacementZoneLabel(z)}
                                </Badge>
                              ))}
                              {art.isExclusive && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={linkingArticleId === art.id}
                                  onClick={() => handleToggleArticleExclusive(art.id, false)}
                                  className="h-11 text-xs text-muted-foreground"
                                >
                                  Remover
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* ABA 4: CADASTRO & CONTRATO */}
                <TabsContent value="profile" className="mt-0 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-xl bg-muted/30 space-y-1">
                      <span className="text-muted-foreground font-semibold">Razão Social</span>
                      <p className="font-bold text-foreground">{sp.legal_name || "—"}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-muted/30 space-y-1">
                      <span className="text-muted-foreground font-semibold">CNPJ / CPF</span>
                      <p className="font-bold font-mono text-foreground">{sp.document_id || "—"}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-muted/30 space-y-1">
                      <span className="text-muted-foreground font-semibold">Responsável</span>
                      <p className="font-bold text-foreground">{sp.contact_name || "—"}</p>
                    </div>
                    <div className="p-4 rounded-xl bg-muted/30 space-y-1">
                      <span className="text-muted-foreground font-semibold">Contrato</span>
                      <p className="font-bold font-mono text-foreground">
                        {sp.contract_reference || "—"} · {getBillingCycleLabel(sp.billing_cycle)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {sp.whatsapp_number && (
                      <Button asChild variant="outline" size="sm" className="h-11 rounded-lg gap-2 text-xs font-bold">
                        <a
                          href={`https://wa.me/${sp.whatsapp_number.replace(/\D/g, "")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Phone className="size-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      </Button>
                    )}
                    {sp.contact_email && (
                      <Button asChild variant="outline" size="sm" className="h-11 rounded-lg gap-2 text-xs font-bold">
                        <a href={`mailto:${sp.contact_email}`}>
                          <Mail className="size-3.5" />
                          <span>E-mail</span>
                        </a>
                      </Button>
                    )}
                    {sp.website_url && (
                      <Button asChild variant="outline" size="sm" className="h-11 rounded-lg gap-2 text-xs font-bold">
                        <a href={sp.website_url} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="size-3.5" />
                          <span>Abrir Site</span>
                        </a>
                      </Button>
                    )}
                  </div>

                  <div className="p-4 rounded-xl bg-muted/20 space-y-2 text-xs">
                    <div className="flex items-center gap-2 text-muted-foreground font-semibold">
                      <Calendar className="size-3.5" />
                      <span>Vigência da Campanha</span>
                    </div>
                    <p className="font-mono font-bold text-foreground">
                      {sp.starts_at
                        ? new Date(sp.starts_at).toLocaleDateString("pt-BR")
                        : "Imediato"}{" "}
                      até{" "}
                      {sp.ends_at
                        ? new Date(sp.ends_at).toLocaleDateString("pt-BR")
                        : "Indeterminado"}
                    </p>
                  </div>

                  {sp.internal_notes && (
                    <div className="p-4 rounded-xl bg-muted/20 space-y-2 text-xs">
                      <span className="font-bold text-muted-foreground uppercase tracking-wider">
                        Observações Internas
                      </span>
                      <p className="whitespace-pre-line break-words text-foreground">
                        {sp.internal_notes}
                      </p>
                    </div>
                  )}
                </TabsContent>

                {/* ABA 5: LINK MÁGICO */}
                <TabsContent value="report" className="mt-0 space-y-5">
                  <div className="p-5 rounded-xl bg-muted/30 space-y-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="size-5 text-primary" />
                      <h4 className="text-sm font-black text-foreground">
                        Relatório Público Auditado em Tempo Real
                      </h4>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Envie este link exclusivo ao patrocinador para que ele acompanhe impressões IAB,
                      cliques, CTR, múltiplos criativos e entregas por canal sem precisar fazer login.
                    </p>

                    <div className="flex flex-col sm:flex-row gap-2 pt-2">
                      <Input
                        readOnly
                        value={magicUrl || "Token indisponível"}
                        className="h-11 rounded-lg font-mono text-xs bg-background"
                      />
                      <Button
                        onClick={handleCopyMagicLink}
                        disabled={!magicUrl}
                        className="h-11 min-h-11 rounded-lg font-bold text-xs gap-2 shrink-0"
                      >
                        <Copy className="size-4" />
                        <span>Copiar</span>
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      {reportToken && (
                        <Button
                          asChild
                          variant="outline"
                          className="h-11 min-h-11 rounded-lg font-bold text-xs gap-2"
                        >
                          <Link
                            to="/patrocinador/$token"
                            params={{ token: reportToken }}
                            target="_blank"
                          >
                            <ExternalLink className="size-4" />
                            <span>Abrir Relatório</span>
                          </Link>
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        disabled={regenLoading}
                        onClick={handleRegenerateToken}
                        className="h-11 min-h-11 rounded-lg font-bold text-xs gap-2 text-muted-foreground"
                      >
                        <RefreshCw className={`size-4 ${regenLoading ? "animate-spin" : ""}`} />
                        <span>Regenerar Token</span>
                      </Button>
                    </div>
                  </div>
                </TabsContent>
              </div>
            </Tabs>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
