import { useState } from "react";
import { Image as ImageIcon, Loader2, Mic, MicOff, Send, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CampaignDynamicBlock } from "@/components/marketing/campaign-dynamic-block";
import { TravelPromoFlyerModal } from "@/components/tourism/promotional-flyer/travel-promo-flyer-modal";
import { formatMoney } from "@/lib/money";
import {
  dispatchExternalMetaOrGoogleCampaign,
  generateAiAdCreativeFromCatalog,
} from "@/services/ads.functions";
import type { DynamicRenderableBlock } from "@/types/ad-tech-mcp";

export interface AdsAssistantMcpPanelProps {
  storeTargets: any;
  tierStatus: any;
  mcpPrompt: string;
  onMcpPromptChange: (value: string) => void;
  isGeneratingMcp: boolean;
  isListeningVoice: boolean;
  dynamicBlock: DynamicRenderableBlock | null;
  diagnosticsReport: any;
  onToggleVoice: () => void;
  onGenerateMcp: (customPrompt?: string) => void;
  onDismissBlock: () => void;
  onDismissDiagnostics: () => void;
  onDraftSaved: () => Promise<void> | void;
  onOpenUpsell: () => void;
}

const PROMPT_SUGGESTIONS = [
  "Verificar contas Google e Meta",
  "Promoção local de R$ 50/dia",
  "Campanha relâmpago de R$ 30/dia",
  "Análise de conversão da semana",
  "Produtos mais vendidos no Instagram",
];

