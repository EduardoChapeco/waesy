import * as React from "react";
import { MapPin, Navigation, Clock, Phone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface LocationMapCardProps {
 title?: string;
 subtitle?: string;
 address?: string;
 cityState?: string;
 zipCode?: string;
 phone?: string;
 workingHours?: string;
 googleMapsUrl?: string;
}

const IMAGE_URL_EXT_RE = /\.(png|jpe?g|webp|avif|gif|svg)(\?.*)?$/i;

function isRenderableMapImageUrl(url: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("data:image/")) return true;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://") || trimmed.startsWith("/")) {
    return IMAGE_URL_EXT_RE.test(trimmed) || trimmed.includes("staticmap");
  }
  return false;
}

export function LocationMapCardSection({
 title = "",
 subtitle = "",
 address = "",
 cityState = "",
 zipCode = "",
 phone = "",
 workingHours = "",
 googleMapsUrl = "",
}: LocationMapCardProps) {
 if (!address && !cityState && !phone && !workingHours && !googleMapsUrl) return null;
 return (
 <section className="py-12 bg-background w-full">
 <div className="max-w-6xl mx-auto px-4 sm:px-6">
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center rounded-lg border border-border/80 bg-card p-6 sm:p-10 shadow-2xs">
 <div className="lg:col-span-6 space-y-5">
 <div className="space-y-2">
 <Badge variant="outline" className="text-2xs font-mono text-muted-foreground border-border/80">
 Localização
 </Badge>
 <h2 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">{title}</h2>
 {subtitle && <p className="text-xs sm:text-sm text-muted-foreground">{subtitle}</p>}
 </div>

 <div className="space-y-3 text-xs">
 <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/40 border border-border/60">
 <MapPin className="size-4 text-primary shrink-0 mt-1" />
 <div>
 <span className="font-bold text-foreground block text-sm">{address}</span>
 {(cityState || zipCode) && <span className="text-muted-foreground">{[cityState, zipCode].filter(Boolean).join(" • ")}</span>}
 </div>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="p-4 rounded-lg bg-muted/40 border border-border/60 flex items-center gap-3">
 <Clock className="size-4 text-primary shrink-0" />
 <div>
 <span className="text-2xs text-muted-foreground block font-mono">Horário</span>
 <span className="font-semibold text-foreground">{workingHours}</span>
 </div>
 </div>

 <div className="p-4 rounded-lg bg-muted/40 border border-border/60 flex items-center gap-3">
 <Phone className="size-4 text-primary shrink-0" />
 <div>
 <span className="text-2xs text-muted-foreground block font-mono">Telefone</span>
 <span className="font-semibold text-foreground font-mono">{phone}</span>
 </div>
 </div>
 </div>
 </div>

 <div className="pt-2">
 <Button
 type="button"
 size="lg"
 onClick={() => {
   if (googleMapsUrl) window.open(googleMapsUrl, "_blank", "noopener,noreferrer");
 }}
 disabled={!googleMapsUrl}
 className="rounded-lg font-bold text-xs bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs cursor-pointer gap-2 h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-ring"
 >
 <Navigation className="size-4" />
 <span>Abrir no Google Maps</span>
 </Button>
 </div>
 </div>

 <div className="lg:col-span-6 rounded-lg overflow-hidden aspect-4/3 bg-muted border border-border relative flex items-center justify-center">
 {isRenderableMapImageUrl(googleMapsUrl) ? (
   <img src={googleMapsUrl} alt="Mapa de localização" className="size-full object-cover" />
 ) : null}
 <div className="absolute inset-0 bg-muted/60 flex items-center justify-center p-4">
 <div className="p-4 rounded-lg bg-card border border-border flex items-center gap-3">
 <div className="size-10 rounded-lg bg-muted border border-border flex items-center justify-center text-primary shrink-0">
 <MapPin className="size-5" />
 </div>
 <div className="min-w-0">
 <p className="font-bold text-xs text-foreground break-words">{address || title}</p>
 {cityState && <p className="text-2xs text-muted-foreground break-words">{cityState}</p>}
 </div>
 </div>
 </div>
 </div>
 </div>
 </div>
 </section>
 );
}
