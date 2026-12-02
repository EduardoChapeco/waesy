import { validateBrandSourceUrl } from "@/lib/brand-source-url";

export interface SafeEdgeFetchOptions extends Omit<RequestInit, "redirect"> {
  fetchImpl?: typeof fetch;
  /**
   * Maximum number of 3xx redirects to follow manually after validating each
   * Location header with `validateUrl`. Set to 0 to reject any 3xx redirect.
   */
  maxRedirects?: number;
  /**
   * URL validator applied to the initial URL and every 3xx redirect Location.
   * Defaults to `validateBrandSourceUrl` (HTTPS public origin anti-SSRF guard).
   */
  validateUrl?: (url: string) => URL;
}

/**
 * Cloudflare Workers / Edge-compatible fetch wrapper.
 *
 * Always passes `redirect: "manual"` and explicitly inspects `3xx` status codes,
 * validating every `Location` header through the anti-SSRF guard before following
 * or rejecting the redirect.
 */
export async function safeEdgeFetch(
  input: string | URL,
  options: SafeEdgeFetchOptions = {},
): Promise<Response> {
  const {
    fetchImpl = fetch,
    maxRedirects = 3,
    validateUrl = validateBrandSourceUrl,
    ...init
  } = options;

  let currentUrl = validateUrl(typeof input === "string" ? input : input.toString());

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetchImpl(currentUrl.toString(), {
      ...init,
      redirect: "manual",
    });

    if (response.status >= 300 && response.status < 400) {
      if (hop >= maxRedirects) {
        throw new Error(
          maxRedirects === 0
            ? `Redirecionamento HTTP (${response.status}) bloqueado por política de segurança.`
            : `Limite máximo de redirecionamentos (${maxRedirects}) excedido.`,
        );
      }

      const rawLocation = response.headers.get("location")?.trim();
      if (!rawLocation) {
        throw new Error(`Resposta HTTP ${response.status} sem cabeçalho Location válido.`);
      }

      const resolvedLocation = new URL(rawLocation, currentUrl).toString();
      currentUrl = validateUrl(resolvedLocation);
      continue;
    }

    return response;
  }

  throw new Error("Falha ao concluir requisição HTTP segura.");
}
