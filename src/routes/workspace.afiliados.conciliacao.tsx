import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  FileText,
  DollarSign,
  TrendingDown,
  Calendar,
  AlertCircle,
  Clock,
  ArrowRight,
  BarChart3,
  RefreshCw,
  CheckCircle2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { AffiliateModuleNav } from "@/components/workspace/affiliates/AffiliateModuleNav";
import { EmptyState, ErrorState } from "@/components/state/states";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/datetime";
import {
  listMerchantAffiliateInvoices,
  markMerchantAffiliateInvoicePaid,
  recomputeMerchantAffiliateInvoice,
} from "@/services/affiliate-ledger.functions";

export const Route = createFileRoute("/workspace/afiliados/conciliacao")({
  head: () => ({
    meta: [
      {
        title: "Conciliação e Faturas de Afiliados | Waesy Workspace",
      },
    ],
  }),
  component: MerchantAffiliateReconciliationPage,
});

function MerchantAffiliateReconciliationPage() {
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [activeView, setActiveView] = useState<"operacao" | "dashboard">("operacao");
  const [search, setSearch] = useState("");
  const queryClient = useQueryClient();

  const recomputeMutation = useMutation({
    mutationFn: (invoiceId: string) => recomputeMerchantAffiliateInvoice({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success("Fatura recomputada a partir do livro-razão.");
      queryClient.invalidateQueries({ queryKey: ["merchant-affiliate-invoices"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao recomputar fatura."),
  });

  const markPaidMutation = useMutation({
    mutationFn: (invoiceId: string) => markMerchantAffiliateInvoicePaid({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success("Fatura marcada como conciliada/paga.");
      queryClient.invalidateQueries({ queryKey: ["merchant-affiliate-invoices"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao liquidar fatura."),
  });

  const { data: invoices = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["merchant-affiliate-invoices"],
    queryFn: () => listMerchantAffiliateInvoices(),
    staleTime: 15_000,
  });

  const filteredInvoices = invoices.filter((inv: any) => {
    const matchesStatus = filterStatus === "all" || inv.status === filterStatus;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      String(inv.reference_month || "").toLowerCase().includes(q) ||
      String(inv.status || "").toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const totalOwedCents = invoices
    .filter((inv: any) => ["open_accumulating", "closed_pending_payment"].includes(inv.status))
    .reduce((acc: number, inv: any) => acc + Number(inv.total_valid_commission_cents || 0), 0);

  const totalCancelledCents = invoices.reduce(
    (acc: number, inv: any) => acc + Number(inv.total_cancelled_commission_cents || 0),
    0
  );

  return (
    <div className="space-y-6 w-full px-0 sm:px-4 pb-24">
      <AffiliateModuleNav />

      <WorkspaceCanonicalToolbar
        title="Conciliação de Afiliados"
        tabs={[
          { id: "all", label: "Todas as Faturas", count: invoices.length },
          {
            id: "open_accumulating",
            label: "Em Aberto",
            count: invoices.filter((inv: any) => inv.status === "open_accumulating").length,
          },
          {
            id: "closed_pending_payment",
            label: "Aguardando Liquidação",
            count: invoices.filter((inv: any) => inv.status === "closed_pending_payment").length,
          },
          {
            id: "reconciled_paid",
            label: "Conciliadas",
            count: invoices.filter((inv: any) => inv.status === "reconciled_paid").length,
          },
          { id: "dashboard", label: "Visão Geral", icon: BarChart3 },
        ]}
        activeTab={activeView === "dashboard" ? "dashboard" : filterStatus}
        onTabChange={(tabId) => {
          if (tabId === "dashboard") {
            setActiveView("dashboard");
          } else {
            setActiveView("operacao");
            setFilterStatus(tabId);
          }
        }}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por competência (ex: 2026-04)..."
        primaryAction={
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Link to="/workspace/financeiro/afiliados" search={{ tab: "painel" } as any}>
              <ArrowRight className="size-4" />
              <span>Ver Parceiros</span>
            </Link>
          </Button>
        }
      />

      {activeView === "dashboard" ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-lg bg-card border border-border/60 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Comissões Acumuladas no Mês</span>
              <DollarSign className="size-4 text-primary" />
            </div>
            <p className="text-2xl font-bold text-foreground">
              {formatMoney(totalOwedCents)}
            </p>
            <p className="text-xs text-muted-foreground">Faturas abertas ou a liquidar</p>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border/60 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Estornos e Cancelamentos (Méliuz)</span>
              <TrendingDown className="size-4 text-destructive" />
            </div>
            <p className="text-2xl font-bold text-destructive">
              {formatMoney(totalCancelledCents)}
            </p>
            <p className="text-xs text-muted-foreground">Abatidos das faturas</p>
          </div>

          <div className="p-4 rounded-lg bg-card border border-border/60 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Política de Maturação</span>
              <Clock className="size-4 text-muted-foreground" />
            </div>
            <p className="text-sm font-bold text-foreground mt-1">7 a 15 Dias</p>
            <p className="text-xs text-muted-foreground">Após entrega do pedido</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {isError ? (
            <ErrorState
              title="Falha ao carregar faturas"
              description="Não foi possível carregar as faturas mensais de afiliados no momento."
              onRetry={() => refetch()}
            />
          ) : isLoading ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              Carregando faturas mensais de afiliados...
            </div>
          ) : filteredInvoices.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="Nenhuma fatura encontrada"
              description="As faturas mensais são geradas conforme as vendas originadas por links de afiliados ocorrem no checkout."
            />
          ) : (
            <div className="space-y-3">
            {filteredInvoices.map((inv: any) => (
              <div
                key={inv.id}
                className="p-4 rounded-lg bg-card border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-foreground font-mono">
                      Competência: {inv.reference_month}
                    </span>
                    <Badge
                      variant="secondary"
                      className="text-xs"
                    >
                      {inv.status === "open_accumulating" && "Em Aberto"}
                      {inv.status === "closed_pending_payment" && "Aguardando Pagamento"}
                      {inv.status === "reconciled_paid" && "Liquidada"}
                      {inv.status === "overdue" && "Vencida"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                    <span>
                      Vendas Rastradas:{" "}
                      <strong className="text-foreground">
                        {formatMoney(Number(inv.total_tracked_sales_cents) || 0)}
                      </strong>
                    </span>
                    {Number(inv.total_cancelled_commission_cents) > 0 && (
                      <span className="text-destructive">
                        Estornos:{" "}
                        <strong>
                          -{formatMoney(Number(inv.total_cancelled_commission_cents) || 0)}
                        </strong>
                      </span>
                    )}
                    {inv.due_date && (
                      <span className="flex items-center gap-1">
                        <Calendar className="size-3" />
                        Vencimento: {formatDate(inv.due_date)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:items-end gap-2 shrink-0">
                  <div className="text-right">
                    <span className="text-xs text-muted-foreground block">
                      Comissão Líquida Devida
                    </span>
                    <span className="text-lg font-bold text-foreground">
                      {formatMoney(Number(inv.total_valid_commission_cents) || 0)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={recomputeMutation.isPending}
                      onClick={() => recomputeMutation.mutate(inv.id)}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold gap-1 focus-visible:ring-2"
                    >
                      <RefreshCw className="size-3.5" />
                      Recomputar
                    </Button>
                    {inv.status !== "reconciled_paid" && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={markPaidMutation.isPending}
                        onClick={() => markPaidMutation.mutate(inv.id)}
                        className="h-11 min-h-11 sm:h-9 sm:min-h-0 text-xs font-semibold gap-1 focus-visible:ring-2"
                      >
                        <CheckCircle2 className="size-3.5" />
                        Liquidar
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            </div>
          )}
        </div>
      )}

      {/* ── 4. Nota de Governança Méliuz ── */}
      <div className="p-4 rounded-lg bg-muted/30 border border-border/40 text-xs text-muted-foreground space-y-1 flex items-start gap-3">
        <AlertCircle className="size-4 text-primary shrink-0 mt-1" />
        <div>
          <strong className="text-foreground font-semibold block">
            Proteção Contra Vendas Canceladas (Clawback Méliuz)
          </strong>
          Se um pedido de afiliado for cancelado, estornado ou devolvido pelo cliente durante o período de garantia (7 a 15 dias), o valor da comissão é imediatamente cancelado e abatido da fatura da sua loja com registro auditável.
        </div>
      </div>
    </div>
  );
}
