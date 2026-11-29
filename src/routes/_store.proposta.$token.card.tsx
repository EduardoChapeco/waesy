import { createFileRoute } from "@tanstack/react-router";
import { getPublicTravelProposalByToken } from "@/services/travel-proposal.functions";
import { ProposalCardTemplate } from "@/components/tourism/proposal-card-template";

export const Route = createFileRoute("/_store/proposta/$token/card")({
  loader: async ({ params }) => {
    const res = await getPublicTravelProposalByToken({
      data: { token: params.token },
    });
    return { proposal: (res as any)?.proposal ?? res ?? null };
  },
  component: ProposalCardRenderRoute,
});

function ProposalCardRenderRoute() {
  const { proposal } = Route.useLoaderData();

  if (!proposal) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <p className="text-sm text-muted-foreground">Proposta não encontrada.</p>
      </div>
    );
  }

  const totalCents = Number(proposal.pricing?.total_cents || 0);
  const priceFormatted =
    totalCents > 0
      ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(totalCents / 100)
      : "Sob consulta";

  const customFields = (proposal.custom_fields || {}) as Record<string, any>;
  const agencySignature = (proposal as any).agency_signature || {};
  const highlights = Array.isArray(proposal.highlights)
    ? proposal.highlights.map((h: any) => (typeof h === "string" ? h : h?.title || h?.label || "")).filter(Boolean)
    : [];

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <ProposalCardTemplate
        agencyName={agencySignature.agency_name || customFields.agency_name || "Agência Oficial"}
        agencyLogoUrl={agencySignature.agency_logo_url || customFields.agency_logo_url || null}
        brandKit={agencySignature.brand_kit || null}
        title={proposal.title}
        destination={proposal.destination_city || ""}
        clientName={proposal.client_name}
        coverImageUrl={proposal.cover_image_url || null}
        departureDate={proposal.departure_date || null}
        returnDate={proposal.return_date || null}
        priceFormatted={priceFormatted}
        highlights={highlights}
        proposalUrl={`https://waesy.com.br/proposta/${proposal.public_token}`}
      />
    </div>
  );
}
