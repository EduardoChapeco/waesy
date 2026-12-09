import { createFileRoute } from "@tanstack/react-router";
import { resolveIngestTokenIdentity } from "@/services/whatsapp-group-ingest.server";


function isAllowedIngestOrigin(origin: string): boolean {
  if (!origin) return false;
  if (origin.startsWith("chrome-extension://")) return true;
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol !== "https:" && protocol !== "http:") return false;
    const h = hostname.toLowerCase();
    return (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h === "waesy.com.br" ||
      h.endsWith(".waesy.com.br") ||
      h === "usewaesy.pages.dev" ||
      h.endsWith(".usewaesy.pages.dev")
    );
  } catch {
    return false;
  }
}

function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") || "";
  return {
    "access-control-allow-origin": isAllowedIngestOrigin(origin) ? origin : "null",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, OPTIONS",
    vary: "Origin",
  };
}

export const Route = createFileRoute("/api/v1/ingest/whoami")({
  server: {
    handlers: {
      OPTIONS: async ({ request }: { request: Request }) =>
        new Response(null, { status: 204, headers: cors(request) }),

      GET: async ({ request }: { request: Request }) => {
        const headers = cors(request);
        const auth = await resolveIngestTokenIdentity(request);
        if (!auth.ok) return Response.json({ entitlement: false, error: auth.error }, { status: auth.status, headers });
        return Response.json(
          {
            entitlement: true,
            store: auth.store.name,
            storeInfo: auth.store,
            scopes: auth.scopes,
          },
          { headers },
        );
      },
    },
  },
} as never);

