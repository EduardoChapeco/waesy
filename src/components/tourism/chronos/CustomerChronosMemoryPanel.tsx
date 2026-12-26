import { useCallback, useEffect, useState } from "react";
import { Brain, Lock, Globe, Plus, RefreshCw, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  listCustomerChronosMemories,
  saveCustomerChronosMemory,
} from "@/services/customer-memory-chronos.functions";
import { cn } from "@/lib/utils";

export type ChronosMemoryType =
  | "preference"
  | "restriction"
  | "budget_sensitivity"
  | "past_incident"
  | "route_preference"
  | "loyalty_note";

interface ChronosMemoryRow {
  id: string;
  memory_type: ChronosMemoryType | string;
  fact_text: string;
  confidence: number | null;
  source_ref: string | null;
  is_public_safe: boolean | null;
  updated_at: string | null;
}

export interface CustomerChronosMemoryPanelProps {
  customerId: string;
  storeId?: string;
  className?: string;
}

const MEMORY_TYPE_OPTIONS: Array<{ value: ChronosMemoryType; label: string }> = [
  { value: "preference", label: "Preferência" },
  { value: "restriction", label: "Restrição" },
  { value: "route_preference", label: "Preferência de Rota" },
  { value: "loyalty_note", label: "Fidelidade" },
  { value: "budget_sensitivity", label: "Sensibilidade de Preço" },
  { value: "past_incident", label: "Ocorrência Anterior" },
];

const MEMORY_TYPE_LABEL_MAP: Record<string, string> = Object.fromEntries(
  MEMORY_TYPE_OPTIONS.map((item) => [item.value, item.label]),
);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveValidUuid(value?: string): string | undefined {
  if (!value) return undefined;
  return UUID_REGEX.test(value) ? value : undefined;
}

function formatUpdatedAt(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("pt-BR");
}

