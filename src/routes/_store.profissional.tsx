import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Clock,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Scissors,
  ShoppingBag,
  Trash2,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, ErrorState } from "@/components/state/states";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { buildComandaThermalReceipt } from "@/lib/comanda-receipt";
import { printThermalReceipt } from "@/lib/thermal-printer";
import type { ComandaExtraItem } from "@/lib/booking/belasis-booking-rules";
import { getUserSession } from "@/services/auth.functions";
import {
  listComandasHistory,
  listResources,
  listWorkspaceBookingServices,
  openStandaloneComanda,
  saveAppointmentExtraItems,
  updateAppointmentStatus,
} from "@/services/booking.functions";
import { listWorkspaceProductsForCombo } from "@/services/service-packages.functions";
import { getPosSettings } from "@/services/pdv.functions";

export const Route = createFileRoute("/_store/profissional")({
  head: () => ({ meta: [{ title: "App do Profissional | Comandas" }] }),
  beforeLoad: async ({ location }) => {
    let session: any = null;
    try {
      session = await getUserSession();
    } catch {
      session = null;
    }

    if (!session?.user) {
      throw redirect({
        to: "/entrar",
        search: { returnUrl: location.pathname },
      });
    }

    const hasStore =
      (session?.memberships && session.memberships.length > 0) ||
      Boolean(session?.store_id) ||
      ["store_owner", "owner", "platform_admin", "master"].includes(session?.role);

    if (!hasStore) {
      throw redirect({ to: "/criar-negocio" });
    }

    return { session };
  },
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      error={error}
      reset={reset}
      icon={Scissors}
      title="Instabilidade no App do Profissional"
      description="Não foi possível carregar suas comandas e atendimentos."
    />
  ),
  component: ProfissionalTerminalPage,
});

