import React, { useState } from "react";
import { ShieldAlert, X } from "lucide-react";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingAlertModalItem {
  title: string;
  imageUrl?: string | null;
}

export interface LandingAlertModalData {
  enabled?: boolean;
  iconUrl?: string | null;
  title: string;
  subtitle?: string;
  items: LandingAlertModalItem[];
}

export interface LandingAlertModalProps {
  id?: string;
  data: LandingAlertModalData;
  styling?: OmniBlockStyling;
  isEditing?: boolean;
  className?: string;
}

export const LandingAlertModal: React.FC<LandingAlertModalProps> = ({
  id,
  data,
  styling,
  isEditing = false,
  className = "",
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const [dismissed, setDismissed] = useState(false);
  const items = Array.isArray(data?.items) ? data.items : [];

  if (data?.enabled === false && !isEditing) return null;
  if (dismissed && !isEditing) return null;

  const cardContent = (
    <div className="w-full max-w-md rounded-2xl border border-border bg-card text-card-foreground p-6 space-y-5 relative">
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Fechar aviso"
        className="absolute right-3 top-3 size-11 min-h-11 min-w-11 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" />
      </button>

      <div className="flex flex-col items-center text-center space-y-2 pt-2">
        <div className="size-16 rounded-2xl bg-muted/40 flex items-center justify-center overflow-hidden p-2">
          {data?.iconUrl ? (
            <img src={data.iconUrl} alt={data.title} className="size-full object-contain" />
          ) : (
            <ShieldAlert className="size-8 text-primary" />
          )}
        </div>
        <h3 className="text-base sm:text-lg font-bold text-foreground">
          {data?.title || "Cuidado com possíveis golpes!"}
        </h3>
        {data?.subtitle && (
          <p className="text-xs text-muted-foreground leading-relaxed">{data.subtitle}</p>
        )}
      </div>

      {items.length === 0 ? (
        <p className="text-center text-xs text-muted-foreground">Nenhuma recomendação cadastrada.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-center gap-3 p-3 bg-background">
              <div className="size-9 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center overflow-hidden p-1">
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt={item.title} className="size-full object-contain" />
                ) : (
                  <ShieldAlert className="size-4" />
                )}
              </div>
              <span className="text-xs text-foreground leading-snug">{item.title}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  if (isEditing) {
    return (
      <section
        id={id}
        style={sectionStyle.style}
        className={cn("w-full py-8 px-4 bg-muted/30 flex justify-center", sectionStyle.className, className)}
      >
        {cardContent}
      </section>
    );
  }

  return (
    <div
      id={id}
      role="dialog"
      aria-modal="true"
      aria-label={data?.title || "Aviso importante"}
      className="fixed inset-0 z-50 bg-foreground/60 backdrop-blur-xs flex items-center justify-center p-4 pt-safe-modal pb-safe"
    >
      {cardContent}
    </div>
  );
};
