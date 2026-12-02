import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Coins, Copy, Loader2, TrendingDown, Sliders, CreditCard, CheckCircle2, Shield, Layers, ArrowDownLeft, ArrowUpRight, Star } from 'lucide-react';
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorState } from "@/components/state/states";
import { getUserSession } from "@/services/auth.functions";
import {
  checkSessionVerticalAccess,
  type VerticalAccessCheckResult,
} from "@/lib/architecture/vertical-entitlement";
import { getStoreTokenWallet, getStoreGrowthAndBounties, purchaseTokenPackage, getStoreEconomyComparison, updateStoreTokenBillingConfig, type TokenPackage } from "@/services/tokens.functions";

export const Route = createFileRoute("/workspace/tokens")({
 head: () => ({ meta: [{ title: "Tokens | Workspace Waesy" }] }),
 loader: async () => {
 try {
 const session = await getUserSession().catch(() => null);
 const effectiveUserId = session?.id || session?.user?.id || null;
 const activeStoreId = session?.store_id || session?.memberships?.[0]?.store_id || null;
 const verticalAccess = checkSessionVerticalAccess(session, {
   pathname: "/workspace/tokens",
 });
 if (effectiveUserId && activeStoreId && !verticalAccess.allowed) {
   return { wallet: null, growth: null, economy: null, loadError: null, verticalAccessDenied: verticalAccess };
 }
 const [wallet, growth, economy] = await Promise.all([
 getStoreTokenWallet(),
 getStoreGrowthAndBounties().catch(() => null),
 getStoreEconomyComparison({ data: { monthly_sales_brl: 10000 } }).catch(() => null),
 ]);
 return { wallet, growth, economy, loadError: null, verticalAccessDenied: null };
 } catch (e) {
 console.error("[workspace.tokens] loader error:", e);
 return {
 wallet: null,
 growth: null,
 economy: null,
 loadError: e instanceof Error ? e.message : "Não foi possível carregar a carteira de créditos IA.",
 verticalAccessDenied: null,
 };
 }
 },
 component: WorkspaceTokensPage,
});

const ACTION_LABELS: Record<string, string> = {
  welcome_bonus: "Bônus de Boas-Vindas",
  package_purchase: "Recarga de Tokens",
  admin_grant: "Bônus Concedido pela Administração",
  curation_reward: "Recompensa de Indicação",
  burn_ai_curate: "Curadoria de Artigo com IA",
  burn_ai_rewrite: "Reescrita Editorial OpenSquad",
  burn_ai_summarize: "Resumo Executivo com IA",
  burn_scrape_url: "Extração Avançada de Conteúdo",
  burn_tender_unlock: "Desbloqueio de Licitação Pública",
  burn_magic_onboarding: "Onboarding Assistido por IA",
  burn_lead_unlock: "Desbloqueio de Lead Qualificado",
  burn_feed_view: "Visualização no Radar",
  system_burn_service: "Serviço de Aceleração",
};

export default function WorkspaceTokensPage() {
 const loaderData = Route.useLoaderData() as {
   wallet: any;
   growth: any;
   economy: any;
   loadError?: string | null;
   verticalAccessDenied?: VerticalAccessCheckResult | null;
 };
 const router = useRouter();

 if (loaderData.verticalAccessDenied) {
   return (
     <div className="min-h-96 flex items-center justify-center p-6">
       <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 sm:p-8 text-center space-y-4">
         <h2 className="text-lg font-bold text-foreground">
           Plano não ativo em {loaderData.verticalAccessDenied.targetLabel}
         </h2>
         <p className="text-xs text-muted-foreground leading-relaxed">
           {loaderData.verticalAccessDenied.reason}
         </p>
         <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
           <Button asChild className="w-full sm:w-auto h-11 min-h-11 px-5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
             <Link to="/workspace/configuracoes/planos">Ativar Waesy Pro</Link>
           </Button>
           <Button asChild variant="outline" className="w-full sm:w-auto h-11 min-h-11 px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
             <Link to="/workspace">Ir para meu Painel</Link>
           </Button>
         </div>
       </div>
     </div>
   );
 }

 if (!loaderData.wallet || loaderData.loadError) {
   return (
     <div className="mx-auto max-w-2xl py-16 px-4">
       <ErrorState
         title="Créditos IA indisponíveis"
         description={loaderData.loadError || "Não foi possível carregar o saldo real de créditos IA desta empresa."}
         onRetry={() => router.invalidate()}
       />
     </div>
   );
 }

 return <WorkspaceTokensAuthorizedView loaderData={loaderData} />;
}

