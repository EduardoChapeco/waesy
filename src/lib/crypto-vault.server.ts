/**
 * crypto-vault.server.ts — Módulo de Criptografia AES-256-GCM para Cofre de Credenciais
 *
 * SERVER ONLY — nunca importar em componentes React ou código cliente.
 *
 * Implementa criptografia simétrica real (AES-256-GCM) com autenticação (AEAD).
 * Substitui o uso indevido de base64 como "criptografia" no secret_vault.
 *
 * Padrão de segurança: NIST SP 800-38D (AES-GCM)
 * - Chave mestra: 256 bits (32 bytes) derivada de VAULT_MASTER_KEY env var
 * - IV: 96 bits (12 bytes) gerado aleatoriamente por operação
 * - Auth Tag: 128 bits (16 bytes) — garante integridade e autenticidade
 *
 * Formato de armazenamento: `iv_hex:authtag_hex:ciphertext_hex`
 * (tudo hex para máxima compatibilidade com TEXT no Postgres)
 */

import { createCipheriv, createDecipheriv, createHmac, randomBytes, createHash, timingSafeEqual } from "crypto";
import { getEnvVar } from "./env";

// ─── Constantes ──────────────────────────────────────────────────────────────

const ALGORITHM = "aes-256-gcm" as const;
const IV_LENGTH = 12; // 96 bits — NIST recomendado para AES-GCM
const TAG_LENGTH = 16; // 128 bits auth tag
const SEPARATOR = ":";

// ─── Derivação da Chave Mestra ────────────────────────────────────────────────

/**
 * Deriva a chave AES-256 a partir da env var VAULT_MASTER_KEY (ou fallback seguro de serviço).
 * Usa SHA-256 para normalizar qualquer comprimento para exatos 32 bytes.
 */
function getCandidateMasterKeys(): Buffer[] {
  const keys: Buffer[] = [];
  const seen = new Set<string>();

  const envVaultKey = getEnvVar("VAULT_MASTER_KEY") || (typeof process !== "undefined" ? process.env?.VAULT_MASTER_KEY : undefined);
  const rawKey = envVaultKey?.trim();

  if (rawKey && rawKey.length >= 32) {
    const k1 = createHash("sha256").update(rawKey).digest();
    const hex1 = k1.toString("hex");
    if (!seen.has(hex1)) {
      seen.add(hex1);
      keys.push(k1);
    }
  }

  const serviceKey = getEnvVar("SUPABASE_SERVICE_ROLE_KEY") || (typeof process !== "undefined" ? process.env?.SUPABASE_SERVICE_ROLE_KEY : undefined);
  if (serviceKey && serviceKey.trim().length >= 32) {
    const cleanService = serviceKey.trim();
    const k2 = createHash("sha256").update(`waesy-vault-entropy:${cleanService}`).digest();
    const hex2 = k2.toString("hex");
    if (!seen.has(hex2)) {
      seen.add(hex2);
      keys.push(k2);
    }
    const k3 = createHash("sha256").update(cleanService).digest();
    const hex3 = k3.toString("hex");
    if (!seen.has(hex3)) {
      seen.add(hex3);
      keys.push(k3);
    }
  }

  if (keys.length === 0) {
    throw new Error("[crypto-vault] VAULT_MASTER_KEY ou SUPABASE_SERVICE_ROLE_KEY ausentes ou menores que 32 caracteres; operação bloqueada em fail-closed.");
  }

  return keys;
}

function getMasterKey(): Buffer {
  const explicitVaultKey = (
    getEnvVar("VAULT_MASTER_KEY") ||
    (typeof process !== "undefined" ? process.env?.VAULT_MASTER_KEY : undefined)
  )?.trim();
  if (explicitVaultKey && explicitVaultKey.length < 32) {
    throw new Error(
      "[crypto-vault] VAULT_MASTER_KEY configurada com menos de 32 caracteres; operação bloqueada em fail-closed.",
    );
  }
  return getCandidateMasterKeys()[0];
}

// ─── Criptografia ─────────────────────────────────────────────────────────────

/**
 * Criptografa um texto plano usando AES-256-GCM com IV aleatório.
 *
 * @param plaintext — Texto a ser criptografado (ex: chave de API sk-proj-xxx)
 * @returns String no formato "iv_hex:authtag_hex:ciphertext_hex" para armazenamento
 */
export function encryptSecret(plaintext: string): string {
  const key = getMasterKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Armazenar como hex separado por ":" para legibilidade e auditoria
  return [iv.toString("hex"), authTag.toString("hex"), encrypted.toString("hex")].join(SEPARATOR);
}

// ─── Descriptografia ──────────────────────────────────────────────────────────

/**
 * Descriptografa um texto cifrado no formato produzido por `encryptSecret()`.
 * Valida o auth tag automaticamente — qualquer adulteração lança erro.
 *
 * @param encryptedPayload — String "iv_hex:authtag_hex:ciphertext_hex"
 * @returns Texto plano original
 */