function ProfissionalTerminalPage() {
  const queryClient = useQueryClient();
  const routeCtx = Route.useRouteContext() as any;
  const currentUserId = routeCtx?.session?.user?.id || null;

  const [selectedAppt, setSelectedAppt] = useState<any | null>(null);
  const [scopeFilter, setScopeFilter] = useState<"mine" | "all">("all");
  const [draftExtras, setDraftExtras] = useState<ComandaExtraItem[]>([]);
  const [addKind, setAddKind] = useState<"product" | "service">("product");
  const [selectedItemId, setSelectedItemId] = useState("");

  const [isNewOpen, setIsNewOpen] = useState(false);
  const [newGuestName, setNewGuestName] = useState("");
  const [newNumber, setNewNumber] = useState("");
  const [newServiceId, setNewServiceId] = useState("");

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const { data: posSettings } = useQuery({
    queryKey: ["pro-app-pos-settings"],
    queryFn: () => getPosSettings().catch(() => null),
    staleTime: 60_000,
  });

  const { data: resourcesRes } = useQuery({
    queryKey: ["pro-app-resources"],
    queryFn: () => listResources().catch(() => ({ data: [] })),
    staleTime: 120_000,
  });
  const resources = (resourcesRes as any)?.data || [];
  const myResource = useMemo(
    () => resources.find((r: any) => r.employee_id && r.employee_id === currentUserId) || null,
    [resources, currentUserId],
  );

  const { data: comandasRes, isLoading, isError, refetch } = useQuery({
    queryKey: ["pro-app-comandas", todayIso, scopeFilter, myResource?.id],
    queryFn: () =>
      listComandasHistory({
        data: {
          date_from: `${todayIso}T00:00:00.000Z`,
          date_to: `${todayIso}T23:59:59.999Z`,
          status: "open",
          resource_id: scopeFilter === "mine" && myResource?.id ? myResource.id : null,
          limit: 100,
        },
      }),
    refetchInterval: 25_000,
    refetchIntervalInBackground: false,
  });
  const comandas = (comandasRes as any)?.data || [];

  const { data: products = [] } = useQuery({
    queryKey: ["pro-app-products"],
    queryFn: () => listWorkspaceProductsForCombo().catch(() => []),
    enabled: Boolean(selectedAppt),
    staleTime: 60_000,
  });

  const { data: servicesRes } = useQuery({
    queryKey: ["pro-app-services"],
    queryFn: () => listWorkspaceBookingServices({ data: { status: "active" } }).catch(() => ({ data: [] })),
    enabled: Boolean(selectedAppt) || isNewOpen,
    staleTime: 60_000,
  });
  const services = (servicesRes as any)?.data || [];

  const openDetail = (appt: any) => {
    setSelectedAppt(appt);
    setDraftExtras(Array.isArray(appt.extra_items) ? appt.extra_items : []);
    setSelectedItemId("");
  };

  const statusMutation = useMutation({
    mutationFn: (payload: { id: string; status: "checked_in" | "in_service" }) =>
      updateAppointmentStatus({ data: payload }),
    onSuccess: (_res, vars) => {
      toast.success(vars.status === "in_service" ? "Atendimento iniciado." : "Check-in registrado.");
      queryClient.invalidateQueries({ queryKey: ["pro-app-comandas"] });
      if (selectedAppt && selectedAppt.id === vars.id) {
        setSelectedAppt({ ...selectedAppt, status: vars.status });
      }
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar atendimento."),
  });

  const saveExtrasMutation = useMutation({
    mutationFn: () => {
      if (!selectedAppt?.id) throw new Error("Selecione uma comanda.");
      return saveAppointmentExtraItems({
        data: {
          id: selectedAppt.id,
          extra_items: draftExtras,
        },
      });
    },
    onSuccess: () => {
      toast.success("Itens enviados para o caixa!");
      queryClient.invalidateQueries({ queryKey: ["pro-app-comandas"] });
      queryClient.invalidateQueries({ queryKey: ["salon-comandas-appointments"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao salvar itens na comanda."),
  });

  const createComandaMutation = useMutation({
    mutationFn: () =>
      openStandaloneComanda({
        data: {
          guest_name: newGuestName.trim(),
          service_id: newServiceId || null,
          resource_id: myResource?.id || null,
          manual_comanda_number: newNumber.trim() || null,
        },
      }),
    onSuccess: (res) => {
      toast.success(res.comanda_number ? `Comanda ${res.comanda_number} aberta!` : "Comanda aberta!");
      setIsNewOpen(false);
      setNewGuestName("");
      setNewNumber("");
      setNewServiceId("");
      queryClient.invalidateQueries({ queryKey: ["pro-app-comandas"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao abrir comanda."),
  });

  const handleAddItem = () => {
    if (!selectedItemId) return;
    if (addKind === "product") {
      const prod = (products as any[]).find((p) => p.id === selectedItemId);
      if (!prod) return;
      setDraftExtras((prev) => [
        ...prev,
        {
          id: `prod_${prod.id}_${Date.now()}`,
          item_type: "product",
          reference_id: prod.id,
          title: prod.title || "Produto",
          quantity: 1,
          unit_price_cents: Number(prod.price_cents || 0),
          employee_id: currentUserId,
        },
      ]);
    } else {
      const svc = (services as any[]).find((s) => s.id === selectedItemId);
      if (!svc) return;
      setDraftExtras((prev) => [
        ...prev,
        {
          id: `svc_${svc.id}_${Date.now()}`,
          item_type: "service",
          reference_id: svc.id,
          title: svc.title || "Serviço Extra",
          quantity: 1,
          unit_price_cents: Number(svc.price_cents || 0),
          employee_id: currentUserId,
        },
      ]);
    }
    setSelectedItemId("");
  };

  const handlePrintConference = (appt: any) => {
    const baseTitle = appt.service_title || appt.booking_services?.title || "Atendimento";
    const basePrice = Number(appt.price_cents ?? appt.booking_services?.price_cents ?? 0);
    const receipt = buildComandaThermalReceipt({
      kind: "salon_comanda",
      isConference: true,
      storeName: appt.stores?.name || "Estabelecimento",
      id: appt.id,
      code: appt.comanda_number || undefined,
      date: appt.scheduled_at,
      customerName: appt.guest_name || "Cliente",
      professionalName: appt.booking_resources?.name || undefined,
      items: [
        { title: baseTitle, qty: 1, unitPriceCents: appt.pass_id ? 0 : basePrice, itemType: "service" },
        ...draftExtras.map((ex) => ({
          title: ex.title,
          qty: ex.quantity,
          unitPriceCents: ex.unit_price_cents,
          itemType: ex.item_type,
        })),
      ],
    });
    const width: "80mm" | "58mm" =
      (posSettings as any)?.print_paper_width === "58mm" ? "58mm" : "80mm";
    printThermalReceipt(receipt, width);
  };

  return (
    <div className="min-h-dvh bg-background text-foreground pb-24">
      <div className="sticky top-0 z-30 bg-background border-b border-border px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-10 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shrink-0">
            <Scissors className="size-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-bold text-sm leading-tight truncate">App do Profissional</h1>
            <p className="text-2xs text-muted-foreground truncate">Comandas e lançamentos do dia</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedAppt ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedAppt(null)}
              className="h-11 min-h-11 px-3 text-xs font-semibold gap-1 focus-visible:ring-2"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Voltar</span>
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Atualizar comandas"
                onClick={() => void refetch()}
                className="size-11 min-h-11 min-w-11 focus-visible:ring-2"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setIsNewOpen(true)}
                className="h-11 min-h-11 px-3 text-xs font-bold gap-1 focus-visible:ring-2"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Abrir</span>
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 space-y-4">
        {!selectedAppt ? (
          <>
            {myResource && (
              <div className="inline-flex rounded-lg border border-border overflow-hidden">
                <button
                  type="button"
                  onClick={() => setScopeFilter("mine")}
                  className={cn(
                    "h-11 min-h-11 px-4 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    scopeFilter === "mine" ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
                  )}
                >
                  Minhas
                </button>
                <button
                  type="button"
                  onClick={() => setScopeFilter("all")}
                  className={cn(
                    "h-11 min-h-11 px-4 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    scopeFilter === "all" ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
                  )}
                >
                  Todas
                </button>
              </div>
            )}

            {isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-xl bg-muted/40 animate-pulse motion-reduce:animate-none" />
                ))}
              </div>
            ) : isError ? (
              <ErrorState
                title="Falha ao carregar comandas"
                description="Verifique sua conexão e tente novamente."
                onRetry={() => void refetch()}
              />
            ) : comandas.length === 0 ? (
              <EmptyState
                title="Nenhuma comanda aberta"
                description="Abra uma comanda avulsa ou aguarde os atendimentos agendados para hoje."
                actionLabel="Abrir Comanda"
                onAction={() => setIsNewOpen(true)}
              />
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {comandas.map((appt: any) => (
                  <button
                    key={appt.id}
                    type="button"
                    onClick={() => openDetail(appt)}
                    className="w-full text-left rounded-xl border border-border/70 bg-card p-4 space-y-2 hover:border-primary/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {appt.comanda_number && (
                            <Badge variant="outline" className="text-2xs font-mono font-bold">
                              {appt.comanda_number}
                            </Badge>
                          )}
                          <span className="text-sm font-bold text-foreground truncate">
                            {appt.guest_name || "Cliente"}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {appt.service_title || appt.booking_services?.title || "Atendimento"}
                        </p>
                      </div>
                      <Badge variant="secondary" className="text-2xs shrink-0">
                        {appt.status === "in_service"
                          ? "Atendendo"
                          : appt.status === "checked_in"
                            ? "Recepção"
                            : "Agendada"}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {new Date(appt.scheduled_at).toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <span className="font-mono font-bold text-foreground">
                        {formatMoney(Number(appt.price_cents ?? appt.booking_services?.price_cents ?? 0))}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedAppt.comanda_number && (
                      <Badge variant="outline" className="text-xs font-mono font-bold">
                        {selectedAppt.comanda_number}
                      </Badge>
                    )}
                    <h2 className="text-base font-bold text-foreground truncate">
                      {selectedAppt.guest_name || "Cliente"}
                    </h2>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {selectedAppt.service_title || selectedAppt.booking_services?.title || "Atendimento"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handlePrintConference(selectedAppt)}
                  className="h-11 min-h-11 px-3 text-xs font-semibold gap-1 shrink-0 focus-visible:ring-2"
                >
                  <Printer className="size-4" aria-hidden="true" />
                  <span>Conferência</span>
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                {["pending", "confirmed"].includes(selectedAppt.status) && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={statusMutation.isPending}
                    onClick={() => statusMutation.mutate({ id: selectedAppt.id, status: "checked_in" })}
                    className="h-11 min-h-11 flex-1 text-xs font-semibold gap-2 focus-visible:ring-2"
                  >
                    <UserCheck className="size-4 text-primary" aria-hidden="true" />
                    <span>Check-in</span>
                  </Button>
                )}
                {selectedAppt.status !== "in_service" && (
                  <Button
                    type="button"
                    disabled={statusMutation.isPending}
                    onClick={() => statusMutation.mutate({ id: selectedAppt.id, status: "in_service" })}
                    className="h-11 min-h-11 flex-1 text-xs font-bold gap-2 focus-visible:ring-2"
                  >
                    <Play className="size-4" aria-hidden="true" />
                    <span>Iniciar Atendimento</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
              <h3 className="text-xs font-bold text-foreground flex items-center gap-2">
                <ShoppingBag className="size-4 text-primary" aria-hidden="true" />
                <span>Lançar Produto ou Serviço Extra</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Select
                  value={addKind}
                  onValueChange={(v) => {
                    setAddKind(v as "product" | "service");
                    setSelectedItemId("");
                  }}
                >
                  <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="product">Produto Homecare</SelectItem>
                    <SelectItem value="service">Serviço Extra</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={selectedItemId} onValueChange={setSelectedItemId}>
                  <SelectTrigger className="h-11 min-h-11 sm:col-span-2 text-xs focus-visible:ring-2">
                    <SelectValue placeholder="Selecione um item..." />
                  </SelectTrigger>
                  <SelectContent>
                    {addKind === "product"
                      ? (products as any[]).map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.title} — {formatMoney(Number(p.price_cents || 0))}
                          </SelectItem>
                        ))
                      : (services as any[]).map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.title} — {formatMoney(Number(s.price_cents || 0))}
                          </SelectItem>
                        ))}
                  </SelectContent>
                </Select>
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={!selectedItemId}
                onClick={handleAddItem}
                className="w-full h-11 min-h-11 text-xs font-bold gap-2 focus-visible:ring-2"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Adicionar à Comanda</span>
              </Button>

              {draftExtras.length > 0 && (
                <div className="divide-y divide-border/50 pt-2">
                  {draftExtras.map((item) => (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground truncate">
                        {item.quantity}x {item.title}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-bold">
                          {formatMoney(item.quantity * item.unit_price_cents)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remover ${item.title}`}
                          onClick={() => setDraftExtras((prev) => prev.filter((x) => x.id !== item.id))}
                          className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive focus-visible:ring-2"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <Button
                type="button"
                disabled={saveExtrasMutation.isPending}
                onClick={() => saveExtrasMutation.mutate()}
                className="w-full h-11 min-h-11 text-xs font-bold focus-visible:ring-2"
              >
                {saveExtrasMutation.isPending ? "Enviando..." : "Salvar Itens e Enviar ao Caixa"}
              </Button>

              <p className="text-2xs text-muted-foreground text-center">
                Fechamento financeiro e descontos são realizados exclusivamente no caixa da recepção.
              </p>
            </div>
          </div>
        )}
      </div>

      <Dialog open={isNewOpen} onOpenChange={setIsNewOpen}>
        <DialogContent className="sm:max-w-md bg-card">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Nova Comanda</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Abre o atendimento e envia imediatamente para o caixa.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label htmlFor="pro-new-guest" className="text-xs font-semibold">Cliente</Label>
              <Input
                id="pro-new-guest"
                value={newGuestName}
                onChange={(e) => setNewGuestName(e.target.value)}
                placeholder="Nome do cliente"
                className="h-11 min-h-11 text-sm focus-visible:ring-2"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pro-new-num" className="text-xs font-semibold">Nº Comanda (opcional)</Label>
              <Input
                id="pro-new-num"
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
                placeholder="Automático se vazio"
                className="h-11 min-h-11 text-xs font-mono focus-visible:ring-2"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Serviço</Label>
              <Select value={newServiceId} onValueChange={setNewServiceId}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2">
                  <SelectValue placeholder="Primeiro serviço ativo" />
                </SelectTrigger>
                <SelectContent>
                  {services.map((s: any) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setIsNewOpen(false)} className="h-11 min-h-11 text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!newGuestName.trim() || createComandaMutation.isPending}
              onClick={() => createComandaMutation.mutate()}
              className="h-11 min-h-11 text-xs font-bold"
            >
              {createComandaMutation.isPending ? "Abrindo..." : "Abrir Comanda"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
