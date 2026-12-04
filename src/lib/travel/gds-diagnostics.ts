export interface TravelGdsDiagnosticHint {
  title: string;
  egressIp: string | null;
  steps: string[];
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
