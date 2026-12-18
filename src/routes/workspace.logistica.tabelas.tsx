import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { Truck, Car, Boxes, Zap, Save, Loader2, Calculator, Gauge, DollarSign, Coins, Navigation, BarChart3 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/ui/currency-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { formatMoney } from "@/lib/money";
import { toast } from "sonner";
import { listLogisticsPriceTables, saveLogisticsPriceTable } from "@/services/mobility.functions";
import { notifyOnboardingProgressUpdated } from "@/lib/onboarding-sync";
import { playCashRegisterSound } from "@/lib/audio-chimes";
import { ErrorState } from "@/components/state/states";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/logistica/tabelas")({
  head: () => ({
    meta: [{ title: "Tabelas de Preço | Workspace Waesy" }],
  }),
  loader: async () => {
    try {
      const res = await listLogisticsPriceTables();
      return { items: res || [], loadError: null as string | null };
    } catch (err: any) {
      return {
        items: [] as any[],
        loadError: err?.message || "Não foi possível carregar as tabelas de frete.",
      };
    }
  },
  component: () => (
    <NicheOperationalGuard
      requiredNiches={["gastronomy", "retail", "supermarket", "market_perishables", "pharmacy", "wholesale"]}
      toolTitle="Tabelas de Preço de Frete"
      toolDescription="As tabelas de frete e tele-entrega são destinadas a operações de comércio, mercados, farmácias e delivery."
    >
      <WorkspaceLogisticsPriceTablesPage />
    </NicheOperationalGuard>
  ),
});

interface PriceTableItem {
  id?: string;
  service_type: any;
  name: string;
  base_fee_cents: number;
  km_rate_cents: number;
  min_fare_cents: number;
  helper_fee_cents: number;
  is_active: boolean;
}

const DEFAULT_TABLES: PriceTableItem[] = [
  {
    service_type: "delivery_express",
    name: "Entrega Expressa (Moto / Flash)",
    base_fee_cents: 500,
    km_rate_cents: 220,
    min_fare_cents: 900,
    helper_fee_cents: 0,
    is_active: true,
  },
  {
    service_type: "ride_car",
    name: "Carro Convencional (Sedan / Hatch)",
    base_fee_cents: 800,
    km_rate_cents: 290,
    min_fare_cents: 1400,
    helper_fee_cents: 0,
    is_active: true,
  },
  {
    service_type: "freight_van",
    name: "Fiorino / Utilitário Médio",
    base_fee_cents: 3500,
    km_rate_cents: 450,
    min_fare_cents: 5500,
    helper_fee_cents: 4000,
    is_active: true,
  },
  {
    service_type: "moving_truck",
    name: "Caminhão Baú (Fretes & Mudanças)",
    base_fee_cents: 9000,
    km_rate_cents: 750,
    min_fare_cents: 14000,
    helper_fee_cents: 8000,
    is_active: true,
  },
];

