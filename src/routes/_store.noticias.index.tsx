import { resolveActiveCity } from "@/lib/city-helper";
import { WAESY_CANONICAL_ORIGIN } from "@/lib/seo/universal-seo-head";
import { createFileRoute } from "@tanstack/react-router";
import { listPublicArticles, listPublicNewsSponsors, type NewsArticleDTO, type SponsorDTO } from "@/services/news.functions";
import { listActiveBanners, type BannerDTO } from "@/services/banner.functions";
import { WaesyNewsPortal } from "@/components/news/waesy-news-portal";

export const Route = createFileRoute("/_store/noticias/")({
  head: () => ({
    meta: [
      { title: "Portal de Notícias e Jornalismo Regional | Waesy Local Marketplace" },
      {
        name: "description",
        content:
          "Portal editorial do Waesy Local Marketplace com jornalismo regional apurado, cobertura de cidades, economia local, eventos e utilidade pública.",
      },
      { property: "og:title", content: "Portal de Notícias e Jornalismo Regional | Waesy Local Marketplace" },
      {
        property: "og:description",
        content:
          "Jornalismo regional verificado, cobertura de cidades e notícias da comunidade no Waesy Local Marketplace.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${WAESY_CANONICAL_ORIGIN}/noticias` },
      { property: "og:image", content: `${WAESY_CANONICAL_ORIGIN}/pwa-512x512.png` },
      { name: "geo.region", content: "BR-SC" },
      { name: "geo.placename", content: "São Miguel do Oeste, Chapecó e Região" },
      { name: "robots", content: "index, follow, max-image-preview:large, max-snippet:-1" },
    ],
    links: [
      { rel: "canonical", href: `${WAESY_CANONICAL_ORIGIN}/noticias` },
      { rel: "alternate", type: "application/xml", href: `${WAESY_CANONICAL_ORIGIN}/sitemap-news.xml` },
    ],
  }),
  loader: async ({ location }) => {
    const activeCity = resolveActiveCity(location?.search);
    try {
      const [articles, banners, sponsors] = await Promise.all([
        listPublicArticles({ data: { limit: 60, city: activeCity } }),
        listActiveBanners({ data: { placement: "noticias", city: activeCity } }),
        listPublicNewsSponsors({ data: { limit: 12 } }),
      ]);
      return {
        articles: (articles || []) as NewsArticleDTO[],
        banners: (banners || []) as BannerDTO[],
        sponsors: (sponsors || []) as SponsorDTO[],
        activeCity: activeCity || "",
        loadError: "",
      };
    } catch (err) {
      console.error("[loader:_store.noticias.index] Unhandled error:", err);
      return {
        articles: [],
        banners: [],
        sponsors: [],
        activeCity: activeCity || "",
        loadError: "news_load_failed",
      };
    }
  },
  component: NoticiasEditorialPage,
});

function NoticiasEditorialPage() {
  const {
    articles = [],
    banners = [],
    sponsors = [],
    activeCity = "",
    loadError = "",
  } = (Route.useLoaderData?.() as any) || {};

  return (
    <WaesyNewsPortal
      initialArticles={articles}
      initialSponsors={sponsors}
      initialBanners={banners}
      initialActiveCity={activeCity}
    initialLoadError={loadError}
    />
  );
}

// Fim da página unificada de notícias
