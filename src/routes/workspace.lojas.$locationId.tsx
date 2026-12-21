import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Clock,
  DoorOpen,
  ExternalLink,
  Package,
  Plus,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  deleteStoreRoom,
  getCondoOperationsConfig,
  saveCondoPartnerRules,
  upsertStoreRoom,
} from "@/services/store-operations-setup.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ErrorState } from "@/components/state/states";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { StoreUnitLivePreview } from "@/components/workspace/stores/StoreUnitLivePreview";
import {
  assignStaffToStoreUnitsFn,
  getStoreUnitDetailFn,
  listLocationProductOverridesFn,
  upsertLocationProductOverrideFn,
  upsertStoreUnitProfileFn,
} from "@/services/multi-store.functions";
import { formatMoney, parseReaisToCents } from "@/lib/money";

export const Route = createFileRoute("/workspace/lojas/$locationId")({
  head: () => ({ meta: [{ title: "Detalhes da Unidade | Workspace Waesy" }] }),
  component: WorkspaceStoreUnitDetailPage,
});

const WEEK_DAYS = [
  { key: "mon", label: "Segunda-feira" },
  { key: "tue", label: "Terça-feira" },
  { key: "wed", label: "Quarta-feira" },
  { key: "thu", label: "Quinta-feira" },
  { key: "fri", label: "Sexta-feira" },
  { key: "sat", label: "Sábado" },
  { key: "sun", label: "Domingo" },
] as const;

type UnitTabId = "hours" | "team" | "catalog" | "rooms";

