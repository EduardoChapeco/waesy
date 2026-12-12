export interface TravelGdsDiagnosticHint {
  title: string;
  egressIp: string | null;
  steps: string[];
}

/**
 * Formats an HTML error payload (e.g. WAF/Firewall 403 page) into a concise human-readable reason.
 */
export function formatWafHtmlErrorDetail(
  rawText?: string | null,
  contentType?: string | null,
): string | null {
  const text = String(rawText ?? "").trim();
  if (!text) return null;
  const ct = String(contentType ?? "").toLowerCase();
  const isHtml = ct.includes("text/html") || /^\s*(?:<!doctype\s+html|<html\b)/i.test(text);
  if (!isHtml) return null;
  const titleMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i);
  const htmlTitle = titleMatch?.[1]?.trim();
  return `Bloqueio de WAF/Firewall antes da API${htmlTitle ? ` (${htmlTitle})` : ""}. A requisição server-side (Cloudflare Workers) foi barrada antes de alcançar o servidor InfoTravel.`;
}

/**
 * Extracts an outbound egress IP (IPv4 or IPv6) reported by external GDS APIs (e.g. InfoTravel 2109).
 */
export function extractGdsEgressIp(message?: string | null): string | null {
  if (!message) return null;
  const match = message.match(/\bIP:\s*([0-9a-fA-F:.]+)\b/i);
  return match?.[1] ? match[1].trim() : null;
}

/**
 * Builds actionable remediation guidance for GDS authentication and connectivity errors.
 */
export function buildTravelGdsDiagnosticHint(params: {
  exceptionCode?: string | null;
  httpStatus?: number | null;
  message?: string | null;
}): TravelGdsDiagnosticHint | null {
  const code = params.exceptionCode ? String(params.exceptionCode).trim() : "";
  const msg = params.message ? String(params.message).trim() : "";
  const status = typeof params.httpStatus === "number" ? params.httpStatus : null;
  const egressIp = extractGdsEgressIp(msg);

  const isInvalidCreds2109 =
    code === "2109" || /usu[aá]rio\/senha inv[aá]lidos/i.test(msg);

  if (isInvalidCreds2109) {
    const steps = [
      'Confira Username, Password, Client (padrão se vazio: "CLIENT") e Agency (padrão se vazio: "2").',
      "Valide se a Base URL corresponde ao ambiente correto das credenciais (produção vs. homologação).",
    ];
    if (egressIp) {
      steps.push(
        `Se a operadora exigir whitelist de IP, libere o IP de saída ${egressIp} ou solicite acesso sem trava de IP.`,
      );
    }
    return {
      title: "Credenciais ou IP recusados pela operadora (2109)",
      egressIp,
      steps,
    };
  }

  const isWaf403 =
    (status === 403 || /\bHTTP\s*403\b/i.test(msg)) &&
    /waf|firewall|403 forbidden|<!doctype\s+html|<html\b/i.test(msg);

  if (isWaf403) {
    return {
      title: "Bloqueio de WAF/Firewall na operadora (HTTP 403)",
      egressIp,
      steps: [
        "A resposta veio em HTML do firewall/WAF antes de alcançar a API InfoTravel — não é erro de usuário/senha.",
        "Solicite à TI da operadora liberar POST /api/v1/* no WAF para requisições server-side (Cloudflare Workers) ou informe a URL dedicada da API.",
        "Enquanto a TI não libera, utilize a Extensão Chrome ou o Extrator Local (Playwright) nesta mesma página (rodam no seu IP local).",
      ],
    };
  }

  if (status === 401 || status === 403) {
    return {
      title: `Autenticação recusada (HTTP ${status})`,
      egressIp,
      steps: [
        "Verifique se o token, usuário, senha ou chave de API ainda estão ativos na operadora.",
        "Confirme o modo de autenticação selecionado (InfoTravel v1, Bearer Token ou API Key).",
      ],
    };
  }

  if (status !== null && status >= 500) {
    return {
      title: `Instabilidade no servidor da operadora (HTTP ${status})`,
      egressIp,
      steps: [
        "A requisição chegou ao endpoint externo, mas o servidor da operadora retornou erro interno.",
        "Aguarde alguns instantes e execute o teste novamente.",
      ],
    };
  }

  return null;
}