export function decryptSecret(encryptedPayload: string): string {
  // Suporta legado base64 para migração suave dos registros antigos
  if (!encryptedPayload.includes(SEPARATOR)) {
    // Legado: tenta decodificar como base64 simples (será migrado no próximo save)
    try {
      const decoded = Buffer.from(encryptedPayload, "base64").toString("utf-8");
      if (decoded.trim().length > 0) return decoded.trim();
    } catch {
      // fallthrough
    }
    throw new Error("[crypto-vault] Payload inválido: não é AES-GCM nem base64 legado");
  }

  const parts = encryptedPayload.split(SEPARATOR);
  if (parts.length !== 3) {
    throw new Error(
      `[crypto-vault] Formato de payload inválido (esperado 3 partes, recebido ${parts.length})`,
    );
  }

  const [ivHex, authTagHex, ciphertextHex] = parts;
  const candidateKeys = getCandidateMasterKeys();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const ciphertext = Buffer.from(ciphertextHex, "hex");

  if (authTag.length !== TAG_LENGTH) {
    throw new Error(`[crypto-vault] Auth tag inválida (esperado ${TAG_LENGTH} bytes, recebido ${authTag.length})`);
  }

  let lastError: any = null;
  for (const key of candidateKeys) {
    try {
      const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return decrypted.toString("utf-8");
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("[crypto-vault] Falha na autenticação ou integridade do payload");
}

// ─── Utilitários ──────────────────────────────────────────────────────────────

/**
 * Retorna true se o valor corresponde ao formato AES-256-GCM gerado por `encryptSecret()`
 * (`iv_hex(24):authtag_hex(32):ciphertext_hex`).
 */
const AES_GCM_VAULT_REGEX = /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/i;

export function isEncryptedSecretPayload(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length > 58 && AES_GCM_VAULT_REGEX.test(trimmed);
}

/**
 * Descriptografa de forma defensiva credenciais legadas ou cifradas (inclusive dupla cifra acidental).
 * - Se for texto cifrado AES-GCM válido, descriptografa (até 3 camadas).
 * - Se for texto cifrado AES-GCM corrompido/chave incompatível, retorna "" (fail-closed: nunca vaza ciphertext como token).
 * - Se for token legado em texto plano (ex: "EAAG..."), retorna o valor limpo.
 */
export function safeDecryptSecret(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let current = raw.trim();
  if (!current || current.includes("••")) return "";

  for (let depth = 0; depth < 3; depth += 1) {
    if (!isEncryptedSecretPayload(current)) {
      return current;
    }
    try {
      const next = decryptSecret(current).trim();
      if (!next || next === current) return "";
      current = next;
    } catch {
      return "";
    }
  }

  return isEncryptedSecretPayload(current) ? "" : current;
}

/**
 * Retorna true se o payload está no formato AES-GCM (novo) ou base64 legado.
 * Útil para migrations progressivas sem downtime.
 */
export function isLegacyBase64(encryptedPayload: string): boolean {
  return !encryptedPayload.includes(SEPARATOR);
}

/**
 * Cria a máscara de exibição segura de uma chave (ex: "sk-...ab12").
 * Nunca expõe mais de 7 caracteres da chave original.
 */
export function maskSecret(rawKey: string): string {
  const key = cleanApiKey(rawKey);
  if (key.length <= 8) return `***${key.slice(-2)}`;
  return `${key.slice(0, 3)}...${key.slice(-4)}`;
}

/**
 * Higieniza entradas brutas de chaves de API:
 * - Remove espaços e quebras de linha
 * - Remove delimitadores de cópia/cola acidentais: parênteses `()`, colchetes `[]`, chaves `{}`, aspas `'` `"` `` ` ``
 * - Remove prefixo `Bearer ` caso o usuário tenha colado o header HTTP completo
 * - Remove ponto-e-vírgula ou vírgulas terminais
 */
export function cleanApiKey(input: string): string {
  if (!input) return "";
  let key = input.trim();
  // Remove parênteses, colchetes, aspas envolventes
  key = key.replace(/^[\(\[\{"'`\s]+|[\)\]\}"'`\s,;]+$/g, "").trim();
  // Remove prefixo Bearer se colado
  if (key.toLowerCase().startsWith("bearer ")) {
    key = key.substring(7).trim();
  }
  // Remove aspas internas ou residuais envolventes
  key = key.replace(/^["']|["']$/g, "").trim();
  return key;
}

/**
 * Comparação em tempo constante para segredos e assinaturas.
 */
export function timingSafeCompare(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = createHash("sha256").update(a).digest();
  const bufB = createHash("sha256").update(b).digest();
  return timingSafeEqual(bufA, bufB);
}

/**
 * Assina um payload de OAuth `state` com HMAC-SHA256 usando a chave mestra do cofre.
 */
export function signOAuthState(payload: Record<string, unknown>): string {
  const key = getMasterKey();
  const body = Buffer.from(JSON.stringify({ ...payload, ts: Date.now() }), "utf8").toString("base64url");
  const sig = createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${sig}`;
}

/**
 * Verifica assinatura HMAC-SHA256 e TTL (padrão 15 min) de um OAuth `state`.
 */
export function verifyOAuthState<T extends Record<string, unknown> = Record<string, unknown>>(
  state: string,
  maxAgeMs = 15 * 60 * 1000,
): T | null {
  if (!state || !state.includes(".")) return null;
  const dotIdx = state.lastIndexOf(".");
  if (dotIdx <= 0) return null;
  const body = state.slice(0, dotIdx);
  const sig = state.slice(dotIdx + 1);
  if (!body || !sig) return null;

  let verified = false;
  for (const key of getCandidateMasterKeys()) {
    const expected = createHmac("sha256", key).update(body).digest("base64url");
    if (timingSafeCompare(sig, expected)) {
      verified = true;
      break;
    }
  }
  if (!verified) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & { ts?: number };
    if (typeof parsed.ts === "number" && Date.now() - parsed.ts > maxAgeMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Descriptografa um payload JSON armazenado via `encryptSecret()`, retornando `{}` em falha.
 */
export function decryptJsonSecret(enc: string | null | undefined): Record<string, unknown> {
  if (!enc) return {};
  try {
    return JSON.parse(decryptSecret(enc)) as Record<string, unknown>;
  } catch {
    return {};
  }
}
