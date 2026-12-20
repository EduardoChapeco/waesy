import { createFileRoute } from "@tanstack/react-router";
import { runCronAiTasks } from "@/services/cron-workers.server";

/**
 * Worker autenticado para retomar checkpoints duráveis do Copilot em background
 * (`copilot_executions` com status='paused', current_phase='PARTIAL_RESULT' e state.autoResume=true).
 */
export async function handleCronAiTasks(request: Request): Promise<Response> {
  return runCronAiTasks(request);
}

export const Route = createFileRoute("/api/cron/ai-tasks")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => handleCronAiTasks(request),
      POST: async ({ request }: { request: Request }) => handleCronAiTasks(request),
    },
  },
} as never);
