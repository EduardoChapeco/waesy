import { useState, useRef, useEffect, useCallback } from "react";
import { Search, X, ChevronDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FormInput as Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type SearchableOption = {
  value: string;
  label: string;
  sublabel?: string;
};

type SearchableSelectProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  options?: SearchableOption[];
  /** Async search function: receives query string, returns options */
  onSearch?: (query: string) => Promise<SearchableOption[]>;
  /** Fallback option label/metadata when async results don't currently contain the selected value */
  selectedOptionFallback?: SearchableOption | null;
  loading?: boolean;
  disabled?: boolean;
  error?: string;
  className?: string;
  clearable?: boolean;
  ariaLabel?: string;
};

export function SearchableSelect({
  value,
  onChange,
  placeholder = "Selecione...",
  searchPlaceholder = "Buscar...",
  options,
  onSearch,
  selectedOptionFallback,
  loading = false,
  disabled = false,
  className,
  clearable = true,
  ariaLabel,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [asyncOptions, setAsyncOptions] = useState<SearchableOption[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const allOptions = options ?? asyncOptions;
  const selectedOption =
    allOptions.find((o) => o.value === value) ||
    (selectedOptionFallback && selectedOptionFallback.value === value
      ? selectedOptionFallback
      : undefined);

  // Focus input when opened
  useEffect(() => {
    if (open && inputRef.current) {
      // Pequeno timeout para garantir que o PopoverContent renderizou
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Debounced async search
  const runSearch = useCallback(
    async (q: string) => {
      if (!onSearch) return;
      setSearching(true);
      try {
        const results = await onSearch(q);
        setAsyncOptions(results);
      } catch {
        setAsyncOptions([]);
      } finally {
        setSearching(false);
      }
    },
    [onSearch],
  );

  useEffect(() => {
    if (!open || !onSearch) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => void runSearch(query), query ? 250 : 0);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [open, query, onSearch, runSearch]);

  const normalizeText = (text: string) =>
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

  const normalizedQuery = normalizeText(query.trim());
  const filteredOptions = options
    ? options.filter((o) => {
        if (!normalizedQuery) return true;
        return (
          normalizeText(o.label).includes(normalizedQuery) ||
          (o.sublabel ? normalizeText(o.sublabel).includes(normalizedQuery) : false)
        );
      })
    : asyncOptions;

  function handleSelect(opt: SearchableOption) {
    onChange(opt.value);
    setOpen(false);
    setQuery("");
  }

  function handleClear(e: React.MouseEvent) {
    e.stopPropagation();
    onChange("");
    setQuery("");
  }

  const isLoading = loading || searching;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn(
            "flex w-full h-11 min-h-11 items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-sm font-normal outline-none transition-colors motion-reduce:transition-none",
            "hover:border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            "disabled:cursor-not-allowed disabled:opacity-60",
            open && "border-ring ring-2 ring-ring/20",
            !value && "text-muted-foreground",
            className,
          )}
        >
          <span className="flex-1 truncate text-left">
            {selectedOption ? (
              <span className="flex items-center gap-2">
                <span className="font-medium text-foreground">{selectedOption.label}</span>
                {selectedOption.sublabel && (
                  <span className="text-xs text-muted-foreground">({selectedOption.sublabel})</span>
                )}
              </span>
            ) : (
              placeholder
            )}
          </span>

          <span className="flex shrink-0 items-center gap-1">
            {clearable && value && (
              <span
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    handleClear(e as any);
                  }
                }}
                onClick={handleClear}
                /* design-lint-ignore DL-14 reason:"Gatilho de limpeza compacto embutido em seletor" expiry:"2027-12-31" */
                className="size-7 inline-flex items-center justify-center rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Limpar seleção"
              >
                <X className="h-3.5 w-3.5" />
              </span>
            )}
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none text-muted-foreground" />
            ) : (
              <ChevronDown
                className={cn(
                  "h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none",
                  open && "rotate-180",
                )}
              />
            )}
          </span>
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        /* design-lint-ignore DL-02 reason:"Largura dinâmica ancorada à variável CSS do Radix Popover" expiry:"2027-12-31" */
        className="w-[var(--radix-popover-trigger-width)] p-0 rounded-lg border border-border bg-popover text-popover-foreground shadow-overlay"
      >
        {/* Search input */}
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <Input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="flex-1 border-none bg-transparent focus-visible:ring-0 focus-visible:border-none px-0 h-8"
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="iconSm"
              className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-8 sm:min-w-8 rounded-lg text-muted-foreground hover:text-foreground"
              onClick={() => setQuery("")}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        {/* Options list */}
        <div className="max-h-56 overflow-y-auto py-1">
          {isLoading && filteredOptions.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Buscando...
            </div>
          ) : filteredOptions.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              Nenhum resultado encontrado.
            </div>
          ) : (
            filteredOptions.map((opt) => (
              <Button
                key={opt.value}
                type="button"
                variant="ghost"
                onClick={() => handleSelect(opt)}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-2 h-auto text-left text-sm transition-colors rounded-none hover:bg-accent hover:text-accent-foreground font-normal",
                  opt.value === value && "bg-primary/10 font-semibold text-primary",
                )}
              >
                <span className="flex-1 truncate text-left">{opt.label}</span>
                {opt.sublabel && (
                  <span className="shrink-0 text-xs text-muted-foreground">{opt.sublabel}</span>
                )}
              </Button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
