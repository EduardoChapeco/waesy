import React, { useEffect, useState } from "react";
import { ExternalLink, Loader2, Mail } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { listCustomerEmailThreads } from "@/services/corporate-email.functions";
import {
  EmailTrackingStatusPanel,
  type EmailTrackingEntityType,
} from "@/components/email/EmailTrackingStatusPanel";

interface CustomerEmailHistoryPanelProps {
  storeId?: string;
  customerId?: string | null;
  customerEmail?: string | null;
  pnrLocator?: string | null;
  trackingEntityType?: EmailTrackingEntityType;
  trackingEntityId?: string | null;
}

export function CustomerEmailHistoryPanel({
  storeId,
  customerId,
  customerEmail,
  pnrLocator,
  trackingEntityType,
  trackingEntityId,
}: CustomerEmailHistoryPanelProps) {
  const [loading, setLoading] = useState(false);
  const [threads, setThreads] = useState<any[]>([]);

  useEffect(() => {
    if (!storeId || (!customerId && !customerEmail && !pnrLocator)) {
      setThreads([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    listCustomerEmailThreads({
      data: {
        storeId,
        customerId: customerId || null,
        customerEmail: customerEmail && customerEmail.includes("@") ? customerEmail : null,
        pnrLocator: pnrLocator || null,
        limit: 8,
      },
    })
      .then((res) => {
        if (!cancelled) setThreads(res?.threads || []);
      })
      .catch(() => {
        if (!cancelled) setThreads([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [storeId, customerId, customerEmail, pnrLocator]);

  if (!customerId && !customerEmail && !pnrLocator) return null;

  const effectiveTrackingEntityId =
    trackingEntityId ?? (threads[0]?.id ? String(threads[0].id) : null);
  const effectiveTrackingEntityType: EmailTrackingEntityType =
    trackingEntityType ?? (trackingEntityId ? "crm_lead" : "corporate_email");

  return (
    <div className="rounded-xl border border-border bg-card p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground flex items-center gap-2">
          <Mail className="size-3.5 text-primary" />
          <span>E-mails Trocados ({threads.length})</span>
        </span>
        <a
          href="/workspace/atendimento/email"
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1"
        >
          <span>Abrir Caixa</span>
          <ExternalLink className="size-3" />
        </a>
      </div>

      {loading ? (
        <div className="py-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
          <span>Buscando e-mails...</span>
        </div>
      ) : threads.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nenhum e-mail corporativo vinculado a este contato ou PNR.
        </p>
      ) : (
        <div className="space-y-2">
          {threads.map((t) => (
            <a
              key={t.id}
              href={`/workspace/atendimento/email?threadId=${t.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-lg border border-border/70 bg-background p-3 hover:bg-muted/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground truncate">{t.subject}</span>
                <Badge variant="outline" className="text-xs font-mono shrink-0">
                  {t.trace_hash}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground truncate mt-1">
                {t.ai_summary || t.snippet || t.from_email}
              </p>
            </a>
          ))}
        </div>
      )}

      {storeId && effectiveTrackingEntityId && (
        <EmailTrackingStatusPanel
          storeId={storeId}
          entityType={effectiveTrackingEntityType}
          entityId={effectiveTrackingEntityId}
          variant="embedded"
        />
      )}
    </div>
  );
}
