import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  FileCheck2,
  Loader2,
  Package,
  Plus,
  Receipt,
  Send,
  Trash2,
  Wrench,
  LayoutTemplate,
} from "lucide-react";
import { MasterCatalogSearchDialog } from "@/components/admin/catalog/master-catalog-search-dialog";
import { ServiceSearchDialog } from "@/components/admin/services/service-search-dialog";
import { WaesyStudioShell } from "@/components/studio/WaesyStudioShell";
import { sanitizeRichDocumentHtml } from "@/lib/sanitize";
import {
  WaesyDocumentEditor,
  type DocumentPageSetup,
} from "@/components/studio/WaesyDocumentEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { Label } from "@/components/ui/label";
import { CurrencyField } from "@/components/ui/currency-field";
import {
  getQuoteDetail,
  updateQuote,
  updateQuoteStatus,
  type QuoteItemInput,
} from "@/services/quotes.functions";
import { compileContractFromQuote } from "@/services/contract-compiler.functions";
import { DocumentExportMenu } from "@/components/documents/DocumentExportMenu";
import { sanitizeProposalFilename } from "@/lib/tourism/proposal-export";
import { formatMoney } from "@/lib/money";

export const Route = createFileRoute("/workspace/orcamentos/$id/editor")({
  head: () => ({ meta: [{ title: "Editor de Orçamento | Workspace Waesy" }] }),
  loader: async ({ params }) => {
    try {
      const quote = await getQuoteDetail({ data: { quote_id: params.id } });
      return { quote };
    } catch (err) {
      console.error("[loader:workspace.orcamentos.$id.editor] Error:", err);
      return { quote: null };
    }
  },
  component: QuoteFullPageStudioEditor,
});

interface EditableItemRow {
  localId: string;
  item_type: "product_variant" | "service" | "rental_equipment" | "manual_item";
  name: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
  discount_cents: number;
}

