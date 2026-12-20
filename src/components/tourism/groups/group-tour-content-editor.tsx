import React, { useMemo, useState } from "react";
import {
  Building2,
  Bus,
  Compass,
  Eye,
  FileText,
  Globe,
  Loader2,
  MapPin,
  Monitor,
  Plus,
  Printer,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProposalCanvasRenderer } from "@/components/tourism/studio/proposal-canvas-renderer";
import { ProposalWebShowcase } from "@/components/tourism/studio/proposal-web-showcase";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/ui/image-upload";
import { MediaGalleryField } from "@/components/ui/media-gallery-field";
import { ProposalWebPageBuilder } from "@/components/tourism/studio/proposal-web-page-builder";
import { blueprintFromGroupTour, blueprintToTravelProposalDTO } from "@/lib/tourism/travel-blueprint";
import {
  buildDefaultWebPageConfig,
  type ProposalMediaItem,
  type ProposalWebPageDTO,
} from "@/lib/tourism/proposal-normalization";
import { updateGroupTourContent, type GroupTourDTO } from "@/services/group-tours.functions";
import { updateGroupTourSeatPolicyFn } from "@/services/group-tour-seats-and-closing.functions";
import { formatMoney } from "@/lib/money";
import { calcDepositAndBalancePlan } from "@/lib/pricing/price-calculator";

interface GroupTourContentEditorProps {
  tour: GroupTourDTO;
  onTourUpdated: (next: GroupTourDTO) => void;
}

