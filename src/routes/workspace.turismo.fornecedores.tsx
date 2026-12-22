import { createFileRoute } from '@tanstack/react-router';
import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, Phone, Mail, Percent, MapPin, Layers, Globe, SlidersHorizontal, Loader2, ShieldCheck, List, LayoutGrid } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CurrencyField } from '@/components/ui/currency-field';
import { Input } from '@/components/ui/input';
import { NumericField } from '@/components/ui/numeric-field';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { WorkspaceCanonicalToolbar } from '@/components/workspace/workspace-canonical-toolbar';
import { WorkspaceDashboardSheet, type MetricCardItem } from '@/components/workspace/workspace-dashboard-sheet';
import { toast } from 'sonner';
import { CrudActionsMenu } from '@/components/ui/crud-actions-menu';
import { ensureWorkspaceStoreSettings } from '@/lib/workspace-route-cache';
import { notifyOnboardingProgressUpdated } from '@/lib/onboarding-sync';
import {
  listTravelSuppliers,
  createTravelSupplier,
  updateTravelSupplier,
  deleteTravelSupplier,
  getAgencyDefaultChannelMarkupsFn,
  saveAgencyDefaultChannelMarkupsFn,
  getTravelCommercialPolicyFn,
  saveTravelCommercialPolicyFn,
  getTravelDiscountAuditFn,
  type AgencyDefaultChannelMarkupsDTO,
  type TravelCommercialPolicyDTO,
} from '@/services/travel-suppliers.functions';
import { formatMoney } from '@/lib/money';
import { SUPPLIER_KIND_LABELS, type TravelSupplierDTO } from '@/types/travel-suppliers';
import { NewSupplierWizard } from '@/components/tourism/suppliers/new-supplier-wizard';
import { InfotravelIntegrationPanel } from '@/components/admin/infotravel-integration-panel';
import { NicheOperationalGuard } from '@/components/workspace/niche-operational-guard';

export const Route = createFileRoute('/workspace/turismo/fornecedores')({
 head: () => ({ meta: [{ title: 'Fornecedores & Tarifários de DMCs | Workspace' }] }),
 loader: async ({ context }) => {
   try {
 const store = await ensureWorkspaceStoreSettings((context as any)?.queryClient);
 return { store };
   } catch (err) {
     console.error("[loader:workspace.turismo.fornecedores] Unhandled loader error:", err);
     return { store: null };
   }
 },
 component: () => (
   <NicheOperationalGuard
     targetNiche="tourism"
     toolTitle="Fornecedores & Operadoras"
     toolDescription="O hub de operadoras, tarifários de DMCs e integração InfoTravel é exclusivo para agências de turismo."
   >
     <WorkspaceSuppliersPage />
   </NicheOperationalGuard>
 ),
});

