import React, { useMemo, useState } from "react";
import {
  MapPin,
  Navigation,
  Phone,
  MessageCircle,
  ExternalLink,
  CheckCircle2,
  Building2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MapLibreCanvas, type MapMarkerItem } from "@/components/mobility/maplibre-canvas";
import { cn } from "@/lib/utils";
import {
  hasValidCoordinates,
  sanitizeVisualInternalHref,
  sanitizeVisualMediaUrl,
  type InteractiveMapBlockData,
  type InteractiveMapPlaceItem,
  type VisualBlockAction,
} from "@/lib/ai/visual-blocks";

export interface InlineInteractiveMapBlockProps {
  data: InteractiveMapBlockData;
  onAction?: (action: VisualBlockAction) => void;
  className?: string;
}

function formatGoogleMapsUrl(place: InteractiveMapPlaceItem, city?: string, state?: string): string {
  if (hasValidCoordinates(place.lat, place.lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${Number(place.lat)},${Number(place.lng)}`;
  }
  const q = [place.name, place.address, place.city || city, place.state || state]
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

function formatWhatsappUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8) return null;
  const full = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${full}`;
}

export function InlineInteractiveMapBlock({
  data,
  onAction,
  className,
}: InlineInteractiveMapBlockProps) {
  const places = Array.isArray(data?.places) ? data.places : [];
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(
    places[0]?.id || null,
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of places) {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    }
    return Array.from(set).slice(0, 6);
  }, [places]);

  const filteredPlaces = useMemo(() => {
    if (selectedCategory === "all") return places;
    return places.filter((p) => (p.category || "").trim() === selectedCategory);
  }, [places, selectedCategory]);

  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    return filteredPlaces
      .filter((p) => hasValidCoordinates(p.lat, p.lng))
      .map((p) => ({
        id: p.id,
        lat: Number(p.lat),
        lng: Number(p.lng),
        title: p.name,
        kind: p.category || "local",
        category: p.category || "Local",
        image_url: sanitizeVisualMediaUrl(p.image_url),
      }));
  }, [filteredPlaces]);

  const activePlace = useMemo(() => {
    return (
      filteredPlaces.find((p) => p.id === selectedPlaceId) ||
      filteredPlaces[0] ||
      null
    );
  }, [filteredPlaces, selectedPlaceId]);

  const mapCenter = useMemo(() => {
    if (activePlace && hasValidCoordinates(activePlace.lat, activePlace.lng)) {
      return { lat: Number(activePlace.lat), lng: Number(activePlace.lng) };
    }
    if (mapMarkers.length > 0) {
      return { lat: mapMarkers[0].lat, lng: mapMarkers[0].lng };
    }
    if (hasValidCoordinates(data?.userLat, data?.userLng)) {
      return { lat: Number(data.userLat), lng: Number(data.userLng) };
    }
    return undefined;
  }, [activePlace, mapMarkers, data?.userLat, data?.userLng]);

  if (places.length === 0) {
    return (
      <div className={cn("rounded-xl border border-border bg-card p-4 text-center space-y-1 w-full", className)}>
        <Building2 className="size-6 text-muted-foreground mx-auto" />
        <p className="text-xs font-semibold text-foreground">Nenhum local encontrado no mapa</p>
        <p className="text-xs text-muted-foreground">Refine a busca para localizar enderecos verificados.</p>
      </div>
    );
  }

  return (
    <div className={cn("w-full space-y-3", className)}>
      {/* Cabecalho */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="size-4 text-primary shrink-0" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground truncate">
            {data.title || "Mapa de Estabelecimentos"}
          </h4>
        </div>
        <div className="flex items-center gap-2">
          {data.city && (
            <Badge variant="outline" className="text-2xs">
              {data.city}{data.state ? ` / ${data.state}` : ""}
            </Badge>
          )}
          <Badge variant="secondary" className="text-2xs font-mono">
            {filteredPlaces.length} locais
          </Badge>
        </div>
      </div>

      {/* Filtros por categoria */}
      {categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={cn(
              "h-11 min-h-11 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selectedCategory === "all"
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            Todos ({places.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={cn(
                "h-11 min-h-11 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selectedCategory === cat
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Mapa real interativo MapLibre quando ha ao menos 1 coordenada valida */}
      {mapMarkers.length > 0 && (
        <div className="h-64 sm:h-72 w-full rounded-xl overflow-hidden border border-border bg-muted">
          <MapLibreCanvas
            markers={mapMarkers}
            selectedMarkerId={activePlace?.id || null}
            onMarkerClick={(marker) => setSelectedPlaceId(marker.id)}
            center={mapCenter}
            zoom={mapMarkers.length > 1 ? 13 : 15}
          />
        </div>
      )}

      {/* Fita horizontal de locais sincronizada com os pinos do mapa */}
      <div className="carousel flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2">
        {filteredPlaces.map((place, idx) => {
          const isSelected = activePlace?.id === place.id;
          const safeImg = sanitizeVisualMediaUrl(place.image_url);
          const safeHref = sanitizeVisualInternalHref(place.href || place.action?.payload?.href);
          const waUrl = formatWhatsappUrl(place.whatsapp || place.phone);

          return (
            <div
              key={place.id || idx}
              className={cn(
                "snap-start shrink-0 w-72 rounded-xl border bg-card p-3 flex flex-col justify-between gap-3 transition-colors",
                isSelected ? "border-primary ring-1 ring-primary/30" : "border-border",
              )}
            >
              <button
                type="button"
                onClick={() => setSelectedPlaceId(place.id)}
                className="text-left space-y-2 w-full min-h-11 cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {safeImg && (
                  <div className="w-full aspect-video rounded-lg overflow-hidden bg-muted border border-border/50">
                    <img
                      src={safeImg}
                      alt={place.name}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        (e.currentTarget as HTMLElement).style.display = "none";
                      }}
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h5 className="text-xs font-bold text-foreground line-clamp-1">{place.name}</h5>
                    {place.verified && (
                      <CheckCircle2 className="size-4 text-primary shrink-0" aria-label="Verificado" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {place.category && (
                      <Badge variant="outline" className="text-2xs">
                        {place.category}
                      </Badge>
                    )}
                    {typeof place.is_open === "boolean" && (
                      <Badge variant={place.is_open ? "secondary" : "outline"} className="text-2xs">
                        {place.is_open ? "Aberto agora" : "Fechado"}
                      </Badge>
                    )}
                    {typeof place.distance_km === "number" && (
                      <span className="text-2xs font-mono text-muted-foreground">
                        {place.distance_km.toFixed(1)} km
                      </span>
                    )}
                  </div>

                  {place.address && (
                    <p className="text-xs text-muted-foreground line-clamp-2 flex items-start gap-1">
                      <MapPin className="size-3 text-primary shrink-0 mt-1" />
                      <span>{place.address}</span>
                    </p>
                  )}
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
                {(place.action || safeHref) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedPlaceId(place.id);
                      if (place.action) {
                        onAction?.(place.action);
                      } else if (safeHref) {
                        onAction?.({
                          id: `open-place-${place.id}`,
                          label: "Ver Perfil",
                          action_type: "open_place",
                          payload: { placeId: place.id, slug: place.slug, storeId: place.store_id, href: safeHref },
                        });
                      }
                    }}
                    className="flex-1 h-11 min-h-11 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Ver Perfil
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  asChild
                  className="h-11 min-h-11 px-3 rounded-lg text-xs border border-border/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <a
                    href={formatGoogleMapsUrl(place, data.city, data.state)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    title="Abrir rota no mapa"
                  >
                    <Navigation className="size-4 text-primary" />
                    <span className="sr-only sm:not-sr-only">Rota</span>
                  </a>
                </Button>

                {waUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    asChild
                    className="h-11 min-h-11 px-3 rounded-lg text-xs border border-border/50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      title="Chamar no WhatsApp"
                    >
                      <MessageCircle className="size-4 text-success" />
                    </a>
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Resumo de acao rapida do pino selecionado */}
      {activePlace && (
        <div className="rounded-xl border border-border bg-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="min-w-0 space-y-1">
            <p className="font-bold text-foreground truncate">{activePlace.name}</p>
            <p className="text-muted-foreground truncate">
              {[activePlace.address, activePlace.neighborhood, activePlace.city].filter(Boolean).join(" · ") || "Endereco verificado"}
            </p>
            {(activePlace.phone || activePlace.whatsapp) && (
              <p className="font-mono text-muted-foreground flex items-center gap-1">
                <Phone className="size-3 shrink-0" />
                <span>{activePlace.phone || activePlace.whatsapp}</span>
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            asChild
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <a
              href={formatGoogleMapsUrl(activePlace, data.city, data.state)}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-2 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Abrir GPS</span>
              <ExternalLink className="size-4" />
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}
