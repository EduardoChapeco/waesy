import React from "react";
import { Calendar, Check, MapPin, ShieldCheck } from "lucide-react";

export interface ProposalCardBrandKit {
  primary?: string | null;
  secondary?: string | null;
  accent?: string | null;
  background?: string | null;
  text?: string | null;
  font_heading?: string | null;
  font_body?: string | null;
  logo_url?: string | null;
}

export interface ProposalCardTemplateProps {
  id?: string;
  agencyName: string;
  agencyLogoUrl?: string | null;
  brandKit?: ProposalCardBrandKit | null;
  title: string;
  destination: string;
  clientName?: string | null;
  coverImageUrl?: string | null;
  departureDate?: string | null;
  returnDate?: string | null;
  priceFormatted: string;
  installmentText?: string | null;
  highlights?: string[];
  proposalUrl?: string | null;
}

export function ProposalCardTemplate({
  id = "waesy-proposal-card-artboard",
  agencyName,
  agencyLogoUrl,
  brandKit,
  title,
  destination,
  clientName,
  coverImageUrl,
  departureDate,
  returnDate,
  priceFormatted,
  installmentText,
  highlights = [],
  proposalUrl,
}: ProposalCardTemplateProps) {
  const effectiveLogo = brandKit?.logo_url || agencyLogoUrl || null;
  const primaryColor = brandKit?.primary || undefined;
  const accentColor = brandKit?.accent || primaryColor || undefined;
  const headingFont = brandKit?.font_heading || undefined;
  const bodyFont = brandKit?.font_body || undefined;

  return (
    <div
      id={id}
      className="w-full max-w-md mx-auto rounded-2xl overflow-hidden bg-card text-card-foreground border border-border/60"
      style={{
        fontFamily: bodyFont,
        ...(primaryColor ? ({ "--brand-primary": primaryColor } as React.CSSProperties) : {}),
      }}
    >
      {/* Mídia de Destino (sem fallback sintético caso ausente) */}
      {coverImageUrl ? (
        <div className="relative aspect-video w-full overflow-hidden bg-muted">
          <img
            src={coverImageUrl}
            alt={destination || title}
            crossOrigin="anonymous"
            className="w-full h-full object-cover"
          />
          <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-background/95 px-3 py-1 text-xs font-semibold text-foreground">
              <MapPin className="size-3.5 text-primary shrink-0" style={primaryColor ? { color: primaryColor } : undefined} />
              <span>{destination}</span>
            </span>
          </div>
        </div>
      ) : (
        <div
          className="px-6 pt-5 pb-3 border-b border-border/40 flex items-center justify-between gap-2 bg-muted/30"
          style={primaryColor ? { borderBottomColor: `${primaryColor}33` } : undefined}
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
            <MapPin className="size-4 text-primary shrink-0" style={primaryColor ? { color: primaryColor } : undefined} />
            <span>{destination || "Roteiro Personalizado"}</span>
          </span>
        </div>
      )}

      {/* Conteúdo Principal */}
      <div className="p-6 space-y-5">
        {/* Identidade da Agência */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {effectiveLogo ? (
              <img
                src={effectiveLogo}
                alt={agencyName}
                crossOrigin="anonymous"
                className="h-9 w-auto max-w-24 object-contain shrink-0 rounded-md"
              />
            ) : (
              <div
                className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center text-sm font-bold shrink-0"
                style={primaryColor ? { backgroundColor: `${primaryColor}1A`, color: primaryColor } : undefined}
              >
                {(agencyName || "W").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground truncate">{agencyName || "Agência Oficial"}</p>
              {clientName && (
                <p className="text-xs text-muted-foreground truncate">Para {clientName}</p>
              )}
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground shrink-0">
            <ShieldCheck className="size-3.5 text-primary" style={primaryColor ? { color: primaryColor } : undefined} />
            <span>Proposta</span>
          </span>
        </div>

        {/* Título & Datas */}
        <div className="space-y-2">
          <h2
            className="text-xl font-semibold tracking-tight text-foreground leading-snug"
            style={headingFont ? { fontFamily: headingFont } : undefined}
          >
            {title}
          </h2>
          {(departureDate || returnDate) && (
            <p className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Calendar className="size-3.5 shrink-0" />
              <span>
                {departureDate || ""}
                {returnDate ? ` até ${returnDate}` : ""}
              </span>
            </p>
          )}
        </div>

        {/* Destaques do Roteiro */}
        {highlights.length > 0 && (
          <ul className="space-y-2 border-t border-border/40 pt-4">
            {highlights.slice(0, 4).map((item, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-foreground/90">
                <Check
                  className="size-4 text-primary shrink-0 mt-1"
                  style={accentColor ? { color: accentColor } : undefined}
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}

        {/* Investimento & CTA */}
        <div className="pt-4 border-t border-border/40 flex items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Investimento</p>
            <p
              className="text-2xl font-bold tracking-tight text-foreground"
              style={primaryColor ? { color: primaryColor } : undefined}
            >
              {priceFormatted}
            </p>
            {installmentText && (
              <p className="text-xs text-muted-foreground">{installmentText}</p>
            )}
          </div>
          {proposalUrl && (
            <div
              className="h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-semibold inline-flex items-center justify-center shrink-0"
              style={primaryColor ? { backgroundColor: primaryColor } : undefined}
            >
              Ver Proposta
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
