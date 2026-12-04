import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/webhooks/whatsapp/wasender/$instance")({
  server: {
    handlers: {
      POST: async ({ request, params }: { request: Request; params: { instance: string } }) => {
        const { handleUnofficialWhatsAppWebhook } = await import("@/services/whatsapp-provider-webhook.server");
        return handleUnofficialWhatsAppWebhook(request, "wasender_api", params.instance);
      },
    },
  },
} as never);
