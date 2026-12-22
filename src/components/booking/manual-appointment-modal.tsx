import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Calendar, Clock, User, Phone, DollarSign, Store, FileText, Search, Zap } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  listWorkspaceBookingServices,
  listResources,
  getAvailableSlots,
  createManualAppointment,
} from "@/services/booking.functions";
import { listCustomers } from "@/services/crm.functions";
import { listStoreUnitsOverviewFn } from "@/services/multi-store.functions";
import { normalizeStoreUnitsList } from "@/lib/multi-store-units";

export interface ManualAppointmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialDate?: Date;
}

export function ManualAppointmentModal({
  isOpen,
  onClose,
  onSuccess,
  initialDate,
}: ManualAppointmentModalProps) {
  const queryClient = useQueryClient();

  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [selectedResourceId, setSelectedResourceId] = useState<string>("");
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [crmQuery, setCrmQuery] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => {
    return (initialDate || new Date()).toISOString().split("T")[0];
  });
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [isOverbookingFit, setIsOverbookingFit] = useState(false);
  const [manualTime, setManualTime] = useState("14:00");
  const [paymentStatus, setPaymentStatus] = useState<"pay_at_location" | "paid">("pay_at_location");
  const [notes, setNotes] = useState("");
  const [formulaNotes, setFormulaNotes] = useState("");

  const { data: crmCustomersRes } = useQuery({
    queryKey: ["booking-modal-crm-customers", crmQuery],
    queryFn: () => listCustomers({ data: { search: crmQuery.trim() || undefined, limit: 8 } } as any).catch(() => []),
    enabled: isOpen && crmQuery.trim().length >= 2,
    staleTime: 30_000,
  });
  const crmMatches = Array.isArray(crmCustomersRes)
    ? crmCustomersRes
    : Array.isArray((crmCustomersRes as any)?.data)
      ? (crmCustomersRes as any).data
      : [];

  // 1. Carregar serviços ativos da loja
  const { data: servicesRes } = useQuery({
    queryKey: ["booking-services-store"],
    queryFn: () => listWorkspaceBookingServices({ data: { status: "active" } }),
    enabled: isOpen,
  });
  const services = servicesRes?.data || [];

  // Auto-selecionar primeiro serviço se não houver
  React.useEffect(() => {
    if (services.length > 0 && !selectedServiceId) {
      setSelectedServiceId(services[0].id);
    }
  }, [services, selectedServiceId]);

  const { data: storeUnits = [] } = useQuery({
    queryKey: ["booking-modal-store-units"],
    queryFn: async () => normalizeStoreUnitsList(await listStoreUnitsOverviewFn().catch(() => ({ units: [] }))),
    enabled: isOpen,
    staleTime: 120_000,
  });

  React.useEffect(() => {
    if (!selectedLocationId && (storeUnits as any[]).length > 0) {
      const primary = (storeUnits as any[]).find((u) => u.is_primary) || (storeUnits as any[])[0];
      if (primary?.id) setSelectedLocationId(primary.id);
    }
  }, [storeUnits, selectedLocationId]);

  // 2. Carregar recursos / profissionais da loja
  const { data: resourcesRes } = useQuery({
    queryKey: ["booking-resources-store"],
    queryFn: () => listResources(),
    enabled: isOpen,
  });
  const resources = resourcesRes?.data || [];
  const professionals = resources.filter((r: any) => !r.resource_type || r.resource_type === "person");
  const physicalSpaces = resources.filter((r: any) => r.resource_type === "room" || r.resource_type === "equipment");

  // 3. Consultar horários disponíveis
  const { data: slotsResult, isLoading: isLoadingSlots } = useQuery({
    queryKey: ["service-slots", selectedServiceId, selectedDate, selectedResourceId],
    queryFn: () =>
      getAvailableSlots({
        data: {
          service_id: selectedServiceId,
          date: selectedDate,
          resource_id: selectedResourceId || undefined,
        },
      }),
    enabled: isOpen && Boolean(selectedServiceId && selectedDate),
  });

  const slots = slotsResult?.data || [];
  const selectedService = services.find((s: any) => s.id === selectedServiceId);

  // 4. Mutação de criação
  const createMutation = useMutation({
    mutationFn: () => {
      const scheduledIso = isOverbookingFit
        ? `${selectedDate}T${manualTime}:00.000Z`
        : selectedSlot || `${selectedDate}T14:00:00.000Z`;

      return createManualAppointment({
        data: {
          service_id: selectedServiceId,
          resource_id: selectedResourceId || undefined,
          location_id: selectedLocationId || null,
          customer_id: selectedCustomerId || null,
          guest_name: guestName.trim(),
          guest_phone: guestPhone.trim(),
          scheduled_at: scheduledIso,
          payment_status: paymentStatus,
          notes: notes.trim() || undefined,
          formula_notes: formulaNotes.trim() || undefined,
          allow_overbooking: isOverbookingFit,
          is_walk_in: !selectedCustomerId,
        },
      });
    },
    onSuccess: () => {
      toast.success(isOverbookingFit ? "Encaixe cadastrado com sucesso!" : "Agendamento cadastrado com sucesso!");
      queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
      queryClient.invalidateQueries({ queryKey: ["salon-comandas-appointments"] });
      onSuccess?.();
      handleClose();
    },
    onError: (err: any) => {
      toast.error(err.message || "Erro ao criar agendamento.");
    },
  });

  const handleClose = () => {
    setSelectedCustomerId(null);
    setCrmQuery("");
    setGuestName("");
    setGuestPhone("");
    setSelectedSlot(null);
    setIsOverbookingFit(false);
    setNotes("");
    setFormulaNotes("");
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="max-w-xl max-h-screen overflow-y-auto p-4 sm:p-6 rounded-lg bg-card border border-border">
        <DialogHeader className="space-y-1 text-left pb-3 border-b border-border/40">
          <DialogTitle className="text-base font-bold text-foreground">
            Novo Agendamento Manual (Recepção / Walk-in)
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Cadastre atendimentos presenciais, telefônicos ou de encaixe garantindo o bloqueio do horário na vitrine.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Busca rápida no CRM (evita redigitar cliente recorrente) */}
          <div className="space-y-1.5">
            <Label htmlFor="manual-crm-search" className="text-xs font-bold text-foreground">
              Buscar Cliente Cadastrado (CRM)
            </Label>
            <div className="relative">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden="true" />
              <Input
                id="manual-crm-search"
                placeholder="Digite nome ou telefone para preencher automaticamente..."
                value={crmQuery}
                onChange={(e) => setCrmQuery(e.target.value)}
                className="pl-9 h-11 min-h-11 text-xs rounded-lg focus-visible:ring-2"
              />
            </div>
            {crmMatches.length > 0 && (
              <div className="rounded-lg border border-border/70 bg-muted/30 divide-y divide-border/40 max-h-32 overflow-y-auto">
                {crmMatches.slice(0, 5).map((c: any) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedCustomerId(c.profile_id || c.user_id || null);
                      setGuestName(c.full_name || c.name || "");
                      setGuestPhone(c.phone || c.whatsapp || "");
                      setCrmQuery("");
                    }}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-muted flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="font-semibold text-foreground truncate">{c.full_name || c.name || "Cliente"}</span>
                    <span className="font-mono text-muted-foreground shrink-0">{c.phone || c.whatsapp || ""}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Dados do Cliente */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Nome do Cliente *</Label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  placeholder="Nome completo ou de chamada"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="pl-9 h-10 text-xs rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">WhatsApp / Telefone *</Label>
              <div className="relative">
                <Phone className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  placeholder="(49) 99999-9999"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  className="pl-9 h-10 text-xs rounded-lg font-mono"
                />
              </div>
            </div>
          </div>

          {/* Unidade / Loja (quando Multi-Unidade) */}
          {(storeUnits as any[]).length > 1 && (
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Unidade / Filial</Label>
              <select
                value={selectedLocationId}
                onChange={(e) => setSelectedLocationId(e.target.value)}
                className="w-full h-11 min-h-11 px-3 rounded-lg border border-border bg-background text-xs font-semibold text-foreground"
              >
                {(storeUnits as any[]).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label || u.name} {u.city ? `— ${u.city}` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Seleção do Serviço e Profissional */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Serviço *</Label>
              <select
                value={selectedServiceId}
                onChange={(e) => {
                  setSelectedServiceId(e.target.value);
                  setSelectedSlot(null);
                }}
                className="w-full h-10 px-3 rounded-lg border border-border bg-background text-xs font-semibold text-foreground"
              >
                {services.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.duration_minutes || 60} min) — {formatMoney(s.price_cents || 0)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">
                {physicalSpaces.length > 0 ? "Profissional / Espaço" : "Profissional"}
              </Label>
              <select
                value={selectedResourceId}
                onChange={(e) => {
                  setSelectedResourceId(e.target.value);
                  setSelectedSlot(null);
                }}
                className="w-full h-10 px-3 rounded-lg border border-border bg-background text-xs text-foreground"
              >
                <option value="">Qualquer Profissional Disponível</option>
                {professionals.length > 0 && physicalSpaces.length > 0 ? (
                  <>
                    <optgroup label="Profissionais">
                      {professionals.map((r: any) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Salas & Equipamentos">
                      {physicalSpaces.map((r: any) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </optgroup>
                  </>
                ) : (
                  resources.map((r: any) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* Data e Horário */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold text-foreground">Data do Atendimento</Label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setSelectedSlot(null);
                }}
                className="h-9 px-3 rounded-lg border border-border bg-background text-xs font-mono text-foreground"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-bold text-foreground block">
                  {isOverbookingFit ? "Horário do Encaixe *" : "Horário Disponível *"}
                </Label>
                <label className="flex items-center gap-2 text-xs font-semibold text-primary cursor-pointer select-none">
                  <Checkbox
                    checked={isOverbookingFit}
                    onCheckedChange={(checked) => setIsOverbookingFit(Boolean(checked))}
                    aria-label="Ativar modo encaixe rápido"
                  />
                  <Zap className="size-3.5" aria-hidden="true" />
                  <span>Encaixe rápido (horário livre)</span>
                </label>
              </div>

              {isOverbookingFit ? (
                <div className="flex items-center gap-3 rounded-lg bg-muted/40 p-3">
                  <Label htmlFor="manual-fit-time" className="text-xs font-semibold text-foreground shrink-0">
                    Hora do Encaixe:
                  </Label>
                  <Input
                    id="manual-fit-time"
                    type="time"
                    value={manualTime}
                    onChange={(e) => setManualTime(e.target.value)}
                    className="h-11 min-h-11 w-32 text-xs font-mono focus-visible:ring-2"
                  />
                  <span className="text-2xs text-muted-foreground">
                    Permite encaixar fora da grade padrão sem bloquear a recepção.
                  </span>
                </div>
              ) : isLoadingSlots ? (
                <div className="p-4 text-center text-xs text-muted-foreground">
                  Consultando disponibilidade...
                </div>
              ) : slots.length === 0 ? (
                <div className="p-4 text-center rounded-lg bg-muted/20 border border-border/40 text-xs text-muted-foreground">
                  Nenhum horário livre encontrado para este dia.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-36 overflow-y-auto no-scrollbar p-1">
                  {slots.map((slotIso: string) => {
                    const slotTime = new Date(slotIso).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    });
                    const isSelected = selectedSlot === slotIso;

                    return (
                      <button
                        key={slotIso}
                        type="button"
                        onClick={() => setSelectedSlot(slotIso)}
                        className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                          "h-11 min-h-11 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer flex items-center justify-center",
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary shadow-xs"
                            : "bg-background border-border/60 text-foreground hover:bg-muted/50"
                        )}
                      >
                        {slotTime}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Pagamento & Observações */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Status do Pagamento</Label>
              <select
                value={paymentStatus}
                onChange={(e: any) => setPaymentStatus(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-border bg-background text-xs text-foreground"
              >
                <option value="pay_at_location">Cobrar na Recepção (Pagar no Local)</option>
                <option value="paid">Já Pago (PIX / Dinheiro / Cartão)</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground">Observações / Detalhes</Label>
              <Input
                placeholder="Ex: Cliente tem alergia a xampu mentolado..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="h-10 text-xs rounded-lg"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="manual-formula-notes" className="text-xs font-bold text-foreground">
              Fórmula / Protocolo Inicial (opcional)
            </Label>
            <Input
              id="manual-formula-notes"
              placeholder="Ex: Coloração 7.1 + OX 20vol (1:1,5) — 35 min"
              value={formulaNotes}
              onChange={(e) => setFormulaNotes(e.target.value)}
              className="h-11 min-h-11 text-xs rounded-lg focus-visible:ring-2"
            />
          </div>
        </div>

        <DialogFooter className="flex-row gap-2 pt-3 justify-end border-t border-border/40">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClose}
            className="h-11 min-h-11 rounded-lg text-xs font-semibold"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={
              !guestName.trim() ||
              !guestPhone.trim() ||
              (!isOverbookingFit && !selectedSlot) ||
              (isOverbookingFit && !manualTime) ||
              createMutation.isPending
            }
            onClick={() => createMutation.mutate()}
            className="h-11 min-h-11 rounded-lg text-xs font-bold bg-primary text-primary-foreground"
          >
            {createMutation.isPending
              ? "Cadastrando..."
              : isOverbookingFit
                ? "Confirmar Encaixe"
                : "Confirmar Agendamento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
