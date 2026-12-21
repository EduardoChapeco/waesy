import React, { useState, useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AIChatShell } from "@/components/chat/ai-chat-shell";
import {
  listAiConversationThreads,
  createAiConversationThread,
} from "@/services/ai-conversations.functions";
import { listUserDurableAiTasks } from "@/services/ai-tasks-durability.functions";
import { listCopilotHierarchy } from "@/services/copilot-projects.functions";
import { getUserSession } from "@/services/auth.functions";
import {
  checkSessionVerticalAccess,
  type VerticalAccessCheckResult,
} from "@/lib/architecture/vertical-entitlement";
import { useCopilotSession } from "@/hooks/use-copilot-session";
import { ManusComputerDrawer } from "@/components/chat/copilot-computer-drawer";
import { ManusTaskTelemetrySheet } from "@/components/chat/copilot-task-telemetry-sheet";
import type { BackgroundTaskItem } from "@/components/chat/copilot-background-tasks-drawer";
import { Button } from "@/components/ui/button";

const DEFAULT_WORKSPACE_THREAD_ID = "00000000-0000-0000-0000-000000000002";

export const Route = createFileRoute("/workspace/copilot")({
  head: () => ({
    meta: [
      { title: "Assessor de Negócios | Painel Waesy" },
      {
        name: "description",
        content: "Assessor executivo para apoio à gestão comercial, pedidos, estoque, campanhas e finanças da loja.",
      },
    ],
  }),
  loader: async () => {
    try {
      let threadLoadError = false;
      const [session, threads, initialTasks] = await Promise.all([
        getUserSession().catch(() => null),
        listAiConversationThreads({ data: { domainType: "workspace" } }).catch(() => {
          threadLoadError = true;
          return [];
        }),
        listUserDurableAiTasks({ data: { status: "all", limit: 30 } }).catch(() => []),
      ]);

      let resolvedThreads = threads || [];
      const effectiveUserId = session?.id || session?.user?.id || null;
      const activeStoreId = session?.store_id || session?.memberships?.[0]?.store_id || null;
      const verticalAccess = checkSessionVerticalAccess(session, {
        pathname: "/workspace/copilot",
      });
      if (effectiveUserId && activeStoreId && !verticalAccess.allowed) {
        return {
          session: session || null,
          activeStoreId,
          initialThreads: [],
          initialFolders: [],
          initialProjects: [],
          initialTasks: [],
          initialLoadError: false,
          verticalAccessDenied: verticalAccess,
        };
      }
      const initialHierarchy = effectiveUserId
        ? await listCopilotHierarchy({
            data: activeStoreId ? { storeId: activeStoreId } : undefined,
          }).catch(() => ({ folders: [], projects: [] }))
        : { folders: [], projects: [] };

      // Se o usuário corporativo não possui threads de workspace, cria a primeira thread de projeto
      if (effectiveUserId && resolvedThreads.length === 0) {
        try {
          const newThread = await createAiConversationThread({
            data: {
              type: "project",
              title: "Gestão Operacional",
              storeId: activeStoreId || undefined,
              metadata: { workspaceContext: true, storeId: activeStoreId },
              workingMemory: {},
            },
          });
          if (newThread?.id) {
            resolvedThreads = [newThread as any];
          }
        } catch (e) {
          threadLoadError = true;
          console.warn("[workspace.copilot] Falha ao criar thread inicial:", e);
        }
      }

      return {
        session,
        activeStoreId,
        initialThreads: resolvedThreads,
        initialFolders: initialHierarchy.folders || [],
        initialProjects: initialHierarchy.projects || [],
        initialTasks: (initialTasks || []) as BackgroundTaskItem[],
        initialLoadError: threadLoadError && Boolean(effectiveUserId),
      };
    } catch {
      return {
        session: null,
        activeStoreId: null,
        initialThreads: [],
        initialFolders: [],
        initialProjects: [],
        initialTasks: [],
        initialLoadError: false,
      };
    }
  },
  component: WorkspaceCopilotPage,
});

