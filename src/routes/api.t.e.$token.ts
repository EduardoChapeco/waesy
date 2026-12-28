/**
 * api.t.e.$token.ts — Public 1x1 Transparent GIF Email Open Tracking Pixel.
 *
 * Security & LGPD:
 * - Validates strict token format (alphanumeric/hex, 16..128 chars).
 * - Hashes IP with SHA-256 (never stores raw IP).
 * - Detects Apple Mail Privacy Protection / Gmail Image Proxy prefetch.
 * - Uses service_role RPC `record_email_open_pixel` without exposing SELECT on the table.
 * - Returns non-cacheable 1x1 transparent GIF in all cases so email clients never break.
 */

import { createFileRoute } from "@tanstack/react-router";

// Valid 43-byte transparent 1x1 GIF89a
const TRANSPARENT_GIF_1X1 = Uint8Array.from(
  atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"),
  (c) => c.charCodeAt(0),
);

const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{16,128}$/;

function isPrefetchProxyUserAgent(ua: string): boolean {
  const lower = ua.toLowerCase();
  return (
    lower.includes("googleimageproxy") ||
    lower.includes("applemail") ||
    lower.includes("mozilla/5.0 (compatible; yahoo") ||
    lower.includes("bingpreview")
  );
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function gifResponse(): Response {
  return new Response(TRANSPARENT_GIF_1X1, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Content-Length": String(TRANSPARENT_GIF_1X1.byteLength),
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const Route = createFileRoute("/api/t/e/$token")({
  server: {
    handlers: {
      GET: async ({
        request,
        params,
      }: {
        request: Request;
        params: { token: string };
      }) => {
        const rawToken = String(params?.token || "").replace(/\.gif$/i, "").trim();
        if (!TOKEN_PATTERN.test(rawToken)) {
          return gifResponse();
        }

        try {
          const userAgent = (request.headers.get("user-agent") || "").slice(0, 512);
          const rawIp =
            request.headers.get("cf-connecting-ip") ||
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
            "";
          const ipHash = rawIp ? await sha256Hex(`waesy-pixel-v1:${rawIp}`) : null;
          const isProxy = isPrefetchProxyUserAgent(userAgent);

          const { getServerClient } = await import("@/lib/supabase");
          const supabase = getServerClient();
          await supabase.rpc("record_email_open_pixel", {
            p_tracking_token: rawToken,
            p_ip_hash: ipHash,
            p_user_agent: userAgent || null,
            p_is_proxy: isProxy,
          });
        } catch (err) {
          console.warn("[api/t/e/$token] pixel tracking warning:", err);
        }

        return gifResponse();
      },
    },
  },
} as never);
