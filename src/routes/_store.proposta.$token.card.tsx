import { createFileRoute } from "@tanstack/react-router";
import { getPublicTravelProposalByToken } from "@/services/travel-proposal.functions";
import { ProposalCardTemplate } from "@/components/tourism/proposal-card-template";

export const Route = createFileRoute("/_store/proposta/$token/card")({
  loader: async ({ params }) => {
    try {
      const res = await getPublicTravelProposalByToken({
        data: { token: params.token },
      });
      return { proposal: (res as any)?.proposal ?? res ?? null };
    } catch (err) {
      console.error("[loader:_store.proposta.card] Falha ao carregar proposta:", err);
      return { proposal: null };
    }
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

  if ((proposal as any).access_locked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <p className="text-sm text-muted-foreground">
          Esta proposta está protegida e não pode ser exibida como cartão público.
        </p>
      </div>
    );
  }

  const totalCents = Number(
    proposal.pricing?.total_price_cents ??
      proposal.pricing?.total_cents ??
      proposal.pricing?.final_total_cents ??
      proposal.pricing?.base_price_cents ??
      0,
  );
  const priceFormatted =
    totalCents > 0
      ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(totalCents / 100)
      : "Sob consulta";

  const customFields = (proposal.custom_fields || {}) as Record<string, any>;
  const agencySignature = (proposal as any).agency_signature || {};
  const rawHighlights = Array.isArray((proposal as any).highlights) && (proposal as any).highlights.length > 0
    ? (proposal as any).highlights
    : Array.isArray(proposal.includes)
      ? proposal.includes
      : [];
  const highlights = rawHighlights
    .map((h: any) => (typeof h === "string" ? h : h?.title || h?.label || ""))
    .filter(Boolean);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://waesy.com.br";

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <ProposalCardTemplate
        agencyName={proposal.agency_name || agencySignature.agency_name || customFields.agency_name || "Agência Oficial"}
        agencyLogoUrl={proposal.agency_logo_url || agencySignature.agency_logo_url || customFields.agency_logo_url || null}
        brandKit={agencySignature.brand_kit || null}
        title={proposal.title}
        destination={proposal.destination_city || ""}
        clientName={proposal.client_name}
        coverImageUrl={proposal.cover_image_url || null}
        departureDate={proposal.travel_start_date || (proposal as any).departure_date || null}
        returnDate={proposal.travel_end_date || (proposal as any).return_date || null}
        priceFormatted={priceFormatted}
        highlights={highlights}
        proposalUrl={`${origin}/proposta/${proposal.public_token}`}
      />
    </div>
  );
}
