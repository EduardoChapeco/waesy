/**
 * EmailTrackingBadge.tsx — Live Email Read Indicator for CRM, Proposals, Invoices, and Contracts.
 * WCAG 2.2 AA, zero hardcoded hex colors, zero emojis.
 */

import React from "react";
import { MailCheck, Mail } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EmailTrackingBadgeProps {
  hasOpened: boolean;
  totalOpens: number;
  lastOpenedAt?: string | null;
  proxySuspected?: boolean;
  className?: string;
}

function formatRelativeLabel(iso?: string | null): string {
  if (!iso) return "";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `há ${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  return `há ${diffDay}d`;
}

export function EmailTrackingBadge({
  hasOpened,
  totalOpens,
  lastOpenedAt,
  proxySuspected = false,
  className,
}: EmailTrackingBadgeProps) {
  if (!hasOpened) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-muted-foreground",
          className,
        )}
      >
        <Mail className="size-3.5 shrink-0" aria-hidden="true" />
        <span>Enviado</span>
      </span>
    );
  }

  const when = formatRelativeLabel(lastOpenedAt);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border bg-primary/10 px-3 py-1 text-xs font-medium text-foreground",
        className,
      )}
      title={
        proxySuspected
          ? "Abertura detectada (possível pré-carregamento por proxy de privacidade)"
          : "E-mail aberto pelo destinatário"
      }
    >
      <MailCheck className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span>
        Lido {when ? `${when} · ` : ""}
        {totalOpens}x
      </span>
    </span>
  );
}
