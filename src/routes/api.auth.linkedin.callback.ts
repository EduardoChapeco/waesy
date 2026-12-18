import { createFileRoute } from "@tanstack/react-router";
import { handleLinkedInAuthCallback } from "@/services/linkedin-auth-callback.server";

export const Route = createFileRoute("/api/auth/linkedin/callback")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) =>
        handleLinkedInAuthCallback(request),
    },
  },
} as never);