export function CustomerChronosMemoryPanel({
  customerId,
  storeId,
  className,
}: CustomerChronosMemoryPanelProps) {
  const [memories, setMemories] = useState<ChronosMemoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [memoryType, setMemoryType] = useState<ChronosMemoryType>("preference");
  const [factText, setFactText] = useState("");
  const [sourceRef, setSourceRef] = useState("");
  const [isPublicSafe, setIsPublicSafe] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const validStoreId = resolveValidUuid(storeId);
  const validCustomerId = resolveValidUuid(customerId);

  const loadMemories = useCallback(async () => {
    if (!validCustomerId) {
      setMemories([]);
      setIsLoading(false);
      setErrorMessage("Identificador do cliente inválido para carregar memórias.");
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      const rows = await listCustomerChronosMemories({
        data: {
          customerId: validCustomerId,
          storeId: validStoreId,
          limit: 50,
        },
      });
      setMemories((rows ?? []) as ChronosMemoryRow[]);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Erro ao consultar memórias Chronos.";
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  }, [validCustomerId, validStoreId]);

  useEffect(() => {
    void loadMemories();
  }, [loadMemories]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!validCustomerId) {
      toast.error("Cliente inválido para salvar memória.");
      return;
    }
    const trimmedFact = factText.trim();
    if (trimmedFact.length < 3) {
      toast.error("Descreva a memória com pelo menos 3 caracteres.");
      return;
    }

    setIsSaving(true);
    try {
      const saved = await saveCustomerChronosMemory({
        data: {
          customerId: validCustomerId,
          storeId: validStoreId,
          memoryType,
          factText: trimmedFact,
          sourceRef: sourceRef.trim() || null,
          isPublicSafe,
        },
      });

      const requestedPublic = isPublicSafe;
      const persistedPublic = Boolean(saved?.is_public_safe);
      if (requestedPublic && !persistedPublic) {
        toast.info(
          "Memória salva como interna: termos comerciais sensíveis são bloqueados da IA pública.",
        );
      } else {
        toast.success("Memória Chronos registrada.");
      }

      setFactText("");
      setSourceRef("");
      setIsPublicSafe(false);
      await loadMemories();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Erro ao salvar memória Chronos.";
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-label="Memória Chronos do Cliente"
      className={cn("space-y-6", className)}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Brain className="size-5 text-primary shrink-0" aria-hidden="true" />
          <h3 className="text-base font-bold text-foreground">
            Memória IA (Chronos)
          </h3>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => void loadMemories()}
          disabled={isLoading}
          className="h-11 min-h-11 gap-2 px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RefreshCw
            className={cn("size-4", isLoading && "animate-spin motion-reduce:animate-none")}
            aria-hidden="true"
          />
          <span>Atualizar</span>
        </Button>
      </header>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-lg border border-border bg-card p-4"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="chronos-memory-type" className="text-xs font-semibold text-foreground">
              Categoria
            </Label>
            <select
              id="chronos-memory-type"
              value={memoryType}
              onChange={(e) => setMemoryType(e.target.value as ChronosMemoryType)}
              className="h-11 min-h-11 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {MEMORY_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="chronos-source-ref" className="text-xs font-semibold text-foreground">
              Origem (opcional)
            </Label>
            <Input
              id="chronos-source-ref"
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              placeholder="Ex: WhatsApp, Pós-venda, Cotação #42"
              maxLength={255}
              className="h-11 min-h-11 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="chronos-fact-text" className="text-xs font-semibold text-foreground">
            Registro de memória
          </Label>
          <Textarea
            id="chronos-fact-text"
            value={factText}
            onChange={(e) => setFactText(e.target.value)}
            placeholder="Ex: Prefere assento na janela e conexões com no mínimo 2h em Guarulhos."
            rows={3}
            maxLength={1000}
            required
            className="text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label
            htmlFor="chronos-public-safe"
            className="flex min-h-11 cursor-pointer items-center gap-3 text-xs text-foreground"
          >
            <Switch
              id="chronos-public-safe"
              checked={isPublicSafe}
              onCheckedChange={setIsPublicSafe}
            />
            <span className="space-y-1">
              <span className="block font-semibold">
                Liberar para IA pública
              </span>
              <span className="block text-muted-foreground">
                Notas sobre margem, over, comissão ou markup são bloqueadas automaticamente.
              </span>
            </span>
          </label>

          <Button
            type="submit"
            disabled={isSaving || factText.trim().length < 3}
            className="h-11 min-h-11 gap-2 px-4 text-xs font-semibold shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>{isSaving ? "Salvando..." : "Adicionar Memória"}</span>
          </Button>
        </div>
      </form>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Carregando memórias Chronos">
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
        </div>
      ) : errorMessage ? (
        <ErrorState
          title="Falha ao carregar memórias"
          description={errorMessage}
          onRetry={() => void loadMemories()}
        />
      ) : memories.length === 0 ? (
        <EmptyState
          title="Nenhuma memória registrada"
          description="Adicione preferências, restrições ou ocorrências para personalizar atendimentos futuros."
        />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {memories.map((memory) => {
            const typeLabel =
              MEMORY_TYPE_LABEL_MAP[memory.memory_type] ?? memory.memory_type;
            const dateLabel = formatUpdatedAt(memory.updated_at);
            const publicAllowed = Boolean(memory.is_public_safe);
            const confidencePct =
              typeof memory.confidence === "number" && Number.isFinite(memory.confidence)
                ? Math.round(memory.confidence * 100)
                : null;

            return (
              <li key={memory.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="text-xs font-semibold">
                      {typeLabel}
                    </Badge>
                    {publicAllowed ? (
                      <Badge
                        variant="outline"
                        className="gap-1 border-success/30 bg-success/10 text-xs text-success"
                      >
                        <Globe className="size-3" aria-hidden="true" />
                        <span>IA Pública</span>
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="gap-1 border-warning/30 bg-warning/10 text-xs text-warning-strong"
                      >
                        <Lock className="size-3" aria-hidden="true" />
                        <span>Interna</span>
                      </Badge>
                    )}
                    {memory.memory_type === "past_incident" && (
                      <AlertTriangle
                        className="size-4 text-destructive"
                        aria-label="Ocorrência anterior"
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    {confidencePct !== null && <span>{confidencePct}% conf.</span>}
                    {dateLabel && <span>{dateLabel}</span>}
                  </div>
                </div>

                <p className="whitespace-pre-line break-words text-sm text-foreground">
                  {memory.fact_text}
                </p>

                {memory.source_ref && (
                  <p className="text-xs text-muted-foreground">
                    Origem: {memory.source_ref}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
