import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  FileSpreadsheet,
  Inbox,
  Mail,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import { cn } from "@/lib/utils";
import {
  createLeadFromEmailThread,
  listCorporateEmailThreads,
} from "@/services/corporate-email.functions";
import { listLeadSubmissions } from "@/services/lead-forms.functions";

interface CommercialOmnichannelInboxSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  title?: string;
  onLeadCreated?: () => void;
}

type InboxFilter = "all" | "email" | "form";

export function CommercialOmnichannelInboxSheet({
  open,
  onOpenChange,
  storeId,
  title = "Inbox Comercial",
  onLeadCreated,
}: CommercialOmnichannelInboxSheetProps) {
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [emails, setEmails] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [convertingId, setConvertingId] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [emailRes, formsRes] = await Promise.all([
        listCorporateEmailThreads({
          data: {
            storeId,
            folder: "inbox",
            category: "all",
            limit: 30,
          },
        }),
        listLeadSubmissions({
          data: {
            storeId,
            crmStatus: "new",
            limit: 25,
          },
        }),
      ]);

      const rawThreads = Array.isArray((emailRes as any)?.threads)
        ? (emailRes as any).threads
        : [];
      const commercialThreads = rawThreads.filter(
        (t: any) =>
          !t.is_quarantined &&
          (t.ai_category === "commercial" ||
            t.ai_category === "urgent" ||
            t.ai_category === "general" ||
            !t.customer_id),
      );
      setEmails(commercialThreads);
      setSubmissions(Array.isArray((formsRes as any)?.submissions) ? (formsRes as any).submissions : []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Não foi possível carregar o Inbox comercial.");
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    if (open && storeId) {
      void loadInbox();
    }
  }, [open, storeId, loadInbox]);

  const handleConvertEmailToLead = async (thread: any) => {
    if (!storeId || !thread?.id) return;
    setConvertingId(thread.id);
    try {
      const res = await createLeadFromEmailThread({
        data: {
          storeId,
          threadId: thread.id,
          fullName: thread.from_name || undefined,
        },
      });
      setEmails((prev) =>
        prev.map((item) =>
          item.id === thread.id
            ? { ...item, customer_id: res.customerId || "linked" }
            : item,
        ),
      );
      toast.success(
        res.alreadyExisted
          ? "Contato já existente vinculado no funil"
          : "Oportunidade criada no funil comercial",
      );
      onLeadCreated?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao converter e-mail em lead");
    } finally {
      setConvertingId(null);
    }
  };

  const showEmails = filter === "all" || filter === "email";
  const showForms = filter === "all" || filter === "form";
  const visibleEmailCount = emails.length;
  const visibleFormCount = submissions.length;
  const totalCount =
    (showEmails ? visibleEmailCount : 0) + (showForms ? visibleFormCount : 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-xl p-0 flex flex-col bg-background pt-safe-modal pb-safe"
      >
        <SheetHeader className="px-5 py-4 border-b border-border/60 shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-2 pr-8">
            <div className="flex items-center gap-2 min-w-0">
              <Inbox className="size-4 text-primary shrink-0" />
              <SheetTitle className="text-base font-bold text-foreground truncate">
                {title}
              </SheetTitle>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void loadInbox()}
              disabled={loading}
              aria-label="Atualizar Inbox comercial"
              className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw
                className={cn(
                  "size-4",
                  loading && "animate-spin motion-reduce:animate-none",
                )}
              />
            </Button>
          </div>
          <SheetDescription className="text-xs text-muted-foreground">
            Triagem direta de e-mails corporativos e formulários recebidos para o funil.
          </SheetDescription>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {(
              [
                { id: "all", label: `Tudo (${visibleEmailCount + visibleFormCount})` },
                { id: "email", label: `E-mails (${visibleEmailCount})` },
                { id: "form", label: `Formulários (${visibleFormCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  "px-3 h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  filter === tab.id
                    ? "bg-primary/15 text-primary"
                    : "bg-muted/40 text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </SheetHeader>

        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-waesy p-4 space-y-4">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
            </div>
          ) : errorMsg ? (
            <ErrorState
              title="Erro ao carregar Inbox"
              description={errorMsg}
              onRetry={() => void loadInbox()}
            />
          ) : totalCount === 0 ? (
            <EmptyState
              title="Inbox comercial em dia"
              description="Nenhum e-mail comercial pendente ou resposta nova de formulário encontrada."
            />
          ) : (
            <>
              {showEmails && emails.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                      E-mails Corporativos
                    </span>
                    <a
                      href="/workspace/atendimento/email"
                      className="inline-flex items-center gap-1 text-2xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                    >
                      <span>Abrir Caixa</span>
                      <ExternalLink className="size-3" />
                    </a>
                  </div>

                  {emails.map((thread) => {
                    const isLinked = Boolean(thread.customer_id);
                    const isBusy = convertingId === thread.id;
                    return (
                      <div
                        key={thread.id}
                        className="rounded-xl border border-border/70 bg-card p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0 h-5 rounded-md bg-primary/10 text-primary text-3xs font-semibold">
                                <Mail className="size-3" />
                                <span>E-mail</span>
                              </span>
                              {thread.ai_category && (
                                <Badge variant="secondary" className="text-3xs px-2 py-0">
                                  {thread.ai_category}
                                </Badge>
                              )}
                              {isLinked && (
                                <Badge variant="outline" className="text-3xs px-2 py-0 text-success border-success/40">
                                  No CRM
                                </Badge>
                              )}
                            </div>
                            <h4 className="text-xs font-semibold text-foreground break-words">
                              {thread.subject || "(Sem assunto)"}
                            </h4>
                            <p className="text-2xs text-muted-foreground truncate">
                              {thread.from_name ? `${thread.from_name} · ` : ""}
                              {thread.from_email}
                            </p>
                          </div>
                          {thread.last_message_at && (
                            <span className="text-3xs font-mono text-muted-foreground shrink-0 tabular-nums">
                              {new Date(thread.last_message_at).toLocaleDateString("pt-BR", {
                                day: "2-digit",
                                month: "short",
                              })}
                            </span>
                          )}
                        </div>

                        {(thread.ai_summary || thread.snippet) && (
                          <p className="text-2xs text-muted-foreground line-clamp-2">
                            {thread.ai_summary || thread.snippet}
                          </p>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <a
                            href={`/workspace/atendimento/email?threadId=${encodeURIComponent(thread.id)}`}
                            className="inline-flex items-center gap-1 text-2xs font-medium text-muted-foreground hover:text-foreground min-h-11 sm:min-h-0 px-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span>Abrir E-mail</span>
                            <ExternalLink className="size-3" />
                          </a>

                          {!isLinked && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void handleConvertEmailToLead(thread)}
                              className="h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 text-xs font-semibold gap-1 cursor-pointer"
                            >
                              <UserPlus className="size-3" />
                              <span>{isBusy ? "Criando..." : "Criar Lead no Funil"}</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {showForms && submissions.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Respostas de Formulários
                    </span>
                    <a
                      href="/workspace/marketing/formularios"
                      className="inline-flex items-center gap-1 text-2xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                    >
                      <span>Ver Formulários</span>
                      <ExternalLink className="size-3" />
                    </a>
                  </div>

                  {submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-border/70 bg-card p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0 h-5 rounded-md bg-secondary text-secondary-foreground text-3xs font-semibold">
                              <FileSpreadsheet className="size-3" />
                              <span>Formulário</span>
                            </span>
                            {sub.lead_forms?.title && (
                              <span className="text-3xs text-muted-foreground truncate">
                                {sub.lead_forms.title}
                              </span>
                            )}
                          </div>
                          <h4 className="text-xs font-semibold text-foreground break-words">
                            {sub.contact_name || sub.contact_email || sub.contact_phone || "Novo contato"}
                          </h4>
                          <p className="text-2xs text-muted-foreground truncate">
                            {[sub.contact_email, sub.contact_phone].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        {sub.created_at && (
                          <span className="text-3xs font-mono text-muted-foreground shrink-0 tabular-nums">
                            {new Date(sub.created_at).toLocaleDateString("pt-BR", {
                              day: "2-digit",
                              month: "short",
                            })}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-end pt-1">
                        <a
                          href="/workspace/marketing/formularios"
                          className="inline-flex items-center gap-1 h-11 min-h-11 sm:h-8 sm:min-h-0 px-3 rounded-lg border border-border/70 bg-background hover:bg-muted/50 text-xs font-semibold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span>Abrir Resposta</span>
                          <ArrowRight className="size-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
