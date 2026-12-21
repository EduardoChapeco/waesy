import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  EyeOff,
  Lightbulb,
  MapPin,
  Navigation,
  Plus,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getCanonicalPlaceDetailFn,
  submitCanonicalPlaceReviewFn,
} from "@/services/canonical-places.functions";
import type { HydratedCanonicalPlaceDTO } from "@/lib/ai/genui-travel-schema";
import { hasValidCoordinates } from "@/lib/ai/visual-blocks";

const LazyMapLibreCanvas = lazy(() =>
  import("@/components/mobility/maplibre-canvas").then((m) => ({
    default: m.MapLibreCanvas,
  })),
);

export interface CanonicalPlaceDetailViewProps {
  slugOrId: string;
  initialPlace?: HydratedCanonicalPlaceDTO | null;
  onAddToItinerary?: (place: HydratedCanonicalPlaceDTO) => void;
  onHidePlace?: (place: HydratedCanonicalPlaceDTO) => void;
  onSelectNearby?: (place: HydratedCanonicalPlaceDTO) => void;
}

export function CanonicalPlaceDetailView({
  slugOrId,
  initialPlace = null,
  onAddToItinerary,
  onHidePlace,
  onSelectNearby,
}: CanonicalPlaceDetailViewProps) {
  const [place, setPlace] = useState<HydratedCanonicalPlaceDTO | null>(initialPlace);
  const [reviews, setReviews] = useState<Array<any>>([]);
  const [nearby, setNearby] = useState<Array<HydratedCanonicalPlaceDTO & { distance_km: number | null }>>([]);
  const [loading, setLoading] = useState(!initialPlace);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(!initialPlace);
    getCanonicalPlaceDetailFn({ data: { slugOrId } })
      .then((res) => {
        if (!active) return;
        if (res.place) setPlace(res.place);
        setReviews(res.reviews || []);
        setNearby(res.nearby || []);
      })
      .catch(() => {
        // Mantém initialPlace se disponível
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slugOrId, initialPlace]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!place) return;
    setSubmittingReview(true);
    try {
      const saved = await submitCanonicalPlaceReviewFn({
        data: {
          placeId: place.id,
          rating: reviewRating,
          title: reviewTitle || null,
          comment: reviewComment || null,
        },
      });
      setReviews((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      setReviewTitle("");
      setReviewComment("");
      toast.success("Avaliação registrada.");
    } catch (err: any) {
      toast.error(err?.message || "Faça login para avaliar este local.");
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading && !place) {
    return (
      <div className="space-y-4">
        <Skeleton className="aspect-video w-full rounded-2xl" />
        <Skeleton className="h-8 w-2/3 rounded-lg" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }

  if (!place) {
    return (
      <div className="p-8 text-center rounded-2xl border border-dashed border-border space-y-2">
        <MapPin className="size-6 mx-auto text-muted-foreground" />
        <p className="text-sm font-semibold text-foreground">Local não encontrado</p>
        <p className="text-xs text-muted-foreground">
          Este registro pode ter sido movido ou ainda não foi publicado.
        </p>
      </div>
    );
  }

  const hasCoords = hasValidCoordinates(place.latitude, place.longitude);
  const galleryItems = [
    ...(place.visual_assets.cover_image_url
      ? [{ url: place.visual_assets.cover_image_url, caption: place.name, source: place.sources?.[0]?.source_domain }]
      : []),
    ...(Array.isArray(place.visual_assets.gallery) ? place.visual_assets.gallery : []),
  ].filter((item, idx, arr) => arr.findIndex((x) => x.url === item.url) === idx);
  const isVideoUrl = (url: string) => /\.(mp4|webm|mov)(\?.*)?$/i.test(url);
  const photoGallery = galleryItems.filter((item) => !isVideoUrl(item.url));
  const videoGallery = galleryItems.filter((item) => isVideoUrl(item.url));

  return (
    <div className="space-y-6">
      {photoGallery.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            className="aspect-video w-full rounded-2xl overflow-hidden bg-muted block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Ampliar foto de ${place.name}`}
          >
            <img
              src={photoGallery[0].url}
              alt={photoGallery[0].caption || place.name}
              className="size-full object-cover"
            />
          </button>
          {photoGallery.length > 1 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {photoGallery.slice(1, 5).map((item, idx) => (
                <button
                  key={item.url}
                  type="button"
                  onClick={() => setLightboxIndex(idx + 1)}
                  className="aspect-video rounded-xl overflow-hidden bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Abrir imagem ${idx + 2} de ${place.name}`}
                >
                  <img
                    src={item.url}
                    alt={item.caption || `${place.name} ${idx + 2}`}
                    className="size-full object-cover"
                    loading="lazy"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {videoGallery.length > 0 && (
        <div className="space-y-2">
          {videoGallery.slice(0, 2).map((vid) => (
            <video
              key={vid.url}
              src={vid.url}
              controls
              preload="metadata"
              className="w-full aspect-video rounded-2xl bg-muted"
            />
          ))}
        </div>
      )}

      <Dialog
        open={lightboxIndex !== null && photoGallery.length > 0}
        onOpenChange={(open) => !open && setLightboxIndex(null)}
      >
        <DialogContent
          className="max-w-4xl p-4 sm:p-6 pt-safe-modal"
          onKeyDown={(e) => {
            if (lightboxIndex === null || photoGallery.length <= 1) return;
            if (e.key === "ArrowRight") {
              setLightboxIndex((lightboxIndex + 1) % photoGallery.length);
            } else if (e.key === "ArrowLeft") {
              setLightboxIndex((lightboxIndex - 1 + photoGallery.length) % photoGallery.length);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{photoGallery[lightboxIndex ?? 0]?.caption || place.name}</DialogTitle>
            <DialogDescription>
              {photoGallery[lightboxIndex ?? 0]?.source
                ? `Fonte: ${photoGallery[lightboxIndex ?? 0]?.source}`
                : `${(lightboxIndex ?? 0) + 1} de ${photoGallery.length}`}
            </DialogDescription>
          </DialogHeader>
          {lightboxIndex !== null && photoGallery[lightboxIndex] && (
            <div className="space-y-3">
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-muted">
                <img
                  src={photoGallery[lightboxIndex].url}
                  alt={photoGallery[lightboxIndex].caption || place.name}
                  className="size-full object-contain"
                />
              </div>
              {photoGallery.length > 1 && (
                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setLightboxIndex((lightboxIndex - 1 + photoGallery.length) % photoGallery.length)
                    }
                    className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-1"
                  >
                    <ChevronLeft className="size-4" />
                    <span>Anterior</span>
                  </Button>
                  <span className="text-xs font-mono text-muted-foreground">
                    {lightboxIndex + 1} / {photoGallery.length}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLightboxIndex((lightboxIndex + 1) % photoGallery.length)}
                    className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-1"
                  >
                    <span>Próxima</span>
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            {place.visual_assets.logo_url && (
              <img
                src={place.visual_assets.logo_url}
                alt={`Logo ${place.name}`}
                className="size-12 rounded-xl object-contain border border-border bg-card p-1 shrink-0"
              />
            )}
            <div className="space-y-1 min-w-0">
              <h2 className="text-xl font-bold text-foreground break-words">
                {place.name}
              </h2>
              <p className="text-xs text-muted-foreground">
                {[place.neighborhood, place.city_name, place.state_code].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {place.factual_data.star_rating && (
              <Badge variant="secondary" className="text-xs gap-1">
                <Star className="size-3" />
                <span>{place.factual_data.star_rating} estrelas</span>
              </Badge>
            )}
            {place.community_rating !== null && place.community_rating !== undefined && (
              <Badge variant="outline" className="text-xs font-mono gap-1">
                <Star className="size-3" />
                <span>
                  {place.community_rating.toFixed(1)} ({place.community_review_count})
                </span>
              </Badge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAddToItinerary && (
            <Button
              type="button"
              onClick={() => onAddToItinerary(place)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2"
            >
              <Plus className="size-4" />
              <span>Adicionar ao roteiro</span>
            </Button>
          )}
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1"
          >
            <a href={place.navigation_links.google_maps} target="_blank" rel="noopener noreferrer">
              <Navigation className="size-3.5" />
              <span>Google Maps</span>
            </a>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1"
          >
            <a href={place.navigation_links.waze} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5" />
              <span>Waze</span>
            </a>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1"
          >
            <a href={place.navigation_links.apple_maps} target="_blank" rel="noopener noreferrer">
              <MapPin className="size-3.5" />
              <span>Apple Maps</span>
            </a>
          </Button>
          {onHidePlace && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onHidePlace(place)}
              className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1 text-muted-foreground"
            >
              <EyeOff className="size-3.5" />
              <span>Ocultar</span>
            </Button>
          )}
        </div>
      </div>

      {(place.editorial_data.full_synthesis || place.editorial_data.short_summary) && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-foreground">Sobre o local</h3>
          <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words">
            {place.editorial_data.full_synthesis || place.editorial_data.short_summary}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2 text-xs">
        {place.factual_data.avg_duration_minutes && (
          <Badge variant="outline" className="gap-1">
            <Clock className="size-3" />
            <span>~{place.factual_data.avg_duration_minutes} min</span>
          </Badge>
        )}
        {place.factual_data.free_entry === true && (
          <Badge variant="secondary">Entrada gratuita</Badge>
        )}
        {place.factual_data.avg_price_brl && (
          <Badge variant="outline" className="font-mono">
            ~R$ {Math.round(place.factual_data.avg_price_brl)}
          </Badge>
        )}
        {place.editorial_data.best_time_to_visit && (
          <Badge variant="outline">{place.editorial_data.best_time_to_visit}</Badge>
        )}
        {(place.editorial_data.vibe_tags || []).map((tag) => (
          <Badge key={tag} variant="secondary">
            {tag}
          </Badge>
        ))}
      </div>

      {place.editorial_data.insider_secret_tip && (
        <div className="p-4 rounded-xl bg-muted/60 border border-border space-y-1">
          <p className="text-xs font-bold text-foreground flex items-center gap-2">
            <Lightbulb className="size-4 text-primary shrink-0" />
            <span>Dica prática</span>
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {place.editorial_data.insider_secret_tip}
          </p>
        </div>
      )}

      {hasCoords && (
        <div className="h-56 rounded-2xl overflow-hidden border border-border">
          <Suspense fallback={<Skeleton className="size-full rounded-2xl" />}>
            <LazyMapLibreCanvas
              markers={[
                {
                  id: place.id,
                  lat: Number(place.latitude),
                  lng: Number(place.longitude),
                  title: place.name,
                  category: place.entity_type,
                },
              ]}
              fitBoundsToMarkers
              zoom={15}
            />
          </Suspense>
        </div>
      )}

      {place.sources && place.sources.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Fontes consultadas
          </h3>
          <div className="flex flex-wrap gap-2">
            {place.sources.map((s, idx) =>
              s.source_url && /^https?:\/\//i.test(s.source_url) ? (
                <a
                  key={idx}
                  href={s.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-muted text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ExternalLink className="size-3" />
                  <span>{s.source_domain}</span>
                </a>
              ) : (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-muted text-xs text-muted-foreground"
                >
                  {s.source_domain}
                </span>
              ),
            )}
          </div>
        </div>
      )}

      {nearby.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-foreground">Perto daqui</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {nearby.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNearby?.(item)}
                className="p-3 rounded-xl border border-border bg-card hover:bg-muted/40 text-left space-y-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <p className="text-sm font-semibold text-foreground truncate">{item.name}</p>
                <p className="text-xs text-muted-foreground">
                  {[
                    item.neighborhood,
                    item.distance_km != null
                      ? `${item.distance_km.toFixed(1).replace(".", ",")} km`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4 pt-4 border-t border-border">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">
            Avaliações da comunidade ({reviews.length})
          </h3>
          <Button asChild variant="link" size="sm" className="text-xs h-auto p-0">
            <Link to={place.canonical_href as any}>Abrir página completa</Link>
          </Button>
        </div>

        <form onSubmit={handleSubmitReview} className="space-y-3 p-4 rounded-xl bg-muted/40">
          <div className="flex items-center gap-1" role="group" aria-label="Nota de 1 a 5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setReviewRating(n)}
                className="size-11 rounded-lg flex items-center justify-center hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`${n} estrela(s)`}
              >
                <Star
                  className={
                    n <= reviewRating
                      ? "size-5 text-primary fill-primary"
                      : "size-5 text-muted-foreground"
                  }
                />
              </button>
            ))}
          </div>
          <Input
            value={reviewTitle}
            onChange={(e) => setReviewTitle(e.target.value)}
            placeholder="Título curto (opcional)"
            className="h-11"
          />
          <Textarea
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder="Conte sua experiência prática (melhor horário, dicas, acesso)..."
            rows={2}
          />
          <Button
            type="submit"
            disabled={submittingReview}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
          >
            {submittingReview ? "Salvando..." : "Publicar avaliação"}
          </Button>
        </form>

        {reviews.length > 0 && (
          <div className="space-y-3">
            {reviews.map((r) => (
              <div key={r.id} className="p-3 rounded-xl border border-border bg-card space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    {r.title || "Avaliação de viajante"}
                  </span>
                  <span className="font-mono text-muted-foreground">{r.rating}/5</span>
                </div>
                {r.comment && (
                  <p className="text-xs text-muted-foreground whitespace-pre-line">{r.comment}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function CanonicalPlaceDetailSheet({
  place,
  open,
  onClose,
  onAddToItinerary,
  onHidePlace,
  onSelectNearby,
}: {
  place: HydratedCanonicalPlaceDTO | null;
  open: boolean;
  onClose: () => void;
  onAddToItinerary?: (place: HydratedCanonicalPlaceDTO) => void;
  onHidePlace?: (place: HydratedCanonicalPlaceDTO) => void;
  onSelectNearby?: (place: HydratedCanonicalPlaceDTO) => void;
}) {
  return (
    <Dialog open={open && Boolean(place)} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-2xl max-h-dvh overflow-y-auto pt-safe-modal pb-32 pb-safe">
        <DialogHeader>
          <DialogTitle>{place?.name || "Local"}</DialogTitle>
          <DialogDescription>
            {[place?.neighborhood, place?.city_name, place?.state_code]
              .filter(Boolean)
              .join(" · ") || "Ficha canônica com mapa, dicas práticas e avaliações."}
          </DialogDescription>
        </DialogHeader>
        {place && (
          <CanonicalPlaceDetailView
            slugOrId={place.id}
            initialPlace={place}
            onAddToItinerary={onAddToItinerary}
            onHidePlace={onHidePlace}
            onSelectNearby={onSelectNearby}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
