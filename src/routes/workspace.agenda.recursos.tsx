import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { UserPlus, Settings2, Users, Trash2, Building2, Plus, ShieldCheck, Copy, Clock, AlertCircle, Link2, Check, Scale, Home } from "lucide-react";
import { CurrencyField } from "@/components/ui/currency-field";
import { HOME_SERVICE_WEEKDAYS, buildDefaultHomeServiceHours } from "@/components/workspace/home-service-policy-card";
import type { HomeServiceDistanceZone, HomeServiceWeeklyHour } from "@/lib/booking/home-service-rules";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { PartnerLawAgreementDialog } from "@/components/booking/partner-law-agreement-dialog";
import { listResources, listWorkspaceBookingServices, listWorkspaceTeamForBooking, saveResource, deleteResource } from "@/services/booking.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ImageUpload } from "@/components/ui/image-upload";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, ErrorState } from "@/components/state/states";
import { useNicheTranslation } from "@/hooks/use-niche-translation";
import { useWorkspaceStore } from "@/components/workspace/workspace-store-context";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/agenda/recursos")({
  head: () => ({ meta: [{ title: "Profissionais e Espaços | Workspace Waesy" }] }),
  component: () => (
    <NicheOperationalGuard
      requiredNiches={["services", "beauty_salon", "barbershop", "aesthetics_clinic", "healthcare", "dental", "psychology", "vet_petshop", "pet", "education", "law_firm", "legal", "accounting", "automotive", "real_estate", "rental", "events"]}
      toolTitle="Profissionais & Recursos"
      toolDescription="A gestão de profissionais, cadeiras e salas é exclusiva para operações com agendamento."
    >
      <AdminResourcesPage />
    </NicheOperationalGuard>
  ),
});

const DAYS = [
  { id: 1, label: "Segunda-feira", short: "Seg" },
  { id: 2, label: "Terça-feira", short: "Ter" },
  { id: 3, label: "Quarta-feira", short: "Qua" },
  { id: 4, label: "Quinta-feira", short: "Qui" },
  { id: 5, label: "Sexta-feira", short: "Sex" },
  { id: 6, label: "Sábado", short: "Sáb" },
  { id: 0, label: "Domingo", short: "Dom" },
];

const DEFAULT_WEEKDAYS: AvailabilitySlot[] = [
  { day_of_week: 1, start_time: "08:00", end_time: "18:00" },
  { day_of_week: 2, start_time: "08:00", end_time: "18:00" },
  { day_of_week: 3, start_time: "08:00", end_time: "18:00" },
  { day_of_week: 4, start_time: "08:00", end_time: "18:00" },
  { day_of_week: 5, start_time: "08:00", end_time: "18:00" },
];

function summarizeAvailability(rawAvail: any[]): string {
  if (!Array.isArray(rawAvail) || rawAvail.length === 0) return "Sem grade definida";
  const sorted = [...rawAvail].sort((a, b) => a.day_of_week - b.day_of_week);
  const firstStart = String(sorted[0].start_time || "").slice(0, 5);
  const firstEnd = String(sorted[0].end_time || "").slice(0, 5);
  const sameHours = sorted.every(
    (s) => String(s.start_time || "").slice(0, 5) === firstStart && String(s.end_time || "").slice(0, 5) === firstEnd,
  );
  const dayIds = sorted.map((s) => s.day_of_week).sort((a, b) => a - b).join(",");
  if (sameHours) {
    if (dayIds === "1,2,3,4,5") return `Seg–Sex · ${firstStart}–${firstEnd}`;
    if (dayIds === "1,2,3,4,5,6") return `Seg–Sáb · ${firstStart}–${firstEnd}`;
    if (dayIds === "0,1,2,3,4,5,6") return `Todos os dias · ${firstStart}–${firstEnd}`;
  }
  return `${sorted.length} dia(s) configurado(s)`;
}

interface AvailabilitySlot {
  day_of_week: number;
  start_time: string;
  end_time: string;
  break_start?: string | null;
  break_end?: string | null;
}

