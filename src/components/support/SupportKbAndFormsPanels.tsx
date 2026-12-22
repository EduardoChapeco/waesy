import { useState, useEffect } from "react";
import { toast } from "sonner";
import {
  BookOpen,
  Plus,
  Trash2,
  Save,
  Mail,
  RefreshCw,
  ArrowRight,
  Package,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  createSupportTicket,
  getStoreSupportKnowledgeSettings,
  saveStoreSupportKnowledgeSettings,
  type StoreSupportFaqItem,
  type SupportInboundInquiryDTO,
} from "@/services/support-tickets.functions";

// ---------------------------------------------------------------------------
// 1. Solicitações vindas de Formulários (App Oficial / Site / Contato)
// ---------------------------------------------------------------------------

export interface SupportInboundFormsPanelProps {
  storeId: string;
  inquiries: SupportInboundInquiryDTO[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onTicketCreated: (ticketId: string) => void;
}

export function SupportInboundFormsPanel({
  storeId,
  inquiries,
  loading,
  error,
  onRefresh,
  onTicketCreated,
}: SupportInboundFormsPanelProps) {
  const [convertingId, setConvertingId] = useState<string | null>(null);

  const handleConvert = async (item: SupportInboundInquiryDTO) => {
    if (!storeId || convertingId) return;
    setConvertingId(item.id);
    try {
      const created = await createSupportTicket({
        data: {
          store_id: storeId,
          subject: item.subject || `Solicitação de ${item.name}`,
          category: "other",
          priority: "normal",
          channel: item.source_tag.startsWith("branded_app") ? "official_app" : "web_portal",
          customer_name: item.name,
          customer_email: item.email,
          customer_phone: item.phone,
          initial_message: item.message || "Solicitação convertida a partir de formulário.",
          attachment_urls: [],
          source_inquiry_id: item.id,
        },
      });
      toast.success(`Chamado ${created?.ticket_code || ""} aberto.`);
      onRefresh();
      if (created?.id) onTicketCreated(created.id);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao converter solicitação em chamado.");
    } finally {
      setConvertingId(null);
    }
  };

  if (error) {
    return (
      <ErrorState
        title="Falha ao carregar formulários"
        description={error}
        onRetry={onRefresh}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">Solicitações de Formulários</h2>
          <p className="text-xs text-muted-foreground">
            Entradas registradas via App Oficial, vitrine e página de contato.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={loading}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
        >
          <RefreshCw className="size-4" />
          <span>Atualizar</span>
        </Button>
      </div>

      {inquiries.length === 0 ? (
        <EmptyState
          icon={Mail}
          title="Nenhuma solicitação recebida"
          description="Formulários de contato enviados pelos clientes aparecerão aqui com vínculo ao chamado."
        />
      ) : (
        <div className="divide-y divide-border/60 rounded-xl border border-border/70 bg-card overflow-hidden">
          {inquiries.map((item) => (
            <div
              key={item.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-foreground truncate">
                    {item.subject}
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {item.source_tag.replace(/_/g, " ")}
                  </Badge>
                  {item.ticket_code && (
                    <Badge variant="secondary" className="text-xs font-mono gap-1">
                      <CheckCircle2 className="size-3 text-success-strong" />
                      <span>{item.ticket_code}</span>
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2">{item.message}</p>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{item.name}</span>
                  {item.email && <span>{item.email}</span>}
                  {item.phone && <span>{item.phone}</span>}
                  <span className="font-mono">
                    {Number.isFinite(new Date(item.submitted_at).getTime())
                      ? new Date(item.submitted_at).toLocaleString("pt-BR")
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="shrink-0">
                {item.ticket_id ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onTicketCreated(item.ticket_id!)}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                  >
                    <ExternalLink className="size-4" />
                    <span>Ver Chamado</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={convertingId === item.id}
                    onClick={() => void handleConvert(item)}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
                  >
                    <span>{convertingId === item.id ? "Abrindo..." : "Abrir Chamado"}</span>
                    <ArrowRight className="size-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Fila de Trocas & Devoluções (RMA)
// ---------------------------------------------------------------------------

export interface SupportRmaPanelProps {
  rmaRows: any[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

const RMA_STATUS_LABELS: Record<string, string> = {
  requested: "Solicitado",
  approved: "Aprovado",
  in_transit: "Em Trânsito",
  inspected: "Inspecionado",
  resolved: "Resolvido",
  rejected: "Recusado",
  cancelled: "Cancelado",
};

export function SupportRmaPanel({
  rmaRows,
  loading,
  error,
  onRefresh,
}: SupportRmaPanelProps) {
  if (error) {
    return (
      <ErrorState
        title="Falha ao carregar trocas"
        description={error}
        onRetry={onRefresh}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">Trocas & Devoluções</h2>
          <p className="text-xs text-muted-foreground">
            Solicitações de pós-venda vinculadas aos pedidos desta loja.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={loading}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
        >
          <RefreshCw className="size-4" />
          <span>Atualizar</span>
        </Button>
      </div>

      {rmaRows.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Nenhuma troca registrada"
          description="Solicitações de troca, defeito ou estorno de pedidos aparecerão nesta fila."
        />
      ) : (
        <div className="divide-y divide-border/60 rounded-xl border border-border/70 bg-card overflow-hidden">
          {rmaRows.map((rma: any) => {
            const itemsCount = Array.isArray(rma.rma_items) ? rma.rma_items.length : 0;
            const refundBrl =
              typeof rma.refund_amount_cents === "number"
                ? (rma.refund_amount_cents / 100).toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  })
                : null;
            return (
              <div
                key={rma.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      RMA {String(rma.id).slice(0, 8).toUpperCase()}
                    </span>
                    <Badge variant="outline" className="text-xs">
                      {RMA_STATUS_LABELS[rma.status] || rma.status}
                    </Badge>
                    <Badge variant="secondary" className="text-xs">
                      {rma.type === "refund" ? "Reembolso" : "Troca"}
                    </Badge>
                  </div>
                  {rma.notes && (
                    <p className="text-xs text-muted-foreground line-clamp-2">{rma.notes}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span>{itemsCount} item(ns)</span>
                    {refundBrl && <span className="font-mono">{refundBrl}</span>}
                    <span className="font-mono">
                      {Number.isFinite(new Date(rma.created_at).getTime())
                        ? new Date(rma.created_at).toLocaleDateString("pt-BR")
                        : "—"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Base de Conhecimento & FAQ da Loja
// ---------------------------------------------------------------------------

export interface SupportKnowledgePanelProps {
  storeId: string;
}

export function SupportKnowledgePanel({ storeId }: SupportKnowledgePanelProps) {
  const [knowledgeBase, setKnowledgeBase] = useState("");
  const [faqs, setFaqs] = useState<StoreSupportFaqItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newQuestion, setNewQuestion] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [newCategory, setNewCategory] = useState("Geral");

  const loadKb = async () => {
    if (!storeId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getStoreSupportKnowledgeSettings({ data: { store_id: storeId } });
      setKnowledgeBase(res.knowledgeBase);
      setFaqs(res.faqs);
    } catch (err: any) {
      setError(err?.message || "Erro ao carregar base de conhecimento.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    if (!storeId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    getStoreSupportKnowledgeSettings({ data: { store_id: storeId } })
      .then((res) => {
        if (!active) return;
        setKnowledgeBase(res.knowledgeBase);
        setFaqs(res.faqs);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || "Erro ao carregar base de conhecimento.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  const handleAddFaq = () => {
    if (newQuestion.trim().length < 3 || newAnswer.trim().length < 3) {
      toast.error("Preencha pergunta e resposta com pelo menos 3 caracteres.");
      return;
    }
    const item: StoreSupportFaqItem = {
      id: `faq-${Date.now()}`,
      question: newQuestion.trim(),
      answer: newAnswer.trim(),
      category: newCategory.trim() || "Geral",
      active: true,
    };
    setFaqs((prev) => [item, ...prev]);
    setNewQuestion("");
    setNewAnswer("");
  };

  const handleRemoveFaq = (id: string) => {
    setFaqs((prev) => prev.filter((f) => f.id !== id));
  };

  const handleSave = async () => {
    if (!storeId || saving) return;
    setSaving(true);
    try {
      await saveStoreSupportKnowledgeSettings({
        data: {
          store_id: storeId,
          knowledge_base: knowledgeBase,
          faqs,
        },
      });
      toast.success("Base de conhecimento salva.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar base de conhecimento.");
    } finally {
      setSaving(false);
    }
  };

  if (error) {
    return (
      <ErrorState
        title="Falha ao carregar base"
        description={error}
        onRetry={() => void loadKb()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-foreground">Base de Conhecimento & FAQ</h2>
          <p className="text-xs text-muted-foreground">
            Alimenta as sugestões automáticas de resposta nos chamados e o atendimento da loja.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={saving || loading}
          onClick={() => void handleSave()}
          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
        >
          <Save className="size-4" />
          <span>{saving ? "Salvando..." : "Salvar Alterações"}</span>
        </Button>
      </div>

      <div className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
        <label htmlFor="support-kb-text" className="text-xs font-semibold text-foreground block">
          Políticas & Diretrizes da Loja
        </label>
        <Textarea
          id="support-kb-text"
          rows={5}
          value={knowledgeBase}
          onChange={(e) => setKnowledgeBase(e.target.value)}
          disabled={loading}
          placeholder="Descreva prazos de entrega, trocas, reembolsos, horários e regras de atendimento..."
          className="text-xs rounded-lg"
        />
      </div>

      <div className="rounded-xl border border-border/70 bg-card p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-foreground">Perguntas Frequentes</h3>
          <Badge variant="outline" className="text-xs font-mono">
            {faqs.length}
          </Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <Input
            value={newQuestion}
            onChange={(e) => setNewQuestion(e.target.value)}
            placeholder="Pergunta do cliente..."
            className="h-11 min-h-11 rounded-lg text-xs md:col-span-2"
          />
          <Input
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="Categoria"
            className="h-11 min-h-11 rounded-lg text-xs"
          />
          <Textarea
            rows={2}
            value={newAnswer}
            onChange={(e) => setNewAnswer(e.target.value)}
            placeholder="Resposta objetiva..."
            className="text-xs rounded-lg md:col-span-2"
          />
          <Button
            type="button"
            variant="outline"
            onClick={handleAddFaq}
            className="h-11 min-h-11 rounded-lg text-xs font-semibold gap-2 cursor-pointer self-end"
          >
            <Plus className="size-4" />
            <span>Adicionar FAQ</span>
          </Button>
        </div>

        {loading ? (
          <div className="py-6 text-center text-xs text-muted-foreground">Carregando perguntas...</div>
        ) : faqs.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Nenhuma pergunta cadastrada"
            description="Adicione perguntas frequentes e clique em Salvar Alterações."
          />
        ) : (
          <div className="divide-y divide-border/60 rounded-lg border border-border/60 overflow-hidden">
            {faqs.map((faq) => (
              <div key={faq.id} className="p-3 flex items-start justify-between gap-3 bg-background">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">{faq.question}</span>
                    {faq.category && (
                      <Badge variant="secondary" className="text-xs">
                        {faq.category}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground whitespace-pre-line">{faq.answer}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover pergunta ${faq.question}`}
                  onClick={() => handleRemoveFaq(faq.id)}
                  className="size-11 shrink-0 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
