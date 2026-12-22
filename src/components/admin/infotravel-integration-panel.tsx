import { useState, useEffect, useCallback } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Download,
  RefreshCw,
  FileSpreadsheet,
  Cpu,
  ExternalLink,
  UploadCloud,
  FileUp,
  Key,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Users,
  Receipt,
  FileText,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ExtensionWebStoreModal } from "@/components/extensions/ExtensionWebStoreModal";
import { TravelGdsConnectorsPanel } from "@/components/settings/travel-gds-connectors-panel";
import { TravelMenuB2cConfigPanel } from "@/components/tourism/quotes/TravelMenuB2cConfigPanel";
import type { ExtensionPackageType } from "@/services/extensions-distributor.functions";
import {
  ingestOperatorSyncBatch,
  listImportedOperatorTrips,
  listTravelOperatorSyncRuns,
} from "@/services/travel-operator-sync.functions";
import { parseOperatorCsvToSyncItems } from "@/lib/travel-operator-sync";
import {
  getIngestStatusFn,
  issueIngestTokenFn,
  revokeIngestTokensFn,
  type IngestStatusDTO,
} from "@/services/whatsapp-group-ingest.functions";

interface ImportedTripRow {
  id: string;
  trip_number: string;
  title: string;
  destination_city: string;
  travel_start_date: string | null;
  travel_end_date: string | null;
  total_cents: number;
  status: string;
  client_name: string;
  operator_name: string | null;
  passengers_count: number;
  boletos_count: number;
  documents_count: number;
}

