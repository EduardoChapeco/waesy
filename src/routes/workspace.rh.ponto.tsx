import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, MapPin, ShieldCheck, UserCheck, AlertCircle, CheckCircle2, Edit3, Search, Users, TrendingUp, SlidersHorizontal, FileText, Printer, Calendar, Wallet, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { listEmployeeTimeEntries, adjustTimeEntry, listStoreEmployees, type StoreEmployeeDTO } from "@/services/hr.functions";
import { formatDateTime, formatTimeOnly } from "@/lib/datetime";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { WorkspaceDashboardSheet } from "@/components/workspace/workspace-dashboard-sheet";
import { PageHeader } from "@/components/commerce/page-header";
import { MonthlyTimecardSheetModal } from "@/components/hr/monthly-timecard-sheet-modal";
import { MedicalCertificateModal } from "@/components/hr/medical-certificate-modal";
import { HrSubmoduleNavigation } from "@/components/hr/HrSubmoduleNavigation";

export const Route = createFileRoute("/workspace/rh/ponto")({
  head: () => ({ meta: [{ title: "Espelho de Ponto Eletrônico | Gestão RH Waesy" }] }),
  component: WorkspaceRHPontoPage,
});

function WorkspaceRHPontoPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedEntry, setSelectedEntry] = useState<any | null>(null);
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [searchEmployee, setSearchEmployee] = useState("");
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isTimecardSheetOpen, setIsTimecardSheetOpen] = useState(false);
  const [isMedicalModalOpen, setIsMedicalModalOpen] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState("2026-11");

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["employee-time-entries"],
    queryFn: () => listEmployeeTimeEntries({ data: {} }),
  });

  const { data: employees = [] } = useQuery<StoreEmployeeDTO[]>({
    queryKey: ["store-employees"],
    queryFn: () => listStoreEmployees(),
  });

  const adjustMutation = useMutation({
    mutationFn: (data: { entryId: string; reason: string }) =>
      adjustTimeEntry({ data }),
    onSuccess: () => {
      toast.success("Ponto ajustado com sucesso!");
      queryClient.invalidateQueries({ queryKey: ["employee-time-entries"] });
      setSelectedEntry(null);
      setAdjustmentReason("");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Erro ao ajustar registro de ponto.");
    },
  });

  const filteredEntries = useMemo(() => {
    return entries.filter((entry: any) => {
      if (filterType !== "all" && entry.entry_type !== filterType) return false;
      if (searchEmployee) {
        const name = entry.employee?.full_name?.toLowerCase() || "";
        if (!name.includes(searchEmployee.toLowerCase())) return false;
      }
      return true;
    });
  }, [entries, filterType, searchEmployee]);

  const stats = useMemo(() => {
    const total = entries.length;
    const verified = entries.filter((e: any) => e.status === "verified").length;
    const adjusted = entries.filter((e: any) => e.status === "adjusted").length;
    const uniqueEmployees = new Set(entries.map((e: any) => e.employee_id || e.employee?.full_name)).size;
    return { total, verified, adjusted, uniqueEmployees };
  }, [entries]);

  const ENTRY_TYPE_LABELS: Record<string, { label: string; color: string }> = {
    clock_in: { label: "Entrada", color: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" },
    lunch_out: { label: "Saída Almoço", color: "bg-warning/10 text-warning-strong border-warning/20" },
    lunch_in: { label: "Volta Almoço", color: "bg-blue-500/10 text-blue-500 border-blue-500/20" },
    clock_out: { label: "Saída", color: "bg-purple-500/10 text-purple-500 border-purple-500/20" },
    overtime_in: { label: "Início H. Extra", color: "bg-orange-500/10 text-orange-500 border-orange-500/20" },
    overtime_out: { label: "Fim H. Extra", color: "bg-rose-500/10 text-rose-500 border-rose-500/20" },
  };

  return (
    <div className="w-full space-y-6 pb-16">
      {/* ── Navegação de Submódulos de RH ── */}
      <HrSubmoduleNavigation
        activeModule="ponto"
        totalEmployees={employees.length}
      />

      {/* ── Cabeçalho Unificado ── */}
      <PageHeader
        title="Ponto Eletrônico"
        description="Registros de jornada, geolocalização e espelho mensal conforme Portaria MTE 671/2021."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-xl font-semibold text-xs gap-2 cursor-pointer border-border/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Link to="/workspace/rh/folha">
                <Wallet className="size-3.5 text-primary" />
                <span>Folha de Pagamento</span>
              </Link>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsMedicalModalOpen(true)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-xl font-semibold text-xs gap-2 cursor-pointer border-border/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Stethoscope className="size-3.5 text-primary" />
              <span>+ Atestado Médico</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => setIsTimecardSheetOpen(true)}
              className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-xl font-bold text-xs gap-2 cursor-pointer bg-primary text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Printer className="size-3.5" />
              <span>Emitir Espelho Mensal (PDF)</span>
            </Button>
          </div>
        }
      />

      {/* ── KPIs de Assiduidade ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl border border-border/70 bg-card flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">Total de Batidas</span>
            <span className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Clock className="size-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight tabular-nums">
            {stats.total}
          </div>
          <p className="text-xs text-muted-foreground">Registros auditados no espelho</p>
        </div>

        <div className="p-5 rounded-2xl border border-border/70 bg-card flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">Colaboradores</span>
            <span className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Users className="size-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight tabular-nums">
            {stats.uniqueEmployees}
          </div>
          <p className="text-xs text-muted-foreground">Com registros no período</p>
        </div>

        <div className="p-5 rounded-2xl border border-border/70 bg-card flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">Verificadas</span>
            <span className="size-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="size-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-emerald-600 tracking-tight tabular-nums">
            {stats.verified}
          </div>
          <p className="text-xs text-muted-foreground">Auditadas e conformes</p>
        </div>

        <div className="p-5 rounded-2xl border border-border/70 bg-card flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-bold uppercase tracking-wider">Ajustes Manuais</span>
            <span className="size-8 rounded-xl bg-warning/10 text-warning flex items-center justify-center shrink-0">
              <AlertCircle className="size-4" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight tabular-nums">
            {stats.adjusted}
          </div>
          <p className="text-xs text-muted-foreground">Solicitações de alteração</p>
        </div>
      </div>

      {/* ── 1. Barra Canônica de Operação Silenciosa ── */}
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "all", label: "Todas Batidas", icon: Clock, count: entries.length },
          { id: "clock_in", label: "Entrada", icon: UserCheck, count: entries.filter((e: any) => e.entry_type === "clock_in").length },
          { id: "lunch_out", label: "Almoço", icon: Clock, count: entries.filter((e: any) => e.entry_type === "lunch_out").length },
          { id: "clock_out", label: "Saída", icon: ShieldCheck, count: entries.filter((e: any) => e.entry_type === "clock_out").length },
        ]}
        activeTab={filterType}
        onTabChange={(id) => setFilterType(id)}
        searchQuery={searchEmployee}
        onSearchChange={setSearchEmployee}
        searchPlaceholder="Buscar por colaborador ou matrícula..."
        onMetricsClick={() => setIsDashboardOpen(true)}
        primaryAction={{ label: "Auditoria de Compliance", onClick: () => navigate({ to: "/workspace/rh/compliance" }) }}
      />

      {/* ── Dashboard Drawer Sob Demanda ── */}
      <WorkspaceDashboardSheet
        isOpen={isDashboardOpen}
        onClose={() => setIsDashboardOpen(false)}
        title="Ponto Eletrônico"
        description="Métricas em tempo real de assiduidade, conformidade geolocalizada e ajustes."
        metrics={[
          {
            label: "Total de Batidas",
            value: stats.total,
            description: "Registros auditados no espelho",
            icon: Clock,
          },
          {
            label: "Colaboradores Ativos",
            value: stats.uniqueEmployees,
            description: "Com registros no período",
            icon: Users,
          },
          {
            label: "Batidas Verificadas",
            value: stats.verified,
            description: "Auditadas e conformes",
            icon: CheckCircle2,
          },
          {
            label: "Ajustes Manuais",
            value: stats.adjusted,
            description: "Solicitações de alteração",
            icon: AlertCircle,
          },
        ]}
      />

      {/* Layer 2: Registros com Bifurcação Mobile (WhatsApp List) vs Desktop (Tabela) */}
      <div className="bg-card rounded-2xl border border-border/70 overflow-hidden">
        {/* Mobile View: WhatsApp List Edge-to-Edge */}
        <div className="sm:hidden divide-y divide-border/40">
          {isLoading ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Carregando espelho de ponto...
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground px-4">
              Nenhum registro de ponto encontrado para os filtros selecionados.
            </div>
          ) : (
            filteredEntries.map((entry: any) => {
              const typeInfo = ENTRY_TYPE_LABELS[entry.entry_type] || {
                label: entry.entry_type,
                color: "bg-muted text-foreground border-border",
              };
              return (
                <div key={entry.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                        {entry.employee?.full_name?.slice(0, 2).toUpperCase() || "RH"}
                      </div>
                      <div>
                        <div className="text-foreground font-semibold text-sm leading-tight">
                          {entry.employee?.full_name || "Colaborador"}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {entry.employee?.job_title || "Cargo não informado"}
                        </div>
                      </div>
                    </div>
                    <Badge variant="outline" className={`rounded-lg px-2 py-1 text-xs font-semibold border shrink-0 ${typeInfo.color}`}>
                      {typeInfo.label}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground pt-1">
                    <div className="flex items-center gap-2 font-mono text-foreground font-medium">
                      <Clock className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span>{formatDateTime(entry.recorded_at)}</span>
                    </div>
                    <Badge variant="secondary" className="text-xs rounded-lg">
                      {entry.status === "verified" ? "Verificado" : entry.status === "adjusted" ? "Ajustado" : entry.status}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/30">
                    <div className="flex items-center gap-1 text-xs text-muted-foreground truncate max-w-52">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span className="truncate">{entry.geolocation?.address || entry.ip_address || "Terminal Verificado"}</span>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedEntry(entry)}
                      className="min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 shrink-0"
                    >
                      <Edit3 className="h-4 w-4" /> Ajustar
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop View: Tabela Corporativa Densa */}
        <div className="hidden sm:block overflow-x-auto scroll-area-carousel no-scrollbar">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/40 text-muted-foreground font-semibold border-b border-border">
              <tr>
                <th className="py-4 px-4">Colaborador</th>
                <th className="py-4 px-4">Tipo de Batida</th>
                <th className="py-4 px-4">Data e Horário</th>
                <th className="py-4 px-4">Geolocalização / IP</th>
                <th className="py-4 px-4">Origem</th>
                <th className="py-4 px-4">Status</th>
                <th className="py-4 px-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    Carregando espelho de ponto...
                  </td>
                </tr>
              ) : filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    Nenhum registro de ponto encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry: any) => {
                  const typeInfo = ENTRY_TYPE_LABELS[entry.entry_type] || {
                    label: entry.entry_type,
                    color: "bg-muted text-foreground border-border",
                  };
                  return (
                    <tr key={entry.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-4 px-4 font-medium">
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                            {entry.employee?.full_name?.slice(0, 2).toUpperCase() || "RH"}
                          </div>
                          <div>
                            <div className="text-foreground font-semibold">{entry.employee?.full_name || "Colaborador"}</div>
                            <div className="text-xs text-muted-foreground">{entry.employee?.job_title || "Cargo não informado"}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <Badge variant="outline" className={`rounded-lg px-3 py-1 text-xs border ${typeInfo.color}`}>
                          {typeInfo.label}
                        </Badge>
                      </td>
                      <td className="py-4 px-4">
                        <div className="font-mono text-xs">{formatDateTime(entry.recorded_at)}</div>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span>{entry.geolocation?.address || entry.ip_address || "Terminal Verificado"}</span>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <span className="text-xs text-muted-foreground capitalize">{entry.source?.replace("_", " ") || "web"}</span>
                      </td>
                      <td className="py-4 px-4">
                        <Badge variant="secondary" className="text-xs rounded-lg">
                          {entry.status === "verified" ? "Verificado" : entry.status === "adjusted" ? "Ajustado" : entry.status}
                        </Badge>
                      </td>
                      <td className="py-4 px-4 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedEntry(entry)}
                          className="h-11 min-h-11 min-w-11 px-3 rounded-lg text-xs cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Edit3 className="h-4 w-4 mr-2" /> Ajustar
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Ajuste de Ponto */}
      <Dialog open={!!selectedEntry} onOpenChange={(open) => !open && setSelectedEntry(null)}>
        <DialogContent className="sm:max-w-md rounded-lg p-6 bg-card border border-border">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Ajustar Registro de Ponto</DialogTitle>
          </DialogHeader>

          {selectedEntry && (
            <div className="space-y-4 py-2">
              <div className="bg-muted/40 p-4 rounded-lg border border-border text-xs space-y-1">
                <div><strong>Colaborador:</strong> {selectedEntry.employee?.full_name}</div>
                <div><strong>Batida Atual:</strong> {formatDateTime(selectedEntry.recorded_at)} ({selectedEntry.entry_type})</div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">Justificativa do Ajuste (Obrigatória)</label>
                <Input
                  placeholder="Ex: Esquecimento de batida na saída para almoço / Falha de conexão"
                  value={adjustmentReason}
                  onChange={(e) => setAdjustmentReason(e.target.value)}
                  className="min-h-11 rounded-lg"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setSelectedEntry(null)} className="rounded-lg min-h-11">
              Cancelar
            </Button>
            <Button
              disabled={!adjustmentReason.trim() || adjustMutation.isPending}
              onClick={() => {
                if (selectedEntry) {
                  adjustMutation.mutate({ entryId: selectedEntry.id, reason: adjustmentReason });
                }
              }}
              className="rounded-lg min-h-11"
            >
              Confirmar Ajuste
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Espelho de Ponto Mensal Oficial em PDF */}
      <MonthlyTimecardSheetModal
        isOpen={isTimecardSheetOpen}
        onClose={() => setIsTimecardSheetOpen(false)}
        companyName="Empresa Cadastrada"
        companyCnpj="00.000.000/0001-00"
        employeeName={entries[0]?.employee?.full_name || "Colaborador"}
        employeeJobTitle={entries[0]?.employee?.job_title || "Operações"}
        referenceMonth={selectedPeriod}
        timeEntries={entries}
      />

      {/* Atestado Médico / Abono */}
      <MedicalCertificateModal
        isOpen={isMedicalModalOpen}
        onClose={() => setIsMedicalModalOpen(false)}
        employees={employees}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ["employee-time-entries"] });
        }}
      />
    </div>
  );
}
