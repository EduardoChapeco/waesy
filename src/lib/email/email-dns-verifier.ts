/**
 * email-dns-verifier.ts — Verificação Real de DNS (MX, SPF, DKIM, DMARC) via DoH
 */

export interface DnsRecordCheckResult {
  type: "MX" | "SPF" | "DKIM" | "DMARC";
  host: string;
  status: "pass" | "warn" | "fail";
  records: string[];
  recommendation: string;
}

export interface EmailDomainDnsReport {
  domain: string;
  checkedAt: string;
  readyToSend: boolean;
  readyToReceive: boolean;
  checks: DnsRecordCheckResult[];
}

async function queryDohTxtOrMx(name: string, type: "MX" | "TXT"): Promise<string[]> {
  try {
    const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
    const res = await fetch(url, {
      headers: { Accept: "application/dns-json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const json = (await res.json().catch(() => null)) as { Answer?: Array<{ data?: string }> } | null;
    return (json?.Answer || [])
      .map((a) => String(a.data || "").replace(/^"|"$/g, "").trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function verifyEmailDomainDns(
  rawDomain: string,
  dkimSelector = "resend",
): Promise<EmailDomainDnsReport> {
  const domain = String(rawDomain || "")
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .trim();

  if (!domain || !domain.includes(".")) {
    throw new Error("Domínio inválido para verificação DNS.");
  }

  const [mxRecords, rootTxt, dmarcTxt, dkimTxt] = await Promise.all([
    queryDohTxtOrMx(domain, "MX"),
    queryDohTxtOrMx(domain, "TXT"),
    queryDohTxtOrMx(`_dmarc.${domain}`, "TXT"),
    queryDohTxtOrMx(`${dkimSelector}._domainkey.${domain}`, "TXT"),
  ]);

  const spfRecords = rootTxt.filter((r) => r.toLowerCase().includes("v=spf1"));
  const dmarcRecords = dmarcTxt.filter((r) => r.toLowerCase().includes("v=dmarc1"));
  const dkimRecords = dkimTxt.filter((r) => r.toLowerCase().includes("v=dkim1") || r.toLowerCase().includes("p="));

  const checks: DnsRecordCheckResult[] = [
    {
      type: "MX",
      host: domain,
      status: mxRecords.length > 0 ? "pass" : "fail",
      records: mxRecords,
      recommendation:
        mxRecords.length > 0
          ? "MX configurado para recebimento."
          : `Adicione registro MX apontando para seu servidor de entrada (ex: route1.mx.cloudflare.net ou mail.${domain}).`,
    },
    {
      type: "SPF",
      host: domain,
      status: spfRecords.length > 0 ? "pass" : "fail",
      records: spfRecords,
      recommendation:
        spfRecords.length > 0
          ? "SPF ativo."
          : `Adicione registro TXT: "v=spf1 include:_spf.resend.com ~all"`,
    },
    {
      type: "DKIM",
      host: `${dkimSelector}._domainkey.${domain}`,
      status: dkimRecords.length > 0 ? "pass" : "warn",
      records: dkimRecords,
      recommendation:
        dkimRecords.length > 0
          ? "Chave DKIM localizada."
          : `Adicione o registro TXT/CNAME DKIM fornecido pelo Resend/cPanel em ${dkimSelector}._domainkey.${domain}.`,
    },
    {
      type: "DMARC",
      host: `_dmarc.${domain}`,
      status: dmarcRecords.length > 0 ? "pass" : "warn",
      records: dmarcRecords,
      recommendation:
        dmarcRecords.length > 0
          ? "Política DMARC publicada."
          : `Recomendado publicar TXT em _dmarc.${domain}: "v=DMARC1; p=quarantine; rua=mailto:dmarc@${domain}"`,
    },
  ];

  return {
    domain,
    checkedAt: new Date().toISOString(),
    readyToSend: spfRecords.length > 0,
    readyToReceive: mxRecords.length > 0,
    checks,
  };
}
