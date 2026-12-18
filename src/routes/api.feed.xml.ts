import { createFileRoute } from "@tanstack/react-router";
import { generateCatalogXmlFeedResponse } from "@/services/catalog-feeds.server";

import type {} from "@tanstack/react-start";

export const Route = createFileRoute("/api/feed/xml")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => generateCatalogXmlFeedResponse(request),
    },
  },
} as never);
