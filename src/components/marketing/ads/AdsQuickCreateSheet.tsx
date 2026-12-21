import { useState, type FormEvent } from "react";
import { Eye, Image as ImageIcon, Loader2, MapPin, Megaphone, Zap } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MediaUploader } from "@/components/ui/media-uploader";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { createAdCampaign } from "@/services/ads.functions";

const QUICK_FORMATS = [
  { id: "post_patrocinado", title: "Feed (1:1)", aspect: 1 },
  { id: "banner_destaque", title: "Banner (21:9)", aspect: 21 / 9 },
  { id: "story_patrocinado", title: "Story (9:16)", aspect: 9 / 16 },
] as const;

export interface AdsQuickCreateSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void> | void;
}

export function AdsQuickCreateSheet({ open, onOpenChange, onCreated }: AdsQuickCreateSheetProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formHeadline, setFormHeadline] = useState("");
  const [formFormat, setFormFormat] = useState<string>("post_patrocinado");
  const [formMediaUrl, setFormMediaUrl] = useState("");
  const [formLocation, setFormLocation] = useState("");
  const [formRadiusKm, setFormRadiusKm] = useState<number | undefined>();
  const [formDailyCents, setFormDailyCents] = useState<number | undefined>();
  const [formTotalCents, setFormTotalCents] = useState<number | undefined>();
  const [idempotencyKey, setIdempotencyKey] = useState(() => `ad_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  const currentFormatConfig = QUICK_FORMATS.find((f) => f.id === formFormat) || QUICK_FORMATS[0];

  const resetForm = () => {
    setFormTitle("");
    setFormHeadline("");
    setFormMediaUrl("");
    setFormLocation("");
    setFormRadiusKm(undefined);
    setFormDailyCents(undefined);
    setFormTotalCents(undefined);
    setIdempotencyKey(`ad_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      toast.error("Informe o nome da campanha.");
      return;
    }
    if (
      !formLocation.trim() ||
      !Number.isInteger(formRadiusKm) ||
      !formRadiusKm ||
      !Number.isInteger(formDailyCents) ||
      !formDailyCents ||
      !Number.isInteger(formTotalCents) ||
      !formTotalCents
    ) {
      toast.error("Informe localidade, raio, orçamento diário e limite total.");
      return;
    }

    setIsSubmitting(true);
    try {
      await createAdCampaign({
        data: {
          title: formTitle.trim(),
          headline: formHeadline.trim() || undefined,
          format: formFormat as any,
          media_url: formMediaUrl || undefined,
          target_location: formLocation.trim(),
          target_radius_km: formRadiusKm,
          daily_budget_cents: formDailyCents,
          total_budget_cents: formTotalCents,
          objective: "whatsapp_leads",
          destination_type: "whatsapp",
          idempotency_key: idempotencyKey,
        },
      });
      toast.success("Campanha criada e ativada com sucesso.");
      resetForm();
      onOpenChange(false);
      await onCreated();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao criar campanha rápida.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const canSubmit =
    !isSubmitting &&
    Boolean(formTitle.trim()) &&
    Boolean(formLocation.trim()) &&
    Number.isInteger(formRadiusKm) &&
    Boolean(formRadiusKm) &&
    Number.isInteger(formDailyCents) &&
    (formDailyCents || 0) >= 500 &&
    Number.isInteger(formTotalCents) &&
    (formTotalCents || 0) >= 500;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="wide" className="w-full sm:max-w-2xl overflow-y-auto overscroll-contain p-6 space-y-6">
        <SheetHeader className="space-y-1 text-left">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-primary/10 text-primary">
              <Zap className="size-4" />
            </span>
            <SheetTitle className="text-base font-bold">Novo Anúncio Rápido</SheetTitle>
          </div>
          <SheetDescription className="text-xs text-muted-foreground">
            Defina formato, criativo e orçamento. Chave de idempotência ativa contra cobrança duplicada.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label className="text-xs font-bold">Posicionamento</Label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {QUICK_FORMATS.map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setFormFormat(fmt.id)}
                  className={`p-3 rounded-lg border text-left transition-colors min-h-11 ${
                    formFormat === fmt.id
                      ? "border-primary bg-primary/5 text-primary font-bold"
                      : "border-border/60 hover:bg-muted/30 text-muted-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  <p className="text-xs">{fmt.title}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Título da Campanha</Label>
              <Input
                placeholder="Ex: Promoção de Quarta-Feira"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                required
                className="h-11 rounded-lg text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Chamada / Headline</Label>
              <Input
                placeholder="Ex: Peça pelo WhatsApp com condição especial"
                value={formHeadline}
                onChange={(e) => setFormHeadline(e.target.value)}
                className="h-11 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold">Imagem do Criativo</Label>
            <MediaUploader
              value={formMediaUrl ? [formMediaUrl] : []}
              onChange={(urls) => setFormMediaUrl(urls[0] || "")}
              maxFiles={1}
            />
          </div>

          <div className="p-4 rounded-lg bg-muted/40 border border-border/40 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
              <span className="flex items-center gap-2">
                <Eye className="size-3.5 text-primary" />
                Prévia
              </span>
              <span>{currentFormatConfig.title}</span>
            </div>
            <div
              className="w-full rounded-lg overflow-hidden bg-background border border-border/60 relative flex items-center justify-center"
              style={{
                aspectRatio: `${currentFormatConfig.aspect}`,
                maxHeight: formFormat === "banner_destaque" ? "140px" : "200px",
              }}
            >
              {formMediaUrl ? (
                <img src={formMediaUrl} alt="Prévia" className="size-full object-cover" />
              ) : (
                <div className="text-center p-4 text-muted-foreground flex flex-col items-center gap-1">
                  <ImageIcon className="size-6 opacity-40" />
                  <span className="text-xs">Sem imagem enviada</span>
                </div>
              )}
              <div className="absolute top-2 left-2">
                <Badge className="bg-foreground/80 text-background text-xs font-bold">
                  Patrocinado
                </Badge>
              </div>
            </div>
            <div className="text-xs space-y-1 pt-1">
              <p className="font-bold text-foreground truncate">
                {formHeadline || formTitle || "Título da chamada"}
              </p>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <MapPin className="size-3" />
                <span>
                  {formLocation || "Localidade não informada"}
                  {formRadiusKm ? ` (${formRadiusKm} km)` : ""}
                </span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Localidade</Label>
              <Input
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="Ex: São Miguel do Oeste"
                className="h-11 rounded-lg text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Raio (km)</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={formRadiusKm ?? ""}
                onChange={(e) => setFormRadiusKm(e.target.value ? Number(e.target.value) : undefined)}
                placeholder="1 a 100"
                className="h-11 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Orçamento Diário</Label>
              <CurrencyField
                value={formDailyCents}
                onChange={setFormDailyCents}
                placeholder="Informe o valor"
                className="h-11 rounded-lg text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Orçamento Total</Label>
              <CurrencyField
                value={formTotalCents}
                onChange={setFormTotalCents}
                placeholder="Informe o valor"
                className="h-11 rounded-lg text-sm"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={!canSubmit}
            className="w-full h-12 rounded-lg text-sm font-bold min-h-11 gap-2 focus-visible:ring-2"
          >
            {isSubmitting ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Megaphone className="size-4" />
            )}
            <span>{isSubmitting ? "Publicando..." : "Publicar Anúncio"}</span>
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
