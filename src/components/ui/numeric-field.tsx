import * as React from "react";
import { forwardRef, useEffect, useState } from "react";
import { Input, type InputProps } from "./input";
import { cn } from "@/lib/utils";

export interface NumericFieldProps
  extends Omit<InputProps, "value" | "onChange" | "type" | "min" | "max" | "step"> {
  value: number | null | undefined;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  allowDecimal?: boolean;
  precision?: number;
  fallbackValue?: number;
  suffix?: string;
  compact?: boolean;
  onEnter?: () => void;
}

/**
 * Sanitiza o texto digitado preservando edição livre durante a digitação.
 */
export function sanitizeNumericDraft(raw: string, allowDecimal: boolean): string {
  if (!allowDecimal) {
    return raw.replace(/\D/g, "");
  }

  const cleaned = raw.replace(/[^0-9.,]/g, "");
  let seenSeparator = false;
  let result = "";
  for (const ch of cleaned) {
    if (ch === "." || ch === ",") {
      if (seenSeparator) continue;
      seenSeparator = true;
    }
    result += ch;
  }
  return result;
}

/**
 * Faz o parse do rascunho digitado sem aplicar clamping.
 */
export function parseNumericDraft(raw: string, allowDecimal: boolean): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "." || trimmed === ",") return null;
  const normalized = trimmed.replace(",", ".");
  const parsed = allowDecimal ? Number(normalized) : parseInt(normalized, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Resolve, aplica fallback e faz clamping estrito apenas ao finalizar edição (blur).
 */
export function resolveNumericOnBlur(
  raw: string,
  options: {
    min?: number;
    max?: number;
    fallbackValue?: number;
    allowDecimal?: boolean;
    precision?: number;
  }
): number {
  const allowDecimal = Boolean(options.allowDecimal);
  const parsed = parseNumericDraft(raw, allowDecimal);
  const base =
    parsed !== null
      ? parsed
      : options.fallbackValue !== undefined
        ? options.fallbackValue
        : options.min !== undefined
          ? options.min
          : 0;

  let clamped = base;
  if (typeof options.min === "number") {
    clamped = Math.max(options.min, clamped);
  }
  if (typeof options.max === "number") {
    clamped = Math.min(options.max, clamped);
  }

  if (allowDecimal) {
    const p = options.precision ?? 2;
    return Number(clamped.toFixed(p));
  }

  return Math.round(clamped);
}

/**
 * NumericField
 * Primitivo canônico para entradas numéricas e percentuais em todo o ecossistema Waesy.
 * - Permite digitação livre (inclusive apagar tudo ou digitar dígitos intermediários < min).
 * - Aplica clamping e fallback somente no onBlur (ou setas cima/baixo).
 * - Elimina bugs nativos de <input type="number"> (scroll acidental e travamento de cursor).
 */
export const NumericField = forwardRef<HTMLInputElement, NumericFieldProps>(
  (
    {
      className,
      value,
      onChange,
      min,
      max,
      step = 1,
      allowDecimal,
      precision = 2,
      fallbackValue,
      suffix,
      compact = false,
      onEnter,
      onBlur,
      onFocus,
      onKeyDown,
      ...props
    },
    ref
  ) => {
    const isDecimal = allowDecimal ?? (typeof step === "number" && step < 1);
    const [isFocused, setIsFocused] = useState(false);
    const [draftValue, setDraftValue] = useState(() =>
      value === undefined || value === null || Number.isNaN(value) ? "" : String(value)
    );

    useEffect(() => {
      if (isFocused) return;
      setDraftValue(
        value === undefined || value === null || Number.isNaN(value) ? "" : String(value)
      );
    }, [value, isFocused]);

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      setIsFocused(true);
      onFocus?.(e);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const sanitized = sanitizeNumericDraft(e.target.value, isDecimal);
      setDraftValue(sanitized);

      const parsed = parseNumericDraft(sanitized, isDecimal);
      if (parsed === null) return;

      const withinMin = min === undefined || parsed >= min;
      const withinMax = max === undefined || parsed <= max;
      if (withinMin && withinMax) {
        const nextVal = isDecimal ? Number(parsed.toFixed(precision)) : parsed;
        onChange(nextVal);
      }
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      setIsFocused(false);
      const resolved = resolveNumericOnBlur(draftValue, {
        min,
        max,
        fallbackValue,
        allowDecimal: isDecimal,
        precision,
      });
      setDraftValue(String(resolved));
      if (resolved !== value) {
        onChange(resolved);
      }
      onBlur?.(e);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const delta = e.key === "ArrowUp" ? step : -step;
        const current =
          parseNumericDraft(draftValue, isDecimal) ??
          (typeof value === "number" && Number.isFinite(value) ? value : min ?? 0);
        const resolved = resolveNumericOnBlur(String(current + delta), {
          min,
          max,
          fallbackValue,
          allowDecimal: isDecimal,
          precision,
        });
        setDraftValue(String(resolved));
        onChange(resolved);
      } else if (e.key === "Enter" && onEnter) {
        e.preventDefault();
        const resolved = resolveNumericOnBlur(draftValue, {
          min,
          max,
          fallbackValue,
          allowDecimal: isDecimal,
          precision,
        });
        setDraftValue(String(resolved));
        if (resolved !== value) {
          onChange(resolved);
        }
        onEnter();
      }
      onKeyDown?.(e);
    };

    const inputElement = (
      <Input
        ref={ref}
        type="text"
        inputMode={isDecimal ? "decimal" : "numeric"}
        role="spinbutton"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={typeof value === "number" && Number.isFinite(value) ? value : undefined}
        value={draftValue}
        onFocus={handleFocus}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={cn(
          "font-mono",
          compact ? "h-9 min-h-9 px-3 text-xs" : "h-11 min-h-11 text-xs",
          suffix && "pr-8",
          className
        )}
        {...props}
      />
    );

    if (!suffix) {
      return inputElement;
    }

    return (
      <div className="relative inline-flex items-center w-full">
        {inputElement}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-3 text-xs font-mono font-semibold text-muted-foreground select-none"
        >
          {suffix}
        </span>
      </div>
    );
  }
);

NumericField.displayName = "NumericField";
