// motion-reduce:transition-none
import { useEffect, useRef, useState } from "react";
import { Loader2, MapPinOff } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getPublicMapConfig } from "@/services/integrations.functions";

import {
  applyMapCameraMode,
  getCanonicalMapStyle,
  setupMapResizeObserver,
} from "@/lib/map-styles";
import {
  MAP_CAMERA_PRESETS,
  type SpatialViewMode,
} from "@/lib/spatial/spatial-core";

export interface MapPoint {
  lat: number;
  lng: number;
  label?: string;
}

export type MapLocationPoint = MapPoint;

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  title: string;
  kind?: string;
  category?: string;
  avatar_url?: string | null;
  image_url?: string | null;
  orderIndex?: number;
}

export interface MapRouteLayer {
  id: string;
  coordinates: Array<[number, number]>; // [lng, lat]
  dashed?: boolean;
  color?: string;
}

export interface MapLibreCanvasProps {
  origin?: MapLocationPoint | null;
  destination?: MapLocationPoint | null;
  markers?: MapMarkerItem[];
  routes?: MapRouteLayer[];
  fitBoundsToMarkers?: boolean;
  selectedMarkerId?: string | null;
  onMarkerClick?: (marker: MapMarkerItem) => void;
  center?: { lat: number; lng: number } | [number, number];
  initialCenter?: { lat: number; lng: number } | [number, number];
  zoom?: number;
  initialZoom?: number;
  pinMode?: "origin" | "destination" | null;
  onMapClick?: (lat: number, lng: number) => void;
  provider?: "carto_voyager" | "carto_dark" | "osm_standard" | "google_maps" | "mapbox" | string | null;
  viewMode?: SpatialViewMode;
  showViewModeToggle?: boolean;
  extrusionFeatures?: {
    type: "FeatureCollection";
    features: Array<{ type: "Feature"; properties?: Record<string, any>; geometry: any }>;
  } | null;
  onViewModeChange?: (mode: SpatialViewMode) => void;
  className?: string;
}

const DEFAULT_CENTER = { lat: -27.1004, lng: -52.6152 }; // Chapecó - SC

