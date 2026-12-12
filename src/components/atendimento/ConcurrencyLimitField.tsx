import React, { useEffect, useState } from "react";
import { Infinity as InfinityIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CONCURRENCY_LIMIT_PRESETS,
  DEFAULT_CONCURRENCY_LIMIT,
  MAX_FINITE_CONCURRENCY_LIMIT,
  type ConcurrencyLimitValue,
} from "@/lib/atendimento/concurrency-limits";
import { cn } from "@/lib/utils";

export interface ConcurrencyLimitFieldProps {
  id: string;
  label: string;
  value: ConcurrencyLimitValue;
  onChange: (next: ConcurrencyLimitValue) => void;
  defaultFiniteValue?: number;
  disabled?: boolean;
  showPresets?: boolean;
  className?: string;
}

export function ConcurrencyLimitField({
  id,
  label,
  value,
  onChange,
  defaultFiniteValue = DEFAULT_CONCURRENCY_LIMIT,
  disabled = false,
  showPresets = true,
  className,
}: ConcurrencyLimitFieldProps) {
  const isUnlimited = value === null;
  const [lastFiniteValue, setLastFiniteValue] = useState<number>(
    typeof value === "number" && value >= 1 ? value : defaultFiniteValue,
  );
  const [draftInput, setDraftInput] = useState<string>(
    typeof value === "number" && value >= 1 ? String(value) : String(defaultFiniteValue),
  );

  useEffect(() => {
    if (typeof value === "number" && Number.isFinite(value) && value >= 1) {
      setLastFiniteValue(value);
      setDraftInput(String(value));
    }
  }, [value]);

  const handleSelectUnlimited = () => {
    if (disabled) return;
    onChange(null);
  };

  const handleSelectFixed = () => {
    if (disabled) return;
    const restored = Math.max(1, Math.min(MAX_FINITE_CONCURRENCY_LIMIT, lastFiniteValue || defaultFiniteValue));
    setDraftInput(String(restored));
    onChange(restored);
  };

  const handleInputChange = (raw: string) => {
    setDraftInput(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed >= 1) {
      const clamped = Math.min(MAX_FINITE_CONCURRENCY_LIMIT, Math.floor(parsed));
      setLastFiniteValue(clamped);
      onChange(clamped);
    }
  };

  const handleInputBlur = () => {
    if (isUnlimited) return;
    const parsed = Number(draftInput.trim());
    const resolved =
      Number.isFinite(parsed) && parsed >= 1
        ? Math.min(MAX_FINITE_CONCURRENCY_LIMIT, Math.floor(parsed))
        : lastFiniteValue || defaultFiniteValue;
    setLastFiniteValue(resolved);
    setDraftInput(String(resolved));
    onChange(resolved);
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={isUnlimited ? undefined : id} className="text-xs font-medium text-foreground">
          {label}
        </Label>
        <div
          role="group"
          aria-label={`Modo de ${label}`}
          className="inline-flex items-center rounded-lg border border-border/60 bg-muted/40 p-1 gap-1"
        >
          <button
            type="button"
            disabled={disabled}
            aria-pressed={isUnlimited}
            onClick={handleSelectUnlimited}
            className={cn(
              "inline-flex items-center gap-1 h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isUnlimited
                ? "bg-background text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <InfinityIcon className="size-4 shrink-0" />
            <span>Ilimitado</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={!isUnlimited}
            onClick={handleSelectFixed}
            className={cn(
              "inline-flex items-center h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              !isUnlimited
                ? "bg-background text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span>Limite fixo</span>
          </button>
        </div>
      </div>

      {isUnlimited ? (
        <p className="text-xs text-muted-foreground py-1">
          Sem teto simultâneo — recebe atribuições da fila continuamente.
        </p>
      ) : (
        <div className="space-y-2">
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_FINITE_CONCURRENCY_LIMIT}
            disabled={disabled}
            value={draftInput}
            onChange={(e) => handleInputChange(e.target.value)}
            onBlur={handleInputBlur}
            className="h-11 min-h-11 text-xs font-mono"
          />
          {showPresets && (
            <div className="flex flex-wrap items-center gap-1">
              {CONCURRENCY_LIMIT_PRESETS.map((preset) => {
                const active = value === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setLastFiniteValue(preset);
                      setDraftInput(String(preset));
                      onChange(preset);
                    }}
                    className={cn(
                      "h-11 min-h-11 sm:h-8 sm:min-h-8 px-2 rounded-md border text-xs font-mono transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary/10 text-primary font-semibold"
                        : "border-border/60 bg-background text-muted-foreground hover:text-foreground hover:bg-muted/40",
                    )}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
