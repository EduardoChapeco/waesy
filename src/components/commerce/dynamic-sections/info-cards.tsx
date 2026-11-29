import * as React from "react";
import { TrustBadges, type TrustBadgeItem } from "./trust-badges";
import type { OmniBlockStyling } from "@/types/omni-builder";

interface InfoCardsProps {
  title?: string;
  subtitle?: string;
  layout?: "grid" | "carousel" | "marquee" | "mosaic" | "list";
  desktopColumns?: number;
  showVerifiedCnpj?: boolean;
  showVerifiedWaesy?: boolean;
  cards?: TrustBadgeItem[];
  badges?: TrustBadgeItem[];
  storeData?: Record<string, any> | null;
  content?: {
    title?: string;
    subtitle?: string;
    layout?: "grid" | "carousel" | "marquee" | "mosaic" | "list";
    desktopColumns?: number;
    showVerifiedCnpj?: boolean;
    showVerifiedWaesy?: boolean;
    cards?: TrustBadgeItem[];
    badges?: TrustBadgeItem[];
  };
  design_tokens?: Partial<OmniBlockStyling> & { className?: string };
}

export function InfoCards({
  title,
  subtitle,
  layout,
  desktopColumns,
  showVerifiedCnpj,
  showVerifiedWaesy,
  cards,
  badges,
  storeData,
  content,
  design_tokens,
}: InfoCardsProps) {
  return (
    <TrustBadges
      title={title ?? content?.title}
      subtitle={subtitle ?? content?.subtitle}
      layout={layout ?? content?.layout}
      desktopColumns={desktopColumns ?? content?.desktopColumns}
      showVerifiedCnpj={showVerifiedCnpj ?? content?.showVerifiedCnpj}
      showVerifiedWaesy={showVerifiedWaesy ?? content?.showVerifiedWaesy}
      badges={badges ?? content?.badges ?? cards ?? content?.cards ?? []}
      storeData={storeData}
      design_tokens={design_tokens}
    />
  );
}
