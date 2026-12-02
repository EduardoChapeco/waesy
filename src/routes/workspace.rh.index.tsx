import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  UserPlus,
  Building2,
  Clock,
  Wallet,
  ShieldCheck,
  Briefcase,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  FileText,
  DollarSign,
  HeartPulse,
  ExternalLink,
  Edit3,
  RefreshCw,
  Plus,
  ArrowRight,
  BadgeAlert,
  ChevronRight,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/commerce/page-header";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  getStoreHRDashboardMetrics,
  listStoreEmployees,
  listStoreDepartments,
  type StoreEmployeeDTO,
  type StoreDepartmentItemDTO,
  type HRDashboardMetricsDTO,
} from "@/services/hr.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { EmployeeFullProfileModal } from "@/components/hr/EmployeeFullProfileModal";
import { DepartmentManagerPanel } from "@/components/hr/DepartmentManagerPanel";
import { HrSubmoduleNavigation } from "@/components/hr/HrSubmoduleNavigation";

export const Route = createFileRoute("/workspace/rh/")({
  staleTime: 60_000,
  gcTime: 300_000,
  head: () => ({
    meta: [
      { title: "Gente & Gestão (RH/DP) | Workspace Waesy" },
      { name: "description", content: "Sistema integrado de Recursos Humanos, Departamento Pessoal, Ponto Eletrônico e Setores." },
    ],
  }),
  loader: async ({ context }) => {
    try {
      const [metrics, employees, departments, storeRes] = await Promise.all([
        getStoreHRDashboardMetrics().catch(() => null),
        listStoreEmployees().catch(() => []),
        listStoreDepartments().catch(() => []),
        ensureWorkspaceStoreSettings((context as any)?.queryClient),
      ]);

      return {
        metrics,
        employees: Array.isArray(employees) ? employees : [],
        departments: Array.isArray(departments) ? departments : [],
        store: (storeRes as any)?.store || storeRes || null,
      };
    } catch (err) {
      console.error("[loader:workspace.rh] Unhandled error:", err);
      return { metrics: null, employees: [], departments: [], store: null };
    }
  },
  component: WorkspaceRHHubPage,
});

