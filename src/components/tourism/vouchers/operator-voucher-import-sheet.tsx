import { useState, useRef, useEffect, useMemo } from "react";
import { UploadCloud, FileText, Plane, Building2, Car, ShieldCheck, Users, Check, AlertCircle, AlertTriangle, Loader2, ExternalLink, ChevronRight, Ticket, Copy, Plus, Trash2, Calendar, CreditCard, Receipt, Phone, Clock, Luggage, X, Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/ui/currency-field";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { toast } from "sonner";
import { parseOperatorVoucherAI, applyParsedVoucherToTrip, type OperatorParsedVoucherDTO } from "@/services/travel-lifecycle.functions";
import { listStoreFinancialAccountsFn, type StoreFinancialAccountDTO } from "@/services/financial-accounts.functions";
import { computeOperatorSettlement } from "@/lib/travel/operator-settlement-engine";
import { formatMoney } from "@/lib/money";
import { extractMediaFromClipboard } from "@/lib/clipboard-media";
import { TripPaymentReceiptCard } from "@/components/turismo/trip-payment-receipt-card";
import { PenaltyMiniTimer } from "@/components/turismo/trip-policies-and-penalty-modal";

function inferVoucherDocCategory(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.includes("recibo") || lower.includes("fatura")) return "recibo_pagamento";
  if (lower.includes("voucher")) return "voucher_oficial";
  if (lower.includes("bilhete") || lower.includes("etk") || lower.includes("aereo")) return "bilhete_aereo";
  if (lower.includes("contrato")) return "contrato";
  return "confirmacao_operadora";
}

interface UploadedDocumentItem {
  id: string;
  name: string;
  size: number;
  type: string;
  base64: string;
  category: string;
  isVisibleToClient: boolean;
}

interface OperatorVoucherImportSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId?: string;
  storeId?: string;
  onSuccess?: (res: { tripId: string; voucherToken: string; voucherUrl: string }) => void;
}

