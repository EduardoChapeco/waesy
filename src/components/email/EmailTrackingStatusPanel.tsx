import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Mail, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmailTrackingBadge } from "@/components/email/EmailTrackingBadge";
import { getEmailTrackingStatus } from "@/services/email-tracking.functions";
import { formatDate } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export type EmailTrackingEntityType =
  | "proposal"
  | "invoice"
  | "contract"
  | "ticket"
  | "crm_lead"
  | "corporate_email"
  | "general";

interface EmailTrackingLogEntry {
  id: string;
  recipient_email: string;
  subject: string | null;
  first_opened_at: string | null;
  last_opened_at: string | null;
  open_count: number | null;
  is_proxy_prefetch_suspected: boolean | null;
  created_at: string;
}

interface EmailTrackingStatusData {
  logs: EmailTrackingLogEntry[];
  hasOpened: boolean;
  totalOpens: number;
  lastOpenedAt: string | null;
  proxySuspected: boolean;
}

export interface EmailTrackingStatusPanelProps {
  storeId?: string;
  entityType: EmailTrackingEntityType;
  entityId?: string | null;
  variant?: "card" | "embedded";
  className?: string;
}

export function EmailTrackingStatusPanel({
  storeId,
  entityType,
  entityId,
  variant = "card",
  className,
}: EmailTrackingStatusPanelProps) {
  const [data, setData] = useState<EmailTrackingStatusData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!entityId) {
      setData(null);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await getEmailTrackingStatus({
        data: {
          storeId,
          entityType,
          entityId,
        },
      });
      setData(res as EmailTrackingStatusData);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Não foi possível consultar o rastreamento.";
      setErrorMessage(msg);
      setData(null);
    } finally {
      setIsLoading(false);
    }
  }, [storeId, entityType, entityId]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  if (!entityId) {
    return null;
  }

  const containerClass =
    variant === "embedded"
      ? cn("space-y-3 border-t border-border pt-3", className)
      : cn("space-y-3 rounded-xl border border-border bg-card p-4", className);

  return (
    <section aria-label="Status de leitura de e-mail" className={containerClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Mail className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <h3 className="text-xs font-semibold text-foreground truncate">
            Rastreamento de Leitura
          </h3>
          {data && data.logs.length > 0 && (
            <EmailTrackingBadge
              hasOpened={data.hasOpened}
              totalOpens={data.totalOpens}
              lastOpenedAt={data.lastOpenedAt}
              proxySuspected={data.proxySuspected}
            />
          )}
        </div>

        <Button
          type="button"
          variant="ghost"
          onClick={() => void loadStatus()}
          disabled={isLoading}
          aria-label="Atualizar status de leitura de e-mail"
          className="h-11 min-h-11 px-3 text-xs gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RefreshCw
            className={cn(
              "size-4",
              isLoading && "animate-spin motion-reduce:animate-none",
            )}
            aria-hidden="true"
          />
          <span>Atualizar</span>
        </Button>
      </div>

      {isLoading && !data ? (
        <div aria-busy="true" className="space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-destructive/10 p-3 text-xs text-foreground"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AlertCircle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
            <span className="break-words">{errorMessage}</span>
          </span>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadStatus()}
            className="h-11 min-h-11 px-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Tentar novamente
          </Button>
        </div>
      ) : !data || data.logs.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nenhum envio rastreado para este registro.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {data.logs.map((log) => {
            const opens = Number(log.open_count || 0);
            return (
              <li
                key={log.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2"
              >
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-xs font-medium text-foreground">
                    {log.recipient_email}
                  </p>
                  {log.subject && (
                    <p className="truncate text-xs text-muted-foreground">{log.subject}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>Enviado em {formatDate(log.created_at)}</span>
                    {log.is_proxy_prefetch_suspected && (
                      <span className="inline-flex items-center gap-1 text-warning-strong">
                        <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
                        <span>Possível proxy de privacidade</span>
                      </span>
                    )}
                  </div>
                </div>

                <EmailTrackingBadge
                  hasOpened={opens > 0}
                  totalOpens={opens}
                  lastOpenedAt={log.last_opened_at}
                  proxySuspected={Boolean(log.is_proxy_prefetch_suspected)}
                  className="shrink-0 self-start sm:self-center"
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
