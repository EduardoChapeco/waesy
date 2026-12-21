import { lazy, Suspense, useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Compass,
  ExternalLink,
  EyeOff,
  Lightbulb,
  MapPin,
  Navigation,
  Plus,
  Ship,
  Star,
  Utensils,
  Building2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  MapMarkerItem,
  MapRouteLayer,
} from "@/components/mobility/maplibre-canvas";

const LazyMapLibreCanvas = lazy(() =>
  import("@/components/mobility/maplibre-canvas").then((m) => ({
    default: m.MapLibreCanvas,
  })),
);
import { cn } from "@/lib/utils";
import { hasValidCoordinates } from "@/lib/ai/visual-blocks";
import type {
  GenuiBadge,
  HydratedCanonicalPlaceDTO,
  HydratedUIArtifact,
  UIArtifactBlock,
} from "@/lib/ai/genui-travel-schema";

export interface TravelGenuiBlockActions {
  onOpenPlace?: (place: HydratedCanonicalPlaceDTO) => void;
  onAddPlaceToItinerary?: (place: HydratedCanonicalPlaceDTO) => void;
  onHidePlace?: (place: HydratedCanonicalPlaceDTO) => void;
  selectedPlaceId?: string | null;
  onSelectPlaceId?: (placeId: string | null) => void;
  renderPlannerBoard?: (itineraryId: string) => React.ReactNode;
}

const BADGE_TONE_CLASS: Record<GenuiBadge["tone"], string> = {
  neutral: "bg-muted text-foreground border-border",
  culture: "bg-primary/10 text-primary border-primary/20",
  nature: "bg-success/10 text-success border-success/20",
  food: "bg-warning/10 text-warning-foreground border-warning/20",
  secret: "bg-secondary text-secondary-foreground border-border",
  warning: "bg-destructive/10 text-destructive border-destructive/20",
  new: "bg-primary text-primary-foreground border-primary",
};

function GenuiBadgePill({ badge }: { badge: GenuiBadge }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-3 py-1 rounded-full border text-xs font-medium whitespace-nowrap",
        BADGE_TONE_CLASS[badge.tone] || BADGE_TONE_CLASS.neutral,
      )}
    >
      {badge.label}
    </span>
  );
}

export function TravelGenuiBlockSkeleton({ component }: { component: string }) {
  if (component === "hero_mosaic" || component === "hero_entity_banner") {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Skeleton className="md:col-span-2 aspect-video rounded-2xl" />
        <div className="grid grid-cols-2 md:grid-cols-1 gap-3">
          <Skeleton className="aspect-video rounded-2xl" />
          <Skeleton className="aspect-video rounded-2xl" />
        </div>
      </div>
    );
  }
  if (component === "interactive_circuit_map") {
    return <Skeleton className="w-full h-80 rounded-2xl" />;
  }
  if (component === "place_card_grid_2col") {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Skeleton className="h-72 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }
  return <Skeleton className="w-full h-36 rounded-2xl" />;
}

function PlaceQuickMetaChips({ place }: { place: HydratedCanonicalPlaceDTO }) {
  const chips: string[] = [];
  if (place.factual_data.avg_duration_minutes) {
    const mins = place.factual_data.avg_duration_minutes;
    chips.push(mins >= 60 ? `Reserve ~${Math.round(mins / 30) * 0.5}h` : `${mins} min`);
  }
  if (place.factual_data.free_entry === true) chips.push("Entrada gratuita");
  if (place.factual_data.avg_price_brl) {
    chips.push(`~R$ ${Math.round(place.factual_data.avg_price_brl)}`);
  } else if (place.factual_data.price_tier) {
    chips.push(place.factual_data.price_tier);
  }
  if (place.factual_data.booking_required) chips.push("Requer reserva");
  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {chips.map((c) => (
        <span key={c} className="inline-flex items-center gap-1 bg-muted px-2 py-1 rounded-md">
          <Clock className="size-3 shrink-0" />
          <span>{c}</span>
        </span>
      ))}
    </div>
  );
}

