import { lazy, Suspense, useState } from "react";
import {
  Camera,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  LayoutGrid,
  List,
  MapPin,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProposalItineraryMediaGrid } from "@/components/tourism/proposals/templates/blocks/UI";
import { TravelerAgencyCurationAndMapSection } from "@/components/turismo/traveler-reaccommodation-and-curation";
import { InteractiveDestinationMapPanel } from "@/components/tourism/traveler/interactive-destination-map-panel";
import {
  TravelGenuiArtifactRenderer,
  TravelGenuiBlockSkeleton,
} from "@/components/chat/visual-blocks/TravelGenuiBlocks";
import { buildDestinationGenuiGuideFn } from "@/services/canonical-places.functions";
import {
  addItemToUserItineraryFn,
  getOrInitUserItineraryFn,
  setUserItineraryItemStatusFn,
  type UserItineraryDTO,
} from "@/services/user-itinerary.functions";
import type {
  HydratedCanonicalPlaceDTO,
  HydratedUIArtifact,
} from "@/lib/ai/genui-travel-schema";
import {
  formatPortalDateBr,
  type NormalizedPortalTip,
} from "@/lib/tourism/traveler-portal-normalization";

const LazyCanonicalPlaceDetailSheet = lazy(() =>
  import("@/components/tourism/traveler/CanonicalPlaceDetailSheet").then((m) => ({
    default: m.CanonicalPlaceDetailSheet,
  })),
);

const LazyLiveItineraryPlannerBoard = lazy(() =>
  import("@/components/tourism/traveler/LiveItineraryPlannerBoard").then((m) => ({
    default: m.LiveItineraryPlannerBoard,
  })),
);

interface TravelerItineraryTabProps {
  trip: any;
  destination: string;
  agencyPhone: string | null | undefined;
  portalTips: NormalizedPortalTip[];
  roadStops: any[];
  itineraryDays: any[];
  onRegisterMemory?: (locationName: string, dayIndex?: number) => void;
}

