import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Clock3, Loader2, ShieldCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listPendingAiChatApprovals, reviewAiChatAction } from "@/services/ai-conversations.functions";
import { getBrowserClient } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type ApprovalRow = {
  id: string;
  action_type: string;
  tool_name?: string | null;
  action_tier?: string | null;
  target_ref?: string | null;
  payload: Record<string, unknown>;
  status: "pending" | "awaiting_approval" | "approved" | "rejected" | "expired" | "failed" | "consumed";
  requested_at: string;
  expires_at: string;
  store_id: string | null;
  user_id: string;
};

const TIER_LABELS: Record<string, string> = {
  EXTERNAL_WRITE: "Escrita externa",
  FINANCIAL: "Financeiro",
  IRREVERSIBLE: "Irreversível",
  WRITE: "Escrita",
  READ: "Leitura",
};

const ACTION_LABELS: Record<string, string> = {
  request_travel_quote: "Solicitação de cotação",
  submit_legal_demand: "Demanda jurídica",
  publish_ad: "Publicação de anúncio",
  email_send_corporate: "Envio de e-mail corporativo",
  email_forward_to_whatsapp: "Encaminhar e-mail para WhatsApp",
  connector_github_ops: "Operação no GitHub",
  connector_vercel_deploy: "Deploy na Vercel",
  connector_slack_post: "Mensagem no Slack",
  connector_notion_ops: "Escrita no Notion",
  transact_unified_listing: "Transação em anúncio unificado",
};

function getActionLabel(actionType: string, toolName?: string | null): string {
  const key = toolName || actionType;
  return ACTION_LABELS[key] || ACTION_LABELS[actionType] || key.replaceAll("_", " ");
}

const SENSITIVE_KEYS = /token|secret|password|credential|authorization|apikey|api_key/i;

function summarizePayload(payload: Record<string, unknown>) {
  const FRIENDLY_KEYS: Record<string, string> = {
    destination: "Destino",
    daysCount: "Duração (dias)",
    duration_days: "Duração (dias)",
    passengers_count: "Passageiros",
    hotel_category: "Categoria de Hotel",
    estimated_budget_cents: "Orçamento Estimado",
    demand_title: "Título da Demanda",
    area: "Área Jurídica",
    campaign_name: "Campanha",
    toEmails: "Destinatários",
    fromEmail: "Remetente",
    subject: "Assunto",
    bodyText: "Mensagem",
    repoName: "Repositório",
    projectName: "Projeto",
    channel: "Canal",
    pageTitle: "Página",
    chatThreadId: "Atendimento",
    action: "Operação",
  };

  return Object.entries(payload)
    .filter(([key, value]) => !SENSITIVE_KEYS.test(key) && value !== null && value !== undefined && value !== "")
    .filter(([key]) => key !== "days" && key !== "checklist" && key !== "documents" && key !== "storeId" && key !== "approvedExecution")
    .slice(0, 4)
    .map(([key, value]) => {
      let text = "";
      if (key.includes("cents") && typeof value === "number") {
        text = `R$ ${(value / 100).toFixed(2).replace(".", ",")}`;
      } else if (Array.isArray(value)) {
        text = value.map((item) => String(item)).join(", ").slice(0, 100);
      } else if (typeof value === "object") {
        text = JSON.stringify(value).slice(0, 80);
      } else {
        text = String(value).slice(0, 100);
      }
      return { key: FRIENDLY_KEYS[key] || key.replaceAll("_", " "), value: text };
    });
}

function formatRemaining(expiresAt: string) {
  const remainingMs = new Date(expiresAt).getTime() - Date.now();
  if (remainingMs <= 0) return "Expirada";
  const hours = Math.floor(remainingMs / 3_600_000);
  if (hours > 0) return `Expira em ${hours}h`;
  return `Expira em ${Math.max(1, Math.floor(remainingMs / 60_000))}min`;
}

