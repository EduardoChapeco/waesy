import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Plus,
  Clock,
  Wrench,
  Star,
  Calendar,
  Boxes,
  Users,
  Search,
  CheckCircle2,
  Archive,
} from "lucide-react";
import { ServiceSearchDialog } from "@/components/admin/services/service-search-dialog";
import type { OnDemandMarketplaceService } from "@/lib/data/services-catalog";
import { PageHeader } from "@/components/commerce/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { StatTile } from "@/design-system/components";
import {
  listWorkspaceBookingServices,
  upsertBookingService,
  duplicateBookingService,
  bulkBookingServicesAction,
  deleteBookingService,
  listResources,
} from "@/services/booking.functions";
import { notifyOnboardingProgressUpdated } from "@/lib/onboarding-sync";
import {
  listServiceConsumedMaterials,
  saveServiceConsumedMaterials,
  saveServiceCollaboratorSplits,
} from "@/services/services-erp.functions";
import { listSupplies } from "@/services/gastronomy-supplies.functions";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { ServiceBulkActionsBar } from "@/components/workspace/agenda/service-bulk-actions-bar";
import {
  ServiceBulkEditDialog,
  type BulkAssignResourcesPayload,
  type BulkEditFieldsPayload,
} from "@/components/workspace/agenda/service-bulk-edit-dialog";
import {
  INITIAL_SERVICE_FORM,
  ServiceEditorSheet,
  type ServiceEditorFormState,
  type ServiceMaterialDraft,
} from "@/components/workspace/agenda/service-editor-sheet";

export const Route = createFileRoute("/workspace/agenda/servicos/")({
  head: () => ({ meta: [{ title: "Serviços | Workspace Waesy" }] }),
  component: ServicesIndexPage,
});

const MODALITY_LABELS: Record<string, string> = {
  in_store: "Presencial",
  at_home: "Domicílio",
  online: "Online",
};

