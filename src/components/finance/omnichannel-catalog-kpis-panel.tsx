import { useQuery } from "@tanstack/react-query";
import { BarChart3, BookOpen, Globe, Wallet } from "lucide-react";
import { getOmnichannelCatalogKpisFn } from "@/services/catalog-portfolios.functions";
import { formatMoney } from "@/lib/money";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/state/states";

export function OmnichannelCatalogKpisPanel() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["omnichannel-catalog-kpis"],
    queryFn: () => getOmnichannelCatalogKpisFn({}),
    staleTime: 60_000,
  });

  if (isLoading) {
    return <div className="h-32 rounded-xl bg-muted/40 animate-pulse motion-reduce:animate-none" />;
  }

  if (isError) {
    return (
      <ErrorState
        title="Falha ao carregar KPIs"
        description="Não foi possível consolidar os dados por catálogo e canal."
        onRetry={() => refetch()}
      />
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-card border border-border">
          <p className="text-xs text-muted-foreground font-medium">Pedidos Omnichannel</p>
          <p className="text-xl font-black font-mono tabular-nums text-foreground mt-1">{data.totalOrders}</p>
        </div>
        <div className="p-4 rounded-xl bg-card border border-border">
          <p className="text-xs text-muted-foreground font-medium">Receita Total</p>
          <p className="text-xl font-black font-mono tabular-nums text-foreground mt-1">
            {formatMoney(data.totalRevenueCents)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-card border border-border">
          <p className="text-xs text-muted-foreground font-medium flex items-center gap-1">
            <Wallet className="size-3.5 text-primary" aria-hidden="true" />
            Entradas / Sinais
          </p>
          <p className="text-xl font-black font-mono tabular-nums text-primary mt-1">
            {formatMoney(data.totalDownpaymentRequiredCents)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-card border border-border">
          <p className="text-xs text-muted-foreground font-medium">Saldo a Receber</p>
          <p className="text-xl font-black font-mono tabular-nums text-foreground mt-1">
            {formatMoney(data.totalBalanceDueCents)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl bg-card border border-border space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            <BookOpen className="size-4 text-primary" aria-hidden="true" />
            <span>Desempenho por Catálogo / Portfólio</span>
          </div>
          {data.byCatalog.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sem pedidos registrados no período.</p>
          ) : (
            <div className="space-y-2">
              {data.byCatalog.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 py-2 border-b border-border/40 last:border-b-0">
                  <div>
                    <p className="text-xs font-bold text-foreground">{c.label}</p>
                    <p className="text-2xs text-muted-foreground font-mono tabular-nums">{c.orders} pedido(s)</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold font-mono tabular-nums text-foreground">{formatMoney(c.total_cents)}</p>
                    {c.downpayment_cents > 0 && (
                      <Badge variant="secondary" className="text-2xs font-mono tabular-nums">
                        Entrada: {formatMoney(c.downpayment_cents)}
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-xl bg-card border border-border space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            <Globe className="size-4 text-primary" aria-hidden="true" />
            <span>Desempenho por Canal de Venda</span>
          </div>
          {data.byChannel.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sem pedidos registrados por canal.</p>
          ) : (
            <div className="space-y-2">
              {data.byChannel.map((ch) => (
                <div key={ch.key} className="flex items-center justify-between gap-2 py-2 border-b border-border/40 last:border-b-0">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-bold text-foreground">{ch.label}</p>
                      <p className="text-2xs text-muted-foreground font-mono tabular-nums">{ch.orders} pedido(s)</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold font-mono tabular-nums text-foreground">{formatMoney(ch.total_cents)}</p>
                    {ch.discount_cents > 0 && (
                      <p className="text-2xs text-muted-foreground font-mono tabular-nums">
                        Desc.: {formatMoney(ch.discount_cents)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
