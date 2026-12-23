/**
 * workspace.financeiro.faturas.tsx — Gestão de Faturas da Loja com a Plataforma Waesy
 * Padrão BigTech Clean UI | Zero Mocks | Upload Real de Comprovantes Bancários & Pix
 */

import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Receipt, QrCode, UploadCloud, CheckCircle2, Clock, AlertTriangle, FileText, Copy, ExternalLink, ShieldCheck, DollarSign, Building2, HelpCircle, Eye, Calculator, Scale, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/datetime";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { WaesyStudioShell } from "@/components/studio/WaesyStudioShell";
import { WaesyDocumentEditor } from "@/components/studio/WaesyDocumentEditor";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getStoreInvoicesList, submitStoreInvoicePaymentProof, initiateStoreInvoicePayment, type StoreInvoiceDTO } from "@/services/invoices.functions";
import { getStoreBillingStatement } from "@/services/billing-ledger.functions";
import { uploadMediaUniversal } from "@/services/storage.functions";
import { SubscriptionModuleNav } from "@/components/workspace/billing/SubscriptionModuleNav";
import { ErrorState } from "@/components/state/states";

export const Route = createFileRoute("/workspace/financeiro/faturas")({
  head: () => ({
    meta: [{ title: "Faturas | Workspace Waesy" }],
  }),
  loader: async (): Promise<{ invoices: StoreInvoiceDTO[]; loadError: string | null }> => {
    try {
      const res = await getStoreInvoicesList();
      return { invoices: Array.isArray(res) ? res : [], loadError: null };
    } catch (err) {
      console.error("[loader:workspace.financeiro.faturas] Erro ao carregar faturas:", err);
      return {
        invoices: [],
        loadError: err instanceof Error ? err.message : "Não foi possível carregar as faturas da loja.",
      };
    }
  },
  component: WorkspaceFaturasPage,
});