function ServicesIndexPage() {
  const queryClient = useQueryClient();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [isSearchCatalogOpen, setIsSearchCatalogOpen] = useState(false);
  const [bulkDialogState, setBulkDialogState] = useState<{
    open: boolean;
    tab: "fields" | "resources";
  }>({ open: false, tab: "fields" });

  const [form, setForm] = useState<ServiceEditorFormState>(INITIAL_SERVICE_FORM);
  const [materials, setMaterials] = useState<ServiceMaterialDraft[]>([]);

  // Filters & Multi-Select
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "archived">("all");
  const [modalityFilter, setModalityFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const { data: storeSupplies = [] } = useQuery({
    queryKey: ["store-supplies-for-services"],
    queryFn: () => listSupplies({}).catch(() => []),
  });

  const { data: resourcesRes } = useQuery({
    queryKey: ["admin-booking-resources"],
    queryFn: () => listResources().catch(() => ({ status: "success", data: [] })),
  });
  const resources = resourcesRes?.data || [];

  const {
    data: res,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["workspace-booking-services"],
    queryFn: () => listWorkspaceBookingServices(),
  });

  const services: any[] = res?.data || [];

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const s of services) {
      if (s.category) set.add(s.category);
    }
    return Array.from(set).sort();
  }, [services]);

  const filteredServices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return services.filter((svc) => {
      if (statusFilter !== "all" && svc.status !== statusFilter) return false;
      if (modalityFilter !== "all" && (svc.modality || "in_store") !== modalityFilter) return false;
      if (categoryFilter !== "all" && (svc.category || "geral") !== categoryFilter) return false;
      if (q) {
        const hay = `${svc.title || ""} ${svc.description || ""} ${svc.category || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [services, statusFilter, modalityFilter, categoryFilter, searchTerm]);

  const counts = useMemo(() => {
    const active = services.filter((s) => s.status === "active");
    const archived = services.filter((s) => s.status === "archived");
    const avgPrice =
      active.length > 0
        ? Math.round(active.reduce((acc, s) => acc + Number(s.price_cents || 0), 0) / active.length)
        : 0;
    const avgDuration =
      active.length > 0
        ? Math.round(
            active.reduce((acc, s) => acc + Number(s.duration_minutes || 0), 0) / active.length,
          )
        : 0;
    return {
      total: services.length,
      active: active.length,
      archived: archived.length,
      avgPrice,
      avgDuration,
    };
  }, [services]);

  const filteredIds = useMemo(() => filteredServices.map((s) => s.id), [filteredServices]);
  const selectedFilteredCount = useMemo(
    () => filteredIds.filter((id) => selectedIds.includes(id)).length,
    [filteredIds, selectedIds],
  );
  const isAllFilteredSelected =
    filteredIds.length > 0 && selectedFilteredCount === filteredIds.length;
  const isPartiallySelected =
    selectedFilteredCount > 0 && selectedFilteredCount < filteredIds.length;

  const toggleSelectAllFiltered = () => {
    if (isAllFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const invalidateServices = () => {
    queryClient.invalidateQueries({ queryKey: ["workspace-booking-services"] });
    queryClient.invalidateQueries({ queryKey: ["booking-services"] });
    queryClient.invalidateQueries({ queryKey: ["booking-services-store"] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const saved = await upsertBookingService({
        data: {
          id: form.id,
          title: form.title.trim(),
          description: form.description.trim() || null,
          duration_minutes: Number(form.duration_minutes),
          price_cents: Math.max(0, Math.round(Number(form.price_cents || 0))),
          category: form.category || "geral",
          gender_target: form.gender_target || "todos",
          modality: form.modality,
          image_url: form.image_url || null,
          status: form.status,
          included_items: form.included_items,
          buffer_minutes_before: Number(form.buffer_minutes_before || 0),
          buffer_minutes_after: Number(form.buffer_minutes_after || 0),
          allows_overbooking: Boolean(form.allows_overbooking),
          guidelines: form.guidelines.trim() || null,
          cancellation_policy: form.cancellation_policy.trim() || null,
          resource_ids: form.resource_ids,
        },
      });

      const targetServiceId = saved?.data?.id || form.id;
      if (targetServiceId) {
        await Promise.all([
          saveServiceConsumedMaterials({
            data: {
              serviceId: targetServiceId,
              materials: materials.map((m) => ({
                supply_id: m.supply_id || undefined,
                product_id: m.product_id || undefined,
                quantity: m.quantity,
                unit_measure: m.unit,
                tolerance_extra: 0,
                cost_cents: m.cost_cents,
              })),
            },
          }),
          saveServiceCollaboratorSplits({
            data: {
              serviceId: targetServiceId,
              splits:
                form.default_commission_value > 0
                  ? [
                      {
                        employee_id: null,
                        commission_type: form.default_commission_type,
                        commission_value: form.default_commission_value,
                        discount_source: "establishment",
                        establishment_split_ratio: 50,
                        calculation_base: form.default_commission_base,
                      },
                    ]
                  : [],
            },
          }),
        ]);
      }

      return saved;
    },
    onSuccess: () => {
      toast.success(form.id ? "Serviço atualizado com sucesso." : "Novo serviço cadastrado.");
      setIsSheetOpen(false);
      setForm(INITIAL_SERVICE_FORM);
      setMaterials([]);
      invalidateServices();
      void notifyOnboardingProgressUpdated();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao salvar serviço.");
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicateBookingService({ data: { id } }),
    onSuccess: () => {
      toast.success("Serviço duplicado com todos os vínculos.");
      invalidateServices();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao duplicar serviço."),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: "active" | "archived" }) =>
      bulkBookingServicesAction({
        data: {
          service_ids: [id],
          action: nextStatus === "active" ? "activate" : "archive",
        },
      }),
    onSuccess: (_, vars) => {
      const undoStatus = vars.nextStatus === "active" ? "archived" : "active";
      toast.success(
        vars.nextStatus === "active" ? "Serviço ativado na agenda." : "Serviço arquivado.",
        {
          action: {
            label: "Desfazer",
            onClick: () =>
              bulkBookingServicesAction({
                data: {
                  service_ids: [vars.id],
                  action: undoStatus === "active" ? "activate" : "archive",
                },
              }).then(() => invalidateServices()),
          },
        },
      );
      invalidateServices();
    },
    onError: (err: any) => toast.error(err?.message || "Erro ao atualizar status."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteBookingService({ data: { id, permanent: true } }),
    onSuccess: (res) => {
      if (res?.mode === "archived") {
        toast.info("Serviço possui agendamentos vinculados e foi arquivado para preservar histórico.");
      } else {
        toast.success("Serviço excluído permanentemente.");
      }
      invalidateServices();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao remover serviço.");
    },
  });

  const bulkMutation = useMutation({
    mutationFn: (payload: Parameters<typeof bulkBookingServicesAction>[0]["data"]) =>
      bulkBookingServicesAction({ data: payload }),
    onSuccess: (result, vars) => {
      if (vars.action === "activate") {
        const ids = vars.service_ids;
        toast.success(`${result.affectedCount} serviço(s) ativado(s).`, {
          action: {
            label: "Desfazer",
            onClick: () =>
              bulkBookingServicesAction({ data: { service_ids: ids, action: "archive" } }).then(
                () => invalidateServices(),
              ),
          },
        });
      } else if (vars.action === "archive") {
        const ids = vars.service_ids;
        toast.success(`${result.affectedCount} serviço(s) arquivado(s).`, {
          action: {
            label: "Desfazer",
            onClick: () =>
              bulkBookingServicesAction({ data: { service_ids: ids, action: "activate" } }).then(
                () => invalidateServices(),
              ),
          },
        });
      } else if (vars.action === "duplicate") {
        toast.success(`${result.affectedCount} serviço(s) duplicado(s) com sucesso.`);
      } else if (vars.action === "delete") {
        if (result.deletedCount > 0 && result.archivedCount > 0) {
          toast.info(
            `${result.deletedCount} excluído(s) e ${result.archivedCount} arquivado(s) por possuírem histórico.`,
          );
        } else if (result.archivedCount > 0) {
          toast.info(
            `${result.archivedCount} serviço(s) arquivado(s) para preservar agendamentos/pacotes.`,
          );
        } else {
          toast.success(`${result.deletedCount} serviço(s) excluído(s).`);
        }
      } else if (vars.action === "update_fields") {
        toast.success(`${result.affectedCount} serviço(s) atualizado(s) em lote.`);
      } else if (vars.action === "assign_resources") {
        toast.success(`Vínculos de equipe atualizados em ${result.affectedCount} serviço(s).`);
      }

      setSelectedIds([]);
      setBulkDialogState((prev) => ({ ...prev, open: false }));
      invalidateServices();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Erro ao executar ação em lote.");
    },
  });

  const handleOpenCreate = () => {
    setForm(INITIAL_SERVICE_FORM);
    setMaterials([]);
    setIsSheetOpen(true);
  };

  const handleOpenEdit = async (service: any) => {
    setForm({
      id: service.id,
      title: service.title || "",
      description: service.description || "",
      duration_minutes: service.duration_minutes || 30,
      price_cents: Number(service.price_cents || 0),
      category: service.category || "geral",
      gender_target: service.gender_target || "todos",
      modality: (service.modality || "in_store") as "in_store" | "at_home" | "online",
      image_url: service.image_url || null,
      status: (service.status || "active") as "active" | "archived",
      included_items: Array.isArray(service.included_items) ? service.included_items : [],
      buffer_minutes_before: Number(service.buffer_minutes_before || 0),
      buffer_minutes_after: Number(service.buffer_minutes_after || 0),
      allows_overbooking: Boolean(service.allows_overbooking),
      guidelines: service.guidelines || "",
      cancellation_policy: service.cancellation_policy || "",
      resource_ids: Array.isArray(service.resource_ids) ? service.resource_ids : [],
      default_commission_type: service.default_commission?.type || "percent",
      default_commission_value: Number(service.default_commission?.value || 0),
      default_commission_base: service.default_commission?.base === "net" ? "net" : "gross",
    });
    setMaterials([]);
    setIsSheetOpen(true);
    try {
      const consumed = await listServiceConsumedMaterials({ data: { serviceId: service.id } });
      if (Array.isArray(consumed)) {
        setMaterials(
          consumed.map((c: any) => ({
            id: c.id,
            supply_id: c.supply_id || undefined,
            product_id: c.product_id || undefined,
            name: c.supplies?.name || c.products?.title || "Insumo",
            quantity: Number(c.quantity || 1),
            unit: c.unit_measure || c.supplies?.unit || "un",
            cost_cents: Number(c.cost_cents || c.supplies?.cost_cents_per_unit || 0),
          })),
        );
      }
    } catch {
      setMaterials([]);
    }
  };

  const handleSelectOnDemandService = (srv: OnDemandMarketplaceService) => {
    setForm({
      ...INITIAL_SERVICE_FORM,
      title: srv.name,
      description: srv.description,
      duration_minutes: srv.estimated_delivery_days === 1 ? 60 : 120,
      price_cents: Number(srv.estimated_avg_price_cents || 0),
      category:
        srv.category.toLowerCase().includes("ti") || srv.category.toLowerCase().includes("tec")
          ? "tecnologia"
          : "geral",
    });
    setMaterials([]);
    setIsSheetOpen(true);
    toast.success(`Serviço "${srv.name}" importado. Revise e salve para publicar.`);
  };

  const handleExportSelectedCsv = () => {
    const selected = services.filter((s) => selectedIds.includes(s.id));
    if (selected.length === 0) return;

    const header = [
      "Título",
      "Categoria",
      "Modalidade",
      "Duração (min)",
      "Preço (R$)",
      "Custo Insumos (R$)",
      "Recursos Vinculados",
      "Agendamentos",
      "Status",
    ];
    const escapeCell = (val: unknown) =>
      `"${String(val ?? "").replace(/"/g, '""')}"`;

    const rows = selected.map((s) => [
      escapeCell(s.title),
      escapeCell(s.category || "geral"),
      escapeCell(MODALITY_LABELS[s.modality || "in_store"] || "Presencial"),
      escapeCell(s.duration_minutes),
      escapeCell(((Number(s.price_cents || 0)) / 100).toFixed(2).replace(".", ",")),
      escapeCell(((Number(s.materials_cost_cents || 0)) / 100).toFixed(2).replace(".", ",")),
      escapeCell(s.resources_count || 0),
      escapeCell(s.appointments_count || 0),
      escapeCell(s.status === "active" ? "Ativo" : "Arquivado"),
    ]);

    const csv = "\uFEFF" + [header.map(escapeCell).join(";"), ...rows.map((r) => r.join(";"))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `servicos-agenda-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`${selected.length} serviço(s) exportado(s) para CSV.`);
  };

  const handleApplyBulkFields = async (patch: BulkEditFieldsPayload) => {
    await bulkMutation.mutateAsync({
      service_ids: selectedIds,
      action: "update_fields",
      patch,
    });
  };

  const handleApplyBulkResources = async (payload: BulkAssignResourcesPayload) => {
    await bulkMutation.mutateAsync({
      service_ids: selectedIds,
      action: "assign_resources",
      resource_ids: payload.resource_ids,
      resource_mode: payload.resource_mode,
    });
  };

  return (
    <div className="space-y-6 w-full animate-in fade-in duration-200">
      <PageHeader /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
        eyebrow="Agenda"
        title="Serviços"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg font-semibold text-xs gap-2"
            >
              <Link to="/workspace/agenda">
                <Calendar className="size-3.5" />
                <span>Agenda</span>
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg font-semibold text-xs gap-2"
            >
              <Link to="/workspace/agenda/recursos">
                <Users className="size-3.5" />
                <span>Equipe & Espaços</span>
              </Link>
            </Button>
            <Button
              type="button"
              onClick={() => setIsSearchCatalogOpen(true)}
              variant="outline"
              size="sm"
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg font-semibold text-xs gap-2 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Star className="size-3.5 text-warning-strong" />
              <span>Importar do Catálogo</span>
            </Button>
            <Button
              type="button"
              onClick={handleOpenCreate}
              size="sm"
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg font-bold text-xs gap-2 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-3.5" />
              <span>Novo Serviço</span>
            </Button>
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="Total de Serviços" value={counts.total} />
        <StatTile label="Ativos na Vitrine" value={counts.active} />
        <StatTile label="Ticket Médio" value={formatMoney(counts.avgPrice)} />
        <StatTile label="Duração Média" value={`${counts.avgDuration} min`} />
      </div>

      {/* Filtros & Busca */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 rounded-xl border border-border/60 bg-card p-3">
        <div className="relative flex-1 lg:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar serviço, descrição ou categoria..."
            className="pl-9 h-11 sm:h-9 text-xs rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-muted/60 p-1 gap-1">
            {(
              [
                { id: "all", label: `Todos (${counts.total})` },
                { id: "active", label: `Ativos (${counts.active})` },
                { id: "archived", label: `Arquivados (${counts.archived})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={cn(
                  "h-9 sm:h-7 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  statusFilter === tab.id
                    ? "bg-background text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Select value={modalityFilter} onValueChange={setModalityFilter}>
            <SelectTrigger className="h-11 sm:h-9 w-36 text-xs rounded-lg">
              <SelectValue placeholder="Modalidade" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">Todas modalidades</SelectItem>
              <SelectItem value="in_store" className="text-xs">Presencial</SelectItem>
              <SelectItem value="at_home" className="text-xs">Domicílio</SelectItem>
              <SelectItem value="online" className="text-xs">Online</SelectItem>
            </SelectContent>
          </Select>

          {availableCategories.length > 0 && (
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="h-11 sm:h-9 w-36 text-xs rounded-lg">
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">Todas categorias</SelectItem>
                {availableCategories.map((cat) => (
                  <SelectItem key={cat} value={cat} className="text-xs capitalize">
                    {cat.replace(/_/g, " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {/* Barra de Ações em Lote */}
      <ServiceBulkActionsBar
        selectedCount={selectedIds.length}
        totalFilteredCount={filteredServices.length}
        isAllFilteredSelected={isAllFilteredSelected}
        isProcessing={bulkMutation.isPending}
        onSelectAllFiltered={() =>
          setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])))
        }
        onClearSelection={() => setSelectedIds([])}
        onActivate={() =>
          bulkMutation.mutate({ service_ids: selectedIds, action: "activate" })
        }
        onArchive={() =>
          bulkMutation.mutate({ service_ids: selectedIds, action: "archive" })
        }
        onDuplicate={() =>
          bulkMutation.mutate({ service_ids: selectedIds, action: "duplicate" })
        }
        onOpenBulkEdit={(tab) => setBulkDialogState({ open: true, tab })}
        onExportCsv={handleExportSelectedCsv}
        onDelete={() =>
          bulkMutation.mutate({ service_ids: selectedIds, action: "delete" })
        }
      />

      <ServiceBulkEditDialog
        open={bulkDialogState.open}
        onOpenChange={(open) => setBulkDialogState((prev) => ({ ...prev, open }))}
        initialTab={bulkDialogState.tab}
        selectedCount={selectedIds.length}
        resources={resources}
        isSubmitting={bulkMutation.isPending}
        onApplyFields={handleApplyBulkFields}
        onApplyResources={handleApplyBulkResources}
      />

      <ServiceSearchDialog
        open={isSearchCatalogOpen}
        onOpenChange={setIsSearchCatalogOpen}
        onSelectService={handleSelectOnDemandService}
      />

      {/* Estados de Carregamento, Erro, Vazio e Listagem */}
      {isLoading ? (
        <div className="space-y-3 rounded-xl border border-border/60 bg-card p-4">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-4">
              <Skeleton className="size-5 rounded" />
              <Skeleton className="size-10 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-72" />
              </div>
              <Skeleton className="h-6 w-20" />
              <Skeleton className="h-6 w-20" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <ErrorState
          title="Erro ao carregar serviços"
          description={(error as any)?.message || "Não foi possível consultar os serviços desta loja."}
          onRetry={() => refetch()}
        />
      ) : services.length === 0 ? (
        <EmptyState /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
          title="Nenhum Serviço Cadastrado"
          description="Cadastre procedimentos, cortes, sessões ou atendimentos com duração, equipe e valor definidos."
          action={
            <Button
              type="button"
              onClick={handleOpenCreate}
              size="sm"
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg font-bold text-xs focus-visible:ring-2 focus-visible:ring-ring"
            >
              Cadastrar Primeiro Serviço
            </Button>
          }
        />
      ) : filteredServices.length === 0 ? (
        <EmptyState /* design-lint-ignore DL-15 reason:"onClick pertence a controle interno do slot; o elemento em si nao e interativo" expiry:"2027-12-31" */
          title="Nenhum serviço encontrado"
          description="Ajuste a busca ou os filtros aplicados para visualizar os serviços."
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSearchTerm("");
                setStatusFilter("all");
                setModalityFilter("all");
                setCategoryFilter("all");
              }}
              className="h-11 min-h-11 sm:h-9 sm:min-h-0 rounded-lg text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
            >
              Limpar Filtros
            </Button>
          }
        />
      ) : (
        <>
          {/* Mobile Cards (< 640px) */}
          <div className="space-y-3 sm:hidden">
            <div className="flex items-center justify-between px-1">
              <label className="flex items-center gap-3 text-xs font-semibold text-foreground min-h-11 cursor-pointer">
                <Checkbox
                  checked={
                    isAllFilteredSelected
                      ? true
                      : isPartiallySelected
                        ? "indeterminate"
                        : false
                  }
                  onCheckedChange={toggleSelectAllFiltered}
                  aria-label="Selecionar todos os serviços visíveis"
                />
                <span>Selecionar todos ({filteredServices.length})</span>
              </label>
            </div>

            {filteredServices.map((service) => {
              const isSelected = selectedIds.includes(service.id);
              return (
                <div
                  key={service.id}
                  className={cn(
                    "rounded-2xl border bg-card p-3 space-y-3 transition-colors",
                    isSelected ? "border-primary bg-primary/5" : "border-border/60",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex items-center justify-center size-11 shrink-0 -ml-1">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleSelectOne(service.id)}
                          aria-label={`Selecionar ${service.title}`}
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="font-bold text-sm text-foreground break-words leading-tight">
                          {service.title}
                        </div>
                        {service.description && (
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {service.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <CrudActionsMenu
                      entityName="Serviço"
                      onEdit={() => handleOpenEdit(service)}
                      onDuplicate={() => duplicateMutation.mutate(service.id)}
                      viewUrl={`/agendar/${service.id}`}
                      viewLabel="Ver na Vitrine"
                      onToggleStatus={() =>
                        toggleStatusMutation.mutate({
                          id: service.id,
                          nextStatus: service.status === "active" ? "archived" : "active",
                        })
                      }
                      statusLabel={service.status === "active" ? "Arquivar Serviço" : "Ativar Serviço"}
                      statusIcon={service.status === "active" ? Archive : CheckCircle2}
                      onDelete={() => deleteMutation.mutate(service.id)}
                      deleteConfirmTitle="Excluir Serviço?"
                      deleteConfirmDescription={`Deseja remover "${service.title}"? Se houver agendamentos vinculados, ele será arquivado para preservar o histórico.`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant={service.status === "active" ? "default" : "secondary"}>
                      {service.status === "active" ? "Ativo" : "Arquivado"}
                    </Badge>
                    <Badge variant="outline" className="font-mono tabular-nums gap-1">
                      <Clock className="size-3" />
                      {service.duration_minutes} min
                    </Badge>
                    <span className="font-mono tabular-nums font-bold text-foreground">
                      {formatMoney(service.price_cents)}
                    </span>
                    <Badge variant="secondary">
                      {MODALITY_LABELS[service.modality || "in_store"] || "Presencial"}
                    </Badge>
                    {service.resources_count > 0 && (
                      <Badge variant="outline" className="gap-1">
                        <Users className="size-3" />
                        {service.resources_count}
                      </Badge>
                    )}
                    {service.materials_count > 0 && (
                      <Badge variant="outline" className="gap-1">
                        <Boxes className="size-3" />
                        {service.materials_count}
                      </Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= 640px) */}
          <div className="hidden sm:block bg-card rounded-xl border border-border/60 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="w-12 pl-4">
                    <Checkbox
                      checked={
                        isAllFilteredSelected
                          ? true
                          : isPartiallySelected
                            ? "indeterminate"
                            : false
                      }
                      onCheckedChange={toggleSelectAllFiltered}
                      aria-label="Selecionar todos os serviços visíveis"
                    />
                  </TableHead>
                  <TableHead className="w-14"></TableHead>
                  <TableHead className="font-semibold text-xs">Serviço e Descrição</TableHead>
                  <TableHead className="font-semibold text-xs">Duração</TableHead>
                  <TableHead className="font-semibold text-xs">Preço & Custo</TableHead>
                  <TableHead className="font-semibold text-xs">Vínculos</TableHead>
                  <TableHead className="font-semibold text-xs">Status</TableHead>
                  <TableHead className="text-right font-semibold text-xs w-20">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border/40">
                {filteredServices.map((service) => {
                  const isSelected = selectedIds.includes(service.id);
                  return (
                    <TableRow
                      key={service.id}
                      className={cn(
                        "group transition-colors",
                        isSelected ? "bg-primary/5" : "hover:bg-muted/20",
                      )}
                    >
                      <TableCell className="pl-4">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleSelectOne(service.id)}
                          aria-label={`Selecionar ${service.title}`}
                        />
                      </TableCell>
                      <TableCell className="pr-0">
                        <div className="size-10 rounded-lg bg-muted/60 border border-border/50 overflow-hidden flex items-center justify-center shrink-0">
                          {service.image_url ? (
                            <img
                              src={service.image_url}
                              alt={service.title}
                              className="size-full object-cover"
                            />
                          ) : (
                            <Wrench className="size-4 text-muted-foreground" />
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(service)}
                          className="text-left group/title focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded cursor-pointer"
                        >
                          <div className="font-bold text-foreground text-xs group-hover/title:text-primary transition-colors">
                            {service.title}
                          </div>
                        </button>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <Badge variant="outline" className="text-xs capitalize">
                            {(service.category || "geral").replace(/_/g, " ")}
                          </Badge>
                          <Badge variant="secondary" className="text-xs">
                            {MODALITY_LABELS[service.modality || "in_store"] || "Presencial"}
                          </Badge>
                        </div>
                        {service.description && (
                          <div className="text-xs text-muted-foreground line-clamp-1 max-w-80 mt-1">
                            {service.description}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono tabular-nums text-xs gap-1">
                          <Clock className="size-3" />
                          {service.duration_minutes} min
                        </Badge>
                        {(service.buffer_minutes_before > 0 || service.buffer_minutes_after > 0) && (
                          <div className="text-xs text-muted-foreground font-mono tabular-nums mt-1">
                            +{service.buffer_minutes_before}/{service.buffer_minutes_after}m
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="font-mono tabular-nums font-bold text-xs text-foreground">
                          {formatMoney(service.price_cents)}
                        </div>
                        {service.materials_cost_cents > 0 && (
                          <div className="font-mono tabular-nums text-xs text-muted-foreground mt-1">
                            Insumo: {formatMoney(service.materials_cost_cents)}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span title="Profissionais / Espaços" className="inline-flex items-center gap-1">
                            <Users className="size-3.5" />
                            <span className="font-mono tabular-nums">{service.resources_count || 0}</span>
                          </span>
                          <span title="Insumos" className="inline-flex items-center gap-1">
                            <Boxes className="size-3.5" />
                            <span className="font-mono tabular-nums">{service.materials_count || 0}</span>
                          </span>
                          {service.appointments_count > 0 && (
                            <span title="Agendamentos" className="inline-flex items-center gap-1">
                              <Calendar className="size-3.5" />
                              <span className="font-mono tabular-nums">{service.appointments_count}</span>
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={service.status === "active" ? "default" : "secondary"}
                          className="text-xs"
                        >
                          {service.status === "active" ? "Ativo" : "Arquivado"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end">
                          <CrudActionsMenu
                            entityName="Serviço"
                            onEdit={() => handleOpenEdit(service)}
                            onDuplicate={() => duplicateMutation.mutate(service.id)}
                            viewUrl={`/agendar/${service.id}`}
                            viewLabel="Ver na Vitrine"
                            onToggleStatus={() =>
                              toggleStatusMutation.mutate({
                                id: service.id,
                                nextStatus: service.status === "active" ? "archived" : "active",
                              })
                            }
                            statusLabel={
                              service.status === "active" ? "Arquivar Serviço" : "Ativar Serviço"
                            }
                            statusIcon={service.status === "active" ? Archive : CheckCircle2}
                            onDelete={() => deleteMutation.mutate(service.id)}
                            deleteConfirmTitle="Excluir Serviço?"
                            deleteConfirmDescription={`Deseja remover "${service.title}"? Se houver agendamentos vinculados, ele será arquivado para preservar o histórico.`}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <ServiceEditorSheet
        open={isSheetOpen}
        onOpenChange={setIsSheetOpen}
        form={form}
        onFormChange={setForm}
        materials={materials}
        onMaterialsChange={setMaterials}
        resources={resources}
        storeSupplies={storeSupplies as any[]}
        isSaving={saveMutation.isPending}
        onSave={() => saveMutation.mutate()}
      />
    </div>
  );
}

