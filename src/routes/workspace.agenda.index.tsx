import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Calendar as CalendarIcon, Clock, CheckCircle2, FileText, Play, Ticket, ChevronLeft, ChevronRight, DollarSign, Users, MessageCircle, Smartphone, Plus, AlertTriangle, List, Kanban, Search, X, Eye, UserCheck, Ban, CalendarClock, CalendarDays, Camera, FlaskConical, Receipt, ShieldCheck } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DigitalCompanionCard } from "@/components/documents/digital-companion-card";
import { format, addDays, subDays, isSameDay, startOfWeek, startOfMonth, endOfMonth, eachDayOfInterval, addMonths, subMonths } from "date-fns";
import { ptBR } from "date-fns/locale/pt-BR";
import { useState, useMemo, useCallback, useEffect } from "react";
import { toast } from "sonner";
import { playCashRegisterSound } from "@/lib/audio-chimes";

import { listAppointments, listResources, updateAppointmentStatus, listClinicalRecords, addClinicalRecord, updateAppointmentClinicalNotes, reconcilePastAppointments } from "@/services/booking.functions";
import { checkInAppointment, markAppointmentNoShow } from "@/services/service-packages.functions";
import { BookingDossierModal } from "@/components/booking/booking-dossier-modal";
import { ManualAppointmentModal } from "@/components/booking/manual-appointment-modal";
import { AppointmentCheckoutModal } from "@/components/booking/appointment-checkout-modal";
import { ResourceBlockModal, BookingWaitlistSheet } from "@/components/booking/resource-block-and-waitlist-modals";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ImageUpload } from "@/components/ui/image-upload";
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
 const [activeTab, setActiveTab] = useState<"records" | "formula">("records");
 const [recordType, setRecordType] = useState<"anamnesis" | "evolution" | "allergy_warning" | "general_note">("anamnesis");
 const [content, setContent] = useState("");
 const [beforePhotoUrl, setBeforePhotoUrl] = useState("");
 const [afterPhotoUrl, setAfterPhotoUrl] = useState("");
 const [consentSigner, setConsentSigner] = useState("");

 const [formulaNotes, setFormulaNotes] = useState("");
 const [returnDate, setReturnDate] = useState("");

 const { data: recordsRes, isLoading } = useQuery({
  queryKey: ["clinical-records", appointmentId],
  queryFn: () => listClinicalRecords({ data: { appointment_id: appointmentId! } }),
  enabled: !!appointmentId,
 });

 useEffect(() => {
  const meta = (recordsRes as any)?.clinicalMeta;
  if (meta) {
    setFormulaNotes(meta.formula_notes || "");
    setReturnDate(meta.return_reminder_at ? String(meta.return_reminder_at).slice(0, 10) : "");
  }
 }, [recordsRes]);

 const addMutation = useMutation({
  mutationFn: async () => {
    const attachments: Array<{ url: string; label: "before" | "after" | "exam" | "other"; caption?: string }> = [];
    if (beforePhotoUrl.trim()) {
      attachments.push({ url: beforePhotoUrl.trim(), label: "before", caption: "Antes" });
    }
    if (afterPhotoUrl.trim()) {
      attachments.push({ url: afterPhotoUrl.trim(), label: "after", caption: "Depois" });
    }
    return await addClinicalRecord({
      data: {
        appointment_id: appointmentId!,
        record_type: recordType,
        content: content.trim(),
        attachments: attachments.length > 0 ? attachments : undefined,
        consent_signer_name: consentSigner.trim() || undefined,
      },
    });
  },
  onSuccess: () => {
    toast.success("Registro clínico / anamnese salvo!");
    setContent("");
    setBeforePhotoUrl("");
    setAfterPhotoUrl("");
    setConsentSigner("");
    queryClient.invalidateQueries({ queryKey: ["clinical-records", appointmentId] });
  },
  onError: (e: any) => toast.error(e.message || "Erro ao salvar evolução"),
 });

 const saveFormulaMutation = useMutation({
  mutationFn: () =>
    updateAppointmentClinicalNotes({
      data: {
        appointment_id: appointmentId!,
        formula_notes: formulaNotes.trim() || null,
        return_reminder_at: returnDate ? `${returnDate}T12:00:00.000Z` : null,
      },
    }),
  onSuccess: () => {
    toast.success("Fórmula química e lembrete de retorno salvos!");
    queryClient.invalidateQueries({ queryKey: ["clinical-records", appointmentId] });
    queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
  },
  onError: (e: any) => toast.error(e.message || "Erro ao salvar ficha técnica"),
 });

 const records = recordsRes?.data || [];
 const RECORD_TYPE_LABELS: Record<string, string> = {
  anamnesis: "Anamnese",
  evolution: "Evolução",
  allergy_warning: "Alerta de Alergia",
  general_note: "Observação",
 };

 return (
  <Sheet open={isOpen} onOpenChange={(val) => !val && onClose()}>
    <SheetContent size="wide" className="w-full sm:max-w-2xl md:max-w-3xl flex flex-col h-full overscroll-contain bg-card">
      <SheetHeader className="pb-3 border-b border-border/50">
        <SheetTitle className="text-base font-bold text-foreground">{recordTitle}</SheetTitle>
        <SheetDescription className="text-xs text-muted-foreground">
          Ficha técnica, anamnese, fotos Antes/Depois e fórmula de {guestName}
        </SheetDescription>
      </SheetHeader>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="flex-1 flex flex-col min-h-0 pt-3">
        <TabsList className="grid grid-cols-2 w-full">
          <TabsTrigger value="records" className="h-10 text-xs font-semibold gap-2">
            <Camera className="size-3.5" aria-hidden="true" />
            <span>Anamnese & Fotos ({records.length})</span>
          </TabsTrigger>
          <TabsTrigger value="formula" className="h-10 text-xs font-semibold gap-2">
            <FlaskConical className="size-3.5" aria-hidden="true" />
            <span>Fórmula & Retorno</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="records" className="flex-1 flex flex-col min-h-0 mt-3 space-y-3">
          <div className="flex-1 overflow-y-auto no-scrollbar space-y-3 pr-1">
            {isLoading ? (
              <p className="text-xs text-muted-foreground">Carregando histórico...</p>
            ) : records.length === 0 ? (
              <div className="p-6 text-center rounded-lg bg-muted/20">
                <p className="text-xs text-muted-foreground">Nenhum registro anterior encontrado.</p>
              </div>
            ) : (
              records.map((r: any) => (
                <div key={r.id} className="bg-muted/40 p-4 rounded-xl text-xs space-y-2">
                  <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Badge variant={r.record_type === "allergy_warning" ? "destructive" : "secondary"} className="text-2xs">
                        {RECORD_TYPE_LABELS[r.record_type] || r.record_type}
                      </Badge>
                      <span className="font-mono">{format(new Date(r.created_at), "dd/MM/yyyy HH:mm")}</span>
                    </div>
                    <span>{r.author?.full_name || r.author?.email || "Profissional"}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-foreground leading-relaxed">{r.content}</p>
                  {Array.isArray(r.attachments) && r.attachments.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      {r.attachments.map((att: any, idx: number) => (
                        <div key={`${r.id}_att_${idx}`} className="rounded-lg overflow-hidden bg-background">
                          <div className="aspect-banner-classic w-full overflow-hidden bg-muted">
                            <img
                              src={att.url}
                              alt={att.caption || att.label || "Foto clínica"}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="px-2 py-1 text-2xs font-semibold text-muted-foreground">
                            {att.label === "before" ? "Antes" : att.label === "after" ? "Depois" : att.caption || "Anexo"}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {r.consent_signer_name && (
                    <div className="flex items-center gap-2 text-2xs text-success pt-1">
                      <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>Termo de consentimento assinado por {r.consent_signer_name}</span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="pt-3 border-t border-border/50 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-foreground">{newRecordLabel}</Label>
                <Select value={recordType} onValueChange={(v) => setRecordType(v as any)}>
                  <SelectTrigger className="h-11 min-h-11 text-xs focus-visible:ring-2" aria-label="Tipo de registro">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="anamnesis">Ficha de Anamnese</SelectItem>
                    <SelectItem value="evolution">Evolução / Procedimento</SelectItem>
                    <SelectItem value="allergy_warning">Alerta de Alergia / Restrição</SelectItem>
                    <SelectItem value="general_note">Anotação Geral</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="clinical-consent-signer" className="text-xs font-semibold text-foreground">
                  Termo de Consentimento (Assinatura)
                </Label>
                <Input
                  id="clinical-consent-signer"
                  value={consentSigner}
                  onChange={(e) => setConsentSigner(e.target.value)}
                  placeholder="Nome completo do cliente (opcional)"
                  className="h-11 min-h-11 text-xs focus-visible:ring-2"
                />
              </div>
            </div>

            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Descreva alergias, avaliação, procedimento realizado, produtos aplicados..."
              className="h-20 text-xs rounded-lg focus-visible:ring-2"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-2xs font-semibold text-muted-foreground">Foto Antes (opcional)</Label>
                <ImageUpload
                  value={beforePhotoUrl}
                  onChange={(url) => setBeforePhotoUrl(url || "")}
                  bucket="store-assets"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-2xs font-semibold text-muted-foreground">Foto Depois (opcional)</Label>
                <ImageUpload
                  value={afterPhotoUrl}
                  onChange={(url) => setAfterPhotoUrl(url || "")}
                  bucket="store-assets"
                />
              </div>
            </div>

            <Button
              type="button"
              className="w-full h-11 min-h-11 rounded-lg text-xs font-bold focus-visible:ring-2"
              disabled={!content.trim() || addMutation.isPending}
              onClick={() => addMutation.mutate()}
            >
              {addMutation.isPending ? "Salvando..." : "Salvar Evolução / Anamnese"}
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="formula" className="flex-1 overflow-y-auto mt-3 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="clinical-formula-notes" className="text-xs font-bold text-foreground">
              Fórmula Química / Colorimetria / Protocolo Técnico
            </Label>
            <Textarea
              id="clinical-formula-notes"
              value={formulaNotes}
              onChange={(e) => setFormulaNotes(e.target.value)}
              placeholder="Ex: Raiz 7.1 (30g) + 7.0 (15g) + OX 20vol (65ml) — 35min. Matização 9.89 + OX 6vol — 10min."
              className="min-h-32 text-xs rounded-lg focus-visible:ring-2"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="clinical-return-date" className="text-xs font-bold text-foreground">
              Lembrete de Retorno Recomendado
            </Label>
            <Input
              id="clinical-return-date"
              type="date"
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
              className="h-11 min-h-11 w-full sm:w-56 text-xs font-mono focus-visible:ring-2"
            />
            <p className="text-2xs text-muted-foreground">
              Registra a data ideal de retorno (ex: retoque em 30 dias, manutenção em 15 dias).
            </p>
          </div>

          <Button
            type="button"
            disabled={saveFormulaMutation.isPending}
            onClick={() => saveFormulaMutation.mutate()}
            className="w-full h-11 min-h-11 rounded-lg text-xs font-bold focus-visible:ring-2"
          >
            {saveFormulaMutation.isPending ? "Salvando..." : "Salvar Fórmula & Data de Retorno"}
          </Button>
        </TabsContent>
      </Tabs>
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
 const [viewMode, setViewMode] = useState<"daily" | "month" | "table" | "kanban" | "heatmap" | "returns">("daily");
 const [selectedAppt, setSelectedAppt] = useState<{ id: string; name: string } | null>(null);
 const [checkoutAppt, setCheckoutAppt] = useState<any | null>(null);
 const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);
 const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
 const [companionCardOpen, setCompanionCardOpen] = useState(false);
 const [companionData, setCompanionData] = useState<any>(null);
 const [isManualModalOpen, setIsManualModalOpen] = useState(false);
 const [selectedDossierAppt, setSelectedDossierAppt] = useState<any | null>(null);
 const [searchQuery, setSearchQuery] = useState("");
 const [resourceFilter, setResourceFilter] = useState<string>("all");
 const [statusFilter, setStatusFilter] = useState<string>("all");

 const resolveApptTitle = (appt: any) =>
   appt.service_title || appt.booking_services?.title || "Atendimento";
 const resolveApptPriceCents = (appt: any) =>
   Number(appt.price_cents ?? appt.booking_services?.price_cents ?? 0);
 const resolveApptStore = (appt: any) => appt.stores || appt.store || null;

 const invalidateAgendaCaches = useCallback(() => {
   void queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
   void queryClient.invalidateQueries({ queryKey: ["admin-resources"] });
   void queryClient.invalidateQueries({ queryKey: ["customer-appointments"] });
   void queryClient.invalidateQueries({ queryKey: ["service-packages"] });
   void queryClient.invalidateQueries({ queryKey: ["customer-passes"] });
 }, [queryClient]);

 const handleOpenCompanion = (appt: any, resourceName: string) => {
 const serviceTitle = resolveApptTitle(appt);
 const dateFormatted = format(new Date(appt.scheduled_at), "dd/MM/yyyy 'às' HH:mm");
 const duration = `${appt.duration_minutes || appt.booking_services?.duration_minutes || 60} minutos`;
 const priceCents = resolveApptPriceCents(appt);
 const priceFormatted = priceCents > 0 ? formatMoney(priceCents) : "Sob consulta";
 const storeInfo = resolveApptStore(appt);
 const contactPhone = storeInfo?.phone || appt.guest_phone || "";
 const preNotes = appt.booking_services?.guidelines || "";

 setCompanionData({
 niche: "service" as const,
 title: serviceTitle,
 subtitle: `Profissional: ${resourceName}`,
 code: `AGE-${(appt.id || "").slice(0, 6).toUpperCase()}`,
 companyName: storeInfo?.name || "Espaço de Atendimento",
 companyLogoUrl: storeInfo?.logo_url,
 participantsLabel: "Cliente",
 participants: [appt.guest_name || "Cliente"],
 sections: [
 {
 type: "service_item" as const,
 title: "Detalhes do Horário Confirmado",
 badge: appt.status === "confirmed" ? "Confirmado" : appt.status === "completed" ? "Concluído" : "Pendente",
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
 ...(preNotes ? [{
 title: "Orientações Pré-Atendimento",
 description: preNotes,
 }] : []),
 ],
 emergencyContacts: contactPhone
   ? [
       {
         name: storeInfo?.name || "Recepção / Atendimento",
         category: "Agendamentos & Recepção",
         phone: contactPhone,
         whatsapp: true,
         is24h: false,
       },
     ]
   : [],
 customWhatsAppText: `Olá, *${appt.guest_name || "Cliente"}*! Confirmamos seu agendamento de *${serviceTitle}* para *${dateFormatted}* com *${resourceName}*.\n\nLocal: ${storeInfo?.name || "Nosso Espaço"}\nDuração: ${duration}\n\nQualquer dúvida ou necessidade de ajuste de horário, estamos à disposição!`,
 });
 setCompanionCardOpen(true);
 };

 const { data: appointmentsRes, isLoading, isError: isAppointmentsError, error: appointmentsError, refetch: refetchAppointments } = useQuery({
 queryKey: ["admin-appointments"],
 queryFn: () => listAppointments(),
 });

 const { data: resourcesRes } = useQuery({
   queryKey: ["admin-resources"],
   queryFn: () => listResources(),
   staleTime: 60_000,
 });
 const resources = useMemo(
   () => (Array.isArray(resourcesRes?.data) ? resourcesRes.data : []),
   [resourcesRes?.data],
 );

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
 invalidateAgendaCaches();
 },
 onError: (e: any) => toast.error(e.message || "Erro ao atualizar status"),
 });

 const appointments = useMemo(
   () => (Array.isArray(appointmentsRes?.data) ? appointmentsRes.data : []),
   [appointmentsRes?.data],
 );

 const weekDays = useMemo(() => {
   const monday = startOfWeek(selectedDate, { weekStartsOn: 1 });
   return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
 }, [selectedDate]);

 const scopedAppointments = useMemo(() => {
   const q = searchQuery.trim().toLowerCase();
   return appointments.filter((appt: any) => {
     if (resourceFilter !== "all") {
       const resId = appt.resource_id || appt.booking_resources?.id || "unassigned";
       if (resId !== resourceFilter) return false;
     }
     if (q) {
       const hay = `${appt.guest_name || ""} ${appt.guest_phone || ""} ${resolveApptTitle(appt)} ${appt.booking_resources?.name || ""}`.toLowerCase();
       if (!hay.includes(q)) return false;
     }
     return true;
   });
 }, [appointments, resourceFilter, searchQuery]);

 const dayCountByIso = useMemo(() => {
   const counts: Record<string, number> = {};
   for (const appt of scopedAppointments as any[]) {
     if (!appt.scheduled_at || appt.status === "cancelled") continue;
     const key = format(new Date(appt.scheduled_at), "yyyy-MM-dd");
     counts[key] = (counts[key] || 0) + 1;
   }
   return counts;
 }, [scopedAppointments]);

 const filteredAppointments = useMemo(() => {
   return scopedAppointments.filter((appt: any) => {
     if (!appt.scheduled_at) return false;
     return isSameDay(new Date(appt.scheduled_at), selectedDate);
   });
 }, [scopedAppointments, selectedDate]);

 const tableAppointments = useMemo(() => {
   if (statusFilter === "all") return scopedAppointments;
   return scopedAppointments.filter((a: any) => a.status === statusFilter);
 }, [scopedAppointments, statusFilter]);

 const groupedAppointments = useMemo(() => {
   const map: Record<string, { id: string; items: any[] }> = {};
   // Semeia colunas dos profissionais ativos para exibir disponibilidade real
   if (resourceFilter === "all") {
     for (const r of resources as any[]) {
       if (r?.status === "inactive" || r?.status === "archived") continue;
       const name = r.name || "Profissional";
       if (!map[name]) map[name] = { id: r.id, items: [] };
     }
   } else {
     const selectedRes = (resources as any[]).find((r) => r.id === resourceFilter);
     if (selectedRes?.name) map[selectedRes.name] = { id: selectedRes.id, items: [] };
   }

   for (const appt of filteredAppointments as any[]) {
     const resourceName = appt.booking_resources?.name || "Sem profissional";
     const resourceId = appt.resource_id || appt.booking_resources?.id || "unassigned";
     if (!map[resourceName]) map[resourceName] = { id: resourceId, items: [] };
     map[resourceName].items.push(appt);
   }
   return map;
 }, [filteredAppointments, resources, resourceFilter]);

 const hasActiveFilters = searchQuery.trim().length > 0 || resourceFilter !== "all" || statusFilter !== "all";
 const clearFilters = () => {
   setSearchQuery("");
   setResourceFilter("all");
   setStatusFilter("all");
 };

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
     invalidateAgendaCaches();
   },
   onError: (e: any) => toast.error(e.message || "Erro ao reconciliar agendamentos."),
 });

 const dayMetrics = useMemo(() => {
   const totalCount = filteredAppointments.length;
   const completedCount = filteredAppointments.filter((a: any) => a.status === "completed").length;
   const openCount = filteredAppointments.filter((a: any) =>
     ["pending", "confirmed", "checked_in", "in_service"].includes(a.status),
   ).length;
   const revenueCents = filteredAppointments
     .filter((a: any) => a.status !== "cancelled" && a.status !== "no_show")
     .reduce((sum: number, a: any) => sum + resolveApptPriceCents(a), 0);
   return { totalCount, completedCount, openCount, revenueCents };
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
   { id: "month", label: "Mensal", icon: CalendarDays },
   { id: "table", label: "Tabela Geral", icon: List },
   { id: "kanban", label: "Fila de Atendimento", icon: Kanban },
   { id: "returns", label: "Retornos", icon: CalendarClock },
   { id: "heatmap", label: "Ocupação", icon: Clock },
  ]}
  activeViewMode={viewMode}
  onViewModeChange={(m) => setViewMode(m as any)}
 primaryAction={
  <div className="flex flex-wrap items-center gap-2">
   <Button asChild size="sm" variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 focus-visible:ring-2">
    <Link to="/workspace/pdv/comandas">
     <Receipt className="size-3.5 text-primary" />
     <span>Comandas</span>
    </Link>
   </Button>
   <Button type="button" size="sm" variant="outline" onClick={() => setIsBlockModalOpen(true)} className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 focus-visible:ring-2">
    <Ban className="size-3.5 text-primary" />
    <span>Bloquear</span>
   </Button>
   <Button type="button" size="sm" variant="outline" onClick={() => setIsWaitlistOpen(true)} className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 focus-visible:ring-2">
    <CalendarClock className="size-3.5 text-primary" />
    <span>Espera</span>
   </Button>
   <Button asChild size="sm" variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 focus-visible:ring-2">
    <Link to="/workspace/pacotes">
     <Ticket className="size-3.5 text-primary" />
     <span>Pacotes</span>
    </Link>
   </Button>
   <Button asChild size="sm" variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 focus-visible:ring-2">
    <Link to="/workspace/agenda/servicos">
     <FileText className="size-3.5 text-primary" />
     <span>Serviços</span>
    </Link>
   </Button>
   <Button asChild size="sm" variant="outline" className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 focus-visible:ring-2">
    <Link to="/workspace/agenda/recursos">
     <Users className="size-3.5 text-primary" />
     <span>Profissionais</span>
    </Link>
   </Button>
   <Button
    type="button"
    size="sm"
    onClick={() => setIsManualModalOpen(true)}
    className="rounded-lg text-xs font-bold gap-2 h-11 min-h-11 sm:h-9 focus-visible:ring-2"
   >
    <Plus className="size-4" />
    <span>Novo Agendamento</span>
   </Button>
  </div>
 }
 />

 {/* ── Barra Unificada de Filtros & Reconciliação de Turno ── */}
 <div className="flex flex-col sm:flex-row sm:items-center gap-2">
   <div className="relative flex-1 min-w-0">
     <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
     <Input
       type="search"
       value={searchQuery}
       onChange={(e) => setSearchQuery(e.target.value)}
       placeholder="Buscar cliente, telefone ou serviço..."
       aria-label="Buscar agendamentos"
       className="h-11 min-h-11 pl-9 pr-9 text-base sm:text-sm focus-visible:ring-2"
     />
     {searchQuery && (
       <button
         type="button"
         onClick={() => setSearchQuery("")}
         aria-label="Limpar busca"
         className="absolute right-1 top-1/2 -translate-y-1/2 size-11 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
       >
         <X className="size-4" />
       </button>
     )}
   </div>

   <Select value={resourceFilter} onValueChange={setResourceFilter}>
     <SelectTrigger className="h-11 min-h-11 sm:w-52 text-xs font-semibold focus-visible:ring-2" aria-label="Filtrar por profissional">
       <SelectValue placeholder="Todos profissionais" />
     </SelectTrigger>
     <SelectContent>
       <SelectItem value="all">Todos os profissionais</SelectItem>
       {(resources as any[]).map((r) => (
         <SelectItem key={r.id} value={r.id}>
           {r.name}
         </SelectItem>
       ))}
     </SelectContent>
   </Select>

   {viewMode === "table" && (
     <Select value={statusFilter} onValueChange={setStatusFilter}>
       <SelectTrigger className="h-11 min-h-11 sm:w-44 text-xs font-semibold focus-visible:ring-2" aria-label="Filtrar por status">
         <SelectValue placeholder="Todos status" />
       </SelectTrigger>
       <SelectContent>
         <SelectItem value="all">Todos os status</SelectItem>
         <SelectItem value="pending">Pendente</SelectItem>
         <SelectItem value="confirmed">Agendado</SelectItem>
         <SelectItem value="checked_in">Na Recepção</SelectItem>
         <SelectItem value="in_service">Em Atendimento</SelectItem>
         <SelectItem value="completed">Concluído</SelectItem>
         <SelectItem value="no_show">Faltou</SelectItem>
         <SelectItem value="cancelled">Cancelado</SelectItem>
       </SelectContent>
     </Select>
   )}

   {hasActiveFilters && (
     <Button type="button" variant="ghost" onClick={clearFilters} className="h-11 min-h-11 px-3 text-xs font-semibold focus-visible:ring-2">
       Limpar filtros
     </Button>
   )}
 </div>

 {pastUnresolvedAppointments.length > 0 && (
   <div
     role="status"
     className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/10 p-4 text-xs"
   >
     <div className="flex items-start gap-2 text-warning-strong">
       <AlertTriangle className="size-4 shrink-0 mt-1" aria-hidden="true" />
       <div>
         <p className="font-bold">
           {pastUnresolvedAppointments.length} atendimento(s) vencido(s) aguardando fechamento
         </p>
         <p className="text-muted-foreground">
           Encerre o turno em lote para manter métricas, repasses e pacotes sincronizados.
         </p>
       </div>
     </div>
     <div className="flex flex-wrap items-center gap-2 shrink-0">
       <Button
         type="button"
         variant="outline"
         disabled={reconcileMutation.isPending}
         onClick={() => reconcileMutation.mutate("mark_no_show")}
         className="h-11 min-h-11 px-3 text-xs font-bold focus-visible:ring-2"
       >
         Marcar Faltas
       </Button>
       <Button
         type="button"
         disabled={reconcileMutation.isPending}
         onClick={() => reconcileMutation.mutate("mark_completed")}
         className="h-11 min-h-11 px-3 text-xs font-bold focus-visible:ring-2"
       >
         Concluir Todos
       </Button>
     </div>
   </div>
 )}

      {viewMode === "returns" ? (
        <div className="space-y-4">
          {(() => {
            const returnAppts = appointments
              .filter((a: any) => Boolean(a.return_reminder_at))
              .sort(
                (a: any, b: any) =>
                  new Date(a.return_reminder_at).getTime() - new Date(b.return_reminder_at).getTime(),
              );
            if (returnAppts.length === 0) {
              return (
                <div className="rounded-2xl border border-border/70 bg-card p-10 text-center space-y-2">
                  <CalendarClock className="size-8 text-muted-foreground mx-auto" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-foreground">Nenhum lembrete de retorno programado</h3>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    Abra a Ficha Técnica de qualquer atendimento e informe a data recomendada de retorno (ex: retoque em 30 dias) para acompanhar e chamar clientes via WhatsApp.
                  </p>
                </div>
              );
            }
            const nowMs = Date.now();
            return (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {returnAppts.map((appt: any) => {
                  const retDate = new Date(appt.return_reminder_at);
                  const diffDays = Math.ceil((retDate.getTime() - nowMs) / 86400000);
                  const isOverdue = diffDays < 0;
                  const isToday = diffDays === 0;
                  const svcTitle = resolveApptTitle(appt);
                  const phoneDigits = String(appt.guest_phone || "").replace(/\D/g, "");
                  const waUrl = phoneDigits
                    ? `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(
                        `Olá, *${appt.guest_name || "Cliente"}*! Está chegando o período ideal para o retorno/manutenção de *${svcTitle}*. Podemos reservar um horário para você esta semana?`,
                      )}`
                    : null;
                  return (
                    <div
                      key={appt.id}
                      className="rounded-xl border border-border/70 bg-card p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-foreground truncate">
                              {appt.guest_name || "Cliente"}
                            </span>
                            <Badge
                              variant={isOverdue ? "destructive" : isToday ? "default" : "secondary"}
                              className="text-2xs"
                            >
                              {isOverdue
                                ? `Atrasado (${Math.abs(diffDays)}d)`
                                : isToday
                                  ? "Retorno Hoje"
                                  : `Em ${diffDays} dia(s)`}
                            </Badge>
                          </div>
                          <p className="text-xs font-medium text-foreground">{svcTitle}</p>
                          <p className="text-2xs text-muted-foreground font-mono">
                            Retorno recomendado: {format(retDate, "dd/MM/yyyy")} · Profissional:{" "}
                            {appt.booking_resources?.name || "Equipe"}
                          </p>
                          {appt.formula_notes && (
                            <p className="text-2xs text-muted-foreground line-clamp-2 pt-1">
                              Fórmula: {appt.formula_notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/40">
                        {waUrl && (
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-11 min-h-11 sm:h-9 px-3 text-xs font-semibold gap-2"
                          >
                            <a href={waUrl} target="_blank" rel="noopener noreferrer">
                              <MessageCircle className="size-3.5 text-success" aria-hidden="true" />
                              <span>Chamar no WhatsApp</span>
                            </a>
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setIsManualModalOpen(true)}
                          className="h-11 min-h-11 sm:h-9 px-3 text-xs font-bold gap-2 focus-visible:ring-2"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          <span>Agendar Retorno</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      ) : viewMode === "month" ? (
        <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Mês anterior"
              onClick={() => setSelectedDate((d) => subMonths(d, 1))}
              className="size-11 min-h-11 min-w-11 focus-visible:ring-2"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <h2 className="text-sm font-bold text-foreground capitalize">
              {format(selectedDate, "MMMM 'de' yyyy", { locale: ptBR })}
            </h2>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Próximo mês"
              onClick={() => setSelectedDate((d) => addMonths(d, 1))}
              className="size-11 min-h-11 min-w-11 focus-visible:ring-2"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-2xs font-bold uppercase text-muted-foreground"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((wd) => (
              <div key={wd} className="py-1">{wd}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2"> {/* design-lint-ignore DL-29 reason:"Grade compacta intencional de calendario, swatches, barra inferior ou controles do editor" expiry:"2027-12-31" */}
            {Array.from({ length: startOfMonth(selectedDate).getDay() }).map((_, i) => (
              <div key={`pad_${i}`} className="min-h-20 rounded-lg bg-muted/20" />
            ))}
            {eachDayOfInterval({
              start: startOfMonth(selectedDate),
              end: endOfMonth(selectedDate),
            }).map((day) => {
              const dayAppts = appointments.filter(
                (a: any) => a.scheduled_at && isSameDay(new Date(a.scheduled_at), day) && a.status !== "cancelled",
              );
              const isToday = isSameDay(day, new Date());
              const isSelected = isSameDay(day, selectedDate);
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => {
                    setSelectedDate(day);
                    setViewMode("daily");
                  }}
                  className={cn(
                    "min-h-20 rounded-xl border p-2 text-left flex flex-col justify-between transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "border-primary bg-primary/10"
                      : isToday
                        ? "border-primary/40 bg-card"
                        : "border-border/50 bg-background hover:bg-muted/40",
                  )}
                >
                  <span className={cn("text-xs font-mono font-bold", isToday ? "text-primary" : "text-foreground")}>
                    {format(day, "dd")}
                  </span>
                  {dayAppts.length > 0 ? (
                    <Badge variant="secondary" className="text-2xs w-fit font-mono">
                      {dayAppts.length} atend.
                    </Badge>
                  ) : (
                    <span className="text-2xs text-muted-foreground/60">Livre</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : viewMode === "heatmap" ? (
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
              {tableAppointments.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-xs text-muted-foreground">
                    {hasActiveFilters
                      ? "Nenhum agendamento corresponde aos filtros selecionados."
                      : "Nenhum agendamento registrado no sistema."}
                  </TableCell>
                </TableRow>
              ) : (
                tableAppointments.map((appt: any) => {
                  const resourceName = appt.booking_resources?.name || "Sem profissional";
                  const priceCents = resolveApptPriceCents(appt);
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
                        <span className="font-semibold">{resolveApptTitle(appt)}</span>
                        <span className="block text-muted-foreground text-xs">{appt.duration_minutes || 60} min</span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground py-3">
                        {resourceName}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-bold text-foreground py-3 tabular-nums">
                        {priceCents > 0 ? formatMoney(priceCents) : "Sob consulta"}
                      </TableCell>
                      <TableCell className="text-center py-3">
                        {getStatusBadge(appt.status)}
                      </TableCell>
                      <TableCell className="text-right py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2"
                            onClick={() => setSelectedDossierAppt(appt)}
                          >
                            <Eye className="size-3.5 mr-1 text-primary" /> Dossiê
                          </Button>
                          {["pending", "confirmed", "checked_in", "in_service"].includes(appt.status) && (
                            <Button
                              size="sm"
                              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2"
                              onClick={() => statusMutation.mutate({ id: appt.id, status: "completed", passId: appt.pass_id })}
                            >
                              <CheckCircle2 className="size-3.5 mr-1" /> Concluir
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2"
                            onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })}
                          >
                            <FileText className="size-3.5 mr-1 text-primary" /> {recordActionLabel}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2"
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
              headerMeta: <p className="text-xs text-muted-foreground">Aguardando chegada</p>,
              items: scopedAppointments.filter((a: any) => a.status === "pending" || a.status === "confirmed"),
              emptyState: <div className="py-8 text-center text-xs text-muted-foreground">Nenhum agendamento nesta fila</div>,
              renderItem: (appt: any) => {
                const resourceName = appt.booking_resources?.name || "Sem profissional";
                return (
                  <div
                    key={appt.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/waesy-kanban-id", appt.id);
                      e.dataTransfer.setData("text/plain", appt.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="p-4 rounded-xl border border-border/60 bg-card hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" onClick={() => setSelectedDossierAppt(appt)} className="font-bold text-xs text-foreground truncate hover:text-primary text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                        {appt.guest_name || "Cliente"}
                      </button>
                      <span className="text-xs font-mono font-bold text-muted-foreground shrink-0">
                        {appt.scheduled_at ? format(new Date(appt.scheduled_at), "dd/MM HH:mm") : ""}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {resolveApptTitle(appt)} · {resourceName}
                    </p>
                    <div className="flex items-center gap-2 pt-1 border-t border-border/30">
                      <Button size="sm" variant="outline" className="h-11 min-h-11 text-xs font-semibold flex-1 rounded-md focus-visible:ring-2" onClick={() => statusMutation.mutate({ id: appt.id, status: "checked_in" })}>
                        Check-in Recepção
                      </Button>
                      <Button size="icon" variant="ghost" className="size-11 min-h-11 min-w-11 rounded-md focus-visible:ring-2" onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })} aria-label={`${recordActionLabel} de ${appt.guest_name || "Cliente"}`}>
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
              headerMeta: <p className="text-xs text-muted-foreground">Check-in realizado</p>,
              items: scopedAppointments.filter((a: any) => a.status === "checked_in"),
              emptyState: <div className="py-8 text-center text-xs text-muted-foreground">Nenhum agendamento nesta fila</div>,
              renderItem: (appt: any) => {
                const resourceName = appt.booking_resources?.name || "Sem profissional";
                return (
                  <div
                    key={appt.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/waesy-kanban-id", appt.id);
                      e.dataTransfer.setData("text/plain", appt.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="p-4 rounded-xl border border-border/60 bg-card hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" onClick={() => setSelectedDossierAppt(appt)} className="font-bold text-xs text-foreground truncate hover:text-primary text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                        {appt.guest_name || "Cliente"}
                      </button>
                      <span className="text-xs font-mono font-bold text-muted-foreground shrink-0">
                        {appt.scheduled_at ? format(new Date(appt.scheduled_at), "dd/MM HH:mm") : ""}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {resolveApptTitle(appt)} · {resourceName}
                    </p>
                    <div className="flex items-center gap-2 pt-1 border-t border-border/30">
                      <Button size="sm" className="h-11 min-h-11 text-xs font-semibold flex-1 rounded-md focus-visible:ring-2" onClick={() => statusMutation.mutate({ id: appt.id, status: "in_service" })}>
                        Iniciar Atendimento
                      </Button>
                      <Button size="icon" variant="ghost" className="size-11 min-h-11 min-w-11 rounded-md focus-visible:ring-2" onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })} aria-label={`${recordActionLabel} de ${appt.guest_name || "Cliente"}`}>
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
              headerMeta: <p className="text-xs text-muted-foreground">Com especialista</p>,
              items: scopedAppointments.filter((a: any) => a.status === "in_service"),
              emptyState: <div className="py-8 text-center text-xs text-muted-foreground">Nenhum agendamento nesta fila</div>,
              renderItem: (appt: any) => {
                const resourceName = appt.booking_resources?.name || "Sem profissional";
                return (
                  <div
                    key={appt.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/waesy-kanban-id", appt.id);
                      e.dataTransfer.setData("text/plain", appt.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="p-4 rounded-xl border border-border/60 bg-card hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" onClick={() => setSelectedDossierAppt(appt)} className="font-bold text-xs text-foreground truncate hover:text-primary text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                        {appt.guest_name || "Cliente"}
                      </button>
                      <span className="text-xs font-mono font-bold text-muted-foreground shrink-0">
                        {appt.scheduled_at ? format(new Date(appt.scheduled_at), "dd/MM HH:mm") : ""}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {resolveApptTitle(appt)} · {resourceName}
                    </p>
                    <div className="flex items-center gap-2 pt-1 border-t border-border/30">
                      <Button size="sm" className="h-11 min-h-11 text-xs font-semibold flex-1 rounded-md bg-success hover:bg-success/90 text-success-foreground focus-visible:ring-2" onClick={() => statusMutation.mutate({ id: appt.id, status: "completed", passId: appt.pass_id })}>
                        Concluir Atendimento
                      </Button>
                      <Button size="icon" variant="ghost" className="size-11 min-h-11 min-w-11 rounded-md focus-visible:ring-2" onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })} aria-label={`${recordActionLabel} de ${appt.guest_name || "Cliente"}`}>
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
              headerMeta: <p className="text-xs text-muted-foreground">Atendimento finalizado</p>,
              items: scopedAppointments.filter((a: any) => a.status === "completed"),
              emptyState: <div className="py-8 text-center text-xs text-muted-foreground">Nenhum agendamento nesta fila</div>,
              renderItem: (appt: any) => {
                const resourceName = appt.booking_resources?.name || "Sem profissional";
                return (
                  <div
                    key={appt.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/waesy-kanban-id", appt.id);
                      e.dataTransfer.setData("text/plain", appt.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="p-4 rounded-xl border border-border/60 bg-card hover:border-primary/40 transition-colors space-y-2 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" onClick={() => setSelectedDossierAppt(appt)} className="font-bold text-xs text-foreground truncate hover:text-primary text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
                        {appt.guest_name || "Cliente"}
                      </button>
                      <span className="text-xs font-mono font-bold text-muted-foreground shrink-0">
                        {appt.scheduled_at ? format(new Date(appt.scheduled_at), "dd/MM HH:mm") : ""}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {resolveApptTitle(appt)} · {resourceName}
                    </p>
                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-border/30">
                      <Button size="icon" variant="ghost" className="size-11 min-h-11 min-w-11 rounded-md focus-visible:ring-2" onClick={() => setSelectedDossierAppt(appt)} aria-label={`Dossiê de ${appt.guest_name || "Cliente"}`}>
                        <Eye className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" className="size-11 min-h-11 min-w-11 rounded-md focus-visible:ring-2" onClick={() => setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })} aria-label={`${recordActionLabel} de ${appt.guest_name || "Cliente"}`}>
                        <FileText className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              },
            },
          ]}
          onDropItem={(apptId, targetStatus) => {
            const appt = (appointments as any[]).find((a: any) => a?.id === apptId);
            if (!appt || appt.status === targetStatus) return;
            statusMutation.mutate({
              id: appt.id,
              status: targetStatus,
              ...(targetStatus === "completed" || targetStatus === "no_show" ? { passId: appt.pass_id } : {}),
            });
          }}
        />
      ) : (
        <>
 <div className="flex items-center justify-between gap-2 p-3 bg-card rounded-lg border border-border/50">
 <div className="flex items-center gap-1 shrink-0">
   <Button
     variant="ghost"
     size="icon"
     onClick={() => setSelectedDate((prev) => subDays(prev, 7))}
     className="min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground focus-visible:ring-2"
     aria-label="Semana anterior"
   >
     <ChevronLeft className="size-4" />
   </Button>
   <Button
     variant="outline"
     size="sm"
     onClick={() => setSelectedDate(new Date())}
     className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold focus-visible:ring-2"
   >
     Hoje
   </Button>
 </div>

 <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar flex-1 justify-center py-1">
 {weekDays.map((d) => {
   const key = format(d, "yyyy-MM-dd");
   const count = dayCountByIso[key] || 0;
   const isSelected = isSameDay(d, selectedDate);
   const isToday = isSameDay(d, new Date());
   return (
     <button
       key={key}
       type="button"
       onClick={() => setSelectedDate(d)}
       className={cn(
         "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
         "flex flex-col items-center justify-center min-w-14 sm:min-w-16 min-h-12 py-2 px-2 rounded-xl transition-colors duration-200 cursor-pointer",
         isSelected
           ? "bg-primary text-primary-foreground font-bold"
           : "hover:bg-muted/60 text-muted-foreground hover:text-foreground",
       )}
     >
       <span className="text-xs uppercase font-bold tracking-wider">
         {format(d, "EEE", { locale: ptBR })}
       </span>
       <span className="text-sm font-black mt-1 font-mono tabular-nums">
         {format(d, "dd")}
       </span>
       {count > 0 ? (
         <span className={cn("text-xs font-mono font-bold leading-none mt-1", isSelected ? "text-primary-foreground" : "text-primary")}>
           {count}
         </span>
       ) : isToday && !isSelected ? (
         <span className="size-1.5 rounded-full bg-primary mt-1" />
       ) : (
         <span className="h-1.5 mt-1" />
       )}
     </button>
   );
 })}
 </div>

 <Button
 variant="ghost"
 size="icon"
 onClick={() => setSelectedDate((prev) => addDays(prev, 7))}
 className="min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground shrink-0 focus-visible:ring-2"
 aria-label="Próxima semana"
 >
 <ChevronRight className="size-4" />
 </Button>
 </div>

 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
 <div className="p-4 rounded-lg bg-card border border-border/50 flex items-center gap-3">
 <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
 <CalendarIcon className="size-5" aria-hidden="true" />
 </div>
 <div>
 <p className="text-xs font-bold text-muted-foreground">Agendamentos</p>
 <p className="text-base font-black text-foreground font-mono tabular-nums">{dayMetrics.totalCount}</p>
 </div>
 </div>

 <div className="p-4 rounded-lg bg-card border border-border/50 flex items-center gap-3">
 <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
 <UserCheck className="size-5" aria-hidden="true" />
 </div>
 <div>
 <p className="text-xs font-bold text-muted-foreground">Em Aberto</p>
 <p className="text-base font-black text-foreground font-mono tabular-nums">{dayMetrics.openCount}</p>
 </div>
 </div>

 <div className="p-4 rounded-lg bg-card border border-border/50 flex items-center gap-3">
 <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
 <CheckCircle2 className="size-5" aria-hidden="true" />
 </div>
 <div>
 <p className="text-xs font-bold text-muted-foreground">Concluídos</p>
 <p className="text-base font-black text-foreground font-mono tabular-nums">{dayMetrics.completedCount}</p>
 </div>
 </div>

 <div className="p-4 rounded-lg bg-card border border-border/50 flex items-center gap-3">
 <div className="size-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
 <DollarSign className="size-5" aria-hidden="true" />
 </div>
 <div>
 <p className="text-xs font-bold text-muted-foreground">Previsão do Dia</p>
 <p className="text-base font-black text-foreground font-mono tabular-nums">
 {formatMoney(dayMetrics.revenueCents)}
 </p>
 </div>
 </div>
 </div>

 {isLoading ? (
 <div className="p-12 text-center text-xs text-muted-foreground">Carregando agendamentos...</div>
 ) : Object.keys(groupedAppointments).length === 0 || (filteredAppointments.length === 0 && resources.length === 0) ? (
 <div className="p-10 text-center rounded-lg bg-card border border-border/50 space-y-4">
 <CalendarIcon className="size-8 mx-auto text-muted-foreground opacity-50" aria-hidden="true" />
 <div className="space-y-1">
   <h3 className="text-sm font-bold text-foreground">
     {hasActiveFilters ? "Nenhum horário encontrado para os filtros" : "Nenhum agendamento para este dia"}
   </h3>
   <p className="text-xs text-muted-foreground">
     {format(selectedDate, "EEEE, dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
   </p>
 </div>
 <div className="flex flex-wrap items-center justify-center gap-2">
   <Button type="button" onClick={() => setIsManualModalOpen(true)} className="h-11 min-h-11 px-4 gap-2 text-xs font-bold focus-visible:ring-2">
     <Plus className="size-4" />
     Novo Agendamento
   </Button>
   {hasActiveFilters ? (
     <Button type="button" variant="outline" onClick={clearFilters} className="h-11 min-h-11 px-4 text-xs font-bold focus-visible:ring-2">
       Limpar Filtros
     </Button>
   ) : (
     <>
       <Button asChild variant="outline" className="h-11 min-h-11 px-4 text-xs font-bold focus-visible:ring-2">
         <Link to="/workspace/agenda/servicos">Configurar Serviços</Link>
       </Button>
       <Button asChild variant="outline" className="h-11 min-h-11 px-4 text-xs font-bold focus-visible:ring-2">
         <Link to="/workspace/agenda/recursos">Cadastrar Profissionais</Link>
       </Button>
     </>
   )}
 </div>
 </div>
 ) : (
 <div className="flex-1 overflow-x-auto scroll-area-carousel no-scrollbar pb-4">
 <div className="flex gap-4 min-w-max items-start">
 {Object.entries(groupedAppointments).map(([resourceName, col]) => (
 <div
 key={resourceName}
 className="w-80 flex flex-col gap-3 bg-card rounded-lg border border-border/50 p-4"
 >
 <div className="flex items-center justify-between pb-2 border-b border-border/40">
 <div className="flex items-center gap-2 min-w-0">
 <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center text-xs font-bold shrink-0">
 {resourceName.charAt(0).toUpperCase()}
 </div>
 <h3 className="font-bold text-sm text-foreground truncate">{resourceName}</h3>
 </div>
 <div className="flex items-center gap-1 shrink-0">
   <Badge variant="secondary" className="text-xs font-bold tabular-nums">
     {col.items.length}
   </Badge>
   <Button
     type="button"
     variant="ghost"
     size="icon"
     onClick={() => setIsManualModalOpen(true)}
     aria-label={`Novo agendamento para ${resourceName}`}
     className="size-11 min-h-11 min-w-11 rounded-lg focus-visible:ring-2"
   >
     <Plus className="size-4" />
   </Button>
 </div>
 </div>

 {col.items.length === 0 ? (
   <div className="py-8 text-center space-y-2">
     <p className="text-xs text-muted-foreground">Horários livres neste dia</p>
     <Button
       type="button"
       variant="outline"
       size="sm"
       onClick={() => setIsManualModalOpen(true)}
       className="h-11 min-h-11 px-3 text-xs font-bold focus-visible:ring-2"
     >
       <Plus className="size-3.5 mr-1" /> Agendar Horário
     </Button>
   </div>
 ) : (
 <div className="space-y-3">
 {col.items.map((appt: any) => {
   const apptPriceCents = resolveApptPriceCents(appt);
   const apptTitle = resolveApptTitle(appt);
   const canAct = ["pending", "confirmed", "checked_in", "in_service"].includes(appt.status);
   return (
 <div
 key={appt.id}
 className="p-4 rounded-lg bg-muted/30 space-y-3 transition-colors"
 >
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0">
 <button
   type="button"
   onClick={() => setSelectedDossierAppt(appt)}
   className="font-bold text-xs text-foreground hover:text-primary text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
 >
   {apptTitle}
 </button>
 {appt.pass_id && (
 <span className="inline-flex items-center gap-1 px-2 py-1 mt-1 rounded text-xs font-bold bg-primary/10 text-primary">
 <Ticket className="size-3" />
 Sessão #{appt.session_number || 1}
 </span>
 )}
 </div>
 {getStatusBadge(appt.status)}
 </div>

 <div className="flex items-center justify-between text-xs text-muted-foreground font-mono tabular-nums">
 <div className="flex items-center gap-1">
 <Clock className="size-3.5 text-primary" aria-hidden="true" />
 <span>
 {format(new Date(appt.scheduled_at), "HH:mm")} -{" "}
 {format(
 new Date(
 new Date(appt.scheduled_at).getTime() +
 (appt.duration_minutes || 60) * 60000,
 ),
 "HH:mm",
 )}
 </span>
 </div>
 {apptPriceCents > 0 && (
 <span className="font-bold text-foreground">
 {formatMoney(apptPriceCents)}
 </span>
 )}
 </div>

 <div className="pt-2 border-t border-border/30 flex items-center justify-between text-xs">
 <button
   type="button"
   onClick={() => setSelectedDossierAppt(appt)}
   className="font-semibold text-foreground hover:text-primary truncate max-w-36 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
 >
   {appt.guest_name || "Cliente"}
 </button>
 <div className="flex items-center gap-1">
 {appt.guest_phone && (
 <a
 href={`https://api.whatsapp.com/send?phone=${appt.guest_phone.replace(/\D/g, "")}&text=${encodeURIComponent(
 `Olá, *${appt.guest_name || "Cliente"}*! Confirmamos seu agendamento de *${apptTitle}* para *${format(new Date(appt.scheduled_at), "dd/MM 'às' HH:mm")}*. Qualquer dúvida estamos à disposição!`
 )}`}
 target="_blank"
 rel="noopener noreferrer"
 className="size-11 min-h-11 min-w-11 rounded-lg text-success hover:bg-success/10 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 aria-label={`Enviar lembrete via WhatsApp para ${appt.guest_name || "Cliente"}`}
 >
 <MessageCircle className="size-4" />
 </a>
 )}
 <Button
 variant="ghost"
 size="icon"
 className="size-11 min-h-11 min-w-11 rounded-lg text-success hover:bg-success/10 focus-visible:ring-2"
 aria-label={`Abrir comprovante digital de ${appt.guest_name || "Cliente"}`}
 onClick={() => handleOpenCompanion(appt, resourceName)}
 >
 <Smartphone className="size-4" />
 </Button>
 <Button
 variant="ghost"
 size="icon"
 className="size-11 min-h-11 min-w-11 rounded-lg text-muted-foreground hover:text-foreground focus-visible:ring-2"
 aria-label={`Abrir ${recordActionLabel} de ${appt.guest_name || "Cliente"}`}
 onClick={() =>
 setSelectedAppt({ id: appt.id, name: appt.guest_name || "Cliente" })
 }
 >
 <FileText className="size-4 text-primary" />
 </Button>
 </div>
 </div>

 {canAct && (
 <div className="flex flex-col gap-2 pt-1">
 <div className="grid grid-cols-2 gap-2">
 {["pending", "confirmed"].includes(appt.status) && (
   <Button
     size="sm"
     variant="outline"
     className="min-h-11 rounded-lg text-xs font-bold focus-visible:ring-2"
     onClick={() => statusMutation.mutate({ id: appt.id, status: "checked_in" })}
   >
     <UserCheck className="size-3.5 mr-1 text-primary" />
     Check-in
   </Button>
 )}
 {appt.status === "checked_in" && (
   <Button
     size="sm"
     variant="outline"
     className="min-h-11 rounded-lg text-xs font-bold focus-visible:ring-2"
     onClick={() => statusMutation.mutate({ id: appt.id, status: "in_service" })}
   >
     <Play className="size-3.5 mr-1 text-primary" />
     Iniciar
   </Button>
 )}
 <Button
   size="sm"
   className={cn(
     "min-h-11 rounded-lg text-xs font-bold focus-visible:ring-2",
     appt.status === "in_service" && "col-span-2",
   )}
   onClick={() => setCheckoutAppt(appt)}
 >
   <Receipt className="size-3.5 mr-1" />
   Fechar Comanda
 </Button>
 </div>
 <div className="flex items-center justify-between gap-1">
 <Button
   size="sm"
   variant="ghost"
   className="min-h-11 text-xs text-muted-foreground hover:text-destructive px-2 focus-visible:ring-2"
   onClick={() => statusMutation.mutate({ id: appt.id, status: "cancelled" })}
 >
   Cancelar
 </Button>
 <Button
   size="sm"
   variant="ghost"
   className="min-h-11 text-xs text-muted-foreground hover:text-destructive px-2 focus-visible:ring-2"
   onClick={() => statusMutation.mutate({ id: appt.id, status: "no_show", passId: appt.pass_id })}
 >
   Falta
 </Button>
 </div>
 </div>
 )}
 </div>
   );
 })}
 </div>
 )}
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
        onOpenCheckout={(appt) => setCheckoutAppt(appt)}
        onUpdated={invalidateAgendaCaches}
      />

      {/* ── Lançamento de Agendamento Manual (DEC-275) ── */}
      <ManualAppointmentModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        initialDate={selectedDate}
        onSuccess={invalidateAgendaCaches}
      />

      {/* ── Fechamento / Comanda do Atendimento (Belasis E2E) ── */}
      <AppointmentCheckoutModal
        isOpen={Boolean(checkoutAppt)}
        onClose={() => setCheckoutAppt(null)}
        appointment={checkoutAppt}
        onSuccess={invalidateAgendaCaches}
      />

      {/* ── Bloqueio de Horários & Lista de Espera (Belasis E2E) ── */}
      <ResourceBlockModal
        isOpen={isBlockModalOpen}
        onClose={() => setIsBlockModalOpen(false)}
        resources={resources}
        initialDate={selectedDate}
      />

      <BookingWaitlistSheet
        isOpen={isWaitlistOpen}
        onClose={() => setIsWaitlistOpen(false)}
        resources={resources}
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
