import * as React from "react";
import { Award } from "lucide-react";
import { cn } from "@/lib/utils";
import { TrustBadges, type TrustBadgeItem } from "./trust-badges";
import { resolveVerifiedStoreSeals } from "@/lib/builder/media-styling-utils";

interface ReputationBadgesStripProps {
  title?: string;
  subtitle?: string;
  layout?: "grid" | "carousel" | "marquee" | "mosaic" | "list";
  desktopColumns?: number;
  showVerifiedCnpj?: boolean;
  showVerifiedWaesy?: boolean;
  storeData?: Record<string, any> | null;
  content?: {
    title?: string;
    subtitle?: string;
    layout?: "grid" | "carousel" | "marquee" | "mosaic" | "list";
    desktopColumns?: number;
    showVerifiedCnpj?: boolean;
    showVerifiedWaesy?: boolean;
    badges?: Array<
      TrustBadgeItem & {
        provenance_status?: "observed_verified" | "user_reported" | "legacy_unverified";
      }
    >;
  };
  design_tokens?: any;
}

export function ReputationBadgesStrip({
  title,
  subtitle,
  layout,
  desktopColumns,
  showVerifiedCnpj,
  showVerifiedWaesy,
  storeData,
  content,
  design_tokens,
}: ReputationBadgesStripProps) {
  const rawBadges = content?.badges || [];
  const verifiedProvenanceBadges = rawBadges.filter(
    (badge) => badge.provenance_status === "observed_verified" && Boolean(badge.source_url),
  );
  const uploadedLogoBadges = rawBadges.filter(
    (badge) =>
      badge.provenance_status !== "user_reported" &&
      badge.provenance_status !== "legacy_unverified" &&
      Boolean(badge.imageUrl || badge.logoUrl),
  );
  const dbSeals = resolveVerifiedStoreSeals(storeData, {
    showVerifiedCnpj: Boolean(showVerifiedCnpj ?? content?.showVerifiedCnpj),
    showVerifiedWaesy: Boolean(showVerifiedWaesy ?? content?.showVerifiedWaesy),
  });

  if (uploadedLogoBadges.length > 0 || dbSeals.length > 0) {
    const combinedBadges: TrustBadgeItem[] = [
      ...uploadedLogoBadges,
      ...verifiedProvenanceBadges.filter((b) => !uploadedLogoBadges.includes(b)),
    ];
    return (
      <TrustBadges
        title={title ?? content?.title}
        subtitle={subtitle ?? content?.subtitle}
        layout={layout ?? content?.layout}
        desktopColumns={desktopColumns ?? content?.desktopColumns}
        showVerifiedCnpj={Boolean(showVerifiedCnpj ?? content?.showVerifiedCnpj)}
        showVerifiedWaesy={Boolean(showVerifiedWaesy ?? content?.showVerifiedWaesy)}
        badges={combinedBadges}
        storeData={storeData}
        design_tokens={design_tokens}
      />
    );
  }

  return (
    <div className={cn("w-full max-w-5xl mx-auto py-6 px-4", design_tokens?.className)}>
      {verifiedProvenanceBadges.length === 0 ? (
        <p className="rounded-lg border border-border/60 bg-card/60 p-5 text-sm text-muted-foreground">
          Nenhum selo com fonte verificável está conectado. Não há certificação presumida.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {verifiedProvenanceBadges.map((badge, index) => (
            <div key={`${badge.title}-${index}`} className="p-4 rounded-lg border border-border/60 bg-card/60 flex items-start gap-3">
              <div className="size-8 rounded-lg bg-success/10 text-success-strong flex items-center justify-center shrink-0">
                <Award className="size-4" />
              </div>
              <div className="space-y-1">
                <h4 className="font-semibold text-xs text-foreground">{badge.title}</h4>
                <p className="text-2xs text-muted-foreground leading-snug">{badge.desc || badge.description}</p>
                <a className="text-2xs text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" href={badge.source_url} target="_blank" rel="noreferrer">Ver fonte</a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
