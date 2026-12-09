import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Bot,
  FileText,
  Globe,
  HelpCircle,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import { CompanyAiContextBar } from "@/components/marketing/company-ai-context-bar";
import { saveStoreSettings } from "@/services/store.functions";
import { getCompanyAiContextSummary } from "@/services/company-ai-context.functions";
import {
  deleteStoreKnowledgeDocumentFn,
  importKnowledgeFromUrlFn,
  listStoreKnowledgeDocumentsFn,
  syncNativeStoreKnowledgeFn,
  testStoreKnowledgeSearchFn,
  upsertStoreKnowledgeDocumentFn,
  type KnowledgeSourceType,
  type StoreKnowledgeDocumentDTO,
} from "@/services/store-knowledge.functions";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { resolveUnifiedNicheId } from "@/lib/niches/niche-ssot";
import type { CompanyAiContextSummaryDTO } from "@/lib/ai/niche-strategic-scopes";
import type { StoreKnowledgeHit } from "@/services/store-knowledge.server";

interface NicheDirectivePreset {
  label: string;
  snippet: string;
}

function getDirectivePresetsForNiche(nicheId: string): {
  placeholder: string;
  presets: NicheDirectivePreset[];
} {
  if (nicheId === "tourism") {
    return {
      placeholder:
        "Ex: Embarques saem de São Miguel do Oeste com 30 min de antecedência. Informar política de bagagem, documentos obrigatórios (RG/passaporte) e parcelamento em até 12x ou desconto no Pix. Cotações de grupos personalizados devem ser encaminhadas ao consultor humano.",
      presets: [
        {
          label: "+ Embarques e Bagagem",
          snippet:
            "Embarques confirmados exigem documento oficial com foto (RG ou CNH). Bagagem: 1 mala despachada + 1 bagagem de mão por passageiro.",
        },
        {
          label: "+ Crianças e Documentos",
          snippet:
            "Menores de 18 anos desacompanhados dos pais precisam de autorização judicial ou dos responsáveis reconhecida em cartório.",
        },
        {
          label: "+ Pagamento e Reservas",
          snippet:
            "Vouchers e reservas são 100% digitais (sem cobrança de frete). Parcelamento disponível no cartão ou à vista no Pix conforme campanha vigente.",
        },
      ],
    };
  }

  if (nicheId === "healthcare" || nicheId === "dental" || nicheId === "aesthetics_clinic" || nicheId === "psychology") {
    return {
      placeholder:
        "Ex: Informar convênios aceitos, duração média das sessões, política de remarcação com 24h de antecedência e orientações de preparo antes do atendimento.",
      presets: [
        {
          label: "+ Agendamento e Remarcação",
          snippet:
            "Remarcações sem custo devem ser solicitadas com no mínimo 24 horas de antecedência.",
        },
        {
          label: "+ Convênios e Recibos",
          snippet:
            "Emitimos nota fiscal e recibo detalhado para reembolso junto aos planos de saúde.",
        },
      ],
    };
  }

  return {
    placeholder:
      "Ex: Descreva regras de negociação, prazos de entrega ou retirada, garantias, política de trocas e diferenciais que todos os agentes de IA devem seguir.",
    presets: [
      {
        label: "+ Garantia e Trocas",
        snippet:
          "Trocas e devoluções seguem o Código de Defesa do Consumidor com prazo de 7 dias para compras online.",
      },
      {
        label: "+ Prazo e Retirada",
        snippet:
          "Pedidos confirmados até as 16h seguem no mesmo dia. Retirada na loja disponível após confirmação de separação.",
      },
    ],
  };
}

const SOURCE_TYPE_LABELS: Record<KnowledgeSourceType, string> = {
  manual: "Manual / Texto",
  faq: "FAQ",
  policy: "Política",
  catalog: "Catálogo",
  tourism: "Roteiro / Turismo",
  pdf: "Documento",
  url: "Site / URL",
};

export interface CompanyKnowledgeBasePanelProps {
  store: any;
  initialContextSummary?: CompanyAiContextSummaryDTO | null;
}

