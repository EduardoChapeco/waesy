import { createFileRoute, useRouter, Link } from "@tanstack/react-router";
import { getPlatformStoresList, toggleStoreStatus } from "@/services/master.functions";
import { setTenantContext } from "@/services/identity.functions";
import { setClientContextCookies } from "@/lib/context-auth";
import { Store, Search, Download, ExternalLink, Sliders, ShieldCheck, Check, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  STORE_PLANS,
  VERTICAL_PLAN_CATALOG,
  COMMERCIAL_MODULE_CATALOG,
  resolveStoreWorkspaceCapabilities,
  CommercialModuleId,
  StorePlanTier,
  VerticalPlanSkuId,
} from "@/lib/architecture/module-plan-governance";
import {
  updateStorePlanTier,
  updateStoreVerticalSubscription,
  toggleStoreModuleAddon,
} from "@/services/store-modules.functions";
import { adminManageStoreTrial } from "@/services/billing-lifecycle.functions";
import {
  evaluateStoreSubscriptionAccess,
  formatShortBrDate,
} from "@/lib/billing/subscription-lifecycle";
import { adminSetCompanyApprovalFn } from "@/services/vertical-subsystems.functions";
import { ErrorState } from "@/components/state/states";
import { MultiBrandEcosystemGovernanceCard } from "@/components/workspace/multi-brand-ecosystem-governance-card";
import { toast } from "sonner";
import { confirmActionToast } from "@/lib/ui/confirm-action";
import { useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale/pt-BR";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin-master/lojas")({
 head: () => ({ meta: [{ title: "Lojas e Empresas | Admin Master" }] }),
  loader: async () => {
    try {
      const stores = await getPlatformStoresList();
      return { stores: stores || [], loadError: null as string | null };
    } catch (err: unknown) {
      console.error("[loader:admin-master.lojas] Unhandled loader error:", err);
      return {
        stores: [],
        loadError: err instanceof Error ? err.message : "Falha ao carregar lojas da plataforma.",
      };
    }
  },
  component: MasterLojasPage,
});

