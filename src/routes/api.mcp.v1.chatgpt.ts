import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
const handle = async ({ request }: { request: Request }) =>
  (await import("@/services/chatgpt-mcp.server")).handleChatGptMcp(request);
export const Route = createFileRoute("/api/mcp/v1/chatgpt")({
  server: { handlers: { POST: handle, GET: handle, DELETE: handle } },
} as never);
