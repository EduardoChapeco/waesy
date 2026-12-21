import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  CheckCircle2,
  Network,
  Plus,
  RefreshCw,
  ShieldCheck,
  Store,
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
  getFranchiseNetworkConsoleFn,
  linkFranchiseUnitFn,
  publishMasterCatalogToFranchiseesFn,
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

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["workspace-franchise-console", periodDays],
    queryFn: () =>
      getFranchiseNetworkConsoleFn({
        data: { periodDays: Number(periodDays) || 30 },
      }),
    staleTime: 30_000,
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
        },
      }),
    onSuccess: () => {
      toast.success("Rede franqueadora ativada com sucesso.");
      setSetupOpen(false);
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
        secondaryActions={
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
        <div className="p-6 sm:p-8 rounded-2xl bg-card space-y-5 max-w-2xl">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Network className="size-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-foreground">Painel da Franqueadora</h1>
              <p className="text-xs text-muted-foreground">
                Visão consolidada da rede preservando sistemas 100% isolados para cada franqueado.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-xl bg-muted/40 space-y-1">
              <ShieldCheck className="size-4 text-primary" />
              <p className="text-xs font-bold text-foreground">Isolamento por Unidade</p>
              <p className="text-2xs text-muted-foreground">
                Cada franquia possui CNPJ, caixa, equipe e dados isolados.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-muted/40 space-y-1">
              <Building2 className="size-4 text-primary" />
              <p className="text-xs font-bold text-foreground">Royalties Auditados</p>
              <p className="text-2xs text-muted-foreground">
                Apuração automática de royalties e fundo de marketing por unidade.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-muted/40 space-y-1">
              <Store className="size-4 text-primary" />
              <p className="text-xs font-bold text-foreground">App Único da Marca</p>
              <p className="text-2xs text-muted-foreground">
                Cliente escolhe a franquia da cidade no mesmo app e o pedido cai no sistema dela.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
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

          {/* Lista de Unidades Franqueadas */}
          {units.length === 0 ? (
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
          )}
        </>
      )}

      {/* Modal Ativação da Franqueadora */}
      <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
        <DialogContent className="max-w-md pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Ativar Rede Franqueadora</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Nome da Rede</Label>
              <Input
                value={netName}
                onChange={(e) => setNetName(e.target.value)}
                placeholder="Ex: Rede Excelência"
                className="h-11 rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Identificador (slug)</Label>
              <Input
                value={netSlug}
                onChange={(e) => setNetSlug(e.target.value)}
                placeholder="rede-excelencia"
                className="h-11 rounded-xl font-mono text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Royalties padrão (%)</Label>
                <Input
                  value={royaltyPct}
                  onChange={(e) => setRoyaltyPct(e.target.value)}
                  className="h-11 rounded-xl font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Fundo Marketing (%)</Label>
                <Input
                  value={mktPct}
                  onChange={(e) => setMktPct(e.target.value)}
                  className="h-11 rounded-xl font-mono"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Governança de Catálogo</Label>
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
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSetupOpen(false)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={createNetworkMutation.isPending || !netName.trim() || !netSlug.trim()}
              onClick={() => createNetworkMutation.mutate()}
              className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground"
            >
              {createNetworkMutation.isPending ? "Ativando..." : "Ativar Rede"}
            </Button>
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
