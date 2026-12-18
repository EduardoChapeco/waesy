import { createFileRoute } from "@tanstack/react-router";
import { handleInboundEmailWebhook } from "@/services/email-inbound-webhook.server";

export { handleInboundEmailWebhook };

export const Route = createFileRoute("/api/webhooks/email-inbound")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => handleInboundEmailWebhook(request),
    },
  },
} as never);
