import { useState, useRef, useEffect } from "react";
import { Loader2, Camera, X, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { uploadProposalMedia } from "@/services/proposal-storage";
import { getCanonicalMapStyle, setupMapResizeObserver } from "@/lib/map-styles";
import { TOKEN_HEX } from "@/lib/design-tokens";
import { useQuery } from "@tanstack/react-query";
import { getPublicMapConfig } from "@/services/integrations.functions";

export type Waypoint = {
  id: string;
  lat: number;
  lng: number;
  label: string;
};

type Props = {
  agencyId: string;
  proposalId: string;
  waypoints?: Waypoint[];
  onMapCaptured: (url: string) => void;
  onWaypointsChange?: (waypoints: Waypoint[]) => void;
};

export function StudioMapWidget({
  agencyId,
  proposalId,
  waypoints = [],
  onMapCaptured,
  onWaypointsChange,
}: Props) {
  const [mounted, setMounted] = useState(false);
  const [localWaypoints, setLocalWaypoints] = useState<Waypoint[]>(waypoints);
  const [searchQuery, setSearchQuery] = useState("");
  const [capturing, setCapturing] = useState(false);
  const [searching, setSearching] = useState(false);

  const { data: mapConfig, isLoading: isMapConfigLoading } = useQuery({
    queryKey: ["public-map-config"],
    queryFn: () => getPublicMapConfig(),
    staleTime: 5 * 60 * 1000,
  });
  void isMapConfigLoading;

  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (waypoints && waypoints.length > 0) {
      setLocalWaypoints(waypoints);
    }
  }, [waypoints]);

  useEffect(() => {
    if (!mounted || !mapContainer.current || mapRef.current) return;
    let isMounted = true;
    let cleanupResize: (() => void) | undefined;

    const effectiveProvider = mapConfig?.provider || "osm_standard";

    import("maplibre-gl").then((maplibreglModule) => {
      if (!isMounted || !mapContainer.current || mapRef.current) return;
      import("maplibre-gl/dist/maplibre-gl.css" as any).catch(() => {});
      const maplibregl = (maplibreglModule as any).default || maplibreglModule;

      const initialCenter: [number, number] = localWaypoints.length > 0
        ? [localWaypoints[0].lng, localWaypoints[0].lat]
        : [-52.6152, -27.1004];

      const map = new maplibregl.Map({
        container: mapContainer.current,
        style: getCanonicalMapStyle(undefined, effectiveProvider),
        center: initialCenter,
        zoom: localWaypoints.length > 0 ? 5 : 2,
        canvasContextAttributes: {
          preserveDrawingBuffer: true,
          antialias: true,
        },
        attributionControl: false,
      });

      cleanupResize = setupMapResizeObserver(map, mapContainer.current);
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

      map.on("load", () => {
        if (!isMounted) return;
        mapRef.current = map;
        renderWaypoints(map, maplibregl, localWaypoints);
      });
    });

    return () => {
      isMounted = false;
      cleanupResize?.();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [mounted, mapConfig?.provider]);

  const renderWaypoints = (map: any, maplibregl: any, wps: Waypoint[]) => {
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    if (!map || wps.length === 0) return;

    const bounds = new maplibregl.LngLatBounds();

    wps.forEach((wp, idx) => {
      bounds.extend([wp.lng, wp.lat]);

      const el = document.createElement("div");
      el.className = "flex items-center justify-center size-7 rounded-full bg-primary text-primary-foreground font-bold text-xs  border-2 border-white cursor-pointer";
      el.innerText = `${idx + 1}`;

      const popup = new maplibregl.Popup({ offset: 25 }).setText(wp.label);

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([wp.lng, wp.lat])
        .setPopup(popup)
        .addTo(map);

      markersRef.current.push(marker);
    });

    if (wps.length > 1) {
      const routeGeoJson = {
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "LineString" as const,
          coordinates: wps.map((wp) => [wp.lng, wp.lat]),
        },
      };
      const applyRouteLayer = () => {
        try {
          const existingSource = map.getSource("studio-route-line");
          if (existingSource) {
            existingSource.setData(routeGeoJson);
          } else {
            map.addSource("studio-route-line", { type: "geojson", data: routeGeoJson });
            map.addLayer({
              id: "studio-route-line-layer",
              type: "line",
              source: "studio-route-line",
              layout: { "line-join": "round", "line-cap": "round" },
              paint: {
                "line-color": TOKEN_HEX.blue600,
                "line-width": 3,
                "line-dasharray": [2, 1.5],
                "line-opacity": 0.9,
              },
            });
          }
        } catch {
          // camada opcional se o estilo ainda estiver hidratando
        }
      };

      if (map.isStyleLoaded?.()) {
        applyRouteLayer();
      } else if (typeof map.once === "function") {
        map.once("styledata", () => {
          if (map.isStyleLoaded?.()) applyRouteLayer();
        });
      }
      map.fitBounds(bounds, { padding: 48, maxZoom: 14 });
    } else if (wps.length === 1) {
      map.flyTo({ center: [wps[0].lng, wps[0].lat], zoom: 12 });
    }
  };

  useEffect(() => {
    if (mapRef.current) {
      import("maplibre-gl").then((maplibreglModule) => {
        const maplibregl = (maplibreglModule as any).default || maplibreglModule;
        renderWaypoints(mapRef.current, maplibregl, localWaypoints);
      });
    }
  }, [localWaypoints]);

  async function handleSearch() {
    if (!searchQuery) return;
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}`
      );
      const data = await res.json();

      if (data && data.length > 0) {
        const result = data[0];
        const newWp: Waypoint = {
          id: Date.now().toString(),
          lat: parseFloat(result.lat),
          lng: parseFloat(result.lon),
          label: result.display_name.split(",")[0],
        };
        const updated = [...localWaypoints, newWp];
        setLocalWaypoints(updated);
        setSearchQuery("");
        onWaypointsChange?.(updated);
      } else {
        toast.error("Local não encontrado.");
      }
    } catch {
      toast.error("Erro na busca de endereço.");
    } finally {
      setSearching(false);
    }
  }

  function removeWaypoint(id: string) {
    const updated = localWaypoints.filter((w) => w.id !== id);
    setLocalWaypoints(updated);
    onWaypointsChange?.(updated);
  }

  async function captureMap() {
    const map = mapRef.current;
    if (!map) {
      toast.error("Aguarde o mapa terminar de carregar antes de capturar.");
      return;
    }
    setCapturing(true);
    try {
      // 1. Garante que o MapLibre conclua um frame recém-renderizado com tiles visíveis
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const timer = setTimeout(finish, 450);
        try {
          map.once("render", () => {
            clearTimeout(timer);
            finish();
          });
          map.triggerRepaint();
        } catch {
          clearTimeout(timer);
          finish();
        }
      });

      const webglCanvas: HTMLCanvasElement = map.getCanvas();
      const width = webglCanvas.width || 960;
      const height = webglCanvas.height || 540;
      const cssRect = webglCanvas.getBoundingClientRect();
      const scaleX = cssRect.width > 0 ? width / cssRect.width : 1;
      const scaleY = cssRect.height > 0 ? height / cssRect.height : 1;
      const dpr = Math.max(1, Math.min(3, (scaleX + scaleY) / 2));

      // 2. Composição em canvas 2D HD: mapa WebGL + arcos de rota + pinos numerados + rótulos
      const outCanvas = document.createElement("canvas");
      outCanvas.width = width;
      outCanvas.height = height;
      const ctx = outCanvas.getContext("2d");
      if (!ctx) {
        throw new Error("Contexto gráfico 2D indisponível para captura.");
      }

      // Fundo base cartográfico (impede PNG transparente caso WebGL tenha bordas)
      ctx.fillStyle = TOKEN_HEX.blue50;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(webglCanvas, 0, 0, width, height);

      // Verifica se o canvas WebGL realmente desenhou pixels não-uniformes (evita upload de quadro vazio)
      let hasMapDetail = false;
      try {
        const probe = ctx.getImageData(
          Math.floor(width * 0.15),
          Math.floor(height * 0.15),
          Math.max(1, Math.floor(width * 0.7)),
          Math.max(1, Math.floor(height * 0.7)),
        ).data;
        const firstR = probe[0];
        const firstG = probe[1];
        const firstB = probe[2];
        const step = Math.max(4, Math.floor(probe.length / 400) * 4);
        for (let i = 0; i < probe.length; i += step) {
          if (
            probe[i + 3] > 0 &&
            (Math.abs(probe[i] - firstR) > 6 ||
              Math.abs(probe[i + 1] - firstG) > 6 ||
              Math.abs(probe[i + 2] - firstB) > 6)
          ) {
            hasMapDetail = true;
            break;
          }
        }
      } catch {
        // Se getImageData lançar SecurityError por tile sem CORS, evita canvas tainted silencioso
        hasMapDetail = false;
      }

      if (!hasMapDetail) {
        throw new Error(
          "O mapa ainda está carregando os blocos cartográficos. Aguarde 1 segundo e tente capturar novamente.",
        );
      }

      // 3. Desenha arcos geodésicos e pinos numerados dos waypoints sobre a imagem HD
      const projected = localWaypoints.map((wp) => {
        const pt = map.project([wp.lng, wp.lat]);
        return {
          x: pt.x * scaleX,
          y: pt.y * scaleY,
          label: wp.label,
        };
      });

      if (projected.length > 1) {
        ctx.save();
        ctx.strokeStyle = TOKEN_HEX.blue600;
        ctx.lineWidth = 3 * dpr;
        ctx.lineCap = "round";
        ctx.setLineDash([8 * dpr, 5 * dpr]);
        ctx.beginPath();
        for (let i = 0; i < projected.length - 1; i++) {
          const p1 = projected[i];
          const p2 = projected[i + 1];
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2 - Math.min(40 * dpr, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.16);
          ctx.moveTo(p1.x, p1.y);
          ctx.quadraticCurveTo(midX, midY, p2.x, p2.y);
        }
        ctx.stroke();
        ctx.restore();
      }

      projected.forEach((pt, idx) => {
        const radius = 13 * dpr;
        ctx.save();
        // Sombra suave sob o pino
        ctx.beginPath();
        ctx.arc(pt.x, pt.y + 1.5 * dpr, radius + 1.5 * dpr, 0, Math.PI * 2);
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = TOKEN_HEX.neutral900;
        ctx.fill();
        ctx.globalAlpha = 1;

        // Círculo azul com borda branca
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = TOKEN_HEX.blue600;
        ctx.fill();
        ctx.lineWidth = 2.5 * dpr;
        ctx.strokeStyle = TOKEN_HEX.white;
        ctx.stroke();

        // Número do pino
        ctx.fillStyle = TOKEN_HEX.white;
        ctx.font = `700 ${Math.round(12 * dpr)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(idx + 1), pt.x, pt.y + 0.5 * dpr);

        // Etiqueta compacta do aeroporto/cidade
        const shortLabel = pt.label.length > 26 ? `${pt.label.slice(0, 24)}…` : pt.label;
        if (shortLabel) {
          ctx.font = `600 ${Math.round(10 * dpr)}px system-ui, -apple-system, sans-serif`;
          const textW = ctx.measureText(shortLabel).width;
          const pillW = textW + 14 * dpr;
          const pillH = 20 * dpr;
          const pillX = Math.max(6 * dpr, Math.min(width - pillW - 6 * dpr, pt.x - pillW / 2));
          const pillY = pt.y + radius + 5 * dpr + pillH > height
            ? pt.y - radius - pillH - 5 * dpr
            : pt.y + radius + 5 * dpr;

          ctx.globalAlpha = 0.94;
          ctx.fillStyle = TOKEN_HEX.white;
          ctx.strokeStyle = TOKEN_HEX.neutral300;
          ctx.lineWidth = 1 * dpr;
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 6 * dpr);
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.stroke();

          ctx.fillStyle = TOKEN_HEX.neutral900;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(shortLabel, pillX + pillW / 2, pillY + pillH / 2 + 0.5 * dpr);
        }
        ctx.restore();
      });

      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob((b) => resolve(b), "image/png", 0.95),
      );
      if (!blob || blob.size < 1024) {
        throw new Error("A imagem capturada do mapa ficou vazia. Tente novamente.");
      }

      const file = new File([blob], `map_${Date.now()}.png`, { type: "image/png" });
      const url = await uploadProposalMedia(agencyId, proposalId, file, "map");
      if (!url || url.startsWith("blob:")) {
        throw new Error("Não foi possível salvar a imagem do mapa no servidor.");
      }
      onMapCaptured(url);
    } catch (e: any) {
      toast.error("Falha ao capturar o mapa: " + (e?.message || "Erro inesperado"));
    } finally {
      setCapturing(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <Input
          placeholder="Buscar cidade, hotel ou ponto turístico..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          className="rounded-lg h-10 text-xs"
        />
        <Button onClick={handleSearch} disabled={searching} variant="secondary" className="rounded-lg h-10 text-xs gap-2 shrink-0 min-h-11 sm:min-h-0">
          {searching ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Plus className="size-3.5" />}
          <span>Adicionar</span>
        </Button>
      </div>

      {localWaypoints.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {localWaypoints.map((wp, i) => (
            <div
              key={wp.id}
              className="flex items-center gap-2 bg-muted/70 text-foreground text-xs px-3 py-1 rounded-lg border border-border/60"
            >
              <span className="font-bold text-primary">{i + 1}.</span>
              <span className="truncate max-w-35">{wp.label}</span>
              <button
                type="button"
                onClick={() => removeWaypoint(wp.id)}
                className="text-muted-foreground hover:text-destructive ml-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`Remover ${wp.label}`}
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="relative h-95 w-full rounded-lg border border-border overflow-hidden bg-muted">
        <div ref={mapContainer} className="h-full w-full" />

        {capturing && (
          <div className="absolute inset-0 bg-background/90 flex items-center justify-center z-20">
            <div className="bg-card p-4 rounded-lg border border-border flex items-center gap-3 ">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-primary" />
              <span className="text-xs font-semibold">Capturando mapa em alta resolução...</span>
            </div>
          </div>
        )}
      </div>

      <Button
        type="button"
        onClick={captureMap}
        disabled={capturing || localWaypoints.length === 0}
        className="w-full h-10 rounded-lg text-xs font-semibold gap-2 min-h-11 sm:min-h-0"
      >
        <Camera className="size-4" />
        {capturing ? "Processando..." : "Capturar Imagem HD do Mapa"}
      </Button>
    </div>
  );
}
