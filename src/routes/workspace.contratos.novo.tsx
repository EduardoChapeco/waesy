import { createFileRoute } from "@tanstack/react-router";
import { ContractWorkspaceStudio } from "@/components/contracts/contract-workspace-studio";

interface NovoContratoSearchParams {
  folderId?: string;
  source?: "proposal" | "crm" | "blank" | "ocr" | "trip" | "quote" | "lead";
  proposalId?: string;
  tripId?: string;
  quoteId?: string;
  leadId?: string;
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
      initialTripId={search?.tripId || null}
      initialQuoteId={search?.quoteId || null}
      initialLeadId={search?.leadId || null}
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
      search.source === "ocr" ||
      search.source === "trip" ||
      search.source === "quote" ||
      search.source === "lead"
        ? search.source
        : undefined,
    proposalId:
      typeof search.proposalId === "string" && search.proposalId.trim()
        ? search.proposalId.trim()
        : undefined,
    tripId:
      typeof search.tripId === "string" && search.tripId.trim()
        ? search.tripId.trim()
        : undefined,
    quoteId:
      typeof search.quoteId === "string" && search.quoteId.trim()
        ? search.quoteId.trim()
        : undefined,
    leadId:
      typeof search.leadId === "string" && search.leadId.trim()
        ? search.leadId.trim()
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
