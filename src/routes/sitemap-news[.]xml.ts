import { createFileRoute } from "@tanstack/react-router";
import { escapeXml } from "@/lib/sanitize";
import { WAESY_CANONICAL_ORIGIN } from "@/lib/seo/universal-seo-head";
import { fetchNewsSitemapArticles } from "@/services/sitemap-data.server";

import type {} from "@tanstack/react-start";

export const Route = createFileRoute("/sitemap-news.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const reqOrigin = (() => {
            try {
              const u = new URL(request.url);
              return u.origin && u.origin !== "null" ? u.origin : WAESY_CANONICAL_ORIGIN;
            } catch {
              return WAESY_CANONICAL_ORIGIN;
            }
          })();
          const finalArticles = await fetchNewsSitemapArticles();

          const itemsXml = (finalArticles || [])
            .map((art) => {
              const pubDate = art.published_at || art.created_at || new Date().toISOString();
              return `  <url>
    <loc>${reqOrigin}/noticias/${escapeXml(art.slug)}</loc>
    <news:news>
      <news:publication>
        <news:name>Waesy News</news:name>
        <news:language>pt</news:language>
      </news:publication>
      <news:publication_date>${pubDate}</news:publication_date>
      <news:title>${escapeXml(art.title)}</news:title>
    </news:news>
  </url>`;
            })
            .join("\n");

          const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${itemsXml}
</urlset>`;

          return new Response(xml, {
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control": "public, max-age=1800",
            },
          });
        } catch (err) {
          console.error("[sitemap-news.xml] Error generating Google News sitemap:", err);
          return new Response("Internal Server Error", { status: 500 });
        }
      },
    },
  },
} as never)