function WorkspaceCopilotPage() {
  const loaderData = Route.useLoaderData() as any;
  const verticalAccessDenied = loaderData?.verticalAccessDenied as
    | VerticalAccessCheckResult
    | undefined;

  if (verticalAccessDenied) {
    return (
      <div className="min-h-96 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 sm:p-8 text-center space-y-4">
          <h2 className="text-lg font-bold text-foreground">
            Plano não ativo em {verticalAccessDenied.targetLabel}
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {verticalAccessDenied.reason}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
            <Button asChild variant="default" className="w-full sm:w-auto h-11 min-h-11 px-5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace/configuracoes/planos" target="_blank" rel="noopener noreferrer">Ativar Waesy Pro</Link>
            </Button>
            <Button asChild variant="outline" className="w-full sm:w-auto h-11 min-h-11 px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Link to="/workspace" target="_blank" rel="noopener noreferrer">Abrir Painel</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <WorkspaceCopilotAuthorizedView loaderData={loaderData} />;
}

function WorkspaceCopilotAuthorizedView({ loaderData }: { loaderData: any }) {
  const {
    session,
    activeStoreId,
    initialThreads,
    initialFolders,
    initialProjects,
    initialTasks,
    initialLoadError,
  } = loaderData;
  const effectiveUserId = session?.id || session?.user?.id || null;
  const navigate = useNavigate();
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [computerDrawerOpen, setComputerDrawerOpen] = useState(false);
  const [telemetrySheetOpen, setTelemetrySheetOpen] = useState(false);

  useEffect(() => {
    if (typeof navigator !== "undefined" && "geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => {},
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 600000 },
      );
    }
  }, []);

  const copilot = useCopilotSession({
    mode: "workspace",
    initialThreads: (initialThreads || []) as any,
    initialFolders: initialFolders || [],
    initialProjects: initialProjects || [],
    initialTasks: initialTasks || [],
    defaultFallbackThreadId: DEFAULT_WORKSPACE_THREAD_ID,
    defaultFallbackTitle: "Assessor de Negócios",
    senderName: "Copilot Operacional",
    welcomeText:
      "Olá! Sou o seu assessor executivo de negócios no Waesy. Posso acompanhar faturamento, estoque, gerar propostas comerciais, landing pages, mapas interativos e organizar projetos. O que deseja executar agora?",
    storeId: activeStoreId,
    userId: effectiveUserId,
    isAuthenticated: Boolean(effectiveUserId),
    userCoords,
    navigate: ({ to, search }) => {
      const target = String(to || "");
      if (
        typeof window !== "undefined" &&
        target.startsWith("/") &&
        !target.startsWith("/workspace/copilot")
      ) {
        const qs =
          search && typeof search === "object"
            ? new URLSearchParams(
                Object.entries(search as Record<string, unknown>)
                  .filter(([, v]) => v !== undefined && v !== null)
                  .map(([k, v]) => [k, String(v)]),
              ).toString()
            : "";
        window.open(qs ? `${target}?${qs}` : target, "_blank", "noopener,noreferrer");
        return;
      }
      navigate({ to: to as any, search: search as any });
    },
  });

  return (
    <div className="size-full flex-1 flex flex-col min-h-0 overflow-hidden bg-background">
      {initialLoadError && (
        <div
          role="alert"
          className="px-4 py-2 text-xs font-medium bg-destructive/10 text-destructive border-b border-destructive/20 shrink-0"
        >
          Não foi possível sincronizar o histórico de conversas do workspace. Recarregue a página ou tente novamente.
        </div>
      )}
      <AIChatShell
        mode="workspace"
        threads={copilot.threads}
        activeThreadId={copilot.activeThreadId}
        messages={copilot.messages}
        mobileTitle="Copilot"
        mobileSubtitle="Workspace Waesy"
        onSelectThread={copilot.handleSelectThread}
        onSendMessage={copilot.handleSendMessage}
        onUploadAttachment={copilot.handleUploadAttachment}
        onRetryMessage={copilot.handleRetryMessage}
        onCancelActiveRun={copilot.handleCancelActiveRun}
        onCreateThread={copilot.handleCreateThread}
        onRenameThread={copilot.handleRenameThread}
        onDeleteThread={copilot.handleDeleteThread}
        onTogglePinThread={copilot.handleTogglePinThread}
        onToggleArchiveThread={copilot.handleToggleArchiveThread}
        onStructuredAction={copilot.handleStructuredAction}
        folders={copilot.folders}
        projects={copilot.projects}
        selectedFolderId={copilot.selectedFolderId}
        selectedProjectId={copilot.selectedProjectId}
        onSelectFolder={copilot.setSelectedFolderId}
        onSelectProject={copilot.setSelectedProjectId}
        onCreateFolder={copilot.handleCreateFolder}
        onRenameFolder={copilot.handleRenameFolder}
        onDeleteFolder={copilot.handleDeleteFolder}
        onCreateProject={copilot.handleCreateProject}
        onUpdateProject={copilot.handleUpdateProject}
        onDeleteProject={copilot.handleDeleteProject}
        onAssignThreadHierarchy={copilot.handleAssignThreadHierarchy}
        projectFiles={copilot.projectFiles}
        isLoadingProjectFiles={copilot.isLoadingProjectFiles}
        onUploadProjectFile={copilot.handleUploadProjectFile}
        onDeleteProjectFile={copilot.handleDeleteProjectFile}
        onUpdateProjectInstructions={copilot.handleUpdateProjectInstructions}
        sources={copilot.aggregatedSources}
        backgroundTasks={copilot.backgroundTasks}
        onCancelBackgroundTask={copilot.handleCancelBackgroundTask}
        onRefreshBackgroundTasks={copilot.refreshBackgroundTasks}
        quickToolMode={copilot.quickToolMode}
        onQuickToolModeChange={copilot.setQuickToolMode}
        onOpenComputer={() => setComputerDrawerOpen(true)}
        computerStepsCount={copilot.computerSteps.length}
        vfsFiles={copilot.vfsFiles}
        executionPlan={copilot.executionPlan}
        isExecutionPaused={copilot.isExecutionPaused}
        onPauseExecution={copilot.handlePauseExecution}
        onResumeExecution={copilot.handleResumeExecution}
        onOpenTelemetry={() => setTelemetrySheetOpen(true)}
        contextAccessLabel={activeStoreId ? "Workspace conectado" : "Acesso completo"}
        storeId={activeStoreId || undefined}
        storeName={session?.store?.name || session?.store_name || undefined}
        isSending={copilot.isSending}
        isStreaming={copilot.isSending}
        currentUserProfileId={effectiveUserId || undefined}
        className="h-full min-h-0 border-none rounded-none"
      />
      <ManusComputerDrawer
        open={computerDrawerOpen}
        onOpenChange={setComputerDrawerOpen}
        taskTitle={copilot.activeThread?.title || "Sessão Ativa"}
        steps={copilot.computerSteps}
        plan={copilot.executionPlan}
        vfsFiles={copilot.vfsFiles}
        liveBrowserFrame={copilot.liveBrowserFrame}
        onCancelExecution={copilot.handleCancelActiveRun}
        onPauseExecution={copilot.handlePauseExecution}
        onResumeExecution={copilot.handleResumeExecution}
        onTakeControl={copilot.handleTakeBrowserControl}
        executionStatus={
          copilot.isExecutionPaused
            ? "paused"
            : copilot.isSending
              ? "running"
              : copilot.computerSteps.length > 0
                ? "completed"
                : "idle"
        }
      />
      <ManusTaskTelemetrySheet
        open={telemetrySheetOpen}
        onOpenChange={setTelemetrySheetOpen}
        {...copilot.telemetrySummary}
      />
    </div>
  );
}