function WorkspaceRHHubPage() {
  const router = useRouter();
  const loaderData = Route.useLoaderData();

  const [activeTab, setActiveTab] = useState<"overview" | "colaboradores" | "setores">("overview");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterDepartment, setFilterDepartment] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterRegime, setFilterRegime] = useState<string>("all");

  // Modal de Edição/Admissão de Colaborador
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<StoreEmployeeDTO | null>(null);

  // Queries Reativas
  const { data: metrics = loaderData.metrics as HRDashboardMetricsDTO | null, refetch: refetchMetrics } = useQuery<HRDashboardMetricsDTO | null>({
    queryKey: ["hr-dashboard-metrics"],
    queryFn: () => getStoreHRDashboardMetrics(),
    initialData: loaderData.metrics as HRDashboardMetricsDTO | null,
  });

  const { data: employees = loaderData.employees as StoreEmployeeDTO[], refetch: refetchEmployees } = useQuery<StoreEmployeeDTO[]>({
    queryKey: ["hr-store-employees"],
    queryFn: () => listStoreEmployees(),
    initialData: loaderData.employees as StoreEmployeeDTO[],
  });

  const { data: departments = loaderData.departments as StoreDepartmentItemDTO[], refetch: refetchDepartments } = useQuery<StoreDepartmentItemDTO[]>({
    queryKey: ["hr-store-departments"],
    queryFn: () => listStoreDepartments(),
    initialData: loaderData.departments as StoreDepartmentItemDTO[],
  });

  const handleRefreshAll = async () => {
    await Promise.all([refetchMetrics(), refetchEmployees(), refetchDepartments()]);
  };

  const handleOpenAdmit = () => {
    setSelectedEmployee(null);
    setIsProfileModalOpen(true);
  };

  const handleOpenEdit = (emp: StoreEmployeeDTO) => {
    setSelectedEmployee(emp);
    setIsProfileModalOpen(true);
  };

  // Filtragem de Colaboradores
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp: StoreEmployeeDTO) => {
      if (searchTerm) {
        const query = searchTerm.toLowerCase();
        const matchName = emp.full_name?.toLowerCase().includes(query);
        const matchCpf = emp.cpf_masked?.includes(query);
        const matchCargo = emp.job_title?.toLowerCase().includes(query);
        if (!matchName && !matchCpf && !matchCargo) return false;
      }

      if (filterDepartment !== "all") {
        const meta = (emp.metadata || {}) as Record<string, any>;
        const dId = meta.departmentId;
        const dName = meta.departmentName || meta.department;
        if (dId !== filterDepartment && dName !== filterDepartment) return false;
      }

      if (filterStatus !== "all" && (emp.status || "active") !== filterStatus) {
        return false;
      }

      if (filterRegime !== "all" && emp.employment_type !== filterRegime) {
        return false;
      }

      return true;
    });
  }, [employees, searchTerm, filterDepartment, filterStatus, filterRegime]);

  const activeEmployeesCount = metrics?.activeCount ?? employees.filter((e: StoreEmployeeDTO) => (e.status || "active") === "active").length;
  const totalPayrollCents = metrics?.totalPayrollBaseCents ?? employees.reduce((acc: number, e: StoreEmployeeDTO) => acc + (e.base_salary_cents || 0), 0);

  return (
    <div className="w-full space-y-6 pb-16">
      {/* ── NAVEGAÇÃO DE SUBMÓDULOS DE RH / DP ── */}
      <HrSubmoduleNavigation
        activeModule="hub"
        totalEmployees={activeEmployeesCount}
        openIssuesCount={(metrics?.alerts?.expiringAsoCount || 0) + (metrics?.alerts?.pendingCertificatesCount || 0)}
      />

      <PageHeader
        title="Equipe e RH"
        description="Quadro de colaboradores, setores operacionais, jornada de hoje e conformidade."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              onClick={handleRefreshAll}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-xl text-xs font-semibold gap-2 border-border/70 hover:bg-muted cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
              title="Atualizar dados de RH"
            >
              <RefreshCw className="size-4" />
              <span className="hidden sm:inline">Atualizar</span>
            </Button>

            <Button
              type="button"
              onClick={handleOpenAdmit}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-xl text-xs font-bold gap-2 bg-primary text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <UserPlus className="size-4" />
              <span>Admitir Colaborador</span>
            </Button>
          </div>
        }
      />

      {/* ── CARDS DE MÉTRICAS EXECUTIVAS 360° ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Headcount */}
        <div className="p-5 rounded-2xl border border-border/70 bg-card flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">Colaboradores</span>
            <span className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Users className="size-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight tabular-nums">
              {activeEmployeesCount}
            </span>
            <span className="text-xs text-muted-foreground font-medium">ativos na empresa</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground pt-2 border-t border-border/50 tabular-nums">
            <span>{employees.length} no quadro geral</span>
            <span>·</span>
            <span>{departments.length} setores</span>
          </div>
        </div>

        {/* Card 2: Ponto Eletrônico de Hoje */}
        <div className="p-5 rounded-2xl border border-border/70 bg-card flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">Ponto de Hoje</span>
            <span className="size-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
              <Clock className="size-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight tabular-nums">
              {metrics?.todayClock?.clockedIn || 0}
            </span>
            <span className="text-xs text-emerald-600 font-semibold">presentes agora</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground pt-2 border-t border-border/50 tabular-nums">
            <span>{metrics?.todayClock?.atLunch || 0} almoçando</span>
            <span>·</span>
            <span>{metrics?.todayClock?.absent || 0} ausentes</span>
          </div>
        </div>

        {/* Card 3: Custo de Folha Base */}
        <div className="p-5 rounded-2xl border border-border/70 bg-card flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">Folha Mensal Base</span>
            <span className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Wallet className="size-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight font-mono tabular-nums">
              {formatMoney(totalPayrollCents)}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t border-border/50">
            <span>Salários contratuais</span>
            <Link
              to="/workspace/rh/folha"
              className="text-primary hover:underline inline-flex items-center gap-1 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              <span>Ver Holerites</span>
              <ChevronRight className="size-3.5" />
            </Link>
          </div>
        </div>

        {/* Card 4: Alertas Regulatórios & Compliance */}
        <div className="p-5 rounded-2xl border border-border/70 bg-card flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">Compliance & ASOs</span>
            <span className="size-8 rounded-xl bg-warning/10 text-warning flex items-center justify-center shrink-0">
              <HeartPulse className="size-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight tabular-nums">
              {(metrics?.alerts?.expiringAsoCount || 0) + (metrics?.alerts?.pendingCertificatesCount || 0)}
            </span>
            <span className="text-xs text-muted-foreground font-medium">pendências ativas</span>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t border-border/50">
            <span className="tabular-nums">{metrics?.alerts?.expiringAsoCount || 0} ASOs vencendo</span>
            <Link
              to="/workspace/rh/compliance"
              className="text-primary hover:underline inline-flex items-center gap-1 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              <span>Auditoria</span>
              <ChevronRight className="size-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* ── BARRA DE ABAS INTERNAS DO PAINEL ── */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="waesy-tab-strip inline-flex items-center gap-1 bg-muted/60 p-1 rounded-xl border border-border/60 max-w-full overflow-x-auto no-scrollbar">
          {[
            { id: "overview", label: "Visão Geral", icon: Layers },
            { id: "colaboradores", label: `Colaboradores (${employees.length})`, icon: Users },
            { id: "setores", label: `Setores & Departamentos (${departments.length})`, icon: Building2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={cn(
                  "h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="size-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── CONTEÚDO DAS ABAS ── */}

      {/* ABA 1: VISÃO GERAL */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Coluna 1 & 2: Distribuição por Setor */}
            <div className="xl:col-span-8 space-y-6">
              <div className="p-5 sm:p-6 rounded-2xl border border-border/70 bg-card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="font-bold text-sm text-foreground">
                      Distribuição do Quadro por Setor
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Alocação de colaboradores ativos nos departamentos horizontais da empresa.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveTab("setores")}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-xl text-xs font-semibold gap-2 shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Gerenciar Setores</span>
                    <ArrowRight className="size-3.5" />
                  </Button>
                </div>

                {departments.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pt-1">
                    {departments.map((dept: StoreDepartmentItemDTO) => (
                      <div
                        key={dept.id}
                        className="p-4 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                            <Briefcase className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <span className="font-semibold text-xs text-foreground block break-words">
                              {dept.name}
                            </span>
                            <span className="text-2xs text-muted-foreground font-mono">
                              {dept.slug}
                            </span>
                          </div>
                        </div>
                        <Badge variant="secondary" className="text-xs font-mono font-bold tabular-nums shrink-0">
                          {dept.employee_count}
                        </Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 rounded-xl border border-dashed border-border/70 text-center text-xs text-muted-foreground">
                    Nenhum setor cadastrado ainda.
                  </div>
                )}
              </div>

              {/* Resumo Rápido de Colaboradores */}
              <div className="p-5 sm:p-6 rounded-2xl border border-border/70 bg-card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="font-bold text-sm text-foreground">
                      Quadro de Colaboradores
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Visão rápida dos vínculos ativos e acesso direto à ficha 360°.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveTab("colaboradores")}
                    className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-3 rounded-xl text-xs font-semibold gap-2 shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Ver Todos ({employees.length})</span>
                    <ArrowRight className="size-3.5" />
                  </Button>
                </div>

                {employees.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {employees.slice(0, 6).map((emp: StoreEmployeeDTO) => (
                      <div
                        key={emp.id}
                        className="p-4 rounded-xl border border-border/60 bg-muted/10 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <span className="font-semibold text-xs text-foreground block break-words">
                            {emp.full_name}
                          </span>
                          <span className="text-2xs text-muted-foreground block">
                            {emp.job_title} · <span className="uppercase font-mono">{emp.employment_type}</span>
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenEdit(emp)}
                          className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 text-xs font-semibold text-primary shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span>Ficha</span>
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 rounded-xl border border-dashed border-border/70 text-center space-y-3">
                    <p className="text-xs text-muted-foreground">
                      Nenhum colaborador admitido até o momento.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleOpenAdmit}
                      className="h-11 min-h-11 sm:h-9 sm:min-h-9 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
                    >
                      <UserPlus className="size-3.5" />
                      <span>Admitir Primeiro Colaborador</span>
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Coluna 3: Alertas de Saúde Ocupacional & Ponto */}
            <div className="xl:col-span-4 space-y-4">
              <div className="p-5 sm:p-6 rounded-2xl border border-border/70 bg-card space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-wider">
                    <BadgeAlert className="size-4 text-warning" />
                    <span>Alertas Regulatórios</span>
                  </div>
                  <Link
                    to="/workspace/rh/compliance"
                    className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                  >
                    <span>Abrir Auditoria</span>
                    <ChevronRight className="size-3.5" />
                  </Link>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="p-4 rounded-xl border border-border/50 bg-muted/15 space-y-2">
                    <span className="font-semibold text-xs text-foreground block">
                      ASO & Medicina do Trabalho
                    </span>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {metrics?.alerts?.expiringAsoCount
                        ? `${metrics.alerts.expiringAsoCount} colaborador(es) com exame periódico a vencer em menos de 30 dias.`
                        : "Todos os exames periódicos e admissionais estão em dia."}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl border border-border/50 bg-muted/15 space-y-2">
                    <span className="font-semibold text-xs text-foreground block">
                      Atestados Médicos Pendentes
                    </span>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {metrics?.alerts?.pendingCertificatesCount
                        ? `${metrics.alerts.pendingCertificatesCount} atestado(s) aguardando homologação do DP.`
                        : "Nenhum atestado médico pendente de validação."}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-border/50 flex flex-col gap-2">
                    <Link
                      to="/workspace/rh/ponto"
                      className="h-11 min-h-11 px-4 rounded-xl border border-border/60 bg-background hover:bg-muted/40 flex items-center justify-between text-xs font-semibold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex items-center gap-2">
                        <Clock className="size-4 text-primary" />
                        <span>Espelho de Ponto Eletrônico</span>
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                    <Link
                      to="/workspace/rh/folha"
                      className="h-11 min-h-11 px-4 rounded-xl border border-border/60 bg-background hover:bg-muted/40 flex items-center justify-between text-xs font-semibold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex items-center gap-2">
                        <Wallet className="size-4 text-primary" />
                        <span>Folha de Pagamento & Holerites</span>
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: COLABORADORES */}
      {activeTab === "colaboradores" && (
        <div className="space-y-4">
          {/* Barra de Filtros e Busca de Colaboradores */}
          <div className="p-4 rounded-2xl border border-border/70 bg-card flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex-1 relative min-w-0">
              <Search className="size-4 absolute left-3 top-3 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por nome, CPF ou cargo..."
                className="h-11 pl-10 text-xs rounded-xl w-full"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Select value={filterDepartment} onValueChange={setFilterDepartment}>
                <SelectTrigger className="h-11 text-xs rounded-xl min-w-36">
                  <SelectValue placeholder="Setor..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">Todos os Setores</SelectItem>
                  {departments.map((d: StoreDepartmentItemDTO) => (
                    <SelectItem key={d.id} value={d.id} className="text-xs">
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="h-11 text-xs rounded-xl min-w-32">
                  <SelectValue placeholder="Status..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">Todos os Status</SelectItem>
                  <SelectItem value="active" className="text-xs">Ativos</SelectItem>
                  <SelectItem value="vacation" className="text-xs">Em Férias</SelectItem>
                  <SelectItem value="on_leave" className="text-xs">Afastados</SelectItem>
                  <SelectItem value="terminated" className="text-xs">Desligados</SelectItem>
                </SelectContent>
              </Select>

              <Select value={filterRegime} onValueChange={setFilterRegime}>
                <SelectTrigger className="h-11 text-xs rounded-xl min-w-32">
                  <SelectValue placeholder="Regime..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">Todos os Regimes</SelectItem>
                  <SelectItem value="clt" className="text-xs">CLT</SelectItem>
                  <SelectItem value="pj" className="text-xs">PJ / MEI</SelectItem>
                  <SelectItem value="partner" className="text-xs">Salão Parceiro</SelectItem>
                  <SelectItem value="internship" className="text-xs">Estágio</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Lista Mobile & Tabela Desktop de Colaboradores */}
          {filteredEmployees.length > 0 ? (
            <div className="rounded-2xl border border-border/70 bg-card overflow-hidden">
              {/* Mobile View */}
              <div className="sm:hidden divide-y divide-border/50">
                {filteredEmployees.map((emp: StoreEmployeeDTO) => {
                  const meta = (emp.metadata || {}) as Record<string, any>;
                  const deptName =
                    meta.departmentName ||
                    departments.find((d: StoreDepartmentItemDTO) => d.id === meta.departmentId)?.name ||
                    "Geral";

                  return (
                    <div key={emp.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <span className="font-bold text-sm text-foreground block break-words">
                            {emp.full_name}
                          </span>
                          <span className="text-xs text-muted-foreground block">
                            {emp.job_title} · {deptName}
                          </span>
                        </div>
                        <Badge
                          className={cn(
                            "text-2xs font-bold border-transparent px-2 py-1 shrink-0",
                            (emp.status || "active") === "active"
                              ? "bg-emerald-500/10 text-emerald-600"
                              : emp.status === "vacation"
                              ? "bg-blue-500/10 text-blue-600"
                              : "bg-warning/10 text-warning-strong"
                          )}
                        >
                          {(emp.status || "active") === "active" ? "Ativo" : emp.status === "vacation" ? "Férias" : "Afastado"}
                        </Badge>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40">
                        <div className="flex items-center gap-2 text-xs">
                          <Badge variant="outline" className="text-2xs font-mono uppercase font-semibold">
                            {emp.employment_type}
                          </Badge>
                          <span className="font-mono font-semibold text-foreground tabular-nums">
                            {formatMoney(emp.base_salary_cents || 0)}
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenEdit(emp)}
                          className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                        >
                          <Edit3 className="size-3.5 text-primary" />
                          <span>Ficha 360°</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop View */}
              <div className="hidden sm:block overflow-x-auto scroll-area-carousel no-scrollbar">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/40 border-b border-border/60 text-muted-foreground uppercase text-3xs font-bold">
                    <tr>
                      <th className="py-3 px-4">Colaborador</th>
                      <th className="py-3 px-4">Cargo & Setor</th>
                      <th className="py-3 px-4">Regime</th>
                      <th className="py-3 px-4">Salário Base</th>
                      <th className="py-3 px-4">Admissão</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {filteredEmployees.map((emp: StoreEmployeeDTO) => {
                      const meta = (emp.metadata || {}) as Record<string, any>;
                      const deptName =
                        meta.departmentName ||
                        departments.find((d: StoreDepartmentItemDTO) => d.id === meta.departmentId)?.name ||
                        "Geral";

                      return (
                        <tr key={emp.id} className="hover:bg-muted/20 transition-colors">
                          <td className="py-3 px-4">
                            <div className="space-y-1">
                              <span className="font-bold text-xs text-foreground block">
                                {emp.full_name}
                              </span>
                              <span className="text-3xs text-muted-foreground font-mono">
                                {emp.cpf_masked || emp.email || "Sem documento"}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="space-y-1">
                              <span className="font-semibold text-xs text-foreground block">
                                {emp.job_title}
                              </span>
                              <span className="text-3xs text-muted-foreground">
                                {deptName}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <Badge variant="outline" className="text-3xs font-mono uppercase font-semibold">
                              {emp.employment_type}
                            </Badge>
                          </td>

                          <td className="py-3 px-4 font-mono font-semibold text-foreground tabular-nums">
                            {formatMoney(emp.base_salary_cents || 0)}
                          </td>

                          <td className="py-3 px-4 text-muted-foreground font-mono tabular-nums">
                            {emp.hire_date ? new Date(emp.hire_date).toLocaleDateString("pt-BR") : "—"}
                          </td>

                          <td className="py-3 px-4">
                            <Badge
                              className={cn(
                                "text-3xs font-bold border-transparent px-2 py-1",
                                (emp.status || "active") === "active"
                                    ? "bg-emerald-500/10 text-emerald-600"
                                  : emp.status === "vacation"
                                  ? "bg-blue-500/10 text-blue-600"
                                  : "bg-warning/10 text-warning-strong"
                              )}
                            >
                              {(emp.status || "active") === "active" ? "Ativo" : emp.status === "vacation" ? "Férias" : "Afastado"}
                            </Badge>
                          </td>

                          <td className="py-3 px-4 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenEdit(emp)}
                              className="h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                            >
                              <Edit3 className="size-3.5 text-primary" />
                              <span>Ficha 360°</span>
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="p-10 rounded-2xl border border-dashed border-border/80 text-center space-y-2 bg-muted/5">
              <Users className="size-8 text-muted-foreground/50 mx-auto" />
              <p className="text-xs font-semibold text-foreground">
                Nenhum colaborador encontrado com os filtros selecionados.
              </p>
              <p className="text-xs text-muted-foreground">
                Tente ajustar os termos de busca ou clique em &quot;Admitir Colaborador&quot; para cadastrar.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ABA 3: SETORES & DEPARTAMENTOS */}
      {activeTab === "setores" && (
        <DepartmentManagerPanel
          departments={departments}
          onRefresh={() => {
            void refetchDepartments();
          }}
          storeId={loaderData.store?.id}
        />
      )}

      {/* Modal Ficha 360° do Colaborador */}
      <EmployeeFullProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        employee={selectedEmployee}
        departments={departments}
        onSaved={handleRefreshAll}
      />
    </div>
  );
}
