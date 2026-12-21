import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Calendar as CalendarIcon, Clock, CheckCircle2, FileText, Play, Ticket, ChevronLeft, ChevronRight, DollarSign, Users, MessageCircle, Smartphone, Plus, AlertTriangle, List, Kanban } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DigitalCompanionCard } from "@/components/documents/digital-companion-card";
import { format, addDays, subDays, isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale/pt-BR";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { playCashRegisterSound } from "@/lib/audio-chimes";

import { listAppointments, updateAppointmentStatus, listClinicalRecords, addClinicalRecord, reconcilePastAppointments } from "@/services/booking.functions";
import { checkInAppointment, markAppointmentNoShow } from "@/services/service-packages.functions";
import { BookingDossierModal } from "@/components/booking/booking-dossier-modal";
import { ManualAppointmentModal } from "@/components/booking/manual-appointment-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { FullViewportKanban } from "@/components/workspace/kanban/full-viewport-kanban";
import { ErrorState } from "@/components/state/states";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { AgendaHeatmap } from "@/components/workspace/AgendaHeatmap";
import { useNicheTranslation } from "@/hooks/use-niche-translation";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/agenda/")({
  head: () => ({ meta: [{ title: "Agenda | Workspace Waesy" }] }),
  component: () => (
    <NicheOperationalGuard
      requiredNiches={["services", "beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "vet_petshop", "pet", "education", "law_firm", "legal", "accounting", "automotive", "real_estate", "rental", "events", "gastronomy"]}
      toolTitle="Agenda & Agendamentos"
      toolDescription="O módulo de agendamentos e grade de horários é destinado a serviços, clínicas, barbearias, salões e atendimentos agendados."
    >
      <AdminAppointmentsPage />
    </NicheOperationalGuard>
  ),
});

function ClinicalRecordDrawer({
 appointmentId,
 isOpen,
 onClose,
 guestName,
 recordTitle = "Histórico de Atendimento",
 newRecordLabel = "Nova Anotação de Atendimento",
}: {
 appointmentId: string | null;
 isOpen: boolean;
 onClose: () => void;
 guestName: string;
 recordTitle?: string;
 newRecordLabel?: string;
}) {
 const queryClient = useQueryClient();
 const [content, setContent] = useState("");

 const { data: recordsRes, isLoading } = useQuery({
 queryKey: ["clinical-records", appointmentId],
 queryFn: () => listClinicalRecords({ data: { appointment_id: appointmentId! } }),
 enabled: !!appointmentId,
 });

 const addMutation = useMutation({
 mutationFn: async (text: string) => {
 return await addClinicalRecord({
 data: { appointment_id: appointmentId!, record_type: "anamnesis", content: text },
 });
 },
 onSuccess: () => {
 toast.success("Evolução salva!");
 setContent("");
 queryClient.invalidateQueries({ queryKey: ["clinical-records", appointmentId] });
 },
 onError: (e: any) => toast.error(e.message || "Erro ao salvar evolução"),
 });

 const records = recordsRes?.data || [];

 return (
 <Sheet open={isOpen} onOpenChange={(val) => !val && onClose()}>
 <SheetContent size="wide" className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl flex flex-col h-full overscroll-contain bg-card">
 <SheetHeader className="pb-3 ">
 <SheetTitle className="text-base font-bold text-foreground">{recordTitle}</SheetTitle>
 <SheetDescription className="text-xs text-muted-foreground">Histórico de atendimento de {guestName}</SheetDescription>
 </SheetHeader>
 <div className="flex-1 overflow-y-auto no-scrollbar py-4 space-y-3">
 {isLoading ? (
 <p className="text-xs text-muted-foreground">Carregando histórico...</p>
 ) : records.length === 0 ? (
 <div className="p-6 text-center border-0 rounded-lg bg-muted/20">
 <p className="text-xs text-muted-foreground">Nenhum registro anterior encontrado.</p>
 </div>
 ) : (
 records.map((r: any) => (
 <div key={r.id} className="bg-muted/40 p-4 rounded-lg text-xs space-y-2">
 <div className="flex justify-between items-center text-xs text-muted-foreground font-mono">
 <span>{format(new Date(r.created_at), "dd/MM/yyyy HH:mm")}</span>
 <span>{r.author?.full_name || r.author?.email || "Profissional"}</span>
 </div>
 <p className="whitespace-pre-wrap text-foreground">{r.content}</p>
 </div>
 ))
 )}
 </div>
 <div className="pt-3 mt-auto space-y-2">
 <label className="text-xs font-bold text-foreground block">{newRecordLabel}</label>
 <Textarea
 value={content}
 onChange={(e) => setContent(e.target.value)}
 placeholder="Descreva o procedimento realizado, produtos utilizados, observações..."
 className="h-20 text-xs rounded-lg"
 />
 <Button
 className="w-full h-10 rounded-lg text-xs font-bold min-h-11 sm:min-h-0"
 disabled={!content.trim() || addMutation.isPending}
 onClick={() => addMutation.mutate(content)}
 >
 Salvar Evolução
 </Button>
 </div>
 </SheetContent>
 </Sheet>
 );
}

function AdminAppointmentsPage() {
 const queryClient = useQueryClient();
 const routeCtx = Route.useRouteContext() as any;
 const { nicheId } = useNicheTranslation(routeCtx?.store ?? routeCtx?.activeStore);
 const isHealthNiche = ["healthcare", "dental", "psychology", "vet_petshop"].includes(nicheId);
 const isBeautyNiche = ["beauty_salon", "aesthetics_clinic", "barbershop"].includes(nicheId);
 const recordActionLabel = isHealthNiche ? "Prontuário" : isBeautyNiche ? "Ficha Técnica" : "Histórico";
 const recordDrawerTitle = isHealthNiche ? "Prontuário e Evolução" : isBeautyNiche ? "Ficha Técnica & Fórmulas" : "Histórico de Atendimento";
 const newRecordFieldLabel = isHealthNiche ? "Nova Evolução / Anamnese" : isBeautyNiche ? "Novo Registro / Fórmula" : "Nova Anotação de Atendimento";
 const passActionLabel = nicheId === "tourism" ? "Voucher" : "Comprovante";
 const [selectedDate, setSelectedDate] = useState<Date>(new Date());
 const [viewMode, setViewMode] = useState<"daily" | "table" | "kanban" | "heatmap">("daily");
 const [selectedAppt, setSelectedAppt] = useState<{ id: string; name: string } | null>(null);
 const [companionCardOpen, setCompanionCardOpen] = useState(false);
 const [companionData, setCompanionData] = useState<any>(null);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [selectedDossierAppt, setSelectedDossierAppt] = useState<any | null>(null);

 const handleOpenCompanion = (appt: any, resourceName: string) => {
 const serviceTitle = appt.booking_services?.title || "Atendimento";
 const dateFormatted = format(new Date(appt.scheduled_at), "dd/MM/yyyy 'às' HH:mm");
 const duration = `${appt.duration_minutes || 60} minutos`;
 const priceFormatted = appt.booking_services?.price_cents ? formatMoney(appt.booking_services.price_cents) : "Sob consulta";

 setCompanionData({
 niche: "service" as const,
 title: serviceTitle,
 subtitle: `Profissional: ${resourceName}`,
 code: `AGE-${(appt.id || "").slice(0, 6).toUpperCase()}`,
 companyName: appt.store?.name || "Espaço de Atendimento",
 companyLogoUrl: appt.store?.logo_url,
 participantsLabel: "Cliente",
 participants: [appt.guest_name || "Cliente"],
 sections: [
 {
 type: "service_item" as const,
 title: "Detalhes do Horário Confirmado",
 badge: appt.status === "confirmed" ? "Confirmado" : "Pendente",
 details: [
 { label: "Data e Horário", value: dateFormatted, highlight: true },
 { label: "Duração Estimada", value: duration },
 { label: "Valor do Serviço", value: priceFormatted },
 ...(appt.session_number ? [{ label: "Sessão do Pacote", value: `#${appt.session_number}` }] : []),
 ],
 },
 ],
 rules: [
 {
 title: "Tolerância e Chegada",
 description: "Recomendamos chegar com 10 minutos de antecedência. A tolerância máxima para atrasos é de 15 minutos.",
 highlight: true,
 },
 {
 title: "Reagendamento ou Cancelamento",
 description: "Caso precise remarcar, avise com no mínimo 24h de antecedência para liberar a vaga a outros clientes.",
 },
 ...(appt.booking_services?.preparation_notes ? [{
 title: "Orientações Pré-Atendimento",
 description: appt.booking_services.preparation_notes,
 }] : []),
 ],
 emergencyContacts: [
 {
 name: appt.store?.name || "Recepção / Atendimento",
 category: "Agendamentos & Recepção",
 phone: appt.store?.phone || appt.guest_phone || "(49) 99999-9999",
 whatsapp: true,
 is24h: false,
 },
 ],
 customWhatsAppText: `Olá, *${appt.guest_name || "Cliente"}*! Confirmamos seu agendamento de *${serviceTitle}* para *${dateFormatted}* com *${resourceName}*.\n\nLocal: ${appt.store?.name || "Nosso Espaço"}\nDuração: ${duration}\n\nQualquer dúvida ou necessidade de ajuste de horário, estamos à disposição!`,
 });
 setCompanionCardOpen(true);
 };

 const { data: appointmentsRes, isLoading, isError: isAppointmentsError, error: appointmentsError, refetch: refetchAppointments } = useQuery({
 queryKey: ["admin-appointments"],
 queryFn: () => listAppointments(),
 });

 const statusMutation = useMutation({
    mutationFn: async ({ id, status, passId }: { id: string; status: any; passId?: string | null }) => {
      if (passId && status === "completed") {
        return await checkInAppointment({ data: { appointment_id: id } });
      }
      if (passId && status === "no_show") {
        return await markAppointmentNoShow({
          data: {
            appointment_id: id,
            penalty_applied: true,
            reason: "Não comparecimento (No-Show) registrado na recepção",
          },
        });
      }
      return await updateAppointmentStatus({ data: { id, status } });
    },
    onSuccess: (_data, variables) => {
 if (variables.status === "completed") {
 playCashRegisterSound();
 toast.success("Atendimento concluído com sucesso!");
 } else if (variables.status === "cancelled") {
 toast.success("Agendamento cancelado. Saldo de sessões estornado quando aplicável.");
 } else {
 toast.success("Status atualizado!");
 }
 queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
 },
 onError: (e: any) => toast.error(e.message || "Erro ao atualizar status"),
 });

 const appointments = appointmentsRes?.data || [];

 const weekDays = useMemo(() => {
 return Array.from({ length: 7 }, (_, i) => addDays(subDays(selectedDate, 3), i));
 }, [selectedDate]);

 const filteredAppointments = useMemo(() => {
 return appointments.filter((appt: any) => {
 if (!appt.scheduled_at) return false;
 const apptDate = new Date(appt.scheduled_at);
 return isSameDay(apptDate, selectedDate);
 });
 }, [appointments, selectedDate]);

 const groupedAppointments = useMemo(() => {
 const map: Record<string, any[]> = {};
 filteredAppointments.forEach((appt: any) => {
 const resourceName = appt.booking_resources?.name || "Geral";
 if (!map[resourceName]) map[resourceName] = [];
 map[resourceName].push(appt);
 });
 return map;
 }, [filteredAppointments]);

   const pastUnresolvedAppointments = useMemo(() => {
    const now = new Date();
    return appointments.filter((appt: any) => {
      if (!appt.scheduled_at) return false;
      const apptDate = new Date(appt.scheduled_at);
      const duration = appt.duration_minutes || 60;
      const endDate = new Date(apptDate.getTime() + duration * 60000);
      return endDate < now && ["pending", "confirmed", "checked_in", "in_service"].includes(appt.status);
    });
  }, [appointments]);

  const reconcileMutation = useMutation({
    mutationFn: (action: "mark_completed" | "mark_no_show") =>
      reconcilePastAppointments({
        data: {
          action,
          appointment_ids: pastUnresolvedAppointments.map((a: any) => a.id),
        },
      }),
    onSuccess: (res) => {
      toast.success(`Fechamento de turno: ${res.updated_count} atendimento(s) atualizado(s)!`);
      queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
    },
    onError: (e: any) => toast.error(e.message || "Erro ao reconciliar agendamentos."),
  });

  const dayMetrics = useMemo(() => {
 const totalCount = filteredAppointments.length;
 const completedCount = filteredAppointments.filter((a: any) => a.status === "completed").length;
 const revenueCents = filteredAppointments
 .filter((a: any) => a.status !== "cancelled")
 .reduce((sum: number, a: any) => sum + (a.booking_services?.price_cents || 0), 0);
 return { totalCount, completedCount, revenueCents };
 }, [filteredAppointments]);

 const getStatusBadge = (status: string) => {
 switch (status) {
 case "pending":
 case "confirmed":
 return (
 <Badge variant="outline" className="bg-warning/10 text-warning-strong border-warning/20 text-xs font-bold">
 Agendado
 </Badge>
 );
 case "checked_in":
 return (
 <Badge variant="outline" className="bg-info/10 text-info border-info/20 text-xs font-bold">
 Na Recepção
 </Badge>
 );
 case "in_service":
 return (
 <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs font-bold">
 Em Atendimento
 </Badge>
 );
 case "completed":
 return (
 <Badge variant="outline" className="bg-success/10 text-success border-success/20 text-xs font-bold">
 Concluído
 </Badge>
 );
 case "no_show":
 return (
 <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-xs font-bold">
 Faltou
 </Badge>
 );
 case "cancelled":
 return (
 <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20 text-xs font-bold">
 Cancelado
 </Badge>
 );
 default:
 return <Badge variant="secondary" className="text-xs">{status}</Badge>;
 }
 };

 return (
 <div className="space-y-6 h-full flex flex-col">
 {isAppointmentsError && (
  <ErrorState
   title="Falha ao carregar agendamentos"
   description={appointmentsError instanceof Error ? appointmentsError.message : "Não foi possível consultar a agenda."}
   onRetry={() => void refetchAppointments()}
  />
 )}
 {/* ── Toolbar Canônica do Workspace (AGENTS.md B.26 & NC-002) ── */}
 <WorkspaceCanonicalToolbar
  title="Agenda"
  viewModes={[
   { id: "daily", label: "Grade Diária", icon: CalendarIcon },
   { id: "table", label: "Tabela Geral", icon: List },
   { id: "kanban", label: "Fila de Atendimento", icon: Kanban },
   { id: "heatmap", label: "Ocupação", icon: Clock },
  ]}
  activeViewMode={viewMode}
  onViewModeChange={(m) => setViewMode(m as any)}
  primaryAction={
   <div className="flex items-center gap-2">
    <Button asChild size="sm" variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9">
     <Link to="/workspace/pacotes">
      <Ticket className="size-3.5 text-primary" />
      <span>Pacotes e Passes</span>
     </Link>
    </Button>
    <Button asChild size="sm" variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9">
     <Link to="/workspace/agenda/recursos">
      <Users className="size-3.5 text-primary" />
      <span>Profissionais</span>
     </Link>
    </Button>
   </div>
  }
 />

      {viewMode === "heatmap" ? (
        <div className="space-y-4">
          <AgendaHeatmap
            appointments={appointments}
            onSlotClick={(dateStr) => {
              setSelectedDate(new Date(dateStr));
              setViewMode("daily");
            }}
          />
        </div>
      ) : viewMode === "table" ? (
        /* ── MODO TABELA GERAL (AUDITORIA DE HORÁRIOS EM LOTE) ── */
        <div className="rounded-2xl border border-border/70 bg-card overflow-hidden shadow-2xs">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-3">Data / Hora</TableHead>
                <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-3">Cliente</TableHead>
                <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-3">Serviço</TableHead>
                <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-3">Profissional</TableHead>
                <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-3">Valor</TableHead>
                <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-3 text-center">Status</TableHead>
                <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-3 text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {appointments.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-xs text-muted-foreground">
                    Nenhum agendamento registrado no sistema.
                  </TableCell>
                </TableRow>
              ) : (
                appointments.map((appt: any) => {
                  const resourceName = appt.booking_resources?.name || "Geral";
                  return (
                    <TableRow key={appt.id} className="hover:bg-muted/20 transition-colors">
                      <TableCell className="font-mono text-xs text-foreground font-semibold py-3">
                        {appt.scheduled_at ? format(new Date(appt.scheduled_at), "dd/MM/yyyy HH:mm") : "—"}
                      </TableCell>
                      <TableCell className="font-bold text-xs text-foreground py-3">
                        {appt.guest_name || "Cliente"}
                        {appt.guest_phone && (
                          <span className="block font-mono font-normal text-muted-foreground text-xs">{appt.guest_phone}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-foreground py-3">
                        <span className="font-semibold">{appt.booking_services?.title || "Atendimento"}</span>
                        <span className="block text-muted-foreground text-xs">{appt.duration_minutes || 60} min</span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground py-3">
                        {resourceName}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-bold text-foreground py-3">
                        {appt.booking_services?.price_cents ? formatMoney(appt.booking_services.price_cents) : "Sob consulta"}
                      </TableCell>
                      <TableCell className="text-center py-3">
                        {getStatusBadge(appt.status)}
                      </TableCell>
                      <TableCell className="text-right py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer"
                            onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })}
                          >
                            <FileText className="size-3.5 mr-1 text-primary" /> {recordActionLabel}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer"
                            onClick={() => handleOpenCompanion(appt, resourceName)}
                          >
                            {passActionLabel}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      ) : viewMode === "kanban" ? (
        /* ── MODO KANBAN (FILA DE ATENDIMENTO CANÔNICO) ── */
        <FullViewportKanban
          columns={[
            {
              id: "confirmed",
              title: "Agendados",
              color: "var(--warning)",
              headerMeta: <p className="text-2xs text-muted-foreground">Aguardando chegada</p>,
              items: appointments.filter((a: any) => a.status === "pending" || a.status === "confirmed"),
              emptyState: (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  Nenhum agendamento nesta fila
                </div>
              ),
              renderItem: (appt: any) => {
                const resourceName = appt.booking_resources?.name || "Geral";
                return (
                  <div
                    key={appt.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/waesy-kanban-id", appt.id);
                      e.dataTransfer.setData("text/plain", appt.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="p-4 rounded-xl border border-border/60 bg-card shadow-2xs hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-xs text-foreground truncate">
                        {appt.guest_name || "Cliente"}
                      </span>
                      <span className="text-xs font-mono font-bold text-muted-foreground shrink-0">
                        {appt.scheduled_at ? format(new Date(appt.scheduled_at), "HH:mm") : ""}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {appt.booking_services?.title || "Serviço"} • {resourceName}
                    </p>
                    <div className="flex items-center gap-2 pt-1 border-t border-border/30">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-11 min-h-11 text-xs font-semibold flex-1 rounded-md cursor-pointer focus-visible:ring-2"
                        onClick={() => statusMutation.mutate({ id: appt.id, status: "checked_in" })}
                      >
                        Check-in Recepção
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-11 min-h-11 min-w-11 rounded-md cursor-pointer focus-visible:ring-2"
                        onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })}
                        title="Prontuário"
                        aria-label={`Prontuário de ${appt.guest_name || "Cliente"}`}
                      >
                        <FileText className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              },
            },
            {
              id: "checked_in",
              title: "Na Recepção",
              color: "var(--info)",
              headerMeta: <p className="text-2xs text-muted-foreground">Check-in realizado</p>,
              items: appointments.filter((a: any) => a.status === "checked_in"),
              emptyState: (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  Nenhum agendamento nesta fila
                </div>
              ),
              renderItem: (appt: any) => {
                const resourceName = appt.booking_resources?.name || "Geral";
                return (
                  <div
                    key={appt.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/waesy-kanban-id", appt.id);
                      e.dataTransfer.setData("text/plain", appt.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="p-4 rounded-xl border border-border/60 bg-card shadow-2xs hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-xs text-foreground truncate">
                        {appt.guest_name || "Cliente"}
                      </span>
                      <span className="text-xs font-mono font-bold text-muted-foreground shrink-0">
                        {appt.scheduled_at ? format(new Date(appt.scheduled_at), "HH:mm") : ""}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {appt.booking_services?.title || "Serviço"} • {resourceName}
                    </p>
                    <div className="flex items-center gap-2 pt-1 border-t border-border/30">
                      <Button
                        size="sm"
                        className="h-11 min-h-11 text-xs font-semibold flex-1 rounded-md bg-primary text-primary-foreground cursor-pointer focus-visible:ring-2"
                        onClick={() => statusMutation.mutate({ id: appt.id, status: "in_service" })}
                      >
                        Iniciar Atendimento
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-11 min-h-11 min-w-11 rounded-md cursor-pointer focus-visible:ring-2"
                        onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })}
                        title="Prontuário"
                        aria-label={`Prontuário de ${appt.guest_name || "Cliente"}`}
                      >
                        <FileText className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              },
            },
            {
              id: "in_service",
              title: "Em Atendimento",
              color: "var(--primary)",
              headerMeta: <p className="text-2xs text-muted-foreground">Com especialista</p>,
              items: appointments.filter((a: any) => a.status === "in_service"),
              emptyState: (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  Nenhum agendamento nesta fila
                </div>
              ),
              renderItem: (appt: any) => {
                const resourceName = appt.booking_resources?.name || "Geral";
                return (
                  <div
                    key={appt.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/waesy-kanban-id", appt.id);
                      e.dataTransfer.setData("text/plain", appt.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="p-4 rounded-xl border border-border/60 bg-card shadow-2xs hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-xs text-foreground truncate">
                        {appt.guest_name || "Cliente"}
                      </span>
                      <span className="text-xs font-mono font-bold text-muted-foreground shrink-0">
                        {appt.scheduled_at ? format(new Date(appt.scheduled_at), "HH:mm") : ""}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {appt.booking_services?.title || "Serviço"} • {resourceName}
                    </p>
                    <div className="flex items-center gap-2 pt-1 border-t border-border/30">
                      <Button
                        size="sm"
                        className="h-11 min-h-11 text-xs font-semibold flex-1 rounded-md bg-success hover:bg-success/90 text-success-foreground cursor-pointer focus-visible:ring-2"
                        onClick={() => statusMutation.mutate({ id: appt.id, status: "completed", passId: appt.pass_id })}
                      >
                        Concluir Atendimento
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-11 min-h-11 min-w-11 rounded-md cursor-pointer focus-visible:ring-2"
                        onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })}
                        title="Prontuário"
                        aria-label={`Prontuário de ${appt.guest_name || "Cliente"}`}
                      >
                        <FileText className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              },
            },
            {
              id: "completed",
              title: "Concluídos",
              color: "var(--success)",
              headerMeta: <p className="text-2xs text-muted-foreground">Atendimento finalizado</p>,
              items: appointments.filter((a: any) => a.status === "completed"),
              emptyState: (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  Nenhum agendamento nesta fila
                </div>
              ),
              renderItem: (appt: any) => {
                const resourceName = appt.booking_resources?.name || "Geral";
                return (
                  <div
                    key={appt.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/waesy-kanban-id", appt.id);
                      e.dataTransfer.setData("text/plain", appt.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="p-4 rounded-xl border border-border/60 bg-card shadow-2xs hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-xs text-foreground truncate">
                        {appt.guest_name || "Cliente"}
                      </span>
                      <span className="text-xs font-mono font-bold text-muted-foreground shrink-0">
                        {appt.scheduled_at ? format(new Date(appt.scheduled_at), "HH:mm") : ""}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {appt.booking_services?.title || "Serviço"} • {resourceName}
                    </p>
                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-border/30">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-11 min-h-11 min-w-11 rounded-md cursor-pointer focus-visible:ring-2"
                        onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })}
                        title="Prontuário"
                        aria-label={`Prontuário de ${appt.guest_name || "Cliente"}`}
                      >
                        <FileText className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              },
            },
          ]}
          onDropItem={(apptId, targetStatus) => {
            const appt = appointments.find((a: any) => a.id === apptId);
            if (!appt || appt.status === targetStatus) return;
            statusMutation.mutate({
              id: appt.id,
              status: targetStatus,
              ...(targetStatus === "completed" ? { passId: (appt as any).pass_id } : {}),
            });
          }}
        />
      ) : (
        <>
 <div className="flex items-center justify-between gap-2 p-3 bg-card rounded-lg ">
 <Button
 variant="ghost"
 size="icon"
 onClick={() => setSelectedDate((prev) => subDays(prev, 1))}
 className="min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
 aria-label="Dia anterior"
 >
 <ChevronLeft className="size-4" />
 </Button>

 <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar flex-1 justify-center py-1">
 {weekDays.map((d, idx) => {
 const isSelected = isSameDay(d, selectedDate);
 const isToday = isSameDay(d, new Date());
 return (
 <button
 key={idx}
 type="button"
 onClick={() => setSelectedDate(d)}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "flex flex-col items-center justify-center min-w-14 sm:min-w-16 min-h-12 py-2 px-1 rounded-xl transition-colors duration-200 cursor-pointer",
 isSelected
 ? "bg-primary text-primary-foreground font-bold "
 : "hover:bg-muted/60 text-muted-foreground hover:text-foreground"
 )}
 >
 <span className="text-xs uppercase font-bold tracking-wider">
 {format(d, "EEE", { locale: ptBR })}
 </span>
 <span className="text-sm font-black mt-1 font-mono">
 {format(d, "dd")}
 </span>
 {isToday && !isSelected && (
 <span className="size-1 rounded-full bg-primary mt-1" />
 )}
 </button>
 );
 })}
 </div>

 <Button
 variant="ghost"
 size="icon"
 onClick={() => setSelectedDate((prev) => addDays(prev, 1))}
 className="min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
 aria-label="Próximo dia"
 >
 <ChevronRight className="size-4" />
 </Button>
 </div>

 <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
 <div className="p-4 rounded-lg bg-card flex items-center gap-3">
 <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
 <CalendarIcon className="size-5" />
 </div>
 <div>
 <p className="text-xs font-bold text-muted-foreground">Agendamentos</p>
 <p className="text-base font-black text-foreground font-mono">{dayMetrics.totalCount}</p>
 </div>
 </div>

 <div className="p-4 rounded-lg bg-card flex items-center gap-3">
 <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
 <CheckCircle2 className="size-5" />
 </div>
 <div>
 <p className="text-xs font-bold text-muted-foreground">Concluídos</p>
 <p className="text-base font-black text-foreground font-mono">{dayMetrics.completedCount}</p>
 </div>
 </div>

 <div className="col-span-2 sm:col-span-1 p-4 rounded-lg bg-card flex items-center gap-3">
 <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
 <DollarSign className="size-5" />
 </div>
 <div>
 <p className="text-xs font-bold text-muted-foreground">Previsão do Dia</p>
 <p className="text-base font-black text-foreground font-mono">
 {formatMoney(dayMetrics.revenueCents)}
 </p>
 </div>
 </div>
 </div>

 {isLoading ? (
 <div className="p-12 text-center text-xs text-muted-foreground">Carregando agendamentos...</div>
 ) : Object.keys(groupedAppointments).length === 0 ? (
 <div className="p-12 text-center border-0 rounded-lg bg-card space-y-2">
 <CalendarIcon className="size-8 mx-auto text-muted-foreground opacity-40" />
 <h3 className="text-sm font-bold text-foreground">Nenhum agendamento para este dia</h3>
 <p className="text-xs text-muted-foreground">
 Os horários marcados por clientes aparecerão aqui.
 </p>
 </div>
 ) : (
 <div className="flex-1 overflow-x-auto scroll-area-carousel no-scrollbar pb-4">
 <div className="flex gap-4 min-w-max items-start">
 {Object.keys(groupedAppointments).map((resourceName) => (
 <div
 key={resourceName}
 className="w-80 flex flex-col gap-3 bg-card rounded-lg p-4 "
 >
 <div className="flex items-center justify-between pb-2 ">
 <div className="flex items-center gap-2">
 <div className="size-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
 {resourceName.charAt(0)}
 </div>
 <h3 className="font-bold text-sm text-foreground">{resourceName}</h3>
 </div>
 <Badge variant="secondary" className="text-xs font-bold">
 {groupedAppointments[resourceName].length}
 </Badge>
 </div>

 <div className="space-y-3">
 {groupedAppointments[resourceName].map((appt: any) => (
 <div
 key={appt.id}
 className="p-4 rounded-lg bg-background space-y-3 hover:border-primary/40 transition-colors"
 >
 <div className="flex items-start justify-between gap-2">
 <div>
 <h4 className="font-bold text-xs text-foreground">
 {appt.booking_services?.title || "Atendimento"}
 </h4>
 {appt.pass_id && (
 <span className="inline-flex items-center gap-1 px-2 py-1 mt-1 rounded text-xs font-bold bg-primary/10 text-primary">
 <Ticket size={9} />
 Sessão #{appt.session_number || 1}
 </span>
 )}
 </div>
 {getStatusBadge(appt.status)}
 </div>

 <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
 <div className="flex items-center gap-1">
 <Clock className="size-3 text-primary" />
 <span>
 {format(new Date(appt.scheduled_at), "HH:mm")} -{""}
 {format(
 new Date(
 new Date(appt.scheduled_at).getTime() +
 (appt.duration_minutes || 60) * 60000,
 ),
 "HH:mm",
 )}
 </span>
 </div>
 {appt.booking_services?.price_cents && (
 <span className="font-bold text-foreground">
 {formatMoney(appt.booking_services.price_cents)}
 </span>
 )}
 </div>

 <div className="pt-2 flex items-center justify-between text-xs">
 <span className="font-semibold text-foreground truncate max-w-32">
 {appt.guest_name || "Cliente"}
 </span>
 <div className="flex items-center gap-1">
 {appt.guest_phone && (
 <a
 href={`https://api.whatsapp.com/send?phone=${appt.guest_phone.replace(/\D/g, "")}&text=${encodeURIComponent(
 `Olá, *${appt.guest_name || "Cliente"}*! Confirmamos seu agendamento de *${appt.booking_services?.title || "Atendimento"}* para *${format(new Date(appt.scheduled_at), "dd/MM 'às' HH:mm")}*. Qualquer dúvida estamos à disposição!`
 )}`}
 target="_blank"
 rel="noopener noreferrer"
 className="size-11 min-h-11 min-w-11 rounded-lg text-success hover:text-success hover:bg-success/10 flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 title="Enviar Lembrete"
 >
 <MessageCircle className="size-3.5" />
 </a>
 )}
 <Button
 variant="ghost"
 size="icon"
 className="size-11 min-h-11 min-w-11 rounded-lg text-success hover:text-success hover:bg-success/10 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 title="Abrir Cartão Digital 9:16 (WhatsApp)"
 onClick={() => handleOpenCompanion(appt, resourceName)}
 >
 <Smartphone className="size-3.5" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 title="Ver Prontuário / Evolução"
 onClick={() =>
 setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })
 }
 >
 <FileText className="size-3.5 text-primary" />
 </Button>
 </div>
 </div>

 {["pending", "confirmed"].includes(appt.status) && (
 <div className="flex flex-col gap-2 pt-1">
 <div className="grid grid-cols-2 gap-2">
 <Button
 size="sm"
 variant="outline"
 className="min-h-11 rounded-lg text-xs font-bold cursor-pointer"
 onClick={() =>
 statusMutation.mutate({ id: appt.id, status: "in_service" })
 }
 >
 <Play className="size-3 mr-1 text-primary" />
 Iniciar
 </Button>
 <Button
 size="sm"
 className="min-h-11 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
 onClick={() =>
 statusMutation.mutate({ id: appt.id, status: "completed", passId: appt.pass_id })
 }
 >
 <CheckCircle2 className="size-3 mr-1" />
 Concluir
 </Button>
 </div>
 <div className="flex items-center justify-between gap-1">
 <Button
 size="sm"
 variant="ghost"
 className="min-h-11 text-xs text-muted-foreground hover:text-destructive cursor-pointer px-2"
 onClick={() => statusMutation.mutate({ id: appt.id, status: "cancelled" })}
 >
 Cancelar
 </Button>
 <Button
 size="sm"
 variant="ghost"
 className="min-h-11 text-xs text-muted-foreground hover:text-destructive cursor-pointer px-2"
 onClick={() => statusMutation.mutate({ id: appt.id, status: "no_show", passId: appt.pass_id })}
 >
 Falta (No-Show)
 </Button>
 </div>
 </div>
 )}
 </div>
 ))}
 </div>
 </div>
 ))}
 </div>
 </div>
 )}
 </>
 )}

 {/* ── Dossiê Completo do Agendamento (DEC-275) ── */}
      <BookingDossierModal
        isOpen={Boolean(selectedDossierAppt)}
        onClose={() => setSelectedDossierAppt(null)}
        appointment={selectedDossierAppt}
        isStaff={true}
        onOpenClinicalRecords={(id, name) => setSelectedAppt({ id, name })}
        onUpdated={() => queryClient.invalidateQueries({ queryKey: ["admin-appointments"] })}
      />

      {/* ── Lançamento de Agendamento Manual (DEC-275) ── */}
      <ManualAppointmentModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        initialDate={selectedDate}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ["admin-appointments"] })}
      />

      <ClinicalRecordDrawer
 appointmentId={selectedAppt?.id || null}
 isOpen={Boolean(selectedAppt)}
 onClose={() => setSelectedAppt(null)}
 guestName={selectedAppt?.name || "Cliente"}
 recordTitle={recordDrawerTitle}
 newRecordLabel={newRecordFieldLabel}
 />

 {/* Modal do Cartão Digital 9:16 */}
 <Dialog open={companionCardOpen} onOpenChange={setCompanionCardOpen}>
 <DialogContent className="max-w-md p-0 overflow-hidden border-border bg-card rounded-lg sm:max-w-lg">
 <DialogHeader className="p-4 border-b border-border/70 bg-muted/30">
 <DialogTitle className="text-sm font-bold flex items-center gap-2">
 <Smartphone className="size-4 text-success" />
 Cartão Digital de Atendimento 9:16 (WhatsApp)
 </DialogTitle>
 </DialogHeader>
 <div className="p-4 max-h-full overflow-y-auto no-scrollbar flex justify-center">
 {companionData && (
 <DigitalCompanionCard {...companionData} />
 )}
 </div>
 </DialogContent>
 </Dialog>
 </div>
 );
}
