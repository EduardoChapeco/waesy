import * as React from "react";
import { cn } from "@/lib/utils";

export interface SegmentedControlOption {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: string;
}

export interface SegmentedControlProps {
  options: SegmentedControlOption[];
  value: string;
  onChange: (value: string) => void;
  size?: "sm" | "default";
  fullWidth?: boolean;
  className?: string;
}

export function SegmentedControl({
  options,
  value,
  onChange,
  size = "default",
  fullWidth = false,
  className,
}: SegmentedControlProps) {
  const isFull = fullWidth || className?.includes("w-full");
  return (
    <div
      role="tablist"
      className={cn(
        "p-1 rounded-lg bg-muted/50 border border-border/70 select-none gap-1",
        isFull ? "flex w-full items-center" : "inline-flex items-center",
        size === "sm" ? "h-11 min-h-11 sm:h-9 sm:min-h-9" : "h-11 min-h-11",
        className
      )}
    >
      {options.map((opt) => {
        const isSelected = opt.id === value;
        return (
          <button
            key={opt.id}
            role="tab"
            type="button"
            aria-selected={isSelected}
            onClick={() => onChange(opt.id)}
            className={cn(
              "h-full items-center justify-center gap-2 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors duration-150 motion-reduce:transition-none cursor-pointer",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isFull ? "flex-1 flex" : "inline-flex",
              isSelected
                ? "bg-background text-foreground font-semibold border border-border/70"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/40 border border-transparent"
            )}
          >
            {opt.icon && <span className="size-3.5 shrink-0 inline-flex items-center justify-center">{opt.icon}</span>}
            <span>{opt.label}</span>
            {opt.badge && (
              <span className="px-2 py-0 h-5 inline-flex items-center rounded-md bg-muted text-2xs font-mono tabular-nums font-medium text-muted-foreground">
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
