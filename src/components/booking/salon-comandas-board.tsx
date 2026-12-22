import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  Receipt,
  Search,
  Ticket,
  UserCheck,
  Users,
} from "lucide-react";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState } from "@/components/state/states";
import { formatMoney } from "@/lib/money";
import { listAppointments, updateAppointmentStatus } from "@/services/booking.functions";
import { AppointmentCheckoutModal } from "./appointment-checkout-modal";
import { ManualAppointmentModal } from "./manual-appointment-modal";

export function SalonComandasBoard() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"open" | "completed" | "all">("open");
  const [checkoutAppt, setCheckoutAppt] = useState<any | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const {
    data: apptsRes,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["salon-comandas-appointments", todayIso],
    queryFn: () =>
      listAppointments({
        data: {
          date_from: `${todayIso}T00:00:00.000Z`,
          date_to: `${todayIso}T23:59:59.999Z`,
        },
      }),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const appointments = (apptsRes as any)?.data || [];

  const quickStatusMutation = useMutation({
    mutationFn: (payload: { id: string; status: "checked_in" | "in_service" }) =>
      updateAppointmentStatus({ data: payload }),
    onSuccess: () => {
      toast.success("Status da comanda atualizado!");
      queryClient.invalidateQueries({ queryKey: ["salon-comandas-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar comanda."),
  });

  const stats = useMemo(() => {
    const active = appointments.filter((a: any) =>
      ["pending", "confirmed", "checked_in", "in_service"].includes(a.status),
    );
    const inService = appointments.filter((a: any) => a.status === "in_service");
    const completed = appointments.filter((a: any) => a.status === "completed");
    const totalPaidCents = completed.reduce(
      (sum: number, a: any) =>
        sum + Number(a.final_total_cents ?? a.price_cents ?? a.booking_services?.price_cents ?? 0),
      0,
    );
    return {
      openCount: active.length,
      inServiceCount: inService.length,
      completedCount: completed.length,
      totalPaidCents,
    };
  }, [appointments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments.filter((a: any) => {
      if (statusFilter === "open" && !["pending", "confirmed", "checked_in", "in_service"].includes(a.status)) {
        return false;
      }
      if (statusFilter === "completed" && a.status !== "completed") {
        return false;
      }
      if (!q) return true;
      const name = String(a.guest_name || "").toLowerCase();
      const svc = String(a.service_title || a.booking_services?.title || "").toLowerCase();
      const pro = String(a.booking_resources?.name || "").toLowerCase();
      return name.includes(q) || svc.includes(q) || pro.includes(q);
    });
  }, [appointments, search, statusFilter]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["salon-comandas-appointments"] });
    queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
  };

  return (
    <div className="space-y-6">
      <WorkspaceCanonicalToolbar
        title="Comandas de Atendimento"
        viewModes={[
          { id: "open", label: `Em Aberto (${stats.openCount})`, icon: Receipt },
          { id: "completed", label: `Fechadas (${stats.completedCount})`, icon: CheckCircle2 },
          { id: "all", label: "Todas Hoje", icon: Clock },
        ]}
        activeViewMode={statusFilter}
        onViewModeChange={(mode) => setStatusFilter(mode as any)}
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-11 min-h-11 sm:h-9 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
            >
              <Link to="/workspace/agenda">
                <Calendar className="size-3.5 text-primary" aria-hidden="true" />
                <span>Abrir Agenda</span>
              </Link>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setIsNewModalOpen(true)}
              className="h-11 min-h-11 sm:h-9 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Nova Comanda</span>
            </Button>
          </div>
        }
      />

      {/* KPIs do Dia (Superfície única sem containeritis DL-31) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Comandas Abertas</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-foreground">{stats.openCount}</span>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Em Atendimento</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-primary">{stats.inServiceCount}</span>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Fechadas Hoje</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-foreground">{stats.completedCount}</span>
        </div>
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-1">
          <span className="text-xs font-medium text-muted-foreground block">Recebido Hoje</span>
          <span className="text-2xl font-bold font-mono tabular-nums text-foreground">
            {formatMoney(stats.totalPaidCents)}
          </span>
        </div>
      </div>

      {/* Busca */}
      <div className="relative max-w-md">
        <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar cliente, serviço ou profissional..."
          aria-label="Buscar comandas"
          className="h-11 min-h-11 pl-9 text-sm focus-visible:ring-2"
        />
      </div>

      {isError && (
        <ErrorState
          title="Falha ao carregar comandas"
          description={error instanceof Error ? error.message : "Não foi possível consultar as comandas de hoje."}
          onRetry={() => void refetch()}
        />
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-xl bg-muted/40 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Nenhuma comanda encontrada"
          description="Agendamentos de hoje e atendimentos de balcão aparecem aqui para lançamento de produtos homecare e fechamento."
          action={{
            label: "Abrir Nova Comanda",
            onClick: () => setIsNewModalOpen(true),
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filtered.map((appt: any) => {
            const title = appt.service_title || appt.booking_services?.title || "Atendimento";
            const proName = appt.booking_resources?.name || "Sem profissional";
            const priceCents = Number(
              appt.final_total_cents ?? appt.price_cents ?? appt.booking_services?.price_cents ?? 0,
            );
            const isOpenComanda = ["pending", "confirmed", "checked_in", "in_service"].includes(appt.status);

            return (
              <div
                key={appt.id}
                className="rounded-xl border border-border/70 bg-card p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-foreground truncate">
                        {appt.guest_name || "Cliente"}
                      </h3>
                      <Badge variant={appt.status === "completed" ? "default" : "secondary"} className="text-2xs">
                        {appt.status === "in_service"
                          ? "Em Atendimento"
                          : appt.status === "checked_in"
                            ? "Na Recepção"
                            : appt.status === "completed"
                              ? "Fechada"
                              : "Agendada"}
                      </Badge>
                      {appt.pass_id && (
                        <Badge variant="outline" className="text-2xs gap-1">
                          <Ticket className="size-3" aria-hidden="true" />
                          Passe
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs font-medium text-foreground truncate">{title}</p>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {format(new Date(appt.scheduled_at), "HH:mm")}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="size-3.5" aria-hidden="true" />
                        {proName}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-base font-bold font-mono tabular-nums text-foreground">
                      {formatMoney(priceCents)}
                    </span>
                    {appt.payment_method && appt.status === "completed" && (
                      <span className="block text-2xs text-muted-foreground uppercase">
                        {appt.payment_method}
                      </span>
                    )}
                  </div>
                </div>

                {isOpenComanda && (
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/40">
                    {["pending", "confirmed"].includes(appt.status) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={quickStatusMutation.isPending}
                        onClick={() => quickStatusMutation.mutate({ id: appt.id, status: "checked_in" })}
                        className="h-11 min-h-11 sm:h-9 px-3 text-xs font-semibold gap-1.5 focus-visible:ring-2"
                      >
                        <UserCheck className="size-3.5 text-primary" aria-hidden="true" />
                        <span>Check-in</span>
                      </Button>
                    )}
                    {appt.status === "checked_in" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={quickStatusMutation.isPending}
                        onClick={() => quickStatusMutation.mutate({ id: appt.id, status: "in_service" })}
                        className="h-11 min-h-11 sm:h-9 px-3 text-xs font-semibold gap-1.5 focus-visible:ring-2"
                      >
                        <Play className="size-3.5 text-primary" aria-hidden="true" />
                        <span>Iniciar</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setCheckoutAppt(appt)}
                      className="h-11 min-h-11 sm:h-9 px-4 text-xs font-bold gap-1.5 focus-visible:ring-2"
                    >
                      <Receipt className="size-3.5" aria-hidden="true" />
                      <span>Fechar Comanda</span>
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <AppointmentCheckoutModal
        isOpen={Boolean(checkoutAppt)}
        onClose={() => setCheckoutAppt(null)}
        appointment={checkoutAppt}
        onSuccess={invalidateAll}
      />

      <ManualAppointmentModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onSuccess={invalidateAll}
      />
    </div>
  );
}
