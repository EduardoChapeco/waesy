import React, { useCallback, useEffect, useState } from "react";
import {
  Cake,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  Plane,
  Play,
  RefreshCw,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  listEmailAutomationRules,
  runEmailAutomationsNow,
  saveEmailAutomationRule,
} from "@/services/corporate-email.functions";

interface CorporateEmailAutomationsPaneProps {
  storeId?: string;
}

export function CorporateEmailAutomationsPane({ storeId }: CorporateEmailAutomationsPaneProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rules, setRules] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [running, setRunning] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [draftSubject, setDraftSubject] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listEmailAutomationRules({ data: { storeId } });
      setRules(res?.rules || []);
      setLogs(res?.logs || []);
    } catch (err: any) {
      setError(err?.message || "Erro ao carregar automações de e-mail.");
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleRule = async (rule: any, nextActive: boolean) => {
    try {
      await saveEmailAutomationRule({
        data: { storeId, ruleId: rule.id, isActive: nextActive },
      });
      setRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, is_active: nextActive } : r)),
      );
      toast.success(nextActive ? "Automação ativada." : "Automação pausada.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao atualizar automação.");
    }
  };

  const handleSaveTemplate = async (ruleId: string) => {
    setSavingId(ruleId);
    try {
      await saveEmailAutomationRule({
        data: {
          storeId,
          ruleId,
          subjectTemplate: draftSubject,
          bodyTemplate: draftBody,
        },
      });
      setEditingRuleId(null);
      toast.success("Template de automação salvo.");
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar template.");
    } finally {
      setSavingId(null);
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    try {
      const res = await runEmailAutomationsNow({ data: { storeId } });
      toast.success(
        `Execução concluída: ${res.processedRules} réguas avaliadas, ${res.sentCount} e-mails disparados.`,
      );
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao executar automações.");
    } finally {
      setRunning(false);
    }
  };

  const getRuleIcon = (triggerType: string) => {
    if (triggerType.includes("birthday")) return Cake;
    if (triggerType.includes("travel") || triggerType.includes("return")) return Plane;
    return SlidersHorizontal;
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-background">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Automações de E-mail & Jornada
            </h2>
            <p className="text-xs text-muted-foreground">
              Disparos automáticos para embarques, aniversários, pós-viagem e acompanhamento de tickets.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={loadData}
              disabled={loading}
              className="h-11 min-h-11 gap-2 text-xs"
            >
              <RefreshCw className={loading ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"} />
              <span>Atualizar</span>
            </Button>
            <Button
              type="button"
              onClick={handleRunNow}
              disabled={running}
              className="h-11 min-h-11 gap-2 text-xs font-semibold"
            >
              {running ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Play className="size-4" />
              )}
              <span>Executar Réguas Agora</span>
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-28 rounded-xl bg-muted animate-pulse motion-reduce:animate-none" />
            ))}
          </div>
        ) : error ? (
          <ErrorState title="Erro ao carregar automações" description={error} onRetry={loadData} />
        ) : (
          <>
            <div className="space-y-4">
              {rules.map((rule) => {
                const Icon = getRuleIcon(rule.trigger_type);
                const isEditing = editingRuleId === rule.id;
                return (
                  <div
                    key={rule.id}
                    className="rounded-xl border border-border bg-card p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <Icon className="size-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-semibold text-foreground">{rule.title}</h3>
                            <Badge variant="secondary" className="text-xs font-mono">
                              {rule.total_sent || 0} enviados
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">{rule.description}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (isEditing) {
                              setEditingRuleId(null);
                            } else {
                              setEditingRuleId(rule.id);
                              setDraftSubject(rule.subject_template);
                              setDraftBody(rule.body_template);
                            }
                          }}
                          className="h-11 min-h-11 text-xs"
                        >
                          {isEditing ? "Fechar" : "Editar Template"}
                        </Button>
                        <Switch
                          checked={Boolean(rule.is_active)}
                          onCheckedChange={(val) => handleToggleRule(rule, val)}
                          aria-label={`Ativar ${rule.title}`}
                        />
                      </div>
                    </div>

                    {isEditing && (
                      <div className="pt-3 border-t border-border space-y-3">
                        <div className="space-y-2">
                          <Label className="text-xs">Assunto (variáveis: {"{{nome}}"}, {"{{destino}}"}, {"{{data_viagem}}"}, {"{{ticket_code}}"})</Label>
                          <Input
                            value={draftSubject}
                            onChange={(e) => setDraftSubject(e.target.value)}
                            className="h-11 text-xs"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs">Corpo do E-mail</Label>
                          <Textarea
                            value={draftBody}
                            onChange={(e) => setDraftBody(e.target.value)}
                            rows={5}
                            className="text-xs"
                          />
                        </div>
                        <div className="flex justify-end">
                          <Button
                            type="button"
                            onClick={() => handleSaveTemplate(rule.id)}
                            disabled={savingId === rule.id}
                            className="h-11 min-h-11 gap-2 text-xs font-semibold"
                          >
                            {savingId === rule.id ? (
                              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                            ) : (
                              <Save className="size-4" />
                            )}
                            <span>Salvar Template</span>
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">Histórico de Disparos</h3>
                <Badge variant="outline" className="text-xs">
                  Últimos {logs.length}
                </Badge>
              </div>
              {logs.length === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="Nenhum disparo registrado"
                  description="Os envios automáticos de embarques e aniversários aparecerão aqui."
                />
              ) : (
                <div className="divide-y divide-border">
                  {logs.map((log) => (
                    <div key={log.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground truncate">{log.subject}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          Para: {log.recipient_email} · {new Date(log.created_at).toLocaleString("pt-BR")}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className="text-xs shrink-0 gap-1"
                      >
                        {log.status === "sent" ? (
                          <CheckCircle2 className="size-3 text-primary" />
                        ) : (
                          <Mail className="size-3 text-muted-foreground" />
                        )}
                        <span>{log.status === "sent" ? "Enviado" : "Registrado"}</span>
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