function QuoteFullPageStudioEditor() {
  const { quote } = (Route.useLoaderData() as { quote: any }) || {};
  const navigate = useNavigate();

  const [title, setTitle] = useState<string>(
    quote?.internal_notes || quote?.quote_number || "Orçamento",
  );
  const [guestName, setGuestName] = useState<string>(quote?.customer_name || "");
  const [guestEmail, setGuestEmail] = useState<string>(quote?.customer_email || "");
  const [guestPhone, setGuestPhone] = useState<string>(quote?.customer_phone || "");
  const [validUntil, setValidUntil] = useState<string>(
    quote?.valid_until ? String(quote.valid_until).slice(0, 10) : "",
  );
  const initialItems: EditableItemRow[] = useMemo(() => {
    if (Array.isArray(quote?.items) && quote.items.length > 0) {
      return quote.items.map((item: any, idx: number) => ({
        localId: item.id || `row-${idx}`,
        item_type: item.item_type || "manual_item",
        name: item.name || "",
        description: item.description || "",
        quantity: Math.max(1, Number(item.quantity || 1)),
        unit_price_cents: Math.max(0, Number(item.unit_price_cents || 0)),
        discount_cents: Math.max(0, Number(item.discount_cents || 0)),
      }));
    }
    return [
      {
        localId: "row-0",
        item_type: "manual_item",
        name: "Serviço / Item Principal",
        description: "",
        quantity: 1,
        unit_price_cents: 0,
        discount_cents: 0,
      },
    ];
  }, [quote?.id]);

  const initialItemDiscountCents = useMemo(
    () => initialItems.reduce((sum, item) => sum + Math.max(0, item.discount_cents), 0),
    [initialItems],
  );

  const [installmentsText, setInstallmentsText] = useState<string>(
    String((quote?.custom_fields as any)?.payment_terms || "À vista ou parcelado em até 6x"),
  );
  const [extraDiscountCents, setExtraDiscountCents] = useState<number>(() =>
    Math.max(0, Number(quote?.discount_cents || 0) - initialItemDiscountCents),
  );
  const [documentHtml, setDocumentHtml] = useState<string>(
    typeof quote?.conditions === "string" && !quote.conditions.trim().startsWith("{")
      ? quote.conditions
      : "<p>Condições comerciais, prazos de entrega e observações do orçamento.</p>",
  );
  const [pageSetup, setPageSetup] = useState<DocumentPageSetup>({
    margins: "normal",
    orientation: "portrait",
    showHeaderFooter: true,
    headerText: quote?.quote_number ? `Orçamento ${quote.quote_number}` : "Orçamento Comercial",
    footerText: "Válido conforme condições comerciais descritas",
  });
  const [items, setItems] = useState<EditableItemRow[]>(initialItems);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [currentStatus, setCurrentStatus] = useState<string>(quote?.status || "draft");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [serviceOpen, setServiceOpen] = useState(false);

  const totals = useMemo(() => {
    const subtotal = items.reduce(
      (sum, row) => sum + Math.max(0, row.unit_price_cents * Math.max(1, row.quantity)),
      0,
    );
    const itemDiscount = items.reduce((sum, row) => sum + Math.max(0, row.discount_cents), 0);
    const totalDiscount = Math.min(subtotal, itemDiscount + Math.max(0, extraDiscountCents));
    const total = Math.max(0, subtotal - totalDiscount);
    return { subtotal, totalDiscount, total };
  }, [items, extraDiscountCents]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const quoteMarkdown = useMemo(() => {
    const rowsMd = items
      .filter((r) => r.name.trim().length > 0)
      .map((r) => {
        const lineTotal = Math.max(0, r.unit_price_cents * Math.max(1, r.quantity) - r.discount_cents);
        return `| ${r.name.trim()} | ${r.quantity} | ${formatMoney(r.unit_price_cents)} | ${formatMoney(r.discount_cents)} | ${formatMoney(lineTotal)} |`;
      })
      .join("\n");
    return [
      `# ${title || quote?.quote_number || "Orçamento"}`,
      guestName ? `**Cliente:** ${guestName}` : "",
      guestPhone ? `**WhatsApp:** ${guestPhone}` : "",
      validUntil ? `**Válido até:** ${validUntil}` : "",
      installmentsText ? `**Parcelamento:** ${installmentsText}` : "",
      "\n## Itens do Orçamento",
      "| Item | Qtd | Unitário | Desconto | Total |",
      "| :--- | ---: | ---: | ---: | ---: |",
      rowsMd,
      `\n**Subtotal:** ${formatMoney(totals.subtotal)}`,
      totals.totalDiscount > 0 ? `**Descontos:** - ${formatMoney(totals.totalDiscount)}` : "",
      `**Total:** ${formatMoney(totals.total)}`,
    ]
      .filter(Boolean)
      .join("\n");
  }, [title, quote?.quote_number, guestName, guestPhone, validUntil, installmentsText, items, totals]);

  if (!quote?.id) {
    return (
      <div className="max-w-md mx-auto py-20 text-center space-y-4">
        <p className="text-sm text-muted-foreground">Orçamento não encontrado.</p>
        <Button asChild variant="outline" className="h-11 min-h-11 rounded-lg">
          <Link to="/workspace/orcamentos">Voltar</Link>
        </Button>
      </div>
    );
  }

  const updateRow = (localId: string, patch: Partial<EditableItemRow>) => {
    setItems((prev) => prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r)));
    setHasUnsavedChanges(true);
  };

  const addRow = () => {
    setItems((prev) => [
      ...prev,
      {
        localId: `row-${Date.now()}`,
        item_type: "manual_item",
        name: "",
        description: "",
        quantity: 1,
        unit_price_cents: 0,
        discount_cents: 0,
      },
    ]);
    setHasUnsavedChanges(true);
  };

  const appendCatalogProduct = (product: any) => {
    const unitPriceCents = Math.max(
      0,
      Math.round(Number(product?.price_cents ?? product?.suggested_price_cents ?? 0)),
    );
    setItems((prev) => [
      ...prev.filter((r) => r.name.trim().length > 0 || r.unit_price_cents > 0),
      {
        localId: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        item_type: "product_variant",
        name: String(product?.name || product?.title || "Produto"),
        description: String(product?.description || product?.brand || ""),
        quantity: 1,
        unit_price_cents: unitPriceCents,
        discount_cents: 0,
      },
    ]);
    setHasUnsavedChanges(true);
    setCatalogOpen(false);
    toast.success("Produto adicionado ao orçamento.");
  };

  const appendCatalogService = (service: any) => {
    const unitPriceCents = Math.max(
      0,
      Math.round(Number(service?.price_cents ?? service?.base_price_cents ?? 0)),
    );
    setItems((prev) => [
      ...prev.filter((r) => r.name.trim().length > 0 || r.unit_price_cents > 0),
      {
        localId: `svc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        item_type: "service",
        name: String(service?.name || service?.title || "Serviço"),
        description: String(service?.description || ""),
        quantity: 1,
        unit_price_cents: unitPriceCents,
        discount_cents: 0,
      },
    ]);
    setHasUnsavedChanges(true);
    setServiceOpen(false);
    toast.success("Serviço adicionado ao orçamento.");
  };

  const removeRow = (localId: string) => {
    if (items.length <= 1) {
      toast.error("Mantenha ao menos um item no orçamento.");
      return;
    }
    setItems((prev) => prev.filter((r) => r.localId !== localId));
    setHasUnsavedChanges(true);
  };

  const handleSave = async () => {
    const validItems: QuoteItemInput[] = items
      .filter((r) => r.name.trim().length > 0)
      .map((r, idx) => ({
        item_type: r.item_type,
        name: r.name.trim(),
        description: r.description.trim() || undefined,
        unit_price_cents: Math.max(0, Math.round(r.unit_price_cents)),
        quantity: Math.max(1, Math.round(r.quantity)),
        discount_cents: Math.max(0, Math.round(r.discount_cents)),
        position: idx,
      }));

    if (validItems.length === 0) {
      toast.error("Informe o nome de ao menos 1 item.");
      return;
    }

    setIsSaving(true);
    try {
      await updateQuote({
        data: {
          quote_id: quote.id,
          guest_name: guestName.trim() || null,
          guest_email: guestEmail.trim() || null,
          guest_phone: guestPhone.trim() || null,
          valid_until: validUntil ? `${validUntil}T23:59:59.000Z` : null,
          conditions: documentHtml,
          internal_notes: title.trim() || quote.quote_number,
          discount_cents: extraDiscountCents,
          custom_fields: {
            ...((quote.custom_fields as Record<string, unknown>) || {}),
            payment_terms: installmentsText.trim(),
          },
          items: validItems,
        },
      });
      setHasUnsavedChanges(false);
      toast.success("Orçamento salvo.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar orçamento.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleMarkSent = async () => {
    try {
      await handleSave();
      await updateQuoteStatus({
        data: { quote_id: quote.id, status: "sent" },
      });
      setCurrentStatus("sent");
      toast.success("Orçamento marcado como enviado.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar status.");
    }
  };

  const handleCopyLink = () => {
    const url = `${window.location.origin}/workspace/orcamentos/${quote.id}`;
    navigator.clipboard.writeText(url);
    toast.success("Link copiado.");
  };

  const handleConvertToContract = async () => {
    setIsConverting(true);
    try {
      await handleSave();
      const res = await compileContractFromQuote({
        data: {
          quoteId: quote.id,
          customTitle: `Contrato — ${title || quote.quote_number}`,
        },
      });
      if (res?.contractId) {
        toast.success("Contrato gerado a partir do orçamento.");
        navigate({ to: "/workspace/contratos/$id/editor", params: { id: res.contractId } });
      }
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível converter em contrato.");
    } finally {
      setIsConverting(false);
    }
  };

  const leftPanel = (
    <div className="space-y-5">
      <div className="space-y-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Cliente
        </p>
        <div className="space-y-2">
          <Label htmlFor="quote-guest-name" className="text-xs">Nome</Label>
          <Input
            id="quote-guest-name"
            value={guestName}
            onChange={(e) => { setGuestName(e.target.value); setHasUnsavedChanges(true); }}
            placeholder="Nome do cliente"
            className="h-11 min-h-11 rounded-lg text-xs"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="quote-guest-phone" className="text-xs">WhatsApp</Label>
          <Input
            id="quote-guest-phone"
            value={guestPhone}
            onChange={(e) => { setGuestPhone(e.target.value); setHasUnsavedChanges(true); }}
            placeholder="(00) 00000-0000"
            className="h-11 min-h-11 rounded-lg text-xs"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="quote-guest-email" className="text-xs">E-mail</Label>
          <Input
            id="quote-guest-email"
            type="email"
            value={guestEmail}
            onChange={(e) => { setGuestEmail(e.target.value); setHasUnsavedChanges(true); }}
            placeholder="cliente@email.com"
            className="h-11 min-h-11 rounded-lg text-xs"
          />
        </div>
      </div>

      <div className="space-y-3 pt-4 border-t border-border">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Condições e Validade
        </p>
        <div className="space-y-2">
          <Label htmlFor="quote-valid-until" className="text-xs">Válido até</Label>
          <Input
            id="quote-valid-until"
            type="date"
            value={validUntil}
            onChange={(e) => { setValidUntil(e.target.value); setHasUnsavedChanges(true); }}
            className="h-11 min-h-11 rounded-lg text-xs"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="quote-payment-terms" className="text-xs">Parcelamento</Label>
          <Input
            id="quote-payment-terms"
            value={installmentsText}
            onChange={(e) => { setInstallmentsText(e.target.value); setHasUnsavedChanges(true); }}
            placeholder="Ex.: Entrada 30% + 6x"
            className="h-11 min-h-11 rounded-lg text-xs"
          />
        </div>
        <div className="space-y-2">
          <Label className="text-xs">Desconto Global</Label>
          <CurrencyField
            value={extraDiscountCents}
            onChange={(cents) => { setExtraDiscountCents(cents ?? 0); setHasUnsavedChanges(true); }}
            className="h-11 min-h-11 rounded-lg text-xs"
          />
        </div>
      </div>

      <div className="space-y-2 pt-4 border-t border-border text-xs tabular-nums">
        <div className="flex justify-between text-muted-foreground">
          <span>Subtotal</span>
          <span>{formatMoney(totals.subtotal)}</span>
        </div>
        {totals.totalDiscount > 0 && (
          <div className="flex justify-between text-emerald-700">
            <span>Descontos</span>
            <span>- {formatMoney(totals.totalDiscount)}</span>
          </div>
        )}
        <div className="flex justify-between text-sm font-bold text-foreground pt-2 border-t border-border">
          <span>Total</span>
          <span>{formatMoney(totals.total)}</span>
        </div>
      </div>
    </div>
  );

  return (
    <WaesyStudioShell
      kind="orcamento"
      title={title}
      onTitleChange={(next) => { setTitle(next); setHasUnsavedChanges(true); }}
      statusLabel={currentStatus}
      backTo={`/workspace/orcamentos/${quote.id}`}
      onSave={handleSave}
      isSaving={isSaving}
      hasUnsavedChanges={hasUnsavedChanges}
      leftPanel={leftPanel}
      extraActions={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={handleCopyLink}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
          >
            <Copy className="size-4" />
            <span className="hidden sm:inline">Copiar Link</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleMarkSent}
            disabled={isSaving}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
          >
            {currentStatus === "sent" ? (
              <CheckCircle2 className="size-4 text-emerald-600" />
            ) : (
              <Send className="size-4" />
            )}
            <span className="hidden sm:inline">Enviar</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleConvertToContract}
            disabled={isConverting}
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
          >
            {isConverting ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <FileCheck2 className="size-4" />
            )}
            <span className="hidden sm:inline">Converter em Contrato</span>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
          >
            <Link to="/workspace/financeiro/faturas">
              <Receipt className="size-4" />
              <span className="hidden sm:inline">Faturas</span>
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2"
          >
            <Link to="/workspace/builder" search={{ doc: undefined }}>
              <LayoutTemplate className="size-4" />
              <span className="hidden sm:inline">Builder</span>
            </Link>
          </Button>
          <DocumentExportMenu
            elementId="quote-printable-sheet"
            filenameBase={sanitizeProposalFilename(title || quote.quote_number || "orcamento", "pdf").replace(/\.pdf$/i, "")}
            title={title || quote.quote_number || "Orçamento"}
            subtitle={guestName ? `Cliente: ${guestName}` : undefined}
            agencyName={quote.store_name || "Estabelecimento"}
            pageFormat={pageSetup.orientation === "landscape" ? "a4-landscape" : "a4-portrait"}
            markdownContent={quoteMarkdown}
            fallbackHtml={documentHtml}
            onBeforeExport={async () => {
              if (hasUnsavedChanges) {
                await handleSave();
              }
            }}
            onCopyPublicLink={handleCopyLink}
            compact
          />
        </>
      }
    >
      <div className="w-full space-y-6">
        {/* Grade Editável de Itens */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Itens do Orçamento</h2>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCatalogOpen(true)}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-semibold gap-1"
              >
                <Package className="size-4" />
                <span>Produto</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setServiceOpen(true)}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-semibold gap-1"
              >
                <Wrench className="size-4" />
                <span>Serviço</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addRow}
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-lg text-xs font-semibold gap-1"
              >
                <Plus className="size-4" />
                <span>Item Manual</span>
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto scroll-area border-y border-border">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-3 text-left font-semibold">Item</th>
                  <th className="py-2 px-2 text-right font-semibold w-20">Qtd</th>
                  <th className="py-2 px-2 text-right font-semibold w-36">Unitário</th>
                  <th className="py-2 px-2 text-right font-semibold w-32">Desconto</th>
                  <th className="py-2 px-2 text-right font-semibold w-28">Total</th>
                  <th className="py-2 pl-2 w-11" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {items.map((row) => {
                  const rowTotal = Math.max(
                    0,
                    row.unit_price_cents * Math.max(1, row.quantity) - row.discount_cents,
                  );
                  return (
                    <tr key={row.localId}>
                      <td className="py-2 pr-3 space-y-1">
                        <Input
                          value={row.name}
                          onChange={(e) => updateRow(row.localId, { name: e.target.value })}
                          placeholder="Descrição do item"
                          aria-label="Nome do item"
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <NumericField
                          min={1}
                          fallbackValue={1}
                          value={row.quantity}
                          onChange={(val) => updateRow(row.localId, { quantity: val })}
                          aria-label="Quantidade"
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs text-right tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <CurrencyField
                          value={row.unit_price_cents}
                          onChange={(cents) => updateRow(row.localId, { unit_price_cents: cents ?? 0 })}
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <CurrencyField
                          value={row.discount_cents}
                          onChange={(cents) => updateRow(row.localId, { discount_cents: cents ?? 0 })}
                          className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs"
                        />
                      </td>
                      <td className="py-2 px-2 text-right font-semibold tabular-nums text-foreground">
                        {formatMoney(rowTotal)}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeRow(row.localId)}
                          aria-label="Remover item"
                          className="size-11 min-h-11 text-destructive rounded-lg"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Redação WYSIWYG A4 das Condições Comerciais */}
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">Escopo e Condições Comerciais</h2>
          <WaesyDocumentEditor
            value={documentHtml}
            onChange={(nextHtml) => { setDocumentHtml(nextHtml); setHasUnsavedChanges(true); }}
            pageSetup={pageSetup}
            onPageSetupChange={setPageSetup}
            minHeightClass="min-h-96"
          />
        </section>
      </div>

      {/* Folha semântica limpa para captura PDF/PNG/HTML/Word sem inputs nem toolbars */}
      <div
        aria-hidden="true"
        className="fixed -left-full top-0 w-full max-w-3xl pointer-events-none opacity-0"
      >
        <div id="quote-printable-sheet" className="bg-background text-foreground p-8 space-y-6">
          <header className="border-b border-slate-200 pb-4 flex items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-500">Orçamento Comercial</p>
              <h1 className="text-xl font-bold text-slate-900">{title || quote.quote_number}</h1>
              {guestName ? <p className="text-sm text-slate-700 mt-1">Cliente: {guestName}</p> : null}
              {guestPhone ? <p className="text-xs text-slate-500">WhatsApp: {guestPhone}</p> : null}
            </div>
            <div className="text-right text-xs text-slate-600 space-y-1">
              {quote.quote_number ? <p className="font-semibold">#{quote.quote_number}</p> : null}
              {validUntil ? <p>Válido até: {validUntil}</p> : null}
              {installmentsText ? <p>{installmentsText}</p> : null}
            </div>
          </header>

          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-300 text-slate-600">
                <th className="py-2 text-left font-semibold">Item</th>
                <th className="py-2 text-right font-semibold">Qtd</th>
                <th className="py-2 text-right font-semibold">Unitário</th>
                <th className="py-2 text-right font-semibold">Desconto</th>
                <th className="py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.filter((r) => r.name.trim().length > 0).map((row) => {
                const rowTotal = Math.max(0, row.unit_price_cents * Math.max(1, row.quantity) - row.discount_cents);
                return (
                  <tr key={row.localId}>
                    <td className="py-2 pr-3 font-medium text-slate-900">{row.name}</td>
                    <td className="py-2 text-right tabular-nums">{row.quantity}</td>
                    <td className="py-2 text-right tabular-nums">{formatMoney(row.unit_price_cents)}</td>
                    <td className="py-2 text-right tabular-nums">{formatMoney(row.discount_cents)}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">{formatMoney(rowTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="border-t border-slate-200 pt-3 flex flex-col items-end text-xs space-y-1 tabular-nums">
            <div className="flex gap-6 text-slate-600">
              <span>Subtotal</span>
              <span>{formatMoney(totals.subtotal)}</span>
            </div>
            {totals.totalDiscount > 0 ? (
              <div className="flex gap-6 text-emerald-700">
                <span>Descontos</span>
                <span>- {formatMoney(totals.totalDiscount)}</span>
              </div>
            ) : null}
            <div className="flex gap-6 text-sm font-bold text-slate-900 pt-1">
              <span>Total</span>
              <span>{formatMoney(totals.total)}</span>
            </div>
          </div>

          <section
            className="prose prose-sm max-w-none border-t border-slate-200 pt-4 text-xs text-slate-700"
            dangerouslySetInnerHTML={{ __html: sanitizeRichDocumentHtml(documentHtml) }}
          />
        </div>
      </div>
      <MasterCatalogSearchDialog
        open={catalogOpen}
        onOpenChange={setCatalogOpen}
        onSelectProduct={appendCatalogProduct}
      />
      <ServiceSearchDialog
        open={serviceOpen}
        onOpenChange={setServiceOpen}
        onSelectService={appendCatalogService}
      />
    </WaesyStudioShell>
  );
}
