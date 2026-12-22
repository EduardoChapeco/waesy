import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CanonicalPlaceDetailView } from "@/components/tourism/traveler/CanonicalPlaceDetailSheet";
import { getCanonicalPlaceDetailFn } from "@/services/canonical-places.functions";

export const Route = createFileRoute("/_store/turismo/lugares/$slug")({
  head: ({ loaderData }: { loaderData?: { place: any | null } }) => {
    const p = loaderData?.place;
    const title = p
      ? `${p.name}${p.city_name ? ` — ${p.city_name}` : ""} | Guia Waesy`
      : "Local Turístico | Waesy";
    const description =
      p?.editorial_data?.short_summary ||
      "Informações verificadas, localização no mapa, dicas práticas e avaliações.";
    return {
      meta: [
        { title },
        { name: "description", content: description.slice(0, 160) },
        { property: "og:title", content: title },
        { property: "og:description", content: description.slice(0, 160) },
        ...(p?.visual_assets?.cover_image_url
          ? [{ property: "og:image", content: p.visual_assets.cover_image_url }]
          : []),
      ],
    };
  },
  loader: async ({ params }) => {
    try {
      const res = await getCanonicalPlaceDetailFn({
        data: { slugOrId: params.slug },
      });
      return { place: res.place };
    } catch {
      return { place: null };
    }
  },
  component: CanonicalPlacePublicPage,
});

function CanonicalPlacePublicPage() {
  const { slug } = Route.useParams();
  const { place } = Route.useLoaderData() as { place: any | null };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:py-10 space-y-6">
      <div>
        <Button
          asChild
          variant="ghost"
          className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold gap-2"
        >
          <Link to={"/turismo" as any}>
            <ChevronLeft className="size-4" />
            <span>Voltar para Turismo</span>
          </Link>
        </Button>
      </div>

      <CanonicalPlaceDetailView slugOrId={slug} initialPlace={place} />
    </div>
  );
}
