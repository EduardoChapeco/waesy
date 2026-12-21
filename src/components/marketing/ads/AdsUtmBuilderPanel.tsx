import { useMemo, useState } from "react";
import { Check, Copy, Download, Link2, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatUtmLinksToCsv, triggerTextDownload } from "@/lib/ad-tech/ads-csv";
import {
  deleteSavedUtmLink,
  generateUtmTrackingLink,
  type SavedUtmLink,
} from "@/services/ads.functions";

export interface AdsUtmBuilderPanelProps {
  initialLinks: SavedUtmLink[];
}

export function AdsUtmBuilderPanel({ initialLinks }: AdsUtmBuilderPanelProps) {
  const [links, setLinks] = useState<SavedUtmLink[]>(Array.isArray(initialLinks) ? initialLinks : []);
  const [search, setSearch] = useState("");
  const [label, setLabel] = useState("");
  const [utmPath, setUtmPath] = useState("/");
  const [utmSource, setUtmSource] = useState<"meta_ads" | "google_ads" | "tiktok_ads" | "whatsapp" | "influencer">("meta_ads");
  const [utmCampaign, setUtmCampaign] = useState("");
  const [utmMedium, setUtmMedium] = useState<"cpc" | "stories" | "feed" | "reels" | "search" | "shopping" | "direct">("cpc");
  const [utmContent, setUtmContent] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredLinks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return links;
    return links.filter(
      (l) =>
        l.label.toLowerCase().includes(q) ||
        l.campaign.toLowerCase().includes(q) ||
        l.source.toLowerCase().includes(q) ||
        l.trackingUrl.toLowerCase().includes(q),
    );
  }, [links, search]);

  const handleGenerate = async () => {
    if (!utmCampaign.trim()) {
      toast.error("Informe o nome da campanha.");
      return;
    }
    setIsGenerating(true);
    try {
      const res = await generateUtmTrackingLink({
        data: {
          targetPath: utmPath.trim() || "/",
          source: utmSource,
          campaignName: utmCampaign.trim(),
          medium: utmMedium,
          content: utmContent.trim() || undefined,
          label: label.trim() || undefined,
          persist: true,
        },
      });
      if (res.savedLink) {
        setLinks((prev) => {
          const exists = prev.some((item) => item.trackingUrl === res.savedLink!.trackingUrl);
          return exists ? prev : [res.savedLink!, ...prev];
        });
      }
      navigator.clipboard?.writeText(res.trackingUrl).catch(() => {});
      toast.success("Link UTM salvo e copiado.");
      setLabel("");
      setUtmContent("");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao gerar link UTM.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = (item: SavedUtmLink) => {
    navigator.clipboard.writeText(item.trackingUrl);
    setCopiedId(item.id);
    toast.success("Link copiado.");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteSavedUtmLink({ data: { id } });
      setLinks((prev) => prev.filter((item) => item.id !== id));
      toast.success("Link removido.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover link.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    const csv = formatUtmLinksToCsv(links);
    triggerTextDownload(`waesy-links-utm-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv;charset=utf-8");
    toast.success(`${links.length} link(s) exportado(s).`);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border/60 bg-card p-5 space-y-5">
        <div className="border-b border-border/40 pb-3">
          <h2 className="text-base font-bold text-foreground">Gerador de Links UTM</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Links salvos automaticamente no servidor e deduplicados por URL canônica.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Rótulo Interno</Label>
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ex: Stories Black Friday"
              className="h-11 rounded-lg text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Página de Destino</Label>
            <Input
              value={utmPath}
              onChange={(e) => setUtmPath(e.target.value)}
              placeholder="/ ou /produto/exemplo"
              className="h-11 rounded-lg text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Campanha (utm_campaign)</Label>
            <Input
              value={utmCampaign}
              onChange={(e) => setUtmCampaign(e.target.value)}
              placeholder="Ex: promocao_verao"
              className="h-11 rounded-lg text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Origem (utm_source)</Label>
            <Select value={utmSource} onValueChange={(v) => setUtmSource(v as any)}>
              <SelectTrigger className="h-11 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="meta_ads">Meta Ads</SelectItem>
                <SelectItem value="google_ads">Google Ads</SelectItem>
                <SelectItem value="tiktok_ads">TikTok Ads</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="influencer">Influenciador</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Mídia (utm_medium)</Label>
            <Select value={utmMedium} onValueChange={(v) => setUtmMedium(v as any)}>
              <SelectTrigger className="h-11 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cpc">Anúncio Pago (CPC)</SelectItem>
                <SelectItem value="stories">Stories</SelectItem>
                <SelectItem value="feed">Feed</SelectItem>
                <SelectItem value="reels">Reels</SelectItem>
                <SelectItem value="search">Busca</SelectItem>
                <SelectItem value="shopping">Shopping</SelectItem>
                <SelectItem value="direct">Direto</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Conteúdo (utm_content)</Label>
            <Input
              value={utmContent}
              onChange={(e) => setUtmContent(e.target.value)}
              placeholder="Opcional: video_01"
              className="h-11 rounded-lg text-xs"
            />
          </div>
        </div>

        <Button
          type="button"
          disabled={isGenerating || !utmCampaign.trim()}
          onClick={handleGenerate}
          className="h-11 min-h-11 rounded-lg text-xs font-bold px-5 gap-2 focus-visible:ring-2"
        >
          {isGenerating ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Link2 className="size-4" />}
          <span>{isGenerating ? "Salvando..." : "Gerar e Salvar Link"}</span>
        </Button>
      </div>

      {/* Persistent History */}
      <div className="rounded-lg border border-border/60 bg-card overflow-hidden">
        <div className="p-4 bg-muted/20 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
            Links Salvos ({filteredLinks.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar links..."
              className="h-11 rounded-lg text-xs w-full sm:w-56"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={links.length === 0}
              onClick={handleExportCsv}
              className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
            >
              <Download className="size-3.5" />
              <span>Exportar CSV</span>
            </Button>
          </div>
        </div>

        {filteredLinks.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            Nenhum link UTM salvo ainda.
          </div>
        ) : (
          <div className="divide-y divide-border/40">
            {filteredLinks.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-foreground">{item.label}</span>
                    <Badge variant="outline" className="text-xs font-mono">
                      {item.source} / {item.medium}
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground break-all">{item.trackingUrl}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopy(item)}
                    className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-1 focus-visible:ring-2"
                  >
                    {copiedId === item.id ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    <span>{copiedId === item.id ? "Copiado" : "Copiar"}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item.id)}
                    aria-label="Excluir link UTM"
                    className="size-11 min-h-11 rounded-lg text-destructive hover:text-destructive focus-visible:ring-2"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