export function CopilotApprovalPanel({ currentUserId }: { currentUserId?: string }) {
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  const loadApprovals = useCallback(async () => {
    if (!currentUserId) {
      setApprovals([]);
      return;
    }
    setLoading(true);
    try {
      const data = await listPendingAiChatApprovals({ data: { limit: 10 } });
      setApprovals((data || []) as ApprovalRow[]);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar aprovações.");
    } finally {
      setLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void loadApprovals();
    if (!currentUserId) return;
    let channel: ReturnType<ReturnType<typeof getBrowserClient>["channel"]> | null = null;
    try {
      const client = getBrowserClient();
      channel = client
        .channel(`copilot-approvals-${currentUserId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "copilot_action_approvals" }, () => {
          void loadApprovals();
        })
        .subscribe();
    } catch {
      // O carregamento inicial continua funcional quando realtime estiver indisponível.
    }
    return () => {
      if (channel) getBrowserClient().removeChannel(channel);
    };
  }, [currentUserId, loadApprovals]);

  const pendingCountLabel = useMemo(() => `${approvals.length} pendente${approvals.length === 1 ? "" : "s"}`, [approvals.length]);

  const review = async (approvalId: string, decision: "approve" | "reject") => {
    setReviewingId(approvalId);
    try {
      const result = await reviewAiChatAction({
        data: {
          approvalId,
          decision,
          reason: decision === "reject" ? rejectReasons[approvalId]?.trim() || undefined : undefined,
        },
      });
      if (result.status === "rejected") {
        setApprovals((previous) => previous.filter((item) => item.id !== approvalId));
        setLastFeedback("Solicitação rejeitada. Nenhuma ação foi executada.");
      } else if (result.status === "approved") {
        setApprovals((previous) => previous.filter((item) => item.id !== approvalId));
        setLastFeedback("Ação aprovada e encaminhada para execução.");
      } else if (result.status === "failed") {
        setError("A aprovação foi processada, mas a execução falhou.");
        await loadApprovals();
      }
      if (result.status !== "failed") {
        setError(null);
      }
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "Não foi possível revisar a aprovação.");
      await loadApprovals();
    } finally {
      setReviewingId(null);
    }
  };

  if (!currentUserId || (approvals.length === 0 && !error && !lastFeedback)) return null;

  return (
    <section aria-label="Aprovações pendentes do Assessor" className="mx-auto w-full max-w-3xl rounded-lg border border-warning/30 bg-warning/5 p-3 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <div className="mt-1 rounded-md bg-warning/15 p-2 text-warning-strong">
            <ShieldCheck className="size-4" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-foreground">Revisão humana necessária</h2>
            <p className="mt-1 text-2xs text-muted-foreground">
              {approvals.length > 0
                ? `${pendingCountLabel}. Nenhuma ação externa será executada sem confirmação.`
                : error
                  ? "Falha ao consultar aprovações pendentes."
                  : "Fila de aprovações atualizada."}
            </p>
          </div>
        </div>
        {loading && <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-muted-foreground" />}
      </div>

      {lastFeedback && !error && (
        <div role="status" className="mt-3 flex items-center justify-between gap-2 rounded-md border border-success/30 bg-success/5 p-2 text-2xs text-success">
          <span>{lastFeedback}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setLastFeedback(null)} className="h-11 min-h-11 px-2 text-2xs">
            Fechar
          </Button>
        </div>
      )}

      {error && (
        <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-2xs text-destructive">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-1 size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadApprovals()}
            disabled={loading}
            className="h-11 min-h-11 px-3 text-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Tentar novamente
          </Button>
        </div>
      )}

      <div className="mt-3 space-y-2">
        {approvals.map((approval) => {
          const isExpired = new Date(approval.expires_at).getTime() <= Date.now();
          const tierLabel = approval.action_tier ? TIER_LABELS[approval.action_tier] || approval.action_tier : null;
          return (
          <article key={approval.id} className="rounded-lg border border-border/70 bg-background/80 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-semibold text-foreground">{getActionLabel(approval.action_type, approval.tool_name)}</h3>
                <Badge variant="outline" className="text-2xs">
                  {approval.status === "awaiting_approval" ? "Aguardando" : "Pendente"}
                </Badge>
                {tierLabel && (
                  <Badge variant="outline" className="text-2xs border-warning/40 text-warning-strong">
                    {tierLabel}
                  </Badge>
                )}
              </div>
              <span className={cn("inline-flex items-center gap-1 text-2xs", isExpired ? "text-destructive" : "text-muted-foreground")}>
                <Clock3 className="size-4" />
                {formatRemaining(approval.expires_at)}
              </span>
            </div>

            {approval.target_ref && (
              <p className="mt-1 text-2xs text-muted-foreground break-all">
                Alvo: <span className="font-mono text-foreground">{approval.target_ref}</span>
              </p>
            )}

            <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
              {summarizePayload(approval.payload).map((item) => (
                <div key={`${approval.id}-${item.key}`} className="min-w-0 text-2xs">
                  <dt className="inline capitalize text-muted-foreground">{item.key}: </dt>
                  <dd className="inline break-words text-foreground">{item.value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
              <Input
                value={rejectReasons[approval.id] || ""}
                onChange={(event) => setRejectReasons((previous) => ({ ...previous, [approval.id]: event.target.value }))}
                placeholder="Motivo da rejeição (opcional)"
                maxLength={500}
                className="h-11 text-2xs sm:max-w-xs"
                aria-label="Motivo da rejeição"
              />
              <Button type="button" variant="outline" size="sm" disabled={reviewingId === approval.id} onClick={() => void review(approval.id, "reject")} className="h-11 gap-1 text-2xs text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <X className="size-4" /> Rejeitar
              </Button>
              <Button type="button" size="sm" disabled={reviewingId === approval.id || isExpired} onClick={() => void review(approval.id, "approve")} className="h-11 gap-1 text-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {reviewingId === approval.id ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Check className="size-4" />}
                {isExpired ? "Expirada" : "Aprovar e executar"}
              </Button>
            </div>
          </article>
          );
        })}
      </div>
    </section>
  );
}