function WorkspaceSuppliersPage() {
 const { store } = ((Route.useLoaderData?.() as any) || {});
 const storeId = store?.id || '';
 const queryClient = useQueryClient();

 const [search, setSearch] = useState('');
 const [selectedKind, setSelectedKind] = useState('all');
 const [viewMode, setViewMode] = useState<'list' | 'grid'>(() => {
   if (typeof window !== 'undefined') {
     const saved = window.localStorage.getItem('waesy.fornecedores.viewMode');
     if (saved === 'list' || saved === 'grid') return saved;
   }
   return 'list';
 });
 useEffect(() => {
   if (typeof window !== 'undefined') {
     window.localStorage.setItem('waesy.fornecedores.viewMode', viewMode);
   }
 }, [viewMode]);
 const [wizardOpen, setWizardOpen] = useState(false);
 const [editingSupplier, setEditingSupplier] = useState<TravelSupplierDTO | null>(null);
 const [defaultPolicyOpen, setDefaultPolicyOpen] = useState(false);
 const [policyForm, setPolicyForm] = useState<AgencyDefaultChannelMarkupsDTO>({
   app_markup_percent: 12,
   agency_markup_percent: 14,
   corporate_markup_percent: 8,
   fare_pricing_mode: 'net',
   over_markup_percent: 0,
 });
 const [commercialPolicyOpen, setCommercialPolicyOpen] = useState(false);
 const [isMetricsOpen, setIsMetricsOpen] = useState(false);
 const [commercialPolicyForm, setCommercialPolicyForm] = useState<TravelCommercialPolicyDTO>({
   consultant_max_discount_pct: 3,
   manager_max_discount_pct: 8,
   min_agency_margin_pct: 5,
   min_agency_margin_cents: 10000,
   require_discount_reason: true,
   allow_pix_supplier_subsidy_without_approval: true,
 });

 const { data: suppliers = [], refetch, isLoading } = useQuery({
 queryKey: ['travel-suppliers', storeId, selectedKind],
 queryFn: () => listTravelSuppliers({ data: { store_id: storeId, kind: selectedKind } }),
 });

 const {
   data: agencyDefaultPolicy,
   isLoading: isDefaultPolicyLoading,
   isPending: isDefaultPolicyPending,
 } = useQuery({
   queryKey: ['travel-agency-default-channel-markups', storeId],
   queryFn: () => getAgencyDefaultChannelMarkupsFn({ data: storeId ? { store_id: storeId } : undefined }),
   enabled: Boolean(storeId),
 });
 const isPolicyLoading = Boolean(storeId) && (isDefaultPolicyLoading || isDefaultPolicyPending);

 const { data: commercialPolicy } = useQuery({
   queryKey: ['travel-commercial-policy', storeId],
   queryFn: () => getTravelCommercialPolicyFn({ data: storeId ? { store_id: storeId } : undefined }),
   enabled: Boolean(storeId),
 });

 const { data: discountAudit } = useQuery({
   queryKey: ['travel-discount-audit', storeId],
   queryFn: () => getTravelDiscountAuditFn({ data: storeId ? { store_id: storeId } : undefined }),
   enabled: Boolean(storeId) && isMetricsOpen,
 });

 const saveCommercialPolicyMutation = useMutation({
   mutationFn: (payload: TravelCommercialPolicyDTO) =>
     saveTravelCommercialPolicyFn({
       data: {
         store_id: storeId || undefined,
         ...payload,
       },
     }),
   onSuccess: () => {
     toast.success('Política comercial e alçadas de desconto atualizadas.');
     queryClient.invalidateQueries({ queryKey: ['travel-commercial-policy', storeId] });
     setCommercialPolicyOpen(false);
   },
   onError: (err: any) => {
     toast.error(err?.message || 'Erro ao salvar política comercial.');
   },
 });

 const savePolicyMutation = useMutation({
   mutationFn: (payload: AgencyDefaultChannelMarkupsDTO) =>
     saveAgencyDefaultChannelMarkupsFn({
       data: {
         store_id: storeId || undefined,
         ...payload,
       },
     }),
   onSuccess: () => {
     toast.success('Política padrão de markup por canal atualizada.');
     queryClient.invalidateQueries({ queryKey: ['travel-agency-default-channel-markups', storeId] });
     setDefaultPolicyOpen(false);
   },
   onError: (err: any) => {
     toast.error(err?.message || 'Erro ao salvar política padrão.');
   },
 });

 const openDefaultPolicyModal = () => {
   setPolicyForm(
     agencyDefaultPolicy || {
       app_markup_percent: 12,
       agency_markup_percent: 14,
       corporate_markup_percent: 8,
       fare_pricing_mode: 'net',
     },
   );
   setDefaultPolicyOpen(true);
 };

 const filtered = suppliers.filter(
 (s) =>
 s.name.toLowerCase().includes(search.toLowerCase()) ||
 (s.legal_name && s.legal_name.toLowerCase().includes(search.toLowerCase())) ||
 (s.city && s.city.toLowerCase().includes(search.toLowerCase()))
 );

 const handleDuplicate = async (s: TravelSupplierDTO) => {
 try {
 await createTravelSupplier({
   data: {
     store_id: storeId,
     name: `${s.name} (Cópia)`,
     legal_name: s.legal_name || null,
     kind: s.kind,
     document: s.document || null,
     commission_rate: s.commission_rate ?? 0,
     commission_enabled: s.commission_enabled !== false,
     over_enabled: s.over_enabled !== false,
     auto_sync_financials_enabled: s.auto_sync_financials_enabled !== false,
     auto_sync_commissions_enabled: s.auto_sync_commissions_enabled !== false,
     app_markup_percent: s.app_markup_percent ?? null,
     agency_markup_percent: s.agency_markup_percent ?? null,
     corporate_markup_percent: s.corporate_markup_percent ?? null,
     fare_pricing_mode: s.fare_pricing_mode || 'net',
     max_card_installments: s.max_card_installments ?? 1,
     max_boleto_installments: s.max_boleto_installments ?? 1,
     card_interest_free: s.card_interest_free ?? true,
     boleto_requires_downpayment: s.boleto_requires_downpayment ?? false,
     boleto_downpayment_pct: s.boleto_downpayment_pct ?? 0,
     pix_discount_pct: s.pix_discount_pct ?? 0,
     allowed_payment_methods: s.allowed_payment_methods?.length ? s.allowed_payment_methods : ['pix', 'credit_card', 'boleto'],
     payment_terms_template: s.payment_terms_template || null,
     notes: s.notes || null,
     email: s.email || null,
     phone: s.phone || null,
     city: s.city || null,
     state: s.state || null,
     country: s.country || 'Brasil',
   },
 });
 toast.success(`Fornecedor "${s.name}" duplicado!`);
 refetch();
 void notifyOnboardingProgressUpdated(storeId);
 } catch (err: any) {
 toast.error('Erro ao duplicar fornecedor: ' + err?.message);
 }
 };

 const handleQuickToggleSupplier = async (
  s: TravelSupplierDTO,
  patch: Partial<
    Pick<
      TravelSupplierDTO,
      "commission_enabled" | "over_enabled" | "auto_sync_financials_enabled" | "auto_sync_commissions_enabled"
    >
  >,
 ) => {
  try {
    await updateTravelSupplier({
      data: {
        id: s.id,
        patch: {
          ...(patch.commission_enabled !== undefined
            ? { commission_enabled: Boolean(patch.commission_enabled) }
            : {}),
          ...(patch.over_enabled !== undefined
            ? { over_enabled: Boolean(patch.over_enabled) }
            : {}),
          ...(patch.auto_sync_financials_enabled !== undefined
            ? { auto_sync_financials_enabled: Boolean(patch.auto_sync_financials_enabled) }
            : {}),
          ...(patch.auto_sync_commissions_enabled !== undefined
            ? { auto_sync_commissions_enabled: Boolean(patch.auto_sync_commissions_enabled) }
            : {}),
        },
      },
    });
    toast.success(`Política do fornecedor "${s.name}" atualizada.`);
    refetch();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao atualizar fornecedor.');
  }
 };

 const handleDelete = async (id: string, name?: string) => {
 try {
 await deleteTravelSupplier({ data: { id } });
 toast.success(`Fornecedor ${name ? name + " " : ""}removido!`);
 refetch();
 void notifyOnboardingProgressUpdated(storeId);
 } catch (err: any) {
 toast.error('Erro ao remover: ' + err?.message);
 }
 };

  const dashboardMetrics: MetricCardItem[] = useMemo(() => [
    {
      title: "Total Fornecedores",
      value: suppliers.length,
      description: "Operadoras, DMCs e receptivos",
      icon: Building2,
      color: "blue",
    },
    {
      title: "Operadoras e DMCs",
      value: suppliers.filter((s: any) => s.kind === "dmc" || s.kind === "operator").length,
      description: "Parceiros internacionais e consolidadoras",
      icon: Globe,
      color: "amber",
    },
    {
      title: "Receptivos Locais",
      value: suppliers.filter((s: any) => s.kind === "receptive").length,
      description: "Transfers e passeios in-loco",
      icon: MapPin,
      color: "emerald",
    },
    {
      title: "Cias Aéreas e Marítimas",
      value: suppliers.filter((s: any) => s.kind === "airline" || s.kind === "cruise").length,
      description: "Transporte e cruzeiros",
      icon: Layers,
      color: "purple",
    },
    ...(discountAudit
      ? [
          {
            title: "Descontos Aplicados",
            value: formatMoney(discountAudit.total_discount_cents),
            description: `${discountAudit.proposals_with_discount} propostas · Média ${discountAudit.avg_discount_pct}%`,
            icon: Percent,
            color: "amber" as const,
          },
          {
            title: "Absorvido pela Agência",
            value: formatMoney(discountAudit.agency_funded_discount_cents),
            description: `Consultor: ${formatMoney(discountAudit.agent_funded_discount_cents)} · Operadora: ${formatMoney(discountAudit.supplier_funded_discount_cents)}`,
            icon: ShieldCheck,
            color: "blue" as const,
          },
        ]
      : []),
  ], [suppliers, discountAudit]);

  const supplierTabs = useMemo(() => [
    { id: 'all', label: 'Todos', icon: Building2, count: suppliers.length },
    ...Object.entries(SUPPLIER_KIND_LABELS).map(([k, label]) => ({
      id: k,
      label: label.split('/')[0].trim(),
    })),
    { id: 'infotravel_sync', label: 'Sincronização InfoTravel', icon: Globe },
  ], [suppliers]);

  return (
    <div className="px-0 sm:px-6 lg:px-8 py-2 sm:py-6 w-full space-y-6">
      <WorkspaceCanonicalToolbar
        tabs={supplierTabs}
        activeTab={selectedKind}
        onTabChange={(id) => setSelectedKind(id)}
        viewModes={
          selectedKind !== 'infotravel_sync'
            ? [
                { id: 'list', label: 'Lista', icon: List },
                { id: 'grid', label: 'Grade', icon: LayoutGrid },
              ]
            : undefined
        }
        activeViewMode={selectedKind !== 'infotravel_sync' ? viewMode : undefined}
        onViewModeChange={
          selectedKind !== 'infotravel_sync'
            ? (mode) => setViewMode(mode === 'grid' ? 'grid' : 'list')
            : undefined
        }
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar fornecedor por nome, razão social ou cidade..."
        onMetricsClick={() => setIsMetricsOpen(true)}
        primaryAction={{
          label: "Novo Fornecedor",
          icon: Plus,
          onClick: () => {
            setEditingSupplier(null);
            setWizardOpen(true);
          },
        }}
      />

      <WorkspaceDashboardSheet
        title="Fornecedores"
        open={isMetricsOpen}
        onOpenChange={setIsMetricsOpen}
        items={dashboardMetrics}
      />

      {selectedKind === 'infotravel_sync' ? (
        <InfotravelIntegrationPanel />
      ) : (
        <div className="space-y-6">
          {/* Política Padrão da Agência: Markup por Canal (Faixa limpa sem Containeritis DL-31) */}
          <div className="border-y border-border/60 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="font-semibold text-foreground">Markup Padrão</span>
              <span className="text-muted-foreground tabular-nums">
                App Oficial{' '}
                <strong className="text-foreground">
                  {isPolicyLoading ? '—' : `${agencyDefaultPolicy?.app_markup_percent ?? 0}%`}
                </strong>
              </span>
              <span className="text-muted-foreground tabular-nums">
                Agência{' '}
                <strong className="text-foreground">
                  {isPolicyLoading ? '—' : `${agencyDefaultPolicy?.agency_markup_percent ?? 0}%`}
                </strong>
              </span>
              <span className="text-muted-foreground tabular-nums">
                Corporativo{' '}
                <strong className="text-foreground">
                  {isPolicyLoading ? '—' : `${agencyDefaultPolicy?.corporate_markup_percent ?? 0}%`}
                </strong>
              </span>
              <Badge variant="outline" className="text-2xs">
                {isPolicyLoading
                  ? 'Carregando...'
                  : agencyDefaultPolicy?.fare_pricing_mode === 'gross'
                    ? 'Comissão Inclusa (Gross)'
                    : agencyDefaultPolicy?.fare_pricing_mode === 'gross_plus_over'
                      ? `Gross + Over ${agencyDefaultPolicy?.over_markup_percent ?? 0}%`
                      : 'Sobre Tarifa Net'}
              </Badge>
              {commercialPolicy && (
                <span className="text-muted-foreground tabular-nums">
                  Alçada Desconto: <strong className="text-foreground">até {commercialPolicy.consultant_max_discount_pct}%</strong> (Gerente {commercialPolicy.manager_max_discount_pct}%)
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (commercialPolicy) setCommercialPolicyForm(commercialPolicy);
                  setCommercialPolicyOpen(true);
                }}
                className="h-11 min-h-11 px-3 text-xs font-semibold gap-2"
              >
                <ShieldCheck className="size-4" />
                <span>Políticas Comerciais</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={openDefaultPolicyModal}
                className="h-11 min-h-11 px-3 text-xs font-semibold gap-2"
              >
                <SlidersHorizontal className="size-4" />
                <span>Editar Markups Padrão</span>
              </Button>
            </div>
          </div>

          {isLoading ? (
            <div className="py-12 text-center text-xs text-muted-foreground">Carregando fornecedores...</div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center rounded-lg border border-dashed border-border space-y-3">
              <Building2 className="size-8 text-muted-foreground mx-auto" />
              <p className="text-xs font-bold text-foreground">Nenhum fornecedor encontrado</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditingSupplier(null);
                  setWizardOpen(true);
                }}
                className="rounded-lg h-11 min-h-11 px-4"
              >
                Cadastrar Fornecedor
              </Button>
            </div>
          ) : viewMode === 'list' ? (
            <div className="rounded-2xl border border-border/70 bg-card overflow-hidden">
              <div className="overflow-x-auto scroll-area-carousel native-scroll">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead>Fornecedor</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Comissão</TableHead>
                      <TableHead>Markups (App / Ag. / Corp.)</TableHead>
                      <TableHead>Contato</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((s) => {
                      const appVal = s.app_markup_percent ?? agencyDefaultPolicy?.app_markup_percent;
                      const agencyVal = s.agency_markup_percent ?? agencyDefaultPolicy?.agency_markup_percent;
                      const corpVal = s.corporate_markup_percent ?? agencyDefaultPolicy?.corporate_markup_percent;
                      const effApp = appVal ?? (isPolicyLoading ? null : 0);
                      const effAgency = agencyVal ?? (isPolicyLoading ? null : 0);
                      const effCorp = corpVal ?? (isPolicyLoading ? null : 0);
                      const isGross = (s.fare_pricing_mode || agencyDefaultPolicy?.fare_pricing_mode) === 'gross';
                      return (
                        <TableRow key={s.id} className="hover:bg-muted/30 transition-colors">
                          <TableCell className="align-middle py-3">
                            <div className="space-y-1">
                              <div className="font-semibold text-sm text-foreground">{s.name}</div>
                              {s.city && (
                                <div className="text-xs text-muted-foreground">
                                  {s.city}{s.state ? `/${s.state}` : ''}
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="align-middle">
                            <Badge variant="outline" className="text-xs">
                              {SUPPLIER_KIND_LABELS[s.kind as keyof typeof SUPPLIER_KIND_LABELS] || s.kind}
                            </Badge>
                          </TableCell>
                          <TableCell className="align-middle font-mono tabular-nums text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex items-center gap-2">
                                <Switch
                                  aria-label={`Ativar comissão do fornecedor ${s.name}`}
                                  checked={s.commission_enabled !== false}
                                  onCheckedChange={(checked) =>
                                    void handleQuickToggleSupplier(s, { commission_enabled: checked })
                                  }
                                />
                                {s.commission_enabled === false ? (
                                  <Badge variant="outline" className="text-2xs text-muted-foreground font-sans">
                                    Comissão Off
                                  </Badge>
                                ) : (
                                  <span>
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                                      {s.commission_rate}%
                                    </span>{' '}
                                    <span className="text-muted-foreground">({isGross ? 'Gross' : 'Net'})</span>
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 border-l border-border/50 pl-2">
                                <Switch
                                  aria-label={`Ativar sincronização API do fornecedor ${s.name}`}
                                  checked={s.auto_sync_financials_enabled !== false}
                                  onCheckedChange={(checked) =>
                                    void handleQuickToggleSupplier(s, {
                                      auto_sync_financials_enabled: checked,
                                      auto_sync_commissions_enabled: checked,
                                    })
                                  }
                                />
                                <span className="text-2xs text-muted-foreground font-sans">
                                  {s.auto_sync_financials_enabled === false ? 'Sync Off' : 'Sync API'}
                                </span>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="align-middle font-mono tabular-nums text-xs text-foreground">
                            {isGross
                              ? 'Incluso'
                              : `${effApp === null ? '—' : `${effApp}%`} / ${effAgency === null ? '—' : `${effAgency}%`} / ${effCorp === null ? '—' : `${effCorp}%`}`}
                          </TableCell>
                          <TableCell className="align-middle text-xs text-muted-foreground font-mono">
                            {s.phone || s.email || '—'}
                          </TableCell>
                          <TableCell className="align-middle text-right">
                            <CrudActionsMenu
                              entityName="Fornecedor"
                              onEdit={() => {
                                setEditingSupplier(s);
                                setWizardOpen(true);
                              }}
                              onDuplicate={() => handleDuplicate(s)}
                              onDelete={() => handleDelete(s.id, s.name)}
                              deleteConfirmTitle={`Excluir fornecedor "${s.name}"?`}
                              deleteConfirmDescription="Esta ação removerá permanentemente o fornecedor cadastrado e seus dados de comissionamento."
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((s) => {
                const appVal = s.app_markup_percent ?? agencyDefaultPolicy?.app_markup_percent;
                const agencyVal = s.agency_markup_percent ?? agencyDefaultPolicy?.agency_markup_percent;
                const corpVal = s.corporate_markup_percent ?? agencyDefaultPolicy?.corporate_markup_percent;
                const effApp = appVal ?? (isPolicyLoading ? null : 0);
                const effAgency = agencyVal ?? (isPolicyLoading ? null : 0);
                const effCorp = corpVal ?? (isPolicyLoading ? null : 0);
                const isGross = (s.fare_pricing_mode || agencyDefaultPolicy?.fare_pricing_mode) === 'gross';
                return (
                  <div
                    key={s.id}
                    className="p-5 rounded-xl bg-card border border-border hover:border-primary/40 transition-colors duration-200 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <h3 className="text-sm font-bold text-foreground leading-tight">{s.name}</h3>
                          {s.legal_name && (
                            <p className="text-xs text-muted-foreground truncate max-w-56">{s.legal_name}</p>
                          )}
                        </div>
                        <Badge variant="outline" className="text-xs uppercase font-mono shrink-0">
                          {SUPPLIER_KIND_LABELS[s.kind]?.split('/')[0] || s.kind}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {s.commission_enabled === false ? (
                          <Badge variant="outline" className="text-2xs text-muted-foreground">
                            Comissão Desativada
                          </Badge>
                        ) : (
                          <span className="px-2 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-2xs flex items-center gap-1 tabular-nums">
                            <Percent className="size-3" /> {s.commission_rate}% Com.
                          </span>
                        )}
                        <Badge variant="secondary" className="text-2xs tabular-nums">
                          {isGross ? 'Gross' : 'Net'}
                        </Badge>
                        {s.auto_sync_financials_enabled === false && (
                          <Badge variant="outline" className="text-2xs text-muted-foreground">
                            Sync Manual
                          </Badge>
                        )}
                        {s.city && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <MapPin className="size-3" /> {s.city}
                            {s.state ? '/' + s.state : ''}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-border/50 text-xs tabular-nums">
                        <div>
                          <span className="text-2xs text-muted-foreground block">App Oficial</span>
                          <span className="font-semibold text-foreground">
                            {isGross ? 'Incluso' : effApp === null ? '—' : `${effApp}%`}
                          </span>
                        </div>
                        <div>
                          <span className="text-2xs text-muted-foreground block">Agência</span>
                          <span className="font-semibold text-foreground">
                            {isGross ? 'Incluso' : effAgency === null ? '—' : `${effAgency}%`}
                          </span>
                        </div>
                        <div>
                          <span className="text-2xs text-muted-foreground block">Corporativo</span>
                          <span className="font-semibold text-foreground">
                            {isGross ? 'Incluso' : effCorp === null ? '—' : `${effCorp}%`}
                          </span>
                        </div>
                      </div>

                      {s.notes && (
                        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                          {s.notes}
                        </p>
                      )}
                    </div>

                    <div className="border-t border-border/60 pt-3 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        {s.phone && (
                          <a
                            href={`tel:${s.phone}`}
                            className="inline-flex items-center justify-center size-11 rounded-lg hover:bg-muted text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            title={s.phone}
                            aria-label={`Ligar para ${s.name}`}
                          >
                            <Phone className="size-4" />
                          </a>
                        )}
                        {s.email && (
                          <a
                            href={`mailto:${s.email}`}
                            className="inline-flex items-center justify-center size-11 rounded-lg hover:bg-muted text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            title={s.email}
                            aria-label={`Enviar e-mail para ${s.name}`}
                          >
                            <Mail className="size-4" />
                          </a>
                        )}
                      </div>

                      <CrudActionsMenu
                        entityName="Fornecedor"
                        onEdit={() => {
                          setEditingSupplier(s);
                          setWizardOpen(true);
                        }}
                        onDuplicate={() => handleDuplicate(s)}
                        onDelete={() => handleDelete(s.id, s.name)}
                        deleteConfirmTitle={`Excluir fornecedor "${s.name}"?`}
                        deleteConfirmDescription="Esta ação removerá permanentemente o fornecedor cadastrado e seus dados de comissionamento."
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Política Padrão de Markup por Canal da Agência */}
      <Dialog open={defaultPolicyOpen} onOpenChange={setDefaultPolicyOpen}>
        <DialogContent className="sm:max-w-md p-6 space-y-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Markups Padrão por Canal
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Regime Tarifário Padrão</Label>
              <select
                value={policyForm.fare_pricing_mode}
                onChange={(e) =>
                  setPolicyForm((prev) => ({
                    ...prev,
                    fare_pricing_mode: e.target.value as 'net' | 'gross' | 'gross_plus_over',
                  }))
                }
                className="w-full h-11 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="net">Sobre Tarifa Net (aplica markup por canal)</option>
                <option value="gross">Comissão Inclusa / Gross (não soma markup)</option>
                <option value="gross_plus_over">Gross + Over (preserva comissão e soma Over)</option>
              </select>
            </div>

            {policyForm.fare_pricing_mode === 'gross_plus_over' && (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Over Padrão sobre Gross (%)</Label>
                <NumericField
                  min={0}
                  max={100}
                  step={0.5}
                  allowDecimal
                  precision={2}
                  fallbackValue={0}
                  suffix="%"
                  value={policyForm.over_markup_percent ?? 0}
                  onChange={(val) =>
                    setPolicyForm((prev) => ({
                      ...prev,
                      over_markup_percent: val,
                    }))
                  }
                  className="h-11 tabular-nums"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">App Oficial (%)</Label>
                <NumericField
                  min={0}
                  max={100}
                  step={0.5}
                  allowDecimal
                  precision={2}
                  fallbackValue={0}
                  suffix="%"
                  value={policyForm.app_markup_percent}
                  onChange={(val) =>
                    setPolicyForm((prev) => ({
                      ...prev,
                      app_markup_percent: val,
                    }))
                  }
                  className="h-11 tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Agência (%)</Label>
                <NumericField
                  min={0}
                  max={100}
                  step={0.5}
                  allowDecimal
                  precision={2}
                  fallbackValue={0}
                  suffix="%"
                  value={policyForm.agency_markup_percent}
                  onChange={(val) =>
                    setPolicyForm((prev) => ({
                      ...prev,
                      agency_markup_percent: val,
                    }))
                  }
                  className="h-11 tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Corporativo (%)</Label>
                <NumericField
                  min={0}
                  max={100}
                  step={0.5}
                  allowDecimal
                  precision={2}
                  fallbackValue={0}
                  suffix="%"
                  value={policyForm.corporate_markup_percent}
                  onChange={(val) =>
                    setPolicyForm((prev) => ({
                      ...prev,
                      corporate_markup_percent: val,
                    }))
                  }
                  className="h-11 tabular-nums"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDefaultPolicyOpen(false)}
                className="h-11 min-h-11"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={() => savePolicyMutation.mutate(policyForm)}
                disabled={savePolicyMutation.isPending}
                className="h-11 min-h-11 font-semibold gap-2"
              >
                {savePolicyMutation.isPending && (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                )}
                <span>Salvar Padrão</span>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal: Políticas Comerciais & Alçadas de Desconto */}
      <Dialog open={commercialPolicyOpen} onOpenChange={setCommercialPolicyOpen}>
        <DialogContent className="sm:max-w-md p-6 space-y-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Políticas Comerciais & Alçadas
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Teto Desconto Consultor (%)</Label>
                <NumericField
                  min={0}
                  max={100}
                  step={0.5}
                  allowDecimal
                  precision={2}
                  fallbackValue={0}
                  suffix="%"
                  value={commercialPolicyForm.consultant_max_discount_pct}
                  onChange={(val) =>
                    setCommercialPolicyForm((prev) => ({
                      ...prev,
                      consultant_max_discount_pct: val,
                    }))
                  }
                  className="h-11 tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Teto Desconto Gerente (%)</Label>
                <NumericField
                  min={0}
                  max={100}
                  step={0.5}
                  allowDecimal
                  precision={2}
                  fallbackValue={0}
                  suffix="%"
                  value={commercialPolicyForm.manager_max_discount_pct}
                  onChange={(val) =>
                    setCommercialPolicyForm((prev) => ({
                      ...prev,
                      manager_max_discount_pct: val,
                    }))
                  }
                  className="h-11 tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Piso Margem Líquida (%)</Label>
                <NumericField
                  min={0}
                  max={100}
                  step={0.5}
                  allowDecimal
                  precision={2}
                  fallbackValue={0}
                  suffix="%"
                  value={commercialPolicyForm.min_agency_margin_pct}
                  onChange={(val) =>
                    setCommercialPolicyForm((prev) => ({
                      ...prev,
                      min_agency_margin_pct: val,
                    }))
                  }
                  className="h-11 tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Piso Margem Mínima (R$)</Label>
                <CurrencyField
                  entryMode="free"
                  value={commercialPolicyForm.min_agency_margin_cents || 0}
                  onChange={(val) =>
                    setCommercialPolicyForm((prev) => ({
                      ...prev,
                      min_agency_margin_cents: Math.max(0, val ?? 0),
                    }))
                  }
                  className="h-11 tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-center gap-3 text-xs text-foreground cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={commercialPolicyForm.require_discount_reason}
                onChange={(e) =>
                  setCommercialPolicyForm((prev) => ({
                    ...prev,
                    require_discount_reason: e.target.checked,
                  }))
                }
                className="size-4 rounded border-input"
              />
              <span>Exigir motivo comercial obrigatório ao aplicar desconto</span>
            </label>

            <label className="flex items-center gap-3 text-xs text-foreground cursor-pointer min-h-11">
              <input
                type="checkbox"
                checked={commercialPolicyForm.allow_pix_supplier_subsidy_without_approval}
                onChange={(e) =>
                  setCommercialPolicyForm((prev) => ({
                    ...prev,
                    allow_pix_supplier_subsidy_without_approval: e.target.checked,
                  }))
                }
                className="size-4 rounded border-input"
              />
              <span>Isentar desconto/PIX subsidiado pela operadora de aprovação gerencial</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCommercialPolicyOpen(false)}
                className="h-11 min-h-11"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={() => saveCommercialPolicyMutation.mutate(commercialPolicyForm)}
                disabled={saveCommercialPolicyMutation.isPending}
                className="h-11 min-h-11 font-semibold gap-2"
              >
                {saveCommercialPolicyMutation.isPending && (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                )}
                <span>Salvar Política</span>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

 {wizardOpen && (
 <NewSupplierWizard
 isOpen={wizardOpen}
 onClose={() => {
 setWizardOpen(false);
 setEditingSupplier(null);
 }}
 onCreated={() => {
   refetch();
   void notifyOnboardingProgressUpdated(storeId);
 }}
 storeId={storeId}
 initialSupplier={editingSupplier}
 />
 )}
 </div>
 );
}
