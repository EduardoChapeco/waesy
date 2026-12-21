import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Download,
  EyeOff,
  Lock,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addItemToUserItineraryFn,
  addUserItineraryDayFn,
  moveUserItineraryItemFn,
  setUserItineraryItemStatusFn,
  suggestMorePlacesWithAiFn,
  updateUserItineraryItemFn,
  type UserItineraryDTO,
  type UserItineraryItemDTO,
} from "@/services/user-itinerary.functions";
import { searchCanonicalPlacesFn } from "@/services/canonical-places.functions";
import { buildGoogleCalendarEventUrl } from "@/services/travel-calendar-export";
import { triggerBrowserIcsDownload } from "@/lib/travel-calendar-download";
import type {
  HydratedCanonicalPlaceDTO,
  PlaceTimeSlot,
} from "@/lib/ai/genui-travel-schema";

const TIME_SLOT_LABELS: Record<PlaceTimeSlot, string> = {
  morning: "Manhã",
  lunch: "Almoço",
  afternoon: "Tarde",
  sunset: "Pôr do sol",
  dinner: "Jantar",
  night: "Noite",
  anytime: "Livre",
};

const TIME_SLOT_START: Record<PlaceTimeSlot, string> = {
  morning: "09:00",
  lunch: "12:30",
  afternoon: "14:30",
  sunset: "17:00",
  dinner: "19:30",
  night: "21:00",
  anytime: "10:00",
};

