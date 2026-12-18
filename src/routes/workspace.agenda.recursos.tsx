import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { UserPlus, Settings2, Users, Trash2, Building2, Plus, ShieldCheck } from "lucide-react";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { listResources, saveResource, deleteResource } from "@/services/booking.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, ErrorState } from "@/components/state/states";
import { useNicheTranslation } from "@/hooks/use-niche-translation";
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
  { id: 0, label: "Domingo" },
  { id: 1, label: "Segunda-feira" },
  { id: 2, label: "Terça-feira" },
  { id: 3, label: "Quarta-feira" },
  { id: 4, label: "Quinta-feira" },
  { id: 5, label: "Sexta-feira" },
  { id: 6, label: "Sábado" },
];

interface AvailabilitySlot {
  day_of_week: number;
  start_time: string;
  end_time: string;
}

function AdminResourcesPage() {
  const queryClient = useQueryClient();
  const routeCtx = Route.useRouteContext() as any;
  const { nicheId } = useNicheTranslation(routeCtx?.store ?? routeCtx?.activeStore);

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

  const resources = resourcesRes?.data || [];
  const professionals = useMemo(
    () => resources.filter((r: any) => !r.resource_type || r.resource_type === "person"),
    [resources],
  );
  const physicalSpaces = useMemo(
    () => resources.filter((r: any) => r.resource_type === "room" || r.resource_type === "equipment"),
    [resources],
  );

  const [activeTab, setActiveTab] = useState<"professionals" | "spaces">("professionals");
  const [search, setSearch] = useState("");

  const filteredProfessionals = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return professionals;
    return professionals.filter((r: any) => String(r.name || "").toLowerCase().includes(q));
  }, [professionals, search]);

  const filteredSpaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return physicalSpaces;
    return physicalSpaces.filter((r: any) => String(r.name || "").toLowerCase().includes(q));
  }, [physicalSpaces, search]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalKind, setModalKind] = useState<"person" | "space">("person");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [resourceType, setResourceType] = useState<"person" | "room" | "equipment">("person");
  const [capacity, setCapacity] = useState(1);
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [availabilities, setAvailabilities] = useState<AvailabilitySlot[]>([
    { day_of_week: 1, start_time: "08:00", end_time: "18:00" },
    { day_of_week: 2, start_time: "08:00", end_time: "18:00" },
    { day_of_week: 3, start_time: "08:00", end_time: "18:00" },
    { day_of_week: 4, start_time: "08:00", end_time: "18:00" },
    { day_of_week: 5, start_time: "08:00", end_time: "18:00" },
  ]);

  const defaultWeekdays: AvailabilitySlot[] = [
    { day_of_week: 1, start_time: "08:00", end_time: "18:00" },
    { day_of_week: 2, start_time: "08:00", end_time: "18:00" },
    { day_of_week: 3, start_time: "08:00", end_time: "18:00" },
    { day_of_week: 4, start_time: "08:00", end_time: "18:00" },
    { day_of_week: 5, start_time: "08:00", end_time: "18:00" },
  ];

  const openNewProfessionalModal = () => {
    setSelectedId(null);
    setModalKind("person");
    setName("");
    setResourceType("person");
    setCapacity(1);
    setStatus("active");
    setAvailabilities(defaultWeekdays);
    setIsModalOpen(true);
  };

  const openNewSpaceModal = () => {
    setSelectedId(null);
    setModalKind("space");
    setName("");
    setResourceType("room");
    setCapacity(1);
    setStatus("active");
    setAvailabilities(defaultWeekdays);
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
    const rawAvail = res.booking_resource_availabilities || [];
    if (rawAvail.length > 0) {
      setAvailabilities(
        rawAvail.map((a: any) => ({
          day_of_week: a.day_of_week,
          start_time: a.start_time.slice(0, 5),
          end_time: a.end_time.slice(0, 5),
        }))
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
      return saveResource({
        data: {
          id: selectedId || undefined,
          name: name.trim(),
          resource_type: modalKind === "person" ? "person" : resourceType === "equipment" ? "equipment" : "room",
          capacity: Number(capacity) || 1,
          status,
          availabilities,
        },
      });
    },
    onSuccess: () => {
      const entityLabel = modalKind === "person" ? nicheCopy.singular : "Espaço / Equipamento";
      toast.success(selectedId ? `${entityLabel} atualizado com sucesso!` : `${entityLabel} cadastrado com sucesso!`);
      queryClient.invalidateQueries({ queryKey: ["admin-booking-resources"] });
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
      queryClient.invalidateQueries({ queryKey: ["admin-booking-resources"] });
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
      setAvailabilities([...availabilities, { day_of_week: day, start_time: "08:00", end_time: "18:00" }].sort((a, b) => a.day_of_week - b.day_of_week));
    }
  };

  const updateDayTimes = (day: number, field: "start_time" | "end_time", value: string) => {
    setAvailabilities(
      availabilities.map((a) => {
        if (a.day_of_week === day) {
          return { ...a, [field]: value };
        }
        return a;
      })
    );
  };

  const applyPreset = (preset: "weekdays" | "allweek") => {
    if (preset === "weekdays") {
      setAvailabilities([
        { day_of_week: 1, start_time: "08:00", end_time: "18:00" },
        { day_of_week: 2, start_time: "08:00", end_time: "18:00" },
        { day_of_week: 3, start_time: "08:00", end_time: "18:00" },
        { day_of_week: 4, start_time: "08:00", end_time: "18:00" },
        { day_of_week: 5, start_time: "08:00", end_time: "18:00" },
      ]);
    } else {
      setAvailabilities(
        DAYS.map((d) => ({
          day_of_week: d.id,
          start_time: "08:00",
          end_time: "18:00",
        }))
      );
    }
  };

  const getDayName = (day: number) => {
    const days = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
    return days[day];
  };

  const renderResourceGrid = (items: any[], kind: "person" | "space") => (
    <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
      {items.map((res: any) => (
        <div
          key={res.id}
          className="flex flex-col h-full relative group p-6 bg-card hover:border-primary/50 transition-colors rounded-lg border border-border shadow-xs"
        >
          <div className="flex justify-between items-start mb-4">
            <div>
              <h3 className="font-bold text-lg leading-tight text-foreground">{res.name}</h3>
              <p className="text-xs text-muted-foreground font-semibold mt-1">
                {kind === "person"
                  ? nicheCopy.singular
                  : res.resource_type === "room"
                    ? "Sala / Cabine"
                    : "Equipamento / Aparelho"}
              </p>
            </div>
            <Badge variant={res.status === "active" ? "default" : "secondary"} className="rounded-lg text-xs">
              {res.status === "active" ? "Ativo" : "Inativo"}
            </Badge>
          </div>

          <div className="space-y-3 mb-6">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {kind === "person" ? (
                <Users className="size-4 text-primary" />
              ) : (
                <Building2 className="size-4 text-primary" />
              )}
              <span>
                {res.capacity <= 1
                  ? "1 atendimento por horário"
                  : `Até ${res.capacity} atendimentos simultâneos`}
              </span>
            </div>
          </div>

          <div className="mt-auto border-t border-border/50 pt-4">
            <h4 className="text-xs font-bold text-muted-foreground mb-2">
              {kind === "person" ? "Grade de Atendimento" : "Disponibilidade"}
            </h4>

            {res.booking_resource_availabilities?.length > 0 ? (
              <div className="space-y-2">
                {res.booking_resource_availabilities.map((avail: any) => (
                  <div
                    key={avail.id}
                    className="flex justify-between items-center text-xs p-2 rounded-lg bg-muted/40 font-mono"
                  >
                    <span className="font-semibold text-foreground font-sans">{getDayName(avail.day_of_week)}</span>
                    <span className="text-muted-foreground">
                      {avail.start_time.slice(0, 5)} - {avail.end_time.slice(0, 5)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">Grade livre / sem restrição.</p>
            )}
          </div>

          <div className="absolute top-4 right-4 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex gap-2">
            <Button
              size="icon"
              variant="secondary"
              onClick={() => openEditResourceModal(res)}
              className="min-h-11 min-w-11 sm:size-8 rounded-lg cursor-pointer shadow-xs"
              title={kind === "person" ? `Editar ${nicheCopy.singular}` : "Editar Sala / Equipamento"}
            >
              <Settings2 className="size-4" />
            </Button>
          </div>
        </div>
      ))}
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
        }
        primaryAction={{
          label: activeTab === "professionals" ? nicheCopy.newLabel : "Nova Sala / Equipamento",
          icon: activeTab === "professionals" ? UserPlus : Plus,
          onClick: activeTab === "professionals" ? openNewProfessionalModal : openNewSpaceModal,
        }}
      />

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

      {/* ── Dialog de Criação / Edição (Profissional ou Sala/Equipamento) ── */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent size="lg" className="rounded-lg max-w-xl max-h-(--spacing-screen-90,90vh) overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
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
                ? "Defina o nome e os horários de atendimento disponíveis na agenda online."
                : "Cadastre cabines, cadeiras, salas ou aparelhos com disponibilidade própria."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-3">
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
                className="rounded-lg text-xs h-11 min-h-11"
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
                    <SelectTrigger className="rounded-lg text-xs h-11 min-h-11">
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
                <Label className="text-xs font-semibold">Atendimentos Simultâneos</Label>
                <Input
                  type="number"
                  min={1}
                  max={99}
                  value={capacity}
                  onChange={(e) => setCapacity(Math.max(1, parseInt(e.target.value) || 1))}
                  className="rounded-lg text-xs font-mono h-11 min-h-11"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Status</Label>
                <Select
                  value={status}
                  onValueChange={(val: any) => setStatus(val)}
                >
                  <SelectTrigger className="rounded-lg text-xs h-11 min-h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-lg">
                    <SelectItem value="active">Ativo na Agenda</SelectItem>
                    <SelectItem value="inactive">Inativo / Oculto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Configuração da Grade de Horários */}
            <div className="space-y-3 border-t border-border/60 pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-foreground">
                    {modalKind === "person" ? "Grade Semanal de Atendimento" : "Grade Semanal de Disponibilidade"}
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    {modalKind === "person"
                      ? "Marque os dias e horários em que este profissional atende."
                      : "Marque os dias e horários em que este espaço está disponível."}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset("weekdays")}
                    className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg px-2"
                  >
                    Seg-Sex
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset("allweek")}
                    className="text-xs h-11 min-h-11 sm:h-8 sm:min-h-0 rounded-lg px-2"
                  >
                    Todos
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                {DAYS.map((d) => {
                  const slot = availabilities.find((a) => a.day_of_week === d.id);
                  const isChecked = !!slot;

                  return (
                    <div
                      key={d.id}
                      className="flex items-center justify-between p-3 rounded-lg border border-border/60 bg-muted/20 text-xs"
                    >
                      <label className="flex items-center gap-2 font-medium cursor-pointer select-none min-w-33">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleDayAvailability(d.id)}
                          className="size-4 rounded accent-primary cursor-pointer"
                        />
                        <span className={isChecked ? "text-foreground font-bold" : "text-muted-foreground"}>
                          {d.label}
                        </span>
                      </label>

                      {isChecked ? (
                        <div className="flex items-center gap-2">
                          <Input
                            type="time"
                            value={slot.start_time}
                            onChange={(e) => updateDayTimes(d.id, "start_time", e.target.value)}
                            className="h-8 w-24 text-xs font-mono rounded-lg"
                          />
                          <span className="text-muted-foreground text-xs">até</span>
                          <Input
                            type="time"
                            value={slot.end_time}
                            onChange={(e) => updateDayTimes(d.id, "end_time", e.target.value)}
                            className="h-8 w-24 text-xs font-mono rounded-lg"
                          />
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground italic pr-2">Indisponível</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter className="flex items-center justify-between gap-2 sm:justify-between border-t border-border/60 pt-4">
            {selectedId ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  deleteMutation.mutate(selectedId);
                }}
                disabled={deleteMutation.isPending}
                className="rounded-lg text-xs gap-2 h-11 min-h-11 sm:h-9 sm:min-h-0"
              >
                <Trash2 className="size-3.5" />
                {modalKind === "person" ? `Excluir ${nicheCopy.singular}` : "Excluir"}
              </Button>
            ) : <div />}

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg text-xs h-11 min-h-11 sm:h-9 sm:min-h-0"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending}
                className="rounded-lg text-xs font-bold px-4 h-11 min-h-11 sm:h-9 sm:min-h-0"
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
    </div>
  );
}

