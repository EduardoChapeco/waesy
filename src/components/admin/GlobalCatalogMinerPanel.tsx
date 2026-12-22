import { useEffect, useState, useCallback } from "react";
import { AlertCircle, Database, Eye, FileJson, Loader2, RefreshCw, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  listGlobalCatalogSyncRunsFn,
  previewOrCommitGlobalCatalogSnapshotFn,
} from "@/services/global-catalog-miner.functions";
import type { CatalogMiningSummary } from "@/services/global-catalog-miner.server";

interface SyncRunRow {
  id: string;
  provider: string;
  destination_label: string | null;
  dry_run: boolean;
  items_scanned: number;
  items_created: number;
  items_merged: number;
  items_skipped: number;
  media_urls_indexed: number;
  errors: string[];
  started_at: string;
}

export function GlobalCatalogMinerPanel({ onCommitted }: { onCommitted?: () => void }) {
  const [providerCode, setProviderCode] = useState("infotravel_travelmenu");
  const [destinationLabel, setDestinationLabel] = useState("");
  const [snapshotJsonl, setSnapshotJsonl] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [lastSummary, setLastSummary] = useState<CatalogMiningSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [runs, setRuns] = useState<SyncRunRow[]>([]);
  const [isLoadingRuns, setIsLoadingRuns] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);

  const loadRuns = useCallback(async () => {
    setIsLoadingRuns(true);
    setRunsError(null);
    try {
      const data = await listGlobalCatalogSyncRunsFn();
      setRuns(Array.isArray(data) ? (data as SyncRunRow[]) : []);
    } catch (err: any) {
      setRunsError(err?.message || "Não foi possível carregar o histórico de importações.");
    } finally {
      setIsLoadingRuns(false);
    }
  }, []);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5_000_000) {
      toast.error("Arquivo acima do limite de 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSnapshotJsonl(String(reader.result || ""));
      toast.success(`Snapshot "${file.name}" carregado localmente.`);
    };
    reader.onerror = () => {
      toast.error("Erro ao ler o arquivo selecionado.");
    };
    reader.readAsText(file, "utf-8");
  };

  const handleExecute = async (dryRun: boolean) => {
    if (!snapshotJsonl.trim()) {
      toast.error("Cole um snapshot JSONL/JSON ou selecione um arquivo local.");
      return;
    }
    setIsRunning(true);
    setActionError(null);
    try {
      const summary = await previewOrCommitGlobalCatalogSnapshotFn({
        data: {
          providerCode: providerCode.trim() || "infotravel_travelmenu",
          destinationLabel: destinationLabel.trim() || undefined,
          snapshotJsonl,
          dryRun,
        },
      });
      setLastSummary(summary);
      if (dryRun) {
        toast.success("Simulação concluída sem gravar no banco.");
      } else {
        toast.success(
          `Importação concluída: ${summary.itemsCreated} novos, ${summary.itemsMerged} mesclados.`,
        );
        void loadRuns();
        onCommitted?.();
      }
    } catch (err: any) {
      const msg = err?.message || "Falha ao processar snapshot.";
      setActionError(msg);
      toast.error(msg);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <section className="space-y-6 border-t border-border pt-6" aria-label="Importador TravelMenu">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Database className="size-4 text-primary shrink-0" aria-hidden="true" />
            <h2 className="text-base font-bold text-foreground">Importador TravelMenu (URL-only)</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Simule e importe hotéis, passeios e ingressos a partir de snapshot autorizado. Apenas URLs HTTPS são indexadas (zero download de binários).
          </p>
        </div>
        <Badge variant="outline" className="text-xs self-start sm:self-auto">
          Master-only · Dry-run padrão
        </Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="miner-provider" className="text-xs font-semibold">
            Código do Fornecedor
          </Label>
          <Input
            id="miner-provider"
            value={providerCode}
            onChange={(e) => setProviderCode(e.target.value)}
            placeholder="infotravel_travelmenu"
            className="h-11 min-h-11 font-mono text-xs"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="miner-destination" className="text-xs font-semibold">
            Destino de Referência (opcional)
          </Label>
          <Input
            id="miner-destination"
            value={destinationLabel}
            onChange={(e) => setDestinationLabel(e.target.value)}
            placeholder="Ex.: Maceió, Gramado, Natal"
            className="h-11 min-h-11 text-xs"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor="miner-snapshot" className="text-xs font-semibold">
            Snapshot JSONL / JSON (tRPC TravelMenu)
          </Label>
          <label className="inline-flex items-center gap-2 h-11 min-h-11 px-3 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-within:ring-2 focus-within:ring-ring">
            <FileJson className="size-4 text-primary shrink-0" aria-hidden="true" />
            <span>Carregar Arquivo (.jsonl/.json)</span>
            <input
              type="file"
              accept=".json,.jsonl,.txt"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>
        <Textarea
          id="miner-snapshot"
          value={snapshotJsonl}
          onChange={(e) => setSnapshotJsonl(e.target.value)}
          placeholder='{"json":[3,0,[[{"package":{"packageAvails":[]}}]]]}'
          className="min-h-32 font-mono text-xs"
        />
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-foreground flex items-center gap-2"
        >
          <AlertCircle className="size-4 text-destructive shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={isRunning}
          onClick={() => void handleExecute(true)}
          className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isRunning ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Eye className="size-4" />}
          <span>Simular (Dry-Run)</span>
        </Button>

        <Button
          type="button"
          disabled={isRunning || !lastSummary}
          onClick={() => void handleExecute(false)}
          className="h-11 min-h-11 px-4 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isRunning ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Upload className="size-4" />}
          <span>Gravar no Catálogo Global</span>
        </Button>
      </div>

      {lastSummary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 border-y border-border py-4 text-xs tabular-nums">
          <div>
            <span className="text-muted-foreground block">Lidos</span>
            <strong className="text-foreground text-sm font-mono">{lastSummary.itemsScanned}</strong>
          </div>
          <div>
            <span className="text-muted-foreground block">Novos</span>
            <strong className="text-foreground text-sm font-mono">{lastSummary.itemsCreated}</strong>
          </div>
          <div>
            <span className="text-muted-foreground block">Mesclados</span>
            <strong className="text-foreground text-sm font-mono">{lastSummary.itemsMerged}</strong>
          </div>
          <div>
            <span className="text-muted-foreground block">Inalterados</span>
            <strong className="text-foreground text-sm font-mono">{lastSummary.itemsUnchanged}</strong>
          </div>
          <div>
            <span className="text-muted-foreground block">URLs Indexadas</span>
            <strong className="text-foreground text-sm font-mono">{lastSummary.mediaUrlsIndexed}</strong>
          </div>
          <div>
            <span className="text-muted-foreground block">Binários Baixados</span>
            <strong className="text-foreground text-sm font-mono">{lastSummary.binaryDownloads}</strong>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">Histórico de Sincronizações</h3>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void loadRuns()}
            className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCw className="size-4" />
            <span>Atualizar</span>
          </Button>
        </div>

        {isLoadingRuns ? (
          <div className="space-y-2" aria-label="Carregando histórico">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ) : runsError ? (
          <div
            role="alert"
            className="p-4 rounded-lg border border-destructive/40 text-xs text-foreground flex items-center justify-between gap-3"
          >
            <span>{runsError}</span>
            <Button
              type="button"
              variant="outline"
              onClick={() => void loadRuns()}
              className="h-11 min-h-11 px-3 text-xs font-semibold"
            >
              Tentar Novamente
            </Button>
          </div>
        ) : runs.length === 0 ? (
          <div className="p-6 rounded-lg border border-dashed border-border text-center text-xs text-muted-foreground">
            Nenhuma sincronização gravada ainda.
          </div>
        ) : (
          <div className="overflow-x-auto border border-border rounded-lg"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="p-3 font-semibold">Fornecedor</th>
                  <th className="p-3 font-semibold">Destino</th>
                  <th className="p-3 font-semibold text-right">Lidos</th>
                  <th className="p-3 font-semibold text-right">Novos</th>
                  <th className="p-3 font-semibold text-right">Mesclados</th>
                  <th className="p-3 font-semibold text-right">URLs</th>
                  <th className="p-3 font-semibold">Data</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td className="p-3 font-mono text-foreground">{run.provider}</td>
                    <td className="p-3 text-muted-foreground">{run.destination_label || "—"}</td>
                    <td className="p-3 text-right font-mono">{run.items_scanned}</td>
                    <td className="p-3 text-right font-mono">{run.items_created}</td>
                    <td className="p-3 text-right font-mono">{run.items_merged}</td>
                    <td className="p-3 text-right font-mono">{run.media_urls_indexed}</td>
                    <td className="p-3 text-muted-foreground">
                      {new Date(run.started_at).toLocaleDateString("pt-BR")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