function WorkspaceLogisticsPriceTablesPage() {
  const loaderRes = Route.useLoaderData() as any;
  const loadedTables = Array.isArray(loaderRes) ? loaderRes : (loaderRes?.items || []);
  const loadError: string | null = !Array.isArray(loaderRes) ? (loaderRes?.loadError || null) : null;
  const router = useRouter();

  const [tables, setTables] = useState<PriceTableItem[]>(() => {
    if (loadedTables && loadedTables.length > 0) {
      return loadedTables;
    }
    return DEFAULT_TABLES;
  });
  const [isSaving, setIsSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<"tabelas" | "dashboard">("tabelas");

  // Estado do Simulador de Frete
  const [simKm, setSimKm] = useState<number>(8);
  const [simIncludeHelper, setSimIncludeHelper] = useState<boolean>(false);

  useEffect(() => {
    if (loadedTables && loadedTables.length > 0) {
      setTables(loadedTables);
    }
  }, [loadedTables]);

  const handleUpdate = (serviceType: string, field: keyof PriceTableItem, value: any) => {
    setTables((prev) =>
      prev.map((t) => (t.service_type === serviceType ? { ...t, [field]: value } : t)),
    );
  };

  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      for (const table of tables) {
        await saveLogisticsPriceTable({
          data: {
            id: table.id,
            name: table.name,
            service_type: table.service_type,
            base_fee_cents: table.base_fee_cents || 0,
            km_rate_cents: table.km_rate_cents || 0,
            min_fare_cents: table.min_fare_cents || 0,
            helper_fee_cents: table.helper_fee_cents || 0,
            is_active: table.is_active ?? true,
          },
        });
      }
      playCashRegisterSound();
      toast.success("Tabelas de frete e tarifas por KM salvas com sucesso no banco!");
      void notifyOnboardingProgressUpdated();
      await router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar tabelas de preço.");
    } finally {
      setIsSaving(false);
    }
  };

  // KPIs calculados
  const kpis = useMemo(() => {
    const activeTables = tables.filter((t) => t.is_active);
    const count = activeTables.length;
    if (count === 0) {
      return {
        activeCount: 0,
        avgBaseFee: 0,
        avgKmRate: 0,
        avgMinFare: 0,
      };
    }

    const sumBase = activeTables.reduce((acc, t) => acc + (t.base_fee_cents || 0), 0);
    const sumKm = activeTables.reduce((acc, t) => acc + (t.km_rate_cents || 0), 0);
    const sumMin = activeTables.reduce((acc, t) => acc + (t.min_fare_cents || 0), 0);

    return {
      activeCount: count,
      avgBaseFee: Math.round(sumBase / count),
      avgKmRate: Math.round(sumKm / count),
      avgMinFare: Math.round(sumMin / count),
    };
  }, [tables]);

  return (
    <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      {/* ── TOOLBAR CANÔNICA ── */}
      <WorkspaceCanonicalToolbar
        title="Tabelas de Tarifas"
        tabs={[
          { id: "tabelas", label: "Tabelas & Simulador", count: tables.length },
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
        ]}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as "tabelas" | "dashboard")}
        primaryAction={{
          label: isSaving ? "Salvando..." : "Salvar Alterações",
          icon: isSaving ? Loader2 : Save,
          onClick: handleSaveAll,
          disabled: isSaving,
        }}
      />

      {loadError ? (
        <ErrorState
          title="Erro ao carregar tabelas de frete"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      ) : activeTab === "dashboard" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Gauge className="size-3.5 text-primary" />
              Modais Ativos
            </span>
            <div className="text-2xl font-mono font-bold text-foreground">
              {kpis.activeCount} <span className="text-xs font-normal text-muted-foreground">de {tables.length}</span>
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              Habilitados para cálculo
            </p>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Coins className="size-3.5 text-emerald-600" />
              Tarifa Base Média
            </span>
            <div className="text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {formatMoney(kpis.avgBaseFee)}
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              Taxa de saída média
            </p>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <Navigation className="size-3.5 text-primary" />
              Valor Médio por KM
            </span>
            <div className="text-2xl font-mono font-bold text-primary">
              {formatMoney(kpis.avgKmRate)}
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              Por quilômetro rodado
            </p>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
              <DollarSign className="size-3.5 text-foreground" />
              Piso Mínimo Médio
            </span>
            <div className="text-2xl font-mono font-bold text-foreground">
              {formatMoney(kpis.avgMinFare)}
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              Corrida mínima garantida
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* ── SIMULADOR DINÂMICO COMPARATIVO DE ROTAS ── */}
          <div className="p-5 rounded-lg bg-card border border-border/70 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/50">
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
                  <Calculator className="size-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">Simulador Comparativo de Frete</h3>
                  <p className="text-xs text-muted-foreground">Teste na hora como o cliente ou entregador verá o valor cobrado.</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <Label htmlFor="sim-km" className="text-xs font-bold text-muted-foreground">Distância:</Label>
                  <Input
                    id="sim-km"
                    type="number"
                    min={1}
                    max={500}
                    value={simKm}
                    onChange={(e) => setSimKm(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-20 h-11 min-h-11 sm:h-9 sm:min-h-9 font-mono font-bold text-xs rounded-lg text-center"
                  />
                  <span className="text-xs font-mono text-muted-foreground">km</span>
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold select-none bg-muted/40 px-3 py-2 min-h-11 sm:min-h-9 rounded-lg border border-border/60">
                  <input
                    type="checkbox"
                    checked={simIncludeHelper}
                    onChange={(e) => setSimIncludeHelper(e.target.checked)}
                    className="rounded border-border text-primary size-4"
                  />
                  <span>Com Ajudante</span>
                </label>
              </div>
            </div>

            {/* Resultados da simulação por modal */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {tables.map((table) => {
                const calculatedLinear =
                  table.base_fee_cents +
                  (table.km_rate_cents * simKm) +
                  (simIncludeHelper ? table.helper_fee_cents : 0);
                const finalFee = Math.max(table.min_fare_cents, calculatedLinear);
                const appliedMinFare = table.min_fare_cents > calculatedLinear;

                return (
                  <div
                    key={`sim-${table.service_type}`}
                    className={`p-4 rounded-lg border transition-colors duration-200 ${
                      table.is_active
                        ? "bg-background border-border/80"
                        : "bg-muted/10 border-border/40 opacity-50"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs pb-2">
                      <span className="font-bold truncate text-foreground">{table.name.split("(")[0]}</span>
                      {table.is_active ? (
                        <Badge variant="outline" className="text-xs text-emerald-600 border-emerald-500/30">
                          Ativo
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs text-muted-foreground">
                          Inativo
                        </Badge>
                      )}
                    </div>

                    <div className="text-lg font-mono font-bold text-foreground">
                      {formatMoney(finalFee)}
                    </div>

                    <div className="text-xs text-muted-foreground flex items-center justify-between pt-1">
                      <span>{simKm} km {simIncludeHelper && "+ Ajudante"}</span>
                      {appliedMinFare && (
                        <span className="text-warning-strong font-bold">(Piso Mínimo)</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ── GRID DE CONFIGURAÇÃO DOS MODAIS E TARIFAS ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {tables.map((table: PriceTableItem) => (
              <div
                key={table.service_type}
                className="rounded-lg bg-card p-6 border border-border/70 space-y-5 transition-colors duration-200"
              >
                <div className="flex items-center justify-between pb-3 border-b border-border/50">
                  <div className="flex items-center gap-3">
                    <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
                      {table.service_type === "moving_truck" ? (
                        <Boxes className="size-5" />
                      ) : table.service_type === "freight_van" ? (
                        <Truck className="size-5" />
                      ) : table.service_type === "ride_car" ? (
                        <Car className="size-5" />
                      ) : (
                        <Zap className="size-5" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-foreground leading-tight">{table.name}</h3>
                      <Badge variant="outline" className="text-xs uppercase font-mono mt-1">
                        {table.service_type}
                      </Badge>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold select-none bg-muted/30 px-3 py-2 min-h-11 sm:min-h-9 rounded-lg border border-border/60">
                    <input
                      type="checkbox"
                      checked={table.is_active}
                      onChange={(e) => handleUpdate(table.service_type, "is_active", e.target.checked)}
                      className="rounded border-border text-primary size-4 cursor-pointer"
                    />
                    <span className={table.is_active ? "text-foreground font-bold" : "text-muted-foreground"}>
                      {table.is_active ? "Ativo" : "Inativo"}
                    </span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-muted-foreground">Tarifa de Saída (Base)</Label>
                    <CurrencyField
                      value={table.base_fee_cents}
                      onChange={(cents) => handleUpdate(table.service_type, "base_fee_cents", cents || 0)}
                      placeholder="0,00"
                      className="h-11 min-h-11 text-sm font-mono rounded-lg bg-background border-border/80"
                    />
                    <p className="text-xs text-muted-foreground">Valor fixo de partida</p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-muted-foreground">Valor por KM Rodado</Label>
                    <CurrencyField
                      value={table.km_rate_cents}
                      onChange={(cents) => handleUpdate(table.service_type, "km_rate_cents", cents || 0)}
                      placeholder="0,00"
                      className="h-11 min-h-11 text-sm font-mono rounded-lg bg-background border-border/80"
                    />
                    <p className="text-xs text-muted-foreground">Adicional por KM linear</p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-muted-foreground">Corrida Mínima</Label>
                    <CurrencyField
                      value={table.min_fare_cents}
                      onChange={(cents) => handleUpdate(table.service_type, "min_fare_cents", cents || 0)}
                      placeholder="0,00"
                      className="h-11 min-h-11 text-sm font-mono rounded-lg bg-background border-border/80"
                    />
                    <p className="text-xs text-muted-foreground">Piso mínimo cobrado</p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-muted-foreground">Taxa de Ajudante / Carga</Label>
                    <CurrencyField
                      value={table.helper_fee_cents}
                      onChange={(cents) => handleUpdate(table.service_type, "helper_fee_cents", cents || 0)}
                      placeholder="0,00"
                      className="h-11 min-h-11 text-sm font-mono rounded-lg bg-background border-border/80"
                    />
                    <p className="text-xs text-muted-foreground">Mão de obra extra</p>
                  </div>
                </div>

                {/* Estimativa de Referência (5 km) */}
                <div className="p-4 rounded-lg bg-muted/20 border border-border/60 flex items-center justify-between text-xs">
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground font-medium">Estimativa para 5 km:</span>
                    <p className="font-bold text-foreground font-mono">
                      {formatMoney(
                        Math.max(
                          table.min_fare_cents,
                          table.base_fee_cents + (table.km_rate_cents * 5),
                        )
                      )}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs font-mono">
                    Cálculo em tempo real
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
