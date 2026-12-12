import React from "react";
import { useEffectiveViewport } from "@/design-system/vitrine/viewport-context";
import { cn } from "@/lib/utils";
import type { OmniBlockStyling } from "../types";
import { getSectionStyle } from "../utils";

export interface LandingProcessStepItem {
  title: string;
  description?: string;
  imageUrl?: string | null;
}

export interface LandingProcessTimelineData {
  title: string;
  subtitle?: string;
  steps: LandingProcessStepItem[];
}

export interface LandingProcessTimelineProps {
  id?: string;
  data: LandingProcessTimelineData;
  styling?: OmniBlockStyling;
  className?: string;
}

export const LandingProcessTimeline: React.FC<LandingProcessTimelineProps> = ({
  id,
  data,
  styling,
  className = "",
}) => {
  const { isMobile } = useEffectiveViewport();
  const sectionStyle = getSectionStyle(styling, isMobile);
  const steps = Array.isArray(data?.steps) ? data.steps : [];

  return (
    <section
      id={id}
      style={sectionStyle.style}
      className={cn("w-full py-12 sm:py-16 bg-background", sectionStyle.className, className)}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="mx-auto h-1 w-8 rounded-full bg-primary" aria-hidden="true" />
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            {data?.title || "Veja como é o processo"}
          </h2>
          {data?.subtitle && (
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              {data.subtitle}
            </p>
          )}
        </div>

        {steps.length === 0 ? (
          <p className="text-center text-xs text-muted-foreground">Nenhuma etapa configurada.</p>
        ) : isMobile ? (
          <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-primary/30">
            {steps.map((step, idx) => (
              <div key={idx} className="relative flex items-start gap-4">
                <span
                  className="absolute -left-5 top-1.5 size-3.5 rounded-full bg-primary ring-4 ring-background"
                  aria-hidden="true"
                />
                {step.imageUrl && (
                  <div className="size-12 shrink-0 rounded-xl bg-muted/40 p-1 flex items-center justify-center">
                    <img src={step.imageUrl} alt={step.title} className="size-full object-contain" />
                  </div>
                )}
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-foreground">{step.title}</h3>
                  {step.description && (
                    <p className="text-xs text-muted-foreground leading-relaxed">{step.description}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="relative">
            <div
              className="hidden lg:block absolute left-8 right-8 top-24 h-0.5 bg-primary/40"
              aria-hidden="true"
            />
            <div
              className={cn(
                "grid gap-6",
                steps.length <= 3
                  ? "grid-cols-1 md:grid-cols-3"
                  : steps.length === 4
                    ? "grid-cols-1 md:grid-cols-4"
                    : "grid-cols-1 md:grid-cols-3 lg:grid-cols-5",
              )}
            >
              {steps.map((step, idx) => (
                <div key={idx} className="relative flex flex-col items-center text-center space-y-4">
                  <div className="h-20 w-24 rounded-full bg-muted/40 flex items-center justify-center p-2">
                    {step.imageUrl ? (
                      <img src={step.imageUrl} alt={step.title} className="size-full object-contain" />
                    ) : (
                      <span className="text-lg font-bold text-primary">{idx + 1}</span>
                    )}
                  </div>
                  <div className="size-3.5 rounded-full bg-primary ring-4 ring-background relative z-10" aria-hidden="true" />
                  <div className="space-y-1 px-1">
                    <h3 className="text-sm font-bold text-foreground">{step.title}</h3>
                    {step.description && (
                      <p className="text-xs text-muted-foreground leading-relaxed">{step.description}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