export function OperatorVoucherImportSheet({
  open,
  onOpenChange,
  tripId,
  storeId,
  onSuccess,
}: OperatorVoucherImportSheetProps) {
  const [activeInputTab, setActiveInputTab] = useState<"files" | "text">("files");
  const [documents, setDocuments] = useState<UploadedDocumentItem[]>([]);
  const [rawText, setRawText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [parsedData, setParsedData] = useState<OperatorParsedVoucherDTO | null>(null);
  const [activeReviewTab, setActiveReviewTab] = useState<
    "resumo" | "passageiros" | "voos" | "hospedagem" | "transfers" | "roteiro" | "financeiro"
  >("resumo");
  const [step, setStep] = useState<"input" | "review" | "done">("input");
  const [createdVoucherUrl, setCreatedVoucherUrl] = useState<string>("");
  const [financialAccounts, setFinancialAccounts] = useState<StoreFinancialAccountDTO[]>([]);

  useEffect(() => {
    if (!open) return;
    listStoreFinancialAccountsFn()
      .then((list) => setFinancialAccounts(Array.isArray(list) ? list : []))
      .catch(() => setFinancialAccounts([]));
  }, [open]);

  const settlementPreview = useMemo(() => {
    const fin = (parsedData?.financial_details || {}) as Record<string, any>;
    const gross = Number(fin.total_amount_cents || 0);
    const taxes = Number(fin.taxes_cents || 0) + Number(fin.fees_cents || 0);
    const rav = Number(fin.agency_service_fee_cents || 0);
    const opNet = Number(fin.operator_net_cents || 0);
    const commPct = fin.agency_commission_pct != null ? Number(fin.agency_commission_pct) : null;
    const suggestedComm =
      opNet > 0
        ? Math.max(0, gross - taxes - opNet) + rav
        : commPct !== null
          ? Math.round((Math.max(0, gross - taxes) * commPct) / 100) + rav
          : (fin.suggested_commission_cents ?? Math.round(gross * 0.1) + rav);
    return computeOperatorSettlement({
      grossSaleCents: gross,
      agencyRevenueCents: suggestedComm,
      splits: (parsedData?.financial_details?.payment_splits || []) as any,
    });
  }, [parsedData]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetState = () => {
    setDocuments([]);
    setRawText("");
    setParsedData(null);
    setStep("input");
    setActiveReviewTab("resumo");
    setCreatedVoucherUrl("");
  };

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length === 0) return;

    for (const file of selectedFiles) {
      if (file.size > 20 * 1024 * 1024) {
        toast.error(`O arquivo ${file.name} excede o limite de 20MB.`);
        continue;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const base64 = (reader.result as string).split(",")[1];
        setDocuments((prev) => [
          ...prev,
          {
            id: crypto.randomUUID().slice(0, 8),
            name: file.name,
            size: file.size,
            type: file.type || "application/pdf",
            base64,
            category: inferVoucherDocCategory(file.name),
            isVisibleToClient: true,
          },
        ]);
      };
      reader.readAsDataURL(file);
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    if (activeInputTab === "text") return;

    const items = await extractMediaFromClipboard(e);
    if (items && items.length > 0) {
      e.preventDefault();
      toast.info(`Processando ${items.length} comprovante(s) colado(s)...`);
      for (const item of items) {
        const file = item.file;
        const reader = new FileReader();
        reader.onload = () => {
          const base64 = (reader.result as string).split(",")[1];
          setDocuments((prev) => [
            ...prev,
            {
              id: crypto.randomUUID().slice(0, 8),
              name: file.name || "voucher_clipboard.png",
              size: file.size,
              type: file.type || "image/png",
              base64,
              category: inferVoucherDocCategory(file.name || "voucher_clipboard.png"),
              isVisibleToClient: true,
            },
          ]);
        };
        reader.readAsDataURL(file);
      }
      toast.success("Comprovante colado com sucesso para análise OCR!");
    }
  };

  const removeDocument = (id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  };

  const handleRunOCR = async () => {
    if (documents.length === 0 && !rawText.trim()) {
      toast.error("Anexe ao menos um comprovante ou cole o texto do voucher.");
      return;
    }

    setIsAnalyzing(true);
    try {
      const payloadFiles: Array<{
        fileBase64?: string;
        fileMime?: string;
        fileName?: string;
        rawText?: string;
      }> = documents.map((doc) => ({
        fileBase64: doc.base64,
        fileMime: doc.type,
        fileName: doc.name,
      }));

      if (rawText.trim()) {
        payloadFiles.push({
          fileBase64: undefined,
          fileMime: undefined,
          fileName: "Texto Digitado",
          rawText: rawText.trim(),
        });
      }

      const res = await parseOperatorVoucherAI({
        data: {
          files: payloadFiles,
        },
      });

      if (res.success && res.parsed) {
        const nextParsed = { ...res.parsed };
        if (nextParsed.financial_details?.payment_splits && financialAccounts.length > 0) {
          nextParsed.financial_details = {
            ...nextParsed.financial_details,
            payment_splits: nextParsed.financial_details.payment_splits.map((sp) => {
              if (sp.financial_account_id) return sp;
              const matched =
                financialAccounts.find(
                  (a) =>
                    a.custody_holder === sp.custody_holder &&
                    (a.settlement_channel === sp.payment_method ||
                      (sp.payment_method === "boleto_operadora" && a.account_type === "operator_billed")),
                ) ||
                financialAccounts.find((a) => a.custody_holder === sp.custody_holder) ||
                financialAccounts[0];
              return matched ? { ...sp, financial_account_id: matched.id } : sp;
            }),
          };
        }
        setParsedData(nextParsed);
        setStep("review");
        toast.success(`OCR Multimodal concluiu a leitura de ${payloadFiles.length} documento(s)!`);
      } else {
        toast.error("Não foi possível extrair os dados dos documentos.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Falha na análise inteligente dos documentos.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApplyToTrip = async () => {
    if (!parsedData) return;

    setIsApplying(true);
    try {
      const res = await applyParsedVoucherToTrip({
        data: {
          tripId: tripId || undefined,
          storeId: storeId || undefined,
          parsedData,
          attachedDocuments: documents.map((d) => ({
            title: d.name,
            category: d.category,
            isVisibleToClient: d.isVisibleToClient,
          })),
        },
      });

      if (res.success) {
        setCreatedVoucherUrl(res.voucherUrl);
        setStep("done");
        toast.success("Viagem, passageiros com validades e vouchers sincronizados com sucesso!");
        if (onSuccess) {
          onSuccess(res);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao sincronizar dados com a viagem.");
    } finally {
      setIsApplying(false);
    }
  };

  // Helper para verificar expiração de passaporte em relação à data da viagem
  const checkDocumentValidity = (expiryDate?: string | null, travelStart?: string | null) => {
    if (!expiryDate) return { status: "missing", label: "Não informada", tone: "muted" };
    if (!travelStart) return { status: "valid", label: "Informada", tone: "info" };

    const start = new Date(travelStart).getTime();
    const expiry = new Date(expiryDate).getTime();
    const diffDays = Math.ceil((expiry - start) / (1000 * 3600 * 24));

    if (diffDays < 0) {
      return { status: "expired", label: "Vencido no embarque!", tone: "danger" };
    }
    if (diffDays < 180) {
      return { status: "warning", label: "Vence em menos de 6 meses no embarque!", tone: "warning" };
    }
    return { status: "ok", label: "Válido para embarque", tone: "success" };
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        if (!v) resetState();
        onOpenChange(v);
      }}
    >
      <SheetContent
        side="right"
        size="wide"
        className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl p-0 flex flex-col justify-between bg-background text-foreground overflow-hidden overscroll-contain border-l border-border"
      >
        {/* ── HEADER ── */}
        <div className="p-5 pr-12 border-b border-border bg-muted/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <FileText className="size-5" />
              </div>
              <div>
                <SheetTitle className="text-sm font-bold text-foreground">
                  Importador de Vouchers (OCR)
                </SheetTitle>
                <SheetDescription className="text-xs text-muted-foreground">
                  Importe comprovantes de operadoras (CVC, FRT, Orinter), bilhetes, passaportes e faturas com extração automática.
                </SheetDescription>
              </div>
            </div>
            {step === "review" && (
              <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-xs font-semibold">
                Revisão do Agente
              </Badge>
            )}
          </div>
        </div>

        {/* ── CORPO DA SHEET ── */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6" onPaste={handlePaste}>
          {/* PASSO 1: INPUT MULTI-DOCUMENTOS */}
          {step === "input" && (
            <div className="space-y-5">
              <div className="flex items-center p-1 rounded-lg bg-muted/40 border border-border">
                <button
                  type="button"
                  onClick={() => setActiveInputTab("files")}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors duration-200 cursor-pointer ${
                    activeInputTab === "files"
                      ? "bg-card text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  Arquivos (PDFs, Imagens, Boletos)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveInputTab("text")}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors duration-200 cursor-pointer ${
                    activeInputTab === "text"
                      ? "bg-card text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  Texto / E-mail Copiado
                </button>
              </div>

              {activeInputTab === "files" ? (
                <div className="space-y-4">
                  {/* Dropzone Multi-Upload */}
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onPaste={handlePaste}
                    tabIndex={0}
                    className="border-2 border-dashed border-border hover:border-primary/50 hover:bg-muted/30 transition-colors duration-200 rounded-lg p-8 text-center cursor-pointer flex flex-col items-center justify-center gap-3 outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".pdf,image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleFilesSelected}
                    />
                    <div className="size-12 rounded-lg bg-muted flex items-center justify-center text-muted-foreground">
                      <UploadCloud className="size-6 text-primary" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-foreground">
                        Clique, arraste ou cole com Ctrl+V os comprovantes
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        PDFs de reservas, bilhetes aéreos, vouchers, boletos e prints de tela (suporta colar direto da área de transferência)
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                      className="text-xs h-11 min-h-11 px-4 cursor-pointer"
                    >
                      <Plus className="size-3.5 mr-1" /> Selecionar ou Colar Arquivos
                    </Button>
                  </div>

                  {/* Lista de Documentos Anexados */}
                  {documents.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold px-1">
                        <span>Documentos selecionados ({documents.length}):</span>
                        <button
                          type="button"
                          onClick={() => setDocuments([])}
                          className="text-xs text-destructive hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Limpar todos
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {documents.map((doc) => (
                          <div
                            key={doc.id}
                            className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border text-xs"
                          >
                            <div className="flex items-center gap-2 truncate min-w-0 pr-2">
                              <FileText className="size-4 text-primary shrink-0" />
                              <span className="truncate font-medium text-foreground">{doc.name}</span>
                              <span className="text-xs text-muted-foreground shrink-0">
                                ({Math.round(doc.size / 1024)} KB)
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeDocument(doc.id);
                              }}
                              className="size-6 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-foreground block">
                    Texto do Comprovante, Roteiro ou Fatura:
                  </label>
                  <Textarea
                    rows={8}
                    placeholder="Cole aqui o texto do voucher da operadora com voos, hotéis, passageiros, valores e regras de cancelamento..."
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    className="text-xs rounded-lg font-mono leading-relaxed bg-background"
                  />
                </div>
              )}
            </div>
          )}

          {/* PASSO 2: REVISÃO COMPLETA PELO AGENTE (STUDIO) */}
          {step === "review" && parsedData && (
            <div className="space-y-5">
              {/* Painel de Completude Pós-OCR */}
              <div className="p-3 rounded-xl border border-border bg-muted/20 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-foreground mr-1">Completude OCR:</span>
                <Badge variant={(parsedData.passengers?.length || 0) > 0 ? "default" : "secondary"}>
                  Passageiros: {parsedData.passengers?.length || 0}
                </Badge>
                {(parsedData.contractors?.length || 0) > 0 && (
                  <Badge variant="default">
                    Contratantes: {parsedData.contractors?.length}
                  </Badge>
                )}
                <Badge variant={(parsedData.flights?.length || 0) > 0 ? "default" : "secondary"}>
                  Voos: {parsedData.flights?.length || 0}
                </Badge>
                <Badge variant={(parsedData.hotels?.length || 0) > 0 ? "default" : "secondary"}>
                  Hotéis: {parsedData.hotels?.length || 0}
                </Badge>
                <Badge
                  variant={
                    (parsedData.transfers?.length || 0) + (parsedData.tours?.length || 0) > 0
                      ? "default"
                      : "secondary"
                  }
                >
                  Transfers/Tours: {(parsedData.transfers?.length || 0) + (parsedData.tours?.length || 0)}
                </Badge>
                <Badge
                  variant={
                    parsedData.tariff_rules?.hotel_policies ||
                    parsedData.tariff_rules?.air_policies ||
                    parsedData.tariff_rules?.cancellation_penalty
                      ? "default"
                      : "secondary"
                  }
                >
                  Políticas: {parsedData.tariff_rules?.penalty_tiers?.length || 0} timer(s)
                </Badge>
                <Badge variant={parsedData.financial_details?.receipt ? "default" : "secondary"}>
                  Recibo: {parsedData.financial_details?.receipt ? "Estruturado" : "Resumo"}
                </Badge>
                {documents.length > 0 && (
                  <Badge variant="outline">
                    Anexos: {documents.length} PDF(s)
                  </Badge>
                )}
              </div>

              {/* Navegação por Abas do Studio */}
              <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel pb-1 border-b border-border text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setActiveReviewTab("resumo")}
                  className={`px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer shrink-0 ${
                    activeReviewTab === "resumo"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  Resumo
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReviewTab("passageiros")}
                  className={`px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer shrink-0 flex items-center gap-1 ${
                    activeReviewTab === "passageiros"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  Viajantes e Validades
                  <Badge variant="secondary" className="text-xs h-4 px-1 ml-1">
                    {parsedData.passengers?.length || 0}
                  </Badge>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReviewTab("voos")}
                  className={`px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer shrink-0 flex items-center gap-1 ${
                    activeReviewTab === "voos"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  Voos e Bagagens
                  <Badge variant="secondary" className="text-xs h-4 px-1 ml-1">
                    {parsedData.flights?.length || 0}
                  </Badge>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReviewTab("hospedagem")}
                  className={`px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer shrink-0 flex items-center gap-1 ${
                    activeReviewTab === "hospedagem"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  Hospedagem
                  <Badge variant="secondary" className="text-xs h-4 px-1 ml-1">
                    {parsedData.hotels?.length || 0}
                  </Badge>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReviewTab("transfers")}
                  className={`px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer shrink-0 ${
                    activeReviewTab === "transfers"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  Transfers e Tours
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReviewTab("roteiro")}
                  className={`px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer shrink-0 ${
                    activeReviewTab === "roteiro"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  Roteiro
                  <Badge variant="secondary" className="text-xs h-4 px-1 ml-1">
                    {parsedData.itinerary_days?.length || 0}
                  </Badge>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReviewTab("financeiro")}
                  className={`px-3 py-2 rounded-lg transition-colors duration-200 cursor-pointer shrink-0 ${
                    activeReviewTab === "financeiro"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  Financeiro e Regras
                </button>
              </div>

              {/* ABA 1: RESUMO & OPERADORA */}
              {activeReviewTab === "resumo" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-muted-foreground block mb-1">
                        Operadora Emissora:
                      </label>
                      <Input
                        value={parsedData.operator_name || ""}
                        onChange={(e) => setParsedData({ ...parsedData, operator_name: e.target.value })}
                        placeholder="Ex: CVC, FRT, Orinter, Azul Viagens"
                        className="text-xs h-9"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-muted-foreground block mb-1">
                        Localizador Geral / Reserva:
                      </label>
                      <Input
                        value={parsedData.general_locator || ""}
                        onChange={(e) => setParsedData({ ...parsedData, general_locator: e.target.value })}
                        placeholder="Ex: ABC123XYZ"
                        className="text-xs h-9 font-mono uppercase"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-muted-foreground block mb-1">
                        Cidade de Destino:
                      </label>
                      <Input
                        value={parsedData.destination_city || ""}
                        onChange={(e) => setParsedData({ ...parsedData, destination_city: e.target.value })}
                        placeholder="Ex: Maceió, Cancún, Paris"
                        className="text-xs h-9"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-muted-foreground block mb-1">
                        Título da Viagem:
                      </label>
                      <Input
                        value={parsedData.trip_title || ""}
                        onChange={(e) => setParsedData({ ...parsedData, trip_title: e.target.value })}
                        placeholder="Ex: Férias em Família no Caribe"
                        className="text-xs h-9"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-muted-foreground block mb-1">
                        Data de Partida / Início:
                      </label>
                      <Input
                        type="date"
                        value={parsedData.travel_start_date || ""}
                        onChange={(e) => setParsedData({ ...parsedData, travel_start_date: e.target.value })}
                        className="text-xs h-9"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-muted-foreground block mb-1">
                        Data de Retorno / Fim:
                      </label>
                      <Input
                        type="date"
                        value={parsedData.travel_end_date || ""}
                        onChange={(e) => setParsedData({ ...parsedData, travel_end_date: e.target.value })}
                        className="text-xs h-9"
                      />
                    </div>
                  </div>

                  {/* Contatos B2B da Mesa da Operadora (Apenas Agência) */}
                  <div className="p-4 rounded-lg bg-muted/40 border border-border space-y-3">
                    <div className="flex items-center gap-2">
                      <Phone className="size-4 text-primary" />
                      <span className="text-xs font-bold text-foreground">
                        Contatos Internos da Operadora (Mesa de Apoio à Agência)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Telefone Comercial:
                        </label>
                        <Input
                          value={parsedData.operator_contacts?.commercial_phone || ""}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              operator_contacts: {
                                ...parsedData.operator_contacts,
                                commercial_phone: e.target.value,
                              },
                            })
                          }
                          placeholder="+55 11..."
                          className="text-xs h-8"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Plantão 24h Operadora:
                        </label>
                        <Input
                          value={parsedData.operator_contacts?.emergency_phone || ""}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              operator_contacts: {
                                ...parsedData.operator_contacts,
                                emergency_phone: e.target.value,
                              },
                            })
                          }
                          placeholder="+55 11 9..."
                          className="text-xs h-8"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Mesa de Reserva / Ramal:
                        </label>
                        <Input
                          value={parsedData.operator_contacts?.reservation_desk || ""}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              operator_contacts: {
                                ...parsedData.operator_contacts,
                                reservation_desk: e.target.value,
                              },
                            })
                          }
                          placeholder="Ramal 1042"
                          className="text-xs h-8"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ABA 2: VIAJANTES & VALIDADES DE DOCUMENTOS */}
              {activeReviewTab === "passageiros" && (
                <div className="space-y-4">
                  {/* Contratantes / Pagadores identificados pelo OCR */}
                  <div className="p-4 rounded-lg bg-muted/20 border border-border space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground">
                        Contratantes / Pagadores ({parsedData.contractors?.length || 0})
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setParsedData({
                            ...parsedData,
                            contractors: [
                              ...(parsedData.contractors || []),
                              { name: "", cpf: "", phone: "", email: "", payment_share_cents: 0, payment_method: "" },
                            ],
                          })
                        }
                        className="text-xs h-11"
                      >
                        <Plus className="size-3.5 mr-1" /> Adicionar Contratante
                      </Button>
                    </div>
                    {(parsedData.contractors || []).length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Nenhum contratante separado identificado; adicione caso o pagador seja diferente dos passageiros.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {(parsedData.contractors || []).map((c, cIdx) => (
                          <div key={cIdx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-lg bg-card border border-border items-end">
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">Nome:</label>
                              <Input
                                value={c.name || ""}
                                onChange={(e) => {
                                  const next = [...(parsedData.contractors || [])];
                                  next[cIdx] = { ...next[cIdx], name: e.target.value };
                                  setParsedData({ ...parsedData, contractors: next });
                                }}
                                className="text-xs h-9"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">CPF / Doc:</label>
                              <Input
                                value={c.cpf || ""}
                                onChange={(e) => {
                                  const next = [...(parsedData.contractors || [])];
                                  next[cIdx] = { ...next[cIdx], cpf: e.target.value };
                                  setParsedData({ ...parsedData, contractors: next });
                                }}
                                className="text-xs h-9 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">Telefone:</label>
                              <Input
                                value={c.phone || ""}
                                onChange={(e) => {
                                  const next = [...(parsedData.contractors || [])];
                                  next[cIdx] = { ...next[cIdx], phone: e.target.value };
                                  setParsedData({ ...parsedData, contractors: next });
                                }}
                                className="text-xs h-9"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  const defaultAcc = financialAccounts.find((a) => a.is_default) || financialAccounts[0];
                                  const currentSplits = parsedData.financial_details?.payment_splits || [];
                                  setParsedData({
                                    ...parsedData,
                                    financial_details: {
                                      ...parsedData.financial_details,
                                      payment_splits: [
                                        ...currentSplits,
                                        {
                                          payer_name: c.name || "Contratante",
                                          payer_document: c.cpf || null,
                                          pax_group_label: c.name || "Pagador",
                                          financial_account_id: defaultAcc?.id || null,
                                          payment_method: defaultAcc?.settlement_channel || "pix",
                                          custody_holder: defaultAcc?.custody_holder || "agency",
                                          amount_cents: c.payment_share_cents || 0,
                                          installments_count: 1,
                                          status: "paid",
                                          receipt_reference: c.payment_method || null,
                                        },
                                      ],
                                    },
                                  });
                                  setActiveReviewTab("financeiro");
                                  toast.success("Pagador vinculado ao rateio financeiro!");
                                }}
                                className="text-xs h-11 flex-1"
                              >
                                + Vincular Pagamento
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  const next = (parsedData.contractors || []).filter((_, idx) => idx !== cIdx);
                                  setParsedData({ ...parsedData, contractors: next });
                                }}
                                className="h-11 px-2 text-destructive"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">
                      Passageiros da Viagem ({parsedData.passengers?.length || 0})
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setParsedData({
                          ...parsedData,
                          passengers: [
                            ...(parsedData.passengers || []),
                            {
                              name: "",
                              document_type: "passport",
                              document: "",
                              document_expiry: "",
                              birth_date: "",
                              nationality: "Brasileira",
                              seat: "",
                              is_lead: false,
                            },
                          ],
                        })
                      }
                      className="text-xs h-8 min-h-11 sm:min-h-0"
                    >
                      <Plus className="size-3 mr-1" /> Adicionar Passageiro
                    </Button>
                  </div>

                  <div className="space-y-3">
                    {(parsedData.passengers || []).map((pax, index) => {
                      const validity = checkDocumentValidity(
                        pax.document_expiry,
                        parsedData.travel_start_date
                      );

                      return (
                        <div
                          key={index}
                          className="p-4 rounded-lg bg-card border border-border space-y-3 relative group"
                        >
                          <div className="flex items-center justify-between border-b border-border pb-2">
                            <div className="flex items-center gap-2">
                              <span className="size-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                                {index + 1}
                              </span>
                              <span className="text-xs font-bold text-foreground">
                                {pax.name || `Passageiro ${index + 1}`}
                              </span>
                              {pax.is_lead && (
                                <Badge variant="secondary" className="text-xs">
                                  Titular
                                </Badge>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {/* Badge de Alerta de Validade */}
                              {validity.status === "warning" && (
                                <Badge className="bg-warning/10 text-warning-strong border-warning/30 text-xs gap-1">
                                  <AlertTriangle className="size-3" /> {validity.label}
                                </Badge>
                              )}
                              {validity.status === "expired" && (
                                <Badge className="bg-destructive/10 text-destructive border-destructive/30 text-xs gap-1">
                                  <AlertCircle className="size-3" /> {validity.label}
                                </Badge>
                              )}
                              {validity.status === "ok" && (
                                <Badge className="bg-emerald-500/10 text-emerald-700 border-emerald-500/30 text-xs gap-1">
                                  <Check className="size-3" /> {validity.label}
                                </Badge>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  setParsedData({
                                    ...parsedData,
                                    passengers: parsedData.passengers.filter((_, i) => i !== index),
                                  })
                                }
                                className="size-7 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Nome Completo:
                              </label>
                              <Input
                                value={pax.name || ""}
                                onChange={(e) => {
                                  const updated = [...parsedData.passengers];
                                  updated[index].name = e.target.value;
                                  setParsedData({ ...parsedData, passengers: updated });
                                }}
                                className="text-xs h-8"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Tipo de Documento:
                              </label>
                              <select
                                value={pax.document_type || ""}
                                onChange={(e) => {
                                  const updated = [...parsedData.passengers];
                                  updated[index].document_type = e.target.value || null;
                                  setParsedData({ ...parsedData, passengers: updated });
                                }}
                                className="w-full text-xs h-8 px-3 rounded-md border border-input bg-background"
                              >
                                <option value="">Não informado no voucher</option>
                                <option value="passport">Passaporte</option>
                                <option value="rg">RG</option>
                                <option value="cnh">CNH</option>
                                <option value="cpf">CPF</option>
                              </select>
                            </div>
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Número do Documento:
                              </label>
                              <Input
                                value={pax.document || ""}
                                onChange={(e) => {
                                  const updated = [...parsedData.passengers];
                                  updated[index].document = e.target.value;
                                  setParsedData({ ...parsedData, passengers: updated });
                                }}
                                placeholder="Somente se constar no doc"
                                className="text-xs h-8 font-mono"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Bilhete Aéreo (ETK):
                              </label>
                              <Input
                                value={pax.ticket_number || ""}
                                onChange={(e) => {
                                  const updated = [...parsedData.passengers];
                                  updated[index].ticket_number = e.target.value;
                                  setParsedData({ ...parsedData, passengers: updated });
                                }}
                                placeholder="Ex: MCFBRFQ-"
                                className="text-xs h-8 font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Idade / Categoria:
                              </label>
                              <Input
                                value={
                                  [pax.age != null ? `${pax.age} anos` : null, pax.age_category]
                                    .filter(Boolean)
                                    .join(" · ")
                                }
                                onChange={(e) => {
                                  const updated = [...parsedData.passengers];
                                  updated[index].age_category = e.target.value;
                                  setParsedData({ ...parsedData, passengers: updated });
                                }}
                                placeholder="Ex: 26 anos · Adulto"
                                className="text-xs h-8"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Validade do Documento:
                              </label>
                              <Input
                                type="date"
                                value={pax.document_expiry || ""}
                                onChange={(e) => {
                                  const updated = [...parsedData.passengers];
                                  updated[index].document_expiry = e.target.value;
                                  setParsedData({ ...parsedData, passengers: updated });
                                }}
                                className="text-xs h-8"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Data de Nascimento:
                              </label>
                              <Input
                                type="date"
                                value={pax.birth_date || ""}
                                onChange={(e) => {
                                  const updated = [...parsedData.passengers];
                                  updated[index].birth_date = e.target.value;
                                  setParsedData({ ...parsedData, passengers: updated });
                                }}
                                className="text-xs h-8"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Assento Marcado:
                              </label>
                              <Input
                                value={pax.seat || ""}
                                onChange={(e) => {
                                  const updated = [...parsedData.passengers];
                                  updated[index].seat = e.target.value;
                                  setParsedData({ ...parsedData, passengers: updated });
                                }}
                                placeholder="Ex: 14B"
                                className="text-xs h-8 uppercase font-mono"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ABA 3: VOOS & BAGAGENS */}
              {activeReviewTab === "voos" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">
                      Trechos de Voo Confirmados ({parsedData.flights?.length || 0})
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setParsedData({
                          ...parsedData,
                          flights: [
                            ...(parsedData.flights || []),
                            {
                              airline: "",
                              flight_number: "",
                              origin: "",
                              destination: "",
                              date: parsedData.travel_start_date || "",
                              departure_time: "",
                              arrival_time: "",
                              locator: "",
                              baggage: "",
                              class: "Econômica",
                              stops_count: 0,
                              connection_airports: [],
                              connection_wait: "",
                              total_duration: "",
                            },
                          ],
                        })
                      }
                      className="text-xs h-8 min-h-11 sm:min-h-0"
                    >
                      <Plus className="size-3 mr-1" /> Adicionar Trecho
                    </Button>
                  </div>

                  <div className="space-y-3">
                    {(parsedData.flights || []).map((flight, index) => (
                      <div key={index} className="p-4 rounded-lg bg-card border border-border space-y-3">
                        <div className="flex items-center justify-between border-b border-border pb-2">
                          <div className="flex items-center gap-2">
                            <Plane className="size-4 text-primary" />
                            <span className="text-xs font-bold text-foreground">
                              {flight.airline} {flight.flight_number} ({flight.origin}  {flight.destination})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setParsedData({
                                ...parsedData,
                                flights: parsedData.flights.filter((_, i) => i !== index),
                              })
                            }
                            className="size-7 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Cia Aérea:
                            </label>
                            <Input
                              value={flight.airline || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].airline = e.target.value;
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Nº do Voo:
                            </label>
                            <Input
                              value={flight.flight_number || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].flight_number = e.target.value;
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Origem (IATA):
                            </label>
                            <Input
                              value={flight.origin || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].origin = e.target.value.toUpperCase();
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              className="text-xs h-8 uppercase font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Destino (IATA):
                            </label>
                            <Input
                              value={flight.destination || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].destination = e.target.value.toUpperCase();
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              className="text-xs h-8 uppercase font-mono"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Data do Voo:
                            </label>
                            <Input
                              type="date"
                              value={flight.date || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].date = e.target.value;
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Horário Partida:
                            </label>
                            <Input
                              value={flight.departure_time || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].departure_time = e.target.value;
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Localizador PNR:
                            </label>
                            <Input
                              value={flight.locator || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].locator = e.target.value.toUpperCase();
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              className="text-xs h-8 uppercase font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Franquia de Bagagem:
                            </label>
                            <Input
                              value={flight.baggage || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].baggage = e.target.value;
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              placeholder="1x 23kg"
                              className="text-xs h-8"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Paradas / Conexões:
                            </label>
                            <select
                              aria-label={`Paradas do voo ${index + 1}`}
                              value={Math.min(2, Number(flight.stops_count ?? (Array.isArray(flight.connection_airports) ? flight.connection_airports.length : 0)) || 0)}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                const nextStops = Number(e.target.value) || 0;
                                updated[index].stops_count = nextStops;
                                if (nextStops === 0) {
                                  updated[index].connection_airports = [];
                                  updated[index].connection_wait = "";
                                }
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              className="w-full text-xs h-11 sm:h-8 rounded-md border border-border bg-background px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <option value={0}>Voo Direto</option>
                              <option value={1}>1 Parada</option>
                              <option value={2}>2+ Paradas</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Conexões (IATA):
                            </label>
                            <Input
                              value={Array.isArray(flight.connection_airports) ? flight.connection_airports.join(", ") : ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                const parsed = e.target.value
                                  .split(/[,;/\s]+/)
                                  .map((c) => c.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
                                  .filter((c) => c.length === 3);
                                updated[index].connection_airports = parsed;
                                if (parsed.length > 0) {
                                  updated[index].stops_count = Math.max(parsed.length, Number(updated[index].stops_count ?? 0) || 0);
                                }
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              placeholder="Ex: GRU"
                              className="text-xs h-8 uppercase font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Tempo de Conexão:
                            </label>
                            <Input
                              value={flight.connection_wait || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].connection_wait = e.target.value;
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              placeholder="Ex: 1h 45m"
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Duração Total:
                            </label>
                            <Input
                              value={flight.total_duration || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.flights];
                                updated[index].total_duration = e.target.value;
                                setParsedData({ ...parsedData, flights: updated });
                              }}
                              placeholder="Ex: 6h 40m"
                              className="text-xs h-8"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ABA 4: HOSPEDAGEM */}
              {activeReviewTab === "hospedagem" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">
                      Reservas de Hotel ({parsedData.hotels?.length || 0})
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setParsedData({
                          ...parsedData,
                          hotels: [
                            ...(parsedData.hotels || []),
                            {
                              name: "",
                              city: parsedData.destination_city || "",
                              checkin: parsedData.travel_start_date || "",
                              checkout: parsedData.travel_end_date || "",
                              room_type: "Standard",
                              meal_plan: "Café da Manhã",
                              confirmation: "",
                              phone: "",
                            },
                          ],
                        })
                      }
                      className="text-xs h-8 min-h-11 sm:min-h-0"
                    >
                      <Plus className="size-3 mr-1" /> Adicionar Hotel
                    </Button>
                  </div>

                  <div className="space-y-3">
                    {(parsedData.hotels || []).map((hotel, index) => (
                      <div key={index} className="p-4 rounded-lg bg-card border border-border space-y-3">
                        <div className="flex items-center justify-between border-b border-border pb-2">
                          <div className="flex items-center gap-2">
                            <Building2 className="size-4 text-primary" />
                            <span className="text-xs font-bold text-foreground">{hotel.name || "Novo Hotel"}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setParsedData({
                                ...parsedData,
                                hotels: parsedData.hotels.filter((_, i) => i !== index),
                              })
                            }
                            className="size-7 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-11 sm:min-h-0 min-w-11 sm:min-w-0"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Nome do Hotel:
                            </label>
                            <Input
                              value={hotel.name || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.hotels];
                                updated[index].name = e.target.value;
                                setParsedData({ ...parsedData, hotels: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Cidade / Região:
                            </label>
                            <Input
                              value={hotel.city || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.hotels];
                                updated[index].city = e.target.value;
                                setParsedData({ ...parsedData, hotels: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Código de Reserva Hotel:
                            </label>
                            <Input
                              value={hotel.confirmation || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.hotels];
                                updated[index].confirmation = e.target.value;
                                setParsedData({ ...parsedData, hotels: updated });
                              }}
                              className="text-xs h-8 font-mono uppercase"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Check-in:
                            </label>
                            <Input
                              type="date"
                              value={hotel.checkin || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.hotels];
                                updated[index].checkin = e.target.value;
                                setParsedData({ ...parsedData, hotels: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Check-out:
                            </label>
                            <Input
                              type="date"
                              value={hotel.checkout || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.hotels];
                                updated[index].checkout = e.target.value;
                                setParsedData({ ...parsedData, hotels: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Tipo de Quarto:
                            </label>
                            <Input
                              value={hotel.room_type || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.hotels];
                                updated[index].room_type = e.target.value;
                                setParsedData({ ...parsedData, hotels: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Regime de Refeição:
                            </label>
                            <Input
                              value={hotel.meal_plan || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.hotels];
                                updated[index].meal_plan = e.target.value;
                                setParsedData({ ...parsedData, hotels: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Endereço Completo:
                            </label>
                            <Input
                              value={hotel.address || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.hotels];
                                updated[index].address = e.target.value;
                                setParsedData({ ...parsedData, hotels: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Telefone & Horários (Check-in / Check-out):
                            </label>
                            <Input
                              value={[hotel.phone, hotel.checkin_time ? `In: ${hotel.checkin_time}` : null, hotel.checkout_time ? `Out: ${hotel.checkout_time}` : null].filter(Boolean).join(" · ")}
                              onChange={(e) => {
                                const updated = [...parsedData.hotels];
                                updated[index].phone = e.target.value;
                                setParsedData({ ...parsedData, hotels: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                        </div>

                        {(hotel.cancellation_policy || hotel.child_policy || hotel.general_policies) && (
                          <div className="p-3 rounded-lg bg-muted/30 border border-border/60 space-y-1 text-xs">
                            <span className="font-bold text-foreground block">Políticas Extraídas do Hotel:</span>
                            {hotel.cancellation_policy && (
                              <p className="text-muted-foreground whitespace-pre-line">{hotel.cancellation_policy}</p>
                            )}
                            {hotel.child_policy && (
                              <p className="text-muted-foreground whitespace-pre-line">Crianças: {hotel.child_policy}</p>
                            )}
                            {hotel.general_policies && (
                              <p className="text-muted-foreground whitespace-pre-line">{hotel.general_policies}</p>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ABA 5: TRANSFERS & PASSEIOS */}
              {activeReviewTab === "transfers" && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <span className="text-xs font-bold text-foreground block">
                      Transfers & Receptivos ({parsedData.transfers?.length || 0})
                    </span>
                    {(parsedData.transfers || []).map((trf, index) => (
                      <div key={index} className="p-3 rounded-lg bg-card border border-border space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Receptivo / Fornecedor:
                            </label>
                            <Input
                              value={trf.supplier || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.transfers];
                                updated[index].supplier = e.target.value;
                                setParsedData({ ...parsedData, transfers: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Trecho:
                            </label>
                            <Input
                              value={`${trf.origin || ""} → ${trf.destination || ""}`}
                              onChange={(e) => {
                                const updated = [...parsedData.transfers];
                                const parts = e.target.value.split("→");
                                updated[index].origin = parts[0]?.trim();
                                updated[index].destination = parts[1]?.trim();
                                setParsedData({ ...parsedData, transfers: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-bold text-muted-foreground block mb-1">
                              Plantão Receptivo 24h:
                            </label>
                            <Input
                              value={trf.emergency_phone || ""}
                              onChange={(e) => {
                                const updated = [...parsedData.transfers];
                                updated[index].emergency_phone = e.target.value;
                                setParsedData({ ...parsedData, transfers: updated });
                              }}
                              className="text-xs h-8"
                            />
                          </div>
                        </div>
                        {(trf.description || trf.baggage_rules || trf.observations) && (
                          <p className="text-xs text-muted-foreground whitespace-pre-line pt-1 border-t border-border/50">
                            {[trf.baggage_rules, trf.description, trf.observations].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Passeios, Combos e Experiências Extraídas */}
                  <div className="space-y-3">
                    <span className="text-xs font-bold text-foreground block">
                      Passeios & Combos ({parsedData.tours?.length || 0})
                    </span>
                    {(parsedData.tours || []).length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nenhum passeio identificado nos documentos.</p>
                    ) : (
                      (parsedData.tours || []).map((tour, index) => (
                        <div key={index} className="p-3 rounded-lg bg-card border border-border space-y-2 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div className="sm:col-span-2">
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Título do Passeio / Combo:
                              </label>
                              <Input
                                value={tour.title || ""}
                                onChange={(e) => {
                                  const updated = [...(parsedData.tours || [])];
                                  updated[index].title = e.target.value;
                                  setParsedData({ ...parsedData, tours: updated });
                                }}
                                className="text-xs h-8"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-bold text-muted-foreground block mb-1">
                                Data / Duração:
                              </label>
                              <Input
                                value={[tour.date, tour.duration].filter(Boolean).join(" · ")}
                                onChange={(e) => {
                                  const updated = [...(parsedData.tours || [])];
                                  updated[index].duration = e.target.value;
                                  setParsedData({ ...parsedData, tours: updated });
                                }}
                                className="text-xs h-8"
                              />
                            </div>
                          </div>
                          {tour.description && (
                            <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">
                              {tour.description}
                            </p>
                          )}
                          {Array.isArray(tour.options) && tour.options.length > 0 && (
                            <div className="text-xs text-foreground/90">
                              <span className="font-bold">Opções:</span> {tour.options.join(" | ")}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Seguro Viagem */}
                  <div className="p-4 rounded-lg bg-card border border-border space-y-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="size-4 text-primary" />
                      <span className="text-xs font-bold text-foreground">Seguro Viagem e Assistência</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Seguradora:
                        </label>
                        <Input
                          value={parsedData.insurance?.provider || ""}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              insurance: { ...parsedData.insurance, provider: e.target.value },
                            })
                          }
                          className="text-xs h-8"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Nº da Apólice:
                        </label>
                        <Input
                          value={parsedData.insurance?.policy_number || ""}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              insurance: { ...parsedData.insurance, policy_number: e.target.value },
                            })
                          }
                          className="text-xs h-8 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Central Médica 24h:
                        </label>
                        <Input
                          value={parsedData.insurance?.emergency_phone || ""}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              insurance: { ...parsedData.insurance, emergency_phone: e.target.value },
                            })
                          }
                          className="text-xs h-8"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ABA 5B: ROTEIRO DIA A DIA (CIRCUITOS) */}
              {activeReviewTab === "roteiro" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">
                      Roteiro Dia a Dia ({parsedData.itinerary_days?.length || 0} dias)
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setParsedData({
                          ...parsedData,
                          itinerary_days: [
                            ...(parsedData.itinerary_days || []),
                            {
                              day_number: (parsedData.itinerary_days?.length || 0) + 1,
                              title: `Dia ${(parsedData.itinerary_days?.length || 0) + 1}`,
                              description: "",
                              city: parsedData.destination_city || "",
                              hotel_name: "",
                            },
                          ],
                        })
                      }
                      className="h-11 min-h-11 text-xs gap-1"
                    >
                      <Plus className="size-3.5" />
                      <span>Adicionar Dia</span>
                    </Button>
                  </div>

                  {(!parsedData.itinerary_days || parsedData.itinerary_days.length === 0) ? (
                    <div className="p-4 rounded-lg border border-dashed border-border text-xs text-muted-foreground">
                      Nenhum roteiro dia a dia extraído. Clique em &quot;Adicionar Dia&quot; para montar manualmente.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {parsedData.itinerary_days.map((day, idx) => (
                        <div key={idx} className="p-4 rounded-lg bg-card border border-border space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-primary">Dia {day.day_number || idx + 1}</span>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() =>
                                setParsedData({
                                  ...parsedData,
                                  itinerary_days: (parsedData.itinerary_days || [])
                                    .filter((_, i) => i !== idx)
                                    .map((d, k) => ({ ...d, day_number: k + 1 })),
                                })
                              }
                              aria-label="Remover dia"
                              className="size-11 text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <Input
                              value={day.title || ""}
                              onChange={(e) =>
                                setParsedData({
                                  ...parsedData,
                                  itinerary_days: (parsedData.itinerary_days || []).map((d, i) =>
                                    i === idx ? { ...d, title: e.target.value } : d,
                                  ),
                                })
                              }
                              placeholder="Título do dia"
                              className="text-xs h-11"
                            />
                            <Input
                              value={day.city || ""}
                              onChange={(e) =>
                                setParsedData({
                                  ...parsedData,
                                  itinerary_days: (parsedData.itinerary_days || []).map((d, i) =>
                                    i === idx ? { ...d, city: e.target.value } : d,
                                  ),
                                })
                              }
                              placeholder="Cidade"
                              className="text-xs h-11"
                            />
                            <Input
                              value={day.hotel_name || ""}
                              onChange={(e) =>
                                setParsedData({
                                  ...parsedData,
                                  itinerary_days: (parsedData.itinerary_days || []).map((d, i) =>
                                    i === idx ? { ...d, hotel_name: e.target.value } : d,
                                  ),
                                })
                              }
                              placeholder="Hotel da pernoite"
                              className="text-xs h-11"
                            />
                          </div>
                          <Textarea
                            value={day.description || ""}
                            onChange={(e) =>
                              setParsedData({
                                ...parsedData,
                                itinerary_days: (parsedData.itinerary_days || []).map((d, i) =>
                                  i === idx ? { ...d, description: e.target.value } : d,
                                ),
                              })
                            }
                            placeholder="Descrição das atividades, transfers e visitas do dia..."
                            rows={2}
                            className="text-xs resize-none"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ABA 6: FINANCEIRO & REGRAS TARIFÁRIAS */}
              {activeReviewTab === "financeiro" && (
                <div className="space-y-4">
                  {/* Dados de Pagamento */}
                  <div className="p-4 rounded-lg bg-card border border-border space-y-3">
                    <div className="flex items-center gap-2">
                      <CreditCard className="size-4 text-primary" />
                      <span className="text-xs font-bold text-foreground">Forma de Pagamento e Parcelas</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Valor Total (R$):
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          value={
                            parsedData.financial_details?.total_amount_cents
                              ? (parsedData.financial_details.total_amount_cents / 100).toFixed(2)
                              : ""
                          }
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            setParsedData({
                              ...parsedData,
                              financial_details: {
                                ...parsedData.financial_details,
                                total_amount_cents: Math.round(val * 100),
                              },
                            });
                          }}
                          className="text-xs h-8 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Forma de Pagamento:
                        </label>
                        <Input
                          value={parsedData.financial_details?.payment_method || ""}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              financial_details: {
                                ...parsedData.financial_details,
                                payment_method: e.target.value,
                              },
                            })
                          }
                          placeholder="Ex: Cartão 10x sem juros"
                          className="text-xs h-8"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Quantidade de Parcelas:
                        </label>
                        <Input
                          type="number"
                          value={parsedData.financial_details?.installments_count || 1}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              financial_details: {
                                ...parsedData.financial_details,
                                installments_count: parseInt(e.target.value) || 1,
                              },
                            })
                          }
                          className="text-xs h-8 font-mono"
                        />
                      </div>
                    </div>

                    {/* Recibo / Observação de Quitação */}
                    <div>
                      <label className="text-xs font-bold text-muted-foreground block mb-1">
                        Dados do Recibo / Fatura:
                      </label>
                      <Input
                        value={parsedData.financial_details?.receipt_info || ""}
                        onChange={(e) =>
                          setParsedData({
                            ...parsedData,
                            financial_details: {
                              ...parsedData.financial_details,
                              receipt_info: e.target.value,
                            },
                          })
                        }
                        placeholder="Nº do Recibo ou status faturado junto à operadora"
                        className="text-xs h-8"
                      />
                    </div>

                    {parsedData.financial_details?.receipt && (
                      <div className="p-3 rounded-lg bg-muted/30 border border-border/60 space-y-1 text-xs">
                        <span className="font-bold text-foreground block">
                          Recibo Estruturado ({parsedData.financial_details.payment_type || "Pagamento"})
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-muted-foreground">
                          {parsedData.financial_details.receipt.receipt_number && (
                            <span>Recibo: {parsedData.financial_details.receipt.receipt_number}</span>
                          )}
                          {parsedData.financial_details.receipt.payment_date && (
                            <span>
                              Data: {parsedData.financial_details.receipt.payment_date}{" "}
                              {parsedData.financial_details.receipt.payment_time || ""}
                            </span>
                          )}
                          {parsedData.financial_details.receipt.card_brand && (
                            <span>
                              Cartão: {parsedData.financial_details.receipt.card_brand}{" "}
                              {parsedData.financial_details.receipt.card_masked || ""}
                            </span>
                          )}
                          {parsedData.financial_details.receipt.authorization_code && (
                            <span>
                              Autorização: {parsedData.financial_details.receipt.authorization_code} · Aprovação:{" "}
                              {parsedData.financial_details.receipt.approval_code || "-"}
                            </span>
                          )}
                          {parsedData.financial_details.receipt.tid && (
                            <span className="sm:col-span-2 font-mono">
                              TID: {parsedData.financial_details.receipt.tid}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Precificação & Comissão Editável (Override de Campanha / Net / RAV) */}
                  <div className="p-4 rounded-lg bg-card border border-border space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground">
                        Precificação & Comissão da Agência (Editável p/ Campanha ou Net)
                      </span>
                      <span className="text-2xs font-mono text-muted-foreground">
                        Receita Agência Estimada: <strong className="text-foreground">{formatMoney(settlementPreview.agencyRevenueCents)}</strong>
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="text-2xs font-semibold text-muted-foreground block mb-1">
                          Regime Tarifário
                        </label>
                        <select
                          value={(parsedData.financial_details as any)?.fare_pricing_mode || "gross"}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              financial_details: {
                                ...parsedData.financial_details,
                                fare_pricing_mode: e.target.value,
                              } as any,
                            })
                          }
                          className="w-full h-11 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                        >
                          <option value="gross">Gross (Comissão %)</option>
                          <option value="net">Net + Markup</option>
                          <option value="gross_plus_over">Gross + Over / RAV</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-2xs font-semibold text-muted-foreground block mb-1">
                          Comissão Agência (%)
                        </label>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={(parsedData.financial_details as any)?.agency_commission_pct ?? ""}
                          placeholder="Padrão fornecedor"
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            setParsedData({
                              ...parsedData,
                              financial_details: {
                                ...parsedData.financial_details,
                                agency_commission_pct: raw === "" ? undefined : Math.max(0, Math.min(100, Number(raw) || 0)),
                              } as any,
                            });
                          }}
                          className="h-11 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-2xs font-semibold text-muted-foreground block mb-1">
                          Custo Net Operador (R$)
                        </label>
                        <CurrencyField
                          value={Number(parsedData.financial_details?.operator_net_cents || 0)}
                          onChange={(cents) =>
                            setParsedData({
                              ...parsedData,
                              financial_details: {
                                ...parsedData.financial_details,
                                operator_net_cents: cents ?? 0,
                              },
                            })
                          }
                          className="h-11 text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-2xs font-semibold text-muted-foreground block mb-1">
                          Taxa Serviço / RAV (R$)
                        </label>
                        <CurrencyField
                          value={Number((parsedData.financial_details as any)?.agency_service_fee_cents || 0)}
                          onChange={(cents) =>
                            setParsedData({
                              ...parsedData,
                              financial_details: {
                                ...parsedData.financial_details,
                                agency_service_fee_cents: cents ?? 0,
                              } as any,
                            })
                          }
                          className="h-11 text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Rateio por Pagador / Casal / Pax & Conta Pré-Configurada */}
                  <div className="p-4 rounded-lg bg-card border border-border space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Landmark className="size-4 text-primary" />
                        <span className="text-xs font-bold text-foreground">
                          Rateio por Pessoa / Casal / Pax e Conta de Destino ({parsedData.financial_details?.payment_splits?.length || 0})
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const defaultAcc = financialAccounts.find((a) => a.is_default) || financialAccounts[0];
                          const currentSplits = parsedData.financial_details?.payment_splits || [];
                          setParsedData({
                            ...parsedData,
                            financial_details: {
                              ...parsedData.financial_details,
                              payment_splits: [
                                ...currentSplits,
                                {
                                  payer_name: parsedData.client_name || "",
                                  pax_group_label: "",
                                  financial_account_id: defaultAcc?.id || null,
                                  payment_method: defaultAcc?.settlement_channel || "pix",
                                  custody_holder: defaultAcc?.custody_holder || "agency",
                                  amount_cents: settlementPreview.unallocatedCents || 0,
                                  installments_count: 1,
                                  status: defaultAcc?.account_type === "operator_billed" ? "billed" : "paid",
                                  receipt_reference: "",
                                },
                              ],
                            },
                          });
                        }}
                        className="text-xs h-11"
                      >
                        <Plus className="size-3.5 mr-1" /> Adicionar Pagador / Forma
                      </Button>
                    </div>

                    {(parsedData.financial_details?.payment_splits || []).length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Nenhum rateio detalhado. Clique em &quot;Adicionar Pagador / Forma&quot; para vincular cada casal/pessoa a um caixa, banco, Pix ou faturado.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {(parsedData.financial_details?.payment_splits || []).map((split, sIdx) => (
                          <div key={sIdx} className="p-3 rounded-lg bg-muted/20 border border-border space-y-2">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label className="text-xs font-bold text-muted-foreground block mb-1">Quem Pagou (Pagador):</label>
                                <Input
                                  value={split.payer_name || ""}
                                  onChange={(e) => {
                                    const next = [...(parsedData.financial_details?.payment_splits || [])];
                                    next[sIdx] = { ...next[sIdx], payer_name: e.target.value };
                                    setParsedData({
                                      ...parsedData,
                                      financial_details: { ...parsedData.financial_details, payment_splits: next },
                                    });
                                  }}
                                  placeholder="Ex: Eloir / Casal 1"
                                  className="text-xs h-9"
                                />
                              </div>
                              <div>
                                <label className="text-xs font-bold text-muted-foreground block mb-1">Casal / Pax Vinculados:</label>
                                <Input
                                  value={split.pax_group_label || ""}
                                  onChange={(e) => {
                                    const next = [...(parsedData.financial_details?.payment_splits || [])];
                                    next[sIdx] = { ...next[sIdx], pax_group_label: e.target.value };
                                    setParsedData({
                                      ...parsedData,
                                      financial_details: { ...parsedData.financial_details, payment_splits: next },
                                    });
                                  }}
                                  placeholder="Ex: Volmir e Janete"
                                  className="text-xs h-9"
                                />
                              </div>
                              <div>
                                <label className="text-xs font-bold text-muted-foreground block mb-1">Conta / Caixa / Meio Configurado:</label>
                                <Select
                                  value={split.financial_account_id || ""}
                                  onValueChange={(accId) => {
                                    const acc = financialAccounts.find((a) => a.id === accId);
                                    const next = [...(parsedData.financial_details?.payment_splits || [])];
                                    next[sIdx] = {
                                      ...next[sIdx],
                                      financial_account_id: accId,
                                      custody_holder: acc?.custody_holder || next[sIdx].custody_holder,
                                      payment_method:
                                        acc?.account_type === "operator_billed"
                                          ? "faturado"
                                          : acc?.settlement_channel || next[sIdx].payment_method,
                                      status: acc?.account_type === "operator_billed" ? "billed" : next[sIdx].status,
                                    };
                                    setParsedData({
                                      ...parsedData,
                                      financial_details: { ...parsedData.financial_details, payment_splits: next },
                                    });
                                  }}
                                >
                                  <SelectTrigger className="text-xs h-9">
                                    <SelectValue placeholder="Selecione conta/meio" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {financialAccounts.map((acc) => (
                                      <SelectItem key={acc.id} value={acc.id}>
                                        {acc.name} ({acc.custody_holder === "agency" ? "Agência" : "Operadora"})
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                              <div>
                                <label className="text-xs font-bold text-muted-foreground block mb-1">Valor (R$):</label>
                                <CurrencyField
                                  compact
                                  value={split.amount_cents ?? 0}
                                  onChange={(cents) => {
                                    const next = [...(parsedData.financial_details?.payment_splits || [])];
                                    next[sIdx] = { ...next[sIdx], amount_cents: cents ?? 0 };
                                    setParsedData({
                                      ...parsedData,
                                      financial_details: { ...parsedData.financial_details, payment_splits: next },
                                    });
                                  }}
                                  className="text-xs h-9"
                                />
                              </div>
                              <div>
                                <label className="text-xs font-bold text-muted-foreground block mb-1">Parcelas:</label>
                                <Input
                                  type="number"
                                  min={1}
                                  max={48}
                                  value={split.installments_count || 1}
                                  onChange={(e) => {
                                    const next = [...(parsedData.financial_details?.payment_splits || [])];
                                    next[sIdx] = { ...next[sIdx], installments_count: parseInt(e.target.value) || 1 };
                                    setParsedData({
                                      ...parsedData,
                                      financial_details: { ...parsedData.financial_details, payment_splits: next },
                                    });
                                  }}
                                  className="text-xs h-9 font-mono"
                                />
                              </div>
                              <div>
                                <label className="text-xs font-bold text-muted-foreground block mb-1">Situação:</label>
                                <Select
                                  value={split.status || "paid"}
                                  onValueChange={(st) => {
                                    const next = [...(parsedData.financial_details?.payment_splits || [])];
                                    next[sIdx] = { ...next[sIdx], status: st as any };
                                    setParsedData({
                                      ...parsedData,
                                      financial_details: { ...parsedData.financial_details, payment_splits: next },
                                    });
                                  }}
                                >
                                  <SelectTrigger className="text-xs h-9">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="paid">Pago / Recebido</SelectItem>
                                    <SelectItem value="pending">Pendente / A Vencer</SelectItem>
                                    <SelectItem value="billed">Faturado (Gera Boleto Operadora)</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="flex items-center gap-2">
                                <Input
                                  value={split.receipt_reference || ""}
                                  onChange={(e) => {
                                    const next = [...(parsedData.financial_details?.payment_splits || [])];
                                    next[sIdx] = { ...next[sIdx], receipt_reference: e.target.value };
                                    setParsedData({
                                      ...parsedData,
                                      financial_details: { ...parsedData.financial_details, payment_splits: next },
                                    });
                                  }}
                                  placeholder="Recibo / Obs"
                                  className="text-xs h-9"
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    const next = (parsedData.financial_details?.payment_splits || []).filter((_, i) => i !== sIdx);
                                    setParsedData({
                                      ...parsedData,
                                      financial_details: { ...parsedData.financial_details, payment_splits: next },
                                    });
                                  }}
                                  className="h-11 px-2 text-destructive shrink-0"
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Resumo Contábil Agência x Operadora */}
                    <div className="p-3 rounded-lg bg-muted/30 border border-border grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-muted-foreground block">Recebido na Agência</span>
                        <span className="font-mono font-bold text-foreground">{formatMoney(settlementPreview.collectedByAgencyTotalCents)}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block">Direto na Operadora</span>
                        <span className="font-mono font-bold text-foreground">{formatMoney(settlementPreview.collectedByOperatorCents)}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block">Faturado (Boleto)</span>
                        <span className="font-mono font-bold text-foreground">{formatMoney(settlementPreview.billedToAgencyCents)}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block">
                          {settlementPreview.operatorPayableCents > 0 ? "Saldo a Pagar à Operadora" : "Comissão a Receber"}
                        </span>
                        <span className={`font-mono font-bold ${settlementPreview.operatorPayableCents > 0 ? "text-destructive" : "text-emerald-600"}`}>
                          {formatMoney(
                            settlementPreview.operatorPayableCents > 0
                              ? settlementPreview.operatorPayableCents
                              : settlementPreview.operatorReceivableCents,
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Regras Tarifárias & Políticas de Cancelamento */}
                  <div className="p-4 rounded-lg bg-card border border-border space-y-3">
                    <div className="flex items-center gap-2">
                      <Receipt className="size-4 text-primary" />
                      <span className="text-xs font-bold text-foreground">Regras Tarifárias e Cancelamento</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Prazo Limite para Cancelamento sem Multa:
                        </label>
                        <Input
                          type="date"
                          value={parsedData.tariff_rules?.cancellation_deadline || ""}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              tariff_rules: {
                                ...parsedData.tariff_rules,
                                cancellation_deadline: e.target.value,
                              },
                            })
                          }
                          className="text-xs h-8"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-muted-foreground block mb-1">
                          Regras de Bagagem Inclusa:
                        </label>
                        <Input
                          value={parsedData.tariff_rules?.baggage_rules || ""}
                          onChange={(e) =>
                            setParsedData({
                              ...parsedData,
                              tariff_rules: {
                                ...parsedData.tariff_rules,
                                baggage_rules: e.target.value,
                              },
                            })
                          }
                          placeholder="Ex: 1x Item Pessoal + 1x Mala de mão"
                          className="text-xs h-8"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-muted-foreground block mb-1">
                        Política de Multas / No-Show:
                      </label>
                      <Textarea
                        rows={2}
                        value={parsedData.tariff_rules?.cancellation_penalty || ""}
                        onChange={(e) =>
                          setParsedData({
                            ...parsedData,
                            tariff_rules: {
                              ...parsedData.tariff_rules,
                              cancellation_penalty: e.target.value,
                            },
                          })
                        }
                        placeholder="Ex: Cancelamento com mais de 30 dias de antecedência sem ônus. Após essa data, retenção de 20%..."
                        className="text-xs rounded-lg"
                      />
                    </div>

                    {Array.isArray(parsedData.tariff_rules?.penalty_tiers) &&
                      parsedData.tariff_rules.penalty_tiers.length > 0 && (
                        <div className="p-3 rounded-lg bg-warning/5 border border-warning/30 space-y-2 text-xs">
                          <span className="font-bold text-foreground block">
                            Faixas e Timers de Multa Extraídos ({parsedData.tariff_rules.penalty_tiers.length}):
                          </span>
                          {parsedData.tariff_rules.penalty_tiers.map((tier, tIdx) => (
                            <div key={tIdx} className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                              <span className="font-medium text-foreground">{tier.label}</span>
                              <span className="font-mono">
                                {tier.penalty_type === "free"
                                  ? "Gratuito"
                                  : tier.penalty_type === "full"
                                    ? "100% / Integral"
                                    : tier.penalty_cents
                                      ? `R$ ${(tier.penalty_cents / 100).toFixed(2)}`
                                      : `${tier.penalty_pct || 0}%`}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {parsedData.tariff_rules?.hotel_policies && (
                        <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1 text-xs">
                          <span className="font-bold text-foreground block">Políticas de Hospedagem</span>
                          <p className="text-muted-foreground whitespace-pre-line max-h-28 overflow-y-auto">
                            {parsedData.tariff_rules.hotel_policies}
                          </p>
                        </div>
                      )}
                      {parsedData.tariff_rules?.air_policies && (
                        <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1 text-xs">
                          <span className="font-bold text-foreground block">Regras Tarifárias Aéreas</span>
                          <p className="text-muted-foreground whitespace-pre-line max-h-28 overflow-y-auto">
                            {parsedData.tariff_rules.air_policies}
                          </p>
                        </div>
                      )}
                      {parsedData.tariff_rules?.transfer_tour_policies && (
                        <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1 text-xs">
                          <span className="font-bold text-foreground block">Políticas de Transfers & Passeios</span>
                          <p className="text-muted-foreground whitespace-pre-line max-h-28 overflow-y-auto">
                            {parsedData.tariff_rules.transfer_tour_policies}
                          </p>
                        </div>
                      )}
                      {parsedData.tariff_rules?.general_operator_policies && (
                        <div className="p-3 rounded-lg bg-muted/20 border border-border/60 space-y-1 text-xs">
                          <span className="font-bold text-foreground block">Condições Gerais da Operadora</span>
                          <p className="text-muted-foreground whitespace-pre-line max-h-28 overflow-y-auto">
                            {parsedData.tariff_rules.general_operator_policies}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Preview Visual do Recibo & Timers de Multa */}
                  <div className="rounded-lg bg-muted/30 p-3 text-xs text-muted-foreground">
                    Ao confirmar, o valor total será contabilizado apenas como <strong className="text-foreground">Faturamento Bruto</strong> na Planilha de Vendas &amp; Comissões, e somente a <strong className="text-foreground">Comissão + Over</strong> da agência entrará como lançamento financeiro.
                  </div>
                  <TripPaymentReceiptCard
                    financialDetails={parsedData.financial_details}
                    operatorName={parsedData.operator_name}
                    totalTripCents={parsedData.financial_details?.total_amount_cents || 0}
                  />
                  <PenaltyMiniTimer
                    tiers={parsedData.tariff_rules?.penalty_tiers}
                    agencyPenaltyPct={parsedData.tariff_rules?.agency_penalty_pct ?? 0}
                    totalPackageCents={parsedData.financial_details?.total_amount_cents || 0}
                  />
                </div>
              )}
            </div>
          )}

          {/* PASSO 3: CONCLUSÃO & VOUCHER GERADO */}
          {step === "done" && (
            <div className="text-center py-8 space-y-4">
              <div className="size-12 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center mx-auto">
                <Check className="size-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Sincronização Concluída com Sucesso!</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                  A viagem foi atualizada com o roteiro consolidado, passageiros com validades de documento verificadas e o voucher oficial emitido.
                </p>
              </div>

              {createdVoucherUrl && (
                <div className="p-4 rounded-lg bg-muted/40 border border-border max-w-md mx-auto space-y-3 text-left">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-muted-foreground">Link Público do Voucher:</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}${createdVoucherUrl}`);
                        toast.success("Link copiado para a área de transferência!");
                      }}
                      className="text-primary hover:underline flex items-center gap-1 cursor-pointer font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Copy className="size-3" /> Copiar Link
                    </button>
                  </div>
                  <div className="p-3 rounded-lg bg-background border border-border text-xs font-mono truncate text-foreground select-all">
                    {`${window.location.origin}${createdVoucherUrl}`}
                  </div>
                  <Button asChild className="w-full h-9 text-xs font-bold min-h-11 sm:min-h-0">
                    <a href={createdVoucherUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-3.5 mr-2" /> Abrir Voucher do Passageiro
                    </a>
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── FOOTER COM AÇÕES ── */}
        <div className="p-4 border-t border-border bg-card flex items-center justify-between">
          {step === "input" && (
            <>
              <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} className="text-xs">
                Cancelar
              </Button>
              <Button
                onClick={handleRunOCR}
                disabled={isAnalyzing || (documents.length === 0 && !rawText.trim())}
                className="text-xs font-bold gap-2"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> Processando OCR ({documents.length} arq)...
                  </>
                ) : (
                  <>
                    <FileText className="size-3.5" /> Extrair com IA Multimodal
                  </>
                )}
              </Button>
            </>
          )}

          {step === "review" && (
            <>
              <Button variant="outline" size="sm" onClick={() => setStep("input")} className="text-xs">
                Voltar aos Arquivos
              </Button>
              <Button
                onClick={handleApplyToTrip}
                disabled={isApplying}
                className="text-xs font-bold bg-primary text-primary-foreground gap-2"
              >
                {isApplying ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> Sincronizando Viagem...
                  </>
                ) : (
                  <>
                    <Check className="size-3.5" /> Confirmar e Sincronizar Viagem
                  </>
                )}
              </Button>
            </>
          )}

          {step === "done" && (
            <Button
              onClick={() => onOpenChange(false)}
              className="w-full text-xs font-bold"
            >
              Concluir e Voltar
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
