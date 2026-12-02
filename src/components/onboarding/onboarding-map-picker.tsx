import { useCallback, useEffect, useRef, useState } from "react";
import { Crosshair, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import type { Map, Marker } from "maplibre-gl";
import { getCanonicalMapStyle, setupMapResizeObserver } from "@/lib/map-styles";
import {
  geocodeStructuredAddress,
  reverseGeocode,
  type GeocodePrecision,
} from "@/services/public-apis.functions";
import { formatCep } from "@/lib/document-validator";
import { getStoredLocation } from "@/components/location/location-master-pill";

export interface OnboardingMapPickerProps {
  latitude?: number;
  longitude?: number;
  street?: string;
  number?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  cep?: string;
  onCoordinatesChange: (lat: number, lng: number) => void;
  onReverseAddress?: (addr: {
    street?: string;
    number?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    cep?: string;
  }) => void;
}

const PRECISION_LABEL: Record<GeocodePrecision, string> = {
  rooftop: "Exato no número",
  street: "Na rua",
  neighborhood: "No bairro",
  city: "Centro da cidade",
};

export function OnboardingMapPicker({
  latitude,
  longitude,
  street,
  number,
  neighborhood,
  city,
  state,
  cep,
  onCoordinatesChange,
  onReverseAddress,
}: OnboardingMapPickerProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<Map | null>(null);
  const markerInstance = useRef<Marker | null>(null);
  const latestCoordsRef = useRef<{ lat?: number; lng?: number }>({ lat: latitude, lng: longitude });
  const skipNextAutoGeocodeRef = useRef(false);
  const lastGeocodedKeyRef = useRef("");
  const [isLocating, setIsLocating] = useState(false);
  const [precision, setPrecision] = useState<GeocodePrecision | null>(null);

  latestCoordsRef.current = { lat: latitude, lng: longitude };

  const applyPinReverseGeocode = useCallback(
    async (lat: number, lng: number) => {
      const fixedLat = Number(lat.toFixed(6));
      const fixedLng = Number(lng.toFixed(6));
      skipNextAutoGeocodeRef.current = true;
      setPrecision("rooftop");
      onCoordinatesChange(fixedLat, fixedLng);

      try {
        const rev = await reverseGeocode({ data: { lat: fixedLat, lng: fixedLng } });
        skipNextAutoGeocodeRef.current = true;
        onReverseAddress?.({
          street: rev.street || undefined,
          number: rev.number || undefined,
          neighborhood: rev.neighborhood || undefined,
          city: rev.city || undefined,
          state: rev.state || undefined,
          cep: rev.zipCode ? formatCep(rev.zipCode) : undefined,
        });
        toast.success("Ponto no mapa ajustado.");
      } catch {
        // Mantém as coordenadas exatas escolhidas manualmente pelo usuário
      }
    },
    [onCoordinatesChange, onReverseAddress],
  );

  const applyPinReverseRef = useRef(applyPinReverseGeocode);
  applyPinReverseRef.current = applyPinReverseGeocode;

  const locateCurrentAddress = useCallback(
    async (manual = false) => {
      const cleanCity = String(city || "").trim();
      const cleanStreet = String(street || "").trim();
      if (cleanCity.length < 2) {
        if (manual) toast.info("Informe ao menos a cidade para localizar no mapa.");
        return;
      }

      const key = [
        cleanStreet,
        String(number || "").trim(),
        String(neighborhood || "").trim(),
        cleanCity,
        String(state || "").trim().toUpperCase(),
      ]
        .join("|")
        .toLowerCase();

      if (!manual && key === lastGeocodedKeyRef.current) return;
      lastGeocodedKeyRef.current = key;

      setIsLocating(true);
      try {
        const res = await geocodeStructuredAddress({
          data: {
            street: cleanStreet,
            number: String(number || "").trim(),
            neighborhood: String(neighborhood || "").trim(),
            city: cleanCity,
            state: String(state || "").trim().toUpperCase(),
            cep: String(cep || "").trim(),
          },
        });

        if (res && typeof res.lat === "number" && typeof res.lng === "number") {
          setPrecision(res.precision);
          onCoordinatesChange(res.lat, res.lng);
          const zoomLevel = res.precision === "rooftop" ? 17 : res.precision === "street" ? 16 : 14;
          if (mapInstance.current && markerInstance.current) {
            markerInstance.current.setLngLat([res.lng, res.lat]);
            mapInstance.current.flyTo({ center: [res.lng, res.lat], zoom: zoomLevel, essential: true });
          }
          if (manual) {
            toast.success(
              res.precision === "rooftop"
                ? "Endereço localizado no número exato."
                : "Endereço localizado no mapa. Arraste ou clique para ajuste fino.",
            );
          }
        } else if (manual) {
          toast.error("Não foi possível localizar este endereço. Clique ou arraste o pino no mapa.");
        }
      } catch {
        if (manual) {
          toast.error("Erro ao consultar geolocalização. Clique ou arraste o pino no mapa.");
        }
      } finally {
        setIsLocating(false);
      }
    },
    [street, number, neighborhood, city, state, cep, onCoordinatesChange],
  );

  // Sincronização automática debounced quando o endereço digitado mudar
  useEffect(() => {
    if (skipNextAutoGeocodeRef.current) {
      skipNextAutoGeocodeRef.current = false;
      return;
    }
    const cleanCity = String(city || "").trim();
    const cleanStreet = String(street || "").trim();
    if (cleanCity.length < 2) return;
    if (!cleanStreet && latitude && longitude) return;

    const timer = setTimeout(() => {
      void locateCurrentAddress(false);
    }, 700);
    return () => clearTimeout(timer);
  }, [street, number, neighborhood, city, state, locateCurrentAddress, latitude, longitude]);

  useEffect(() => {
    if (!mapContainer.current || mapInstance.current) return;
    let isMounted = true;
    let cleanupResize: (() => void) | undefined;

    import("maplibre-gl").then((maplibreglModule: any) => {
      if (!isMounted || !mapContainer.current || mapInstance.current) return;
      import("maplibre-gl/dist/maplibre-gl.css" as any).catch(() => {});
      const maplibregl: any = maplibreglModule.default || maplibreglModule;

      const stored = typeof window !== "undefined" ? getStoredLocation() : null;
      const initialLat = latestCoordsRef.current.lat || stored?.lat || -27.1004;
      const initialLng = latestCoordsRef.current.lng || stored?.lng || -52.6152;
      const hasRealCoords = Boolean(latestCoordsRef.current.lat && latestCoordsRef.current.lng);

      const map = new maplibregl.Map({
        container: mapContainer.current,
        style: getCanonicalMapStyle(undefined, "osm_standard"),
        center: [initialLng, initialLat],
        zoom: hasRealCoords ? 17 : 13,
        attributionControl: false,
      });
      mapInstance.current = map;

      cleanupResize = setupMapResizeObserver(map, mapContainer.current);
      map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

      const markerEl = document.createElement("div");
      markerEl.className = "cursor-grab active:cursor-grabbing";
      markerEl.innerHTML = `
        <div class="relative flex items-center justify-center">
          <div class="size-8 rounded-full bg-primary/20 animate-ping motion-reduce:animate-none absolute inset-0"></div>
          <div class="size-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center border-2 border-background">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
          </div>
        </div>
      `;

      const marker = new maplibregl.Marker({ element: markerEl, draggable: true })
        .setLngLat([initialLng, initialLat])
        .addTo(map);
      markerInstance.current = marker;

      marker.on("dragend", () => {
        const lngLat = marker.getLngLat();
        if (!lngLat) return;
        void applyPinReverseRef.current(lngLat.lat, lngLat.lng);
      });

      map.on("click", (e: any) => {
        if (!e?.lngLat) return;
        marker.setLngLat([e.lngLat.lng, e.lngLat.lat]);
        void applyPinReverseRef.current(e.lngLat.lat, e.lngLat.lng);
      });
    });

    return () => {
      isMounted = false;
      cleanupResize?.();
      mapInstance.current?.remove();
      mapInstance.current = null;
      markerInstance.current = null;
    };
  }, []);

  useEffect(() => {
    if (latitude && longitude && mapInstance.current && markerInstance.current) {
      const zoomLevel = precision === "rooftop" ? 17 : precision === "street" ? 16 : 16;
      mapInstance.current.flyTo({ center: [longitude, latitude], zoom: zoomLevel, essential: true });
      markerInstance.current.setLngLat([longitude, latitude]);
    }
  }, [latitude, longitude, precision]);

  return (
    <div className="space-y-2 pt-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-sm font-medium text-foreground flex items-center gap-2">
          <MapPin className="size-4 text-primary shrink-0" />
          <span>Ponto no Mapa (clique ou arraste)</span>
        </span>
        <div className="flex items-center gap-2 flex-wrap">
          {precision && (
            <span className="text-2xs font-medium text-primary">
              {PRECISION_LABEL[precision]}
            </span>
          )}
          {latitude && longitude && (
            <span className="text-2xs font-mono text-muted-foreground">
              {latitude.toFixed(5)}, {longitude.toFixed(5)}
            </span>
          )}
          {city && city.trim().length >= 2 && (
            <button
              type="button"
              onClick={() => void locateCurrentAddress(true)}
              disabled={isLocating}
              className="h-11 sm:h-8 min-h-11 sm:min-h-8 px-3 rounded-lg border border-border/80 bg-background hover:bg-muted text-xs font-medium text-foreground inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {isLocating ? (
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
              ) : (
                <Crosshair className="size-3.5 text-primary" />
              )}
              <span>Localizar endereço</span>
            </button>
          )}
        </div>
      </div>
      <div className="h-48 sm:h-56 w-full rounded-xl border border-border/70 overflow-hidden relative">
        <div ref={mapContainer} className="size-full" />
      </div>
    </div>
  );
}