export function InfotravelIntegrationPanel() {
  const [showTools, setShowTools] = useState(true);
  const [isCollectorActive, setIsCollectorActive] = useState(false);
  const [isCheckingCollector, setIsCheckingCollector] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [totalMinedTrips, setTotalMinedTrips] = useState(0);
  const [totalMinedPax, setTotalMinedPax] = useState(0);
  const [importedTrips, setImportedTrips] = useState<ImportedTripRow[]>([]);
  const [isLoadingTrips, setIsLoadingTrips] = useState(true);
  const [tripsLoadError, setTripsLoadError] = useState<string | null>(null);
  const [downloadingType, setDownloadingType] = useState<string | null>(null);
  const [webStoreType, setWebStoreType] = useState<ExtensionPackageType>("infotravel_extension");
  const [isWebStoreOpen, setIsWebStoreOpen] = useState(false);
  const [tokenStatus, setTokenStatus] = useState<IngestStatusDTO | null>(null);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [isIssuingToken, setIsIssuingToken] = useState(false);
  const [isRevokingTokens, setIsRevokingTokens] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const openStoreShowcase = (type: ExtensionPackageType) => {
    setWebStoreType(type);
    setIsWebStoreOpen(true);
  };

  const handleDownloadExtension = async (type: "infotravel_extension" | "infotravel_miner") => {
    setDownloadingType(type);
    try {
      const res = await fetch(`/api/v1/extensions/download?type=${type}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 403 || err?.can_request) {
          openStoreShowcase(type);
          toast.info("Acesso sob demanda. Veja as informações da extensão e solicite a liberação.");
        } else {
          toast.error(err?.error || "Acesso restrito para download desta extensão.");
        }
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") || "";
      let filename =
        type === "infotravel_extension"
          ? "waesy-sync-infotravel-v2.2.zip"
          : "waesy-miner-infotravel-scripts.zip";
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/);
      if (filenameMatch?.[1]) filename = filenameMatch[1];

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Download de "${filename}" concluído com sucesso!`);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao realizar download.");
    } finally {
      setDownloadingType(null);
    }
  };

  const loadPersistedSyncStats = useCallback(async () => {
    setIsLoadingTrips(true);
    setTripsLoadError(null);
    try {
      const [runs, trips] = await Promise.all([
        listTravelOperatorSyncRuns({ data: { limit: 200 } }).catch(() => []),
        listImportedOperatorTrips({ data: { limit: 50 } }),
      ]);
      const tripList = Array.isArray(trips) ? (trips as ImportedTripRow[]) : [];
      setImportedTrips(tripList);
      setTotalMinedTrips(Math.max(Array.isArray(runs) ? runs.length : 0, tripList.length));
      setTotalMinedPax(tripList.reduce((acc, t) => acc + (t.passengers_count || 0), 0));
    } catch (err: any) {
      setTripsLoadError(err?.message || "Não foi possível carregar as viagens importadas.");
    } finally {
      setIsLoadingTrips(false);
    }
  }, []);

  const loadTokenStatus = async () => {
    try {
      const res = await getIngestStatusFn({ data: { featureKey: "infotravel_sync" } });
      setTokenStatus(res);
    } catch {
      // Sem permissão ou não autenticado
    }
  };

  const handleIssueToken = async () => {
    setIsIssuingToken(true);
    try {
      const res = await issueIngestTokenFn({
        data: {
          label: "Waesy Sync (Infotravel)",
          featureKey: "infotravel_sync",
        },
      });
      setIssuedToken(res.token);
      toast.success("Token Waesy Sync gerado! Copie agora para colar na extensão.");
      await loadTokenStatus();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao gerar token Waesy Sync.");
    } finally {
      setIsIssuingToken(false);
    }
  };

  const handleRevokeTokens = async () => {
    setIsRevokingTokens(true);
    try {
      await revokeIngestTokensFn();
      setIssuedToken(null);
      setConfirmRevoke(false);
      toast.success("Tokens revogados com sucesso.");
      await loadTokenStatus();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao revogar tokens.");
    } finally {
      setIsRevokingTokens(false);
    }
  };

  const handleCopyText = (value: string, isUrl: boolean) => {
    navigator.clipboard.writeText(value);
    if (isUrl) {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } else {
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    }
    toast.success("Copiado para a área de transferência!");
  };

  const checkCollectorStatus = async () => {
    setIsCheckingCollector(true);
    try {
      const localRes = await fetch("http://127.0.0.1:3333/api/status", {
        method: "GET",
        signal: AbortSignal.timeout(2000),
      }).catch(() => null);

      if (localRes && localRes.ok) {
        const data = await localRes.json().catch(() => ({}));
        setIsCollectorActive(true);
        if (typeof data.totalTrips === "number") setTotalMinedTrips(data.totalTrips);
        if (typeof data.totalPax === "number") setTotalMinedPax(data.totalPax);
        toast.success("Coletor local ativo na porta 3333.");
      } else {
        setIsCollectorActive(false);
        toast.info("Coletor local não detectado na porta 3333.");
      }
    } catch {
      setIsCollectorActive(false);
    } finally {
      setIsCheckingCollector(false);
    }
  };

  useEffect(() => {
    void loadPersistedSyncStats();
    void loadTokenStatus();
  }, []);

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const text = await file.text();
      let parsedItems: any[] = [];

      if (file.name.endsWith(".json")) {
        const json = JSON.parse(text);
        if (Array.isArray(json)) {
          parsedItems = json;
        } else if (Array.isArray(json?.reservasColetadas)) {
          parsedItems = json.reservasColetadas;
        } else if (json) {
          parsedItems = [json];
        }
      } else if (file.name.endsWith(".csv")) {
        parsedItems = parseOperatorCsvToSyncItems(text, "infotravel");
      }

      if (parsedItems.length === 0) {
        toast.error("Nenhum registro de reserva válido identificado no arquivo.");
        return;
      }

      const detectedOp = parsedItems[0]?.operatorSlug || "infotravel";
      const res = await ingestOperatorSyncBatch({
        data: {
          operatorCode: detectedOp,
          items: parsedItems,
        },
      });

      setTotalMinedTrips((prev) => prev + res.newProcessed);
      setTotalMinedPax((prev) => prev + res.totalPax);

      toast.success(
        `Lote processado: +${res.reconciledTripsCount || 0} novas / ${res.updatedTripsCount || 0} atualizadas, ${res.totalPax} viajantes (${res.reconciledLeadsCount || 0} leads), ${res.boletosUpserted || 0} boletos e ${res.documentsUpserted || 0} documentos.`
      );
      void loadPersistedSyncStats();
    } catch (err: any) {
      toast.error(err.message || "Falha ao processar o arquivo de reservas.");
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-8">
      {/* Visão Principal: Conectores GDS Ativos (Tabela Minimalista + Modal 2-Etapas) */}
      <TravelGdsConnectorsPanel selfLoad />

      {/* Ferramentas Complementares: Extensão Waesy Sync, Coletor Local e Importação CSV/JSON */}
      <section className="border-t border-border/60 pt-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h4 className="text-sm font-semibold text-foreground">
              Extensão e Importação em Lote
            </h4>
            {totalMinedTrips > 0 && (
              <Badge variant="outline" className="text-xs tabular-nums">
                {totalMinedTrips} reservas
              </Badge>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            onClick={() => setShowTools((prev) => !prev)}
            className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 self-start sm:self-auto"
          >
            <span>{showTools ? "Ocultar Ferramentas" : "Abrir Extensão e CSV"}</span>
            {showTools ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </Button>
        </div>

        {showTools && (
          <div className="space-y-6">
            {/* Credencial Bearer Waesy Sync */}
            <div className="border-t border-border/50 pt-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Key className="size-4 text-primary shrink-0" />
                  <h5 className="text-sm font-semibold text-foreground">Chave de Conexão InfoTravel</h5>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {tokenStatus?.hasActiveToken && !confirmRevoke && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isRevokingTokens}
                      onClick={() => setConfirmRevoke(true)}
                      className="h-11 min-h-11 px-3 text-xs text-destructive hover:bg-destructive/10 border-destructive/30"
                    >
                      Revogar Tokens
                    </Button>
                  )}

                  {tokenStatus?.hasActiveToken && confirmRevoke && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={isRevokingTokens}
                        onClick={handleRevokeTokens}
                        className="h-11 min-h-11 px-3 text-xs font-semibold"
                      >
                        {isRevokingTokens ? "Revogando..." : "Confirmar Revogação"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setConfirmRevoke(false)}
                        className="h-11 min-h-11 px-3 text-xs"
                      >
                        Cancelar
                      </Button>
                    </div>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    disabled={isIssuingToken}
                    onClick={handleIssueToken}
                    className="h-11 min-h-11 px-4 text-xs font-semibold"
                  >
                    <Key className="mr-2 size-4" />
                    {isIssuingToken ? "Gerando..." : "Gerar Novo Token"}
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">URL do Servidor</span>
                  <div className="flex gap-2">
                    <Input
                      readOnly
                      value={typeof window !== "undefined" ? window.location.origin : "https://waesy.com.br"}
                      className="h-11 font-mono text-xs bg-muted/40"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        handleCopyText(
                          typeof window !== "undefined" ? window.location.origin : "https://waesy.com.br",
                          true
                        )
                      }
                      aria-label="Copiar URL do Servidor"
                      className="h-11 min-h-11 w-11 px-0 shrink-0"
                    >
                      {copiedUrl ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">
                    {issuedToken ? "Novo Token (Copie Agora)" : "Status dos Tokens"}
                  </span>
                  {issuedToken ? (
                    <div className="flex gap-2">
                      <Input
                        readOnly
                        value={issuedToken}
                        className="h-11 font-mono text-xs bg-muted/40 font-semibold"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleCopyText(issuedToken, false)}
                        aria-label="Copiar Token"
                        className="h-11 min-h-11 w-11 px-0 shrink-0"
                      >
                        {copiedToken ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
                      </Button>
                    </div>
                  ) : (
                    <div className="h-11 rounded-md border border-border bg-muted/30 px-3 flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {tokenStatus?.hasActiveToken
                          ? `${tokenStatus.activeTokenCount} token(s) ativo(s)`
                          : "Nenhum token ativo"}
                      </span>
                      {tokenStatus?.lastUsedAt && (
                        <span className="text-2xs tabular-nums">
                          {new Date(tokenStatus.lastUsedAt).toLocaleDateString("pt-BR")}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Extensão Chrome e Extrator Local */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 border-t border-border/50 pt-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cpu className="size-4 text-primary shrink-0" />
                    <h5 className="text-sm font-semibold text-foreground">Extensão Chrome (Manifest V3)</h5>
                  </div>
                  <Badge variant="outline" className="font-mono text-2xs">tools/infotravel-extension</Badge>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 h-11 min-h-11 font-semibold text-xs"
                    disabled={downloadingType === "infotravel_extension"}
                    onClick={() => handleDownloadExtension("infotravel_extension")}
                  >
                    {downloadingType === "infotravel_extension" ? (
                      <RefreshCw className="mr-2 size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <Download className="mr-2 size-4" />
                    )}
                    {downloadingType === "infotravel_extension" ? "Empacotando..." : "Baixar Extensão (.zip)"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 min-h-11 font-semibold text-xs"
                    onClick={() => openStoreShowcase("infotravel_extension")}
                  >
                    <ExternalLink className="mr-2 size-4" />
                    Detalhes
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="size-4 text-primary shrink-0" />
                    <h5 className="text-sm font-semibold text-foreground">Extrator Local (Playwright)</h5>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={isCollectorActive ? "default" : "outline"} className="text-2xs">
                      {isCollectorActive ? "Porta 3333 ativa" : "Offline"}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={checkCollectorStatus}
                      disabled={isCheckingCollector}
                      className="h-11 min-h-11 px-3 text-xs"
                    >
                      <RefreshCw className={`size-4 ${isCheckingCollector ? "animate-spin motion-reduce:animate-none" : ""}`} />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 h-11 min-h-11 font-semibold text-xs"
                    disabled={downloadingType === "infotravel_miner"}
                    onClick={() => handleDownloadExtension("infotravel_miner")}
                  >
                    {downloadingType === "infotravel_miner" ? (
                      <RefreshCw className="mr-2 size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <Download className="mr-2 size-4" />
                    )}
                    {downloadingType === "infotravel_miner" ? "Empacotando..." : "Baixar Scripts (.zip)"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 min-h-11 font-semibold text-xs"
                    onClick={() => openStoreShowcase("infotravel_miner")}
                  >
                    <ExternalLink className="mr-2 size-4" />
                    Detalhes
                  </Button>
                </div>
              </div>
            </div>

            {/* Importação Direta CSV / JSON */}
            <div className="border-t border-border/50 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <FileUp className="size-5 text-muted-foreground shrink-0" />
                <div>
                  <h5 className="text-sm font-semibold text-foreground">Importar Arquivo CSV ou JSON</h5>
                  <p className="text-xs text-muted-foreground">
                    BOM UTF-8 · {totalMinedPax > 0 ? `${totalMinedPax} passageiros sincronizados` : "Envie arquivo exportado"}
                  </p>
                </div>
              </div>
              <label
                htmlFor="operator-file-upload"
                className={`inline-flex items-center justify-center h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer border border-border transition-colors focus-within:ring-2 focus-within:ring-ring ${
                  isUploading
                    ? "bg-muted text-muted-foreground cursor-wait"
                    : "bg-background text-foreground hover:bg-muted"
                }`}
              >
                <UploadCloud className="mr-2 size-4" />
                <span>{isUploading ? "Processando..." : "Selecionar CSV / JSON"}</span>
                <input
                  id="operator-file-upload"
                  type="file"
                  accept=".csv,.json"
                  className="sr-only"
                  disabled={isUploading}
                  onChange={handleFileImport}
                />
              </label>
            </div>

            {/* Pastas / Tabelas de Viagens Importadas */}
            <div className="border-t border-border/50 pt-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FolderOpen className="size-4 text-primary shrink-0" />
                  <h5 className="text-sm font-semibold text-foreground">Pastas de Viagens Importadas</h5>
                  <Badge variant="outline" className="text-2xs tabular-nums">
                    {importedTrips.length}
                  </Badge>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void loadPersistedSyncStats()}
                  disabled={isLoadingTrips}
                  className="h-11 min-h-11 px-3 text-xs font-semibold gap-2 self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <RefreshCw className={`size-4 ${isLoadingTrips ? "animate-spin motion-reduce:animate-none" : ""}`} />
                  <span>Atualizar</span>
                </Button>
              </div>

              {tripsLoadError ? (
                <div className="p-4 rounded-lg border border-destructive/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-foreground">
                    <AlertCircle className="size-4 text-destructive shrink-0" />
                    <span>{tripsLoadError}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void loadPersistedSyncStats()}
                    className="h-11 min-h-11 px-3 text-xs"
                  >
                    Tentar Novamente
                  </Button>
                </div>
              ) : isLoadingTrips ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : importedTrips.length === 0 ? (
                <div className="p-6 rounded-lg border border-dashed border-border text-center text-xs text-muted-foreground">
                  Nenhuma viagem sincronizada pela extensão ou CSV até o momento.
                </div>
              ) : (
                <div className="border border-border rounded-lg divide-y divide-border">
                  {importedTrips.map((trip) => (
                    <div
                      key={trip.id}
                      className="p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs hover:bg-muted/20"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="font-semibold text-foreground break-words">{trip.title}</div>
                        <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
                          <span className="font-mono">{trip.trip_number}</span>
                          <span>·</span>
                          <span>{trip.destination_city}</span>
                          <span>·</span>
                          <span className="text-foreground font-medium">{trip.client_name}</span>
                          <span>·</span>
                          <span className="tabular-nums">
                            {trip.travel_start_date
                              ? `${trip.travel_start_date}${trip.travel_end_date ? ` → ${trip.travel_end_date}` : ""}`
                              : "Sem data"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                        <div className="inline-flex items-center gap-3 tabular-nums text-muted-foreground">
                          <span className="inline-flex items-center gap-1" title="Viajantes">
                            <Users className="size-3.5" />
                            {trip.passengers_count}
                          </span>
                          <span className="inline-flex items-center gap-1" title="Boletos">
                            <Receipt className="size-3.5" />
                            {trip.boletos_count}
                          </span>
                          <span className="inline-flex items-center gap-1" title="Contratos e Documentos">
                            <FileText className="size-3.5" />
                            {trip.documents_count}
                          </span>
                        </div>

                        <span className="font-semibold text-foreground tabular-nums">
                          {(trip.total_cents / 100).toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </span>

                        <Link
                          to="/workspace/turismo/viagens/$id"
                          params={{ id: trip.id }}
                          className="inline-flex items-center justify-center h-11 min-h-11 px-3 rounded-md border border-border bg-background text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Abrir Pasta
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <TravelMenuB2cConfigPanel />

      <ExtensionWebStoreModal
        isOpen={isWebStoreOpen}
        onClose={() => setIsWebStoreOpen(false)}
        extensionType={webStoreType}
        onDownloadDirect={(t) => handleDownloadExtension(t as any)}
      />
    </div>
  );
}