export function AdsAssistantMcpPanel({
  storeTargets,
  tierStatus,
  mcpPrompt,
  onMcpPromptChange,
  isGeneratingMcp,
  isListeningVoice,
  dynamicBlock,
  diagnosticsReport,
  onToggleVoice,
  onGenerateMcp,
  onDismissBlock,
  onDismissDiagnostics,
  onDraftSaved,
  onOpenUpsell,
}: AdsAssistantMcpPanelProps) {
  const [selectedCatalogItemId, setSelectedCatalogItemId] = useState("");
  const [aiPlatform, setAiPlatform] = useState<"meta_instagram" | "google_search">("meta_instagram");
  const [aiDailyBudgetCents, setAiDailyBudgetCents] = useState<number | undefined>();
  const [aiTargetLocation, setAiTargetLocation] = useState("");
  const [aiTargetRadiusKm, setAiTargetRadiusKm] = useState<number | undefined>();
  const [aiCreativePreview, setAiCreativePreview] = useState<any>(null);
  const [isGeneratingAiCreative, setIsGeneratingAiCreative] = useState(false);
  const [isPublishingExternal, setIsPublishingExternal] = useState(false);
  const [isPromoFlyerOpen, setIsPromoFlyerOpen] = useState(false);

  const catalogItems = storeTargets?.offerings || storeTargets?.products || [];

  const handleGenerateFromCatalog = async () => {
    if (!tierStatus?.isMaxUnlocked) {
      onOpenUpsell();
      return;
    }
    if (!selectedCatalogItemId) {
      toast.error("Selecione um item publicado no catálogo.");
      return;
    }
    const selectedItem = catalogItems.find((item: any) => item.id === selectedCatalogItemId);
    setIsGeneratingAiCreative(true);
    try {
      const res = await generateAiAdCreativeFromCatalog({
        data: {
          itemType: selectedItem?.item_type || "product",
          itemId: selectedCatalogItemId,
          platform: aiPlatform,
        },
      });
      setAiCreativePreview(res);
      toast.success("Criativo gerado com sucesso.");
    } catch (err: any) {
      toast.error(err?.message || "Falha ao gerar criativo.");
    } finally {
      setIsGeneratingAiCreative(false);
    }
  };

  const handlePublishExternal = async () => {
    if (!aiCreativePreview || !aiDailyBudgetCents || !aiTargetLocation.trim() || !aiTargetRadiusKm) return;
    setIsPublishingExternal(true);
    try {
      await dispatchExternalMetaOrGoogleCampaign({
        data: {
          platform: aiPlatform === "google_search" ? "google_ads" : "meta_ads",
          campaignTitle: aiCreativePreview.creative.headline,
          dailyBudgetCents: aiDailyBudgetCents,
          durationDays: 7,
          productId: aiCreativePreview.itemId,
          headline: aiCreativePreview.creative.headline,
          bodyCopy: aiCreativePreview.creative.bodyCopy,
          callToAction: aiCreativePreview.creative.callToActionLabel,
          imageUrl: aiCreativePreview.imageUrl || undefined,
          destinationUrl: aiCreativePreview.destinationUrl,
          targetLocation: aiTargetLocation.trim(),
          targetRadiusKm: aiTargetRadiusKm,
        },
      });
      toast.success("Campanha enviada e registrada no extrato.");
      setAiCreativePreview(null);
      await onDraftSaved();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao publicar campanha.");
    } finally {
      setIsPublishingExternal(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* MCP Prompt & Voice Assistant */}
      <div className="rounded-lg border border-border/60 bg-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Wand2 className="size-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">Assistente IA e MCP</h2>
            <Badge variant="outline" className="text-xs font-mono">
              Google + Meta + Voz
            </Badge>
          </div>
          {(dynamicBlock || diagnosticsReport) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onDismissBlock();
                onDismissDiagnostics();
              }}
              className="h-11 min-h-11 text-xs focus-visible:ring-2"
            >
              Limpar
            </Button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onGenerateMcp();
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Input
              value={mcpPrompt}
              onChange={(e) => onMcpPromptChange(e.target.value)}
              placeholder="Ex: Cria anúncio no Instagram de R$ 50/dia ou diagnosticar queda no Google Ads"
              disabled={isGeneratingMcp}
              className="h-11 rounded-lg text-xs bg-muted/20 border-border/60 pr-12 focus-visible:ring-2"
            />
            <button
              type="button"
              onClick={onToggleVoice}
              aria-label={isListeningVoice ? "Parar reconhecimento de voz" : "Falar comando"}
              className={`absolute right-1 top-1/2 -translate-y-1/2 size-10 rounded-lg flex items-center justify-center transition-colors ${
                isListeningVoice
                  ? "bg-destructive text-destructive-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
            >
              {isListeningVoice ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            </button>
          </div>
          <Button
            type="submit"
            disabled={isGeneratingMcp || !mcpPrompt.trim()}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0 focus-visible:ring-2"
          >
            {isGeneratingMcp ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Send className="size-4" />
            )}
            <span className="hidden sm:inline">{isGeneratingMcp ? "Processando..." : "Executar"}</span>
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {PROMPT_SUGGESTIONS.map((sug) => (
            <button
              key={sug}
              type="button"
              disabled={isGeneratingMcp}
              onClick={() => {
                onMcpPromptChange(sug);
                onGenerateMcp(sug);
              }}
              className="text-xs px-3 py-2 min-h-11 rounded-lg border border-border/60 bg-muted/20 hover:bg-muted/40 text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {sug}
            </button>
          ))}
        </div>
      </div>

      {/* Diagnostics Report */}
      {diagnosticsReport && (
        <div className="rounded-lg border border-border/60 bg-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="secondary" className="text-xs">Diagnóstico MCP</Badge>
                <span className="text-xs font-mono text-muted-foreground">
                  Gasto: {formatMoney(diagnosticsReport.totalRealSpendCents || 0)} · Receita: {formatMoney(diagnosticsReport.attributedRevenueCents || 0)}
                </span>
              </div>
              <h3 className="text-sm font-bold text-foreground">Saúde Google Ads e Meta Ads</h3>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onDismissDiagnostics}
              className="h-11 min-h-11 text-xs focus-visible:ring-2"
            >
              Fechar
            </Button>
          </div>
          {diagnosticsReport.aiExecutiveSummary && (
            <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 text-xs text-foreground leading-relaxed whitespace-pre-line">
              {diagnosticsReport.aiExecutiveSummary}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(diagnosticsReport.findings || []).map((f: any, idx: number) => (
              <div key={idx} className="p-3 rounded-lg bg-muted/30 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">{f.title}</span>
                  <Badge
                    variant={f.severity === "critical" ? "destructive" : f.severity === "warning" ? "secondary" : "outline"}
                    className="text-xs uppercase"
                  >
                    {f.platform} · {f.severity}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{f.diagnosis}</p>
                <p className="text-xs font-semibold text-foreground">Ação: {f.recommendedAction}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dynamic Block (Human-in-the-loop Draft Card) */}
      {dynamicBlock && (
        <CampaignDynamicBlock
          block={dynamicBlock}
          onApproved={async () => {
            onDismissBlock();
            toast.success("Rascunho salvo como pausado no Waesy. Nenhum anúncio externo foi publicado.");
            await onDraftSaved();
          }}
          onDismiss={onDismissBlock}
        />
      )}

      {/* Catalog AI Ad Builder */}
      <div className="rounded-lg border border-border/60 bg-card p-4 sm:p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-foreground">Criar Anúncio do Catálogo</h3>
          <p className="text-xs text-muted-foreground">
            Gere headline e texto a partir de um item publicado na sua loja.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs font-semibold">Item do Catálogo</Label>
            <Select value={selectedCatalogItemId} onValueChange={setSelectedCatalogItemId}>
              <SelectTrigger className="h-11 rounded-lg text-xs">
                <SelectValue placeholder="Selecione um item..." />
              </SelectTrigger>
              <SelectContent>
                {catalogItems.map((prod: any) => (
                  <SelectItem key={prod.id} value={prod.id} className="text-xs">
                    {prod.entity_label ? `[${prod.entity_label}] ` : ""}
                    {prod.title} — {formatMoney(prod.price_cents || 0)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Canal</Label>
            <Select value={aiPlatform} onValueChange={(v) => setAiPlatform(v as any)}>
              <SelectTrigger className="h-11 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="meta_instagram">Meta / Instagram</SelectItem>
                <SelectItem value="google_search">Google Search</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Orçamento Diário</Label>
            <CurrencyField
              value={aiDailyBudgetCents}
              onChange={setAiDailyBudgetCents}
              placeholder="Informe o valor"
              className="h-11 rounded-lg text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Cidade ou Região</Label>
            <Input
              value={aiTargetLocation}
              onChange={(e) => setAiTargetLocation(e.target.value)}
              placeholder="Informe a localidade"
              className="h-11 rounded-lg text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Raio (km)</Label>
            <Input
              type="number"
              min={1}
              max={100}
              value={aiTargetRadiusKm ?? ""}
              onChange={(e) => setAiTargetRadiusKm(e.target.value ? Number(e.target.value) : undefined)}
              placeholder="1 a 100"
              className="h-11 rounded-lg text-sm"
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            disabled={isGeneratingAiCreative}
            onClick={handleGenerateFromCatalog}
            className="h-11 min-h-11 rounded-lg text-xs font-semibold px-4 focus-visible:ring-2"
          >
            {isGeneratingAiCreative ? "Gerando..." : "Gerar Criativo"}
          </Button>
        </div>

        {aiCreativePreview && (
          <div className="p-4 rounded-lg bg-muted/20 border border-border/40 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold uppercase text-primary block">Prévia do Criativo</span>
                <p className="text-sm font-semibold text-foreground">{aiCreativePreview.creative.headline}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsPromoFlyerOpen(true)}
                  className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
                >
                  <Wand2 className="size-4" />
                  <span>Estúdio Visual</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    isPublishingExternal ||
                    !aiDailyBudgetCents ||
                    aiDailyBudgetCents < 1000 ||
                    !aiTargetLocation.trim() ||
                    !aiTargetRadiusKm
                  }
                  onClick={handlePublishExternal}
                  className="h-11 min-h-11 rounded-lg text-xs font-bold px-4 focus-visible:ring-2"
                >
                  {isPublishingExternal ? "Publicando..." : "Publicar Campanha"}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {aiCreativePreview.imageUrl ? (
                <div className="relative aspect-square rounded-lg overflow-hidden border border-border/40 max-w-xs">
                  <img
                    src={aiCreativePreview.imageUrl}
                    alt={aiCreativePreview.creative.headline}
                    className="size-full object-cover"
                  />
                </div>
              ) : (
                <div className="aspect-square rounded-lg border border-dashed border-border/60 p-4 flex flex-col items-center justify-center text-center max-w-xs">
                  <ImageIcon className="size-8 text-muted-foreground mb-2" />
                  <p className="text-xs text-muted-foreground">Sem imagem no catálogo</p>
                </div>
              )}
              <div className="md:col-span-2 space-y-2">
                <p className="text-xs text-foreground leading-relaxed whitespace-pre-line bg-background p-3 rounded-lg border border-border/40">
                  {aiCreativePreview.creative.bodyCopy}
                </p>
                <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                  <span>{aiCreativePreview.canvasSpec.width}x{aiCreativePreview.canvasSpec.height}</span>
                  <span>·</span>
                  <span>{aiCreativePreview.canvasSpec.aspectRatio}</span>
                  <span>·</span>
                  <span className="text-primary font-sans font-semibold">
                    {aiCreativePreview.creative.callToActionLabel}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {aiCreativePreview && (
        <TravelPromoFlyerModal
          open={isPromoFlyerOpen}
          onOpenChange={setIsPromoFlyerOpen}
          initialData={{
            title: aiCreativePreview.creative?.headline || "Oferta Especial",
            destination: aiTargetLocation || "Oferta Especial",
            priceCents: typeof aiDailyBudgetCents === "number" ? aiDailyBudgetCents : null,
            backgroundImageUrl: aiCreativePreview.imageUrl || null,
            promoBadge: aiCreativePreview.creative?.callToActionLabel || "Destaque",
            storeName: storeTargets?.storeName || "Sua Marca",
            niche: storeTargets?.niche || storeTargets?.segment || "geral",
          }}
        />
      )}
    </div>
  );
}
