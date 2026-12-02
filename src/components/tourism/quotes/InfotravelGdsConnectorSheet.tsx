import { useState } from "react";
import { toast } from "sonner";
import { Plane, ShieldCheck, Car, Layers, Loader2, Search } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  infotravelSearchAllotments,
  infotravelSearchInsurances,
  infotravelSearchCarRentals,
  searchAgencyGdsFlightsFn,
} from "@/services/infotravel";

export interface InfotravelGdsConnectorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function InfotravelGdsConnectorSheet({
  open,
  onOpenChange,
}: InfotravelGdsConnectorSheetProps) {
  const [activeTab, setActiveTab] = useState<"flights" | "allotments" | "insurance" | "cars">("flights");
  const [origin, setOrigin] = useState("GRU");
  const [destination, setDestination] = useState("MCO");
  const [departureDate, setDepartureDate] = useState(() =>
    new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
  );
  const [returnDate, setReturnDate] = useState(() =>
    new Date(Date.now() + 37 * 86_400_000).toISOString().slice(0, 10),
  );
  const [region, setRegion] = useState<
    "brasil" | "america_latina" | "estados_unidos_canada" | "europa_schengen" | "mundo_inteiro"
  >("america_latina");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<any[]>([]);

  const handleSearch = async () => {
    setLoading(true);
    setErrorMsg(null);
    setResults([]);
    try {
      if (activeTab === "flights") {
        const res = await searchAgencyGdsFlightsFn({
          data: {
            origin: origin.trim() || "GRU",
            destination: destination.trim() || "MCO",
            departureDate,
            returnDate,
            passengers: 2,
          },
        });
        setResults(Array.isArray(res?.offers) ? res.offers : []);
        if (res?.statusMessage && (!res.offers || res.offers.length === 0)) {
          setErrorMsg(res.statusMessage);
        }
      } else if (activeTab === "allotments") {
        const res = await infotravelSearchAllotments({
          data: {
            originCode: origin.trim().slice(0, 3).toUpperCase() || "GRU",
            destinationCode: destination.trim().slice(0, 3).toUpperCase() || "CUN",
            operatorSlug: "orinter",
          },
        });
        setResults(Array.isArray(res) ? res : []);
      } else if (activeTab === "insurance") {
        const res = await infotravelSearchInsurances({
          data: {
            destinationRegion: region,
            departureDate,
            returnDate,
            passengersCount: 2,
          },
        });
        setResults(Array.isArray(res) ? res : []);
      } else {
        const res = await infotravelSearchCarRentals({
          data: {
            pickupAirportOrCity: destination.trim() || "GRU",
            pickupDate: departureDate,
            dropoffDate: returnDate,
          },
        });
        setResults(Array.isArray(res) ? res : []);
      }
    } catch (err: any) {
      const msg = err?.message || "Erro ao consultar conector Infotravel / GDS.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto pt-safe-modal pb-safe">
        <SheetHeader className="pb-4 border-b border-border/50">
          <SheetTitle className="text-base font-semibold">Conectores GDS e Infotravel</SheetTitle>
          <SheetDescription className="text-xs">
            Consulta direta de tarifas aéreas GDS, bloqueios de operadoras, seguro viagem e locação.
          </SheetDescription>
        </SheetHeader>

        <div className="py-4 space-y-4">
          <Tabs
            value={activeTab}
            onValueChange={(v) => {
              setActiveTab(v as any);
              setResults([]);
              setErrorMsg(null);
            }}
          >
            <TabsList className="w-full grid grid-cols-2 sm:grid-cols-4 h-auto p-1 gap-1">
              <TabsTrigger value="flights" className="h-11 min-h-11 text-xs font-semibold gap-2">
                <Plane className="size-3.5" />
                <span>Aéreo GDS</span>
              </TabsTrigger>
              <TabsTrigger value="allotments" className="h-11 min-h-11 text-xs font-semibold gap-2">
                <Layers className="size-3.5" />
                <span>Bloqueios</span>
              </TabsTrigger>
              <TabsTrigger value="insurance" className="h-11 min-h-11 text-xs font-semibold gap-2">
                <ShieldCheck className="size-3.5" />
                <span>Seguros</span>
              </TabsTrigger>
              <TabsTrigger value="cars" className="h-11 min-h-11 text-xs font-semibold gap-2">
                <Car className="size-3.5" />
                <span>Carros</span>
              </TabsTrigger>
            </TabsList>

            <div className="mt-4 p-4 rounded-xl border border-border/60 bg-muted/20 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeTab !== "insurance" && (
                  <>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Origem (IATA)</Label>
                      <Input
                        value={origin}
                        onChange={(e) => setOrigin(e.target.value.toUpperCase())}
                        placeholder="GRU"
                        className="h-11 min-h-11 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Destino (IATA / Cidade)</Label>
                      <Input
                        value={destination}
                        onChange={(e) => setDestination(e.target.value.toUpperCase())}
                        placeholder="MCO"
                        className="h-11 min-h-11 text-xs font-mono"
                      />
                    </div>
                  </>
                )}
                {activeTab === "insurance" && (
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs font-semibold">Região de Cobertura</Label>
                    <select
                      value={region}
                      onChange={(e) => setRegion(e.target.value as any)}
                      className="w-full h-11 min-h-11 px-3 rounded-lg border border-border bg-card text-xs font-semibold"
                    >
                      <option value="brasil">Brasil</option>
                      <option value="america_latina">América Latina</option>
                      <option value="estados_unidos_canada">EUA e Canadá</option>
                      <option value="europa_schengen">Europa (Schengen)</option>
                      <option value="mundo_inteiro">Mundo Inteiro</option>
                    </select>
                  </div>
                )}
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Data Ida / Retirada</Label>
                  <Input
                    type="date"
                    value={departureDate}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    className="h-11 min-h-11 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Data Volta / Devolução</Label>
                  <Input
                    type="date"
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="h-11 min-h-11 text-xs"
                  />
                </div>
              </div>

              <Button
                type="button"
                disabled={loading}
                onClick={handleSearch}
                className="w-full h-11 min-h-11 rounded-xl text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                {loading ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Search className="size-4" />}
                <span>{loading ? "Consultando Operadora..." : "Consultar Disponibilidade"}</span>
              </Button>
            </div>

            {errorMsg && (
              <div className="mt-4 p-3 rounded-xl border border-destructive/30 bg-destructive/5 text-xs text-destructive">
                {errorMsg}
              </div>
            )}

            <TabsContent value={activeTab} className="mt-4 space-y-2">
              {!loading && !errorMsg && results.length === 0 && (
                <div className="py-10 text-center text-xs text-muted-foreground border border-dashed border-border/70 rounded-xl">
                  Informe os parâmetros acima e clique em Consultar Disponibilidade.
                </div>
              )}
              {results.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="p-4 rounded-xl border border-border/60 bg-card flex items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {item.title || item.planName || item.airlineName || item.modelName || `Oferta #${idx + 1}`}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {item.providerName || item.operatorSlug || item.flightNumber || item.category || "Conector Infotravel"}
                    </p>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs shrink-0">
                    {item.totalPriceBrl
                      ? `R$ ${Number(item.totalPriceBrl).toFixed(2)}`
                      : item.netTariffBrl
                        ? `R$ ${Number(item.netTariffBrl).toFixed(2)}`
                        : "Sob consulta"}
                  </Badge>
                </div>
              ))}
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
