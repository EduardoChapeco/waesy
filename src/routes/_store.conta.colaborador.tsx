import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, MapPin, FileText, Send, CheckCircle2, Calendar, CreditCard, Briefcase, Download, AlertCircle, HelpCircle, Camera } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  recordTimeClock,
  listEmployeeTimeEntries,
  listEmployeePayslips,
  listMyEmployeeRequests,
  listMyCommissions,
  acknowledgePayslip,
  createEmployeeRequest,
  getMyEmployeeRecord,
} from "@/services/hr.functions";
import { getRevenueGoalsAndForecast } from "@/services/revenue-goals.functions";
import { EmployeeCommercialProfilePanel } from "@/components/tourism/EmployeeCommercialProfilePanel";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { formatDateTime, formatTimeOnly } from "@/lib/datetime";
import { EmployeeDocumentsPanel } from "@/components/employee/employee-documents-panel";
import { SavedSignatureSettingsCard } from "@/components/contracts/saved-signature-settings";

export const Route = createFileRoute("/_store/conta/colaborador")({
  head: () => ({ meta: [{ title: "Espaço do Colaborador | Waesy Hub" }] }),
  loader: async () => {
    try {
      const employee = await getMyEmployeeRecord().catch(() => null);
      return { employee: employee || null };
    } catch (err) {
      console.error("[loader:_store.conta.colaborador] Unhandled error:", err);
      return { employee: null };
    }
  },
  component: ColaboradorPortalPage,
});

