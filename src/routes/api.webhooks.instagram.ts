import { createFileRoute } from "@tanstack/react-router";
import {
  handleInstagramWebhookGet,
  handleInstagramWebhookPost,
} from "@/services/instagram-webhook.server";

export const Route = createFileRoute("/api/webhooks/instagram")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) =>
        handleInstagramWebhookGet(request),
      POST: async ({ request }: { request: Request }) =>
        handleInstagramWebhookPost(request),
    },
  },
} as never);
