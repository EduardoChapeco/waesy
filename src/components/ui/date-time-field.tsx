import * as React from "react";
import { forwardRef, useEffect, useMemo, useState } from "react";
import { Calendar as CalendarIcon, Clock } from "lucide-react";
import { ptBR } from "date-fns/locale/pt-BR";
import { Input, type InputProps } from "./input";
import { Calendar } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { cn } from "@/lib/utils";

/**
 * Converte ISO `YYYY-MM-DD` para exibição brasileira `DD/MM/AAAA`.
 */
export function formatIsoDateToBr(iso?: string | null): string {
  if (!iso) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return "";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Valida e converte entrada livre (`DD/MM/AAAA` ou `YYYY-MM-DD`) para ISO `YYYY-MM-DD`.
 * Retorna `null` se incompleta ou calendário inválido (ex: 31/02/2026).
 */
export function parseBrOrIsoDateToIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  const digitsMatch = /^(\d{2})(\d{2})(\d{4})$/.exec(trimmed);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (brMatch) {
    day = Number(brMatch[1]);
    month = Number(brMatch[2]);
    year = Number(brMatch[3]);
  } else if (digitsMatch) {
    day = Number(digitsMatch[1]);
    month = Number(digitsMatch[2]);
    year = Number(digitsMatch[3]);
  } else {
    return null;
  }

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const probe = new Date(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function maskBrDateTyping(raw: string): string {
  // Permite colar ISO diretamente sem destruir antes do parse
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(raw.trim())) {
    const parsed = parseBrOrIsoDateToIso(raw);
    if (parsed) return formatIsoDateToBr(parsed);
  }
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function isoToLocalDate(iso?: string | null): Date | undefined {
  const parsed = iso ? parseBrOrIsoDateToIso(iso) : null;
  if (!parsed) return undefined;
  const [y, m, d] = parsed.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function localDateToIso(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Formata entrada livre de horário para `HH:MM` ou retorna `null` se inválido.
 */
export function parseTimeToHHMM(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  const digits = !match && /^\d{4}$/.test(trimmed) ? [trimmed, trimmed.slice(0, 2), trimmed.slice(2, 4)] : null;
  const resolved = match ?? digits;
  if (!resolved) return null;

  const hh = Number(resolved[1]);
  const mm = Number(resolved[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function maskTimeTyping(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

export function splitIsoDateTime(iso?: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}:\d{2}))?/.exec(iso.trim());
  if (!match) return { date: "", time: "" };
  return { date: match[1], time: match[2] ?? "" };
}

export function combineIsoDateTime(dateIso: string, timeHHMM: string): string {
  if (!dateIso) return "";
  const time = parseTimeToHHMM(timeHHMM) ?? "00:00";
  return `${dateIso}T${time}`;
}

const TIME_SLOTS = Array.from({ length: 48 }, (_, idx) => {
  const hh = String(Math.floor(idx / 2)).padStart(2, "0");
  const mm = idx % 2 === 0 ? "00" : "30";
  return `${hh}:${mm}`;
});

export interface DateFieldProps
  extends Omit<InputProps, "value" | "onChange" | "type"> {
  value?: string | null;
  onChange?: (isoDate: string) => void;
  min?: string;
  max?: string;
  compact?: boolean;
}

/**
 * DateField
 * Primitivo canônico Apple HIG para datas (`YYYY-MM-DD`):
 * - Digitação livre em `DD/MM/AAAA` ou colagem ISO sem travamento de cursor.
 * - Ícone de calendário clicável (44x44px) que abre `Calendar` pt-BR.
 */
export const DateField = forwardRef<HTMLInputElement, DateFieldProps>(
  (
    {
      className,
      value = "",
      onChange,
      min,
      max,
      compact = false,
      disabled,
      placeholder = "DD/MM/AAAA",
      onBlur,
      onFocus,
      ...props
    },
    ref
  ) => {
    const [open, setOpen] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    const [draft, setDraft] = useState(() => formatIsoDateToBr(value));

    useEffect(() => {
      if (isFocused) return;
      setDraft(formatIsoDateToBr(value));
    }, [value, isFocused]);

    const selectedDate = useMemo(() => isoToLocalDate(value), [value]);
    const minDate = useMemo(() => isoToLocalDate(min), [min]);
    const maxDate = useMemo(() => isoToLocalDate(max), [max]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const nextRaw = e.target.value;
      const masked = maskBrDateTyping(nextRaw);
      setDraft(masked);

      if (!masked.trim()) {
        onChange?.("");
        return;
      }

      const iso = parseBrOrIsoDateToIso(masked);
      if (iso) {
        if (min && iso < min) return;
        if (max && iso > max) return;
        onChange?.(iso);
      }
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      setIsFocused(false);
      const iso = parseBrOrIsoDateToIso(draft);
      if (!draft.trim()) {
        setDraft("");
        if (value) onChange?.("");
      } else if (iso) {
        let clamped = iso;
        if (min && clamped < min) clamped = min;
        if (max && clamped > max) clamped = max;
        setDraft(formatIsoDateToBr(clamped));
        if (clamped !== value) onChange?.(clamped);
      } else {
        setDraft(formatIsoDateToBr(value));
      }
      onBlur?.(e);
    };

    return (
      <Popover open={open} onOpenChange={setOpen}>
        <div className="relative flex w-full items-center">
          <Input
            ref={ref}
            type="text"
            inputMode="numeric"
            disabled={disabled}
            value={draft}
            placeholder={placeholder}
            onFocus={(e) => {
              setIsFocused(true);
              onFocus?.(e);
            }}
            onChange={handleChange}
            onBlur={handleBlur}
            className={cn(compact ? "h-9 min-h-9 pr-10 text-xs" : "pr-12", className)}
            {...props}
          />
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              aria-label="Abrir calendário"
              className={cn(
                "absolute right-0 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-r-lg",
                compact ? "h-9 w-9 min-h-9" : "h-11 w-11 min-h-11",
                "text-muted-foreground transition-colors hover:text-foreground",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0",
                "disabled:pointer-events-none disabled:opacity-50"
              )}
            >
              <CalendarIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </PopoverTrigger>
        </div>
        <PopoverContent className="w-auto p-0" align="end">
          <Calendar
            mode="single"
            locale={ptBR}
            selected={selectedDate}
            defaultMonth={selectedDate ?? minDate}
            disabled={(date) => {
              const iso = localDateToIso(date);
              if (min && iso < min) return true;
              if (max && iso > max) return true;
              return false;
            }}
            onSelect={(date) => {
              if (!date) return;
              const iso = localDateToIso(date);
              setDraft(formatIsoDateToBr(iso));
              onChange?.(iso);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    );
  }
);
DateField.displayName = "DateField";

export interface TimeFieldProps
  extends Omit<InputProps, "value" | "onChange" | "type"> {
  value?: string | null;
  onChange?: (hhmm: string) => void;
  compact?: boolean;
}

/**
 * TimeField
 * Primitivo canônico Apple HIG para horários (`HH:MM`):
 * - Digitação livre `HH:MM` sem salto de cursor.
 * - Ícone de relógio clicável (44x44px) que abre seletor rápido de horários.
 */
export const TimeField = forwardRef<HTMLInputElement, TimeFieldProps>(
  (
    {
      className,
      value = "",
      onChange,
      compact = false,
      disabled,
      placeholder = "HH:MM",
      onBlur,
      onFocus,
      ...props
    },
    ref
  ) => {
    const [open, setOpen] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    const [draft, setDraft] = useState(() => parseTimeToHHMM(value || "") ?? "");

    useEffect(() => {
      if (isFocused) return;
      setDraft(parseTimeToHHMM(value || "") ?? "");
    }, [value, isFocused]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const masked = maskTimeTyping(e.target.value);
      setDraft(masked);

      if (!masked.trim()) {
        onChange?.("");
        return;
      }

      const parsed = parseTimeToHHMM(masked);
      if (parsed) {
        onChange?.(parsed);
      }
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      setIsFocused(false);
      if (!draft.trim()) {
        setDraft("");
        if (value) onChange?.("");
      } else {
        const parsed = parseTimeToHHMM(draft);
        if (parsed) {
          setDraft(parsed);
          if (parsed !== value) onChange?.(parsed);
        } else {
          setDraft(parseTimeToHHMM(value || "") ?? "");
        }
      }
      onBlur?.(e);
    };

    return (
      <Popover open={open} onOpenChange={setOpen}>
        <div className="relative flex w-full items-center">
          <Input
            ref={ref}
            type="text"
            inputMode="numeric"
            disabled={disabled}
            value={draft}
            placeholder={placeholder}
            onFocus={(e) => {
              setIsFocused(true);
              onFocus?.(e);
            }}
            onChange={handleChange}
            onBlur={handleBlur}
            className={cn(compact ? "h-9 min-h-9 pr-10 text-xs" : "pr-12", className)}
            {...props}
          />
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              aria-label="Selecionar horário"
              className={cn(
                "absolute right-0 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-r-lg",
                compact ? "h-9 w-9 min-h-9" : "h-11 w-11 min-h-11",
                "text-muted-foreground transition-colors hover:text-foreground",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0",
                "disabled:pointer-events-none disabled:opacity-50"
              )}
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
            </button>
          </PopoverTrigger>
        </div>
        <PopoverContent className="w-56 p-2" align="end">
          <div className="max-h-64 overflow-y-auto grid grid-cols-2 gap-1">
            {TIME_SLOTS.map((slot) => {
              const active = slot === parseTimeToHHMM(value || "");
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => {
                    setDraft(slot);
                    onChange?.(slot);
                    setOpen(false);
                  }}
                  className={cn(
                    "h-11 min-h-11 rounded-md text-xs font-medium transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-accent hover:text-accent-foreground text-foreground"
                  )}
                >
                  {slot}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
    );
  }
);
TimeField.displayName = "TimeField";

export interface DateTimeFieldProps
  extends Omit<InputProps, "value" | "onChange" | "type"> {
  value?: string | null;
  onChange?: (isoDateTime: string) => void;
  min?: string;
  max?: string;
  compact?: boolean;
}

/**
 * DateTimeField
 * Primitivo canônico Apple HIG para data e hora (`YYYY-MM-DDTHH:MM`):
 * - Digitação livre `DD/MM/AAAA HH:MM` ou colagem ISO.
 * - Ícone de calendário clicável (44x44px) que abre `Calendar` pt-BR + grade de horários.
 */
export const DateTimeField = forwardRef<HTMLInputElement, DateTimeFieldProps>(
  (
    {
      className,
      value = "",
      onChange,
      min,
      max,
      compact = false,
      disabled,
      placeholder = "DD/MM/AAAA HH:MM",
      onBlur,
      onFocus,
      ...props
    },
    ref
  ) => {
    const [open, setOpen] = useState(false);
    const [isFocused, setIsFocused] = useState(false);

    const formatPartsToDisplay = (isoStr?: string | null) => {
      const { date, time } = splitIsoDateTime(isoStr);
      if (!date) return "";
      const br = formatIsoDateToBr(date);
      return time ? `${br} ${time}` : br;
    };

    const [draft, setDraft] = useState(() => formatPartsToDisplay(value));

    useEffect(() => {
      if (isFocused) return;
      setDraft(formatPartsToDisplay(value));
    }, [value, isFocused]);

    const { date: currentIsoDate, time: currentTime } = splitIsoDateTime(value);
    const selectedDate = useMemo(() => isoToLocalDate(currentIsoDate), [currentIsoDate]);

    const parseDraftDateTime = (raw: string): string | null => {
      const trimmed = raw.trim();
      if (!trimmed) return "";
      // ISO direct paste
      const isoMatch = /^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})/.exec(trimmed);
      if (isoMatch) {
        const d = parseBrOrIsoDateToIso(isoMatch[1]);
        const t = parseTimeToHHMM(isoMatch[2]);
        if (d && t) return combineIsoDateTime(d, t);
      }
      const parts = trimmed.split(/\s+/);
      const d = parseBrOrIsoDateToIso(parts[0] || "");
      if (!d) return null;
      const t = parts[1] ? parseTimeToHHMM(parts[1]) : "00:00";
      if (!t) return null;
      return combineIsoDateTime(d, t);
    };

    const maskDateTimeTyping = (raw: string): string => {
      if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(raw.trim())) {
        return formatPartsToDisplay(raw.trim());
      }
      const digits = raw.replace(/\D/g, "").slice(0, 12);
      if (digits.length <= 2) return digits;
      if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
      if (digits.length <= 8) return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
      if (digits.length <= 10) {
        return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)} ${digits.slice(8)}`;
      }
      return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)} ${digits.slice(8, 10)}:${digits.slice(10)}`;
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const masked = maskDateTimeTyping(e.target.value);
      setDraft(masked);
      if (!masked.trim()) {
        onChange?.("");
        return;
      }
      const parsed = parseDraftDateTime(masked);
      if (parsed && masked.length >= 16) {
        onChange?.(parsed);
      }
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      setIsFocused(false);
      if (!draft.trim()) {
        setDraft("");
        if (value) onChange?.("");
      } else {
        const parsed = parseDraftDateTime(draft);
        if (parsed) {
          setDraft(formatPartsToDisplay(parsed));
          if (parsed !== value) onChange?.(parsed);
        } else {
          setDraft(formatPartsToDisplay(value));
        }
      }
      onBlur?.(e);
    };

    const minDateOnly = min ? min.slice(0, 10) : undefined;
    const maxDateOnly = max ? max.slice(0, 10) : undefined;

    return (
      <Popover open={open} onOpenChange={setOpen}>
        <div className="relative flex w-full items-center">
          <Input
            ref={ref}
            type="text"
            inputMode="numeric"
            disabled={disabled}
            value={draft}
            placeholder={placeholder}
            onFocus={(e) => {
              setIsFocused(true);
              onFocus?.(e);
            }}
            onChange={handleChange}
            onBlur={handleBlur}
            className={cn(compact ? "h-9 min-h-9 pr-10 text-xs" : "pr-12", className)}
            {...props}
          />
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              aria-label="Selecionar data e horário"
              className={cn(
                "absolute right-0 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-r-lg",
                compact ? "h-9 w-9 min-h-9" : "h-11 w-11 min-h-11",
                "text-muted-foreground transition-colors hover:text-foreground",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0",
                "disabled:pointer-events-none disabled:opacity-50"
              )}
            >
              <CalendarIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </PopoverTrigger>
        </div>
        <PopoverContent className="w-auto p-0" align="end">
          <div className="flex flex-col sm:flex-row">
            <Calendar
              mode="single"
              locale={ptBR}
              selected={selectedDate}
              defaultMonth={selectedDate}
              disabled={(date) => {
                const iso = localDateToIso(date);
                if (minDateOnly && iso < minDateOnly) return true;
                if (maxDateOnly && iso > maxDateOnly) return true;
                return false;
              }}
              onSelect={(date) => {
                if (!date) return;
                const isoDate = localDateToIso(date);
                const next = combineIsoDateTime(isoDate, currentTime || "09:00");
                setDraft(formatPartsToDisplay(next));
                onChange?.(next);
              }}
            />
            <div className="border-t sm:border-t-0 sm:border-l border-border p-2 w-full sm:w-32 max-h-72 overflow-y-auto flex sm:flex-col gap-1">
              {TIME_SLOTS.map((slot) => {
                const active = slot === currentTime;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => {
                      const datePart = currentIsoDate || localDateToIso(new Date());
                      const next = combineIsoDateTime(datePart, slot);
                      setDraft(formatPartsToDisplay(next));
                      onChange?.(next);
                      setOpen(false);
                    }}
                    className={cn(
                      "h-11 min-h-11 px-3 rounded-md text-xs font-medium shrink-0 transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "hover:bg-accent hover:text-accent-foreground text-foreground"
                    )}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </div>
        </PopoverContent>
      </Popover>
    );
  }
);
DateTimeField.displayName = "DateTimeField";
