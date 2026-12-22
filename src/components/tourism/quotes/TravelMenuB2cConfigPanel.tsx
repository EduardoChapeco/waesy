import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Globe, Loader2, RefreshCw, Save, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  getTravelMenuB2cConfigFn,
  saveTravelMenuB2cConfigFn,
  searchTravelMenuLiveQuoteFn,
} from "@/services/travelmenu-live-quote.functions";
import type { TravelMenuLiveQuoteResult } from "@/services/travelmenu-live-quote.server";

function formatBrlCents(cents: number | null | undefined): string {
  const n = Number(cents ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "Sob consulta";
  return (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function TravelMenuB2cConfigPanel() {
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [providerCode, setProviderCode] = useState("infotravel_travelmenu");
  const [baseUrl, setBaseUrl] = useState("");
  const [agencyId, setAgencyId] = useState("");
  const [allowedHostsText, setAllowedHostsText] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [originText, setOriginText] = useState("");
  const [destinationText, setDestinationText] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [occupancy, setOccupancy] = useState("2");
  const [isQuoting, setIsQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteResult, setQuoteResult] = useState<TravelMenuLiveQuoteResult | null>(null);

  const loadConfig = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const cfg = await getTravelMenuB2cConfigFn();
      setEnabled(Boolean(cfg.enabled));
      setProviderCode(cfg.providerCode || "infotravel_travelmenu");
      setBaseUrl(cfg.baseUrl || "");
      setAgencyId(cfg.agencyId || "");
      setAllowedHostsText(Array.isArray(cfg.allowedHosts) ? cfg.allowedHosts.join(", ") : "");
    } catch (err: any) {
      setLoadError(err?.message || "Falha ao carregar configuração TravelMenu B2C.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveError(null);
    try {
      const allowedHosts = allowedHostsText
        .split(",")
        .map((h) => h.trim())
        .filter(Boolean);

      const trimmedUrl = baseUrl.trim();
      const trimmedAgency = agencyId.trim();

      const res = await saveTravelMenuB2cConfigFn({
        data: {
          enabled,
          providerCode: providerCode.trim() || "infotravel_travelmenu",
          baseUrl: trimmedUrl || undefined,
          agencyId: trimmedAgency || undefined,
          allowedHosts,
        },
      });
      setEnabled(Boolean(res.config.enabled));
      setProviderCode(res.config.providerCode);
      setBaseUrl(res.config.baseUrl || "");
      setAgencyId(res.config.agencyId || "");
      setAllowedHostsText(res.config.allowedHosts.join(", "));
      toast.success("Configuração TravelMenu B2C salva.");
    } catch (err: any) {
      const msg = err?.message || "Falha ao salvar configuração TravelMenu B2C.";
      setSaveError(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuoteError(null);
    setQuoteResult(null);

    if (!originText.trim() || !destinationText.trim() || !startDate || !endDate) {
      setQuoteError("Preencha origem, destino, embarque e retorno para testar a cotação.");
      return;
    }

    setIsQuoting(true);
    try {
      const result = (await searchTravelMenuLiveQuoteFn({
        data: {
          originText: originText.trim(),
          destinationText: destinationText.trim(),
          start: startDate,
          end: endDate,
          occupancy: occupancy.trim() || "2",
          packageType: "dynamic",
          limit: 10,
          cursor: 0,
        },
      })) as TravelMenuLiveQuoteResult;
      setQuoteResult(result);
      toast.success(`Consulta concluída: ${result.hotels.length} opções retornadas.`);
    } catch (err: any) {
      const msg = err?.message || "Não foi possível consultar tarifas no endpoint configurado.";
      setQuoteError(msg);
    } finally {
      setIsQuoting(false);
    }
  };

  return (
    <section
      className="space-y-6 border-t border-border pt-6"
      aria-label="Endpoint TravelMenu B2C"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Globe className="size-4 text-primary shrink-0" aria-hidden="true" />
            <h2 className="text-base font-bold text-foreground">Endpoint TravelMenu B2C</h2>
            <Badge variant={enabled ? "default" : "secondary"}>
              {enabled ? "Ativo" : "Desativado"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Consulta server-side somente leitura. Reservas e emissões permanecem exclusivas no Waesy.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => void loadConfig()}
          disabled={isLoading}
          className="h-11 min-h-11 px-4 gap-2 self-start sm:self-auto focus-visible:ring-2"
        >
          <RefreshCw className={`size-4 ${isLoading ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
          Recarregar
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Carregando configuração TravelMenu">
          <Skeleton className="h-11 w-full" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
          <Skeleton className="h-11 w-48" />
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="size-4 shrink-0 mt-1" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadConfig()}
            className="h-11 min-h-11 px-4 focus-visible:ring-2"
          >
            Tentar novamente
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <label
            htmlFor="travelmenu-enabled-switch"
            className="flex min-h-11 items-center justify-between gap-4 border-b border-border pb-3 cursor-pointer"
          >
            <div className="space-y-1">
              <span className="text-sm font-semibold text-foreground block">
                Ativar consulta server-side
              </span>
              <span className="text-xs text-muted-foreground block">
                Exige URL HTTPS autorizada e lista explícita de hosts permitidos (SSRF guard).
              </span>
            </div>
            <Switch
              id="travelmenu-enabled-switch"
              checked={enabled}
              onCheckedChange={setEnabled}
            />
          </label>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="travelmenu-base-url">URL HTTPS do portal</Label>
              <Input
                id="travelmenu-base-url"
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://portal.suaoperadora.com.br"
                autoComplete="off"
                className="h-11 min-h-11 focus-visible:ring-2"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="travelmenu-agency-id">Código da agência</Label>
              <Input
                id="travelmenu-agency-id"
                type="text"
                value={agencyId}
                onChange={(e) => setAgencyId(e.target.value)}
                placeholder="Ex.: ID informado pela operadora"
                autoComplete="off"
                className="h-11 min-h-11 focus-visible:ring-2"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="travelmenu-provider-code">Identificador do provedor</Label>
              <Input
                id="travelmenu-provider-code"
                type="text"
                value={providerCode}
                onChange={(e) => setProviderCode(e.target.value)}
                placeholder="infotravel_travelmenu"
                autoComplete="off"
                className="h-11 min-h-11 focus-visible:ring-2"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="travelmenu-allowed-hosts">Hosts permitidos (vírgula)</Label>
              <Input
                id="travelmenu-allowed-hosts"
                type="text"
                value={allowedHostsText}
                onChange={(e) => setAllowedHostsText(e.target.value)}
                placeholder="portal.suaoperadora.com.br"
                autoComplete="off"
                className="h-11 min-h-11 focus-visible:ring-2"
              />
            </div>
          </div>

          {saveError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive"
            >
              <AlertCircle className="size-4 shrink-0 mt-1" aria-hidden="true" />
              <span>{saveError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              disabled={isSaving}
              className="h-11 min-h-11 px-5 gap-2 focus-visible:ring-2"
            >
              {isSaving ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              Salvar Endpoint
            </Button>
          </div>
        </form>
      )}

      <div className="space-y-4 border-t border-border pt-6">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-foreground">Testar Cotação Live</h3>
          <p className="text-xs text-muted-foreground">
            Executa busca real no backend configurado e retorna tarifas sem criar reserva externa.
          </p>
        </div>

        <form onSubmit={handleTestQuote} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="tm-quote-origin">Origem (cidade ou IATA)</Label>
              <Input
                id="tm-quote-origin"
                type="text"
                value={originText}
                onChange={(e) => setOriginText(e.target.value)}
                placeholder="Ex.: São Paulo ou GRU"
                className="h-11 min-h-11 focus-visible:ring-2"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="tm-quote-destination">Destino (cidade ou IATA)</Label>
              <Input
                id="tm-quote-destination"
                type="text"
                value={destinationText}
                onChange={(e) => setDestinationText(e.target.value)}
                placeholder="Ex.: Maceió ou MCZ"
                className="h-11 min-h-11 focus-visible:ring-2"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="tm-quote-occupancy">Ocupação</Label>
              <Input
                id="tm-quote-occupancy"
                type="text"
                value={occupancy}
                onChange={(e) => setOccupancy(e.target.value)}
                placeholder="2"
                className="h-11 min-h-11 focus-visible:ring-2"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="tm-quote-start">Data de embarque</Label>
              <Input
                id="tm-quote-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-11 min-h-11 focus-visible:ring-2"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="tm-quote-end">Data de retorno</Label>
              <Input
                id="tm-quote-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-11 min-h-11 focus-visible:ring-2"
              />
            </div>

            <div className="flex items-end">
              <Button
                type="submit"
                variant="outline"
                disabled={isQuoting}
                className="h-11 min-h-11 w-full px-4 gap-2 focus-visible:ring-2"
              >
                {isQuoting ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <Search className="size-4" aria-hidden="true" />
                )}
                Consultar Tarifas
              </Button>
            </div>
          </div>
        </form>

        {isQuoting && (
          <div className="space-y-2" aria-busy="true" aria-label="Consultando tarifas live">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}

        {quoteError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive"
          >
            <AlertCircle className="size-4 shrink-0 mt-1" aria-hidden="true" />
            <span>{quoteError}</span>
          </div>
        )}

        {!isQuoting && !quoteError && !quoteResult && (
          <p className="text-xs text-muted-foreground">
            Nenhuma consulta executada nesta sessão.
          </p>
        )}

        {quoteResult && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="outline">
                {quoteResult.origin.iata} -&gt; {quoteResult.destination.iata}
              </Badge>
              <span>Total: {quoteResult.totalCount}</span>
              <span>Hotéis: {quoteResult.hotels.length}</span>
              <span>Voos: {quoteResult.flights.length}</span>
              <span>Serviços: {quoteResult.services.length}</span>
              {quoteResult.fromCache && <Badge variant="secondary">Cache TTL</Badge>}
            </div>

            {quoteResult.hotels.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nenhum hotel retornado para os filtros informados.
              </p>
            ) : (
              <div className="divide-y divide-border border-t border-border">
                {quoteResult.hotels.map((item, idx) => (
                  <div
                    key={`${item.externalCode || item.hotelName}-${idx}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{item.hotelName}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.city || quoteResult.destination.name}
                        {item.matchKey && item.matchKey !== "none"
                          ? ` · Match: ${item.matchKey}`
                          : ""}
                      </p>
                    </div>
                    <span className="font-bold text-foreground tabular-nums shrink-0">
                      {formatBrlCents(item.priceCents)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
