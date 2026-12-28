import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Building2,
  Clock,
  Compass,
  Crosshair,
  ExternalLink,
  Flame,
  Loader2,
  Minus,
  Navigation,
  Phone,
  Plus,
  Store,
  X,
} from "lucide-react";
import {
  applyMapCameraMode,
  getCanonicalMapStyle,
  setupMapResizeObserver,
} from "@/lib/map-styles";
import {
  buildCatchmentExtrusionFeatures,
  MAP_CAMERA_PRESETS,
  type SpatialViewMode,
} from "@/lib/spatial/spatial-core";
import {
  calculateHaversineDistanceKm,
  generateCatchmentRingsFeatureCollection,
  type GeoPointOfInterest,
  type IsochroneFeatureCollectionGeoJSON,
} from "@/lib/geo-analytics";
import type { CompetitorWebAuditDTO } from "@/services/geomarketing-cortex.functions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatMoney as formatBrlFromCents } from "@/lib/money";

export interface GeomarketingInteractiveMapProps {
  centerLat: number;
  centerLon: number;
  businessName: string;
  targetAddress: string;
  isochroneGeojson?: IsochroneFeatureCollectionGeoJSON | null;
  competitors: GeoPointOfInterest[];
  anchors: GeoPointOfInterest[];
  onSelectCoordinates?: (lat: number, lon: number) => void;
  isSimulating?: boolean;
  fullBleed?: boolean;
  score?: number | null;
  verdict?: "GO" | "PIVOT" | "NO_GO" | null;
  pendingPin?: { lat: number; lon: number } | null;
  focusedPoiId?: string | null;
  onSelectPoi?: (poi: GeoPointOfInterest | null) => void;
  onInspectCompetitor?: (poi: GeoPointOfInterest) => void;
  inspectingPoiId?: string | null;
  poiAudit?: CompetitorWebAuditDTO | null;
}

