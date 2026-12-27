import { createFileRoute } from "@tanstack/react-router";
import { readCookieFromRequest } from "@/lib/http-cookies";
import { normalizeInternalReturnPath } from "@/lib/return-path";
import { getSSRClient } from "@/lib/server-access";
import { mergeGuestCartLogic } from "@/services/cart-helpers";
import { getResponseHeaders } from "@tanstack/start-server-core";

import type {} from "@tanstack/react-start";
export const Route = createFileRoute("/api/auth/callback")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const next = normalizeInternalReturnPath(url.searchParams.get("next"), "/");

        // Extract guest session token and response headers BEFORE async bounds
        const guestSessionToken = readCookieFromRequest(request, "waesy_guest_session");
        let capturedResHeaders: Headers | null = null;
        try {
          capturedResHeaders = (getResponseHeaders() as unknown as Headers) || null;
        } catch {
          capturedResHeaders = null;
        }

        if (code) {
          const supabase = await getSSRClient(capturedResHeaders);
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            console.error("[api.auth.callback] Falha no exchangeCodeForSession:", error.message);
          }
          if (!error && data.session) {
            let resolvedDestination = next;
            let memberStoreId: string | null = null;
            try {
              const { ensureOAuthCustomerProfile, findMemberStoreIdForUser } = await import(
                "@/services/auth-callbacks.server"
              );
              const userMeta = (data.session.user?.user_metadata || {}) as Record<string, any>;
              await ensureOAuthCustomerProfile({
                userId: data.session.user.id,
                fullName: userMeta.full_name || userMeta.name || null,
                avatarUrl: userMeta.avatar_url || userMeta.picture || null,
              });
              memberStoreId = await findMemberStoreIdForUser(data.session.user.id);
              if (memberStoreId && (!resolvedDestination || resolvedDestination === "/")) {
                resolvedDestination = "/auth/portal-selector";
              }
            } catch (wmErr) {
              console.warn("[api.auth.callback] Aviso ao verificar vínculo workspace_members:", wmErr);
            }

            try {
              const { clearIdentityCache } = await import("@/lib/server-access");
              clearIdentityCache();
            } catch (cacheErr) {
              console.warn("[api.auth.callback] Falha ao limpar cache de identidade:", cacheErr);
            }
            try {
              await mergeGuestCartLogic(
                data.session.user.id,
                data.session.access_token,
                guestSessionToken,
              );
            } catch (err) {
              console.error("[api.auth.callback] Falha ao mesclar carrinho após OAuth:", err);
            }

            const headers = new Headers();
            headers.set("Location", resolvedDestination);
            if (memberStoreId) {
              const isProd = process.env.NODE_ENV === "production";
              const secureAttr = isProd ? "; Secure" : "";
              const maxAge = 60 * 60 * 24 * 365;
              const { resolveCanonicalCookieDomain } = await import("@/lib/vertical-subsystems");
              const cookieDomain = resolveCanonicalCookieDomain(request.headers.get("host") || "");
              const domainAttr = cookieDomain ? `; Domain=${cookieDomain}` : "";
              headers.append("Set-Cookie", `waesy_active_context=store; Path=/; Max-Age=${maxAge}; SameSite=Lax${domainAttr}${secureAttr}`);
              headers.append("Set-Cookie", `waesy_active_tenant=${encodeURIComponent(memberStoreId)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${domainAttr}${secureAttr}`);
              headers.append("Set-Cookie", `waesy_store_id=${encodeURIComponent(memberStoreId)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${domainAttr}${secureAttr}`);
            }
            try {
              const resHeaders = capturedResHeaders || getResponseHeaders();
              if (resHeaders) {
                const setCookies =
                  typeof (resHeaders as any).getSetCookie === "function"
                    ? ((resHeaders as any).getSetCookie() as string[])
                    : [];
                if (setCookies.length > 0) {
                  for (const sc of setCookies) {
                    if (sc) headers.append("Set-Cookie", sc);
                  }
                } else {
                  const sc = resHeaders.get("set-cookie");
                  if (sc) headers.append("Set-Cookie", sc);
                }
              }
            } catch (headerErr) {
              console.warn("[api.auth.callback] Falha ao encaminhar Set-Cookie:", headerErr);
            }

            return new Response(null, {
              status: 302,
              headers,
            }) as any;
          }
        }

        // Return the user to an error page with instructions
        return new Response(null, {
          status: 302,
          headers: { Location: "/entrar?error=auth-callback-failed" },
        }) as any;
      },
    },
  },
} as never)
