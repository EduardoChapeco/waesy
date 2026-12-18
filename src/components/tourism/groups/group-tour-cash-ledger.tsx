import React, { useState, useEffect } from "react";
import { Wallet, ArrowDownLeft, ArrowUpRight, Plus, Trash2, Receipt, DollarSign, Fuel, Utensils, CreditCard, Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { listTourCashEntries, createTourCashEntry, deleteTourCashEntry, getTourCashSummary, type TourCashEntryItem } from "@/services/group-tour-cash.functions";

interface GroupTourCashLedgerProps {
 tourId: string;
 storeId: string;
}

const CATEGORY_MAP: Record<string, { label: string; icon: any }> = {
 advance: { label: "Adiantamento de Caixa", icon: Wallet },
 toll: { label: "Pedágio", icon: Receipt },
 fuel: { label: "Combustível", icon: Fuel },
 meal: { label: "Alimentação Motorista/Guia", icon: Utensils },
 parking: { label: "Estacionamento", icon: Receipt },
 tips: { label: "Gorjetas", icon: Coins },
 passenger_payment: { label: "Recebimento Local de PAX", icon: ArrowDownLeft },
 pharmacy: { label: "Farmácia / Emergência", icon: Receipt },
 other: { label: "Outros Gastos", icon: DollarSign },
};

const PAYMENT_METHODS: Record<string, string> = {
 cash: "Dinheiro em Espécie",
 pix: "PIX",
 corporate_card: "Cartão Corporativo",
 other: "Outro",
};

export function GroupTourCashLedger({ tourId, storeId }: GroupTourCashLedgerProps) {
 const [entries, setEntries] = useState<TourCashEntryItem[]>([]);
 const [summary, setSummary] = useState<any>(null);
 const [loading, setLoading] = useState(true);

 // Modal
 const [modalOpen, setModalOpen] = useState(false);
 const [entryType, setEntryType] = useState<"inflow" | "outflow">("outflow");
 const [category, setCategory] = useState("toll");
 const [description, setDescription] = useState("");
 const [amountStr, setAmountStr] = useState("");
 const [paymentMethod, setPaymentMethod] = useState<any>("cash");
 const [submitting, setSubmitting] = useState(false);

 const loadData = async () => {
 try {
 setLoading(true);
 const [items, sum] = await Promise.all([
 listTourCashEntries({ data: { store_id: storeId, tour_id: tourId } }),
 getTourCashSummary({ data: { store_id: storeId, tour_id: tourId } }),
 ]);
 setEntries(items);
 setSummary(sum);
 } catch (err: any) {
 toast.error(err?.message || "Erro ao carregar caixa da viagem");
 } finally {
 setLoading(false);
 }
 };

 useEffect(() => {
 if (storeId && tourId) {
 loadData();
 }
 }, [storeId, tourId]);

 const handleCreateEntry = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!description.trim()) return toast.error("Informe a descrição do lançamento");

  const amountCents = parseReaisToCents(amountStr, false);
  if (!amountCents || amountCents <= 0) {
    return toast.error("Informe um valor válido maior que zero");
  }

 try {
 setSubmitting(true);
 await createTourCashEntry({
 data: {
 store_id: storeId,
 tour_id: tourId,
 entry_type: entryType,
 category,
 description: description.trim(),
 amount_cents: amountCents,
 payment_method: paymentMethod,
       idempotency_key: globalThis.crypto.randomUUID(),
 },
 });

 toast.success("Lançamento adicionado ao caixa!");
 setModalOpen(false);
 setDescription("");
 setAmountStr("");
 loadData();
 } catch (err: any) {
 toast.error(err?.message || "Erro ao lançar no caixa");
 } finally {
 setSubmitting(false);
 }
 };

 const handleDeleteEntry = async (id: string) => {
 try {
 await deleteTourCashEntry({
   data: {
     store_id: storeId,
     entry_id: id,
     idempotency_key: globalThis.crypto.randomUUID(),
     reason: "Estorno solicitado pelo operador",
   },
 });
 toast.success("Lançamento estornado");
 loadData();
 } catch (err: any) {
 toast.error(err?.message || "Erro ao remover lançamento");
 }
 };

 const openNewEntry = (type: "inflow" | "outflow") => {
 setEntryType(type);
 setCategory(type === "inflow" ? "advance" : "toll");
 setModalOpen(true);
 };

 const balance = summary?.currentBalanceCents ?? 0;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-card border border-border/70 overflow-hidden">
        {/* Cabeçalho do Caixa */}
        <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Wallet className="size-4 text-primary shrink-0" />
              <h2 className="text-sm font-semibold text-foreground">
                Livro Caixa da Excursão
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Entradas e saídas em trânsito para prestação de contas do guia e motorista.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => openNewEntry("inflow")}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowDownLeft className="size-4 text-success" />
              <span>Adicionar Suprimento</span>
            </Button>

            <Button
              type="button"
              onClick={() => openNewEntry("outflow")}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" />
              <span>Lançar Despesa</span>
            </Button>
          </div>
        </div>

        {/* Faixa Plana de 3 KPIs do Caixa (Zero Containeritis) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border/60 border-t border-b border-border/60 bg-muted/20">
          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs text-muted-foreground flex items-center gap-2">
              <Wallet className="size-3.5 text-primary" /> Saldo Atual em Viagem
            </span>
            <p
              className={`text-lg font-semibold font-mono tabular-nums ${
                balance >= 0 ? "text-success" : "text-destructive"
              }`}
            >
              {formatMoney(balance)}
            </p>
            <p className="text-xs text-muted-foreground">Disponível com guia/motorista</p>
          </div>

          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs text-muted-foreground flex items-center gap-2">
              <ArrowDownLeft className="size-3.5 text-success" /> Suprimentos e Entradas
            </span>
            <p className="text-lg font-semibold text-foreground font-mono tabular-nums">
              {formatMoney(summary?.totalInflowsCents ?? 0)}
            </p>
            <p className="text-xs text-muted-foreground">Adiantamentos e recebimentos</p>
          </div>

          <div className="px-4 sm:px-6 py-4 space-y-1">
            <span className="text-xs text-muted-foreground flex items-center gap-2">
              <ArrowUpRight className="size-3.5 text-destructive" /> Despesas Pagas
            </span>
            <p className="text-lg font-semibold text-foreground font-mono tabular-nums">
              {formatMoney(summary?.totalOutflowsCents ?? 0)}
            </p>
            <p className="text-xs text-muted-foreground">Pedágios, alimentação e locais</p>
          </div>
        </div>

        {/* Lista de Lançamentos */}
        {loading ? (
          <div className="p-5 space-y-3" aria-label="Carregando lançamentos do caixa">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ) : entries.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-muted-foreground space-y-1">
            <p className="text-sm font-semibold text-foreground">Nenhum lançamento no caixa</p>
            <p>Registre adiantamentos ou despesas em trânsito para prestação de contas.</p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {entries.map((item) => {
              const cat = CATEGORY_MAP[item.category] || CATEGORY_MAP.other;
              const isInflow = item.entry_type === "inflow";

              return (
                <div
                  key={item.id}
                  className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-muted/20 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isInflow
                          ? "bg-success/15 text-success"
                          : "bg-destructive/10 text-destructive"
                      }`}
                    >
                      {isInflow ? (
                        <ArrowDownLeft className="size-4" />
                      ) : (
                        <ArrowUpRight className="size-4" />
                      )}
                    </div>

                    <div className="space-y-1 min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground break-words">
                        {item.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{cat.label}</span>
                        <span aria-hidden="true">·</span>
                        <span>{PAYMENT_METHODS[item.payment_method] || item.payment_method}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(item.occurred_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`font-mono font-semibold text-sm tabular-nums ${
                        isInflow ? "text-success" : "text-destructive"
                      }`}
                    >
                      {isInflow ? "+" : "-"} {formatMoney(item.amount_cents)}
                    </span>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteEntry(item.id)}
                      disabled={Boolean(item.reversal_of_id || item.reversed_at)}
                      aria-label={
                        item.reversal_of_id || item.reversed_at
                          ? "Lançamento já estornado"
                          : "Estornar lançamento"
                      }
                      title={
                        item.reversal_of_id || item.reversed_at
                          ? "Lançamento já estornado"
                          : "Estornar lançamento"
                      }
                      className="size-11 min-h-11 min-w-11 rounded-xl text-muted-foreground hover:text-destructive cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

 {/* ── 3. Modal de Lançamento ── */}
 <Dialog open={modalOpen} onOpenChange={setModalOpen}>
 <DialogContent className="sm:max-w-md rounded-lg border-border/70 bg-card p-5 space-y-4">
 <DialogHeader>
 <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
 <Wallet className="size-4 text-primary" />
 {entryType === "inflow" ? "Novo Suprimento / Entrada" : "Lançamento de Despesa"}
 </DialogTitle>
 </DialogHeader>

 <form onSubmit={handleCreateEntry} className="space-y-4">
 <div className="space-y-1">
 <label className="text-xs font-semibold text-foreground">Categoria *</label>
 <select
 value={category}
 onChange={(e) => setCategory(e.target.value)}
 className="w-full h-10 px-3 rounded-lg border border-input bg-background text-xs font-semibold text-foreground focus:outline-none"
 >
 {entryType === "inflow" ? (
 <>
 <option value="advance">Adiantamento da Agência</option>
 <option value="passenger_payment">Recebimento de Passageiro</option>
 <option value="other">Outra Entrada</option>
 </>
 ) : (
 <>
 <option value="toll">Pedágio Rodoviário</option>
 <option value="fuel">Abastecimento / Diesel</option>
 <option value="meal">Alimentação Motorista / Guia</option>
 <option value="parking">Estacionamento</option>
 <option value="tips">Gorjetas / Guias Locais</option>
 <option value="pharmacy">Farmácia / Emergência Médica</option>
 <option value="other">Outros Gastos Operacionais</option>
 </>
 )}
 </select>
 </div>

 <div className="space-y-1">
 <label className="text-xs font-semibold text-foreground">Descrição do Gasto *</label>
 <Input
 value={description}
 onChange={(e) => setDescription(e.target.value)}
 placeholder="Ex: Pedágio praça Palhoça km 220"
 className="h-10 text-xs rounded-lg"
 autoFocus
 />
 </div>

 <div className="grid grid-cols-2 gap-3">
 <div className="space-y-1">
 <label className="text-xs font-semibold text-foreground">Valor (R$) *</label>
 <Input
 value={amountStr}
 onChange={(e) => setAmountStr(e.target.value)}
 placeholder="Ex: 58,50"
 className="h-10 text-xs rounded-lg font-mono"
 />
 </div>

 <div className="space-y-1">
 <label className="text-xs font-semibold text-foreground">Forma de Pagamento</label>
 <select
 value={paymentMethod}
 onChange={(e) => setPaymentMethod(e.target.value)}
 className="w-full h-10 px-2 rounded-lg border border-input bg-background text-xs text-foreground focus:outline-none"
 >
 <option value="cash">Dinheiro em Espécie</option>
 <option value="pix">PIX</option>
 <option value="corporate_card">Cartão Corporativo</option>
 <option value="other">Outro</option>
 </select>
 </div>
 </div>

 <DialogFooter className="pt-2">
 <Button
 type="submit"
 disabled={submitting || !description.trim() || !amountStr.trim()}
 className="w-full h-10 rounded-lg text-xs font-bold cursor-pointer min-h-11 sm:min-h-0"
 >
 {submitting ? "Registrando..." : "Confirmar Lançamento"}
 </Button>
 </DialogFooter>
 </form>
 </DialogContent>
 </Dialog>
 </div>
 );
}
