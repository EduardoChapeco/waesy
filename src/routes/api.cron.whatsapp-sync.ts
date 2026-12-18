import { createFileRoute } from "@tanstack/react-router";
import { runCronWhatsAppSync } from "@/services/cron-workers.server";

/**
 * Worker unificado de sincronizacao, health-check e outbox WhatsApp (Evolution + Meta + Agendamentos).
 * Executado via pg_cron / Cloudflare Cron mantendo orcamento estrito de subrequests por invocacao.
 */
export async function handleCronWhatsAppSync(request: Request): Promise<Response> {
  return runCronWhatsAppSync(request);
}

export const Route = createFileRoute("/api/cron/whatsapp-sync")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => handleCronWhatsAppSync(request),
      POST: async ({ request }: { request: Request }) => handleCronWhatsAppSync(request),
    },
  },
} as never);