function ColaboradorPortalPage() {
  const data = Route.useLoaderData();
  const employee = data?.employee || null;
  const [activeTab, setActiveTab] = useState("ponto");
  const [currentTime, setCurrentTime] = useState(new Date());
  const [requestType, setRequestType] = useState("salary_advance");
  const [requestTitle, setRequestTitle] = useState("");
  const [requestDesc, setRequestDesc] = useState("");
  const [requestAmount, setRequestAmount] = useState("");
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lng: number } | null>(null);

  const queryClient = useQueryClient();
  const employeeId = employee?.hasHrRecord === false ? null : employee?.id || null;

  const { data: timeEntries = [] } = useQuery({
    queryKey: ["my-time-entries", employeeId],
    queryFn: () => listEmployeeTimeEntries({ data: { employeeId: employeeId! } }),
    enabled: Boolean(employeeId),
  });

  const { data: payslips = [] } = useQuery({
    queryKey: ["my-payslips", employeeId],
    queryFn: () => listEmployeePayslips({ data: { employeeId: employeeId! } }),
    enabled: Boolean(employeeId),
  });

  const { data: myRequests = [] } = useQuery({
    queryKey: ["my-employee-requests", employeeId],
    queryFn: () => listMyEmployeeRequests({ data: { employeeId: employeeId! } }),
    enabled: Boolean(employeeId),
  });

  const [competenceMonth] = useState<string>(
    `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, "0")}`,
  );

  const { data: myCommissionsData } = useQuery({
    queryKey: ["my-internal-commissions", competenceMonth],
    queryFn: () => listMyCommissions({ data: { competenceMonth, limit: 100 } }),
    enabled: activeTab === "comissoes",
  });

  const [goalYear, goalMonth] = competenceMonth.split("-").map((n) => parseInt(n, 10));
  const { data: myGoalsData } = useQuery({
    queryKey: ["my-goals-portal", employeeId, competenceMonth],
    queryFn: () =>
      getRevenueGoalsAndForecast({
        data: { year: goalYear || undefined, month: goalMonth || undefined },
      }),
    enabled: activeTab === "comissoes",
  });

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((pos) => {
        setGeoCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      });
    }
    return () => clearInterval(timer);
  }, []);

  const clockMutation = useMutation({
    mutationFn: (entryType: string) =>
      recordTimeClock({
        data: {
          employeeId,
          entryType: entryType as any,
          source: "mobile_pwa",
          geolocation: geoCoords ? { latitude: geoCoords.lat, longitude: geoCoords.lng } : undefined,
        },
      }),
    onSuccess: (_, entryType) => {
      toast.success(`Batida de ponto (${entryType}) registrada com sucesso!`);
      queryClient.invalidateQueries({ queryKey: ["my-time-entries"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Erro ao registrar ponto.");
    },
  });

  const requestMutation = useMutation({
    mutationFn: () =>
      createEmployeeRequest({
        data: {
          employeeId,
          requestType: requestType as any,
          title: requestTitle,
          description: requestDesc,
          amountCents: requestAmount ? (parseReaisToCents(requestAmount) ?? undefined) : undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Solicitação enviada para o gestor com sucesso!");
      setRequestTitle("");
      setRequestDesc("");
      setRequestAmount("");
      queryClient.invalidateQueries({ queryKey: ["my-employee-requests"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Erro ao enviar solicitação.");
    },
  });

  const acknowledgeMutation = useMutation({
    mutationFn: (payslipId: string) =>
      acknowledgePayslip({ data: { payslipId } }),
    onSuccess: () => {
      toast.success("Recebimento de holerite confirmado digitalmente!");
      queryClient.invalidateQueries({ queryKey: ["my-payslips"] });
    },
  });

  const storeName = employee?.stores?.name || "Empresa Parceira";
  const employeeName = employee?.full_name || "Colaborador";
  const employeeRole = employee?.job_title || "Membro de Equipe";
  const initials =
    employeeName
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((s: string) => s[0]?.toUpperCase())
      .join("") || "CL";

  return (
    <div className="min-h-dvh bg-background text-foreground pb-20">
      {/* Header Fosco Matte */}
      <div className="sticky top-0 z-30 bg-background border-b border-border px-4 sm:px-6 py-3 sm:py-4">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold text-sm shrink-0">
              {initials}
            </div>
            <div>
              <h1 className="font-bold text-base leading-tight">{employeeName}</h1>
              <p className="text-xs text-muted-foreground">{employeeRole} • {storeName}</p>
            </div>
          </div>

          {/* Navegação por Abas com Touch Targets de 44px */}
          <div className="flex gap-1 bg-muted p-1 rounded-lg border border-border w-full sm:w-auto overflow-x-auto scroll-area-carousel no-scrollbar">
            <button
              onClick={() => setActiveTab("ponto")}
              className={`min-h-11 px-4 rounded-lg text-xs font-semibold transition-colors duration-200 shrink-0 focus-visible:ring-2 focus-visible:ring-primary ${
                activeTab === "ponto" ? "bg-card text-foreground " : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Ponto Digital
            </button>
            <button
              onClick={() => setActiveTab("holerites")}
              className={`min-h-11 px-4 rounded-lg text-xs font-semibold transition-colors duration-200 shrink-0 focus-visible:ring-2 focus-visible:ring-primary ${
                activeTab === "holerites" ? "bg-card text-foreground " : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Holerites
            </button>
            <button
              onClick={() => setActiveTab("solicitacoes")}
              className={`min-h-11 px-4 rounded-lg text-xs font-semibold transition-colors duration-200 shrink-0 focus-visible:ring-2 focus-visible:ring-primary ${
                activeTab === "solicitacoes" ? "bg-card text-foreground " : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Vales e Férias
            </button>
            <button onClick={() => setActiveTab("documentos")} className={`min-h-11 px-4 rounded-lg text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-primary ${activeTab === "documentos" ? "bg-card text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              Documentos & Políticas
            </button>
            <button
              onClick={() => setActiveTab("comissoes")}
              className={`min-h-11 px-4 rounded-lg text-xs font-semibold shrink-0 focus-visible:ring-2 focus-visible:ring-primary ${
                activeTab === "comissoes" ? "bg-card text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Vendas & Comissões
            </button>
          </div>
        </div>
      </div>

      {!employeeId && (
        <div className="max-w-4xl mx-auto px-0 sm:px-4 md:px-0 pt-4">
          <div className="rounded-lg border border-border/80 bg-muted/30 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                {employee?.recordKind === "workspace_member"
                  ? "Perfil de Equipe Ativo (Sem Ficha de RH/CLT)"
                  : "Vínculo em Aberto ou em Homologação"}
              </p>
              <p className="text-xs text-muted-foreground">
                Você já pode acessar seus apps operacionais e extrato de comissões. Para bater ponto, solicitar vales e assinar holerites, peça ao gestor para cadastrar sua ficha em Equipe/RH.
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="rounded-lg h-11 min-h-11 text-xs shrink-0">
              <Link to="/conta">Voltar para Conta</Link>
            </Button>
          </div>
        </div>
      )}

      <div className="max-w-4xl mx-auto px-0 sm:px-4 md:px-0 pt-4 sm:pt-6 space-y-6">
        {/* Atalhos Rápidos dos Apps Operacionais do Turno */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link
            to={"/profissional" as any}
            className="rounded-xl border border-border/70 bg-card p-4 flex items-center justify-between gap-3 hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate">App Profissional</p>
              <p className="text-xs text-muted-foreground truncate">Salão, clínicas e comandas</p>
            </div>
            <Briefcase className="size-4 text-primary shrink-0" aria-hidden="true" />
          </Link>
          <Link
            to={"/garcom" as any}
            className="rounded-xl border border-border/70 bg-card p-4 flex items-center justify-between gap-3 hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate">App do Garçom</p>
              <p className="text-xs text-muted-foreground truncate">Mesas e envio para KDS</p>
            </div>
            <Calendar className="size-4 text-primary shrink-0" aria-hidden="true" />
          </Link>
          <Link
            to="/conta/entregador"
            className="rounded-xl border border-border/70 bg-card p-4 flex items-center justify-between gap-3 hover:border-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate">App Entregador</p>
              <p className="text-xs text-muted-foreground truncate">Waesy Go, entregas e ganhos</p>
            </div>
            <CreditCard className="size-4 text-primary shrink-0" aria-hidden="true" />
          </Link>
        </div>

 {activeTab === "ponto" && (
 <div className="space-y-6">
 {/* Relógio Digital */}
 <div className="bg-card border border-border rounded-lg p-6 sm:p-8 text-center relative overflow-hidden">
 <div className="absolute top-4 right-4 flex items-center gap-2 text-xs text-foreground bg-muted px-3 py-1 rounded-full border border-border">
 <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> GPS Ativo
 </div>

 <div className="font-mono text-4xl sm:text-6xl font-black tracking-tight text-foreground pt-6 sm:pt-0">
 {currentTime.toLocaleTimeString("pt-BR")}
 </div>
 <p className="text-sm text-muted-foreground mt-2 capitalize">
 {currentTime.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
 </p>

 {/* Grid de Botões de Batida de Ponto com 44px+ touch target */}
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-8">
 <Button
 onClick={() => clockMutation.mutate("clock_in")}
 disabled={!employeeId || clockMutation.isPending}
 className="h-14 min-h-14 rounded-lg font-bold flex flex-col gap-1 focus-visible:ring-2"
 >
 <span>Entrada</span>
 <span className="text-2xs opacity-80 font-normal">Início da jornada</span>
 </Button>
 <Button
 onClick={() => clockMutation.mutate("lunch_out")}
 disabled={!employeeId || clockMutation.isPending}
 variant="outline"
 className="h-14 min-h-14 rounded-lg border-border font-bold flex flex-col gap-1 focus-visible:ring-2"
 >
 <span>Saída Almoço</span>
 <span className="text-2xs text-muted-foreground font-normal">Pausa refeição</span>
 </Button>
 <Button
 onClick={() => clockMutation.mutate("lunch_in")}
 disabled={!employeeId || clockMutation.isPending}
 variant="outline"
 className="h-14 min-h-14 rounded-lg border-border font-bold flex flex-col gap-1 focus-visible:ring-2"
 >
 <span>Volta Almoço</span>
 <span className="text-2xs text-muted-foreground font-normal">Retorno da pausa</span>
 </Button>
 <Button
 onClick={() => clockMutation.mutate("clock_out")}
 disabled={!employeeId || clockMutation.isPending}
 variant="destructive"
 className="h-14 min-h-14 rounded-lg font-bold flex flex-col gap-1 focus-visible:ring-2"
 >
 <span>Saída</span>
 <span className="text-2xs opacity-80 font-normal">Fim do expediente</span>
 </Button>
 </div>
 </div>

 {/* Resumo rápido do ponto */}
 <div className="grid grid-cols-2 gap-3">
   <div className="rounded-xl border border-border bg-card p-4 space-y-1">
     <span className="text-xs text-muted-foreground block">Batidas registradas</span>
     <span className="text-2xl font-bold font-mono tabular-nums text-foreground">{timeEntries.length}</span>
   </div>
   <div className="rounded-xl border border-border bg-card p-4 space-y-1">
     <span className="text-xs text-muted-foreground block">Solicitações abertas</span>
     <span className="text-2xl font-bold font-mono tabular-nums text-primary">
       {(myRequests as any[]).filter((r) => r.status === "pending" || r.status === "under_review").length}
     </span>
   </div>
 </div>

 {/* Histórico Recente de Marcações */}
 <div className="bg-card rounded-lg border border-border p-6">
 <h3 className="font-bold text-sm text-foreground mb-4 flex items-center gap-2">
 <Clock className="h-4 w-4 text-primary" aria-hidden="true" /> Batidas Recentes
 </h3>
 <div className="space-y-2">
 {timeEntries.length === 0 ? (
 <p className="text-xs text-muted-foreground py-4 text-center">
 Nenhuma marcação registrada até o momento.
 </p>
 ) : (
 timeEntries.slice(0, 10).map((entry: any) => (
 <div key={entry.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border">
 <div className="flex items-center gap-3">
 <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
 <span className="text-xs font-semibold capitalize">{String(entry.entry_type || "").replace("_", " ")}</span>
 </div>
 <span className="font-mono text-xs text-foreground font-bold">
 {formatDateTime(entry.recorded_at)}
 </span>
 </div>
 ))
 )}
 </div>
 </div>
 </div>
 )}

 {activeTab === "holerites" && (
 <div className="space-y-4">
 <h3 className="font-bold text-base text-foreground">Meus Holerites e Demonstrativos de Pagamento</h3>
 {payslips.length === 0 ? (
 <div className="bg-card p-12 text-center rounded-lg border border-border text-muted-foreground text-sm">
 Nenhum holerite emitido até o momento.
 </div>
 ) : (
 payslips.map((slip: any) => (
 <div key={slip.id} className="bg-card p-5 rounded-lg border border-border flex items-center justify-between gap-4">
 <div className="flex items-center gap-3">
 <FileText className="h-8 w-8 text-primary shrink-0" />
 <div>
 <div className="font-bold text-sm text-foreground">Competência {slip.reference_period}</div>
 <div className="text-xs text-muted-foreground">
 Líquido: {(slip.net_salary_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
 </div>
 </div>
 </div>

 <div className="flex items-center gap-2">
 {slip.status !== "acknowledged" ? (
 <Button
 size="sm"
 onClick={() => acknowledgeMutation.mutate(slip.id)}
 className="rounded-lg min-h-11 text-xs font-semibold"
 >
 Assinar Recebimento
 </Button>
 ) : (
 <Badge variant="secondary" className="text-xs py-1 px-3 rounded-lg">
 Assinado Digitalmente
 </Badge>
 )}
 {slip.pdf_document_url && (
 <Button variant="outline" size="sm" asChild className="rounded-lg min-h-11 min-w-11">
 <a href={slip.pdf_document_url} target="_blank" rel="noopener noreferrer">
 <Download className="h-4 w-4" />
 </a>
 </Button>
 )}
 </div>
 </div>
 ))
 )}
 </div>
 )}

 {activeTab === "solicitacoes" && (
 <div className="space-y-6">
 <div className="bg-card p-6 rounded-lg border border-border space-y-4">
 <h3 className="font-bold text-base text-foreground">Solicitar Vale, Adiantamento, Ajuste ou Férias</h3>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
 <div className="space-y-2">
 <label className="text-xs font-semibold text-muted-foreground">Tipo de Pedido</label>
 <Select value={requestType} onValueChange={setRequestType}>
   <SelectTrigger className="w-full h-11 min-h-11 rounded-lg text-sm focus-visible:ring-2" aria-label="Tipo de pedido">
     <SelectValue />
   </SelectTrigger>
   <SelectContent>
     <SelectItem value="salary_advance">Adiantamento Salarial / Vale</SelectItem>
     <SelectItem value="time_adjustment">Ajuste de Ponto</SelectItem>
     <SelectItem value="vacation">Agendamento de Férias</SelectItem>
     <SelectItem value="leave_absence">Atestado Médico / Licença</SelectItem>
     <SelectItem value="reimbursement">Reembolso de Despesa</SelectItem>
   </SelectContent>
 </Select>
 </div>

 <div className="space-y-2">
 <label className="text-xs font-semibold text-muted-foreground">Valor Estimado (R$)</label>
 <Input
 placeholder="0,00"
 value={requestAmount}
 onChange={(e) => setRequestAmount(e.target.value)}
 className="h-11 min-h-11 rounded-lg"
 />
 </div>
 </div>

 <div className="space-y-2">
 <label className="text-xs font-semibold text-muted-foreground">Título Resumido</label>
 <Input
 placeholder="Ex: Adiantamento para despesa emergencial"
 value={requestTitle}
 onChange={(e) => setRequestTitle(e.target.value)}
 className="h-11 min-h-11 rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <label className="text-xs font-semibold text-muted-foreground">Justificativa Detalhada</label>
 <Textarea
 placeholder="Descreva a razão do pedido para análise do RH..."
 value={requestDesc}
 onChange={(e) => setRequestDesc(e.target.value)}
 className="min-h-24 rounded-lg text-sm"
 />
 </div>

 <Button
 onClick={() => requestMutation.mutate()}
 disabled={!employeeId || !requestTitle.trim() || !requestDesc.trim() || requestMutation.isPending}
 className="w-full h-11 min-h-11 rounded-lg font-bold focus-visible:ring-2"
 >
 <Send className="h-4 w-4 mr-2" aria-hidden="true" /> Enviar Solicitação ao RH
 </Button>
 </div>

 {/* Histórico: Minhas Solicitações */}
 <div className="bg-card p-6 rounded-lg border border-border space-y-3">
   <h3 className="font-bold text-sm text-foreground">Minhas Solicitações</h3>
   {(myRequests as any[]).length === 0 ? (
     <p className="text-xs text-muted-foreground py-4 text-center">
       Nenhuma solicitação enviada até o momento.
     </p>
   ) : (
     <div className="divide-y divide-border/50">
       {(myRequests as any[]).map((req: any) => (
         <div key={req.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
           <div className="min-w-0 space-y-1">
             <div className="flex items-center gap-2 flex-wrap">
               <span className="font-bold text-foreground truncate">{req.title}</span>
               <Badge
                 variant={
                   req.status === "approved"
                     ? "default"
                     : req.status === "rejected"
                       ? "destructive"
                       : "secondary"
                 }
                 className="text-2xs"
               >
                 {req.status === "approved"
                   ? "Aprovada"
                   : req.status === "rejected"
                     ? "Recusada"
                     : req.status === "under_review"
                       ? "Em Análise"
                       : "Pendente"}
               </Badge>
             </div>
             <p className="text-muted-foreground">{formatDateTime(req.created_at)}</p>
             {req.reviewer_notes && (
               <p className="text-foreground">Retorno RH: {req.reviewer_notes}</p>
             )}
           </div>
           {req.amount_cents != null && req.amount_cents > 0 && (
             <span className="font-mono font-bold text-foreground shrink-0">
               {formatMoney(Number(req.amount_cents))}
             </span>
           )}
         </div>
       ))}
     </div>
   )}
 </div>
 </div>
        )}

        {activeTab === "documentos" && (
          <div className="space-y-6">
            <SavedSignatureSettingsCard
              title="Minha Assinatura para Contratos e Recibos"
              description="Cadastre sua assinatura e rubrica uma única vez para assinar contratos, recibos e políticas internas em 1 toque."
            />
            <div className="bg-card rounded-lg border border-border p-4">
              <EmployeeDocumentsPanel
                employeeId={employeeId}
                storeId={employee?.store_id}
              />
            </div>
          </div>
        )}

        {activeTab === "comissoes" && (
          <div className="space-y-6">
            {myGoalsData && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-card border border-border rounded-lg p-4 space-y-1">
                  <span className="text-xs text-muted-foreground block">Minha Meta Individual</span>
                  <span className="text-lg font-bold tabular-nums text-foreground">
                    {myGoalsData.monthly_goal_cents > 0
                      ? formatMoney(myGoalsData.monthly_goal_cents)
                      : "Sem meta"}
                  </span>
                  <span className="text-xs text-muted-foreground block">
                    {myGoalsData.monthly_goal_cents > 0
                      ? `${myGoalsData.percent_achieved}% atingido`
                      : "Definida pela gestão"}
                  </span>
                </div>
                <div className="bg-card border border-border rounded-lg p-4 space-y-1">
                  <span className="text-xs text-muted-foreground block">Previsão do Mês</span>
                  <span className="text-lg font-bold tabular-nums text-primary">
                    {formatMoney(myGoalsData.projected_closing_cents || 0)}
                  </span>
                  <span className="text-xs text-muted-foreground block">
                    {myGoalsData.projected_percent || 0}% estimado
                  </span>
                </div>
                <div className="bg-card border border-border rounded-lg p-4 space-y-1">
                  <span className="text-xs text-muted-foreground block">Ritmo Diário</span>
                  <span className="text-lg font-bold tabular-nums text-foreground">
                    {formatMoney(myGoalsData.daily_run_rate_cents || 0)}
                  </span>
                  <span className="text-xs text-muted-foreground block">
                    Necessário: {formatMoney(myGoalsData.required_daily_run_rate_cents || 0)}
                  </span>
                </div>
                <div className="bg-card border border-border rounded-lg p-4 space-y-1">
                  <span className="text-xs text-muted-foreground block">Ticket Médio</span>
                  <span className="text-lg font-bold tabular-nums text-foreground">
                    {formatMoney(myGoalsData.average_ticket_cents || 0)}
                  </span>
                  <span className="text-xs text-muted-foreground block">
                    {myGoalsData.orders_count || 0} venda(s)
                  </span>
                </div>
              </div>
            )}

            {/* Extrato Real de Comissões (`public.commissions`) */}
            <div className="bg-card border border-border rounded-lg p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-foreground">Extrato de Comissões ({competenceMonth})</h3>
                <Badge variant="outline" className="text-2xs font-mono">
                  {(myCommissionsData?.summary?.totalCount || 0)} lançamento(s)
                </Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="rounded-lg bg-muted/40 p-3 space-y-1">
                  <span className="text-2xs text-muted-foreground block">Pendente</span>
                  <span className="text-sm font-bold font-mono text-foreground">
                    {formatMoney(myCommissionsData?.summary?.pendingCents || 0)}
                  </span>
                </div>
                <div className="rounded-lg bg-muted/40 p-3 space-y-1">
                  <span className="text-2xs text-muted-foreground block">Disponível</span>
                  <span className="text-sm font-bold font-mono text-primary">
                    {formatMoney(myCommissionsData?.summary?.availableCents || 0)}
                  </span>
                </div>
                <div className="rounded-lg bg-muted/40 p-3 space-y-1">
                  <span className="text-2xs text-muted-foreground block">Pago</span>
                  <span className="text-sm font-bold font-mono text-foreground">
                    {formatMoney(myCommissionsData?.summary?.paidCents || 0)}
                  </span>
                </div>
              </div>
              {(myCommissionsData?.items || []).length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center">
                  Nenhuma comissão interna lançada nesta competência.
                </p>
              ) : (
                <div className="divide-y divide-border/50">
                  {(myCommissionsData?.items || []).map((c: any) => (
                    <div key={c.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground truncate">
                          {c.metadata?.service_title ||
                            (c.source_type === "booking"
                              ? "Comanda / Atendimento"
                              : c.source_type === "service_order"
                                ? "Ordem de Serviço"
                                : c.source_type === "pdv"
                                  ? "Venda PDV"
                                  : "Pedido")}
                        </p>
                        <p className="text-2xs text-muted-foreground">{formatDateTime(c.created_at)}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono font-bold text-foreground block">
                          {formatMoney(Number(c.commission_amount_cents ?? c.amount_cents ?? 0))}
                        </span>
                        <span className="text-2xs text-muted-foreground uppercase">{c.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-card border border-border rounded-lg p-4 sm:p-5">
              <EmployeeCommercialProfilePanel
                employeeId={employeeId || undefined}
                profileId={(employee as any)?.profile_id || undefined}
                competenceMonth={competenceMonth}
              />
            </div>
          </div>
        )}
 </div>
 </div>
 );
}
