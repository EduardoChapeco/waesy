import { createFileRoute } from "@tanstack/react-router";
import { ContractWorkspaceStudio } from "@/components/contracts/contract-workspace-studio";

interface NovoContratoSearchParams {
  folderId?: string;
  source?: "proposal" | "crm" | "blank" | "ocr";
  proposalId?: string;
  customerId?: string;
  niche?: string;
  templateId?: string;
  policyKey?: string;
}

function NovoContratoStudioRoute() {
  const search = Route.useSearch();
  return (
    <ContractWorkspaceStudio
      mode="create"
      initialFolderId={search?.folderId || null}
      initialSource={search?.source}
      initialProposalId={search?.proposalId || null}
      initialCustomerId={search?.customerId || null}
      initialNiche={search?.niche || null}
      initialTemplateId={search?.templateId || null}
      initialPolicyKey={search?.policyKey || null}
    />
  );
}

export const Route = createFileRoute("/workspace/contratos/novo")({
  validateSearch: (search: Record<string, unknown>): NovoContratoSearchParams => ({
    folderId:
      typeof search.folderId === "string" && search.folderId.trim()
        ? search.folderId.trim()
        : undefined,
    source:
      search.source === "proposal" ||
      search.source === "crm" ||
      search.source === "blank" ||
      search.source === "ocr"
        ? search.source
        : undefined,
    proposalId:
      typeof search.proposalId === "string" && search.proposalId.trim()
        ? search.proposalId.trim()
        : undefined,
    customerId:
      typeof search.customerId === "string" && search.customerId.trim()
        ? search.customerId.trim()
        : undefined,
    niche:
      typeof search.niche === "string" && search.niche.trim()
        ? search.niche.trim()
        : undefined,
    templateId:
      typeof search.templateId === "string" && search.templateId.trim()
        ? search.templateId.trim()
        : undefined,
    policyKey:
      typeof search.policyKey === "string" && search.policyKey.trim()
        ? search.policyKey.trim()
        : undefined,
  }),
  head: () => ({ meta: [{ title: "Novo Contrato | Workspace Waesy" }] }),
  component: NovoContratoStudioRoute,
});
