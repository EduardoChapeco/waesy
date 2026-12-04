import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock3, MessageSquare, RefreshCw, ServerCog, Users } from "lucide-react";
import {
  formatOperationalWorkerStatusLabel,
  getWhatsAppOperationsMetrics,
  resolveOperationalWorkerStatus,
  type WhatsAppOperationsMetricsDTO,
} from "@/services/whatsapp-operations-metrics.functions";
import { getRealtimeChannel } from "@/services/realtime-channel";

function number(value: unknown) { return Number(value || 0).toLocaleString("pt-BR"); }
function milliseconds(value: unknown) { const n = Math.round(Number(value || 0)); return n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)} s`; }
function seconds(value: unknown) { const n = Math.round(Number(value || 0)); return n < 60 ? `${n}s` : `${Math.round(n / 60)}min`; }
function healthClass(status: "healthy" | "degraded" | "inactive") {
  if (status === "healthy") return "text-success";
  if (status === "degraded") return "text-destructive";
  return "text-muted-foreground";
}

export function WhatsAppOperationsMetricsPanel({ storeId }: { storeId?: string } = {}) {
  const [metrics, setMetrics] = useState<WhatsAppOperationsMetricsDTO | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let debounceTimer: number | null = null;
    const refresh = async () => {
      try {
        const value = await getWhatsAppOperationsMetrics({
          data: storeId ? { storeId } : {},
        });
        if (!disposed && value) { setMetrics(value); setUpdatedAt(value.generated_at); setError(null); }
      } catch (cause) {
        if (!disposed) setError(cause instanceof Error ? cause.message : "Não foi possível consultar a telemetria WhatsApp.");
      } finally { if (!disposed) setLoading(false); }
    };
    const scheduleRefresh = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void refresh();
      }, 600);
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    const storeFilter = storeId ? `store_id=eq.${storeId}` : undefined;
    const { channel, ensureAuth, unsubscribe } = getRealtimeChannel(
      `whatsapp-operations-metrics:${storeId || "default"}`,
    );
    void (ensureAuth?.());
    channel
      ?.on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_outbox", ...(storeFilter ? { filter: storeFilter } : {}) }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_outbox_attempts" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_threads", ...(storeFilter ? { filter: storeFilter } : {}) }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_channel_live_state", ...(storeFilter ? { filter: storeFilter } : {}) }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_history_sync_jobs", ...(storeFilter ? { filter: storeFilter } : {}) }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_worker_heartbeats" }, scheduleRefresh)
      .subscribe();
    return () => {
      disposed = true;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [storeId]);

  const topAgents = useMemo(() => [...(metrics?.agents || [])].sort((a, b) => b.open_threads - a.open_threads).slice(0, 3), [metrics?.agents]);
  if (loading && !metrics) return <section className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">Carregando telemetria operacional WhatsApp...</section>;
  if (!metrics) return <section className="rounded-lg border border-destructive bg-destructive/10 p-4 text-sm text-destructive">{error || "Telemetria WhatsApp indisponível."}</section>;

  const queueTotal = metrics.queue.pending + metrics.queue.processing + metrics.queue.failed;
  const resolvedWorkerStatus = resolveOperationalWorkerStatus({
    rawStatus: metrics.health?.worker_status,
    outboxPending: metrics.queue.pending,
    outboxFailed: metrics.queue.failed,
    outboxDeadLetter: metrics.queue.dead_letter,
    workerCount: metrics.health?.worker_count,
  });
  const hasFailures = metrics.queue.failed > 0 || metrics.queue.dead_letter > 0 || metrics.queue.retryable_failures_24h > 0;
  return (
    <section className="rounded-xl border border-border/60 bg-card p-4 motion-reduce:transition-none" aria-label="Telemetria operacional do WhatsApp">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><Activity className="size-4 text-success" /> Operação da Fila</h2>
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><span>{updatedAt && new Date(updatedAt).toLocaleTimeString("pt-BR")}</span><RefreshCw className={`size-4 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`} /></div>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <div className="rounded-lg bg-muted p-3"><p className="text-xs text-muted-foreground">Fila ativa</p><strong>{number(queueTotal)}</strong><p className="text-xs text-muted-foreground">mais antiga: {seconds(metrics.queue.oldest_pending_seconds)}</p></div>
        <div className="rounded-lg bg-warning/10 p-3"><p className="text-xs text-muted-foreground">Falhas (24h)</p><strong>{number(metrics.queue.failed)} / {number(metrics.queue.retryable_failures_24h)}</strong></div>
        <div className="rounded-lg bg-destructive/10 p-3"><p className="text-xs text-muted-foreground">Não entregues</p><strong>{number(metrics.queue.dead_letter)}</strong></div>
        <div className="rounded-lg bg-accent p-3"><p className="text-xs text-muted-foreground">Tempo de entrega</p><strong>{milliseconds(metrics.queue.p95_latency_ms_24h)}</strong><p className="text-xs text-muted-foreground">envios: {number(metrics.queue.throughput_24h)} / 24h</p></div>
        <div className="rounded-lg bg-muted/60 p-3"><p className="text-xs text-muted-foreground">Processamento</p><strong className={healthClass(resolvedWorkerStatus)}>{formatOperationalWorkerStatusLabel(resolvedWorkerStatus)}</strong><p className="text-xs text-muted-foreground">{number(metrics.health.worker_count)} ativo(s)</p></div>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <div className="rounded-lg bg-muted/40 p-3 space-y-1"><p className="mb-2 flex items-center gap-2 text-xs font-semibold"><MessageSquare className="size-4" /> Conversas</p><div className="flex justify-between text-xs"><span>Abertas</span><strong>{number(metrics.conversations.open)}</strong></div><div className="flex justify-between text-xs"><span>Sem atendente</span><strong>{number(metrics.conversations.unassigned)}</strong></div><div className="flex justify-between text-xs"><span>1ª resposta média / P95</span><strong>{seconds(metrics.conversations.first_response_avg_seconds)} / {seconds(metrics.conversations.first_response_p95_seconds)}</strong></div></div>
        <div className="rounded-lg bg-muted/40 p-3 space-y-1"><p className="mb-2 flex items-center gap-2 text-xs font-semibold"><Users className="size-4" /> Maior carga</p>{topAgents.length ? topAgents.map((agent) => <div key={agent.profile_id} className="flex justify-between text-xs"><span className="truncate">{agent.profile_id.slice(0, 8)}...</span><span>{agent.open_threads} abertas / {seconds(agent.avg_first_response_seconds)}</span></div>) : <span className="text-xs text-muted-foreground">Nenhum atendimento atribuído.</span>}</div>
        <div className="rounded-lg bg-muted/40 p-3 space-y-1"><p className="mb-2 flex items-center gap-2 text-xs font-semibold"><ServerCog className="size-4" /> Canais de Envio (24h)</p>{metrics.providers.length ? metrics.providers.slice(0, 3).map((provider) => <div key={provider.provider} className="flex justify-between gap-2 text-xs"><span className="truncate">{provider.provider === "meta_cloud_api" ? "Meta Cloud Oficial" : provider.provider === "evolution_api" ? "WhatsApp Web" : provider.provider}</span><span>{number(provider.accepted)}/{number(provider.attempts)} / {milliseconds(provider.p95_duration_ms)}</span></div>) : <span className="text-xs text-muted-foreground">Nenhuma tentativa registrada.</span>}</div>
      </div>
      {error && <p className="mt-3 text-xs text-warning-strong">Atualização parcial: {error}</p>}
      {hasFailures ? <p className="mt-3 flex items-center gap-2 text-xs text-warning-strong"><AlertTriangle className="size-3.5" /> Existem falhas de envio que exigem acompanhamento operacional.</p> : <p className="mt-3 flex items-center gap-2 text-xs text-success"><CheckCircle2 className="size-3.5" /> Filas sem falhas registradas no período consultado.</p>}
      <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="size-4" /> Última verificação: {metrics.health.worker_last_seen_at ? new Date(metrics.health.worker_last_seen_at).toLocaleString("pt-BR") : "aguardando atividade"}</p>
    </section>
  );
}