function SourceAttributionPill({ place }: { place: HydratedCanonicalPlaceDTO }) {
  const topSource = place.sources?.[0];
  if (!topSource) return null;
  if (topSource.source_url && /^https?:\/\//i.test(topSource.source_url)) {
    return (
      <a
        href={topSource.source_url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-muted text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ExternalLink className="size-3 shrink-0" />
        <span className="truncate max-w-40">{topSource.source_domain}</span>
      </a>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-muted text-xs text-muted-foreground">
      <span className="truncate max-w-40">{topSource.source_domain}</span>
    </span>
  );
}

export function HeroMosaicBlock({
  block,
  placesById,
}: {
  block: Extract<UIArtifactBlock, { type: "hero_mosaic" }>;
  placesById: Record<string, HydratedCanonicalPlaceDTO>;
}) {
  const photos = block.photoPlaceIds
    .map((id) => placesById[id]?.visual_assets?.cover_image_url)
    .filter((u): u is string => Boolean(u));

  return (
    <section className="space-y-4">
      {photos.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2 aspect-video rounded-2xl overflow-hidden bg-muted">
            <img
              src={photos[0]}
              alt={block.title}
              className="size-full object-cover"
              loading="eager"
            />
          </div>
          {photos.length > 1 && (
            <div className="grid grid-cols-2 md:grid-cols-1 gap-3">
              {photos.slice(1, 3).map((url, idx) => (
                <div key={url} className="aspect-video rounded-2xl overflow-hidden bg-muted">
                  <img
                    src={url}
                    alt={`${block.title} — vista ${idx + 2}`}
                    className="size-full object-cover"
                    loading="eager"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">
          {block.title}
        </h2>
        {block.subtitle && (
          <p className="text-sm text-muted-foreground max-w-3xl leading-relaxed">
            {block.subtitle}
          </p>
        )}
        {block.badges && block.badges.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {block.badges.map((b, i) => (
              <GenuiBadgePill key={`${b.label}-${i}`} badge={b} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function InteractiveCircuitMapBlock({
  block,
  placesById,
  actions,
}: {
  block: Extract<UIArtifactBlock, { type: "interactive_circuit_map" }>;
  placesById: Record<string, HydratedCanonicalPlaceDTO>;
  actions?: TravelGenuiBlockActions;
}) {
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    block.groups[0]?.groupId || "",
  );
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);

  const activeGroup = useMemo(
    () =>
      block.groups.find((g) => g.groupId === selectedGroupId) || block.groups[0],
    [block.groups, selectedGroupId],
  );

  const groupPlaces = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.placeIds
      .map((id) => placesById[id])
      .filter((p): p is HydratedCanonicalPlaceDTO => Boolean(p));
  }, [activeGroup, placesById]);

  const markers: MapMarkerItem[] = useMemo(
    () =>
      groupPlaces
        .filter((p) => hasValidCoordinates(p.latitude, p.longitude))
        .map((p, idx) => ({
          id: p.id,
          lat: Number(p.latitude),
          lng: Number(p.longitude),
          title: p.name,
          category: p.entity_type,
          orderIndex: idx + 1,
        })),
    [groupPlaces],
  );

  const routes: MapRouteLayer[] = useMemo(() => {
    if (!activeGroup || markers.length < 2) return [];
    const isBoat = activeGroup.transportMode === "boat_ferry";
    if (!activeGroup.drawRoutePolyline && !isBoat) return [];
    return [
      {
        id: activeGroup.groupId,
        coordinates: markers.map((m) => [m.lng, m.lat]),
        dashed: isBoat,
      },
    ];
  }, [activeGroup, markers]);

  const selectedPlace =
    groupPlaces.find((p) => p.id === selectedPlaceId) || groupPlaces[0] || null;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Compass className="size-4 text-primary shrink-0" />
          <h3 className="text-base font-bold text-foreground">{block.title}</h3>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          <span className="sr-only">Selecionar circuito</span>
          <select
            value={activeGroup?.groupId || ""}
            onChange={(e) => {
              setSelectedGroupId(e.target.value);
              setSelectedPlaceId(null);
            }}
            aria-label="Selecionar circuito no mapa"
            className="h-11 min-h-11 px-3 rounded-xl border border-input bg-background text-foreground text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {block.groups.map((g) => (
              <option key={g.groupId} value={g.groupId}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {activeGroup?.transportMode === "boat_ferry" && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-muted text-xs text-foreground">
          <Ship className="size-4 text-primary shrink-0" />
          <span>Este circuito envolve travessia marítima (linha tracejada indicativa, não rodoviária).</span>
        </div>
      )}

      {markers.length === 0 ? (
        <div className="p-6 rounded-2xl bg-muted/40 text-center space-y-1">
          <MapPin className="size-5 mx-auto text-muted-foreground" />
          <p className="text-xs font-semibold text-foreground">
            Coordenadas pendentes para este circuito
          </p>
          <p className="text-xs text-muted-foreground">
            Os locais continuam disponíveis abaixo para visualização e adição ao roteiro.
          </p>
        </div>
      ) : (
        <div className="h-72 sm:h-80 rounded-2xl overflow-hidden border border-border">
          <Suspense fallback={<Skeleton className="size-full rounded-2xl" />}>
            <LazyMapLibreCanvas
              markers={markers}
              routes={routes}
              fitBoundsToMarkers
              selectedMarkerId={actions?.selectedPlaceId ?? selectedPlaceId}
              provider="carto_dark"
              onMarkerClick={(m) => {
                setSelectedPlaceId(m.id);
                actions?.onSelectPlaceId?.(m.id);
                const found = groupPlaces.find((p) => p.id === m.id);
                if (found && actions?.onOpenPlace) actions.onOpenPlace(found);
              }}
            />
          </Suspense>
        </div>
      )}

      {selectedPlace && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-muted/50">
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold text-foreground truncate">
              {selectedPlace.name}
            </p>
            {selectedPlace.neighborhood && (
              <p className="text-xs text-muted-foreground truncate">
                {selectedPlace.neighborhood}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1"
            >
              <a
                href={selectedPlace.navigation_links.google_maps}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation className="size-3.5" />
                <span>Ir até</span>
              </a>
            </Button>
            {actions?.onOpenPlace && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => actions.onOpenPlace?.(selectedPlace)}
                className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold"
              >
                Detalhes
              </Button>
            )}
          </div>
        </div>
      )}

      {block.footnote && (
        <p className="text-xs text-muted-foreground">{block.footnote}</p>
      )}
    </section>
  );
}

export function PlaceEditorialCard({
  place,
  contextualNote,
  allowQuickActions = true,
  actions,
}: {
  place: HydratedCanonicalPlaceDTO;
  contextualNote?: string;
  allowQuickActions?: boolean;
  actions?: TravelGenuiBlockActions;
}) {
  const cover = place.visual_assets.cover_image_url;
  const rating = place.community_rating ?? place.external_rating ?? null;

  return (
    <article className="flex flex-col rounded-2xl border border-border bg-card overflow-hidden h-full">
      {cover && (
        <button
          type="button"
          onClick={() => actions?.onOpenPlace?.(place)}
          className="aspect-video w-full overflow-hidden bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Abrir detalhes de ${place.name}`}
        >
          <img
            src={cover}
            alt={place.name}
            className="size-full object-cover"
            loading="lazy"
          />
        </button>
      )}

      <div className="p-4 flex flex-col flex-1 gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <button
              type="button"
              onClick={() => actions?.onOpenPlace?.(place)}
              className="text-left text-base font-bold text-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
            >
              {place.name}
            </button>
            {place.neighborhood && (
              <p className="text-xs text-muted-foreground truncate">
                {place.neighborhood}
              </p>
            )}
          </div>
          {rating !== null && (
            <Badge variant="secondary" className="text-xs font-mono gap-1 shrink-0">
              <Star className="size-3 shrink-0" />
              <span>{rating.toFixed(1)}</span>
            </Badge>
          )}
        </div>

        {(contextualNote || place.editorial_data.short_summary) && (
          <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
            {contextualNote || place.editorial_data.short_summary}
          </p>
        )}

        <PlaceQuickMetaChips place={place} />

        <div className="mt-auto pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60">
          <SourceAttributionPill place={place} />
          {allowQuickActions && (
            <div className="flex items-center gap-2 ml-auto">
              {actions?.onHidePlace && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => actions.onHidePlace?.(place)}
                  aria-label={`Ocultar ${place.name} do roteiro`}
                  className="h-11 min-h-11 w-11 p-0 rounded-xl text-muted-foreground hover:text-foreground"
                >
                  <EyeOff className="size-4" />
                </Button>
              )}
              {actions?.onAddPlaceToItinerary && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => actions.onAddPlaceToItinerary?.(place)}
                  className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1"
                >
                  <Plus className="size-3.5" />
                  <span>Adicionar</span>
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export function TravelGenuiArtifactRenderer({
  artifact,
  actions,
  className,
}: {
  artifact: HydratedUIArtifact;
  actions?: TravelGenuiBlockActions;
  className?: string;
}) {
  const { blocks, placesById } = artifact;

  return (
    <div className={cn("space-y-8", className)}>
      {artifact.disclaimer && (
        <div className="px-4 py-3 rounded-xl bg-muted/60 text-xs text-muted-foreground flex items-center gap-2">
          <Lightbulb className="size-4 text-primary shrink-0" />
          <span>{artifact.disclaimer}</span>
        </div>
      )}

      {blocks.map((block, index) => {
        const key = `${block.type}-${index}`;
        switch (block.type) {
          case "hero_mosaic":
            return <HeroMosaicBlock key={key} block={block} placesById={placesById} />;

          case "hero_entity_banner": {
            const place = placesById[block.placeId];
            if (!place) return null;
            return (
              <section key={key} className="space-y-4">
                {place.visual_assets.cover_image_url && (
                  <div className="aspect-video max-h-96 w-full rounded-2xl overflow-hidden bg-muted">
                    <img
                      src={place.visual_assets.cover_image_url}
                      alt={place.name}
                      className="size-full object-cover"
                    />
                  </div>
                )}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {block.showLogo && place.visual_assets.logo_url && (
                      <img
                        src={place.visual_assets.logo_url}
                        alt={`Logo ${place.name}`}
                        className="size-12 rounded-xl object-contain bg-card border border-border p-1 shrink-0"
                      />
                    )}
                    <div className="space-y-1">
                      <h2 className="text-2xl font-bold text-foreground">{place.name}</h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {place.neighborhood && <span>{place.neighborhood}</span>}
                        {block.showStars && place.factual_data.star_rating && (
                          <span className="inline-flex items-center gap-1 font-medium text-foreground">
                            <Star className="size-3.5 shrink-0" />
                            <span>{place.factual_data.star_rating} estrelas</span>
                          </span>
                        )}
                        {block.showPriceTier && place.factual_data.price_tier && (
                          <Badge variant="outline" className="text-xs">
                            {place.factual_data.price_tier}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      asChild
                      variant="outline"
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
                    >
                      <a
                        href={place.navigation_links.google_maps}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Navigation className="size-4" />
                        <span>Ir até</span>
                      </a>
                    </Button>
                    {actions?.onAddPlaceToItinerary && (
                      <Button
                        type="button"
                        onClick={() => actions.onAddPlaceToItinerary?.(place)}
                        className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
                      >
                        <Plus className="size-4" />
                        <span>Adicionar ao roteiro</span>
                      </Button>
                    )}
                  </div>
                </div>
              </section>
            );
          }

          case "interactive_circuit_map":
            return (
              <InteractiveCircuitMapBlock
                key={key}
                block={block}
                placesById={placesById}
                actions={actions}
              />
            );

          case "logistics_matrix_table":
            return (
              <section key={key} className="space-y-3">
                {block.title && (
                  <h3 className="text-base font-bold text-foreground">{block.title}</h3>
                )}
                <div className="overflow-x-auto rounded-2xl border border-border" data-table-scroll="true">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/60 text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Circuito</th>
                        <th className="px-4 py-3 font-semibold">Região</th>
                        <th className="px-4 py-3 font-semibold">Deslocamento estimado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {block.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          <td className="px-4 py-3 font-semibold text-foreground whitespace-nowrap">
                            {row.circuitLabel}
                          </td>
                          <td className="px-4 py-3 text-foreground">{row.region}</td>
                          <td className="px-4 py-3 text-muted-foreground">{row.movementEstimate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {block.footnote && (
                  <p className="text-xs text-muted-foreground">{block.footnote}</p>
                )}
              </section>
            );

          case "section_bento_strip": {
            const stripPhotos = block.photoPlaceIds
              .map((id) => placesById[id]?.visual_assets?.cover_image_url)
              .filter((u): u is string => Boolean(u));
            return (
              <section key={key} className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center gap-3">
                  {block.indexNumber !== undefined && (
                    <span className="h-8 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold font-mono inline-flex items-center">
                      {block.indexNumber}
                    </span>
                  )}
                  <h3 className="text-lg font-bold text-foreground">{block.title}</h3>
                </div>
                {block.intro && (
                  <p className="text-sm text-muted-foreground max-w-3xl">{block.intro}</p>
                )}
                {stripPhotos.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {stripPhotos.slice(0, 3).map((url, pIdx) => (
                      <div key={url} className="aspect-video rounded-xl overflow-hidden bg-muted">
                        <img
                          src={url}
                          alt={`${block.title} ${pIdx + 1}`}
                          className="size-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    ))}
                  </div>
                )}
                {block.badges && block.badges.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {block.badges.map((b, bIdx) => (
                      <GenuiBadgePill key={`${b.label}-${bIdx}`} badge={b} />
                    ))}
                  </div>
                )}
              </section>
            );
          }

          case "place_card_grid_2col":
            return (
              <div key={key} className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {block.items.map((item) => {
                  const place = placesById[item.placeId];
                  if (!place) return null;
                  return (
                    <PlaceEditorialCard
                      key={item.placeId}
                      place={place}
                      contextualNote={item.contextualNote}
                      allowQuickActions={item.allowQuickActions}
                      actions={actions}
                    />
                  );
                })}
              </div>
            );

          case "featured_full_card": {
            const place = placesById[block.placeId];
            if (!place) return null;
            return (
              <PlaceEditorialCard
                key={key}
                place={place}
                contextualNote={block.highlightAngle}
                actions={actions}
              />
            );
          }

          case "compact_horizontal_list":
            return (
              <section key={key} className="space-y-3">
                {block.sectionTitle && (
                  <h3 className="text-base font-bold text-foreground">{block.sectionTitle}</h3>
                )}
                <div className="divide-y divide-border rounded-2xl border border-border bg-card overflow-hidden">
                  {block.items.map((item) => {
                    const place = placesById[item.placeId];
                    if (!place) return null;
                    return (
                      <div key={item.placeId} className="p-4 flex items-center gap-4">
                        {place.visual_assets.cover_image_url && (
                          <img
                            src={place.visual_assets.cover_image_url}
                            alt={place.name}
                            className="size-16 rounded-xl object-cover shrink-0 bg-muted"
                            loading="lazy"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => actions?.onOpenPlace?.(place)}
                              className="text-sm font-bold text-foreground hover:text-primary text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                            >
                              {place.name}
                            </button>
                            {item.badge && <GenuiBadgePill badge={item.badge} />}
                          </div>
                          {(item.contextualSummary || place.editorial_data.short_summary) && (
                            <p className="text-xs text-muted-foreground line-clamp-2">
                              {item.contextualSummary || place.editorial_data.short_summary}
                            </p>
                          )}
                        </div>
                        {actions?.onAddPlaceToItinerary && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => actions.onAddPlaceToItinerary?.(place)}
                            className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold shrink-0"
                          >
                            + Roteiro
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );

          case "hotel_detail_card": {
            const place = placesById[block.placeId];
            if (!place) return null;
            return (
              <div key={key} className="rounded-2xl border border-border bg-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {place.visual_assets.logo_url ? (
                      <img
                        src={place.visual_assets.logo_url}
                        alt={place.name}
                        className="size-12 rounded-xl object-contain border border-border p-1 bg-background"
                      />
                    ) : (
                      <div className="size-12 rounded-xl bg-muted flex items-center justify-center shrink-0">
                        <Building2 className="size-5 text-muted-foreground" />
                      </div>
                    )}
                    <div>
                      <h4 className="text-base font-bold text-foreground">{place.name}</h4>
                      <p className="text-xs text-muted-foreground">
                        {[place.neighborhood, block.distanceToCenterNote].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {place.factual_data.star_rating && (
                      <Badge variant="secondary" className="text-xs gap-1">
                        <Star className="size-3" />
                        <span>{place.factual_data.star_rating}</span>
                      </Badge>
                    )}
                    {place.factual_data.avg_price_brl && (
                      <Badge variant="outline" className="text-xs font-mono">
                        ~R$ {Math.round(place.factual_data.avg_price_brl)}/noite
                      </Badge>
                    )}
                  </div>
                </div>
                {place.factual_data.amenities && place.factual_data.amenities.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {place.factual_data.amenities.slice(0, 8).map((a) => (
                      <Badge key={a} variant="outline" className="text-xs">
                        {a}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          case "restaurant_detail_card": {
            const place = placesById[block.placeId];
            if (!place) return null;
            return (
              <div key={key} className="rounded-2xl border border-border bg-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {place.visual_assets.logo_url ? (
                      <img
                        src={place.visual_assets.logo_url}
                        alt={place.name}
                        className="size-12 rounded-xl object-contain border border-border p-1 bg-background"
                      />
                    ) : (
                      <div className="size-12 rounded-xl bg-muted flex items-center justify-center shrink-0">
                        <Utensils className="size-5 text-muted-foreground" />
                      </div>
                    )}
                    <div>
                      <h4 className="text-base font-bold text-foreground">{place.name}</h4>
                      <p className="text-xs text-muted-foreground">
                        {(place.factual_data.cuisine_types || []).join(", ") || place.neighborhood}
                      </p>
                    </div>
                  </div>
                  {(place.factual_data.avg_price_brl || place.factual_data.price_tier) && (
                    <Badge variant="outline" className="text-xs font-mono">
                      {place.factual_data.avg_price_brl
                        ? `~R$ ${Math.round(place.factual_data.avg_price_brl)}/pessoa`
                        : place.factual_data.price_tier}
                    </Badge>
                  )}
                </div>
                {block.signatureDishNote && (
                  <p className="text-xs text-muted-foreground">{block.signatureDishNote}</p>
                )}
              </div>
            );
          }

          case "decision_comparison_table":
            return (
              <section key={key} className="space-y-3">
                <h3 className="text-base font-bold text-foreground">{block.title}</h3>
                <div className="overflow-x-auto rounded-2xl border border-border" data-table-scroll="true">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/60 text-muted-foreground">
                      <tr>
                        {block.columns.map((col) => (
                          <th key={col} className="px-4 py-3 font-semibold">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {block.rows.map((row, rIdx) => {
                        const linked = row.placeId ? placesById[row.placeId] : null;
                        return (
                          <tr key={rIdx}>
                            {row.cells.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className={cn(
                                  "px-4 py-3",
                                  cIdx === 0 ? "font-semibold text-foreground" : "text-muted-foreground",
                                )}
                              >
                                {cIdx === 0 && linked && actions?.onOpenPlace ? (
                                  <button
                                    type="button"
                                    onClick={() => actions.onOpenPlace?.(linked)}
                                    className="hover:text-primary cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                                  >
                                    {cell}
                                  </button>
                                ) : (
                                  cell
                                )}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );

          case "insider_secret_callout":
            return (
              <section
                key={key}
                className={cn(
                  "rounded-2xl p-5 space-y-3 border",
                  block.tone === "operational_alert"
                    ? "bg-warning/10 border-warning/30 text-foreground"
                    : "bg-muted/60 border-border text-foreground",
                )}
              >
                <div className="flex items-center gap-2">
                  {block.tone === "operational_alert" ? (
                    <AlertTriangle className="size-4 text-warning-foreground shrink-0" />
                  ) : (
                    <Lightbulb className="size-4 text-primary shrink-0" />
                  )}
                  <h3 className="text-sm font-bold">{block.title}</h3>
                </div>
                <ul className="space-y-2 text-xs text-muted-foreground list-disc pl-5">
                  {block.bullets.map((b, bIdx) => (
                    <li key={bIdx} className="leading-relaxed">
                      {b}
                    </li>
                  ))}
                </ul>
              </section>
            );

          case "priority_ranking_card":
            return (
              <section key={key} className="rounded-2xl border border-border bg-card p-5 space-y-4">
                <h3 className="text-base font-bold text-foreground">{block.title}</h3>
                <ol className="space-y-3">
                  {block.items.map((item) => {
                    const linked = item.placeId ? placesById[item.placeId] : null;
                    return (
                      <li key={item.rank} className="flex items-start gap-3 text-xs">
                        <span className="size-7 rounded-lg bg-primary/10 text-primary font-bold font-mono flex items-center justify-center shrink-0">
                          {item.rank}
                        </span>
                        <div className="min-w-0 space-y-1">
                          {linked && actions?.onOpenPlace ? (
                            <button
                              type="button"
                              onClick={() => actions.onOpenPlace?.(linked)}
                              className="text-sm font-bold text-foreground hover:text-primary cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                            >
                              {item.label}
                            </button>
                          ) : (
                            <span className="text-sm font-bold text-foreground">{item.label}</span>
                          )}
                          <p className="text-muted-foreground leading-relaxed">{item.reason}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {block.planningWarning && (
                  <p className="pt-3 border-t border-border text-xs text-muted-foreground flex items-center gap-2">
                    <AlertTriangle className="size-4 text-warning-foreground shrink-0" />
                    <span>{block.planningWarning}</span>
                  </p>
                )}
              </section>
            );

          case "day_by_day_planner_board":
            return actions?.renderPlannerBoard ? (
              <div key={key}>{actions.renderPlannerBoard(block.itineraryId)}</div>
            ) : null;
        }
      })}
    </div>
  );
}
