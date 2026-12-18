import { createFileRoute } from "@tanstack/react-router";
import { generateMetaCatalogCsvResponse } from "@/services/catalog-feeds.server";

import type {} from "@tanstack/react-start";

export const Route = createFileRoute("/api/feed/meta.csv")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => generateMetaCatalogCsvResponse(request),
    },
  },
} as never);
