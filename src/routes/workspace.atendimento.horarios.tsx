import { useEffect, useRef, useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { getRealtimeChannel } from "@/services/realtime-channel";
import { EmptyState, ErrorState } from "@/components/state/states";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { toast } from "sonner";
import {
  CheckCircle2,
  Clock,
  GitBranch,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import {
  DEFAULT_COMPANY_SCHEDULE,
  parseDepartmentScheduleDays,
  resolveAutoRouteForIncomingMessage,
  type AgentScheduleRule,
  type CompanyScheduleConfig,
  type ScheduleHolidayException,
  type SectorScheduleRule,
} from "@/lib/atendimento/auto-routing-schedule";
import {
  formatConcurrencyScheduleSummary,
  normalizeConcurrencyLimit,
  type ConcurrencyLimitValue,
} from "@/lib/atendimento/concurrency-limits";
import { ConcurrencyLimitField } from "@/components/atendimento/ConcurrencyLimitField";
import { AtendimentoSubmoduleHeader } from "@/components/atendimento/AtendimentoSubmoduleHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { listTeamMembers } from "@/services/admin-team.functions";
import {
  createStoreQuickAnswer,
  deleteStoreQuickAnswer,
  listStoreQuickAnswers,
} from "@/services/chat-operations.functions";
import { runAttendanceOverflowSweep, saveStoreSupportSettings } from "@/services/chat.functions";
import { getStoreSettings } from "@/services/store.functions";
import {
  listChatDepartments,
  saveWhatsAppGovernanceConfig,
} from "@/services/whatsapp-channel-instances.functions";

const WEEKDAY_META = [
  { day: 1, short: "Seg", label: "Segunda" },
  { day: 2, short: "Ter", label: "Terça" },
  { day: 3, short: "Qua", label: "Quarta" },
  { day: 4, short: "Qui", label: "Quinta" },
  { day: 5, short: "Sex", label: "Sexta" },
  { day: 6, short: "Sáb", label: "Sábado" },
  { day: 0, short: "Dom", label: "Domingo" },
] as const;

export const Route = createFileRoute("/workspace/atendimento/horarios")({
  head: () => ({ meta: [{ title: "Horários — Atendimento" }] }),
  loader: async () => {
    try {
      const store = await getStoreSettings();
      const [quickAnswers, teamMembers, departments] = await Promise.all([
        listStoreQuickAnswers({ data: { storeId: store?.id } }),
        listTeamMembers().catch(() => []),
        listChatDepartments({ data: { storeId: store?.id } }).catch(() => []),
      ]);
      return {
        store,
        quickAnswers: quickAnswers || [],
        teamMembers: Array.isArray(teamMembers) ? teamMembers : [],
        departments: Array.isArray(departments) ? departments : [],
        loadError: null as string | null,
      };
    } catch (err: any) {
      return {
        store: null,
        quickAnswers: [],
        teamMembers: [],
        departments: [],
        loadError: err?.message || "Falha ao carregar horários e respostas rápidas.",
      };
    }
  },
  component: WorkspaceAtendimentoHorariosPage,
});

function deriveHorariosState(loaderData: any) {
  const storeObj = loaderData?.store || null;
  const support = (storeObj?.settings as any)?.support_settings || {};
  const govPerms = (storeObj?.settings as any)?.whatsapp_governance?.permissions || {};
  const departmentsList: any[] = Array.isArray(loaderData?.departments)
    ? loaderData.departments
    : [];

  const companySchedule: CompanyScheduleConfig = support.company_schedule?.weekdays
    ? {
        timeZone: support.company_schedule.timeZone || "America/Sao_Paulo",
        weekdays: support.company_schedule.weekdays,
        holidays: Array.isArray(support.holidays) ? support.holidays : [],
      }
    : {
        ...DEFAULT_COMPANY_SCHEDULE,
        holidays: Array.isArray(support.holidays) ? support.holidays : [],
      };

  const savedMap = new Map<string, SectorScheduleRule>();
  if (Array.isArray(support.sector_schedules)) {
    for (const s of support.sector_schedules) {
      if (s?.sectorKey) savedMap.set(s.sectorKey, s);
    }
  }

  let sectorSchedules: SectorScheduleRule[];
  if (departmentsList.length > 0) {
    sectorSchedules = departmentsList.map((d) => {
      const extra = savedMap.get(d.slug);
      return {
        id: String(d.id || extra?.id || d.slug),
        sectorKey: String(d.slug),
        sectorName: String(d.name),
        days:
          Array.isArray(extra?.days) && extra.days.length > 0
            ? extra.days
            : parseDepartmentScheduleDays(d.schedule_days),
        startTime: String(d.schedule_start || extra?.startTime || "08:00"),
        endTime: String(d.schedule_end || extra?.endTime || "18:00"),
        shifts:
          Array.isArray(d.schedule_shifts) && d.schedule_shifts.length > 0
            ? d.schedule_shifts
            : extra?.shifts,
        inheritCompanySchedule:
          typeof d.inherit_company_schedule === "boolean"
            ? d.inherit_company_schedule
            : Boolean(extra?.inheritCompanySchedule),
        routingMode:
          d.routing_mode === "round_robin" || extra?.routingMode === "round_robin"
            ? "round_robin"
            : "least_load",
        idleOverflowMinutes: Number(d.idle_overflow_minutes ?? extra?.idleOverflowMinutes ?? 5),
        aiOffHoursEnabled:
          typeof d.ai_off_hours_enabled === "boolean"
            ? d.ai_off_hours_enabled
            : extra?.aiOffHoursEnabled !== false,
        active: d.is_active !== false,
        fallbackSectorKey: d.fallback_sector_slug || extra?.fallbackSectorKey || null,
        awayMessage: d.away_message || extra?.awayMessage || null,
      };
    });
  } else if (Array.isArray(support.sector_schedules) && support.sector_schedules.length > 0) {
    sectorSchedules = support.sector_schedules;
  } else {
    sectorSchedules = [
      {
        id: "sec_comercial",
        sectorKey: "comercial",
        sectorName: "Comercial",
        days: [1, 2, 3, 4, 5, 6],
        startTime: "08:00",
        endTime: "18:00",
        inheritCompanySchedule: true,
        routingMode: "round_robin",
        idleOverflowMinutes: 5,
        aiOffHoursEnabled: true,
        active: true,
        fallbackSectorKey: "plantao",
        awayMessage: null,
      },
      {
        id: "sec_suporte",
        sectorKey: "suporte",
        sectorName: "Suporte",
        days: [1, 2, 3, 4, 5],
        startTime: "08:30",
        endTime: "18:00",
        inheritCompanySchedule: true,
        routingMode: "least_load",
        idleOverflowMinutes: 5,
        aiOffHoursEnabled: true,
        active: true,
        fallbackSectorKey: "plantao",
        awayMessage: null,
      },
      {
        id: "sec_plantao",
        sectorKey: "plantao",
        sectorName: "Plantão",
        days: [0, 1, 2, 3, 4, 5, 6],
        startTime: "00:00",
        endTime: "23:59",
        inheritCompanySchedule: false,
        routingMode: "least_load",
        idleOverflowMinutes: 5,
        aiOffHoursEnabled: true,
        active: true,
        fallbackSectorKey: null,
        awayMessage: null,
      },
    ];
  }

  return {
    companySchedule,
    autoReplyEnabled: support.auto_reply_enabled ?? true,
    autoRoutingEnabled: support.auto_routing_enabled ?? true,
    awayMessage: support.away_message || "",
    sectorSchedules,
    agentSchedules: (Array.isArray(support.agent_schedules)
      ? support.agent_schedules
      : []) as AgentScheduleRule[],
    holidays: (Array.isArray(support.holidays) ? support.holidays : []) as ScheduleHolidayException[],
    onlyManagersCanViewQr: govPerms.onlyManagersCanViewQr ?? true,
    onlyManagersCanDisconnect: govPerms.onlyManagersCanDisconnect ?? true,
    showAgentNamePrefixInMessages: govPerms.showAgentNamePrefixInMessages ?? true,
    autoConvertIncomingToLead: govPerms.autoConvertIncomingToLead ?? true,
    enableCatalogSalesBot: govPerms.enableCatalogSalesBot ?? true,
    autoOffHoursTasksEnabled: support.auto_off_hours_tasks_enabled ?? true,
  };
}

function WorkspaceAtendimentoHorariosPage() {
  const router = useRouter();
  const loaderData = (Route.useLoaderData?.() as any) || {};
  const loadError = loaderData.loadError || null;
  const store = loaderData.store || null;
  const initialGovPerms = (store?.settings as any)?.whatsapp_governance?.permissions || {};
  const initialDerived = deriveHorariosState(loaderData);

  // Nível 1: Expediente Estruturado da Empresa (Seg-Dom, múltiplos turnos, fuso horário e feriados)
  const [activeSection, setActiveSection] = useState<"all" | "expediente" | "roteamento" | "macros">("all");
  const [macroSearch, setMacroSearch] = useState("");
  const [companySchedule, setCompanySchedule] = useState<CompanyScheduleConfig>(
    () => initialDerived.companySchedule,
  );
  const [autoReplyEnabled, setAutoReplyEnabled] = useState<boolean>(
    initialDerived.autoReplyEnabled,
  );
  const [autoRoutingEnabled, setAutoRoutingEnabled] = useState<boolean>(
    initialDerived.autoRoutingEnabled,
  );
  const [awayMessage, setAwayMessage] = useState<string>(initialDerived.awayMessage);

  // Nível 2: Horários por Setor / Fila (mesclado com chat_departments SSOT)
  const [sectorSchedules, setSectorSchedules] = useState<SectorScheduleRule[]>(
    () => initialDerived.sectorSchedules,
  );
  const [agentSchedules, setAgentSchedules] = useState<AgentScheduleRule[]>(
    () => initialDerived.agentSchedules,
  );
  const [holidays, setHolidays] = useState<ScheduleHolidayException[]>(() => initialDerived.holidays);
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayLabel, setNewHolidayLabel] = useState("");
  const [newHolidayClosed, setNewHolidayClosed] = useState(true);
  const [isSweepingOverflow, setIsSweepingOverflow] = useState(false);
  const teamMembers: Array<{ id: string; profile_id?: string; full_name?: string; name?: string; max_concurrent_chats?: number | null; max_concurrent_tickets?: number | null }> =
    Array.isArray(loaderData.teamMembers) ? loaderData.teamMembers : [];
  const [newSectorName, setNewSectorName] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [newAgentName, setNewAgentName] = useState("");
  const [newAgentSector, setNewAgentSector] = useState(sectorSchedules[0]?.sectorKey || "comercial");
  const [newAgentStart, setNewAgentStart] = useState("08:00");
  const [newAgentEnd, setNewAgentEnd] = useState("18:00");
  const [newAgentMaxChats, setNewAgentMaxChats] = useState<ConcurrencyLimitValue>(10);

  // Governança global de atendimento
  const [onlyManagersCanViewQr, setOnlyManagersCanViewQr] = useState<boolean>(
    initialDerived.onlyManagersCanViewQr,
  );
  const [onlyManagersCanDisconnect, setOnlyManagersCanDisconnect] = useState<boolean>(
    initialDerived.onlyManagersCanDisconnect,
  );
  const [showAgentNamePrefixInMessages, setShowAgentNamePrefixInMessages] = useState<boolean>(
    initialDerived.showAgentNamePrefixInMessages,
  );
  const [autoConvertIncomingToLead, setAutoConvertIncomingToLead] = useState<boolean>(
    initialDerived.autoConvertIncomingToLead,
  );
  const [enableCatalogSalesBot, setEnableCatalogSalesBot] = useState<boolean>(
    initialDerived.enableCatalogSalesBot,
  );
  const [autoOffHoursTasksEnabled, setAutoOffHoursTasksEnabled] = useState<boolean>(
    initialDerived.autoOffHoursTasksEnabled,
  );
  const [isSavingAll, setIsSavingAll] = useState(false);
  const lastSyncedSnapshotRef = useRef<string>(JSON.stringify(initialDerived));

  // Respostas Rápidas / Macros
  const [quickAnswers, setQuickAnswers] = useState<any[]>(loaderData.quickAnswers || []);
  const [shortcut, setShortcut] = useState("");
  const [macroTitle, setMacroTitle] = useState("");
  const [macroCategory, setMacroCategory] = useState("geral");
  const [macroMessage, setMacroMessage] = useState("");
  const [isSavingMacro, setIsSavingMacro] = useState(false);

  useEffect(() => {
    setQuickAnswers(loaderData.quickAnswers || []);
  }, [loaderData.quickAnswers]);

  useEffect(() => {
    const currentSnapshot = JSON.stringify({
      companySchedule,
      autoReplyEnabled,
      autoRoutingEnabled,
      awayMessage,
      sectorSchedules,
      agentSchedules,
      holidays,
      onlyManagersCanViewQr,
      onlyManagersCanDisconnect,
      showAgentNamePrefixInMessages,
      autoConvertIncomingToLead,
      enableCatalogSalesBot,
      autoOffHoursTasksEnabled,
    });
    const hasUnsavedEdits = currentSnapshot !== lastSyncedSnapshotRef.current;
    if (hasUnsavedEdits) return;

    const nextDerived = deriveHorariosState(loaderData);
    const nextSnapshot = JSON.stringify(nextDerived);
    if (nextSnapshot === lastSyncedSnapshotRef.current) return;

    lastSyncedSnapshotRef.current = nextSnapshot;
    setCompanySchedule(nextDerived.companySchedule);
    setAutoReplyEnabled(nextDerived.autoReplyEnabled);
    setAutoRoutingEnabled(nextDerived.autoRoutingEnabled);
    setAwayMessage(nextDerived.awayMessage);
    setSectorSchedules(nextDerived.sectorSchedules);
    setAgentSchedules(nextDerived.agentSchedules);
    setHolidays(nextDerived.holidays);
    setOnlyManagersCanViewQr(nextDerived.onlyManagersCanViewQr);
    setOnlyManagersCanDisconnect(nextDerived.onlyManagersCanDisconnect);
    setShowAgentNamePrefixInMessages(nextDerived.showAgentNamePrefixInMessages);
    setAutoConvertIncomingToLead(nextDerived.autoConvertIncomingToLead);
    setEnableCatalogSalesBot(nextDerived.enableCatalogSalesBot);
    setAutoOffHoursTasksEnabled(nextDerived.autoOffHoursTasksEnabled);
  }, [loaderData.store, loaderData.departments]);

  useEffect(() => {
    const storeId = store?.id;
    if (!storeId) return;
    let debounceTimer: number | null = null;
    const refreshLive = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void router.invalidate();
      }, 800);
    };
    const filter = `store_id=eq.${storeId}`;
    const { channel, unsubscribe } = getRealtimeChannel(`atendimento-horarios:${storeId}`);
    channel
      ?.on("postgres_changes", { event: "*", schema: "public", table: "store_quick_answers", filter }, refreshLive)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_departments", filter }, refreshLive)
      .subscribe();
    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      unsubscribe();
    };
  }, [store?.id, router]);

  const handleSaveHorariosAndGovernance = async () => {
    setIsSavingAll(true);
    try {
      // Gera resumo legado support_schedules a partir do companySchedule para 100% retrocompatibilidade
      const legacySummary = WEEKDAY_META.map((w) => {
        const cfg = companySchedule.weekdays[w.day];
        const active = Boolean(cfg?.active && cfg.shifts.length > 0);
        const hours = active
          ? cfg.shifts.map((s) => `${s.startTime} às ${s.endTime}`).join(" / ")
          : "Fechado";
        return { day: w.label, hours, active };
      });
      const normalizedCompanySchedule = {
        timeZone: companySchedule.timeZone || "America/Sao_Paulo",
        weekdays: Object.fromEntries(
          Object.entries(companySchedule.weekdays).map(([k, v]) => [String(k), v]),
        ),
        holidays,
      };

      await saveStoreSupportSettings({
        data: {
          storeId: store?.id,
          away_message: awayMessage,
          auto_reply_enabled: autoReplyEnabled,
          auto_routing_enabled: autoRoutingEnabled,
          auto_off_hours_tasks_enabled: autoOffHoursTasksEnabled,
          company_schedule: normalizedCompanySchedule,
          support_schedules: legacySummary,
          sector_schedules: sectorSchedules,
          agent_schedules: agentSchedules,
          holidays,
        },
      });

      await saveWhatsAppGovernanceConfig({
        data: {
          storeId: store?.id,
          permissions: {
            onlyManagersCanViewQr,
            onlyManagersCanDisconnect,
            showAgentNamePrefixInMessages,
            autoConvertIncomingToLead,
            defaultLeadSource: initialGovPerms.defaultLeadSource || "WhatsApp Orgânico",
            enableMobilityBookingBot: Boolean(initialGovPerms.enableMobilityBookingBot),
            enableCatalogSalesBot,
            enableCorporateTravelBot: Boolean(initialGovPerms.enableCorporateTravelBot),
          },
        },
      });

      lastSyncedSnapshotRef.current = JSON.stringify({
        companySchedule,
        autoReplyEnabled,
        autoRoutingEnabled,
        awayMessage,
        sectorSchedules,
        agentSchedules,
        holidays,
        onlyManagersCanViewQr,
        onlyManagersCanDisconnect,
        showAgentNamePrefixInMessages,
        autoConvertIncomingToLead,
        enableCatalogSalesBot,
        autoOffHoursTasksEnabled,
      });
      toast.success("Horários, ausência e regras salvos com sucesso!");
      void router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar configurações.");
    } finally {
      setIsSavingAll(false);
    }
  };

  const handleAddMacro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortcut.trim() || !macroTitle.trim() || !macroMessage.trim()) {
      toast.error("Preencha atalho, título e conteúdo da resposta rápida.");
      return;
    }
    setIsSavingMacro(true);
    try {
      await createStoreQuickAnswer({
        data: {
          storeId: store?.id,
          shortcut: shortcut.trim().replace(/^\//, ""),
          title: macroTitle.trim(),
          category: macroCategory.trim() || "geral",
          message: macroMessage.trim(),
        },
      });
      const fresh = await listStoreQuickAnswers({ data: { storeId: store?.id } });
      setQuickAnswers(fresh || []);
      setShortcut("");
      setMacroTitle("");
      setMacroMessage("");
      toast.success("Resposta rápida salva e pronta para uso com /atalho.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar resposta rápida.");
    } finally {
      setIsSavingMacro(false);
    }
  };

  const handleDeleteMacro = async (id: string) => {
    const previous = quickAnswers;
    setQuickAnswers((prev) => prev.filter((item) => item.id !== id));
    try {
      await deleteStoreQuickAnswer({ data: { id, storeId: store?.id } });
      toast.success("Resposta rápida removida.");
    } catch (err: any) {
      setQuickAnswers(previous);
      toast.error(err?.message || "Erro ao remover resposta rápida.");
    }
  };

  const handleSweepOverflow = async () => {
    setIsSweepingOverflow(true);
    try {
      const res = await runAttendanceOverflowSweep({ data: { storeId: store?.id } });
      toast.success(
        `Transbordo verificado: ${res.transferredThreads} chats e ${res.transferredTickets} tickets redistribuídos.`,
      );
    } catch (err: any) {
      toast.error(err?.message || "Erro ao verificar transbordo.");
    } finally {
      setIsSweepingOverflow(false);
    }
  };

  const filteredQuickAnswers = quickAnswers.filter((qa) => {
    const q = macroSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(qa.shortcut || "").toLowerCase().includes(q) ||
      String(qa.title || "").toLowerCase().includes(q) ||
      String(qa.category || "").toLowerCase().includes(q) ||
      String(qa.message || qa.content || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-full px-0 sm:px-4 space-y-6">
      <AtendimentoSubmoduleHeader
        activeKey="horarios"
        title="Horários"
        showPrimaryChatCta={false}
      />

      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "all", label: "Visão Geral", icon: Clock },
          { id: "expediente", label: "Expediente & Feriados", icon: ShieldCheck },
          { id: "roteamento", label: "Setores & Escalas", icon: GitBranch },
          { id: "macros", label: "Respostas Rápidas", icon: Zap, count: quickAnswers.length },
        ]}
        activeTab={activeSection}
        onTabChange={(tabId) => setActiveSection(tabId as any)}
        searchValue={macroSearch}
        onSearchChange={setMacroSearch}
        searchPlaceholder="Buscar respostas rápidas (/) por atalho, título ou texto..."
        secondaryAction={{
          label: "Verificar Transbordo",
          loading: isSweepingOverflow,
          disabled: isSweepingOverflow,
          onClick: handleSweepOverflow,
        }}
        primaryAction={{
          label: "Salvar Horários",
          icon: CheckCircle2,
          loading: isSavingAll,
          disabled: isSavingAll,
          onClick: handleSaveHorariosAndGovernance,
        }}
      />

      {loadError ? (
        <ErrorState
          title="Falha ao carregar horários e governança"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      ) : null}

      {(activeSection === "all" || activeSection === "expediente") && (
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Nível 1: Expediente da Empresa (Seg-Dom com múltiplos turnos, fuso horário e feriados) */}
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="size-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground">Expediente da Empresa</h2>
            </div>
            <Select
              value={companySchedule.timeZone || "America/Sao_Paulo"}
              onValueChange={(tz) =>
                setCompanySchedule((prev) => ({ ...prev, timeZone: tz }))
              }
            >
              <SelectTrigger aria-label="Fuso horário" className="h-11 min-h-11 w-48 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="America/Sao_Paulo">Brasília (UTC-3)</SelectItem>
                <SelectItem value="America/Manaus">Manaus (UTC-4)</SelectItem>
                <SelectItem value="America/Fortaleza">Nordeste (UTC-3)</SelectItem>
                <SelectItem value="America/Rio_Branco">Acre (UTC-5)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            {WEEKDAY_META.map((w) => {
              const cfg = companySchedule.weekdays[w.day] || { active: false, shifts: [] };
              return (
                <div
                  key={w.day}
                  className="p-3 rounded-lg bg-muted/30 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">{w.label}</span>
                    <div className="flex items-center gap-2">
                      {cfg.active && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setCompanySchedule((prev) => {
                              const cur = prev.weekdays[w.day] || { active: true, shifts: [] };
                              return {
                                ...prev,
                                weekdays: {
                                  ...prev.weekdays,
                                  [w.day]: {
                                    ...cur,
                                    shifts: [...cur.shifts, { startTime: "13:30", endTime: "18:00" }],
                                  },
                                },
                              };
                            });
                          }}
                          className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-2 rounded-lg text-xs gap-1"
                        >
                          <Plus className="size-3.5" />
                          <span>Turno</span>
                        </Button>
                      )}
                      <Switch
                        id={`day-active-${w.day}`}
                        checked={cfg.active}
                        onCheckedChange={(checked) => {
                          setCompanySchedule((prev) => ({
                            ...prev,
                            weekdays: {
                              ...prev.weekdays,
                              [w.day]: {
                                active: checked,
                                shifts:
                                  checked && (!prev.weekdays[w.day]?.shifts || prev.weekdays[w.day].shifts.length === 0)
                                    ? [{ startTime: "08:00", endTime: "18:00" }]
                                    : prev.weekdays[w.day]?.shifts || [],
                              },
                            },
                          }));
                        }}
                      />
                    </div>
                  </div>
                  {cfg.active && (
                    <div className="space-y-2">
                      {cfg.shifts.map((shift, sIdx) => (
                        <div key={sIdx} className="flex items-center gap-2">
                          <Input
                            type="time"
                            aria-label={`Início turno ${sIdx + 1} ${w.label}`}
                            value={shift.startTime}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCompanySchedule((prev) => {
                                const cur = prev.weekdays[w.day];
                                const nextShifts = cur.shifts.map((sh, i) =>
                                  i === sIdx ? { ...sh, startTime: val } : sh,
                                );
                                return {
                                  ...prev,
                                  weekdays: { ...prev.weekdays, [w.day]: { ...cur, shifts: nextShifts } },
                                };
                              });
                            }}
                            className="h-11 min-h-11 text-xs font-mono bg-background"
                          />
                          <span className="text-xs text-muted-foreground">às</span>
                          <Input
                            type="time"
                            aria-label={`Fim turno ${sIdx + 1} ${w.label}`}
                            value={shift.endTime}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCompanySchedule((prev) => {
                                const cur = prev.weekdays[w.day];
                                const nextShifts = cur.shifts.map((sh, i) =>
                                  i === sIdx ? { ...sh, endTime: val } : sh,
                                );
                                return {
                                  ...prev,
                                  weekdays: { ...prev.weekdays, [w.day]: { ...cur, shifts: nextShifts } },
                                };
                              });
                            }}
                            className="h-11 min-h-11 text-xs font-mono bg-background"
                          />
                          {cfg.shifts.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Remover turno ${sIdx + 1} de ${w.label}`}
                              onClick={() => {
                                setCompanySchedule((prev) => {
                                  const cur = prev.weekdays[w.day];
                                  return {
                                    ...prev,
                                    weekdays: {
                                      ...prev.weekdays,
                                      [w.day]: {
                                        ...cur,
                                        shifts: cur.shifts.filter((_, i) => i !== sIdx),
                                      },
                                    },
                                  };
                                });
                              }}
                              className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive shrink-0"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="pt-3 border-t border-border/50 space-y-2">
            <span className="text-xs font-semibold text-foreground block">Feriados e Exceções</span>
            {holidays.length > 0 && (
              <div className="space-y-1">
                {holidays.map((h, hIdx) => (
                  <div
                    key={`${h.date}-${hIdx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-muted/30 text-xs"
                  >
                    <span className="font-mono text-foreground">{h.date}</span>
                    <span className="flex-1 truncate text-muted-foreground">{h.label}</span>
                    <Badge variant="outline" className="text-xs">
                      {h.closed ? "Fechado" : "Turno Especial"}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover feriado ${h.label}`}
                      onClick={() => setHolidays((prev) => prev.filter((_, i) => i !== hIdx))}
                      className="size-11 min-h-11 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <Input
                type="date"
                aria-label="Data do feriado"
                value={newHolidayDate}
                onChange={(e) => setNewHolidayDate(e.target.value)}
                className="sm:col-span-4 h-11 min-h-11 text-xs"
              />
              <Input
                value={newHolidayLabel}
                onChange={(e) => setNewHolidayLabel(e.target.value)}
                placeholder="Nome do feriado"
                className="sm:col-span-4 h-11 min-h-11 text-xs"
              />
              <Select
                value={newHolidayClosed ? "closed" : "special"}
                onValueChange={(v) => setNewHolidayClosed(v === "closed")}
              >
                <SelectTrigger aria-label="Tipo de feriado" className="sm:col-span-2 h-11 min-h-11 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="closed">Fechado</SelectItem>
                  <SelectItem value="special">Plantão</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (!newHolidayDate || !newHolidayLabel.trim()) return;
                  setHolidays((prev) => [
                    ...prev,
                    {
                      date: newHolidayDate,
                      label: newHolidayLabel.trim(),
                      closed: newHolidayClosed,
                      ...(!newHolidayClosed ? { shifts: [{ startTime: "09:00", endTime: "13:00" }] } : {}),
                    },
                  ]);
                  setNewHolidayDate("");
                  setNewHolidayLabel("");
                }}
                className="sm:col-span-2 h-11 min-h-11 rounded-lg text-xs"
              >
                Adicionar
              </Button>
            </div>
          </div>
        </div>

        {/* Card Ausência & Regras de Segurança */}
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <ShieldCheck className="size-4 text-muted-foreground" />
              <span>Ausência e Governança</span>
            </h2>
            <div className="flex items-center gap-2">
              <Switch
                id="auto-reply-hours"
                checked={autoReplyEnabled}
                onCheckedChange={setAutoReplyEnabled}
              />
              <Label htmlFor="auto-reply-hours" className="text-xs cursor-pointer">
                Auto-resposta fora do horário
              </Label>
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium text-muted-foreground">
              Mensagem Automática de Ausência
            </Label>
            <Textarea
              rows={3}
              value={awayMessage}
              onChange={(e) => setAwayMessage(e.target.value)}
              placeholder="Nosso atendimento retorna no próximo horário útil..."
              className="text-xs resize-none"
            />
          </div>

          <div className="divide-y divide-border/50">
            <div className="py-3 flex items-center justify-between gap-2">
              <Label htmlFor="gov-qr" className="text-xs cursor-pointer">
                Somente gestores geram/veem QR Code
              </Label>
              <Switch
                id="gov-qr"
                checked={onlyManagersCanViewQr}
                onCheckedChange={setOnlyManagersCanViewQr}
              />
            </div>
            <div className="py-3 flex items-center justify-between gap-2">
              <Label htmlFor="gov-disc" className="text-xs cursor-pointer">
                Somente gestores desconectam aparelhos
              </Label>
              <Switch
                id="gov-disc"
                checked={onlyManagersCanDisconnect}
                onCheckedChange={setOnlyManagersCanDisconnect}
              />
            </div>
            <div className="py-3 flex items-center justify-between gap-2">
              <Label htmlFor="gov-prefix" className="text-xs cursor-pointer">
                Identificar nome do atendente na mensagem
              </Label>
              <Switch
                id="gov-prefix"
                checked={showAgentNamePrefixInMessages}
                onCheckedChange={setShowAgentNamePrefixInMessages}
              />
            </div>
            <div className="py-3 flex items-center justify-between gap-2">
              <Label htmlFor="gov-lead" className="text-xs cursor-pointer">
                Converter novas conversas em leads CRM automaticamente
              </Label>
              <Switch
                id="gov-lead"
                checked={autoConvertIncomingToLead}
                onCheckedChange={setAutoConvertIncomingToLead}
              />
            </div>
            <div className="py-3 flex items-center justify-between gap-2">
              <Label htmlFor="gov-bot" className="text-xs cursor-pointer">
                Habilitar assistente comercial de catálogo
              </Label>
              <Switch
                id="gov-bot"
                checked={enableCatalogSalesBot}
                onCheckedChange={setEnableCatalogSalesBot}
              />
            </div>
            <div className="py-3 flex items-center justify-between gap-2">
              <div className="space-y-1 pr-2">
                <Label htmlFor="gov-offhours-tasks" className="text-xs cursor-pointer">
                  Gerar tarefa automática de retorno fora do expediente
                </Label>
                <p className="text-2xs text-muted-foreground">
                  Contatos internos, equipe, fornecedores ou ignorados nunca geram tarefas.
                </p>
              </div>
              <Switch
                id="gov-offhours-tasks"
                checked={autoOffHoursTasksEnabled}
                onCheckedChange={setAutoOffHoursTasksEnabled}
              />
            </div>
          </div>
        </div>
      </section>
      )}

      {/* Horários por Setor & Roteamento Automático + Escala Individual por Atendente */}
      {(activeSection === "all" || activeSection === "roteamento") && (
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitBranch className="size-4 text-primary" />
              <div>
                <h2 className="text-sm font-semibold text-foreground">Roteamento por Setor</h2>
              </div>
            </div>
            <Switch
              id="auto-routing-toggle"
              checked={autoRoutingEnabled}
              onCheckedChange={setAutoRoutingEnabled}
            />
          </div>

          <div className="space-y-3">
            {sectorSchedules.map((sec, idx) => {
              const liveDecision = resolveAutoRouteForIncomingMessage({
                requestedSectorKey: sec.sectorKey,
                sectorSchedules,
                agentSchedules,
                companySchedule,
                holidays,
                globalAwayMessage: awayMessage,
              });
              return (
                <div key={sec.id} className="p-3 rounded-lg bg-muted/30 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold text-foreground truncate">{sec.sectorName}</span>
                      <Badge variant="outline" className="text-2xs font-mono">
                        {liveDecision.routed ? "Aberto agora" : "Fora do horário"}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={sec.active}
                        onCheckedChange={(checked) => {
                          setSectorSchedules((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, active: checked } : s)),
                          );
                        }}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remover setor ${sec.sectorName}`}
                        onClick={() => setSectorSchedules((prev) => prev.filter((s) => s.id !== sec.id))}
                        className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`sec-inherit-${sec.id}`}
                        checked={Boolean(sec.inheritCompanySchedule)}
                        onCheckedChange={(checked) => {
                          setSectorSchedules((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, inheritCompanySchedule: checked } : s)),
                          );
                        }}
                      />
                      <Label htmlFor={`sec-inherit-${sec.id}`} className="text-xs cursor-pointer">
                        Herdar empresa
                      </Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`sec-ai-off-${sec.id}`}
                        checked={sec.aiOffHoursEnabled !== false}
                        onCheckedChange={(checked) => {
                          setSectorSchedules((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, aiOffHoursEnabled: checked } : s)),
                          );
                        }}
                      />
                      <Label htmlFor={`sec-ai-off-${sec.id}`} className="text-xs cursor-pointer">
                        IA plantão
                      </Label>
                    </div>
                  </div>

                  {!sec.inheritCompanySchedule && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="time"
                        aria-label={`Início ${sec.sectorName}`}
                        value={sec.startTime}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSectorSchedules((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, startTime: val } : s)),
                          );
                        }}
                        className="h-11 min-h-11 text-xs font-mono bg-background"
                      />
                      <Input
                        type="time"
                        aria-label={`Fim ${sec.sectorName}`}
                        value={sec.endTime}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSectorSchedules((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, endTime: val } : s)),
                          );
                        }}
                        className="h-11 min-h-11 text-xs font-mono bg-background"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Select
                      value={sec.routingMode || "least_load"}
                      onValueChange={(val) => {
                        setSectorSchedules((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, routingMode: val as "round_robin" | "least_load" } : s,
                          ),
                        );
                      }}
                    >
                      <SelectTrigger aria-label={`Distribuição ${sec.sectorName}`} className="h-11 min-h-11 text-xs bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="round_robin">Round-Robin</SelectItem>
                        <SelectItem value="least_load">Menor Carga</SelectItem>
                      </SelectContent>
                    </Select>

                    <Input
                      type="number"
                      min={1}
                      max={120}
                      aria-label={`Transbordo em minutos ${sec.sectorName}`}
                      value={sec.idleOverflowMinutes ?? 5}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 5);
                        setSectorSchedules((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, idleOverflowMinutes: val } : s)),
                        );
                      }}
                      placeholder="Transbordo (min)"
                      className="h-11 min-h-11 text-xs font-mono bg-background"
                    />

                    <Select
                      value={sec.fallbackSectorKey || "none"}
                      onValueChange={(val) => {
                        setSectorSchedules((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, fallbackSectorKey: val === "none" ? null : val } : s,
                          ),
                        );
                      }}
                    >
                      <SelectTrigger aria-label={`Transbordo ${sec.sectorName}`} className="h-11 min-h-11 text-xs bg-background">
                        <SelectValue placeholder="Sem transbordo" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sem transbordo</SelectItem>
                        {sectorSchedules
                          .filter((other) => other.sectorKey !== sec.sectorKey)
                          .map((other) => (
                            <SelectItem key={other.sectorKey} value={other.sectorKey}>
                              Transbordo: {other.sectorName}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <Input
                    value={sec.awayMessage || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSectorSchedules((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, awayMessage: val || null } : s)),
                      );
                    }}
                    placeholder={`Mensagem de ausência própria de ${sec.sectorName} (opcional)`}
                    className="h-11 min-h-11 text-xs bg-background"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex gap-2 pt-1">
            <Input
              value={newSectorName}
              onChange={(e) => setNewSectorName(e.target.value)}
              placeholder="Novo setor (ex: Financeiro, Atendimento)"
              className="h-11 min-h-11 text-xs flex-1"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const name = newSectorName.trim();
                if (!name) return;
                const key = name
                  .toLowerCase()
                  .normalize("NFD")
                  .replace(/[\u0300-\u036f]/g, "")
                  .replace(/[^a-z0-9]+/g, "_")
                  .replace(/^_|_$/g, "") || `setor_${Date.now()}`;
                setSectorSchedules((prev) => [
                  ...prev,
                  {
                    id: `sec_${Date.now()}`,
                    sectorKey: key,
                    sectorName: name,
                    days: [1, 2, 3, 4, 5],
                    startTime: "08:00",
                    endTime: "18:00",
                    inheritCompanySchedule: true,
                    routingMode: "least_load",
                    idleOverflowMinutes: 5,
                    aiOffHoursEnabled: true,
                    active: true,
                    fallbackSectorKey: null,
                    awayMessage: null,
                  },
                ]);
                setNewSectorName("");
              }}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-1"
            >
              <Plus className="size-3.5" />
              <span>Setor</span>
            </Button>
          </div>
        </div>

        {/* Nível 3: Escala Individual por Atendente */}
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">Escala por Atendente</h2>
          </div>

          {agentSchedules.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center rounded-lg bg-muted/20">
              Nenhum atendente escalado individualmente.
            </p>
          ) : (
            <div className="space-y-2">
              {agentSchedules.map((ag, idx) => (
                <div
                  key={ag.id}
                  className="p-3 rounded-lg bg-muted/30 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">{ag.agentName}</p>
                    <p className="text-muted-foreground font-mono">
                      {ag.sectorKey} • {ag.startTime}–{ag.endTime} • {formatConcurrencyScheduleSummary(ag.maxConcurrentChats)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Switch
                      checked={ag.active}
                      onCheckedChange={(checked) => {
                        setAgentSchedules((prev) =>
                          prev.map((a, i) => (i === idx ? { ...a, active: checked } : a)),
                        );
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover escala de ${ag.agentName}`}
                      onClick={() => setAgentSchedules((prev) => prev.filter((a) => a.id !== ag.id))}
                      className="size-11 min-h-11 min-w-11 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
            {teamMembers.length > 0 ? (
              <Select
                value={selectedMemberId || "none"}
                onValueChange={(id) => {
                  if (id === "none") {
                    setSelectedMemberId("");
                    setNewAgentName("");
                    return;
                  }
                  setSelectedMemberId(id);
                  const found = teamMembers.find((m) => (m.profile_id || m.id) === id);
                  if (found) {
                    setNewAgentName(found.full_name || found.name || "");
                    if (found.max_concurrent_chats !== undefined) {
                      setNewAgentMaxChats(normalizeConcurrencyLimit(found.max_concurrent_chats));
                    }
                  }
                }}
              >
                <SelectTrigger aria-label="Selecionar atendente da equipe" className="sm:col-span-4 h-11 min-h-11 text-xs">
                  <SelectValue placeholder="Selecionar atendente" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Selecionar atendente</SelectItem>
                  {teamMembers.map((m) => {
                    const pid = m.profile_id || m.id;
                    return (
                      <SelectItem key={pid} value={pid}>
                        {m.full_name || m.name || pid.slice(0, 8)}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            ) : (
              <Input
                value={newAgentName}
                onChange={(e) => setNewAgentName(e.target.value)}
                placeholder="Nome do atendente"
                className="sm:col-span-4 h-11 min-h-11 text-xs"
              />
            )}
            <Select
              value={newAgentSector}
              onValueChange={setNewAgentSector}
            >
              <SelectTrigger aria-label="Setor do atendente" className="sm:col-span-3 h-11 min-h-11 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sectorSchedules.map((s) => (
                  <SelectItem key={s.sectorKey} value={s.sectorKey}>
                    {s.sectorName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="time"
              aria-label="Início do turno do atendente"
              value={newAgentStart}
              onChange={(e) => setNewAgentStart(e.target.value)}
              className="sm:col-span-2 h-11 min-h-11 text-xs font-mono"
            />
            <Input
              type="time"
              aria-label="Fim do turno do atendente"
              value={newAgentEnd}
              onChange={(e) => setNewAgentEnd(e.target.value)}
              className="sm:col-span-2 h-11 min-h-11 text-xs font-mono"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const name = newAgentName.trim();
                const resolvedProfileId = selectedMemberId || "";
                if (!name && !resolvedProfileId) return;
                setAgentSchedules((prev) => [
                  ...prev,
                  {
                    id: `ag_${Date.now()}`,
                    agentProfileId: resolvedProfileId || name.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
                    agentName: name || resolvedProfileId,
                    sectorKey: newAgentSector || sectorSchedules[0]?.sectorKey || "comercial",
                    days: [1, 2, 3, 4, 5],
                    startTime: newAgentStart || "08:00",
                    endTime: newAgentEnd || "18:00",
                    active: true,
                    attendancePresence: "online",
                    maxConcurrentChats:
                      newAgentMaxChats === null ? null : normalizeConcurrencyLimit(newAgentMaxChats),
                  },
                ]);
                setSelectedMemberId("");
                setNewAgentName("");
              }}
              className="sm:col-span-1 h-11 min-h-11 px-2 rounded-lg text-xs"
              aria-label="Adicionar atendente à escala"
            >
              <Plus className="size-4" />
            </Button>
          </div>
          <ConcurrencyLimitField
            id="schedule-agent-max-chats"
            label="Limite simultâneo nesta escala"
            value={newAgentMaxChats}
            onChange={setNewAgentMaxChats}
            showPresets={false}
          />
        </div>
      </section>
      )}

      {/* Macros / Respostas Rápidas (/) */}
      {(activeSection === "all" || activeSection === "macros") && (
      <section className="rounded-xl border border-border/60 bg-card p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Zap className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">Respostas Rápidas (/)</h2>
        </div>

        <form onSubmit={handleAddMacro} className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-2 space-y-1">
            <Label className="text-xs font-medium">Atalho</Label>
            <Input
              value={shortcut}
              onChange={(e) => setShortcut(e.target.value)}
              placeholder="/pix"
              className="h-11 min-h-11 text-xs font-mono"
            />
          </div>
          <div className="lg:col-span-3 space-y-1">
            <Label className="text-xs font-medium">Título</Label>
            <Input
              value={macroTitle}
              onChange={(e) => setMacroTitle(e.target.value)}
              placeholder="Chave Pix Comercial"
              className="h-11 min-h-11 text-xs"
            />
          </div>
          <div className="lg:col-span-2 space-y-1">
            <Label className="text-xs font-medium">Categoria</Label>
            <Input
              value={macroCategory}
              onChange={(e) => setMacroCategory(e.target.value)}
              placeholder="financeiro"
              className="h-11 min-h-11 text-xs"
            />
          </div>
          <div className="lg:col-span-3 space-y-1">
            <Label className="text-xs font-medium">Mensagem</Label>
            <Input
              value={macroMessage}
              onChange={(e) => setMacroMessage(e.target.value)}
              placeholder="Olá {{nome_cliente}}, segue nosso link..."
              className="h-11 min-h-11 text-xs"
            />
          </div>
          <div className="lg:col-span-2">
            <Button
              type="submit"
              variant="outline"
              disabled={isSavingMacro}
              className="w-full h-11 min-h-11 text-xs font-medium gap-2 border-border/60"
            >
              {isSavingMacro ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
              <span>Adicionar</span>
            </Button>
          </div>
        </form>

        {filteredQuickAnswers.length === 0 ? (
          <EmptyState
            icon={Zap}
            title={quickAnswers.length === 0 ? "Nenhuma resposta rápida cadastrada" : "Nenhuma resposta rápida encontrada"}
            description={
              quickAnswers.length === 0
                ? "Adicione atalhos de texto para agilizar o atendimento da equipe."
                : "Tente ajustar o termo de busca."
            }
          />
        ) : (
          <div className="divide-y divide-border/50">
            {filteredQuickAnswers.map((qa) => (
              <div
                key={qa.id}
                className="py-3 flex items-start justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="secondary" className="font-mono text-xs">
                      /{qa.shortcut}
                    </Badge>
                    <span className="font-semibold text-foreground">{qa.title}</span>
                    <span className="text-muted-foreground">• {qa.category || "geral"}</span>
                  </div>
                  <p className="text-muted-foreground whitespace-pre-line break-words">
                    {qa.message || qa.content}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Excluir resposta rápida ${qa.shortcut}`}
                  onClick={() => handleDeleteMacro(qa.id)}
                  className="size-11 min-w-11 min-h-11 text-destructive shrink-0 focus-visible:ring-2 focus-visible:ring-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>
      )}
    </div>
  );
}
