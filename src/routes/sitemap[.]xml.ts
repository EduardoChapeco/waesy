import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

import { PUBLIC_ROUTES } from "@/lib/routes";
import { fetchMainSitemapDynamicPaths } from "@/services/sitemap-data.server";

const BASE_URL = "https://waesy.com.br";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const url = new URL(request.url);
        const section = url.searchParams.get("section");
        const page = parseInt(url.searchParams.get("page") || "1", 10);
        const PAGE_SIZE = 10000;

        // Static indexable routes
        const staticPaths = [
          ...PUBLIC_ROUTES.filter(
            (r) => !r.dynamic && !r.path.startsWith("/checkout") && r.path !== "/carrinho",
          ).map((r) => r.path),
          "/about",
          "/sobre",
          "/contact",
          "/privacy",
          "/developers",
          "/docs",
          "/llms.txt",
          "/concursos",
          "/comunidades",
          "/places",
          "/receitas",
        ];

        let dynamicPaths: string[] = [];

        try {
          void section;
          dynamicPaths = await fetchMainSitemapDynamicPaths(page, PAGE_SIZE);
        } catch (e) {
          console.error("Error generating dynamic sitemap paths:", e);
        }

        const allPaths = [...staticPaths, ...dynamicPaths];

        const urls = allPaths
          .map(
            (p) =>
              `  <url>\n    <loc>${BASE_URL}${p}</loc>\n    <changefreq>weekly</changefreq>\n  </url>`,
          )
          .join("\n");

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            "X-Robots-Tag": "noindex",
          },
        });
      },
    },
  },
} as never)