function resolveTokenColorForMap(tokenVarName: string): string {
  if (typeof document === "undefined") return "";
  const probe = document.createElement("span");
  probe.style.color = `var(${tokenVarName})`;
  probe.style.display = "none";
  document.body.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();

  const fallback = getComputedStyle(document.documentElement).color || "CanvasText";
  const colorToRasterize = computed || fallback;

  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return colorToRasterize;

  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = colorToRasterize;
  ctx.fillRect(0, 0, 1, 1);
  const px = ctx.getImageData(0, 0, 1, 1).data;
  if (px[3] === 0) return colorToRasterize;
  const hexChannel = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hexChannel(px[0])}${hexChannel(px[1])}${hexChannel(px[2])}`;
}

export function GeomarketingInteractiveMap({
  centerLat,
  centerLon,
  businessName,
  targetAddress,
  isochroneGeojson,
  competitors,
  anchors,
  onSelectCoordinates,
  isSimulating = false,
  fullBleed = false,
  score = null,
  verdict = null,
  pendingPin = null,
  focusedPoiId = null,
  onSelectPoi,
  onInspectCompetitor,
  inspectingPoiId = null,
  poiAudit = null,
}: GeomarketingInteractiveMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const maplibreRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const pendingMarkerRef = useRef<any>(null);
  const onSelectRef = useRef(onSelectCoordinates);
  onSelectRef.current = onSelectCoordinates;
  const onSelectPoiRef = useRef(onSelectPoi);
  onSelectPoiRef.current = onSelectPoi;

  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapRetryCount, setMapRetryCount] = useState(0);
  const [selectedPoi, setSelectedPoi] = useState<GeoPointOfInterest | null>(null);
  const [themeRevision, setThemeRevision] = useState(0);
  const [viewMode, setViewMode] = useState<SpatialViewMode>("2d");
  const [visibleLayers, setVisibleLayers] = useState<{
    isochrones: boolean;
    competitors: boolean;
    anchors: boolean;
    heatmap: boolean;
  }>({
    isochrones: true,
    competitors: true,
    anchors: true,
    heatmap: false,
  });

  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      setThemeRevision((prev) => prev + 1);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const handleSelectPoi = (poi: GeoPointOfInterest | null) => {
    setSelectedPoi(poi);
    onSelectPoiRef.current?.(poi);
  };

  // Inicialização do MapLibre GL
  useEffect(() => {
    if (typeof window === "undefined" || !mapContainerRef.current) return;

    let isMounted = true;
    let cleanupResize: (() => void) | undefined;

    async function initMap() {
      try {
        const maplibregl = await import("maplibre-gl");
        await import("maplibre-gl/dist/maplibre-gl.css" as any);
        if (!isMounted || !mapContainerRef.current) return;

        maplibreRef.current = maplibregl;

        if (mapInstanceRef.current) {
          mapInstanceRef.current.remove();
          mapInstanceRef.current = null;
        }

        const isDark = document.documentElement.classList.contains("dark");
        const style = getCanonicalMapStyle(isDark, "osm_standard");

        const map = new maplibregl.Map({
          container: mapContainerRef.current,
          style,
          center: [centerLon, centerLat],
          zoom: 14.2,
          attributionControl: false,
        });

        cleanupResize = setupMapResizeObserver(map, mapContainerRef.current);

        map.on("load", () => {
          if (!isMounted) return;
          mapInstanceRef.current = map;
          setMapError(null);
          setIsMapLoaded(true);
        });

        map.on("error", () => {
          if (!isMounted || mapInstanceRef.current) return;
          setMapError("Não foi possível carregar o mapa interativo neste navegador.");
        });

        map.on("click", (evt: any) => {
          if (!evt?.lngLat) return;
          const clickedLat = Number(evt.lngLat.lat.toFixed(6));
          const clickedLon = Number(evt.lngLat.lng.toFixed(6));
          if (onSelectRef.current) {
            onSelectRef.current(clickedLat, clickedLon);
          }
        });
      } catch (err) {
        console.warn("[GeomarketingInteractiveMap] Erro ao inicializar MapLibre:", err);
        if (isMounted) {
          setMapError("Falha ao inicializar o motor de mapa WebGL.");
        }
      }
    }

    initMap();

    return () => {
      isMounted = false;
      cleanupResize?.();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      if (pendingMarkerRef.current) {
        pendingMarkerRef.current.remove();
        pendingMarkerRef.current = null;
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [mapRetryCount]);

  // Foca automaticamente em um POI selecionado externamente (ex: lista do card flutuante)
  const allPois = useMemo(() => [...competitors, ...anchors], [competitors, anchors]);
  useEffect(() => {
    if (!focusedPoiId) return;
    const match = allPois.find((p) => p.id === focusedPoiId);
    if (!match) return;
    setSelectedPoi(match);
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo({
        center: [match.longitude, match.latitude],
        zoom: 15.2,
        duration: 500,
      });
    }
  }, [focusedPoiId, allPois]);

  // Centraliza mapa apenas quando o ponto alvo muda
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapLoaded) return;
    map.flyTo({
      center: [centerLon, centerLat],
      zoom: 14.2,
      duration: 500,
    });
  }, [centerLat, centerLon, isMapLoaded]);

  // Atualiza polígonos e cores de isócronas (500m, 1km, 2km)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapLoaded) return;

    try {
      const geojsonData =
        isochroneGeojson && isochroneGeojson.type === "FeatureCollection"
          ? isochroneGeojson
          : generateCatchmentRingsFeatureCollection(centerLat, centerLon, [2.0, 1.0, 0.5]);

      const sourceId = "cortex-isochrone-source";
      const fillLayerId = "cortex-isochrone-fill";
      const extrusionLayerId = "cortex-isochrone-extrusion";
      const lineLayerId = "cortex-isochrone-line";

      const ringWalk5 = resolveTokenColorForMap("--success");
      const ringWalk10 = resolveTokenColorForMap("--primary");
      const ringDrive = resolveTokenColorForMap("--info");

      const fillPaintExpr = [
        "match",
        ["get", "travelMode"],
        "walk_5min",
        ringWalk5,
        "walk_10min",
        ringWalk10,
        ringDrive,
      ];

      const extrudedGeojson = buildCatchmentExtrusionFeatures(geojsonData, 1);

      const existingSource = map.getSource(sourceId);
      if (existingSource) {
        existingSource.setData(extrudedGeojson);
        if (map.getLayer(fillLayerId)) {
          map.setPaintProperty(fillLayerId, "fill-color", fillPaintExpr);
        }
        if (map.getLayer(extrusionLayerId)) {
          map.setPaintProperty(extrusionLayerId, "fill-extrusion-color", fillPaintExpr);
        }
        if (map.getLayer(lineLayerId)) {
          map.setPaintProperty(lineLayerId, "line-color", fillPaintExpr);
        }
      } else {
        map.addSource(sourceId, {
          type: "geojson",
          data: extrudedGeojson,
        });

        map.addLayer({
          id: fillLayerId,
          type: "fill",
          source: sourceId,
          paint: {
            "fill-color": fillPaintExpr,
            "fill-opacity": [
              "match",
              ["get", "travelMode"],
              "walk_5min",
              0.18,
              "walk_10min",
              0.1,
              0.05,
            ],
          },
        });

        map.addLayer({
          id: extrusionLayerId,
          type: "fill-extrusion",
          source: sourceId,
          paint: {
            "fill-extrusion-color": fillPaintExpr,
            "fill-extrusion-height": ["coalesce", ["get", "extrusionHeightM"], 60],
            "fill-extrusion-base": ["coalesce", ["get", "baseHeightM"], 0],
            "fill-extrusion-opacity": [
              "match",
              ["get", "travelMode"],
              "walk_5min",
              0.38,
              "walk_10min",
              0.24,
              0.14,
            ],
          },
        });

        map.addLayer({
          id: lineLayerId,
          type: "line",
          source: sourceId,
          paint: {
            "line-color": fillPaintExpr,
            "line-width": 2,
            "line-dasharray": [2, 2],
          },
        });
      }

      const is3D = viewMode !== "2d";
      const fillVisibility = visibleLayers.isochrones && !is3D ? "visible" : "none";
      const extrusionVisibility = visibleLayers.isochrones && is3D ? "visible" : "none";
      const lineVisibility = visibleLayers.isochrones ? "visible" : "none";
      if (map.getLayer(fillLayerId)) {
        map.setLayoutProperty(fillLayerId, "visibility", fillVisibility);
      }
      if (map.getLayer(extrusionLayerId)) {
        map.setLayoutProperty(extrusionLayerId, "visibility", extrusionVisibility);
      }
      if (map.getLayer(lineLayerId)) {
        map.setLayoutProperty(lineLayerId, "visibility", lineVisibility);
      }
    } catch (err) {
      console.warn("[GeomarketingInteractiveMap] Aviso ao atualizar camadas GeoJSON:", err);
    }
  }, [centerLat, centerLon, isochroneGeojson, isMapLoaded, visibleLayers.isochrones, themeRevision, viewMode]);

  // Aplica transição de câmera 2D / 2.5D / 3D sem alterar coordenadas do domínio
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapLoaded) return;
    applyMapCameraMode(map, viewMode);
  }, [viewMode, isMapLoaded]);

  // Atualiza marcador de prévia ao clicar em qualquer esquina
  useEffect(() => {
    const map = mapInstanceRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl || !isMapLoaded) return;

    if (pendingMarkerRef.current) {
      pendingMarkerRef.current.remove();
      pendingMarkerRef.current = null;
    }

    if (pendingPin && Number.isFinite(pendingPin.lat) && Number.isFinite(pendingPin.lon)) {
      const el = document.createElement("div");
      el.className =
        "h-11 px-3 rounded-full bg-foreground text-background border-2 border-background flex items-center gap-2 font-semibold text-xs pointer-events-none";
      const dot = document.createElement("span");
      dot.className = "size-2 rounded-full bg-primary animate-ping motion-reduce:animate-none";
      const label = document.createElement("span");
      label.textContent = "Nova esquina";
      el.appendChild(dot);
      el.appendChild(label);
      pendingMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([pendingPin.lon, pendingPin.lat])
        .addTo(map);
    }
  }, [pendingPin, isMapLoaded]);

  // Atualiza marcadores (Ponto Alvo, Concorrentes e Âncoras de Tráfego)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl || !isMapLoaded) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    // 1. Marcador do Ponto Alvo
    const targetEl = document.createElement("button");
    targetEl.type = "button";
    targetEl.className =
      "h-11 px-3 rounded-full bg-primary text-primary-foreground border-2 border-background flex items-center gap-2 font-semibold text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
    targetEl.title = `${businessName} · ${targetAddress}`;
    const scoreText = typeof score === "number" ? ` · ${score}` : "";
    const pulseDot = document.createElement("span");
    pulseDot.className = isSimulating
      ? "size-2 rounded-full bg-primary-foreground animate-ping motion-reduce:animate-none"
      : "size-2 rounded-full bg-primary-foreground";
    const targetLabel = document.createElement("span");
    targetLabel.textContent = `Ponto Alvo${scoreText}`;
    targetEl.appendChild(pulseDot);
    targetEl.appendChild(targetLabel);
    targetEl.onclick = (e) => {
      e.stopPropagation();
      handleSelectPoi(null);
    };

    const targetMarker = new maplibregl.Marker({ element: targetEl })
      .setLngLat([centerLon, centerLat])
      .addTo(map);
    markersRef.current.push(targetMarker);

    // 2. Marcadores de Concorrentes
    if (visibleLayers.competitors) {
      competitors.forEach((comp, idx) => {
        if (!Number.isFinite(comp.latitude) || !Number.isFinite(comp.longitude)) return;
        const el = document.createElement("button");
        el.type = "button";
        const isActive = selectedPoi?.id === comp.id;
        el.className = cn(
          "h-11 min-w-11 px-3 rounded-full border-2 border-background flex items-center justify-center gap-1 font-semibold text-xs cursor-pointer transition-transform duration-200 motion-reduce:transition-none hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive",
          isActive
            ? "bg-foreground text-background scale-105"
            : "bg-destructive text-destructive-foreground",
        );
        el.title = `${comp.name} (Concorrente)`;
        const labelSpan = document.createElement("span");
        labelSpan.textContent = comp.avgPriceCents
          ? formatBrlFromCents(comp.avgPriceCents)
          : `C${idx + 1}`;
        el.appendChild(labelSpan);
        el.onclick = (e) => {
          e.stopPropagation();
          handleSelectPoi(comp);
        };

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([comp.longitude, comp.latitude])
          .addTo(map);
        markersRef.current.push(marker);
      });
    }

    // 3. Marcadores de Âncoras Urbanas
    if (visibleLayers.anchors) {
      anchors.forEach((anc, idx) => {
        if (!Number.isFinite(anc.latitude) || !Number.isFinite(anc.longitude)) return;
        const el = document.createElement("button");
        el.type = "button";
        const isActive = selectedPoi?.id === anc.id;
        el.className = cn(
          "size-11 rounded-full border-2 border-background flex items-center justify-center font-semibold text-xs cursor-pointer transition-transform duration-200 motion-reduce:transition-none hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isActive ? "bg-foreground text-background scale-105" : "bg-card text-foreground",
        );
        el.title = `${anc.name} (Âncora)`;
        const labelSpan = document.createElement("span");
        labelSpan.textContent = `A${idx + 1}`;
        el.appendChild(labelSpan);
        el.onclick = (e) => {
          e.stopPropagation();
          handleSelectPoi(anc);
        };

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([anc.longitude, anc.latitude])
          .addTo(map);
        markersRef.current.push(marker);
      });
    }
  }, [
    centerLat,
    centerLon,
    businessName,
    targetAddress,
    score,
    isSimulating,
    competitors,
    anchors,
    isMapLoaded,
    visibleLayers.competitors,
    visibleLayers.anchors,
    selectedPoi?.id,
  ]);

  // Camada nativa Heatmap de densidade de concorrentes e âncoras (cores via tokens)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isMapLoaded) return;

    const heatSourceId = "cortex-poi-heatmap-source";
    const heatLayerId = "cortex-poi-heatmap-layer";
    const features = allPois
      .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude))
      .map((p) => ({
        type: "Feature" as const,
        properties: { weight: p.kind === "anchor" ? 1.4 : 1.0 },
        geometry: {
          type: "Point" as const,
          coordinates: [p.longitude, p.latitude],
        },
      }));

    try {
      const existing = map.getSource(heatSourceId);
      const collection = { type: "FeatureCollection" as const, features };
      const lowCol = resolveTokenColorForMap("--info");
      const midCol = resolveTokenColorForMap("--primary");
      const highCol = resolveTokenColorForMap("--destructive");

      if (existing) {
        existing.setData(collection);
      } else {
        map.addSource(heatSourceId, { type: "geojson", data: collection });
        map.addLayer({
          id: heatLayerId,
          type: "heatmap",
          source: heatSourceId,
          paint: {
            "heatmap-weight": ["get", "weight"],
            "heatmap-intensity": 1.15,
            "heatmap-radius": 32,
            "heatmap-opacity": 0.72,
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0,
              "transparent",
              0.25,
              lowCol,
              0.6,
              midCol,
              1,
              highCol,
            ],
          },
        });
      }

      if (map.getLayer(heatLayerId)) {
        map.setLayoutProperty(
          heatLayerId,
          "visibility",
          visibleLayers.heatmap ? "visible" : "none",
        );
      }
    } catch {
      // ignora se layer ainda estiver montando
    }
  }, [allPois, isMapLoaded, visibleLayers.heatmap, themeRevision]);

  const selectedDistanceKm = selectedPoi
    ? calculateHaversineDistanceKm(
        centerLat,
        centerLon,
        selectedPoi.latitude,
        selectedPoi.longitude,
      )
    : 0;

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden bg-muted/20",
        fullBleed
          ? "h-full min-h-0"
          : "h-96 sm:h-112 rounded-xl border border-border",
      )}
    >
      <div
        ref={mapContainerRef}
        className="w-full h-full waesy-map-canvas-filter"
      />

      {mapError ? (
        <div className="absolute inset-0 bg-background/90 flex flex-col items-center justify-center gap-3 p-4 text-center z-20">
          <AlertCircle className="size-6 text-destructive" />
          <span className="text-xs font-medium text-foreground max-w-xs">
            {mapError}
          </span>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setMapError(null);
              setIsMapLoaded(false);
              setMapRetryCount((c) => c + 1);
            }}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
          >
            Tentar novamente
          </Button>
        </div>
      ) : (
        !isMapLoaded && (
          <div className="absolute inset-0 bg-background/80 flex flex-col items-center justify-center gap-3 z-20">
            <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-primary" />
            <span className="text-xs font-medium text-muted-foreground">
              Carregando mapa...
            </span>
          </div>
        )
      )}

      {/* Barra Flutuante de Camadas e Zoom no Topo Direito (afastada da barra esquerda no mobile e do Dock inferior) */}
      <div className="absolute top-16 right-3 sm:top-4 sm:right-4 z-20 flex flex-col items-end gap-2 max-w-full">
        <div
          data-surface="popover"
          className="flex flex-wrap items-center justify-end gap-1 p-1 rounded-xl bg-card border border-border shadow-overlay"
        >
          <Button
            type="button"
            variant={visibleLayers.isochrones ? "secondary" : "ghost"}
            onClick={() =>
              setVisibleLayers((prev) => ({ ...prev, isochrones: !prev.isochrones }))
            }
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Compass className="size-4 text-primary" />
            <span className="hidden sm:inline">Isócronas</span>
          </Button>

          <Button
            type="button"
            variant={visibleLayers.competitors ? "secondary" : "ghost"}
            onClick={() =>
              setVisibleLayers((prev) => ({ ...prev, competitors: !prev.competitors }))
            }
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Store className="size-4 text-destructive" />
            <span className="hidden sm:inline">Concorrentes ({competitors.length})</span>
            <span className="sm:hidden">{competitors.length}</span>
          </Button>

          <Button
            type="button"
            variant={visibleLayers.anchors ? "secondary" : "ghost"}
            onClick={() =>
              setVisibleLayers((prev) => ({ ...prev, anchors: !prev.anchors }))
            }
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Building2 className="size-4 text-primary" />
            <span className="hidden sm:inline">Âncoras ({anchors.length})</span>
            <span className="sm:hidden">{anchors.length}</span>
          </Button>

          <Button
            type="button"
            variant={visibleLayers.heatmap ? "secondary" : "ghost"}
            onClick={() =>
              setVisibleLayers((prev) => ({ ...prev, heatmap: !prev.heatmap }))
            }
            aria-label="Mapa de Calor"
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Flame className="size-4 text-primary" />
            <span className="hidden sm:inline">Calor</span>
          </Button>

          <div className="h-6 w-px bg-border mx-1 hidden sm:block" />

          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              if (mapInstanceRef.current) {
                mapInstanceRef.current.flyTo({
                  center: [centerLon, centerLat],
                  zoom: 14.5,
                  duration: 500,
                });
              }
            }}
            aria-label="Centralizar mapa"
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Crosshair className="size-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              if (typeof navigator !== "undefined" && navigator.geolocation && onSelectRef.current) {
                navigator.geolocation.getCurrentPosition(
                  (pos) => {
                    onSelectRef.current?.(
                      Number(pos.coords.latitude.toFixed(6)),
                      Number(pos.coords.longitude.toFixed(6)),
                    );
                  },
                  () => undefined,
                  { enableHighAccuracy: true, timeout: 6000 },
                );
              }
            }}
            aria-label="Usar localização GPS"
            className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Navigation className="size-4" />
          </Button>
        </div>

        {/* Controles de Zoom e Perspectiva 2D/2.5D/3D compactos */}
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Modo de perspectiva do mapa"
            data-surface="popover"
            className="flex items-center gap-1 p-1 rounded-xl bg-card border border-border shadow-overlay"
          >
            {(["2d", "2.5d", "3d"] as SpatialViewMode[]).map((mode) => (
              <Button
                key={mode}
                type="button"
                variant={viewMode === mode ? "default" : "ghost"}
                onClick={() => setViewMode(mode)}
                aria-pressed={viewMode === mode}
                aria-label={`Visão ${MAP_CAMERA_PRESETS[mode].label}`}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-mono font-bold focus-visible:ring-2 focus-visible:ring-ring"
              >
                {MAP_CAMERA_PRESETS[mode].label}
              </Button>
            ))}
          </div>

          <div
            data-surface="popover"
            className="hidden sm:flex items-center gap-1 p-1 rounded-xl bg-card border border-border shadow-overlay"
          >
            <Button
              type="button"
              variant="ghost"
              onClick={() => mapInstanceRef.current?.zoomIn({ duration: 250 })}
              aria-label="Aproximar mapa"
              className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => mapInstanceRef.current?.zoomOut({ duration: 250 })}
              aria-label="Afastar mapa"
              className="size-11 min-h-11 min-w-11 p-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Minus className="size-4" />
            </Button>
          </div>
        </div>

        {/* Legenda discreta de isócronas */}
        {visibleLayers.isochrones && (
          <div
            data-surface="popover"
            className="hidden sm:inline-flex items-center gap-3 px-3 py-2 rounded-xl bg-card border border-border shadow-overlay text-xs text-muted-foreground font-mono"
          >
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-success" />
              <span>500m</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-primary" />
              <span>1km</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-info" />
              <span>2km</span>
            </span>
          </div>
        )}

        {/* Card de Inspeção de POI Selecionado */}
        {selectedPoi && (
          <div
            data-surface="popover"
            className="w-80 max-w-sm p-4 rounded-xl bg-card border border-border shadow-overlay space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={selectedPoi.kind === "competitor" ? "destructive" : "secondary"}
                    className="text-xs"
                  >
                    {selectedPoi.kind === "competitor" ? "Concorrente" : "Âncora"}
                  </Badge>
                  <span className="text-xs font-mono text-muted-foreground tabular-nums">
                    {selectedDistanceKm.toFixed(2)} km
                  </span>
                </div>
                <h4 className="text-sm font-semibold text-foreground break-words leading-tight">
                  {selectedPoi.name}
                </h4>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => handleSelectPoi(null)}
                aria-label="Fechar inspeção"
                className="size-11 min-h-11 min-w-11 p-0 rounded-lg shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>{selectedPoi.category}</span>
              {selectedPoi.avgPriceCents ? (
                <span className="font-mono text-foreground tabular-nums">
                  Ticket ~ {formatBrlFromCents(selectedPoi.avgPriceCents)}
                </span>
              ) : null}
              {typeof selectedPoi.rating === "number" && (selectedPoi.reviewsCount ?? 0) > 0 ? (
                <span className="font-mono text-foreground tabular-nums">
                  Nota {selectedPoi.rating.toFixed(1)} ({selectedPoi.reviewsCount})
                </span>
              ) : null}
            </div>

            {selectedPoi.address && (
              <p className="text-xs text-muted-foreground break-words">{selectedPoi.address}</p>
            )}

            {(selectedPoi.openingHours || selectedPoi.phone || selectedPoi.website) && (
              <div className="space-y-1 text-xs text-muted-foreground">
                {selectedPoi.openingHours && (
                  <div className="flex items-center gap-2">
                    <Clock className="size-3 shrink-0" />
                    <span className="break-words">{selectedPoi.openingHours}</span>
                  </div>
                )}
                {selectedPoi.phone && (
                  <div className="flex items-center gap-2 font-mono">
                    <Phone className="size-3 shrink-0" />
                    <span>{selectedPoi.phone}</span>
                  </div>
                )}
                {selectedPoi.website && (
                  <a
                    href={
                      selectedPoi.website.startsWith("http")
                        ? selectedPoi.website
                        : `https://${selectedPoi.website}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                  >
                    <ExternalLink className="size-3 shrink-0" />
                    <span className="truncate max-w-60">{selectedPoi.website}</span>
                  </a>
                )}
              </div>
            )}

            {selectedPoi.kind === "competitor" && onInspectCompetitor && (
              <div className="pt-1 border-t border-border/60 space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={inspectingPoiId === selectedPoi.id}
                  onClick={() => onInspectCompetitor(selectedPoi)}
                  className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {inspectingPoiId === selectedPoi.id ? "Auditando..." : "Auditar canais"}
                </Button>

                {poiAudit && poiAudit.competitorId === selectedPoi.id && (
                  <div className="p-3 rounded-lg bg-muted/40 space-y-1 text-xs">
                    {poiAudit.communicationTone && (
                      <div className="font-semibold text-foreground">
                        {poiAudit.communicationTone}
                        {poiAudit.estimatedRating !== null
                          ? ` · Nota ${poiAudit.estimatedRating.toFixed(1)}`
                          : ""}
                      </div>
                    )}
                    {poiAudit.publicPriceRange && (
                      <div className="font-mono text-muted-foreground">
                        Faixa: {poiAudit.publicPriceRange}
                      </div>
                    )}
                    {poiAudit.channelsDetected.length > 0 && (
                      <div className="text-muted-foreground">
                        Canais: {poiAudit.channelsDetected.join(", ")}
                      </div>
                    )}
                    {poiAudit.strategicWeaknessToExploit && (
                      <p className="text-foreground leading-relaxed">
                        {poiAudit.strategicWeaknessToExploit}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
