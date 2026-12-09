import { createFileRoute } from "@tanstack/react-router";
import { fetchEmpresasSitemapData } from "@/services/sitemap-data.server";
import type {} from "@tanstack/react-start";

const BASE_URL = "https://waesy.com.br";

export const Route = createFileRoute("/sitemap-empresas.xml")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        try {
          const url = new URL(request.url);
          const siteOrigin = url.origin && !url.origin.includes("localhost") ? url.origin : BASE_URL;

          const { stores, directoryListings } = await fetchEmpresasSitemapData();

          const seen = new Set<string>();
          let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
          xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

          for (const s of stores) {
              const lastMod = s.updated_at
                ? new Date(s.updated_at).toISOString().slice(0, 10)
                : new Date().toISOString().slice(0, 10);

              if (s.slug && !seen.has(s.slug)) {
                seen.add(s.slug);
                xml += `  <url>\n`;
                xml += `    <loc>${siteOrigin}/loja/${encodeURIComponent(s.slug)}</loc>\n`;
                xml += `    <lastmod>${lastMod}</lastmod>\n`;
                xml += `    <changefreq>daily</changefreq>\n`;
                xml += `    <priority>0.9</priority>\n`;
                xml += `  </url>\n`;
              }

              const dirKey = s.slug || s.id;
              if (dirKey && !seen.has(`dir_${dirKey}`)) {
                seen.add(`dir_${dirKey}`);
                xml += `  <url>\n`;
                xml += `    <loc>${siteOrigin}/diretorio/${encodeURIComponent(dirKey)}</loc>\n`;
                xml += `    <lastmod>${lastMod}</lastmod>\n`;
                xml += `    <changefreq>weekly</changefreq>\n`;
                xml += `    <priority>0.7</priority>\n`;
                xml += `  </url>\n`;
              }
          }

          for (const d of directoryListings) {
              const lastMod = d.updated_at
                ? new Date(d.updated_at).toISOString().slice(0, 10)
                : new Date().toISOString().slice(0, 10);
              const assocStore = Array.isArray((d as any).stores) ? (d as any).stores[0] : (d as any).stores;
              const placeKey = assocStore?.slug || d.id;

              if (placeKey && !seen.has(`place_${placeKey}`)) {
                seen.add(`place_${placeKey}`);
                xml += `  <url>\n`;
                xml += `    <loc>${siteOrigin}/places/${encodeURIComponent(placeKey)}</loc>\n`;
                xml += `    <lastmod>${lastMod}</lastmod>\n`;
                xml += `    <changefreq>weekly</changefreq>\n`;
                xml += `    <priority>0.7</priority>\n`;
                xml += `  </url>\n`;
              }
          }

          xml += `</urlset>`;

          return new Response(xml, {
            status: 200,
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control": "public, max-age=43200",
              "X-Robots-Tag": "noindex",
            },
          });
        } catch (e: unknown) {
          console.error("[sitemap-empresas.xml] Exception:", e);
          return new Response("Internal Server Error", { status: 500 });
        }
      },
    },
  },
});
