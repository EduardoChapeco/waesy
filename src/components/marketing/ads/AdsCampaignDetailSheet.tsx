import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Copy, Loader2, Save, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { confirmActionToast } from "@/lib/ui/confirm-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatMoney } from "@/lib/money";
import {
  deleteAdCampaign,
  duplicateAdCampaign,
  getAdCampaignAttributionDetailFn,
  updateAdCampaign,
  type AdCampaign,
} from "@/services/ads.functions";
import { boostAdCampaignAtomic } from "@/services/deep-core.functions";

export interface AdsCampaignDetailSheetProps {
  campaign: AdCampaign | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => Promise<void> | void;
}

export function AdsCampaignDetailSheet({
  campaign,
  open,
  onOpenChange,
  onChanged,
}: AdsCampaignDetailSheetProps) {
  const [title, setTitle] = useState("");
  const [headline, setHeadline] = useState("");
  const [location, setLocation] = useState("");
  const [radiusKm, setRadiusKm] = useState<number | undefined>();
  const [dailyCents, setDailyCents] = useState<number | undefined>();
  const [totalCents, setTotalCents] = useState<number | undefined>();
  const [destinationUrl, setDestinationUrl] = useState("");
  const [status, setStatus] = useState<AdCampaign["status"]>("paused");
  const [boostCents, setBoostCents] = useState<number | undefined>(5000);
  const [isSaving, setIsSaving] = useState(false);
  const [isBoosting, setIsBoosting] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [detailTab, setDetailTab] = useState<"edit" | "attribution">("edit");
  const [attributionData, setAttributionData] = useState<any>(null);
  const [isLoadingAttribution, setIsLoadingAttribution] = useState(false);

  useEffect(() => {
    if (!campaign) return;
    setTitle(campaign.title || "");
    setHeadline(campaign.headline || "");
    setLocation(campaign.target_location || "");
    setRadiusKm(campaign.target_radius_km ?? undefined);
    setDailyCents(campaign.daily_budget_cents ?? undefined);
    setTotalCents(campaign.total_budget_cents ?? undefined);
    setDestinationUrl(campaign.destination_url || "");
    setStatus(campaign.status);
    setBoostCents(5000);
    setDetailTab("edit");
    setAttributionData(null);
  }, [campaign]);

  const loadAttribution = async () => {
    if (!campaign) return;
    setIsLoadingAttribution(true);
    try {
      const res = await getAdCampaignAttributionDetailFn({ data: { campaignId: campaign.id } });
      setAttributionData(res);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao carregar atribuição da campanha.");
    } finally {
      setIsLoadingAttribution(false);
    }
  };

  if (!campaign) return null;

  const ctr =
    campaign.impressions_count > 0
      ? ((campaign.clicks_count / campaign.impressions_count) * 100).toFixed(2)
      : "0.00";
  const cpcCents =
    campaign.spent_cents != null && campaign.clicks_count > 0
      ? Math.round(campaign.spent_cents / campaign.clicks_count)
      : null;

  const handleSave = async () => {
    if (!title.trim() || !totalCents || totalCents < 500) {
      toast.error("Informe um título válido e orçamento total mínimo de R$ 5,00.");
      return;
    }
    setIsSaving(true);
    try {
      await updateAdCampaign({
        data: {
          campaignId: campaign.id,
          title: title.trim(),
          headline: headline.trim() || null,
          target_location: location.trim() || null,
          target_radius_km: radiusKm ?? null,
          daily_budget_cents: dailyCents ?? null,
          total_budget_cents: totalCents,
          destination_url: destinationUrl.trim() || null,
          status,
        },
      });
      toast.success("Campanha atualizada.");
      await onChanged();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar campanha.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleBoost = async () => {
    if (!boostCents || boostCents < 1000) {
      toast.error("Valor mínimo de impulsionamento: R$ 10,00.");
      return;
    }
    setIsBoosting(true);
    try {
      const priorityDelta = Math.max(10, Math.round(boostCents / 100));
      await boostAdCampaignAtomic({
        data: {
          campaignId: campaign.id,
          amountCents: boostCents,
          priorityDelta,
        },
      });
      toast.success(`Impulsionamento de ${formatMoney(boostCents)} confirmado.`);
      await onChanged();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao impulsionar campanha.");
    } finally {
      setIsBoosting(false);
    }
  };

  const handleDuplicate = async () => {
    setIsDuplicating(true);
    try {
      await duplicateAdCampaign({ data: { campaignId: campaign.id } });
      toast.success("Cópia criada como pausada.");
      await onChanged();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao duplicar campanha.");
    } finally {
      setIsDuplicating(false);
    }
  };

  const handleDelete = () => {
    confirmActionToast("Deseja excluir esta campanha?", async () => {
      try {
        await deleteAdCampaign({ data: { campaignId: campaign.id } });
        toast.success("Campanha excluída.");
        await onChanged();
        onOpenChange(false);
      } catch (err: any) {
        toast.error(err?.message || "Erro ao excluir campanha.");
      }
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="wide" className="w-full sm:max-w-xl overflow-y-auto overscroll-contain p-6 space-y-6">
        <SheetHeader className="text-left space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-xs font-mono">
              {campaign.platform || "waesy_local"}
            </Badge>
            {campaign.external_campaign_id && (
              <Badge variant="secondary" className="text-xs font-mono">
                ID: {campaign.external_campaign_id}
              </Badge>
            )}
          </div>
          <SheetTitle className="text-base font-bold">Editar Campanha</SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Ajuste orçamento, segmentação, status ou aplique impulsionamento com valor escolhido.
          </SheetDescription>
        </SheetHeader>

        {/* Live Metrics Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-lg bg-muted/30 p-3">
            <span className="text-xs text-muted-foreground block">Impressões</span>
            <strong className="text-sm font-mono text-foreground">
              {campaign.impressions_count.toLocaleString("pt-BR")}
            </strong>
          </div>
          <div className="rounded-lg bg-muted/30 p-3">
            <span className="text-xs text-muted-foreground block">Cliques (CTR)</span>
            <strong className="text-sm font-mono text-foreground">
              {campaign.clicks_count} ({ctr}%)
            </strong>
          </div>
          <div className="rounded-lg bg-muted/30 p-3">
            <span className="text-xs text-muted-foreground block">Gasto Real</span>
            <strong className="text-sm font-mono text-foreground">
              {campaign.spent_cents == null ? "—" : formatMoney(campaign.spent_cents)}
            </strong>
          </div>
          <div className="rounded-lg bg-muted/30 p-3">
            <span className="text-xs text-muted-foreground block">CPC / Leads</span>
            <strong className="text-sm font-mono text-foreground">
              {cpcCents == null ? "—" : formatMoney(cpcCents)} · {campaign.leads_count || 0}
            </strong>
          </div>
        </div>

        {/* Sub-tab switch: Edição vs Atribuição Real */}
        <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-lg border border-border/40">
          <Button
            type="button"
            variant={detailTab === "edit" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setDetailTab("edit")}
            className="h-11 min-h-11 flex-1 rounded-md text-xs font-semibold focus-visible:ring-2"
          >
            Configuração
          </Button>
          <Button
            type="button"
            variant={detailTab === "attribution" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => {
              setDetailTab("attribution");
              if (!attributionData) loadAttribution();
            }}
            className="h-11 min-h-11 flex-1 rounded-md text-xs font-semibold focus-visible:ring-2"
          >
            Atribuição Real
          </Button>
        </div>

        {detailTab === "attribution" ? (
          <div className="space-y-4">
            {isLoadingAttribution ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                <span>Carregando pedidos, leads e lançamentos...</span>
              </div>
            ) : attributionData ? (
              <>
                <div className="rounded-lg border border-border/60 bg-muted/20 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">
                      Pedidos Pagos Atribuídos ({attributionData.attributedOrders?.length || 0})
                    </span>
                  </div>
                  {(attributionData.attributedOrders || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhum pedido pago vinculado por ID exato nesta campanha.
                    </p>
                  ) : (
                    <div className="divide-y divide-border/40">
                      {attributionData.attributedOrders.slice(0, 10).map((ord: any) => (
                        <div key={ord.id} className="py-2 flex items-center justify-between text-xs">
                          <span className="font-mono text-muted-foreground">{String(ord.id).slice(0, 8)}</span>
                          <strong className="font-mono text-foreground">{formatMoney(ord.total_cents)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border/60 bg-muted/20 p-4 space-y-2">
                  <span className="text-xs font-bold text-foreground block">
                    Leads Vinculados ({attributionData.attributedLeads?.length || 0})
                  </span>
                  {(attributionData.attributedLeads || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhum lead associado a esta campanha no CRM.
                    </p>
                  ) : (
                    <div className="divide-y divide-border/40">
                      {attributionData.attributedLeads.slice(0, 10).map((lead: any) => (
                        <div key={lead.id} className="py-2 flex items-center justify-between text-xs gap-2">
                          <span className="font-semibold text-foreground truncate">{lead.name}</span>
                          <Badge variant="outline" className="text-xs uppercase shrink-0">
                            {lead.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border/60 bg-muted/20 p-4 space-y-2">
                  <span className="text-xs font-bold text-foreground block">
                    Extrato de Cobrança ({attributionData.ledgerEntries?.length || 0})
                  </span>
                  {(attributionData.ledgerEntries || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhum lançamento de boost/campanha registrado.
                    </p>
                  ) : (
                    <div className="divide-y divide-border/40">
                      {attributionData.ledgerEntries.slice(0, 10).map((entry: any) => (
                        <div key={entry.id} className="py-2 flex items-center justify-between text-xs gap-2">
                          <span className="text-muted-foreground truncate">{entry.description || "Lançamento"}</span>
                          <strong className="font-mono text-foreground shrink-0">{formatMoney(entry.amount_cents)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Sem dados carregados.</p>
            )}
          </div>
        ) : (
        <>
        {/* Editable Fields */}
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Título</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} className="h-11 rounded-lg text-sm" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Chamada / Headline</Label>
            <Input value={headline} onChange={(e) => setHeadline(e.target.value)} className="h-11 rounded-lg text-sm" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as AdCampaign["status"])}>
              <SelectTrigger className="h-11 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Veiculando</SelectItem>
                <SelectItem value="paused">Pausada</SelectItem>
                <SelectItem value="draft">Rascunho</SelectItem>
                <SelectItem value="completed">Concluída</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Localidade</Label>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} className="h-11 rounded-lg text-sm" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Raio (km)</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={radiusKm ?? ""}
                onChange={(e) => setRadiusKm(e.target.value ? Number(e.target.value) : undefined)}
                className="h-11 rounded-lg text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Orçamento Diário</Label>
              <CurrencyField value={dailyCents} onChange={setDailyCents} className="h-11 rounded-lg text-sm" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Orçamento Total</Label>
              <CurrencyField value={totalCents} onChange={setTotalCents} className="h-11 rounded-lg text-sm" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">URL de Destino</Label>
            <Input
              value={destinationUrl}
              onChange={(e) => setDestinationUrl(e.target.value)}
              placeholder="https://..."
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>
        </div>

        {/* Configurable Boost Section */}
        <div className="rounded-lg border border-border/60 bg-muted/20 p-4 space-y-3">
          <div className="space-y-1">
            <span className="text-xs font-bold text-foreground block">Impulsionar Prioridade</span>
            <p className="text-xs text-muted-foreground">
              Escolha o valor do impulsionamento antes de confirmar no extrato.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <CurrencyField
              value={boostCents}
              onChange={setBoostCents}
              placeholder="Valor do boost"
              className="h-11 rounded-lg text-sm flex-1"
            />
            <Button
              type="button"
              variant="outline"
              disabled={isBoosting}
              onClick={handleBoost}
              className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
            >
              <Zap className="size-4" />
              <span>{isBoosting ? "Confirmando..." : "Impulsionar"}</span>
            </Button>
          </div>
        </div>

        {/* Bidirectional Navigation Links */}
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2">
            <Link to="/workspace/marketing/telemetria">
              <span>Telemetria</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2">
            <Link to="/workspace/marketing/pixels">
              <span>Pixels e CAPI</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2">
            <Link to="/workspace/crm" search={{ tab: undefined, search: undefined }}>
              <span>Leads no CRM</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/40">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDuplicating}
              onClick={handleDuplicate}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
            >
              <Copy className="size-4" />
              <span>Duplicar</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleDelete}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold text-destructive hover:text-destructive gap-2 focus-visible:ring-2"
            >
              <Trash2 className="size-4" />
              <span>Excluir</span>
            </Button>
          </div>

          <Button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="h-11 min-h-11 rounded-lg text-xs font-bold px-5 gap-2 focus-visible:ring-2"
          >
            {isSaving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Save className="size-4" />}
            <span>{isSaving ? "Salvando..." : "Salvar Alterações"}</span>
          </Button>
        </div>
        </>
        )}
      </SheetContent>
    </Sheet>
  );
}
