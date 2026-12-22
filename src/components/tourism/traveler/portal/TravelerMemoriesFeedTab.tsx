import { useState } from "react";
import {
  Camera,
  Clock,
  ExternalLink,
  ImagePlus,
  Layers,
  Lock,
  MapPin,
  MessageSquare,
  Send,
  Sparkles,
  Stamp,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { readFileAsDataUrl } from "@/lib/media-utils";
import { uploadTravelerTripAttachment } from "@/services/storage.functions";
import { toSafePortalHref } from "@/lib/tourism/traveler-portal-normalization";
import { deleteTripMemoryPostFn, saveTripMemoryPostFn } from "@/services/travel-lifecycle.functions";
import {
  TravelerGroupTab,
  type GroupAlbumItem,
} from "@/components/tourism/traveler/portal/TravelerCommunityAndCopilotTabs";

export type MemoryTemplateType =
  | "thread"
  | "carousel"
  | "travel_editorial"
  | "boarding_stamp"
  | "immersive_story";

export interface TripMemoryPostDTO {
  id: string;
  author_name: string;
  author_avatar_url?: string | null;
  template_type: MemoryTemplateType;
  caption: string;
  media_items: Array<{ url: string; type: "image" | "video"; caption?: string | null }>;
  location_name?: string | null;
  itinerary_day?: number | null;
  visited_at?: string | null;
  created_at: string;
}

interface TravelerMemoriesFeedTabProps {
  trip: any;
  destination: string;
  portalToken?: string;
  passengersCount: number;
  firstPickupTime: string | null;
  isGroupTrip: boolean;
  groupAlbumItems: GroupAlbumItem[];
  isUploadingGroupMedia: boolean;
  onUploadGroupMemory: (file: File | undefined) => Promise<void>;
  initialPosts: TripMemoryPostDTO[];
  prefillLocation?: string | null;
  prefillDay?: number | null;
}

const TEMPLATES: Array<{ id: MemoryTemplateType; label: string; icon: typeof MessageSquare }> = [
  { id: "thread", label: "Thread", icon: MessageSquare },
  { id: "carousel", label: "Carrossel", icon: Layers },
  { id: "travel_editorial", label: "Viagem + Local", icon: MapPin },
  { id: "boarding_stamp", label: "Carimbo", icon: Stamp },
  { id: "immersive_story", label: "Story", icon: Sparkles },
];

export function TravelerMemoriesFeedTab({
  trip,
  destination,
  portalToken,
  passengersCount,
  firstPickupTime,
  isGroupTrip,
  groupAlbumItems,
  isUploadingGroupMedia,
  onUploadGroupMemory,
  initialPosts,
  prefillLocation,
  prefillDay,
}: TravelerMemoriesFeedTabProps) {
  const [posts, setPosts] = useState<TripMemoryPostDTO[]>(initialPosts);
  const [viewMode, setViewMode] = useState<"feed" | "timeline" | "mapa">("feed");
  const [templateType, setTemplateType] = useState<MemoryTemplateType>(prefillLocation ? "travel_editorial" : "thread");
  const [caption, setCaption] = useState("");
  const [locationName, setLocationName] = useState(prefillLocation || "");
  const [locationCoords, setLocationCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [itineraryDay, setItineraryDay] = useState(prefillDay ? String(prefillDay) : "");
  const [mediaItems, setMediaItems] = useState<Array<{ url: string; type: "image" | "video" }>>([]);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const handlePickFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsUploadingMedia(true);
    try {
      const uploaded: Array<{ url: string; type: "image" | "video" }> = [];
      for (const file of Array.from(fileList).slice(0, 6)) {
        const base64Data = await readFileAsDataUrl(file);
        const isVideo = (file.type || "").startsWith("video/");
        const res = await uploadTravelerTripAttachment({
          data: {
            tripId: trip.id,
            kind: "group_memory",
            fileName: file.name,
            fileType: file.type || (isVideo ? "video/mp4" : "image/jpeg"),
            base64Data,
            portalToken: portalToken || null,
          },
        });
        if (res?.url) {
          uploaded.push({ url: res.url, type: isVideo ? "video" : "image" });
        }
      }
      setMediaItems((prev) => [...prev, ...uploaded].slice(0, 10));
      if (uploaded.length > 1 && templateType === "thread") {
        setTemplateType("carousel");
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar mídia.");
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handlePublish = async () => {
    if (!caption.trim() && mediaItems.length === 0) {
      toast.info("Escreva uma legenda ou adicione uma foto/vídeo.");
      return;
    }
    setIsPublishing(true);
    try {
      const dayNum = itineraryDay.trim() ? Number(itineraryDay.trim()) : null;
      const res = await saveTripMemoryPostFn({
        data: {
          tripId: trip.id,
          templateType,
          caption: caption.trim(),
          mediaItems,
          locationName: locationName.trim() || null,
          locationLat: locationCoords?.lat ?? null,
          locationLng: locationCoords?.lng ?? null,
          itineraryDay: dayNum && Number.isFinite(dayNum) && dayNum >= 1 ? Math.round(dayNum) : null,
          portalToken: portalToken || null,
        },
      });
      if (res?.post) {
        setPosts((prev) => [res.post as TripMemoryPostDTO, ...prev]);
      }
      setCaption("");
      setLocationName("");
      setLocationCoords(null);
      setItineraryDay("");
      setMediaItems([]);
      toast.success("Memória salva no diário desta viagem.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar memória.");
    } finally {
      setIsPublishing(false);
    }
  };

  const handleDeletePost = async (post: TripMemoryPostDTO) => {
    let undone = false;
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    toast("Memória removida.", {
      action: {
        label: "Desfazer",
        onClick: () => {
          undone = true;
          setPosts((prev) => [post, ...prev]);
        },
      },
    });
    window.setTimeout(async () => {
      if (undone) return;
      try {
        await deleteTripMemoryPostFn({
          data: { tripId: trip.id, postId: post.id, portalToken: portalToken || null },
        });
      } catch (err: any) {
        setPosts((prev) => [post, ...prev]);
        toast.error(err?.message || "Não foi possível remover esta memória.");
      }
    }, 4500);
  };

  const renderPost = (post: TripMemoryPostDTO) => {
    const firstLetter = String(post.author_name || "V").slice(0, 1).toUpperCase();
    const mapHref = post.location_name
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${post.location_name} ${destination}`)}`
      : null;
    const isBoardingStamp = post.template_type === "boarding_stamp";
    const isEditorial = post.template_type === "travel_editorial" || post.template_type === "immersive_story";

    return (
      <article
        key={post.id}
        className={`rounded-2xl border border-border bg-card overflow-hidden ${isBoardingStamp ? "border-dashed" : ""}`}
      >
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-9 rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0 overflow-hidden">
                {post.author_avatar_url ? (
                  <img
                    src={post.author_avatar_url}
                    alt={post.author_name}
                    className="size-full object-cover"
                  />
                ) : (
                  firstLetter
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground truncate">{post.author_name}</p>
                <p className="text-2xs text-muted-foreground font-mono">
                  {new Date(post.visited_at || post.created_at).toLocaleString("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {post.itinerary_day ? ` · Dia ${post.itinerary_day}` : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isBoardingStamp && (
                <Badge variant="outline" className="text-2xs font-mono uppercase">
                  {destination}
                </Badge>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Excluir memória"
                onClick={() => void handleDeletePost(post)}
                className="size-11 min-h-11 min-w-11 rounded-xl text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>

          {post.location_name && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1 text-primary font-semibold truncate">
                <MapPin className="size-3.5 shrink-0" />
                <span className="truncate">{post.location_name}</span>
              </span>
              {mapHref && (
                <a
                  href={mapHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-11 min-h-11 px-3 text-2xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <ExternalLink className="size-3" />
                  <span>Mapa</span>
                </a>
              )}
            </div>
          )}

          {post.caption && (
            <p className={`whitespace-pre-line break-words leading-relaxed ${isEditorial ? "text-base font-medium text-foreground" : "text-sm text-foreground/90"}`}>
              {post.caption}
            </p>
          )}
        </div>

        {Array.isArray(post.media_items) && post.media_items.length > 0 && (
          <div
            className={
              post.media_items.length > 1
                ? "flex gap-2 overflow-x-auto snap-x no-scrollbar px-4 pb-4" /* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */
                : "w-full"
            }
          >
            {post.media_items.map((media, mIdx) => {
              const safeUrl = toSafePortalHref(media.url);
              if (!safeUrl) return null;
              return (
                <div
                  key={`${post.id}-m-${mIdx}`}
                  className={
                    post.media_items.length > 1
                      ? "snap-start shrink-0 w-72 aspect-video rounded-xl overflow-hidden bg-muted"
                      : "w-full aspect-video bg-muted overflow-hidden"
                  }
                >
                  {media.type === "video" ? (
                    <video
                      src={safeUrl}
                      controls
                      preload="metadata"
                      className="size-full object-cover"
                    />
                  ) : (
                    <img
                      src={safeUrl}
                      alt={post.location_name || destination}
                      className="size-full object-cover"
                      loading="lazy"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho e alternância Feed vs Linha do Tempo */}
      <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Camera className="size-5 text-primary shrink-0" />
              <h2 className="text-base font-bold text-foreground">Memórias da Viagem</h2>
              <Badge variant="secondary" className="text-2xs gap-1">
                <Lock className="size-3" />
                <span>Privado</span>
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Guarde fotos, relatos e lugares visitados em {destination}. Visível apenas para os viajantes desta reserva.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => setViewMode("feed")}
              className={`h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                viewMode === "feed" ? "bg-background text-foreground" : "text-muted-foreground"
              }`}
            >
              Feed
            </button>
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              className={`h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                viewMode === "timeline" ? "bg-background text-foreground" : "text-muted-foreground"
              }`}
            >
              Linha do Tempo
            </button>
            <button
              type="button"
              onClick={() => setViewMode("mapa")}
              className={`h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                viewMode === "mapa" ? "bg-background text-foreground" : "text-muted-foreground"
              }`}
            >
              Locais
            </button>
          </div>
        </div>

        {/* Seletor de template */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar py-1"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
          {TEMPLATES.map((tpl) => {
            const Icon = tpl.icon;
            const active = templateType === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setTemplateType(tpl.id)}
                className={`h-11 min-h-11 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-muted/40 text-foreground border-border"
                }`}
              >
                <Icon className="size-4" />
                <span>{tpl.label}</span>
              </button>
            );
          })}
        </div>

        {/* Compositor */}
        <div className="space-y-3">
          <textarea
            rows={3}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Registre um momento, dica ou história desta viagem..."
            className="w-full rounded-xl border border-border bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="Local / Bairro / Atração"
              className="h-11 sm:col-span-2 rounded-xl border border-border bg-background px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            <input
              type="number"
              min={1}
              max={90}
              value={itineraryDay}
              onChange={(e) => setItineraryDay(e.target.value)}
              placeholder="Dia do roteiro"
              className="h-11 rounded-xl border border-border bg-background px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            <Button
              type="button"
              variant={locationCoords ? "secondary" : "outline"}
              onClick={() => {
                if (typeof navigator === "undefined" || !navigator.geolocation) {
                  toast.info("Geolocalização não disponível neste dispositivo.");
                  return;
                }
                navigator.geolocation.getCurrentPosition(
                  (pos) => {
                    setLocationCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                    toast.success("Coordenadas capturadas para esta memória.");
                  },
                  () => toast.error("Não foi possível obter sua localização atual."),
                );
              }}
              className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <MapPin className="size-4 text-primary shrink-0" />
              <span>{locationCoords ? "Pin Salvo" : "Usar Pin GPS"}</span>
            </Button>
          </div>

          {mediaItems.length > 0 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar py-1"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
              {mediaItems.map((m, idx) => (
                <div key={idx} className="relative size-20 rounded-xl overflow-hidden bg-muted shrink-0">
                  {m.type === "video" ? (
                    <video src={m.url} className="size-full object-cover" />
                  ) : (
                    <img src={m.url} alt="" className="size-full object-cover" />
                  )}
                  <button
                    type="button"
                    aria-label="Remover mídia"
                    onClick={() => setMediaItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-1 right-1 size-11 rounded-full bg-overlay text-primary-foreground text-xs font-bold flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              className={`h-11 min-h-11 px-4 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-within:ring-2 focus-within:ring-primary ${
                isUploadingMedia ? "opacity-60 pointer-events-none" : ""
              }`}
            >
              <ImagePlus className="size-4 text-primary" />
              <span>{isUploadingMedia ? "Enviando..." : "Fotos / Vídeos"}</span>
              <input
                type="file"
                multiple
                accept="image/*,video/mp4,video/webm,video/quicktime"
                disabled={isUploadingMedia}
                onChange={(e) => {
                  const files = e.target.files;
                  void handlePickFiles(files);
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>

            <Button
              type="button"
              disabled={isPublishing || isUploadingMedia}
              onClick={() => void handlePublish()}
              className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold gap-2 cursor-pointer"
            >
              <Send className="size-4" />
              <span>{isPublishing ? "Salvando..." : "Publicar Memória"}</span>
            </Button>
          </div>
        </div>
      </section>

      {/* Feed ou Linha do Tempo */}
      {posts.length === 0 ? (
        <div className="p-8 rounded-2xl border border-dashed border-border bg-muted/20 text-center space-y-2">
          <Clock className="size-8 text-muted-foreground mx-auto" />
          <p className="text-sm font-semibold text-foreground">Nenhuma memória registrada ainda</p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Use os templates acima para montar sua linha do tempo de viagem com fotos, vídeos e localização.
          </p>
        </div>
      ) : viewMode === "feed" ? (
        <div className="space-y-4">{posts.map(renderPost)}</div>
      ) : viewMode === "mapa" ? (
        (() => {
          const located = posts.filter((p) => Boolean(p.location_name?.trim()));
          if (located.length === 0) {
            return (
              <div className="p-8 rounded-2xl border border-dashed border-border bg-muted/20 text-center space-y-2">
                <MapPin className="size-8 text-muted-foreground mx-auto" />
                <p className="text-sm font-semibold text-foreground">Nenhum local marcado ainda</p>
                <p className="text-xs text-muted-foreground">
                  Preencha o campo de local ao publicar uma memória para montar seu mapa de paradas visitadas.
                </p>
              </div>
            );
          }
          return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {located.map((post) => {
                const mapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${post.location_name} ${destination}`)}`;
                const thumb = post.media_items?.[0]?.type === "image" ? post.media_items[0].url : null;
                return (
                  <a
                    key={`pin-${post.id}`}
                    href={mapHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-4 rounded-2xl border border-border bg-card hover:bg-muted/40 flex items-center gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="size-16 rounded-xl bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                      {thumb ? (
                        <img src={thumb} alt={post.location_name || destination} className="size-full object-cover" />
                      ) : (
                        <MapPin className="size-5 text-primary" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="text-sm font-bold text-foreground truncate">{post.location_name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {post.itinerary_day ? `Dia ${post.itinerary_day} · ` : ""}
                        {post.caption || "Registro de visita"}
                      </p>
                    </div>
                    <ExternalLink className="size-4 text-muted-foreground shrink-0" />
                  </a>
                );
              })}
            </div>
          );
        })()
      ) : (
        <div className="pl-5 border-l-2 border-border space-y-5">
          {[...posts]
            .sort((a, b) =>
              String(a.visited_at || a.created_at).localeCompare(String(b.visited_at || b.created_at)),
            )
            .map((post) => (
              <div key={post.id} className="relative space-y-2">
                <span className="absolute -left-7 top-4 size-3 rounded-full bg-primary border-2 border-background" />
                {renderPost(post)}
              </div>
            ))}
        </div>
      )}

      {/* Preserva integralmente Coordenação & Álbum de Grupo quando aplicável */}
      {isGroupTrip && (
        <TravelerGroupTab
          trip={trip}
          destination={destination}
          passengersCount={passengersCount}
          firstPickupTime={firstPickupTime}
          groupAlbumItems={groupAlbumItems}
          isUploadingGroupMedia={isUploadingGroupMedia}
          onUploadGroupMemory={onUploadGroupMemory}
        />
      )}
    </div>
  );
}