export function GroupTourContentEditor({
  tour,
  onTourUpdated,
}: GroupTourContentEditorProps) {
  const [title, setTitle] = useState(tour.title || "");
  const [subtitle, setSubtitle] = useState(tour.subtitle || "");
  const [destination, setDestination] = useState(tour.destination || "");
  const [departureCity, setDepartureCity] = useState(tour.departure_city || "");
  const [departureDate, setDepartureDate] = useState(tour.departure_date || "");
  const [departureTime, setDepartureTime] = useState(tour.departure_time || "06:00");
  const [returnDate, setReturnDate] = useState(tour.return_date || "");
  const [returnTime, setReturnTime] = useState(tour.return_time || "20:00");
  const [priceReais, setPriceReais] = useState(
    tour.price_cents > 0 ? (tour.price_cents / 100).toFixed(2) : "0.00",
  );
  const [coverImageUrl, setCoverImageUrl] = useState(tour.cover_image_url || "");
  const [notes, setNotes] = useState(tour.notes || "");
  const [paymentConditions, setPaymentConditions] = useState(tour.payment_conditions || "");
  const [applyDepositRule, setApplyDepositRule] = useState<boolean>(Boolean((tour as any).apply_deposit_rule));
  const [depositPercent, setDepositPercent] = useState<number>(Number((tour as any).deposit_percent) || 10);
  const [fullPaymentBeforeDeparture, setFullPaymentBeforeDeparture] = useState<boolean>(
    (tour as any).full_payment_before_departure !== undefined ? Boolean((tour as any).full_payment_before_departure) : true
  );

  const [media, setMedia] = useState<ProposalMediaItem[]>(
    Array.isArray(tour.media) ? tour.media : [],
  );
  const [hotels, setHotels] = useState<any[]>(
    Array.isArray(tour.hotels) ? tour.hotels : [],
  );
  const [boardingPoints, setBoardingPoints] = useState<
    Array<{ city: string; time: string; location: string }>
  >(Array.isArray(tour.boarding_points) ? tour.boarding_points : []);
  const [transfers, setTransfers] = useState<any[]>(
    Array.isArray(tour.transfers) ? tour.transfers : [],
  );
  const [toursList, setToursList] = useState<any[]>(
    Array.isArray(tour.tours) ? tour.tours : [],
  );
  const [itinerary, setItinerary] = useState<any[]>(
    Array.isArray(tour.itinerary) ? tour.itinerary : [],
  );
  const [includedText, setIncludedText] = useState(
    Array.isArray(tour.included_items) ? tour.included_items.join("\n") : "",
  );
  const [excludedText, setExcludedText] = useState(
    Array.isArray(tour.excluded_items) ? tour.excluded_items.join("\n") : "",
  );
  const [webPageConfig, setWebPageConfig] = useState<ProposalWebPageDTO | null>(
    tour.web_page_config || null,
  );
  const [cruiseShipName, setCruiseShipName] = useState<string>(tour.cruise_details?.ship_name || "");
  const [cruiseCabinDeck, setCruiseCabinDeck] = useState<string>(tour.cruise_details?.cabin_deck || "");
  const [cruisePort, setCruisePort] = useState<string>(tour.cruise_details?.embarkation_port || "");
  const [flightAirline, setFlightAirline] = useState<string>(tour.flight_details?.airline || "");
  const [flightLocator, setFlightLocator] = useState<string>(tour.flight_details?.locator_pnr || "");
  const [flightBaggage, setFlightBaggage] = useState<string>(tour.flight_details?.baggage_allowance || "");

  const [subTab, setSubTab] = useState<"editorial" | "webpage">("editorial");
  const [webPreviewMode, setWebPreviewMode] = useState<"editor" | "desktop" | "mobile">("editor");
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const priceCents = useMemo(() => {
    const num = Number(String(priceReais).replace(",", "."));
    return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
  }, [priceReais]);

  const includedItems = useMemo(
    () =>
      includedText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    [includedText],
  );

  const excludedItems = useMemo(
    () =>
      excludedText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    [excludedText],
  );

  const draftTour: GroupTourDTO = useMemo(
    () => ({
      ...tour,
      title,
      subtitle: subtitle || null,
      destination,
      departure_city: departureCity,
      departure_date: departureDate,
      departure_time: departureTime,
      return_date: returnDate,
      return_time: returnTime,
      price_cents: priceCents,
      cover_image_url: coverImageUrl || null,
      notes: notes || null,
      payment_conditions: paymentConditions || null,
      boarding_points: boardingPoints,
      hotels,
      transfers,
      tours: toursList,
      itinerary,
      media,
      included_items: includedItems,
      excluded_items: excludedItems,
      web_page_config: webPageConfig,
    }),
    [
      tour,
      title,
      subtitle,
      destination,
      departureCity,
      departureDate,
      departureTime,
      returnDate,
      returnTime,
      priceCents,
      coverImageUrl,
      notes,
      paymentConditions,
      boardingPoints,
      hotels,
      transfers,
      toursList,
      itinerary,
      media,
      includedItems,
      excludedItems,
      webPageConfig,
    ],
  );

  const previewProposal = useMemo(
    () => blueprintToTravelProposalDTO(blueprintFromGroupTour(draftTour)),
    [draftTour],
  );

  const handleSaveAll = async (overrideWebPage?: ProposalWebPageDTO | null) => {
    if (!title.trim() || !destination.trim()) {
      toast.error("Informe o título e destino da excursão.");
      return;
    }
    setIsSaving(true);
    try {
      const nextWeb = overrideWebPage !== undefined ? overrideWebPage : webPageConfig;
      await updateGroupTourContent({
        data: {
          id: tour.id,
          title: title.trim(),
          subtitle: subtitle.trim() || null,
          destination: destination.trim(),
          departureCity: departureCity.trim() || "Origem",
          departureDate: departureDate || undefined,
          departureTime: departureTime || "06:00",
          returnDate: returnDate || undefined,
          returnTime: returnTime || "20:00",
          priceCents,
          notes: notes.trim() || null,
          coverImageUrl: coverImageUrl.trim() || null,
          includedItems,
          excludedItems,
          boardingPoints,
          hotels,
          transfers,
          tours: toursList,
          itinerary,
          media,
          paymentConditions: paymentConditions.trim() || null,
          applyDepositRule,
          depositPercent: applyDepositRule ? depositPercent : 0,
          fullPaymentBeforeDeparture: applyDepositRule && fullPaymentBeforeDeparture,
          webPageConfig: nextWeb,
        },
      });
      if (tour.transport_mode === "cruise" || tour.transport_mode === "flight") {
        await updateGroupTourSeatPolicyFn({
          data: {
            tourId: tour.id,
            cruiseDetails:
              tour.transport_mode === "cruise"
                ? {
                    ship_name: cruiseShipName.trim() || undefined,
                    cabin_deck: cruiseCabinDeck.trim() || undefined,
                    embarkation_port: cruisePort.trim() || undefined,
                  }
                : undefined,
            flightDetails:
              tour.transport_mode === "flight"
                ? {
                    airline: flightAirline.trim() || undefined,
                    locator_pnr: flightLocator.trim() || undefined,
                    baggage_allowance: flightBaggage.trim() || undefined,
                  }
                : undefined,
          },
        }).catch(() => {});
      }
      onTourUpdated({
        ...draftTour,
        web_page_config: nextWeb,
      });
      toast.success("Conteúdo e Página Web da excursão salvos!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar conteúdo da excursão.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-card border border-border">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={subTab === "editorial" ? "secondary" : "ghost"}
            onClick={() => setSubTab("editorial")}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Bus className="size-4" />
            <span>Dados & Mídias</span>
          </Button>
          <Button
            type="button"
            variant={subTab === "webpage" ? "secondary" : "ghost"}
            onClick={() => setSubTab("webpage")}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Globe className="size-4" />
            <span>Página Web Editorial</span>
          </Button>
        </div>

        <Button
          type="button"
          disabled={isSaving}
          onClick={() => handleSaveAll()}
          className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isSaving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Save className="size-4" />}
          <span>{isSaving ? "Salvando..." : "Salvar Excursão"}</span>
        </Button>
      </div>

      {subTab === "webpage" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-muted/30 border border-border">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Sparkles className="size-4 text-primary" />
              <span>Personalize blocos, ordem das seções, tema visual e pré-visualize antes de publicar.</span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant={webPreviewMode === "editor" ? "default" : "outline"}
                onClick={() => setWebPreviewMode("editor")}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Globe className="size-4" />
                <span>Construtor</span>
              </Button>
              <Button
                type="button"
                variant={webPreviewMode === "desktop" ? "default" : "outline"}
                onClick={() => setWebPreviewMode("desktop")}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Monitor className="size-4" />
                <span>Preview Desktop</span>
              </Button>
              <Button
                type="button"
                variant={webPreviewMode === "mobile" ? "default" : "outline"}
                onClick={() => setWebPreviewMode("mobile")}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Smartphone className="size-4" />
                <span>Preview Mobile</span>
              </Button>
            </div>
          </div>

          {webPreviewMode === "editor" ? (
            <div className="p-4 rounded-xl bg-card border border-border">
              <ProposalWebPageBuilder
                proposal={previewProposal}
                onChange={(patch) => {
                  if (patch.web_page !== undefined) {
                    setWebPageConfig(patch.web_page || null);
                  }
                }}
                onSaveOverride={async (cfg) => {
                  setWebPageConfig(cfg);
                  await handleSaveAll(cfg);
                }}
              />
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-muted/30 border border-border flex justify-center">
              <div
                className={
                  webPreviewMode === "mobile"
                    ? "w-full max-w-sm rounded-2xl border border-border bg-background overflow-hidden"
                    : "w-full max-w-5xl rounded-2xl border border-border bg-background overflow-hidden"
                }
              >
                <ProposalWebShowcase
                  proposal={previewProposal}
                  ctaLabel="Reservar Poltrona & Vaga"
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Bloco Básico */}
          <div className="p-5 rounded-xl bg-card border border-border space-y-4">
            <h3 className="text-sm font-bold text-foreground">Informações Principais</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Título da Excursão</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="h-11 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Subtítulo Editorial</Label>
                <Input
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Resumo atrativo para a vitrine"
                  className="h-11 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Destino</Label>
                <Input
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="h-11 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Cidade Principal de Saída</Label>
                <Input
                  value={departureCity}
                  onChange={(e) => setDepartureCity(e.target.value)}
                  className="h-11 text-xs rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Data Saída</Label>
                  <Input
                    type="date"
                    value={departureDate}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    className="h-11 text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Hora Saída</Label>
                  <Input
                    type="time"
                    value={departureTime}
                    onChange={(e) => setDepartureTime(e.target.value)}
                    className="h-11 text-xs rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Data Retorno</Label>
                  <Input
                    type="date"
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="h-11 text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Valor Base (R$)</Label>
                  <Input
                    value={priceReais}
                    onChange={(e) => setPriceReais(e.target.value)}
                    className="h-11 text-xs rounded-lg font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Descrição e Observações</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="text-xs rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Condições de Pagamento</Label>
              <Input
                value={paymentConditions}
                onChange={(e) => setPaymentConditions(e.target.value)}
                placeholder="Ex: 10x sem juros no cartão ou 5% desconto no PIX"
                className="h-11 text-xs rounded-lg"
              />
            </div>

            <div className="p-3 rounded-lg bg-muted/20 border border-border/50 space-y-3">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none min-h-11">
                <input
                  type="checkbox"
                  checked={applyDepositRule}
                  onChange={(e) => setApplyDepositRule(e.target.checked)}
                  className="rounded size-4 text-primary focus:ring-primary"
                />
                <span>Aplicar Regra de Sinal Antecipado + Saldo neste grupo</span>
              </label>

              {applyDepositRule && (() => {
                const plan = calcDepositAndBalancePlan({
                  totalCents: priceCents,
                  depositPercent,
                  applyDepositRule: true,
                  fullPaymentBeforeDeparture,
                  departureDate,
                });
                return (
                  <div className="space-y-3 pt-2 border-t border-border/30">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-medium">Percentual de Sinal (%)</Label>
                        <NumericField
                          min={5}
                          max={90}
                          fallbackValue={10}
                          suffix="%"
                          value={depositPercent}
                          onChange={setDepositPercent}
                          aria-label="Percentual de Sinal (%)"
                          className="h-11 text-xs rounded-lg font-mono"
                        />
                      </div>
                      <div className="flex items-end">
                        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none min-h-11 px-3 rounded-lg border border-border/60 bg-background w-full">
                          <input
                            type="checkbox"
                            checked={fullPaymentBeforeDeparture}
                            onChange={(e) => setFullPaymentBeforeDeparture(e.target.checked)}
                            className="rounded size-4 text-primary focus:ring-primary"
                          />
                          <span>Quitação total até o embarque</span>
                        </label>
                      </div>
                    </div>
                    {priceCents > 0 && (
                      <div className="flex flex-wrap items-center gap-4 p-3 rounded-lg bg-card border border-border/50 text-2xs font-mono">
                        <span>Entrada ({plan.depositPercent}%): <strong className="text-primary">{formatMoney(plan.depositCents)}</strong></span>
                        <span>Saldo: <strong className="text-foreground">{formatMoney(plan.balanceCents)}</strong></span>
                        <span>Total: <strong className="text-emerald-600">{formatMoney(plan.summedTotalCents)}</strong></span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Mídias Principais & Estúdio de Capa */}
          <div className="p-5 rounded-xl bg-card border border-border space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-foreground">Estúdio de Capa & Galeria</h3>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSubTab("webpage");
                  setWebPreviewMode("desktop");
                }}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Eye className="size-4 text-primary" />
                <span>Ver Página Completa</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-4">
                <ImageUpload
                  value={coverImageUrl || null}
                  onChange={(url) => setCoverImageUrl(url)}
                  onRemove={() => setCoverImageUrl("")}
                  bucket="cms-media"
                  label="Foto de Capa Principal"
                />

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Estilo do Hero na Página Web</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "split", label: "Dividido" },
                        { id: "immersive", label: "Imersivo Full" },
                        { id: "gallery_mosaic_3", label: "Mosaico 3 Fotos" },
                        { id: "gallery_bento_4", label: "Bento Grid 4+" },
                      ] as const
                    ).map((opt) => {
                      const currentHero = webPageConfig?.hero_layout || "split";
                      return (
                        <Button
                          key={opt.id}
                          type="button"
                          variant={currentHero === opt.id ? "default" : "outline"}
                          onClick={() => {
                            const base =
                              webPageConfig ||
                              buildDefaultWebPageConfig(previewProposal);
                            setWebPageConfig({
                              ...base,
                              hero_layout: opt.id,
                            });
                          }}
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold focus-visible:ring-2"
                        >
                          {opt.label}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Tema Visual da Página</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "editorial", label: "Editorial" },
                        { id: "modern", label: "Moderno" },
                        { id: "boutique", label: "Boutique" },
                        { id: "dark", label: "Noturno" },
                      ] as const
                    ).map((themeOpt) => {
                      const currentTheme = webPageConfig?.theme_preset || "editorial";
                      return (
                        <Button
                          key={themeOpt.id}
                          type="button"
                          variant={currentTheme === themeOpt.id ? "default" : "outline"}
                          onClick={() => {
                            const base =
                              webPageConfig ||
                              buildDefaultWebPageConfig(previewProposal);
                            setWebPageConfig({
                              ...base,
                              theme_preset: themeOpt.id,
                            });
                          }}
                          className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold focus-visible:ring-2"
                        >
                          {themeOpt.label}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-3">
                <Label className="text-xs font-semibold block">Pré-visualização da Capa (Vitrine & Hero)</Label>
                <div className="rounded-xl border border-border bg-muted/30 overflow-hidden">
                  <div className="relative aspect-video w-full bg-muted flex items-center justify-center overflow-hidden">
                    {coverImageUrl ? (
                      <img
                        src={coverImageUrl}
                        alt={title || "Pré-visualização da capa"}
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-6 space-y-1">
                        <p className="text-xs font-semibold text-foreground">Sem foto de capa</p>
                        <p className="text-2xs text-muted-foreground">
                          Envie uma imagem ao lado para visualizar o destaque da vitrine e do hero.
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3 bg-background border-t border-border">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-primary uppercase tracking-wider truncate">
                        {destination || "Destino da Viagem"}
                      </p>
                      <h4 className="text-sm font-bold text-foreground truncate">
                        {title || "Título da Excursão"}
                      </h4>
                      {subtitle && (
                        <p className="text-xs text-muted-foreground truncate">{subtitle}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-2xs text-muted-foreground block">A partir de</span>
                      <strong className="text-sm font-mono font-bold text-foreground">
                        {formatMoney(priceCents)}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <MediaGalleryField
              items={media}
              onChange={setMedia}
              label="Galeria da Excursão e Vídeos"
              allowVideos
            />
          </div>

          {/* Pontos de Embarque */}
          <div className="p-5 rounded-xl bg-card border border-border space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <MapPin className="size-4 text-primary" />
                <span>Pontos de Embarque ({boardingPoints.length})</span>
              </h3>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setBoardingPoints((prev) => [
                    ...prev,
                    { city: departureCity || "", time: departureTime || "06:00", location: "" },
                  ])
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Ponto</span>
              </Button>
            </div>
            {boardingPoints.map((bp, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-lg bg-muted/40 border border-border">
                <Input
                  placeholder="Cidade"
                  value={bp.city}
                  onChange={(e) =>
                    setBoardingPoints((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, city: e.target.value } : x)),
                    )
                  }
                  className="h-11 text-xs rounded-lg"
                />
                <Input
                  placeholder="Horário"
                  value={bp.time}
                  onChange={(e) =>
                    setBoardingPoints((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, time: e.target.value } : x)),
                    )
                  }
                  className="h-11 text-xs rounded-lg"
                />
                <Input
                  placeholder="Local de embarque"
                  value={bp.location}
                  onChange={(e) =>
                    setBoardingPoints((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, location: e.target.value } : x)),
                    )
                  }
                  className="h-11 text-xs rounded-lg"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setBoardingPoints((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remover ponto"
                  className="h-11 min-h-11 px-3 rounded-lg text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>

          {/* Hotéis com Galeria */}
          <div className="p-5 rounded-xl bg-card border border-border space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Building2 className="size-4 text-primary" />
                <span>Hotéis ({hotels.length})</span>
              </h3>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setHotels((prev) => [
                    ...prev,
                    {
                      id: `exc-hotel-${Date.now()}`,
                      hotel_name: "",
                      destination,
                      board_basis: "Café da Manhã",
                      media: [],
                    },
                  ])
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Hotel</span>
              </Button>
            </div>

            {hotels.map((hotel, hIdx) => (
              <div key={hotel.id || hIdx} className="p-4 rounded-xl bg-muted/30 border border-border space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Input
                    placeholder="Nome do Hotel"
                    value={hotel.hotel_name || hotel.name || ""}
                    onChange={(e) =>
                      setHotels((prev) =>
                        prev.map((h, i) => (i === hIdx ? { ...h, hotel_name: e.target.value } : h)),
                      )
                    }
                    className="h-11 text-xs rounded-lg flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setHotels((prev) => prev.filter((_, i) => i !== hIdx))}
                    aria-label="Remover hotel"
                    className="size-11 shrink-0 rounded-lg text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <Input
                  placeholder="Regime (Ex: Café da manhã, Pensão Completa)"
                  value={hotel.board_basis || ""}
                  onChange={(e) =>
                    setHotels((prev) =>
                      prev.map((h, i) => (i === hIdx ? { ...h, board_basis: e.target.value } : h)),
                    )
                  }
                  className="h-11 text-xs rounded-lg"
                />
                <MediaGalleryField
                  items={Array.isArray(hotel.media) ? hotel.media : []}
                  onChange={(nextMedia) =>
                    setHotels((prev) =>
                      prev.map((h, i) =>
                        i === hIdx
                          ? {
                              ...h,
                              media: nextMedia,
                              images: nextMedia.filter((m) => m.type === "image").map((m) => m.url),
                            }
                          : h,
                      ),
                    )
                  }
                  label="Fotos e Vídeo do Hotel"
                />
              </div>
            ))}
          </div>

          {/* Roteiro e Passeios */}
          <div className="p-5 rounded-xl bg-card border border-border space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Compass className="size-4 text-primary" />
                <span>Roteiro Dia a Dia ({itinerary.length})</span>
              </h3>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setItinerary((prev) => [
                    ...prev,
                    {
                      id: `exc-day-${Date.now()}`,
                      day_number: prev.length + 1,
                      title: `Dia ${prev.length + 1}`,
                      description: "",
                      media: [],
                    },
                  ])
                }
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="size-4" />
                <span>Dia</span>
              </Button>
            </div>
            {itinerary.map((day, dIdx) => (
              <div key={day.id || dIdx} className="p-4 rounded-xl bg-muted/30 border border-border space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Input
                    placeholder={`Título Dia ${dIdx + 1}`}
                    value={day.title || ""}
                    onChange={(e) =>
                      setItinerary((prev) =>
                        prev.map((d, i) => (i === dIdx ? { ...d, title: e.target.value } : d)),
                      )
                    }
                    className="h-11 text-xs rounded-lg flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setItinerary((prev) => prev.filter((_, i) => i !== dIdx))}
                    aria-label="Remover dia"
                    className="size-11 shrink-0 rounded-lg text-destructive cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <Textarea
                  placeholder="Descrição das atividades do dia"
                  value={day.description || ""}
                  onChange={(e) =>
                    setItinerary((prev) =>
                      prev.map((d, i) => (i === dIdx ? { ...d, description: e.target.value } : d)),
                    )
                  }
                  rows={2}
                  className="text-xs rounded-lg"
                />
                <MediaGalleryField
                  items={Array.isArray(day.media) ? day.media : []}
                  onChange={(nextMedia) =>
                    setItinerary((prev) =>
                      prev.map((d, i) =>
                        i === dIdx
                          ? {
                              ...d,
                              media: nextMedia,
                              images: nextMedia.filter((m) => m.type === "image").map((m) => m.url),
                            }
                          : d,
                      ),
                    )
                  }
                  label="Mídias do Dia"
                />
              </div>
            ))}
          </div>

          {/* Detalhes Específicos do Modal (Cruzeiro ou Avião) */}
          {tour.transport_mode === "cruise" && (
            <div className="p-5 rounded-xl bg-card border border-border space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Personalização de Cruzeiro (Exibido em Minha Viagem)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-bold">Navio</Label>
                  <Input
                    value={cruiseShipName}
                    onChange={(e) => setCruiseShipName(e.target.value)}
                    placeholder="Ex: MSC Grandiosa"
                    className="h-11 text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-bold">Deck / Categoria Cabine</Label>
                  <Input
                    value={cruiseCabinDeck}
                    onChange={(e) => setCruiseCabinDeck(e.target.value)}
                    placeholder="Ex: Deck 10 · Varanda"
                    className="h-11 text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-bold">Porto de Embarque</Label>
                  <Input
                    value={cruisePort}
                    onChange={(e) => setCruisePort(e.target.value)}
                    placeholder="Ex: Porto de Santos"
                    className="h-11 text-xs rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {tour.transport_mode === "flight" && (
            <div className="p-5 rounded-xl bg-card border border-border space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Personalização Aérea (Exibido em Minha Viagem)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-2">
                  <Label className="text-xs font-bold">Companhia Aérea</Label>
                  <Input
                    value={flightAirline}
                    onChange={(e) => setFlightAirline(e.target.value)}
                    placeholder="Ex: LATAM / GOL / Azul"
                    className="h-11 text-xs rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-bold">Localizador PNR</Label>
                  <Input
                    value={flightLocator}
                    onChange={(e) => setFlightLocator(e.target.value.toUpperCase())}
                    placeholder="Ex: K7X9LP"
                    className="h-11 text-xs font-mono uppercase rounded-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-bold">Franquia de Bagagem</Label>
                  <Input
                    value={flightBaggage}
                    onChange={(e) => setFlightBaggage(e.target.value)}
                    placeholder="Ex: 10kg mão + 23kg despachada"
                    className="h-11 text-xs rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Inclusões e Exclusões */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-5 rounded-xl bg-card border border-border space-y-2">
              <Label className="text-xs font-bold">Incluso na Excursão (1 por linha)</Label>
              <Textarea
                value={includedText}
                onChange={(e) => setIncludedText(e.target.value)}
                rows={4}
                className="text-xs rounded-lg"
              />
            </div>
            <div className="p-5 rounded-xl bg-card border border-border space-y-2">
              <Label className="text-xs font-bold">Não Incluso (1 por linha)</Label>
              <Textarea
                value={excludedText}
                onChange={(e) => setExcludedText(e.target.value)}
                rows={4}
                className="text-xs rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPdfPreviewOpen(true)}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FileText className="size-4 text-primary" />
              <span>Gerar / Visualizar PDF da Excursão</span>
            </Button>
          </div>
        </div>
      )}

      <Dialog open={pdfPreviewOpen} onOpenChange={setPdfPreviewOpen}>
        <DialogContent className="max-w-4xl max-h-screen overflow-y-auto pt-safe-modal">
          <DialogHeader className="flex flex-row items-center justify-between gap-2">
            <DialogTitle className="text-sm font-bold">
              Lâmina PDF da Excursão — {title || "Prévia"}
            </DialogTitle>
            <Button
              type="button"
              onClick={() => window.print()}
              className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Printer className="size-4" />
              <span>Imprimir / Salvar PDF</span>
            </Button>
          </DialogHeader>
          <div className="pt-2">
            <ProposalCanvasRenderer proposal={previewProposal} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
