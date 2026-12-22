import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  MessageCircle,
  Plus,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
  addToBookingWaitlist,
  createResourceBlock,
  deleteResourceBlock,
  listBookingWaitlist,
  listResourceBlocks,
  listWorkspaceBookingServices,
  updateBookingWaitlistStatus,
} from "@/services/booking.functions";

const BLOCK_TYPE_LABELS: Record<string, string> = {
  break: "Intervalo / Almoço",
  day_off: "Folga",
  vacation: "Férias",
  maintenance: "Manutenção",
  meeting: "Reunião / Treinamento",
  other: "Outro Bloqueio",
};

const PERIOD_LABELS: Record<string, string> = {
  any: "Qualquer horário",
  morning: "Manhã",
  afternoon: "Tarde",
  evening: "Noite",
};

export function ResourceBlockModal({
  isOpen,
  onClose,
  resources,
  initialDate,
}: {
  isOpen: boolean;
  onClose: () => void;
  resources: any[];
  initialDate?: Date;
}) {
  const queryClient = useQueryClient();
  const baseDate = (initialDate || new Date()).toISOString().slice(0, 10);

  const [resourceId, setResourceId] = useState<string>("all");
  const [blockType, setBlockType] = useState<string>("break");
  const [blockDate, setBlockDate] = useState(baseDate);
  const [startTime, setStartTime] = useState("12:00");
  const [endTime, setEndTime] = useState("13:00");
  const [reason, setReason] = useState("");

  const { data: blocksRes } = useQuery({
    queryKey: ["booking-resource-blocks", blockDate],
    queryFn: () =>
      listResourceBlocks({
        data: {
          date_from: `${blockDate}T00:00:00.000Z`,
          date_to: `${blockDate}T23:59:59.999Z`,
        },
      }),
    enabled: isOpen,
  });
  const blocks = (blocksRes as any)?.data || [];

  const createMutation = useMutation({
    mutationFn: () =>
      createResourceBlock({
        data: {
          resource_id: resourceId === "all" ? null : resourceId,
          starts_at: `${blockDate}T${startTime}:00.000Z`,
          ends_at: `${blockDate}T${endTime}:00.000Z`,
          block_type: blockType as any,
          reason: reason.trim() || undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Bloqueio registrado! Horários fechados na agenda online.");
      setReason("");
      queryClient.invalidateQueries({ queryKey: ["booking-resource-blocks"] });
      queryClient.invalidateQueries({ queryKey: ["service-slots"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao criar bloqueio."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteResourceBlock({ data: { id } }),
    onSuccess: () => {
      toast.success("Bloqueio removido.");
      queryClient.invalidateQueries({ queryKey: ["booking-resource-blocks"] });
      queryClient.invalidateQueries({ queryKey: ["service-slots"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao remover bloqueio."),
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-dvh overflow-y-auto bg-card">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Ban className="size-4 text-primary" aria-hidden="true" />
            <span>Bloquear Horário na Agenda</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Bloqueie almoço, folga ou férias. Horários bloqueados somem automaticamente do agendamento online.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Profissional / Escopo</Label>
              <Select value={resourceId} onValueChange={setResourceId}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Profissional do bloqueio">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toda a loja / Equipe</SelectItem>
                  {resources.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Tipo</Label>
              <Select value={blockType} onValueChange={setBlockType}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Tipo de bloqueio">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(BLOCK_TYPE_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
            <div className="space-y-2">
              <Label htmlFor="block-date" className="text-xs font-semibold">
                Data
              </Label>
              <Input
                id="block-date"
                type="date"
                value={blockDate}
                onChange={(e) => setBlockDate(e.target.value)}
                className="h-11 min-h-11 text-xs focus-visible:ring-2"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="block-start" className="text-xs font-semibold">
                Início
              </Label>
              <Input
                id="block-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="h-11 min-h-11 text-xs focus-visible:ring-2"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="block-end" className="text-xs font-semibold">
                Término
              </Label>
              <Input
                id="block-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="h-11 min-h-11 text-xs focus-visible:ring-2"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="block-reason" className="text-xs font-semibold">
              Motivo (opcional)
            </Label>
            <Input
              id="block-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex: Almoço, curso técnico, consulta médica..."
              className="h-11 min-h-11 text-xs focus-visible:ring-2"
            />
          </div>

          <Button
            type="button"
            disabled={createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="w-full h-11 min-h-11 text-xs font-bold gap-2 focus-visible:ring-2"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>{createMutation.isPending ? "Bloqueando..." : "Salvar Bloqueio"}</span>
          </Button>

          {blocks.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-border/60">
              <p className="text-xs font-bold text-foreground">Bloqueios ativos em {blockDate}</p>
              <div className="space-y-2">
                {blocks.map((b: any) => (
                  <div
                    key={b.id}
                    className="rounded-lg bg-muted/40 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">
                        {b.booking_resources?.name || "Toda a loja"} • {BLOCK_TYPE_LABELS[b.block_type] || b.block_type}
                      </p>
                      <p className="text-muted-foreground font-mono">
                        {format(new Date(b.starts_at), "HH:mm")} – {format(new Date(b.ends_at), "HH:mm")}
                        {b.reason ? ` · ${b.reason}` : ""}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remover bloqueio"
                      onClick={() => deleteMutation.mutate(b.id)}
                      className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive focus-visible:ring-2"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} className="h-11 min-h-11 px-4 text-xs font-semibold">
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BookingWaitlistSheet({
  isOpen,
  onClose,
  resources,
}: {
  isOpen: boolean;
  onClose: () => void;
  resources: any[];
}) {
  const queryClient = useQueryClient();
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [serviceId, setServiceId] = useState<string>("none");
  const [resourceId, setResourceId] = useState<string>("none");
  const [preferredDate, setPreferredDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [preferredPeriod, setPreferredPeriod] = useState<"any" | "morning" | "afternoon" | "evening">("any");
  const [notes, setNotes] = useState("");

  const { data: waitlistRes, isLoading } = useQuery({
    queryKey: ["booking-waitlist"],
    queryFn: () => listBookingWaitlist({ data: { status: "all" } }),
    enabled: isOpen,
  });
  const entries = (waitlistRes as any)?.data || [];

  const { data: servicesRes } = useQuery({
    queryKey: ["waitlist-services"],
    queryFn: () => listWorkspaceBookingServices({ data: { status: "active" } }).catch(() => ({ data: [] })),
    enabled: isOpen,
    staleTime: 60_000,
  });
  const services = (servicesRes as any)?.data || [];

  const addMutation = useMutation({
    mutationFn: () =>
      addToBookingWaitlist({
        data: {
          guest_name: guestName.trim(),
          guest_phone: guestPhone.trim() || undefined,
          service_id: serviceId === "none" ? null : serviceId,
          resource_id: resourceId === "none" ? null : resourceId,
          preferred_date: preferredDate,
          preferred_period: preferredPeriod,
          notes: notes.trim() || undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Cliente adicionado à lista de espera!");
      setGuestName("");
      setGuestPhone("");
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["booking-waitlist"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao registrar na lista de espera."),
  });

  const statusMutation = useMutation({
    mutationFn: (payload: { id: string; status: "notified" | "booked" | "cancelled" }) =>
      updateBookingWaitlistStatus({ data: payload }),
    onSuccess: () => {
      toast.success("Lista de espera atualizada.");
      queryClient.invalidateQueries({ queryKey: ["booking-waitlist"] });
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar status."),
  });

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-xl flex flex-col h-full bg-card">
        <SheetHeader className="pb-3 border-b border-border/50">
          <SheetTitle className="flex items-center gap-2 text-base font-bold">
            <CalendarClock className="size-4 text-primary" aria-hidden="true" />
            <span>Lista de Espera</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Registre clientes aguardando encaixe e avise via WhatsApp assim que abrir vaga.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto py-4 space-y-5">
          {/* Formulário rápido */}
          <div className="rounded-xl bg-muted/40 p-4 space-y-3">
            <p className="text-xs font-bold text-foreground">Novo Cliente na Fila</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                placeholder="Nome do cliente *"
                aria-label="Nome do cliente"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                className="h-11 min-h-11 text-xs focus-visible:ring-2"
              />
              <Input
                placeholder="WhatsApp (ex: 49999999999)"
                aria-label="WhatsApp do cliente"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                className="h-11 min-h-11 text-xs focus-visible:ring-2"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Select value={serviceId} onValueChange={setServiceId}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Serviço desejado">
                  <SelectValue placeholder="Serviço (opcional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Qualquer serviço</SelectItem>
                  {services.map((s: any) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={resourceId} onValueChange={setResourceId}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Profissional desejado">
                  <SelectValue placeholder="Profissional (opcional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Qualquer profissional</SelectItem>
                  {resources.map((r: any) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Input
                type="date"
                aria-label="Data desejada"
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                className="h-11 min-h-11 text-xs focus-visible:ring-2"
              />
              <Select value={preferredPeriod} onValueChange={(v) => setPreferredPeriod(v as any)}>
                <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Período preferido">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PERIOD_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Input
              placeholder="Observação (ex: pode encaixar após 16h)"
              aria-label="Observação da lista de espera"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="h-11 min-h-11 text-xs focus-visible:ring-2"
            />

            <Button
              type="button"
              disabled={!guestName.trim() || addMutation.isPending}
              onClick={() => addMutation.mutate()}
              className="w-full h-11 min-h-11 text-xs font-bold gap-2 focus-visible:ring-2"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>{addMutation.isPending ? "Salvando..." : "Adicionar à Fila"}</span>
            </Button>
          </div>

          {/* Lista atual */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-foreground">
              Aguardando Vaga ({entries.filter((e: any) => e.status === "waiting" || e.status === "notified").length})
            </p>
            {isLoading ? (
              <p className="text-xs text-muted-foreground">Carregando fila...</p>
            ) : entries.length === 0 ? (
              <div className="rounded-xl bg-muted/30 p-6 text-center text-xs text-muted-foreground">
                Nenhum cliente na lista de espera.
              </div>
            ) : (
              entries.map((entry: any) => {
                const phoneDigits = String(entry.guest_phone || "").replace(/\D/g, "");
                const waUrl = phoneDigits
                  ? `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(
                      `Olá, *${entry.guest_name}*! Abriu um horário disponível na nossa agenda para *${entry.booking_services?.title || "seu atendimento"}* em *${entry.preferred_date}*. Deseja confirmar o encaixe?`,
                    )}`
                  : null;
                return (
                  <div key={entry.id} className="rounded-xl border border-border/60 bg-background p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{entry.guest_name}</p>
                        <p className="text-2xs text-muted-foreground flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3" aria-hidden="true" />
                            {entry.preferred_date} · {PERIOD_LABELS[entry.preferred_period] || entry.preferred_period}
                          </span>
                          {entry.booking_resources?.name && (
                            <span className="inline-flex items-center gap-1">
                              <Users className="size-3" aria-hidden="true" />
                              {entry.booking_resources.name}
                            </span>
                          )}
                        </p>
                        {entry.booking_services?.title && (
                          <p className="text-xs text-foreground mt-1">{entry.booking_services.title}</p>
                        )}
                        {entry.notes && <p className="text-2xs text-muted-foreground mt-1">{entry.notes}</p>}
                      </div>
                      <Badge variant={entry.status === "booked" ? "default" : "secondary"} className="text-2xs shrink-0">
                        {entry.status === "waiting"
                          ? "Aguardando"
                          : entry.status === "notified"
                            ? "Avisado"
                            : entry.status === "booked"
                              ? "Agendado"
                              : "Encerrado"}
                      </Badge>
                    </div>

                    {["waiting", "notified"].includes(entry.status) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {waUrl && (
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-11 min-h-11 sm:h-9 px-3 text-xs font-semibold gap-2"
                            onClick={() => statusMutation.mutate({ id: entry.id, status: "notified" })}
                          >
                            <a href={waUrl} target="_blank" rel="noopener noreferrer">
                              <MessageCircle className="size-3.5 text-success" aria-hidden="true" />
                              <span>Avisar Vaga</span>
                            </a>
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => statusMutation.mutate({ id: entry.id, status: "booked" })}
                          className="h-11 min-h-11 sm:h-9 px-3 text-xs font-semibold gap-2"
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          <span>Agendado</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => statusMutation.mutate({ id: entry.id, status: "cancelled" })}
                          className="h-11 min-h-11 sm:h-9 px-2 text-xs text-muted-foreground hover:text-destructive"
                        >
                          <XCircle className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
