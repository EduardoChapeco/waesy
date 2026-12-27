import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Sliders,
  Plus,
  Trash2,
  Edit2,
  Calendar,
  Layers,
  Clock,
  Ticket,
  DollarSign,
  Repeat,
  CheckCircle2,
  Users,
  History,
  AlertTriangle,
  ArrowRight,
  Package,
  ExternalLink,
  CreditCard,
  ImagePlus,
} from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale/pt-BR";
import { toast } from "sonner";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CurrencyField } from "@/components/ui/currency-field";
import { NumericField } from "@/components/ui/numeric-field";
import { MediaUploader } from "@/components/ui/media-uploader";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  listWorkspacePackages,
  listWorkspaceProductsForCombo,
  listPackageRecurrences,
  manageStorePackageRecurrence,
  saveServicePackage,
  deleteServicePackage,
  listWorkspaceCustomerPasses,
  listWorkspacePassLedger,
  adjustCustomerPassCredits,
} from "@/services/service-packages.functions";
import { listMyRecurringBillingAttempts } from "@/services/billing-ledger.functions";
import {
  computeBillingAttemptsKpis,
  computeRecurrenceKpis,
  formatBillingAttemptStatusLabel,
  formatBillingIntervalLabel,
  formatPaymentMethodShort,
  formatRecurrenceStatusLabel,
} from "@/lib/billing-recurrence";
import { listBookingServices } from "@/services/booking.functions";
import { formatMoney } from "@/lib/money";
import { EmptyState, ErrorState } from "@/components/state/states";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/pacotes/")({
  head: () => ({ meta: [{ title: "Pacotes de Aulas e Serviços | Workspace" }] }),
  component: () => (
    <NicheOperationalGuard
      requiredNiches={["services", "beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "vet_petshop", "pet", "education", "law_firm", "legal", "accounting", "automotive", "events"]}
      toolTitle="Pacotes, Passes & Clubes"
      toolDescription="O módulo de pacotes recorrentes e sessões é exclusivo para serviços, clínicas, barbearias, academias e escolas."
    >
      <WorkspacePackagesPage />
    </NicheOperationalGuard>
  ),
});

function WorkspacePackagesPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"pacotes" | "passes" | "assinaturas" | "ledger">("pacotes");
  const [editorTab, setEditorTab] = useState<"geral" | "itens" | "personalizacao" | "pagamento">("geral");
  const [isOpen, setIsOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<any | null>(null);
  const [newItemType, setNewItemType] = useState<"service" | "product">("service");
  const [newItemRefId, setNewItemRefId] = useState<string>("");

  // Modal de Ajuste de Crédito
  const [adjustModalPass, setAdjustModalPass] = useState<any | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<number>(1);
  const [adjustReason, setAdjustReason] = useState<string>("");

  const { data: packages = [], isLoading: isLoadingPackages, isError: isPackagesError, error: packagesError, refetch: refetchPackages } = useQuery({
    queryKey: ["workspace-packages"],
    queryFn: () => listWorkspacePackages(),
  });

  const { data: customerPasses = [], isLoading: isLoadingCustomerPasses } = useQuery({
    queryKey: ["workspace-customer-passes"],
    queryFn: () => listWorkspaceCustomerPasses(),
    enabled: activeTab === "passes",
  });

  const { data: ledgerRecords = [], isLoading: isLoadingLedger } = useQuery({
    queryKey: ["workspace-pass-ledger"],
    queryFn: () => listWorkspacePassLedger(),
    enabled: activeTab === "ledger",
  });

  const { data: recurrences = [], isLoading: isLoadingRecurrences } = useQuery({
    queryKey: ["workspace-package-recurrences"],
    queryFn: () => listPackageRecurrences({ data: {} }),
    enabled: activeTab === "assinaturas",
  });

  const { data: billingAttempts = [], isLoading: isLoadingAttempts } = useQuery({
    queryKey: ["workspace-recurring-billing-attempts"],
    queryFn: () => listMyRecurringBillingAttempts({ data: { role: "seller", limit: 50 } }),
    enabled: activeTab === "assinaturas",
  });

  const manageRecurrenceMutation = useMutation({
    mutationFn: (vars: { recurrence_id: string; action: "pause" | "resume" | "cancel" }) =>
      manageStorePackageRecurrence({ data: vars }),
    onSuccess: (_, vars) => {
      const label =
        vars.action === "pause"
          ? "Assinatura pausada."
          : vars.action === "resume"
            ? "Assinatura retomada."
            : "Assinatura cancelada.";
      toast.success(label);
      queryClient.invalidateQueries({ queryKey: ["workspace-package-recurrences"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao atualizar assinatura.");
    },
  });

  const { data: servicesRes } = useQuery({
    queryKey: ["booking-services-list"],
    queryFn: () => listBookingServices(),
  });

  const { data: storeProducts = [] } = useQuery({
    queryKey: ["workspace-products-for-combo"],
    queryFn: () => listWorkspaceProductsForCombo(),
  });

  const services = servicesRes?.data || [];

  const saveMutation = useMutation({
    mutationFn: async (payload: any) => {
      return await saveServicePackage({ data: payload });
    },
    onSuccess: () => {
      toast.success("Pacote de aulas salvo com sucesso!");
      setIsOpen(false);
      setEditingPkg(null);
      queryClient.invalidateQueries({ queryKey: ["workspace-packages"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Erro ao salvar pacote.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return await deleteServicePackage({ data: { id } });
    },
    onSuccess: () => {
      toast.success("Pacote removido.");
      queryClient.invalidateQueries({ queryKey: ["workspace-packages"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Erro ao remover pacote.");
    },
  });

  const adjustMutation = useMutation({
    mutationFn: async () => {
      if (!adjustModalPass) throw new Error("Selecione um passe.");
      return await adjustCustomerPassCredits({
        data: {
          pass_id: adjustModalPass.id,
          credits_delta: adjustDelta,
          reason: adjustReason,
        },
      });
    },
    onSuccess: () => {
      toast.success("Saldo de créditos ajustado e registrado em auditoria.");
      setAdjustModalPass(null);
      setAdjustReason("");
      queryClient.invalidateQueries({ queryKey: ["workspace-customer-passes"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-pass-ledger"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Erro ao ajustar créditos.");
    },
  });

  const handleOpenNew = () => {
    setEditorTab("geral");
    setEditingPkg({
      package_type: "combo",
      title: "",
      description: "",
      service_id: services[0]?.id || null,
      cover_image_url: null,
      gallery_urls: [],
      video_url: "",
      total_credits: 4,
      original_price_cents: 0,
      price_cents: 15000,
      validity_days: 30,
      is_recurring: false,
      allow_subscription: false,
      recurrence_interval: "monthly",
      subscription_billing_cycle: "monthly",
      allowed_payment_methods: ["pix", "credit_card"],
      customization_groups: [],
      items: [],
      max_reschedules_per_credit: 2,
      is_active: true,
    });
    setIsOpen(true);
  };

  const handleOpenEdit = (pkg: any) => {
    setEditorTab("geral");
    const mappedItems = Array.isArray(pkg.service_package_items)
      ? pkg.service_package_items.map((it: any, idx: number) => ({
          id: it.id,
          item_type: it.item_type,
          service_id: it.service_id || null,
          product_id: it.product_id || null,
          custom_title: it.custom_title || it.booking_services?.title || it.products?.title || it.products?.name || "",
          custom_image_url:
            it.custom_image_url ||
            it.booking_services?.image_url ||
            (Array.isArray(it.products?.images) ? it.products.images[0] : null) ||
            null,
          quantity: it.quantity || 1,
          original_price_cents: it.original_price_cents || 0,
          combo_price_cents: it.combo_price_cents || 0,
          sort_order: typeof it.sort_order === "number" ? it.sort_order : idx,
        }))
      : [];
    setEditingPkg({
      ...pkg,
      package_type: pkg.package_type || "credits",
      gallery_urls: Array.isArray(pkg.gallery_urls) ? pkg.gallery_urls : [],
      allowed_payment_methods:
        Array.isArray(pkg.allowed_payment_methods) && pkg.allowed_payment_methods.length > 0
          ? pkg.allowed_payment_methods
          : ["pix", "credit_card"],
      customization_groups: Array.isArray(pkg.customization_groups) ? pkg.customization_groups : [],
      allow_subscription: Boolean(pkg.allow_subscription || pkg.is_recurring),
      subscription_billing_cycle: pkg.subscription_billing_cycle || pkg.recurrence_interval || "monthly",
      items: mappedItems,
    });
    setIsOpen(true);
  };

  return (
    <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        title="Pacotes e Clubes"
        viewModes={[
          { id: "pacotes", label: `Pacotes (${packages.length})`, icon: Ticket },
          { id: "passes", label: "Passes de Clientes", icon: Users },
          { id: "assinaturas", label: "Assinaturas", icon: Repeat },
          { id: "ledger", label: "Extrato Ledger", icon: History },
        ]}
        activeViewMode={activeTab}
        onViewModeChange={(mode) => setActiveTab(mode as any)}
        primaryAction={
          <Button
            type="button"
            onClick={handleOpenNew}
            className="rounded-lg font-bold h-11 min-h-11 sm:h-9 px-4 text-xs cursor-pointer focus-visible:ring-2"
          >
            <Plus className="size-4 mr-2" aria-hidden="true" />
            <span>Novo Pacote</span>
          </Button>
        }
      />

      {/* ── ABA 1: Pacotes Cadastrados ── */}
      {activeTab === "pacotes" && (
        <>
          {isPackagesError ? (
            <ErrorState
              title="Falha ao carregar pacotes"
              description={packagesError instanceof Error ? packagesError.message : "Não foi possível listar os pacotes cadastrados."}
              onRetry={() => void refetchPackages()}
            />
          ) : packages.length === 0 ? (
            <EmptyState
              title="Nenhum pacote cadastrado"
              description="Crie passes de aulas, mensalidades ou combos de sessões com desconto."
              action={
                <Button
                  onClick={handleOpenNew}
                  className="rounded-lg font-bold text-xs h-11 min-h-11 px-4 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Plus className="size-4 mr-2" /> Criar Primeiro Pacote
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {packages.map((pkg: any) => (
                <div
                  key={pkg.id}
                  className="p-5 rounded-xl bg-card border border-border/60 space-y-4 flex flex-col justify-between hover:border-foreground/20 transition-colors duration-200 shadow-xs"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="size-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                          <Ticket size={18} />
                        </span>
                        <Badge className="bg-muted text-muted-foreground font-mono text-xs px-2 py-1">
                          {pkg.total_credits} {pkg.total_credits === 1 ? "Sessão" : "Sessões"}
                        </Badge>
                      </div>
                      <Badge
                        className={`text-xs font-mono px-2 py-1 ${
                          pkg.is_active
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {pkg.is_active ? "Ativo" : "Inativo"}
                      </Badge>
                    </div>

                    {pkg.cover_image_url && (
                      <div className="aspect-video w-full rounded-lg overflow-hidden bg-muted">
                        <img src={pkg.cover_image_url} alt={pkg.title} className="size-full object-cover" />
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-bold text-foreground break-words text-wrap leading-tight">
                          {pkg.title}
                        </h3>
                        <Link
                          to="/pacotes/$slug"
                          params={{ slug: pkg.slug || pkg.id }}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline text-2xs font-bold inline-flex items-center gap-1 shrink-0"
                        >
                          Página <ExternalLink className="size-3" />
                        </Link>
                      </div>
                      <span className="text-xs text-muted-foreground font-medium block mt-1">
                        {Array.isArray(pkg.service_package_items) && pkg.service_package_items.length > 0
                          ? `Combo com ${pkg.service_package_items.length} itens inclusos`
                          : `Serviço: ${pkg.booking_services?.title || "Geral"}`}
                      </span>
                    </div>

                    {pkg.description && (
                      <p className="text-xs text-muted-foreground break-words text-wrap leading-relaxed line-clamp-2">
                        {pkg.description}
                      </p>
                    )}

                    <div className="p-3 rounded-lg bg-muted/40 border border-border/40 flex items-center justify-between text-xs font-mono">
                      <div>
                        <span className="text-xs text-muted-foreground uppercase block font-semibold">
                          Preço do Pacote
                        </span>
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-black text-foreground">
                            {formatMoney(pkg.price_cents)}
                          </span>
                          {pkg.original_price_cents > pkg.price_cents && (
                            <span className="text-2xs text-muted-foreground line-through">
                              {formatMoney(pkg.original_price_cents)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-muted-foreground uppercase block font-semibold">
                          Validade
                        </span>
                        <span className="text-xs font-bold text-foreground">
                          {pkg.validity_days} dias
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border/40 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground font-mono">
                      {pkg.is_recurring ? "Assinatura Recorrente" : "Compra Avulsa"}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenEdit(pkg)}
                        className="h-11 min-h-11 px-3 rounded-lg border-border text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Edit2 className="size-3.5 mr-2" /> Editar
                      </Button>
                      <CrudActionsMenu
                        entityName="Pacote"
                        onEdit={() => handleOpenEdit(pkg)}
                        onDelete={() => deleteMutation.mutate(pkg.id)}
                        deleteConfirmTitle={`Excluir pacote "${pkg.title}"?`}
                        deleteConfirmDescription="Esta ação removerá o pacote do catálogo e da vitrine pública."
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── ABA 2: Passes dos Clientes (EARS-06) ── */}
      {activeTab === "passes" && (
        <div className="space-y-4">
          {customerPasses.length === 0 ? (
            <EmptyState
              title="Nenhum passe emitido ainda"
              description="Quando clientes adquirirem seus pacotes, os passes e créditos aparecerão aqui em tempo real."
            />
          ) : (
            <div className="overflow-x-auto scroll-area-carousel rounded-xl border border-border/60 bg-card">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 border-b border-border/60 text-muted-foreground uppercase font-mono">
                  <tr>
                    <th className="p-3">Cliente</th>
                    <th className="p-3">Pacote Contratado</th>
                    <th className="p-3 text-center">Créditos</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3">Validade</th>
                    <th className="p-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {customerPasses.map((pass: any) => {
                    const isExpired = new Date(pass.expires_at) < new Date();
                    return (
                      <tr key={pass.id} className="hover:bg-muted/20 transition-colors">
                        <td className="p-3">
                          <span className="font-bold text-foreground block">
                            {pass.profiles?.full_name || "Cliente Civil"}
                          </span>
                          <span className="text-2xs text-muted-foreground font-mono">
                            {pass.profiles?.phone || "Sem telefone"}
                          </span>
                        </td>
                        <td className="p-3">
                          <span className="font-semibold text-foreground block">
                            {pass.package_snapshot?.title || pass.service_packages?.title || "Pacote"}
                          </span>
                          <span className="text-2xs text-muted-foreground">
                            {pass.package_snapshot?.service_title || "Atendimento"}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono">
                          <span className="font-black text-sm text-foreground">
                            {pass.remaining_credits}
                          </span>
                          <span className="text-muted-foreground text-2xs"> / {pass.total_credits}</span>
                        </td>
                        <td className="p-3 text-center">
                          <Badge
                            className={`text-xs font-mono px-2 py-1 ${
                              pass.status === "active" && !isExpired
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {isExpired ? "Expirado" : pass.remaining_credits === 0 ? "Esgotado" : "Ativo"}
                          </Badge>
                        </td>
                        <td className="p-3 font-mono text-muted-foreground">
                          {format(new Date(pass.expires_at), "dd/MM/yyyy", { locale: ptBR })}
                        </td>
                        <td className="p-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setAdjustModalPass(pass);
                              setAdjustDelta(1);
                              setAdjustReason("");
                            }}
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold border-border cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            Ajustar Saldo
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── ABA 3: Extrato de Auditoria (Ledger) (EARS-03) ── */}
      {activeTab === "ledger" && (
        <div className="space-y-4">
          {ledgerRecords.length === 0 ? (
            <EmptyState
              title="Nenhum lançamento no ledger ainda"
              description="Todas as concessões, agendamentos, check-ins, reembolsos e cancelamentos são registrados aqui de forma imutável."
            />
          ) : (
            <div className="overflow-x-auto scroll-area-carousel rounded-xl border border-border/60 bg-card">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 border-b border-border/60 text-muted-foreground uppercase font-mono">
                  <tr>
                    <th className="p-3">Data / Hora</th>
                    <th className="p-3">Cliente / Passe</th>
                    <th className="p-3">Tipo de Movimento</th>
                    <th className="p-3">Justificativa</th>
                    <th className="p-3 text-right">Delta</th>
                    <th className="p-3 text-right">Saldo Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {ledgerRecords.map((log: any) => {
                    const pass = log.customer_service_passes;
                    return (
                      <tr key={log.id} className="hover:bg-muted/20 transition-colors">
                        <td className="p-3 font-mono text-muted-foreground whitespace-nowrap">
                          {format(new Date(log.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                        </td>
                        <td className="p-3">
                          <span className="font-bold text-foreground block">
                            {pass?.profiles?.full_name || "Cliente"}
                          </span>
                          <span className="text-2xs text-muted-foreground font-mono">
                            {pass?.package_snapshot?.title || pass?.service_packages?.title || "Passe"}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-muted-foreground">
                          <Badge variant="outline" className="font-mono text-2xs">
                            {log.movement_type}
                          </Badge>
                        </td>
                        <td className="p-3 break-words text-wrap max-w-xs text-foreground">
                          {log.reason || "Lançamento transacional"}
                        </td>
                        <td className="p-3 text-right font-mono font-bold">
                          <span
                            className={
                              log.credits_delta > 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }
                          >
                            {log.credits_delta > 0 ? `+${log.credits_delta}` : log.credits_delta}
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono font-black text-foreground">
                          {log.balance_after}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── ABA 3: Assinaturas Mensais & Cobranças Recorrentes ── */}
      {activeTab === "assinaturas" && (() => {
        const recKpis = computeRecurrenceKpis(recurrences);
        const attKpis = computeBillingAttemptsKpis(billingAttempts);
        return (
          <div className="space-y-6">
            {/* 4 KPIs reais de assinaturas */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-border/70 bg-card p-4 space-y-1">
                <span className="text-xs font-semibold text-muted-foreground block">Assinaturas Ativas</span>
                <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
                  {recKpis.activeCount}
                </div>
                <span className="text-2xs text-muted-foreground block">
                  {recKpis.totalCount} registrada(s) no total
                </span>
              </div>

              <div className="rounded-xl border border-border/70 bg-card p-4 space-y-1">
                <span className="text-xs font-semibold text-muted-foreground block">MRR Estimado</span>
                <div className="text-2xl font-bold font-mono tabular-nums text-success">
                  {formatMoney(recKpis.mrrCents)}
                </div>
                <span className="text-2xs text-muted-foreground block">
                  Receita recorrente mensalizada
                </span>
              </div>

              <div className="rounded-xl border border-border/70 bg-card p-4 space-y-1">
                <span className="text-xs font-semibold text-muted-foreground block">Vencem em 7 Dias</span>
                <div className="text-2xl font-bold font-mono tabular-nums text-primary">
                  {recKpis.dueSoon7dCount}
                </div>
                <span className="text-2xs text-muted-foreground block">
                  Próximas renovações ativas
                </span>
              </div>

              <div className="rounded-xl border border-border/70 bg-card p-4 space-y-1">
                <span className="text-xs font-semibold text-muted-foreground block">Pausadas / Canceladas</span>
                <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
                  {recKpis.pausedCount + recKpis.cancelledCount}
                </div>
                <span className="text-2xs text-muted-foreground block">
                  {recKpis.pausedCount} pausada(s) · {recKpis.cancelledCount} cancelada(s)
                </span>
              </div>
            </div>

            {/* Tabela de Assinaturas de Pacotes */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-foreground">Assinaturas de Planos e Pacotes</h2>
                  <p className="text-xs text-muted-foreground">
                    Controle ciclo, forma de pagamento e status das assinaturas ativas dos clientes.
                  </p>
                </div>
              </div>

              {isLoadingRecurrences ? (
                <div className="p-8 text-center text-xs text-muted-foreground">Carregando assinaturas...</div>
              ) : recurrences.length === 0 ? (
                <EmptyState
                  title="Nenhuma assinatura ativa"
                  description="Assinaturas mensais e recorrentes contratadas pelos clientes aparecerão aqui."
                />
              ) : (
                <>
                  {/* Mobile cards (<768px) */}
                  <div className="md:hidden space-y-3">
                    {recurrences.map((rec: any) => {
                      const statusKey = (rec.status || "").toLowerCase();
                      return (
                        <div key={rec.id} className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-foreground break-words">
                                {rec.profiles?.full_name || "Cliente"}
                              </div>
                              <div className="text-xs text-muted-foreground break-words">
                                {rec.service_packages?.title || "Assinatura"}
                              </div>
                            </div>
                            <Badge
                              variant={statusKey === "active" ? "default" : "secondary"}
                              className="text-2xs font-semibold shrink-0"
                            >
                              {formatRecurrenceStatusLabel(rec.status)}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            {rec.service_packages?.price_cents != null && (
                              <span className="font-mono tabular-nums font-bold text-foreground">
                                {formatMoney(rec.service_packages.price_cents)}
                              </span>
                            )}
                            <span>{formatBillingIntervalLabel(rec.billing_interval)}</span>
                            <span>{formatPaymentMethodShort(rec.payment_method)}</span>
                            <span className="font-mono tabular-nums">
                              Próx.:{" "}
                              {rec.next_billing_date
                                ? format(new Date(rec.next_billing_date), "dd/MM/yyyy", { locale: ptBR })
                                : "-"}
                            </span>
                          </div>
                          {statusKey !== "cancelled" && statusKey !== "canceled" && (
                            <div className="flex items-center gap-2 pt-2 border-t border-border/40">
                              {statusKey === "active" ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={manageRecurrenceMutation.isPending}
                                  onClick={() =>
                                    manageRecurrenceMutation.mutate({
                                      recurrence_id: rec.id,
                                      action: "pause",
                                    })
                                  }
                                  className="h-11 min-h-11 flex-1 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  Pausar
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={manageRecurrenceMutation.isPending}
                                  onClick={() =>
                                    manageRecurrenceMutation.mutate({
                                      recurrence_id: rec.id,
                                      action: "resume",
                                    })
                                  }
                                  className="h-11 min-h-11 flex-1 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  Retomar
                                </Button>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={manageRecurrenceMutation.isPending}
                                onClick={() =>
                                  manageRecurrenceMutation.mutate({
                                    recurrence_id: rec.id,
                                    action: "cancel",
                                  })
                                }
                                className="h-11 min-h-11 px-4 text-xs font-semibold text-destructive hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                Cancelar
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop table (>=768px) */}
                  <div className="hidden md:block rounded-xl border border-border/70 bg-card overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border/60 bg-muted/40 text-muted-foreground font-bold uppercase text-2xs">
                          <th className="p-3">Cliente</th>
                          <th className="p-3">Pacote / Plano</th>
                          <th className="p-3">Ciclo</th>
                          <th className="p-3">Pagamento</th>
                          <th className="p-3">Próxima Cobrança</th>
                          <th className="p-3">Status</th>
                          <th className="p-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {recurrences.map((rec: any) => {
                          const statusKey = (rec.status || "").toLowerCase();
                          return (
                            <tr key={rec.id} className="hover:bg-muted/20">
                              <td className="p-3 font-semibold text-foreground">
                                {rec.profiles?.full_name || "Cliente"}
                                {rec.profiles?.phone && (
                                  <span className="block text-2xs text-muted-foreground font-mono">
                                    {rec.profiles.phone}
                                  </span>
                                )}
                              </td>
                              <td className="p-3 font-medium text-foreground">
                                {rec.service_packages?.title || "Assinatura"}
                                {rec.service_packages?.price_cents != null && (
                                  <span className="block text-2xs font-mono tabular-nums text-muted-foreground">
                                    {formatMoney(rec.service_packages.price_cents)}
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-foreground font-medium">
                                {formatBillingIntervalLabel(rec.billing_interval)}
                              </td>
                              <td className="p-3 text-muted-foreground">
                                {formatPaymentMethodShort(rec.payment_method)}
                              </td>
                              <td className="p-3 font-mono tabular-nums">
                                {rec.next_billing_date
                                  ? format(new Date(rec.next_billing_date), "dd/MM/yyyy", { locale: ptBR })
                                  : "-"}
                              </td>
                              <td className="p-3">
                                <Badge
                                  variant={statusKey === "active" ? "default" : "secondary"}
                                  className="text-2xs font-semibold"
                                >
                                  {formatRecurrenceStatusLabel(rec.status)}
                                </Badge>
                              </td>
                              <td className="p-3 text-right">
                                {statusKey !== "cancelled" && statusKey !== "canceled" ? (
                                  <div className="inline-flex items-center justify-end gap-2">
                                    {statusKey === "active" ? (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={manageRecurrenceMutation.isPending}
                                        onClick={() =>
                                          manageRecurrenceMutation.mutate({
                                            recurrence_id: rec.id,
                                            action: "pause",
                                          })
                                        }
                                        className="h-11 min-h-11 px-3 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                      >
                                        Pausar
                                      </Button>
                                    ) : (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={manageRecurrenceMutation.isPending}
                                        onClick={() =>
                                          manageRecurrenceMutation.mutate({
                                            recurrence_id: rec.id,
                                            action: "resume",
                                          })
                                        }
                                        className="h-11 min-h-11 px-3 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                      >
                                        Retomar
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      disabled={manageRecurrenceMutation.isPending}
                                      onClick={() =>
                                        manageRecurrenceMutation.mutate({
                                          recurrence_id: rec.id,
                                          action: "cancel",
                                        })
                                      }
                                      className="h-11 min-h-11 px-3 text-xs font-semibold text-destructive hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                      Cancelar
                                    </Button>
                                  </div>
                                ) : (
                                  <span className="text-2xs text-muted-foreground">Encerrada</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {/* Ledger real de Cobranças Recorrentes (recurring_billing_attempts) */}
            <div className="space-y-3 pt-2 border-t border-border/60">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-foreground">Cobranças Recorrentes</h2>
                  <p className="text-xs text-muted-foreground">
                    Histórico auditável de tentativas automáticas de cobrança de assinaturas vinculadas à sua conta.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                  <Badge variant="outline">Pendentes: {attKpis.pendingCount}</Badge>
                  <Badge variant="outline" className="text-success">
                    Pagas: {attKpis.paidCount} ({formatMoney(attKpis.paidTotalCents)})
                  </Badge>
                  <Badge variant="outline" className="text-destructive">
                    Falhas: {attKpis.failedCount}
                  </Badge>
                </div>
              </div>

              {isLoadingAttempts ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  Carregando tentativas de cobrança...
                </div>
              ) : billingAttempts.length === 0 ? (
                <EmptyState
                  title="Nenhuma cobrança recorrente registrada"
                  description="Quando o ciclo de cobrança automática gerar tentativas de pagamento, elas aparecerão aqui com status e chave de idempotência."
                />
              ) : (
                <>
                  {/* Mobile cards (<768px) */}
                  <div className="md:hidden space-y-3">
                    {billingAttempts.map((att) => (
                      <div key={att.id} className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono tabular-nums font-bold text-sm text-foreground block">
                              {formatMoney(att.amount_cents)}
                            </span>
                            <span className="text-2xs font-mono tabular-nums text-muted-foreground block">
                              Competência:{" "}
                              {att.billing_period
                                ? format(new Date(att.billing_period), "dd/MM/yyyy", { locale: ptBR })
                                : "-"}
                            </span>
                          </div>
                          <Badge
                            variant={
                              att.status === "paid"
                                ? "default"
                                : att.status === "failed"
                                  ? "destructive"
                                  : "secondary"
                            }
                            className="text-2xs font-semibold shrink-0"
                          >
                            {formatBillingAttemptStatusLabel(att.status)}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
                          <span>{formatBillingIntervalLabel(att.subscription?.billing_cycle)}</span>
                          <span className="font-mono uppercase">{att.provider || "Fila"}</span>
                        </div>
                        {(att.error_message || att.provider_ref) && (
                          <p className="text-2xs text-muted-foreground break-words">
                            {att.error_message || att.provider_ref}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Desktop table (>=768px) */}
                  <div className="hidden md:block rounded-xl border border-border/70 bg-card overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border/60 bg-muted/40 text-muted-foreground font-bold uppercase text-2xs">
                          <th className="p-3">Competência</th>
                          <th className="p-3">Ciclo</th>
                          <th className="p-3">Provedor</th>
                          <th className="p-3 text-right">Valor</th>
                          <th className="p-3">Status</th>
                          <th className="p-3">Detalhe</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {billingAttempts.map((att) => (
                          <tr key={att.id} className="hover:bg-muted/20">
                            <td className="p-3 font-mono tabular-nums text-foreground">
                              {att.billing_period
                                ? format(new Date(att.billing_period), "dd/MM/yyyy", { locale: ptBR })
                                : "-"}
                            </td>
                            <td className="p-3 text-foreground">
                              {formatBillingIntervalLabel(att.subscription?.billing_cycle)}
                            </td>
                            <td className="p-3 text-muted-foreground uppercase text-2xs font-mono">
                              {att.provider || "Fila"}
                            </td>
                            <td className="p-3 text-right font-mono tabular-nums font-bold text-foreground">
                              {formatMoney(att.amount_cents)}
                            </td>
                            <td className="p-3">
                              <Badge
                                variant={
                                  att.status === "paid"
                                    ? "default"
                                    : att.status === "failed"
                                      ? "destructive"
                                      : "secondary"
                                }
                                className="text-2xs font-semibold"
                              >
                                {formatBillingAttemptStatusLabel(att.status)}
                              </Badge>
                            </td>
                            <td className="p-3 text-2xs text-muted-foreground break-words max-w-xs">
                              {att.error_message || att.provider_ref || "Aguardando processamento"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* ── Sheet Lateral de Criação / Edição de Pacote / Combo / Assinatura ── */}
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent
          side="right"
          size="wide"
          className="w-full sm:max-w-2xl border-l p-0 overflow-y-auto no-scrollbar bg-card flex flex-col justify-between"
        >
          <div className="p-6 space-y-4">
            <SheetHeader className="pb-3 border-b border-border/60">
              <SheetTitle className="text-base font-bold text-foreground">
                {editingPkg?.id ? "Editar Pacote / Combo" : "Novo Pacote / Combo / Assinatura"}
              </SheetTitle>
            </SheetHeader>

            {editingPkg && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-border/40">
                  {[
                    { id: "geral", label: "Geral & Mídia" },
                    { id: "itens", label: `Itens (${editingPkg.items?.length || 0})` },
                    { id: "personalizacao", label: "Personalização" },
                    { id: "pagamento", label: "Pagamento & Assinatura" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setEditorTab(tab.id as any)}
                      className={`h-11 min-h-11 px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
                        editorTab === tab.id
                          ? "bg-foreground text-background"
                          : "bg-muted/50 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {editorTab === "geral" && (
                  <div className="space-y-4 py-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Tipo de Oferta</Label>
                        <Select
                          value={editingPkg.package_type || "combo"}
                          onValueChange={(val) => setEditingPkg({ ...editingPkg, package_type: val })}
                        >
                          <SelectTrigger className="rounded-lg h-11 min-h-11 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="combo" className="text-xs">Combo / Kit (Serviços + Produtos)</SelectItem>
                            <SelectItem value="credits" className="text-xs">Pacote de Sessões / Aulas</SelectItem>
                            <SelectItem value="subscription" className="text-xs">Clube de Assinatura Mensal</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Serviço Principal (opcional)</Label>
                        <Select
                          value={editingPkg.service_id || "none"}
                          onValueChange={(val) =>
                            setEditingPkg({ ...editingPkg, service_id: val === "none" ? null : val })
                          }
                        >
                          <SelectTrigger className="rounded-lg h-11 min-h-11 text-xs">
                            <SelectValue placeholder="Selecione o serviço..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none" className="text-xs">Combo Multi-Item / Sem vínculo único</SelectItem>
                            {services.map((s: any) => (
                              <SelectItem key={s.id} value={s.id} className="text-xs">
                                {s.title} ({s.duration_minutes} min)
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">Título do Pacote / Combo *</Label>
                      <Input
                        placeholder="ex: Combo Corte + Barba + Pomada, Clube Mensal Beleza"
                        value={editingPkg.title || ""}
                        onChange={(e) => setEditingPkg({ ...editingPkg, title: e.target.value })}
                        className="rounded-lg h-11 min-h-11 text-xs"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">Descrição Completa & Benefícios</Label>
                      <Textarea
                        rows={3}
                        placeholder="Descreva tudo o que está incluso, regras de uso e diferenciais..."
                        value={editingPkg.description || ""}
                        onChange={(e) => setEditingPkg({ ...editingPkg, description: e.target.value })}
                        className="rounded-lg text-xs"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold flex items-center gap-2">
                        <ImagePlus className="size-3.5" /> Fotos do Combo (1ª foto é a capa)
                      </Label>
                      <MediaUploader
                        accept="image"
                        maxFiles={6}
                        folder="packages"
                        value={[
                          ...(editingPkg.cover_image_url ? [editingPkg.cover_image_url] : []),
                          ...((editingPkg.gallery_urls || []).filter((u: string) => u !== editingPkg.cover_image_url)),
                        ]}
                        onChange={(urls) =>
                          setEditingPkg({
                            ...editingPkg,
                            cover_image_url: urls[0] || null,
                            gallery_urls: urls,
                          })
                        }
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">Vídeo de Divulgação (MP4/WebM opcional)</Label>
                      <MediaUploader
                        accept="video"
                        maxFiles={1}
                        folder="packages"
                        value={editingPkg.video_url ? [editingPkg.video_url] : []}
                        onChange={(urls) =>
                          setEditingPkg({ ...editingPkg, video_url: urls[0] || null })
                        }
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Créditos / Sessões *</Label>
                        <NumericField
                          min={1}
                          fallbackValue={1}
                          value={editingPkg.total_credits ?? 1}
                          onChange={(val) => setEditingPkg({ ...editingPkg, total_credits: val })}
                          className="rounded-lg h-11 min-h-11 text-xs font-mono"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Preço Original (De)</Label>
                        <CurrencyField
                          value={editingPkg.original_price_cents || 0}
                          onChange={(cents) => setEditingPkg({ ...editingPkg, original_price_cents: cents })}
                          className="rounded-lg h-11 min-h-11 text-xs font-mono"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Preço no Combo (Por) *</Label>
                        <CurrencyField
                          value={editingPkg.price_cents || 0}
                          onChange={(cents) => setEditingPkg({ ...editingPkg, price_cents: cents })}
                          className="rounded-lg h-11 min-h-11 text-xs font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Validade (dias corridos) *</Label>
                        <NumericField
                          min={1}
                          fallbackValue={30}
                          value={editingPkg.validity_days ?? 30}
                          onChange={(val) => setEditingPkg({ ...editingPkg, validity_days: val })}
                          className="rounded-lg h-11 min-h-11 text-xs font-mono"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs font-semibold">Remarcações por Aula</Label>
                        <NumericField
                          min={0}
                          fallbackValue={0}
                          value={editingPkg.max_reschedules_per_credit ?? 2}
                          onChange={(val) =>
                            setEditingPkg({
                              ...editingPkg,
                              max_reschedules_per_credit: val,
                            })
                          }
                          className="rounded-lg h-11 min-h-11 text-xs font-mono"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">Diferenciais / Destaques (1 por linha)</Label>
                      <Textarea
                        rows={3}
                        placeholder="Ex:&#10;Atendimento prioritário&#10;Inclui kit pós-procedimento&#10;Reagendamento grátis"
                        value={Array.isArray(editingPkg.highlights) ? editingPkg.highlights.join("\n") : ""}
                        onChange={(e) =>
                          setEditingPkg({
                            ...editingPkg,
                            highlights: e.target.value
                              .split("\n")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        className="rounded-lg text-xs"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs font-semibold">Regras de Utilização & Agendamento</Label>
                      <Textarea
                        rows={2}
                        placeholder="Ex: Válido de terça a sábado. Cancelamento sem taxa até 12h antes."
                        value={editingPkg.rules_summary || ""}
                        onChange={(e) => setEditingPkg({ ...editingPkg, rules_summary: e.target.value })}
                        className="rounded-lg text-xs"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold">Perguntas Frequentes (FAQ)</Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const next = [
                              ...(Array.isArray(editingPkg.faq_items) ? editingPkg.faq_items : []),
                              { question: "", answer: "" },
                            ];
                            setEditingPkg({ ...editingPkg, faq_items: next });
                          }}
                          className="h-11 min-h-11 text-xs font-semibold"
                        >
                          <Plus className="size-3.5 mr-1" /> Adicionar FAQ
                        </Button>
                      </div>
                      {(Array.isArray(editingPkg.faq_items) ? editingPkg.faq_items : []).map((faq: any, fIdx: number) => (
                        <div key={fIdx} className="p-3 rounded-lg border border-border/60 bg-muted/20 space-y-2">
                          <div className="flex items-center gap-2">
                            <Input
                              placeholder="Pergunta"
                              value={faq.question || ""}
                              onChange={(e) => {
                                const next = [...(editingPkg.faq_items || [])];
                                next[fIdx] = { ...next[fIdx], question: e.target.value };
                                setEditingPkg({ ...editingPkg, faq_items: next });
                              }}
                              className="h-11 min-h-11 text-xs flex-1"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              onClick={() => {
                                const next = (editingPkg.faq_items || []).filter((_: any, i: number) => i !== fIdx);
                                setEditingPkg({ ...editingPkg, faq_items: next });
                              }}
                              className="h-11 min-h-11 px-2 text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                          <Textarea
                            rows={2}
                            placeholder="Resposta"
                            value={faq.answer || ""}
                            onChange={(e) => {
                              const next = [...(editingPkg.faq_items || [])];
                              next[fIdx] = { ...next[fIdx], answer: e.target.value };
                              setEditingPkg({ ...editingPkg, faq_items: next });
                            }}
                            className="text-xs"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 flex items-center justify-between border-t border-border/40">
                      <div>
                        <span className="text-xs font-semibold block text-foreground">Pacote Ativo</span>
                        <span className="text-2xs text-muted-foreground block">
                          Visível para compra na vitrine pública e página /pacotes
                        </span>
                      </div>
                      <Switch
                        checked={editingPkg.is_active}
                        onCheckedChange={(checked) => setEditingPkg({ ...editingPkg, is_active: checked })}
                      />
                    </div>
                  </div>
                )}

                {editorTab === "itens" && (
                  <div className="space-y-4 py-1">
                    <div className="p-4 rounded-xl border border-border/60 bg-muted/30 space-y-3">
                      <Label className="text-xs font-bold block">Adicionar Serviço ou Produto ao Combo</Label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Select
                          value={newItemType}
                          onValueChange={(val: "service" | "product") => {
                            setNewItemType(val);
                            setNewItemRefId("");
                          }}
                        >
                          <SelectTrigger className="h-11 min-h-11 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="service" className="text-xs">Serviço da Agenda</SelectItem>
                            <SelectItem value="product" className="text-xs">Produto do Catálogo</SelectItem>
                          </SelectContent>
                        </Select>

                        <Select value={newItemRefId} onValueChange={setNewItemRefId}>
                          <SelectTrigger className="h-11 min-h-11 text-xs sm:col-span-2">
                            <SelectValue placeholder={newItemType === "service" ? "Escolha um serviço..." : "Escolha um produto..."} />
                          </SelectTrigger>
                          <SelectContent>
                            {(newItemType === "service" ? services : storeProducts).map((ref: any) => (
                              <SelectItem key={ref.id} value={ref.id} className="text-xs">
                                {ref.title || ref.name} ({formatMoney(ref.price_cents || 0)})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        disabled={!newItemRefId}
                        onClick={() => {
                          const list = newItemType === "service" ? services : storeProducts;
                          const found = list.find((x: any) => x.id === newItemRefId);
                          if (!found) return;
                          const orig = Number(found.price_cents || 0);
                          const newItem = {
                            item_type: newItemType,
                            service_id: newItemType === "service" ? found.id : null,
                            product_id: newItemType === "product" ? found.id : null,
                            custom_title: found.title || found.name,
                            custom_image_url:
                              found.image_url || (Array.isArray(found.images) ? found.images[0] : null) || null,
                            quantity: 1,
                            original_price_cents: orig,
                            combo_price_cents: orig,
                            sort_order: (editingPkg.items || []).length,
                          };
                          const updatedItems = [...(editingPkg.items || []), newItem];
                          const sumOrig = updatedItems.reduce(
                            (acc: number, it: any) => acc + Number(it.original_price_cents || 0) * Number(it.quantity || 1),
                            0,
                          );
                          setEditingPkg({
                            ...editingPkg,
                            items: updatedItems,
                            original_price_cents: sumOrig,
                          });
                          setNewItemRefId("");
                        }}
                        className="h-11 min-h-11 w-full text-xs font-bold"
                      >
                        <Plus className="size-4 mr-2" /> Incluir Item no Combo
                      </Button>
                    </div>

                    {(editingPkg.items || []).length === 0 ? (
                      <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                        Nenhum item composto adicionado ainda. Adicione serviços e/ou produtos para exibir cards lado a lado na página do combo.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {(editingPkg.items || []).map((item: any, idx: number) => (
                          <div key={idx} className="p-3 rounded-xl border border-border/60 bg-background space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <Badge variant="outline" className="text-2xs font-mono shrink-0">
                                  {item.item_type === "product" ? "Produto" : "Serviço"}
                                </Badge>
                                <span className="text-xs font-bold truncate">{item.custom_title}</span>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  const next = (editingPkg.items || []).filter((_: any, i: number) => i !== idx);
                                  setEditingPkg({ ...editingPkg, items: next });
                                }}
                                className="h-11 min-h-11 px-2 text-destructive"
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <Label className="text-2xs text-muted-foreground">Qtd</Label>
                                <NumericField
                                  min={1}
                                  fallbackValue={1}
                                  value={item.quantity ?? 1}
                                  onChange={(val) => {
                                    const next = [...editingPkg.items];
                                    next[idx] = { ...next[idx], quantity: val };
                                    setEditingPkg({ ...editingPkg, items: next });
                                  }}
                                  className="h-11 min-h-11 text-xs font-mono"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-2xs text-muted-foreground">Original (un)</Label>
                                <CurrencyField
                                  value={item.original_price_cents || 0}
                                  onChange={(cents) => {
                                    const next = [...editingPkg.items];
                                    next[idx] = { ...next[idx], original_price_cents: cents };
                                    setEditingPkg({ ...editingPkg, items: next });
                                  }}
                                  className="h-11 min-h-11 text-xs font-mono"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-2xs text-muted-foreground">No Combo (un)</Label>
                                <CurrencyField
                                  value={item.combo_price_cents || 0}
                                  onChange={(cents) => {
                                    const next = [...editingPkg.items];
                                    next[idx] = { ...next[idx], combo_price_cents: cents };
                                    setEditingPkg({ ...editingPkg, items: next });
                                  }}
                                  className="h-11 min-h-11 text-xs font-mono"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {editorTab === "personalizacao" && (
                  <div className="space-y-4 py-1">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold block">Grupos de Personalização</span>
                        <span className="text-2xs text-muted-foreground">
                          Permita que o cliente escolha variações ou adicionais do combo.
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          const next = [
                            ...(editingPkg.customization_groups || []),
                            {
                              id: `grp-${Date.now()}`,
                              title: "Escolha uma opção",
                              required: false,
                              max_select: 1,
                              options: [{ id: `opt-${Date.now()}`, label: "Padrão", price_delta_cents: 0 }],
                            },
                          ];
                          setEditingPkg({ ...editingPkg, customization_groups: next });
                        }}
                        className="h-11 min-h-11 text-xs font-bold"
                      >
                        <Plus className="size-4 mr-1" /> Novo Grupo
                      </Button>
                    </div>

                    {(editingPkg.customization_groups || []).map((grp: any, gIdx: number) => (
                      <div key={grp.id} className="p-4 rounded-xl border border-border/60 bg-muted/20 space-y-3">
                        <div className="flex items-center gap-2">
                          <Input
                            value={grp.title}
                            onChange={(e) => {
                              const next = [...editingPkg.customization_groups];
                              next[gIdx] = { ...next[gIdx], title: e.target.value };
                              setEditingPkg({ ...editingPkg, customization_groups: next });
                            }}
                            placeholder="Título do grupo (ex: Acabamento)"
                            className="h-11 min-h-11 text-xs font-semibold flex-1"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                              const next = editingPkg.customization_groups.filter((_: any, i: number) => i !== gIdx);
                              setEditingPkg({ ...editingPkg, customization_groups: next });
                            }}
                            className="h-11 min-h-11 px-3 text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>

                        <div className="space-y-2">
                          {(grp.options || []).map((opt: any, oIdx: number) => (
                            <div key={opt.id} className="flex items-center gap-2">
                              <Input
                                value={opt.label}
                                onChange={(e) => {
                                  const next = [...editingPkg.customization_groups];
                                  const opts = [...next[gIdx].options];
                                  opts[oIdx] = { ...opts[oIdx], label: e.target.value };
                                  next[gIdx] = { ...next[gIdx], options: opts };
                                  setEditingPkg({ ...editingPkg, customization_groups: next });
                                }}
                                placeholder="Opção"
                                className="h-11 min-h-11 text-xs flex-1"
                              />
                              <CurrencyField
                                value={opt.price_delta_cents || 0}
                                onChange={(cents) => {
                                  const next = [...editingPkg.customization_groups];
                                  const opts = [...next[gIdx].options];
                                  opts[oIdx] = { ...opts[oIdx], price_delta_cents: cents };
                                  next[gIdx] = { ...next[gIdx], options: opts };
                                  setEditingPkg({ ...editingPkg, customization_groups: next });
                                }}
                                className="h-11 min-h-11 w-32 text-xs font-mono"
                              />
                            </div>
                          ))}
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              const next = [...editingPkg.customization_groups];
                              next[gIdx] = {
                                ...next[gIdx],
                                options: [
                                  ...(next[gIdx].options || []),
                                  { id: `opt-${Date.now()}`, label: "Nova opção", price_delta_cents: 0 },
                                ],
                              };
                              setEditingPkg({ ...editingPkg, customization_groups: next });
                            }}
                            className="h-11 min-h-11 text-xs font-semibold"
                          >
                            <Plus className="size-3.5 mr-1" /> Adicionar Opção
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {editorTab === "pagamento" && (
                  <div className="space-y-5 py-1">
                    <div className="space-y-2">
                      <Label className="text-xs font-bold block">Formas de Pagamento Aceitas</Label>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: "pix", label: "Pix Instantâneo" },
                          { id: "credit_card", label: "Cartão de Crédito" },
                          { id: "cash", label: "Pagar na Loja" },
                          { id: "carne", label: "Carnê da Loja" },
                        ].map((pm) => {
                          const enabled = (editingPkg.allowed_payment_methods || []).includes(pm.id);
                          return (
                            <button
                              key={pm.id}
                              type="button"
                              onClick={() => {
                                const cur: string[] = editingPkg.allowed_payment_methods || [];
                                const next = enabled ? cur.filter((x) => x !== pm.id) : [...cur, pm.id];
                                setEditingPkg({
                                  ...editingPkg,
                                  allowed_payment_methods: next.length > 0 ? next : ["pix"],
                                });
                              }}
                              className={`h-11 min-h-11 px-3 rounded-lg border text-xs font-bold flex items-center gap-2 transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
                                enabled
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-border bg-background text-muted-foreground"
                              }`}
                            >
                              <CreditCard className="size-4" />
                              <span>{pm.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-border/60 bg-muted/20 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-xs font-bold block text-foreground">
                            Permitir Assinatura Mensal / Recorrente
                          </span>
                          <span className="text-2xs text-muted-foreground block">
                            Cliente renova créditos automaticamente conforme o ciclo escolhido.
                          </span>
                        </div>
                        <Switch
                          checked={Boolean(editingPkg.allow_subscription)}
                          onCheckedChange={(checked) =>
                            setEditingPkg({
                              ...editingPkg,
                              allow_subscription: checked,
                              is_recurring: checked,
                            })
                          }
                        />
                      </div>

                      {editingPkg.allow_subscription && (
                        <div className="space-y-2">
                          <Label className="text-xs font-semibold">Ciclo de Cobrança da Assinatura</Label>
                          <Select
                            value={editingPkg.subscription_billing_cycle || "monthly"}
                            onValueChange={(val) =>
                              setEditingPkg({
                                ...editingPkg,
                                subscription_billing_cycle: val,
                                recurrence_interval:
                                  val === "weekly" || val === "biweekly" || val === "monthly" ? val : "monthly",
                              })
                            }
                          >
                            <SelectTrigger className="h-11 min-h-11 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="weekly" className="text-xs">Semanal</SelectItem>
                              <SelectItem value="biweekly" className="text-xs">Quinzenal</SelectItem>
                              <SelectItem value="monthly" className="text-xs">Mensal</SelectItem>
                              <SelectItem value="quarterly" className="text-xs">Trimestral</SelectItem>
                              <SelectItem value="yearly" className="text-xs">Anual</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="p-4 border-t border-border/60 flex items-center justify-end gap-2 bg-muted/20">
            <Button
              variant="outline"
              onClick={() => setIsOpen(false)}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold border-border cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              disabled={saveMutation.isPending || !editingPkg?.title}
              onClick={() => saveMutation.mutate(editingPkg)}
              className="h-11 min-h-11 px-6 rounded-lg text-xs font-bold bg-foreground text-background hover:bg-foreground/90 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
            >
              {saveMutation.isPending ? "Salvando..." : "Salvar Pacote / Combo"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* ── Dialog de Ajuste Manual de Crédito (Auditoria Ledger) ── */}
      <Dialog open={!!adjustModalPass} onOpenChange={(open) => !open && setAdjustModalPass(null)}>
        <DialogContent className="sm:max-w-md sm:rounded-xl p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Ajustar Saldo de Créditos
            </DialogTitle>
          </DialogHeader>

          {adjustModalPass && (
            <div className="space-y-4 py-2 text-xs">
              <div className="p-3 rounded-lg bg-muted/40 border border-border/40 space-y-1">
                <span className="text-muted-foreground block">Cliente:</span>
                <span className="font-bold text-foreground text-sm block">
                  {adjustModalPass.profiles?.full_name || "Cliente"}
                </span>
                <span className="text-2xs text-muted-foreground font-mono block">
                  Saldo atual: {adjustModalPass.remaining_credits} de {adjustModalPass.total_credits}
                </span>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Créditos a Adicionar ou Deduzir (+ / -) *</Label>
                <Input
                  type="number"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(parseInt(e.target.value) || 0)}
                  className="h-11 min-h-11 rounded-lg text-xs font-mono font-bold"
                />
                <span className="text-2xs text-muted-foreground block">
                  Ex: +1 para cortesia/bonificação, -1 para dedução de sessão realizada fora da agenda.
                </span>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Justificativa Auditada *</Label>
                <Input
                  placeholder="ex: Cortesia por atraso de instrutor, reposição de aula"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="h-11 min-h-11 rounded-lg text-xs"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 pt-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setAdjustModalPass(null)}
              className="h-11 min-h-11 rounded-lg text-xs font-bold border-border cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              disabled={adjustMutation.isPending || adjustDelta === 0 || adjustReason.trim().length < 3}
              onClick={() => adjustMutation.mutate()}
              className="h-11 min-h-11 rounded-lg text-xs font-bold bg-foreground text-background hover:bg-foreground/90 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
            >
              {adjustMutation.isPending ? "Ajustando..." : "Confirmar Ajuste"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
