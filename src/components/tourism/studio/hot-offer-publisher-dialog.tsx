import { useEffect, useState } from "react";
import {
  Check,
  Crop,
  Flame,
  Loader2,
  MessageSquare,
  ShieldCheck,
  TrendingDown,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog";
import { ImageUpload } from "@/components/ui/image-upload";
import { uploadStoreMedia } from "@/services/storage.functions";
import {
  evaluateProposalHistoricalOfferEligibilityFn,
  promoteProposalOrPackageToHotOfferFn,
  type HotOfferEligibilityEvaluationResult,
} from "@/services/hot-offers.functions";
import {
  formatBrlFromCents,
  scrubLeadPiiFromText,
  type HotFlameStyle,
  type HotOfferBadgeKind,
} from "@/lib/tourism/hot-offer-sanitizer";
import type { TravelProposalDTO } from "@/services/travel-proposal.functions";
import { cn } from "@/lib/utils";

interface HotOfferPublisherDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposal: TravelProposalDTO;
  initialEvaluation?: HotOfferEligibilityEvaluationResult | null;
  onPublishedSuccess?: (result: {
    offerId: string;
    storyId: string | null;
    groupsSentCount: number;
    clientProposalsCount: number;
  }) => void;
}

export function HotOfferPublisherDialog({
  open,
  onOpenChange,
  proposal,
  initialEvaluation,
  onPublishedSuccess,
}: HotOfferPublisherDialogProps) {
  const storeId = proposal.store_id || "";
  const piiContext = {
    clientName: proposal.client_name || proposal.customer_name,
    clientWhatsapp: proposal.client_whatsapp,
    clientEmail: proposal.client_email,
    clientDocument: proposal.client_document,
  };

  const defaultCleanTitle =
    scrubLeadPiiFromText(proposal.title, piiContext) ||
    `Pacote Especial ${proposal.destination_city || "Viagem"}`;
  const defaultCleanSubtitle = scrubLeadPiiFromText(proposal.subtitle, piiContext) || "";

  const [customTitle, setCustomTitle] = useState(defaultCleanTitle);
  const [customSubtitle, setCustomSubtitle] = useState(defaultCleanSubtitle);
  const [badgeKind, setBadgeKind] = useState<HotOfferBadgeKind>("hot_offer");
  const [flameStyle, setFlameStyle] = useState<HotFlameStyle>("pixel_fire");
  const [publishToAppOfferPage, setPublishToAppOfferPage] = useState(true);
  const [publishHotStory, setPublishHotStory] = useState(true);

  const defaultMedia =
    proposal.cover_image_url ||
    proposal.hotels?.[0]?.image_url ||
    proposal.itinerary?.[0]?.image_url ||
    "";
  const [storyMediaUrl, setStoryMediaUrl] = useState<string>(defaultMedia);
  const [groupMediaUrl, setGroupMediaUrl] = useState<string>(defaultMedia);
  const [cropperTarget, setCropperTarget] = useState<"story" | "group" | null>(null);
  const [uploadingCropTarget, setUploadingCropTarget] = useState<"story" | "group" | null>(null);

  const [evaluation, setEvaluation] = useState<HotOfferEligibilityEvaluationResult | null>(
    initialEvaluation || null
  );
  const [isLoadingEval, setIsLoadingEval] = useState(false);
  const [whatsappCopy, setWhatsappCopy] = useState("");
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [selectedLeadKeys, setSelectedLeadKeys] = useState<string[]>([]);
  const [isPublishing, setIsPublishing] = useState(false);

  const totalPriceCents = Math.max(
    0,
    Math.round(
      Number(
        proposal.pricing?.total_price_cents ??
          proposal.pricing?.total_cents ??
          (proposal.pricing as any)?.final_total_cents ??
          (proposal.pricing as any)?.subtotal_cents ??
          proposal.pricing?.base_price_cents ??
          0
      )
    )
  );
  const installmentsMax = Math.max(
    1,
    Number(
      proposal.pricing?.installments_options?.reduce(
        (max: number, opt: any) =>
          Number(opt?.installments_count || 0) > max ? Number(opt.installments_count) : max,
        0
      ) ||
        (proposal.pricing as any)?.installments_max ||
        10
    )
  );

  useEffect(() => {
    if (!open || !storeId) return;
    setCustomTitle(
      scrubLeadPiiFromText(proposal.title, piiContext) ||
        `Pacote Especial ${proposal.destination_city || "Viagem"}`
    );
    setCustomSubtitle(scrubLeadPiiFromText(proposal.subtitle, piiContext) || "");
    setStoryMediaUrl(defaultMedia);
    setGroupMediaUrl(defaultMedia);

    let cancelled = false;
    setIsLoadingEval(true);
    evaluateProposalHistoricalOfferEligibilityFn({
      data: {
        storeId,
        proposalId: proposal.id,
        title: defaultCleanTitle,
        destinationCity: proposal.destination_city || "Destino",
        originCity: proposal.flights?.[0]?.origin_city || null,
        originIata: proposal.flights?.[0]?.origin_iata || (proposal.flights?.[0] as any)?.origin_code || null,
        destinationIata: proposal.flights?.[0]?.destination_iata || (proposal.flights?.[0] as any)?.destination_code || null,
        departureDate: proposal.travel_start_date || null,
        returnDate: proposal.travel_end_date || null,
        adultsCount: Math.max(1, proposal.adults_count || 2),
        totalPriceCents,
        installmentsMax,
        hotelHeadline: proposal.hotels?.[0]?.hotel_name || null,
        includesHeadline: proposal.includes || [],
        excludeLeadId: proposal.lead_id || null,
      },
    })
      .then((res) => {
        if (cancelled) return;
        setEvaluation(res);
        setWhatsappCopy(res.suggestedGroupCopy);
        if (
          res.historicalCheck.historicalSavingsPct &&
          res.historicalCheck.historicalSavingsPct >= 15
        ) {
          setBadgeKind("hot_black");
          setFlameStyle("hot_black");
        }
        const autoGroups = res.promoGroups
          .filter((g) => g.group_role === "promo_offers" || g.auto_publish_eligible)
          .map((g) => g.id);
        setSelectedGroupIds(autoGroups);
        const topLeads = res.matchedLeads
          .filter((l) => l.matchScore >= 70 && !l.alreadyProposedRecently)
          .slice(0, 6)
          .map((l) => l.leadId || l.whatsapp || l.fullName);
        setSelectedLeadKeys(topLeads);
      })
      .catch(() => {
        // Non-blocking fallback
      })
      .finally(() => {
        if (!cancelled) setIsLoadingEval(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, storeId, proposal.id]);

  const toggleGroupId = (id: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleLeadKey = (key: string) => {
    setSelectedLeadKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handlePublishOmnichannel = async () => {
    if (!storeId) {
      toast.error("Agência não identificada na proposta.");
      return;
    }
    setIsPublishing(true);
    try {
      const matchedLeadsPayload = (evaluation?.matchedLeads || [])
        .filter((lead) => {
          const key = lead.leadId || lead.whatsapp || lead.fullName;
          return selectedLeadKeys.includes(key) && Boolean(lead.whatsapp);
        })
        .map((lead) => ({
          leadId: lead.leadId || null,
          fullName: lead.fullName,
          whatsapp: lead.whatsapp || "",
          adultsCount: Math.max(1, lead.childSimulation?.baseOfferAdultsCount || 2),
          childrenCount:
            (lead.childSimulation?.infantsCount || 0) +
            (lead.childSimulation?.chd2to11Count || 0) +
            (lead.childSimulation?.teens12to17Count || 0),
          childrenAges: (lead.childSimulation?.perChildBreakdown || []).map((c) => c.age),
          overridePriceCents: lead.effectiveTotalCents || null,
          customPitchText: lead.suggestedPitchPt,
          sendWhatsAppImmediately: false,
        }));

      const sanitizedMediaList = Array.from(
        new Set(
          [storyMediaUrl, groupMediaUrl, proposal.cover_image_url].filter(
            (u): u is string => Boolean(u && !u.startsWith("data:"))
          )
        )
      );

      const res = await promoteProposalOrPackageToHotOfferFn({
        data: {
          storeId,
          proposalId: proposal.id,
          customTitle: customTitle.trim() || defaultCleanTitle,
          customSubtitle: customSubtitle.trim() || null,
          priceCents: totalPriceCents,
          installmentsMax,
          badgeKind,
          flameStyle,
          storyMediaUrl:
            storyMediaUrl && !storyMediaUrl.startsWith("data:") ? storyMediaUrl : null,
          groupMediaUrl:
            groupMediaUrl && !groupMediaUrl.startsWith("data:") ? groupMediaUrl : null,
          mediaUrls: sanitizedMediaList,
          customWhatsappCopy: whatsappCopy.trim() || null,
          publishToAppOfferPage,
          publishHotStory,
          dispatchGroupIds: selectedGroupIds,
          selectedMatchedLeads: matchedLeadsPayload,
        },
      });

      toast.success(
        `Oferta Pública criada! ${
          res.createdStoryId ? "Hot Story ativo · " : ""
        }${res.groupDispatchSummary.sentCount} grupo(s) · ${
          res.createdClientProposals.length
        } proposta(s) de leads geradas.`
      );

      onPublishedSuccess?.({
        offerId: res.hotOffer.id,
        storyId: res.createdStoryId,
        groupsSentCount: res.groupDispatchSummary.sentCount,
        clientProposalsCount: res.createdClientProposals.length,
      });
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao publicar Oferta Quente.");
    } finally {
      setIsPublishing(false);
    }
  };

  const handleCroppedUpload = async (target: "story" | "group", croppedBase64: string) => {
    try {
      setUploadingCropTarget(target);
      const uploaded = await uploadStoreMedia({
        data: {
          fileName: `hot-offer-${target}-${Date.now()}.png`,
          fileType: "image/png",
          base64Data: croppedBase64,
          bucket: "cms-media",
          storeId: storeId || undefined,
        },
      });
      if (!uploaded?.url) {
        throw new Error("URL de mídia não retornada pelo storage.");
      }
      if (target === "story") {
        setStoryMediaUrl(uploaded.url);
        toast.success("Capa 9:16 salva e aplicada ao Hot Story!");
      } else {
        setGroupMediaUrl(uploaded.url);
        toast.success("Card 1:1 salvo e aplicado aos grupos WhatsApp!");
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha ao salvar recorte de mídia.");
    } finally {
      setUploadingCropTarget(null);
      setCropperTarget(null);
    }
  };

  const savingsPct = evaluation?.historicalCheck?.historicalSavingsPct;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          size="70"
          className="p-0 flex flex-col h-full bg-background overflow-hidden overscroll-contain"
        >
          <SheetHeader className="px-6 py-5 border-b border-border/60 shrink-0 pr-12 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" className="gap-2 px-3 py-1 text-xs font-semibold">
                <Flame className="size-3.5" />
                Hot Ofertas & Stories
              </Badge>
              <Badge variant="outline" className="gap-2 px-3 py-1 text-xs font-medium text-foreground">
                <ShieldCheck className="size-3.5 text-primary" />
                Dados Protegidos
              </Badge>
              {savingsPct && savingsPct >= 5 ? (
                <Badge variant="secondary" className="gap-2 px-3 py-1 text-xs font-semibold">
                  <TrendingDown className="size-3.5" />
                  {Math.round(savingsPct)}% abaixo da média
                </Badge>
              ) : null}
            </div>
            <SheetTitle className="text-lg font-bold text-foreground">
              Publicar Oferta Omnichannel
            </SheetTitle>
            <SheetDescription className="text-sm text-muted-foreground">
              Dados pessoais do cliente ({proposal.client_name || "Lead"}) removidos automaticamente.
              Cada lead selecionado recebe uma proposta individual vinculada.
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
            {/* BLOCO 1: Identidade Comercial Sanitizada & Estilo de Chama */}
            <section className="space-y-4 pb-6 border-b border-border/60">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    1. Oferta-Mestre Sanitizada ({formatBrlFromCents(totalPriceCents)})
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Parcelamento padrão em até {installmentsMax}x na exibição pública
                  </p>
                </div>
                <div className="flex items-center gap-3 min-h-11">
                  <Label htmlFor="toggle-app-page" className="text-sm font-medium text-foreground cursor-pointer">
                    Publicar no App (/app/{evaluation?.storeSlug || "agencia"})
                  </Label>
                  <Switch
                    id="toggle-app-page"
                    checked={publishToAppOfferPage}
                    onCheckedChange={setPublishToAppOfferPage}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="hot-offer-title" className="text-sm font-medium text-foreground">
                    Título Público da Oferta
                  </Label>
                  <Input
                    id="hot-offer-title"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Ex: Pacote Porto Seguro All Inclusive"
                    className="h-11 min-h-11 text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="hot-offer-subtitle" className="text-sm font-medium text-foreground">
                    Subtítulo / Chamada Curta
                  </Label>
                  <Input
                    id="hot-offer-subtitle"
                    value={customSubtitle}
                    onChange={(e) => setCustomSubtitle(e.target.value)}
                    placeholder="Ex: Voos + Resort + Traslados inclusos"
                    className="h-11 min-h-11 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-foreground">Selo de Urgência</Label>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: "hot_offer", label: "Hot Oferta" },
                        { id: "hot_black", label: "Hot Black" },
                        { id: "flash", label: "Relâmpago" },
                      ] as const
                    ).map((opt) => (
                      <Button
                        key={opt.id}
                        type="button"
                        variant={badgeKind === opt.id ? "default" : "outline"}
                        onClick={() => setBadgeKind(opt.id)}
                        className="h-11 min-h-11 px-4 text-sm font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-medium text-foreground">Efeito no Avatar do App</Label>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: "pixel_fire", label: "Chama Pixel" },
                        { id: "hot_black", label: "Hot Black" },
                        { id: "instagram_ring", label: "Anel Story" },
                      ] as const
                    ).map((opt) => (
                      <Button
                        key={opt.id}
                        type="button"
                        variant={flameStyle === opt.id ? "default" : "outline"}
                        onClick={() => setFlameStyle(opt.id)}
                        className="h-11 min-h-11 px-4 text-sm font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* BLOCO 2: Mídias & Enquadramento Visual (Story 9:16 & Card de Grupo 1:1) */}
            <section className="space-y-4 pb-6 border-b border-border/60">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    2. Enquadramento Visual (Story 9:16 e Grupo 1:1)
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Envie ou recorte as imagens antes de disparar no Story e WhatsApp
                  </p>
                </div>
                <div className="flex items-center gap-3 min-h-11">
                  <Label htmlFor="toggle-hot-story" className="text-sm font-medium text-foreground cursor-pointer">
                    Ativar Hot Story no App
                  </Label>
                  <Switch
                    id="toggle-hot-story"
                    checked={publishHotStory}
                    onCheckedChange={setPublishHotStory}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="flex items-start gap-4">
                    {storyMediaUrl ? (
                      <img
                        src={storyMediaUrl}
                        alt="Capa do Hot Story 9:16"
                        className="w-16 h-28 rounded-lg object-cover border border-border bg-muted shrink-0"
                      />
                    ) : null}
                    <div className="flex-1 min-w-0 space-y-2">
                      <p className="text-sm font-semibold text-foreground">Capa do Hot Story (9:16)</p>
                      <ImageUpload
                        value={storyMediaUrl}
                        onChange={(url) => setStoryMediaUrl(url)}
                        onRemove={() => setStoryMediaUrl("")}
                        bucket="cms-media"
                        aspectPreset="portrait"
                        variant="minimal"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!storyMediaUrl || uploadingCropTarget === "story"}
                        onClick={() => setCropperTarget("story")}
                        className="h-11 min-h-11 px-4 text-sm font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {uploadingCropTarget === "story" ? (
                          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <Crop className="size-4" />
                        )}
                        Enquadrar 9:16
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-start gap-4">
                    {groupMediaUrl ? (
                      <img
                        src={groupMediaUrl}
                        alt="Card para Grupos 1:1"
                        className="size-28 rounded-lg object-cover border border-border bg-muted shrink-0"
                      />
                    ) : null}
                    <div className="flex-1 min-w-0 space-y-2">
                      <p className="text-sm font-semibold text-foreground">Card para Grupos (1:1)</p>
                      <ImageUpload
                        value={groupMediaUrl}
                        onChange={(url) => setGroupMediaUrl(url)}
                        onRemove={() => setGroupMediaUrl("")}
                        bucket="cms-media"
                        aspectPreset="square"
                        variant="minimal"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!groupMediaUrl || uploadingCropTarget === "group"}
                        onClick={() => setCropperTarget("group")}
                        className="h-11 min-h-11 px-4 text-sm font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {uploadingCropTarget === "group" ? (
                          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <Crop className="size-4" />
                        )}
                        Enquadrar 1:1
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* BLOCO 3: Grupos de Ofertas do WhatsApp (Exclui Equipe Interna) */}
            <section className="space-y-4 pb-6 border-b border-border/60">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <MessageSquare className="size-4 text-primary shrink-0" />
                  3. Disparo em Grupos de Ofertas ({selectedGroupIds.length} selecionados)
                </h3>
                <span className="text-xs text-muted-foreground">
                  Grupos de equipe interna ficam ocultos e bloqueados
                </span>
              </div>

              {isLoadingEval ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  Carregando grupos de ofertas e radar de leads...
                </div>
              ) : evaluation && evaluation.promoGroups.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {evaluation.promoGroups.map((grp) => {
                    const isSelected = selectedGroupIds.includes(grp.id);
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => toggleGroupId(grp.id)}
                        className={cn(
                          "h-11 min-h-11 px-4 rounded-lg border text-sm font-medium flex items-center gap-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground border-border hover:bg-muted"
                        )}
                      >
                        {isSelected ? <Check className="size-4" /> : null}
                        <span>{grp.group_name}</span>
                        <span className="text-xs opacity-75">({grp.participants_count})</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nenhum grupo classificado para promoções. Classifique grupos em Atendimento &gt;
                  Grupos WhatsApp.
                </p>
              )}

              <div className="space-y-2 pt-1">
                <Label htmlFor="hot-offer-whatsapp-copy" className="text-sm font-medium text-foreground">
                  Copy para Grupos (com link para /app/{evaluation?.storeSlug || "agencia"})
                </Label>
                <Textarea
                  id="hot-offer-whatsapp-copy"
                  value={whatsappCopy}
                  onChange={(e) => setWhatsappCopy(e.target.value)}
                  rows={6}
                  className="text-sm font-mono leading-relaxed"
                />
              </div>
            </section>

            {/* BLOCO 4: Radar IA de Leads Compatíveis (Herança Oferta-Mestre -> Proposta Individual) */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Users className="size-4 text-primary shrink-0" />
                  4. Leads Compatíveis no Radar IA ({selectedLeadKeys.length} selecionados)
                </h3>
                <span className="text-xs text-muted-foreground">
                  Gera propostas individuais vinculadas à Oferta-Mestre
                </span>
              </div>

              {evaluation && evaluation.matchedLeads.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
                  {evaluation.matchedLeads.slice(0, 12).map((lead) => {
                    const key = lead.leadId || lead.whatsapp || lead.fullName;
                    const isSelected = selectedLeadKeys.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleLeadKey(key)}
                        className={cn(
                          "min-h-11 p-4 rounded-lg border text-left flex flex-col gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isSelected
                            ? "bg-primary/10 border-primary text-foreground"
                            : "bg-card border-border text-foreground hover:bg-muted"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold truncate">{lead.fullName}</span>
                          <Badge variant={isSelected ? "default" : "secondary"} className="text-xs">
                            {lead.matchScore}% Match
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {lead.destinationRequested} · {lead.roomsSummary} ·{" "}
                          {formatBrlFromCents(lead.effectiveTotalCents)}
                        </p>
                        {lead.reasons[0] ? (
                          <p className="text-xs text-primary truncate">{lead.reasons[0]}</p>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nenhum lead compatível encontrado para {proposal.destination_city || "este destino"} no
                  momento. A Oferta-Mestre ficará ativa no App e nos Stories para captar novos interessados.
                </p>
              )}
            </section>
          </div>

          <SheetFooter className="px-6 py-4 pb-safe border-t border-border/60 bg-background shrink-0 flex-row items-center justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-11 min-h-11 px-5 text-sm font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isPublishing || uploadingCropTarget !== null}
              onClick={handlePublishOmnichannel}
              className="h-11 min-h-11 px-6 text-sm font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isPublishing ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Flame className="size-4" />
              )}
              Publicar Oferta e Disparar
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {cropperTarget ? (
        <ImageCropperDialog
          open={Boolean(cropperTarget)}
          onOpenChange={(isOpen) => {
            if (!isOpen) setCropperTarget(null);
          }}
          imageSrc={cropperTarget === "story" ? storyMediaUrl : groupMediaUrl}
          aspect={cropperTarget === "story" ? 9 / 16 : 1}
          title={
            cropperTarget === "story"
              ? "Enquadrar Capa Vertical do Hot Story (9:16)"
              : "Enquadrar Card de Grupo WhatsApp (1:1 / 4:5)"
          }
          onCropCompleteAction={(croppedBase64) => {
            const target = cropperTarget;
            void handleCroppedUpload(target, croppedBase64);
          }}
        />
      ) : null}
    </>
  );
}
