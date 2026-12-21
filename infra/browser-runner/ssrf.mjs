import dns from "node:dns/promises";
import net from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "metadata.aws.internal",
  "instance-data",
  "169.254.169.254",
]);

function normalizeIpv4(ip) {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return parts;
}

/**
 * Classifies IPv4 / IPv6 (including IPv4-mapped IPv6) as private, loopback,
 * link-local, metadata, multicast, or otherwise non-routable.
 */
export function isPrivateOrReservedIp(rawIp) {
  const cleaned = String(rawIp || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!cleaned) return true;

  const ipVersion = net.isIP(cleaned);
  if (ipVersion === 4) {
    const octets = normalizeIpv4(cleaned);
    if (!octets) return true;
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // RFC1918
    if (a === 127) return true; // loopback
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (ipVersion === 6) {
    if (cleaned === "::" || cleaned === "::1") return true;
    if (cleaned.startsWith("::ffff:")) {
      const mapped = cleaned.slice(7);
      return isPrivateOrReservedIp(mapped);
    }
    if (cleaned.startsWith("fe80:") || cleaned.startsWith("fe9") || cleaned.startsWith("fea") || cleaned.startsWith("feb")) {
      return true; // link-local
    }
    if (cleaned.startsWith("fc") || cleaned.startsWith("fd")) return true; // ULA
    if (cleaned.startsWith("ff")) return true; // multicast
    return false;
  }

  return true;
}

function isObfuscatedNumericHost(hostname) {
  // Blocks decimal integer IPs (e.g. 2130706433), hex (0x7f000001), or octal dotted forms
  if (/^\d+$/.test(hostname)) return true;
  if (/^0x[0-9a-f]+$/i.test(hostname)) return true;
  if (/^0\d+(\.\d+){1,3}$/.test(hostname)) return true;
  return false;
}

export function isHostAllowedByList(rawUrl, startUrl, allowedHosts = []) {
  if (!Array.isArray(allowedHosts) || allowedHosts.length === 0) return true;
  let targetHost;
  let startHost;
  try {
    targetHost = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    startHost = new URL(startUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  const matchDomain = (host, allowed) => {
    const clean = String(allowed || "").trim().toLowerCase().replace(/^www\./, "");
    if (!clean) return false;
    return host === clean || host.endsWith(`.${clean}`);
  };
  if (matchDomain(targetHost, startHost)) return true;
  return allowedHosts.some((entry) => matchDomain(targetHost, entry));
}

/**
 * Validates protocol, credentials, hostname patterns, literal IPs, and DNS records
 * against SSRF. Fail-closed on DNS errors.
 */
export async function assertPublicUrlWithDns(rawUrl, options = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    throw new Error("URL inválida.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Protocolo não permitido: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credenciais embutidas na URL não são permitidas.");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new Error("Host ausente na URL.");
  }
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    isObfuscatedNumericHost(hostname)
  ) {
    throw new Error(`Host bloqueado por política SSRF: ${hostname}`);
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error(`IP privado ou reservado bloqueado por política SSRF: ${hostname}`);
    }
    return parsed;
  }

  const lookupFn = options.dnsLookup || ((host) => dns.lookup(host, { all: true, verbatim: true }));
  let records;
  try {
    records = await lookupFn(hostname);
  } catch {
    throw new Error(`Falha ao resolver DNS para ${hostname} (fail-closed).`);
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new Error(`DNS sem endereços válidos para ${hostname}.`);
  }

  for (const record of records) {
    const addr = typeof record === "string" ? record : record?.address;
    if (isPrivateOrReservedIp(addr)) {
      throw new Error(`Host ${hostname} resolve para IP privado/reservado (${addr}).`);
    }
  }

  return parsed;
}
