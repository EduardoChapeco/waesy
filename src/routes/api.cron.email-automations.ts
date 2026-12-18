import { createFileRoute } from "@tanstack/react-router";
import { runCronEmailAutomations } from "@/services/cron-workers.server";

export async function handleCronEmailAutomations(request: Request): Promise<Response> {
  return runCronEmailAutomations(request);
}

export const Route = createFileRoute("/api/cron/email-automations")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => handleCronEmailAutomations(request),
      POST: async ({ request }: { request: Request }) => handleCronEmailAutomations(request),
    },
  },
} as never);
