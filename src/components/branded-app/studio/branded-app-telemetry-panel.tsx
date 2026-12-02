import { QrCode, DeviceMobile, Desktop, DeviceTabletCamera, ArrowsClockwise } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { formatDate } from "@/lib/datetime";
import type { PwaTelemetrySummary } from "@/services/pwa.functions";

export interface BrandedAppTelemetryPanelProps {
  telemetry?: PwaTelemetrySummary;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  appUrl: string;
  storeName: string;
}

export function BrandedAppTelemetryPanel({
  telemetry,
  isLoading,
  isError,
  onRetry,
  appUrl,
  storeName,
}: BrandedAppTelemetryPanelProps) {
  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Erro ao carregar telemetria do aplicativo"
        description="Não foi possível consultar os eventos de instalação e acesso no momento."
        onRetry={onRetry}
      />
    );
  }

  const totalPlatformEvents =
    (telemetry?.platformBreakdown?.ios || 0) +
    (telemetry?.platformBreakdown?.android || 0) +
    (telemetry?.platformBreakdown?.desktop || 0) +
    (telemetry?.platformBreakdown?.other || 0);

  const platformRows = [
    { key: "android", label: "Android / Chrome PWA", count: telemetry?.platformBreakdown?.android || 0, Icon: DeviceMobile },
    { key: "ios", label: "iPhone / iPad (iOS Safari)", count: telemetry?.platformBreakdown?.ios || 0, Icon: DeviceTabletCamera },
    { key: "desktop", label: "Desktop (Windows / Mac)", count: telemetry?.platformBreakdown?.desktop || 0, Icon: Desktop },
    { key: "other", label: "Outros Navegadores", count: telemetry?.platformBreakdown?.other || 0, Icon: ArrowsClockwise },
  ];

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      toast.success("Link do aplicativo copiado!");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  return (
    <div className="space-y-5">
      {/* KPIs reais sem dados sintéticos — grade 2x2 container-safe (nunca espremida em 4 colunas) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-border bg-background p-4 space-y-1 min-w-0">
          <span className="text-xs font-medium text-muted-foreground block leading-snug">
            Instalações Confirmadas
          </span>
          <p className="text-2xl font-black font-mono tabular-nums text-foreground">
            {telemetry?.totalInstalls ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-background p-4 space-y-1 min-w-0">
          <span className="text-xs font-medium text-muted-foreground block leading-snug">
            Convites Exibidos
          </span>
          <p className="text-2xl font-black font-mono tabular-nums text-foreground">
            {telemetry?.promptsShown ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-background p-4 space-y-1 min-w-0">
          <span className="text-xs font-medium text-muted-foreground block leading-snug">
            Aberturas em Modo App
          </span>
          <p className="text-2xl font-black font-mono tabular-nums text-foreground">
            {telemetry?.appOpens ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-background p-4 space-y-1 min-w-0">
          <span className="text-xs font-medium text-muted-foreground block leading-snug">
            Conversão do Convite
          </span>
          <p className="text-2xl font-black font-mono tabular-nums text-foreground">
            {telemetry?.conversionRatePct ?? 0}%
          </p>
        </div>
      </div>

      {/* Seções em pilha vertical limpa (100% da largura da gaveta, zero colisão de colunas) */}
      <div className="space-y-4">
        {/* Distribuição por Plataforma */}
        <section className="rounded-xl border border-border bg-background p-4 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-foreground">
              Plataformas dos Clientes
            </h3>
            <Badge variant="outline" className="font-mono tabular-nums shrink-0">
              {totalPlatformEvents} eventos
            </Badge>
          </div>
          <div className="space-y-3">
            {platformRows.map(({ key, label, count, Icon }) => {
              const pct = totalPlatformEvents > 0 ? Math.round((count / totalPlatformEvents) * 100) : 0;
              return (
                <div key={key} className="space-y-2">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="flex items-center gap-2 font-semibold text-foreground min-w-0">
                      <Icon className="size-4 text-primary shrink-0" weight="bold" />
                      <span className="break-words">{label}</span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-muted-foreground shrink-0">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-colors"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Kit de Distribuição QR Code */}
        <section className="rounded-xl border border-border bg-background p-4 space-y-4 min-w-0">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <QrCode className="size-4 text-primary shrink-0" weight="bold" />
            <span>Kit de Balcão &amp; QR</span>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="p-2 rounded-xl border border-border bg-card shrink-0">
              <img
                src={generateQrCodeDataUri(appUrl)}
                alt={`QR Code oficial do App de ${storeName}`}
                className="size-28 block"
              />
            </div>
            <div className="flex-1 min-w-0 w-full space-y-3">
              <p className="text-xs font-mono text-muted-foreground bg-muted/40 border border-border/60 rounded-lg px-3 py-2 break-all">
                {appUrl}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyShareUrl}
                className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Copiar Link Oficial
              </Button>
            </div>
          </div>
        </section>

        {/* Timeline de Eventos Reais */}
        <section className="rounded-xl border border-border bg-background p-4 space-y-4 min-w-0">
          <h3 className="text-sm font-bold text-foreground">
            Atividade Recente
          </h3>
          {Array.isArray(telemetry?.recentEvents) && telemetry.recentEvents.length > 0 ? (
            <ul className="space-y-2">
              {telemetry.recentEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-2 border-b border-border/50 pb-2 last:border-b-0 last:pb-0 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{ev.eventType}</p>
                    <p className="text-muted-foreground truncate">{ev.platform || "web"}</p>
                  </div>
                  <span className="font-mono text-muted-foreground shrink-0">
                    {formatDate(ev.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="Sem eventos registrados ainda"
              description="Assim que clientes abrirem ou instalarem seu App, os eventos aparecerão aqui."
            />
          )}
        </section>
      </div>
    </div>
  );
}
