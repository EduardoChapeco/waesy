import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Building2,
  Copy,
  ExternalLink,
  MapPin,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Settings,
  Store,
  Trash2,
  Users,
  Network,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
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
import { EmptyState, ErrorState } from "@/components/state/states";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import {
  StoreUnitLivePreview,
  type StoreUnitPreviewData,
} from "@/components/workspace/stores/StoreUnitLivePreview";
import {
  batchUpdateStoreUnitsHoursFn,
  listStoreUnitsOverviewFn,
  upsertStoreUnitProfileFn,
  toggleStoreUnitStatusFn,
  copyStoreUnitSettingsFn,
} from "@/services/multi-store.functions";
import { formatMoney, parseReaisToCents } from "@/lib/money";

export const Route = createFileRoute("/workspace/lojas/")({
  head: () => ({ meta: [{ title: "Lojas e Unidades | Workspace Waesy" }] }),
  component: WorkspaceStoresHubPage,
});

interface UnitFormState {
  id?: string;
  label: string;
  slug: string;
  cnpj: string;
  managerName: string;
  description: string;
  logoUrl: string;
  coverUrl: string;
  city: string;
  state: string;
  street: string;
  number: string;
  neighborhood: string;
  zipcode: string;
  whatsappNumber: string;
  minOrderReais: string;
  operationalStatus: "online" | "paused" | "closed" | "inactive";
  autoAcceptOrders: boolean;
  autoPrintOrders: boolean;
  acceptsDelivery: boolean;
  acceptsPickup: boolean;
  exposeInBrandApp: boolean;
  contactPhones: Array<{ type: "landline" | "mobile" | "whatsapp" | "delivery_desk"; countryCode: string; number: string }>;
}

const EMPTY_FORM: UnitFormState = {
  label: "",
  slug: "",
  cnpj: "",
  managerName: "",
  description: "",
  logoUrl: "",
  coverUrl: "",
  city: "",
  state: "SC",
  street: "",
  number: "",
  neighborhood: "",
  zipcode: "",
  whatsappNumber: "",
  minOrderReais: "0",
  operationalStatus: "online",
  autoAcceptOrders: false,
  autoPrintOrders: false,
  acceptsDelivery: true,
  acceptsPickup: true,
  exposeInBrandApp: true,
  contactPhones: [],
};

function WorkspaceStoresHubPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [activeHubTab, setActiveHubTab] = useState<"units" | "batch_hours">("units");
  const [batchLocationIds, setBatchLocationIds] = useState<string[]>([]);
  const [batchStartTime, setBatchStartTime] = useState("08:00");
  const [batchEndTime, setBatchEndTime] = useState("18:00");
  const [search, setSearch] = useState("");
  const [cityFilter, setCityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "paused" | "closed" | "inactive">("all");

  // Modal Editor + Live Preview
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<UnitFormState>(EMPTY_FORM);

  // Modal Copiar Configurações
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [copySourceId, setCopySourceId] = useState<string>("");
  const [copyTargets, setCopyTargets] = useState<string[]>([]);
  const [copyBlocks, setCopyBlocks] = useState({
    workingHours: true,
    deliveryAndMinOrder: true,
    orderAutomation: true,
    appProfile: false,
    catalogOverrides: false,
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["workspace-stores-hub", search, cityFilter, statusFilter],
    queryFn: () =>
      listStoreUnitsOverviewFn({
        data: {
          search: search.trim() || undefined,
          city: cityFilter === "all" ? undefined : cityFilter,
          status: statusFilter,
        },
      }),
    staleTime: 20_000,
  });

  const saveUnitMutation = useMutation({
    mutationFn: async (state: UnitFormState) => {
      const minCents = parseReaisToCents(state.minOrderReais, true) ?? 0;
      return upsertStoreUnitProfileFn({
        data: {
          id: state.id,
          label: state.label.trim(),
          slug: state.slug.trim() || null,
          cnpj: state.cnpj.trim() || null,
          managerName: state.managerName.trim() || null,
          description: state.description.trim() || null,
          logoUrl: state.logoUrl.trim() || null,
          coverUrl: state.coverUrl.trim() || null,
          city: state.city.trim(),
          state: state.state.trim() || "SC",
          street: state.street.trim() || null,
          number: state.number.trim() || null,
          neighborhood: state.neighborhood.trim() || null,
          zipcode: state.zipcode.replace(/\D/g, "") || null,
          whatsappNumber: state.whatsappNumber.trim() || null,
          minOrderCents: minCents,
          operationalStatus: state.operationalStatus,
          autoAcceptOrders: state.autoAcceptOrders,
          autoPrintOrders: state.autoPrintOrders,
          acceptsDelivery: state.acceptsDelivery,
          acceptsPickup: state.acceptsPickup,
          exposeInBrandApp: state.exposeInBrandApp,
          contactPhones: state.contactPhones.filter((p) => p.number.trim().length >= 6),
        },
      });
    },
    onSuccess: () => {
      toast.success("Unidade salva com sucesso.");
      setEditorOpen(false);
      queryClient.invalidateQueries({ queryKey: ["workspace-stores-hub"] });
      queryClient.invalidateQueries({ queryKey: ["workspace-dashboard-overview"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar unidade.");
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (vars: { locationId: string; operationalStatus: "online" | "paused" | "closed" | "inactive" }) =>
      toggleStoreUnitStatusFn({ data: vars }),
    onSuccess: () => {
      toast.success("Status da loja atualizado.");
      queryClient.invalidateQueries({ queryKey: ["workspace-stores-hub"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar status."),
  });

  const batchHoursMutation = useMutation({
    mutationFn: () => {
      const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
      const workingHours: Record<string, { open: boolean; start: string; end: string }> = {};
      for (const d of days) {
        workingHours[d] = { open: d !== "sun", start: batchStartTime, end: batchEndTime };
      }
      return batchUpdateStoreUnitsHoursFn({
        data: { locationIds: batchLocationIds, workingHours },
      });
    },
    onSuccess: (res) => {
      toast.success(`Horários aplicados em ${res.updatedCount} loja(s).`);
      setBatchLocationIds([]);
      queryClient.invalidateQueries({ queryKey: ["workspace-stores-hub"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao aplicar horários em lote."),
  });

  const copySettingsMutation = useMutation({
    mutationFn: () =>
      copyStoreUnitSettingsFn({
        data: {
          sourceLocationId: copySourceId,
          targetLocationIds: copyTargets,
          blocks: copyBlocks,
        },
      }),
    onSuccess: (res) => {
      toast.success(`Configurações copiadas para ${res.copiedUnits} loja(s).`);
      setCopyModalOpen(false);
      setCopyTargets([]);
      queryClient.invalidateQueries({ queryKey: ["workspace-stores-hub"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao copiar configurações."),
  });

  const units = data?.units || [];
  const kpis = data?.kpis || { totalCount: 0, pausedOrClosedCount: 0, onlineCount: 0, connectedPercent: 0 };
  const store = data?.store;
  const cities = data?.cities || [];

  const openNewUnit = () => {
    setForm({
      ...EMPTY_FORM,
      city: store?.city || "",
      state: store?.state || "SC",
      logoUrl: store?.logo_url || "",
      coverUrl: store?.banner_url || "",
    });
    setEditorOpen(true);
  };

  const openEditUnit = (u: any) => {
    setForm({
      id: u.id,
      label: u.label || "",
      slug: u.slug || "",
      cnpj: u.cnpj || "",
      managerName: u.manager_name || "",
      description: u.description || "",
      logoUrl: u.logo_url || store?.logo_url || "",
      coverUrl: u.cover_url || store?.banner_url || "",
      city: u.city || "",
      state: u.state || "SC",
      street: u.street || "",
      number: u.number || "",
      neighborhood: u.neighborhood || "",
      zipcode: u.zipcode || "",
      whatsappNumber: u.whatsapp_number || "",
      minOrderReais: String(((u.min_order_cents || 0) / 100).toFixed(2)),
      operationalStatus: (u.operational_status as any) || "online",
      autoAcceptOrders: Boolean(u.auto_accept_orders),
      autoPrintOrders: Boolean(u.auto_print_orders),
      acceptsDelivery: u.accepts_delivery !== false,
      acceptsPickup: u.accepts_pickup !== false,
      exposeInBrandApp: u.expose_in_brand_app !== false,
      contactPhones: Array.isArray(u.contact_phones) ? u.contact_phones : [],
    });
    setEditorOpen(true);
  };

  const openCopyModal = (sourceUnit: any) => {
    setCopySourceId(sourceUnit.id);
    setCopyTargets([]);
    setCopyModalOpen(true);
  };

  const previewData: StoreUnitPreviewData = useMemo(
    () => ({
      label: form.label || "Nova Loja",
      brandName: store?.name || "App Oficial",
      city: form.city,
      state: form.state,
      street: form.street,
      number: form.number,
      neighborhood: form.neighborhood,
      description: form.description,
      logoUrl: form.logoUrl || store?.logo_url,
      coverUrl: form.coverUrl || store?.banner_url,
      minOrderCents: parseReaisToCents(form.minOrderReais, true) ?? 0,
      whatsappNumber: form.whatsappNumber,
      operationalStatus: form.operationalStatus,
      acceptsDelivery: form.acceptsDelivery,
      acceptsPickup: form.acceptsPickup,
    }),
    [form, store],
  );

  return (
    <div className="w-full min-w-0 space-y-5">
      {/* 1. Toolbar Canônica */}
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "units", label: "Unidades e Filiais", count: kpis.totalCount },
          { id: "batch_hours", label: "Horários em Lote" },
          { id: "franchise", label: "Franqueadora" },
        ]}
        activeTab={activeHubTab}
        onTabChange={(tabId) => {
          if (tabId === "franchise") {
            navigate({ to: "/workspace/franquia" as any });
          } else {
            setActiveHubTab(tabId as any);
          }
        }}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nome, ID ou cidade..."
        primaryAction={{
          label: "Nova Loja",
          icon: Plus,
          onClick: openNewUnit,
        }}
        secondaryActions={
          <div className="flex items-center gap-2">
            {cities.length > 0 && (
              <Select value={cityFilter} onValueChange={setCityFilter}>
                <SelectTrigger className="h-11 sm:h-9 w-36 rounded-lg text-xs">
                  <SelectValue placeholder="Cidade" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas cidades</SelectItem>
                  {cities.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
              <SelectTrigger className="h-11 sm:h-9 w-36 rounded-lg text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos status</SelectItem>
                <SelectItem value="online">Online</SelectItem>
                <SelectItem value="paused">Pausadas</SelectItem>
                <SelectItem value="closed">Fechadas</SelectItem>
                <SelectItem value="inactive">Inativas</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
      />

      {/* 2. KPIs de Rede (3 blocos limpos) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-card space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Número de lojas</span>
          <div className="text-3xl font-bold font-mono tabular-nums text-foreground">
            {kpis.totalCount}
          </div>
          <span className="text-2xs text-muted-foreground">Unidades ativas no painel</span>
        </div>

        <div className="p-5 rounded-2xl bg-card space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            Fechadas ou pausadas
          </span>
          <div className="text-3xl font-bold font-mono tabular-nums text-foreground">
            {kpis.pausedOrClosedCount}
          </div>
          <span className="text-2xs text-muted-foreground">Requerem atenção operacional</span>
        </div>

        <div className="p-5 rounded-2xl bg-card space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Lojas conectadas</span>
          <div className="text-3xl font-bold font-mono tabular-nums text-foreground">
            {kpis.connectedPercent}%
          </div>
          <span className="text-2xs text-muted-foreground">
            {kpis.onlineCount} de {kpis.totalCount} operando online
          </span>
        </div>
      </div>

      {/* 2.5 Aba Horários em Lote */}
      {activeHubTab === "batch_hours" ? (
        <div className="p-5 rounded-2xl bg-card space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-foreground">Atualizar Horários em Lote</h2>
            <p className="text-xs text-muted-foreground">
              Defina o turno padrão de Segunda a Sábado e aplique simultaneamente nas unidades selecionadas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Abertura</Label>
              <Input
                type="time"
                value={batchStartTime}
                onChange={(e) => setBatchStartTime(e.target.value)}
                className="h-11 w-36 rounded-xl font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Fechamento</Label>
              <Input
                type="time"
                value={batchEndTime}
                onChange={(e) => setBatchEndTime(e.target.value)}
                className="h-11 w-36 rounded-xl font-mono text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {units.map((u: any) => {
              const checked = batchLocationIds.includes(u.id);
              return (
                <label
                  key={u.id}
                  className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 cursor-pointer min-h-11"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(c) =>
                      setBatchLocationIds((prev) =>
                        c ? [...prev, u.id] : prev.filter((id) => id !== u.id),
                      )
                    }
                  />
                  <span className="text-xs font-semibold text-foreground truncate">{u.label}</span>
                </label>
              );
            })}
          </div>
          <Button
            type="button"
            disabled={batchHoursMutation.isPending || batchLocationIds.length === 0}
            onClick={() => batchHoursMutation.mutate()}
            className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground cursor-pointer"
          >
            {batchHoursMutation.isPending
              ? "Aplicando..."
              : `Aplicar em ${batchLocationIds.length} loja(s)`}
          </Button>
        </div>
      ) : null}

      {/* 3. Lista de Estabelecimentos (Tabela Desktop + Cards Mobile) */}
      {isError ? (
        <ErrorState
          title="Falha ao carregar lojas"
          description="Verifique sua conexão e tente novamente."
          onRetry={() => refetch()}
        />
      ) : isLoading ? (
        <div className="p-6 rounded-2xl bg-card space-y-3">
          <div className="h-12 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
          <div className="h-12 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
        </div>
      ) : units.length === 0 ? (
        <EmptyState
          icon={Store}
          title="Nenhuma loja cadastrada"
          description="Adicione filiais e unidades para gerenciar estoque, equipe e vitrines próprias dentro do seu App Oficial."
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl bg-card overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Estabelecimento</TableHead>
                  <TableHead>Cidade</TableHead>
                  <TableHead>Equipe</TableHead>
                  <TableHead>Status online</TableHead>
                  <TableHead>Canais no App</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {units.map((u: any) => {
                  const isOnline = u.effective_status === "online";
                  return (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="size-10 rounded-xl bg-muted flex items-center justify-center shrink-0 overflow-hidden">
                            {u.logo_url || store?.logo_url ? (
                              <img
                                src={u.logo_url || store?.logo_url}
                                alt={u.label}
                                className="size-full object-cover"
                              />
                            ) : (
                              <Building2 className="size-4 text-muted-foreground" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-foreground">{u.label}</span>
                              {u.is_primary && (
                                <Badge variant="secondary" className="text-2xs">
                                  Matriz
                                </Badge>
                              )}
                            </div>
                            <span className="text-2xs font-mono text-muted-foreground block">
                              ID: {String(u.id).slice(0, 8)} {u.slug ? `• /${u.slug}` : ""}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-foreground">
                        {[u.city, u.state].filter(Boolean).join("/") || "--"}
                      </TableCell>
                      <TableCell className="text-xs font-mono tabular-nums text-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Users className="size-3.5 text-muted-foreground" />
                          {u.staff_count ?? 0}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-2 text-xs font-semibold">
                          <span
                            className={`size-2 rounded-full ${isOnline ? "bg-success" : "bg-destructive"}`}
                          />
                          {isOnline ? "Online" : u.effective_status === "paused" ? "Pausada" : "Offline"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          {u.expose_in_brand_app !== false && (
                            <Badge variant="outline" className="text-2xs">
                              Vitrine App
                            </Badge>
                          )}
                          {u.accepts_delivery !== false && (
                            <Badge variant="secondary" className="text-2xs">
                              Delivery
                            </Badge>
                          )}
                          {u.accepts_pickup !== false && (
                            <Badge variant="secondary" className="text-2xs">
                              Retirada
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              toggleStatusMutation.mutate({
                                locationId: u.id,
                                operationalStatus: isOnline ? "paused" : "online",
                              })
                            }
                            className="h-11 min-h-11 px-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                            title={isOnline ? "Pausar unidade" : "Ativar unidade"}
                          >
                            {isOnline ? (
                              <PauseCircle className="size-4 text-muted-foreground" />
                            ) : (
                              <PlayCircle className="size-4 text-success-strong" />
                            )}
                          </Button>
                          <Button
                            asChild
                            size="sm"
                            variant="ghost"
                            className="h-11 min-h-11 px-3 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Link to="/workspace/lojas/$locationId" params={{ locationId: u.id }}>
                              Detalhes
                            </Link>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => openEditUnit(u)}
                            className="h-11 min-h-11 px-3 text-xs font-semibold text-primary cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Settings className="size-3.5 mr-1" />
                            Configurações
                          </Button>
                          {units.length > 1 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => openCopyModal(u)}
                              className="h-11 min-h-11 px-2 text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Copy className="size-3.5 mr-1" />
                              Copiar
                            </Button>
                          )}
                          {store?.slug && u.slug && (
                            <Button
                              asChild
                              size="sm"
                              variant="ghost"
                              className="h-11 min-h-11 px-2 text-xs focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Link
                                to="/app/$slug"
                                params={{ slug: store.slug }}
                                search={{ unidade: u.slug } as any}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Abrir vitrine de ${u.label}`}
                              >
                                <ExternalLink className="size-3.5" />
                              </Link>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {units.map((u: any) => {
              const isOnline = u.effective_status === "online";
              return (
                <div key={u.id} className="p-4 rounded-2xl bg-card space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground">{u.label}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                        <MapPin className="size-3 shrink-0" />
                        {[u.city, u.state].filter(Boolean).join("/") || "--"}
                      </p>
                    </div>
                    <Badge variant={isOnline ? "secondary" : "destructive"} className="text-xs">
                      {isOnline ? "Online" : "Pausada"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-border/40">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => openEditUnit(u)}
                      className="flex-1 h-11 min-h-11 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Configurações
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        toggleStatusMutation.mutate({
                          locationId: u.id,
                          operationalStatus: isOnline ? "paused" : "online",
                        })
                      }
                      className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {isOnline ? "Pausar" : "Ativar"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Banner de Acesso à Franqueadora */}
      <div className="p-5 rounded-2xl bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="size-10 rounded-xl bg-muted flex items-center justify-center shrink-0">
            <Network className="size-5 text-primary" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-bold text-foreground">Modo Franqueadora</h2>
            <p className="text-xs text-muted-foreground">
              Gerencie unidades franqueadas com sistemas isolados, acompanhe royalties e publique catálogo mestre.
            </p>
          </div>
        </div>
        <Button
          asChild
          variant="outline"
          className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Link to={"/workspace/franquia" as any}>Abrir Franqueadora</Link>
        </Button>
      </div>

      {/* ── MODAL EDITOR DE UNIDADE COM PREVIEW AO VIVO (2 COLUNAS) ── */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-4xl max-h-screen-dvh overflow-y-auto pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {form.id ? `Detalhes da loja • ${form.label}` : "Nova Loja / Unidade"}
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-2">
            {/* Coluna Esquerda: Formulário da Loja */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Nome da loja / unidade</Label>
                  <Input
                    value={form.label}
                    onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
                    placeholder="Ex: Unidade Centro"
                    className="h-11 min-h-11 rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Slug da vitrine no App</Label>
                  <Input
                    value={form.slug}
                    onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                    placeholder="unidade-centro"
                    className="h-11 min-h-11 rounded-xl font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Cidade</Label>
                  <Input
                    value={form.city}
                    onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
                    placeholder="Cidade"
                    className="h-11 min-h-11 rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">UF</Label>
                  <Input
                    value={form.state}
                    maxLength={2}
                    onChange={(e) => setForm((p) => ({ ...p, state: e.target.value.toUpperCase() }))}
                    placeholder="SC"
                    className="h-11 min-h-11 rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Logradouro</Label>
                  <Input
                    value={form.street}
                    onChange={(e) => setForm((p) => ({ ...p, street: e.target.value }))}
                    placeholder="Av. Brasil"
                    className="h-11 min-h-11 rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Número</Label>
                  <Input
                    value={form.number}
                    onChange={(e) => setForm((p) => ({ ...p, number: e.target.value }))}
                    placeholder="120"
                    className="h-11 min-h-11 rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">WhatsApp da unidade</Label>
                  <Input
                    value={form.whatsappNumber}
                    onChange={(e) => setForm((p) => ({ ...p, whatsappNumber: e.target.value }))}
                    placeholder="(49) 99999-0000"
                    className="h-11 min-h-11 rounded-xl font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Valor mínimo do pedido (R$)</Label>
                  <Input
                    value={form.minOrderReais}
                    onChange={(e) => setForm((p) => ({ ...p, minOrderReais: e.target.value }))}
                    placeholder="20.00"
                    className="h-11 min-h-11 rounded-xl font-mono"
                  />
                </div>
              </div>

              {/* Telefones de Contato (até 3, estilo 99Food) */}
              <div className="space-y-2 pt-2 border-t border-border/40">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Telefones de contato (até 3)</Label>
                  {form.contactPhones.length < 3 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          contactPhones: [
                            ...p.contactPhones,
                            { type: "mobile", countryCode: "+55", number: "" },
                          ],
                        }))
                      }
                      className="h-11 min-h-11 text-xs font-semibold text-primary cursor-pointer"
                    >
                      + Adicionar telefone
                    </Button>
                  )}
                </div>
                {form.contactPhones.map((cp, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Select
                      value={cp.type}
                      onValueChange={(v) =>
                        setForm((p) => ({
                          ...p,
                          contactPhones: p.contactPhones.map((item, i) =>
                            i === idx ? { ...item, type: v as any } : item,
                          ),
                        }))
                      }
                    >
                      <SelectTrigger className="h-11 w-32 rounded-xl text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mobile">Celular</SelectItem>
                        <SelectItem value="landline">Fixo</SelectItem>
                        <SelectItem value="whatsapp">WhatsApp</SelectItem>
                        <SelectItem value="delivery_desk">Entregador</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      value={cp.number}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          contactPhones: p.contactPhones.map((item, i) =>
                            i === idx ? { ...item, number: e.target.value } : item,
                          ),
                        }))
                      }
                      placeholder="Número com DDD"
                      className="h-11 flex-1 rounded-xl font-mono text-xs"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remover telefone"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          contactPhones: p.contactPhones.filter((_, i) => i !== idx),
                        }))
                      }
                      className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>

              {/* Chaves Operacionais & Automação */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/40">
                <label className="flex items-center justify-between p-3 rounded-xl bg-muted/40 min-h-11 cursor-pointer">
                  <span className="text-xs font-medium">Exibir no App Oficial</span>
                  <Switch
                    checked={form.exposeInBrandApp}
                    onCheckedChange={(v) => setForm((p) => ({ ...p, exposeInBrandApp: v }))}
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-muted/40 min-h-11 cursor-pointer">
                  <span className="text-xs font-medium">Aceitar pedidos automaticamente</span>
                  <Switch
                    checked={form.autoAcceptOrders}
                    onCheckedChange={(v) => setForm((p) => ({ ...p, autoAcceptOrders: v }))}
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-muted/40 min-h-11 cursor-pointer">
                  <span className="text-xs font-medium">Delivery ativo</span>
                  <Switch
                    checked={form.acceptsDelivery}
                    onCheckedChange={(v) => setForm((p) => ({ ...p, acceptsDelivery: v }))}
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-muted/40 min-h-11 cursor-pointer">
                  <span className="text-xs font-medium">Retirada / Presencial</span>
                  <Switch
                    checked={form.acceptsPickup}
                    onCheckedChange={(v) => setForm((p) => ({ ...p, acceptsPickup: v }))}
                  />
                </label>
              </div>
            </div>

            {/* Coluna Direita: Preview Ao Vivo */}
            <div className="lg:col-span-5 lg:border-l lg:border-border/50 lg:pl-6">
              <StoreUnitLivePreview data={previewData} />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditorOpen(false)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={saveUnitMutation.isPending || !form.label.trim() || !form.city.trim()}
              onClick={() => saveUnitMutation.mutate(form)}
              className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground"
            >
              {saveUnitMutation.isPending ? "Salvando..." : "Salvar Loja"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── MODAL COPIAR CONFIGURAÇÕES ENTRE LOJAS ── */}
      <Dialog open={copyModalOpen} onOpenChange={setCopyModalOpen}>
        <DialogContent className="max-w-md pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Copiar configurações</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Blocos a copiar</Label>
              {[
                { key: "workingHours", label: "Horários de funcionamento" },
                { key: "deliveryAndMinOrder", label: "Delivery, retirada e valor mínimo" },
                { key: "orderAutomation", label: "Auto-aceite e tempo de preparo" },
                { key: "appProfile", label: "Visibilidade e perfil no App" },
                { key: "catalogOverrides", label: "Disponibilidade e preços por unidade" },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 cursor-pointer min-h-11"
                >
                  <Checkbox
                    checked={(copyBlocks as any)[item.key]}
                    onCheckedChange={(checked) =>
                      setCopyBlocks((prev) => ({ ...prev, [item.key]: Boolean(checked) }))
                    }
                  />
                  <span className="text-xs text-foreground">{item.label}</span>
                </label>
              ))}
            </div>

            <div className="space-y-2 pt-2 border-t border-border/40">
              <Label className="text-xs font-semibold">Lojas de destino</Label>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {units
                  .filter((u: any) => u.id !== copySourceId)
                  .map((u: any) => {
                    const checked = copyTargets.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 cursor-pointer min-h-11"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(c) =>
                            setCopyTargets((prev) =>
                              c ? [...prev, u.id] : prev.filter((id) => id !== u.id),
                            )
                          }
                        />
                        <span className="text-xs font-medium text-foreground">
                          {u.label} {u.city ? `• ${u.city}` : ""}
                        </span>
                      </label>
                    );
                  })}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCopyModalOpen(false)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={copySettingsMutation.isPending || copyTargets.length === 0}
              onClick={() => copySettingsMutation.mutate()}
              className="h-11 min-h-11 px-5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground"
            >
              {copySettingsMutation.isPending
                ? "Copiando..."
                : `Aplicar em ${copyTargets.length} loja(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

