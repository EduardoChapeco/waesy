import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  CheckCheck,
  Globe,
  Mail,
  Smartphone,
  Video,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  EDITORIAL_DESTINATION_MAP,
  type EditorialDestinationChannel,
  type EditorialMediaItem,
} from "@/lib/editorial/editorial-domain";
import { cn } from "@/lib/utils";

export type PreviewChannelTab = "instagram" | "whatsapp" | "app" | "google" | "email";

interface EditorialChannelPreviewProps {
  storeName: string;
  storeLogoUrl?: string | null;
  title: string;
  caption: string;
  firstComment?: string;
  hashtags?: string[];
  channels: EditorialDestinationChannel[];
  mediaItems: EditorialMediaItem[];
  utmUrl?: string;
  scheduledLabel?: string;
}

const PREVIEW_TABS: Array<{ id: PreviewChannelTab; label: string }> = [
  { id: "instagram", label: "Instagram" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "app", label: "App Oficial" },
  { id: "google", label: "Google" },
  { id: "email", label: "E-mail" },
];

export function EditorialChannelPreview({
  storeName,
  storeLogoUrl,
  title,
  caption,
  firstComment,
  hashtags = [],
  channels,
  mediaItems,
  utmUrl,
  scheduledLabel,
}: EditorialChannelPreviewProps) {
  const [activeTab, setActiveTab] = useState<PreviewChannelTab>("instagram");
  const [slideIdx, setSlideIdx] = useState(0);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setSlideIdx((prev) => (mediaItems.length === 0 ? 0 : Math.min(prev, mediaItems.length - 1)));
  }, [mediaItems.length]);

  useEffect(() => {
    const firstChannel = channels[0];
    if (firstChannel && EDITORIAL_DESTINATION_MAP[firstChannel]) {
      setActiveTab(EDITORIAL_DESTINATION_MAP[firstChannel].previewTab);
    }
  }, [channels.join(",")]);

  const activeMedia = mediaItems[slideIdx] || null;
  const handleSlug = storeName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  const isStoryOrReel =
    channels.includes("instagram_stories") || channels.includes("instagram_reels");
  const isWhatsAppStatus =
    channels.includes("whatsapp_status") && !channels.includes("whatsapp_campaign");
  const hashtagLine = hashtags.length > 0 ? hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ") : "";

  const renderMediaFrame = (aspectClass: string) => {
    if (!activeMedia) {
      return (
        <div
          className={cn(
            "w-full rounded-lg bg-muted/50 border border-border/60 flex flex-col items-center justify-center p-6 text-center gap-2",
            aspectClass,
          )}
        >
          <span className="text-xs font-semibold text-foreground break-words">
            {title || "Publicação em texto"}
          </span>
          <span className="text-xs text-muted-foreground">Sem mídia anexada</span>
        </div>
      );
    }

    return (
      <div className={cn("relative w-full overflow-hidden rounded-lg bg-muted/40 border border-border/50", aspectClass)}>
        {activeMedia.kind === "video" ? (
          <video
            src={activeMedia.url}
            controls
            playsInline
            className="w-full h-full object-cover"
          />
        ) : (
          <img
            src={activeMedia.url}
            alt={activeMedia.alt || title || "Mídia da publicação"}
            className="w-full h-full object-cover"
          />
        )}

        {activeMedia.kind === "video" && (
          <Badge variant="secondary" className="absolute top-2 left-2 text-xs gap-1">
            <Video className="size-3" />
            <span>Vídeo</span>
          </Badge>
        )}

        {mediaItems.length > 1 && (
          <>
            <Badge variant="secondary" className="absolute top-2 right-2 text-xs tabular-nums">
              {slideIdx + 1}/{mediaItems.length}
            </Badge>
            <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 flex items-center justify-between pointer-events-none">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                disabled={slideIdx === 0}
                className="pointer-events-auto size-11 min-h-11 p-0 rounded-full"
                aria-label="Slide anterior"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSlideIdx((i) => Math.min(mediaItems.length - 1, i + 1))}
                disabled={slideIdx >= mediaItems.length - 1}
                className="pointer-events-auto size-11 min-h-11 p-0 rounded-full"
                aria-label="Próximo slide"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">Preview ao Vivo</span>
        {scheduledLabel && (
          <span className="text-xs text-muted-foreground tabular-nums">{scheduledLabel}</span>
        )}
      </div>

      {/* Seletor de canal do preview */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/40 p-1">
        {PREVIEW_TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          const isTarget = channels.some((c) => EDITORIAL_DESTINATION_MAP[c]?.previewTab === tab.id);
          return (
            <Button
              key={tab.id}
              type="button"
              variant={isSelected ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "h-11 sm:h-9 px-3 rounded-lg text-xs font-medium gap-2",
                isSelected && "text-foreground font-semibold",
              )}
            >
              <span>{tab.label}</span>
              {isTarget && <span className="size-1.5 rounded-full bg-primary" />}
            </Button>
          );
        })}
      </div>

      {/* 1. Preview Instagram */}
      {activeTab === "instagram" && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-3 py-3 border-b border-border/60">
            <div className="flex items-center gap-2 min-w-0">
              {storeLogoUrl && !logoError ? (
                <img
                  src={storeLogoUrl}
                  alt={storeName}
                  onError={() => setLogoError(true)}
                  className="size-8 rounded-full object-cover border border-border/60 shrink-0"
                />
              ) : (
                <div className="size-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold shrink-0">
                  {storeName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">
                  {handleSlug || "empresa"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {isStoryOrReel
                    ? channels.includes("instagram_reels")
                      ? "Reels"
                      : "Stories"
                    : mediaItems.length > 1
                      ? "Carrossel"
                      : "Feed"}
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-xs rounded-md">
              Instagram
            </Badge>
          </div>

          <div className="p-3 space-y-3">
            {renderMediaFrame("aspect-square")}

            <div className="flex items-center justify-between text-foreground">
              <div className="flex items-center gap-3">
                <Heart className="size-4" />
                <MessageCircle className="size-4" />
                <Send className="size-4" />
              </div>
              {mediaItems.length > 1 && (
                <div className="flex items-center gap-1">
                  {mediaItems.map((m, idx) => (
                    <span
                      key={m.id}
                      className={cn(
                        "size-1.5 rounded-full",
                        idx === slideIdx ? "bg-primary" : "bg-muted-foreground/30",
                      )}
                    />
                  ))}
                </div>
              )}
              <Bookmark className="size-4" />
            </div>

            <div className="space-y-2 text-xs">
              <p className="text-foreground whitespace-pre-line break-words">
                <span className="font-semibold mr-2">{handleSlug || "empresa"}</span>
                {caption || title || "Escreva a legenda para visualizar aqui."}
              </p>
              {hashtagLine && (
                <p className="text-primary break-words">{hashtagLine}</p>
              )}
              {utmUrl && (
                <p className="text-info break-all">{utmUrl}</p>
              )}
              {firstComment && (
                <div className="pt-2 mt-2 border-t border-border/50 text-muted-foreground">
                  <span className="font-semibold text-foreground mr-1">1º comentário:</span>
                  <span className="whitespace-pre-line break-words">{firstComment}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Preview WhatsApp */}
      {activeTab === "whatsapp" && (
        <div className="rounded-xl border border-border bg-muted/30 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-3 bg-card border-b border-border/60">
            <div className="flex items-center gap-2 min-w-0">
              <div className="size-8 rounded-full bg-success/10 text-success flex items-center justify-center text-xs font-bold shrink-0">
                {storeName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground truncate">{storeName}</p>
                <p className="text-xs text-muted-foreground">
                  {isWhatsAppStatus ? "Status do WhatsApp" : "Campanha WhatsApp"}
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-xs rounded-md">
              WhatsApp
            </Badge>
          </div>

          <div className="p-4">
            <div className="rounded-xl bg-card border border-border/70 p-3 space-y-3 max-w-sm">
              {activeMedia && renderMediaFrame("aspect-video")}
              {title && (
                <p className="text-xs font-bold text-foreground break-words">*{title}*</p>
              )}
              <p className="text-xs text-foreground whitespace-pre-line break-words">
                {caption || "Texto da mensagem de campanha aparecerá aqui."}
              </p>
              {utmUrl && (
                <p className="text-xs text-info break-all flex items-center gap-1">
                  <ExternalLink className="size-3 shrink-0" />
                  <span>{utmUrl}</span>
                </p>
              )}
              <div className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
                <span className="tabular-nums">18:00</span>
                <CheckCheck className="size-3.5 text-info" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Preview App Oficial & Vitrine */}
      {activeTab === "app" && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-3 py-3 border-b border-border/60">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="size-4 text-primary shrink-0" />
              <span className="text-xs font-semibold text-foreground truncate">{storeName}</span>
            </div>
            <Badge variant="outline" className="text-xs rounded-md">
              App Oficial
            </Badge>
          </div>
          <div className="p-3 space-y-3">
            {renderMediaFrame("aspect-video")}
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-foreground break-words">
                {title || "Destaque na Vitrine"}
              </h4>
              {caption && (
                <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-line break-words">
                  {caption}
                </p>
              )}
            </div>
            <div className="rounded-lg bg-primary text-primary-foreground h-11 px-4 flex items-center justify-center text-xs font-semibold">
              Ver Oferta
            </div>
          </div>
        </div>
      )}

      {/* 4. Preview Google Meu Negócio */}
      {activeTab === "google" && (
        <div className="rounded-xl border border-border bg-card p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Globe className="size-4 text-primary shrink-0" />
              <span className="text-xs font-semibold text-foreground truncate">{storeName}</span>
            </div>
            <Badge variant="outline" className="text-xs rounded-md">
              Google
            </Badge>
          </div>
          {activeMedia && renderMediaFrame("aspect-video")}
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground break-words">
              {title || "Atualização no Google"}
            </p>
            <p className="text-xs text-muted-foreground whitespace-pre-line break-words">
              {caption || "Texto da atualização local no perfil da empresa."}
            </p>
          </div>
          <div className="pt-1 text-xs font-semibold text-primary">Saiba mais</div>
        </div>
      )}

      {/* 5. Preview E-mail Marketing */}
      {activeTab === "email" && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="px-3 py-3 border-b border-border/60 bg-muted/30 space-y-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Mail className="size-3.5 shrink-0" />
              <span className="truncate">De: {storeName}</span>
            </div>
            <p className="text-xs font-semibold text-foreground break-words">
              Assunto: {title || "Campanha da semana"}
            </p>
          </div>
          <div className="p-3 space-y-3">
            {activeMedia && renderMediaFrame("aspect-video")}
            <p className="text-xs text-foreground whitespace-pre-line break-words">
              {caption || "Corpo do e-mail promocional."}
            </p>
            {utmUrl && (
              <div className="rounded-lg bg-primary text-primary-foreground h-11 px-4 flex items-center justify-center text-xs font-semibold">
                Acessar Oferta
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
