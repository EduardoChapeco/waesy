import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { BookOpen, Key, Palette, ArrowUpRight, Bot, BarChart3 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { ErrorState } from "@/components/state/states";

import { getStoreSettings } from "@/services/store.functions";
import { getCompanyAiContextSummary } from "@/services/company-ai-context.functions";
import {
  getAiAgentStudioBundleFn,
  runAiAgentSandboxSimulationFn,
} from "@/services/store-knowledge.functions";
import { listConfiguredSecrets } from "@/services/secret-vault.functions";
import { listTenantAiProviders } from "@/services/ai-providers.functions";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { AiAutonomousAgentsConfigPanel } from "@/components/atendimento/AiAutonomousAgentsConfigPanel";
import { AiAgentStudioAndSimulator } from "@/components/atendimento/ai/AiAgentStudioAndSimulator";

export const Route = createFileRoute(
  "/workspace/configuracoes/inteligencia-artificial",
)({
  head: () => ({ meta: [{ title: "Agentes e Operação de IA | Workspace" }] }),
  loader: async () => {
    try {
      const store = await getStoreSettings().catch(() => null);
      const storeId = store?.id || "";
      const [contextSummary, vaultSecrets, legacyProviders] = await Promise.all([
        storeId
          ? getCompanyAiContextSummary({ data: { storeId } }).catch(() => null)
          : Promise.resolve(null),
        listConfiguredSecrets().catch(() => []),
        storeId
          ? listTenantAiProviders({ data: { store_id: storeId } }).catch(() => [])
          : Promise.resolve([]),
      ]);
      const keysCount =
        (Array.isArray(vaultSecrets) ? vaultSecrets.length : 0) +
        (Array.isArray(legacyProviders) ? legacyProviders.length : 0);
      return { store, contextSummary, keysCount, loadError: null as string | null };
    } catch (err) {
      console.error("[loader:workspace.configuracoes.inteligencia-artificial] Unhandled loader error:", err);
      return {
        store: null,
        contextSummary: null,
        keysCount: 0,
        loadError: err instanceof Error ? err.message : "Erro ao carregar configurações de IA.",
      };
    }
  },
  component: WorkspaceAiSettingsPage,
});

function WorkspaceAiSettingsPage() {
  const { store, contextSummary, keysCount, loadError } = (Route.useLoaderData as any)();
  const router = useRouter();
  const storeId = String(store?.id || "");
  const semantics = getNicheSemantics(store);
  const [activeTab, setActiveTab] = useState<"agentes" | "dashboard">("agentes");

  const [studioLoading, setStudioLoading] = useState(Boolean(storeId));
  const [studioError, setStudioError] = useState<string | null>(null);
  const [studioBundle, setStudioBundle] = useState<{
    templates: any[];
    knowledgeDocs: any[];
    traces: any[];
  }>({ templates: [], knowledgeDocs: [], traces: [] });

  const loadStudioBundle = useCallback(async () => {
    if (!storeId) {
      setStudioLoading(false);
      return;
    }
    setStudioLoading(true);
    setStudioError(null);
    try {
      const data = await getAiAgentStudioBundleFn({ data: { storeId } });
      setStudioBundle({
        templates: data.templates || [],
        knowledgeDocs: data.knowledgeDocs || [],
        traces: data.traces || [],
      });
    } catch (err: any) {
      setStudioError(err?.message || "Erro ao carregar dados do Estúdio IA.");
    } finally {
      setStudioLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    void loadStudioBundle();
  }, [loadStudioBundle]);

  const handleSimulate = async (inputText: string) => {
    const res = await runAiAgentSandboxSimulationFn({
      data: { storeId, inputText },
    });
    void loadStudioBundle();
    return {
      replyText: res.replyText,
      fsmState: res.fsmState,
      intent: res.intent,
      confidence: res.confidence,
      handoffTriggered: res.handoffTriggered,
      structuredPayload: (res as any).structuredPayload,
    };
  };

  return (
    <div className="w-full space-y-6 pb-20">
      <WorkspaceCanonicalToolbar
        title="Agentes e Operação de IA"
        tabs={[
          { id: "agentes", label: "Agentes & Estúdio", icon: Bot },
          { id: "dashboard", label: "Prontidão", icon: BarChart3 },
        ]}
        activeTab={activeTab}
        onTabChange={(tabId) => setActiveTab(tabId as "agentes" | "dashboard")}
        filterSlot={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" className="h-11 min-h-11 px-4 rounded-lg text-xs font-medium gap-2">
              <Link to="/workspace/configuracoes" search={{ tab: "conhecimento" }}>
                <BookOpen className="size-4 text-primary" />
                <span>Base de Conhecimento</span>
                <ArrowUpRight className="size-3.5 text-muted-foreground" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="h-11 min-h-11 px-4 rounded-lg text-xs font-medium gap-2">
              <Link to="/workspace/configuracoes" search={{ tab: "marca" }}>
                <Palette className="size-4 text-primary" />
                <span>Identidade Visual e Voz</span>
                <ArrowUpRight className="size-3.5 text-muted-foreground" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="h-11 min-h-11 px-4 rounded-lg text-xs font-medium gap-2">
              <Link to="/workspace/configuracoes/ai">
                <Key className="size-4 text-primary" />
                <span>Chaves de IA ({keysCount || 0})</span>
                <ArrowUpRight className="size-3.5 text-muted-foreground" />
              </Link>
            </Button>
          </div>
        }
      />

      {loadError || !storeId ? (
        <ErrorState
          title="Não foi possível carregar os agentes de IA"
          description={loadError || "Loja ativa não encontrada. Verifique sua conexão e tente novamente."}
          onRetry={() => router.invalidate()}
        />
      ) : (
        <>
          {activeTab === "dashboard" && (
            <div className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-foreground">Fontes ativas nos agentes:</span>
                <Badge variant="outline" className="font-mono text-xs">
                  Contexto {contextSummary?.readinessScore ?? 0}%
                </Badge>
                <Badge variant="outline" className="font-mono text-xs">
                  {studioBundle.knowledgeDocs.length} doc(s) RAG
                </Badge>
                <Badge variant="outline" className="font-mono text-xs">
                  {keysCount || 0} chave(s) BYOK
                </Badge>
              </div>
              <Link
                to="/workspace/configuracoes"
                search={{ tab: "conhecimento" }}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 min-h-11"
              >
                <span>Editar diretrizes, FAQ e documentos da empresa</span>
                <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
          )}

          {activeTab === "agentes" && (
            <>
              {/* Painel de Automação WhatsApp & Skills */}
              <AiAutonomousAgentsConfigPanel />

              {/* Estúdio IA & Simulador conectado ao BFF (sem wrapper card duplicado - DL-31) */}
              <AiAgentStudioAndSimulator
                storeId={storeId}
                nicheLabel={semantics.name || "Atendimento"}
                nicheId={semantics.unifiedNicheId || semantics.nicheId}
                loading={studioLoading}
                error={studioError}
                templates={studioBundle.templates}
                knowledgeDocs={studioBundle.knowledgeDocs}
                traces={studioBundle.traces}
                onRunSandboxSimulation={handleSimulate}
                onRetry={() => void loadStudioBundle()}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
