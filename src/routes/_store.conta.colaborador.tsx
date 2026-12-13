import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, MapPin, FileText, Send, CheckCircle2, Calendar, CreditCard, Briefcase, Download, AlertCircle, HelpCircle, Camera } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { recordTimeClock, listEmployeeTimeEntries, listEmployeePayslips, acknowledgePayslip, createEmployeeRequest, getMyEmployeeRecord } from "@/services/hr.functions";
import { getMySalesAndCommissionsSummaryFn } from "@/services/travel-commissions-unified.functions";
import { formatMoney } from "@/lib/money";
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
  const employeeId = employee?.id;

  const { data: timeEntries = [] } = useQuery({
    queryKey: ["my-time-entries", employeeId],
    queryFn: () => listEmployeeTimeEntries({ data: { employeeId } }),
    enabled: !!employeeId,
  });

  const { data: payslips = [] } = useQuery({
    queryKey: ["my-payslips", employeeId],
    queryFn: () => listEmployeePayslips({ data: { employeeId } }),
    enabled: !!employeeId,
  });

  const { data: mySalesData } = useQuery({
    queryKey: ["my-sales-commissions-portal", employee?.profile_id || employeeId],
    queryFn: () => getMySalesAndCommissionsSummaryFn({ data: {} }),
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
          amountCents: requestAmount ? Math.round(parseFloat(requestAmount) * 100) : undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Solicitação enviada para o gestor com sucesso!");
      setRequestTitle("");
      setRequestDesc("");
      setRequestAmount("");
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

      {!employee && (
        <div className="max-w-4xl mx-auto px-0 sm:px-4 md:px-0 pt-4">
          <div className="rounded-lg border border-border/80 bg-muted/30 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">Vínculo em Aberto ou em Homologação</p>
              <p className="text-xs text-muted-foreground">
                Seu perfil ainda não está associado a uma folha de pagamento ativa. Solicite ao gestor da sua empresa para vincular seu perfil na equipe da loja.
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="rounded-lg min-h-11 sm:min-h-9 h-11 sm:h-10 text-xs shrink-0">
              <Link to="/conta">Voltar para Conta</Link>
            </Button>
          </div>
        </div>
      )}

      <div className="max-w-4xl mx-auto px-0 sm:px-4 md:px-0 pt-4 sm:pt-6 space-y-6">
 {activeTab === "ponto" && (
 <div className="space-y-6">
 {/* Relógio Digital Flutuante */}
 <div className="bg-card border border-border rounded-lg p-8 text-center relative overflow-hidden">
 <div className="absolute top-4 right-4 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950 px-3 py-1 rounded-full border border-emerald-300 dark:border-emerald-800">
 <MapPin className="h-3.5 w-3.5" /> GPS Ativo
 </div>

 <div className="font-mono text-5xl sm:text-6xl font-black tracking-tight text-foreground">
 {currentTime.toLocaleTimeString("pt-BR")}
 </div>
 <p className="text-sm text-muted-foreground mt-2 capitalize">
 {currentTime.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
 </p>

 {/* Grid de Botões de Batida de Ponto com 44px+ touch target */}
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-8">
 <Button
 onClick={() => clockMutation.mutate("clock_in")}
 disabled={clockMutation.isPending}
 className="min-h-13 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-foreground font-bold flex flex-col gap-1 shadow-xs shadow-emerald-600/20"
 >
 <span>Entrada</span>
 <span className="text-2xs opacity-80 font-normal">Início da jornada</span>
 </Button>
 <Button
 onClick={() => clockMutation.mutate("lunch_out")}
 disabled={clockMutation.isPending}
 variant="outline"
 className="min-h-13 rounded-lg border-border font-bold flex flex-col gap-1"
 >
 <span>Saída Almoço</span>
 <span className="text-2xs text-muted-foreground font-normal">Pausa refeição</span>
 </Button>
 <Button
 onClick={() => clockMutation.mutate("lunch_in")}
 disabled={clockMutation.isPending}
 variant="outline"
 className="min-h-13 rounded-lg border-border font-bold flex flex-col gap-1"
 >
 <span>Volta Almoço</span>
 <span className="text-2xs text-muted-foreground font-normal">Retorno da pausa</span>
 </Button>
 <Button
 onClick={() => clockMutation.mutate("clock_out")}
 disabled={clockMutation.isPending}
 className="min-h-13 rounded-lg bg-rose-600 hover:bg-rose-500 text-foreground font-bold flex flex-col gap-1 shadow-xs shadow-rose-600/20"
 >
 <span>Saída</span>
 <span className="text-2xs opacity-80 font-normal">Fim do expediente</span>
 </Button>
 </div>
 </div>

 {/* Histórico Recente de Marcações */}
 <div className="bg-card rounded-lg border border-border p-6 ">
 <h3 className="font-bold text-sm text-foreground mb-4 flex items-center gap-2">
 <Clock className="h-4 w-4 text-primary" /> Batidas Registradas Hoje
 </h3>
 <div className="space-y-2">
 {timeEntries.length === 0 ? (
 <p className="text-xs text-muted-foreground py-4 text-center">
 Nenhuma marcação registrada hoje até o momento.
 </p>
 ) : (
 timeEntries.slice(0, 5).map((entry: any) => (
 <div key={entry.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border">
 <div className="flex items-center gap-3">
 <CheckCircle2 className="h-4 w-4 text-emerald-500" />
 <span className="text-xs font-semibold capitalize">{entry.entry_type.replace("_", " ")}</span>
 </div>
 <span className="font-mono text-xs text-foreground font-bold">
 {formatTimeOnly(entry.recorded_at)}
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
 <Badge variant="outline" className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20 text-xs py-1 px-3 rounded-lg">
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
 <div className="bg-card p-6 rounded-lg border border-border space-y-4">
 <h3 className="font-bold text-base text-foreground">Solicitar Vale, Adiantamento ou Férias</h3>
 
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
 <div className="space-y-2">
 <label className="text-xs font-semibold text-muted-foreground">Tipo de Pedido</label>
 <select
 value={requestType}
 onChange={(e) => setRequestType(e.target.value)}
 className="w-full h-11 min-h-11 rounded-lg bg-background border border-border px-3 text-sm"
 >
 <option value="salary_advance">Adiantamento Salarial / Vale</option>
 <option value="vacation">Agendamento de Férias</option>
 <option value="leave_absence">Atestado Médico / Licença</option>
 <option value="reimbursement">Reembolso de Despesa</option>
 </select>
 </div>

 <div className="space-y-2">
 <label className="text-xs font-semibold text-muted-foreground">Valor Estimado (R$)</label>
 <Input
 placeholder="0,00"
 value={requestAmount}
 onChange={(e) => setRequestAmount(e.target.value)}
 className="min-h-11 rounded-lg"
 />
 </div>
 </div>

 <div className="space-y-2">
 <label className="text-xs font-semibold text-muted-foreground">Título Resumido</label>
 <Input
 placeholder="Ex: Adiantamento para despesa emergencial"
 value={requestTitle}
 onChange={(e) => setRequestTitle(e.target.value)}
 className="min-h-11 rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <label className="text-xs font-semibold text-muted-foreground">Justificativa Detalhada</label>
 <textarea
 placeholder="Descreva a razão do pedido para análise do RH..."
 value={requestDesc}
 onChange={(e) => setRequestDesc(e.target.value)}
 className="w-full min-h-25 p-3 rounded-lg bg-background border border-border text-sm"
 />
 </div>

 <Button
 onClick={() => requestMutation.mutate()}
 disabled={!requestTitle.trim() || !requestDesc.trim() || requestMutation.isPending}
 className="w-full min-h-12 rounded-lg font-bold"
 >
 <Send className="h-4 w-4 mr-2" /> Enviar Solicitação ao RH
 </Button>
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
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-card border border-border rounded-lg p-4 space-y-1">
                <span className="text-xs text-muted-foreground block">Vendas no Mês</span>
                <span className="text-lg font-bold tabular-nums text-foreground">
                  {formatMoney(mySalesData?.summary?.totalGrossCents || 0)}
                </span>
                <span className="text-xs text-muted-foreground block">
                  {mySalesData?.summary?.salesCount || 0} reserva(s) · {mySalesData?.summary?.tier?.tierName || "Base Padrão"}
                </span>
              </div>
              <div className="bg-card border border-border rounded-lg p-4 space-y-1">
                <span className="text-xs text-muted-foreground block">Meta Individual</span>
                <span className="text-lg font-bold tabular-nums text-foreground">
                  {mySalesData?.summary?.monthlyGoalGrossCents
                    ? formatMoney(mySalesData.summary.monthlyGoalGrossCents)
                    : "Sem meta"}
                </span>
                <span className="text-xs text-muted-foreground block">
                  {mySalesData?.summary?.monthlyGoalGrossCents
                    ? `${Math.round(((mySalesData.summary.totalGrossCents || 0) / mySalesData.summary.monthlyGoalGrossCents) * 100)}% atingido`
                    : "Definida pela gestão"}
                </span>
              </div>
              <div className="bg-card border border-border rounded-lg p-4 space-y-1">
                <span className="text-xs text-muted-foreground block">Comissão Prevista</span>
                <span className="text-lg font-bold tabular-nums text-primary">
                  {formatMoney(mySalesData?.summary?.totalAwardCents || 0)}
                </span>
                <span className="text-xs text-muted-foreground block">
                  Liberado: {formatMoney(mySalesData?.summary?.eligibleAwardCents || 0)}
                </span>
              </div>
              <div className="bg-card border border-border rounded-lg p-4 space-y-1">
                <span className="text-xs text-muted-foreground block">Pago no Mês</span>
                <span className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoney(mySalesData?.summary?.paidAwardCents || 0)}
                </span>
                <span className="text-xs text-muted-foreground block">
                  {(mySalesData?.receipts || []).length} recibo(s)
                </span>
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg p-4 space-y-3">
              <h3 className="text-sm font-bold text-foreground">Minhas Vendas na Competência</h3>
              {(mySalesData?.sales || []).length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  Nenhuma venda vinculada ao seu perfil nesta competência.
                </p>
              ) : (
                <div className="divide-y divide-border/60">
                  {(mySalesData?.sales || []).map((sale: any) => (
                    <div key={sale.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-foreground">
                          {sale.clientName} · {sale.destination}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {sale.primaryOperator} · {sale.locatorCode || sale.internalCode} · Bruto {formatMoney(sale.grossSaleCents)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="text-sm font-bold tabular-nums text-foreground">
                            {formatMoney(sale.agentCommissionTotalCents)}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {sale.agentBaseCommissionPct}% / {sale.agentOverCommissionPct}%
                          </div>
                        </div>
                        <Badge variant={sale.agentCommissionStatus === "paid" ? "secondary" : "outline"}>
                          {sale.agentCommissionStatus === "paid"
                            ? "Pago"
                            : sale.agentCommissionStatus === "eligible"
                              ? "Liberado"
                              : "Aguardando"}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
 </div>
 </div>
 );
}
