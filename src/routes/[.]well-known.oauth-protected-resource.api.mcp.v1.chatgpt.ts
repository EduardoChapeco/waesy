import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
export const Route = createFileRoute("/.well-known/oauth-protected-resource/api/mcp/v1/chatgpt")({
  server: {
    handlers: {
      GET: async () => (await import("@/services/chatgpt-mcp.server")).chatGptMcpMetadata(),
    },
  },
} as never);
