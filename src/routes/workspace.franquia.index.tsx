import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  FileCheck2,
  Network,
  Percent,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  ShieldCheck,
  Store,
  Truck,
  Users,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ErrorState, EmptyState } from "@/components/state/states";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { SegmentedControl } from "@/design-system/components";
import {
  createFranchiseNetworkFn,
  getFranchiseAuditSnapshotFn,
  getFranchiseNetworkConsoleFn,
  linkFranchiseUnitFn,
  publishMasterCatalogToFranchiseesFn,
  updateFranchiseNetworkSettingsFn,
  updateFranchiseUnitGovernanceFn,
} from "@/services/franchise.functions";
import { formatMoney } from "@/lib/money";

export const Route = createFileRoute("/workspace/franquia/")({
  head: () => ({ meta: [{ title: "Franqueadora | Workspace Waesy" }] }),
  component: WorkspaceFranchiseConsolePage,
});

function WorkspaceFranchiseConsolePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [periodDays, setPeriodDays] = useState<string>("30");
  const [search, setSearch] = useState("");
  const [setupOpen, setSetupOpen] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [publishCatalogOpen, setPublishCatalogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"units" | "royalties" | "suppliers" | "audit" | "hr">("units");

  const [cfgName, setCfgName] = useState("");
  const [cfgRoyaltyPct, setCfgRoyaltyPct] = useState("5");
  const [cfgMktPct, setCfgMktPct] = useState("2");
  const [cfgGovernance, setCfgGovernance] = useState<"locked" | "price_band" | "flexible">("price_band");

  const [linkStoreId, setLinkStoreId] = useState("");
  const [linkUnitCode, setLinkUnitCode] = useState("");
  const [linkCity, setLinkCity] = useState("");
  const [linkState, setLinkState] = useState("SC");
  const [linkLegalName, setLinkLegalName] = useState("");
  const [linkCnpj, setLinkCnpj] = useState("");
  const [linkRoyaltyOverride, setLinkRoyaltyOverride] = useState("");
  const [linkMktOverride, setLinkMktOverride] = useState("");
  const [linkConsent, setLinkConsent] = useState(true);

  const [netName, setNetName] = useState("");
  const [netSlug, setNetSlug] = useState("");
  const [royaltyPct, setRoyaltyPct] = useState("5");
  const [mktPct, setMktPct] = useState("2");
  const [governanceMode, setGovernanceMode] = useState<"locked" | "price_band" | "flexible">("price_band");
  const [setupStep, setSetupStep] = useState<0 | 1 | 2 | 3>(0);
  const [netSupportEmail, setNetSupportEmail] = useState("");
  const [netSupportPhone, setNetSupportPhone] = useState("");
  const [netTerritoryKm, setNetTerritoryKm] = useState("15");
  const [netInitialFeeReais, setNetInitialFeeReais] = useState("0");
  const [netBillingDay, setNetBillingDay] = useState("10");
  const [netRoyaltyBase, setNetRoyaltyBase] = useState<"gross_revenue" | "net_revenue">("gross_revenue");
  const [netMinRoyaltyReais, setNetMinRoyaltyReais] = useState("0");
  const [netMarginBandPct, setNetMarginBandPct] = useState("10");
  const [netReqMktApproval, setNetReqMktApproval] = useState(true);
  const [netReqFiscalAudit, setNetReqFiscalAudit] = useState(true);
  const [netReqHrCompliance, setNetReqHrCompliance] = useState(true);
  const [netShareSuppliers, setNetShareSuppliers] = useState(true);
  const [netAutoSubEmail, setNetAutoSubEmail] = useState(true);
  const [netExposeMasterApp, setNetExposeMasterApp] = useState(true);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["workspace-franchise-console", periodDays],
    queryFn: () =>
      getFranchiseNetworkConsoleFn({
        data: { periodDays: Number(periodDays) || 30 },
      }),
    staleTime: 30_000,
  });

  const { data: auditData, isLoading: loadingAudit } = useQuery({
    queryKey: ["workspace-franchise-audit", periodDays],
    enabled: Boolean(data?.network),
    queryFn: () =>
      getFranchiseAuditSnapshotFn({
        data: { periodDays: Number(periodDays) || 30 },
      }),
    staleTime: 30_000,
  });

  useEffect(() => {
    const net = data?.network;
    if (!net) return;
    setCfgName(String(net.name || ""));
    setCfgRoyaltyPct(String(net.default_royalty_pct ?? 0));
    setCfgMktPct(String(net.default_marketing_fund_pct ?? 0));
    setCfgGovernance((net.catalog_governance_mode as any) || "price_band");
  }, [data?.network?.id, data?.network?.updated_at]);

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      updateFranchiseNetworkSettingsFn({
        data: {
          networkId: data!.network.id,
          name: cfgName.trim(),
          defaultRoyaltyPct: Number(cfgRoyaltyPct) || 0,
          defaultMarketingFundPct: Number(cfgMktPct) || 0,
          catalogGovernanceMode: cfgGovernance,
        },
      }),
    onSuccess: () => {
      toast.success("Regras de royalties e margens atualizadas.");
      queryClient.invalidateQueries({ queryKey: ["workspace-franchise-console"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar regras."),
  });

  const createNetworkMutation = useMutation({
    mutationFn: () =>
      createFranchiseNetworkFn({
        data: {
          name: netName.trim(),
          slug: netSlug
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-]+/g, "-"),
          defaultRoyaltyPct: Number(royaltyPct) || 0,
          defaultMarketingFundPct: Number(mktPct) || 0,
          catalogGovernanceMode: governanceMode,
          settings: {
            supportEmail: netSupportEmail.trim() || undefined,
            supportPhone: netSupportPhone.trim() || undefined,
            territoryRadiusKm: Number(netTerritoryKm) || 0,
            initialFeeCents: Math.max(0, Math.round((Number(netInitialFeeReais) || 0) * 100)),
            billingDay: Math.min(28, Math.max(1, Number(netBillingDay) || 10)),
            royaltyBase: netRoyaltyBase,
            minimumRoyaltyCents: Math.max(0, Math.round((Number(netMinRoyaltyReais) || 0) * 100)),
            marginBandPct: Math.min(100, Math.max(0, Number(netMarginBandPct) || 0)),
            requireMarketingApproval: netReqMktApproval,
            requireFiscalAudit: netReqFiscalAudit,
            requireHrCompliance: netReqHrCompliance,
            shareApprovedSuppliers: netShareSuppliers,
            autoCreateSubEmail: netAutoSubEmail,
            exposeUnitsInMasterApp: netExposeMasterApp,
          },
        },
      }),
    onSuccess: () => {
      toast.success("Rede franqueadora ativada com sucesso.");
      setSetupOpen(false);
      setSetupStep(0);
      queryClient.invalidateQueries({ queryKey: ["workspace-franchise-console"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao ativar franqueadora."),
  });

  const updateUnitMutation = useMutation({
    mutationFn: (vars: { unitId: string; status?: "onboarding" | "active" | "suspended" | "terminated"; exposeInNetworkApp?: boolean }) =>
      updateFranchiseUnitGovernanceFn({ data: vars }),
    onSuccess: () => {
      toast.success("Governança da unidade atualizada.");
      queryClient.invalidateQueries({ queryKey: ["workspace-franchise-console"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar unidade."),
  });

  const linkUnitMutation = useMutation({
    mutationFn: () =>
      linkFranchiseUnitFn({
        data: {
          networkId: network!.id,
          targetStoreId: linkStoreId,
          unitCode: linkUnitCode.trim().toUpperCase(),
          territoryCity: linkCity.trim(),
          territoryState: linkState.trim().toUpperCase() || "SC",
          franchiseeLegalName: linkLegalName.trim() || undefined,
          franchiseeCnpj: linkCnpj.trim() || undefined,
          royaltyPctOverride: linkRoyaltyOverride.trim() !== "" ? Number(linkRoyaltyOverride) : null,
          marketingFundPctOverride: linkMktOverride.trim() !== "" ? Number(linkMktOverride) : null,
          grantDataSharingConsent: linkConsent,
        },
      }),
    onSuccess: () => {
      toast.success("Franqueado vinculado com sucesso à rede.");
      setLinkModalOpen(false);
      setLinkStoreId("");
      setLinkUnitCode("");
      setLinkCity("");
      setLinkLegalName("");
      setLinkCnpj("");
      setLinkRoyaltyOverride("");
      setLinkMktOverride("");
      queryClient.invalidateQueries({ queryKey: ["workspace-franchise-console"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao vincular franqueado."),
  });

  const publishCatalogMutation = useMutation({
    mutationFn: () =>
      publishMasterCatalogToFranchiseesFn({
        data: { networkId: network!.id },
      }),
    onSuccess: (res) => {
      toast.success(
        `Catálogo mestre publicado para ${res.syncedUnitsCount} franquia(s) (${res.upsertedProductsCount} item(ns) sincronizados).`,
      );
      setPublishCatalogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["workspace-franchise-console"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao publicar catálogo mestre."),
  });

  const network = data?.network;
  const overview = data?.overview;
  const linkableStores = (data as any)?.linkableStores || [];
  const units = (data?.units || []).filter((u: any) => {
    if (!search.trim()) return true;
    const hay = `${u.name || ""} ${u.unitCode || ""} ${u.city || ""} ${u.franchiseeLegalName || ""}`.toLowerCase();
    return hay.includes(search.trim().toLowerCase());
  });

  return (
    <div className="w-full min-w-0 space-y-5">
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "units", label: "Unidades e Filiais" },
          { id: "franchise", label: "Franqueadora", count: units.length },
        ]}
        activeTab="franchise"
        onTabChange={(tabId) => {
          if (tabId === "units") {
            navigate({ to: "/workspace/lojas" });
          }
        }}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar franqueado, código ou cidade..."
        primaryAction={
          !network
            ? {
                label: "Ativar Franqueadora",
                icon: Plus,
                onClick: () => {
                  setNetName(data?.store?.name ? `Rede ${data.store.name}` : "");
                  setNetSlug(data?.store?.slug ? `${data.store.slug}-rede` : "");
                  setSetupOpen(true);
                },
              }
            : {
                label: "Vincular Franqueado",
                icon: Plus,
                onClick: () => setLinkModalOpen(true),
              }
        }
        children={
          network ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={units.length === 0}
                onClick={() => setPublishCatalogOpen(true)}
                className="h-11 sm:h-9 px-3 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RefreshCw className="size-4 text-primary" />
                <span>Publicar Catálogo Mestre</span>
              </Button>
              <SegmentedControl
                options={[
                  { id: "7", label: "7 Dias" },
                  { id: "30", label: "30 Dias" },
                  { id: "90", label: "90 Dias" },
                ]}
                value={periodDays}
                onChange={setPeriodDays}
                size="sm"
              />
            </div>
          ) : undefined
        }
      />

      {isError ? (
        <ErrorState
          title="Erro ao carregar painel da franqueadora"
          description="Tente novamente em alguns instantes."
          onRetry={() => refetch()}
        />
      ) : isLoading ? (
        <div className="p-6 rounded-2xl bg-card space-y-3">
          <div className="h-16 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
          <div className="h-16 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
        </div>
      ) : !network ? (
        <div className="min-h-96 flex items-center justify-center py-6 px-0 sm:px-4">
          <div className="w-full p-6 sm:p-10 rounded-3xl bg-card border border-border/60 space-y-8">
            <div className="flex flex-col items-center text-center max-w-2xl mx-auto space-y-3">
              <div className="size-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <Network className="size-7" />
              </div>
              <div className="space-y-2">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                  Central da Franqueadora
                </h1>
                <p className="text-sm text-muted-foreground">
                  Administre toda a rede em um único painel real: royalties, margens, fornecedores, auditoria financeira/fiscal e compliance RH/DP — mantendo cada franqueado 100% isolado.
                </p>
              </div>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => {
                    setNetName(data?.store?.name ? `Rede ${data.store.name}` : "");
                    setNetSlug(data?.store?.slug ? `${data.store.slug}-rede` : "");
                    setSetupOpen(true);
                  }}
                  className="h-12 px-6 rounded-xl text-sm font-bold gap-2 bg-primary text-primary-foreground cursor-pointer"
                >
                  <Plus className="size-4" />
                  <span>Ativar Rede Franqueadora</span>
                </Button>
                <Button
                  asChild
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-12 px-5 rounded-xl text-sm font-semibold gap-2"
                >
                  <Link to="/workspace/lojas">
                    <Store className="size-4" />
                    <span>Ver Unidades e Filiais</span>
                  </Link>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-muted/40 space-y-2">
                <ShieldCheck className="size-5 text-primary" />
                <p className="text-sm font-bold text-foreground">Isolamento Multi-Tenant</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Cada franquia opera com CNPJ, caixa, equipe, estoque e dados 100% isolados e consentimento explícito.
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-muted/40 space-y-2">
                <Percent className="size-5 text-primary" />
                <p className="text-sm font-bold text-foreground">Royalties & Cobrança</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Defina % padrão e exceções por unidade para royalties e fundo de marketing com apuração automática real.
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-muted/40 space-y-2">
                <Building2 className="size-5 text-primary" />
                <p className="text-sm font-bold text-foreground">Margens & Catálogo Mestre</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Escolha entre preço travado, faixa de margem permitida ou liberdade controlada e publique o catálogo mestre.
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-muted/40 space-y-2">
                <Truck className="size-5 text-primary" />
                <p className="text-sm font-bold text-foreground">Controle de Fornecedores</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Centralize fornecedores homologados da rede, acompanhe status e padronize compras entre as unidades.
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-muted/40 space-y-2">
                <Receipt className="size-5 text-primary" />
                <p className="text-sm font-bold text-foreground">Auditoria & Notas Fiscais</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Audite entradas, saídas, saldo consolidado e situação das notas fiscais (emitidas, pendentes e canceladas).
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-muted/40 space-y-2">
                <FileCheck2 className="size-5 text-primary" />
                <p className="text-sm font-bold text-foreground">Compliance RH / DP</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Monitore quadro de colaboradores, papéis, acessos ativos/inativos e atalhos para compliance e ponto.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Abas Operacionais da Franqueadora */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-waesy"> {/* design-lint-ignore DL-30 reason:"Rolagem horizontal intencional de tabela densa, abas ou carrossel snap-scroll" expiry:"2027-12-31" */}
            {[
              { id: "units" as const, label: `Unidades (${units.length})`, icon: Store },
              { id: "royalties" as const, label: "Royalties & Margens", icon: Percent },
              { id: "suppliers" as const, label: "Fornecedores", icon: Truck },
              { id: "audit" as const, label: "Auditoria & Notas", icon: Receipt },
              { id: "hr" as const, label: "Compliance RH/DP", icon: Users },
            ].map((item) => {
              const Icon = item.icon;
              const isAct = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`px-4 h-11 sm:h-9 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isAct
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* KPIs Consolidados da Rede Franqueada */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-card space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Unidades na Rede</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
                {overview?.active_units ?? 0}/{overview?.total_units ?? 0}
              </div>
              <span className="text-2xs text-muted-foreground">
                {overview?.paused_units ?? 0} pausada(s)
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-card space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Faturamento da Rede</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
                {formatMoney(Number(overview?.gross_revenue_cents || 0))}
              </div>
              <span className="text-2xs text-muted-foreground">Últimos {periodDays} dias</span>
            </div>

            <div className="p-4 rounded-2xl bg-card space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Operações Válidas</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
                {overview?.orders_count ?? 0}
              </div>
              <span className="text-2xs text-muted-foreground">
                {overview?.cancelled_count ?? 0} cancelamento(s)
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-card space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Royalties Estimados</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
                {formatMoney(Number(overview?.estimated_royalties_cents || 0))}
              </div>
              <span className="text-2xs text-muted-foreground">
                Padrão {network.default_royalty_pct}%
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-card space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Fundo de Marketing</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
                {formatMoney(Number(overview?.estimated_marketing_fund_cents || 0))}
              </div>
              <span className="text-2xs text-muted-foreground">
                Padrão {network.default_marketing_fund_pct}%
              </span>
            </div>
          </div>

          {/* Aba 1: Lista de Unidades Franqueadas */}
          {activeTab === "units" && (units.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="Nenhuma franquia vinculada ainda"
              description="Vincule lojas franqueadas para acompanhar faturamento consolidado, status online e royalties com isolamento entre unidades."
            />
          ) : (
            <div className="rounded-2xl bg-card overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Unidade Franqueada</TableHead>
                    <TableHead>Território</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Saúde (SLA / Canc. / Ruptura)</TableHead>
                    <TableHead>Consentimento</TableHead>
                    <TableHead className="text-right">Faturamento</TableHead>
                    <TableHead className="text-right">Royalties</TableHead>
                    <TableHead className="text-right">Governança</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {units.map((u: any) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="space-y-1">
                          <span className="text-xs font-bold text-foreground block">{u.name}</span>
                          <span className="text-2xs font-mono text-muted-foreground block">
                            {u.unitCode} {u.franchiseeCnpj ? `• ${u.franchiseeCnpj}` : ""}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-foreground">
                        {[u.city, u.state].filter(Boolean).join("/") || "--"}
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-2 text-xs font-semibold">
                          <span
                            className={`size-2 rounded-full ${u.isOnline ? "bg-success" : "bg-destructive"}`}
                          />
                          {u.isOnline ? "Online" : u.status}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs font-mono tabular-nums text-muted-foreground">
                        <div className="space-y-1">
                          <span>SLA: {u.avgPrepMinutes > 0 ? `${u.avgPrepMinutes}m` : "--"}</span>
                          <span className="block text-2xs">
                            Canc.: {u.cancellationRatePct ?? 0}% • Ruptura: {u.stockoutProductsCount ?? 0}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        {u.hasConsent ? (
                          <Badge variant="secondary" className="text-2xs gap-1">
                            <CheckCircle2 className="size-3 text-success-strong" />
                            Autorizado
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-2xs">
                            Pendente
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-xs font-mono tabular-nums font-bold text-foreground">
                        {formatMoney(u.revenueCents || 0)}
                      </TableCell>
                      <TableCell className="text-right text-xs font-mono tabular-nums text-foreground">
                        {formatMoney(u.estimatedRoyaltyCents || 0)} ({u.royaltyPct}%)
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            updateUnitMutation.mutate({
                              unitId: u.id,
                              status: u.status === "active" ? "suspended" : "active",
                            })
                          }
                          className="h-11 min-h-11 px-3 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {u.status === "active" ? "Suspender" : "Reativar"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ))}

          {/* Aba 2: Royalties & Governança de Margens */}
          {activeTab === "royalties" && (
            <div className="space-y-6">
              <div className="p-6 rounded-2xl bg-card border border-border/60 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-foreground">
                    Configuração de Royalties, Fundo de Marketing e Margens
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Regras padrão aplicadas a toda a rede (cada unidade pode ter exceção individual).
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs">Nome da Rede</Label>
                    <Input
                      value={cfgName}
                      onChange={(e) => setCfgName(e.target.value)}
                      className="h-11 rounded-xl"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Royalties padrão (%)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={cfgRoyaltyPct}
                      onChange={(e) => setCfgRoyaltyPct(e.target.value)}
                      className="h-11 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Fundo Marketing (%)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={cfgMktPct}
                      onChange={(e) => setCfgMktPct(e.target.value)}
                      className="h-11 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Governança de Preço / Margem</Label>
                    <Select value={cfgGovernance} onValueChange={(v) => setCfgGovernance(v as any)}>
                      <SelectTrigger className="h-11 rounded-xl text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="locked">Travado (Preço idêntico)</SelectItem>
                        <SelectItem value="price_band">Faixa de margem (Mestre + banda)</SelectItem>
                        <SelectItem value="flexible">Flexível (Franqueado define)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={saveSettingsMutation.isPending || cfgName.trim().length < 2}
                    onClick={() => saveSettingsMutation.mutate()}
                    className="h-11 px-5 rounded-xl gap-2 text-xs font-bold"
                  >
                    <Save className="size-4" />
                    <span>{saveSettingsMutation.isPending ? "Salvando..." : "Salvar Regras da Rede"}</span>
                  </Button>
                </div>
              </div>

              <div className="rounded-2xl bg-card border border-border/60 overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Unidade</TableHead>
                      <TableHead className="text-right">Faturamento</TableHead>
                      <TableHead className="text-right">Royalty %</TableHead>
                      <TableHead className="text-right">Valor Royalty</TableHead>
                      <TableHead className="text-right">Mkt %</TableHead>
                      <TableHead className="text-right">Valor Fundo Mkt</TableHead>
                      <TableHead className="text-right">Total a Cobrar</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {units.map((u: any) => (
                      <TableRow key={u.id}>
                        <TableCell className="text-xs font-semibold">{u.name}</TableCell>
                        <TableCell className="text-right text-xs font-mono tabular-nums">
                          {formatMoney(u.revenueCents || 0)}
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono tabular-nums">
                          {u.royaltyPct}%
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono tabular-nums font-semibold">
                          {formatMoney(u.estimatedRoyaltyCents || 0)}
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono tabular-nums">
                          {u.marketingFundPct}%
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono tabular-nums">
                          {formatMoney(u.estimatedMarketingFundCents || 0)}
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono tabular-nums font-bold text-primary">
                          {formatMoney((u.estimatedRoyaltyCents || 0) + (u.estimatedMarketingFundCents || 0))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {/* Aba 3: Controle de Fornecedores Homologados */}
          {activeTab === "suppliers" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-foreground">Fornecedores Homologados</h2>
                  <p className="text-xs text-muted-foreground">
                    Escopo auditado: {auditData?.scopeStoresCount ?? 1} loja(s) com consentimento ativo.
                  </p>
                </div>
                <Button asChild variant="outline" size="sm" className="h-11 sm:h-9 rounded-xl gap-2 text-xs font-semibold">
                  <Link to="/workspace/estoque">
                    <span>Gerenciar Compras / Estoque</span>
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </Button>
              </div>
              {loadingAudit ? (
                <div className="h-32 rounded-2xl bg-muted animate-pulse" />
              ) : (auditData?.suppliers || []).length === 0 ? (
                <EmptyState
                  icon={Truck}
                  title="Nenhum fornecedor cadastrado"
                  description="Cadastre fornecedores homologados para padronizar compras e controlar margens na rede."
                />
              ) : (
                <div className="rounded-2xl bg-card border border-border/60 overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Fornecedor</TableHead>
                        <TableHead>Documento</TableHead>
                        <TableHead>Categoria</TableHead>
                        <TableHead>Contato</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(auditData?.suppliers || []).map((s: any) => (
                        <TableRow key={s.id}>
                          <TableCell className="text-xs font-semibold">{s.name}</TableCell>
                          <TableCell className="text-xs font-mono text-muted-foreground">{s.document || "--"}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{s.category || "Geral"}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{s.contact || "--"}</TableCell>
                          <TableCell>
                            <Badge variant={s.status === "active" ? "secondary" : "outline"} className="text-xs">
                              {s.status === "active" ? "Ativo" : s.status}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}

          {/* Aba 4: Auditoria de Entradas/Saídas & Notas Fiscais */}
          {activeTab === "audit" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground">Entradas ({periodDays}d)</span>
                  <div className="text-xl font-bold font-mono tabular-nums text-success">
                    {formatMoney(auditData?.finance?.incomeCents || 0)}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground">Saídas ({periodDays}d)</span>
                  <div className="text-xl font-bold font-mono tabular-nums text-destructive">
                    {formatMoney(auditData?.finance?.expenseCents || 0)}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground">Saldo Auditado</span>
                  <div className="text-xl font-bold font-mono tabular-nums text-foreground">
                    {formatMoney(auditData?.finance?.netCents || 0)}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground">Notas Fiscais</span>
                  <div className="text-xl font-bold font-mono tabular-nums text-foreground">
                    {auditData?.invoices?.issued ?? 0}/{auditData?.invoices?.total ?? 0}
                  </div>
                  <span className="text-2xs text-muted-foreground">
                    {auditData?.invoices?.pending ?? 0} pend. • {auditData?.invoices?.cancelled ?? 0} canc.
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-foreground">Últimos Lançamentos Auditados</h2>
                <Button asChild variant="outline" size="sm" className="h-11 rounded-xl gap-2 text-xs font-semibold">
                  <Link to="/workspace/financeiro">
                    <span>Abrir Financeiro Completo</span>
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </Button>
              </div>

              {(auditData?.finance?.recent || []).length === 0 ? (
                <EmptyState
                  icon={Receipt}
                  title="Sem lançamentos no período"
                  description="As movimentações de entrada e saída das unidades com consentimento aparecerão aqui."
                />
              ) : (
                <div className="rounded-2xl bg-card border border-border/60 overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data</TableHead>
                        <TableHead>Descrição</TableHead>
                        <TableHead>Tipo</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Valor</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(auditData?.finance?.recent || []).map((tx: any) => (
                        <TableRow key={tx.id}>
                          <TableCell className="text-xs font-mono text-muted-foreground">
                            {tx.created_at ? new Date(tx.created_at).toLocaleDateString("pt-BR") : "--"}
                          </TableCell>
                          <TableCell className="text-xs font-medium">{tx.description || "Lançamento"}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{tx.type}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-xs">{tx.status || "ok"}</Badge>
                          </TableCell>
                          <TableCell className="text-right text-xs font-mono tabular-nums font-semibold">
                            {formatMoney(Number(tx.amount_cents || 0))}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}

          {/* Aba 5: Compliance RH / DP */}
          {activeTab === "hr" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground">Colaboradores Ativos</span>
                  <div className="text-2xl font-bold font-mono tabular-nums text-success">
                    {auditData?.hr?.activeMembers ?? 0}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground">Inativos / Desligados</span>
                  <div className="text-2xl font-bold font-mono tabular-nums text-foreground">
                    {auditData?.hr?.inactiveMembers ?? 0}
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-card border border-border/60 space-y-1">
                  <span className="text-xs text-muted-foreground">Alertas de Compliance</span>
                  <div className="text-2xl font-bold font-mono tabular-nums text-warning flex items-center gap-2">
                    {auditData?.hr?.alertsCount ?? 0}
                    {(auditData?.hr?.alertsCount ?? 0) > 0 && <AlertTriangle className="size-5" />}
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-card border border-border/60 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-foreground">Distribuição por Função na Rede</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild variant="outline" size="sm" className="h-11 rounded-xl gap-2 text-xs font-semibold">
                      <Link to="/workspace/rh/compliance">
                        <span>Auditoria RH/Compliance</span>
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm" className="h-11 rounded-xl gap-2 text-xs font-semibold">
                      <Link to="/workspace/rh/ponto">
                        <span>Espelho de Ponto</span>
                        <ArrowUpRight className="size-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
                {(auditData?.hr?.byRole || []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhum vínculo encontrado no escopo auditado.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(auditData?.hr?.byRole || []).map((r: any) => (
                      <div key={r.role} className="p-3 rounded-xl bg-muted/40 flex items-center justify-between">
                        <span className="text-xs font-medium capitalize text-foreground">{r.role}</span>
                        <span className="text-sm font-bold font-mono tabular-nums text-primary">{r.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Wizard Completo de Ativação da Franqueadora (4 Etapas Reais) */}
      <Dialog
        open={setupOpen}
        onOpenChange={(open) => {
          setSetupOpen(open);
          if (!open) setSetupStep(0);
        }}
      >
        <DialogContent className="sm:max-w-3xl max-h-overlay-max flex flex-col p-0 gap-0 rounded-2xl border border-border/80 bg-background overflow-hidden">
          <DialogHeader className="px-6 pr-16 pt-5 pt-safe-modal pb-4 mb-0 shrink-0 border-b border-border/60 bg-muted/20">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Network className="size-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold text-foreground">
                  Ativar Rede Franqueadora
                </DialogTitle>
                <p className="text-xs text-muted-foreground">
                  Configure identidade, royalties, margens, auditoria e governança da rede antes de vincular franqueados.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3">
              {[
                { idx: 0 as const, label: "1. Identidade" },
                { idx: 1 as const, label: "2. Royalties & Margens" },
                { idx: 2 as const, label: "3. Auditoria & Marca" },
                { idx: 3 as const, label: "4. Revisão & Ativar" },
              ].map((st) => (
                <button
                  key={st.idx}
                  type="button"
                  onClick={() => setSetupStep(st.idx)}
                  className={`h-11 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring truncate ${
                    setupStep === st.idx
                      ? "bg-primary text-primary-foreground"
                      : setupStep > st.idx
                        ? "bg-primary/10 text-primary"
                        : "bg-muted/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-waesy p-6 space-y-5">
            {setupStep === 0 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Nome da Rede *</Label>
                    <Input
                      value={netName}
                      onChange={(e) => {
                        const v = e.target.value;
                        setNetName(v);
                        if (!netSlug) {
                          setNetSlug(
                            v
                              .toLowerCase()
                              .normalize("NFD")
                              .replace(/[\u0300-\u036f]/g, "")
                              .replace(/[^a-z0-9]+/g, "-")
                              .replace(/^-|-$/g, ""),
                          );
                        }
                      }}
                      placeholder="Ex: Rede Excelência"
                      className="h-11 rounded-xl"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Identificador único (slug) *</Label>
                    <Input
                      value={netSlug}
                      onChange={(e) => setNetSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-"))}
                      placeholder="rede-excelencia"
                      className="h-11 rounded-xl font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">E-mail de suporte ao franqueado</Label>
                    <Input
                      type="email"
                      value={netSupportEmail}
                      onChange={(e) => setNetSupportEmail(e.target.value)}
                      placeholder="expansao@suamarca.com.br"
                      className="h-11 rounded-xl"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">WhatsApp / Telefone de expansão</Label>
                    <Input
                      value={netSupportPhone}
                      onChange={(e) => setNetSupportPhone(e.target.value)}
                      placeholder="(49) 99999-9999"
                      className="h-11 rounded-xl font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Raio de proteção territorial (km)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="500"
                      value={netTerritoryKm}
                      onChange={(e) => setNetTerritoryKm(e.target.value)}
                      className="h-11 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Taxa inicial de franquia (R$)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="100"
                      value={netInitialFeeReais}
                      onChange={(e) => setNetInitialFeeReais(e.target.value)}
                      className="h-11 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>
            )}

            {setupStep === 1 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Royalties padrão (%)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={royaltyPct}
                      onChange={(e) => setRoyaltyPct(e.target.value)}
                      className="h-11 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Fundo de Marketing (%)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={mktPct}
                      onChange={(e) => setMktPct(e.target.value)}
                      className="h-11 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Dia de fechamento (1–28)</Label>
                    <Input
                      type="number"
                      min="1"
                      max="28"
                      value={netBillingDay}
                      onChange={(e) => setNetBillingDay(e.target.value)}
                      className="h-11 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Base de cálculo dos royalties</Label>
                    <Select value={netRoyaltyBase} onValueChange={(v) => setNetRoyaltyBase(v as any)}>
                      <SelectTrigger className="h-11 rounded-xl text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gross_revenue">Faturamento Bruto (pedidos válidos)</SelectItem>
                        <SelectItem value="net_revenue">Faturamento Líquido (após estornos/taxas)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Royalty mínimo mensal (R$)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="50"
                      value={netMinRoyaltyReais}
                      onChange={(e) => setNetMinRoyaltyReais(e.target.value)}
                      className="h-11 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Governança de Catálogo & Preços</Label>
                    <Select value={governanceMode} onValueChange={(v) => setGovernanceMode(v as any)}>
                      <SelectTrigger className="h-11 rounded-xl text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="locked">Travado (Preço e catálogo idênticos)</SelectItem>
                        <SelectItem value="price_band">Faixa de preço (Catálogo mestre + margem)</SelectItem>
                        <SelectItem value="flexible">Flexível (Franqueado personaliza preços)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Variação máxima de margem (±%)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      disabled={governanceMode !== "price_band"}
                      value={netMarginBandPct}
                      onChange={(e) => setNetMarginBandPct(e.target.value)}
                      className="h-11 rounded-xl font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>
            )}

            {setupStep === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    checked: netReqMktApproval,
                    onChange: setNetReqMktApproval,
                    title: "Aprovação de Marketing & Peças",
                    desc: "Campanhas e posts locais passam pela aprovação da franqueadora.",
                  },
                  {
                    checked: netReqFiscalAudit,
                    onChange: setNetReqFiscalAudit,
                    title: "Auditoria Fiscal & Notas (NF-e)",
                    desc: "Monitorar notas emitidas, pendentes e canceladas por unidade.",
                  },
                  {
                    checked: netReqHrCompliance,
                    onChange: setNetReqHrCompliance,
                    title: "Compliance RH / DP",
                    desc: "Acompanhar quadro de colaboradores, papéis e pendências.",
                  },
                  {
                    checked: netShareSuppliers,
                    onChange: setNetShareSuppliers,
                    title: "Fornecedores Homologados",
                    desc: "Padronizar base de fornecedores aprovados para toda a rede.",
                  },
                  {
                    checked: netAutoSubEmail,
                    onChange: setNetAutoSubEmail,
                    title: "Sub-e-mails Corporativos",
                    desc: "Habilitar padrão unidade@marca para novos franqueados.",
                  },
                  {
                    checked: netExposeMasterApp,
                    onChange: setNetExposeMasterApp,
                    title: "App Único da Marca",
                    desc: "Exibir unidades ativas no seletor de cidade do app oficial.",
                  },
                ].map((opt) => (
                  <label
                    key={opt.title}
                    className="flex items-start gap-3 p-4 rounded-2xl border border-border/60 bg-muted/30 cursor-pointer hover:border-primary/40 transition-colors"
                  >
                    <Checkbox
                      checked={opt.checked}
                      onCheckedChange={(v) => opt.onChange(Boolean(v))}
                      className="mt-1"
                    />
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-foreground block">{opt.title}</span>
                      <span className="text-2xs text-muted-foreground block leading-relaxed">
                        {opt.desc}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            )}

            {setupStep === 3 && (
              <div className="space-y-4">
                <div className="p-5 rounded-2xl bg-muted/40 grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <span className="text-2xs text-muted-foreground block">Rede</span>
                    <span className="text-sm font-bold text-foreground">{netName || "--"}</span>
                  </div>
                  <div>
                    <span className="text-2xs text-muted-foreground block">Slug</span>
                    <span className="text-xs font-mono text-foreground">{netSlug || "--"}</span>
                  </div>
                  <div>
                    <span className="text-2xs text-muted-foreground block">Royalty / Mkt</span>
                    <span className="text-sm font-bold font-mono tabular-nums text-primary">
                      {royaltyPct || 0}% / {mktPct || 0}%
                    </span>
                  </div>
                  <div>
                    <span className="text-2xs text-muted-foreground block">Fechamento</span>
                    <span className="text-sm font-bold font-mono tabular-nums text-foreground">
                      Dia {netBillingDay || 10}
                    </span>
                  </div>
                </div>
                <div className="p-4 rounded-2xl border border-border/60 space-y-2 text-xs text-muted-foreground">
                  <p className="font-semibold text-foreground">Resumo da governança ativada:</p>
                  <p>
                    • Base de royalties:{" "}
                    <strong className="text-foreground">
                      {netRoyaltyBase === "gross_revenue" ? "Faturamento bruto" : "Faturamento líquido"}
                    </strong>{" "}
                    • Mínimo: <strong className="text-foreground">R$ {netMinRoyaltyReais || 0}</strong>
                  </p>
                  <p>
                    • Catálogo:{" "}
                    <strong className="text-foreground">
                      {governanceMode === "locked"
                        ? "Travado"
                        : governanceMode === "price_band"
                          ? `Faixa de margem (±${netMarginBandPct || 0}%)`
                          : "Flexível"}
                    </strong>{" "}
                    • Raio territorial: <strong className="text-foreground">{netTerritoryKm || 0} km</strong>
                  </p>
                  <p>
                    • Controles ativos:{" "}
                    <strong className="text-foreground">
                      {[
                        netReqMktApproval && "Marketing",
                        netReqFiscalAudit && "Auditoria Fiscal",
                        netReqHrCompliance && "RH/DP",
                        netShareSuppliers && "Fornecedores",
                        netAutoSubEmail && "Sub-e-mails",
                        netExposeMasterApp && "App Único",
                      ]
                        .filter(Boolean)
                        .join(", ") || "Nenhum extra"}
                    </strong>
                  </p>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="p-4 shrink-0 border-t border-border/60 bg-muted/20 flex flex-row items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => (setupStep === 0 ? setSetupOpen(false) : setSetupStep((s) => (s - 1) as any))}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              {setupStep === 0 ? "Cancelar" : "Voltar"}
            </Button>
            {setupStep < 3 ? (
              <Button
                type="button"
                disabled={setupStep === 0 && (!netName.trim() || !netSlug.trim())}
                onClick={() => setSetupStep((s) => (s + 1) as any)}
                className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground"
              >
                Continuar
              </Button>
            ) : (
              <Button
                type="button"
                disabled={createNetworkMutation.isPending || !netName.trim() || !netSlug.trim()}
                onClick={() => createNetworkMutation.mutate()}
                className="h-11 min-h-11 px-5 rounded-xl text-xs font-bold bg-primary text-primary-foreground"
              >
                {createNetworkMutation.isPending ? "Ativando..." : "Ativar Rede Franqueadora"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Vincular Franqueado */}
      <Dialog open={linkModalOpen} onOpenChange={setLinkModalOpen}>
        <DialogContent className="max-w-md pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Vincular Unidade Franqueada</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Loja / Tenant do Franqueado</Label>
              {linkableStores.length > 0 ? (
                <Select
                  value={linkStoreId}
                  onValueChange={(val) => {
                    setLinkStoreId(val);
                    const found = linkableStores.find((s: any) => s.id === val);
                    if (found) {
                      if (!linkCity && found.city) setLinkCity(found.city);
                      if (found.state) setLinkState(found.state);
                    }
                  }}
                >
                  <SelectTrigger className="h-11 rounded-xl text-xs">
                    <SelectValue placeholder="Selecione uma loja" />
                  </SelectTrigger>
                  <SelectContent>
                    {linkableStores.map((s: any) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.city || s.slug})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={linkStoreId}
                  onChange={(e) => setLinkStoreId(e.target.value)}
                  placeholder="UUID da loja franqueada"
                  className="h-11 rounded-xl font-mono text-xs"
                />
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Código da Unidade</Label>
                <Input
                  value={linkUnitCode}
                  onChange={(e) => setLinkUnitCode(e.target.value)}
                  placeholder="FRQ-001"
                  className="h-11 rounded-xl font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">UF</Label>
                <Input
                  value={linkState}
                  onChange={(e) => setLinkState(e.target.value)}
                  placeholder="SC"
                  maxLength={2}
                  className="h-11 rounded-xl uppercase text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Cidade / Território</Label>
              <Input
                value={linkCity}
                onChange={(e) => setLinkCity(e.target.value)}
                placeholder="Ex: Chapecó"
                className="h-11 rounded-xl text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Razão Social (opcional)</Label>
                <Input
                  value={linkLegalName}
                  onChange={(e) => setLinkLegalName(e.target.value)}
                  className="h-11 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">CNPJ (opcional)</Label>
                <Input
                  value={linkCnpj}
                  onChange={(e) => setLinkCnpj(e.target.value)}
                  className="h-11 rounded-xl font-mono text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Override Royalty (%)</Label>
                <Input
                  value={linkRoyaltyOverride}
                  onChange={(e) => setLinkRoyaltyOverride(e.target.value)}
                  placeholder={`Padrão ${network?.default_royalty_pct ?? 5}%`}
                  className="h-11 rounded-xl font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Override Marketing (%)</Label>
                <Input
                  value={linkMktOverride}
                  onChange={(e) => setLinkMktOverride(e.target.value)}
                  placeholder={`Padrão ${network?.default_marketing_fund_pct ?? 2}%`}
                  className="h-11 rounded-xl font-mono text-xs"
                />
              </div>
            </div>
            <label className="flex items-start gap-3 p-3 rounded-xl bg-muted/40 cursor-pointer min-h-11">
              <Checkbox
                checked={linkConsent}
                onCheckedChange={(c) => setLinkConsent(Boolean(c))}
              />
              <span className="text-xs text-foreground leading-snug">
                Registrar consentimento explícito para consolidação de KPIs agregados e royalties (sem exposição de dados pessoais de clientes).
              </span>
            </label>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLinkModalOpen(false)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={linkUnitMutation.isPending || !linkStoreId.trim() || !linkUnitCode.trim() || !linkCity.trim()}
              onClick={() => linkUnitMutation.mutate()}
              className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground"
            >
              {linkUnitMutation.isPending ? "Vinculando..." : "Vincular Franqueado"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Publicar Catálogo Mestre */}
      <Dialog open={publishCatalogOpen} onOpenChange={setPublishCatalogOpen}>
        <DialogContent className="max-w-md pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Publicar Catálogo Mestre para Franqueados</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs text-muted-foreground">
            <p>
              Esta ação sincroniza todos os itens publicados da loja matriz para as{" "}
              <strong className="text-foreground">{units.filter((u: any) => u.status === "active").length}</strong>{" "}
              unidade(s) franqueada(s) ativa(s), com trilha registrada em auditoria.
            </p>
            <div className="p-3 rounded-xl bg-muted/40 space-y-1">
              <p className="font-bold text-foreground">
                Modo de Governança: {network?.catalog_governance_mode || "price_band"}
              </p>
              <p>
                {network?.catalog_governance_mode === "locked"
                  ? "Travado: títulos, descrições e preços das franquias serão alinhados integralmente ao catálogo mestre."
                  : network?.catalog_governance_mode === "flexible"
                    ? "Flexível: novos itens serão adicionados preservando preços locais dos franqueados."
                    : "Faixa de Preço: novos itens serão distribuídos e preços locais ajustados dentro da banda de ±15%."}
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPublishCatalogOpen(false)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={publishCatalogMutation.isPending}
              onClick={() => publishCatalogMutation.mutate()}
              className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground"
            >
              {publishCatalogMutation.isPending ? "Publicando..." : "Publicar Agora"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
