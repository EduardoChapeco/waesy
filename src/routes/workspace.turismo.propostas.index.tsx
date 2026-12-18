import { createFileRoute } from "@tanstack/react-router";
import { listAgencyTravelProposals } from "@/services/travel-proposal.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { TourismProposalsManager } from "@/components/tourism/proposals/TourismProposalsManager";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/turismo/propostas/")({
 staleTime: 60_000,
 gcTime: 300_000,
 head: () => ({ meta: [{ title: "Propostas de Viagem | Workspace Waesy" }] }),
 validateSearch: (search: Record<string, unknown>): {
  leadId?: string;
  clientName?: string;
  clientPhone?: string;
  clientEmail?: string;
  destination?: string;
  new?: boolean;
 } => ({
  leadId: (search.leadId as string) || undefined,
  clientName: (search.clientName as string) || undefined,
  clientPhone: (search.clientPhone as string) || undefined,
  clientEmail: (search.clientEmail as string) || undefined,
  destination: (search.destination as string) || undefined,
  new: search.new === true || search.new === "true" || undefined,
 }),
  loader: async ({ context }) => {
    try {
      const [proposals, store] = await Promise.all([
        listAgencyTravelProposals({ data: { includeHidden: true } }),
        ensureWorkspaceStoreSettings((context as any)?.queryClient),
      ]);
      return { proposals: proposals || [], store, loadError: null as string | null };
    } catch (err: any) {
      console.error("[loader:workspace.turismo.propostas.index] Unhandled error:", err);
      return { proposals: null, store: null, loadError: err?.message || "Erro ao carregar propostas." };
    }
  },
  component: () => (
    <NicheOperationalGuard
      targetNiche="tourism"
      toolTitle="Propostas de Viagem"
      toolDescription="O estúdio de propostas comerciais e roteiros interativos é exclusivo para agências de turismo."
    >
      <WorkspaceProposalsIndexPage />
    </NicheOperationalGuard>
  ),
});

function WorkspaceProposalsIndexPage() {
  const { proposals: initialProposals, store } = (Route.useLoaderData?.() as any) || {};
  const searchParams = Route.useSearch();

  return (
    <TourismProposalsManager
      initialProposals={initialProposals}
      store={store}
      searchParams={searchParams}
    />
  );
}
