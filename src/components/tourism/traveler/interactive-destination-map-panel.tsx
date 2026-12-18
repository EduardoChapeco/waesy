import React, { useEffect, useMemo, useState } from "react";
import {
  Compass,
  Copy,
  ExternalLink,
  MapPin,
  Sparkles,
  Store,
  Tag,
  Utensils,
  Video,
  Waves,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MapLibreCanvas, type MapMarkerItem } from "@/components/mobility/maplibre-canvas";
import { resolveExternalVideoEmbedSrc } from "@/lib/tourism/proposal-normalization";
import {
  listDestinationCuratedPinsFn,
  listPlatformPartnerStoresByCityFn,
  type DestinationCuratedPinDTO,
  type DestinationPinType,
  type PlatformPartnerStoreDTO,
} from "@/services/destination-pins.functions";
import type { TransportMode } from "@/lib/tourism/bus-seat-engine";

const PIN_TYPE_LABELS: Record<DestinationPinType, string> = {
  attraction: "Ponto Turístico",
  beach: "Praia",
  restaurant: "Restaurante Parceiro",
  store: "Loja Parceira",
  hotel: "Hospedagem",
  boarding: "Embarque",
  port: "Porto",
  airport: "Aeroporto",
};

export function InteractiveDestinationMapPanel({
  city,
  transportMode = "bus",
  destinationSlug,
  storeId,
}: {
  city: string;
  transportMode?: TransportMode;
  destinationSlug?: string | null;
  storeId?: string | null;
}) {
  const [pins, setPins] = useState<DestinationCuratedPinDTO[]>([]);
  const [partnerStores, setPartnerStores] = useState<PlatformPartnerStoreDTO[]>([]);
  const [selectedPin, setSelectedPin] = useState<DestinationCuratedPinDTO | null>(null);
  const [activeFilter, setActiveFilter] = useState<"all" | "attraction" | "restaurant" | "store">("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!city && !destinationSlug) {
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);
    Promise.allSettled([
      listDestinationCuratedPinsFn({
        data: {
          city: city || undefined,
          destinationSlug: destinationSlug || undefined,
          storeId: storeId || undefined,
        },
      }),
      city ? listPlatformPartnerStoresByCityFn({ data: { city } }) : Promise.resolve([]),
    ])
      .then(([pinsRes, storesRes]) => {
        if (!mounted) return;
        const loadedPins = pinsRes.status === "fulfilled" ? pinsRes.value : [];
        const loadedStores = storesRes.status === "fulfilled" ? storesRes.value : [];
        setPins(loadedPins);
        setPartnerStores(loadedStores);
        if (loadedPins.length > 0) setSelectedPin(loadedPins[0]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [city, destinationSlug, storeId]);

  const filteredPins = useMemo(() => {
    if (activeFilter === "all") return pins;
    if (activeFilter === "attraction") {
      return pins.filter((p) => p.pin_type === "attraction" || p.pin_type === "beach" || p.pin_type === "port");
    }
    return pins.filter((p) => p.pin_type === activeFilter);
  }, [pins, activeFilter]);

  const markers: MapMarkerItem[] = useMemo(
    () =>
      filteredPins.map((p) => ({
        id: p.id,
        lat: p.latitude,
        lng: p.longitude,
        title: p.title,
        category: p.pin_type,
        image_url: p.cover_image_url || null,
      })),
    [filteredPins],
  );

  const mapCenter: [number, number] = useMemo(() => {
    if (selectedPin) return [selectedPin.longitude, selectedPin.latitude];
    if (filteredPins.length > 0) return [filteredPins[0].longitude, filteredPins[0].latitude];
    return [-48.6345, -26.9926];
  }, [selectedPin, filteredPins]);

  const modeHeading =
    transportMode === "bus"
      ? "Mapa da Rota, Paradas & Parceiros"
      : transportMode === "cruise"
        ? "Mapa de Portos, Passeios & Parceiros"
        : "Explorar Destino · Sugestões & Parceiros";

  const copyCoupon = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code);
      toast.success(`Cupom ${code} copiado!`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
            <Compass className="size-4 text-primary" />
            <span>{modeHeading}</span>
          </h4>
          <p className="text-xs text-muted-foreground">
            {transportMode === "bus"
              ? "Toque nos pontos do mapa para ver fotos, vídeos, horários e restaurantes parceiros."
              : "Explore sugestões da agência com datas, preços, cardápios e descontos exclusivos."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "all", label: "Todos" },
              { id: "attraction", label: "Pontos & Praias" },
              { id: "restaurant", label: "Restaurantes" },
              { id: "store", label: "Lojas" },
            ] as const
          ).map((f) => (
            <Button
              key={f.id}
              type="button"
              variant={activeFilter === f.id ? "default" : "outline"}
              onClick={() => setActiveFilter(f.id)}
              className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold"
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-56 rounded-xl bg-muted/40 animate-pulse motion-reduce:animate-none" />
      ) : filteredPins.length === 0 && partnerStores.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-border text-center space-y-1">
          <MapPin className="size-6 mx-auto text-muted-foreground" />
          <p className="text-xs font-bold text-foreground">
            Nenhum ponto cadastrado para {city || "este destino"} ainda
          </p>
          <p className="text-xs text-muted-foreground">
            A agência pode adicionar pontos turísticos, restaurantes e lojas parceiras no painel de Destinos.
          </p>
        </div>
      ) : (
        <>
          {filteredPins.length > 0 && (
            <div className="space-y-3">
              <div className="h-64 rounded-xl overflow-hidden border border-border">
                <MapLibreCanvas
                  center={mapCenter}
                  zoom={12}
                  markers={markers}
                  selectedMarkerId={selectedPin?.id || null}
                  onMarkerClick={(marker) => {
                    const found = filteredPins.find((p) => p.id === marker.id);
                    if (found) setSelectedPin(found);
                  }}
                />
              </div>

              {/* Lista horizontal de pins clicáveis */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredPins.map((pin) => {
                  const isSel = selectedPin?.id === pin.id;
                  return (
                    <button
                      key={pin.id}
                      type="button"
                      onClick={() => setSelectedPin(pin)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        isSel
                          ? "border-primary bg-primary/5"
                          : "border-border bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-foreground truncate">{pin.title}</span>
                        <Badge variant="outline" className="text-2xs shrink-0">
                          {PIN_TYPE_LABELS[pin.pin_type]}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-2xs text-muted-foreground">
                        {pin.suggested_day && <span>Dia {pin.suggested_day}</span>}
                        {pin.suggested_time && <span>• {pin.suggested_time}</span>}
                        {pin.price_label && <span>• {pin.price_label}</span>}
                        {pin.exclusive_discount_label && (
                          <Badge variant="secondary" className="text-2xs gap-1">
                            <Tag className="size-3" /> {pin.exclusive_discount_label}
                          </Badge>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Card rico do ponto selecionado (Fotos, Vídeo, Cardápio & Desconto) */}
              {selectedPin && (
                <div className="p-4 rounded-xl bg-muted/20 border border-border space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="secondary" className="text-2xs">
                          {PIN_TYPE_LABELS[selectedPin.pin_type]}
                        </Badge>
                        {selectedPin.is_included_in_tour ? (
                          <Badge variant="default" className="text-2xs">
                            Incluso no Roteiro
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-2xs">
                            Sugestão de Exploração
                          </Badge>
                        )}
                      </div>
                      <h5 className="text-sm font-bold text-foreground">{selectedPin.title}</h5>
                      {selectedPin.address && (
                        <p className="text-xs text-muted-foreground">{selectedPin.address}</p>
                      )}
                    </div>

                    {selectedPin.price_label && (
                      <Badge variant="outline" className="font-mono text-xs">
                        {selectedPin.price_label}
                      </Badge>
                    )}
                  </div>

                  {selectedPin.cover_image_url && (
                    <img
                      src={selectedPin.cover_image_url}
                      alt={selectedPin.title}
                      className="w-full h-44 object-cover rounded-xl border border-border"
                    />
                  )}

                  {Array.isArray(selectedPin.media) && selectedPin.media.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {selectedPin.media.map((m, idx) => {
                        const embed = m.type === "video" ? resolveExternalVideoEmbedSrc(m.url) : null;
                        return m.type === "video" ? (
                          embed ? (
                            <iframe
                              key={idx}
                              src={embed}
                              title={m.caption || selectedPin.title}
                              className="w-full h-28 rounded-lg border border-border"
                              allowFullScreen
                            />
                          ) : (
                            <video
                              key={idx}
                              src={m.url}
                              controls
                              preload="metadata"
                              className="w-full h-28 object-cover rounded-lg border border-border"
                            />
                          )
                        ) : (
                          <img
                            key={idx}
                            src={m.url}
                            alt={m.caption || selectedPin.title}
                            className="w-full h-28 object-cover rounded-lg border border-border"
                          />
                        );
                      })}
                    </div>
                  )}

                  {selectedPin.description && (
                    <p className="text-xs text-muted-foreground whitespace-pre-line">
                      {selectedPin.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedPin.exclusive_coupon_code && (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => copyCoupon(selectedPin.exclusive_coupon_code!)}
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2"
                      >
                        <Copy className="size-4" />
                        <span>
                          Cupom Exclusivo: {selectedPin.exclusive_coupon_code}
                        </span>
                      </Button>
                    )}

                    {selectedPin.partner_menu_url && (
                      <Button
                        asChild
                        variant="outline"
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2"
                      >
                        <a href={selectedPin.partner_menu_url} target="_blank" rel="noreferrer">
                          <Utensils className="size-4" />
                          <span>Ver Cardápio / Vitrine</span>
                          <ExternalLink className="size-3.5" />
                        </a>
                      </Button>
                    )}

                    {selectedPin.video_url && (
                      <Button
                        asChild
                        variant="outline"
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2"
                      >
                        <a href={selectedPin.video_url} target="_blank" rel="noreferrer">
                          <Video className="size-4" />
                          <span>Assistir Vídeo</span>
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Restaurantes, Bares & Lojas Parceiras da Plataforma Waesy na Cidade */}
          {partnerStores.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-border/60">
              <div className="flex items-center justify-between gap-2">
                <h5 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                  <Store className="size-4 text-primary" />
                  <span>Restaurantes & Lojas Parceiras em {city}</span>
                </h5>
                <Badge variant="outline" className="text-2xs gap-1">
                  <Sparkles className="size-3" /> Benefício Viajante
                </Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {partnerStores.slice(0, 6).map((st) => (
                  <a
                    key={st.id}
                    href={`/loja/${st.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-3 rounded-xl border border-border bg-card hover:bg-muted/40 transition-colors flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {st.logo_url ? (
                        <img
                          src={st.logo_url}
                          alt={st.name}
                          className="size-10 rounded-lg object-cover border border-border shrink-0"
                        />
                      ) : (
                        <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <Waves className="size-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{st.name}</p>
                        <p className="text-2xs text-muted-foreground truncate">
                          {st.category || "Parceiro Local"} · Ver cardápio e ofertas
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="size-4 text-muted-foreground shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