export function CompanyKnowledgeBasePanel({
  store,
  initialContextSummary = null,
}: CompanyKnowledgeBasePanelProps) {
  const storeId = String(store?.id || "");
  const resolvedNicheId = resolveUnifiedNicheId(
    store?.primary_niche_id || store?.settings?.niche || store?.settings?.segment || "generic",
  );
  const semantics = getNicheSemantics(store);
  const directiveConfig = useMemo(
    () => getDirectivePresetsForNiche(resolvedNicheId),
    [resolvedNicheId],
  );

  // Sinais automáticos
  const [contextSummary, setContextSummary] = useState<CompanyAiContextSummaryDTO | null>(
    initialContextSummary,
  );
  const [loadingContext, setLoadingContext] = useState(false);

  // Diretrizes comerciais globais (stores.ai_knowledge_base)
  const [aiKnowledgeBase, setAiKnowledgeBase] = useState<string>(
    store?.ai_knowledge_base || "",
  );
  const [savingDirectives, setSavingDirectives] = useState(false);

  // Biblioteca RAG (store_knowledge_documents)
  const [docs, setDocs] = useState<StoreKnowledgeDocumentDTO[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [syncingNative, setSyncingNative] = useState(false);

  // Modal de criação/edição/URL
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"text" | "faq" | "url">("text");
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docTitle, setDocTitle] = useState("");
  const [docSourceType, setDocSourceType] = useState<KnowledgeSourceType>("manual");
  const [docContent, setDocContent] = useState("");
  const [faqQuestion, setFaqQuestion] = useState("");
  const [faqAnswer, setFaqAnswer] = useState("");
  const [importUrl, setImportUrl] = useState("");
  const [savingDoc, setSavingDoc] = useState(false);

  // Sandbox de busca RAG
  const [searchQuery, setSearchQuery] = useState("");
  const [searchingRag, setSearchingRag] = useState(false);
  const [searchHits, setSearchHits] = useState<StoreKnowledgeHit[] | null>(null);

  const loadDocuments = useCallback(async () => {
    if (!storeId) {
      setLoadingDocs(false);
      return;
    }
    setLoadingDocs(true);
    setDocsError(null);
    try {
      const items = await listStoreKnowledgeDocumentsFn({ data: { storeId } });
      setDocs(items);
    } catch (err: any) {
      setDocsError(err?.message || "Erro ao carregar biblioteca de conhecimento.");
    } finally {
      setLoadingDocs(false);
    }
  }, [storeId]);

  const refreshContextSummary = useCallback(async () => {
    if (!storeId) return;
    setLoadingContext(true);
    try {
      const summary = await getCompanyAiContextSummary({ data: { storeId } });
      setContextSummary(summary);
    } catch {
      // mantém estado atual
    } finally {
      setLoadingContext(false);
    }
  }, [storeId]);

  useEffect(() => {
    void loadDocuments();
    if (!initialContextSummary && storeId) {
      void refreshContextSummary();
    }
  }, [loadDocuments, initialContextSummary, refreshContextSummary, storeId]);

  const handleSaveDirectives = async () => {
    if (!store?.name) return;
    setSavingDirectives(true);
    try {
      await saveStoreSettings({
        data: {
          name: store.name,
          ai_knowledge_base: aiKnowledgeBase.trim(),
        },
      });
      toast.success("Diretrizes da empresa salvas para todos os agentes de IA.");
      void refreshContextSummary();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar diretrizes.");
    } finally {
      setSavingDirectives(false);
    }
  };

  const handleSyncNative = async () => {
    setSyncingNative(true);
    try {
      const res = await syncNativeStoreKnowledgeFn({ data: { storeId } });
      toast.success(
        res.syncedCount > 0
          ? `${res.syncedCount} fonte(s) nativa(s) indexada(s) no RAG.`
          : "Nenhum dado de catálogo ou política encontrado para indexar.",
      );
      await loadDocuments();
      void refreshContextSummary();
    } catch (err: any) {
      toast.error(err?.message || "Falha ao sincronizar fontes nativas.");
    } finally {
      setSyncingNative(false);
    }
  };

  const openCreateModal = (mode: "text" | "faq" | "url" = "text") => {
    setEditingDocId(null);
    setDialogMode(mode);
    setDocTitle("");
    setDocSourceType(mode === "faq" ? "faq" : mode === "url" ? "url" : "manual");
    setDocContent("");
    setFaqQuestion("");
    setFaqAnswer("");
    setImportUrl("");
    setDialogOpen(true);
  };

  const openEditModal = (doc: StoreKnowledgeDocumentDTO) => {
    setEditingDocId(doc.id);
    setDialogMode("text");
    setDocTitle(doc.title);
    setDocSourceType(doc.source_type);
    setDocContent(doc.content_preview || "");
    setDialogOpen(true);
  };

  const handleSaveDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDoc(true);
    try {
      if (dialogMode === "url") {
        await importKnowledgeFromUrlFn({
          data: {
            storeId,
            url: importUrl.trim(),
            title: docTitle.trim() || undefined,
          },
        });
        toast.success("Página importada e indexada na base de conhecimento!");
      } else if (dialogMode === "faq") {
        const composed = `Pergunta: ${faqQuestion.trim()}\nResposta: ${faqAnswer.trim()}`;
        await upsertStoreKnowledgeDocumentFn({
          data: {
            storeId,
            title: docTitle.trim() || faqQuestion.trim().slice(0, 120),
            source_type: "faq",
            content: composed,
          },
        });
        toast.success("FAQ adicionado e indexado com sucesso!");
      } else {
        await upsertStoreKnowledgeDocumentFn({
          data: {
            id: editingDocId || undefined,
            storeId,
            title: docTitle.trim(),
            source_type: docSourceType,
            content: docContent.trim(),
          },
        });
        toast.success(editingDocId ? "Documento atualizado!" : "Documento indexado na base!");
      }
      setDialogOpen(false);
      await loadDocuments();
      void refreshContextSummary();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar conhecimento.");
    } finally {
      setSavingDoc(false);
    }
  };

  const handleDeleteDocument = async (doc: StoreKnowledgeDocumentDTO) => {
    const previousDocs = docs;
    setDocs((prev) => prev.filter((d) => d.id !== doc.id));
    try {
      await deleteStoreKnowledgeDocumentFn({ data: { id: doc.id, storeId } });
      toast.success(`"${doc.title}" removido da base de conhecimento.`);
      void refreshContextSummary();
    } catch (err: any) {
      setDocs(previousDocs);
      toast.error(err?.message || "Erro ao remover documento.");
    }
  };

  const handleTestRagSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || searchingRag) return;
    setSearchingRag(true);
    try {
      const res = await testStoreKnowledgeSearchFn({
        data: { storeId, query: searchQuery.trim(), limit: 5 },
      });
      setSearchHits(res.hits || []);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao testar busca na base.");
    } finally {
      setSearchingRag(false);
    }
  };

  return (
    <div className="w-full space-y-6 pb-8">
      {/* 1. Sinais Automáticos Lidos pela IA */}
      <CompanyAiContextBar
        summary={contextSummary}
        isLoading={loadingContext}
        onRefresh={refreshContextSummary}
      />

      {/* 2. Diretrizes Globais da Empresa (stores.ai_knowledge_base) */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Bot className="size-4 text-primary" />
              Diretrizes & Regras da {store?.name || "Empresa"}
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Regras comerciais, exceções de atendimento, limites de desconto e orientações aplicadas em todos os canais (WhatsApp, Web SDR e Copilot).
            </p>
          </div>
          <Button
            type="button"
            onClick={handleSaveDirectives}
            disabled={savingDirectives}
            className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            {savingDirectives ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Save className="size-4" />
            )}
            <span>{savingDirectives ? "Salvando..." : "Salvar Diretrizes"}</span>
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          {directiveConfig.presets.map((preset) => (
            <Button
              key={preset.label}
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setAiKnowledgeBase((prev) =>
                  prev.trim() ? `${prev.trim()}\n${preset.snippet}` : preset.snippet,
                )
              }
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs cursor-pointer"
            >
              {preset.label}
            </Button>
          ))}
        </div>

        <Textarea
          value={aiKnowledgeBase}
          onChange={(e) => setAiKnowledgeBase(e.target.value)}
          placeholder={directiveConfig.placeholder}
          rows={6}
          aria-label="Diretrizes e regras da empresa para a IA"
          className="text-xs rounded-lg bg-background border-border/80 focus-visible:ring-2 focus-visible:ring-ring"
        />
      </section>

      {/* 3. Biblioteca de Conhecimento RAG (store_knowledge_documents) */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
          <div>
            <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
              <BookOpen className="size-4 text-primary" />
              Biblioteca de Conhecimento (RAG Híbrido)
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              FAQs, manuais, políticas detalhadas e páginas indexadas para consulta sob demanda sem inflar prompts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleSyncNative}
              disabled={syncingNative}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-medium gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw
                className={`size-4 ${syncingNative ? "animate-spin motion-reduce:animate-none" : ""}`}
              />
              <span>{syncingNative ? "Sincronizando..." : "Sincronizar Políticas & Catálogo"}</span>
            </Button>
            <Button
              type="button"
              onClick={() => openCreateModal("text")}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" />
              <span>Adicionar Conhecimento</span>
            </Button>
          </div>
        </div>

        {loadingDocs ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        ) : docsError ? (
          <ErrorState
            title="Falha ao carregar documentos"
            description={docsError}
            onRetry={() => void loadDocuments()}
          />
        ) : docs.length === 0 ? (
          <EmptyState
            title="Nenhum documento indexado"
            description="Adicione FAQs, manuais ou clique em Sincronizar Políticas & Catálogo para alimentar o RAG da IA."
          />
        ) : (
          <div className="divide-y divide-border/60 rounded-lg border border-border/70">
            {docs.map((doc) => (
              <div
                key={doc.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="size-4 text-primary shrink-0" />
                    <span className="text-sm font-semibold text-foreground break-words">
                      {doc.title}
                    </span>
                    <Badge variant="outline" className="text-xs">
                      {SOURCE_TYPE_LABELS[doc.source_type] || doc.source_type}
                    </Badge>
                    <Badge
                      variant={doc.status === "ready" ? "secondary" : "destructive"}
                      className="text-xs font-mono"
                    >
                      {doc.status === "ready"
                        ? `${doc.chunk_count} bloco(s)`
                        : doc.status}
                    </Badge>
                  </div>
                  {doc.content_preview && (
                    <p className="text-xs text-muted-foreground line-clamp-2 break-words">
                      {doc.content_preview}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEditModal(doc)}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs gap-1 cursor-pointer"
                  >
                    <Pencil className="size-3.5" />
                    <span>Editar</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remover ${doc.title}`}
                    onClick={() => handleDeleteDocument(doc)}
                    className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Sandbox de Teste de Busca RAG */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Search className="size-4 text-primary" />
            Testar Recuperação da Base (RAG)
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Digite uma pergunta real de cliente para verificar quais trechos a IA encontra automaticamente.
          </p>
        </div>

        <form onSubmit={handleTestRagSearch} className="flex flex-col sm:flex-row gap-2">
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Ex: Qual o horário de atendimento ou regra de cancelamento?"
            className="h-11 min-h-11 flex-1 text-xs"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={searchingRag || !searchQuery.trim()}
            className="h-11 min-h-11 px-5 rounded-lg text-xs font-semibold gap-2 cursor-pointer"
          >
            {searchingRag ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Search className="size-4" />
            )}
            <span>{searchingRag ? "Buscando..." : "Testar Busca"}</span>
          </Button>
        </form>

        {searchHits !== null && (
          <div className="space-y-2 pt-2">
            {searchHits.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nenhum trecho correspondente encontrado na biblioteca RAG para esta consulta.
              </p>
            ) : (
              <div className="space-y-2">
                {searchHits.map((hit) => (
                  <div
                    key={hit.chunk_id}
                    className="rounded-lg border border-border/70 bg-muted/30 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {hit.document_title}
                      </span>
                      <Badge variant="outline" className="text-xs font-mono">
                        {hit.source_type}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground whitespace-pre-line break-words">
                      {hit.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Dialog de Adição / Edição de Conhecimento */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg rounded-xl pt-safe-modal">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {editingDocId ? "Editar Documento" : "Adicionar à Base de Conhecimento"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              O conteúdo será fragmentado e indexado para resposta imediata dos agentes.
            </DialogDescription>
          </DialogHeader>

          {!editingDocId && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Button
                type="button"
                variant={dialogMode === "text" ? "default" : "outline"}
                onClick={() => setDialogMode("text")}
                className="h-11 min-h-11 text-xs gap-1 cursor-pointer"
              >
                <FileText className="size-3.5" />
                <span>Texto</span>
              </Button>
              <Button
                type="button"
                variant={dialogMode === "faq" ? "default" : "outline"}
                onClick={() => setDialogMode("faq")}
                className="h-11 min-h-11 text-xs gap-1 cursor-pointer"
              >
                <HelpCircle className="size-3.5" />
                <span>FAQ</span>
              </Button>
              <Button
                type="button"
                variant={dialogMode === "url" ? "default" : "outline"}
                onClick={() => setDialogMode("url")}
                className="h-11 min-h-11 text-xs gap-1 cursor-pointer"
              >
                <Globe className="size-3.5" />
                <span>URL</span>
              </Button>
            </div>
          )}

          <form onSubmit={handleSaveDocument} className="space-y-4">
            {dialogMode === "url" ? (
              <>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">URL da Página *</Label>
                  <Input
                    type="url"
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="https://suaempresa.com.br/perguntas-frequentes"
                    className="h-11 min-h-11 text-xs"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Título (opcional)</Label>
                  <Input
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="Detectado automaticamente se vazio"
                    className="h-11 min-h-11 text-xs"
                  />
                </div>
              </>
            ) : dialogMode === "faq" ? (
              <>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Pergunta do Cliente *</Label>
                  <Input
                    value={faqQuestion}
                    onChange={(e) => setFaqQuestion(e.target.value)}
                    placeholder="Ex: Preciso de passaporte para viajar ao Mercosul?"
                    className="h-11 min-h-11 text-xs"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Resposta Oficial *</Label>
                  <Textarea
                    value={faqAnswer}
                    onChange={(e) => setFaqAnswer(e.target.value)}
                    rows={4}
                    placeholder="Responda de forma clara e objetiva..."
                    className="text-xs"
                    required
                  />
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Título *</Label>
                    <Input
                      value={docTitle}
                      onChange={(e) => setDocTitle(e.target.value)}
                      placeholder="Ex: Manual de Bagagem e Embarque"
                      className="h-11 min-h-11 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Categoria</Label>
                    <Select
                      value={docSourceType}
                      onValueChange={(v) => setDocSourceType(v as KnowledgeSourceType)}
                    >
                      <SelectTrigger className="h-11 min-h-11 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="manual">Manual / Texto</SelectItem>
                        <SelectItem value="policy">Política</SelectItem>
                        <SelectItem value="faq">FAQ</SelectItem>
                        <SelectItem value="catalog">Catálogo</SelectItem>
                        <SelectItem value="tourism">Turismo / Roteiros</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Conteúdo Completo *</Label>
                  <Textarea
                    value={docContent}
                    onChange={(e) => setDocContent(e.target.value)}
                    rows={6}
                    placeholder="Cole aqui regras, procedimentos, descrições técnicas ou políticas..."
                    className="text-xs"
                    required
                  />
                </div>
              </>
            )}

            <DialogFooter>
              <Button
                type="submit"
                disabled={savingDoc}
                className="w-full h-11 min-h-11 text-xs font-semibold gap-2 cursor-pointer"
              >
                {savingDoc ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Save className="size-4" />
                )}
                <span>{savingDoc ? "Indexando..." : "Salvar e Indexar"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
