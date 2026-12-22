import { createFileRoute } from "@tanstack/react-router";
import { CorporateEmailWorkspace, type CorporateEmailTab } from "@/components/email/CorporateEmailWorkspace";
import { ErrorState } from "@/components/state/states";
import { getStoreSettings } from "@/services/store.functions";

export const Route = createFileRoute("/workspace/atendimento/email")({
  head: () => ({ meta: [{ title: "E-mail Corporativo | Atendimento Waesy" }] }),
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    threadId?: string;
    tab?: CorporateEmailTab;
    compose?: boolean;
    subject?: string;
    body?: string;
  } => ({
    threadId: typeof search.threadId === "string" ? search.threadId : undefined,
    tab:
      search.tab === "inbox" || search.tab === "automations" || search.tab === "templates" || search.tab === "settings"
        ? search.tab
        : undefined,
    compose: search.compose === true || search.compose === "1" || search.compose === "true" ? true : undefined,
    subject: typeof search.subject === "string" ? search.subject.slice(0, 200) : undefined,
    body: typeof search.body === "string" ? search.body.slice(0, 8000) : undefined,
  }),
  loader: async () => {
    try {
      const store = await getStoreSettings();
      return { store, loadError: null as string | null };
    } catch (e: any) {
      return {
        store: null,
        loadError: e?.message || "Não foi possível carregar o E-mail Corporativo.",
      };
    }
  },
  component: WorkspaceAtendimentoEmailPage,
});

function WorkspaceAtendimentoEmailPage() {
  const { store, loadError } = Route.useLoaderData();
  const search = Route.useSearch();

  if (loadError) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <ErrorState title="Erro ao carregar E-mail Corporativo" description={loadError} />
      </div>
    );
  }

  return (
    <div className="h-dvh flex flex-col bg-background overflow-hidden">
      <CorporateEmailWorkspace
        storeId={store?.id}
        initialTab={search.tab || "inbox"}
        initialThreadId={search.threadId}
        initialCompose={search.compose}
        initialComposeSubject={search.subject}
        initialComposeBody={search.body}
      />
    </div>
  );
}
