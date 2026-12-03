import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Copy, FileText, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  generateContractDocument,
  listContractTemplates,
  reconcileUserContractsByCpf,
  settleContractAndIssueDischarge,
} from "@/services/contracts.functions";
import {
  listAgencyContractTemplates,
  updateContractClauses,
} from "@/services/travel-contract.functions";

export interface ContractGovernanceToolsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contracts: Array<{ id: string; title: string; status?: string; is_settled?: boolean }>;
  initialContractId?: string | null;
  initialTab?: "settle" | "templates" | "reconcile";
  onCompleted?: () => void;
}

export function ContractGovernanceToolsSheet({
  open,
  onOpenChange,
  contracts,
  initialContractId,
  initialTab = "settle",
  onCompleted,
}: ContractGovernanceToolsSheetProps) {
  const [tab, setTab] = useState<"settle" | "templates" | "reconcile">(initialTab);
  const [selectedContractId, setSelectedContractId] = useState<string>(initialContractId || contracts[0]?.id || "");
  const [dischargeNotes, setDischargeNotes] = useState("");
  const [settling, setSettling] = useState(false);
  const [dischargeResult, setDischargeResult] = useState<{
    title: string;
    dischargeHash: string;
    dischargeIssuedAt: string;
  } | null>(null);

  const [templateSearch, setTemplateSearch] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [clientNameVar, setClientNameVar] = useState("");
  const [valueVar, setValueVar] = useState("");
  const [compiledPreview, setCompiledPreview] = useState<string | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [savingClauses, setSavingClauses] = useState(false);

  const [reconciling, setReconciling] = useState(false);
  const [reconciledCount, setReconciledCount] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (initialContractId) setSelectedContractId(initialContractId);
      else if (!selectedContractId && contracts[0]?.id) setSelectedContractId(contracts[0].id);
    }
  }, [open, initialTab, initialContractId, contracts, selectedContractId]);

  const {
    data: templatesResp,
    isLoading: loadingTemplates,
    isError: errorTemplates,
    refetch: refetchTemplates,
  } = useQuery({
    queryKey: ["contract-canonical-templates", templateSearch],
    queryFn: () => listContractTemplates({ data: { query: templateSearch } }),
    enabled: open && tab === "templates",
  });

  const { data: agencyTemplatesResp } = useQuery({
    queryKey: ["agency-contract-templates"],
    queryFn: () => listAgencyContractTemplates(),
    enabled: open && tab === "templates",
  });

  const templates = templatesResp?.templates || [];
  const agencyTemplates = agencyTemplatesResp?.templates || [];

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContractId) {
      toast.error("Selecione um contrato para quitar.");
      return;
    }
    setSettling(true);
    try {
      const res = await settleContractAndIssueDischarge({
        data: {
          contractId: selectedContractId,
          notes: dischargeNotes.trim() || undefined,
        },
      });
      setDischargeResult({
        title: res.title,
        dischargeHash: res.dischargeHash,
        dischargeIssuedAt: res.dischargeIssuedAt,
      });
      setDischargeNotes("");
      toast.success("Quitação registrada com selo SHA-256.");
      onCompleted?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao registrar quitação.");
    } finally {
      setSettling(false);
    }
  };

  const handleCompileTemplate = async () => {
    const tplId = selectedTemplateId || templates[0]?.id;
    if (!tplId) {
      toast.error("Selecione um modelo jurídico.");
      return;
    }
    setCompiling(true);
    try {
      const res = await generateContractDocument({
        data: {
          templateId: tplId,
          variables: {
            CONTRATANTE: clientNameVar.trim() || "Cliente",
            VALOR_TOTAL: valueVar.trim() || "A combinar",
          },
        },
      });
      const text = res.compiledClauses
        .map((c: any, idx: number) => `${idx + 1}. ${c.title || c.section || "Cláusula"}\n${c.content}`)
        .join("\n\n");
      setCompiledPreview(`${res.title} (${res.legal_framework})\n\n${text}`);
      toast.success("Minuta compilada.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao compilar modelo.");
    } finally {
      setCompiling(false);
    }
  };

  const handleApplyAgencyClauses = async (clauses: Array<{ number: number; section: string; clause_text: string; is_mandatory?: boolean }>) => {
    if (!selectedContractId) {
      toast.error("Selecione um contrato em rascunho para atualizar as cláusulas.");
      return;
    }
    setSavingClauses(true);
    try {
      await updateContractClauses({
        data: {
          contractId: selectedContractId,
          clauses: clauses.map((c, idx) => ({
            number: c.number || idx + 1,
            section: c.section,
            clause_text: c.clause_text,
            is_mandatory: c.is_mandatory ?? true,
          })),
        },
      });
      toast.success("Cláusulas do contrato atualizadas.");
      onCompleted?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar cláusulas.");
    } finally {
      setSavingClauses(false);
    }
  };

  const handleReconcile = async () => {
    setReconciling(true);
    try {
      const res = await reconcileUserContractsByCpf();
      setReconciledCount(res.reconciledCount);
      toast.success(
        res.reconciledCount > 0
          ? `${res.reconciledCount} envelope(s) reconciliado(s) ao perfil.`
          : "Nenhum envelope pendente para vincular.",
      );
      onCompleted?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao reconciliar contratos.");
    } finally {
      setReconciling(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <span>Governança Jurídica & Quitação</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Emita termo de quitação SHA-256, compile minutas oficiais ou reconcilie envelopes por CPF.
          </SheetDescription>
        </SheetHeader>

        <div className="flex items-center gap-2 border-b border-border/60 pb-3">
          {(
            [
              { id: "settle", label: "Quitação SHA-256" },
              { id: "templates", label: "Modelos & Cláusulas" },
              { id: "reconcile", label: "Reconciliar CPF" },
            ] as const
          ).map((item) => (
            <Button
              key={item.id}
              type="button"
              variant={tab === item.id ? "secondary" : "outline"}
              onClick={() => setTab(item.id)}
              className="flex-1 h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.label}
            </Button>
          ))}
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-semibold">Contrato Alvo</Label>
          <Select value={selectedContractId} onValueChange={setSelectedContractId}>
            <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
              <SelectValue placeholder="Selecione um contrato..." />
            </SelectTrigger>
            <SelectContent>
              {contracts.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.title} {c.is_settled ? "(Quitado)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {tab === "settle" && (
          <div className="space-y-4">
            <form onSubmit={handleSettle} className="space-y-3">
              <Textarea
                value={dischargeNotes}
                onChange={(e) => setDischargeNotes(e.target.value)}
                rows={3}
                placeholder="Observações do termo de quitação (ex: pagamento integral via Pix)..."
                className="text-xs rounded-lg"
              />
              <Button
                type="submit"
                disabled={settling || !selectedContractId}
                className="w-full h-11 min-h-11 text-xs font-semibold gap-2 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {settling ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <CheckCircle2 className="size-4" />}
                <span>Emitir Termo de Quitação</span>
              </Button>
            </form>
            {dischargeResult && (
              <div className="p-4 rounded-lg border border-border bg-muted/30 space-y-1 text-xs">
                <p className="font-bold text-foreground">{dischargeResult.title}</p>
                <p className="font-mono text-muted-foreground break-all">SHA-256: {dischargeResult.dischargeHash}</p>
              </div>
            )}
          </div>
        )}

        {tab === "templates" && (
          <div className="space-y-4">
            <Input
              value={templateSearch}
              onChange={(e) => setTemplateSearch(e.target.value)}
              placeholder="Filtrar modelos jurídicos..."
              className="h-11 text-xs rounded-lg"
            />
            {loadingTemplates ? (
              <p className="text-xs text-muted-foreground text-center py-6">Carregando modelos...</p>
            ) : errorTemplates ? (
              <ErrorState title="Erro ao listar modelos" description="Tente novamente." onRetry={() => void refetchTemplates()} />
            ) : templates.length === 0 ? (
              <EmptyState title="Nenhum modelo localizado" description="Refine a busca para exibir minutas." />
            ) : (
              <div className="space-y-3">
                <div className="divide-y divide-border/60 border-t border-b border-border/60 max-h-48 overflow-y-auto">
                  {templates.map((tpl: any) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`w-full text-left py-2 px-2 text-xs flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selectedTemplateId === tpl.id ? "bg-muted/60 font-bold" : "hover:bg-muted/30"
                      }`}
                    >
                      <span className="truncate">{tpl.title}</span>
                      <Badge variant="outline" className="text-xs shrink-0">{tpl.category}</Badge>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input value={clientNameVar} onChange={(e) => setClientNameVar(e.target.value)} placeholder="Contratante" className="h-11 text-xs rounded-lg" />
                  <Input value={valueVar} onChange={(e) => setValueVar(e.target.value)} placeholder="Valor (ex: R$ 4.500)" className="h-11 text-xs rounded-lg" />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={compiling}
                  onClick={() => void handleCompileTemplate()}
                  className="w-full h-11 min-h-11 text-xs font-semibold gap-2 rounded-lg cursor-pointer"
                >
                  {compiling ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <FileText className="size-4" />}
                  <span>Compilar Minuta</span>
                </Button>
                {compiledPreview && (
                  <div className="space-y-2">
                    <pre className="p-3 rounded-lg bg-muted/40 border border-border text-xs whitespace-pre-wrap max-h-44 overflow-y-auto font-mono">
                      {compiledPreview}
                    </pre>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        navigator.clipboard?.writeText(compiledPreview).catch(() => null);
                        toast.success("Minuta copiada.");
                      }}
                      className="w-full h-11 min-h-11 text-xs gap-2 rounded-lg cursor-pointer"
                    >
                      <Copy className="size-4" />
                      <span>Copiar Minuta Compilada</span>
                    </Button>
                  </div>
                )}
              </div>
            )}

            {agencyTemplates.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-border/60">
                <p className="text-xs font-semibold text-foreground">Templates de Cláusulas da Agência</p>
                {agencyTemplates.map((tpl) => (
                  <div key={tpl.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{tpl.title}</span>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={savingClauses || !selectedContractId}
                      onClick={() => void handleApplyAgencyClauses(tpl.clauses)}
                      className="h-11 min-h-11 px-3 text-xs shrink-0 rounded-lg cursor-pointer"
                    >
                      Aplicar ao Rascunho
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "reconcile" && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Localiza envelopes de assinatura pendentes emitidos para o seu CPF ou e-mail e vincula ao seu perfil autenticado.
            </p>
            <Button
              type="button"
              variant="secondary"
              disabled={reconciling}
              onClick={() => void handleReconcile()}
              className="w-full h-11 min-h-11 text-xs font-semibold gap-2 rounded-lg cursor-pointer"
            >
              {reconciling ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <RefreshCw className="size-4" />}
              <span>Executar Reconciliação por CPF</span>
            </Button>
            {reconciledCount !== null && (
              <p className="text-xs font-semibold text-foreground">
                Envelopes vinculados nesta execução: {reconciledCount}
              </p>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