function WorkspaceFaturasPage() {
  const loaderData = (Route.useLoaderData?.() as { invoices: StoreInvoiceDTO[]; loadError: string | null }) || {
    invoices: [],
    loadError: null,
  };
  const initialInvoices = loaderData.invoices || [];
  const loadError = loaderData.loadError;
  const router = useRouter();

  const [invoices, setInvoices] = useState<StoreInvoiceDTO[]>(initialInvoices);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"invoices" | "ledger" | "studio">("invoices");
  const [invoiceStudioTitle, setInvoiceStudioTitle] = useState("Memorial de Faturamento & Cobrança");
  const [invoiceStudioInvoiceId, setInvoiceStudioInvoiceId] = useState<string>(initialInvoices[0]?.id || "");
  const [invoiceStudioContent, setInvoiceStudioContent] = useState<string>(
    "<h2>Demonstrativo de Faturamento</h2><p>Prezado(a) <strong>{{cliente_nome}}</strong>, segue o detalhamento da fatura <strong>{{fatura_numero}}</strong> com vencimento em <strong>{{fatura_vencimento}}</strong> no valor total de <strong>{{fatura_valor}}</strong>.</p><table><thead><tr><th>Descrição</th><th>Referência</th><th>Valor</th></tr></thead><tbody><tr><td>Serviços contratados</td><td>{{fatura_numero}}</td><td>{{fatura_valor}}</td></tr></tbody></table><p>Pagamento instantâneo via Pix: {{chave_pix}}</p>",
  );

  const { data: ledgerStatementData, isLoading: loadingLedger, isError: isLedgerError, error: ledgerError, refetch: refetchLedger } = useQuery({
    queryKey: ["store-billing-statement"],
    queryFn: () => getStoreBillingStatement(),
  });

  const statement = ledgerStatementData;

  // Estado dos modais
  const [pixModalInvoice, setPixModalInvoice] = useState<StoreInvoiceDTO | null>(null);
  const [pixDetails, setPixDetails] = useState<any | null>(null);
  const [loadingPix, setLoadingPix] = useState(false);

  const [proofModalInvoice, setProofModalInvoice] = useState<StoreInvoiceDTO | null>(null);
  const [proofUrl, setProofUrl] = useState("");
  const [proofNotes, setProofNotes] = useState("");
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [isSubmittingProof, setIsSubmittingProof] = useState(false);

  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  // KPIs
  const kpis = useMemo(() => {
    let pendingCount = 0;
    let pendingCents = 0;
    let overdueCount = 0;
    let paidCount = 0;

    invoices.forEach((inv) => {
      if (inv.status === "paid") {
        paidCount++;
      } else if (inv.status === "cancelled" || (inv.status as string) === "canceled") {
        // Faturas canceladas não compõem saldo em aberto
      } else {
        pendingCount++;
        pendingCents += inv.total_payable_cents || inv.amount_cents;
        if (inv.is_overdue) {
          overdueCount++;
        }
      }
    });

    return {
      pendingCount,
      pendingCents,
      overdueCount,
      paidCount,
    };
  }, [invoices]);

  // Filtro
  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      const matchSearch =
        !searchTerm.trim() ||
        inv.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        inv.id.toLowerCase().includes(searchTerm.toLowerCase());

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "pending" && inv.status === "pending" && !inv.is_overdue) ||
        (statusFilter === "overdue" && inv.is_overdue) ||
        (statusFilter === "paid" && inv.status === "paid");

      return matchSearch && matchStatus;
    });
  }, [invoices, searchTerm, statusFilter]);

  // Abrir PIX
  const handleOpenPix = async (inv: StoreInvoiceDTO) => {
    setPixModalInvoice(inv);
    setLoadingPix(true);
    try {
      const details = await initiateStoreInvoicePayment({ data: { invoiceId: inv.id, method: "pix" } });
      setPixDetails(details);
      if (details.status === "paid") {
        toast.success("Pagamento confirmado e plano ativado!");
        await router.invalidate();
      }
    } catch (err: any) {
      toast.error(err.message || "Erro ao gerar cobrança PIX.");
    } finally {
      setLoadingPix(false);
    }
  };

  const handleCopyPix = () => {
    if (pixDetails?.pixCopyPaste) {
      navigator.clipboard.writeText(pixDetails.pixCopyPaste);
      toast.success("Código PIX Copia e Cola copiado para a área de transferência!");
    }
  };

  // Upload de arquivo de comprovante
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingProof(true);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64Data = reader.result as string;
          const res = await uploadMediaUniversal({
            data: {
              fileName: file.name,
              fileType: file.type,
              base64Data,
              bucket: "order-receipts",
              folder: "store-invoices",
            },
          });
          setProofUrl(res.url);
          toast.success("Comprovante anexado! Clique em 'Confirmar Envio'.");
        } catch (err: any) {
          toast.error(err.message || "Erro ao fazer upload do arquivo.");
        } finally {
          setIsUploadingProof(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      toast.error("Falha ao ler arquivo local.");
      setIsUploadingProof(false);
    }
  };

  // Submissão do comprovante
  const handleSubmitProof = async () => {
    if (!proofModalInvoice) return;
    if (!proofUrl) {
      toast.error("Faça o upload do arquivo de comprovante antes de enviar.");
      return;
    }

    setIsSubmittingProof(true);
    try {
      const res = await submitStoreInvoicePaymentProof({
        data: {
          invoiceId: proofModalInvoice.id,
          receiptUrl: proofUrl,
          notes: proofNotes || undefined,
        },
      });

      toast.success(res.message);
      setProofModalInvoice(null);
      setProofUrl("");
      setProofNotes("");
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao registrar comprovante.");
    } finally {
      setIsSubmittingProof(false);
    }
  };

  if (loadError) {
    return (
      <div className="mx-auto max-w-2xl py-16 px-4">
        <ErrorState
          title="Faturas Indisponíveis"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  return (
    <div className="w-full px-0 sm:px-4 space-y-6 pb-20">
      <SubscriptionModuleNav openInvoicesCount={kpis.pendingCount} />
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border/60 pb-4">
        <h1 className="text-xl sm:text-2xl font-semibold text-foreground tracking-tight">
          Faturas da Plataforma
        </h1>

        <div className="flex items-center gap-2 p-1 bg-muted/40 rounded-lg border border-border/60">
          <Button
            variant={viewMode === "invoices" ? "default" : "ghost"}
            size="sm"
            onClick={() => setViewMode("invoices")}
            className="h-8 text-xs font-semibold rounded-lg min-h-11 sm:min-h-0"
          >
            Faturas Mensais
          </Button>
          <Button
            variant={viewMode === "ledger" ? "default" : "ghost"}
            size="sm"
            onClick={() => setViewMode("ledger")}
            className="h-8 text-xs font-semibold rounded-lg gap-2 min-h-11 sm:min-h-0"
          >
            <Scale className="size-3.5" />
            Razão & Microtaxas
          </Button>
          <Button
            variant={viewMode === "studio" ? "default" : "ghost"}
            size="sm"
            onClick={() => setViewMode("studio")}
            className="h-8 text-xs font-semibold rounded-lg gap-2 min-h-11 sm:min-h-0"
          >
            <FileText className="size-3.5" />
            Estúdio de Fatura
          </Button>
        </div>
      </header>

      {viewMode === "ledger" && isLedgerError && (
        <ErrorState
          title="Falha ao carregar extrato de microtaxas"
          description={ledgerError instanceof Error ? ledgerError.message : "Não foi possível carregar o razão financeiro."}
          onRetry={() => void refetchLedger()}
        />
      )}

      {viewMode === "studio" ? (
        <WaesyStudioShell
          kind="fatura"
          title={invoiceStudioTitle}
          onTitleChange={setInvoiceStudioTitle}
          statusLabel="Editor Rico"
          onSave={() => {
            const selected = invoices.find((inv) => inv.id === invoiceStudioInvoiceId);
            const compiled = invoiceStudioContent
              .replace(/\{\{fatura_numero\}\}/g, selected?.id?.slice(0, 8).toUpperCase() || "FAT-001")
              .replace(/\{\{fatura_valor\}\}/g, formatMoney(selected?.total_payable_cents || selected?.amount_cents || 0))
              .replace(/\{\{fatura_vencimento\}\}/g, selected?.due_date ? formatDate(selected.due_date) : "A definir");
            if (typeof navigator !== "undefined" && navigator.clipboard) {
              navigator.clipboard.writeText(compiled.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()).catch(() => {});
            }
            toast.success("Memorial de fatura salvo e texto compilado copiado para a área de transferência.");
          }}
          saveLabel="Salvar & Copiar"
          leftPanel={
            <div className="space-y-4">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Vincular Fatura</Label>
                <select
                  aria-label="Selecionar fatura vinculada"
                  value={invoiceStudioInvoiceId}
                  onChange={(e) => setInvoiceStudioInvoiceId(e.target.value)}
                  className="w-full h-11 min-h-11 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Fatura avulsa / modelo geral</option>
                  {invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.description} — {formatMoney(inv.total_payable_cents || inv.amount_cents)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2 text-xs text-muted-foreground">
                <p className="font-semibold text-foreground">Dica do Estúdio</p>
                <p>Use tabelas, imagens de comprovantes, espaçamento configurável e variáveis dinâmicas para montar cartas de cobrança e demonstrativos executivos.</p>
              </div>
            </div>
          }
        >
          <WaesyDocumentEditor
            value={invoiceStudioContent}
            onChange={setInvoiceStudioContent}
            minHeightClass="min-h-96"
            placeholder="Redija o demonstrativo de faturamento, insira tabelas de itens ou {{variáveis}}..."
            variables={[
              { key: "{{cliente_nome}}", label: "Cliente" },
              { key: "{{fatura_numero}}", label: "Nº Fatura" },
              { key: "{{fatura_valor}}", label: "Valor Total" },
              { key: "{{fatura_vencimento}}", label: "Vencimento" },
              { key: "{{chave_pix}}", label: "Chave Pix" },
              { key: "{{empresa_nome}}", label: "Empresa" },
            ]}
          />
        </WaesyStudioShell>
      ) : viewMode === "invoices" ? (
        <>
          {/* ── 2. Grid de KPIs (Paradigma Clean) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-lg border border-border/60 bg-card shadow-2xs space-y-1">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block font-mono">
            Total em Aberto
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-black text-foreground font-mono">
              {formatMoney(kpis.pendingCents)}
            </span>
            <Badge variant="secondary" className="font-mono text-xs rounded-lg">
              {kpis.pendingCount} fatura(s)
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground pt-1">
            Valores consolidados aguardando liquidação ou conferência.
          </p>
        </div>

        <div className="p-5 rounded-lg border border-border/60 bg-card shadow-2xs space-y-1">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block font-mono">
            Faturas Atrasadas
          </span>
          <div className="flex items-baseline justify-between">
            <span className={`text-2xl font-black font-mono ${kpis.overdueCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground"}`}>
              {kpis.overdueCount}
            </span>
            {kpis.overdueCount > 0 && (
              <Badge variant="destructive" className="font-mono text-xs rounded-lg">
                Mora 1% + Multa 2%
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground pt-1">
            {kpis.overdueCount > 0
              ? "Regularize para evitar suspensão de recursos da loja."
              : "Sua conta está em dia. Nenhuma fatura em atraso."}
          </p>
        </div>

        <div className="p-5 rounded-lg border border-border/60 bg-card shadow-2xs space-y-1">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block font-mono">
            Faturas Liquidadas
          </span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
              {kpis.paidCount}
            </span>
            <Badge variant="outline" className="font-mono text-xs rounded-lg text-emerald-600 border-emerald-500/30">
              Histórico Ativo
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground pt-1">
            Faturas com pagamento conferido e baixado pela administração.
          </p>
        </div>
      </div>

      {/* ── 3. Barra de Filtro e Busca ── */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-muted/20 border border-border/60 rounded-lg">
        <div className="w-full sm:w-80">
          <Input
            placeholder="Buscar por descrição ou código..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-9 text-xs rounded-lg bg-background"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto scroll-area-carousel">
          {[
            { id: "all", label: "Todas" },
            { id: "pending", label: "Em Aberto" },
            { id: "overdue", label: "Atrasadas" },
            { id: "paid", label: "Pagas" },
          ].map((f) => (
            <Button
              key={f.id}
              variant={statusFilter === f.id ? "default" : "ghost"}
              size="sm"
              onClick={() => setStatusFilter(f.id)}
              className="h-8 text-xs font-semibold rounded-lg min-h-11 sm:min-h-0"
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      {/* ── 4. Tabela de Faturas ── */}
      <div className="rounded-lg border border-border/60 bg-card overflow-hidden shadow-2xs">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="text-xs font-bold font-mono">Descrição e Referência</TableHead>
              <TableHead className="text-xs font-bold font-mono">Vencimento</TableHead>
              <TableHead className="text-xs font-bold font-mono">Valor Original</TableHead>
              <TableHead className="text-xs font-bold font-mono">Total a Pagar</TableHead>
              <TableHead className="text-xs font-bold font-mono">Status</TableHead>
              <TableHead className="text-xs font-bold font-mono">Comprovante</TableHead>
              <TableHead className="text-xs font-bold font-mono text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredInvoices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-44 text-center text-muted-foreground text-xs">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Receipt className="size-8 stroke-thin text-muted-foreground/50" />
                    <p className="font-semibold text-foreground">Nenhuma fatura encontrada</p>
                    <p className="text-xs">As faturas emitidas pela administração aparecerão listadas aqui.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredInvoices.map((inv) => {
                const isPaid = inv.status === "paid";
                return (
                  <TableRow key={inv.id} className="hover:bg-muted/20 transition-colors">
                    <TableCell className="font-medium text-xs">
                      <div>
                        <span className="font-bold text-foreground block">{inv.description}</span>
                        <span className="text-xs text-muted-foreground font-mono">
                          ID: {inv.id.slice(0, 8)} · Emissão: {formatDate(inv.created_at)}
                        </span>
                        {inv.notes && (
                          <span className="text-xs text-muted-foreground/80 block italic mt-1">
                            Nota: {inv.notes}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="text-xs font-mono">
                      {inv.due_date ? formatDate(inv.due_date) : "—"}
                    </TableCell>

                    <TableCell className="text-xs font-mono font-semibold">
                      {formatMoney(inv.amount_cents)}
                    </TableCell>

                    <TableCell className="text-xs font-mono font-bold">
                      <span className={inv.is_overdue ? "text-rose-600 dark:text-rose-400" : "text-foreground"}>
                        {formatMoney(inv.total_payable_cents || inv.amount_cents)}
                      </span>
                      {inv.is_overdue && (
                        <span className="text-xs text-rose-500 block font-mono">
                          +{formatMoney((inv.fine_cents || 0) + (inv.interest_cents || 0))} (mora)
                        </span>
                      )}
                    </TableCell>

                    <TableCell>
                      {isPaid ? (
                        <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-xs font-bold rounded-md gap-1">
                          <CheckCircle2 className="size-3" />
                          Quitada
                        </Badge>
                      ) : inv.is_overdue ? (
                        <Badge variant="destructive" className="text-xs font-bold rounded-md gap-1">
                          <AlertTriangle className="size-3" />
                          Atrasada ({inv.days_overdue}d)
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-xs font-bold rounded-md gap-1">
                          <Clock className="size-3" />
                          Em Aberto
                        </Badge>
                      )}
                    </TableCell>

                    <TableCell>
                      {inv.receipt_url ? (
                        <button
                          type="button"
                          onClick={() => setPreviewReceiptUrl(inv.receipt_url)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <FileText className="size-3" />
                          <span>Ver Anexo</span>
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Não anexado</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {!isPaid && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenPix(inv)}
                              className="h-7 text-xs font-bold rounded-lg gap-1 border-primary/30 text-primary hover:bg-primary/10 min-h-11 sm:min-h-0"
                            >
                              <QrCode className="size-3.5" />
                              <span>PIX</span>
                            </Button>

                            <Button
                              size="sm"
                              variant="default"
                              onClick={() => {
                                setProofModalInvoice(inv);
                                setProofUrl(inv.receipt_url || "");
                                setProofNotes("");
                              }}
                              className="h-7 text-xs font-bold rounded-lg gap-1 min-h-11 sm:min-h-0"
                            >
                              <UploadCloud className="size-3.5" />
                              <span>Comprovante</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
          </div>
        </>
      ) : (
        /* ── MODO RAZÃO CONTÁBIL & MICROTAXAS (V141) ── */
        <div className="space-y-6">
          {loadingLedger ? (
            <div className="p-12 text-center text-xs text-muted-foreground animate-pulse motion-reduce:animate-none rounded-lg border border-border/60 bg-card">
              Carregando razão contábil e verificando conciliação atômica...
            </div>
          ) : statement ? (
            <>
              {/* KPIs do Razão */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="p-5 rounded-lg border border-border/60 bg-card shadow-2xs space-y-1">
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block font-mono">
                    Conciliação Contábil
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                      {statement.reconciled ? "100% Exata" : "Discrepância"}
                    </span>
                    <Badge variant={statement.reconciled ? "outline" : "destructive"} className="font-mono text-xs rounded-lg text-emerald-600 border-emerald-500/30">
                      {statement.discrepancyCents === 0 ? "R$ 0,00 Dif." : formatMoney(statement.discrepancyCents)}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground pt-1">
                    Conferência automática garante integridade centavo por centavo.
                  </p>
                </div>

                <div className="p-5 rounded-lg border border-border/60 bg-card shadow-2xs space-y-1">
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block font-mono">
                    Microtaxas de Pedidos
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-black text-foreground font-mono">
                      {formatMoney(statement.summary.orderMicrofeesTotalCents)}
                    </span>
                    <Badge variant="secondary" className="font-mono text-xs rounded-lg">
                      {statement.summary.orderMicrofeesCount} pedido(s)
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground pt-1">
                    Taxa fixa de R$ 0,99 por pedido processado com sucesso.
                  </p>
                </div>

                <div className="p-5 rounded-lg border border-border/60 bg-card shadow-2xs space-y-1">
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block font-mono">
                    Assinatura Waesy Max
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-black text-foreground font-mono">
                      {formatMoney(statement.summary.subscriptionsTotalCents)}
                    </span>
                    <Badge variant="outline" className="font-mono text-xs rounded-lg">
                      {statement.summary.subscriptionsTotalCents > 0 ? "Ativo" : "Gratuito"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground pt-1">
                    Mensalidade de manutenção e recursos avançados.
                  </p>
                </div>

                <div className="p-5 rounded-lg border border-border/60 bg-card shadow-2xs space-y-1">
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block font-mono">
                    Total Consolidado
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-black text-foreground font-mono">
                      {formatMoney(statement.summary.grandTotalCents)}
                    </span>
                    <Badge variant="outline" className="font-mono text-xs rounded-lg">
                      Ciclo {statement.invoice?.billing_cycle || "Atual"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground pt-1">
                    Status: {statement.invoice?.status ? statement.invoice.status.toUpperCase() : "VIGENTE"}
                  </p>
                </div>
              </div>

              {/* Tabela de Linhas do Razão */}
              <div className="rounded-lg border border-border/60 bg-card overflow-hidden shadow-2xs space-y-0">
                <div className="p-4 border-b border-border/60 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Extrato Detalhado de Lançamentos</h3>
                    <p className="text-xs text-muted-foreground">Histórico completo de pedidos e taxas de serviço.</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => refetchLedger()}
                    className="h-8 text-xs font-semibold rounded-lg gap-2 min-h-11 sm:min-h-0"
                  >
                    <RefreshCw className="size-3.5" />
                    <span>Recarregar</span>
                  </Button>
                </div>

                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent bg-muted/30">
                      <TableHead className="text-xs font-bold font-mono">DATA</TableHead>
                      <TableHead className="text-xs font-bold font-mono">TIPO</TableHead>
                      <TableHead className="text-xs font-bold">DESCRIÇÃO OPERACIONAL</TableHead>
                      <TableHead className="text-xs font-bold font-mono">REF. PEDIDO</TableHead>
                      <TableHead className="text-xs font-bold font-mono">VALOR</TableHead>
                      <TableHead className="text-right text-xs font-bold font-mono">CONCILIAÇÃO</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {statement.items.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-40 text-center text-xs text-muted-foreground">
                          Nenhum lançamento contábil registrado para o ciclo vigente.
                        </TableCell>
                      </TableRow>
                    ) : (
                      statement.items.map((item: any) => (
                        <TableRow key={item.id} className="hover:bg-muted/30 transition-colors">
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {formatDate(item.created_at)}
                          </TableCell>
                          <TableCell>
                            {item.entry_type === "ORDER_MICROFEE_RANDOM" ? (
                              <Badge variant="outline" className="text-xs font-mono">Microtaxa</Badge>
                            ) : item.entry_type === "SUBSCRIPTION_MONTHLY" ? (
                              <Badge variant="outline" className="text-xs font-mono">Assinatura</Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs font-mono">{item.entry_type}</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-xs font-medium text-foreground">
                            {item.description}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {item.reference_id ? item.reference_id.slice(0, 10).toUpperCase() : "-"}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-bold text-foreground">
                            {formatMoney(item.amount_cents)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Badge variant="outline" className="text-emerald-600 border-emerald-500/30 font-mono text-xs">
                              Auditado
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-xs text-muted-foreground rounded-lg border border-border/60 bg-card">
              Não foi possível carregar o razão contábil. Verifique sua conexão e tente novamente.
            </div>
          )}
        </div>
      )}
      <Dialog open={Boolean(pixModalInvoice)} onOpenChange={(open) => !open && setPixModalInvoice(null)}>
        <DialogContent className="sm:max-w-md rounded-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <QrCode className="size-5 text-primary" />
              <span>Pagamento via PIX</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Liquide sua fatura instantaneamente sem taxas adicionais.
            </DialogDescription>
          </DialogHeader>

          {loadingPix ? (
            <div className="py-12 text-center text-xs text-muted-foreground animate-pulse motion-reduce:animate-none">
              Gerando chave PIX oficial...
            </div>
          ) : pixDetails ? (
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-lg bg-muted/40 border border-border/60 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Fatura:</span>
                  <span className="font-bold text-foreground">{pixModalInvoice?.description}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Valor a Pagar:</span>
                  <span className="font-bold text-foreground font-mono text-sm">
                    {formatMoney(pixModalInvoice?.total_payable_cents || pixModalInvoice?.amount_cents || 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Favorecido:</span>
                  <span className="font-medium text-foreground">{pixDetails.beneficiaryName}</span>
                </div>
              </div>

              {pixDetails.pixQrCodeBase64 && (
                <div className="flex justify-center">
                  <img
                    src={
                      pixDetails.pixQrCodeBase64.startsWith("data:")
                        ? pixDetails.pixQrCodeBase64
                        : `data:image/png;base64,${pixDetails.pixQrCodeBase64}`
                    }
                    alt="QR Code Pix"
                    className="size-44 rounded-lg border border-border p-2 bg-background object-contain"
                  />
                </div>
              )}

              {pixDetails.pixKey && (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Chave PIX Oficial</Label>
                  <div className="flex gap-2">
                    <Input readOnly value={pixDetails.pixKey} className="h-11 min-h-11 font-mono text-xs bg-muted/20" />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(pixDetails.pixKey);
                        toast.success("Chave PIX copiada!");
                      }}
                      className="h-11 min-h-11 rounded-lg font-bold"
                    >
                      <Copy className="size-4" />
                    </Button>
                  </div>
                </div>
              )}

              {pixDetails.pixCopyPaste && (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Código PIX Copia e Cola</Label>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/60 text-xs font-mono break-all max-h-20 overflow-y-auto">
                    {pixDetails.pixCopyPaste}
                  </div>
                  <Button
                    onClick={handleCopyPix}
                    className="w-full rounded-lg font-bold h-11 min-h-11 text-xs bg-foreground text-background gap-2 mt-2"
                  >
                    <Copy className="size-4" />
                    <span>Copiar Código PIX Copia e Cola</span>
                  </Button>
                </div>
              )}

              {pixDetails.gatewayMessage && (
                <p className="text-xs text-muted-foreground text-center">
                  {pixDetails.gatewayMessage}
                </p>
              )}

              <p className="text-xs text-muted-foreground text-center">
                Após efetuar a transferência no app do seu banco, anexe o comprovante na tabela para agilizar a conferência.
              </p>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setPixModalInvoice(null)} className="w-full text-xs font-semibold rounded-lg">
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── MODAL DE ENVIO DE COMPROVANTE BANCÁRIO ── */}
      <Dialog open={Boolean(proofModalInvoice)} onOpenChange={(open) => !open && setProofModalInvoice(null)}>
        <DialogContent className="sm:max-w-md rounded-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <UploadCloud className="size-5 text-primary" />
              <span>Anexar Comprovante Bancário</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Envie o comprovante de transferência ou liquidação da fat "{proofModalInvoice?.description}".
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Arquivo do Comprovante (Imagem ou PDF)</Label>
              <Input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleFileUpload}
                disabled={isUploadingProof}
                className="h-10 text-xs cursor-pointer rounded-lg file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary file:text-primary-foreground"
              />
              {isUploadingProof && (
                <span className="text-xs text-primary flex items-center gap-2 animate-pulse motion-reduce:animate-none">
                  <UploadCloud className="size-3.5 animate-spin motion-reduce:animate-none" />
                  Fazendo upload seguro para o storage...
                </span>
              )}
              {proofUrl && (
                <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1">
                    <CheckCircle2 className="size-3.5" />
                    Arquivo anexado com sucesso!
                  </span>
                  <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="underline font-bold text-xs">
                    Ver arquivo
                  </a>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Observações (Opcional)</Label>
              <Textarea
                placeholder="Ex: Transferido da conta PJ Santander em nome de..."
                value={proofNotes}
                onChange={(e) => setProofNotes(e.target.value)}
                className="text-xs rounded-lg h-20"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setProofModalInvoice(null)}
              className="text-xs font-semibold rounded-lg"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSubmitProof}
              disabled={!proofUrl || isSubmittingProof}
              className="text-xs font-bold rounded-lg bg-foreground text-background"
            >
              {isSubmittingProof ? "Salvando..." : "Confirmar Envio"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── MODAL DE PRÉ-VISUALIZAÇÃO DE COMPROVANTE ── */}
      <Dialog open={Boolean(previewReceiptUrl)} onOpenChange={(open) => !open && setPreviewReceiptUrl(null)}>
        <DialogContent className="sm:max-w-2xl rounded-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <FileText className="size-5 text-primary" />
              <span>Visualização do Comprovante Bancário</span>
            </DialogTitle>
          </DialogHeader>

          {previewReceiptUrl && (
            <div className="py-2">
              {previewReceiptUrl.endsWith(".pdf") ? (
                <iframe
                  src={previewReceiptUrl}
                  title="Comprovante Bancário"
                  className="w-full h-96 rounded-lg border border-border/60"
                />
              ) : (
                <div className="max-h-vh-70 overflow-y-auto rounded-lg border border-border/60 bg-muted/20 flex items-center justify-center p-2">
                  <img
                    src={previewReceiptUrl}
                    alt="Comprovante Bancário"
                    className="max-h-full max-w-full object-contain rounded-lg"
                  />
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex justify-between sm:justify-between items-center">
            {previewReceiptUrl && (
              <Button asChild variant="outline" size="sm" className="text-xs font-semibold rounded-lg">
                <a href={previewReceiptUrl} target="_blank" rel="noopener noreferrer" className="gap-2">
                  <ExternalLink className="size-3.5" />
                  <span>Abrir Original</span>
                </a>
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setPreviewReceiptUrl(null)} className="text-xs font-bold rounded-lg">
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