function MasterLojasPage() {
  const loaderData = (Route.useLoaderData() as any) || {};
  const stores = loaderData.stores || [];
  const loadError = loaderData.loadError as string | null;
 const router = useRouter();
 const [loadingId, setLoadingId] = useState<string | null>(null);
 const [searchTerm, setSearchTerm] = useState("");
 const [selectedStoreForPlan, setSelectedStoreForPlan] = useState<any | null>(null);
 const [planDialogOpen, setPlanDialogOpen] = useState(false);
 const [selectedTier, setSelectedTier] = useState<StorePlanTier>("free");
 const [selectedVerticalSku, setSelectedVerticalSku] = useState<VerticalPlanSkuId>("waesy_retail_commerce");
 const [activeAddons, setActiveAddons] = useState<string[]>([]);
 const [isUpdatingPlan, setIsUpdatingPlan] = useState(false);

 if (loadError) {
   return (
     <div className="mx-auto max-w-xl px-4 py-16">
       <ErrorState
         title="Erro ao carregar Lojas"
         description={loadError}
         onRetry={() => router.invalidate()}
       />
     </div>
   );
 }

 const handleOpenPlanModal = (store: any) => {
   setSelectedStoreForPlan(store);
   const caps = resolveStoreWorkspaceCapabilities(store);
   const rawTier = String(
     store.plan_tier || store.subscription_tier || store.settings?.plan_tier || caps.tier || "free",
   ).toLowerCase();
   const normalizedTier = (rawTier === "pro" ? "professional" : rawTier) as StorePlanTier;
   setSelectedTier(STORE_PLANS[normalizedTier] ? normalizedTier : "free");
   setSelectedVerticalSku(caps.verticalSku);
   setActiveAddons(Array.isArray(store.settings?.active_modules) ? store.settings.active_modules : []);
   setPlanDialogOpen(true);
 };

 const handleSaveVerticalSku = async (verticalSku: VerticalPlanSkuId) => {
   if (!selectedStoreForPlan) return;
   setIsUpdatingPlan(true);
   try {
     await updateStoreVerticalSubscription({
       data: {
         storeId: selectedStoreForPlan.id,
         verticalSku,
       },
     });
     setSelectedVerticalSku(verticalSku);
     setSelectedTier(VERTICAL_PLAN_CATALOG[verticalSku].baseTier);
     setSelectedStoreForPlan((prev: any) =>
       prev ? { ...prev, vertical_sku: verticalSku, plan_tier: VERTICAL_PLAN_CATALOG[verticalSku].baseTier } : prev,
     );
     toast.success(`Sistema vertical atualizado para ${VERTICAL_PLAN_CATALOG[verticalSku].name}.`);
     router.invalidate();
   } catch (e: unknown) {
     toast.error(e instanceof Error ? e.message : "Erro ao atualizar sistema vertical.");
   } finally {
     setIsUpdatingPlan(false);
   }
 };

 const handleSaveTier = async (newTier: StorePlanTier) => {
   if (!selectedStoreForPlan) return;
   setIsUpdatingPlan(true);
   try {
     await updateStorePlanTier({
       data: {
         storeId: selectedStoreForPlan.id,
         planTier: newTier,
       },
     });
     setSelectedTier(newTier);
     setSelectedStoreForPlan((prev: any) =>
       prev
         ? {
             ...prev,
             plan_tier: newTier,
             subscription_tier: newTier === "professional" ? "pro" : newTier,
           }
         : prev,
     );
     toast.success(`Plano da loja alterado para ${STORE_PLANS[newTier].name}.`);
     router.invalidate();
   } catch (e: unknown) {
     toast.error(e instanceof Error ? e.message : "Erro ao alterar plano.");
   } finally {
     setIsUpdatingPlan(false);
   }
 };

 const handleManageTrialAction = async (
   action: "grant_trial" | "extend_trial" | "expire_now" | "activate_paid" | "set_exempt",
   days?: number,
 ) => {
   if (!selectedStoreForPlan) return;
   setIsUpdatingPlan(true);
   try {
     const res = await adminManageStoreTrial({
       data: {
         storeId: selectedStoreForPlan.id,
         action,
         days,
       },
     });
     toast.success(res.message);
     setSelectedStoreForPlan((prev: any) =>
       prev
         ? {
             ...prev,
             subscription_status: res.subscriptionStatus,
             settings: {
               ...(prev.settings || {}),
               blocked_due_to_debt: action === "expire_now",
               subscription_status: res.subscriptionStatus,
             },
           }
         : prev,
     );
     router.invalidate();
   } catch (e: unknown) {
     toast.error(e instanceof Error ? e.message : "Erro ao atualizar trial da loja.");
   } finally {
     setIsUpdatingPlan(false);
   }
 };

 const handleToggleAddonModule = async (moduleId: CommercialModuleId, active: boolean) => {
   if (!selectedStoreForPlan) return;
   setIsUpdatingPlan(true);
   try {
     await toggleStoreModuleAddon({
       data: {
         storeId: selectedStoreForPlan.id,
         moduleId,
         active,
       },
     });
     setActiveAddons((prev) =>
       active ? [...prev, moduleId] : prev.filter((m) => m !== moduleId)
     );
     toast.success(`Módulo ${COMMERCIAL_MODULE_CATALOG[moduleId].name} ${active ? "ativado" : "desativado"}.`);
     router.invalidate();
   } catch (e: unknown) {
     toast.error(e instanceof Error ? e.message : "Erro ao atualizar módulo.");
   } finally {
     setIsUpdatingPlan(false);
   }
 };

 const filteredStores = stores.filter(
 (s: any) =>
 s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
 s.slug.toLowerCase().includes(searchTerm.toLowerCase()),
 );

  const handleApprovalChange = async (
    storeId: string,
    approvalStatus: "approved" | "pending" | "suspended" | "rejected",
  ) => {
    setLoadingId(storeId);
    try {
      await adminSetCompanyApprovalFn({ data: { storeId, approvalStatus } });
      toast.success(
        approvalStatus === "approved"
          ? "Empresa aprovada e módulos liberados."
          : "Empresa ocultada/suspensa pelo Admin Master.",
      );
      router.invalidate();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingId(null);
    }
  };

 const handleToggleStore = (storeId: string, currentStatus: boolean) => {
 confirmActionToast(
 `Deseja realmente ${currentStatus ? "bloquear" : "desbloquear"} esta loja?`,
 async () => {
 setLoadingId(storeId);
 try {
 await toggleStoreStatus({ data: { storeId, isActive: !currentStatus } });
 toast.success("Status da loja alterado com sucesso.");
 router.invalidate();
 } catch (e: unknown) {
 toast.error(e instanceof Error ? e.message : String(e));
 } finally {
 setLoadingId(null);
 }
 },
 );
 };

 const handleImpersonateStore = async (storeId: string, storeName: string) => {
 setLoadingId(storeId);
 try {
      setClientContextCookies({ context: "store", storeId });
      await setTenantContext({ data: { store_id: storeId } }).catch(() => null);
      toast.success(`Acessando painel de "${storeName}"...`);
      window.location.href = `/workspace?storeId=${encodeURIComponent(storeId)}`;
 } catch (e: unknown) {
 toast.error(e instanceof Error ? e.message : "Erro ao acessar contexto da loja.");
 setLoadingId(null);
 }
 };

 const handleExportStoresCsv = () => {
 const headers = ["ID", "Nome", "Slug", "Criado Em", "Status", "Tipo"];
 const rows = filteredStores.map((st: any) => [
 `"${st.id}"`,
 `"${st.name.replace(/"/g, '""')}"`,
 `"${st.slug}"`,
 `"${st.created_at}"`,
 `"${st.is_active ? "Ativo" : "Bloqueado"}"`,
 `"${st.settings?.segment || "Geral"}"`,
 ]);
 const csvContent = [headers.join(","), ...rows.map((r: any) => r.join(","))].join("\n");
 const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
 const url = URL.createObjectURL(blob);
 const link = document.createElement("a");
 link.setAttribute("href", url);
 link.setAttribute("download", `lojas_waesy_${new Date().toISOString().slice(0, 10)}.csv`);
 document.body.appendChild(link);
 link.click();
 document.body.removeChild(link);
 toast.success("Arquivo CSV exportado.");
 };

 return (
 <div className="space-y-6 animate-in fade-in duration-300">
 {/* Page Header */}
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
 <div>
 <div className="flex items-center gap-2">
 <h1 className="text-2xl font-bold tracking-tight text-foreground">Lojas</h1>
 <Badge variant="secondary" className="text-xs font-normal">
 {stores.length} cadastradas
 </Badge>
 </div>
 <p className="text-xs text-muted-foreground mt-1">
 Governança e auditoria de todos os negócios registrados na plataforma.
 </p>
 </div>

 <Button
 variant="outline"
 size="sm"
 onClick={handleExportStoresCsv}
 className="h-11 min-h-11 sm:h-9 px-4 rounded-lg text-xs font-medium gap-2 cursor-pointer bg-card border-border/60"
 >
 <Download className="size-3.5" />
 <span>Exportar CSV</span>
 </Button>
 </div>

 {/* Table Card */}
 <div className="bg-card rounded-lg border border-border/60 overflow-hidden shadow-2xs">
 <div className="p-4 border-b border-border/40 bg-muted/20 flex items-center justify-between gap-3">
 <div className="relative max-w-xs w-full">
 <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
 <Input
 placeholder="Buscar por nome ou slug..."
 className="pl-8 bg-background h-8.5 rounded-lg text-xs border-border/60"
 value={searchTerm}
 onChange={(e) => setSearchTerm(e.target.value)}
 />
 </div>
 <span className="text-xs text-muted-foreground font-mono">
 {filteredStores.length} {filteredStores.length === 1 ? "loja" : "lojas"}
 </span>
 </div>

 <div className="overflow-x-auto scroll-area-carousel no-scrollbar">
 <table className="w-full text-xs text-left">
 <thead className="bg-muted/30 text-muted-foreground border-b border-border/40 font-semibold uppercase text-2xs tracking-wider">
 <tr>
 <th className="px-5 py-3">Loja</th>
 <th className="px-5 py-3">Slug</th>
 <th className="px-5 py-3">Plano</th>
 <th className="px-5 py-3">Cadastro</th>
 <th className="px-5 py-3">Status</th>
 <th className="px-5 py-3 text-right">Ações</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-border/40">
 {filteredStores.map((store: any) => (
 <tr key={store.id} className="hover:bg-muted/30 transition-colors">
 <td className="px-5 py-4">
 <div className="flex items-center gap-3">
 <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
 {store.name?.slice(0, 2).toUpperCase()}
 </div>
 <div>
 <div className="flex items-center gap-2">
 <p className="font-semibold text-foreground">{store.name}</p>
 {store.settings?.segment && (
 <Badge variant="outline" className="text-3xs px-2 py-0 h-4 border-border/60 uppercase">
 {store.settings.segment}
 </Badge>
 )}
 </div>
 <p className="text-2xs text-muted-foreground">
 {store.city ? `${store.city} - ${store.state || "SC"}` : "Santa Catarina"}
 </p>
 </div>
 </div>
 </td>
 <td className="px-5 py-4 font-mono text-2xs text-muted-foreground">
 /{store.slug}
 </td>
 <td className="px-5 py-4">
   {(() => {
     const access = evaluateStoreSubscriptionAccess(store);
     return (
       <div className="flex flex-col items-start gap-1">
         <Button
           type="button"
           variant="outline"
           size="sm"
           onClick={() => handleOpenPlanModal(store)}
           className="h-11 min-h-11 sm:h-8 px-2 rounded-lg text-2xs font-bold gap-1 border-border/60 hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary"
         >
           <Sliders className="size-3 text-primary" />
           <span className="capitalize">{STORE_PLANS[(store.plan_tier || store.settings?.plan_tier || "free").toLowerCase() as StorePlanTier]?.name || "Free"}</span>
         </Button>
         <div className="flex flex-wrap items-center gap-1">
           <Badge variant={access.badgeVariant} className="text-3xs font-mono uppercase">
             {access.label}
           </Badge>
           {access.isTrial && access.trialEndsAt && (
             <span className={cn("text-3xs font-mono", access.isTrialExpired ? "text-destructive font-semibold" : "text-muted-foreground")}>
               {access.isTrialExpired ? `Venceu ${formatShortBrDate(access.trialEndsAt)}` : `até ${formatShortBrDate(access.trialEndsAt)}`}
             </span>
           )}
         </div>
       </div>
     );
   })()}
 </td>
 <td className="px-5 py-4 text-muted-foreground text-2xs">
 {format(new Date(store.created_at || Date.now()), "dd/MM/yyyy", { locale: ptBR })}
 </td>
 <td className="px-5 py-4">
 <Badge
 variant={store.is_active && store.approval_status !== "pending" ? "default" : "destructive"}
 className={cn(
 "text-2xs font-medium px-2 py-1",
 store.is_active && store.approval_status !== "pending" ? "bg-emerald-600/90 text-foreground" : ""
 )}
 >
 {store.approval_status === "pending"
   ? "Pendente Aprovação"
   : store.is_active
   ? "Aprovada / Ativa"
   : "Suspensa / Oculta"}
 </Badge>
 </td>
 <td className="px-5 py-4 text-right">
 <div className="flex items-center justify-end gap-2">
 {(!store.is_active || store.approval_status === "pending") && (
 <Button
 size="sm"
 variant="outline"
 className="h-11 min-h-11 sm:h-8 px-3 rounded-lg text-xs font-medium text-emerald-600 border-emerald-600/40 hover:bg-emerald-600/10 focus-visible:ring-2 focus-visible:ring-primary"
 disabled={loadingId === store.id}
 onClick={() => handleApprovalChange(store.id, "approved")}
 >
 Aprovar
 </Button>
 )}
 <Button
 size="sm"
 variant="outline"
 className="h-11 min-h-11 sm:h-8 px-3 rounded-lg text-xs font-medium bg-card focus-visible:ring-2 focus-visible:ring-primary"
 disabled={loadingId === store.id}
 onClick={() => handleImpersonateStore(store.id, store.name)}
 >
 Acessar
 </Button>
 <Button
 size="sm"
 variant="ghost"
 className="h-11 min-h-11 sm:h-8 px-2 rounded-lg text-xs font-medium text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary"
 title="Gerenciar Plano e Módulos"
 onClick={() => handleOpenPlanModal(store)}
 >
 <Sliders className="size-3.5" />
 </Button>
 <Button
 size="sm"
 variant="ghost"
 className={cn(
 "h-11 min-h-11 sm:h-8 px-2 rounded-lg text-xs font-medium focus-visible:ring-2 focus-visible:ring-primary",
 store.is_active ? "text-destructive hover:bg-destructive/10" : "text-emerald-600"
 )}
 disabled={loadingId === store.id}
 onClick={() => handleToggleStore(store.id, store.is_active)}
 >
 {store.is_active ? "Bloquear" : "Ativar"}
 </Button>
 </div>
 </td>
 </tr>
 ))}
 {filteredStores.length === 0 && (
 <tr>
 <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
 Nenhuma loja encontrada.
 </td>
 </tr>
 )}
 </tbody>
 </table>
 </div>
 </div>

 {/* Modal de Gestão de Plano e Módulos Comerciais da Loja */}
 <Dialog open={planDialogOpen} onOpenChange={setPlanDialogOpen}>
   <DialogContent className="max-w-3xl max-h-screen overflow-y-auto">
     <DialogHeader>
       <DialogTitle className="flex items-center gap-2 text-base font-bold">
         <Sliders className="size-5 text-primary" />
         <span>Plano e Módulos • {selectedStoreForPlan?.name}</span>
       </DialogTitle>
       <DialogDescription className="text-xs text-muted-foreground">
         Configure o tier contratual da loja e ative ou desative módulos adicionais com faturamento e permissões dinâmicas.
       </DialogDescription>
     </DialogHeader>

     <div className="space-y-5 py-2">
       {/* Gestão de Trial, Expiração e Bloqueio */}
       {selectedStoreForPlan && (() => {
         const modalAccess = evaluateStoreSubscriptionAccess(selectedStoreForPlan);
         return (
           <div className="rounded-lg border border-border/70 bg-muted/20 p-4 space-y-3">
             <div className="flex flex-wrap items-center justify-between gap-2">
               <div className="space-y-1">
                 <Label className="text-xs font-bold text-foreground">
                   Estado do Trial e Bloqueio
                 </Label>
                 <p className="text-2xs text-muted-foreground">
                   {modalAccess.reason || (modalAccess.trialEndsAt ? `Trial até ${formatShortBrDate(modalAccess.trialEndsAt)}` : "Assinatura regular.")}
                 </p>
               </div>
               <Badge variant={modalAccess.badgeVariant} className="text-2xs font-mono uppercase">
                 {modalAccess.label}
               </Badge>
             </div>
             <div className="flex flex-wrap items-center gap-2">
               <Button
                 type="button"
                 variant="outline"
                 size="sm"
                 disabled={isUpdatingPlan}
                 onClick={() => void handleManageTrialAction(modalAccess.isTrial ? "extend_trial" : "grant_trial", 7)}
                 className="h-11 min-h-11 px-3 text-xs font-semibold"
               >
                 +7d Trial
               </Button>
               <Button
                 type="button"
                 variant="outline"
                 size="sm"
                 disabled={isUpdatingPlan}
                 onClick={() => void handleManageTrialAction(modalAccess.isTrial ? "extend_trial" : "grant_trial", 14)}
                 className="h-11 min-h-11 px-3 text-xs font-semibold"
               >
                 +14d Trial
               </Button>
               <Button
                 type="button"
                 variant="outline"
                 size="sm"
                 disabled={isUpdatingPlan}
                 onClick={() => void handleManageTrialAction(modalAccess.isTrial ? "extend_trial" : "grant_trial", 30)}
                 className="h-11 min-h-11 px-3 text-xs font-semibold"
               >
                 +30d Trial
               </Button>
               <Button
                 type="button"
                 variant="secondary"
                 size="sm"
                 disabled={isUpdatingPlan}
                 onClick={() => void handleManageTrialAction("activate_paid")}
                 className="h-11 min-h-11 px-3 text-xs font-semibold"
               >
                 Ativar Pago
               </Button>
               <Button
                 type="button"
                 variant="secondary"
                 size="sm"
                 disabled={isUpdatingPlan}
                 onClick={() => void handleManageTrialAction("set_exempt")}
                 className="h-11 min-h-11 px-3 text-xs font-semibold"
               >
                 Marcar Isento
               </Button>
               <Button
                 type="button"
                 variant="destructive"
                 size="sm"
                 disabled={isUpdatingPlan || Boolean(selectedStoreForPlan?.is_platform_root)}
                 onClick={() => void handleManageTrialAction("expire_now")}
                 className="h-11 min-h-11 px-3 text-xs font-semibold"
               >
                 Expirar e Bloquear
               </Button>
             </div>
           </div>
         );
       })()}

       {/* Seletor de Sistema Vertical / SKU */}
       <div className="space-y-2">
         <Label className="text-xs font-bold text-foreground">Sistema Vertical / SKU</Label>
         <Select
           value={selectedVerticalSku}
           onValueChange={(val) => handleSaveVerticalSku(val as VerticalPlanSkuId)}
           disabled={isUpdatingPlan}
         >
           <SelectTrigger className="w-full h-11 min-h-11 text-xs">
             <SelectValue placeholder="Selecione o sistema vertical" />
           </SelectTrigger>
           <SelectContent>
             {Object.values(VERTICAL_PLAN_CATALOG).map((skuDef) => (
               <SelectItem key={skuDef.sku} value={skuDef.sku} className="text-xs py-2">
                 {skuDef.name} — R$ {(skuDef.monthlyPriceCents / 100).toFixed(0)}/mês
               </SelectItem>
             ))}
           </SelectContent>
         </Select>
       </div>

       {/* Seletor de Tier */}
       <div className="space-y-2">
         <Label className="text-xs font-bold text-foreground">Tier do Plano da Empresa</Label>
         <Select
           value={selectedTier}
           onValueChange={(val) => handleSaveTier(val as StorePlanTier)}
           disabled={isUpdatingPlan}
         >
           <SelectTrigger className="w-full h-11 min-h-11 text-xs">
             <SelectValue placeholder="Selecione o plano" />
           </SelectTrigger>
           <SelectContent>
             {Object.values(STORE_PLANS).map((p) => (
               <SelectItem key={p.tier} value={p.tier} className="text-xs py-2">
                 <div className="flex items-center justify-between gap-3 w-full">
                   <span className="font-bold">{p.name}</span>
                   <span className="text-muted-foreground font-mono">
                     {p.isLicenseGrant
                       ? "R$ 0,00 (Licença Full)"
                       : p.monthlyPriceCents === 0
                         ? "Gratuito"
                         : `R$ ${(p.monthlyPriceCents / 100).toFixed(2).replace(".", ",")}/mês${p.annualDiscountPercent > 0 ? ` • Anual R$ ${(p.annualMonthlyPriceCents / 100).toFixed(2).replace(".", ",")}` : ""}`}
                   </span>
                 </div>
               </SelectItem>
             ))}
           </SelectContent>
         </Select>
       </div>

       {/* Detalhes do Tier Selecionado */}
       {STORE_PLANS[selectedTier] && (
         <div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2 text-xs">
           <div className="flex items-center justify-between gap-2">
             <span className="font-bold text-foreground">{STORE_PLANS[selectedTier].tagline}</span>
             {STORE_PLANS[selectedTier].badgeLabel && (
               <Badge variant="secondary" className="text-3xs shrink-0">
                 {STORE_PLANS[selectedTier].badgeLabel}
               </Badge>
             )}
           </div>
           <div className="flex items-center justify-between">
             <span className="font-semibold text-foreground">Usuários de Equipe Inclusos:</span>
             <span className="font-mono text-muted-foreground">
               {typeof selectedStoreForPlan?.staff_count === "number" ? `${selectedStoreForPlan.staff_count} / ` : ""}
               {STORE_PLANS[selectedTier].maxStaffUsers >= 999
                 ? "Ilimitados"
                 : STORE_PLANS[selectedTier].maxStaffUsers}
             </span>
           </div>
           <div className="flex items-center justify-between">
             <span className="font-semibold text-foreground">Instâncias WhatsApp:</span>
             <span className="font-mono text-muted-foreground">
               {typeof selectedStoreForPlan?.whatsapp_instances_count === "number"
                 ? `${selectedStoreForPlan.whatsapp_instances_count} / `
                 : ""}
               {STORE_PLANS[selectedTier].maxWhatsAppInstances >= 999
                 ? "Ilimitadas"
                 : STORE_PLANS[selectedTier].maxWhatsAppInstances}
             </span>
           </div>
         </div>
       )}

       {/* Catálogo de Módulos Comerciais e Add-ons */}
       <div className="space-y-2">
         <Label className="text-xs font-bold text-foreground">
           Módulos e Recursos Contratados
         </Label>
         <div className="divide-y divide-border/40 rounded-lg border border-border/60 overflow-hidden">
           {Object.values(COMMERCIAL_MODULE_CATALOG).map((mod) => {
             const isIncludedInPlan = STORE_PLANS[selectedTier]?.includedModules.includes(mod.id);
             const isSubscribed = activeAddons.includes(mod.id);
             const isEnabled = isIncludedInPlan || isSubscribed;

             return (
               <div
                 key={mod.id}
                 className="p-3 flex items-start justify-between gap-3 bg-card hover:bg-muted/10 transition-colors"
               >
                 <div className="space-y-1 min-w-0 pr-2">
                   <div className="flex items-center gap-2">
                     <p className="font-bold text-xs text-foreground truncate">{mod.name}</p>
                     {isIncludedInPlan && (
                       <Badge variant="secondary" className="text-3xs px-2 py-0 h-4 bg-primary/10 text-primary border-primary/20">
                         Incluso no Plano
                       </Badge>
                     )}
                     {!isIncludedInPlan && isSubscribed && (
                       <Badge variant="outline" className="text-3xs px-2 py-0 h-4 border-success/30 text-success">
                         Add-on Ativo
                       </Badge>
                     )}
                   </div>
                   <p className="text-2xs text-muted-foreground line-clamp-1">{mod.tagline}</p>
                   <p className="text-3xs font-mono text-muted-foreground">
                     R$ {(mod.monthlyPriceCents / 100).toFixed(2)}/mês avulso
                   </p>
                 </div>

                 <div className="shrink-0 pt-1">
                   <Switch
                     checked={isEnabled}
                     disabled={isIncludedInPlan || isUpdatingPlan}
                     onCheckedChange={(checked) => handleToggleAddonModule(mod.id, checked)}
                     aria-label={`Ativar ${mod.name}`}
                   />
                 </div>
               </div>
             );
           })}
         </div>
       </div>

       {selectedStoreForPlan?.id && (
         <div className="pt-4 border-t border-border/40">
           <MultiBrandEcosystemGovernanceCard
             storeId={selectedStoreForPlan.id}
             mode="admin-master"
             hideTierSelector={true}
             externalTier={selectedTier}
             onUpdated={() => router.invalidate()}
           />
         </div>
       )}
     </div>

     <DialogFooter className="flex items-center justify-between sm:justify-between pt-3 border-t border-border/40">
       <Button
         type="button"
         variant="outline"
         size="sm"
         onClick={() => handleImpersonateStore(selectedStoreForPlan?.id, selectedStoreForPlan?.name)}
         className="h-11 min-h-11 px-4 text-xs font-bold gap-2"
       >
         <ExternalLink className="size-4" />
         <span>Acessar Workspace Desta Loja</span>
       </Button>
       <Button
         type="button"
         variant="default"
         size="sm"
         onClick={() => setPlanDialogOpen(false)}
         className="h-11 min-h-11 px-5 text-xs font-bold"
       >
         Concluído
       </Button>
     </DialogFooter>
   </DialogContent>
 </Dialog>
 </div>
 );
}