export function TravelerItineraryTab({
  trip,
  destination,
  agencyPhone,
  portalTips,
  roadStops,
  itineraryDays,
  onRegisterMemory,
}: TravelerItineraryTabProps) {
  const tours = Array.isArray(trip?.tours) ? trip.tours : [];
  const includes = Array.isArray(trip?.includes) ? trip.includes : [];
  const excludes = Array.isArray(trip?.excludes) ? trip.excludes : [];

  const [genuiArtifact, setGenuiArtifact] = useState<HydratedUIArtifact | null>(null);
  const [genuiLoading, setGenuiLoading] = useState(false);
  const [genuiStageLabel, setGenuiStageLabel] = useState<string>("");
  const [userItinerary, setUserItinerary] = useState<UserItineraryDTO | null>(null);
  const [isInitializingPlanner, setIsInitializingPlanner] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<HydratedCanonicalPlaceDTO | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [itineraryViewMode, setItineraryViewMode] = useState<"table" | "cards">("table");

  const handleLoadGenuiGuide = async (forceResearch = false) => {
    if (!destination) return;
    setGenuiLoading(true);
    setGenuiStageLabel("Consultando base canônica de locais verificados...");
    try {
      const res = await buildDestinationGenuiGuideFn({
        data: {
          destinationName: destination,
          profileType: "traditional_balanced",
          storeId: trip?.store_id || null,
          forceResearch,
        },
      });
      setGenuiArtifact(res.artifact);
      if (res.source === "template_cache") {
        toast.success("Guia visual carregado do cache canônico.");
      } else if (res.createdPlaces > 0) {
        toast.success(`Guia montado com ${res.createdPlaces} novo(s) local(is) verificado(s).`);
      } else if (res.artifact.blocks.length <= 1) {
        toast.info("Nenhum ponto adicional retornado no momento — tente novamente com a IA ativa.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível gerar o guia visual agora.");
    } finally {
      setGenuiLoading(false);
      setGenuiStageLabel("");
    }
  };

  const handleInitPlanner = async (): Promise<UserItineraryDTO | null> => {
    if (!destination) return null;
    setIsInitializingPlanner(true);
    try {
      const seedIds = genuiArtifact
        ? Object.values(genuiArtifact.placesById)
            .filter((p) => p.entity_type !== "city")
            .slice(0, 9)
            .map((p) => p.id)
        : [];
      const created = await getOrInitUserItineraryFn({
        data: {
          destinationName: destination,
          tourismTripId: trip?.id || null,
          storeId: trip?.store_id || null,
          startDate: trip?.travel_start_date || null,
          endDate: trip?.travel_end_date || null,
          suggestedDays: Math.max(1, itineraryDays.length || 3),
          seedPlaceIds: seedIds,
        },
      });
      setUserItinerary(created);
      toast.success("Roteiro pessoal pronto para personalização dia a dia.");
      return created;
    } catch (err: any) {
      toast.error(err?.message || "Faça login para salvar e personalizar seu roteiro.");
      return null;
    } finally {
      setIsInitializingPlanner(false);
    }
  };

  const handleAddPlaceFromGuide = async (place: HydratedCanonicalPlaceDTO) => {
    let activeItin = userItinerary;
    if (!activeItin) {
      activeItin = await handleInitPlanner();
      if (!activeItin) return;
    }
    try {
      const updated = await addItemToUserItineraryFn({
        data: {
          itineraryId: activeItin.id,
          placeId: place.id,
          dayId: activeItin.days[0]?.id || null,
          timeSlot: "afternoon",
          origin: "user_added",
        },
      });
      if (updated) {
        setUserItinerary(updated);
        toast.success(`${place.name} adicionado ao seu roteiro.`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao adicionar local.");
    }
  };

  const handleHidePlaceFromGuide = async (place: HydratedCanonicalPlaceDTO) => {
    if (!userItinerary) {
      toast.info("Abra 'Montar meu roteiro' para ocultar itens da sua lista pessoal.");
      return;
    }
    const found = userItinerary.items.find((i) => i.place_id === place.id);
    if (!found) {
      toast.info("Este local não está no seu roteiro ativo.");
      return;
    }
    try {
      const updated = await setUserItineraryItemStatusFn({
        data: { itineraryId: userItinerary.id, itemId: found.id, status: "hidden" },
      });
      if (updated) {
        setUserItinerary(updated);
        toast("Local ocultado do seu roteiro.", {
          action: {
            label: "Desfazer",
            onClick: () => {
              setUserItineraryItemStatusFn({
                data: { itineraryId: userItinerary.id, itemId: found.id, status: "active" },
              }).then((r) => r && setUserItinerary(r));
            },
          },
        });
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao ocultar local.");
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. CABEÇALHO EDITORIAL DO DESTINO */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Compass className="size-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-foreground">
              O que fazer em {destination}
            </h2>
            <p className="text-xs text-muted-foreground">
              Dicas curadas pela agência, passeios do pacote, mapa interativo e roteiro dia a dia.
            </p>
          </div>
        </div>

        <Button
          asChild
          variant="outline"
          className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 shrink-0"
        >
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `O que fazer em ${destination}`,
            )}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink className="size-3.5 text-primary" />
            <span>Explorar no Mapa</span>
          </a>
        </Button>
      </section>

      {/* 1.5. GUIA VISUAL CANÔNICO (GENUI) + PLANEJADOR VIVO DIA A DIA */}
      {destination && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Sparkles className="size-4 text-primary shrink-0" />
                <span>Guia Visual & Roteiro Personalizável</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                Descubra circuitos com mapa, clássicos e achados culturais. Personalize dia a dia e exporte para a agenda.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                disabled={genuiLoading}
                onClick={() => handleLoadGenuiGuide(Boolean(genuiArtifact))}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
              >
                <Sparkles className="size-4 text-primary" />
                <span>
                  {genuiLoading
                    ? "Gerando..."
                    : genuiArtifact
                      ? "Atualizar guia"
                      : "Gerar guia visual"}
                </span>
              </Button>
              <Button
                type="button"
                disabled={isInitializingPlanner}
                onClick={handleInitPlanner}
                className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
              >
                <Calendar className="size-4" />
                <span>
                  {isInitializingPlanner
                    ? "Abrindo..."
                    : userItinerary
                      ? "Editar meu roteiro"
                      : "Montar meu roteiro"}
                </span>
              </Button>
            </div>
          </div>

          {genuiLoading && (
            <div className="space-y-4">
              {genuiStageLabel && (
                <p className="text-xs text-muted-foreground">{genuiStageLabel}</p>
              )}
              <TravelGenuiBlockSkeleton component="hero_mosaic" />
              <TravelGenuiBlockSkeleton component="interactive_circuit_map" />
              <TravelGenuiBlockSkeleton component="place_card_grid_2col" />
            </div>
          )}

          {!genuiLoading && genuiArtifact && (
            <TravelGenuiArtifactRenderer
              artifact={genuiArtifact}
              actions={{
                selectedPlaceId,
                onSelectPlaceId: setSelectedPlaceId,
                onOpenPlace: (place) => {
                  setSelectedPlaceId(place.id);
                  setSelectedPlace(place);
                },
                onAddPlaceToItinerary: handleAddPlaceFromGuide,
                onHidePlace: handleHidePlaceFromGuide,
              }}
            />
          )}

          {userItinerary && (
            <div className="pt-5 border-t border-border">
              <Suspense fallback={<Skeleton className="w-full h-56 rounded-2xl" />}>
                <LazyLiveItineraryPlannerBoard
                  itinerary={userItinerary}
                  destinationName={destination}
                  tripCode={trip?.trip_number || trip?.id || "viagem"}
                  onChange={setUserItinerary}
                  onOpenPlace={(place) => {
                    setSelectedPlaceId(place.id);
                    setSelectedPlace(place);
                  }}
                />
              </Suspense>
            </div>
          )}
        </section>
      )}

      {/* 2. DICAS PRÁTICAS DO DESTINO (NORMALIZADAS STRING/OBJETO) */}
      {portalTips.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Sparkles className="size-4 text-primary shrink-0" />
            <h3 className="text-sm font-bold text-foreground">
              Dicas e Recomendações do Destino
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {portalTips.map((tip) => (
              <div key={tip.id} className="p-4 rounded-xl bg-muted/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground flex items-center gap-2">
                    <CheckCircle2 className="size-3.5 text-primary shrink-0" />
                    <span>{tip.title}</span>
                  </span>
                  {tip.category && (
                    <Badge variant="outline" className="text-2xs uppercase">
                      {tip.category}
                    </Badge>
                  )}
                </div>
                {tip.description && (
                  <p className="text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                    {tip.description}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. PASSEIOS & EXPERIÊNCIAS (ÚNICA SEÇÃO DEDUPLICADA) */}
      {tours.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-bold text-foreground">
            Passeios & Experiências do Pacote ({tours.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {tours.map((t: any, idx: number) => {
              const incList: string[] = Array.isArray(t.inclusions)
                ? t.inclusions
                : Array.isArray(t.included)
                  ? t.included
                  : [];
              const tipList: string[] = Array.isArray(t.recommendations)
                ? t.recommendations
                : Array.isArray(t.what_to_bring)
                  ? t.what_to_bring
                  : [];
              return (
                <div key={t.id || idx} className="p-4 rounded-xl bg-muted/40 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-foreground break-words">
                      {t.title || t.name || `Passeio #${idx + 1}`}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {t.confirmation_code && (
                        <Badge variant="outline" className="text-2xs font-mono">
                          #{t.confirmation_code}
                        </Badge>
                      )}
                      <Badge variant="secondary" className="text-2xs">
                        {t.included === false ? "Opcional" : "Incluso"}
                      </Badge>
                    </div>
                  </div>
                  {(t.tour_date || t.date || t.pickup_time || t.start_time || t.end_time || t.duration) && (
                    <p className="text-muted-foreground font-mono">
                      {[
                        t.tour_date || t.date ? formatPortalDateBr(t.tour_date || t.date) : null,
                        t.pickup_time ? `Busca ${t.pickup_time}` : null,
                        t.start_time ? `Início ${t.start_time}` : null,
                        t.end_time ? `Fim ${t.end_time}` : null,
                        t.duration,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  {(t.meeting_point || t.address || t.location || t.city) && (
                    <p className="text-muted-foreground break-words">
                      Local: <strong className="text-foreground">{[t.meeting_point, t.address || t.location, t.city].filter(Boolean).join(" — ")}</strong>
                    </p>
                  )}
                  {(t.supplier || t.contact_name || t.contact_phone) && (
                    <p className="text-muted-foreground break-words">
                      Contato: {[t.supplier, t.contact_name, t.contact_phone].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {(t.full_itinerary || t.description || t.notes) && (
                    <p className="text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                      {t.full_itinerary || t.description || t.notes}
                    </p>
                  )}
                  {incList.length > 0 && (
                    <p className="text-muted-foreground">Incluso: {incList.join(" · ")}</p>
                  )}
                  {tipList.length > 0 && (
                    <p className="text-muted-foreground">O que levar: {tipList.join(" · ")}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. CURADORIA DA AGÊNCIA + MAPA INTERATIVO */}
      <TravelerAgencyCurationAndMapSection
        destination={destination}
        portalContent={trip?.portal_content}
        agencyWhatsapp={agencyPhone}
      />

      {destination && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <InteractiveDestinationMapPanel
            city={destination}
            storeId={trip?.store_id || null}
            transportMode={
              roadStops.length > 0
                ? "bus"
                : Array.isArray(trip?.cruises) && trip.cruises.length > 0
                  ? "cruise"
                  : "flight"
            }
          />
        </section>
      )}

      {/* 5. PARADAS TÉCNICAS & PONTOS DE EMBARQUE RODOVIÁRIOS */}
      {roadStops.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
            <div className="flex items-center gap-3">
              <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <MapPin className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Paradas Técnicas e Pontos de Encontro
                </h3>
                <p className="text-xs text-muted-foreground">
                  Rotas diretas para GPS nos pontos de embarque e apoio.
                </p>
              </div>
            </div>
            <Badge variant="secondary" className="text-xs font-mono">
              {roadStops.length} parada(s)
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {roadStops.map((stop: any, sIdx: number) => {
              const locQuery = encodeURIComponent(
                stop.location || stop.address || stop.name || "Ponto de Parada",
              );
              return (
                <div key={sIdx} className="p-4 rounded-xl bg-muted/40 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-foreground flex items-center gap-2 font-mono">
                      <Clock className="size-3.5 text-primary shrink-0" />
                      <span>{stop.time}</span>
                    </span>
                    <Badge variant="outline" className="text-2xs font-mono">
                      {stop.durationText || "Parada programada"}
                    </Badge>
                  </div>
                  <p className="text-sm font-bold text-foreground break-words">
                    {stop.location || stop.address || stop.name}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 flex-1"
                    >
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${locQuery}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink className="size-3.5 text-primary" />
                        <span>Google Maps</span>
                      </a>
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 flex-1"
                    >
                      <a
                        href={`https://waze.com/ul?q=${locQuery}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Compass className="size-3.5 text-primary" />
                        <span>Waze</span>
                      </a>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. ROTEIRO DIA A DIA (TABELA AVANÇADA & EDITORIAL) */}
      {itineraryDays.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-border bg-muted/20 p-8 text-center space-y-1 text-xs">
          <p className="text-sm font-semibold text-foreground">
            Roteiro dia a dia ainda não publicado
          </p>
          <p className="text-muted-foreground">
            Explore o mapa interativo acima ou consulte a agência para sugestões personalizadas.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Linha do Tempo do Roteiro ({itineraryDays.length} dia{itineraryDays.length === 1 ? "" : "s"})
              </h3>
              <p className="text-xs text-muted-foreground">
                Alterne entre a tabela cronológica completa e a visualização editorial com fotos.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/60 shrink-0">
              <button
                type="button"
                aria-label="Visualização em tabela"
                onClick={() => setItineraryViewMode("table")}
                className={`px-3 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  itineraryViewMode === "table"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <List className="size-3.5" />
                <span>Tabela</span>
              </button>
              <button
                type="button"
                aria-label="Visualização editorial"
                onClick={() => setItineraryViewMode("cards")}
                className={`px-3 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  itineraryViewMode === "cards"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LayoutGrid className="size-3.5" />
                <span>Editorial</span>
              </button>
            </div>
          </div>

          {itineraryViewMode === "table" ? (
            <div className="overflow-x-auto scroll-area-table rounded-lg border border-border bg-card">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">Dia</th>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">Data</th>
                    <th className="px-4 py-3 font-semibold">Atividade / Título</th>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">Local</th>
                    <th className="px-4 py-3 font-semibold">Resumo & Refeições</th>
                    {onRegisterMemory && <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Ação</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {itineraryDays.map((day: any) => (
                    <tr key={day.dayIndex} className="hover:bg-muted/20 align-top">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant="outline" className="text-xs font-mono font-bold">
                          Dia {day.dayIndex}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-muted-foreground">
                        {day.dateFormatted || "—"}
                      </td>
                      <td className="px-4 py-3 font-semibold text-foreground min-w-44">
                        {day.title}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                        {day.location || "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground max-w-md space-y-1">
                        {day.summary && (
                          <p className="whitespace-pre-line break-words leading-relaxed">{day.summary}</p>
                        )}
                        {Array.isArray(day.meals) && day.meals.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {day.meals.map((meal: string, mIdx: number) => (
                              <Badge key={mIdx} variant="secondary" className="text-2xs">
                                {meal}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>
                      {onRegisterMemory && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onRegisterMemory(day.location || day.title || destination, day.dayIndex)}
                            className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-1"
                          >
                            <Camera className="size-3.5 text-primary" />
                            <span>Memória</span>
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-4">
              {itineraryDays.map((day: any) => (
            <section
              key={day.dayIndex}
              className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold inline-flex items-center font-mono">
                    Dia {day.dayIndex}
                  </span>
                  <h3 className="text-base font-bold text-foreground break-words">
                    {day.title}
                  </h3>
                  {day.location && (
                    <Badge variant="secondary" className="text-xs">
                      {day.location}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs font-mono">
                    {day.dateFormatted}
                  </Badge>
                  {onRegisterMemory && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onRegisterMemory(day.location || day.title || destination, day.dayIndex)}
                      className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Camera className="size-3.5 text-primary" />
                      <span>Registrar Memória</span>
                    </Button>
                  )}
                </div>
              </div>

              {day.summary && (
                <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words">
                  {day.summary}
                </p>
              )}

              {Array.isArray(day.images) && day.images.length > 0 && (
                <ProposalItineraryMediaGrid
                  images={day.images}
                  title={day.title}
                  objectPosition={day.object_position}
                  scale={day.image_scale}
                />
              )}

              {day.video_url && (
                <video
                  src={day.video_url}
                  controls
                  preload="metadata"
                  className="w-full max-w-xl rounded-xl aspect-video bg-muted"
                />
              )}

              {Array.isArray(day.meals) && day.meals.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {day.meals.map((meal: string, mIdx: number) => (
                    <Badge key={mIdx} variant="outline" className="text-xs">
                      {meal}
                    </Badge>
                  ))}
                </div>
              )}

              {day.timeline && day.timeline.length > 0 && (
                <div className="divide-y divide-border/50 pt-1">
                  {day.timeline.map((act: any, aIdx: number) => {
                    const actLocation =
                      act.location || (act.category === "stop" ? act.title : null);
                    const actLocQuery = actLocation ? encodeURIComponent(actLocation) : null;
                    return (
                      <div
                        key={aIdx}
                        className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="font-mono text-primary font-bold shrink-0 tabular-nums">
                            {act.time}
                          </span>
                          <div className="space-y-1 min-w-0">
                            <p className="text-sm font-bold text-foreground">{act.title}</p>
                            {act.description && (
                              <p className="text-muted-foreground break-words">
                                {act.description}
                              </p>
                            )}
                            {actLocation && (
                              <p className="text-xs text-muted-foreground flex items-center gap-1 font-mono">
                                <MapPin className="size-3 text-primary shrink-0" />
                                <span>{actLocation}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          {onRegisterMemory && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => onRegisterMemory(actLocation || act.title || day.location || destination, day.dayIndex)}
                              className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1 cursor-pointer"
                            >
                              <Camera className="size-3.5 text-primary" />
                              <span>Memória</span>
                            </Button>
                          )}
                          {actLocQuery && (
                            <>
                              <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2"
                              >
                                <a
                                  href={`https://www.google.com/maps/search/?api=1&query=${actLocQuery}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <ExternalLink className="size-3.5 text-primary" />
                                  <span>Maps</span>
                                </a>
                              </Button>
                              <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2"
                              >
                                <a
                                  href={`https://waze.com/ul?q=${actLocQuery}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <Compass className="size-3.5 text-primary" />
                                  <span>Waze</span>
                                </a>
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
            </div>
          )}
        </div>
      )}

      {/* 7. INCLUSO / NÃO INCLUSO */}
      {(includes.length > 0 || excludes.length > 0) && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
            {includes.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-foreground">Incluso no Pacote</h3>
                <ul className="space-y-2 text-muted-foreground">
                  {includes.map((inc: string, iIdx: number) => (
                    <li key={iIdx} className="flex items-start gap-2">
                      <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0 mt-1" />
                      <span className="break-words">{inc}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {excludes.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-foreground">Não Incluso</h3>
                <ul className="list-disc pl-4 space-y-2 text-muted-foreground">
                  {excludes.map((exc: string, eIdx: number) => (
                    <li key={eIdx} className="break-words">
                      {exc}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      <Suspense fallback={null}>
        <LazyCanonicalPlaceDetailSheet
          place={selectedPlace}
          open={Boolean(selectedPlace)}
          onClose={() => setSelectedPlace(null)}
          onAddToItinerary={handleAddPlaceFromGuide}
          onHidePlace={handleHidePlaceFromGuide}
          onSelectNearby={(p) => {
            setSelectedPlaceId(p.id);
            setSelectedPlace(p);
          }}
        />
      </Suspense>
    </div>
  );
}
