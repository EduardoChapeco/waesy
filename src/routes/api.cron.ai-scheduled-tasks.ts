import { createFileRoute } from "@tanstack/react-router";
import { runCronScheduledTasks } from "@/services/cron-workers.server";

export async function handleCronScheduledTasks(
  request: Request,
): Promise<Response> {
  return runCronScheduledTasks(request);
}

export const Route = createFileRoute("/api/cron/ai-scheduled-tasks")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) =>
        handleCronScheduledTasks(request),
      POST: async ({ request }: { request: Request }) =>
        handleCronScheduledTasks(request),
    },
  },
} as never);
