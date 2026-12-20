import { createFileRoute } from "@tanstack/react-router";
import { handleProcessAiMediaJobs } from "@/services/ai-media-jobs-worker.server";

export { handleProcessAiMediaJobs };

export const Route = createFileRoute("/api/ai/jobs/process")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) =>
        handleProcessAiMediaJobs(request),
    },
  },
} as never);
