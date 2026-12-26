/**
 * extension-bearer-auth.server.ts — Zero-Trust Bearer Token Verifier for Waesy Copilot Extension MV3.
 *
 * Validates `Authorization: Bearer wext_<64-hex>` against `public.extension_session_tokens`
 * by SHA-256 hash, enforcing `revoked_at IS NULL`, `expires_at > now()`, and required scopes.
 */

import { getServerClient } from "@/lib/supabase";

export type ExtensionTokenAuthResult =
  | {
      ok: true;
      tokenId: string;
      storeId: string;
      profileId: string;
      scopes: string[];
    }
  | {
      ok: false;
      status: 401 | 403;
      error: string;
    };

const TOKEN_FORMAT_RX = /^wext_[0-9a-f]{64}$/i;

export async function hashExtensionToken(rawToken: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawToken));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function extractBearerExtensionToken(request: Request): string | null {
  const auth = request.headers.get("authorization") || "";
  const match = auth.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return TOKEN_FORMAT_RX.test(token) ? token : null;
}

export function isAllowedExtensionOrigin(origin: string): boolean {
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

export function buildExtensionCorsHeaders(
  request: Request,
  methods = "GET, POST, OPTIONS",
): Record<string, string> {
  const origin = request.headers.get("origin") || "";
  return {
    "access-control-allow-origin": isAllowedExtensionOrigin(origin) ? origin : "null",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": methods,
    vary: "Origin",
    "cache-control": "private, no-store",
  };
}

export async function verifyExtensionBearerRequest(
  request: Request,
  requiredScope?: string,
  deps?: {
    lookupToken?: (tokenHash: string) => Promise<{
      id: string;
      store_id: string;
      profile_id: string;
      scopes: string[] | null;
      expires_at: string;
      revoked_at: string | null;
    } | null>;
    touchLastUsed?: (tokenId: string) => Promise<void>;
    verifyMembership?: (storeId: string, profileId: string) => Promise<boolean>;
  },
): Promise<ExtensionTokenAuthResult> {
  const rawToken = extractBearerExtensionToken(request);
  if (!rawToken) {
    return { ok: false, status: 401, error: "Token Bearer da extensão ausente ou malformado." };
  }

  const tokenHash = await hashExtensionToken(rawToken);

  const row = deps?.lookupToken
    ? await deps.lookupToken(tokenHash)
    : await (async () => {
        const supabase = getServerClient();
        const { data } = await supabase
          .from("extension_session_tokens")
          .select("id, store_id, profile_id, scopes, expires_at, revoked_at")
          .eq("token_hash", tokenHash)
          .maybeSingle();
        return data as any;
      })();

  if (!row) {
    return { ok: false, status: 401, error: "Token de extensão inválido." };
  }

  if (row.revoked_at) {
    return { ok: false, status: 401, error: "Token de extensão revogado." };
  }

  const expMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expMs) || expMs <= Date.now()) {
    return { ok: false, status: 401, error: "Token de extensão expirado." };
  }

  const scopes = Array.isArray(row.scopes) ? row.scopes : [];
  if (requiredScope && !scopes.includes(requiredScope)) {
    return {
      ok: false,
      status: 403,
      error: `Escopo insuficiente: requerido "${requiredScope}".`,
    };
  }

  const isActiveMember = deps?.verifyMembership
    ? await deps.verifyMembership(row.store_id, row.profile_id)
    : await (async () => {
        const supabase = getServerClient();
        const { data: member } = await supabase
          .from("workspace_members")
          .select("id, status")
          .eq("store_id", row.store_id)
          .eq("user_id", row.profile_id)
          .maybeSingle();
        if (!member) return false;
        const st = String((member as any).status || "active").toLowerCase();
        return st === "active" || st === "accepted" || st === "confirmed";
      })();

  if (!isActiveMember) {
    return {
      ok: false,
      status: 403,
      error: "Membro não está mais ativo nesta loja.",
    };
  }

  try {
    if (deps?.touchLastUsed) {
      await deps.touchLastUsed(row.id);
    } else {
      const supabase = getServerClient();
      await supabase
        .from("extension_session_tokens")
        .update({ last_used_at: new Date().toISOString() })
        .eq("id", row.id);
    }
  } catch {
    // non-fatal telemetry update
  }

  return {
    ok: true,
    tokenId: row.id,
    storeId: row.store_id,
    profileId: row.profile_id,
    scopes,
  };
}
