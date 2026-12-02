/**
 * Utilitario canonico unico para normalizacao de telefones WhatsApp (E.164 + 9o digito BR),
 * variantes de busca (com e sem 9o digito, com e sem '+'), extracao de @lid/@g.us e
 * calculo deterministico de canonical_key identico ao SQL compute_chat_thread_canonical_key().
 */

export function extractWhatsAppGroupJid(raw?: string | null): string | null {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return null;
  if (value.endsWith("@g.us")) return value;
  return null;
}

export function extractWhatsAppLidJid(raw?: string | null): string | null {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return null;
  if (value.endsWith("@lid")) return value;
  return null;
}

/**
 * Converte qualquer representacao telefonica (JID @s.whatsapp.net, @c.us, E.164 ou nacional BR)
 * para digitos canonicos com DDI 55 e 9o digito em celulares brasileiros.
 * Retorna string vazia se a entrada for @lid, @g.us ou nao contiver telefone valido (10..15 digitos).
 */
export function canonicalizeWhatsAppPhoneDigits(raw?: string | null): string {
  const trimmed = String(raw ?? "").trim().toLowerCase();
  if (!trimmed) return "";
  if (trimmed.endsWith("@lid") || trimmed.endsWith("@g.us") || trimmed.includes("@broadcast")) {
    return "";
  }

  const hasExplicitInternationalContext =
    trimmed.includes("@") || trimmed.startsWith("+") || trimmed.startsWith("00");

  const head = trimmed.includes("@") ? trimmed.split("@")[0] ?? "" : trimmed;
  // Remove sufixo de device Baileys (ex: 5511999998888:14)
  const withoutDevice = head.includes(":") ? head.split(":")[0] ?? "" : head;
  let digits = withoutDevice.replace(/\D/g, "");
  if (!digits) return "";

  // Remove prefixo 00 internacional ou 0 de operadora nacional
  if (digits.startsWith("00") && digits.length > 11) {
    digits = digits.slice(2);
  } else if (!hasExplicitInternationalContext && digits.startsWith("0") && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }

  // Numero nacional BR digitado sem '+' e sem '@s.whatsapp.net' (DDD + 8 ou 9 digitos) -> adiciona DDI 55
  if (!hasExplicitInternationalContext && (digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    digits = `55${digits}`;
  }

  // Celular BR com 12 digitos (55 + DDD + [6-9]XXXXXXX) -> insere o 9o digito canonico
  if (
    digits.length === 12 &&
    digits.startsWith("55") &&
    /^[6-9]$/.test(digits.charAt(4))
  ) {
    digits = `${digits.slice(0, 4)}9${digits.slice(4)}`;
  }

  if (digits.length < 10 || digits.length > 15) {
    return "";
  }

  return digits;
}

/**
 * Retorna telefone canonico em formato E.164 (`+<digits>`) ou `null` quando invalido/@lid/@g.us.
 */
export function canonicalizeWhatsAppPhoneE164(raw?: string | null): string | null {
  const digits = canonicalizeWhatsAppPhoneDigits(raw);
  return digits ? `+${digits}` : null;
}

/**
 * Gera todas as variantes equivalentes de um telefone (E.164, sem '+', com 9o digito e sem 9o digito BR)
 * para consultas `.in(...)` em tabelas legadas que podem conter qualquer formato.
 */
export function buildCanonicalPhoneVariants(raw?: string | null): string[] {
  const canonicalDigits = canonicalizeWhatsAppPhoneDigits(raw);
  const rawTrimmed = String(raw ?? "").trim();
  const variants = new Set<string>();

  if (rawTrimmed && !rawTrimmed.includes("@")) {
    variants.add(rawTrimmed);
  }

  if (!canonicalDigits) {
    return Array.from(variants);
  }

  variants.add(canonicalDigits);
  variants.add(`+${canonicalDigits}`);

  // Se for celular BR de 13 digitos (55 + DDD + 9 + [6-9]XXXXXXX), inclui variante legada de 12 digitos
  if (
    canonicalDigits.length === 13 &&
    canonicalDigits.startsWith("55") &&
    canonicalDigits.charAt(4) === "9" &&
    /^[6-9]$/.test(canonicalDigits.charAt(5))
  ) {
    const legacy12 = `${canonicalDigits.slice(0, 4)}${canonicalDigits.slice(5)}`;
    variants.add(legacy12);
    variants.add(`+${legacy12}`);
    // Tambem inclui formatos locais sem 55 caso algum registro antigo tenha salvo apenas DDD+numero
    const local11 = canonicalDigits.slice(2);
    const local10 = legacy12.slice(2);
    variants.add(local11);
    variants.add(local10);
  }

  return Array.from(variants);
}

/**
 * Espelha exatamente `public.compute_chat_thread_canonical_key` do Postgres
 * para recuperacao deterministica em colisoes `23505` e pre-lookup.
 */
export function computeWhatsAppThreadCanonicalKey(params: {
  storeId?: string | null;
  contextType?: string | null;
  threadType?: string | null;
  entityId?: string | null;
  phone?: string | null;
  whatsappJid?: string | null;
  whatsappLid?: string | null;
  groupJid?: string | null;
  isGroup?: boolean;
}): string | null {
  const storeId = String(params.storeId ?? "").trim().toLowerCase();
  if (!storeId) return null;
  if ((params.contextType ?? "whatsapp") !== "whatsapp") return null;

  const threadType = String(params.threadType ?? "dm").trim().toLowerCase();
  if (["channel", "ai_assistant", "copilot", "project"].includes(threadType)) {
    return null;
  }

  const jid = String(params.whatsappJid || params.entityId || "").trim().toLowerCase();
  const groupDigitsOnly = String(params.groupJid || params.whatsappJid || params.entityId || "").replace(/\D/g, "");
  if (
    threadType === "group" ||
    jid.endsWith("@g.us") ||
    params.isGroup === true ||
    /^120363\d{10,}$/.test(groupDigitsOnly)
  ) {
    const candidates = [params.groupJid, params.whatsappJid, params.entityId];
    for (const raw of candidates) {
      const clean = String(raw || "").trim().toLowerCase();
      if (clean.endsWith("@g.us")) {
        return `${storeId}|group|${clean}`;
      }
    }
    if (/^120363\d{10,}$/.test(groupDigitsOnly)) {
      return `${storeId}|group|${groupDigitsOnly}@g.us`;
    }
    return null;
  }

  const phoneDigits = canonicalizeWhatsAppPhoneDigits(
    params.phone || (!jid.endsWith("@lid") ? jid : ""),
  );
  if (phoneDigits) {
    return `${storeId}|dm|${phoneDigits}`;
  }

  const lid =
    extractWhatsAppLidJid(jid) ??
    extractWhatsAppLidJid(params.whatsappLid) ??
    extractWhatsAppLidJid(params.entityId);
  if (lid) {
    return `${storeId}|lid|${lid}`;
  }

  return null;
}