function AdminResourcesPage() {
  const queryClient = useQueryClient();
  const routeCtx = Route.useRouteContext() as any;
  const activeStore = useWorkspaceStore();
  const { nicheId } = useNicheTranslation(activeStore ?? routeCtx?.store ?? routeCtx?.activeStore);

  const nicheCopy = useMemo(() => {
    if (nicheId === "barbershop") {
      return {
        plural: "Barbeiros",
        singular: "Barbeiro",
        newLabel: "Novo Barbeiro",
        emptyTitle: "Nenhum Barbeiro Cadastrado",
        emptyAction: "Cadastrar Primeiro Barbeiro",
        placeholder: "Ex: João Silva, Lucas (Barbeiro Sênior)",
      };
    }
    if (["aesthetics_clinic", "healthcare", "dental", "psychology"].includes(nicheId)) {
      return {
        plural: "Especialistas",
        singular: "Especialista",
        newLabel: "Novo Especialista",
        emptyTitle: "Nenhum Especialista Cadastrado",
        emptyAction: "Cadastrar Primeiro Especialista",
        placeholder: "Ex: Dra. Camila, Dr. Roberto",
      };
    }
    if (nicheId === "beauty_salon") {
      return {
        plural: "Profissionais",
        singular: "Profissional",
        newLabel: "Novo Profissional",
        emptyTitle: "Nenhum Profissional Cadastrado",
        emptyAction: "Cadastrar Primeiro Profissional",
        placeholder: "Ex: Ana Paula (Colorista), Carla (Manicure)",
      };
    }
    return {
      plural: "Profissionais",
      singular: "Profissional",
      newLabel: "Novo Profissional",
      emptyTitle: "Nenhum Profissional Cadastrado",
      emptyAction: "Cadastrar Primeiro Profissional",
      placeholder: "Ex: Ana Paula, Carlos Eduardo",
    };
  }, [nicheId]);

  const { data: resourcesRes, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-booking-resources"],
    queryFn: () => listResources(),
  });

  const { data: servicesRes } = useQuery({
    queryKey: ["workspace-booking-services"],
    queryFn: () => listWorkspaceBookingServices(),
    staleTime: 60_000,
  });

  const { data: teamMembers = [] } = useQuery({
    queryKey: ["workspace-team-for-booking"],
    queryFn: () => listWorkspaceTeamForBooking().catch(() => []),
    staleTime: 60_000,
  });

  const resources = useMemo(
    () => (Array.isArray(resourcesRes?.data) ? resourcesRes.data : []),
    [resourcesRes?.data],
  );
  const services = useMemo(
    () => (Array.isArray((servicesRes as any)?.data) ? (servicesRes as any).data : Array.isArray(servicesRes) ? servicesRes : []),
    [servicesRes],
  );
  const professionals = useMemo(
    () => resources.filter((r: any) => !r.resource_type || r.resource_type === "person"),
    [resources],
  );
  const physicalSpaces = useMemo(
    () => resources.filter((r: any) => r.resource_type === "room" || r.resource_type === "equipment"),
    [resources],
  );

  const metrics = useMemo(() => {
    const activeProfessionals = professionals.filter((r: any) => r.status === "active").length;
    const withoutSchedule = resources.filter(
      (r: any) => !Array.isArray(r.booking_resource_availabilities) || r.booking_resource_availabilities.length === 0,
    ).length;
    const serviceLinks = resources.reduce(
      (sum: number, r: any) => sum + (Array.isArray(r.booking_service_resources) ? r.booking_service_resources.length : 0),
      0,
    );
    return {
      activeProfessionals,
      spacesCount: physicalSpaces.length,
      withoutSchedule,
      serviceLinks,
    };
  }, [professionals, physicalSpaces, resources]);

  const [activeTab, setActiveTab] = useState<"professionals" | "spaces">("professionals");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  const filteredProfessionals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return professionals.filter((r: any) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (q && !String(r.name || "").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [professionals, search, statusFilter]);

  const filteredSpaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    return physicalSpaces.filter((r: any) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (q && !String(r.name || "").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [physicalSpaces, search, statusFilter]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [partnerDialogTarget, setPartnerDialogTarget] = useState<{ employeeId: string; name: string } | null>(null);
  const [modalKind, setModalKind] = useState<"person" | "space">("person");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [resourceType, setResourceType] = useState<"person" | "room" | "equipment">("person");
  const [capacity, setCapacity] = useState(1);
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [employeeId, setEmployeeId] = useState<string>("none");
  const [avatarUrl, setAvatarUrl] = useState<string>("");
  const [specialty, setSpecialty] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [defaultCommissionRate, setDefaultCommissionRate] = useState<string>("");
  const [onlineBookingEnabled, setOnlineBookingEnabled] = useState<boolean>(true);
  const [offersHomeService, setOffersHomeService] = useState<boolean>(false);
  const [homeServiceUseStoreHours, setHomeServiceUseStoreHours] = useState<boolean>(true);
  const [homeServiceHours, setHomeServiceHours] = useState<HomeServiceWeeklyHour[]>(() =>
    buildDefaultHomeServiceHours(),
  );
  const [homeServiceBaseFeeCents, setHomeServiceBaseFeeCents] = useState<number>(0);
  const [homeServicePerKmCents, setHomeServicePerKmCents] = useState<number>(0);
  const [homeServiceOverrideFees, setHomeServiceOverrideFees] = useState<boolean>(false);
  const [homeServiceRadiusKm, setHomeServiceRadiusKm] = useState<string>("");
  const [homeServiceZones, setHomeServiceZones] = useState<HomeServiceDistanceZone[]>([]);
  const [newProfZoneLabel, setNewProfZoneLabel] = useState("");
  const [newProfZoneMaxKm, setNewProfZoneMaxKm] = useState("");
  const [newProfZoneFeeCents, setNewProfZoneFeeCents] = useState(0);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [availabilities, setAvailabilities] = useState<AvailabilitySlot[]>(DEFAULT_WEEKDAYS);

  const invalidDayIds = useMemo(
    () => availabilities.filter((a) => a.start_time.slice(0, 5) >= a.end_time.slice(0, 5)).map((a) => a.day_of_week),
    [availabilities],
  );

  const invalidateAllAgendaCaches = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-booking-resources"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-resources"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-appointments"] });
    void queryClient.invalidateQueries({ queryKey: ["workspace-booking-services"] });
  };

  const openNewProfessionalModal = () => {
    setSelectedId(null);
    setModalKind("person");
    setName("");
    setResourceType("person");
    setCapacity(1);
    setStatus("active");
    setEmployeeId("none");
    setAvatarUrl("");
    setSpecialty("");
    setPhone("");
    setEmail("");
    setDefaultCommissionRate("");
    setOnlineBookingEnabled(true);
    setOffersHomeService(false);
    setHomeServiceUseStoreHours(true);
    setHomeServiceHours(buildDefaultHomeServiceHours());
    setHomeServiceBaseFeeCents(0);
    setHomeServicePerKmCents(0);
    setHomeServiceOverrideFees(false);
    setHomeServiceRadiusKm("");
    setHomeServiceZones([]);
    setNewProfZoneLabel("");
    setNewProfZoneMaxKm("");
    setNewProfZoneFeeCents(0);
    setSelectedServiceIds([]);
    setAvailabilities(DEFAULT_WEEKDAYS);
    setIsModalOpen(true);
  };

  const openNewSpaceModal = () => {
    setSelectedId(null);
    setModalKind("space");
    setName("");
    setResourceType("room");
    setCapacity(1);
    setStatus("active");
    setEmployeeId("none");
    setAvatarUrl("");
    setSpecialty("");
    setPhone("");
    setEmail("");
    setDefaultCommissionRate("");
    setOnlineBookingEnabled(true);
    setOffersHomeService(false);
    setHomeServiceUseStoreHours(true);
    setHomeServiceHours(buildDefaultHomeServiceHours());
    setHomeServiceBaseFeeCents(0);
    setHomeServicePerKmCents(0);
    setHomeServiceOverrideFees(false);
    setHomeServiceRadiusKm("");
    setHomeServiceZones([]);
    setNewProfZoneLabel("");
    setNewProfZoneMaxKm("");
    setNewProfZoneFeeCents(0);
    setSelectedServiceIds([]);
    setAvailabilities(DEFAULT_WEEKDAYS);
    setIsModalOpen(true);
  };

  const openEditResourceModal = (res: any) => {
    const isPerson = !res.resource_type || res.resource_type === "person";
    setSelectedId(res.id);
    setModalKind(isPerson ? "person" : "space");
    setName(res.name || "");
    setResourceType(isPerson ? "person" : res.resource_type === "equipment" ? "equipment" : "room");
    setCapacity(res.capacity || 1);
    setStatus(res.status || "active");
    setEmployeeId(res.employee_id || "none");
    setAvatarUrl(res.avatar_url || "");
    setSpecialty(res.specialty || "");
    setPhone(res.phone || "");
    setEmail(res.email || "");
    setDefaultCommissionRate(
      res.default_commission_rate != null ? String(res.default_commission_rate) : "",
    );
    setOnlineBookingEnabled(res.online_booking_enabled !== false);
    setOffersHomeService(Boolean(res.offers_home_service));
    setHomeServiceUseStoreHours(res.home_service_use_store_hours !== false);
    setHomeServiceHours(
      Array.isArray(res.home_service_hours) && res.home_service_hours.length > 0
        ? res.home_service_hours
        : buildDefaultHomeServiceHours(),
    );
    const hasExplicitFeeOverride =
      res.home_service_base_fee_cents != null || res.home_service_per_km_cents != null;
    setHomeServiceOverrideFees(hasExplicitFeeOverride);
    setHomeServiceBaseFeeCents(Number(res.home_service_base_fee_cents || 0));
    setHomeServicePerKmCents(Number(res.home_service_per_km_cents || 0));
    setHomeServiceRadiusKm(
      res.home_service_radius_km != null ? String(res.home_service_radius_km) : "",
    );
    setHomeServiceZones(Array.isArray(res.home_service_zones) ? res.home_service_zones : []);
    const linkedIds = Array.isArray(res.booking_service_resources)
      ? res.booking_service_resources.map((l: any) => l.service_id).filter(Boolean)
      : [];
    setSelectedServiceIds(linkedIds);
    const rawAvail = res.booking_resource_availabilities || [];
    if (rawAvail.length > 0) {
      setAvailabilities(
        rawAvail.map((a: any) => ({
          day_of_week: a.day_of_week,
          start_time: String(a.start_time || "08:00").slice(0, 5),
          end_time: String(a.end_time || "18:00").slice(0, 5),
          break_start: a.break_start ? String(a.break_start).slice(0, 5) : null,
          break_end: a.break_end ? String(a.break_end).slice(0, 5) : null,
        })),
      );
    } else {
      setAvailabilities([]);
    }
    setIsModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) {
        throw new Error(
          modalKind === "person"
            ? `O nome do ${nicheCopy.singular.toLowerCase()} é obrigatório.`
            : "O nome da sala ou equipamento é obrigatório.",
        );
      }
      if (invalidDayIds.length > 0) {
        throw new Error("Corrija os horários inválidos: o início deve ser anterior ao término.");
      }
      if (
        modalKind === "person" &&
        offersHomeService &&
        !homeServiceUseStoreHours &&
        homeServiceHours.some((h) => h.enabled && String(h.startTime).slice(0, 5) >= String(h.endTime).slice(0, 5))
      ) {
        throw new Error("Corrija os horários de domicílio: o início deve ser anterior ao término.");
      }
      const parsedComm = defaultCommissionRate.trim()
        ? Number(defaultCommissionRate.replace(",", "."))
        : null;
      return saveResource({
        data: {
          id: selectedId || undefined,
          name: name.trim(),
          resource_type: modalKind === "person" ? "person" : resourceType === "equipment" ? "equipment" : "room",
          capacity: Number(capacity) || 1,
          status,
          employee_id: modalKind === "person" && employeeId !== "none" ? employeeId : null,
          avatar_url: modalKind === "person" && avatarUrl.trim() ? avatarUrl.trim() : null,
          specialty: modalKind === "person" && specialty.trim() ? specialty.trim() : null,
          phone: modalKind === "person" && phone.trim() ? phone.trim() : null,
          email: modalKind === "person" && email.trim() ? email.trim() : null,
          default_commission_rate:
            modalKind === "person" && parsedComm !== null && Number.isFinite(parsedComm)
              ? Math.max(0, Math.min(100, parsedComm))
              : null,
          online_booking_enabled: onlineBookingEnabled,
          offers_home_service: modalKind === "person" ? offersHomeService : false,
          home_service_use_store_hours: homeServiceUseStoreHours,
          home_service_hours: homeServiceHours,
          home_service_base_fee_cents:
            modalKind === "person" && offersHomeService && homeServiceOverrideFees
              ? Math.max(0, homeServiceBaseFeeCents)
              : null,
          home_service_per_km_cents:
            modalKind === "person" && offersHomeService && homeServiceOverrideFees
              ? Math.max(0, homeServicePerKmCents)
              : null,
          home_service_radius_km:
            modalKind === "person" && offersHomeService && homeServiceRadiusKm.trim() !== ""
              ? Math.max(0, Number(homeServiceRadiusKm.replace(",", ".")))
              : null,
          home_service_zones:
            modalKind === "person" && offersHomeService ? homeServiceZones : [],
          availabilities,
          service_ids: services.length > 0 ? selectedServiceIds : undefined,
        },
      });
    },
    onSuccess: () => {
      const entityLabel = modalKind === "person" ? nicheCopy.singular : "Espaço / Equipamento";
      toast.success(selectedId ? `${entityLabel} atualizado com sucesso!` : `${entityLabel} cadastrado com sucesso!`);
      invalidateAllAgendaCaches();
      setIsModalOpen(false);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar cadastro.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return deleteResource({ data: { id } });
    },
    onSuccess: () => {
      toast.success("Cadastro excluído com sucesso!");
      invalidateAllAgendaCaches();
      setIsModalOpen(false);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao excluir cadastro.");
    },
  });

  const toggleDayAvailability = (day: number) => {
    const exists = availabilities.find((a) => a.day_of_week === day);
    if (exists) {
      setAvailabilities(availabilities.filter((a) => a.day_of_week !== day));
    } else {
      const template = availabilities[0];
      setAvailabilities(
        [
          ...availabilities,
          {
            day_of_week: day,
            start_time: template?.start_time || "08:00",
            end_time: template?.end_time || "18:00",
          },
        ].sort((a, b) => a.day_of_week - b.day_of_week),
      );
    }
  };

  const updateDayTimes = (
    day: number,
    field: "start_time" | "end_time" | "break_start" | "break_end",
    value: string,
  ) => {
    setAvailabilities(
      availabilities.map((a) =>
        a.day_of_week === day ? { ...a, [field]: value || null } : a,
      ),
    );
  };

  const replicateFirstDayHours = () => {
    const ordered = DAYS.map((d) => availabilities.find((a) => a.day_of_week === d.id)).filter(Boolean) as AvailabilitySlot[];
    if (ordered.length < 2) {
      toast.info("Ative ao menos 2 dias para replicar o horário.");
      return;
    }
    const { start_time, end_time, break_start, break_end } = ordered[0];
    setAvailabilities(
      availabilities.map((a) => ({
        ...a,
        start_time,
        end_time,
        break_start: break_start || null,
        break_end: break_end || null,
      })),
    );
    toast.success(`Horário ${start_time}–${end_time} replicado para ${availabilities.length} dias.`);
  };

  const applyPreset = (preset: "weekdays" | "mon_sat" | "allweek" | "clear") => {
    if (preset === "clear") {
      setAvailabilities([]);
      return;
    }
    if (preset === "weekdays") {
      setAvailabilities(DEFAULT_WEEKDAYS);
      return;
    }
    if (preset === "mon_sat") {
      setAvailabilities(
        [1, 2, 3, 4, 5, 6].map((day_of_week) => ({
          day_of_week,
          start_time: "08:00",
          end_time: day_of_week === 6 ? "14:00" : "18:00",
        })),
      );
      return;
    }
    setAvailabilities(
      DAYS.map((d) => ({ day_of_week: d.id, start_time: "08:00", end_time: "18:00" })),
    );
  };

  const toggleServiceLink = (serviceId: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId],
    );
  };

  const renderResourceGrid = (items: any[], kind: "person" | "space") => (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {items.map((res: any) => {
        const availList = Array.isArray(res.booking_resource_availabilities) ? res.booking_resource_availabilities : [];
        const linkedCount = Array.isArray(res.booking_service_resources) ? res.booking_service_resources.length : 0;
        const summary = summarizeAvailability(availList);
        return (
          <div
            key={res.id}
            className="flex flex-col gap-4 p-5 bg-card rounded-lg border border-border transition-colors hover:border-primary/40"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {res.avatar_url ? (
                  <img
                    src={res.avatar_url}
                    alt={res.name}
                    className="size-11 rounded-lg object-cover shrink-0 bg-muted"
                  />
                ) : (
                  <div className="size-11 rounded-lg bg-primary/10 text-primary flex items-center justify-center text-sm font-bold shrink-0">
                    {String(res.name || "?").charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="font-bold text-base leading-tight text-foreground truncate">{res.name}</h3>
                  <p className="text-xs text-muted-foreground font-medium mt-1 truncate">
                    {kind === "person"
                      ? res.specialty || nicheCopy.singular
                      : res.resource_type === "room"
                        ? "Sala / Cabine"
                        : "Equipamento / Aparelho"}
                    {kind === "person" && res.default_commission_rate != null
                      ? ` · ${res.default_commission_rate}% comissão`
                      : ""}
                  </p>
                </div>
              </div>
              <Badge variant={res.status === "active" ? "default" : "secondary"} className="text-xs shrink-0">
                {res.status === "active" ? "Ativo" : "Inativo"}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                {kind === "person" ? (
                  <Users className="size-3.5 text-primary" aria-hidden="true" />
                ) : (
                  <Building2 className="size-3.5 text-primary" aria-hidden="true" />
                )}
                {res.capacity <= 1 ? "1 por horário" : `Até ${res.capacity} simultâneos`}
              </span>
              <span className="inline-flex items-center gap-2">
                <Clock className="size-3.5 text-primary" aria-hidden="true" />
                {summary}
              </span>
              <span className="inline-flex items-center gap-2">
                <Link2 className="size-3.5 text-primary" aria-hidden="true" />
                {linkedCount > 0 ? `${linkedCount} serviço(s)` : "Sem serviço vinculado"}
              </span>
            </div>

            {availList.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-border/60">
                {DAYS.filter((d) => availList.some((a: any) => a.day_of_week === d.id)).map((d) => {
                  const slot = availList.find((a: any) => a.day_of_week === d.id);
                  return (
                    <span
                      key={d.id}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-muted text-xs font-mono text-foreground"
                    >
                      <span className="font-sans font-semibold">{d.short}</span>
                      <span className="text-muted-foreground">
                        {String(slot.start_time || "").slice(0, 5)}–{String(slot.end_time || "").slice(0, 5)}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/60 mt-auto">
              {kind === "person" && res.employee_id && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setPartnerDialogTarget({ employeeId: res.employee_id, name: res.name })}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 text-primary hover:bg-primary/10 focus-visible:ring-2"
                >
                  <Scale className="size-3.5" aria-hidden="true" />
                  <span>Salão Parceiro</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openEditResourceModal(res)}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Settings2 className="size-3.5" aria-hidden="true" />
                Editar
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6 w-full px-0 sm:px-4">
      <WorkspaceCanonicalToolbar
        title={activeTab === "professionals" ? nicheCopy.plural : "Salas & Equipamentos"}
        tabs={[
          {
            id: "professionals",
            label: nicheCopy.plural,
            icon: Users,
            count: professionals.length,
          },
          {
            id: "spaces",
            label: "Salas & Equipamentos",
            icon: Building2,
            count: physicalSpaces.length,
          },
        ]}
        activeTab={activeTab}
        onTabChange={(tabId) => setActiveTab(tabId as "professionals" | "spaces")}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={
          activeTab === "professionals"
            ? `Buscar ${nicheCopy.plural.toLowerCase()}...`
            : "Buscar salas ou equipamentos..."
        }
        filterSlot={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
              <SelectTrigger className="h-11 min-h-11 w-36 rounded-lg text-xs font-semibold focus-visible:ring-2" aria-label="Filtrar por status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="active">Ativos</SelectItem>
                <SelectItem value="inactive">Inativos</SelectItem>
              </SelectContent>
            </Select>
            <Button
              asChild
              variant="outline"
              className="rounded-lg font-semibold text-xs gap-2 h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Link to="/workspace/configuracoes/equipe">
                <ShieldCheck className="size-4" />
                <span>Equipe & Permissões</span>
              </Link>
            </Button>
          </div>
        }
        primaryAction={{
          label: activeTab === "professionals" ? nicheCopy.newLabel : "Nova Sala / Equipamento",
          icon: activeTab === "professionals" ? UserPlus : Plus,
          onClick: activeTab === "professionals" ? openNewProfessionalModal : openNewSpaceModal,
        }}
      />

      {!isLoading && !isError && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-4 rounded-lg bg-card border border-border">
            <p className="text-xs font-medium text-muted-foreground">{nicheCopy.plural} Ativos</p>
            <p className="text-lg font-black text-foreground font-mono tabular-nums mt-1">{metrics.activeProfessionals}</p>
          </div>
          <div className="p-4 rounded-lg bg-card border border-border">
            <p className="text-xs font-medium text-muted-foreground">Salas / Equipamentos</p>
            <p className="text-lg font-black text-foreground font-mono tabular-nums mt-1">{metrics.spacesCount}</p>
          </div>
          <div className="p-4 rounded-lg bg-card border border-border">
            <p className="text-xs font-medium text-muted-foreground">Sem Grade Definida</p>
            <p className="text-lg font-black text-foreground font-mono tabular-nums mt-1">{metrics.withoutSchedule}</p>
          </div>
          <div className="p-4 rounded-lg bg-card border border-border">
            <p className="text-xs font-medium text-muted-foreground">Serviços Vinculados</p>
            <p className="text-lg font-black text-foreground font-mono tabular-nums mt-1">{metrics.serviceLinks}</p>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="h-40 flex items-center justify-center text-muted-foreground text-sm">
          Carregando escalas...
        </div>
      ) : isError ? (
        <ErrorState
          title="Erro ao carregar agenda"
          description="Não foi possível carregar os profissionais e espaços cadastrados."
          onRetry={() => refetch()}
        />
      ) : activeTab === "professionals" ? (
        filteredProfessionals.length === 0 ? (
          <EmptyState /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
            title={search.trim() ? "Nenhum resultado encontrado" : nicheCopy.emptyTitle}
            action={
              !search.trim() ? (
                <Button onClick={openNewProfessionalModal} className="rounded-lg font-bold text-xs h-11 min-h-11">
                  {nicheCopy.emptyAction}
                </Button>
              ) : undefined
            }
          />
        ) : (
          renderResourceGrid(filteredProfessionals, "person")
        )
      ) : filteredSpaces.length === 0 ? (
        <EmptyState /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
          title={search.trim() ? "Nenhum resultado encontrado" : "Nenhuma Sala ou Equipamento Cadastrado"}
          action={
            !search.trim() ? (
              <Button onClick={openNewSpaceModal} className="rounded-lg font-bold text-xs h-11 min-h-11">
                Cadastrar Sala ou Equipamento
              </Button>
            ) : undefined
          }
        />
      ) : (
        renderResourceGrid(filteredSpaces, "space")
      )}

      {/* ── Dialog de Criação / Edição (Sticky Header + Scroll Body + Sticky Footer) ── */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-overlay-max flex flex-col p-0 gap-0 rounded-2xl border border-border bg-card overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b border-border shrink-0 text-left">
            <DialogTitle className="text-lg font-bold text-foreground">
              {modalKind === "person"
                ? selectedId
                  ? `Editar ${nicheCopy.singular}`
                  : nicheCopy.newLabel
                : selectedId
                  ? "Editar Sala ou Equipamento"
                  : "Nova Sala ou Equipamento"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {modalKind === "person"
                ? "Configure dados, serviços vinculados e grade semanal para a agenda online."
                : "Cadastre cabines, cadeiras, salas ou aparelhos com disponibilidade própria."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5 overscroll-contain">
            <div className="space-y-2">
              <Label htmlFor="resource-name" className="text-xs font-semibold">
                {modalKind === "person"
                  ? `Nome do ${nicheCopy.singular} *`
                  : "Nome da Sala ou Equipamento *"}
              </Label>
              <Input
                id="resource-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  modalKind === "person"
                    ? nicheCopy.placeholder
                    : "Ex: Cabine 01, Sala de Estética, Lavatório 02..."
                }
                className="rounded-lg text-base sm:text-sm h-11 min-h-11 focus-visible:ring-2"
                autoFocus
              />
            </div>

            <div className={modalKind === "space" ? "grid grid-cols-1 sm:grid-cols-3 gap-3" : "grid grid-cols-1 sm:grid-cols-2 gap-3"}>
              {modalKind === "space" && (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Tipo de Espaço</Label>
                  <Select
                    value={resourceType === "equipment" ? "equipment" : "room"}
                    onValueChange={(val: any) => setResourceType(val)}
                  >
                    <SelectTrigger className="rounded-lg text-xs h-11 min-h-11 focus-visible:ring-2">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-lg">
                      <SelectItem value="room">Sala / Cabine</SelectItem>
                      <SelectItem value="equipment">Equipamento / Aparelho</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="resource-capacity" className="text-xs font-semibold">Atendimentos Simultâneos</Label>
                <Input
                  id="resource-capacity"
                  type="number"
                  min={1}
                  max={99}
                  value={capacity}
                  onChange={(e) => setCapacity(Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1)))}
                  className="rounded-lg text-base sm:text-sm font-mono tabular-nums h-11 min-h-11 focus-visible:ring-2"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Status</Label>
                <Select value={status} onValueChange={(val: any) => setStatus(val)}>
                  <SelectTrigger className="rounded-lg text-xs h-11 min-h-11 focus-visible:ring-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-lg">
                    <SelectItem value="active">Ativo na Agenda</SelectItem>
                    <SelectItem value="inactive">Inativo / Oculto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {modalKind === "person" && (
              <div className="space-y-4 border-t border-border pt-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="resource-specialty" className="text-xs font-semibold">
                      Especialidade / Cargo
                    </Label>
                    <Input
                      id="resource-specialty"
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      placeholder="Ex: Colorista, Manicure, Barbeiro Sênior"
                      className="rounded-lg text-sm h-11 min-h-11 focus-visible:ring-2"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="resource-commission" className="text-xs font-semibold">
                      Comissão Padrão (%)
                    </Label>
                    <Input
                      id="resource-commission"
                      type="text"
                      inputMode="decimal"
                      value={defaultCommissionRate}
                      onChange={(e) => setDefaultCommissionRate(e.target.value)}
                      placeholder="Ex: 50 (vazio usa regra do serviço)"
                      className="rounded-lg text-sm font-mono h-11 min-h-11 focus-visible:ring-2"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="resource-phone" className="text-xs font-semibold">
                      WhatsApp / Telefone
                    </Label>
                    <Input
                      id="resource-phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(49) 99999-9999"
                      className="rounded-lg text-sm font-mono h-11 min-h-11 focus-visible:ring-2"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">
                      Colaborador Vinculado (Comissões & Login)
                    </Label>
                    <Select value={employeeId} onValueChange={setEmployeeId}>
                      <SelectTrigger className="rounded-lg text-xs h-11 min-h-11 focus-visible:ring-2" aria-label="Colaborador vinculado">
                        <SelectValue placeholder="Sem vínculo de usuário" />
                      </SelectTrigger>
                      <SelectContent className="rounded-lg">
                        <SelectItem value="none">Sem vínculo de usuário</SelectItem>
                        {(teamMembers as any[]).map((m) => (
                          <SelectItem key={m.profile_id} value={m.profile_id}>
                            {m.full_name} ({m.role})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">Exibir no Agendamento Online</p>
                    <p className="text-xs text-muted-foreground">
                      Permite que clientes escolham este profissional na vitrine pública.
                    </p>
                  </div>
                  <Switch
                    checked={onlineBookingEnabled}
                    onCheckedChange={setOnlineBookingEnabled}
                    aria-label="Exibir no agendamento online"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Foto de Perfil (opcional)</Label>
                  <ImageUpload
                    value={avatarUrl}
                    onChange={(url) => setAvatarUrl(url || "")}
                    bucket="avatars"
                  />
                </div>

                {/* Atendimento a Domicílio / In-Loco por Profissional */}
                <div className="space-y-3 border-t border-border pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-foreground flex items-center gap-2">
                        <Home className="size-4 text-primary" aria-hidden="true" />
                        <span>Atendimento a Domicílio / In-Loco</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Ativa deslocamento individual, taxa opcional e horários próprios.
                      </p>
                    </div>
                    <Switch
                      checked={offersHomeService}
                      onCheckedChange={setOffersHomeService}
                      aria-label="Atende a domicílio"
                    />
                  </div>

                  {offersHomeService && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground">
                            Usar taxa personalizada (override)
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Permite definir valor próprio, inclusive isenção R$ 0,00.
                          </p>
                        </div>
                        <Switch
                          checked={homeServiceOverrideFees}
                          onCheckedChange={setHomeServiceOverrideFees}
                          aria-label="Usar taxa personalizada de domicílio"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {homeServiceOverrideFees && (
                          <>
                            <div className="space-y-1">
                              <Label className="text-xs font-medium">Taxa base</Label>
                              <CurrencyField
                                value={homeServiceBaseFeeCents}
                                onChange={setHomeServiceBaseFeeCents}
                                className="h-11 min-h-11 text-xs font-mono"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs font-medium">Por km</Label>
                              <CurrencyField
                                value={homeServicePerKmCents}
                                onChange={setHomeServicePerKmCents}
                                className="h-11 min-h-11 text-xs font-mono"
                              />
                            </div>
                          </>
                        )}
                        <div className="space-y-1">
                          <Label htmlFor="prof-hs-radius" className="text-xs font-medium">
                            Raio máx. (km)
                          </Label>
                          <Input
                            id="prof-hs-radius"
                            type="number"
                            min={0}
                            step="0.5"
                            value={homeServiceRadiusKm}
                            onChange={(e) => setHomeServiceRadiusKm(e.target.value)}
                            placeholder="Padrão da loja"
                            className="h-11 min-h-11 text-xs font-mono focus-visible:ring-2"
                          />
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-border/60">
                        <p className="text-xs font-semibold text-foreground">
                          Faixas de distância próprias (opcional)
                        </p>
                        {homeServiceZones.length > 0 && (
                          <div className="divide-y divide-border rounded-lg border border-border">
                            {homeServiceZones.map((zone) => (
                              <div
                                key={zone.id}
                                className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                              >
                                <span className="truncate font-medium text-foreground">
                                  {zone.label} · até {zone.maxKm} km
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono text-foreground">
                                    R$ {(zone.feeCents / 100).toFixed(2).replace(".", ",")}
                                  </span>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Remover faixa ${zone.label}`}
                                    onClick={() =>
                                      setHomeServiceZones((prev) => prev.filter((z) => z.id !== zone.id))
                                    }
                                    className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 text-muted-foreground hover:text-destructive"
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                          <div className="sm:col-span-2">
                            <Input
                              value={newProfZoneLabel}
                              onChange={(e) => setNewProfZoneLabel(e.target.value)}
                              placeholder="Nome da faixa (ex: Centro)"
                              className="h-11 min-h-11 text-xs"
                            />
                          </div>
                          <div>
                            <Input
                              type="number"
                              min={0.5}
                              step="0.5"
                              value={newProfZoneMaxKm}
                              onChange={(e) => setNewProfZoneMaxKm(e.target.value)}
                              placeholder="Até km"
                              className="h-11 min-h-11 text-xs font-mono"
                            />
                          </div>
                          <div className="flex gap-2 items-center">
                            <CurrencyField
                              value={newProfZoneFeeCents}
                              onChange={setNewProfZoneFeeCents}
                              className="h-11 min-h-11 text-xs font-mono flex-1 min-w-0"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              aria-label="Adicionar faixa do profissional"
                              onClick={() => {
                                const label = newProfZoneLabel.trim();
                                const maxKm = Number(newProfZoneMaxKm);
                                if (!label || !Number.isFinite(maxKm) || maxKm <= 0) return;
                                if (homeServiceZones.some((z) => Number(z.maxKm) === maxKm)) return;
                                setHomeServiceZones((prev) =>
                                  [
                                    ...prev,
                                    {
                                      id: `pzone-${Date.now()}`,
                                      label,
                                      maxKm,
                                      feeCents: Math.max(0, Math.round(newProfZoneFeeCents)),
                                    },
                                  ].sort((a, b) => a.maxKm - b.maxKm),
                                );
                                setNewProfZoneLabel("");
                                setNewProfZoneMaxKm("");
                                setNewProfZoneFeeCents(0);
                              }}
                              className="h-11 min-h-11 px-3 shrink-0"
                            >
                              <Plus className="size-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground">
                            Seguir horário padrão da loja
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Desative para definir dias e horários exclusivos deste profissional.
                          </p>
                        </div>
                        <Switch
                          checked={homeServiceUseStoreHours}
                          onCheckedChange={setHomeServiceUseStoreHours}
                          aria-label="Seguir horário de domicílio padrão da loja"
                        />
                      </div>

                      {!homeServiceUseStoreHours && (
                        <div className="divide-y divide-border rounded-lg border border-border">
                          {HOME_SERVICE_WEEKDAYS.map((day) => {
                            const slot = homeServiceHours.find((h) => h.dayOfWeek === day.dayOfWeek) ?? {
                              dayOfWeek: day.dayOfWeek,
                              enabled: false,
                              startTime: "08:00",
                              endTime: "18:00",
                            };
                            return (
                              <div
                                key={day.dayOfWeek}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <Switch
                                    checked={slot.enabled}
                                    onCheckedChange={(enabled) =>
                                      setHomeServiceHours((prev) =>
                                        prev.map((h) =>
                                          h.dayOfWeek === day.dayOfWeek ? { ...h, enabled } : h,
                                        ),
                                      )
                                    }
                                    aria-label={`Domicílio ${day.label}`}
                                  />
                                  <span className="text-xs font-semibold text-foreground w-20">
                                    {day.label}
                                  </span>
                                </div>
                                {slot.enabled ? (
                                  <div className="flex items-center gap-2">
                                    <Input
                                      type="time"
                                      value={slot.startTime}
                                      onChange={(e) =>
                                        setHomeServiceHours((prev) =>
                                          prev.map((h) =>
                                            h.dayOfWeek === day.dayOfWeek
                                              ? { ...h, startTime: e.target.value }
                                              : h,
                                          ),
                                        )
                                      }
                                      aria-label={`Início domicílio ${day.label}`}
                                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 w-28 text-xs font-mono"
                                    />
                                    <span className="text-xs text-muted-foreground">até</span>
                                    <Input
                                      type="time"
                                      value={slot.endTime}
                                      onChange={(e) =>
                                        setHomeServiceHours((prev) =>
                                          prev.map((h) =>
                                            h.dayOfWeek === day.dayOfWeek
                                              ? { ...h, endTime: e.target.value }
                                              : h,
                                          ),
                                        )
                                      }
                                      aria-label={`Término domicílio ${day.label}`}
                                      className="h-11 min-h-11 sm:h-9 sm:min-h-0 w-28 text-xs font-mono"
                                    />
                                  </div>
                                ) : (
                                  <span className="text-xs text-muted-foreground">Indisponível</span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Grade Semanal Compacta (sem Containeritis, todos os 7 dias visíveis) */}
            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-foreground">
                    {modalKind === "person" ? "Grade Semanal de Atendimento" : "Grade Semanal de Disponibilidade"}
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    {availabilities.length === 0
                      ? "Nenhum dia marcado (agenda sem restrição de grade)."
                      : `${availabilities.length} dia(s) ativo(s).`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => applyPreset("weekdays")} className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg px-3 focus-visible:ring-2">
                    Seg–Sex
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => applyPreset("mon_sat")} className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg px-3 focus-visible:ring-2">
                    Seg–Sáb
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => applyPreset("allweek")} className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg px-3 focus-visible:ring-2">
                    Todos
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => applyPreset("clear")} className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg px-3 focus-visible:ring-2">
                    Limpar
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={replicateFirstDayHours} className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg px-3 gap-1 focus-visible:ring-2">
                    <Copy className="size-3" aria-hidden="true" />
                    Replicar
                  </Button>
                </div>
              </div>

              {invalidDayIds.length > 0 && (
                <div role="alert" className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span>Há dia(s) com horário de início igual ou posterior ao término.</span>
                </div>
              )}

              <div className="rounded-lg border border-border divide-y divide-border overflow-hidden">
                {DAYS.map((d) => {
                  const slot = availabilities.find((a) => a.day_of_week === d.id);
                  const isChecked = Boolean(slot);
                  const isInvalid = invalidDayIds.includes(d.id);

                  return (
                    <div
                      key={d.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs transition-colors",
                        isInvalid ? "bg-destructive/5" : isChecked ? "bg-card" : "bg-muted/30",
                      )}
                    >
                      <label className="flex items-center gap-2 font-medium cursor-pointer select-none min-h-9 min-w-36">
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => toggleDayAvailability(d.id)}
                          aria-label={d.label}
                        />
                        <span className={isChecked ? "text-foreground font-semibold" : "text-muted-foreground"}>
                          {d.label}
                        </span>
                      </label>

                      {isChecked && slot ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-2">
                            <Input
                              type="time"
                              value={slot.start_time}
                              onChange={(e) => updateDayTimes(d.id, "start_time", e.target.value)}
                              aria-label={`Início ${d.label}`}
                              className="h-11 sm:h-9 w-24 text-xs font-mono rounded-lg focus-visible:ring-2"
                            />
                            <span className="text-muted-foreground text-xs">até</span>
                            <Input
                              type="time"
                              value={slot.end_time}
                              onChange={(e) => updateDayTimes(d.id, "end_time", e.target.value)}
                              aria-label={`Término ${d.label}`}
                              className="h-11 sm:h-9 w-24 text-xs font-mono rounded-lg focus-visible:ring-2"
                            />
                          </div>
                          <div className="flex items-center gap-2 pl-1 border-l border-border/50">
                            <span className="text-xs text-muted-foreground">Pausa:</span>
                            <Input
                              type="time"
                              value={slot.break_start || ""}
                              onChange={(e) => updateDayTimes(d.id, "break_start", e.target.value)}
                              aria-label={`Início pausa ${d.label}`}
                              className="h-11 sm:h-9 w-24 text-xs font-mono rounded-lg focus-visible:ring-2"
                            />
                            <span className="text-muted-foreground text-xs">–</span>
                            <Input
                              type="time"
                              value={slot.break_end || ""}
                              onChange={(e) => updateDayTimes(d.id, "break_end", e.target.value)}
                              aria-label={`Término pausa ${d.label}`}
                              className="h-11 sm:h-9 w-24 text-xs font-mono rounded-lg focus-visible:ring-2"
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground pr-2">Indisponível</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Vínculo Real de Serviços (booking_service_resources) */}
            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-foreground">Serviços Vinculados</h4>
                  <p className="text-xs text-muted-foreground">
                    {services.length === 0
                      ? "Cadastre serviços em Agenda → Serviços para vinculá-los aqui."
                      : `${selectedServiceIds.length} de ${services.length} serviço(s) selecionado(s).`}
                  </p>
                </div>
                {services.length > 0 && (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedServiceIds(services.map((s: any) => s.id))}
                      className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 focus-visible:ring-2"
                    >
                      Marcar todos
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedServiceIds([])}
                      className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 px-2 focus-visible:ring-2"
                    >
                      Limpar
                    </Button>
                  </div>
                )}
              </div>

              {services.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {services.map((svc: any) => {
                    const active = selectedServiceIds.includes(svc.id);
                    return (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => toggleServiceLink(svc.id)}
                        className={cn(
                          "inline-flex items-center gap-2 min-h-11 sm:min-h-9 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-card text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {active && <Check className="size-3.5" aria-hidden="true" />}
                        <span>{svc.title}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 sm:justify-between border-t border-border px-6 py-4 shrink-0 bg-card">
            {selectedId ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => deleteMutation.mutate(selectedId)}
                disabled={deleteMutation.isPending}
                className="rounded-lg text-xs gap-2 h-11 min-h-11 sm:h-9 focus-visible:ring-2"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                {modalKind === "person" ? `Excluir ${nicheCopy.singular}` : "Excluir"}
              </Button>
            ) : <div />}

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg text-xs h-11 min-h-11 sm:h-9 focus-visible:ring-2"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || invalidDayIds.length > 0}
                className="rounded-lg text-xs font-bold px-5 h-11 min-h-11 sm:h-9 focus-visible:ring-2"
              >
                {saveMutation.isPending
                  ? "Salvando..."
                  : selectedId
                    ? "Salvar Alterações"
                    : modalKind === "person"
                      ? `Cadastrar ${nicheCopy.singular}`
                      : "Cadastrar Espaço"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PartnerLawAgreementDialog
        isOpen={Boolean(partnerDialogTarget)}
        onClose={() => setPartnerDialogTarget(null)}
        employeeId={partnerDialogTarget?.employeeId || null}
        professionalName={partnerDialogTarget?.name || ""}
      />
    </div>
  );
}

