import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChefHat, Loader2, Plus, Settings, Trash2, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericField } from "@/components/ui/numeric-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { EmptyState, ErrorState } from "@/components/state/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DEFAULT_POS_COMANDA_SETTINGS,
  formatComandaNumber,
  type ComandaNumberingMode,
  type FiscalDefaultDocType,
  type FiscalEmissionMode,
  type PrintPaperWidth,
} from "@/lib/comanda-numbering";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  deleteRestaurantTable,
  getPosSettings,
  listKdsActiveOrders,
  listRestaurantTables,
  savePosSettings,
  saveRestaurantTable,
  updateKdsItemStatus,
  updateKdsOrderStatus,
  updateRestaurantTableStatus,
} from "@/services/pdv.functions";
import { KDSOrderCard, type KDSOrder } from "@/components/pos/kds-order-card";

export function PdvSettingsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [maxDiscount, setMaxDiscount] = useState(DEFAULT_POS_COMANDA_SETTINGS.max_discount_without_pin);
  const [pinDiscount, setPinDiscount] = useState(DEFAULT_POS_COMANDA_SETTINGS.require_pin_for_discount);
  const [pinRefund, setPinRefund] = useState(DEFAULT_POS_COMANDA_SETTINGS.require_pin_for_refund);
  const [pinVoid, setPinVoid] = useState(DEFAULT_POS_COMANDA_SETTINGS.require_pin_for_void);
  const [requireOpenCash, setRequireOpenCash] = useState(DEFAULT_POS_COMANDA_SETTINGS.require_open_cash_register);
  const [allowWalkin, setAllowWalkin] = useState(DEFAULT_POS_COMANDA_SETTINGS.allow_manual_walkin_comanda);

  const [numberingEnabled, setNumberingEnabled] = useState(DEFAULT_POS_COMANDA_SETTINGS.comanda_numbering_enabled);
  const [numberingMode, setNumberingMode] = useState<ComandaNumberingMode>(DEFAULT_POS_COMANDA_SETTINGS.comanda_numbering_mode);
  const [numberMin, setNumberMin] = useState(DEFAULT_POS_COMANDA_SETTINGS.comanda_number_min);
  const [numberMax, setNumberMax] = useState(DEFAULT_POS_COMANDA_SETTINGS.comanda_number_max);
  const [numberPrefix, setNumberPrefix] = useState(DEFAULT_POS_COMANDA_SETTINGS.comanda_number_prefix);
  const [numberPadding, setNumberPadding] = useState(DEFAULT_POS_COMANDA_SETTINGS.comanda_number_padding);
  const [autoOpenCheckin, setAutoOpenCheckin] = useState(DEFAULT_POS_COMANDA_SETTINGS.auto_open_comanda_on_checkin);

  const [fiscalMode, setFiscalMode] = useState<FiscalEmissionMode>(DEFAULT_POS_COMANDA_SETTINGS.fiscal_emission_mode);
  const [fiscalDefaultDoc, setFiscalDefaultDoc] = useState<FiscalDefaultDocType>(DEFAULT_POS_COMANDA_SETTINGS.fiscal_default_doc_type);
  const [autoNfse, setAutoNfse] = useState(DEFAULT_POS_COMANDA_SETTINGS.fiscal_auto_emit_services_nfse);
  const [autoNfce, setAutoNfce] = useState(DEFAULT_POS_COMANDA_SETTINGS.fiscal_auto_emit_products_nfce);
  const [lc116Default, setLc116Default] = useState(DEFAULT_POS_COMANDA_SETTINGS.fiscal_lc116_default);
  const [cnaeDefault, setCnaeDefault] = useState(DEFAULT_POS_COMANDA_SETTINGS.fiscal_cnae_default);
  const [promptCpf, setPromptCpf] = useState(DEFAULT_POS_COMANDA_SETTINGS.fiscal_prompt_cpf_on_checkout);

  const [paperWidth, setPaperWidth] = useState<PrintPaperWidth>(DEFAULT_POS_COMANDA_SETTINGS.print_paper_width);
  const [autoPrintCheckout, setAutoPrintCheckout] = useState(DEFAULT_POS_COMANDA_SETTINGS.print_auto_on_checkout);
  const [autoConferenceOpen, setAutoConferenceOpen] = useState(DEFAULT_POS_COMANDA_SETTINGS.print_auto_conference_on_open);
  const [printProCopy, setPrintProCopy] = useState(DEFAULT_POS_COMANDA_SETTINGS.print_professional_copy);
  const [printCopies, setPrintCopies] = useState(DEFAULT_POS_COMANDA_SETTINGS.print_default_copies);
  const [showCnpj, setShowCnpj] = useState(DEFAULT_POS_COMANDA_SETTINGS.print_show_store_cnpj);
  const [showReturn, setShowReturn] = useState(DEFAULT_POS_COMANDA_SETTINGS.print_show_return_reminder);
  const [footerMsg, setFooterMsg] = useState(DEFAULT_POS_COMANDA_SETTINGS.print_footer_message);

  const [saving, setSaving] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["pos-settings-governance"],
    queryFn: () => getPosSettings(),
    enabled: open,
  });

  useEffect(() => {
    if (!data) return;
    const d: any = data;
    setMaxDiscount(Number(d.max_discount_without_pin ?? 5));
    setPinDiscount(Boolean(d.require_pin_for_discount ?? true));
    setPinRefund(Boolean(d.require_pin_for_refund ?? true));
    setPinVoid(Boolean(d.require_pin_for_void ?? true));
    setRequireOpenCash(Boolean(d.require_open_cash_register ?? false));
    setAllowWalkin(Boolean(d.allow_manual_walkin_comanda ?? true));

    setNumberingEnabled(Boolean(d.comanda_numbering_enabled ?? true));
    setNumberingMode((d.comanda_numbering_mode as ComandaNumberingMode) || "sequential");
    setNumberMin(Number(d.comanda_number_min ?? 1));
    setNumberMax(Number(d.comanda_number_max ?? 999));
    setNumberPrefix(typeof d.comanda_number_prefix === "string" ? d.comanda_number_prefix : "#");
    setNumberPadding(Number(d.comanda_number_padding ?? 2));
    setAutoOpenCheckin(Boolean(d.auto_open_comanda_on_checkin ?? true));

    setFiscalMode((d.fiscal_emission_mode as FiscalEmissionMode) || "manual");
    setFiscalDefaultDoc((d.fiscal_default_doc_type as FiscalDefaultDocType) || "receipt_non_fiscal");
    setAutoNfse(Boolean(d.fiscal_auto_emit_services_nfse ?? false));
    setAutoNfce(Boolean(d.fiscal_auto_emit_products_nfce ?? false));
    setLc116Default(d.fiscal_lc116_default || "06.01");
    setCnaeDefault(d.fiscal_cnae_default || "9602-5/01");
    setPromptCpf(Boolean(d.fiscal_prompt_cpf_on_checkout ?? true));

    setPaperWidth((d.print_paper_width as PrintPaperWidth) || "80mm");
    setAutoPrintCheckout(Boolean(d.print_auto_on_checkout ?? false));
    setAutoConferenceOpen(Boolean(d.print_auto_conference_on_open ?? false));
    setPrintProCopy(Boolean(d.print_professional_copy ?? false));
    setPrintCopies(Number(d.print_default_copies ?? 1));
    setShowCnpj(Boolean(d.print_show_store_cnpj ?? true));
    setShowReturn(Boolean(d.print_show_return_reminder ?? true));
    setFooterMsg(d.print_footer_message || "");
  }, [data]);

  const previewNumber = formatComandaNumber(numberMin, {
    prefix: numberPrefix,
    padding: numberPadding,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await savePosSettings({
        data: {
          maxDiscountWithoutPin: Math.min(100, Math.max(0, maxDiscount)),
          requirePinForDiscount: pinDiscount,
          requirePinForRefund: pinRefund,
          requirePinForVoid: pinVoid,
          requireOpenCashRegister: requireOpenCash,
          allowManualWalkinComanda: allowWalkin,
          comandaNumberingEnabled: numberingEnabled,
          comandaNumberingMode: numberingMode,
          comandaNumberMin: Math.max(1, numberMin),
          comandaNumberMax: Math.max(numberMin, numberMax),
          comandaNumberPrefix: numberPrefix,
          comandaNumberPadding: Math.min(5, Math.max(1, numberPadding)),
          autoOpenComandaOnCheckin: autoOpenCheckin,
          fiscalEmissionMode: fiscalMode,
          fiscalDefaultDocType: fiscalDefaultDoc,
          fiscalAutoEmitServicesNfse: autoNfse,
          fiscalAutoEmitProductsNfce: autoNfce,
          fiscalLc116Default: lc116Default.trim() || "06.01",
          fiscalCnaeDefault: cnaeDefault.trim() || "9602-5/01",
          fiscalPromptCpfOnCheckout: promptCpf,
          printPaperWidth: paperWidth,
          printAutoOnCheckout: autoPrintCheckout,
          printAutoConferenceOnOpen: autoConferenceOpen,
          printProfessionalCopy: printProCopy,
          printDefaultCopies: Math.min(3, Math.max(1, printCopies)),
          printShowStoreCnpj: showCnpj,
          printShowReturnReminder: showReturn,
          printFooterMessage: footerMsg.trim(),
        },
      });
      toast.success("Configurações de PDV, comandas, fiscal e impressão salvas.");
      await refetch();
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar regras do PDV.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <Settings className="size-4 text-primary" />
            <span>Configurações de PDV e Comandas</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Governança, numeração automática/aleatória/manual, emissão fiscal e impressão.
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-6">Carregando regras...</p>
        ) : isError ? (
          <ErrorState title="Erro ao carregar regras" description="Tente novamente." onRetry={() => void refetch()} />
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <Tabs defaultValue="governance" className="space-y-4">
              <TabsList className="w-full grid grid-cols-2 sm:grid-cols-4 h-auto sm:h-11 gap-1">
                <TabsTrigger value="governance" className="text-xs font-semibold">Regras</TabsTrigger>
                <TabsTrigger value="numbering" className="text-xs font-semibold">Numeração</TabsTrigger>
                <TabsTrigger value="fiscal" className="text-xs font-semibold">Fiscal</TabsTrigger>
                <TabsTrigger value="print" className="text-xs font-semibold">Impressão</TabsTrigger>
              </TabsList>

              <TabsContent value="governance" className="space-y-4">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Desconto máximo sem PIN (%)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={maxDiscount}
                    onChange={(e) => setMaxDiscount(Number(e.target.value) || 0)}
                    className="h-11 text-xs font-mono rounded-lg"
                  />
                </div>

                <div className="divide-y divide-border/60 border-t border-b border-border/60">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Exigir PIN para desconto acima do limite</span>
                    <Switch checked={pinDiscount} onCheckedChange={setPinDiscount} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Exigir PIN para estorno / devolução</span>
                    <Switch checked={pinRefund} onCheckedChange={setPinRefund} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Exigir PIN para cancelamento de item</span>
                    <Switch checked={pinVoid} onCheckedChange={setPinVoid} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Exigir caixa aberto para fechar comanda</span>
                    <Switch checked={requireOpenCash} onCheckedChange={setRequireOpenCash} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Permitir abertura manual avulsa (walk-in)</span>
                    <Switch checked={allowWalkin} onCheckedChange={setAllowWalkin} />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="numbering" className="space-y-4">
                <div className="divide-y divide-border/60 border-b border-border/60">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Abrir comanda automaticamente no check-in</span>
                    <Switch checked={autoOpenCheckin} onCheckedChange={setAutoOpenCheckin} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Habilitar numeração de comanda</span>
                    <Switch checked={numberingEnabled} onCheckedChange={setNumberingEnabled} />
                  </div>
                </div>

                {numberingEnabled && (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Modo de numeração</Label>
                      <Select value={numberingMode} onValueChange={(v) => setNumberingMode(v as ComandaNumberingMode)}>
                        <SelectTrigger className="h-11 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sequential">Sequencial (#01, #02, #03...)</SelectItem>
                          <SelectItem value="random">Aleatória sem colisão na faixa</SelectItem>
                          <SelectItem value="manual">Manual (operador digita)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Número inicial</Label>
                        <Input
                          type="number"
                          min={1}
                          value={numberMin}
                          onChange={(e) => setNumberMin(Number(e.target.value) || 1)}
                          className="h-11 text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Número máximo</Label>
                        <Input
                          type="number"
                          min={numberMin}
                          value={numberMax}
                          onChange={(e) => setNumberMax(Number(e.target.value) || 999)}
                          className="h-11 text-xs font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Prefixo</Label>
                        <Input
                          type="text"
                          maxLength={6}
                          value={numberPrefix}
                          onChange={(e) => setNumberPrefix(e.target.value)}
                          placeholder="#"
                          className="h-11 text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Dígitos (zeros à esq.)</Label>
                        <Input
                          type="number"
                          min={1}
                          max={5}
                          value={numberPadding}
                          onChange={(e) => setNumberPadding(Number(e.target.value) || 2)}
                          className="h-11 text-xs font-mono"
                        />
                      </div>
                    </div>

                    <div className="rounded-lg bg-muted/40 p-3 flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Prévia do identificador</span>
                      <Badge variant="outline" className="font-mono font-bold">{previewNumber}</Badge>
                    </div>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="fiscal" className="space-y-4">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Modo de emissão fiscal / cupom</Label>
                  <Select value={fiscalMode} onValueChange={(v) => setFiscalMode(v as FiscalEmissionMode)}>
                    <SelectTrigger className="h-11 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="disabled">Desativado (somente recibo não fiscal)</SelectItem>
                      <SelectItem value="manual">Manual sob demanda na comanda</SelectItem>
                      <SelectItem value="auto_on_checkout">Automático ao fechar comanda (fila fiscal)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Documento padrão</Label>
                  <Select value={fiscalDefaultDoc} onValueChange={(v) => setFiscalDefaultDoc(v as FiscalDefaultDocType)}>
                    <SelectTrigger className="h-11 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="receipt_non_fiscal">Recibo não fiscal</SelectItem>
                      <SelectItem value="nfse">NFS-e (Serviços)</SelectItem>
                      <SelectItem value="nfce">NFC-e (Cupom Fiscal Produtos)</SelectItem>
                      <SelectItem value="nfe">NF-e (Nota Fiscal)</SelectItem>
                      <SelectItem value="none">Nenhum</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="divide-y divide-border/60 border-t border-b border-border/60">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Enfileirar NFS-e para serviços</span>
                    <Switch checked={autoNfse} onCheckedChange={setAutoNfse} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Enfileirar NFC-e para produtos</span>
                    <Switch checked={autoNfce} onCheckedChange={setAutoNfce} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Solicitar CPF/CNPJ no fechamento</span>
                    <Switch checked={promptCpf} onCheckedChange={setPromptCpf} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Código LC 116 padrão</Label>
                    <Input
                      type="text"
                      value={lc116Default}
                      onChange={(e) => setLc116Default(e.target.value)}
                      placeholder="06.01"
                      className="h-11 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">CNAE padrão</Label>
                    <Input
                      type="text"
                      value={cnaeDefault}
                      onChange={(e) => setCnaeDefault(e.target.value)}
                      placeholder="9602-5/01"
                      className="h-11 text-xs font-mono"
                    />
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="print" className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Formato de bobina</Label>
                    <Select value={paperWidth} onValueChange={(v) => setPaperWidth(v as PrintPaperWidth)}>
                      <SelectTrigger className="h-11 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="80mm">Térmica 80mm</SelectItem>
                        <SelectItem value="58mm">Térmica 58mm</SelectItem>
                        <SelectItem value="a4">Folha A4</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Vias padrão</Label>
                    <Input
                      type="number"
                      min={1}
                      max={3}
                      value={printCopies}
                      onChange={(e) => setPrintCopies(Number(e.target.value) || 1)}
                      className="h-11 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="divide-y divide-border/60 border-t border-b border-border/60">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Imprimir automaticamente ao fechar</span>
                    <Switch checked={autoPrintCheckout} onCheckedChange={setAutoPrintCheckout} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Conferência automática ao abrir</span>
                    <Switch checked={autoConferenceOpen} onCheckedChange={setAutoConferenceOpen} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Emitir via do profissional</span>
                    <Switch checked={printProCopy} onCheckedChange={setPrintProCopy} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Exibir CNPJ da loja no recibo</span>
                    <Switch checked={showCnpj} onCheckedChange={setShowCnpj} />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-foreground">Exibir data de retorno sugerido</span>
                    <Switch checked={showReturn} onCheckedChange={setShowReturn} />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Mensagem de rodapé</Label>
                  <Input
                    type="text"
                    maxLength={240}
                    value={footerMsg}
                    onChange={(e) => setFooterMsg(e.target.value)}
                    placeholder="Ex: Obrigado pela preferência! Volte sempre."
                    className="h-11 text-xs"
                  />
                </div>
              </TabsContent>
            </Tabs>

            <Button
              type="submit"
              disabled={saving}
              className="w-full h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
              Salvar Configurações
            </Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function RestaurantTablesManagerSheet({
  open,
  onOpenChange,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
}) {
  const [tableNumber, setTableNumber] = useState(1);
  const [tableName, setTableName] = useState("");
  const [zone, setZone] = useState("salao");
  const [capacity, setCapacity] = useState(4);
  const [saving, setSaving] = useState(false);

  const { data: tables = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["pdv-restaurant-tables-crud"],
    queryFn: () => listRestaurantTables(),
    enabled: open,
  });

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveRestaurantTable({
        data: {
          tableNumber: Math.max(1, tableNumber),
          tableName: tableName.trim() || null,
          zone,
          capacity: Math.max(1, capacity),
          shape: "square",
          posX: 0,
          posY: 0,
        },
      });
      setTableName("");
      toast.success(`Mesa #${tableNumber} salva.`);
      await refetch();
      onChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar mesa.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (tableId: string, status: "available" | "occupied" | "reserved" | "cleaning") => {
    try {
      await updateRestaurantTableStatus({ data: { tableId, status } });
      toast.success("Status da mesa atualizado.");
      await refetch();
      onChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar mesa.");
    }
  };

  const handleDelete = async (tableId: string) => {
    try {
      await deleteRestaurantTable({ data: { tableId } });
      toast.success("Mesa excluída.");
      await refetch();
      onChanged?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir mesa.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <UtensilsCrossed className="size-4 text-primary" />
            <span>Cadastro de Mesas do Salão</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Adicione, altere status ou remova mesas livres vinculadas ao salão.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSaveTable} className="space-y-3 pb-4 border-b border-border/60">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <NumericField min={1} fallbackValue={1} value={tableNumber} onChange={setTableNumber} placeholder="Nº Mesa" className="h-11 text-xs font-mono rounded-lg" />
            <Input value={tableName} onChange={(e) => setTableName(e.target.value)} placeholder="Apelido (ex: Varanda)" className="h-11 text-xs rounded-lg" />
            <NumericField min={1} max={60} fallbackValue={4} value={capacity} onChange={setCapacity} placeholder="Lugares" className="h-11 text-xs font-mono rounded-lg" />
          </div>
          <div className="flex gap-2">
            <Select value={zone} onValueChange={setZone}>
              <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="salao">Salão Principal</SelectItem>
                <SelectItem value="varanda">Varanda / Externo</SelectItem>
                <SelectItem value="vip">Área VIP</SelectItem>
                <SelectItem value="balcao">Balcão</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" variant="secondary" disabled={saving} className="h-11 min-h-11 px-4 text-xs font-semibold gap-1 rounded-lg cursor-pointer">
              {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
              <span>Salvar Mesa</span>
            </Button>
          </div>
        </form>

        {isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-6">Carregando mesas...</p>
        ) : isError ? (
          <ErrorState title="Erro ao listar mesas" description="Tente novamente." onRetry={() => void refetch()} />
        ) : tables.length === 0 ? (
          <EmptyState title="Nenhuma mesa cadastrada" description="Crie a primeira mesa do salão acima." />
        ) : (
          <div className="divide-y divide-border/60 border-t border-b border-border/60">
            {tables.map((t: any) => (
              <div key={t.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-foreground">
                    Mesa #{t.table_number} {t.table_name ? `· ${t.table_name}` : ""}
                  </p>
                  <p className="text-muted-foreground">
                    Zona: {t.zone} · {t.capacity} lugares · Status: {t.status}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleStatusChange(t.id, t.status === "available" ? "reserved" : "available")}
                    className="h-11 min-h-11 px-2 text-xs rounded-lg cursor-pointer"
                  >
                    {t.status === "available" ? "Reservar" : "Liberar"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Excluir mesa ${t.table_number}`}
                    onClick={() => void handleDelete(t.id)}
                    className="size-11 min-h-11 min-w-11 p-0 text-destructive rounded-lg cursor-pointer"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function KdsDedicatedQueueSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: kdsOrders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["pdv-kds-active-orders-dedicated"],
    queryFn: () => listKdsActiveOrders({ data: {} }),
    enabled: open,
    refetchInterval: open ? 8000 : false,
  });

  const handleStart = async (kdsOrderId: string) => {
    try {
      await updateKdsOrderStatus({ data: { kdsOrderId, status: "in_preparation" } });
      toast.success("Preparo iniciado na praça KDS.");
      await refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao iniciar preparo.");
    }
  };

  const handleComplete = async (kdsOrderId: string) => {
    try {
      await updateKdsOrderStatus({ data: { kdsOrderId, status: "ready" } });
      toast.success("Pedido marcado como pronto no KDS.");
      await refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao concluir pedido KDS.");
    }
  };

  const handleToggleItem = async (_orderId: string, itemId: string, currentlyCompleted: boolean) => {
    try {
      await updateKdsItemStatus({ data: { itemId, status: currentlyCompleted ? "preparing" : "ready" } });
      await refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar item KDS.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <ChefHat className="size-4 text-primary" />
            <span>Fila KDS por Item (Praças)</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Controle granular por item e transição de preparo na fila nativa `kds_orders`.
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <p className="text-xs text-muted-foreground text-center py-6">Carregando fila KDS...</p>
        ) : isError ? (
          <ErrorState title="Erro ao consultar fila KDS" description="Tente novamente." onRetry={() => void refetch()} />
        ) : kdsOrders.length === 0 ? (
          <EmptyState title="Fila KDS vazia" description="Novos tickets de cozinha enviados às praças aparecerão aqui." />
        ) : (
          <div className="space-y-4">
            {kdsOrders.map((raw: any) => {
              const items = (raw.items || []).map((it: any) => ({
                id: it.id,
                name: it.product_title || it.item_name || "Item",
                quantity: Number(it.quantity || 1),
                notes: it.notes || undefined,
                isCompleted: it.status === "ready" || it.status === "delivered",
              }));
              const mapped: KDSOrder = {
                id: raw.id,
                orderNumber: String(raw.ticket_number || raw.id?.slice(0, 6) || "KDS"),
                customerName: raw.customer_name || undefined,
                tableNumber: raw.table?.table_number ? String(raw.table.table_number) : undefined,
                source: raw.table ? "table" : raw.source === "delivery" ? "delivery" : "pdv",
                priority: raw.priority === "urgent" ? "urgent" : raw.priority === "vip" ? "vip" : "normal",
                status: raw.status === "ready" ? "ready" : raw.status === "in_preparation" ? "in_preparation" : "queued",
                createdAt: raw.created_at || new Date().toISOString(),
                items,
              };
              return (
                <div key={raw.id} className="space-y-1">
                  <Badge variant="outline" className="text-xs font-mono">
                    Status KDS: {raw.status}
                  </Badge>
                  <KDSOrderCard
                    order={mapped}
                    onStartPreparation={(id) => void handleStart(id)}
                    onCompleteOrder={(id) => void handleComplete(id)}
                    onToggleItem={(oid, iid) => {
                      const found = items.find((i: any) => i.id === iid);
                      void handleToggleItem(oid, iid, Boolean(found?.isCompleted));
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
