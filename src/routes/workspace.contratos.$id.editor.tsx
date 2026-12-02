import { createFileRoute, Link } from "@tanstack/react-router";
import { ContractWorkspaceStudio } from "@/components/contracts/contract-workspace-studio";
import { Button } from "@/components/ui/button";
import { getContractById } from "@/services/contracts.functions";

function ContractEditorStudioRoute() {
  const contract = Route.useLoaderData();

  if (!contract || !contract.id) {
    return (
      <div className="max-w-md mx-auto py-20 text-center space-y-4">
        <p className="text-sm text-muted-foreground">Contrato não encontrado.</p>
        <Button asChild variant="outline" size="sm" className="rounded-lg h-11 min-h-11 sm:h-9 sm:min-h-0">
          <Link to="/workspace/contratos">Voltar</Link>
        </Button>
      </div>
    );
  }

  return <ContractWorkspaceStudio mode="edit" initialContract={contract} />;
}

export const Route = createFileRoute("/workspace/contratos/$id/editor")({
  head: () => ({ meta: [{ title: "Editor de Contrato | Workspace Waesy" }] }),
  loader: async ({ params }) => {
    try {
      return await getContractById({ data: params.id });
    } catch (err) {
      console.error("[loader:workspace.contratos.$id.editor] Error:", err);
      return null as any;
    }
  },
  component: ContractEditorStudioRoute,
});
