import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { Plus, Wallet, ArrowLeft, Download, Search, ArrowDownLeft, ArrowUpRight, History, TrendingUp, AlertTriangle, FileSpreadsheet, CheckCircle2 } from "lucide-react";
import { Link } from "@tanstack/react-router";

import { PageHeader } from "@/components/commerce/page-header";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/design-system/components";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/ui/currency-field";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import { getActiveRegister, addRegisterEntry } from "@/services/cash.functions";
import { listStoreFinancialAccountsFn, type StoreFinancialAccountDTO } from "@/services/financial-accounts.functions";
import { formatDateTime } from "@/lib/datetime";
import { formatMoney } from "@/lib/money";
import { playCashRegisterSound, playWarningAlert } from "@/lib/audio-chimes";

export const Route = createFileRoute("/workspace/financeiro/caixa/lancamentos")({
  head: () => ({ meta: [{ title: "Lançamentos de Caixa | Workspace Waesy" }] }),
  loader: async () => {
    try {
      const [register, accounts] = await Promise.all([
        getActiveRegister().catch(() => null),
        listStoreFinancialAccountsFn().catch(() => []),
      ]);
      return { register: register || null, accounts: Array.isArray(accounts) ? accounts : [] };
    } catch (err) {
      console.error("[loader:workspace.financeiro.caixa.lancamentos] Unhandled loader error:", err);
      return { register: null, accounts: [] };
    }
  },
  component: CaixaLancamentosPage,
});

function translateMethod(method: string) {
  const map: Record<string, string> = {
    cash: "Dinheiro",
    pix: "Pix",
    credit: "Crédito",
    debit: "Débito",
    other: "Outro",
  };
  return map[method] || method;
}

function renderChannelBadge(source?: string) {
  switch (source) {
    case "mercadolivre":
      return <Badge variant="outline" className="bg-warning/10 text-warning-strong border-warning/30 text-xs font-medium">Mercado Livre</Badge>;
    case "ifood":
      return <Badge variant="outline" className="bg-red-500/10 text-red-600 border-red-500/30 text-xs font-medium">iFood</Badge>;
    case "shopee":
      return <Badge variant="outline" className="bg-orange-500/10 text-orange-600 border-orange-500/30 text-xs font-medium">Shopee</Badge>;
    case "amazon":
      return <Badge variant="outline" className="bg-neutral-500/10 text-neutral-700 dark:text-neutral-300 border-neutral-500/30 text-xs font-medium">Amazon</Badge>;
    case "classifieds":
      return <Badge variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-500/30 text-xs font-medium">Classificados</Badge>;
    default:
      return <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-xs font-medium">Loja Física / PDV</Badge>;
  }
}

const COMMON_PRESETS = [
  { label: "Sangria de Segurança", type: "out", desc: "Sangria de segurança para cofre", method: "cash" },
  { label: "Pagamento Motoboy", type: "out", desc: "Diária de entrega / motoboy", method: "cash" },
  { label: "Suprimento de Troco", type: "in", desc: "Suprimento para troco em notas/moedas", method: "cash" },
  { label: "Despesa Café/Limpeza", type: "out", desc: "Compra rápida de suprimentos da loja", method: "cash" },
];

function mapAccountChannelToCashMethod(channel?: string): "cash" | "credit" | "debit" | "pix" | "other" {
  switch (channel) {
    case "dinheiro":
      return "cash";
    case "pix":
      return "pix";
    case "cartao_credito":
      return "credit";
    case "cartao_debito":
      return "debit";
    default:
      return "other";
  }
}

