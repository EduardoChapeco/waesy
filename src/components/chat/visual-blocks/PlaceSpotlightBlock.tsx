import React from "react";
import {
  MapPin,
  Phone,
  MessageCircle,
  Navigation,
  Clock,
  CheckCircle2,
  Building2,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MapLibreCanvas } from "@/components/mobility/maplibre-canvas";
import { cn } from "@/lib/utils";
import {
  hasValidCoordinates,
  sanitizeVisualInternalHref,
  sanitizeVisualMediaUrl,
  type PlaceSpotlightBlockData,
  type VisualBlockAction,
} from "@/lib/ai/visual-blocks";

export interface PlaceSpotlightBlockProps {
  data: PlaceSpotlightBlockData;
  onAction?: (action: VisualBlockAction) => void;
  className?: string;
}

export function PlaceSpotlightBlock({
  data,
  onAction,
  className,
}: PlaceSpotlightBlockProps) {
  const safeCover = sanitizeVisualMediaUrl(data?.image_url);
  const safeLogo = sanitizeVisualMediaUrl(data?.logo_url);
  const safeHref = sanitizeVisualInternalHref(data?.href);
  const hasCoords = hasValidCoordinates(data?.lat, data?.lng);
  const waDigits = (data?.whatsapp || "").replace(/\D/g, "");
  const waUrl =
    waDigits.length >= 8
      ? `https://wa.me/${waDigits.startsWith("55") ? waDigits : `55${waDigits}`}`
      : null;

  const mapQuery = hasCoords
    ? `${Number(data.lat)},${Number(data.lng)}`
    : encodeURIComponent(
        [data?.name, data?.address, data?.city, data?.state].filter(Boolean).join(", "),
      );
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;

  const fullAddress = [
    data?.address,
    data?.neighborhood,
    [data?.city, data?.state].filter(Boolean).join(" - "),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={cn("rounded-xl border border-border bg-card overflow-hidden w-full space-y-3 p-4", className)}>
      {safeCover && safeCover !== safeLogo && (
        <div className="w-full aspect-video rounded-lg overflow-hidden bg-muted border border-border/50">
          <img
            src={safeCover}
            alt={data.name}
            className="w-full h-full object-cover"
            loading="lazy"
            onError={(e) => {
              (e.currentTarget as HTMLElement).style.display = "none";
            }}
          />
        </div>
      )}

      <div className="flex items-start gap-3">
        {safeLogo ? (
          <img
            src={safeLogo}
            alt={data.name}
            className="size-11 rounded-lg object-cover border border-border shrink-0 bg-muted"
            onError={(e) => {
              (e.currentTarget as HTMLElement).style.display = "none";
            }}
          />
        ) : (
          <div className="size-11 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Building2 className="size-5" />
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-bold text-foreground truncate">{data.name}</h4>
            {data.verified && (
              <Badge variant="secondary" className="text-2xs gap-1">
                <CheckCircle2 className="size-3 text-primary" />
                <span>Verificado</span>
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data.category && (
              <Badge variant="outline" className="text-2xs">
                {data.category}
              </Badge>
            )}
            {typeof data.is_open === "boolean" && (
              <Badge variant={data.is_open ? "secondary" : "outline"} className="text-2xs">
                {data.is_open ? "Aberto agora" : "Fechado"}
              </Badge>
            )}
          </div>
        </div>
      </div>

      {data.description && (
        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
          {data.description}
        </p>
      )}

      <div className="space-y-2 text-xs text-muted-foreground">
        {fullAddress && (
          <p className="flex items-start gap-2">
            <MapPin className="size-4 text-primary shrink-0" />
            <span>{fullAddress}</span>
          </p>
        )}
        {data.working_hours && (
          <p className="flex items-start gap-2">
            <Clock className="size-4 text-primary shrink-0" />
            <span>{data.working_hours}</span>
          </p>
        )}
        {(data.phone || data.whatsapp) && (
          <p className="flex items-center gap-2 font-mono">
            <Phone className="size-4 text-primary shrink-0" />
            <span>{data.phone || data.whatsapp}</span>
          </p>
        )}
      </div>

      {hasCoords && (
        <div className="h-48 w-full rounded-lg overflow-hidden border border-border bg-muted">
          <MapLibreCanvas
            markers={[
              {
                id: data.id || data.name,
                lat: Number(data.lat),
                lng: Number(data.lng),
                title: data.name,
                category: data.category || "Empresa",
              },
            ]}
            selectedMarkerId={data.id || data.name}
            center={{ lat: Number(data.lat), lng: Number(data.lng) }}
            zoom={15}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
        {safeHref && (
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() =>
              onAction?.({
                id: `spotlight-open-${data.id || data.slug || "place"}`,
                label: "Ver Perfil",
                action_type: "open_place",
                payload: {
                  placeId: data.id,
                  slug: data.slug,
                  storeId: data.store_id,
                  href: safeHref,
                },
              })
            }
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>Ver Perfil</span>
            <ArrowRight className="size-4" />
          </Button>
        )}

        {(fullAddress || hasCoords) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            asChild
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-2 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Navigation className="size-4 text-primary" />
              <span>Traçar Rota</span>
            </a>
          </Button>
        )}

        {waUrl && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            asChild
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <a
              href={waUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-2 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MessageCircle className="size-4 text-success" />
              <span>WhatsApp</span>
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