export function MapLibreCanvas({
  origin = null,
  destination = null,
  markers = [],
  routes = [],
  fitBoundsToMarkers = false,
  selectedMarkerId = null,
  onMarkerClick,
  center = DEFAULT_CENTER,
  initialCenter,
  zoom = 13.5,
  initialZoom,
  pinMode = null,
  onMapClick,
  provider = null,
  viewMode: controlledViewMode,
  showViewModeToggle = false,
  extrusionFeatures = null,
  onViewModeChange,
  className = "",
}: MapLibreCanvasProps) {
 const mapContainer = useRef<HTMLDivElement>(null);
 const mapRef = useRef<any>(null);
 const maplibreModuleRef = useRef<any>(null);
 const originMarkerRef = useRef<any>(null);
 const destMarkerRef = useRef<any>(null);
 const itemMarkersRef = useRef<Map<string, any>>(new Map());
 const onMarkerClickRef = useRef(onMarkerClick);
 onMarkerClickRef.current = onMarkerClick;
 const onMapClickRef = useRef(onMapClick);
 onMapClickRef.current = onMapClick;
 const [isLoaded, setIsLoaded] = useState(false);
 const [internalViewMode, setInternalViewMode] = useState<SpatialViewMode>("2d");
 const activeViewMode: SpatialViewMode = controlledViewMode ?? internalViewMode;

 const handleSetViewMode = (mode: SpatialViewMode) => {
   if (controlledViewMode === undefined) setInternalViewMode(mode);
   onViewModeChange?.(mode);
 };

 // Fetch active map integration config
 const { data: mapConfig, isLoading: isLoadingConfig } = useQuery({
 queryKey: ["public-map-config"],
 queryFn: () => getPublicMapConfig(),
 staleTime: 5 * 60 * 1000,
 });

 const effectiveProvider = provider || mapConfig?.provider || "osm_standard";
  const rawCenter = center || initialCenter || DEFAULT_CENTER;
  const effectiveCenter: { lat: number; lng: number } = Array.isArray(rawCenter)
    ? { lng: rawCenter[0], lat: rawCenter[1] }
    : (rawCenter as { lat: number; lng: number });
  const effectiveZoom = zoom ?? initialZoom ?? 13.5;

 // Initialize MapLibre dynamically only in the browser
 useEffect(() => {
 if (typeof window === "undefined" || !mapContainer.current || isLoadingConfig) return;
 if (mapConfig && !mapConfig.isActive) return;

 let isMounted = true;
 let cleanupResize: (() => void) | undefined;

 async function initMap() {
 try {
 const maplibregl = await import("maplibre-gl");
 await import("maplibre-gl/dist/maplibre-gl.css" as any);
 if (!isMounted || !mapContainer.current) return;
 maplibreModuleRef.current = maplibregl;

 // Se já existe um mapa montado (ex: troca de provider), limpa com segurança
 if (mapRef.current) {
 mapRef.current.remove();
 mapRef.current = null;
 }

 // Detect dark mode from html class
 const isDark = document.documentElement.classList.contains("dark");

 let mapStyle: any = getCanonicalMapStyle(isDark, effectiveProvider);

 if (mapConfig?.customTileUrl) {
 mapStyle = mapConfig.customTileUrl;
 } else if (effectiveProvider === "mapbox" && mapConfig?.apiKey) {
 mapStyle = `https://api.mapbox.com/styles/v1/mapbox/${isDark ? "dark-v11" : "light-v11"}?access_token=${mapConfig.apiKey}`;
 }

 const map = new maplibregl.Map({
 container: mapContainer.current,
 style: mapStyle,
 center: [effectiveCenter.lng, effectiveCenter.lat],
 zoom: effectiveZoom,
 attributionControl: false,
 });

 cleanupResize = setupMapResizeObserver(map, mapContainer.current);

 map.addControl(
 new maplibregl.NavigationControl({ showCompass: false }),
 "bottom-right",
 );

 map.on("load", () => {
 if (!isMounted) return;
 setIsLoaded(true);
 mapRef.current = map;
 });

 map.on("click", (e: any) => {
 if (onMapClickRef.current) {
 onMapClickRef.current(e.lngLat.lat, e.lngLat.lng);
 }
 });

 map.on("error", (err: any) => {
 console.warn("[map] Erro no carregamento de tiles:", err);
 });
 } catch (err) {
 console.warn("[map] Falha ao instanciar MapLibre:", err);
 }
 }

 initMap();

 return () => {
 isMounted = false;
 cleanupResize?.();
 itemMarkersRef.current.forEach((marker) => marker.remove());
 itemMarkersRef.current.clear();
 if (originMarkerRef.current) {
 originMarkerRef.current.remove();
 originMarkerRef.current = null;
 }
 if (destMarkerRef.current) {
 destMarkerRef.current.remove();
 destMarkerRef.current = null;
 }
 if (mapRef.current) {
 mapRef.current.remove();
 mapRef.current = null;
 }
 };
 }, [mapConfig, isLoadingConfig, effectiveProvider]);

 // Sync center/zoom prop updates smoothly without fighting user pans
 useEffect(() => {
 const map = mapRef.current;
 if (!map || !isLoaded) return;
 if (!Number.isFinite(effectiveCenter.lat) || !Number.isFinite(effectiveCenter.lng)) return;
 const current = typeof map.getCenter === "function" ? map.getCenter() : null;
 const currentZoom = typeof map.getZoom === "function" ? map.getZoom() : effectiveZoom;
 const latDelta = current ? Math.abs(current.lat - effectiveCenter.lat) : 1;
 const lngDelta = current ? Math.abs(current.lng - effectiveCenter.lng) : 1;
 const zoomDelta = Math.abs(currentZoom - effectiveZoom);
 if (latDelta < 0.0001 && lngDelta < 0.0001 && zoomDelta < 0.05) return;
 map.flyTo({
 center: [effectiveCenter.lng, effectiveCenter.lat],
 zoom: effectiveZoom,
 duration: 600,
 essential: true,
 });
 }, [effectiveCenter.lat, effectiveCenter.lng, effectiveZoom, isLoaded]);

 // Apply 2D / 2.5D / 3D WebGL camera pitch & bearing transitions
 useEffect(() => {
 const map = mapRef.current;
 if (!map || !isLoaded) return;
 applyMapCameraMode(map, activeViewMode);
 }, [activeViewMode, isLoaded]);

 // Update Origin Marker
 useEffect(() => {
 const map = mapRef.current;
 const maplibregl = maplibreModuleRef.current;
 if (!map || !maplibregl || !isLoaded) return;

 if (origin) {
 if (!originMarkerRef.current) {
 const el = document.createElement("div");
 el.className =
 "size-7 rounded-full bg-foreground text-background flex items-center justify-center font-bold text-xs border-2 border-background cursor-pointer";
 el.innerHTML = `<span class="size-2 rounded-full bg-background"></span>`;
 originMarkerRef.current = new maplibregl.Marker({ element: el })
 .setLngLat([origin.lng, origin.lat])
 .addTo(map);
 } else {
 originMarkerRef.current.setLngLat([origin.lng, origin.lat]);
 }
 } else if (originMarkerRef.current) {
 originMarkerRef.current.remove();
 originMarkerRef.current = null;
 }
 }, [origin, isLoaded]);

 // Update Destination Marker
 useEffect(() => {
 const map = mapRef.current;
 const maplibregl = maplibreModuleRef.current;
 if (!map || !maplibregl || !isLoaded) return;

 if (destination) {
 if (!destMarkerRef.current) {
 const el = document.createElement("div");
 el.className =
 "size-7 rounded-full bg-foreground text-background flex items-center justify-center font-bold text-xs border-2 border-background cursor-pointer";
 el.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
 destMarkerRef.current = new maplibregl.Marker({ element: el })
 .setLngLat([destination.lng, destination.lat])
 .addTo(map);
 } else {
 destMarkerRef.current.setLngLat([destination.lng, destination.lat]);
 }
 } else if (destMarkerRef.current) {
 destMarkerRef.current.remove();
 destMarkerRef.current = null;
 }
 }, [destination, isLoaded]);

 // Update Point of Interest Markers (POIs / Moments / Places)
 useEffect(() => {
 const map = mapRef.current;
 const maplibregl = maplibreModuleRef.current;
 if (!map || !maplibregl || !isLoaded) return;

 // Remove obsolete markers
 itemMarkersRef.current.forEach((marker, id) => {
 if (!markers.some((m) => m.id === id)) {
 marker.remove();
 itemMarkersRef.current.delete(id);
 }
 });

 // Add or update markers
 markers.forEach((m) => {
 if (!m.lat || !m.lng) return;
 const isSelected = selectedMarkerId === m.id;

 if (!itemMarkersRef.current.has(m.id)) {
 const el = document.createElement("div");
 el.className = `size-8 rounded-lg bg-card border-2 border-border flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${
 isSelected ? "scale-125 border-foreground ring-2 ring-foreground/20 z-30" : "z-10"
 }`;

 const mediaUrl = m.avatar_url || m.image_url;
 const isSafeMediaUrl =
   typeof mediaUrl === "string" &&
   (mediaUrl.startsWith("https://") ||
     mediaUrl.startsWith("http://") ||
     mediaUrl.startsWith("/"));
 if (typeof m.orderIndex === "number" && m.orderIndex > 0) {
 const numSpan = document.createElement("span");
 numSpan.className = "text-xs font-bold font-mono text-primary-foreground bg-primary size-full rounded-lg flex items-center justify-center";
 numSpan.textContent = String(m.orderIndex);
 el.replaceChildren(numSpan);
 } else if (isSafeMediaUrl) {
 const img = document.createElement("img");
 img.src = mediaUrl;
 img.className = "size-full rounded-lg object-cover";
 img.alt = String(m.title || "");
 el.replaceChildren(img);
 } else {
 el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-foreground"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
 }

 el.onclick = () => {
 if (onMarkerClickRef.current) onMarkerClickRef.current(m);
 };

 const marker = new maplibregl.Marker({ element: el }).setLngLat([m.lng, m.lat]).addTo(map);
 itemMarkersRef.current.set(m.id, marker);
 } else {
 const existing = itemMarkersRef.current.get(m.id);
 if (existing) {
 existing.setLngLat([m.lng, m.lat]);
 const el = existing.getElement();
 el.onclick = () => {
 if (onMarkerClickRef.current) onMarkerClickRef.current(m);
 };
 if (isSelected) {
 el.classList.add("scale-125", "border-foreground", "ring-2", "ring-foreground/20", "z-30");
 el.classList.remove("z-10");
 } else {
 el.classList.remove("scale-125", "border-foreground", "ring-2", "ring-foreground/20", "z-30");
 el.classList.add("z-10");
 }
 }
 }
 });
 }, [markers, selectedMarkerId, isLoaded]);

 // Focus selected marker smoothly
 useEffect(() => {
 const map = mapRef.current;
 if (!map || !isLoaded || !selectedMarkerId) return;

 const target = markers.find((m) => m.id === selectedMarkerId);
 if (target && target.lat && target.lng) {
 map.flyTo({
 center: [target.lng, target.lat],
 zoom: 15,
 duration: 800,
 essential: true,
 });
 }
 }, [selectedMarkerId, isLoaded]);

 // Render GeoJSON Route Polylines (walk / drive / dashed boat_ferry)
 useEffect(() => {
  const map = mapRef.current;
  if (!map || !isLoaded) return;

  const sourceId = "waesy-circuit-routes";
  const solidLayerId = "waesy-circuit-routes-solid";
  const dashedLayerId = "waesy-circuit-routes-dashed";

  const features = routes
    .filter((r) => Array.isArray(r.coordinates) && r.coordinates.length >= 2)
    .map((r) => ({
      type: "Feature" as const,
      properties: {
        id: r.id,
        dashed: Boolean(r.dashed),
      },
      geometry: {
        type: "LineString" as const,
        coordinates: r.coordinates,
      },
    }));

  const geojson = {
    type: "FeatureCollection" as const,
    features,
  };

  const primaryColor =
    typeof window !== "undefined"
      ? getComputedStyle(document.documentElement).getPropertyValue("--primary").trim()
      : "";
  const strokeColor = primaryColor || "currentColor";

  const applyRoutes = () => {
    try {
      if (map.getSource(sourceId)) {
        map.getSource(sourceId).setData(geojson);
      } else {
        map.addSource(sourceId, { type: "geojson", data: geojson });
        map.addLayer({
          id: solidLayerId,
          type: "line",
          source: sourceId,
          filter: ["==", ["get", "dashed"], false],
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": strokeColor, "line-width": 3, "line-opacity": 0.85 },
        });
        map.addLayer({
          id: dashedLayerId,
          type: "line",
          source: sourceId,
          filter: ["==", ["get", "dashed"], true],
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": strokeColor,
            "line-width": 2.5,
            "line-opacity": 0.7,
            "line-dasharray": [2, 3],
          },
        });
      }
    } catch {
      // ignore style reload race
    }
  };

  if (typeof map.isStyleLoaded === "function" && !map.isStyleLoaded()) {
    const onStyleData = () => {
      if (map.isStyleLoaded()) {
        map.off("styledata", onStyleData);
        applyRoutes();
      }
    };
    map.on("styledata", onStyleData);
    return () => {
      map.off("styledata", onStyleData);
    };
  }
  applyRoutes();
 }, [routes, isLoaded]);

 // Optional WebGL fill-extrusion layer for 2.5D / 3D zones & catchment volumes
 useEffect(() => {
  const map = mapRef.current;
  if (!map || !isLoaded) return;

  const sourceId = "waesy-spatial-extrusions";
  const layerId = "waesy-spatial-extrusions-layer";
  const data = extrusionFeatures || { type: "FeatureCollection" as const, features: [] };

  const primaryColor =
    typeof window !== "undefined"
      ? getComputedStyle(document.documentElement).getPropertyValue("--primary").trim()
      : "";
  const fillColor = primaryColor || "currentColor";

  const applyExtrusions = () => {
    try {
      if (map.getSource(sourceId)) {
        map.getSource(sourceId).setData(data);
      } else if (data.features.length > 0) {
        map.addSource(sourceId, { type: "geojson", data });
        map.addLayer({
          id: layerId,
          type: "fill-extrusion",
          source: sourceId,
          paint: {
            "fill-extrusion-color": fillColor,
            "fill-extrusion-height": ["coalesce", ["get", "extrusionHeightM"], 60],
            "fill-extrusion-base": ["coalesce", ["get", "baseHeightM"], 0],
            "fill-extrusion-opacity": 0.35,
          },
        });
      }
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          activeViewMode !== "2d" && data.features.length > 0 ? "visible" : "none",
        );
      }
    } catch {
      // ignore style reload race
    }
  };

  if (typeof map.isStyleLoaded === "function" && !map.isStyleLoaded()) {
    const onStyleData = () => {
      if (map.isStyleLoaded()) {
        map.off("styledata", onStyleData);
        applyExtrusions();
      }
    };
    map.on("styledata", onStyleData);
    return () => {
      map.off("styledata", onStyleData);
    };
  }
  applyExtrusions();
 }, [extrusionFeatures, activeViewMode, isLoaded]);

 // Fit bounds to markers when requested (multi-stop circuits)
 useEffect(() => {
  const map = mapRef.current;
  const maplibregl = maplibreModuleRef.current;
  if (!map || !maplibregl || !isLoaded || !fitBoundsToMarkers) return;
  const valid = markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
  if (valid.length === 0) return;
  if (valid.length === 1) {
    map.flyTo({ center: [valid[0].lng, valid[0].lat], zoom: 14, duration: 600 });
    return;
  }
  const bounds = new maplibregl.LngLatBounds();
  valid.forEach((m) => bounds.extend([m.lng, m.lat]));
  map.fitBounds(bounds, {
    padding: { top: 48, bottom: 48, left: 48, right: 48 },
    maxZoom: 15,
    duration: 700,
  });
 }, [markers, fitBoundsToMarkers, isLoaded]);

 // Fit bounds when both origin and destination are present
 useEffect(() => {
 const map = mapRef.current;
 const maplibregl = maplibreModuleRef.current;
 if (!map || !maplibregl || !isLoaded || !origin || !destination) return;

 const bounds = new maplibregl.LngLatBounds();
 bounds.extend([origin.lng, origin.lat]);
 bounds.extend([destination.lng, destination.lat]);

 map.fitBounds(bounds, {
 padding: { top: 100, bottom: 100, left: 450, right: 100 },
 maxZoom: 15,
 duration: 1000,
 });
 }, [origin, destination, isLoaded]);

 if (mapConfig && !mapConfig.isActive) {
 return (
 <div className={`relative w-full h-full flex flex-col items-center justify-center bg-muted/20 text-muted-foreground p-8 text-center border-0 ${className}`}>
 <MapPinOff className="size-10 mb-2 opacity-40" />
 <h3 className="text-sm font-semibold text-foreground">Serviço de Mapas Não Configurado</h3>
 <p className="text-xs max-w-sm mt-1">
 {mapConfig.message || "A integração de mapas (OpenStreetMap, Mapbox ou Google Maps) está inativa nas configurações do sistema."}
 </p>
 </div>
 );
 }

 return (
 <div className={`relative w-full h-full ${className}`}>
 <div
 ref={mapContainer}
 className={`w-full h-full ${pinMode ? "cursor-crosshair" : ""}`}
 />
 {showViewModeToggle && isLoaded && (
   <div
     role="group"
     aria-label="Perspectiva do mapa"
     className="absolute bottom-24 right-3 z-20 flex items-center gap-1 p-1 rounded-xl bg-card border border-border shadow-overlay"
   >
     {(["2d", "2.5d", "3d"] as SpatialViewMode[]).map((mode) => (
       <button
         key={mode}
         type="button"
         aria-pressed={activeViewMode === mode}
         onClick={() => handleSetViewMode(mode)}
         className={`h-11 min-h-11 px-3 rounded-lg text-xs font-mono font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
           activeViewMode === mode
             ? "bg-primary text-primary-foreground"
             : "bg-transparent text-foreground hover:bg-muted"
         }`}
       >
         {MAP_CAMERA_PRESETS[mode].label}
       </button>
     ))}
   </div>
 )}
 {(!isLoaded || isLoadingConfig) && (
 <div className="absolute inset-0 flex items-center justify-center bg-muted/80">
 <Loader2 className="size-6 animate-spin motion-reduce:animate-none text-muted-foreground" />
 </div>
 )}
 </div>
 );
}