function CaixaLancamentosPage() {
  const { isCompact: isMobile } = useWindowSizeClass();
  const { register, accounts = [] } = (Route.useLoaderData() as { register: any; accounts: StoreFinancialAccountDTO[] }) || {};
  const manualAccounts = useMemo(
    () => accounts.filter((a) => a.is_active && a.custody_holder === "agency" && a.allow_manual_entry),
    [accounts],
  );
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "in" | "out">("all");

  const [form, setForm] = useState({
    amountCents: undefined as number | undefined,
    financialAccountId: manualAccounts[0]?.id || "",
    method: mapAccountChannelToCashMethod(manualAccounts[0]?.settlement_channel) as "cash" | "credit" | "debit" | "pix" | "other",
    description: "",
    type: "in" as "in" | "out",
  });

  // ── KPIS DO TURNO ATUAL ──────────────────────────────────────────────────
  const kpis = useMemo(() => {
    if (!register) return { initialCents: 0, inCents: 0, outCents: 0, currentCents: 0, count: 0 };

    let inCents = 0;
    let outCents = 0;

    (register.recentEntries || []).forEach((e: any) => {
      if (e.amount_cents >= 0) {
        inCents += e.amount_cents;
      } else {
        outCents += Math.abs(e.amount_cents);
      }
    });

    const initialCents = register.initial_balance_cents || 0;
    const currentCents = register.currentBalanceCents !== undefined
      ? register.currentBalanceCents
      : initialCents + inCents - outCents;

    return {
      initialCents,
      inCents,
      outCents,
      currentCents,
      count: register.recentEntries?.length || 0,
    };
  }, [register]);

  // ── FILTROS E BUSCA ──────────────────────────────────────────────────────
  const filteredEntries = useMemo(() => {
    if (!register?.recentEntries) return [];

    return register.recentEntries.filter((e: any) => {
      if (typeFilter === "in" && e.amount_cents < 0) return false;
      if (typeFilter === "out" && e.amount_cents >= 0) return false;

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const desc = (e.description || e.notes || "").toLowerCase();
        const method = translateMethod(e.method).toLowerCase();
        return desc.includes(term) || method.includes(term);
      }

      return true;
    });
  }, [register, typeFilter, searchTerm]);

  if (!register) {
    return (
      <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
        <div>
          <NativeBackButton fallbackHref="/workspace/financeiro/caixa" />
        </div>
        <PageHeader title="Lançamentos" />
        <EmptyState
          title="Nenhum caixa aberto"
          description="Abra um turno no PDV ou no Painel do Caixa para começar a registrar sangrias e suprimentos."
        />
      </div>
    );
  }

  // ── EXPORTAR CSV ─────────────────────────────────────────────────────────
  const handleExportCsv = () => {
    try {
      const headers = ["Data e Hora", "Tipo", "Descricao", "Canal", "Metodo", "Valor (BRL)", "Taxa Canal (BRL)", "Liquido (BRL)"];
      const rows = filteredEntries.map((entry: any) => {
        const isOut = entry.amount_cents < 0;
        const tipo = isOut ? "Saida" : "Entrada";
        const desc = `"${(entry.description || entry.notes || "").replace(/"/g, '""')}"`;
        const canal = entry.channel_source || "PDV";
        const metodo = translateMethod(entry.method);
        const valor = (entry.amount_cents / 100).toFixed(2);
        const taxa = ((entry.marketplace_fee_cents || 0) / 100).toFixed(2);
        const liquido = ((entry.net_payout_cents || (entry.amount_cents - (entry.marketplace_fee_cents || 0))) / 100).toFixed(2);

        return [formatDateTime(entry.created_at), tipo, desc, canal, metodo, valor, taxa, liquido].join(";");
      });

      const csvContent = "\uFEFF" + [headers.join(";"), ...rows].join("\r\n");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `extrato_caixa_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Extrato exportado em CSV com sucesso!");
    } catch {
      toast.error("Erro ao gerar arquivo CSV.");
    }
  };

  // ── SUBMIT LANÇAMENTO MANUAL ─────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = form.amountCents || 0;
    if (cents <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }
    if (manualAccounts.length > 0 && !form.financialAccountId) {
      toast.error("Selecione uma conta ou caixa pré-configurado.");
      return;
    }
    setIsSaving(true);
    try {
      const finalCents = form.type === "out" ? -Math.abs(cents) : Math.abs(cents);
      await addRegisterEntry({
        data: {
          registerId: register.id,
          amountCents: finalCents,
          method: form.method,
          financialAccountId: form.financialAccountId || undefined,
          description: form.description || (form.type === "out" ? "Sangria de caixa" : "Suprimento de caixa"),
        },
      });

      if (form.type === "in") {
        playCashRegisterSound();
        toast.success("Suprimento de caixa registrado!");
      } else {
        playWarningAlert();
        toast.info("Sangria de caixa registrada!");
      }

      setOpen(false);
      setForm({
        amountCents: undefined,
        financialAccountId: manualAccounts[0]?.id || "",
        method: mapAccountChannelToCashMethod(manualAccounts[0]?.settlement_channel),
        description: "",
        type: "in",
      });
      router.invalidate();
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar lançamento");
    } finally {
      setIsSaving(false);
    }
  };

  const applyPreset = (preset: typeof COMMON_PRESETS[0]) => {
    setForm((f) => ({
      ...f,
      type: preset.type as "in" | "out",
      description: preset.desc,
      method: preset.method as any,
    }));
  };

  return (
    <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      <div>
        <NativeBackButton fallbackHref="/workspace/financeiro/caixa" />
      </div>

      <PageHeader
        eyebrow="Financeiro"
        title="Lançamentos"
        description="Extrato analítico de vendas, retiradas (sangrias) e aportes de troco (suprimentos) no turno atual."
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="rounded-lg text-xs font-bold h-11 min-h-11 sm:h-9 gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="size-3.5 text-emerald-600" />
              <span>Exportar CSV</span>
            </Button>

            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button size="sm" className="rounded-lg text-xs font-bold h-11 min-h-11 sm:h-9 gap-2 cursor-pointer bg-primary text-primary-foreground">
                  <Plus className="size-4" />
                  <span>Novo Lançamento</span>
                </Button>
              </SheetTrigger>
              <SheetContent className="rounded-l-lg">
                <SheetHeader>
                  <SheetTitle className="text-base font-bold">Registrar Movimentação Manual</SheetTitle>
                </SheetHeader>

                {/* Presets Rápidos */}
                <div className="space-y-2 mt-4">
                  <span className="text-xs uppercase font-bold text-muted-foreground tracking-wider">
                    Atalhos Rápidos de Operação
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {COMMON_PRESETS.map((p) => (
                      <Button
                        key={p.label}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => applyPreset(p)}
                        className="justify-start text-left h-11 min-h-11 sm:h-9 px-3 rounded-lg bg-muted/30 hover:bg-muted/60 text-xs font-medium"
                      >
                        <span className={p.type === "in" ? "text-emerald-600 font-bold" : "text-rose-600 font-bold"}>
                          {p.type === "in" ? "(+) " : "(-) "}
                        </span>
                        {p.label}
                      </Button>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4 mt-6">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="entry-type" className="text-xs font-bold">Tipo</Label>
                      <Select
                        value={form.type}
                        onValueChange={(v) => setForm((f) => ({ ...f, type: v as "in" | "out" }))}
                      >
                        <SelectTrigger id="entry-type" className="rounded-lg text-xs h-10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-lg">
                          <SelectItem value="in">Entrada / Suprimento (+)</SelectItem>
                          <SelectItem value="out">Saída / Sangria (-)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="entry-account" className="text-xs font-bold">Conta / Caixa Pré-Configurado</Label>
                      <Select
                        value={form.financialAccountId}
                        onValueChange={(v) => {
                          const selected = manualAccounts.find((a) => a.id === v);
                          setForm((f) => ({
                            ...f,
                            financialAccountId: v,
                            method: mapAccountChannelToCashMethod(selected?.settlement_channel),
                          }));
                        }}
                      >
                        <SelectTrigger id="entry-account" className="rounded-lg text-xs h-11">
                          <SelectValue placeholder="Selecione a conta" />
                        </SelectTrigger>
                        <SelectContent className="rounded-lg">
                          {manualAccounts.map((acc) => (
                            <SelectItem key={acc.id} value={acc.id}>
                              {acc.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="entry-amount" className="text-xs font-bold">Valor (R$)</Label>
                    <CurrencyField
                      id="entry-amount"
                      placeholder="0,00"
                      value={form.amountCents}
                      onChange={(val) => setForm((f) => ({ ...f, amountCents: val }))}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="entry-desc" className="text-xs font-bold">Descrição / Motivo</Label>
                    <Input
                      id="entry-desc"
                      placeholder="Ex: Retirada para motoboy, troco..."
                      value={form.description}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      className="rounded-lg text-xs h-10"
                      required
                      minLength={3}
                    />
                  </div>

                  <SheetFooter className="mt-8">
                    <Button
                      type="submit"
                      disabled={isSaving}
                      className={`w-full rounded-lg text-xs font-bold h-11 min-h-11 ${
                        form.type === "in" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
                      }`}
                    >
                      {isSaving ? "Salvando..." : form.type === "in" ? "Confirmar Suprimento (+)" : "Confirmar Sangria (-)"}
                    </Button>
                  </SheetFooter>
                </form>
              </SheetContent>
            </Sheet>
          </div>
        }
      />

      {/* ── KPIS DO TURNO ATUAL ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <Wallet className="size-3.5 text-foreground" />
            Fundo de Abertura
          </span>
          <div className="text-2xl font-mono font-bold text-foreground">
            {formatMoney(kpis.initialCents)}
          </div>
          <p className="text-xs text-muted-foreground font-mono">
            Troco inicial da gaveta
          </p>
        </div>

        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <ArrowDownLeft className="size-3.5 text-emerald-600" />
            Entradas no Turno (+)
          </span>
          <div className="text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-400">
            +{formatMoney(kpis.inCents)}
          </div>
          <p className="text-xs text-muted-foreground font-mono">
            Vendas e suprimentos
          </p>
        </div>

        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <ArrowUpRight className="size-3.5 text-rose-600" />
            Saídas no Turno (-)
          </span>
          <div className="text-2xl font-mono font-bold text-rose-600 dark:text-rose-400">
            -{formatMoney(kpis.outCents)}
          </div>
          <p className="text-xs text-muted-foreground font-mono">
            Sangrias e despesas operacionais
          </p>
        </div>

        <div className="p-4 rounded-lg bg-card border border-border/70 space-y-1 shadow-2xs">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <TrendingUp className="size-3.5 text-primary" />
            Saldo Atual Estimado
          </span>
          <div className="text-2xl font-mono font-bold text-primary">
            {formatMoney(kpis.currentCents)}
          </div>
          <p className="text-xs text-muted-foreground font-mono">
            Disponível em caixa agora
          </p>
        </div>
      </div>

      {/* ── BARRA DE CONTROLE & FILTROS ── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border/70">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por descrição ou método..."
            className="pl-10 h-10 rounded-lg text-xs bg-background"
          />
        </div>

        <SegmentedControl
          size="sm"
          value={typeFilter}
          onChange={(val) => setTypeFilter(val as "all" | "in" | "out")}
          className="self-start sm:self-auto"
          options={[
            { id: "all", label: `Todos (${register.recentEntries?.length || 0})` },
            { id: "in", label: "Entradas (+)" },
            { id: "out", label: "Saídas (-)" },
          ]}
        />
      </div>

      {/* ── LISTAGEM DE LANÇAMENTOS DO TURNO: DUAL-VIEW MOBILE / DESKTOP ── */}
      {filteredEntries.length === 0 ? (
        <EmptyState
          title="Nenhum lançamento no filtro"
          description="Nenhuma movimentação corresponde aos critérios de pesquisa selecionados."
        />
      ) : (
        <>
          {isMobile ? (
            /* ── VISUALIZAÇÃO MOBILE: CARDS VERTICAIS ── */
            <div className="space-y-3">
            {filteredEntries.map((entry: any) => {
              const isPositive = entry.amount_cents >= 0;

              return (
                <div
                  key={entry.id}
                  className="rounded-lg border border-border/70 bg-card p-4 space-y-3 shadow-2xs"
                >
                  {/* Topo do Card: Data/Hora, Canal e Forma */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatDateTime(entry.created_at)}
                    </span>

                    <div className="flex items-center gap-2">
                      {renderChannelBadge(entry.channel_source || entry.channel)}
                      <Badge variant="outline" className="capitalize text-xs font-medium">
                        {translateMethod(entry.method)}
                      </Badge>
                    </div>
                  </div>

                  {/* Descrição da Movimentação */}
                  <div>
                    <h3 className="text-sm font-bold text-foreground leading-snug">
                      {entry.description || entry.notes || "Movimentação de caixa"}
                    </h3>

                    {entry.marketplace_fee_cents > 0 && (
                      <p className="text-xs text-muted-foreground font-mono mt-1">
                        Taxa canal: -{formatMoney(entry.marketplace_fee_cents)} • Líquido: {formatMoney(entry.net_payout_cents || (entry.amount_cents - entry.marketplace_fee_cents))}
                      </p>
                    )}
                  </div>

                  {/* Valor da Operação */}
                  <div className="flex items-baseline justify-between pt-2 border-t border-border/30">
                    <span className="text-xs font-medium text-muted-foreground">
                      {isPositive ? "Entrada (+)" : "Saída (-)"}
                    </span>
                    <span
                      className={`text-lg font-mono font-black ${
                        isPositive ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {isPositive ? "+" : "-"}
                      {formatMoney(Math.abs(entry.amount_cents))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          ) : (
            /* ── VISUALIZAÇÃO DESKTOP: TABELA ── */
            <div className="bg-card rounded-lg border border-border/70 overflow-hidden shadow-2xs">
            <Table>
              <TableHeader>
                <TableRow className="border-border/60 hover:bg-transparent">
                  <TableHead className="text-xs font-bold">Data/Hora</TableHead>
                  <TableHead className="text-xs font-bold">Descrição</TableHead>
                  <TableHead className="text-xs font-bold">Canal</TableHead>
                  <TableHead className="text-xs font-bold">Forma</TableHead>
                  <TableHead className="text-right text-xs font-bold font-mono">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEntries.map((entry: any) => (
                  <TableRow key={entry.id} className="border-border/40 hover:bg-muted/30 transition-colors">
                    <TableCell className="text-xs font-mono text-muted-foreground">
                      {formatDateTime(entry.created_at)}
                    </TableCell>
                    <TableCell className="text-xs font-medium text-foreground">
                      <div>{entry.description || entry.notes}</div>
                      {entry.marketplace_fee_cents > 0 && (
                        <div className="text-xs text-muted-foreground font-mono">
                          Taxa canal: -{formatMoney(entry.marketplace_fee_cents)} • Líquido: {formatMoney(entry.net_payout_cents || (entry.amount_cents - entry.marketplace_fee_cents))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      {renderChannelBadge(entry.channel_source || entry.channel)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize text-xs font-medium">
                        {translateMethod(entry.method)}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono text-xs font-bold ${
                        entry.amount_cents >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {entry.amount_cents >= 0 ? "+" : "-"}
                      {formatMoney(Math.abs(entry.amount_cents))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