function WorkspaceStoreUnitDetailPage() {
  const { locationId } = Route.useParams();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<UnitTabId>("hours");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [workingHours, setWorkingHours] = useState<
    Record<string, { open: boolean; start: string; end: string }>
  >({});
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [roomName, setRoomName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [roomCapacity, setRoomCapacity] = useState("1");
  const [roomSplitMode, setRoomSplitMode] = useState<"percentage" | "fixed_monthly" | "fixed_per_service">("percentage");
  const [roomPartnerPct, setRoomPartnerPct] = useState("70");
  const [roomFixedFeeReais, setRoomFixedFeeReais] = useState("0");

  const { data: condoConfig, refetch: refetchCondo } = useQuery({
    queryKey: ["workspace-unit-condo-rooms", locationId],
    queryFn: () => getCondoOperationsConfig(),
    enabled: Boolean(locationId),
  });

  const unitRooms = useMemo(
    () =>
      ((condoConfig?.rooms || []) as any[]).filter(
        (r) => !r.location_id || r.location_id === locationId,
      ),
    [condoConfig?.rooms, locationId],
  );

  const saveRoomMutation = useMutation({
    mutationFn: () =>
      upsertStoreRoom({
        data: {
          locationId,
          name: roomName.trim(),
          code: roomCode.trim() || null,
          capacity: Math.max(1, Number(roomCapacity) || 1),
          splitMode: roomSplitMode,
          splitPartnerPct: Math.min(100, Math.max(0, Number(roomPartnerPct) || 70)),
          fixedFeeCents: parseReaisToCents(roomFixedFeeReais || "0", false) ?? 0,
        },
      }),
    onSuccess: () => {
      toast.success("Sala / cabine salva na unidade.");
      setRoomName("");
      setRoomCode("");
      setRoomCapacity("1");
      refetchCondo();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar sala."),
  });

  const deleteRoomMutation = useMutation({
    mutationFn: (id: string) => deleteStoreRoom({ data: { id } }),
    onSuccess: () => {
      toast.success("Sala removida.");
      refetchCondo();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao remover sala."),
  });

  const toggleCondoModeMutation = useMutation({
    mutationFn: (nextModel: "single" | "condo_salon_partner") =>
      saveCondoPartnerRules({
        data: {
          operationalModel: nextModel,
          perPartnerFeeCents: condoConfig?.rules?.per_partner_fee_cents || 0,
          defaultSplitMode: (condoConfig?.rules?.default_split_mode as any) || "percentage",
          defaultPartnerPct: condoConfig?.rules?.default_partner_pct ?? 70,
          defaultHostPct: condoConfig?.rules?.default_host_pct ?? 30,
          autoSplitPix: condoConfig?.rules?.auto_split_pix !== false,
          notes: condoConfig?.rules?.notes || null,
        },
      }),
    onSuccess: () => {
      toast.success("Modelo operacional da unidade atualizado.");
      refetchCondo();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar regras."),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["workspace-store-unit-detail", locationId],
    queryFn: () => getStoreUnitDetailFn({ data: { locationId } }),
  });

  const { data: catalogItems = [], isLoading: isCatalogLoading } = useQuery({
    queryKey: ["workspace-store-unit-catalog", locationId],
    queryFn: () => listLocationProductOverridesFn({ data: { locationId } }),
    enabled: Boolean(locationId),
  });

  useEffect(() => {
    if (!data?.unit) return;
    const raw = (data.unit.working_hours as Record<string, any>) || {};
    const normalized: Record<string, { open: boolean; start: string; end: string }> = {};
    for (const day of WEEK_DAYS) {
      const entry = raw[day.key];
      normalized[day.key] = {
        open: entry?.open !== false,
        start: entry?.start || "08:00",
        end: entry?.end || "18:00",
      };
    }
    setWorkingHours(normalized);
  }, [data?.unit]);

  const saveHoursMutation = useMutation({
    mutationFn: async () => {
      const u = data?.unit;
      if (!u) return;
      return upsertStoreUnitProfileFn({
        data: {
          id: u.id,
          label: u.label,
          slug: u.slug,
          isPrimary: Boolean(u.is_primary),
          city: u.city || "Cidade",
          state: u.state || "SC",
          street: u.street,
          number: u.number,
          neighborhood: u.neighborhood,
          zipcode: u.zipcode,
          whatsappNumber: u.whatsapp_number,
          minOrderCents: u.min_order_cents || 0,
          operationalStatus: (u.operational_status as any) || "online",
          autoAcceptOrders: Boolean(u.auto_accept_orders),
          autoPrintOrders: Boolean(u.auto_print_orders),
          acceptsDelivery: u.accepts_delivery !== false,
          acceptsPickup: u.accepts_pickup !== false,
          exposeInBrandApp: u.expose_in_brand_app !== false,
          contactPhones: Array.isArray(u.contact_phones) ? u.contact_phones : [],
          workingHours,
        },
      });
    },
    onSuccess: () => {
      toast.success("Horários da unidade salvos com sucesso.");
      queryClient.invalidateQueries({ queryKey: ["workspace-store-unit-detail", locationId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar horários."),
  });

  const toggleMemberAccessMutation = useMutation({
    mutationFn: async (vars: { memberId: string; allowedLocationIds: string[] | null }) =>
      assignStaffToStoreUnitsFn({ data: vars }),
    onSuccess: () => {
      toast.success("Acesso do colaborador atualizado para esta unidade.");
      queryClient.invalidateQueries({ queryKey: ["workspace-store-unit-detail", locationId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar acesso."),
  });

  const saveProductOverrideMutation = useMutation({
    mutationFn: (vars: {
      productId: string;
      isAvailable: boolean;
      priceOverrideCents?: number | null;
    }) =>
      upsertLocationProductOverrideFn({
        data: {
          locationId,
          productId: vars.productId,
          isAvailable: vars.isAvailable,
          priceOverrideCents: vars.priceOverrideCents ?? null,
        },
      }),
    onSuccess: () => {
      toast.success("Disponibilidade / preço da unidade atualizado.");
      queryClient.invalidateQueries({ queryKey: ["workspace-store-unit-catalog", locationId] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar item da unidade."),
  });

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalogItems.filter((it: any) =>
      !q ? true : String(it.title || "").toLowerCase().includes(q),
    );
  }, [catalogItems, catalogSearch]);

  if (isError) {
    return (
      <ErrorState
        title="Não foi possível carregar os detalhes da unidade"
        description="Tente novamente ou volte para a Central de Lojas."
        onRetry={() => refetch()}
      />
    );
  }

  if (isLoading || !data?.unit) {
    return (
      <div className="p-6 rounded-2xl bg-card space-y-3">
        <div className="h-12 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
        <div className="h-48 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
      </div>
    );
  }

  const { unit, store, members } = data;

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-card">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            asChild
            variant="ghost"
            size="icon"
            aria-label="Voltar para Lojas"
            className="h-11 w-11 rounded-xl shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Link to="/workspace/lojas">
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-foreground truncate">{unit.label}</h1>
              {unit.is_primary && <Badge variant="secondary">Matriz</Badge>}
            </div>
            <p className="text-xs text-muted-foreground truncate">
              {[unit.street, unit.number, unit.city, unit.state].filter(Boolean).join(", ")}
            </p>
          </div>
        </div>

        {store?.slug && unit.slug && (
          <Button
            asChild
            variant="outline"
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Link
              to="/app/$slug"
              params={{ slug: store.slug }}
              search={{ unidade: unit.slug } as any}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>Abrir Vitrine no App</span>
              <ExternalLink className="size-3.5" />
            </Link>
          </Button>
        )}
      </div>

      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "hours", label: "Horários de Funcionamento", icon: Clock },
          { id: "team", label: "Equipe da Unidade", icon: Users, count: members.length },
          { id: "catalog", label: "Catálogo e Estoque", icon: Package, count: catalogItems.length },
          { id: "rooms", label: "Salas & Parceiros", icon: DoorOpen, count: unitRooms.length },
        ]}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as UnitTabId)}
        searchValue={activeTab === "catalog" ? catalogSearch : undefined}
        onSearchChange={activeTab === "catalog" ? setCatalogSearch : undefined}
        searchPlaceholder="Buscar produto na unidade..."
        primaryAction={
          activeTab === "hours"
            ? {
                label: saveHoursMutation.isPending ? "Salvando..." : "Salvar Horários",
                icon: Save,
                onClick: () => saveHoursMutation.mutate(),
                disabled: saveHoursMutation.isPending,
              }
            : undefined
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-4">
          {activeTab === "hours" && (
            <div className="p-5 rounded-2xl bg-card space-y-3">
              <h2 className="text-sm font-bold text-foreground">Turnos por Dia da Semana</h2>
              <div className="divide-y divide-border/40">
                {WEEK_DAYS.map((day) => {
                  const cfg = workingHours[day.key] || { open: true, start: "08:00", end: "18:00" };
                  return (
                    <div
                      key={day.key}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <label className="flex items-center gap-3 min-h-11 cursor-pointer">
                        <Switch
                          checked={cfg.open}
                          onCheckedChange={(checked) =>
                            setWorkingHours((prev) => ({
                              ...prev,
                              [day.key]: { ...cfg, open: checked },
                            }))
                          }
                        />
                        <span className="text-xs font-semibold text-foreground">{day.label}</span>
                      </label>

                      {cfg.open ? (
                        <div className="flex items-center gap-2">
                          <Input
                            type="time"
                            value={cfg.start}
                            onChange={(e) =>
                              setWorkingHours((prev) => ({
                                ...prev,
                                [day.key]: { ...cfg, start: e.target.value },
                              }))
                            }
                            className="h-11 w-32 rounded-xl font-mono text-xs"
                          />
                          <span className="text-xs text-muted-foreground">até</span>
                          <Input
                            type="time"
                            value={cfg.end}
                            onChange={(e) =>
                              setWorkingHours((prev) => ({
                                ...prev,
                                [day.key]: { ...cfg, end: e.target.value },
                              }))
                            }
                            className="h-11 w-32 rounded-xl font-mono text-xs"
                          />
                        </div>
                      ) : (
                        <Badge variant="outline" className="text-xs">
                          Fechado
                        </Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "team" && (
            <div className="p-5 rounded-2xl bg-card space-y-3">
              <h2 className="text-sm font-bold text-foreground">
                Colaboradores Autorizados nesta Loja
              </h2>
              <div className="divide-y divide-border/40">
                {members.map((m: any) => {
                  const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
                  const allowedList: string[] | null = Array.isArray(m.allowed_location_ids)
                    ? m.allowed_location_ids
                    : null;
                  const isGlobal = !allowedList || allowedList.length === 0;
                  const hasAccess = isGlobal || allowedList.includes(locationId);
                  return (
                    <div
                      key={m.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">
                          {profile?.full_name || "Colaborador"}
                        </p>
                        <p className="text-2xs text-muted-foreground">
                          {m.role} • {isGlobal ? "Acesso a todas as lojas" : `${allowedList.length} loja(s) específica(s)`}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={hasAccess && !isGlobal ? "default" : "outline"}
                          disabled={toggleMemberAccessMutation.isPending}
                          onClick={() => {
                            if (isGlobal) {
                              toggleMemberAccessMutation.mutate({
                                memberId: m.id,
                                allowedLocationIds: [locationId],
                              });
                            } else if (allowedList.includes(locationId)) {
                              const next = allowedList.filter((id) => id !== locationId);
                              toggleMemberAccessMutation.mutate({
                                memberId: m.id,
                                allowedLocationIds: next.length > 0 ? next : null,
                              });
                            } else {
                              toggleMemberAccessMutation.mutate({
                                memberId: m.id,
                                allowedLocationIds: [...allowedList, locationId],
                              });
                            }
                          }}
                          className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {isGlobal
                            ? "Restringir a esta loja"
                            : hasAccess
                              ? "Liberar todas"
                              : "Adicionar a esta loja"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "catalog" && (
            <div className="p-5 rounded-2xl bg-card space-y-3">
              <h2 className="text-sm font-bold text-foreground">
                Disponibilidade, Preço e Estoque da Unidade
              </h2>
              {isCatalogLoading ? (
                <div className="h-32 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
              ) : (
                <div className="divide-y divide-border/40">
                  {filteredCatalog.map((item: any) => {
                    const draft =
                      priceDrafts[item.productId] ??
                      (item.priceOverrideCents != null
                        ? (item.priceOverrideCents / 100).toFixed(2)
                        : "");
                    return (
                      <div
                        key={item.productId}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-bold text-foreground truncate">{item.title}</p>
                          <div className="flex items-center gap-2 text-2xs font-mono text-muted-foreground">
                            <span>Base: {formatMoney(item.basePriceCents)}</span>
                            {item.unitStockQty != null && (
                              <Badge variant="outline" className="text-2xs">
                                Estoque loja: {item.unitStockQty} un.
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            value={draft}
                            onChange={(e) =>
                              setPriceDrafts((prev) => ({
                                ...prev,
                                [item.productId]: e.target.value,
                              }))
                            }
                            placeholder="Preço loja (R$)"
                            className="h-11 w-32 rounded-xl font-mono text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={saveProductOverrideMutation.isPending}
                            onClick={() => {
                              const parsed = draft.trim()
                                ? parseReaisToCents(draft, false)
                                : null;
                              saveProductOverrideMutation.mutate({
                                productId: item.productId,
                                isAvailable: item.isAvailable,
                                priceOverrideCents: parsed,
                              });
                            }}
                            className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold cursor-pointer"
                          >
                            Salvar Preço
                          </Button>
                          <label className="flex items-center gap-2 min-h-11 cursor-pointer">
                            <Switch
                              checked={item.isAvailable}
                              onCheckedChange={(checked) =>
                                saveProductOverrideMutation.mutate({
                                  productId: item.productId,
                                  isAvailable: checked,
                                  priceOverrideCents: item.priceOverrideCents,
                                })
                              }
                            />
                            <span className="text-xs font-semibold text-foreground">
                              {item.isAvailable ? "Ativo" : "Pausado"}
                            </span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === "rooms" && (
            <div className="p-5 rounded-2xl bg-card space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/40">
                <div>
                  <h2 className="text-sm font-bold text-foreground">
                    Salas, Cabines e Salão-Parceiro (Split Pix)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Gerencie salas de atendimento vinculadas a esta unidade e regras de repasse para parceiros.
                  </p>
                </div>
                <label className="flex items-center gap-2 min-h-11 cursor-pointer">
                  <Switch
                    checked={condoConfig?.operationalModel === "condo_salon_partner"}
                    disabled={toggleCondoModeMutation.isPending}
                    onCheckedChange={(checked) =>
                      toggleCondoModeMutation.mutate(checked ? "condo_salon_partner" : "single")
                    }
                  />
                  <span className="text-xs font-semibold text-foreground">
                    Modo Salão-Parceiro / Condomínio
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Nome da sala / cadeira</Label>
                  <Input
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="Ex: Consultório 01, Cadeira 02..."
                    className="h-11 rounded-xl text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Código</Label>
                  <Input
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value)}
                    placeholder="SALA-01"
                    className="h-11 rounded-xl font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Capacidade</Label>
                  <Input
                    type="number"
                    min={1}
                    value={roomCapacity}
                    onChange={(e) => setRoomCapacity(e.target.value)}
                    className="h-11 rounded-xl font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Modelo de Split</Label>
                  <Select value={roomSplitMode} onValueChange={(v: any) => setRoomSplitMode(v)}>
                    <SelectTrigger className="h-11 rounded-xl text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percentual (%)</SelectItem>
                      <SelectItem value="fixed_monthly">Aluguel Fixo Mensal</SelectItem>
                      <SelectItem value="fixed_per_service">Taxa Fixa por Atendimento</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Repasse Parceiro (%)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={roomPartnerPct}
                    onChange={(e) => setRoomPartnerPct(e.target.value)}
                    className="h-11 rounded-xl font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Taxa Fixa (R$)</Label>
                  <Input
                    value={roomFixedFeeReais}
                    onChange={(e) => setRoomFixedFeeReais(e.target.value)}
                    className="h-11 rounded-xl font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  disabled={saveRoomMutation.isPending || !roomName.trim()}
                  onClick={() => saveRoomMutation.mutate()}
                  className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
                >
                  <Plus className="size-4" />
                  <span>{saveRoomMutation.isPending ? "Adicionando..." : "Adicionar Sala"}</span>
                </Button>
              </div>

              <div className="divide-y divide-border/40">
                {unitRooms.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4">
                    Nenhuma sala cadastrada para esta unidade.
                  </p>
                ) : (
                  unitRooms.map((rm: any) => (
                    <div
                      key={rm.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">
                          {rm.name} {rm.code ? `(${rm.code})` : ""}
                        </p>
                        <p className="text-2xs text-muted-foreground font-mono">
                          Cap.: {rm.capacity} • Split: {rm.split_mode} ({rm.split_partner_pct}% parceiro
                          {rm.fixed_fee_cents > 0 ? ` • ${formatMoney(rm.fixed_fee_cents)}` : ""})
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Remover sala ${rm.name}`}
                        onClick={() => deleteRoomMutation.mutate(rm.id)}
                        className="size-11 min-h-11 min-w-11 rounded-xl text-destructive hover:bg-destructive/10 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Coluna Direita: Live Preview da Unidade */}
        <div className="lg:col-span-4 p-5 rounded-2xl bg-card">
          <StoreUnitLivePreview
            data={{
              label: unit.label,
              brandName: store?.name || "App Oficial",
              city: unit.city || undefined,
              state: unit.state || undefined,
              street: unit.street || undefined,
              number: unit.number || undefined,
              neighborhood: unit.neighborhood || undefined,
              description: unit.description || store?.description || undefined,
              logoUrl: unit.logo_url || store?.logo_url,
              coverUrl: unit.cover_url || store?.banner_url,
              minOrderCents: unit.min_order_cents || 0,
              whatsappNumber: unit.whatsapp_number || store?.phone,
              operationalStatus: unit.operational_status,
              acceptsDelivery: unit.accepts_delivery !== false,
              acceptsPickup: unit.accepts_pickup !== false,
            }}
          />
        </div>
      </div>
    </div>
  );
}