export function LiveItineraryPlannerBoard({
  itinerary,
  destinationName,
  tripCode,
  onChange,
  onOpenPlace,
}: {
  itinerary: UserItineraryDTO;
  destinationName: string;
  tripCode: string;
  onChange: (next: UserItineraryDTO) => void;
  onOpenPlace?: (place: HydratedCanonicalPlaceDTO) => void;
}) {
  const [selectedDayId, setSelectedDayId] = useState<string>(
    itinerary.days[0]?.id || "",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<HydratedCanonicalPlaceDTO[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [isAskingAi, setIsAskingAi] = useState(false);
  const [showHiddenDrawer, setShowHiddenDrawer] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [draftDuration, setDraftDuration] = useState<string>("");
  const [draftNotes, setDraftNotes] = useState<string>("");

  const handleSaveItemDetails = async (item: UserItineraryItemDTO) => {
    setBusyId(item.id);
    try {
      const parsedDuration = draftDuration.trim() ? Number(draftDuration.trim()) : null;
      const validDuration =
        parsedDuration !== null && Number.isFinite(parsedDuration) && parsedDuration >= 5 && parsedDuration <= 1440
          ? Math.round(parsedDuration)
          : null;
      const updated = await updateUserItineraryItemFn({
        data: {
          itineraryId: itinerary.id,
          itemId: item.id,
          customDurationMinutes: validDuration,
          userNotes: draftNotes.trim() || null,
        },
      });
      if (updated) {
        onChange(updated);
        toast.success("Detalhes da parada atualizados.");
      }
      setEditingItemId(null);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar notas.");
    } finally {
      setBusyId(null);
    }
  };

  const activeItems = itinerary.items.filter((i) => i.status === "active");
  const hiddenItems = itinerary.items.filter((i) => i.status === "hidden");

  const dayItems = activeItems
    .filter((i) => i.day_id === selectedDayId)
    .sort((a, b) => a.sort_order - b.sort_order);

  const activeDay = itinerary.days.find((d) => d.id === selectedDayId) || null;
  const totalDayMinutes = dayItems.reduce((acc, item, idx) => {
    const visit =
      item.custom_duration_minutes ||
      item.place?.factual_data?.avg_duration_minutes ||
      60;
    const transit = idx > 0 ? Number(item.travel_from_previous?.duration_min || 0) : 0;
    return acc + visit + transit;
  }, 0);
  const totalDayLabel =
    totalDayMinutes >= 60
      ? `${Math.floor(totalDayMinutes / 60)}h${totalDayMinutes % 60 > 0 ? `${totalDayMinutes % 60}m` : ""}`
      : `${totalDayMinutes} min`;

  const handleSearch = async () => {
    setIsSearching(true);
    try {
      const results = await searchCanonicalPlacesFn({
        data: {
          query: searchQuery.trim() || undefined,
          city: destinationName,
          limit: 10,
        },
      });
      setSearchResults(results);
    } catch {
      toast.error("Não foi possível buscar locais agora.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleAddPlace = async (place: HydratedCanonicalPlaceDTO) => {
    setBusyId(place.id);
    try {
      const updated = await addItemToUserItineraryFn({
        data: {
          itineraryId: itinerary.id,
          placeId: place.id,
          dayId: selectedDayId || itinerary.days[0]?.id || null,
          timeSlot: "afternoon",
          origin: "user_added",
        },
      });
      if (updated) {
        onChange(updated);
        toast.success(`${place.name} adicionado ao roteiro.`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao adicionar local.");
    } finally {
      setBusyId(null);
    }
  };

  const handleAskAi = async () => {
    if (aiPrompt.trim().length < 3) return;
    setIsAskingAi(true);
    try {
      const res = await suggestMorePlacesWithAiFn({
        data: {
          itineraryId: itinerary.id,
          destinationName,
          requestText: aiPrompt.trim(),
          targetDayId: selectedDayId || itinerary.days[0]?.id || null,
          maxSuggestions: 3,
        },
      });
      if (res.itinerary) onChange(res.itinerary);
      if (res.addedPlaces.length > 0) {
        toast.success(`${res.addedPlaces.length} sugestão(ões) adicionada(s).`);
        setAiPrompt("");
      } else {
        toast.info("Nenhuma novidade encontrada além dos locais já no seu roteiro.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível consultar a IA agora.");
    } finally {
      setIsAskingAi(false);
    }
  };

  const handleMove = async (
    item: UserItineraryItemDTO,
    targetDayId: string | null,
    targetTimeSlot?: PlaceTimeSlot,
    targetSortOrder?: number,
  ) => {
    setBusyId(item.id);
    try {
      const updated = await moveUserItineraryItemFn({
        data: {
          itineraryId: itinerary.id,
          itemId: item.id,
          targetDayId,
          targetTimeSlot,
          targetSortOrder,
        },
      });
      if (updated) onChange(updated);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao mover parada.");
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStatus = async (
    item: UserItineraryItemDTO,
    nextStatus: "active" | "hidden" | "completed",
  ) => {
    setBusyId(item.id);
    try {
      const updated = await setUserItineraryItemStatusFn({
        data: {
          itineraryId: itinerary.id,
          itemId: item.id,
          status: nextStatus,
        },
      });
      if (updated) {
        onChange(updated);
        if (nextStatus === "hidden") {
          toast("Item ocultado do seu roteiro.", {
            action: {
              label: "Desfazer",
              onClick: () => {
                setUserItineraryItemStatusFn({
                  data: { itineraryId: itinerary.id, itemId: item.id, status: "active" },
                }).then((restored) => {
                  if (restored) onChange(restored);
                });
              },
            },
          });
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar status.");
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleLock = async (item: UserItineraryItemDTO) => {
    setBusyId(item.id);
    try {
      const updated = await updateUserItineraryItemFn({
        data: {
          itineraryId: itinerary.id,
          itemId: item.id,
          locked: !item.locked,
        },
      });
      if (updated) onChange(updated);
    } finally {
      setBusyId(null);
    }
  };

  const handleAddDay = async () => {
    try {
      const updated = await addUserItineraryDayFn({ data: { itineraryId: itinerary.id } });
      if (updated) {
        onChange(updated);
        const last = updated.days[updated.days.length - 1];
        if (last) setSelectedDayId(last.id);
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao adicionar dia.");
    }
  };

  const handleExportIcs = () => {
    const stops = activeItems.map((item) => {
      const day = itinerary.days.find((d) => d.id === item.day_id);
      return {
        id: item.id,
        title: item.place?.name || "Passeio",
        date: day?.date_value || itinerary.start_date || undefined,
        startTime: TIME_SLOT_START[item.time_slot] || "10:00",
        durationMinutes:
          item.custom_duration_minutes ||
          item.place?.factual_data?.avg_duration_minutes ||
          90,
        location:
          item.place?.address_formatted ||
          item.place?.neighborhood ||
          destinationName,
        notes: item.user_notes || item.place?.editorial_data?.short_summary || undefined,
        googleMapsUrl: item.place?.navigation_links?.google_maps,
      };
    });

    triggerBrowserIcsDownload({
      reservationCode: tripCode || itinerary.id.slice(0, 8),
      destination: destinationName,
      operatorName: "Waesy Turismo",
      travelStartDate: itinerary.start_date || undefined,
      travelEndDate: itinerary.end_date || undefined,
      itineraryStops: stops,
    });
    toast.success("Arquivo .ics gerado para Google Agenda, Apple Calendar e celular.");
  };

  return (
    <section className="space-y-5">
      {/* Cabeçalho e Exportação para Agenda */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-foreground">{itinerary.title}</h3>
          <p className="text-xs text-muted-foreground">
            Organize dia a dia, oculte o que preferir e exporte direto para a agenda do celular.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleExportIcs}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
          >
            <Download className="size-4" />
            <span>Agenda (.ics)</span>
          </Button>
          {hiddenItems.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setShowHiddenDrawer((v) => !v)}
              className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2"
            >
              <EyeOff className="size-4" />
              <span>Ocultados ({hiddenItems.length})</span>
            </Button>
          )}
        </div>
      </div>

      {/* Seletor de Dias */}
      <div className="flex flex-wrap items-center gap-2">
        {itinerary.days.map((d) => (
          <Button
            key={d.id}
            type="button"
            variant={selectedDayId === d.id ? "default" : "outline"}
            onClick={() => setSelectedDayId(d.id)}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
          >
            {d.title || `Dia ${d.day_number}`}
          </Button>
        ))}
        <Button
          type="button"
          variant="ghost"
          onClick={handleAddDay}
          className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1"
        >
          <Plus className="size-4" />
          <span>Novo dia</span>
        </Button>
        {dayItems.length > 0 && (
          <Badge variant="secondary" className="ml-auto text-xs font-mono">
            {dayItems.length} parada(s) · ~{totalDayLabel}
          </Badge>
        )}
      </div>

      {/* Lista do Dia */}
      {dayItems.length === 0 ? (
        <div className="p-6 rounded-2xl border border-dashed border-border text-center space-y-1">
          <Calendar className="size-5 mx-auto text-muted-foreground" />
          <p className="text-sm font-semibold text-foreground">
            Nenhuma parada neste dia ainda
          </p>
          <p className="text-xs text-muted-foreground">
            Adicione locais abaixo via busca instantânea ou peça sugestões à IA.
          </p>
        </div>
      ) : (
        <ol className="space-y-3">
          {dayItems.map((item, idx) => {
            const place = item.place;
            const gcalUrl = buildGoogleCalendarEventUrl({
              title: place?.name || "Passeio",
              date: activeDay?.date_value || itinerary.start_date || undefined,
              startTime: TIME_SLOT_START[item.time_slot] || "10:00",
              durationMinutes:
                item.custom_duration_minutes ||
                place?.factual_data?.avg_duration_minutes ||
                90,
              location: place?.address_formatted || place?.neighborhood || destinationName,
              details: item.user_notes || place?.editorial_data?.short_summary || undefined,
            });
            return (
              <li
                key={item.id}
                draggable={busyId === null}
                onDragStart={() => setDraggedItemId(item.id)}
                onDragEnd={() => setDraggedItemId(null)}
                onDragOver={(e) => {
                  if (draggedItemId && draggedItemId !== item.id) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!draggedItemId || draggedItemId === item.id) return;
                  const dragged = dayItems.find((x) => x.id === draggedItemId);
                  setDraggedItemId(null);
                  if (dragged) {
                    void handleMove(dragged, item.day_id, dragged.time_slot, idx + 1);
                  }
                }}
                className="space-y-2"
              >
                {idx > 0 && item.travel_from_previous?.label && (
                  <p className="text-xs text-muted-foreground pl-4">
                    {item.travel_from_previous.label}
                  </p>
                )}
                <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="size-7 rounded-lg bg-primary/10 text-primary text-xs font-bold font-mono inline-flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => place && onOpenPlace?.(place)}
                        className="text-sm font-bold text-foreground hover:text-primary text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                      >
                        {place?.name || "Local"}
                      </button>
                      <Badge variant="outline" className="text-xs">
                        {TIME_SLOT_LABELS[item.time_slot]}
                      </Badge>
                      {item.origin === "ai_suggested" && (
                        <Badge variant="secondary" className="text-xs">
                          Sugerido para você
                        </Badge>
                      )}
                    </div>
                    {place?.neighborhood && (
                      <p className="text-xs text-muted-foreground pl-9">{place.neighborhood}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 shrink-0">
                    {itinerary.days.length > 1 && (
                      <select
                        aria-label={`Mover ${place?.name || "parada"} para outro dia`}
                        value={item.day_id || ""}
                        disabled={busyId === item.id}
                        onChange={(e) =>
                          handleMove(item, e.target.value || null, item.time_slot)
                        }
                        className="h-11 min-h-11 px-2 rounded-xl border border-input bg-background text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {itinerary.days.map((d) => (
                          <option key={d.id} value={d.id}>
                            Dia {d.day_number}
                          </option>
                        ))}
                      </select>
                    )}
                    <select
                      aria-label={`Turno de ${place?.name || "parada"}`}
                      value={item.time_slot}
                      disabled={busyId === item.id}
                      onChange={(e) =>
                        handleMove(item, item.day_id, e.target.value as PlaceTimeSlot)
                      }
                      className="h-11 min-h-11 px-2 rounded-xl border border-input bg-background text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {Object.entries(TIME_SLOT_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={idx === 0 || busyId === item.id}
                      onClick={() => handleMove(item, item.day_id, item.time_slot, Math.max(0, idx - 1))}
                      aria-label="Mover para cima"
                      className="size-11 min-h-11 p-0 rounded-xl"
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={idx === dayItems.length - 1 || busyId === item.id}
                      onClick={() => handleMove(item, item.day_id, item.time_slot, idx + 2)}
                      aria-label="Mover para baixo"
                      className="size-11 min-h-11 p-0 rounded-xl"
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busyId === item.id}
                      onClick={() => handleToggleLock(item)}
                      aria-label={item.locked ? "Desbloquear horário" : "Fixar horário"}
                      className="size-11 min-h-11 p-0 rounded-xl"
                    >
                      {item.locked ? <Lock className="size-4 text-primary" /> : <Unlock className="size-4" />}
                    </Button>
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="size-11 min-h-11 p-0 rounded-xl"
                    >
                      <a
                        href={gcalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Adicionar ${place?.name || "parada"} ao Google Agenda`}
                      >
                        <Calendar className="size-4" />
                      </a>
                    </Button>
                    {place?.navigation_links?.google_maps && (
                      <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="size-11 min-h-11 p-0 rounded-xl"
                      >
                        <a
                          href={place.navigation_links.google_maps}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Ir até ${place.name}`}
                        >
                          <Navigation className="size-4" />
                        </a>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busyId === item.id}
                      onClick={() => handleToggleStatus(item, "hidden")}
                      aria-label={`Ocultar ${place?.name || "parada"}`}
                      className="size-11 min-h-11 p-0 rounded-xl text-muted-foreground hover:text-foreground"
                    >
                      <EyeOff className="size-4" />
                    </Button>
                  </div>
                  </div>

                  {/* Notas pessoais e duração inline */}
                  {editingItemId === item.id ? (
                    <div className="pt-3 border-t border-border grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Input
                        value={draftDuration}
                        onChange={(e) => setDraftDuration(e.target.value)}
                        type="number"
                        min={5}
                        max={1440}
                        placeholder="Duração (min)"
                        aria-label="Duração em minutos"
                        className="h-11"
                      />
                      <Input
                        value={draftNotes}
                        onChange={(e) => setDraftNotes(e.target.value)}
                        placeholder="Nota pessoal (ex.: levar dinheiro, reserva)"
                        aria-label="Nota pessoal da parada"
                        className="h-11 sm:col-span-2"
                      />
                      <div className="flex items-center gap-2 sm:col-span-3">
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === item.id}
                          onClick={() => handleSaveItemDetails(item)}
                          className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
                        >
                          Salvar nota
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingItemId(null)}
                          className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold"
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-xs">
                      <p className="text-muted-foreground">
                        {item.user_notes ||
                          (item.custom_duration_minutes
                            ? `Duração definida: ${item.custom_duration_minutes} min`
                            : "Sem notas pessoais.")}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingItemId(item.id);
                          setDraftDuration(
                            item.custom_duration_minutes ? String(item.custom_duration_minutes) : "",
                          );
                          setDraftNotes(item.user_notes || "");
                        }}
                        className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold"
                      >
                        Editar nota
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {/* Gaveta de Ocultados */}
      {showHiddenDrawer && hiddenItems.length > 0 && (
        <div className="rounded-2xl bg-muted/40 p-4 space-y-3 border border-border">
          <p className="text-xs font-bold text-foreground">
            Itens ocultados deste roteiro (continuam no catálogo global)
          </p>
          <div className="space-y-2">
            {hiddenItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 p-3 rounded-xl bg-card border border-border"
              >
                <span className="text-xs font-semibold text-foreground truncate">
                  {item.place?.name || "Local"}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyId === item.id}
                  onClick={() => handleToggleStatus(item, "active")}
                  className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1 shrink-0"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Restaurar</span>
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Busca instantânea (0 tokens) + Pesquisa assistida por IA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <p className="text-xs font-bold text-foreground flex items-center gap-2">
            <Search className="size-4 text-primary" />
            <span>Adicionar do catálogo</span>
          </p>
          <div className="flex gap-2">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              placeholder={`Buscar praia, museu, restaurante em ${destinationName}`}
              className="h-11"
            />
            <Button
              type="button"
              variant="outline"
              disabled={isSearching}
              onClick={handleSearch}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold shrink-0"
            >
              {isSearching ? "..." : "Buscar"}
            </Button>
          </div>
          {searchResults.length > 0 && (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {searchResults.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl bg-muted/40"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{p.name}</p>
                    {p.neighborhood && (
                      <p className="text-xs text-muted-foreground truncate">{p.neighborhood}</p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyId === p.id}
                    onClick={() => handleAddPlace(p)}
                    className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold shrink-0"
                  >
                    + Dia
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <p className="text-xs font-bold text-foreground flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <span>Pedir sugestões à IA</span>
          </p>
          <div className="flex gap-2">
            <Input
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAskAi()}
              placeholder="Ex: 3 lugares culturais diferentes ou praias tranquilas"
              className="h-11"
            />
            <Button
              type="button"
              disabled={isAskingAi || aiPrompt.trim().length < 3}
              onClick={handleAskAi}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold shrink-0"
            >
              {isAskingAi ? "Buscando..." : "Sugerir"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            A IA consulta primeiro nossa base canônica e só pesquisa novidades para o que faltar.
          </p>
        </div>
      </div>
    </section>
  );
}
