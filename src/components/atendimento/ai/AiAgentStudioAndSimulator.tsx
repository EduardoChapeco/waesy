import React, { useState } from "react";
import { Bot, BookOpen, FileText, Play, Activity, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopilotMessageRenderer } from "@/components/chat/copilot-message-renderer";
import { StructuredMessageView } from "@/components/chat/structured-message-view";
import { getNicheChatProfile } from "@/lib/ai/niche-chat-prompts";

export interface AiAgentStudioAndSimulatorProps {
  storeId: string;
  nicheLabel?: string;
  nicheId?: string;
  loading?: boolean;
  error?: string | null;
  templates?: Array<{
    id: string;
    slug: string;
    name: string;
    category: string;
    meta_status: string;
    body_template: string;
  }>;
  knowledgeDocs?: Array<{
    id: string;
    title: string;
    source_type?: string;
    status?: string;
  }>;
  traces?: Array<{
    id: string;
    turn_id: string;
    intent?: string | null;
    fsm_state_before: string;
    fsm_state_after: string;
    confidence?: number | null;
    handoff_triggered?: boolean;
    created_at: string;
  }>;
  onRunSandboxSimulation?: (inputText: string) => Promise<{
    replyText: string;
    fsmState: string;
    intent: string;
    confidence: number;
    handoffTriggered: boolean;
    structuredPayload?: Record<string, any>;
  }>;
  onRetry?: () => void;
}

export function AiAgentStudioAndSimulator({
  nicheLabel = "Atendimento",
  nicheId,
  loading = false,
  error = null,
  templates = [],
  knowledgeDocs = [],
  traces = [],
  onRunSandboxSimulation,
  onRetry,
}: AiAgentStudioAndSimulatorProps) {
  const [simInput, setSimInput] = useState("");
  const [simRunning, setSimRunning] = useState(false);
  const nicheChatProfile = getNicheChatProfile(nicheId || nicheLabel);
  const [simResult, setSimResult] = useState<{
    replyText: string;
    fsmState: string;
    intent: string;
    confidence: number;
    handoffTriggered: boolean;
    structuredPayload?: Record<string, any>;
  } | null>(null);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simInput.trim() || !onRunSandboxSimulation || simRunning) return;
    setSimRunning(true);
    try {
      const res = await onRunSandboxSimulation(simInput.trim());
      setSimResult(res);
    } finally {
      setSimRunning(false);
    }
  };

  if (loading) {
    return (
      <section className="rounded-xl border border-border bg-card p-6 space-y-4" aria-busy="true">
        <div className="h-6 w-52 rounded bg-muted animate-pulse motion-reduce:animate-none" />
        <div className="h-32 w-full rounded bg-muted animate-pulse motion-reduce:animate-none" />
      </section>
    );
  }

  if (error) {
    return (
      <section className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 space-y-3" role="alert">
        <div className="flex items-center gap-2 text-destructive">
          <AlertCircle className="size-5" />
          <h3 className="text-sm font-semibold text-foreground">Estúdio IA indisponível</h3>
        </div>
        <p className="text-xs text-muted-foreground">{error}</p>
        {onRetry && (
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="h-11 min-h-11 px-4 focus-visible:ring-2 focus-visible:ring-ring"
          >
            Tentar novamente
          </Button>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <Bot className="size-5 text-primary" />
          <h2 className="text-base font-semibold text-foreground">Estúdio IA & Simulador</h2>
        </div>
        <Badge variant="outline" className="text-xs">{nicheLabel}</Badge>
      </div>

      <Tabs defaultValue="simulator" className="space-y-4">
        <TabsList className="flex flex-nowrap overflow-x-auto no-scrollbar justify-start w-full h-auto gap-1 p-1">
          <TabsTrigger value="simulator" className="min-h-11 gap-2 text-xs">
            <Play className="size-4" />
            <span>Simulador</span>
          </TabsTrigger>
          <TabsTrigger value="templates" className="min-h-11 gap-2 text-xs">
            <FileText className="size-4" />
            <span>Templates ({templates.length})</span>
          </TabsTrigger>
          <TabsTrigger value="rag" className="min-h-11 gap-2 text-xs">
            <BookOpen className="size-4" />
            <span>Base RAG ({knowledgeDocs.length})</span>
          </TabsTrigger>
          <TabsTrigger value="traces" className="min-h-11 gap-2 text-xs">
            <Activity className="size-4" />
            <span>Traces ({traces.length})</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="simulator" className="space-y-4">
          <form onSubmit={handleSimulate} className="space-y-3">
            <Textarea
              value={simInput}
              onChange={(e) => setSimInput(e.target.value)}
              placeholder={nicheChatProfile.simulatorPlaceholder}
              rows={3}
              aria-label="Mensagem para simulação"
            />
            <Button
              type="submit"
              disabled={!simInput.trim() || simRunning || !onRunSandboxSimulation}
              className="h-11 min-h-11 px-5 gap-2 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Play className="size-4" />
              <span>{simRunning ? "Simulando..." : "Executar Simulação"}</span>
            </Button>
          </form>

          {simResult && (
            <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-xs">FSM: {simResult.fsmState}</Badge>
                <Badge variant="outline" className="text-xs">Intent: {simResult.intent}</Badge>
                <Badge variant="outline" className="text-xs">
                  Confiança: {Math.round(simResult.confidence * 100)}%
                </Badge>
                {simResult.handoffTriggered && (
                  <Badge variant="destructive" className="text-xs">Handoff Humano</Badge>
                )}
              </div>
              <CopilotMessageRenderer content={simResult.replyText} />
              {simResult.structuredPayload && (
                <div className="pt-2">
                  <StructuredMessageView payload={simResult.structuredPayload as any} />
                </div>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="templates" className="space-y-2">
          {templates.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4">
              Nenhum Smart Template cadastrado nesta loja.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {templates.map((tpl) => (
                <div key={tpl.id} className="rounded-lg border border-border bg-background p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{tpl.name}</span>
                    <Badge variant="outline" className="text-xs">{tpl.meta_status}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2">{tpl.body_template}</p>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="rag" className="space-y-2">
          {knowledgeDocs.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4">
              Nenhum documento na base de conhecimento RAG desta loja.
            </p>
          ) : (
            <div className="space-y-2">
              {knowledgeDocs.map((doc) => (
                <div key={doc.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                  <span className="text-sm font-medium text-foreground">{doc.title}</span>
                  <Badge variant="outline" className="text-xs">{doc.status || "ready"}</Badge>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="traces" className="space-y-2">
          {traces.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4">
              Nenhum trace de decisão registrado ainda.
            </p>
          ) : (
            <div className="space-y-2">
              {traces.map((tr) => (
                <div key={tr.id} className="rounded-lg border border-border p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {tr.fsm_state_before} → {tr.fsm_state_after}
                    </span>
                    <span className="text-muted-foreground">
                      {tr.intent || "general"} ({Math.round(Number(tr.confidence || 0) * 100)}%)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}