function WorkspaceTokensAuthorizedView({
  loaderData,
}: {
  loaderData: { wallet: any; growth: any; economy: any };
}) {
 const [wallet, setWallet] = useState(loaderData.wallet);
 const [growth, setGrowth] = useState(loaderData.growth);
 const [activeTab, setActiveTab] = useState("visao_geral");

 // Estado da Calculadora de Economia
 const [simulatedSales, setSimulatedSales] = useState(10000);
 const [economyData, setEconomyData] = useState(loaderData.economy);

 // Estado de Faturamento Inteligente (Meta Ads Style)
 const [billingMode, setBillingMode] = useState<"prepaid" | "auto_threshold" | "monthly_invoice">(
 (wallet as any).billing_mode || "prepaid"
 );
 const [autoRechargeEnabled, setAutoRechargeEnabled] = useState(
 Boolean((wallet as any).auto_recharge_enabled)
 );
 const [thresholdTokens, setThresholdTokens] = useState(
 Number((wallet as any).auto_recharge_threshold_tokens) || 0
 );
 const [monthlyLimitBrl, setMonthlyLimitBrl] = useState(
 Number((wallet as any).spending_limit_monthly_brl) || 0
 );
 const [isSavingBilling, setIsSavingBilling] = useState(false);

 // Modal de Compra
 const [selectedPackage, setSelectedPackage] = useState<TokenPackage | null>(null);
 const [rechargeModalOpen, setRechargeModalOpen] = useState(false);
 const [paymentMethod, setPaymentMethod] = useState<"pix" | "credit_card">("pix");
 const [isProcessing, setIsProcessing] = useState(false);

 const handleOpenRecharge = (pkg: TokenPackage) => {
 setSelectedPackage(pkg);
 setRechargeModalOpen(true);
 };

 const handleCopyReferral = () => {
 const url = growth?.referral_url || `https://usewaesy.pages.dev/@${wallet.store_name?.toLowerCase().replace(/\s+/g, "")}`;
 navigator.clipboard.writeText(url);
 toast.success("Link copiado.");
 };

 const handleRecalculateEconomy = async (value: number) => {
 setSimulatedSales(value);
 try {
 const updated = await getStoreEconomyComparison({ data: { monthly_sales_brl: value } });
 setEconomyData(updated);
 } catch {}
 };

 const handleSaveBilling = async (e: React.FormEvent) => {
 e.preventDefault();
 try {
 setIsSavingBilling(true);
 const res = await updateStoreTokenBillingConfig({
 data: {
 billing_mode: billingMode,
 auto_recharge_enabled: autoRechargeEnabled,
 auto_recharge_threshold_tokens: thresholdTokens,
 auto_recharge_package_id: "pkg_growth",
 spending_limit_monthly_brl: monthlyLimitBrl,
 },
 });
 toast.success(res.message);
 } catch (err: any) {
 toast.error(err.message || "Erro ao salvar preferências de faturamento.");
 } finally {
 setIsSavingBilling(false);
 }
 };

 const handleConfirmPurchase = async () => {
 if (!selectedPackage) return;

 try {
 setIsProcessing(true);
 const res = await purchaseTokenPackage({
 data: {
 package_id: selectedPackage.id,
 payment_method: paymentMethod,
 },
 });

 toast.success(res.message);
 setRechargeModalOpen(false);

 const updated = await getStoreTokenWallet();
 setWallet(updated);
 } catch (err: any) {
 toast.error(err.message || "Erro ao processar recarga.");
 } finally {
 setIsProcessing(false);
 }
 };

 // Cálculos do Dual-Pocket
 const promoTokens = (growth as any)?.total_tokens_earned || (growth as any)?.total_tokens_awarded || 0;
 const purchasedTokens = Math.max(0, (wallet.balance || 0) - promoTokens);

 return (
 <div className="flex-1 overflow-y-auto no-scrollbar p-6 md:p-8 space-y-6 bg-background">
 {/* Header Silencioso */}
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/40 pb-5">
 <div>
 <h1 className="text-xl font-bold tracking-tight">Tokens</h1>
 <p className="text-xs text-muted-foreground mt-1">
 0% de comissões sobre vendas. Pague apenas por utilidade e impulsos em micro-tokens.
 </p>
 </div>

 <Button
 onClick={() => handleOpenRecharge(wallet.packages[1] || wallet.packages[0])}
 className="gap-2 text-xs font-semibold h-9 min-h-11 sm:min-h-0"
 >
 <Coins className="size-3.5" />
 Recarregar Tokens
 </Button>
 </div>

 {/* Grid de Métricas Dual-Pocket */}
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
 <div className="p-4 rounded-lg border border-border/60 bg-card">
 <span className="text-xs text-muted-foreground font-medium block">Saldo Total</span>
 <div className="text-2xl font-bold tracking-tight text-foreground mt-1">
 {(wallet.balance || 0).toLocaleString()}
 </div>
 <span className="text-xs text-muted-foreground">micro-tokens disponíveis</span>
 </div>

 <div className="p-4 rounded-lg border border-border/60 bg-card">
 <span className="text-xs text-muted-foreground font-medium block">Tokens de Mídia e Radar</span>
 <div className="text-2xl font-bold tracking-tight text-primary mt-1">
 {promoTokens.toLocaleString()}
 </div>
 <span className="text-xs text-muted-foreground">bounties e crescimento orgânico</span>
 </div>

 <div className="p-4 rounded-lg border border-border/60 bg-card">
 <span className="text-xs text-muted-foreground font-medium block">Tokens de Infra e APIs</span>
 <div className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 mt-1">
 {purchasedTokens.toLocaleString()}
 </div>
 <span className="text-xs text-muted-foreground">lastreados para IA, NF-e e WhatsApp</span>
 </div>

 <div className="p-4 rounded-lg border border-border/60 bg-card">
 <span className="text-xs text-muted-foreground font-medium block">Clientes Trazidos</span>
 <div className="text-2xl font-bold tracking-tight text-foreground mt-1">
 {growth?.total_clients_brought || 0}
 </div>
 <span className="text-xs text-muted-foreground">+100k tokens por novo cliente</span>
 </div>
 </div>

 {/* Tabs de Governança de Tokens */}
 <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
 <TabsList className="waesy-tab-strip items-center justify-start gap-2 w-full sm:w-auto max-w-full min-w-0 p-1 rounded-lg h-11 min-h-11 sm:h-10 sm:min-h-10">
 <TabsTrigger value="visao_geral" className="text-xs shrink-0 whitespace-nowrap">Visão Geral e Pacotes</TabsTrigger>
 <TabsTrigger value="calculadora" className="text-xs shrink-0 whitespace-nowrap">Comparativo de Economia</TabsTrigger>
 <TabsTrigger value="faturamento" className="text-xs shrink-0 whitespace-nowrap">Faturamento e Limites</TabsTrigger>
 </TabsList>

 {/* Tab 1: Visão Geral */}
 <TabsContent value="visao_geral" className="space-y-6">
 {/* Barra de Crescimento & Link Próprio (Tráfego Próprio Gratuito) */}
 <div className="p-4 rounded-lg border border-border/60 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
 <div className="space-y-1">
 <div className="flex items-center gap-2">
 <span className="font-semibold text-foreground">Link Próprio da Loja</span>
 <Badge variant="outline" className="text-xs text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
 0 Tokens (Tráfego Gratuito)
 </Badge>
 </div>
 <p className="text-muted-foreground font-mono text-xs truncate max-w-md">
 {growth?.referral_url || `https://usewaesy.pages.dev/@${wallet.store_name?.toLowerCase().replace(/\s+/g, "")}`}
 </p>
 </div>

 <Button
 size="sm"
 variant="outline"
 onClick={handleCopyReferral}
 className="gap-2 text-xs h-8 shrink-0 min-h-11 sm:min-h-0"
 >
 <Copy className="size-3" />
 Copiar Link
 </Button>
 </div>

 {/* Tabela de Consumo Atômico de Utilidade */}
 <div className="space-y-2">
 <h2 className="text-sm font-bold text-foreground">Tabela de Utilidade (Micro-Tokens)</h2>
 <div className="rounded-lg border border-border/60 overflow-hidden bg-card text-xs">
 <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y divide-border/40">
 <div className="p-3 space-y-1">
 <span className="text-muted-foreground block text-xs">Visualização no Feed</span>
 <strong className="text-foreground">10 Tokens</strong>
 <span className="text-xs text-muted-foreground block">~R$ 0,0005 (Mídia)</span>
 </div>
 <div className="p-3 space-y-1">
 <span className="text-muted-foreground block text-xs">Alerta Push / In-App</span>
 <strong className="text-foreground">25 Tokens</strong>
 <span className="text-xs text-muted-foreground block">~R$ 0,0012 (Mídia)</span>
 </div>
 <div className="p-3 space-y-1">
 <span className="text-muted-foreground block text-xs">Turno IA de Vendas</span>
 <strong className="text-foreground">100 Tokens</strong>
 <span className="text-xs text-muted-foreground block">~R$ 0,0049 (Infra)</span>
 </div>
 <div className="p-3 space-y-1">
 <span className="text-muted-foreground block text-xs">Disparo WhatsApp</span>
 <strong className="text-foreground">150 Tokens</strong>
 <span className="text-xs text-muted-foreground block">~R$ 0,0073 (Infra)</span>
 </div>
 <div className="p-3 space-y-1">
 <span className="text-muted-foreground block text-xs">Diária Loja Curada</span>
 <strong className="text-foreground">200 Tokens/dia</strong>
 <span className="text-xs text-muted-foreground block">~R$ 0,0098 (Mídia)</span>
 </div>
 <div className="p-3 space-y-1">
 <span className="text-muted-foreground block text-xs">Emissão NF-e / Fiscal</span>
 <strong className="text-foreground">1.500 Tokens</strong>
 <span className="text-xs text-muted-foreground block">~R$ 0,0735 (Infra API)</span>
 </div>
 <div className="p-3 space-y-1 col-span-2 bg-muted/20">
 <span className="text-rose-600 dark:text-rose-400 font-semibold block text-xs">Lead Quente Qualificado</span>
 <strong className="text-foreground">35.000 Tokens (~R$ 1,71)</strong>
 <span className="text-xs text-muted-foreground block">Cliente local com intenção de compra imediata</span>
 </div>
 </div>
 </div>
 </div>

 {/* Pacotes de Recarga */}
 <div className="space-y-3">
 <h2 className="text-sm font-bold text-foreground">Pacotes de Recarga</h2>
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
 {wallet.packages.map((pkg: TokenPackage) => (
 <div
 key={pkg.id}
 className={`p-4 rounded-lg border flex flex-col justify-between transition-colors duration-200 bg-card ${
 pkg.popular
 ? "border-primary/80 ring-1 ring-primary/30"
 : "border-border/60"
 }`}
 >
 <div className="space-y-2">
 <div className="flex items-center justify-between">
 <span className="font-bold text-sm text-foreground">{pkg.name}</span>
 {pkg.badge && (
 <Badge variant="secondary" className="text-xs font-bold">
 {pkg.badge}
 </Badge>
 )}
 </div>

 <div>
 <div className="text-2xl font-bold tracking-tight text-foreground">
 {pkg.tokens_formatted}
 </div>
 <span className="text-xs font-semibold text-muted-foreground">
 {pkg.price_formatted} ({pkg.cost_per_million_brl})
 </span>
 </div>
 </div>

 <Button
 size="sm"
 onClick={() => handleOpenRecharge(pkg)}
 className="w-full mt-4 text-xs h-8 font-medium min-h-11 sm:min-h-0"
 variant={pkg.popular ? "default" : "outline"}
 >
 Comprar
 </Button>
 </div>
 ))}
 </div>
 </div>

 {/* Extrato de Movimentações (WhatsApp / Apple HIG) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-tight text-foreground">Extrato de Movimentações</h2>
            <span className="text-xs text-muted-foreground">Atualizado em tempo real</span>
          </div>

          <div className="rounded-lg border border-border/50 bg-card divide-y divide-border/40 overflow-hidden shadow-xs">
            {wallet.transactions.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground text-xs">
                Nenhuma movimentação registrada até o momento.
              </div>
            ) : (
              wallet.transactions.map((tx: any) => {
                const isCredit = Number(tx.amount) > 0;
                const label = ACTION_LABELS[tx.action_type] || tx.description || tx.action || "Aceleração do Sistema";
                const dateStr = new Date(tx.created_at).toLocaleDateString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                });
                const timeStr = new Date(tx.created_at).toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                });

                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between p-4 sm:px-4 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          isCredit
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-medium text-foreground truncate">
                          {label}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {dateStr} às {timeStr}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 pl-3">
                      <span
                        className={`text-xs sm:text-sm font-semibold tabular-nums ${
                          isCredit
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-foreground"
                        }`}
                      >
                        {isCredit
                          ? `+${Number(tx.amount).toLocaleString("pt-BR")}`
                          : Number(tx.amount).toLocaleString("pt-BR")}
                      </span>
                      <span className="block text-xs text-muted-foreground uppercase font-mono tracking-wider">
                        tokens
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
 </TabsContent>

 {/* Tab 2: Calculadora de Economia Real */}
 <TabsContent value="calculadora" className="space-y-4">
 <div className="p-5 rounded-lg border border-border/60 bg-card space-y-4">
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <div>
 <h2 className="text-base font-bold text-foreground">Calculadora de Economia Real</h2>
 <p className="text-xs text-muted-foreground">
 Veja quanto sua empresa economiza vendendo na Waesy em comparação com taxas de marketplaces e e-commerces.
 </p>
 </div>

 <div className="flex items-center gap-2">
 <Label className="text-xs font-semibold shrink-0">Faturamento Mensal:</Label>
 <div className="flex items-center gap-1">
 <span className="text-xs text-muted-foreground font-mono">R$</span>
 <Input
 type="number"
 min="1000"
 step="1000"
 value={simulatedSales}
 onChange={(e) => handleRecalculateEconomy(Number(e.target.value || "0"))}
 className="w-28 text-xs font-mono font-bold h-8"
 />
 </div>
 </div>
 </div>

 {economyData && (
 <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
 {economyData.comparisons.map((c: any) => (
 <div key={c.platform} className="p-4 rounded-lg border border-border/60 bg-muted/10 space-y-3">
 <div className="space-y-1">
 <span className="font-bold text-sm text-foreground block">{c.platform}</span>
 <span className="text-xs text-muted-foreground block">{c.rate_desc}</span>
 </div>

 <div className="space-y-1">
 <span className="text-xs text-muted-foreground block">Custo nesta plataforma:</span>
 <strong className="text-rose-600 dark:text-rose-400 font-mono text-base block">
 {c.cost_brl.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
 </strong>
 </div>

 <div className="pt-2 border-t border-border/40 space-y-1">
 <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold block">
 Economia Líquida na Waesy:
 </span>
 <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono">
 +{c.savings_brl.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}{" "}
 <span className="text-xs font-normal">(-{c.savings_percent}%)</span>
 </div>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 </TabsContent>

 {/* Tab 3: Faturamento & Recarga Automática */}
 <TabsContent value="faturamento" className="space-y-4">
 <div className="p-5 rounded-lg border border-border/60 bg-card space-y-4">
 <div>
 <h2 className="text-base font-bold text-foreground">Faturamento Inteligente e Limite de Gastos</h2>
 <p className="text-xs text-muted-foreground">
 Configure recargas automáticas por limite para que suas ferramentas de IA e campanhas no Radar nunca parem.
 </p>
 </div>

 <form onSubmit={handleSaveBilling} className="space-y-4 pt-2 text-xs">
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
 <div className="space-y-2">
 <Label className="text-xs font-semibold">Modo de Cobrança</Label>
 <Select value={billingMode} onValueChange={(v: any) => setBillingMode(v)}>
 <SelectTrigger className="h-9">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="prepaid">Pré-Pago (Recarga manual sob demanda)</SelectItem>
 <SelectItem value="auto_threshold">Automático por Limite de Consumo</SelectItem>
 <SelectItem value="monthly_invoice">Fatura Mensal Consolidada</SelectItem>
 </SelectContent>
 </Select>
 </div>

 <div className="space-y-2">
 <Label className="text-xs font-semibold">Teto Máximo Mensal de Gastos (R$)</Label>
 <Input
 type="number"
 min="50"
 step="50"
 value={monthlyLimitBrl}
 onChange={(e) => setMonthlyLimitBrl(Number(e.target.value || "0"))}
 className="h-9 font-mono"
 />
 <span className="text-xs text-muted-foreground block">
 Trava de segurança: a plataforma nunca cobrará mais que este valor no mês.
 </span>
 </div>
 </div>

 <div className="flex items-center justify-between p-4 rounded-lg border border-border/60 bg-muted/20">
 <div className="space-y-1">
 <span className="font-semibold text-foreground block">Recarga Automática de Continuidade</span>
 <p className="text-xs text-muted-foreground">
 Quando seu saldo cair abaixo de {thresholdTokens.toLocaleString()} tokens, recarrega automaticamente o pacote padrão.
 </p>
 </div>
 <Switch
 checked={autoRechargeEnabled}
 onCheckedChange={setAutoRechargeEnabled}
 />
 </div>

 <div className="flex justify-end pt-2">
 <Button type="submit" disabled={isSavingBilling} className="text-xs h-9 font-semibold min-h-11 sm:min-h-0">
 {isSavingBilling && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none mr-2" />}
 Salvar Preferências de Faturamento
 </Button>
 </div>
 </form>
 </div>
 </TabsContent>
 </Tabs>

 {/* Modal Adaptativo de Compra */}
 <Dialog open={rechargeModalOpen} onOpenChange={setRechargeModalOpen}>
 <DialogContent className="sm:max-w-sm sm:w-full">
 <DialogHeader>
 <DialogTitle className="text-base font-bold">
 Recarregar {selectedPackage?.tokens_formatted} Tokens
 </DialogTitle>
 <DialogDescription className="text-xs">
 Valor: {selectedPackage?.price_formatted}
 </DialogDescription>
 </DialogHeader>

 <div className="space-y-3 py-2 text-xs">
 <span className="text-muted-foreground font-medium block">Forma de Pagamento</span>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
 <button
 type="button"
 onClick={() => setPaymentMethod("pix")}
 className={`p-3 rounded-lg border text-center font-medium transition-colors duration-200 ${
 paymentMethod === "pix"
 ? "border-primary bg-primary/5 text-foreground font-semibold"
 : "border-border/60 text-muted-foreground"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 Pix Imediato
 </button>
 <button
 type="button"
 onClick={() => setPaymentMethod("credit_card")}
 className={`p-3 rounded-lg border text-center font-medium transition-colors duration-200 ${
 paymentMethod === "credit_card"
 ? "border-primary bg-primary/5 text-foreground font-semibold"
 : "border-border/60 text-muted-foreground"
 } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
 >
 Cartão de Crédito
 </button>
 </div>
 </div>

 <DialogFooter className="pt-2 flex flex-col sm:flex-row gap-2">
 <Button type="button" variant="outline" onClick={() => setRechargeModalOpen(false)} className="w-full sm:w-auto text-xs h-9 min-h-11 sm:min-h-0">
 Cancelar
 </Button>
 <Button
 onClick={handleConfirmPurchase}
 disabled={isProcessing}
 className="w-full sm:w-auto text-xs h-9 font-semibold min-h-11 sm:min-h-0"
 >
 {isProcessing && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none mr-2" />}
 Confirmar Pagamento
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 </div>
 );
}
